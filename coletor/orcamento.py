"""Orçamento previsto x executado, ano a ano.

Fonte: Tesouro Nacional, SICONFI, Relatório Resumido da Execução Orçamentária (RREO)
que a própria Prefeitura entrega. Usa o último bimestre disponível de cada ano
(6º bimestre = ano fechado).
- Anexo 01: receita prevista na lei, prevista atualizada e arrecadada.
- Anexo 02: despesa por função: dotação inicial (lei), dotação atualizada
  (depois das alterações), empenhado e liquidado.
Valores consolidados do município (Prefeitura, Câmara, SAAE e ESC).
Grava dados/orcamento.json.
"""
import json
import os
import sys
import time
import urllib.request
from datetime import date

IBGE = 3513405
API = ("https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rreo?an_exercicio={a}&nr_periodo={p}"
       "&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%20{n}&id_ente=" + str(IBGE))
ANO_INI = 2015
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

FUNCOES = ["Legislativa", "Judiciária", "Essencial à Justiça", "Administração", "Defesa Nacional",
           "Segurança Pública", "Assistência Social", "Previdência Social", "Saúde", "Trabalho",
           "Educação", "Cultura", "Direitos da Cidadania", "Urbanismo", "Habitação", "Saneamento",
           "Gestão Ambiental", "Ciência e Tecnologia", "Agricultura", "Indústria", "Comércio e Serviços",
           "Comunicações", "Energia", "Transporte", "Desporto e Lazer", "Encargos Especiais",
           "Reserva de Contingência"]
COL_D = {"DOTAÇÃO INICIAL": "inicial", "DOTAÇÃO ATUALIZADA (a)": "atualizada",
         "DESPESAS EMPENHADAS ATÉ O BIMESTRE (b)": "empenhado",
         "DESPESAS LIQUIDADAS ATÉ O BIMESTRE (d)": "liquidado"}
COL_R = {"PREVISÃO INICIAL": "prevista", "PREVISÃO ATUALIZADA (a)": "prevista_atualizada",
         "Até o Bimestre (c)": "arrecadada"}


def baixar(a, p, n):
    for t in range(3):
        try:
            with urllib.request.urlopen(API.format(a=a, p=p, n=n), timeout=90) as r:
                return json.load(r).get("items", [])
        except Exception as e:  # noqa
            err = e
            time.sleep(5)
    print("orcamento: falhou", a, p, n, err, file=sys.stderr)
    return None


def ano(a):
    for p in range(6, 0, -1):
        d = baixar(a, p, "02")
        if d:
            break
    else:
        return None
    r = baixar(a, p, "01") or []
    tot, fun = {}, {}
    for x in d:
        c = COL_D.get(x["coluna"])
        if not c:
            continue
        if x["conta"].startswith("TOTAL (III)"):
            tot[c] = round(x["valor"], 2)
        elif x["conta"] in FUNCOES:
            fun.setdefault(x["conta"], {}).setdefault(c, round(x["valor"], 2))
    rec, saldo_ant = {}, 0
    for x in r:
        c = COL_R.get(x["coluna"])
        if x["conta"].startswith("SUBTOTAL DAS RECEITAS (III)") and c:
            rec[c] = round(x["valor"], 2)
        if x["conta"].startswith("Superávit Financeiro Utilizado") and x["coluna"].startswith("Até o Bimestre"):
            saldo_ant = round(x["valor"], 2)
    funcoes = [dict(nome=k, **v) for k, v in fun.items() if v.get("inicial") or v.get("empenhado")]
    funcoes.sort(key=lambda f: -(f.get("empenhado") or 0))
    return dict(ano=a, bimestre=p, ano_fechado=p == 6, despesa=tot, receita=rec,
                saldo_anos_anteriores=saldo_ant, funcoes=funcoes)


def main():
    destino = os.path.join(RAIZ, "dados", "orcamento.json")
    antigo = {}
    if os.path.exists(destino):
        antigo = {x["ano"]: x for x in json.load(open(destino, encoding="utf-8")).get("anos", [])}
    anos = []
    hoje = date.today().year
    for a in range(ANO_INI, hoje + 1):
        # anos fechados não mudam: reaproveita o que já foi baixado
        if a in antigo and antigo[a].get("ano_fechado"):
            anos.append(antigo[a])
            continue
        x = ano(a)
        if x:
            anos.append(x)
        elif a in antigo:
            anos.append(antigo[a])
    if not anos:
        return
    fixo = os.path.join(RAIZ, "dados", "orcamento-loa.json")
    loa = json.load(open(fixo, encoding="utf-8")) if os.path.exists(fixo) else []
    json.dump(dict(atualizado=date.today().isoformat(), fonte="Tesouro Nacional - SICONFI, RREO",
                   anos=anos, projetos=loa),
              open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("orcamento:", len(anos), "anos")


if __name__ == "__main__":
    main()


# ---- Origem do dinheiro gasto em cada área (arquivos do TCE-SP) ----
def _grupo_fonte(f):
    f = f.upper()
    if f.startswith("TESOURO"):
        return "livre"
    if "EMENDA" in f:
        return "emendas"
    if "OPERA" in f and "CR" in f:
        return "emprestimo"
    if "ADMINISTRA" in f and "INDIRETA" in f:
        return "indireta"
    return "repasses"


def _chave(s):
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", s.upper().strip()) if unicodedata.category(c) != "Mn")


def fontes(pasta):
    """Lê despesas-cruzeiro-AAAA.csv do TCE e grava dados/orcamento-fontes.json:
    gasto (empenhado) de cada área separado pela origem do dinheiro."""
    import csv
    import re
    destino = os.path.join(RAIZ, "dados", "orcamento-fontes.json")
    try:
        saida = json.load(open(destino, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        saida = {}
    for n in os.listdir(pasta):
        m = re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)
        if not m:
            continue
        por, mes = {}, 0
        with open(os.path.join(pasta, n), encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                if x["tp_despesa"] not in ("Empenhado", "Reforço", "Anulação"):
                    continue
                v = float(x["vl_despesa"].replace(",", ".")) * (-1 if x["tp_despesa"] == "Anulação" else 1)
                f = por.setdefault(_chave(x["ds_funcao_governo"]), {})
                g = _grupo_fonte(x["ds_fonte_recurso"])
                f[g] = f.get(g, 0) + v
                mes = max(mes, int(x["mes_referencia"]))
        saida[m.group(1)] = {"ate_mes": mes, "funcoes": {k: {g: round(v, 2) for g, v in d.items()} for k, d in por.items()}}
    json.dump(saida, open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def externo(pasta):
    """Lê receitas-cruzeiro-AAAA.csv do TCE: quanto entrou de emendas parlamentares,
    convênios e empréstimos (operações de crédito) em cada ano. Grava em
    dados/orcamento-fontes.json, chave "externo"."""
    import csv
    import re
    destino = os.path.join(RAIZ, "dados", "orcamento-fontes.json")
    try:
        saida = json.load(open(destino, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        saida = {}
    ext = saida.setdefault("externo", {})
    for n in os.listdir(pasta):
        m = re.match(r"receitas-cruzeiro-(\d{4})\.csv$", n)
        if not m:
            continue
        op = em = cv = 0.0
        mes = 0
        with open(os.path.join(pasta, n), encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                v = float(x["vl_arrecadacao"].replace(",", "."))
                mes = max(mes, int(x["mes_referencia"]))
                det = " ".join(x.get(k, "") or "" for k in ("ds_fonte", "ds_d1", "ds_dd2", "ds_d3", "ds_rubrica",
                                                           "ds_alinea", "ds_subalinea")).lower()
                if x["ds_subcategoria"].startswith("21"):
                    op += v
                elif x["ds_subcategoria"].startswith("19"):
                    continue
                elif "emenda" in (x["ds_cd_aplicacao_fixo"] + x["ds_fonte_recurso"]).lower() or "emenda" in det:
                    em += v
                elif "conv" in det:
                    cv += v
        ext[m.group(1)] = {"ate_mes": mes, "emendas": round(em, 2), "convenios": round(cv, 2), "emprestimos": round(op, 2)}
    json.dump(saida, open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

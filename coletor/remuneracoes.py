"""Remuneração dos cargos em comissão, agentes políticos e estagiários (Prefeitura e SAAE).

Fonte: API oficial de remunerações do Portal da Transparência de Cruzeiro
(lai_remuneracoes_api.php?flag=remuneracao). Grava dados/remuneracoes.json SÓ por cargo:
nenhum nome, CPF ou matrícula é gravado.
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = ("https://pmcruzeiro.geosiap.net.br/pmcruzeiro/websis/portal_transparencia/financeiro/"
       "contas_publicas/lai_remuneracoes_api.php")
CONSULTA = ("https://pmcruzeiro.geosiap.net.br/pmcruzeiro/websis/portal_transparencia/financeiro/"
            "contas_publicas/index.php?consulta=../lei_acesso/lai_remuneracoes")
ORGAOS = {"prefeitura": 2, "saae": 3}
ACENTOS = {"Secretario": "Secretário", "Subsecretario": "Subsecretário", "Relacoes": "Relações", "Secao": "Seção",
           "Divida": "Dívida", "Manutencao": "Manutenção", "Orcamentario": "Orçamentário", "Servico": "Serviço",
           "Publico": "Público", "Informacao": "Informação", "Agua": "Água", "Financas": "Finanças",
           "Comunicacao": "Comunicação", "Destinacao": "Destinação", "Licitacao": "Licitação", "Ao": "ao",
           "Tec.da": "Tec. da", "G.da": "G. da", "Vice Prefeito": "Vice-prefeito"}
POLITICOS = re.compile(r"^(PREFEITO|VICE PREFEITO)$")


def get(params):
    with urllib.request.urlopen(API + "?" + urllib.parse.urlencode(params), timeout=300) as r:
        return json.load(r)


def titulo(s):
    s = re.sub(r"\s+", " ", (s or "").strip()).lower()
    peq = {"de", "da", "do", "das", "dos", "e"}
    s = " ".join(w if w in peq else w[:1].upper() + w[1:] for w in s.split(" "))
    for a, b in ACENTOS.items():
        s = re.sub(r"\b" + a + r"\b", b, s)
    return s


def comissionado(orgao, r):
    ref = (r.get("referencia") or "").strip().upper()
    if orgao == "prefeitura":
        return ref in ("0039", "0040")
    return ref.startswith("RC") or ref == "SUBSIDIO"


def resumo(orgao, dados):
    linhas = defaultdict(list)
    politicos, est = [], []
    for r in dados:
        cargo = (r.get("cargo") or "").strip().upper()
        func = (r.get("funcao") or "").strip().upper() or cargo
        v = float(r.get("remuneracao") or 0)
        if "ESTAGIARIO" in cargo:
            est.append(v)
            continue
        if POLITICOS.match(cargo):
            politicos.append({"cargo": titulo(cargo), "valor": round(v, 2)})
            continue
        if comissionado(orgao, r):
            nivel = (r.get("letra") or "").strip() if orgao == "prefeitura" else (r.get("referencia") or "").strip()
            linhas[(titulo(func), nivel)].append(v)
    lin = [{"funcao": f, "nivel": n, "qtd": len(v), "min": round(min(v), 2), "max": round(max(v), 2),
            "total": round(sum(v), 2)} for (f, n), v in linhas.items()]
    lin.sort(key=lambda x: (-x["max"], x["funcao"]))
    return {"pessoas_na_folha": len(dados),
            "agentes_politicos": sorted(politicos, key=lambda x: -x["valor"]),
            "comissionados": {"qtd": sum(x["qtd"] for x in lin), "custo_mes": round(sum(x["total"] for x in lin), 2), "linhas": lin},
            "estagiarios": {"qtd": len(est), "custo_mes": round(sum(est), 2),
                            "min": round(min(est), 2) if est else None, "max": round(max(est), 2) if est else None}}


def main():
    hoje = date.today()
    out = {"atualizado": hoje.isoformat(), "fonte": "Portal da Transparência de Cruzeiro — Remunerações (Lei de Acesso à Informação)",
           "consulta": CONSULTA, "orgaos": {}}
    caminho = os.path.join(RAIZ, "dados", "remuneracoes.json")
    try:
        ant = json.load(open(caminho, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        ant = {"orgaos": {}}
    for nome, ent in ORGAOS.items():
        # começa no mês anterior: a folha do mês corrente ainda sai incompleta
        a, m = (hoje.year, hoje.month - 1) if hoje.month > 1 else (hoje.year - 1, 12)
        feito = False
        for _ in range(4):  # mês corrente pode não estar publicado ainda
            try:
                d = get({"flag": "remuneracao", "entidade": ent, "competencia": f"{m:02d}/{a}"}).get("data") or []
            except Exception as e:  # noqa: BLE001
                print(f"Remunerações {nome} {m:02d}/{a}: {e}", file=sys.stderr)
                d = []
            if d:
                o = resumo(nome, d)
                o["competencia"] = f"{a}-{m:02d}"
                out["orgaos"][nome] = o
                print(f"Remunerações {nome} {a}-{m:02d}: {o['comissionados']['qtd']} comissionados, {o['estagiarios']['qtd']} estagiários")
                feito = True
                break
            m -= 1
            if m == 0:
                a, m = a - 1, 12
        if not feito and nome in ant.get("orgaos", {}):
            out["orgaos"][nome] = ant["orgaos"][nome]
    json.dump(out, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

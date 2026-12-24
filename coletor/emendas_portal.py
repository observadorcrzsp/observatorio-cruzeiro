"""Emendas parlamentares do Portal da Transparência da Prefeitura de Cruzeiro (módulo "Emendas parlamentares").

Para cada ano e esfera (federal, estadual, municipal) lista as emendas e baixa o detalhe de cada uma:
autor, número, valor indicado, situação, beneficiário, lei, empenhos (com valores empenhado, liquidado e pago)
e valores repassados. Do módulo de empenhos do mesmo portal vêm, para cada empenho: o processo de compra, as
liquidações (com a nota fiscal) e os pagamentos com data (o módulo de emendas não informa quando pagou).
CPF nunca é gravado. Grava dados/emendas-portal.json.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(RAIZ, "dados", "emendas-portal.json")
API = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api/emendas_parlamentares"
PORTAL = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/emendas-parlamentares"
ESFERAS = {"1": "federal", "2": "estadual", "3": "municipal"}


RAIZ_API = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api"
DETALHE = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/emendas-parlamentares/detalhes/%s"
PAUSA = 0.2  # segundos entre consultas por empenho, para não pesar no portal


def buscar_http(caminho, params, tentativas=3):
    """Consulta a API do portal. `caminho` é relativo à raiz da API (ex.: 'execucao/empenhos/pagamentos')."""
    return get(caminho, params, tentativas, base=RAIZ_API)


def get(caminho, params, tentativas=3, base=API):
    url = f"{base}/{caminho}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={"Accept": "application/json",
                                               "User-Agent": "ObservatorioCidadaoCruzeiro/1.0 (+https://observatoriocruzeiro.github.io)"})
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception:  # noqa: BLE001
            if i == tentativas - 1:
                raise
            time.sleep(3 * (i + 1))


def reais(v):
    v = str(v or "").replace("R$", "").replace(" ", "").strip()
    if not v or v == "-":
        return 0.0
    neg = v.startswith("-")
    v = v.lstrip("-")
    if "," in v:
        v = v.replace(".", "").replace(",", ".")
    try:
        n = float(v)
    except ValueError:
        return 0.0
    return -n if neg else n


def sem_cpf(txt):
    txt = str(txt or "")
    txt = re.sub(r"(?<![\d.])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d])", "[CPF omitido]", txt)
    return re.sub(r"\s+", " ", txt).strip()


def credor(txt):
    """'NOME - 00.000.000/0000-00' → mantém se for CNPJ; pessoa física vira 'Pessoa física'."""
    t = str(txt or "")
    if re.search(r"\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}", t):
        return re.sub(r"\s+", " ", t).strip()
    return "Pessoa física" if t.strip() else ""


# Mesma pessoa grafada de jeitos diferentes no portal
ALIAS_AUTOR = {
    "ANDERSON (LEPRECHAL)": "Anderson Ferrer Pereira (Leprechal)",
    "ANDERSON FERRER (LEPRECHAL)": "Anderson Ferrer Pereira (Leprechal)",
    "ANDERSON FERRER PEREIRA": "Anderson Ferrer Pereira (Leprechal)",
    "DIEGO MIRANDA": "Diego Henrique Miranda",
    "EUNICE C. DO NASCIMENTO": "Eunice de C. Nascimento",
    "JOSE MARCOS DE PAIVA BRANCO": "José Marcos de Paiva Branco (Babu)",
    "JOSE MARCOS DE PAIVA BRANCO (BABU)": "José Marcos de Paiva Branco (Babu)",
    "SANDRA DA CUNHA": "Sandra Cunha",
    "JORGE LUIZ DOS SANTOS (CURRILA)": "Jorge Luiz dos Santos (Currila)",
    "HIGMAR E WAGNERIANO": "Higmar Lopes / Wagneriano",
}


def autor_padrao(a):
    import unicodedata
    k = unicodedata.normalize("NFD", a or "").encode("ascii", "ignore").decode().upper().strip()
    return ALIAS_AUTOR.get(k, a)


def iso(d):
    """'dd/mm/aaaa' ou 'aaaa-mm-dd hh:mm:ss' -> 'aaaa-mm-dd' (ou None)."""
    d = str(d or "").strip()
    if re.match(r"\d{2}/\d{2}/\d{4}", d):
        return "-".join(reversed(d[:10].split("/")))
    return d[:10] if re.match(r"\d{4}-\d{2}-\d{2}", d) else None


def nota_fiscal(txt):
    """'NFS - Eletrônica - Nº 496 - Emissão 04/10/2023 - Venc. 16/10/2023 - Valor 29.700,44 - Chave .' -> só número,
    emissão, vencimento e valor. O texto original e o anexo não são gravados."""
    t = str(txt or "")
    n = re.search(r"N[ºo°]\s*([\w./-]+)", t)
    e = re.search(r"Emiss[ãa]o\s+(\d{2}/\d{2}/\d{4})", t)
    v = re.search(r"Venc\.?\s+(\d{2}/\d{2}/\d{4})", t)
    val = re.search(r"Valor\s+([\d.,]+)", t)
    if not (n or e or v):
        return None
    return {"numero": n.group(1) if n else None, "emissao": iso(e.group(1)) if e else None,
            "vencimento": iso(v.group(1)) if v else None, "valor": reais(val.group(1).rstrip(".,")) if val else None}


def processo_compra(x):
    """Processo de compra do empenho, como aparece na lista de empenhos do portal."""
    def par(n, a):
        n, a = str(n or "").strip(), str(a or "").strip()
        return "%s/%s" % (n, a) if n and n != "-" and a and a != "-" else None
    return {"tipo": (x.get("ds_tp_processo") or "").strip() or None, "numero": par(x.get("nr_processo"), x.get("ano_processo")),
            "modalidade": (x.get("ds_tp_modalidade") or "").strip() or None,
            "numero_modalidade": par(x.get("nr_modalidade"), x.get("ano_modalidade"))}


def movimentos_empenho(buscar, id_empenho, ano_empenho, ano_fim, pausa=0.0):
    """Liquidações e pagamentos de um empenho. O portal responde por ano do movimento, então consulta do ano do
    empenho até o ano atual (é assim que aparecem os pagamentos de restos a pagar).
    No portal, `estorno` é só um indicador: o valor do estorno já vem negativo."""
    liq, pag = {}, []
    for ano in range(ano_empenho, ano_fim + 1):
        params = {"ano": ano, "id_empenho": id_empenho, "tipo": "EM", "dt_inicio_mes": "", "dt_final_mes": "", "id_entidade": 2}
        for x in buscar("execucao/empenhos/liquidacoes", params) or []:
            d = iso(x.get("dt_movimento"))
            k = x.get("nr_liquidacao") or (d, x.get("vl_movimento"))
            # a mesma liquidação reaparece no ano seguinte como saldo de resto a pagar: vale a primeira data
            if d and (k not in liq or d < liq[k]["data"]):
                liq[k] = {"numero": x.get("nr_liquidacao"), "data": d, "valor": round(float(x.get("vl_movimento") or 0), 2),
                          "vencimento": iso(x.get("dt_vencimento")), "nota_fiscal": nota_fiscal(x.get("ds_nf"))}
        if pausa:
            time.sleep(pausa)
        for x in buscar("execucao/empenhos/pagamentos", params) or []:
            d = iso(x.get("dt_movimento"))
            v = round(float(x.get("vl_movimento") or 0), 2)
            if d:
                # sem tirar repetidos: o mesmo lançamento de caixa pode trazer dois pagamentos iguais no mesmo dia
                pag.append({"data": d, "valor": v, "estorno": bool(x.get("estorno")) or v < 0, "lancamento": x.get("nr_tp_lancamento_caixa")})
        if pausa:
            time.sleep(pausa)
    return (sorted(liq.values(), key=lambda i: (i["data"], str(i["numero"]))),
            sorted(pag, key=lambda i: (i["data"], i["valor"] < 0, str(i["lancamento"]), i["valor"])))


def completar_empenhos(lista, velho, buscar, ano_atual, pausa=0.0):
    """Acrescenta a cada empenho o id, o processo de compra, as liquidações e os pagamentos com data.
    Só consulta o portal para o empenho que ainda não tem esses dados ou cujo valor empenhado, liquidado ou
    pago mudou desde a última coleta; nos demais, reaproveita o que já estava gravado."""
    antes = {}
    for e in velho.values():
        for i in e.get("empenhos") or []:
            antes[(e["id"], i.get("empenho"), i.get("data"))] = i
    listas = {}  # lista de empenhos do portal, por ano (uma consulta grande; só quando há empenho novo)

    def do_ano(ano):
        if ano not in listas:
            try:
                r = buscar("execucao/empenhos/empenhos", {"ano": ano, "id_entidade": 2, "dt_inicio_mes": "", "dt_final_mes": ""}) or {}
                listas[ano] = {str(x.get("nr_empenho")): x for x in r.get("empenhos") or []}
            except Exception as ex:  # noqa: BLE001
                print(f"empenhos do portal {ano}: {ex}", file=sys.stderr)
                listas[ano] = {}
        return listas[ano]
    consultas = 0
    for e in lista:
        for i in e["empenhos"]:
            v = antes.get((e["id"], i["empenho"], i["data"])) or {}
            m = re.search(r"(\d{4})$", str(i.get("data") or ""))
            if not m:
                continue
            ano = int(m.group(1))
            mudou = any(abs((i.get(c) or 0) - (v.get(c) or 0)) > 0.005 for c in ("empenhado", "liquidado", "pago"))
            if v.get("id_empenho") and "empenhado_empenhos" in v and not mudou:
                i["id_empenho"], i["processo"], i["empenhado_empenhos"] = v["id_empenho"], v.get("processo"), v.get("empenhado_empenhos")
            else:
                # empenho novo ou alterado: relê a linha dele na lista de empenhos (id, processo e valor empenhado)
                x = do_ano(ano).get(str(i["empenho"]))
                if x:
                    i["id_empenho"], i["processo"] = str(x.get("id_empenho")), processo_compra(x)
                    i["empenhado_empenhos"] = reais(x.get("vl_empenhado_acu"))
                elif v.get("id_empenho"):
                    i["id_empenho"], i["processo"], i["empenhado_empenhos"] = v["id_empenho"], v.get("processo"), v.get("empenhado_empenhos")
                else:
                    continue
            if "movimentos" in v and "liquidacoes" in v and not mudou:
                i["liquidacoes"], i["movimentos"] = v["liquidacoes"], v["movimentos"]
                continue
            try:
                i["liquidacoes"], i["movimentos"] = movimentos_empenho(buscar, i["id_empenho"], ano, ano_atual, pausa)
                consultas += 1
            except Exception as ex:  # noqa: BLE001
                print(f"movimentos do empenho {i['empenho']}/{ano}: {ex}", file=sys.stderr)
                if "movimentos" in v:
                    i["liquidacoes"], i["movimentos"] = v.get("liquidacoes") or [], v["movimentos"]
    return consultas


def extras_emenda(d):
    """Campos do detalhe da emenda além dos que a lista usa. Conta bancária: só banco e descrição."""
    em = d.get("emenda") or {}
    rg = d.get("resumo_geral") or {}

    def limpo(v):
        v = str(v or "").strip()
        return v if v and v not in (".", "-") else None
    dot = [{"ficha": limpo(o.get("nr_ficha")), "orgao": limpo(o.get("orgao")), "secretaria": limpo(o.get("uo")),
            "programa": limpo(o.get("programa")), "acao": limpo(o.get("acao")), "natureza": limpo(o.get("natureza_despesa")),
            "fonte_recurso": limpo(o.get("fonte_recurso"))} for o in d.get("orcamento") or []]
    contratos = []
    for c in d.get("contratos_convenios") or []:
        doc = re.sub(r"\D", "", str(c.get("documento_contratado") or ""))
        pj = len(doc) == 14
        contratos.append({"tipo": limpo(c.get("tipo_contrato")),
                          "numero": "%s/%s" % (c.get("nr_contrato"), c.get("ano_contrato")) if c.get("nr_contrato") else None,
                          "processo": "%s/%s" % (c.get("nr_processo"), c.get("ano_processo")) if c.get("nr_processo") else None,
                          "contratado": sem_cpf(c.get("nome_contratado")) if pj else "Pessoa física",
                          "cnpj": "%s.%s.%s/%s-%s" % (doc[:2], doc[2:5], doc[5:8], doc[8:12], doc[12:]) if pj else None})
    return {"subfuncao": limpo(em.get("ds_subfuncao")),
            "destinacao": {"I": "Investimento", "C": "Custeio"}.get(str(em.get("destinacao") or "").strip().upper(), limpo(em.get("destinacao"))),
            "orgao_repassador": limpo(em.get("orgao_repassador")), "origem_recurso": limpo(em.get("origem_recurso")),
            "dotacao": dot,
            "contas": [{"banco": limpo(c.get("banco")), "descricao": sem_cpf(c.get("descricao_conta")) or None} for c in d.get("contas_bancarias") or []],
            "contratos": contratos,
            "saldo": reais(rg.get("saldo")) if rg.get("saldo") not in (None, "", "-") else None}


def main(anos=None, buscar=None, pausa=PAUSA):
    hoje = date.today()
    anos = anos or list(range(2023, hoje.year + 2))
    buscar = buscar or buscar_http

    def get(caminho, params):  # noqa: A001 — as consultas do módulo de emendas passam pela mesma função injetável
        return buscar("emendas_parlamentares/" + caminho, params)
    lista = []
    for ano in anos:
        for cod, esfera in ESFERAS.items():
            try:
                r = get("receitas", {"ano_emenda": ano, "id_entidade": 2, "esfera_governo": cod}).get("receitas") or []
            except Exception as e:  # noqa: BLE001
                print(f"emendas portal {ano}/{esfera}: {e}", file=sys.stderr)
                continue
            for x in r:
                try:
                    d = get("detalhes-emenda", {"id_emenda_parlamentar": x["id_emenda_parlamentar"], "id_entidade": 2})
                except Exception as e:  # noqa: BLE001
                    print(f"detalhe {x['id_emenda_parlamentar']}: {e}", file=sys.stderr)
                    d = {}
                em = d.get("emenda") or {}
                vd = d.get("valores_despesa") or {}
                vr = d.get("valores_receita") or {}
                execu = []
                for e in d.get("execucao") or []:
                    execu.append({"empenho": e.get("nr_empenho"), "data": e.get("dt_empenho"),
                                  "credor": credor(e.get("credor")), "historico": sem_cpf(e.get("historico"))[:500],
                                  "empenhado": reais(e.get("vl_empenhado")), "liquidado": reais(e.get("vl_liquidado")),
                                  "pago": reais(e.get("vl_pago"))})
                lista.append({
                    "id": x["id_emenda_parlamentar"], "esfera": esfera, "ano": int(x.get("ano_emenda") or ano),
                    "numero": (x.get("nr_emenda") or "").strip(), "autor": autor_padrao(sem_cpf(x.get("ds_autoria"))),
                    "situacao": x.get("ds_situacao"), "indicado": reais(x.get("vl_previsto")),
                    "objeto": sem_cpf(em.get("objeto") or x.get("ds_objeto_finalidade")),
                    "tipo": em.get("ds_tp_emenda_parlamentar"), "exercicio": em.get("exercicio_financeiro"),
                    "prazo": em.get("prazo_previsto"), "beneficiario": credor(em.get("beneficiario_final")),
                    "area": em.get("ds_funcao"), "lei": ("Lei %s/%s" % (em.get("nr_legislacao"), em.get("ano_legislacao"))) if em.get("nr_legislacao") else None,
                    "repassado": reais(vr.get("repassado")), "rendimento": reais(vr.get("rendimento")),
                    "empenhado": reais(vd.get("empenhado")), "liquidado": reais(vd.get("liquidado")), "pago": reais(vd.get("pago")),
                    "empenhos": execu, "anexos": [{"id": a.get("id_anexo"), "nome": (a.get("descricao") or "").strip(), "grupo": g}
                               for g, lst in (d.get("anexos") or {}).items() for a in (lst or [])] if isinstance(d.get("anexos"), dict) else [], "ocorrencias": d.get("ocorrencias") or [],
                    "url": DETALHE % x["id_emenda_parlamentar"], **extras_emenda(d),
                })
            print(f"emendas portal {ano}/{esfera}: {len(r)}")
    if not lista:
        return None
    # Guarda o dia em que o Observatório viu o valor pago aumentar (o portal não informa a data do pagamento)
    try:
        velho = {e["id"]: e for e in json.load(open(DEST, encoding="utf-8")).get("emendas", [])}
    except Exception:  # noqa: BLE001
        velho = {}
    try:
        n = completar_empenhos(lista, velho, buscar, hoje.year, pausa)
        print(f"emendas portal: movimentos consultados para {n} empenhos")
    except Exception as ex:  # noqa: BLE001
        print(f"emendas portal, movimentos dos empenhos: {ex}", file=sys.stderr)
    for e in lista:
        v = velho.get(e["id"])
        if v is None:
            continue
        if e["pago"] > (v.get("pago") or 0) + 0.5:
            e["visto_pago"] = hoje.isoformat()
        elif v.get("visto_pago"):
            e["visto_pago"] = v["visto_pago"]
    out = {"atualizado": hoje.isoformat(), "fonte": PORTAL, "emendas": lista}
    json.dump(out, open(DEST, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return out


if __name__ == "__main__":
    main()

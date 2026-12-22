"""Emendas parlamentares do Portal da Transparência da Prefeitura de Cruzeiro (módulo "Emendas parlamentares").

Para cada ano e esfera (federal, estadual, municipal) lista as emendas e baixa o detalhe de cada uma:
autor, número, valor indicado, situação, beneficiário, lei, empenhos (com valores empenhado, liquidado e pago)
e valores repassados. CPF nunca é gravado. Grava dados/emendas-portal.json.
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


def get(caminho, params, tentativas=3):
    url = f"{API}/{caminho}?{urllib.parse.urlencode(params)}"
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


def main(anos=None):
    hoje = date.today()
    anos = anos or list(range(2023, hoje.year + 2))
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
                })
            print(f"emendas portal {ano}/{esfera}: {len(r)}")
    if not lista:
        return None
    # Guarda o dia em que o Observatório viu o valor pago aumentar (o portal não informa a data do pagamento)
    try:
        velho = {e["id"]: e for e in json.load(open(DEST, encoding="utf-8")).get("emendas", [])}
    except Exception:  # noqa: BLE001
        velho = {}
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

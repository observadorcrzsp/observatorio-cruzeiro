"""Emendas parlamentares em Cruzeiro a partir dos arquivos que o município entrega ao TCE-SP.

- Receitas (receitas-cruzeiro-AAAA.csv): cada emenda federal/estadual tem um "código de aplicação variável"
  com número e autor (ex.: "14 - Emenda parlamentar individual Especial - 202445120006 - Saulo Pedroso").
  Daí saem: autor, número, valor recebido e mês de recebimento.
- Despesas (despesas-cruzeiro-AAAA.csv): empenhos pagos com recursos de emendas (código de aplicação fixo
  800/801/802/804/900/902 ou fonte "Emendas parlamentares individuais", que inclui as emendas impositivas
  dos vereadores pagas com recursos próprios).
- Restos a pagar (cruzeiro-AAAA.zip.csv): trazem o código variável por empenho, o que permite ligar
  empenhos às emendas.
Nunca grava CPF nem nome de pessoa física. Grava dados/emendas.json.
"""
import csv
import glob
import json
import os
import re
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(RAIZ, "dados", "emendas.json")

FIXOS = {
    "800": ("federal", "Individual"),
    "802": ("federal", "Individual — transferência especial (Pix)"),
    "900": ("federal", "Bancada"),
    "902": ("federal", "Comissão"),
    "801": ("estadual", "Individual"),
    "804": ("municipal", "Impositiva de vereador"),
}


def num(v):
    v = str(v or "0").strip()
    if "," in v:
        v = v.replace(".", "").replace(",", ".")
    try:
        return float(v)
    except ValueError:
        return 0.0


def g(x, *nomes):
    for n in nomes:
        if n in x and x[n] is not None:
            return x[n]
    return ""


def fixo_cod(txt):
    m = re.match(r"\s*0*(\d{3})\b", str(txt or ""))
    return m.group(1) if m else ""


def credor(ident, nome):
    if "CNPJ" in str(ident).upper():
        return nome.strip()
    return "Pessoa física"


def parse_variavel(txt):
    t = re.sub(r"\s+", " ", str(txt or "")).strip()
    m = re.match(r"(\d+)\s*-\s*(.*)", t)
    corpo = m.group(2) if m else t
    numero = None
    mm = re.search(r"(\d{4}\.\d{3}\.\d{5}|\d{8,})", corpo)
    if mm:
        numero = mm.group(1)
    autor = None
    destino = None
    limpo = re.sub(r"\((?:BB|CEF)[^)]*\)", "", corpo)
    if numero:
        resto = limpo.split(numero, 1)[1]
        partes = [p.strip(" -") for p in re.split(r"\s+-\s+|\s+-(?=\S)|(?<=\d)-", resto) if p.strip(" -")]
        for p in partes:
            P = p.upper()
            if P in ("CAPITAL", "CUSTEIO"):
                continue
            if re.match(r"^(FNS|FNAS|FUNDO|TRANSFER)", P):
                destino = destino or p
                continue
            autor = autor or p
        for p in partes:
            if re.match(r"^(FNS|FNAS|FUNDO)", p.upper()):
                destino = p
    autor = re.sub(r"\s+", " ", autor).strip() if autor else None
    return {"codigo": m.group(1) if m else None, "descricao": re.sub(r"\s+", " ", limpo).strip(" -"),
            "numero": numero, "autor": autor, "destino": destino,
            "natureza": "Capital (investimento)" if "CAPITAL" in corpo.upper() else ("Custeio" if "CUSTEIO" in corpo.upper() else None)}


def _sem_acento(t):
    import unicodedata
    return unicodedata.normalize("NFD", t).encode("ascii", "ignore").decode().upper()


ALIAS = {"GAMBALE": "RODRIGO GAMBALE"}
COLETIVOS = {"BANCADA": "Bancada (emenda coletiva)", "COMISSAO": "Comissão (emenda coletiva)",
             "COMISSAO DA SAUDE": "Comissão de Saúde (emenda coletiva)"}


def normalizar_autores(lista):
    nomes = {}
    for e in lista:
        a = e.get("autor")
        if not a:
            continue
        if re.search(r"^(CAPITAL|CUSTEIO|INVESTIMENTO|RESOLU)", _sem_acento(a)) or "?" in a or re.search(r"\bAten", a):
            e["autor"] = None
            continue
        k = ALIAS.get(_sem_acento(a), _sem_acento(a))
        e["_k"] = k
        if a != a.upper() or k not in nomes:
            nomes[k] = a if a != a.upper() else nomes.get(k, a)
    for e in lista:
        k = e.pop("_k", None)
        if not k:
            continue
        if k in COLETIVOS:
            e["autor"] = COLETIVOS[k]
            e["coletiva"] = True
            continue
        n = nomes[k]
        if n == n.upper():
            n = " ".join(w.lower() if i and w in ("DE", "DA", "DO", "DOS", "DAS") else w.capitalize() for i, w in enumerate((ALIAS.get(n, n)).split()))
        e["autor"] = n


def main(pasta, mesclar=True):
    anos_rec = {int(m.group(1)) for n in os.listdir(pasta) for m in [re.match(r"receitas-cruzeiro-(\d{4})\.csv$", n)] if m}
    anos_desp = {int(m.group(1)) for n in os.listdir(pasta) for m in [re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)] if m}
    emendas = {}
    for f in sorted(glob.glob(os.path.join(pasta, "receitas-cruzeiro-*.csv"))):
        ano = int(re.search(r"(\d{4})", os.path.basename(f)).group(1))
        with open(f, encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                fx = fixo_cod(g(x, "ds_cd_aplicacao_fixo"))
                if fx not in FIXOS:
                    continue
                var = g(x, "ds_cd_aplicacao_variavel")
                if not var or "NÃO CONTÉM" in var.upper():
                    continue
                orig = " ".join([g(x, "ds_d3"), g(x, "ds_dd2"), g(x, "ds_d1"), g(x, "ds_fonte")])
                rend = "REMUNERA" in orig.upper()
                chave = fx + "|" + re.sub(r"\s+", " ", var).strip()
                e = emendas.get(chave)
                if not e:
                    p = parse_variavel(var)
                    esfera, tipo = FIXOS[fx]
                    e = emendas[chave] = {"id": "e%d" % (len(emendas) + 1), "esfera": esfera, "tipo": tipo,
                                          "codigo_aplicacao": fx + "." + (p["codigo"] or ""),
                                          "descricao": p["descricao"], "numero": p["numero"], "autor": p["autor"],
                                          "destino": p["destino"], "natureza": p["natureza"],
                                          "recebido": 0.0, "rendimentos": 0.0, "recebimentos": {}, "empenhos": []}
                v = num(g(x, "vl_arrecadacao"))
                if rend:
                    e["rendimentos"] += v
                else:
                    e["recebido"] += v
                    k = "%d-%02d" % (ano, int(g(x, "mes_referencia") or 0))
                    e["recebimentos"][k] = e["recebimentos"].get(k, 0.0) + v

    # Empenhos (despesas do ano), agregados por empenho
    gastos = {}
    for f in sorted(glob.glob(os.path.join(pasta, "despesas-cruzeiro-*.csv"))):
        ano = int(re.search(r"(\d{4})", os.path.basename(f)).group(1))
        with open(f, encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                if "PREFEITURA" not in g(x, "ds_orgao").upper():
                    continue
                fx = fixo_cod(g(x, "ds_cd_aplicacao_fixo"))
                fonte = g(x, "ds_fonte_recurso").upper()
                if fx in FIXOS:
                    esfera = FIXOS[fx][0]
                elif "EMENDA" in fonte:
                    esfera = "municipal"  # recursos próprios: emendas impositivas dos vereadores
                else:
                    continue
                emp = g(x, "nr_empenho").strip()
                k = (ano, emp)
                it = gastos.get(k)
                if not it:
                    it = gastos[k] = {"ano": ano, "empenho": emp, "esfera": esfera, "fixo": fx,
                                      "data": g(x, "dt_emissao_despesa"),
                                      "credor": credor(g(x, "identificador_despesa"), g(x, "ds_despesa")),
                                      "area": g(x, "ds_funcao_governo").title(), "acao": g(x, "ds_acao"),
                                      "historico": re.sub(r"(?<![\d.])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d])", "[CPF omitido]", re.sub(r"\s+", " ", g(x, "historico_despesa")).strip())[:400],
                                      "empenhado": 0.0, "liquidado": 0.0, "pago": 0.0}
                tp = g(x, "tp_despesa")
                v = num(g(x, "vl_despesa"))
                if tp in ("Empenhado", "Reforço"):
                    it["empenhado"] += v
                elif tp == "Anulação":
                    it["empenhado"] -= v
                elif tp == "Valor Liquidado":
                    it["liquidado"] += v
                elif tp == "Valor Pago":
                    it["pago"] += v

    # Ligação empenho -> emenda pelos restos a pagar (que trazem o código variável)
    liga = {}
    for f in sorted(glob.glob(os.path.join(pasta, "cruzeiro-*.zip.csv"))):
        with open(f, encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                fx = fixo_cod(g(x, "Cód. Aplicação - Fixo"))
                var = g(x, "Cód. Aplicação - Variável")
                if fx not in FIXOS or not var or "NÃO CONTÉM" in var.upper():
                    continue
                try:
                    ano_emp = int(g(x, "Ano Empenho"))
                except ValueError:
                    continue
                emp = "%s-%d" % (g(x, "Nr. Empenho").strip(), ano_emp)
                liga[(ano_emp, emp)] = (fx, re.sub(r"^\d+\s*-\s*", "", re.sub(r"\s+", " ", var)).strip())

    # Mescla com o arquivo anterior: o robô diário só baixa os dois últimos anos
    antigos_emp = []
    if mesclar and os.path.exists(DEST):
        try:
            velho = json.load(open(DEST, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            velho = {}
        for ve in velho.get("emendas", []):
            fx = ve["codigo_aplicacao"].split(".")[0]
            chave = None
            for k, e in emendas.items():
                if k.split("|")[0] == fx and e["descricao"] == ve["descricao"]:
                    chave = k
            if not chave:
                chave = fx + "|" + ve["descricao"]
                novo = {k: ve[k] for k in ve if k not in ("recebimentos", "empenhos", "recebido", "gasto_pago", "primeiro_recebimento", "rendimentos")}
                novo.update({"id": "e%d" % (len(emendas) + 1), "recebido": 0.0, "rendimentos": 0.0, "recebimentos": {}, "empenhos": []})
                emendas[chave] = novo
            e = emendas[chave]
            for r in ve.get("recebimentos", []):
                if int(r["mes"][:4]) not in anos_rec:
                    e["recebimentos"][r["mes"]] = r["valor"]
                    e["recebido"] += r["valor"]
            for it in ve.get("empenhos", []):
                if it["ano"] not in anos_desp:
                    e["empenhos"].append(it)
        for it in velho.get("empenhos_sem_emenda", []):
            if it["ano"] not in anos_desp:
                antigos_emp.append(it)

    por_desc = {}
    for e in emendas.values():
        por_desc.setdefault((e["codigo_aplicacao"].split(".")[0], e["descricao"]), e)
    sem = []
    for (ano, emp), it in sorted(gastos.items()):
        if it["empenhado"] <= 0.5 and it["pago"] <= 0.5:
            continue
        for k in ("empenhado", "liquidado", "pago"):
            it[k] = round(it[k], 2)
        alvo = None
        l = liga.get((ano, emp))
        if l:
            alvo = por_desc.get(l)
        if alvo:
            alvo["empenhos"].append(it)
        else:
            sem.append(it)
    sem = sorted(antigos_emp + sem, key=lambda i: (i["ano"], i["empenho"]))

    lista = []
    for e in emendas.values():
        e["recebido"] = round(e["recebido"], 2)
        e["rendimentos"] = round(e["rendimentos"], 2)
        e["recebimentos"] = [{"mes": k, "valor": round(v, 2)} for k, v in sorted(e["recebimentos"].items()) if abs(v) > 0.5]
        e["primeiro_recebimento"] = e["recebimentos"][0]["mes"] if e["recebimentos"] else None
        e["gasto_pago"] = round(sum(i["pago"] for i in e["empenhos"]), 2)
        if e["recebido"] > 0.5 or e["empenhos"]:
            lista.append(e)
    lista.sort(key=lambda e: (e["primeiro_recebimento"] or "9999"), reverse=True)
    normalizar_autores(lista)

    resumo = {}
    for it in sem + [i for e in lista for i in e["empenhos"]]:
        r = resumo.setdefault(it["esfera"], {}).setdefault(str(it["ano"]), {"empenhado": 0.0, "pago": 0.0, "n": 0})
        r["empenhado"] += it["empenhado"]
        r["pago"] += it["pago"]
        r["n"] += 1
    for e in lista:
        for rcb in e["recebimentos"]:
            r = resumo.setdefault(e["esfera"], {}).setdefault(rcb["mes"][:4], {"empenhado": 0.0, "pago": 0.0, "n": 0})
            r["recebido"] = r.get("recebido", 0.0) + rcb["valor"]
    for es in resumo.values():
        for r in es.values():
            for k in list(r):
                if isinstance(r[k], float):
                    r[k] = round(r[k], 2)

    out = {"atualizado": date.today().isoformat(),
           "fonte": "Arquivos de receitas, despesas e restos a pagar que a Prefeitura de Cruzeiro entrega ao TCE-SP (Audesp).",
           "emendas": lista, "empenhos_sem_emenda": sem, "resumo": resumo}
    json.dump(out, open(DEST, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return out


if __name__ == "__main__":
    import sys
    o = main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/tcez", mesclar="--novo" not in sys.argv)
    print(len(o["emendas"]), "emendas;", len(o["empenhos_sem_emenda"]), "empenhos sem ligação")
    print(json.dumps(o["resumo"], ensure_ascii=False))

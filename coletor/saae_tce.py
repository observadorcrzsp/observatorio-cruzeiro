"""SAAE de Cruzeiro, ano a ano, pelos arquivos que o município entrega ao TCE-SP.

Lê despesas-cruzeiro-AAAA.csv e receitas-cruzeiro-AAAA.csv (pasta passada como
argumento ou pela função processar) e grava dados/saae-historico.json com:
- arrecadado (receitas do SAAE) e gasto (empenhado) por ano;
- gasto por grupo (pessoal, energia, produtos químicos, coleta de lixo, obras etc.);
- investimentos (obras e equipamentos) por ano.
"""
import csv
import json
import os
import re
import sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ORGAO = "AGUA E ESGOTO"


def grupo(x):
    el = (x.get("ds_elemento") or "").upper()
    h = (x.get("historico_despesa") or "").upper()
    nome = (x.get("ds_despesa") or "").upper()
    cod = re.sub(r"\D", "", el)[:6]
    if cod.startswith("3190") or cod.startswith("3191") or "OBRIGA" in el and "PATRONA" in el:
        return "Pessoal e encargos"
    if cod.startswith("44") or cod.startswith("45"):
        if "OBRA" in el or "INSTALA" in el:
            return "Obras"
        return "Equipamentos e outros investimentos"
    if cod.startswith("46") or cod.startswith("32"):
        return "Dívida (juros e amortização)"
    if "QU\u00cdMICO" in el or "QUIMICO" in el:
        return "Produtos para tratar a água"
    if "ENERGIA EL" in el or "ENERGIA" in h or "EDP" in nome or "ELEKTRO" in nome or "BANDEIRANTE" in nome:
        return "Energia elétrica"
    if re.search(r"COLETA|RES[IÍ]DUO|LIXO|ATERRO|DESTINA[CÇ][AÃ]O FINAL", h):
        return "Coleta e destinação do lixo"
    if re.search(r"SULFATO|CLORO|HIPOCLORITO|POLICLORETO|CAL HIDRAT|FL[UÚ]OR|PRODUTOS? QU[IÍ]MIC", h):
        return "Produtos para tratar a água"
    if re.search(r"COMBUST|GASOLINA|DIESEL|ETANOL|LOCA[CÇ][AÃ]O DE VE[IÍ]C", h):
        return "Veículos e combustível"
    if re.search(r"ANA\b|SP [AÁ]GUAS|DAEE|COBRAN[CÇ]A PELO USO|OUTORGA", h + " " + nome):
        return "Cobrança pelo uso da água (ANA, SP Águas)"
    return "Manutenção, materiais e outros serviços"


def processar(pasta):
    anos = {}
    for n in sorted(os.listdir(pasta)):
        m = re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)
        if not m:
            continue
        a = int(m.group(1))
        g, mes, forn = {}, 0, {}
        with open(os.path.join(pasta, n), encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                if ORGAO not in x["ds_orgao"].upper() or x["tp_despesa"] not in ("Empenhado", "Reforço", "Anulação"):
                    continue
                v = float(x["vl_despesa"].replace(",", ".")) * (-1 if x["tp_despesa"] == "Anulação" else 1)
                k = grupo(x)
                g[k] = g.get(k, 0) + v
                if k != "Pessoal e encargos":
                    nf = (x.get("ds_despesa") or "").strip()
                    f = forn.setdefault(nf, {"empenhado": 0.0, "sem_licitacao": 0.0, "grupo": {}})
                    f["empenhado"] += v
                    f["grupo"][k] = f["grupo"].get(k, 0) + v
                    if re.search(r"DISPENSA|INEXIG", (x.get("ds_modalidade_lic") or "").upper()):
                        f["sem_licitacao"] += v
                mes = max(mes, int(x["mes_referencia"]))
        rec = 0.0
        rp = os.path.join(pasta, f"receitas-cruzeiro-{a}.csv")
        if os.path.exists(rp):
            with open(rp, encoding="latin-1") as fh:
                for x in csv.DictReader(fh, delimiter=";"):
                    if ORGAO in x["ds_orgao"].upper():
                        rec += float(x["vl_arrecadacao"].replace(",", "."))
        if not g:
            continue
        anos[a] = {"ano": a, "ate_mes": mes, "gasto": round(sum(g.values()), 2),
                   "arrecadado": round(rec, 2) if rec else None,
                   "grupos": {k: round(v, 2) for k, v in sorted(g.items(), key=lambda kv: -kv[1])},
                   "fornecedores": [{"nome": n, "empenhado": round(f["empenhado"], 2), "sem_licitacao": round(f["sem_licitacao"], 2),
                                     "principal": max(f["grupo"].items(), key=lambda kv: kv[1])[0]}
                                    for n, f in sorted(forn.items(), key=lambda kv: -kv[1]["empenhado"])[:15]
                                    if f["empenhado"] > 0 and not re.search(r"AGUA E ESGOTO|INSS|INSTITUTO NACIONAL DO SEGURO", n.upper())]}
    destino = os.path.join(RAIZ, "dados", "saae-historico.json")
    antigo = {}
    if os.path.exists(destino):
        antigo = {x["ano"]: x for x in json.load(open(destino, encoding="utf-8"))}
    antigo.update(anos)
    json.dump([antigo[k] for k in sorted(antigo)], open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return anos


if __name__ == "__main__":
    for a, x in processar(sys.argv[1] if len(sys.argv) > 1 else "/tmp/tcez").items():
        print(a, x["ate_mes"], round(x["gasto"] / 1e6, 1), round((x["arrecadado"] or 0) / 1e6, 1),
              {k: round(v / 1e6, 1) for k, v in x["grupos"].items()})


API_RH = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api/rh/servidores/servidores_ativos"
COMISSAO = re.compile(r"^(ASSESSOR|DIRETOR|PROCURADOR JURIDICO|CONTROLADOR|SUPERINTENDENTE)", re.I)
CHEFIA = re.compile(r"^(CHEFE|ENCARREGADO)", re.I)


def pessoal():
    """Funcionários ativos do SAAE no portal (sem nomes): total por mês, por local e por cargo."""
    import urllib.request
    from datetime import date
    hoje = date.today()
    serie, ultimo = [], None
    a, m = 2025, 1
    while (a, m) <= (hoje.year, hoje.month):
        u = f"{API_RH}?competencia={m:02d}/{a}&id_entidade=3"
        try:
            with urllib.request.urlopen(u, timeout=90) as r:
                lst = json.load(r).get("servidores_ativos") or []
        except Exception:  # noqa: BLE001
            lst = []
        if lst:
            serie.append({"mes": f"{a}-{m:02d}", "total": len(lst),
                          "comissao": sum(1 for x in lst if COMISSAO.search(x.get("cargo") or ""))})
            ultimo = (f"{a}-{m:02d}", lst)
        m += 1
        if m > 12:
            a, m = a + 1, 1
    if not ultimo:
        return
    comp, lst = ultimo
    from collections import Counter
    def tipo(c):
        if COMISSAO.search(c):
            return "Cargos em comissão (assessores, diretores, procurador, controlador)"
        if CHEFIA.search(c):
            return "Chefias de seção e encarregados"
        return "Demais cargos"
    out = {"competencia": comp, "total": len(lst),
           "por_local": Counter((x.get("lotacao") or "Não informado").strip() or "Não informado" for x in lst).most_common(),
           "por_cargo": Counter((x.get("cargo") or "").strip() for x in lst).most_common(),
           "por_tipo": Counter(tipo(x.get("cargo") or "") for x in lst).most_common(),
           "serie": serie}
    json.dump(out, open(os.path.join(RAIZ, "dados", "saae-pessoal.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return out


def obras(pasta):
    """Soma o que foi pago (Valor Pago, TCE) a cada parte (contrato) das obras de dados/saae-obras.json, por ano."""
    caminho = os.path.join(RAIZ, "dados", "saae-obras.json")
    if not os.path.exists(caminho):
        return
    lista = json.load(open(caminho, encoding="utf-8"))
    partes = [(p, [re.compile(b) for b in p.get("busca", [])]) for o in lista for p in o["partes"]]
    acum = [{} for _ in partes]
    ult = ["" for _ in partes]
    for n in sorted(os.listdir(pasta)):
        m = re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)
        if not m:
            continue
        a = m.group(1)
        with open(os.path.join(pasta, n), encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                if ORGAO not in x["ds_orgao"].upper() or x["tp_despesa"] != "Valor Pago":
                    continue
                nome = x["ds_despesa"].upper().strip()
                for i, (p, rr) in enumerate(partes):
                    if any(r.search(nome) for r in rr):
                        acum[i][a] = acum[i].get(a, 0) + float(x["vl_despesa"].replace(",", "."))
                        d = x.get("dt_emissao_despesa") or ""
                        if len(d) >= 10:
                            ult[i] = max(ult[i], d[6:10] + "-" + d[3:5] + "-" + d[0:2])
                        break
    for i, (p, _) in enumerate(partes):
        ant = p.get("pago_por_ano", {})
        ant.update({k: round(v, 2) for k, v in acum[i].items()})
        p["pago_por_ano"] = dict(sorted(ant.items()))
        p["pago_total"] = round(sum(p["pago_por_ano"].values()), 2)
        if ult[i]:
            p["ultimo_pagamento"] = max(ult[i], p.get("ultimo_pagamento", ""))
    json.dump(lista, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


def orgaos_totais(pasta):
    """Gasto (empenhado) e arrecadação por ano da Câmara e da ESC, pelos arquivos do TCE. Grava dados/orgaos-tce.json."""
    alvo = {"camara": "CÂMARA MUNICIPAL", "esc": "ESCOLA SUPERIOR"}
    destino = os.path.join(RAIZ, "dados", "orgaos-tce.json")
    try:
        saida = json.load(open(destino, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        saida = {k: {} for k in alvo}
    for n in sorted(os.listdir(pasta)):
        m = re.match(r"(despesas|receitas)-cruzeiro-(\d{4})\.csv$", n)
        if not m:
            continue
        tipo, a = m.groups()
        tot = {k: 0.0 for k in alvo}
        mes = 0
        with open(os.path.join(pasta, n), encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                org = x["ds_orgao"].upper()
                k = next((k for k, v in alvo.items() if v in org), None)
                if not k:
                    continue
                if tipo == "despesas":
                    if x["tp_despesa"] not in ("Empenhado", "Reforço", "Anulação"):
                        continue
                    v = float(x["vl_despesa"].replace(",", ".")) * (-1 if x["tp_despesa"] == "Anulação" else 1)
                else:
                    v = float(x["vl_arrecadacao"].replace(",", "."))
                tot[k] += v
                mes = max(mes, int(x["mes_referencia"]))
        for k in alvo:
            d = saida.setdefault(k, {}).setdefault(a, {})
            d["gasto" if tipo == "despesas" else "arrecadado"] = round(tot[k], 2)
            if tipo == "despesas":
                d["ate_mes"] = mes
    json.dump(saida, open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return saida

"""Frota de veículos: o que a Prefeitura tem (patrimônio) e quanto gasta para manter a frota.

1) Veículos próprios: Portal da Transparência de Cruzeiro, módulo Patrimônio (materiais/patrimonios),
   filtrando os subtipos que são veículos e máquinas pesadas. Placa e modelo de veículo oficial são públicos.
2) Gastos: arquivos de despesas que o município entrega ao TCE-SP (valor pago), por elemento de despesa:
   combustível, peças, manutenção, aluguel de veículos e compra de veículos. Pessoa física não aparece pelo nome.
Grava dados/frota.json. Os anos antigos de gastos são mantidos do arquivo anterior (o robô só baixa os 2 últimos anos).
"""
import csv
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import io
import zipfile
import xml.etree.ElementTree as ET
from collections import defaultdict
from datetime import date, timedelta

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "dados", "frota.json")
API_PAT = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api/materiais/patrimonios"
CONSULTA_PAT = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/materiais/patrimonios"

SUBTIPOS = {
    "AMBULANCIA": "Ambulância", "CARRO": "Carro / utilitário", "VAN": "Van / micro-ônibus", "MICRO ONIBUS": "Van / micro-ônibus",
    "ONIBUS": "Ônibus", "KOMBI": "Van / micro-ônibus", "CAMINHAO": "Caminhão", "MOTO": "Moto",
    "TRATOR": "Máquina pesada", "MOTONIVELADORA": "Máquina pesada", "RETROESCAVADEIRA": "Máquina pesada",
    "REBOQUE AUTOMOTIVO": "Reboque",
}
# itens com esses subtipos que NÃO são veículo
NAO_VEICULO = re.compile(r"CARRO DE EMERG|ESTACAO TOTAL|TEODOLITO|MAQUINA DE", re.I)
ORGAOS = {"PREFEITURA MUNICIPAL DE CRUZEIRO": "prefeitura", "SERVIÇO AUTONOMO DE AGUA E ESGOTO DE CRUZEIRO": "saae",
          "CÂMARA MUNICIPAL DE CRUZEIRO": "camara"}
CATEG = [
    ("combustivel", "Combustível", lambda el, h: el.startswith("33903001")),
    ("pecas", "Peças e pneus", lambda el, h: el.startswith("33903039")),
    ("manutencao", "Oficina (manutenção)", lambda el, h: el.startswith("33903919")),
    ("locacao", "Aluguel de veículos e máquinas", lambda el, h: el[:8] in ("33903914", "33903912", "33903999") and re.search(r"LOCA[CÇ][AÃ]O DE VE[IÍ]CULO|LOCA[CÇ][AÃ]O DE (?:AUTO|CAMINH|[OÔ]NIBUS|VAN|AMBUL)|VE[IÍ]CULOS? LOCAD", h)),
    ("compra", "Compra de veículos", lambda el, h: el[:8] in ("44905248", "44905252") or (el.startswith("449052") and re.search(r"AQUISI[CÇ][AÃ]O DE VE[IÍ]CULO|VE[IÍ]CULO 0 ?KM|AMBUL[AÂ]NCIA", h))),
]
PLACA = re.compile(r"\b([A-Z]{3})[- ]?(\d[A-Z0-9]\d{2})\b")
NAO_PLACA = {"MOD", "FAB", "ANO", "LEI", "ART", "CEP", "SEI", "MPI"}
# erros de digitação nos empenhos que claramente são a mesma placa
ALIAS_PLACA = {"EJL5620": "EJI5620", "GHF5D85": "GHF4D85", "GHF4085": "GHF4D85", "EBE9047": "EBE9046", "EBE0921": "EWW0921",
               "EWW0922": "EWW0921", "EJL2620": "EJI5620", "STN8D46": "STN8B46"}
def mercosul(p):
    """Placa antiga (AAA9999) vira a equivalente Mercosul (AAA9A99): o 5º caractere 0-9 passa a A-J."""
    return p[:4] + chr(65 + int(p[4])) + p[5:] if p[4].isdigit() else p


def fmt_placa(p):
    return p[:3] + "-" + p[3:] if p[3:].isdigit() else p


CPF = re.compile(r"(?<![\d.])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d])")


ANP = ("https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/"
       "precos-revenda-e-de-distribuicao-combustiveis/shlp/mensal/mensal-estados-desde-jan2013.xlsx")


def precos_anp():
    """Preço médio de revenda em SP (ANP), por mês: gasolina comum e diesel S10. Lê o .xlsx só com a biblioteca padrão."""
    with urllib.request.urlopen(ANP, timeout=120) as r:
        z = zipfile.ZipFile(io.BytesIO(r.read()))
    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    ss = [("".join(t.text or "" for t in si.iter("{%s}t" % ns["m"]))) for si in ET.fromstring(z.read("xl/sharedStrings.xml")).findall("m:si", ns)]
    folha = sorted(n for n in z.namelist() if n.startswith("xl/worksheets/sheet"))[0]
    out = defaultdict(dict)
    for row in ET.fromstring(z.read(folha)).iter("{%s}row" % ns["m"]):
        val = {}
        for c in row.findall("m:c", ns):
            col = re.match(r"[A-Z]+", c.get("r")).group(0)
            v = c.find("m:v", ns)
            if v is None:
                continue
            val[col] = ss[int(v.text)] if c.get("t") == "s" else v.text
        if val.get("D") != "SAO PAULO" or val.get("B") not in ("GASOLINA COMUM", "OLEO DIESEL S10"):
            continue
        try:
            d = date(1899, 12, 30) + timedelta(days=int(float(val["A"])))
            out[val["B"]][d.strftime("%Y-%m")] = round(float(val["G"]), 3)
        except (KeyError, ValueError):
            continue
    return {"fonte": "ANP — Levantamento de Preços de Combustíveis, preço médio de revenda no Estado de São Paulo",
            "gasolina": dict(sorted(out["GASOLINA COMUM"].items())), "diesel_s10": dict(sorted(out["OLEO DIESEL S10"].items()))}


def num(v):
    try:
        return float((v or "0").replace(".", "").replace(",", "."))
    except ValueError:
        return 0.0


def data_js(d):
    return d.strftime("%a %b %d %Y 00:00:00 GMT-0300 (Brasilia Standard Time)")


def veiculos():
    hoje = date.today()
    q = {"ano": "undefined", "dt_inicial": data_js(date(1900, 1, 1)), "dt_final": data_js(hoje), "id_entidade": 2,
         "layout": "Período", "tipo_incorporacao": "undefined", "tipo_data": "data_aquisicao", "id_subtipo": "undefined"}
    with urllib.request.urlopen(API_PAT + "?" + urllib.parse.urlencode(q), timeout=600) as r:
        lst = json.load(r).get("patrimonios") or []
    out = []
    for x in lst:
        st = (x.get("subtipo") or "").strip().upper()
        desc = re.sub(r"\s+", " ", x.get("descricao") or "").strip()
        if st not in SUBTIPOS or NAO_VEICULO.search(st + " " + desc):
            continue
        m = re.match(r"(\d+)\s*-\s*(.*)", desc)
        plaqueta, texto = (m.group(1), m.group(2)) if m else ("", desc)
        baixa = re.search(r"\(ITEM DESINCORPORADO EM ([\d/]+)\)?", texto)
        texto_limpo = re.sub(r"\s*\(ITEM DESINCORPORADO.*$", "", texto).strip()
        placa = next((m for m in re.finditer(r"\b([A-Z]{3})-?(\d[A-Z0-9]\d{2})\b", texto_limpo.upper()) if m.group(1) not in ("MOD", "FAB", "ANO", "EXP", "MPI", "CEP")), None)
        out.append({
            "plaqueta": plaqueta, "descricao": texto_limpo, "tipo": SUBTIPOS[st],
            "ambulancia": bool(re.search(r"AMBUL", st + " " + texto_limpo, re.I)),
            "placa": (placa.group(1) + ("-" if placa.group(2).isdigit() else "") + placa.group(2)) if placa else None,
            "local": re.sub(r"\s+", " ", (x.get("localizacao") or "")).strip().title(),
            "aquisicao": x.get("data_aquisicao"), "valor": num((x.get("vl_aquisicao") or "").replace("R$", "").strip()) or None,
            "incorporacao": x.get("tipo_incorporacao"), "baixado_em": baixa.group(1) if baixa else None,
        })
    # mesma plaqueta repetida (cadastro duplicado no portal): fica a descrição mais completa
    uni = {}
    for v in out:
        k = v["plaqueta"] or v["descricao"]
        if k not in uni or len(v["descricao"]) > len(uni[k]["descricao"]):
            uni[k] = v
    return sorted(uni.values(), key=lambda v: (v["aquisicao"] or "")[-4:] + (v["aquisicao"] or "")[3:5], reverse=True)


def gastos(pasta, anterior, ambs):
    anos = sorted({int(m.group(1)) for n in os.listdir(pasta) for m in [re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)] if m})
    res = {int(k): v for k, v in (anterior or {}).items()}
    for ano in anos:
        tot = defaultdict(lambda: defaultdict(float))
        forn = defaultdict(lambda: defaultdict(float))
        mensal = defaultdict(lambda: [0.0] * 12)
        samu = defaultdict(float)
        ate = 0
        with open(os.path.join(pasta, f"despesas-cruzeiro-{ano}.csv"), encoding="latin-1", newline="") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                tp = x.get("tp_despesa")
                org = ORGAOS.get((x.get("ds_orgao") or "").strip())
                if tp == "Empenhado" and org == "prefeitura" and "SAMU" in (x.get("ds_acao") or "").upper():
                    samu[(x.get("ds_elemento") or "")[:8]] += num(x.get("vl_despesa"))
                if tp == "Empenhado" and org == "prefeitura":
                    hh = (x.get("historico_despesa") or "").upper()
                    ms = [m for m in PLACA.finditer(hh) if m.group(1) not in NAO_PLACA]
                    for k, m in enumerate(ms):
                        bruto = ALIAS_PLACA.get(m.group(1) + m.group(2), m.group(1) + m.group(2))
                        pl = mercosul(bruto)
                        # só o trecho que descreve ESTA placa: depois da placa anterior e antes da próxima
                        ini = max(m.start() - 45, ms[k - 1].end() if k else 0)
                        fim = min(m.end() + 60, ms[k + 1].start() if k + 1 < len(ms) else len(hh))
                        ctx = hh[ini:fim]
                        a = ambs[pl]
                        a["n"] += 1
                        a["formas"].add(bruto)
                        a["v"] += num(x.get("vl_despesa"))
                        d = x.get("dt_emissao_despesa") or ""
                        ym = d[6:10] + "-" + d[3:5] if len(d) >= 10 else ""
                        if ym:
                            a["de"] = min(a["de"] or ym, ym)
                            a["ate"] = max(a["ate"] or ym, ym)
                        antes, depois = hh[ini:m.start()], hh[m.end():fim]
                        # a palavra tem de descrever esta placa: sem vírgula ou " E " (outro veículo) entre ela e a placa
                        def perto(pal):
                            i = antes.rfind(pal)
                            if i >= 0 and not re.search(r",| E ", antes[i:]):
                                return True
                            j = depois.find(pal)
                            return j >= 0 and not re.search(r",| E ", depois[:j])
                        if perto("AMBUL") or perto("REV AMB"):
                            a["amb"] += 1
                        if perto("SAMU"):
                            a["samu"] += 1
                        if (perto("AMBUL") or perto("SAMU")) and not a["ex"]:
                            a["ex"] = re.sub(r"\s+", " ", ctx).strip(" .,-")
                if not org or tp not in ("Valor Pago", "Valor Liquidado"):
                    continue
                el = (x.get("ds_elemento") or "").strip()
                if tp == "Valor Liquidado":
                    if el.startswith("33903001"):
                        try:
                            mes = int(x.get("mes_referencia") or 0)
                        except ValueError:
                            mes = 0
                        if 1 <= mes <= 12:
                            mensal[org][mes - 1] += num(x.get("vl_despesa"))
                    continue
                h = (x.get("historico_despesa") or "").upper()
                for chave, _, f in CATEG:
                    if f(el, h):
                        v = num(x.get("vl_despesa"))
                        tot[org][chave] += v
                        ident = x.get("identificador_despesa") or ""
                        nome = "Pessoa física" if "CPF" in ident.upper() else re.sub(r"\s+", " ", x.get("ds_despesa") or "").strip()
                        forn[(org, chave)][CPF.sub("[CPF omitido]", nome)] += v
                        try:
                            ate = max(ate, int(x.get("mes_referencia") or 0))
                        except ValueError:
                            pass
                        break
        if not tot:
            continue
        res[ano] = {"ate_mes": ate, "orgaos": {o: {c: round(v, 2) for c, v in d.items()} for o, d in tot.items()},
                    "fornecedores": {f"{o}|{c}": [[n, round(v, 2)] for n, v in sorted(d.items(), key=lambda t: -t[1])[:5]]
                                     for (o, c), d in forn.items()},
                    # combustível: todos os postos (para o ranking de todos os anos) e o liquidado mês a mês
                    "postos": {o: [[n, round(v, 2)] for n, v in sorted(forn[(o, "combustivel")].items(), key=lambda t: -t[1])]
                               for o in tot if forn.get((o, "combustivel"))},
                    "combustivel_mensal": {o: [round(v, 2) for v in m] for o, m in mensal.items()},
                    # empenhado na ação orçamentária do SAMU (só existe a partir de 2026)
                    "samu": {"total": round(sum(samu.values()), 2), "combustivel": round(samu.get("33903001", 0), 2),
                             "pecas_manutencao": round(samu.get("33903039", 0) + samu.get("33903919", 0), 2)} if samu else None}
    return {str(k): res[k] for k in sorted(res)}


def main(pasta=None):
    try:
        ant = json.load(open(SAIDA, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        ant = {}
    out = {"atualizado": date.today().isoformat(), "categorias": [[c, n] for c, n, _ in CATEG],
           "fonte_veiculos": CONSULTA_PAT, "veiculos": ant.get("veiculos") or [], "gastos": ant.get("gastos") or {}}
    try:
        out["veiculos"] = veiculos()
        print(f"Frota: {len(out['veiculos'])} veículos no patrimônio")
    except Exception as e:  # noqa: BLE001
        print(f"Frota (patrimônio): {e}", file=sys.stderr)
    out["precos"] = ant.get("precos") or {}
    try:
        out["precos"] = precos_anp()
        print(f"Frota: preços ANP até {list(out['precos']['gasolina'])[-1]}")
    except Exception as e:  # noqa: BLE001
        print(f"Frota (ANP): {e}", file=sys.stderr)
    if pasta:
        try:
            ambs = defaultdict(lambda: {"n": 0, "v": 0.0, "de": "", "ate": "", "amb": 0, "samu": 0, "ex": "", "formas": set()})
            out["gastos"] = gastos(pasta, ant.get("gastos"), ambs)
            novas = {p: a for p, a in ambs.items() if a["amb"] + a["samu"] > 0 and a["n"] >= 2}
            velhas = {v["chave"]: v for v in (ant.get("ambulancias_gastos") or []) if v.get("chave")}
            for p, a in novas.items():
                v = velhas.get(p)
                if v:  # os anos antigos só estão no arquivo anterior
                    a["de"] = min(a["de"], v["de"]); a["ate"] = max(a["ate"], v["ate"])
            for p, v in velhas.items():
                if p not in novas:
                    novas[p] = {"n": v["mencoes"], "v": v["valor"], "de": v["de"], "ate": v["ate"], "amb": 1, "samu": 1 if v["samu"] else 0, "ex": v["trecho"],
                                "formas": set(x.replace("-", "") for x in v["placas"])}
            out["ambulancias_gastos"] = sorted(({"chave": p, "placas": sorted(fmt_placa(f) for f in a["formas"]), "mencoes": a["n"], "valor": round(a["v"], 2),
                                                 "de": a["de"], "ate": a["ate"], "samu": a["samu"] > 0, "trecho": a["ex"]} for p, a in novas.items()),
                                               key=lambda r: r["ate"], reverse=True)
            print(f"Frota: gastos de {len(out['gastos'])} anos")
        except Exception as e:  # noqa: BLE001
            print(f"Frota (gastos): {e}", file=sys.stderr)
    json.dump(out, open(SAIDA, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else None)

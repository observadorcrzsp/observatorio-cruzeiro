"""Emendas parlamentares em Cruzeiro a partir dos arquivos que o município entrega ao TCE-SP.

- Receitas (receitas-cruzeiro-AAAA.csv): cada emenda federal/estadual tem um "código de aplicação variável"
  com número e autor (ex.: "14 - Emenda parlamentar individual Especial - 202445120006 - Saulo Pedroso").
  Daí saem: autor, número, valor recebido e mês de recebimento.
- Despesas (despesas-cruzeiro-AAAA.csv): empenhos pagos com recursos de emendas (código de aplicação fixo
  800/801/802/804/900/902 ou fonte "Emendas parlamentares individuais", que inclui as emendas impositivas
  dos vereadores pagas com recursos próprios).
- Restos a pagar (cruzeiro-AAAA.zip.csv): trazem o código variável por empenho, o que permite ligar
  empenhos às emendas, e a data do que foi pago depois do ano do empenho.
Nunca grava CPF nem nome de pessoa física. Grava dados/emendas.json e dados/emendas-tce-empenhos.json
(movimentos de cada empenho, com data: é o lado do TCE na conferência com o portal da Prefeitura).
"""
import csv
import glob
import json
import os
import re
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEST = os.path.join(RAIZ, "dados", "emendas.json")
DEST_MOV = os.path.join(RAIZ, "dados", "emendas-tce-empenhos.json")
PORTAL_JSON = os.path.join(RAIZ, "dados", "emendas-portal.json")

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


def iso(d):
    """'dd/mm/aaaa' -> 'aaaa-mm-dd' (ou '' se não for data)."""
    d = str(d or "").strip()
    return "-".join(reversed(d.split("/"))) if re.match(r"\d{2}/\d{2}/\d{4}$", d) else ""


def empenhos_do_portal(caminho=None):
    """Empenhos ("nº-ano") que o portal da Prefeitura liga a alguma emenda. As datas deles interessam mesmo
    quando o código de aplicação no TCE não é de emenda."""
    alvo = set()
    try:
        with open(caminho or PORTAL_JSON, encoding="utf-8") as fh:
            for pe in json.load(fh).get("emendas", []):
                for i in pe.get("empenhos") or []:
                    m = re.search(r"(\d{4})$", str(i.get("data") or ""))
                    if m and i.get("empenho"):
                        alvo.add("%s-%s" % (str(i["empenho"]).strip(), m.group(1)))
    except Exception:  # noqa: BLE001
        pass
    return alvo


def _mov_vazio():
    return {"empenhado": 0.0, "liquidacoes": [], "pagamentos": [], "rp": {"inscrito": 0.0, "cancelamentos": []}}


def mov_despesa(mov, x, do_portal=()):
    """Acumula em `mov` uma linha do arquivo de despesas do TCE (cada linha é um movimento com a própria data).
    Pagamento negativo é estorno e fica como movimento negativo, na data em que foi lançado."""
    if "PREFEITURA" not in g(x, "ds_orgao").upper():
        return
    emp = g(x, "nr_empenho").strip()
    if not (fixo_cod(g(x, "ds_cd_aplicacao_fixo")) in FIXOS or "EMENDA" in g(x, "ds_fonte_recurso").upper() or emp in do_portal):
        return
    m = mov.setdefault(emp, _mov_vazio())
    tp, v, d = g(x, "tp_despesa"), num(g(x, "vl_despesa")), iso(g(x, "dt_emissao_despesa"))
    if tp in ("Empenhado", "Reforço"):
        m["empenhado"] += v
    elif tp == "Anulação":
        m["empenhado"] -= v
    elif tp == "Valor Liquidado" and d:
        m["liquidacoes"].append({"data": d, "valor": v})
    elif tp == "Valor Pago" and d:
        m["pagamentos"].append({"data": d, "valor": v})


_RP_COLS = ("Vl. Pago - RP Proc", "Vl. Pago - RP Não Proc", "Vl. Estorno Pago - RP Proc", "Vl. Estorno Pago - RP Não Proc",
            "Vl. Liquidado - RP Não Proc", "Vl. Estorno Liquidado - RP Não Proc", "Vl. Cancelado - RP Proc",
            "Vl. Cancelado - RP Não Proc", "Vl. Inscrito - RP Proc", "Vl. Inscrito - RP Não Proc")


def mov_restos(mov, arquivos, do_portal=()):
    """Acumula em `mov` os restos a pagar. `arquivos` é uma lista de listas de linhas (uma por arquivo anual).
    - A mesma linha aparece repetida em balancetes e em arquivos de anos diferentes: conta uma vez só
      (vale a maior repetição dentro de um mesmo balancete).
    - A coluna de estorno vem negativa; o estorno é lançado na linha do pagamento original."""
    vezes = {}
    for n_arq, linhas in enumerate(arquivos):
        for x in linhas:
            if "PREFEITURA" not in g(x, "Órgão").upper():
                continue
            emp = "%s-%s" % (g(x, "Nr. Empenho").strip(), g(x, "Ano Empenho").strip())
            if not (fixo_cod(g(x, "Cód. Aplicação - Fixo")) in FIXOS or "EMENDA" in g(x, "Fonte de Recurso").upper() or emp in do_portal):
                continue
            d = iso(g(x, "Dt. Referência"))
            vals = tuple(round(num(g(x, c)), 2) for c in _RP_COLS)
            if not d or not any(vals):
                continue
            balancete = (n_arq, g(x, "Mes Balancete"), g(x, "Ano Balancete"))
            por = vezes.setdefault((emp, d, vals), {})
            por[balancete] = por.get(balancete, 0) + 1
    inscrito = {}
    for (emp, d, vals), por in sorted(vezes.items()):
        n = max(por.values())
        pg, pg_np, est, est_np, liq, est_liq, canc, canc_np, insc, insc_np = vals
        m = mov.setdefault(emp, _mov_vazio())
        for _ in range(n):
            if abs(pg + pg_np) > 0.005:
                m["pagamentos"].append({"data": d, "valor": pg + pg_np})
            if abs(est) + abs(est_np) > 0.005:
                m["pagamentos"].append({"data": d, "valor": -(abs(est) + abs(est_np))})
            if abs(liq - abs(est_liq)) > 0.005:
                m["liquidacoes"].append({"data": d, "valor": liq - abs(est_liq)})
            if canc + canc_np > 0.005:
                m["rp"]["cancelamentos"].append({"data": d, "valor": canc + canc_np})
            inscrito[emp] = inscrito.get(emp, 0.0) + insc + insc_np
    for emp, v in inscrito.items():
        mov[emp]["rp"]["inscrito"] = v


def _em_ordem(itens):
    """Movimentos um a um (sem somar o dia: o estorno anula um pagamento específico), pagamento antes de estorno."""
    return sorted(({"data": i["data"], "valor": round(i["valor"], 2)} for i in itens if abs(i["valor"]) > 0.005),
                  key=lambda i: (i["data"], i["valor"] < 0, i["valor"]))


def _juntar(velhos, novos, ano_e, anos_desp, anos_rp):
    """Junta movimentos do arquivo anterior com os lidos agora, sem perder nem dobrar:
    - do ano do empenho (vêm das despesas daquele ano): se o ano foi relido, vale só o que foi lido agora;
    - de ano posterior (vêm dos restos a pagar): se os restos daquele ano foram relidos, vale o lido agora;
      senão fica o anterior. Como o arquivo de restos de um ano repete movimentos do ano anterior, um movimento
      igual (mesma data e valor) presente nos dois lados conta pelo maior número de vezes, não pela soma."""
    def conta(itens):
        c = {}
        for i in itens:
            k = (i["data"], round(i["valor"], 2))
            c[k] = c.get(k, 0) + 1
        return c
    cv, cn, out = conta(velhos), conta(novos), {}
    for k in set(cv) | set(cn):
        a = int(k[0][:4])
        relido = (ano_e in anos_desp) if a <= ano_e else (a in anos_rp)
        n = cn.get(k, 0) if relido else max(cv.get(k, 0), cn.get(k, 0))
        if n:
            out[k] = n
    return _em_ordem([{"data": k[0], "valor": k[1]} for k, n in out.items() for _ in range(n)])


def mesclar_mov(velho, novo, anos_desp, anos_rp):
    """Junta os movimentos lidos agora com os do arquivo anterior (o robô diário só baixa os dois últimos anos)."""
    out = {}
    for k in set(velho) | set(novo):
        mm = re.search(r"-(\d{4})$", k)
        if not mm:
            continue
        ano_e = int(mm.group(1))
        v, n = velho.get(k) or _mov_vazio(), novo.get(k) or _mov_vazio()
        m = {"empenhado": round(n["empenhado"] if ano_e in anos_desp else v.get("empenhado", 0.0), 2)}
        for c in ("liquidacoes", "pagamentos"):
            m[c] = _juntar(v.get(c) or [], n.get(c) or [], ano_e, anos_desp, anos_rp)
        vrp, nrp = v.get("rp") or {}, n.get("rp") or {}
        m["rp"] = {"inscrito": round(max(vrp.get("inscrito") or 0.0, nrp.get("inscrito") or 0.0), 2),
                   "cancelamentos": _juntar(vrp.get("cancelamentos") or [], nrp.get("cancelamentos") or [], ano_e, set(), anos_rp)}
        out[k] = m   # fica mesmo zerado: empenho todo anulado também é um registro do TCE
    return dict(sorted(out.items(), key=lambda kv: (kv[0][-4:], kv[0])))


def gravar_mov(caminho, publicado_ate, empenhos):
    """Um empenho por linha: o arquivo é grande e muda pouco de um dia para o outro."""
    with open(caminho, "w", encoding="utf-8") as fh:
        fh.write('{"atualizado": %s,\n"fonte": %s,\n"publicado_ate": %s,\n"empenhos": {\n' % (
            json.dumps(date.today().isoformat()),
            json.dumps("Despesas e restos a pagar que a Prefeitura de Cruzeiro entrega ao TCE-SP (Audesp). Um registro por empenho (nº-ano): valor empenhado, liquidações e pagamentos com data (negativo = estorno) e restos a pagar.", ensure_ascii=False),
            json.dumps(publicado_ate)))
        fh.write(",\n".join("%s: %s" % (json.dumps(k), json.dumps(v, ensure_ascii=False, separators=(",", ":"))) for k, v in empenhos.items()))
        fh.write("\n}}\n")


def mesclar_rendimento(novo_mes, velho, anos_rec):
    """Rendimento mês a mês: o que foi lido agora mais os meses, do arquivo anterior, de anos que não foram
    baixados nesta rodada. Sem isso o rendimento de anos antigos se perde quando o robô deixa de baixá-los.
    `velho` é o campo `rendimentos` do arquivo anterior: {"total", "meses"}; no formato antigo era só um número,
    sem os meses, e nesse caso não há o que preservar."""
    mes = dict(novo_mes)
    for r in (velho.get("meses") or []) if isinstance(velho, dict) else []:
        if int(r["mes"][:4]) not in anos_rec:
            mes[r["mes"]] = mes.get(r["mes"], 0.0) + r["valor"]
    return mes


def rendimentos_obj(mes):
    """{mês: valor} -> {"total", "meses": [{"mes", "valor"}]}"""
    meses = [{"mes": k, "valor": round(v, 2)} for k, v in sorted(mes.items()) if abs(v) > 0.005]
    return {"total": round(sum(r["valor"] for r in meses), 2), "meses": meses}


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
                                          "recebido": 0.0, "rendimentos": {}, "recebimentos": {}, "empenhos": []}
                v = num(g(x, "vl_arrecadacao"))
                k = "%d-%02d" % (ano, int(g(x, "mes_referencia") or 0))
                if rend:
                    e["rendimentos"][k] = e["rendimentos"].get(k, 0.0) + v
                else:
                    e["recebido"] += v
                    e["recebimentos"][k] = e["recebimentos"].get(k, 0.0) + v

    # Empenhos (despesas do ano), agregados por empenho
    gastos = {}
    do_portal = empenhos_do_portal()
    mov = {}  # movimentos com data, por empenho: o lado do TCE na conferência com o portal
    publicado = ""  # último mês que o TCE já publicou
    for f in sorted(glob.glob(os.path.join(pasta, "despesas-cruzeiro-*.csv"))):
        ano = int(re.search(r"(\d{4})", os.path.basename(f)).group(1))
        with open(f, encoding="latin-1") as fh:
            for x in csv.DictReader(fh, delimiter=";"):
                try:
                    publicado = max(publicado, "%d-%02d" % (ano, int(g(x, "mes_referencia") or 0)))
                except ValueError:
                    pass
                mov_despesa(mov, x, do_portal)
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
    anos_rp = set()
    restos = []
    for f in sorted(glob.glob(os.path.join(pasta, "cruzeiro-*.zip.csv"))):
        anos_rp.add(int(re.search(r"(\d{4})", os.path.basename(f)).group(1)))
        with open(f, encoding="latin-1") as fh:
            linhas = list(csv.DictReader(fh, delimiter=";"))
        restos.append(linhas)
        for x in linhas:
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
    mov_restos(mov, restos, do_portal)

    # Mescla com o arquivo anterior: o robô diário só baixa os dois últimos anos
    antigos_emp = []
    rend_velho = {}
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
                novo.update({"id": "e%d" % (len(emendas) + 1), "recebido": 0.0, "rendimentos": {}, "recebimentos": {}, "empenhos": []})
                emendas[chave] = novo
            e = emendas[chave]
            rend_velho[chave] = ve.get("rendimentos")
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

    for chave, e in emendas.items():
        e["rendimentos"] = mesclar_rendimento(e["rendimentos"], rend_velho.get(chave), anos_rec)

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
        e["rendimentos"] = rendimentos_obj(e["rendimentos"])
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

    # Movimentos por empenho, em arquivo próprio
    velho_mov = {}
    if mesclar and os.path.exists(DEST_MOV):
        try:
            velho_mov = json.load(open(DEST_MOV, encoding="utf-8"))
        except Exception:  # noqa: BLE001
            velho_mov = {}
    gravar_mov(DEST_MOV, max(publicado, velho_mov.get("publicado_ate") or ""),
               mesclar_mov(velho_mov.get("empenhos") or {}, mov, anos_desp, anos_rp))
    return out


if __name__ == "__main__":
    import sys
    o = main(sys.argv[1] if len(sys.argv) > 1 else "/tmp/tcez", mesclar="--novo" not in sys.argv)
    print(len(o["emendas"]), "emendas;", len(o["empenhos_sem_emenda"]), "empenhos sem ligação")
    print(json.dumps(o["resumo"], ensure_ascii=False))

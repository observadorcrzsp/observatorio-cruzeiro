"""Junta, por emenda, o que o portal da Prefeitura e o TCE-SP dizem, e confere um com o outro.

Entradas (todas já coletadas pelos outros módulos):
- dados/emendas-portal.json       portal da Prefeitura: emenda, empenhos, liquidações e pagamentos com data
- dados/emendas.json              TCE: mês da chegada do dinheiro e rendimento mês a mês
- dados/emendas-tce-empenhos.json TCE: movimentos de cada empenho (despesas do ano e restos a pagar)
- dados/licitacoes-prefeitura-*.json, dados/emendas-transferegov.json, dados/emendas-manuais.json

Saídas:
- dados/emendas-resumo.json   uma linha por emenda, com o resumo da conferência (é o que a lista usa)
- dados/emendas/<id>.json     o objeto completo de cada emenda (é o que a página de detalhe usa)

A emenda é o objeto principal; o empenho fica dentro dela; os pagamentos, dentro do empenho; o processo de compra
é uma referência do empenho. Cada dado guarda o valor de cada fonte e a situação da conferência.
Nenhum campo é juízo de valor: só fatos com a fonte. Pessoa física nunca tem nome, documento nem histórico.
"""
import glob
import json
import os
import re
import unicodedata
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
PASTA = os.path.join(DADOS, "emendas")
RESUMO = os.path.join(DADOS, "emendas-resumo.json")

URL_PORTAL = "https://pmcruzeiro.geosiap.net.br/portal-transparencia"
URL_ANEXO = URL_PORTAL + "/api/emendas_parlamentares/anexo?id_anexo=%s"
URL_TCE = "https://transparencia.tce.sp.gov.br/municipio/cruzeiro"
URL_TCE_CSV = "https://transparencia.tce.sp.gov.br/sites/default/files/csv/%s-cruzeiro-%s.zip"
URL_TCE_RESTOS = "https://transparencia.tce.sp.gov.br/sites/default/files/dados/planilhas/restos/cruzeiro-%s.zip"

# Situações da conferência entre o portal e o TCE
CONFERE, SO_TCE, AGUARDA, DIVERGE, EXPLICADA = "confere", "so_no_tce", "tce_aguardando", "diverge", "explicada"
# Só para o rendimento, que não recebe carimbo de valor (o portal só mostra uma parte dele)
PARCIAL, IGUAL = "portal_parcial", "igual"

# Motivos: lista fechada. O texto que o leitor vê é escrito uma vez, na página, para cada código.
MOTIVOS = {
    "emenda_ausente_do_portal": "a emenda consta no TCE e não está no módulo de emendas do portal",
    "portal_sem_valor_repassado": "o portal tem a emenda, mas não mostra o valor repassado",
    "sem_registro_no_tce": "o portal mostra o dado e o TCE não tem registro dele",
    "valores_diferentes": "as duas fontes têm o dado, com valores diferentes",
    "datas_diferentes": "as duas fontes têm o mesmo total, em datas diferentes",
    "mes_nao_publicado": "o TCE ainda não publicou o mês",
    "pagamento_ausente_no_portal": "o TCE registra pagamento que o portal não mostra",
    "pagamento_ausente_no_tce": "o portal mostra pagamento, em mês já publicado, que o TCE não registra",
    "pagamento_estornado_e_refeito": "o pagamento foi estornado e refeito; cada fonte lança o estorno numa data",
    "tce_igual_ao_modulo_de_empenhos": "o TCE bate com o módulo de empenhos do portal; só o módulo de emendas difere",
    "retencao_fora_do_modulo_de_emendas": "o módulo de emendas mostra o valor líquido, sem o que foi retido na liquidação",
    "modulo_de_emendas_difere": "o módulo de emendas mostra um valor pago diferente do módulo de empenhos, sem explicação nos dados",
    "portal_sem_conta_cadastrada": "o portal não tem a conta bancária da emenda e não mostra rendimento",
    "portal_sem_rendimento": "o portal tem a conta da emenda, mas não mostra rendimento",
    "codigo_tce_generico": "o portal diz transferência especial; o TCE usa o código de emenda individual comum (800)",
    "tce_indica_transferencia_especial": "o TCE indica transferência especial; o portal diz finalidade definida",
    "sem_consulta_no_portal": "não foi possível consultar os pagamentos deste empenho no portal",
    "propostas_iguais_no_tce": "o TCE tem mais de uma proposta com o mesmo valor, ano e autor desta emenda; os dados não dizem qual é a dela",
}


# ---------------------------------------------------------------- utilidades

def dig(t):
    return re.sub(r"\D", "", str(t or ""))


def sem_acento(t):
    return unicodedata.normalize("NFD", str(t or "")).encode("ascii", "ignore").decode().lower()


def iso(d):
    d = str(d or "").strip()
    if re.match(r"\d{2}/\d{2}/\d{4}", d):
        return "-".join(reversed(d[:10].split("/")))
    return d[:10] if re.match(r"\d{4}-\d{2}-\d{2}", d) else None


def dias(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def meses(a, b):
    """Meses entre dois 'aaaa-mm...' (só ano e mês contam)."""
    return (int(b[:4]) - int(a[:4])) * 12 + int(b[5:7]) - int(a[5:7])


def sem_cpf(t):
    return re.sub(r"(?<![\d.])\d{3}\.?\d{3}\.?\d{3}-?\d{2}(?![\d])", "[CPF omitido]", str(t or ""))


def titulo(n):
    """Nome todo em maiúsculas vira 'Nome Assim' (mesma regra da página)."""
    n = str(n or "")
    if n != n.upper():
        return n
    t = re.sub(r"(^|\s)(\S)", lambda m: m.group(1) + m.group(2).upper(), n.lower())
    return re.sub(r" (De|Da|Do|Dos|Das) ", lambda m: m.group(0).lower(), t)


def rend_tce(t):
    """Rendimento da emenda no TCE como (total, meses). Aceita o formato antigo, em que era só um número."""
    r = (t or {}).get("rendimentos")
    if isinstance(r, dict):
        return r.get("total") or 0.0, r.get("meses") or []
    return (r or 0.0), []


def conf(situacao, motivo=None):
    assert motivo is None or motivo in MOTIVOS, motivo
    return {"situacao": situacao, "motivo": motivo} if motivo else {"situacao": situacao}


# ---------------------------------------------------------------- pagamentos e estornos

def _ordem(m):
    """Ordem em que os movimentos aconteceram: pela data e, no mesmo dia, pelo número do lançamento de caixa
    (o portal informa). Sem o lançamento (TCE), no mesmo dia o pagamento vem antes do estorno."""
    n = re.match(r"(\d+)", str(m.get("lancamento") or ""))
    return (m["data"], int(n.group(1)) if n else (10 ** 9 if m["valor"] < 0 else 0), m["valor"] < 0)


def resolver_estornos(movs):
    """Recebe movimentos [{data, valor}] (negativo = estorno) e devolve os mesmos, na ordem em que aconteceram,
    com `restante` em cada pagamento: quanto dele continua valendo depois dos estornos.
    O estorno anula o pagamento mais recente antes dele que tenha o mesmo valor; se não houver um de mesmo
    valor, abate do mais recente. Assim as duas fontes chegam ao mesmo pagamento efetivo, embora o portal lance
    o estorno na data em que ele foi feito e o TCE, na linha do pagamento original."""
    itens = [dict(m, restante=m["valor"] if m["valor"] > 0 else 0.0) for m in sorted(movs, key=_ordem)]
    for n, e in enumerate(itens):
        if e["valor"] >= 0:
            continue
        falta = -e["valor"]
        antes = [i for i in reversed(itens[:n]) if i["valor"] > 0 and i["restante"] > 0.005] or \
                [i for i in itens[n:] if i["valor"] > 0 and i["restante"] > 0.005]
        # ordem de preferência: pagamento de mesmo valor no mesmo dia; pagamento do mesmo dia que comporte o
        # estorno (o TCE às vezes soma o dia numa linha só); o mais recente de mesmo valor; o mais recente
        igual = [i for i in antes if abs(i["restante"] - falta) <= 0.005]
        no_dia = [i for i in antes if i["data"] == e["data"]]
        escolha = [i for i in igual if i["data"] == e["data"]][:1] or [i for i in no_dia if i["restante"] >= falta - 0.005][:1] or igual[:1]
        for i in (escolha or antes):
            tira = min(i["restante"], falta)
            i["restante"] = round(i["restante"] - tira, 2)
            falta = round(falta - tira, 2)
            if falta <= 0.005:
                break
    return itens


def efetivos_por_dia(movs):
    """Total que continua pago em cada dia, depois de abatidos os estornos."""
    d = {}
    for i in resolver_estornos(movs or []):
        if i["valor"] > 0 and i["restante"] > 0.005:
            d[i["data"]] = round(d.get(i["data"], 0.0) + i["restante"], 2)
    return d


def saldo_por_dia(movs):
    d = {}
    for i in movs or []:
        d[i["data"]] = round(d.get(i["data"], 0.0) + i["valor"], 2)
    return {k: v for k, v in d.items() if abs(v) > 0.005}


def conferir_pagamentos(portal, tce, publicado_ate):
    """Compara os pagamentos efetivos (por dia) das duas fontes. `portal` e `tce` são listas de movimentos, ou
    None quando a fonte não tem o empenho. Devolve None quando não há pagamento em nenhuma das duas."""
    pe, te = efetivos_por_dia(portal), efetivos_por_dia(tce)
    if not pe and not te:
        return None
    if portal is None:
        return conf(SO_TCE, "sem_consulta_no_portal")
    dif_p = [d for d in pe if abs(pe[d] - te.get(d, 0.0)) > 0.01]   # dias em que o portal tem algo que o TCE não confirma
    dif_t = [d for d in te if abs(te[d] - pe.get(d, 0.0)) > 0.01]
    if not dif_p and not dif_t:
        # o total de cada dia bate; se o saldo bruto por dia não batia, é porque houve estorno lançado em datas diferentes
        if saldo_por_dia(portal) != saldo_por_dia(tce or []):
            return conf(EXPLICADA, "pagamento_estornado_e_refeito")
        return conf(CONFERE)
    if not dif_t and all(d not in te and d[:7] > (publicado_ate or "") for d in dif_p):
        return conf(AGUARDA, "mes_nao_publicado")
    if not dif_p:
        return conf(SO_TCE, "pagamento_ausente_no_portal")
    if not dif_t and all(d not in te for d in dif_p):
        return conf(DIVERGE, "pagamento_ausente_no_tce")
    igual_total = abs(sum(pe.values()) - sum(te.values())) <= 0.01
    return conf(DIVERGE, "datas_diferentes" if igual_total else "valores_diferentes")


def conferir_empenhado(portal_emendas, portal_empenhos, tce, data_empenho, publicado_ate):
    """`tce` é o valor empenhado no TCE, ou None se o empenho não está lá."""
    if tce is None:
        if data_empenho and data_empenho[:7] > (publicado_ate or ""):
            return conf(AGUARDA, "mes_nao_publicado")
        return conf(DIVERGE, "sem_registro_no_tce")
    if abs(tce - (portal_emendas or 0)) <= 0.5:
        return conf(CONFERE)
    if portal_empenhos is not None and abs(tce - portal_empenhos) <= 0.5:
        return conf(EXPLICADA, "tce_igual_ao_modulo_de_empenhos")
    return conf(DIVERGE, "valores_diferentes")


def conferir_chegada(repassado_portal, recebido_tce):
    """`recebido_tce` é None quando a emenda não foi encontrada no TCE. Devolve None se o dinheiro não chegou."""
    rp = repassado_portal or 0
    if recebido_tce is None:
        return conf(DIVERGE, "sem_registro_no_tce") if rp > 0.5 else None
    if abs(rp - recebido_tce) <= 0.5:
        return conf(CONFERE) if rp > 0.5 else None
    if rp <= 0.5:
        return conf(SO_TCE, "portal_sem_valor_repassado")
    return conf(DIVERGE, "valores_diferentes")


def conferir_rendimento(portal, tce, tem_conta):
    """O rendimento não recebe carimbo de valor: o portal só o mostra para emenda com conta cadastrada, e só de
    parte do período. A fonte completa é o TCE. `tce` é None quando a emenda não está no TCE."""
    p, t = portal or 0, tce or 0
    if p <= 0.5 and t <= 0.5:
        return None
    if tce is None:
        return conf(DIVERGE, "sem_registro_no_tce")
    if p <= 0.5:
        return conf(SO_TCE, "portal_sem_rendimento" if tem_conta else "portal_sem_conta_cadastrada")
    if abs(p - t) <= 0.5:
        return conf(IGUAL)
    return conf(AGUARDA, "mes_nao_publicado") if p > t else conf(PARCIAL)


# ---------------------------------------------------------------- classificação

def classificar(esfera, tipo_portal, tce):
    """Autoria, forma de repasse e se é 'emenda Pix'. `impositiva` é dedução (não vem das fontes)."""
    tp = sem_acento(tipo_portal)
    tt = sem_acento((tce or {}).get("tipo"))
    desc = sem_acento((tce or {}).get("descricao"))
    cod = str((tce or {}).get("codigo_aplicacao") or "").split(".")[0] or None
    base = tp or tt
    autoria = "bancada" if "bancada" in base else "comissao" if "comiss" in base else "individual" if (base or esfera == "municipal") else None
    esp_portal = "transferencia especial" in tp
    esp_tce = bool(tce) and (cod == "802" or "transferencia especial" in desc)
    especial = esp_portal or (not tipo_portal and esp_tce)
    repasse = "transferência especial" if especial else ("finalidade definida" if base else None)
    c = None
    if tipo_portal and tce:
        if esp_portal and cod != "802":
            c = conf(DIVERGE, "codigo_tce_generico")
        elif not esp_portal and esp_tce:
            c = conf(DIVERGE, "tce_indica_transferencia_especial")
        else:
            c = conf(CONFERE)
    elif tce:
        c = conf(SO_TCE, "emenda_ausente_do_portal")
    return {"autoria": autoria, "repasse": repasse, "pix": bool(especial and esfera == "federal"),
            "impositiva": {"valor": autoria in ("individual", "bancada"), "deduzido_de": "autoria (%s)" % autoria} if autoria else None,
            "fontes": {"portal": tipo_portal or None,
                       "tce": {"codigo_aplicacao": cod, "tipo": tce.get("tipo"), "descricao": tce.get("descricao")} if tce else None},
            "conferencia": c}


# ---------------------------------------------------------------- casamento portal × TCE

def casar(portal, tce):
    """Devolve {id da emenda no portal: emenda do TCE} e o conjunto de ids do TCE já usados. Duas passadas,
    as mesmas da página: (1) pelo número; (2) o TCE registra emendas do Fundo Nacional de Saúde pelo nº da
    proposta, então junta quando batem esfera, ano, valor (centavo a centavo) e autor (ou o tipo, nas coletivas)."""
    # (1) pelo número, sem pontuação e sem zero à esquerda. O portal repete o mesmo número em mais de um registro
    # (variando só a pontuação) e o TCE divide uma emenda em capital e custeio: quando o número se repete em uma
    # das fontes, o par é decidido pelo valor, e cada registro do TCE serve a uma única emenda do portal.
    def chave(n):
        return dig(n).lstrip("0")
    grupos = {}
    for t in tce:
        if t.get("numero") and chave(t["numero"]):
            grupos.setdefault(chave(t["numero"]), ([], []))[1].append(t)
    for p in portal:
        if p["esfera"] != "municipal" and chave(p.get("numero")) in grupos:
            grupos[chave(p["numero"])][0].append(p)
    par, usados = {}, set()

    def juntar(p, t):
        par[p["id"]] = t
        usados.add(t["id"])
    for ps, ts in grupos.values():
        if len(ps) == 1 and len(ts) == 1:
            juntar(ps[0], ts[0])
            continue
        for t in ts:
            for p in ps:
                if p["id"] not in par and any(v > 0.5 and abs(v - (t.get("recebido") or 0)) <= 0.5 for v in (p.get("repassado") or 0, p.get("indicado") or 0)):
                    juntar(p, t)
                    break
        sobra_p, sobra_t = [p for p in ps if p["id"] not in par], [t for t in ts if t["id"] not in usados]
        if len(sobra_p) == 1 and len(sobra_t) == 1 and len(ps) == 1:
            juntar(sobra_p[0], sobra_t[0])   # uma emenda do portal com valor diferente do TCE: a conferência da chegada mostra

    def toks(a):
        return [w for w in re.split(r"[^a-z]+", sem_acento(a)) if len(w) > 3]

    def coletiva(x):
        m = re.search(r"bancada|comiss", sem_acento(x))
        return m.group(0) if m else ""
    # (2) pela proposta. Só junta quando o par é único dos dois lados. Se mais de uma emenda do portal serve à
    # mesma proposta (ou o contrário), ninguém é escolhido: a emenda fica marcada como ambígua, com as candidatas.
    def serve(p, t):
        if p["id"] in par or p["esfera"] != t["esfera"] or ano_da_emenda(p) != int(t["primeiro_recebimento"][:4]) or abs((p.get("indicado") or 0) - t["recebido"]) > 0.5:
            return False
        ct = coletiva(t.get("autor"))
        if ct:
            return coletiva("%s %s" % (p.get("tipo") or "", titulo(p.get("autor")))) == ct
        return any(w in toks(titulo(p.get("autor"))) for w in toks(t.get("autor")))
    livres = [t for t in tce if t["id"] not in usados and (t.get("recebido") or 0) > 0.5 and t.get("primeiro_recebimento")]
    do_t = {t["id"]: [p for p in portal if serve(p, t)] for t in livres}
    do_p = {}
    for t in livres:
        for p in do_t[t["id"]]:
            do_p.setdefault(p["id"], []).append(t)
    ambiguos = {}
    for t in livres:
        ps = do_t[t["id"]]
        if len(ps) == 1 and len(do_p[ps[0]["id"]]) == 1:
            juntar(ps[0], t)
        elif ps:
            usados.add(t["id"])   # não vira emenda "só no TCE": o dinheiro seria contado duas vezes
            for p in ps:
                ambiguos[p["id"]] = do_p[p["id"]]
    return par, usados, ambiguos


def tce_comum(cands):
    """O que as propostas candidatas têm em comum (valor e mês de chegada). Rendimento e empenhos são de cada
    proposta e não podem ser atribuídos à emenda."""
    a = cands[0]
    mesmo = lambda c: all(x.get(c) == a.get(c) for x in cands)  # noqa: E731
    cod = {str(x.get("codigo_aplicacao") or "").split(".")[0] for x in cands}
    return {"id": None, "esfera": a["esfera"], "tipo": a.get("tipo") if mesmo("tipo") else None, "autor": a.get("autor") if mesmo("autor") else None,
            "codigo_aplicacao": cod.pop() if len(cod) == 1 else None, "descricao": None, "numero": None,
            "recebido": a["recebido"], "primeiro_recebimento": a.get("primeiro_recebimento") if mesmo("primeiro_recebimento") else None,
            "recebimentos": a.get("recebimentos") if mesmo("recebimentos") else [], "rendimentos": {"total": 0.0, "meses": []}, "empenhos": []}


def ano_da_emenda(p):
    m = re.match(r"(\d{4})\.", str(p.get("numero") or "")) if p["esfera"] == "municipal" else None
    return int(m.group(1)) if m else int(p.get("ano") or 0)


# ---------------------------------------------------------------- empenho

def credor_obj(txt):
    """'NOME - 00.000.000/0000-00' -> empresa; qualquer outra coisa -> pessoa física, sem nome nem documento."""
    t = str(txt or "").strip()
    m = re.search(r"\s*-?\s*(\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2})\s*$", t)
    if m:
        return {"tipo": "empresa", "nome": t[:m.start()].strip(" -"), "cnpj": m.group(1)}
    if t and t.lower() != "pessoa física" and not re.search(r"\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2}", t):
        return {"tipo": "empresa", "nome": t, "cnpj": None}   # TCE: já vem só o nome quando é CNPJ
    return {"tipo": "pessoa física"} if t else None


def montar_empenho(numero, ano, data, credor, historico, v_emendas, portal, tce, publicado_ate):
    """`v_emendas`: empenhado/liquidado/pago do módulo de emendas (ou do TCE antigo, nas emendas só do TCE).
    `portal`: empenho do portal já com id, processo, liquidações e movimentos (ou None). `tce`: movimentos do TCE."""
    portal = portal or {}
    pm = portal.get("movimentos") if "movimentos" in portal else None
    tm = tce["pagamentos"] if tce else None
    pe, te = efetivos_por_dia(pm), efetivos_por_dia(tm)
    tot_p = round(sum(pe.values()), 2) if pm is not None else None
    tot_t = round(sum(te.values()), 2) if tce else None
    liq = portal.get("liquidacoes") if portal.get("liquidacoes") else [dict(i) for i in (tce or {}).get("liquidacoes") or [] if i["valor"] > 0]
    dias_liq = {i["data"] for i in portal.get("liquidacoes") or []} | {i["data"] for i in (tce or {}).get("liquidacoes") or []}

    # Módulo de emendas × total pago: a diferença costuma ser o que foi retido no dia da liquidação
    pago_em = v_emendas.get("pago") or 0
    total = tot_p if tot_p is not None else tot_t
    base = pm if pm is not None else (tm or [])
    resolvidos = resolver_estornos(base)
    retencao = set()
    modulo = None
    if portal and total is not None and (pago_em > 0.5 or total > 0.5):
        if abs(total - pago_em) <= 1:
            modulo = conf(IGUAL)
        else:
            no_dia = [i for i in resolvidos if i["valor"] > 0 and i["restante"] > 0.005 and i["data"] in dias_liq]
            if total > pago_em and abs((total - pago_em) - sum(i["restante"] for i in no_dia)) <= 1:
                modulo = conf(EXPLICADA, "retencao_fora_do_modulo_de_emendas")
                retencao = {id(i) for i in no_dia}
            else:
                modulo = conf(DIVERGE, "modulo_de_emendas_difere")

    pagamentos = []
    for i in resolvidos:
        if i["valor"] < 0:
            item = {"data": i["data"], "valor": i["valor"], "tipo": "estorno"}
        else:
            item = {"data": i["data"], "valor": i["valor"], "tipo": "retenção" if id(i) in retencao else "pagamento"}
            if i["restante"] < i["valor"] - 0.005:
                item["estornado"] = round(i["valor"] - i["restante"], 2)
        if i.get("lancamento"):
            item["lancamento"] = i["lancamento"]
        if pm is not None:
            item["portal"] = True
            if item["tipo"] != "estorno" and "estornado" not in item:
                item["tce"] = abs(pe.get(i["data"], 0) - te.get(i["data"], 0)) <= 0.01
        else:
            item["portal"], item["tce"] = False, True
        pagamentos.append(item)
    if pm is not None:
        for d in sorted(te):
            if d not in pe:
                pagamentos.append({"data": d, "valor": te[d], "tipo": "pagamento", "portal": False, "tce": True})
    pagamentos.sort(key=lambda i: (i["data"], i["tipo"] == "estorno"))

    ao_credor = sorted(i["data"] for i in pagamentos if i["tipo"] == "pagamento" and "estornado" not in i)
    vencs = sorted(l["nota_fiscal"]["vencimento"] for l in portal.get("liquidacoes") or [] if (l.get("nota_fiscal") or {}).get("vencimento"))
    prazos = None
    if data and ao_credor:
        prazos = {"dias_empenho_ate_1o_pagamento": dias(data, ao_credor[0]), "dias_empenho_ate_ultimo_pagamento": dias(data, ao_credor[-1])}
        if vencs:
            prazos["dias_1o_vencimento_nf_ate_1o_pagamento"] = dias(vencs[0], ao_credor[0])

    # A lista de empenhos do portal soma o valor do empenho de novo a cada virada de ano em que ele fica sem pagar
    # (inscrito em restos a pagar): 2x depois de uma virada, 3x depois de duas. O TCE e o módulo de emendas trazem
    # o valor uma vez só. Por isso esse valor só é mostrado quando um dos dois o confirma.
    emp_lista = portal.get("empenhado_empenhos")
    if emp_lista is not None and not (abs(emp_lista - (v_emendas.get("empenhado") or 0)) <= 0.5 or (tce and abs(emp_lista - tce["empenhado"]) <= 0.5)):
        emp_lista = None
    c = credor_obj(credor)
    pf = bool(c) and c["tipo"] == "pessoa física"
    e = {
        "numero": str(numero), "ano": ano, "data": data, "credor": c,
        "historico": None if pf else (sem_cpf(historico).strip() or None),
        "empenhado": {"portal": v_emendas.get("empenhado") if portal or not tce else None,
                      "portal_empenhos": emp_lista,
                      "tce": tce["empenhado"] if tce else None},
        "liquidacoes": liq,
        "pagamentos": pagamentos,
        "pago": {"portal_emendas": pago_em if portal else None, "portal_empenhos": tot_p, "tce": tot_t,
                 "ultimo_pagamento": ao_credor[-1] if ao_credor else None},
        "restos_a_pagar": None,
        "prazos": prazos,
        "processo": None,
    }
    if portal:
        e["empenhado"]["conferencia"] = conferir_empenhado(v_emendas.get("empenhado"), portal.get("empenhado_empenhos"),
                                                           tce["empenhado"] if tce else None, data, publicado_ate)
        cp = conferir_pagamentos(pm, tm, publicado_ate) if (pm is not None or tce) else None
        if cp is None and pm is None and pago_em > 0.5:
            cp = conf(DIVERGE, "sem_consulta_no_portal") if not tce else cp
        e["pago"]["conferencia"] = cp
        e["pago"]["modulo_emendas"] = modulo
    else:
        e["empenhado"]["conferencia"] = conf(SO_TCE, "emenda_ausente_do_portal")
        e["pago"]["conferencia"] = conf(SO_TCE, "emenda_ausente_do_portal") if te else None
    if tce:
        rp = tce.get("rp") or {}
        if (rp.get("inscrito") or 0) > 0.005 or rp.get("cancelamentos"):
            e["restos_a_pagar"] = {"inscrito": rp.get("inscrito") or 0.0,
                                   "cancelado": round(sum(i["valor"] for i in rp.get("cancelamentos") or []), 2),
                                   "pago": round(sum(v for d, v in te.items() if int(d[:4]) > ano), 2)}
    return e


TIPOS_COM_LICITACAO = ("Licitação", "Adesão à ata de registro de preço")


def _sem_zeros(numero):
    """'093/2023' e '93/2023' são o mesmo edital."""
    return "/".join(p.lstrip("0") or "0" for p in str(numero or "").strip().split("/"))


def montar_processo(proc, licitacoes, credor, chegada):
    """`proc`: processo de compra do empenho, como veio do portal. `licitacoes`: {'nº/ano': [licitações coletadas]}.
    Devolve (referência para o empenho, licitação completa ou None)."""
    if not proc or not proc.get("tipo"):
        return None, None
    ref = {"tipo": proc["tipo"], "numero": proc.get("numero"), "modalidade": proc.get("modalidade"),
           "numero_modalidade": proc.get("numero_modalidade")}
    # Dispensa, compra direta e "outros" têm numeração própria: o nº 1/2025 de uma dispensa não é o processo 1/2025
    # de um pregão. As licitações coletadas não trazem dispensas, então esses empenhos ficam sem vínculo.
    if proc["tipo"] not in TIPOS_COM_LICITACAO:
        return ref, None
    cnpj = dig((credor or {}).get("cnpj"))
    cands = licitacoes.get(proc.get("numero") or "") or []
    edital = _sem_zeros(proc.get("numero_modalidade"))
    lic = next((l for l in cands if edital and _sem_zeros(l.get("edital")) == edital), None)
    ref["vinculo"] = "edital" if lic else None
    if not lic and cnpj:
        # O portal às vezes digita o edital errado no empenho (12/2022 por 20/2022). Só aceita o processo de mesmo
        # número quando o credor do empenho está entre os vencedores dele.
        lic = next((l for l in cands if cnpj in {dig(v.get("cnpj")) for v in l.get("vencedores") or [] if v.get("cnpj")}), None)
        ref["vinculo"] = "processo_e_credor" if lic else None
    if not lic:
        return ref, None
    venc = []
    for v in lic.get("vencedores") or []:
        venc.append({"tipo": "pessoa física", "valor": v.get("valor")} if v.get("pessoa_fisica") else
                    {"tipo": "empresa", "nome": v.get("nome"), "cnpj": v.get("cnpj"), "valor": v.get("valor")})
    ref["credor_consta_entre_vencedores"] = (cnpj in {dig(v.get("cnpj")) for v in venc if v.get("cnpj")}) if cnpj and venc else None
    hom = iso((lic.get("datas") or {}).get("homologacao"))
    completo = {
        "numero": lic.get("processo"), "tipo": proc["tipo"], "modalidade": lic.get("modalidade"), "edital": lic.get("edital"),
        "forma": lic.get("tipo"), "situacao": lic.get("situacao"), "objeto": sem_cpf(lic.get("objeto")) or None,
        "valor_estimado": lic.get("valor_estimado"), "valor_homologado": lic.get("valor_homologado"),
        "homologacao": hom, "vencedores": venc,
        "homologada_antes_da_chegada": (hom[:7] < chegada if hom[:7] != chegada else None) if hom and chegada else None,
        "documentos": [{"nome": a.get("nome"), "url": a.get("url")} for a in lic.get("anexos") or [] if a.get("url")],
    }
    return ref, completo


# ---------------------------------------------------------------- emenda

def _contagem(itens):
    d = {}
    for c in itens:
        if c:
            d[c["situacao"]] = d.get(c["situacao"], 0) + 1
    return d


def montar_emenda(p, t, tce_emp, licitacoes, transferegov, publicado_ate, proposta=None):
    """`p`: emenda do portal (ou None). `t`: emenda do TCE (ou None). Pelo menos uma das duas existe."""
    esfera = (p or t)["esfera"]
    emps_tce = tce_emp or {}
    chegada_mes = (t or {}).get("primeiro_recebimento")
    empenhos, processos = [], {}
    if p:
        for i in p.get("empenhos") or []:
            d = iso(i.get("data"))
            ano = int(d[:4]) if d else None
            k = "%s-%s" % (i.get("empenho"), ano)
            e = montar_empenho(i.get("empenho"), ano, d, i.get("credor"), i.get("historico"), i,
                               i, emps_tce.get(k), publicado_ate)
            ref, lic = montar_processo(i.get("processo"), licitacoes, e["credor"], chegada_mes)
            e["processo"] = ref
            if lic:
                processos.setdefault(lic["numero"], lic)
            empenhos.append(e)
    else:
        for i in t.get("empenhos") or []:
            num, _, ano = str(i.get("empenho")).rpartition("-")
            e = montar_empenho(num, int(ano), iso(i.get("data")), i.get("credor"), i.get("historico"), i,
                               None, emps_tce.get(i.get("empenho")), publicado_ate)
            empenhos.append(e)

    cls = classificar(esfera, (p or {}).get("tipo"), t)
    rend_portal = (p or {}).get("rendimento") if p else None
    contas = (p or {}).get("contas") or []
    chegada = None
    if esfera != "municipal":
        chegada = {
            "portal": {"repassado": p.get("repassado")} if p else None,
            "tce": {"recebido": t["recebido"], "primeiro_mes": chegada_mes, "parcelas": t.get("recebimentos") or []} if t else None,
            "contas": contas,
            "conferencia": (conferir_chegada(p.get("repassado"), t["recebido"] if t else None) if p
                            else conf(SO_TCE, "emenda_ausente_do_portal")),
        }
    rendimento = None
    if esfera != "municipal":
        rendimento = {
            "portal": rend_portal,
            "tce": {"total": rend_tce(t)[0], "meses": rend_tce(t)[1]} if t else None,
            "conferencia": (conferir_rendimento(rend_portal, rend_tce(t)[0] if t else None, bool(contas)) if p
                            else (conf(SO_TCE, "emenda_ausente_do_portal") if rend_tce(t)[0] > 0.5 else None)),
        }

    # Empresas que receberam, com o total de cada uma
    emp_tot = {}
    for e in empenhos:
        c = e["credor"] or {}
        k = c.get("cnpj") or c.get("nome") or c.get("tipo") or "?"
        x = emp_tot.setdefault(k, {"tipo": c.get("tipo"), "nome": c.get("nome"), "cnpj": c.get("cnpj"), "empenhos": 0, "empenhado": 0.0, "pago": 0.0})
        x["empenhos"] += 1
        x["empenhado"] += (e["empenhado"]["portal"] if e["empenhado"]["portal"] is not None else e["empenhado"]["tce"]) or 0
        x["pago"] += melhor_pago(e)
    empresas = sorted(({**x, "empenhado": round(x["empenhado"], 2), "pago": round(x["pago"], 2)} for x in emp_tot.values()),
                      key=lambda x: -x["empenhado"])
    for x in empresas:
        if x["tipo"] == "pessoa física":
            x.pop("nome"), x.pop("cnpj")

    recebido = t["recebido"] if t else ((p or {}).get("repassado") or 0)
    pago_melhor = round(sum(melhor_pago(e) for e in empenhos), 2)
    totais = {
        "indicado": (p or {}).get("indicado") or 0,
        "recebido": {"portal": p.get("repassado") if p else None, "tce": t["recebido"] if t else None} if esfera != "municipal" else None,
        "empenhado": p.get("empenhado") if p else round(sum(e["empenhado"]["tce"] or 0 for e in empenhos), 2),
        "pago": {"portal_emendas": p.get("pago") if p else None,
                 "portal_empenhos": round(sum(e["pago"]["portal_empenhos"] or 0 for e in empenhos), 2) if p and any(e["pago"]["portal_empenhos"] is not None for e in empenhos) else None,
                 "tce": round(sum(e["pago"]["tce"] or 0 for e in empenhos), 2) if any(e["pago"]["tce"] is not None for e in empenhos) else None},
        "saldo_portal": (p or {}).get("saldo"),
        "restos_a_pagar_cancelados": round(sum((e["restos_a_pagar"] or {}).get("cancelado", 0) for e in empenhos), 2),
        "rendendo": rendendo(chegada_mes, recebido, pago_melhor, empenhos, (p or {}).get("situacao"), bool(p)),
    }

    numero = (p or t).get("numero")
    plano = (transferegov or {}).get(dig(numero)) or {}
    documentos = [{"nome": a.get("nome"), "url": URL_ANEXO % a["id"]} for a in (p or {}).get("anexos") or [] if a.get("id")] + list(plano.get("docs") or [])
    anos_tce = sorted({int(r["mes"][:4]) for r in (t or {}).get("recebimentos") or []} |
                      {e["ano"] for e in empenhos if e["empenhado"]["tce"] is not None} |
                      {int(i["data"][:4]) for e in empenhos for i in e["pagamentos"] if i.get("tce")})
    origem = {
        "portal_emendas": {"id": p["id"], "url": p.get("url") or (URL_PORTAL + "/emendas-parlamentares/detalhes/%s" % p["id"])} if p else None,
        "portal_empenhos": {"url": URL_PORTAL, "consulta": "Despesas > Empenhos, pelo número e ano do empenho"} if p and empenhos else None,
        "tce": {"url": URL_TCE, "publicado_ate": publicado_ate,
                "arquivos": [URL_TCE_CSV % ("receitas", a) for a in anos_tce if t] + [URL_TCE_CSV % ("despesas", a) for a in anos_tce] +
                            [URL_TCE_RESTOS % a for a in anos_tce if any(int(i["data"][:4]) == a and a > e["ano"] for e in empenhos for i in e["pagamentos"] if i.get("tce"))]} if (t or anos_tce) else None,
        "transferegov": {"url": plano["docs"][0]["url"]} if plano.get("docs") else None,
    }

    conferencia = {
        "chegada": (chegada or {}).get("conferencia"),
        "rendimento": (rendimento or {}).get("conferencia"),
        "classificacao": cls["conferencia"],
        "empenhado": _contagem(e["empenhado"].get("conferencia") for e in empenhos),
        "pagamentos": _contagem(e["pago"].get("conferencia") for e in empenhos),
        "modulo_emendas": _contagem(e["pago"].get("modulo_emendas") for e in empenhos),
    }
    sits = set()
    for k in ("chegada", "rendimento", "classificacao"):
        if conferencia[k]:
            sits.add(conferencia[k]["situacao"])
    sits |= set(conferencia["empenhado"]) | set(conferencia["pagamentos"])
    sits.discard(IGUAL)
    conferencia["situacoes"] = sorted(sits)
    conferencia["tudo_confere"] = bool(sits) and sits <= {CONFERE}

    ano = ano_da_emenda(p) if p else (int(chegada_mes[:4]) if chegada_mes else None)
    return {
        "id": ("p%s" % p["id"]) if p else "t-%s" % (dig(t.get("numero")) or re.sub(r"[^a-z0-9]+", "-", sem_acento(t.get("descricao")))[:60]),
        "numero": numero, "proposta_no_tce": proposta, "ano": ano, "esfera": esfera,
        "fontes": {"portal": bool(p), "tce": bool(t)},
        "tce_id": t.get("id") if t else None,   # id da emenda em dados/emendas.json (None se não há ou se o vínculo é ambíguo)
        "autor": titulo(p.get("autor")) if p else t.get("autor"),
        "classificacao": cls,
        "indicacao": {
            "valor": p.get("indicado"), "objeto": p.get("objeto"), "situacao": p.get("situacao"), "area": p.get("area"),
            "subfuncao": p.get("subfuncao"), "destinacao": p.get("destinacao"), "lei": p.get("lei"),
            "exercicio": p.get("exercicio"), "prazo": p.get("prazo"), "orgao_repassador": p.get("orgao_repassador"),
            "origem_recurso": p.get("origem_recurso"), "beneficiario": p.get("beneficiario") or None,
            "ocorrencias": [{"tipo": o.get("tipo"), "data": iso(o.get("dt_ocorrencia")), "descricao": sem_cpf(o.get("ds_ocorrencia"))} for o in p.get("ocorrencias") or []],
            "contratos": p.get("contratos") or [],
        } if p else {"valor": None, "destino": t.get("destino"), "natureza": t.get("natureza"), "descricao": t.get("descricao")},
        "dotacao": (p or {}).get("dotacao") or [],
        "chegada": chegada,
        "rendimento": rendimento,
        "empenhos": empenhos,
        "processos": sorted(processos.values(), key=lambda x: str(x["numero"])),
        "empresas": empresas,
        "totais": totais,
        "documentos": documentos,
        "aviso": plano.get("aviso"),
        "conferencia": conferencia,
        "origem": origem,
    }


def melhor_pago(e):
    """Total pago do empenho: o do módulo de empenhos do portal (que inclui retenções); sem ele, o do TCE;
    sem os dois, o do módulo de emendas."""
    for k in ("portal_empenhos", "tce", "portal_emendas"):
        if e["pago"].get(k) is not None:
            return e["pago"][k]
    return 0.0


def rendendo(chegada_mes, recebido, pago, empenhos, situacao, no_portal):
    """Por quanto tempo o dinheiro ficou (ou está) na conta. Enquanto sobra saldo: 'rendendo', desde o mês da
    chegada. Depois de todo pago (98% do que chegou): 'rendeu', da chegada até o último pagamento."""
    if not chegada_mes or not (recebido or 0) > 0.5:
        return None
    if pago >= recebido * 0.98:
        ult = [e["pago"]["ultimo_pagamento"] for e in empenhos if melhor_pago(e) > 0.5]
        if not ult or any(u is None for u in ult):
            return None
        return {"situacao": "rendeu", "desde": chegada_mes, "ate": max(ult), "meses": max(0, meses(chegada_mes, max(ult)))}
    # Sem nenhum pagamento, só afirma que o dinheiro segue na conta quando o portal acompanha a emenda
    if not pago > 0.5 and not no_portal:
        return None
    if re.search(r"Finalizada|Cancel", situacao or ""):
        return None
    return {"situacao": "rendendo", "desde": chegada_mes}


def montar_manual(m):
    return {
        "id": "m-%s" % dig(m.get("numero")), "numero": m.get("numero"), "proposta_no_tce": None, "ano": m.get("ano"), "esfera": m.get("esfera"),
        "fontes": {"portal": False, "tce": False, "documento_oficial": m.get("fonte_doc")},
        "autor": m.get("autor"), "classificacao": classificar(m.get("esfera"), m.get("tipo"), None),
        "indicacao": {"valor": m.get("indicado"), "objeto": m.get("objeto"), "area": m.get("area"), "beneficiario": m.get("beneficiario"),
                      "situacao": None, "doacao_de_bens": bool(re.search(r"doa", m.get("tipo") or "", re.I))},
        "dotacao": [], "chegada": None, "rendimento": None, "empenhos": [], "processos": [], "empresas": [],
        "totais": {"indicado": m.get("indicado") or 0, "recebido": None, "empenhado": m.get("empenhado") or 0,
                   "pago": {"portal_emendas": None, "portal_empenhos": None, "tce": None}, "saldo_portal": None,
                   "restos_a_pagar_cancelados": 0.0, "rendendo": None},
        "documentos": m.get("docs") or [], "aviso": m.get("aviso"),
        "conferencia": {"chegada": None, "rendimento": None, "classificacao": None, "empenhado": {}, "pagamentos": {},
                        "modulo_emendas": {}, "situacoes": [], "tudo_confere": False},
        "origem": {"portal_emendas": None, "portal_empenhos": None, "tce": None, "transferegov": None},
    }


def montar(portal, tce, tce_mov=None, licitacoes=None, transferegov=None, manuais=None):
    """Função pura: recebe os dados já coletados e devolve a lista de objetos, um por emenda."""
    P = portal.get("emendas") or []
    T = tce.get("emendas") or []
    mov = (tce_mov or {}).get("empenhos") or {}
    publicado = (tce_mov or {}).get("publicado_ate") or ""
    lic = {}
    for l in licitacoes or []:
        if l.get("processo"):
            lic.setdefault(l["processo"], []).append(l)
    planos = (transferegov or {}).get("planos") or {}
    par, usados, ambiguos = casar(P, T)
    num_portal = {p["id"]: p.get("numero") for p in P}
    out = []
    for p in P:
        t = par.get(p["id"])
        if p["id"] in ambiguos:
            cands = ambiguos[p["id"]]
            o = montar_emenda(p, tce_comum(cands), mov, lic, planos, publicado)
            o["rendimento"] = dict(o["rendimento"] or {"portal": p.get("rendimento") or 0.0}, tce=None, conferencia=None)
            vinculo = {"por": None, "situacao": "ambiguo", "motivo": "propostas_iguais_no_tce",
                       "candidatas": [{"proposta": c.get("numero"), "descricao": c.get("descricao"), "recebido": c.get("recebido"),
                                       "primeiro_mes": c.get("primeiro_recebimento"), "rendimento": rend_tce(c)[0],
                                       "empenhos": len(c.get("empenhos") or [])} for c in cands],
                       "emendas_do_portal": sorted(num_portal[i] for i, cs in ambiguos.items() if any(c in cs for c in cands))}
            marcar_vinculo(o, vinculo, conf(DIVERGE, "propostas_iguais_no_tce"))
        else:
            proposta = t.get("numero") if t and dig(t.get("numero")).lstrip("0") != dig(p.get("numero")).lstrip("0") else None
            o = montar_emenda(p, t, mov, lic, planos, publicado, proposta)
            marcar_vinculo(o, None if not t else {"por": "proposta", "criterio": "mesma esfera, mesmo ano, mesmo valor e mesmo autor; par único"} if proposta
                           else {"por": "numero", "criterio": "mesmo número, sem pontuação nem zero à esquerda"})
        out.append(o)
    for t in T:
        if t["id"] not in usados and t["esfera"] != "municipal":
            o = montar_emenda(None, t, mov, lic, planos, publicado)
            marcar_vinculo(o, None)
            out.append(o)
    numeros = {dig(o["numero"]) for o in out}
    for m in (manuais or {}).get("emendas") or []:
        if dig(m.get("numero")) not in numeros:
            out.append(montar_manual(m))
    out.sort(key=lambda o: (-(o["ano"] or 0), str(o["numero"])), reverse=False)
    return out


def marcar_vinculo(o, vinculo, conferencia=None):
    """Grava como a emenda do portal foi ligada à do TCE. Quando o vínculo é ambíguo, entra na conferência como
    divergência, com o motivo, para aparecer nos filtros e na página."""
    o["vinculo_tce"] = vinculo
    c = o["conferencia"]
    c["vinculo_tce"] = conferencia
    if conferencia:
        c["rendimento"] = (o.get("rendimento") or {}).get("conferencia")
        sits = {c[k]["situacao"] for k in ("chegada", "rendimento", "classificacao", "vinculo_tce") if c[k]}
        sits |= set(c["empenhado"]) | set(c["pagamentos"])
        sits.discard(IGUAL)
        c["situacoes"] = sorted(sits)
        c["tudo_confere"] = False


def excecoes(o):
    """Tudo o que não confere na emenda, com os números de cada fonte, para a lista explicar o sinal sem abrir o detalhe.
    Fica de fora o que confere e o vínculo ambíguo (que tem campo próprio, `vinculo_tce`)."""
    fora = (None, CONFERE, IGUAL)
    lista = []

    def item(dado, c, **valores):
        if c and c.get("situacao") not in fora:
            lista.append(dict({"dado": dado, "situacao": c["situacao"], "motivo": c.get("motivo")}, **valores))

    ch, re_, cl = o.get("chegada") or {}, o.get("rendimento") or {}, o.get("classificacao") or {}
    item("chegada", ch.get("conferencia"), portal=(ch.get("portal") or {}).get("repassado"), tce=(ch.get("tce") or {}).get("recebido"))
    item("rendimento", re_.get("conferencia"), portal=re_.get("portal"), tce=(re_.get("tce") or {}).get("total"))
    f = cl.get("fontes") or {}
    item("classificacao", cl.get("conferencia"), portal=f.get("portal"), tce=(f.get("tce") or {}).get("tipo"))
    for e in o.get("empenhos") or []:
        n = "%s/%s" % (e["numero"], e["ano"])
        emp, pago = e["empenhado"], e["pago"]
        item("empenhado", emp.get("conferencia"), empenho=n, portal=emp.get("portal"), portal_empenhos=emp.get("portal_empenhos"), tce=emp.get("tce"))
        item("pago", pago.get("conferencia"), empenho=n, portal=pago.get("portal_empenhos"), tce=pago.get("tce"))
        item("modulo_emendas", pago.get("modulo_emendas"), empenho=n, portal_emendas=pago.get("portal_emendas"), portal_empenhos=pago.get("portal_empenhos"))
    return lista


def resumir(o):
    """Linha da emenda no arquivo da lista."""
    t = o["totais"]
    ch = (o["chegada"] or {})
    return {
        "id": o["id"], "numero": o["numero"], "proposta_no_tce": o["proposta_no_tce"], "ano": o["ano"], "esfera": o["esfera"],
        "fontes": o["fontes"], "tce_id": o.get("tce_id"), "vinculo_tce": o.get("vinculo_tce"), "autor": o["autor"],
        "tipo": (o["classificacao"]["fontes"]["portal"] or (o["classificacao"]["fontes"]["tce"] or {}).get("tipo")),
        "pix": o["classificacao"]["pix"], "impositiva": (o["classificacao"]["impositiva"] or {}).get("valor"),
        "situacao": o["indicacao"].get("situacao"), "area": o["indicacao"].get("area"), "objeto": o["indicacao"].get("objeto"),
        "indicado": t["indicado"],
        "recebido": ((ch.get("tce") or {}).get("recebido") if ch.get("tce") else (ch.get("portal") or {}).get("repassado")) if ch else None,
        "primeiro_recebimento": (ch.get("tce") or {}).get("primeiro_mes") if ch else None,
        "rendimento": ((o["rendimento"] or {}).get("tce") or {}).get("total") if (o["rendimento"] or {}).get("tce") else (o["rendimento"] or {}).get("portal"),
        "empenhado": t["empenhado"],
        "pago": next((t["pago"][k] for k in ("portal_empenhos", "tce", "portal_emendas") if t["pago"].get(k) is not None), 0),
        "empenhos": len(o["empenhos"]), "empresas": len(o["empresas"]),
        "rendendo": t["rendendo"],
        "conferencia": o["conferencia"],
        "excecoes": excecoes(o),
        "url_portal": (o["origem"]["portal_emendas"] or {}).get("url"),
    }


def carregar(nome, padrao):
    try:
        with open(os.path.join(DADOS, nome), encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:  # noqa: BLE001
        return padrao


def main():
    portal = carregar("emendas-portal.json", {"emendas": []})
    tce = carregar("emendas.json", {"emendas": []})
    tce_mov = carregar("emendas-tce-empenhos.json", {})
    lic = []
    for f in sorted(glob.glob(os.path.join(DADOS, "licitacoes-prefeitura-2*.json"))):
        try:
            lic += json.load(open(f, encoding="utf-8")).get("licitacoes") or []
        except Exception:  # noqa: BLE001
            pass
    objs = montar(portal, tce, tce_mov, lic, carregar("emendas-transferegov.json", {}), carregar("emendas-manuais.json", {}))
    if not objs:
        return None
    os.makedirs(PASTA, exist_ok=True)
    vistos = set()
    for o in objs:
        nome = re.sub(r"[^A-Za-z0-9-]", "", o["id"]) + ".json"
        vistos.add(nome)
        txt = json.dumps(o, ensure_ascii=False, separators=(",", ":"))
        cam = os.path.join(PASTA, nome)
        # só regrava o que mudou: o detalhe não leva data, para o arquivo não mudar todo dia à toa
        if not os.path.exists(cam) or open(cam, encoding="utf-8").read() != txt:
            with open(cam, "w", encoding="utf-8") as fh:
                fh.write(txt)
    for f in os.listdir(PASTA):
        if f.endswith(".json") and f not in vistos:
            os.remove(os.path.join(PASTA, f))
    cab = {"atualizado": date.today().isoformat(),
           "fontes": {"portal": {"url": URL_PORTAL + "/emendas-parlamentares", "coletado_em": portal.get("atualizado")},
                      "tce": {"url": URL_TCE, "coletado_em": tce.get("atualizado"), "publicado_ate": tce_mov.get("publicado_ate")}},
           "motivos": MOTIVOS}
    with open(RESUMO, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(cab, ensure_ascii=False, indent=1)[:-2] + ',\n "emendas": [\n')
        fh.write(",\n".join(json.dumps(resumir(o), ensure_ascii=False, separators=(",", ":")) for o in objs))
        fh.write("\n]}\n")
    return objs


if __name__ == "__main__":
    r = main()
    print(len(r or []), "emendas")

#!/usr/bin/env python3
"""Painel de Educação — processa os arquivos de despesa e receita do TCE-SP.

Fonte: Portal da Transparência Municipal do TCE-SP (transparencia.tce.sp.gov.br/municipio/cruzeiro),
arquivos "Despesa Detalhada" e "Receita Detalhada" de cada ano (CSV separado por ponto e vírgula, latin-1).

Uso: educacao_tce.py <pasta com despesas-cruzeiro-AAAA.csv e receitas-cruzeiro-AAAA.csv>
Gera dados/educacao-AAAA.json e dados/educacao-anos.json.

Privacidade: pessoas físicas nunca aparecem por nome nem por documento; só somadas.
"""
import csv
import json
import os
import re
import sys
from collections import defaultdict

SAIDA = os.path.join(os.path.dirname(__file__), "..", "dados")
ORGAO = "PREFEITURA"
MESES = ["", "jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


def num(s):
    s = (s or "").strip()
    if not s:
        return 0.0
    return float(s.replace(".", "").replace(",", "."))


def ler(caminho):
    with open(caminho, encoding="latin-1", newline="") as fh:
        yield from csv.DictReader(fh, delimiter=";")


# ------------------------------------------------------------------ classificações
def origem(fonte, aplic):
    a = aplic or ""
    f = (fonte or "").upper()
    if "FUNDEB" in a.upper():
        return "FUNDEB"
    if "SALÁRIO EDUCAÇÃO" in a.upper() or "SALARIO EDUCACAO" in a.upper() or a.startswith("028"):
        return "Salário-educação (federal)"
    if "EMENDA" in f:
        return "Emendas parlamentares"
    if f.startswith("TESOURO"):
        return "Recursos próprios do município"
    if "FEDER" in f:
        return "Outros repasses federais"
    if "ESTAD" in f:
        return "Repasses do Estado"
    return "Outras fontes"


TRANSPORTE = re.compile(r"TRANSPORTE ESCOLAR|TRANSP\.? ?ESCOLAR|TRANSPORTE DE ALUNOS|TRANSPORTE DOS ALUNOS|TRANSPORTE UNIVERSIT", re.I)


PREDIAL = re.compile(r"MANUTEN[ÇC][ÃA]O PREDIAL|REFORMA|OBRA:|CONSERVA[ÇC][ÃA]O DE (BENS )?IM[ÓO]VE", re.I)


SOFTWARE = re.compile(r"SOFTWARE|PLATAFORMA DIGITAL|PLATAFORMA DE CONTE|SISTEMA DE GEST|LICEN[ÇC]A DE USO|LOCA[ÇC][ÃA]O DE SISTEMA|SISTEMA INFORMATIZADO|SISTEMA WEB", re.I)
DIDATICO = re.compile(r"APOSTILA|MATERIAL DID[ÁA]TICO|MATERIAL PEDAG|LIVRO|SISTEMA DE ENSINO|MATERIAL APOSTILADO|JOGOS PEDAG|BRINQUEDOS PEDAG", re.I)
FORMACAO = re.compile(r"CURSO|CAPACITA|FORMA[ÇC][ÃA]O CONTINUADA|FORMA[ÇC][ÃA]O DE PROF|TREINAMENTO|ASSESSORIA PEDAG|PALESTRA|SEMIN[ÁA]RIO|CONGRESSO", re.I)
UNIFORME = re.compile(r"UNIFORME|KITS? ESCOLAR|KITS? DE MATERIAL ESCOLAR|MOCHILA|AGASALHO|T[ÊE]NIS ESCOLAR", re.I)


# Categorias detalhadas -> grupo (o grupo vai para a pizza; a categoria, para as barras)
GRUPOS = {
    "Salários e encargos": "Salários e encargos", "Estagiários": "Salários e encargos",
    "Vale-alimentação": "Vale-alimentação e vale-transporte", "Vale-transporte": "Vale-alimentação e vale-transporte",
    "Merenda terceirizada": "Merenda", "Gêneros alimentícios e agricultura familiar": "Merenda", "Gás de cozinha": "Merenda",
    "Transporte escolar terceirizado": "Transporte escolar e veículos", "Combustível": "Transporte escolar e veículos",
    "Manutenção e peças de veículos": "Transporte escolar e veículos",
    "Obras e ampliações": "Obras e manutenção de prédios", "Mão de obra de manutenção predial e zeladoria": "Obras e manutenção de prédios",
    "Material de construção, elétrico e tintas": "Obras e manutenção de prédios",
    "Mobiliário": "Mobiliário e equipamentos", "Computadores, TVs e eletrônicos": "Mobiliário e equipamentos",
    "Eletrodomésticos, ar-condicionado e outros equipamentos": "Mobiliário e equipamentos", "Playground e brinquedos": "Mobiliário e equipamentos",
    "Software e plataformas digitais": "Software e plataformas digitais",
    "Material didático e kits escolares": "Material didático, uniformes e formação", "Uniformes": "Material didático, uniformes e formação",
    "Formação de professores (cursos, congressos, palestras)": "Material didático, uniformes e formação",
    "Energia elétrica e água": "Contas, consumo e serviços gerais", "Internet, telefone e TI": "Contas, consumo e serviços gerais",
    "Limpeza, higiene e controle de pragas": "Contas, consumo e serviços gerais", "Material de escritório, descartáveis e outros consumos": "Contas, consumo e serviços gerais",
    "Aluguel de imóveis": "Contas, consumo e serviços gerais", "Vigilância e monitoramento": "Contas, consumo e serviços gerais",
    "Eventos, alimentação de reuniões e cursos comunitários": "Contas, consumo e serviços gerais",
    "Outros serviços": "Contas, consumo e serviços gerais", "Indenizações e devoluções": "Contas, consumo e serviços gerais",
    "APAE e entidades conveniadas": "Entidades conveniadas (APAE, creches)",
}
R = lambda p: re.compile(p, re.I)  # noqa: E731
RX_SOFT = R(r"SOFTWARE|PLATAFORMA DIGITAL|PLATAFORMA DE CONTE|PLATAFORMA EDUCA|SISTEMA DE GEST|LICEN[ÇC]A DE USO|LOCA[ÇC][ÃA]O DE SISTEMA|SISTEMA INFORMATIZADO|SISTEMA WEB|ZOUPHY")
RX_UNIF = R(r"UNIFORME|AGASALHO|CAMISETA|T[ÊE]NIS ESCOLAR|BERMUDA|CAL[ÇC]A ESCOLAR")
RX_DIDAT = R(r"APOSTILA|MATERIA(L|IS) DID[ÁA]TIC|MATERIA(L|IS) PEDAG|LIVRO|SISTEMA DE ENSINO|APOSTILADO|JOGOS PEDAG|BRINQUEDOS PEDAG|KITS? (DE )?MATERIA(L|IS) ESCOLAR|KITS? ESCOLAR|MATERIA(L|IS) ESCOLAR|MOCHILA|ATENDIMENTO EDUCACIONAL ESPECIALIZADO")
RX_FORM = R(r"INSCRI[ÇC][ÃA]O|CURSO|CAPACITA[ÇC][ÃA]O DE (PROF|DOCENT)|FORMA[ÇC][ÃA]O (CONTINUADA|DE PROF|DOCENTE|PEDAG)|PALESTRA|SEMIN[ÁA]RIO|CONGRESSO|VISITA PEDAG|ASSESSORIA PEDAG")
RX_COMUNIT = R(r"CECAT|CEIC|PANIFICA|SALGADOS|COFFEE|BISCOITO|BOLINHO|REFRIGERANTE|SUCOS|P[ÓO] DE CAF[ÉE]|TENDA|INAUGURA|FORMATURA|EVENTO")
RX_CONSTR = R(r"MATERIA(L|IS) (DE|PARA) CONSTRU|MATERIA(L|IS) EL[ÉE]TRIC|MATERIA(L|IS) HIDR[ÁA]UL|TINTA|CIMENTO|MADEIRA|FERRAGEN")
RX_PREDIAL = R(r"MANUTEN[ÇC][ÃA]O PREDIAL|ZELADORIA|REFORMA|OBRA|CONSERVA[ÇC][ÃA]O|M[ÃA]O DE OBRA")
RX_TRANSP = R(r"TRANSPORTE ESCOLAR|TRANSP\.? ?ESCOLAR|TRANSPORTE DE ALUNOS|TRANSPORTE DOS ALUNOS|TRANSPORTE UNIVERSIT")
RX_COMB = R(r"DIESEL|GASOLINA|ETANOL|COMBUST")
RX_VEIC = R(r"VE[ÍI]CULO|[ÔO]NIBUS|PNEU|PE[ÇC]AS")
RX_GAS = R(r"G[ÁA]S DE COZINHA|G[ÁA]S LIQUEFEITO|P13|P45|BOTIJ")
RX_ALIM = R(r"G[ÊE]NEROS ALIMENT|AGRICULTURA FAMILIAR|HORTIFRUTI|MERENDA|ALIMENTA[ÇC][ÃA]O ESCOLAR")
RX_LIMP = R(r"LIMPEZA|HIGIENI|DEDETIZ|IMUNIZA|CONTROLE (DE PRAGAS|SANIT)|DESRATIZ|CAIXA D.[ÁA]GUA")
RX_VIGI = R(r"CFTV|MONITORAMENTO|VIGIL[ÂA]NCIA|ALARME|SEGURAN[ÇC]A PATRIMONIAL")
RX_TI = R(r"TELECOMUNICA|INTERNET|LINK DE DADOS|TELEFON")
RX_PLAY = R(r"PLAYGROUND|PARQUINHO|CIRCUITOS? MISTOS|BRINQUEDO")
RX_ELETRON = R(r"NOTEBOOK|COMPUTADOR|TELEVIS|TV |PROJETOR|IMPRESSORA|TABLET|CHROMEBOOK|MONITOR")
RX_MOB = R(r"MOBILI|CARTEIRA|CADEIRA|MESA|ARM[ÁA]RIO|ESTANTE")


def tipologia(elemento, historico, subfuncao, credor=""):
    cod = (elemento or "")[:8]
    g, c6 = cod[:4], cod[:6]
    h = (historico or "") + " " + (credor or "")
    if c6 == "339036" and cod.endswith("07"):
        return "Estagiários"
    if g in ("3190", "3191"):
        return "Salários e encargos"
    if c6 == "339046":
        return "Vale-alimentação"
    if c6 == "339049" or cod == "33903972":
        return "Vale-transporte"
    if g == "3350":
        return "APAE e entidades conveniadas"
    if RX_SOFT.search(h):
        return "Software e plataformas digitais"
    if cod == "33903941":
        return "Merenda terceirizada"
    if cod == "33903004" or RX_GAS.search(h):
        return "Gás de cozinha"
    if c6 == "339093":
        return "Transporte escolar terceirizado" if RX_TRANSP.search(h) else "Indenizações e devoluções"
    if c6 == "339039" and RX_TRANSP.search(h):
        return "Transporte escolar terceirizado"
    if cod == "33903001" or (c6 == "339030" and RX_COMB.search(h)):
        return "Combustível"
    if RX_TRANSP.search(h):
        return "Transporte escolar terceirizado"
    if cod == "33903039" or (c6 in ("339030", "339039") and RX_VEIC.search(h) and not RX_PREDIAL.search(h)):
        return "Manutenção e peças de veículos"
    if g == "4490" and cod[4:6] == "51":
        return "Obras e ampliações"
    if g == "4490" and cod[4:6] == "52":
        if cod == "44905242" or RX_MOB.search(h):
            return "Mobiliário"
        if cod in ("44905235", "44905233") or RX_ELETRON.search(h):
            return "Computadores, TVs e eletrônicos"
        if RX_PLAY.search(h):
            return "Playground e brinquedos"
        return "Eletrodomésticos, ar-condicionado e outros equipamentos"
    if RX_UNIF.search(h):
        return "Uniformes"
    if cod in ("33903948", "33903922") and RX_FORM.search(h) and not RX_COMUNIT.search(h):
        return "Formação de professores (cursos, congressos, palestras)"
    if RX_COMUNIT.search(h):
        return "Eventos, alimentação de reuniões e cursos comunitários"
    if cod == "33903014" or RX_DIDAT.search(h):
        return "Material didático e kits escolares"
    if cod == "33903007" or RX_ALIM.search(h) or (subfuncao or "").upper().startswith("ALIMENTA"):
        return "Gêneros alimentícios e agricultura familiar"
    if cod in ("33903943", "33903944"):
        return "Energia elétrica e água"
    if c6 == "339040" or cod == "33903958" or RX_TI.search(h):
        return "Internet, telefone e TI"
    if c6 in ("339039", "339035", "339036", "335039") and (RX_PREDIAL.search(h) or cod == "33903916"):
        return "Mão de obra de manutenção predial e zeladoria"
    if cod == "33903024" or (c6 == "339030" and RX_CONSTR.search(h)):
        return "Material de construção, elétrico e tintas"
    if cod == "33903022" or RX_LIMP.search(h):
        return "Limpeza, higiene e controle de pragas"
    if RX_VIGI.search(h):
        return "Vigilância e monitoramento"
    if cod in ("33903910", "33903615"):
        return "Aluguel de imóveis"
    if c6 == "339030":
        return "Material de escritório, descartáveis e outros consumos"
    return "Outros serviços"


def etapa(sub):
    s = (sub or "").title()
    return {"Administração Geral": "Administração da Secretaria", "Alimentação E Nutrição": "Alimentação escolar"}.get(s, s.replace(" De ", " de ").replace(" E ", " e "))


def grupo_etapa(sub):
    s = (sub or "").upper()
    if "INFANTIL" in s:
        return "infantil"
    if "FUNDAMENTAL" in s:
        return "fundamental"
    return None


FOLHA = [("Vencimentos (efetivos e comissionados)", ("31901101",)), ("Salários dos temporários e substitutos", ("319004",)),
         ("Gratificação por tempo de serviço", ("31901137",)),
         ("Gratificação por função (concursados com função gratificada)", ("31901133",)),
         ("Gratificação por exercício de cargo", ("31901131",)),
         ("Horas extras", ("31901644",)),
         ("13º salário", ("31901143", "31900413")), ("Férias", ("31901145", "31901146")),
         ("Outras gratificações e adicionais", ("319011",)),
         ("Encargos (INSS e outros)", ("319013", "319113", "319016"))]


def parcela_folha(cod):
    for nome, prefs in FOLHA:
        if any(cod.startswith(p) for p in prefs):
            return nome
    return "Outros pagamentos de pessoal"


def fornecedor(ident, nome):
    ident = ident or ""
    if ident.upper().startswith("CNPJ"):
        doc = re.sub(r"\D", "", ident)[-14:]
        return "PJ", doc, (nome or "").strip()
    return "PF", None, None


# ------------------------------------------------------------------ processamento
def processar_ano(pasta, ano):
    desp = os.path.join(pasta, f"despesas-cruzeiro-{ano}.csv")
    rec = os.path.join(pasta, f"receitas-cruzeiro-{ano}.csv")
    if not os.path.exists(desp):
        return None
    sinal = {"Empenhado": 1, "Reforço": 1, "Anulação": -1}
    T = lambda: {"empenhado": 0.0, "liquidado": 0.0, "pago": 0.0}  # noqa: E731
    total = T()
    por = {k: defaultdict(T) for k in ("origem", "tipologia", "etapa")}
    por_etapa = {g: {"total": T(), "tipologia": defaultdict(T), "origem": defaultdict(T), "folha": defaultdict(T)} for g in ("infantil", "fundamental")}
    folha = defaultdict(T)
    meses = defaultdict(T)
    fund = {"aplicacao": defaultdict(T), "meses": defaultdict(lambda: {"recebido": 0.0, "pago": 0.0, "liquidado": 0.0}),
            "tipologia": defaultdict(T), "recebido": 0.0}
    forn = {}
    pf = T()
    pf_n = set()
    ult_mes = 0
    modal = defaultdict(T)

    for r in ler(desp):
        if ORGAO not in (r.get("ds_orgao") or "").upper() or (r.get("ds_funcao_governo") or "").upper() != "EDUCAÇÃO":
            continue
        tp = r["tp_despesa"]
        v = num(r["vl_despesa"])
        mes = int(r["mes_referencia"])
        ult_mes = max(ult_mes, mes)
        if tp in sinal:
            campo, v = "empenhado", v * sinal[tp]
        elif tp == "Valor Liquidado":
            campo = "liquidado"
        elif tp == "Valor Pago":
            campo = "pago"
        else:
            continue
        o = origem(r["ds_fonte_recurso"], r["ds_cd_aplicacao_fixo"])
        t = tipologia(r["ds_elemento"], r["historico_despesa"], r["ds_subfuncao_governo"], r.get("ds_despesa", ""))
        e = etapa(r["ds_subfuncao_governo"])
        total[campo] += v
        por["origem"][o][campo] += v
        por["tipologia"][t][campo] += v
        por["etapa"][e][campo] += v
        meses[mes][campo] += v
        if (r["ds_elemento"] or "").startswith("31901644"):
            meses[mes]["horas_extras_" + campo] = meses[mes].get("horas_extras_" + campo, 0.0) + v
        ge = grupo_etapa(r["ds_subfuncao_governo"])
        cod_el = (r["ds_elemento"] or "")[:8]
        if ge:
            por_etapa[ge]["total"][campo] += v
            por_etapa[ge]["tipologia"][t][campo] += v
            por_etapa[ge]["origem"][o][campo] += v
        if cod_el[:4] in ("3190", "3191"):
            pf_ = parcela_folha(cod_el)
            folha[pf_][campo] += v
            if ge:
                por_etapa[ge]["folha"][pf_][campo] += v
        if campo == "empenhado":
            modal[(r.get("ds_modalidade_lic") or "").strip().capitalize() or "Não informada"][campo] += v
        if o == "FUNDEB":
            ap = "Profissionais do magistério" if "MAGIST" in r["ds_cd_aplicacao_fixo"].upper() else "Demais despesas"
            fund["aplicacao"][ap][campo] += v
            fund["tipologia"][t][campo] += v
            if campo in ("pago", "liquidado"):
                fund["meses"][mes][campo] += v
        tipo, doc, nome = fornecedor(r["identificador_despesa"], r["ds_despesa"])
        if tipo == "PJ":
            f = forn.setdefault(doc, {"cnpj": doc, "nome": nome, "empenhado": 0.0, "liquidado": 0.0, "pago": 0.0,
                                      "tipos": defaultdict(float), "modalidades": defaultdict(float), "fundeb": 0.0})
            f[campo] += v
            if campo == "empenhado":
                f["tipos"][t] += v
                f["modalidades"][(r.get("ds_modalidade_lic") or "").strip().capitalize() or "Não informada"] += v
                if o == "FUNDEB":
                    f["fundeb"] += v
        else:
            pf[campo] += v
            pf_n.add(r["identificador_despesa"])

    if os.path.exists(rec):
        for r in ler(rec):
            if ORGAO not in (r.get("ds_orgao") or "").upper():
                continue
            ap = (r.get("ds_cd_aplicacao_fixo") or "").upper()
            if "FUNDEB" in ap:
                v = num(r["vl_arrecadacao"])
                fund["recebido"] += v
                fund["meses"][int(r["mes_referencia"])]["recebido"] += v

    def lista(d, chave="nome"):
        return sorted(({chave: k, **({"grupo": GRUPOS[k]} if k in GRUPOS else {}), **{c: round(x, 2) for c, x in val.items()}} for k, val in d.items()),
                      key=lambda i: -i["empenhado"])

    fornecedores = []
    for f in forn.values():
        if abs(f["empenhado"]) < 0.01 and abs(f["pago"]) < 0.01:
            continue
        fornecedores.append({
            "cnpj": f["cnpj"], "nome": f["nome"], "empenhado": round(f["empenhado"], 2), "liquidado": round(f["liquidado"], 2),
            "pago": round(f["pago"], 2), "fundeb": round(f["fundeb"], 2),
            "tipo": max(f["tipos"], key=f["tipos"].get) if f["tipos"] else "",
            "modalidade": max(f["modalidades"], key=f["modalidades"].get) if f["modalidades"] else "",
        })
    fornecedores.sort(key=lambda i: -i["empenhado"])

    liq_mag = sum(v["liquidado"] for k, v in fund["aplicacao"].items() if "magist" in k.lower())
    pago_mag = sum(v["pago"] for k, v in fund["aplicacao"].items() if "magist" in k.lower())
    rec_f = fund["recebido"]
    return {
        "ano": ano, "ate_mes": ult_mes, "ate_mes_nome": MESES[ult_mes],
        "fonte": "TCE-SP, Portal da Transparência Municipal — Despesa e Receita Detalhadas",
        "total": {k: round(v, 2) for k, v in total.items()},
        "origem": lista(por["origem"]), "tipologia": lista(por["tipologia"]), "etapa": lista(por["etapa"]),
        "modalidade": lista(modal),
        "folha": lista(folha),
        "por_etapa": {g: {"total": {k: round(v, 2) for k, v in x["total"].items()}, "tipologia": lista(x["tipologia"]),
                          "origem": lista(x["origem"]), "folha": lista(x["folha"])} for g, x in por_etapa.items()},
        "meses": [{"mes": m, **{k: round(v, 2) for k, v in meses[m].items()}} for m in range(1, 13) if m in meses],
        "fundeb": {
            "recebido": round(rec_f, 2),
            "magisterio_liquidado_pct": round(100 * liq_mag / rec_f, 2) if rec_f else None,
            "magisterio_pago_pct": round(100 * pago_mag / rec_f, 2) if rec_f else None,
            "aplicacao": lista(fund["aplicacao"]), "tipologia": lista(fund["tipologia"]),
            "meses": [{"mes": m, **{k: round(v, 2) for k, v in fund["meses"][m].items()}} for m in range(1, 13) if m in fund["meses"]],
        },
        "pessoas_fisicas": {"quantidade": len(pf_n), **{k: round(v, 2) for k, v in pf.items()}},
        "fornecedores": fornecedores,
    }


TCE = "https://transparencia.tce.sp.gov.br/sites/default/files/csv/{tipo}-cruzeiro-{ano}.zip"
TCE_RESTOS = "https://transparencia.tce.sp.gov.br/sites/default/files/dados/planilhas/restos/cruzeiro-{ano}.zip"


def baixar(pasta, anos):
    """Baixa e descompacta os arquivos de despesa e receita do TCE. Devolve os anos baixados."""
    import io
    import urllib.request
    import zipfile
    ok = []
    for ano in anos:
        try:
            for tipo in ("despesas", "receitas"):
                req = urllib.request.Request(TCE.format(tipo=tipo, ano=ano), headers={"User-Agent": "ObservatorioCruzeiro/1.0"})
                with urllib.request.urlopen(req, timeout=300) as r:
                    z = zipfile.ZipFile(io.BytesIO(r.read()))
                nome = next(n for n in z.namelist() if n.lower().endswith(".csv"))
                with open(os.path.join(pasta, f"{tipo}-cruzeiro-{ano}.csv"), "wb") as fh:
                    fh.write(z.read(nome))
            ok.append(ano)
        except Exception as e:  # noqa: BLE001
            print(f"TCE {ano}: {e}", file=sys.stderr)
        # Restos a pagar: trazem a data do que foi pago depois do ano do empenho (conferência das emendas).
        # Falha aqui não impede o resto: despesas e receitas já foram gravadas.
        try:
            req = urllib.request.Request(TCE_RESTOS.format(ano=ano), headers={"User-Agent": "ObservatorioCruzeiro/1.0"})
            with urllib.request.urlopen(req, timeout=300) as r:
                z = zipfile.ZipFile(io.BytesIO(r.read()))
            nome = next(n for n in z.namelist() if n.lower().endswith(".csv"))
            with open(os.path.join(pasta, f"cruzeiro-{ano}.zip.csv"), "wb") as fh:
                fh.write(z.read(nome))
        except Exception as e:  # noqa: BLE001
            print(f"TCE restos a pagar {ano}: {e}", file=sys.stderr)
    return ok


def atualizar(anos):
    """Usado pelo robô diário: baixa do TCE e regera os arquivos do painel."""
    import tempfile
    with tempfile.TemporaryDirectory() as pasta:
        if baixar(pasta, anos):
            processar_pasta(pasta)


def processar_pasta(pasta):
    try:
        import orcamento
        orcamento.fontes(pasta)
        orcamento.externo(pasta)
        import saae_tce
        saae_tce.processar(pasta)
        saae_tce.obras(pasta)
        saae_tce.orgaos_totais(pasta)
        import emendas_tce
        emendas_tce.main(pasta)
        import frota
        frota.main(pasta)
    except Exception as e:  # noqa: BLE001
        print(f"orcamento (fontes): {e}", file=sys.stderr)
    anos = sorted({int(m.group(1)) for n in os.listdir(pasta) for m in [re.match(r"despesas-cruzeiro-(\d{4})\.csv$", n)] if m})
    try:
        with open(os.path.join(SAIDA, "educacao-anos.json"), encoding="utf-8") as fh:
            resumo_por_ano = {a["ano"]: a for a in json.load(fh)["anos"]}
    except Exception:  # noqa: BLE001
        resumo_por_ano = {}
    for ano in anos:
        d = processar_ano(pasta, ano)
        if not d:
            continue
        with open(os.path.join(SAIDA, f"educacao-{ano}.json"), "w", encoding="utf-8") as fh:
            json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
        resumo_por_ano[ano] = ({"ano": ano, "ate_mes": d["ate_mes"], **d["total"], "fundeb_recebido": d["fundeb"]["recebido"],
                                "horas_extras": round(sum(m.get("horas_extras_liquidado", 0) for m in d["meses"]), 2)})
        print(ano, d["ate_mes_nome"], {k: round(v / 1e6, 1) for k, v in d["total"].items()}, "FUNDEB", round(d["fundeb"]["recebido"] / 1e6, 1),
              "mag%", d["fundeb"]["magisterio_liquidado_pct"])
    with open(os.path.join(SAIDA, "educacao-anos.json"), "w", encoding="utf-8") as fh:
        json.dump({"anos": [resumo_por_ano[a] for a in sorted(resumo_por_ano)]}, fh, ensure_ascii=False, indent=1)


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "--baixar":
        anos = [int(a) for a in sys.argv[2:]]
        atualizar(anos)
    else:
        processar_pasta(sys.argv[1])


if __name__ == "__main__":
    main()

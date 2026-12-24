#!/usr/bin/env python3
"""Robô do Observatório Cidadão de Cruzeiro.

Coleta dados do Portal da Transparência (GeoSiap) e grava um JSON já
processado para o site. Nenhum CPF é gravado: pessoas físicas entram só
como total agregado nos gastos e, nos contratos, só com o nome.

Uso: python3 coletor/coletar.py [ano]   (padrão: ano corrente)
Só usa a biblioteca padrão do Python.
"""
import json
import os
import re
import sys
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone, timedelta

API = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api"
PORTAL = "https://pmcruzeiro.geosiap.net.br/portal-transparencia"
BRT = timezone(timedelta(hours=-3))
SAIDA = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dados")

ENTIDADES = {"prefeitura": {"id": 2, "cnpj_proprio": "46.668.596/0001-01"},
             "saae": {"id": 3, "cnpj_proprio": "48.971.139/0001-09"}}

# Órgãos públicos, tributos e encargos: não entram no ranking de fornecedores.
ORGAO_PUBLICO = re.compile(
    r"MINISTERIO|MINISTÉRIO|INSS|INSTITUTO NACIONAL DO SEGURO|TRIBUNAL|DESENVOLVE SP|"
    r"SECRETARIA D[EA]|FUNDO MUNICIPAL|PREFEITURA|^MUNICIPIO|^MUNICÍPIO|^ESTADO DE|"
    r"DEPARTAMENTO|DEPART\.|DETRAN|PRODESP|SERPRO|CORREIOS|CAIXA ECONOMICA|"
    r"BANCO DO BRASIL|CONSELHO REGIONAL|RECEITA FEDERAL|PASEP|CAMARA MUNICIPAL|"
    r"SERVI[CÇ]O AUT[OÔ]NOMO DE [AÁ]GUA|FGTS|FUNDO DE GARANTIA",
    re.I,
)


def get(caminho, params, tentativas=4, timeout=180):
    url = f"{API}/{caminho}?{urllib.parse.urlencode(params)}"
    req = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": "ObservatorioCidadaoCruzeiro/1.0 (+https://observatoriocruzeiro.github.io)",
    })
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return json.loads(r.read().decode("utf-8"))
        except Exception as e:  # noqa: BLE001
            if i == tentativas - 1:
                raise RuntimeError(f"falha em {url}: {e}") from e
            time.sleep(5 * (i + 1))


def ano_js(ano):
    # O portal espera o ano no formato de data do JavaScript.
    return f"Thu Dec 31 {ano} 00:00:00 GMT-0300 (Horário Padrão de Brasília)"


def reais(s):
    """'R$ 1.234,56' / '- 0.00' / '-' / '905505.6' -> float"""
    if s is None:
        return 0.0
    s = str(s).replace("R$", "").strip()
    neg = s.startswith("-")
    s = s.lstrip("- ").strip()
    if not s:
        return 0.0
    f = float(s.replace(".", "").replace(",", ".")) if "," in s else float(s)
    return -f if neg else f


def digitos(s):
    return re.sub(r"\D", "", s or "")


def sem_licitacao(modalidade):
    """True/False; None quando o portal não informa a modalidade."""
    m = (modalidade or "").strip().lower()
    if not m or m == "-":
        return None
    return "dispensa" in m or "inexigibilidade" in m


def natureza(objeto):
    # O objeto do empenho começa com a natureza da despesa: "Vencimentos e Salários : ..."
    return (objeto or "").split(" : ")[0].split(":")[0].strip() or "Não informado"


def coletar_contratos(id_ent, ano):
    brutos = get("licitacoes/contratos/contratos", {"ano": ano_js(ano), "id_entidade": id_ent})["contratos"]
    contratos = []
    for c in brutos:
        pf = len(digitos(c.get("cnpj"))) == 11
        ajustes = []
        if c.get("ajustes"):
            for a in get("licitacoes/contratos/ajustes", {"id_contrato": c["id_contrato"]}).get("ajustes") or []:
                ajustes.append({
                    "tipo": a.get("tipo_ajuste"),
                    "numero": a.get("nr_aditivo"),
                    "data": a.get("dt_aditivo"),
                    "fim_vigencia": a.get("dt_fim_vigencia"),
                    "movimento": a.get("tipo_movimento"),
                    "valor": reais(a.get("valor")),
                    "objeto": (a.get("objeto") or "").strip(),
                })
        pdf = None
        try:
            anexos = get("licitacoes/contratos/anexos", {"id_contrato": c["id_contrato"]}) or []
            principais = [a for a in anexos if re.match(r"\s*CONTRATO", a.get("ds_anexo") or "", re.I)]
            escolhido = (principais or anexos or [None])[0]
            if escolhido and escolhido.get("download"):
                pdf = f"{API}/licitacoes/contratos/anexos.anexo?id_anexo={escolhido['download'][0]['id_anexo']}"
        except Exception as e:  # noqa: BLE001
            print("aviso: anexos", c["id_contrato"], e, file=sys.stderr)
        contratos.append({
            "id": c["id_contrato"],
            "numero": re.sub(r"\s+", "", c["contrato"]),
            "objeto": re.sub(r"\s+", " ", c.get("objeto") or "").strip(),
            "contratado": c.get("nome_razao"),
            "cnpj": None if pf else c.get("cnpj"),  # CPF nunca sai daqui
            "pessoa_fisica": pf,
            "secretaria": (c.get("ds_unidade") or "").title().replace(" De ", " de ").replace(" Da ", " da ").replace(" E ", " e ").replace(" Do ", " do "),
            "modalidade": c.get("modalidade"),
            "sem_licitacao": sem_licitacao(c.get("modalidade")),
            "processo": c.get("processo"),
            "assinatura": c.get("dt_assinatura"),
            "inicio": c.get("dt_inicio_contrato"),
            "fim": c.get("dt_termino_contrato"),
            "situacao": c.get("situacao"),
            "valor_inicial": reais(c.get("vl_inicial_f")),
            "valor_total": reais(c.get("vl_total_f")),
            "ajustes": ajustes,
            "pdf": pdf,
        })
    contratos.sort(key=lambda x: -x["valor_total"])
    return contratos


def coletar_gastos(id_ent, ano, cnpj_proprio):
    d = get("execucao/empenhos/empenhos",
            {"ano": ano, "id_entidade": id_ent, "dt_inicio_mes": "", "dt_final_mes": ""}, timeout=300)
    emp = d["empenhos"]
    grupos = {k: {"empenhado": 0.0, "liquidado": 0.0, "pago": 0.0, "empenhos": 0}
              for k in ("folha", "orgaos", "empresas", "pessoas")}
    forn = defaultdict(lambda: {"empenhado": 0.0, "liquidado": 0.0, "pago": 0.0, "empenhos": 0,
                                "sem_licitacao": 0.0, "naturezas": defaultdict(float)})
    nat = defaultdict(lambda: {"empenhado": 0.0, "pago": 0.0})
    mes = defaultdict(float)
    mod = defaultdict(lambda: {"empenhado": 0.0, "empenhos": 0})
    pessoas = set()
    for x in emp:
        ve, vl, vp = reais(x["vl_empenhado_per"]), reais(x["vl_liquidado_per"]), reais(x["vl_pago_per"])
        doc = x.get("documento_formatado") or ""
        nome = (x.get("nome_razao") or "").strip()
        nd = len(digitos(doc))
        if doc == cnpj_proprio or (nd not in (11, 14) and "FOLHA" in nome.upper()):
            g = "folha"
        elif nd == 11:
            g = "pessoas"
            pessoas.add(digitos(doc))
        elif ORGAO_PUBLICO.search(nome):
            g = "orgaos"
        else:
            g = "empresas"
        for k, v in (("empenhado", ve), ("liquidado", vl), ("pago", vp)):
            grupos[g][k] += v
        grupos[g]["empenhos"] += 1
        n = natureza(x.get("objeto"))
        nat[n]["empenhado"] += ve
        nat[n]["pago"] += vp
        mes[(x.get("dt_empenho") or "")[:7]] += ve
        m = x.get("ds_tp_modalidade") or "Não informado"
        mod[m]["empenhado"] += ve
        mod[m]["empenhos"] += 1
        if g == "empresas":
            f = forn[(nome, doc)]
            f["empenhado"] += ve
            f["liquidado"] += vl
            f["pago"] += vp
            f["empenhos"] += 1
            f["naturezas"][n] += ve
            if sem_licitacao(m) is True:
                f["sem_licitacao"] += ve
    fornecedores = []
    for (nome, doc), f in forn.items():
        principal = max(f["naturezas"].items(), key=lambda kv: kv[1])[0] if f["naturezas"] else ""
        fornecedores.append({
            "nome": nome, "cnpj": doc if len(digitos(doc)) == 14 else None,
            "empenhado": round(f["empenhado"], 2), "liquidado": round(f["liquidado"], 2),
            "pago": round(f["pago"], 2), "empenhos": f["empenhos"],
            "sem_licitacao": round(f["sem_licitacao"], 2), "principal": principal,
        })
    fornecedores.sort(key=lambda x: -x["empenhado"])
    r2 = lambda dct: {k: round(v, 2) if isinstance(v, float) else v for k, v in dct.items()}  # noqa: E731
    grupos["pessoas"]["quantidade"] = len(pessoas)
    # Em anos antigos o portal marca até a folha como "dispensa"; aí a modalidade do empenho não serve.
    folha_disp = sum(reais(x["vl_empenhado_per"]) for x in emp
                     if (x.get("documento_formatado") == cnpj_proprio or "FOLHA" in (x.get("nome_razao") or "").upper())
                     and sem_licitacao(x.get("ds_tp_modalidade")))
    folha_tot = grupos["folha"]["empenhado"] or 1
    tot_emp = sum(g["empenhado"] for g in grupos.values()) or 1
    tot_pago = sum(g["pago"] for g in grupos.values())
    return {
        "total": {
            "empenhado": round(sum(g["empenhado"] for g in grupos.values()), 2),
            "liquidado": round(sum(g["liquidado"] for g in grupos.values()), 2),
            "pago": round(sum(g["pago"] for g in grupos.values()), 2),
            "empenhos": len(emp),
            "conferencia_portal": d.get("totais"),
        },
        "qualidade": {
            # Antes de ~2018 o portal não traz os pagamentos completos.
            "pagamentos_completos": tot_pago / tot_emp > 0.5,
            "modalidade_confiavel": folha_disp / folha_tot < 0.05,
        },
        "grupos": {k: r2(v) for k, v in grupos.items()},
        "por_mes": [{"mes": k, "empenhado": round(v, 2)} for k, v in sorted(mes.items()) if k],
        "por_natureza": sorted(({"natureza": k, **r2(v)} for k, v in nat.items()), key=lambda x: -x["empenhado"])[:15],
        "por_modalidade": sorted(({"modalidade": k, **r2(v)} for k, v in mod.items()), key=lambda x: -x["empenhado"]),
        "fornecedores": fornecedores,
    }


FONTES = [  # código da fonte -> grupo em linguagem simples
    (("01",), "Recursos livres do município", "impostos municipais e repasses sem destino fixo, como a parte do ICMS e o FPM"),
    (("02", "92"), "Repasses do Estado", "transferências e convênios estaduais com destino certo"),
    (("05", "95"), "Repasses da União", "transferências e convênios federais com destino certo"),
    (("08", "98"), "Emendas de vereadores", "emendas impositivas da Câmara Municipal"),
    (("07", "97"), "Empréstimos", "operações de crédito"),
    (("03", "93"), "Fundos especiais", "receitas próprias de fundos municipais"),
]


def coletar_orcamento(id_ent, ano):
    """Execução do orçamento por fonte, por área (função) e por secretaria. None se o portal não tiver o ano."""
    out = {}
    for tipo, chave in (("fr", "por_fonte"), ("fs", "por_area"), ("uo", "por_secretaria")):
        try:
            d = get("execucao/despesas_acao/despesas_acao", {
                "id_entidade": id_ent, "tipo_despesa": tipo,
                "data_inicial": f"{ano}-01-01", "data_final": f"{ano}-12-31"})
        except Exception as e:  # noqa: BLE001
            print(f"aviso: orçamento {tipo} {ano}: {e}", file=sys.stderr)
            return None
        linhas = [x for x in (d or {}).get("despesas_acao") or [] if str(x.get("nivel")) == "1"]
        if not linhas:
            return None
        itens = []
        for x in linhas:
            cod, _, nome = (x.get("descricao") or "").partition(" - ")
            itens.append({
                "codigo": cod.strip(), "nome": nome.strip() or cod.strip(),
                "previsto": round(float(x.get("vl_previsto") or 0), 2),
                "empenhado": round(float(x.get("vl_empenhado_per") or 0), 2),
                "liquidado": round(float(x.get("vl_liquidado_per") or 0), 2),
                "pago": round(float(x.get("vl_pago_per") or 0), 2),
            })
        if tipo == "fr":
            grupos = []
            usados = set()
            for cods, nome, desc in FONTES:
                sel = [i for i in itens if i["codigo"] in cods]
                usados.update(i["codigo"] for i in sel)
                if sel:
                    grupos.append({"nome": nome, "descricao": desc, "codigos": [f"{i['codigo']} - {i['nome']}" for i in sel],
                                   **{k: round(sum(i[k] for i in sel), 2) for k in ("previsto", "empenhado", "liquidado", "pago")}})
            resto = [i for i in itens if i["codigo"] not in usados]
            if resto:
                grupos.append({"nome": "Outras fontes", "descricao": "", "codigos": [f"{i['codigo']} - {i['nome']}" for i in resto],
                               **{k: round(sum(i[k] for i in resto), 2) for k in ("previsto", "empenhado", "liquidado", "pago")}})
            itens = grupos
        else:
            for i in itens:
                n = i["nome"]
                i["nome"] = n if not n.isupper() else n.title().replace(" De ", " de ").replace(" Da ", " da ").replace(" Do ", " do ").replace(" E ", " e ").replace(" Das ", " das ").replace(" Dos ", " dos ")
        itens.sort(key=lambda i: -i["empenhado"])
        out[chave] = itens
    out["total"] = {k: round(sum(i[k] for i in out["por_area"]), 2) for k in ("previsto", "empenhado", "liquidado", "pago")}
    return out


# Receitas: cada linha do plano de contas cai na primeira categoria cujo nome bate.
# Funciona nos dois planos de contas do portal (até 2017 e de 2018 em diante).
CATEGORIAS_RECEITA = [
    ("iptu", "IPTU", r"Propriedade Predial"),
    ("itbi", "ITBI", r"Transmiss[aã]o .{0,3}Inter Vivos|Trasmiss[aã]o .{0,3}Inter Vivos"),
    ("iss", "ISS", r"Impostos? sobre Servi[cç]os"),
    ("ir", "Imposto de Renda retido", r"Imposto sobre a Renda"),
    ("iluminacao", "Contribuição de iluminação pública", r"Ilumina[cç][aã]o P[uú]blica"),
    ("taxas", "Taxas", r"^Taxas$"),
    ("fpm", "FPM", r"Fundo de Participa[cç][aã]o dos Munic"),
    ("icms", "ICMS (cota do município)", r"Cota.Parte do ICMS"),
    ("ipva", "IPVA (cota do município)", r"Cota.Parte do IPVA"),
    ("fundeb", "FUNDEB", r"^Transfer[eê]ncias? de Recursos do (Fundo de Manut|FUNDEB)"),
    ("sus", "SUS", r"^Transf.{0,40}(Sistema [UÚ]nico de Sa[uú]de|\bSUS\b)"),
    ("royalties", "Royalties de petróleo", r"Petr[oó]leo|Compensa[cç](ões|ão) Financeira"),
]


def coletar_receitas(id_ent, ano):
    try:
        d = get("execucao/receitas/proprias/receitas_proprias",
                {"ano": ano, "id_entidade": id_ent, "dias": 0, "layout": "", "conta": ""})
    except Exception as e:  # noqa: BLE001
        print(f"aviso: receitas {ano}: {e}", file=sys.stderr)
        return None
    linhas = (d or {}).get("receitas_proprias") or []
    if not linhas:
        return None
    val = lambda x: float(x.get("vl_periodo_f") or 0)  # noqa: E731
    niv = lambda x: int(x.get("nivel") or 0)  # noqa: E731
    total = sum(val(x) for x in linhas if niv(x) == 1 and not x["cd_plano_conta_rel"].startswith("9"))
    deducoes = sum(val(x) for x in linhas if niv(x) == 1 and x["cd_plano_conta_rel"].startswith("9"))
    propria = sum(val(x) for x in linhas if niv(x) == 2 and x["cd_plano_conta_rel"].startswith("1")
                  and not x["cd_plano_conta_rel"].startswith("1.7"))
    cats = {k: 0.0 for k, _, _ in CATEGORIAS_RECEITA}
    comp = [(k, re.compile(rx, re.I)) for k, _, rx in CATEGORIAS_RECEITA]
    nivel_marcado = None
    for x in linhas:
        n = niv(x)
        if nivel_marcado is not None and n > nivel_marcado:
            continue  # já contado pela conta-mãe
        nivel_marcado = None
        if x["cd_plano_conta_rel"].startswith("9"):
            continue
        nome = (x.get("ds_plano_conta") or "").strip()
        for k, rx in comp:
            if rx.search(nome):
                cats[k] += val(x)
                nivel_marcado = n
                break
    # Até 2017 o portal lista a parte que vai para o FUNDEB como "dedução" separada;
    # de 2018 em diante os valores já vêm líquidos. Para os anos ficarem comparáveis, descontamos aqui.
    for x in linhas:
        if not x["cd_plano_conta_rel"].startswith("9"):
            continue
        m = re.search(r"FUNDEB\s*-\s*(FPM|ICMS|IPVA)\s*$", (x.get("ds_plano_conta") or "").strip(), re.I)
        if m:
            cats[m.group(1).lower()] += val(x)  # valor já é negativo
    total += deducoes
    itens = [{"chave": k, "nome": nome, "valor": round(cats[k], 2)} for k, nome, _ in CATEGORIAS_RECEITA]
    soma = sum(i["valor"] for i in itens)
    propria_listada = sum(cats[k] for k in ("iptu", "itbi", "iss", "ir", "iluminacao", "taxas"))
    return {
        "total": round(total, 2),
        "propria": round(propria, 2),
        "transferencias": round(total - propria, 2),
        "outras_proprias": round(propria - propria_listada, 2),
        "outras": round(total - soma - (propria - propria_listada), 2),
        "deducoes_fundeb": round(deducoes, 2),  # até 2017: já descontadas do total e de FPM/ICMS/IPVA
        "itens": itens,
    }


def _cnpj(doc):
    d = digitos(doc)
    if len(d) == 14:
        return f"{d[:2]}.{d[2:5]}.{d[5:8]}/{d[8:12]}-{d[12:]}"
    return None  # CPF nunca é publicado


def situacao_simples(s):
    s = (s or "").strip().lower()
    if s.startswith("homolog"):
        return "Homologada"
    if s.startswith("revog"):
        return "Revogada"
    if s.startswith("cancel"):
        return "Cancelada"
    if s.startswith("desert"):
        return "Deserta"
    if s.startswith("fracass"):
        return "Fracassada"
    if s.startswith("suspen"):
        return "Suspensa"
    if s.startswith("aberto") or s.startswith("em andamento"):
        return "Em andamento"
    return (s[:1].upper() + s[1:]) if s else "Não informada"


def coletar_licitacoes(id_ent, ano):
    from concurrent.futures import ThreadPoolExecutor
    try:
        lista = get("licitacoes/licitacoes/index", {"ano": ano_js(ano), "id_entidade": id_ent}).get("licitacoes") or []
    except Exception as e:  # noqa: BLE001
        print(f"aviso: licitações {ano}: {e}", file=sys.stderr)
        return None
    if not lista:
        return None

    def detalhe(x):
        idp = x["id_processo_compra"]
        out = {}
        for nome, caminho, params in (
            ("processo", f"licitacoes/processo/{idp}", {}),
            ("datas", "sup_processo_compra", {"id_processo_compra": idp}),
            ("vencedores", "sup_itens", {"id_processo_compra": idp}),
            ("anexos", "licitacoes/licitacoes/anexos.json", {"id_processo_compra": idp}),
        ):
            try:
                out[nome] = get(caminho, params, tentativas=3, timeout=60)
            except Exception as e:  # noqa: BLE001
                print(f"aviso: {nome} {idp}: {e}", file=sys.stderr)
                out[nome] = None
        return x, out

    with ThreadPoolExecutor(max_workers=4) as ex:
        res = list(ex.map(detalhe, lista))

    itens = []
    for x, det in res:
        idp = x["id_processo_compra"]
        proc = ((det.get("processo") or {}).get("processo")) or {}
        datas = (((det.get("datas") or {}).get("processo_compra")) or [{}])[0] or {}
        venc = {}
        for v in det.get("vencedores") or []:
            nome = (v.get("razao_social") or "").strip()
            k = (nome, digitos(v.get("documento")))
            venc.setdefault(k, 0.0)
            venc[k] += reais(v.get("valor_total"))
        vencedores = sorted(({"nome": k[0], "cnpj": _cnpj(k[1]), "pessoa_fisica": len(k[1]) == 11, "valor": round(val, 2)}
                             for k, val in venc.items()), key=lambda z: -z["valor"])
        anexos = [{"nome": (a.get("ds_licitacao_anexo") or a.get("nome_arquivo") or "Documento").strip(),
                   "data": a.get("dt_inclusao"),
                   "url": f"{API}/licitacoes/licitacoes/anexos.anexo?id_anexo={a['id_anexo']}&&id_processo_compra={idp}"}
                  for a in (det.get("anexos") or []) if a.get("id_anexo")]
        dt_proc = (datas.get("dt_processo_compra") or "")[:10] or None
        hom = x.get("dt_homologacao")
        if hom and "/" in hom:
            dd, mm, aa = hom.split("/")
            hom = f"{aa}-{mm}-{dd}"
        unid = (x.get("ds_unidade_adm") or "").strip()
        varias = unid.count("|") >= 1
        itens.append({
            "id": idp,
            "edital": x.get("nr_edital") or x.get("nr_modalidade"),
            "processo": f"{x.get('nr_processo_compra')}/{dt_proc[:4] if dt_proc else x.get('ano_modalidade')}",
            "modalidade": x.get("ds_modalidade"),
            "tipo": x.get("ds_tp_aquisicao"),
            "lei": x.get("lei"),
            "secretaria": "Várias secretarias" if varias else (unid.title().replace(" De ", " de ").replace(" Da ", " da ").replace(" Do ", " do ").replace(" E ", " e ") if unid and unid != "-" else "Não informada"),
            "objeto": re.sub(r"\s+", " ", x.get("objeto") or "").strip(),
            "situacao": situacao_simples(x.get("ds_st_processo_compra")),
            "situacao_detalhe": re.sub(r"\s+", " ", x.get("ds_st_processo_compra") or "").strip(),
            "valor_estimado": reais(x.get("vl_estimado")),
            "valor_homologado": float(proc.get("vl_total_homologado") or 0) or None,
            "datas": {
                "processo": dt_proc,
                "propostas_ate": (proc.get("data_encerramento_proposta") or "")[:16] or None,
                "julgamento": (datas.get("dt_julgamento") or "")[:16] or None,
                "homologacao": hom or (datas.get("dt_homologacao") or None),
            },
            "modo_disputa": proc.get("modo_disputa"),
            "pncp": proc.get("situacao_pncp"),
            "vencedores": vencedores,
            "anexos": anexos,
        })
    return itens


def salvar_licitacoes(chave, id_ent, ano):
    itens = coletar_licitacoes(id_ent, ano)
    if itens is None:
        return False
    # Liga cada licitação aos contratos assinados com o mesmo número de processo.
    contratos = {}
    for nome in os.listdir(SAIDA):
        if re.fullmatch(rf"{chave}-\d{{4}}\.json", nome):
            with open(os.path.join(SAIDA, nome), encoding="utf-8") as fh:
                for c in json.load(fh).get("contratos", []):
                    k = re.sub(r"\s+", "", c.get("processo") or "")
                    if k:
                        contratos.setdefault(k, []).append({k2: c[k2] for k2 in ("numero", "contratado", "valor_total", "assinatura", "pdf")})
    for i in itens:
        i["contratos"] = contratos.get(i["processo"], [])
    with open(os.path.join(SAIDA, f"licitacoes-{chave}-{ano}.json"), "w", encoding="utf-8") as fh:
        json.dump({"entidade": chave, "ano": ano, "atualizado_em": datetime.now(BRT).strftime("%Y-%m-%dT%H:%M:%S-03:00"),
                   "fonte": PORTAL, "licitacoes": itens}, fh, ensure_ascii=False, separators=(",", ":"))
    anos = sorted(int(m.group(1)) for n in os.listdir(SAIDA) if (m := re.fullmatch(rf"licitacoes-{chave}-(\d{{4}})\.json", n)))
    with open(os.path.join(SAIDA, f"licitacoes-{chave}-anos.json"), "w", encoding="utf-8") as fh:
        json.dump({"anos": anos}, fh)
    print(f"OK licitações {chave} {ano}: {len(itens)}")
    return True


def indice(chave):
    """Junta o resumo de todos os anos já coletados em dados/<chave>-anos.json."""
    anos = []
    for nome in sorted(os.listdir(SAIDA)):
        m = re.fullmatch(rf"{chave}-(\d{{4}})\.json", nome)
        if not m:
            continue
        with open(os.path.join(SAIDA, nome), encoding="utf-8") as fh:
            d = json.load(fh)
        t = d["gastos"]["total"]
        anos.append({
            "ano": d["ano"], "empenhado": t["empenhado"], "pago": t["pago"],
            "folha": d["gastos"]["grupos"]["folha"]["empenhado"],
            "contratos": len(d["contratos"]),
            "contratos_sem_licitacao": sum(1 for c in d["contratos"] if c["sem_licitacao"] is True),
            "contratos_modalidade_informada": sum(1 for c in d["contratos"] if c["sem_licitacao"] is not None),
            "pagamentos_completos": d["gastos"].get("qualidade", {}).get("pagamentos_completos", True),
            "receitas": None if not d.get("receitas") else {
                "total": d["receitas"]["total"], "propria": d["receitas"]["propria"],
                **{i["chave"]: i["valor"] for i in d["receitas"]["itens"]}},
            "atualizado_em": d["atualizado_em"],
        })
    with open(os.path.join(SAIDA, f"{chave}-anos.json"), "w", encoding="utf-8") as fh:
        json.dump({"entidade": chave, "anos": anos}, fh, ensure_ascii=False, separators=(",", ":"))


# ---------------------------------------------------------------- Dívida (Tesouro Nacional / Siconfi)
SICONFI = "https://apidatalake.tesouro.gov.br/ords/siconfi/tt/rgf"
IBGE_CRUZEIRO = 3513405
CONTAS_DIVIDA = {
    "dc": "DÍVIDA CONSOLIDADA - DC (I)",
    "prev": "De Contribuições Previdenciárias",
    "fgts": "Do FGTS",
    "prec": "Precatórios Posteriores",
    "fin": "Financiamentos",
    "caixa": "Disponibilidade de Caixa Bruta",
    "rpp": "(-) Restos a Pagar Processados",
    "dcl": "DÍVIDA CONSOLIDADA LÍQUIDA",
    "rcl": "RECEITA CORRENTE LÍQUIDA - RCL",
}


def _rgf(ano, quad):
    q = urllib.parse.urlencode({"an_exercicio": ano, "in_periodicidade": "Q", "nr_periodo": quad,
                                "co_tipo_demonstrativo": "RGF", "co_poder": "E", "id_ente": IBGE_CRUZEIRO,
                                "no_anexo": "RGF-Anexo 02"})
    req = urllib.request.Request(SICONFI + "?" + q, headers={"User-Agent": "ObservatorioCruzeiro/1.0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        itens = json.load(r).get("items") or []
    col = f"Até o {quad}º Quadrimestre"
    linha = {}
    for k, nome in CONTAS_DIVIDA.items():
        achado = next((i for i in itens if i.get("coluna") == col and (i.get("conta") or "").startswith(nome)), None)
        linha[k] = round(float(achado["valor"]), 2) if achado and achado.get("valor") is not None else None
    return linha if linha.get("dc") is not None else None


def coletar_divida():
    """Dívida da Prefeitura declarada ao Tesouro (RGF, Anexo 2). Falha sem derrubar a coleta."""
    caminho = os.path.join(SAIDA, "divida-prefeitura.json")
    try:
        with open(caminho, encoding="utf-8") as fh:
            dados = json.load(fh)
    except Exception:  # noqa: BLE001
        dados = {"anos": []}
    por_ano = {a["ano"]: a for a in dados.get("anos", [])}
    atual = datetime.now(BRT).year
    for ano in range(2018, atual + 1):
        if ano in por_ano and por_ano[ano].get("q") == 3 and ano < atual - 1:
            continue  # ano fechado e já coletado
        for quad in (3, 2, 1):
            try:
                linha = _rgf(ano, quad)
            except Exception as e:  # noqa: BLE001
                print(f"Dívida {ano}/{quad}: {e}", file=sys.stderr)
                linha = None
            if linha:
                por_ano[ano] = {"ano": ano, "q": quad, **linha}
                break
    dados["anos"] = [por_ano[a] for a in sorted(por_ano)]
    with open(caminho, "w", encoding="utf-8") as fh:
        json.dump(dados, fh, ensure_ascii=False, indent=1)
    print("Dívida:", ", ".join(f"{a['ano']}/{a['q']}Q" for a in dados["anos"]))


# ---------------------------------------------------------------- Pessoal da educação (portal de RH)
LOTACAO_EDUCACAO = re.compile(r"EDUCA|ESCOLA|EMEF|EMEI|CRECHE|CEIC|ENSINO", re.I)
TIPOS_CARGO = [
    ("Professores temporários (contrato)", r"^PROFESSOR.*(TEMP|- T$)"),
    ("Professores substitutos (concursados)", r"^PROFESSOR.*SUBST"),
    ("Professores efetivos", r"^PROFESSOR"),
    ("Cargos em comissão", r"^(ASSESSOR DE SECRETARIO|ASSESSOR|DIRETOR|SUBSECRETARIO|SECRETARIO|CHEFE DE GABINETE|OUVIDOR)$"),
    ("Direção e coordenação pedagógica", r"DIRETOR|COORDENADOR|VICE"),
    ("Técnicos em Desenvolvimento Escolar (TDE)", r"DESENVOLVIMENTO ESCOLAR"),
    ("Atendentes de creche", r"ATENDENTE"),
    ("Inspetores de alunos", r"INSPETOR"),
    ("Cuidadores, monitores e auxiliares de classe", r"CUIDADOR|MONITOR|AUXILIAR DE CLASSE|AGENTE ESCOLAR"),
    ("Merenda", r"MERENDEIR|COZINH|NUTRICION"),
    ("Limpeza, manutenção e vigilância", r"SERVENTE|AJUDANTE|ZELADOR|VIGIA|VIGILANTE|PORTEIRO|JARDINEIRO|PEDREIRO|ELETRICISTA"),
    ("Administrativo", r"ORGANIZACAO ESCOLAR|SECRETARIO|ESCRITURARIO|AGENTE ADMIN|AUXILIAR ADMIN|ASSISTENTE ADMIN|TECNICO ADMIN"),
    ("Motoristas", r"MOTORISTA"),
]
TEMPORARIO = re.compile(r"TEMP|- T$", re.I)  # substituto em Cruzeiro é cargo de concurso (quadro próprio, admitidos em 2010/2012)


def tipo_cargo(cargo):
    c = (cargo or "").upper().strip()
    for nome, rx in TIPOS_CARGO:
        if re.search(rx, c):
            return nome
    return "Outros"


def _contar_educacao(lista):
    c = defaultdict(int)
    for r in lista:
        if not LOTACAO_EDUCACAO.search((r.get("lotacao") or "").strip()):
            continue
        t = tipo_cargo(r.get("cargo"))
        temp = bool(TEMPORARIO.search(r.get("cargo") or ""))
        c["total"] += 1
        c["temporarios"] += temp
        c[t + (" | temp" if temp else " | efet")] += 1
    return dict(c)


def coletar_historico_pessoal_educacao(desde=2021):
    """Quadro da educação mês a mês, para ver contratações e oscilações. Incremental."""
    caminho = os.path.join(SAIDA, "educacao-pessoal-historico.json")
    try:
        with open(caminho, encoding="utf-8") as fh:
            hist = {m["mes"]: m for m in json.load(fh)["meses"]}
    except Exception:  # noqa: BLE001
        hist = {}
    hoje = datetime.now(BRT)
    a, m = desde, 1
    recentes = set()
    for k in range(3):  # sempre recoleta os 3 últimos meses
        mm, aa = hoje.month - k, hoje.year
        while mm < 1:
            mm, aa = mm + 12, aa - 1
        recentes.add(f"{aa}-{mm:02d}")
    while (a, m) <= (hoje.year, hoje.month):
        chave = f"{a}-{m:02d}"
        if chave not in hist or chave in recentes:
            try:
                lista = get("rh/servidores/servidores_ativos", {"competencia": f"{m:02d}/{a}", "id_entidade": 2}).get("servidores_ativos") or []
                if lista:
                    hist[chave] = {"mes": chave, **_contar_educacao(lista)}
            except Exception as e:  # noqa: BLE001
                print(f"Histórico pessoal {chave}: {e}", file=sys.stderr)
        m += 1
        if m > 12:
            a, m = a + 1, 1
    with open(caminho, "w", encoding="utf-8") as fh:
        json.dump({"fonte": "Portal da Transparência da Prefeitura — servidores ativos por competência",
                   "meses": [hist[k] for k in sorted(hist)]}, fh, ensure_ascii=False, separators=(",", ":"))
    print(f"Histórico do pessoal da educação: {len(hist)} meses")


def coletar_pessoal_educacao():
    """Servidores ativos lotados na educação, contados por tipo e por escola. Sem nomes."""
    hoje = datetime.now(BRT)
    lista, comp = None, None
    for atras in range(0, 3):
        m, a = hoje.month - atras, hoje.year
        while m < 1:
            m, a = m + 12, a - 1
        comp = f"{m:02d}/{a}"
        try:
            lista = get("rh/servidores/servidores_ativos", {"competencia": comp, "id_entidade": 2}).get("servidores_ativos") or []
        except Exception as e:  # noqa: BLE001
            print(f"Pessoal {comp}: {e}", file=sys.stderr)
            lista = []
        if lista:
            break
    if not lista:
        return
    tipos, escolas, cargos = defaultdict(lambda: [0, 0]), {}, {}
    total = [0, 0]
    for r in lista:
        lot = (r.get("lotacao") or "").strip()
        if not LOTACAO_EDUCACAO.search(lot):
            continue
        t = tipo_cargo(r.get("cargo"))
        temp = 1 if TEMPORARIO.search(r.get("cargo") or "") else 0
        tipos[t][temp] += 1
        total[temp] += 1
        cg = cargos.setdefault((r.get("cargo") or "").strip(), [0, 0, t])
        cg[temp] += 1
        e = escolas.setdefault(lot, {"nome": lot, "total": 0, "temporarios": 0, "tipos": defaultdict(int)})
        e["total"] += 1
        e["temporarios"] += temp
        e["tipos"][t] += 1
    saida = {
        "competencia": comp, "fonte": "Portal da Transparência da Prefeitura — Recursos Humanos, servidores ativos",
        "total": sum(total), "temporarios": total[1],
        "tipos": sorted(({"nome": k, "efetivos": v[0], "temporarios": v[1], "total": v[0] + v[1]} for k, v in tipos.items()), key=lambda x: -x["total"]),
        "escolas": sorted(({**e, "tipos": dict(e["tipos"])} for e in escolas.values()), key=lambda x: -x["total"]),
        "cargos": sorted(({"cargo": k, "tipo": v[2], "efetivos": v[0], "temporarios": v[1], "total": v[0] + v[1]} for k, v in cargos.items()),
                         key=lambda x: -x["total"]),
    }
    with open(os.path.join(SAIDA, "educacao-pessoal.json"), "w", encoding="utf-8") as fh:
        json.dump(saida, fh, ensure_ascii=False, indent=1)
    print(f"Pessoal da educação ({comp}): {saida['total']} servidores, {len(escolas)} lotações")


# ---------------------------------------------------------------- Fila das creches (sistema de inscrições da Secretaria de Educação)
FILA_API = "https://inscricoes.sistemasemeccruzeiro.com.br/api"


def _get_fila(caminho):
    req = urllib.request.Request(FILA_API + caminho, headers={"User-Agent": "ObservatorioCidadaoCruzeiro/1.0", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read().decode("utf-8"))


def coletar_fila_creches():
    """Totais da lista de espera das creches. NUNCA guarda nome, protocolo ou dado individual."""
    caminho = os.path.join(SAIDA, "creches-fila.json")
    try:
        with open(caminho, encoding="utf-8") as fh:
            dados = json.load(fh)
    except Exception:  # noqa: BLE001
        dados = {"historico": []}
    hoje = datetime.now(BRT)
    periodos = _get_fila("/periodos").get("data") or []
    atual = {}
    for per in periodos:
        lista = _get_fila("/inscricoes/classificadas?" + urllib.parse.urlencode({"periodo_id": per["id"]})).get("data") or []
        esperas = []
        for x in lista:
            try:
                ins = datetime.fromisoformat(str(x.get("data_inscricao")).replace("Z", "+00:00"))
                esperas.append((hoje - ins.astimezone(BRT)).days)
            except Exception:  # noqa: BLE001
                pass
        por = {k: defaultdict(int) for k in ("escola", "etapa", "bairro")}
        for x in lista:
            for k in por:
                por[k][(x.get(k) or "Não informado").strip()] += 1
        atual[str(per["ano"])] = {
            "ano": per["ano"], "inscricoes_de": per.get("data_inicio", "")[:10], "inscricoes_ate": per.get("data_fim", "")[:10],
            "aguardando": len(lista), "prioridade": sum(1 for x in lista if x.get("prioridade")),
            "espera_media_dias": round(sum(esperas) / len(esperas)) if esperas else None,
            "espera_max_dias": max(esperas) if esperas else None,
            **{f"por_{k}": dict(sorted(v.items(), key=lambda i: -i[1])) for k, v in por.items()},
        }
    dados.update({"fonte": "Sistema de inscrições das creches da Secretaria Municipal de Educação (lista pública de classificação)",
                  "atualizado": hoje.strftime("%Y-%m-%d"), "periodos": atual})
    dia = hoje.strftime("%Y-%m-%d")
    hist = [h for h in dados.get("historico", []) if h["dia"] != dia]
    hist.append({"dia": dia, **{a: p["aguardando"] for a, p in atual.items()}})
    dados["historico"] = hist[-1500:]
    with open(caminho, "w", encoding="utf-8") as fh:
        json.dump(dados, fh, ensure_ascii=False, indent=1)
    print("Fila das creches:", {a: p["aguardando"] for a, p in atual.items()})


def main():
    # Uso: coletar.py            -> ano corrente
    #      coletar.py 2024       -> um ano
    #      coletar.py 2008-2025  -> vários anos (carga histórica, feita uma vez)
    atual = datetime.now(BRT).year
    arg = sys.argv[1] if len(sys.argv) > 1 else str(atual)
    if "-" in arg:
        a, b = arg.split("-")
        anos = list(range(int(a), int(b) + 1))
    else:
        anos = [int(arg)]
    os.makedirs(SAIDA, exist_ok=True)
    if os.environ.get("SO_LICITACOES"):
        for ano in anos:
            for chave, ent in ENTIDADES.items():
                salvar_licitacoes(chave, ent["id"], ano)
        return
    if os.environ.get("SO_ORCAMENTO"):
        for ano in anos:
            for chave, ent in ENTIDADES.items():
                caminho = os.path.join(SAIDA, f"{chave}-{ano}.json")
                if not os.path.exists(caminho):
                    continue
                with open(caminho, encoding="utf-8") as fh:
                    d = json.load(fh)
                if os.environ.get("SO_ORCAMENTO") != "receitas":
                    d["orcamento"] = coletar_orcamento(ent["id"], ano)
                d["receitas"] = coletar_receitas(ent["id"], ano)
                with open(caminho, "w", encoding="utf-8") as fh:
                    json.dump(d, fh, ensure_ascii=False, separators=(",", ":"))
                print(ano, "orçamento", "ok" if d.get("orcamento") else "-", "receitas", "ok" if d.get("receitas") else "-")
        for chave in ENTIDADES:
            indice(chave)
        return
    for ano in anos:
        try:
            coletar_ano(ano)
        except (SystemExit, Exception) as e:  # noqa: BLE001
            if len(anos) == 1:
                raise
            print(f"ERRO {ano}: {e}", file=sys.stderr)
    for chave in ENTIDADES:
        indice(chave)
    if len(anos) == 1:
        try:
            coletar_divida()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO dívida: {e}", file=sys.stderr)
        try:
            coletar_fila_creches()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO fila das creches: {e}", file=sys.stderr)
        try:
            coletar_historico_pessoal_educacao()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO histórico do pessoal: {e}", file=sys.stderr)
        try:
            coletar_pessoal_educacao()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO pessoal da educação: {e}", file=sys.stderr)
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import controle_mp
            controle_mp.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO recomendações do MP: {e}", file=sys.stderr)
        try:
            import agenda
            agenda.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO agenda: {e}", file=sys.stderr)
        try:
            import orcamento
            orcamento.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO orçamento (SICONFI): {e}", file=sys.stderr)
        try:
            import cauc
            cauc.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO CAUC: {e}", file=sys.stderr)
        try:
            import emendas_portal
            emendas_portal.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO emendas do portal: {e}", file=sys.stderr)
        try:
            import contratos_resumo
            contratos_resumo.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO ranking de contratos: {e}", file=sys.stderr)
        for mod in ("estagiarios", "remuneracoes"):
            try:
                __import__(mod).main()
            except Exception as e:  # noqa: BLE001
                print(f"ERRO {mod}: {e}", file=sys.stderr)
        try:
            import saae_tce
            saae_tce.pessoal()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO pessoal do SAAE: {e}", file=sys.stderr)
        try:
            sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
            import educacao_tce
            educacao_tce.atualizar([anos[0] - 1, anos[0]])
        except Exception as e:  # noqa: BLE001
            print(f"ERRO educação (TCE): {e}", file=sys.stderr)
        try:
            # Junta portal e TCE por emenda e confere um com o outro (depois das duas coletas)
            import emendas_objeto
            emendas_objeto.main()
        except Exception as e:  # noqa: BLE001
            print(f"ERRO emendas (objeto e conferência): {e}", file=sys.stderr)
        for chave, ent in ENTIDADES.items():
            for a_ in (anos[0] - 1, anos[0]):
                try:
                    salvar_licitacoes(chave, ent["id"], a_)
                except Exception as e:  # noqa: BLE001
                    print(f"ERRO licitações {a_}: {e}", file=sys.stderr)


def coletar_ano(ano):
    for chave, ent in ENTIDADES.items():
        print(f"Coletando {chave} {ano}…")
        contratos = coletar_contratos(ent["id"], ano)
        gastos = coletar_gastos(ent["id"], ano, ent["cnpj_proprio"])
        # Conferência: o total somado tem de bater com o total do próprio portal.
        oficial = reais((gastos["total"]["conferencia_portal"] or {}).get("total_empenhado_per"))
        if oficial and abs(oficial - gastos["total"]["empenhado"]) > 1:
            raise SystemExit(f"Soma não confere com o portal: {gastos['total']['empenhado']} x {oficial}")
        orcamento = coletar_orcamento(ent["id"], ano)
        receitas = coletar_receitas(ent["id"], ano)
        dados = {
            "entidade": chave, "ano": ano,
            "atualizado_em": datetime.now(BRT).strftime("%Y-%m-%dT%H:%M:%S-03:00"),
            "fonte": PORTAL,
            "contratos": contratos,
            "gastos": gastos,
            "orcamento": orcamento,
            "receitas": receitas,
        }
        caminho = os.path.join(SAIDA, f"{chave}-{ano}.json")
        with open(caminho, "w", encoding="utf-8") as fh:
            json.dump(dados, fh, ensure_ascii=False, separators=(",", ":"))
        if ano == datetime.now(BRT).year:  # cópia "atual", que o site abre
            with open(os.path.join(SAIDA, f"{chave}.json"), "w", encoding="utf-8") as fh:
                json.dump(dados, fh, ensure_ascii=False, separators=(",", ":"))
        print(f"OK {caminho}: {len(contratos)} contratos, {gastos['total']['empenhos']} empenhos, "
              f"{len(gastos['fornecedores'])} fornecedores")


if __name__ == "__main__":
    main()

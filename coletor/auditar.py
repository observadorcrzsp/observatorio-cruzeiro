#!/usr/bin/env python3
"""Auditoria dos dados de emendas: confere, registro por registro, se o que vai para a página veio das fontes
coletadas e se cada vínculo (emenda do portal × emenda do TCE, empenho × emenda, empenho × licitação) tem evidência.

Não usa nenhuma função de `emendas_objeto.py`: as regras são reescritas aqui de propósito, para que um erro do
gerador não seja repetido pela auditoria. Lê só os arquivos de `dados/`; não consulta a internet.

    python3 coletor/auditar.py                 # relatório curto: só erros e avisos; sai com código 1 se houver erro
    python3 coletor/auditar.py --exemplos 5    # no máximo 5 arquivos por regra
    python3 coletor/auditar.py --ok            # lista também as regras e os arquivos sem falha
    python3 coletor/auditar.py --json          # resultado completo, para outro programa ler
    python3 coletor/auditar.py --amostra 3     # sorteia registros de cada tipo de vínculo para conferir na fonte oficial
    python3 coletor/auditar.py --dados /tmp/copia   # audita uma cópia da pasta dados/ (para experimentar)
"""
import argparse
import glob
import json
import os
import random
import re
import sys
import unicodedata
from datetime import date
from urllib.parse import urlparse

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DADOS = os.path.join(RAIZ, "dados")
PORTAL = "https://pmcruzeiro.geosiap.net.br/portal-transparencia"

ERRO, AVISO = "erro", "aviso"
REGRAS = {
    # cobertura: nada some e nada é duplicado no caminho entre a coleta e o objeto
    "COB-1": (ERRO, "Cada emenda do portal tem exatamente um arquivo de detalhe, e vice-versa"),
    "COB-2": (ERRO, "Cada emenda do TCE aparece em exatamente um arquivo de detalhe"),
    "COB-3": (ERRO, "O resumo (lista) e os arquivos de detalhe têm as mesmas emendas e os mesmos valores"),
    # vínculo emenda do portal × emenda do TCE
    "VIN-1": (ERRO, "Emenda casada pelo número: mesmo número e esfera; se o número se repete numa fonte, também o mesmo valor"),
    "VIN-2": (ERRO, "Emenda casada pela proposta: mesma esfera, mesmo valor e autor compatível"),
    "VIN-3": (ERRO, "Emenda casada pela proposta só quando o par é único; se outra emenda do portal serviria, tem de estar marcada como ambígua"),
    "VIN-6": (ERRO, "Vínculo ambíguo: sem proposta atribuída, sem rendimento do TCE, com o motivo e as propostas candidatas, todas de mesmo valor"),
    "VIN-7": (ERRO, "Toda emenda com dado do TCE diz como foi ligada (pelo número, pela proposta ou ambígua)"),
    "VIN-4": (ERRO, "Chegada e rendimento do TCE no objeto são os da emenda do TCE vinculada, e as parcelas somam o total"),
    "VIN-5": (ERRO, "Valor indicado e repassado do portal no objeto são os da emenda do portal"),
    "VIN-8": (ERRO, "O id do TCE gravado na emenda é o da emenda do TCE vinculada (é por ele que a página junta as duas fontes)"),
    "EXC-1": (ERRO, "As exceções da lista (o que a página explica no cartão) são as conferências que não conferem no detalhe, com os mesmos valores"),
    "CON-1": (ERRO, "A lista de situações da emenda é exatamente o conjunto das conferências dela; 'tudo confere' só se todas conferem"),
    # empenhos
    "EMP-1": (ERRO, "Os empenhos do objeto são os mesmos da fonte (número, ano e valor empenhado)"),
    "EMP-2": (ERRO, "Nenhum empenho aparece em duas emendas"),
    "EMP-3": (ERRO, "O valor empenhado do TCE no objeto é o do mesmo empenho (número e ano) no TCE"),
    "EMP-4": (ERRO, "Os pagamentos do objeto são os lançamentos coletados, e os totais pagos são a soma deles"),
    "EMP-5": (ERRO, "Onde a conferência diz 'confere', os valores das duas fontes são de fato iguais"),
    "EMP-6": (AVISO, "Pagamento ou liquidação com data anterior à do empenho"),
    "EMP-7": (ERRO, "O CNPJ do credor no objeto é o que está na fonte"),
    "EMP-8": (ERRO, "Os prazos em dias batem com as datas do próprio empenho"),
    # licitação
    "LIC-1": (ERRO, "Só empenho de licitação ou adesão a ata é ligado a uma licitação; dispensa e compra direta, não"),
    "LIC-2": (ERRO, "Empenho ligado a licitação: o processo existe na coleta e o edital (ou o credor vencedor) bate"),
    "LIC-3": (ERRO, "'Credor consta entre os vencedores' confere com a lista de vencedores da licitação coletada"),
    "LIC-4": (ERRO, "Toda licitação listada na emenda é usada por um empenho dela e repete os dados da coleta"),
    # totais
    "TOT-1": (ERRO, "Os totais da emenda vêm da fonte: empenhado é o total do portal; pago é a soma dos empenhos"),
    "TOT-3": (AVISO, "No portal, o total empenhado ou pago da emenda difere da soma dos empenhos listados nela (inconsistência da fonte)"),
    "TOT-2": (ERRO, "A lista de empresas da emenda é a soma dos empenhos por CNPJ"),
    # fontes
    "FON-1": (ERRO, "Toda fonte marcada na emenda tem a origem e o link oficial preenchidos"),
    "FON-2": (ERRO, "Todo link do objeto aponta para um endereço oficial"),
    # privacidade
    "PRI-1": (ERRO, "Nenhum CPF nos arquivos gerados"),
    "PRI-2": (ERRO, "Nenhum campo de agência, conta bancária ou CPF nos arquivos gerados"),
    "PRI-3": (ERRO, "Pessoa física aparece sem nome, sem documento e sem histórico do empenho"),
    "PRI-4": (AVISO, "Nome com 11 dígitos seguidos (possível CPF em nome de MEI; decisão de 23/12/2026: fora por enquanto)"),
}
DOMINIOS_OFICIAIS = (".gov.br", ".leg.br", ".jus.br", ".mp.br", "pmcruzeiro.geosiap.net.br")
CAMPOS_PROIBIDOS = {"agencia", "numero_conta", "conta_numero", "nr_conta", "cpf", "documento"}
TIPOS_COM_LICITACAO = ("Licitação", "Adesão à ata de registro de preço")
RE_CPF = re.compile(r"\d{3}\.\d{3}\.\d{3}-\d{2}")
RE_CNPJ = re.compile(r"\d{2}\.\d{3}\.\d{3}/\d{4}-\d{2}")


# ---------------------------------------------------------------- apoio

def dig(t):
    return re.sub(r"\D", "", str(t or ""))


def norm(t):
    t = unicodedata.normalize("NFD", str(t or "").lower())
    return "".join(c for c in t if unicodedata.category(c) != "Mn")


def palavras(t):
    return {w for w in re.split(r"[^a-z]+", norm(t)) if len(w) > 3}


def igual(a, b, tol=0.01):
    if a is None or b is None:
        return a is None and b is None
    return abs(a - b) <= tol


def soma(itens):
    return round(sum(itens), 2)


def iso(d):
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", str(d or ""))
    return "%s-%s-%s" % (m.group(3), m.group(2), m.group(1)) if m else (str(d)[:10] if d else None)


def dias(a, b):
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def edital(n):
    return "/".join(p.lstrip("0") or "0" for p in str(n or "").strip().split("/"))


def rend(t):
    r = t.get("rendimentos")
    return r if isinstance(r, dict) else {"total": r or 0.0, "meses": None}


def percorrer(x, caminho=""):
    """Todos os (caminho, chave, valor) de um objeto JSON."""
    if isinstance(x, dict):
        for k, v in x.items():
            yield caminho, k, v
            yield from percorrer(v, caminho + "/" + k)
    elif isinstance(x, list):
        for v in x:
            yield from percorrer(v, caminho)


ARQ_PORTAL, ARQ_TCE, ARQ_MOV, ARQ_RESUMO = "dados/emendas-portal.json", "dados/emendas.json", "dados/emendas-tce-empenhos.json", "dados/emendas-resumo.json"


def arquivo_do_detalhe(did):
    return "dados/emendas/%s.json" % re.sub(r"[^A-Za-z0-9-]", "", did)


class Resultado:
    def __init__(self, detalhes=()):
        self.conferidos = {k: 0 for k in REGRAS}
        self.falhas = {k: [] for k in REGRAS}
        self.detalhes = set(detalhes)
        # por arquivo auditado: quantas conferências foram feitas nele e quais regras falharam
        self.arquivos = {arquivo_do_detalhe(d): {"conferencias": 0, "erros": {}, "avisos": {}} for d in detalhes}

    def _arquivos(self, onde):
        """Em que arquivo está o registro conferido, pelo começo do texto que o identifica."""
        inicio = onde.split(" ")[0]
        if inicio.startswith("resumo:"):
            return [ARQ_RESUMO]
        if inicio in self.detalhes:
            return [arquivo_do_detalhe(inicio)]
        if onde.startswith("TCE "):
            return [ARQ_TCE]
        if onde.startswith("portal "):
            return [ARQ_PORTAL]
        return []

    def checar(self, regra, certo, onde, detalhe="", arquivos=None):
        self.conferidos[regra] += 1
        arqs = arquivos if arquivos is not None else self._arquivos(onde)
        for a in arqs:
            x = self.arquivos.setdefault(a, {"conferencias": 0, "erros": {}, "avisos": {}})
            x["conferencias"] += 1
            if not certo:
                grupo = x["erros" if REGRAS[regra][0] == ERRO else "avisos"]
                grupo[regra] = grupo.get(regra, 0) + 1
        if not certo:
            self.falhas[regra].append({"onde": onde, "detalhe": detalhe, "arquivos": arqs})
        return certo

    def arquivos_com_falha(self, nivel="erros"):
        return {a: x[nivel] for a, x in sorted(self.arquivos.items()) if x[nivel]}

    def erros(self):
        return sum(len(f) for k, f in self.falhas.items() if REGRAS[k][0] == ERRO)

    def como_dict(self):
        return {"regras": {k: {"nivel": REGRAS[k][0], "regra": REGRAS[k][1], "conferidos": self.conferidos[k], "falhas": self.falhas[k]} for k in REGRAS},
                "arquivos": dict(sorted(self.arquivos.items()))}


# ---------------------------------------------------------------- auditoria

def excecoes_do_detalhe(d):
    """O que não confere no arquivo de detalhe, no formato da lista de exceções do resumo (cada item como texto ordenável)."""
    itens = []

    def junta(dado, bloco, chave, **valores):
        c = (bloco or {}).get(chave) or {}
        if c.get("situacao") and c["situacao"] not in ("confere", "igual"):
            itens.append(dict(valores, dado=dado, situacao=c["situacao"], motivo=c.get("motivo")))

    ch, re_, cl = d.get("chegada") or {}, d.get("rendimento") or {}, d.get("classificacao") or {}
    junta("chegada", ch, "conferencia", portal=(ch.get("portal") or {}).get("repassado"), tce=(ch.get("tce") or {}).get("recebido"))
    junta("rendimento", re_, "conferencia", portal=re_.get("portal"), tce=(re_.get("tce") or {}).get("total"))
    junta("classificacao", cl, "conferencia", portal=(cl.get("fontes") or {}).get("portal"), tce=((cl.get("fontes") or {}).get("tce") or {}).get("tipo"))
    for e in d.get("empenhos") or []:
        n = "%s/%s" % (e.get("numero"), e.get("ano"))
        emp, pago = e.get("empenhado") or {}, e.get("pago") or {}
        junta("empenhado", emp, "conferencia", empenho=n, portal=emp.get("portal"), portal_empenhos=emp.get("portal_empenhos"), tce=emp.get("tce"))
        junta("pago", pago, "conferencia", empenho=n, portal=pago.get("portal_empenhos"), tce=pago.get("tce"))
        junta("modulo_emendas", pago, "modulo_emendas", empenho=n, portal_emendas=pago.get("portal_emendas"), portal_empenhos=pago.get("portal_empenhos"))
    return sorted(json.dumps(x, sort_keys=True, ensure_ascii=False) for x in itens)


def auditar(portal, tce, movimentos, licitacoes, resumo, detalhes):
    """`portal`: dados/emendas-portal.json. `tce`: dados/emendas.json. `movimentos`: dados/emendas-tce-empenhos.json.
    `licitacoes`: lista de licitações coletadas. `resumo`: dados/emendas-resumo.json. `detalhes`: {id: objeto}."""
    r = Resultado(detalhes)
    P = {str(e["id"]): e for e in portal.get("emendas") or []}
    T = tce.get("emendas") or []
    M = movimentos.get("empenhos") or {}
    L = {}
    for l in licitacoes or []:
        L.setdefault(l.get("processo"), []).append(l)

    # --- cobertura
    for pid in P:
        r.checar("COB-1", "p" + pid in detalhes, "portal id " + pid, "sem arquivo de detalhe")
    for did in detalhes:
        if did.startswith("p"):
            r.checar("COB-1", did[1:] in P, did, "arquivo de detalhe sem emenda no portal")

    def tce_do(d):
        """A emenda do TCE que o objeto diz usar, achada pela descrição que ele guarda."""
        ref = ((d.get("classificacao") or {}).get("fontes") or {}).get("tce") or {}
        cands = [t for t in T if t.get("descricao") == ref.get("descricao")]
        num = dig(d.get("proposta_no_tce") or d.get("numero"))
        return next((t for t in cands if dig(t.get("numero")) == num), cands[0] if cands else None)

    def ambiguo(d):
        return (d.get("vinculo_tce") or {}).get("situacao") == "ambiguo"
    com_tce = {did: tce_do(d) for did, d in detalhes.items() if (d.get("fontes") or {}).get("tce") and not ambiguo(d)}
    candidata = {}
    for did, d in detalhes.items():
        if ambiguo(d):
            for c in d["vinculo_tce"].get("candidatas") or []:
                candidata.setdefault(c.get("descricao"), []).append(did)
    for t in T:
        usos = [did for did, x in com_tce.items() if x is t]
        cand = candidata.get(t.get("descricao")) or []
        r.checar("COB-2", (len(usos) == 1 and not cand) or (not usos and len(cand) > 1), "TCE %s (%s)" % (t.get("id"), t.get("numero") or t.get("descricao")),
                 "ligada a %d arquivos (%s) e candidata em %d" % (len(usos), ", ".join(usos) or "nenhum", len(cand)))
    for did, t in com_tce.items():
        r.checar("COB-2", t is not None, did, "diz ter dado do TCE, mas a emenda do TCE não foi encontrada")

    R = {e["id"]: e for e in resumo.get("emendas") or []}
    for did in set(R) | set(detalhes):
        if not r.checar("COB-3", did in R and did in detalhes, did, "está só no resumo" if did in R else "está só nos detalhes",
                        arquivos=[ARQ_RESUMO] + ([arquivo_do_detalhe(did)] if did in detalhes else [])):
            continue
        a, d = R[did], detalhes[did]
        dif = [c for c in ("numero", "ano", "esfera", "autor", "proposta_no_tce", "tce_id", "vinculo_tce") if a.get(c) != d.get(c)]
        if a.get("empenhos") != len(d.get("empenhos") or []):
            dif.append("empenhos")
        if (a.get("conferencia") or {}).get("tudo_confere") != (d.get("conferencia") or {}).get("tudo_confere"):
            dif.append("tudo_confere")
        esperadas = excecoes_do_detalhe(d)
        tem = sorted(json.dumps(x, sort_keys=True, ensure_ascii=False) for x in a.get("excecoes") or [])
        r.checar("EXC-1", a.get("excecoes") is not None and tem == esperadas, did,
                 "a lista tem %d exceções; o detalhe tem %d conferências que não conferem%s" % (
                     len(tem), len(esperadas), "" if len(tem) != len(esperadas) else " (valores ou motivos diferentes)"),
                 arquivos=[ARQ_RESUMO, arquivo_do_detalhe(did)])
        if a.get("pix") != (d.get("classificacao") or {}).get("pix"):
            dif.append("pix")
        r.checar("COB-3", not dif, did, "campos diferentes: " + ", ".join(dif))

    # --- vínculo emenda do portal × emenda do TCE
    for did, d in detalhes.items():
        p = P.get(did[1:]) if did.startswith("p") else None
        t = com_tce.get(did)
        if p and t:
            if not d.get("proposta_no_tce"):
                n = dig(p.get("numero")).lstrip("0")
                repetido = sum(dig(x.get("numero")).lstrip("0") == n for x in P.values()) + sum(dig(x.get("numero")).lstrip("0") == n for x in T) > 2
                mesmo_valor = any(igual(v, t.get("recebido") or 0, 0.5) for v in (p.get("repassado") or 0, p.get("indicado") or 0))
                r.checar("VIN-1", n == dig(t.get("numero")).lstrip("0") and p.get("esfera") == t.get("esfera") and (mesmo_valor or not repetido), did,
                         "portal %s (%s) R$ %s × TCE %s (%s) R$ %s%s" % (p.get("numero"), p.get("esfera"), p.get("indicado"), t.get("numero"), t.get("esfera"),
                                                                       t.get("recebido"), "; número repetido em uma das fontes e valor diferente" if repetido else ""))
            else:
                mesmo_autor = bool(palavras(p.get("autor")) & palavras(t.get("autor")))
                coletiva = re.search(r"bancada|comiss", norm(t.get("autor")))
                if coletiva:
                    mesmo_autor = coletiva.group(0) in norm("%s %s" % (p.get("tipo"), p.get("autor")))
                r.checar("VIN-2", p.get("esfera") == t.get("esfera") and igual(p.get("indicado") or 0, t.get("recebido") or 0, 0.5) and mesmo_autor, did,
                         "portal %s R$ %s de %s × TCE %s R$ %s de %s" % (p.get("numero"), p.get("indicado"), p.get("autor"), t.get("numero"), t.get("recebido"), t.get("autor")))
                outras = [x["id"] for x in P.values() if x is not p and x.get("esfera") == p.get("esfera") and x.get("ano") == p.get("ano")
                          and igual(x.get("indicado") or 0, t.get("recebido") or 0, 0.5) and palavras(x.get("autor")) & palavras(t.get("autor"))]
                r.checar("VIN-3", not outras, did, "também serviriam as emendas do portal de id " + ", ".join(map(str, outras)))
        v = d.get("vinculo_tce")
        if (d.get("fontes") or {}).get("tce") and did.startswith("p"):
            r.checar("VIN-7", bool(v) and (v.get("por") in ("numero", "proposta") or v.get("situacao") == "ambiguo") and
                     (v.get("por") == "proposta") == bool(d.get("proposta_no_tce")), did, "vinculo_tce: %s; proposta: %s" % (v, d.get("proposta_no_tce")))
        if (d.get("fontes") or {}).get("tce"):
            esperado = None if ambiguo(d) else (t or {}).get("id")
            r.checar("VIN-8", d.get("tce_id") == esperado, did, "tce_id %s × emenda do TCE vinculada %s" % (d.get("tce_id"), esperado))
        if ambiguo(d):
            cands = [x for c in v.get("candidatas") or [] for x in T if x.get("descricao") == c.get("descricao")]
            rec = ((d.get("chegada") or {}).get("tce") or {}).get("recebido")
            prob = []
            if d.get("proposta_no_tce"):
                prob.append("tem proposta atribuída")
            if (d.get("rendimento") or {}).get("tce") is not None:
                prob.append("tem rendimento do TCE atribuído")
            if not v.get("motivo") or (d.get("conferencia") or {}).get("vinculo_tce", {}).get("motivo") != v.get("motivo"):
                prob.append("sem o motivo na conferência")
            if len(cands) < 2 or len(cands) != len(v.get("candidatas") or []):
                prob.append("candidatas não encontradas no TCE")
            if any(not igual(x.get("recebido"), rec, 0.5) or x.get("esfera") != d.get("esfera") for x in cands):
                prob.append("candidata com valor ou esfera diferente")
            if d.get("empenhos") and any(x.get("empenhos") for x in cands):
                prob.append("candidatas têm empenhos próprios")
            r.checar("VIN-6", not prob, did, "; ".join(prob))
        if t:
            ch = (d.get("chegada") or {}).get("tce") or {}
            rt, rd = rend(t), (d.get("rendimento") or {}).get("tce") or {}
            prob = []
            if not igual(ch.get("recebido"), t.get("recebido") or 0):
                prob.append("recebido %s × %s" % (ch.get("recebido"), t.get("recebido")))
            if ch.get("parcelas") and not igual(soma(i["valor"] for i in ch["parcelas"]), ch.get("recebido")):
                prob.append("parcelas não somam o recebido")
            if not igual(rd.get("total") or 0, rt["total"] or 0):
                prob.append("rendimento %s × %s" % (rd.get("total"), rt["total"]))
            if rd.get("meses") and not igual(soma(i["valor"] for i in rd["meses"]), rd.get("total")):
                prob.append("meses do rendimento não somam o total")
            r.checar("VIN-4", not prob, did, "; ".join(prob))
        if p:
            ch = (d.get("chegada") or {}).get("portal") or {}
            prob = []
            if not igual(ch.get("repassado") or 0, p.get("repassado") or 0):
                prob.append("repassado %s × %s" % (ch.get("repassado"), p.get("repassado")))
            if not igual((d.get("indicacao") or {}).get("valor") or 0, p.get("indicado") or 0):
                prob.append("indicado %s × %s" % ((d.get("indicacao") or {}).get("valor"), p.get("indicado")))
            if d.get("numero") != p.get("numero") or d.get("esfera") != p.get("esfera"):
                prob.append("número ou esfera diferentes")
            r.checar("VIN-5", not prob, did, "; ".join(prob))

    # --- empenhos
    donos = {}
    for did, d in detalhes.items():
        p = P.get(did[1:]) if did.startswith("p") else None
        t = com_tce.get(did)
        emps = d.get("empenhos") or []
        fonte = {}
        if p:
            for i in p.get("empenhos") or []:
                fonte[(str(i.get("empenho")), int((iso(i.get("data")) or "0")[:4]))] = i
        elif t:
            for i in t.get("empenhos") or []:
                num, _, ano = str(i.get("empenho")).rpartition("-")
                fonte[(num, int(ano))] = i
        chaves = [(e["numero"], e["ano"]) for e in emps]
        r.checar("EMP-1", sorted(chaves) == sorted(fonte), did, "na fonte %d empenhos, no objeto %d" % (len(fonte), len(chaves)))
        for e in emps:
            k = (e["numero"], e["ano"])
            onde = "%s empenho %s/%s" % (did, e["numero"], e["ano"])
            f = fonte.get(k)
            if f is None:
                continue
            if p or t:
                donos.setdefault(k, []).append(did)
            em = e.get("empenhado") or {}
            r.checar("EMP-1", igual(em.get("portal") if p else (em.get("portal") or em.get("tce")), f.get("empenhado") if p else (em.get("portal") or em.get("tce"))),
                     onde, "empenhado %s × fonte %s" % (em.get("portal"), f.get("empenhado")))
            m = M.get("%s-%s" % k)
            r.checar("EMP-3", igual(em.get("tce"), m["empenhado"] if m else None), onde,
                     "objeto %s × TCE %s" % (em.get("tce"), m["empenhado"] if m else "sem registro"))

            # pagamentos: os lançamentos são os coletados e os totais são a soma
            pg, pago = e.get("pagamentos") or [], e.get("pago") or {}
            prob = []
            if p and "movimentos" in f:
                bruto = sorted((x["data"], round(x["valor"], 2)) for x in f["movimentos"])
                obj = sorted((x["data"], round(x["valor"], 2)) for x in pg if x.get("portal"))
                if bruto != obj:
                    prob.append("lançamentos do portal: %d na coleta, %d no objeto" % (len(bruto), len(obj)))
                if not igual(pago.get("portal_empenhos"), soma(x["valor"] for x in f["movimentos"])):
                    prob.append("pago no módulo de empenhos %s × soma %s" % (pago.get("portal_empenhos"), soma(x["valor"] for x in f["movimentos"])))
            if p and not igual(pago.get("portal_emendas"), f.get("pago") or 0):
                prob.append("pago no módulo de emendas %s × fonte %s" % (pago.get("portal_emendas"), f.get("pago")))
            if m:
                if not igual(pago.get("tce"), soma(x["valor"] for x in m["pagamentos"])):
                    prob.append("pago no TCE %s × soma %s" % (pago.get("tce"), soma(x["valor"] for x in m["pagamentos"])))
            elif pago.get("tce") is not None:
                prob.append("pago no TCE preenchido sem registro do empenho no TCE")
            r.checar("EMP-4", not prob, onde, "; ".join(prob))

            prob = []
            if (pago.get("conferencia") or {}).get("situacao") == "confere" and not igual(pago.get("portal_empenhos"), pago.get("tce")):
                prob.append("pago %s × %s" % (pago.get("portal_empenhos"), pago.get("tce")))
            if (em.get("conferencia") or {}).get("situacao") == "confere" and not igual(em.get("portal") or 0, em.get("tce") or 0, 0.5):
                prob.append("empenhado %s × %s" % (em.get("portal"), em.get("tce")))
            r.checar("EMP-5", not prob, onde, "; ".join(prob))

            antes = [x["data"] for x in pg + (e.get("liquidacoes") or []) if e.get("data") and x.get("data") and x["data"] < e["data"]]
            r.checar("EMP-6", not antes, onde, "empenho de %s com lançamento em %s" % (e.get("data"), ", ".join(sorted(set(antes)))))

            c = e.get("credor") or {}
            if p:
                achado = RE_CNPJ.findall(str(f.get("credor") or ""))
                r.checar("EMP-7", (c.get("cnpj") or None) == (achado[-1] if achado else None), onde,
                         "objeto %s × fonte %s" % (c.get("cnpj"), achado[-1] if achado else "sem CNPJ"))

            pr = e.get("prazos")
            ao_credor = sorted(x["data"] for x in pg if x.get("tipo") == "pagamento" and "estornado" not in x)
            if pr and e.get("data") and ao_credor:
                r.checar("EMP-8", pr.get("dias_empenho_ate_1o_pagamento") == dias(e["data"], ao_credor[0])
                         and pr.get("dias_empenho_ate_ultimo_pagamento") == dias(e["data"], ao_credor[-1])
                         and pago.get("ultimo_pagamento") == ao_credor[-1], onde, "prazos %s × pagamentos de %s a %s" % (pr, ao_credor[0], ao_credor[-1]))

            # licitação
            proc = e.get("processo")
            if proc:
                ligado = bool(proc.get("vinculo")) or "credor_consta_entre_vencedores" in proc
                r.checar("LIC-1", not ligado or proc.get("tipo") in TIPOS_COM_LICITACAO, onde, "%s nº %s ligado a licitação" % (proc.get("tipo"), proc.get("numero")))
                if ligado:
                    cnpj = dig(c.get("cnpj"))
                    cands = L.get(proc.get("numero")) or []
                    venc = lambda l: {dig(v.get("cnpj")) for v in l.get("vencedores") or [] if v.get("cnpj")}  # noqa: E731
                    pelo_edital = [l for l in cands if edital(l.get("edital")) == edital(proc.get("numero_modalidade"))]
                    pelo_credor = [l for l in cands if cnpj and cnpj in venc(l)]
                    r.checar("LIC-2", bool(pelo_edital or pelo_credor), onde, "processo %s edital %s: %s" % (
                        proc.get("numero"), proc.get("numero_modalidade"), "editais na coleta: " + ", ".join(str(l.get("edital")) for l in cands) if cands else "processo não está na coleta"))
                    usada = (pelo_edital or pelo_credor or [None])[0]
                    if usada is not None and proc.get("credor_consta_entre_vencedores") is not None:
                        r.checar("LIC-3", proc["credor_consta_entre_vencedores"] == (cnpj in venc(usada)), onde,
                                 "objeto diz %s; CNPJ %s; vencedores %s" % (proc["credor_consta_entre_vencedores"], c.get("cnpj"), sorted(venc(usada))))
                    r.checar("LIC-2", any(x.get("numero") == proc.get("numero") for x in d.get("processos") or []), onde,
                             "processo %s não está na lista de licitações da emenda" % proc.get("numero"))

        usados = {(e.get("processo") or {}).get("numero") for e in emps if (e.get("processo") or {}).get("vinculo")}
        for x in d.get("processos") or []:
            onde = "%s processo %s" % (did, x.get("numero"))
            cands = [l for l in L.get(x.get("numero")) or [] if l.get("edital") == x.get("edital")]
            r.checar("LIC-4", x.get("numero") in usados and bool(cands) and any(igual(l.get("valor_homologado"), x.get("valor_homologado")) for l in cands), onde,
                     "não usada por nenhum empenho" if x.get("numero") not in usados else "não encontrada na coleta com o mesmo edital e valor")

        # totais e empresas
        tot = d.get("totais") or {}
        if p and emps:
            pg = tot.get("pago") or {}
            prob = []
            if not igual(tot.get("empenhado"), p.get("empenhado") or 0):
                prob.append("empenhado %s × portal %s" % (tot.get("empenhado"), p.get("empenhado")))
            s_emp = soma((e["empenhado"].get("portal") or 0) for e in emps)
            r.checar("TOT-3", igual(p.get("empenhado") or 0, s_emp, 0.5), did, "total %s × soma dos empenhos %s" % (p.get("empenhado"), s_emp))
            if not igual(pg.get("portal_emendas"), p.get("pago") or 0):
                prob.append("pago no módulo de emendas %s × portal %s" % (pg.get("portal_emendas"), p.get("pago")))
            s_pago = soma((e["pago"].get("portal_emendas") or 0) for e in emps)
            r.checar("TOT-3", igual(p.get("pago") or 0, s_pago, 0.5), did, "total pago %s × soma dos empenhos %s" % (p.get("pago"), s_pago))
            for c in ("portal_empenhos", "tce"):
                vals = [e["pago"].get(c) for e in emps if e["pago"].get(c) is not None]
                if pg.get(c) is not None and not igual(pg.get(c), soma(vals)):
                    prob.append("pago %s %s × soma %s" % (c, pg.get(c), soma(vals)))
            r.checar("TOT-1", not prob, did, "; ".join(prob))
        if emps:
            por = {}
            for e in emps:
                c = e.get("credor") or {}
                k = c.get("cnpj") or c.get("nome") or c.get("tipo")
                por[k] = por.get(k, 0) + 1
            lista = d.get("empresas") or []
            r.checar("TOT-2", sum(x.get("empenhos") or 0 for x in lista) == len(emps) and
                     all(por.get(x.get("cnpj") or x.get("nome") or x.get("tipo")) == x.get("empenhos") for x in lista), did,
                     "empresas somam %d empenhos; a emenda tem %d" % (sum(x.get("empenhos") or 0 for x in lista), len(emps)))

        # resumo da conferência
        cf = d.get("conferencia") or {}
        if cf:
            sits = {cf[k]["situacao"] for k in ("chegada", "rendimento", "classificacao", "vinculo_tce") if cf.get(k)}
            sits |= {(e["empenhado"].get("conferencia") or {}).get("situacao") for e in emps} | {(e["pago"].get("conferencia") or {}).get("situacao") for e in emps}
            sits -= {None, "igual"}
            r.checar("CON-1", sorted(sits) == sorted(cf.get("situacoes") or []) and cf.get("tudo_confere") == (bool(sits) and sits <= {"confere"}), did,
                     "situações %s × conferências %s; tudo_confere %s" % (cf.get("situacoes"), sorted(sits), cf.get("tudo_confere")))

        # fontes e links
        fo, og = d.get("fontes") or {}, d.get("origem") or {}
        prob = []
        if fo.get("portal") and not str((og.get("portal_emendas") or {}).get("url") or "").endswith("/detalhes/" + did[1:]) and d.get("esfera") != "municipal":
            prob.append("sem o link da emenda no portal")
        if fo.get("portal") and not (og.get("portal_emendas") or {}).get("url"):
            prob.append("fonte portal sem origem")
        if fo.get("tce") and not ((og.get("tce") or {}).get("url") and (og.get("tce") or {}).get("arquivos")):
            prob.append("fonte TCE sem origem ou sem os arquivos")
        if not any(fo.values()):
            prob.append("nenhuma fonte")
        r.checar("FON-1", not prob, did, "; ".join(prob))
        for cam, k, v in percorrer(d):
            if isinstance(v, str) and v.startswith("http"):
                host = urlparse(v).hostname or ""
                r.checar("FON-2", v.startswith("https://") and any(host == s.lstrip(".") or host.endswith(s) for s in DOMINIOS_OFICIAIS), did, "%s/%s: %s" % (cam, k, v[:90]))

    for k, ds in donos.items():
        r.checar("EMP-2", len(ds) == 1, "empenho %s/%s" % k, "em " + ", ".join(ds), arquivos=[arquivo_do_detalhe(x) for x in ds])

    # --- privacidade (detalhes e resumo)
    for did, d in list(detalhes.items()) + [("resumo:" + e["id"], e) for e in resumo.get("emendas") or []]:
        txt = json.dumps(d, ensure_ascii=False)
        r.checar("PRI-1", not RE_CPF.search(txt), did, "%d ocorrência(s) com formato de CPF" % len(RE_CPF.findall(txt)))
        ruins = sorted({k for _, k, _ in percorrer(d) if k.lower() in CAMPOS_PROIBIDOS})
        r.checar("PRI-2", not ruins, did, "campos: " + ", ".join(ruins))
        for e in d.get("empenhos") or [] if isinstance(d.get("empenhos"), list) else []:
            c = e.get("credor") or {}
            if c.get("tipo") == "pessoa física":
                r.checar("PRI-3", set(c) == {"tipo"} and not e.get("historico"), "%s empenho %s/%s" % (did, e["numero"], e["ano"]), "pessoa física com nome, documento ou histórico")
        for x in d.get("processos") or [] if isinstance(d.get("processos"), list) else []:
            for v in x.get("vencedores") or []:
                if v.get("tipo") == "pessoa física":
                    r.checar("PRI-3", not v.get("nome") and not v.get("cnpj"), "%s processo %s" % (did, x.get("numero")), "vencedor pessoa física com nome")
        nomes = [v for _, k, v in percorrer(d) if k == "nome" and isinstance(v, str) and re.search(r"(?<!\d)\d{11}(?!\d)", v)]
        r.checar("PRI-4", not nomes, did, "%d nome(s) com 11 dígitos seguidos" % len(nomes))
    return r


# ---------------------------------------------------------------- amostra para conferir na fonte oficial

def amostrar(portal, movimentos, detalhes, n, semente):
    """Sorteia `n` registros de cada tipo de vínculo, com o que deve ser comparado e onde conferir na fonte oficial."""
    rnd = random.Random(semente)
    ids = {}
    for pe in portal.get("emendas") or []:
        for i in pe.get("empenhos") or []:
            ids[(str(pe["id"]), str(i.get("empenho")), (iso(i.get("data")) or "")[:4])] = i.get("id_empenho")
    grupos = {}

    def por(nome, item):
        grupos.setdefault(nome, []).append(item)
    for did, d in sorted(detalhes.items()):
        fo = d.get("fontes") or {}
        base = {"arquivo": "dados/emendas/%s.json" % re.sub(r"[^A-Za-z0-9-]", "", did), "emenda": d.get("numero"),
                "portal": ((d.get("origem") or {}).get("portal_emendas") or {}).get("url"),
                "tce_arquivos": ((d.get("origem") or {}).get("tce") or {}).get("arquivos")}
        if fo.get("portal") and fo.get("tce"):
            por("emenda casada pela proposta" if d.get("proposta_no_tce") else "emenda casada pelo número",
                dict(base, conferir="autor, valor recebido e mês de chegada nas duas fontes", proposta_no_tce=d.get("proposta_no_tce"),
                     recebido_tce=((d.get("chegada") or {}).get("tce") or {}).get("recebido")))
        elif fo.get("tce"):
            por("emenda só no TCE", dict(base, conferir="a emenda não existe mesmo no portal (procurar pelo número e pelo autor)"))
        for e in d.get("empenhos") or []:
            ide = ids.get((did[1:], e["numero"], str(e["ano"])))
            anos = sorted({x["data"][:4] for x in e.get("pagamentos") or []} | {str(e["ano"])})
            item = dict(base, empenho="%s/%s" % (e["numero"], e["ano"]), pago=e.get("pago"),
                        portal_pagamentos=["%s/api/execucao/empenhos/pagamentos?ano=%s&id_empenho=%s&tipo=EM&dt_inicio_mes=&dt_final_mes=&id_entidade=2" % (PORTAL, a, ide) for a in anos] if ide else None)
            tipos = {x.get("tipo") for x in e.get("pagamentos") or []}
            proc = e.get("processo") or {}
            if proc.get("vinculo"):
                por("empenho ligado a licitação (%s)" % proc["vinculo"], dict(item, processo=proc, conferir="processo, edital e vencedores na página de licitações do portal"))
            if "estorno" in tipos:
                por("empenho com estorno", dict(item, conferir="lançamentos e total pago no portal e nas linhas do TCE"))
            if "retenção" in tipos:
                por("empenho com retenção", dict(item, conferir="lançamentos no dia da liquidação e total pago"))
            if e.get("restos_a_pagar"):
                por("empenho com restos a pagar", dict(item, restos_a_pagar=e["restos_a_pagar"], conferir="inscrição, cancelamento e pagamento no arquivo de restos a pagar do TCE"))
            if (e.get("pago") or {}).get("conferencia", {}) and e["pago"]["conferencia"].get("situacao") == "confere":
                por("empenho com pagamento conferido", dict(item, conferir="datas e valores dos pagamentos nas duas fontes"))
    return {g: {"total": len(itens), "sorteados": rnd.sample(itens, min(n, len(itens)))} for g, itens in sorted(grupos.items())}


# ---------------------------------------------------------------- linha de comando

def carregar(nome, padrao):
    try:
        with open(os.path.join(DADOS, nome), encoding="utf-8") as fh:
            return json.load(fh)
    except FileNotFoundError:
        return padrao


def carregar_tudo():
    lic = []
    for f in sorted(glob.glob(os.path.join(DADOS, "licitacoes-prefeitura-2*.json"))):
        with open(f, encoding="utf-8") as fh:
            lic += json.load(fh).get("licitacoes") or []
    detalhes = {}
    for f in sorted(glob.glob(os.path.join(DADOS, "emendas", "*.json"))):
        with open(f, encoding="utf-8") as fh:
            o = json.load(fh)
        detalhes[o["id"]] = o
    return (carregar("emendas-portal.json", {}), carregar("emendas.json", {}), carregar("emendas-tce-empenhos.json", {}), lic,
            carregar("emendas-resumo.json", {}), detalhes)


def relatorio(r, limite=None, com_ok=False):
    """Relatório curto, feito para ser lido por um modelo: agrupa por regra, escreve o texto da regra uma vez e,
    abaixo, cada arquivo com o texto das falhas dele. Regra e arquivo sem falha só aparecem com `com_ok`."""
    PASTA = "dados/emendas/"

    def curto(a):
        return a[len(PASTA):] if a.startswith(PASTA) else a
    avisos = sum(len(f) for k, f in r.falhas.items() if REGRAS[k][0] == AVISO)
    linhas = ["Auditoria: %d conferências em %d arquivos; %d erros em %d arquivos; %d avisos em %d arquivos" % (
        sum(r.conferidos.values()), len(r.arquivos), r.erros(), len(r.arquivos_com_falha("erros")), avisos, len(r.arquivos_com_falha("avisos"))),
        "Lidos: %s, %s, %s, %s, dados/licitacoes-prefeitura-*.json, %s*.json (%d)" % (
            ARQ_PORTAL, ARQ_TCE, ARQ_MOV, ARQ_RESUMO, PASTA, sum(a.startswith(PASTA) for a in r.arquivos)),
        "Arquivo sem pasta = %s" % PASTA]
    for nivel, titulo in ((ERRO, "ERROS"), (AVISO, "AVISOS")):
        regras = [k for k in REGRAS if REGRAS[k][0] == nivel and r.falhas[k]]
        linhas += ["", "%s: %s" % (titulo, "nenhum" if not regras else sum(len(r.falhas[k]) for k in regras))]
        for k in regras:
            por = {}   # arquivo -> textos das falhas
            for x in r.falhas[k]:
                arqs = x["arquivos"] or ["(sem arquivo)"]
                for a in arqs:
                    # o começo de "onde" repete o nome do arquivo: fica só o que identifica o registro dentro dele
                    resto = x["onde"].split(" ", 1)[1] if x["onde"].split(" ")[0] in r.detalhes and " " in x["onde"] else ""
                    onde = resto if x["onde"].split(" ")[0] in r.detalhes else x["onde"]
                    por.setdefault(a, []).append(("%s: " % onde if onde else "") + x["detalhe"])
            linhas.append("%s · %d falhas em %d arquivos · %s" % (k, len(r.falhas[k]), len(por), REGRAS[k][1]))
            arqs = sorted(por)
            for a in arqs[:limite]:
                linhas.append("  %s: %s" % (curto(a), " | ".join(por[a])))
            if limite is not None and len(arqs) > limite:
                linhas.append("  … e mais %d arquivos" % (len(arqs) - limite))
    boas = [k for k in REGRAS if not r.falhas[k]]
    bons = sorted(a for a, x in r.arquivos.items() if not x["erros"] and not x["avisos"])
    linhas += ["", "Regras sem falha: %d de %d%s" % (len(boas), len(REGRAS), "" if com_ok else "  (--ok lista)"),
               "Arquivos sem falha: %d de %d%s" % (len(bons), len(r.arquivos), "" if com_ok else "  (--ok lista)")]
    if com_ok:
        linhas += ["", "REGRAS SEM FALHA"] + ["%s · %d conferidos · %s" % (k, r.conferidos[k], REGRAS[k][1]) for k in boas]
        linhas += ["", "ARQUIVOS SEM FALHA (conferências)"] + ["  %s (%d)" % (curto(a), r.arquivos[a]["conferencias"]) for a in bons]
    return "\n".join(linhas)


def main(argv=None):
    ap = argparse.ArgumentParser(description="Auditoria dos dados de emendas")
    ap.add_argument("--exemplos", type=int, default=None, help="máximo de arquivos listados por regra (padrão: todos)")
    ap.add_argument("--json", action="store_true", help="resultado completo em JSON")
    ap.add_argument("--amostra", type=int, default=0, help="sorteia N registros de cada tipo de vínculo, em JSON")
    ap.add_argument("--semente", type=int, default=None, help="semente do sorteio (para repetir a mesma amostra)")
    ap.add_argument("--ok", action="store_true", help="lista também as regras e os arquivos sem falha (o padrão mostra só erro e aviso)")
    ap.add_argument("--dados", default=None, help="pasta de dados a auditar (padrão: dados/); use uma cópia para experimentar")
    a = ap.parse_args(argv)
    if a.dados:
        global DADOS
        DADOS = os.path.abspath(a.dados)
    portal, tce, mov, lic, resumo, detalhes = carregar_tudo()
    if a.amostra:
        print(json.dumps(amostrar(portal, mov, detalhes, a.amostra, a.semente), ensure_ascii=False, indent=1))
        return 0
    r = auditar(portal, tce, mov, lic, resumo, detalhes)
    print(json.dumps(r.como_dict(), ensure_ascii=False, indent=1) if a.json else relatorio(r, a.exemplos, a.ok))
    return 1 if r.erros() else 0


if __name__ == "__main__":
    sys.exit(main())

"""Situação de Cruzeiro no CAUC (Tesouro Nacional), atualizada em todo dia útil.

O CAUC reúne a regularidade do município (CNPJ principal) exigida para receber
transferências voluntárias da União: certidões (tributos federais e INSS, FGTS),
precatórios, prestação de contas, envio de relatórios e mínimos de saúde,
educação e FUNDEB. Cada item traz a data de validade (em dia) ou "!" (pendente).
Grava dados/cauc.json com a situação do dia e um histórico curto de mudanças.
"""
import csv
import io
import json
import os
import re
import urllib.request
from datetime import datetime, timedelta, timezone

URL = ("https://www.tesourotransparente.gov.br/ckan/dataset/72b5f371-0c35-4613-8076-c99c821a6410/resource/"
       "07af297a-5e59-494a-a88a-55ddfd2f4b01/download/relatorio-situacao-de-varios-entes---municipios---uf-todas---abrangencia-1.csv")
IBGE = "3513405"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRT = timezone(timedelta(hours=-3))

# Itens do extrato, na ordem das colunas H a AI (metadados do Tesouro Transparente).
ITENS = [
    ("1.1", "Tributos federais, INSS e dívida ativa da União", "certidao"),
    ("1.2", "Pagamento de precatórios", "certidao"),
    ("1.3", "FGTS", "certidao"),
    ("1.4", "Empréstimos e financiamentos com a União", "certidao"),
    ("1.5", "Regularidade com o governo federal (Cadin)", "certidao"),
    ("2.1.1", "Prestação de contas de convênios (SIAFI)", "contas"),
    ("2.1.2", "Prestação de contas de convênios (Transferegov)", "contas"),
    ("3.1.1", "Publicação do Relatório de Gestão Fiscal", "relatorios"),
    ("3.1.2", "Envio do Relatório de Gestão Fiscal ao Tesouro", "relatorios"),
    ("3.2.1", "Publicação do Relatório da Execução Orçamentária", "relatorios"),
    ("3.2.2", "Envio do Relatório da Execução Orçamentária ao Tesouro", "relatorios"),
    ("3.2.3", "Envio dos dados da educação (Siope)", "relatorios"),
    ("3.2.4", "Envio dos dados da saúde (Siops)", "relatorios"),
    ("3.3", "Envio das contas anuais", "relatorios"),
    ("3.4.1", "Matriz de saldos contábeis mensal", "relatorios"),
    ("3.4.2", "Matriz de saldos contábeis de encerramento", "relatorios"),
    ("3.5", "Cadastro da Dívida Pública", "relatorios"),
    ("3.6", "Transparência das contas na internet", "relatorios"),
    ("3.7", "Sistema único de contabilidade (Siafic)", "relatorios"),
    ("4.1", "Cobrança de todos os tributos municipais", "outros"),
    ("4.2", "Regularidade previdenciária", "certidao"),
    ("5.1", "Mínimo de 25% em educação", "limites"),
    ("5.2", "Mínimo de 15% em saúde", "limites"),
    ("5.3", "Limite de despesas com PPP", "limites"),
    ("5.4", "Limite de operações de crédito", "limites"),
    ("5.5", "Mínimo de 70% do FUNDEB para os profissionais da educação", "limites"),
    ("5.6", "Complementação da União ao FUNDEB em obras e equipamentos", "limites"),
    ("5.7", "50% do VAAT do FUNDEB na educação infantil", "limites"),
]
DATA = re.compile(r"(\d{2})/(\d{2})/(\d{4}|\d{2})\b")


def _ler():
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (Observatorio Cidadao de Cruzeiro)"})
    with urllib.request.urlopen(req, timeout=180) as r:
        bruto = r.read()
    for enc in ("utf-8-sig", "latin-1"):
        try:
            return bruto.decode(enc)
        except UnicodeDecodeError:
            continue
    return bruto.decode("latin-1", errors="replace")


def main():
    texto = _ler()
    sep = ";" if texto.count(";") > texto.count(",") else ","
    linhas = list(csv.reader(io.StringIO(texto), delimiter=sep))
    data_pesquisa = ""
    for ln in linhas[:6]:
        m = DATA.search(" ".join(ln))
        if m:
            data_pesquisa = f"{m.group(3) if len(m.group(3)) == 4 else '20' + m.group(3)}-{m.group(2)}-{m.group(1)}"
            break
    alvo = next((ln for ln in linhas if any(c.strip() == IBGE or c.strip() == IBGE[:6] for c in ln[:5])), None)
    if not alvo:
        raise SystemExit("CAUC: Cruzeiro (IBGE 3513405) não encontrado no arquivo")
    valores = alvo[7:7 + len(ITENS)]
    itens = []
    for (cod, nome, grupo), v in zip(ITENS, valores):
        v = (v or "").strip()
        m = DATA.search(v)
        if m:
            ano = m.group(3) if len(m.group(3)) == 4 else "20" + m.group(3)
            sit, validade = "ok", f"{ano}-{m.group(2)}-{m.group(1)}"
        elif "desabilit" in v.lower() or not v:
            sit, validade = "desabilitado", None
        else:
            sit, validade = "pendente", None
        itens.append({"codigo": cod, "nome": nome, "grupo": grupo, "situacao": sit, "validade": validade, "valor": v})
    destino = os.path.join(RAIZ, "dados", "cauc.json")
    try:
        antigo = json.load(open(destino, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        antigo = {}
    hist = antigo.get("mudancas", [])
    antes = {i["codigo"]: i["situacao"] for i in antigo.get("itens", [])}
    hoje = datetime.now(BRT).strftime("%Y-%m-%d")
    for i in itens:
        if antes and antes.get(i["codigo"]) and antes[i["codigo"]] != i["situacao"]:
            hist.insert(0, {"data": data_pesquisa or hoje, "codigo": i["codigo"], "nome": i["nome"],
                            "de": antes[i["codigo"]], "para": i["situacao"]})
    json.dump({"fonte": "Tesouro Nacional, CAUC (Serviço Auxiliar de Informações para Transferências Voluntárias)",
               "consulta": "https://cauc.tesouro.gov.br", "data_pesquisa": data_pesquisa, "coletado_em": hoje,
               "itens": itens, "mudancas": hist[:60]},
              open(destino, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    pend = [i["codigo"] for i in itens if i["situacao"] == "pendente"]
    print("CAUC", data_pesquisa, "pendências:", pend or "nenhuma")


if __name__ == "__main__":
    main()

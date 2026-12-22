#!/usr/bin/env python3
"""Comissionados da Prefeitura, mês a mês: quantos são, quanto custam e quanto pesam na folha.

Fonte: consulta "Remunerações" do Portal da Transparência (GeoSiap), onde a própria Prefeitura
publica a folha do mês e o holerite de cada vínculo. O holerite traz o campo "Vínculo"
(COMISSIONADO, ESTATUTARIO, AGENTE POLITICO, TEMPORARIO...) e as rubricas pagas.

São duas etapas separadas, para a extração poder ser conferida e refeita sem voltar ao portal:

1. baixar: guarda as respostas do portal como vieram, em bruto/remuneracoes/prefeitura/AAAA-MM/
   (a folha do mês, um arquivo por holerite e a lista de servidores ativos). Retoma de onde
   parou: o que já está na pasta não é baixado de novo.
2. extrair: lê só essa pasta, confere se está completa e grava as somas em dados/comissionados.json.

O histórico também pode vir pronto da base de holerites do projeto sp-cruzeiro: a consulta
coletor/comissionados_sp_cruzeiro.sql gera um CSV só com somas, e "importar" o grava aqui.

Sem subcomando (é assim que o robô diário chama), faz as duas etapas para os meses que o portal
já publicou e ainda não estão no arquivo. A folha de um mês não muda depois de publicada, então
cada mês é coletado uma vez.

O que é contado em cada mês (a folha do 13º salário, competência 13 no portal, fica de fora):
- comissionados: vínculos com "COMISS" no campo Vínculo do holerite, inclusive o servidor
  concursado nomeado para função em comissão;
- agentes_politicos: vínculos com "POLITIC" no campo Vínculo (prefeito, secretários, chefe de
  gabinete). Também são de livre nomeação ou mandato, mas a Prefeitura os classifica à parte;
  por isso aparecem separados, com o gasto próprio (gasto_agentes_politicos);
- gasto: soma do total de proventos (bruto) dos holerites dos comissionados;
- folha: soma do total de proventos de todos os holerites da Prefeitura no mês
  (inclui aposentados, pensionistas, estagiários e cedidos pagos por ela);
- horas_extras: proventos de hora extra e jornada adicional (carga e aulas suplementares, plantões);
- servidores: total de servidores ativos na API nova do portal (rh/servidores/servidores_ativos).

Ritmo: uma requisição por vez, sem pausa entre elas; só espera (5, 10, 15 s) antes de repetir uma
requisição que falhou, como o resto do coletor. Para na hora em 401/403 ou se uma página deixar
de parecer holerite.

Privacidade: a pasta bruto/ tem nomes, CPFs mascarados e valores de cada pessoa. Ela está no
.gitignore e NUNCA deve ser publicada. Em dados/ só entram somas.

Uso:
  python3 coletor/comissionados.py                      # meses novos: baixa e extrai
  python3 coletor/comissionados.py baixar --mes 2026-11 [--limite N]
  python3 coletor/comissionados.py extrair [--mes 2026-11]
  python3 coletor/comissionados.py importar comissionados.csv   # agregado vindo da base do sp-cruzeiro
Só usa a biblioteca padrão do Python.
"""
import argparse
import csv
import gzip
import hashlib
import html
import http.cookiejar
import json
import os
import re
import sys
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict

API = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api"
BASE = "https://pmcruzeiro.geosiap.net.br/pmcruzeiro/websis/portal_transparencia/financeiro"
PAGINA_CONSULTA = f"{BASE}/contas_publicas/index.php?consulta=../lei_acesso/lai_remuneracoes"
URL_COMPETENCIAS = f"{BASE}/lei_acesso/lai_remuneracoes_ajax_combo_competencia.php"
URL_LISTAGEM = f"{BASE}/lei_acesso/lai_remuneracoes_ajax_grid.php"
URL_HOLERITE = f"{BASE}/lei_acesso/lai_folha_hollerith.php"
ID_ENTIDADE = 2  # Prefeitura
# Parâmetros que a própria página do portal envia para a Prefeitura.
PARAMS_LISTAGEM = {
    "exibeSalarioZerado": " inner ", "agrupa_cargo": "0", "detalhes_holerith": "1", "numero_conta": "1125",
    "exibe_chapa": "1", "tabela_organograma": "GRH_Organograma", "ds_schema": "1|entidade001", "exibeSalarioBase": "1",
}
CABECALHOS = {
    "User-Agent": "ObservatorioCidadaoCruzeiro/1.0 (+https://observatoriocruzeiro.github.io)",
    "Accept-Language": "pt-BR,pt;q=0.9",
    "Referer": PAGINA_CONSULTA,
}
XHR = {"X-Requested-With": "XMLHttpRequest", "Accept": "application/json, text/javascript, */*; q=0.01"}

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "dados", "comissionados.json")
BRUTO = os.path.join(RAIZ, "bruto", "remuneracoes", "prefeitura")
FONTE = ("Portal da Transparência da Prefeitura de Cruzeiro: folha e holerites de cada mês "
         "(consulta Remunerações) e lista de servidores ativos")
DESDE = "2021-01"

_TAG = re.compile(r"<[^>]+>")
_HASH = re.compile(r"hash=([^'\"]+)'")
_COMPETENCIA = re.compile(r"value=['\"]?(\d{2})/(\d{4})")
_DEMONSTRATIVO = re.compile(r"Demonstrativo\s+(\d{2})/(\d{4})")
_PERFIL = re.compile(r'class="profile-info-name">(.*?)</div>\s*<div class="profile-info-value">(.*?)</div>', re.S)
_CORPO = re.compile(r"<tbody id='body'>(.*?)</tbody>", re.S)
_LINHA = re.compile(r"<tr[^>]*>(.*?)</tr>", re.S)
_CELULA = re.compile(r"<td[^>]*>(.*?)</td>", re.S)

# O código das rubricas muda de uma entidade para outra; o total é reconhecido pela descrição.
TOTAL_PROVENTOS = {"total proventos", "total de proventos", "total vencimentos", "total de vencimentos"}
# Hora extra e jornada adicional. A primeira expressão tira o que tem "hora" ou "carga" no nome mas é outra
# coisa (decisão judicial, diferenças de meses anteriores, 13º, férias...).
NAO_E_HORA_EXTRA = re.compile(
    r"judicial|diferen|^dif|atrasad|m[eê]s anterior|indeniza|13º|d[eé]cimo terceiro|f[eé]rias|abono pecuni|"
    r"aposentad|pensionista|^proventos$|sal[aá]rio base|^subs[ií]dio|q[uü]inq[uü][eê]nio|sexta parte", re.I)
HORA_EXTRA = re.compile(r"hora|carga|aula|plant[aã]o|intrajornada", re.I)


class ColetaInterrompida(Exception):
    pass


def _limpar(texto):
    return html.unescape(_TAG.sub("", str(texto or ""))).replace("\xa0", " ").strip()


def _normalizar(texto):
    sem_acento = unicodedata.normalize("NFKD", texto).encode("ascii", "ignore").decode()
    return " ".join(sem_acento.lower().split())


def _centavos(texto):
    """Valores do holerite vêm como '1 925,71'. Devolve em centavos, para somar sem erro de arredondamento."""
    texto = texto.replace(" ", "").replace(".", "")
    if not texto:
        return None
    reais, _, cent = texto.partition(",")
    sinal = -1 if reais.startswith("-") else 1
    return sinal * (abs(int(reais or 0)) * 100 + int((cent + "00")[:2]))


# ---------------------------------------------------------------- etapa 1: baixar (portal -> bruto/)

class Portal:
    """Consulta de remunerações do portal, uma requisição por vez, com a sessão que a página abre."""

    def __init__(self):
        self._abridor = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
        self._sessao_aberta = False

    def _pedir(self, url, dados=None, cabecalhos=None, tentativas=4):
        if not self._sessao_aberta and url != PAGINA_CONSULTA:
            self._pedir(PAGINA_CONSULTA)
            self._sessao_aberta = True
        corpo = urllib.parse.urlencode(dados).encode() if dados else None
        req = urllib.request.Request(url, data=corpo, headers={**CABECALHOS, **(cabecalhos or {})})
        for i in range(tentativas):
            try:
                with self._abridor.open(req, timeout=120) as r:
                    return r.read()
            except urllib.error.HTTPError as e:
                if e.code in (401, 403):
                    raise ColetaInterrompida(f"o portal recusou o acesso ({e.code})") from e
                erro = e
            except Exception as e:  # noqa: BLE001  (timeout, conexão)
                erro = e
            if i == tentativas - 1:
                raise ColetaInterrompida(f"falha em {url.split('?')[0]}: {erro}")
            time.sleep(5 * (i + 1))

    def competencias(self):
        """Meses que o seletor do portal oferece, como 'AAAA-MM' (sem a folha do 13º)."""
        pagina = self._pedir(f"{URL_COMPETENCIAS}?entidade_id={ID_ENTIDADE}", cabecalhos=XHR).decode("iso-8859-1")
        return sorted({f"{ano}-{mes}" for mes, ano in _COMPETENCIA.findall(pagina) if int(mes) <= 12})

    def listagem(self, mes):
        ano, m = mes.split("-")
        return self._pedir(URL_LISTAGEM, dados={**PARAMS_LISTAGEM, "cp_ano": ano, "cp_mes": m},
                           cabecalhos={**XHR, "Origin": "https://pmcruzeiro.geosiap.net.br"})

    def holerite(self, holerite_hash):
        # O hash já vem codificado para URL na listagem; não pode ser codificado de novo.
        return self._pedir(f"{URL_HOLERITE}?hash={holerite_hash}")


def pasta_do_mes(mes):
    return os.path.join(BRUTO, mes)


def arquivo_do_holerite(mes, holerite_hash):
    return os.path.join(pasta_do_mes(mes), "holerites", hashlib.sha1(holerite_hash.encode()).hexdigest() + ".html.gz")


def _gravar_gz(caminho, conteudo):
    os.makedirs(os.path.dirname(caminho), exist_ok=True)
    with gzip.open(caminho + ".tmp", "wb") as fh:
        fh.write(conteudo)
    os.replace(caminho + ".tmp", caminho)  # nunca deixa arquivo pela metade


def _ler_gz(caminho):
    with gzip.open(caminho, "rb") as fh:
        return fh.read()


def linhas_da_folha(bruto):
    """Folha do mês: lista de (cargo, função, hash do holerite), na ordem do portal."""
    try:
        linhas = json.loads(bruto)["data"]
    except Exception as e:  # noqa: BLE001
        raise ColetaInterrompida("a folha não veio no formato esperado") from e
    saida = []
    for campos in linhas:
        achado = _HASH.search(campos[11] or "")
        saida.append((_limpar(campos[3]), _limpar(campos[4]), achado.group(1) if achado else None))
    return saida


def mes_do_holerite(pagina):
    achado = _DEMONSTRATIVO.search(pagina)
    return f"{achado.group(2)}-{achado.group(1)}" if achado else None


def baixar_mes(portal, mes, limite=None):
    """Guarda em bruto/ a folha do mês, os holerites que faltam e a lista de servidores ativos."""
    pasta = pasta_do_mes(mes)
    caminho_folha = os.path.join(pasta, "listagem.json.gz")
    if not os.path.exists(caminho_folha):
        bruto = portal.listagem(mes)
        linhas_da_folha(bruto)  # só grava se vier no formato esperado
        _gravar_gz(caminho_folha, bruto)
    folha = linhas_da_folha(_ler_gz(caminho_folha))
    faltam = [h for _, _, h in folha if h and not os.path.exists(arquivo_do_holerite(mes, h))]
    if limite is not None:
        faltam = faltam[:limite]
    print(f"{mes}: {len(folha)} vínculos na folha, {len(faltam)} holerites para baixar", flush=True)
    for n, holerite_hash in enumerate(faltam, 1):
        bruto = portal.holerite(holerite_hash)
        if mes_do_holerite(bruto.decode("iso-8859-1")) != mes:  # página de erro ou de outro mês: tenta mais uma vez
            time.sleep(5)
            bruto = portal.holerite(holerite_hash)
            if mes_do_holerite(bruto.decode("iso-8859-1")) != mes:
                raise ColetaInterrompida(f"uma página de {mes} não parece holerite; o portal pode estar bloqueando")
        _gravar_gz(arquivo_do_holerite(mes, holerite_hash), bruto)
        if n % 250 == 0:
            print(f"  {n}/{len(faltam)}", flush=True)
    caminho_ativos = os.path.join(pasta, "servidores_ativos.json.gz")
    if not os.path.exists(caminho_ativos):
        ano, m = mes.split("-")
        q = urllib.parse.urlencode({"competencia": f"{m}/{ano}", "id_entidade": ID_ENTIDADE})
        req = urllib.request.Request(f"{API}/rh/servidores/servidores_ativos?{q}",
                                     headers={"Accept": "application/json", "User-Agent": CABECALHOS["User-Agent"]})
        try:
            with urllib.request.urlopen(req, timeout=180) as r:
                _gravar_gz(caminho_ativos, r.read())
        except Exception as e:  # noqa: BLE001
            print(f"  aviso: sem a lista de servidores ativos de {mes}: {e}", file=sys.stderr)


# ---------------------------------------------------------------- etapa 2: extrair (bruto/ -> dados/)

def ler_holerite(pagina):
    """Do HTML do holerite: mês, vínculo, total de proventos e horas extras (valores em centavos)."""
    corpo = _CORPO.search(pagina)
    mes = mes_do_holerite(pagina)
    if not mes or not corpo:
        raise ValueError("página não tem o formato de holerite")
    perfil = {_limpar(nome).rstrip("* ").strip(): _limpar(valor) for nome, valor in _PERFIL.findall(pagina)}
    total, soma, horas_extras, rubricas = None, 0, 0, 0
    for linha in _LINHA.findall(corpo.group(1)):
        if "colspan" in linha:  # linha de soma "Total", que algumas folhas põem dentro da tabela
            continue
        celulas = [_limpar(c) for c in _CELULA.findall(linha)]
        if len(celulas) != 6:
            raise ValueError(f"rubrica com {len(celulas)} colunas")
        _codigo, descricao, _referencia, vencimento, _desconto, calculo = celulas
        rubricas += 1
        if _normalizar(descricao) in TOTAL_PROVENTOS:
            total = _centavos(calculo)
        valor = _centavos(vencimento)
        if valor is not None:
            soma += valor
            if HORA_EXTRA.search(descricao) and not NAO_E_HORA_EXTRA.search(descricao):
                horas_extras += valor
    if rubricas == 0:  # mês sem pagamento: o portal mostra o holerite vazio
        total = 0
    return {"mes": mes, "vinculo": perfil.get("Vínculo") or "", "total": total, "soma_proventos": soma,
            "horas_extras": horas_extras}


def extrair_mes(mes):
    """Soma o mês a partir de bruto/. Levanta ColetaInterrompida se a pasta estiver incompleta."""
    pasta = pasta_do_mes(mes)
    caminho_folha = os.path.join(pasta, "listagem.json.gz")
    if not os.path.exists(caminho_folha):
        raise ColetaInterrompida(f"{mes}: falta baixar a folha (rode: comissionados.py baixar --mes {mes})")
    folha = linhas_da_folha(_ler_gz(caminho_folha))
    com_holerite = [(c, f, h) for c, f, h in folha if h]
    faltam = sum(1 for _, _, h in com_holerite if not os.path.exists(arquivo_do_holerite(mes, h)))
    if faltam or not com_holerite:
        raise ColetaInterrompida(f"{mes}: faltam {faltam} de {len(com_holerite)} holerites em bruto/")
    funcoes, funcoes_politicos = defaultdict(int), defaultdict(int)
    r = {"comissionados": 0, "gasto": 0, "horas_extras": 0, "folha": 0, "horas_extras_folha": 0,
         "agentes_politicos": 0, "gasto_agentes_politicos": 0}
    sem_total = total_diferente = 0
    for _cargo, funcao, holerite_hash in com_holerite:
        # O portal manda em ISO-8859-1; arquivos trazidos de outra coleta podem estar em UTF-8.
        bruto = _ler_gz(arquivo_do_holerite(mes, holerite_hash))
        try:
            pagina = bruto.decode("utf-8")
        except UnicodeDecodeError:
            pagina = bruto.decode("iso-8859-1")
        try:
            h = ler_holerite(pagina)
        except ValueError as e:
            raise ColetaInterrompida(f"{mes}: holerite ilegível em bruto/ ({e})") from e
        if h["mes"] != mes:
            raise ColetaInterrompida(f"{mes}: há um holerite de {h['mes']} na pasta")
        comissionado = "COMISS" in h["vinculo"].upper()
        politico = "POLITIC" in h["vinculo"].upper()
        if comissionado:
            r["comissionados"] += 1
            funcoes[funcao] += 1
        elif politico:
            r["agentes_politicos"] += 1
            funcoes_politicos[funcao] += 1
        if h["total"] is None:  # holerite sem a linha de total: conta a pessoa, mas o valor fica fora da soma
            sem_total += 1
            continue
        if h["total"] != h["soma_proventos"]:
            total_diferente += 1
        r["folha"] += h["total"]
        r["horas_extras_folha"] += h["horas_extras"]
        if comissionado:
            r["gasto"] += h["total"]
            r["horas_extras"] += h["horas_extras"]
        elif politico:
            r["gasto_agentes_politicos"] += h["total"]
    saida = {"m": mes, "comissionados": r["comissionados"], "vinculos_folha": len(folha)}
    for k in ("gasto", "horas_extras", "folha", "horas_extras_folha"):
        saida[k] = r[k] / 100
    saida["agentes_politicos"] = r["agentes_politicos"]
    saida["gasto_agentes_politicos"] = r["gasto_agentes_politicos"] / 100
    caminho_ativos = os.path.join(pasta, "servidores_ativos.json.gz")
    if os.path.exists(caminho_ativos):
        saida["servidores"] = len(json.loads(_ler_gz(caminho_ativos)).get("servidores_ativos") or []) or None
    if sem_total or total_diferente:
        print(f"  aviso {mes}: {sem_total} holerites sem linha de total (valor fora da soma); "
              f"{total_diferente} em que o total não é a soma dos proventos", file=sys.stderr)
    return saida, {"atual": _ordenar(funcoes), "atual_agentes_politicos": _ordenar(funcoes_politicos)}


def _ordenar(funcoes):
    return dict(sorted(funcoes.items(), key=lambda i: (-i[1], i[0])))


def percentuais(mes):
    """Acrescenta os percentuais a um mês já somado."""
    if mes.get("servidores") and mes.get("comissionados") is not None:
        mes["pct_servidores"] = round(100 * mes["comissionados"] / mes["servidores"], 2)
    if mes.get("folha") and mes.get("gasto") is not None:
        mes["pct_folha"] = round(100 * mes["gasto"] / mes["folha"], 2)
    return mes


def ler_saida():
    try:
        with open(SAIDA, encoding="utf-8") as fh:
            return json.load(fh)
    except Exception:  # noqa: BLE001
        return {}


def gravar(dados, meses, atual):
    ultimo = max(meses)
    # A tabela "lei" (cargo, cargo_portal, vagas) é escrita à mão; o robô só atualiza a coluna "portal".
    saida = {"fonte": FONTE, "atualizado": ultimo, "meses": [percentuais(meses[k]) for k in sorted(meses)],
             "atual": dados.get("atual", {}), "atual_agentes_politicos": dados.get("atual_agentes_politicos", {}),
             "lei": dados.get("lei", [])}
    # O que mais houver no arquivo e for escrito à mão (funções gratificadas, fonte do quadro de vagas) fica como está.
    for chave, valor in dados.items():
        saida.setdefault(chave, valor)
    if ultimo in atual:
        saida.update(atual[ultimo])
        for linha in saida["lei"]:
            if linha.get("cargo_portal"):
                linha["portal"] = saida["atual"].get(linha["cargo_portal"], 0)
    with open(SAIDA, "w", encoding="utf-8") as fh:
        json.dump(saida, fh, ensure_ascii=False, indent=0)


def extrair(lista_de_meses):
    dados = ler_saida()
    meses = {m["m"]: m for m in dados.get("meses", [])}
    atual = {}
    for mes in sorted(lista_de_meses):
        novo, atual[mes] = extrair_mes(mes)
        if novo.get("servidores") is None:  # sem a lista de ativos na pasta: mantém o que já estava publicado
            novo["servidores"] = meses.get(mes, {}).get("servidores")
        meses[mes] = percentuais(novo)
        gravar(dados, meses, atual)  # grava a cada mês fechado
        print(f"Comissionados ({mes}): {novo['comissionados']} de {novo['servidores']} servidores ativos; "
              f"R$ {novo['gasto']:,.2f} de R$ {novo['folha']:,.2f} da folha ({novo.get('pct_folha')}%)")


def importar(caminho_csv):
    """Regrava o arquivo a partir do agregado gerado por coletor/comissionados_sp_cruzeiro.sql
    na base de holerites do projeto sp-cruzeiro. O CSV só tem somas."""
    dados = ler_saida()
    antigos = {m["m"]: m for m in dados.get("meses", [])}
    meses = {}
    funcoes = {"comissionado": defaultdict(dict), "agente_politico": defaultdict(dict)}
    with open(caminho_csv, encoding="utf-8", newline="") as fh:
        for linha in csv.DictReader(fh):
            mes = linha["m"]
            if linha["grupo"] != "mes":
                funcoes[linha["grupo"]][mes][linha["funcao"]] = int(linha["n"])
                continue
            meses[mes] = {"m": mes, "comissionados": int(linha["n"]), "vinculos_folha": int(linha["vinculos_folha"])}
            for k in ("gasto", "horas_extras", "folha", "horas_extras_folha"):
                meses[mes][k] = float(linha[k])
            meses[mes]["agentes_politicos"] = int(linha["agentes_politicos"])
            meses[mes]["gasto_agentes_politicos"] = float(linha["gasto_agentes_politicos"])
            meses[mes]["servidores"] = antigos.get(mes, {}).get("servidores")
    if not meses:
        raise ColetaInterrompida(f"{caminho_csv} não tem nenhum mês")
    sem_ativos = [m for m in meses if not meses[m]["servidores"]]
    if sem_ativos:
        print(f"  aviso: sem total de servidores ativos em {', '.join(sem_ativos)}", file=sys.stderr)
    ultimo = max(meses)
    atual = {ultimo: {"atual": _ordenar(funcoes["comissionado"][ultimo]),
                      "atual_agentes_politicos": _ordenar(funcoes["agente_politico"][ultimo])}}
    gravar(dados, meses, atual)
    print(f"Comissionados: {len(meses)} meses importados, de {min(meses)} a {ultimo} "
          f"({meses[ultimo]['comissionados']} comissionados no último)")


def meses_em_bruto():
    try:
        return sorted(m for m in os.listdir(BRUTO) if re.fullmatch(r"\d{4}-\d{2}", m))
    except FileNotFoundError:
        return []


def main(argv=()):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    sub = ap.add_subparsers(dest="etapa")
    ap.add_argument("--max-meses", type=int, default=2, help="quantos meses novos coletar por execução (padrão: 2)")
    b = sub.add_parser("baixar", help="portal -> bruto/")
    b.add_argument("--mes", required=True, help="AAAA-MM")
    b.add_argument("--limite", type=int, help="baixa no máximo N holerites (para testar)")
    e = sub.add_parser("extrair", help="bruto/ -> dados/comissionados.json")
    e.add_argument("--mes", action="append", help="AAAA-MM; pode repetir. Sem isso, todos os meses que estão em bruto/")
    i = sub.add_parser("importar", help="agregado da base do sp-cruzeiro (CSV) -> dados/comissionados.json")
    i.add_argument("csv", help="saída de coletor/comissionados_sp_cruzeiro.sql")
    args = ap.parse_args(list(argv))
    if args.etapa == "importar":
        return importar(args.csv)
    if args.etapa == "extrair":
        return extrair(args.mes or meses_em_bruto())
    portal = Portal()
    publicados = [m for m in portal.competencias() if m >= DESDE]
    if args.etapa == "baixar":
        if args.mes not in publicados:
            raise ColetaInterrompida(f"o portal não oferece a competência {args.mes}")
        return baixar_mes(portal, args.mes, args.limite)
    ja = {m["m"] for m in ler_saida().get("meses", [])}
    fila = [m for m in reversed(publicados) if m not in ja][:max(args.max_meses, 0)]
    if not fila:
        print(f"Comissionados: nenhum mês novo no portal (último: {max(ja) if ja else '-'})")
        return None
    for mes in fila:  # do mais recente para o mais antigo
        baixar_mes(portal, mes)
        extrair([mes])
    return None


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except ColetaInterrompida as erro_coleta:
        raise SystemExit(f"Comissionados: interrompido: {erro_coleta}")

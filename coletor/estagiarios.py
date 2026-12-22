"""Estagiários da Prefeitura e do SAAE (portal da transparência), SEM nomes.

Grava dados/estagiarios.json: por órgão, a série mensal de quantos estagiários havia,
o retrato do último mês (nível, contratos sem data de término, contratos com mais de
2 anos — o limite da Lei 11.788/2008, art. 11) e a comparação com os servidores ativos.
Só números agregados: nome, especialidade individual e datas de cada pessoa não são gravados.
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import date

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://pmcruzeiro.geosiap.net.br/portal-transparencia/api/rh/"
ORGAOS = {"prefeitura": 2, "saae": 3}
DESDE = (2021, 1)


def get(caminho, params):
    u = API + caminho + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(u, timeout=120) as r:
        return json.load(r)


def data(s):
    s = (s or "").strip()
    if len(s) != 10 or s[2] != "/":
        return None
    return date(int(s[6:]), int(s[3:5]), int(s[:2]))


def meses(ate):
    a, m = DESDE
    while (a, m) <= ate:
        yield a, m
        m += 1
        if m > 12:
            a, m = a + 1, 1


def retrato(lst, ref):
    nivel = {}
    sem_fim = mais_2 = 0
    for x in lst:
        c = (x.get("cargo") or "").upper()
        n = "Nível superior" if "SUPERIOR" in c else "Nível técnico" if "TECNICO" in c or "TÉCNICO" in c else \
            "Nível médio" if "MEDIO" in c or "MÉDIO" in c else "Não informado"
        nivel[n] = nivel.get(n, 0) + 1
        ini, fim = data(x.get("dtInicioContrato")), data(x.get("dtTerminoContrato"))
        if not fim:
            sem_fim += 1
        if ini and (ref - ini).days > 730:
            mais_2 += 1
    return {"nivel": sorted(nivel.items(), key=lambda t: -t[1]), "sem_data_termino": sem_fim, "mais_de_2_anos": mais_2}


def main():
    hoje = date.today()
    caminho = os.path.join(RAIZ, "dados", "estagiarios.json")
    try:
        ant = json.load(open(caminho, encoding="utf-8"))
    except Exception:  # noqa: BLE001
        ant = {}
    out = {"atualizado": hoje.isoformat(), "fonte": "Portal da Transparência de Cruzeiro — RH › Estagiários", "orgaos": {}}
    for nome, ent in ORGAOS.items():
        velho = {s["mes"]: s["total"] for s in (ant.get("orgaos", {}).get(nome, {}).get("serie") or [])}
        serie, ultimo = [], None
        for a, m in meses((hoje.year, hoje.month)):
            chave = f"{a}-{m:02d}"
            recente = (hoje.year * 12 + hoje.month) - (a * 12 + m) < 3
            if chave in velho and not recente:
                serie.append({"mes": chave, "total": velho[chave]})
                continue
            try:
                lst = get("estagiarios/estagiarios", {"competencia": f"{m:02d}/{a}", "id_entidade": ent}).get("estagiarios") or []
            except Exception as e:  # noqa: BLE001
                print(f"Estagiários {nome} {chave}: {e}", file=sys.stderr)
                if chave in velho:
                    serie.append({"mes": chave, "total": velho[chave]})
                continue
            serie.append({"mes": chave, "total": len(lst)})
            if lst:
                ultimo = (chave, a, m, lst)
        # mantém meses do início que estejam zerados só a partir do primeiro com estagiário
        while serie and serie[0]["total"] == 0:
            serie.pop(0)
        o = {"serie": serie}
        if ultimo:
            chave, a, m, lst = ultimo
            ref = date(a, m, 28)
            o.update({"competencia": chave, "total": len(lst)}, **retrato(lst, ref))
            try:
                serv = get("servidores/servidores_ativos", {"competencia": f"{m:02d}/{a}", "id_entidade": ent}).get("servidores_ativos") or []
                o["servidores_ativos"] = len(serv)
            except Exception:  # noqa: BLE001
                pass
        elif ant.get("orgaos", {}).get(nome):
            o = ant["orgaos"][nome]
        out["orgaos"][nome] = o
        print(f"Estagiários {nome}: {o.get('total')} em {o.get('competencia')}")
    json.dump(out, open(caminho, "w", encoding="utf-8"), ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()

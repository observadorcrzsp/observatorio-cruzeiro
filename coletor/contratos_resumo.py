"""Ranking de empresas por número de contratos em todos os anos (Prefeitura desde 2008, SAAE desde 2019).
Grava dados/contratos-ranking.json."""
import glob
import json
import os
import re

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = os.path.join(RAIZ, "dados")


def _ranking(itens, notas):
    por = {}
    for ano, c in itens:
        k = re.sub(r"\D", "", c.get("cnpj") or "") or (c.get("contratado") or "").strip().upper()
        if not k:
            continue
        p = por.setdefault(k, {"nome": c.get("contratado"), "n": 0, "valor": 0.0, "sem": 0, "estimado": False, "anos": set(), "contratos": []})
        v = c.get("valor_total") or 0
        p["n"] += 1
        p["valor"] += v
        p["anos"].add(ano)
        if c.get("sem_licitacao") is True:
            p["sem"] += 1
        if str(c.get("id")) in notas:
            p["estimado"] = True
        p["contratos"].append({"ano": ano, "numero": c.get("numero"), "objeto": (lambda o: o if len(o) <= 220 else o[:220].rsplit(" ", 1)[0] + "…")((c.get("objeto") or "").strip()),
                               "valor": round(v, 2), "sem_licitacao": c.get("sem_licitacao"), "pdf": c.get("pdf")})
    lista = sorted(por.values(), key=lambda p: (-p["n"], -p["valor"]))[:15]
    for p in lista:
        p["anos"] = sorted(p["anos"])
        p["valor"] = round(p["valor"], 2)
        p["contratos"].sort(key=lambda x: (x["ano"], str(x["numero"])), reverse=True)
    return lista


def main():
    try:
        notas = json.load(open(os.path.join(D, "notas.json"), encoding="utf-8")).get("contratos", {})
    except Exception:  # noqa: BLE001
        notas = {}
    pref = []
    for f in sorted(glob.glob(os.path.join(D, "prefeitura-[0-9][0-9][0-9][0-9].json"))):
        ano = int(f[-9:-5])
        for c in json.load(open(f, encoding="utf-8")).get("contratos", []):
            pref.append((ano, c))
    saae = []
    try:
        for a, cs in json.load(open(os.path.join(D, "saae-contratos-antigos.json"), encoding="utf-8")).items():
            saae += [(int(a), c) for c in cs]
    except Exception:  # noqa: BLE001
        pass
    for f in sorted(glob.glob(os.path.join(D, "saae-[0-9][0-9][0-9][0-9].json"))):
        ano = int(f[-9:-5])
        saae += [(ano, c) for c in json.load(open(f, encoding="utf-8")).get("contratos", [])]
    out = {
        "prefeitura": {"desde": min((a for a, _ in pref), default=None), "empresas": _ranking(pref, notas)},
        "saae": {"desde": min((a for a, _ in saae), default=None), "empresas": _ranking(saae, notas)},
    }
    json.dump(out, open(os.path.join(D, "contratos-ranking.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    return out


if __name__ == "__main__":
    o = main()
    for k in o:
        print(k, o[k]["desde"], [(e["nome"][:30], e["n"]) for e in o[k]["empresas"][:6]])

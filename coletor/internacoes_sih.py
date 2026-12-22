#!/usr/bin/env python3
"""Indicadores de internação pelo SUS nos hospitais da região (SIH/DataSUS).

Lê os arquivos públicos RDSP (AIH reduzida, sem identificação do paciente),
soma por hospital e por ano e grava só os totais em dados/internacoes.json.
"""
import collections, concurrent.futures as cf, datetime, ftplib, json, os, pathlib, sys, tempfile, time
import numpy as np
from datasus_dbc import decompress

ANO0 = int(os.environ.get("ANO0", "2012"))
SAIDA = pathlib.Path(__file__).resolve().parent.parent / "dados/internacoes.json"
HOSP = {"2024691": "Santa Casa de Cruzeiro", "2087111": "Santa Casa de Lorena", "2081512": "Santa Casa de Guaratinguetá",
        "2083051": "Santa Casa de Aparecida", "2081644": "Hospital Frei Galvão", "8098107": "Hospital Regional (Cruzeiro)",
        "2024772": "Santa Casa São José (Cachoeira Paulista)", "2079518": "Santa Casa de Cunha"}
CRUZEIRO = b"351340"
PARTO = [b"0310010039", b"0310010047", b"0310010055", b"0411010026", b"0411010034", b"0411010042"]
PASTA = "/dissemin/publicos/SIHSUS/200801_/Dados/"


def ler(b):
    n = int.from_bytes(b[4:8], "little"); hl = int.from_bytes(b[8:10], "little"); rl = int.from_bytes(b[10:12], "little")
    campos, pos, i = {}, 1, 32
    while b[i] != 13:
        nome = b[i:i + 11].split(b"\0")[0].decode(); t = b[i + 16]; campos[nome] = (pos, t); pos += t; i += 32
    m = np.frombuffer(b, np.uint8, n * rl, hl).reshape(n, rl)
    def col(c):
        p, t = campos[c]
        return np.ascontiguousarray(m[:, p:p + t]).view(f"S{t}").ravel()
    return col


def num(a):
    a = np.char.strip(a); return np.where(a == b"", b"0", a).astype(float)


def mes(args):
    a, m = args
    nome = f"RDSP{a % 100:02d}{m:02d}.dbc"
    for i in range(5):
        try:
            with tempfile.TemporaryDirectory() as t:
                p = f"{t}/x.dbc"
                f = ftplib.FTP("ftp.datasus.gov.br", timeout=120); f.login()
                with open(p, "wb") as o: f.retrbinary("RETR " + PASTA + nome, o.write)
                f.close(); decompress(p, f"{t}/x.dbf"); b = open(f"{t}/x.dbf", "rb").read()
            break
        except ftplib.error_perm:
            return a, m, None
        except Exception as e:
            print(nome, e, flush=True); time.sleep(10 * (i + 1))
    else:
        return a, m, None
    c = ler(b)
    ok = np.char.strip(c("IDENT")) != b"5"      # tira continuação de longa permanência
    cnes = c("CNES"); morte = num(c("MORTE")) == 1
    anos = num(c("IDADE")); cod = np.char.strip(c("COD_IDADE")); anos = np.where(cod == b"5", anos + 100, np.where(cod == b"4", anos, 0))
    faixa = np.digitize(anos, [1, 15, 40, 50, 60, 70, 80])
    uti = num(c("UTI_MES_TO")) > 0; esp = num(c("ESPEC")).astype(int); esp = np.where(esp > 9, 9, esp)
    urg = num(c("CAR_INT")) != 1
    grupo = faixa * 40 + esp * 4 + uti * 2 + urg
    cob = np.char.strip(c("COBRANCA")); dias = num(c("DIAS_PERM")); val = num(c("VAL_TOT")); proc = np.char.strip(c("PROC_REA")); res = c("MUNIC_RES"); mov = c("MUNIC_MOV")
    r = {"gn": np.bincount(grupo[ok], minlength=320), "gm": np.bincount(grupo[ok & morte], minlength=320), "h": {}}
    for h in HOSP:
        s = ok & (cnes == h.encode())
        if not s.any(): continue
        r["h"][h] = {"n": int(s.sum()), "mortes": int((s & morte).sum()), "dias": float(dias[s].sum()), "valor": float(val[s].sum()),
                     "uti": int((s & uti).sum()), "transf": int((s & (cob == b"31")).sum()), "idade": float(anos[s].sum()),
                     "60mais": int((s & (anos >= 60)).sum()), "urg": int((s & urg).sum()), "partos": int((s & np.isin(proc, PARTO)).sum()),
                     "cirurgicas": int((s & (esp == 1)).sum()), "g": np.bincount(grupo[s], minlength=320)}
    s = ok & (res == CRUZEIRO)
    r["mor"] = collections.Counter(x.decode() for x in mov[s])
    r["morh"] = collections.Counter(x.decode() for x in cnes[s])
    print(nome, int(ok.sum()), r["h"].get("2024691", {}).get("n"), flush=True)
    return a, m, r


def somar(tot, a, r):
    t = tot.setdefault(a, {"meses": 0, "gn": np.zeros(320), "gm": np.zeros(320), "h": {}, "mor": collections.Counter(), "morh": collections.Counter()})
    t["meses"] += 1; t["gn"] += r["gn"]; t["gm"] += r["gm"]; t["mor"] += r["mor"]; t["morh"] += r["morh"]
    for h, v in r["h"].items():
        d = t["h"].setdefault(h, {})
        for k, x in v.items(): d[k] = d.get(k, 0) + x


def main():
    hoje = datetime.date.today()
    lista = [(a, m) for a in range(ANO0, hoje.year + 1) for m in range(1, 13) if (a, m) < (hoje.year, hoje.month)]
    tot, faltam = {}, []
    ultimo = lista[-3]   # os meses mais novos podem ainda não ter saído
    with cf.ProcessPoolExecutor(4) as ex:
        for a, m, r in ex.map(mes, lista):
            if r is None: faltam.append((a, m)); continue
            somar(tot, a, r)
        for volta in range(6):
            if not [x for x in faltam if x < ultimo]: break
            print("tentando de novo:", faltam, flush=True); time.sleep(30)
            pend, faltam = faltam, []
            for a, m in pend:
                _, _, r = mes((a, m))
                if r is None: faltam.append((a, m))
                else: somar(tot, a, r)
    if [x for x in faltam if x < ultimo]: sys.exit(f"Meses faltando: {faltam}")
    out = {"fonte": "SIH/SUS, DataSUS, arquivos RDSP, por mês de processamento", "gerado_em": hoje.isoformat(), "hospitais": HOSP, "anos": {}}
    for a, t in sorted(tot.items()):
        taxa = np.divide(t["gm"], t["gn"], out=np.zeros(320), where=t["gn"] > 0); hs = {}
        for h, v in t["h"].items():
            g = v.pop("g"); v["mortes_esperadas"] = round(float((g * taxa).sum()), 1)
            g2 = g.reshape(-1, 2, 2).sum(1); n2 = t["gn"].reshape(-1, 2, 2).sum(1); m2 = t["gm"].reshape(-1, 2, 2).sum(1)
            v["mortes_esperadas_sem_uti"] = round(float((g2 * np.divide(m2, n2, out=np.zeros(n2.shape), where=n2 > 0)).sum()), 1)
            v["valor"] = round(v["valor"], 2); v["idade_media"] = round(v.pop("idade") / v["n"], 1); hs[h] = v
        out["anos"][a] = {"meses": t["meses"], "hospitais": hs,
                          "moradores_cruzeiro": {"internacoes": sum(t["mor"].values()), "em_cruzeiro": t["mor"]["351340"], "por_cidade": dict(t["mor"].most_common(8)), "por_hospital": dict(t["morh"].most_common(8))}}
    if not out["anos"]: sys.exit("Nada lido")
    SAIDA.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")


if __name__ == "__main__":
    main()

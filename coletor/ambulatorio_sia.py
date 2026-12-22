#!/usr/bin/env python3
"""Atendimentos ambulatoriais pelo SUS na Santa Casa de Cruzeiro (SIA/DataSUS, arquivos PASP).

Uso: ambulatorio_sia.py ANO  -> grava parcial em saida/ANO.json (quantidade aprovada por procedimento)
     ambulatorio_sia.py juntar -> junta tudo em dados/ambulatorio.json
"""
import collections, ftplib, json, pathlib, sys, tempfile, time, datetime
import numpy as np
RAIZ = pathlib.Path(__file__).resolve().parent.parent
PASTA = "/dissemin/publicos/SIASUS/200801_/Dados/"
CNES = b"2024691"


def conectar():
    f = ftplib.FTP("ftp.datasus.gov.br", timeout=180); f.login(); f.cwd(PASTA); return f


def tentar(fn, n=8):
    for i in range(n):
        try: return fn()
        except Exception as e: erro = e; print("de novo:", e, flush=True); time.sleep(15 * (i + 1))
    raise erro


def lista(ano):
    def fn():
        f = conectar(); nomes = f.nlst(f"PASP{ano % 100:02d}*"); f.close()
        return sorted(n.rsplit("/", 1)[-1] for n in nomes if n.lower().endswith(".dbc"))
    return tentar(fn)


def ler(nome):
    from datasus_dbc import decompress
    with tempfile.TemporaryDirectory() as t:
        def baixa():
            f = conectar()
            with open(f"{t}/x.dbc", "wb") as o: f.retrbinary("RETR " + nome, o.write, 1 << 18)
            f.close()
        tentar(baixa); decompress(f"{t}/x.dbc", f"{t}/x.dbf"); pathlib.Path(f"{t}/x.dbc").unlink()
        with open(f"{t}/x.dbf", "rb") as g: cab = g.read(8192)
        n, hl, rl = int.from_bytes(cab[4:8], "little"), int.from_bytes(cab[8:10], "little"), int.from_bytes(cab[10:12], "little")
        campos, pos, i = {}, 1, 32
        while cab[i] != 13:
            campos[cab[i:i + 11].split(b"\0")[0].decode()] = (pos, cab[i + 16]); pos += cab[i + 16]; i += 32
        m = np.memmap(f"{t}/x.dbf", np.uint8, "r", hl, (n, rl)); c = collections.Counter()
        col = lambda b, k: np.ascontiguousarray(b[:, campos[k][0]:sum(campos[k])]).view(f"S{campos[k][1]}").ravel()
        for j in range(0, n, 500000):
            b = m[j:j + 500000]; b = np.asarray(b[np.where(col(b, "PA_CODUNI") == CNES)[0]])
            if len(b):
                for p, q in zip(col(b, "PA_PROC_ID"), col(b, "PA_QTDAPR")): c[p.decode().strip()] += int(float(q or 0))
        del m
    print(nome, n, sum(c.values()), flush=True)
    return c


if sys.argv[1] == "juntar":
    out = {"fonte": "SIA/SUS, DataSUS, arquivos PASP, quantidade aprovada, por mês de processamento", "cnes": CNES.decode(), "gerado_em": datetime.date.today().isoformat(), "anos": {}}
    alvo = RAIZ / "dados/ambulatorio.json"
    if alvo.exists(): out["anos"] = json.loads(alvo.read_text())["anos"]
    for p in sorted(pathlib.Path("saida").rglob("*.json")): out["anos"][p.stem] = json.loads(p.read_text())
    out["anos"] = dict(sorted(out["anos"].items())); alvo.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n")
else:
    ano = int(sys.argv[1]); nomes = lista(ano); tot = collections.Counter(); meses = {}
    print(nomes)
    for nome in nomes:
        c = ler(nome); tot += c; mm = nome[6:8]; meses[mm] = meses.get(mm, 0) + sum(c.values())
    pathlib.Path("saida").mkdir(exist_ok=True)
    pathlib.Path(f"saida/{ano}.json").write_text(json.dumps({"meses": len(meses), "total_por_mes": meses, "procedimentos": dict(tot.most_common())}))

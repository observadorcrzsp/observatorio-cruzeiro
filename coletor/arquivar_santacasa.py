#!/usr/bin/env python3
"""Guarda cópia dos documentos do Portal da Transparência da Santa Casa.

Os PDFs vão para uma release do GitHub (não pesam no site). A lista, com o
endereço original, a data e o código SHA-256 de cada arquivo, fica em
arquivo/santacasa/manifesto.json. Nada é apagado: se um documento mudar ou
sumir do site de origem, a cópia antiga continua guardada.
"""
import datetime, hashlib, html, json, pathlib, re, subprocess, time, urllib.parse, urllib.request

PAGINA = "https://santacasacruzeiro.com.br/portal-da-transparencia/"
TAG = "santacasa-documentos"
RAIZ = pathlib.Path(__file__).resolve().parent.parent
MAN = RAIZ / "arquivo/santacasa/manifesto.json"
TMP = pathlib.Path("/tmp/santacasa"); TMP.mkdir(exist_ok=True)
UA = {"User-Agent": "Mozilla/5.0 (Observatorio Cidadao de Cruzeiro; copia de documentos publicos)"}


def baixar(url, tentativas=3, espera=90):
    for i in range(tentativas):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=espera) as r:
                return r.read()
        except Exception as e:
            erro = e
            time.sleep(5 * (i + 1))
    raise erro


def main():
    agora = datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=-3))).isoformat(timespec="seconds")
    hoje = agora[:10]
    man = json.loads(MAN.read_text()) if MAN.exists() else {"origem": PAGINA, "release": TAG, "documentos": []}
    docs = man["documentos"]
    pagina = baixar(PAGINA)
    links = sorted({urllib.parse.urljoin(PAGINA, html.unescape(u))
                    for u in re.findall(r'href=["\']([^"\']+\.pdf[^"\']*)["\']', pagina.decode("utf-8", "replace"), re.I)})
    print(len(links), "documentos na página")
    if not links:
        raise SystemExit("Nenhum PDF encontrado: a página mudou ou saiu do ar.")
    novos, falhas = [], []
    for u in links:
        try:
            b = baixar(urllib.parse.quote(u, safe=":/?&=%"))
            if not b.startswith(b"%PDF"):
                raise ValueError("não é PDF")
        except Exception as e:
            falhas.append({"url": u, "erro": str(e)[:200]}); print("FALHA", u, e); continue
        h = hashlib.sha256(b).hexdigest()
        ja = [d for d in docs if d["url"] == u]
        igual = next((d for d in ja if d["sha256"] == h), None)
        if igual:
            igual["visto_por_ultimo"] = hoje; continue
        m = re.search(r"/uploads/(\d{4})/(\d{2})/([^/?]+)", u)
        nome = f"{m[1]}-{m[2]}_{m[3]}" if m else u.rsplit("/", 1)[1]
        nome = re.sub(r"[^A-Za-z0-9._-]", "_", urllib.parse.unquote(nome))
        if ja:
            nome = nome[:-4] + f"_versao-{hoje}-{h[:8]}.pdf"
        (TMP / nome).write_bytes(b)
        novos.append({"arquivo": nome, "url": u, "sha256": h, "bytes": len(b), "guardado_em": agora, "visto_por_ultimo": hoje})
    foto = TMP / f"pagina_{hoje}.html"; foto.write_bytes(pagina)

    if subprocess.run(["gh", "release", "view", TAG], capture_output=True).returncode:
        subprocess.run(["gh", "release", "create", TAG, "--title", "Santa Casa: cópia dos documentos públicos",
                        "--notes", f"Cópia dos documentos publicados pela Santa Casa de Cruzeiro em {PAGINA}. "
                        "A lista, com endereço original, data e SHA-256, está em arquivo/santacasa/manifesto.json."], check=True)
    subir = [str(TMP / d["arquivo"]) for d in novos] + [str(foto)]
    for i in range(0, len(subir), 20):
        subprocess.run(["gh", "release", "upload", TAG, "--clobber", *subir[i:i + 20]], check=True)
    docs += novos
    man.update(atualizado_em=agora, falhas=falhas, na_pagina=len(links))
    MAN.parent.mkdir(parents=True, exist_ok=True)
    MAN.write_text(json.dumps(man, ensure_ascii=False, indent=1) + "\n")
    print(f"{len(novos)} novos, {len(docs)} guardados, {len(falhas)} falhas, {sum(d['bytes'] for d in docs)/1e6:.1f} MB")

    # Segunda cópia, independente, no Internet Archive. Melhor esforço.
    fim, ok = time.time() + 40 * 60, 0
    for u in [PAGINA] + [d["url"] for d in novos]:
        if time.time() > fim: break
        try:
            baixar("https://web.archive.org/save/" + u, tentativas=1, espera=60); ok += 1
        except Exception as e:
            print("wayback", u, str(e)[:80])
        time.sleep(8)
    print("Internet Archive:", ok, "pedidos aceitos")


if __name__ == "__main__":
    main()

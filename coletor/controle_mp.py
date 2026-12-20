"""Procura no site da Prefeitura as recomendações do Ministério Público publicadas
(o MP costuma mandar a Prefeitura publicar) e guarda uma cópia de cada PDF.

A Prefeitura muda as publicações de lugar; por isso buscamos no site inteiro
(API do WordPress) e arquivamos os PDFs aqui, com a data em que os encontramos.
Saída: dados/controle-mp-portal.json e arquivo/mp/*.pdf
"""
import hashlib, json, os, re, sys, urllib.parse, urllib.request
from datetime import datetime, timezone, timedelta

BASE = "https://www.cruzeiro.sp.gov.br/wp-json/wp/v2"
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SAIDA = os.path.join(RAIZ, "dados", "controle-mp-portal.json")
PASTA = os.path.join(RAIZ, "arquivo", "mp")
TERMOS = ["recomendação", "recomendacao", "SIS MP", "SISMP", "promotoria", "inquérito civil",
          "notícia de fato", "PPIC", "ajustamento de conduta", "Ministério Público"]
EH_MP = re.compile(r"recomenda|SIS ?MP|promotoria|inqu[eé]rito civil|not[ií]cia de fato|PPIC|ajustamento de conduta|minist[eé]rio p[uú]blico", re.I)
NAO_MP = re.compile(r"vacina|dengue|covid|audi[eê]ncia p[uú]blica do projeto", re.I)
UA = {"User-Agent": "ObservatorioCidadaoCruzeiro/1.0 (+https://observatoriocruzeiro.github.io)"}
HOJE = datetime.now(timezone(timedelta(hours=-3))).strftime("%Y-%m-%d")


def get(url, timeout=60):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def buscar(tipo, termo):
    out, pag = [], 1
    while pag <= 5:
        q = urllib.parse.urlencode({"search": termo, "per_page": 100, "page": pag,
                                    "_fields": "id,date,link,title,content"})
        try:
            L = json.loads(get(f"{BASE}/{tipo}?{q}"))
        except Exception:  # noqa: BLE001  (página além da última devolve erro)
            break
        if not L:
            break
        out += L
        if len(L) < 100:
            break
        pag += 1
    return out


def limpa(h):
    return re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", h or "")).strip()


def main():
    antigo = {}
    if os.path.exists(SAIDA):
        for it in json.load(open(SAIDA, encoding="utf-8")).get("itens", []):
            antigo[it["link"]] = it
    achados = {}
    for tipo in ("posts", "pages"):
        for t in TERMOS:
            for p in buscar(tipo, t):
                titulo = limpa(p["title"]["rendered"])
                texto = limpa(p["content"]["rendered"])
                if not EH_MP.search(titulo) or NAO_MP.search(titulo):
                    continue
                pdfs = sorted(set(re.findall(r'https?://[^"\']+?\.pdf', p["content"]["rendered"], re.I)))
                achados[p["link"]] = {"titulo": titulo, "publicado": p["date"][:10], "link": p["link"], "pdfs": pdfs}
    os.makedirs(PASTA, exist_ok=True)
    itens = []
    for link, it in achados.items():
        old = antigo.get(link, {})
        it["encontrado_em"] = old.get("encontrado_em", HOJE)
        it["visto_em"] = HOJE
        copias = dict((c["original"], c) for c in old.get("copias", []))
        for u in it["pdfs"]:
            if u in copias:
                continue
            try:
                b = get(u, 120)
                nome = hashlib.sha1(u.encode()).hexdigest()[:12] + ".pdf"
                open(os.path.join(PASTA, nome), "wb").write(b)
                copias[u] = {"original": u, "copia": "arquivo/mp/" + nome, "baixado_em": HOJE}
            except Exception as e:  # noqa: BLE001
                print(f"  aviso: não baixou {u}: {e}", file=sys.stderr)
        it["copias"] = list(copias.values())
        itens.append(it)
    # o que já vimos e sumiu da busca continua registrado (com a nossa cópia)
    for link, old in antigo.items():
        if link not in achados and EH_MP.search(old.get("titulo", "")) and not NAO_MP.search(old.get("titulo", "")):
            old["sumiu_da_busca_em"] = old.get("sumiu_da_busca_em", HOJE)
            itens.append(old)
    itens.sort(key=lambda x: x["publicado"], reverse=True)
    # confere se os links originais das recomendações resumidas continuam no ar
    fora = {}
    try:
        cur = json.load(open(os.path.join(RAIZ, "dados", "controle.json"), encoding="utf-8"))
        old_fora = {}
        if os.path.exists(SAIDA):
            old_fora = json.load(open(SAIDA, encoding="utf-8")).get("fora_do_ar", {})
        for m in cur.get("mp", []):
            for u in (m.get("pdf"), m.get("pagina")):
                if not u:
                    continue
                try:
                    req = urllib.request.Request(u, headers=UA, method="GET")
                    with urllib.request.urlopen(req, timeout=60) as r:
                        ok = r.status < 400
                except Exception:  # noqa: BLE001
                    ok = False
                if not ok:
                    fora[u] = old_fora.get(u, HOJE)
    except Exception as e:  # noqa: BLE001
        print(f"  aviso: conferência de links falhou: {e}", file=sys.stderr)
    json.dump({"atualizado": HOJE, "fonte": "Busca no site da Prefeitura de Cruzeiro (cruzeiro.sp.gov.br)",
               "fora_do_ar": fora, "itens": itens}, open(SAIDA, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"MP no portal: {len(itens)} publicações")


if __name__ == "__main__":
    main()

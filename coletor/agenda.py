"""Agenda pública de Cruzeiro: junta
  1) eventos fixos da lei e lançados à mão (dados/agenda-fixa.json),
  2) audiências, consultas, conferências e convocações publicadas no site da Prefeitura,
  3) sessões da Câmara (Ordem do Dia publicada no site da Câmara).
Saídas: dados/agenda.json e dados/agenda.ics (para assinar no Google Agenda / celular).
"""
import html, json, os, re, sys, urllib.parse, urllib.request
from datetime import datetime, timedelta, timezone

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "ObservatorioCidadaoCruzeiro/1.0 (+https://observatoriocruzeiro.github.io)"}
BR = timezone(timedelta(hours=-3))
HOJE = datetime.now(BR).date()
WP = "https://www.cruzeiro.sp.gov.br/wp-json/wp/v2/posts"
CAMARA = "https://www.cmcruzeiro.sp.gov.br/index.php/atividade-legislativa/ordem-do-dia"
TERMOS = ["audiência pública", "consulta pública", "conferência municipal", "orçamento participativo", "reunião ordinária", "convocação e pauta", "casa dos conselhos"]
EH_EVENTO = re.compile(r"audi[êe]ncia p[úu]blica|consulta p[úu]blica|confer[êe]ncia|or[çc]amento participativo|plen[áa]ria|reuni[ãa]o (ordin|extraord|p[úu]blica)|casa dos conselhos|conselho municipal", re.I)
NAO_EVENTO = re.compile(r"concurso|processo seletivo|lugar|extrato|chamamento|avalia[çc][ãa]o psicol|entrevista|plano de trabalho|conselheiros? tutelar|empreendedor|classifica[çc][ãa]o|resultado|homologa", re.I)


def vale(e):
    t = e.get("titulo", "")
    if e.get("tipo") == "Câmara":
        return True
    if not EH_EVENTO.search(t) or NAO_EVENTO.search(t):
        return False
    if not e.get("data") and e.get("publicado", "") < (HOJE - timedelta(days=45)).isoformat():
        return False
    return True
MESES = {m: i + 1 for i, m in enumerate(["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"])}


def get(url, t=60):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=t) as r:
        return r.read().decode("utf-8", "replace")


def limpa(h):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", h or ""))).strip()


def datas_no_texto(txt, ano_ref):
    """Datas citadas no texto (dd/mm/aaaa, dd/mm ou '12 de março de 2027')."""
    out = []
    for d, m, a in re.findall(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", txt):
        a = int(a) if a else ano_ref
        a = a + 2000 if a < 100 else a
        try:
            out.append(datetime(a, int(m), int(d)).date())
        except ValueError:
            pass
    for d, mes, a in re.findall(r"\b(\d{1,2})(?:º)? de (" + "|".join(MESES) + r")(?: de (\d{4}))?", txt, re.I):
        try:
            out.append(datetime(int(a) if a else ano_ref, MESES[mes.lower()], int(d)).date())
        except ValueError:
            pass
    return out


def hora_no_texto(txt):
    m = re.search(r"\b(\d{1,2})\s*h\s*(\d{2})?\b|\b(\d{1,2}):(\d{2})\b", txt)
    if not m:
        return ""
    h, mi = (m.group(1), m.group(2)) if m.group(1) else (m.group(3), m.group(4))
    return f"{int(h):02d}:{int(mi or 0):02d}" if int(h) < 24 else ""


def prefeitura():
    itens = {}
    for t in TERMOS:
        q = urllib.parse.urlencode({"search": t, "per_page": 50, "_fields": "date,link,title,content"})
        try:
            L = json.loads(get(f"{WP}?{q}"))
        except Exception as e:  # noqa: BLE001
            print(f"  aviso agenda/prefeitura ({t}): {e}", file=sys.stderr)
            continue
        for p in L:
            tit = limpa(p["title"]["rendered"])
            if not EH_EVENTO.search(tit) or NAO_EVENTO.search(tit):
                continue
            pub = datetime.fromisoformat(p["date"][:10]).date()
            if pub < HOJE - timedelta(days=400):
                continue
            txt = limpa(p["content"]["rendered"])[:3000]
            cand = [d for d in datas_no_texto(tit + " " + txt, pub.year) if pub - timedelta(days=3) <= d <= pub + timedelta(days=200)]
            data = min(cand) if cand else None
            tipo = ("Audiência pública" if re.search(r"audi[êe]ncia|or[çc]amento participativo", tit, re.I) else "Consulta pública" if re.search(r"consulta", tit, re.I)
                    else "Conferência" if re.search(r"confer[êe]ncia", tit, re.I) else "Conselhos e reuniões")
            itens[p["link"]] = {"data": data.isoformat() if data else None, "hora": hora_no_texto(txt) if data else "",
                                "titulo": tit, "tipo": tipo, "orgao": "Prefeitura", "link": p["link"],
                                "publicado": pub.isoformat(), "fonte": "Site da Prefeitura", "data_confirmada": bool(data)}
    return list(itens.values())


def camara():
    try:
        h = get(CAMARA)
    except Exception as e:  # noqa: BLE001
        print(f"  aviso agenda/câmara: {e}", file=sys.stderr)
        return []
    txt = limpa(h)
    out, vistos = [], set()
    for m in re.finditer(r"(\d{1,3})ª\s*Sess[ãa]o\s*(Ordin[áa]ria|Extraordin[áa]ria|Solene)[^0-9]{0,120}?(\d{2}/\d{2}/\d{4})|(\d{2}/\d{2}/\d{4})[^0-9]{0,120}?(\d{1,3})ª\s*Sess[ãa]o\s*(Ordin[áa]ria|Extraordin[áa]ria|Solene)", txt, re.I):
        if m.group(3):
            n, tp, dt = m.group(1), m.group(2), m.group(3)
        else:
            dt, n, tp = m.group(4), m.group(5), m.group(6)
        d = datetime.strptime(dt, "%d/%m/%Y").date()
        k = (d, n)
        if k in vistos:
            continue
        vistos.add(k)
        out.append({"data": d.isoformat(), "hora": "18:00" if d.weekday() == 0 and tp.lower().startswith("ordin") else "", "titulo": f"{n}ª Sessão {tp.capitalize()} da Câmara", "tipo": "Câmara",
                    "orgao": "Câmara Municipal", "local": "Câmara Municipal – Av. Major Novaes, 499, Centro", "link": CAMARA,
                    "fonte": "Ordem do Dia – site da Câmara", "data_confirmada": True})
    return out


def ics(eventos):
    def esc(s):
        return (s or "").replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")
    L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Observatorio Cidadao de Cruzeiro//Agenda//PT-BR", "CALSCALE:GREGORIAN",
         "X-WR-CALNAME:Agenda pública de Cruzeiro (Observatório)", "X-WR-TIMEZONE:America/Sao_Paulo"]
    agora = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    for i, e in enumerate(eventos):
        if not e.get("data"):
            continue
        d = e["data"].replace("-", "")
        L += ["BEGIN:VEVENT", f"UID:{d}-{abs(hash(e['titulo'])) % 10**8}-{i}@observatoriocruzeiro", f"DTSTAMP:{agora}"]
        if e.get("hora"):
            hh = e["hora"].replace(":", "")
            fim = (datetime.strptime(e["hora"], "%H:%M") + timedelta(hours=2)).strftime("%H%M")
            L += [f"DTSTART;TZID=America/Sao_Paulo:{d}T{hh}00", f"DTEND;TZID=America/Sao_Paulo:{d}T{fim}00"]
        else:
            fim = (datetime.strptime(d, "%Y%m%d") + timedelta(days=1)).strftime("%Y%m%d")
            L += [f"DTSTART;VALUE=DATE:{d}", f"DTEND;VALUE=DATE:{fim}"]
        L += [f"SUMMARY:{esc(e['titulo'])}", f"DESCRIPTION:{esc((e.get('descricao') or '') + (' Fonte: ' + e.get('fonte', '')) + (' ' + e.get('link', '')))}"]
        if e.get("local"):
            L.append(f"LOCATION:{esc(e['local'])}")
        if e.get("link"):
            L.append(f"URL:{e['link']}")
        L.append("END:VEVENT")
    L.append("END:VCALENDAR")
    return "\r\n".join(L) + "\r\n"


def main():
    fixa = json.load(open(os.path.join(RAIZ, "dados", "agenda-fixa.json"), encoding="utf-8"))
    ev = list(fixa.get("eventos", []))
    antigo = []
    p = os.path.join(RAIZ, "dados", "agenda.json")
    if os.path.exists(p):
        antigo = [e for e in json.load(open(p, encoding="utf-8")).get("eventos", []) if e.get("fonte") != "Calendário legal / Observatório"]
    novos = prefeitura() + camara()
    # mantém o que já tinha sido encontrado (o site pode tirar do ar), atualizando com o novo
    chave = lambda e: (e.get("link"), e.get("data"), e.get("titulo"))  # noqa: E731
    junto = {chave(e): e for e in antigo}
    for e in novos:
        junto[chave(e)] = e
    ev += [e for e in junto.values() if vale(e)]
    ev.sort(key=lambda e: (e.get("data") or "9999", e.get("hora") or ""))
    json.dump({"atualizado": HOJE.isoformat(), "eventos": ev}, open(p, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    open(os.path.join(RAIZ, "dados", "agenda.ics"), "w", encoding="utf-8").write(ics(ev))
    print(f"Agenda: {len(ev)} eventos ({len(novos)} encontrados agora)")


if __name__ == "__main__":
    main()

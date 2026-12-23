"""Sections internationales des sites comparateurs (/en/, /de/, /es/, /pt/, /it/).

Contenu  : platform/sites/<site>/<lang>/site.json + <lang>/comparators/<slug>.json
           (chaque comparatif porte une clé "key" commune à toutes les langues ;
            chaque page fixe porte une clé "key" : about, our-team, contact,
            privacy-policy, legal-notice, sitemap)
Gabarits : platform/templates/en/*.html.j2 (textes d'interface dans site.json["t"])
Sortie   : output/<lang>/... (pages « jolies » : /de/beste-crm-software -> de/beste-crm-software.html)

SEO : canonical, hreflang réciproques entre FR et toutes les langues disponibles
(seulement pour les pages indexables qui existent), x-default = FR (ou EN si pas
de FR), og:locale + alternates, JSON-LD, URLs ajoutées au sitemap.xml.

Captures : <lang>/screenshots/<marque>.png, puis en/screenshots, puis captures
des classements FR (public/screenshots du site, schemas/images/classement-saas).
"""
from __future__ import annotations

import json
import re
import shutil
from datetime import date
from pathlib import Path

from jinja2 import Environment, FileSystemLoader, select_autoescape

ROOT = Path(__file__).resolve().parent.parent           # platform/
TPL_DIR = ROOT / "templates" / "en"
SCHEMA_IMGS = ROOT / "schemas" / "images" / "classement-saas"
IMG_EXTS = ("png", "jpg", "jpeg", "webp")
LANG_ORDER = ["en", "de", "es", "pt", "it"]

MONTHS = {
    "en": ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
    "de": ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"],
    "es": ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"],
    "pt": ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"],
    "it": ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"],
}


def _date_label(lang: str, iso: str) -> str:
    d = date.fromisoformat(iso)
    m = MONTHS.get(lang, MONTHS["en"])[d.month - 1]
    if lang == "en":
        return f"{m} {d.day}, {d.year}"
    if lang == "de":
        return f"{d.day}. {m} {d.year}"
    if lang in ("es", "pt"):
        return f"{d.day} de {m} de {d.year}"
    return f"{d.day} {m} {d.year}"


def _svg(vb, body):
    return f'<svg width="18" height="12" viewBox="{vb}" aria-hidden="true" style="vertical-align:-1px;border-radius:2px">{body}</svg>'


FLAG_FR = _svg("0 0 3 2", '<rect width="1" height="2" fill="#002395"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#ED2939"/>')
FLAG_US = _svg("0 0 19 10", '<rect width="19" height="10" fill="#B22234"/>'
               + "".join(f'<rect y="{y}" width="19" height="0.77" fill="#fff"/>' for y in (0.77, 2.31, 3.85, 5.38, 6.92, 8.46))
               + '<rect width="7.6" height="5.38" fill="#3C3B6E"/>')
FLAG_DE = _svg("0 0 5 3", '<rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCE00"/>')
FLAG_ES = _svg("0 0 3 2", '<rect width="3" height="2" fill="#AA151B"/><rect y="0.5" width="3" height="1" fill="#F1BF00"/>')
FLAG_BR = _svg("0 0 20 14", '<rect width="20" height="14" fill="#009C3B"/><path d="M10 1.7 18.3 7 10 12.3 1.7 7z" fill="#FFDF00"/><circle cx="10" cy="7" r="3.2" fill="#002776"/>')
FLAG_IT = _svg("0 0 3 2", '<rect width="1" height="2" fill="#009246"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#CE2B37"/>')

LANG_META = {
    "fr": dict(code="fr", html="fr", hreflang="fr", locale="fr_FR", inlang="fr-FR", label="Français", flag=FLAG_FR),
    "en": dict(code="en", html="en", hreflang="en", locale="en_US", inlang="en-US", label="English", flag=FLAG_US),
    "de": dict(code="de", html="de", hreflang="de", locale="de_DE", inlang="de-DE", label="Deutsch", flag=FLAG_DE),
    "es": dict(code="es", html="es", hreflang="es", locale="es_ES", inlang="es-ES", label="Español", flag=FLAG_ES),
    "pt": dict(code="pt", html="pt-BR", hreflang="pt-BR", locale="pt_BR", inlang="pt-BR", label="Português", flag=FLAG_BR),
    "it": dict(code="it", html="it", hreflang="it", locale="it_IT", inlang="it-IT", label="Italiano", flag=FLAG_IT),
}

T_DEFAULT = dict(
    nav_comparisons="Comparisons", nav_about="About", nav_contact="Contact", home="Home",
    f_navigation="Navigation", f_comparisons="Our comparisons", f_sitemap="Sitemap", f_legal="Legal notice",
    f_privacy="Privacy policy", f_about="About", f_about_us="About us", f_team="Our team", f_contact="Contact us",
    f_bottom="Independent software comparisons.", by="By", updated="Updated", tools_compared="tools compared",
    th_tool="Tool", th_best="Best for", th_price="Starting price", th_free="Free option", th_score="Our score",
    best_for="Best for", price="Price", free_option="Free option", pros="Pros", cons="Cons", visit="Visit",
    screenshot_alt="{name} interface screenshot", more_team="More about our team", browse="Browse comparisons",
    how_review="How we review", our_comparisons="Our software comparisons", comparisons_word="comparisons",
    tools="tools", learn_more="Learn more about us", get_in_touch="Get in touch", pages="Pages",
    software_comparisons="Software comparisons", cf_name="Full name", cf_email="Work email", cf_company="Company",
    cf_topic="Topic", cf_choose="Choose…", cf_t1="Get my software listed", cf_t2="Featured placement / partnership",
    cf_t3="Correction or update", cf_t4="General question", cf_message="Message", cf_antispam="Anti-spam: what is",
    cf_send="Send message", cf_e_spam="Wrong anti-spam answer.", cf_e_req="Please fill in all required fields.",
    cf_ok="Thanks, your message has been sent.", cf_sending="Sending…",
    cf_ok2="Thanks, your message has been sent. We reply within 2 business days.",
    cf_e_fail="Sending failed, please try again.", cf_e_net="Network error, please try again.",
    cf_also="You can also email us at", currency="USD",
)
PAGE_KEYS = {"about": "about", "our-team": "team", "contact": "contact", "legal-notice": "legal",
             "privacy-policy": "privacy", "sitemap": "sitemap"}


def _domain(site: dict, config: dict) -> str:
    raw = (site.get("domain") or "").rstrip("/")
    bare = re.sub(r"^https?://(www\.)?", "", raw)
    pref = site.get("www_preference") or (config.get("site", {}) or {}).get("www_preference", "www")
    return f"https://{bare}" if pref == "naked" else f"https://www.{bare}"


def _load_json(p: Path):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _find_screenshot(site_dir: Path, brand: dict, lang: str) -> Path | None:
    slug = brand["slug"]
    for d in dict.fromkeys([lang, "en"]):
        for ext in IMG_EXTS:
            p = site_dir / d / "screenshots" / f"{slug}.{ext}"
            if p.exists():
                return p
    if brand.get("shot") == "":
        return None
    cands = [brand["shot"]] if brand.get("shot") else [slug]
    dirs = [site_dir / "public" / "screenshots", site_dir / "public", SCHEMA_IMGS]
    for cand in cands:
        for d in dirs:
            if not d.exists():
                continue
            for ext in IMG_EXTS:
                p = d / f"{cand}-screenshot.{ext}"
                if p.exists():
                    return p
        if brand.get("shot"):
            continue
        for d in dirs:
            if not d.exists():
                continue
            hits = sorted(x for x in d.glob(f"{cand}-*-screenshot.*") if x.suffix[1:].lower() in IMG_EXTS)
            if hits:
                return hits[0]
    return None


def _fr_canonical(output_dir: Path, fr_page: str | None) -> str | None:
    """URL canonique de la page FR si elle est générée et indexable (sinon pas de hreflang)."""
    if fr_page is None:
        return None
    name = fr_page.strip("/")
    f = output_dir / ("index.html" if name in ("", "index") else f"{name}.html")
    if not f.exists():
        f2 = output_dir / name / "index.html"
        if not f2.exists():
            return None
        f = f2
    html = f.read_text(encoding="utf-8", errors="ignore")
    if re.search(r'<meta name="robots" content="[^"]*noindex', html):
        return None
    m = re.search(r'<link rel="canonical" href="([^"]+)"', html)
    return m.group(1) if m else None


def _fr_files(output_dir: Path, fr_page: str) -> list[Path]:
    name = fr_page.strip("/")
    files = [output_dir / ("index.html" if name in ("", "index") else f"{name}.html")]
    if name not in ("", "index"):
        files.append(output_dir / name / "index.html")
    return [f for f in files if f.exists()]


def lang_switch_html(current: str, links: list[tuple[str, str]]) -> str:
    """Sélecteur de langue (drapeaux) pour le pied de page. links = [(lang, url)]."""
    col, on = "rgba(255,255,255,.75)", "#fff"
    items = []
    for lg, href in links:
        m = LANG_META[lg]
        if lg == current:
            items.append(f'<span style="display:inline-flex;align-items:center;gap:6px;color:{on};font-weight:700">{m["flag"]}{m["label"]}</span>')
        else:
            items.append(f'<a href="{href}" hreflang="{m["hreflang"]}" lang="{m["html"]}" style="display:inline-flex;align-items:center;gap:6px;'
                         f'color:{col};text-decoration:none;margin:0">{m["flag"]}{m["label"]}</a>')
    return ('<!--lang-switch--><div class="lang-switch" style="display:flex;flex-wrap:wrap;justify-content:center;gap:10px 18px;'
            'font-size:13.5px;margin:18px 0 20px">' + "".join(items) + '</div><!--/lang-switch-->')


def _hreflang_tags(alts: dict[str, str]) -> str:
    tags = "".join(f'<link rel="alternate" hreflang="{LANG_META[lg]["hreflang"]}" href="{u}">\n' for lg, u in alts.items())
    xd = alts.get("fr") or alts.get("en")
    if xd:
        tags += f'<link rel="alternate" hreflang="x-default" href="{xd}">\n'
    return tags


def _add_to_sitemap(output_dir: Path, entries: list[tuple[str, str]]) -> None:
    sm = output_dir / "sitemap.xml"
    if not sm.exists():
        return
    xml = sm.read_text(encoding="utf-8")
    xml = re.sub(r"\s*<url><loc>[^<]*/(en|de|es|pt|it)(/[^<]*)?</loc>.*?</url>", "", xml, flags=re.S)
    block = "".join(f"\n  <url><loc>{u}</loc><lastmod>{d}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>"
                    for u, d in entries)
    xml = xml.replace("</urlset>", block + "\n</urlset>", 1)
    sm.write_text(xml, encoding="utf-8")


def generate_en(site: dict, config: dict, site_dir: Path, output_dir: Path) -> None:
    """Génère toutes les langues disponibles (nom conservé pour compatibilité)."""
    langs = [lg for lg in LANG_ORDER if (site_dir / lg / "site.json").exists()]
    if not langs:
        return
    domain = _domain(site, config)
    theme = config.get("theme", {}) or {}
    if not site.get("logo_img"):
        for _n in ("logo.png", "logo.svg", "logo.webp", "logo.jpg"):
            if (site_dir / "public" / _n).exists():
                site = dict(site, logo_img=f"/{_n}")
                break
    img_out = output_dir / "en" / "img"
    img_out.mkdir(parents=True, exist_ok=True)
    env = Environment(loader=FileSystemLoader(str(TPL_DIR)), autoescape=select_autoescape(["html"]))
    env.filters["tojson_safe"] = lambda v: json.dumps(v, ensure_ascii=False).replace("</", "<\\/")

    # ── Passe 1 : chargement et URLs de chaque page dans chaque langue ─────
    L = {}
    urls: dict[str, dict[str, str]] = {}
    noindex_keys: set[str] = set()
    fr_pages: dict[str, str] = {"home": ""}
    missing: list[str] = []
    for lg in langs:
        d = _load_json(site_dir / lg / "site.json")
        d["t"] = {**T_DEFAULT, **(d.get("t") or {})}
        comps = []
        for slug in d.get("comparators", []):
            p = site_dir / lg / "comparators" / f"{slug}.json"
            if not p.exists():
                continue
            c = _load_json(p)
            c["slug"] = slug
            c["key"] = c.get("key") or slug
            c["url"] = f"{domain}/{lg}/{slug}"
            urls.setdefault("c:" + c["key"], {})[lg] = c["url"]
            if c.get("fr_page"):
                fr_pages["c:" + c["key"]] = c["fr_page"]
            comps.append(c)
        d["_comps"] = comps
        urls.setdefault("home", {})[lg] = f"{domain}/{lg}/"
        links = {"home": f"{domain}/{lg}/"}
        for slug, pg in (d.get("pages") or {}).items():
            key = pg.get("key") or slug
            u = f"{domain}/{lg}/{slug}"
            links[PAGE_KEYS.get(key, key)] = u
            pg["_url"], pg["_key"] = u, "p:" + key
            if pg.get("fr_page"):
                fr_pages["p:" + key] = pg["fr_page"]
            if pg.get("noindex"):
                noindex_keys.add("p:" + key)
            else:
                urls.setdefault("p:" + key, {})[lg] = u
        d["_links"] = links
        L[lg] = d

    fr_url_of = {k: _fr_canonical(output_dir, v) for k, v in fr_pages.items()}

    def alternates(key: str) -> dict[str, str]:
        if key in noindex_keys:
            return {}
        alts = {}
        if fr_url_of.get(key):
            alts["fr"] = fr_url_of[key]
        alts.update(urls.get(key, {}))
        return alts

    # ── Passe 2 : rendu ────────────────────────────────────────────────────
    sitemap_entries: list[tuple[str, str]] = []
    written = {lg: 0 for lg in langs}
    for lg in langs:
        d = L[lg]
        lm = LANG_META[lg]
        comps = d["_comps"]
        (output_dir / lg).mkdir(parents=True, exist_ok=True)
        for c in comps:
            for b in c["brands"]:
                src = _find_screenshot(site_dir, b, lg)
                if src:
                    dst = img_out / f"{b['slug']}{src.suffix.lower()}"
                    if not dst.exists() or dst.stat().st_size != src.stat().st_size:
                        shutil.copyfile(src, dst)
                    b["screenshot_url"] = f"/en/img/{dst.name}"
                else:
                    b["screenshot_url"] = ""
                    if lg == "en":
                        missing.append(f"{c['slug']}:{b['slug']}")
                b["domain"] = re.sub(r"^https?://(www\.)?", "", b.get("url", "")).split("/")[0]
            c["ld_items"] = []
            for i, b in enumerate(c["brands"], 1):
                app = {"@type": "SoftwareApplication", "name": b["name"], "url": b["url"],
                       "applicationCategory": "BusinessApplication", "operatingSystem": "Web",
                       "description": b["summary"],
                       "review": {"@type": "Review", "author": {"@type": "Person", "name": d["author"]["name"]},
                                  "reviewRating": {"@type": "Rating", "ratingValue": b["rating"], "bestRating": 5, "worstRating": 1}}}
                if isinstance(b.get("price_value"), (int, float)):
                    app["offers"] = {"@type": "Offer", "price": b["price_value"], "priceCurrency": b.get("currency") or d["t"]["currency"]}
                if b.get("screenshot_url"):
                    app["image"] = domain + b["screenshot_url"]
                c["ld_items"].append({"@type": "ListItem", "position": i, "item": app})
            c.setdefault("updated", d.get("updated"))
            c["updated_label"] = _date_label(lg, c["updated"])
        order = d.get("theme_order") or []
        names = order + [c.get("theme", "More") for c in comps if c.get("theme", "More") not in order]
        themes = [(n, [c for c in comps if c.get("theme", "More") == n]) for n in dict.fromkeys(names)]
        themes = [(n, l) for n, l in themes if l]
        base = {"themes": themes, "site": site, "theme": theme, "en": d, "cp": d.get("copy", {}), "t": d["t"], "lm": lm, "L": d["_links"],
                "domain": domain, "comparators": comps, "year": date.today().year,
                "build_date": date.today().isoformat(), "contact_form_key": site.get("contact_form_key", "")}

        def write(rel: str, tpl: str, page_url: str, key: str, extra: dict) -> None:
            noindex = extra.get("noindex", False)
            alts = {} if noindex else alternates(key)
            if alts and lg not in alts:
                alts[lg] = page_url
            if noindex:
                sw_links = [("fr", f"{domain}/")] + [(o, urls["home"][o]) for o in langs]
            else:
                sw_links = [("fr", fr_url_of.get(key) or f"{domain}/")] + [(o, alts.get(o) or urls["home"][o]) for o in langs]
            ctx = dict(base, page_url=page_url, fr_url=(None if noindex else fr_url_of.get(key)),
                       alternates=[(LANG_META[o]["hreflang"], u) for o, u in alts.items()] if len(alts) > 1 else [],
                       x_default=(alts.get("fr") or alts.get("en")) if len(alts) > 1 else None,
                       alt_locales=[LANG_META[o]["locale"] for o in alts if o != lg],
                       lang_switch=lang_switch_html(lg, sw_links), **extra)
            html = env.get_template(tpl).render(**ctx)
            dst = output_dir / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_text(html, encoding="utf-8")
            written[lg] += 1
            if not noindex:
                sitemap_entries.append((page_url, extra.get("updated") or base["build_date"]))

        write(f"{lg}/index.html", "home.html.j2", urls["home"][lg], "home", {"updated": d.get("updated")})
        for c in comps:
            write(f"{lg}/{c['slug']}.html", "comparator.html.j2", c["url"], "c:" + c["key"], {"c": c, "updated": c.get("updated")})
        for slug, pg in (d.get("pages") or {}).items():
            write(f"{lg}/{slug}.html", f"page-{pg.get('kind', 'text')}.html.j2", pg["_url"], pg["_key"],
                  {"pg": pg, "page_key": slug, "noindex": pg.get("noindex", False), "updated": d.get("updated")})

    # ── Pages FR : hreflang + sélecteur de langue ──────────────────────────
    fr_alts: dict[str, dict[str, str]] = {}
    for key, page in fr_pages.items():
        fu = fr_url_of.get(key)
        alts = alternates(key) if fu else {}
        ok = len(alts) >= 2
        if ok:
            fr_alts[fu] = alts
        for f in _fr_files(output_dir, page):
            html = f.read_text(encoding="utf-8")
            new = re.sub(r'<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n?', "", html)
            if ok:
                new = new.replace("</head>", _hreflang_tags(alts) + "</head>", 1)
            if new != html:
                f.write_text(new, encoding="utf-8")
    n_sw = 0
    homes = [(o, urls["home"][o]) for o in langs]
    for f in output_dir.rglob("*.html"):
        rel = f.relative_to(output_dir).as_posix()
        if rel.split("/")[0] in LANG_META:
            continue
        html = f.read_text(encoding="utf-8", errors="ignore")
        if "</footer>" not in html:
            continue
        m = re.search(r'<link rel="canonical" href="([^"]+)"', html)
        cu = m.group(1) if m else f"{domain}/"
        alts = fr_alts.get(cu, {})
        sw = lang_switch_html("fr", [("fr", cu)] + [(o, alts.get(o) or h) for o, h in homes])
        html = re.sub(r"<!--lang-switch-->.*?<!--/lang-switch-->", "", html, flags=re.S)
        i = html.rfind("</footer>")
        j = html.rfind('<div class="footer-bottom"', 0, i)
        pos = j if j != -1 else i
        f.write_text(html[:pos] + sw + html[pos:], encoding="utf-8")
        n_sw += 1

    _add_to_sitemap(output_dir, sitemap_entries)
    print(f"  🌍 Sélecteur de langue ajouté au pied de {n_sw} page(s) FR")
    for lg in langs:
        print(f"  🌍 Section {lg.upper()} : {written[lg]} page(s), {len(L[lg]['_comps'])} comparatif(s)")
    if missing:
        print(f"  🌍 Captures manquantes : {len(missing)} (déposer <lang>/screenshots/<marque>.png)")

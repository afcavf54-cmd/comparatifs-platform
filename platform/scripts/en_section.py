"""Section anglaise (/en/) des sites comparateurs — test marché US.

Contenu : platform/sites/<site>/en/site.json + en/comparators/<slug>.json
Gabarits : platform/templates/en/*.html.j2
Sortie   : output/en/... (pages « jolies » : /en/best-crm-software -> en/best-crm-software.html)

SEO : canonical, hreflang réciproques FR <-> EN (uniquement quand la page FR
existe dans l'output), x-default = FR, og:locale en_US, JSON-LD (ItemList,
SoftwareApplication, FAQPage, BreadcrumbList, Organization), URLs ajoutées au
sitemap.xml du site.

Captures d'écran : réutilise celles des classements FR (public/screenshots du
site, puis platform/schemas/images/classement-saas). Une capture ajoutée à la
main dans platform/sites/<site>/en/screenshots/<brand-slug>.png|jpg|webp est
prioritaire.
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


def _domain(site: dict, config: dict) -> str:
    raw = (site.get("domain") or "").rstrip("/")
    bare = re.sub(r"^https?://(www\.)?", "", raw)
    pref = site.get("www_preference") or (config.get("site", {}) or {}).get("www_preference", "www")
    return f"https://{bare}" if pref == "naked" else f"https://www.{bare}"


def _load_json(p: Path):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def _find_screenshot(site_dir: Path, brand: dict) -> Path | None:
    slug = brand["slug"]
    # 1) capture ajoutée à la main pour la version EN
    for ext in IMG_EXTS:
        p = site_dir / "en" / "screenshots" / f"{slug}.{ext}"
        if p.exists():
            return p
    if brand.get("shot") == "":            # pas de capture FR réutilisable (homonyme trompeur)
        return None
    cands = [brand["shot"]] if brand.get("shot") else [slug]
    dirs = [site_dir / "public" / "screenshots", site_dir / "public", SCHEMA_IMGS]
    for cand in cands:
        for d in dirs:
            if not d.exists():
                continue
            for ext in IMG_EXTS:                       # nom exact : <cand>-screenshot.ext
                p = d / f"{cand}-screenshot.{ext}"
                if p.exists():
                    return p
        if brand.get("shot"):
            continue
        for d in dirs:                                 # préfixe : <slug>-<catégorie FR>-screenshot.ext
            if not d.exists():
                continue
            hits = sorted(x for x in d.glob(f"{cand}-*-screenshot.*") if x.suffix[1:].lower() in IMG_EXTS)
            if hits:
                return hits[0]
    return None


def _fr_canonical(output_dir: Path, fr_page: str) -> str | None:
    """URL canonique de la page FR si elle est bien générée (sinon pas de hreflang)."""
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


def _inject_fr_hreflang(output_dir: Path, fr_page: str, fr_url: str, en_url: str) -> None:
    name = fr_page.strip("/")
    files = [output_dir / ("index.html" if name in ("", "index") else f"{name}.html")]
    if name not in ("", "index"):
        files.append(output_dir / name / "index.html")
    tag = (f'<link rel="alternate" hreflang="fr" href="{fr_url}">\n'
           f'<link rel="alternate" hreflang="en" href="{en_url}">\n'
           f'<link rel="alternate" hreflang="x-default" href="{fr_url}">\n')
    for f in files:
        if not f.exists():
            continue
        html = f.read_text(encoding="utf-8")
        html = re.sub(r'<link rel="alternate" hreflang="[^"]+" href="[^"]*">\n?', "", html)
        html = html.replace("</head>", tag + "</head>", 1)
        f.write_text(html, encoding="utf-8")


FLAG_FR = ('<svg width="18" height="12" viewBox="0 0 3 2" aria-hidden="true" style="vertical-align:-1px;border-radius:2px">'
           '<rect width="1" height="2" fill="#002395"/><rect x="1" width="1" height="2" fill="#fff"/>'
           '<rect x="2" width="1" height="2" fill="#ED2939"/></svg>')
FLAG_US = ('<svg width="18" height="12" viewBox="0 0 19 10" aria-hidden="true" style="vertical-align:-1px;border-radius:2px">'
           '<rect width="19" height="10" fill="#B22234"/>'
           + "".join(f'<rect y="{y}" width="19" height="0.77" fill="#fff"/>' for y in (0.77, 2.31, 3.85, 5.38, 6.92, 8.46))
           + '<rect width="7.6" height="5.38" fill="#3C3B6E"/></svg>')


def lang_switch_html(current: str, fr_href: str, en_href: str, dark: bool = True) -> str:
    """Petit sélecteur de langue (drapeaux) pour le pied de page."""
    col = "rgba(255,255,255,.75)" if dark else "#334155"
    on = "#fff" if dark else "#0F172A"
    def item(code, flag, label, href, lang):
        if code == current:
            return f'<span style="display:inline-flex;align-items:center;gap:6px;color:{on};font-weight:700">{flag}{label}</span>'
        return (f'<a href="{href}" hreflang="{lang}" lang="{lang}" style="display:inline-flex;align-items:center;gap:6px;'
                f'color:{col};text-decoration:none">{flag}{label}</a>')
    return ('<!--lang-switch--><div class="lang-switch" style="display:flex;justify-content:center;gap:18px;'
            'font-size:13.5px;margin:18px 0 20px">'
            + item("fr", FLAG_FR, "Français", fr_href, "fr") + item("en", FLAG_US, "English", en_href, "en")
            + '</div><!--/lang-switch-->')


def _inject_fr_lang_switch(output_dir: Path, fr_to_en: dict[str, str], en_home: str) -> int:
    """Ajoute le sélecteur FR/EN dans le pied de page de toutes les pages FR."""
    n = 0
    for f in output_dir.rglob("*.html"):
        rel = f.relative_to(output_dir).as_posix()
        if rel.startswith("en/"):
            continue
        html = f.read_text(encoding="utf-8", errors="ignore")
        if "</footer>" not in html:
            continue
        m = re.search(r'<link rel="canonical" href="([^"]+)"', html)
        en_href = fr_to_en.get(m.group(1)) if m else None
        sw = lang_switch_html("fr", m.group(1) if m else "/", en_href or en_home)
        html = re.sub(r"<!--lang-switch-->.*?<!--/lang-switch-->", "", html, flags=re.S)
        i = html.rfind("</footer>")
        j = html.rfind('<div class="footer-bottom"', 0, i)
        pos = j if j != -1 else i
        html = html[:pos] + sw + html[pos:]
        f.write_text(html, encoding="utf-8")
        n += 1
    return n


def _add_to_sitemap(output_dir: Path, entries: list[tuple[str, str]]) -> None:
    sm = output_dir / "sitemap.xml"
    if not sm.exists() or not entries:
        return
    xml = sm.read_text(encoding="utf-8")
    xml = re.sub(r"\s*<url><loc>[^<]*/en(/[^<]*)?</loc>.*?</url>", "", xml, flags=re.S)
    block = "".join(f"\n  <url><loc>{u}</loc><lastmod>{d}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>"
                    for u, d in entries)
    xml = xml.replace("</urlset>", block + "\n</urlset>", 1)
    sm.write_text(xml, encoding="utf-8")


def generate_en(site: dict, config: dict, site_dir: Path, output_dir: Path) -> None:
    en_dir = site_dir / "en"
    if not (en_dir / "site.json").exists():
        return
    data = _load_json(en_dir / "site.json")
    domain = _domain(site, config)
    theme = config.get("theme", {}) or {}
    out = output_dir / "en"
    img_out = out / "img"
    out.mkdir(parents=True, exist_ok=True)
    img_out.mkdir(parents=True, exist_ok=True)

    env = Environment(loader=FileSystemLoader(str(TPL_DIR)), autoescape=select_autoescape(["html"]))
    env.filters["tojson_safe"] = lambda v: json.dumps(v, ensure_ascii=False).replace("</", "<\\/")

    # ── Comparatifs ────────────────────────────────────────────────────────
    comps = []
    for slug in data.get("comparators", []):
        p = en_dir / "comparators" / f"{slug}.json"
        if p.exists():
            c = _load_json(p)
            c["slug"] = slug
            comps.append(c)

    missing_shots: list[str] = []
    for c in comps:
        for b in c["brands"]:
            src = _find_screenshot(site_dir, b)
            if src:
                dst = img_out / f"{b['slug']}{src.suffix.lower()}"
                if not dst.exists() or dst.stat().st_size != src.stat().st_size:
                    shutil.copyfile(src, dst)
                b["screenshot_url"] = f"/en/img/{dst.name}"
            else:
                b["screenshot_url"] = ""
                missing_shots.append(f"{c['slug']}:{b['slug']}")
            b["domain"] = re.sub(r"^https?://(www\.)?", "", b.get("url", "")).split("/")[0]
        c["ld_items"] = []
        for i, b in enumerate(c["brands"], 1):
            app = {"@type": "SoftwareApplication", "name": b["name"], "url": b["url"],
                   "applicationCategory": "BusinessApplication", "operatingSystem": "Web",
                   "description": b["summary"],
                   "review": {"@type": "Review", "author": {"@type": "Person", "name": data["author"]["name"]},
                              "reviewRating": {"@type": "Rating", "ratingValue": b["rating"], "bestRating": 5, "worstRating": 1}}}
            if isinstance(b.get("price_value"), (int, float)):
                app["offers"] = {"@type": "Offer", "price": b["price_value"], "priceCurrency": "USD"}
            if b.get("screenshot_url"):
                app["image"] = domain + b["screenshot_url"]
            c["ld_items"].append({"@type": "ListItem", "position": i, "item": app})
        c.setdefault("updated", data.get("updated"))
        c["updated_label"] = date.fromisoformat(c["updated"]).strftime("%B %-d, %Y")

    if not site.get("logo_img"):
        for _n in ("logo.png", "logo.svg", "logo.webp", "logo.jpg"):
            if (site_dir / "public" / _n).exists():
                site = dict(site, logo_img=f"/{_n}")
                break
    order = data.get("theme_order") or []
    names = order + [c.get("theme", "More") for c in comps if c.get("theme", "More") not in order]
    themes = [(n, [c for c in comps if c.get("theme", "More") == n]) for n in dict.fromkeys(names)]
    themes = [(n, l) for n, l in themes if l]
    ctx_base = {
        "themes": themes,
        "site": site, "theme": theme, "en": data, "domain": domain,
        "comparators": comps, "year": date.today().year,
        "build_date": date.today().isoformat(),
        "contact_form_key": site.get("contact_form_key", ""),
    }

    sitemap_entries: list[tuple[str, str]] = []
    fr_to_en: dict[str, str] = {}
    pages_written = 0

    def write(rel: str, tpl: str, page_url: str, fr_page: str | None, extra: dict) -> None:
        nonlocal pages_written
        fr_url = _fr_canonical(output_dir, fr_page) if (fr_page is not None and not extra.get("noindex")) else None
        ctx = dict(ctx_base, page_url=page_url, fr_url=fr_url,
                   lang_switch=lang_switch_html("en", fr_url or f"{domain}/", page_url), **extra)
        html = env.get_template(tpl).render(**ctx)
        dst = output_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        dst.write_text(html, encoding="utf-8")
        pages_written += 1
        if not extra.get("noindex"):
            sitemap_entries.append((page_url, extra.get("updated") or ctx_base["build_date"]))
        if fr_url:
            _inject_fr_hreflang(output_dir, fr_page, fr_url, page_url)
            fr_to_en[fr_url] = page_url

    write("en/index.html", "home.html.j2", f"{domain}/en/", "", {"updated": data.get("updated")})
    for c in comps:
        write(f"en/{c['slug']}.html", "comparator.html.j2", f"{domain}/en/{c['slug']}",
              c.get("fr_page"), {"c": c, "updated": c.get("updated")})
    for key, pg in (data.get("pages") or {}).items():
        write(f"en/{key}.html", f"page-{pg.get('kind', 'text')}.html.j2", f"{domain}/en/{key}",
              pg.get("fr_page"), {"pg": pg, "page_key": key, "noindex": pg.get("noindex", False),
                                  "updated": data.get("updated")})

    _add_to_sitemap(output_dir, sitemap_entries)
    n_sw = _inject_fr_lang_switch(output_dir, fr_to_en, f"{domain}/en/")
    print(f"  🇺🇸 Sélecteur de langue FR/EN ajouté au pied de {n_sw} page(s) FR")
    print(f"  🇺🇸 Section EN : {pages_written} page(s), {len(comps)} comparatif(s)")
    if missing_shots:
        print(f"  🇺🇸 Captures EN manquantes ({len(missing_shots)}) : {', '.join(missing_shots)}")

"""CIRCABC 'TARIC and Quota Data & Information' kütüphanesini keşfeder (geçici)."""
import html, re, sys, urllib.parse, urllib.request

BASE = "https://circabc.europa.eu/webdav/CircaBC/Taxation%20%26%20Customs%20Union/Taric%20and%20Quota%20Data%20%26%20Information/Library"

def ls(url):
    with urllib.request.urlopen(url, timeout=60) as r:
        body = r.read().decode("utf-8", "replace")
    rows = re.findall(r'<a href="([^"]+)">([^<]+)</a>\s*</td>\s*<td[^>]*>([^<]*)</td>\s*<td[^>]*>([^<]*)</td>\s*<td[^>]*>([^<]*)</td>', body)
    if not rows:
        rows = [(h, t, "", "", "") for h, t in re.findall(r'<a href="([^"]+)">([^<]+)</a>', body)]
    return [(urllib.parse.urljoin(url + "/", h), html.unescape(t).strip(), s, ty, m) for h, t, s, ty, m in rows if "Up a level" not in t]

def walk(url, depth, maxdepth):
    try:
        items = ls(url)
    except Exception as e:
        print("  " * depth + f"!! {e}")
        return
    for href, name, size, typ, mod in items[:80]:
        print("  " * depth + f"- {name} | {size} | {typ} | {mod}")
        if not size and depth < maxdepth and not re.search(r"\.(xlsx|xls|zip|pdf|docx|json|csv)$", name, re.I):
            walk(href, depth + 1, maxdepth)

walk(BASE, 0, int(sys.argv[1]) if len(sys.argv) > 1 else 3)

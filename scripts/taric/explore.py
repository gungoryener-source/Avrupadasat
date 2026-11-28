"""CIRCABC erişim yollarını dener (geçici keşif)."""
import json, urllib.request

G = "0e5f18c2-4b2f-42e9-aed4-dfe50ae1263b"
URLS = [
    "https://circabc.europa.eu/webdav/CircaBC/Taxation%20%26%20Customs%20Union/Taric%20and%20Quota%20Data%20%26%20Information",
    f"https://circabc.europa.eu/service/circabc/groups/{G}?guest=true",
    f"https://circabc.europa.eu/service/circabc/groups/{G}",
    f"https://circabc.europa.eu/service/circabc/nodes/{G}?guest=true",
    f"https://circabc.europa.eu/service/circabc/nodes/{G}/children?guest=true&language=en&limit=50&page=1",
]

def get(u):
    req = urllib.request.Request(u, headers={"Accept": "application/json, text/html", "User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return r.status, r.headers.get("content-type"), r.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return e.code, e.headers.get("content-type"), e.read().decode("utf-8", "replace")
    except Exception as e:
        return None, None, str(e)

for u in URLS:
    s, ct, b = get(u)
    print(f"\n=== {u}\n{s} {ct}\n{b[:1500]}")

"""CIRCABC TARIC kütüphanesini misafir REST erişimiyle dolaşır (geçici keşif)."""
import json, re, sys, urllib.request

S = "https://circabc.europa.eu/service/circabc"
G = "0e5f18c2-4b2f-42e9-aed4-dfe50ae1263b"

def get(path):
    req = urllib.request.Request(f"{S}/{path}", headers={"Accept": "application/json", "User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode("utf-8", "replace"))

g = get(f"groups/{G}?guest=true")
print("group keys:", [k for k in g.keys()])
lib = g.get("libraryId")
print("libraryId:", lib)

def children(nid):
    out, page = [], 1
    while True:
        d = get(f"nodes/{nid}/children?guest=true&language=en&limit=100&page={page}&order=modified_DESC&folderOnly=false&fileOnly=false")
        items = d.get("data", d if isinstance(d, list) else [])
        out += items
        total = d.get("total", len(out)) if isinstance(d, dict) else len(out)
        if len(out) >= total or not items:
            return out
        page += 1

def show(n, depth):
    p = n.get("properties", {})
    size = p.get("size") or n.get("size") or ""
    print("  " * depth + f"- {n.get('name')} [{n.get('id')}] {n.get('type','').split('}')[-1]} {size} {p.get('modified','')}")

def walk(nid, depth, maxdepth, maxitems):
    try:
        kids = children(nid)
    except Exception as e:
        print("  " * depth + f"!! {e}"); return
    for n in kids[:maxitems]:
        show(n, depth)
        if "folder" in n.get("type", "") and depth < maxdepth:
            walk(n["id"], depth + 1, maxdepth, maxitems)
    if len(kids) > maxitems:
        print("  " * depth + f"... (+{len(kids) - maxitems})")

def probe(path):
    try:
        d = get(path)
        print("OK", path, json.dumps(d)[:1200])
        return True
    except Exception as e:
        print("XX", path, e)
        return False

for p in [
    f"spaces/{lib}/children?guest=true&language=en&limit=50&page=1&order=modified_DESC&folderOnly=false&fileOnly=false",
    f"spaces/{lib}/children?guest=true",
    f"nodes/{lib}?guest=true",
    f"spaces/{lib}?guest=true",
    f"spaces/{lib}/files?guest=true",
    f"spaces/{lib}/folders?guest=true",
]:
    probe(p)

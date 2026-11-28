"""Kasım 2026 TARIC dosyalarını indirir ve yapılarını yazdırır (geçici keşif)."""
import io, json, sys, urllib.request
import openpyxl

S = "https://circabc.europa.eu/service/circabc"
NOV = "e8082cdc-fa7f-4adb-882b-f0039bbe7a98"

def get(url, accept="application/json"):
    req = urllib.request.Request(url, headers={"Accept": accept, "User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return r.status, r.headers.get("content-type"), r.read()

_, _, b = get(f"{S}/spaces/{NOV}/children?guest=true&language=en&limit=100&page=1&order=modified_DESC&folderOnly=false&fileOnly=false")
files = {n["name"]: n["id"] for n in json.loads(b)["data"]}
for n, i in files.items():
    print("FILE", n, i)

def download(fid, name):
    for u in [
        f"https://circabc.europa.eu/rest/download/{fid}",
        f"https://circabc.europa.eu/d/a/workspace/SpacesStore/{fid}/{urllib.parse.quote(name)}",
        f"{S}/files/{fid}/content?guest=true",
    ]:
        try:
            s, ct, data = get(u, "*/*")
            print("DL", u, s, ct, len(data), data[:4])
            if data[:2] == b"PK":
                return data
        except Exception as e:
            print("DLX", u, e)
    return None

import urllib.parse
wanted = ["Duties Import 01-99.xlsx", "Nomenclature EN.xlsx", "Measure conditions.xlsx",
          "Certificates.xlsx", "Box 44 codes of the SAD.xlsx", "Geographical areas composition.xlsx",
          "Geographical areas description.xlsx", "Declarable codes.xlsx", "Measure exclusions.xlsx"]
for w in wanted:
    name = next((n for n in files if n.lower().startswith(w.lower().split(".")[0][:14].lower())), None)
    if not name:
        print("\nYOK", w); continue
    data = download(files[name], name)
    if not data:
        continue
    wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    print(f"\n##### {name} sheets={wb.sheetnames}")
    ws = wb[wb.sheetnames[0]]
    tr_hits = 0
    for i, row in enumerate(ws.iter_rows(values_only=True)):
        if i < 6:
            print("ROW", i, row)
        if "Duties" in name or "conditions" in name or "exclusions" in name:
            txt = " | ".join("" if c is None else str(c) for c in row)
            if ("6302100000" in txt or "6302 10 00 00" in txt) and tr_hits < 25:
                print("6302", txt[:400]); tr_hits += 1
        if "composition" in name:
            txt = " | ".join("" if c is None else str(c) for c in row)
            if "| TR |" in f"| {txt} |" or "Türk" in txt or "Turkey" in txt or "Türkiye" in txt:
                if tr_hits < 40:
                    print("TRGRP", txt[:300]); tr_hits += 1
    print("ROWS", ws.max_row)

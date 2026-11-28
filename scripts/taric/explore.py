"""Türkiye (TR) önlemlerini ve ülke gruplarını inceler (geçici keşif)."""
import collections, io, urllib.request
import openpyxl

def dl(fid):
    req = urllib.request.Request(f"https://circabc.europa.eu/rest/download/{fid}", headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=300) as r:
        return openpyxl.load_workbook(io.BytesIO(r.read()), read_only=True, data_only=True).active

comp = None  # dl("e8a814f1-7ca2-4c0b-a34a-b8d82d0eeeeb")
rows = [("h",)]
print("COMP HEADER", rows[0])
tr_groups = {"1005","1008","1011","1014","1016","2400","2500","5001","5005","5008","5009"}
for r in []:
    t = " | ".join("" if c is None else str(c) for c in r)
    if "| TR |" in f"| {t} |":
        tr_groups.add(r[0])
        print("TRGRP", t[:260])
print("TR groups:", sorted(map(str, tr_groups)))

duties = dl("d0b85541-ed40-4f11-81c3-d245b15adc1d")
hdr = None
by_type = collections.Counter()
samples = collections.defaultdict(list)
for i, r in enumerate(duties.iter_rows(values_only=True)):
    if i == 0:
        hdr = r; continue
    origin = str(r[10])
    if origin == "TR" or origin in tr_groups:
        by_type[(origin, r[11], r[7])] += 1
        if len(samples[(origin, r[11])]) < 4:
            samples[(origin, r[11])].append(r)
    code = str(r[0])
    if code in ("6300000000", "6302000000", "6302100000", "6302210000", "6302219000") and origin in ({"TR", "1011"} | tr_groups):
        print("ANC", r)
print("\nTR/TR-group measure types:")
for k, v in by_type.most_common(40):
    print("TYPE", k, v)
for k, v in samples.items():
    for r in v:
        print("SAMPLE", k, r)

cond = dl("dcf72a54-9a49-4d57-b8fa-a641e889faf9")
n = 0
for i, r in enumerate(cond.iter_rows(values_only=True)):
    if i and str(r[5]) == "TR" and n < 25:
        print("COND", r); n += 1

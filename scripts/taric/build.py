"""
TARIC aylık verisini (Avrupa Komisyonu, CIRCABC "TARIC and Quota data and information")
Türkiye menşeli ithalat sorguları için sıkıştırılmış JSON dosyalarına dönüştürür.

Kaynak: https://circabc.europa.eu/ui/group/0e5f18c2-4b2f-42e9-aed4-dfe50ae1263b
Yeniden kullanım: Komisyon Kararı 2011/833/EU (kaynak belirtilerek ticari/ticari olmayan kullanım serbest).

Çıktı (apps/web/data/taric):
  meta.json            kaynak klasör, veri ayı, üretim tarihi, Türkiye'yi kapsayan ülke grupları
  types.json           önlem türü kodu -> İngilizce ad
  geo.json             menşe kodu -> İngilizce ad (kullanılanlar)
  certs.json           belge kodu (ör. C644) -> İngilizce açıklama (başvurulanlar)
  ch/NN.json           fasıl NN: {"n": nomenklatür satırları, "m": önlemler}
"""
import datetime as dt
import io
import json
import os
import re
import sys
import time
import urllib.request

import openpyxl

SVC = "https://circabc.europa.eu/service/circabc"
GROUP = "0e5f18c2-4b2f-42e9-aed4-dfe50ae1263b"
UA = {"User-Agent": "Mozilla/5.0 (compatible; avrupadasat-taric-sync/1.0)"}
OUT = sys.argv[1] if len(sys.argv) > 1 else "apps/web/data/taric"
TODAY = dt.date.today()
HORIZON = TODAY + dt.timedelta(days=366)

FILES = {
    "duties": "Duties Import 01-99",
    "nomen": "Nomenclature EN",
    "decl": "Declarable codes",
    "excl": "Measure exclusions",
    "comp": "Geographical areas composition",
    "geo": "Geographical areas description",
    "certs": "Box 44 codes of the SAD",
}


def fetch(url, accept, timeout):
    """CIRCABC zaman zaman bağlantıyı yanıtsız kapatır: artan beklemeyle 5 deneme"""
    last = None
    for attempt in range(5):
        try:
            req = urllib.request.Request(url, headers={**UA, "Accept": accept})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001 — ağ hataları yeniden denenir
            last = e
            print(f"  yeniden deneme {attempt + 1}: {e}", flush=True)
            time.sleep(5 * (attempt + 1))
    raise SystemExit(f"İndirilemedi: {url}: {last}")


def get_json(path):
    return json.loads(fetch(f"{SVC}/{path}", "application/json", 120).decode("utf-8"))


def children(node):
    q = "guest=true&language=en&limit=200&page=1&order=modified_DESC&folderOnly=false&fileOnly=false"
    return get_json(f"spaces/{node}/children?{q}")["data"]


def latest_folder():
    """Library > TARIC data > <en yeni yıl> > <tüm dosyaları içeren en yeni ay>"""
    lib = get_json(f"groups/{GROUP}?guest=true")["libraryId"]
    data = next(n for n in children(lib) if n["name"].strip().lower() == "taric data")
    years = sorted((n for n in children(data["id"]) if re.fullmatch(r"\d{4}", n["name"].strip())),
                   key=lambda n: n["name"], reverse=True)
    for y in years:
        months = sorted((n for n in children(y["id"]) if re.match(r"\d{1,2}\b", n["name"].strip())),
                        key=lambda n: int(re.match(r"\d+", n["name"].strip()).group()), reverse=True)
        for m in months:
            files = {f["name"].rsplit(".", 1)[0].strip(): f["id"] for f in children(m["id"])
                     if f["name"].lower().endswith(".xlsx")}
            if all(name in files for name in FILES.values()):
                return f'{y["name"].strip()}/{m["name"].strip()}', files
    raise SystemExit("TARIC veri klasörü bulunamadı")


def sheet(fid):
    data = fetch(f"https://circabc.europa.eu/rest/download/{fid}", "*/*", 600)
    if data[:2] != b"PK":
        raise SystemExit(f"Beklenmeyen dosya içeriği: {fid}")
    ws = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True).active
    rows = ws.iter_rows(values_only=True)
    header = [str(h).strip() if h is not None else "" for h in next(rows)]
    for r in rows:
        yield dict(zip(header, r))


def d(v):
    if v is None or v == "":
        return None
    if isinstance(v, (dt.date, dt.datetime)):
        return v.date() if isinstance(v, dt.datetime) else v
    t = str(v).strip()
    for fmt in ("%d-%m-%Y", "%d%m%Y", "%Y-%m-%d", "%d/%m/%Y", "%d.%m.%Y"):
        try:
            return dt.datetime.strptime(t, fmt).date()
        except ValueError:
            pass
    raise SystemExit(f"Tanınmayan tarih biçimi: {t!r}")


def s(v):
    return "" if v is None else str(v).strip()


def active(start, end):
    a, b = d(start), d(end)
    return (b is None or b >= TODAY) and (a is None or a <= HORIZON)


def main():
    folder, files = latest_folder()
    print("Kaynak klasör:", folder)
    fid = {k: files[v] for k, v in FILES.items()}

    # Türkiye'yi bugün kapsayan ülke grupları
    groups = {"TR"}
    for r in sheet(fid["comp"]):
        group_end = d(r.get("End date"))
        if s(r.get("Member country")) == "TR" and active(r.get("Mbship start date"), r.get("Mbship end date")) \
                and (group_end is None or group_end >= TODAY):
            groups.add(s(r.get("Country group")))
    print("TR kapsayan gruplar:", sorted(groups))

    # Türkiye'nin hariç tutulduğu önlemler
    excluded = set()
    for r in sheet(fid["excl"]):
        if s(r.get("Excluded country")) == "TR":
            excluded.add((s(r.get("Goods code")), s(r.get("Origin code")), s(r.get("Meas. type code")),
                          s(r.get("Add code")), s(r.get("Order No.")), s(r.get("Start date"))))

    types, used_geo, cert_refs = {}, set(), set()
    chapters = {}
    n_meas = 0
    for r in sheet(fid["duties"]):
        origin = s(r.get("Origin code"))
        if origin not in groups or not active(r.get("Start date"), r.get("End date")):
            continue
        code = s(r.get("Goods code"))
        key = (code, origin, s(r.get("Meas. type code")), s(r.get("Add code")), s(r.get("Order No.")),
               s(r.get("Start date")))
        if key in excluded:
            continue
        t = s(r.get("Meas. type code"))
        types[t] = s(r.get("Measure type"))
        used_geo.add(origin)
        duty = s(r.get("Duty"))
        for a, b in re.findall(r"cert:\s*([A-Z0-9])-(\w{3})", duty):
            cert_refs.add(a + b)
        start, end = d(r.get("Start date")), d(r.get("End date"))
        chapters.setdefault(code[:2], {"n": [], "m": []})["m"].append([
            code, origin, t, duty, start.isoformat() if start else None, end.isoformat() if end else None,
            s(r.get("Order No.")) or None, s(r.get("Add code")) or None, s(r.get("Legal base")) or None,
        ])
        n_meas += 1

    leaf = {}
    for r in sheet(fid["decl"]):
        if active(r.get("Start date"), r.get("End date")):
            leaf[s(r.get("Goods code"))] = s(r.get("IS_LEAF")) == "1"

    n_nom = 0
    for r in sheet(fid["nomen"]):
        if not active(r.get("Start date"), r.get("End date")) or d(r.get("Start date")) > TODAY:
            continue
        full = s(r.get("Goods code"))
        code, suffix = full[:10], full[11:13] or "80"
        hier = int(r.get("Hier. Pos.") or 10)
        dashes = s(r.get("Indent")).count("-")
        depth = 0 if hier <= 2 else 1 + dashes
        desc = re.sub(r"!\d!|!o!|!x!|\|", " ", s(r.get("Description")))
        desc = re.sub(r"\s+", " ", desc).strip()
        chapters.setdefault(code[:2], {"n": [], "m": []})["n"].append(
            [code, suffix, depth, 1 if leaf.get(full) else 0, desc])
        n_nom += 1

    geo = {}
    for r in sheet(fid["geo"]):
        c = s(r.get("Or./Dest."))
        if c in used_geo and s(r.get("Language")) == "EN" and active(r.get("Start date"), r.get("End date")):
            geo[c] = s(r.get("Description"))

    certs = {}
    for r in sheet(fid["certs"]):
        c = s(r.get("Certificate code"))
        if c in cert_refs and s(r.get("Language")) == "EN" and active(r.get("Start date"), r.get("End date")):
            certs[c] = re.sub(r"\s+", " ", s(r.get("Description")))

    os.makedirs(os.path.join(OUT, "ch"), exist_ok=True)
    for f in os.listdir(os.path.join(OUT, "ch")):
        os.remove(os.path.join(OUT, "ch", f))
    for ch, v in sorted(chapters.items()):
        v["n"].sort(key=lambda x: (x[0], x[1]))
        v["m"].sort(key=lambda x: (x[0], x[2], x[1], x[4] or "", x[6] or "", x[7] or ""))
        with open(os.path.join(OUT, "ch", f"{ch}.json"), "w", encoding="utf-8") as fh:
            json.dump(v, fh, ensure_ascii=False, separators=(",", ":"))
            fh.write("\n")

    def dump(name, obj):
        with open(os.path.join(OUT, name), "w", encoding="utf-8") as fh:
            json.dump(obj, fh, ensure_ascii=False, indent=1, sort_keys=True)
            fh.write("\n")

    dump("types.json", types)
    dump("geo.json", geo)
    dump("certs.json", certs)
    dump("meta.json", {
        "source": "European Commission, TARIC (CIRCABC: TARIC and Quota data and information)",
        "sourceUrl": f"https://circabc.europa.eu/ui/group/{GROUP}",
        "licence": "Commission Decision 2011/833/EU",
        "folder": folder,
        "builtOn": TODAY.isoformat(),
        "origin": "TR",
        "originGroups": sorted(groups),
        "counts": {"measures": n_meas, "nomenclature": n_nom, "chapters": len(chapters)},
    })
    print(f"Önlem: {n_meas}, nomenklatür: {n_nom}, fasıl: {len(chapters)}, belge: {len(certs)}")


if __name__ == "__main__":
    main()

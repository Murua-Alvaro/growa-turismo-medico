"""Build the Growa services directory from a Sinaloa DENUE CSV ZIP.

The checked-in data uses the May 2026 release:
https://www.inegi.org.mx/contenidos/masiva/denue/2026_05/denue_25_0526_csv.zip

The three AGEB groups reproduce mapa-denue-mazatlan's zone definitions.
Reforma uses the recorded settlement name and takes precedence over Centro,
since some Reforma establishments share Centro's AGEBs.

Usage: python scripts/build_marketplace_services.py DENUE.zip 2026-05 static/marketplace-services.json
"""

import argparse
import csv
import io
import json
import re
from collections import Counter
from pathlib import Path
from zipfile import ZipFile

AREA_AGEBS = {
    "zona-dorada": {"1461", "1457", "2506", "075A"},
    "cerritos": {"1067"},
    "centro": {"0425", "1508", "1495", "0389", "0406", "0393", "0374", "0355",
               "036A", "0321", "0336", "0340"},
}
SERVICE_CLASSES = {
    "diagnostics": {"621511"},
    "medical": {"621111", "621113", "621115", "621491", "622111", "622311"},
    "dental": {"621211"},
    "pharmacies": {"464111", "464112"},
    "rehab": {"621341", "464122"},
    "lodging": {"721111", "721112"},
    "restaurants": {"722511", "722512", "722513", "722514", "722516", "722517", "722518", "722519"},
    "cafes": {"722515"},
    "bars": {"722411", "722412"},
}
CLASSES = {code: service for service, codes in SERVICE_CLASSES.items() for code in codes}
NON_VISITOR = re.compile(r"\b(SIN NOMBRE|BODEGA|ALMAC[EÉ]N|CASA HABITACI[OÓ]N|OFICINA)\b", re.I)


def area_for(row):
    if row["nomb_asent"].strip().upper() == "REFORMA":
        return "reforma"
    ageb = row["ageb"].strip().upper()
    return next((area for area, codes in AREA_AGEBS.items() if ageb in codes), None)


def address_for(row):
    number = [row["numero_ext"].strip(), row["letra_ext"].strip()]
    number = " ".join(part for part in number if part and part not in {"0", "SN", "S/N"})
    street = " ".join(row[key].strip() for key in ("tipo_vial", "nom_vial") if row[key].strip())
    locality = row["nomb_asent"].strip()
    return ", ".join(part for part in (" ".join(filter(None, (street, number))), locality) if part)


def build(source, edition):
    with ZipFile(source) as archive:
        csv_file = next(name for name in archive.namelist()
                        if "conjunto_de_datos/" in name and name.endswith(".csv"))
        with archive.open(csv_file) as raw:
            rows = csv.DictReader(io.TextIOWrapper(raw, encoding="cp1252", newline=""))
            services = {}
            for row in rows:
                if (row["cve_ent"], row["cve_mun"], row["cve_loc"]) != ("25", "012", "0001"):
                    continue
                category = CLASSES.get(row["codigo_act"])
                area = area_for(row)
                name = " ".join(row["nom_estab"].split())
                if not category or not area or not name or NON_VISITOR.search(name):
                    continue
                try:
                    coord = [round(float(row["longitud"]), 6), round(float(row["latitud"]), 6)]
                except ValueError:
                    continue
                if not (-106.53 <= coord[0] <= -106.38 and 23.14 <= coord[1] <= 23.39):
                    continue
                record_id = row["id"]
                if not record_id.isdecimal():
                    continue
                services[record_id] = [record_id, name, area, category, address_for(row), *coord]
    output = sorted(services.values(), key=lambda item: (item[2], item[3], item[1], item[0]))
    if not output or set(item[2] for item in output) != {*AREA_AGEBS, "reforma"}:
        raise ValueError("Sinaloa download must contain named, geolocated establishments in all four areas")
    return {"edition": edition, "places": output}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("edition", help="INEGI release in YYYY-MM format")
    parser.add_argument("output", type=Path)
    arguments = parser.parse_args()
    if not re.fullmatch(r"20\d{2}-(0[1-9]|1[0-2])", arguments.edition):
        parser.error("edition must be YYYY-MM")
    result = build(arguments.archive, arguments.edition)
    arguments.output.parent.mkdir(parents=True, exist_ok=True)
    arguments.output.write_text(json.dumps(result, ensure_ascii=False, separators=(",", ":")) + "\n",
                                encoding="utf-8")
    print(len(result["places"]), dict(Counter(r[2] for r in result["places"])))
    print(dict(Counter(r[3] for r in result["places"])))

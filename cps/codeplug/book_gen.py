"""The "book" part of data.json (2026-12-29, Christian: the search page should cover every radio, list its settings, and
work offline; the radio bot should be able to guide people). Built by export.py on every run, from the same template
folders the downloads use, plus the 578 truck radio and the how-to/settings files in OneDrive\\radio\\_radio_info.

No radio data or personal data belongs in THIS file: the repo is public. The result only goes into data.json, which the
server hands out after a Google sign-in. Channels are stored once and shared by all radios to keep the file small.
"""
import csv
import json
import re
from datetime import date, datetime
from pathlib import Path

RADIO_ROOT = Path(r"C:\Users\Christian\OneDrive\radio")
INFO_DIR = RADIO_ROOT / "_radio_info"
SRC_578 = RADIO_ROOT / "578" / "Christian KJ7DTS (template 2026-12-23)"

# id, callsign, whose, label, (export.py key, radio) or a folder, how-to file
RADIOS = [
    ("kj7dts-578", "KJ7DTS", "Christian", "578 truck", SRC_578, "578"),
    ("kj7dts-878", "KJ7DTS", "Christian", "878", ("admin", "878"), "878"),
    ("kj7dts-gd168", "KJ7DTS", "Christian", "GD-168", ("admin", "gd168"), "gd168"),
    ("kk7ion-gd168", "KK7ION", "Dad", "GD-168", ("kk7ion", "gd168"), "gd168"),
    ("kk7ion-maverick", "KK7ION", "Dad", "Maverick", ("kk7ion", "maverick"), "maverick"),
    ("kk7rbq-878", "KK7RBQ", "Pete", "878", ("kk7rbq", "878"), "878"),
]
SETTINGS_KEY = {"578": "578", "878": "878", "gd168": "gd168", "maverick": "maverick"}


def _rows(path):
    with open(path, encoding="utf-8-sig", newline="") as f:
        return list(csv.DictReader(f))


def _g(row, *names):
    for n in names:
        if row.get(n) is not None:
            return row[n].strip()
    return ""


def _tone(v, custom):
    if not v or v.lower() == "off":
        return None
    if v.lower().startswith("custom"):
        return custom or None
    return v


def _tg(r, tgs):
    """Talkgroup number as text; the GD-168's Channel.CSV has no number column, so it comes from TalkGroups.CSV."""
    if not _g(r, "Channel Type").upper().startswith("D"):
        return ""
    return _g(r, "Contact TG/DMR ID", "Contact/TG TG/DMR ID") or tgs.get(_g(r, "Contact", "Contact/TG"), "")


def _channel(r, tgs):
    dig = _g(r, "Channel Type").upper().startswith("D")
    tg = _tg(r, tgs)
    custom = _g(r, "Custom CTCSS")
    return (
        _g(r, "Channel Name"), _g(r, "Receive Frequency"), _g(r, "Transmit Frequency"), "D" if dig else "A",
        (_g(r, "Contact", "Contact/TG") or None) if dig else None,
        int(tg) if tg.isdigit() else None,
        None if dig else _tone(_g(r, "CTCSS/DCS Encode"), custom),
        None if dig else _tone(_g(r, "CTCSS/DCS Decode"), custom),
        _g(r, "Slot") or None if dig else None,
        _g(r, "RX Color Code", "Rx Color Code") or None if dig else None,
        _g(r, "Transmit Power") or None,
        1 if _g(r, "PTT Prohibit").lower() == "on" else 0,
    )


def _plain(t):
    """Notes are written for us; the page is for people: drop '(578 README)' style pointers."""
    return re.sub(r"\s*\((?:578 )?README\)", "", t or "").strip()


def _load(name):
    p = INFO_DIR / name
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None


def build_book(user_sources, find_latest, hide):
    """-> dict for data.json["book"]. `hide` = private tokens: those channels show as '-' so numbering stays right."""
    table, where = [], {}
    settings = (_load("settings.json") or {}).get("radios", {})
    radios, howto = [], {}
    for rid, call, who, label, src, model in RADIOS:
        if isinstance(src, tuple):
            kind, path, pattern = user_sources[src[0]][src[1]]
            folder = find_latest(path, pattern) if kind == "dated" else path
        else:
            folder = src
        if not folder or not (Path(folder) / "Zone.CSV").is_file():
            raise SystemExit(f"STOP: no template folder for {rid}")
        folder = Path(folder)
        chans = {}
        for r in _rows(folder / "Channel.CSV"):
            chans.setdefault(_g(r, "Channel Name"), r)
        tgs = {}
        for n in ("TalkGroups.CSV", "ContactTalkGroups.CSV"):
            if (folder / n).is_file():
                for r in _rows(folder / n):
                    tgs.setdefault(_g(r, "Name"), _g(r, "Radio ID"))
        zones, missing = [], []
        for i, z in enumerate(_rows(folder / "Zone.CSV"), 1):
            no, zname = int(z["No."]), _g(z, "Zone Name")
            if no != i:
                raise SystemExit(f"STOP: {rid}: zone row {i} is numbered {no}")
            head, _, rest = zname.partition(" ")
            idx = []
            for m in [x.strip() for x in z["Zone Channel Member"].split("|") if x.strip()]:
                r = chans.get(m)
                if r is None:
                    missing.append(m)
                    t = (m, "", "", "?", None, None, None, None, None, None, None, 0)
                elif {m, _g(r, "Contact", "Contact/TG"), _tg(r, tgs)} & hide:
                    t = ("-", "", "", "?", None, None, None, None, None, None, None, 0)
                else:
                    t = _channel(r, tgs)
                if t not in where:
                    where[t] = len(table)
                    table.append(t)
                idx.append(where[t])
            zones.append([no, rest if head == str(no) and rest else zname, idx])
        if missing:
            print(f"WARNING: {rid}: {len(missing)} zone member(s) not in Channel.CSV, first: {missing[0]}")
        s = settings.get(f"{call}/{SETTINGS_KEY[model]}") or {}
        radios.append({
            "id": rid, "call": call, "who": who, "label": label, "model": model,
            "plan": date.fromtimestamp((folder / "Channel.CSV").stat().st_mtime).isoformat(), "zones": zones,
            "asof": s.get("asof"), "how": _plain(s.get("how")),
            "keys": [{k: _plain(x[k]) for k in ("key", "tap", "hold", "note") if x.get(k)} for x in s.get("keys") or []],
            "groups": [{"title": g["title"], "items": [[i["name"], str(i["value"])] + ([_plain(i["note"])] if i.get("note") else [])
                                                     for i in g["items"]]}
                       for g in s.get("groups") or []],
        })
        if model not in howto:
            h = _load(f"howto_{model}.json")
            howto[model] = {"title": h["title"] if h else label,
                            "items": [{k: x[k] for k in ("id", "title", "words", "steps", "note", "checked") if x.get(k)}
                                      for x in (h or {}).get("howto", [])]}
            if not h:
                print(f"WARNING: no howto_{model}.json in {INFO_DIR}")
    return {"v": 1, "generated": datetime.now().astimezone().isoformat(timespec="seconds"),
            "ch": [list(t) for t in table], "radios": radios, "howto": howto}

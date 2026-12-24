"""Build dmrptt/asldir.txt, the node list behind the app's AllStar search (hd2.21).
Source: the public AllStarLink node list. Kept: entries that look like a repeater, hub, link or system, plus every node in
Oregon, Washington and Idaho. Personal, private, test and radio-less nodes elsewhere are left out.
Run from the repo root:  python dmrptt/test/build_asldir.py        then commit asldir.txt. Refuses a short list."""
import re, urllib.request
URL = "https://allmondb.allstarlink.org/allmondb.php"
OUT = "dmrptt/asldir.txt"
PNW = re.compile(r"\b(oregon|OR|washington|WA|idaho|ID)\b", re.I)
GOOD = re.compile(r"\d{2,3}\.\d|hub|repeater|rptr|link|reflector|system|net|club", re.I)
BAD = re.compile(r"radio-?less|private|simplex|personal|hot ?spot|shari|clearnode|test|mobile|cross ?band|remote base|portable|pc node", re.I)
req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (compatible; node-list-cache/1.0)"})
rows = [l.split("|") for l in urllib.request.urlopen(req, timeout=60).read().decode("utf-8", "replace").splitlines()]
rows = [[re.sub(r"[\x00-\x1f]", "", c).strip()[:60] for c in r] for r in rows if len(r) == 4 and re.fullmatch(r"\d{4,7}", r[0])]
assert len(rows) > 20000, "only %d nodes: kept the old file" % len(rows)
keep = [r for r in rows if PNW.search(r[3]) or (r[2] and GOOD.search(r[2]) and not BAD.search(r[2]))]
for must in ("2554", "27583", "27584", "27585", "27586", "27587", "551583"):
    assert any(r[0] == must for r in keep), "missing node " + must
open(OUT, "w", encoding="utf-8", newline="\n").write("\n".join("|".join(r) for r in keep) + "\n")
print("%d of %d nodes -> %s" % (len(keep), len(rows), OUT))

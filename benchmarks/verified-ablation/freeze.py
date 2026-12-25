# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb==1.4.4"]
# ///
"""Regenerate the metadata-only manifest. No model calls or benchmark solutions exported."""
import csv
import hashlib
import sys
import tempfile
import urllib.request
from collections import Counter
from pathlib import Path

import duckdb

REV = "c104f840cc67f8b6eec6f759ebc8b2693d585d4a"
URL = f"https://huggingface.co/datasets/princeton-nlp/SWE-bench_Verified/resolve/{REV}/data/test-00000-of-00001.parquet"
SHA = "a45b1fe4e2f0c8390b2b2938ac83e92ed5979000856808f3679c07812e9e6dcd"

with tempfile.TemporaryDirectory() as tmp:
    data = Path(sys.argv[1]).read_bytes() if len(sys.argv) > 1 else urllib.request.urlopen(URL, timeout=60).read()
    if hashlib.sha256(data).hexdigest() != SHA:
        raise ValueError("Unexpected dataset checksum")
    path = Path(tmp) / "test.parquet"
    path.write_bytes(data)
    rows = duckdb.sql(
        "SELECT instance_id, repo, base_commit FROM read_parquet(?) WHERE difficulty = '<15 min fix'",
        params=[str(path)],
    ).fetchall()
if len(rows) != 194 or len({r[0] for r in rows}) != 194:
    raise ValueError("Unexpected task count")
rows.sort(key=lambda r: hashlib.sha256(("tea-verified-v1/" + r[0]).encode()).digest())
# Exercise different installation paths in the pilot. Allocate the other
# development slots by the largest remaining deficit from proportional coverage.
sizes = Counter(r[1] for r in rows)
pools = {repo: [r for r in rows if r[1] == repo] for repo in sizes}
selected = []
for repo in sorted(sizes, key=lambda r: (-sizes[r], r))[:8]:
    selected.append(pools[repo].pop(0))
while len(selected) < 50:
    used = Counter(r[1] for r in selected)
    repo = min((r for r in pools if pools[r]), key=lambda r: (194 * used[r] - 50 * sizes[r], r))
    selected.append(pools[repo].pop(0))
rows = selected + [r for r in rows if r not in selected]
counts = Counter()
with Path(__file__).with_name("tasks.csv").open("w", encoding="utf8", newline="") as out:
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(["stage", "instance_id", "repo", "base_commit"])
    for i, row in enumerate(rows):
        stage = "pilot" if i < 8 else "dev" if i < 50 else "confirm"
        counts[stage] += 1
        writer.writerow([stage, *row])
print(counts, Counter(r[1] for r in rows))

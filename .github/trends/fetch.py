"""Google Trends in small batches, run from the public site repo (free Actions minutes).

Installed in jairaj1111/solesight-site as .github/trends/fetch.py and run every 2 hours by
.github/workflows/trends.yml (source: watchdog/trends/ in jairaj1111/solesight). The nightly
refresh imports what this collects (google_trends.import_public) and asks Google itself only
for shoes this missed.

Why: Google throttles requests from GitHub's machines after a few of them (Dec 2026: 5 to 20
of 60 shoes a night got through, however slowly we asked). So:
- Up to 5 shoes per request instead of 1. Google scales every term in a request to the
  busiest one; dividing a shoe's series by its own peak gives back the 0-100 series a request
  for that shoe alone returns. Shoes go in groups of similar search volume, so none is
  squashed to a few levels next to a much bigger one (a shoe peaking under MIN_PEAK in its
  group isn't kept; after two tries it is asked about alone).
- Each group shares a shoe whose volume is already known, which puts every shoe on one
  volume scale (scale.csv): something one-shoe requests can't give.
- A few requests per run, one run every 2 hours, each on a fresh machine. A run stops at
  the first sign of throttling; whatever it didn't reach is first in line next time.

Files in --data (branch trends-data; the newest series per shoe only, the nightly import
keeps the history):
  daily.csv   slug,date,interest,fetched_at   the last DAILY_DAYS days, 0-100 of the shoe's peak
  weekly.csv  slug,week,interest,fetched_at   five years of weeks, 0-100 of the shoe's peak
  scale.csv   slug,scale,low,fetched_at       average daily searches relative to the first
                                              shoe ever scaled; low = squashed tries in a row
  tried.csv   slug,kind,tried_at              when each shoe was last asked about, kept or not
"""
from __future__ import annotations

import argparse
import csv
import json
import math
import random
import statistics
import time
from datetime import date, timedelta
from pathlib import Path

PER_REQUEST = 5
DAILY_DAYS = 269              # the longest window Google still answers day by day
DAILY_EVERY_HOURS = 20
WEEKLY_EVERY_DAYS = 6
DAILY_PER_RUN = 20            # shoes per run (about 5 requests)
WEEKLY_PER_RUN = 8            # (2 requests)
ALONE_PER_RUN = 6             # shoes squashed or too sparse in groups twice, asked about alone
MIN_PEAK = 20                 # below this a shoe has too few levels in its group (Dec 2026: the
                              # Jordan 4 Thunder peaked at 10 beside the Air Max 1)
PAUSE = (10.0, 16.0)          # seconds between requests
RETRY_WAIT = 60
SUSPECT_RUN = {"daily": 14, "weekly": 4}


class Throttled(Exception):
    pass


def suspect(values, run: int) -> bool:
    """Same rule as solesight.ingest.google_trends.suspect: a run of `run`+ zeros after the
    first searches in a series whose readings are otherwise well clear of zero."""
    vals = list(values)
    first = next((i for i, v in enumerate(vals) if v > 0), None)
    if first is None:
        return False
    vals = vals[first:]
    nonzero = sorted(v for v in vals if v > 0)
    if not nonzero or nonzero[len(nonzero) // 2] < 5:
        return False
    longest = cur = 0
    for v in vals:
        cur = cur + 1 if v == 0 else 0
        longest = max(longest, cur)
    return longest >= run


def ask(pt, terms: list[str], timeframe: str) -> dict[str, list[tuple[str, float]]]:
    """Google's answer for up to 5 terms, the unfinished last point dropped."""
    pt.build_payload(list(terms), timeframe=timeframe)
    df = pt.interest_over_time()
    if df is None or df.empty:
        return {t: [] for t in terms}
    if "isPartial" in df.columns:
        df = df[~df["isPartial"].astype(bool)]
    return {t: ([(i.date().isoformat(), float(v)) for i, v in df[t].items()] if t in df.columns else [])
            for t in terms}


class Batcher:
    def __init__(self, terms: list[dict], data: Path, pt, sleep=time.sleep, now: float | None = None):
        self.data, self.pt, self.sleep = data, pt, sleep
        self.now = int(now or time.time())
        self.slugs: dict[str, list[str]] = {}
        for t in terms:
            self.slugs.setdefault(t["term"], []).append(t["slug"])
        self.term_of = {s: t for t, ss in self.slugs.items() for s in ss}
        self.daily = self._read("daily.csv")
        self.weekly = self._read("weekly.csv")
        self.scale: dict[str, dict] = {}
        for r in self._rows("scale.csv"):
            t = self.term_of.get(r["slug"])
            if t:
                self.scale[t] = {"scale": float(r["scale"]), "low": int(r["low"]), "fetched_at": int(r["fetched_at"])}
        self.tried: dict[tuple[str, str], int] = {}     # (kind, term) -> last asked, kept or not
        for r in self._rows("tried.csv"):
            t = self.term_of.get(r["slug"])
            if t:
                self.tried[(r["kind"], t)] = int(r["tried_at"])
        self.requests = 0
        self.log: list[str] = []
        self.sparse: set[str] = set()     # answers with long zero stretches: not kept

    # ------------------------------------------------------------- files
    def _rows(self, name):
        p = self.data / name
        return list(csv.DictReader(p.open())) if p.exists() else []

    def _read(self, name) -> dict[str, list[dict]]:
        out: dict[str, list[dict]] = {}
        for r in self._rows(name):
            out.setdefault(r["slug"], []).append(r)
        return out

    def save(self) -> None:
        self.data.mkdir(parents=True, exist_ok=True)
        for name, rows, key in (("daily.csv", self.daily, "date"), ("weekly.csv", self.weekly, "week")):
            with (self.data / name).open("w", newline="") as f:
                w = csv.writer(f)
                w.writerow(["slug", key, "interest", "fetched_at"])
                for slug in sorted(rows):
                    for r in sorted(rows[slug], key=lambda r: r[key]):
                        w.writerow([slug, r[key], r["interest"], r["fetched_at"]])
        with (self.data / "tried.csv").open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["slug", "kind", "tried_at"])
            for (kind, t), at in sorted(self.tried.items()):
                for s in self.slugs.get(t, []):
                    w.writerow([s, kind, at])
        with (self.data / "scale.csv").open("w", newline="") as f:
            w = csv.writer(f)
            w.writerow(["slug", "scale", "low", "fetched_at"])
            for t in sorted(self.scale):
                for s in self.slugs.get(t, []):
                    v = self.scale[t]
                    w.writerow([s, f"{v['scale']:.6g}", v["low"], v["fetched_at"]])

    # ------------------------------------------------------------- what's due
    def _last(self, rows: dict, term: str) -> int:
        return max((int(r["fetched_at"]) for s in self.slugs[term] for r in rows.get(s, [])), default=0)

    def due(self, kind: str) -> list[str]:
        rows, age = (self.daily, DAILY_EVERY_HOURS * 3600) if kind == "daily" else \
                    (self.weekly, WEEKLY_EVERY_DAYS * 86400)
        # a shoe whose answer was too sparse (or squashed) waits like one that was stored, so
        # less-searched shoes don't hold the front of the line every run
        last = {t: max(self._last(rows, t), self.tried.get((kind, t), 0)) for t in self.slugs}
        late = [t for t in self.slugs if self.now - last[t] > age]
        return sorted(late, key=lambda t: last[t])

    def _size(self, t: str) -> float:
        known = [v["scale"] for v in self.scale.values() if v["scale"] > 0]
        v = self.scale.get(t, {}).get("scale")
        return math.log(v) if v and v > 0 else (math.log(statistics.median(known)) if known else 0.0)

    # ------------------------------------------------------------- asking
    def _ask(self, terms: list[str], kind: str) -> dict:
        tf = (f"{date.fromtimestamp(self.now) - timedelta(days=DAILY_DAYS)} {date.fromtimestamp(self.now)}"
              if kind == "daily" else "today 5-y")
        for attempt in (0, 1):
            self.sleep(random.uniform(*PAUSE))
            self.requests += 1
            try:
                ans = ask(self.pt, terms, tf)
            except Exception as exc:                       # 429s and the like
                raise Throttled(str(exc)[:80])
            # Only an answer with no searches at all for any shoe looks like throttling. A shoe
            # with mostly zero days is Google's own sampling for a less-searched shoe (checked
            # from a home connection, Dec 16 2026): that shoe just isn't kept (_keep).
            if any(v > 0 for t in terms for _, v in ans[t]):
                return ans
            self.log.append(f"empty answer for {terms} (try {attempt + 1}/2)")
            if attempt == 0:
                self.sleep(RETRY_WAIT)
        raise Throttled("broken answers")

    def _keep(self, kind: str, term: str, series, peak: float) -> bool:
        vals = [v / peak * 100 for _, v in series]
        if suspect(vals, SUSPECT_RUN[kind]):
            self.sparse.add(term)
            return False
        rows, key = (self.daily, "date") if kind == "daily" else (self.weekly, "week")
        for s in self.slugs[term]:
            rows[s] = [{key: d, "interest": f"{v / peak * 100:.1f}", "fetched_at": self.now} for d, v in series]
        return True

    def _group(self, kind: str, group: list[str], link: str | None) -> tuple[str | None, int]:
        """Ask about one group (plus a link of known volume): (the next group's link, shoes kept)."""
        terms = ([link] if link else []) + group
        ans = self._ask(terms, kind)
        for t in group:
            self.tried[(kind, t)] = self.now
        peaks = {t: max((v for _, v in ans[t]), default=0) for t in terms}
        means = {t: statistics.mean([v for _, v in ans[t]]) if ans[t] else 0 for t in terms}
        # volumes are scaled from a shoe whose volume was already known and that came through
        # clearly in this answer (not squashed by a much bigger shoe)
        known_before = [t for t in terms if self.scale.get(t, {}).get("scale", 0) > 0]
        ref = next((t for t in known_before if peaks[t] >= MIN_PEAK and means[t] > 0), None)
        if ref is None and not self.scale:                 # the very first group: its first shoe is 1.0
            ref = terms[0]
            self.scale[ref] = {"scale": 1.0, "low": 0, "fetched_at": self.now}
        base = self.scale[ref]["scale"] / means[ref] if ref and means[ref] > 0 else None
        nxt, kept = None, 0
        for t in terms:
            squashed = peaks[t] < MIN_PEAK
            ok = not squashed and self._keep(kind, t, ans[t], peaks[t])
            kept += 1 if ok and t in group else 0
            if kind != "daily":
                continue
            st = self.scale.setdefault(t, {"scale": 0.0, "low": 0, "fetched_at": self.now})
            if t != link:                                  # a link is here for the others' sake
                # squashed, or too sparse on the group's scale (where its quiet days round to 0
                # more than alone): after two such tries it is asked about alone
                st["low"] = st["low"] + 1 if not ok else 0
            if base is not None and t != ref:
                st["scale"] = base * (means[t] if means[t] > 0 else 0.25)
                st["fetched_at"] = self.now
            if not squashed and t in self.scale and self.scale[t]["scale"] > 0:
                nxt = t
        return nxt, kept

    def run_kind(self, kind: str, limit: int) -> int:
        due = self.due(kind)[:limit]
        if not due:
            return 0
        alone = [t for t in due if self.scale.get(t, {}).get("low", 0) >= 2][:ALONE_PER_RUN]
        batch = sorted((t for t in due if t not in alone), key=self._size)
        done = 0
        for t in alone:
            ans = self._ask([t], kind)
            self.tried[(kind, t)] = self.now
            pk = max((v for _, v in ans[t]), default=0)
            if pk > 0 and self._keep(kind, t, ans[t], pk):
                done += 1
        link = None
        if kind == "daily" and batch and self.scale and not any(t in self.scale for t in batch[:PER_REQUEST]):
            first = self._size(batch[0])
            known = [t for t in self.scale if self.scale[t]["scale"] > 0 and self.scale[t]["low"] == 0]
            link = min(known, key=lambda t: abs(self._size(t) - first)) if known else None
        i = 0
        while i < len(batch):
            room = PER_REQUEST - (1 if link else 0)
            group = batch[i:i + room]
            i += room
            new_link, kept = self._group(kind, group, link if kind == "daily" else None)
            done += kept
            if kind == "daily":
                link = new_link or link
        return done


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--terms", required=True, help="trends_terms.json from the site")
    ap.add_argument("--data", required=True, help="folder holding daily.csv, weekly.csv, scale.csv")
    a = ap.parse_args(argv)
    from pytrends.request import TrendReq
    b = Batcher(json.loads(Path(a.terms).read_text()), Path(a.data), TrendReq(hl="en-US", tz=360))
    got = {}
    try:
        got["daily"] = b.run_kind("daily", DAILY_PER_RUN)
        got["weekly"] = b.run_kind("weekly", WEEKLY_PER_RUN)
    except Throttled as exc:
        print(f"Google is throttling ({exc}); stopping. The rest go first next run.")
    finally:
        b.save()
    for line in b.log:
        print(" ", line)
    print(f"{b.requests} requests; daily series for {got.get('daily', 0)} shoes, weekly for "
          f"{got.get('weekly', 0)}; too sparse to keep: {len(b.sparse)}; "
          f"still due: {len(b.due('daily'))} daily, {len(b.due('weekly'))} weekly")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

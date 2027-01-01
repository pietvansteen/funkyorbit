#!/usr/bin/env python3
"""
Funky Orbit sync: fetches the "Done" and "Progress" tabs from the Google Sheet
and writes a single data.json for the website. Runs once a day by default, and at once
when the likes API asks for it (after we log a pattern on the Add page: the file sync-now next to data.json).
A video only goes into data.json once it can be watched (#72): see "videos" below.

Standard library only, no pip needed.

Settings via environment variables (see docker-compose.yml):
  SHEET_ID        ID of the Google Sheet
  DONE_GID        gid of the "Done" tab
  PROGRESS_GID    gid of the "Progress" tab
  COLORS_GID      gid of the "Kleuren" tab (club colour code per siteswap)
  FAMILIES_GID    gid of the "Families" tab (every pattern with its family, in Sheet order)
  SYNC_COLORS_GID gid of the "Kleuren sync" tab (colour code per sync pattern)
  DIFFICULTY_GID  gid of the "Moeilijkheid" tab (difficulty score and stars per pattern)
  NAMES_GID       gid of the "Namen" tab (the stories behind pattern names)
  EXTRA_GID       gid of the "Extra patterns" tab (patterns that are not on the list)
  OUT_FILE        output path (default /data/data.json)
  INTERVAL        seconds between two syncs (default 86400); 0 = run once
  DONE_CSV / PROGRESS_CSV / COLORS_CSV / FAMILIES_CSV / SYNC_COLORS_CSV / DIFFICULTY_CSV / NAMES_CSV / EXTRA_CSV   optional: local CSV files instead of Google (for testing)
"""

import csv
import http.client
import io
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone

SHEET_ID = os.environ.get("SHEET_ID", "1Qh2r1bgPZL8WfaWprVyHBpKyWuStGIyXX4Bdi4UFS1A")
DONE_GID = os.environ.get("DONE_GID", "2105998367")
PROGRESS_GID = os.environ.get("PROGRESS_GID", "537922909")
COLORS_GID = os.environ.get("COLORS_GID", "7701")
FAMILIES_GID = os.environ.get("FAMILIES_GID", "777000111")
SYNC_COLORS_GID = os.environ.get("SYNC_COLORS_GID", "7703")
DIFFICULTY_GID = os.environ.get("DIFFICULTY_GID", "7710")
NAMES_GID = os.environ.get("NAMES_GID", "7720")
EXTRA_GID = os.environ.get("EXTRA_GID", "7730")
OUT_FILE = os.environ.get("OUT_FILE", "/data/data.json")
INTERVAL = int(os.environ.get("INTERVAL", "86400"))
SYNC_FLAG = os.path.join(os.path.dirname(os.path.abspath(OUT_FILE)), "sync-now")
VIDEOS_FILE = os.path.join(os.path.dirname(os.path.abspath(OUT_FILE)), "videos.json")  # holds private ids: never serve it

EXPORT_URL = "https://docs.google.com/spreadsheets/d/{sheet}/export?format=csv&gid={gid}"
OEMBED_URL = "https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={id}&format=json"
VIDEO_RECHECK = 7 * 86400  # a video that was public is looked at again after a week, in case it was taken down
VIDEO_MAX_FAILS = 3  # YouTube not answering: stop asking for this run, so an offline sync doesn't wait for every video
PENDING_TIMES = ("12:05", "12:15")  # our videos go public at 12:00 (Europe/Amsterdam); the second time is for a late one


def log(msg):
    print(f"[{datetime.now().strftime('%Y-%m-%d %H:%M:%S')}] {msg}", flush=True)


# ---------------------------------------------------------------- fetching

def fetch_csv(gid, local_file=None):
    if local_file:
        with open(local_file, encoding="utf-8") as f:
            return list(csv.reader(f))
    url = EXPORT_URL.format(sheet=SHEET_ID, gid=gid)
    req = urllib.request.Request(url, headers={"User-Agent": "funkyorbit-sync/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode("utf-8")
    if text.lstrip().lower().startswith("<!doctype html") or "<html" in text[:200].lower():
        raise RuntimeError(
            "Google returned an HTML page instead of CSV. "
            "Is the Sheet shared as 'Anyone with the link can view'?"
        )
    return list(csv.reader(io.StringIO(text)))


# ---------------------------------------------------------------- helpers

def cell(row, i):
    return row[i].strip() if i is not None and i < len(row) else ""


def to_number(s):
    s = (s or "").strip().replace(",", ".").rstrip("%")
    try:
        return float(s)
    except ValueError:
        return None


YT_PATTERNS = [
    re.compile(r"youtube\.com/shorts/([A-Za-z0-9_-]{11})"),
    re.compile(r"youtube\.com/watch\?(?:.*&)?v=([A-Za-z0-9_-]{11})"),
    re.compile(r"youtu\.be/([A-Za-z0-9_-]{11})"),
    re.compile(r"youtube\.com/embed/([A-Za-z0-9_-]{11})"),
    re.compile(r"youtube\.com/live/([A-Za-z0-9_-]{11})"),
]


def youtube_id(url):
    for p in YT_PATTERNS:
        m = p.search(url or "")
        if m:
            return m.group(1)
    return None


FILE_TS = re.compile(r"(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})")


def parse_datetime(date_str, file_name):
    """Date from the 'date' column (dd/mm/yyyy, with hh:mm when the Add page logged it),
    time from that column or else from the DJI file name."""
    date_iso, time_str = None, None
    m = FILE_TS.search(file_name or "")
    if m:
        y, mo, d, h, mi, s = m.groups()
        date_iso = f"{y}-{mo}-{d}"
        time_str = f"{h}:{mi}"
    dm = re.match(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?", date_str or "")
    if dm:
        d, mo, y, h, mi = dm.groups()
        date_iso = f"{y}-{int(mo):02d}-{int(d):02d}"  # the 'date' column takes precedence
        if h is not None and (int(h), int(mi)) != (0, 0):  # 00:00 is a date without a time
            time_str = f"{int(h):02d}:{mi}"
    return date_iso, time_str


# ---------------------------------------------------------------- videos

# A Done row can have a link to a video that is still private (or gone): the site then acts as if there is no video
# yet, so the id stays out of data.json. videos.json remembers per id {"public": True/False/None, "at": time};
# None means YouTube never gave an answer for it, and such a video stays visible.

def video_status(vid):
    """True = can be watched (public or unlisted), False = private or gone, None = YouTube could not tell."""
    req = urllib.request.Request(OEMBED_URL.format(id=vid), headers={"User-Agent": "funkyorbit-sync/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=10):
            return True
    except urllib.error.HTTPError as e:
        return False if e.code in (400, 401, 403, 404) else None  # 400 is what an id that never existed gets
    except (OSError, http.client.HTTPException):
        return None


def load_videos():
    try:
        with open(VIDEOS_FILE, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return {}


def hide_unavailable_videos(patterns):
    """Removes the id of every video that cannot be watched. Public videos are only looked at again after a while,
    all others on every sync, so a video shows up with the first sync after it goes public."""
    known, checked, fails, now = load_videos(), {}, 0, time.time()
    for vid in dict.fromkeys(p["youtubeId"] for p in patterns if p["youtubeId"]):
        entry = known.get(vid)
        if not (entry and entry["public"] and now - entry["at"] < VIDEO_RECHECK):
            status = video_status(vid) if fails < VIDEO_MAX_FAILS else None
            fails += status is None
            if status is not None or entry is None:  # without an answer the last known state stays
                entry = {"public": status, "at": now}
        checked[vid] = entry
    write_atomic(checked, VIDEOS_FILE)
    hidden = {vid for vid, entry in checked.items() if entry["public"] is False}
    for p in patterns:
        if p["youtubeId"] in hidden:
            p["youtubeId"] = None
    if hidden:
        log(f"{len(hidden)} video(s) not public yet, left out")
    if fails:
        log(f"WARNING: YouTube did not answer for {fails} video(s), kept what we knew")


def pending_went_public():
    """Looks only at the videos that are not known to be public. True when one can be watched now."""
    known, changed = load_videos(), False
    for vid, entry in known.items():
        if not entry["public"] and video_status(vid):
            entry.update(public=True, at=time.time())
            changed = True
    if changed:
        write_atomic(known, VIDEOS_FILE)
    return changed


# ---------------------------------------------------------------- parsing the tabs

def parse_done(rows):
    if not rows:
        return []
    header = [h.strip().lower() for h in rows[0]]

    def col(*names):
        for n in names:
            for i, h in enumerate(header):
                if h.startswith(n):
                    return i
        return None

    c_nr = col("nr")
    c_date = col("date", "datum")
    c_pat = col("pattern", "siteswap")
    c_name = col("known name", "name", "naam")
    c_fam = col("family", "familie")
    c_rating = col("rating")
    c_yt = col("youtube", "video")
    c_file = col("file name", "file", "bestand")
    c_felt = col("difficulty felt")
    c_first = col("first try")
    c_location = col("location")

    # Column names are matched by prefix; Dutch names are accepted as well.
    patterns = []
    for row in rows[1:]:
        siteswap = cell(row, c_pat)
        if not siteswap:
            continue
        file_name = cell(row, c_file)
        date_iso, time_str = parse_datetime(cell(row, c_date), file_name)
        rating = to_number(cell(row, c_rating))
        yt_url = cell(row, c_yt)
        patterns.append({
            "nr": cell(row, c_nr),
            "key": pattern_key(siteswap),
            "siteswap": siteswap,
            "name": cell(row, c_name),
            "family": cell(row, c_fam),
            "date": date_iso,
            "time": time_str,
            "rating": rating,
            "felt": to_number(cell(row, c_felt)),
            "firstTry": cell(row, c_first).lower() in ("true", "waar", "yes", "ja", "x", "1"),
            "location": cell(row, c_location),
            "youtubeId": youtube_id(yt_url),
            "isShort": "/shorts/" in yt_url,
        })
    # newest first
    patterns.sort(key=lambda p: ((p["date"] or ""), (p["time"] or ""), int(p["nr"]) if p["nr"].isdigit() else 0), reverse=True)
    return patterns


GPS_CELL = re.compile(r"\s*(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*")


def parse_locations(rows):
    """One point per location name (#56): the average of all GPS points with that name, rounded to 3 decimals
    (about 100 m), and the nrs of the patterns there. The exact points stay in the Sheet.
    A location without any GPS point is left off the map until it has one."""
    if not rows:
        return []
    c_nr, c_location, c_gps = (header_index(rows[0], n) for n in ("nr", "location", "gps"))
    c_pat = header_index(rows[0], "pattern", "siteswap")
    if c_location is None or c_gps is None:
        return []
    places = {}
    for row in rows[1:]:
        name = cell(row, c_location)
        if not name or not cell(row, c_pat):
            continue
        place = places.setdefault(name, {"nrs": [], "points": []})
        place["nrs"].append(cell(row, c_nr))
        m = GPS_CELL.fullmatch(cell(row, c_gps))
        if m and abs(float(m[1])) <= 90 and abs(float(m[2])) <= 180:
            place["points"].append((float(m[1]), float(m[2])))
    out = []
    for name, place in places.items():
        points = place["points"]
        if not points:
            log(f"WARNING: location without a GPS point, not on the map: {name}")
            continue
        out.append({"name": name, "lat": round(sum(p[0] for p in points) / len(points), 3),
                    "lng": round(sum(p[1] for p in points) / len(points), 3), "nrs": place["nrs"]})
    return out


def parse_names(rows):
    """The stories behind pattern names (#55), from the "Namen" tab. Rows without a story are ignored."""
    if not rows:
        return []
    c_name, c_ss, c_story, c_told, c_photo, c_source, c_added = (header_index(rows[0], n) for n in (
        "name", "siteswap", "story", "told by", "photo", "source", "date added"))
    if c_name is None or c_story is None:
        return []
    out = []
    for row in rows[1:]:
        name, story = cell(row, c_name), cell(row, c_story)
        if not name or not story:
            continue
        # separated by ; , or a new line, but the comma in popcorn notation like (6x,a)(6,6)* stays
        patterns = [s.strip() for s in re.split(r"[;\n]|,(?![^()]*\))", cell(row, c_ss)) if s.strip()]
        photo = cell(row, c_photo)
        if photo and not re.match(r"https?://", photo):  # a file name: in site/names/photos/
            photo = "/names/photos/" + photo.replace("\\", "/").rsplit("/", 1)[-1]
        out.append({
            "name": name, "patterns": [{"siteswap": s, "key": pattern_key(s)} for s in patterns], "story": story,
            "toldBy": cell(row, c_told), "photo": photo, "source": cell(row, c_source),
            "added": parse_datetime(cell(row, c_added), "")[0],
        })
    return out


def parse_progress(rows):
    """A group starts at a row with 'Total' and 'Done' in columns B and C.
    Every following row with a name and a number is a category."""
    groups, current = [], None
    for row in rows:
        a, b, c = cell(row, 0), cell(row, 1), cell(row, 2)
        if b.lower() == "total" and c.lower() == "done":
            current = {"name": a, "categories": []}
            groups.append(current)
            continue
        if current is None or not a:
            continue
        total, done = to_number(b), to_number(c)
        if total is None:
            continue
        current["categories"].append({"name": a, "total": int(total), "done": int(done or 0)})
    for g in groups:
        g["total"] = sum(c["total"] for c in g["categories"])
        g["done"] = sum(c["done"] for c in g["categories"])
    return [g for g in groups if g["categories"]]


def rotations(seq):
    return [(i, seq[i:] + seq[:i]) for i in range(len(seq))] or [(0, seq)]


def color_for(colors, ss):
    """Colour code for a siteswap, also when the Kleuren tab writes it in another rotation."""
    ss = ss.lower()
    if ss in colors:
        return colors[ss]
    for written, code in colors.get(("rot", min_rotation(ss)), []):
        for i, rot in rotations(written):
            if rot == ss:
                return code[i:] + code[:i]
    return None


def parse_colors(rows):
    """Siteswap -> club colour code (W/B/O/R, one letter per throw) from the "Kleuren" tab."""
    if not rows:
        return {}
    header = [h.strip().lower() for h in rows[0]]
    try:
        c_ss, c_code = header.index("siteswap"), header.index("kleurcode")
    except ValueError:
        return {}
    colors = {}
    for row in rows[1:]:
        ss, code = cell(row, c_ss).lower(), cell(row, c_code).upper()
        if ss and len(code) == len(ss) and set(code) <= set("WBOR"):
            colors[ss] = code
            colors.setdefault(("rot", min_rotation(ss)), []).append((ss, code))
    return colors


def header_index(row, *names):
    header = [h.strip().lower() for h in row]
    for n in names:
        for i, h in enumerate(header):
            if h.startswith(n):
                return i
    return None


def min_rotation(ss):
    """Canonical form of a vanilla siteswap: its smallest rotation (as the Sheet's match keys)."""
    ss = ss.lower()
    return min(ss[i:] + ss[:i] for i in range(len(ss))) if ss else ss


SYNC_THROW = re.compile(r"[0-9a-oq-z]p?")


def sync_key(a, b):
    return f"{a.strip().lower()} {b.strip().lower()}"


def sync_variants(a, b):
    """Every way to write the same sync pattern: rotate both jugglers together, or swap them.
    Yields (a, b, offset, swapped)."""
    ta, tb = SYNC_THROW.findall(a.lower()), SYNC_THROW.findall(b.lower())
    if len(ta) != len(tb):
        yield "".join(ta), "".join(tb), 0, False
        return
    for swapped, (x, y) in ((False, (ta, tb)), (True, (tb, ta))):
        for i in range(len(x)):
            yield "".join(x[i:] + x[:i]), "".join(y[i:] + y[:i]), i, swapped


def sync_canon(a, b):
    return min(sync_key(x, y) for x, y, _, _ in sync_variants(a, b))


def sync_lookup(table, a, b):
    """Entry for a sync pattern in a table keyed by sync_canon, with its colours turned to match."""
    entry = table.get(sync_canon(a, b))
    if not entry:
        return None
    want = sync_key(a, b)
    for x, y, i, swapped in sync_variants(entry["a"], entry["b"]):
        if sync_key(x, y) == want:
            out = dict(entry)
            if entry.get("colors"):
                ca, cb = entry["colors"][::-1] if swapped else entry["colors"]
                out["colors"] = [ca[i:] + ca[:i], cb[i:] + cb[:i]]
            return out
    return entry


def parse_sync_colors(rows):
    """'Kleuren sync': juggler A, juggler B and a code like 'BOB OOO' (one letter per throw)."""
    out = {}
    if not rows:
        return out
    h = rows[0]
    c_type, c_a, c_b, c_code = (header_index(h, n) for n in ("type", "jongleur a", "jongleur b", "kleurcode"))
    for row in rows[1:]:
        a, b, code = cell(row, c_a), cell(row, c_b), cell(row, c_code).upper()
        if not (a and b):
            continue
        parts = code.split()
        ok = (len(parts) == 2 and len(parts[0]) == len(SYNC_THROW.findall(a.lower()))
              and len(parts[1]) == len(SYNC_THROW.findall(b.lower())))
        out[sync_canon(a, b)] = {"a": a, "b": b, "type": cell(row, c_type),
                                 "colors": [parts[0], parts[1]] if ok else None}
    return out


def parse_extra(rows, listed):
    """Patterns that are not on the list of 913, from the "Extra patterns" tab: only the public generator and a block
    on All patterns show them, and nothing counts them. The site works out their colours and stars (rules/engine.js).
    Only non-sync siteswaps with period 3, 5, 7 or 9, as in the generator; `listed` are the keys of the patterns on the list."""
    if not rows:
        return []
    c_ss, c_name = header_index(rows[0], "siteswap"), header_index(rows[0], "name")
    if c_ss is None:
        return []
    out, seen = [], set()
    for row in rows[1:]:
        ss = cell(row, c_ss).lower()
        if not ss:
            continue
        n = len(ss)
        valid = re.fullmatch(r"[2-9ab]+", ss) and n in (3, 5, 7, 9) and len({(i + int(c, 36)) % n for i, c in enumerate(ss)}) == n
        key = min_rotation(ss)
        why = ("is not a valid siteswap with period 3, 5, 7 or 9 and throws 2 to b" if not valid else
               "is already on the list" if key in listed else "is there twice" if key in seen else "")
        if why:
            log(f"WARNING: extra pattern skipped, {ss} {why}")
            continue
        seen.add(key)
        out.append({"ss": ss, "key": key, "period": n, "name": (cell(row, c_name) if c_name is not None else "") or None})
    return out


def parse_difficulty(rows):
    """'Moeilijkheid': score and stars, keyed by min rotation (siteswaps) or 'a b' (sync)."""
    out = {}
    if not rows:
        return out
    h = rows[0]
    c_pat, c_score, c_stars = (header_index(h, n) for n in ("patroon", "score", "sterren"))
    for row in rows[1:]:
        pat = cell(row, c_pat)
        score, stars = to_number(cell(row, c_score)), to_number(cell(row, c_stars))
        if not pat or score is None:
            continue
        if "|" in pat:
            a, b = pat.split("|", 1)
            key = sync_canon(a, b)
        else:
            key = min_rotation(pat)
        out[key] = {"score": score, "stars": stars}
    return out


def pattern_key(pat):
    """Unique key as in the Families tab: smallest rotation; sync over rotations and both jugglers."""
    pat = pat.strip()
    if "(" in pat:
        return pat.lower()
    if "|" in pat or " " in pat:
        a, b = re.split(r"\s*\|\s*|\s+", pat, maxsplit=1)
        return sync_canon(a, b)
    return min_rotation(pat)


def parse_done_keys(rows, patterns):
    """Keys of everything in 'Done': computed from the patterns, plus the Sheet's 'Match keys (auto)' helper column."""
    keys = {p["key"] for p in patterns}
    if rows:
        c = header_index(rows[0], "match key")
        keys |= {cell(r, c).lower() for r in rows[1:] if cell(r, c)}
    return keys


def popcorn_count(notation):
    """'(6x,a)(6,6)*' -> 4 count: two beats per bracket."""
    return 2 * notation.count("(")


def parse_all_patterns(fam_rows, colors, sync_colors, difficulty, done_keys):
    """Every pattern from the Families tab (columns E:I), in Sheet order.
    Patterns in two families appear twice, like in the Sheet."""
    if not fam_rows:
        return []
    h = fam_rows[0]
    c_pat, c_fam, c_key = (header_index(h, n) for n in ("pattern (auto)", "family (auto)", "unique key"))
    c_named, c_name = header_index(h, "named siteswap"), header_index(h, "name")
    if c_named is not None and c_name == c_named:
        c_name = c_named + 1
    names = {}
    for row in fam_rows[1:]:
        ss, name = cell(row, c_named), cell(row, c_name)
        if ss and name and "(" not in ss:
            names.setdefault(min_rotation(ss), []).append(name)
    popcorns = [v for v in sync_colors.values() if v["type"].lower().startswith("popcorn")]

    out = []
    for row in fam_rows[1:]:
        pat, fam, key = cell(row, c_pat), cell(row, c_fam), cell(row, c_key).lower()
        if not pat or not fam:
            continue
        fl = fam.lower()
        kind = "Sync" if "sync" in fl else "Zaps" if "zaps" in fl else "Standard"
        item = {"family": fam, "kind": kind, "key": key, "done": key in done_keys}
        if "(" in pat:
            # sync popcorn in (x,y) notation: shown as juggler A | B from 'Kleuren sync'
            n = popcorn_count(pat)
            cands = [v for v in popcorns if len(SYNC_THROW.findall(v["a"].lower())) == n]
            if len(cands) > 1:
                cands = [v for v in cands if ("a" in pat.lower()) == ("5" in v["a"] + v["b"])] or cands
            sc = cands[0] if cands else None
            item.update(alt=pat)
            if sc:
                item.update(a=sc["a"], b=sc["b"], colors=sc["colors"])
                item.update(difficulty.get(sync_canon(sc["a"], sc["b"]), {}))
            else:
                item.update(a=pat, b="", colors=None)
        elif " " in pat:
            a, b = pat.split(None, 1)
            sc = sync_lookup(sync_colors, a, b) or {}
            item.update(a=a, b=b, colors=sc.get("colors"))
            item.update(difficulty.get(sync_canon(a, b), {}))
        else:
            mr = min_rotation(pat)
            item.update(ss=pat, period=len(pat), colors=color_for(colors, pat),
                        name="; ".join(names.get(mr, [])) or None)
            item.update(difficulty.get(mr, {}))
        out.append(item)
    add_variation_groups(out)
    return out


def add_variation_groups(items):
    """Variations (#28): within a family, vanilla siteswaps with the same throws in another order
    form one group, which follows the dashed boxes (or rows) in the Sheet. The first one is the
    main pattern; every member gets "group" = the main pattern's key. Sync patterns are not
    grouped: in the Sheet each of them has its own row."""
    last = {}
    for item in items:
        if "ss" not in item:
            continue
        sig = "".join(sorted(item["ss"].lower()))
        prev = last.get(item["family"])
        if prev and prev[0] == sig:
            item["group"] = prev[1]["key"]
        else:
            item.update(group=item["key"], main=True)
            last[item["family"]] = (sig, item)


def parse_summary(rows):
    """Period 3 / 5 / 7 and Sync from the 'Statistics' block (columns G:I of Progress)."""
    summary = []
    for row in rows:
        key = cell(row, 6)
        if re.fullmatch(r"Period \d+|Sync", key):
            total, done = to_number(cell(row, 7)), to_number(cell(row, 8))
            if total:
                summary.append({"name": key, "total": int(total), "done": int(done or 0)})
    return summary


def parse_stat_blocks(rows):
    """The whole 'Statistics' area of Progress (columns G onwards) as blocks.
    A block starts with a header row (title + column names) and ends at an empty row,
    so stats added to the Sheet later show up on the site by themselves."""
    blocks, current = [], None
    for row in rows:
        vals = [cell(row, i) for i in range(6, max(len(row), 7))]
        while vals and not vals[-1]:
            vals.pop()
        if not vals or not vals[0]:
            current = None
            continue
        if current is None:
            current = {"title": vals[0], "columns": vals[1:], "rows": []}
            blocks.append(current)
        else:
            current["rows"].append(vals)
    return [b for b in blocks if b["rows"]]


def parse_sheet_stats(rows):
    """The 'Statistics' block in columns G:H of Progress, as name -> value."""
    stats = {}
    for row in rows:
        key, val = cell(row, 6), cell(row, 7)
        if key and val:
            stats[key] = val
    return stats


def build(done_rows, progress_rows, color_rows=None, fam_rows=None, sync_color_rows=None, difficulty_rows=None, name_rows=None, extra_rows=None):
    patterns = parse_done(done_rows)
    hide_unavailable_videos(patterns)
    colors = parse_colors(color_rows)
    for p in patterns:
        p["colors"] = color_for(colors, p["siteswap"])
    groups = parse_progress(progress_rows)
    sheet_stats = parse_sheet_stats(progress_rows)
    overview = parse_all_patterns(fam_rows, colors, parse_sync_colors(sync_color_rows),
                                      parse_difficulty(difficulty_rows), parse_done_keys(done_rows, patterns))
    rated = [p["rating"] for p in patterns if p["rating"] is not None]
    days = sorted({p["date"] for p in patterns if p["date"]})
    # The 'All patterns' total takes precedence: some patterns count in more
    # than one category, so the sum of the categories is slightly higher.
    all_patterns = to_number(sheet_stats.get("All patterns", ""))
    return {
        "updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "total": int(all_patterns) if all_patterns else sum(g["total"] for g in groups),
        "done": len({p["siteswap"] for p in patterns}),
        "summary": parse_summary(progress_rows),
        "statBlocks": parse_stat_blocks(progress_rows),
        "all": overview,
        "extra": parse_extra(extra_rows, {p["key"] for p in overview}),
        "groups": groups,
        "patterns": patterns,
        "locations": parse_locations(done_rows),
        "names": parse_names(name_rows),
        "stats": {
            "patternsThrown": len(patterns),
            "uniquePatterns": len({p["siteswap"] for p in patterns}),
            "videos": sum(1 for p in patterns if p["youtubeId"]),
            "recordingDays": len(days),
            "firstDate": days[0] if days else None,
            "lastDate": days[-1] if days else None,
            "averageRating": round(sum(rated) / len(rated), 1) if rated else None,
        },
    }


def write_atomic(data, path):
    os.makedirs(os.path.dirname(os.path.abspath(path)), exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


def sync_once():
    done_rows = fetch_csv(DONE_GID, os.environ.get("DONE_CSV"))
    progress_rows = fetch_csv(PROGRESS_GID, os.environ.get("PROGRESS_CSV"))
    optional = {}
    # the other tabs are optional: without them the site falls back to plain boxes / no overview
    for name, gid in (("COLORS", COLORS_GID), ("FAMILIES", FAMILIES_GID),
                      ("SYNC_COLORS", SYNC_COLORS_GID), ("DIFFICULTY", DIFFICULTY_GID), ("NAMES", NAMES_GID), ("EXTRA", EXTRA_GID)):
        try:
            optional[name] = fetch_csv(gid, os.environ.get(f"{name}_CSV"))
        except Exception as e:
            log(f"WARNING: could not read {name.lower()} tab: {e}")
            optional[name] = None
    data = build(done_rows, progress_rows, optional["COLORS"], optional["FAMILIES"],
                 optional["SYNC_COLORS"], optional["DIFFICULTY"], optional["NAMES"], optional["EXTRA"])
    if not data["groups"]:
        raise RuntimeError("No categories found in the Progress tab; keeping the old data.")
    write_atomic(data, OUT_FILE)
    log(f"OK: {data['done']}/{data['total']} patterns, {data['stats']['videos']} videos, "
        f"{len(data['all'])} in overview -> {OUT_FILE}")
    return data


last_pending_check = None  # the HH:MM of the last look at the pending videos, so one minute counts once


def wait():
    """Sleep INTERVAL seconds, or less when the likes API asks for a sync or a pending video has gone public.
    Returns the asked-for row nr ("" without one), or None."""
    global last_pending_check
    end = time.time() + INTERVAL
    while time.time() < end:
        now = time.strftime("%H:%M")
        if now in PENDING_TIMES and now != last_pending_check:
            last_pending_check = now
            if pending_went_public():
                log("a pending video is public now")
                return ""
        if os.path.exists(SYNC_FLAG):
            try:
                with open(SYNC_FLAG, encoding="utf-8") as f:
                    nr = json.load(f).get("nr")
            except (OSError, ValueError, AttributeError):
                nr = None
            try:
                os.remove(SYNC_FLAG)  # first, so a new pattern during this sync asks again
            except OSError:
                pass
            return str(nr) if nr is not None else ""
        time.sleep(2)
    return None


def main():
    asked = None
    while True:
        # Google's CSV export can lag a few seconds behind a change: try again until the new row is in
        for attempt in range(6 if asked else 1):
            try:
                data = sync_once()
                if not asked or any(p.get("nr") == asked for p in data["patterns"]):
                    break
                log(f"pattern nr {asked} not in the export yet, trying again")
            except Exception as e:  # the old data.json stays in place
                log(f"ERROR: {e}")
                if INTERVAL == 0:
                    sys.exit(1)
            time.sleep(5)
        if INTERVAL == 0:
            break
        asked = wait()
        if asked is not None:
            log(f"sync asked for (new pattern nr {asked})" if asked else "sync asked for (update from the Sheet)")


if __name__ == "__main__":
    main()

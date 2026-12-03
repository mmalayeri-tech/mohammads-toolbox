#!/usr/bin/env python3
"""Fetch Star Trek + movie news RSS feeds and write data/news.json (stdlib only)."""
import html, json, re, sys, urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
import xml.etree.ElementTree as ET

FEEDS = [  # (source, category, url)
    ("TrekMovie", "trek", "https://trekmovie.com/feed/"),
    ("TrekCore", "trek", "https://trekcore.com/blog/feed/"),
    ("TrekNews", "trek", "https://treknews.net/feed/"),
    ("Deadline", "movies", "https://deadline.com/v/film/feed/"),
    ("Variety", "movies", "https://variety.com/v/film/feed/"),
    ("Hollywood Reporter", "movies", "https://www.hollywoodreporter.com/c/movies/feed/"),
    ("/Film", "movies", "https://www.slashfilm.com/feed/"),
    ("IGN", "movies", "https://feeds.feedburner.com/ign/movies-articles"),
    ("ComingSoon", "movies", "https://www.comingsoon.net/feed"),
]
TREK_WORDS = re.compile(r"star\s*trek|starfleet|strange new worlds|picard|spock|enterprise|starfleet academy|section 31|lower decks", re.I)
NS = {"content": "http://purl.org/rss/1.0/modules/content/", "media": "http://search.yahoo.com/mrss/"}
OUT = Path(__file__).resolve().parent.parent / "data" / "news.json"


def clean(text, limit=220):
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"(The post .* appeared first on .*\.?$)", "", text).strip()
    return text if len(text) <= limit else text[:limit].rsplit(" ", 1)[0] + "…"


def first_image(item):
    for tag in ("media:content", "media:thumbnail"):
        el = item.find(tag, NS)
        if el is not None and el.get("url"):
            return el.get("url")
    enc = item.find("enclosure")
    if enc is not None and (enc.get("type") or "").startswith("image"):
        return enc.get("url")
    body = (item.findtext("content:encoded", "", NS) or "") + (item.findtext("description") or "")
    m = re.search(r'<img[^>]+src="(https://[^"]+)"', body)
    return m.group(1) if m else None


def fetch(source, cat, url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (toolbox news reader)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        root = ET.fromstring(r.read())
    items = []
    for it in root.iter("item"):
        try:
            date = parsedate_to_datetime(it.findtext("pubDate")).astimezone(timezone.utc)
        except Exception:
            continue
        items.append({
            "title": clean(it.findtext("title"), 200),
            "link": (it.findtext("link") or "").strip(),
            "source": source,
            "cat": cat,
            "date": date.isoformat(),
            "summary": clean(it.findtext("description")),
            "image": first_image(it),
        })
    return items


def main():
    items, ok = [], 0
    for source, cat, url in FEEDS:
        try:
            got = fetch(source, cat, url)
            for g in got:  # Trek stories from movie sites count as Trek too
                if cat == "movies" and TREK_WORDS.search(g["title"] + " " + g["summary"]):
                    g["cat"] = "trek"
            items += got[:20]
            ok += 1
            print(f"{source}: {len(got)} items")
        except Exception as e:  # keep going if one feed is down
            print(f"{source}: FAILED {e}", file=sys.stderr)
    if not ok:
        sys.exit("all feeds failed; keeping old news.json")
    seen, uniq = set(), []
    for i in sorted(items, key=lambda x: x["date"], reverse=True):
        key = i["title"].lower()[:60]
        if key not in seen and i["link"].startswith("http"):
            seen.add(key)
            uniq.append(i)
    OUT.parent.mkdir(exist_ok=True)
    trek = [i for i in uniq if i["cat"] == "trek"][:35]
    movies = [i for i in uniq if i["cat"] == "movies"][:60]
    keep = sorted(trek + movies, key=lambda x: x["date"], reverse=True)
    OUT.write_text(json.dumps({"updated": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                               "items": keep}, ensure_ascii=False, indent=1))
    print(f"wrote {len(keep)} items ({len(trek)} trek, {len(movies)} movies)")


if __name__ == "__main__":
    main()

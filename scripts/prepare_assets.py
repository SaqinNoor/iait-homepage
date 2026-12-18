#!/usr/bin/env python3
"""Prepare the IAIT site assets from the archived source site.

Run from the site directory: python3 scripts/prepare_assets.py
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
SOURCE = SITE.parent / "source"
PUBLIC = SITE / "public"
TMP = Path(tempfile.mkdtemp(prefix="iait-assets-"))

CURRENT_COMMITTEE = "8th"
FORMER_COMMITTEES = ["7th", "6th", "5th", "4th", "3rd", "2nd", "1st"]

GALLERY_ALBUMS = [
    {
        "slug": "1st-inif",
        "name": "1st National IT Festival",
        "short": "1st INIF",
        "year": "2019",
        "description": "The festival that started it all: three days of competitions, showcases and firsts.",
    },
    {
        "slug": "2nd-inif",
        "name": "2nd National IT Festival",
        "short": "2nd INIF",
        "year": "2024",
        "description": "IAIT's second national gathering, bringing hundreds of students into one building.",
    },
    {
        "slug": "the-untold-algorithm",
        "name": "The Untold Algorithm",
        "short": "Untold Algorithm",
        "year": "2025",
        "description": "A hands-on workshop on the stories and structures hidden inside algorithms.",
    },
    {
        "slug": "workshop",
        "name": "Hands-on Workshops",
        "short": "Workshops",
        "year": "Archive",
        "description": "Small rooms, borrowed projectors and a lot of things built from scratch.",
    },
    {
        "slug": "tbs-wshop",
        "name": "TBS Workshop",
        "short": "TBS Workshop",
        "year": "Archive",
        "description": "A workshop series made for students who learn best with their hands on a keyboard.",
    },
    {
        "slug": "tournament",
        "name": "Esports & Tournaments",
        "short": "Tournaments",
        "year": "Archive",
        "description": "Brackets, late nights and the competitive side of IAIT.",
    },
    {
        "slug": "seminar",
        "name": "Seminars & Sessions",
        "short": "Seminars",
        "year": "Archive",
        "description": "Talks and sessions with people who have built things worth talking about.",
    },
    {
        "slug": "tahsan",
        "name": "Archive Fragments",
        "short": "Archive",
        "year": "Archive",
        "description": "A single frame kept from the archive.",
    },
]

EVENT_ASSETS = {
    "3rdinif-BJDtCuWx.jpg": ("3rd-national-it-festival-2026", "3rd IAIT National IT Festival", "16th October 2026", "2026", "national"),
    "11-DbXF-mg4.jpg": ("the-untold-algorithm-2025", "The Untold Algorithm", "15th February 2025", "2025", "workshop"),
    "10-Dprfqke9.jpg": ("2nd-national-it-festival-2024", "2nd IAIT National IT Festival", "20 September 2024", "2024", "national"),
    "9-Nk7sz5ML.jpg": ("into-the-animeverse-2023", "Into The Animeverse", "13 May 2023", "2023", "event"),
    "8-lkdUY2Gz.jpg": ("technology-behind-superheroes-2022", "Workshop on Technology Behind Superheroes", "01 April 2022", "2022", "workshop"),
    "7-DYLtmNRK.jpg": ("international-virtual-tech-showdown-2021", "Gharowa presents 1st International Virtual Tech Showdown", "27 August 2021", "2021", "event"),
    "6-BqFLjfgV.jpg": ("technophilia-2020", "IAIT Presents TECHNOPHILIA 1.0", "08 May 2020", "2020", "event"),
    "3-CMtFv4SL.jpg": ("intra-school-pubg-freefire-2020", "IAIT Intra School PUBG Mobile & Free Fire Championship", "06 March 2020", "2020", "tournament"),
    "2-lm5mY4k8.jpg": ("inter-institution-pubg-2019", "IAIT Inter Institution PUBG Mobile Championship 2019", "27 April 2019", "2019", "tournament"),
    "1-CL3p6H4e.jpg": ("1st-national-it-festival-2019", "First Security Islami Bank 1st IAIT National IT Festival 2019", "27 April 2019", "2019", "national"),
}


def run(cmd: list[str]) -> None:
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def convert(src: Path, dest: Path, size: str = "900x1200>") -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    run(["magick", str(src), "-auto-orient", "-resize", size, "-strip", "-quality", "82", str(dest)])


def slugify(value: str) -> str:
    value = value.lower().replace("&", " and ")
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return re.sub(r"-+", "-", value).strip("-") or "member"


def fetch(url: str, dest: Path) -> None:
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (IAIT archive rebuild)"})
    with urllib.request.urlopen(req, timeout=45) as response:
        dest.write_bytes(response.read())


def prepare_static() -> None:
    print("· fonts, logo and mascots")
    (PUBLIC / "fonts").mkdir(parents=True, exist_ok=True)

    shutil.copy2(SOURCE / "thumb.png", PUBLIC / "iait-logo.png")
    shutil.copy2(SOURCE / "assets-download" / "assets" / "maskot-CfTwfRib.png", PUBLIC / "noah.png")
    shutil.copy2(SOURCE / "assets-download" / "assets" / "maskot-2-CIyX5UI_.png", PUBLIC / "noah-open.png")

    voices = {
        "principal": ("principal-BNDYGAvd.jpg", "dr-shahan-ara-begum"),
        "head-teacher": ("hmaster-CwIF-dJd.jpg", "md-a-salam-khan"),
        "moderator": ("moderator-D0AR9OUu.jpg", "fida-hossain"),
    }
    for label, (filename, slug) in voices.items():
        src = SOURCE / "assets-download" / "assets" / filename
        convert(src, PUBLIC / "voices" / f"{slug}.webp", "800x1000>")


def prepare_events() -> list[dict]:
    print("· event artwork")
    (PUBLIC / "events").mkdir(parents=True, exist_ok=True)
    events = []
    for filename, (slug, title, date, year, kind) in EVENT_ASSETS.items():
        src = SOURCE / "assets-download" / "assets" / filename
        dest = PUBLIC / "events" / f"{slug}.webp"
        convert(src, dest, "1800x1800>")
        events.append({
            "slug": slug,
            "title": title,
            "date": date,
            "year": year,
            "kind": kind,
            "image": f"/events/{slug}.webp",
        })
    # Preserve the source ordering (newest first).
    order = list(EVENT_ASSETS)
    lookup = {entry["slug"]: entry for entry in events}
    return [lookup[EVENT_ASSETS[filename][0]] for filename in order]


def download_former_cards() -> list[dict]:
    grouped = json.loads((SOURCE / "rendered" / "executives-grouped.json").read_text())
    jobs = []
    for group in grouped:
        committee = group["committee"]
        for card in group["members"]:
            if not card.get("img"):
                continue
            url = "https://www.iaitorg.info" + card["img"]
            filename = urllib.parse.unquote(card["img"].rsplit("/", 1)[-1])
            safe = re.sub(r"[^A-Za-z0-9._-]+", "-", filename)
            jobs.append((committee, card, url, TMP / f"{committee}-{safe}"))

    failures = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        futures = {pool.submit(fetch, url, dest): (card["name"], url) for _, card, url, dest in jobs}
        for i, future in enumerate(as_completed(futures), 1):
            try:
                future.result()
            except Exception as exc:  # noqa: BLE001
                failures.append((futures[future], str(exc)))
            if i % 25 == 0 or i == len(jobs):
                print(f"  downloaded {i}/{len(jobs)}")

    downloaded = {}
    for committee, card, url, dest in jobs:
        downloaded[(committee, card["name"], card["img"])] = dest

    result = []
    for group in grouped:
        committee = group["committee"]
        members = []
        for card in group["members"]:
            image_path = None
            if card.get("img"):
                src = downloaded.get((committee, card["name"], card["img"]))
                if src and src.exists():
                    slug = f"{card['index'].zfill(2)}-{slugify(card['name'])}"
                    dest = PUBLIC / "exec" / committee.lower() / f"{slug}.webp"
                    try:
                        convert(src, dest)
                        image_path = f"/exec/{committee.lower()}/{slug}.webp"
                    except subprocess.CalledProcessError:
                        failures.append(((card["name"], card.get("img", "")), "image conversion failed"))
            members.append({
                "index": card["index"].zfill(2),
                "name": card["name"],
                "title": card["title"],
                "image": image_path,
                "links": card.get("links", []),
            })
        result.append({"committee": committee, "members": members})

    if failures:
        print(f"  ! {len(failures)} former images could not be prepared")
        for (name, url), error in failures:
            print(f"    - {name}: {error}")
    return result


def prepare_archived_7th() -> dict:
    print("· archived 7th executive portraits")
    data = json.loads((SOURCE / "rendered" / "executives.json").read_text())
    members = []
    for card in data["current"]["cards"]:
        filename = urllib.parse.unquote(card["img"].rsplit("/", 1)[-1])
        src = SOURCE / "assets-download" / "assets" / urllib.parse.quote(filename)
        # The archived filenames are URL-encoded in the folder listing.
        src = SOURCE / "assets-download" / "assets" / card["img"].rsplit("/", 1)[-1]
        if not src.exists():
            src = SOURCE / "assets-download" / "assets" / filename
        slug = f"{card['index'].zfill(2)}-{slugify(card['name'])}"
        dest = PUBLIC / "exec" / "7th" / f"{slug}.webp"
        convert(src, dest)
        members.append({
            "index": card["index"].zfill(2),
            "name": card["name"],
            "title": card["title"],
            "image": f"/exec/7th/{slug}.webp",
            "links": card.get("links", []),
        })
    return {"committee": "7th", "members": members}


def prepare_gallery() -> list[dict]:
    print("· gallery photographs")
    albums = []
    large_root = SOURCE / "gallery" / "large" / "gallery" / "large"
    for album in GALLERY_ALBUMS:
        src_dir = large_root / album["slug"]
        if not src_dir.exists():
            print(f"  ! missing gallery folder {src_dir}")
            continue
        dest_dir = PUBLIC / "gallery" / album["slug"]
        dest_dir.mkdir(parents=True, exist_ok=True)
        files = sorted(
            [p for p in src_dir.iterdir() if p.suffix.lower() in {".webp", ".jpg", ".jpeg", ".png"}],
            key=lambda p: [int(t) if t.isdigit() else t for t in re.split(r"(\d+)", p.name)],
        )
        images = []
        for src in files:
            shutil.copy2(src, dest_dir / src.name)
            images.append(f"/gallery/{album['slug']}/{src.name}")
        albums.append({**album, "count": len(images), "images": images})
    return albums


def main() -> None:
    PUBLIC.mkdir(parents=True, exist_ok=True)
    prepare_static()
    events = prepare_events()
    gallery = prepare_gallery()
    archived_7th = prepare_archived_7th()
    former = [archived_7th] + [g for g in download_former_cards() if g["committee"] != "7th"]

    data_dir = SITE / "data"
    data_dir.mkdir(parents=True, exist_ok=True)
    executives_path = data_dir / "executives.json"
    current = archived_7th
    if executives_path.exists():
        existing = json.loads(executives_path.read_text())
        if existing.get("current", {}).get("committee") == CURRENT_COMMITTEE:
            current = existing["current"]
    (data_dir / "events.json").write_text(json.dumps(events, indent=2) + "\n")
    (data_dir / "gallery.json").write_text(json.dumps(gallery, indent=2) + "\n")
    executives_path.write_text(json.dumps({"current": current, "former": former}, indent=2) + "\n")
    print("✓ asset preparation complete")
    print(f"  events: {len(events)} · gallery: {sum(a['count'] for a in gallery)} · executives: {len(current['members']) + sum(len(g['members']) for g in former)}")
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == "__main__":
    try:
        main()
    except KeyboardInterrupt:
        sys.exit(130)

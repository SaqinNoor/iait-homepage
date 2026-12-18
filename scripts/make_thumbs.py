#!/usr/bin/env python3
"""Generate small thumbnails for the homepage mosaic cards.

Run from the site directory: python3 scripts/make_thumbs.py
"""
from __future__ import annotations

import json
import subprocess
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
PUBLIC = SITE / "public"
THUMBS = PUBLIC / "thumbs"


def convert(src: Path, dest: Path, gravity: str, geometry: str) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(
        [
            "magick",
            str(src),
            "-auto-orient",
            "-resize",
            f"{geometry}^",
            "-gravity",
            gravity,
            "-background",
            "#0b0b0b",
            "-extent",
            geometry,
            "-strip",
            "-quality",
            "78",
            str(dest),
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def main() -> None:
    count = 0

    for src in sorted((PUBLIC / "exec" / "8th").glob("*.webp")):
        convert(src, THUMBS / "exec" / src.name, "north", "320x400")
        count += 1

    albums = json.loads((SITE / "data" / "gallery.json").read_text())
    for album in albums:
        for image in album["images"]:
            src = PUBLIC / image.lstrip("/")
            dest = THUMBS / "gallery" / album["slug"] / src.name
            convert(src, dest, "center", "400x300")
            count += 1

    print(f"✓ {count} thumbnails written to public/thumbs")


if __name__ == "__main__":
    main()

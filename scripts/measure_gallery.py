"""Record intrinsic sizes of gallery photos in data/gallery-dimensions.json.

The gallery pages use these dimensions as width/height attributes, so the
masonry keeps its layout while images load in lazily. Run this after the
gallery photos change.
"""

import json
import subprocess
from pathlib import Path

SITE = Path(__file__).resolve().parent.parent
PUBLIC = SITE / "public"
DEST = SITE / "data" / "gallery-dimensions.json"


def measure(path: Path) -> list[int]:
    output = subprocess.check_output(["identify", "-format", "%w %h", str(path)])
    width, height = output.decode().split()
    return [int(width), int(height)]


def main() -> None:
    sizes = {}
    for photo in sorted((PUBLIC / "gallery").rglob("*.webp")):
        sizes[f"/{photo.relative_to(PUBLIC)}"] = measure(photo)
    DEST.write_text(json.dumps(sizes, indent=0) + "\n")
    print(f"· measured {len(sizes)} gallery photos")


if __name__ == "__main__":
    main()

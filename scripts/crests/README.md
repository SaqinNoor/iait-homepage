# 7th EC crests

Generates the 7th Executive Committee crests as Adobe Illustrator `.ai` files
from `D:/Desktop/DMG Assets/7th EC Crest/Crest.ai` and `members.json`.

The Illustrator template is never edited: the generator copies it to a
temporary folder, fills the editable name / role / department lines, resizes
the red highlight bar behind each name, converts every text frame in the
document (including the static lines) to outlines, embeds linked artwork, and
saves one native, PDF-compatible `.ai` per member to
`D:/Desktop/DMG Assets/Exports/7th EC Crests`.

## Run

```powershell
cd D:\Projects\IAIT-Homepage
node scripts/crests/generate-crests.mjs
# or preview the resolved lines without opening Illustrator:
node scripts/crests/generate-crests.mjs --dry-run
```

Options:

```
--ai <path>       Crest.ai template (default: D:/Desktop/DMG Assets/7th EC Crest/Crest.ai)
--members <path>  member list JSON (default: scripts/crests/members.json)
--out <dir>       output folder (default: D:/Desktop/DMG Assets/Exports/7th EC Crests)
--only <indices>  regenerate only these cards, e.g. --only 01,06,15
--dry-run         print resolved names / roles / departments without Illustrator
--keep-work       keep the temporary Illustrator working folder
```

Requires Windows, Adobe Illustrator (COM automation), Node 18+ and `sharp`
installed in `scripts/id-cards` (`npm install` there, used for the preview).

## How each crest is filled

| Line | Rule |
| --- | --- |
| Name | Full name from `members.json`, uppercased, with the red highlight bar resized to fit |
| Role | Title before any parenthetical, uppercased (e.g. `VICE PRESIDENT`) |
| Department | Text inside the parentheses, uppercased, `AND` -> `&` (e.g. `DIGITAL MEDIA & GRAPHICS`); blank for `PRESIDENT` / `GENERAL SECRETARY` |

Overlong lines shrink automatically to stay inside the crest frame. All text
is converted to outlines before saving, so the `.ai` files have no live text
or font dependencies. The artboard is A4 (595.3 x 841.9 pt); when rasterized
it matches the reference export size of 2897 x 4096 px at 350 dpi.

Output folder:

```
01-asaduzzaman-proyash.ai ... 22-nahzat-mazneen-tanisha.ai
_preview.jpg       contact sheet of all generated crests
_manifest.json     resolved names, roles, departments and file names
```

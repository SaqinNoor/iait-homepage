# 8th EC birthday posts

Generates 1000 × 1000 birthday posts for the 8th executive committee from
`8th ec birthdate.xlsx`, `8th EC Birthday Template.psd`, `data/executives.json`
and the local photos in `public/exec/8th/`.

## Run

```powershell
cd D:\Projects\IAIT-Homepage\scripts\birthday-posts
node generate-birthday-posts.mjs
# or preview the resolved inputs without opening Photoshop:
node generate-birthday-posts.mjs --dry-run
```

Options:

```
--psd <path>     PSD template (default: D:/Desktop/DMG Assets/Templates/8th EC Birthday Template.psd)
--xlsx <path>    Excel birthdays (default: D:/Downloads/8th ec birthdate.xlsx)
--json <path>    executives.json (default: <site>/data/executives.json)
--out <dir>      output folder (default: D:/Desktop/DMG Assets/Exports/8th EC Birthday Posts)
--config <path>  aliases/notes config (default: config.json in this folder)
--dry-run        resolve inputs and print fields without running Photoshop
--keep-work      keep the temporary Photoshop working folder for debugging
```

Requires Windows, Adobe Photoshop (COM automation) and Node 18+. Install
dependencies once with `npm install`.

The source PSD is never edited: the generator copies it to a temporary folder,
edits the copy and exports PNG copies. Output goes to
`D:\Desktop\DMG Assets\Exports\8th EC Birthday Posts`:

```
<MM-DD>-<name-slug>-birthday.png   one 1000 x 1000 PNG per member (sorted by date)
_preview.jpg                       contact sheet of all generated posts
_manifest.json                     resolved fields, crops, skipped rows
README.md                          birthday schedule + missing members
```

## What gets put on the post

| Field | Source / rule |
| --- | --- |
| Role (`VICE PRESIDENT`, …) | Excel `Post`, uppercased |
| Department (`HUMAN RESOURCE`, …) | Excel `Department`, uppercased; `and` becomes `&`; omitted for President / General Secretary (the design shows only their role) |
| Name on the white strip | Canonical `executives.json` name when matched, otherwise the Excel name; parenthetical nicknames removed; uppercased |
| Photo | `executives.json` `image` → `public/exec/8th/<file>`, cropped with the same focus/zoom settings as the ID cards (`../id-cards/crops.mjs`) |
| Birthday / filename | Excel `Birth Date`, e.g. `18july` → 18 July → `07-18-...-birthday.png` |
| Overlong role/department or name | Automatically shrunk to fit the template's safe widths |

Excel names are matched to `executives.json` by normalised name (ignoring case,
punctuation and parenthetical nicknames). `config.json` holds explicit aliases
for Excel spelling differences:

- `Rakibul Mahin` → 05 `Rokibul Mahin`
- `Isteaker Ahmed Tawhid` → 07 `Ishtekar Ahamed Tawhid`
- `Zakaria Rouf Alvi` → 02 `Zakariar Rouf Alvi`

`config.json` also holds optional notes for members whose post cannot be
generated. All four previous notes were removed once the photos and Asbah's
`executives.json` entry were added.

## Current state

**22 of 22** Excel rows are generated. Every row now has a matching member in
`data/executives.json` and a local photo in `public/exec/8th/`:

- Asbah Mahbub was added as member 21 (`Joint Secretary of Research and
  Relation`) with photo `21-asbah-mahbub.webp`.
- Ishtekar Ahamed Tawhid (07), Md. Adib Ahsan Digonto (22) and Tahsin Sharif (23)
  now have real photos (`07-ishtekar-ahamed-tawhid.webp`,
  `22-md-adib-ahsan-digonto.webp`, `23-tahsin-sharif.webp`).
- Zunaid Hoque (08) uses the refreshed portrait `08-zunaid.webp` and its updated
  crop in `../id-cards/crops.mjs`.

No rows are skipped. If a new row is added later without a member or photo,
add the member under `data/executives.json` (or a note in `config.json`) and
rerun the generator.

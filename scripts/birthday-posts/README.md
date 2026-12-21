# 8th EC birthday posts

Generates 1000 × 1000 birthday posts for the 8th executive committee from
`data/8th ec birthdate.xlsx` (bundled in this folder), `8th EC Birthday Template.psd`,
`data/executives.json` and the local photos in `public/exec/8th/`.

Everything needed is in the repo except the PSD template, which stays in
`D:/Desktop/DMG Assets/Templates/8th EC Birthday Template.psd` by default
(pass `--psd <path>` to point somewhere else).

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
--xlsx <path>    Excel birthdays (default: data/8th ec birthdate.xlsx in this folder)
--json <path>    executives.json (default: <site>/data/executives.json)
--out <dir>      output folder (default: D:/Desktop/DMG Assets/Exports/8th EC Birthday Posts)
--config <path>  aliases/notes config (default: config.json in this folder)
--dry-run        resolve inputs and print fields without running Photoshop
--only <indices> regenerate only these members, e.g. --only 11,12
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
| Photo | `executives.json` `image` → `public/exec/8th/<file>`, cropped as a 1:1 square centred on the face with `scripts/birthday-posts/crops.mjs` (separate from the ID card crops) |
| Birthday / filename | Excel `Birth Date`, e.g. `18july` → 18 July → `07-18-...-birthday.png`; members listed under `config.json` `extras` (no date) get `<name>-birthday.png` |
| Overlong role/department or name | Automatically shrunk to fit the template's safe widths |

Excel names are matched to `executives.json` by normalised name (ignoring case,
punctuation and parenthetical nicknames). `config.json` holds explicit aliases
for Excel spelling differences:

- `Rakibul Mahin` → 05 `Rokibul Mahin`
- `Isteaker Ahmed Tawhid` → 07 `Ishtekar Ahamed Tawhid`
- `Zakaria Rouf Alvi` → 02 `Zakariar Rouf Alvi`

`config.json` also holds `extras`: members without a row in the birthday sheet
whose role/department come from `data/executives.json` and whose post is
generated without a date. Currently 06 Maisha Khan and 19 Zarin Anjum are
listed there.

## Current state

**24 of 24** EC members are generated: the 22 birthday-sheet rows plus the 2
undated extras. The `_preview.jpg` is a shareable dark mosaic with each
member's date badge, name, role and photo.

If a new row is added later without a member or photo, add the member under
`data/executives.json` (or a note in `config.json`) and rerun the generator.

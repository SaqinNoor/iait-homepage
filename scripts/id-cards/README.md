# IAIT EC ID card generator

Generates print-ready ID cards for the current (**8th**) executive committee from
`8th EC ID v2.psd`, `data/executives.json`, the photos in `public/exec/8th/`, a
response workbook and `scripts/id-cards/member-overrides.json`.

Each generated member gets the same two files as the existing Saqin export:

- `Front.png` — personalised side, `3713 × 5333 px`, 300 dpi
- `Back.png` — static back side, `3713 × 5333 px`, 300 dpi

Default output folder: **`D:\Desktop\DMG Assets\Exports\8th EC ID Cards`**
(it is deliberately outside `public/` because the cards contain phone numbers).

## Run

From the project root:

```powershell
node scripts/id-cards/generate-id-cards.mjs
```

or from this folder:

```powershell
npm run generate
```

Requirements:

- Windows with Adobe Photoshop installed (Photoshop 2026 was used; COM automation
  via `Photoshop.Application`).
- Node 18+ (built/tested with Node 26).
- Install dependencies once after cloning/pulling:
  `npm install --prefix scripts/id-cards` (or run `npm install` inside this
  folder). `node_modules` is ignored by git.

The run takes roughly 6–8 minutes because Photoshop exports 24 full-resolution
PNG files. Photoshop can be open or closed beforehand. A throw-away copy of the
PSD is opened and edited; the original PSD is never saved or modified.

## Options

```text
--psd <path>       PSD template
--xlsx <path>      Excel/CSV responses (default: bundled Batch-27 workbook)
--json <path>      executives.json
--out <dir>        output folder
--overrides <path> member overrides (default: member-overrides.json in this folder)
--dry-run          resolve inputs and print card fields without running Photoshop
--preview-only     rebuild _preview.jpg from existing Front.png files (no Photoshop)
--keep-work        keep the temporary working folder (manifest, crops, Photoshop log)
```

Defaults are defined at the top of `generate-id-cards.mjs`:

| Input | Default |
| --- | --- |
| PSD | `D:/Desktop/DMG Assets/8th EC ID/8th EC ID v2.psd` |
| Excel | `<this folder>/data/IAIT Panel Handover II Batch-27 (Responses).xlsx` |
| JSON | `<repo>/data/executives.json` |
| Photos | `<repo>/public/exec/8th` (resolved from each member's `image` path) |
| Overrides | `<this folder>/member-overrides.json` |
| Output | `D:/Desktop/DMG Assets/Exports/8th EC ID Cards` |

Two response workbooks are bundled in `scripts/id-cards/data/` so the script runs
without downloading anything:

- `IAIT Panel Handover II Batch-27 (Responses).xlsx` (default) — newer sheet with
  headers `Name`, `Your Mobile`, `E-Mail`; normalised to the standard fields.
  It has no Facebook column, so Facebook details come from
  `member-overrides.json`.
- `8th EC Information.csv` — older responses sheet with `Full Name`,
  `Your Phone Number?`, `E-Mail` and `Facebook ID link`. Pass it explicitly with
  `--xlsx "scripts/id-cards/data/8th EC Information.csv"` to use it instead.

Both workbooks leave 06 Maisha Khan and 19 Zarin Anjum without contact rows, so
their `member-overrides.json` entries fill phone/email with `N/A`. The generator
does not require a matching Excel row when a member's `phone` and `email` are
supplied in `member-overrides.json`.

## What gets put on the card

| Card field | Source / rule |
| --- | --- |
| Heading (`PRESIDENT`, `VICE PRESIDENT`, …) | Part before `of` in the JSON `title` |
| Department (`PROGRAMMING & ROBOTICS`, …) | Part after `of` in the JSON `title`; `and` is rendered as `&` |
| Department line for President / General Secretary | Hidden — these titles have no department |
| Large name | JSON `name`, with any parenthetical nickname removed, uppercased |
| Phone | Excel `Your Phone Number?` / `Your Mobile`, normalised to `+880 1XXX-XXXXXX`, unless overridden in `member-overrides.json` |
| Facebook row | Facebook profile name recorded in `member-overrides.json` (resolved from the Excel/JSON Facebook link, parenthetical nicknames removed), uppercased; `N/A` if no Facebook link exists |
| Email | Excel `E-Mail`, lowercased, unless overridden in `member-overrides.json` |
| Photo | JSON `image` → `public/exec/8th/<file>`, cropped to the octagon window |
| Title/name underlines | Resized and re-centred to match the new text |
| Overlong name / email / department | Automatically shrunk to fit the safe text width |

The card template has no date-of-birth field, so DOB from the sheet is not printed.

## Member overrides

`member-overrides.json` holds per-member card fixes keyed by `executives.json`
`index`:

- `facebookName` / `facebookUrl` - the member's Facebook profile name (as shown
  on their profile, with any `(NICKNAME)` part omitted) and resolved profile URL.
  The names were resolved from each Excel `Facebook ID link` (share links were
  opened in a logged-in browser); Md. Mikdad Jawad uses the link supplied by the
  user. All 20 members with a Facebook link, including 22 and 23, are recorded.
- `phone` / `email` - card contact overrides. Rokibul Mahin (05) uses
  `rokibul.mahin979@gmail.com` instead of the older Excel address. The Batch-27
  handover responses supply 07 Ishtekar (`01973233398`,
  `tawhidahmed7929@gmail.com`), 22 Digonto (`01540116133`), 23 Tahsin
  (`01829920785`, updated to `tahsinsharif003@gmail.com`) and new member 21
  Asbah Mahbub (`01710594031`, `asbahmahbub2010@gmail.com`). They are stored as
  overrides so cards still generate if the older responses workbook is used.
  Maisha Khan (06) and Zarin Anjum (19) have no response row in either workbook,
  so their overrides set phone and email to `N/A` for their cards.
- `excelName` - only needed when the canonical JSON name differs from the name in
  the Excel response. Zunaid (08) is `Zunaid Hoque` in JSON but `Zunaid` in the
  older sheet; the Batch-27 sheet spells 14 as `Md. Jawad Bin Kamal` and 24 as
  `Md Masud Hasan`, so those aliases are recorded too.

`data/executives.json` reflects the resolved names, sequential numbering and
photos for the current committee, including added member 21 Asbah Mahbub
(`Joint Secretary of Research and Relation`) and the replacement portrait for
08 Zunaid. The generator still strips any parenthetical nickname from names as a
safety net.

## Output layout

```text
Exports/8th EC ID Cards/
  01-borno-saha/
    Front.png
    Back.png
  02-zakariar-rouf-alvi/
    ...
  _preview.jpg       shareable dark mosaic preview of all generated fronts
  _manifest.json     generated/skipped members, roles, crop boxes, reasons
  README.md          short note listing members still missing and why
```

## Complete card set (current 8th data)

The generator creates a card when a member has a local photo and contact details
(from a response workbook or `member-overrides.json`); it never invents missing
data or uses a placeholder portrait.

All **24 of 24** members are generated. Maisha Khan (06) and Zarin Anjum (19)
have photos but no response row in either the 8th EC responses sheet or the
Batch-27 handover sheet, so their cards print `N/A` for phone and email (their
Facebook row is also `N/A`). If real contact details turn up later, replace the
`N/A` entries for 06 and 19 in `member-overrides.json` and rerun the command.
Photos must stay in `public/exec/8th/` only; never copy phone/email data into
`public/`.

## Photo framing

Photo crops are tuned per person in `crops.mjs` (`focus` + `zoom`) so faces and
upper bodies fill the frame rather than showing mostly background. Unknown photo
names fall back to a centred crop. Edit `crops.mjs` and rerun to reframe.

The photo window inside the PSD is `1444 × 1867 px`. Prepared crops are inserted
over `Shape 11` inside the existing photo group and clipped to the same octagon,
so the purple frame/overlay stays untouched.

## PSD assumptions

`photoshop-process.jsx` targets `8th EC ID v2.psd` and finds dynamic layers by
their stable PSD layer IDs:

- Front text layers: `42` (title), `64` (department), `239` (large name),
  `69` (phone), `73` (Facebook row), `75` (email)
- Front underline shapes: `82` (title bar), `240` (name bar)
- Front photo group: `237`, octagon clip base `235`, sample photo `236`
- Canvas crops: front `x = 0…3713`, back `x = 4033…7746`, `y = 0…5333`

If the PSD is re-exported with different layer IDs or layout, update those
constants in `photoshop-process.jsx`.

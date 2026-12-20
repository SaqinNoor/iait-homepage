# IAIT EC ID card generator

Generates print-ready ID cards for the current (**8th**) executive committee from
`8th EC ID v2.psd`, `data/executives.json`, the photos in `public/exec/8th/`, the
Excel responses file and `scripts/id-cards/member-overrides.json`.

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
- Dependencies are already installed in `scripts/id-cards/node_modules`. To
  reinstall: `npm install --prefix scripts/id-cards`.

The run takes roughly 5–7 minutes because Photoshop exports 18 full-resolution
PNG files. Photoshop can be open or closed beforehand. A throw-away copy of the
PSD is opened and edited; the original PSD is never saved or modified.

## Options

```text
--psd <path>       PSD template
--xlsx <path>      Excel responses
--json <path>      executives.json
--out <dir>        output folder
--overrides <path> member overrides (default: member-overrides.json in this folder)
--dry-run          resolve inputs and print card fields without running Photoshop
--keep-work        keep the temporary working folder (manifest, crops, Photoshop log)
```

Defaults are defined at the top of `generate-id-cards.mjs`:

| Input | Default |
| --- | --- |
| PSD | `D:/Desktop/DMG Assets/8th EC ID/8th EC ID v2.psd` |
| Excel | `D:/Downloads/8th EC Information (Responses).xlsx` |
| JSON | `<repo>/data/executives.json` |
| Photos | `<repo>/public/exec/8th` (resolved from each member's `image` path) |
| Overrides | `<this folder>/member-overrides.json` |
| Output | `D:/Desktop/DMG Assets/Exports/8th EC ID Cards` |

## What gets put on the card

| Card field | Source / rule |
| --- | --- |
| Heading (`PRESIDENT`, `VICE PRESIDENT`, …) | Part before `of` in the JSON `title` |
| Department (`PROGRAMMING & ROBOTICS`, …) | Part after `of` in the JSON `title`; `and` is rendered as `&` |
| Department line for President / General Secretary | Hidden — these titles have no department |
| Large name | JSON `name`, with any parenthetical nickname removed, uppercased |
| Phone | Excel `Your Phone Number?`, normalised to `+880 1XXX-XXXXXX` |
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
  user. All 20 members with a Facebook link, including 21 and 22, are recorded.
- `email` - card email override. Rokibul Mahin (05) uses
  `rokibul.mahin979@gmail.com` instead of the older Excel address.
- `excelName` - only needed when the canonical JSON name differs from the name in
  the Excel response. Zunaid (08) is `Zunaid Hoque` in JSON but `Zunaid` in Excel.

`data/executives.json` already reflects the name fixes (`Zunaid Hoque`, `Masud
Hasan`), Rokibul's new email and Mikdad's Facebook link. The generator still
strips any parenthetical nickname from names as a safety net.

## Output layout

```text
Exports/8th EC ID Cards/
  01-borno-saha/
    Front.png
    Back.png
  02-zakariar-rouf-alvi/
    ...
  _preview.jpg       contact sheet of all generated fronts
  _manifest.json     generated/skipped members, roles, crop boxes, reasons
  README.md          short note listing members still missing and why
```

## Skipped members (current 8th data)

The generator only creates a card when a member has **both** an Excel response
and a local photo in `public/exec/8th/`, because it will not invent missing data
or use a placeholder portrait.

Currently **18 of 23** members are generated. Five are skipped:

| # | Name | Missing |
| --- | --- | --- |
| 06 | Maisha Khan | no Excel row, no photo in `executives.json` (a photo exists in the Drive `Formal Photo (File responses)` folder) |
| 07 | Ishtekar Ahamed Tawhid | no Excel row, no photo |
| 19 | Zarin Anjum | no Excel row, no photo in `executives.json` (a photo exists in the Drive `Formal Photo (File responses)` folder) |
| 21 | Md. Adib Ahsan Digonto | Excel row exists, `image` is `null` / no local photo. The Excel Drive link points to a trashed blank 2 KB screenshot |
| 22 | Tahsin Sharif | Excel row exists, `image` is `null` / no local photo. The Excel Drive link points to a blank 2 KB screenshot |

To generate them later: save the real photo(s) under `public/exec/8th/`, point the
member's `image` in `data/executives.json` at the file(s), make sure they have an
Excel row (matched by name, ignoring case/punctuation/parenthetical nicknames),
then rerun the command. Photos must stay in `public/exec/8th/` only; never copy
phone/email data into `public/`.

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

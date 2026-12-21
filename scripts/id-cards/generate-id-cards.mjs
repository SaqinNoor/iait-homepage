#!/usr/bin/env node
/**
 * Generate print-ready ID cards for the current (8th) IAIT executive committee.
 *
 * Data sources
 *   - data/executives.json                names, canonical titles, photo paths
 *   - scripts/id-cards/data/*.xlsx|csv     phone, email, Facebook link
 *     (bundled Batch-27 handover workbook by default; the older responses CSV
 *     and any other workbook with compatible headers can be passed via --xlsx)
 *   - public/exec/8th/*.webp              member photos
 *   - 8th EC ID v2.psd                    front/back template (edited via Photoshop)
 *   - member-overrides.json               Facebook profile names, phone/email/name fixes
 *
 * For every member with a local photo and contact details (from the Excel
 * responses or member-overrides.json), this writes <out>/<index-slug>/Front.png
 * and Back.png (3713 x 5333 px, 300 dpi), plus a _preview.jpg contact sheet and
 * _manifest.json in <out>.
 *
 * Run:
 *   node scripts/id-cards/generate-id-cards.mjs
 *
 * Options:
 *   --psd <path>       PSD template   (default: D:/Desktop/DMG Assets/8th EC ID/8th EC ID v2.psd)
 *   --xlsx <path>      Excel/CSV responses (default: bundled Batch-27 workbook)
 *   --json <path>      executives.json (default: <site>/data/executives.json)
 *   --out <dir>        output folder  (default: D:/Desktop/DMG Assets/Exports/8th EC ID Cards)
 *   --overrides <path> member overrides (default: <this folder>/member-overrides.json)
 *   --dry-run          resolve inputs and print the card fields without running Photoshop
 *   --only <indices>   regenerate only these card indices, e.g. --only 17,21,23
 *   --preview-only     rebuild _preview.jpg from existing Front.png files (no Photoshop)
 *   --keep-work        keep the temporary Photoshop working folder for debugging
 *
 * Requirements: Windows, Adobe Photoshop (COM automation), Node 18+.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import XLSX from 'xlsx';
import sharp from 'sharp';
import { CROPS, PHOTO_WINDOW, cropBox } from './crops.mjs';
import { buildMosaic } from '../lib/preview-mosaic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_ROOT = path.join(SITE_ROOT, 'public');
const PS_SCRIPT = path.join(__dirname, 'photoshop-process.jsx');

const DEFAULTS = {
  psd: 'D:/Desktop/DMG Assets/8th EC ID/8th EC ID v2.psd',
  xlsx: path.join(__dirname, 'data', 'IAIT Panel Handover II Batch-27 (Responses).xlsx'),
  json: path.join(SITE_ROOT, 'data', 'executives.json'),
  out: 'D:/Desktop/DMG Assets/Exports/8th EC ID Cards',
  overrides: path.join(__dirname, 'member-overrides.json'),
};

const FRONT_SIZE = { width: 3713, height: 5333 };
const BACK_CROP = [4033, 0, 7746, 5333];

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key === 'help' || key === 'keepWork' || key === 'dryRun' || key === 'previewOnly') {
      out[key] = true;
    } else {
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) throw new Error(`Missing value for ${a}`);
      out[key] = next;
      i++;
    }
  }
  return out;
}

const toPosix = (p) => String(p).replace(/\\/g, '/');
/** Remove a parenthetical nickname, e.g. "Masud Hasan (Mahmud)" -> "Masud Hasan". */
const stripParenthetical = (s) =>
  String(s ?? '')
    .replace(/\s*\([^)]*\)\s*/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const normName = (s) =>
  String(s ?? '')
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Convert a Bangladeshi mobile number to the template's +880 1XXX-XXXXXX style. */
function formatPhone(raw) {
  const original = String(raw ?? '').trim();
  let d = original.replace(/\D/g, '');
  if (d.startsWith('880')) d = d.slice(3);
  else if (d.startsWith('0')) d = d.slice(1);
  if (/^1\d{9}$/.test(d)) return `+880 ${d.slice(0, 4)}-${d.slice(4)}`;
  return original;
}

/** "Vice President of Digital Media and Graphics" -> role + department lines. */
function splitTitle(title) {
  const m = String(title ?? '').trim().match(/^(.*?)\s+of\s+(.*)$/i);
  const role = (m ? m[1] : title).trim().toUpperCase();
  const dept = (m ? m[2] : '')
    .replace(/\band\b/gi, '&')
    .replace(/\s+/g, ' ')
    .trim()
    .toUpperCase();
  return { role, dept };
}

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const RESPONSE_COLUMNS = {
  'Full Name': ['Full Name', 'Name'],
  'E-Mail': ['E-Mail', 'Email'],
  'Your Phone Number?': ['Your Phone Number?', 'Your Mobile', 'Mobile Number', 'Phone Number'],
  'Facebook ID link': ['Facebook ID link', 'Facebook Link'],
};

function loadExcelResponses(xlsxPath) {
  const wb = XLSX.readFile(xlsxPath);
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error(`No worksheet found in ${xlsxPath}`);
  const rawRows = XLSX.utils.sheet_to_json(sheet, { defval: '', raw: true });
  const rows = rawRows.map((r) => {
    const cleaned = {};
    for (const [k, v] of Object.entries(r)) cleaned[String(k).trim()] = typeof v === 'string' ? v.trim() : v;
    // Accept both the original 8th EC responses sheet ("Full Name", "Your Phone
    // Number?") and the Batch-27 handover sheet ("Name", "Your Mobile").
    const normalized = { ...cleaned };
    for (const [canonical, aliases] of Object.entries(RESPONSE_COLUMNS)) {
      let value;
      for (const key of aliases) {
        if (cleaned[key] !== undefined && cleaned[key] !== '') {
          value = cleaned[key];
          break;
        }
      }
      if (value === undefined) {
        for (const key of aliases) {
          if (key in cleaned) {
            value = cleaned[key];
            break;
          }
        }
      }
      if (value !== undefined) normalized[canonical] = typeof value === 'string' ? value.trim() : value;
    }
    if (normalized['Facebook ID link'] === undefined) normalized['Facebook ID link'] = '';
    return normalized;
  });
  const first = rows[0] ?? {};
  for (const col of ['Full Name', 'E-Mail', 'Your Phone Number?']) {
    if (!(col in first)) throw new Error(`Excel sheet is missing the expected column "${col}".`);
  }
  return rows;
}

async function preparePhoto(src, dest, cfg) {
  const meta = await sharp(src).metadata();
  const box = cropBox(meta, cfg);
  await sharp(src)
    .rotate()
    .extract(box)
    .resize(PHOTO_WINDOW.width, PHOTO_WINDOW.height, { fit: 'fill', kernel: 'lanczos3' })
    .sharpen({ sigma: 0.6 })
    .png({ compressionLevel: 6 })
    .toFile(dest);
  return box;
}

async function buildPreviewSheet(jobs, previewPath, meta = {}) {
  if (!jobs.length) return;
  const items = jobs.map((j) => ({
    badge: j.meta.index,
    name: j.meta.name,
    meta: j.meta.title,
    imagePath: j.frontOut,
  }));
  const total = meta.totalMembers ?? jobs.length;
  const skipped = meta.skipped ?? 0;
  const statusText = skipped ? `${jobs.length} / ${total} · ${skipped} SKIPPED` : `${jobs.length} / ${total} READY`;
  return buildMosaic({
    outPath: previewPath,
    title: `${meta.committee ?? '8th'} EC ID Cards`,
    subtitle: `${jobs.length} of ${total} members · front-side preview · 3713 × 5333 PNG @ 300 dpi`,
    statusText,
    statusTone: skipped ? 'warn' : 'ok',
    footer: `Source: 8th EC ID v2.psd · generated ${new Date().toISOString().slice(0, 10)}`,
    columns: 6,
    cardWidth: 300,
    cardHeight: Math.round((300 * FRONT_SIZE.height) / FRONT_SIZE.width),
    gap: 20,
    labelHeight: 62,
    radius: 14,
    items,
  });
}

function runPhotoshop(runJsxPath, logPath) {
  const jsx = toPosix(runJsxPath).replace(/'/g, "''");
  const cmd = [
    "$ErrorActionPreference='Stop'",
    '$ps = New-Object -ComObject Photoshop.Application',
    `$ps.DoJavaScriptFile('${jsx}')`,
  ].join('; ');
  const res = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', cmd],
    { encoding: 'utf8', timeout: 15 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 }
  );
  let log = '';
  try {
    log = fs.readFileSync(logPath, 'utf8');
  } catch {}
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const detail = [log, res.stderr, res.stdout].filter(Boolean).join('\n---\n').trim();
    throw new Error(`Photoshop automation failed${detail ? `:\n${detail.slice(-5000)}` : ` (exit ${res.status})`}`);
  }
  return log;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }
  const paths = {
    psd: path.resolve(args.psd ?? DEFAULTS.psd),
    xlsx: path.resolve(args.xlsx ?? DEFAULTS.xlsx),
    json: path.resolve(args.json ?? DEFAULTS.json),
    out: path.resolve(args.out ?? DEFAULTS.out),
    overrides: path.resolve(args.overrides ?? DEFAULTS.overrides),
  };
  for (const [label, p] of [
    ['PSD template', paths.psd],
    ['Excel responses', paths.xlsx],
    ['executives.json', paths.json],
    ['member overrides', paths.overrides],
  ]) {
    if (!fs.existsSync(p)) throw new Error(`${label} not found: ${p}`);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iait-id-cards-'));
  const workPhotos = path.join(workDir, 'photos');
  fs.mkdirSync(workPhotos, { recursive: true });
  fs.mkdirSync(paths.out, { recursive: true });

  const execData = JSON.parse(fs.readFileSync(paths.json, 'utf8'));
  const members = execData?.current?.members;
  if (!Array.isArray(members)) throw new Error('executives.json has no current.members array.');

  const overridesData = JSON.parse(fs.readFileSync(paths.overrides, 'utf8'));
  const memberOverrides = overridesData?.members ?? {};

  const rows = loadExcelResponses(paths.xlsx);
  const rowByName = new Map();
  for (const row of rows) {
    const rawName = row['Full Name'];
    const keys = new Set([normName(rawName), normName(stripParenthetical(rawName))]);
    for (const key of keys) {
      if (!key) continue;
      const prev = rowByName.get(key);
      // If somebody submitted twice, keep the most recent response.
      if (!prev || Number(row.Timestamp) >= Number(prev.Timestamp)) rowByName.set(key, row);
    }
  }

  const jobs = [];
  const skipped = [];
  const summary = [];

  for (const m of members) {
    const index = String(m.index ?? '').padStart(2, '0');
    const override = memberOverrides[index] ?? {};
    const displayName = stripParenthetical(m.name);
    const lookupNames = [m.name, displayName, override.excelName].filter(Boolean);
    const row = lookupNames.map((n) => rowByName.get(normName(n))).find(Boolean) ?? null;
    const imagePath = m.image ? path.join(PUBLIC_ROOT, m.image.replace(/^\/+/, '')) : null;
    const phoneRaw = override.phone ?? row?.['Your Phone Number?'] ?? '';
    const emailRaw = override.email ?? row?.['E-Mail'] ?? '';
    const reasons = [];
    if (!String(phoneRaw).trim()) reasons.push('no phone number (Excel responses row or member-overrides.json)');
    if (!String(emailRaw).trim()) reasons.push('no email (Excel responses row or member-overrides.json)');
    if (!imagePath) reasons.push('no photo listed in executives.json');
    else if (!fs.existsSync(imagePath)) reasons.push(`photo file missing (${imagePath})`);
    if (reasons.length) {
      skipped.push({ index, name: displayName, title: m.title ?? '', reasons, note: override.note ?? null });
      continue;
    }

    const { role, dept } = splitTitle(m.title);
    const nameUpper = displayName.toUpperCase();
    const slug = path.basename(imagePath).replace(/\.(webp|png|jpe?g)$/i, '');
    const photoName = `${slug}.png`;
    const preparedPhoto = path.join(workPhotos, photoName);
    const cfg = CROPS[path.basename(imagePath)] ?? { focus: [0.5, 0.5], zoom: 1.0 };
    const box = await preparePhoto(imagePath, preparedPhoto, cfg);

    // Facebook row: show the member's Facebook profile name (from
    // member-overrides.json, resolved from the Excel/JSON Facebook link),
    // without any parenthetical nickname. Fall back to the card name only if
    // a link exists but no Facebook name has been recorded yet.
    const fbCell = String(row?.['Facebook ID link'] ?? '').trim();
    const jsonFb = Array.isArray(m.links)
      ? m.links.find((l) => /facebook\.com/i.test(String(l)))
      : null;
    const excelFb = /facebook\.com/i.test(fbCell) ? fbCell : null;
    const fbUrl = override.facebookUrl || excelFb || jsonFb || null;
    const fbName = stripParenthetical(override.facebookName ?? '');
    const fbText = fbName ? fbName.toUpperCase() : fbUrl ? nameUpper : 'N/A';
    const fbNameSource = fbName ? 'member-overrides.json' : fbUrl ? 'fallback:member-name' : null;

    const dir = path.join(paths.out, slug);
    const phone = formatPhone(phoneRaw);
    const rawEmail = String(emailRaw).trim();
    const email = /^n\/a$/i.test(rawEmail) ? 'N/A' : rawEmail.toLowerCase();
    const job = {
      id: `${index} ${displayName}`,
      dir: toPosix(dir),
      frontOut: toPosix(path.join(dir, 'Front.png')),
      photo: toPosix(preparedPhoto),
      title: role,
      dept,
      nameUpper,
      phone,
      fbText,
      email,
      meta: {
        index,
        folder: slug,
        name: displayName,
        title: m.title,
        role,
        department: dept,
        image: m.image,
        sourcePhoto: path.basename(imagePath),
        cropBox: box,
        facebookName: fbName || null,
        facebookUrl: fbUrl,
        facebookNameSource: fbNameSource,
      },
    };
    jobs.push(job);
    summary.push(job);
  }

  if (!jobs.length) {
    console.log('No members have both a local photo and contact details. Nothing to generate.');
    for (const s of skipped) console.log(`  skip ${s.index} ${s.name}: ${s.reasons.join('; ')}`);
    return;
  }

  if (args.dryRun) {
    console.log(`Dry run: ${jobs.length} card(s) resolved, ${skipped.length} skipped.`);
    for (const j of jobs) {
      console.log(
        `  ${j.meta.index} ${j.meta.folder}: name="${j.nameUpper}" fb="${j.fbText}" email="${j.email}" phone="${j.phone}"`
      );
    }
    for (const s of skipped) console.log(`  skip ${s.index} ${s.name}: ${s.reasons.join('; ')}`);
    if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  if (args.previewOnly) {
    const previewPath = path.join(paths.out, '_preview.jpg');
    for (const j of jobs) {
      const st = fs.statSync(j.frontOut, { throwIfNoEntry: false });
      if (!st || st.size < 1000) throw new Error(`Front.png missing or empty for ${j.id}: ${j.frontOut}`);
    }
    await buildPreviewSheet(jobs, previewPath, {
      committee: execData?.current?.committee ?? '8th',
      totalMembers: members.length,
      skipped: skipped.length,
    });
    console.log(`Preview rebuilt: ${previewPath} (${jobs.length} card(s))`);
    if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  // --only <indices>: re-export just the selected cards (manifest/preview still
  // cover every resolved member).
  let runJobs = jobs;
  if (args.only) {
    const wanted = new Set(
      String(args.only)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.padStart(2, '0'))
    );
    for (const idx of wanted) {
      if (!jobs.some((j) => j.meta.index === idx)) {
        throw new Error(`--only ${idx} does not match a resolved card.`);
      }
    }
    runJobs = jobs.filter((j) => wanted.has(j.meta.index));
  }

  // Work on a copy of the PSD so the original template can never be overwritten.
  const templateCopy = path.join(workDir, 'template.psd');
  fs.copyFileSync(paths.psd, templateCopy);
  const backOut = path.join(workDir, 'back.png');
  const manifestPath = path.join(workDir, 'manifest.json');
  const logPath = path.join(workDir, 'photoshop.log');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify({ templatePsd: toPosix(templateCopy), backOut: toPosix(backOut), jobs: runJobs }, null, 2)
  );
  const runJsxPath = path.join(workDir, 'run.jsx');
  fs.writeFileSync(
    runJsxPath,
    [
      '#target photoshop',
      `var ID_CARD_MANIFEST_PATH = ${JSON.stringify(toPosix(manifestPath))};`,
      `var ID_CARD_LOG_PATH = ${JSON.stringify(toPosix(logPath))};`,
      `$.evalFile(new File(${JSON.stringify(toPosix(PS_SCRIPT))}));`,
      '',
    ].join('\n')
  );

  console.log(`Generating ${runJobs.length} ID card set(s) with Photoshop...`);
  const started = Date.now();
  runPhotoshop(runJsxPath, logPath);

  // Verify all front exports arrived, then place the same static Back.png beside each.
  for (const job of runJobs) {
    if (!fs.existsSync(job.dir)) throw new Error(`Photoshop did not create ${job.dir}`);
    const st = fs.statSync(job.frontOut, { throwIfNoEntry: false });
    if (!st || st.size < 1000) throw new Error(`Front.png missing or empty for ${job.id}: ${job.frontOut}`);
    fs.copyFileSync(backOut, path.join(job.dir, 'Back.png'));
  }

  // Confirm dimensions of the first output (all photos go through the same export path).
  const firstMeta = await sharp(runJobs[0].frontOut).metadata();
  if (firstMeta.width !== FRONT_SIZE.width || firstMeta.height !== FRONT_SIZE.height) {
    throw new Error(`Unexpected export size ${firstMeta.width}x${firstMeta.height}; expected 3713x5333.`);
  }

  const previewPath = path.join(paths.out, '_preview.jpg');
  await buildPreviewSheet(jobs, previewPath, {
    committee: execData?.current?.committee ?? '8th',
    totalMembers: members.length,
    skipped: skipped.length,
  });

  const manifestOut = {
    generatedAt: new Date().toISOString(),
    committee: execData?.current?.committee ?? '8th',
    template: toPosix(paths.psd),
    sources: {
      executivesJson: toPosix(paths.json),
      excel: toPosix(paths.xlsx),
      photos: toPosix(path.join(PUBLIC_ROOT, 'exec', execData?.current?.committee ?? '8th')),
      overrides: toPosix(paths.overrides),
    },
    output: {
      front: `${FRONT_SIZE.width}x${FRONT_SIZE.height} PNG (matches the PSD front crop, 300 dpi)`,
      back: `${FRONT_SIZE.width}x${FRONT_SIZE.height} PNG (static PSD back crop, 300 dpi)`,
    },
    counts: { totalMembers: members.length, generated: jobs.length, skipped: skipped.length },
    cards: jobs.map((j) => ({ ...j.meta, folder: j.meta.folder })),
    skipped,
  };
  fs.writeFileSync(path.join(paths.out, '_manifest.json'), JSON.stringify(manifestOut, null, 2));

  // Small human-readable note beside the exports listing who is still missing.
  const readmeLines = [
    `# ${manifestOut.committee} EC ID Cards - missing members`,
    '',
    `Generated: ${jobs.length} of ${members.length} members.`,
    '',
  ];
  if (!skipped.length) {
    readmeLines.push('All members have cards.');
  } else {
    readmeLines.push(`The following ${skipped.length} member(s) do not have cards yet:`, '');
    readmeLines.push('| # | Name | Reason |', '| --- | --- | --- |');
    for (const s of skipped) {
      const reason = (s.note || s.reasons.join('; ')).replace(/\|/g, '\\|');
      readmeLines.push(`| ${s.index} | ${s.name} | ${reason} |`);
    }
    readmeLines.push(
      '',
      'To finish them: save the real photos under `public/exec/8th/`, set each member\'s `image` in `data/executives.json`, add their phone/email to the Excel responses or `member-overrides.json`, then rerun `node scripts/id-cards/generate-id-cards.mjs`.'
    );
  }
  fs.writeFileSync(path.join(paths.out, 'README.md'), readmeLines.join('\n') + '\n');

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Done in ${secs}s -> ${paths.out}`);
  console.log(`  ${jobs.length} front/back sets, preview: _preview.jpg, manifest: _manifest.json`);
  if (skipped.length) {
    console.log(`  Skipped ${skipped.length} of ${members.length} member(s):`);
    for (const s of skipped) console.log(`    - ${s.index} ${s.name}: ${s.reasons.join('; ')}`);
  }
  if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
  else console.log(`  Work folder kept at ${workDir}`);
}

main().catch((err) => {
  console.error(`\nError: ${err?.message ?? err}`);
  process.exitCode = 1;
});

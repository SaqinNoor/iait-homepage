#!/usr/bin/env node
/**
 * Generate 1000 x 1000 birthday posts for the 8th IAIT executive committee.
 *
 * Data sources
 *   - 8th ec birthdate.xlsx                 names, posts, departments, birthdays
 *   - data/executives.json                  canonical names + local photo paths
 *   - public/exec/8th/*.webp                member photos
 *   - 8th EC Birthday Template.psd          template (edited via Photoshop)
 *   - config.json                           Excel-name aliases and skip notes
 *
 * For every Excel row with a usable photo this writes
 * <out>/<MM-DD>-<name-slug>-birthday.png (1000 x 1000), plus _preview.jpg,
 * _manifest.json and README.md in <out>. Rows without a photo are skipped and
 * listed in README.md.
 *
 * Run:
 *   node scripts/birthday-posts/generate-birthday-posts.mjs
 *
 * Options:
 *   --psd <path>     PSD template (default: D:/Desktop/DMG Assets/Templates/8th EC Birthday Template.psd)
 *   --xlsx <path>    Excel birthdays (default: data/8th ec birthdate.xlsx in this folder)
 *   --json <path>    executives.json (default: <site>/data/executives.json)
 *   --out <dir>      output folder (default: D:/Desktop/DMG Assets/Exports/8th EC Birthday Posts)
 *   --config <path>  aliases/notes config (default: <this folder>/config.json)
 *   --dry-run        resolve inputs and print fields without running Photoshop
 *   --only <indices> regenerate only these members, e.g. --only 11,12
 *   --keep-work      keep the temporary Photoshop working folder for debugging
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
import { BIRTHDAY_CROPS, BIRTHDAY_PHOTO, birthdayCropBox } from './crops.mjs';
import { buildMosaic } from '../lib/preview-mosaic.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SITE_ROOT = path.resolve(__dirname, '..', '..');
const PUBLIC_ROOT = path.join(SITE_ROOT, 'public');
const PS_SCRIPT = path.join(__dirname, 'photoshop-process.jsx');

const DEFAULTS = {
  psd: 'D:/Desktop/DMG Assets/Templates/8th EC Birthday Template.psd',
  xlsx: path.join(__dirname, 'data', '8th ec birthdate.xlsx'),
  json: path.join(SITE_ROOT, 'data', 'executives.json'),
  out: 'D:/Desktop/DMG Assets/Exports/8th EC Birthday Posts',
  config: path.join(__dirname, 'config.json'),
};

const POST_SIZE = { width: 1000, height: 1000 };
// The photo window in the PSD is 420 x 446 px. Prepare at 2x for crisp edges.
const PHOTO_TARGET = BIRTHDAY_PHOTO;

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTH_NUMBERS = {};
for (let i = 0; i < MONTH_NAMES.length; i++) {
  const full = MONTH_NAMES[i].toLowerCase();
  MONTH_NUMBERS[full] = i + 1;
  MONTH_NUMBERS[full.slice(0, 3)] = i + 1;
}

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key === 'help' || key === 'keepWork' || key === 'dryRun') {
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
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const slugify = (s) => normName(s).replace(/\s+/g, '-');

/** Split "Joint Secretary of Administration" into role + department. */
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

/** Parse values like "18july", "18 July", "July 18" or "18-jul". */
function parseBirthDate(raw) {
  const original = String(raw ?? '').trim();
  const s = original.toLowerCase().replace(/[.,]/g, ' ').replace(/\s+/g, ' ').trim();
  let day;
  let monthWord;
  let m = s.match(/^(\d{1,2})\s*([a-z]+)$/);
  if (m) {
    day = Number(m[1]);
    monthWord = m[2];
  } else {
    m = s.match(/^([a-z]+)\s*(\d{1,2})$/);
    if (!m) throw new Error(`Could not parse birth date "${original}"`);
    monthWord = m[1];
    day = Number(m[2]);
  }
  const month = MONTH_NUMBERS[monthWord];
  if (!month) throw new Error(`Unknown month in birth date "${original}"`);
  const maxDay = new Date(2024, month, 0).getDate();
  if (!Number.isInteger(day) || day < 1 || day > maxDay) {
    throw new Error(`Invalid day in birth date "${original}"`);
  }
  return {
    month,
    day,
    monthName: MONTH_NAMES[month - 1],
    label: `${day} ${MONTH_NAMES[month - 1]}`,
  };
}

/** Read the Department-wise sheet, finding the header row automatically. */
function loadBirthdayRows(xlsxPath) {
  const wb = XLSX.readFile(xlsxPath, { cellDates: false });
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error(`No worksheet found in ${xlsxPath}`);
  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  const headerIndex = matrix.findIndex((row) => {
    const cells = row.map((c) => normName(c));
    return cells.includes('name') && cells.includes('birth date');
  });
  if (headerIndex < 0) throw new Error('Could not find a header row with "Name" and "Birth Date".');
  const header = matrix[headerIndex].map((c) => normName(c));
  const col = (label) => {
    const idx = header.indexOf(label);
    if (idx < 0) throw new Error(`Excel sheet is missing the expected column "${label}".`);
    return idx;
  };
  const idx = {
    name: col('name'),
    department: col('department'),
    post: col('post'),
    birth: col('birth date'),
  };

  const rows = [];
  for (let i = headerIndex + 1; i < matrix.length; i++) {
    const r = matrix[i] ?? [];
    const name = String(r[idx.name] ?? '').trim();
    const birth = String(r[idx.birth] ?? '').trim();
    const department = String(r[idx.department] ?? '').trim();
    const post = String(r[idx.post] ?? '').trim();
    if (!name && !birth && !department && !post) continue; // blank spacer row
    if (!name) throw new Error(`Excel row ${i + 1} has a birth date/post but no name.`);
    rows.push({
      excelRow: i + 1,
      name,
      department,
      post,
      birthRaw: birth,
      birth: parseBirthDate(birth),
    });
  }
  return rows;
}

async function preparePhoto(src, dest, cfg) {
  const meta = await sharp(src).metadata();
  const box = birthdayCropBox(meta, cfg);
  await sharp(src)
    .rotate()
    .extract(box)
    // Square source crop -> window size; the 6% vertical difference between
    // 1:1 and 420x446 is negligible and avoids trimming anyone at the edges.
    .resize(PHOTO_TARGET.width, PHOTO_TARGET.height, {
      fit: 'fill',
      kernel: 'lanczos3',
    })
    .sharpen({ sigma: 0.6 })
    .png({ compressionLevel: 6 })
    .toFile(dest);
  return box;
}

async function buildPreviewSheet(posts, previewPath, meta) {
  if (!posts.length) return;
  const items = posts.map((p) => ({
    badge: p.undated
      ? 'NO DATE'
      : `${p.day} ${p.monthName.slice(0, 3).toUpperCase()}`,
    name: p.nameUpper,
    meta: p.role + (p.department ? ` · ${p.department}` : ''),
    imagePath: p.out,
  }));
  const undated = posts.filter((p) => p.undated).length;
  const notes = [];
  if (meta.skipped) notes.push(`${meta.skipped} skipped`);
  if (undated) notes.push(`${undated} without a date`);
  const statusText = notes.length
    ? `${posts.length} POSTS · ${notes.join(' · ').toUpperCase()}`
    : `${posts.length} / ${meta.totalMembers} READY`;
  return buildMosaic({
    outPath: previewPath,
    title: `${meta.committee} EC Birthday Posts`,
    subtitle: `${posts.length} of ${meta.totalMembers} EC members · 1000 × 1000 PNG · role, department & photo preview`,
    statusText,
    statusTone: notes.length ? 'warn' : 'ok',
    footer: `Source: 8th EC Birthday Template.psd · generated ${new Date().toISOString().slice(0, 10)}`,
    columns: 6,
    cardWidth: 300,
    cardHeight: 300,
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
    throw new Error(
      `Photoshop automation failed${detail ? `:\n${detail.slice(-5000)}` : ` (exit ${res.status})`}`
    );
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
    config: path.resolve(args.config ?? DEFAULTS.config),
  };
  for (const [label, p] of [
    ['PSD template', paths.psd],
    ['Excel birthdays', paths.xlsx],
    ['executives.json', paths.json],
    ['config', paths.config],
  ]) {
    if (!fs.existsSync(p)) throw new Error(`${label} not found: ${p}`);
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iait-birthday-posts-'));
  const workPhotos = path.join(workDir, 'photos');
  fs.mkdirSync(workPhotos, { recursive: true });
  fs.mkdirSync(paths.out, { recursive: true });

  const execData = JSON.parse(fs.readFileSync(paths.json, 'utf8'));
  const members = execData?.current?.members;
  if (!Array.isArray(members)) throw new Error('executives.json has no current.members array.');

  const config = JSON.parse(fs.readFileSync(paths.config, 'utf8'));
  const aliasByNorm = new Map();
  for (const [excelName, index] of Object.entries(config?.nameAliases ?? {})) {
    aliasByNorm.set(normName(excelName), String(index).padStart(2, '0'));
  }
  const noteByName = new Map();
  for (const [name, info] of Object.entries(config?.members ?? {})) {
    noteByName.set(normName(name), info?.note ?? null);
  }

  const execByNorm = new Map();
  for (const m of members) {
    for (const key of new Set([normName(m.name), normName(stripParenthetical(m.name))])) {
      if (key) execByNorm.set(key, m);
    }
  }

  const rows = loadBirthdayRows(paths.xlsx);
  const posts = [];
  const skipped = [];

  for (const row of rows) {
    const cleanedExcelName = stripParenthetical(row.name);
    let member = execByNorm.get(normName(cleanedExcelName)) ?? null;
    let matchedBy = member ? 'name' : null;
    if (!member) {
      const aliasIndex = aliasByNorm.get(normName(row.name)) ?? aliasByNorm.get(normName(cleanedExcelName));
      if (aliasIndex) {
        member = members.find((m) => String(m.index).padStart(2, '0') === aliasIndex) ?? null;
        if (member) matchedBy = 'alias';
      }
    }

    const name = member ? stripParenthetical(member.name) : cleanedExcelName;
    const nameUpper = name.toUpperCase();
    const role = String(row.post ?? '').trim().toUpperCase();
    const excelDepartment = String(row.department ?? '').trim();
    // The President and General Secretary sit on the General Committee; the
    // birthday design shows only their role (no "GENERAL COMMITTEE" line).
    const hideDepartment =
      role === 'PRESIDENT' || role === 'GENERAL SECRETARY' || excelDepartment.toUpperCase() === 'GENERAL COMMITTEE';
    const department = hideDepartment
      ? ''
      : excelDepartment
          .replace(/\band\b/gi, '&')
          .replace(/\s+/g, ' ')
          .trim()
          .toUpperCase();

    const reasons = [];
    let imagePath = null;
    if (!member) {
      reasons.push('not listed in data/executives.json');
    } else if (!member.image) {
      reasons.push('no photo listed in executives.json');
    } else {
      imagePath = path.join(PUBLIC_ROOT, member.image.replace(/^\/+/, ''));
      if (!fs.existsSync(imagePath)) {
        reasons.push(`photo file missing (${imagePath})`);
        imagePath = null;
      }
    }

    const note =
      noteByName.get(normName(row.name)) ??
      noteByName.get(normName(cleanedExcelName)) ??
      noteByName.get(normName(name)) ??
      null;

    if (reasons.length) {
      skipped.push({
        excelRow: row.excelRow,
        date: row.birth.label,
        month: row.birth.month,
        day: row.birth.day,
        excelName: row.name,
        name,
        role,
        department,
        excelDepartment,
        reasons,
        note,
      });
      continue;
    }

    const slug = slugify(name);
    const datePrefix = `${String(row.birth.month).padStart(2, '0')}-${String(row.birth.day).padStart(2, '0')}`;
    const filename = `${datePrefix}-${slug}-birthday.png`;
    const outPath = path.join(paths.out, filename);
    const preparedPhoto = path.join(workPhotos, `${slug}.png`);
    const cfg = BIRTHDAY_CROPS[path.basename(imagePath)] ?? { focus: [0.5, 0.5], zoom: 1.0 };
    const box = await preparePhoto(imagePath, preparedPhoto, cfg);

    posts.push({
      id: `${row.birth.label} - ${name}`,
      excelRow: row.excelRow,
      excelName: row.name,
      memberIndex: member.index ?? null,
      matchedBy,
      name,
      nameUpper,
      role,
      department,
      excelDepartment,
      date: row.birth.label,
      month: row.birth.month,
      day: row.birth.day,
      monthName: row.birth.monthName,
      undated: false,
      filename,
      out: toPosix(outPath),
      dir: toPosix(paths.out),
      photo: toPosix(preparedPhoto),
      image: member.image,
      sourcePhoto: path.basename(imagePath),
      cropBox: box,
    });
  }

  // Extra members without a row in the birthday sheet. Their role/department
  // come from data/executives.json, and the post is exported without a date.
  for (const rawExtra of config?.extras ?? []) {
    const extra = typeof rawExtra === 'string' ? { index: rawExtra } : rawExtra ?? {};
    const index = String(extra.index ?? '').padStart(2, '0');
    const member = members.find((m) => String(m.index).padStart(2, '0') === index);
    if (!member) throw new Error(`config.json extras entry ${index} is not in data/executives.json.`);
    const name = stripParenthetical(member.name);
    const { role, dept } = splitTitle(member.title);
    const hideDepartment = role === 'PRESIDENT' || role === 'GENERAL SECRETARY';
    const department = hideDepartment ? '' : dept;
    const reasons = [];
    let imagePath = null;
    if (!member.image) {
      reasons.push('no photo listed in executives.json');
    } else {
      imagePath = path.join(PUBLIC_ROOT, member.image.replace(/^\/+/, ''));
      if (!fs.existsSync(imagePath)) {
        reasons.push(`photo file missing (${imagePath})`);
        imagePath = null;
      }
    }
    const note = extra.note ?? 'No birth date in the birthday sheet; post generated without a date.';
    if (reasons.length) {
      skipped.push({
        excelRow: null,
        date: 'No date',
        month: null,
        day: null,
        excelName: null,
        name,
        role,
        department,
        excelDepartment: department,
        reasons,
        note,
      });
      continue;
    }
    const slug = slugify(name);
    const filename = `${slug}-birthday.png`;
    const outPath = path.join(paths.out, filename);
    const preparedPhoto = path.join(workPhotos, `${slug}.png`);
    const cfg = BIRTHDAY_CROPS[path.basename(imagePath)] ?? { focus: [0.5, 0.5], zoom: 1.0 };
    const box = await preparePhoto(imagePath, preparedPhoto, cfg);
    posts.push({
      id: `No date - ${name}`,
      excelRow: null,
      excelName: null,
      memberIndex: member.index ?? index,
      matchedBy: 'extra',
      name,
      nameUpper: name.toUpperCase(),
      role,
      department,
      excelDepartment: department,
      date: 'No date',
      month: null,
      day: null,
      monthName: '',
      undated: true,
      filename,
      out: toPosix(outPath),
      dir: toPosix(paths.out),
      photo: toPosix(preparedPhoto),
      image: member.image,
      sourcePhoto: path.basename(imagePath),
      cropBox: box,
      note,
    });
  }

  posts.sort(
    (a, b) =>
      (a.month ?? 99) - (b.month ?? 99) ||
      (a.day ?? 99) - (b.day ?? 99) ||
      a.name.localeCompare(b.name) ||
      (a.excelRow ?? 999) - (b.excelRow ?? 999)
  );
  skipped.sort(
    (a, b) =>
      (a.month ?? 99) - (b.month ?? 99) ||
      (a.day ?? 99) - (b.day ?? 99) ||
      a.name.localeCompare(b.name) ||
      (a.excelRow ?? 999) - (b.excelRow ?? 999)
  );

  if (!posts.length) {
    console.log('No birthday rows have a usable local photo. Nothing to generate.');
    for (const s of skipped) console.log(`  skip ${s.date} ${s.name}: ${s.reasons.join('; ')}`);
    if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  if (args.dryRun) {
    console.log(`Dry run: ${posts.length} post(s) resolved, ${skipped.length} skipped.`);
    for (const p of posts) {
      console.log(
        `  ${p.date.padEnd(12)} ${p.filename} | ${p.nameUpper} | ${p.role}${p.department ? ' / ' + p.department : ''} | photo=${p.sourcePhoto} | crop=${p.cropBox.left},${p.cropBox.top} ${p.cropBox.width}x${p.cropBox.height}`
      );
    }
    for (const s of skipped) {
      console.log(`  skip ${s.date.padEnd(12)} ${s.name}: ${(s.note || s.reasons.join('; ')).trim()}`);
    }
    if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
    return;
  }

  // --only <indices>: re-export just the selected members (manifest/preview
  // still cover every resolved post).
  let runPosts = posts;
  if (args.only) {
    const wanted = new Set(
      String(args.only)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => s.padStart(2, '0'))
    );
    for (const idx of wanted) {
      if (!posts.some((p) => String(p.memberIndex).padStart(2, '0') === idx)) {
        throw new Error(`--only ${idx} does not match a resolved birthday post.`);
      }
    }
    runPosts = posts.filter((p) => wanted.has(String(p.memberIndex).padStart(2, '0')));
  }

  // Work on a copy of the PSD so the original template can never be overwritten.
  const templateCopy = path.join(workDir, 'template.psd');
  fs.copyFileSync(paths.psd, templateCopy);
  const manifestPath = path.join(workDir, 'manifest.json');
  const logPath = path.join(workDir, 'photoshop.log');
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        templatePsd: toPosix(templateCopy),
        jobs: runPosts.map((p) => ({
          id: p.id,
          out: p.out,
          dir: p.dir,
          photo: p.photo,
          role: p.role,
          department: p.department,
          nameUpper: p.nameUpper,
        })),
      },
      null,
      2
    )
  );
  const runJsxPath = path.join(workDir, 'run.jsx');
  fs.writeFileSync(
    runJsxPath,
    [
      '#target photoshop',
      `var BIRTHDAY_MANIFEST_PATH = ${JSON.stringify(toPosix(manifestPath))};`,
      `var BIRTHDAY_LOG_PATH = ${JSON.stringify(toPosix(logPath))};`,
      `$.evalFile(new File(${JSON.stringify(toPosix(PS_SCRIPT))}));`,
      '',
    ].join('\n')
  );

  console.log(`Generating ${runPosts.length} birthday post(s) with Photoshop...`);
  const started = Date.now();
  runPhotoshop(runJsxPath, logPath);

  for (const p of runPosts) {
    const st = fs.statSync(p.out, { throwIfNoEntry: false });
    if (!st || st.size < 1000) throw new Error(`Output missing or empty for ${p.id}: ${p.out}`);
  }
  const firstMeta = await sharp(runPosts[0].out).metadata();
  if (firstMeta.width !== POST_SIZE.width || firstMeta.height !== POST_SIZE.height) {
    throw new Error(
      `Unexpected export size ${firstMeta.width}x${firstMeta.height}; expected ${POST_SIZE.width}x${POST_SIZE.height}.`
    );
  }

  const previewPath = path.join(paths.out, '_preview.jpg');
  await buildPreviewSheet(posts, previewPath, {
    committee: execData?.current?.committee ?? '8th',
    totalMembers: members.length,
    skipped: skipped.length,
  });

  const manifestOut = {
    generatedAt: new Date().toISOString(),
    committee: execData?.current?.committee ?? '8th',
    template: toPosix(paths.psd),
    sources: {
      excel: toPosix(paths.xlsx),
      executivesJson: toPosix(paths.json),
      photos: toPosix(path.join(PUBLIC_ROOT, 'exec', execData?.current?.committee ?? '8th')),
      config: toPosix(paths.config),
    },
    output: {
      size: `${POST_SIZE.width}x${POST_SIZE.height} PNG`,
      photoWindow: '420x446 px at (97,267) on the 1000x1000 canvas',
    },
    counts: {
      totalMembers: members.length,
      excelRows: rows.length,
      extras: (config?.extras ?? []).length,
      generated: posts.length,
      undated: posts.filter((p) => p.undated).length,
      skipped: skipped.length,
    },
    posts: posts.map((p) => ({
      date: p.date,
      month: p.month,
      day: p.day,
      undated: p.undated,
      name: p.name,
      role: p.role,
      department: p.department,
      excelDepartment: p.excelDepartment,
      filename: p.filename,
      memberIndex: p.memberIndex,
      matchedBy: p.matchedBy,
      excelName: p.excelName,
      image: p.image,
      sourcePhoto: p.sourcePhoto,
      cropBox: p.cropBox,
    })),
    skipped,
  };
  fs.writeFileSync(path.join(paths.out, '_manifest.json'), JSON.stringify(manifestOut, null, 2));

  // Human-readable schedule + missing list beside the exports.
  const undatedCount = posts.filter((p) => p.undated).length;
  const extraCount = posts.filter((p) => p.matchedBy === 'extra').length;
  const readme = [
    `# ${manifestOut.committee} EC Birthday Posts`,
    '',
    `Generated: ${posts.length} of ${members.length} EC members (${rows.length} birthday-sheet rows + ${extraCount} extra without a date).`,
    '',
    '| Date | Name | Post | Department | File |',
    '| --- | --- | --- | --- | --- |',
    ...posts.map(
      (p) =>
        `| ${p.undated ? '—' : p.date} | ${p.name} | ${p.role} | ${p.department || '-'} | \`${p.filename}\` |`
    ),
    '',
  ];
  if (undatedCount) {
    readme.push(
      `> ${undatedCount} member(s) have no birth date in the sheet; their posts were generated without a date and named \`<name>-birthday.png\`.`,
      ''
    );
  }
  if (skipped.length) {
    readme.push(
      `## Missing (${skipped.length})`,
      '',
      '| Date | Name | Reason |',
      '| --- | --- | --- |',
      ...skipped.map((s) => {
        const reason = (s.note || s.reasons.join('; ')).replace(/\|/g, '\\|');
        return `| ${s.date} | ${s.name} | ${reason} |`;
      }),
      '',
      'To finish them: save the real photos under `public/exec/8th/`, set each member\'s `image` in `data/executives.json` (or add the missing member), then rerun `node scripts/birthday-posts/generate-birthday-posts.mjs`.'
    );
  } else {
    readme.push(`All ${members.length} EC members have birthday posts.`);
  }
  fs.writeFileSync(path.join(paths.out, 'README.md'), readme.join('\n') + '\n');

  const secs = ((Date.now() - started) / 1000).toFixed(1);
  console.log(`Done in ${secs}s -> ${paths.out}`);
  console.log(`  ${posts.length} post(s), preview: _preview.jpg, manifest: _manifest.json`);
  if (skipped.length) {
    console.log(`  Skipped ${skipped.length} of ${rows.length} row(s):`);
    for (const s of skipped) console.log(`    - ${s.date} ${s.name}: ${s.note || s.reasons.join('; ')}`);
  }
  if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
  else console.log(`  Work folder kept at ${workDir}`);
}

main().catch((err) => {
  console.error(`\nError: ${err?.message ?? err}`);
  process.exitCode = 1;
});

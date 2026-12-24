#!/usr/bin/env node
/**
 * Generate 7th EC crests from `Crest.ai`.
 *
 * Reads the member list from members.json, copies Crest.ai to a temporary
 * folder, fills the editable name / role / department lines (and resizes the
 * red highlight bar behind the name) in Adobe Illustrator, and exports one
 * transparent PNG per member (2897 x 4096 px, 350 dpi). The source .ai is
 * never edited or saved.
 *
 * Run:
 *   node scripts/crests/generate-crests.mjs
 *
 * Options:
 *   --ai <path>       Crest.ai template (default: D:/Desktop/DMG Assets/7th EC Crest/Crest.ai)
 *   --members <path>  member list JSON (default: members.json in this folder)
 *   --out <dir>       output folder (default: D:/Desktop/DMG Assets/Exports/7th EC Crests)
 *   --only <indices>  regenerate only these cards, e.g. --only 01,06,15
 *   --dry-run         print resolved names / roles / departments without Illustrator
 *   --keep-work       keep the temporary Illustrator working folder
 *
 * Requirements: Windows, Adobe Illustrator (COM automation), Node 18+ and the
 * `sharp` package installed in ../id-cards (npm install there) for the preview.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT_JSX = path.join(__dirname, 'illustrator-process.jsx');

const DEFAULTS = {
  ai: 'D:/Desktop/DMG Assets/7th EC Crest/Crest.ai',
  members: path.join(__dirname, 'members.json'),
  out: 'D:/Desktop/DMG Assets/Exports/7th EC Crests',
};

// Match the existing reference export (Exports/Crest.png): 2897 x 4096 px,
// transparent background, 350 dpi. Illustrator's PNG exporter hits those exact
// pixel dimensions with these (slightly anisotropic) scales.
const OUTPUT = { width: 2897, height: 4096, density: 350 };
const EXPORT_H_SCALE = 486.9;
const EXPORT_V_SCALE = 486.5;
const PNG_PIXELS_PER_METER = 13791;

// Safe widths (pt) on the 595.3 x 841.9 pt artboard; longer text shrinks to fit.
const MAX_WIDTH = { name: 300, role: 320, dept: 320 };

const toPosix = (p) => String(p).replace(/\\/g, '/');

function parseArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) continue;
    const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
    if (key === 'help' || key === 'dryRun' || key === 'keepWork') {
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

/** "VICE PRESIDENT (DIGITAL MEDIA & GRAPHICS)" -> role + department lines. */
function splitTitle(title) {
  const s = String(title ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
  const m = s.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  if (m) {
    return {
      role: m[1].trim(),
      department: m[2].trim().replace(/\bAND\b/g, '&'),
    };
  }
  return { role: s, department: '' };
}

function slugify(name) {
  return String(name)
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    let c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, crc]);
}

/**
 * Add a pHYs resolution chunk (350 dpi) and strip Illustrator's tEXt chunk,
 * leaving the exported pixels untouched.
 */
function setPngDensity(filePath, pixelsPerMeter) {
  const buf = fs.readFileSync(filePath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (!buf.subarray(0, 8).equals(sig)) throw new Error(`Not a PNG: ${filePath}`);
  const keep = new Set(['IHDR', 'PLTE', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'IDAT', 'IEND']);
  const chunks = [];
  let p = 8;
  while (p + 12 <= buf.length) {
    const len = buf.readUInt32BE(p);
    const type = buf.toString('ascii', p + 4, p + 8);
    const data = buf.subarray(p + 8, p + 8 + len);
    if (keep.has(type)) chunks.push({ type, data });
    p += 12 + len;
    if (type === 'IEND') break;
  }
  const parts = [sig];
  for (const c of chunks) {
    parts.push(pngChunk(c.type, c.data));
    if (c.type === 'IHDR') {
      const phys = Buffer.alloc(9);
      phys.writeUInt32BE(pixelsPerMeter, 0);
      phys.writeUInt32BE(pixelsPerMeter, 4);
      phys[8] = 1; // metres
      parts.push(pngChunk('pHYs', phys));
    }
  }
  fs.writeFileSync(filePath, Buffer.concat(parts));
}

function pngSize(filePath) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const b = Buffer.alloc(24);
    fs.readSync(fd, b, 0, 24, 0);
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  } finally {
    fs.closeSync(fd);
  }
}

function runIllustrator(runJsxPath, logPath) {
  const jsx = toPosix(runJsxPath).replace(/'/g, "''");
  const cmd = [
    "$ErrorActionPreference='Stop'",
    '$ai = New-Object -ComObject Illustrator.Application',
    `$ai.DoJavaScriptFile('${jsx}')`,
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
    throw new Error(`Illustrator automation failed${detail ? `:\n${detail.slice(-5000)}` : ` (exit ${res.status})`}`);
  }
  return log;
}

async function buildPreview(jobs, outPath) {
  let sharp;
  try {
    const require = createRequire(new URL('../id-cards/package.json', import.meta.url));
    sharp = require('sharp');
  } catch {
    return false;
  }
  const cols = 5;
  const cardW = 280;
  const cardH = Math.round((cardW * OUTPUT.height) / OUTPUT.width);
  const gap = 22;
  const side = 40;
  const labelH = 58;
  const top = 104;
  const footerH = 40;
  const rows = Math.ceil(jobs.length / cols);
  const gridW = cols * cardW + (cols - 1) * gap;
  const W = side * 2 + gridW;
  const H = top + rows * (labelH + cardH) + (rows - 1) * gap + footerH;
  const esc = (s) =>
    String(s ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const shapes = [];
  const labels = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, jobs.length - row * cols);
    const rowOffset = (gridW - (inRow * cardW + (inRow - 1) * gap)) / 2;
    const x = side + rowOffset + col * (cardW + gap);
    const y = top + row * (labelH + cardH + gap);
    shapes.push(
      `<rect x="${x}" y="${y + labelH}" width="${cardW}" height="${cardH}" rx="10" fill="#ffffff" stroke="#d8d4e0"/>`
    );
    labels.push(
      `<rect x="${x}" y="${y + 4}" width="34" height="24" rx="12" fill="#7b2d8b"/>`,
      `<text x="${x + 17}" y="${y + 20}" text-anchor="middle" fill="#ffffff" font-family="Arial, sans-serif" font-size="12" font-weight="700">${esc(j.index)}</text>`,
      `<text x="${x + 42}" y="${y + 21}" fill="#221633" font-family="Arial, sans-serif" font-size="14.5" font-weight="700">${esc(j.name)}</text>`,
      `<text x="${x}" y="${y + 45}" fill="#5d5470" font-family="Arial, sans-serif" font-size="11.5">${esc(j.role + (j.department ? ` · ${j.department}` : ''))}</text>`
    );
  }
  // Use plain characters in SVG footer to avoid font/encoding surprises.
  const header = `<text x="${side}" y="52" fill="#221633" font-family="Arial, sans-serif" font-size="32" font-weight="700">7th Executive Committee Crests</text>
    <text x="${side}" y="80" fill="#5d5470" font-family="Arial, sans-serif" font-size="15">${jobs.length} crests · ${OUTPUT.width} x ${OUTPUT.height} px transparent PNG · 350 dpi</text>
    <text x="${side}" y="${H - 16}" fill="#5d5470" font-family="Arial, sans-serif" font-size="13">IAIT · 7th Executive Committee · Source: Crest.ai</text>`;

  const svgShapes = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${shapes.join('')}</svg>`);
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${header}${labels.join('')}</svg>`);
  const composites = [{ input: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#efedf4"/></svg>`), left: 0, top: 0 }, { input: svgShapes, left: 0, top: 0 }];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    const row = Math.floor(i / cols);
    const col = i % cols;
    const inRow = Math.min(cols, jobs.length - row * cols);
    const rowOffset = (gridW - (inRow * cardW + (inRow - 1) * gap)) / 2;
    const x = side + rowOffset + col * (cardW + gap);
    const y = top + row * (labelH + cardH + gap) + labelH;
    const buf = await sharp(j.outPath).resize(cardW - 14, cardH - 14, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } }).png().toBuffer();
    composites.push({ input: buf, left: Math.round(x + 7), top: Math.round(y + 7) });
  }
  composites.push({ input: overlay, left: 0, top: 0 });
  await sharp({ create: { width: W, height: H, channels: 3, background: '#efedf4' } })
    .composite(composites)
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(outPath);
  return true;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('*/')[0]);
    return;
  }
  const paths = {
    ai: path.resolve(args.ai ?? DEFAULTS.ai),
    members: path.resolve(args.members ?? DEFAULTS.members),
    out: path.resolve(args.out ?? DEFAULTS.out),
  };
  if (!fs.existsSync(paths.ai)) throw new Error(`Crest.ai template not found: ${paths.ai}`);
  if (!fs.existsSync(paths.members)) throw new Error(`Member list not found: ${paths.members}`);

  const members = JSON.parse(fs.readFileSync(paths.members, 'utf8'));
  if (!Array.isArray(members) || !members.length) throw new Error('members.json has no entries.');

  const allJobs = members.map((m) => {
    const { role, department } = splitTitle(m.title);
    const index = String(m.index ?? '').padStart(2, '0');
    const name = String(m.name ?? '').trim().replace(/\s+/g, ' ').toUpperCase();
    const file = `${index}-${slugify(name)}.png`;
    return {
      index,
      alias: m.alias ?? '',
      name,
      title: String(m.title ?? '').trim(),
      role,
      department,
      file,
      outPath: path.join(paths.out, file),
    };
  });

  let runJobs = allJobs;
  if (args.only) {
    const wanted = new Set(
      String(args.only)
        .split(',')
        .map((s) => s.trim().padStart(2, '0'))
        .filter(Boolean)
    );
    for (const idx of wanted) {
      if (!allJobs.some((j) => j.index === idx)) throw new Error(`--only ${idx} does not match a member.`);
    }
    runJobs = allJobs.filter((j) => wanted.has(j.index));
  }

  if (args.dryRun) {
    console.log(`Dry run: ${runJobs.length} of ${allJobs.length} crest(s).`);
    for (const j of runJobs) {
      console.log(`  ${j.index} ${j.file} | name="${j.name}" | role="${j.role}" | dept="${j.department}"`);
    }
    return;
  }

  fs.mkdirSync(paths.out, { recursive: true });
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), 'iait-crests-'));
  const rawDir = path.join(workDir, 'raw');
  fs.mkdirSync(rawDir, { recursive: true });
  const templateCopy = path.join(workDir, 'template.ai');
  fs.copyFileSync(paths.ai, templateCopy);
  const manifestPath = path.join(workDir, 'manifest.json');
  const logPath = path.join(workDir, 'illustrator.log');
  const jsxJobs = runJobs.map((j) => ({
    index: j.index,
    name: j.name,
    role: j.role,
    department: j.department,
    rawOut: toPosix(path.join(rawDir, `${j.index}.png`)),
  }));
  fs.writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        templateAi: toPosix(templateCopy),
        exportScale: EXPORT_H_SCALE,
        exportScaleH: EXPORT_H_SCALE,
        exportScaleV: EXPORT_V_SCALE,
        maxNameWidth: MAX_WIDTH.name,
        maxRoleWidth: MAX_WIDTH.role,
        maxDeptWidth: MAX_WIDTH.dept,
        jobs: jsxJobs,
      },
      null,
      2
    )
  );
  const runJsxPath = path.join(workDir, 'run.jsx');
  fs.writeFileSync(
    runJsxPath,
    [
      '#target illustrator',
      `var CREST_MANIFEST_PATH = ${JSON.stringify(toPosix(manifestPath))};`,
      `var CREST_LOG_PATH = ${JSON.stringify(toPosix(logPath))};`,
      `$.evalFile(new File(${JSON.stringify(toPosix(SCRIPT_JSX))}));`,
      '',
    ].join('\n')
  );

  console.log(`Generating ${runJobs.length} crest(s) with Illustrator...`);
  const started = Date.now();
  runIllustrator(runJsxPath, logPath);

  for (let i = 0; i < runJobs.length; i++) {
    const j = runJobs[i];
    // Use the exact path passed to Illustrator (posix style works on Windows).
    const rawPath = path.join(rawDir, `${j.index}.png`);
    if (!fs.existsSync(rawPath)) throw new Error(`Illustrator did not export ${j.index} ${j.name}: ${rawPath}`);
    const size = pngSize(rawPath);
    if (size.width !== OUTPUT.width || size.height !== OUTPUT.height) {
      throw new Error(`Unexpected export size for ${j.index} ${j.name}: ${size.width}x${size.height}`);
    }
    setPngDensity(rawPath, PNG_PIXELS_PER_METER);
    // Copy across drives (temp is typically on C:, output on D:), then remove raw.
    fs.copyFileSync(rawPath, j.outPath);
  }

  // Verify the cards written in this run, then rebuild the preview from all
  // members whose cards are present.
  for (const j of runJobs) {
    const st = fs.statSync(j.outPath, { throwIfNoEntry: false });
    if (!st || st.size < 1000) throw new Error(`Crest.png missing or empty for ${j.index} ${j.name}: ${j.outPath}`);
    const size = pngSize(j.outPath);
    if (size.width !== OUTPUT.width || size.height !== OUTPUT.height) {
      throw new Error(`Unexpected size for ${j.outPath}: ${size.width}x${size.height}`);
    }
  }

  const allExist = allJobs.every((j) => fs.existsSync(j.outPath));
  let previewBuilt = false;
  if (allExist) {
    previewBuilt = await buildPreview(allJobs, path.join(paths.out, '_preview.jpg'));
  }

  const manifestOut = {
    generatedAt: new Date().toISOString(),
    template: toPosix(paths.ai),
    membersSource: toPosix(paths.members),
    output: {
      format: 'PNG RGBA (transparent background)',
      width: OUTPUT.width,
      height: OUTPUT.height,
      density: OUTPUT.density,
    },
    counts: { total: allJobs.length, generated: allJobs.length },
    cards: allJobs.map(({ index, alias, name, title, role, department, file }) => ({
      index,
      alias,
      name,
      title,
      role,
      department,
      file,
    })),
  };
  fs.writeFileSync(path.join(paths.out, '_manifest.json'), JSON.stringify(manifestOut, null, 2) + '\n');

  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s -> ${paths.out}`);
  console.log(`  ${runJobs.length} crest(s) generated, ${allJobs.length} total${previewBuilt ? ', preview: _preview.jpg' : ''}, manifest: _manifest.json`);
  if (!args.keepWork) fs.rmSync(workDir, { recursive: true, force: true });
  else console.log(`  Work folder kept at ${workDir}`);
}

main().catch((err) => {
  console.error(`\nError: ${err?.message ?? err}`);
  process.exitCode = 1;
});

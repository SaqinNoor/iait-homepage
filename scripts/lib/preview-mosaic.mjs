/**
 * Shared preview-mosaic builder for the ID card and birthday post generators.
 *
 * Produces a dark, share-friendly JPG with a title header, a status pill,
 * readable labels above every tile and rounded thumbnails. The PNGs in the
 * export folders remain the full-resolution deliverables; this sheet is for
 * quick review/sharing.
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../id-cards/package.json', import.meta.url));
const sharp = require('sharp');

const FONT = 'Arial, Helvetica, sans-serif';

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function truncate(text, maxChars) {
  const s = String(text ?? '').trim();
  if (s.length <= maxChars) return s;
  return `${s.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

function badgeWidth(text) {
  return Math.max(38, Math.round(String(text).length * 8.1 + 20));
}

/**
 * @param {object} opts
 * @param {string} opts.outPath
 * @param {string} opts.title
 * @param {string} opts.subtitle
 * @param {string} opts.statusText
 * @param {'ok'|'warn'} [opts.statusTone]
 * @param {string} opts.footer
 * @param {number} opts.columns
 * @param {number} opts.cardWidth
 * @param {number} opts.cardHeight
 * @param {number} [opts.gap]
 * @param {number} [opts.side]
 * @param {number} [opts.labelHeight]
 * @param {number} [opts.radius]
 * @param {Array<{badge:string,name:string,meta?:string,imagePath:string}>} opts.items
 */
export async function buildMosaic(opts) {
  const {
    outPath,
    title,
    subtitle,
    statusText,
    statusTone = 'ok',
    footer,
    columns,
    cardWidth,
    cardHeight,
    items,
    gap = 18,
    side = 44,
    labelHeight = 58,
    radius = 12,
  } = opts;

  if (!items.length) return null;

  const rows = Math.ceil(items.length / columns);
  const gridWidth = columns * cardWidth + (columns - 1) * gap;
  const W = side * 2 + gridWidth;
  const gridTop = 126;
  const rowStride = labelHeight + cardHeight + gap;
  const lastCardBottom = gridTop + (rows - 1) * rowStride + labelHeight + cardHeight;
  const H = lastCardBottom + 76;

  const composites = [];
  const overlay = [];
  const accent = '#dba6ff';
  const pillFill = statusTone === 'warn' ? '#ffc857' : accent;

  // Dark gradient background.
  const bg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
      <defs>
        <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#0b0714"/>
          <stop offset="0.55" stop-color="#120c20"/>
          <stop offset="1" stop-color="#1e1233"/>
        </linearGradient>
      </defs>
      <rect width="${W}" height="${H}" fill="url(#bg)"/>
    </svg>`
  );
  composites.push({ input: bg, left: 0, top: 0 });

  // Header.
  overlay.push(
    `<rect x="${side}" y="34" width="7" height="48" rx="3.5" fill="${accent}"/>`,
    `<text x="${side + 22}" y="60" fill="#f4efff" font-family="${FONT}" font-size="34" font-weight="700" letter-spacing="-0.3">${esc(title)}</text>`,
    `<text x="${side + 22}" y="88" fill="#b6a8cc" font-family="${FONT}" font-size="15.5">${esc(subtitle)}</text>`
  );

  const statusW = Math.round(statusText.length * 8.6 + 38);
  const statusX = W - side - statusW;
  overlay.push(
    `<rect x="${statusX}" y="32" width="${statusW}" height="38" rx="19" fill="${pillFill}"/>`,
    `<text x="${statusX + statusW / 2}" y="56.5" text-anchor="middle" fill="#120c20" font-family="${FONT}" font-size="14" font-weight="700" letter-spacing="0.4">${esc(statusText)}</text>`,
    `<line x1="${side}" y1="108" x2="${W - side}" y2="108" stroke="#ffffff" stroke-opacity="0.13" stroke-width="1"/>`
  );

  // Tiles, with the last row centred when it is not full.
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const row = Math.floor(i / columns);
    const col = i % columns;
    const inRow = Math.min(columns, items.length - row * columns);
    const rowWidth = inRow * cardWidth + (inRow - 1) * gap;
    const rowOffset = (gridWidth - rowWidth) / 2;
    const x = side + rowOffset + col * (cardWidth + gap);
    const y = gridTop + row * rowStride;
    const imgY = y + labelHeight;

    // Rounded thumbnail.
    const resized = await sharp(item.imagePath)
      .resize(cardWidth, cardHeight, { fit: 'cover', kernel: 'lanczos3' })
      .png()
      .toBuffer();
    const mask = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${cardWidth}" height="${cardHeight}"><rect width="${cardWidth}" height="${cardHeight}" rx="${radius}" ry="${radius}" fill="#ffffff"/></svg>`
    );
    const rounded = await sharp(resized)
      .composite([{ input: mask, blend: 'dest-in' }])
      .png()
      .toBuffer();
    composites.push({ input: rounded, left: Math.round(x), top: Math.round(imgY) });

    // Label: badge + name + optional meta line.
    const bw = badgeWidth(item.badge);
    const maxNameChars = Math.max(8, Math.floor((cardWidth - bw - 10) / 9.2));
    overlay.push(
      `<rect x="${x}" y="${y + 4}" width="${bw}" height="26" rx="13" fill="${accent}"/>`,
      `<text x="${x + bw / 2}" y="${y + 21.5}" text-anchor="middle" fill="#120c20" font-family="${FONT}" font-size="12.5" font-weight="700" letter-spacing="0.4">${esc(item.badge)}</text>`,
      `<text x="${x + bw + 10}" y="${y + 23}" fill="#f4efff" font-family="${FONT}" font-size="17" font-weight="700">${esc(truncate(item.name, maxNameChars))}</text>`
    );
    if (item.meta) {
      const maxMetaChars = Math.floor(cardWidth / 6.7);
      overlay.push(
        `<text x="${x}" y="${y + 47}" fill="#9b8fb0" font-family="${FONT}" font-size="12.5">${esc(truncate(item.meta, maxMetaChars))}</text>`
      );
    }
    overlay.push(
      `<rect x="${x}" y="${imgY}" width="${cardWidth}" height="${cardHeight}" rx="${radius}" ry="${radius}" fill="none" stroke="#ffffff" stroke-opacity="0.16" stroke-width="1"/>`
    );
  }

  // Footer.
  overlay.push(
    `<line x1="${side}" y1="${lastCardBottom + 26}" x2="${W - side}" y2="${lastCardBottom + 26}" stroke="#ffffff" stroke-opacity="0.13" stroke-width="1"/>`,
    `<text x="${side}" y="${lastCardBottom + 50}" fill="#b6a8cc" font-family="${FONT}" font-size="13.5">${esc(footer)}</text>`,
    `<text x="${W - side}" y="${lastCardBottom + 50}" text-anchor="end" fill="#7f8c72" font-family="${FONT}" font-size="13.5">IAIT · 8th Executive Committee</text>`
  );

  const overlaySvg = Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">${overlay.join('')}</svg>`
  );
  composites.push({ input: overlaySvg, left: 0, top: 0 });

  await sharp({ create: { width: W, height: H, channels: 3, background: '#0b0714' } })
    .composite(composites)
    .jpeg({ quality: 90, mozjpeg: true })
    .toFile(outPath);

  return { width: W, height: H, rows, columns };
}

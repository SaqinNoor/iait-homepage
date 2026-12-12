import { writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const SITE_URL = 'https://iait-homepage.vercel.app';
const outDir = resolve(__dirname, '../dist');
const today = new Date().toISOString().split('T')[0];

const pages = [
  {
    path: '/',
    priority: '1.0',
    images: [
      '/iait-logo.png',
      '/events/3rd-national-it-festival-2026.webp',
      '/voices/fida-hossain.webp',
      '/gallery/2nd-inif/fest-1.webp',
    ],
  },
  {
    path: '/about.html',
    priority: '0.8',
    images: ['/noah.png', '/voices/dr-shahan-ara-begum.webp'],
  },
  {
    path: '/events.html',
    priority: '0.9',
    images: [
      '/events/3rd-national-it-festival-2026.webp',
      '/events/the-untold-algorithm-2025.webp',
      '/events/2nd-national-it-festival-2024.webp',
      '/events/1st-national-it-festival-2019.webp',
    ],
  },
  {
    path: '/gallery.html',
    priority: '0.8',
    images: [
      '/gallery/1st-inif/2019fest1.webp',
      '/gallery/2nd-inif/fest-1.webp',
      '/gallery/the-untold-algorithm/workshop-1.webp',
      '/gallery/tbs-wshop/1.webp',
    ],
  },
  {
    path: '/executives.html',
    priority: '0.8',
    images: ['/exec/7th/01-asaduzzaman-proyash.webp'],
  },
  {
    path: '/former-executives.html',
    priority: '0.7',
    images: ['/exec/6th/01-mahmud-hossain.webp'],
  },
  {
    path: '/contact.html',
    priority: '0.6',
    images: [],
  },
  {
    path: '/join.html',
    priority: '0.9',
    images: ['/noah-open.png'],
  },
];

const urls = pages.map((page) => {
  const loc = `    <loc>${SITE_URL}${page.path}</loc>`;
  const lastmod = `    <lastmod>${today}</lastmod>`;
  const changefreq = '    <changefreq>monthly</changefreq>';
  const priority = `    <priority>${page.priority}</priority>`;
  const images = (page.images || [])
    .map(
      (img) =>
        `      <image:image>\n        <image:loc>${SITE_URL}${img}</image:loc>\n      </image:image>`,
    )
    .join('\n');
  return `  <url>\n${loc}\n${lastmod}\n${changefreq}\n${priority}\n${images}\n  </url>`;
}).join('\n');

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls}
</urlset>
`;

writeFileSync(resolve(outDir, 'sitemap.xml'), sitemap);
console.log(`✓ sitemap.xml written with ${pages.length} pages`);

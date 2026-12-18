# IAIT Homepage

Website for the **Ideal Association of Informatics & Technology (IAIT)**, Ideal School & College, Dhaka.

Static multi-page site built with Vite. Content is archived from the original IAIT site and baked into the pages from JSON data by `scripts/inject-content.mjs`.

## Development

```bash
npm install
npm run content   # regenerate page sections from data/*.json
npm run dev       # local dev server
npm run build     # production build to dist/
npm run preview   # preview the build
```

## Structure

- `index.html`, `about.html`, `events.html`, `gallery.html`, `executives.html`, `former-executives.html`, `contact.html`, `join.html`: pages
- `iait.css`: IAIT-specific design system and layout (on top of `style.css`)
- `main.js`: loader, cursor, page transitions, filters, lightbox, forms
- `data/`: events, gallery albums, and executive committees
- `data/gallery-dimensions.json`: intrinsic sizes for the gallery photos, so the masonry keeps its layout while images stream in. Regenerate with `python3 scripts/measure_gallery.py` after the photos change.
- `scripts/inject-content.mjs`: injects content into the HTML marker sections
- `scripts/prepare_assets.py`: rebuilds optimized images and data from source assets
- `scripts/measure_gallery.py`: records gallery photo sizes for stable layout
- `scripts/make_thumbs.py`: generates thumbnails for the homepage mosaics
- `public/`: images, fonts, favicons, and generated thumbnails

## Notes

- Gallery has 202 photos across 8 albums.
- Executives data covers all 8 IAIT committees: the current 8th EC (23 members, 18 photos plus silhouette placeholders) and the seven former committees in the archive (198 members, 1st through 7th).
- The join flow is a static form that opens an email draft. There is no backend.

/**
 * Photo framing for the 8th EC ID cards.
 *
 * Each entry is keyed by the photo filename in public/exec/8th.
 *   focus: [x, y] as fractions of the source image (0..1) to centre the crop on
 *   zoom:  >= 1, where 1 is the minimum crop needed to fill the photo window
 *          (1444 x 1867 px, aspect 0.7734) and 2 is twice as tight.
 *
 * To reframe somebody, tweak their focus/zoom and run the generator again.
 * New/unknown photos fall back to a centred, uncropped-by-eye framing.
 */
export const CROPS = {
  '01-borno-saha.webp': { focus: [0.46, 0.48], zoom: 1.08 },
  '02-zakariar-rouf-alvi.webp': { focus: [0.5, 0.5], zoom: 1.0 },
  '03-labib-saleh.webp': { focus: [0.5, 0.585], zoom: 1.5 },
  '04-afrin-rahnuma.webp': { focus: [0.63, 0.48], zoom: 1.35 },
  '05-rokibul-mahin.webp': { focus: [0.5, 0.5], zoom: 1.0 },
  '06-maisha-khan.webp': { focus: [0.55, 0.37], zoom: 1.3 },
  '07-ishtekar-ahamed-tawhid.webp': { focus: [0.585, 0.47], zoom: 1.0 },
  '08-zunaid.webp': { focus: [0.45, 0.37], zoom: 2.2 },
  '09-md-mikdad-jawad.webp': { focus: [0.565, 0.745], zoom: 1.9 },
  '10-akm-saqin-noor.webp': { focus: [0.5, 0.46], zoom: 1.5 },
  '11-sabiq-ehan-saad.webp': { focus: [0.5, 0.55], zoom: 1.5 },
  '12-md-jayed.webp': { focus: [0.48, 0.61], zoom: 1.25 },
  '13-miftahul-haque-sabia.webp': { focus: [0.58, 0.5], zoom: 1.08 },
  '14-jawad-bin-kamal.webp': { focus: [0.53, 0.55], zoom: 1.45 },
  '15-sadman-ahsan.webp': { focus: [0.5, 0.5], zoom: 1.0 },
  '16-alif-khan.webp': { focus: [0.5, 0.47], zoom: 1.04 },
  '17-md-sahariar-sahadath.webp': { focus: [0.5, 0.5], zoom: 1.0 },
  '18-ainoon-jaria.webp': { focus: [0.3, 0.48], zoom: 1.25 },
  '19-zarin-anjum.webp': { focus: [0.5, 0.35], zoom: 1.25 },
  '20-tahib-sakhawat.webp': { focus: [0.58, 0.48], zoom: 1.15 },
  '21-asbah-mahbub.webp': { focus: [0.5, 0.42], zoom: 1.08 },
  '22-md-adib-ahsan-digonto.webp': { focus: [0.5, 0.35], zoom: 1.75 },
  '23-tahsin-sharif.webp': { focus: [0.44, 0.31], zoom: 2.5 },
  '24-masud-hasan-mahmud.webp': { focus: [0.5, 0.46], zoom: 1.2 },
};

export const PHOTO_WINDOW = { width: 1444, height: 1867 };

/**
 * Work out the source-pixel crop rectangle that fills the PSD photo window.
 * @param {{width:number,height:number}} meta source image metadata
 * @param {{focus?:[number,number], zoom?:number}} cfg crop framing
 */
export function cropBox(meta, cfg = {}) {
  const { width: W, height: H } = meta;
  if (!W || !H) throw new Error('Could not read source image dimensions.');
  const TW = PHOTO_WINDOW.width;
  const TH = PHOTO_WINDOW.height;
  const base = Math.max(TW / W, TH / H);
  const scale = base * (cfg.zoom ?? 1);
  const cw = Math.min(W, TW / scale);
  const ch = Math.min(H, TH / scale);
  const fx = cfg.focus?.[0] ?? 0.5;
  const fy = cfg.focus?.[1] ?? 0.5;
  const left = Math.min(Math.max(0, fx * W - cw / 2), W - cw);
  const top = Math.min(Math.max(0, fy * H - ch / 2), H - ch);
  // Make sure the extracted rectangle keeps the target aspect exactly, even
  // after rounding to whole source pixels.
  let width = Math.min(W, Math.round(cw));
  let height = Math.min(H, Math.round(ch));
  if (Math.abs(width / height - TW / TH) > 0.004) {
    height = Math.min(H, Math.round(width * (TH / TW)));
  }
  const l = Math.round(Math.min(Math.max(0, left), W - width));
  const t = Math.round(Math.min(Math.max(0, top), H - height));
  return { left: l, top: t, width, height };
}

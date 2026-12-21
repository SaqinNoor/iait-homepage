/**
 * Photo framing for the 8th EC birthday posts.
 *
 * Each entry is keyed by the photo filename in public/exec/8th.
 *   focus: [x, y] as fractions of the source image (0..1) to centre the crop on
 *          (normally the centre of the member's face).
 *   zoom:  >= 1, where 1 is the largest 1:1 square that fits in the source
 *          image and 2 is twice as tight.
 *
 * The birthday template's photo window is 420 x 446 px (nearly square), so
 * each source is cropped as a 1:1 square around the face and then cover-fit
 * into the window (only the sides trim slightly). Keep this list separate
 * from scripts/id-cards/crops.mjs: the ID cards use a tall 1444 x 1867 window.
 *
 * To reframe somebody, tweak their focus/zoom and run the generator again.
 */
export const BIRTHDAY_CROPS = {
  '01-borno-saha.webp': { focus: [0.46, 0.25], zoom: 1.05 },
  '02-zakariar-rouf-alvi.webp': { focus: [0.53, 0.4], zoom: 1.1 },
  '03-labib-saleh.webp': { focus: [0.5, 0.63], zoom: 1.5 },
  '04-afrin-rahnuma.webp': { focus: [0.62, 0.39], zoom: 1.3 },
  '05-rokibul-mahin.webp': { focus: [0.56, 0.26], zoom: 1.25 },
  '06-maisha-khan.webp': { focus: [0.66, 0.42], zoom: 1.3 },
  '07-ishtekar-ahamed-tawhid.webp': { focus: [0.58, 0.48], zoom: 1.0 },
  '08-zunaid.webp': { focus: [0.49, 0.27], zoom: 2.2 },
  '09-md-mikdad-jawad.webp': { focus: [0.57, 0.7], zoom: 1.9 },
  '10-akm-saqin-noor.webp': { focus: [0.52, 0.46], zoom: 1.5 },
  '11-sabiq-ehan-saad.webp': { focus: [0.49, 0.5], zoom: 1.95 },
  '12-md-jayed.webp': { focus: [0.51, 0.48], zoom: 1.8 },
  '13-miftahul-haque-sabia.webp': { focus: [0.58, 0.42], zoom: 1.25 },
  '14-jawad-bin-kamal.webp': { focus: [0.57, 0.38], zoom: 1.55 },
  '15-sadman-ahsan.webp': { focus: [0.52, 0.5], zoom: 1.0 },
  '16-alif-khan.webp': { focus: [0.5, 0.36], zoom: 1.25 },
  '17-md-sahariar-sahadath.webp': { focus: [0.62, 0.41], zoom: 2.3 },
  '18-ainoon-jaria.webp': { focus: [0.34, 0.47], zoom: 1.15 },
  '19-zarin-anjum.webp': { focus: [0.31, 0.46], zoom: 1.1 },
  '20-tahib-sakhawat.webp': { focus: [0.58, 0.41], zoom: 2.0 },
  '21-asbah-mahbub.webp': { focus: [0.24, 0.43], zoom: 1.0 },
  '22-md-adib-ahsan-digonto.webp': { focus: [0.55, 0.34], zoom: 1.65 },
  '23-tahsin-sharif.webp': { focus: [0.53, 0.4], zoom: 2.3 },
  '24-masud-hasan-mahmud.webp': { focus: [0.52, 0.44], zoom: 1.65 },
};

export const BIRTHDAY_PHOTO = { width: 840, height: 892 };

/**
 * Work out the 1:1 source-pixel crop rectangle centred on the face.
 * @param {{width:number,height:number}} meta source image metadata
 * @param {{focus?:[number,number], zoom?:number}} cfg crop framing
 */
export function birthdayCropBox(meta, cfg = {}) {
  const { width: W, height: H } = meta;
  if (!W || !H) throw new Error('Could not read source image dimensions.');
  const side0 = Math.min(W, H);
  const side = Math.max(1, Math.min(side0, side0 / (cfg.zoom ?? 1)));
  const fx = cfg.focus?.[0] ?? 0.5;
  const fy = cfg.focus?.[1] ?? 0.5;
  const left = Math.min(Math.max(0, fx * W - side / 2), W - side);
  const top = Math.min(Math.max(0, fy * H - side / 2), H - side);
  const size = Math.min(side0, Math.round(side));
  const l = Math.round(Math.min(Math.max(0, left), W - size));
  const t = Math.round(Math.min(Math.max(0, top), H - size));
  if (size < 1 || l + size > W || t + size > H) {
    throw new Error(`Invalid crop ${l},${t} ${size}x${size} for ${W}x${H} image.`);
  }
  return { left: l, top: t, width: size, height: size };
}

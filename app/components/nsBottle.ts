import * as THREE from "three";
import { loadMark } from "./marks";
import { canvasTexture, caustic, printLine, SERIF } from "./swyBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Bujairami NonStop. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the label is on +Z)

   Sizes come from a straight-on product shot, scaled from the glass's 50 mm diameter:
   - a round teal-tinted glass cylinder 104 mm tall with a softly rounded foot, 3 mm walls and a
     16 mm solid base, filled to the top with clear juice
   - a matte black shoulder disc flush with the glass, a neck and a cap
   - a black label with a gold frame, 31 x 44, its top 15 mm under the top of the glass
------------------------------------------------------------------- */

export const NS = { w: 51, d: 51, top: 147.5 };
const R = 25, H = 104, WALL = 3, BASE = 16;
const LABEL = { w: 31, h: 44, top: H - 15 };
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';

// a round solid turned from a profile of [radius, height] points, closed on the axis at both ends
export const turned = (profile: [number, number][], segments = 96) => {
  const pts = [new THREE.Vector2(0.001, profile[0][1]), ...profile.map(([r, y]) => new THREE.Vector2(r, y)),
    new THREE.Vector2(0.001, profile[profile.length - 1][1])];
  return new THREE.LatheGeometry(pts, segments);
};
// a profile with its bottom corner rounded on radius rb and its top corner on rt
export const rounded = (r: number, y0: number, y1: number, rb: number, rt: number): [number, number][] => {
  const p: [number, number][] = [];
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; p.push([r - rb + rb * Math.sin(a), y0 + rb - rb * Math.cos(a)]); }
  for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI / 2; p.push([r - rt + rt * Math.cos(a), y1 - rt + rt * Math.sin(a)]); }
  return p;
};

// the crown and diamond cut from the maker's logo (dark ink on a light ground), recoloured gold and trimmed
export const cutEmblem = (img: HTMLImageElement) => {
  // recolour: dark ink becomes gold, the light ground becomes see-through; trimmed to the ink
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const lg = c.getContext('2d')!; lg.drawImage(img, 0, 0);
  const px = lg.getImageData(0, 0, c.width, c.height), d = px.data;
  let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
  for (let i = 0; i < d.length; i += 4) {
    const ink = (255 - (d[i] + d[i + 1] + d[i + 2]) / 3) * (d[i + 3] / 255);
    d[i] = 230; d[i + 1] = 192; d[i + 2] = 122; d[i + 3] = ink;
    if (ink > 40) { const p = i / 4, x = p % c.width, y = Math.floor(p / c.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  }
  lg.putImageData(px, 0, 0);
  // keep only the emblem: stop at the first blank band of rows under the inked top, which
  // separates the crown and diamond from the wordmark
  let cut = y1;
  for (let y = y0, blank = 0; y <= y1; y++) {
    let inked = false;
    for (let x = x0; x <= x1 && !inked; x++) if (d[(y * c.width + x) * 4 + 3] > 40) inked = true;
    blank = inked ? 0 : blank + 1;
    if (blank >= 12) { cut = y - blank; break; }
  }
  y1 = cut;
  // and trim the sides to the emblem's own width
  x0 = c.width; x1 = 0;
  for (let y = y0; y <= y1; y++) for (let x = 0; x < c.width; x++)
    if (d[(y * c.width + x) * 4 + 3] > 40) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); }
  const t = document.createElement('canvas'); t.width = Math.max(1, x1 - x0 + 1); t.height = Math.max(1, y1 - y0 + 1);
  t.getContext('2d')!.drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
  return t;
};

// mark: the maker's logo, dark on a light ground. Only its emblem (the crown and diamond above the
// wordmark) is used, drawn in gold at the top of the label; the wordmark is set as type under it.
export function buildNonStop({ mark }: { mark?: string } = {}) {
  const bottle = new THREE.Group();
  bottle.name = 'NonStop';
  const onChange = () => (bottle.userData.onChange as (() => void) | undefined)?.();

  const m = {
    // teal-tinted glass: the colour deepens where it is thick, so the solid base reads darkest
    glass: new THREE.MeshPhysicalMaterial({ color: 0xc4fbee, roughness: 0, transmission: 1, ior: 1.52, thickness: 12,
      dispersion: 2.5, envMapIntensity: 1.3, depthWrite: false, attenuationColor: new THREE.Color(0x1fcfb4), attenuationDistance: 0.018 }),
    skin: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.06, envMapIntensity: 1.1,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    // the juice itself is water-clear and the teal comes from the glass. This renderer cannot show the
    // tinted glass behind the juice through it, so the juice carries a light version of the glass's
    // tint to stand in for the two walls you look through; the thick base stays the deepest teal
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xd2fbf2, roughness: 0, transmission: 1, ior: 1.36, thickness: 20,
      envMapIntensity: 0.2, attenuationColor: new THREE.Color(0x3cd8c2), attenuationDistance: 0.05 }),
    // matte black plastic with a soft sheen
    // transparent (at full opacity) keeps the black parts out of the glass's refraction pass, so they don't show through it
    black: new THREE.MeshPhysicalMaterial({ color: 0x141414, roughness: 0.42, metalness: 0.2, clearcoat: 0.3, clearcoatRoughness: 0.5, transparent: true }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; mesh.renderOrder = order; bottle.add(mesh); return mesh;
  };

  /* ---------- glass and juice ---------- */
  const glass = turned(rounded(R, 0, H, 4, 1.5));
  add(glass, m.glass, 'Bottle glass', 1);
  add(glass.clone(), m.skin, 'Glass reflections', 6);
  // the juice fills the hollow to the top: rounded at its floor, which shows through the thick base
  add(turned(rounded(R - WALL, BASE, H - 2, 5, 1)), m.liquid, 'Liquid', 2);

  /* ---------- shoulder, neck and cap ---------- */
  // flush with the glass: the same 25 mm radius, square at its foot
  add(turned(rounded(R, H, H + 6.4, 0.01, 1.2)), m.black, 'Shoulder');
  add(turned([[14.5, H + 6.4], [14.5, H + 17]]), m.black, 'Neck');
  add(turned(rounded(17, H + 17, NS.top, 1, 1.6)), m.black, 'Cap');

  /* ---------- label, curved round the glass ---------- */
  {
    const { w: LW, h: LH } = LABEL;
    // laid out from a close-up of the real label: a single fine gold border, the logo filling the top
    // half, then the name, and three small lines under it
    const GOLD = '#e6c07a';
    const draw = (g: CanvasRenderingContext2D, logo?: HTMLCanvasElement) => {
      g.fillStyle = '#0b0a09'; g.fillRect(0, 0, LW, LH);
      g.strokeStyle = '#d2ad66'; g.lineWidth = 0.4; g.strokeRect(1, 1, LW - 2, LH - 2);
      g.fillStyle = GOLD;
      // the crown and diamond, cut from the logo, large; the wordmark set small under it as on the bottle
      if (logo) {
        const box = { y: 3.2, w: 15, h: 13.4 };
        const k = Math.min(box.w / logo.width, box.h / logo.height), w = logo.width * k, h = logo.height * k;
        g.drawImage(logo, LW / 2 - w / 2, box.y + box.h - h, w, h);
      }
      printLine(g, 'BUJAIRAMI', SERIF, '600', 1.35, 12.5, LW / 2, 19.4);
      printLine(g, 'SYDNEY', SERIF, '600', 0.95, 6.6, LW / 2, 21.6);
      printLine(g, 'NonStop', SANS, '500', 3.9, 23, LW / 2, 28.6);
      printLine(g, 'EXTRAIT DE PARFUM', SANS, '400', 1.4, 17.5, LW / 2, 33.8);
      printLine(g, 'Natural Spray', SANS, '400', 1.05, 9.5, LW / 2, 36.4);
      printLine(g, '3.4 FL OZ e 100ml', SANS, '400', 1.45, 18, LW / 2, 39.4);
    };
    let ctx: CanvasRenderingContext2D | undefined;
    const tex = canvasTexture(LW, LH, 64, (g) => { ctx = g; draw(g); });
    if (mark) {
      loadMark(mark).then((img) => {
        if (!ctx) return;
        const t = cutEmblem(img);
        ctx.clearRect(0, 0, LW, LH); draw(ctx, t); tex.needsUpdate = true; onChange();
      }).catch(() => {});
    }
    const span = LW / (R + 0.15);
    const shape = new THREE.CylinderGeometry(R + 0.15, R + 0.15, LH, 32, 1, true, -span / 2, span);
    // a sticker on the outside: marked transparent so the glass's refraction pass leaves it out,
    // and drawn after the glass so nothing bends or reflects over it
    const label = add(shape, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: 0.2, transparent: true,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.2 }), 'Label', 7);
    label.position.y = LABEL.top - LH / 2;
  }

  bottle.userData.parts = [
    { name: 'Glass', at: [R, 50, 0] },
    { name: 'Cap', at: [0, NS.top, 0] },
  ];
  bottle.add(caustic(110, 100, [60, 230, 200], [200, 255, 240], 16));
  return bottle;
}

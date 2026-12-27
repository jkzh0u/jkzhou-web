import * as THREE from "three";
import { loadMark } from "./marks";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { canvasTexture, caustic, printLine, roundedBlock } from "./swyBottle";
import { cutEmblem } from "./nsBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Bujairami Psycho. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the label is on +Z)

   Sizes are measured from a straight-on studio shot, scaled from the glass's 56 mm width:
   - a clear glass block, 56 mm square seen from above and 110 tall, with softly rounded edges, every face cut in large diamond windows framed by bevelled bands
   - 3 mm walls and a 10 mm solid base, filled with water-clear juice
   - a square grey wooden cap 54 x 54 x 44.5, nearly the glass's width, BUJAIRAMI engraved through its stain to the raw wood
   - a slate label with a gold frame, 45 x 59, its top 27.5 mm under the top of the glass
------------------------------------------------------------------- */

const W = 56, D = 56, H = 110, WALL = 3, BASE = 10;
const CAP = { w: 54, h: 44.5 };
export const PS = { w: W, d: D, top: H + 1 + CAP.h };
const LABEL = { w: 45, h: 59, y: 53 };
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';
const BOLD_SERIF = 'Georgia, "Times New Roman", serif';
// the cut: smooth diamond windows, two across each face, 27 mm wide and 26 mm tall, on a lattice turned on its corners,
// framed by 3.6 mm bevelled bands that are rounded where they cross, like the real bottle's
// the lattice wraps right round the bottle, bending over the rounded corners: its width is set so
// a whole number of diamonds fits the glass's girth, so it meets itself without a seam
const CORNER = 4, GIRTH = 2 * (W - 2 * CORNER) + 2 * (D - 2 * CORNER) + 2 * Math.PI * CORNER;
const DIA = { a: GIRTH / 16, b: 13 }, BAND = 1.8;

// for a point on a face (mm, from the face's centre): which part of the cut it is on, and its slope
const cutAt = (x: number, y: number) => {
  const { a, b } = DIA;
  // the half steps put two whole diamonds side by side above and below the label
  const u = (x / a + y / b + 1) / 2, v = (x / a - y / b + 1) / 2;
  const fu = u - Math.floor(u) - 0.5, fv = v - Math.floor(v) - 0.5;
  // a rounded square in (u, v): its corners blend, so the windows' corners and the bands' crossings are round
  const p = 14, m = Math.pow(Math.pow(Math.abs(fu), p) + Math.pow(Math.abs(fv), p), 1 / p);
  const spacing = (2 * a * b) / Math.hypot(a, b); // mm between parallel band centres
  const edge = (0.5 - m) * spacing; // mm from the band's centre line
  // the slope points across the band, along the coordinate that is nearest its edge
  const wu = Math.pow(Math.abs(fu), p - 1) * Math.sign(fu), wv = Math.pow(Math.abs(fv), p - 1) * Math.sign(fv);
  let gx = (wu + wv) / a, gy = (wu - wv) / b; const gl = Math.hypot(gx, gy) || 1; gx /= gl; gy /= gl;
  return { edge, gx, gy };
};

// a normal map of the cut, and a texture of its outlines to lay over the glass
const cutMaps = (wmm: number, hmm: number) => {
  const ppm = 10, cw = Math.round(wmm * ppm), ch = Math.round(hmm * ppm);
  const nc = document.createElement('canvas'); nc.width = cw; nc.height = ch;
  const lc = document.createElement('canvas'); lc.width = cw; lc.height = ch;
  const ng = nc.getContext('2d')!, lg = lc.getContext('2d')!;
  const ni = ng.createImageData(cw, ch), li = lg.createImageData(cw, ch), nd = ni.data, ld = li.data;
  for (let py = 0; py < ch; py++) for (let px = 0; px < cw; px++) {
    const x = (px + 0.5) / ppm - wmm / 2, y = hmm / 2 - (py + 0.5) / ppm;
    const { edge, gx, gy } = cutAt(x, y);
    let nx = 0, ny = 0, line = 0;
    if (edge < BAND) {
      // the band: a rounded ridge with a fine cut down its middle, so it sparkles from every side
      const t = edge / BAND; // 0 at the centre line, 1 at the window
      const slope = t < 0.12 ? -1.6 : 1.5 * (1 - t) + 0.25;
      nx = -gx * slope; ny = -gy * slope;
      // dark outlines where the band meets the window and along its centre cut
      line = Math.max(Math.exp(-((edge - BAND) ** 2) / 0.02), 0.7 * Math.exp(-(edge ** 2) / 0.012));
    } else {
      // the window: very slightly domed
      const t = Math.min(1, (edge - BAND) / 6);
      nx = gx * 0.08 * (1 - t); ny = gy * 0.08 * (1 - t);
    }
    const len = Math.hypot(nx, ny, 1), i = (py * cw + px) * 4;
    nd[i] = (nx / len * 0.5 + 0.5) * 255; nd[i + 1] = (ny / len * 0.5 + 0.5) * 255; nd[i + 2] = (1 / len * 0.5 + 0.5) * 255; nd[i + 3] = 255;
    // the band itself is a pale frost, its outlines darker
    const band = edge < BAND ? 0.25 : 0;
    ld[i] = ld[i + 1] = ld[i + 2] = line > band ? 60 : 245;
    ld[i + 3] = Math.max(line, band) * 255;
  }
  ng.putImageData(ni, 0, 0); lg.putImageData(li, 0, 0);
  const normal = new THREE.CanvasTexture(nc), lines = new THREE.CanvasTexture(lc);
  normal.anisotropy = lines.anisotropy = 8; lines.colorSpace = THREE.SRGBColorSpace;
  return { normal, lines };
};

// grey stained wood, finished smooth: only a faint grain shows through the stain
const greyWood = () => canvasTexture(CAP.w, CAP.h, 24, (g, w, h) => {
  g.fillStyle = '#8e8f92'; g.fillRect(0, 0, w, h);
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * w, dark = rnd() < 0.55;
    g.strokeStyle = dark ? `rgba(90,90,92,${0.04 + rnd() * 0.1})` : `rgba(200,200,202,${0.03 + rnd() * 0.08})`;
    g.lineWidth = 0.08 + rnd() * 0.35;
    g.beginPath(); g.moveTo(x, 0);
    for (let y = 0; y <= h; y += 2) g.lineTo(x + Math.sin(y * 0.15 + i) * 0.25, y);
    g.stroke();
  }
  // short pores
  for (let i = 0; i < 160; i++) {
    g.fillStyle = `rgba(60,60,62,${0.06 + rnd() * 0.1})`;
    g.fillRect(rnd() * w, rnd() * h, 0.12, 0.5 + rnd() * 2.5);
  }
});

// the cap's top, sawn across the trunk: growth rings curving round a centre off the block's corner,
// fine rays running out across them, and open pores as dots instead of the sides' long streaks
const endGrain = () => canvasTexture(CAP.w, CAP.w, 24, (g, w, h) => {
  g.fillStyle = '#86878a'; g.fillRect(0, 0, w, h);
  let seed = 23; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const cx = w * 0.3, cy = h * 1.35, far = Math.hypot(w, cy) + 4;
  const wobble = (a: number, r: number) => Math.sin(a * 5 + 1) * 0.9 + Math.sin(a * 13 + r * 0.05) * 0.3;
  for (let r = 14; r < far; r += 1.1 + rnd() * 1.9) {
    // each ring is a soft band ending in a thin dark line of late wood
    const dark = 0.09 + rnd() * 0.13;
    for (const [off, width, a] of [[-0.45, 0.8, dark * 0.35], [0, 0.22, dark]]) {
      g.strokeStyle = `rgba(48,48,51,${a})`; g.lineWidth = width; g.beginPath();
      for (let k = 0; k <= 120; k++) {
        const t = -Math.PI + (k / 120) * Math.PI, q = r + off + wobble(t, r);
        g.lineTo(cx + Math.cos(t) * q, cy + Math.sin(t) * q);
      }
      g.stroke();
    }
  }
  for (let i = 0; i < 260; i++) {
    const t = -Math.PI * rnd(), r0 = 14 + rnd() * far, r1 = r0 + 4 + rnd() * 16;
    g.strokeStyle = `rgba(205,205,208,${0.05 + rnd() * 0.1})`; g.lineWidth = 0.06 + rnd() * 0.08;
    g.beginPath(); g.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); g.lineTo(cx + Math.cos(t) * r1, cy + Math.sin(t) * r1); g.stroke();
  }
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(42,42,45,${0.12 + rnd() * 0.25})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h, 0.05 + rnd() * 0.08, 0, 6.29); g.fill();
  }
});

// mark: the maker's logo, dark on a light ground; its crown and diamond are drawn in gold on the label
export function buildPsycho({ mark }: { mark?: string } = {}) {
  const bottle = new THREE.Group();
  bottle.name = 'Psycho';
  const onChange = () => (bottle.userData.onChange as (() => void) | undefined)?.();

  const m = {
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0, transmission: 1, ior: 1.52, thickness: 12,
      dispersion: 2.5, envMapIntensity: 1.3, depthWrite: false, attenuationColor: new THREE.Color(0xe8f0f0), attenuationDistance: 0.2 }),
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xfbfbf8, roughness: 0, transmission: 1, ior: 1.36, thickness: 20, envMapIntensity: 0.2 }),
    // transparent (at full opacity) keeps the cap out of the glass's refraction pass
    wood: new THREE.MeshStandardMaterial({ map: greyWood(), roughness: 0.7, transparent: true }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });
  m.wood.map!.wrapS = m.wood.map!.wrapT = THREE.ClampToEdgeWrapping;

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; mesh.renderOrder = order; bottle.add(mesh); return mesh;
  };

  /* ---------- glass and juice ---------- */
  add(roundedBlock(W, D, 4, 0, H, 3, 2), m.glass, 'Bottle glass', 1);
  add(roundedBlock(W - 2 * WALL, D - 2 * WALL, 2, BASE, H - 3, 3, 1.5), m.liquid, 'Liquid', 2);

  /* ---------- the diamond cut, one panel per face ---------- */
  const LY0 = 3, LY1 = H - 3, LH = LY1 - LY0;
  // a point on the glass's outline, `d` mm round it from the middle of the front, and its outward normal
  const around = (d: number) => {
    const hx = W / 2 - CORNER, hz = D / 2 - CORNER, arc = (Math.PI / 2) * CORNER;
    const segs: ((t: number) => [number, number, number, number])[] = [];
    const flat = (x0: number, z0: number, dx: number, dz: number, nx: number, nz: number) =>
      (t: number): [number, number, number, number] => [x0 + dx * t, z0 + dz * t, nx, nz];
    const bend = (cx: number, cz: number, a0: number) => (t: number): [number, number, number, number] => {
      const ang = a0 + t / CORNER, nx = Math.sin(ang), nz = Math.cos(ang);
      return [cx + nx * CORNER, cz + nz * CORNER, nx, nz];
    };
    const lens = [hx, arc, 2 * hz, arc, 2 * hx, arc, 2 * hz, arc, hx];
    segs.push(flat(0, D / 2, 1, 0, 0, 1), bend(hx, hz, 0), flat(W / 2, hz, 0, -1, 1, 0), bend(hx, -hz, Math.PI / 2),
      flat(hx, -D / 2, -1, 0, 0, -1), bend(-hx, -hz, Math.PI), flat(-W / 2, -hz, 0, 1, -1, 0), bend(-hx, hz, -Math.PI / 2),
      flat(-hx, D / 2, 1, 0, 0, 1));
    let t = ((d % GIRTH) + GIRTH) % GIRTH;
    for (let k = 0; k < lens.length; k++) { if (t <= lens[k] || k === lens.length - 1) return segs[k](Math.min(t, lens[k])); t -= lens[k]; }
    return segs[0](0);
  };
  // the bands stand proud of the glass as real relief, one band of glass wrapped round the bottle,
  // faded to nothing at its top and bottom; the ridges catch the room along their sides
  const ns = Math.round(GIRTH * 2), ny = Math.round(LH * 2);
  const verts: number[] = [], uvs: number[] = [], index: number[] = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= ns; i++) {
    const d = -GIRTH / 2 + (i / ns) * GIRTH, y = -LH / 2 + (j / ny) * LH;
    const { edge } = cutAt(d, y);
    let h = 0;
    if (edge < BAND) { const t = edge / BAND; h = 1.3 * (1 - t * t) ** 2; }
    h *= Math.max(0, Math.min(1, (LH / 2 - Math.abs(y)) / 2));
    const [px, pz, nx, nz] = around(d), lift = 0.05 + h;
    verts.push(px + nx * lift, LY0 + LH / 2 + y, pz + nz * lift); uvs.push(i / ns, j / ny);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < ns; i++) {
    const a = j * (ns + 1) + i, b = a + 1, c = a + ns + 1, e = c + 1;
    index.push(a, b, c, b, e, c);
  }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.setIndex(index); geom.computeVertexNormals();
  // the ridges are drawn as reflection only, added over the glass: a second refracting layer
  // made every frame far slower and washed the ridges' shading out
  const maps = cutMaps(GIRTH, LH);
  const ridge = new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, envMapIntensity: 1.6,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, normalMap: maps.normal });
  ridge.normalScale.set(0.3, 0.3);
  add(geom, ridge, 'Glass cut', 6);
  add(geom, new THREE.MeshBasicMaterial({ map: maps.lines, transparent: true, opacity: 0.45, depthWrite: false }), 'Glass grooves', 6);

  /* ---------- cap ---------- */
  const cap: THREE.Mesh = add(new RoundedBoxGeometry(CAP.w, CAP.h, CAP.w, 3, 1.2), m.wood, 'Cap');
  // the box's faces come in the order right, left, top, bottom, front, back
  const end = new THREE.MeshStandardMaterial({ name: 'end grain', map: endGrain(), roughness: 0.75, transparent: true });
  cap.material = [m.wood, m.wood, end, end, m.wood, m.wood];
  cap.position.y = H + 1 + CAP.h / 2;
  // the maker's name cut into the top of the cap, reading from the front, through the grey stain to the bare wood
  {
    const EW = 45, EH = 9;
    let ctx: CanvasRenderingContext2D | undefined;
    const tex = canvasTexture(EW, EH, 48, (g) => { ctx = g; });
    loadMark('/ps-bujairami.png').then((img) => {
      if (!ctx) return;
      const cw = ctx.canvas.width, ch = ctx.canvas.height, px = cw / EW; // canvas pixels per mm
      const pad = px * 0.5, lw = cw - 2 * pad, lh = (lw * img.height) / img.width, ly = (ch - lh) / 2;
      const layer = (draw: (g: CanvasRenderingContext2D) => void) => {
        const c = document.createElement('canvas'); c.width = cw; c.height = ch;
        const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; draw(g); return c;
      };
      const word = (g: CanvasRenderingContext2D, dx = 0, dy = 0) => g.drawImage(img, pad + dx, ly + dy, lw, lh);
      const around = layer((g) => { g.fillRect(0, 0, cw, ch); g.globalCompositeOperation = 'destination-out'; word(g); });
      // the floor of the cut: pale bare wood, shaded by the top and left walls
      const cut = layer((g) => {
        g.fillStyle = '#e6c492'; g.fillRect(0, 0, cw, ch);
        let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        for (let i = 0; i < 260; i++) {
          g.fillStyle = rnd() < 0.6 ? `rgba(140,88,42,${0.06 + rnd() * 0.2})` : `rgba(250,224,176,${0.1 + rnd() * 0.2})`;
          g.fillRect(rnd() * cw, 0, px * (0.04 + rnd() * 0.16), ch);
        }
        g.shadowColor = 'rgba(50,26,8,0.9)'; g.shadowBlur = px * 0.14; g.shadowOffsetX = px * 0.05; g.shadowOffsetY = px * 0.11;
        g.drawImage(around, 0, 0);
        g.shadowColor = 'transparent';
        g.globalCompositeOperation = 'destination-in'; word(g);
      });
      // the lower edge of the cut catches the light
      const lip = layer((g) => {
        word(g, px * 0.05, px * 0.09);
        g.globalCompositeOperation = 'source-in'; g.fillStyle = 'rgba(225,225,228,0.6)'; g.fillRect(0, 0, cw, ch);
        g.globalCompositeOperation = 'destination-out'; word(g);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.drawImage(lip, 0, 0); ctx.drawImage(cut, 0, 0);
      tex.needsUpdate = true; onChange();
    }).catch(() => {});
    const name = add(new THREE.PlaneGeometry(EW, EH), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, transparent: true, depthWrite: false,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.16 }), 'Cap engraving', 7);
    name.rotation.x = -Math.PI / 2; name.position.y = PS.top + 0.05;
  }
  // a gold collar just showing under the cap
  add(new THREE.CylinderGeometry(9, 9, 1.2, 40), new THREE.MeshStandardMaterial({ color: 0xd6b26a, metalness: 1, roughness: 0.25, transparent: true }), 'Collar')
    .position.y = H + 0.5;

  /* ---------- label ---------- */
  {
    const { w: LW, h: LH2 } = LABEL;
    const GOLD = '#e2bd74';
    const draw = (g: CanvasRenderingContext2D, logo?: HTMLCanvasElement) => {
      g.fillStyle = '#5b6069'; g.fillRect(0, 0, LW, LH2);
      // a gold frame: a broad band with a fine dark line inside it
      g.strokeStyle = GOLD; g.lineWidth = 1.3; g.strokeRect(0.65, 0.65, LW - 1.3, LH2 - 1.3);
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 0.15; g.strokeRect(1.5, 1.5, LW - 3, LH2 - 3);
      g.fillStyle = GOLD;
      if (logo) {
        const box = { y: 5, w: 15, h: 14 };
        const k = Math.min(box.w / logo.width, box.h / logo.height), w = logo.width * k, h = logo.height * k;
        g.drawImage(logo, LW / 2 - w / 2, box.y + box.h - h, w, h);
      }
      printLine(g, 'BUJAIRAMI', BOLD_SERIF, '400', 1.6, 15.5, LW / 2, 23.4);
      printLine(g, 'SYDNEY', BOLD_SERIF, '400', 1.05, 7.4, LW / 2, 26);
      g.fillStyle = '#f4f2ee';
      printLine(g, 'Psycho', BOLD_SERIF, '700', 4.8, 22.5, LW / 2, 35);
      printLine(g, 'EXTRAIT DE PARFUM', SANS, '400', 1.6, 21, LW / 2, 44);
      printLine(g, 'Natural Spray', SANS, '400', 1.25, 11.2, LW / 2, 47);
      printLine(g, '3.4 FL OZ e 100ml', SANS, '400', 1.6, 20, LW / 2, 50.6);
    };
    let ctx: CanvasRenderingContext2D | undefined;
    const tex = canvasTexture(LW, LH2, 64, (g) => { ctx = g; draw(g); });
    if (mark) {
      loadMark(mark).then((img) => { if (!ctx) return; ctx.clearRect(0, 0, LW, LH2); draw(ctx, cutEmblem(img)); tex.needsUpdate = true; onChange(); }).catch(() => {});
    }
    // a sticker on the outside, kept out of the glass's refraction and drawn over the cut
    const label = add(new THREE.PlaneGeometry(LW, LH2), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.45, metalness: 0.15,
      transparent: true, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.18 }), 'Label', 8);
    label.position.set(0, LABEL.y, D / 2 + 0.2);
  }

  bottle.userData.parts = [
    { name: 'Glass', at: [W / 2, 40, 0] },
    { name: 'Cap', at: [0, PS.top, 0] },
  ];
  bottle.add(caustic(W + 50, D + 50, [235, 240, 240], [255, 255, 255], 14));
  return bottle;
}

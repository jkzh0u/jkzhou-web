import * as THREE from "three";
import { canvasTexture, caustic, printLine } from "./swyBottle";
import { turned } from "./nsBottle";

/* ------------------------------------------------------------------
   A bottle of Reflection Elixir Mykonos. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the label is on +Z)

   Sizes are measured from photos of the bottle lying on a 1-inch cutting mat, checked against a
   straight-on product shot:
   - a round glass bottle 56 mm across and 70 mm tall: a crisp foot, straight sides up to 50 mm,
     then a full, round shoulder (a superellipse) to a 26 mm neck; 3 mm walls and an 8 mm solid base
   - a polished silver cap 26 mm tall: a short bowl that flares out from the neck into a 38.6 mm drum
   - MYKONOS raised in the glass on the back, low down
   - violet glass with clear juice
   - a light polished silver plate, 48 x 31, sunk 1.2 mm into a recess in the glass
------------------------------------------------------------------- */

const R = 28, H = 75, WALL = 3, BASE = 8;
const CAP = { r: 19.5, h: 30.7 };
export const MY = { w: 2 * R, d: 2 * R, top: H + CAP.h };
const PLATE = { w: 38, h: 24.7, y: 33, sink: 1.2 };
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';

// The glass's and the cap's outlines, from the owner's vector drawings of them: the left half of each
// as cubic curves in the drawing's own units, from the bottom centre round to the top centre
type Curve = [number, number][];
const GLASS_SVG = { cx: 121.7, half: 121, bottom: 324, height: 323.5, curves: [
  [[121.7, 324], [98, 324], [75, 324], [51.7, 324]],
  [[51.7, 324], [6.9, 324], [-0.96, 305], [0.7, 295.5]],
  [[0.7, 295.5], [0.7, 222], [0.7, 149], [0.7, 75.5]],
  [[0.7, 75.5], [2.87, 58], [21.3, 18.5], [77.7, 0.5]],
  [[77.7, 0.5], [92, 0.5], [107, 0.5], [121.7, 0.5]],
] as Curve[] };
const CAP_SVG = { cx: 88.25, half: 87.75, bottom: 138.7, height: 138, curves: [
  [[88.25, 138.7], [70, 138.7], [52, 138.7], [34, 138.7]],
  [[34, 138.7], [12.8, 127.5], [0.5, 104], [0.5, 87.7]],
  [[0.5, 87.7], [0.5, 63], [0.5, 39], [0.5, 14.2]],
  [[0.5, 14.2], [0.5, 5.6], [5.4, 0.7], [13, 0.7]],
  [[13, 0.7], [38, 0.7], [63, 0.7], [88.25, 0.7]],
] as Curve[] };
// a drawing's outline as [radius, height] in mm, scaled to `r` across and `h` tall
const fromSvg = (svg: typeof GLASS_SVG, r: number, h: number, steps = 24) => {
  const p: [number, number][] = [];
  for (const [a, b, c, d] of svg.curves) for (let i = 0; i <= steps; i++) {
    const t = i / steps, u = 1 - t;
    const x = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0];
    const y = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1];
    const q: [number, number] = [Math.max(0.01, ((svg.cx - x) / svg.half) * r), ((svg.bottom - y) / svg.height) * h];
    // each curve starts where the last ended: skip the repeat, or the lathe gets a zero-length step whose
    // normal is undefined and the shading breaks into a hard line at every join
    const last = p[p.length - 1];
    if (!last || Math.hypot(q[0] - last[0], q[1] - last[1]) > 1e-4) p.push(q);
  }
  return p;
};

// What the chrome mirrors, as a panorama: a bright room with tall dark gaps between its lights and a
// grey floor, so the polished faces show the strong black and white bands of real chrome
const chromeRoom = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#ffffff'); sky.addColorStop(0.3, '#f2f2f4'); sky.addColorStop(0.5, '#d2d2d6'); sky.addColorStop(0.75, '#a4a4aa'); sky.addColorStop(1, '#86868c');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  const strip = (u: number, w: number, a: number) => {
    const s = g.createLinearGradient((u - w) * 1024, 0, (u + w) * 1024, 0);
    s.addColorStop(0, 'rgba(20,20,24,0)'); s.addColorStop(0.3, `rgba(20,20,24,${a})`);
    s.addColorStop(0.7, `rgba(20,20,24,${a})`); s.addColorStop(1, 'rgba(20,20,24,0)');
    g.fillStyle = s; g.fillRect((u - w) * 1024, 0, 2 * w * 1024, 512);
  };
  strip(0.12, 0.05, 0.5); strip(0.42, 0.04, 0.4); strip(0.7, 0.06, 0.55); strip(0.9, 0.03, 0.35);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// What the glass mirrors: soft, tall window lights that fade out slowly at their ends, so a streak runs on
// over the shoulder and dies away instead of stopping at a line
const glassRoom = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1c1c20'; g.fillRect(0, 0, 1024, 512);
  const fade = g.createLinearGradient(0, 0, 0, 512);
  fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.15, 'rgba(0,0,0,0)');
  fade.addColorStop(0.75, 'rgba(0,0,0,0)'); fade.addColorStop(1, 'rgba(0,0,0,1)');
  const light = (u: number, w: number, a: number) => {
    const s = g.createLinearGradient((u - w) * 1024, 0, (u + w) * 1024, 0);
    s.addColorStop(0, 'rgba(255,255,255,0)'); s.addColorStop(0.5, `rgba(255,255,255,${a})`); s.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = s; g.fillRect((u - w) * 1024, 0, 2 * w * 1024, 512);
  };
  light(0.18, 0.035, 0.9); light(0.32, 0.02, 0.6); light(0.68, 0.03, 0.8); light(0.84, 0.05, 0.5);
  g.fillStyle = fade; g.fillRect(0, 0, 1024, 512);
  g.filter = 'blur(6px)'; g.drawImage(c, 0, 0); g.filter = 'none';
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export function buildMykonos() {
  const bottle = new THREE.Group();
  bottle.name = 'Mykonos';

  const m = {
    // the colour is in the glass: violet, deepening where it is thick, so the solid base reads darkest
    glass: new THREE.MeshPhysicalMaterial({ color: 0xd2bcff, roughness: 0, transmission: 1, ior: 1.52, thickness: 10,
      dispersion: 2.5, envMapIntensity: 1.3, depthWrite: false, attenuationColor: new THREE.Color(0x9a62f0), attenuationDistance: 0.022 }),
    skin: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, envMapIntensity: 1.1,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    // the juice is clear. This renderer cannot show the tinted glass behind the juice through it, so the
    // juice carries a light version of the glass's violet to stand in for the two walls you look through
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xe4d6ff, roughness: 0, transmission: 1, ior: 1.36, thickness: 30,
      envMapIntensity: 0.2, attenuationColor: new THREE.Color(0xb48cf4), attenuationDistance: 0.12 }),
    // bright polished silver; transparent keeps it out of the glass's refraction pass
    chrome: new THREE.MeshStandardMaterial({ color: 0xf4f4f8, metalness: 1, roughness: 0.05, envMapIntensity: 1.25, transparent: true }),
  };
  m.chrome.envMap = chromeRoom();
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; mesh.renderOrder = order; bottle.add(mesh); return mesh;
  };

  /* ---------- glass and juice ---------- */
  const glass = turned(fromSvg(GLASS_SVG, R, H), 128);
  // the glass darkens over its last few mm where it meets what it stands on, so it sits down on the shelf
  {
    const pos = glass.attributes.position, col = new Float32Array(pos.count * 3), dark = new THREE.Color(0x5a3ea0);
    for (let i = 0; i < pos.count; i++) {
      const k = THREE.MathUtils.smoothstep(pos.getY(i), 0, 5), c = dark.clone().lerp(new THREE.Color(0xffffff), k);
      col.set([c.r, c.g, c.b], i * 3);
    }
    glass.setAttribute('color', new THREE.BufferAttribute(col, 3));
    m.glass.vertexColors = true;
  }
  const room = glassRoom();
  m.glass.envMap = room; m.skin.envMap = room;
  add(glass, m.glass, 'Bottle glass', 1);
  add(glass.clone(), m.skin, 'Glass reflections', 6);
  // the juice: the glass's outline drawn in by the walls, over the solid base
  const juice = fromSvg(GLASS_SVG, R, H).map(([r, y]) => [Math.max(0.01, r - WALL), BASE + (y / H) * (H - 3 - BASE)] as [number, number]);
  add(turned(juice, 128), m.liquid, 'Liquid', 2);

  /* ---------- cap ---------- */
  {
    const { r } = CAP, p = fromSvg(CAP_SVG, r, CAP.h).map(([x, y]) => [x, H + y] as [number, number]);
    add(turned(p), m.chrome, 'Cap');
    // the name stands up off the top in raised chrome letters, like the embossing on a card
    const name = (g: CanvasRenderingContext2D) => printLine(g, 'MYKONOS', SANS, '700', 5.6, 29, r, r + 2.6);
    const bump = canvasTexture(2 * r, 2 * r, 32, (g) => {
      g.fillStyle = '#000'; g.fillRect(0, 0, 2 * r, 2 * r);
      g.fillStyle = '#fff'; g.filter = 'blur(1.6px)'; name(g);
    });
    bump.colorSpace = THREE.NoColorSpace;
    // the letters' faces are a touch darker than the polished top, as raised chrome reads in a photo
    const tint = canvasTexture(2 * r, 2 * r, 32, (g) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, 2 * r, 2 * r);
      g.fillStyle = '#b4b4ba'; name(g);
    });
    const topMat = m.chrome.clone(); topMat.bumpMap = bump; topMat.bumpScale = 9; topMat.map = tint; topMat.envMap = m.chrome.envMap;
    const top = add(new THREE.CircleGeometry(r - 3, 64), topMat, 'Cap top', 8);
    top.rotation.x = -Math.PI / 2; top.position.y = MY.top + 0.02;
  }

  /* ---------- silver plate, set into a recess in the glass ---------- */
  {
    const { w: LW, h: LH, sink } = PLATE;
    const tex = canvasTexture(LW, LH, 64, (g) => {
      // light, plain polished silver: no grain, the room's reflection does the rest
      g.fillStyle = '#f6f6f9'; g.fillRect(0, 0, LW, LH);
      for (const [x, y] of [[1.8, 1.8], [LW - 1.8, 1.8], [1.8, LH - 1.8], [LW - 1.8, LH - 1.8]]) {
        g.fillStyle = 'rgba(120,120,128,0.55)'; g.beginPath(); g.arc(x, y, 0.45, 0, Math.PI * 2); g.fill();
      }
      g.fillStyle = '#111114';
      printLine(g, 'REFLECTION', SANS, '600', 2.9, 25, LW / 2, 9.2);
      printLine(g, 'ELIXIR', SANS, '600', 2.9, 13.5, LW / 2, 14.2);
      printLine(g, 'MYKONOS', SANS, '400', 2.1, 17, LW / 2, 19);
    });
    // the plate sits at the bottom of a recess cut into the glass, `sink` mm deep
    const RP = R - sink, span = LW / R;
    const plate = add(new THREE.CylinderGeometry(RP, RP, LH, 48, 1, true, -span / 2, span),
      new THREE.MeshStandardMaterial({ map: tex, metalness: 0.55, roughness: 0.12, envMap: m.chrome.envMap,
        envMapIntensity: 0.85, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.12, transparent: true }), 'Plate', 7);
    plate.position.y = PLATE.y;
    // the recess's edge: a small quarter round where the glass's surface rolls over, then a straight wall
    // down onto the plate, so the cut stays tight to the plate instead of spreading out over the glass
    const RAD = 0.5, hw = LW / 2, hh = LH / 2, N = 24, K = 8;
    const pos: number[] = [], nor: number[] = [];
    // sx along the surface, y up, at depth `r`; normal from a radial part and a part in the surface (es, ey)
    const put = (sx: number, y: number, r: number, nr: number, es: number, ey: number) => {
      const a = sx / R, ca = Math.cos(a), sa = Math.sin(a);
      pos.push(Math.sin(a) * r, PLATE.y + y, Math.cos(a) * r);
      const n = new THREE.Vector3(sa * nr + ca * es, ey, ca * nr - sa * es).normalize();
      nor.push(n.x, n.y, n.z);
    };
    // one side: `edge(t, d)` is the point d mm out from the plate's edge, e = (es, ey) points away from the plate
    const side = (edge: (t: number, d: number) => [number, number], es: number, ey: number) => {
      const at = (t: number, k: number) => {
        // row 0 is the foot of the wall on the plate; rows 1..K run round the quarter round
        const th = k === 0 ? 0 : ((k - 1) / (K - 1)) * Math.PI / 2;
        const d = RAD * (1 - Math.cos(th)), r = k === 0 ? RP : R - RAD + RAD * Math.sin(th);
        const [sx, y] = edge(t, d);
        return [sx, y, r, Math.sin(th), -Math.cos(th) * es, -Math.cos(th) * ey] as const;
      };
      for (let i = 0; i < N; i++) for (let k = 0; k < K; k++) {
        const q = [at(i / N, k), at((i + 1) / N, k), at((i + 1) / N, k + 1), at(i / N, k + 1)];
        for (const j of [0, 1, 2, 0, 2, 3]) { const [sx, y, r, nr, a, b] = q[j]; put(sx, y, r, nr, a, b); }
      }
    };
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    side((t, d) => [lerp(-hw - d, hw + d, t), hh + d], 0, 1);
    side((t, d) => [lerp(hw + d, -hw - d, t), -hh - d], 0, -1);
    side((t, d) => [-hw - d, lerp(-hh - d, hh + d, t)], -1, 0);
    side((t, d) => [hw + d, lerp(hh + d, -hh - d, t)], 1, 0);
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    edgeGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    add(edgeGeo, new THREE.MeshStandardMaterial({ color: 0xe6defa, roughness: 0.1, metalness: 0, envMap: m.chrome.envMap,
      envMapIntensity: 0.7, transparent: true, opacity: 0.75, side: THREE.DoubleSide }), 'Recess edge', 7);
  }

  /* ---------- MYKONOS raised in the glass on the back ---------- */
  {
    const TW = 42, TH = 7, span = TW / (R + 0.2);
    const letters = (fill: string) => canvasTexture(TW, TH, 64, (g) => {
      g.fillStyle = fill; printLine(g, 'MYKONOS', SANS, '600', 4.6, 36, TW / 2, 5.8);
    });
    // the letters stand out of the glass: a soft shadow just under each stroke, then the stroke itself
    // lit from above, so they read as raised rather than printed
    const layer = (fill: string, opacity: number, dy: number, lift: number, bump: boolean) => {
      const tex = letters(fill);
      const mat = new THREE.MeshPhysicalMaterial({ map: tex, transparent: true, opacity, depthWrite: false, roughness: 0.1,
        clearcoat: 1, envMapIntensity: 1.2 });
      if (bump) { const hb = letters('#fff'); hb.colorSpace = THREE.NoColorSpace; mat.bumpMap = hb; mat.bumpScale = 8; }
      const mesh = add(new THREE.CylinderGeometry(R + lift, R + lift, TH, 48, 1, true, Math.PI - span / 2, span), mat, 'Back lettering', 7);
      mesh.position.y = 13 + dy;
    };
    layer('#3a2a5c', 0.28, -0.25, 0.15, false);
    layer('#f8f4ff', 0.85, 0, 0.3, true);
  }

  bottle.userData.parts = [
    { name: 'Glass', at: [R, 30, 0] },
    { name: 'Cap', at: [0, MY.top, 0] },
  ];
  bottle.add(caustic(120, 110, [160, 110, 255], [220, 200, 255], 16));
  return bottle;
}

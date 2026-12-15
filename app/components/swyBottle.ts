import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* ------------------------------------------------------------------
   A 50 ml bottle of Stronger With You Intensely. Everything below is in millimetres.
   X = width of the bottle, Y = up (the base sits on y = 0), Z = depth (the printed face is +Z)

   Sizes come from photos of the bottle, scaled from the body's 74 mm width:
   - body 74 x 46 x 86, vertical edges r 9, foot r 8. The top is a pillow: over its last 16 mm it
     domes in 24 mm across the width and 13.5 mm through the depth, up to a small flat for the neck
   - hollow inside, full: it reaches 3 mm under the top. From 66 mm up its shoulders slant 14 mm in
     toward the neck, rounding over only at the very top. Widest under the shoulders (66 x 38, walls 4 mm),
     it tapers to 58 x 30 toward the 18 mm base and rounds off there with 17 mm corners.
   - cap 43 mm tall: a 30 mm ball sitting just into a 17 mm collar of six flat crossing bands, 29 mm across
------------------------------------------------------------------- */

/** Overall size, for framing: the body, and the top of the cap */
export const BOTTLE = { w: 74, d: 46, h: 83.5, top: 121 };

const W = BOTTLE.w, D = BOTTLE.d, H = BOTTLE.h;
const BASE = 19;
// the foot turns under in a tight round, a little tighter still front to back
const BODY_BOTTOM: Top = { x: 10, z: 7, y: 10 };
const BODY_TOP: Top = { x: 24, z: 13.5, y: 16 };
// The hollow, as a half width and half depth at each height
const CAVITY = {
  y0: BASE, y1: H - 1.5,
  low: { hw: 29.5, hd: 16 }, high: { hw: 33.5, hd: 19 }, // sides, narrowing toward the bottom
  foot: 7,                                              // round of the bottom corners
  shoulder: { y: H - BODY_TOP.y },                       // where the glass's shoulder starts
};
const FILL = CAVITY.y1;                     // full
// the smaller of a and b, blended over about k so a hand-over between two shapes leaves no edge
const smin = (a: number, b: number, k: number) => -k * Math.log(Math.exp(-a / k) + Math.exp(-b / k));
// half width and depth of the outside of the glass at height y, over its pillow top
const bodyAt = (y: number) => {
  const u = Math.min(1, Math.max(0, (y - (H - BODY_TOP.y)) / BODY_TOP.y)), k = 1 - Math.sqrt(1 - u * u);
  return { hw: W / 2 - BODY_TOP.x * k, hd: D / 2 - BODY_TOP.z * k };
};
// the highest a copy of the hollow grown by -inset may reach, still inside the glass
const cavityTop = (inset: number) => Math.min(CAVITY.y1 - inset, H - 0.4);
// half width and depth of the hollow at height y, or null outside it
const cavityAt = (y: number, inset = 0, round = true): { hw: number; hd: number } | null => {
  const { y0, y1, low, high, foot, shoulder } = CAVITY;
  if (y < y0 + inset || y > cavityTop(inset)) return null;
  const t = Math.min(1, Math.max(0, (y - y0) / (shoulder.y - y0)));
  let hw = low.hw + (high.hw - low.hw) * t, hd = low.hd + (high.hd - low.hd) * t;
  if (y < y0 + foot) {
    // half a straight bevel, half a round: the corner reads as a soft diagonal
    const u = (y0 + foot - y) / foot, k = foot * (0.5 * u + 0.5 * (1 - Math.sqrt(Math.max(0, 1 - u * u))));
    hw -= k; hd -= k * 0.8;
  }
  // the upper corners bevel in along a long diagonal, from 13 mm under the top
  const bt = Math.min(1, Math.max(0, (y - (y1 - 13)) / 13)), bevel = bt * bt * (3 - 2 * bt);
  hw -= 7.5 * bevel; hd -= 3 * bevel;
  // Over the shoulders the hollow follows the outside of the glass, the wall thinning from 4 mm
  // to 1.5 mm at the top, so the juice fills the shoulders right out to the glass
  // (blended at every height, not just above the shoulder, or the blend's start leaves a step)
  const out = bodyAt(y);
  const wall = 4 - 2.5 * Math.min(1, Math.max(0, y - shoulder.y) / (y1 - shoulder.y));
  hw = smin(hw, out.hw - wall, 1.2); hd = smin(hd, out.hd - wall, 1.2);
  // the top rounds over into its flat instead of meeting it in a crease that would catch the light
  const top = cavityTop(inset), rt = 3.5;
  if (round && y > top - rt) {
    const v = Math.min(1, (y - (top - rt)) / rt), k = rt * (1 - Math.sqrt(Math.max(0, 1 - v * v)));
    hw -= k; hd -= k;
  }
  // grown copies of the hollow never pass outside the glass
  return { hw: Math.min(hw - inset, out.hw - 0.3), hd: Math.min(hd - inset, out.hd - 0.3) };
};
// the hollow's surface: rings dense round the foot and the dome, every 2.5 mm between
const cavityGeometry = (inset: number, neck?: { r: number; y: number }) => {
  const { y0, y1, foot, shoulder } = CAVITY, ys: number[] = [];
  for (let i = 0; i <= 10; i++) ys.push(y0 + foot * (1 - Math.cos((i / 10) * Math.PI / 2)));
  for (let y = y0 + foot + 1.5; y < shoulder.y; y += 1.5) ys.push(y);
  // fine steps over the shoulder, so its reflections run as smooth curves instead of bands
  for (let i = 0; i <= 60; i++) ys.push(shoulder.y + (y1 - shoulder.y) * Math.sin((i / 60) * Math.PI / 2));
  // dense over the rounded top edge
  const top = cavityTop(inset);
  if (!neck) for (let i = 0; i <= 10; i++) ys.push(top - 3.5 + 3.5 * Math.sin((i / 10) * Math.PI / 2));
  ys.sort((a, b) => a - b);
  for (let i = ys.length - 1; i > 0; i--) if (ys[i] - ys[i - 1] < 0.05) ys.splice(i, 1);
  const sections: Section[] = [];
  ys.forEach((y) => {
    const yy = Math.min(Math.max(y, y0 + inset + 0.01), cavityTop(inset) - 0.01), c = cavityAt(yy, inset, !neck);
    if (c) sections.push({ w: c.hw * 2, d: c.hd * 2, r: Math.min(8, c.hd - 0.5, c.hw - 0.5), y: yy });
  });
  if (neck) sweepToNeck(sections, neck.r, neck.y, true);
  return loft(sections, 1.2);
};
// the ball sits down into the collar, leaving the top band as a slim lip round it
const BALL_R = 14.8, BALL_Y = 19.9;
const NECK = 4;                             // glass neck showing above the shoulders, under the collar
// Carries a stack of sections on up into the neck in one concave sweep: out of the shoulders
// nearly flat, turning up to a circle of radius r at height y. Part of the same surface, so
// nothing is buried in the glass to show through it.
// roll: start with no inward step, for a surface arriving nearly upright (the juice), so it rolls
// over before sweeping in rather than meeting the sweep in a crease
const sweepToNeck = (sections: Section[], r: number, y: number, roll = false) => {
  const last = sections[sections.length - 1], n = roll ? 20 : 14;
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = Math.pow(t, 0.6);
    const e = roll ? 1 - u * u * (3 - 2 * u) : Math.pow(1 - t, 3.6);
    const w = 2 * r + (last.w - 2 * r) * e, d = 2 * r + (last.d - 2 * r) * e;
    sections.push({ w, d, r: Math.min(w, d) / 2 - (Math.min(w, d) / 2 - last.r) * e, y: last.y + (y - last.y) * t });
  }
  return sections;
};

// rounded-rectangle outline, counter-clockwise; `sides` adds that many points along the straight
// sides running across and up, so rings of different sizes still line up point for point
const rrPoints = (w: number, h: number, r: number, k = 10, sides: [number, number] = [0, 0]) => {
  const hw = w / 2, hh = h / 2; r = Math.min(r, hw, hh);
  const pts: [number, number][] = [];
  const corners = [[hw - r, hh - r, 0], [-(hw - r), hh - r, 0.5], [-(hw - r), -(hh - r), 1], [hw - r, -(hh - r), 1.5]];
  corners.forEach(([cx, cy, q], c) => {
    for (let i = 0; i <= k; i++) { const a = (q + i / k / 2) * Math.PI; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    const n = sides[c % 2] + 1;
    if (n < 2) return;
    const [x0, y0] = pts[pts.length - 1], [nx, ny, nq] = corners[(c + 1) % 4];
    const x1 = nx + r * Math.cos(nq * Math.PI), y1 = ny + r * Math.sin(nq * Math.PI);
    for (let i = 1; i < n; i++) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  });
  return pts;
};
export type Section = { w: number; d: number; r: number; y: number };
// closed skin over a stack of rounded rectangles in the XZ plane, listed bottom to top
export const loft = (sections: Section[], step = 0) => {
  const big = sections.reduce((a, b) => (b.w > a.w ? b : a));
  const sides: [number, number] = step ? [Math.floor((big.w - 2 * big.r) / step), Math.floor((big.d - 2 * big.r) / step)] : [0, 0];
  return skin(sections.map((s) => rrPoints(s.w, s.d, s.r, 12, sides).map(([x, z]) => [x, s.y, -z])));
};
// Closed surface through rings of equal length (counter-clockwise seen from above, bottom to top),
// with a fan closing each end
const skin = (rings: number[][][]) => {
  const n = rings[0].length, pos: number[] = [], idx: number[] = [];
  rings.forEach((ring) => ring.forEach((p) => pos.push(...p)));
  for (let s = 0; s < rings.length - 1; s++) for (let i = 0; i < n; i++) {
    const a = s * n + i, b = s * n + ((i + 1) % n), c = (s + 1) * n + i, d = (s + 1) * n + ((i + 1) % n);
    idx.push(a, b, d, a, d, c);
  }
  const cap = (ring: number, flip: boolean) => {
    const c = pos.length / 3; pos.push(0, rings[ring][0][1], 0);
    for (let i = 0; i < n; i++) { const a = ring * n + i, b = ring * n + ((i + 1) % n); if (flip) idx.push(c, b, a); else idx.push(c, a, b); }
  };
  cap(0, true);
  cap(rings.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};
// A block with rounded vertical edges and a rounded foot. The top rounds over separately across
// the width and through the depth (`top` gives how far in, in x and z, it curves over the last
// `top.y` mm), which turns a box into a pillow when the depth rounds over harder than the width.
export type Top = { x: number; z: number; y: number };
export const roundedBlock = (w: number, d: number, r: number, y0: number, y1: number, rb: number | Top, rt: number | Top, step = 0,
  neck?: { r: number; y: number }) => {
  const top = typeof rt === 'number' ? { x: rt, z: rt, y: rt } : rt;
  const bot = typeof rb === 'number' ? { x: rb, z: rb, y: rb } : rb;
  const s: Section[] = [];
  const at = (ix: number, iz: number, y: number) => s.push({ w: w - 2 * ix, d: d - 2 * iz, r: Math.max(r - Math.min(ix, iz), 1.2), y });
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI / 2, k = 1 - Math.sin(a);
    at(bot.x * k, bot.z * k, y0 + bot.y * (1 - Math.cos(a)));
  }
  // extra rings up the straight walls when the surface needs vertices to carry colour
  if (step) for (let y = y0 + bot.y + step; y < y1 - top.y; y += step) at(0, 0, y);
  const n = 16, aMax = neck ? Math.PI * 0.43 : Math.PI / 2;
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * aMax, k = 1 - Math.cos(a);
    // the last ring is shrunk to a small flat for the neck rather than a point
    at(Math.min(top.x * k, w / 2 - 9.5), Math.min(top.z * k, d / 2 - 9.5), y1 - top.y + top.y * Math.sin(a));
  }
  s.sort((a, b) => a.y - b.y);
  if (neck) sweepToNeck(s, neck.r, neck.y);
  return loft(s, step);
};

// Light focused through the glass and juice onto whatever the bottle stands on: a soft tinted pool
// spilling out behind it, with a brighter band where the thick base concentrates it. A renderer like
// this one cannot trace caustics, so it is painted on and added over the surface below.
export const caustic = (w: number, d: number, tint: [number, number, number], core: [number, number, number], back = 18) => {
  const c = document.createElement('canvas'); c.width = 256; c.height = 256;
  const g = c.getContext('2d')!;
  const glow = (r: number, col: [number, number, number], a: number, sy = 1) => {
    g.save(); g.translate(128, 128); g.scale(1, sy);
    const grad = g.createRadialGradient(0, 0, 0, 0, 0, r);
    grad.addColorStop(0, `rgba(${col.join(',')},${a})`); grad.addColorStop(1, `rgba(${col.join(',')},0)`);
    g.fillStyle = grad; g.fillRect(-128, -128 / sy, 256, 256 / sy); g.restore();
  };
  glow(128, tint, 0.55, 0.75);
  glow(70, core, 0.6, 0.45);
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, opacity: 0.55 }));
  m.rotation.x = -Math.PI / 2; m.position.set(0, 0.4, -back);
  m.renderOrder = -1; m.name = 'Caustic';
  return m;
};

export const canvasTexture = (wmm: number, hmm: number, ppm: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
  const c = document.createElement('canvas');
  c.width = Math.round(wmm * ppm); c.height = Math.round(hmm * ppm);
  const g = c.getContext('2d')!; g.scale(ppm, ppm); draw(g, wmm, hmm);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
};
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';
export const SERIF = 'Didot, "Bodoni 72", "Bodoni MT", "Times New Roman", serif';
// One line of print, set to the cap height and width measured off the bottle: the size gives the
// height, and the letter spacing makes up the width
export const printLine = (g: CanvasRenderingContext2D, text: string, font: string, weight: string, capHeight: number,
  width: number, cx: number, baseline: number) => {
  let size = capHeight / 0.71;
  g.letterSpacing = '0px'; g.font = `${weight} ${size}px ${font}`;
  let natural = g.measureText(text).width;
  if (natural > width) { size *= width / natural; g.font = `${weight} ${size}px ${font}`; natural = width; }
  const spacing = (width - natural) / Math.max(text.length - 1, 1);
  g.letterSpacing = `${spacing}px`;
  g.textAlign = 'left';
  g.fillText(text, cx - width / 2, baseline);
  return { left: cx - width / 2, spacing, size };
};

// Thick glass goes dark where its surface turns edge-on to the eye: light there is bent in from
// the darker room around it, or reflected back inside. Against a white page this shading is what
// shows the glass's shape, so it is drawn as a dark film that thickens toward the silhouette.
// sides: fade out on surfaces facing up or down, so a rim runs down the sides only
export const edgeShade = (colour: number, strength: number, power: number, additive = false, sides = false) => new THREE.ShaderMaterial({
  uniforms: { colour: { value: new THREE.Color(colour) }, strength: { value: strength }, power: { value: power },
    sides: { value: sides ? 1 : 0 } },
  vertexShader: `
    uniform float sides;
    varying vec3 vNormal; varying vec3 vView; varying float vKeep;
    void main() {
      vec4 mv = modelViewMatrix * vec4(position, 1.0);
      vNormal = normalize(normalMatrix * normal); vView = normalize(-mv.xyz);
      vKeep = mix(1.0, 1.0 - smoothstep(0.04, 0.16, abs(normal.y)), sides);
      gl_Position = projectionMatrix * mv;
    }`,
  fragmentShader: `
    uniform vec3 colour; uniform float strength; uniform float power;
    varying vec3 vNormal; varying vec3 vView; varying float vKeep;
    void main() {
      float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vView)));
      gl_FragColor = vec4(colour, strength * pow(edge, power) * vKeep);
      #include <colorspace_fragment>
    }`,
  transparent: true, depthWrite: false, ...(additive ? { blending: THREE.AdditiveBlending } : {}),
});

/** mark: an image to print in the gap between EMPORIO and ARMANI, if you have one */
export function buildBottle({ mark }: { mark?: string } = {}) {
  const bottle = new THREE.Group();
  bottle.name = 'Stronger With You Intensely';

  /* ---------- materials ---------- */
  const m = {
    // Heavy flint glass. It writes no depth, so the juice inside draws over it: a transmissive
    // surface only sees opaque things behind it, and would otherwise hide the juice. The glass's
    // own reflections come back on top from the "skin" below. The peach tint is the juice's light
    // caught in the thick base, which glows orange in every photo.
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0, transmission: 1, ior: 1.52, thickness: 12,
      dispersion: 2.5, envMapIntensity: 1.4, depthWrite: false, attenuationColor: new THREE.Color(0xf4d2b2), attenuationDistance: 0.05 }),
    // reflections of the outer surface only: black adds nothing, the highlights add on top
    skin: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.07, envMapIntensity: 1.1, clearcoat: 0,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    // Transmission uses one thickness for the whole surface, so the depth is painted on as vertex
    // colours, which tint the light coming through: dark at the rounded edges, glowing in the middle.
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, transmission: 1, ior: 1.36,
      thickness: 30, envMapIntensity: 0.05, attenuationColor: new THREE.Color(0xd85a26), attenuationDistance: 0.042 }),
    // dark gunmetal, polished to a mirror
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x9a9ca1, metalness: 1, roughness: 0.2, envMapIntensity: 1.5 }),
    gunmetalDark: new THREE.MeshStandardMaterial({ color: 0x7a7c81, metalness: 1, roughness: 0.22, envMapIntensity: 1.5 }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });
  // The cap is a mirror ball: the scene's direct lights would sit on it as hard round dots, so it
  // takes only the soft studio reflections. Its direct-light term is compiled out.
  [m.gunmetal, m.gunmetalDark].forEach((mat) => {
    mat.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',
        '#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct(a, b, c, d, e, f, g)');
    };
    mat.customProgramCacheKey = () => 'no-direct';
  });

  const add = (parent: THREE.Object3D, geom: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, name?: string) => {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  const cyl = (r: number, len: number, seg = 40, rTop = r) => new THREE.CylinderGeometry(rTop, r, len, seg);

  /* =================================================================
     GLASS
  ================================================================= */
  const glass = new THREE.Group(); glass.name = 'Glass'; bottle.add(glass);
  {
    // the shoulders sweep on up into the neck under the collar, all one surface
    const body = roundedBlock(W, D, 9, 0, H, BODY_BOTTOM, BODY_TOP, 3, { r: 13, y: H + NECK });
    const merged = body.toNonIndexed();
    if (merged.getAttribute('uv')) merged.deleteAttribute('uv');
    // Thick glass is never plain white. Tinting the light that comes through stands in for what it
    // would show: grey where the side faces turn away, amber in the walls beside the juice, and the
    // juice's glow running down into the top of the base.
    {
      const p = merged.getAttribute('position'), col: number[] = [], c = new THREE.Color();
      const grey = new THREE.Color(0xb4b6ba), amber = new THREE.Color(0xf0a86a), glow = new THREE.Color(0xf2e4d8), lens = new THREE.Color(0x7c2610);
      const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
      for (let i = 0; i < p.count; i++) {
        const x = Math.abs(p.getX(i)), y = p.getY(i), z = Math.abs(p.getZ(i));
        c.set(0xffffff);
        // the walls follow the hollow's bow, so the amber band does too
        const cav = cavityAt(y), wallIn = cav ? cav.hw : 0;
        const beside = cav && wallIn > 12 ? ss(wallIn - 1, wallIn + 3, x) : 0;
        c.lerp(amber, beside * 0.12);
        // the shoulders over the juice bend its colour up into them too
        c.lerp(amber, ss(FILL - 16, FILL - 4, y) * (1 - ss(H - 2, H, y)) * 0.15);
        c.lerp(glow, ss(3, BASE, y) * (1 - ss(BASE, BASE + 3, y)) * (1 - beside) * 0.5);
        // the thick glass over the juice acts as a lens: seen from above it is full of juice colour
        if (y > FILL - 12) c.lerp(lens, ss(FILL - 12, FILL - 2, y) * (1 - Math.max(ss(W / 2 - 9, W / 2 - 3, x), ss(D / 2 - 7, D / 2 - 2, z))));
        // grey where the glass turns a corner, whichever face is toward the eye
        c.lerp(grey, Math.min(ss(W / 2 - 9, W / 2, x), ss(D / 2 - 9, D / 2, z)) * 0.8);
        col.push(c.r, c.g, c.b);
      }
      merged.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    }
    add(glass, mergeVertices(merged), m.glass, 0, 0, 0, 'Bottle glass').renderOrder = 1;
    add(bottle, mergeVertices(merged.clone()), m.skin, 0, 0, 0, 'Glass reflections').renderOrder = 6;
    add(bottle, mergeVertices(merged.clone()), edgeShade(0x2b2118, 0.75, 5), 0, 0, 0, 'Glass edges').renderOrder = 5;
    // Inside the outer edge the thick glass shades softly toward the silhouette, one gradient
    // rather than a line, drawn on a slightly smaller copy of the body
    add(bottle, body.clone().translate(0, -H / 2, 0).scale((W - 3) / W, (H - 3) / H, (D - 3) / D).translate(0, H / 2, 0),
      edgeShade(0xa9a7a5, 0.35, 2.5, false, true), 0, 0, 0, 'Wall shade').renderOrder = 5;
  }

  /* =================================================================
     LIQUID  (fills the hollow, right up into the shoulders)
  ================================================================= */
  {
    const { y0 } = CAVITY, CW = CAVITY.high.hw * 2, CD = CAVITY.high.hd * 2;
    const juice = cavityGeometry(0.25, { r: 11.5, y: H + NECK - 0.4 });
    const p = juice.getAttribute('position');
    const edge = new THREE.Color(0x7a2410), core = new THREE.Color(0xf8b47e), c = new THREE.Color(), col: number[] = [];
    const mid = (y0 + FILL) / 2, half = (FILL - y0) / 2;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / (CW / 2), z = p.getZ(i) / (CD / 2), y = (p.getY(i) - mid + 4) / half;
      // deep at the rounded corners, where the eye looks through the most juice, from any side
      const across = Math.min(Math.abs(x), Math.abs(z));
      // brightest a little below the middle, where the light through the base comes up
      const glow = Math.exp(-(Math.pow(across, 4) * 2.2 + Math.pow(Math.abs(y), 3) * 1.6));
      c.copy(edge).lerp(core, glow); col.push(c.r, c.g, c.b);
    }
    juice.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(bottle, juice, m.liquid, 0, 0, 0, 'Liquid').renderOrder = 2;
    // the hollow's outline; it has no reflective wall of its own, which caught the lights as stripes
    const hollow = cavityGeometry(0);
    // the inner wall shows as a darker line inside the glass, framing the juice
    add(bottle, hollow.clone(), edgeShade(0x3a1504, 0.6, 5, false, true), 0, 0, 0, 'Cavity edges').renderOrder = 4;
    // Where the juice meets the glass, light that grazes the boundary reflects back out, so the
    // juice is framed by a thin bright line before the clear wall starts.
    add(bottle, hollow.clone(), edgeShade(0xfff4ea, 0.6, 7, false, true), 0, 0, 0, 'Cavity rim').renderOrder = 5;
    // The thick wall beside the juice repeats its outline in a few parallel lines, as the inner
    // surface is reflected and bent through the glass: an orange line just inside the juice, then
    // past the bright rim a dark line and a soft pale band, each following the juice round the
    // shoulders and the foot. Each is drawn as the silhouette of a copy of the hollow, grown a little.
    add(bottle, juice.clone(), edgeShade(0xffb488, 0.7, 5, true, true), 0, 0, 0, 'Juice rim').renderOrder = 3;
    add(bottle, cavityGeometry(-1.1), edgeShade(0x34302e, 0.9, 7, false, true), 0, 0, 0, 'Wall line').renderOrder = 5;
    add(bottle, cavityGeometry(-2.6), edgeShade(0x9a9896, 0.5, 4, false, true), 0, 0, 0, 'Wall band').renderOrder = 6;
  }

  /* =================================================================
     PRINT  (on the face of the glass, placed and sized from a straight-on photo)
  ================================================================= */
  {
    const INK = '#f3ece0';
    const TOP = 64, BOTTOM = 5;           // the stretch of the face the print plane covers
    const Y = (y: number) => TOP - y;     // bottle height -> canvas
    const PW = 60;
    const MARK = { w: 5.6, h: 3.4 };      // the gap the maker's mark sits in, mm
    const face = canvasTexture(PW, TOP - BOTTOM, 48, (g) => {
      g.fillStyle = INK;
      printLine(g, 'STRONGER WITH', SANS, '500', 3.0, 36, PW / 2, Y(55.3));
      const you = printLine(g, 'YOU', SANS, '400', 12.2, 36, PW / 2, Y(41.1));
      // a second ring behind the O, nudged down and to the right
      {
        g.letterSpacing = '0px';
        const wY = g.measureText('Y').width, wO = g.measureText('O').width;
        const cx = you.left + wY + you.spacing + wO / 2, cy = Y(41.1) - 12.2 / 2, r = 12.2 / 2 - 0.15;
        g.save(); g.globalCompositeOperation = 'destination-over'; g.strokeStyle = '#56474C'; g.lineWidth = 0.5;
        g.beginPath(); g.arc(cx + 1.5, cy + 1.1, r, 0, Math.PI * 2); g.stroke(); g.restore();
      }
      printLine(g, 'INTENSELY', SANS, '500', 2.6, 28.6, PW / 2, Y(33.8));
      // etched into the glass: a frosted grey, not ink
      g.fillStyle = '#8e8e90';
      // the two words sit either side of a gap the width of the maker's mark
      // both words at one size and spacing, set out from the gap
      g.font = `400 ${2.5 / 0.71}px ${SERIF}`; g.letterSpacing = '0.13px';
      g.textAlign = 'right'; g.fillText('EMPORIO', PW / 2 - MARK.w / 2 - 0.5, Y(9.5));
      g.textAlign = 'left'; g.fillText('ARMANI', PW / 2 + MARK.w / 2 + 0.5, Y(9.5));
    });
    // The ink glows a little with its own colour, so it reads white face-on rather than taking
    // only the dim room it would otherwise reflect
    // only the upper lines glow: the etched wordmark at the foot stays dark
    const glow = (() => {
      const src = face.image as HTMLCanvasElement, cv = document.createElement('canvas');
      cv.width = src.width; cv.height = src.height;
      const g = cv.getContext('2d')!, ppm = src.width / PW;
      g.drawImage(src, 0, 0);
      g.clearRect(0, (Y(9.5) - 5) * ppm, cv.width, 7 * ppm);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      return t;
    })();
    const ink = new THREE.MeshStandardMaterial({ map: face, transparent: true, depthWrite: false,
      roughness: 0.3, metalness: 0, emissive: 0xffffff, emissiveMap: glow, emissiveIntensity: 0.7,
      polygonOffset: true, polygonOffsetFactor: -2 });
    add(bottle, new THREE.PlaneGeometry(PW, TOP - BOTTOM), ink, 0, (TOP + BOTTOM) / 2, D / 2 + 0.4, 'Print').renderOrder = 4;
    // From behind, the print reads backwards through the glass, and through the juice for the
    // upper lines, so it is drawn again from the back, dimmed and tinted by what it passes through.
    const seen = new THREE.MeshBasicMaterial({ map: face, transparent: true, depthWrite: false, depthTest: false,
      side: THREE.BackSide, color: 0xe8b090, opacity: 0.7 });
    add(bottle, new THREE.PlaneGeometry(PW, TOP - BOTTOM), seen, 0, (TOP + BOTTOM) / 2, D / 2 + 0.4, 'Print from behind').renderOrder = 7;
    // The maker's mark, if given, on its own plane in the gap, scaled to fit and sat on the baseline
    if (mark) {
      new THREE.TextureLoader().load(mark, (src) => {
        // recoloured to the wordmark's etched grey, keeping only the image's shape
        const img = src.image as HTMLImageElement, cv = document.createElement('canvas');
        cv.width = img.width; cv.height = img.height;
        const g2 = cv.getContext('2d')!;
        g2.drawImage(img, 0, 0); g2.globalCompositeOperation = 'source-in';
        g2.fillStyle = '#8e8e90'; g2.fillRect(0, 0, cv.width, cv.height);
        src.dispose();
        const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
        const k = Math.min(MARK.w / img.width, MARK.h / img.height), w = img.width * k, h = img.height * k;
        const y = 9.5 + h / 2 - 0.05;
        const front = new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false,
          roughness: 0.35, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -2 });
        add(bottle, new THREE.PlaneGeometry(w, h), front, 0, y, D / 2 + 0.45, 'Mark').renderOrder = 4;
        const back = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false,
          side: THREE.BackSide, color: 0xe8b090, opacity: 0.7 });
        add(bottle, new THREE.PlaneGeometry(w, h), back, 0, y, D / 2 + 0.45, 'Mark from behind').renderOrder = 7;
        // the viewer only draws when something changes: tell it this did
        (bottle.userData.onChange as (() => void) | undefined)?.();
      });
    }
  }

  /* =================================================================
     CAP  (a gunmetal ball resting on a collar of crossing flat bands)
  ================================================================= */
  const cap = new THREE.Group(); cap.name = 'Cap'; cap.position.set(0, H + NECK - 1, 0); bottle.add(cap);
  {
    add(cap, cyl(12.8, 13.4, 48), m.gunmetalDark, 0, 6.7, 0, 'Collar core');
    // Six flat bands, taller than they are thick, each tipped its own way so they cross in an X
    // at the front and back, as if a strip of metal were wound round the neck
    // each band's section is a rounded slot: straight sides with fully rounded edges
    const t = 1.2, h = 2.2, r = 13.1, e = 0.56;
    const profile: THREE.Vector2[] = [];
    ([[r + t - e, h / 2 - e, 0], [r + e, h / 2 - e, 0.5], [r + e, -h / 2 + e, 1], [r + t - e, -h / 2 + e, 1.5]] as const)
      .forEach(([cx, cy, q]) => { for (let i = 0; i <= 8; i++) { const a = (q + i / 16) * Math.PI; profile.push(new THREE.Vector2(cx + e * Math.cos(a), cy + e * Math.sin(a))); } });
    profile.push(profile[0].clone());
    const bands: [number, number][] = [[0.14, 0.3], [-0.2, 0.3], [0.2, 1.9], [-0.18, 1.9], [0.16, 1.1], [-0.08, 2.6]];
    bands.forEach(([tilt, heading], i) => {
      const band = new THREE.LatheGeometry(profile, 120);
      band.rotateZ(tilt).rotateY(heading);
      add(cap, band, m.gunmetal, 0, 1.5 + i * 2.1, 0, 'Collar band');
    });
    add(cap, new THREE.SphereGeometry(BALL_R, 64, 40), m.gunmetal, 0, BALL_Y, 0, 'Cap ball');
  }

  // one mesh per material inside each part keeps the draw count low
  bottle.updateMatrixWorld(true);
  [...bottle.children].forEach((g) => {
    if (!(g instanceof THREE.Group)) return;
    const inv = g.matrixWorld.clone().invert(), buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    g.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      Object.keys(geo.attributes).forEach((k) => { if (k !== 'position' && k !== 'normal' && k !== 'color') geo.deleteAttribute(k); });
      geo.clearGroups();
      const bucket = buckets.get(o.material as THREE.Material) ?? [];
      bucket.push(geo);
      buckets.set(o.material as THREE.Material, bucket);
    });
    const order = g.children.map((c) => c.renderOrder);
    [...g.children].forEach((c) => g.remove(c));
    buckets.forEach((geos, mat) => {
      const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(geos)), mat);
      mesh.name = `${g.name} (${mat.name})`; mesh.renderOrder = Math.max(0, ...order);
      g.add(mesh);
    });
  });

  bottle.userData.parts = [
    { name: 'Glass', at: [30, 70, 23] },
    { name: 'Cap', at: [0, H + NECK - 1 + BALL_Y + BALL_R, 0] },
  ];
  bottle.add(caustic(150, 110, [255, 120, 40], [255, 196, 120]));
  return bottle;
}

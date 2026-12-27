import * as THREE from "three";
import { loadMark } from "./marks";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { canvasTexture, caustic, edgeShade, loft, printLine, roundedBlock, type Section } from "./swyBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Wood Sage & Sea Salt cologne. Everything below is in millimetres.
   X = width of the bottle, Y = up (the base sits on y = 0), Z = depth (the label is on +Z)

   Sizes come from a straight-on product shot, scaled from the body's 55 mm width:
   - body 55 x 55 x 113, a square block with crisp 3 mm vertical edges
   - a 16 mm solid base. The hollow above it tapers: its walls are 3 mm thick at the top and
     5 mm at the bottom, where its corners curve round with 10 mm radii. Full to 7 mm under the top
   - label 38 x 58, its top 22 mm under the top of the glass
   - cap 30 mm tall: a 25 mm wide stem under a 36 mm wide doughnut, flat on top, polished champagne gold
------------------------------------------------------------------- */

export const JM = { w: 55, d: 55, h: 113, top: 143.2 };
const W = JM.w, D = JM.d, H = JM.h;
const BASE = 16, FILL = H - 8.5;
// the hollow's inside width at its foot and at its top
const IN = { low: W - 10, high: W - 6 };
const LABEL = { w: 38, h: 58, top: H - 22 };
const SANS = '"Gill Sans", "Gill Sans MT", "Avenir Next", Futura, Helvetica, Arial, sans-serif';

// What the cap mirrors, as a panorama: a bright white room with soft grey shading
export const capRoom = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 512);
  // bright everywhere, greying gently toward the floor, so no angle mirrors a dark line
  sky.addColorStop(0, '#ffffff'); sky.addColorStop(0.45, '#f4f4f2'); sky.addColorStop(1, '#c8c8c6');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  // two broad, faint grey shades round the room, so the faces still read as curved metal
  const strip = (u: number, w: number, a: number) => {
    const s = g.createLinearGradient((u - w) * 1024, 0, (u + w) * 1024, 0);
    s.addColorStop(0, 'rgba(8,8,8,0)'); s.addColorStop(0.25, `rgba(8,8,8,${a})`);
    s.addColorStop(0.75, `rgba(8,8,8,${a})`); s.addColorStop(1, 'rgba(8,8,8,0)');
    g.fillStyle = s; g.fillRect((u - w) * 1024, 0, 2 * w * 1024, 512);
  };
  strip(0.72, 0.1, 0.22); strip(0.38, 0.12, 0.14);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export function buildJoMalone({ mark }: { mark?: string } = {}) {
  const bottle = new THREE.Group();
  bottle.name = 'Wood Sage & Sea Salt';
  const onChange = () => (bottle.userData.onChange as (() => void) | undefined)?.();

  /* ---------- materials ---------- */
  const m = {
    // Clear flint glass, the same recipe as the other bottle: it writes no depth so the liquid draws
    // over it, and its reflections come back on top from the skin
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0, transmission: 1, ior: 1.52, thickness: 12,
      dispersion: 2.5, envMapIntensity: 1.4, depthWrite: false, attenuationColor: new THREE.Color(0xe4e8e4), attenuationDistance: 0.08 }),
    skin: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.04, envMapIntensity: 1.1,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    // the cologne is water-clear with the faintest straw tint
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0, transmission: 1, ior: 1.36,
      thickness: 20, envMapIntensity: 0.2, attenuationColor: new THREE.Color(0xf4f4ef), attenuationDistance: 0.2 }),
    cavity: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.02, envMapIntensity: 0.25,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),

    // polished champagne gold, a near mirror. It reflects its own bright room (capRoom below), not the dark studio
    metal: new THREE.MeshStandardMaterial({ color: 0xf6ecd6, metalness: 1, roughness: 0.03, envMapIntensity: 1.15 }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });
  // a mirror cap takes only the soft studio reflections, not the lights' hard round dots
  m.metal.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',
      '#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct(a, b, c, d, e, f, g)');
  };
  m.metal.customProgramCacheKey = () => 'no-direct';
  m.metal.envMap = capRoom();

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, y = 0, name?: string, order = 0) => {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.y = y;
    if (name) mesh.name = name;
    mesh.renderOrder = order;
    bottle.add(mesh);
    return mesh;
  };
  const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const clean = (g: THREE.BufferGeometry) => {
    const n = g.index ? g.toNonIndexed() : g;
    if (n.getAttribute('uv')) n.deleteAttribute('uv');
    return mergeVertices(n);
  };

  /* ---------- glass ---------- */
  // inside width of the hollow at a height: the walls thin toward the top
  const inAt = (y: number) => IN.low + (IN.high - IN.low) * Math.min(1, Math.max(0, (y - BASE) / (H - BASE)));
  // the hollow, or a shell grown/shrunk from it by inset: round foot, tapered sides, rounded top
  const hollow = (inset: number, y1: number, rt: number) => {
    const y0 = BASE + inset, rb = 10 - inset, s: Section[] = [];
    const at = (k: number, y: number) => { const w = inAt(y) - 2 * inset - 2 * k; s.push({ w, d: w, r: Math.max(4 - inset - k, 1.2), y }); };
    for (let i = 0; i <= 18; i++) { const a = (i / 18) * Math.PI / 2; at(rb * (1 - Math.sin(a)), y0 + rb * (1 - Math.cos(a))); }
    for (let y = y0 + rb + 3; y < y1 - rt; y += 3) at(0, y);
    for (let i = 0; i <= 12; i++) { const a = (i / 12) * Math.PI / 2; at(rt * (1 - Math.cos(a)), y1 - rt + rt * Math.sin(a)); }
    return clean(loft(s, 3));
  };
  {
    const body = clean(roundedBlock(W, D, 3, 0, H, 2.5, 2, 3));
    // grey where the faces turn away and in the thick base, which is what clear glass on a white page shows
    const p = body.getAttribute('position'), col: number[] = [], c = new THREE.Color();
    const grey = new THREE.Color(0xb9bdbf), base = new THREE.Color(0xd5dcd9);
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), y = p.getY(i), z = Math.abs(p.getZ(i));
      c.set(0xffffff);
      c.lerp(grey, Math.min(ss(W / 2 - 6, W / 2, x), ss(D / 2 - 6, D / 2, z)) * 0.6);
      c.lerp(base, (1 - ss(BASE - 3, BASE + 2, y)) * 0.5);
      col.push(c.r, c.g, c.b);
    }
    body.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(body, m.glass, 0, 'Bottle glass', 1);
    add(body.clone(), m.skin, 0, 'Glass reflections', 6);
    add(body.clone(), edgeShade(0x2e3336, 0.75, 5), 0, 'Glass edges', 5);
    // soft grey band just inside the outer edge, from the light bent round the thick walls
    add(clean(roundedBlock(W - 3, D - 3, 2, 1.5, H - 1.5, 2, 1.5, 3)), edgeShade(0xa7abad, 0.35, 2.5, false, true), 0, 'Wall shade', 5);

    // the hollow's inner wall: faint reflections and a darker outline where it turns away
    const cav = hollow(0, H - 4, 3);
    add(cav, m.cavity, 0, 'Cavity wall', 5);
    add(cav.clone(), edgeShade(0x2f3437, 0.75, 4), 0, 'Cavity edges', 4);
    add(cav.clone(), edgeShade(0xffffff, 0.5, 7, false, true), 0, 'Cavity rim', 5);
    add(hollow(-1.1, H - 3, 3.5), edgeShade(0x363b3e, 0.7, 7, false, true), 0, 'Wall line', 5);
  }

  /* ---------- liquid ---------- */
  {
    const juice = hollow(0.25, FILL, 1.2);
    const p = juice.getAttribute('position'), col: number[] = [], c = new THREE.Color();
    const edge = new THREE.Color(0xc9ccc4);
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i)), z = Math.abs(p.getZ(i));
      const e = inAt(p.getY(i)) / 2;
      c.set(0xffffff).lerp(edge, Math.min(ss(e - 8, e, x), ss(e - 8, e, z)) * 0.7);
      col.push(c.r, c.g, c.b);
    }
    juice.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    add(juice, m.liquid, 0, 'Liquid', 2);
    add(juice.clone(), edgeShade(0xffffff, 0.55, 5, true, true), 0, 'Liquid rim', 3);
    // the surface seen from the side: a thin bright line with a grey one under it
    const line = (y: number, colour: number, opacity: number, name: string) => {
      const ring = new THREE.Mesh(clean(roundedBlock(inAt(y) - 0.8, inAt(y) - 0.8, 3.6, y - 0.35, y + 0.35, 0.1, 0.1)),
        new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false }));
      ring.name = name; ring.renderOrder = 4; bottle.add(ring);
    };
    line(FILL - 0.2, 0xffffff, 0.55, 'Liquid surface');
    line(FILL - 1.1, 0x8a8f8c, 0.35, 'Liquid surface shade');
  }

  /* ---------- label ---------- */
  {
    const { w: LW, h: LH } = LABEL;
    const paper = (g: CanvasRenderingContext2D) => {
      g.fillStyle = '#efe8d6'; g.fillRect(0, 0, LW, LH);
      // linen: faint crossing threads
      for (let i = 0; i < 900; i++) {
        const vertical = i % 2 === 0, t = ((i * 7919) % 1000) / 1000 * (vertical ? LW : LH);
        g.fillStyle = (i * 31) % 3 ? 'rgba(120,100,70,0.05)' : 'rgba(255,255,255,0.12)';
        if (vertical) g.fillRect(t, 0, 0.06, LH); else g.fillRect(0, t, LW, 0.06);
      }
      g.strokeStyle = '#1d1b19'; g.lineWidth = 0.28; g.strokeRect(1.8, 1.8, LW - 3.6, LH - 3.6);
    };
    const SQ = { s: 10.2, top: 22.4 };
    const draw = (g: CanvasRenderingContext2D, img?: HTMLImageElement) => {
      paper(g);
      g.fillStyle = '#1b1a18';
      printLine(g, 'JO MALONE', SANS, '400', 2.6, 26.8, LW / 2, 13.1);
      printLine(g, 'LONDON', SANS, '400', 1.1, 11.2, LW / 2, 16.1);
      g.fillRect(LW / 2 - SQ.s / 2, SQ.top, SQ.s, SQ.s);
      if (img) {
        const k = Math.min((SQ.s * 0.8) / img.width, (SQ.s * 0.8) / img.height), iw = img.width * k, ih = img.height * k;
        g.drawImage(img, LW / 2 - iw / 2, SQ.top + SQ.s / 2 - ih / 2, iw, ih);
      }
      g.fillStyle = '#1b1a18';
      printLine(g, 'WOOD SAGE', SANS, '400', 2, 22.6, LW / 2, 41.8);
      printLine(g, '& SEA SALT', SANS, '400', 2, 20.8, LW / 2, 45.3);
      printLine(g, 'COLOGNE', SANS, '400', 1.2, 11.6, LW / 2, 48.5);
    };
    let ctx: CanvasRenderingContext2D | undefined;
    const tex = canvasTexture(LW, LH, 64, (g) => { ctx = g; draw(g); });
    const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.85, metalness: 0,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.35, transparent: true }); // transparent keeps it out of the glass's refraction
    const y = LABEL.top - LH / 2;
    const front = add(new THREE.PlaneGeometry(LW, LH), face, y, 'Label', 7); // a sticker on the outside: drawn after the glass's reflections, so none land on it
    front.position.z = D / 2 + 0.3;
    // its back, seen through the glass and the cologne from behind
    const back = add(new THREE.PlaneGeometry(LW, LH), new THREE.MeshStandardMaterial({ color: 0xd8d0be, roughness: 0.9, transparent: true }), y, 'Label back', 0);
    back.rotation.y = Math.PI; back.position.z = D / 2 + 0.28;

    if (mark) {
      loadMark(mark).then((img) => {
        if (!ctx) return;
        ctx.clearRect(0, 0, LW, LH); draw(ctx, img); tex.needsUpdate = true; onChange();
      }).catch(() => {});
    }
  }

  /* ---------- cap ---------- */
  {
    const STEM = { r: 12.6, h: 13 }, RING = { R: 9.6, r: 8.6 };
    add(new THREE.CylinderGeometry(STEM.r, STEM.r, STEM.h, 80), m.metal, H + STEM.h / 2, 'Cap stem');
    // the top is a doughnut with its hole filled in flat: round all the way round the outside
    const pts: THREE.Vector2[] = [new THREE.Vector2(0.001, 0)];
    for (let i = 0; i <= 48; i++) {
      const a = -Math.PI / 2 + (i / 48) * Math.PI;
      pts.push(new THREE.Vector2(RING.R + RING.r * Math.cos(a), RING.r + RING.r * Math.sin(a)));
    }
    pts.push(new THREE.Vector2(0.001, 2 * RING.r));
    add(new THREE.LatheGeometry(pts, 120), m.metal, H + STEM.h, 'Cap top');
  }

  bottle.userData.parts = [
    { name: 'Glass', at: [W / 2, 60, D / 2] },
    { name: 'Cap', at: [0, JM.top, 0] },
  ];
  bottle.add(caustic(120, 100, [200, 225, 255], [255, 255, 250], 16));
  return bottle;
}

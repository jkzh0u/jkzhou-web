import * as THREE from "three";
import { loadMark } from "./marks";
import { canvasTexture, printLine } from "./swyBottle";
import { turned } from "./nsBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Lattafa Asad Bourbon. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the print is on +Z)

   Proportions come from a straight-on product shot and the owner's photos, taking the height as 150 mm:
   - seen from above it is a rounded triangle, with a flat face to the front and a corner at the back
   - an opaque satin brown body, 61 mm wide at the shoulder and drawing in toward the foot
   - a dark bronze shoulder plate, neck and cap rim, all polished, and a brown cap as wide as the body
   - two polished bronze bands that wrap the whole way round, spreading apart at the front corners and
     meeting under a round lion medallion set right of centre
------------------------------------------------------------------- */

export const AB = { w: 62, d: 58, top: 150 };
const PLATE = { y0: 110.5, y1: 117.5 }, CAP = { y0: 121, rim: 146.9 };
const SERIF = '"Libre Caslon Text", "Big Caslon", Baskerville, Georgia, "Times New Roman", serif';

/* ---------- the footprint: a rounded triangle, 1 across ---------- */
type P = { x: number; z: number; nx: number; nz: number };
const OUTLINE: P[] = (() => {
  // three tight corners joined by three barely bowed sides, walked round by the direction each point faces
  const BOW = THREE.MathUtils.degToRad(16), TURN = (Math.PI * 2) / 3 - BOW, side = 2.07, corner = 0.21;
  const p: P[] = [];
  let x = 0, z = 0, a = -BOW / 2;
  for (let k = 0; k < 3; k++) for (const [span, r, n] of [[BOW, side, 24], [TURN, corner, 28]] as const) {
    for (let i = 0; i < n; i++) {
      p.push({ x, z, nx: Math.sin(a), nz: Math.cos(a) });
      const b = a + span / n;
      x += r * (Math.sin(b) - Math.sin(a)); z += r * (Math.cos(b) - Math.cos(a)); a = b;
    }
  }
  // centre it on its three-fold axis and scale it to 1 wide
  const third = p.length / 3, cx = (p[0].x + p[third].x + p[2 * third].x) / 3, cz = (p[0].z + p[third].z + p[2 * third].z) / 3;
  const xs = p.map((q) => q.x), w = Math.max(...xs) - Math.min(...xs);
  return p.map((q) => ({ ...q, x: (q.x - cx) / w, z: (q.z - cz) / w }));
})();
const N = OUTLINE.length;

// The body's full width at each height: nearly straight to the bands, then drawing in to the foot
const BODY: [number, number][] = [[0, 50.6], [0.5, 51.8], [1.6, 52.8], [10, 54.4], [20, 56], [30, 57.4], [40, 58.6], [52, 59.6], [70, 60.4], [90, 60.9], [PLATE.y0, 61.2]];
const bodyWidth = (y: number) => {
  for (let i = 1; i < BODY.length; i++) if (y <= BODY[i][0]) {
    const [ya, wa] = BODY[i - 1], [yb, wb] = BODY[i]; return wa + ((wb - wa) * (y - ya)) / (yb - ya);
  }
  return BODY[BODY.length - 1][1];
};

// A wall through rings of that footprint. `inset` draws a ring in evenly all round; joins sharper than
// about 30 degrees stay crisp, the rest shade smoothly
type Ring = { w: number; y: number; inset?: number };
const wall = (rings: Ring[]) => {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const reach = (r: Ring) => r.w / 2 - (r.inset ?? 0);
  const slopes = rings.slice(1).map((r, i) => new THREE.Vector2(r.y - rings[i].y, reach(rings[i]) - reach(r)).normalize());
  slopes.forEach((s, i) => {
    const base = pos.length / 3;
    for (const [r, near] of [[rings[i], slopes[i - 1]], [rings[i + 1], slopes[i + 1]]] as const) {
      const n = near && near.dot(s) > 0.86 ? s.clone().add(near).normalize() : s;
      for (let j = 0; j <= N; j++) {
        const o = OUTLINE[j % N], d = r.inset ?? 0;
        pos.push(o.x * r.w - o.nx * d, r.y, o.z * r.w - o.nz * d);
        nor.push(o.nx * n.x, n.y, o.nz * n.x);
      }
    }
    for (let j = 0; j < N; j++) { const a = base + j, b = a + N + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
};
// a flat lid in the same footprint, facing up or down
const lid = (w: number, y: number, inset = 0, up = true) => {
  const pos = [0, y, 0], nor = [0, up ? 1 : -1, 0], idx: number[] = [];
  OUTLINE.forEach((o, j) => {
    pos.push(o.x * w - o.nx * inset, y, o.z * w - o.nz * inset); nor.push(0, up ? 1 : -1, 0);
    const a = j + 1, b = ((j + 1) % N) + 1; idx.push(0, ...(up ? [a, b] : [b, a]));
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
};

// where the front face is at (x, y): its depth and the way it faces
const front = (x: number, y: number) => {
  const w = bodyWidth(y), u = x / w, face = OUTLINE.filter((o) => o.nz > 0.5).sort((a, b) => a.x - b.x);
  const i = Math.min(face.length - 1, Math.max(1, face.findIndex((o) => o.x >= u))), a = face[i - 1], b = face[i];
  const t = (u - a.x) / (b.x - a.x);
  return { z: (a.z + (b.z - a.z) * t) * w, turn: Math.atan2(a.nx + (b.nx - a.nx) * t, a.nz + (b.nz - a.nz) * t) };
};

/* ---------- the bands ---------- */
// Each band's centre height, half height and thickness at angles round the bottle (degrees from the
// front, positive to the right), eased between. They cross under the medallion at 21 degrees
type Key = [angle: number, y: number, half: number, thick: number];
const UPPER: Key[] = [[-180, 71, 5, 3.6], [-122, 75, 5.2, 3], [-64, 78.6, 6.8, 4.4], [21, 64.2, 4.2, 2.6], [64, 77.8, 7.8, 4.6], [122, 74, 5.2, 3]];
const LOWER: Key[] = [[-180, 58, 5, 3.6], [-122, 53, 5.2, 3], [-64, 50, 6.4, 4.4], [21, 59.4, 4.2, 2.6], [64, 51, 7.8, 4.6], [122, 54.5, 5.2, 3]];
const band = (keys: Key[]) => {
  const at = (deg: number) => {
    let i = keys.length - 1; while (i > 0 && keys[i][0] > deg) i--;
    const a = keys[i], b = keys[(i + 1) % keys.length], end = i === keys.length - 1 ? 180 : b[0];
    const t = (deg - a[0]) / (end - a[0]), e = t * t * (3 - 2 * t) * 0.7 + t * 0.3;
    return [1, 2, 3].map((k) => a[k] + (b[k] - a[k]) * e);
  };
  const M = 28, pos: number[] = [], idx: number[] = [];
  OUTLINE.forEach((o, j) => {
    const ang = Math.atan2(o.x, o.z), [yc, half, thick] = at(THREE.MathUtils.radToDeg(ang));
    // a ridge runs along the band, wandering a little above and below its middle, with a face either side
    const ridge = -0.2 + 0.25 * Math.sin(2 * ang);
    for (let i = 0; i <= M; i++) {
      const s = -Math.cos((i / M) * Math.PI), y = yc + half * s, w = bodyWidth(y);
      const d = Math.abs(s - ridge) / (s > ridge ? 1 - ridge : 1 + ridge);
      const soft = (Math.sqrt(d * d + 0.012) - 0.11) / (Math.sqrt(1.012) - 0.11); // rounds the ridge off
      const off = thick * Math.pow(Math.max(0, 1 - soft), 0.6) - 0.15;
      pos.push(o.x * w + o.nx * off, y, o.z * w + o.nz * off);
    }
    const a = j * (M + 1), b = ((j + 1) % N) * (M + 1);
    for (let i = 0; i < M; i++) idx.push(a + i, b + i, a + i + 1, b + i, b + i + 1, a + i + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
};

// What the bronze mirrors, as a panorama: a dim warm room with soft tall windows, which gives polished
// dark metal its deep shadows and bright bars
const bronzeRoom = () => {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, 512);
  sky.addColorStop(0, '#f4ece6'); sky.addColorStop(0.3, '#a89a90'); sky.addColorStop(0.55, '#5c4f48'); sky.addColorStop(1, '#a08c7e');
  g.fillStyle = sky; g.fillRect(0, 0, 1024, 512);
  const bar = (u: number, w: number, rgb: string, a: number) => {
    const s = g.createLinearGradient((u - w) * 1024, 0, (u + w) * 1024, 0);
    s.addColorStop(0, `rgba(${rgb},0)`); s.addColorStop(0.35, `rgba(${rgb},${a})`); s.addColorStop(0.65, `rgba(${rgb},${a})`); s.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = s; g.fillRect((u - w) * 1024, 0, 2 * w * 1024, 512);
  };
  for (const [u, w] of [[0.1, 0.05], [0.36, 0.04], [0.6, 0.06], [0.85, 0.045]]) bar(u, w, '255,248,240', 0.95);
  for (const [u, w] of [[0.22, 0.05], [0.48, 0.04], [0.73, 0.05]]) bar(u, w, '24,16,12', 0.75);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

export function buildAsadBourbon() {
  const bottle = new THREE.Group();
  bottle.name = 'Asad Bourbon';

  const m = {
    paint: new THREE.MeshPhysicalMaterial({ color: 0x885442, roughness: 0.55, envMapIntensity: 0.9 }),
    // the cap's top is the same brown under a gloss lacquer
    lacquer: new THREE.MeshPhysicalMaterial({ color: 0x6e3428, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 0.6 }),
    bronze: new THREE.MeshPhysicalMaterial({ color: 0xb59c8e, metalness: 1, roughness: 0.08, envMap: bronzeRoom(), envMapIntensity: 1.1 }),
    gold: new THREE.MeshPhysicalMaterial({ color: 0xeac46c, metalness: 0.35, roughness: 0.35, emissive: 0x7a5a20, transparent: true, depthWrite: false }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });
  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0, to: THREE.Object3D = bottle) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; mesh.renderOrder = order; to.add(mesh); return mesh;
  };

  /* ---------- body, shoulder and neck ---------- */
  add(wall(BODY.map(([y, w]) => ({ w, y }))), m.paint, 'Body');
  add(lid(BODY[0][1], 0, 0, false), m.paint, 'Base');
  add(wall([{ w: 61.8, y: PLATE.y0 - 0.1, inset: 0.6 }, { w: 61.8, y: PLATE.y0 + 0.3 }, { w: 61.8, y: PLATE.y1 - 0.7 },
    { w: 61.8, y: PLATE.y1 - 0.2, inset: 0.2 }, { w: 61.8, y: PLATE.y1, inset: 0.8 }]), m.bronze, 'Shoulder plate');
  add(lid(61.8, PLATE.y1, 0.8), m.bronze, 'Shoulder top');
  add(wall([{ w: 47.5, y: PLATE.y1 }, { w: 47.5, y: CAP.y0 }]), m.bronze, 'Neck');

  /* ---------- cap ---------- */
  add(lid(AB.w, CAP.y0, 0.4, false), m.paint, 'Cap underside');
  add(wall([{ w: AB.w, y: CAP.y0, inset: 0.4 }, { w: AB.w, y: CAP.y0 + 0.4 }, { w: AB.w, y: CAP.rim }]), m.paint, 'Cap');
  add(wall([{ w: AB.w, y: CAP.rim - 0.15, inset: 0.3 }, { w: AB.w, y: CAP.rim, inset: -0.15 }, { w: AB.w, y: AB.top - 0.6, inset: -0.15 }, { w: AB.w, y: AB.top - 0.15, inset: 0.1 },
    { w: AB.w, y: AB.top, inset: 0.6 }, { w: AB.w, y: AB.top, inset: 1.5 }, { w: AB.w, y: AB.top - 0.7, inset: 1.7 }]), m.bronze, 'Cap rim');
  add(lid(AB.w, AB.top - 0.65, 1.65), m.lacquer, 'Cap top');

  /* ---------- bands ---------- */
  add(band(UPPER), m.bronze, 'Upper band');
  add(band(LOWER), m.bronze, 'Lower band');

  /* ---------- medallion ---------- */
  const redraw: ((img: Record<string, HTMLImageElement>) => void)[] = [];
  {
    const x = 8.8, y = 61.8, at = front(x, y), disc = new THREE.Group(), R = 10.1;
    disc.name = 'Medallion'; disc.position.set(x, y, at.z); disc.rotation.y = at.turn; bottle.add(disc);
    const rim = add(turned([[11.6, 0], [11.8, 3.6], [11.6, 4.6], [11.1, 5.1], [10.6, 5.1], [10.2, 4.7], [R, 4.2]]), m.bronze, 'Medallion rim', 0, disc);
    rim.rotation.x = Math.PI / 2;
    // the lion and key pattern: raised metal over brown, from the owner's photo of it
    const S = 2 * R;
    let paint: CanvasRenderingContext2D | undefined, relief: CanvasRenderingContext2D | undefined;
    const map = canvasTexture(S, S, 40, (g) => { paint = g; g.fillStyle = '#5e3428'; g.fillRect(0, 0, S, S); });
    const bump = canvasTexture(S, S, 40, (g) => { relief = g; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); });
    bump.colorSpace = THREE.NoColorSpace;
    const face = add(new THREE.CircleGeometry(R, 64), new THREE.MeshPhysicalMaterial({ map, bumpMap: bump, bumpScale: 3,
      metalness: 0.25, roughness: 0.4, envMap: m.bronze.envMap, envMapIntensity: 0.9 }), 'Medallion face', 0, disc);
    face.position.z = 5.12;
    redraw.push(({ medallion }) => {
      if (!paint || !relief) return;
      // the image's grey is how much raised metal shows: turn it into an alpha and lay it over the brown
      const c = document.createElement('canvas'); c.width = medallion.width; c.height = medallion.height;
      const g = c.getContext('2d')!; g.drawImage(medallion, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
      for (let i = 0; i < d.length; i += 4) { d[i + 3] = d[i]; d[i] = 246; d[i + 1] = 206; d[i + 2] = 176; }
      g.putImageData(px, 0, 0);
      const e = 0.7;
      paint.drawImage(c, e, e, S - 2 * e, S - 2 * e); relief.drawImage(medallion, e, e, S - 2 * e, S - 2 * e);
      map.needsUpdate = bump.needsUpdate = true;
    });
  }

  /* ---------- gold print ---------- */
  // a sheet of print laid over the front face, following its bow and taper
  const sheet = (w: number, h: number, yMid: number, name: string, draw: (g: CanvasRenderingContext2D, img?: Record<string, HTMLImageElement>) => void) => {
    let ctx: CanvasRenderingContext2D | undefined;
    const map = canvasTexture(w, h, 48, (g) => { ctx = g; g.fillStyle = '#fff'; draw(g); });
    const g = new THREE.PlaneGeometry(w, h, 20, 12), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) + yMid; p.setXYZ(i, p.getX(i), y, front(p.getX(i), y).z + 0.12); }
    g.computeVertexNormals();
    const mat = m.gold.clone(); mat.map = map; add(g, mat, name, 2);
    redraw.push((img) => { if (ctx) { ctx.clearRect(0, 0, w, h); draw(ctx, img); map.needsUpdate = true; } });
  };
  sheet(28, 24, 95.5, 'Arabic name', (g, img) => { if (img) g.drawImage(img.asad, 1.3, 0.9, 25.4, 22.4); });
  sheet(28, 24, 34, 'Name', (g, img) => {
    printLine(g, 'ASAD', SERIF, '600', 4.4, 16, 14, 7);
    printLine(g, 'BOURBON', SERIF, '700', 2.7, 20.6, 14, 15);
    // its hairline strokes are laid down a few times, a touch apart, to the weight they have on the bottle
    if (img) for (const [dx, dy] of [[0, 0], [0.09, 0], [0, 0.09], [0.09, 0.09]]) g.drawImage(img.lattafa, 6.3 + dx, 18.6 + dy, 15.4, 3.24);
  });
  {
    // the maker's emblem in gold on the cap's top, its foot toward the front. It is heaviest low and to the
    // right, so what sits on the middle of the triangular lid is its centre of weight, not its bounding box
    const w = 18.5, h = 23.73, weight = { x: 0.534, y: 0.597 };
    let ctx: CanvasRenderingContext2D | undefined;
    const map = canvasTexture(w, h, 64, (g) => { ctx = g; g.imageSmoothingQuality = 'high'; });
    const mat = m.gold.clone(); mat.map = map;
    const top = add(new THREE.PlaneGeometry(w, h), mat, 'Emblem', 2);
    top.rotation.x = -Math.PI / 2; top.position.set((0.5 - weight.x) * w, AB.top - 0.55, (0.5 - weight.y) * h);
    redraw.push(({ emblem }) => { ctx?.drawImage(emblem, 0, 0, w, h); map.needsUpdate = true; });
  }

  Promise.all(['asad', 'lattafa', 'emblem', 'medallion'].map((n) => loadMark(`/ab-${n}.png`))).then(([asad, lattafa, emblem, medallion]) => {
    redraw.forEach((f) => f({ asad, lattafa, emblem, medallion }));
    (bottle.userData.onChange as (() => void) | undefined)?.();
  }).catch(() => {});

  return bottle;
}

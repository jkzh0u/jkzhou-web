import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/* ------------------------------------------------------------------
   The model. Everything below is in millimetres.
   X = width of the radio (knob and accessory port are +X, PTT and antenna are -X)
   Y = up when the radio stands on its foot (antenna is +Y); y = 0 is the foot
   Z = depth (display and keys face +Z, battery and belt clip are -Z); z = 0 is mid-depth

   Body 58 x 121 x 35 (published size). The front is laid out from a photo of the radio, squared up
   on the display (160 x 128 px, 5:4) and scaled so the body comes out at its published size. The
   sides, top and back are scaled from photos by eye.
   Stubby antenna 95.25 x 12.70 measured over its connector stud: 4 mm of stud sits in the
   socket and 91.25 mm stands above the seat. It carries no marking.
------------------------------------------------------------------- */
type P3 = [number, number, number];
/** One rounded rectangle of a loft; y moves its centre off the axis */
type Section = { w: number; h: number; r: number; z: number; y?: number };

/** Mesh whose material carries the screen image; its emissive intensity turns it on */
export const SCREEN_NAME = 'Screen';
/** The display's front face in mm, and the lit panel inside its bezel, as drawn in buildKit.
 *  panel.x / panel.y are measured from the face's top-left corner, y running down */
export const SCREEN_FACE = { w: 44.6, h: 35.7, panel: { x: 2.15, y: 1.13, w: 40.3, h: 32.24 } };
/** Group the viewer rotates about y to turn the power / volume knob; it pivots on the knob's axis */
export const KNOB_NAME = 'Knob';
/** Group the viewer rotates about y to unscrew the antenna; it pivots on the socket seat */
export const ANTENNA_NAME = 'Stubby antenna';
/** Group the viewer rotates about x to open the belt clip; it pivots on the hinge pin.
 *  Positive angles swing the tip away from the battery, up to CLIP_OPEN */
export const CLIP_NAME = 'Clip arm';
export const CLIP_OPEN = 0.38;
/** Every button. Each is its own group, with its origin on the surface it sits in and its
 *  local +Z pointing out of that surface: to press one, move it KEY_TRAVEL along its own -Z */
export const KEYS = [
  { id: '1', name: 'Key 1' }, { id: '2', name: 'Key 2' }, { id: '3', name: 'Key 3' },
  { id: '4', name: 'Key 4' }, { id: '5', name: 'Key 5' }, { id: '6', name: 'Key 6' },
  { id: '7', name: 'Key 7' }, { id: '8', name: 'Key 8' }, { id: '9', name: 'Key 9' },
  { id: '*', name: 'Key star' }, { id: '0', name: 'Key 0' }, { id: '#', name: 'Key hash' },
  { id: 'menu', name: 'Key Menu' }, { id: 'esc', name: 'Key ESC' },
  { id: 'nav', name: 'Key Up / Down' },
  { id: 'p1', name: 'Key P1' }, { id: 'p2', name: 'Key P2' },
  { id: 'ptt', name: 'PTT' }, { id: 'side', name: 'Side key' },
] as const;
export type KeyId = (typeof KEYS)[number]['id'];
export const PTT_NAME = 'PTT';
export const KEY_TRAVEL = 0.7;

const W = 58, H = 121;
const SIDE = W / 2;                 // side walls at x = +-29
const BACK = -17.5;                 // back of the battery
const FACE = 16.2;                  // moulded front face
const PLATE = FACE + 0.3;           // the panel that holds the display and the keys
const SPLIT = -8.5;                 // where the battery meets the chassis
const DECK = 118.3;                 // top of the chassis; the deck plate stands on it, up to H
const BATT_TOP = 103;
const DISPLAY_Y = 83.3, NAV_Y = 53;
const ROWS = [38.3, 28.6, 18.9, 9.3], COLS = [-15.8, 0, 15.8];
const ANT_X = -15.5, KNOB_X = 17, DECK_Z = 0, SEAT_Y = H + 0.1;
const TORCH: P3 = [0.8, H, 0], LED: P3 = [4.5, H, 11.9];
const PTT_Y = 82.5, SIDE_KEY_Y = 52.5, SIDE_Z = 4.6;
const HINGE: P3 = [0, 94, -21.4];

export function buildKit() {
  const kit = new THREE.Group();
  kit.name = 'Retevis C62';

  /* ---------- materials ---------- */
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const phys = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);
  const m = {
    shell: std({ color: 0x1a1b1d, roughness: 0.82 }),          // moulded housing
    pack: std({ color: 0x151617, roughness: 0.7 }),            // battery and belt clip
    gloss: std({ color: 0x08090a, roughness: 0.18 }),          // bezel and torch bowl
    plate: std({ color: 0x151617, roughness: 0.7 }),           // panel round the display and keys
    key: std({ color: 0x1b1c1e, roughness: 0.62 }),
    rubber: std({ color: 0x0e0e0f, roughness: 0.95 }),
    check: std({ color: 0x2a2c2f, roughness: 0.75 }),          // raised squares in the side pocket
    knob: std({ color: 0x161718, roughness: 0.88 }),
    grey: std({ color: 0x7d8288, roughness: 0.65 }),           // PTT marking
    window: std({ color: 0x4d5257, roughness: 0.5 }),          // status light, off
    antenna: std({ color: 0x161718, roughness: 0.9 }),
    steel: std({ color: 0xb9bdc3, metalness: 1, roughness: 0.32 }),
    copper: std({ color: 0xc98f74, metalness: 1, roughness: 0.4 }),
    gold: std({ color: 0xd9b25a, metalness: 1, roughness: 0.35 }),
    cavity: std({ color: 0x020202, roughness: 1 }),
    green: std({ color: 0x2fd35a, roughness: 0.45, emissive: 0x0c3a17 }),
    red: std({ color: 0xe23a32, roughness: 0.45, emissive: 0x3d0d0a }),
    white: std({ color: 0xe6e8ea, roughness: 0.6 }),
    led: std({ color: 0xf3e9b4, roughness: 0.4, emissive: 0x3a3520 }),
    lens: std({ color: 0xffffff, roughness: 0.04, transparent: true, opacity: 0.16, depthWrite: false }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });

  /* ---------- small helpers ---------- */
  const add = (parent: THREE.Object3D, geom: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0, name?: string) => {
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(x, y, z);
    if (name) mesh.name = name;
    parent.add(mesh);
    return mesh;
  };
  const group = (name: string, parent: THREE.Object3D = kit) => { const g = new THREE.Group(); g.name = name; parent.add(g); return g; };
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  const cyl = (r: number, len: number, axis: 'x' | 'y' | 'z' = 'y', seg = 24, rEnd = r) => {
    const g = new THREE.CylinderGeometry(rEnd, r, len, seg);
    if (axis === 'x') g.rotateZ(-Math.PI / 2);
    if (axis === 'z') g.rotateX(Math.PI / 2);
    return g;
  };
  // rounded-rectangle outline, counter-clockwise
  const rrPoints = (w: number, h: number, r: number, k = 8) => {
    const hw = w / 2, hh = h / 2; r = Math.min(r, hw, hh);
    const pts: [number, number][] = [];
    [[hw - r, hh - r, 0], [-(hw - r), hh - r, 0.5], [-(hw - r), -(hh - r), 1], [hw - r, -(hh - r), 1.5]]
      .forEach(([cx, cy, q]) => { for (let i = 0; i <= k; i++) { const a = (q + i / k / 2) * Math.PI; pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } });
    return pts;
  };
  const rrShape = (w: number, h: number, r: number) => new THREE.Shape(rrPoints(w, h, r).map(([x, y]) => new THREE.Vector2(x, y)));
  const rrPath = (w: number, h: number, r: number) => new THREE.Path(rrPoints(w, h, r, 6).reverse().map(([x, y]) => new THREE.Vector2(x, y)));
  const frame = (ow: number, oh: number, or: number, iw: number, ih: number, ir: number, depth: number) => {
    const s = rrShape(ow, oh, or); s.holes.push(rrPath(iw, ih, ir));
    return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 8 });
  };
  // skin stretched over a stack of outlines with the same number of points (listed bottom to top)
  // open names the quads to leave out: step s up the stack, i round the outline
  const skin = (rings: { pts: [number, number][]; z: number; y?: number }[], open?: (s: number, i: number) => boolean) => {
    const n = rings[0].pts.length, pos: number[] = [], idx: number[] = [];
    rings.forEach(({ pts, z, y = 0 }) => pts.forEach(([px, py]) => pos.push(px, py + y, z)));
    for (let s = 0; s < rings.length - 1; s++) for (let i = 0; i < n; i++) {
      if (open?.(s, i)) continue;
      const a = s * n + i, b = s * n + ((i + 1) % n), c = (s + 1) * n + i, d = (s + 1) * n + ((i + 1) % n);
      idx.push(a, b, d, a, d, c);
    }
    const cap = (ringIndex: number, flip: boolean) => {
      const c = pos.length / 3; pos.push(0, rings[ringIndex].y ?? 0, rings[ringIndex].z);
      for (let i = 0; i < n; i++) { const a = ringIndex * n + i, b = ringIndex * n + ((i + 1) % n); if (flip) idx.push(c, b, a); else idx.push(c, a, b); }
    };
    cap(0, true); cap(rings.length - 1, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const loft = (sections: Section[], open?: (s: number, i: number) => boolean) =>
    skin(sections.map((s) => ({ pts: rrPoints(s.w, s.h, s.r), z: s.z, y: s.y })), open);
  // block w x h x d, centred, with corner radius r in outline and both z edges rounded by f
  const slab = (w: number, h: number, d: number, r: number, f = 0) => {
    f = Math.min(f, d / 2 - 0.01, r - 0.01);
    if (f <= 0) return loft([{ w, h, r, z: -d / 2 }, { w, h, r, z: d / 2 }]);
    const lower: Section[] = [];
    for (let i = 0; i <= 5; i++) { const a = (i / 5) * Math.PI / 2, inset = f * (1 - Math.sin(a)); lower.push({ w: w - 2 * inset, h: h - 2 * inset, r: r - inset, z: -d / 2 + f * (1 - Math.cos(a)) }); }
    return loft([...lower, ...lower.map((s) => ({ ...s, z: -s.z })).reverse()]);
  };
  // the same block turned to sit on a side wall: its thickness along x
  const sideSlab = (depthZ: number, h: number, thick: number, r: number, f = 0) => slab(depthZ, h, thick, r, f).rotateY(Math.PI / 2);
  // the same block lying flat: w along x, d along z, thickness h upwards
  const flatSlab = (w: number, d: number, h: number, r: number, f = 0) => slab(w, d, h, r, f).rotateX(-Math.PI / 2);
  // thin outline of a rounded rectangle, for grooves and printed rings
  const ring = (w: number, h: number, r: number, line: number, depth = 0.1) =>
    frame(w, h, r, w - 2 * line, h - 2 * line, Math.max(r - line, 0.1), depth);
  // drawing surface measured in millimetres
  const canvasTexture = (wmm: number, hmm: number, ppm: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) => {
    const c = document.createElement('canvas');
    c.width = Math.round(wmm * ppm); c.height = Math.round(hmm * ppm);
    const g = c.getContext('2d')!; g.scale(ppm, ppm); draw(g, wmm, hmm);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  };
  const FONT = 'Arial, Helvetica, "Liberation Sans", sans-serif';
  type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;
  // print on a flat face
  const printed = (parent: THREE.Object3D, w: number, h: number, name: string, draw: Draw) => {
    const tex = canvasTexture(w, h, 24, draw);
    const mat = std({ map: tex, transparent: true, depthWrite: false, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.name = name; parent.add(mesh);
    return mesh;
  };
  // key print: a white character, and small blue letters or a drawing to its right
  const BLUE = '#7fb0de';
  const legend = (parent: THREE.Object3D, w: number, h: number, main: string, sub: string | Draw = '') =>
    printed(parent, w, h, `Legend ${main}`, (g) => {
      g.fillStyle = '#fff'; g.textBaseline = 'middle'; g.textAlign = 'center';
      g.font = `800 ${h * 0.68}px ${FONT}`; g.fillText(main, sub ? w * 0.2 : w / 2, h * 0.54);
      if (!sub) return;
      g.fillStyle = g.strokeStyle = BLUE;
      if (typeof sub === 'string') { g.font = `500 ${h * 0.4}px ${FONT}`; g.fillText(sub, w * 0.68, h * 0.6); }
      else { g.translate(w * 0.68, h * 0.58); sub(g, w, h); }
    });
  const padlock: Draw = (g) => {
    g.fillRect(-0.8, -0.2, 1.6, 1.2);
    g.lineWidth = 0.3; g.beginPath(); g.arc(0, -0.25, 0.5, Math.PI, 0); g.stroke();
  };
  const space: Draw = (g) => {
    g.lineWidth = 0.3; g.beginPath(); g.moveTo(-1.5, 0); g.lineTo(-1.5, 0.6); g.lineTo(1.5, 0.6); g.lineTo(1.5, 0); g.stroke();
  };
  // the maker's wordmark: wide strokes, with a yellow tick for the V
  const wordmark: Draw = (g, w, h) => {
    const lines: [number, number][][] = [
      [[0, 0], [2.4, 0], [2.8, 0.4], [2.8, 1.2], [2.4, 1.6], [0.6, 1.6]], [[1.5, 1.6], [2.9, 3]], [[0, 1.3], [0, 3]],   // R
      [[6.2, 0], [3.9, 0], [3.9, 3], [6.2, 3]], [[3.9, 1.5], [6, 1.5]],                                                  // E
      [[6.9, 0], [9.7, 0]], [[8.3, 0], [8.3, 3]],                                                                        // T
      [[12.7, 0], [10.4, 0], [10.4, 3], [12.7, 3]], [[10.4, 1.5], [12.5, 1.5]],                                          // E
      [[16.7, 0.7], [16.7, 3]],                                                                                          // I
      [[20.4, 0], [18.2, 0], [17.8, 0.4], [17.8, 1.1], [18.2, 1.5], [20, 1.5], [20.4, 1.9], [20.4, 2.6], [20, 3], [17.8, 3]], // S
    ];
    const stroke = (pts: [number, number][]) => { g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); };
    g.translate((w - 20.4) / 2, (h - 3) / 2);
    g.lineWidth = 0.62; g.lineJoin = 'round'; g.strokeStyle = '#eceef0';
    lines.forEach(stroke);
    g.lineWidth = 0.75; g.lineJoin = 'miter'; g.strokeStyle = '#e8c02e';
    stroke([[13.1, 1.3], [14.3, 3], [16.4, -0.5]]);
  };
  // a button: its own group, origin on the surface, +Z out of it
  const keyName = (id: string) => KEYS.find((k) => k.id === id)!.name;
  const key = (parent: THREE.Object3D, id: string, x: number, y: number, z: number, side = false) => {
    const g = group(keyName(id), parent);
    g.position.set(x, y, z);
    if (side) g.rotation.y = -Math.PI / 2;   // local x then runs along the radio's z
    return g;
  };

  /* =================================================================
     BODY  (chassis, top deck, everything moulded into the front)
  ================================================================= */
  const body = group('Body');
  // things on the side walls: s is the wall, +1 or -1
  const onWall = (s: number, geom: THREE.BufferGeometry, mat: THREE.Material, y: number, out: number, z = SIDE_Z, name?: string) =>
    add(body, geom.rotateY(s * Math.PI / 2), mat, s * (SIDE + out), y, z, name);
  {
    // chassis: upright edges rounded a little, foot corners rounded more
    const depth = FACE - SPLIT, foot: Section[] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI / 2, k = 1 - Math.sin(a);
      foot.push({ w: W - 10 * k, h: depth - 2.4 * k, r: 3.2, z: 5 * (1 - Math.cos(a)) });
    }
    // the flat of each side wall (outline steps 17 and 35) is left open and filled below
    add(body, loft([...foot, { w: W, h: depth, r: 3.2, z: DECK - 0.7 }, { w: W - 0.4, h: depth - 0.4, r: 3, z: DECK - 0.2 }, { w: W - 1.4, h: depth - 1.4, r: 2.6, z: DECK }], (step, i) => step === foot.length - 1 && (i === 17 || i === 35))
      .rotateX(-Math.PI / 2), m.shell, 0, 0, (FACE + SPLIT) / 2, 'Chassis');
    // back of the head, above the battery, with a shoulder down each side of the battery's round corners
    add(body, flatSlab(56.4, 13, 14.6, 5, 0.4), m.shell, 0, BATT_TOP + 7.7, -10.7, 'Head');
    [-1, 1].forEach((s) => {
      const c = new THREE.Shape(), r = 9.4, x0 = 28.2, y0 = BATT_TOP + 0.6;
      c.moveTo(x0, y0 + 1); c.lineTo(x0 - r - 0.2, y0 + 1); c.lineTo(x0 - r - 0.2, y0);
      c.absarc(x0 - r - 0.2, y0 - r, r, Math.PI / 2, 0, true); c.lineTo(x0, y0 - r); c.closePath();
      const g = new THREE.ExtrudeGeometry(c, { depth: 4.5, bevelEnabled: false, curveSegments: 16 });
      // the shoulder thins out to nothing as it runs down
      const at = g.attributes.position;
      for (let i = 0; i < at.count; i++) if (at.getZ(i) < 0.01) at.setZ(i, 4.4 * (1 - Math.min(1, Math.max(0, (at.getY(i) - y0 + r) / r))));
      if (s < 0) {
        // mirrored, so turn the triangles back round
        g.scale(-1, 1, 1);
        for (let i = 0; i < at.count; i += 3) {
          const p = new THREE.Vector3().fromBufferAttribute(at, i), q = new THREE.Vector3().fromBufferAttribute(at, i + 1);
          at.setXYZ(i, q.x, q.y, q.z); at.setXYZ(i + 1, p.x, p.y, p.z);
        }
      }
      g.computeVertexNormals();
      add(body, g, m.shell, 0, 0, SPLIT - 4.2, 'Shoulder');
    });
    // deck plate, with a panel line let into it
    add(body, flatSlab(56.4, 32.2, H - DECK + 0.4, 6.5, 0.7), m.shell, 0, (H + DECK) / 2 - 0.2, -1, 'Top deck');
    add(body, ring(49, 23.5, 4.5, 0.35, 0.06).rotateX(-Math.PI / 2), m.cavity, 0, H, -1, 'Deck panel line');
    add(body, cyl(8.4, 1, 'y', 48, 7.7), m.shell, ANT_X, H + 0.4, DECK_Z, 'Antenna socket ring');
    add(body, cyl(3.4, 0.4, 'y', 32), m.cavity, ANT_X, H - 0.1, DECK_Z);
    add(body, cyl(6.4, 2, 'y', 40), m.shell, KNOB_X, H + 0.9, DECK_Z, 'Knob neck');
    // torch: a clear lens over a dark bowl, inside a raised ring
    const [tx, ty, tz] = TORCH;
    add(body, new THREE.LatheGeometry([[4.9, -0.2], [4.9, 0.7], [5.2, 0.95], [5.7, 0.95], [6.2, 0]].map(([r, y]) => new THREE.Vector2(r, y)).reverse(), 48), m.shell, tx, ty, tz, 'Torch ring');
    add(body, cyl(4.9, 0.1, 'y', 40), m.gloss, tx, ty + 0.02, tz, 'Torch bowl');
    add(body, new THREE.TorusGeometry(2.9, 0.16, 6, 40).rotateX(Math.PI / 2), m.steel, tx, ty + 0.1, tz, 'Torch reflector');
    add(body, box(5.6, 0.12, 0.45).rotateY(0.7), m.steel, tx, ty + 0.12, tz);
    add(body, cyl(1.1, 0.3, 'y', 20), m.led, tx, ty + 0.2, tz, 'Torch LED');
    add(body, new THREE.SphereGeometry(8, 32, 8, 0, Math.PI * 2, 0, 0.64).scale(1, 0.55, 1), m.lens, tx, ty - 3.35, tz, 'Torch lens');
    // status light: a grey window in a notch at the front edge of the deck
    const [lx, ly, lz] = LED;
    add(body, flatSlab(12.4, 6.6, 0.7, 2.4, 0.25), m.shell, lx, ly + 0.2, lz - 0.6, 'Status light surround');
    add(body, flatSlab(10.6, 5.2, 0.1, 1.8), m.cavity, lx, ly + 0.56, lz - 0.3);
    add(body, flatSlab(7.6, 3.3, 0.5, 1.2, 0.2), m.window, lx, ly + 0.75, lz, 'Status light');
    // lanyard loop standing up from the back edge of the deck
    const loop = rrShape(13, 6.4, 1.8); loop.holes.push(rrPath(6.6, 2.5, 0.5));
    add(body, new THREE.ExtrudeGeometry(loop, { depth: 1.6, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelOffset: -0.3, bevelSegments: 2, curveSegments: 8 }),
      m.shell, -1, H + 1.5, -16.7, 'Lanyard loop');

    // front: badge, then one panel that holds the display and every key
    add(body, ring(32.8, 7.1, 1.1, 0.35), m.cavity, 0, 110.35, FACE - 0.05, 'Badge edge');
    printed(body, 22, 5, 'Wordmark', wordmark).position.set(-0.6, 110.35, FACE + 0.02);
    add(body, ring(51.8, 100.8, 4.4, 0.6), m.cavity, 0, 53, FACE - 0.05, 'Panel gap');
    add(body, slab(50.8, 99.8, 0.7, 4, 0.2), m.plate, 0, 53, PLATE - 0.35, 'Front panel');
    ROWS.slice(1).forEach((y, r) => add(body, slab(r < 2 ? 28.6 : 21, 0.8, 0.1, 0.39), m.cavity, 0, (ROWS[r] + y) / 2, PLATE, 'Speaker slot'));
    ROWS.forEach((y) => [-7.9, 7.9].forEach((x) => add(body, box(0.35, 3.2, 0.1), m.cavity, x, y, PLATE)));
    add(body, cyl(0.65, 0.1, 'z', 16), m.cavity, 17.9, 43.4, PLATE, 'Microphone port');
    printed(body, 4.4, 1.8, 'Microphone mark', (g, w, h) => {
      g.fillStyle = '#74797e'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 1.7px ${FONT}`; g.fillText('MIC', w / 2, h / 2);
    }).position.set(21.4, 43.3, PLATE + 0.01);

    // -X wall: PTT and side key share one framed recess
    onWall(-1, ring(18.4, 68, 4.4, 0.5), m.cavity, 72.3, 0, SIDE_Z, 'PTT recess edge');
    onWall(-1, slab(17.4, 67, 0.6, 3.9, 0.25), m.plate, 72.3, 0.05, SIDE_Z, 'PTT recess');
    onWall(-1, slab(14.2, 35, 0.3, 4.2), m.cavity, PTT_Y, 0.3);
    onWall(-1, slab(13.6, 17.4, 0.3, 3.4), m.cavity, SIDE_KEY_Y, 0.3);
    // +X wall: one long cover over the accessory jack and the USB-C port
    onWall(1, slab(9.4, 5.4, 0.3, 2.6), m.cavity, 107.6, 0, SIDE_Z, 'Cover finger notch');
    onWall(1, slab(9.4, 6, 0.3, 2.9), m.cavity, 44.6, 0, SIDE_Z, 'Cover pull notch');
    onWall(1, slab(13.6, 62.6, 0.3, 3), m.cavity, 76.6, -0.05);
    onWall(1, slab(12.8, 61.8, 2.4, 2.6, 0.8), m.rubber, 76.6, 0.1, SIDE_Z, 'Port cover');
    const mark = (y: number, w: number, h: number, name: string, draw: Draw) => {
      const p = printed(body, w, h, name, draw); p.rotation.y = Math.PI / 2; p.position.set(SIDE + 1.32, y, SIDE_Z);
    };
    const ink = (g: CanvasRenderingContext2D, line: number) => { g.strokeStyle = g.fillStyle = '#34373a'; g.lineWidth = line; g.lineCap = 'round'; };
    // the marks are moulded lying on their side, reading down the cover
    mark(93, 7, 7, 'Headset mark', (g, w, h) => {
      ink(g, 0.7); g.translate(w / 2, h / 2); g.rotate(Math.PI / 2);
      g.beginPath(); g.arc(0, 0.4, 2.2, Math.PI, 0); g.stroke();
      g.fillRect(-2.7, 0.3, 1.2, 2); g.fillRect(1.5, 0.3, 1.2, 2);
    });
    mark(82, 7, 7, 'Microphone jack mark', (g, w, h) => {
      ink(g, 0.45); g.translate(w / 2, h / 2); g.rotate(Math.PI / 2);
      g.fillRect(-0.7, -2.4, 1.4, 2.8);
      g.beginPath(); g.arc(0, -0.4, 1.5, 0, Math.PI); g.moveTo(0, 1.1); g.lineTo(0, 2.2); g.moveTo(-1, 2.2); g.lineTo(1, 2.2); g.stroke();
    });
    mark(59, 7, 7, 'Data mark', (g, w, h) => {
      ink(g, 0.55); g.translate(w / 2, h / 2);
      g.beginPath();
      g.moveTo(-0.7, 2.2); g.lineTo(-0.7, -2.2); g.lineTo(-1.8, -1);
      g.moveTo(0.7, -2.2); g.lineTo(0.7, 2.2); g.lineTo(1.8, 1); g.stroke();
    });
    onWall(1, slab(7.4, 0.9, 0.1, 0.44), m.cavity, 69, 1.28, SIDE_Z, 'Cover divider');
    // the flat of each side wall, with a pocket sunk into it low down
    const wallMid = (FACE + SPLIT) / 2, y0 = 5, y1 = DECK - 0.7, pocket = { w: 12.4, h: 29, r: 2.4, y: 22.5, depth: 0.9 };
    [-1, 1].forEach((s) => {
      const wall = rrShape(depth - 6.4, y1 - y0, 0.001), hole = rrPoints(pocket.w, pocket.h, pocket.r, 6).reverse();
      wall.holes.push(new THREE.Path(hole.map(([x, y]) => new THREE.Vector2(x, y + pocket.y - (y0 + y1) / 2))));
      onWall(s, new THREE.ExtrudeGeometry(wall, { depth: pocket.depth, bevelEnabled: false }), m.shell, (y0 + y1) / 2, -pocket.depth, wallMid, 'Side wall');
      onWall(s, slab(pocket.w + 1, pocket.h + 1, 0.2, pocket.r), m.plate, pocket.y, -pocket.depth - 0.1, wallMid, 'Side pocket');
    });
    // the pocket under the port cover has a fine chequer moulded into its floor
    const pitch = 1.1, nx = 10, ny = 25, check = box(pitch, pitch, 0.25);
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      if ((i + j) % 2) continue;
      const cx = (i - (nx - 1) / 2) * pitch, cy = (j - (ny - 1) / 2) * pitch;
      // leave the rounded corners clear
      if (Math.abs(cx) > pocket.w / 2 - 1.8 && Math.abs(cy) > pocket.h / 2 - 1.8) continue;
      onWall(1, check.clone(), m.check, pocket.y + cy, -pocket.depth + 0.1, wallMid - cx, 'Chequer');
    }
  }

  /* =================================================================
     DISPLAY  (160 x 128 LCD about 2 in, behind a flat glass let into the front panel)
  ================================================================= */
  const disp = group('Display');
  {
    const F = SCREEN_FACE;
    // thin rim that overlaps the glass by 0.4 mm and rounds its corners
    add(disp, frame(F.w + 0.9, F.h + 0.9, 1.5, F.w - 0.8, F.h - 0.8, 1.4, 0.16), m.gloss, 0, DISPLAY_Y, PLATE, 'Glass edge');
    const face = canvasTexture(F.w, F.h, 12, (g, w, h) => {
      g.fillStyle = '#050506'; g.fillRect(0, 0, w, h);
      const grad = g.createLinearGradient(F.panel.x, F.panel.y, F.panel.x + F.panel.w, F.panel.y + F.panel.h);
      grad.addColorStop(0, '#16181b'); grad.addColorStop(1, '#0b0c0e');
      g.fillStyle = grad; g.fillRect(F.panel.x, F.panel.y, F.panel.w, F.panel.h);     // the panel itself, switched off
    });
    add(disp, new THREE.PlaneGeometry(F.w, F.h), phys({ map: face, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 }), 0, DISPLAY_Y, PLATE + 0.08, SCREEN_NAME);
  }

  /* =================================================================
     NAVIGATION  (call and end keys, P1 / P2, one up / down rocker)
  ================================================================= */
  const nav = group('Navigation');
  {
    // a key cap with the rocker's clearance circle bitten out of its inner end; s is the side it is on
    const kw = 14.3, kh = 7.2, kx = 15.35;
    const cap = (s: number, dy: number, grow: number) => {
      const pts: THREE.Vector2[] = [], R = 10.7 - grow, ry = (y: number) => y + dy;
      const edge = rrPoints(kw + 2 * grow, kh + 2 * grow, 1.6 + grow, 6);
      edge.forEach(([x, y], i) => {
        const [nx, ny] = edge[(i + 1) % edge.length];
        for (let j = 0; j < 8; j++) {
          const px = x + (nx - x) * j / 8, py = y + (ny - y) * j / 8;
          const limit = kx - Math.sqrt(Math.max(R * R - ry(py) ** 2, 0));   // how far in the cap may reach
          if (j === 0 || Math.abs(nx - x) + Math.abs(ny - y) > 1) pts.push(new THREE.Vector2(-s * Math.min(px, limit), py));
        }
      });
      if (s > 0) pts.reverse();
      return new THREE.Shape(pts);
    };
    ([['menu', -1, 4.35], ['esc', 1, 4.35], ['p1', -1, -4.15], ['p2', 1, -4.15]] as [string, number, number][]).forEach(([id, s, dy]) => {
      add(nav, new THREE.ExtrudeGeometry(cap(s, dy, 0.35), { depth: 0.06, bevelEnabled: false }), m.cavity, s * kx, NAV_Y + dy, PLATE);
      const k = key(nav, id, s * kx, NAV_Y + dy, PLATE);
      add(k, new THREE.ExtrudeGeometry(cap(s, dy, 0), { depth: 0.8, bevelEnabled: true, bevelSize: 0.35, bevelThickness: 0.35, bevelOffset: -0.35, bevelSegments: 3 }), m.key, 0, 0, 0);
      const x = s * 1.5;
      if (id === 'menu') add(k, slab(6.2, 1.1, 0.14, 0.4), m.green, x, 0, 1.17);
      else if (id === 'esc') [-1.9, 1.9].forEach((d) => add(k, slab(3.2, 1.1, 0.14, 0.4), m.red, x + d, 0, 1.17));
      else legend(k, 8.4, 5, id.toUpperCase()).position.set(x, 0, 1.17);
    });
    add(nav, cyl(9.5, 0.1, 'z', 56), m.cavity, 0, NAV_Y, PLATE, 'Rocker well');
    const rocker = key(nav, 'nav', 0, NAV_Y, PLATE);
    // dished slightly, so it catches the light like the real one
    add(rocker, new THREE.LatheGeometry([[9, 0], [9, 1.1], [8.8, 1.5], [8.3, 1.65], [6, 1.5], [3, 1.4], [0, 1.38]].map(([r, y]) => new THREE.Vector2(r, y)), 56).rotateX(Math.PI / 2), m.key);
    [-1, 1].forEach((s) => add(rocker, slab(4.2, 0.6, 0.14, 0.28), m.white, 0, s * 6.6, 1.58));
  }

  /* =================================================================
     KEYPAD  (4 x 3)
  ================================================================= */
  const pad = group('Keypad');
  {
    const cap = slab(12.9, 6, 1.4, 1.4, 0.4), well = slab(13.6, 6.7, 0.1, 1.7);
    const print: [string, string, string | Draw][] = [
      ['1', '1', '.,?'], ['2', '2', 'ABC'], ['3', '3', 'DEF'], ['4', '4', 'GHI'], ['5', '5', 'JKL'], ['6', '6', 'MNO'],
      ['7', '7', 'PQRS'], ['8', '8', 'TUV'], ['9', '9', 'WXYZ'], ['*', '\u2217', padlock], ['0', '0', space], ['#', '#', 'FM'],
    ];
    print.forEach(([id, main, sub], i) => {
      const x = COLS[i % 3], y = ROWS[Math.floor(i / 3)];
      add(pad, well, m.cavity, x, y, PLATE);
      const k = key(pad, id, x, y, PLATE);
      add(k, cap, m.key, 0, 0, 0.45);
      legend(k, 12, 5.2, main, sub).position.z = 1.17;
    });
  }

  /* =================================================================
     SIDE CONTROLS  (-X wall: PTT above one side key)
  ================================================================= */
  const side = group('Side controls');
  {
    const ptt = key(side, 'ptt', -SIDE - 0.4, PTT_Y, SIDE_Z, true);
    add(ptt, slab(13, 33.6, 1.6, 3.6, 0.6), m.rubber, 0, 0, 0.6);
    add(ptt, ring(11.7, 32.3, 3, 1.15, 0.12), m.grey, 0, 0, 1.36, 'PTT ring');
    add(ptt, slab(2.6, 21.5, 0.12, 1.29), m.grey, 0, 0, 1.44, 'PTT bar');
    const k = key(side, 'side', -SIDE - 0.4, SIDE_KEY_Y, SIDE_Z, true);
    add(k, slab(12.4, 16.2, 1.4, 2.9, 0.5), m.rubber, 0, 0, 0.5);
    add(k, slab(8.4, 12, 0.5, 1.6, 0.2), m.rubber, 0, 0, 1.3);
  }

  /* =================================================================
     KNOB  (power / volume, on the top deck)
  ================================================================= */
  const knob = group(KNOB_NAME);
  knob.position.set(KNOB_X, H + 1.6, DECK_Z);
  {
    // plain matte cap, faintly fluted; the deeper groove facing the front is the index. The
    // flutes fade out over the rounded top edge
    const N = 10, STEPS = 200, INDEX = -Math.PI / 2;
    const outline = (inset: number, cut: number) => Array.from({ length: STEPS }, (_, i): [number, number] => {
      const a = (i / STEPS) * Math.PI * 2, step = (Math.PI * 2) / N;
      const off = Math.abs(((a - INDEX + step * (N + 0.5)) % step) - step / 2);
      const isIndex = Math.abs(((a - INDEX + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < step / 2;
      const groove = Math.max(0, 1 - (off / 0.11) ** 2);
      const r = 9.3 - inset - cut * (isIndex ? 0.8 : 0.25) * groove;
      return [r * Math.cos(a), r * Math.sin(a)];
    });
    add(knob, skin(([[0.6, 0, 1], [0.1, 0.3, 1], [0, 0.8, 1], [0.1, 9.2, 1], [0.35, 10.3, 0.8], [0.9, 11.1, 0.4], [1.8, 11.6, 0], [2.9, 11.75, 0]] as P3[])
      .map(([inset, z, cut]) => ({ pts: outline(inset, cut), z }))).rotateX(-Math.PI / 2), m.knob);
  }

  /* =================================================================
     BATTERY  (fills the back below the head; bevelled sides, ribbed middle)
  ================================================================= */
  const batt = group('Battery');
  {
    const span = (z: number, w: number, y0: number, y1: number, r: number): Section => ({ w, h: y1 - y0, r, z, y: (y0 + y1) / 2 });
    // the last section sits inside the chassis, so the shading at its edge never shows
    add(batt, loft([span(BACK, 39, 14.7, 95, 2.5), span(BACK + 0.4, 41, 14.4, 96.5, 3.2), span(-12.8, 54.4, 14.2, 102.2, 8), span(-12, 55.4, 14.2, 102.8, 8.8), span(SPLIT + 0.3, 55.6, 14.2, BATT_TOP, 9), span(SPLIT + 1, 55.6, 14.2, BATT_TOP, 9)]),
      m.pack, 0, 0, 0, 'Battery pack');
    add(batt, loft([{ w: 47.5, h: 17, r: 2.6, z: -14.3 }, { w: 49, h: 17.6, r: 3, z: -13.9 }, { w: 54.8, h: 18, r: 3.6, z: -11.6 }, { w: 55.4, h: 18, r: 3.6, z: SPLIT + 0.3 }, { w: 55.4, h: 18, r: 3.6, z: SPLIT + 1 }]), m.pack, 0, 9.4, 0, 'Battery foot');
    for (let i = -12; i <= 12; i++) add(batt, box(0.6, 73, 0.4), m.pack, i * 1.5, 51.8, BACK - 0.05);
    [-12.5, 0, 12.5].forEach((x) => {
      add(batt, slab(8, 0.9, 0.1, 0.4), m.cavity, x, 12.6, -14.32);
      add(batt, box(6, 6.6, 0.1), m.cavity, x, 7.4, -14.3);
      add(batt, box(4.8, 5.6, 0.2), m.gold, x, 7.4, -14.35, 'Charging contact');
    });
    [-1, 1].forEach((s) => add(batt, sideSlab(2.2, 11, 0.4, 1), m.cavity, s * 27.55, 7.6, -10.2, 'Charger rail'));
  }

  /* =================================================================
     BELT CLIP  (metal plate screwed to the battery, sprung arm on a hinge pin)
  ================================================================= */
  const clip = group('Belt clip');
  {
    const [hx, hy, hz] = HINGE;
    add(clip, slab(30, 10, 3, 4, 0.3), m.pack, hx, hy + 1.6, BACK + 0.8);
    add(clip, slab(35, 12, 0.9, 5.9, 0.25), m.gloss, hx, hy + 1.6, BACK - 0.9, 'Clip plate');
    [-1, 1].forEach((s) => {
      add(clip, new THREE.SphereGeometry(2.3, 24, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).rotateX(-Math.PI / 2), m.steel, hx + s * 13.8, hy + 1.6, BACK - 1.3, 'Clip screw');
      [0, Math.PI / 2].forEach((a) => add(clip, box(2, 0.45, 0.2).rotateZ(a), m.cavity, hx + s * 13.8, hy + 1.6, BACK - 2.52));
      add(clip, box(1, 7, 4.6), m.gloss, hx + s * 8, hy, hz + 1.4, 'Hinge lug');
    });
    add(clip, cyl(1.3, 19.6, 'x', 20), m.copper, hx, hy, hz, 'Hinge pin');
    const arm = group(CLIP_NAME, clip);
    arm.position.set(hx, hy, hz);
    [-1, 1].forEach((s) => {
      const lug = new THREE.Shape([[-3.6, -7], [1.9, -1], [1.9, 1.4], [-3.6, 5]].map(([x, y]) => new THREE.Vector2(x, y)));
      add(arm, new THREE.ExtrudeGeometry(lug, { depth: 0.8, bevelEnabled: false }).rotateY(-Math.PI / 2), m.pack, s * 9.2 + 0.4, 0, 0);
    });
    // long flat arm, bevelled all round, with a thumb recess over the hinge
    add(arm, loft([{ w: 18.4, h: 83, r: 2.6, z: -4.6 }, { w: 19, h: 83.6, r: 3, z: -4.4 }, { w: 22, h: 87, r: 4, z: -2.8 }, { w: 22, h: 87, r: 4, z: -1.9 }, { w: 21.2, h: 86.2, r: 3.6, z: -1.6 }]), m.pack, 0, -29.5, 0);
    add(arm, ring(13, 13, 2, 0.5), m.cavity, 0, 3.2, -4.68, 'Thumb recess');
    add(arm, slab(10.8, 10.8, 0.3, 1.4, 0.1), m.pack, 0, 3.2, -4.62);
    add(arm, slab(9, 1.7, 0.1, 0.6), m.cavity, 0, 11.4, -4.62);
    add(arm, box(16, 4, 2.4), m.pack, 0, -69, -0.6, 'Clip tip');
  }

  /* =================================================================
     ANTENNA  (UHF stubby, 95.25 mm over the stud, 12.70 mm across; no markings)
  ================================================================= */
  const ant = group(ANTENNA_NAME);
  ant.position.set(ANT_X, SEAT_Y, DECK_Z);
  {
    // measured off a photo: stud and flange, black seat, lower sheath, two glossy grooves with a
    // band between them, then an upper sheath with a flat down its front
    const L = 91.25, STUD = 4, R = 6.35, FLAT = 4.5;
    const turned = (pts: [number, number][]) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 64);
    const thread: [number, number][] = [[0, -STUD], [2.6, -STUD]];
    for (let i = 0; i < 5; i++) thread.push([3, -STUD + 0.45 + i * 0.7], [2.6, -STUD + 0.8 + i * 0.7]);
    add(ant, turned([...thread, [2.6, 0]]), m.steel, 0, 0, 0, 'Connector stud');
    add(ant, cyl(3.6, 0.9, 'y', 40), m.steel, 0, 0.45, 0, 'Connector flange');
    add(ant, turned([[0, 0.8], [5.2, 0.8], [5.4, 1.1], [5.4, 1.5], [5, 1.8], [5.7, 2.2], [5.8, 2.7], [5.6, 3.4]]), m.gloss, 0, 0, 0, 'Seat');
    // a plain drum with eased edges
    const drum = (y0: number, y1: number) => turned([[0, y0], [R - 0.5, y0], [R - 0.15, y0 + 0.15], [R, y0 + 0.5], [R, y0 + 0.55], [R, y1 - 0.55], [R, y1 - 0.5], [R - 0.15, y1 - 0.15], [R - 0.5, y1], [0, y1]]);
    add(ant, drum(3.2, 29.1), m.antenna, 0, 0, 0, 'Lower sheath');
    add(ant, cyl(5.6, 6.6, 'y', 64), m.gloss, 0, 32, 0, 'Grooves');
    add(ant, drum(30.4, 33.4), m.antenna, 0, 0, 0, 'Band');
    // round at the bottom; the flat fades in above it and runs to the top. In the outline -y is the front
    // points 0 to 24 span the flat and the rest go round the back, so the flat's edges stay clean
    const outline = (r: number, flat: number) => Array.from({ length: 96 }, (_, i): [number, number] => {
      const h = Math.max(Math.acos(Math.min(1, flat / r)), 0.12);
      const a = i <= 24 ? -h + (i / 24) * 2 * h : h + ((i - 24) / 72) * 2 * (Math.PI - h);
      return [r * Math.sin(a), Math.max(-r * Math.cos(a), -flat)];
    });
    const upper: { pts: [number, number][]; z: number }[] = [[0.5, 34.7], [0.15, 34.85], [0, 35.2], [0, 35.3]].map(([k, z]) => ({ pts: outline(R - k, R), z }));
    for (let i = 0; i <= 8; i++) { const t = i / 8; upper.push({ pts: outline(R, R - (R - FLAT) * t * t * (3 - 2 * t)), z: 37 + 9 * t }); }
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI / 2, k = 2.7 * (1 - Math.cos(a));
      upper.push({ pts: outline(R - k, FLAT - k * 0.75), z: L - 3.4 + 3.2 * Math.sin(a) });
    }
    upper.push({ pts: outline(1.6, 1.2), z: L });
    add(ant, skin(upper).rotateX(-Math.PI / 2), m.antenna, 0, 0, 0, 'Upper sheath');
  }

  // one mesh per material inside each component keeps the draw count low. A component is any
  // group that holds meshes directly, so every key, the knob, the clip arm and the antenna keep
  // their own pivots. Textured and see-through meshes are left as they are.
  kit.updateMatrixWorld(true);
  const components: THREE.Object3D[] = [];
  kit.traverse((o) => { if (!(o instanceof THREE.Mesh) && o.children.some((c) => c instanceof THREE.Mesh)) components.push(o); });
  components.forEach((g) => {
    const inv = g.matrixWorld.clone().invert(), buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    [...g.children].forEach((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const material = o.material as THREE.MeshPhysicalMaterial;
      if (material.map || material.transmission > 0) return;
      const geo = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      geo.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
      Object.keys(geo.attributes).forEach((k) => { if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k); });
      geo.clearGroups();
      const bucket = buckets.get(material) ?? [];
      bucket.push(geo);
      buckets.set(material, bucket);
      g.remove(o);
    });
    buckets.forEach((geos, mat) => { const mesh = new THREE.Mesh(mergeVertices(mergeGeometries(geos)), mat); mesh.name = `${g.name} (${mat.name})`; g.add(mesh); });
  });

  // where labels can attach later (mm, same axes as above)
  kit.userData.parts = [
    { name: 'Display, 160 x 128', at: [0, DISPLAY_Y, PLATE + 0.2] },
    { name: 'Badge', at: [0, 110.35, FACE] },
    { name: 'Navigation keys', at: [0, NAV_Y, PLATE + 1.6] },
    { name: 'Keypad', at: [0, 23.8, PLATE + 1.2] },
    { name: 'PTT', at: [-SIDE - 1.8, PTT_Y, SIDE_Z] },
    { name: 'Side key', at: [-SIDE - 1.9, SIDE_KEY_Y, SIDE_Z] },
    { name: 'Accessory jack and USB-C', at: [SIDE + 1.3, 76.6, SIDE_Z] },
    { name: 'Power / volume knob', at: [KNOB_X, H + 13.4, DECK_Z] },
    { name: 'UHF stubby antenna', at: [ANT_X, SEAT_Y + 70, DECK_Z + 5.8] },
    { name: 'Battery pack', at: [-21, 40, -15.4] },
    { name: 'Belt clip', at: [0, 60, HINGE[2] - 4.6] },
    { name: 'Torch', at: TORCH },
  ];
  return kit;
}

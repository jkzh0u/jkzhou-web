import * as THREE from "three";
import { canvasTexture, printLine } from "./swyBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Liquid Brun. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the print is on +Z)

   Sizes come from a straight-on product shot, scaled from the gold foot's 60 mm width:
   - an opaque tower, octagonal: a square with wide chamfered corners, tapering from 58 mm at the
     foot to 46 mm at the shoulder, in a metallic brown paint
   - a gold octagonal foot and shoulder plate, a gold neck with a polished ring
   - a glossy brown octagonal cap between gold plates
   - a gold square badge with a brown stone, and gold print near the foot
------------------------------------------------------------------- */

export const LB = { w: 60, d: 60, top: 146.6 };
const FOOT = 8, BODY_TOP = 103, PLATE_TOP = 110, NECK_TOP = 125, CAP_TOP = 145;
const HALF = { low: 29, high: 23 };
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';

// An octagon: a square of half-width h with its corners cut back by 48% of h
const octagon = (h: number) => {
  const k = h * 0.48;
  return [[h - k, h], [h, h - k], [h, -(h - k)], [h - k, -h], [-(h - k), -h], [-h, -(h - k)], [-h, h - k], [-(h - k), h]];
};
// A solid through octagonal rings, flat faced, closed top and bottom
const octSolid = (rings: { h: number; y: number }[]) => {
  const pos: number[] = [];
  const v = (h: number, y: number, i: number) => { const p = octagon(h)[i % 8]; return new THREE.Vector3(p[0], y, p[1]); };
  const tri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, out: THREE.Vector3) => {
    const n = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3().subVectors(c, a));
    if (n.dot(out) < 0) [b, c] = [c, b];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  };
  for (let r = 0; r < rings.length - 1; r++) for (let i = 0; i < 8; i++) {
    const a = v(rings[r].h, rings[r].y, i), b = v(rings[r].h, rings[r].y, i + 1);
    const c = v(rings[r + 1].h, rings[r + 1].y, i + 1), d = v(rings[r + 1].h, rings[r + 1].y, i);
    const out = new THREE.Vector3(a.x + b.x, 0, a.z + b.z);
    tri(a, b, c, out); tri(a, c, d, out);
  }
  const cap = (ring: { h: number; y: number }, up: boolean) => {
    const o = new THREE.Vector3(0, ring.y, 0);
    for (let i = 0; i < 8; i++) tri(o, v(ring.h, ring.y, i), v(ring.h, ring.y, i + 1), new THREE.Vector3(0, up ? 1 : -1, 0));
  };
  cap(rings[0], false); cap(rings[rings.length - 1], true);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
};

// What the gold mirrors: a neutral room with tall softboxes and a bright ceiling, so the polished
// faces swing between near-white and deep bronze as they turn, like the product shots
const goldRoom = () => {
  const W = 1024, H = 512, c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#fffaf0'); sky.addColorStop(0.3, '#d2d0cc'); sky.addColorStop(0.5, '#a09e9a');
  sky.addColorStop(0.75, '#6c6a66'); sky.addColorStop(1, '#7c7a76');
  g.fillStyle = sky; g.fillRect(0, 0, W, H);
  const strip = (u: number, w: number, top: number, bottom: number, rgb: string, a: number) => {
    const s = g.createLinearGradient((u - w) * W, 0, (u + w) * W, 0);
    s.addColorStop(0, `rgba(${rgb},0)`); s.addColorStop(0.3, `rgba(${rgb},${a})`);
    s.addColorStop(0.7, `rgba(${rgb},${a})`); s.addColorStop(1, `rgba(${rgb},0)`);
    g.fillStyle = s; g.fillRect((u - w) * W, top * H, 2 * w * W, (bottom - top) * H);
  };
  // tall softboxes, and narrow dark flags between them that give the polished edges their contrast
  strip(0.25, 0.07, 0.1, 0.7, '255,250,240', 1); strip(0.55, 0.05, 0.15, 0.65, '255,250,240', 0.9); strip(0.82, 0.07, 0.1, 0.7, '255,250,240', 1);
  strip(0.4, 0.025, 0.2, 0.8, '30,30,30', 0.75); strip(0.68, 0.02, 0.2, 0.8, '30,30,30', 0.7); strip(0.05, 0.03, 0.2, 0.8, '30,30,30', 0.6);
  const t = new THREE.CanvasTexture(c);
  t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
};

// fine flecks in the paint, as a bump map
const flecks = () => {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!; g.fillStyle = '#808080'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const s = (i * 7919) % 65536;
    g.fillStyle = (i % 2) ? 'rgba(255,255,255,0.35)' : 'rgba(0,0,0,0.3)';
    g.fillRect(s % 256, Math.floor(s / 256), 1, 1);
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};

// takes the same options as the other bottles; it has no maker's mark to draw
export function buildLiquidBrun(opts: { mark?: string } = {}) {
  void opts;
  const bottle = new THREE.Group();
  bottle.name = 'Liquid Brun';

  const m = {
    // metallic brown paint with a soft satin coat
    paint: new THREE.MeshPhysicalMaterial({ color: 0xa65434, metalness: 0.1, roughness: 0.6, clearcoat: 0.2, clearcoatRoughness: 0.55,
      envMapIntensity: 0.6, specularIntensity: 0.4, bumpMap: flecks(), bumpScale: 0.15 }),
    // the cap: a deeper glossy brown
    cap: new THREE.MeshPhysicalMaterial({ color: 0xa65434, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 1.1 }),
    // polished yellow gold, mirroring its own room (goldRoom above) rather than the studio
    gold: new THREE.MeshStandardMaterial({ color: 0xf6dcae, metalness: 1, roughness: 0.12, envMapIntensity: 1.35 }),
    stone: new THREE.MeshPhysicalMaterial({ color: 0x6a2c1a, roughness: 0.05, metalness: 0.1, clearcoat: 1, envMapIntensity: 1.4 }),
  };
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });
  m.gold.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>',
      '#include <lights_physical_pars_fragment>\n#undef RE_Direct\n#define RE_Direct(a, b, c, d, e, f, g)');
  };
  m.gold.customProgramCacheKey = () => 'no-direct';
  m.gold.envMap = goldRoom();

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; bottle.add(mesh); return mesh;
  };

  // gold foot: a bevel tucked under, then a straight band
  add(octSolid([{ h: 27.5, y: 0 }, { h: 30, y: 3 }, { h: 30, y: FOOT }]), m.gold, 'Foot');
  // the painted tower
  {
    const body = octSolid([{ h: HALF.low, y: FOOT }, { h: HALF.high, y: BODY_TOP }]);
    // planar UVs for the paint flecks
    const p = body.getAttribute('position'), uv: number[] = [];
    for (let i = 0; i < p.count; i++) uv.push((p.getX(i) + p.getZ(i)) / 20, p.getY(i) / 20);
    body.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    add(body, m.paint, 'Body');
  }
  // gold shoulder plate: a straight band, bevelled in toward the neck
  add(octSolid([{ h: 24.6, y: BODY_TOP }, { h: 24.6, y: 108 }, { h: 20, y: PLATE_TOP }]), m.gold, 'Shoulder plate');
  // the neck: a chamfered foot rising from the plate, a waist, a fat polished ring, and a chamfered
  // flare spreading out under the cap
  add(octSolid([{ h: 20, y: PLATE_TOP }, { h: 13, y: 112.6 }]), m.gold, 'Neck foot');
  {
    const r: [number, number][] = [[12.4, 112.4], [12.2, 114], [13.6, 115.4], [14.6, 117.6], [14.6, 119], [13.6, 120.8], [12.2, 121.8], [12.6, 122.6]];
    const pts = [new THREE.Vector2(0.001, 112.4), ...r.map(([x, y]) => new THREE.Vector2(x, y)), new THREE.Vector2(0.001, 122.6)];
    add(new THREE.LatheGeometry(pts, 96), m.gold, 'Neck ring');
  }
  add(octSolid([{ h: 13.4, y: 122.4 }, { h: 21.2, y: NECK_TOP - 0.6 }, { h: 21.6, y: NECK_TOP }]), m.gold, 'Neck flare');
  // the cap: a thin gold plate, a tall glossy brown octagon, then a thin gold rim round a brown top
  add(octSolid([{ h: 21.6, y: NECK_TOP }, { h: 21.9, y: NECK_TOP + 0.8 }, { h: 21.9, y: NECK_TOP + 1.4 }]), m.gold, 'Cap plate');
  add(octSolid([{ h: 21.5, y: NECK_TOP + 1.4 }, { h: 21.5, y: CAP_TOP }]), m.cap, 'Cap');
  add(octSolid([{ h: 21.7, y: CAP_TOP }, { h: 21.7, y: CAP_TOP + 0.5 }, { h: 21, y: CAP_TOP + 0.8 }]), m.gold, 'Cap rim');
  add(octSolid([{ h: 20.8, y: CAP_TOP + 0.8 }, { h: 19.8, y: LB.top }]), m.cap, 'Cap top');

  // things laid on the front face, which leans back with the taper
  const lean = Math.atan((HALF.low - HALF.high) / (BODY_TOP - FOOT));
  const onFront = (obj: THREE.Object3D, y: number, lift = 0) => {
    const h = HALF.low + (HALF.high - HALF.low) * (y - FOOT) / (BODY_TOP - FOOT);
    obj.position.set(0, y, h + lift); obj.rotation.x = -lean; bottle.add(obj); return obj;
  };

  // the badge: a gold square whose frame slopes in to a small brown stone
  {
    const badge = new THREE.Group(); badge.name = 'Badge';
    const S = 12.5, I = 5;
    const plate = new THREE.Mesh(new THREE.BoxGeometry(S, S, 0.8), m.gold); plate.position.z = 0.4; badge.add(plate);
    // the sloped frame: a square frustum from the plate's edge up to the stone
    const frame = new THREE.CylinderGeometry(I / Math.SQRT2, (S - 1.2) / Math.SQRT2, 1.6, 4, 1, true);
    frame.rotateY(Math.PI / 4); frame.rotateX(Math.PI / 2); frame.translate(0, 0, 1.6);
    badge.add(new THREE.Mesh(frame.toNonIndexed(), m.gold));
    (badge.children[1] as THREE.Mesh).geometry.computeVertexNormals();
    const stone = new THREE.CylinderGeometry(I * 0.32, I / Math.SQRT2, 1.2, 4);
    stone.rotateY(Math.PI / 4); stone.rotateX(Math.PI / 2); stone.translate(0, 0, 2.2);
    const st = stone.toNonIndexed(); st.computeVertexNormals();
    badge.add(new THREE.Mesh(st, m.stone));
    onFront(badge, 84);
  }

  // gold print near the foot
  {
    const PW = 30, PH = 12;
    const tex = canvasTexture(PW, PH, 64, (g) => {
      g.fillStyle = '#f0d39a';
      printLine(g, 'LIQUID', SANS, '500', 2.6, 13.2, PW / 2, 4.6);
      printLine(g, 'BRUN', SANS, '500', 2.6, 10.4, PW / 2, 9.4);
    });
    const ink = new THREE.MeshStandardMaterial({ map: tex, transparent: true, metalness: 0.7, roughness: 0.35,
      emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.25, depthWrite: false });
    onFront(new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), ink), 27, 0.05).name = 'Print';
  }

  bottle.userData.parts = [
    { name: 'Body', at: [0, 60, HALF.low] },
    { name: 'Cap', at: [0, LB.top, 0] },
  ];
  return bottle;
}

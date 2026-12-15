import * as THREE from "three";

/* ------------------------------------------------------------------
   Plants and stoneware for the fragrance ledges, built in millimetres with Y up and the pot's
   foot at the origin. Each builder returns a group to stand on a ledge top.
------------------------------------------------------------------- */

let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a: number, b: number) => a + rand() * (b - a);

const canvasTex = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};

/* ---------- stoneware: a speckled, matte, slightly pitted glaze ---------- */
const stoneTex = (base: string, fleck: string) => canvasTex(512, 512, (g) => {
  g.fillStyle = base; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) { // soft clouding in the glaze
    g.fillStyle = `rgba(255,255,255,${between(0.02, 0.07)})`;
    g.beginPath(); g.arc(rand() * 512, rand() * 512, between(10, 50), 0, 7); g.fill();
  }
  for (let i = 0; i < 2600; i++) { // iron specks
    g.fillStyle = fleck.replace("A", `${between(0.25, 0.8)}`);
    g.beginPath(); g.arc(rand() * 512, rand() * 512, between(0.4, 1.8), 0, 7); g.fill();
  }
}, [3, 1]);
// a grey height map of pits for the bump, so the surface catches light like the bowls in the photo
const pitTex = () => canvasTex(512, 512, (g) => {
  g.fillStyle = "#808080"; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 5000; i++) {
    const v = Math.round(between(70, 150));
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.beginPath(); g.arc(rand() * 512, rand() * 512, between(0.8, 3), 0, 7); g.fill();
  }
}, [3, 1]);

const stoneware = (base: string, fleck: string) => {
  const bump = pitTex(); bump.colorSpace = THREE.NoColorSpace;
  return new THREE.MeshStandardMaterial({ map: stoneTex(base, fleck), bumpMap: bump, bumpScale: 1.4, roughness: 0.88 });
};

const lathe = (pts: [number, number][], mat: THREE.Material, segments = 72) => {
  const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), segments), mat);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const soil = (r: number, y: number) => {
  const m = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ color: 0x2e2118, roughness: 1 }));
  m.rotation.x = -Math.PI / 2; m.position.y = y;
  m.receiveShadow = true;
  return m;
};

/* ---------- leaves: flat shapes, cupped along the midrib, placed as instances ---------- */
const leafGeometry = (shape: THREE.Shape, cup: number, curl: number, width: number) => {
  const g = new THREE.ShapeGeometry(shape, 14);
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    // the halves lift either side of the midrib, and the tip curls back
    p.setZ(i, cup * Math.abs(x) - curl * y * y);
    uv.setXY(i, x / width + 0.5, y);
  }
  g.computeVertexNormals();
  return g;
};

const heart = () => {
  const s = new THREE.Shape();
  s.moveTo(0, 0.1);
  s.bezierCurveTo(-0.28, -0.06, -0.62, 0.12, -0.5, 0.46);
  s.bezierCurveTo(-0.38, 0.76, -0.1, 0.9, 0, 1);
  s.bezierCurveTo(0.1, 0.9, 0.38, 0.76, 0.5, 0.46);
  s.bezierCurveTo(0.62, 0.12, 0.28, -0.06, 0, 0.1);
  return s;
};
const lance = () => {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(-0.13, 0.45, 0, 1);
  s.quadraticCurveTo(0.13, 0.45, 0, 0);
  return s;
};

// golden pothos: glossy green with a paler midrib, fine side veins and a few yellow streaks
const pothosTex = () => canvasTex(256, 256, (g) => {
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, "#2c5e22"); grad.addColorStop(0.5, "#3f7f2f"); grad.addColorStop(1, "#2c5e22");
  g.fillStyle = grad; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7; i++) { // variegation
    g.strokeStyle = `rgba(214,206,120,${between(0.25, 0.55)})`; g.lineWidth = between(2, 7);
    const x0 = 128 + between(-60, 60);
    g.beginPath(); g.moveTo(128, 20); g.quadraticCurveTo(x0, 140, x0 + between(-30, 30), 250); g.stroke();
  }
  g.strokeStyle = "rgba(190,214,140,0.7)"; g.lineWidth = 3;
  g.beginPath(); g.moveTo(128, 0); g.lineTo(128, 256); g.stroke();
  g.strokeStyle = "rgba(150,190,110,0.35)"; g.lineWidth = 1.5;
  for (let k = 1; k < 7; k++) {
    const y = k * 34;
    for (const sgn of [-1, 1]) { g.beginPath(); g.moveTo(128, y); g.quadraticCurveTo(128 + sgn * 50, y + 10, 128 + sgn * 100, y + 40); g.stroke(); }
  }
});
// olive: a narrow grey-green leaf with a pale centre line
const oliveTex = () => canvasTex(64, 256, (g) => {
  g.fillStyle = "#6f8061"; g.fillRect(0, 0, 64, 256);
  g.fillStyle = "rgba(200,210,180,0.5)"; g.fillRect(30, 0, 3, 256);
});

type Leaf = { at: THREE.Vector3; dir: THREE.Vector3; face: THREE.Vector3; size: number };
const leaves = (geom: THREE.BufferGeometry, mat: THREE.Material, list: Leaf[], tint: [number, number]) => {
  const mesh = new THREE.InstancedMesh(geom, mat, list.length);
  const m = new THREE.Matrix4(), s = new THREE.Matrix4(), c = new THREE.Color();
  list.forEach((l, i) => {
    const y = l.dir.clone().normalize();
    const z = l.face.clone().sub(y.clone().multiplyScalar(l.face.dot(y))).normalize();
    const x = new THREE.Vector3().crossVectors(y, z);
    m.makeBasis(x, y, z).multiply(s.makeScale(l.size, l.size, l.size)).setPosition(l.at);
    mesh.setMatrixAt(i, m);
    c.setHSL(0, 0, between(...tint));
    mesh.setColorAt(i, c);
  });
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
};
const stem = (curve: THREE.Curve<THREE.Vector3>, r: number, mat: THREE.Material) => {
  const m = new THREE.Mesh(new THREE.TubeGeometry(curve, 60, r, 6), mat);
  m.castShadow = true;
  return m;
};
// a direction across a stem, kept level where possible
const across = (t: THREE.Vector3) => {
  const v = new THREE.Vector3().crossVectors(t, new THREE.Vector3(0, 1, 0));
  if (v.lengthSq() < 0.05) v.crossVectors(t, new THREE.Vector3(0, 0, 1));
  return v.normalize();
};

/* ---------- a golden pothos in a speckled planter, trailing over the ledge's edge ---------- */
// overhang: how far the ledge's front edge is in front of the pot's centre
export function pothos(overhang: number) {
  seed = 41;
  const g = new THREE.Group();
  const clay = stoneware("#e7e0d4", "rgba(70,52,38,A)");
  g.add(lathe([[0, 0], [44, 0], [48, 3], [55, 40], [60, 74], [61, 80], [56, 80], [54, 74]], clay));
  g.add(soil(54, 71));

  const leafMat = new THREE.MeshPhysicalMaterial({ map: pothosTex(), side: THREE.DoubleSide, roughness: 0.38, clearcoat: 0.3, clearcoatRoughness: 0.35 });
  const stemMat = new THREE.MeshStandardMaterial({ color: 0x5d7f3a, roughness: 0.6 });
  const list: Leaf[] = [];
  const front = new THREE.Vector3(0, 0, 1);

  // a few leaves held up out of the pot
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + between(-0.3, 0.3), out = new THREE.Vector3(Math.cos(a), 0, Math.sin(a));
    const base = out.clone().multiplyScalar(between(8, 30)).setY(71);
    const dir = out.clone().multiplyScalar(between(0.5, 0.9)).add(new THREE.Vector3(0, between(0.6, 1.1), 0));
    const tip = base.clone().add(dir.clone().normalize().multiplyScalar(between(25, 45)));
    g.add(stem(new THREE.LineCurve3(base, tip), 1.3, stemMat));
    list.push({ at: tip, dir: dir.clone().add(out.clone().multiplyScalar(0.5)), face: out.clone().add(new THREE.Vector3(0, 0.6, 0.6)), size: between(30, 38) });
  }

  // vines: up over the rim, out to the front edge, then hanging down past it
  const vines = [
    { a: -0.7, hang: 70, sway: -18 }, { a: 0.05, hang: 150, sway: -6 }, { a: 0.6, hang: 105, sway: 20 },
  ];
  for (const v of vines) {
    const dir = new THREE.Vector3(Math.sin(v.a), 0, Math.cos(v.a));
    const reach = overhang / Math.max(0.4, Math.cos(v.a));
    const pts = [
      dir.clone().multiplyScalar(40).setY(76),
      dir.clone().multiplyScalar(75).setY(88),
      dir.clone().multiplyScalar(reach + 6).setY(6),
      dir.clone().multiplyScalar(reach + 14).add(new THREE.Vector3(v.sway * 0.4, 0, 0)).setY(-v.hang * 0.45),
      dir.clone().multiplyScalar(reach + 10).add(new THREE.Vector3(v.sway, 0, 0)).setY(-v.hang),
    ];
    const curve = new THREE.CatmullRomCurve3(pts, false, "centripetal");
    g.add(stem(curve, 1.4, stemMat));
    const n = Math.round(curve.getLength() / 30);
    for (let k = 1; k <= n; k++) {
      const t = k / n * 0.97, at = curve.getPointAt(t), tan = curve.getTangentAt(t);
      const side = k % 2 ? 1 : -1, hanging = at.y < 10;
      const d = tan.clone().multiplyScalar(0.55).add(across(tan).multiplyScalar(side * 0.9));
      if (hanging) d.add(new THREE.Vector3(0, -0.5, 0.35));
      const face = front.clone().add(new THREE.Vector3(side * 0.25, hanging ? 0.15 : 0.9, 0));
      list.push({ at, dir: d, face, size: 30 * (1 - 0.4 * t) * between(0.85, 1.1) });
    }
  }
  g.add(leaves(leafGeometry(heart(), 0.22, 0.12, 1.2), leafMat, list, [0.85, 1]));
  return g;
}

/* ---------- olive branches in a tall speckled jug ---------- */
export function oliveVase() {
  seed = 97;
  const g = new THREE.Group();
  const clay = stoneware("#c9b293", "rgba(80,58,36,A)");
  g.add(lathe([[0, 0], [30, 0], [36, 4], [46, 38], [50, 70], [44, 110], [26, 140], [21, 150], [25, 158], [27, 162], [22, 162], [18, 152]], clay));

  const leafMat = new THREE.MeshStandardMaterial({ map: oliveTex(), side: THREE.DoubleSide, roughness: 0.7 });
  const twig = new THREE.MeshStandardMaterial({ color: 0x6b5a44, roughness: 0.8 });
  const list: Leaf[] = [];
  const branches = [
    [new THREE.Vector3(0, 150, 0), new THREE.Vector3(-18, 200, 6), new THREE.Vector3(-52, 238, 14), new THREE.Vector3(-82, 252, 10)],
    [new THREE.Vector3(2, 150, 2), new THREE.Vector3(6, 205, 10), new THREE.Vector3(14, 250, 4), new THREE.Vector3(10, 282, -4)],
    [new THREE.Vector3(0, 150, -2), new THREE.Vector3(26, 192, -8), new THREE.Vector3(62, 222, 0), new THREE.Vector3(96, 230, 12)],
  ];
  for (const pts of branches) {
    const curve = new THREE.CatmullRomCurve3(pts);
    g.add(stem(curve, 1.6, twig));
    const n = Math.round(curve.getLength() / 7);
    for (let k = 3; k <= n; k++) {
      if (rand() < 0.15) continue; // gaps where leaves have dropped
      const t = k / n * 0.99, at = curve.getPointAt(t), tan = curve.getTangentAt(t), side = k % 2 ? 1 : -1;
      const d = tan.clone().multiplyScalar(between(0.4, 0.8)).add(across(tan).multiplyScalar(side * between(0.6, 1.1))).add(new THREE.Vector3(0, -0.15, 0));
      list.push({ at, dir: d, face: new THREE.Vector3(side * 0.3, 0.5, 1), size: between(30, 40) * (1 - 0.3 * t) });
    }
  }
  g.add(leaves(leafGeometry(lance(), 0.25, 0.08, 0.3), leafMat, list, [0.8, 1.05]));
  return g;
}

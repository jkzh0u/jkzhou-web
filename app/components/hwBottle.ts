import * as THREE from "three";
import { loadMark } from "./marks";
import { canvasTexture, caustic, loft, printLine, type Section } from "./swyBottle";
import { turned } from "./nsBottle";

/* ------------------------------------------------------------------
   A 100 ml bottle of Rasasi Hawas Ice. Everything below is in millimetres.
   X = width, Y = up (the base sits on y = 0), Z = depth (the print is on +Z)

   The outline is measured row by row from a straight-on product shot; the size comes from photos of
   the bottle lying on a 1-inch cutting mat:
   - a glass slab 124 mm tall, 96 wide and 40 deep, its front outline taken from the owner's vector
     drawing: a gently domed top, rounded shoulders, sides that bow out a little and big corners at the foot
   - a hollow set in 6 mm at the sides, 7 under the top and over a 12 mm base, so the front shows a
     glass frame that reads darker round the edges
   - the glass is coloured a clear mid blue, deepest at the top and paler in the thick base; the juice
     is clear
   - a white tapered cap with four braided cords wound round its top
   - the Hawas logo, the type and the maker's logo printed in white on the front
------------------------------------------------------------------- */

const W = 96, D = 40, H = 124, BASE = 16;
const CAP = { low: 16, high: 17.4, h: 36 };
export const HW = { w: W, d: D, top: H + CAP.h + 1.5 };
const SANS = '"Avenir Next", Futura, "Century Gothic", "Trebuchet MS", Arial, sans-serif';

// a braided cord: rows of chevrons, each strand a rounded ridge with a dark groove either side.
// `bump` is the height for the bump map, `shade` darkens the grooves in the colour map
const braid = () => {
  const make = (shade: boolean) => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 64;
    const g = c.getContext('2d')!; g.fillStyle = shade ? '#ffffff' : '#000000'; g.fillRect(0, 0, 256, 64);
    // one strand: a slanted lozenge with a soft rounded top
    const strand = (x: number, y: number, dir: number) => {
      g.save(); g.translate(x, y); g.rotate(dir * 0.75); g.scale(1, 0.42);
      const grad = g.createRadialGradient(0, 0, 0, 0, 0, 11);
      if (shade) { grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.75, '#e6e6e6'); grad.addColorStop(1, '#9a9a9a'); }
      else { grad.addColorStop(0, '#ffffff'); grad.addColorStop(0.7, '#a0a0a0'); grad.addColorStop(1, '#000000'); }
      g.fillStyle = grad; g.beginPath(); g.ellipse(0, 0, 11, 11, 0, 0, Math.PI * 2); g.fill(); g.restore();
    };
    for (let x = 0; x <= 256; x += 16) for (let y = -8; y <= 72; y += 16) { strand(x, y, 1); strand(x + 8, y + 8, -1); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(6, 0.5); // big strands: a coarse rope, two rows round each cord
    if (shade) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { bump: make(false), shade: make(true) };
};

// The glass's outline seen from the front, from the owner's vector drawing of it (651 x 839, mirrored
// about x = 325). Its left half, as cubic curves from the top centre round to the bottom corner:
const OUTLINE: [number, number][][] = [
  [[325, 0], [291.4, 0], [200.7, 1.6], [107.5, 8]],
  [[107.5, 8], [64, 11], [22.9, 38.2], [21, 106]],
  [[21, 106], [13.7, 154.3], [-0.77, 265.9], [0.03, 325.5]],
  [[0.03, 325.5], [0.83, 385.1], [0.37, 455], [0.03, 482.5]],
  [[0.03, 482.5], [5.2, 552.3], [10.4, 622.2], [15.5, 692]],
  [[15.5, 692], [18.7, 737.8], [50.4, 831.4], [152, 839]],
];
// [height above the foot, full width] in mm, foot to top
const PROFILE: [number, number][] = (() => {
  const p: [number, number][] = [];
  for (const [a, b, c, d] of OUTLINE) for (let i = 0; i <= 24; i++) {
    const t = i / 24, u = 1 - t;
    const x = u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0];
    const y = u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1];
    p.push([((839 - y) / 839) * H, ((325 - x) / 325) * W]);
  }
  p.sort((m, n) => m[0] - n[0]);
  return p.filter((q, i) => i === 0 || q[0] - p[i - 1][0] > 1e-3);
})();
// A skin through those widths. Where the front view rounds over at the shoulders and foot, the depth
// rounds over with it, so the edges stay pillowed all the way round
const shell = (inset: number, y0: number, y1: number, depthInset: number) => {
  const widthAt = (y: number) => {
    for (let i = 1; i < PROFILE.length; i++) if (y <= PROFILE[i][0]) {
      const [ya, wa] = PROFILE[i - 1], [yb, wb] = PROFILE[i]; return wa + ((wb - wa) * (y - ya)) / (yb - ya);
    }
    return PROFILE[PROFILE.length - 1][1];
  };
  const s: Section[] = [], ys: number[] = [];
  for (let y = y0; y <= y1 + 1e-6; y += 1) ys.push(Math.min(y, y1));
  for (const y of ys) {
    // the hollow's own ends round over within 4 mm, so it doesn't run to a point
    const e = Math.min(y - y0, y1 - y), end = inset > 0 ? Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - e / 4) ** 2)) : 1;
    const w = Math.max(6, (widthAt(y) - 2 * inset) * (0.55 + 0.45 * end));
    const d = Math.max(6, Math.min(D - 2 * depthInset, D - 2 * depthInset - (W - 2 * inset - w) * 0.1));
    s.push({ w, d, r: Math.min(2.5, d / 2 - 0.2, w / 2 - 0.2), y });
  }
  return loft(s);
};
// colours each vertex by height, from `foot` at y0 to `head` at y1
const tintByHeight = (g: THREE.BufferGeometry, y0: number, y1: number, foot: number, head: number) => {
  const pos = g.attributes.position as THREE.BufferAttribute, cols: number[] = [];
  const a = new THREE.Color(foot), b = new THREE.Color(head), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const t = Math.min(1, Math.max(0, (pos.getY(i) - y0) / (y1 - y0)));
    c.copy(a).lerp(b, Math.pow(t, 0.7)); cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  return g;
};

export function buildHawasIce() {
  const bottle = new THREE.Group();
  bottle.name = 'Hawas Ice';

  const m = {
    // the glass's colour comes from its vertices: lilac grey at the top, blue at the foot
    // the glass's colour comes from its vertices, violet up top and blue at the foot, and it deepens
    // where the glass is thick, so the edges and the base read darkest
    glass: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0, transmission: 1, ior: 1.52,
      thickness: 14, dispersion: 2.5, envMapIntensity: 1.3, depthWrite: false,
      attenuationColor: new THREE.Color(0x5f86c4), attenuationDistance: 0.07 }),
    skin: new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.05, envMapIntensity: 1.1,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    // the juice is clear; like the other bottles it carries a light version of the glass's colour, to
    // stand in for the tinted walls this renderer cannot show through it
    liquid: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0, transmission: 1, ior: 1.36,
      thickness: 22, envMapIntensity: 0.2 }),
    // matte white plastic; transparent keeps it out of the glass's refraction pass
    cap: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, clearcoat: 0.2, transparent: true, emissive: 0xe8ecf0, emissiveIntensity: 0.35 }),
    cord: new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.75, transparent: true, emissive: 0xe4e8ee, emissiveIntensity: 0.35 }),
  };
  { const b = braid(); m.cord.bumpMap = b.bump; m.cord.map = b.shade; m.cord.bumpScale = 6; }
  Object.entries(m).forEach(([k, mat]) => { mat.name = k; });

  const add = (geom: THREE.BufferGeometry, mat: THREE.Material, name: string, order = 0) => {
    const mesh = new THREE.Mesh(geom, mat); mesh.name = name; mesh.renderOrder = order; bottle.add(mesh); return mesh;
  };

  /* ---------- glass and juice ---------- */
  // blue at the foot, fading to clear at the top
  const glass = tintByHeight(shell(0, 0, H, 0), 0, H, 0x2a5ea8, 0xc2d4ee);
  add(glass, m.glass, 'Bottle glass', 1);
  add(glass.clone(), m.skin, 'Glass reflections', 6);
  add(tintByHeight(shell(6, BASE, H - 7, 5), BASE, H - 7, 0x3a6cb4, 0xccd6ee), // nearly the glass's own colours, so glass and juice read as one piece; a hint of lilac up top
    m.liquid, 'Liquid', 2);

  /* ---------- cap ---------- */
  {
    const { low, high, h } = CAP, y0 = H + 0.5;
    add(turned([[low, y0], [high, y0 + h - 1.5], [high - 1.5, y0 + h]]), m.cap, 'Cap');
    // three braided cords wound round its top, the lowest a little lower
    for (const [k, y] of [[0, h - 3.6], [1, h - 7.9], [2, h - 12.2], [3, h - 16.5]] as const) {
      const cord = add(new THREE.TorusGeometry(19, 2.2, 16, 72), m.cord, `Cord ${k + 1}`);
      cord.rotation.x = Math.PI / 2; cord.position.y = y0 + y;
    }
    // the cord's end drops down the back of the cap in a loose loop
    const rr = (t: number) => low + (high - low) * t + 1.4;
    const pts = [[-0.9, 0.52], [-0.45, 0.36], [0.05, 0.22], [0.35, 0.3], [0.2, 0.46], [-0.05, 0.36], [0.5, 0.2], [0.9, 0.3]]
      // round the back of the cap
      .map(([ang, t]) => new THREE.Vector3(Math.sin(ang + Math.PI) * rr(t), y0 + h * t, Math.cos(ang + Math.PI) * rr(t)));
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 64, 1.1, 10), m.cord, 'Cord loop');
  }

  /* ---------- print on the front ---------- */
  {
    // the Hawas logo (its Arabic name over HAWAS) up top, then the type, and the maker's logo near the foot,
    // all in white. Both logos are the owner's own image files, recoloured to white ink and trimmed
    const PW = 44, PH = 90;
    const draw = (g: CanvasRenderingContext2D, logo?: HTMLCanvasElement, maker?: HTMLCanvasElement) => {
      g.clearRect(0, 0, PW, PH);
      g.fillStyle = 'rgba(255,255,255,0.92)';
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      const fit = (img: HTMLCanvasElement, w: number, h: number, y: number) => {
        const k = Math.min(w / img.width, h / img.height);
        g.drawImage(img, PW / 2 - (img.width * k) / 2, y, img.width * k, img.height * k);
      };
      if (logo) fit(logo, 30, 15.5, 18.5); else printLine(g, 'HAWAS', SANS, '500', 4.6, 30, PW / 2, 34);
      printLine(g, 'For Him', SANS, '500', 2.2, 12, PW / 2, 39.5);
      printLine(g, 'ICE', SANS, '600', 3.4, 12.5, PW / 2, 48.5);
      if (maker) fit(maker, 11.5, 5, 82);
    };
    let ctx: CanvasRenderingContext2D | undefined;
    const tex = canvasTexture(PW, PH, 96, (g) => { ctx = g; draw(g); });
    // ink: how far each pixel is from the image's ground (light for the maker's logo, dark for the Hawas one)
    const whiten = (img: HTMLImageElement, inkIsDark: boolean) => {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let i = 0; i < d.length; i += 4) {
        // a hard but anti-aliased edge: the source images are soft, so a narrow ramp keeps the strokes crisp
        const lum = (d[i] + d[i + 1] + d[i + 2]) / 3, v = inkIsDark ? 255 - lum : lum, ink = Math.min(255, Math.max(0, (v - 95) * 6));
        d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = ink;
        if (ink > 60) { const p = i / 4, x = p % c.width, y = Math.floor(p / c.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      g.putImageData(px, 0, 0);
      const t = document.createElement('canvas'); t.width = Math.max(1, x1 - x0 + 1); t.height = Math.max(1, y1 - y0 + 1);
      t.getContext('2d')!.drawImage(c, x0, y0, t.width, t.height, 0, 0, t.width, t.height);
      return t;
    };
    Promise.all([loadMark('/hw-logo.png'), loadMark('/hw-rasasi.png')]).then(([logo, maker]) => {
      if (!ctx) return;
      draw(ctx, whiten(logo, false), whiten(maker, true)); tex.needsUpdate = true;
      (bottle.userData.onChange as (() => void) | undefined)?.();
    }).catch(() => {});
    const print = add(new THREE.PlaneGeometry(PW, PH), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), 'Print', 7);
    // the print was laid out for a 110 mm bottle; it grows with the glass
    const k = H / 110; print.scale.set(k, k, 1);
    print.position.set(0, H - 8 * k - (PH * k) / 2, D / 2 + 0.1);
  }

  /* ---------- the maker's logo, embossed in the cap's top ---------- */
  {
    const r = CAP.high - 2, EW = 2 * r;
    let ectx: CanvasRenderingContext2D | undefined;
    // a height map: the logo's ink raised out of the flat top
    // engraved: the top is the high ground (white) and the logo is cut into it (black)
    const bump = canvasTexture(EW, EW, 32, (g) => { ectx = g; g.fillStyle = '#fff'; g.fillRect(0, 0, EW, EW); });
    bump.colorSpace = THREE.NoColorSpace;
    // the cut's floor is shaded too, so the engraving reads even in flat light
    const shade = canvasTexture(EW, EW, 32, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, EW, EW); });
    const topMat = m.cap.clone(); topMat.bumpMap = bump; topMat.bumpScale = 10; topMat.map = shade; topMat.emissiveIntensity = 0.15;
    const top = add(new THREE.CircleGeometry(r, 64), topMat, 'Cap top', 8);
    top.rotation.x = -Math.PI / 2; top.position.y = H + 0.5 + CAP.h + 0.02;
    const place = (img: HTMLImageElement) => {
      if (!ectx) return;
      // dark ink on a light ground becomes white on black, trimmed and fitted across the top
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const g = c.getContext('2d')!; g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height), d = px.data;
      let x0 = c.width, y0 = c.height, x1 = 0, y1 = 0;
      for (let i = 0; i < d.length; i += 4) {
        const v = 255 - (d[i] + d[i + 1] + d[i + 2]) / 3, ink = Math.min(255, Math.max(0, (v - 95) * 6));
        d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = ink;
        if (ink > 60) { const q = i / 4, x = q % c.width, y = Math.floor(q / c.width); x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
      }
      g.putImageData(px, 0, 0);
      const w = x1 - x0 + 1, h = y1 - y0 + 1, k = Math.min((EW * 0.72) / w, (EW * 0.5) / h);
      // black ink for the bump (the cut) and a grey copy for the shading inside it
      const dark = document.createElement('canvas'); dark.width = c.width; dark.height = c.height;
      const dg = dark.getContext('2d')!; dg.drawImage(c, 0, 0); dg.globalCompositeOperation = 'source-in';
      dg.fillStyle = '#000'; dg.fillRect(0, 0, c.width, c.height);
      const at = [x0, y0, w, h, EW / 2 - (w * k) / 2, EW / 2 - (h * k) / 2, w * k, h * k] as const;
      ectx.filter = 'blur(0.5px)'; ectx.imageSmoothingQuality = 'high'; ectx.drawImage(dark, ...at);
      const sg = (shade.image as HTMLCanvasElement).getContext('2d')!;
      sg.globalAlpha = 0.45; sg.filter = 'blur(0.4px)'; sg.drawImage(dark, ...at);
      bump.needsUpdate = true; shade.needsUpdate = true;
      (bottle.userData.onChange as (() => void) | undefined)?.();
    };
    // the Arabic logo, until the owner's script logo is saved in /public and named here instead
    loadMark('/hw-rasasi.png').then(place).catch(() => {});
  }

  bottle.userData.parts = [
    { name: 'Glass', at: [W / 2, 50, 0] },
    { name: 'Cap', at: [0, HW.top, 0] },
  ];
  bottle.add(caustic(130, 90, [120, 160, 240], [210, 225, 255], 14));
  return bottle;
}

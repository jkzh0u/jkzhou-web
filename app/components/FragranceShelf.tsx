"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { buildBottle } from "./swyBottle";
import { buildJoMalone } from "./jmBottle";
import { buildLiquidBrun } from "./lbBottle";
import { buildNonStop } from "./nsBottle";
import { buildPsycho } from "./psBottle";
import { buildMykonos } from "./myBottle";
import { buildHawasIce } from "./hwBottle";
import { buildAsadBourbon } from "./abBottle";
import { marksReady } from "./marks";
import { disposeScene, studio } from "./SwyViewer";
import { COLLECTION, type Fragrance } from "./fragranceCollection";
import { oliveVase, pothos } from "./shelfProps";

/* ------------------------------------------------------------------
   Floating ledges staggered down a white wall, holding the collection, filling the screen. It is
   one 3D scene, so the bottles' glass bends what is behind it. Clicking a bottle flies
   the camera in to it and slides its notes in beside it; dragging then orbits it and scrolling zooms.
   Everything is in millimetres: X across, Y up (the lowest ledge's top is y = 0), Z out of the wall.
------------------------------------------------------------------- */

type Id = Fragrance["id"];
// Two floating ledges, staggered down the wall: x is each one's centre, y its top
const LEDGES = [{ x: -190, y: 240 }, { x: 70, y: 0 }];
const LEDGE = { w: 420, h: 40, d: 190 };
const DEPTH = LEDGE.d, BACK = -12;
// For now every bottle stands on the top ledge, spaced along it; past four they spill onto the next
const PER_LEDGE = Math.max(2, Math.min(5, COLLECTION.length));
const SLOTS = Array.from({ length: PER_LEDGE }, (_, i) => (i - (PER_LEDGE - 1) / 2) * (PER_LEDGE > 2 ? 90 : 170));
const HEIGHT: Record<Id, number> = { jm: 143, swy: 121, lb: 147, ns: 148, ps: 156, my: 107, hw: 161, ab: 150 };
const TURN: Record<Id, number> = { jm: 0.32, swy: -0.28, lb: 0.18, ns: 0, ps: 0.22, my: 0, hw: -0.2, ab: -0.15 };
const SPOTS = Object.fromEntries(COLLECTION.map((f, i) => {
  const row = Math.floor(i / PER_LEDGE), ledge = LEDGES[row % LEDGES.length];
  // the lower ledge has the plants at its ends, so its bottles stand in the gap between them
  const lower = COLLECTION.length - PER_LEDGE, k = i % PER_LEDGE;
  const x = row === 0 ? SLOTS[k] : lower === 1 ? 10 : -40 + (k / (lower - 1)) * 100;
  return [f.id, { row, x: ledge.x + x, y: ledge.y, turn: TURN[f.id], height: HEIGHT[f.id] }];
})) as Record<Id, { row: number; x: number; y: number; turn: number; height: number }>;
const BOTTLE_Z = BACK + DEPTH / 2 + 10;
// what the camera keeps in view from the home position, in metres
const VIEW = { halfW: 0.56, halfH: 0.36, x: -0.06, y: 0.2 };
// on narrow screens the lower ledge slides under the top one (LOWER_SHIFT, mm) and the view tightens to their width
const VIEW_NARROW = { halfW: 0.25, halfH: 0.36, x: -0.19, y: 0.06 };
const LOWER_SHIFT = { x: -260, y: -40 };
const FLY_MS = 950;

let seed = 11;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const canvas2d = (w: number, h: number, draw: (g: CanvasRenderingContext2D) => void, repeat?: [number, number]) => {
  const c = document.createElement("canvas");
  c.width = w; c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
};

// Dark walnut, its grain running along the ledge: long wavering bands of brown, darker late wood,
// a few cathedral arches, and fine open pores
const walnut = () => canvas2d(2048, 512, (g) => {
  const W = 2048, H = 512;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#3b2417"); base.addColorStop(0.5, "#4a2e1c"); base.addColorStop(1, "#3a2316");
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  // growth lines: each a wavy stroke across the board
  for (let i = 0; i < 140; i++) {
    const y0 = rand() * H, amp = 3 + rand() * 14, freq = 0.002 + rand() * 0.004, phase = rand() * 6.28;
    const dark = rand() < 0.6, a = 0.08 + rand() * 0.22;
    g.strokeStyle = dark ? `rgba(22,12,7,${a})` : `rgba(120,78,48,${a * 0.7})`;
    g.lineWidth = 0.6 + rand() * (dark ? 3.5 : 2);
    g.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase * 2) * amp * 0.25;
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
  }
  // two cathedral arches, where the cut ran across the rings
  for (const cx of [W * 0.3, W * 0.74]) {
    for (let k = 0; k < 9; k++) {
      const r = 40 + k * 26;
      g.strokeStyle = `rgba(20,11,6,${0.12 + rand() * 0.12})`; g.lineWidth = 1 + rand() * 2.5;
      g.beginPath(); g.ellipse(cx + (rand() - 0.5) * 30, H * 0.55, r * 3.2, r * 0.55, 0, Math.PI * 1.05, Math.PI * 1.95); g.stroke();
    }
  }
  // pores: tiny dark dashes along the grain
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(15,8,4,${0.15 + rand() * 0.3})`;
    g.fillRect(rand() * W, rand() * H, 2 + rand() * 6, 0.8);
  }
});

// The raw, bark-stripped face of a live edge: pale sapwood, mottled grey and tan, darker where it
// meets the heartwood at the top and bottom
const liveEdge = () => canvas2d(2048, 128, (g) => {
  const W = 2048, H = 128;
  const base = g.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, "#432918"); base.addColorStop(0.22, "#6e4c32"); base.addColorStop(0.5, "#94714f");
  base.addColorStop(0.78, "#6e4c32"); base.addColorStop(1, "#3e2616");
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 260; i++) { // soft lighter and darker drifts in the sapwood
    const light = rand() < 0.5;
    g.fillStyle = light ? `rgba(190,160,124,${0.04 + rand() * 0.08})` : `rgba(60,38,22,${0.05 + rand() * 0.1})`;
    g.beginPath(); g.ellipse(rand() * W, 25 + rand() * (H - 50), 40 + rand() * 160, 4 + rand() * 10, 0, 0, 7); g.fill();
  }
  for (let i = 0; i < 220; i++) { // long fibres running along the edge
    g.strokeStyle = `rgba(52,32,19,${0.06 + rand() * 0.16})`; g.lineWidth = 0.5 + rand() * 1.2;
    const y = 10 + rand() * (H - 20), x = rand() * W, len = 120 + rand() * 500;
    g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + len / 3, y + (rand() - 0.5) * 6, x + len * 0.66, y + (rand() - 0.5) * 6, x + len, y + (rand() - 0.5) * 4); g.stroke();
  }
});
// End grain: dark, with the growth rings as wide arcs
const endGrain = () => canvas2d(512, 128, (g) => {
  g.fillStyle = "#3d2617"; g.fillRect(0, 0, 512, 128);
  for (let r = 30; r < 900; r += 6 + rand() * 10) {
    g.strokeStyle = `rgba(20,11,6,${0.2 + rand() * 0.3})`; g.lineWidth = 1 + rand() * 2;
    g.beginPath(); g.arc(-260, 360, r, 0, 7); g.stroke();
  }
});

// A slab whose top and underside are sawn flat but whose front is the tree's own edge: it wanders
// in and out along the length, rounds over from the top and tucks back underneath. Built along X
// (centred), Z out from the wall, Y down from the top at 0.
function liveEdgeSlab(w: number, t: number, d: number, k: number) {
  const N = 160, M = 12;
  const front = (x: number) => d - 10 + 7 * Math.sin(x * 0.011 + k) + 4 * Math.sin(x * 0.029 + k * 2.3) + 2 * Math.sin(x * 0.073 + k * 0.7);
  const tuck = (x: number) => 11 + 5 * Math.sin(x * 0.017 + k * 1.7) + 2 * Math.sin(x * 0.05 + k);
  const swell = (x: number) => 3.5 + 2 * Math.sin(x * 0.023 + k * 3.1);
  // the edge's cross-section at x, from where it leaves the top to where it meets the underside
  // the sawn ends are eased over: within R of each end the outline shrinks on a quarter circle
  const R = 7;
  const ease = (x: number) => { const e = Math.min(R, w / 2 - Math.abs(x)); return R - Math.sqrt(Math.max(0, R * R - (R - e) * (R - e))); };
  const edgeAt = (x: number) => Array.from({ length: M }, (_, j) => {
    const s = j / (M - 1), o = ease(x);
    return [front(x) - o - tuck(x) * Math.pow(s, 1.5) + swell(x) * Math.sin(Math.PI * s), -o - (t - 2 * o) * s] as [number, number];
  });
  // stations crowd toward the ends so the rounding stays smooth
  const ends = Array.from({ length: 9 }, (_, i) => R * (1 - Math.cos((i / 8) * Math.PI / 2)));
  const xs = [...ends.map((e) => -w / 2 + e), ...Array.from({ length: N - 1 }, (_, i) => -w / 2 + R + ((w - 2 * R) * (i + 1)) / N), ...ends.reverse().map((e) => w / 2 - e)];
  const sheet = (rows: (x: number) => [number, number][], uv: (x: number, z: number, y: number, j: number, n: number) => [number, number]) => {
    const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
    let n = 0;
    xs.forEach((x) => {
      const r = rows(x); n = r.length;
      r.forEach(([z, y], j) => { pos.push(x, y, z); uvs.push(...uv(x, z, y, j, r.length)); });
    });
    for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < n - 1; j++) {
      const a = i * n + j, b = a + n;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  };
  const u = (x: number) => (x + w / 2) / w;
  const topFace = sheet((x) => [[0, -ease(x)], [front(x) - ease(x), -ease(x)]], (x, z) => [u(x), z / d]);
  const under = sheet((x) => [[front(x) - ease(x) - tuck(x), -t + ease(x)], [0, -t + ease(x)]], (x, z) => [u(x) * 0.97 + 0.02, 0.5 + z / (2 * d)]);
  const flat = mergeGeometries([topFace, under]);
  const edge = sheet(edgeAt, (x, _z, _y, j, n) => [u(x), 1 - j / (n - 1)]);
  // the two sawn ends, each a flat outline of the cross-section
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [];
  for (const x of [-w / 2, w / 2]) {
    const ring = [[0, -ease(x)] as [number, number], ...edgeAt(x), [0, -t + ease(x)] as [number, number]];
    const base = pos.length / 3;
    ring.forEach(([z, y]) => { pos.push(x, y, z); uvs.push(z / d, -y / t); });
    THREE.ShapeUtils.triangulateShape(ring.map(([z, y]) => new THREE.Vector2(z, y)), []).forEach((tri) => idx.push(...tri.map((v) => v + base)));
  }
  const caps = new THREE.BufferGeometry();
  caps.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  caps.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  caps.setIndex(idx); caps.computeVertexNormals();
  return { flat, edge, caps };
}

function buildShelf() {
  const root = new THREE.Group();


  // only the shadows of the shelf land on the page behind it
  const catcher = new THREE.Mesh(new THREE.PlaneGeometry(3000, 2000), new THREE.ShadowMaterial({ opacity: 0.06 }));
  catcher.position.set(0, 250, BACK);
  catcher.receiveShadow = true;
  root.add(catcher);

  /* ---------- the ledges: live-edge walnut slabs ---------- */
  const top = new THREE.MeshPhysicalMaterial({ map: walnut(), roughness: 0.5, clearcoat: 0.35, clearcoatRoughness: 0.4, side: THREE.DoubleSide });
  const raw = new THREE.MeshStandardMaterial({ map: liveEdge(), roughness: 0.75, side: THREE.DoubleSide });
  const ends = new THREE.MeshStandardMaterial({ map: endGrain(), roughness: 0.6, side: THREE.DoubleSide });
  // the lower ledge and its plants share a group, so a narrow layout can move them as one
  const lower = new THREE.Group();
  lower.name = "lower";
  root.add(lower);
  LEDGES.forEach(({ x, y }, i) => {
    const slab = liveEdgeSlab(LEDGE.w, LEDGE.h, LEDGE.d, 1.3 + i * 2.1);
    const meshes = [new THREE.Mesh(slab.flat, top), new THREE.Mesh(slab.edge, raw), new THREE.Mesh(slab.caps, ends)];
    // they cast onto the wall but take no shadow themselves, which the soft shadow map smears over their faces
    meshes.forEach((m) => { m.castShadow = true; m.position.set(x, y, BACK); (i === 1 ? lower : root).add(m); });
  });

  /* ---------- plants and stoneware ---------- */
  const on = (g: THREE.Object3D, ledge: number, x: number, z: number, turn = 0) => {
    g.position.set(LEDGES[ledge].x + x, LEDGES[ledge].y, BACK + z);
    g.rotation.y = turn;
    (ledge === 1 ? lower : root).add(g);
  };
  // the pothos sits low enough to tuck under the top ledge; the olive stands clear of it at the far end
  on(pothos(LEDGE.d - 112), 1, -150, 102);
  on(oliveVase(), 1, 158, 88, 0.3);
  return root;
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export default function FragranceShelf() {
  const mountRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef<HTMLParagraphElement>(null);
  const [selected, setSelected] = useState<Id | null>(null);
  const [hovered, setHovered] = useState<Id | null>(null);
  const selectedRef = useRef<Id | null>(null);
  const flyRef = useRef<(id: Id | null) => void>(() => {});

  const choose = useCallback((id: Id | null) => {
    selectedRef.current = id;
    setSelected(id);
    flyRef.current(id);
    history.replaceState(null, "", id ? `#${id}` : location.pathname + location.search);
  }, []);

  // a link to /fragrances#swy opens that bottle; Escape goes back to the shelf
  useEffect(() => {
    const sync = () => {
      const id = location.hash.slice(1);
      if (COLLECTION.some((f) => f.id === id) && id !== selectedRef.current) choose(id as Id);
    };
    const timer = window.setTimeout(sync, 400);
    window.addEventListener("hashchange", sync);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && selectedRef.current) choose(null); };
    window.addEventListener("keydown", onKey);
    return () => { clearTimeout(timer); window.removeEventListener("hashchange", sync); window.removeEventListener("keydown", onKey); };
  }, [choose]);

  useEffect(() => {
    const mount = mountRef.current, fallback = fallbackRef.current;
    if (!mount || !fallback) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      fallback.textContent = "This 3D shelf needs WebGL, which this browser has switched off.";
      return;
    }
    // render above screen resolution (1.5x, up to 3x) so labels and bottle edges stay crisp; the scene is light enough
    renderer.setPixelRatio(Math.min((window.devicePixelRatio || 1) * 1.5, 3));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.VSMShadowMap;
    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full touch-none outline-none opacity-0 transition-opacity duration-500";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", "A steel shelf holding the fragrance collection");
    mount.appendChild(canvas);
    fallback.hidden = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xffffff);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const set = studio();
    const environment = pmrem.fromScene(set, 0.04);
    disposeScene(set);
    pmrem.dispose();
    scene.environment = environment.texture;
    scene.environmentIntensity = 1;

    const key = new THREE.DirectionalLight(0xffffff, 1.2);
    key.position.set(-0.2, 0.95, 1.7);
    key.target.position.set(-0.15, 0.25, 0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.left = key.shadow.camera.bottom = -0.9;
    key.shadow.camera.right = key.shadow.camera.top = 0.9;
    key.shadow.camera.near = 0.1; key.shadow.camera.far = 3;
    key.shadow.radius = 10; key.shadow.blurSamples = 20; key.shadow.bias = -0.0002; key.shadow.normalBias = 0.002;
    scene.add(key, key.target);
    scene.add(new THREE.HemisphereLight(0xffffff, 0xb0b0b0, 0.9));
    // the single-bottle viewer's lights, so the glass, liquid and print read the same on the shelf;
    // the two behind come in from just under level, so they never light the ledges' tops
    const fill = new THREE.DirectionalLight(0xffffff, 1.6); fill.position.set(0.5, 0.9, 0.8);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.7); rim.position.set(-0.7, -0.04, -0.8);
    const warm = new THREE.DirectionalLight(0xffb066, 0.9); warm.position.set(0.2, -0.04, -1);
    scene.add(fill, rim, warm);

    const world = new THREE.Group();
    world.scale.setScalar(0.001);
    scene.add(world);
    const shelf = buildShelf();
    world.add(shelf);
    // When a bottle is chosen the shelf fades away and leaves it on its own
    const shelfMaterials = new Map<THREE.Material, number>();
    shelf.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      const m = o.material as THREE.Material;
      if (!shelfMaterials.has(m)) shelfMaterials.set(m, m.opacity);
    });
    const focus = { value: 0, goal: 0 };
    // A soft contact shadow under each bottle, which stays when the shelf fades
    const blob = (() => {
      const c = document.createElement("canvas"); c.width = c.height = 128;
      const g = c.getContext("2d")!, grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
      grad.addColorStop(0, "rgba(0,0,0,0.6)"); grad.addColorStop(0.5, "rgba(0,0,0,0.18)"); grad.addColorStop(1, "rgba(0,0,0,0)");
      g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
      return new THREE.CanvasTexture(c);
    })();

    let needsRender = true, ready = false, gone = false;
    const bottles = COLLECTION.map((f) => {
      const bottle = ({ swy: buildBottle, jm: buildJoMalone, lb: buildLiquidBrun, ns: buildNonStop, ps: buildPsycho, my: buildMykonos, hw: buildHawasIce, ab: buildAsadBourbon })[f.id]({ mark: f.mark });
      const spot = SPOTS[f.id];
      bottle.position.set(spot.x, spot.y, BOTTLE_Z);
      bottle.rotation.y = spot.turn;
      Object.assign(bottle.userData, { id: f.id, lift: 0, turn: spot.turn, goalTurn: spot.turn, onChange: () => { needsRender = true; } });
      world.add(bottle);
      const contact = new THREE.Mesh(new THREE.PlaneGeometry(130, 90),
        new THREE.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: 0.5, toneMapped: false }));
      contact.rotation.x = -Math.PI / 2;
      contact.position.set(spot.x, spot.y + 0.3, BOTTLE_Z);
      contact.renderOrder = -1;
      world.add(contact);
      bottle.userData.contact = contact;
      return bottle;
    });
    const bottleOf = (id: Id) => bottles.find((b) => b.userData.id === id)!;

    /* ---------- camera: the whole shelf, or flown in to one bottle ---------- */
    const camera = new THREE.PerspectiveCamera(30, 1, 0.02, 10);
    const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
    type Shot = typeof cam;
    let fly: { from: Shot; to: Shot; t: number } | null = null;
    let subject: Id | null = null; // the bottle that stands alone, kept until the flight back is well under way
    // A flight swings round what it looks at instead of cutting straight across, which after
    // orbiting would take the camera through the bottle. The swing finishes before the pull-back does.
    const arc = { a: new THREE.Spherical(), b: new THREE.Spherical(), v: new THREE.Vector3() };
    const along = (from: Shot, to: Shot, k: number) => {
      const e = ease(k), swing = ease(Math.min(1, k * 1.5));
      arc.a.setFromVector3(arc.v.subVectors(from.pos, from.look));
      arc.b.setFromVector3(arc.v.subVectors(to.pos, to.look));
      const turn = Math.atan2(Math.sin(arc.b.theta - arc.a.theta), Math.cos(arc.b.theta - arc.a.theta)); // the short way round
      arc.a.radius += (arc.b.radius - arc.a.radius) * e;
      arc.a.phi += (arc.b.phi - arc.a.phi) * swing;
      arc.a.theta += turn * swing;
      cam.look.lerpVectors(from.look, to.look, e);
      cam.pos.setFromSpherical(arc.a).add(cam.look);
    };
    const wide = () => (mount.clientWidth || 1) >= 768;
    // where a bottle stands now: those on the lower ledge move with it on narrow screens
    const spotOf = (id: Id) => {
      const s = SPOTS[id], moved = s.row % LEDGES.length === 1 && !wide();
      return moved ? { ...s, x: s.x + LOWER_SHIFT.x, y: s.y + LOWER_SHIFT.y } : s;
    };
    const goal = (id: Id | null): Shot => {
      const t = Math.tan((camera.fov * Math.PI) / 360);
      if (!id) {
        const v = wide() ? VIEW : VIEW_NARROW;
        const d = Math.max(v.halfH / t, v.halfW / (t * camera.aspect));
        return { pos: new THREE.Vector3(v.x, v.y + 0.015, d), look: new THREE.Vector3(v.x, v.y, 0) };
      }
      // close up on the bottle; the view offset (see frame) slides it into the space the panel leaves
      const spot = spotOf(id), h = spot.height / 1000;
      const look = new THREE.Vector3(spot.x / 1000, (spot.y + spot.height / 2) / 1000, BOTTLE_Z / 1000);
      const d = wide()
        ? Math.max(h / (1.7 * t), 0.06 / (t * camera.aspect * 0.3))
        : Math.max(h / (0.72 * t), 0.06 / (t * camera.aspect * 0.45)); // as big as fits with its shadow above the sheet
      return { pos: new THREE.Vector3(look.x, look.y + 0.012, look.z + d), look };
    };
    const place = (c: Shot) => { camera.position.copy(c.pos); camera.lookAt(c.look); };
    // Shift the picture so the focused bottle sits left of the side panel (or above the sheet),
    // while the camera still aims at it, so orbiting turns around the bottle itself
    let shift = -1;
    const frame = (f: number) => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      const key = f * (wide() ? 1 : 2);
      if (key === shift) return;
      shift = key;
      if (f === 0) camera.clearViewOffset();
      else if (wide()) camera.setViewOffset(w, h, 0.2 * w * f, 0, w, h);
      else camera.setViewOffset(w, h, 0, 0.26 * h * f, w, h);
    };
    // Once flown in, the bottle can be orbited and zoomed
    const controls = new OrbitControls(camera, canvas);
    controls.enabled = false;
    controls.enableDamping = true; controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.7; controls.zoomSpeed = 0.8;
    controls.minPolarAngle = 0.2; controls.maxPolarAngle = Math.PI * 0.53;
    controls.addEventListener("change", () => { needsRender = true; });
    const settle = (s: Shot) => {
      controls.target.copy(s.look);
      const d = s.pos.distanceTo(s.look);
      controls.minDistance = d * 0.4; controls.maxDistance = d * 2.2;
      controls.enabled = true;
      controls.update();
    };
    flyRef.current = (id) => {
      const from = controls.enabled
        ? { pos: camera.position.clone(), look: controls.target.clone() }
        : { pos: cam.pos.clone(), look: cam.look.clone() };
      // spend any leftover spin from the last drag, or it would kick in on the next zoom
      controls.enableDamping = false; controls.update(); controls.enableDamping = true;
      controls.enabled = false;
      place(from);
      fly = { from, to: goal(id), t: 0 };
      if (id) subject = id;
      bottles.forEach((b) => { b.userData.goalTurn = b.userData.turn; });
      if (id) bottleOf(id).userData.goalTurn = 0;
      focus.goal = id ? 1 : 0;
      // going straight from one bottle to another: swap which one stands alone
      if (id && focus.value >= 0.4) bottles.forEach((b) => {
        b.visible = b.userData.id === id;
        (b.userData.contact as THREE.Mesh).visible = b.visible;
      });
      needsRender = true;
    };

    const resize = () => {
      const w = mount.clientWidth || 1, h = mount.clientHeight || 1;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const lower = shelf.getObjectByName("lower");
      if (lower) lower.position.set(wide() ? 0 : LOWER_SHIFT.x, wide() ? 0 : LOWER_SHIFT.y, 0);
      bottles.forEach((b) => {
        const spot = spotOf(b.userData.id as Id);
        b.position.set(spot.x, spot.y + (b.userData.lift as number), BOTTLE_Z);
        (b.userData.contact as THREE.Mesh).position.set(spot.x, spot.y + 0.3, BOTTLE_Z);
      });
      shift = -1; frame(ease(focus.value));
      camera.updateProjectionMatrix();
      const g = goal(selectedRef.current);
      if (fly) fly.to = g;
      else if (controls.enabled) settle({ pos: camera.position.clone(), look: g.look });
      else { cam.pos.copy(g.pos); cam.look.copy(g.look); place(cam); }
      needsRender = true;
    };
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);

    /* ---------- pointing, clicking and turning ---------- */
    const ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const hit = (event: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - r.left) / r.width) * 2 - 1, -((event.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(pointer, camera);
      let o: THREE.Object3D | null = ray.intersectObjects(bottles, true)[0]?.object ?? null;
      while (o && !o.userData.id) o = o.parent;
      return (o?.userData.id as Id | undefined) ?? null;
    };
    let hover: Id | null = null;
    let drag: { x: number; y: number; moved: number } | null = null;
    const onDown = (e: PointerEvent) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; };
    const onMove = (e: PointerEvent) => {
      const focused = selectedRef.current;
      if (drag) {
        drag.moved += Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y);
        drag.x = e.clientX; drag.y = e.clientY;
      }
      const id = focused ? null : hit(e);
      canvas.style.cursor = focused ? (drag ? "grabbing" : "grab") : id ? "pointer" : "default";
      if (id === hover) return;
      hover = id; setHovered(id); needsRender = true;
    };
    const onUp = (e: PointerEvent) => {
      const moved = drag?.moved ?? 0;
      drag = null;
      if (moved > 4) return;
      const id = hit(e);
      if (id !== selectedRef.current) choose(id);
    };
    const onLeave = () => { if (!drag) { hover = null; setHovered(null); needsRender = true; } };
    canvas.addEventListener("pointerdown", onDown);
    canvas.addEventListener("pointermove", onMove);
    canvas.addEventListener("pointerup", onUp);
    canvas.addEventListener("pointerleave", onLeave);

    let lastFrame = 0;
    const loop = (now: number) => {
      const dt = lastFrame ? Math.min((now - lastFrame) / 1000, 0.05) : 0;
      lastFrame = now;
      if (focus.value !== focus.goal) {
        const step = dt / (FLY_MS / 1000); // in step with the flight, so the picture doesn't drift sideways
        focus.value = focus.goal > focus.value ? Math.min(focus.goal, focus.value + step) : Math.max(focus.goal, focus.value - step);
        const f = ease(focus.value);
        frame(f);
        camera.updateProjectionMatrix();
        shelfMaterials.forEach((base, m) => {
          const fading = f > 0;
          if (m.transparent !== fading && !(m instanceof THREE.ShadowMaterial)) { m.transparent = fading; m.needsUpdate = true; }
          m.opacity = base * (1 - f);
        });
        shelf.visible = focus.value < 1;
        bottles.forEach((b) => {
          const keep = b.userData.id === subject || focus.value < 0.4;
          b.visible = keep;
          (b.userData.contact as THREE.Mesh).visible = keep;
        });
        needsRender = true;
      }
      if (fly) {
        fly.t += dt * 1000; // frame by frame, so a slow frame can't make it jump
        const k = Math.min(1, fly.t / FLY_MS);
        along(fly.from, fly.to, k);
        place(cam);
        if (k === 1) {
          if (selectedRef.current) settle(fly.to);
          fly = null;
        }
        needsRender = true;
      }
      bottles.forEach((b) => {
        const lift = b.userData.lift as number, want = b.userData.id === hover ? 8 : 0;
        if (Math.abs(want - lift) > 0.05) {
          b.userData.lift = lift + (want - lift) * 0.2;
          b.position.y = spotOf(b.userData.id as Id).y + (b.userData.lift as number);
          needsRender = true;
        }
        const turn = b.userData.goalTurn as number;
        if (Math.abs(turn - b.rotation.y) > 0.002) { b.rotation.y += (turn - b.rotation.y) * 0.08; needsRender = true; }
      });
      if (controls.enabled) controls.update();
      if (!needsRender || !ready) return;
      needsRender = false;
      renderer.render(scene, camera);
    };
    renderer.setAnimationLoop(loop);
    // nothing shows until the logos are printed on, then the finished picture fades in
    marksReady().then(() => {
      if (gone) return;
      ready = needsRender = true;
      canvas.classList.remove("opacity-0");
    });

    return () => {
      gone = true;
      resizeObserver.disconnect();
      renderer.setAnimationLoop(null);
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      flyRef.current = () => {};
      controls.dispose();
      disposeScene(scene);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      fallback.hidden = false;
    };
  }, [choose]);

  const open = COLLECTION.find((f) => f.id === selected);
  return (
    <div className="relative h-svh w-full overflow-hidden">
      <div ref={mountRef} data-lenis-prevent className="absolute inset-0 grid place-items-center">
        <p ref={fallbackRef} className="text-neutral-500">loading the shelf...</p>
      </div>

      <div
        className={`pointer-events-none absolute bottom-6 left-4 transition-opacity duration-500 sm:left-8 ${selected ? "opacity-0" : "opacity-100"}`}
      >
        <h1 className="text-2xl font-medium sm:text-3xl">fragrances</h1>
        <ul className={`mt-2 flex flex-wrap gap-x-5 gap-y-1 text-sm ${selected ? "" : "pointer-events-auto"}`}>
          {COLLECTION.map((f) => (
            <li key={f.id}>
              <button
                type="button"
                onClick={() => choose(f.id)}
                className={`cursor-pointer underline-offset-4 hover:underline ${hovered === f.id ? "underline" : ""}`}
              >
                {f.name} <span className="text-neutral-500">{f.house}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <aside
        aria-hidden={!open}
        data-lenis-prevent
        className={`absolute inset-x-0 bottom-0 z-30 h-[55svh] overflow-y-auto rounded-t-2xl border-neutral-200 bg-white/95 text-neutral-900 backdrop-blur-md md:border-l transition-transform duration-700 ease-[cubic-bezier(0.65,0,0.35,1)] md:inset-y-0 md:right-0 md:left-auto md:h-auto md:w-[42%] md:rounded-none lg:w-[38%] ${open ? "translate-x-0 translate-y-0 shadow-[0_0_40px_rgba(0,0,0,0.08)]" : "translate-y-full md:translate-x-full md:translate-y-0"}`}
      >
        {open && <Panel fragrance={open} onClose={() => choose(null)} />}
      </aside>
    </div>
  );
}

function Stars({ value }: { value: number }) {
  return (
    <span className="flex gap-1" role="img" aria-label={`${value} out of 5 stars`}>
      {[0, 1, 2, 3, 4].map((i) => {
        const fill = Math.max(0, Math.min(1, value - i));
        return (
          <svg key={i} viewBox="0 0 20 20" className="size-5" aria-hidden>
            <defs>
              <linearGradient id={`star-${i}-${fill}`}>
                <stop offset={fill} stopColor="#171717" />
                <stop offset={fill} stopColor="#e5e5e5" />
              </linearGradient>
            </defs>
            <path
              d="M10 1.6l2.6 5.3 5.8.8-4.2 4.1 1 5.8L10 14.9l-5.2 2.7 1-5.8L1.6 7.7l5.8-.8z"
              fill={`url(#star-${i}-${fill})`}
              strokeLinejoin="round"
            />
          </svg>
        );
      })}
    </span>
  );
}

function Meter({ label, value, words }: { label: string; value: number; words: string[] }) {
  return (
    <div>
      <dt className="flex items-baseline justify-between text-xs text-neutral-500">
        {label}
        <span className="font-medium text-neutral-800">{words[value - 1]}</span>
      </dt>
      <dd className="mt-2 flex gap-1" aria-label={`${value} out of 5`}>
        {[1, 2, 3, 4, 5].map((i) => (
          <span
            key={i}
            className={`h-2 flex-1 rounded-sm transition-colors ${i <= value ? "bg-neutral-900" : "bg-neutral-100"}`}
            style={i <= value ? { opacity: 0.35 + (0.65 * i) / 5 } : undefined}
          />
        ))}
      </dd>
    </div>
  );
}

function Panel({ fragrance: f, onClose }: { fragrance: Fragrance; onClose: () => void }) {
  return (
    <div className="flex min-h-full flex-col px-6 pb-6 md:px-10 md:pb-8">
      {/* stays pinned to the top of the panel while the rest scrolls under it */}
      <div className="sticky top-0 z-10 -mx-6 flex items-start justify-between gap-6 border-b border-neutral-100 bg-white px-6 pt-6 pb-4 md:-mx-10 md:px-10 md:pt-16">
        <div>
          <h2 className="text-3xl leading-[1.05] font-medium tracking-tight text-balance sm:text-[2.4rem]">{f.name}</h2>
          <p className="mt-2 text-sm text-neutral-500">
            {f.house}
            <span className="mx-2 text-neutral-300">/</span>
            {f.kind}
            {f.year && (<><span className="mx-2 text-neutral-300">/</span>{f.year}</>)}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="back to the shelf"
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-neutral-200 text-neutral-500 transition-colors hover:border-neutral-900 hover:text-neutral-900"
        >
          <svg viewBox="0 0 16 16" className="size-3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
            <path d="M3 3l10 10M13 3L3 13" />
          </svg>
        </button>
      </div>

      {f.wear && (
        <div className="mt-4 rounded-2xl border border-neutral-200 p-5">
          <div className="flex items-center justify-between gap-4">
            <Stars value={f.wear.rating} />
            <p className="text-sm text-neutral-500">
              <span className="text-lg font-medium text-neutral-900 tabular-nums">{f.wear.rating.toFixed(1)}</span> / 5
            </p>
          </div>
          <dl className="mt-5 grid grid-cols-2 gap-x-6 gap-y-5 border-t border-neutral-100 pt-5 text-sm">
            <div>
              <dt className="text-xs text-neutral-500">season</dt>
              <dd className="mt-1 font-medium text-neutral-800">{f.wear.seasons}</dd>
            </div>
            <div>
              <dt className="text-xs text-neutral-500">when</dt>
              <dd className="mt-1 font-medium text-neutral-800">{f.wear.when}</dd>
            </div>
            <Meter label="projection" value={f.wear.projection} words={["intimate", "soft", "moderate", "strong", "huge"]} />
            <Meter label="longevity" value={f.wear.longevity} words={["fleeting", "short", "moderate", "long", "all day"]} />
          </dl>
        </div>
      )}

      <p className="mt-6 text-[1.05rem] leading-[1.75] text-neutral-700">{f.take}</p>

      <div className="mt-8 rounded-2xl bg-neutral-100/80 px-3 py-5">
        {f.notes.map((group) => (
          <div key={group.label} className="pb-5 last:pb-0">
            <div className="mb-3 flex items-center gap-3 text-[10px] font-medium tracking-[0.2em] text-neutral-500 uppercase">
              <span className="h-px flex-1 bg-neutral-200" />
              {group.label}
              <span className="h-px flex-1 bg-neutral-200" />
            </div>
            <ul className="flex flex-wrap items-start justify-center gap-x-3 gap-y-4">
              {group.items.map((n) => (
                <li key={n.name} className="flex w-16 flex-col items-center gap-1.5 text-center text-xs leading-snug font-medium text-neutral-700">
                  {n.img ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={n.img} alt="" width={48} height={48} loading="lazy" className="size-12 rounded-lg bg-white object-cover shadow-sm ring-1 ring-black/5" />
                  ) : (
                    <span aria-hidden className="flex size-12 items-center justify-center rounded-lg bg-white text-lg text-neutral-400 shadow-sm ring-1 ring-black/5">{n.name[0]}</span>
                  )}
                  {n.name}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div className="mt-auto flex flex-wrap justify-between gap-x-4 gap-y-1 pt-10 text-xs text-neutral-500">
        <span>drag to look around it, scroll to zoom</span>
        <span>
          notes from{" "}
          <a href={f.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-2 hover:text-neutral-700">
            {f.source.name}
          </a>
        </span>
      </div>
    </div>
  );
}

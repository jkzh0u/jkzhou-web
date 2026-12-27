"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { BOTTLE, buildBottle } from "./swyBottle";
import { JM, buildJoMalone } from "./jmBottle";
import { LB, buildLiquidBrun } from "./lbBottle";
import { NS, buildNonStop } from "./nsBottle";
import { PS, buildPsycho } from "./psBottle";
import { MY, buildMykonos } from "./myBottle";
import { HW, buildHawasIce } from "./hwBottle";
import { AB, buildAsadBourbon } from "./abBottle";
import { marksReady } from "./marks";

const SPIN_SECONDS_PER_TURN = 22;
const START_ANGLE = -0.45; // radians, 0 faces the print toward the viewer
const PAGE_COLOUR = 0xffffff;

// What the camera fits around the middle of the bottle, in metres: half its height and half the
// width it sweeps as it spins (both bottles' diagonals are under 0.044 either side), plus a margin
const HALF_WIDTH = 0.058;
const MODELS = {
  swy: { top: BOTTLE.top, margin: 6, build: buildBottle },
  jm: { top: JM.top, margin: 16, build: buildJoMalone },
  lb: { top: LB.top, margin: 14, build: buildLiquidBrun },
  ns: { top: NS.top, margin: 14, build: buildNonStop },
  ps: { top: PS.top, margin: 14, build: buildPsycho },
  my: { top: MY.top, margin: 14, build: buildMykonos },
  hw: { top: HW.top, margin: 14, build: buildHawasIce },
  ab: { top: AB.top, margin: 14, build: buildAsadBourbon },
};


// A product photographer's set for the glass and metal to reflect: a mid grey room, a tall softbox
// strip either side, a softbox overhead and a darker floor. The strips are what put the crisp
// vertical highlights down the glass edges and across the cap.
export function studio() {
  const set = new THREE.Scene();
  // A dome shading smoothly from a dark floor to a lighter ceiling. A flat floor would meet the
  // walls in a hard horizon, which polished parts reflect as a line that never moves.
  const dome = new THREE.SphereGeometry(20, 48, 32), shade: number[] = [];
  const pos = dome.getAttribute("position");
  for (let i = 0; i < pos.count; i++) {
    const t = (pos.getY(i) / 20 + 1) / 2, v = 0.06 + 0.3 * t * t * (3 - 2 * t);
    shade.push(v, v, v);
  }
  dome.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
  set.add(new THREE.Mesh(dome, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  const panel = (w: number, h: number, brightness: number, x: number, y: number, z: number, rx: number, ry: number) => {
    const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    material.color.setScalar(brightness);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(rx, ry, 0);
    set.add(mesh);
  };
  panel(1.4, 7, 2.6, -5, 0.8, 1.2, 0, Math.PI / 2);      // key strip, left
  panel(1.0, 7, 2.2, 5, 0.8, 0.4, 0, -Math.PI / 2);    // fill strip, right
  panel(5, 5, 1.1, 0, 5, 0, Math.PI / 2, 0);           // overhead
  return set;
}

export function disposeScene(scene: THREE.Scene) {
  scene.traverse((object) => {
    if (!(object instanceof THREE.Mesh)) return;
    object.geometry.dispose();
    const materials = [object.material].flat() as THREE.MeshStandardMaterial[];
    for (const material of materials) {
      material.map?.dispose();
      material.dispose();
    }
  });
}

// model: which bottle to show. mark: an image of the maker's mark for its print, e.g. a file in /public.
// size: classes for the viewer's height, in place of the full-page default
export default function SwyViewer({ mark, model = "swy", size }: { mark?: string; model?: keyof typeof MODELS; size?: string }) {
  const stageRef = useRef<HTMLDivElement>(null);
  const mountRef = useRef<HTMLDivElement>(null);
  const fallbackRef = useRef<HTMLParagraphElement>(null);
  const hintRef = useRef<HTMLParagraphElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const mount = mountRef.current;
    const fallback = fallbackRef.current;
    const hint = hintRef.current;
    const toggle = toggleRef.current;
    if (!stage || !mount || !fallback || !hint || !toggle) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    } catch {
      fallback.textContent = "This 3D view needs WebGL, which this browser has switched off.";
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = 1;

    const canvas = renderer.domElement;
    canvas.className = "block h-full w-full cursor-grab outline-none active:cursor-grabbing opacity-0 transition-opacity duration-500";
    canvas.setAttribute(
      "aria-label",
      `3D model of a bottle of ${{ jm: "Wood Sage & Sea Salt", lb: "Liquid Brun", ns: "NonStop", ps: "Psycho", my: "Mykonos", hw: "Hawas Ice", ab: "Asad Bourbon", swy: "Stronger With You Intensely" }[model]}. Drag or use the left and right arrow keys to rotate.`,
    );
    canvas.setAttribute("role", "img");
    canvas.tabIndex = 0;
    mount.appendChild(canvas);
    fallback.hidden = true;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(PAGE_COLOUR);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const set = studio();
    const environment = pmrem.fromScene(set, 0.04);
    disposeScene(set);
    pmrem.dispose();
    scene.environment = environment.texture;
    scene.environmentIntensity = 0.95;

    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(0.5, 0.9, 0.8);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xdfe8ff, 0.7);
    rim.position.set(-0.7, 0.4, -0.8);
    scene.add(rim);
    // warm light from behind, so the juice glows the way it does against a window
    const back = new THREE.DirectionalLight(0xffb066, 0.9);
    back.position.set(0.2, 0.3, -1);
    scene.add(back);

    // The bottle is built in millimetres, the scene is in metres
    const turntable = new THREE.Group();
    const { top, margin } = MODELS[model];
    const HALF_HEIGHT = (top / 2 + margin) / 1000, TARGET_Y = top / 2 / 1000;
    const bottle = MODELS[model].build({ mark });
    bottle.scale.setScalar(0.001);
    turntable.add(bottle);
    turntable.rotation.y = START_ANGLE;
    scene.add(turntable);

    // Soft shadow on the floor under the bottle
    const shadowCanvas = document.createElement("canvas");
    shadowCanvas.width = shadowCanvas.height = 128;
    const shadowContext = shadowCanvas.getContext("2d");
    if (shadowContext) {
      const gradient = shadowContext.createRadialGradient(64, 64, 4, 64, 64, 64);
      gradient.addColorStop(0, "rgba(0,0,0,0.55)");
      gradient.addColorStop(0.55, "rgba(0,0,0,0.16)");
      gradient.addColorStop(1, "rgba(0,0,0,0)");
      shadowContext.fillStyle = gradient;
      shadowContext.fillRect(0, 0, 128, 128);
    }
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(0.15, 0.15),
      new THREE.MeshBasicMaterial({
        map: new THREE.CanvasTexture(shadowCanvas),
        transparent: true,
        depthWrite: false,
        opacity: 0.42,
        toneMapped: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -0.0005;
    scene.add(shadow);

    const camera = new THREE.PerspectiveCamera(28, 1, 0.02, 10);
    const controls = new OrbitControls(camera, canvas);
    controls.target.set(0, TARGET_Y, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.rotateSpeed = 0.85;
    controls.zoomSpeed = 0.7;
    controls.minPolarAngle = Math.PI * 0.12;
    controls.maxPolarAngle = Math.PI * 0.62;

    // Only draw when something moved. The glass is expensive to render.
    let needsRender = true, ready = false, gone = false;
    bottle.userData.onChange = () => { needsRender = true; };
    controls.addEventListener("change", () => {
      needsRender = true;
    });

    let fitDistance = 1;
    // Moves the camera to fit, keeping any zoom and rotation the viewer has made
    const reframe = () => {
      const t = Math.tan((camera.fov * Math.PI) / 360);
      const next = Math.max(HALF_HEIGHT / t, HALF_WIDTH / (t * camera.aspect));
      const offset = camera.position.clone().sub(controls.target);
      if (offset.lengthSq() < 1e-6) offset.set(0, 0.12, 1);
      offset.setLength((offset.length() / fitDistance) * next || next);
      fitDistance = next;
      camera.position.copy(controls.target).add(offset);
      controls.minDistance = next * 0.35;
      controls.maxDistance = next * 1.7;
      needsRender = true;
    };
    const resize = () => {
      const width = mount.clientWidth || 1;
      const height = mount.clientHeight || 1;
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      reframe();
    };
    camera.position.set(0, TARGET_Y + 0.12, 1);
    fitDistance = camera.position.distanceTo(controls.target);
    resize();
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(mount);

    let spinning = false;
    let dragging = false;
    let ease = 1;
    let resumeAt = 0;
    const showSpinState = () => {
      toggle.textContent = spinning ? "pause" : "spin";
      toggle.setAttribute("aria-pressed", String(spinning));
    };
    showSpinState();
    const onToggle = () => {
      spinning = !spinning;
      ease = 0;
      showSpinState();
    };
    toggle.addEventListener("click", onToggle);

    controls.addEventListener("start", () => {
      dragging = true;
      hint.style.opacity = "0";
    });
    controls.addEventListener("end", () => {
      dragging = false;
      ease = 0;
      resumeAt = performance.now() + 900;
    });

    // The wheel zooms only after the model is clicked, so scrolling the page past it never gets
    // caught. Lenis has to be told to leave those wheel events alone, or the page moves as well.
    if (window.matchMedia("(pointer: coarse)").matches) hint.textContent = "drag to rotate, pinch to zoom";
    controls.enableZoom = false;
    const engage = () => {
      controls.enableZoom = true;
      canvas.setAttribute("data-lenis-prevent-wheel", "");
    };
    const disengage = () => {
      controls.enableZoom = false;
      canvas.removeAttribute("data-lenis-prevent-wheel");
    };
    canvas.addEventListener("pointerdown", engage);
    canvas.addEventListener("pointerleave", disengage);

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      turntable.rotation.y += event.key === "ArrowLeft" ? -0.2 : 0.2;
      resumeAt = performance.now() + 1500;
      ease = 0;
      needsRender = true;
      event.preventDefault();
    };
    canvas.addEventListener("keydown", onKeyDown);

    let last = performance.now();
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (spinning && !dragging && now > resumeAt) {
        ease = Math.min(1, ease + dt * 1.5);
        turntable.rotation.y += ((Math.PI * 2) / SPIN_SECONDS_PER_TURN) * dt * ease * ease;
        needsRender = true;
      }
      controls.update();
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

    const visibility = new IntersectionObserver(([entry]) => {
      renderer.setAnimationLoop(entry.isIntersecting ? loop : null);
    });
    visibility.observe(stage);

    return () => {
      gone = true;
      visibility.disconnect();
      resizeObserver.disconnect();
      renderer.setAnimationLoop(null);
      toggle.removeEventListener("click", onToggle);
      canvas.removeEventListener("pointerdown", engage);
      canvas.removeEventListener("pointerleave", disengage);
      canvas.removeEventListener("keydown", onKeyDown);
      controls.dispose();
      disposeScene(scene);
      environment.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      fallback.hidden = false;
    };
  }, [mark, model]);

  return (
    <div
      ref={stageRef}
      className={`relative w-full ${size ?? "h-[62svh] lg:h-[calc(100svh-10rem)] lg:min-h-[480px]"}`}
    >
      <div ref={mountRef} className="absolute inset-y-0 -inset-x-4 grid place-items-center md:inset-x-0">
        <p ref={fallbackRef} className="text-neutral-500">
          loading the 3D model...
        </p>
      </div>
      <div className="pointer-events-none absolute right-0 bottom-0 left-0 z-10 flex items-center justify-between gap-4 text-sm">
        <p ref={hintRef} className="text-neutral-500 transition-opacity duration-500">
          drag to rotate, click then scroll to zoom
        </p>
        <button
          ref={toggleRef}
          type="button"
          aria-pressed="true"
          className="pointer-events-auto ml-auto min-w-16 cursor-pointer rounded-full border border-neutral-300 bg-white/70 px-3 py-1.5 backdrop-blur-sm transition-colors hover:border-neutral-800"
        >
          pause
        </button>
      </div>
      <div className="pointer-events-none absolute -inset-x-4 bottom-0 h-12 bg-gradient-to-t from-white to-transparent md:inset-x-0" />
    </div>
  );
}

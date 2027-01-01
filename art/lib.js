import * as THREE from 'three';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
export const phys = (o) => new THREE.MeshPhysicalMaterial({ roughness: .24, metalness: 0, ior: 1.55, ...o });
// A photo studio: soft grey room, a big soft box up left, a strip on the right, a low fill.
export function studio(gain = 1) {
  const W = 1024, H = 512, d = new Float32Array(W * H * 4);
  const soft = (v, a, b, s) => { const t = (x) => Math.min(1, Math.max(0, x)); return t((v - a) / s) * t((b - v) / s); };
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = i / W, v = 1 - j / H; // v 1 is up
    // direction as in three's equirect: u = atan2(z, x) / 2pi + .5
    let l = .28 + .5 * v;
    l += 9 * soft(u, .60, .76, .03) * soft(v, .62, .88, .04);
    l += 3.2 * soft(u, .88, .93, .012) * soft(v, .35, .8, .05);
    l += 2.2 * soft(u, .68, .84, .03) * soft(v, .93, .995, .03);
    const k = ((H - 1 - j) * W + i) * 4; d[k] = l * 1.02 * gain; d[k + 1] = l * gain; d[k + 2] = l * .97 * gain; d[k + 3] = 1;
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; return t;
}
let renderer, tracer;
/** Path traces a scene seen by an orthographic camera box [l, r, t, b] and gives a canvas with alpha. */
export async function trace(scene, [l, r, top, bot], w, h, { spp = 220, tilt = 0, gain = 1, exposure = 1, transparent = true } = {}) {
  if (!renderer) { renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true }); renderer.setPixelRatio(1); renderer.toneMapping = THREE.ACESFilmicToneMapping; tracer = new WebGLPathTracer(renderer); tracer.renderToCanvas = true; tracer.dynamicLowRes = false; tracer.rasterizeScene = false; tracer.minSamples = 1; tracer.fadeDuration = 0; tracer.renderDelay = 0; tracer.bounces = 5; tracer.filterGlossyFactor = .4; }
  renderer.setSize(w, h); renderer.toneMappingExposure = exposure; renderer.setClearColor(0, 0);
  const cam = new THREE.OrthographicCamera(l, r, top, bot, .1, 500); const a = tilt * Math.PI / 180;
  cam.position.set(0, -Math.sin(a) * 200, Math.cos(a) * 200); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); cam.updateMatrixWorld();
  scene.environment = studio(gain); scene.background = transparent ? null : new THREE.Color('#fff'); scene.updateMatrixWorld(true);
  tracer.tiles.set(2, 2); tracer.setScene(scene, cam); tracer.reset();
  const t0 = performance.now(); while (tracer.samples < spp) { tracer.renderSample(); if (Math.floor(tracer.samples * 4) % 24 === 0) await new Promise((f) => setTimeout(f)); if (performance.now() - t0 > 90000) { console.log('slow', tracer.samples); break; } }
  const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(renderer.domElement, 0, 0); return c;
}
/** Cuts the picture along the exact outline, so that the edge is clean. */
export function clip(c, [l, r, t], path, grow = 0) { const g = c.getContext('2d'); const k = c.width / (r - l); g.globalCompositeOperation = 'destination-in'; g.setTransform(k, 0, 0, k, -l * k, t * k); g.beginPath(); g.fill(path); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; return c; }

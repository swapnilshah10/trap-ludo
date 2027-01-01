// Faceted carvings: a few planes with slightly broken edges, lacquer with brass inlay.
import * as THREE from 'three'; import Delaunator from 'delaunator'; import { phys } from './lib.js';
export const COAT = ['#9c1d0e', '#07543a', '#c67c14', '#12408a', '#2f4f45'];
const PALE = ['#ecdcc4', '#8fbf9f', '#f0d8a4', '#c3d2e6', '#2f4f45'];
const BRASS = '#e2b65c', BLACK = '#17120e', INLAY = [BRASS, BRASS, BLACK, BRASS, BRASS];
// right half [x, y, z]; y down. The first `rim` points are the outline, top to chin.
export const SHAPE = [
  { rim: 6, p: [[0, -8, 7], [6, -10, 6], [17.5, -23.5, 2], [20, 1, 1.5], [11, 14, 3], [0, 22, 7], [0, 0, 11.5], [5.2, 1, 9.6], [13.2, -3, 7.5], [11, 5.5, 6.6], [0, 15.6, 15], [3.4, 15.4, 11.5], [14.6, -12, 2.6]] },
  { rim: 8, p: [[0, -9, 6], [5, -10, 5], [8, -17, 4], [16.5, -16.5, 4], [20.5, -6, 3], [23.3, 5, 2], [14, 17, 2.6], [0, 20, 4], [12.6, -10, 10.5], [0, 0, 9.5], [8, 2, 9.4], [0, 9.6, 13], [11, 7.6, 9.6], [17, 1.6, 7]] },
  { rim: 9, p: [[0, -14, 5], [8, -15, 4], [12, -21.4, 2.4], [19, -20.4, 2.2], [21.8, -12, 2], [17.6, -6.6, 2.6], [20, 4, 2.2], [13, 17, 3], [0, 22.4, 5], [0, -6, 9], [7.6, -7, 8.8], [6, 2, 9.4], [0, 3, 11.5], [5.6, 7.4, 13.6], [0, 7, 15], [6.2, 14.6, 11.8], [0, 16.6, 13], [14.4, 3, 7], [15.6, -15.6, 1.4]] },
  { rim: 9, p: [[0, -5, 5.6], [3, -6, 5], [4, -21, 3], [8.4, -24.2, 2.4], [13.7, -18, 2], [11.8, -3, 3.4], [17, 6, 2.2], [11, 17, 3.4], [0, 22.2, 5.6], [8.8, -13, 1.2], [0, 1, 9.6], [6.4, 0, 8.8], [3.6, 8, 11.6], [0, 11.4, 14], [5.6, 14.4, 10.4], [0, 17.4, 11.4], [12, 7, 7.2]] },
  { rim: 7, p: [[0, -24, 2], [5, -21, 2], [13, -8, 1.6], [15.6, 3, 1.6], [12, 15, 2], [7.6, 21, 3.4], [0, 23, 5], [0, -12, 7.6], [0, 4, 9.6], [7, -6, 7], [8, 6, 7.4], [0, 16, 7.4]] },
];
const EAR = [[[14.6, -16.4], [17, -5], [10.4, -8.6]], null, [[13, -18], [17.8, -17.4], [18.8, -12.8], [14.4, -11.4]], [[7.2, -20], [10.6, -17.4], [9.6, -7.4], [6.2, -8]], null];
const MUZZLE = [[[19.6, 1.8], [9.6, 5.4], [3.2, 13], [0, 15.6], [0, 23], [11, 14.6]], [[24, 4.6], [11, 9], [0, 11.4], [0, 21], [14, 18]], [[0, 4.4], [5.8, 7.2], [6.6, 14.4], [0, 17.6]], [[0, 9], [3.8, 8.6], [6, 14.2], [0, 18.6]], [[0, -25], [1, -25], [1, -24]]];
const EYE = [[9, 1, 4.1], [12.6, -9.6, 4.2], [7.8, -1.8, 3.5], [8, 3.6, 3.7], [8.6, -7.6, 3]];
const NOSE = [[[0, 14.8], [3.4, 14.8], [0, 19]], null, [[0, 5.8], [4.4, 5.8], [1.8, 9.8], [0, 9.8]], [[0, 10.2], [2.6, 10.2], [0, 13]], null];
const MOUTH = [
  { laugh: [[0, 19.4], [3.6, 17.6], [1.6, 20.9], [0, 20.9]] }, { calm: [[0, 11.6], [17, 7.4]], sad: [[0, 10], [13, 13.6]], laugh: [[0, 9.4], [14, 6.8], [6.6, 15.4], [0, 15.4]] },
  { calm: [[0, 13.6], [3.6, 12.6]], sad: [[0, 12.4], [3.6, 14.2]], laugh: [[0, 12.4], [4.8, 11.4], [2.4, 15.6], [0, 15.6]] }, { calm: [[0, 15.6], [2.8, 14.6]], sad: [[0, 14.4], [2.8, 16]], laugh: [[0, 14.6], [3.6, 13.8], [1.8, 17], [0, 17]] }, {},
];
const path = (pts) => { const P = new Path2D(); pts.forEach(([x, y], i) => (i ? P.lineTo(x, y) : P.moveTo(x, y))); P.closePath(); return P; };
/** The exact outline with slightly broken corners. */
export function outline(seat) {
  const { rim, p } = SHAPE[seat]; const h = p.slice(0, rim); const pts = [...h, ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y])]; const P = new Path2D(); const n = pts.length; const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  P.moveTo(...mid(pts[n - 1], pts[0])); pts.forEach((a, i) => { const m = mid(a, pts[(i + 1) % n]); P.arcTo(a[0], a[1], m[0], m[1], .9); P.lineTo(...m); }); P.closePath(); return P;
}
const R = 25;
function marks(g, seat, mood) { // everything inlaid: eyes, nose, mouth
  const two = (f) => { f(); g.save(); g.scale(-1, 1); f(); g.restore(); }; g.lineCap = g.lineJoin = 'round';
  const [x, y, w] = EYE[seat];
  two(() => {
    if (mood === 'laugh') { g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - w, y + 1.6); g.lineTo(x, y - 1.8); g.lineTo(x + w, y + 1.2); g.stroke(); }
    else if (mood === 'sad') { g.lineWidth = 1.5; g.beginPath(); g.moveTo(x - w, y - 1.2); g.lineTo(x + w, y + 1.6); g.stroke(); }
    else { const e = path([[x - w, y + 2], [x + w, y - 2.3], [x + w * .7, y + 1.5], [x - w * .1, y + 2.9]]); g.lineWidth = .5; g.fill(e); g.stroke(e); }
    if (NOSE[seat]) { const q = path(NOSE[seat]); g.lineWidth = .5; g.fill(q); g.stroke(q); }
    const m = MOUTH[seat][mood]; if (m) { if (m.length === 2) { g.lineWidth = seat === 1 ? 1.1 : .9; g.beginPath(); g.moveTo(...m[0]); g.lineTo(...m[1]); g.stroke(); } else { const q = path(m); g.lineWidth = .4; g.fill(q); g.stroke(q); } }
  });
}
const layer = (n, draw, blur = 0) => { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d', { willReadFrequently: true }); if (blur) g.filter = `blur(${blur * n / (2 * R)}px)`; g.scale(n / (2 * R), n / (2 * R)); g.translate(R, R); draw(g); return c; };
const alpha = (c) => { const a = c.getContext('2d').getImageData(0, 0, c.width, c.width).data; const o = new Float32Array(c.width * c.width); for (let i = 0; i < o.length; i++) o[i] = a[i * 4 + 3] / 255; return o; };
const smooth = (a, N, r) => { const pass = (src, dx, dy) => { const o = new Float32Array(src.length); for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0, n = 0; for (let k = -r; k <= r; k++) { const X = x + k * dx, Y = y + k * dy; if (X < 0 || Y < 0 || X >= N || Y >= N) continue; s += src[Y * N + X]; n++; } o[y * N + x] = s / n; } return o; }; for (let i = 0; i < 2; i++) a = pass(pass(a, 1, 0), 0, 1); return a; };
export function carving(seat, mood = 'calm', { N = 640, material = null, inlay = true, flat = 1 } = {}) {
  const u = 2 * R / N; const { p, rim } = SHAPE[seat]; const tri = Delaunator.from(p.map(([x, y]) => [x, y])).triangles; const edge = path(p.slice(0, rim));
  const probe = document.createElement('canvas').getContext('2d'); const H = new Float32Array(N * N).fill(-3);
  for (let t = 0; t < tri.length; t += 3) { const [a, b, c] = [p[tri[t]], p[tri[t + 1]], p[tri[t + 2]]]; if (!probe.isPointInPath(edge, (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3)) continue;
    const D = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]); const box = (k, f) => f(a[k], b[k], c[k]);
    for (let y = Math.floor((box(1, Math.min) + R) / u); y <= (box(1, Math.max) + R) / u; y++) for (let x = Math.floor((box(0, Math.min) + R) / u); x <= (box(0, Math.max) + R) / u; x++) {
      const X = (x + .5) * u - R, Y = (y + .5) * u - R; const l = ((b[1] - c[1]) * (X - c[0]) + (c[0] - b[0]) * (Y - c[1])) / D, m = ((c[1] - a[1]) * (X - c[0]) + (a[0] - c[0]) * (Y - c[1])) / D; if (l < -1e-3 || m < -1e-3 || l + m > 1.001) continue; const z = l * a[2] + m * b[2] + (1 - l - m) * c[2]; H[y * N + x] = z; const mx = N - 1 - x; H[y * N + mx] = z; } }
  const mask = alpha(layer(N, (g) => { const o = outline(seat); g.lineWidth = .5; g.fill(o); g.stroke(o); }));
  let h = smooth(H, N, Math.max(1, Math.round(.16 / u)));
  const ear = EAR[seat] && alpha(layer(N, (g) => { const e = path(EAR[seat]); g.fill(e); g.scale(-1, 1); g.fill(e); }, .22)); const ink = alpha(layer(N, (g) => marks(g, seat, mood), .1));
  const pos = [], uv = [], I = [], idx = new Int32Array(N * N).fill(-1);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = y * N + x; if (mask[i] < .5) continue; idx[i] = pos.length / 3; pos.push((x + .5) * u - R, R - (y + .5) * u, (h[i] - (ear ? 1.3 * ear[i] : 0) + (inlay ? .28 : -.9) * ink[i]) * flat); uv.push((x + .5) / N, 1 - (y + .5) / N); }
  for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const a = idx[y * N + x], b = idx[y * N + x + 1], c = idx[(y + 1) * N + x], d = idx[(y + 1) * N + x + 1]; if (a >= 0 && b >= 0 && c >= 0) I.push(a, c, b); if (b >= 0 && c >= 0 && d >= 0) I.push(b, c, d); }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(I); geo.computeVertexNormals();
  if (material) return new THREE.Mesh(geo, material);
  const T = 2048; const tex = (draw, srgb) => { const t = new THREE.CanvasTexture(layer(T, draw)); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
  const two = (g, q) => { g.fill(q); g.save(); g.scale(-1, 1); g.fill(q); g.restore(); };
  const map = tex((g) => { g.fillStyle = COAT[seat]; g.fillRect(-R, -R, 50, 50); g.fillStyle = PALE[seat]; two(g, path(MUZZLE[seat])); if (EAR[seat]) { g.fillStyle = '#00000066'; two(g, path(EAR[seat])); } g.fillStyle = g.strokeStyle = INLAY[seat]; marks(g, seat, mood); if (mood === 'laugh' && seat !== 2 || seat === 1) { g.save(); const m = MOUTH[seat][mood]; if (m.length > 2) { g.fillStyle = BLACK; two(g, path(m)); } g.restore(); } if (NOSE[seat]) { g.fillStyle = BLACK; two(g, path(NOSE[seat])); } }, true);
  // green: roughness, blue: metalness
  const rm = tex((g) => { g.fillStyle = 'rgb(0,84,0)'; g.fillRect(-R, -R, 50, 50); if (seat !== 2) { g.fillStyle = g.strokeStyle = 'rgb(0,72,255)'; marks(g, seat, mood); g.fillStyle = 'rgb(0,60,0)'; if (NOSE[seat]) two(g, path(NOSE[seat])); const m = MOUTH[seat][mood]; if (m?.length > 2) two(g, path(m)); } });
  return new THREE.Mesh(geo, phys({ map, roughnessMap: rm, metalnessMap: rm, roughness: 1, metalness: 1 }));
}

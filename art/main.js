import * as THREE from 'three'; import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'; import * as L from './lib.js'; import * as C from './carve.js';
const { phys, trace, clip } = L; const EXP = .8; const V = (x, y) => new THREE.Vector2(x, y);
const brass = () => phys({ color: '#e0b25a', metalness: 1, roughness: .26 }); const ivory = (o) => phys({ color: '#eadfca', roughness: .34, ...o }); const coat = (s, o) => phys({ color: C.COAT[s], roughness: .32, ...o });
const webp = (c, q = .86) => c.toDataURL('image/webp', q);
const shrink = (c, w) => { const o = document.createElement('canvas'); o.width = w; o.height = Math.round(c.height * w / c.width); const g = o.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(c, 0, 0, w, o.height); return o; };
const scene = (...o) => { const s = new THREE.Scene(); o.forEach((x) => s.add(x)); return s; };
const J = {};
J.head = async ([seat, mood], k) => { const b = [-25, 25, 25, -25], n = Math.round(1024 * k); const c = clip(await trace(scene(C.carving(seat, mood)), b, n, n, { spp: 170 * k, exposure: EXP }), b, C.outline(seat)); return { [`head-${seat}-${mood}`]: webp(c), [`small-${seat}-${mood}`]: webp(shrink(c, 320)) }; };
J.snake = async (_, k) => { const b = [-25, 25, 25, -25], n = Math.round(512 * k); return { 'snake': webp(clip(await trace(scene(C.carving(4)), b, n, n, { spp: 170 * k, exposure: EXP }), b, C.outline(4))) }; };
J.piece = async ([seat, mood], k) => { // box: x -34..34, y 0..90, 1 unit is the unit of the old foot
  const h = C.carving(seat, mood, { N: 760 }); h.scale.setScalar(1.3); h.position.set(0, 56, 6); const turned = (pts, mat) => { const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map((p) => V(...p)), 160), mat); return m; };
  const body = turned([[0, 0], [18.4, 0], [19.4, .8], [19.6, 4], [19, 5.4], [17.4, 6], [16.6, 6.8], [16.2, 8.8], [14.8, 10], [11, 13], [8.6, 18], [7.4, 25], [7.2, 32], [8, 38], [9.5, 44], [0, 48]], coat(seat));
  const ring = turned([[0, 9], [15.6, 9], [16.7, 9.5], [17, 10.3], [16.7, 11.1], [15.4, 11.6], [0, 11.6]], seat === 2 ? phys({ color: '#1c1610', roughness: .25 }) : brass()); const collar = ring.clone(); collar.scale.set(.56, .6, .56); collar.position.y = 29;
  const back = new THREE.Mesh(new THREE.SphereGeometry(17, 64, 48), coat(seat)); back.scale.set(.9, .8, .5); back.position.set(0, 55, 0);
  const w = Math.round(1020 * k); const s = scene(h, body, ring, collar, back); return { [`piece-${seat}-${mood}`]: webp(await trace(s, [-34, 34, 90, 0], w, Math.round(w * 90 / 68), { spp: 150 * k, exposure: EXP })) }; };
J.token = async ([seat], k) => { const lathe = (p, m) => { const o = new THREE.Mesh(new THREE.LatheGeometry(p.map((q) => V(...q)), 200), m); o.rotation.x = Math.PI / 2; return o; };
  const edge = lathe([[0, 0], [20, 0], [20.6, 1], [20.6, 4], [20.2, 5], [19, 5.5], [17.8, 5.2], [17.2, 4.2], [0, 4.2]], seat === 2 ? phys({ color: '#6b4519', metalness: 1, roughness: .3 }) : brass()); const face = lathe([[17.3, 4.1], [16.9, 4.5], [0, 4.5]], coat(seat, { roughness: .28 }));
  const crest = C.carving(seat, 'calm', { inlay: false, flat: .42, material: seat === 2 ? phys({ color: '#1d150c', roughness: .3 }) : ivory() }); crest.scale.setScalar(.58); crest.position.set(0, seat === 1 ? .4 : 0, 4.4); const n = Math.round(512 * k);
  return { [`token-${seat}`]: webp(await trace(scene(edge, face, crest), [-21, 21, 21, -21], n, n, { spp: 240 * k, exposure: EXP }), .9) }; };
const PIPS = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
J.die = async ([seat], k) => { const n = Math.round(400 * k); const strip = document.createElement('canvas'); strip.width = n * 6; strip.height = n; const g = strip.getContext('2d'); const ink = seat === 2 || seat === 4;
  for (let f = 1; f <= 6; f++) { const cube = new THREE.Mesh(new RoundedBoxGeometry(46, 46, 46, 12, 7), seat === 4 ? ivory({ roughness: .26 }) : coat(seat, { roughness: .24 })); const all = new THREE.Group(); all.add(cube);
    for (const [x, y] of PIPS[f]) { const r = f === 1 ? 6.6 : 4.5; const p = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), ink ? phys({ color: '#15100c', roughness: .2 }) : ivory({ roughness: .25 })); p.scale.set(r, r, 1.1); p.position.set(x * 12.4, -y * 12.4, 23); all.add(p); }
    const low = PIPS[[0, 3, 3, 5, 5, 4, 4][f]]; for (const [x, y] of low) { const r = low.length === 1 ? 6.6 : 4.5; const p = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 24), ink ? phys({ color: '#15100c', roughness: .2 }) : ivory()); p.scale.set(r, 1.1, r); p.position.set(x * 12.4, -23, y * 12.4); all.add(p); }
    g.drawImage(await trace(scene(all), [-30, 30, 30, -30], n, n, { spp: 130 * k, tilt: 17, exposure: EXP }), (f - 1) * n, 0); }
  return { [`die-${seat}`]: webp(strip) }; };
J.jaw = async (_, k) => { const at = (deg, q) => { const a = deg * Math.PI / 180; return [Math.cos(a) * 50 * q, Math.sin(a) * 50 * q]; }; const s = new THREE.Shape(); s.moveTo(-49, 0); s.absarc(0, 0, 49, Math.PI, 0, true); s.lineTo(43, 0); for (let i = 0; i < 5; i++) { s.lineTo(...at(12 + i * 34, .86)); s.lineTo(...at(22 + i * 34, .6)); s.lineTo(...at(32 + i * 34, .86)); } s.lineTo(-43, 0);
  const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: 3, bevelThickness: 2.4, bevelSize: 1.3, bevelSegments: 4, curveSegments: 90 }), phys({ color: '#b9c0c4', metalness: 1, roughness: .33 })); const bolts = [20, 55, 90, 125, 160].map((a) => { const b = new THREE.Mesh(new THREE.SphereGeometry(1.7, 32, 24), phys({ color: '#8d969b', metalness: 1, roughness: .25 })); const [x, y] = at(a, .92); b.position.set(x, y, 5.4); return b; });
  const w = Math.round(1000 * k); return { jaw: webp(await trace(scene(m, ...bolts), [-52, 52, 52, -4], w, Math.round(w * 56 / 104), { spp: 200 * k, exposure: EXP })) }; };
// Straight grained wood, drawn: long thin streaks with a slow wave.
function wood(n, base, dark, seed = 3) { const c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'); g.fillStyle = base; g.fillRect(0, 0, n, n); let r = seed; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; g.strokeStyle = dark;
  for (let i = 0; i < 1500; i++) { const y = rnd() * n, a = rnd() * 5, ph = rnd() * 6; g.globalAlpha = .025 + rnd() * .07; g.lineWidth = .5 + rnd() * 2.4; g.beginPath(); for (let x = 0; x <= n; x += 24) g.lineTo(x, y + Math.sin(x / n * 5 + ph * .2) * 14 + Math.sin(x / 90 + ph) * a * .5); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; }
const LIGHT = { base: '#bda888', grain: '#6f5438', tile: '#e6e0d3', panel: '#ded6c6' }, DARK = { base: '#3a261a', grain: '#140b06', tile: '#3b4145', panel: '#2b333a' };
const tileGeo = (s = .92, h = .16) => new RoundedBoxGeometry(s, s, h, 5, .06);
J.board = async ([dark], k) => { const t = dark ? DARK : LIGHT; const n = Math.round(2160 * k); const M = .42, S = 15 + 2 * M; const map = wood(2048, t.base, t.grain); const s = new THREE.Scene();
  const slab = new THREE.Mesh(new THREE.BoxGeometry(S, S, .4), phys({ map, roughness: .5 })); slab.position.z = -.2; s.add(slab); const tm = phys({ color: t.tile, roughness: .36 });
  const cells = []; for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) { const a = x >= 6 && x <= 8, b = y >= 6 && y <= 8; if ((a || b) && !(a && b)) cells.push([x, y]); } const geo = tileGeo(); for (const [x, y] of cells) { const m = new THREE.Mesh(geo, tm); m.position.set(x - 7, 7 - y, .03); s.add(m); }
  s.add((() => { const m = new THREE.Mesh(new RoundedBoxGeometry(2.92, 2.92, .16, 5, .06), tm); m.position.z = .03; return m; })());
  const c = await trace(s, [-S / 2, S / 2, S / 2, -S / 2], n, n, { spp: 320 * k, exposure: dark ? .9 : .86 }); return { [dark ? 'board-dark' : 'board']: webp(c, .8) }; };
J.tile = async ([seat], k) => { const n = Math.round(320 * k); const m = new THREE.Mesh(tileGeo(), coat(seat, { roughness: .34 })); return { [`tile-${seat}`]: webp(await trace(scene(m), [-.5, .5, .5, -.5], n, n, { spp: 150 * k, exposure: .9 }), .9) }; };
window.job = (name, args, k) => J[name](args, k); window.ready = true;

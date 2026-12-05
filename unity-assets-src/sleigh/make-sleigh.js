// Procedural low-poly Santa sleigh. Run: node make-sleigh.js  ->  Sleigh.obj, Sleigh.mtl, Sleigh.glb
// Units: meters. +Y up, +Z = front of the sleigh, X symmetric. Origin at ground level between the runners.
const fs = require('fs'), path = require('path');

const MATS = {
  Sleigh_Red:      { c: '#c1121f' },
  Sleigh_DarkRed:  { c: '#8e0f1a' },
  Sleigh_Gold:     { c: '#d9a62a' },
  Sleigh_Seat:     { c: '#6f0d17' },
  Sleigh_Cream:    { c: '#f5ecd7' },
  Sleigh_Wood:     { c: '#7a4a24' },
  Sleigh_Sack:     { c: '#8b5a2b' },
  Sleigh_GiftGreen:{ c: '#2a9d3f' },
  Sleigh_GiftBlue: { c: '#2b6cb0' },
  Sleigh_Light:    { c: '#ffe9a6', emissive: true },
};
const tris = {}; for (const m in MATS) tris[m] = [];

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = a => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// Adds a triangle, flipping its winding so that the face normal looks along `hint` (outward).
function tri(m, a, b, c, hint) {
  if (dot(cross(sub(b, a), sub(c, a)), hint) < 0) [b, c] = [c, b];
  tris[m].push([a, b, c]);
}
function quad(m, a, b, c, d, hint) { tri(m, a, b, c, hint); tri(m, a, c, d, hint); }

function box(m, cx, cy, cz, sx, sy, sz) {
  const x = sx / 2, y = sy / 2, z = sz / 2, P = (i, j, k) => [cx + i * x, cy + j * y, cz + k * z];
  quad(m, P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), [1, 0, 0]);
  quad(m, P(-1, -1, -1), P(-1, 1, -1), P(-1, 1, 1), P(-1, -1, 1), [-1, 0, 0]);
  quad(m, P(-1, 1, -1), P(1, 1, -1), P(1, 1, 1), P(-1, 1, 1), [0, 1, 0]);
  quad(m, P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), P(-1, -1, 1), [0, -1, 0]);
  quad(m, P(-1, -1, 1), P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), [0, 0, 1]);
  quad(m, P(-1, -1, -1), P(1, -1, -1), P(1, 1, -1), P(-1, 1, -1), [0, 0, -1]);
}

// Cylinder between two points.
function cyl(m, p0, p1, r0, r1 = r0, seg = 10) {
  const ax = norm(sub(p1, p0)), up = Math.abs(ax[1]) < .9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm(cross(ax, up)), v = cross(ax, u), ring = (p, r, k) => { const a = k / seg * Math.PI * 2; return [p[0] + (u[0] * Math.cos(a) + v[0] * Math.sin(a)) * r, p[1] + (u[1] * Math.cos(a) + v[1] * Math.sin(a)) * r, p[2] + (u[2] * Math.cos(a) + v[2] * Math.sin(a)) * r]; };
  for (let k = 0; k < seg; k++) {
    const a = ring(p0, r0, k), b = ring(p0, r0, k + 1), c = ring(p1, r1, k + 1), d = ring(p1, r1, k);
    const mid = k + .5, ang = mid / seg * Math.PI * 2, rad = [u[0] * Math.cos(ang) + v[0] * Math.sin(ang), u[1] * Math.cos(ang) + v[1] * Math.sin(ang), u[2] * Math.cos(ang) + v[2] * Math.sin(ang)];
    quad(m, a, b, c, d, rad);
    tri(m, p0, a, b, [-ax[0], -ax[1], -ax[2]]); tri(m, p1, d, c, ax);
  }
}

function ellipsoid(m, cx, cy, cz, rx, ry, rz, seg = 12, rings = 8) {
  const P = (i, j) => { const th = j / rings * Math.PI, ph = i / seg * Math.PI * 2; return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz]; };
  for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) {
    const a = P(i, j), b = P(i + 1, j), c = P(i + 1, j + 1), d = P(i, j + 1), out = sub([(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [cx, cy, cz]);
    if (j === 0) tri(m, a, c, d, out); else if (j === rings - 1) tri(m, a, b, c, out); else quad(m, a, b, c, d, out);
  }
}

// Ear-clipping triangulation of a simple polygon given as [[z, y], ...].
function triangulate(poly) {
  const idx = poly.map((_, i) => i), out = [];
  const area = poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]; return s + (p[0] * q[1] - q[0] * p[1]); }, 0);
  if (area < 0) idx.reverse();
  const cr = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cr(a, b, p) >= 0 && cr(b, c, p) >= 0 && cr(c, a, p) >= 0;
  let guard = 0;
  while (idx.length > 3 && guard++ < 1000) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const a = poly[idx[(i + idx.length - 1) % idx.length]], b = poly[idx[i]], c = poly[idx[(i + 1) % idx.length]];
      if (cr(a, b, c) <= 0) continue;
      if (idx.some(j => { const p = poly[j]; return p !== a && p !== b && p !== c && inTri(p, a, b, c); })) continue;
      out.push([idx[(i + idx.length - 1) % idx.length], idx[i], idx[(i + 1) % idx.length]]); idx.splice(i, 1); clipped = true; break;
    }
    if (!clipped) break;
  }
  if (idx.length === 3) out.push([idx[0], idx[1], idx[2]]);
  return out;
}

// Extrudes a (z, y) polygon along X from x0 to x1.
function extrude(m, poly, x0, x1) {
  const V = (p, x) => [x, p[1], p[0]];
  for (const [i, j, k] of triangulate(poly)) { tri(m, V(poly[i], x1), V(poly[j], x1), V(poly[k], x1), [1, 0, 0]); tri(m, V(poly[i], x0), V(poly[j], x0), V(poly[k], x0), [-1, 0, 0]); }
  poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], dz = q[0] - p[0], dy = q[1] - p[1]; quad(m, V(p, x0), V(q, x0), V(q, x1), V(p, x1), [0, -dz, dy]); });
}

// Sweeps a rectangular cross-section (w along X, t along the path normal) along a (z, y) path at x = cx.
function sweep(m, pts, cx, w, t, orientSign) {
  const rings = pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], tz = b[0] - a[0], ty = b[1] - a[1], l = Math.hypot(tz, ty), nz = -ty / l, ny = tz / l;
    const C = (sx, so) => [cx + sx * w / 2, p[1] + ny * so * t / 2, p[0] + nz * so * t / 2];
    return { c: [C(-1, 1), C(1, 1), C(1, -1), C(-1, -1)], n: [0, ny, nz], t: [0, ty / l, tz / l] };
  });
  for (let i = 0; i + 1 < rings.length; i++) {
    const A = rings[i], B = rings[i + 1], hints = [A.n, [1, 0, 0], A.n.map(v => -v), [-1, 0, 0]];
    for (let s = 0; s < 4; s++) quad(m, A.c[s], A.c[(s + 1) % 4], B.c[(s + 1) % 4], B.c[s], hints[s]);
  }
  const f = rings[0], l = rings[rings.length - 1];
  quad(m, f.c[0], f.c[1], f.c[2], f.c[3], f.t.map(v => -v)); quad(m, l.c[0], l.c[1], l.c[2], l.c[3], l.t);
}

/* ---------------- модель ---------------- */
const side = [[-1.0, .35], [1.0, .35], [1.2, .42], [1.32, .62], [1.34, .88], [1.26, 1.08], [1.12, 1.14], [1.16, .96], [1.12, .76], [1.0, .66], [.4, .66], [-.5, .70], [-.8, .80], [-.95, 1.0], [-1.0, 1.22], [-1.1, 1.24], [-1.18, 1.05], [-1.15, .70], [-1.1, .45]];
const trimOuter = [[1.0, .35], [1.2, .42], [1.32, .62], [1.34, .88], [1.26, 1.08], [1.12, 1.14]];
const trimTop = [[1.0, .66], [.4, .66], [-.5, .70], [-.8, .80], [-.95, 1.0], [-1.0, 1.22]];
const trimRear = [[-1.1, .45], [-1.15, .70], [-1.18, 1.05], [-1.1, 1.24]];
const runner = [[-1.3, .12], [-1.2, .05], [.9, .05], [1.2, .10], [1.45, .28], [1.52, .50], [1.44, .68], [1.30, .73]];

for (const s of [-1, 1]) {
  extrude('Sleigh_Red', side, s > 0 ? .54 : -.62, s > 0 ? .62 : -.54);
  sweep('Sleigh_Gold', trimOuter, s * .58, .12, .05);
  sweep('Sleigh_Gold', trimTop, s * .58, .12, .05);
  sweep('Sleigh_Gold', trimRear, s * .58, .12, .05);
  sweep('Sleigh_Gold', runner, s * .5, .1, .07);
  for (const z of [-.85, 0, .85]) box('Sleigh_Gold', s * .5, .2, z, .06, .3, .09);
  box('Sleigh_Light', s * .58, 1.2, 1.18, .12, .1, .12);
  cyl('Sleigh_Wood', [s * .4, .5, 1.0], [s * .35, .56, 3.0], .035, .03);
}
box('Sleigh_DarkRed', 0, .38, -.05, 1.12, .06, 2.15);
box('Sleigh_DarkRed', 0, .66, 1.06, 1.12, .6, .1);
box('Sleigh_DarkRed', 0, .82, -1.08, 1.12, .78, .1);
box('Sleigh_Gold', 0, 1.22, -1.1, 1.12, .06, .14);
box('Sleigh_Seat', 0, .6, .3, 1.0, .22, .5);
box('Sleigh_Seat', 0, .88, .08, 1.0, .45, .12);
box('Sleigh_Cream', 0, .72, .56, 1.02, .05, .05);
box('Sleigh_Cream', 0, .5, .56, 1.02, .04, .05);
box('Sleigh_Cream', 0, 1.12, .08, 1.02, .05, .14);
cyl('Sleigh_Wood', [-.5, .5, 3.0], [.5, .5, 3.0], .03, .03);
ellipsoid('Sleigh_Sack', 0, .86, -.62, .4, .5, .33);
cyl('Sleigh_Sack', [0, 1.28, -.62], [0, 1.5, -.62], .1, .2);
cyl('Sleigh_Gold', [0, 1.28, -.62], [0, 1.34, -.62], .13, .13);
box('Sleigh_GiftGreen', .3, .55, -.3, .26, .24, .26); box('Sleigh_Gold', .3, .55, -.3, .28, .05, .06); box('Sleigh_Gold', .3, .55, -.3, .06, .26, .28);
box('Sleigh_GiftBlue', -.32, .53, -.26, .22, .2, .22); box('Sleigh_Cream', -.32, .53, -.26, .24, .04, .05); box('Sleigh_Cream', -.32, .53, -.26, .05, .22, .24);

/* ---------------- вывод ---------------- */
const out = __dirname, hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255);
let obj = 'mtllib Sleigh.mtl\no Sleigh\n', vn = 0, vi = 0; const lines = [];
for (const m in tris) {
  if (!tris[m].length) continue;
  lines.push(`g ${m}\nusemtl ${m}`);
  for (const [a, b, c] of tris[m]) {
    const n = norm(cross(sub(b, a), sub(c, a)));
    obj += `v ${a.map(v => v.toFixed(4)).join(' ')}\nv ${b.map(v => v.toFixed(4)).join(' ')}\nv ${c.map(v => v.toFixed(4)).join(' ')}\nvn ${n.map(v => v.toFixed(4)).join(' ')}\n`;
    lines.push(`f ${vi + 1}//${vn + 1} ${vi + 2}//${vn + 1} ${vi + 3}//${vn + 1}`); vi += 3; vn++;
  }
}
fs.writeFileSync(path.join(out, 'Sleigh.obj'), obj + lines.join('\n') + '\n');
fs.writeFileSync(path.join(out, 'Sleigh.mtl'), Object.entries(MATS).map(([n, d]) => `newmtl ${n}\nKd ${hex(d.c).map(v => v.toFixed(4)).join(' ')}\nKa 0 0 0\nKs 0 0 0\n${d.emissive ? `Ke ${hex(d.c).map(v => v.toFixed(3)).join(' ')}\n` : ''}d 1\n`).join('\n'));

// GLB
const bufs = [], prims = [], accessors = [], views = []; let off = 0;
for (const m in tris) {
  if (!tris[m].length) continue;
  const pos = [], nor = [];
  for (const [a, b, c] of tris[m]) { const n = norm(cross(sub(b, a), sub(c, a))); for (const p of [a, b, c]) { pos.push(...p); nor.push(...n); } }
  const mn = [1e9, 1e9, 1e9], mx = [-1e9, -1e9, -1e9]; for (let i = 0; i < pos.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], pos[i + k]); mx[k] = Math.max(mx[k], pos[i + k]); }
  const pb = Buffer.from(new Float32Array(pos).buffer), nb = Buffer.from(new Float32Array(nor).buffer);
  views.push({ buffer: 0, byteOffset: off, byteLength: pb.length, target: 34962 }); accessors.push({ bufferView: views.length - 1, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: mn, max: mx }); bufs.push(pb); off += pb.length;
  views.push({ buffer: 0, byteOffset: off, byteLength: nb.length, target: 34962 }); accessors.push({ bufferView: views.length - 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' }); bufs.push(nb); off += nb.length;
  prims.push({ attributes: { POSITION: accessors.length - 2, NORMAL: accessors.length - 1 }, material: Object.keys(MATS).indexOf(m), mode: 4 });
}
const gltf = { asset: { version: '2.0', generator: 'make-sleigh.js' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0, name: 'Sleigh' }], meshes: [{ name: 'Sleigh', primitives: prims }],
  materials: Object.entries(MATS).map(([n, d]) => ({ name: n, pbrMetallicRoughness: { baseColorFactor: [...hex(d.c), 1], metallicFactor: 0, roughnessFactor: .8 }, ...(d.emissive ? { emissiveFactor: hex(d.c) } : {}) })),
  accessors, bufferViews: views, buffers: [{ byteLength: off }] };
let json = Buffer.from(JSON.stringify(gltf)); while (json.length % 4) json = Buffer.concat([json, Buffer.from(' ')]);
const bin = Buffer.concat(bufs), hdr = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
hdr.writeUInt32LE(0x46546C67, 0); hdr.writeUInt32LE(2, 4); hdr.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
jh.writeUInt32LE(json.length, 0); jh.writeUInt32LE(0x4E4F534A, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004E4942, 4);
fs.writeFileSync(path.join(out, 'Sleigh.glb'), Buffer.concat([hdr, jh, json, bh, bin]));
console.log('triangles:', Object.values(tris).reduce((s, t) => s + t.length, 0), 'materials:', Object.keys(tris).filter(m => tris[m].length).length);

import * as THREE from 'three';

// ---------- SDF primitives ----------
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a, b, k) => -smin(-a, -b, k);

// Approximate ellipsoid distance (iq).
function ellipsoid(x, y, z, cx, cy, cz, rx, ry, rz) {
  const px = (x - cx) / rx, py = (y - cy) / ry, pz = (z - cz) / rz;
  const k0 = Math.hypot(px, py, pz);
  const qx = px / rx, qy = py / ry, qz = pz / rz;
  const k1 = Math.hypot(qx, qy, qz);
  return k1 < 1e-6 ? -Math.min(rx, ry, rz) : (k0 * (k0 - 1)) / k1;
}

function capsule(x, y, z, ax, ay, az, bx, by, bz, r) {
  const pax = x - ax, pay = y - ay, paz = z - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = Math.min(1, Math.max(0, (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz)));
  return Math.hypot(pax - bax * h, pay - bay * h, paz - baz * h) - r;
}

// Cheap smooth value noise for the hand-chiselled ice surface.
function hash(i, j, k) {
  let h = (i * 374761393 + j * 668265263 + k * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise3(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const fx = x - i, fy = y - j, fz = z - k;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), w = fz * fz * (3 - 2 * fz);
  const l = (a, b, c) => hash(i + a, j + b, k + c);
  const x00 = l(0, 0, 0) + (l(1, 0, 0) - l(0, 0, 0)) * u;
  const x10 = l(0, 1, 0) + (l(1, 1, 0) - l(0, 1, 0)) * u;
  const x01 = l(0, 0, 1) + (l(1, 0, 1) - l(0, 0, 1)) * u;
  const x11 = l(0, 1, 1) + (l(1, 1, 1) - l(0, 1, 1)) * u;
  const y0 = x00 + (x10 - x00) * v, y1 = x01 + (x11 - x01) * v;
  return (y0 + (y1 - y0) * w) * 2 - 1;
}

// ---------- The skull, facing +Z, units ~ 1 = half skull height ----------
export function skullSDF(px, py, pz) {
  const x = Math.abs(px); // bilateral symmetry
  const y = py, z = pz;

  // cranium + face mass
  let d = ellipsoid(x, y, z, 0, 0.26, -0.1, 0.72, 0.68, 0.86);
  d = smin(d, ellipsoid(x, y, z, 0, -0.3, 0.4, 0.5, 0.5, 0.5), 0.22);
  // cheekbones (zygomatic) sweeping back toward the ear
  d = smin(d, capsule(x, y, z, 0.42, -0.22, 0.62, 0.74, -0.12, 0.04, 0.09), 0.08);
  // brow ridge, hugging the sockets
  d = smin(d, ellipsoid(x, y, z, 0.28, 0.2, 0.6, 0.3, 0.09, 0.2), 0.12);
  // temple hollow
  d = smax(d, -ellipsoid(x, y, z, 1.0, 0.04, 0.2, 0.3, 0.34, 0.36), 0.14);
  // flatten the underside of the upper jaw
  d = smax(d, -py - 0.72, 0.05);

  // eye sockets: deep, squarish pockets
  d = smax(d, -ellipsoid(x, y, z, 0.31, 0.0, 0.72, 0.235, 0.215, 0.36), 0.06);
  // nasal cavity
  d = smax(d, -ellipsoid(x, y, z, 0, -0.3, 0.9, 0.11, 0.18, 0.34), 0.05);
  // under-cheek hollow (canine fossa)
  d = smax(d, -ellipsoid(x, y, z, 0.4, -0.52, 0.78, 0.12, 0.12, 0.14), 0.08);
  // ear opening
  d = smax(d, -ellipsoid(x, y, z, 0.8, -0.18, -0.05, 0.1, 0.1, 0.1), 0.04);

  // mandible: ramus -> body -> chin, chunkier and tucked under the cheekbones
  let m = capsule(x, y, z, 0.64, -0.14, 0.0, 0.56, -0.8, 0.02, 0.095);
  m = smin(m, capsule(x, y, z, 0.56, -0.8, 0.02, 0.24, -0.97, 0.58, 0.09), 0.07);
  m = smin(m, capsule(x, y, z, 0.24, -0.97, 0.58, 0.0, -0.98, 0.66, 0.095), 0.07);
  // coronoid process
  m = smin(m, capsule(x, y, z, 0.6, -0.2, 0.04, 0.54, -0.02, 0.2, 0.05), 0.05);
  d = Math.min(d, m);

  // chiselled irregularity — large facets + fine grain
  const n1 = noise3(px * 3, py * 3, pz * 3);
  const facet = Math.round(n1 * 3) / 3; // stepped -> flat-ish planes with soft crease lines
  d += 0.006 * (0.6 * facet + 0.4 * n1) + 0.0015 * noise3(px * 14, py * 14, pz * 14);
  return d;
}

// ---------- Naive surface nets ----------
export function meshSDF(sdf, min, max, step) {
  const nx = Math.ceil((max[0] - min[0]) / step) + 1;
  const ny = Math.ceil((max[1] - min[1]) / step) + 1;
  const nz = Math.ceil((max[2] - min[2]) / step) + 1;
  const idx = (i, j, k) => i + nx * (j + ny * k);
  const field = new Float32Array(nx * ny * nz);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++)
        field[idx(i, j, k)] = sdf(min[0] + i * step, min[1] + j * step, min[2] + k * step);

  const vertOf = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cidx = (i, j, k) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos = [];
  const corners = [[0,0,0],[1,0,0],[0,1,0],[1,1,0],[0,0,1],[1,0,1],[0,1,1],[1,1,1]];
  const edges = [[0,1],[2,3],[4,5],[6,7],[0,2],[1,3],[4,6],[5,7],[0,4],[1,5],[2,6],[3,7]];
  const v = new Float32Array(8);

  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let mask = 0;
        for (let c = 0; c < 8; c++) {
          v[c] = field[idx(i + corners[c][0], j + corners[c][1], k + corners[c][2])];
          if (v[c] < 0) mask |= 1 << c;
        }
        if (mask === 0 || mask === 255) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of edges) {
          if ((v[a] < 0) === (v[b] < 0)) continue;
          const t = v[a] / (v[a] - v[b]);
          sx += corners[a][0] + (corners[b][0] - corners[a][0]) * t;
          sy += corners[a][1] + (corners[b][1] - corners[a][1]) * t;
          sz += corners[a][2] + (corners[b][2] - corners[a][2]) * t;
          n++;
        }
        vertOf[cidx(i, j, k)] = pos.length / 3;
        pos.push(min[0] + (i + sx / n) * step, min[1] + (j + sy / n) * step, min[2] + (k + sz / n) * step);
      }

  // One quad per sign-changing grid edge, wound so normals face outward (sdf > 0).
  const index = [];
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) index.push(a, c, b, a, d, c);
    else index.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const f0 = field[idx(i, j, k)] < 0;
        if (f0 !== (field[idx(i + 1, j, k)] < 0))
          quad(vertOf[cidx(i, j - 1, k - 1)], vertOf[cidx(i, j, k - 1)], vertOf[cidx(i, j, k)], vertOf[cidx(i, j - 1, k)], !f0);
        if (f0 !== (field[idx(i, j + 1, k)] < 0))
          quad(vertOf[cidx(i - 1, j, k - 1)], vertOf[cidx(i - 1, j, k)], vertOf[cidx(i, j, k)], vertOf[cidx(i, j, k - 1)], !f0);
        if (f0 !== (field[idx(i, j, k + 1)] < 0))
          quad(vertOf[cidx(i - 1, j - 1, k)], vertOf[cidx(i, j - 1, k)], vertOf[cidx(i, j, k)], vertOf[cidx(i - 1, j, k)], !f0);
      }

  // Smooth normals from the field gradient.
  const normals = new Float32Array(pos.length);
  const e = step * 0.6;
  for (let p = 0; p < pos.length; p += 3) {
    const x = pos[p], y = pos[p + 1], z = pos[p + 2];
    const gx = sdf(x + e, y, z) - sdf(x - e, y, z);
    const gy = sdf(x, y + e, z) - sdf(x, y - e, z);
    const gz = sdf(x, y, z + e) - sdf(x, y, z - e);
    const l = Math.hypot(gx, gy, gz) || 1;
    normals[p] = gx / l; normals[p + 1] = gy / l; normals[p + 2] = gz / l;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setIndex(index);
  return geo;
}

// Deterministic PRNG so the carving is identical every load.
function rng(seed) {
  return () => ((seed = Math.imul(seed ^ (seed >>> 15), 2246822519) + 1013904223 | 0) >>> 0) / 4294967295;
}

// Chisel facets: planes tangent to the skull's outer hull, pushed in by a random depth.
function makeChiseledSDF(base, supportMesh) {
  const N = 72, rand = rng(7);
  const dirs = [];
  for (let i = 0; i < N; i++) { // fibonacci sphere, x >= 0 only (skull is symmetric)
    const y = 1 - (2 * (i + 0.5)) / N, r = Math.sqrt(1 - y * y), a = i * 2.399963;
    dirs.push([Math.abs(Math.cos(a) * r), y, Math.sin(a) * r]);
  }
  const pos = supportMesh.attributes.position.array;
  const planes = dirs.map(([nx, ny, nz]) => {
    let h = -Infinity;
    for (let p = 0; p < pos.length; p += 3) if (pos[p + 1] > -0.5) h = Math.max(h, nx * Math.abs(pos[p]) + ny * pos[p + 1] + nz * pos[p + 2]);
    return [nx, ny, nz, h - (0.015 + rand() * 0.04)];
  });
  return (px, py, pz) => {
    const x = Math.abs(px);
    let d = base(px, py, pz);
    if (d > 0.12 || py < -0.45) return d;
    const fade = 0.8 * Math.max(0, -0.05 - py); // planes slide outward lower down: no hard ledge // far from the surface: no need to test planes
    for (let i = 0; i < planes.length; i++) {
      const q = planes[i];
      d = smax(d, q[0] * x + q[1] * py + q[2] * pz - q[3] - fade, 0.012);
    }
    return d;
  };
}

export function buildSkullGeometry(step = 0.02) {
  const min = [-1.05, -1.25, -1.1], max = [1.05, 1.1, 1.15];
  const rough = meshSDF(skullSDF, min, max, 0.05); // only used to measure the hull
  return meshSDF(makeChiseledSDF(skullSDF, rough), min, max, step);
}

/**
 * Photorealistic Sculpted Forearm & Hand GLB Generator (Zero Dependencies)
 * Uses Volumetric SDF Sculpting + Naive Surface Nets + Newton Surface Projection
 * + Auto-Snapped Superficial Veins + Baked Subsurface Cavity AO & Vein Tinting
 *
 * Run:
 *   node build-photoreal-arm.mjs          (High Quality: ~55k triangles, ~2s)
 *   node build-photoreal-arm.mjs --ultra  (Ultra Sculpt: ~135k triangles, ~6s)
 */

import fs from 'fs';
import path from 'path';

const isUltra = process.argv.includes('--ultra');
const VOXEL_SIZE = isUltra ? 0.0175 : 0.0235;

console.log(`🦴 شروع مجسمه‌سازی سه‌بعدی دست و ساعد (حالت: ${isUltra ? 'ULTRA HD' : 'HIGH'})...`);
const t0 = Date.now();

// ============================================================================
// 1. FAST MATH & 3D ORGANIC NOISE UTILITIES
// ============================================================================
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};

// Polynomial smooth min/max for seamless muscle, tendon & finger blending
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) {
  return -smin(-a, -b, k);
}

// Deterministic integer hash for artifact-free 3D value noise
function hash3(ix, iy, iz) {
  let h = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(iz, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function noise3D(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  const fx = x - ix, fy = y - iy, fz = z - iz;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const uz = fz * fz * (3 - 2 * fz);

  const n000 = hash3(ix, iy, iz),         n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz),     n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1),     n101 = hash3(ix + 1, iy, iz + 1);
  const n011 = hash3(ix, iy + 1, iz + 1), n111 = hash3(ix + 1, iy + 1, iz + 1);

  const nx00 = n000 + (n100 - n000) * ux;
  const nx10 = n010 + (n110 - n010) * ux;
  const nx01 = n001 + (n101 - n001) * ux;
  const nx11 = n011 + (n111 - n011) * ux;

  const nxy0 = nx00 + (nx10 - nx00) * uy;
  const nxy1 = nx01 + (nx11 - nx01) * uy;
  return (nxy0 + (nxy1 - nxy0) * uz) * 2.0 - 1.0;
}

function fbm3(x, y, z) {
  let v = 0, amp = 0.52, freq = 1.0;
  for (let i = 0; i < 3; i++) {
    v += amp * noise3D(x * freq, y * freq, z * freq);
    freq *= 2.13;
    amp *= 0.48;
  }
  return v;
}

// ============================================================================
// 2. SDF PRIMITIVES
// ============================================================================
function sdTaperedCapsule(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const baLenSq = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / baLenSq, 0.0, 1.0);
  const dx = pax - bax * h;
  const dy = pay - bay * h;
  const dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz) - (r1 + (r2 - r1) * h);
}

function sdEllipsoid(px, py, pz, cx, cy, cz, rx, ry, rz) {
  const qx = px - cx, qy = py - cy, qz = pz - cz;
  const x0 = qx / rx, y0 = qy / ry, z0 = qz / rz;
  const k0 = Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0);
  const x1 = qx / (rx * rx), y1 = qy / (ry * ry), z1 = qz / (rz * rz);
  const k1 = Math.sqrt(x1 * x1 + y1 * y1 + z1 * z1);
  return k0 * (k0 - 1.0) / (k1 + 1e-6);
}

function sdSegmentDist(px, py, pz, ax, ay, az, bx, by, bz) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const h = clamp((pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz), 0, 1);
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ============================================================================
// 3. ANATOMICAL SKELETON & MUSCLE DEFINITIONS
//    Coordinate frame: Dorsal = +Y, Palmar = -Y, Radial/Thumb = -X, Ulnar = +X
//    Elbow = -Z (-2.45), Wrist = 0.0, Fingertips = +Z (+1.75)
// ============================================================================
const FINGER_CHAINS = [
  // Thumb (Radial, opposable natural curl)
  {
    name: 'thumb',
    pts: [
      [-0.26, -0.05, 0.16, 0.135],
      [-0.45, -0.10, 0.44, 0.104],
      [-0.55, -0.18, 0.72, 0.086],
      [-0.51, -0.27, 0.94, 0.068],
    ],
    nailDir: [-0.45, 0.85, 0.25],
  },
  // Index
  {
    name: 'index',
    pts: [
      [-0.27,  0.02, 0.80, 0.089],
      [-0.30, -0.03, 1.18, 0.075],
      [-0.30, -0.16, 1.44, 0.063],
      [-0.29, -0.30, 1.59, 0.050],
    ],
    nailDir: [0, 0.82, 0.57],
  },
  // Middle
  {
    name: 'middle',
    pts: [
      [-0.08,  0.05, 0.85, 0.092],
      [-0.08, -0.01, 1.27, 0.077],
      [-0.07, -0.16, 1.55, 0.064],
      [-0.06, -0.32, 1.72, 0.051],
    ],
    nailDir: [0, 0.80, 0.60],
  },
  // Ring
  {
    name: 'ring',
    pts: [
      [0.11,  0.03, 0.81, 0.085],
      [0.12, -0.05, 1.20, 0.071],
      [0.11, -0.22, 1.44, 0.059],
      [0.09, -0.38, 1.56, 0.047],
    ],
    nailDir: [0, 0.76, 0.65],
  },
  // Pinky
  {
    name: 'pinky',
    pts: [
      [0.28, -0.02, 0.72, 0.074],
      [0.31, -0.11, 1.03, 0.061],
      [0.29, -0.27, 1.22, 0.051],
      [0.26, -0.41, 1.31, 0.041],
    ],
    nailDir: [0.1, 0.74, 0.66],
  },
];

// Knuckle MCP positions
const KNUCKLES = [
  [-0.27, 0.08, 0.79, 0.078],
  [-0.08, 0.11, 0.84, 0.082],
  [ 0.11, 0.09, 0.80, 0.076],
  [ 0.28, 0.04, 0.71, 0.068],
];

// Base anatomical SDF (without micro-noise or veins — used for fast vein snapping & culling)
function evalBaseArmSDF(x, y, z) {
  // 1. Elbow & Forearm (slightly flexed proximal stump like photogrammetry scan)
  let d = sdTaperedCapsule(x, y, z, 0.02, 0.24, -2.55, 0.0, 0.06, -1.85, 0.44, 0.40);
  // Mid-to-distal forearm (flattened oval cross-section near wrist)
  const wristFlat = mix(1.0, 1.28, smoothstep(-1.5, -0.05, z));
  const dForearm = sdTaperedCapsule(x, y * wristFlat, z, 0.0, 0.05, -1.90, 0.0, 0.0, -0.08, 0.39, 0.25) / wristFlat;
  d = smin(d, dForearm, 0.16);

  // Brachioradialis muscle ridge (radial-dorsal forearm bulge)
  d = smin(d, sdTaperedCapsule(x, y, z, -0.18, 0.17, -2.15, -0.22, 0.06, -0.80, 0.21, 0.12), 0.14);
  // Extensor digitorum belly (dorsal forearm)
  d = smin(d, sdTaperedCapsule(x, y, z, 0.05, 0.18, -2.00, 0.04, 0.08, -0.55, 0.20, 0.11), 0.13);
  // Flexor carpi ulnaris / radialis (palmar-ulnar muscle fullness)
  d = smin(d, sdTaperedCapsule(x, y, z, 0.16, -0.08, -2.05, 0.12, -0.05, -0.65, 0.23, 0.12), 0.15);
  // Olecranon (elbow point)
  d = smin(d, sdEllipsoid(x, y, z, 0.04, 0.34, -2.28, 0.25, 0.20, 0.24), 0.14);

  // Subtle anterior cubital fossa depression (antecubital area)
  const dCubital = sdEllipsoid(x, y, z, -0.04, -0.34, -2.05, 0.20, 0.16, 0.22);
  d = smax(d, -dCubital, 0.10);

  // Wrist bony landmarks: ulnar & radial styloid processes
  d = smin(d, sdEllipsoid(x, y, z,  0.23, 0.09, -0.05, 0.085, 0.075, 0.095), 0.07);
  d = smin(d, sdEllipsoid(x, y, z, -0.24, 0.02, -0.02, 0.085, 0.075, 0.095), 0.07);

  // 2. Palm & Metacarpal Arch (fanning cleanly from wrist to MCP knuckles)
  let dPalm = sdTaperedCapsule(x, y * 1.45, z, -0.12, 0.0, 0.02, -0.27, 0.03, 0.78, 0.17, 0.13) / 1.45;
  dPalm = smin(dPalm, sdTaperedCapsule(x, y * 1.45, z, -0.03, 0.02, 0.02, -0.08, 0.06, 0.83, 0.18, 0.14) / 1.45, 0.10);
  dPalm = smin(dPalm, sdTaperedCapsule(x, y * 1.45, z,  0.06, 0.01, 0.02,  0.11, 0.04, 0.79, 0.17, 0.13) / 1.45, 0.10);
  dPalm = smin(dPalm, sdTaperedCapsule(x, y * 1.45, z,  0.14, -0.02, 0.02, 0.27, -0.01, 0.70, 0.15, 0.11) / 1.45, 0.10);

  // Thenar eminence (meaty thumb muscle pad on palm)
  dPalm = smin(dPalm, sdEllipsoid(x, y, z, -0.25, -0.12, 0.34, 0.19, 0.135, 0.25), 0.09);
  // Hypothenar eminence (pinky-side palmar muscle pad)
  dPalm = smin(dPalm, sdEllipsoid(x, y, z,  0.23, -0.11, 0.38, 0.135, 0.11, 0.28), 0.08);
  // First dorsal interosseous (meaty web between thumb and index)
  dPalm = smin(dPalm, sdEllipsoid(x, y, z, -0.32, 0.02, 0.45, 0.13, 0.095, 0.18), 0.08);
  // Palmar MCP cushions (pads below finger bases)
  dPalm = smin(dPalm, sdTaperedCapsule(x, y, z, -0.24, -0.09, 0.72, 0.24, -0.11, 0.66, 0.095, 0.085), 0.07);

  // Cupped palm hollow carving
  const dHollow = sdEllipsoid(x, y, z, 0.01, -0.23, 0.47, 0.17, 0.13, 0.21);
  dPalm = smax(dPalm, -dHollow, 0.08);

  // Dorsal extensor tendons radiating from wrist to knuckles
  for (let i = 0; i < KNUCKLES.length; i++) {
    const [kx, ky, kz, kr] = KNUCKLES[i];
    const tendon = sdTaperedCapsule(x, y, z, kx * 0.35, 0.10, 0.08, kx, ky + 0.03, kz, 0.024, 0.034);
    dPalm = smin(dPalm, tendon, 0.045);
    // MCP Knuckle bump
    dPalm = smin(dPalm, sdEllipsoid(x, y, z, kx, ky + 0.015, kz, kr * 0.9, kr * 0.78, kr * 0.95), 0.05);
  }

  d = smin(d, dPalm, 0.10);

  // 3. Five Articulated Fingers (hard min between fingers so they NEVER fuse)
  let dFingers = 1e6;
  for (let f = 0; f < FINGER_CHAINS.length; f++) {
    const pts = FINGER_CHAINS[f].pts;
    let df = 1e6;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1];
      const seg = sdTaperedCapsule(x, y, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]);
      df = s === 0 ? seg : smin(df, seg, 0.032);
      // Slight PIP / DIP joint knuckle fullness
      if (s === 0 || s === 1) {
        const j = sdEllipsoid(x, y, z, b[0], b[1] + 0.008, b[2], b[3] * 1.07, b[3] * 1.02, b[3] * 1.12);
        df = smin(df, j, 0.025);
      }
    }
    dFingers = Math.min(dFingers, df);
  }
  // Smooth web join at MCP base, keep fingers crisp elsewhere
  const webK = z < 0.90 ? 0.048 : 0.015;
  d = smin(d, dFingers, webK);

  // 4. Clean proximal anatomical cap cut at elbow
  d = smax(d, -(z + 2.46), 0.045);

  return d;
}

// ============================================================================
// 4. AUTO-SNAPPED CLINICAL VEIN NETWORK
//    Snaps each vein waypoint onto the exact skin surface (SDF = 0) so veins
//    bulge authentically beneath the epidermis & align 100% with IV gameplay.
// ============================================================================
function gradBaseArm(x, y, z) {
  const e = 0.003;
  const gx = evalBaseArmSDF(x + e, y, z) - evalBaseArmSDF(x - e, y, z);
  const gy = evalBaseArmSDF(x, y + e, z) - evalBaseArmSDF(x, y - e, z);
  const gz = evalBaseArmSDF(x, y, z + e) - evalBaseArmSDF(x, y, z - e);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / len, gy / len, gz / len];
}

function snapToSkinSurface(pt, subdermalOffset = -0.004) {
  let [x, y, z] = pt;
  for (let i = 0; i < 8; i++) {
    const d = evalBaseArmSDF(x, y, z);
    const [nx, ny, nz] = gradBaseArm(x, y, z);
    const step = clamp(d, -0.15, 0.15);
    x -= nx * step;
    y -= ny * step;
    z -= nz * step;
    if (Math.abs(d) < 0.0008) break;
  }
  const [nx, ny, nz] = gradBaseArm(x, y, z);
  return [x + nx * subdermalOffset, y + ny * subdermalOffset, z + nz * subdermalOffset];
}

// Approximate anatomical vein paths (auto-snapped onto skin below)
const RAW_VEINS = [
  {
    id: 'dorsal_venous_arch',
    labelFa: 'قوس وریدی پشت دست (Dorsal Venous Arch)',
    radius: 0.015,
    pts: [
      [-0.25, 0.25, 0.64], [-0.17, 0.25, 0.56], [-0.07, 0.25, 0.52],
      [ 0.04, 0.25, 0.53], [ 0.14, 0.25, 0.58], [ 0.22, 0.25, 0.60],
    ],
  },
  {
    id: 'dorsal_metacarpal_radial',
    labelFa: 'ورید متاکارپال رادیال (پشت دست)',
    radius: 0.014,
    pts: [
      [-0.17, 0.25, 0.56], [-0.15, 0.25, 0.38], [-0.18, 0.25, 0.20], [-0.20, 0.25, 0.02],
    ],
  },
  {
    id: 'dorsal_metacarpal_ulnar',
    labelFa: 'ورید متاکارپال اولنار (پشت دست)',
    radius: 0.013,
    pts: [
      [0.14, 0.25, 0.58], [0.10, 0.25, 0.40], [0.06, 0.25, 0.22], [0.08, 0.25, 0.02],
    ],
  },
  {
    id: 'cephalic_vein',
    labelFa: 'ورید سفالیک (Cephalic Vein - ساعد)',
    radius: 0.017,
    pts: [
      [-0.20, 0.25,  0.02], [-0.23, 0.20, -0.30], [-0.26, 0.16, -0.68],
      [-0.29, 0.14, -1.10], [-0.28, 0.12, -1.55], [-0.24, 0.10, -2.00],
    ],
  },
  {
    id: 'basilic_vein',
    labelFa: 'ورید بازیلیک (Basilic Vein - داخلی ساعد)',
    radius: 0.016,
    pts: [
      [0.08, 0.25,  0.02], [0.16, 0.22, -0.35], [0.23, 0.18, -0.75],
      [0.27, 0.14, -1.20], [0.28, 0.10, -1.65], [0.25, 0.06, -2.05],
    ],
  },
  {
    id: 'median_cubital_vein',
    labelFa: 'ورید مدین کوبیتال (Median Cubital - چین آرنج)',
    radius: 0.018,
    pts: [
      [-0.22, -0.25, -1.75], [-0.10, -0.30, -1.92], [0.04, -0.30, -2.04], [0.18, -0.24, -2.12],
    ],
  },
];

// Snap & densify vein splines
const SNAPPED_VEINS = RAW_VEINS.map((v) => {
  const snapped = v.pts.map((p) => snapToSkinSurface(p, -0.003));
  // Subdivide once with midpoint surface snapping for ultra-organic curvature
  const dense = [];
  for (let i = 0; i < snapped.length - 1; i++) {
    const a = snapped[i], b = snapped[i + 1];
    dense.push(a);
    const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
    // Slight organic tortuosity
    mid[0] += Math.sin(mid[2] * 9.0 + i) * 0.010;
    dense.push(snapToSkinSurface(mid, -0.003));
  }
  dense.push(snapped[snapped.length - 1]);
  return { id: v.id, labelFa: v.labelFa, radius: v.radius, points: dense };
});

// Flatten vein segments for fast inner-loop evaluation
const VEIN_SEGMENTS = [];
for (const v of SNAPPED_VEINS) {
  for (let i = 0; i < v.points.length - 1; i++) {
    const a = v.points[i], b = v.points[i + 1];
    VEIN_SEGMENTS.push([
      a[0], a[1], a[2], b[0], b[1], b[2], v.radius,
      Math.min(a[0], b[0]) - 0.08, Math.max(a[0], b[0]) + 0.08,
      Math.min(a[1], b[1]) - 0.08, Math.max(a[1], b[1]) + 0.08,
      Math.min(a[2], b[2]) - 0.08, Math.max(a[2], b[2]) + 0.08,
    ]);
  }
}

function evalVeinProximity(x, y, z) {
  let minDist = 1e6;
  let bulge = 1e6;
  for (let i = 0; i < VEIN_SEGMENTS.length; i++) {
    const s = VEIN_SEGMENTS[i];
    if (x < s[7] || x > s[8] || y < s[9] || y > s[10] || z < s[11] || z > s[12]) continue;
    const dist = sdSegmentDist(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5]);
    const b = dist - s[6];
    if (b < bulge) bulge = b;
    if (dist < minDist) minDist = dist;
  }
  return { minDist, bulge };
}

// ============================================================================
// 5. FULL SCULPTED SDF (BASE + VEIN RIDGES + SKIN WRINKLES + ORGANIC RELIEF)
// ============================================================================
function evalFullArmSDF(x, y, z) {
  let d = evalBaseArmSDF(x, y, z);
  // Early exit far from surface for blazing speed
  if (Math.abs(d) > 0.09) return d;

  // 1. Bulging superficial veins blended organically into skin
  const { bulge } = evalVeinProximity(x, y, z);
  if (bulge < 0.06) {
    d = smin(d, bulge, 0.022);
  }

  // 2. Organic photogrammetry skin/muscle surface micro-undulation
  const macro = fbm3(x * 7.5, y * 7.5, z * 5.5) * 0.0062;
  const micro = noise3D(x * 26.0, y * 26.0, z * 22.0) * 0.0018;
  // Slightly less noise on fingertips so nails stay clean
  const noiseMask = 1.0 - 0.55 * smoothstep(1.15, 1.65, z);
  d += (macro + micro) * noiseMask;

  // 3. Transverse wrist skin creases (dorsal & palmar)
  const wristEnv = Math.exp(-Math.pow((z + 0.02) / 0.11, 2));
  const wristCrease = Math.pow(0.5 + 0.5 * Math.sin(z * 68.0 + noise3D(x * 8, y * 8, z * 8) * 1.4), 6);
  d += wristEnv * wristCrease * 0.0042;

  // 4. Dorsal knuckle & finger joint creases
  if (y > -0.10 && z > 0.65) {
    const jointWave = Math.pow(0.5 + 0.5 * Math.sin(z * 58.0 + x * 4.0), 8);
    const knuckleMask = Math.exp(-Math.pow((z - 0.80) / 0.08, 2)) + Math.exp(-Math.pow((z - 1.21) / 0.07, 2));
    d += clamp(knuckleMask, 0, 1) * jointWave * 0.0032;
  }

  // 5. Palmar flexion lines (life / head / heart creases on -Y palm)
  if (y < -0.02 && z > 0.08 && z < 0.72) {
    const lifeLine = Math.exp(-Math.pow((x + 0.06 + (z - 0.35) * 0.42) / 0.022, 2));
    const headLine = Math.exp(-Math.pow((z - 0.48 + x * 0.25) / 0.020, 2));
    d += (lifeLine * 0.0045 + headLine * 0.0038);
  }

  // 6. Sculpted fingernail ridge on each fingertip
  if (z > 0.75) {
    for (let f = 0; f < FINGER_CHAINS.length; f++) {
      const pts = FINGER_CHAINS[f].pts;
      const dip = pts[2], tip = pts[3];
      const nx = (dip[0] + tip[0] * 1.3) / 2.3;
      const ny = (dip[1] + tip[1] * 1.3) / 2.3 + tip[3] * 0.72;
      const nz = (dip[2] + tip[2] * 1.3) / 2.3;
      const nailD = sdEllipsoid(x, y, z, nx, ny, nz, tip[3] * 0.62, tip[3] * 0.22, tip[3] * 0.95);
      if (nailD < 0.025) {
        d = smin(d, nailD, 0.008);
      }
    }
  }

  return d;
}

function gradFullArm(x, y, z) {
  const e = VOXEL_SIZE * 0.35;
  const gx = evalFullArmSDF(x + e, y, z) - evalFullArmSDF(x - e, y, z);
  const gy = evalFullArmSDF(x, y + e, z) - evalFullArmSDF(x, y - e, z);
  const gz = evalFullArmSDF(x, y, z + e) - evalFullArmSDF(x, y, z - e);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / len, gy / len, gz / len];
}

// ============================================================================
// 6. NAIVE SURFACE NETS MESH EXTRACTION (GUARANTEED WATERTIGHT + OUTWARD CCW)
// ============================================================================
const MIN_X = -0.78, MAX_X =  0.54;
const MIN_Y = -0.60, MAX_Y =  0.64;
const MIN_Z = -2.56, MAX_Z =  1.84;

const NX = Math.ceil((MAX_X - MIN_X) / VOXEL_SIZE);
const NY = Math.ceil((MAX_Y - MIN_Y) / VOXEL_SIZE);
const NZ = Math.ceil((MAX_Z - MIN_Z) / VOXEL_SIZE);

const SX = NX + 1, SY = NY + 1, SZ = NZ + 1;
console.log(`📐 ابعاد شبکه واکسلی: ${SX} × ${SY} × ${SZ} (${((SX * SY * SZ) / 1e6).toFixed(2)} میلیون نمونه)`);

// Sample scalar field
const field = new Float32Array(SX * SY * SZ);
const fIdx = (ix, iy, iz) => ix + SX * (iy + SY * iz);

for (let iz = 0; iz < SZ; iz++) {
  const z = MIN_Z + iz * VOXEL_SIZE;
  for (let iy = 0; iy < SY; iy++) {
    const y = MIN_Y + iy * VOXEL_SIZE;
    const base = SX * (iy + SY * iz);
    for (let ix = 0; ix < SX; ix++) {
      const x = MIN_X + ix * VOXEL_SIZE;
      field[base + ix] = evalFullArmSDF(x, y, z);
    }
  }
}

// 12 cube edges (pairs of corner bitmasks 0..7)
const CUBE_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

const cellVert = new Int32Array(NX * NY * NZ).fill(-1);
const cIdx = (cx, cy, cz) => cx + NX * (cy + NY * cz);

const positions = [];
const normals = [];
const colors = [];

const cornersVal = new Float32Array(8);
const cornersPos = [
  [0,0,0],[1,0,0],[0,1,0],[1,1,0],
  [0,0,1],[1,0,1],[0,1,1],[1,1,1],
];

// Pass 1: Place one vertex per sign-changing cell & Newton-project to exact SDF=0
for (let cz = 0; cz < NZ; cz++) {
  for (let cy = 0; cy < NY; cy++) {
    for (let cx = 0; cx < NX; cx++) {
      let mask = 0;
      for (let k = 0; k < 8; k++) {
        const v = field[fIdx(cx + cornersPos[k][0], cy + cornersPos[k][1], cz + cornersPos[k][2])];
        cornersVal[k] = v;
        if (v < 0) mask |= (1 << k);
      }
      if (mask === 0 || mask === 255) continue;

      let sx = 0, sy = 0, sz = 0, count = 0;
      for (let e = 0; e < 12; e++) {
        const a = CUBE_EDGES[e][0], b = CUBE_EDGES[e][1];
        const va = cornersVal[a], vb = cornersVal[b];
        if ((va < 0) !== (vb < 0)) {
          const t = clamp(va / (va - vb), 0, 1);
          sx += cornersPos[a][0] + (cornersPos[b][0] - cornersPos[a][0]) * t;
          sy += cornersPos[a][1] + (cornersPos[b][1] - cornersPos[a][1]) * t;
          sz += cornersPos[a][2] + (cornersPos[b][2] - cornersPos[a][2]) * t;
          count++;
        }
      }

      let px = MIN_X + (cx + sx / count) * VOXEL_SIZE;
      let py = MIN_Y + (cy + sy / count) * VOXEL_SIZE;
      let pz = MIN_Z + (cz + sz / count) * VOXEL_SIZE;

      // 2 Newton steps onto exact zero-isosurface for razor-sharp veins & creases
      for (let it = 0; it < 2; it++) {
        const d = evalFullArmSDF(px, py, pz);
        const [nx, ny, nz] = gradFullArm(px, py, pz);
        const step = clamp(d, -VOXEL_SIZE * 0.45, VOXEL_SIZE * 0.45);
        px -= nx * step;
        py -= ny * step;
        pz -= nz * step;
      }

      const [nx, ny, nz] = gradFullArm(px, py, pz);

      // Analytical Cavity / Ambient Occlusion along surface normal
      const ao1 = clamp(evalFullArmSDF(px + nx * 0.025, py + ny * 0.025, pz + nz * 0.025) / 0.025, 0, 1);
      const ao2 = clamp(evalFullArmSDF(px + nx * 0.075, py + ny * 0.075, pz + nz * 0.075) / 0.075, 0, 1);
      const ao = clamp(ao1 * 0.55 + ao2 * 0.45, 0.25, 1.0);

      // Bake Linear PBR Skin Albedo (matching warm neutral tone of photogrammetry scan)
      const skinVar = fbm3(px * 9.0 + 3.1, py * 9.0, pz * 7.0);
      let r = 0.62 + skinVar * 0.045;
      let g = 0.44 + skinVar * 0.032;
      let b = 0.34 + skinVar * 0.025;

      // Subtle warm flush on knuckles, fingertips & palmar pads
      const tipWarmth = smoothstep(0.70, 1.55, pz) * 0.12 + smoothstep(0.0, -0.25, py) * 0.06;
      r += tipWarmth * 0.25;
      g -= tipWarmth * 0.05;
      b -= tipWarmth * 0.06;

      // Subdermal teal-blue vein tint directly over sculpted veins
      const { minDist } = evalVeinProximity(px, py, pz);
      const veinMask = 1.0 - smoothstep(0.010, 0.034, minDist);
      if (veinMask > 0.01) {
        r = mix(r, 0.30, veinMask * 0.28);
        g = mix(g, 0.40, veinMask * 0.24);
        b = mix(b, 0.42, veinMask * 0.30);
      }

      // Pale pinkish-ivory fingernails
      if (pz > 0.78) {
        for (let f = 0; f < FINGER_CHAINS.length; f++) {
          const pts = FINGER_CHAINS[f].pts;
          const dip = pts[2], tip = pts[3];
          const mx = (dip[0] + tip[0] * 1.3) / 2.3;
          const my = (dip[1] + tip[1] * 1.3) / 2.3 + tip[3] * 0.72;
          const mz = (dip[2] + tip[2] * 1.3) / 2.3;
          const nd = sdEllipsoid(px, py, pz, mx, my, mz, tip[3] * 0.66, tip[3] * 0.28, tip[3] * 0.98);
          if (nd < 0.012) {
            const nm = 1.0 - smoothstep(-0.005, 0.012, nd);
            r = mix(r, 0.74, nm * 0.65);
            g = mix(g, 0.56, nm * 0.65);
            b = mix(b, 0.49, nm * 0.65);
          }
        }
      }

      // Apply subsurface-warmed Ambient Occlusion (crevices shift slightly warmer/darker)
      const aoR = 0.54 + 0.46 * ao;
      const aoG = 0.48 + 0.52 * ao;
      const aoB = 0.45 + 0.55 * ao;

      const vIndex = positions.length / 3;
      cellVert[cIdx(cx, cy, cz)] = vIndex;
      positions.push(px, py, pz);
      normals.push(nx, ny, nz);
      colors.push(clamp(r * aoR, 0, 1), clamp(g * aoG, 0, 1), clamp(b * aoB, 0, 1));
    }
  }
}

// Pass 2: Emit quads for every interior sign-changing grid edge
const indices = [];
function emitQuad(v0, v1, v2, v3, flip) {
  if (v0 < 0 || v1 < 0 || v2 < 0 || v3 < 0) return;
  if (!flip) {
    indices.push(v0, v1, v2, v0, v2, v3);
  } else {
    indices.push(v0, v3, v2, v0, v2, v1);
  }
}

for (let z = 1; z < NZ; z++) {
  for (let y = 1; y < NY; y++) {
    for (let x = 0; x < NX; x++) {
      const a = field[fIdx(x, y, z)], b = field[fIdx(x + 1, y, z)];
      if ((a < 0) !== (b < 0)) {
        emitQuad(
          cellVert[cIdx(x, y - 1, z - 1)],
          cellVert[cIdx(x, y,     z - 1)],
          cellVert[cIdx(x, y,     z    )],
          cellVert[cIdx(x, y - 1, z    )],
          a >= 0
        );
      }
    }
  }
}

for (let z = 1; z < NZ; z++) {
  for (let y = 0; y < NY; y++) {
    for (let x = 1; x < NX; x++) {
      const a = field[fIdx(x, y, z)], b = field[fIdx(x, y + 1, z)];
      if ((a < 0) !== (b < 0)) {
        emitQuad(
          cellVert[cIdx(x - 1, y, z - 1)],
          cellVert[cIdx(x - 1, y, z    )],
          cellVert[cIdx(x,     y, z    )],
          cellVert[cIdx(x,     y, z - 1)],
          a >= 0
        );
      }
    }
  }
}

for (let z = 0; z < NZ; z++) {
  for (let y = 1; y < NY; y++) {
    for (let x = 1; x < NX; x++) {
      const a = field[fIdx(x, y, z)], b = field[fIdx(x, y, z + 1)];
      if ((a < 0) !== (b < 0)) {
        emitQuad(
          cellVert[cIdx(x - 1, y - 1, z)],
          cellVert[cIdx(x,     y - 1, z)],
          cellVert[cIdx(x,     y,     z)],
          cellVert[cIdx(x - 1, y,     z)],
          a >= 0
        );
      }
    }
  }
}

// ============================================================================
// 7. ZERO-DEPENDENCY BINARY GLB 2.0 WRITER
// ============================================================================
const posArr = new Float32Array(positions);
const normArr = new Float32Array(normals);
const colArr = new Float32Array(colors);
const idxArr = new Uint32Array(indices);

// Exact bounding box required by glTF 2.0 spec
let minX = Infinity, minY = Infinity, minZ = Infinity;
let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
for (let i = 0; i < posArr.length; i += 3) {
  if (posArr[i] < minX) minX = posArr[i];
  if (posArr[i] > maxX) maxX = posArr[i];
  if (posArr[i + 1] < minY) minY = posArr[i + 1];
  if (posArr[i + 1] > maxY) maxY = posArr[i + 1];
  if (posArr[i + 2] < minZ) minZ = posArr[i + 2];
  if (posArr[i + 2] > maxZ) maxZ = posArr[i + 2];
}

const posBuf = Buffer.from(posArr.buffer);
const normBuf = Buffer.from(normArr.buffer);
const colBuf = Buffer.from(colArr.buffer);
const idxBuf = Buffer.from(idxArr.buffer);

const binRaw = Buffer.concat([posBuf, normBuf, colBuf, idxBuf]);
const binPad = (4 - (binRaw.length % 4)) % 4;
const binChunk = binPad ? Buffer.concat([binRaw, Buffer.alloc(binPad)]) : binRaw;

const gltf = {
  asset: { version: '2.0', generator: 'Clinical-SDF-Sculptor-v2' },
  scene: 0,
  scenes: [{ name: 'ClinicalArmScene', nodes: [0] }],
  nodes: [{
    name: 'SculptedForearmAndHand',
    mesh: 0,
    extras: {
      veins: SNAPPED_VEINS,
      anatomyUnits: 'decimeters_approx',
      dorsalAxis: '+Y',
    },
  }],
  meshes: [{
    name: 'ForearmHandMesh',
    primitives: [{
      attributes: { POSITION: 0, NORMAL: 1, COLOR_0: 2 },
      indices: 3,
      material: 0,
      mode: 4,
    }],
  }],
  materials: [{
    name: 'PhotorealHumanSkin',
    pbrMetallicRoughness: {
      baseColorFactor: [1.0, 1.0, 1.0, 1.0],
      metallicFactor: 0.0,
      roughnessFactor: 0.62,
    },
    doubleSided: false,
  }],
  buffers: [{ byteLength: binChunk.length }],
  bufferViews: [
    { buffer: 0, byteOffset: 0, byteLength: posBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length, byteLength: normBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length + normBuf.length, byteLength: colBuf.length, target: 34962 },
    { buffer: 0, byteOffset: posBuf.length + normBuf.length + colBuf.length, byteLength: idxBuf.length, target: 34963 },
  ],
  accessors: [
    { bufferView: 0, componentType: 5126, count: posArr.length / 3, type: 'VEC3', min: [minX, minY, minZ], max: [maxX, maxY, maxZ] },
    { bufferView: 1, componentType: 5126, count: normArr.length / 3, type: 'VEC3' },
    { bufferView: 2, componentType: 5126, count: colArr.length / 3, type: 'VEC3' },
    { bufferView: 3, componentType: 5125, count: idxArr.length, type: 'SCALAR' },
  ],
};

let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.from(' '.repeat(jsonPad))]);

const totalLen = 12 + 8 + jsonBuf.length + 8 + binChunk.length;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0); // "glTF"
header.writeUInt32LE(2, 4);          // version 2
header.writeUInt32LE(totalLen, 8);

const jsonHeader = Buffer.alloc(8);
jsonHeader.writeUInt32LE(jsonBuf.length, 0);
jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

const binHeader = Buffer.alloc(8);
binHeader.writeUInt32LE(binChunk.length, 0);
binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

const glb = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binChunk]);

const outDir = path.resolve('public/models');
fs.mkdirSync(outDir, { recursive: true });
const outFile = path.join(outDir, 'arm_model.glb');
fs.writeFileSync(outFile, glb);

const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
console.log(`✅ فایل سه‌بعدی با موفقیت ساخته شد: ${outFile}`);
console.log(`📊 رئوس: ${(posArr.length / 3).toLocaleString()} | مثلث‌ها: ${(idxArr.length / 3).toLocaleString()} | حجم: ${(glb.length / 1024 / 1024).toFixed(2)} MB | زمان: ${elapsed}s`);
console.log(`🩸 تعداد رگ‌های آناتومیک قفل‌شده در متادیتا: ${SNAPPED_VEINS.length} رگ`);

/**
 * Dual-Model Clinical Forearm & Hand Sculptor (Zero Dependencies)
 * Generates:
 *   1. public/models/arm_posterior_dorsal.glb (Back of hand / Extensor surface up)
 *   2. public/models/arm_anterior_palmar.glb   (Palm / Antecubital fossa surface up)
 *
 * Fixed: Normal human proportional finger lengths, zero clubbing, tapered natural tips.
 * Added: Dense clinical vein networks on both anterior & posterior surfaces.
 */

import fs from 'fs';
import path from 'path';

const isUltra = process.argv.includes('--ultra');
const VOXEL_SIZE = isUltra ? 0.0165 : 0.0225;

console.log(`🦴 شروع مجسمه‌سازی دو مدل دست و ساعد (قدامی + خلفی) | حالت: ${isUltra ? 'Ultra HD' : 'High Quality'}...`);
const tStart = Date.now();

// Math & SDF utilities
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const smoothstep = (e0, e1, x) => {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
};
function smin(a, b, k) {
  const h = Math.max(k - Math.abs(a - b), 0.0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
}
function smax(a, b, k) {
  return -smin(-a, -b, k);
}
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
  const n000 = hash3(ix, iy, iz), n100 = hash3(ix + 1, iy, iz);
  const n010 = hash3(ix, iy + 1, iz), n110 = hash3(ix + 1, iy + 1, iz);
  const n001 = hash3(ix, iy, iz + 1), n101 = hash3(ix + 1, iy, iz + 1);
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
  let v = 0, amp = 0.5, freq = 1.0;
  for (let i = 0; i < 3; i++) {
    v += amp * noise3D(x * freq, y * freq, z * freq);
    freq *= 2.15;
    amp *= 0.46;
  }
  return v;
}
function sdTaperedCapsule(px, py, pz, ax, ay, az, bx, by, bz, r1, r2) {
  const pax = px - ax, pay = py - ay, paz = pz - az;
  const bax = bx - ax, bay = by - ay, baz = bz - az;
  const baLenSq = bax * bax + bay * bay + baz * baz;
  const h = clamp((pax * bax + pay * bay + paz * baz) / baLenSq, 0.0, 1.0);
  const dx = pax - bax * h, dy = pay - bay * h, dz = paz - baz * h;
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

// EXACT NORMAL HUMAN FINGER PROPORTIONS (30% Shorter, No Clubbing, Tapered Tips)
const NATURAL_FINGERS = [
  {
    name: 'thumb',
    pts: [
      [-0.23, -0.04, 0.14, 0.115],
      [-0.36, -0.06, 0.32, 0.092],
      [-0.43, -0.10, 0.48, 0.076],
      [-0.40, -0.16, 0.62, 0.058], // Normal natural length, no bulbous tip
    ],
  },
  {
    name: 'index',
    pts: [
      [-0.23,  0.03, 0.70, 0.078],
      [-0.24, -0.02, 0.94, 0.066],
      [-0.23, -0.10, 1.12, 0.056],
      [-0.21, -0.18, 1.25, 0.044], // Tapered rounded apex
    ],
  },
  {
    name: 'middle',
    pts: [
      [-0.07,  0.04, 0.73, 0.081],
      [-0.06, -0.01, 1.00, 0.069],
      [-0.05, -0.11, 1.20, 0.058],
      [-0.04, -0.20, 1.34, 0.046], // Proportional middle finger
    ],
  },
  {
    name: 'ring',
    pts: [
      [0.09,  0.03, 0.70, 0.076],
      [0.10, -0.02, 0.96, 0.064],
      [0.09, -0.12, 1.14, 0.054],
      [0.07, -0.21, 1.26, 0.043],
    ],
  },
  {
    name: 'pinky',
    pts: [
      [0.23, -0.01, 0.64, 0.066],
      [0.25, -0.08, 0.84, 0.055],
      [0.24, -0.18, 0.99, 0.046],
      [0.21, -0.26, 1.10, 0.036], // Smallest, natural taper
    ],
  },
];

const KNUCKLES = [
  [-0.23, 0.06, 0.69, 0.072],
  [-0.07, 0.08, 0.72, 0.075],
  [ 0.09, 0.07, 0.69, 0.071],
  [ 0.23, 0.03, 0.63, 0.062],
];

// ============================================================================
// ANATOMICAL BASE SDF (COMMON ARM / HAND MESH)
// ============================================================================
function evalBaseArmSDF(x, y, z, isPalmarUp = false) {
  const ySign = isPalmarUp ? -1 : 1;
  const localY = y * ySign;

  // 1. Forearm & Elbow
  let d = sdTaperedCapsule(x, localY, z, 0.02, 0.22, -2.55, 0.0, 0.05, -1.85, 0.42, 0.38);
  const wristFlat = mix(1.0, 1.25, smoothstep(-1.5, -0.05, z));
  const dForearm = sdTaperedCapsule(x, localY * wristFlat, z, 0.0, 0.04, -1.90, 0.0, 0.0, -0.08, 0.37, 0.23) / wristFlat;
  d = smin(d, dForearm, 0.15);

  // Muscles & Brachioradialis
  d = smin(d, sdTaperedCapsule(x, localY, z, -0.16, 0.15, -2.15, -0.20, 0.05, -0.80, 0.20, 0.11), 0.13);
  d = smin(d, sdTaperedCapsule(x, localY, z, 0.04, 0.16, -2.00, 0.03, 0.07, -0.55, 0.19, 0.10), 0.12);
  d = smin(d, sdTaperedCapsule(x, localY, z, 0.15, -0.07, -2.05, 0.11, -0.04, -0.65, 0.21, 0.11), 0.14);
  d = smin(d, sdEllipsoid(x, localY, z, 0.04, 0.32, -2.28, 0.24, 0.19, 0.22), 0.13);

  // Cubital fossa depression
  const dCubital = sdEllipsoid(x, localY, z, -0.04, -0.32, -2.05, 0.19, 0.15, 0.20);
  d = smax(d, -dCubital, 0.09);

  // Styloid processes at wrist
  d = smin(d, sdEllipsoid(x, localY, z,  0.22, 0.08, -0.05, 0.08, 0.07, 0.09), 0.065);
  d = smin(d, sdEllipsoid(x, localY, z, -0.22, 0.02, -0.02, 0.08, 0.07, 0.09), 0.065);

  // 2. Palm & Metacarpals
  let dPalm = sdTaperedCapsule(x, localY * 1.45, z, -0.11, 0.0, 0.02, -0.24, 0.03, 0.68, 0.15, 0.11) / 1.45;
  dPalm = smin(dPalm, sdTaperedCapsule(x, localY * 1.45, z, -0.03, 0.02, 0.02, -0.07, 0.05, 0.72, 0.16, 0.12) / 1.45, 0.09);
  dPalm = smin(dPalm, sdTaperedCapsule(x, localY * 1.45, z,  0.05, 0.01, 0.02,  0.10, 0.04, 0.69, 0.15, 0.11) / 1.45, 0.09);
  dPalm = smin(dPalm, sdTaperedCapsule(x, localY * 1.45, z,  0.13, -0.02, 0.02, 0.24, -0.01, 0.62, 0.13, 0.10) / 1.45, 0.09);

  // Muscle eminences
  dPalm = smin(dPalm, sdEllipsoid(x, localY, z, -0.22, -0.11, 0.28, 0.17, 0.12, 0.22), 0.08);
  dPalm = smin(dPalm, sdEllipsoid(x, localY, z,  0.20, -0.10, 0.32, 0.12, 0.10, 0.24), 0.07);
  dPalm = smin(dPalm, sdEllipsoid(x, localY, z, -0.28, 0.02, 0.38, 0.11, 0.08, 0.15), 0.07);

  // Extensor tendon ridges on dorsal side
  if (!isPalmarUp) {
    for (let i = 0; i < KNUCKLES.length; i++) {
      const [kx, ky, kz, kr] = KNUCKLES[i];
      const tendon = sdTaperedCapsule(x, localY, z, kx * 0.35, 0.09, 0.08, kx, ky + 0.02, kz, 0.020, 0.028);
      dPalm = smin(dPalm, tendon, 0.04);
      dPalm = smin(dPalm, sdEllipsoid(x, localY, z, kx, ky + 0.01, kz, kr * 0.85, kr * 0.72, kr * 0.90), 0.04);
    }
  }

  d = smin(d, dPalm, 0.09);

  // 3. Proportional Fingers (separated, natural lengths, no clubbing)
  let dFingers = 1e6;
  for (let f = 0; f < NATURAL_FINGERS.length; f++) {
    const pts = NATURAL_FINGERS[f].pts;
    let df = 1e6;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1];
      const seg = sdTaperedCapsule(x, localY, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]);
      df = s === 0 ? seg : smin(df, seg, 0.028);
      if (s === 0 || s === 1) {
        const j = sdEllipsoid(x, localY, z, b[0], b[1] + 0.005, b[2], b[3] * 1.05, b[3] * 0.98, b[3] * 1.08);
        df = smin(df, j, 0.022);
      }
    }
    dFingers = Math.min(dFingers, df);
  }

  const webK = z < 0.75 ? 0.042 : 0.012;
  d = smin(d, dFingers, webK);
  d = smax(d, -(z + 2.45), 0.04);

  return d;
}

// Helper to snap vein waypoints to skin surface
function snapToSkinSurface(pt, isPalmarUp, offset = -0.003) {
  let [x, y, z] = pt;
  const e = 0.003;
  for (let i = 0; i < 7; i++) {
    const d = evalBaseArmSDF(x, y, z, isPalmarUp);
    const gx = evalBaseArmSDF(x + e, y, z, isPalmarUp) - evalBaseArmSDF(x - e, y, z, isPalmarUp);
    const gy = evalBaseArmSDF(x, y + e, z, isPalmarUp) - evalBaseArmSDF(x, y - e, z, isPalmarUp);
    const gz = evalBaseArmSDF(x, y, z + e, isPalmarUp) - evalBaseArmSDF(x, y, z - e, isPalmarUp);
    const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    const nx = gx / len, ny = gy / len, nz = gz / len;
    x -= nx * d;
    y -= ny * d;
    z -= nz * d;
  }
  const gx = evalBaseArmSDF(x + e, y, z, isPalmarUp) - evalBaseArmSDF(x - e, y, z, isPalmarUp);
  const gy = evalBaseArmSDF(x, y + e, z, isPalmarUp) - evalBaseArmSDF(x, y - e, z, isPalmarUp);
  const gz = evalBaseArmSDF(x, y, z + e, isPalmarUp) - evalBaseArmSDF(x, y, z - e, isPalmarUp);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [x + (gx / len) * offset, y + (gy / len) * offset, z + (gz / len) * offset];
}

// ============================================================================
// VEIN NETWORK DEFINITIONS
// ============================================================================

// POSTERIOR (DORSAL) VEINS - 11 Interconnected Veins
const DORSAL_VEIN_CONFIGS = [
  { id: 'dorsal_arch_center', labelFa: 'قوس وریدی پشت دست - مرکزی', radius: 0.015, pts: [[-0.18,0.22,0.52], [-0.08,0.23,0.48], [0.04,0.23,0.49], [0.15,0.21,0.53]] },
  { id: 'dorsal_arch_radial', labelFa: 'قوس وریدی پشت دست - رادیال', radius: 0.014, pts: [[-0.24,0.20,0.56], [-0.20,0.22,0.54], [-0.14,0.23,0.51]] },
  { id: 'dorsal_arch_ulnar', labelFa: 'قوس وریدی پشت دست - اولنار', radius: 0.014, pts: [[0.15,0.21,0.53], [0.21,0.19,0.55], [0.25,0.16,0.54]] },
  { id: 'metacarpal_1_thumb', labelFa: 'ورید متاکارپال اول (شست)', radius: 0.012, pts: [[-0.34,0.12,0.34], [-0.26,0.20,0.24], [-0.23,0.19,0.12]] },
  { id: 'metacarpal_2_radial', labelFa: 'ورید متاکارپال دوم', radius: 0.013, pts: [[-0.18,0.22,0.52], [-0.15,0.20,0.34], [-0.17,0.18,0.18], [-0.21,0.17,0.02]] },
  { id: 'metacarpal_3_mid', labelFa: 'ورید متاکارپال سوم (میانی)', radius: 0.014, pts: [[-0.05,0.23,0.48], [-0.04,0.20,0.32], [-0.06,0.18,0.15], [-0.07,0.17,0.01]] },
  { id: 'metacarpal_4_ulnar', labelFa: 'ورید متاکارپال چهارم', radius: 0.013, pts: [[0.10,0.22,0.50], [0.08,0.19,0.32], [0.05,0.17,0.16], [0.04,0.16,0.00]] },
  { id: 'cephalic_dorsal', labelFa: 'ورید سفالیک - خلفی رادیال', radius: 0.017, pts: [[-0.21,0.17,0.02], [-0.23,0.16,-0.32], [-0.25,0.13,-0.68], [-0.27,0.11,-1.15], [-0.26,0.10,-1.65], [-0.23,0.08,-2.05]] },
  { id: 'accessory_cephalic', labelFa: 'ورید سفالیک فرعی (خلفی)', radius: 0.014, pts: [[-0.07,0.17,0.01], [-0.12,0.16,-0.38], [-0.17,0.13,-0.75], [-0.21,0.11,-1.20]] },
  { id: 'basilic_dorsal', labelFa: 'ورید بازیلیک - خلفی اولنار', radius: 0.016, pts: [[0.08,0.16,0.00], [0.14,0.16,-0.34], [0.20,0.14,-0.72], [0.24,0.11,-1.18], [0.26,0.09,-1.62], [0.24,0.07,-2.02]] },
  { id: 'dorsal_network_comm', labelFa: 'شاخه ارتباطی شبکه خلفی ساعد', radius: 0.011, pts: [[-0.12,0.16,-0.38], [-0.02,0.18,-0.55], [0.10,0.17,-0.62], [0.18,0.15,-0.70]] },
];

// ANTERIOR (PALMAR) VEINS - 11 Interconnected Veins (snapped to Palm & Antecubital Fossa +Y surface)
const ANTERIOR_VEIN_CONFIGS = [
  { id: 'median_cubital_main', labelFa: 'ورید مدین کوبیتال (Antecubital - اصلی)', radius: 0.019, pts: [[-0.21, 0.18,-1.72], [-0.12, 0.22,-1.84], [0.03, 0.22,-1.92], [0.16, 0.18,-1.98]] },
  { id: 'cephalic_anterior', labelFa: 'ورید سفالیک (قدامی رادیال)', radius: 0.017, pts: [[-0.18, 0.16,0.02], [-0.20, 0.15,-0.42], [-0.23, 0.16,-0.88], [-0.25, 0.17,-1.35], [-0.24, 0.18,-1.72], [-0.21, 0.16,-2.12]] },
  { id: 'basilic_anterior', labelFa: 'ورید بازیلیک (قدامی اولنار)', radius: 0.017, pts: [[0.16, 0.16,0.01], [0.19, 0.15,-0.40], [0.23, 0.16,-0.85], [0.26, 0.17,-1.32], [0.24, 0.18,-1.76], [0.18, 0.16,-2.08]] },
  { id: 'median_antebrachial', labelFa: 'ورید آنته‌براکیال میانی (ساعد)', radius: 0.014, pts: [[-0.02, 0.16,0.02], [-0.01, 0.16,-0.32], [-0.02, 0.17,-0.72], [-0.03, 0.18,-1.15], [-0.05, 0.20,-1.55], [-0.02, 0.21,-1.82]] },
  { id: 'median_cephalic_branch', labelFa: 'شاخه مدین سفالیک', radius: 0.013, pts: [[-0.05, 0.20,-1.55], [-0.12, 0.19,-1.65], [-0.21, 0.18,-1.72]] },
  { id: 'median_basilic_branch', labelFa: 'شاخه مدین بازیلیک', radius: 0.014, pts: [[-0.05, 0.20,-1.55], [0.06, 0.19,-1.68], [0.16, 0.18,-1.98]] },
  { id: 'volar_wrist_radial', labelFa: 'ورید سطحی مچ - رادیال', radius: 0.012, pts: [[-0.18, 0.16,0.02], [-0.12, 0.14,0.15], [-0.10, 0.13,0.30]] },
  { id: 'volar_wrist_ulnar', labelFa: 'ورید سطحی مچ - اولنار', radius: 0.012, pts: [[0.16, 0.16,0.01], [0.11, 0.14,0.14], [0.08, 0.13,0.28]] },
  { id: 'palmar_superficial_arch', labelFa: 'قوس وریدی سطحی کف دست', radius: 0.011, pts: [[-0.12, 0.14,0.26], [-0.05, 0.15,0.38], [0.04, 0.15,0.36], [0.11, 0.13,0.24]] },
  { id: 'palmar_digital_1', labelFa: 'شاخه وریدی کف دست - بین انگشتی ۱', radius: 0.009, pts: [[-0.12, 0.14,0.26], [-0.16, 0.11,0.52]] },
  { id: 'palmar_digital_2', labelFa: 'شاخه وریدی کف دست - بین انگشتی ۲', radius: 0.009, pts: [[-0.05, 0.15,0.38], [-0.04, 0.11,0.56]] },
];

function generateVeinSegmentData(snappedVeins) {
  const segments = [];
  for (const v of snappedVeins) {
    for (let i = 0; i < v.points.length - 1; i++) {
      const a = v.points[i], b = v.points[i + 1];
      segments.push([
        a[0], a[1], a[2], b[0], b[1], b[2], v.radius,
        Math.min(a[0], b[0]) - 0.06, Math.max(a[0], b[0]) + 0.06,
        Math.min(a[1], b[1]) - 0.06, Math.max(a[1], b[1]) + 0.06,
        Math.min(a[2], b[2]) - 0.06, Math.max(a[2], b[2]) + 0.06,
      ]);
    }
  }
  return segments;
}

// ============================================================================
// FULL SCULPTED SDF (BASE + VEINS + MICRO TEXTURE)
// ============================================================================
function evalFullArmSDF(x, y, z, isPalmarUp, veinSegments) {
  let d = evalBaseArmSDF(x, y, z, isPalmarUp);
  if (Math.abs(d) > 0.08) return d;

  // Bulging superficial veins
  let minVeinDist = 1e6;
  let minBulge = 1e6;
  for (let i = 0; i < veinSegments.length; i++) {
    const s = veinSegments[i];
    if (x < s[7] || x > s[8] || y < s[9] || y > s[10] || z < s[11] || z > s[12]) continue;
    const dist = sdSegmentDist(x, y, z, s[0], s[1], s[2], s[3], s[4], s[5]);
    const b = dist - s[6];
    if (b < minBulge) minBulge = b;
    if (dist < minVeinDist) minVeinDist = dist;
  }

  if (minBulge < 0.05) {
    d = smin(d, minBulge, 0.020);
  }

  // Micro organic skin relief
  const macro = fbm3(x * 7.5, y * 7.5, z * 5.5) * 0.0055;
  const micro = noise3D(x * 25.0, y * 25.0, z * 22.0) * 0.0015;
  const noiseMask = 1.0 - 0.50 * smoothstep(0.95, 1.35, z);
  d += (macro + micro) * noiseMask;

  // Natural joint & skin creases
  const wristEnv = Math.exp(-Math.pow((z + 0.02) / 0.10, 2));
  const wristCrease = Math.pow(0.5 + 0.5 * Math.sin(z * 65.0 + noise3D(x * 8, y * 8, z * 8) * 1.3), 5);
  d += wristEnv * wristCrease * 0.0035;

  // Finger joint creases
  if (z > 0.60) {
    const jointWave = Math.pow(0.5 + 0.5 * Math.sin(z * 56.0 + x * 3.5), 6);
    const kMask = Math.exp(-Math.pow((z - 0.70) / 0.07, 2)) + Math.exp(-Math.pow((z - 1.00) / 0.06, 2));
    d += clamp(kMask, 0, 1) * jointWave * 0.0028;
  }

  return d;
}

function gradFullArm(x, y, z, isPalmarUp, veinSegments) {
  const e = VOXEL_SIZE * 0.35;
  const gx = evalFullArmSDF(x + e, y, z, isPalmarUp, veinSegments) - evalFullArmSDF(x - e, y, z, isPalmarUp, veinSegments);
  const gy = evalFullArmSDF(x, y + e, z, isPalmarUp, veinSegments) - evalFullArmSDF(x, y - e, z, isPalmarUp, veinSegments);
  const gz = evalFullArmSDF(x, y, z + e, isPalmarUp, veinSegments) - evalFullArmSDF(x, y, z - e, isPalmarUp, veinSegments);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / len, gy / len, gz / len];
}

// ============================================================================
// MESH GENERATOR & GLB EXPORTER
// ============================================================================
function buildModelFile(filename, isPalmarUp, veinConfigs) {
  console.log(`🔨 پردازش مدل: ${filename}...`);

  // Snap & densify vein waypoints
  const snappedVeins = veinConfigs.map((v) => {
    const snapped = v.pts.map((p) => snapToSkinSurface(p, isPalmarUp, -0.003));
    const dense = [];
    for (let i = 0; i < snapped.length - 1; i++) {
      const a = snapped[i], b = snapped[i + 1];
      dense.push(a);
      const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
      mid[0] += Math.sin(mid[2] * 8.0 + i) * 0.007;
      dense.push(snapToSkinSurface(mid, isPalmarUp, -0.003));
    }
    dense.push(snapped[snapped.length - 1]);
    return { id: v.id, labelFa: v.labelFa, radius: v.radius, points: dense };
  });

  const veinSegments = generateVeinSegmentData(snappedVeins);

  // Voxel Grid Dimensions
  const MIN_X = -0.70, MAX_X =  0.50;
  const MIN_Y = -0.55, MAX_Y =  0.58;
  const MIN_Z = -2.55, MAX_Z =  1.42;

  const NX = Math.ceil((MAX_X - MIN_X) / VOXEL_SIZE);
  const NY = Math.ceil((MAX_Y - MIN_Y) / VOXEL_SIZE);
  const NZ = Math.ceil((MAX_Z - MIN_Z) / VOXEL_SIZE);
  const SX = NX + 1, SY = NY + 1, SZ = NZ + 1;

  const field = new Float32Array(SX * SY * SZ);
  const fIdx = (ix, iy, iz) => ix + SX * (iy + SY * iz);

  for (let iz = 0; iz < SZ; iz++) {
    const z = MIN_Z + iz * VOXEL_SIZE;
    for (let iy = 0; iy < SY; iy++) {
      const y = MIN_Y + iy * VOXEL_SIZE;
      const base = SX * (iy + SY * iz);
      for (let ix = 0; ix < SX; ix++) {
        const x = MIN_X + ix * VOXEL_SIZE;
        field[base + ix] = evalFullArmSDF(x, y, z, isPalmarUp, veinSegments);
      }
    }
  }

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

  // Surface Net extraction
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

        // Newton projection
        for (let it = 0; it < 2; it++) {
          const d = evalFullArmSDF(px, py, pz, isPalmarUp, veinSegments);
          const [nx, ny, nz] = gradFullArm(px, py, pz, isPalmarUp, veinSegments);
          const step = clamp(d, -VOXEL_SIZE * 0.45, VOXEL_SIZE * 0.45);
          px -= nx * step;
          py -= ny * step;
          pz -= nz * step;
        }

        const [nx, ny, nz] = gradFullArm(px, py, pz, isPalmarUp, veinSegments);

        // AO & Cavity
        const ao1 = clamp(evalFullArmSDF(px + nx * 0.022, py + ny * 0.022, pz + nz * 0.022, isPalmarUp, veinSegments) / 0.022, 0, 1);
        const ao2 = clamp(evalFullArmSDF(px + nx * 0.070, py + ny * 0.070, pz + nz * 0.070, isPalmarUp, veinSegments) / 0.070, 0, 1);
        const ao = clamp(ao1 * 0.55 + ao2 * 0.45, 0.28, 1.0);

        // Natural Skin Color
        const skinVar = fbm3(px * 9.0 + 2.5, py * 8.5, pz * 7.0);
        let r = 0.63 + skinVar * 0.040;
        let g = 0.45 + skinVar * 0.028;
        let b = 0.35 + skinVar * 0.022;

        const warmTone = smoothstep(0.60, 1.25, pz) * 0.10;
        r += warmTone * 0.22;
        g -= warmTone * 0.03;
        b -= warmTone * 0.04;

        // Subdermal Vein Tint
        let minVeinD = 1e6;
        for (let i = 0; i < veinSegments.length; i++) {
          const s = veinSegments[i];
          const dist = sdSegmentDist(px, py, pz, s[0], s[1], s[2], s[3], s[4], s[5]);
          if (dist < minVeinD) minVeinD = dist;
        }
        const vTint = 1.0 - smoothstep(0.008, 0.032, minVeinD);
        if (vTint > 0.01) {
          r = mix(r, 0.32, vTint * 0.25);
          g = mix(g, 0.42, vTint * 0.22);
          b = mix(b, 0.45, vTint * 0.28);
        }

        // Proportional fingernails on dorsal side
        if (!isPalmarUp && pz > 0.65) {
          for (let f = 0; f < NATURAL_FINGERS.length; f++) {
            const pts = NATURAL_FINGERS[f].pts;
            const tip = pts[3];
            const nd = sdEllipsoid(px, py, pz, tip[0], tip[1] + 0.015, tip[2] - 0.02, tip[3] * 0.65, tip[3] * 0.25, tip[3] * 0.75);
            if (nd < 0.010) {
              const nm = 1.0 - smoothstep(-0.005, 0.010, nd);
              r = mix(r, 0.72, nm * 0.62);
              g = mix(g, 0.55, nm * 0.62);
              b = mix(b, 0.48, nm * 0.62);
            }
          }
        }

        const vIndex = positions.length / 3;
        cellVert[cIdx(cx, cy, cz)] = vIndex;
        positions.push(px, py, pz);
        normals.push(nx, ny, nz);
        colors.push(clamp(r * ao, 0, 1), clamp(g * ao, 0, 1), clamp(b * ao, 0, 1));
      }
    }
  }

  // Quads emission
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

  // GLB Export
  const posArr = new Float32Array(positions);
  const normArr = new Float32Array(normals);
  const colArr = new Float32Array(colors);
  const idxArr = new Uint32Array(indices);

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
    asset: { version: '2.0', generator: 'Clinical-SDF-Sculptor-v2.1' },
    scene: 0,
    scenes: [{ name: 'ClinicalArmScene', nodes: [0] }],
    nodes: [{
      name: isPalmarUp ? 'AnteriorPalmarForearmAndHand' : 'PosteriorDorsalForearmAndHand',
      mesh: 0,
      extras: {
        veins: snappedVeins,
        surfaceType: isPalmarUp ? 'anterior_palmar_antecubital' : 'posterior_dorsal',
        anatomyUnits: 'decimeters_approx',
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
        roughnessFactor: 0.60,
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
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  const glb = Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binChunk]);

  const outDir = path.resolve('public/models');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, filename);
  fs.writeFileSync(outFile, glb);

  console.log(`✅ فایل ذخیره شد: ${outFile}`);
  console.log(`📊 رئوس: ${(posArr.length / 3).toLocaleString()} | مثلث‌ها: ${(idxArr.length / 3).toLocaleString()} | حجم: ${(glb.length / 1024 / 1024).toFixed(2)} MB`);
}

const CUBE_EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
];

// RUN DUAL EXPORTS
buildModelFile('arm_posterior_dorsal.glb', false, DORSAL_VEIN_CONFIGS);
buildModelFile('arm_anterior_palmar.glb', true, ANTERIOR_VEIN_CONFIGS);

console.log(`\n🎉 عملیات با موفقیت به پایان رسید! زمان کل: ${((Date.now() - tStart) / 1000).toFixed(2)} ثانیه.`);
console.log(`📍 هر دو فایل در پوشه public/models/ ساخته شدند:`);
console.log(`👉 arm_posterior_dorsal.glb (پشت دست / رگ‌گیری متاکارپال و سفالیک)`);
console.log(`👉 arm_anterior_palmar.glb (جلوی دست و آرنج / رگ‌گیری کوبیتال و آنته‌براکیال)`);

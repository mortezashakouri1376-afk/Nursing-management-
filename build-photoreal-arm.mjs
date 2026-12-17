/**
 * Dual-Model Clinical Forearm & Hand Sculptor
 * By default generates:
 *   1. public/models/arm_posterior_dorsal.glb (Back of hand / Extensor surface up)
 *   2. public/models/arm_anterior_palmar.glb   (Palm / Antecubital fossa surface up)
 * Use --posterior-only / --anterior-only to generate one surface.
 * Use --phenotype <young|elderly|obese|pediatric> for a reusable body-habitus preset.
 * Use --all-phenotypes to generate both surfaces for all presets plus a JSON manifest.
 * Export meshes are topology-checked and simplified to at most 50,000 triangles.
 *
 * Fixed: Normal human proportional finger lengths, zero clubbing, tapered natural tips.
 * Added: Dense clinical vein networks on both anterior & posterior surfaces.
 */

import fs from 'fs';
import path from 'path';
import { TextDecoder } from 'node:util';
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

const isUltra = process.argv.includes('--ultra');
const posteriorOnly = process.argv.includes('--posterior-only');
const anteriorOnly = process.argv.includes('--anterior-only');
const allPhenotypes = process.argv.includes('--all-phenotypes');
const phenotypeArg = process.argv.indexOf('--phenotype');
const requestedPhenotype = phenotypeArg >= 0 ? process.argv[phenotypeArg + 1] : null;
if (posteriorOnly && anteriorOnly) {
  throw new Error('--posterior-only and --anterior-only cannot be used together.');
}
if (allPhenotypes && requestedPhenotype) {
  throw new Error('--all-phenotypes and --phenotype cannot be used together.');
}
if (phenotypeArg >= 0 && !requestedPhenotype) {
  throw new Error('--phenotype requires one of: young, elderly, obese, pediatric.');
}
const VOXEL_SIZE = isUltra ? 0.0115 : 0.015;
const MAX_EXPORT_TRIANGLES = 50000;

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

const PHENOTYPE_PRESETS = Object.freeze({
  young: Object.freeze({
    id: 'young',
    labelFa: 'جوان',
    forearmLength: 1.0,
    handLength: 1.0,
    armWidth: 1.0,
    handWidth: 1.0,
    armDepth: 1.0,
    handDepth: 1.0,
    fingerThickness: 1.0,
    subcutaneousDepth: 0.003,
    veinRadiusScale: 1.0,
    veinProminenceScale: 1.0,
    voxelScale: 1.0,
  }),
  elderly: Object.freeze({
    id: 'elderly',
    labelFa: 'پیر',
    forearmLength: 0.95,
    handLength: 0.96,
    armWidth: 0.92,
    handWidth: 0.94,
    armDepth: 0.86,
    handDepth: 0.88,
    fingerThickness: 0.91,
    subcutaneousDepth: 0.0015,
    veinRadiusScale: 0.94,
    veinProminenceScale: 1.12,
    voxelScale: 0.86,
  }),
  obese: Object.freeze({
    id: 'obese',
    labelFa: 'چاق',
    forearmLength: 1.02,
    handLength: 1.0,
    armWidth: 1.18,
    handWidth: 1.10,
    armDepth: 1.30,
    handDepth: 1.20,
    fingerThickness: 1.08,
    subcutaneousDepth: 0.024,
    veinRadiusScale: 1.05,
    veinProminenceScale: 0.30,
    voxelScale: 1.08,
  }),
  pediatric: Object.freeze({
    id: 'pediatric',
    labelFa: 'کودک',
    forearmLength: 0.72,
    handLength: 0.70,
    armWidth: 0.68,
    handWidth: 0.74,
    armDepth: 0.66,
    handDepth: 0.70,
    fingerThickness: 0.76,
    subcutaneousDepth: 0.002,
    veinRadiusScale: 0.68,
    veinProminenceScale: 0.82,
    voxelScale: 0.68,
  }),
});

if (requestedPhenotype && !PHENOTYPE_PRESETS[requestedPhenotype]) {
  throw new Error(
    `Unknown phenotype "${requestedPhenotype}". Use: ${Object.keys(PHENOTYPE_PRESETS).join(', ')}.`
  );
}

const phenotypeNames = allPhenotypes
  ? Object.keys(PHENOTYPE_PRESETS)
  : requestedPhenotype
    ? [requestedPhenotype]
    : [];
console.log(
  `🦴 شروع ساخت مدل ${phenotypeNames.length ? phenotypeNames.join('، ') : 'پایه'} | ` +
  `سطح: ${posteriorOnly ? 'خلفی' : anteriorOnly ? 'قدامی' : 'هر دو'} | ` +
  `حالت: ${isUltra ? 'Ultra HD' : 'High Quality'}...`
);

// ============================================================================
// ANATOMICAL BASE SDF (COMMON ARM / HAND MESH)
// ============================================================================
function evalCanonicalBaseArmSDF(x, y, z, isPalmarUp = false) {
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
  const fingerWebBlend = mix(0.002, 0.024, 1 - smoothstep(0.68, 0.86, z));
  for (let f = 0; f < NATURAL_FINGERS.length; f++) {
    const pts = NATURAL_FINGERS[f].pts;
    let df = 1e6;
    for (let s = 0; s < pts.length - 1; s++) {
      const a = pts[s], b = pts[s + 1];
      const seg = sdTaperedCapsule(x, localY, z, a[0], a[1], a[2], b[0], b[1], b[2], a[3], b[3]);
      const segmentBlend = isPalmarUp ? 0.028 : 0.032;
      df = s === 0 ? seg : smin(df, seg, segmentBlend);
      if (s === 0 || s === 1) {
        const j = sdEllipsoid(x, localY, z, b[0], b[1] + 0.005, b[2], b[3] * 1.05, b[3] * 0.98, b[3] * 1.08);
        df = smin(df, j, isPalmarUp ? 0.022 : 0.026);
      }
    }
    if (f === 0) dFingers = df;
    else if (isPalmarUp) dFingers = Math.min(dFingers, df);
    else dFingers = smin(dFingers, df, fingerWebBlend);
  }

  const webK = isPalmarUp
    ? z < 0.75
      ? 0.042
      : 0.012
    : mix(0.012, 0.028, 1 - smoothstep(0.58, 0.84, z));
  d = smin(d, dFingers, webK);
  d = smax(d, -(z + 2.45), 0.04);

  return d;
}

function phenotypeScalesAtZ(z, profile) {
  const isHand = z >= 0;
  const baseZ = z / (isHand ? profile.handLength : profile.forearmLength);
  const isFinger = isHand && baseZ >= 0.58;
  return {
    x: (isHand ? profile.handWidth : profile.armWidth) * (isFinger ? profile.fingerThickness : 1),
    y: (isHand ? profile.handDepth : profile.armDepth) * (isFinger ? profile.fingerThickness : 1),
    z: isHand ? profile.handLength : profile.forearmLength,
  };
}

function phenotypePointToWorld(point, profile) {
  const [x, y, z] = point;
  const scales = phenotypeScalesAtZ(z, profile);
  return [x * scales.x, y * scales.y, z * scales.z];
}

function evalBaseArmSDF(x, y, z, isPalmarUp = false, profile = PHENOTYPE_PRESETS.young) {
  const scales = phenotypeScalesAtZ(z, profile);
  const canonicalDistance = evalCanonicalBaseArmSDF(x / scales.x, y / scales.y, z / scales.z, isPalmarUp);
  return canonicalDistance * Math.min(scales.x, scales.y, scales.z);
}

// Helper to snap vein waypoints to skin surface
function snapToSkinSurface(pt, isPalmarUp, profile, offset = -profile.subcutaneousDepth) {
  let [x, y, z] = pt;
  const e = 0.003 * Math.min(
    profile.forearmLength,
    profile.handLength,
    profile.armWidth,
    profile.handWidth,
    profile.armDepth,
    profile.handDepth
  );
  for (let i = 0; i < 7; i++) {
    const d = evalBaseArmSDF(x, y, z, isPalmarUp, profile);
    const gx = evalBaseArmSDF(x + e, y, z, isPalmarUp, profile) - evalBaseArmSDF(x - e, y, z, isPalmarUp, profile);
    const gy = evalBaseArmSDF(x, y + e, z, isPalmarUp, profile) - evalBaseArmSDF(x, y - e, z, isPalmarUp, profile);
    const gz = evalBaseArmSDF(x, y, z + e, isPalmarUp, profile) - evalBaseArmSDF(x, y, z - e, isPalmarUp, profile);
    const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
    const nx = gx / len, ny = gy / len, nz = gz / len;
    x -= nx * d;
    y -= ny * d;
    z -= nz * d;
  }
  const gx = evalBaseArmSDF(x + e, y, z, isPalmarUp, profile) - evalBaseArmSDF(x - e, y, z, isPalmarUp, profile);
  const gy = evalBaseArmSDF(x, y + e, z, isPalmarUp, profile) - evalBaseArmSDF(x, y - e, z, isPalmarUp, profile);
  const gz = evalBaseArmSDF(x, y, z + e, isPalmarUp, profile) - evalBaseArmSDF(x, y, z - e, isPalmarUp, profile);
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

function generateVeinSegmentData(snappedVeins, prominenceScale) {
  const segments = [];
  for (const v of snappedVeins) {
    for (let i = 0; i < v.points.length - 1; i++) {
      const a = v.points[i], b = v.points[i + 1];
      segments.push([
        a[0], a[1], a[2], b[0], b[1], b[2], v.radius * prominenceScale,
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
function evalFullArmSDF(x, y, z, isPalmarUp, veinSegments, profile) {
  let d = evalBaseArmSDF(x, y, z, isPalmarUp, profile);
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

function gradFullArm(x, y, z, isPalmarUp, veinSegments, profile, voxelSize = VOXEL_SIZE) {
  const e = voxelSize * 0.35;
  const gx = evalFullArmSDF(x + e, y, z, isPalmarUp, veinSegments, profile) - evalFullArmSDF(x - e, y, z, isPalmarUp, veinSegments, profile);
  const gy = evalFullArmSDF(x, y + e, z, isPalmarUp, veinSegments, profile) - evalFullArmSDF(x, y - e, z, isPalmarUp, veinSegments, profile);
  const gz = evalFullArmSDF(x, y, z + e, isPalmarUp, veinSegments, profile) - evalFullArmSDF(x, y, z - e, isPalmarUp, veinSegments, profile);
  const len = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1;
  return [gx / len, gy / len, gz / len];
}

function cleanSurfaceMesh(positions, normals, colors, indices) {
  const weldedPositions = [];
  const weldedNormals = [];
  const weldedColors = [];
  const remap = new Uint32Array(positions.length / 3);
  const vertexByPosition = new Map();

  for (let i = 0; i < remap.length; i++) {
    const offset = i * 3;
    const x = Math.fround(positions[offset]);
    const y = Math.fround(positions[offset + 1]);
    const z = Math.fround(positions[offset + 2]);
    const key = `${x},${y},${z}`;
    let target = vertexByPosition.get(key);
    if (target === undefined) {
      target = weldedPositions.length / 3;
      vertexByPosition.set(key, target);
      weldedPositions.push(x, y, z);
      weldedNormals.push(normals[offset], normals[offset + 1], normals[offset + 2]);
      weldedColors.push(colors[offset], colors[offset + 1], colors[offset + 2]);
    }
    remap[i] = target;
  }

  const filteredIndices = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = remap[indices[i]], b = remap[indices[i + 1]], c = remap[indices[i + 2]];
    if (a === b || b === c || c === a) continue;
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const ux = weldedPositions[b3] - weldedPositions[a3];
    const uy = weldedPositions[b3 + 1] - weldedPositions[a3 + 1];
    const uz = weldedPositions[b3 + 2] - weldedPositions[a3 + 2];
    const vx = weldedPositions[c3] - weldedPositions[a3];
    const vy = weldedPositions[c3 + 1] - weldedPositions[a3 + 1];
    const vz = weldedPositions[c3 + 2] - weldedPositions[a3 + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz === 0) continue;
    filteredIndices.push(a, b, c);
  }

  return {
    positions: weldedPositions,
    normals: weldedNormals,
    colors: weldedColors,
    indices: filteredIndices,
  };
}

function orientAndRecomputeNormals(mesh) {
  const { positions, normals, indices } = mesh;
  const accumulated = new Float64Array(positions.length);

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const ux = positions[b3] - positions[a3];
    const uy = positions[b3 + 1] - positions[a3 + 1];
    const uz = positions[b3 + 2] - positions[a3 + 2];
    const vx = positions[c3] - positions[a3];
    const vy = positions[c3 + 1] - positions[a3 + 1];
    const vz = positions[c3 + 2] - positions[a3 + 2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const outwardX = normals[a3] + normals[b3] + normals[c3];
    const outwardY = normals[a3 + 1] + normals[b3 + 1] + normals[c3 + 1];
    const outwardZ = normals[a3 + 2] + normals[b3 + 2] + normals[c3 + 2];

    if (nx * outwardX + ny * outwardY + nz * outwardZ < 0) {
      indices[i + 1] = c;
      indices[i + 2] = b;
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }

    for (const vertex of [a, b, c]) {
      const offset = vertex * 3;
      accumulated[offset] += nx;
      accumulated[offset + 1] += ny;
      accumulated[offset + 2] += nz;
    }
  }

  for (let i = 0; i < normals.length; i += 3) {
    const fallbackX = normals[i], fallbackY = normals[i + 1], fallbackZ = normals[i + 2];
    let nx = accumulated[i], ny = accumulated[i + 1], nz = accumulated[i + 2];
    let length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length <= 1e-12) {
      nx = fallbackX;
      ny = fallbackY;
      nz = fallbackZ;
      length = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    }
    nx /= length;
    ny /= length;
    nz /= length;
    if (nx * fallbackX + ny * fallbackY + nz * fallbackZ < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    normals[i] = nx;
    normals[i + 1] = ny;
    normals[i + 2] = nz;
  }

  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i], b = indices[i + 1], c = indices[i + 2];
    const a3 = a * 3, b3 = b * 3, c3 = c * 3;
    const ux = positions[b3] - positions[a3];
    const uy = positions[b3 + 1] - positions[a3 + 1];
    const uz = positions[b3 + 2] - positions[a3 + 2];
    const vx = positions[c3] - positions[a3];
    const vy = positions[c3 + 1] - positions[a3 + 1];
    const vz = positions[c3 + 2] - positions[a3 + 2];
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const outwardX = normals[a3] + normals[b3] + normals[c3];
    const outwardY = normals[a3 + 1] + normals[b3 + 1] + normals[c3 + 1];
    const outwardZ = normals[a3 + 2] + normals[b3 + 2] + normals[c3 + 2];
    if (nx * outwardX + ny * outwardY + nz * outwardZ < 0) {
      indices[i + 1] = c;
      indices[i + 2] = b;
    }
  }
}

function auditMeshEdges(indices, positions) {
  const edgeUse = new Map();
  for (let i = 0; i < indices.length; i += 3) {
    const triangle = [indices[i], indices[i + 1], indices[i + 2]];
    for (let edge = 0; edge < 3; edge++) {
      const a = triangle[edge], b = triangle[(edge + 1) % 3];
      const key = a < b ? `${a},${b}` : `${b},${a}`;
      edgeUse.set(key, (edgeUse.get(key) || 0) + 1);
    }
  }
  let boundaryEdges = 0, nonManifoldEdges = 0;
  const boundarySamples = [];
  for (const [key, uses] of edgeUse) {
    if (uses === 1) {
      boundaryEdges++;
      if (positions && boundarySamples.length < 8) {
        const [a, b] = key.split(',').map(Number);
        boundarySamples.push([
          positions[a * 3], positions[a * 3 + 1], positions[a * 3 + 2],
          positions[b * 3], positions[b * 3 + 1], positions[b * 3 + 2],
        ]);
      }
    } else if (uses !== 2) nonManifoldEdges++;
  }
  return { boundaryEdges, nonManifoldEdges, boundarySamples };
}

async function simplifyExportMesh(mesh, maxTriangles) {
  const triangleCount = mesh.indices.length / 3;
  if (triangleCount <= maxTriangles) return mesh;

  await MeshoptSimplifier.ready;
  const positions = new Float32Array(mesh.positions);
  const normals = new Float32Array(mesh.normals);
  const colors = new Float32Array(mesh.colors);
  const sourceIndices = new Uint32Array(mesh.indices);
  const targetIndexCount = maxTriangles * 3;
  let lockedVertices = null;
  let simplifiedIndices;

  for (let attempt = 0; attempt < 3; attempt++) {
    [simplifiedIndices] = MeshoptSimplifier.simplifyWithAttributes(
      sourceIndices,
      positions,
      3,
      normals,
      3,
      [0.25, 0.25, 0.25],
      lockedVertices,
      targetIndexCount,
      1
    );
    const audit = auditMeshEdges(simplifiedIndices, mesh.positions);
    if (!audit.boundaryEdges && !audit.nonManifoldEdges) break;
    if (attempt === 2) {
      throw new Error(
        `Mesh simplification could not preserve manifold topology after ${attempt + 1} passes.`
      );
    }

    const affectedVertices = new Set();
    const edgeFaces = new Map();
    for (let i = 0; i < simplifiedIndices.length; i += 3) {
      const face = [simplifiedIndices[i], simplifiedIndices[i + 1], simplifiedIndices[i + 2]];
      for (let edge = 0; edge < 3; edge++) {
        const a = face[edge], b = face[(edge + 1) % 3];
        const key = a < b ? `${a},${b}` : `${b},${a}`;
        const entry = edgeFaces.get(key) || { uses: 0, faces: [] };
        entry.uses++;
        entry.faces.push(face);
        edgeFaces.set(key, entry);
      }
    }
    for (const entry of edgeFaces.values()) {
      if (entry.uses === 2) continue;
      for (const face of entry.faces) {
        face.forEach((vertex) => affectedVertices.add(vertex));
      }
    }

    const oneRing = new Set(affectedVertices);
    for (let i = 0; i < sourceIndices.length; i += 3) {
      const face = [sourceIndices[i], sourceIndices[i + 1], sourceIndices[i + 2]];
      if (face.some((vertex) => affectedVertices.has(vertex))) {
        face.forEach((vertex) => oneRing.add(vertex));
      }
    }
    lockedVertices = new Uint8Array(positions.length / 3);
    oneRing.forEach((vertex) => {
      lockedVertices[vertex] = 1;
    });
  }

  const [remap, uniqueVertexCount] = MeshoptSimplifier.compactMesh(simplifiedIndices);
  const compactPositions = new Float32Array(uniqueVertexCount * 3);
  const compactNormals = new Float32Array(uniqueVertexCount * 3);
  const compactColors = new Float32Array(uniqueVertexCount * 3);
  for (let i = 0; i < remap.length; i++) {
    const target = remap[i];
    if (target === 0xffffffff) continue;
    const from = i * 3;
    const to = target * 3;
    compactPositions.set(positions.subarray(from, from + 3), to);
    compactNormals.set(normals.subarray(from, from + 3), to);
    compactColors.set(colors.subarray(from, from + 3), to);
  }
  return {
    positions: compactPositions,
    normals: compactNormals,
    colors: compactColors,
    indices: simplifiedIndices,
  };
}

function encodeGltfJson(gltf) {
  const labels = gltf.nodes.flatMap((node) =>
    (node.extras && Array.isArray(node.extras.veins) ? node.extras.veins : []).map((vein) => vein.labelFa)
  );
  const mojibake = /(?:\uFFFD|Ã.|Â.|â€|ï»¿|[ØÙ][\u0080-\u00FF])/;
  for (const label of labels) {
    if (typeof label !== 'string' || !/[\u0600-\u06FF]/.test(label) || mojibake.test(label)) {
      throw new Error(`Invalid UTF-8 Persian vein label: ${String(label)}`);
    }
  }

  const json = JSON.stringify(gltf);
  const encoded = Buffer.from(json, 'utf8');
  if (new TextDecoder('utf-8', { fatal: true }).decode(encoded) !== json) {
    throw new Error('glTF JSON failed UTF-8 round-trip validation');
  }
  return encoded;
}

// ============================================================================
// MESH GENERATOR & GLB EXPORTER
// ============================================================================
async function buildModelFile(filename, isPalmarUp, veinConfigs, profile = PHENOTYPE_PRESETS.young) {
  console.log(`🔨 پردازش مدل: ${filename}...`);
  const voxelSize = VOXEL_SIZE * profile.voxelScale;

  // Snap & densify vein waypoints
  const snappedVeins = veinConfigs.map((v) => {
    const mappedPoints = v.pts.map((point) => phenotypePointToWorld(point, profile));
    const snapped = mappedPoints.map((point) => snapToSkinSurface(
      point,
      isPalmarUp,
      profile
    ));
    const dense = [];
    for (let i = 0; i < snapped.length - 1; i++) {
      const a = snapped[i], b = snapped[i + 1];
      dense.push(a);
      const mid = [(a[0] + b[0]) * 0.5, (a[1] + b[1]) * 0.5, (a[2] + b[2]) * 0.5];
      const localScale = phenotypeScalesAtZ(mid[2], profile).x;
      mid[0] += Math.sin(mid[2] * 8.0 + i) * 0.007 * localScale;
      dense.push(snapToSkinSurface(mid, isPalmarUp, profile));
    }
    dense.push(snapped[snapped.length - 1]);
    const radius = v.radius * profile.veinRadiusScale;
    return {
      id: v.id,
      labelFa: v.labelFa,
      radius,
      points: dense,
    };
  });

  const veinSegments = generateVeinSegmentData(snappedVeins, profile.veinProminenceScale);

  // Voxel Grid Dimensions
  const maxWidthScale = Math.max(
    profile.armWidth,
    profile.handWidth * profile.fingerThickness
  );
  const maxDepthScale = Math.max(
    profile.armDepth,
    profile.handDepth * profile.fingerThickness
  );
  const MIN_X = -0.70 * maxWidthScale, MAX_X = 0.50 * maxWidthScale;
  const MIN_Y = -0.72 * maxDepthScale;
  const MAX_Y = (isPalmarUp ? 0.58 : 0.75) * maxDepthScale;
  const MIN_Z = -2.55 * profile.forearmLength;
  const MAX_Z = (isPalmarUp ? 1.42 : 1.48) * profile.handLength;

  const NX = Math.ceil((MAX_X - MIN_X) / voxelSize);
  const NY = Math.ceil((MAX_Y - MIN_Y) / voxelSize);
  const NZ = Math.ceil((MAX_Z - MIN_Z) / voxelSize);
  const SX = NX + 1, SY = NY + 1, SZ = NZ + 1;

  const field = new Float32Array(SX * SY * SZ);
  const fIdx = (ix, iy, iz) => ix + SX * (iy + SY * iz);

  for (let iz = 0; iz < SZ; iz++) {
    const z = MIN_Z + iz * voxelSize;
    for (let iy = 0; iy < SY; iy++) {
      const y = MIN_Y + iy * voxelSize;
      const base = SX * (iy + SY * iz);
      for (let ix = 0; ix < SX; ix++) {
        const x = MIN_X + ix * voxelSize;
        field[base + ix] = evalFullArmSDF(x, y, z, isPalmarUp, veinSegments, profile);
      }
    }
  }

  const positions = [];
  const normals = [];
  const colors = [];
  const indices = [];

  {
    const tetrahedra = [
      [0, 1, 3, 7],
      [0, 3, 2, 7],
      [0, 2, 6, 7],
      [0, 6, 4, 7],
      [0, 4, 5, 7],
      [0, 5, 1, 7],
    ];
    const edgeVertexCache = new Map();
    const nodeVertexCache = new Map();
    const zeroTolerance = voxelSize * 1e-5;
    const cornerOffsets = [
      [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
      [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
    ];
    const cornerIds = new Int32Array(8);
    const cornerValues = new Float32Array(8);

    function addMarchingVertex(px, py, pz) {
      for (let it = 0; it < 2; it++) {
        const d = evalFullArmSDF(px, py, pz, isPalmarUp, veinSegments, profile);
        const [nx, ny, nz] = gradFullArm(px, py, pz, isPalmarUp, veinSegments, profile, voxelSize);
        const step = clamp(d, -voxelSize * 0.45, voxelSize * 0.45);
        px -= nx * step;
        py -= ny * step;
        pz -= nz * step;
      }

      const [nx, ny, nz] = gradFullArm(px, py, pz, isPalmarUp, veinSegments, profile, voxelSize);
      const ao1 = clamp(
        evalFullArmSDF(px + nx * 0.022, py + ny * 0.022, pz + nz * 0.022, isPalmarUp, veinSegments, profile) / 0.022,
        0,
        1
      );
      const ao2 = clamp(
        evalFullArmSDF(px + nx * 0.070, py + ny * 0.070, pz + nz * 0.070, isPalmarUp, veinSegments, profile) / 0.070,
        0,
        1
      );
      const ao = clamp(ao1 * 0.55 + ao2 * 0.45, 0.28, 1.0);
      const skinVar = fbm3(px * 9.0 + 2.5, py * 8.5, pz * 7.0);
      let r = 0.63 + skinVar * 0.040;
      let g = 0.45 + skinVar * 0.028;
      let b = 0.35 + skinVar * 0.022;
      const warmTone = smoothstep(0.60, 1.25, pz) * 0.10;
      r += warmTone * 0.22;
      g -= warmTone * 0.03;
      b -= warmTone * 0.04;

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

      if (pz > 0.65) {
        for (const finger of NATURAL_FINGERS) {
          const tip = finger.pts[3];
          const nd = sdEllipsoid(
            px, py, pz,
            tip[0], tip[1] + 0.015, tip[2] - 0.02,
            tip[3] * 0.65, tip[3] * 0.25, tip[3] * 0.75
          );
          if (nd < 0.010) {
            const nm = 1.0 - smoothstep(-0.005, 0.010, nd);
            r = mix(r, 0.72, nm * 0.62);
            g = mix(g, 0.55, nm * 0.62);
            b = mix(b, 0.48, nm * 0.62);
          }
        }
      }

      const index = positions.length / 3;
      positions.push(px, py, pz);
      normals.push(nx, ny, nz);
      colors.push(clamp(r * ao, 0, 1), clamp(g * ao, 0, 1), clamp(b * ao, 0, 1));
      return index;
    }

    function getEdgeVertex(cx, cy, cz, cornerA, cornerB) {
      const offsetA = cornerOffsets[cornerA], offsetB = cornerOffsets[cornerB];
      const ax = cx + offsetA[0], ay = cy + offsetA[1], az = cz + offsetA[2];
      const bx = cx + offsetB[0], by = cy + offsetB[1], bz = cz + offsetB[2];
      const idA = cornerIds[cornerA], idB = cornerIds[cornerB];
      const valueA = cornerValues[cornerA], valueB = cornerValues[cornerB];
      if (Math.abs(valueA) <= zeroTolerance) return getNodeVertex(ax, ay, az, idA);
      if (Math.abs(valueB) <= zeroTolerance) return getNodeVertex(bx, by, bz, idB);
      const key = idA < idB ? `${idA}:${idB}` : `${idB}:${idA}`;
      const cached = edgeVertexCache.get(key);
      if (cached !== undefined) return cached;

      const t = clamp(valueA / (valueA - valueB), 0, 1);
      const px = MIN_X + (ax + (bx - ax) * t) * voxelSize;
      const py = MIN_Y + (ay + (by - ay) * t) * voxelSize;
      const pz = MIN_Z + (az + (bz - az) * t) * voxelSize;
      const index = addMarchingVertex(px, py, pz);
      edgeVertexCache.set(key, index);
      return index;
    }

    function getNodeVertex(ix, iy, iz, id) {
      const cached = nodeVertexCache.get(id);
      if (cached !== undefined) return cached;
      const index = addMarchingVertex(
        MIN_X + ix * voxelSize,
        MIN_Y + iy * voxelSize,
        MIN_Z + iz * voxelSize
      );
      nodeVertexCache.set(id, index);
      return index;
    }

    for (let cz = 0; cz < NZ; cz++) {
      for (let cy = 0; cy < NY; cy++) {
        for (let cx = 0; cx < NX; cx++) {
          let insideCount = 0;
          for (let k = 0; k < cornerOffsets.length; k++) {
            const offset = cornerOffsets[k];
            const id = fIdx(cx + offset[0], cy + offset[1], cz + offset[2]);
            cornerIds[k] = id;
            cornerValues[k] = field[id];
            if (cornerValues[k] < -zeroTolerance) insideCount++;
          }
          if (insideCount === 0 || insideCount === 8) continue;

          for (const tetra of tetrahedra) {
            const inside = [], outside = [];
            for (const corner of tetra) {
              (cornerValues[corner] < -zeroTolerance ? inside : outside).push(corner);
            }
            if (inside.length === 1) {
              indices.push(
                getEdgeVertex(cx, cy, cz, inside[0], outside[0]),
                getEdgeVertex(cx, cy, cz, inside[0], outside[1]),
                getEdgeVertex(cx, cy, cz, inside[0], outside[2])
              );
            } else if (inside.length === 3) {
              indices.push(
                getEdgeVertex(cx, cy, cz, outside[0], inside[0]),
                getEdgeVertex(cx, cy, cz, outside[0], inside[1]),
                getEdgeVertex(cx, cy, cz, outside[0], inside[2])
              );
            } else if (inside.length === 2) {
              const p0 = getEdgeVertex(cx, cy, cz, inside[0], outside[0]);
              const p1 = getEdgeVertex(cx, cy, cz, inside[0], outside[1]);
              const p2 = getEdgeVertex(cx, cy, cz, inside[1], outside[0]);
              const p3 = getEdgeVertex(cx, cy, cz, inside[1], outside[1]);
              indices.push(p0, p1, p3, p0, p3, p2);
            }
          }
        }
      }
    }
  }

  // Weld coincident vertices, remove collapsed faces, and rebuild outward normals.
  let mesh = cleanSurfaceMesh(positions, normals, colors, indices);
  orientAndRecomputeNormals(mesh);
  const sourceTriangleCount = mesh.indices.length / 3;
  mesh = await simplifyExportMesh(mesh, MAX_EXPORT_TRIANGLES);
  const meshAudit = auditMeshEdges(mesh.indices, mesh.positions);
  console.log(
    `🔎 بازبینی مش: یال باز ${meshAudit.boundaryEdges} | یال غیرمانیفولد ${meshAudit.nonManifoldEdges} | ` +
      `مثلث‌ها ${sourceTriangleCount.toLocaleString()} → ${(mesh.indices.length / 3).toLocaleString()}` +
      (meshAudit.boundarySamples.length
        ? ` | نمونه مختصات: ${JSON.stringify(meshAudit.boundarySamples)}`
        : '')
  );
  if (meshAudit.boundaryEdges || meshAudit.nonManifoldEdges) {
    throw new Error(`${filename} topology audit failed; refusing to write an open or non-manifold GLB.`);
  }

  // GLB Export
  const posArr = new Float32Array(mesh.positions);
  const normArr = new Float32Array(mesh.normals);
  const colArr = new Float32Array(mesh.colors);
  const idxArr = new Uint32Array(mesh.indices);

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
    asset: {
      version: '2.0',
      generator: isPalmarUp ? 'Clinical-SDF-Sculptor-v2.1' : 'Clinical-SDF-Sculptor-v2.2',
    },
    scene: 0,
    scenes: [{ name: 'ClinicalArmScene', nodes: [0] }],
    nodes: [{
      name: isPalmarUp ? 'AnteriorPalmarForearmAndHand' : 'PosteriorDorsalForearmAndHand',
      mesh: 0,
      extras: {
        veins: snappedVeins,
        surfaceType: isPalmarUp ? 'anterior_palmar_antecubital' : 'posterior_dorsal',
        anatomyUnits: 'decimeters_approx',
        phenotype: profile.id,
        phenotypeLabelFa: profile.labelFa,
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

  let jsonBuf = encodeGltfJson(gltf);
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

function writePhenotypeManifest() {
  const manifest = {
    schemaVersion: 1,
    coordinateUnits: 'decimeters_approx',
    phenotypes: Object.values(PHENOTYPE_PRESETS).map((profile) => ({
      id: profile.id,
      labelFa: profile.labelFa,
      anatomy: {
        forearmLength: profile.forearmLength,
        handLength: profile.handLength,
        armWidth: profile.armWidth,
        handWidth: profile.handWidth,
        armDepth: profile.armDepth,
        handDepth: profile.handDepth,
        fingerThickness: profile.fingerThickness,
        subcutaneousDepth: profile.subcutaneousDepth,
      },
      veins: {
        radiusScale: profile.veinRadiusScale,
        prominenceScale: profile.veinProminenceScale,
      },
      models: {
        posteriorDorsal: `arm_${profile.id}_posterior_dorsal.glb`,
        anteriorPalmar: `arm_${profile.id}_anterior_palmar.glb`,
      },
    })),
  };
  const manifestPath = path.resolve('public/models/phenotypes.json');
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
  console.log(`📑 فهرست phenotypeها ذخیره شد: ${manifestPath}`);
}

if (phenotypeNames.length) {
  for (const phenotypeName of phenotypeNames) {
    const profile = PHENOTYPE_PRESETS[phenotypeName];
    if (!anteriorOnly) {
      await buildModelFile(
        `arm_${profile.id}_posterior_dorsal.glb`,
        false,
        DORSAL_VEIN_CONFIGS,
        profile
      );
    }
    if (!posteriorOnly) {
      await buildModelFile(
        `arm_${profile.id}_anterior_palmar.glb`,
        true,
        ANTERIOR_VEIN_CONFIGS,
        profile
      );
    }
  }
  if (allPhenotypes && !anteriorOnly && !posteriorOnly) writePhenotypeManifest();
} else {
  if (!anteriorOnly) {
    await buildModelFile('arm_posterior_dorsal.glb', false, DORSAL_VEIN_CONFIGS);
  }
  if (!posteriorOnly) {
    await buildModelFile('arm_anterior_palmar.glb', true, ANTERIOR_VEIN_CONFIGS);
  }
}

console.log(`\n🎉 عملیات با موفقیت به پایان رسید! زمان کل: ${((Date.now() - tStart) / 1000).toFixed(2)} ثانیه.`);
console.log(
  phenotypeNames.length
    ? `📍 فایل‌های phenotype در پوشه public/models/ ساخته شدند.`
    : posteriorOnly
      ? `📍 فقط arm_posterior_dorsal.glb در پوشه public/models/ ساخته شد.`
      : anteriorOnly
        ? `📍 فقط arm_anterior_palmar.glb در پوشه public/models/ ساخته شد.`
        : `📍 هر دو مدل پایه در پوشه public/models/ ساخته شدند.`
);

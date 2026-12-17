/* ============================================================================
 * Multi-Specialty Nursing Super-App v54.0 — Photorealistic Dual-Surface 3D
 * Peripheral IV Cannulation / Venipuncture Studio ("بازی رگ‌گیری سه‌بعدی")
 *
 * Key Architectural Highlights:
 * 1. Dual Sculpted GLB Models via GLTFLoader:
 *    - Posterior / Dorsal View:  /models/arm_posterior_dorsal.glb
 *    - Anterior / Palmar View:   /models/arm_anterior_palmar.glb
 *    - Smooth camera transitions, cached GLB swapping, and true-surface vein
 *      instantiation by traversing each GLB's `userData.veins` array.
 * 2. Photorealistic PBR Material Fidelity:
 *    - Skin: THREE.MeshStandardMaterial with baked vertexColors, roughness 0.58,
 *      and 512px procedural skin-pore bump map.
 *    - Veins: Semi-translucent subsurface TubeGeometry paths that engorge in
 *      real time when the contoured 3D Tourniquet (گارو) is tightened.
 *    - IV Angiocatheter: Polished stainless steel bevel needle (metalness 0.95),
 *      frosted translucent gauge-coded hub, transparent flashback chamber that
 *      visibly fills with crimson blood upon entering the vein lumen.
 * 3. Unobstructed 3D Viewport + Two-Stage Manual Tactile Mouse/Touch Control:
 *    - Cross-Section Ultrasound Map, Flashback Vial & Coach Banner live outside
 *      the 3D stage so the sculpted limb & angiocatheter remain 100% visible.
 *    - Left-click / 1-finger drag aims, punctures, and slides the cannula;
 *      Right-click / wheel / 2-finger pinch & camera preset buttons orbit/zoom.
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  if (!Core) return;
  const esc = Core.escHtml;

  const LS_STATS_KEY = 'V53_IV_GAME_STATS_V3';
  const LS_STATE_KEY = 'V53_IV_GAME_STATE_V3';

  const SURFACES = Core.IV_SURFACES_CATALOG || [
    {
      id: 'dorsal',
      labelFa: 'نمای خلفی (پشت دست)',
      shortLabelFa: 'پشت دست (خلفی)',
      modelUrl: '/models/arm_posterior_dorsal.glb',
      defaultScenarioId: 'dorsal_elderly_rolling',
      defaultVeinId: 'dorsal_arch_center',
      subtitleFa: 'قوس وریدی پشت دست، متاکارپال‌های ۱ تا ۴، سفالیک خلفی، سفالیک فرعی و بازیلیک خلفی'
    },
    {
      id: 'anterior',
      labelFa: 'نمای قدامی (گودی آرنج و ساعد)',
      shortLabelFa: 'گودی آرنج و ساعد (قدامی)',
      modelUrl: '/models/arm_anterior_palmar.glb',
      defaultScenarioId: 'anterior_emergency_cubital',
      defaultVeinId: 'median_cubital_main',
      subtitleFa: 'مدین کوبیتال گودی آرنج، سفالیک و بازیلیک قدامی، مدین آنته‌براکیال، مچ ولار و قوس کف دست'
    }
  ];
  const GAUGES = Core.IV_GAUGES_CATALOG || [];

  function getSurfaceMeta(surfaceId) {
    return SURFACES.find((s) => s.id === surfaceId) || SURFACES[0];
  }

  function getScenariosForSurface(surfaceId) {
    if (typeof Core.getIvScenariosBySurface === 'function') {
      const list = Core.getIvScenariosBySurface(surfaceId);
      if (list && list.length) return list;
    }
    return Core.IV_SCENARIOS_CATALOG || [];
  }

  function getSelectableVeinsForSurface(surfaceId) {
    if (typeof Core.getIvVeinsBySurface === 'function') {
      const list = Core.getIvVeinsBySurface(surfaceId).filter((v) => v.selectable !== false);
      if (list.length) return list;
    }
    return Core.IV_VEINS_CATALOG || [];
  }

  const PATIENT_PROFILES = Core.IV_PATIENT_PROFILES || [];

  function getPatientProfileMeta(profileId) {
    if (typeof Core.getIvPatientProfileMeta === 'function') {
      return Core.getIvPatientProfileMeta(profileId);
    }
    return PATIENT_PROFILES.find((p) => p.id === profileId) || PATIENT_PROFILES[0];
  }

  const SHIFT_CHALLENGE_PATIENTS = [
    {
      id: 'shift_p1',
      labelFa: 'بیمار ۱ از ۴ — جوان ۲۶ ساله ورزشکار (پشت دست)',
      orderFa: 'دستور: دسترسی وریدی سریع ۲۰G یا ۲۲G برای تزریق آنتی‌بیوتیک — از رگ اصلی یا فرعی پشت دست استفاده کنید',
      patientProfileId: 'young_athletic',
      surface: 'dorsal',
      scenarioId: 'dorsal_young_athletic',
      targetGauges: ['20G', '22G']
    },
    {
      id: 'shift_p2',
      labelFa: 'بیمار ۲ از ۴ — سالمند ۷۹ ساله با پوست نازک (پشت دست)',
      orderFa: 'دستور: سرم‌تراپی نگهدارنده با گیج ظریف ۲۲G/۲۴G — کشش پوست (Traction) برای مهار غلتش حیاتی است',
      patientProfileId: 'elderly_fragile',
      surface: 'dorsal',
      scenarioId: 'dorsal_elderly_rolling',
      targetGauges: ['22G', '24G']
    },
    {
      id: 'shift_p3',
      labelFa: 'بیمار ۳ از ۴ — بیمار چاق/ادماتوز (گودی آرنج)',
      orderFa: 'دستور: رگ‌گیری ۲۰G/۱۸G — ابتدا با دستگاه رگ‌یاب مادون قرمز یا لمس انگشت، رگ عمیق را پیدا کنید',
      patientProfileId: 'obese_edematous',
      surface: 'anterior',
      scenarioId: 'anterior_obese_deep',
      targetGauges: ['20G', '18G']
    },
    {
      id: 'shift_p4',
      labelFa: 'بیمار ۴ از ۴ — بیمار دهیدراته اورژانسی (ساعد قدامی)',
      orderFa: 'دستور: احیای مایعات با ۲۲G/۲۰G در رگ خوابیده — پس از پانسمان، تست شستشو با سرم و اتصال ست سرم انجام شود',
      patientProfileId: 'dehydrated_shock',
      surface: 'anterior',
      scenarioId: 'anterior_low_volume_forearm',
      targetGauges: ['22G', '20G']
    }
  ];

  // ==========================================================================
  // 1. Simulator State & Helpers
  // ==========================================================================
  function getFreshAttemptDefaults() {
    return {
      touchPhase: 'aim', // 'aim' | 'puncture' | 'cannula' | 'retract' | 'cap' | 'tape1' | 'tape2' | 'done'
      activeTool: 'catheter', // 'catheter' | 'palpate' | 'vein_finder'
      veinFinderWorld: null, // { x, y, z } live infrared scanner projection center on skin
      palpationResult: null, // { kind, labelFa, depthMm, veinId, worldPt, ts }
      freeAimWorld: null, // { x, y, z } exact 1:1 3D skin point under mouse/touch cursor
      tourniquetApplied: false,
      tourniquetReleasedBeforeFlush: false,
      tourniquetStrapReleasedVisually: false,
      manualCannulaOverride: false,
      antisepticPrepped: false,
      alcoholWetness: 0.9, // 0..1 specular glossy alcohol evaporation level on skin
      skinTraction: false,
      hubStabilized: false,
      xrayMode: false,
      skinOpacity: 0.92,
      insertionAngleDeg: 18,
      flattenedAngleDeg: 12,
      needleDepthMm: 0.0,
      lateralAimErrorMm: 0.0, // signed lateral error (mm) perpendicular to nearest vein
      axialOffsetT: 0.0, // -0.42..+0.42 parametric shift along vein curve
      catheterAdvancementPct: 0,
      styletRetractedPct: 0,
      styletRemoved: false,
      catheterKinked: false,
      hubCapProgress: 0,
      hubCapped: false,
      tapeStrip1Progress: 0,
      tapeStrip2Progress: 0,
      dressingSecured: false,
      salineSyringeAttached: false,
      salineFlushPct: 0,
      salineFlushResult: null, // null | 'patent' | 'infiltration' | 'mechanical_occlusion' | 'tourniquet_tight' | 'hub_unstabilized'
      infiltrationSeverity: 0,
      ivDripConnected: false,
      ivDripRateLevel: 0, // 0=closed, 1=slow 20gtt, 2=std 45gtt, 3=fast 90gtt
      hitValveZone: false,
      lastResult: null
    };
  }

  function getContinuousStage(liveOpt) {
    const live = liveOpt || Core.computeLiveFlashbackState(state);
    if (state.dressingSecured) {
      const strapStillTight = Boolean(state.tourniquetApplied && !state.tourniquetStrapReleasedVisually);
      return strapStillTight ? 'release_tourniquet' : 'done';
    }
    if (state.hubCapped) {
      return state.tapeStrip1Progress < 95 ? 'tape1' : 'tape2';
    }
    if (state.styletRemoved) {
      return 'cap';
    }
    if (state.catheterAdvancementPct >= 85 || state.styletRetractedPct >= 15) {
      return 'retract';
    }
    if (live.inLumenNow && state.needleDepthMm >= 1.4) {
      return 'cannula';
    }
    if (state.needleDepthMm > 0.15) {
      return 'puncture';
    }
    return 'aim';
  }

  function computeIdealNeedleDepthMm(veinId, scenarioId, angleDeg, patientProfileId) {
    const vMeta = Core.getIvVeinMeta(veinId);
    const scenMeta = Core.getIvScenarioMeta(scenarioId);
    const profId = patientProfileId !== undefined ? patientProfileId : state && state.patientProfileId;
    const prof = profId && Core.getIvPatientProfileMeta ? Core.getIvPatientProfileMeta(profId) : null;
    const ang = Number.isFinite(Number(angleDeg))
      ? Number(angleDeg)
      : Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);
    const radiusMult = prof ? prof.veinRadiusMult : 1.0;
    const depthOffset = prof ? prof.veinDepthOffsetMm : (scenMeta.depthOffsetMm || 0);
    const effectiveDiameter = Number((vMeta.diameterMm * 1.28 * radiusMult).toFixed(2));
    const topWallDepth = Math.max(
      0.9,
      Number((vMeta.depthMm + depthOffset - effectiveDiameter * 0.42).toFixed(2))
    );
    const bottomWallDepth = Number((topWallDepth + effectiveDiameter * 1.15).toFixed(2));
    const targetVerticalMm = (topWallDepth + bottomWallDepth) * 0.5;
    const rad = (Math.max(5, Math.min(55, ang)) * Math.PI) / 180;
    const rawMm = targetVerticalMm / Math.max(0.18, Math.sin(rad) * 1.65);
    return Number((Math.round(Math.max(2.0, Math.min(10.0, rawMm)) * 2) / 2).toFixed(1));
  }

  function isGaugeTooLargeForTarget(veinId, gaugeCode, scenarioId) {
    const vein = Core.getIvVeinMeta(veinId);
    const gauge = Core.getIvGaugeMeta(gaugeCode);
    const scen = Core.getIvScenarioMeta(scenarioId);
    const isFragile =
      scen.id === 'fragile_elderly' ||
      scen.id === 'dorsal_elderly_rolling' ||
      scen.id === 'dorsal_dehydrated_metacarpal';
    const isDelicate =
      vein.id === 'dorsal_arch' ||
      vein.id.startsWith('dorsal_arch_') ||
      vein.id.startsWith('metacarpal_') ||
      vein.id.startsWith('volar_wrist_');
    return (
      gauge.outerDiameterMm >= vein.diameterMm * 0.58 ||
      (isDelicate && gauge.gauge === '18G') ||
      (isFragile && (gauge.gauge === '18G' || (isDelicate && gauge.gauge === '20G')))
    );
  }

  let state = Object.assign(
    {
      mode: 'guided',
      surface: 'dorsal', // 'dorsal' (Posterior / Dorsal View) | 'anterior' (Anterior / Palmar & Antecubital View)
      patientProfileId: 'young_athletic',
      scenarioId: 'dorsal_young_athletic',
      veinId: 'dorsal_arch_center',
      gauge: '22G',
      cameraPreset: 'overview',
      activeDockTab: 'prep'
    },
    getFreshAttemptDefaults()
  );

  let shiftState = {
    active: false,
    index: 0,
    scores: [],
    startedAt: 0,
    completed: false
  };

  let stats = {
    attempts: 0,
    successes: 0,
    bestScore: 0,
    lastGauge: '22G',
    failureCounts: {}
  };

  let sessionTrialClaimed = false;
  let animTween = null;

  function loadPersistedData() {
    try {
      const rawStats = Core.safeJsonParse(localStorage.getItem(LS_STATS_KEY), null);
      if (rawStats && typeof rawStats === 'object') {
        stats = Object.assign(stats, rawStats);
      }
      const rawState = Core.safeJsonParse(localStorage.getItem(LS_STATE_KEY), null);
      if (rawState && typeof rawState === 'object') {
        state.mode = rawState.mode === 'exam' ? 'exam' : 'guided';
        if (rawState.surface === 'anterior' || rawState.surface === 'dorsal') {
          state.surface = rawState.surface;
        }
        if (rawState.patientProfileId && PATIENT_PROFILES.some((p) => p.id === rawState.patientProfileId)) {
          state.patientProfileId = rawState.patientProfileId;
        }
        const surfScenarios = getScenariosForSurface(state.surface);
        if (rawState.scenarioId && surfScenarios.some((s) => s.id === rawState.scenarioId)) {
          state.scenarioId = rawState.scenarioId;
        } else if (surfScenarios.length) {
          state.scenarioId = surfScenarios[0].id;
        }
        const surfVeins = getSelectableVeinsForSurface(state.surface);
        if (rawState.veinId && surfVeins.some((v) => v.id === rawState.veinId)) {
          state.veinId = rawState.veinId;
        } else if (surfVeins.length) {
          state.veinId = surfVeins[0].id;
        }
        if (rawState.gauge) state.gauge = rawState.gauge;
      }
    } catch (e) {}
  }

  function savePersistedData() {
    try {
      localStorage.setItem(LS_STATS_KEY, JSON.stringify(stats));
      localStorage.setItem(
        LS_STATE_KEY,
        JSON.stringify({
          mode: state.mode,
          surface: state.surface,
          patientProfileId: state.patientProfileId,
          scenarioId: state.scenarioId,
          veinId: state.veinId,
          gauge: state.gauge
        })
      );
    } catch (e) {}
  }

  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }

  // ==========================================================================
  // 2. Procedural Clinical Web Audio Feedback
  // ==========================================================================
  let localAudioCtx = null;
  function playTactileAudio(kind) {
    if (window.V45Audio && typeof window.V45Audio.isMuted === 'function' && window.V45Audio.isMuted()) {
      return;
    }
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!localAudioCtx) localAudioCtx = new Ctx();
      if (localAudioCtx.state === 'suspended') localAudioCtx.resume().catch(() => {});
      const t = localAudioCtx.currentTime;

      const tone = (freq, dur, type, peak, delay) => {
        const osc = localAudioCtx.createOscillator();
        const gain = localAudioCtx.createGain();
        osc.type = type || 'sine';
        osc.frequency.setValueAtTime(freq, t + (delay || 0));
        gain.gain.setValueAtTime(0.0001, t + (delay || 0));
        gain.gain.linearRampToValueAtTime(peak || 0.06, t + (delay || 0) + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + (delay || 0) + dur);
        osc.connect(gain);
        gain.connect(localAudioCtx.destination);
        osc.start(t + (delay || 0));
        osc.stop(t + (delay || 0) + dur + 0.015);
      };

      if (kind === 'flashback') {
        tone(660, 0.09, 'sine', 0.07, 0);
        tone(880, 0.13, 'sine', 0.08, 0.08);
      } else if (kind === 'success') {
        tone(523.25, 0.10, 'triangle', 0.08, 0);
        tone(659.25, 0.10, 'triangle', 0.08, 0.09);
        tone(783.99, 0.18, 'triangle', 0.09, 0.18);
      } else if (kind === 'fail') {
        tone(250, 0.15, 'sawtooth', 0.07, 0);
        tone(185, 0.22, 'sawtooth', 0.08, 0.14);
      } else if (kind === 'step') {
        tone(540, 0.06, 'sine', 0.055, 0);
      } else if (kind === 'palpate_vein') {
        tone(220, 0.08, 'sine', 0.075, 0);
        tone(310, 0.06, 'triangle', 0.055, 0.05);
      } else if (kind === 'palpate_artery') {
        tone(145, 0.08, 'sine', 0.09, 0);
        tone(132, 0.09, 'sine', 0.08, 0.16);
      } else if (kind === 'palpate_soft') {
        tone(160, 0.05, 'sine', 0.035, 0);
      } else if (kind === 'flush_ok') {
        tone(587.33, 0.11, 'sine', 0.06, 0);
        tone(880, 0.14, 'sine', 0.07, 0.09);
      } else if (kind === 'flush_infil') {
        tone(210, 0.18, 'sawtooth', 0.07, 0);
        tone(155, 0.24, 'sawtooth', 0.08, 0.16);
      } else if (kind === 'drip') {
        tone(1120, 0.04, 'sine', 0.025, 0);
      } else if (kind === 'click') {
        tone(460, 0.035, 'sine', 0.04, 0);
      }
    } catch (e) {}
  }

  function ensureTabContainer() {
    let el = document.getElementById('tab-ivgame');
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tab-ivgame';
    el.className = 'container';
    const anchor =
      document.getElementById('tab-lung3d') ||
      document.getElementById('tab-ccu3d') ||
      document.getElementById('tab-settings');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
    } else {
      document.body.appendChild(el);
    }
    return el;
  }

  // ==========================================================================
  // 3. Procedural High-Detail Phenotype Skin, Drape & Contact Shadow Textures
  // ==========================================================================
  function createSkinPoreBumpTexture(THREE, style) {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);

    const isElderly = style === 'elderly';
    const isEdematous = style === 'edematous';
    const isDehydrated = style === 'dehydrated';

    // Organic skin Langer's lines & age micro-creases
    const lineCount = isElderly ? 210 : isDehydrated ? 145 : isEdematous ? 42 : 95;
    ctx.strokeStyle = isElderly
      ? 'rgba(72, 72, 72, 0.54)'
      : isEdematous
      ? 'rgba(116, 116, 116, 0.18)'
      : 'rgba(104, 104, 104, 0.34)';
    ctx.lineWidth = isElderly ? 1.35 : 1;
    for (let i = 0; i < lineCount; i++) {
      const y = (i * 37) % size;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(
        size * 0.33,
        y + Math.sin(i * 1.3) * (isElderly ? 7 : 4),
        size * 0.66,
        y - Math.cos(i * 1.1) * (isElderly ? 7 : 4),
        size,
        y + (isElderly ? 4 : 2)
      );
      ctx.stroke();
    }

    // Cross-hatch crepey wrinkles for elderly or dry skin
    if (isElderly || isDehydrated) {
      ctx.strokeStyle = isElderly ? 'rgba(84, 84, 84, 0.38)' : 'rgba(98, 98, 98, 0.25)';
      ctx.lineWidth = 0.9;
      for (let i = 0; i < (isElderly ? 95 : 55); i++) {
        const x = (i * 43) % size;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + 8, size * 0.35, x - 8, size * 0.7, x + 3, size);
        ctx.stroke();
      }
    }

    let seed = style === 'elderly' ? 4201 : style === 'edematous' ? 7711 : style === 'dehydrated' ? 9123 : 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const poreCount = isEdematous ? 3200 : isElderly ? 7800 : 6500;
    for (let i = 0; i < poreCount; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const r = 0.65 + rand() * (isElderly ? 1.65 : isEdematous ? 0.95 : 1.3);
      const dark = rand() > 0.42;
      ctx.fillStyle = dark
        ? isEdematous
          ? 'rgba(108, 108, 108, 0.22)'
          : 'rgba(88, 88, 88, 0.44)'
        : 'rgba(164, 164, 164, 0.32)';
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    const bumpTex = new THREE.CanvasTexture(canvas);
    bumpTex.wrapS = THREE.RepeatWrapping;
    bumpTex.wrapT = THREE.RepeatWrapping;
    bumpTex.repeat.set(8, 5);
    return bumpTex;
  }

  function createSurgicalDrapeTexture(THREE, maxAniso) {
    const s = 256;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#0e4c60';
    ctx.fillRect(0, 0, s, s);
    // Subtle sterile linen twill weave
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < s; i += 4) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, s);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(s, i);
      ctx.stroke();
    }
    // Soft folded surgical drape tonal variation
    const grad = ctx.createLinearGradient(0, 0, s, s);
    grad.addColorStop(0, 'rgba(255,255,255,0.06)');
    grad.addColorStop(0.45, 'rgba(2,6,23,0.10)');
    grad.addColorStop(0.75, 'rgba(255,255,255,0.04)');
    grad.addColorStop(1, 'rgba(2,6,23,0.14)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(5, 2);
    tex.anisotropy = Math.min(8, maxAniso || 4);
    return tex;
  }

  function createContactShadowTexture(THREE) {
    const s = 256;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.1, s * 0.5, s * 0.5, s * 0.5);
    g.addColorStop(0, 'rgba(2, 6, 23, 0.72)');
    g.addColorStop(0.55, 'rgba(2, 6, 23, 0.40)');
    g.addColorStop(0.85, 'rgba(2, 6, 23, 0.10)');
    g.addColorStop(1, 'rgba(2, 6, 23, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createAlcoholWetPatchTexture(THREE) {
    const s = 256;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, s, s);
    const g = ctx.createRadialGradient(s * 0.5, s * 0.5, s * 0.05, s * 0.5, s * 0.5, s * 0.48);
    g.addColorStop(0, 'rgba(224, 242, 254, 0.52)');
    g.addColorStop(0.45, 'rgba(186, 230, 253, 0.30)');
    g.addColorStop(0.78, 'rgba(125, 211, 252, 0.14)');
    g.addColorStop(1, 'rgba(125, 211, 252, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    // Subtle glossy specular crescent highlight (wet isopropyl alcohol reflection)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(s * 0.48, s * 0.48, s * 0.28, -Math.PI * 0.78, -Math.PI * 0.22);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function createSurgicalTapeTexture(THREE, maxAniso) {
    const w = 256;
    const h = 128;
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#f3efe6';
    ctx.fillRect(0, 0, w, h);

    // Fine micropore cloth medical tape cross-weave
    ctx.strokeStyle = 'rgba(180, 174, 160, 0.34)';
    ctx.lineWidth = 1;
    for (let x = 0; x < w; x += 6) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = 0; y < h; y += 6) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    // Subtle adhesive sheen gradient along strip length
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, 'rgba(255,255,255,0.28)');
    grad.addColorStop(0.5, 'rgba(241,236,225,0.06)');
    grad.addColorStop(1, 'rgba(190,182,168,0.26)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Pinked subtle fabric edges
    ctx.strokeStyle = 'rgba(215, 210, 198, 0.85)';
    ctx.lineWidth = 3;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso || 4);
    return tex;
  }

  function createTegadermTexture(THREE, maxAniso) {
    const s = 256;
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');

    ctx.clearRect(0, 0, s, s);

    // Glossy transparent polyurethane center window
    ctx.fillStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.fillRect(18, 18, s - 36, s - 36);

    // Subtle specular film reflection streak
    const shine = ctx.createLinearGradient(20, 20, s - 20, s - 20);
    shine.addColorStop(0, 'rgba(255,255,255,0.34)');
    shine.addColorStop(0.42, 'rgba(255,255,255,0.04)');
    shine.addColorStop(0.68, 'rgba(255,255,255,0.22)');
    shine.addColorStop(1, 'rgba(255,255,255,0.06)');
    ctx.fillStyle = shine;
    ctx.fillRect(22, 22, s - 44, s - 44);

    // Sterile white non-woven adhesive border frame
    ctx.strokeStyle = 'rgba(248, 250, 252, 0.92)';
    ctx.lineWidth = 22;
    ctx.strokeRect(12, 12, s - 24, s - 24);

    // Inner sterile window frame accent line
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(24, 24, s - 48, s - 48);

    // Realistic white date/gauge write-on strip along bottom edge
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.fillRect(36, s - 30, s - 72, 20);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 12px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('IV SECURED • STERILE', s / 2, s - 16);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso || 4);
    return tex;
  }

  // ==========================================================================
  // 4. Three.js Photorealistic Dual-Surface GLB Scene Controller
  // ==========================================================================
  let threeCtx = null;
  let initScenePromise = null;
  let canvasResizeObserver = null;
  let qualityChangeUnsubscribe = null;
  let isSceneActive = false;
  let rafHandle = 0;
  let lastFrameTime = 0;
  let lastFlashbackSounded = false;

  function setGlbLoaderBadge(visible, text) {
    const el = document.getElementById('v53GlbLoaderBadge');
    if (!el) return;
    if (text) el.textContent = text;
    el.classList.toggle('visible', Boolean(visible));
  }

  function disposeThreeContext() {
    if (!threeCtx) return;
    const ctx = threeCtx;
    pauseSceneLoop();
    if (canvasResizeObserver) {
      canvasResizeObserver.disconnect();
      canvasResizeObserver = null;
    }
    if (qualityChangeUnsubscribe) {
      qualityChangeUnsubscribe();
      qualityChangeUnsubscribe = null;
    }

    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    ctx.scene.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((material) => {
          materials.add(material);
          Object.keys(material).forEach((key) => {
            const value = material[key];
            if (value && value.isTexture) textures.add(value);
          });
        });
      }
      if (obj.customDepthMaterial) materials.add(obj.customDepthMaterial);
    });
    if (ctx.scene.environment) textures.add(ctx.scene.environment);
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    if (ctx.controls) ctx.controls.dispose();
    if (ctx.renderer) {
      if (ctx.renderer.renderLists) ctx.renderer.renderLists.dispose();
      ctx.renderer.dispose();
      ctx.renderer.domElement.remove();
    }
    threeCtx = null;
  }

  function extractVeinsFromGltf(gltf) {
    if (!gltf || !gltf.scene) return [];
    if (gltf.scene.userData && Array.isArray(gltf.scene.userData.veins) && gltf.scene.userData.veins.length) {
      return gltf.scene.userData.veins;
    }
    let found = [];
    gltf.scene.traverse((obj) => {
      if (!found.length && obj.userData && Array.isArray(obj.userData.veins) && obj.userData.veins.length) {
        found = obj.userData.veins;
      }
    });
    return found;
  }

  /**
   * Builds a contoured 3D Tourniquet (گارو) around the active arm at world axial position xPos
   * by sampling raycast hits radially around the transformed GLB skin mesh!
   */
  function buildContouredTourniquetForMesh(THREE, skinMesh, xPos, centerYOverride) {
    const group = new THREE.Group();
    const rc = new THREE.Raycaster();
    const pts = [];
    const segs = 44;
    const centerY = Number.isFinite(centerYOverride) ? centerYOverride : 0.25;

    if (skinMesh) {
      skinMesh.updateWorldMatrix(true, false);
    }

    for (let i = 0; i < segs; i++) {
      const theta = (i / segs) * Math.PI * 2;
      const dirY = Math.cos(theta);
      const dirZ = Math.sin(theta);
      const origin = new THREE.Vector3(xPos, centerY + dirY * 2.8, dirZ * 2.8);
      const dir = new THREE.Vector3(0, -dirY, -dirZ).normalize();
      rc.set(origin, dir);
      let pt = null;
      if (skinMesh) {
        const hits = rc.intersectObject(skinMesh, false);
        if (hits && hits.length) {
          pt = hits[0].point.clone().addScaledVector(dir, -0.024);
        }
      }
      if (!pt) {
        pt = new THREE.Vector3(xPos, centerY + dirY * 0.62, dirZ * 0.72);
      }
      pts.push(pt);
    }

    const curve = new THREE.CatmullRomCurve3(pts, true);
    const strapGeo = new THREE.TubeGeometry(curve, 56, 0.046, 12, true);
    const strapMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      roughness: 0.40,
      metalness: 0.06,
      sheen: 0.38,
      sheenColor: new THREE.Color(0x7dd3fc)
    });
    const strapMesh = new THREE.Mesh(strapGeo, strapMat);
    strapMesh.renderOrder = 4;
    strapMesh.userData = { kind: 'tourniquet', part: 'tourniquet' };

    // Locate topmost point for buckle placement
    let topPt = pts[0];
    for (let i = 1; i < pts.length; i++) {
      if (pts[i].y > topPt.y) topPt = pts[i];
    }

    const buckleMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.085, 0.34),
      new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.24, metalness: 0.55 })
    );
    buckleMesh.position.set(xPos, topPt.y + 0.04, topPt.z);
    buckleMesh.renderOrder = 4;
    buckleMesh.userData = { kind: 'tourniquet', part: 'tourniquet' };

    const releaseButton = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.038, 0.15),
      new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.3, metalness: 0.2 })
    );
    releaseButton.position.set(xPos, topPt.y + 0.082, topPt.z);
    releaseButton.renderOrder = 4;
    releaseButton.userData = { kind: 'tourniquet', part: 'tourniquet' };

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.46, 0.36, 0.68),
      new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })
    );
    hitBox.position.set(xPos, topPt.y + 0.04, topPt.z);
    hitBox.userData = { kind: 'tourniquet', part: 'tourniquet' };

    group.add(strapMesh, buckleMesh, releaseButton, hitBox);
    group.userData = { hitMeshes: [strapMesh, buckleMesh, releaseButton, hitBox] };
    return group;
  }

  /**
   * Samples exact skin surface Y coordinate & normal on the active loaded GLB skin mesh in world space.
   */
  function sampleGlbSkinSurface(x, z, fallbackY) {
    if (!threeCtx || !threeCtx.activeSkinMesh) {
      return { y: fallbackY !== undefined ? fallbackY : 0.45, normalY: 1 };
    }
    const { THREE } = threeCtx;
    if (!threeCtx._surfaceRaycaster) {
      threeCtx._surfaceRaycaster = new THREE.Raycaster();
    }
    threeCtx.activeSkinMesh.updateWorldMatrix(true, false);
    threeCtx._surfaceRaycaster.set(new THREE.Vector3(x, 4.5, z), new THREE.Vector3(0, -1, 0));
    const hits = threeCtx._surfaceRaycaster.intersectObject(threeCtx.activeSkinMesh, false);
    if (hits && hits.length) {
      const h = hits[0];
      return {
        y: h.point.y,
        normalY: h.face ? h.face.normal.y : 1
      };
    }
    return { y: fallbackY !== undefined ? fallbackY : 0.45, normalY: 1 };
  }

  function createSkinInteractionProxy(THREE, sourceMesh, cellSize) {
    const sourceGeometry = sourceMesh && sourceMesh.geometry;
    const sourcePosition = sourceGeometry && sourceGeometry.attributes.position;
    if (!sourcePosition || !sourcePosition.count) return null;

    const sourceIndex = sourceGeometry.index;
    const sourceIndexArray = sourceIndex ? sourceIndex.array : null;
    const indexCount = sourceIndex ? sourceIndex.count : sourcePosition.count;
    const gridSize = cellSize || 0.02;
    const clusterByCell = new Map();
    const vertexCluster = new Uint32Array(sourcePosition.count);
    const clusterPositions = [];
    const clusterCounts = [];

    for (let i = 0; i < sourcePosition.count; i++) {
      const x = sourcePosition.getX(i);
      const y = sourcePosition.getY(i);
      const z = sourcePosition.getZ(i);
      const key = `${Math.floor(x / gridSize)},${Math.floor(y / gridSize)},${Math.floor(z / gridSize)}`;
      let cluster = clusterByCell.get(key);
      if (cluster === undefined) {
        cluster = clusterPositions.length / 3;
        clusterByCell.set(key, cluster);
        clusterPositions.push(0, 0, 0);
        clusterCounts.push(0);
      }
      vertexCluster[i] = cluster;
      const offset = cluster * 3;
      clusterPositions[offset] += x;
      clusterPositions[offset + 1] += y;
      clusterPositions[offset + 2] += z;
      clusterCounts[cluster]++;
    }

    for (let i = 0; i < clusterCounts.length; i++) {
      const offset = i * 3;
      clusterPositions[offset] /= clusterCounts[i];
      clusterPositions[offset + 1] /= clusterCounts[i];
      clusterPositions[offset + 2] /= clusterCounts[i];
    }

    const proxyIndices = [];
    const readSourceIndex = (i) => (sourceIndexArray ? sourceIndexArray[i] : i);
    for (let i = 0; i + 2 < indexCount; i += 3) {
      const a = vertexCluster[readSourceIndex(i)];
      const b = vertexCluster[readSourceIndex(i + 1)];
      const c = vertexCluster[readSourceIndex(i + 2)];
      if (a === b || b === c || c === a) continue;

      const a3 = a * 3, b3 = b * 3, c3 = c * 3;
      const ux = clusterPositions[b3] - clusterPositions[a3];
      const uy = clusterPositions[b3 + 1] - clusterPositions[a3 + 1];
      const uz = clusterPositions[b3 + 2] - clusterPositions[a3 + 2];
      const vx = clusterPositions[c3] - clusterPositions[a3];
      const vy = clusterPositions[c3 + 1] - clusterPositions[a3 + 1];
      const vz = clusterPositions[c3 + 2] - clusterPositions[a3 + 2];
      const nx = uy * vz - uz * vy;
      const ny = uz * vx - ux * vz;
      const nz = ux * vy - uy * vx;
      if (nx * nx + ny * ny + nz * nz < 1e-12) continue;
      proxyIndices.push(a, b, c);
    }

    if (!proxyIndices.length) return null;
    const proxyGeometry = new THREE.BufferGeometry();
    proxyGeometry.setAttribute(
      'position',
      new THREE.Float32BufferAttribute(clusterPositions, 3)
    );
    proxyGeometry.setIndex(proxyIndices);
    proxyGeometry.computeBoundingSphere();

    const skinHitProxy = sourceMesh.clone(false);
    skinHitProxy.name = `${sourceMesh.name || 'Skin'}_InteractionProxy`;
    skinHitProxy.geometry = proxyGeometry;
    skinHitProxy.material = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      colorWrite: false
    });
    skinHitProxy.userData = { kind: 'skin-hit-proxy' };
    skinHitProxy.visible = false;
    skinHitProxy.receiveShadow = false;
    skinHitProxy.frustumCulled = false;

    skinHitProxy.castShadow = false;
    if (sourceMesh.parent) sourceMesh.parent.add(skinHitProxy);
    return skinHitProxy;
  }

  /**
   * Loads (or retrieves from cache) the sculpted GLB model for `surfaceId` ('dorsal' | 'anterior'),
   * applies exact photorealistic PBR materials, traverses `userData.veins` to instantiate
   * interactive semi-translucent 3D TubeGeometry veins, and mounts it cleanly in the scene.
   */
  async function loadSurfaceGlb(surfaceId) {
    if (!threeCtx) return null;
    const { THREE, GLTFLoader } = threeCtx;
    const surfMeta = getSurfaceMeta(surfaceId);

    if (threeCtx.surfaceCache[surfaceId]) {
      return threeCtx.surfaceCache[surfaceId];
    }

    if (!GLTFLoader) {
      throw new Error('GLTFLoader is unavailable');
    }

    setGlbLoaderBadge(true, `در حال بارگذاری مدل سه‌بعدی ${surfMeta.labelFa}...`);

    const loader = new GLTFLoader();
    const gltf = await new Promise((resolve, reject) => {
      loader.load(surfMeta.modelUrl, resolve, undefined, reject);
    });

    const bundleGroup = new THREE.Group();
    bundleGroup.name = 'SurfaceBundle_' + surfaceId;

    // Align the user's sculpted GLB (Z: elbow -2.45 -> fingertips +1.38) cleanly onto the clinical armrest (+X distal, -X proximal)
    const MODEL_SCALE = 2.0;
    const modelAlignGroup = new THREE.Group();
    modelAlignGroup.name = 'ModelAlign_' + surfaceId;
    modelAlignGroup.scale.setScalar(MODEL_SCALE);
    modelAlignGroup.rotation.y = Math.PI / 2;

    // Both modelRoot & veinsRoot live inside surfaceFlipGroup so veins stay 100% locked to the GLB's exact surface coordinates!
    // Both arm_posterior_dorsal.glb (Back of Hand) and arm_anterior_palmar.glb (Open Palm & Antecubital Fossa) face +Y natively.
    const surfaceFlipGroup = new THREE.Group();
    surfaceFlipGroup.name = 'SurfaceFlip_' + surfaceId;
    modelAlignGroup.add(surfaceFlipGroup);
    bundleGroup.add(modelAlignGroup);

    const modelRoot = gltf.scene;
    let skinMesh = null;
    let skinMat = null;
    let subdermalMat = null;

    // Apply photorealistic PBR materials to the sculpted GLB meshes while preserving baked vertex colors!
    modelRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const nm = String(obj.name || '');
      const hasVertexColors = Boolean(obj.geometry && obj.geometry.attributes && obj.geometry.attributes.color);

      // Synthesize seamless cylindrical UVs when SDF mesh omits TEXCOORD_0 so skin-pore bumpMap renders crisply!
      if (obj.geometry && obj.geometry.attributes && obj.geometry.attributes.position && !obj.geometry.attributes.uv) {
        const pos = obj.geometry.attributes.position;
        const uvs = new Float32Array(pos.count * 2);
        for (let i = 0; i < pos.count; i++) {
          const vx = pos.getX(i);
          const vy = pos.getY(i);
          const vz = pos.getZ(i);
          uvs[i * 2] = (vz + 2.55) / 4.0;
          uvs[i * 2 + 1] = Math.atan2(vy, vx) / (Math.PI * 2) + 0.5;
        }
        obj.geometry.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      }

      if (nm.includes('Subdermal') || nm.includes('Core')) {
        subdermalMat = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          vertexColors: hasVertexColors,
          roughness: 0.72,
          metalness: 0.0,
          sheen: 0.25,
          sheenRoughness: 0.75,
          sheenColor: new THREE.Color(0xd97a66)
        });
        obj.material = subdermalMat;
        obj.renderOrder = 1;
        obj.receiveShadow = !threeCtx.isSoftGl;
      } else if (nm.includes('Nail')) {
        obj.material = new THREE.MeshPhysicalMaterial({
          color: 0xffffff,
          vertexColors: hasVertexColors,
          roughness: 0.22,
          metalness: 0.02,
          clearcoat: 0.65,
          clearcoatRoughness: 0.16
        });
        obj.renderOrder = 3;
      } else {
        // Primary Epidermis Skin Mesh: exact prompt PBR parameters over baked vertex colors!
        skinMat = new THREE.MeshStandardMaterial({
          color: 0xd9a788,
          vertexColors: hasVertexColors,
          roughness: 0.58,
          metalness: 0.0,
          bumpMap: threeCtx.skinPoreBumpTex,
          bumpScale: 0.009,
          transparent: false,
          opacity: 1.0,
          depthWrite: true
        });
        obj.material = skinMat;
        obj.renderOrder = 1;
        obj.castShadow = !threeCtx.isSoftGl;
        obj.receiveShadow = !threeCtx.isSoftGl;
        obj.userData = Object.assign({}, obj.userData, { kind: 'skin', surface: surfaceId });
        if (!skinMesh) skinMesh = obj;
      }
    });

    const skinHitMesh = createSkinInteractionProxy(THREE, skinMesh, 0.035) || skinMesh;

    surfaceFlipGroup.add(modelRoot);

    // Ground the sculpted arm first so world matrices are finalized before secondary-vein surface projection
    bundleGroup.updateMatrixWorld(true);
    const armBoxPre = new THREE.Box3().setFromObject(modelRoot);
    if (Number.isFinite(armBoxPre.min.y)) {
      modelAlignGroup.position.y += -0.56 - armBoxPre.min.y;
      bundleGroup.updateMatrixWorld(true);
    }

    // Traverse loaded GLB's `userData.veins` array + generate anatomically anchored secondary & micro-tributary veins
    const baseRawVeins = extractVeinsFromGltf(gltf);
    const secondarySpecs = generateSecondaryVeinSpecs(THREE, surfaceId, baseRawVeins, skinMesh, surfaceFlipGroup);
    const rawVeins = baseRawVeins.concat(secondarySpecs);

    const veinsRoot = new THREE.Group();
    veinsRoot.name = 'VeinNetwork_' + surfaceId;
    surfaceFlipGroup.add(veinsRoot);

    const veinMeshes = {};
    const veinHitMeshes = [];
    const hitColliderMat = threeCtx.hitColliderMat;

    rawVeins.forEach((vSpec) => {
      if (!vSpec || !Array.isArray(vSpec.points) || vSpec.points.length < 2) return;
      const pts = vSpec.points.map((p) => new THREE.Vector3(p[0], p[1], p[2]));
      const curve = new THREE.CatmullRomCurve3(pts);

      const coreMeta = typeof Core.getIvVeinMeta === 'function' ? Core.getIvVeinMeta(vSpec.id) : null;
      const hasExactMeta = Boolean(coreMeta && coreMeta.id === vSpec.id);
      const isSecondary = Boolean(vSpec.isSecondary || (hasExactMeta && coreMeta.isSecondary));
      const isMicroTributary = Boolean(vSpec.isMicroTributary);
      const rawRadius = Number(vSpec.radius) || (isMicroTributary ? 0.0068 : isSecondary ? 0.0108 : 0.014);
      const tubeRadius = rawRadius * (isMicroTributary ? 1.0 : 1.12);
      const isBranch = Boolean(
        isMicroTributary ||
          vSpec.isBranch ||
          vSpec.selectable === false ||
          (hasExactMeta && (coreMeta.isBranch || coreMeta.selectable === false))
      );

      const vGroup = new THREE.Group();
      const segs = isMicroTributary ? 24 : 44;
      const radSegs = isMicroTributary ? 8 : 14;
      const tubeGeo = new THREE.TubeGeometry(curve, segs, tubeRadius, radSegs, false);
      const baseOpacity = isMicroTributary ? 0.44 : isSecondary ? 0.66 : isBranch ? 0.56 : 0.78;
      const vMat = new THREE.MeshPhysicalMaterial({
        color: isMicroTributary ? 0x155e75 : isSecondary ? 0x0891b2 : isBranch ? 0x0e7490 : 0x0284c7,
        emissive: 0x082f49,
        emissiveIntensity: isMicroTributary ? 0.14 : isSecondary ? 0.24 : isBranch ? 0.18 : 0.34,
        roughness: 0.34,
        metalness: 0.04,
        clearcoat: 0.28,
        clearcoatRoughness: 0.30,
        transparent: true,
        opacity: baseOpacity,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -1
      });

      const vMesh = new THREE.Mesh(tubeGeo, vMat);
      vMesh.renderOrder = 2;
      vMesh.userData = {
        kind: 'vein',
        veinId: vSpec.id,
        selectable: !isBranch,
        isSecondary,
        isMicroTributary,
        surface: surfaceId
      };
      vGroup.add(vMesh);

      if (!isBranch) {
        veinHitMeshes.push(vMesh);
        const hitGeo = new THREE.TubeGeometry(curve, 24, Math.max(tubeRadius * 3.0, 0.042), 8, false);
        const hitMesh = new THREE.Mesh(hitGeo, hitColliderMat);
        hitMesh.userData = { kind: 'vein', veinId: vSpec.id, selectable: true, isSecondary, surface: surfaceId };
        vGroup.add(hitMesh);
        veinHitMeshes.push(hitMesh);

        // Subtle anatomical venous valve ring
        const valveT = Math.max(0.2, Math.min(0.8, Number(vSpec.valveRatio) || 0.55));
        const valvePt = curve.getPointAt(valveT);
        const valveTan = curve.getTangentAt(valveT);
        const valveGeo = new THREE.TorusGeometry(tubeRadius * 1.18, tubeRadius * 0.24, 8, 16);
        const valveMat = new THREE.MeshStandardMaterial({
          color: isSecondary ? 0x22d3ee : 0x38bdf8,
          emissive: 0x0284c7,
          emissiveIntensity: 0.42,
          roughness: 0.3,
          transparent: true,
          opacity: isSecondary ? 0.56 : 0.72
        });
        const valveMesh = new THREE.Mesh(valveGeo, valveMat);
        valveMesh.position.copy(valvePt);
        valveMesh.lookAt(valvePt.clone().add(valveTan));
        valveMesh.renderOrder = 2;
        vGroup.add(valveMesh);

        veinMeshes[vSpec.id] = {
          id: vSpec.id,
          spec: vSpec,
          group: vGroup,
          mesh: vMesh,
          mat: vMat,
          valveMesh,
          curve,
          midPt: curve.getPointAt(0.5),
          radius: tubeRadius * MODEL_SCALE,
          baseOpacity,
          isBranch: false,
          isSecondary,
          isMicroTributary: false
        };
      } else {
        veinMeshes[vSpec.id] = {
          id: vSpec.id,
          spec: vSpec,
          group: vGroup,
          mesh: vMesh,
          mat: vMat,
          valveMesh: null,
          curve,
          midPt: curve.getPointAt(0.5),
          radius: tubeRadius * MODEL_SCALE,
          baseOpacity,
          isBranch: true,
          isSecondary,
          isMicroTributary
        };
      }

      veinsRoot.add(vGroup);
    });

    const groundedBox = new THREE.Box3().setFromObject(modelRoot);
    const armCenterY = groundedBox.getCenter(new THREE.Vector3()).y;

    // Optional deep brachial artery & median nerve anatomical caution references in anterior X-Ray view
    let cautionGroup = null;
    if (surfaceId === 'anterior') {
      cautionGroup = new THREE.Group();
      const artPts = [
        new THREE.Vector3(-4.4, armCenterY + 0.14, 0.20),
        new THREE.Vector3(-3.5, armCenterY + 0.12, 0.18),
        new THREE.Vector3(-2.4, armCenterY + 0.08, 0.14),
        new THREE.Vector3(-1.0, armCenterY + 0.04, -0.14),
        new THREE.Vector3(0.4, armCenterY - 0.02, -0.22)
      ];
      const artCurve = new THREE.CatmullRomCurve3(artPts);
      const artMesh = new THREE.Mesh(
        new THREE.TubeGeometry(artCurve, 30, 0.026, 10, false),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.35, transparent: true, opacity: 0.68 })
      );
      artMesh.renderOrder = 2;

      const nervePts = [
        new THREE.Vector3(-4.4, armCenterY + 0.12, 0.30),
        new THREE.Vector3(-3.5, armCenterY + 0.10, 0.28),
        new THREE.Vector3(-2.2, armCenterY + 0.06, 0.06),
        new THREE.Vector3(-0.6, armCenterY + 0.02, 0.02),
        new THREE.Vector3(0.6, armCenterY - 0.02, 0.0)
      ];
      const nerveCurve = new THREE.CatmullRomCurve3(nervePts);
      const nerveMesh = new THREE.Mesh(
        new THREE.TubeGeometry(nerveCurve, 30, 0.018, 8, false),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4, transparent: true, opacity: 0.65 })
      );
      nerveMesh.renderOrder = 2;
      cautionGroup.add(artMesh, nerveMesh);
      bundleGroup.add(cautionGroup);
    }

    // Contoured 3D Tourniquet (گارو) placed anatomically proximal to the active cannulation area
    const tourniquetX = surfaceId === 'anterior' ? -4.32 : -1.72;
    const tourniquetGroup = buildContouredTourniquetForMesh(THREE, skinHitMesh, tourniquetX, armCenterY);
    bundleGroup.add(tourniquetGroup);

    const cacheEntry = {
      surfaceId,
      modelUrl: surfMeta.modelUrl,
      bundleGroup,
      modelAlignGroup,
      baseAlignY: modelAlignGroup.position.y,
      baseScale: MODEL_SCALE,
      surfaceFlipGroup,
      modelRoot,
      skinMesh,
      skinHitMesh,
      skinMat,
      subdermalMat,
      veinsRoot,
      veinMeshes,
      veinMeshIds: Object.keys(veinMeshes),
      veinHitMeshes,
      veinWorldSamples: [],
      armBounds: null,
      veinSpecs: rawVeins,
      tourniquetGroup,
      tourniquetBaseY: tourniquetGroup.position.y,
      tourniquetHitMeshes: (tourniquetGroup.userData && tourniquetGroup.userData.hitMeshes) || [],
      cautionGroup,
      appliedProfileId: ''
    };

    recomputeSurfaceWorldSamples(cacheEntry);
    threeCtx.surfaceCache[surfaceId] = cacheEntry;
    setGlbLoaderBadge(false);
    return cacheEntry;
  }

  function disposeSurfaceCacheEntry(entry) {
    if (!entry || !entry.bundleGroup) return;
    const geometries = new Set();
    const materials = new Set();
    const textures = new Set();
    const retainedTextures = new Set(
      Object.values((threeCtx && threeCtx.skinBumpMapByStyle) || {})
    );
    entry.bundleGroup.traverse((obj) => {
      if (obj.geometry) geometries.add(obj.geometry);
      if (obj.material) {
        const list = Array.isArray(obj.material) ? obj.material : [obj.material];
        list.forEach((material) => {
          if (material === (threeCtx && threeCtx.hitColliderMat)) return;
          materials.add(material);
          Object.keys(material).forEach((key) => {
            const value = material[key];
            if (value && value.isTexture && !retainedTextures.has(value)) textures.add(value);
          });
        });
      }
      if (obj.customDepthMaterial) materials.add(obj.customDepthMaterial);
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    entry.bundleGroup.removeFromParent();
  }

  /**
   * Generates anatomically anchored selectable secondary veins + fine anastomotic micro-tributaries
   * directly on top of the sculpted GLB skin mesh by interpolating between true GLB trunk veins
   * and raycasting every control point onto `skinMesh`.
   */
  function generateSecondaryVeinSpecs(THREE, surfaceId, baseVeins, skinMesh, surfaceFlipGroup) {
    if (!Array.isArray(baseVeins) || !baseVeins.length || !skinMesh || !surfaceFlipGroup) return [];
    const byId = {};
    baseVeins.forEach((v) => {
      if (v && v.id && Array.isArray(v.points) && v.points.length >= 2) {
        byId[v.id] = new THREE.CatmullRomCurve3(v.points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
      }
    });

    const raycaster = new THREE.Raycaster();
    const downDir = new THREE.Vector3(0, -1, 0);
    surfaceFlipGroup.updateWorldMatrix(true, false);
    const invFlip = surfaceFlipGroup.matrixWorld.clone().invert();
    const flipMat = surfaceFlipGroup.matrixWorld;

    function projectLocalPointToSkin(localPt, subdermalInset) {
      const worldPt = localPt.clone().applyMatrix4(flipMat);
      raycaster.set(new THREE.Vector3(worldPt.x, worldPt.y + 1.4, worldPt.z), downDir);
      const hits = raycaster.intersectObject(skinMesh, false);
      if (hits && hits.length) {
        const hp = hits[0].point.clone();
        // Slight subdermal seating so vein sits cleanly beneath epidermis without floating
        hp.y -= subdermalInset || 0.004;
        const backLocal = hp.applyMatrix4(invFlip);
        return [backLocal.x, backLocal.y, backLocal.z];
      }
      return [localPt.x, localPt.y, localPt.z];
    }

    function buildBridgedCurve(id, curveA, tA0, tA1, curveB, tB0, tB1, zBow, radius, isSecondary, isMicro) {
      if (!curveA && !curveB) return null;
      const cA = curveA || curveB;
      const cB = curveB || curveA;
      const pts = [];
      const steps = isMicro ? 5 : 7;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const pA = cA.getPointAt(Math.max(0.02, Math.min(0.98, tA0 + (tA1 - tA0) * u)));
        const pB = cB.getPointAt(Math.max(0.02, Math.min(0.98, tB0 + (tB1 - tB0) * u)));
        const mix = pA.clone().lerp(pB, u);
        // Gentle anatomical sinusoidal bend across dorsal/volar plane
        const arch = Math.sin(u * Math.PI) * (zBow || 0);
        mix.z += arch;
        pts.push(projectLocalPointToSkin(mix, isMicro ? 0.005 : 0.003));
      }
      return {
        id,
        points: pts,
        radius,
        selectable: Boolean(isSecondary && !isMicro),
        isSecondary: Boolean(isSecondary),
        isMicroTributary: Boolean(isMicro),
        isBranch: Boolean(isMicro),
        valveRatio: 0.48
      };
    }

    function buildOffsetParallel(id, curveA, tStart, tEnd, offsetZ, bowZ, radius, isSecondary, isMicro) {
      if (!curveA) return null;
      const pts = [];
      const steps = isMicro ? 5 : 7;
      for (let i = 0; i <= steps; i++) {
        const u = i / steps;
        const t = Math.max(0.02, Math.min(0.98, tStart + (tEnd - tStart) * u));
        const p = curveA.getPointAt(t).clone();
        p.z += offsetZ + Math.sin(u * Math.PI) * (bowZ || 0);
        pts.push(projectLocalPointToSkin(p, isMicro ? 0.005 : 0.003));
      }
      return {
        id,
        points: pts,
        radius,
        selectable: Boolean(isSecondary && !isMicro),
        isSecondary: Boolean(isSecondary),
        isMicroTributary: Boolean(isMicro),
        isBranch: Boolean(isMicro),
        valveRatio: 0.52
      };
    }

    const out = [];
    const fallbackCurve = Object.values(byId)[0];

    if (surfaceId === 'dorsal') {
      const cCeph = byId.cephalic_dorsal || byId.dorsal_arch_radial || fallbackCurve;
      const cAcc = byId.accessory_cephalic || byId.dorsal_arch_center || fallbackCurve;
      const cBas = byId.basilic_dorsal || byId.dorsal_arch_ulnar || fallbackCurve;
      const cMeta1 = byId.metacarpal_1_thumb || byId.dorsal_arch_radial || fallbackCurve;
      const cMeta2 = byId.metacarpal_2_radial || byId.dorsal_arch_center || fallbackCurve;
      const cMeta3 = byId.metacarpal_3_mid || byId.dorsal_arch_center || fallbackCurve;
      const cMeta4 = byId.metacarpal_4_ulnar || byId.dorsal_arch_ulnar || fallbackCurve;
      const cArchC = byId.dorsal_arch_center || cMeta2;

      // 3 Selectable Secondary Dorsal Veins (matching clinical-core.js IDs)
      const s1 = buildBridgedCurve('dorsal_trib_radial_branch', cCeph, 0.22, 0.72, cAcc, 0.30, 0.85, -0.028, 0.0112, true, false);
      const s2 = buildBridgedCurve('dorsal_trib_intermetacarpal', cMeta2, 0.16, 0.62, cMeta3, 0.34, 0.88, 0.018, 0.0108, true, false);
      const s3 = buildBridgedCurve('dorsal_trib_ulnar_forearm', cBas, 0.15, 0.65, cAcc, 0.55, 0.92, 0.032, 0.0112, true, false);
      if (s1) out.push(s1);
      if (s2) out.push(s2);
      if (s3) out.push(s3);

      // 7 Fine Anatomical Micro-Tributaries & Communicating Anastomoses
      const micros = [
        buildBridgedCurve('dorsal_micro_1', cMeta1, 0.30, 0.65, cMeta2, 0.25, 0.72, -0.012, 0.0072, false, true),
        buildBridgedCurve('dorsal_micro_2', cMeta3, 0.25, 0.68, cMeta4, 0.22, 0.70, 0.014, 0.0070, false, true),
        buildBridgedCurve('dorsal_micro_3', cArchC, 0.22, 0.65, cBas, 0.25, 0.74, 0.022, 0.0072, false, true),
        buildBridgedCurve('dorsal_micro_4', cCeph, 0.35, 0.78, cMeta1, 0.18, 0.62, -0.018, 0.0068, false, true),
        buildOffsetParallel('dorsal_micro_5', cAcc, 0.15, 0.78, -0.055, -0.018, 0.0070, false, true),
        buildOffsetParallel('dorsal_micro_6', cBas, 0.20, 0.84, 0.048, 0.015, 0.0068, false, true),
        buildOffsetParallel('dorsal_micro_7', cCeph, 0.12, 0.72, 0.042, -0.012, 0.0065, false, true)
      ];
      micros.forEach((m) => { if (m) out.push(m); });
    } else {
      const cMedCub = byId.median_cubital_main || fallbackCurve;
      const cCeph = byId.cephalic_anterior || fallbackCurve;
      const cBas = byId.basilic_anterior || fallbackCurve;
      const cAntebr = byId.median_antebrachial || cMedCub;
      const cMedCeph = byId.median_cephalic_branch || cCeph;
      const cMedBas = byId.median_basilic_branch || cBas;

      // 3 Selectable Secondary Anterior Veins (matching clinical-core.js IDs)
      const s1 = buildBridgedCurve('anterior_trib_m_branch', cAntebr, 0.35, 0.78, cCeph, 0.36, 0.78, -0.026, 0.0115, true, false);
      const s2 = buildOffsetParallel('anterior_trib_radial_forearm', cCeph, 0.28, 0.86, -0.068, -0.022, 0.0112, true, false);
      const s3 = buildOffsetParallel('anterior_trib_ulnar_forearm', cBas, 0.24, 0.84, 0.065, 0.022, 0.0110, true, false);
      if (s1) out.push(s1);
      if (s2) out.push(s2);
      if (s3) out.push(s3);

      // 7 Fine Anatomical Micro-Tributaries & Volar Anastomoses
      const micros = [
        buildBridgedCurve('anterior_micro_1', cAntebr, 0.18, 0.56, cBas, 0.32, 0.72, 0.022, 0.0072, false, true),
        buildBridgedCurve('anterior_micro_2', cAntebr, 0.12, 0.48, cCeph, 0.50, 0.84, -0.020, 0.0070, false, true),
        buildBridgedCurve('anterior_micro_3', cMedCeph, 0.20, 0.65, cMedBas, 0.22, 0.68, 0.016, 0.0072, false, true),
        buildBridgedCurve('anterior_micro_4', cMedCub, 0.18, 0.62, cBas, 0.14, 0.44, 0.018, 0.0070, false, true),
        buildOffsetParallel('anterior_micro_5', cAntebr, 0.15, 0.78, 0.048, 0.014, 0.0068, false, true),
        buildOffsetParallel('anterior_micro_6', cCeph, 0.14, 0.64, 0.052, -0.014, 0.0066, false, true),
        buildOffsetParallel('anterior_micro_7', cBas, 0.16, 0.66, -0.048, 0.012, 0.0066, false, true)
      ];
      micros.forEach((m) => { if (m) out.push(m); });
    }

    return out;
  }

  /**
   * Recomputes world-space vein centerline lookup samples and bounding box
   * (called once on GLB load and whenever patient body-habitus arm scaling changes).
   */
  function recomputeSurfaceWorldSamples(cacheEntry) {
    if (!cacheEntry || !threeCtx || !threeCtx.THREE) return;
    const THREE = threeCtx.THREE;
    cacheEntry.bundleGroup.updateMatrixWorld(true);
    const samples = [];
    Object.keys(cacheEntry.veinMeshes).forEach((vId) => {
      const item = cacheEntry.veinMeshes[vId];
      if (!item || item.isBranch || !item.curve || !item.mesh) return;
      item.mesh.updateWorldMatrix(true, false);
      const count = 24;
      for (let i = 0; i < count; i++) {
        const t = 0.08 + (i / (count - 1)) * 0.84;
        const wPt = item.curve.getPointAt(t).clone().applyMatrix4(item.mesh.matrixWorld);
        const rawTan = item.curve.getTangentAt(t).clone().transformDirection(item.mesh.matrixWorld);
        if (rawTan.x > 0.05) rawTan.negate();
        const th = new THREE.Vector3(rawTan.x, 0, rawTan.z);
        if (th.lengthSq() < 0.0001) th.set(-1, 0, 0);
        else th.normalize();
        const rawYaw = Math.atan2(th.z, -th.x);
        const yaw = Math.max(-0.66, Math.min(0.66, rawYaw));
        const proxX = -Math.cos(yaw);
        const proxZ = Math.sin(yaw);
        const latX = proxZ;
        const latZ = -proxX;
        samples.push({
          veinId: vId,
          t,
          x: wPt.x,
          y: wPt.y,
          z: wPt.z,
          yaw,
          proxX,
          proxZ,
          latX,
          latZ,
          isSecondary: Boolean(item.isSecondary)
        });
      }
    });
    cacheEntry.veinWorldSamples = samples;
    const gBox = new THREE.Box3().setFromObject(cacheEntry.modelRoot || cacheEntry.skinMesh);
    const avgY = gBox.getCenter(new THREE.Vector3()).y;
    cacheEntry.armBounds = {
      minX: gBox.min.x,
      maxX: gBox.max.x,
      minZ: gBox.min.z,
      maxZ: gBox.max.z,
      topY: gBox.max.y,
      avgY
    };
    if (threeCtx.activeSurfaceEntry === cacheEntry) {
      threeCtx.veinWorldSamples = samples;
      threeCtx.armBounds = cacheEntry.armBounds;
    }
  }

  /**
   * Finds the exact nearest selectable vein point to world (x, z) for true 1:1 free-hand aiming.
   */
  function findNearestVeinAtWorldXZ(x, z) {
    if (!threeCtx || !threeCtx.veinWorldSamples || !threeCtx.veinWorldSamples.length) return null;
    const samples = threeCtx.veinWorldSamples;
    let best = samples[0];
    let bestD2 = Infinity;
    for (let i = 0; i < samples.length; i++) {
      const s = samples[i];
      const dx = x - s.x;
      const dz = z - s.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = s;
      }
    }
    const dx = x - best.x;
    const dz = z - best.z;
    const signedLatWorld = dx * best.latX + dz * best.latZ;
    const signedLatMm = Math.max(-9.5, Math.min(9.5, signedLatWorld / 0.052));
    return {
      veinId: best.veinId,
      t: best.t,
      x: best.x,
      y: best.y,
      z: best.z,
      yaw: best.yaw,
      proxX: best.proxX,
      proxZ: best.proxZ,
      latX: best.latX,
      latZ: best.latZ,
      signedLatMm: Number((Math.round(signedLatMm * 10) / 10).toFixed(1))
    };
  }

  /**
   * Computes exact 3D world-space puncture anchor point, proximal tangent vector (aligned toward heart/-X),
   * lateral perpendicular axis, and surface Y on the active `.glb` model for `veinId`.
   */
  function getActiveVeinAnchor(veinId, axialOffsetT) {
    if (!threeCtx) return null;
    const { THREE } = threeCtx;
    const item =
      (threeCtx.veinMeshes && threeCtx.veinMeshes[veinId]) ||
      (threeCtx.veinMeshes && Object.values(threeCtx.veinMeshes).find((v) => !v.isBranch));

    if (!item || !item.curve || !item.mesh) {
      return {
        point: new THREE.Vector3(0.5, 0.42, 0),
        skinY: 0.44,
        veinY: 0.41,
        tangentProx: new THREE.Vector3(-1, 0, 0),
        lateralDir: new THREE.Vector3(0, 0, 1),
        yaw: 0,
        radius: 0.032
      };
    }

    item.mesh.updateWorldMatrix(true, false);
    const t = Math.max(0.18, Math.min(0.82, 0.5 + (Number(axialOffsetT) || 0)));
    const localPt = item.curve.getPointAt(t);
    const pt = localPt.clone().applyMatrix4(item.mesh.matrixWorld);

    const rawTan = item.curve.getTangentAt(t).clone().transformDirection(item.mesh.matrixWorld);
    // Ensure tangent points proximally (toward -X / elbow / heart) for proper clinical IV insertion direction!
    if (rawTan.x > 0.05) {
      rawTan.negate();
    }
    const tangentHoriz = new THREE.Vector3(rawTan.x, 0, rawTan.z);
    if (tangentHoriz.lengthSq() < 0.0001) {
      tangentHoriz.set(-1, 0, 0);
    } else {
      tangentHoriz.normalize();
    }
    // Clamp yaw within ±38° of proximal (-X) so transverse arches (e.g. dorsal venous arch)
    // are cannulated ergonomically from distal toward proximal instead of 90° across the hand
    const rawYaw = Math.atan2(tangentHoriz.z, -tangentHoriz.x);
    const yaw = Math.max(-0.66, Math.min(0.66, rawYaw));
    const clampedProx = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw)).normalize();
    // Lateral vector perpendicular to insertion axis in horizontal XZ plane
    const lateralDir = new THREE.Vector3(0, 1, 0).cross(clampedProx).normalize();
    const surf = sampleGlbSkinSurface(pt.x, pt.z, pt.y + 0.02);

    return {
      point: pt,
      skinY: Math.max(surf.y, pt.y + 0.010),
      veinY: pt.y,
      tangentProx: clampedProx,
      lateralDir,
      yaw,
      radius: item.radius || 0.032,
      item
    };
  }

  /**
   * Switches active anatomical surface ('dorsal' | 'anterior'), loads the matching GLB,
   * swaps the active arm & vein network, updates scenarios & vein list, and transitions camera.
   */
  async function switchSurface(surfaceId, opts) {
    const options = opts || {};
    const targetSurface = surfaceId === 'anterior' ? 'anterior' : 'dorsal';
    const surfaceChanged = state.surface !== targetSurface;
    state.surface = targetSurface;

    const surfMeta = getSurfaceMeta(targetSurface);
    const surfScenarios = getScenariosForSurface(targetSurface);
    const surfVeins = getSelectableVeinsForSurface(targetSurface);

    if (surfaceChanged || !surfScenarios.some((s) => s.id === state.scenarioId)) {
      state.scenarioId = surfMeta.defaultScenarioId || (surfScenarios[0] ? surfScenarios[0].id : 'normal_adult');
    }
    if (surfaceChanged || !surfVeins.some((v) => v.id === state.veinId)) {
      state.veinId = surfMeta.defaultVeinId || (surfVeins[0] ? surfVeins[0].id : 'median_cubital_main');
    }

    // Choose clinically appropriate default gauge when switching surface
    if (surfaceChanged && !options.keepGauge) {
      const vMeta = Core.getIvVeinMeta(state.veinId);
      if (vMeta && vMeta.recommendedGauges && vMeta.recommendedGauges.length) {
        state.gauge = vMeta.recommendedGauges[0];
      }
    }

    if (surfaceChanged && !options.keepAttempt) {
      animTween = null;
      Object.assign(state, getFreshAttemptDefaults());
      const vMeta = Core.getIvVeinMeta(state.veinId);
      state.insertionAngleDeg = Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);
    }

    rebuildSurfaceControlsDom();
    savePersistedData();

    if (threeCtx) {
      try {
        const entry = await loadSurfaceGlb(targetSurface);
        if (!entry || !threeCtx) return;

        // Swap active GLB bundle in limbGroup cleanly
        Object.keys(threeCtx.surfaceCache).forEach((k) => {
          const b = threeCtx.surfaceCache[k].bundleGroup;
          if (b && b.parent === threeCtx.limbGroup) {
            threeCtx.limbGroup.remove(b);
          }
        });
        threeCtx.limbGroup.add(entry.bundleGroup);
        threeCtx.limbGroup.updateMatrixWorld(true);

        threeCtx.activeSurfaceEntry = entry;
        threeCtx.activeSkinMesh = entry.skinHitMesh || entry.skinMesh;
        threeCtx.skinMat = entry.skinMat;
        threeCtx.veinMeshes = entry.veinMeshes;
        threeCtx.veinMeshIds = entry.veinMeshIds;
        threeCtx.veinHitMeshes = entry.veinHitMeshes.concat([threeCtx.reticleRing]);
        threeCtx.veinWorldSamples = entry.veinWorldSamples || [];
        threeCtx.armBounds = entry.armBounds || null;
        threeCtx.tourniquetGroup = entry.tourniquetGroup;
        threeCtx.tourniquetHitMeshes = entry.tourniquetHitMeshes || [];
        threeCtx.cautionGroup = entry.cautionGroup;
        Object.keys(threeCtx.surfaceCache).forEach((cachedSurfaceId) => {
          if (cachedSurfaceId === targetSurface) return;
          const staleEntry = threeCtx.surfaceCache[cachedSurfaceId];
          delete threeCtx.surfaceCache[cachedSurfaceId];
          disposeSurfaceCacheEntry(staleEntry);
        });
        threeCtx._lastDressingKey = '';
        if (typeof threeCtx.applyRenderQuality === 'function') {
          threeCtx.applyRenderQuality();
        }

        // Ensure state.veinId exists in the loaded GLB's userData.veins
        if (!threeCtx.veinMeshes[state.veinId]) {
          const firstV = Object.values(threeCtx.veinMeshes).find((v) => !v.isBranch);
          if (firstV) state.veinId = firstV.id;
        }

        const nextPreset = options.cameraPreset || (surfaceChanged ? 'overview' : state.cameraPreset || 'overview');
        applyCameraPreset(nextPreset, Boolean(options.instantCamera));
        if (!options.instantCamera && surfaceChanged) {
          // Immediately sweep 45% toward the new anatomical view so the switch is unmistakable on frame 1
          threeCtx.camera.position.lerp(threeCtx.desiredCamPos, 0.45);
          threeCtx.controls.target.lerp(threeCtx.desiredCamTarget, 0.45);
        }
        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
        resizeThreeScene();
        threeCtx.controls.update();
        threeCtx.renderer.render(threeCtx.scene, threeCtx.camera);

        if (!options.silent) {
          playTactileAudio('step');
          toast(`نمای فعال تغییر کرد: ${surfMeta.labelFa}`);
        }
      } catch (err) {
        setGlbLoaderBadge(false);
        toast('خطا در بارگذاری مدل سه‌بعدی اندام');
      }
    }
  }

  /**
   * Builds the high-fidelity multi-part 3D IV Angiocatheter oriented along local -X
   * (needle tip at 0 pointing proximally toward -X, frosted hub & clear flashback chamber along +X).
   */
  function buildPhotorealisticCatheterAssembly(THREE, hitColliderMat) {
    const catheterPivot = new THREE.Group();
    catheterPivot.rotation.order = 'YXZ';

    const catheterAssembly = new THREE.Group();
    catheterPivot.add(catheterAssembly);

    const catheterHitMeshes = [];

    // 1. Stylet Assembly: Polished Stainless Steel Bevel Needle (metalness: 0.95) + Transparent Flashback Chamber
    const styletGroup = new THREE.Group();
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      metalness: 0.95,
      roughness: 0.12
    });

    // Sharp beveled stainless needle tip pointing toward -X
    const needleBevel = new THREE.Mesh(new THREE.ConeGeometry(0.017, 0.10, 16), steelMat);
    needleBevel.rotation.z = Math.PI / 2;
    needleBevel.position.set(0.05, 0, 0);
    needleBevel.renderOrder = 4;

    const needleShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.016, 1.24, 16),
      steelMat
    );
    needleShaft.rotation.z = Math.PI / 2;
    needleShaft.position.set(0.70, 0, 0);
    needleShaft.renderOrder = 4;

    // Crystal-clear transparent acrylic Flashback Chamber
    const chamberShellMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.06,
      metalness: 0.04,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.34,
      depthWrite: false
    });
    const chamberShell = new THREE.Mesh(
      new THREE.CylinderGeometry(0.072, 0.072, 0.60, 18),
      chamberShellMat
    );
    chamberShell.rotation.z = Math.PI / 2;
    chamberShell.position.set(1.62, 0, 0);
    chamberShell.renderOrder = 5;
    chamberShell.userData = { kind: 'catheter', part: 'stylet_chamber' };
    catheterHitMeshes.push(chamberShell);

    // Crimson venous blood column inside the transparent Flashback Chamber (grows along +X from needle side)
    const bloodGeo = new THREE.CylinderGeometry(0.058, 0.058, 0.56, 16);
    bloodGeo.rotateZ(Math.PI / 2);
    bloodGeo.translate(0.28, 0, 0);
    const bloodMat = new THREE.MeshPhysicalMaterial({
      color: 0xb91c1c,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.52,
      roughness: 0.16,
      metalness: 0.05,
      clearcoat: 0.55
    });
    const bloodColumn = new THREE.Mesh(bloodGeo, bloodMat);
    bloodColumn.position.set(1.33, 0, 0);
    bloodColumn.scale.set(0.01, 1, 1);
    bloodColumn.visible = false;
    bloodColumn.renderOrder = 4;

    const gripFin = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.19, 0.08),
      new THREE.MeshPhysicalMaterial({
        color: 0xe2e8f0,
        roughness: 0.28,
        metalness: 0.12,
        transparent: true,
        opacity: 0.85
      })
    );
    gripFin.position.set(1.56, 0.095, 0);
    gripFin.renderOrder = 4;
    gripFin.userData = { kind: 'catheter', part: 'stylet_chamber' };
    catheterHitMeshes.push(gripFin);

    const filterCap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.066, 0.066, 0.11, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0.05 })
    );
    filterCap.rotation.z = Math.PI / 2;
    filterCap.position.set(1.96, 0, 0);
    filterCap.renderOrder = 4;

    const chamberGrabCollider = new THREE.Mesh(
      new THREE.BoxGeometry(0.92, 0.42, 0.48),
      hitColliderMat
    );
    chamberGrabCollider.position.set(1.62, 0.04, 0);
    chamberGrabCollider.userData = { kind: 'catheter', part: 'stylet_chamber' };
    catheterHitMeshes.push(chamberGrabCollider);

    styletGroup.add(
      needleBevel,
      needleShaft,
      chamberShell,
      bloodColumn,
      gripFin,
      filterCap,
      chamberGrabCollider
    );

    // 2. Flexible PTFE Cannula Sheath + Frosted Translucent Gauge-Coded Hub & Butterfly Wings
    const cannulaGroup = new THREE.Group();
    const sheathMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.22,
      metalness: 0.06,
      clearcoat: 0.45,
      transparent: true,
      opacity: 0.86
    });
    const sheathTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.029, 0.82, 16),
      sheathMat
    );
    sheathTube.rotation.z = Math.PI / 2;
    sheathTube.position.set(0.49, 0, 0);
    sheathTube.renderOrder = 4;
    const kinkedSheath = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.25, 0.035, 0),
          new THREE.Vector3(0.58, 0.035, 0),
          new THREE.Vector3(0.66, -0.005, 0),
          new THREE.Vector3(0.73, 0.09, 0),
          new THREE.Vector3(0.80, 0.035, 0),
          new THREE.Vector3(1.08, 0.035, 0)
        ]),
        20,
        0.027,
        12,
        false
      ),
      new THREE.MeshBasicMaterial({
        color: 0xfb6a35,
        side: THREE.DoubleSide
      })
    );
    kinkedSheath.visible = false;
    kinkedSheath.renderOrder = 5;

    const hubMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      roughness: 0.34,
      metalness: 0.05,
      clearcoat: 0.28,
      transparent: true,
      opacity: 0.84
    });

    const hubBody = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.062, 0.42, 18), hubMat);
    hubBody.rotation.z = Math.PI / 2;
    hubBody.position.set(1.10, 0, 0);
    hubBody.renderOrder = 4;
    hubBody.userData = { kind: 'catheter', part: 'cannula_hub' };
    catheterHitMeshes.push(hubBody);

    const wingsMesh = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.03, 0.60), hubMat);
    wingsMesh.position.set(1.08, -0.032, 0);
    wingsMesh.renderOrder = 4;
    wingsMesh.userData = { kind: 'catheter', part: 'cannula_hub' };
    catheterHitMeshes.push(wingsMesh);

    const topPortCap = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.16, 16), hubMat);
    topPortCap.position.set(1.10, 0.115, 0);
    topPortCap.renderOrder = 4;
    topPortCap.userData = { kind: 'catheter', part: 'cannula_hub' };
    catheterHitMeshes.push(topPortCap);

    const hubGrabCollider = new THREE.Mesh(
      new THREE.BoxGeometry(0.72, 0.40, 0.82),
      hitColliderMat
    );
    hubGrabCollider.position.set(1.02, 0.02, 0);
    hubGrabCollider.userData = { kind: 'catheter', part: 'cannula_hub' };
    catheterHitMeshes.push(hubGrabCollider);

    // 3. Open Rear Luer Port Venous Meniscus Drop & Alignment Ring (visible after stylet removal until capped!)
    const openPortBloodDrop = new THREE.Mesh(
      new THREE.SphereGeometry(0.052, 14, 12),
      new THREE.MeshPhysicalMaterial({
        color: 0x991b1b,
        emissive: 0x7f1d1d,
        emissiveIntensity: 0.45,
        roughness: 0.14,
        clearcoat: 0.72
      })
    );
    openPortBloodDrop.position.set(1.31, 0, 0);
    openPortBloodDrop.scale.set(0.65, 1, 1);
    openPortBloodDrop.visible = false;
    openPortBloodDrop.renderOrder = 5;

    const capTargetRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.115, 0.016, 10, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.88 })
    );
    capTargetRing.rotation.y = Math.PI / 2;
    capTargetRing.position.set(1.32, 0, 0);
    capTargetRing.visible = false;
    capTargetRing.renderOrder = 6;

    // 4. Composite 3D Sterile White Luer-Lock Combi-Stopper Cap (slides & screws onto rear Luer threads!)
    const luerCapGroup = new THREE.Group();
    const luerCapHitMeshes = [];
    const capWhiteMat = new THREE.MeshPhysicalMaterial({
      color: 0xf8fafc,
      roughness: 0.24,
      metalness: 0.04,
      clearcoat: 0.48
    });
    const capCollarMat = new THREE.MeshPhysicalMaterial({
      color: 0xe2e8f0,
      roughness: 0.36,
      metalness: 0.08
    });
    const capBlueAccentMat = new THREE.MeshPhysicalMaterial({
      color: 0x0284c7,
      roughness: 0.28,
      metalness: 0.06,
      clearcoat: 0.52
    });

    const capMaleCone = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.056, 0.14, 16), capWhiteMat);
    capMaleCone.rotation.z = Math.PI / 2;
    capMaleCone.position.set(-0.07, 0, 0);
    capMaleCone.renderOrder = 5;

    const capThreadCollar = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.092, 0.13, 18), capCollarMat);
    capThreadCollar.rotation.z = Math.PI / 2;
    capThreadCollar.position.set(0.04, 0, 0);
    capThreadCollar.renderOrder = 5;

    // Fluted 8-sided finger grip for screwing onto hub
    const capGrip = new THREE.Mesh(new THREE.CylinderGeometry(0.088, 0.088, 0.22, 8), capWhiteMat);
    capGrip.rotation.z = Math.PI / 2;
    capGrip.position.set(0.20, 0, 0);
    capGrip.renderOrder = 5;

    const capEndDisc = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.074, 0.035, 16), capBlueAccentMat);
    capEndDisc.rotation.z = Math.PI / 2;
    capEndDisc.position.set(0.32, 0, 0);
    capEndDisc.renderOrder = 5;

    const capGrabCollider = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.48, 0.56), hitColliderMat);
    capGrabCollider.position.set(0.12, 0, 0);
    capGrabCollider.userData = { kind: 'luer_cap', part: 'luer_cap' };
    luerCapHitMeshes.push(capGrabCollider, capGrip, capThreadCollar);
    capGrip.userData = { kind: 'luer_cap', part: 'luer_cap' };
    capThreadCollar.userData = { kind: 'luer_cap', part: 'luer_cap' };

    luerCapGroup.add(capMaleCone, capThreadCollar, capGrip, capEndDisc, capGrabCollider);
    luerCapGroup.position.set(1.98, 0, 0);
    luerCapGroup.visible = false;

    cannulaGroup.add(
      sheathTube,
      kinkedSheath,
      hubBody,
      wingsMesh,
      topPortCap,
      hubGrabCollider,
      openPortBloodDrop,
      capTargetRing,
      luerCapGroup
    );
    catheterAssembly.add(styletGroup, cannulaGroup);

    return {
      catheterPivot,
      catheterAssembly,
      styletGroup,
      cannulaGroup,
      sheathMat,
      sheathTube,
      kinkedSheath,
      hubMat,
      bloodColumn,
      openPortBloodDrop,
      capTargetRing,
      luerCapGroup,
      luerCapHitMeshes,
      catheterHitMeshes
    };
  }

  /**
   * Builds the 2-layer interactive 3D Surgical Tape + Glossy Transparent Tegaderm IV Dressing
   * whose vertices conform directly to the curved sculpted GLB arm skin surface.
   */
  function buildInteractiveDressingSystem(THREE, maxAniso) {
    const dressingGroup = new THREE.Group();
    const tapeTex = createSurgicalTapeTexture(THREE, maxAniso);
    const tegaTex = createTegadermTexture(THREE, maxAniso);

    const makeTapeMat = () =>
      new THREE.MeshPhysicalMaterial({
        map: tapeTex,
        color: 0xffffff,
        roughness: 0.72,
        metalness: 0.0,
        sheen: 0.25,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.96,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2
      });

    const tapeStrip1Mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 6), makeTapeMat());
    tapeStrip1Mesh.visible = false;
    tapeStrip1Mesh.frustumCulled = false;
    tapeStrip1Mesh.renderOrder = 6;

    const tapeStrip2Mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 16, 6), makeTapeMat());
    tapeStrip2Mesh.visible = false;
    tapeStrip2Mesh.frustumCulled = false;
    tapeStrip2Mesh.renderOrder = 7;

    const tegadermMat = new THREE.MeshPhysicalMaterial({
      map: tegaTex,
      color: 0xffffff,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3
    });
    const tegadermMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 14, 14), tegadermMat);
    tegadermMesh.visible = false;
    tegadermMesh.frustumCulled = false;
    tegadermMesh.renderOrder = 8;

    const tapeGuideMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4
    });
    const tapeGuideMesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 14, 4), tapeGuideMat);
    tapeGuideMesh.visible = false;
    tapeGuideMesh.frustumCulled = false;
    tapeGuideMesh.renderOrder = 9;

    dressingGroup.add(tapeStrip1Mesh, tapeStrip2Mesh, tegadermMesh, tapeGuideMesh);
    return {
      dressingGroup,
      tapeStrip1Mesh,
      tapeStrip2Mesh,
      tegadermMesh,
      tapeGuideMesh,
      tapeGuideMat
    };
  }

  /**
   * Conforms a subdivided PlaneGeometry strip directly onto the sculpted GLB arm skin mesh
   * AND arches cleanly OVER the butterfly wings and hub cylinder of the angiocatheter
   * (fixing the tape-under-wings layering issue).
   */
  function conformStripToArmSkin(
    mesh,
    centerX,
    centerZ,
    yawRad,
    stripSpanAcross,
    stripWidthAlong,
    progress01,
    liftOffset,
    angleOffsetRad,
    fallbackY,
    catheterProfile
  ) {
    if (!mesh || !mesh.geometry) return;
    const prog = Math.max(0.02, Math.min(1, progress01));
    const geom = mesh.geometry;
    const pos = geom.attributes.position;
    const uv = geom.attributes.uv;
    if (!pos || !uv) return;

    const ang = yawRad + (angleOffsetRad || 0);
    // Axis along the vein (proximal/distal) and axis across the wings
    const axX = -Math.cos(ang);
    const axZ = Math.sin(ang);
    const acrossX = axZ;
    const acrossZ = -axX;
    const rawCenterY = sampleGlbSkinSurface(centerX, centerZ, fallbackY).y;
    const centerSurfY = Math.max(fallbackY - 0.08, Math.min(fallbackY + 0.14, rawCenterY));

    const hasProfile = Boolean(catheterProfile && Number.isFinite(catheterProfile.wingTopY));
    const wingTopY = hasProfile ? catheterProfile.wingTopY : centerSurfY + 0.075;
    const hubTopY = hasProfile ? catheterProfile.hubTopY : centerSurfY + 0.145;
    const wingHalfSpan = (hasProfile && catheterProfile.wingHalfSpan) || 0.34;
    const hubHalfSpan = (hasProfile && catheterProfile.hubHalfSpan) || 0.12;
    const extraClearance = (hasProfile && catheterProfile.extraClearance) || 0.016;

    for (let i = 0; i < pos.count; i++) {
      // PlaneGeometry uv.x in [0..1] maps along the unrolling direction (across the wings!)
      // uv.y in [0..1] maps across strip width (along vein axis)
      const u = uv.getX(i);
      const v = uv.getY(i);
      const acrossCoord = (-0.5 + u * prog) * stripSpanAcross;
      const alongCoord = (v - 0.5) * stripWidthAlong;

      const wx = centerX + acrossX * acrossCoord + axX * alongCoord;
      const wz = centerZ + acrossZ * acrossCoord + axZ * alongCoord;
      const surf = sampleGlbSkinSurface(wx, wz, centerSurfY);
      const clampedY = Math.max(centerSurfY - 0.12, Math.min(centerSurfY + 0.08, surf.y));
      const skinY = clampedY + (liftOffset || 0.018);

      // Compute smooth over-wing & over-hub anatomical tenting so tape ALWAYS sits cleanly ABOVE the angiocatheter!
      const absAcross = Math.abs(acrossCoord);
      const absAlong = Math.abs(alongCoord);

      // Longitudinal envelope along catheter hub/wing length (~0.24 units)
      const alongWingFactor = Math.max(0, 1 - Math.max(0, absAlong - 0.16) / 0.24);
      // Butterfly wings span across ±wingHalfSpan, tapering smoothly down to arm skin past the tips
      const wingT = Math.max(0, 1 - Math.max(0, absAcross - wingHalfSpan * 0.84) / 0.20);
      const smoothWingT = wingT * wingT * (3 - 2 * wingT) * alongWingFactor;

      // Central cylindrical catheter hub arch (narrower & taller right over the hub)
      const hubT = Math.max(0, 1 - Math.max(0, absAcross - hubHalfSpan * 0.55) / 0.17);
      const smoothHubT = hubT * hubT * (3 - 2 * hubT) * alongWingFactor;

      const targetWingY = skinY + Math.max(0, wingTopY + extraClearance - skinY) * smoothWingT;
      const targetHubY = skinY + Math.max(0, hubTopY + extraClearance + 0.008 - skinY) * smoothHubT;
      const finalY = Math.max(skinY, targetWingY, targetHubY);

      pos.setXYZ(i, wx, finalY, wz);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    geom.computeBoundingSphere();
  }

  /**
   * Procedural 3D Infrared Vein Finder Rig (Near-IR green-cyan skin projector spotlight + scan reticle).
   */
  function buildInfraredVeinFinderRig(THREE) {
    const group = new THREE.Group();
    group.name = 'InfraredVeinFinderRig';
    group.visible = false;

    const irSpot = new THREE.SpotLight(0x10b981, 4.2, 5.5, Math.PI / 6.2, 0.65, 1.4);
    irSpot.position.set(0, 1.85, 0);
    const irTarget = new THREE.Object3D();
    irTarget.position.set(0, 0, 0);
    irSpot.target = irTarget;
    group.add(irSpot, irTarget);

    // Subtle glowing skin-projected green-emerald IR scan pool + outer crosshair ring
    const scanDiscMat = new THREE.MeshBasicMaterial({
      color: 0x059669,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const scanDisc = new THREE.Mesh(new THREE.CircleGeometry(0.86, 36), scanDiscMat);
    scanDisc.rotation.x = -Math.PI / 2;
    scanDisc.position.y = 0.022;
    scanDisc.renderOrder = 5;

    const scanRingMat = new THREE.MeshBasicMaterial({
      color: 0x34d399,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const scanRing = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.88, 44), scanRingMat);
    scanRing.rotation.x = -Math.PI / 2;
    scanRing.position.y = 0.025;
    scanRing.renderOrder = 6;

    const innerCrossMat = new THREE.MeshBasicMaterial({
      color: 0x6ee7b7,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const innerRing = new THREE.Mesh(new THREE.RingGeometry(0.14, 0.165, 24), innerCrossMat);
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.026;
    innerRing.renderOrder = 6;

    group.add(scanDisc, scanRing, innerRing);
    return { group, irSpot, irTarget, scanDisc, scanRing };
  }

  /**
   * Procedural 3D Palpation Reticle + Expanding Skin-Press Ripple Visuals.
   */
  function buildPalpationVisuals(THREE) {
    const group = new THREE.Group();
    group.name = 'PalpationVisuals';
    group.visible = false;

    const fingerRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const fingerRing = new THREE.Mesh(new THREE.RingGeometry(0.11, 0.16, 28), fingerRingMat);
    fingerRing.rotation.x = -Math.PI / 2;
    fingerRing.position.y = 0.025;
    fingerRing.renderOrder = 6;

    const rippleMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      side: THREE.DoubleSide
    });
    const rippleMesh = new THREE.Mesh(new THREE.RingGeometry(0.08, 0.15, 32), rippleMat);
    rippleMesh.rotation.x = -Math.PI / 2;
    rippleMesh.position.y = 0.028;
    rippleMesh.renderOrder = 7;
    rippleMesh.frustumCulled = false;

    group.add(fingerRing, rippleMesh);
    return { group, fingerRing, fingerRingMat, rippleMesh, rippleMat };
  }

  /**
   * Composite 3D 10mL Normal Saline Flush Syringe (attaches to the rear Luer port of cannulaGroup)
   * plus a translucent subcutaneous Infiltration Swelling Dome for failed flush testing.
   */
  function buildSalineSyringeRig(THREE, hitColliderMat) {
    const syringeGroup = new THREE.Group();
    syringeGroup.name = 'SalineFlushSyringe';
    syringeGroup.visible = false;

    const barrelMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0f9ff,
      roughness: 0.14,
      metalness: 0.02,
      transmission: 0.62,
      transparent: true,
      opacity: 0.56,
      clearcoat: 0.85
    });
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.056, 0.068, 0.16, 16), barrelMat);
    nozzle.rotation.z = Math.PI / 2;
    nozzle.position.set(1.42, 0, 0);

    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.155, 0.155, 1.32, 22), barrelMat);
    barrel.rotation.z = Math.PI / 2;
    barrel.position.set(2.14, 0, 0);

    const flange = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.44), barrelMat);
    flange.position.set(2.80, 0, 0);

    // Clear crystalline Normal Saline fluid column inside barrel
    const salineMat = new THREE.MeshPhysicalMaterial({
      color: 0xbae6fd,
      emissive: 0x0284c7,
      emissiveIntensity: 0.18,
      roughness: 0.08,
      transparent: true,
      opacity: 0.68
    });
    const salineColumn = new THREE.Mesh(new THREE.CylinderGeometry(0.132, 0.132, 1.10, 18), salineMat);
    salineColumn.rotation.z = Math.PI / 2;
    salineColumn.position.set(2.04, 0, 0);

    // Movable black rubber gasket + white plunger rod + thumb pad
    const plungerGroup = new THREE.Group();
    const gasketMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.65 });
    const gasket = new THREE.Mesh(new THREE.CylinderGeometry(0.138, 0.138, 0.11, 18), gasketMat);
    gasket.rotation.z = Math.PI / 2;
    gasket.position.set(2.58, 0, 0);

    const rodMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.35 });
    const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.12, 12), rodMat);
    rod.rotation.z = Math.PI / 2;
    rod.position.set(3.16, 0, 0);

    const thumbPad = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.045, 18), rodMat);
    thumbPad.rotation.z = Math.PI / 2;
    thumbPad.position.set(3.72, 0, 0);

    plungerGroup.add(gasket, rod, thumbPad);

    // Graduated tick rings along barrel
    const tickMat = new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.55 });
    for (let i = 0; i < 5; i++) {
      const tick = new THREE.Mesh(new THREE.TorusGeometry(0.157, 0.005, 6, 18, Math.PI * 0.6), tickMat);
      tick.rotation.y = Math.PI / 2;
      tick.position.set(1.66 + i * 0.22, 0, 0);
      syringeGroup.add(tick);
    }

    const hitMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 2.3, 10), hitColliderMat);
    hitMesh.rotation.z = Math.PI / 2;
    hitMesh.position.set(2.6, 0, 0);
    hitMesh.userData = { kind: 'saline_syringe' };

    syringeGroup.add(nozzle, barrel, flange, salineColumn, plungerGroup, hitMesh);
    syringeGroup.traverse((o) => {
      if (o.isMesh) o.renderOrder = 6;
    });

    // Translucent edematous pale-swollen infiltration dome (visible if saline extravasates)
    const infilMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.22,
      roughness: 0.12,
      clearcoat: 0.9,
      transparent: true,
      opacity: 0.58,
      depthWrite: false
    });
    const infiltrationDome = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 16), infilMat);
    infiltrationDome.scale.set(0.01, 0.01, 0.01);
    infiltrationDome.visible = false;
    infiltrationDome.renderOrder = 4;
    infiltrationDome.frustumCulled = false;

    return { syringeGroup, salineColumn, plungerGroup, infiltrationDome, infilMat };
  }

  /**
   * Procedural 3D IV Infusion Set Tubing + Vertical Drip Chamber with animated falling droplets.
   */
  function buildIvDripSetRig(THREE) {
    const group = new THREE.Group();
    group.name = 'IvInfusionDripSet';
    group.visible = false;

    const tubeMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      roughness: 0.14,
      metalness: 0.02,
      clearcoat: 0.85,
      transparent: true,
      opacity: 0.72
    });
    const placeholderCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.8, 0.1, 0.4),
      new THREE.Vector3(1.6, 0.55, 0.9),
      new THREE.Vector3(2.0, 1.35, 1.05)
    ]);
    const tubingMesh = new THREE.Mesh(new THREE.TubeGeometry(placeholderCurve, 28, 0.036, 10, false), tubeMat);
    tubingMesh.renderOrder = 5;
    tubingMesh.frustumCulled = false;

    // Vertical transparent drip chamber mounted at the upper distal end of the tubing
    const chamberGroup = new THREE.Group();
    const chamberGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0xf0f9ff,
      roughness: 0.10,
      clearcoat: 0.95,
      transparent: true,
      opacity: 0.48
    });
    const chamberWall = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.15, 0.92, 20), chamberGlassMat);
    const chamberCapTop = new THREE.Mesh(
      new THREE.CylinderGeometry(0.18, 0.18, 0.10, 18),
      new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.32 })
    );
    chamberCapTop.position.y = 0.49;

    const chamberCapBot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.09, 0.14, 18),
      new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.35 })
    );
    chamberCapBot.position.y = -0.50;

    // Half-full saline fluid pool inside lower chamber
    const poolMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.25,
      roughness: 0.1,
      transparent: true,
      opacity: 0.62
    });
    const fluidPool = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.135, 0.34, 18), poolMat);
    fluidPool.position.y = -0.26;

    // 3 glistening animated saline droplets falling from top drip nozzle into fluidPool
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      roughness: 0.06,
      clearcoat: 1.0,
      transparent: true,
      opacity: 0.92
    });
    const dripDrops = [];
    for (let i = 0; i < 3; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.036, 12, 10), dropMat);
      d.scale.set(0.85, 1.35, 0.85);
      d.position.set(0, 0.34 - i * 0.18, 0);
      d.userData = { phase: i / 3 };
      d.renderOrder = 6;
      chamberGroup.add(d);
      dripDrops.push(d);
    }

    chamberGroup.add(chamberWall, chamberCapTop, chamberCapBot, fluidPool);
    chamberGroup.traverse((o) => {
      if (o.isMesh) o.renderOrder = 6;
    });

    group.add(tubingMesh, chamberGroup);
    return { group, tubingMesh, chamberGroup, dripDrops, tubeMat };
  }

  async function initThreeScene() {
    const mount = document.getElementById('v53CanvasMount');
    if (!mount || !window.V45ThreeCore) return;

    if (threeCtx && threeCtx.renderer && mount.contains(threeCtx.renderer.domElement)) {
      resizeThreeScene();
      syncSceneToState();
      return;
    }
    if (threeCtx) disposeThreeContext();

    if (initScenePromise) {
      await initScenePromise;
      resizeThreeScene();
      syncSceneToState();
      return;
    }

    let loaded;
    try {
      initScenePromise = window.V45ThreeCore.loadThree();
      loaded = await initScenePromise;
    } catch (err) {
      initScenePromise = null;
      mount.replaceChildren();
      const fallback = document.createElement('div');
      fallback.className = 'v53-renderer-fallback';
      fallback.setAttribute('role', 'alert');
      fallback.textContent = 'بارگذاری موتور سه‌بعدی ناموفق بود. اتصال را بررسی و دوباره تلاش کنید.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'v53-btn is-accent';
      retry.textContent = 'تلاش دوباره';
      retry.addEventListener('click', () => initThreeScene());
      fallback.appendChild(retry);
      mount.appendChild(fallback);
      return;
    } finally {
      initScenePromise = null;
    }

    if (threeCtx && threeCtx.renderer && mount.contains(threeCtx.renderer.domElement)) {
      resizeThreeScene();
      syncSceneToState();
      return;
    }

    const { THREE, OrbitControls, RoomEnvironment, GLTFLoader } = loaded;
    mount.innerHTML = '';

    const width = Math.max(300, mount.clientWidth || 720);
    const height = Math.max(280, mount.clientHeight || 420);
    const qCfg =
      window.V45ThreeCore && typeof window.V45ThreeCore.getQualityConfig === 'function'
        ? window.V45ThreeCore.getQualityConfig()
        : { isSoftwareGl: false, dpr: Math.min(window.devicePixelRatio || 1, 2), antialias: true, shadows: true };

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: Boolean(qCfg.antialias && !qCfg.isSoftwareGl),
        powerPreference: 'high-performance',
        alpha: false
      });
    } catch (e) {
      mount.innerHTML =
        '<div class="v53-renderer-fallback" role="status">نمای سه‌بعدی در این مرورگر/دستگاه در دسترس نیست. WebGL را فعال کنید یا از دستگاه دیگری استفاده کنید.</div>';
      return;
    }

    const isSoftGl = Boolean(
      typeof window.V45ThreeCore.isSoftwareGl === 'function'
        ? window.V45ThreeCore.isSoftwareGl(renderer)
        : (window.V45ThreeCore && window.V45ThreeCore.isSoftwareGl) || qCfg.isSoftwareGl
    );
    const dpr = isSoftGl ? 1 : Math.min(qCfg.dpr || window.devicePixelRatio || 1, 1.5);
    const applyRenderQuality = (cfg) => {
      if (!threeCtx || !threeCtx.renderer) return;
      const quality =
        cfg ||
        (window.V45ThreeCore && window.V45ThreeCore.getQualityConfig
          ? window.V45ThreeCore.getQualityConfig()
          : { dpr: 1 });
      const activeEntry = threeCtx.activeSurfaceEntry;
      const skinVertexCount =
        activeEntry && activeEntry.skinMesh && activeEntry.skinMesh.geometry.attributes.position
          ? activeEntry.skinMesh.geometry.attributes.position.count
          : 0;
      const adaptivePosterior =
        quality.mode === 'auto' &&
        activeEntry &&
        activeEntry.surfaceId === 'dorsal' &&
        skinVertexCount >= 100000;
      const nextDpr = threeCtx.isSoftGl
        ? 1
        : adaptivePosterior
          ? Math.min(quality.dpr || 1, 1)
          : Math.min(quality.dpr || window.devicePixelRatio || 1, 1.5);
      threeCtx.renderer.setPixelRatio(nextDpr);
      threeCtx.renderer.shadowMap.enabled = Boolean(
        quality.shadows && !threeCtx.isSoftGl && !adaptivePosterior
      );
      const shadowSize = quality.mode === 'auto' ? 512 : 1024;
      [threeCtx.examSpot, threeCtx.keyLight].forEach((light) => {
        if (!light || !light.shadow) return;
        const mapSize = light.shadow.mapSize;
        if (mapSize.x !== shadowSize || mapSize.y !== shadowSize) {
          if (light.shadow.map) {
            light.shadow.map.dispose();
            light.shadow.map = null;
          }
          mapSize.set(shadowSize, shadowSize);
        }
      });
      threeCtx.renderer.shadowMap.needsUpdate = true;
      resizeThreeScene();
    };

    renderer.setPixelRatio(dpr);
    renderer.setSize(width, height);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.96;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.shadowMap.enabled = Boolean(qCfg.shadows && !isSoftGl);
    renderer.shadowMap.autoUpdate = false;
    if (renderer.shadowMap.enabled) {
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x08101c);
    scene.fog = new THREE.FogExp2(0x08101c, 0.022);

    if (RoomEnvironment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        scene.environment = envTex;
        pmrem.dispose();
      } catch (e) {}
    }

    const camera = new THREE.PerspectiveCamera(35, width / height, 0.1, 80);
    camera.position.set(1.6, 3.3, 4.7);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.48;
    controls.minDistance = 1.25;
    controls.maxDistance = 12.5;
    controls.target.set(0.7, 0.25, 0.0);

    // Left-click / 1-finger drag controls the Angiocatheter; Right-click / wheel / 2-finger controls Camera!
    if (THREE.MOUSE && controls.mouseButtons) {
      controls.mouseButtons = {
        LEFT: -1,
        MIDDLE: THREE.MOUSE.DOLLY,
        RIGHT: THREE.MOUSE.ROTATE
      };
    }
    if (THREE.TOUCH && controls.touches) {
      controls.touches = {
        ONE: -1,
        TWO: THREE.TOUCH.DOLLY_ROTATE
      };
    }

    // Clinical Procedure Room 5-Point Lighting: Overhead Exam Spot + Key + Cool Rim + Hemisphere + Warm Bounce
    const hemiLight = new THREE.HemisphereLight(0xf1f5f9, 0x162235, 0.42);
    scene.add(hemiLight);

    const examSpotTarget = new THREE.Object3D();
    examSpotTarget.position.set(0.8, 0.05, 0.0);
    scene.add(examSpotTarget);

    const examSpot = new THREE.SpotLight(0xfff7ed, 2.45, 22, Math.PI / 4.0, 0.72, 1.15);
    examSpot.position.set(1.4, 6.8, 1.9);
    examSpot.target = examSpotTarget;
    if (!isSoftGl) {
      examSpot.castShadow = false;
      const shadowSize = qCfg.mode === 'auto' ? 512 : 1024;
      examSpot.shadow.mapSize.set(shadowSize, shadowSize);
      examSpot.shadow.camera.near = 1.5;
      examSpot.shadow.camera.far = 16;
      examSpot.shadow.bias = -0.0004;
      examSpot.shadow.normalBias = 0.022;
      examSpot.shadow.radius = 3.2;
    }
    scene.add(examSpot);

    const keyLight = new THREE.DirectionalLight(0xfff1e0, 0.92);
    keyLight.position.set(3.8, 6.4, 4.4);
    if (!isSoftGl) {
      keyLight.castShadow = true;
      const shadowSize = qCfg.mode === 'auto' ? 512 : 1024;
      keyLight.shadow.mapSize.set(shadowSize, shadowSize);
      keyLight.shadow.camera.near = 1;
      keyLight.shadow.camera.far = 20;
      const d = 6.5;
      keyLight.shadow.camera.left = -d;
      keyLight.shadow.camera.right = d;
      keyLight.shadow.camera.top = d;
      keyLight.shadow.camera.bottom = -d;
      keyLight.shadow.bias = -0.0005;
      keyLight.shadow.normalBias = 0.02;
    }
    scene.add(keyLight);

    // Crisp cool rim light from behind-left to carve anatomical silhouette cleanly off the dark theater background
    const rimLight = new THREE.DirectionalLight(0xbae6fd, 0.88);
    rimLight.position.set(-3.8, 4.4, -4.6);
    scene.add(rimLight);

    // Subtle warm flesh underside bounce for natural subsurface skin warmth
    const warmBounce = new THREE.PointLight(0xffd6ba, 0.34, 13);
    warmBounce.position.set(2.4, 1.2, 2.6);
    scene.add(warmBounce);

    const rootGroup = new THREE.Group();
    scene.add(rootGroup);

    const maxAniso = renderer.capabilities && renderer.capabilities.getMaxAnisotropy
      ? renderer.capabilities.getMaxAnisotropy()
      : 4;

    // Clinical Armrest Pad & Woven Sterile Surgical Linen Drape
    const trayMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      roughness: 0.72,
      metalness: 0.22
    });
    const trayMesh = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.24, 4.0), trayMat);
    trayMesh.position.set(0.25, -0.78, 0);
    trayMesh.receiveShadow = !isSoftGl;
    rootGroup.add(trayMesh);

    const drapeTex = createSurgicalDrapeTexture(THREE, maxAniso);
    const drapeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: drapeTex,
      roughness: 0.88,
      metalness: 0.03
    });
    const drapeMesh = new THREE.Mesh(new THREE.BoxGeometry(10.6, 0.10, 3.3), drapeMat);
    drapeMesh.position.set(0.25, -0.61, 0);
    drapeMesh.receiveShadow = !isSoftGl;
    rootGroup.add(drapeMesh);

    // Soft radial contact shadow plane directly beneath the sculpted arm for grounded weight
    const contactShadowTex = createContactShadowTexture(THREE);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      opacity: 0.82,
      depthWrite: false
    });
    const contactShadowPlane = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 2.45), contactShadowMat);
    contactShadowPlane.rotation.x = -Math.PI / 2;
    contactShadowPlane.position.set(0.15, -0.553, 0.0);
    contactShadowPlane.renderOrder = 0;
    rootGroup.add(contactShadowPlane);

    const limbGroup = new THREE.Group();
    rootGroup.add(limbGroup);

    const hitColliderMat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false
    });

    // Antiseptic Swab Prep Wet Specular Sheen Patch (Chlorhexidine / Alcohol 70%)
    const alcoholPatchTex = createAlcoholWetPatchTexture(THREE);
    const prepDiscMat = new THREE.MeshPhysicalMaterial({
      color: 0xe0f2fe,
      map: alcoholPatchTex,
      roughness: 0.05,
      metalness: 0.06,
      clearcoat: 0.96,
      clearcoatRoughness: 0.06,
      transparent: true,
      opacity: 0.52,
      depthWrite: false
    });
    const prepDisc = new THREE.Mesh(new THREE.CircleGeometry(0.46, 32), prepDiscMat);
    prepDisc.rotation.x = -Math.PI / 2;
    prepDisc.renderOrder = 4;
    limbGroup.add(prepDisc);

    // Non-dominant Gloved Clinician Thumb for Distal Skin Traction
    const tractionGroup = new THREE.Group();
    const gloveMat = new THREE.MeshPhysicalMaterial({
      color: 0x0ea5e9,
      roughness: 0.36,
      metalness: 0.04,
      sheen: 0.38,
      sheenColor: new THREE.Color(0xbae6fd)
    });
    const thumbPhalanx = new THREE.Mesh(
      THREE.CapsuleGeometry
        ? new THREE.CapsuleGeometry(0.125, 0.38, 8, 14)
        : new THREE.CylinderGeometry(0.115, 0.135, 0.48, 14),
      gloveMat
    );
    thumbPhalanx.rotation.z = Math.PI / 2.25;
    thumbPhalanx.position.set(0.18, 0.09, 0);
    thumbPhalanx.renderOrder = 4;

    const tensionArrow = new THREE.Mesh(
      new THREE.RingGeometry(0.16, 0.21, 3),
      new THREE.MeshBasicMaterial({ color: 0x10b981, side: THREE.DoubleSide })
    );
    tensionArrow.rotation.x = -Math.PI / 2;
    tensionArrow.position.set(-0.20, 0.02, 0);
    tensionArrow.renderOrder = 4;
    tractionGroup.add(thumbPhalanx, tensionArrow);
    limbGroup.add(tractionGroup);

    // Expanding 3D Subcutaneous Hematoma / Bruising Swelling Dome
    const hematomaMat = new THREE.MeshPhysicalMaterial({
      color: 0x4c1d95,
      emissive: 0x7f1d1d,
      emissiveIntensity: 0.48,
      roughness: 0.32,
      metalness: 0.04,
      clearcoat: 0.2,
      transparent: true,
      opacity: 0.80,
      depthWrite: false
    });
    const hematomaDome = new THREE.Mesh(new THREE.SphereGeometry(0.28, 22, 16), hematomaMat);
    hematomaDome.scale.set(0.01, 0.01, 0.01);
    hematomaDome.visible = false;
    hematomaDome.renderOrder = 2;
    limbGroup.add(hematomaDome);

    // Puncture Target Reticle Ring flush on skin
    const reticleMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      side: THREE.DoubleSide
    });
    const reticleRing = new THREE.Mesh(new THREE.RingGeometry(0.085, 0.15, 28), reticleMat);
    reticleRing.rotation.x = -Math.PI / 2;
    reticleRing.renderOrder = 4;
    reticleRing.userData = { kind: 'reticle' };
    limbGroup.add(reticleRing);

    // High-Fidelity 3D IV Angiocatheter Assembly + Luer-Lock Cap
    const cath = buildPhotorealisticCatheterAssembly(THREE, hitColliderMat);
    limbGroup.add(cath.catheterPivot);

    // Interactive Skin-Conforming 3D Surgical Tape & Transparent Tegaderm Dressing System
    const dressing = buildInteractiveDressingSystem(THREE, maxAniso);
    limbGroup.add(dressing.dressingGroup);

    // 4 New Clinical Interactive 3D Rigs: Vein Finder, Palpation, Saline Flush Syringe + Infiltration, IV Drip Set
    const veinFinder = buildInfraredVeinFinderRig(THREE);
    limbGroup.add(veinFinder.group);

    const palpation = buildPalpationVisuals(THREE);
    limbGroup.add(palpation.group);

    const salineRig = buildSalineSyringeRig(THREE, hitColliderMat);
    cath.cannulaGroup.add(salineRig.syringeGroup);
    limbGroup.add(salineRig.infiltrationDome);

    const ivDrip = buildIvDripSetRig(THREE);
    limbGroup.add(ivDrip.group);

    // Pre-generate all 4 phenotype skin pore/wrinkle bump textures
    const skinBumpMapByStyle = {
      young: createSkinPoreBumpTexture(THREE, 'young'),
      elderly: createSkinPoreBumpTexture(THREE, 'elderly'),
      edematous: createSkinPoreBumpTexture(THREE, 'edematous'),
      dehydrated: createSkinPoreBumpTexture(THREE, 'dehydrated')
    };
    const skinPoreBumpTex = skinBumpMapByStyle.young;

    threeCtx = {
      THREE,
      GLTFLoader,
      renderer,
      scene,
      camera,
      controls,
      isSoftGl,
      applyRenderQuality,
      examSpot,
      keyLight,
      examSpotTarget,
      rootGroup,
      limbGroup,
      skinPoreBumpTex,
      skinBumpMapByStyle,
      hitColliderMat,
      surfaceCache: {},
      activeSurfaceEntry: null,
      activeSkinMesh: null,
      skinMat: null,
      veinMeshes: {},
      veinMeshIds: [],
      veinHitMeshes: [reticleRing],
      veinWorldSamples: [],
      armBounds: null,
      catheterHitMeshes: cath.catheterHitMeshes,
      luerCapHitMeshes: cath.luerCapHitMeshes,
      tourniquetGroup: null,
      tourniquetHitMeshes: [],
      cautionGroup: null,
      prepDisc,
      prepDiscMat,
      tractionGroup,
      hematomaDome,
      catheterPivot: cath.catheterPivot,
      catheterAssembly: cath.catheterAssembly,
      styletGroup: cath.styletGroup,
      cannulaGroup: cath.cannulaGroup,
      sheathMat: cath.sheathMat,
      gaugeColorTmp: new THREE.Color(),
      sheathTube: cath.sheathTube,
      kinkedSheath: cath.kinkedSheath,
      hubMat: cath.hubMat,
      bloodColumn: cath.bloodColumn,
      openPortBloodDrop: cath.openPortBloodDrop,
      capTargetRing: cath.capTargetRing,
      luerCapGroup: cath.luerCapGroup,
      dressingGroup: dressing.dressingGroup,
      tapeStrip1Mesh: dressing.tapeStrip1Mesh,
      tapeStrip2Mesh: dressing.tapeStrip2Mesh,
      tegadermMesh: dressing.tegadermMesh,
      tapeGuideMesh: dressing.tapeGuideMesh,
      tapeGuideMat: dressing.tapeGuideMat,
      veinFinderGroup: veinFinder.group,
      veinFinderSpot: veinFinder.irSpot,
      palpationGroup: palpation.group,
      palpationFingerRing: palpation.fingerRing,
      palpationRippleMesh: palpation.rippleMesh,
      palpationRippleMat: palpation.rippleMat,
      palpationRippleStart: 0,
      salineSyringeGroup: salineRig.syringeGroup,
      salineColumn: salineRig.salineColumn,
      salinePlungerGroup: salineRig.plungerGroup,
      infiltrationDome: salineRig.infiltrationDome,
      ivDripGroup: ivDrip.group,
      ivDripTubingMesh: ivDrip.tubingMesh,
      ivDripChamberGroup: ivDrip.chamberGroup,
      ivDripDrops: ivDrip.dripDrops,
      ivDripTubeMat: ivDrip.tubeMat,
      _lastDripKey: '',
      _lastDressingKey: '',
      _vTipTmp: new THREE.Vector3(),
      _vTailTmp: new THREE.Vector3(),
      _planeTmp: new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.35),
      _hitPtTmp: new THREE.Vector3(),
      reticleRing,
      reticleMat,
      desiredCamPos: new THREE.Vector3(1.8, 3.1, 4.4),
      desiredCamTarget: new THREE.Vector3(1.1, 0.25, 0.0),
      isTransitioningCam: false,
      raycaster: new THREE.Raycaster(),
      pointerNdc: new THREE.Vector2(),
      activePointers: new Set(),
      isDraggingManual: false,
      dragMode: 'aim',
      dragAxis2D: { fx: -1, fy: 0, px: 0, py: -1 },
      dragStartClientX: 0,
      dragStartClientY: 0,
      dragStartDepth: 0,
      dragStartLateral: 0,
      dragStartAxialT: 0,
      dragStartCannulaPct: 0,
      dragStartStyletPct: 0,
      dragStartCapPct: 0,
      dragStartTape1Pct: 0,
      dragStartTape2Pct: 0,
      lastHoverTs: 0
    };

    bindCanvasPointerInteractions(renderer.domElement);

    if (typeof ResizeObserver === 'function') {
      if (canvasResizeObserver) {
        try {
          canvasResizeObserver.disconnect();
        } catch (e) {}
      }
      canvasResizeObserver = new ResizeObserver(() => {
        if (isSceneActive) resizeThreeScene();
      });
      canvasResizeObserver.observe(mount);
    }

    window.V45ThreeCore.registerScene('iv-game', {
      pause: pauseSceneLoop,
      resume: resumeSceneLoop,
      onQualityChange: applyRenderQuality
    });
    if (!qualityChangeUnsubscribe && typeof window.V45ThreeCore.onQualityChange === 'function') {
      qualityChangeUnsubscribe = window.V45ThreeCore.onQualityChange(applyRenderQuality);
    }

    // Load initial active surface GLB immediately
    await switchSurface(state.surface, { silent: true, instantCamera: true, keepAttempt: true, keepGauge: true });
    resumeSceneLoop();
  }

  // ==========================================================================
  // 4b. Continuous 0-to-100 Free-Hand 1:1 Mouse & Touch Venipuncture Control
  // ==========================================================================
  function bindCanvasPointerInteractions(canvas) {
    const updatePointerNdc = (ev) => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return false;
      threeCtx.pointerNdc.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      threeCtx.pointerNdc.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      threeCtx.raycaster.setFromCamera(threeCtx.pointerNdc, threeCtx.camera);
      return true;
    };

    // Computes exact 2D screen unit vector pointing FORWARD (hub -> needle tip) & ACROSS wings!
    const computeCatheterScreenAxis2D = () => {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height || !threeCtx.catheterPivot) {
        return { fx: -1, fy: 0, px: 0, py: -1 };
      }
      threeCtx.catheterPivot.updateWorldMatrix(true, false);
      threeCtx._vTipTmp.set(0, 0, 0).applyMatrix4(threeCtx.catheterPivot.matrixWorld);
      threeCtx._vTailTmp.set(1.4, 0, 0).applyMatrix4(threeCtx.catheterPivot.matrixWorld);
      threeCtx._vTipTmp.project(threeCtx.camera);
      threeCtx._vTailTmp.project(threeCtx.camera);
      const dx = ((threeCtx._vTipTmp.x - threeCtx._vTailTmp.x) * 0.5) * rect.width;
      const dy = (-(threeCtx._vTipTmp.y - threeCtx._vTailTmp.y) * 0.5) * rect.height;
      const len = Math.hypot(dx, dy) || 1;
      const fx = dx / len;
      const fy = dy / len;
      return { fx, fy, px: -fy, py: fx };
    };

    // Shared 1:1 skin raycaster used by Free-Hand Catheter, Infrared Vein Finder, and Palpation
    const sampleSkinAtPointer = (ev) => {
      if (!threeCtx || !threeCtx.activeSkinMesh || !updatePointerNdc(ev)) return null;
      const skinMesh = threeCtx.activeSkinMesh;
      skinMesh.updateWorldMatrix(true, false);
      const skinHits = threeCtx.raycaster.intersectObject(skinMesh, false);
      if (skinHits && skinHits.length) {
        return {
          x: skinHits[0].point.x,
          y: skinHits[0].point.y,
          z: skinHits[0].point.z,
          hitSkin: true
        };
      }
      if (threeCtx.armBounds) {
        const b = threeCtx.armBounds;
        threeCtx._planeTmp.constant = -(b.avgY + 0.14);
        if (!threeCtx.raycaster.ray.intersectPlane(threeCtx._planeTmp, threeCtx._hitPtTmp)) {
          return null;
        }
        const wx = Math.max(b.minX + 0.35, Math.min(b.maxX - 0.55, threeCtx._hitPtTmp.x));
        const wz = Math.max(b.minZ + 0.08, Math.min(b.maxZ - 0.08, threeCtx._hitPtTmp.z));
        const s = sampleGlbSkinSurface(wx, wz, b.avgY + 0.18);
        return { x: wx, y: s.y, z: wz, hitSkin: false };
      }
      return null;
    };

    // True 1:1 raycast onto the sculpted GLB skin surface (left=left, right=right, up=up, down=down!)
    const aimFreeHandAtPointer = (ev) => {
      const pt = sampleSkinAtPointer(ev);
      if (!pt) return false;
      const nearest = findNearestVeinAtWorldXZ(pt.x, pt.z);
      if (nearest) {
        state.veinId = nearest.veinId;
        state.axialOffsetT = Number((nearest.t - 0.5).toFixed(3));
        state.lateralAimErrorMm = nearest.signedLatMm;
      }
      state.freeAimWorld = { x: pt.x, y: pt.y, z: pt.z };
      state.needleDepthMm = 0;
      state.touchPhase = 'aim';
      return true;
    };

    const getSceneHits = (ev) => {
      if (!threeCtx || !updatePointerNdc(ev)) {
        return { tourniquetHit: null, capHit: null, catheterHit: null, veinHit: null };
      }
      const tHits =
        threeCtx.tourniquetGroup && threeCtx.tourniquetGroup.visible && threeCtx.tourniquetHitMeshes
          ? threeCtx.raycaster.intersectObjects(threeCtx.tourniquetHitMeshes, false)
          : [];
      const capHits =
        threeCtx.luerCapGroup && threeCtx.luerCapGroup.visible && threeCtx.luerCapHitMeshes
          ? threeCtx.raycaster.intersectObjects(threeCtx.luerCapHitMeshes, false)
          : [];
      const cHits = threeCtx.raycaster.intersectObjects(threeCtx.catheterHitMeshes, false);
      const vHits = threeCtx.raycaster.intersectObjects(threeCtx.veinHitMeshes, false);
      return {
        tourniquetHit: tHits.length ? tHits[0] : null,
        capHit: capHits.length ? capHits[0] : null,
        catheterHit: cHits.length ? cHits[0] : null,
        veinHit: vHits.length ? vHits[0] : null
      };
    };

    const updateDragReadouts = () => {
      const readouts = [
        ['v53LateralSlider', state.lateralAimErrorMm, 'v53LateralVal', ' mm'],
        ['v53DepthSlider', state.needleDepthMm, 'v53DepthVal', ' mm'],
        ['v53FlatAngleSlider', state.flattenedAngleDeg, 'v53FlatAngleVal', '°'],
        ['v53CatheterSlideSlider', state.catheterAdvancementPct, 'v53CatheterSlideVal', '%'],
        ['v53StyletRetractSlider', state.styletRetractedPct, 'v53StyletRetractVal', '%']
      ];
      readouts.forEach(([sliderId, value, labelId, suffix]) => {
        const slider = document.getElementById(sliderId);
        const stringValue = String(value);
        if (slider && slider.value !== stringValue) slider.value = stringValue;
        const label = document.getElementById(labelId);
        const stringLabel = `${value}${suffix}`;
        if (label && label.textContent !== stringLabel) label.textContent = stringLabel;
      });
    };

    let pendingPointerEvent = null;
    let pointerMoveFrame = 0;
    let flushPendingPointerMove = () => {};

    canvas.addEventListener(
      'pointerdown',
      (ev) => {
        if (!threeCtx) return;
        threeCtx.activePointers.add(ev.pointerId);

        // Right-click, middle-click, or 2-finger pinch controls OrbitControls camera cleanly
        if (threeCtx.activePointers.size > 1 || (ev.button !== undefined && ev.button !== 0)) {
          threeCtx.isDraggingManual = false;
          threeCtx.controls.enabled = true;
          return;
        }

        animTween = null;
        state.lastResult = null;

        const { tourniquetHit, capHit, catheterHit } = getSceneHits(ev);

        // Direct 3D Tourniquet Click: pop open or re-tighten tourniquet right on the patient's arm!
        if (tourniquetHit) {
          const wasTight = Boolean(state.tourniquetApplied && !state.tourniquetStrapReleasedVisually);
          if (wasTight) {
            state.tourniquetStrapReleasedVisually = true;
            state.tourniquetReleasedBeforeFlush = true;
            playTactileAudio('step');
            toast('گارو از روی دست بیمار باز شد ✓');
            updateDomControlsFromState();
            syncSceneToState();
            if (state.dressingSecured && state.hubCapped && state.styletRemoved) {
              setTimeout(() => runCannulationEvaluation({ isGuidedStep4: true }), 260);
            }
          } else {
            state.tourniquetApplied = true;
            state.tourniquetStrapReleasedVisually = false;
            playTactileAudio('click');
            toast('گارو روی بازو بسته شد؛ وریدها برجسته شدند');
            updateDomControlsFromState();
            syncSceneToState();
          }
          savePersistedData();
          return;
        }

        // Diagnostic Tools: Palpation Mode & Infrared Vein Finder Mode
        if (state.activeTool === 'palpate') {
          const pt = sampleSkinAtPointer(ev);
          if (pt) {
            state.veinFinderWorld = { x: pt.x, y: pt.y, z: pt.z };
            performPalpationAtWorld(pt.x, pt.y, pt.z);
          }
          return;
        }

        if (state.activeTool === 'vein_finder') {
          const pt = sampleSkinAtPointer(ev);
          if (pt) {
            state.veinFinderWorld = { x: pt.x, y: pt.y, z: pt.z };
            const nearest = findNearestVeinAtWorldXZ(pt.x, pt.z);
            if (nearest && nearest.distWorld <= 0.38) {
              state.veinId = nearest.veinId;
              state.axialOffsetT = Number((nearest.t - 0.5).toFixed(3));
              state.lateralAimErrorMm = 0;
              state.freeAimWorld = { x: nearest.x, y: pt.y, z: nearest.z };
              const vMeta = Core.getIvVeinMeta(nearest.veinId);
              playTactileAudio('click');
              toast(`رگ‌یاب IR روی «${vMeta.shortNameFa}» قفل شد ✓ برای ورود روی «آنژیوکت آزاد» کلیک کنید`);
              updateDomControlsFromState();
              syncSceneToState();
            } else {
              syncSceneToState();
            }
          }
          return;
        }

        const hitPart =
          catheterHit && catheterHit.object && catheterHit.object.userData
            ? catheterHit.object.userData.part
            : null;
        const liveNow = Core.computeLiveFlashbackState(state);
        const curStage = getContinuousStage(liveNow);
        const isTouch = ev.pointerType === 'touch';

        // Automatically choose the natural continuous physical action based on current stage & grabbed 3D part!
        let mode = curStage;
        if (curStage === 'aim') {
          if (isTouch && !catheterHit) {
            // On touchscreens, dragging on skin aims 1:1 across the arm!
            aimFreeHandAtPointer(ev);
            mode = 'aim_touch';
          } else {
            // On mouse (or grabbing catheter on touch), pressing starts seamless push-to-puncture!
            if (!catheterHit) {
              aimFreeHandAtPointer(ev);
            }
            mode = 'puncture';
          }
        } else if (curStage === 'puncture') {
          mode = 'puncture';
        } else if (curStage === 'cannula') {
          mode = hitPart === 'stylet_chamber' ? 'retract' : 'cannula';
        } else if (curStage === 'retract') {
          mode = hitPart === 'cannula_hub' && state.catheterAdvancementPct < 98 ? 'cannula' : 'retract';
        } else if (curStage === 'cap') {
          mode = 'cap';
        } else if (curStage === 'tape1') {
          mode = 'tape1';
        } else if (curStage === 'tape2') {
          mode = 'tape2';
        } else if (curStage === 'release_tourniquet') {
          toast('روی گاروی آبی روی دست کلیک کنید تا باز شود و رگ‌گیری تکمیل گردد');
          return;
        } else {
          return;
        }

        threeCtx.isDraggingManual = true;
        threeCtx._lastDragTouchPhase = state.touchPhase;
        threeCtx.dragMode = mode;
        threeCtx.grabbedCatheterDirectly = Boolean(catheterHit || capHit);
        threeCtx.dragAxis2D = computeCatheterScreenAxis2D();
        threeCtx.dragStartClientX = ev.clientX;
        threeCtx.dragStartClientY = ev.clientY;
        threeCtx.dragStartDepth = state.needleDepthMm;
        threeCtx.dragStartLateral = state.lateralAimErrorMm;
        threeCtx.dragStartAxialT = state.axialOffsetT || 0;
        threeCtx.dragStartCannulaPct = state.catheterAdvancementPct;
        threeCtx.dragStartStyletPct = state.styletRetractedPct;
        threeCtx.dragStartCapPct = state.hubCapProgress;
        threeCtx.dragStartTape1Pct = state.tapeStrip1Progress;
        threeCtx.dragStartTape2Pct = state.tapeStrip2Progress;

        try {
          if (typeof canvas.setPointerCapture === 'function') {
            canvas.setPointerCapture(ev.pointerId);
          }
        } catch (e) {}

        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
      },
      { capture: true }
    );

    const processPointerMove = (ev) => {
      if (!threeCtx) return;

      // 0. Diagnostic Tools Live 1:1 Skin Tracking (Infrared Vein Finder & Palpation)
      if (state.activeTool === 'vein_finder' || state.activeTool === 'palpate') {
        const nowTs = performance.now();
        if (nowTs - threeCtx.lastHoverTs < 18) return;
        threeCtx.lastHoverTs = nowTs;
        const pt = sampleSkinAtPointer(ev);
        if (pt) {
          state.veinFinderWorld = { x: pt.x, y: pt.y, z: pt.z };
          canvas.style.cursor = state.activeTool === 'vein_finder' ? 'crosshair' : 'pointer';
          syncSceneToState({ refreshShadows: false });
        }
        return;
      }

      // 1. FREE-HAND 1:1 HOVER AIMING (Mouse glides freely across entire 3D arm with zero clicking!)
      if (!threeCtx.isDraggingManual || threeCtx.activePointers.size > 1) {
        const nowTs = performance.now();
        if (nowTs - threeCtx.lastHoverTs < 18) return;
        threeCtx.lastHoverTs = nowTs;

        const stage = getContinuousStage();
        if (stage === 'aim' && ev.pointerType !== 'touch') {
          const previousVeinId = state.veinId;
          const moved = aimFreeHandAtPointer(ev);
          if (moved) {
            canvas.style.cursor = Math.abs(state.lateralAimErrorMm) <= 1.2 ? 'crosshair' : 'move';
            if (state.veinId !== previousVeinId) {
              document.querySelectorAll('[data-v53-vein]').forEach((button) => {
                button.classList.toggle('active', button.getAttribute('data-v53-vein') === state.veinId);
              });
            }
            const lateralSlider = document.getElementById('v53LateralSlider');
            if (lateralSlider && document.activeElement !== lateralSlider) {
              lateralSlider.value = String(Number(state.lateralAimErrorMm.toFixed(1)));
            }
            const lateralValue = document.getElementById('v53LateralVal');
            if (lateralValue) {
              lateralValue.textContent = `${Number(state.lateralAimErrorMm.toFixed(1))} mm`;
            }
            syncSceneToState();
          }
          return;
        }

        const { tourniquetHit, capHit, catheterHit } = getSceneHits(ev);
        if (tourniquetHit) {
          canvas.style.cursor = 'pointer';
        } else if (capHit || stage === 'cap') {
          canvas.style.cursor = 'grab';
        } else if (stage === 'tape1' || stage === 'tape2') {
          canvas.style.cursor = 'ew-resize';
        } else if (catheterHit) {
          canvas.style.cursor = 'grab';
        } else {
          canvas.style.cursor = 'default';
        }
        return;
      }

      // 2. CONTINUOUS SCREEN-PROJECTED PHYSICAL DRAG CONTROLS
      const dxScreen = ev.clientX - threeCtx.dragStartClientX;
      const dyScreen = ev.clientY - threeCtx.dragStartClientY;
      const ax = threeCtx.dragAxis2D || { fx: -1, fy: 0, px: 0, py: -1 };
      // Positive forwardPx = pushing visually along needle direction (toward elbow/vein!)
      const forwardPx = dxScreen * ax.fx + dyScreen * ax.fy;
      // Perpendicular acrossPx = dragging across butterfly wings (for surgical tape!)
      const acrossPx = dxScreen * ax.px + dyScreen * ax.py;

      if (threeCtx.dragMode === 'aim_touch') {
        if (aimFreeHandAtPointer(ev)) {
          if (threeCtx._lastDragTouchPhase !== state.touchPhase) {
            threeCtx._lastDragTouchPhase = state.touchPhase;
            updateDomControlsFromState();
          } else {
            updateDragReadouts();
          }
          syncSceneToState({ refreshShadows: false });
        }
        return;
      }

      if (threeCtx.dragMode === 'puncture') {
        // Push along needle visual direction -> penetrates skin smoothly; pull back -> withdraws to 0mm!
        const nextDepth = Math.max(0, Math.min(11, threeCtx.dragStartDepth + forwardPx * 0.048));
        state.needleDepthMm = Number((Math.round(nextDepth * 2) / 2).toFixed(1));
        state.touchPhase = state.needleDepthMm > 0.15 ? 'puncture' : 'aim';

        // Seamless automatic flow: once deep inside vein with positive flashback and user keeps pushing gently,
        // let them release or keep sliding cannula seamlessly once flashback flashes!
        const liveCheck = Core.computeLiveFlashbackState(state);
        if (liveCheck.inLumenNow && state.needleDepthMm >= 1.5) {
          state.touchPhase = 'cannula';
        }
      } else if (threeCtx.dragMode === 'cannula') {
        // If user pulls backward before advancing cannula, allow retracting needle smoothly
        if (threeCtx.dragStartCannulaPct < 15 && forwardPx < -22) {
          threeCtx.dragMode = 'puncture';
          threeCtx.dragStartClientX = ev.clientX;
          threeCtx.dragStartClientY = ev.clientY;
          threeCtx.dragStartDepth = state.needleDepthMm;
          return;
        }
        const nextPct = Math.max(
          0,
          Math.min(100, Math.round((threeCtx.dragStartCannulaPct + forwardPx * 0.72) / 2) * 2)
        );
        state.catheterAdvancementPct = nextPct;
        state.manualCannulaOverride = true;
        if (nextPct > 12) {
          state.flattenedAngleDeg = 12;
        }
        if (nextPct >= 96) {
          state.catheterAdvancementPct = 100;
          state.touchPhase = 'retract';
        }
      } else if (threeCtx.dragMode === 'retract') {
        // Pull BACKWARD (opposite needle tip direction -> negative forwardPx!) to extract steel stylet out!
        const pullBackPx = -forwardPx;
        const nextStylet = Math.max(
          0,
          Math.min(100, Math.round((threeCtx.dragStartStyletPct + pullBackPx * 0.68) / 2) * 2)
        );
        state.styletRetractedPct = nextStylet;
        state.manualCannulaOverride = true;
        if (nextStylet >= 95 && !state.styletRemoved) {
          state.styletRetractedPct = 100;
          state.styletRemoved = true;
          state.touchPhase = 'cap';
          threeCtx.isDraggingManual = false;
          playTactileAudio('step');
          toast('سوزن فلزی کاملاً خارج شد ✓ اکنون درپوش سفید را به جلو بکشید تا سر آنژیوکت بسته شود');
        }
      } else if (threeCtx.dragMode === 'cap') {
        // Push the 3D White Luer-Lock Cap FORWARD onto the open rear hub threads!
        const nextCap = Math.max(
          0,
          Math.min(100, Math.round((threeCtx.dragStartCapPct + forwardPx * 0.85) / 2) * 2)
        );
        state.hubCapProgress = nextCap;
        if (nextCap >= 95 && !state.hubCapped) {
          state.hubCapProgress = 100;
          state.hubCapped = true;
          state.touchPhase = 'tape1';
          threeCtx.isDraggingManual = false;
          playTactileAudio('step');
          toast('سر آنژیوکت با درپوش لوئرلاک بسته شد ✓ اکنون روی بال‌های آنژیوکت بکشید تا چسب اول زده شود');
        }
      } else if (threeCtx.dragMode === 'tape1') {
        // Swipe across the catheter wings (either direction!) to unroll Surgical Cloth Tape Strip #1
        const swipePx = Math.max(Math.abs(acrossPx), Math.hypot(dxScreen, dyScreen) * 0.85);
        const nextT1 = Math.max(
          threeCtx.dragStartTape1Pct,
          Math.min(100, Math.round((threeCtx.dragStartTape1Pct + swipePx * 0.82) / 2) * 2)
        );
        state.tapeStrip1Progress = nextT1;
        if (nextT1 >= 95) {
          state.tapeStrip1Progress = 100;
          state.touchPhase = 'tape2';
          threeCtx.isDraggingManual = false;
          playTactileAudio('step');
          toast('چسب اول روی بال‌های آنژیوکت فیکس شد ✓ یک بار دیگر بکشید تا چسب دوم و پانسمان شفاف تگادرم چسبانده شود');
        }
      } else if (threeCtx.dragMode === 'tape2') {
        // Swipe a second time across the puncture site & hub to lay down Cross Tape #2 + Transparent Tegaderm!
        const swipePx = Math.max(Math.abs(acrossPx), Math.hypot(dxScreen, dyScreen) * 0.85);
        const nextT2 = Math.max(
          threeCtx.dragStartTape2Pct,
          Math.min(100, Math.round((threeCtx.dragStartTape2Pct + swipePx * 0.82) / 2) * 2)
        );
        state.tapeStrip2Progress = nextT2;
        if (nextT2 >= 95 && !state.dressingSecured) {
          state.tapeStrip2Progress = 100;
          state.dressingSecured = true;
          state.touchPhase = 'done';
          threeCtx.isDraggingManual = false;
          playTactileAudio('success');
          const strapStillTight = Boolean(state.tourniquetApplied && !state.tourniquetStrapReleasedVisually);
          if (strapStillTight) {
            toast('چسب آنژیوکت و پانسمان شفاف چسبانده شد ✓ اکنون روی گاروی آبی روی دست کلیک کنید تا باز شود!');
          } else {
            toast('پانسمان کامل شد ✓ در حال ثبت ارزیابی نهایی...');
            setTimeout(() => runCannulationEvaluation({ isGuidedStep4: true }), 320);
          }
        }
      }

      if (threeCtx._lastDragTouchPhase !== state.touchPhase) {
        threeCtx._lastDragTouchPhase = state.touchPhase;
        updateDomControlsFromState();
      } else {
        updateDragReadouts();
      }
      syncSceneToState({ refreshShadows: false });
    };

    flushPendingPointerMove = () => {
      if (pointerMoveFrame) {
        window.cancelAnimationFrame(pointerMoveFrame);
        pointerMoveFrame = 0;
      }
      const ev = pendingPointerEvent;
      pendingPointerEvent = null;
      if (ev) processPointerMove(ev);
    };

    canvas.addEventListener('pointermove', (ev) => {
      const coalesced =
        typeof ev.getCoalescedEvents === 'function' ? ev.getCoalescedEvents() : null;
      const latest = coalesced && coalesced.length ? coalesced[coalesced.length - 1] : ev;
      pendingPointerEvent = {
        clientX: latest.clientX,
        clientY: latest.clientY,
        pointerType: ev.pointerType
      };
      if (pointerMoveFrame) return;
      pointerMoveFrame = window.requestAnimationFrame(() => {
        pointerMoveFrame = 0;
        const latestEvent = pendingPointerEvent;
        pendingPointerEvent = null;
        if (latestEvent) processPointerMove(latestEvent);
      });
    });

    // Keyboard Q/E or Up/Down arrows smoothly tilt needle insertion angle while hovering/puncturing
    if (!window._v53IvKeyBound) {
      window._v53IvKeyBound = true;
      window.addEventListener('keydown', (ev) => {
        if (!isSceneActive || !threeCtx) return;
        const tag = ev.target && ev.target.tagName ? ev.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
        if (ev.key === 'q' || ev.key === 'Q' || ev.key === 'ArrowDown') {
          state.insertionAngleDeg = Math.max(5, state.insertionAngleDeg - 1);
          updateDomControlsFromState();
          syncSceneToState();
        } else if (ev.key === 'e' || ev.key === 'E' || ev.key === 'ArrowUp') {
          state.insertionAngleDeg = Math.min(48, state.insertionAngleDeg + 1);
          updateDomControlsFromState();
          syncSceneToState();
        }
      });
    }

    const endDrag = (ev) => {
      if (!threeCtx) return;
      flushPendingPointerMove();
      if (ev && ev.pointerId !== undefined) {
        threeCtx.activePointers.delete(ev.pointerId);
      } else {
        threeCtx.activePointers.clear();
      }
      if (threeCtx.isDraggingManual) {
        threeCtx.isDraggingManual = false;
        // Keep touchPhase automatically synced to physical stage on release!
        state.touchPhase = getContinuousStage();
        updateDomControlsFromState();
        syncSceneToState();
        savePersistedData();
      }
      if (threeCtx.renderer.shadowMap.enabled) {
        threeCtx.renderer.shadowMap.needsUpdate = true;
      }
    };

    window.addEventListener('pointerup', endDrag, { passive: true });
    window.addEventListener('pointercancel', endDrag, { passive: true });
    window.addEventListener('blur', endDrag, { passive: true });
  }

  function setManualTouchPhase(phaseId, opts) {
    const options = opts || {};
    state.touchPhase = phaseId || getContinuousStage();
    if (!options.silent) playTactileAudio('click');
    if (state.touchPhase === 'puncture' && state.cameraPreset === 'overview') {
      applyCameraPreset('closeup', false);
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function applyCameraPreset(presetId, instant) {
    state.cameraPreset = presetId || 'overview';
    if (!threeCtx) return;
    const anc = getActiveVeinAnchor(state.veinId, state.axialOffsetT);
    const p = anc ? anc.point : new threeCtx.THREE.Vector3(0.8, 0.35, 0);
    const skinY = anc ? anc.skinY : 0.45;

    if (presetId === 'closeup') {
      threeCtx.desiredCamTarget.set(p.x + 0.15, skinY + 0.04, p.z);
      threeCtx.desiredCamPos.set(p.x + 1.45, skinY + 1.42, p.z + 1.95);
    } else if (presetId === 'side') {
      threeCtx.desiredCamTarget.set(p.x, skinY + 0.04, p.z);
      threeCtx.desiredCamPos.set(p.x + 0.35, skinY + 0.62, p.z + 2.35);
    } else if (presetId === 'xray') {
      state.xrayMode = true;
      state.skinOpacity = 0.26;
      threeCtx.desiredCamTarget.set(p.x, skinY - 0.02, p.z);
      threeCtx.desiredCamPos.set(p.x + 1.05, skinY + 2.15, p.z + 1.45);
    } else {
      if (state.xrayMode && state.skinOpacity < 0.35) {
        state.xrayMode = false;
        state.skinOpacity = 0.92;
      }
      if (state.surface === 'anterior') {
        // Focus heroically on Antecubital Fossa (Median Cubital at X≈-3.68), Proximal Tourniquet, Anterior Forearm & Upturned Palm
        threeCtx.desiredCamTarget.set(-1.85, 0.30, 0.0);
        threeCtx.desiredCamPos.set(-2.35, 3.55, 4.95);
      } else {
        // Focus heroically on Sculpted Dorsum of Hand, Knuckles, 5 Fingers, Dorsal Venous Arch & Metacarpal Veins
        threeCtx.desiredCamTarget.set(0.35, 0.22, 0.0);
        threeCtx.desiredCamPos.set(1.55, 3.05, 3.55);
      }
    }

    if (instant) {
      threeCtx.camera.position.copy(threeCtx.desiredCamPos);
      threeCtx.controls.target.copy(threeCtx.desiredCamTarget);
      threeCtx.controls.update();
      threeCtx.isTransitioningCam = false;
    } else {
      threeCtx.isTransitioningCam = true;
    }

    document.querySelectorAll('[data-v53-cam]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-cam') === state.cameraPreset);
    });
  }

  // ==========================================================================
  // 5. Live 2D Cross-Section Ultrasound / Depth & Angle Monitor (Outside 3D)
  // ==========================================================================
  function drawUltrasoundCrossSection(live) {
    const canvas = document.getElementById('v53UltrasoundCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const W = canvas.width;
    const H = canvas.height;
    ctx.clearRect(0, 0, W, H);

    const skinTopY = 15;
    const pxPerMm = (H - 22) / 9.5;
    const mmToY = (mm) => skinTopY + mm * pxPerMm;

    const dermisBottomY = mmToY(1.4);
    ctx.fillStyle = 'rgba(234, 179, 148, 0.28)';
    ctx.fillRect(0, skinTopY, W, dermisBottomY - skinTopY);

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, skinTopY);
    ctx.lineTo(W, skinTopY);
    ctx.stroke();

    ctx.fillStyle = 'rgba(30, 41, 59, 0.65)';
    ctx.fillRect(0, dermisBottomY, W, H - dermisBottomY);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.fillStyle = '#64748b';
    ctx.font = '9px monospace';
    for (let m = 2; m <= 8; m += 2) {
      const y = mmToY(m);
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
      ctx.fillText(m + 'mm', 4, y - 2);
    }

    const topWallY = mmToY(live.topWallDepth);
    const botWallY = mmToY(live.bottomWallDepth);
    const veinH = Math.max(6, botWallY - topWallY);

    ctx.fillStyle = live.inLumenNow
      ? 'rgba(14, 165, 233, 0.42)'
      : live.piercedPosterior
      ? 'rgba(239, 68, 68, 0.35)'
      : 'rgba(2, 132, 199, 0.28)';
    ctx.fillRect(34, topWallY, W - 40, veinH);

    ctx.strokeStyle = live.inLumenNow ? '#38bdf8' : '#0284c7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(34, topWallY);
    ctx.lineTo(W - 6, topWallY);
    ctx.moveTo(34, botWallY);
    ctx.lineTo(W - 6, botWallY);
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.font = 'bold 9px sans-serif';
    ctx.fillText('Lumen Ø ' + live.effectiveDiameter + 'mm', W - 86, topWallY + veinH * 0.62);

    const punctureX = 56;
    const activeAngle =
      state.catheterAdvancementPct > 25 ? state.flattenedAngleDeg : state.insertionAngleDeg;
    const rad = (activeAngle * Math.PI) / 180;
    const tipDepthMm = live.verticalTipDepth;
    const tipHorizMm = state.needleDepthMm * Math.cos((state.insertionAngleDeg * Math.PI) / 180);

    const tipX = punctureX + tipHorizMm * pxPerMm * 1.15;
    const tipY = mmToY(tipDepthMm);

    const segDx = tipX - punctureX;
    const segDy = tipY - skinTopY;
    const segLen = Math.hypot(segDx, segDy);
    const dirX = segLen > 0.5 ? segDx / segLen : Math.cos(rad);
    const dirY = segLen > 0.5 ? segDy / segLen : Math.sin(rad);

    if (live.piercedPosterior) {
      ctx.fillStyle = 'rgba(220, 38, 38, 0.45)';
      ctx.beginPath();
      ctx.arc(tipX, tipY, 11, 0, Math.PI * 2);
      ctx.fill();
    }

    const tailLenPx = 26;
    const tailX = punctureX - dirX * tailLenPx;
    const tailY = skinTopY - dirY * tailLenPx;

    const retractOffsetPx = (state.styletRetractedPct / 100) * 18;
    const steelTipX = tipX - dirX * retractOffsetPx;
    const steelTipY = tipY - dirY * retractOffsetPx;

    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.lineTo(steelTipX, steelTipY);
    ctx.stroke();

    const gaugeMeta = Core.getIvGaugeMeta(state.gauge);
    const cannulaAdvancePx = (state.catheterAdvancementPct / 100) * 26;
    const cannulaTipX = tipX + Math.cos(rad) * cannulaAdvancePx;
    const midLumenY = (topWallY + botWallY) * 0.5;
    const cannulaTipY =
      state.catheterAdvancementPct > 15 && live.inLumenNow
        ? tipY + (midLumenY - tipY) * (state.catheterAdvancementPct / 100) * 0.7
        : tipY + dirY * cannulaAdvancePx * 0.35;

    ctx.strokeStyle = gaugeMeta.hex || '#38bdf8';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(punctureX - dirX * 9, skinTopY - dirY * 9);
    ctx.lineTo(tipX, tipY);
    if (state.catheterAdvancementPct > 5) {
      ctx.lineTo(cannulaTipX, cannulaTipY);
    }
    ctx.stroke();

    ctx.fillStyle = live.inLumenNow ? '#22c55e' : live.piercedPosterior ? '#ef4444' : '#38bdf8';
    ctx.beginPath();
    ctx.arc(tipX, tipY, 3.5, 0, Math.PI * 2);
    ctx.fill();

    const lbl = document.getElementById('v53UltrasoundStatus');
    if (lbl) {
      if (state.needleDepthMm <= 0.1) {
        const isAligned = Math.abs(state.lateralAimErrorMm) <= 1.2;
        lbl.textContent = isAligned ? 'تراز روی رگ (0mm)' : 'خارج از مرکز رگ!';
        lbl.style.color = isAligned ? '#38bdf8' : '#f59e0b';
      } else if (live.inLumenNow) {
        lbl.textContent = 'داخل لومن ورید ✓';
        lbl.style.color = '#22c55e';
      } else if (live.piercedPosterior) {
        lbl.textContent = 'پارگی کف رگ!';
        lbl.style.color = '#ef4444';
      } else if (Math.abs(state.lateralAimErrorMm) > 1.8) {
        lbl.textContent = 'انحراف جانبی از رگ!';
        lbl.style.color = '#f59e0b';
      } else {
        lbl.textContent = 'عمق ' + live.verticalTipDepth + 'mm';
        lbl.style.color = '#f59e0b';
      }
    }
  }

  // ==========================================================================
  // 6. Synchronize 3D Scene, Vein Engorgement, PBR Skin & Catheter Trajectory
  // ==========================================================================
  /**
   * Applies the active patient phenotype (arm body-habitus morphing, skin tone, wrinkle/pore bump map,
   * roughness, clearcoat sheen) onto the active loaded GLB bundle without per-frame allocations.
   */
  function applyPatientProfileToScene(entry, profile) {
    if (!entry || !profile || !threeCtx || !threeCtx.THREE) return;
    if (entry.appliedProfileId === profile.id) return;
    const THREE = threeCtx.THREE;
    entry.appliedProfileId = profile.id;

    const sc = profile.armScale || { x: 1, y: 1, z: 1 };
    const baseS = entry.baseScale || 2.0;
    if (entry.modelAlignGroup) {
      entry.modelAlignGroup.scale.set(baseS * sc.x, baseS * sc.y, baseS * sc.z);
      entry.bundleGroup.updateMatrixWorld(true);
      const bBox = new THREE.Box3().setFromObject(entry.modelRoot || entry.skinMesh);
      if (Number.isFinite(bBox.min.y)) {
        entry.modelAlignGroup.position.y += -0.56 - bBox.min.y;
      }
    }
    if (entry.tourniquetGroup) {
      entry.tourniquetGroup.scale.set(1, sc.y, sc.z);
    }
    if (entry.skinMat) {
      entry.skinMat.color.setHex(profile.skinTintHex || 0xd9a788);
      entry.skinMat.roughness = Number(profile.roughness) || 0.56;
      entry.skinMat.bumpScale = Number(profile.bumpScale) || 0.009;
      if (threeCtx.skinBumpMapByStyle && threeCtx.skinBumpMapByStyle[profile.bumpStyle]) {
        entry.skinMat.bumpMap = threeCtx.skinBumpMapByStyle[profile.bumpStyle];
      }
      entry.skinMat.needsUpdate = true;
    }

    recomputeSurfaceWorldSamples(entry);
    threeCtx._lastDressingKey = '';
    threeCtx._lastDripKey = '';
  }

  function syncSceneToState(options) {
    if (!threeCtx) return;
    const { THREE } = threeCtx;
    if ((!options || options.refreshShadows !== false) && threeCtx.renderer.shadowMap.enabled) {
      threeCtx.renderer.shadowMap.needsUpdate = true;
    }
    const profile = getPatientProfileMeta(state.patientProfileId);

    // 0. Apply Patient Phenotype Morphing & PBR Epidermis Characteristics
    if (threeCtx.activeSurfaceEntry) {
      applyPatientProfileToScene(threeCtx.activeSurfaceEntry, profile);
    }

    // 1. Skin Opacity / X-Ray Vein View
    const effectiveOpacity = state.xrayMode ? Math.min(state.skinOpacity, 0.28) : state.skinOpacity;
    if (threeCtx.skinMat) {
      const solidSkin = !state.xrayMode && effectiveOpacity >= 0.85;
      const transparent = !solidSkin;
      if (threeCtx.skinMat.transparent !== transparent) {
        threeCtx.skinMat.transparent = transparent;
        threeCtx.skinMat.needsUpdate = true;
      }
      threeCtx.skinMat.depthWrite = solidSkin;
      threeCtx.skinMat.opacity = solidSkin ? 1.0 : effectiveOpacity;
    }
    if (threeCtx.cautionGroup) {
      threeCtx.cautionGroup.visible = Boolean(state.xrayMode || state.skinOpacity <= 0.55);
    }

    // 2. Tourniquet Tightening, Patient Phenotype Visibility & Infrared Vein Finder Illumination
    const isStrapTight = Boolean(
      state.tourniquetApplied && !state.tourniquetStrapReleasedVisually
    );
    if (threeCtx.tourniquetGroup) {
      threeCtx.tourniquetGroup.visible = isStrapTight;
    }
    const live = Core.computeLiveFlashbackState(state);

    const isLowVolumeScen =
      state.patientProfileId === 'dehydrated_shock' ||
      state.scenarioId === 'dehydrated_shock' ||
      state.scenarioId === 'dorsal_dehydrated_metacarpal' ||
      state.scenarioId === 'anterior_low_volume_forearm';

    const vfActive = state.activeTool === 'vein_finder';
    const palpActive = state.activeTool === 'palpate';
    const vfPt = state.veinFinderWorld;
    const upSign = 1;

    // Position 3D Infrared Vein Finder & Palpation visuals directly on sculpted skin
    if (threeCtx.veinFinderGroup) {
      threeCtx.veinFinderGroup.visible = Boolean(vfActive && vfPt);
      if (vfActive && vfPt) {
        threeCtx.veinFinderGroup.position.set(vfPt.x, vfPt.y + 0.008, vfPt.z);
      }
    }
    if (threeCtx.palpationGroup) {
      threeCtx.palpationGroup.visible = Boolean(palpActive && vfPt);
      if (palpActive && vfPt) {
        threeCtx.palpationFingerRing.position.set(vfPt.x, vfPt.y + 0.015, vfPt.z);
      }
    }

    const pVis = Number(profile.veinVisibility) || 0.85;
    const secDensity = Number(profile.secondaryDensity) || 0.7;

    threeCtx.veinMeshIds.forEach((vId) => {
      const item = threeCtx.veinMeshes[vId];
      if (!item || !item.mat) return;
      const isSelected = vId === state.veinId;

      // Visually engorge/swell veins naturally beneath epidermis when tourniquet is tight
      const swellLift = upSign * (isStrapTight ? 0.0048 : isLowVolumeScen ? 0.0005 : 0.0020);
      const rollShift = isSelected ? live.veinRollOffsetMm * 0.026 : 0;
      item.group.position.set(rollShift, swellLift, 0);

      // Check if this vein falls inside the Infrared Vein Finder illumination radius
      let irBoost = 0;
      if (vfActive && vfPt && item.midPt && item.mesh) {
        threeCtx._vTipTmp.copy(item.midPt).applyMatrix4(item.mesh.matrixWorld);
        const distIr = Math.hypot(threeCtx._vTipTmp.x - vfPt.x, threeCtx._vTipTmp.z - vfPt.z);
        if (distIr < 1.35) {
          irBoost = Math.max(0, 1 - distIr / 1.35);
        }
      }

      if (item.isMicroTributary) {
        // Fine anatomical anastomoses & micro-tributaries: rich in young athletic, revealed by IR Vein Finder in obese
        const baseMicroOp = (isStrapTight ? 0.56 : 0.36) * secDensity * Math.max(0.35, pVis);
        item.mesh.visible = Boolean(state.xrayMode || irBoost > 0.08 || baseMicroOp > 0.14);
        if (irBoost > 0.08) {
          item.mat.color.setHex(0x34d399);
          item.mat.emissive.setHex(0x059669);
          item.mat.emissiveIntensity = 0.45 + irBoost * 0.72;
          item.mat.opacity = Math.min(0.95, baseMicroOp + irBoost * 0.65);
        } else {
          item.mat.color.setHex(isStrapTight ? 0x0e7490 : 0x155e75);
          item.mat.emissive.setHex(0x082f49);
          item.mat.emissiveIntensity = state.xrayMode ? 0.48 : isStrapTight ? 0.22 : 0.10;
          item.mat.opacity = state.xrayMode ? 0.78 : Math.min(0.80, baseMicroOp);
        }
      } else if (item.isBranch) {
        item.mesh.visible = true;
        if (irBoost > 0.08) {
          item.mat.color.setHex(0x10b981);
          item.mat.emissive.setHex(0x047857);
          item.mat.emissiveIntensity = 0.4 + irBoost * 0.65;
          item.mat.opacity = Math.min(0.92, 0.38 + irBoost * 0.55);
        } else {
          item.mat.color.setHex(isStrapTight ? 0x0e6678 : 0x155263);
          item.mat.emissive.setHex(0x082f49);
          item.mat.emissiveIntensity = state.xrayMode ? 0.55 : isStrapTight ? 0.24 : 0.12;
          item.mat.opacity = state.xrayMode ? 0.86 : (isStrapTight ? 0.58 : 0.42) * pVis;
        }
      } else {
        item.mesh.visible = true;
        const secMult = item.isSecondary ? Math.max(0.45, secDensity) : 1.0;
        if (irBoost > 0.08) {
          item.mat.color.setHex(isSelected ? 0x34d399 : 0x10b981);
          item.mat.emissive.setHex(0x059669);
          item.mat.emissiveIntensity = 0.55 + irBoost * 0.85;
          item.mat.opacity = Math.min(0.98, 0.52 + irBoost * 0.46);
        } else {
          item.mat.color.setHex(
            isSelected ? 0x0284c7 : item.isSecondary ? 0x0891b2 : isStrapTight ? 0x0e5e7a : 0x164e63
          );
          item.mat.emissive.setHex(isSelected ? 0x0369a1 : 0x082f49);
          item.mat.emissiveIntensity = isSelected
            ? state.xrayMode
              ? 0.88
              : (isStrapTight ? 0.54 : 0.36) * Math.max(0.45, pVis)
            : (isStrapTight ? 0.32 : 0.18) * Math.max(0.35, pVis);
          const naturalOp = (isSelected ? 0.84 : isStrapTight ? 0.72 : 0.54) * pVis * secMult;
          item.mat.opacity = state.xrayMode ? 0.94 : Math.max(0.16, Math.min(0.92, naturalOp));
        }
      }

      if (item.valveMesh) {
        item.valveMesh.visible = Boolean(state.xrayMode || isSelected || irBoost > 0.45);
      }
    });

    // 3. Position Target Reticle, Wet Alcohol Prep Disc & Gloved Traction Thumb on True GLB Surface
    const anc = getActiveVeinAnchor(state.veinId, state.axialOffsetT);
    if (anc) {
      const lateralWorld = state.lateralAimErrorMm * 0.052;
      const pX = state.freeAimWorld ? state.freeAimWorld.x : anc.point.x + anc.lateralDir.x * lateralWorld;
      const pZ = state.freeAimWorld ? state.freeAimWorld.z : anc.point.z + anc.lateralDir.z * lateralWorld;
      const pY =
        state.freeAimWorld && Number.isFinite(state.freeAimWorld.y)
          ? state.freeAimWorld.y
          : sampleGlbSkinSurface(pX, pZ, anc.skinY).y;

      // Aim overhead examination spotlight gently toward active cannulation site
      if (threeCtx.examSpotTarget) {
        threeCtx.examSpotTarget.position.set(pX, pY, pZ);
      }

      const absLat = Math.abs(state.lateralAimErrorMm);
      if (threeCtx.reticleMat) {
        threeCtx.reticleMat.color.setHex(
          absLat <= 1.2 ? 0x10b981 : absLat <= 2.2 ? 0xf59e0b : 0xef4444
        );
      }
      threeCtx.reticleRing.visible =
        state.activeTool === 'catheter' && !state.styletRemoved && state.catheterAdvancementPct < 35;
      threeCtx.reticleRing.position.set(pX, pY + 0.010, pZ);

      // Wet alcohol specular sheen disc gradually dries over time
      const showPrep = Boolean(state.antisepticPrepped && !state.dressingSecured);
      threeCtx.prepDisc.visible = showPrep;
      if (showPrep) {
        threeCtx.prepDisc.position.set(pX, pY + 0.007, pZ);
        if (threeCtx.prepDiscMat) {
          threeCtx.prepDiscMat.opacity = Math.max(0.14, Math.min(0.66, (state.alcoholWetness || 0.3) * 0.64));
        }
      }

      // Position the gloved support thumb for skin traction or hub stabilization.
      const holdingHub = Boolean(state.hubStabilized && !state.dressingSecured && state.styletRemoved);
      const showTraction = holdingHub || (state.skinTraction && !state.styletRemoved);
      threeCtx.tractionGroup.visible = showTraction;
      if (showTraction) {
        const tracX = Math.min(3.05, pX + anc.tangentProx.x * (holdingHub ? 0.42 : -0.72));
        const tracZ = pZ + anc.tangentProx.z * (holdingHub ? 0.42 : -0.72);
        const tracSurf = sampleGlbSkinSurface(tracX, tracZ, pY);
        threeCtx.tractionGroup.position.set(tracX, tracSurf.y + 0.008, tracZ);
        threeCtx.tractionGroup.rotation.y = anc.yaw;
      }

      // 4. Gauge Color Coding on Frosted Catheter Hub & Flexible Sheath
      const gaugeMeta = Core.getIvGaugeMeta(state.gauge);
      const gColor = threeCtx.gaugeColorTmp.setHex(gaugeMeta.hex);
      threeCtx.sheathMat.color.copy(gColor);
      threeCtx.hubMat.color.copy(gColor);
      const sheathKinked = Boolean(state.catheterKinked || state.hitValveZone);
      threeCtx.sheathTube.visible = !sheathKinked;
      threeCtx.kinkedSheath.visible = sheathKinked;

      const gScale = gaugeMeta.outerDiameterMm / 1.1;
      threeCtx.catheterAssembly.scale.set(1.0, gScale, gScale);

      // 5. True Diagonal 3D Angiocatheter Penetration Trajectory aligned with Vein Tangent
      const baseAngle =
        state.catheterAdvancementPct > 20 || state.styletRemoved
          ? state.flattenedAngleDeg
          : state.insertionAngleDeg;
      // Once the flexible cannula is seated or taped, its hub lays almost flush (~4°) onto the skin
      const activeAngle =
        state.hubCapped || state.dressingSecured
          ? Math.min(baseAngle, 4.5)
          : state.styletRemoved
          ? Math.min(baseAngle, 6.5)
          : baseAngle;
      const pitchRad = (Math.max(3.5, Math.min(55, activeAngle)) * Math.PI) / 180;

      threeCtx.catheterPivot.position.set(pX, pY + 0.010, pZ);
      threeCtx.catheterPivot.rotation.set(0, anc.yaw, pitchRad);

      const advanceWorld = state.needleDepthMm * 0.056;
      threeCtx.catheterAssembly.position.set(-advanceWorld, 0, 0);

      // Slide the flexible cannula hub all the way up close to the puncture site on both shallow dorsal & deep anterior veins
      const maxCannulaSlide = Math.max(0.48, 0.92 - advanceWorld);
      const cannulaSlideX = -((state.catheterAdvancementPct / 100) * maxCannulaSlide);
      const styletRetractX = (state.styletRetractedPct / 100) * 1.48;
      threeCtx.cannulaGroup.position.x = cannulaSlideX;
      threeCtx.styletGroup.position.x = styletRetractX;
      threeCtx.styletGroup.visible = !state.styletRemoved;

      // 5b. Open Rear Hub Venous Meniscus & Interactive 3D Sterile White Luer-Lock Cap
      if (threeCtx.openPortBloodDrop) {
        threeCtx.openPortBloodDrop.visible = Boolean(
          state.styletRemoved && !state.hubCapped && !state.salineSyringeAttached && !state.ivDripConnected
        );
      }
      if (threeCtx.capTargetRing) {
        threeCtx.capTargetRing.visible = Boolean(
          state.styletRemoved && !state.hubCapped && !state.salineSyringeAttached && !state.ivDripConnected
        );
      }
      if (threeCtx.luerCapGroup) {
        threeCtx.luerCapGroup.visible = Boolean(
          state.styletRemoved && !state.salineSyringeAttached && !state.ivDripConnected
        );
        const capU = Math.max(0, Math.min(1, (state.hubCapProgress || 0) / 100));
        threeCtx.luerCapGroup.position.set(1.98 - capU * 0.70, 0, 0);
        threeCtx.luerCapGroup.rotation.x = capU * Math.PI * 2;
      }

      // 5c. Over-Wing Skin-Conforming 3D IV Surgical Tape Strips (#1 & #2) + Transparent Tegaderm Dressing
      threeCtx.cannulaGroup.updateWorldMatrix(true, false);
      if (threeCtx.dressingGroup) {
        const showGuide = Boolean(state.hubCapped && !state.dressingSecured);
        const t1 = Math.max(0, Math.min(1, (state.tapeStrip1Progress || 0) / 100));
        const t2 = Math.max(0, Math.min(1, (state.tapeStrip2Progress || 0) / 100));

        threeCtx.tapeGuideMesh.visible = showGuide;
        threeCtx.tapeStrip1Mesh.visible = t1 > 0.02;
        threeCtx.tapeStrip2Mesh.visible = t2 > 0.02;
        threeCtx.tegadermMesh.visible = t2 > 0.12;

        if (showGuide || t1 > 0.02 || t2 > 0.02) {
          threeCtx._vTipTmp.set(1.06, 0, 0).applyMatrix4(threeCtx.cannulaGroup.matrixWorld);
          const hubWX = threeCtx._vTipTmp.x;
          const hubWZ = threeCtx._vTipTmp.z;

          // Compute exact world-space top surface of butterfly wings & hub collar so surgical tape arches CLEANLY OVER them!
          threeCtx._vTailTmp.set(1.06, 0.055, 0.25).applyMatrix4(threeCtx.cannulaGroup.matrixWorld);
          const wingTopY = threeCtx._vTailTmp.y;
          threeCtx._vTailTmp.set(1.06, 0.152, 0).applyMatrix4(threeCtx.cannulaGroup.matrixWorld);
          const hubTopY = threeCtx._vTailTmp.y;

          const dKey = [
            state.patientProfileId,
            hubWX.toFixed(2),
            hubWZ.toFixed(2),
            wingTopY.toFixed(2),
            hubTopY.toFixed(2),
            anc.yaw.toFixed(2),
            Math.round(t1 * 50),
            Math.round(t2 * 50),
            showGuide ? (t1 < 0.95 ? 'g1' : 'g2') : 'g0'
          ].join('|');

          if (threeCtx._lastDressingKey !== dKey) {
            threeCtx._lastDressingKey = dKey;
            const baseProfile = {
              wingTopY,
              hubTopY,
              wingHalfSpan: 0.36,
              hubHalfSpan: 0.15,
              extraClearance: 0.022
            };

            if (showGuide) {
              const guideAngle = t1 < 0.95 ? 0 : 0.34;
              const guideShift = t1 < 0.95 ? 0.0 : -0.10;
              conformStripToArmSkin(
                threeCtx.tapeGuideMesh,
                hubWX + anc.tangentProx.x * guideShift,
                hubWZ + anc.tangentProx.z * guideShift,
                anc.yaw,
                0.98,
                0.26,
                1.0,
                0.026,
                guideAngle,
                pY,
                Object.assign({}, baseProfile, { extraClearance: 0.032 })
              );
            }
            if (t1 > 0.02) {
              // Strip #1: Surgical cloth tape anchored cleanly OVER both butterfly wings & hub collar down onto arm skin
              conformStripToArmSkin(
                threeCtx.tapeStrip1Mesh,
                hubWX,
                hubWZ,
                anc.yaw,
                1.02,
                0.26,
                t1,
                0.018,
                0,
                pY,
                baseProfile
              );
            }
            if (t2 > 0.02) {
              // Strip #2: Angled chevron/cross cloth tape locking the catheter collar above Strip #1
              conformStripToArmSkin(
                threeCtx.tapeStrip2Mesh,
                hubWX - anc.tangentProx.x * 0.08,
                hubWZ - anc.tangentProx.z * 0.08,
                anc.yaw,
                0.92,
                0.20,
                t2,
                0.026,
                0.34,
                pY,
                Object.assign({}, baseProfile, { extraClearance: 0.030 })
              );
              // Transparent Glossy Tegaderm Window Film sealing puncture site & wings cleanly on top
              conformStripToArmSkin(
                threeCtx.tegadermMesh,
                hubWX + anc.tangentProx.x * 0.16,
                hubWZ + anc.tangentProx.z * 0.16,
                anc.yaw,
                0.96,
                0.84,
                Math.min(1, t2 * 1.05),
                0.034,
                0,
                pY,
                Object.assign({}, baseProfile, { extraClearance: 0.040 })
              );
            }
          }
        }
      }

      // 5d. 3D Normal Saline Flush Syringe & Subcutaneous Infiltration Swelling Dome
      if (threeCtx.salineSyringeGroup) {
        threeCtx.salineSyringeGroup.visible = Boolean(state.salineSyringeAttached);
        if (state.salineSyringeAttached) {
          const flushU = Math.max(0, Math.min(1, (state.salineFlushPct || 0) / 100));
          if (threeCtx.salinePlungerGroup) {
            threeCtx.salinePlungerGroup.position.x = -flushU * 0.96;
          }
          if (threeCtx.salineColumn) {
            const remain = Math.max(0.06, 1 - flushU * 0.92);
            threeCtx.salineColumn.scale.set(1, remain, 1);
            threeCtx.salineColumn.position.x = 1.52 + remain * 0.52;
          }
        }
      }
      if (threeCtx.infiltrationDome) {
        const infLvl = Number(state.infiltrationSeverity) || 0;
        if (infLvl > 0.05) {
          threeCtx.infiltrationDome.visible = true;
          threeCtx.infiltrationDome.position.set(
            pX + anc.tangentProx.x * 0.26,
            pY + 0.005,
            pZ + anc.tangentProx.z * 0.26
          );
          const s = 0.44 + infLvl * 0.88;
          threeCtx.infiltrationDome.scale.set(s * 1.28, s * 0.42, s * 1.15);
        } else {
          threeCtx.infiltrationDome.visible = false;
        }
      }

      // 5e. 3D IV Infusion Set Tubing + Vertical Live Drip Chamber
      if (threeCtx.ivDripGroup) {
        threeCtx.ivDripGroup.visible = Boolean(state.ivDripConnected);
        if (state.ivDripConnected) {
          threeCtx._vTipTmp.set(1.34, 0, 0).applyMatrix4(threeCtx.cannulaGroup.matrixWorld);
          const portX = threeCtx._vTipTmp.x;
          const portY = threeCtx._vTipTmp.y;
          const portZ = threeCtx._vTipTmp.z;
          const dripKey = `${portX.toFixed(2)}|${portY.toFixed(2)}|${portZ.toFixed(2)}|${anc.yaw.toFixed(2)}`;
          if (threeCtx._lastDripKey !== dripKey) {
            threeCtx._lastDripKey = dripKey;
            // Position drip chamber prominently inside view right beside the taped hub
            const chX = portX + 0.72;
            const chY = portY + 0.68;
            const chZ = portZ - 0.34;
            const curve = new THREE.CatmullRomCurve3([
              new THREE.Vector3(portX, portY, portZ),
              new THREE.Vector3(portX + 0.32, portY - 0.03, portZ + 0.08),
              new THREE.Vector3(portX + 0.62, portY + 0.10, portZ - 0.16),
              new THREE.Vector3(chX, chY - 0.54, chZ)
            ]);
            if (threeCtx.ivDripTubingMesh.geometry) {
              threeCtx.ivDripTubingMesh.geometry.dispose();
            }
            threeCtx.ivDripTubingMesh.geometry = new THREE.TubeGeometry(curve, 32, 0.038, 10, false);
            threeCtx.ivDripChamberGroup.position.set(chX, chY, chZ);
          }
        }
      }

      // 6. Real-Time Progressive Crimson Blood Flashback Fill inside Transparent Chamber
      if (live.flashbackLevel > 0.02 && !state.styletRemoved) {
        threeCtx.bloodColumn.visible = true;
        threeCtx.bloodColumn.scale.set(Math.max(0.08, live.flashbackLevel), 1, 1);
        if (live.inLumenNow && !lastFlashbackSounded) {
          lastFlashbackSounded = true;
          playTactileAudio('flashback');
        }
      } else {
        threeCtx.bloodColumn.visible = false;
        if (!live.inLumenNow) lastFlashbackSounded = false;
      }

      // 7. Expanding 3D Subcutaneous Hematoma Swelling Dome
      const hemLevel =
        state.lastResult && state.lastResult.hematomaSeverity
          ? state.lastResult.hematomaSeverity
          : live.piercedPosterior
          ? 0.68
          : 0;
      if (hemLevel > 0.12) {
        threeCtx.hematomaDome.visible = true;
        threeCtx.hematomaDome.position.set(
          pX + anc.tangentProx.x * 0.10,
          anc.veinY + 0.015,
          pZ + anc.tangentProx.z * 0.10
        );
        const s = 0.48 + hemLevel * 0.78;
        threeCtx.hematomaDome.scale.set(s * 1.22, s * 0.50, s * 1.12);
      } else {
        threeCtx.hematomaDome.visible = false;
      }
    }

    drawUltrasoundCrossSection(live);
    updateLiveHudReadouts(live);
    updateStepButtonsState(live);
  }

  function updateStepButtonsState(live) {
    const stage = getContinuousStage(live);

    // 4-Phase Primary Bar (Live progress mirror of your natural hand actions!)
    const s1Done = Boolean(state.needleDepthMm >= 1.5 && live.inLumenNow);
    const s2Done = Boolean(s1Done && state.catheterAdvancementPct >= 85 && state.styletRemoved);
    const s3Done = Boolean(s2Done && state.hubCapped && state.dressingSecured);
    const s4Done = Boolean(
      s3Done && (!state.tourniquetApplied || state.tourniquetStrapReleasedVisually) && state.lastResult && state.lastResult.ok
    );

    const setStep = (id, done, current, badgeTxt) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('is-done', done);
      btn.classList.toggle('is-current', !done && current);
      const b = btn.querySelector('.v53-step-badge');
      if (b && badgeTxt) b.textContent = badgeTxt;
    };

    setStep(
      'v53Step1Btn',
      s1Done,
      stage === 'aim' || stage === 'puncture',
      s1Done ? 'Flashback ✓' : stage === 'puncture' ? 'در حال ورود' : 'آزاد با موس'
    );
    setStep(
      'v53Step2Btn',
      s2Done,
      stage === 'cannula' || stage === 'retract',
      s2Done ? 'سوزن خارج شد ✓' : stage === 'retract' ? 'سوزن را بکشید' : 'جلو -> عقب'
    );
    setStep(
      'v53Step3Btn',
      s3Done,
      stage === 'cap' || stage === 'tape1' || stage === 'tape2',
      s3Done ? 'درپوش و چسب ✓' : stage === 'cap' ? 'درپوش سفید' : 'چسب روی بال‌ها'
    );
    setStep(
      'v53Step4Btn',
      s4Done,
      stage === 'release_tourniquet' || stage === 'done',
      s4Done ? 'تکمیل شد ✓' : 'باز کردن گارو'
    );

    // 8-Step Granular Clinical Checklist (True 0-to-100 Real Procedure Sequence!)
    const strapReleased = Boolean(!state.tourniquetApplied || state.tourniquetStrapReleasedVisually);
    const wfFlags = [
      Boolean(state.tourniquetApplied),
      Boolean(state.antisepticPrepped && state.skinTraction),
      Boolean(live.inLumenNow && state.needleDepthMm >= 1.5),
      Boolean(state.catheterAdvancementPct >= 85),
      Boolean(state.styletRemoved),
      Boolean(state.hubCapped),
      Boolean(state.dressingSecured),
      Boolean(state.dressingSecured && strapReleased)
    ];
    let firstPending = wfFlags.findIndex((f) => !f);
    for (let i = 0; i < 8; i++) {
      const el = document.getElementById('v53WfStep' + (i + 1));
      if (!el) continue;
      el.classList.toggle('is-done', wfFlags[i]);
      el.classList.toggle('is-active', i === firstPending);
    }

    const activePillKey =
      stage === 'tape1' || stage === 'tape2' || stage === 'release_tourniquet' || stage === 'done'
        ? 'tape'
        : stage;
    document.querySelectorAll('[data-v53-phase]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-phase') === activePillKey);
    });
  }

  function updateLiveHudReadouts(live) {
    const fbMetric = document.getElementById('v53HudFlashback');
    const fbBar = document.getElementById('v53ChamberBloodBar');
    const banner = document.getElementById('v53LiveCoachBanner');
    const bannerTitle = document.getElementById('v53LiveBannerTitle');
    const bannerSub = document.getElementById('v53LiveBannerSub');
    const telem = document.getElementById('v53LiveTelemStrip');
    const microHint = document.getElementById('v53StageMicroHint');
    const stage = getContinuousStage(live);

    const pct = Math.round((live.flashbackLevel || 0) * 100);
    if (fbBar) fbBar.style.width = pct + '%';

    if (fbMetric) {
      if (state.dressingSecured) {
        fbMetric.textContent = 'فیکس و پانسمان ✓';
        fbMetric.className = 'v53-metric-val is-flashback';
      } else if (state.hubCapped) {
        fbMetric.textContent = 'درپوش بسته ✓';
        fbMetric.className = 'v53-metric-val is-flashback';
      } else if (state.styletRemoved) {
        fbMetric.textContent = 'سوزن خارج شد';
        fbMetric.className = 'v53-metric-val is-ready';
      } else if (state.needleDepthMm <= 0.1) {
        fbMetric.textContent = 'آماده ورود (0%)';
        fbMetric.className = 'v53-metric-val is-ready';
      } else if (live.inLumenNow) {
        fbMetric.textContent = 'مثبت (' + pct + '%)';
        fbMetric.className = 'v53-metric-val is-flashback';
      } else if (live.piercedPosterior) {
        fbMetric.textContent = 'عبور از کف رگ!';
        fbMetric.className = 'v53-metric-val is-danger';
      } else {
        fbMetric.textContent = 'منفی (0%)';
        fbMetric.className = 'v53-metric-val';
      }
    }

    if (telem) {
      const actAngle =
        state.catheterAdvancementPct > 20 || state.styletRemoved
          ? state.flattenedAngleDeg
          : state.insertionAngleDeg;
      const latSign = state.lateralAimErrorMm > 0 ? '+' : '';
      telem.textContent = `Angle: ${actAngle}° (Q/E) | Depth: ${state.needleDepthMm}mm | Offset: ${latSign}${state.lateralAimErrorMm}mm | Cap: ${state.hubCapProgress}% | Tape: ${Math.round((state.tapeStrip1Progress + state.tapeStrip2Progress) / 2)}%`;
    }

    if (microHint) {
      if (stage === 'aim') {
        const isAligned = Math.abs(state.lateralAimErrorMm) <= 1.2;
        microHint.textContent = isAligned
          ? 'حالت آزاد روی رگ ✓ — کلیک چپ را نگه دارید و در جهت نوک سوزن (چپ/جلو) بکشید تا وارد رگ شود | زاویه: کلید Q/E'
          : `حالت آزاد: موس را آزادانه روی پوست ببرید تا حلقه روی رگ سبز شود (انحراف: ${state.lateralAimErrorMm}mm) | چرخش دوربین: کلیک راست`;
      } else if (stage === 'puncture') {
        microHint.textContent =
          'فرو کردن سوزن: در جهت نوک سوزن (به سمت آرنج) بکشید تا خون وارد چمبر شفاف شود (برای خروج به عقب بکشید)';
      } else if (stage === 'cannula') {
        microHint.textContent =
          'برگشت خون (Flashback) دیده شد! اکنون هاب رنگی را به جلو (چپ) بکشید تا کانولای پلاستیکی وارد رگ شود';
      } else if (stage === 'retract') {
        microHint.textContent =
          'کانولا داخل رگ است ✓ اکنون چمبر خون / سوزن فلزی را به عقب (راست) بکشید تا سوزن کاملاً خارج شود';
      } else if (stage === 'cap') {
        microHint.textContent =
          'سوزن خارج شد ✓ اکنون درپوش سفید لوئرلاک را به جلو (چپ) روی هاب بکشید تا سر آنژیوکت بسته شود';
      } else if (stage === 'tape1') {
        microHint.textContent =
          'سر آنژیوکت بسته شد ✓ با موس/انگشت به‌صورت عرضی روی بال‌های آنژیوکت بکشید تا چسب اول چسبانده شود';
      } else if (stage === 'tape2') {
        microHint.textContent =
          'چسب اول فیکس شد ✓ یک بار دیگر عرضی روی محل ورود بکشید تا چسب دوم و پانسمان شفاف تگادرم زده شود';
      } else if (stage === 'release_tourniquet') {
        microHint.textContent =
          'پانسمان کامل شد ✓ اکنون روی گاروی آبی روی دست بیمار کلیک کنید تا باز شود و رگ‌گیری ثبت گردد!';
      } else {
        microHint.textContent =
          'رگ‌گیری صفر تا صد (درپوش، چسب آنژیوکت، پانسمان شفاف و باز کردن گارو) تکمیل شد ✓ | کلیک راست: چرخش دوربین';
      }
    }

    if (!banner || !bannerTitle || !bannerSub) return;

    if (state.lastResult) {
      const res = state.lastResult;
      if (res.ok) {
        banner.className = 'v53-live-banner is-flash';
        bannerTitle.textContent = `✅ ${res.titleFa} (امتیاز: ${res.score}/100)`;
        bannerSub.textContent = res.anatomicalWhyFa;
      } else {
        banner.className = 'v53-live-banner is-danger';
        bannerTitle.textContent = `⚠️ ${res.titleFa} (امتیاز: ${res.score}/100)`;
        bannerSub.textContent = `${res.anatomicalWhyFa} — اصلاح: ${res.correctionFa}`;
      }
      return;
    }

    if (stage === 'done') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'رگ‌گیری صفر تا صد کامل شد (درپوش، چسب، تگادرم و باز کردن گارو ✓)';
      bannerSub.textContent = 'می‌توانید با کلیک راست نمای سه‌بعدی پانسمان را بررسی کنید یا گزارش پرستاری را ثبت نمایید.';
    } else if (stage === 'release_tourniquet') {
      banner.className = 'v53-live-banner is-warn';
      bannerTitle.textContent = 'گام آخر: گاروی آبی روی دست را باز کنید!';
      bannerSub.textContent = 'درپوش و چسب آنژیوکت فیکس شدند؛ مستقیماً روی نوار آبی گارو روی بازو کلیک کنید تا باز شود.';
    } else if (stage === 'tape2') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'چسب اول زده شد! اکنون چسب دوم و پانسمان شفاف (Tegaderm) را بکشید';
      bannerSub.textContent = 'با کشیدن عرضی موس یا انگشت روی محل ورود آنژیوکت، چسب کراس و پانسمان شفاف را روی پوست بچسبانید.';
    } else if (stage === 'tape1') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'سر آنژیوکت بسته شد! اکنون چسب آنژیوکت را روی بال‌ها بزنید';
      bannerSub.textContent = 'کلیک چپ را نگه دارید و به‌صورت عرضی روی بال‌های آنژیوکت بکشید تا نوار چسب پارچه‌ای روی پوست بخوابد.';
    } else if (stage === 'cap') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'سوزن فلزی خارج شد! اکنون سر آنژیوکت (درپوش سفید لوئرلاک) را ببندید';
      bannerSub.textContent = 'درپوش سفید کنار هاب را بگیرید و به جلو (سمت هاب) بکشید تا روی رزوه بسته شود و خونریزی متوقف گردد.';
    } else if (stage === 'retract') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'کانولا در رگ مستقر شد! اکنون سوزن فلزی را کاملاً بیرون بکشید';
      bannerSub.textContent = 'چمبر شفاف پرخون را بگیرید و به سمت عقب (راست) بکشید تا سوزن فلزی کاملاً از کانولا جدا شود.';
    } else if (stage === 'cannula') {
      banner.className = 'v53-live-banner is-flash';
      bannerTitle.textContent = 'برگشت خون وریدی (Flashback) دیده شد! اکنون کانولای پلاستیکی را سر دهید';
      bannerSub.textContent = 'با کشیدن هاب رنگی به سمت جلو (چپ)، زاویه خودکار می‌خوابد و غلاف پلاستیکی داخل رگ پیش می‌رود.';
    } else if (live.piercedPosterior) {
      banner.className = 'v53-live-banner is-danger';
      bannerTitle.textContent = 'هشدار بالینی: عبور نوک سوزن از دیواره خلفی رگ (Blown Vein)';
      bannerSub.textContent = `عمق عمودی سوزن (${live.verticalTipDepth}mm) از کف رگ (${live.bottomWallDepth}mm) رد شد. به سمت عقب بکشید.`;
    } else if (state.needleDepthMm > 0.2 && Math.abs(state.lateralAimErrorMm) > 1.8) {
      banner.className = 'v53-live-banner is-danger';
      bannerTitle.textContent = 'ورود سوزن در کنار رگ (خارج از مسیر ورید)';
      bannerSub.textContent = 'سوزن را به سمت عقب بیرون بکشید (0mm) تا دوباره در حالت آزاد دقیقاً روی رگ تراز شوید.';
    } else if (live.willRollAway) {
      banner.className = 'v53-live-banner is-warn';
      bannerTitle.textContent = 'فرار کردن رگ زیر سوزن (Rolling Vein)';
      bannerSub.textContent = 'کشش پوست (Skin Traction) را فعال کنید تا ورید زیر سوزن مهار شود.';
    } else if (live.tooShallow) {
      banner.className = 'v53-live-banner is-warn';
      bannerTitle.textContent = 'زاویه ورود بیش از حد کم است (Shallow Angle)';
      bannerSub.textContent = 'با کلید E یا اسلایدر، زاویه ورود را بین ۱۲° تا ۲۴° افزایش دهید.';
    } else if (stage === 'puncture') {
      banner.className = 'v53-live-banner';
      bannerTitle.textContent = 'در حال فرو کردن سوزن به سمت دیواره رگ...';
      bannerSub.textContent = `عمق فعلی ${live.verticalTipDepth}mm (دیواره رگ در ${live.topWallDepth}mm) — در جهت نوک سوزن به جلو بکشید.`;
    } else {
      const isAligned = Math.abs(state.lateralAimErrorMm) <= 1.2;
      banner.className = isAligned ? 'v53-live-banner' : 'v53-live-banner is-warn';
      bannerTitle.textContent = isAligned
        ? 'حالت آزاد ۱:۱ — نوک آنژیوکت دقیقاً روی رگ است (کلیک و کشیدن به جلو = ورود)'
        : `حالت آزاد ۱:۱ — موس را روی رگ ببرید تا حلقه سبز شود (${state.lateralAimErrorMm}mm)`;
      bannerSub.textContent =
        'بدون نیاز به تغییر مرحله، موس را آزادانه روی پوست حرکت دهید؛ روی هر رگی که حلقه سبز شد کلیک چپ را نگه دارید و به جلو بکشید.';
    }
  }

  function resizeThreeScene() {
    if (!threeCtx) return;
    const mount = document.getElementById('v53CanvasMount');
    if (!mount) return;
    const w = Math.max(280, mount.clientWidth || 700);
    const h = Math.max(260, mount.clientHeight || 400);
    threeCtx.camera.aspect = w / h;
    threeCtx.camera.updateProjectionMatrix();
    threeCtx.renderer.setSize(w, h);
  }

  function pauseSceneLoop() {
    isSceneActive = false;
    if (rafHandle && window.V45ThreeCore) {
      window.V45ThreeCore.cancelScheduledFrame(rafHandle);
      rafHandle = 0;
    }
  }

  function resumeSceneLoop() {
    if (!threeCtx || isSceneActive) return;
    if (window.V45ThreeCore) {
      window.V45ThreeCore.claimActive('iv-game');
    }
    isSceneActive = true;
    lastFrameTime = performance.now();
    scheduleTick();
  }

  function scheduleTick() {
    if (!isSceneActive || !threeCtx || !window.V45ThreeCore) return;
    rafHandle = window.V45ThreeCore.scheduleNextFrame(
      threeCtx.renderer,
      threeCtx.isSoftGl,
      tickScene
    );
  }

  let animFallbackTimer = 0;

  function animateToState(targetProps, durationMs, onComplete) {
    if (animFallbackTimer) {
      clearTimeout(animFallbackTimer);
      animFallbackTimer = 0;
    }
    const startProps = {};
    const keys = Object.keys(targetProps);
    keys.forEach((k) => {
      startProps[k] = Number(state[k]) || 0;
    });
    const dur = Math.max(80, durationMs || 420);
    const tweenObj = {
      startProps,
      targetProps,
      keys,
      startTime: performance.now(),
      durationMs: dur,
      onComplete
    };
    animTween = tweenObj;

    // Guarantee completion even if WebGL scene loop is still initializing or paused
    animFallbackTimer = setTimeout(() => {
      animFallbackTimer = 0;
      if (animTween !== tweenObj) return;
      tweenObj.keys.forEach((k) => {
        state[k] = tweenObj.targetProps[k];
      });
      const doneCb = tweenObj.onComplete;
      animTween = null;
      updateDomControlsFromState();
      syncSceneToState();
      if (typeof doneCb === 'function') doneCb();
    }, dur + 120);
  }

  function tickScene(now) {
    if (!isSceneActive || !threeCtx) return;
    if (typeof now !== 'number' || !Number.isFinite(now)) {
      now = performance.now();
    }
    const rawDt = (now - lastFrameTime) / 1000;
    lastFrameTime = now;
    const dt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0.001), 0.05) : 0.016;

    if (animTween) {
      const elapsed = Math.max(0, now - animTween.startTime);
      const u = Math.min(1, elapsed / animTween.durationMs);
      const ease = 1 - Math.pow(1 - u, 3);
      animTween.keys.forEach((k) => {
        const val =
          animTween.startProps[k] + (animTween.targetProps[k] - animTween.startProps[k]) * ease;
        state[k] =
          k === 'needleDepthMm' || k === 'lateralAimErrorMm'
            ? Number(val.toFixed(1))
            : Math.round(val);
      });
      updateDomControlsFromState();
      syncSceneToState();
      if (u >= 1) {
        const doneCb = animTween.onComplete;
        animTween = null;
        if (typeof doneCb === 'function') doneCb();
      }
    }

    if (threeCtx.isTransitioningCam) {
      const camDt = Number.isFinite(rawDt) ? Math.min(Math.max(rawDt, 0.001), 0.25) : 0.016;
      const alpha = 1 - Math.exp(-9.0 * camDt);
      threeCtx.camera.position.lerp(threeCtx.desiredCamPos, alpha);
      threeCtx.controls.target.lerp(threeCtx.desiredCamTarget, alpha);
      if (
        threeCtx.camera.position.distanceTo(threeCtx.desiredCamPos) < 0.02 &&
        threeCtx.controls.target.distanceTo(threeCtx.desiredCamTarget) < 0.02
      ) {
        threeCtx.camera.position.copy(threeCtx.desiredCamPos);
        threeCtx.controls.target.copy(threeCtx.desiredCamTarget);
        threeCtx.isTransitioningCam = false;
      }
    }

    const scen = Core.getIvScenarioMeta(state.scenarioId);
    if (scen && scen.tremorAmp > 0 && !state.skinTraction) {
      const t = now * 0.009;
      threeCtx.limbGroup.position.z = Math.sin(t * 2.3) * 0.020 * scen.tremorAmp;
      threeCtx.limbGroup.rotation.x = Math.cos(t * 1.9) * 0.009 * scen.tremorAmp;
    } else {
      threeCtx.limbGroup.position.z = 0;
      threeCtx.limbGroup.rotation.x = 0;
    }

    const pulse = 1 + Math.sin(now * 0.0045) * 0.08;
    threeCtx.reticleRing.scale.set(pulse, pulse, 1);
    if (threeCtx.capTargetRing && threeCtx.capTargetRing.visible) {
      threeCtx.capTargetRing.scale.set(pulse, pulse, 1);
    }
    if (threeCtx.tapeGuideMat && threeCtx.tapeGuideMesh && threeCtx.tapeGuideMesh.visible) {
      threeCtx.tapeGuideMat.opacity = 0.24 + Math.sin(now * 0.005) * 0.14;
    }

    // Gradual realistic evaporation of wet alcohol prep specular sheen
    if (state.antisepticPrepped && !state.dressingSecured && state.alcoholWetness > 0.18 && threeCtx.prepDiscMat) {
      state.alcoholWetness = Math.max(0.18, state.alcoholWetness - dt * 0.022);
      threeCtx.prepDiscMat.opacity = Math.max(0.14, state.alcoholWetness * 0.64);
    }

    // Expanding tactile skin-press ripple animation for Palpation Mode
    if (threeCtx.palpationRippleMesh && threeCtx.palpationRippleMat && threeCtx.palpationRippleStart > 0) {
      const elapsedR = (now - threeCtx.palpationRippleStart) / 620;
      if (elapsedR < 1) {
        const sc = 0.65 + elapsedR * 2.8;
        threeCtx.palpationRippleMesh.scale.set(sc, sc, 1);
        threeCtx.palpationRippleMat.opacity = (1 - elapsedR) * 0.85;
      } else {
        threeCtx.palpationRippleMat.opacity = 0;
        threeCtx.palpationRippleStart = 0;
      }
    }

    // Live animated falling saline droplets inside 3D IV Drip Chamber
    if (state.ivDripConnected && threeCtx.ivDripDrops && threeCtx.ivDripDrops.length) {
      const rateSpeeds = [0, 0.55, 1.15, 2.25];
      const speed = rateSpeeds[state.ivDripRateLevel] || 0;
      for (let i = 0; i < threeCtx.ivDripDrops.length; i++) {
        const d = threeCtx.ivDripDrops[i];
        if (speed <= 0) {
          d.visible = i === 0;
          d.position.y = 0.36;
        } else {
          d.visible = true;
          d.userData.phase = (d.userData.phase + dt * speed) % 1;
          const p = d.userData.phase;
          // Gravity-accelerated fall from top nozzle (0.36) into fluid meniscus (-0.12)
          d.position.y = 0.36 - p * p * 0.48;
          d.scale.set(0.82, 1.1 + p * 0.45, 0.82);
        }
      }
    }

    // Emergency Shift live elapsed clock update (lightweight 1Hz DOM sync)
    if (shiftState.active && !shiftState.finished) {
      const sec = Math.max(0, Math.floor((now - shiftState.startedAt) / 1000));
      if (sec !== shiftState._lastTickSec) {
        shiftState._lastTickSec = sec;
        const tEl = document.getElementById('v53ShiftTimer');
        if (tEl) {
          const mm = String(Math.floor(sec / 60)).padStart(2, '0');
          const ss = String(sec % 60).padStart(2, '0');
          tEl.textContent = `${mm}:${ss}`;
        }
      }
    }

    threeCtx.controls.update();
    threeCtx.renderer.render(threeCtx.scene, threeCtx.camera);
    scheduleTick();
  }

  // ==========================================================================
  // 6b. Patient Phenotype, Diagnostic Tools (Vein Finder / Palpation),
  //     Saline Flush + Infiltration, IV Drip Set & Emergency Shift Engine
  // ==========================================================================
  function selectPatientProfile(profileId, opts) {
    const options = opts || {};
    const prof = getPatientProfileMeta(profileId);
    state.patientProfileId = prof.id;
    savePersistedData();
    if (!options.silent) {
      playTactileAudio('click');
      toast(`پروفایل بیمار: ${prof.titleFa} — ${prof.badgeFa || ''}`);
    }
    if (threeCtx && threeCtx.activeSurfaceEntry) {
      threeCtx.activeSurfaceEntry.appliedProfileId = '';
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function setActiveTool(toolId, opts) {
    const options = opts || {};
    const next = toolId === 'vein_finder' || toolId === 'palpate' ? toolId : 'catheter';
    state.activeTool = next;
    if (next !== 'catheter') {
      const anc = getActiveVeinAnchor(state.veinId, state.axialOffsetT);
      if (anc) {
        state.veinFinderWorld = { x: anc.point.x, y: anc.skinY, z: anc.point.z };
      }
    }
    if (!options.silent) {
      playTactileAudio('click');
      if (next === 'vein_finder') {
        toast('رگ‌یاب مادون قرمز (IR) روشن شد — موس را روی پوست بکشید تا رگ‌های عمیق و فرعی نمایان شوند');
      } else if (next === 'palpate') {
        toast('حالت لمس رگ (Palpation) فعال شد — روی پوست کلیک کنید تا قوام رگ و عمق آن را لمس کنید');
      } else {
        toast('ابزار آنژیوکت آزاد فعال شد — آماده رگ‌گیری ۱:۱');
      }
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function performPalpationAtWorld(wx, wy, wz) {
    const prof = getPatientProfileMeta(state.patientProfileId);
    const nearest = findNearestVeinAtWorldXZ(wx, wz);

    // Trigger visual expanding skin-press ripple
    if (threeCtx && threeCtx.palpationRippleMesh && threeCtx.palpationRippleMat) {
      threeCtx.palpationRippleMesh.position.set(wx, wy + 0.018, wz);
      threeCtx.palpationRippleStart = performance.now();
    }

    // On anterior cubital fossa, check proximity to deep brachial artery
    const nearBrachialArtery =
      state.surface === 'anterior' &&
      wx >= -4.2 &&
      wx <= -1.4 &&
      Math.abs(wz - 0.14) <= 0.16 &&
      (!nearest || nearest.distWorld > 0.16);

    if (nearBrachialArtery) {
      playTactileAudio('palpate_artery');
      if (threeCtx && threeCtx.palpationRippleMat) threeCtx.palpationRippleMat.color.setHex(0xef4444);
      state.palpationResult = {
        kind: 'artery',
        labelFa: '⚠️ نبض قوی شریانی (شریان براکیال) لمس شد! این محل برای رگ‌گیری وریدی ممنوع است.',
        veinId: null
      };
    } else if (nearest && nearest.distWorld <= 0.28) {
      const vMeta = Core.getIvVeinMeta(nearest.veinId);
      const effDepth = Number(((vMeta.depthMm || 2.2) + (prof.veinDepthOffsetMm || 0)).toFixed(1));
      const isTight = Boolean(state.tourniquetApplied && !state.tourniquetStrapReleasedVisually);
      const bounceFa =
        prof.id === 'young_athletic'
          ? isTight
            ? 'پر، برجسته و کاملاً فنری (Bouncy)'
            : 'فنری و قابل لمس'
          : prof.id === 'elderly_fragile'
          ? 'سطحی اما لغزنده و غلتان (نیازمند کشش پوست)'
          : prof.id === 'obese_edematous'
          ? 'عمیق در بافت زیرپوستی (قابل لمس با فشار ملایم)'
          : 'باریک و کم‌حجم (گارو را بررسی کنید)';

      state.veinId = nearest.veinId;
      state.axialOffsetT = Number((nearest.t - 0.5).toFixed(3));
      state.lateralAimErrorMm = 0;
      state.freeAimWorld = { x: nearest.x, y: wy, z: nearest.z };

      playTactileAudio('palpate_vein');
      if (threeCtx && threeCtx.palpationRippleMat) threeCtx.palpationRippleMat.color.setHex(0x10b981);
      state.palpationResult = {
        kind: 'vein',
        labelFa: `✓ ورید «${vMeta.shortNameFa}» لمس شد | عمق ~${effDepth}mm | قوام: ${bounceFa}`,
        veinId: nearest.veinId
      };
    } else {
      playTactileAudio('palpate_soft');
      if (threeCtx && threeCtx.palpationRippleMat) threeCtx.palpationRippleMat.color.setHex(0xf59e0b);
      state.palpationResult = {
        kind: 'soft',
        labelFa: 'بافت نرم زیرپوستی — رگی زیر انگشت لمس نشد (کمی اطراف را لمس کنید یا رگ‌یاب IR را روشن کنید)',
        veinId: null
      };
    }

    updateDomControlsFromState();
    syncSceneToState();
  }

  function framePostCareAttachmentCamera(offsetX) {
    if (!threeCtx) return;
    const anc = getActiveVeinAnchor(state.veinId, state.axialOffsetT);
    if (!anc) return;
    const p = anc.point;
    threeCtx.desiredCamTarget.set(p.x + (offsetX || 0.75), anc.skinY + 0.25, p.z);
    threeCtx.desiredCamPos.set(p.x + (offsetX || 0.75) + 1.85, anc.skinY + 1.95, p.z + 2.85);
    threeCtx.isTransitioningCam = true;
  }

  function demonstrateFlushOutcome(outcomeCode) {
    const vein = Core.getIvVeinMeta(state.veinId);
    const angle = Math.round((vein.optimalAngleMin + vein.optimalAngleMax) / 2);
    state.tourniquetApplied = true;
    state.tourniquetReleasedBeforeFlush = true;
    state.tourniquetStrapReleasedVisually = true;
    state.antisepticPrepped = true;
    state.skinTraction = true;
    state.hubStabilized = true;
    state.insertionAngleDeg = angle;
    state.flattenedAngleDeg = 12;
    state.needleDepthMm = computeIdealNeedleDepthMm(state.veinId, state.scenarioId, angle);
    state.catheterAdvancementPct = 100;
    state.styletRetractedPct = 100;
    state.styletRemoved = true;
    state.catheterKinked = outcomeCode === 'mechanical_occlusion';
    state.hitValveZone = false;
    state.lastResult = null;
    state.salineSyringeAttached = true;
    state.salineFlushPct = 0;
    state.salineFlushResult = null;
    state.infiltrationSeverity = 0;
    applyCameraPreset('closeup', false);
    updateDomControlsFromState();
    syncSceneToState();
    performSalineFlush({ forceInfiltration: outcomeCode === 'infiltration' });
  }

  function toggleSalineSyringe() {
    if (!state.styletRemoved) {
      toast('ابتدا سوزن فلزی را خارج کرده و کانولا را در رگ قرار دهید');
      return;
    }
    if (!state.salineSyringeAttached && !state.dressingSecured && !state.hubStabilized) {
      state.salineFlushResult = 'hub_unstabilized';
      updateDomControlsFromState();
      toast('پیش از اتصال سرنگ، هاب آنژیوکت را با دست ثابت کنید یا ابتدا آن را فیکس نمایید.');
      return;
    }
    state.salineSyringeAttached = !state.salineSyringeAttached;
    if (state.salineSyringeAttached) {
      state.ivDripConnected = false;
      state.salineFlushPct = 0;
      state.salineFlushResult = 'idle';
      playTactileAudio('click');
      framePostCareAttachmentCamera(0.95);
      toast('سرنگ ۱۰ میلی‌لیتری نرمال سالین به هاب آنژیوکت وصل شد ✓ دکمه «فلاش سرم» را بزنید');
    } else {
      playTactileAudio('click');
      toast('سرنگ شستشو جدا شد');
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function performSalineFlush(opts) {
    const options = opts || {};
    if (!state.styletRemoved) {
      toast('ابتدا رگ‌گیری و خروج سوزن را تکمیل کنید');
      return;
    }
    const strapTight = Boolean(state.tourniquetApplied && !state.tourniquetStrapReleasedVisually);
    if (strapTight) {
      state.salineFlushResult = 'tourniquet_tight';
      updateDomControlsFromState();
      toast('گارو هنوز بسته است؛ فلاش را شروع نکنید. ابتدا گارو را باز کرده و محل را بررسی کنید.');
      return;
    }
    if (!state.dressingSecured && !state.hubStabilized) {
      state.salineFlushResult = 'hub_unstabilized';
      updateDomControlsFromState();
      toast('هاب هنوز فیکس نیست؛ فلاش را متوقف کنید و پیش از اتصال، هاب را با دست ثابت نگه دارید.');
      return;
    }
    if (!state.salineSyringeAttached) {
      state.salineSyringeAttached = true;
      state.ivDripConnected = false;
      framePostCareAttachmentCamera(0.95);
    }

    // Reset the visual plunger and any prior swelling before classifying this attempt.
    state.salineFlushPct = 0;
    state.infiltrationSeverity = 0;

    const liveAtPuncture = Core.computeLiveFlashbackState(
      Object.assign({}, state, { tourniquetApplied: true })
    );
    const cannulaInLumen =
      liveAtPuncture.inLumenNow &&
      !liveAtPuncture.piercedPosterior &&
      state.catheterAdvancementPct >= 55;
    const placementNow = Core.evaluateVenipunctureAttempt(state);
    const flushResult = Core.evaluateIvFlushAttempt({
      tourniquetTight: strapTight,
      cannulaInLumen,
      piercedPosterior: liveAtPuncture.piercedPosterior,
      catheterAdvancementPct: state.catheterAdvancementPct,
      catheterKinked: Boolean(options.forceOcclusion || state.catheterKinked),
      hitValveZone: state.hitValveZone,
      placementOutcomeCode: placementNow.outcomeCode,
      forceInfiltration: options.forceInfiltration
    });

    animateToState({ salineFlushPct: flushResult.plungerTravelPct }, 520, () => {
      if (flushResult.outcomeCode === 'infiltration') {
        state.salineFlushResult = 'infiltration';
        state.infiltrationSeverity = 0.72;
        playTactileAudio('flush_infil');
        toast(options.forceInfiltration
          ? '⚠️ نمایش آموزشی نشت: محل متورم می‌شود؛ فلاش را متوقف و محل را ارزیابی کنید.'
          : '⚠️ نشانه‌های نشت/نفوذ شبیه‌سازی شد؛ فلاش را متوقف کنید و محل را ارزیابی نمایید.');
      } else if (flushResult.outcomeCode === 'mechanical_occlusion') {
        state.salineFlushResult = 'mechanical_occlusion';
        state.infiltrationSeverity = 0;
        playTactileAudio('fail');
        toast('⛔ مقاومت مکانیکی/تاخوردگی شبیه‌سازی شد؛ فلاش را متوقف کنید و هرگز با فشار بیشتر ادامه ندهید.');
      } else {
        state.salineFlushResult = 'patent';
        state.infiltrationSeverity = 0;
        playTactileAudio('flush_ok');
        if (shiftState.active && !shiftState.finished && state.lastResult && state.lastResult.ok) {
          shiftState.scores[shiftState.currentIdx] = Math.min(
            100,
            (Number(state.lastResult.score) || 0) + 5
          );
          updateShiftBannerDom();
        }
        toast('✅ فلاش با مقاومت کم و بدون تورم شبیه‌سازی شد؛ محل را طبق پروتکل پایش کنید.');
      }
      updateDomControlsFromState();
      syncSceneToState();
    });
  }

  function toggleIvDrip() {
    if (!state.styletRemoved) {
      toast('ابتدا کانولا را در رگ مستقر کرده و سوزن را خارج کنید');
      return;
    }
    state.ivDripConnected = !state.ivDripConnected;
    if (state.ivDripConnected) {
      state.salineSyringeAttached = false;
      state.ivDripRateLevel = state.ivDripRateLevel || 2;
      playTactileAudio('drip');
      framePostCareAttachmentCamera(0.55);
      toast('ست سرم به آنژیوکت متصل شد ✓ جریان قطرات داخل چمبر زنده فعال است');
    } else {
      playTactileAudio('click');
      toast('ست سرم جدا شد');
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function setIvDripRate(level) {
    const lv = Math.max(0, Math.min(3, Number(level) || 0));
    state.ivDripRateLevel = lv;
    if (!state.ivDripConnected && lv > 0 && state.styletRemoved) {
      state.ivDripConnected = true;
      state.salineSyringeAttached = false;
    }
    playTactileAudio(lv > 0 ? 'drip' : 'click');
    updateDomControlsFromState();
    syncSceneToState();
  }

  function updateShiftBannerDom() {
    const banner = document.getElementById('v53ShiftBanner');
    if (!banner) return;
    banner.hidden = !shiftState.active;
    if (!shiftState.active) return;

    const cur = SHIFT_CHALLENGE_PATIENTS[shiftState.currentIdx] || SHIFT_CHALLENGE_PATIENTS[0];
    const titleEl = document.getElementById('v53ShiftTitle');
    const orderEl = document.getElementById('v53ShiftOrder');
    const scoreEl = document.getElementById('v53ShiftScore');
    const nextBtn = document.getElementById('v53ShiftNextBtn');

    if (shiftState.finished) {
      const avg = shiftState.scores.length
        ? Math.round(shiftState.scores.reduce((a, b) => a + b, 0) / shiftState.scores.length)
        : 0;
      if (titleEl) titleEl.textContent = `🏆 پایان شیفت اورژانس! میانگین امتیاز: ${avg}/100`;
      if (orderEl)
        orderEl.textContent = `امتیاز ۴ بیمار: ${shiftState.scores.map((s, i) => `بیمار ${i + 1}: ${s}`).join(' | ')}`;
      if (scoreEl) scoreEl.textContent = `${avg}/100`;
      if (nextBtn) {
        nextBtn.textContent = 'شروع مجدد شیفت';
        nextBtn.disabled = false;
      }
      return;
    }

    if (titleEl) {
      titleEl.textContent = `🚨 شیفت اورژانس — بیمار ${shiftState.currentIdx + 1} از ${SHIFT_CHALLENGE_PATIENTS.length}: ${cur.patientNameFa}`;
    }
    if (orderEl) orderEl.textContent = cur.orderFa;
    const sum = shiftState.scores.reduce((a, b) => a + b, 0);
    if (scoreEl) scoreEl.textContent = `${sum} امتیاز`;
    if (nextBtn) {
      const doneCurrent = shiftState.scores.length > shiftState.currentIdx;
      nextBtn.textContent =
        shiftState.currentIdx >= SHIFT_CHALLENGE_PATIENTS.length - 1 ? 'ثبت نتیجه شیفت' : 'بیمار بعدی ←';
      nextBtn.disabled = !doneCurrent;
    }
  }

  async function loadShiftCase(idx) {
    const c = SHIFT_CHALLENGE_PATIENTS[idx];
    if (!c) return;
    shiftState.currentIdx = idx;
    state.patientProfileId = c.profileId;
    state.scenarioId = c.scenarioId;
    state.gauge = c.recommendedGauge;
    state.activeTool = 'catheter';
    await switchSurface(c.surface, { silent: true, keepGauge: true });
    state.scenarioId = c.scenarioId;
    state.gauge = c.recommendedGauge;
    if (threeCtx && threeCtx.activeSurfaceEntry) {
      threeCtx.activeSurfaceEntry.appliedProfileId = '';
    }
    updateDomControlsFromState();
    syncSceneToState();
    updateShiftBannerDom();
    toast(`بیمار ${idx + 1}: ${c.patientNameFa} — ${c.orderFa}`);
  }

  function startEmergencyShift() {
    shiftState.active = true;
    shiftState.finished = false;
    shiftState.currentIdx = 0;
    shiftState.scores = [];
    shiftState.startedAt = performance.now();
    shiftState._lastTickSec = -1;
    playTactileAudio('step');
    loadShiftCase(0);
  }

  function advanceShiftPatient() {
    if (!shiftState.active) return;
    if (shiftState.finished) {
      startEmergencyShift();
      return;
    }
    if (shiftState.currentIdx + 1 >= SHIFT_CHALLENGE_PATIENTS.length) {
      shiftState.finished = true;
      playTactileAudio('success');
      updateShiftBannerDom();
      toast('🏆 شیفت اورژانس با موفقیت به پایان رسید!');
    } else {
      loadShiftCase(shiftState.currentIdx + 1);
    }
  }

  function stopEmergencyShift() {
    shiftState.active = false;
    shiftState.finished = false;
    updateShiftBannerDom();
    toast('حالت تمرین آزاد فعال شد');
  }

  // ==========================================================================
  // 7. Interactive 8-Step & 4-Phase Clinical Workflow + Evaluation Engine
  // ==========================================================================
  function handleGranularWorkflowStep(stepIdx) {
    playTactileAudio('step');
    const vMeta = Core.getIvVeinMeta(state.veinId);
    const optAngle = Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);

    if (stepIdx === 1) {
      const currentlyTight = state.tourniquetApplied && !state.tourniquetStrapReleasedVisually;
      if (currentlyTight) {
        state.tourniquetStrapReleasedVisually = true;
        toast('گارو از روی دست باز شد ✓');
      } else {
        state.tourniquetApplied = true;
        state.tourniquetStrapReleasedVisually = false;
        toast('گارو بسته شد؛ وریدها متسع شدند');
      }
    } else if (stepIdx === 2) {
      state.antisepticPrepped = true;
      state.skinTraction = true;
      toast('ضدعفونی پوست و کشش پوست (Skin Traction) فعال شدند ✓');
    } else if (stepIdx === 3) {
      state.insertionAngleDeg = optAngle;
      applyCameraPreset('closeup', false);
      toast('موس را روی رگ ببرید تا حلقه سبز شود، سپس کلیک چپ را نگه دارید و به جلو بکشید');
    } else if (stepIdx === 4) {
      toast('پس از دیدن خون در چمبر، هاب رنگی را به جلو (چپ) بکشید تا کانولا وارد رگ شود');
    } else if (stepIdx === 5) {
      toast('چمبر شفاف پرخون را به سمت عقب (راست) بکشید تا سوزن فلزی کاملاً خارج شود');
    } else if (stepIdx === 6) {
      toast('درپوش سفید لوئرلاک را به جلو روی هاب بکشید تا سر آنژیوکت بسته شود');
    } else if (stepIdx === 7) {
      toast('با موس/انگشت عرضی روی بال‌های آنژیوکت بکشید تا چسب اول و پانسمان شفاف زده شوند');
    } else if (stepIdx === 8) {
      state.tourniquetStrapReleasedVisually = true;
      state.tourniquetReleasedBeforeFlush = true;
      updateDomControlsFromState();
      syncSceneToState();
      runCannulationEvaluation({ isGuidedStep4: true });
      return;
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function executeClinicalStep(stepNum, opts) {
    const options = opts || {};
    playTactileAudio('step');
    const vMeta = Core.getIvVeinMeta(state.veinId);
    const optAngle = Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);
    const idealNeedleMm = computeIdealNeedleDepthMm(state.veinId, state.scenarioId, optAngle);

    if (stepNum === 1) {
      resetCurrentAttempt();
      applyCameraPreset('closeup', false);
      return;
    } else if (stepNum === 2) {
      if (options.auto) {
        state.freeAimWorld = null;
        state.lateralAimErrorMm = 0;
        state.insertionAngleDeg = optAngle;
        state.needleDepthMm = idealNeedleMm;
        state.flattenedAngleDeg = 12;
        state.catheterAdvancementPct = 100;
        state.styletRetractedPct = 100;
        state.styletRemoved = true;
      } else {
        applyCameraPreset('closeup', false);
        toast('برای پیشروی کانولا به جلو (چپ) و برای خروج کامل سوزن فلزی به عقب (راست) بکشید');
      }
    } else if (stepNum === 3) {
      if (options.auto) {
        state.styletRemoved = true;
        state.hubCapProgress = 100;
        state.hubCapped = true;
        state.tapeStrip1Progress = 100;
        state.tapeStrip2Progress = 100;
        state.dressingSecured = true;
      } else {
        applyCameraPreset('closeup', false);
        toast(
          !state.styletRemoved
            ? 'ابتدا سوزن فلزی را به عقب بکشید تا خارج شود، سپس درپوش سفید را ببندید و چسب بزنید'
            : !state.hubCapped
            ? 'درپوش سفید را به جلو روی سر آنژیوکت بکشید تا بسته شود'
            : 'با موس/انگشت به‌صورت عرضی روی بال‌های آنژیوکت بکشید تا چسب و پانسمان شفاف زده شود'
        );
      }
    } else if (stepNum === 4) {
      animTween = null;
      if (options.auto) {
        state.tourniquetApplied = true;
        state.tourniquetReleasedBeforeFlush = true;
        state.tourniquetStrapReleasedVisually = true;
        state.freeAimWorld = null;
        state.lateralAimErrorMm = 0;
        state.insertionAngleDeg = optAngle;
        state.needleDepthMm = idealNeedleMm;
        state.flattenedAngleDeg = 12;
        state.catheterAdvancementPct = 100;
        state.styletRetractedPct = 100;
        state.styletRemoved = true;
        state.antisepticPrepped = true;
        state.skinTraction = true;
        state.hubCapProgress = 100;
        state.hubCapped = true;
        state.tapeStrip1Progress = 100;
        state.tapeStrip2Progress = 100;
        state.dressingSecured = true;
      }
      updateDomControlsFromState();
      syncSceneToState();
      runCannulationEvaluation({ isGuidedStep4: true });
      return;
    }
    updateDomControlsFromState();
    syncSceneToState();
  }

  function runCannulationEvaluation(opts) {
    const options = opts || {};
    animTween = null;

    if (
      !options.isPresetDemo &&
      !sessionTrialClaimed &&
      window.V52Billing &&
      typeof window.V52Billing.requireFeature === 'function'
    ) {
      const allowed = window.V52Billing.requireFeature('sim_iv_cannulation');
      if (!allowed) return;
      sessionTrialClaimed = true;
    }

    const res = Core.evaluateVenipunctureAttempt(state);
    state.lastResult = res;

    stats.attempts = (Number(stats.attempts) || 0) + 1;
    if (res.ok) {
      stats.successes = (Number(stats.successes) || 0) + 1;
    } else {
      stats.failureCounts = stats.failureCounts || {};
      stats.failureCounts[res.outcomeCode] =
        (Number(stats.failureCounts[res.outcomeCode]) || 0) + 1;
    }
    if (res.score > (Number(stats.bestScore) || 0)) {
      stats.bestScore = res.score;
    }
    stats.lastGauge = res.gauge;
    savePersistedData();

    playTactileAudio(res.ok ? 'success' : 'fail');

    // Record Emergency Shift patient score if shift challenge is active
    if (shiftState.active && !shiftState.finished && !options.isPresetDemo) {
      const flushBonus = state.salineFlushResult === 'patent' ? 5 : 0;
      const finalPts = Math.min(100, (Number(res.score) || 0) + flushBonus);
      shiftState.scores[shiftState.currentIdx] = finalPts;
      updateShiftBannerDom();
    }

    updateDomControlsFromState();
    syncSceneToState();
    renderDebriefCard();
    updateTopBarMetrics();

    try {
      window.postMessage(
        {
          type: 'IV_GAME_RESULT',
          payload: {
            timestamp: Date.now(),
            specialtyId:
              window.V46Specialties && window.V46Specialties.getActiveId
                ? window.V46Specialties.getActiveId()
                : 'cardio',
            ...res
          }
        },
        '*'
      );
    } catch (e) {}
  }

  function injectPresetFailureDemo(modeCode) {
    animTween = null;
    const isAnt = state.surface === 'anterior';
    const defaultVein = isAnt ? 'median_cubital' : 'dorsal_arch_radial';
    const defaultScen = isAnt ? 'anterior_emergency_cubital' : 'dorsal_elderly_rolling';
    const defaultGauge = isAnt ? '20G' : '22G';

    state.scenarioId = defaultScen;
    state.veinId = defaultVein;
    state.gauge = defaultGauge;
    state.tourniquetApplied = true;
    state.tourniquetReleasedBeforeFlush = true;
    state.tourniquetStrapReleasedVisually = true;
    state.manualCannulaOverride = true;
    state.antisepticPrepped = true;
    state.skinTraction = true;
    state.freeAimWorld = null;
    state.lateralAimErrorMm = 0;
    state.axialOffsetT = 0;
    state.hitValveZone = false;
    state.catheterAdvancementPct = 100;
    state.styletRetractedPct = 100;
    state.styletRemoved = false;
    state.catheterKinked = false;
    state.salineSyringeAttached = false;
    state.salineFlushPct = 0;
    state.salineFlushResult = null;
    state.infiltrationSeverity = 0;
    state.hubCapProgress = 0;
    state.hubCapped = false;
    state.tapeStrip1Progress = 0;
    state.tapeStrip2Progress = 0;
    state.dressingSecured = false;
    state.insertionAngleDeg = 18;
    state.flattenedAngleDeg = 12;
    state.needleDepthMm = computeIdealNeedleDepthMm(defaultVein, defaultScen, 18);

    if (modeCode === 'mechanical_occlusion') {
      demonstrateFlushOutcome('mechanical_occlusion');
      return;
    }

    if (modeCode === 'success') {
      // Full realistic completed venipuncture: needle removed, Luer cap screwed on, both surgical tapes & Tegaderm applied!
      state.styletRemoved = true;
      state.hubCapProgress = 100;
      state.hubCapped = true;
      state.tapeStrip1Progress = 100;
      state.tapeStrip2Progress = 100;
      state.dressingSecured = true;
    } else if (modeCode === 'shallow_angle') {
      state.insertionAngleDeg = 6;
      state.needleDepthMm = 3.2;
      state.catheterAdvancementPct = 20;
      state.styletRetractedPct = 0;
    } else if (modeCode === 'steep_angle') {
      state.insertionAngleDeg = 42;
      state.needleDepthMm = 5.5;
    } else if (modeCode === 'rolling_vein') {
      state.veinId = isAnt ? 'volar_wrist_radial' : 'metacarpal_2';
      state.gauge = '22G';
      state.scenarioId = isAnt ? 'anterior_low_volume_forearm' : 'dorsal_elderly_rolling';
      state.skinTraction = false;
      state.needleDepthMm = 3.8;
      state.catheterAdvancementPct = 15;
    } else if (modeCode === 'blown_vein') {
      state.insertionAngleDeg = 26;
      state.needleDepthMm = 10.5;
    } else if (modeCode === 'stylet_misuse') {
      state.styletRetractedPct = 10;
      state.catheterAdvancementPct = 85;
    } else if (modeCode === 'valve_resistance') {
      state.veinId = isAnt ? 'basilic_anterior' : 'accessory_cephalic';
      state.flattenedAngleDeg = 29;
      state.hitValveZone = true;
    } else if (modeCode === 'hematoma_infiltration') {
      state.lateralAimErrorMm = 3.8;
      state.tourniquetReleasedBeforeFlush = false;
      state.tourniquetStrapReleasedVisually = false;
    } else if (modeCode === 'tourniquet_or_gauge_error') {
      state.tourniquetReleasedBeforeFlush = false;
      state.tourniquetStrapReleasedVisually = false;
    }

    const scenSel = document.getElementById('v53ScenarioSelect');
    if (scenSel) scenSel.value = state.scenarioId;

    applyCameraPreset('closeup', false);
    updateDomControlsFromState();
    syncSceneToState();
    runCannulationEvaluation({ isPresetDemo: true });
  }

  function resetCurrentAttempt() {
    animTween = null;
    Object.assign(state, getFreshAttemptDefaults());
    const vMeta = Core.getIvVeinMeta(state.veinId);
    state.insertionAngleDeg = Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);
    updateDomControlsFromState();
    syncSceneToState();
    renderDebriefCard();
    toast('صحنه ریست شد؛ آنژیوکت آماده هدف‌گیری آزاد چپ و راست و فرو کردن دستی است');
  }

  function appendResultToNursingChart() {
    const res = state.lastResult || Core.evaluateVenipunctureAttempt(state);
    const noteText = res.nursingNoteFa;

    const nowTime =
      typeof window.getCurrentHHMM === 'function'
        ? window.getCurrentHHMM()
        : new Date().toTimeString().slice(0, 5);
    const nowDate = typeof window.getShamsiToday === 'function' ? window.getShamsiToday() : '';
    const shName =
      typeof window.getAutoShiftName === 'function' ? window.getAutoShiftName() : 'صبح';
    const shCode = typeof window.shiftToLetter === 'function' ? window.shiftToLetter(shName) : 'D';

    let inserted = false;
    if (typeof window.appendEntryToChart === 'function') {
      try {
        window.appendEntryToChart({
          id: 'iv3d_' + Date.now(),
          stage: 'dur',
          stageLabel: 'تعبیه لاین وریدی محیطی (PIV ' + res.gauge + ')',
          date: nowDate,
          time: nowTime,
          shiftCode: shCode,
          shiftName: shName,
          procedures: [{ time: nowTime, text: `IV Cannulation ${res.gauge} (${res.veinShortFa})` }],
          observation: noteText,
          text: ''
        });
        inserted = true;
      } catch (e) {}
    }

    if (typeof window.repAddCustomProcedure === 'function') {
      try {
        window.repAddCustomProcedure(
          `IV Line ${res.gauge} — ${res.veinShortFa}`,
          nowTime,
          true,
          false
        );
      } catch (e) {}
    }

    if (
      !inserted &&
      window.V46Workspaces &&
      typeof window.V46Workspaces.insertIntoNursingReport === 'function'
    ) {
      window.V46Workspaces.insertIntoNursingReport(noteText);
      return;
    }

    toast('گزارش رگ‌گیری سه‌بعدی در برگه گزارش پرستاری ثبت شد');
    if (typeof window.switchTab === 'function') {
      window.switchTab('report');
    }
  }

  // ==========================================================================
  // 8. DOM Rendering & Dynamic Surface Controls Sync
  // ==========================================================================
  function updateTopBarMetrics() {
    const mGauge = document.getElementById('v53MetricGauge');
    const mVein = document.getElementById('v53MetricVein');
    const mScore = document.getElementById('v53MetricScore');
    const gMeta = Core.getIvGaugeMeta(state.gauge);
    const vMeta = Core.getIvVeinMeta(state.veinId);

    if (mVein && vMeta) {
      mVein.textContent = vMeta.shortNameFa;
    }
    if (mGauge && gMeta) {
      mGauge.textContent = `${gMeta.gauge} (${gMeta.flowRateMlMin} mL/m)`;
      mGauge.style.color = gMeta.hex;
    }
    if (mScore) {
      const rate = stats.attempts > 0 ? Math.round((stats.successes / stats.attempts) * 100) : null;
      mScore.textContent = `${stats.bestScore || 0}/100 (${rate === null ? '—' : rate + '%'})`;
    }
  }

  function rebuildSurfaceControlsDom() {
    const surfMeta = getSurfaceMeta(state.surface);
    const surfSub = document.getElementById('v53SurfaceSubtitle');
    if (surfSub) surfSub.textContent = surfMeta.subtitleFa;

    document.querySelectorAll('[data-v53-surface]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-surface') === state.surface);
    });

    // Rebuild Scenarios Dropdown for active surface
    const scenSel = document.getElementById('v53ScenarioSelect');
    if (scenSel) {
      const scenarios = getScenariosForSurface(state.surface);
      scenSel.innerHTML = scenarios
        .map(
          (sc) =>
            `<option value="${esc(sc.id)}"${sc.id === state.scenarioId ? ' selected' : ''}>${esc(sc.titleFa)} [${esc(sc.difficultyFa)}]</option>`
        )
        .join('');
    }

    // Rebuild Selectable Veins Grid for active surface (highlighting primary trunks & secondary tributaries)
    const veinList = document.getElementById('v53VeinChoiceList');
    if (veinList) {
      const veins = getSelectableVeinsForSurface(state.surface);
      veinList.innerHTML = veins
        .map(
          (v) => `
          <button type="button" class="v53-choice-btn${v.isSecondary ? ' is-secondary-vein' : ''}${v.id === state.veinId ? ' active' : ''}" data-v53-vein="${esc(v.id)}">
            <span>${esc(v.shortNameFa)}${v.isSecondary ? ' <em style="font-style:normal;font-size:0.62rem;color:#38bdf8;">(فرعی)</em>' : ''}</span>
            <small>Ø ${v.diameterMm}mm • عمق ${v.depthMm}mm • ${esc(v.recommendedGauges.join('/'))}</small>
          </button>`
        )
        .join('');

      veinList.querySelectorAll('[data-v53-vein]').forEach((btn) => {
        btn.onclick = () => {
          const vId = btn.getAttribute('data-v53-vein');
          if (!vId) return;
          animTween = null;
          state.veinId = vId;
          state.freeAimWorld = null;
          state.lateralAimErrorMm = 0;
          state.axialOffsetT = 0;
          state.lastResult = null;
          const vMeta = Core.getIvVeinMeta(vId);
          state.insertionAngleDeg = Math.round((vMeta.optimalAngleMin + vMeta.optimalAngleMax) / 2);
          playTactileAudio('click');
          applyCameraPreset('closeup', false);
          updateDomControlsFromState();
          renderDebriefCard();
          syncSceneToState();
          savePersistedData();
        };
      });
    }
  }

  function updateDomControlsFromState() {
    updateTopBarMetrics();

    const setSlider = (id, val, lblId, suffix) => {
      const el = document.getElementById(id);
      if (el) el.value = String(val);
      const lbl = document.getElementById(lblId);
      if (lbl) lbl.textContent = val + (suffix || '');
    };

    setSlider('v53LateralSlider', state.lateralAimErrorMm, 'v53LateralVal', ' mm');
    setSlider('v53AngleSlider', state.insertionAngleDeg, 'v53AngleVal', '°');
    setSlider('v53DepthSlider', state.needleDepthMm, 'v53DepthVal', ' mm');
    setSlider('v53FlatAngleSlider', state.flattenedAngleDeg, 'v53FlatAngleVal', '°');
    setSlider('v53CatheterSlideSlider', state.catheterAdvancementPct, 'v53CatheterSlideVal', '%');
    setSlider('v53StyletRetractSlider', state.styletRetractedPct, 'v53StyletRetractVal', '%');
    setSlider('v53OpacitySlider', Math.round(state.skinOpacity * 100), 'v53OpacityVal', '%');

    document.querySelectorAll('[data-v53-surface]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-surface') === state.surface);
    });
    document.querySelectorAll('[data-v53-vein]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-vein') === state.veinId);
    });
    document.querySelectorAll('[data-v53-gauge]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-gauge') === state.gauge);
    });
    document.querySelectorAll('[data-v53-phase]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-phase') === state.touchPhase);
    });

    const syncToggle = (id, active, onTxt, offTxt) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.classList.toggle('is-on', Boolean(active));
      const st = btn.querySelector('.v53-toggle-state');
      if (st) st.textContent = active ? onTxt || 'فعال' : offTxt || 'غیرفعال';
    };

    syncToggle(
      'v53ToggleTourniquet',
      state.tourniquetApplied && !state.tourniquetStrapReleasedVisually,
      'بسته (متسع)',
      'باز'
    );
    syncToggle('v53ToggleAntiseptic', state.antisepticPrepped, 'ضدعفونی شد', 'انجام نشده');
    syncToggle('v53ToggleTraction', state.skinTraction, 'مهار شست فعال', 'بدون کشش');
    const hubStabilizationBtn = document.getElementById('v53ToggleHubStabilization');
    if (hubStabilizationBtn) {
      const hubStabilized = state.hubStabilized && !state.dressingSecured;
      hubStabilizationBtn.classList.toggle('active', hubStabilized);
      hubStabilizationBtn.disabled = !state.styletRemoved || state.dressingSecured;
      hubStabilizationBtn.textContent = hubStabilized
        ? 'برداشتن تثبیت هاب ✓'
        : 'تثبیت دستی هاب';
    }
    syncToggle('v53ToggleXray', state.xrayMode, 'X-Ray فعال', 'نمای طبیعی');
    syncToggle(
      'v53ToggleReleaseTourniquet',
      state.tourniquetReleasedBeforeFlush,
      'باز می‌شود ✓',
      'فراموش‌شده (بسته)'
    );

    const guidedBtn = document.getElementById('v53ModeGuidedBtn');
    const examBtn = document.getElementById('v53ModeExamBtn');
    if (guidedBtn && examBtn) {
      guidedBtn.classList.toggle('active', state.mode === 'guided');
      examBtn.classList.toggle('active', state.mode === 'exam');
    }

    document.querySelectorAll('[data-v53-profile]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-profile') === state.patientProfileId);
    });
    document.querySelectorAll('[data-v53-tool]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-v53-tool') === state.activeTool);
    });
    document.querySelectorAll('[data-v53-drip-rate]').forEach((btn) => {
      const lv = Number(btn.getAttribute('data-v53-drip-rate'));
      btn.classList.toggle('active', state.ivDripConnected && state.ivDripRateLevel === lv);
    });

    // Sync Palpation / Vein Finder live readout strip
    const palpEl = document.getElementById('v53PalpReadout');
    if (palpEl) {
      palpEl.classList.remove('is-vein', 'is-artery');
      if (state.activeTool === 'vein_finder') {
        palpEl.textContent = 'رگ‌یاب مادون قرمز (IR) روشن است — موس را روی پوست بکشید تا رگ‌های پنهان و فرعی سبز شوند';
        palpEl.classList.add('is-vein');
      } else if (state.palpationResult && state.palpationResult.labelFa) {
        palpEl.textContent = state.palpationResult.labelFa;
        if (state.palpationResult.kind === 'vein') palpEl.classList.add('is-vein');
        if (state.palpationResult.kind === 'artery') palpEl.classList.add('is-artery');
      } else if (state.activeTool === 'palpate') {
        palpEl.textContent = 'روی پوست دست کلیک کنید تا قوام ورید، عمق و نبود نبض شریانی را لمس کنید';
      } else {
        const prof = getPatientProfileMeta(state.patientProfileId);
        palpEl.textContent = `بیمار فعال: ${prof.titleFa} — ${prof.badgeFa || ''}`;
      }
    }

    // Sync Post-Cannulation Saline Flush & IV Drip Controls
    const attachSyrBtn = document.getElementById('v53AttachSyringeBtn');
    const pushFlushBtn = document.getElementById('v53PushFlushBtn');
    const flushStatusEl = document.getElementById('v53FlushStatus');
    const connectDripBtn = document.getElementById('v53ConnectDripBtn');
    const dripStatusEl = document.getElementById('v53DripStatus');

    if (attachSyrBtn) {
      attachSyrBtn.classList.toggle('active', Boolean(state.salineSyringeAttached));
      attachSyrBtn.textContent = state.salineSyringeAttached ? 'جدا کردن سرنگ' : 'وصل سرنگ ۱۰mL';
    }
    if (pushFlushBtn) {
      pushFlushBtn.classList.toggle('is-ok', state.salineFlushResult === 'patent');
      pushFlushBtn.classList.toggle(
        'is-danger',
        state.salineFlushResult === 'infiltration' || state.salineFlushResult === 'mechanical_occlusion'
      );
    }
    const flushCard = pushFlushBtn && pushFlushBtn.closest('.v53-post-card');
    if (flushCard) {
      flushCard.classList.toggle('is-ok', state.salineFlushResult === 'patent');
      flushCard.classList.toggle(
        'is-warn',
        state.salineFlushResult === 'infiltration' ||
          state.salineFlushResult === 'mechanical_occlusion' ||
          state.salineFlushResult === 'tourniquet_tight' ||
          state.salineFlushResult === 'hub_unstabilized'
      );
    }
    if (flushStatusEl) {
      if (state.salineFlushResult === 'patent') {
        flushStatusEl.textContent = 'باز و بدون تورم (Patent ✓)';
        flushStatusEl.style.color = '#34d399';
      } else if (state.salineFlushResult === 'infiltration') {
        flushStatusEl.textContent = '⚠️ تورم/نشت (Infiltration)';
        flushStatusEl.style.color = '#f87171';
      } else if (state.salineFlushResult === 'mechanical_occlusion') {
        flushStatusEl.textContent = '⛔ انسداد مکانیکی — توقف فلاش';
        flushStatusEl.style.color = '#fb923c';
      } else if (state.salineFlushResult === 'tourniquet_tight') {
        flushStatusEl.textContent = 'گارو بسته است — فلاش متوقف';
        flushStatusEl.style.color = '#fb923c';
      } else if (state.salineFlushResult === 'hub_unstabilized') {
        flushStatusEl.textContent = 'هاب ثابت نیست — اتصال/فلاش متوقف';
        flushStatusEl.style.color = '#fb923c';
      } else if (state.salineSyringeAttached) {
        flushStatusEl.textContent = 'سرنگ متصل است — آماده فلاش';
        flushStatusEl.style.color = '#38bdf8';
      } else {
        flushStatusEl.textContent = state.styletRemoved ? 'آماده اتصال سرنگ' : 'پس از خروج سوزن';
        flushStatusEl.style.color = '';
      }
    }
    if (connectDripBtn) {
      connectDripBtn.classList.toggle('active', Boolean(state.ivDripConnected));
      connectDripBtn.textContent = state.ivDripConnected ? 'قطع ست سرم' : 'اتصال ست سرم';
    }
    if (dripStatusEl) {
      const rateLabels = ['بسته (0 gtt/m)', 'آهسته (20 gtt/m)', 'استاندارد (45 gtt/m)', 'سریع (90 gtt/m)'];
      dripStatusEl.textContent = state.ivDripConnected
        ? `جریان فعال: ${rateLabels[state.ivDripRateLevel] || rateLabels[2]}`
        : state.styletRemoved
        ? 'آماده اتصال ست سرم'
        : 'پس از فیکس آنژیوکت';
      dripStatusEl.style.color = state.ivDripConnected ? '#38bdf8' : '';
    }

    const veinCautionEl = document.getElementById('v53VeinCautionNote');
    if (veinCautionEl) {
      const vMeta = Core.getIvVeinMeta(state.veinId);
      veinCautionEl.innerHTML = `<strong>نکته آناتومیک ${esc(vMeta.shortNameFa)}:</strong> ${esc(vMeta.cautionFa)} (زاویه استاندارد: ${vMeta.optimalAngleMin}° تا ${vMeta.optimalAngleMax}°)`;
    }

    const scenDescEl = document.getElementById('v53ScenarioDesc');
    if (scenDescEl) {
      const sc = Core.getIvScenarioMeta(state.scenarioId);
      scenDescEl.textContent = sc ? sc.descFa : '';
    }

    updateShiftBannerDom();
  }

  function renderDebriefCard() {
    const holder = document.getElementById('v53DebriefHolder');
    if (!holder) return;
    const res = state.lastResult;
    if (!res) {
      holder.innerHTML = '';
      return;
    }

    holder.innerHTML = `
      <div class="v53-debrief-card${res.ok ? '' : ' is-fail'}">
        <div class="v53-debrief-head">
          <h3 class="v53-debrief-title">${res.ok ? '✅' : '⚠️'} ${esc(res.titleFa)}</h3>
          <span class="v53-score-badge" style="color:${res.ok ? '#34d399' : '#f87171'};">امتیاز بالینی: ${res.score} / 100</span>
        </div>
        <div class="v53-debrief-grid">
          <div class="v53-debrief-box">
            <strong>تحلیل آناتومیک و فیزیک بالینی</strong>
            ${esc(res.anatomicalWhyFa)}
          </div>
          <div class="v53-debrief-box">
            <strong>نقطه خطا / وضعیت تکنیک</strong>
            ${esc(res.wrongStepFa)}
          </div>
          <div class="v53-debrief-box">
            <strong>راهکار اصلاحی استاندارد پرستاری</strong>
            ${esc(res.correctionFa)}
          </div>
        </div>
        <div class="v53-debrief-box" style="margin-bottom:10px;">
          <strong>پیش‌نویس آماده ثبت در گزارش پرستاری (Nurse's Note)</strong>
          ${esc(res.nursingNoteFa)}
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;">
          <button type="button" class="v53-btn is-primary" id="v53InsertNoteBtn">ثبت خودکار در گزارش پرستاری</button>
          <button type="button" class="v53-btn is-accent" id="v53RetryAttemptBtn">تلاش مجدد (ریست)</button>
        </div>
      </div>
    `;

    const insBtn = document.getElementById('v53InsertNoteBtn');
    if (insBtn) insBtn.onclick = appendResultToNursingChart;
    const retryBtn = document.getElementById('v53RetryAttemptBtn');
    if (retryBtn) retryBtn.onclick = resetCurrentAttempt;
  }

  function renderStudioDom() {
    const root = ensureTabContainer();
    const surfMeta = getSurfaceMeta(state.surface);
    const gaugeBtnsHtml = GAUGES.map(
      (g) => `
      <button type="button" class="v53-choice-btn${g.gauge === state.gauge ? ' active' : ''}" data-v53-gauge="${esc(g.gauge)}">
        <span><span class="v53-gauge-swatch" style="background:${esc(g.hex)};"></span>${esc(g.gauge)} — ${esc(g.colorNameFa)}</span>
        <small>دبی ${g.flowRateMlMin} mL/min • Ø ${g.outerDiameterMm}mm</small>
      </button>`
    ).join('');

    root.innerHTML = `
      <div class="v53-iv-shell">
        <!-- 1. Compact Telemetry & Mode Header -->
        <div class="v53-status-strip">
          <div class="v53-strip-brand">
            <div class="v53-mode-switch">
              <button type="button" class="v53-mode-btn${state.mode === 'guided' ? ' active' : ''}" id="v53ModeGuidedBtn">آموزش هدایت‌شده</button>
              <button type="button" class="v53-mode-btn is-exam${state.mode === 'exam' ? ' active' : ''}" id="v53ModeExamBtn">آزمون شیفت</button>
            </div>
            <button type="button" class="v53-btn" id="v53QuickResetTopBtn" style="min-height:30px;padding:0 10px;font-size:0.74rem;">ریست صحنه</button>
          </div>

          <div class="v53-hud-metrics">
            <div class="v53-metric-box">
              <span class="v53-metric-lbl">ورید هدف:</span>
              <span class="v53-metric-val" id="v53MetricVein" style="direction:rtl;">—</span>
            </div>
            <div class="v53-metric-box">
              <span class="v53-metric-lbl">آنژیوکت:</span>
              <span class="v53-metric-val" id="v53MetricGauge">—</span>
            </div>
            <div class="v53-metric-box">
              <span class="v53-metric-lbl">Flashback:</span>
              <span class="v53-metric-val is-ready" id="v53HudFlashback">آماده ورود (0%)</span>
            </div>
            <div class="v53-metric-box">
              <span class="v53-metric-lbl">مهارت:</span>
              <span class="v53-metric-val" id="v53MetricScore">0/100</span>
            </div>
          </div>
        </div>

        <!-- 1b. Dual-Surface Anatomical Switcher (Posterior Dorsal vs Anterior Palmar/Antecubital) -->
        <div class="v53-surface-bar">
          <div class="v53-surface-switch" role="tablist" aria-label="انتخاب نمای آناتومیک اندام">
            <button type="button" class="v53-surface-btn${state.surface === 'dorsal' ? ' active' : ''}" data-v53-surface="dorsal" id="v53SurfaceDorsalBtn">
              نمای خلفی (پشت دست)
            </button>
            <button type="button" class="v53-surface-btn${state.surface === 'anterior' ? ' active' : ''}" data-v53-surface="anterior" id="v53SurfaceAnteriorBtn">
              نمای قدامی (گودی آرنج و ساعد)
            </button>
          </div>
          <div class="v53-surface-sub" id="v53SurfaceSubtitle">${esc(surfMeta.subtitleFa)}</div>
        </div>

        <!-- 1b2. Patient Anatomy Phenotypes (4 Distinct Body/Skin/Vein Profiles) + Emergency Shift Challenge -->
        <div class="v53-patient-strip" aria-label="پروفایل آناتومیک بیمار و چالش شیفت اورژانس">
          ${PATIENT_PROFILES.map(
            (p) => `
            <button type="button" class="v53-patient-btn${p.id === state.patientProfileId ? ' active' : ''}" data-v53-profile="${esc(p.id)}">
              <span>${esc(p.titleFa)}</span>
              <small>${esc(p.badgeFa)}</small>
            </button>`
          ).join('')}
          <button type="button" class="v53-shift-start-btn" id="v53ShiftStartBtn">🚨 چالش شیفت اورژانس (۴ بیمار)</button>
        </div>

        <!-- 1b3. Emergency Shift Live Banner (Hidden until shift challenge starts) -->
        <div class="v53-shift-banner" id="v53ShiftBanner" hidden>
          <div>
            <div class="v53-shift-title" id="v53ShiftTitle">شیفت اورژانس</div>
            <div class="v53-shift-order" id="v53ShiftOrder">—</div>
          </div>
          <div class="v53-shift-meta">
            <span class="v53-shift-timer" id="v53ShiftTimer">00:00</span>
            <span class="v53-shift-timer" id="v53ShiftScore">0 امتیاز</span>
            <button type="button" class="v53-btn is-primary" id="v53ShiftNextBtn" style="min-height:30px;padding:0 10px;font-size:0.74rem;" disabled>بیمار بعدی ←</button>
            <button type="button" class="v53-btn" id="v53ShiftStopBtn" style="min-height:30px;padding:0 9px;font-size:0.72rem;">خروج</button>
          </div>
        </div>

        <!-- 1c. 8-Step Interactive Clinical Checklist (Live Continuous 0-to-100 Progress) -->
        <div class="v53-workflow8-strip" aria-label="چک‌لیست ۸ مرحله‌ای رگ‌گیری استاندارد">
          <button type="button" class="v53-wf-item" id="v53WfStep1" data-v53-wf="1"><span class="v53-wf-num">۱</span><span>گارو</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep2" data-v53-wf="2"><span class="v53-wf-num">۲</span><span>ضدعفونی و کشش</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep3" data-v53-wf="3"><span class="v53-wf-num">۳</span><span>ورود و Flashback</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep4" data-v53-wf="4"><span class="v53-wf-num">۴</span><span>پیشروی کانولا</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep5" data-v53-wf="5"><span class="v53-wf-num">۵</span><span>خروج سوزن</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep6" data-v53-wf="6"><span class="v53-wf-num">۶</span><span>بستن درپوش</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep7" data-v53-wf="7"><span class="v53-wf-num">۷</span><span>چسب آنژیوکت</span></button>
          <button type="button" class="v53-wf-item" id="v53WfStep8" data-v53-wf="8"><span class="v53-wf-num">۸</span><span>باز کردن گارو</span></button>
        </div>

        <!-- 2. Two-Column Clinical Cockpit (100% Unobstructed 3D Stage + Side Monitor & Controls) -->
        <div class="v53-cockpit-grid">
          <div class="v53-stage-column">
            <!-- Diagnostic & Procedural Tool Selector (Outside 3D Viewport — Zero Canvas Obstruction!) -->
            <div class="v53-tool-strip" aria-label="ابزارهای بالینی رگ‌گیری و تشخیص">
              <button type="button" class="v53-tool-btn active" data-v53-tool="catheter" id="v53ToolCatheterBtn">💉 آنژیوکت آزاد ۱:۱</button>
              <button type="button" class="v53-tool-btn is-palp" data-v53-tool="palpate" id="v53ToolPalpateBtn">👆 لمس رگ (Palpation)</button>
              <button type="button" class="v53-tool-btn is-vf" data-v53-tool="vein_finder" id="v53ToolVeinFinderBtn">🔦 رگ‌یاب مادون قرمز (IR)</button>
              <div class="v53-palp-readout" id="v53PalpReadout">بیمار فعال آماده بررسی و رگ‌گیری است</div>
            </div>

            <div class="v53-stage-wrap">
              <div class="v53-canvas-mount" id="v53CanvasMount"></div>
              <div class="v53-glb-loader-badge" id="v53GlbLoaderBadge">در حال بارگذاری مدل سه‌بعدی...</div>

              <!-- Slim Top Edge Controls ONLY (Zero center obstruction!) -->
              <div class="v53-stage-hud-top">
                <div class="v53-cam-bar">
                  <button type="button" class="v53-cam-btn active" data-v53-cam="overview">نمای کامل</button>
                  <button type="button" class="v53-cam-btn" data-v53-cam="closeup">نمای نزدیک رگ</button>
                  <button type="button" class="v53-cam-btn" data-v53-cam="side">نمای جانبی زاویه</button>
                  <button type="button" class="v53-cam-btn" data-v53-cam="xray">X-Ray عروقی</button>
                </div>

                <div class="v53-phase-pill-bar" aria-label="وضعیت پیوسته رگ‌گیری">
                  <span class="v53-phase-pill active" data-v53-phase="aim">آزاد (موس)</span>
                  <span class="v53-phase-pill" data-v53-phase="puncture">ورود</span>
                  <span class="v53-phase-pill" data-v53-phase="cannula">کانولا</span>
                  <span class="v53-phase-pill" data-v53-phase="retract">خروج سوزن</span>
                  <span class="v53-phase-pill" data-v53-phase="cap">درپوش</span>
                  <span class="v53-phase-pill" data-v53-phase="tape">چسب</span>
                </div>
              </div>

              <div class="v53-stage-micro-hint" id="v53StageMicroHint">
                حالت آزاد ۱:۱: موس را روی پوست حرکت دهید — کلیک و کشیدن به جلو برای ورود | چرخش دوربین: کلیک راست
              </div>
            </div>

            <!-- Live 4-Stage Continuous Procedure Tracker directly beneath 3D Viewport -->
            <div class="v53-step-bar">
              <button type="button" class="v53-step-btn is-current" id="v53Step1Btn">
                <div class="v53-step-top"><span>۱. حرکت آزاد و ورود به رگ</span><span class="v53-step-badge">آزاد با موس</span></div>
                <span class="v53-step-sub">موس را روی رگ ببرید تا سبز شود، کلیک چپ را نگه دارید و به جلو بکشید</span>
              </button>
              <button type="button" class="v53-step-btn" id="v53Step2Btn">
                <div class="v53-step-top"><span>۲. سر دادن کانولا و خروج سوزن</span><span class="v53-step-badge">جلو -> عقب</span></div>
                <span class="v53-step-sub">پس از Flashback هاب را به جلو بکشید، سپس چمبر خون را به عقب بکشید تا سوزن جدا شود</span>
              </button>
              <button type="button" class="v53-step-btn" id="v53Step3Btn">
                <div class="v53-step-top"><span>۳. بستن درپوش و چسب آنژیوکت</span><span class="v53-step-badge">درپوش و چسب</span></div>
                <span class="v53-step-sub">درپوش سفید را روی سر آنژیوکت بکشید، سپس دو بار عرضی روی بال‌ها بکشید تا چسب و تگادرم بخوابد</span>
              </button>
              <button type="button" class="v53-step-btn" id="v53Step4Btn">
                <div class="v53-step-top"><span>۴. باز کردن گارو و ثبت نهایی</span><span class="v53-step-badge">باز کردن گارو</span></div>
                <span class="v53-step-sub">روی گاروی آبی روی دست کلیک کنید تا باز شود و نمره بالینی ثبت گردد</span>
              </button>
            </div>

            <!-- Post-Cannulation Clinical Care: 3D Saline Flush Patency Test & Live IV Drip Infusion Set -->
            <div class="v53-post-care-bar">
              <div class="v53-post-card">
                <div class="v53-post-head">
                  <span>تست شستشو با سرنگ سرم (Saline Flush)</span>
                  <span id="v53FlushStatus">پس از خروج سوزن</span>
                </div>
                <div class="v53-post-actions">
                  <button type="button" class="v53-mini-btn" id="v53ToggleHubStabilization">تثبیت دستی هاب</button>
                  <button type="button" class="v53-mini-btn" id="v53AttachSyringeBtn">وصل سرنگ ۱۰mL</button>
                  <button type="button" class="v53-mini-btn" id="v53PushFlushBtn">فلاش ۳–۵ mL (تست باز بودن)</button>
                  <button type="button" class="v53-mini-btn" id="v53TestInfilBtn" title="شبیه‌سازی آموزشی نشت و تورم زیرپوستی در صورت خطای رگ‌گیری">دمو نشت/تورم</button>
                  <button type="button" class="v53-mini-btn" id="v53TestOcclusionBtn" title="نمایش انسداد مکانیکی کانولا و توقف فلاش، بدون ایجاد تورم">دمو تاخوردگی/انسداد</button>
                </div>
                <div class="v53-flush-hint">فلاش تأییدی می‌تواند پیش از چسب‌زدن انجام شود، اما هنگام اتصال سرنگ و فلاش، هاب را دستی ثابت کنید. گارو را باز کنید، محل را ببینید و در برابر مقاومت فلاش را متوقف کنید—فشار بیشتر ندهید.</div>
              </div>

              <div class="v53-post-card">
                <div class="v53-post-head">
                  <span>اتصال ست سرم و جریان قطرات (IV Drip)</span>
                  <span id="v53DripStatus">پس از فیکس آنژیوکت</span>
                </div>
                <div class="v53-post-actions">
                  <button type="button" class="v53-mini-btn" id="v53ConnectDripBtn">اتصال ست سرم</button>
                  <button type="button" class="v53-mini-btn" data-v53-drip-rate="0">بسته</button>
                  <button type="button" class="v53-mini-btn" data-v53-drip-rate="1">آهسته</button>
                  <button type="button" class="v53-mini-btn" data-v53-drip-rate="2">استاندارد</button>
                  <button type="button" class="v53-mini-btn" data-v53-drip-rate="3">سریع</button>
                </div>
              </div>
            </div>
          </div>

          <!-- Side Column: External Ultrasound & Coach Monitor + Precision Controls -->
          <div class="v53-inspector-column">
            <!-- External Live Ultrasound, Flashback Vial & Clinical Coach Banner (Outside 3D Canvas!) -->
            <div class="v53-external-monitor-card">
              <div class="v53-monitor-top-row">
                <div class="v53-ultrasound-box">
                  <div class="v53-ultrasound-head">
                    <span>مقطع عمق و زاویه (Cross-Section)</span>
                    <span id="v53UltrasoundStatus">تراز روی رگ</span>
                  </div>
                  <canvas id="v53UltrasoundCanvas" class="v53-ultrasound-canvas" width="200" height="84"></canvas>
                </div>

                <div class="v53-monitor-right-col">
                  <div class="v53-live-banner" id="v53LiveCoachBanner">
                    <div class="v53-live-banner-title" id="v53LiveBannerTitle">آماده هدف‌گیری آزاد روی رگ</div>
                    <div class="v53-live-banner-sub" id="v53LiveBannerSub">با موس یا لمس آنژیوکت را روی پوست تراز کنید و خودتان سوزن را وارد رگ نمایید.</div>
                  </div>
                  <div class="v53-flashback-hud">
                    <div class="v53-flashback-indicator">
                      <span style="font-size:0.7rem;font-weight:700;color:#cbd5e1;">محفظه خون:</span>
                      <div class="v53-chamber-vial"><div class="v53-chamber-blood" id="v53ChamberBloodBar"></div></div>
                    </div>
                    <div class="v53-telem-strip" id="v53LiveTelemStrip">Angle: 18° | Depth: 0mm | Offset: 0mm</div>
                  </div>
                </div>
              </div>
            </div>

            <!-- Precision Control Panel -->
            <div class="v53-inspector-panel">
              <div class="v53-dock-header">
                <div class="v53-dock-tabs">
                  <button type="button" class="v53-dock-tab active" data-v53-dock="prep">آماده‌سازی و رگ</button>
                  <button type="button" class="v53-dock-tab" data-v53-dock="needle">کنترل دقیق سوزن</button>
                  <button type="button" class="v53-dock-tab" data-v53-dock="failures">شبیه‌ساز خطاها</button>
                </div>
              </div>

              <div class="v53-dock-body">
                <!-- Tab 1: Surface-Specific Scenarios, Veins & Gauges -->
                <div class="v53-dock-pane active" data-v53-pane="prep">
                  <div class="v53-card">
                    <h4 class="v53-card-title">سناریوی بالینی بیمار</h4>
                    <select id="v53ScenarioSelect" style="width:100%;padding:7px 9px;border-radius:8px;background:#0b1220;color:#f8fafc;border:1px solid rgba(148,163,184,0.28);font-family:inherit;font-size:0.77rem;"></select>
                    <div id="v53ScenarioDesc" style="margin-top:6px;font-size:0.72rem;color:#94a3b8;line-height:1.45;"></div>
                  </div>

                  <div class="v53-card">
                    <h4 class="v53-card-title">
                      <span>انتخاب رگ سطحی (از شبکه وریدی GLB)</span>
                      <span style="font-size:0.68rem;color:#38bdf8;">کلیک روی رگ در 3D</span>
                    </h4>
                    <div class="v53-vein-list" id="v53VeinChoiceList"></div>
                    <div id="v53VeinCautionNote" style="margin-top:7px;font-size:0.71rem;color:#cbd5e1;line-height:1.45;"></div>
                  </div>

                  <div class="v53-card">
                    <h4 class="v53-card-title">انتخاب سایز آنژیوکت (Gauge)</h4>
                    <div class="v53-gauge-list">${gaugeBtnsHtml}</div>
                  </div>

                  <div class="v53-card">
                    <h4 class="v53-card-title">آماده‌سازی بالینی و شفافیت پوست</h4>
                    <div class="v53-toggle-grid">
                      <button type="button" class="v53-toggle-btn is-on" id="v53ToggleTourniquet"><span>بستن گارو</span><span class="v53-toggle-state">بسته</span></button>
                      <button type="button" class="v53-toggle-btn is-on" id="v53ToggleAntiseptic"><span>ضدعفونی پوست</span><span class="v53-toggle-state">ضدعفونی شد</span></button>
                      <button type="button" class="v53-toggle-btn is-on" id="v53ToggleTraction"><span>کشش پوست (Traction)</span><span class="v53-toggle-state">فعال</span></button>
                      <button type="button" class="v53-toggle-btn" id="v53ToggleXray"><span>دید عروقی X-Ray</span><span class="v53-toggle-state">نمای طبیعی</span></button>
                    </div>
                    <div class="v53-slider-row" style="margin-top:8px;">
                      <div class="v53-slider-head"><span>شفافیت لایه اپیدرم (Skin Opacity)</span><span class="v53-slider-val" id="v53OpacityVal">84%</span></div>
                      <input type="range" class="v53-range" id="v53OpacitySlider" min="20" max="96" step="2" value="84">
                    </div>
                  </div>
                </div>

                <!-- Tab 2: Precision Needle & Catheter Sliders -->
                <div class="v53-dock-pane" data-v53-pane="needle">
                  <div class="v53-card">
                    <h4 class="v53-card-title">تنظیمات دقیق موقعیت و ورود سوزن</h4>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>تراز جانبی چپ/راست (Lateral Aim)</span><span class="v53-slider-val" id="v53LateralVal">0 mm</span></div>
                      <input type="range" class="v53-range" id="v53LateralSlider" min="-5" max="5" step="0.1" value="0">
                    </div>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>زاویه ورود اولیه سوزن (Insertion Angle)</span><span class="v53-slider-val" id="v53AngleVal">18°</span></div>
                      <input type="range" class="v53-range" id="v53AngleSlider" min="5" max="50" step="1" value="18">
                    </div>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>عمق پیشروی سوزن فلزی (Needle Depth)</span><span class="v53-slider-val" id="v53DepthVal">0 mm</span></div>
                      <input type="range" class="v53-range" id="v53DepthSlider" min="0" max="11" step="0.5" value="0">
                    </div>
                  </div>

                  <div class="v53-card">
                    <h4 class="v53-card-title">خواباندن زاویه، سر دادن کانولا و خروج ماندن</h4>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>زاویه خوابانده پس از Flashback</span><span class="v53-slider-val" id="v53FlatAngleVal">12°</span></div>
                      <input type="range" class="v53-range" id="v53FlatAngleSlider" min="6" max="32" step="1" value="12">
                    </div>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>پیشروی غلاف پلاستیکی (Catheter Slide)</span><span class="v53-slider-val" id="v53CatheterSlideVal">0%</span></div>
                      <input type="range" class="v53-range" id="v53CatheterSlideSlider" min="0" max="100" step="5" value="0">
                    </div>
                    <div class="v53-slider-row">
                      <div class="v53-slider-head"><span>عقب کشیدن سوزن فلزی (Stylet Retract)</span><span class="v53-slider-val" id="v53StyletRetractVal">0%</span></div>
                      <input type="range" class="v53-range" id="v53StyletRetractSlider" min="0" max="100" step="5" value="0">
                    </div>
                    <button type="button" class="v53-toggle-btn is-on" id="v53ToggleReleaseTourniquet" style="width:100%;margin-top:6px;">
                      <span>باز کردن گارو پیش از فلاش نهایی</span>
                      <span class="v53-toggle-state">باز می‌شود ✓</span>
                    </button>
                  </div>
                </div>

                <!-- Tab 3: Interactive Clinical Failure Modes Simulator -->
                <div class="v53-dock-pane" data-v53-pane="failures">
                  <div class="v53-card">
                    <h4 class="v53-card-title">آزمایش فوری حالت‌های واقعی شکست رگ‌گیری</h4>
                    <div class="v53-demo-grid">
                      <button type="button" class="v53-demo-btn is-success" data-v53-demo="success">✅ نمایش رگ‌گیری کاملاً استاندارد (موفق)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="blown_vein">۱. پارگی دیواره خلفی (Blown Vein)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="hematoma_infiltration">۲. هماتوم و نشت (Hematoma)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="rolling_vein">۳. غلتیدن رگ (Rolling Vein)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="shallow_angle">۴. زاویه خیلی کم (&lt;10°)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="steep_angle">۵. زاویه بیش از حد تند (&gt;35°)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="stylet_misuse">۶. جلو راندن سوزن فلزی (Stylet)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="valve_resistance">۷. برخورد به دریچه وریدی (Valve)</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="tourniquet_or_gauge_error">۸. فراموشی باز کردن گارو</button>
                      <button type="button" class="v53-demo-btn" data-v53-demo="mechanical_occlusion">۹. تاخوردگی مکانیکی کانولا — مقاومت بدون تورم</button>
                    </div>
                  </div>
                </div>
              </div>

              <div class="v53-inspector-footer">
                <button type="button" class="v53-btn is-primary" id="v53EvaluateBtn" style="flex:1;">ارزیابی نهایی و ثبت امتیاز بالینی</button>
              </div>
            </div>
          </div>
        </div>

        <!-- 3. Post-Attempt Diagnostic Debrief & Nursing Chart Integration -->
        <div id="v53DebriefHolder"></div>
      </div>
    `;

    bindStudioDomEvents(root);
    rebuildSurfaceControlsDom();
    updateDomControlsFromState();
    renderDebriefCard();
  }

  function bindStudioDomEvents(root) {
    // Dual-Surface Toggle Buttons
    root.querySelectorAll('[data-v53-surface]').forEach((btn) => {
      btn.onclick = () => {
        const surf = btn.getAttribute('data-v53-surface');
        switchSurface(surf, { instantCamera: false });
      };
    });

    // 8-Step Granular Checklist Buttons
    root.querySelectorAll('[data-v53-wf]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-v53-wf')) || 1;
        handleGranularWorkflowStep(idx);
      };
    });

    // Inspector Dock Tabs
    root.querySelectorAll('[data-v53-dock]').forEach((tab) => {
      tab.onclick = () => {
        const target = tab.getAttribute('data-v53-dock');
        state.activeDockTab = target;
        root.querySelectorAll('[data-v53-dock]').forEach((t) => t.classList.toggle('active', t === tab));
        root.querySelectorAll('[data-v53-pane]').forEach((p) =>
          p.classList.toggle('active', p.getAttribute('data-v53-pane') === target)
        );
      };
    });

    // Camera Presets
    root.querySelectorAll('[data-v53-cam]').forEach((btn) => {
      btn.onclick = () => {
        applyCameraPreset(btn.getAttribute('data-v53-cam'), false);
        updateDomControlsFromState();
        syncSceneToState();
      };
    });

    // Manual Touch Phase Pills
    root.querySelectorAll('[data-v53-phase]').forEach((btn) => {
      btn.onclick = () => {
        setManualTouchPhase(btn.getAttribute('data-v53-phase'));
      };
    });

    // 4-Phase Workflow Action Buttons
    const s1 = document.getElementById('v53Step1Btn');
    const s2 = document.getElementById('v53Step2Btn');
    const s3 = document.getElementById('v53Step3Btn');
    const s4 = document.getElementById('v53Step4Btn');
    if (s1) s1.onclick = () => executeClinicalStep(1);
    if (s2) s2.onclick = () => executeClinicalStep(2);
    if (s3) s3.onclick = () => executeClinicalStep(3);
    if (s4) s4.onclick = () => executeClinicalStep(4);

    // Gauge Buttons
    root.querySelectorAll('[data-v53-gauge]').forEach((btn) => {
      btn.onclick = () => {
        const g = btn.getAttribute('data-v53-gauge');
        if (!g) return;
        state.gauge = g;
        state.lastResult = null;
        playTactileAudio('click');
        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
        savePersistedData();
      };
    });

    // Toggle Switches
    const bindToggle = (id, fn) => {
      const btn = document.getElementById(id);
      if (!btn) return;
      btn.onclick = () => {
        animTween = null;
        fn();
        state.lastResult = null;
        playTactileAudio('click');
        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
        savePersistedData();
      };
    };

    // Patient Anatomy Phenotype Buttons
    root.querySelectorAll('[data-v53-profile]').forEach((btn) => {
      btn.onclick = () => selectPatientProfile(btn.getAttribute('data-v53-profile'));
    });

    // Diagnostic & Procedural Tool Selector (Catheter, Palpation, Infrared Vein Finder)
    root.querySelectorAll('[data-v53-tool]').forEach((btn) => {
      btn.onclick = () => setActiveTool(btn.getAttribute('data-v53-tool'));
    });

    // Emergency Shift Controls
    const shiftStartBtn = document.getElementById('v53ShiftStartBtn');
    const shiftNextBtn = document.getElementById('v53ShiftNextBtn');
    const shiftStopBtn = document.getElementById('v53ShiftStopBtn');
    if (shiftStartBtn) shiftStartBtn.onclick = startEmergencyShift;
    if (shiftNextBtn) shiftNextBtn.onclick = advanceShiftPatient;
    if (shiftStopBtn) shiftStopBtn.onclick = stopEmergencyShift;

    // Post-Cannulation Saline Flush & IV Drip Set Controls
    const attachSyrBtn = document.getElementById('v53AttachSyringeBtn');
    const pushFlushBtn = document.getElementById('v53PushFlushBtn');
    const testInfilBtn = document.getElementById('v53TestInfilBtn');
    const testOcclusionBtn = document.getElementById('v53TestOcclusionBtn');
    const hubStabilizationBtn = document.getElementById('v53ToggleHubStabilization');
    const connectDripBtn = document.getElementById('v53ConnectDripBtn');
    if (attachSyrBtn) attachSyrBtn.onclick = toggleSalineSyringe;
    if (pushFlushBtn) pushFlushBtn.onclick = () => performSalineFlush({ forceInfiltration: false });
    if (hubStabilizationBtn) {
      hubStabilizationBtn.onclick = () => {
        if (!state.styletRemoved) {
          toast('پس از خروج سوزن فلزی، هاب را برای اتصال و فلاش ثابت کنید.');
          return;
        }
        if (state.dressingSecured) {
          toast('آنژیوکت با چسب فیکس است؛ تثبیت دستی دیگر لازم نیست.');
          return;
        }
        state.hubStabilized = !state.hubStabilized;
        state.salineFlushResult = null;
        state.salineFlushPct = 0;
        toast(state.hubStabilized ? 'هاب آنژیوکت با دست ثابت شد.' : 'تثبیت دستی هاب برداشته شد.');
        updateDomControlsFromState();
        syncSceneToState();
      };
    }
    if (testInfilBtn) testInfilBtn.onclick = () => demonstrateFlushOutcome('infiltration');
    if (testOcclusionBtn) {
      testOcclusionBtn.onclick = () => demonstrateFlushOutcome('mechanical_occlusion');
    }
    if (connectDripBtn) connectDripBtn.onclick = toggleIvDrip;
    root.querySelectorAll('[data-v53-drip-rate]').forEach((btn) => {
      btn.onclick = () => setIvDripRate(Number(btn.getAttribute('data-v53-drip-rate')));
    });

    bindToggle('v53ToggleTourniquet', () => {
      const currentlyTight = state.tourniquetApplied && !state.tourniquetStrapReleasedVisually;
      if (currentlyTight) {
        state.tourniquetStrapReleasedVisually = true;
        if (state.needleDepthMm >= 1.0 || state.styletRemoved) {
          state.tourniquetReleasedBeforeFlush = true;
        } else {
          state.tourniquetApplied = false;
        }
      } else {
        state.tourniquetApplied = true;
        state.tourniquetStrapReleasedVisually = false;
      }
    });
    bindToggle('v53ToggleAntiseptic', () => {
      state.antisepticPrepped = !state.antisepticPrepped;
      if (state.antisepticPrepped) state.alcoholWetness = 0.96;
    });
    bindToggle('v53ToggleTraction', () => {
      state.skinTraction = !state.skinTraction;
    });
    bindToggle('v53ToggleXray', () => {
      state.xrayMode = !state.xrayMode;
      state.skinOpacity = state.xrayMode ? 0.26 : 0.84;
    });
    bindToggle('v53ToggleReleaseTourniquet', () => {
      state.tourniquetReleasedBeforeFlush = !state.tourniquetReleasedBeforeFlush;
    });

    // Sliders
    const bindSlider = (id, prop, xform) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.oninput = () => {
        animTween = null;
        const raw = Number(el.value);
        state[prop] = xform ? xform(raw) : raw;
        if (prop === 'skinOpacity') {
          state.xrayMode = state.skinOpacity <= 0.40;
        } else {
          state.lastResult = null;
          if (prop === 'lateralAimErrorMm') {
            state.freeAimWorld = null;
          }
          if (prop === 'catheterAdvancementPct' || prop === 'styletRetractedPct') {
            state.manualCannulaOverride = true;
            if (prop === 'styletRetractedPct' && state.styletRetractedPct >= 95) {
              state.styletRemoved = true;
            }
          }
          if (prop === 'needleDepthMm') {
            if (state.needleDepthMm < 1.0) {
              state.tourniquetStrapReleasedVisually = false;
            }
          }
          state.touchPhase = getContinuousStage();
        }
        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
      };
      el.onchange = savePersistedData;
    };

    bindSlider('v53OpacitySlider', 'skinOpacity', (v) => Number((v / 100).toFixed(2)));
    bindSlider('v53LateralSlider', 'lateralAimErrorMm', (v) => Number(v.toFixed(1)));
    bindSlider('v53AngleSlider', 'insertionAngleDeg');
    bindSlider('v53DepthSlider', 'needleDepthMm');
    bindSlider('v53FlatAngleSlider', 'flattenedAngleDeg');
    bindSlider('v53CatheterSlideSlider', 'catheterAdvancementPct');
    bindSlider('v53StyletRetractSlider', 'styletRetractedPct');

    // Scenario Selector
    const scenSel = document.getElementById('v53ScenarioSelect');
    if (scenSel) {
      scenSel.onchange = () => {
        state.scenarioId = scenSel.value;
        const scMeta = Core.getIvScenarioMeta(state.scenarioId);
        if (scMeta && scMeta.recommendedVeinId && threeCtx && threeCtx.veinMeshes[scMeta.recommendedVeinId]) {
          state.veinId = scMeta.recommendedVeinId;
        }
        if (scMeta && scMeta.recommendedGauges && scMeta.recommendedGauges.length) {
          state.gauge = scMeta.recommendedGauges[0];
        }
        state.lastResult = null;
        updateDomControlsFromState();
        renderDebriefCard();
        syncSceneToState();
        savePersistedData();
      };
    }

    const guidedBtn = document.getElementById('v53ModeGuidedBtn');
    const examBtn = document.getElementById('v53ModeExamBtn');
    if (guidedBtn && examBtn) {
      guidedBtn.onclick = () => {
        state.mode = 'guided';
        updateDomControlsFromState();
        syncSceneToState();
      };
      examBtn.onclick = () => {
        state.mode = 'exam';
        updateDomControlsFromState();
        syncSceneToState();
      };
    }

    const topResetBtn = document.getElementById('v53QuickResetTopBtn');
    if (topResetBtn) topResetBtn.onclick = resetCurrentAttempt;

    root.querySelectorAll('[data-v53-demo]').forEach((btn) => {
      btn.onclick = () => injectPresetFailureDemo(btn.getAttribute('data-v53-demo'));
    });

    const evalBtn = document.getElementById('v53EvaluateBtn');
    if (evalBtn) evalBtn.onclick = () => runCannulationEvaluation();
  }

  function openStudio() {
    loadPersistedData();
    const root = ensureTabContainer();
    if (!root.querySelector('.v53-iv-shell')) {
      renderStudioDom();
    } else {
      rebuildSurfaceControlsDom();
      updateDomControlsFromState();
    }
    initThreeScene();
    if (threeCtx) {
      resizeThreeScene();
      syncSceneToState();
      resumeSceneLoop();
      requestAnimationFrame(() => {
        resizeThreeScene();
        syncSceneToState();
      });
    }
  }

  function pauseStudio() {
    pauseSceneLoop();
    if (window.V45ThreeCore) {
      window.V45ThreeCore.releaseActive('iv-game');
    }
  }

  function getSummary() {
    loadPersistedData();
    const rate = stats.attempts > 0 ? Math.round((stats.successes / stats.attempts) * 100) : null;
    return {
      attempts: stats.attempts || 0,
      successes: stats.successes || 0,
      successRate: rate,
      bestScore: stats.bestScore || 0,
      lastGauge: stats.lastGauge || '22G',
      surface: state.surface
    };
  }

  function getLoadedModelInfo() {
    if (!threeCtx || !threeCtx.activeSurfaceEntry) return null;
    const e = threeCtx.activeSurfaceEntry;
    return {
      surface: e.surfaceId,
      modelUrl: e.modelUrl,
      veinCount: e.veinSpecs ? e.veinSpecs.length : 0,
      veinIds: e.veinSpecs ? e.veinSpecs.map((v) => v.id) : [],
      skinMaterialType: e.skinMat ? e.skinMat.type : null,
      skinRoughness: e.skinMat ? e.skinMat.roughness : null,
      skinSheen: e.skinMat ? e.skinMat.sheen : null,
      skinClearcoat: e.skinMat ? e.skinMat.clearcoat : null,
      hasVertexColors: Boolean(e.skinMat && e.skinMat.vertexColors),
      hasBumpMap: Boolean(e.skinMat && e.skinMat.bumpMap)
    };
  }

  function registerWithSuperApp() {
    ensureTabContainer();
    if (window.V46Workspaces && typeof window.V46Workspaces.register === 'function') {
      window.V46Workspaces.register({ ivgame: openStudio }, pauseStudio);
    }
    window.addEventListener(
      'resize',
      () => {
        if (isSceneActive) resizeThreeScene();
      },
      { passive: true }
    );

    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get('tab') === 'ivgame' || params.get('ivgame') === '1') {
        setTimeout(() => {
          if (typeof window.switchTab === 'function') window.switchTab('ivgame');
        }, 120);
      }
    } catch (e) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', registerWithSuperApp);
  } else {
    registerWithSuperApp();
  }

  window.V53IvGame = {
    open: openStudio,
    pause: pauseStudio,
    reset: resetCurrentAttempt,
    step: executeClinicalStep,
    setPhase: setManualTouchPhase,
    switchSurface,
    selectPatientProfile,
    setActiveTool,
    toggleSalineSyringe,
    performSalineFlush,
    toggleIvDrip,
    setIvDripRate,
    startEmergencyShift,
    advanceShiftPatient,
    stopEmergencyShift,
    getState: () => Object.assign({}, state),
    getLoadedModelInfo,
    getSummary,
    evaluate: runCannulationEvaluation,
    triggerDemo: injectPresetFailureDemo
  };
})();

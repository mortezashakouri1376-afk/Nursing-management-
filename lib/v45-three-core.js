/* ============================================================================
 * Cardiac Ward Pro v45 — Unified Three.js Core, Adaptive Quality Manager,
 * Single-Active WebGL Coordinator, Procedural Web Audio Engine & Home 3D Pulse
 * ============================================================================ */
(function () {
  'use strict';

  const LS_QUALITY = 'V45_GFX_QUALITY';
  const LS_SOUND_MUTED = 'V45_AUDIO_MUTED';

  const SCRIPT_SRC = (document.currentScript && document.currentScript.src) ? document.currentScript.src : '';
  const APP_BASE_URL = (() => {
    try {
      if (SCRIPT_SRC) return new URL('../', SCRIPT_SRC).href;
    } catch (e) {}
    try {
      return new URL('./', window.location.href).href;
    } catch (e) {
      return './';
    }
  })();

  const UA = String(navigator.userAgent || '');
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(UA);
  const prefersReducedMotion = Boolean(
    window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  // Detect software WebGL via renderer string (never UA), matching Three.js skill spec
  const isSoftwareGl = (() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) return true;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      const gpu = String(gl.getParameter(param) || '');
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
      return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    } catch (e) {
      return true;
    }
  })();

  // --------------------------------------------------------------------------
  // 1. Adaptive Quality Manager (auto | cinematic | lite)
  // --------------------------------------------------------------------------
  let qualityMode = (() => {
    try {
      const saved = localStorage.getItem(LS_QUALITY);
      if (saved === 'auto' || saved === 'cinematic' || saved === 'lite') return saved;
    } catch (e) {}
    return 'auto';
  })();

  function syncQualityMotionClass() {
    if (!document.body) return;
    if (qualityMode === 'lite') document.body.classList.add('v45-gfx-lite');
    else document.body.classList.remove('v45-gfx-lite');
  }

  syncQualityMotionClass();

  const qualityListeners = new Set();

  function getQualityConfig() {
    const rawDpr = Math.max(1, Number(window.devicePixelRatio) || 1);
    if (isSoftwareGl) {
      return {
        mode: qualityMode,
        effective: 'software',
        isSoftwareGl: true,
        dpr: 1,
        antialias: false,
        shadows: false,
        particleScale: qualityMode === 'lite' ? 0.35 : 0.65,
        segmentScale: 0.8,
        ambientParticles: qualityMode === 'lite' ? 0 : 80
      };
    }
    if (qualityMode === 'lite') {
      return {
        mode: 'lite',
        effective: 'lite',
        isSoftwareGl: false,
        dpr: 1,
        antialias: false,
        shadows: false,
        particleScale: 0.35,
        segmentScale: 0.75,
        ambientParticles: 0
      };
    }
    if (qualityMode === 'cinematic') {
      return {
        mode: 'cinematic',
        effective: 'cinematic',
        isSoftwareGl: false,
        dpr: Math.min(rawDpr, 1.5),
        antialias: true,
        shadows: true,
        particleScale: 1.25,
        segmentScale: 1.15,
        ambientParticles: isMobile ? 140 : 220
      };
    }
    // 'auto' — balanced for Android APK/mobile & desktop
    return {
      mode: 'auto',
      effective: isMobile ? 'mobile-auto' : 'desktop-auto',
      isSoftwareGl: false,
      dpr: isMobile ? Math.min(rawDpr, 1.25) : Math.min(rawDpr, 1.5),
      antialias: true,
      shadows: !isMobile,
      particleScale: isMobile ? 0.82 : 1.05,
      segmentScale: isMobile ? 0.92 : 1.0,
      ambientParticles: isMobile ? 80 : 140
    };
  }

  function setQualityMode(mode) {
    if (mode !== 'auto' && mode !== 'cinematic' && mode !== 'lite') return;
    qualityMode = mode;
    syncQualityMotionClass();
    try { localStorage.setItem(LS_QUALITY, mode); } catch (e) {}
    const cfg = getQualityConfig();
    qualityListeners.forEach((fn) => {
      try { fn(cfg); } catch (e) {}
    });
    scenes.forEach((hooks) => {
      if (typeof hooks.setQuality === 'function') hooks.setQuality(cfg);
    });
    document.querySelectorAll('[data-v45-quality-btn]').forEach((btn) => {
      btn.textContent = 'گرافیک ۳D: ' + qualityLabelFa(mode);
    });
    document.querySelectorAll('[data-v45-quality-select]').forEach((select) => {
      select.value = mode;
    });
    const ambient = scenes.get('home-ambient');
    if (cfg.ambientParticles <= 0) {
      if (ambient && typeof ambient.pause === 'function') ambient.pause();
    } else if (isHomeHubVisible()) {
      syncHomeAmbient();
    }
  }

  function cycleQualityMode() {
    const next = qualityMode === 'auto' ? 'cinematic' : (qualityMode === 'cinematic' ? 'lite' : 'auto');
    setQualityMode(next);
    return next;
  }

  function qualityLabelFa(mode) {
    if (mode === 'cinematic') return 'گرافیکی';
    if (mode === 'lite') return 'سبک';
    return 'متعادل';
  }

  function onQualityChange(fn) {
    if (typeof fn === 'function') qualityListeners.add(fn);
    return () => qualityListeners.delete(fn);
  }

  // --------------------------------------------------------------------------
  // 2. Shared Three.js ESM Loader (Local ./vendor/three/* + CDN Fallback)
  // --------------------------------------------------------------------------
  let threePromise = null;

  async function importBundle(urls) {
    const [threeMod, orbitMod] = await Promise.all([
      import(urls.three),
      import(urls.orbit)
    ]);
    if (!threeMod || !threeMod.WebGLRenderer || !orbitMod || !orbitMod.OrbitControls) {
      throw new Error('Incomplete Three.js module');
    }
    let RoomEnvironment = null;
    try {
      const envMod = await import(urls.roomEnv);
      RoomEnvironment = (envMod && envMod.RoomEnvironment) ? envMod.RoomEnvironment : null;
    } catch (e) {
      RoomEnvironment = null;
    }
    let GLTFLoader = null;
    try {
      const gltfMod = await import(urls.gltfLoader);
      GLTFLoader = (gltfMod && gltfMod.GLTFLoader) ? gltfMod.GLTFLoader : null;
    } catch (e) {
      GLTFLoader = null;
    }
    return {
      THREE: threeMod,
      OrbitControls: orbitMod.OrbitControls,
      RoomEnvironment,
      GLTFLoader
    };
  }

  function loadThree(forceReload) {
    if (threePromise && !forceReload) return threePromise;
    const localBase = new URL('vendor/three/', APP_BASE_URL).href;
    const sources = [
      {
        three: localBase + 'three.module.js',
        orbit: localBase + 'OrbitControls.js',
        roomEnv: localBase + 'RoomEnvironment.js',
        gltfLoader: localBase + 'GLTFLoader.js'
      },
      {
        three: 'https://esm.sh/three@0.187.0',
        orbit: 'https://esm.sh/three@0.187.0/examples/jsm/controls/OrbitControls.js',
        roomEnv: 'https://esm.sh/three@0.187.0/examples/jsm/environments/RoomEnvironment.js',
        gltfLoader: 'https://esm.sh/three@0.187.0/examples/jsm/loaders/GLTFLoader.js'
      }
    ];
    threePromise = (async () => {
      let lastErr = null;
      for (const src of sources) {
        try {
          return await importBundle(src);
        } catch (err) {
          lastErr = err;
        }
      }
      threePromise = null;
      throw lastErr || new Error('Failed to load Three.js');
    })();
    return threePromise;
  }

  // --------------------------------------------------------------------------
  // 3. Single-Active WebGL Coordinator (Prevents Mobile Context Exhaustion)
  // --------------------------------------------------------------------------
  const scenes = new Map();
  let activeSceneId = null;

  function registerScene(id, hooks) {
    if (!id || !hooks) return;
    scenes.set(id, hooks);
    if (typeof hooks.setQuality === 'function') hooks.setQuality(getQualityConfig());
  }

  function claimActive(id) {
    if (activeSceneId && activeSceneId !== id) {
      const prev = scenes.get(activeSceneId);
      if (prev && typeof prev.pause === 'function') {
        try { prev.pause(); } catch (e) {}
      }
    }
    activeSceneId = id;
    // Always pause Home ambient whenever any foreground 3D studio claims active
    if (id !== 'home-ambient') {
      const amb = scenes.get('home-ambient');
      if (amb && typeof amb.pause === 'function') {
        try { amb.pause(); } catch (e) {}
      }
    }
  }

  function releaseActive(id) {
    if (activeSceneId === id) {
      activeSceneId = null;
    }
    // Resume home ambient if user is currently on Home Hub
    window.setTimeout(() => {
      if (!activeSceneId && isHomeHubVisible()) {
        const amb = scenes.get('home-ambient');
        if (amb && typeof amb.resume === 'function') {
          try { amb.resume(); } catch (e) {}
        }
      }
    }, 120);
  }

  function isHomeHubVisible() {
    if (document.hidden) return false;
    if (document.body.classList.contains('v46-launcher-active')) return false;
    if (window.V46Specialties && typeof window.V46Specialties.getActiveId === 'function' && window.V46Specialties.getActiveId() !== 'cardio') {
      return false;
    }
    if (document.body.classList.contains('v42-studio-open')) return false;
    const studioModal = document.getElementById('v42HeartStudioModal');
    if (studioModal && studioModal.classList.contains('open')) return false;
    if (!document.body.classList.contains('v41-home-active')) return false;
    const hub = document.getElementById('v41BentoHome') || document.getElementById('v41HomeHub');
    if (!hub) return false;
    const cs = window.getComputedStyle(hub);
    return cs.display !== 'none' && cs.visibility !== 'hidden';
  }

  function syncHomeAmbient() {
    const amb = scenes.get('home-ambient');
    if (!amb) {
      if (!activeSceneId && isHomeHubVisible()) initHomeAmbient();
      return;
    }
    if (!activeSceneId && isHomeHubVisible()) {
      if (typeof amb.resume === 'function') { try { amb.resume(); } catch (e) {} }
    } else {
      if (typeof amb.pause === 'function') { try { amb.pause(); } catch (e) {} }
    }
  }

  // Software-WebGL fenceSync frame pacer helper
  function scheduleNextFrame(renderer, isSoft, cb) {
    if (qualityMode === 'lite') {
      return { type: 'timer', id: window.setTimeout(cb, 34), cancelled: false };
    }
    if (!isSoft) {
      return { type: 'raf', id: window.requestAnimationFrame(cb) };
    }
    try {
      const gl = renderer && renderer.getContext ? renderer.getContext() : null;
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const holder = { type: 'timer', id: 0, cancelled: false };
        const poll = () => {
          if (holder.cancelled) {
            if (sync && !gl.isContextLost()) gl.deleteSync(sync);
            return;
          }
          const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (st === gl.UNSIGNALED) {
            holder.id = window.setTimeout(poll, 5);
          } else {
            if (sync && !gl.isContextLost()) gl.deleteSync(sync);
            holder.id = window.setTimeout(cb, 80);
          }
        };
        holder.id = window.setTimeout(poll, 5);
        return holder;
      }
    } catch (e) {}
    return { type: 'timer', id: window.setTimeout(cb, 85), cancelled: false };
  }

  function cancelScheduledFrame(handle) {
    if (!handle) return;
    handle.cancelled = true;
    if (handle.type === 'raf') window.cancelAnimationFrame(handle.id);
    else window.clearTimeout(handle.id);
  }

  // --------------------------------------------------------------------------
  // 4. Procedural Web Audio Clinical Synthesizer (Zero External Audio Files)
  // --------------------------------------------------------------------------
  let audioCtx = null;
  let noiseBuffer = null;
  let muted = (() => {
    try { return localStorage.getItem(LS_SOUND_MUTED) === '1'; } catch (e) { return false; }
  })();

  function getAudioCtx() {
    if (muted) return null;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      return audioCtx;
    } catch (e) {
      return null;
    }
  }

  function getNoiseBuffer(ctx) {
    if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
    const len = Math.floor(ctx.sampleRate * 0.6);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    noiseBuffer = buf;
    return buf;
  }

  function playHeartThump(freqStart, freqEnd, duration, gainPeak) {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freqStart, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, freqEnd), t + duration);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(145, t);
    filter.Q.setValueAtTime(2.2, t);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(gainPeak, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + duration + 0.02);
  }

  const V45Audio = {
    isMuted: () => muted,
    setMuted: (v) => {
      muted = Boolean(v);
      try { localStorage.setItem(LS_SOUND_MUTED, muted ? '1' : '0'); } catch (e) {}
      return muted;
    },
    toggleMute: () => V45Audio.setMuted(!muted),
    unlock: () => { getAudioCtx(); },

    // S1 ("Lub" — Mitral/Tricuspid closure, lower pitch & slightly longer)
    playS1: () => playHeartThump(72, 34, 0.115, 0.34),
    // S2 ("Dub" — Aortic/Pulmonary closure, crisper higher pitch)
    playS2: () => playHeartThump(108, 48, 0.082, 0.28),
    // S3 (Ventricular Gallop — low dull diastolic thud in Heart Failure / MI)
    playS3: () => playHeartThump(48, 26, 0.095, 0.22),
    // Systolic Ejection / Regurgitant Murmur (filtered turbulence noise)
    playMurmur: (durSec) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t = ctx.currentTime;
      const d = Math.max(0.14, Math.min(0.45, Number(durSec) || 0.24));
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(340, t);
      bp.Q.setValueAtTime(1.6, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + d * 0.45);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + d);
      src.connect(bp);
      bp.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + d + 0.02);
    },

    // SpO2-pitched clinical monitor QRS beep
    playQrsBeep: (spo2) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const sat = Math.max(70, Math.min(100, Number(spo2) || 98));
      const freq = 520 + (sat - 70) * 14.5; // ~955Hz at 100%, lower pitch as SpO2 drops
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.075, t + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.072);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.08);
    },

    // CPR 110/min crisp metronome click
    playMetronomeTick: (accent) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(accent ? 1320 : 940, t);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(accent ? 0.09 : 0.055, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.036);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.042);
    },

    // ICU/CCU Alarm Beep (warning or critical)
    playAlarm: (critical) => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t = ctx.currentTime;
      const notes = critical ? [960, 1280, 960] : [740, 880];
      notes.forEach((f, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, t + idx * 0.13);
        gain.gain.setValueAtTime(0.0001, t + idx * 0.13);
        gain.gain.linearRampToValueAtTime(0.09, t + idx * 0.13 + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + idx * 0.13 + 0.11);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + idx * 0.13);
        osc.stop(t + idx * 0.13 + 0.12);
      });
    },

    // Defibrillator Capacitor Charge Whine
    playDefibCharge: () => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(380, t);
      osc.frequency.exponentialRampToValueAtTime(2150, t + 0.95);
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.065, t + 0.1);
      gain.gain.linearRampToValueAtTime(0.09, t + 0.92);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.05);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2400, t);
      osc.connect(lp);
      lp.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 1.08);
    },

    // Biphasic Defibrillator Shock Discharge Thump + Snap
    playDefibShock: () => {
      const ctx = getAudioCtx();
      if (!ctx) return;
      const t = ctx.currentTime;
      // Low mechanical chest thump
      playHeartThump(130, 32, 0.22, 0.42);
      // High-voltage discharge snap
      const src = ctx.createBufferSource();
      src.buffer = getNoiseBuffer(ctx);
      const hp = ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(1600, t);
      hp.Q.setValueAtTime(0.9, t);
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.28, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
      src.connect(hp);
      hp.connect(gain);
      gain.connect(ctx.destination);
      src.start(t);
      src.stop(t + 0.16);
    }
  };

  // --------------------------------------------------------------------------
  // 5. Home Hub Ambient 3D Cardiac Pulse Particle Wave + Metro Tile 3D Tilt
  // --------------------------------------------------------------------------
  const homeAmbient = {
    mounted: false,
    running: false,
    renderer: null,
    scene: null,
    camera: null,
    points: null,
    particleCount: 0,
    waveLine: null,
    frameHandle: null,
    basePositions: null,
    mouseX: 0,
    mouseY: 0,
    phase: 0,
    lastTs: 0,
    canvasWrap: null
  };

  function getThemeAmbientColors() {
    const theme = document.documentElement.getAttribute('data-v41-theme') || 'clinical-night';
    if (theme === 'pearl-light') {
      return { p1: 0x0284c7, p2: 0x0d9488, line: 0x0369a1, opacity: 0.42 };
    }
    if (theme === 'cardiac-emerald') {
      return { p1: 0x10b981, p2: 0x38bdf8, line: 0x34d399, opacity: 0.52 };
    }
    if (theme === 'oled-night') {
      return { p1: 0x22d3ee, p2: 0xf43f5e, line: 0x38bdf8, opacity: 0.56 };
    }
    return { p1: 0x38bdf8, p2: 0x10b981, line: 0x22d3ee, opacity: 0.48 };
  }

  async function initHomeAmbient() {
    if (homeAmbient.mounted || prefersReducedMotion) return;
    const hub = document.getElementById('v41BentoHome') || document.getElementById('v41HomeHub');
    if (!hub) return;
    const cfg = getQualityConfig();
    if (cfg.ambientParticles <= 0) return;

    homeAmbient.mounted = true;
    const wrap = document.createElement('div');
    wrap.id = 'v45HomePulseBg';
    wrap.setAttribute('aria-hidden', 'true');
    const aurora = document.getElementById('v41Aurora');
    if (aurora && aurora.parentNode) {
      aurora.parentNode.insertBefore(wrap, aurora.nextSibling);
    } else {
      document.body.insertBefore(wrap, document.body.firstChild);
    }
    homeAmbient.canvasWrap = wrap;

    let deps;
    try {
      deps = await loadThree(false);
    } catch (e) {
      homeAmbient.mounted = false;
      return;
    }

    const THREE = deps.THREE;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'low-power'
      });
    } catch (e) {
      return;
    }

    renderer.setPixelRatio(Math.min(cfg.dpr, 1.5));
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    wrap.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, 1, 0.1, 80);
    camera.position.set(0, 2.2, 11.5);
    camera.lookAt(0, 0, 0);

    const targetCount = Math.max(1, cfg.ambientParticles);
    const cols = Math.max(1, Math.ceil(Math.sqrt(targetCount * (isMobile ? 1.5 : 2))));
    const rows = Math.max(1, Math.ceil(targetCount / cols));
    const count = cols * rows;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const basePos = new Float32Array(count * 3);
    const pal = getThemeAmbientColors();
    const c1 = new THREE.Color(pal.p1);
    const c2 = new THREE.Color(pal.p2);
    const tmp = new THREE.Color();

    let ptr = 0;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c / (cols - 1) - 0.5) * 19.0;
        const z = (r / (rows - 1) - 0.5) * 9.5;
        const y = -0.8;
        positions[ptr] = basePos[ptr] = x;
        positions[ptr + 1] = basePos[ptr + 1] = y;
        positions[ptr + 2] = basePos[ptr + 2] = z;

        tmp.copy(c1).lerp(c2, c / (cols - 1));
        colors[ptr] = tmp.r;
        colors[ptr + 1] = tmp.g;
        colors[ptr + 2] = tmp.b;
        ptr += 3;
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const mat = new THREE.PointsMaterial({
      size: isMobile ? 0.12 : 0.10,
      vertexColors: true,
      transparent: true,
      opacity: pal.opacity,
      depthWrite: false
    });

    const points = new THREE.Points(geo, mat);
    scene.add(points);

    // Subtle 3D ECG Ribbon Line gliding across the particle field
    const ribbonSegs = 96;
    const ribbonPos = new Float32Array(ribbonSegs * 3);
    const ribbonGeo = new THREE.BufferGeometry();
    ribbonGeo.setAttribute('position', new THREE.BufferAttribute(ribbonPos, 3));
    const ribbonMat = new THREE.LineBasicMaterial({
      color: pal.line,
      transparent: true,
      opacity: 0.42
    });
    const waveLine = new THREE.Line(ribbonGeo, ribbonMat);
    scene.add(waveLine);

    homeAmbient.renderer = renderer;
    homeAmbient.scene = scene;
    homeAmbient.camera = camera;
    homeAmbient.points = points;
    homeAmbient.particleCount = count;
    homeAmbient.waveLine = waveLine;
    homeAmbient.basePositions = basePos;

    function resizeAmbient() {
      if (!homeAmbient.canvasWrap || !homeAmbient.renderer) return;
      const w = Math.max(240, homeAmbient.canvasWrap.clientWidth || window.innerWidth);
      const h = Math.max(220, homeAmbient.canvasWrap.clientHeight || 420);
      homeAmbient.camera.aspect = w / h;
      homeAmbient.camera.updateProjectionMatrix();
      homeAmbient.renderer.setSize(w, h, false);
    }
    resizeAmbient();
    window.addEventListener('resize', resizeAmbient);

    window.addEventListener('pointermove', (ev) => {
      if (!homeAmbient.running || window.__v49IsScrolling) return;
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      homeAmbient.mouseX = (ev.clientX / Math.max(1, window.innerWidth) - 0.5) * 1.4;
      homeAmbient.mouseY = (ev.clientY / Math.max(1, window.innerHeight) - 0.5) * 0.7;
    }, { passive: true });

    // React to theme switches cleanly
    const themeObs = new MutationObserver(() => {
      const p = getThemeAmbientColors();
      if (homeAmbient.points && homeAmbient.points.material) {
        homeAmbient.points.material.opacity = p.opacity;
      }
      if (homeAmbient.waveLine && homeAmbient.waveLine.material) {
        homeAmbient.waveLine.material.color.setHex(p.line);
      }
    });
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-v41-theme'] });

    function ecgEnvelope(u) {
      const t = ((u % 1) + 1) % 1;
      const p = 0.14 * Math.exp(-Math.pow((t - 0.16) / 0.032, 2));
      const q = -0.16 * Math.exp(-Math.pow((t - 0.28) / 0.012, 2));
      const r = 1.25 * Math.exp(-Math.pow((t - 0.31) / 0.014, 2));
      const s = -0.34 * Math.exp(-Math.pow((t - 0.345) / 0.015, 2));
      const tw = 0.32 * Math.exp(-Math.pow((t - 0.54) / 0.055, 2));
      return p + q + r + s + tw;
    }

    function stepAmbient() {
      if (!homeAmbient.running || !isHomeHubVisible()) {
        homeAmbient.running = false;
        return;
      }
      // Yield CPU/GPU frames while user is actively scrolling for buttery-smooth scroll
      if (window.__v49IsScrolling) {
        homeAmbient.lastTs = performance.now();
        homeAmbient.frameHandle = scheduleNextFrame(homeAmbient.renderer, isSoftwareGl, stepAmbient);
        return;
      }
      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.008, (now - homeAmbient.lastTs) / 1000));
      homeAmbient.lastTs = now;

      let bpm = 72;
      try {
        const diag = window.V42Heart && window.V42Heart.getDiagnostics ? window.V42Heart.getDiagnostics() : null;
        if (diag && diag.bpm) bpm = diag.bpm;
      } catch (e) {}

      homeAmbient.phase += dt * (bpm / 60) * 0.42;

      const posAttr = homeAmbient.points.geometry.attributes.position;
      const arr = posAttr.array;
      const base = homeAmbient.basePositions;
      const activeCount = homeAmbient.particleCount * 3;
      for (let i = 0; i < activeCount; i += 3) {
        const bx = base[i];
        const bz = base[i + 2];
        const u = (bx + 9.5) / 19.0 - homeAmbient.phase;
        const pulse = ecgEnvelope(u) * Math.exp(-Math.abs(bz) * 0.34);
        const swell = Math.sin(bx * 0.45 + homeAmbient.phase * 4.2) * 0.14 + Math.cos(bz * 0.65 - homeAmbient.phase * 2.5) * 0.1;
        arr[i + 1] = base[i + 1] + pulse * 0.95 + swell;
      }
      posAttr.needsUpdate = true;

      const rAttr = homeAmbient.waveLine.geometry.attributes.position;
      const rArr = rAttr.array;
      for (let i = 0; i < ribbonSegs; i++) {
        const frac = i / (ribbonSegs - 1);
        const x = (frac - 0.5) * 18.5;
        const y = -0.35 + ecgEnvelope(frac - homeAmbient.phase) * 1.15;
        rArr[i * 3] = x;
        rArr[i * 3 + 1] = y;
        rArr[i * 3 + 2] = 0.2;
      }
      rAttr.needsUpdate = true;

      homeAmbient.camera.position.x += (homeAmbient.mouseX - homeAmbient.camera.position.x) * 0.05;
      homeAmbient.camera.position.y += (2.2 - homeAmbient.mouseY - homeAmbient.camera.position.y) * 0.05;
      homeAmbient.camera.lookAt(0, -0.3, 0);

      homeAmbient.renderer.render(homeAmbient.scene, homeAmbient.camera);
      homeAmbient.frameHandle = scheduleNextFrame(homeAmbient.renderer, isSoftwareGl, stepAmbient);
    }

    registerScene('home-ambient', {
      pause: () => {
        homeAmbient.running = false;
        cancelScheduledFrame(homeAmbient.frameHandle);
        homeAmbient.frameHandle = null;
        if (homeAmbient.canvasWrap) homeAmbient.canvasWrap.style.display = 'none';
      },
      resume: () => {
        if (homeAmbient.running || prefersReducedMotion || activeSceneId || !isHomeHubVisible() || getQualityConfig().ambientParticles <= 0) return;
        if (homeAmbient.canvasWrap) homeAmbient.canvasWrap.style.display = 'block';
        homeAmbient.running = true;
        homeAmbient.lastTs = performance.now();
        stepAmbient();
      },
      setQuality: (nextCfg) => {
        if (!nextCfg || nextCfg.ambientParticles <= 0) {
          homeAmbient.running = false;
          cancelScheduledFrame(homeAmbient.frameHandle);
          homeAmbient.frameHandle = null;
          if (homeAmbient.canvasWrap) homeAmbient.canvasWrap.style.display = 'none';
        } else {
          if (homeAmbient.points && homeAmbient.points.geometry) {
            homeAmbient.particleCount = Math.min(nextCfg.ambientParticles, homeAmbient.points.geometry.attributes.position.count);
            homeAmbient.points.geometry.setDrawRange(0, homeAmbient.particleCount);
          }
          if (!activeSceneId && isHomeHubVisible() && !homeAmbient.running) {
            if (homeAmbient.canvasWrap) homeAmbient.canvasWrap.style.display = 'block';
            homeAmbient.running = true;
            homeAmbient.lastTs = performance.now();
            stepAmbient();
          }
        }
      }
    });

    if (getQualityConfig().ambientParticles > 0 && !activeSceneId && isHomeHubVisible()) {
      if (homeAmbient.canvasWrap) homeAmbient.canvasWrap.style.display = 'block';
      homeAmbient.running = true;
      homeAmbient.lastTs = performance.now();
      stepAmbient();
    } else if (homeAmbient.canvasWrap) {
      homeAmbient.canvasWrap.style.display = 'none';
    }
  }

  // Smooth 3D Depth Tilt & Specular Sheen on Metro Live Tiles (rAF-throttled, mouse-only, scroll-paused, cached rect)
  function initMetroTileDepthFX() {
    if (prefersReducedMotion || isMobile) return;
    let rafId = 0;
    let lastEv = null;
    let cachedTile = null;
    let cachedRect = null;
    window.addEventListener('scroll', () => { cachedTile = null; cachedRect = null; }, { passive: true });

    document.addEventListener('pointermove', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      if (window.__v49IsScrolling || document.body.classList.contains('v41-motion-low')) return;
      lastEv = ev;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!lastEv || window.__v49IsScrolling) return;
        const tile = lastEv.target && lastEv.target.closest ? lastEv.target.closest('.v43-live-tile, .v41-tile') : null;
        if (!tile) { cachedTile = null; cachedRect = null; return; }
        if (tile !== cachedTile || !cachedRect) {
          cachedTile = tile;
          cachedRect = tile.getBoundingClientRect();
        }
        const r = cachedRect;
        if (!r || !r.width || !r.height) return;
        const rx = ((lastEv.clientY - r.top) / r.height - 0.5) * -6.5;
        const ry = ((lastEv.clientX - r.left) / r.width - 0.5) * 7.5;
        tile.style.setProperty('--v45-rx', rx.toFixed(2) + 'deg');
        tile.style.setProperty('--v45-ry', ry.toFixed(2) + 'deg');
        tile.style.setProperty('--v45-mx', (((lastEv.clientX - r.left) / r.width) * 100).toFixed(1) + '%');
        tile.style.setProperty('--v45-my', (((lastEv.clientY - r.top) / r.height) * 100).toFixed(1) + '%');
      });
    }, { passive: true });

    document.addEventListener('pointerout', (ev) => {
      const tile = ev.target && ev.target.closest ? ev.target.closest('.v43-live-tile, .v41-tile') : null;
      if (!tile) return;
      if (ev.relatedTarget && tile.contains(ev.relatedTarget)) return;
      if (tile === cachedTile) { cachedTile = null; cachedRect = null; }
      tile.style.removeProperty('--v45-rx');
      tile.style.removeProperty('--v45-ry');
    }, { passive: true });
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      scenes.forEach((h) => { try { if (h.pause) h.pause(); } catch (e) {} });
    } else if (activeSceneId) {
      const cur = scenes.get(activeSceneId);
      if (cur && cur.resume) { try { cur.resume(); } catch (e) {} }
    } else if (isHomeHubVisible()) {
      const amb = scenes.get('home-ambient');
      if (amb && amb.resume) { try { amb.resume(); } catch (e) {} }
    }
  });

  window.V45Audio = V45Audio;
  window.V45ThreeCore = {
    isSoftwareGl,
    isMobile,
    prefersReducedMotion,
    loadThree,
    getQualityConfig,
    setQualityMode,
    cycleQualityMode,
    qualityLabelFa,
    onQualityChange,
    registerScene,
    claimActive,
    releaseActive,
    scheduleNextFrame,
    cancelScheduledFrame,
    initHomeAmbient,
    syncHomeAmbient
  };

  function bootV45Core() {
    initMetroTileDepthFX();
    // Wait briefly so v41-bento-redesign mounts #v41BentoHome first
    window.setTimeout(() => { initHomeAmbient(); }, 450);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootV45Core);
  } else {
    bootV45Core();
  }
})();

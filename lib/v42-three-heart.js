/* ============================================================================
 * Cardiac Nursing System v42 — Procedural Three.js 3D Beating Heart Studio
 * - Android PWABuilder (TWA / WebView) & GitHub Pages Resilient Architecture:
 *   * Classic IIFE entrypoint (never silently fails on importmap/module errors)
 *   * Multi-tier Three.js loader: relative ./vendor/three/* (no importmap needed)
 *     with HTTPS CDN fallback + timeout guard
 *   * Progressive WebGL2 -> WebGL1 renderer creation ladder for mobile GPUs
 *   * ResizeObserver + visibilitychange + pageshow + orientationchange lifecycle
 *   * Non-zero container dimension guard & automatic GPU context-loss recovery
 *   * Interactive 2D anatomical SVG + clinical diagnostic fallback + Retry CTA
 * - 12-Part Composite Procedural Anatomical Heart (THREE.Group, PBR materials)
 * - Procedural CanvasTexture myocardial fiber albedo (sRGB), bump & roughness
 * - Smooth Damped Anatomical Cutaway revealing LV/RV chambers, septum & valves
 * - Coronary Ischemia / STEMI Territory Visualizer (LAD, RCA, LCx) + Plaque Ring
 * - InstancedMesh Hemodynamic & Conduction Flow (zero per-frame GC)
 * - Single-Context Dual-Mode: Live Bento Home Widget <-> 100vw Fullscreen Studio
 * - Studio PBR Lighting (RoomEnvironment + ACESFilmic + Warm/Cool + FogExp2)
 * - Software WebGL Guard (afterDraw fence-sync pacing) + 4-Theme Synchronization
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  // Resolve app base URL reliably across GitHub Pages subpaths, Render, localhost & Android TWA/WebView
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
  const isAndroid = /Android/i.test(UA);
  const isAndroidWebView = /\bwv\b/i.test(UA)
    || (isAndroid && /Version\/[\d.]+/i.test(UA))
    || location.hostname === 'appassets.androidplatform.net'
    || location.protocol === 'file:';
  const isMobileViewport = isAndroid || /iPhone|iPad|iPod|Mobile/i.test(UA);

  // Clinical Territories & Rhythms
  const TERRITORIES = {
    normal: {
      id: 'normal',
      label: 'پرفیوژن طبیعی',
      short: 'طبیعی',
      leads: 'بدون تغییر ST',
      artery: 'تمامی عروق کرونری باز (TIMI 3)',
      nursing: 'پایش روتین ریتم، علائم حیاتی و برون‌ده ادراری در بخش قلب.',
      query: 'پایش استاندارد پرستاری ریتم قلب و همودینامیک در بخش CCU بر اساس گایدلاین AHA'
    },
    anterior_lad: {
      id: 'anterior_lad',
      label: 'ایسکمی قدامی (LAD)',
      short: 'LAD قدامی',
      leads: 'V1 – V4 (ST Elevation)',
      artery: 'شریان نزولی قدامی چپ (LAD)',
      nursing: 'خطر بالای نارسایی حاد بطن چپ، ادم ریه و VT/VF؛ آمادگی برای Primary PCI و پایش نزدیک فشارخون و SpO2.',
      query: 'گایدلاین AHA و ESC مراقبت فوری پرستاری در Anterior STEMI ناشی از انسداد LAD و عوارض آن'
    },
    inferior_rca: {
      id: 'inferior_rca',
      label: 'ایسکمی تحتانی (RCA)',
      short: 'RCA تحتانی',
      leads: 'II, III, aVF (+ چک V4R)',
      artery: 'شریان کرونری راست (RCA)',
      nursing: 'احتمال درگیری بطن راست و بلوک AV! پیش از نیتروگلیسیرین حتماً لید V4R بگیرید و به افت فشار شدید حساس باشید.',
      query: 'گایدلاین AHA مراقبت پرستاری Inferior STEMI انسداد RCA، درگیری بطن راست V4R و منع نیتروگلیسیرین'
    },
    lateral_lcx: {
      id: 'lateral_lcx',
      label: 'ایسکمی جانبی (LCx)',
      short: 'LCx جانبی',
      leads: 'I, aVL, V5 – V6',
      artery: 'شریان چرخشی چپ (LCx)',
      nursing: 'پایش لیدهای خلفی (V7–V9) در صورت افت ST در V1–V3، کنترل ریتم و پیگیری سریع تروپونین سریال.',
      query: 'گایدلاین ESC و AHA مدیریت پرستاری Lateral و Posterior STEMI ناشی از انسداد شریان LCx'
    }
  };

  const RHYTHMS = {
    sinus_72: { id: 'sinus_72', label: 'سینوسی ۷۲', bpm: 72, irregular: false },
    tachy_130: { id: 'tachy_130', label: 'تاکی ۱۳۰', bpm: 130, irregular: false },
    afib_115: { id: 'afib_115', label: 'AFib نامنظم', bpm: 115, irregular: true },
    brady_48: { id: 'brady_48', label: 'برادی ۴۸', bpm: 48, irregular: false }
  };

  const CAMERA_PRESETS = {
    anterior: { pos: [0.22, 0.36, 5.55], target: [0, 0.1, 0] },
    coronary: { pos: [2.85, 0.52, 4.15], target: [0.08, 0.02, 0.12] },
    valves: { pos: [-1.85, 1.55, 4.35], target: [0, 0.22, 0] },
    inferior: { pos: [-3.15, -0.58, 3.85], target: [0, -0.08, 0] }
  };

  const ANATOMY_INFO = {
    lv_wall: {
      title: 'بطن چپ (Left Ventricle)',
      detail: 'پمپ اصلی گردش خون سیستمیک با ضخامت عضلانی بالا؛ انسداد LAD بیشترین افت کسر جهشی (LVEF) را در این دیواره ایجاد می‌کند.'
    },
    rv_wall: {
      title: 'بطن راست (Right Ventricle)',
      detail: 'مسئول پمپاژ خون به شریان ریوی؛ در MI تحتانی (RCA) به پیش‌بار وابسته است و نیترات می‌تواند باعث شوک شود.'
    },
    aorta: {
      title: 'قوس آئورت و شاخه‌های اصلی',
      detail: 'خروج خون اکسیژن‌دار به مغز و اندام‌ها؛ پایش اختلاف فشارخون دو دست و صدای سمعی دریچه آئورت حیاتی است.'
    },
    pulmonary: {
      title: 'تنه و شریان‌های ریوی',
      detail: 'انتقال خون کم‌اکسیژن از بطن راست به ریه‌ها؛ در آمبولی ریه یا فشار ریوی بالا دچار اتساع می‌شود.'
    },
    atria: {
      title: 'دهلیزهای چپ و راست',
      detail: 'محل گره SA و منشأ فیبریلاسیون دهلیزی (AFib)؛ اتساع دهلیز چپ خطر ترومبوز گوشک و سکته مغزی را بالا می‌برد.'
    },
    lad: {
      title: 'شریان LAD (نزولی قدامی چپ)',
      detail: 'خون‌رسانی به دیواره قدامی بطن چپ و دوسوم قدامی سپتوم؛ انسداد آن در لیدهای V1–V4 با ST Elevation دیده می‌شود.'
    },
    lcx: {
      title: 'شریان LCx (چرخشی چپ)',
      detail: 'خون‌رسانی به دیواره جانبی و خلفی بطن چپ؛ انسداد آن تغییرات ST را در I, aVL, V5–V6 ایجاد می‌کند.'
    },
    rca: {
      title: 'شریان RCA (کرونری راست)',
      detail: 'خون‌رسانی به دیواره تحتانی، بطن راست و گره AV؛ انسداد آن با تغییرات II, III, aVF و خطر برادی‌کاردی/بلوک همراه است.'
    },
    valves: {
      title: 'دریچه‌های قلبی (میترال، آئورت، تری‌کاسپید)',
      detail: 'کنترل جریان یک‌طرفه خون در سیستول و دیاستول؛ با اسلایدر «برش آناتومیک» ساختار داخلی حفره‌ها و دریچه‌ها آشکار می‌شود.'
    }
  };

  const FAILURE_COPY = {
    NO_WEBGL: {
      title: 'شتاب‌دهنده گرافیکی WebGL در دسترس نیست',
      hint: 'مرورگر یا WebView فعلی از WebGL پشتیبانی نمی‌کند؛ نمای آناتومیک دوبعدی جایگزین و تمام سناریوهای ایسکمی فعال است.'
    },
    THREE_LOAD_FAILED: {
      title: 'بارگذاری موتور سه‌بعدی (Three.js) ناموفق بود',
      hint: 'فایل‌های ماژول سه‌بعدی در این محیط بارگذاری نشدند (عدم دسترسی شبکه یا محدودیت کش WebView).'
    },
    CONTEXT_CREATE_FAILED: {
      title: 'ایجاد بستر گرافیکی WebGL با خطا مواجه شد',
      hint: 'درایور گرافیکی دستگاه یا حافظه WebView اجازه ایجاد کانتکست سه‌بعدی را نداد.'
    },
    CONTEXT_LOST: {
      title: 'ارتباط گرافیکی WebGL به‌صورت موقت قطع شد',
      hint: 'سیستم‌عامل اندروید منابع گرافیکی پس‌زمینه را آزاد کرد؛ برای راه‌اندازی مجدد دکمه زیر را لمس کنید.'
    },
    ZERO_CONTAINER: {
      title: 'ابعاد کادر نمایش سه‌بعدی هنوز آماده نیست',
      hint: 'کانتینر نمایش در زمان چیدمان اندازه صفر داشت؛ لمس دکمه زیر صحنه را مجدد اندازه‌گیری می‌کند.'
    },
    RENDER_ERROR: {
      title: 'خطا در ترسیم صحنه سه‌بعدی قلب',
      hint: 'نمای جایگزین دوبعدی فعال شد تا سایر بخش‌های بالینی بدون اختلال کار کنند.'
    }
  };

  // Single WebGL capability + Software-WebGL probe (never create multiple probe contexts)
  function probeWebGL() {
    try {
      const probe = document.createElement('canvas');
      const opts = { failIfMajorPerformanceCaveat: false };
      let version = 'none';
      let gl = null;
      try {
        gl = probe.getContext('webgl2', opts);
        if (gl) version = 'webgl2';
      } catch (e) {}
      if (!gl) {
        try {
          gl = probe.getContext('webgl', opts) || probe.getContext('experimental-webgl', opts);
          if (gl) version = 'webgl';
        } catch (e) {}
      }
      if (!gl) {
        return { supported: false, software: true, version: 'none', gpu: '' };
      }
      let gpu = '';
      try {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        gpu = String(gl.getParameter(param) || '');
      } catch (e) {}
      let maxTex = 2048;
      try {
        maxTex = Number(gl.getParameter(gl.MAX_TEXTURE_SIZE)) || 2048;
      } catch (e) {}
      try {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      } catch (e) {}
      return {
        supported: true,
        software: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
        version,
        gpu,
        maxTex
      };
    } catch (e) {
      return { supported: false, software: true, version: 'none', gpu: '', maxTex: 1024 };
    }
  }

  let webglInfo = probeWebGL();
  let isSoftwareGl = webglInfo.software;

  // Dynamic ES module loader with timeout + multi-tier fallback (Zero importmap dependency!)
  let cachedThreeDeps = null;
  let threeLoadPromise = null;

  function importWithTimeout(url, timeoutMs) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = window.setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error('Timeout loading ' + url));
        }
      }, timeoutMs);

      let p;
      try {
        // Use indirect dynamic import so older parsers don't reject the classic script prematurely
        p = (new Function('u', 'return import(u);'))(url);
      } catch (err) {
        window.clearTimeout(timer);
        reject(new Error('Dynamic import unsupported: ' + (err && err.message ? err.message : String(err))));
        return;
      }

      Promise.resolve(p).then((mod) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(mod);
        }
      }).catch((err) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          reject(err);
        }
      });
    });
  }

  async function tryLoadTier(label, urls, timeoutMs) {
    const [threeMod, orbitMod] = await Promise.all([
      importWithTimeout(urls.three, timeoutMs),
      importWithTimeout(urls.orbit, timeoutMs)
    ]);
    if (!threeMod || !threeMod.WebGLRenderer || !orbitMod || !orbitMod.OrbitControls) {
      throw new Error('Invalid Three.js exports from ' + label);
    }
    let RoomEnvironment = null;
    try {
      const envMod = await importWithTimeout(urls.roomEnv, Math.min(timeoutMs, 6000));
      RoomEnvironment = (envMod && envMod.RoomEnvironment) ? envMod.RoomEnvironment : null;
    } catch (e) {
      RoomEnvironment = null;
    }
    return {
      THREE: threeMod,
      OrbitControls: orbitMod.OrbitControls,
      RoomEnvironment,
      source: label
    };
  }

  function loadThreeModules(forceReload) {
    if (cachedThreeDeps && !forceReload) {
      return Promise.resolve(cachedThreeDeps);
    }
    if (threeLoadPromise && !forceReload) {
      return threeLoadPromise;
    }

    threeLoadPromise = (async () => {
      const localBase = new URL('vendor/three/', APP_BASE_URL).href;
      const tiers = [
        {
          label: 'local-vendor',
          timeout: 9000,
          urls: {
            three: localBase + 'three.module.js',
            orbit: localBase + 'OrbitControls.js',
            roomEnv: localBase + 'RoomEnvironment.js'
          }
        },
        {
          label: 'esm-cdn',
          timeout: 12000,
          urls: {
            three: 'https://esm.sh/three@0.187.0',
            orbit: 'https://esm.sh/three@0.187.0/examples/jsm/controls/OrbitControls.js',
            roomEnv: 'https://esm.sh/three@0.187.0/examples/jsm/environments/RoomEnvironment.js'
          }
        }
      ];

      const errors = [];
      for (const tier of tiers) {
        try {
          const deps = await tryLoadTier(tier.label, tier.urls, tier.timeout);
          cachedThreeDeps = deps;
          return deps;
        } catch (err) {
          errors.push(tier.label + ': ' + (err && err.message ? err.message : String(err)));
        }
      }
      threeLoadPromise = null;
      throw new Error(errors.join(' | '));
    })();

    return threeLoadPromise;
  }

  // Interactive 2D Anatomical SVG Preview (used for both initial loading and WebGL fallback)
  function buildInteractiveHeartSvg(territoryId, bpm) {
    const isLad = territoryId === 'anterior_lad';
    const isRca = territoryId === 'inferior_rca';
    const isLcx = territoryId === 'lateral_lcx';
    const ladColor = isLad ? '#facc15' : '#ef4444';
    const rcaColor = isRca ? '#facc15' : '#f43f5e';
    const lcxColor = isLcx ? '#facc15' : '#e11d48';

    return ''
      + '<svg class="v42-fb-svg" viewBox="0 0 220 200" role="img" aria-label="نمای شماتیک آناتومیک قلب و عروق کرونری">'
      + '  <defs>'
      + '    <radialGradient id="v42FbMyo" cx="46%" cy="38%" r="62%">'
      + '      <stop offset="0%" stop-color="#c8374c"/>'
      + '      <stop offset="65%" stop-color="#8e1c2e"/>'
      + '      <stop offset="100%" stop-color="#581020"/>'
      + '    </radialGradient>'
      + '    <radialGradient id="v42FbIsch" cx="50%" cy="50%" r="50%">'
      + '      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.72"/>'
      + '      <stop offset="100%" stop-color="#4c1d95" stop-opacity="0"/>'
      + '    </radialGradient>'
      + '  </defs>'
      + '  <!-- Great Vessels (Aorta, Pulmonary, SVC) -->'
      + '  <path d="M84 62 C78 30, 102 18, 122 28 C134 34, 138 50, 134 68" fill="none" stroke="#d94858" stroke-width="14" stroke-linecap="round"/>'
      + '  <path d="M68 30 L72 68" fill="none" stroke="#3b5998" stroke-width="11" stroke-linecap="round"/>'
      + '  <path d="M106 72 C110 48, 132 46, 152 54" fill="none" stroke="#4b6cb7" stroke-width="11" stroke-linecap="round"/>'
      + '  <!-- Myocardium Silhouette -->'
      + '  <path d="M62 84 C56 62, 80 54, 102 64 C126 54, 158 66, 154 96 C150 132, 126 164, 108 178 C92 162, 66 130, 62 84 Z" fill="url(#v42FbMyo)" stroke="rgba(255,255,255,0.18)" stroke-width="1.6"/>'
      + '  <!-- Dynamic Ischemia Zone -->'
      + (isLad ? '<ellipse cx="118" cy="126" rx="26" ry="30" fill="url(#v42FbIsch)"/>' : '')
      + (isRca ? '<ellipse cx="92" cy="148" rx="28" ry="20" fill="url(#v42FbIsch)"/>' : '')
      + (isLcx ? '<ellipse cx="142" cy="112" rx="18" ry="26" fill="url(#v42FbIsch)"/>' : '')
      + '  <!-- Coronary Arteries: LAD, LCx, RCA -->'
      + '  <path d="M108 76 C110 100, 114 128, 110 164" fill="none" stroke="' + ladColor + '" stroke-width="' + (isLad ? '4.4' : '2.8') + '" stroke-linecap="round"/>'
      + '  <path d="M111 102 C124 108, 134 118, 140 130" fill="none" stroke="' + ladColor + '" stroke-width="' + (isLad ? '3' : '2') + '" stroke-linecap="round"/>'
      + '  <path d="M110 78 C128 80, 146 92, 148 118" fill="none" stroke="' + lcxColor + '" stroke-width="' + (isLcx ? '4.2' : '2.6') + '" stroke-linecap="round"/>'
      + '  <path d="M98 78 C78 88, 68 112, 82 142 C90 156, 102 166, 112 168" fill="none" stroke="' + rcaColor + '" stroke-width="' + (isRca ? '4.2' : '2.6') + '" stroke-linecap="round"/>'
      + (isLad ? '<circle cx="112" cy="106" r="6" fill="none" stroke="#facc15" stroke-width="2.5"/>' : '')
      + (isRca ? '<circle cx="74" cy="126" r="6" fill="none" stroke="#facc15" stroke-width="2.5"/>' : '')
      + (isLcx ? '<circle cx="142" cy="96" r="6" fill="none" stroke="#facc15" stroke-width="2.5"/>' : '')
      + '  <!-- Subtle ECG baseline -->'
      + '  <path d="M22 186 L74 186 L82 178 L88 192 L96 168 L104 194 L112 184 L132 184 L198 186" fill="none" stroke="#10b981" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity="0.85"/>'
      + '  <text x="196" y="176" text-anchor="end" fill="#34d399" font-size="11" font-family="monospace" font-weight="700">' + esc(String(bpm || 72)) + ' BPM</text>'
      + '</svg>';
  }

  // Procedural CanvasTexture Generators (Zero external 404 assets!)
  function createMyocardiumTextures(THREE, maxAniso) {
    const size = isAndroidWebView ? 192 : 256;
    const colCanvas = document.createElement('canvas');
    colCanvas.width = size;
    colCanvas.height = size;
    const cctx = colCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');

    if (cctx && bctx) {
      const grad = cctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#a62639');
      grad.addColorStop(0.5, '#8e1c2e');
      grad.addColorStop(1, '#731526');
      cctx.fillStyle = grad;
      cctx.fillRect(0, 0, size, size);

      bctx.fillStyle = '#808080';
      bctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 140; i++) {
        const y = (i / 140) * size;
        const amp = 4 + (i % 7);
        cctx.beginPath();
        bctx.beginPath();
        for (let x = 0; x <= size; x += 16) {
          const yy = y + Math.sin((x / size) * Math.PI * 2 + i * 0.35) * amp;
          if (x === 0) { cctx.moveTo(x, yy); bctx.moveTo(x, yy); }
          else { cctx.lineTo(x, yy); bctx.lineTo(x, yy); }
        }
        cctx.strokeStyle = i % 3 === 0 ? 'rgba(220, 95, 112, 0.14)' : 'rgba(65, 8, 18, 0.18)';
        cctx.lineWidth = 1.4;
        cctx.stroke();

        bctx.strokeStyle = i % 2 === 0 ? 'rgba(225,225,225,0.22)' : 'rgba(35,35,35,0.24)';
        bctx.lineWidth = 1.6;
        bctx.stroke();
      }
    }

    const albedo = new THREE.CanvasTexture(colCanvas);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
    albedo.repeat.set(2, 2);
    albedo.anisotropy = Math.min(maxAniso || 1, 4);

    const bump = new THREE.CanvasTexture(bumpCanvas);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(2, 2);
    bump.anisotropy = Math.min(maxAniso || 1, 4);

    return { albedo, bump };
  }

  function createContactShadowTexture(THREE) {
    const s = 192;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(s / 2, s / 2, 10, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
      g.addColorStop(0.5, 'rgba(0, 0, 0, 0.22)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  function buildSculptedVentricle(THREE, rx, ry, rz, apexTiltX, bulgeZ) {
    const segW = isAndroidWebView ? 32 : 44;
    const segH = isAndroidWebView ? 26 : 36;
    const geo = new THREE.SphereGeometry(1, segW, segH);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const apexFactor = y < 0 ? Math.max(0.24, 1 + y * 0.62) : (1 - y * 0.08);
      x = x * rx * apexFactor + (y < 0 ? -y * apexTiltX : 0);
      z = z * rz * apexFactor + Math.cos(y * 1.4) * bulgeZ * (z > 0 ? 1 : 0.4);
      y = y * ry;
      const groove = Math.sin(x * 3.8 + y * 2.4) * 0.024;
      pos.setXYZ(i, x + groove, y, z + groove * 0.7);
    }
    geo.computeVertexNormals();
    return geo;
  }

  // --------------------------------------------------------------------------
  // Core Three.js Single-Context Heart Engine (Async Init + Resilient Fallback)
  // --------------------------------------------------------------------------
  class CardiacHeartEngine {
    constructor() {
      this.mode = 'paused'; // 'widget' | 'fullscreen' | 'paused'
      this.status = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback' | 'recovering'
      this.failureCode = '';
      this.failureDetail = '';
      this.loaderSource = '';
      this.glVersion = webglInfo.version;

      this.territory = 'normal';
      this.rhythm = 'sinus_72';
      this.bpm = 72;
      this.targetCutaway = 0;
      this.currentCutaway = 0;
      this.selectedPart = null;

      this.THREE = null;
      this.OrbitControls = null;
      this.RoomEnvironment = null;
      this.fallback = false;
      this.disposed = false;
      this.contextLost = false;
      this.shadersCompiled = false;
      this.running = false;
      this.frameId = 0;
      this.resizeTimer = 0;
      this.contextLostTimer = 0;
      this.activeHost = null;
      this.lastValidSize = { w: 0, h: 0 };

      this.phase = 0;
      this.lastTime = performance.now();
      this.lastRaycastMs = 0;
      this.camAnim = null;

      this.stateListeners = [];
      this.partListeners = [];

      // Scratch objects initialized once Three.js loads
      this._vec3 = null;
      this._mat4 = null;
      this._quat = null;
      this._scale = null;
      this._colorA = null;
      this._pointer = null;
    }

    isContextReady() {
      if (this.fallback || this.disposed || this.contextLost || !this.renderer) return false;
      try {
        const gl = this.renderer.getContext();
        if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
          this.contextLost = true;
          return false;
        }
        return true;
      } catch (e) {
        return false;
      }
    }

    setFallback(code, detail) {
      this.stop();
      this.fallback = true;
      this.status = 'fallback';
      this.failureCode = code || 'RENDER_ERROR';
      this.failureDetail = String(detail || '').slice(0, 220);
      if (this.activeHost) {
        this.renderHostOverlay(this.activeHost);
      }
      this.emitState();
    }

    async bootstrap(forceRetry) {
      if (this.status === 'ready' && !forceRetry && this.isContextReady()) {
        return true;
      }
      if (this.bootstrapPromise && !forceRetry) {
        return this.bootstrapPromise;
      }

      if (forceRetry) {
        this.disposeRendererResources();
        this.fallback = false;
        this.contextLost = false;
        this.shadersCompiled = false;
        this.failureCode = '';
        this.failureDetail = '';
        webglInfo = probeWebGL();
        isSoftwareGl = webglInfo.software;
        this.glVersion = webglInfo.version;
      }

      this.status = 'loading';
      if (this.activeHost) this.renderHostOverlay(this.activeHost);

      this.bootstrapPromise = (async () => {
        if (!webglInfo.supported) {
          this.setFallback('NO_WEBGL', 'WebGL/WebGL2 unavailable in ' + (isAndroidWebView ? 'Android WebView' : 'browser'));
          return false;
        }

        let deps;
        try {
          deps = await loadThreeModules(Boolean(forceRetry));
        } catch (err) {
          this.setFallback('THREE_LOAD_FAILED', err && err.message ? err.message : 'Module import failed');
          return false;
        }

        this.THREE = deps.THREE;
        this.OrbitControls = deps.OrbitControls;
        this.RoomEnvironment = deps.RoomEnvironment;
        this.loaderSource = deps.source;

        const THREE = this.THREE;
        this._vec3 = new THREE.Vector3();
        this._mat4 = new THREE.Matrix4();
        this._quat = new THREE.Quaternion();
        this._scale = new THREE.Vector3();
        this._colorA = new THREE.Color();
        this._pointer = new THREE.Vector2();

        const ok = this.initScene();
        if (!ok) return false;

        this.status = 'ready';
        this.fallback = false;
        if (this.activeHost && this.mode !== 'paused') {
          this.attachCanvasAndStart(this.activeHost);
        }
        this.emitState();
        return true;
      })().finally(() => {
        this.bootstrapPromise = null;
      });

      return this.bootstrapPromise;
    }

    createResilientRenderer() {
      const THREE = this.THREE;
      const attempts = [
        () => new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: isAndroidWebView ? 'default' : 'high-performance',
          alpha: false,
          failIfMajorPerformanceCaveat: false
        }),
        () => new THREE.WebGLRenderer({
          antialias: false,
          powerPreference: 'default',
          alpha: false,
          precision: 'mediump',
          failIfMajorPerformanceCaveat: false
        }),
        () => {
          const canvas = document.createElement('canvas');
          const gl = canvas.getContext('webgl', {
            antialias: false,
            alpha: false,
            depth: true,
            stencil: false,
            preserveDrawingBuffer: false,
            failIfMajorPerformanceCaveat: false
          });
          if (!gl) throw new Error('Explicit WebGL1 getContext returned null');
          return new THREE.WebGLRenderer({ canvas, context: gl, antialias: false, alpha: false, precision: 'mediump' });
        }
      ];

      let lastErr = '';
      for (let i = 0; i < attempts.length; i++) {
        try {
          const r = attempts[i]();
          const gl = r && r.getContext ? r.getContext() : null;
          if (gl && !(typeof gl.isContextLost === 'function' && gl.isContextLost())) {
            this.compatRendererMode = i > 0;
            this.glVersion = (typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext) ? 'webgl2' : 'webgl';
            return r;
          }
          if (r && r.dispose) r.dispose();
        } catch (err) {
          lastErr = err && err.message ? err.message : String(err);
        }
      }
      throw new Error(lastErr || 'All WebGLRenderer initialization attempts failed');
    }

    rebuildEnvironment() {
      if (!this.isContextReady() || !this.scene || !this.RoomEnvironment) return;
      try {
        if (this.envRT) {
          this.envRT.dispose();
          this.envRT = null;
        }
        const THREE = this.THREE;
        const pmrem = new THREE.PMREMGenerator(this.renderer);
        const roomEnv = new this.RoomEnvironment();
        this.envRT = pmrem.fromScene(roomEnv, 0.04);
        this.scene.environment = this.envRT.texture;
        roomEnv.dispose();
        pmrem.dispose();
      } catch (e) {
        // Mobile WebGL1 GPUs without half-float FBO support safely fall back to 3-point lighting
        this.scene.environment = null;
      }
    }

    initScene() {
      const THREE = this.THREE;
      try {
        this.renderer = this.createResilientRenderer();
      } catch (e) {
        this.setFallback('CONTEXT_CREATE_FAILED', e && e.message ? e.message : 'WebGLRenderer error');
        return false;
      }

      if (!this.isContextReady()) {
        this.setFallback('CONTEXT_CREATE_FAILED', 'GL context immediately lost after creation');
        return false;
      }

      try {
        const useShadows = !isSoftwareGl && !this.compatRendererMode && (webglInfo.maxTex || 2048) >= 2048;
        this.useShadows = useShadows;

        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.12;
        const maxDpr = isSoftwareGl ? 1 : (isAndroidWebView ? 1.5 : 2);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
        this.renderer.shadowMap.enabled = useShadows;
        this.renderer.shadowMap.type = THREE.PCFShadowMap;
        this.renderer.debug.onShaderError = (gl, program, glVertexShader, glFragmentShader) => {
          if (!gl || (typeof gl.isContextLost === 'function' && gl.isContextLost())) {
            this.handleContextLost();
            return;
          }
          const progLog = (gl.getProgramInfoLog(program) || '').trim();
          const vLog = (gl.getShaderInfoLog(glVertexShader) || '').trim();
          const fLog = (gl.getShaderInfoLog(glFragmentShader) || '').trim();
          if (progLog || vLog || fLog) {
            console.error('THREE.WebGLProgram Shader Error:', progLog, vLog, fLog);
          } else {
            this.handleContextLost();
          }
        };
        this.renderer.domElement.setAttribute('aria-label', 'مدل سه‌بعدی تعاملی قلب');

        this.scene = new THREE.Scene();
        this.camera = new THREE.PerspectiveCamera(38, 1.35, 0.1, 45);
        this.camera.position.set(0.22, 0.36, 5.55);

        this.rebuildEnvironment();

        // Balanced 3-Point Warm/Cool Studio Lighting
        this.hemiLight = new THREE.HemisphereLight(0x88d4ff, 0x162033, 0.92);
        this.scene.add(this.hemiLight);

        this.keyLight = new THREE.DirectionalLight(0xfff1e2, 1.85);
        this.keyLight.position.set(3.4, 4.6, 3.8);
        if (useShadows) {
          this.keyLight.castShadow = true;
          this.keyLight.shadow.mapSize.set(1024, 1024);
          this.keyLight.shadow.camera.near = 0.5;
          this.keyLight.shadow.camera.far = 16;
          const d = 3.2;
          this.keyLight.shadow.camera.left = -d;
          this.keyLight.shadow.camera.right = d;
          this.keyLight.shadow.camera.top = d;
          this.keyLight.shadow.camera.bottom = -d;
          this.keyLight.shadow.bias = -0.0005;
          this.keyLight.shadow.normalBias = 0.02;
        }
        this.scene.add(this.keyLight);

        this.rimLight = new THREE.DirectionalLight(0x38bdf8, 1.15);
        this.rimLight.position.set(-3.8, 2.2, -3.2);
        this.scene.add(this.rimLight);

        this.underFill = new THREE.PointLight(0x10b981, 0.55, 10, 2);
        this.underFill.position.set(0, -2.4, 1.4);
        this.scene.add(this.underFill);

        // OrbitControls with smooth damping
        this.controls = new this.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = !isSoftwareGl;
        this.controls.dampingFactor = 0.065;
        this.controls.enablePan = false;
        this.controls.minDistance = 2.8;
        this.controls.maxDistance = 8.6;
        this.controls.target.set(0, 0.1, 0);
        this.controls.addEventListener('start', () => {
          this.camAnim = null;
        });

        this.raycaster = new THREE.Raycaster();
        this.raycaster.layers.set(1);
        this.clickableMeshes = [];

        this.buildCompositeHeart();
        this.buildStudioPedestal();
        this.syncThemeColors();
        this.setTerritory(this.territory);

        this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          this.handleContextLost();
        });
        this.renderer.domElement.addEventListener('webglcontextrestored', () => {
          this.handleContextRestored();
        });

        this.pointerDownPos = { x: 0, y: 0 };
        this.renderer.domElement.addEventListener('pointerdown', (e) => {
          this.pointerDownPos.x = e.clientX;
          this.pointerDownPos.y = e.clientY;
        });
        this.renderer.domElement.addEventListener('pointerup', (e) => {
          const dx = Math.abs(e.clientX - this.pointerDownPos.x);
          const dy = Math.abs(e.clientY - this.pointerDownPos.y);
          if (dx < 8 && dy < 8) this.pickAnatomy(e);
        });
        return true;
      } catch (err) {
        this.setFallback('RENDER_ERROR', err && err.message ? err.message : 'Scene build error');
        return false;
      }
    }

    handleContextLost() {
      this.contextLost = true;
      this.shadersCompiled = false;
      this.envRT = null; // Owned by lost GL context
      this.stop();
      this.status = 'recovering';

      if (this.contextLostTimer) window.clearTimeout(this.contextLostTimer);
      if (this.activeHost) this.renderHostOverlay(this.activeHost);

      // On Android WebView, if webglcontextrestored does not fire within 2.2s, expose full diagnostic fallback + Retry
      this.contextLostTimer = window.setTimeout(() => {
        if (this.contextLost && !this.disposed) {
          this.setFallback('CONTEXT_LOST', 'WebGL context was evicted and did not auto-restore');
        }
      }, 2200);
    }

    handleContextRestored() {
      if (this.contextLostTimer) {
        window.clearTimeout(this.contextLostTimer);
        this.contextLostTimer = 0;
      }
      this.contextLost = false;
      this.shadersCompiled = false;
      window.setTimeout(() => {
        if (!this.isContextReady()) return;
        try {
          this.renderer.resetState();
          this.rebuildEnvironment();
          if (this.myoTex) {
            this.myoTex.albedo.needsUpdate = true;
            this.myoTex.bump.needsUpdate = true;
          }
          if (this.shadowTex) this.shadowTex.needsUpdate = true;
          this.syncThemeColors();
          this.fallback = false;
          this.status = 'ready';
          this.failureCode = '';
          this.failureDetail = '';
          if (this.activeHost) {
            this.clearHostOverlay(this.activeHost);
            if (this.renderer.domElement.parentNode !== this.activeHost) {
              this.activeHost.innerHTML = '';
              this.activeHost.appendChild(this.renderer.domElement);
            }
            this.resizeToHost(this.activeHost, true);
          }
          if (this.mode !== 'paused' && !document.hidden) this.start();
          this.emitState();
        } catch (err) {
          this.setFallback('CONTEXT_LOST', err && err.message ? err.message : 'Restore failed');
        }
      }, 0);
    }

    disposeRendererResources() {
      this.stop();
      if (this.resizeTimer) {
        window.clearTimeout(this.resizeTimer);
        this.resizeTimer = 0;
      }
      if (this.contextLostTimer) {
        window.clearTimeout(this.contextLostTimer);
        this.contextLostTimer = 0;
      }
      try { if (this.controls && this.controls.dispose) this.controls.dispose(); } catch (e) {}
      try { if (this.envRT && this.envRT.dispose) this.envRT.dispose(); } catch (e) {}
      try {
        if (this.myoTex) {
          this.myoTex.albedo.dispose();
          this.myoTex.bump.dispose();
        }
      } catch (e) {}
      try { if (this.shadowTex) this.shadowTex.dispose(); } catch (e) {}
      try {
        if (this.scene) {
          this.scene.traverse((obj) => {
            if (obj.geometry && obj.geometry.dispose) obj.geometry.dispose();
            if (obj.material) {
              if (Array.isArray(obj.material)) obj.material.forEach((m) => m && m.dispose && m.dispose());
              else if (obj.material.dispose) obj.material.dispose();
            }
          });
        }
      } catch (e) {}
      try { if (this.renderer && this.renderer.dispose) this.renderer.dispose(); } catch (e) {}
      this.renderer = null;
      this.scene = null;
      this.camera = null;
      this.controls = null;
      this.envRT = null;
      this.myoTex = null;
      this.shadowTex = null;
    }

    registerPickable(mesh, partId) {
      mesh.userData.partId = partId;
      mesh.layers.enable(1);
      this.clickableMeshes.push(mesh);
    }

    buildCompositeHeart() {
      const THREE = this.THREE;
      const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
      const myoTex = createMyocardiumTextures(THREE, maxAniso);
      this.myoTex = myoTex;

      this.heartRoot = new THREE.Group();
      this.heartRoot.position.set(0, 0.14, 0);
      this.scene.add(this.heartRoot);

      this.matLV = new THREE.MeshPhysicalMaterial({
        color: 0xb92b3f,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.035,
        roughness: 0.42,
        metalness: 0.04,
        clearcoat: 0.42,
        clearcoatRoughness: 0.28
      });

      this.matRV = new THREE.MeshPhysicalMaterial({
        color: 0xa6253b,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.03,
        roughness: 0.48,
        metalness: 0.04,
        clearcoat: 0.32,
        clearcoatRoughness: 0.35
      });

      this.matAtria = new THREE.MeshPhysicalMaterial({
        color: 0x8d223c,
        roughness: 0.56,
        metalness: 0.05,
        clearcoat: 0.2
      });

      this.matAorta = new THREE.MeshPhysicalMaterial({
        color: 0xd94858,
        roughness: 0.34,
        metalness: 0.06,
        clearcoat: 0.5
      });

      this.matPulm = new THREE.MeshPhysicalMaterial({
        color: 0x4b6cb7,
        roughness: 0.44,
        metalness: 0.08,
        clearcoat: 0.32
      });

      this.matVena = new THREE.MeshStandardMaterial({
        color: 0x3b5998,
        roughness: 0.55,
        metalness: 0.08
      });

      this.matEndo = new THREE.MeshPhysicalMaterial({
        color: 0x5c1122,
        roughness: 0.28,
        metalness: 0.05,
        clearcoat: 0.55,
        side: THREE.DoubleSide
      });

      this.matValve = new THREE.MeshStandardMaterial({
        color: 0xf1e7dd,
        roughness: 0.36,
        metalness: 0.04,
        side: THREE.DoubleSide
      });

      this.matLAD = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.28, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.4 });
      this.matLCx = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.3, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.35 });
      this.matRCA = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, metalness: 0.12, emissive: 0x220408, emissiveIntensity: 0.35 });

      // 1. Left Ventricle
      const lvGeo = buildSculptedVentricle(THREE, 0.84, 1.1, 0.78, 0.3, 0.09);
      this.lvMesh = new THREE.Mesh(lvGeo, this.matLV);
      this.lvMesh.position.set(0.14, -0.2, -0.04);
      this.lvMesh.rotation.z = -0.24;
      this.lvMesh.castShadow = this.useShadows;
      this.lvMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.lvMesh, 'lv_wall');
      this.heartRoot.add(this.lvMesh);

      // 2. Right Ventricle (glides open during Cutaway)
      this.anteriorShellGroup = new THREE.Group();
      this.heartRoot.add(this.anteriorShellGroup);

      const rvGeo = buildSculptedVentricle(THREE, 0.68, 0.94, 0.6, 0.22, 0.12);
      this.rvMesh = new THREE.Mesh(rvGeo, this.matRV);
      this.rvMesh.position.set(-0.2, -0.16, 0.22);
      this.rvMesh.rotation.set(0.06, -0.22, -0.18);
      this.rvMesh.castShadow = this.useShadows;
      this.rvMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.rvMesh, 'rv_wall');
      this.anteriorShellGroup.add(this.rvMesh);

      // 3. Interior Anatomical Cutaway Core
      this.interiorGroup = new THREE.Group();
      this.interiorGroup.visible = false;
      this.heartRoot.add(this.interiorGroup);

      const septumGeo = new THREE.CapsuleGeometry(0.16, 0.92, 10, 18);
      const septumMesh = new THREE.Mesh(septumGeo, this.matEndo);
      septumMesh.position.set(-0.02, -0.22, 0.12);
      septumMesh.rotation.z = -0.24;
      this.interiorGroup.add(septumMesh);

      const lvCavity = new THREE.Mesh(new THREE.SphereGeometry(0.46, 22, 18), this.matEndo);
      lvCavity.scale.set(0.82, 1.28, 0.72);
      lvCavity.position.set(0.28, -0.2, 0.12);
      lvCavity.rotation.z = -0.24;
      this.interiorGroup.add(lvCavity);

      const rvCavity = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 16), this.matEndo);
      rvCavity.scale.set(0.75, 1.15, 0.65);
      rvCavity.position.set(-0.26, -0.18, 0.24);
      rvCavity.rotation.z = -0.18;
      this.interiorGroup.add(rvCavity);

      this.valvesGroup = new THREE.Group();
      this.valveLeaflets = [];
      const valveSpecs = [
        { name: 'mitral', pos: [0.34, 0.36, 0.08], rot: [Math.PI / 2.2, 0, -0.25], r: 0.2 },
        { name: 'aortic', pos: [0.05, 0.52, 0.16], rot: [Math.PI / 2.4, 0.2, 0], r: 0.16 },
        { name: 'tricuspid', pos: [-0.34, 0.32, 0.24], rot: [Math.PI / 2.2, 0, 0.22], r: 0.21 }
      ];
      valveSpecs.forEach((vs) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(vs.r, 0.032, 10, 24), this.matValve);
        ring.position.set(...vs.pos);
        ring.rotation.set(...vs.rot);
        this.registerPickable(ring, 'valves');
        this.valvesGroup.add(ring);

        for (let k = 0; k < 2; k++) {
          const leaf = new THREE.Mesh(new THREE.CircleGeometry(vs.r * 0.82, 14, 0, Math.PI), this.matValve);
          leaf.position.set(...vs.pos);
          leaf.rotation.set(vs.rot[0], vs.rot[1], vs.rot[2] + k * Math.PI);
          leaf.userData.baseRotX = vs.rot[0];
          leaf.userData.side = k === 0 ? 1 : -1;
          this.valveLeaflets.push(leaf);
          this.valvesGroup.add(leaf);
        }
      });
      this.interiorGroup.add(this.valvesGroup);

      // 4. Left & Right Atria
      this.atriaGroup = new THREE.Group();
      const raMesh = new THREE.Mesh(new THREE.SphereGeometry(0.46, 24, 20), this.matAtria);
      raMesh.scale.set(0.96, 0.92, 0.88);
      raMesh.position.set(-0.56, 0.48, 0.08);
      this.registerPickable(raMesh, 'atria');
      this.atriaGroup.add(raMesh);

      const laMesh = new THREE.Mesh(new THREE.SphereGeometry(0.45, 24, 20), this.matAtria);
      laMesh.scale.set(1.06, 0.84, 0.86);
      laMesh.position.set(0.48, 0.56, -0.22);
      this.registerPickable(laMesh, 'atria');
      this.atriaGroup.add(laMesh);
      this.heartRoot.add(this.atriaGroup);

      // 5. Ascending Aorta, Arch & 3 Superior Branches
      const aortaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.06, 0.42, 0.08),
        new THREE.Vector3(0.16, 0.98, 0.05),
        new THREE.Vector3(0.08, 1.38, -0.08),
        new THREE.Vector3(-0.22, 1.36, -0.32),
        new THREE.Vector3(-0.28, 0.85, -0.52),
        new THREE.Vector3(-0.22, -0.45, -0.56)
      ]);
      const aortaMesh = new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 48, 0.21, 16, false), this.matAorta);
      aortaMesh.castShadow = this.useShadows;
      this.registerPickable(aortaMesh, 'aorta');
      this.heartRoot.add(aortaMesh);

      [
        [[0.08, 1.36, -0.04], [0.02, 1.72, -0.02]],
        [[-0.04, 1.4, -0.14], [-0.08, 1.76, -0.15]],
        [[-0.18, 1.35, -0.26], [-0.26, 1.68, -0.3]]
      ].forEach(([p0, p1]) => {
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(...p0), new THREE.Vector3(...p1)]);
        const br = new THREE.Mesh(new THREE.TubeGeometry(c, 10, 0.068, 10, false), this.matAorta);
        this.registerPickable(br, 'aorta');
        this.heartRoot.add(br);
      });

      // 6. Pulmonary Trunk & Bifurcation
      const pulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.18, 0.34, 0.34),
        new THREE.Vector3(-0.08, 0.82, 0.36),
        new THREE.Vector3(0.28, 0.98, 0.16),
        new THREE.Vector3(0.76, 0.94, -0.08)
      ]);
      const pulmMesh = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 30, 0.17, 14, false), this.matPulm);
      this.registerPickable(pulmMesh, 'pulmonary');
      this.heartRoot.add(pulmMesh);

      const rPulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, 0.94, 0.18),
        new THREE.Vector3(-0.34, 0.92, -0.1),
        new THREE.Vector3(-0.82, 0.86, -0.16)
      ]);
      const rPulmMesh = new THREE.Mesh(new THREE.TubeGeometry(rPulmCurve, 20, 0.13, 12, false), this.matPulm);
      this.registerPickable(rPulmMesh, 'pulmonary');
      this.heartRoot.add(rPulmMesh);

      // 7. Superior & Inferior Vena Cava
      const svcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.62, 1.48, -0.04),
        new THREE.Vector3(-0.6, 0.88, 0.04),
        new THREE.Vector3(-0.56, 0.56, 0.06)
      ]);
      const svcMesh = new THREE.Mesh(new THREE.TubeGeometry(svcCurve, 16, 0.15, 12, false), this.matVena);
      this.registerPickable(svcMesh, 'atria');
      this.heartRoot.add(svcMesh);

      const ivcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.54, 0.14, -0.14),
        new THREE.Vector3(-0.56, -0.82, -0.26)
      ]);
      const ivcMesh = new THREE.Mesh(new THREE.TubeGeometry(ivcCurve, 10, 0.15, 12, false), this.matVena);
      this.heartRoot.add(ivcMesh);

      // 8. Coronary Arterial Tree (LAD, LCx, RCA)
      this.coronaryGroup = new THREE.Group();
      this.heartRoot.add(this.coronaryGroup);

      const ladCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.12, 0.44, 0.56),
        new THREE.Vector3(0.11, 0.14, 0.78),
        new THREE.Vector3(0.2, -0.24, 0.76),
        new THREE.Vector3(0.32, -0.64, 0.56),
        new THREE.Vector3(0.38, -0.92, 0.34)
      ]);
      this.ladMesh = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 36, 0.038, 10, false), this.matLAD);
      this.registerPickable(this.ladMesh, 'lad');
      this.coronaryGroup.add(this.ladMesh);

      const d1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.15, 0.02, 0.78),
        new THREE.Vector3(0.52, -0.14, 0.66),
        new THREE.Vector3(0.76, -0.38, 0.42)
      ]);
      this.d1Mesh = new THREE.Mesh(new THREE.TubeGeometry(d1Curve, 20, 0.024, 8, false), this.matLAD);
      this.registerPickable(this.d1Mesh, 'lad');
      this.coronaryGroup.add(this.d1Mesh);

      const lcxCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.16, 0.44, 0.38),
        new THREE.Vector3(0.62, 0.3, 0.26),
        new THREE.Vector3(0.88, 0.06, -0.06),
        new THREE.Vector3(0.76, -0.22, -0.4),
        new THREE.Vector3(0.4, -0.48, -0.54)
      ]);
      this.lcxMesh = new THREE.Mesh(new THREE.TubeGeometry(lcxCurve, 32, 0.034, 10, false), this.matLCx);
      this.registerPickable(this.lcxMesh, 'lcx');
      this.coronaryGroup.add(this.lcxMesh);

      const om1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.82, 0.14, 0.04),
        new THREE.Vector3(0.88, -0.26, 0.08),
        new THREE.Vector3(0.76, -0.66, 0.06)
      ]);
      this.om1Mesh = new THREE.Mesh(new THREE.TubeGeometry(om1Curve, 18, 0.021, 8, false), this.matLCx);
      this.registerPickable(this.om1Mesh, 'lcx');
      this.coronaryGroup.add(this.om1Mesh);

      const rcaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.4, 0.42),
        new THREE.Vector3(-0.52, 0.22, 0.52),
        new THREE.Vector3(-0.78, -0.14, 0.4),
        new THREE.Vector3(-0.64, -0.58, 0.2),
        new THREE.Vector3(-0.22, -0.88, 0.04),
        new THREE.Vector3(0.16, -0.96, -0.2)
      ]);
      this.rcaMesh = new THREE.Mesh(new THREE.TubeGeometry(rcaCurve, 36, 0.036, 10, false), this.matRCA);
      this.registerPickable(this.rcaMesh, 'rca');
      this.coronaryGroup.add(this.rcaMesh);

      // 9. Dynamic Stenotic Plaque Ring
      this.plaqueMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.4,
        roughness: 0.22,
        metalness: 0.35
      });
      this.plaqueRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.024, 10, 22), this.plaqueMat);
      this.plaqueRing.visible = false;
      this.coronaryGroup.add(this.plaqueRing);

      // 10. Dynamic Ischemic Territory Overlay Patch
      this.ischemiaPatchMat = new THREE.MeshPhysicalMaterial({
        color: 0x4c1d95,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.35,
        roughness: 0.68,
        metalness: 0.02,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      this.ischemiaPatch = new THREE.Mesh(new THREE.SphereGeometry(0.56, 22, 18), this.ischemiaPatchMat);
      this.ischemiaPatch.scale.set(0.95, 1.15, 0.42);
      this.ischemiaPatch.visible = false;
      this.heartRoot.add(this.ischemiaPatch);

      // 11. InstancedMesh Hemodynamic Flow Beads (44 beads, zero GC)
      this.flowPaths = [
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.56, 0.56, 0.06),
          new THREE.Vector3(-0.34, 0.24, 0.22),
          new THREE.Vector3(-0.22, -0.26, 0.24),
          new THREE.Vector3(-0.1, 0.72, 0.32),
          new THREE.Vector3(0.45, 0.94, 0.08)
        ]),
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.46, 0.54, -0.18),
          new THREE.Vector3(0.32, 0.14, 0.08),
          new THREE.Vector3(0.28, -0.42, 0.06),
          new THREE.Vector3(0.12, 0.68, 0.08),
          new THREE.Vector3(0.08, 1.36, -0.08),
          new THREE.Vector3(-0.26, 0.85, -0.5)
        ])
      ];
      this.beadCount = 44;
      const beadGeo = new THREE.SphereGeometry(0.032, 8, 8);
      const beadMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.flowInstanced = new THREE.InstancedMesh(beadGeo, beadMat, this.beadCount);
      this.flowInstanced.frustumCulled = false;
      this.beadSeeds = [];
      for (let i = 0; i < this.beadCount; i++) {
        const isArterial = i >= this.beadCount / 2;
        const seed = {
          pathIdx: isArterial ? 1 : 0,
          offset: (i % (this.beadCount / 2)) / (this.beadCount / 2),
          jitter: ((i * 37) % 10) * 0.005
        };
        this.beadSeeds.push(seed);
        this.flowPaths[seed.pathIdx].getPointAt(seed.offset, this._vec3);
        this._vec3.x += seed.jitter;
        this._vec3.y += seed.jitter * 0.5;
        this._scale.set(0.75, 0.75, 0.75);
        this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
        this.flowInstanced.setMatrixAt(i, this._mat4);
        this._colorA.setHex(isArterial ? 0x34d399 : 0x38bdf8);
        this.flowInstanced.setColorAt(i, this._colorA);
      }
      this.flowInstanced.instanceMatrix.needsUpdate = true;
      if (this.flowInstanced.instanceColor) this.flowInstanced.instanceColor.needsUpdate = true;
      this.flowInstanced.computeBoundingSphere();
      this.heartRoot.add(this.flowInstanced);
    }

    buildStudioPedestal() {
      const THREE = this.THREE;
      const shadowTex = createContactShadowTexture(THREE);
      this.shadowTex = shadowTex;
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.4, 3.4),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.44, depthWrite: false })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.set(0, -1.48, 0);
      this.scene.add(shadowPlane);

      const baseRingPts = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(1.25, 0),
        new THREE.Vector2(1.28, 0.04),
        new THREE.Vector2(1.18, 0.08),
        new THREE.Vector2(0.01, 0.08)
      ];
      const baseGeo = new THREE.LatheGeometry(baseRingPts, 40);
      this.baseMat = new THREE.MeshStandardMaterial({
        color: 0x0f1d32,
        roughness: 0.34,
        metalness: 0.72
      });
      const baseMesh = new THREE.Mesh(baseGeo, this.baseMat);
      baseMesh.position.set(0, -1.56, 0);
      baseMesh.receiveShadow = this.useShadows;
      this.scene.add(baseMesh);

      const accentRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.22, 0.012, 10, 56),
        new THREE.MeshBasicMaterial({ color: 0x10b981 })
      );
      accentRing.rotation.x = Math.PI / 2;
      accentRing.position.set(0, -1.475, 0);
      this.scene.add(accentRing);
    }

    syncThemeColors() {
      if (!this.scene || !this.THREE) return;
      const theme = document.documentElement.getAttribute('data-v41-theme') || 'clinical-night';
      let bgHex = 0x060d18;
      let baseHex = 0x102036;
      if (theme === 'pearl-light') {
        bgHex = 0xe4edf7;
        baseHex = 0xcbd5e1;
      } else if (theme === 'cardiac-emerald') {
        bgHex = 0x041311;
        baseHex = 0x0a2923;
      } else if (theme === 'oled-night') {
        bgHex = 0x020408;
        baseHex = 0x0b1220;
      }
      this.scene.background = new this.THREE.Color(bgHex);
      this.scene.fog = new this.THREE.FogExp2(bgHex, 0.065);
      if (this.baseMat) this.baseMat.color.setHex(baseHex);
    }

    setTerritory(id) {
      if (!TERRITORIES[id]) return;
      this.territory = id;
      if (this.scene && this.matLAD && this.matLCx && this.matRCA) {
        [this.matLAD, this.matLCx, this.matRCA].forEach((m) => {
          m.color.setHex(0xef4444);
          m.emissive.setHex(0x220408);
          m.emissiveIntensity = 0.38;
        });

        if (id === 'normal') {
          this.plaqueRing.visible = false;
          this.ischemiaPatch.visible = false;
        } else if (id === 'anterior_lad') {
          this.matLAD.color.setHex(0xfacc15);
          this.matLAD.emissive.setHex(0xea580c);
          this.matLAD.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(0.14, 0.02, 0.78);
          this.plaqueRing.rotation.set(0.35, 0.1, 0.18);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(0.28, -0.3, 0.5);
          this.ischemiaPatch.rotation.set(0.15, 0.35, -0.2);
          this.ischemiaPatch.visible = true;
        } else if (id === 'inferior_rca') {
          this.matRCA.color.setHex(0xfacc15);
          this.matRCA.emissive.setHex(0xea580c);
          this.matRCA.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(-0.7, -0.32, 0.32);
          this.plaqueRing.rotation.set(0.5, 0.9, 0.1);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(-0.22, -0.74, 0.12);
          this.ischemiaPatch.rotation.set(0.95, -0.3, 0.2);
          this.ischemiaPatch.visible = true;
        } else if (id === 'lateral_lcx') {
          this.matLCx.color.setHex(0xfacc15);
          this.matLCx.emissive.setHex(0xea580c);
          this.matLCx.emissiveIntensity = 1.25;
          this.plaqueRing.position.set(0.8, 0.14, 0.02);
          this.plaqueRing.rotation.set(0.2, 1.35, 0.3);
          this.plaqueRing.visible = true;
          this.ischemiaPatch.position.set(0.7, -0.22, -0.06);
          this.ischemiaPatch.rotation.set(0.1, 1.45, -0.15);
          this.ischemiaPatch.visible = true;
        }
      }
      if (this.fallback && this.activeHost) {
        this.renderHostOverlay(this.activeHost);
      }
      this.emitState();
    }

    setRhythm(id) {
      if (!RHYTHMS[id]) return;
      this.rhythm = id;
      this.bpm = RHYTHMS[id].bpm;
      if (this.fallback && this.activeHost) {
        this.renderHostOverlay(this.activeHost);
      }
      this.emitState();
    }

    syncFromActiveCcuBed() {
      try {
        const beds = Core ? Core.safeJsonParse(localStorage.getItem('V37_WARD_BEDS'), []) : [];
        if (Array.isArray(beds) && beds.length) {
          const active = beds.find((b) => Number(b.hr) > 30) || beds[0];
          const hr = Number(active && active.hr);
          if (hr >= 35 && hr <= 210) {
            this.bpm = Math.round(hr);
            if (hr >= 115) this.rhythm = 'tachy_130';
            else if (hr <= 54) this.rhythm = 'brady_48';
            else this.rhythm = 'sinus_72';
            this.emitState();
          }
        }
      } catch (e) {}
    }

    setCutaway(v) {
      this.targetCutaway = Math.max(0, Math.min(1, Number(v) || 0));
      this.emitState();
    }

    setCameraPreset(presetName) {
      const p = CAMERA_PRESETS[presetName];
      if (!p || !this.camera || !this.THREE) return;
      this.camAnim = {
        pos: new this.THREE.Vector3(...p.pos),
        target: new this.THREE.Vector3(...p.target)
      };
    }

    pickAnatomy(ev) {
      const now = performance.now();
      if (now - this.lastRaycastMs < 60 || !this.camera || !this.renderer || !this._pointer) return;
      this.lastRaycastMs = now;

      const rect = this.renderer.domElement.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      this._pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      this._pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;

      this.raycaster.setFromCamera(this._pointer, this.camera);
      const hits = this.raycaster.intersectObjects(this.clickableMeshes, false);
      if (hits.length > 0) {
        const pid = hits[0].object.userData.partId;
        if (pid && ANATOMY_INFO[pid]) {
          this.selectedPart = pid;
          this.partListeners.forEach((fn) => {
            try { fn(ANATOMY_INFO[pid], pid); } catch (e) {}
          });
        }
      }
    }

    clearHostOverlay(hostEl) {
      if (!hostEl) return;
      const old = hostEl.querySelector('.v42-stage-overlay');
      if (old) old.remove();
    }

    renderHostOverlay(hostEl) {
      if (!hostEl) return;
      let ov = hostEl.querySelector('.v42-stage-overlay');
      if (!ov) {
        ov = document.createElement('div');
        ov.className = 'v42-stage-overlay';
        hostEl.appendChild(ov);
      }

      if (this.status === 'loading') {
        ov.innerHTML = ''
          + '<div class="v42-webgl-fallback v42-webgl-loading">'
          + buildInteractiveHeartSvg(this.territory, this.bpm)
          + '<strong class="v42-fb-title">در حال آماده‌سازی مدل سه‌بعدی قلب...</strong>'
          + '<span class="v42-fb-sub">موتور گرافیکی ' + esc(this.glVersion === 'webgl2' ? 'WebGL2' : (this.glVersion === 'webgl' ? 'WebGL' : '2D')) + '</span>'
          + '</div>';
        return;
      }

      if (this.status === 'recovering') {
        ov.innerHTML = ''
          + '<div class="v42-webgl-fallback">'
          + buildInteractiveHeartSvg(this.territory, this.bpm)
          + '<strong class="v42-fb-title">در حال بازیابی خودکار نمای سه‌بعدی...</strong>'
          + '<span class="v42-fb-sub">اتصال گرافیکی WebGL پس از تغییر وضعیت صفحه در حال بازسازی است.</span>'
          + '<button type="button" class="v42-retry-btn" data-v42-retry="1">تلاش مجدد فوری</button>'
          + '</div>';
      } else {
        const copy = FAILURE_COPY[this.failureCode] || FAILURE_COPY.RENDER_ERROR;
        const envTag = (isAndroidWebView ? 'Android WebView' : (isAndroid ? 'Android' : 'Web')) + ' · ' + (this.glVersion || 'none');
        const diagLine = this.failureCode + ' · ' + envTag + (this.failureDetail ? ' · ' + this.failureDetail : '');
        ov.innerHTML = ''
          + '<div class="v42-webgl-fallback">'
          + buildInteractiveHeartSvg(this.territory, this.bpm)
          + '<strong class="v42-fb-title">' + esc(copy.title) + '</strong>'
          + '<span class="v42-fb-sub">' + esc(copy.hint) + '</span>'
          + '<div class="v42-fb-diag" dir="ltr">' + esc(diagLine) + '</div>'
          + '<button type="button" class="v42-retry-btn" data-v42-retry="1">تلاش مجدد سه‌بعدی</button>'
          + '</div>';
      }

      const retryBtn = ov.querySelector('[data-v42-retry]');
      if (retryBtn) {
        retryBtn.onclick = (e) => {
          e.stopPropagation();
          this.retryFromUser();
        };
      }
    }

    async retryFromUser() {
      const ok = await this.bootstrap(true);
      if (ok && this.activeHost && this.mode !== 'paused') {
        this.attachCanvasAndStart(this.activeHost);
      }
    }

    measureHost(hostEl) {
      if (!hostEl) return { w: 0, h: 0 };
      const rect = hostEl.getBoundingClientRect();
      const w = Math.round(hostEl.clientWidth || rect.width || 0);
      const h = Math.round(hostEl.clientHeight || rect.height || 0);
      return { w, h };
    }

    attachCanvasAndStart(hostEl, attemptCount) {
      if (!hostEl || !this.isContextReady()) return;
      const tries = attemptCount || 0;
      const { w, h } = this.measureHost(hostEl);

      // Android WebView / tab-switch guard: never initialize or shrink canvas to 0x0!
      if (w < 40 || h < 40) {
        if (tries < 12) {
          if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
          this.resizeTimer = window.setTimeout(() => {
            if (this.activeHost === hostEl && this.mode !== 'paused') {
              this.attachCanvasAndStart(hostEl, tries + 1);
            }
          }, tries < 4 ? 50 : 140);
          return;
        }
        // Only treat as ZERO_CONTAINER if the host is supposed to be visible
        const isVisibleMode = this.mode === 'fullscreen' || document.body.classList.contains('v41-home-active');
        if (isVisibleMode && !document.hidden) {
          this.setFallback('ZERO_CONTAINER', 'Container measured ' + w + 'x' + h + 'px after layout wait');
        }
        return;
      }

      this.clearHostOverlay(hostEl);
      if (this.renderer.domElement.parentNode !== hostEl) {
        hostEl.innerHTML = '';
        hostEl.appendChild(this.renderer.domElement);
      }
      this.syncThemeColors();
      this.resizeToHost(hostEl, true);

      if (!this.shadersCompiled && !isSoftwareGl && this.isContextReady()) {
        this.shadersCompiled = true;
        try {
          this.renderer.compile(this.scene, this.camera);
        } catch (err) {
          this.setFallback('RENDER_ERROR', 'Shader compile: ' + (err && err.message ? err.message : String(err)));
          return;
        }
      }
      if (!document.hidden) {
        this.start();
      }
    }

    mountInto(hostEl, mode) {
      if (!hostEl) return;
      this.activeHost = hostEl;
      this.mode = mode;

      if (this.fallback) {
        this.renderHostOverlay(hostEl);
        return;
      }

      if (this.status === 'ready' && this.isContextReady()) {
        this.attachCanvasAndStart(hostEl, 0);
        return;
      }

      this.renderHostOverlay(hostEl);
      this.bootstrap(false);
    }

    resizeToHost(hostEl, skipRender) {
      if (!this.isContextReady() || !hostEl || !this.camera) return false;
      const { w, h } = this.measureHost(hostEl);
      if (w < 40 || h < 40) return false;

      if (this.lastValidSize.w !== w || this.lastValidSize.h !== h) {
        this.lastValidSize.w = w;
        this.lastValidSize.h = h;
      }

      const aspect = w / h;
      this.camera.fov = aspect < 0.85 ? 52 : (aspect < 1.05 ? 44 : 38);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);

      if (!skipRender && this.scene && this.mode !== 'paused' && this.isContextReady()) {
        try { this.renderer.render(this.scene, this.camera); } catch (e) {}
      }
      return true;
    }

    emitState() {
      const snap = {
        mode: this.mode,
        status: this.status,
        fallback: this.fallback,
        failureCode: this.failureCode,
        territory: this.territory,
        territoryInfo: TERRITORIES[this.territory],
        rhythm: this.rhythm,
        rhythmInfo: RHYTHMS[this.rhythm],
        bpm: this.bpm,
        cutaway: this.targetCutaway
      };
      this.stateListeners.forEach((fn) => {
        try { fn(snap); } catch (e) {}
      });
    }

    onState(fn) { this.stateListeners.push(fn); }
    onPart(fn) { this.partListeners.push(fn); }

    step(dt) {
      const reduced = document.body.classList.contains('v41-motion-low');
      const rInfo = RHYTHMS[this.rhythm] || RHYTHMS.sinus_72;
      const bps = (this.bpm || 72) / 60;

      const jitter = rInfo.irregular ? (1 + Math.sin(this.phase * 2.7) * 0.22 + Math.cos(this.phase * 4.3) * 0.14) : 1;
      if (!reduced) this.phase += dt * bps * Math.PI * 2 * jitter;

      const cycle = (this.phase % (Math.PI * 2)) / (Math.PI * 2);
      const systole = Math.exp(-Math.pow((cycle - 0.18) / 0.09, 2));
      const atrialKick = Math.exp(-Math.pow((cycle - 0.85) / 0.08, 2));
      const hypokinesia = this.territory === 'normal' ? 1 : 0.62;

      const lvScale = 1 - systole * 0.068 * hypokinesia;
      const lvStretch = 1 + systole * 0.042 * hypokinesia;
      this.lvMesh.scale.set(lvScale, lvStretch, lvScale);

      const rvScale = 1 - systole * 0.062;
      this.rvMesh.scale.set(rvScale, 1 + systole * 0.036, rvScale);

      const atrScale = 1 + atrialKick * 0.055;
      this.atriaGroup.scale.set(atrScale, 1 - atrialKick * 0.03, atrScale);

      const dampFactor = 1 - Math.exp(-7.5 * dt);
      this.currentCutaway += (this.targetCutaway - this.currentCutaway) * dampFactor;
      const c = this.currentCutaway;

      this.interiorGroup.visible = c > 0.04;
      this.anteriorShellGroup.position.set(-c * 1.12, c * 0.08, c * 0.72);
      this.anteriorShellGroup.rotation.y = -c * 0.58;
      this.matRV.transparent = c > 0.05;
      this.matRV.opacity = 1 - c * 0.62;

      if (this.interiorGroup.visible) {
        for (let i = 0; i < this.valveLeaflets.length; i++) {
          const lf = this.valveLeaflets[i];
          lf.rotation.x = lf.userData.baseRotX + lf.userData.side * systole * 0.34;
        }
      }

      if (this.ischemiaPatch.visible) {
        const targetOp = 0.52 * (1 - c * 0.45);
        this.ischemiaPatchMat.opacity += (targetOp - this.ischemiaPatchMat.opacity) * dampFactor;
        const pScale = 1 + Math.sin(this.phase * 1.5) * 0.1;
        this.plaqueRing.scale.setScalar(pScale);
      } else {
        this.ischemiaPatchMat.opacity = 0;
      }

      if (!reduced && this.mode === 'widget') {
        this.heartRoot.rotation.y += dt * 0.24;
      }

      const flowSpeed = 0.22 + (this.bpm / 220) * 0.26;
      const showFlow = this.mode === 'fullscreen' || c > 0.12;
      this.flowInstanced.visible = showFlow;
      if (showFlow) {
        for (let i = 0; i < this.beadCount; i++) {
          const sd = this.beadSeeds[i];
          const t = (sd.offset + (this.phase * 0.045 * flowSpeed)) % 1;
          this.flowPaths[sd.pathIdx].getPointAt(t, this._vec3);
          this._vec3.x += sd.jitter;
          this._vec3.y += sd.jitter * 0.5;
          const bSize = 0.7 + systole * 0.45;
          this._scale.set(bSize, bSize, bSize);
          this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
          this.flowInstanced.setMatrixAt(i, this._mat4);
        }
        this.flowInstanced.instanceMatrix.needsUpdate = true;
      }

      if (this.camAnim) {
        const k = 1 - Math.exp(-6.2 * dt);
        this.camera.position.lerp(this.camAnim.pos, k);
        this.controls.target.lerp(this.camAnim.target, k);
        if (this.camera.position.distanceTo(this.camAnim.pos) < 0.03) {
          this.camAnim = null;
        }
      }

      this.controls.update();
    }

    afterDraw(cb) {
      if (!this.isContextReady()) {
        this.stop();
        return;
      }
      const gl = this.renderer.getContext();
      if (gl && typeof gl.fenceSync === 'function') {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (!this.running || !this.isContextReady()) {
            if (sync && gl && !gl.isContextLost()) gl.deleteSync(sync);
            return;
          }
          const st = sync ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
          if (st === gl.UNSIGNALED) {
            this.frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            this.frameId = window.setTimeout(cb, 80);
          }
        };
        this.frameId = window.setTimeout(poll, 5);
      } else {
        this.frameId = window.setTimeout(cb, 90);
      }
    }

    start() {
      if (!this.isContextReady() || this.running || document.hidden) return;
      this.running = true;
      this.lastTime = performance.now();

      const tick = () => {
        if (!this.running || !this.isContextReady() || document.hidden) {
          this.stop();
          return;
        }
        const now = performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
        this.lastTime = now;

        try {
          this.step(dt);
          if (!this.isContextReady()) {
            this.stop();
            return;
          }
          this.renderer.render(this.scene, this.camera);
        } catch (err) {
          this.setFallback('RENDER_ERROR', err && err.message ? err.message : 'Frame render error');
          return;
        }

        if (isSoftwareGl) this.afterDraw(tick);
        else this.frameId = window.requestAnimationFrame(tick);
      };

      tick();
    }

    stop() {
      this.running = false;
      if (this.frameId) {
        window.cancelAnimationFrame(this.frameId);
        window.clearTimeout(this.frameId);
        this.frameId = 0;
      }
    }
  }

  // --------------------------------------------------------------------------
  // UI Controller: Bento Home Live Widget + 100vw Fullscreen 3D Studio Modal
  // --------------------------------------------------------------------------
  let engine = null;
  let studioOpen = false;
  let hostResizeObserver = null;

  function ensureEngine() {
    if (!engine) {
      engine = new CardiacHeartEngine();
      engine.syncFromActiveCcuBed();
    }
    return engine;
  }

  function observeHostSize(el) {
    if (!el || typeof ResizeObserver === 'undefined') return;
    if (!hostResizeObserver) {
      hostResizeObserver = new ResizeObserver((entries) => {
        if (!engine || engine.mode === 'paused') return;
        for (const entry of entries) {
          const target = entry.target;
          const expectedHost = studioOpen
            ? document.getElementById('v42StudioCanvasHost')
            : document.getElementById('v42WidgetCanvasHost');
          if (target !== expectedHost) continue;
          const cr = entry.contentRect;
          if (cr && cr.width >= 40 && cr.height >= 40) {
            if (engine.status === 'ready' && engine.isContextReady()) {
              if (engine.renderer.domElement.parentNode !== target) {
                engine.attachCanvasAndStart(target, 0);
              } else {
                engine.resizeToHost(target, false);
                if (!engine.running && !document.hidden) engine.start();
              }
            } else if (engine.fallback && engine.failureCode === 'ZERO_CONTAINER') {
              engine.retryFromUser();
            }
          }
        }
      });
    }
    try {
      hostResizeObserver.observe(el);
    } catch (e) {}
  }

  function mountWidgetInBentoHome() {
    const home = document.getElementById('v41BentoHome');
    if (!home) return;

    let card = document.getElementById('v42HeartWidgetCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42HeartWidgetCard';
      card.setAttribute('aria-label', 'ویجت سه‌بعدی زنده قلب تپنده');
      card.innerHTML = ''
        + '<div class="v42-hw-grid">'
        + '  <div class="v42-hw-stage">'
        + '    <div class="v42-canvas-mount" id="v42WidgetCanvasHost"></div>'
        + '    <div class="v42-hw-stage-badge">'
        + '      <span class="v41-num" id="v42WidgetBpm">72 BPM</span>'
        + '      <span style="opacity:.45;">|</span>'
        + '      <span id="v42WidgetTerrBadge">پرفیوژن طبیعی</span>'
        + '    </div>'
        + '    <button type="button" class="v42-hw-expand-fab" id="v42OpenFullscreenBtn">'
        + '      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>'
        + '      <span>نمای تمام‌صفحه سه‌بعدی</span>'
        + '    </button>'
        + '  </div>'
        + '  <div class="v42-hw-info">'
        + '    <div>'
        + '      <h2 class="v42-hw-title">استودیوی سه‌بعدی قلب، برش آناتومیک و ایسکمی کرونری</h2>'
        + '      <p class="v42-hw-desc">قلب را بچرخانید، شریان درگیر کرونری را انتخاب کنید یا در نمای تمام‌صفحه با برش آناتومیک حفره‌ها و دریچه‌ها را بررسی کنید.</p>'
        + '    </div>'
        + '    <div class="v42-hw-pills" id="v42WidgetTerrPills">'
        + '      <button type="button" class="v42-terr-btn active" data-terr="normal">طبیعی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="anterior_lad">LAD قدامی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="inferior_rca">RCA تحتانی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="lateral_lcx">LCx جانبی</button>'
        + '    </div>'
        + '    <div class="v42-hw-meta-strip">'
        + '      <span id="v42WidgetLeads">لیدهای ECG: بدون تغییر ST</span>'
        + '      <span id="v42WidgetArtery" style="color:var(--v41-accent);font-weight:700;">عروق باز (TIMI 3)</span>'
        + '    </div>'
        + '    <div class="v42-hw-actions">'
        + '      <button type="button" class="v41-cta-primary" id="v42WidgetFullCta" style="min-height:42px;padding:0 16px;">باز کردن استودیو تمام‌صفحه و برش آناتومیک</button>'
        + '      <button type="button" class="v41-cta-secondary" id="v42WidgetGoogleCta" style="min-height:42px;padding:0 14px;">استعلام گایدلاین گوگل</button>'
        + '    </div>'
        + '  </div>'
        + '</div>';

      const hero = home.querySelector('.v41-hero-card');
      if (hero && hero.parentNode) hero.parentNode.insertBefore(card, hero.nextSibling);
      else home.insertBefore(card, home.firstChild);

      document.getElementById('v42OpenFullscreenBtn').onclick = () => openFullscreenStudio();
      document.getElementById('v42WidgetFullCta').onclick = () => openFullscreenStudio();
      document.getElementById('v42WidgetGoogleCta').onclick = () => {
        openFullscreenStudio();
        setTimeout(() => runStudioIschemiaGuideline(), 180);
      };
      card.querySelectorAll('[data-terr]').forEach((b) => {
        b.onclick = () => ensureEngine().setTerritory(b.getAttribute('data-terr'));
      });
    }

    const eng = ensureEngine();
    syncWidgetLabels(eng);
    const host = document.getElementById('v42WidgetCanvasHost');
    if (host) observeHostSize(host);

    if (!studioOpen && document.body.classList.contains('v41-home-active')) {
      if (host) eng.mountInto(host, 'widget');
    }
  }

  function syncWidgetLabels(eng) {
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    const bpmEl = document.getElementById('v42WidgetBpm');
    const tbEl = document.getElementById('v42WidgetTerrBadge');
    const lEl = document.getElementById('v42WidgetLeads');
    const aEl = document.getElementById('v42WidgetArtery');
    if (bpmEl) bpmEl.textContent = eng.bpm + ' BPM';
    if (tbEl) tbEl.textContent = tInfo.label;
    if (lEl) lEl.textContent = 'لیدهای ECG: ' + tInfo.leads;
    if (aEl) aEl.textContent = tInfo.artery;

    document.querySelectorAll('#v42WidgetTerrPills [data-terr]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-terr') === eng.territory);
    });
  }

  function ensureFullscreenModal() {
    if (document.getElementById('v42HeartStudioModal')) return;
    const modal = document.createElement('div');
    modal.id = 'v42HeartStudioModal';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-label', 'استودیو تمام‌صفحه قلب سه‌بعدی');
    modal.innerHTML = ''
      + '<div id="v42StudioCanvasHost"></div>'
      + '<div class="v42-studio-top">'
      + '  <div class="v42-studio-title-pill">'
      + '    <strong style="font-size:14px;">استودیو قلب سه‌بعدی CCU</strong>'
      + '    <span style="opacity:.4;">|</span>'
      + '    <span class="v41-num" id="v42StudioBpm" style="color:#34d399;font-weight:800;">72 BPM</span>'
      + '    <span style="opacity:.4;">|</span>'
      + '    <span id="v42StudioTerrTxt" style="font-size:12.5px;">پرفیوژن طبیعی</span>'
      + '  </div>'
      + '  <button type="button" class="v42-studio-close" id="v42StudioCloseBtn">بستن نمای سه‌بعدی ✕</button>'
      + '</div>'
      + '<div id="v42StudioPartCard"></div>'
      + '<div id="v42StudioGuideDrawer">'
      + '  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">'
      + '    <strong style="font-size:14px;">گایدلاین زنده AHA/ESC (جستجوی گوگل)</strong>'
      + '    <button type="button" class="v42-dock-pill" id="v42CloseGuideBtn">بستن</button>'
      + '  </div>'
      + '  <div id="v42StudioGuideBody"></div>'
      + '</div>'
      + '<div id="v42StudioDockWrap">'
      + '  <button type="button" class="v42-dock-toggle" id="v42DockToggleBtn">▾ مخفی‌سازی کنترل‌ها</button>'
      + '  <div class="v42-studio-dock">'
      + '    <div class="v42-dock-group">'
      + '      <span class="v42-dock-lbl">برش آناتومیک: <b class="v41-num" id="v42CutVal">0%</b></span>'
      + '      <input type="range" class="v42-dock-slider" id="v42CutSlider" min="0" max="100" value="0" aria-label="اسلایدر برش آناتومیک قلب">'
      + '    </div>'
      + '    <div class="v42-dock-group" id="v42StudioTerrGroup">'
      + '      <span class="v42-dock-lbl">ایسکمی:</span>'
      + '      <button type="button" class="v42-dock-pill active" data-st-terr="normal">طبیعی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="anterior_lad">LAD قدامی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="inferior_rca">RCA تحتانی</button>'
      + '      <button type="button" class="v42-dock-pill is-danger" data-st-terr="lateral_lcx">LCx جانبی</button>'
      + '    </div>'
      + '    <div class="v42-dock-group" id="v42StudioRhythmGroup">'
      + '      <span class="v42-dock-lbl">ریتم:</span>'
      + '      <button type="button" class="v42-dock-pill active" data-st-rhy="sinus_72">۷۲</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="tachy_130">۱۳۰</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="afib_115">AFib</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-rhy="brady_48">۴۸</button>'
      + '    </div>'
      + '    <div class="v42-dock-group">'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="anterior">قدامی</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="coronary">کرونری</button>'
      + '      <button type="button" class="v42-dock-pill" data-st-cam="valves">دریچه‌ها</button>'
      + '      <button type="button" class="v42-dock-pill is-google" id="v42StudioGoogleBtn">گایدلاین گوگل</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.body.appendChild(modal);
    observeHostSize(document.getElementById('v42StudioCanvasHost'));

    document.getElementById('v42StudioCloseBtn').onclick = closeFullscreenStudio;
    document.getElementById('v42CloseGuideBtn').onclick = () => {
      const dr = document.getElementById('v42StudioGuideDrawer');
      if (dr) dr.classList.remove('open');
    };

    const dockWrap = document.getElementById('v42StudioDockWrap');
    const toggleBtn = document.getElementById('v42DockToggleBtn');
    toggleBtn.onclick = () => {
      const collapsed = dockWrap.classList.toggle('collapsed');
      toggleBtn.textContent = collapsed ? '▴ نمایش کنترل‌ها' : '▾ مخفی‌سازی کنترل‌ها';
    };

    const cutSlider = document.getElementById('v42CutSlider');
    cutSlider.oninput = () => {
      const pct = Number(cutSlider.value) || 0;
      document.getElementById('v42CutVal').textContent = pct + '%';
      ensureEngine().setCutaway(pct / 100);
    };

    modal.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.onclick = () => {
        const tid = b.getAttribute('data-st-terr');
        const eng = ensureEngine();
        eng.setTerritory(tid);
        if (tid === 'anterior_lad') eng.setCameraPreset('coronary');
        else if (tid === 'inferior_rca') eng.setCameraPreset('inferior');
        else if (tid === 'lateral_lcx') eng.setCameraPreset('coronary');
        else eng.setCameraPreset('anterior');
      };
    });

    modal.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.onclick = () => ensureEngine().setRhythm(b.getAttribute('data-st-rhy'));
    });

    modal.querySelectorAll('[data-st-cam]').forEach((b) => {
      b.onclick = () => {
        const cam = b.getAttribute('data-st-cam');
        const eng = ensureEngine();
        eng.setCameraPreset(cam);
        if (cam === 'valves' && eng.targetCutaway < 0.5) {
          cutSlider.value = '75';
          document.getElementById('v42CutVal').textContent = '75%';
          eng.setCutaway(0.75);
        }
      };
    });

    document.getElementById('v42StudioGoogleBtn').onclick = runStudioIschemiaGuideline;
  }

  function syncStudioHud(snap) {
    const bpmEl = document.getElementById('v42StudioBpm');
    const terrEl = document.getElementById('v42StudioTerrTxt');
    if (bpmEl) bpmEl.textContent = snap.bpm + ' BPM';
    if (terrEl) terrEl.textContent = snap.territoryInfo.label + ' · ' + snap.territoryInfo.leads;

    const cutPct = Math.round((Number(snap.cutaway) || 0) * 100);
    const cutSlider = document.getElementById('v42CutSlider');
    const cutVal = document.getElementById('v42CutVal');
    if (cutSlider && Number(cutSlider.value) !== cutPct) cutSlider.value = String(cutPct);
    if (cutVal) cutVal.textContent = cutPct + '%';

    document.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-terr') === snap.territory);
    });
    document.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-rhy') === snap.rhythm);
    });

    const partCard = document.getElementById('v42StudioPartCard');
    if (partCard && snap.territory !== 'normal') {
      partCard.innerHTML = '<div class="v42-part-title v42-part-title--alert">' + esc(snap.territoryInfo.label) + ' (' + esc(snap.territoryInfo.leads) + ')</div>'
        + '<div>' + esc(snap.territoryInfo.nursing) + '</div>';
      partCard.classList.add('visible');
    } else if (partCard && !ensureEngine().selectedPart) {
      partCard.classList.remove('visible');
    }
  }

  async function runStudioIschemiaGuideline() {
    const drawer = document.getElementById('v42StudioGuideDrawer');
    const body = document.getElementById('v42StudioGuideBody');
    if (!drawer || !body) return;
    drawer.classList.add('open');

    const eng = ensureEngine();
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    if (!window.V42Search || typeof window.V42Search.queryGrounding !== 'function') {
      body.innerHTML = '<div style="font-size:13px;">ماژول جستجوی گوگل در دسترس نیست.</div>';
      return;
    }

    body.innerHTML = '<div style="font-size:13px;color:var(--v41-muted);">در حال استعلام زنده گایدلاین AHA/ESC از گوگل برای «' + esc(tInfo.label) + '»...</div>';
    try {
      const res = await window.V42Search.queryGrounding({
        query: tInfo.query,
        scope: 'ischemia',
        context: 'وضعیت انتخاب‌شده در مدل سه‌بعدی: ' + tInfo.label + ' | شریان: ' + tInfo.artery + ' | لیدها: ' + tInfo.leads + ' | ضربان: ' + eng.bpm + ' BPM'
      });
      window.V42Search.renderGroundedResultInto(body, res, { label: 'منابع AHA/ESC تاییدشده گوگل' });
    } catch (err) {
      body.innerHTML = '<div style="font-size:13px;color:#fca5a5;">' + esc(err && err.message ? err.message : 'خطا در استعلام گایدلاین') + '</div>';
    }
  }

  function openFullscreenStudio() {
    try {
      ensureFullscreenModal();
      const modal = document.getElementById('v42HeartStudioModal');
      const host = document.getElementById('v42StudioCanvasHost');
      if (!modal || !host) return;
      studioOpen = true;
      modal.classList.add('open');
      document.body.style.overflow = 'hidden';

      const eng = ensureEngine();
      eng.mountInto(host, 'fullscreen');
      eng.emitState();
    } catch (e) {
      document.body.style.overflow = '';
    }
  }

  function closeFullscreenStudio() {
    try {
      const modal = document.getElementById('v42HeartStudioModal');
      if (modal) modal.classList.remove('open');
      document.body.style.overflow = '';
      studioOpen = false;

      const eng = ensureEngine();
      eng.setCutaway(0);
      const cutSlider = document.getElementById('v42CutSlider');
      if (cutSlider) cutSlider.value = '0';
      const cutVal = document.getElementById('v42CutVal');
      if (cutVal) cutVal.textContent = '0%';

      if (document.body.classList.contains('v41-home-active')) {
        const host = document.getElementById('v42WidgetCanvasHost');
        if (host) eng.mountInto(host, 'widget');
      } else {
        eng.mode = 'paused';
        eng.stop();
      }
    } catch (e) {
      document.body.style.overflow = '';
    }
  }

  function resumeActiveStage() {
    if (!engine || document.hidden) return;
    if (studioOpen) {
      const host = document.getElementById('v42StudioCanvasHost');
      if (host) engine.mountInto(host, 'fullscreen');
    } else if (document.body.classList.contains('v41-home-active')) {
      const host = document.getElementById('v42WidgetCanvasHost');
      if (host) engine.mountInto(host, 'widget');
    }
  }

  function wireLifecycleHooks() {
    const eng = ensureEngine();
    eng.onState((snap) => {
      syncWidgetLabels(eng);
      syncStudioHud(snap);
    });
    eng.onPart((info) => {
      const card = document.getElementById('v42StudioPartCard');
      if (card && studioOpen) {
        card.innerHTML = '<div class="v42-part-title">' + esc(info.title) + '</div>'
          + '<div>' + esc(info.detail) + '</div>';
        card.classList.add('visible');
      }
    });

    const handleViewportResize = () => {
      if (!engine || engine.fallback || engine.mode === 'paused') return;
      const host = studioOpen
        ? document.getElementById('v42StudioCanvasHost')
        : document.getElementById('v42WidgetCanvasHost');
      if (host && host.offsetParent !== null) {
        engine.resizeToHost(host, false);
      }
    };
    window.addEventListener('resize', handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', () => {
      window.setTimeout(handleViewportResize, 160);
    }, { passive: true });

    // Android WebView / TWA background & foreground protection
    document.addEventListener('visibilitychange', () => {
      if (!engine) return;
      if (document.hidden) {
        engine.stop();
      } else {
        window.setTimeout(resumeActiveStage, 80);
      }
    });
    window.addEventListener('pageshow', () => {
      window.setTimeout(resumeActiveStage, 100);
    });

    // Keyboard shortcuts in Fullscreen Studio
    document.addEventListener('keydown', (e) => {
      if (!studioOpen) return;
      if (e.key === 'Escape') closeFullscreenStudio();
      else if (e.key === 'h' || e.key === 'H') {
        const btn = document.getElementById('v42DockToggleBtn');
        if (btn) btn.click();
      }
    });

    // Sync Three.js background & fog whenever v41 theme changes
    const rootObs = new MutationObserver(() => {
      if (engine) engine.syncThemeColors();
    });
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-v41-theme'] });

    // Pause WebGL cleanly when navigating away from Bento Home; re-mount when returning Home
    const bodyObs = new MutationObserver(() => {
      if (studioOpen) return;
      const isHome = document.body.classList.contains('v41-home-active');
      if (isHome) {
        const host = document.getElementById('v42WidgetCanvasHost');
        const alreadyMounted = engine
          && engine.mode === 'widget'
          && engine.status === 'ready'
          && engine.running
          && host
          && engine.renderer
          && engine.renderer.domElement.parentNode === host;
        if (!alreadyMounted) {
          window.setTimeout(() => mountWidgetInBentoHome(), 40);
        }
      } else if (engine && engine.mode !== 'paused') {
        engine.mode = 'paused';
        engine.stop();
      }
    });
    bodyObs.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    // Re-attach widget cleanly if v41 re-renders #v41BentoHome innerHTML
    const homeEl = document.getElementById('v41BentoHome');
    if (homeEl) {
      const homeObs = new MutationObserver(() => {
        if (!document.getElementById('v42HeartWidgetCard')) {
          mountWidgetInBentoHome();
        }
      });
      homeObs.observe(homeEl, { childList: true });
    }
  }

  function init() {
    try {
      mountWidgetInBentoHome();
      wireLifecycleHooks();

      window.V42Heart = {
        version: '42',
        openFullscreen: openFullscreenStudio,
        closeFullscreen: closeFullscreenStudio,
        setTerritory: (id) => ensureEngine().setTerritory(id),
        setRhythm: (id) => ensureEngine().setRhythm(id),
        setCutaway: (v) => ensureEngine().setCutaway(v),
        retry: () => ensureEngine().retryFromUser(),
        getDiagnostics: () => {
          const eng = ensureEngine();
          return {
            status: eng.status,
            fallback: eng.fallback,
            failureCode: eng.failureCode,
            failureDetail: eng.failureDetail,
            glVersion: eng.glVersion,
            loaderSource: eng.loaderSource,
            isSoftwareGl,
            isAndroidWebView,
            isMobileViewport,
            appBaseUrl: APP_BASE_URL
          };
        },
        isSoftwareGl
      };
    } catch (err) {
      // Never allow 3D heart initialization errors to disrupt the rest of the CCU application
      console.error('V42Heart init error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.setTimeout(init, 100));
  } else {
    window.setTimeout(init, 100);
  }
})();

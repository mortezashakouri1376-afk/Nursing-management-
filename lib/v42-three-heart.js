/* ============================================================================
 * Cardiac Nursing System v42 — Dedicated 3D Heart & Coronary Ischemia Studio
 * Architecture:
 * - Lightweight Home Overview Card (Zero WebGL on Home -> ultra-smooth scroll
 *   & Android WebView performance; reactive 2D anatomical SVG + ECG/TIMI HUD)
 * - Dedicated Self-Contained "استودیو قلب ۳D" View/Tab (lazy Three.js/WebGL init
 *   ONLY when entered; clean pause on exit; bidirectional state sync for BPM,
 *   rhythm, perfusion, TIMI flow, ECG ST-changes & territory)
 * - High-Detail Multi-Part Procedural 3D Heart Assembly (18+ structures):
 *   * Sculpted LV & RV myocardium with smooth normals, procedural fiber albedo
 *     (sRGB), bump & roughness maps + subsurface-like sheen & wet clearcoat
 *   * Left/Right Atria, Auricles & 4 Pulmonary Veins
 *   * Aorta + Arch + 3 Great Branches, Pulmonary Trunk + L/R Branches, SVC/IVC
 *   * Full Coronary Tree: LMCA, LAD (D1/D2), LCx (OM1/OM2), RCA (AM/PDA) +
 *     Great Cardiac Vein, dynamic culprit highlight, plaque ring & ischemia zone
 *   * Interactive Anatomical Cross-Section ("برش آناتومیک") toggle + 0-100%
 *     slider revealing LV/RV wall thickness rims, septum, papillary muscles,
 *     chordae tendineae & all 4 animated cardiac valve planes (Mitral, Tricuspid,
 *     Aortic, Pulmonary)
 *   * Smooth Orbit/Zoom/Reset Camera + Presets + Clickable Anatomy Inspection
 * - Android PWABuilder (TWA / WebView) & GitHub Pages Resilient:
 *   * Classic IIFE entrypoint + relative ./vendor/three/* loader + CDN fallback
 *   * WebGL2 -> WebGL1 renderer ladder, ResizeObserver, visibility/pageshow
 *   * webglcontextlost/restored recovery + Diagnostic 2D Fallback & Retry CTA
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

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

  // Clinical Coronary Territories (All 6 synced with window.V42Ecg)
  const TERRITORIES = {
    normal: {
      id: 'normal',
      label: 'پرفیوژن طبیعی',
      short: 'طبیعی',
      perfusion: 'پرفیوژن کامل میوکارد',
      timi: 'TIMI 3 (جریان طبیعی)',
      stBadge: 'بدون تغییر ST',
      leads: 'بدون تغییر ST',
      artery: 'تمامی عروق کرونری باز (TIMI 3)',
      nursing: 'پایش روتین ریتم، علائم حیاتی، تعادل مایعات و برون‌ده ادراری در بخش قلب.',
      query: 'پایش استاندارد پرستاری ریتم قلب و همودینامیک در بخش CCU بر اساس گایدلاین AHA'
    },
    anterior_lad: {
      id: 'anterior_lad',
      label: 'قدامی-سپتال (LAD)',
      short: 'LAD قدامی',
      perfusion: 'هیپوپرفیوژن قدامی-سپتال بطن چپ',
      timi: 'TIMI 0–1 (انسداد LAD)',
      stBadge: 'V1–V4 (معکوس II,III,aVF)',
      leads: 'V1 – V4',
      artery: 'شریان نزولی قدامی چپ (LAD)',
      nursing: 'خطر بالای نارسایی حاد بطن چپ، ادم ریه و VT/VF؛ آمادگی فوری برای Primary PCI و پایش نزدیک BP و SpO2.',
      query: 'گایدلاین AHA و ESC مراقبت فوری پرستاری در Anterior STEMI و ایسکمی LAD'
    },
    inferior_rca: {
      id: 'inferior_rca',
      label: 'تحتانی ± RV (RCA)',
      short: 'RCA تحتانی',
      perfusion: 'هیپوپرفیوژن تحتانی + خطر درگیری بطن راست',
      timi: 'TIMI 0–1 (انسداد RCA)',
      stBadge: 'II, III, aVF (+ V4R)',
      leads: 'II, III, aVF (+ چک V4R)',
      artery: 'شریان کرونری راست (RCA)',
      nursing: 'احتمال درگیری بطن راست و بلوک AV! پیش از نیتروگلیسیرین حتماً لید V4R بگیرید و به افت فشار شدید حساس باشید.',
      query: 'گایدلاین AHA مراقبت پرستاری Inferior STEMI انسداد RCA، درگیری بطن راست V4R و منع نیتروگلیسیرین'
    },
    lateral_lcx: {
      id: 'lateral_lcx',
      label: 'جانبی (LCx)',
      short: 'LCx جانبی',
      perfusion: 'هیپوپرفیوژن دیواره جانبی بطن چپ',
      timi: 'TIMI 0–1 (انسداد LCx)',
      stBadge: 'I, aVL, V5–V6',
      leads: 'I, aVL, V5 – V6',
      artery: 'شریان چرخشی چپ (LCx)',
      nursing: 'پایش لیدهای I و aVL، سمع سوفل نارسایی میترال پاپیلاری و پیگیری سریع تروپونین سریال.',
      query: 'گایدلاین ESC و AHA مدیریت پرستاری Lateral STEMI و ایسکمی ناشی از انسداد شریان LCx'
    },
    posterior: {
      id: 'posterior',
      label: 'خلفی (V1–V3 آینه‌ای)',
      short: 'خلفی',
      perfusion: 'هیپوپرفیوژن دیواره خلفی بطن چپ (LCx / PDA)',
      timi: 'TIMI 0–1 (انسداد خلفی)',
      stBadge: 'V1–V3 (ST↓ + R↑) ≡ V7–V9↑',
      leads: 'V1–V3 آینه‌ای (تایید با V7–V9)',
      artery: 'شریان LCx یا شاخه نزولی خلفی (PDA)',
      nursing: 'تله تشخیصی مهم! افت ST + موج R بلند در V1–V3 معادل STEMI خلفی در V7–V9 است و نیازمند رپرفیوژن فوری است.',
      query: 'AHA ESC posterior myocardial infarction V1 V2 V3 reciprocal ST depression V7 V8 V9 nursing'
    },
    extensive_lmca: {
      id: 'extensive_lmca',
      label: 'گسترده / LMCA',
      short: 'LMCA گسترده',
      perfusion: 'هیپوپرفیوژن وسیع قدامی-جانبی (خطر شوک کاردیوژنیک)',
      timi: 'TIMI 0–2 (تنه اصلی چپ)',
      stBadge: 'V1–V6, I, aVL + aVR↑',
      leads: 'V1–V6, I, aVL + صعود aVR',
      artery: 'تنه اصلی کرونری چپ (LMCA / LAD+LCx)',
      nursing: 'فوق‌بحرانی! خطر بالای شوک کاردیوژنیک و ادم ریه؛ گزارش فوری به کاردیولوژیست، آماده کات‌لب و وازوپرسور.',
      query: 'AHA ESC left main coronary artery LMCA aVR ST elevation extensive anterior STEMI management'
    }
  };

  const RHYTHMS = {
    sinus_72: { id: 'sinus_72', label: 'سینوسی ۷۲', bpm: 72, irregular: false },
    tachy_130: { id: 'tachy_130', label: 'تاکی ۱۳۰', bpm: 130, irregular: false },
    afib_115: { id: 'afib_115', label: 'AFib نامنظم', bpm: 115, irregular: true },
    brady_48: { id: 'brady_48', label: 'برادی ۴۸', bpm: 48, irregular: false },
    vt_180: { id: 'vt_180', label: 'VT 180 (بحرانی)', bpm: 180, irregular: false, lethal: true },
    vf_300: { id: 'vf_300', label: 'VF (کد ۹۹!)', bpm: 260, irregular: true, lethal: true }
  };

  const CAMERA_PRESETS = {
    anterior: { pos: [0.18, 0.24, 5.95], target: [0, 0.04, 0] },
    coronary: { pos: [2.85, 0.42, 4.45], target: [0.06, 0.0, 0.1] },
    valves: { pos: [0.12, 0.48, 4.85], target: [0.0, 0.08, 0.06] },
    inferior: { pos: [-3.15, -0.42, 4.2], target: [0, -0.06, 0] },
    posterior: { pos: [0.45, 0.12, -5.8], target: [0.08, -0.06, 0] }
  };

  const ANATOMY_INFO = {
    lv_wall: {
      title: 'بطن چپ (Left Ventricle)',
      detail: 'پمپ اصلی گردش خون سیستمیک با ضخامت میوکارد بالا (~۱۲mm)؛ انسداد LAD بیشترین افت کسر جهشی (LVEF) و هیپوکینزی را در این دیواره ایجاد می‌کند.'
    },
    rv_wall: {
      title: 'بطن راست (Right Ventricle)',
      detail: 'مسئول پمپاژ خون به شریان ریوی با دیواره نازک‌تر؛ در MI تحتانی (RCA) شدیداً به پیش‌بار وابسته است و نیترات می‌تواند باعث افت فشار شدید شود.'
    },
    septum: {
      title: 'سپتوم بین‌بطنی و عضلات پاپیلاری',
      detail: 'دیواره عضلانی جداکننده بطن چپ و راست و محل عبور شاخه‌های سیستم هدایتی (RBB/LBB)؛ پارگی سپتوم یا عضله پاپیلاری از عوارض اورژانسی MI است.'
    },
    aorta: {
      title: 'قوس آئورت و ۳ شاخه اصلی فوقانی',
      detail: 'شامل تنه براکیوسفالیک، کاروتید مشترک چپ و ساب‌کلاوین چپ؛ پایش اختلاف فشارخون دو دست و سمع سوفل دریچه آئورت حیاتی است.'
    },
    pulmonary: {
      title: 'تنه و شریان‌های ریوی چپ و راست',
      detail: 'انتقال خون کم‌اکسیژن از بطن راست به ریه‌ها؛ در آمبولی ریه یا پرفشاری ریوی دچار اتساع و افزایش فشار بطن راست می‌شود.'
    },
    atria: {
      title: 'دهلیزهای چپ و راست، گوشک‌ها و وریدهای ریوی',
      detail: 'محل گره SA و منشأ فیبریلاسیون دهلیزی (AFib)؛ استاز خون در گوشک دهلیز چپ (LAA) خطر ترومبوز و سکته مغزی را بالا می‌برد.'
    },
    vena_cava: {
      title: 'وریدهای اجوف فوقانی و تحتانی (SVC / IVC)',
      detail: 'بازگشت خون وریدی سیستمیک به دهلیز راست؛ ارزیابی JVP و فشار ورید مرکزی (CVP) بازتاب مستقیمی از حجم داخل عروقی است.'
    },
    lad: {
      title: 'شریان LAD و شاخه‌های دیاگونال (D1/D2)',
      detail: 'خون‌رسانی به دیواره قدامی بطن چپ و دوسوم قدامی سپتوم؛ انسداد آن در لیدهای V1–V4 با ST Elevation (Anterior STEMI) دیده می‌شود.'
    },
    lcx: {
      title: 'شریان LCx و شاخه‌های مارژینال (OM1/OM2)',
      detail: 'خون‌رسانی به دیواره جانبی و خلفی بطن چپ؛ انسداد آن تغییرات ST را در I, aVL, V5–V6 و گاهی افت ST آینه‌ای در V1–V3 ایجاد می‌کند.'
    },
    rca: {
      title: 'شریان RCA و شاخه نزولی خلفی (PDA)',
      detail: 'خون‌رسانی به دیواره تحتانی، بطن راست و گره AV؛ انسداد آن با تغییرات II, III, aVF، خطر بلوک AV و درگیری V4R همراه است.'
    },
    valves: {
      title: 'صفحه ۴ دریچه قلبی (میترال، تری‌کاسپید، آئورت، ریوی)',
      detail: 'کنترل جریان یک‌طرفه خون در سیستول و دیاستول به همراه طناب‌های وتری (Chordae Tendineae)؛ حرکت لت‌ها با ریتم انتخابی همگام است.'
    }
  };

  const FAILURE_COPY = {
    NO_WEBGL: {
      title: 'شتاب‌دهنده گرافیکی WebGL در دسترس نیست',
      hint: 'مرورگر یا WebView فعلی از WebGL پشتیبانی نمی‌کند؛ نمای آناتومیک دوبعدی جایگزین و سناریوهای ایسکمی فعال است.'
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
      hint: 'سیستم‌عامل منابع گرافیکی پس‌زمینه را آزاد کرد؛ برای راه‌اندازی مجدد دکمه زیر را لمس کنید.'
    },
    ZERO_CONTAINER: {
      title: 'ابعاد کادر نمایش سه‌بعدی هنوز آماده نیست',
      hint: 'کانتینر نمایش اندازه صفر داشت؛ لمس دکمه زیر صحنه را مجدد اندازه‌گیری می‌کند.'
    },
    RENDER_ERROR: {
      title: 'خطا در ترسیم صحنه سه‌بعدی قلب',
      hint: 'نمای جایگزین دوبعدی فعال شد تا سایر بخش‌های بالینی بدون اختلال کار کنند.'
    }
  };

  // Deferred single WebGL capability probe (ONLY runs when user actually enters the dedicated 3D tab!)
  let webglInfo = null;
  let isSoftwareGl = false;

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
        return { supported: false, software: true, version: 'none', gpu: '', maxTex: 1024 };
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

  function ensureWebGLProbe(force) {
    if (!webglInfo || force) {
      webglInfo = probeWebGL();
      isSoftwareGl = webglInfo.software;
    }
    return webglInfo;
  }

  // Multi-tier Three.js module loader (Zero importmap dependency; local ./vendor/three/* -> HTTPS CDN)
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
    if (cachedThreeDeps && !forceReload) return Promise.resolve(cachedThreeDeps);
    if (threeLoadPromise && !forceReload) return threeLoadPromise;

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

  // Lightweight, high-contrast interactive 2D anatomical SVG (Home preview + Fallback)
  function buildInteractiveHeartSvg(territoryId, bpm, variant) {
    const isLad = territoryId === 'anterior_lad';
    const isRca = territoryId === 'inferior_rca';
    const isLcx = territoryId === 'lateral_lcx';
    const isIschemic = territoryId !== 'normal';
    const uid = variant || 'hw';

    const ladColor = isLad ? '#facc15' : '#ef4444';
    const rcaColor = isRca ? '#facc15' : '#f43f5e';
    const lcxColor = isLcx ? '#facc15' : '#e11d48';
    const ecgStroke = isIschemic ? '#f87171' : '#10b981';

    // Show authentic ST-segment elevation contour on mini ECG waveform when ischemic
    const ecgPath = isIschemic
      ? 'M16 196 L64 196 L72 188 L79 200 L88 172 L96 198 L104 180 C114 176, 126 178, 134 192 L152 196 L224 196'
      : 'M16 196 L66 196 L74 188 L81 200 L89 174 L97 202 L105 194 L118 194 C124 186, 132 186, 138 196 L224 196';

    return ''
      + '<svg class="v42-preview-svg" viewBox="0 0 240 214" role="img" aria-label="نمای شماتیک آناتومیک قلب و عروق کرونری">'
      + '  <defs>'
      + '    <radialGradient id="v42Myo_' + uid + '" cx="44%" cy="34%" r="64%">'
      + '      <stop offset="0%" stop-color="#dc4458"/>'
      + '      <stop offset="52%" stop-color="#9e1f33"/>'
      + '      <stop offset="100%" stop-color="#560f1e"/>'
      + '    </radialGradient>'
      + '    <radialGradient id="v42Rv_' + uid + '" cx="38%" cy="35%" r="68%">'
      + '      <stop offset="0%" stop-color="#c4344c"/>'
      + '      <stop offset="68%" stop-color="#7f182a"/>'
      + '      <stop offset="100%" stop-color="#4b0d1b"/>'
      + '    </radialGradient>'
      + '    <radialGradient id="v42Isch_' + uid + '" cx="50%" cy="50%" r="50%">'
      + '      <stop offset="0%" stop-color="#a855f7" stop-opacity="0.78"/>'
      + '      <stop offset="65%" stop-color="#6d28d9" stop-opacity="0.34"/>'
      + '      <stop offset="100%" stop-color="#4c1d95" stop-opacity="0"/>'
      + '    </radialGradient>'
      + '    <linearGradient id="v42Aorta_' + uid + '" x1="0%" y1="0%" x2="100%" y2="100%">'
      + '      <stop offset="0%" stop-color="#f26b7a"/>'
      + '      <stop offset="100%" stop-color="#b62a3d"/>'
      + '    </linearGradient>'
      + '  </defs>'
      + '  <!-- Subtle Radial Stage Halo -->'
      + '  <ellipse cx="120" cy="176" rx="68" ry="12" fill="rgba(16,185,129,0.14)" stroke="rgba(16,185,129,0.34)" stroke-width="1"/>'
      + '  <!-- SVC & IVC -->'
      + '  <path d="M74 26 L79 74" fill="none" stroke="#4766a8" stroke-width="13" stroke-linecap="round"/>'
      + '  <path d="M78 134 L76 162" fill="none" stroke="#3b5692" stroke-width="12" stroke-linecap="round"/>'
      + '  <!-- Aortic Arch & 3 Superior Branches -->'
      + '  <path d="M98 18 L96 34 M112 14 L111 31 M127 18 L124 35" fill="none" stroke="#e55a6b" stroke-width="6.5" stroke-linecap="round"/>'
      + '  <path d="M96 68 C90 32, 114 20, 134 32 C148 40, 150 60, 144 80" fill="none" stroke="url(#v42Aorta_' + uid + ')" stroke-width="16" stroke-linecap="round"/>'
      + '  <!-- Pulmonary Trunk & Bifurcation -->'
      + '  <path d="M114 78 C118 52, 140 48, 166 56" fill="none" stroke="#5b7cc9" stroke-width="13" stroke-linecap="round"/>'
      + '  <path d="M126 54 C104 52, 82 56, 66 60" fill="none" stroke="#4b6cb7" stroke-width="9.5" stroke-linecap="round"/>'
      + '  <!-- Right & Left Atria -->'
      + '  <ellipse cx="78" cy="86" rx="22" ry="19" fill="#8b2038" stroke="rgba(255,255,255,0.14)" stroke-width="1.2"/>'
      + '  <ellipse cx="152" cy="82" rx="20" ry="16" fill="#9a2540" stroke="rgba(255,255,255,0.14)" stroke-width="1.2"/>'
      + '  <!-- Left Ventricle (Primary Conical Silhouette) -->'
      + '  <path d="M104 72 C134 62, 174 74, 168 110 C162 146, 136 170, 118 180 C102 170, 86 146, 92 104 Z" fill="url(#v42Myo_' + uid + ')" stroke="rgba(255,255,255,0.18)" stroke-width="1.4"/>'
      + '  <!-- Right Ventricle Anterior Wall -->'
      + '  <path d="M72 94 C72 74, 96 68, 114 76 C122 106, 118 144, 112 174 C92 160, 72 130, 72 94 Z" fill="url(#v42Rv_' + uid + ')" stroke="rgba(255,255,255,0.14)" stroke-width="1.2"/>'
      + '  <!-- Dynamic Hypoperfused Ischemia Territory -->'
      + (isLad ? '<ellipse cx="132" cy="130" rx="28" ry="32" fill="url(#v42Isch_' + uid + ')"/>' : '')
      + (isRca ? '<ellipse cx="102" cy="154" rx="30" ry="20" fill="url(#v42Isch_' + uid + ')"/>' : '')
      + (isLcx ? '<ellipse cx="156" cy="116" rx="20" ry="28" fill="url(#v42Isch_' + uid + ')"/>' : '')
      + '  <!-- Coronary Tree: LAD + D1/D2, LCx + OM1, RCA -->'
      + '  <path d="M116 80 C118 104, 124 134, 120 170" fill="none" stroke="' + ladColor + '" stroke-width="' + (isLad ? '4.6' : '2.8') + '" stroke-linecap="round"/>'
      + '  <path d="M120 104 C134 112, 146 122, 152 136" fill="none" stroke="' + ladColor + '" stroke-width="' + (isLad ? '3.1' : '1.9') + '" stroke-linecap="round"/>'
      + '  <path d="M122 132 C134 138, 142 146, 146 156" fill="none" stroke="' + ladColor + '" stroke-width="' + (isLad ? '2.5' : '1.6') + '" stroke-linecap="round"/>'
      + '  <path d="M118 82 C138 84, 158 96, 162 124" fill="none" stroke="' + lcxColor + '" stroke-width="' + (isLcx ? '4.4' : '2.6') + '" stroke-linecap="round"/>'
      + '  <path d="M154 102 C160 120, 158 138, 150 152" fill="none" stroke="' + lcxColor + '" stroke-width="' + (isLcx ? '2.8' : '1.7') + '" stroke-linecap="round"/>'
      + '  <path d="M106 82 C84 94, 74 120, 88 150 C96 164, 108 172, 120 174" fill="none" stroke="' + rcaColor + '" stroke-width="' + (isRca ? '4.4' : '2.6') + '" stroke-linecap="round"/>'
      + (isLad ? '<circle cx="121" cy="110" r="6.5" fill="none" stroke="#facc15" stroke-width="2.6"/>' : '')
      + (isRca ? '<circle cx="81" cy="132" r="6.5" fill="none" stroke="#facc15" stroke-width="2.6"/>' : '')
      + (isLcx ? '<circle cx="154" cy="100" r="6.5" fill="none" stroke="#facc15" stroke-width="2.6"/>' : '')
      + '  <!-- Synchronized ECG Strip (Normal vs ST Elevation) -->'
      + '  <path d="' + ecgPath + '" fill="none" stroke="' + ecgStroke + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity="0.92"/>'
      + '</svg>';
  }

  // Procedural CanvasTexture Generators (Zero external 404 assets!)
  function createMyocardiumTextures(THREE, maxAniso) {
    const size = isAndroidWebView ? 256 : 512;
    const colCanvas = document.createElement('canvas');
    colCanvas.width = size;
    colCanvas.height = size;
    const cctx = colCanvas.getContext('2d');

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bctx = bumpCanvas.getContext('2d');

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rctx = roughCanvas.getContext('2d');

    if (cctx && bctx && rctx) {
      const grad = cctx.createLinearGradient(0, 0, size, size);
      grad.addColorStop(0, '#b52a40');
      grad.addColorStop(0.5, '#961e32');
      grad.addColorStop(1, '#751527');
      cctx.fillStyle = grad;
      cctx.fillRect(0, 0, size, size);

      bctx.fillStyle = '#808080';
      bctx.fillRect(0, 0, size, size);

      rctx.fillStyle = '#6c6c6c';
      rctx.fillRect(0, 0, size, size);

      // Layered helical cardiac myofibers + sub-epicardial capillary mesh
      const strands = isAndroidWebView ? 150 : 240;
      for (let i = 0; i < strands; i++) {
        const y = (i / strands) * size;
        const amp = (size / 64) + (i % 7) * (size / 256);
        cctx.beginPath();
        bctx.beginPath();
        rctx.beginPath();
        const step = size / 16;
        for (let x = 0; x <= size; x += step) {
          const yy = y + Math.sin((x / size) * Math.PI * 2 + i * 0.34) * amp;
          if (x === 0) {
            cctx.moveTo(x, yy);
            bctx.moveTo(x, yy);
            rctx.moveTo(x, yy);
          } else {
            cctx.lineTo(x, yy);
            bctx.lineTo(x, yy);
            rctx.lineTo(x, yy);
          }
        }
        cctx.strokeStyle = i % 3 === 0 ? 'rgba(235, 112, 128, 0.14)' : 'rgba(60, 7, 18, 0.17)';
        cctx.lineWidth = size / 180;
        cctx.stroke();

        bctx.strokeStyle = i % 2 === 0 ? 'rgba(225,225,225,0.22)' : 'rgba(35,35,35,0.24)';
        bctx.lineWidth = size / 160;
        bctx.stroke();

        rctx.strokeStyle = i % 2 === 0 ? 'rgba(165,165,165,0.22)' : 'rgba(72,72,72,0.22)';
        rctx.lineWidth = size / 160;
        rctx.stroke();
      }
    }

    const aniso = Math.min(maxAniso || 1, 8);
    const albedo = new THREE.CanvasTexture(colCanvas);
    albedo.colorSpace = THREE.SRGBColorSpace;
    albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
    albedo.repeat.set(2, 2);
    albedo.anisotropy = aniso;

    const bump = new THREE.CanvasTexture(bumpCanvas);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    bump.repeat.set(2, 2);
    bump.anisotropy = aniso;

    const roughness = new THREE.CanvasTexture(roughCanvas);
    roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
    roughness.repeat.set(2, 2);
    roughness.anisotropy = aniso;

    return { albedo, bump, roughness };
  }

  function createContactShadowTexture(THREE) {
    const s = 256;
    const c = document.createElement('canvas');
    c.width = s;
    c.height = s;
    const ctx = c.getContext('2d');
    if (ctx) {
      const g = ctx.createRadialGradient(s / 2, s / 2, 12, s / 2, s / 2, s / 2);
      g.addColorStop(0, 'rgba(0, 0, 0, 0.58)');
      g.addColorStop(0.5, 'rgba(0, 0, 0, 0.24)');
      g.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, s, s);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  // Smooth organically sculpted ventricle chamber geometry (supports split-hemisphere cutaway)
  function buildSculptedVentricle(THREE, rx, ry, rz, apexTiltX, bulgeZ, phiStart, phiLength) {
    const segW = isAndroidWebView ? 48 : 72;
    const segH = isAndroidWebView ? 40 : 60;
    const pStart = typeof phiStart === 'number' ? phiStart : 0;
    const pLen = typeof phiLength === 'number' ? phiLength : Math.PI * 2;
    const geo = new THREE.SphereGeometry(1, segW, segH, pStart, pLen);
    geo.computeVertexNormals();
    const pos = geo.attributes.position;
    const nor = geo.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i);
      let y = pos.getY(i);
      let z = pos.getZ(i);
      const apexFactor = y < 0 ? Math.max(0.22, 1 + y * 0.66) : (1 - y * 0.10);
      x = x * rx * apexFactor + (y < 0 ? -y * apexTiltX * 0.85 : 0);
      z = z * rz * apexFactor + Math.cos(y * 1.4) * bulgeZ * (z >= 0 ? 1 : 0.35);
      y = y * ry;
      const groove = Math.sin(x * 4.2 + y * 2.6) * 0.016;
      pos.setXYZ(i, x + groove, y, z + groove * 0.5);
      // Recompute outward-facing normals after displacement for clean lighting
      if (nor) {
        const nx = nor.getX(i);
        const ny = nor.getY(i);
        const nz = nor.getZ(i);
        const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
        pos.setXYZ(i, pos.getX(i) + (nx / len) * 0.006, pos.getY(i) + (ny / len) * 0.006, pos.getZ(i) + (nz / len) * 0.006);
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // --------------------------------------------------------------------------
  // Dedicated High-Detail Three.js Heart Engine (Lazy-Initialized on Tab Open)
  // --------------------------------------------------------------------------
  class CardiacHeartEngine {
    constructor() {
      this.mode = 'paused'; // 'studio' | 'paused'
      this.status = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback' | 'recovering'
      this.failureCode = '';
      this.failureDetail = '';
      this.loaderSource = '';
      this.glVersion = 'pending';

      this.territory = 'normal';
      this.pathology = 'normal'; // 'normal' | 'ischemia' | 'mi'
      this.miStage = 'acute';    // 'hyperacute' | 'acute' | 'subacute' | 'chronic'
      this.timeScale = 1.0;      // 1 | 0.5 | 0.25 | 0 (paused)
      this.showConduction = true;
      this.showCoronaryFlow = true;
      this.quizBlind = false;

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
      this.prevPhaseU = 0;
      this.lastTime = performance.now();
      this.lastRaycastMs = 0;
      this.camAnim = null;

      // V45 Cath-Lab Ultra State: Shaders, Primary PCI, Code 99 Shock, Pacemaker, Auscultation
      this.renderMode = 'anatomical'; // 'anatomical' | 'xray' | 'hologram'
      this.contrastPulse = 0;
      this.pciActive = false;
      this.pciProgress = 0; // 0..1 across 4 clinical stages
      this.pciReperfusion = 0; // 0..1 TIMI recovery & ST resolution
      this.pciStage = 'idle'; // 'idle' | 'wire' | 'balloon' | 'stent' | 'restored'
      this.pacemakerActive = false;
      this.auscultationMode = 'off'; // 'off' | 'normal' | 's3' | 'murmur'
      this.shockFlash = 0;

      this.stateListeners = [];
      this.partListeners = [];
      this.frameListeners = [];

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
      if (this.activeHost) this.renderHostOverlay(this.activeHost);
      this.emitState();
    }

    async bootstrap(forceRetry) {
      if (this.status === 'ready' && !forceRetry && this.isContextReady()) return true;
      if (this.bootstrapPromise && !forceRetry) return this.bootstrapPromise;

      const probe = ensureWebGLProbe(Boolean(forceRetry));
      this.glVersion = probe.version;

      if (forceRetry) {
        this.disposeRendererResources();
        this.fallback = false;
        this.contextLost = false;
        this.shadersCompiled = false;
        this.failureCode = '';
        this.failureDetail = '';
      }

      this.status = 'loading';
      if (this.activeHost) this.renderHostOverlay(this.activeHost);

      this.bootstrapPromise = (async () => {
        if (!probe.supported) {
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
        if (this.activeHost && this.mode === 'studio') {
          this.attachCanvasAndStart(this.activeHost, 0);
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
        this.setFallback('CONTEXT_CREATE_FAILED', 'GL context lost immediately after creation');
        return false;
      }

      try {
        const probe = ensureWebGLProbe(false);
        const qualityConfig = window.V45ThreeCore ? window.V45ThreeCore.getQualityConfig() : null;
        const useShadows = !isSoftwareGl && !this.compatRendererMode && (!qualityConfig || qualityConfig.shadows) && (probe.maxTex || 2048) >= 2048;
        this.useShadows = useShadows;

        this.renderer.outputColorSpace = THREE.SRGBColorSpace;
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 1.14;
        const maxDpr = isSoftwareGl ? 1 : (qualityConfig && qualityConfig.dpr ? qualityConfig.dpr : (isAndroidWebView ? 1.5 : 2));
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr, 1.5));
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
        this.camera.position.set(...CAMERA_PRESETS.anterior.pos);

        this.rebuildEnvironment();

        // Studio Key / Fill / Rim + Subsurface-Like Biological Lighting Rig
        this.hemiLight = new THREE.HemisphereLight(0xb6e3ff, 0x1e1326, 1.0);
        this.scene.add(this.hemiLight);

        this.keyLight = new THREE.DirectionalLight(0xfff0e4, 1.8);
        this.keyLight.position.set(3.2, 4.4, 4.2);
        if (useShadows) {
          this.keyLight.castShadow = true;
          this.keyLight.shadow.mapSize.set(2048, 2048);
          this.keyLight.shadow.camera.near = 0.5;
          this.keyLight.shadow.camera.far = 16;
          const d = 3.6;
          this.keyLight.shadow.camera.left = -d;
          this.keyLight.shadow.camera.right = d;
          this.keyLight.shadow.camera.top = d;
          this.keyLight.shadow.camera.bottom = -d;
          this.keyLight.shadow.bias = -0.0005;
          this.keyLight.shadow.normalBias = 0.02;
        }
        this.scene.add(this.keyLight);

        // Cool cyan clinical rim light for anatomical edge definition
        this.rimLight = new THREE.DirectionalLight(0x38bdf8, 1.4);
        this.rimLight.position.set(-4.0, 2.2, -3.2);
        this.scene.add(this.rimLight);

        // Warm subsurface-like red-rose backlight & interior cutaway fill
        this.subsurfaceLight = new THREE.PointLight(0xff5c77, 1.5, 12, 2);
        this.subsurfaceLight.position.set(1.5, -0.3, -2.5);
        this.scene.add(this.subsurfaceLight);

        this.underFill = new THREE.PointLight(0x38bdf8, 0.75, 12, 2);
        this.underFill.position.set(0, -2.1, 2.2);
        this.scene.add(this.underFill);

        // Soft ambient occlusion fill for deep crevices
        this.aoFill = new THREE.AmbientLight(0x2a1a20, 0.18);
        this.scene.add(this.aoFill);

        // OrbitControls with smooth touch/mouse orbit & zoom
        this.controls = new this.OrbitControls(this.camera, this.renderer.domElement);
        this.controls.enableDamping = !isSoftwareGl;
        this.controls.dampingFactor = 0.068;
        this.controls.enablePan = false;
        this.controls.enableZoom = true;
        this.controls.minDistance = 2.6;
        this.controls.maxDistance = 8.4;
        this.controls.target.set(...CAMERA_PRESETS.anterior.target);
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
      this.envRT = null;
      this.stop();
      this.status = 'recovering';

      if (this.contextLostTimer) window.clearTimeout(this.contextLostTimer);
      if (this.activeHost) this.renderHostOverlay(this.activeHost);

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
            this.myoTex.roughness.needsUpdate = true;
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
          if (this.mode === 'studio' && !document.hidden) this.start();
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
          this.myoTex.roughness.dispose();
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

      // Organic moist cardiac tissue PBR materials (subsurface sheen + controlled specular)
      this.matLV = new THREE.MeshPhysicalMaterial({
        color: 0xa62137,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.065,
        roughnessMap: myoTex.roughness,
        roughness: 0.5,
        metalness: 0.01,
        clearcoat: 0.4,
        clearcoatRoughness: 0.35,
        sheen: 0.68,
        sheenRoughness: 0.4,
        sheenColor: new THREE.Color(0xff758f),
        specularIntensity: 0.78,
        side: THREE.DoubleSide
      });

      this.matLVAnterior = this.matLV.clone();
      this.matLVAnterior.side = THREE.FrontSide;
      this.matLVAnterior.transparent = true;
      this.matLVAnterior.opacity = 1;

      this.matRV = new THREE.MeshPhysicalMaterial({
        color: 0x941e34,
        map: myoTex.albedo,
        bumpMap: myoTex.bump,
        bumpScale: 0.058,
        roughnessMap: myoTex.roughness,
        roughness: 0.53,
        metalness: 0.01,
        clearcoat: 0.38,
        clearcoatRoughness: 0.4,
        sheen: 0.64,
        sheenRoughness: 0.44,
        sheenColor: new THREE.Color(0xff8fa3),
        specularIntensity: 0.74,
        side: THREE.DoubleSide
      });

      this.matRVAnterior = this.matRV.clone();
      this.matRVAnterior.side = THREE.FrontSide;
      this.matRVAnterior.transparent = true;
      this.matRVAnterior.opacity = 1;

      this.matAtria = new THREE.MeshPhysicalMaterial({
        color: 0x89203b,
        roughness: 0.5,
        metalness: 0.02,
        clearcoat: 0.32,
        clearcoatRoughness: 0.38,
        sheen: 0.5,
        sheenColor: new THREE.Color(0xf472b6)
      });

      this.matAorta = new THREE.MeshPhysicalMaterial({
        color: 0xd94b5d,
        roughness: 0.38,
        metalness: 0.03,
        clearcoat: 0.38,
        clearcoatRoughness: 0.32,
        sheen: 0.36,
        sheenColor: new THREE.Color(0xffa6b2)
      });

      this.matPulm = new THREE.MeshPhysicalMaterial({
        color: 0x4b70c4,
        roughness: 0.44,
        metalness: 0.05,
        clearcoat: 0.3,
        clearcoatRoughness: 0.36
      });

      this.matVena = new THREE.MeshStandardMaterial({
        color: 0x3b5b9e,
        roughness: 0.52,
        metalness: 0.05
      });

      this.matEndo = new THREE.MeshPhysicalMaterial({
        color: 0x430b1a,
        roughness: 0.28,
        metalness: 0.025,
        clearcoat: 0.55,
        clearcoatRoughness: 0.26,
        sheen: 0.45,
        sheenColor: new THREE.Color(0xc83755),
        side: THREE.DoubleSide
      });

      this.matCutRim = new THREE.MeshPhysicalMaterial({
        color: 0xc2384e,
        roughness: 0.42,
        metalness: 0.015,
        clearcoat: 0.26,
        clearcoatRoughness: 0.4,
        sheen: 0.36,
        sheenColor: new THREE.Color(0xff9eb0),
        side: THREE.DoubleSide
      });

      this.matValve = new THREE.MeshStandardMaterial({
        color: 0xf7f0e6,
        emissive: 0x2b2118,
        emissiveIntensity: 0.25,
        roughness: 0.32,
        metalness: 0.03,
        side: THREE.DoubleSide
      });

      this.matChordae = new THREE.MeshStandardMaterial({
        color: 0xf2e7d8,
        emissive: 0x221a12,
        emissiveIntensity: 0.2,
        roughness: 0.38,
        metalness: 0.015
      });

      this.matVein = new THREE.MeshStandardMaterial({
        color: 0x3f5494,
        roughness: 0.46,
        metalness: 0.07,
        transparent: true,
        opacity: 1
      });

      // Individual Coronary Materials (dynamically highlighted on ischemia selection)
      this.matLMCA = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.28, metalness: 0.08, emissive: 0x260509, emissiveIntensity: 0.5, transparent: true, opacity: 1 });
      this.matLAD = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.28, metalness: 0.08, emissive: 0x260509, emissiveIntensity: 0.52, transparent: true, opacity: 1 });
      this.matLCx = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.3, metalness: 0.08, emissive: 0x260509, emissiveIntensity: 0.45, transparent: true, opacity: 1 });
      this.matRCA = new THREE.MeshStandardMaterial({ color: 0xf43f5e, roughness: 0.3, metalness: 0.08, emissive: 0x260509, emissiveIntensity: 0.45, transparent: true, opacity: 1 });

      // ----------------------------------------------------------------------
      // 1. Ventricles — High-resolution sculpted geometry (organic, non-egg shape)
      // ----------------------------------------------------------------------
      this.lvGroup = new THREE.Group();
      this.lvGroup.position.set(0.16, -0.18, -0.02);
      this.lvGroup.rotation.z = -0.22;
      this.heartRoot.add(this.lvGroup);

      const lvPostGeo = buildSculptedVentricle(THREE, 0.80, 1.08, 0.72, 0.28, 0.08, Math.PI, Math.PI);
      this.lvMesh = new THREE.Mesh(lvPostGeo, this.matLV);
      this.lvMesh.castShadow = this.useShadows;
      this.lvMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.lvMesh, 'lv_wall');
      this.lvGroup.add(this.lvMesh);

      this.rvGroup = new THREE.Group();
      this.rvGroup.position.set(-0.20, -0.14, 0.10);
      this.rvGroup.rotation.set(0.04, -0.14, -0.16);
      this.heartRoot.add(this.rvGroup);

      const rvPostGeo = buildSculptedVentricle(THREE, 0.64, 0.92, 0.56, 0.20, 0.09, Math.PI, Math.PI);
      this.rvMesh = new THREE.Mesh(rvPostGeo, this.matRV);
      this.rvMesh.castShadow = this.useShadows;
      this.rvMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.rvMesh, 'rv_wall');
      this.rvGroup.add(this.rvMesh);

      // Anterior shell (peelable wall for cutaway view)
      this.anteriorShellGroup = new THREE.Group();
      this.heartRoot.add(this.anteriorShellGroup);

      const lvAntGeo = buildSculptedVentricle(THREE, 0.80, 1.08, 0.72, 0.28, 0.08, 0, Math.PI);
      this.lvAntMesh = new THREE.Mesh(lvAntGeo, this.matLVAnterior);
      this.lvAntMesh.position.copy(this.lvGroup.position);
      this.lvAntMesh.rotation.copy(this.lvGroup.rotation);
      this.lvAntMesh.castShadow = this.useShadows;
      this.lvAntMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.lvAntMesh, 'lv_wall');
      this.anteriorShellGroup.add(this.lvAntMesh);

      const rvAntGeo = buildSculptedVentricle(THREE, 0.64, 0.92, 0.56, 0.20, 0.09, 0, Math.PI);
      this.rvAntMesh = new THREE.Mesh(rvAntGeo, this.matRVAnterior);
      this.rvAntMesh.position.copy(this.rvGroup.position);
      this.rvAntMesh.rotation.copy(this.rvGroup.rotation);
      this.rvAntMesh.castShadow = this.useShadows;
      this.rvAntMesh.receiveShadow = this.useShadows;
      this.registerPickable(this.rvAntMesh, 'rv_wall');
      this.anteriorShellGroup.add(this.rvAntMesh);

      // ----------------------------------------------------------------------
      // 2. Interior Cross-Section (hollow chambers, septum, papillary muscles, chordae, valves)
      // ----------------------------------------------------------------------
      this.interiorGroup = new THREE.Group();
      this.interiorGroup.visible = false;
      this.heartRoot.add(this.interiorGroup);

      // Endocardial cavity bowls
      const lvCavityGeo = buildSculptedVentricle(THREE, 0.56, 0.86, 0.54, 0.22, 0.04, Math.PI, Math.PI);
      const lvCavity = new THREE.Mesh(lvCavityGeo, this.matEndo);
      lvCavity.position.set(0.24, -0.18, 0.0);
      lvCavity.rotation.z = -0.22;
      this.registerPickable(lvCavity, 'lv_wall');
      this.interiorGroup.add(lvCavity);

      const rvCavityGeo = buildSculptedVentricle(THREE, 0.48, 0.74, 0.42, 0.16, 0.04, Math.PI, Math.PI);
      const rvCavity = new THREE.Mesh(rvCavityGeo, this.matEndo);
      rvCavity.position.set(-0.24, -0.14, 0.12);
      rvCavity.rotation.set(0.04, -0.14, -0.16);
      this.registerPickable(rvCavity, 'rv_wall');
      this.interiorGroup.add(rvCavity);

      // Cut-wall rims
      const lvCutRim = new THREE.Mesh(new THREE.TorusGeometry(0.56, 0.12, 16, 40), this.matCutRim);
      lvCutRim.scale.set(0.96, 1.4, 0.56);
      lvCutRim.position.set(0.25, -0.2, 0.02);
      lvCutRim.rotation.z = -0.22;
      this.registerPickable(lvCutRim, 'lv_wall');
      this.interiorGroup.add(lvCutRim);

      const rvCutRim = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.06, 14, 36), this.matCutRim);
      rvCutRim.scale.set(0.94, 1.34, 0.52);
      rvCutRim.position.set(-0.26, -0.15, 0.12);
      rvCutRim.rotation.set(0.04, -0.14, -0.16);
      this.registerPickable(rvCutRim, 'rv_wall');
      this.interiorGroup.add(rvCutRim);

      // Interventricular septum
      const septumGeo = new THREE.CapsuleGeometry(0.15, 0.96, 16, 28);
      const septumMesh = new THREE.Mesh(septumGeo, this.matCutRim);
      septumMesh.position.set(-0.02, -0.2, 0.08);
      septumMesh.rotation.z = -0.21;
      this.registerPickable(septumMesh, 'septum');
      this.interiorGroup.add(septumMesh);

      // Papillary muscles & chordae tendineae
      const papPositions = [
        { base: [0.48, -0.54, -0.08], top: [0.36, 0.26, -0.02] },
        { base: [0.24, -0.64, -0.04], top: [0.28, 0.26, -0.04] },
        { base: [-0.40, -0.46, 0.04], top: [-0.32, 0.24, 0.08] },
        { base: [-0.20, -0.54, 0.06], top: [-0.26, 0.24, 0.06] }
      ];
      papPositions.forEach((pp) => {
        const pap = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.28, 14), this.matCutRim);
        pap.position.set(...pp.base);
        this.registerPickable(pap, 'septum');
        this.interiorGroup.add(pap);

        const cCurve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(pp.base[0], pp.base[1] + 0.12, pp.base[2]),
          new THREE.Vector3((pp.base[0] + pp.top[0]) * 0.5, (pp.base[1] + pp.top[1]) * 0.5, pp.base[2] + 0.06),
          new THREE.Vector3(...pp.top)
        ]);
        const chord = new THREE.Mesh(new THREE.TubeGeometry(cCurve, 10, 0.014, 8, false), this.matChordae);
        this.interiorGroup.add(chord);
      });

      // 4 Valves with detailed leaflets
      this.valvesGroup = new THREE.Group();
      this.valveLeaflets = [];
      const valveSpecs = [
        { name: 'mitral', pos: [0.32, 0.32, -0.02], rot: [Math.PI / 2.3, 0, -0.22], r: 0.21, cusps: 2, isAV: true },
        { name: 'tricuspid', pos: [-0.32, 0.28, 0.10], rot: [Math.PI / 2.3, 0, 0.20], r: 0.22, cusps: 3, isAV: true },
        { name: 'aortic', pos: [0.07, 0.50, 0.06], rot: [Math.PI / 2.55, 0.12, 0], r: 0.16, cusps: 3, isAV: false },
        { name: 'pulmonary', pos: [-0.16, 0.46, 0.24], rot: [Math.PI / 2.55, -0.15, 0.1], r: 0.15, cusps: 3, isAV: false }
      ];
      valveSpecs.forEach((vs) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(vs.r, 0.034, 14, 32), this.matValve);
        ring.position.set(...vs.pos);
        ring.rotation.set(...vs.rot);
        this.registerPickable(ring, 'valves');
        this.valvesGroup.add(ring);

        const arc = (Math.PI * 2) / vs.cusps;
        for (let k = 0; k < vs.cusps; k++) {
          const leaf = new THREE.Mesh(new THREE.CircleGeometry(vs.r * 0.88, 16, 0, arc * 0.92), this.matValve);
          leaf.position.set(...vs.pos);
          leaf.rotation.set(vs.rot[0], vs.rot[1], vs.rot[2] + k * arc);
          leaf.userData.baseRotX = vs.rot[0];
          leaf.userData.side = (k % 2 === 0 ? 1 : -1) * (vs.isAV ? -1 : 1);
          this.valveLeaflets.push(leaf);
          this.valvesGroup.add(leaf);
        }
      });
      this.interiorGroup.add(this.valvesGroup);

      // ----------------------------------------------------------------------
      // 3. Atria + Auricles + Pulmonary Veins
      // ----------------------------------------------------------------------
      this.atriaGroup = new THREE.Group();

      const raMesh = new THREE.Mesh(new THREE.SphereGeometry(0.48, 32, 26), this.matAtria);
      raMesh.scale.set(0.98, 0.94, 0.9);
      raMesh.position.set(-0.58, 0.50, 0.08);
      this.registerPickable(raMesh, 'atria');
      this.atriaGroup.add(raMesh);

      const raAuricle = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.38, 16), this.matAtria);
      raAuricle.position.set(-0.48, 0.64, 0.46);
      raAuricle.rotation.set(0.88, 0.28, -0.58);
      this.registerPickable(raAuricle, 'atria');
      this.atriaGroup.add(raAuricle);

      const laMesh = new THREE.Mesh(new THREE.SphereGeometry(0.47, 32, 26), this.matAtria);
      laMesh.scale.set(1.08, 0.86, 0.88);
      laMesh.position.set(0.50, 0.58, -0.22);
      this.registerPickable(laMesh, 'atria');
      this.atriaGroup.add(laMesh);

      const laAuricle = new THREE.Mesh(new THREE.ConeGeometry(0.19, 0.34, 16), this.matAtria);
      laAuricle.position.set(0.64, 0.58, 0.16);
      laAuricle.rotation.set(0.92, -0.48, 0.68);
      this.registerPickable(laAuricle, 'atria');
      this.atriaGroup.add(laAuricle);

      // 4 Pulmonary Veins
      [
        [[0.60, 0.68, -0.26], [1.02, 0.76, -0.34]],
        [[0.60, 0.50, -0.28], [1.00, 0.48, -0.38]],
        [[0.24, 0.66, -0.42], [-0.06, 0.70, -0.70]],
        [[0.24, 0.50, -0.44], [-0.04, 0.48, -0.72]]
      ].forEach(([p0, p1]) => {
        const pvCurve = new THREE.CatmullRomCurve3([new THREE.Vector3(...p0), new THREE.Vector3(...p1)]);
        const pv = new THREE.Mesh(new THREE.TubeGeometry(pvCurve, 10, 0.068, 12, false), this.matAorta);
        this.registerPickable(pv, 'atria');
        this.atriaGroup.add(pv);
      });
      this.heartRoot.add(this.atriaGroup);

      // ----------------------------------------------------------------------
      // 4. Great Vessels — Aorta, Pulmonary Trunk, SVC, IVC
      // ----------------------------------------------------------------------
      const aortaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.07, 0.44, 0.08),
        new THREE.Vector3(0.18, 1.02, 0.05),
        new THREE.Vector3(0.10, 1.42, -0.08),
        new THREE.Vector3(-0.24, 1.40, -0.34),
        new THREE.Vector3(-0.30, 0.88, -0.54),
        new THREE.Vector3(-0.24, -0.52, -0.58)
      ]);
      const aortaMesh = new THREE.Mesh(new THREE.TubeGeometry(aortaCurve, 64, 0.22, 20, false), this.matAorta);
      aortaMesh.castShadow = this.useShadows;
      this.registerPickable(aortaMesh, 'aorta');
      this.heartRoot.add(aortaMesh);

      [
        [[0.10, 1.40, -0.04], [0.04, 1.78, -0.02]],
        [[-0.02, 1.44, -0.14], [-0.06, 1.82, -0.15]],
        [[-0.20, 1.38, -0.26], [-0.28, 1.74, -0.3]]
      ].forEach(([p0, p1]) => {
        const c = new THREE.CatmullRomCurve3([new THREE.Vector3(...p0), new THREE.Vector3(...p1)]);
        const br = new THREE.Mesh(new THREE.TubeGeometry(c, 14, 0.072, 14, false), this.matAorta);
        this.registerPickable(br, 'aorta');
        this.heartRoot.add(br);
      });

      const pulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.20, 0.36, 0.36),
        new THREE.Vector3(-0.10, 0.86, 0.38),
        new THREE.Vector3(0.30, 1.02, 0.16),
        new THREE.Vector3(0.82, 0.98, -0.08)
      ]);
      const pulmMesh = new THREE.Mesh(new THREE.TubeGeometry(pulmCurve, 40, 0.18, 18, false), this.matPulm);
      this.registerPickable(pulmMesh, 'pulmonary');
      this.heartRoot.add(pulmMesh);

      const rPulmCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.20, 0.98, 0.18),
        new THREE.Vector3(-0.32, 0.96, -0.1),
        new THREE.Vector3(-0.88, 0.90, -0.16)
      ]);
      const rPulmMesh = new THREE.Mesh(new THREE.TubeGeometry(rPulmCurve, 26, 0.14, 16, false), this.matPulm);
      this.registerPickable(rPulmMesh, 'pulmonary');
      this.heartRoot.add(rPulmMesh);

      const svcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.64, 1.54, -0.04),
        new THREE.Vector3(-0.62, 0.92, 0.04),
        new THREE.Vector3(-0.58, 0.60, 0.06)
      ]);
      const svcMesh = new THREE.Mesh(new THREE.TubeGeometry(svcCurve, 22, 0.16, 16, false), this.matVena);
      this.registerPickable(svcMesh, 'vena_cava');
      this.heartRoot.add(svcMesh);

      const ivcCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.56, 0.16, -0.14),
        new THREE.Vector3(-0.58, -0.90, -0.26)
      ]);
      const ivcMesh = new THREE.Mesh(new THREE.TubeGeometry(ivcCurve, 16, 0.16, 16, false), this.matVena);
      this.registerPickable(ivcMesh, 'vena_cava');
      this.heartRoot.add(ivcMesh);

      // ----------------------------------------------------------------------
      // 5. Coronary Artery Tree (LMCA, LAD+D1+D2, LCx+OM1+OM2, RCA+AM+PDA + Great Cardiac Vein)
      // ----------------------------------------------------------------------
      this.coronaryGroup = new THREE.Group();
      this.heartRoot.add(this.coronaryGroup);

      // Left Main Stem (LMCA)
      const lmcaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.08, 0.48, 0.24),
        new THREE.Vector3(0.12, 0.44, 0.52),
        new THREE.Vector3(0.10, 0.36, 0.72)
      ]);
      const lmcaMesh = new THREE.Mesh(new THREE.TubeGeometry(lmcaCurve, 14, 0.042, 10, false), this.matLMCA);
      this.registerPickable(lmcaMesh, 'lad');
      this.coronaryGroup.add(lmcaMesh);

      // LAD + D1 + D2 (proud along anterior interventricular sulcus so 100% unburied)
      const ladCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.10, 0.36, 0.72),
        new THREE.Vector3(0.08, 0.12, 0.84),
        new THREE.Vector3(0.14, -0.22, 0.82),
        new THREE.Vector3(0.24, -0.58, 0.64),
        new THREE.Vector3(0.32, -0.92, 0.38)
      ]);
      this.ladMesh = new THREE.Mesh(new THREE.TubeGeometry(ladCurve, 40, 0.038, 10, false), this.matLAD);
      this.registerPickable(this.ladMesh, 'lad');
      this.coronaryGroup.add(this.ladMesh);

      const d1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.09, 0.04, 0.84),
        new THREE.Vector3(0.46, -0.10, 0.74),
        new THREE.Vector3(0.76, -0.34, 0.48)
      ]);
      this.d1Mesh = new THREE.Mesh(new THREE.TubeGeometry(d1Curve, 22, 0.025, 8, false), this.matLAD);
      this.registerPickable(this.d1Mesh, 'lad');
      this.coronaryGroup.add(this.d1Mesh);

      const d2Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.18, -0.34, 0.78),
        new THREE.Vector3(0.48, -0.48, 0.60),
        new THREE.Vector3(0.68, -0.66, 0.36)
      ]);
      this.d2Mesh = new THREE.Mesh(new THREE.TubeGeometry(d2Curve, 18, 0.021, 8, false), this.matLAD);
      this.registerPickable(this.d2Mesh, 'lad');
      this.coronaryGroup.add(this.d2Mesh);

      // Great Cardiac Vein running alongside LAD
      const gcvCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.27, -0.78, 0.50),
        new THREE.Vector3(0.20, -0.28, 0.79),
        new THREE.Vector3(0.15, 0.10, 0.81),
        new THREE.Vector3(0.46, 0.34, 0.48)
      ]);
      const gcvMesh = new THREE.Mesh(new THREE.TubeGeometry(gcvCurve, 28, 0.017, 8, false), this.matVein);
      this.coronaryGroup.add(gcvMesh);

      // LCx + OM1 + OM2
      const lcxCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.12, 0.42, 0.54),
        new THREE.Vector3(0.64, 0.28, 0.34),
        new THREE.Vector3(0.92, 0.04, -0.02),
        new THREE.Vector3(0.80, -0.22, -0.38),
        new THREE.Vector3(0.44, -0.48, -0.56)
      ]);
      this.lcxMesh = new THREE.Mesh(new THREE.TubeGeometry(lcxCurve, 36, 0.035, 10, false), this.matLCx);
      this.registerPickable(this.lcxMesh, 'lcx');
      this.coronaryGroup.add(this.lcxMesh);

      const om1Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.86, 0.12, 0.08),
        new THREE.Vector3(0.92, -0.26, 0.12),
        new THREE.Vector3(0.80, -0.64, 0.10)
      ]);
      this.om1Mesh = new THREE.Mesh(new THREE.TubeGeometry(om1Curve, 20, 0.023, 8, false), this.matLCx);
      this.registerPickable(this.om1Mesh, 'lcx');
      this.coronaryGroup.add(this.om1Mesh);

      const om2Curve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(0.84, -0.08, -0.22),
        new THREE.Vector3(0.78, -0.44, -0.26),
        new THREE.Vector3(0.60, -0.72, -0.20)
      ]);
      this.om2Mesh = new THREE.Mesh(new THREE.TubeGeometry(om2Curve, 18, 0.02, 8, false), this.matLCx);
      this.registerPickable(this.om2Mesh, 'lcx');
      this.coronaryGroup.add(this.om2Mesh);

      // RCA + Acute Marginal + PDA
      const rcaCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.08, 0.38, 0.54),
        new THREE.Vector3(-0.52, 0.20, 0.58),
        new THREE.Vector3(-0.82, -0.14, 0.42),
        new THREE.Vector3(-0.68, -0.56, 0.24),
        new THREE.Vector3(-0.24, -0.88, 0.08),
        new THREE.Vector3(0.16, -0.96, -0.20)
      ]);
      this.rcaMesh = new THREE.Mesh(new THREE.TubeGeometry(rcaCurve, 40, 0.037, 10, false), this.matRCA);
      this.registerPickable(this.rcaMesh, 'rca');
      this.coronaryGroup.add(this.rcaMesh);

      const amCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.76, -0.22, 0.44),
        new THREE.Vector3(-0.46, -0.40, 0.62),
        new THREE.Vector3(-0.14, -0.56, 0.68)
      ]);
      this.amMesh = new THREE.Mesh(new THREE.TubeGeometry(amCurve, 18, 0.022, 8, false), this.matRCA);
      this.registerPickable(this.amMesh, 'rca');
      this.coronaryGroup.add(this.amMesh);

      // 9. Dynamic Stenotic Plaque / Thrombus Occlusion Ring
      this.plaqueMat = new THREE.MeshStandardMaterial({
        color: 0xfacc15,
        emissive: 0xf59e0b,
        emissiveIntensity: 1.5,
        roughness: 0.2,
        metalness: 0.35
      });
      this.plaqueRing = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.024, 12, 24), this.plaqueMat);
      this.plaqueRing.visible = false;
      this.coronaryGroup.add(this.plaqueRing);

      // 10. Dynamic Hypoperfused Myocardial Ischemia Zone
      this.ischemiaPatchMat = new THREE.MeshPhysicalMaterial({
        color: 0x4c1d95,
        emissive: 0x7c3aed,
        emissiveIntensity: 0.4,
        roughness: 0.65,
        metalness: 0.02,
        transparent: true,
        opacity: 0,
        depthWrite: false
      });
      this.ischemiaPatch = new THREE.Mesh(new THREE.SphereGeometry(0.58, 24, 20), this.ischemiaPatchMat);
      this.ischemiaPatch.scale.set(0.96, 1.16, 0.44);
      this.ischemiaPatch.visible = false;
      this.heartRoot.add(this.ischemiaPatch);

      // 11. InstancedMesh Hemodynamic Blood Flow Beads (48 beads, zero GC)
      this.flowPaths = [
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.56, 0.56, 0.06),
          new THREE.Vector3(-0.34, 0.24, 0.22),
          new THREE.Vector3(-0.22, -0.26, 0.24),
          new THREE.Vector3(-0.12, 0.72, 0.34),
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
      this.beadCount = 48;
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

      // 12. Coronary Arterial Blood Flow InstancedMesh (72 erythrocytes gliding along LMCA/LAD/D1/LCx/OM1/RCA)
      this.coronaryFlowCurves = [
        { key: 'lmca', curve: lmcaCurve, count: 8 },
        { key: 'lad',  curve: ladCurve,  count: 18 },
        { key: 'd1',   curve: d1Curve,   count: 8 },
        { key: 'lcx',  curve: lcxCurve,  count: 14 },
        { key: 'om1',  curve: om1Curve,  count: 8 },
        { key: 'rca',  curve: rcaCurve,  count: 16 }
      ];
      this.corFlowTotal = this.coronaryFlowCurves.reduce((s, c) => s + c.count, 0);
      const corGeo = new THREE.SphereGeometry(0.026, 7, 7);
      const corMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.coronaryFlowInstanced = new THREE.InstancedMesh(corGeo, corMat, this.corFlowTotal);
      this.coronaryFlowInstanced.frustumCulled = false;
      this.corFlowSeeds = [];
      let cfIdx = 0;
      this.coronaryFlowCurves.forEach((seg, segIdx) => {
        for (let k = 0; k < seg.count; k++) {
          const offset = k / seg.count;
          this.corFlowSeeds.push({ segIdx, key: seg.key, offset });
          seg.curve.getPointAt(offset, this._vec3);
          this._scale.set(0.85, 0.85, 0.85);
          this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
          this.coronaryFlowInstanced.setMatrixAt(cfIdx, this._mat4);
          this._colorA.setHex(0xfef08a);
          this.coronaryFlowInstanced.setColorAt(cfIdx, this._colorA);
          cfIdx++;
        }
      });
      this.coronaryFlowInstanced.instanceMatrix.needsUpdate = true;
      if (this.coronaryFlowInstanced.instanceColor) this.coronaryFlowInstanced.instanceColor.needsUpdate = true;
      this.coronaryFlowInstanced.computeBoundingSphere();
      this.coronaryGroup.add(this.coronaryFlowInstanced);

      // 13. Live 3D Cardiac Conduction System (SA Node -> Internodal -> AV Node -> Bundle of His -> LBB/RBB -> Purkinje)
      this.conductionGroup = new THREE.Group();
      this.heartRoot.add(this.conductionGroup);

      this.saNodeMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.95 });
      this.avNodeMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.92 });
      this.condWireMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.42, depthWrite: false });
      this.purkinjeWireMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.45, depthWrite: false });

      this.saNodeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.068, 12, 12), this.saNodeMat);
      this.saNodeMesh.position.set(-0.56, 0.66, 0.24);
      this.conductionGroup.add(this.saNodeMesh);

      this.avNodeMesh = new THREE.Mesh(new THREE.SphereGeometry(0.064, 12, 12), this.avNodeMat);
      this.avNodeMesh.position.set(-0.18, 0.30, 0.22);
      this.conductionGroup.add(this.avNodeMesh);

      this.condCurves = {
        atrial1: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.56, 0.66, 0.24),
          new THREE.Vector3(-0.44, 0.50, 0.36),
          new THREE.Vector3(-0.18, 0.30, 0.22)
        ]),
        atrial2: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.56, 0.66, 0.24),
          new THREE.Vector3(-0.10, 0.64, 0.16),
          new THREE.Vector3(0.42, 0.58, 0.08)
        ]),
        hisLbb: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.18, 0.30, 0.22),
          new THREE.Vector3(-0.02, 0.14, 0.18),
          new THREE.Vector3(0.12, -0.34, 0.24),
          new THREE.Vector3(0.32, -0.78, 0.26),
          new THREE.Vector3(0.66, -0.44, 0.28),
          new THREE.Vector3(0.76, 0.04, 0.22)
        ]),
        hisRbb: new THREE.CatmullRomCurve3([
          new THREE.Vector3(-0.18, 0.30, 0.22),
          new THREE.Vector3(-0.04, 0.10, 0.20),
          new THREE.Vector3(-0.14, -0.38, 0.28),
          new THREE.Vector3(-0.46, -0.58, 0.34),
          new THREE.Vector3(-0.68, -0.18, 0.36)
        ])
      };

      Object.entries(this.condCurves).forEach(([k, crv]) => {
        const isVent = k.startsWith('his');
        const wire = new THREE.Mesh(
          new THREE.TubeGeometry(crv, 24, isVent ? 0.014 : 0.012, 6, false),
          isVent ? this.purkinjeWireMat : this.condWireMat
        );
        this.conductionGroup.add(wire);
      });

      this.condPulseCount = 16;
      const pulseGeo = new THREE.SphereGeometry(0.042, 8, 8);
      const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      this.condPulseInstanced = new THREE.InstancedMesh(pulseGeo, pulseMat, this.condPulseCount);
      this.condPulseInstanced.frustumCulled = false;
      for (let i = 0; i < this.condPulseCount; i++) {
        this._scale.set(0.001, 0.001, 0.001);
        this._mat4.compose(this._vec3.set(0, 0, 0), this._quat.identity(), this._scale);
        this.condPulseInstanced.setMatrixAt(i, this._mat4);
        this._colorA.setHex(0x38bdf8);
        this.condPulseInstanced.setColorAt(i, this._colorA);
      }
      this.condPulseInstanced.instanceMatrix.needsUpdate = true;
      if (this.condPulseInstanced.instanceColor) this.condPulseInstanced.instanceColor.needsUpdate = true;
      this.conductionGroup.add(this.condPulseInstanced);
    }

    buildStudioPedestal() {
      const THREE = this.THREE;
      const shadowTex = createContactShadowTexture(THREE);
      this.shadowTex = shadowTex;
      const shadowPlane = new THREE.Mesh(
        new THREE.PlaneGeometry(3.5, 3.5),
        new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.44, depthWrite: false })
      );
      shadowPlane.rotation.x = -Math.PI / 2;
      shadowPlane.position.set(0, -1.48, 0);
      this.scene.add(shadowPlane);

      const baseRingPts = [
        new THREE.Vector2(0.01, 0),
        new THREE.Vector2(1.26, 0),
        new THREE.Vector2(1.29, 0.04),
        new THREE.Vector2(1.19, 0.08),
        new THREE.Vector2(0.01, 0.08)
      ];
      const baseGeo = new THREE.LatheGeometry(baseRingPts, 48);
      this.baseMat = new THREE.MeshStandardMaterial({
        color: 0x0f1d32,
        roughness: 0.32,
        metalness: 0.74
      });
      const baseMesh = new THREE.Mesh(baseGeo, this.baseMat);
      baseMesh.position.set(0, -1.56, 0);
      baseMesh.receiveShadow = this.useShadows;
      this.scene.add(baseMesh);

      this.accentRingMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
      const accentRing = new THREE.Mesh(
        new THREE.TorusGeometry(1.23, 0.013, 10, 64),
        this.accentRingMat
      );
      accentRing.rotation.x = Math.PI / 2;
      accentRing.position.set(0, -1.475, 0);
      this.scene.add(accentRing);

      this.buildV45Enhancements();
    }

    buildV45Enhancements() {
      const THREE = this.THREE;
      if (!THREE || !this.heartRoot) return;

      // 1) Custom GLSL Shaders: Cath-Lab X-Ray Fluoroscopy & Clinical Hologram
      this.xrayMat = new THREE.ShaderMaterial({
        uniforms: {
          uTint: { value: new THREE.Color(0x93c5fd) },
          uCore: { value: new THREE.Color(0x0b1f3a) },
          uOpacity: { value: 0.78 }
        },
        vertexShader: [
          'varying vec3 vNorm;',
          'varying vec3 vViewPos;',
          'void main() {',
          '  vNorm = normalize(normalMatrix * normal);',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vViewPos = -mv.xyz;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform vec3 uTint;',
          'uniform vec3 uCore;',
          'uniform float uOpacity;',
          'varying vec3 vNorm;',
          'varying vec3 vViewPos;',
          'void main() {',
          '  vec3 vd = normalize(vViewPos);',
          '  float fresnel = pow(1.0 - abs(dot(vd, normalize(vNorm))), 2.1);',
          '  vec3 col = mix(uCore, uTint, fresnel);',
          '  float alpha = clamp(0.16 + fresnel * uOpacity, 0.14, 0.92);',
          '  gl_FragColor = vec4(col, alpha);',
          '}'
        ].join('\n'),
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide
      });

      this.holoMat = new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uColorA: { value: new THREE.Color(0x06b6d4) },
          uColorB: { value: new THREE.Color(0x10b981) }
        },
        vertexShader: [
          'varying vec3 vNorm;',
          'varying vec3 vViewPos;',
          'varying vec3 vWorldPos;',
          'void main() {',
          '  vNorm = normalize(normalMatrix * normal);',
          '  vec4 wp = modelMatrix * vec4(position, 1.0);',
          '  vWorldPos = wp.xyz;',
          '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
          '  vViewPos = -mv.xyz;',
          '  gl_Position = projectionMatrix * mv;',
          '}'
        ].join('\n'),
        fragmentShader: [
          'uniform float uTime;',
          'uniform vec3 uColorA;',
          'uniform vec3 uColorB;',
          'varying vec3 vNorm;',
          'varying vec3 vViewPos;',
          'varying vec3 vWorldPos;',
          'void main() {',
          '  vec3 vd = normalize(vViewPos);',
          '  float rim = pow(1.0 - abs(dot(vd, normalize(vNorm))), 2.3);',
          '  float scan = 0.55 + 0.45 * sin(vWorldPos.y * 28.0 - uTime * 5.2);',
          '  vec3 col = mix(uColorB, uColorA, rim) * (0.55 + scan * 0.65);',
          '  float alpha = clamp(0.18 + rim * 0.72 * scan, 0.15, 0.92);',
          '  gl_FragColor = vec4(col, alpha);',
          '}'
        ].join('\n'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide
      });

      // Hologram Telemetry Reticle Ring beneath heart
      this.holoReticle = new THREE.Group();
      const retMat = new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.48,
        side: THREE.DoubleSide
      });
      const ringA = new THREE.Mesh(new THREE.RingGeometry(1.36, 1.40, 64), retMat);
      ringA.rotation.x = -Math.PI / 2;
      const ringB = new THREE.Mesh(new THREE.RingGeometry(1.62, 1.645, 48), retMat);
      ringB.rotation.x = -Math.PI / 2;
      this.holoReticle.add(ringA, ringB);
      this.holoReticle.position.set(0, -1.44, 0);
      this.holoReticle.visible = false;
      this.scene.add(this.holoReticle);

      // Cache original PBR material on myocardial/chamber meshes for instant mode switching
      this.shaderTargetMeshes = [];
      [this.lvGroup, this.rvGroup, this.atriaGroup, this.anteriorShellGroup].forEach((grp) => {
        if (!grp) return;
        grp.traverse((ch) => {
          if (ch.isMesh && ch.material && ch !== this.ischemiaPatch && ch !== this.plaqueRing) {
            ch.userData._origMat = ch.material;
            this.shaderTargetMeshes.push(ch);
          }
        });
      });

      // 2) 3D Primary PCI Cath-Lab Assembly (Guidewire + Angioplasty Balloon + Metallic Stent Mesh)
      this.pciGroup = new THREE.Group();
      this.pciGroup.visible = false;
      this.heartRoot.add(this.pciGroup);

      const wireMat = new THREE.MeshStandardMaterial({
        color: 0xe2e8f0,
        metalness: 0.95,
        roughness: 0.14,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.35
      });
      this.pciWireMat = wireMat;
      this.pciWireMesh = null;

      this.pciBalloonMat = new THREE.MeshPhysicalMaterial({
        color: 0x38bdf8,
        emissive: 0x0284c7,
        emissiveIntensity: 0.45,
        roughness: 0.18,
        metalness: 0.05,
        transparent: true,
        opacity: 0.72,
        clearcoat: 1.0
      });
      this.pciBalloonMesh = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, 0.24, 10, 20), this.pciBalloonMat);
      this.pciBalloonMesh.visible = false;
      this.pciGroup.add(this.pciBalloonMesh);

      this.pciStentMat = new THREE.MeshStandardMaterial({
        color: 0xf8fafc,
        metalness: 0.96,
        roughness: 0.14,
        wireframe: true,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.4
      });
      this.pciStentMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.28, 16, 6, true), this.pciStentMat);
      this.pciStentMesh.visible = false;
      this.pciGroup.add(this.pciStentMesh);

      // 3) 3D Code 99 Defibrillator Paddles + Electric Lightning Arc Bolt
      this.shockGroup = new THREE.Group();
      this.shockGroup.visible = false;
      this.heartRoot.add(this.shockGroup);

      const padMetal = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.92, roughness: 0.18 });
      const padHandle = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.35, metalness: 0.15 });
      const makePaddle = (x, y, z, rz) => {
        const g = new THREE.Group();
        const plate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.26, 0.06), padMetal);
        const grip = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 0.18), padHandle);
        grip.position.z = 0.11;
        g.add(plate, grip);
        g.position.set(x, y, z);
        g.rotation.z = rz;
        return g;
      };
      this.shockGroup.add(makePaddle(-1.25, 0.85, 0.92, -0.45));
      this.shockGroup.add(makePaddle(1.18, -0.78, 0.92, 0.45));

      const arcPts = new Float32Array(18 * 3);
      this.shockArcGeo = new THREE.BufferGeometry();
      this.shockArcGeo.setAttribute('position', new THREE.BufferAttribute(arcPts, 3));
      this.shockArcMat = new THREE.LineBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.95 });
      this.shockArcLine = new THREE.Line(this.shockArcGeo, this.shockArcMat);
      this.shockGroup.add(this.shockArcLine);

      this.shockLight = new THREE.PointLight(0x7dd3fc, 0, 8);
      this.shockLight.position.set(0, 0.1, 1.4);
      this.shockGroup.add(this.shockLight);

      // 4) 3D Transvenous Temporary Pacemaker Lead (SVC -> RA -> RV Apex) + Capture Wave Ring
      this.paceGroup = new THREE.Group();
      this.paceGroup.visible = false;
      this.heartRoot.add(this.paceGroup);

      const paceCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.62, 1.48, -0.10),
        new THREE.Vector3(-0.60, 0.72, 0.04),
        new THREE.Vector3(-0.46, 0.18, 0.20),
        new THREE.Vector3(-0.24, -0.45, 0.28),
        new THREE.Vector3(-0.08, -0.92, 0.24)
      ]);
      const paceLeadGeo = new THREE.TubeGeometry(paceCurve, 36, 0.022, 10, false);
      const paceLeadMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.55 });
      this.paceGroup.add(new THREE.Mesh(paceLeadGeo, paceLeadMat));

      this.paceTipMat = new THREE.MeshStandardMaterial({
        color: 0xfef08a,
        emissive: 0xfacc15,
        emissiveIntensity: 1.2,
        metalness: 0.85,
        roughness: 0.15
      });
      const paceTip = new THREE.Mesh(new THREE.SphereGeometry(0.052, 16, 16), this.paceTipMat);
      paceTip.position.set(-0.08, -0.92, 0.24);
      this.paceGroup.add(paceTip);

      this.paceRingMat = new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.0,
        side: THREE.DoubleSide
      });
      this.paceRingMesh = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.014, 10, 32), this.paceRingMat);
      this.paceRingMesh.position.set(-0.08, -0.92, 0.28);
      this.paceGroup.add(this.paceRingMesh);
    }

    setRenderMode(mode) {
      if (!['anatomical', 'xray', 'hologram'].includes(mode)) return;
      this.renderMode = mode;
      if (this.shaderTargetMeshes) {
        for (let i = 0; i < this.shaderTargetMeshes.length; i++) {
          const m = this.shaderTargetMeshes[i];
          if (mode === 'xray') m.material = this.xrayMat;
          else if (mode === 'hologram') m.material = this.holoMat;
          else if (m.userData._origMat) m.material = m.userData._origMat;
        }
      }
      if (this.holoReticle) this.holoReticle.visible = mode === 'hologram';
      this.emitState();
    }

    injectContrastDye() {
      this.contrastPulse = 1.0;
      if (this.renderMode === 'anatomical') {
        this.setRenderMode('xray');
      }
      this.emitState();
    }

    startPciProcedure() {
      if (this.territory === 'normal' || this.pathology === 'normal') {
        this.territory = 'anterior_lad';
        this.pathology = 'mi';
        this.miStage = 'acute';
        this.updatePathologyVisuals();
      }
      this.pciActive = true;
      this.pciProgress = 0.001;
      this.pciReperfusion = 0;
      this.pciStage = 'wire';
      this.setCameraPreset('coronary');

      // Rebuild guidewire tube along active culprit vessel curve
      if (this.pciGroup && this.coronaryFlowCurves && this.coronaryFlowCurves.length && this.THREE) {
        if (this.pciWireMesh) {
          this.pciGroup.remove(this.pciWireMesh);
          if (this.pciWireMesh.geometry) this.pciWireMesh.geometry.dispose();
        }
        const matchSeg = this.coronaryFlowCurves.find((s) => this.isCulpritVessel(s.key)) || this.coronaryFlowCurves[0];
        const geo = new this.THREE.TubeGeometry(matchSeg.curve, 48, 0.016, 8, false);
        geo.setDrawRange(0, 0);
        this.pciWireMesh = new this.THREE.Mesh(geo, this.pciWireMat);
        this.pciGroup.add(this.pciWireMesh);

        // Orient balloon & stent cleanly along culprit lesion tangent
        const pt = matchSeg.curve.getPointAt(0.35);
        const tan = matchSeg.curve.getTangentAt(0.35).normalize();
        const up = new this.THREE.Vector3(0, 1, 0);
        const q = new this.THREE.Quaternion().setFromUnitVectors(up, tan);
        this.pciBalloonMesh.position.copy(pt);
        this.pciBalloonMesh.quaternion.copy(q);
        this.pciStentMesh.position.copy(pt);
        this.pciStentMesh.quaternion.copy(q);
      }
      if (this.pciGroup) this.pciGroup.visible = true;
      this.emitState();
    }

    resetPci() {
      this.pciActive = false;
      this.pciProgress = 0;
      this.pciReperfusion = 0;
      this.pciStage = 'idle';
      if (this.pciGroup) this.pciGroup.visible = false;
      if (this.pciBalloonMesh) this.pciBalloonMesh.visible = false;
      if (this.pciStentMesh) this.pciStentMesh.visible = false;
      this.emitState();
    }

    setAuscultationMode(mode) {
      if (!['off', 'normal', 's3', 'murmur'].includes(mode)) return;
      this.auscultationMode = mode;
      if (mode !== 'off' && window.V45Audio) window.V45Audio.unlock();
      this.emitState();
    }

    togglePacemaker(force) {
      this.pacemakerActive = typeof force === 'boolean' ? force : !this.pacemakerActive;
      if (this.paceGroup) this.paceGroup.visible = this.pacemakerActive;
      if (this.pacemakerActive) {
        this.rhythm = 'sinus_72';
        this.bpm = 70;
        if (this.targetCutaway < 0.25) this.setCutaway(0.36);
      }
      this.emitState();
    }

    deliverDefibShock() {
      if (window.V45Audio) {
        window.V45Audio.unlock();
        window.V45Audio.playDefibShock();
      }
      this.shockFlash = 1.0;
      if (this.shockGroup) this.shockGroup.visible = true;
      // Convert VT/VF or AFib back to sinus ROSC!
      if (this.rhythm === 'vf_300' || this.rhythm === 'vt_180' || this.rhythm === 'afib_115') {
        this.rhythm = 'sinus_72';
        this.bpm = 78;
      }
      this.emitState();
    }

    computeEjectionFraction() {
      if (this.rhythm === 'vf_300') return 0;
      if (this.rhythm === 'vt_180') return 22;
      if (this.territory === 'normal' || this.pathology === 'normal') return 62;
      const base = this.territory === 'extensive_lmca' ? 25
        : (this.territory === 'anterior_lad' ? 34 : 42);
      const modeAdj = this.pathology === 'ischemia' ? 14 : 0;
      const repBonus = Math.round(this.pciReperfusion * 22);
      return Math.min(62, Math.max(18, base + modeAdj + repBonus));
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
      this.scene.fog = new this.THREE.FogExp2(bgHex, 0.062);
      if (this.baseMat) this.baseMat.color.setHex(baseHex);
    }

    updatePathologyVisuals() {
      if (!this.scene || !this.matLAD || !this.matLCx || !this.matRCA) return;
      const id = this.territory;
      const pMode = this.pathology;
      const hideClues = this.quizBlind;
      const activeAbnormal = !hideClues && id !== 'normal' && pMode !== 'normal';

      [this.matLMCA, this.matLAD, this.matLCx, this.matRCA].forEach((m) => {
        if (!m) return;
        m.color.setHex(0xef4444);
        m.emissive.setHex(0x220408);
        m.emissiveIntensity = 0.38;
      });

      if (this.accentRingMat) {
        if (!activeAbnormal) this.accentRingMat.color.setHex(0x10b981);
        else if (pMode === 'ischemia') this.accentRingMat.color.setHex(0xf59e0b);
        else this.accentRingMat.color.setHex(0xf43f5e);
      }

      if (!activeAbnormal) {
        this.plaqueRing.visible = false;
        this.ischemiaPatch.visible = false;
        return;
      }

      // Highlight culprit artery(ies)
      const culpritHex = pMode === 'ischemia' ? 0xfbbf24 : 0xfacc15;
      const culpritEmissive = pMode === 'ischemia' ? 0xd97706 : 0xea580c;

      // Color ischemia vs MI stages (hyperacute/acute crimson-violet, subacute bruised purple, chronic fibrotic scar)
      if (pMode === 'ischemia') {
        this.ischemiaPatchMat.color.setHex(0xb45309);
        this.ischemiaPatchMat.emissive.setHex(0xf59e0b);
        this.ischemiaPatchMat.emissiveIntensity = 0.45;
        this.plaqueMat.color.setHex(0xfacc15);
        this.plaqueMat.emissive.setHex(0xf59e0b);
      } else if (this.miStage === 'chronic') {
        this.ischemiaPatchMat.color.setHex(0x475569);
        this.ischemiaPatchMat.emissive.setHex(0x64748b);
        this.ischemiaPatchMat.emissiveIntensity = 0.22;
        this.plaqueMat.color.setHex(0x94a3b8);
        this.plaqueMat.emissive.setHex(0x475569);
      } else if (this.miStage === 'subacute') {
        this.ischemiaPatchMat.color.setHex(0x4c1d95);
        this.ischemiaPatchMat.emissive.setHex(0x7c3aed);
        this.ischemiaPatchMat.emissiveIntensity = 0.48;
        this.plaqueMat.color.setHex(0xdc2626);
        this.plaqueMat.emissive.setHex(0x991b1b);
      } else {
        // Hyperacute / Acute STEMI
        this.ischemiaPatchMat.color.setHex(0x7f1d1d);
        this.ischemiaPatchMat.emissive.setHex(0xe11d48);
        this.ischemiaPatchMat.emissiveIntensity = 0.68;
        this.plaqueMat.color.setHex(0xef4444);
        this.plaqueMat.emissive.setHex(0xf97316);
      }

      const highlightMat = (m) => {
        if (!m) return;
        m.color.setHex(culpritHex);
        m.emissive.setHex(culpritEmissive);
        m.emissiveIntensity = 1.3;
      };

      this.ischemiaPatch.scale.set(0.96, 1.16, 0.44);
      if (id === 'anterior_lad') {
        highlightMat(this.matLAD);
        this.plaqueRing.position.set(0.09, 0.04, 0.84);
        this.plaqueRing.rotation.set(0.32, 0.08, 0.16);
        this.plaqueRing.visible = true;
        this.ischemiaPatch.position.set(0.24, -0.28, 0.56);
        this.ischemiaPatch.rotation.set(0.15, 0.35, -0.2);
        this.ischemiaPatch.visible = true;
      } else if (id === 'inferior_rca') {
        highlightMat(this.matRCA);
        this.plaqueRing.position.set(-0.74, -0.30, 0.36);
        this.plaqueRing.rotation.set(0.5, 0.9, 0.1);
        this.plaqueRing.visible = true;
        this.ischemiaPatch.position.set(-0.22, -0.72, 0.14);
        this.ischemiaPatch.rotation.set(0.95, -0.3, 0.2);
        this.ischemiaPatch.visible = true;
      } else if (id === 'lateral_lcx') {
        highlightMat(this.matLCx);
        this.plaqueRing.position.set(0.84, 0.12, 0.08);
        this.plaqueRing.rotation.set(0.2, 1.35, 0.3);
        this.plaqueRing.visible = true;
        this.ischemiaPatch.position.set(0.72, -0.22, -0.04);
        this.ischemiaPatch.rotation.set(0.1, 1.45, -0.15);
        this.ischemiaPatch.visible = true;
      } else if (id === 'posterior') {
        highlightMat(this.matLCx);
        this.plaqueRing.position.set(0.68, -0.28, -0.44);
        this.plaqueRing.rotation.set(0.4, 2.2, 0.2);
        this.plaqueRing.visible = true;
        this.ischemiaPatch.position.set(0.24, -0.26, -0.58);
        this.ischemiaPatch.rotation.set(0.1, 0.1, -0.15);
        this.ischemiaPatch.visible = true;
      } else if (id === 'extensive_lmca') {
        highlightMat(this.matLMCA);
        highlightMat(this.matLAD);
        highlightMat(this.matLCx);
        this.plaqueRing.position.set(0.11, 0.41, 0.62);
        this.plaqueRing.rotation.set(0.4, 0.2, 0.1);
        this.plaqueRing.visible = true;
        this.ischemiaPatch.position.set(0.42, -0.20, 0.36);
        this.ischemiaPatch.rotation.set(0.1, 0.72, -0.18);
        this.ischemiaPatch.scale.set(1.22, 1.32, 0.56);
        this.ischemiaPatch.visible = true;
      }
    }

    setTerritory(id) {
      if (!TERRITORIES[id]) return;
      this.territory = id;
      this.resetPci();
      if (id === 'normal') {
        this.pathology = 'normal';
      } else if (this.pathology === 'normal') {
        this.pathology = 'mi';
      }
      this.updatePathologyVisuals();
      if (this.fallback && this.activeHost) {
        this.renderHostOverlay(this.activeHost);
      }
      this.emitState();
    }

    setPathology(mode) {
      if (!['normal', 'ischemia', 'mi'].includes(mode)) return;
      this.pathology = mode;
      if (mode === 'normal') {
        this.territory = 'normal';
      } else if (this.territory === 'normal') {
        this.territory = 'anterior_lad';
      }
      this.updatePathologyVisuals();
      if (this.fallback && this.activeHost) {
        this.renderHostOverlay(this.activeHost);
      }
      this.emitState();
    }

    setMiStage(stage) {
      if (!['hyperacute', 'acute', 'subacute', 'chronic'].includes(stage)) return;
      this.miStage = stage;
      if (this.pathology !== 'mi') {
        this.pathology = 'mi';
        if (this.territory === 'normal') this.territory = 'anterior_lad';
      }
      this.updatePathologyVisuals();
      this.emitState();
    }

    setTimeScale(scale) {
      const v = Number(scale);
      if (!Number.isFinite(v)) return;
      this.timeScale = Math.max(0, Math.min(2, v));
      this.emitState();
    }

    setShowConduction(on) {
      this.showConduction = Boolean(on);
      if (this.conductionGroup) this.conductionGroup.visible = this.showConduction;
      this.emitState();
    }

    setShowCoronaryFlow(on) {
      this.showCoronaryFlow = Boolean(on);
      if (this.coronaryFlowInstanced) this.coronaryFlowInstanced.visible = this.showCoronaryFlow;
      this.emitState();
    }

    setQuizBlind(blind) {
      this.quizBlind = Boolean(blind);
      this.updatePathologyVisuals();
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
      if (isSoftwareGl) {
        this.currentCutaway = this.targetCutaway;
      }
      this.emitState();
    }

    toggleCutaway() {
      this.setCutaway(this.targetCutaway >= 0.35 ? 0 : 0.78);
    }

    setCameraPreset(presetName) {
      const p = CAMERA_PRESETS[presetName] || CAMERA_PRESETS.anterior;
      if (!this.camera || !this.THREE) return;
      this.camAnim = {
        pos: new this.THREE.Vector3(...p.pos),
        target: new this.THREE.Vector3(...p.target)
      };
    }

    resetCamera() {
      this.selectedPart = null;
      this.setCameraPreset('anterior');
      if (this.heartRoot) this.heartRoot.rotation.y = 0;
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
          + buildInteractiveHeartSvg(this.territory, this.bpm, 'loading')
          + '<strong class="v42-fb-title">در حال بارگذاری استودیو سه‌بعدی قلب...</strong>'
          + '<span class="v42-fb-sub">موتور گرافیکی ' + esc(this.glVersion === 'webgl2' ? 'WebGL2' : (this.glVersion === 'webgl' ? 'WebGL' : '3D')) + '</span>'
          + '</div>';
        return;
      }

      if (this.status === 'recovering') {
        ov.innerHTML = ''
          + '<div class="v42-webgl-fallback">'
          + buildInteractiveHeartSvg(this.territory, this.bpm, 'recover')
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
          + buildInteractiveHeartSvg(this.territory, this.bpm, 'fb')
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
      if (ok && this.activeHost && this.mode === 'studio') {
        this.attachCanvasAndStart(this.activeHost, 0);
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

      if (w < 40 || h < 40) {
        if (tries < 12) {
          if (this.resizeTimer) window.clearTimeout(this.resizeTimer);
          this.resizeTimer = window.setTimeout(() => {
            if (this.activeHost === hostEl && this.mode === 'studio') {
              this.attachCanvasAndStart(hostEl, tries + 1);
            }
          }, tries < 4 ? 50 : 140);
          return;
        }
        if (this.mode === 'studio' && !document.hidden) {
          this.setFallback('ZERO_CONTAINER', 'Studio viewport measured ' + w + 'x' + h + 'px');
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
      if (!document.hidden) this.start();
    }

    mountIntoStudio(hostEl) {
      if (!hostEl) return;
      this.activeHost = hostEl;
      this.mode = 'studio';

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

    pauseStudio() {
      this.mode = 'paused';
      this.stop();
    }

    setQuality(config) {
      if (!config || !this.renderer) return;
      const { THREE } = this;
      const pixelRatio = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, config.dpr || 1, 1.5);
      this.renderer.setPixelRatio(pixelRatio);
      this.renderer.shadowMap.enabled = !!config.shadows && !isSoftwareGl && !this.compatRendererMode;
      this.useShadows = this.renderer.shadowMap.enabled;
      if (this.keyLight) {
        this.keyLight.castShadow = this.useShadows;
        if (this.useShadows && this.keyLight.shadow) this.keyLight.shadow.mapSize.set(1024, 1024);
      }
      if (this.scene) {
        this.scene.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = this.useShadows;
            obj.receiveShadow = this.useShadows;
          }
        });
      }
      this.renderer.shadowMap.needsUpdate = true;
      if (this.activeHost) this.resizeToHost(this.activeHost, true);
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
      this.camera.fov = aspect < 0.72 ? 52 : (aspect < 1.0 ? 45 : 38);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(w, h, false);

      if (!skipRender && this.scene && this.mode === 'studio' && this.isContextReady()) {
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
        territoryInfo: TERRITORIES[this.territory] || TERRITORIES.normal,
        pathology: this.pathology,
        miStage: this.miStage,
        timeScale: this.timeScale,
        showConduction: this.showConduction,
        showCoronaryFlow: this.showCoronaryFlow,
        quizBlind: this.quizBlind,
        rhythm: this.rhythm,
        rhythmInfo: RHYTHMS[this.rhythm],
        bpm: this.bpm,
        cutaway: this.targetCutaway,
        renderMode: this.renderMode,
        pciActive: this.pciActive,
        pciStage: this.pciStage,
        pciProgress: this.pciProgress,
        pciReperfusion: this.pciReperfusion,
        pacemakerActive: this.pacemakerActive,
        auscultationMode: this.auscultationMode,
        efPct: this.computeEjectionFraction()
      };
      if (this.mode === 'studio') {
        if (this._cloudSaveTimer) clearTimeout(this._cloudSaveTimer);
        this._cloudSaveTimer = setTimeout(() => {
          try {
            localStorage.setItem('cardio_heart3d_state', JSON.stringify({
              territory: snap.territory || 'normal',
              pathology: snap.pathology || 'normal',
              miStage: snap.miStage || '',
              rhythm: snap.rhythm || 'nsr',
              bpm: snap.bpm || 72,
              renderMode: snap.renderMode || 'natural',
              cutaway: snap.cutaway || 0,
              efPct: snap.efPct || 60
            }));
          } catch (e) {}
        }, 1200);
      }
      this.stateListeners.forEach((fn) => {
        try { fn(snap); } catch (e) {}
      });
    }

    onState(fn) { this.stateListeners.push(fn); }
    onPart(fn) { this.partListeners.push(fn); }
    onFrame(fn) { this.frameListeners.push(fn); }

    isCulpritVessel(vesselKey) {
      if (this.territory === 'normal' || this.pathology === 'normal') return false;
      if (this.territory === 'anterior_lad') return vesselKey === 'lad' || vesselKey === 'd1';
      if (this.territory === 'inferior_rca') return vesselKey === 'rca';
      if (this.territory === 'lateral_lcx' || this.territory === 'posterior') return vesselKey === 'lcx' || vesselKey === 'om1';
      if (this.territory === 'extensive_lmca') return vesselKey === 'lmca' || vesselKey === 'lad' || vesselKey === 'lcx' || vesselKey === 'd1';
      return false;
    }

    step(dt) {
      const reduced = document.body.classList.contains('v41-motion-low');
      const rInfo = RHYTHMS[this.rhythm] || RHYTHMS.sinus_72;
      const bps = (this.bpm || 72) / 60;
      const speedMul = this.timeScale;

      const jitter = rInfo.irregular ? (1 + Math.sin(this.phase * 2.7) * 0.22 + Math.cos(this.phase * 4.3) * 0.14) : 1;
      if (!reduced && speedMul > 0) {
        this.phase += dt * bps * Math.PI * 2 * jitter * speedMul;
      }

      // Synced normalized phase u in [0, 1) matching V42Ecg:
      // 0.00-0.12 P wave | 0.12-0.20 PR | 0.20-0.30 QRS -> mechanical systole peaks around 0.30!
      const u = (((this.phase / (Math.PI * 2)) % 1) + 1) % 1;
      const isVf = this.rhythm === 'vf_300';
      const isVt = this.rhythm === 'vt_180';

      // Trigger synchronized Web Audio Heart Auscultation (S1, S2, S3 gallop, systolic murmur)
      if (this.auscultationMode !== 'off' && !isVf && speedMul > 0 && window.V45Audio) {
        const pu = this.prevPhaseU;
        const crossed = (th) => (pu < th && u >= th) || (pu > u && (th >= pu || th < u));
        if (crossed(0.24)) {
          window.V45Audio.playS1();
          if (this.auscultationMode === 'murmur') window.V45Audio.playMurmur(0.22 / Math.max(0.4, speedMul));
        }
        if (crossed(0.56)) {
          window.V45Audio.playS2();
        }
        if (this.auscultationMode === 's3' && crossed(0.70)) {
          window.V45Audio.playS3();
        }
      }
      this.prevPhaseU = u;

      // Advance Hologram Shader Time & Reticle Rotation
      if (this.holoMat && this.holoMat.uniforms && this.holoMat.uniforms.uTime) {
        this.holoMat.uniforms.uTime.value += dt;
      }
      if (this.holoReticle && this.holoReticle.visible) {
        this.holoReticle.rotation.y += dt * 0.45;
      }

      // Advance Contrast Dye Injection Flash
      if (this.contrastPulse > 0) {
        this.contrastPulse = Math.max(0, this.contrastPulse - dt * 0.45);
      }

      // Advance 4-Stage Live 3D Primary PCI & Stent Deployment
      if (this.pciActive) {
        this.pciProgress = Math.min(1, this.pciProgress + dt * 0.13);
        const p = this.pciProgress;
        let nextStage = 'wire';
        if (p < 0.28) {
          nextStage = 'wire';
          if (this.pciWireMesh && this.pciWireMesh.geometry) {
            const totalIdx = this.pciWireMesh.geometry.index ? this.pciWireMesh.geometry.index.count : 0;
            this.pciWireMesh.geometry.setDrawRange(0, Math.floor((p / 0.28) * totalIdx));
          }
          if (this.pciBalloonMesh) this.pciBalloonMesh.visible = false;
          if (this.pciStentMesh) this.pciStentMesh.visible = false;
        } else if (p < 0.58) {
          nextStage = 'balloon';
          const bFrac = Math.sin(((p - 0.28) / 0.30) * Math.PI);
          if (this.pciBalloonMesh) {
            this.pciBalloonMesh.visible = true;
            this.pciBalloonMesh.scale.set(0.45 + bFrac * 1.15, 1.0, 0.45 + bFrac * 1.15);
          }
          if (this.pciStentMesh) {
            this.pciStentMesh.visible = true;
            this.pciStentMesh.scale.set(0.55 + ((p - 0.28) / 0.30) * 0.65, 1.0, 0.55 + ((p - 0.28) / 0.30) * 0.65);
          }
          this.pciReperfusion = Math.max(this.pciReperfusion, ((p - 0.28) / 0.30) * 0.35);
        } else if (p < 0.85) {
          nextStage = 'stent';
          if (this.pciBalloonMesh) this.pciBalloonMesh.visible = false;
          if (this.pciStentMesh) {
            this.pciStentMesh.visible = true;
            this.pciStentMesh.scale.set(1.22, 1.0, 1.22);
          }
          this.pciReperfusion = 0.35 + ((p - 0.58) / 0.27) * 0.65;
        } else {
          nextStage = 'restored';
          this.pciReperfusion = 1.0;
          if (this.pciBalloonMesh) this.pciBalloonMesh.visible = false;
          if (this.pciStentMesh) {
            this.pciStentMesh.visible = true;
            this.pciStentMesh.scale.set(1.22, 1.0, 1.22);
          }
          if (p >= 1) this.pciActive = false;
        }
        if (nextStage !== this.pciStage) {
          this.pciStage = nextStage;
          this.emitState();
        }
        const pciFill = document.getElementById('v45PciFill');
        const pciLbl = document.getElementById('v45PciLbl');
        if (pciFill) pciFill.style.width = Math.round(p * 100) + '%';
        if (pciLbl) {
          pciLbl.textContent = nextStage === 'wire' ? 'مرحله ۱/۴: عبور سیم‌راهنما (Guidewire) از پلاک...'
            : (nextStage === 'balloon' ? 'مرحله ۲/۴: باد شدن بالون آنژیوپلاستی و فشرده‌سازی ترومبوز...'
              : (nextStage === 'stent' ? 'مرحله ۳/۴: باز شدن مش فلزی استنت (DES Stent)...'
                : 'مرحله ۴/۴: رپرفیوژن موفق (TIMI 3) و فرونشستن ST روی نوار ۱۲ لید!'));
        }
      }

      // Advance 3D Defibrillator Paddles & Lightning Shock Arc
      if (this.shockFlash > 0 && this.shockGroup) {
        this.shockFlash = Math.max(0, this.shockFlash - dt * 1.45);
        this.shockGroup.visible = this.shockFlash > 0.02;
        if (this.shockLight) this.shockLight.intensity = this.shockFlash * 14.0;
        if (this.shockArcGeo && this.shockArcMat) {
          const arr = this.shockArcGeo.attributes.position.array;
          for (let i = 0; i < 18; i++) {
            const frac = i / 17;
            const jx = (i === 0 || i === 17) ? 0 : (Math.random() - 0.5) * 0.36;
            const jy = (i === 0 || i === 17) ? 0 : (Math.random() - 0.5) * 0.36;
            arr[i * 3] = -1.18 + frac * 2.30 + jx;
            arr[i * 3 + 1] = 0.80 - frac * 1.54 + jy;
            arr[i * 3 + 2] = 0.90 + Math.sin(frac * Math.PI) * 0.22;
          }
          this.shockArcGeo.attributes.position.needsUpdate = true;
          this.shockArcMat.opacity = Math.min(1, this.shockFlash * 1.6);
        }
      }

      // Temporary Pacemaker Capture Ring Pulse
      if (this.pacemakerActive && this.paceRingMesh && this.paceRingMat) {
        const paceWindow = Math.max(0, 1 - Math.abs(u - 0.24) / 0.14);
        this.paceRingMat.opacity = paceWindow * 0.9;
        this.paceRingMesh.scale.setScalar(0.55 + (1 - paceWindow) * 2.4);
      }

      const systole = isVf
        ? (0.08 + Math.sin(this.phase * 14) * 0.04)
        : Math.exp(-Math.pow((u - 0.30) / 0.085, 2));
      const atrialKick = (rInfo.irregular || isVf)
        ? (0.18 * Math.abs(Math.sin(u * 24)))
        : Math.exp(-Math.pow((u - 0.10) / 0.06, 2));

      // Regional Wall Motion Abnormality (recovered smoothly by PCI reperfusion!)
      const isAbnormal = this.territory !== 'normal' && this.pathology !== 'normal';
      const lvAffected = isAbnormal && this.territory !== 'inferior_rca';
      const rvAffected = isAbnormal && this.territory === 'inferior_rca';
      const repRecovery = this.pciReperfusion;

      const rawLv = !lvAffected ? 1.0 : (this.pathology === 'ischemia' ? 0.48 : 0.16);
      const rawRv = !rvAffected ? 1.0 : (this.pathology === 'ischemia' ? 0.50 : 0.18);
      const lvFactor = isVf ? 0.08 : (rawLv + (1.0 - rawLv) * repRecovery * 0.85);
      const rvFactor = isVf ? 0.08 : (rawRv + (1.0 - rawRv) * repRecovery * 0.85);

      const vfQuiverX = isVf ? (Math.sin(performance.now() * 0.055) * 0.028) : 0;
      const vfQuiverY = isVf ? (Math.cos(performance.now() * 0.072) * 0.025) : 0;

      const lvScale = 1 - systole * 0.068 * lvFactor + vfQuiverX;
      const lvStretch = 1 + systole * 0.040 * lvFactor + vfQuiverY;
      this.lvGroup.scale.set(lvScale, lvStretch, lvScale);
      if (this.lvAntMesh) this.lvAntMesh.scale.set(lvScale, lvStretch, lvScale);

      const rvScale = 1 - systole * 0.058 * rvFactor - vfQuiverX;
      this.rvGroup.scale.set(rvScale, 1 + systole * 0.036 * rvFactor - vfQuiverY, rvScale);
      if (this.rvAntMesh) this.rvAntMesh.scale.set(rvScale, 1 + systole * 0.036 * rvFactor - vfQuiverY, rvScale);

      const atrScale = 1 + atrialKick * 0.052;
      this.atriaGroup.scale.set(atrScale, 1 - atrialKick * 0.028, atrScale);

      const dampFactor = 1 - Math.exp(-9.5 * dt);
      this.currentCutaway += (this.targetCutaway - this.currentCutaway) * dampFactor;
      const c = this.currentCutaway;

      this.interiorGroup.visible = c > 0.03 || this.renderMode !== 'anatomical';
      this.anteriorShellGroup.visible = c < 0.52;
      this.anteriorShellGroup.position.set(0, 0, 0);
      const antOpacity = Math.max(0, 1 - c * 1.95);
      this.matLVAnterior.opacity = antOpacity;
      this.matLVAnterior.depthWrite = c < 0.04;
      this.matRVAnterior.opacity = antOpacity;
      this.matRVAnterior.depthWrite = c < 0.04;

      const corAlpha = Math.max(0.22, 1 - c * 0.76);
      this.matLMCA.opacity = this.territory === 'extensive_lmca' ? 1 : corAlpha;
      this.matLAD.opacity = (this.territory === 'anterior_lad' || this.territory === 'extensive_lmca') ? Math.max(0.45, corAlpha) : corAlpha;
      this.matVein.opacity = Math.max(0.12, 1 - c * 0.88);
      this.matRCA.opacity = this.territory === 'inferior_rca' ? 1 : Math.max(0.45, corAlpha);
      this.matLCx.opacity = (this.territory === 'lateral_lcx' || this.territory === 'posterior' || this.territory === 'extensive_lmca') ? 1 : Math.max(0.45, corAlpha);

      // Contrast dye glow along coronary arteries during Cath-Lab X-Ray injection
      if (this.contrastPulse > 0.01) {
        const glow = this.contrastPulse * 1.85;
        [this.matLMCA, this.matLAD, this.matLCx, this.matRCA].forEach((m) => {
          if (m && m.emissive) {
            m.emissive.setHex(0x38bdf8);
            m.emissiveIntensity = 0.4 + glow;
          }
        });
      }

      if (this.interiorGroup.visible) {
        for (let i = 0; i < this.valveLeaflets.length; i++) {
          const lf = this.valveLeaflets[i];
          lf.rotation.x = lf.userData.baseRotX + lf.userData.side * systole * (isVf ? 0.08 : 0.38);
        }
      }

      if (this.ischemiaPatch.visible) {
        const healedFade = 1 - repRecovery * 0.78;
        const targetOp = (c > 0.4 ? 0.18 : (this.pathology === 'mi' ? 0.56 : 0.40) * (1 - c * 0.52)) * healedFade;
        this.ischemiaPatchMat.opacity += (targetOp - this.ischemiaPatchMat.opacity) * dampFactor;
        const bulge = this.pathology === 'mi' ? (1 + systole * 0.085 * healedFade) : (1 - systole * 0.02);
        const baseSx = this.territory === 'extensive_lmca' ? 1.22 : 0.96;
        const baseSy = this.territory === 'extensive_lmca' ? 1.32 : 1.16;
        const baseSz = this.territory === 'extensive_lmca' ? 0.56 : 0.44;
        this.ischemiaPatch.scale.set(baseSx * bulge, baseSy, baseSz * bulge);

        // Plaque shrinks & flattens as angioplasty balloon/stent compresses it!
        const pBase = (this.pathology === 'mi' ? 1.16 : 0.86) * (1 - repRecovery * 0.62);
        const pScale = Math.max(0.28, pBase + Math.sin(this.phase * 1.5) * 0.06);
        this.plaqueRing.scale.setScalar(pScale);
      } else {
        this.ischemiaPatchMat.opacity = 0;
      }

      // 1) Chamber Hemodynamic Blood-Flow Beads (oxygenated crimson & venous blue)
      const flowSpeed = isVf ? 0.04 : ((0.26 + (this.bpm / 220) * 0.25) * (isAbnormal && this.pathology === 'mi' ? (0.72 + repRecovery * 0.28) : 1.0));
      this.flowInstanced.visible = true;
      for (let i = 0; i < this.beadCount; i++) {
        const sd = this.beadSeeds[i];
        const t = (sd.offset + (this.phase * 0.042 * flowSpeed)) % 1;
        this.flowPaths[sd.pathIdx].getPointAt(t, this._vec3);
        this._vec3.x += sd.jitter;
        this._vec3.y += sd.jitter * 0.5;
        const bSize = 0.72 + systole * 0.44;
        this._scale.set(bSize, bSize, bSize);
        this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
        this.flowInstanced.setMatrixAt(i, this._mat4);
      }
      this.flowInstanced.instanceMatrix.needsUpdate = true;

      // 2) Coronary Arterial Erythrocyte Flow (recovers TIMI 0 -> TIMI 3 when stent deploys!)
      if (this.coronaryFlowInstanced) {
        this.coronaryFlowInstanced.visible = this.showCoronaryFlow && (c < 0.65 || this.renderMode !== 'anatomical');
        if (this.coronaryFlowInstanced.visible) {
          for (let i = 0; i < this.corFlowTotal; i++) {
            const sd = this.corFlowSeeds[i];
            const seg = this.coronaryFlowCurves[sd.segIdx];
            const culprit = !this.quizBlind && this.isCulpritVessel(sd.key);
            const recanalized = culprit && repRecovery > 0.62;
            let t = (sd.offset + (this.phase * 0.085)) % 1;
            let sz = 0.85;

            if (culprit && this.pathology === 'mi' && !recanalized) {
              const raw = (sd.offset + (this.phase * 0.055)) % 1;
              if (raw < 0.34) {
                t = raw;
                sz = 0.95;
                this._colorA.setHex(this.contrastPulse > 0.1 ? 0x38bdf8 : 0xfef08a);
              } else {
                t = 0.31 + Math.sin(this.phase * 2 + i) * 0.025;
                sz = 0.72;
                this._colorA.setHex(0x991b1b);
              }
            } else if (culprit && this.pathology === 'ischemia' && !recanalized) {
              t = (sd.offset + (this.phase * 0.032)) % 1;
              sz = t > 0.34 ? 0.62 : 0.92;
              this._colorA.setHex(t > 0.34 ? 0xf59e0b : 0xfde047);
            } else {
              sz = 0.84 + (1 - systole) * 0.30;
              this._colorA.setHex(this.contrastPulse > 0.1 ? 0x7dd3fc : (recanalized ? 0x34d399 : 0xfda4af));
            }

            seg.curve.getPointAt(Math.max(0, Math.min(1, t)), this._vec3);
            this._scale.set(sz, sz, sz);
            this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
            this.coronaryFlowInstanced.setMatrixAt(i, this._mat4);
            this.coronaryFlowInstanced.setColorAt(i, this._colorA);
          }
          this.coronaryFlowInstanced.instanceMatrix.needsUpdate = true;
          if (this.coronaryFlowInstanced.instanceColor) this.coronaryFlowInstanced.instanceColor.needsUpdate = true;
        }
      }

      // 3) Live 3D Cardiac Conduction Impulse
      if (this.conductionGroup) {
        this.conductionGroup.visible = this.showConduction;
        if (this.showConduction) {
          const saFire = Math.exp(-Math.pow((u - 0.04) / 0.045, 2));
          const avFire = Math.exp(-Math.pow((u - 0.165) / 0.045, 2));
          this.saNodeMesh.scale.setScalar(1 + saFire * 0.75);
          this.avNodeMesh.scale.setScalar(1 + avFire * 0.85);
          this.condWireMat.opacity = 0.25 + saFire * 0.65;
          this.purkinjeWireMat.opacity = 0.24 + Math.exp(-Math.pow((u - 0.25) / 0.06, 2)) * 0.72;

          for (let i = 0; i < this.condPulseCount; i++) {
            let show = false;
            if (isVf || isVt) {
              const crv = i % 2 === 0 ? this.condCurves.hisLbb : this.condCurves.hisRbb;
              crv.getPointAt(((u * 3 + i * 0.17) % 1 + 1) % 1, this._vec3);
              this._colorA.setHex(0xf43f5e);
              show = true;
            } else if (i < 6 && u < 0.16) {
              const tAtrial = Math.max(0, Math.min(1, (u / 0.15) - (i % 3) * 0.08));
              const crv = i < 3 ? this.condCurves.atrial1 : this.condCurves.atrial2;
              crv.getPointAt(tAtrial, this._vec3);
              this._colorA.setHex(0x38bdf8);
              show = true;
            } else if (i >= 6 && u >= 0.19 && u <= 0.34) {
              const idxV = i - 6;
              const tVent = Math.max(0, Math.min(1, ((u - 0.19) / 0.13) - (idxV % 5) * 0.045));
              const crv = idxV < 5 ? this.condCurves.hisLbb : this.condCurves.hisRbb;
              crv.getPointAt(tVent, this._vec3);
              this._colorA.setHex(0xfef08a);
              show = true;
            }
            if (show) {
              this._scale.set(1.05, 1.05, 1.05);
            } else {
              this._vec3.set(0, 0, 0);
              this._scale.set(0.001, 0.001, 0.001);
            }
            this._mat4.compose(this._vec3, this._quat.identity(), this._scale);
            this.condPulseInstanced.setMatrixAt(i, this._mat4);
            this.condPulseInstanced.setColorAt(i, this._colorA);
          }
          this.condPulseInstanced.instanceMatrix.needsUpdate = true;
          if (this.condPulseInstanced.instanceColor) this.condPulseInstanced.instanceColor.needsUpdate = true;
        }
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

      // Notify synchronized 12-lead ECG renderer every frame
      for (let i = 0; i < this.frameListeners.length; i++) {
        try { this.frameListeners[i](u); } catch (e) {}
      }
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
      if (!this.isContextReady() || this.running || document.hidden || this.mode !== 'studio') return;
      this.running = true;
      this.lastTime = performance.now();

      const tick = () => {
        if (!this.running || !this.isContextReady() || document.hidden || this.mode !== 'studio') {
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
        else if (window.V45ThreeCore && typeof window.V45ThreeCore.scheduleNextFrame === 'function') {
          this.frameId = window.V45ThreeCore.scheduleNextFrame(this.renderer, false, tick);
        } else {
          this.frameId = window.requestAnimationFrame(tick);
        }
      };

      tick();
    }

    stop() {
      this.running = false;
      if (this.frameId) {
        if (typeof this.frameId === 'object' && window.V45ThreeCore && typeof window.V45ThreeCore.cancelScheduledFrame === 'function') {
          window.V45ThreeCore.cancelScheduledFrame(this.frameId);
        } else {
          window.cancelAnimationFrame(this.frameId);
          window.clearTimeout(this.frameId);
        }
        this.frameId = 0;
      }
    }
  }

  // --------------------------------------------------------------------------
  // UI Controller: Lightweight Home Card <-> Next-Gen 3D Studio + 12-Lead ECG + Quiz
  // --------------------------------------------------------------------------
  let engine = null;
  let studioOpen = false;
  let hostResizeObserver = null;
  let ecgRenderer = null;
  let ecgPanelOpen = false;
  let activePanelTab = 'ecg'; // 'ecg' | 'quiz'
  let compareNormalEcg = true;
  let ecgFallbackTimer = 0;
  let lastPhaseHudMs = 0;

  // Clinical ECG-to-Artery Quiz State
  const quizState = {
    caseIdx: 0,
    score: 0,
    attempts: 0,
    streak: 0,
    selectedTerr: '',
    selectedPath: '',
    answered: false
  };

  function ensureEngine() {
    if (!engine) {
      engine = new CardiacHeartEngine();
      engine.syncFromActiveCcuBed();
    }
    return engine;
  }

  function observeStudioHost(el) {
    if (!el || typeof ResizeObserver === 'undefined') return;
    if (!hostResizeObserver) {
      hostResizeObserver = new ResizeObserver((entries) => {
        if (!engine || !studioOpen) return;
        for (const entry of entries) {
          const target = entry.target;
          if (target.id !== 'v42StudioCanvasHost') continue;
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
    try { hostResizeObserver.observe(el); } catch (e) {}
  }

  function getClinicalSummary(snap) {
    const Ecg = window.V42Ecg;
    const tClin = (Ecg && Ecg.TERRITORY_CLINICAL[snap.territory]) || null;
    const pClin = (Ecg && Ecg.PATHOLOGY_MODES[snap.pathology]) || null;
    const mClin = (Ecg && Ecg.MI_STAGES[snap.miStage]) || null;
    const isAbnormal = snap.territory !== 'normal' && snap.pathology !== 'normal';

    const pathLabel = !isAbnormal ? 'پرفیوژن طبیعی'
      : (snap.pathology === 'ischemia' ? 'ایسکمی (ST↓ / T↓)'
        : ('MI ' + (mClin ? mClin.label : 'حاد')));
    const timiLabel = pClin ? pClin.timi : snap.territoryInfo.timi;
    const wallLabel = pClin ? pClin.wallMotion : 'انقباض نرمال';
    const nursingTxt = !tClin ? snap.territoryInfo.nursing
      : (!isAbnormal ? tClin.nursingNormal
        : (snap.pathology === 'ischemia' ? tClin.nursingIschemia : tClin.nursingMi));

    return { tClin, pClin, mClin, isAbnormal, pathLabel, timiLabel, wallLabel, nursingTxt };
  }

  function isCardioSpecialtyActive() {
    return !window.V46Specialties || window.V46Specialties.getActiveId() === 'cardio';
  }

  // Lightweight Home Card (ZERO WebGL on Home -> instant load & smooth scroll; Cardiology ONLY)
  function mountLightweightHomeCard() {
    const existing = document.getElementById('v42HeartWidgetCard');
    if (!isCardioSpecialtyActive()) {
      if (existing && existing.parentNode) existing.parentNode.removeChild(existing);
      return;
    }
    const home = document.getElementById('v41BentoHome');
    if (!home) return;

    let card = existing;
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42HeartWidgetCard';
      card.setAttribute('aria-label', 'کارت خلاصه شبیه‌ساز آموزشی قلب و ECG');
      card.innerHTML = ''
        + '<div class="v42-hw-grid">'
        + '  <div class="v42-hw-stage v42-hw-stage--lite" id="v42HomePreviewBox" role="button" tabindex="0" aria-label="ورود به شبیه‌ساز آموزشی قلب و ECG">'
        + '    <div class="v42-lite-preview" id="v42WidgetPreviewHost"></div>'
        + '    <div class="v42-hw-stage-badge">'
        + '      <span class="v41-num" id="v42WidgetBpm">72 BPM (مدل)</span>'
        + '      <span style="opacity:.45;">|</span>'
        + '      <span id="v42WidgetTerrBadge">سناریو: حالت پایه</span>'
        + '    </div>'
        + '    <button type="button" class="v42-hw-expand-fab" id="v42OpenFullscreenBtn">'
        + '      <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>'
        + '      <span>استودیو ۳D + ECG آموزشی</span>'
        + '    </button>'
        + '  </div>'
        + '  <div class="v42-hw-info">'
        + '    <div>'
        + '      <div class="v42-hw-kicker">'
        + '        <span>شبیه‌ساز آموزشی قلب و ECG دوازده‌لید</span>'
        + '        <span class="v42-timi-pill" id="v42WidgetTimiPill">مدل: TIMI 3</span>'
        + '      </div>'
        + '      <h2 class="v42-hw-title">مدل سه‌بعدی قلب و ECG شبیه‌سازی‌شده</h2>'
        + '      <p class="v42-hw-desc">قلمرو و وضعیتِ سناریو را انتخاب کنید تا تغییرات نمایشی موج و مدل سه‌بعدی را ببینید؛ این خروجی‌ها دادهٔ بیمار نیستند.</p>'
        + '      <div class="v42-simulation-notice" role="note">این ECG و شاخص‌های EF/TIMI خروجی‌های مصنوعی و اعتبارسنجی‌نشده‌اند؛ نوار ECG واقعی، اندازه‌گیری یا تشخیص بالینی نیستند و برای تصمیم درمانی استفاده نشوند.</div>'
        + '    </div>'
        + '    <div class="v42-hw-pills" id="v42WidgetPathPills">'
        + '      <button type="button" class="v42-terr-btn active" data-home-path="normal">طبیعی</button>'
        + '      <button type="button" class="v42-terr-btn v42-path-isch" data-home-path="ischemia">ایسکمی (ST↓/T↓)</button>'
        + '      <button type="button" class="v42-terr-btn v42-path-mi" data-home-path="mi">انفارکتوس MI (STEMI)</button>'
        + '    </div>'
        + '    <div class="v42-hw-pills" id="v42WidgetTerrPills">'
        + '      <button type="button" class="v42-terr-btn active" data-terr="normal">سالم</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="anterior_lad">LAD قدامی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="inferior_rca">RCA تحتانی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="lateral_lcx">LCx جانبی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="posterior">خلفی</button>'
        + '      <button type="button" class="v42-terr-btn" data-terr="extensive_lmca">LMCA گسترده</button>'
        + '    </div>'
        + '    <div class="v42-hw-meta-strip">'
        + '      <span id="v42WidgetLeads">موج مدل: بدون تغییر ST</span>'
        + '      <span id="v42WidgetArtery" style="color:var(--v41-accent);font-weight:700;">قلمرو انتخاب‌شده: طبیعی</span>'
        + '    </div>'
        + '    <div class="v42-hw-actions">'
        + '      <button type="button" class="v41-cta-primary" id="v42WidgetFullCta" style="min-height:42px;padding:0 16px;">باز کردن مدل سه‌بعدی و ECG آموزشی</button>'
        + '      <button type="button" class="v41-cta-secondary" id="v42WidgetQuizCta" style="min-height:42px;padding:0 14px;">آزمون آموزشی ECG</button>'
        + '    </div>'
        + '  </div>'
        + '</div>';

      const hero = home.querySelector('.v41-hero-card');
      if (hero && hero.parentNode) hero.parentNode.insertBefore(card, hero.nextSibling);
      else home.insertBefore(card, home.firstChild);

      const previewBox = document.getElementById('v42HomePreviewBox');
      if (previewBox) {
        previewBox.onclick = () => openStudioView('ecg');
        previewBox.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault();
            openStudioView('ecg');
          }
        };
      }
      document.getElementById('v42OpenFullscreenBtn').onclick = (e) => {
        e.stopPropagation();
        openStudioView('ecg');
      };
      document.getElementById('v42WidgetFullCta').onclick = () => openStudioView('ecg');
      document.getElementById('v42WidgetQuizCta').onclick = () => openStudioView('quiz');

      card.querySelectorAll('[data-home-path]').forEach((b) => {
        b.onclick = () => ensureEngine().setPathology(b.getAttribute('data-home-path'));
      });
      card.querySelectorAll('[data-terr]').forEach((b) => {
        b.onclick = () => ensureEngine().setTerritory(b.getAttribute('data-terr'));
      });
    }

    syncHomeCard(ensureEngine());
  }

  function syncHomeCard(eng) {
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    const isAbnormal = eng.territory !== 'normal' && eng.pathology !== 'normal';
    const sum = getClinicalSummary({
      territory: eng.territory,
      territoryInfo: tInfo,
      pathology: eng.pathology,
      miStage: eng.miStage
    });

    const previewHost = document.getElementById('v42WidgetPreviewHost');
    if (previewHost) {
      previewHost.innerHTML = buildInteractiveHeartSvg(eng.territory, eng.bpm, 'home');
    }

    const bpmEl = document.getElementById('v42WidgetBpm');
    const tbEl = document.getElementById('v42WidgetTerrBadge');
    const timiEl = document.getElementById('v42WidgetTimiPill');
    const lEl = document.getElementById('v42WidgetLeads');
    const aEl = document.getElementById('v42WidgetArtery');

    if (bpmEl) bpmEl.textContent = eng.bpm + ' BPM (مدل)';
    if (tbEl) tbEl.textContent = 'سناریو: ' + (isAbnormal ? (sum.pathLabel + ' · ' + tInfo.short) : 'حالت طبیعی');
    if (timiEl) {
      timiEl.textContent = 'مدل: ' + sum.timiLabel;
      timiEl.classList.toggle('is-alert', isAbnormal);
    }
    if (lEl) lEl.textContent = 'تغییر موج مدل: ' + tInfo.leads;
    if (aEl) {
      aEl.textContent = 'قلمرو انتخابی: ' + tInfo.short;
      aEl.style.color = !isAbnormal ? 'var(--v41-accent)' : (eng.pathology === 'ischemia' ? '#f59e0b' : '#f87171');
    }

    document.querySelectorAll('#v42WidgetPathPills [data-home-path]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-home-path') === eng.pathology);
    });
    document.querySelectorAll('#v42WidgetTerrPills [data-terr]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-terr') === eng.territory);
    });
  }

  function renderEcgFrame(phaseNorm) {
    if (!studioOpen || !ecgRenderer) return;
    const eng = ensureEngine();
    ecgRenderer.setState({
      territory: eng.territory,
      pathology: eng.pathology,
      miStage: eng.miStage,
      rhythm: eng.rhythm,
      bpm: eng.bpm,
      phase: phaseNorm,
      compareNormal: compareNormalEcg,
      quizBlind: eng.quizBlind,
      pciReperfusion: eng.pciReperfusion || 0,
      pacemakerActive: Boolean(eng.pacemakerActive)
    });
    ecgRenderer.draw();

    const now = performance.now();
    if (now - lastPhaseHudMs > 90 && window.V42Ecg) {
      lastPhaseHudMs = now;
      const info = window.V42Ecg.getPhaseElectricalInfo(phaseNorm, eng.rhythm);
      const badge = document.getElementById('v43PhaseBadge');
      const liveText = document.getElementById('v43PhaseDetail');
      if (badge) {
        badge.textContent = info.code;
        badge.style.borderColor = info.color;
        badge.style.color = info.color;
      }
      if (liveText) {
        liveText.textContent = info.label;
      }
    }
  }

  function startFallbackEcgLoop() {
    if (ecgFallbackTimer) return;
    let last = performance.now();
    ecgFallbackTimer = window.setInterval(() => {
      if (!studioOpen || document.hidden || !engine) return;
      if (engine.running) return; // Three.js step() already drives renderEcgFrame!
      const now = performance.now();
      const dt = Math.min(0.08, (now - last) / 1000);
      last = now;
      if (engine.timeScale > 0) {
        engine.phase += dt * ((engine.bpm || 72) / 60) * Math.PI * 2 * engine.timeScale;
      }
      const u = (((engine.phase / (Math.PI * 2)) % 1) + 1) % 1;
      renderEcgFrame(u);
    }, 50);
  }

  function stopFallbackEcgLoop() {
    if (ecgFallbackTimer) {
      window.clearInterval(ecgFallbackTimer);
      ecgFallbackTimer = 0;
    }
  }

  function toggleEcgPanel(forceOpen) {
    const modal = document.getElementById('v42HeartStudioModal');
    if (!modal) return;
    ecgPanelOpen = typeof forceOpen === 'boolean' ? forceOpen : !ecgPanelOpen;
    modal.classList.toggle('v43-ecg-open', ecgPanelOpen);
    const toggleBtn = document.getElementById('v43ToggleEcgPanelBtn');
    if (toggleBtn) toggleBtn.classList.toggle('active', ecgPanelOpen);
    window.setTimeout(() => {
      if (ecgRenderer) {
        ecgRenderer.resize();
        const eng = ensureEngine();
        renderEcgFrame((((eng.phase / (Math.PI * 2)) % 1) + 1) % 1);
      }
      const host = document.getElementById('v42StudioCanvasHost');
      if (engine && host && !engine.fallback) engine.resizeToHost(host, false);
    }, 220);
  }

  function switchStudioPanelTab(tabName) {
    activePanelTab = tabName === 'quiz' ? 'quiz' : 'ecg';
    const ecgPane = document.getElementById('v43PaneEcg');
    const quizPane = document.getElementById('v43PaneQuiz');
    document.querySelectorAll('[data-v43-ptab]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-v43-ptab') === activePanelTab);
    });
    if (ecgPane) ecgPane.style.display = activePanelTab === 'ecg' ? '' : 'none';
    if (quizPane) quizPane.style.display = activePanelTab === 'quiz' ? '' : 'none';

    const eng = ensureEngine();
    if (activePanelTab === 'quiz') {
      loadQuizCase(quizState.caseIdx);
    } else {
      eng.setQuizBlind(false);
    }
    if (ecgRenderer) {
      ecgRenderer.resize();
      renderEcgFrame((((eng.phase / (Math.PI * 2)) % 1) + 1) % 1);
    }
  }

  function loadQuizCase(idx) {
    const cases = (window.V42Ecg && window.V42Ecg.QUIZ_CASES) || [];
    if (!cases.length) return;
    quizState.caseIdx = ((idx % cases.length) + cases.length) % cases.length;
    quizState.selectedTerr = '';
    quizState.selectedPath = '';
    quizState.answered = false;
    const c = cases[quizState.caseIdx];

    const eng = ensureEngine();
    eng.territory = c.territory;
    eng.pathology = c.pathology;
    eng.miStage = c.miStage || 'acute';
    eng.bpm = c.bpm || 84;
    eng.setQuizBlind(true);
    eng.setCameraPreset('anterior');

    renderQuizUi();
  }

  function renderQuizUi() {
    const cases = (window.V42Ecg && window.V42Ecg.QUIZ_CASES) || [];
    const c = cases[quizState.caseIdx];
    const body = document.getElementById('v43QuizBody');
    if (!body || !c) return;

    const terrOpts = [
      { id: 'anterior_lad', label: 'LAD قدامی (V1–V4)' },
      { id: 'inferior_rca', label: 'RCA تحتانی (II, III, aVF)' },
      { id: 'lateral_lcx', label: 'LCx جانبی (I, aVL, V5–V6)' },
      { id: 'posterior', label: 'خلفی (آینه‌ای V1–V3)' },
      { id: 'extensive_lmca', label: 'تنه اصلی LMCA / گسترده' }
    ];
    const pathOpts = [
      { id: 'ischemia', label: 'ایسکمی (ST↓ / T↓)' },
      { id: 'mi', label: 'انفارکتوس حاد / MI (STEMI / Q)' }
    ];

    const isCorrect = quizState.answered && quizState.selectedTerr === c.territory && quizState.selectedPath === c.pathology;
    const terrRight = quizState.answered && quizState.selectedTerr === c.territory;
    const pathRight = quizState.answered && quizState.selectedPath === c.pathology;

    body.innerHTML = ''
      + '<div class="v43-quiz-head">'
      + '  <span class="v43-quiz-badge">مورد ' + (quizState.caseIdx + 1) + ' از ' + cases.length + '</span>'
      + '  <span class="v43-quiz-score v41-num">امتیاز: ' + quizState.score + '/' + quizState.attempts + ' · رکورد: ' + quizState.streak + '</span>'
      + '</div>'
      + '<div class="v43-quiz-vignette">' + esc(c.vignette) + '</div>'
      + '<div class="v43-quiz-q">۱. در این مورد آموزشی، قلمرو موردنظر مدل کدام است؟</div>'
      + '<div class="v43-quiz-opts">'
      + terrOpts.map((o) => {
        let cls = 'v43-q-btn';
        if (quizState.selectedTerr === o.id) cls += ' selected';
        if (quizState.answered) {
          if (o.id === c.territory) cls += ' is-correct';
          else if (quizState.selectedTerr === o.id) cls += ' is-wrong';
        }
        return '<button type="button" class="' + cls + '" data-q-terr="' + o.id + '"' + (quizState.answered ? ' disabled' : '') + '>' + esc(o.label) + '</button>';
      }).join('')
      + '</div>'
      + '<div class="v43-quiz-q">۲. کدام تغییر موج در سناریوی مدل انتخاب شده است؟</div>'
      + '<div class="v43-quiz-opts v43-quiz-opts--2">'
      + pathOpts.map((o) => {
        let cls = 'v43-q-btn';
        if (quizState.selectedPath === o.id) cls += ' selected';
        if (quizState.answered) {
          if (o.id === c.pathology) cls += ' is-correct';
          else if (quizState.selectedPath === o.id) cls += ' is-wrong';
        }
        return '<button type="button" class="' + cls + '" data-q-path="' + o.id + '"' + (quizState.answered ? ' disabled' : '') + '>' + esc(o.label) + '</button>';
      }).join('')
      + '</div>'
      + (!quizState.answered
        ? '<button type="button" class="v41-cta-primary v43-q-submit" id="v43QuizCheckBtn" ' + (quizState.selectedTerr && quizState.selectedPath ? '' : 'disabled') + '>بررسی پاسخ تمرینی و نمایش روی مدل</button>'
        : '<div class="v43-quiz-feedback ' + (isCorrect ? 'is-ok' : 'is-err') + '">'
          + '  <strong>' + (isCorrect ? 'پاسخ با کلید همین سناریوی آموزشی مطابقت دارد' : (terrRight || pathRight ? 'بخشی از پاسخ با کلید سناریو مطابقت داشت:' : 'پاسخ با کلید سناریو مطابقت نداشت:')) + '</strong>'
          + '  <p>' + esc(c.explain) + '</p>'
          + '</div>'
          + '<button type="button" class="v41-cta-primary v43-q-submit" id="v43QuizNextBtn">سناریوی آموزشی بعدی ←</button>');

    body.querySelectorAll('[data-q-terr]').forEach((b) => {
      b.onclick = () => {
        quizState.selectedTerr = b.getAttribute('data-q-terr');
        renderQuizUi();
      };
    });
    body.querySelectorAll('[data-q-path]').forEach((b) => {
      b.onclick = () => {
        quizState.selectedPath = b.getAttribute('data-q-path');
        renderQuizUi();
      };
    });
    const checkBtn = document.getElementById('v43QuizCheckBtn');
    if (checkBtn) {
      checkBtn.onclick = () => {
        quizState.answered = true;
        quizState.attempts++;
        if (quizState.selectedTerr === c.territory && quizState.selectedPath === c.pathology) {
          quizState.score++;
          quizState.streak++;
        } else {
          quizState.streak = 0;
        }
        // Reveal 3D heart occlusion & swing camera to culprit wall!
        const eng = ensureEngine();
        eng.setQuizBlind(false);
        if (c.territory === 'inferior_rca') eng.setCameraPreset('inferior');
        else if (c.territory === 'posterior') eng.setCameraPreset('posterior');
        else eng.setCameraPreset('coronary');
        renderQuizUi();
      };
    }
    const nextBtn = document.getElementById('v43QuizNextBtn');
    if (nextBtn) {
      nextBtn.onclick = () => loadQuizCase(quizState.caseIdx + 1);
    }
  }

  // Dedicated educational heart model and synthetic ECG view.
  function ensureStudioView() {
    if (document.getElementById('v42HeartStudioModal')) return;
    const modal = document.createElement('section');
    modal.id = 'v42HeartStudioModal';
    modal.setAttribute('role', 'region');
    modal.setAttribute('aria-label', 'شبیه‌ساز آموزشی قلب و ECG');
    modal.innerHTML = ''
      + '<div class="v43-studio-workspace">'
      + '  <div class="v43-stage-pane">'
      + '    <div id="v42StudioCanvasHost"></div>'
      + '    <div class="v42-studio-top">'
      + '      <button type="button" class="v42-studio-back" id="v42StudioCloseBtn">'
      + '        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>'
      + '        <span>بازگشت</span>'
      + '      </button>'
      + '      <div class="v42-studio-title-pill">'
      + '        <strong style="font-size:13px;">قلب ۳D</strong>'
      + '        <span style="opacity:.4;">|</span>'
      + '        <span class="v41-num" id="v42StudioBpm" style="color:#34d399;font-weight:800;">72 BPM (مدل)</span>'
      + '        <span class="v41-num" id="v45StudioEf" style="color:#38bdf8;font-weight:800;font-size:12px;">EF مدل 62%</span>'
      + '        <span class="v43-phase-chip v41-num" id="v43PhaseBadge">QRS</span>'
      + '        <span class="v42-studio-timi-chip" id="v42StudioTimiChip">مدل: TIMI 3</span>'
      + '      </div>'
      + '      <button type="button" class="v43-ecg-fab-btn active" id="v43ToggleEcgPanelBtn">'
      + '        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><polyline points="2 12 6 12 9 4 13 20 16 12 22 12"/></svg>'
      + '        <span>ECG آموزشی / آزمون</span>'
      + '      </button>'
      + '    </div>'
      + '    <div class="v42-simulation-notice v42-simulation-notice--stage" role="note">ECG مصنوعی و شاخص‌های مدل آموزشی‌اند؛ نوار ثبت‌شده، اندازه‌گیری EF/TIMI یا تشخیص بیمار نیستند.</div>'
      + '    <div id="v42StudioPartCard"></div>'
      + '    <div id="v42StudioGuideDrawer">'
      + '      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">'
      + '        <strong style="font-size:14px;">جست‌وجوی وب منابع AHA/ESC (نیازمند راستی‌آزمایی)</strong>'
      + '        <button type="button" class="v42-dock-pill" id="v42CloseGuideBtn">بستن</button>'
      + '      </div>'
      + '      <div id="v42StudioGuideBody"></div>'
      + '    </div>'
      + '    <div id="v42StudioDockWrap">'
      + '      <button type="button" class="v42-dock-toggle" id="v42DockToggleBtn">▾ مخفی‌سازی کنترل‌ها</button>'
      + '      <div class="v42-studio-dock">'
      + '        <div class="v45-pci-bar" id="v45PciBar">'
      + '          <span id="v45PciLbl" style="font-weight:700;">در حال آنژیوپلاستی...</span>'
      + '          <div class="v45-pci-track"><div class="v45-pci-fill" id="v45PciFill"></div></div>'
      + '        </div>'
      + '        <div class="v42-dock-group" id="v42StudioTerrGroup">'
      + '          <span class="v42-dock-lbl">ناحیه:</span>'
      + '          <button type="button" class="v42-dock-pill active" data-st-terr="normal">طبیعی</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-terr="anterior_lad">LAD قدامی</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-terr="inferior_rca">RCA تحتانی</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-terr="lateral_lcx">LCx جانبی</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-terr="posterior">خلفی</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-terr="extensive_lmca">LMCA گسترده</button>'
      + '        </div>'
      + '        <div class="v42-dock-group">'
      + '          <span class="v42-dock-lbl">کات‌لب و شیدر:</span>'
      + '          <button type="button" class="v42-dock-pill active" data-v45-mode="anatomical">آناتومیک PBR</button>'
      + '          <button type="button" class="v42-dock-pill" data-v45-mode="xray">اشعه ایکس (X-Ray)</button>'
      + '          <button type="button" class="v42-dock-pill" data-v45-mode="hologram">هولوگرام</button>'
      + '          <button type="button" class="v42-dock-pill is-google" id="v45ContrastBtn">تزریق ماده حاجب</button>'
      + '          <button type="button" class="v42-dock-pill active" id="v45PciStartBtn">آنژیوپلاستی و استنت (PCI)</button>'
      + '        </div>'
      + '        <div class="v42-dock-group">'
      + '          <button type="button" class="v42-dock-pill" id="v42CutToggleBtn">برش آناتومیک: بسته</button>'
      + '          <input type="range" class="v42-dock-slider" id="v42CutSlider" min="0" max="100" value="0" aria-label="اسلایدر برش آناتومیک قلب">'
      + '          <b class="v41-num v42-dock-lbl" id="v42CutVal">0%</b>'
      + '          <button type="button" class="v42-dock-pill active" id="v43CondToggleBtn">برق قلب (SA→Purkinje)</button>'
      + '          <button type="button" class="v42-dock-pill active" id="v43FlowToggleBtn">جریان کرونری</button>'
      + '          <button type="button" class="v42-dock-pill" id="v45PaceToggleBtn">پیس‌میکر موقت</button>'
      + '          <button type="button" class="v42-dock-pill" id="v45SoundCycleBtn">صدای قلب: خاموش</button>'
      + '        </div>'
      + '        <div class="v42-dock-group">'
      + '          <span class="v42-dock-lbl">سرعت:</span>'
      + '          <button type="button" class="v42-dock-pill active" data-st-speed="1">1×</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-speed="0.5">0.5×</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-speed="0.25">0.25×</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-speed="0" id="v43PauseBtn">توقف</button>'
      + '          <span class="v42-dock-lbl" style="margin-inline-start:6px;">ریتم:</span>'
      + '          <button type="button" class="v42-dock-pill active" data-st-rhy="sinus_72">۷۲</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-rhy="tachy_130">۱۳۰</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-rhy="afib_115">AFib</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-rhy="brady_48">۴۸</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-rhy="vt_180">VT</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" data-st-rhy="vf_300">VF</button>'
      + '          <button type="button" class="v42-dock-pill is-danger" id="v45DefibShockBtn">شوک ۲۰۰ ژول</button>'
      + '        </div>'
      + '        <div class="v42-dock-group">'
      + '          <button type="button" class="v42-dock-pill" data-st-cam="anterior">قدامی</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-cam="coronary">کرونری</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-cam="valves">دریچه‌ها</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-cam="inferior">تحتانی</button>'
      + '          <button type="button" class="v42-dock-pill" data-st-cam="posterior">خلفی</button>'
      + '          <button type="button" class="v42-dock-pill" id="v42ResetCamBtn">بازنشانی</button>'
      + '          <button type="button" class="v42-dock-pill is-google" id="v42StudioGoogleBtn">جست‌وجوی منابع وب</button>'
      + '        </div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <aside class="v43-ecg-panel" id="v43EcgPanel" aria-label="ECG شبیه‌سازی‌شده و آزمون آموزشی">'
      + '    <div class="v43-panel-head">'
      + '      <div class="v43-panel-tabs">'
      + '        <button type="button" class="v43-ptab active" data-v43-ptab="ecg">ECG شبیه‌سازی‌شده</button>'
      + '        <button type="button" class="v43-ptab" data-v43-ptab="quiz">آزمون آموزشی ECG</button>'
      + '      </div>'
      + '      <button type="button" class="v42-dock-pill" id="v43CloseEcgPanelBtn">بستن پنل</button>'
      + '    </div>'
      + '    <div class="v42-simulation-notice v42-simulation-notice--panel" role="note">موج‌ها مصنوعی و اعتبارسنجی‌نشده‌اند؛ این پنل ECG واقعی یا ابزار تشخیصی نیست.</div>'
      + '    <div class="v43-ecg-canvas-wrap">'
      + '      <canvas id="v43EcgCanvas" aria-label="موج ECG شبیه‌سازی‌شده در دوازده لید"></canvas>'
      + '    </div>'
      + '    <div class="v43-phase-strip">'
      + '      <span id="v43PhaseDetail">کمپلکس QRS — باندل هیس تا پورکینژ</span>'
      + '      <label class="v43-compare-chk">'
      + '        <input type="checkbox" id="v43CompareNormalChk" checked>'
      + '        <span>مقایسه با الگوی پایهٔ مدل</span>'
      + '      </label>'
      + '    </div>'
      + '    <div id="v43PaneEcg" class="v43-pane-body">'
      + '      <div class="v43-seg-block">'
      + '        <div class="v43-seg-lbl">وضعیت انتخاب‌شدهٔ سناریوی آموزشی:</div>'
      + '        <div class="v43-path-switch" id="v43PathSwitch">'
      + '          <button type="button" class="v43-pbtn active" data-st-path="normal">طبیعی</button>'
      + '          <button type="button" class="v43-pbtn is-isch" data-st-path="ischemia">ایسکمی (ST↓ / T↓)</button>'
      + '          <button type="button" class="v43-pbtn is-mi" data-st-path="mi">انفارکتوس MI (STEMI/Q)</button>'
      + '        </div>'
      + '      </div>'
      + '      <div class="v43-seg-block" id="v43MiStageBlock" style="display:none;">'
      + '        <div class="v43-seg-lbl">مراحل زمانی تکامل MI روی نوار ۱۲ لید:</div>'
      + '        <div class="v43-stage-grid" id="v43MiStageGrid">'
      + '          <button type="button" class="v43-stage-btn" data-st-stage="hyperacute"><b>فوق‌حاد</b><span>۰–۳۰ دقیقه (T بلند)</span></button>'
      + '          <button type="button" class="v43-stage-btn active" data-st-stage="acute"><b>حاد STEMI</b><span>ST↑ + معکوس</span></button>'
      + '          <button type="button" class="v43-stage-btn" data-st-stage="subacute"><b>تحت‌حاد</b><span>موج Q + T↓ عمیق</span></button>'
      + '          <button type="button" class="v43-stage-btn" data-st-stage="chronic"><b>قدیمی (اسکار)</b><span>Q ماندگار + ST پایه</span></button>'
      + '        </div>'
      + '      </div>'
      + '      <div class="v43-clinical-box" id="v43ClinicalImpactBox"></div>'
      + '    </div>'
      + '    <div id="v43PaneQuiz" class="v43-pane-body" style="display:none;">'
      + '      <div id="v43QuizBody"></div>'
      + '    </div>'
      + '  </aside>'
      + '</div>';

    document.body.appendChild(modal);
    observeStudioHost(document.getElementById('v42StudioCanvasHost'));

    const ecgCanvas = document.getElementById('v43EcgCanvas');
    if (ecgCanvas && window.V42Ecg) {
      ecgRenderer = new window.V42Ecg.TwelveLeadEcgRenderer(ecgCanvas);
    }

    document.getElementById('v42StudioCloseBtn').onclick = () => closeStudioView(false);
    document.getElementById('v43ToggleEcgPanelBtn').onclick = () => toggleEcgPanel();
    document.getElementById('v43CloseEcgPanelBtn').onclick = () => toggleEcgPanel(false);
    document.getElementById('v42CloseGuideBtn').onclick = () => {
      const dr = document.getElementById('v42StudioGuideDrawer');
      if (dr) dr.classList.remove('open');
    };

    modal.querySelectorAll('[data-v43-ptab]').forEach((b) => {
      b.onclick = () => switchStudioPanelTab(b.getAttribute('data-v43-ptab'));
    });

    const compareChk = document.getElementById('v43CompareNormalChk');
    if (compareChk) {
      compareChk.onchange = () => {
        compareNormalEcg = Boolean(compareChk.checked);
        const eng = ensureEngine();
        renderEcgFrame((((eng.phase / (Math.PI * 2)) % 1) + 1) % 1);
      };
    }

    const dockWrap = document.getElementById('v42StudioDockWrap');
    const toggleBtn = document.getElementById('v42DockToggleBtn');
    toggleBtn.onclick = () => {
      const collapsed = dockWrap.classList.toggle('collapsed');
      toggleBtn.textContent = collapsed ? '▴ نمایش کنترل‌ها' : '▾ مخفی‌سازی کنترل‌ها';
    };

    const cutSlider = document.getElementById('v42CutSlider');
    cutSlider.oninput = () => ensureEngine().setCutaway((Number(cutSlider.value) || 0) / 100);
    document.getElementById('v42CutToggleBtn').onclick = () => ensureEngine().toggleCutaway();

    document.getElementById('v43CondToggleBtn').onclick = () => {
      const eng = ensureEngine();
      eng.setShowConduction(!eng.showConduction);
    };
    document.getElementById('v43FlowToggleBtn').onclick = () => {
      const eng = ensureEngine();
      eng.setShowCoronaryFlow(!eng.showCoronaryFlow);
    };

    modal.querySelectorAll('[data-st-path]').forEach((b) => {
      b.onclick = () => {
        const eng = ensureEngine();
        eng.setQuizBlind(false);
        eng.setPathology(b.getAttribute('data-st-path'));
      };
    });

    modal.querySelectorAll('[data-st-stage]').forEach((b) => {
      b.onclick = () => {
        const eng = ensureEngine();
        eng.setQuizBlind(false);
        eng.setMiStage(b.getAttribute('data-st-stage'));
      };
    });

    modal.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.onclick = () => {
        const tid = b.getAttribute('data-st-terr');
        const eng = ensureEngine();
        eng.setQuizBlind(false);
        eng.setTerritory(tid);
        if (tid === 'anterior_lad' || tid === 'extensive_lmca' || tid === 'lateral_lcx') eng.setCameraPreset('coronary');
        else if (tid === 'inferior_rca') eng.setCameraPreset('inferior');
        else if (tid === 'posterior') eng.setCameraPreset('posterior');
        else eng.setCameraPreset('anterior');
      };
    });

    modal.querySelectorAll('[data-st-speed]').forEach((b) => {
      b.onclick = () => ensureEngine().setTimeScale(Number(b.getAttribute('data-st-speed')));
    });

    modal.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.onclick = () => ensureEngine().setRhythm(b.getAttribute('data-st-rhy'));
    });

    modal.querySelectorAll('[data-st-cam]').forEach((b) => {
      b.onclick = () => {
        const cam = b.getAttribute('data-st-cam');
        const eng = ensureEngine();
        eng.setCameraPreset(cam);
        if (cam === 'valves' && eng.targetCutaway < 0.5) eng.setCutaway(0.78);
      };
    });

    document.getElementById('v42ResetCamBtn').onclick = () => ensureEngine().resetCamera();
    document.getElementById('v42StudioGoogleBtn').onclick = runStudioIschemiaGuideline;

    // V45 Cath-Lab Shaders, Contrast, Primary PCI, Pacemaker, Auscultation & Defib Shock Handlers
    modal.querySelectorAll('[data-v45-mode]').forEach((b) => {
      b.onclick = () => ensureEngine().setRenderMode(b.getAttribute('data-v45-mode'));
    });
    const contrastBtn = document.getElementById('v45ContrastBtn');
    if (contrastBtn) contrastBtn.onclick = () => ensureEngine().injectContrastDye();
    const pciBtn = document.getElementById('v45PciStartBtn');
    if (pciBtn) pciBtn.onclick = () => ensureEngine().startPciProcedure();
    const paceBtn = document.getElementById('v45PaceToggleBtn');
    if (paceBtn) paceBtn.onclick = () => ensureEngine().togglePacemaker();
    const shockBtn = document.getElementById('v45DefibShockBtn');
    if (shockBtn) shockBtn.onclick = () => ensureEngine().deliverDefibShock();
    const soundBtn = document.getElementById('v45SoundCycleBtn');
    if (soundBtn) {
      soundBtn.onclick = () => {
        const eng = ensureEngine();
        const order = ['off', 'normal', 's3', 'murmur'];
        const next = order[(order.indexOf(eng.auscultationMode) + 1) % order.length];
        eng.setAuscultationMode(next);
      };
    }
  }

  function syncStudioHud(snap) {
    const sum = getClinicalSummary(snap);
    const bpmEl = document.getElementById('v42StudioBpm');
    const timiChip = document.getElementById('v42StudioTimiChip');
    if (bpmEl) bpmEl.textContent = snap.bpm + ' BPM (مدل)';
    if (timiChip) {
      if (snap.quizBlind) {
        timiChip.textContent = 'آزمون آموزشی — قلمرو مخفی';
        timiChip.classList.remove('is-alert');
      } else {
        timiChip.textContent = 'مدل: ' + (sum.pClin ? sum.pClin.timiShort : 'TIMI 3') + ' · ' + (sum.isAbnormal ? (sum.pathLabel + ' (' + snap.territoryInfo.short + ')') : 'حالت طبیعی');
        timiChip.classList.toggle('is-alert', sum.isAbnormal);
      }
    }

    const cutPct = Math.round((Number(snap.cutaway) || 0) * 100);
    const cutSlider = document.getElementById('v42CutSlider');
    const cutVal = document.getElementById('v42CutVal');
    const cutToggleBtn = document.getElementById('v42CutToggleBtn');
    if (cutSlider && Number(cutSlider.value) !== cutPct) cutSlider.value = String(cutPct);
    if (cutVal) cutVal.textContent = cutPct + '%';
    if (cutToggleBtn) {
      const open = cutPct >= 10;
      cutToggleBtn.classList.toggle('active', open);
      cutToggleBtn.textContent = open ? 'برش آناتومیک: باز' : 'برش آناتومیک: بسته';
    }

    const condBtn = document.getElementById('v43CondToggleBtn');
    if (condBtn) condBtn.classList.toggle('active', Boolean(snap.showConduction));
    const flowBtn = document.getElementById('v43FlowToggleBtn');
    if (flowBtn) flowBtn.classList.toggle('active', Boolean(snap.showCoronaryFlow));

    document.querySelectorAll('[data-st-terr]').forEach((b) => {
      b.classList.toggle('active', !snap.quizBlind && b.getAttribute('data-st-terr') === snap.territory);
    });
    document.querySelectorAll('[data-st-path]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-path') === snap.pathology);
    });
    document.querySelectorAll('[data-st-stage]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-stage') === snap.miStage);
    });
    document.querySelectorAll('[data-st-speed]').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-st-speed')) === Number(snap.timeScale));
    });
    document.querySelectorAll('[data-st-rhy]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-st-rhy') === snap.rhythm);
    });

    const efEl = document.getElementById('v45StudioEf');
    if (efEl) {
      const efVal = typeof snap.efPct === 'number' ? snap.efPct : 62;
      efEl.textContent = 'EF مدل ' + efVal + '%';
      efEl.style.color = efVal <= 30 ? '#fb7185' : (efVal <= 48 ? '#fbbf24' : '#38bdf8');
    }

    document.querySelectorAll('[data-v45-mode]').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-v45-mode') === snap.renderMode);
    });
    const paceBtn = document.getElementById('v45PaceToggleBtn');
    if (paceBtn) paceBtn.classList.toggle('active', Boolean(snap.pacemakerActive));
    const soundBtn = document.getElementById('v45SoundCycleBtn');
    if (soundBtn) {
      const sMap = { off: 'خاموش', normal: 'S1/S2 طبیعی', s3: 'گالوپ S3', murmur: 'سوفل سیستولیک' };
      soundBtn.textContent = 'صدای قلب: ' + (sMap[snap.auscultationMode] || 'خاموش');
      soundBtn.classList.toggle('active', snap.auscultationMode && snap.auscultationMode !== 'off');
    }
    const pciBar = document.getElementById('v45PciBar');
    if (pciBar) pciBar.classList.toggle('visible', Boolean(snap.pciActive || snap.pciStage === 'restored'));

    const stageBlock = document.getElementById('v43MiStageBlock');
    if (stageBlock) stageBlock.style.display = snap.pathology === 'mi' ? '' : 'none';

    const impactBox = document.getElementById('v43ClinicalImpactBox');
    if (impactBox) {
      const directList = (sum.tClin && sum.tClin.directLeads && sum.tClin.directLeads.length) ? sum.tClin.directLeads.join('، ') : 'بدون درگیری';
      const recipList = (sum.tClin && sum.tClin.reciprocalLeads && sum.tClin.reciprocalLeads.length) ? sum.tClin.reciprocalLeads.join('، ') : 'ندارد';
      const stageNote = (snap.pathology === 'mi' && sum.mClin)
        ? '<div class="v43-clin-row"><b>تغییر مرحله ' + esc(sum.mClin.label) + ' (' + esc(sum.mClin.timeWindow) + '):</b> ' + esc(sum.mClin.ecgFeature) + '</div>'
        : (snap.pathology === 'ischemia' && sum.pClin
          ? '<div class="v43-clin-row"><b>الگوی ایسکمی:</b> ' + esc(sum.pClin.ecgSummary) + '</div>'
          : '');

      impactBox.innerHTML = ''
        + '<div class="v43-clin-head">'
        + '  <strong>' + esc(sum.isAbnormal ? ('سناریوی آموزشی: ' + sum.pathLabel + ' — ' + snap.territoryInfo.label) : 'سناریوی آموزشی: حالت پایه') + '</strong>'
        + '  <span class="v43-wall-pill ' + (sum.isAbnormal ? (snap.pathology === 'mi' ? 'is-mi' : 'is-isch') : '') + '">' + esc(sum.wallLabel) + '</span>'
        + '</div>'
        + '<div class="v43-clin-grid">'
        + '  <div><span>لیدهای مستقیم مدل:</span> <b dir="ltr">' + esc(directList) + '</b></div>'
        + '  <div><span>تغییرات معکوس مدل:</span> <b dir="ltr">' + esc(recipList) + '</b></div>'
        + '  <div><span>شاخص جریان مدل:</span> <b>' + esc(sum.timiLabel) + '</b></div>'
        + '  <div><span>قلمرو انتخابی:</span> <b>' + esc(snap.territoryInfo.short) + '</b></div>'
        + '</div>'
        + stageNote
        + (sum.tClin && sum.tClin.extraNote && sum.isAbnormal ? '<div class="v43-clin-alert"><b>یادداشت سناریو (نیازمند بازبینی متخصص؛ توصیه نیست):</b> ' + esc(sum.tClin.extraNote) + '</div>' : '')
        + '<div class="v43-clin-nurse"><b>متن فعلی شبیه‌ساز (اعتبارسنجی‌نشده؛ توصیهٔ مراقبتی نیست):</b> ' + esc(sum.nursingTxt) + '</div>';
    }

    const partCard = document.getElementById('v42StudioPartCard');
    if (partCard && !ensureEngine().selectedPart) {
      partCard.classList.remove('visible');
    }

    // Immediate ECG redraw on state change
    renderEcgFrame((((ensureEngine().phase / (Math.PI * 2)) % 1) + 1) % 1);
  }

  async function runStudioIschemiaGuideline() {
    const drawer = document.getElementById('v42StudioGuideDrawer');
    const body = document.getElementById('v42StudioGuideBody');
    if (!drawer || !body) return;
    drawer.classList.add('open');

    const eng = ensureEngine();
    const tInfo = TERRITORIES[eng.territory] || TERRITORIES.normal;
    if (!window.V42Search || typeof window.V42Search.queryGrounding !== 'function') {
      body.innerHTML = '<div style="font-size:13px;">ماژول جست‌وجوی وب در دسترس نیست.</div>';
      return;
    }

    body.innerHTML = '<div style="font-size:13px;color:var(--v41-muted);">در حال جست‌وجوی وب برای منابع AHA/ESC دربارهٔ «' + esc(tInfo.label) + '»؛ نتایج نیازمند راستی‌آزمایی انسانی‌اند.</div>';
    try {
      const res = await window.V42Search.queryGrounding({
        query: tInfo.query,
        scope: 'ischemia',
        context: 'سناریوی آموزشی انتخاب‌شده (نه داده بیمار): ' + tInfo.label + ' | وضعیت مدل: ' + eng.pathology + ' (' + eng.miStage + ') | قلمرو: ' + tInfo.short + ' | لیدهای مدل: ' + tInfo.leads + ' | ضربان مدل: ' + eng.bpm + ' BPM'
      });
      window.V42Search.renderGroundedResultInto(body, res, { label: 'نتایج جست‌وجوی وب (نیازمند راستی‌آزمایی)' });
    } catch (err) {
      body.innerHTML = '<div style="font-size:13px;color:#fca5a5;">' + esc(err && err.message ? err.message : 'خطا در جست‌وجوی وب') + '</div>';
    }
  }

  function openStudioView(initialTab) {
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('studio_3d_cardio')) return;
    }
    try {
      ensureStudioView();
      const modal = document.getElementById('v42HeartStudioModal');
      const host = document.getElementById('v42StudioCanvasHost');
      if (!modal || !host) return;
      studioOpen = true;
      modal.classList.add('open');
      document.body.classList.add('v42-studio-open');
      document.body.style.overflow = 'hidden';

      // Auto-open side 12-lead ECG drawer on desktop OR when Quiz explicitly requested
      const shouldOpenPanel = initialTab === 'quiz' || window.innerWidth >= 1024;
      toggleEcgPanel(shouldOpenPanel);
      switchStudioPanelTab(initialTab === 'quiz' ? 'quiz' : 'ecg');

      if (window.V41 && typeof window.V41.setCurrentView === 'function') {
        window.V41.setCurrentView('heart3d');
      }

      if (window.V45ThreeCore) {
        window.V45ThreeCore.registerScene('heart-studio', {
          pause: () => { if (engine) engine.pauseStudio(); },
          resume: () => { if (engine && studioOpen) resumeStudioIfOpen(); },
          setQuality: (config) => { if (engine) engine.setQuality(config); }
        });
        window.V45ThreeCore.claimActive('heart-studio');
      }

      const eng = ensureEngine();
      eng.mountIntoStudio(host);
      eng.emitState();
      startFallbackEcgLoop();
    } catch (e) {
      document.body.style.overflow = '';
    }
  }

  function closeStudioView(silentNav) {
    try {
      const modal = document.getElementById('v42HeartStudioModal');
      if (modal) modal.classList.remove('open');
      document.body.classList.remove('v42-studio-open');
      document.body.style.overflow = '';
      studioOpen = false;
      stopFallbackEcgLoop();

      if (engine) {
        engine.setQuizBlind(false);
        engine.setAuscultationMode('off');
        engine.pauseStudio();
        syncHomeCard(engine);
      }

      if (window.V45ThreeCore) {
        window.V45ThreeCore.releaseActive('heart-studio');
      }

      if (!silentNav) {
        if (window.V41 && typeof window.V41.openHome === 'function') {
          window.V41.openHome();
        } else {
          document.body.classList.add('v41-home-active');
        }
      }
    } catch (e) {
      document.body.style.overflow = '';
    }
  }

  function resumeStudioIfOpen() {
    if (!engine || !studioOpen || document.hidden) return;
    const host = document.getElementById('v42StudioCanvasHost');
    if (host) engine.mountIntoStudio(host);
  }

  function wireLifecycleHooks() {
    const eng = ensureEngine();
    eng.onState((snap) => {
      syncHomeCard(eng);
      syncStudioHud(snap);
    });
    eng.onFrame((phaseNorm) => {
      renderEcgFrame(phaseNorm);
    });
    eng.onPart((info) => {
      const card = document.getElementById('v42StudioPartCard');
      if (card && studioOpen) {
        card.innerHTML = '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:4px;">'
          + '<div class="v42-part-title" style="margin:0;">' + esc(info.title) + '</div>'
          + '<button type="button" class="v42-dock-pill" id="v42ClosePartCardBtn" style="min-height:26px;padding:0 8px;">✕</button>'
          + '</div>'
          + '<div>' + esc(info.detail) + '</div>';
        card.classList.add('visible');
        const closeBtn = document.getElementById('v42ClosePartCardBtn');
        if (closeBtn) {
          closeBtn.onclick = () => {
            eng.selectedPart = null;
            card.classList.remove('visible');
          };
        }
      }
    });

    const handleViewportResize = () => {
      if (!studioOpen) return;
      if (ecgRenderer) {
        ecgRenderer.resize();
        renderEcgFrame((((ensureEngine().phase / (Math.PI * 2)) % 1) + 1) % 1);
      }
      if (!engine || engine.fallback) return;
      const host = document.getElementById('v42StudioCanvasHost');
      if (host && host.offsetParent !== null) engine.resizeToHost(host, false);
    };
    window.addEventListener('resize', handleViewportResize, { passive: true });
    window.addEventListener('orientationchange', () => {
      window.setTimeout(handleViewportResize, 160);
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (!engine) return;
      if (document.hidden) engine.stop();
      else window.setTimeout(resumeStudioIfOpen, 80);
    });
    window.addEventListener('pageshow', () => {
      window.setTimeout(resumeStudioIfOpen, 100);
    });

    document.addEventListener('keydown', (e) => {
      if (!studioOpen) return;
      if (e.key === 'Escape') closeStudioView(false);
      else if (e.key === 'h' || e.key === 'H') {
        const btn = document.getElementById('v42DockToggleBtn');
        if (btn) btn.click();
      }
    });

    const rootObs = new MutationObserver(() => {
      if (engine) engine.syncThemeColors();
      if (ecgRenderer && studioOpen) renderEcgFrame((((ensureEngine().phase / (Math.PI * 2)) % 1) + 1) % 1);
    });
    rootObs.observe(document.documentElement, { attributes: true, attributeFilter: ['data-v41-theme'] });

    const homeEl = document.getElementById('v41BentoHome');
    if (homeEl) {
      const homeObs = new MutationObserver(() => {
        if (isCardioSpecialtyActive()) {
          if (!document.getElementById('v42HeartWidgetCard')) {
            mountLightweightHomeCard();
          }
        } else {
          const stray = document.getElementById('v42HeartWidgetCard');
          if (stray && stray.parentNode) stray.parentNode.removeChild(stray);
        }
      });
      homeObs.observe(homeEl, { childList: true });
    }
  }

  function init() {
    try {
      mountLightweightHomeCard();
      wireLifecycleHooks();

      window.V42Heart = {
        version: '43',
        openStudio: openStudioView,
        closeStudio: closeStudioView,
        openFullscreen: () => openStudioView('ecg'),
        closeFullscreen: () => closeStudioView(false),
        setTerritory: (id) => ensureEngine().setTerritory(id),
        setPathology: (mode) => ensureEngine().setPathology(mode),
        setMiStage: (stage) => ensureEngine().setMiStage(stage),
        setTimeScale: (scale) => ensureEngine().setTimeScale(scale),
        setShowConduction: (on) => ensureEngine().setShowConduction(on),
        setShowCoronaryFlow: (on) => ensureEngine().setShowCoronaryFlow(on),
        setRhythm: (id) => ensureEngine().setRhythm(id),
        setCutaway: (v) => ensureEngine().setCutaway(v),
        toggleCutaway: () => ensureEngine().toggleCutaway(),
        toggleEcgPanel,
        openQuiz: () => openStudioView('quiz'),
        resetCamera: () => ensureEngine().resetCamera(),
        retry: () => ensureEngine().retryFromUser(),
        isStudioOpen: () => studioOpen,
        getDiagnostics: () => {
          const eng = ensureEngine();
          return {
            mode: eng.mode,
            studioOpen,
            status: eng.status,
            fallback: eng.fallback,
            failureCode: eng.failureCode,
            failureDetail: eng.failureDetail,
            glVersion: eng.glVersion,
            loaderSource: eng.loaderSource,
            territory: eng.territory,
            pathology: eng.pathology,
            miStage: eng.miStage,
            timeScale: eng.timeScale,
            showConduction: eng.showConduction,
            showCoronaryFlow: eng.showCoronaryFlow,
            bpm: eng.bpm,
            cutaway: eng.targetCutaway,
            isSoftwareGl,
            isAndroidWebView,
            isMobileViewport,
            appBaseUrl: APP_BASE_URL
          };
        }
      };
    } catch (err) {
      console.error('V42Heart init error:', err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => window.setTimeout(init, 100));
  } else {
    window.setTimeout(init, 100);
  }
})();

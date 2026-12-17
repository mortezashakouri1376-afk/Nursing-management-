/* ============================================================================
 * Cardiac Ward Pro v45 — Two Dedicated Three.js 3D Clinical Studios:
 * 1. 3D Interactive CCU Ward Digital Twin (#tab-ccu3d) synced with V37_WARD_BEDS
 * 2. 3D Lung, Cardiogenic Pulmonary Edema & Ventilator / ABG Lab (#tab-lung3d)
 * Architecture:
 * - Uses shared window.V45ThreeCore (single Three.js ESM cache, adaptive DPR,
 *   software-WebGL fenceSync frame pacer, Single-Active WebGL Coordinator)
 * - 100% procedural geometries, CanvasTextures (sRGB) & RoomEnvironment PBR
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function mountTabSibling(id) {
    let el = document.getElementById('tab-' + id);
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tab-' + id;
    el.className = 'container';
    const anchor = document.getElementById('tab-pump') || document.getElementById('tab-accreditation') || document.getElementById('tab-settings');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
    } else {
      document.body.appendChild(el);
    }
    return el;
  }

  function getSceneBgHex() {
    const t = document.documentElement.getAttribute('data-v41-theme') || 'clinical-night';
    if (t === 'pearl-light') return 0xdde9f6;
    if (t === 'cardiac-emerald') return 0x051714;
    if (t === 'oled-night') return 0x03060d;
    return 0x071122;
  }

  // ==========================================================================
  // STUDIO A: 3D INTERACTIVE WARD DIGITAL TWIN (#tab-ccu3d) — 1 TO 30 BEDS
  // Supports all 5 specialties with per-ward bed count (1..30) & isolated data
  // ==========================================================================
  const SPEC_SAMPLE_DX = {
    cardio: [
      'Anterior STEMI (Post-PCI LAD)',
      'ادم حاد ریه کاردیوژنیک (CHF)',
      'Inferior MI + بلوک AV درجه ۲',
      'AFib کنترل‌شده — آماده ترخیص',
      'شوک کاردیوژنیک — انفوزیون نوراپی‌نفرین',
      'NSTEMI / آنژیوگرافی صبح فردا',
      'آنژین ناپایدار — تحت پایش تلمتری',
      'پس از تعویض دریچه میترال (Post-MVR)'
    ],
    icu: [
      'ARDS تحت ونتیلاتور AC-VC (PEEP 10)',
      'شوک سپتیک — انفوزیون نوراپی‌نفرین',
      'پس از جراحی مغز — پایش ICP و RASS',
      'تشدید COPD — تحت NIV / BiPAP',
      'DKA شدید — انفوزیون انسولین IV',
      'پانکراتیت حاد — پایش همودینامیک'
    ],
    er: [
      'ESI 2 — درد قفسه سینه حاد (Rule-Out ACS)',
      'ESI 1 — دیسترس تنفسی شدید و هیپوکسمی',
      'ESI 3 — تروما اندام و کنترل خونریزی',
      'ESI 2 — مشکوک به CVA حاد (کد سکته)',
      'ESI 3 — درد شکم حاد — انتظار سونوگرافی',
      'ESI 4 — پارگی سطحی و پانسمان'
    ],
    medsurg: [
      'پس از لاپاراتومی — پایش درن و I&O',
      'پنومونی باکتریال — آنتی‌بیوتیک IV',
      'کنترل قند خون دیابتی (Sliding Scale)',
      'پس از ارتوپدی — پیشگیری از DVT و Braden',
      'کله‌سیستیت حاد — NPO آماده عمل',
      'خونریزی گوارشی کنترل‌شده — پایش Hb'
    ],
    peds: [
      'زردی نوزاد — تحت فتوتراپی NICU',
      'برونشیولیت شیرخوار — اکسیژن‌تراپی',
      'گاستروانتریت حاد — مایع‌درمانی ۴-۲-۱',
      'تشنج ناشی از تب — پایش علائم سنی',
      'نوزاد نارس ۳۴ هفته — انکوباتور و پایش',
      'پنومونی اطفال — آنتی‌بیوتیک بر اساس وزن'
    ]
  };

  const SAMPLE_NAMES = [
    'آقای رضایی (۶۲س)', 'خانم کریمی (۷۱س)', 'آقای محمدی (۵۵س)', 'خانم احمدی (۶۴س)',
    'آقای حسینی (۶۸س)', 'خانم صادقی (۵۹س)', 'آقای مرادی (۴۹س)', 'خانم نادری (۵۳س)',
    'آقای جعفری (۶۶س)', 'خانم قاسمی (۴۵س)', 'آقای رحیمی (۷۳س)', 'خانم باقری (۵۸س)'
  ];

  function getActiveSpecialty() {
    if (window.V46Specialties && typeof window.V46Specialties.getActive === 'function') {
      return window.V46Specialties.getActive();
    }
    return {
      id: 'cardio',
      prefix: 'cardio_',
      nameFa: 'قلب و آنژیوگرافی',
      wardLabel3D: 'بخش مراقبت‌های ویژه قلب (CCU)',
      accent: '#e11d48',
      bedBlanketHex: 0x0284c7,
      defaultBeds: 6
    };
  }

  function getConfiguredBedCount() {
    if (window.V46Specialties && window.V46Specialties.store) {
      return window.V46Specialties.store.getWardBedCount();
    }
    const saved = Number(localStorage.getItem('V46_WARD_BED_COUNT') || 6);
    return Math.max(1, Math.min(30, Math.round(saved || 6)));
  }

  function setConfiguredBedCount(val) {
    const clamped = Math.max(1, Math.min(30, Math.round(Number(val) || 6)));
    if (window.V46Specialties && window.V46Specialties.store) {
      return window.V46Specialties.store.setWardBedCount(clamped);
    }
    try { localStorage.setItem('V46_WARD_BED_COUNT', String(clamped)); } catch (e) {}
    return clamped;
  }

  function loadLiveCcuBeds() {
    const spec = getActiveSpecialty();
    const targetCount = getConfiguredBedCount();
    let raw = [];
    try {
      if (window.V46Specialties && window.V46Specialties.store) {
        raw = window.V46Specialties.store.get('ward_beds', [], spec.id);
      } else {
        raw = Core ? Core.safeJsonParse(localStorage.getItem('V37_WARD_BEDS'), []) : JSON.parse(localStorage.getItem('V37_WARD_BEDS') || '[]');
      }
    } catch (e) { raw = []; }

    const mappedLive = (Array.isArray(raw) ? raw : []).slice(0, targetCount).map((b, i) => {
      const hr = Number(b.hr) || 78;
      const spo2 = Number(b.spo2) || 96;
      const sbp = Number(String(b.bp || '120/80').split('/')[0]) || 120;
      const risk = b.risk || ((hr >= 120 || hr <= 48 || spo2 <= 90 || sbp <= 90 || sbp >= 180 || Number(b.news2) >= 5)
        ? 'danger'
        : ((hr >= 100 || spo2 <= 93 || Number(b.news2) >= 3) ? 'warn' : 'ok'));
      const dxLow = String(b.dx || b.diagnosis || '').toLowerCase();
      const territory = /lad|anter|قدامی/.test(dxLow) ? 'anterior_lad'
        : (/rca|infer|تحتانی/.test(dxLow) ? 'inferior_rca'
          : (/lcx|later|جانبی/.test(dxLow) ? 'lateral_lcx' : (risk === 'danger' ? 'anterior_lad' : 'normal')));
      return {
        id: b.id || ('bed-' + (i + 1)),
        bedNo: b.bedNo || ('تخت ' + (i + 1)),
        name: b.name || ('بیمار تخت ' + (i + 1)),
        dx: b.dx || b.diagnosis || 'پایش مداوم بخش',
        hr,
        bp: b.bp || '120/76',
        spo2,
        risk,
        territory,
        isLive: true
      };
    });

    const dxPool = SPEC_SAMPLE_DX[spec.id] || SPEC_SAMPLE_DX.cardio;
    const territories = ['anterior_lad', 'extensive_lmca', 'inferior_rca', 'normal', 'lateral_lcx'];
    const result = mappedLive.slice();

    for (let i = result.length; i < targetCount; i++) {
      const isCrit = (i % 7 === 1 || i % 9 === 4);
      const isWarn = !isCrit && (i % 4 === 0);
      const risk = isCrit ? 'danger' : (isWarn ? 'warn' : 'ok');
      const isPeds = spec.id === 'peds';
      const hr = isPeds
        ? (isCrit ? 168 : (isWarn ? 144 : 122))
        : (isCrit ? 124 : (isWarn ? 98 : (72 + (i % 14))));
      const bp = isPeds
        ? (isCrit ? '62/38' : '82/52')
        : (isCrit ? '86/54' : (isWarn ? '148/88' : '122/76'));
      const spo2 = isCrit ? 89 : (isWarn ? 94 : (96 + (i % 3)));
      const sampleName = isPeds
        ? ('کودک/نوزاد تخت ' + (i + 1))
        : (i < SAMPLE_NAMES.length ? SAMPLE_NAMES[i] : ('بیمار تخت ' + (i + 1)));

      result.push({
        id: spec.id + '-sim-' + (i + 1),
        bedNo: 'تخت ' + (i + 1),
        name: sampleName,
        dx: dxPool[i % dxPool.length],
        hr,
        bp,
        spo2,
        risk,
        territory: territories[i % territories.length],
        isLive: false
      });
    }
    return result;
  }

  function makeMonitorScreenTexture(THREE, bed, isCompact) {
    const c = document.createElement('canvas');
    c.width = isCompact ? 160 : 256;
    c.height = isCompact ? 96 : 144;
    const ctx = c.getContext('2d');
    const sx = c.width / 256;
    const sy = c.height / 144;
    ctx.scale(sx, sy);

    ctx.fillStyle = '#040a14';
    ctx.fillRect(0, 0, 256, 144);

    const accent = bed.risk === 'danger' ? '#f43f5e' : (bed.risk === 'warn' ? '#f59e0b' : '#10b981');
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 256, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText(bed.bedNo + '  HR:' + bed.hr, 10, 17);

    // ECG mini-trace
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 3;
    ctx.beginPath();
    for (let x = 8; x < 165; x += 4) {
      const u = ((x / 52) % 1);
      const peak = Math.exp(-Math.pow((u - 0.4) / 0.06, 2)) * 34 - Math.exp(-Math.pow((u - 0.48) / 0.04, 2)) * 12;
      const y = 78 - peak;
      if (x === 8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 24px monospace';
    ctx.fillText(String(bed.spo2) + '%', 176, 74);
    ctx.fillStyle = '#fca5a5';
    ctx.font = 'bold 19px monospace';
    ctx.fillText(String(bed.bp), 152, 118);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const ccu3d = {
    mounted: false,
    initialized: false,
    running: false,
    activeSpecId: '',
    lastBedCount: 0,
    beds: [],
    selectedIdx: -1,
    layoutMeta: { floorW: 19, floorD: 13, rows: 2, perRow: 3 },
    THREE: null,
    renderer: null,
    scene: null,
    keyLight: null,
    camera: null,
    controls: null,
    frameHandle: null,
    bedGroups: [],
    clickTargets: [],
    disposables: [],
    raycaster: null,
    pointer: null,
    camAnim: null,
    phase: 0,
    lastTs: 0
  };

  function computeWardLayout(count) {
    const n = Math.max(1, Math.min(30, count));
    const rows = n === 1 ? 1 : (n <= 16 ? 2 : 3);
    const perRow = Math.ceil(n / rows);
    const xSpacing = perRow >= 8 ? 3.55 : (perRow >= 6 ? 3.85 : 4.25);
    const floorW = Math.max(18, perRow * xSpacing + 4.4);
    const floorD = rows === 3 ? 21.5 : (rows === 2 ? 13.5 : 10.5);
    return { n, rows, perRow, xSpacing, floorW, floorD };
  }

  function renderCcu3dShell() {
    const root = mountTabSibling('ccu3d');
    const spec = getActiveSpecialty();
    const bedCount = getConfiguredBedCount();
    ccu3d.activeSpecId = spec.id;
    ccu3d.lastBedCount = bedCount;
    ccu3d.beds = loadLiveCcuBeds();
    const critCnt = ccu3d.beds.filter((b) => b.risk === 'danger').length;
    const liveCnt = ccu3d.beds.filter((b) => b.isLive).length;

    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">دوقلوی دیجیتال سه‌بعدی ' + esc(spec.nameFa) + ' (۱ تا ۳۰ تخت)</h2>'
      + '      <p class="v45-sub">چیدمان معماری پویا بر اساس ظرفیت واقعی بخش شما؛ روی هر تخت کلیک کنید تا زوم سینمایی و مانیتورینگ آن باز شود</p>'
      + '    </div>'
      + '    <div class="v45-meta-line">'
      + '      <span>ظرفیت فعال: <b class="v45-num">' + ccu3d.beds.length + ' تخت</b></span>'
      + '      <span>·</span>'
      + '      <span style="color:' + (critCnt ? 'var(--v45-danger)' : 'var(--v45-ok)') + ';font-weight:800;">' + (critCnt ? (critCnt + ' تخت بحرانی') : 'همه تخت‌ها پایدار') + '</span>'
      + '      <span>·</span>'
      + '      <span>' + (liveCnt ? (liveCnt + ' بیمار ثبت‌شده + ' + Math.max(0, ccu3d.beds.length - liveCnt) + ' نمونه') : 'نمای شبیه‌سازی‌شده بخش') + '</span>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-bedcount-bar">'
      + '    <strong style="font-size:13.5px;white-space:nowrap;">تعداد تخت‌های بخش (۱ تا ۳۰):</strong>'
      + '    <button type="button" class="v46-bedcount-step" id="v46BedDecBtn" aria-label="کاهش تعداد تخت">−</button>'
      + '    <input type="range" class="v46-bedcount-slider" id="v46BedRange" min="1" max="30" step="1" value="' + bedCount + '" aria-label="تعداد تخت‌های سه‌بعدی">'
      + '    <button type="button" class="v46-bedcount-step" id="v46BedIncBtn" aria-label="افزایش تعداد تخت">+</button>'
      + '    <strong class="v45-num" id="v46BedCountLbl" style="min-width:62px;text-align:center;font-size:15px;">' + bedCount + ' تخت</strong>'
      + '    <div style="display:flex;gap:6px;flex-wrap:wrap;">'
      + [1, 6, 12, 20, 30].map((n) => '<button type="button" class="v42-dock-pill' + (bedCount === n ? ' active' : '') + '" data-bed-preset="' + n + '">' + n + ' تخت</button>').join('')
      + '    </div>'
      + '  </div>'
      + '  <div class="v45-3d-stage">'
      + '    <div class="v45-3d-canvas-host" id="v45Ccu3dHost"></div>'
      + '    <div class="v45-3d-top-hud">'
      + '      <div class="v45-hud-strip"><span>' + esc(spec.wardLabel3D || spec.nameFa) + '</span><span style="opacity:.4;">|</span><span style="color:#34d399;">' + bedCount + ' تخت · برای چرخش بکشید · روی تخت ضربه بزنید</span></div>'
      + '      <button type="button" class="v45-btn" style="min-height:38px;" data-v45-quality-btn id="v45CcuQualityBtn">کیفیت ۳D: ' + (window.V45ThreeCore ? window.V45ThreeCore.qualityLabelFa(window.V45ThreeCore.getQualityConfig().mode) : 'خودکار') + '</button>'
      + '    </div>'
      + '    <div class="v45-bed-inspector" id="v45CcuBedInspector"></div>'
      + '    <div class="v45-3d-dock-wrap" id="v45CcuDockWrap">'
      + '      <button type="button" class="v42-dock-toggle" id="v45CcuDockToggle">▾ مخفی‌سازی کنترل‌ها</button>'
      + '      <div class="v45-3d-dock">'
      + '        <button type="button" class="v42-dock-pill active" data-ccu-cam="overview">نمای کلی بخش</button>'
      + '        <button type="button" class="v42-dock-pill" data-ccu-cam="station">ایستگاه پرستاری</button>'
      + '        <button type="button" class="v42-dock-pill" data-ccu-cam="corridor">راهروی تخت‌ها</button>'
      + '        <button type="button" class="v42-dock-pill is-danger" id="v45CcuFocusCrit">زوم روی تخت بحرانی</button>'
      + '        <button type="button" class="v42-dock-pill is-google" id="v45CcuRefreshBtn">همگام‌سازی زنده تخت‌ها</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(205px,1fr));gap:10px;" id="v45CcuBedStrip">'
      + ccu3d.beds.map((b, idx) => {
          const border = b.risk === 'danger' ? 'rgba(244,63,94,0.55)' : (b.risk === 'warn' ? 'rgba(245,158,11,0.5)' : 'var(--v45-border)');
          const stTxt = b.risk === 'danger' ? 'بحرانی' : (b.risk === 'warn' ? 'پایش نزدیک' : 'پایدار');
          return '<button type="button" class="v45-card" data-ccu-pick="' + idx + '" style="text-align:right;cursor:pointer;border-color:' + border + ';padding:12px;">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;font-weight:800;font-size:13.5px;">'
            + '  <span>' + esc(b.bedNo) + ' — ' + esc(b.name) + '</span>'
            + '  <span style="font-size:11.5px;color:' + (b.risk === 'danger' ? 'var(--v45-danger)' : (b.risk === 'warn' ? 'var(--v45-warn)' : 'var(--v45-ok)')) + ';">' + stTxt + '</span>'
            + '</div>'
            + '<div style="font-size:12px;color:var(--v45-muted);margin:4px 0 6px;">' + esc(b.dx) + '</div>'
            + '<div class="v45-meta-line v45-num"><span>HR ' + b.hr + '</span><span>·</span><span>BP ' + esc(b.bp) + '</span><span>·</span><span>SpO2 ' + b.spo2 + '%</span></div>'
            + '</button>';
        }).join('')
      + '  </div>'
      + '</div>';

    function applyNewBedCount(nextVal) {
      const clamped = setConfiguredBedCount(nextVal);
      if (clamped === ccu3d.lastBedCount && ccu3d.initialized) return;
      disposeCcu3d();
      renderCcu3dShell();
      initCcu3dScene();
    }

    const rangeEl = document.getElementById('v46BedRange');
    const lblEl = document.getElementById('v46BedCountLbl');
    if (rangeEl) {
      rangeEl.oninput = () => {
        if (lblEl) lblEl.textContent = rangeEl.value + ' تخت';
      };
      rangeEl.onchange = () => applyNewBedCount(rangeEl.value);
    }
    const decBtn = document.getElementById('v46BedDecBtn');
    const incBtn = document.getElementById('v46BedIncBtn');
    if (decBtn) decBtn.onclick = () => applyNewBedCount(getConfiguredBedCount() - 1);
    if (incBtn) incBtn.onclick = () => applyNewBedCount(getConfiguredBedCount() + 1);
    root.querySelectorAll('[data-bed-preset]').forEach((btn) => {
      btn.onclick = () => applyNewBedCount(Number(btn.getAttribute('data-bed-preset')));
    });

    document.getElementById('v45CcuQualityBtn').onclick = () => {
      if (window.V45ThreeCore) window.V45ThreeCore.cycleQualityMode();
    };
    const dockWrap = document.getElementById('v45CcuDockWrap');
    const dockTgl = document.getElementById('v45CcuDockToggle');
    dockTgl.onclick = () => {
      const col = dockWrap.classList.toggle('collapsed');
      dockTgl.textContent = col ? '▴ نمایش کنترل‌ها' : '▾ مخفی‌سازی کنترل‌ها';
    };

    root.querySelectorAll('[data-ccu-cam]').forEach((btn) => {
      btn.onclick = () => setCcuCameraPreset(btn.getAttribute('data-ccu-cam'));
    });
    root.querySelectorAll('[data-ccu-pick]').forEach((btn) => {
      btn.onclick = () => focusCcuBed(Number(btn.getAttribute('data-ccu-pick')));
    });
    document.getElementById('v45CcuFocusCrit').onclick = () => {
      const idx = ccu3d.beds.findIndex((b) => b.risk === 'danger');
      focusCcuBed(idx >= 0 ? idx : 0);
    };
    document.getElementById('v45CcuRefreshBtn').onclick = () => {
      disposeCcu3d();
      renderCcu3dShell();
      initCcu3dScene();
    };
  }

  function showCcuBedInspector(idx) {
    ccu3d.selectedIdx = idx;
    const card = document.getElementById('v45CcuBedInspector');
    const bed = ccu3d.beds[idx];
    if (!card || !bed) return;
    const spec = getActiveSpecialty();
    const stTxt = bed.risk === 'danger' ? 'وضعیت بحرانی — اقدام فوری' : (bed.risk === 'warn' ? 'نیازمند پایش نزدیک' : 'وضعیت پایدار');

    let actionsHtml = '';
    if (spec.id === 'cardio') {
      actionsHtml = ''
        + '<button type="button" class="v42-dock-pill active" id="v45JumpHeart">نمایش قلب ۳D این بیمار</button>'
        + '<button type="button" class="v42-dock-pill" id="v45JumpPump">پمپ سرنگ</button>'
        + '<button type="button" class="v42-dock-pill" id="v45JumpWard">اتاق فرمان CCU</button>';
    } else if (spec.id === 'icu') {
      actionsHtml = ''
        + '<button type="button" class="v42-dock-pill active" data-v46-jump="icu-vent">ونتیلاتور و ABG</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="icu-vaso">وازوپرسور</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="ward-shift">لیست بیماران ICU</button>';
    } else if (spec.id === 'er') {
      actionsHtml = ''
        + '<button type="button" class="v42-dock-pill active" data-v46-jump="er-triage">تریاژ ESI</button>'
        + '<button type="button" class="v42-dock-pill is-danger" data-v46-jump="er-code">کد احیا</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="ward-shift">آمار شیفت ER</button>';
    } else if (spec.id === 'medsurg') {
      actionsHtml = ''
        + '<button type="button" class="v42-dock-pill active" data-v46-jump="ms-io">تعادل مایعات I&O</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="ms-wound">زخم و Braden</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="ward-shift">لیست بیماران</button>';
    } else {
      actionsHtml = ''
        + '<button type="button" class="v42-dock-pill active" data-v46-jump="peds-dose">دوز mg/kg</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="peds-nicu">بیلی‌روبین / FLACC</button>'
        + '<button type="button" class="v42-dock-pill" data-v46-jump="ward-shift">لیست بخش اطفال</button>';
    }

    card.innerHTML = ''
      + '<div style="display:flex;justify-content:space-between;align-items:center;">'
      + '  <strong style="font-size:14px;">' + esc(bed.bedNo) + ' · ' + esc(bed.name) + '</strong>'
      + '  <button type="button" class="v42-dock-pill" id="v45CloseCcuInsp" style="min-height:28px;">✕</button>'
      + '</div>'
      + '<div style="font-size:12.5px;color:' + (bed.risk === 'danger' ? '#fb7185' : (bed.risk === 'warn' ? '#fbbf24' : '#34d399')) + ';font-weight:700;">' + stTxt + '</div>'
      + '<div style="font-size:12.5px;opacity:.9;">' + esc(bed.dx) + '</div>'
      + '<div class="v45-meta-line v45-num" style="color:inherit;font-weight:700;">'
      + '  <span>HR ' + bed.hr + '</span><span>·</span><span>BP ' + esc(bed.bp) + '</span><span>·</span><span>SpO2 ' + bed.spo2 + '%</span>'
      + '</div>'
      + '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-top:4px;">' + actionsHtml + '</div>';
    card.classList.add('visible');

    document.getElementById('v45CloseCcuInsp').onclick = () => card.classList.remove('visible');
    const jHeart = document.getElementById('v45JumpHeart');
    if (jHeart) {
      jHeart.onclick = () => {
        if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') {
          window.V42Heart.openStudio('ecg');
          if (window.V42Heart.setTerritory && bed.territory) {
            window.V42Heart.setTerritory(bed.territory);
          }
        }
      };
    }
    const jPump = document.getElementById('v45JumpPump');
    if (jPump) {
      jPump.onclick = () => {
        if (window.V45Pump) window.V45Pump.loadPatientPreset(bed.risk === 'danger' ? 'cardiogenic_shock' : 'acs_chestpain');
      };
    }
    const jWard = document.getElementById('v45JumpWard');
    if (jWard) {
      jWard.onclick = () => {
        if (typeof window.switchTab === 'function') window.switchTab('new');
      };
    }
    card.querySelectorAll('[data-v46-jump]').forEach((btn) => {
      btn.onclick = () => {
        if (typeof window.switchTab === 'function') window.switchTab(btn.getAttribute('data-v46-jump'));
      };
    });
  }

  function setCcuCameraPreset(name) {
    if (!ccu3d.THREE) return;
    const THREE = ccu3d.THREE;
    const lm = ccu3d.layoutMeta;
    const span = Math.max(lm.floorW, lm.floorD);
    const ovY = Math.max(9.2, span * 0.56);
    const ovZ = Math.max(11.4, span * 0.68);
    const map = {
      overview: { pos: [0, ovY, ovZ], target: [0, 0.4, 0] },
      station: { pos: [0, 4.0, 5.6], target: [0, 0.8, 0.3] },
      corridor: { pos: [-lm.floorW * 0.46, 4.4, lm.floorD * 0.34], target: [lm.floorW * 0.14, 0.8, -1.2] }
    };
    const p = map[name] || map.overview;
    ccu3d.camAnim = { pos: new THREE.Vector3(...p.pos), target: new THREE.Vector3(...p.target) };
    document.querySelectorAll('[data-ccu-cam]').forEach((b) => b.classList.toggle('active', b.getAttribute('data-ccu-cam') === name));
  }

  function focusCcuBed(idx) {
    const grp = ccu3d.bedGroups[idx];
    if (!grp || !ccu3d.THREE) return;
    const THREE = ccu3d.THREE;
    const wp = grp.position;
    const facingZ = Math.cos(grp.rotation.y) >= 0 ? 1 : -1;
    ccu3d.camAnim = {
      pos: new THREE.Vector3(wp.x, 3.3, wp.z + facingZ * 3.5),
      target: new THREE.Vector3(wp.x, 0.9, wp.z)
    };
    showCcuBedInspector(idx);
  }

  async function initCcu3dScene() {
    const host = document.getElementById('v45Ccu3dHost');
    if (!host || !window.V45ThreeCore) return;
    if (ccu3d.initialized && ccu3d.renderer) {
      resumeCcu3d();
      return;
    }

    let deps;
    try {
      deps = await window.V45ThreeCore.loadThree(false);
    } catch (e) {
      host.innerHTML = '<div style="padding:24px;color:#fca5a5;">بارگذاری موتور سه‌بعدی ناموفق بود.</div>';
      return;
    }

    const { THREE, OrbitControls, RoomEnvironment } = deps;
    const cfg = window.V45ThreeCore.getQualityConfig();
    const spec = getActiveSpecialty();
    const layout = computeWardLayout(ccu3d.beds.length);
    ccu3d.layoutMeta = layout;
    ccu3d.THREE = THREE;
    ccu3d.disposables = [];

    const renderer = new THREE.WebGLRenderer({
      antialias: cfg.antialias,
      powerPreference: 'high-performance'
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(cfg.dpr);
    renderer.shadowMap.enabled = cfg.shadows && layout.n <= 20;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = getSceneBgHex();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, layout.n > 16 ? 0.014 : 0.022);

    if (RoomEnvironment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
        scene.environment = envRT.texture;
        ccu3d.disposables.push(envRT);
        pmrem.dispose();
      } catch (e) {}
    }

    const w = Math.max(300, host.clientWidth || 720);
    const h = Math.max(300, host.clientHeight || 460);
    renderer.setSize(w, h, false);

    const span = Math.max(layout.floorW, layout.floorD);
    const camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 140);
    camera.position.set(0, Math.max(9.2, span * 0.56), Math.max(11.4, span * 0.68));

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !cfg.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.maxPolarAngle = Math.PI / 2.12;
    controls.minDistance = 3.2;
    controls.maxDistance = Math.max(24, span * 1.45);
    controls.target.set(0, 0.4, 0);
    controls.addEventListener('start', () => { ccu3d.camAnim = null; });

    // Balanced 3-Point Architectural Lighting scaled to ward size
    scene.add(new THREE.HemisphereLight(0xcbe8ff, 0x1e293b, 0.9));
    const keyLight = new THREE.DirectionalLight(0xfff4e6, 1.45);
    ccu3d.keyLight = keyLight;
    keyLight.position.set(layout.floorW * 0.4, 18, layout.floorD * 0.55);
    keyLight.castShadow = renderer.shadowMap.enabled;
    if (keyLight.castShadow) {
      const shBound = Math.max(12, span * 0.62);
      keyLight.shadow.mapSize.set(1024, 1024);
      keyLight.shadow.camera.left = -shBound; keyLight.shadow.camera.right = shBound;
      keyLight.shadow.camera.top = shBound; keyLight.shadow.camera.bottom = -shBound;
      keyLight.shadow.bias = -0.0005;
    }
    scene.add(keyLight);
    const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.58);
    rimLight.position.set(-layout.floorW * 0.5, 8, -layout.floorD * 0.5);
    scene.add(rimLight);

    // 1) Dynamic Ward Floor + Architectural Grid
    const floorGeo = new THREE.BoxGeometry(layout.floorW, 0.16, layout.floorD);
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x102033, roughness: 0.55, metalness: 0.18 });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.position.set(0, -0.08, 0);
    floor.receiveShadow = renderer.shadowMap.enabled;
    scene.add(floor);
    ccu3d.disposables.push(floorGeo, floorMat);

    const gridSize = Math.ceil(span);
    const grid = new THREE.GridHelper(gridSize, Math.min(36, Math.max(16, Math.round(gridSize))), 0x38bdf8, 0x1e3a5f);
    grid.position.y = 0.02;
    grid.material.opacity = 0.22;
    grid.material.transparent = true;
    scene.add(grid);

    // 2) Central Nurses' Command Station + Dual Telemetry Monitors + Emergency Crash Cart
    const station = new THREE.Group();
    const deskMat = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.36, metalness: 0.25 });
    const topMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.25, metalness: 0.15 });
    const monMat = new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.3, metalness: 0.65 });
    const scrMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(spec.accent || '#06b6d4') });
    const deskBaseGeo = new THREE.CylinderGeometry(1.65, 1.75, 0.92, 22);
    const deskTopGeo = new THREE.CylinderGeometry(1.82, 1.82, 0.08, 22);
    const deskBase = new THREE.Mesh(deskBaseGeo, deskMat);
    deskBase.position.y = 0.46;
    const deskTop = new THREE.Mesh(deskTopGeo, topMat);
    deskTop.position.y = 0.95;
    station.add(deskBase, deskTop);

    const stMonGeo = new THREE.BoxGeometry(0.8, 0.46, 0.06);
    const stScrGeo = new THREE.PlaneGeometry(0.72, 0.38);
    [-0.62, 0.62].forEach((mx) => {
      const m = new THREE.Mesh(stMonGeo, monMat);
      m.position.set(mx, 1.32, 0);
      const s = new THREE.Mesh(stScrGeo, scrMat);
      s.position.set(mx, 1.32, 0.036);
      station.add(m, s);
    });
    const stationZ = layout.rows === 3 ? -3.1 : (layout.rows === 1 ? 2.6 : 0.45);
    station.position.set(0, 0, stationZ);
    scene.add(station);
    ccu3d.disposables.push(deskMat, topMat, monMat, scrMat, deskBaseGeo, deskTopGeo, stMonGeo, stScrGeo);

    const cart = new THREE.Group();
    const cartRed = new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.32, metalness: 0.38 });
    const defibMat = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.35, metalness: 0.25 });
    const cartGeo = new THREE.BoxGeometry(0.8, 0.95, 0.54);
    const defibGeo = new THREE.BoxGeometry(0.4, 0.25, 0.3);
    const cartBody = new THREE.Mesh(cartGeo, cartRed);
    cartBody.position.y = 0.52;
    const defibTop = new THREE.Mesh(defibGeo, defibMat);
    defibTop.position.set(0, 1.12, 0);
    cart.add(cartBody, defibTop);
    cart.position.set(2.65, 0, stationZ);
    scene.add(cart);
    ccu3d.disposables.push(cartRed, defibMat, cartGeo, defibGeo);

    // 3) Shared Procedural Bed Geometries & Materials (Scales smoothly to 30 beds!)
    ccu3d.bedGroups = [];
    ccu3d.clickTargets = [];
    const steelMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.82, roughness: 0.25 });
    const mattMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.78, metalness: 0.02 });
    const blanketMat = new THREE.MeshStandardMaterial({ color: spec.bedBlanketHex || 0x0284c7, roughness: 0.75, metalness: 0.05 });
    const glassMat = new THREE.MeshPhysicalMaterial({ color: 0x93c5fd, transparent: true, opacity: 0.2, roughness: 0.14, metalness: 0.08, depthWrite: false });
    const headwallMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.45, metalness: 0.35 });
    const proxyMat = new THREE.MeshBasicMaterial({ visible: false });

    const frameGeo = new THREE.BoxGeometry(1.38, 0.34, 2.3);
    const mattGeo = new THREE.BoxGeometry(1.3, 0.22, 2.18);
    const blanketGeo = new THREE.BoxGeometry(1.32, 0.24, 1.44);
    const pillowGeo = new THREE.BoxGeometry(0.82, 0.14, 0.42);
    const headwallGeo = new THREE.BoxGeometry(2.6, 2.15, 0.16);
    const monBoxGeo = new THREE.BoxGeometry(1.02, 0.6, 0.08);
    const monFaceGeo = new THREE.PlaneGeometry(0.94, 0.52);
    const poleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.95, 8);
    const ringGeo = new THREE.RingGeometry(1.32, 1.46, 24);
    const glassGeo = new THREE.BoxGeometry(0.05, 2.0, 2.65);
    const proxyGeo = new THREE.BoxGeometry(2.4, 2.2, 2.8);

    ccu3d.disposables.push(
      steelMat, mattMat, blanketMat, glassMat, headwallMat, proxyMat,
      frameGeo, mattGeo, blanketGeo, pillowGeo, headwallGeo,
      monBoxGeo, monFaceGeo, poleGeo, ringGeo, glassGeo, proxyGeo
    );

    const rowZMap = layout.rows === 1
      ? [-1.8]
      : (layout.rows === 2 ? [-4.3, 4.3] : [-7.6, 0.6, 7.8]);
    const isCompactTex = layout.n > 14;

    ccu3d.beds.forEach((bed, idx) => {
      const rowIdx = Math.min(layout.rows - 1, Math.floor(idx / layout.perRow));
      const rowStart = rowIdx * layout.perRow;
      const itemsInRow = Math.min(layout.perRow, layout.n - rowStart);
      const col = idx - rowStart;
      const xOffset = (col - (itemsInRow - 1) / 2) * layout.xSpacing;
      const zPos = rowZMap[rowIdx];

      const bg = new THREE.Group();
      bg.position.set(xOffset, 0, zPos);
      if (layout.rows >= 2 && rowIdx === layout.rows - 1) {
        bg.rotation.y = Math.PI;
      }

      const frame = new THREE.Mesh(frameGeo, steelMat);
      frame.position.y = 0.42;
      frame.castShadow = renderer.shadowMap.enabled;
      const mattress = new THREE.Mesh(mattGeo, mattMat);
      mattress.position.y = 0.68;
      const blanket = new THREE.Mesh(blanketGeo, blanketMat);
      blanket.position.set(0, 0.71, 0.32);
      const pillow = new THREE.Mesh(pillowGeo, mattMat);
      pillow.position.set(0, 0.84, -0.76);

      const headwall = new THREE.Mesh(headwallGeo, headwallMat);
      headwall.position.set(0, 1.08, -1.28);

      const scrTex = makeMonitorScreenTexture(THREE, bed, isCompactTex);
      const monFaceMat = new THREE.MeshBasicMaterial({ map: scrTex });
      ccu3d.disposables.push(scrTex, monFaceMat);

      const monBox = new THREE.Mesh(monBoxGeo, monMat);
      monBox.position.set(0.76, 1.68, -1.12);
      const monFace = new THREE.Mesh(monFaceGeo, monFaceMat);
      monFace.position.set(0.76, 1.68, -1.07);

      const pole = new THREE.Mesh(poleGeo, steelMat);
      pole.position.set(-0.92, 0.98, -0.62);

      const glowHex = bed.risk === 'danger' ? 0xf43f5e : (bed.risk === 'warn' ? 0xf59e0b : 0x10b981);
      const statusRingMat = new THREE.MeshBasicMaterial({ color: glowHex, transparent: true, opacity: 0.72, side: THREE.DoubleSide });
      ccu3d.disposables.push(statusRingMat);
      const statusRing = new THREE.Mesh(ringGeo, statusRingMat);
      statusRing.rotation.x = -Math.PI / 2;
      statusRing.position.set(0, 0.03, 0);
      bg.userData.statusRingMat = statusRingMat;
      bg.userData.risk = bed.risk;

      const glass = new THREE.Mesh(glassGeo, glassMat);
      glass.position.set(layout.xSpacing * 0.49, 1.0, -0.1);

      const proxy = new THREE.Mesh(proxyGeo, proxyMat);
      proxy.position.set(0, 1.0, -0.1);
      proxy.userData.bedIdx = idx;
      ccu3d.clickTargets.push(proxy);

      bg.add(frame, mattress, blanket, pillow, headwall, monBox, monFace, pole, statusRing, glass, proxy);
      scene.add(bg);
      ccu3d.bedGroups.push(bg);
    });

    ccu3d.renderer = renderer;
    ccu3d.scene = scene;
    ccu3d.camera = camera;
    ccu3d.controls = controls;
    ccu3d.raycaster = new THREE.Raycaster();
    ccu3d.pointer = new THREE.Vector2();
    ccu3d.initialized = true;

    let downX = 0; let downY = 0;
    renderer.domElement.addEventListener('pointerdown', (ev) => { downX = ev.clientX; downY = ev.clientY; });
    renderer.domElement.addEventListener('pointerup', (ev) => {
      if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 10) return;
      const rect = renderer.domElement.getBoundingClientRect();
      ccu3d.pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      ccu3d.pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      ccu3d.raycaster.setFromCamera(ccu3d.pointer, camera);
      const hits = ccu3d.raycaster.intersectObjects(ccu3d.clickTargets, false);
      if (hits.length) {
        const bIdx = hits[0].object.userData.bedIdx;
        if (typeof bIdx === 'number') focusCcuBed(bIdx);
      }
    });

    if (!ccu3d._resizeBound) {
      ccu3d._resizeBound = true;
      window.addEventListener('resize', () => {
        if (!ccu3d.running || !ccu3d.renderer) return;
        const hEl = document.getElementById('v45Ccu3dHost');
        if (!hEl) return;
        const nw = Math.max(280, hEl.clientWidth);
        const nh = Math.max(280, hEl.clientHeight);
        ccu3d.camera.aspect = nw / nh;
        ccu3d.camera.updateProjectionMatrix();
        ccu3d.renderer.setSize(nw, nh, false);
      });
    }

    window.V45ThreeCore.registerScene('ccu-3d', {
      pause: pauseCcu3d,
      resume: resumeCcu3d,
      setQuality: (nextCfg) => {
        if (!ccu3d.renderer || !ccu3d.scene) return;
        const pixelRatio = Math.min(window.devicePixelRatio || 1, nextCfg.dpr || 1, 1.5);
        ccu3d.renderer.setPixelRatio(pixelRatio);
        const hostEl = document.getElementById('v45Ccu3dHost');
        if (hostEl) ccu3d.renderer.setSize(Math.max(280, hostEl.clientWidth), Math.max(280, hostEl.clientHeight), false);
        ccu3d.renderer.shadowMap.enabled = !!nextCfg.shadows && ccu3d.layoutMeta.n <= 20;
        if (ccu3d.keyLight) ccu3d.keyLight.castShadow = ccu3d.renderer.shadowMap.enabled;
        ccu3d.scene.traverse((obj) => {
          if (obj.isMesh) {
            obj.castShadow = ccu3d.renderer.shadowMap.enabled;
            obj.receiveShadow = ccu3d.renderer.shadowMap.enabled;
          }
        });
        ccu3d.renderer.shadowMap.needsUpdate = true;
      }
    });
    resumeCcu3d();
  }

  function stepCcu3d() {
    if (!ccu3d.running || !ccu3d.renderer || document.hidden) {
      ccu3d.running = false;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - ccu3d.lastTs) / 1000));
    ccu3d.lastTs = now;
    ccu3d.phase += dt;

    for (let i = 0; i < ccu3d.bedGroups.length; i++) {
      const bg = ccu3d.bedGroups[i];
      if (bg.userData.risk === 'danger' && bg.userData.statusRingMat) {
        bg.userData.statusRingMat.opacity = 0.45 + Math.abs(Math.sin(ccu3d.phase * 3.8)) * 0.50;
      }
    }

    if (ccu3d.camAnim) {
      const k = 1 - Math.exp(-6.0 * dt);
      ccu3d.camera.position.lerp(ccu3d.camAnim.pos, k);
      ccu3d.controls.target.lerp(ccu3d.camAnim.target, k);
      if (ccu3d.camera.position.distanceTo(ccu3d.camAnim.pos) < 0.05) ccu3d.camAnim = null;
    }

    ccu3d.controls.update();
    ccu3d.renderer.render(ccu3d.scene, ccu3d.camera);
    ccu3d.frameHandle = window.V45ThreeCore.scheduleNextFrame(ccu3d.renderer, window.V45ThreeCore.isSoftwareGl, stepCcu3d);
  }

  function resumeCcu3d() {
    if (!ccu3d.initialized || ccu3d.running) return;
    if (window.V45ThreeCore) window.V45ThreeCore.claimActive('ccu-3d');
    const hEl = document.getElementById('v45Ccu3dHost');
    if (hEl && ccu3d.renderer) {
      const nw = Math.max(280, hEl.clientWidth);
      const nh = Math.max(280, hEl.clientHeight);
      ccu3d.camera.aspect = nw / nh;
      ccu3d.camera.updateProjectionMatrix();
      ccu3d.renderer.setSize(nw, nh, false);
    }
    ccu3d.running = true;
    ccu3d.lastTs = performance.now();
    stepCcu3d();
  }

  function pauseCcu3d() {
    ccu3d.running = false;
    if (window.V45ThreeCore) {
      window.V45ThreeCore.cancelScheduledFrame(ccu3d.frameHandle);
      ccu3d.frameHandle = null;
      window.V45ThreeCore.releaseActive('ccu-3d');
    }
  }

  function disposeCcu3d() {
    pauseCcu3d();
    if (Array.isArray(ccu3d.disposables)) {
      ccu3d.disposables.forEach((d) => {
        try { if (d && typeof d.dispose === 'function') d.dispose(); } catch (e) {}
      });
      ccu3d.disposables = [];
    }
    if (ccu3d.controls) {
      try { ccu3d.controls.dispose(); } catch (e) {}
    }
    if (ccu3d.renderer) {
      try { ccu3d.renderer.dispose(); } catch (e) {}
    }
    ccu3d.controls = null;
    ccu3d.renderer = null;
    ccu3d.scene = null;
    ccu3d.bedGroups = [];
    ccu3d.clickTargets = [];
    ccu3d.initialized = false;
  }

  // ==========================================================================
  // STUDIO B: 3D LUNG, CARDIOGENIC PULMONARY EDEMA & VENTILATOR/ABG LAB (#tab-lung3d)
  // ==========================================================================
  const lungState = {
    mounted: false,
    initialized: false,
    running: false,
    mode: 'AC-VC', // 'AC-VC' | 'SIMV' | 'CPAP' | 'O2'
    fio2: 50,      // %
    peep: 8,       // cmH2O
    rr: 18,        // /min
    vt: 460,       // mL
    edema: 45,     // 0..100 %
    showRibs: true,
    THREE: null,
    renderer: null,
    scene: null,
    camera: null,
    controls: null,
    frameHandle: null,
    leftLungGroup: null,
    rightLungGroup: null,
    edemaLeft: null,
    edemaRight: null,
    diaphragm: null,
    ribGroup: null,
    breathPhase: 0,
    lastTs: 0,
    waveTimer: 0
  };

  function computeLiveAbg() {
    // Physiological Ventilator + Pulmonary Edema ABG Model
    const mv = (lungState.rr * lungState.vt) / 1000; // Minute ventilation L/min (normal ~7.2)
    const edemaFrac = lungState.edema / 100;
    const peepRecruit = Math.min(0.62, (lungState.peep / 18) * 0.58);
    const effShunt = Math.max(0.02, edemaFrac * (1 - peepRecruit));

    // PaCO2 inversely proportional to effective alveolar ventilation
    const deadSpaceFactor = 1 + edemaFrac * 0.25;
    const paco2 = Math.max(22, Math.min(82, (40 * (7.2 / Math.max(2.6, mv))) * deadSpaceFactor));

    // Simplified Alveolar Gas Equation -> PaO2
    const pao2Alveolar = (lungState.fio2 / 100) * 713 - (paco2 / 0.8);
    const pao2 = Math.max(38, Math.min(420, pao2Alveolar * (1 - effShunt * 0.78)));

    // Henderson-Hasselbalch pH (HCO3 slight metabolic drop in severe cardiogenic edema)
    const hco3 = Math.max(15, Math.min(32, 24 - edemaFrac * 3.8));
    const ph = Math.max(7.05, Math.min(7.62, 6.1 + Math.log10(hco3 / (0.03 * paco2))));

    // Oxyhemoglobin dissociation approximation for SpO2
    const spo2 = Math.max(66, Math.min(100, Math.round(100 / (1 + Math.pow(27 / Math.max(18, pao2), 2.75)))));
    const pfRatio = Math.round(pao2 / (lungState.fio2 / 100));

    let interp = 'تبادل گازی و تعادل اسید-باز در محدوده طبیعی.';
    let tone = 'is-ok';
    if (ph < 7.35 && paco2 > 45) {
      interp = 'اسیدوز تنفسی (هیپوونتیلاسیون / احتباس CO2) — افزایش RR یا حجم جاری (Vt) و بررسی راه هوایی.';
      tone = 'is-danger';
    } else if (ph < 7.35 && hco3 < 22) {
      interp = 'اسیدوز متابولیک ناشی از هیپوپرفیوژن / ادم ریه شدید — بهبود همودینامیک و اکسیژناسیون.';
      tone = 'is-danger';
    } else if (ph > 7.45 && paco2 < 35) {
      interp = 'آلکالوز تنفسی (هیپرونتیلاسیون) — کاهش RR یا Vt ونتیلاتور جهت جلوگیری از کاهش جریان خون مغزی.';
      tone = 'is-warn';
    } else if (pfRatio < 200 || spo2 < 90) {
      interp = 'هیپوکسمی شدید (P/F = ' + pfRatio + ') ناشی از شانت آلوئولی ادم ریه — افزایش PEEP/FiO2 و درمان دیورتیک/وازودیلاتور!';
      tone = 'is-danger';
    } else if (pfRatio < 300) {
      interp = 'اختلال متوسط اکسیژناسیون (P/F = ' + pfRatio + ') — پایش مداوم SpO2 و تنظیم PEEP.';
      tone = 'is-warn';
    }

    return { ph, paco2, pao2, hco3, spo2, pfRatio, mv, interp, tone };
  }

  function syncLungAbgHud() {
    const a = computeLiveAbg();
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('v45AbgPh', a.ph.toFixed(2));
    set('v45AbgPco2', a.paco2.toFixed(0) + ' mmHg');
    set('v45AbgPo2', a.pao2.toFixed(0) + ' mmHg');
    set('v45AbgHco3', a.hco3.toFixed(1) + ' mEq');
    set('v45AbgSpo2', a.spo2 + '%');
    set('v45AbgPf', String(a.pfRatio));
    set('v45LungHudTxt', lungState.mode + ' · PEEP ' + lungState.peep + ' · FiO2 ' + lungState.fio2 + '% · ادم ' + lungState.edema + '%');

    const interpEl = document.getElementById('v45AbgInterp');
    if (interpEl) {
      interpEl.className = 'v45-alert-banner ' + a.tone;
      interpEl.textContent = 'تفسیر زنده ABG (MV = ' + a.mv.toFixed(1) + ' L/min): ' + a.interp;
    }

    const phCell = document.getElementById('v45CellPh');
    if (phCell) phCell.className = 'v45-abg-cell ' + ((a.ph < 7.35 || a.ph > 7.45) ? 'is-bad' : '');
    const spo2Cell = document.getElementById('v45CellSpo2');
    if (spo2Cell) spo2Cell.className = 'v45-abg-cell ' + (a.spo2 < 90 ? 'is-bad' : (a.spo2 < 94 ? 'is-warn' : ''));
  }

  function drawVentWaveform() {
    const c = document.getElementById('v45VentWaveCanvas');
    if (!c || !lungState.running) return;
    const rect = c.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 420));
    const h = Math.max(95, Math.round(rect.height || 108));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#040a16';
    ctx.fillRect(0, 0, w, h);

    // PEEP baseline line
    const peepY = h - 14 - (lungState.peep / 38) * (h - 28);
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.35)';
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, peepY); ctx.lineTo(w, peepY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Airway Pressure Paw(t) waveform
    const pip = lungState.peep + (lungState.vt / 38) + (lungState.edema * 0.14);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 2) {
      const u = ((lungState.breathPhase + (x / w) * 2.4) % 1 + 1) % 1;
      let paw = lungState.peep;
      if (u < 0.34) {
        paw = lungState.peep + (pip - lungState.peep) * Math.sin((u / 0.34) * (Math.PI / 2));
      } else if (u < 0.44) {
        paw = lungState.peep + (pip - lungState.peep) * 0.82; // Inspiratory plateau
      } else {
        paw = lungState.peep + (pip - lungState.peep) * 0.82 * Math.exp(-(u - 0.44) * 6.5);
      }
      const y = h - 14 - (Math.min(40, paw) / 40) * (h - 26);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.font = '700 11px monospace';
    ctx.fillStyle = '#7dd3fc';
    ctx.fillText('Paw (cmH2O)  PIP:' + Math.round(pip) + '  PEEP:' + lungState.peep, 10, 16);
  }

  function renderLungShell() {
    const root = mountTabSibling('lung3d');
    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">آزمایشگاه سه‌بعدی ریه، ادم حاد ریه و ونتیلاتور / ABG</h2>'
      + '      <p class="v45-sub">شبیه‌سازی سه‌بعدی انبساط ریه، تجمع مایع ادم حاد ریه کاردیوژنیک، مدهای ونتیلاتور و محاسبه لحظه‌ای گازهای خون شریانی (ABG)</p>'
      + '    </div>'
      + '    <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + '      <button type="button" class="v45-btn is-ok" id="v45LungTreatBtn">درمان اورژانسی ادم ریه (لازیکس + TNG + CPAP)</button>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + '    <button type="button" class="v45-btn" data-lung-preset="healthy">بیمار سالم</button>'
      + '    <button type="button" class="v45-btn active" data-lung-preset="chf_edema">ادم حاد ریه کاردیوژنیک (CHF)</button>'
      + '    <button type="button" class="v45-btn" data-lung-preset="copd">COPD تشدیدیافته (هیپرکاپنی)</button>'
      + '    <button type="button" class="v45-btn" data-lung-preset="ards">ARDS شدید (هیپوکسمی مقاوم)</button>'
      + '  </div>'
      + '  <div class="v45-grid-2">'
      + '    <div class="v45-3d-stage">'
      + '      <div class="v45-3d-canvas-host" id="v45Lung3dHost"></div>'
      + '      <div class="v45-3d-top-hud">'
      + '        <div class="v45-hud-strip v45-num" id="v45LungHudTxt">AC-VC · PEEP 8 · FiO2 50%</div>'
      + '        <button type="button" class="v45-btn" style="min-height:38px;" data-v45-quality-btn id="v45LungQualBtn">کیفیت ۳D: ' + (window.V45ThreeCore ? window.V45ThreeCore.qualityLabelFa(window.V45ThreeCore.getQualityConfig().mode) : 'خودکار') + '</button>'
      + '      </div>'
      + '      <div class="v45-3d-dock-wrap">'
      + '        <div class="v45-3d-dock">'
      + '          <button type="button" class="v42-dock-pill active" data-lung-mode="AC-VC">AC-VC</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="SIMV">SIMV</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="CPAP">CPAP / BiPAP</button>'
      + '          <button type="button" class="v42-dock-pill" data-lung-mode="O2">ماسک اکسیژن</button>'
      + '          <button type="button" class="v42-dock-pill active" id="v45LungRibsBtn">قفسه سینه: نمایان</button>'
      + '        </div>'
      + '      </div>'
      + '    </div>'
      + '    <div style="display:flex;flex-direction:column;gap:14px;">'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>تنظیمات ونتیلاتور و شدت ادم ریه</span></h3>'
      + '        <div style="display:flex;flex-direction:column;gap:10px;">'
      + '          <div class="v45-slider-row"><span>FiO2 اکسیژن</span><input type="range" id="v45SlFio2" min="21" max="100" value="' + lungState.fio2 + '"><b class="v45-num" id="v45ValFio2">' + lungState.fio2 + '%</b></div>'
      + '          <div class="v45-slider-row"><span>PEEP فشار مثبت</span><input type="range" id="v45SlPeep" min="0" max="18" value="' + lungState.peep + '"><b class="v45-num" id="v45ValPeep">' + lungState.peep + ' cmH2O</b></div>'
      + '          <div class="v45-slider-row"><span>تعداد تنفس (RR)</span><input type="range" id="v45SlRr" min="8" max="32" value="' + lungState.rr + '"><b class="v45-num" id="v45ValRr">' + lungState.rr + ' /m</b></div>'
      + '          <div class="v45-slider-row"><span>حجم جاری (Vt)</span><input type="range" id="v45SlVt" min="300" max="720" step="10" value="' + lungState.vt + '"><b class="v45-num" id="v45ValVt">' + lungState.vt + ' mL</b></div>'
      + '          <div class="v45-slider-row"><span style="color:var(--v45-danger);font-weight:700;">شدت ادم حاد ریه</span><input type="range" id="v45SlEdema" min="0" max="100" value="' + lungState.edema + '"><b class="v45-num" id="v45ValEdema">' + lungState.edema + '%</b></div>'
      + '        </div>'
      + '        <div class="v45-divider"></div>'
      + '        <div class="v45-vent-wave-wrap"><canvas id="v45VentWaveCanvas" aria-label="منحنی فشار راه هوایی ونتیلاتور"></canvas></div>'
      + '      </div>'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>نتیجه زنده ABG و اکسیژناسیون</span></h3>'
      + '        <div class="v45-abg-grid">'
      + '          <div class="v45-abg-cell" id="v45CellPh"><div class="v45-kpi-lbl">pH</div><div class="v45-kpi-big v45-num" id="v45AbgPh">7.38</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">PaCO2</div><div class="v45-kpi-big v45-num" id="v45AbgPco2">40</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">PaO2</div><div class="v45-kpi-big v45-num" id="v45AbgPo2">88</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">HCO3</div><div class="v45-kpi-big v45-num" id="v45AbgHco3">24</div></div>'
      + '          <div class="v45-abg-cell" id="v45CellSpo2"><div class="v45-kpi-lbl">SpO2</div><div class="v45-kpi-big v45-num" id="v45AbgSpo2" style="color:#38bdf8;">96%</div></div>'
      + '          <div class="v45-abg-cell"><div class="v45-kpi-lbl">P/F Ratio</div><div class="v45-kpi-big v45-num" id="v45AbgPf">280</div></div>'
      + '        </div>'
      + '        <div style="margin-top:10px;" class="v45-alert-banner is-ok" id="v45AbgInterp">در حال محاسبه...</div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    const bindSlider = (id, valId, key, suffix) => {
      const el = document.getElementById(id);
      const out = document.getElementById(valId);
      if (!el) return;
      el.oninput = () => {
        lungState[key] = Number(el.value);
        if (out) out.textContent = el.value + suffix;
        syncLungAbgHud();
      };
    };
    bindSlider('v45SlFio2', 'v45ValFio2', 'fio2', '%');
    bindSlider('v45SlPeep', 'v45ValPeep', 'peep', ' cmH2O');
    bindSlider('v45SlRr', 'v45ValRr', 'rr', ' /m');
    bindSlider('v45SlVt', 'v45ValVt', 'vt', ' mL');
    bindSlider('v45SlEdema', 'v45ValEdema', 'edema', '%');

    document.getElementById('v45LungQualBtn').onclick = () => {
      if (window.V45ThreeCore) window.V45ThreeCore.cycleQualityMode();
    };
    document.getElementById('v45LungRibsBtn').onclick = () => {
      lungState.showRibs = !lungState.showRibs;
      if (lungState.ribGroup) lungState.ribGroup.visible = lungState.showRibs;
      const b = document.getElementById('v45LungRibsBtn');
      b.classList.toggle('active', lungState.showRibs);
      b.textContent = lungState.showRibs ? 'قفسه سینه: نمایان' : 'قفسه سینه: مخفی';
    };

    root.querySelectorAll('[data-lung-mode]').forEach((b) => {
      b.onclick = () => {
        lungState.mode = b.getAttribute('data-lung-mode');
        root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x === b));
        syncLungAbgHud();
      };
    });

    const applyLungPreset = (p) => {
      const presets = {
        healthy: { mode: 'O2', fio2: 21, peep: 5, rr: 14, vt: 500, edema: 0 },
        chf_edema: { mode: 'CPAP', fio2: 60, peep: 10, rr: 24, vt: 420, edema: 68 },
        copd: { mode: 'SIMV', fio2: 32, peep: 6, rr: 11, vt: 380, edema: 15 },
        ards: { mode: 'AC-VC', fio2: 90, peep: 14, rr: 26, vt: 360, edema: 86 }
      };
      const cfg = presets[p] || presets.chf_edema;
      Object.assign(lungState, cfg);
      const syncIn = (id, vid, val, suf) => {
        const e = document.getElementById(id); if (e) e.value = String(val);
        const o = document.getElementById(vid); if (o) o.textContent = val + suf;
      };
      syncIn('v45SlFio2', 'v45ValFio2', cfg.fio2, '%');
      syncIn('v45SlPeep', 'v45ValPeep', cfg.peep, ' cmH2O');
      syncIn('v45SlRr', 'v45ValRr', cfg.rr, ' /m');
      syncIn('v45SlVt', 'v45ValVt', cfg.vt, ' mL');
      syncIn('v45SlEdema', 'v45ValEdema', cfg.edema, '%');
      root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-mode') === cfg.mode));
      root.querySelectorAll('[data-lung-preset]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-preset') === p));
      syncLungAbgHud();
    };

    root.querySelectorAll('[data-lung-preset]').forEach((b) => {
      b.onclick = () => applyLungPreset(b.getAttribute('data-lung-preset'));
    });

    document.getElementById('v45LungTreatBtn').onclick = () => {
      lungState.mode = 'CPAP';
      lungState.peep = Math.min(14, Math.max(10, lungState.peep + 3));
      lungState.fio2 = Math.max(60, lungState.fio2);
      lungState.edema = Math.max(8, lungState.edema - 36);
      const syncIn = (id, vid, val, suf) => {
        const e = document.getElementById(id); if (e) e.value = String(val);
        const o = document.getElementById(vid); if (o) o.textContent = val + suf;
      };
      syncIn('v45SlPeep', 'v45ValPeep', lungState.peep, ' cmH2O');
      syncIn('v45SlFio2', 'v45ValFio2', lungState.fio2, '%');
      syncIn('v45SlEdema', 'v45ValEdema', lungState.edema, '%');
      root.querySelectorAll('[data-lung-mode]').forEach((x) => x.classList.toggle('active', x.getAttribute('data-lung-mode') === 'CPAP'));
      syncLungAbgHud();
    };

    syncLungAbgHud();
  }

  function createLungAlveolarTexture(THREE) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, '#f4a5b5');
    g.addColorStop(0.6, '#d97a8f');
    g.addColorStop(1, '#b85c75');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    ctx.strokeStyle = 'rgba(136, 19, 55, 0.24)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 65; i++) {
      const x = (i * 47) % 256;
      const y = (i * 83) % 256;
      ctx.beginPath();
      ctx.arc(x, y, 8 + (i % 10), 0, Math.PI * 2);
      ctx.stroke();
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  async function initLung3dScene() {
    const host = document.getElementById('v45Lung3dHost');
    if (!host || !window.V45ThreeCore) return;
    if (lungState.initialized && lungState.renderer) {
      resumeLung3d();
      return;
    }

    let deps;
    try {
      deps = await window.V45ThreeCore.loadThree(false);
    } catch (e) {
      host.innerHTML = '<div style="padding:24px;color:#fca5a5;">بارگذاری موتور سه‌بعدی ریه ناموفق بود.</div>';
      return;
    }

    const { THREE, OrbitControls, RoomEnvironment } = deps;
    const cfg = window.V45ThreeCore.getQualityConfig();
    lungState.THREE = THREE;

    const renderer = new THREE.WebGLRenderer({ antialias: cfg.antialias, powerPreference: 'high-performance' });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.08;
    renderer.setPixelRatio(Math.min(cfg.dpr || 1, 1.5));
    host.innerHTML = '';
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const bgHex = getSceneBgHex();
    scene.background = new THREE.Color(bgHex);
    scene.fog = new THREE.FogExp2(bgHex, 0.045);

    if (RoomEnvironment) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        pmrem.dispose();
      } catch (e) {}
    }

    const w = Math.max(280, host.clientWidth || 520);
    const h = Math.max(300, host.clientHeight || 460);
    renderer.setSize(w, h, false);

    const camera = new THREE.PerspectiveCamera(42, w / h, 0.1, 60);
    camera.position.set(0, 0.35, 6.2);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = !cfg.isSoftwareGl;
    controls.dampingFactor = 0.07;
    controls.minDistance = 3.2;
    controls.maxDistance = 12;

    scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95));
    const keyL = new THREE.DirectionalLight(0xfff1e6, 1.55);
    keyL.position.set(4, 6, 7);
    scene.add(keyL);
    const rimL = new THREE.DirectionalLight(0x38bdf8, 0.75);
    rimL.position.set(-5, 3, -4);
    scene.add(rimL);

    const rootGrp = new THREE.Group();
    scene.add(rootGrp);

    // 1) Ringed Trachea & Bifurcating Main Bronchi
    const trachMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.42, metalness: 0.12 });
    const trachea = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.19, 1.55, 20), trachMat);
    trachea.position.set(0, 1.55, -0.05);
    rootGrp.add(trachea);
    for (let i = 0; i < 9; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.195, 0.022, 8, 20), trachMat);
      ring.rotation.x = Math.PI / 2;
      ring.position.set(0, 0.92 + i * 0.15, -0.05);
      rootGrp.add(ring);
    }
    const rBronch = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.85, 14), trachMat);
    rBronch.position.set(-0.36, 0.62, -0.05); rBronch.rotation.z = -0.82;
    const lBronch = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.92, 14), trachMat);
    lBronch.position.set(0.38, 0.58, -0.05); lBronch.rotation.z = 0.88;
    rootGrp.add(rBronch, lBronch);

    // 2) Dual Sculpted Multi-Lobed Lungs (Translucent Outer Parenchyma + Inner Pulmonary Edema Fluid)
    const lungTex = createLungAlveolarTexture(THREE);
    const lungMat = new THREE.MeshPhysicalMaterial({
      map: lungTex,
      roughness: 0.34,
      metalness: 0.02,
      clearcoat: 0.55,
      clearcoatRoughness: 0.25,
      transparent: true,
      opacity: 0.72,
      depthWrite: false
    });

    const edemaMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.42,
      roughness: 0.16,
      metalness: 0.05,
      transparent: true,
      opacity: 0.78
    });

    function buildLungSide(isLeft) {
      const side = isLeft ? 1 : -1;
      const g = new THREE.Group();
      g.position.set(side * 0.92, -0.15, 0);

      const upper = new THREE.Mesh(new THREE.SphereGeometry(0.68, 28, 22), lungMat);
      upper.scale.set(0.84, 1.18, 0.86);
      upper.position.set(0, 0.45, 0);

      const lower = new THREE.Mesh(new THREE.SphereGeometry(0.76, 28, 22), lungMat);
      lower.scale.set(0.95, 1.15, 0.92);
      lower.position.set(side * 0.08, -0.42, 0.04);

      g.add(upper, lower);
      if (!isLeft) {
        const mid = new THREE.Mesh(new THREE.SphereGeometry(0.54, 22, 18), lungMat);
        mid.scale.set(0.88, 0.76, 0.86);
        mid.position.set(-0.08, -0.02, 0.22);
        g.add(mid);
      }

      // Alveolar Edema Fluid Volume rising from lung base
      const fluid = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.62, 1.15, 22), edemaMat);
      fluid.position.set(side * 0.04, -0.95, 0.04);
      g.add(fluid);
      return { group: g, fluid };
    }

    const rSide = buildLungSide(false);
    const lSide = buildLungSide(true);
    lungState.rightLungGroup = rSide.group;
    lungState.leftLungGroup = lSide.group;
    lungState.edemaRight = rSide.fluid;
    lungState.edemaLeft = lSide.fluid;
    rootGrp.add(rSide.group, lSide.group);

    // 3) Animated Dome Diaphragm beneath both lungs
    const diaMat = new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.55, metalness: 0.08, side: THREE.DoubleSide });
    const diaphragm = new THREE.Mesh(new THREE.SphereGeometry(1.78, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.34), diaMat);
    diaphragm.scale.set(1.05, 0.52, 0.74);
    diaphragm.position.set(0, -1.78, 0);
    lungState.diaphragm = diaphragm;
    rootGrp.add(diaphragm);

    // 4) Semi-translucent Procedural Ribcage & Sternum
    const ribGroup = new THREE.Group();
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.38, metalness: 0.15, transparent: true, opacity: 0.32 });
    const sternum = new THREE.Mesh(new THREE.BoxGeometry(0.24, 2.05, 0.09), ribMat);
    sternum.position.set(0, 0.02, 1.04);
    ribGroup.add(sternum);

    for (let r = 0; r < 6; r++) {
      const y = 0.85 - r * 0.36;
      const radX = 1.48 + Math.sin((r / 5) * Math.PI) * 0.46;
      const radZ = 0.88 + Math.sin((r / 5) * Math.PI) * 0.24;
      [-1, 1].forEach((side) => {
        const crv = new THREE.CatmullRomCurve3([
          new THREE.Vector3(0, y, -radZ * 0.95),
          new THREE.Vector3(side * radX, y - 0.14, 0),
          new THREE.Vector3(side * 0.12, y - 0.10, radZ)
        ]);
        const rib = new THREE.Mesh(new THREE.TubeGeometry(crv, 20, 0.042, 8, false), ribMat);
        ribGroup.add(rib);
      });
    }
    lungState.ribGroup = ribGroup;
    rootGrp.add(ribGroup);

    lungState.renderer = renderer;
    lungState.scene = scene;
    lungState.camera = camera;
    lungState.controls = controls;
    lungState.initialized = true;

    window.V45ThreeCore.registerScene('lung-3d', {
      pause: pauseLung3d,
      resume: resumeLung3d,
      setQuality: (nextCfg) => {
        if (!lungState.renderer) return;
        lungState.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, nextCfg.dpr || 1, 1.5));
        const hostEl = document.getElementById('v45Lung3dHost');
        if (hostEl) lungState.renderer.setSize(Math.max(280, hostEl.clientWidth), Math.max(280, hostEl.clientHeight), false);
      }
    });
    resumeLung3d();
  }

  function stepLung3d() {
    if (!lungState.running || !lungState.renderer || document.hidden) {
      lungState.running = false;
      return;
    }
    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.008, (now - lungState.lastTs) / 1000));
    lungState.lastTs = now;

    // Breath cycle driven directly by Ventilator RR!
    lungState.breathPhase = (lungState.breathPhase + dt * (lungState.rr / 60)) % 1;
    const u = lungState.breathPhase;
    // Inspiration 0..0.38, passive expiration 0.38..1.0
    const insp = u < 0.38
      ? Math.sin((u / 0.38) * (Math.PI / 2))
      : Math.exp(-(u - 0.38) * 4.5);

    const peepBase = 1.0 + (lungState.peep / 18) * 0.09;
    const vtAmp = ((lungState.vt - 250) / 500) * 0.14;
    const stiffness = 1 - (lungState.edema / 100) * 0.32;
    const s = peepBase + insp * vtAmp * stiffness;

    if (lungState.leftLungGroup && lungState.rightLungGroup) {
      lungState.leftLungGroup.scale.set(s, 1 + (s - 1) * 0.85, s);
      lungState.rightLungGroup.scale.set(s, 1 + (s - 1) * 0.85, s);
    }
    if (lungState.diaphragm) {
      lungState.diaphragm.position.y = -1.78 - insp * 0.24;
    }

    // Pulmonary Edema fluid level scales with edema% & decreases slightly with higher PEEP
    const effEdema = Math.max(0, (lungState.edema / 100) * (1 - (lungState.peep / 24) * 0.28));
    [lungState.edemaLeft, lungState.edemaRight].forEach((fl) => {
      if (!fl) return;
      fl.visible = effEdema > 0.03;
      const fh = Math.max(0.05, effEdema * 1.45);
      fl.scale.set(1, fh, 1);
      fl.position.y = -1.16 + fh * 0.56;
    });

    lungState.controls.update();
    lungState.renderer.render(lungState.scene, lungState.camera);
    lungState.frameHandle = window.V45ThreeCore.scheduleNextFrame(lungState.renderer, window.V45ThreeCore.isSoftwareGl, stepLung3d);
  }

  function resumeLung3d() {
    if (!lungState.initialized || lungState.running) return;
    if (window.V45ThreeCore) window.V45ThreeCore.claimActive('lung-3d');
    const hEl = document.getElementById('v45Lung3dHost');
    if (hEl && lungState.renderer) {
      const nw = Math.max(280, hEl.clientWidth);
      const nh = Math.max(280, hEl.clientHeight);
      lungState.camera.aspect = nw / nh;
      lungState.camera.updateProjectionMatrix();
      lungState.renderer.setSize(nw, nh, false);
    }
    lungState.running = true;
    lungState.lastTs = performance.now();
    stepLung3d();
    if (!lungState.waveTimer) {
      lungState.waveTimer = window.setInterval(drawVentWaveform, 55);
    }
  }

  function pauseLung3d() {
    lungState.running = false;
    if (lungState.waveTimer) { window.clearInterval(lungState.waveTimer); lungState.waveTimer = 0; }
    if (window.V45ThreeCore) {
      window.V45ThreeCore.cancelScheduledFrame(lungState.frameHandle);
      lungState.frameHandle = null;
      window.V45ThreeCore.releaseActive('lung-3d');
    }
  }

  window.V45Ccu3D = {
    open: () => {
      if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
        if (!window.V52Billing.requireFeature('spec_cardio_tools', 'بخش ۳D مانیتورینگ قلب و CCU')) return;
      }
      const specId = getActiveSpecialty().id;
      const bedCount = getConfiguredBedCount();
      if (!ccu3d.mounted || ccu3d.activeSpecId !== specId || ccu3d.lastBedCount !== bedCount) {
        if (ccu3d.mounted) disposeCcu3d();
        ccu3d.mounted = true;
        renderCcu3dShell();
      }
      initCcu3dScene();
    },
    pause: pauseCcu3d,
    setBedCount: (n) => {
      const clamped = setConfiguredBedCount(n);
      if (ccu3d.mounted) {
        disposeCcu3d();
        renderCcu3dShell();
        initCcu3dScene();
      }
      return clamped;
    },
    getSummary: () => {
      const beds = loadLiveCcuBeds();
      return { total: beds.length, critical: beds.filter((b) => b.risk === 'danger').length };
    }
  };

  window.V45Lung3D = {
    open: () => {
      if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
        if (!window.V52Billing.requireFeature('spec_cardio_tools', 'آزمایشگاه ۳D ریه و ونتیلاتور')) return;
      }
      if (!lungState.mounted) {
        lungState.mounted = true;
        renderLungShell();
      }
      initLung3dScene();
    },
    pause: pauseLung3d,
    getSummary: () => ({ mode: lungState.mode, edema: lungState.edema, peep: lungState.peep })
  };

  function preMount3dLabs() {
    mountTabSibling('ccu3d');
    mountTabSibling('lung3d');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preMount3dLabs);
  } else {
    preMount3dLabs();
  }
})();

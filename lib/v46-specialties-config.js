/* ============================================================================
 * Multi-Specialty Nursing Super-App v46 — Hub & Spoke Core Engine
 * - specialtiesConfig schema for 5 isolated nursing specialties:
 *     1. cardio  (قلب و آنژیوگرافی — Crimson, preserves 100% legacy cardiac data)
 *     2. icu     (مراقبت‌های ویژه ICU/CCU — Deep Teal)
 *     3. er      (اورژانس و تریاژ — Amber/Orange-Red)
 *     4. medsurg (داخلی و جراحی — Emerald/Blue)
 *     5. peds    (اطفال و نوزادان — Indigo/Purple)
 * - Namespaced localStorage engine (Zero-Loss legacy preservation for cardio)
 * - Android-style Specialty Launcher Hub with Pin-Default support
 * - Compact Top-Header Specialty Switcher Pill
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const LS_ACTIVE = 'V46_ACTIVE_SPECIALTY';
  const LS_PINNED = 'V46_PINNED_SPECIALTY';

  // Bespoke clinical SVG icons for the 5 specialties & new workspace modules
  const SPEC_ICONS = {
    cardio: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-heart-body" d="M19.5 12.6L12 20.2l-7.5-7.6a5.1 5.1 0 0 1 7.2-7.2l.3.3.3-.3a5.1 5.1 0 0 1 7.2 7.2z"/><path class="v41-ecg-line" d="M3.5 12h4.2l1.6-3.2L11.8 15l1.8-3.8 1.2 1.8h5.7"/></svg></span>',
    icu: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2.2"/><path d="M5.5 10h3l1.5-3.2 2 6.2 1.8-3h4.7"/><path d="M8 20h8M12 16v4"/></svg></span>',
    er: '<span class="v41-svg-ico v41-anim-bolt" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="13 2 4 13.5 11.2 13.5 10 22 20 10.5 12.8 10.5 13 2"/></svg></span>',
    medsurg: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><rect x="4" y="4" width="16" height="16" rx="3.5"/></svg></span>',
    peds: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="4.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/><path d="M12 2.2v1.6M7.2 4.3l1.1 1.1M16.8 4.3l-1.1 1.1"/></svg></span>',
    launcher: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="3" width="7.5" height="7.5" rx="2"/><rect x="3" y="13.5" width="7.5" height="7.5" rx="2"/><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="2"/></svg></span>',
    pin: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>',
    switchArrow: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>',
    vent: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v9"/><path d="M12 9c-1.8 0-3.2-1.8-4.8-1.5C4.8 8 3.5 11.4 3.5 15.2c0 2.6 1.2 4.3 3.4 4.3 2.1 0 3.3-1.4 3.8-3.2"/><path d="M12 9c1.8 0 3.2-1.8 4.8-1.5 2.4.5 3.7 3.9 3.7 7.7 0 2.6-1.2 4.3-3.4 4.3-2.1 0-3.3-1.4-3.8-3.2"/></svg></span>',
    vaso: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6.5" width="13.5" height="7.5" rx="2"/><path class="v41-plunger" d="M16.5 10.2h4.5M21 7.8v5"/><path d="M6.5 10.2h6M9.5 8.2v4"/><path class="v41-drop" d="M5 18.8c0 .9.7 1.5 1.5 1.5s1.5-.6 1.5-1.5S6.5 16.8 6.5 16.8 5 17.9 5 18.8z" fill="currentColor" stroke="none"/></svg></span>',
    scales: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="3.5" width="16" height="17" rx="2.5"/><path d="M8 9h8M8 13h5M8 17h6"/></svg></span>',
    bundle: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.5l7.5 3.6v5.4c0 5-3.2 8.8-7.5 10-4.3-1.2-7.5-5-7.5-10V6.1L12 2.5z"/><path class="v41-check-stroke" d="M8.8 12.2l2.2 2.3 4.4-4.6"/></svg></span>',
    triage: '<span class="v41-svg-ico v41-anim-bars" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l9 16H3L12 3z"/><line x1="12" y1="9.5" x2="12" y2="14"/><circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none"/></svg></span>',
    trauma: '<span class="v41-svg-ico v41-anim-alert" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="5.5" r="2.3"/><path d="M12 8.5v6.5M7 11h10M12 15l-3.2 5.5M12 15l3.2 5.5"/></svg></span>',
    io: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3s6 6.6 6 11a6 6 0 1 1-12 0c0-4.4 6-11 6-11z"/><path d="M9.5 15a2.5 2.5 0 0 0 5 0"/></svg></span>',
    wound: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="8" width="16" height="8" rx="4" transform="rotate(-35 12 12)"/><circle cx="10.5" cy="10.5" r="0.8" fill="currentColor"/><circle cx="13.5" cy="13.5" r="0.8" fill="currentColor"/></svg></span>',
    surg: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 5h14v14H5z" rx="2"/><path class="v41-check-stroke" d="M8.5 12.2l2.4 2.4 4.8-5"/></svg></span>',
    insulin: '<span class="v41-svg-ico v41-anim-scan" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M15.5 3.5l5 5M18 6l-9.5 9.5-3.5 1 1-3.5L15.5 3.5"/><path d="M10.5 8.5l2.5 2.5"/></svg></span>',
    dose: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 15.5l8.5-8.5a3.5 3.5 0 0 1 5 5L11 20.5a3.5 3.5 0 0 1-5-5z"/><path d="M10.2 11.2l4.6 4.6"/></svg></span>',
    vitals: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12h4l2-5 3 10 2.5-6 1.5 1h5"/></svg></span>',
    nicu: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg></span>',
    shift: '<span class="v41-svg-ico v41-anim-bars" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M7.5 10h9M7.5 14h6"/></svg></span>'
  };

  // ==========================================================================
  // 1. specialtiesConfig Schema (5 Distinct Hospital Nursing Specialties)
  // ==========================================================================
  const specialtiesConfig = {
    cardio: {
      id: 'cardio',
      prefix: 'cardio_',
      preserveLegacyKeys: true,
      nameFa: 'قلب و آنژیوگرافی',
      shortNameFa: 'قلب و CCU',
      enTitle: 'Cardiology & Cath Lab',
      taglineFa: 'پایش CCU، نوار ۱۲ لید، قلب سه‌بعدی و PCI، پمپ سرنگ و کد ۹۹',
      metaFa: 'قلب ۳D · PCI · نوار ۱۲ لید · Cath Lab',
      accent: '#e11d48',
      accent2: '#fb7185',
      accentRgb: '225, 29, 72',
      accentSoft: 'rgba(225, 29, 72, 0.16)',
      tone: 'rose',
      defaultBeds: 6,
      wardLabel3D: 'بخش مراقبت‌های ویژه قلب (CCU)',
      bedBlanketHex: 0xbe123c,
      accreditationFocusFa: 'سنجه‌های اختصاصی CCU، کت‌لب، آنتی‌کوآگولانت‌ها، ترالی احیا و مراقبت قبل/بعد آنژیوگرافی',
      bottomNav: [
        { id: 'home', label: 'خانه', icon: 'home' },
        { id: 'heart3d', label: 'قلب ۳D', icon: 'heart3d' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'interpret', label: 'مفسر AI', icon: 'interpret' },
        { id: 'chat', label: 'Gemini', icon: 'chat' },
        { id: 'sheet', label: 'بخش‌ها', icon: 'grid' }
      ]
    },
    icu: {
      id: 'icu',
      prefix: 'icu_',
      preserveLegacyKeys: false,
      nameFa: 'مراقبت‌های ویژه',
      shortNameFa: 'ICU / CCU',
      enTitle: 'Intensive Care Unit',
      taglineFa: 'ونتیلاتور و ABG، وازوپرسور (mcg/kg/min)، مقیاس RASS/CAM-ICU و باندل VAP/CLABSI',
      metaFa: 'Ventilator · ABG · RASS · VAP/CLABSI',
      accent: '#0d9488',
      accent2: '#2dd4bf',
      accentRgb: '13, 148, 136',
      accentSoft: 'rgba(13, 148, 136, 0.16)',
      tone: 'teal',
      defaultBeds: 12,
      wardLabel3D: 'بخش مراقبت‌های ویژه (ICU)',
      bedBlanketHex: 0x0f766e,
      accreditationFocusFa: 'سنجه‌های مراقبت ویژه ICU، پیشگیری از VAP و CLABSI، سدیشن و کنترل عفونت ونتیلاتور',
      bottomNav: [
        { id: 'home', label: 'خانه ICU', icon: 'home' },
        { id: 'icu-vent', label: 'ونتیلاتور', icon: 'vent' },
        { id: 'icu-vaso', label: 'وازوپرسور', icon: 'vaso' },
        { id: 'icu-scales', label: 'RASS/CAM', icon: 'scales' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    er: {
      id: 'er',
      prefix: 'er_',
      preserveLegacyKeys: false,
      nameFa: 'اورژانس و تریاژ',
      shortNameFa: 'اورژانس ER',
      enTitle: 'Emergency & Triage',
      taglineFa: 'تریاژ ۵ سطحی ESI، تایمر زنده کد احیا (Code Blue)، تروما ABCDE و سوختگی قانون ۹ها',
      metaFa: 'ESI 1-5 · Code Blue · Trauma · Burns',
      accent: '#ea580c',
      accent2: '#fb923c',
      accentRgb: '234, 88, 12',
      accentSoft: 'rgba(234, 88, 12, 0.16)',
      tone: 'amber',
      defaultBeds: 16,
      wardLabel3D: 'بخش اورژانس و احیا (ER)',
      bedBlanketHex: 0xc2410c,
      accreditationFocusFa: 'سنجه‌های تریاژ ۵ سطحی ESI، زمان طلایی احیا، مدیریت حوادث و تعیین تکلیف زیر ۶ ساعت',
      bottomNav: [
        { id: 'home', label: 'خانه ER', icon: 'home' },
        { id: 'er-triage', label: 'تریاژ ESI', icon: 'triage' },
        { id: 'er-code', label: 'کد احیا', icon: 'code99' },
        { id: 'er-trauma', label: 'تروما ۹ها', icon: 'trauma' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    medsurg: {
      id: 'medsurg',
      prefix: 'medsurg_',
      preserveLegacyKeys: false,
      nameFa: 'داخلی و جراحی',
      shortNameFa: 'داخلی-جراحی',
      enTitle: 'Medical-Surgical Ward',
      taglineFa: 'تعادل مایعات I&O، زخم/درن و مقیاس Braden، ایمنی قبل/بعد جراحی و انسولین Sliding Scale',
      metaFa: 'Fluid I&O · Braden · Pre/Post-Op · Insulin',
      accent: '#0284c7',
      accent2: '#38bdf8',
      accentRgb: '2, 132, 199',
      accentSoft: 'rgba(2, 132, 199, 0.16)',
      tone: 'cyan',
      defaultBeds: 20,
      wardLabel3D: 'بخش بستری داخلی و جراحی',
      bedBlanketHex: 0x0369a1,
      accreditationFocusFa: 'سنجه‌های ایمنی جراحی WHO، پیشگیری از زخم بستر (Braden) و سقوط (Morse)، و کنترل قند خون',
      bottomNav: [
        { id: 'home', label: 'خانه بخش', icon: 'home' },
        { id: 'ms-io', label: 'تعادل I&O', icon: 'io' },
        { id: 'ms-wound', label: 'زخم/Braden', icon: 'wound' },
        { id: 'ms-surg', label: 'جراحی', icon: 'surg' },
        { id: 'ms-insulin', label: 'انسولین', icon: 'insulin' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    peds: {
      id: 'peds',
      prefix: 'peds_',
      preserveLegacyKeys: false,
      nameFa: 'اطفال و نوزادان',
      shortNameFa: 'اطفال / NICU',
      enTitle: 'Pediatrics & NICU',
      taglineFa: 'محاسبه دوز بر اساس وزن (mg/kg)، مرجع علائم حیاتی سنی، فتوتراپی/بیلی‌روبین و مقیاس درد FLACC',
      metaFa: 'mg/kg · Age Vitals · Bili/Photo · FLACC',
      accent: '#7c3aed',
      accent2: '#a78bfa',
      accentRgb: '124, 58, 237',
      accentSoft: 'rgba(124, 58, 237, 0.16)',
      tone: 'violet',
      defaultBeds: 10,
      wardLabel3D: 'بخش اطفال و مراقبت نوزادان (NICU)',
      bedBlanketHex: 0x6d28d9,
      accreditationFocusFa: 'سنجه‌های ایمنی دارویی مبتنی بر وزن اطفال، پیشگیری از خطای نوزادان، فتوتراپی و حقوق کودک',
      bottomNav: [
        { id: 'home', label: 'خانه اطفال', icon: 'home' },
        { id: 'peds-dose', label: 'دوز mg/kg', icon: 'dose' },
        { id: 'peds-vitals', label: 'علائم سنی', icon: 'vitals' },
        { id: 'peds-nicu', label: 'بیلی/FLACC', icon: 'nicu' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    }
  };

  const SPECIALTY_ORDER = ['cardio', 'icu', 'er', 'medsurg', 'peds'];

  // ==========================================================================
  // 2. Namespaced Storage Isolation Layer (Zero-Loss for Cardiology Legacy)
  // ==========================================================================
  const LEGACY_CARDIO_KEY_MAP = {
    ward_beds: 'V37_WARD_BEDS',
    reports: 'HEART_WARD_FINAL_DB_V2',
    errors: 'CARDIAC_ERROR_BRIDGE_FEED_V11',
    accreditation: 'V44_ACCREDITATION_STATE_V1'
  };

  function resolveKey(specId, logicalKey) {
    const id = specialtiesConfig[specId] ? specId : getActiveId();
    const spec = specialtiesConfig[id];
    if (spec.preserveLegacyKeys && LEGACY_CARDIO_KEY_MAP[logicalKey]) {
      return LEGACY_CARDIO_KEY_MAP[logicalKey];
    }
    return spec.prefix + logicalKey;
  }

  function storeGet(logicalKey, fallback, specId) {
    try {
      const k = resolveKey(specId || getActiveId(), logicalKey);
      const raw = localStorage.getItem(k);
      if (raw === null || raw === undefined) return fallback;
      if (Core && Core.safeJsonParse) return Core.safeJsonParse(raw, fallback);
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function storeSet(logicalKey, value, specId) {
    try {
      const k = resolveKey(specId || getActiveId(), logicalKey);
      localStorage.setItem(k, typeof value === 'string' ? value : JSON.stringify(value));
    } catch (e) {}
  }

  function getWardBedCount(specId) {
    const id = specialtiesConfig[specId] ? specId : getActiveId();
    const saved = Number(storeGet('ward_bed_count', 0, id));
    if (Number.isFinite(saved) && saved >= 1 && saved <= 30) return Math.round(saved);
    const liveBeds = storeGet('ward_beds', [], id);
    if (Array.isArray(liveBeds) && liveBeds.length >= 1 && liveBeds.length <= 30) return liveBeds.length;
    return specialtiesConfig[id].defaultBeds;
  }

  function setWardBedCount(count, specId) {
    const id = specialtiesConfig[specId] ? specId : getActiveId();
    const clamped = Math.max(1, Math.min(30, Math.round(Number(count) || 6)));
    storeSet('ward_bed_count', clamped, id);
    return clamped;
  }

  // ==========================================================================
  // 3. Active Specialty State, Pin-Default & Theme Accent Application
  // ==========================================================================
  let activeId = (() => {
    try {
      const pinned = localStorage.getItem(LS_PINNED);
      if (pinned && specialtiesConfig[pinned]) return pinned;
      const saved = localStorage.getItem(LS_ACTIVE);
      if (saved && specialtiesConfig[saved]) return saved;
    } catch (e) {}
    return 'cardio';
  })();

  let launcherOpen = false;
  const listeners = [];

  function getActiveId() {
    return activeId;
  }

  function getActive() {
    return specialtiesConfig[activeId] || specialtiesConfig.cardio;
  }

  function getPinnedId() {
    try {
      const p = localStorage.getItem(LS_PINNED);
      return (p && specialtiesConfig[p]) ? p : '';
    } catch (e) {
      return '';
    }
  }

  function setPinnedId(specId) {
    try {
      if (!specId || !specialtiesConfig[specId]) {
        localStorage.removeItem(LS_PINNED);
      } else {
        localStorage.setItem(LS_PINNED, specId);
      }
    } catch (e) {}
    if (launcherOpen) renderLauncherHub();
  }

  function applySpecialtyAccent(spec) {
    const root = document.documentElement;
    root.setAttribute('data-v46-specialty', spec.id);
    root.style.setProperty('--v46-accent', spec.accent);
    root.style.setProperty('--v46-accent-2', spec.accent2);
    root.style.setProperty('--v46-accent-rgb', spec.accentRgb);
    root.style.setProperty('--v46-accent-soft', spec.accentSoft);

    // Update top-header title & switcher pill cleanly
    const hdrTitle = document.querySelector('header h1');
    if (hdrTitle) {
      let mainTxt = hdrTitle.querySelector('.v46-hdr-title-txt');
      if (!mainTxt) {
        const sm = hdrTitle.querySelector('small');
        hdrTitle.innerHTML = '<span class="v46-hdr-title-txt">' + esc(spec.nameFa) + '</span> <small>' + (sm ? esc(sm.textContent) : 'v46') + '</small>';
      } else {
        mainTxt.textContent = spec.nameFa;
      }
    }
    updateHeaderSwitcherBtn();
    updateSharedCoreContextBanner();
  }

  function mountHeaderSwitcherBtn() {
    const hdr = document.querySelector('header');
    if (!hdr) return;
    let btn = document.getElementById('v46SpecSwitcherBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v46SpecSwitcherBtn';
      btn.className = 'v46-switcher-btn';
      btn.title = 'تغییر بخش / بازگشت به لانچر ۵ تخصص';
      btn.onclick = () => {
        if (launcherOpen) closeLauncher();
        else openLauncher();
      };
      const backBtn = document.getElementById('v41HdrBackBtn');
      if (backBtn && backBtn.parentNode === hdr) {
        hdr.insertBefore(btn, backBtn.nextSibling);
      } else {
        hdr.insertBefore(btn, hdr.firstChild);
      }
    }
    updateHeaderSwitcherBtn();
  }

  function updateHeaderSwitcherBtn() {
    const btn = document.getElementById('v46SpecSwitcherBtn');
    if (!btn) return;
    const spec = getActive();
    btn.innerHTML = '<span class="v46-sw-ico">' + (SPEC_ICONS[spec.id] || SPEC_ICONS.launcher) + '</span>'
      + '<span class="v46-sw-lbl">' + esc(launcherOpen ? 'لانچر بخش‌ها' : spec.shortNameFa) + '</span>'
      + '<span class="v46-sw-chev">' + SPEC_ICONS.switchArrow + '</span>';
    btn.setAttribute('aria-expanded', launcherOpen ? 'true' : 'false');
  }

  // Context banner inside Shared Core tabs so non-cardio wards clearly see active scope
  function updateSharedCoreContextBanner() {
    const spec = getActive();
    const sharedTabs = ['tab-report', 'tab-errors', 'tab-accreditation', 'tab-chat'];
    sharedTabs.forEach((tid) => {
      const container = document.getElementById(tid);
      if (!container) return;
      let banner = container.querySelector('.v46-shared-scope-bar');
      if (!banner) {
        banner = document.createElement('div');
        banner.className = 'v46-shared-scope-bar';
        container.insertBefore(banner, container.firstChild);
      }
      if (spec.id === 'cardio') {
        banner.style.display = 'none';
        return;
      }
      banner.style.display = 'flex';
      const extraHint = tid === 'tab-accreditation'
        ? spec.accreditationFocusFa
        : ('تمامی ثبت‌ها و خروجی‌های این صفحه در فضای بخش «' + spec.nameFa + '» اعمال می‌شود.');
      banner.innerHTML = ''
        + '<div class="v46-scope-main">'
        + '  <span class="v46-scope-ico">' + SPEC_ICONS[spec.id] + '</span>'
        + '  <div>'
        + '    <strong>حالت فعال: ' + esc(spec.nameFa) + ' (' + esc(spec.enTitle) + ')</strong>'
        + '    <div class="v46-scope-sub">' + esc(extraHint) + '</div>'
        + '  </div>'
        + '</div>'
        + '<button type="button" class="v46-scope-btn" data-v46-open-launcher="1">تغییر بخش</button>';
      const sw = banner.querySelector('[data-v46-open-launcher]');
      if (sw) sw.onclick = () => openLauncher();
    });
  }

  function setActive(specId, opts) {
    const options = opts || {};
    if (!specialtiesConfig[specId]) return;
    const prevId = activeId;
    activeId = specId;
    try { localStorage.setItem(LS_ACTIVE, specId); } catch (e) {}

    // Pause heavy 3D / live timers from previous specialty for APK WebView speed
    if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') {
      try { window.V42Heart.closeStudio(true); } catch (e) {}
    }
    if (window.V45Code99 && typeof window.V45Code99.pause === 'function') {
      try { window.V45Code99.pause(); } catch (e) {}
    }
    if (window.V45Pump && typeof window.V45Pump.pause === 'function') {
      try { window.V45Pump.pause(); } catch (e) {}
    }
    if (window.V45Ccu3D && typeof window.V45Ccu3D.pause === 'function') {
      try { window.V45Ccu3D.pause(); } catch (e) {}
    }
    if (window.V45Lung3D && typeof window.V45Lung3D.pause === 'function') {
      try { window.V45Lung3D.pause(); } catch (e) {}
    }
    if (window.V46Workspaces && typeof window.V46Workspaces.pauseAll === 'function') {
      try { window.V46Workspaces.pauseAll(); } catch (e) {}
    }

    const spec = getActive();
    applySpecialtyAccent(spec);
    if (spec.id !== 'cardio') {
      const strayHeart = document.getElementById('v42HeartWidgetCard');
      if (strayHeart && strayHeart.parentNode) strayHeart.parentNode.removeChild(strayHeart);
    }

    if (options.closeLauncher !== false) {
      closeLauncher(true);
    }

    listeners.forEach((cb) => {
      try { cb(spec, prevId); } catch (e) {}
    });

    if (!options.stayOnCurrentView && window.V41 && typeof window.V41.openHome === 'function') {
      window.V41.openHome();
    }
    if (window.V41 && typeof window.V41.rebuildNavigation === 'function') {
      window.V41.rebuildNavigation();
    }
    if (window.V45ThreeCore && typeof window.V45ThreeCore.syncHomeAmbient === 'function') {
      window.V45ThreeCore.syncHomeAmbient();
    }

    if (!options.silent) {
      const msg = 'بخش «' + spec.nameFa + '» فعال شد';
      if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
      else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
    }
  }

  // ==========================================================================
  // 4. Specialty Launcher Hub (Android-Style Tile Grid Entry Screen)
  // ==========================================================================
  function getSpecialtyStats(specId) {
    const beds = storeGet('ward_beds', [], specId);
    const liveCount = Array.isArray(beds) ? beds.length : 0;
    const configuredBeds = getWardBedCount(specId);
    const critCount = Array.isArray(beds)
      ? beds.filter((b) => Number(b.news2) >= 5 || b.risk === 'danger' || b.st === 'crit' || b.st === 'بحرانی').length
      : 0;
    return { liveCount, configuredBeds, critCount };
  }

  function getJalaliNow() {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) {
      return '';
    }
  }

  function renderLauncherHub() {
    let hub = document.getElementById('v46LauncherHub');
    if (!hub) {
      hub = document.createElement('section');
      hub.id = 'v46LauncherHub';
      hub.setAttribute('aria-label', 'لانچر انتخاب بخش تخصصی پرستاری');
      const hdr = document.querySelector('header');
      if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(hub, hdr.nextSibling);
      else document.body.insertBefore(hub, document.body.firstChild);
    }

    const pinned = getPinnedId();
    const nowTime = new Date().toTimeString().slice(0, 5);
    const dateFa = getJalaliNow();

    const cardsHtml = SPECIALTY_ORDER.map((id) => {
      const sp = specialtiesConfig[id];
      const st = getSpecialtyStats(id);
      const isPinned = pinned === id;
      const isActive = activeId === id;
      return ''
        + '<article class="v46-spec-tile' + (isActive ? ' is-current' : '') + '" style="--sp-accent:' + sp.accent + ';--sp-accent-2:' + sp.accent2 + ';--sp-rgb:' + sp.accentRgb + ';" data-v46-launch="' + id + '">'
        + '  <div class="v46-tile-head">'
        + '    <div class="v46-tile-ico-box">' + SPEC_ICONS[id] + '</div>'
        + '    <div class="v46-tile-actions">'
        + '      <button type="button" class="v46-pin-btn' + (isPinned ? ' is-pinned' : '') + '" data-v46-pin="' + id + '" title="' + (isPinned ? 'لغو پین بخش پیش‌فرض' : 'پین به عنوان بخش پیش‌فرض ورود') + '" aria-pressed="' + (isPinned ? 'true' : 'false') + '">'
        +          SPEC_ICONS.pin
        + '        <span>' + (isPinned ? 'پیش‌فرض' : 'پین') + '</span>'
        + '      </button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-tile-body">'
        + '    <div class="v46-tile-kicker">' + esc(sp.enTitle) + '</div>'
        + '    <h3 class="v46-tile-title">' + esc(sp.nameFa) + '</h3>'
        + '    <p class="v46-tile-desc">' + esc(sp.taglineFa) + '</p>'
        + '  </div>'
    + '  <div class="v46-tile-foot">'
    + '    <div class="v46-tile-meta">'
    + '      <span>ظرفیت سه‌بعدی: <b class="v41-num">' + st.configuredBeds + '</b> تخت</span>'
    + '      <span aria-hidden="true">·</span>'
    + '      <span>' + (st.liveCount ? (st.liveCount + ' بیمار ثبت‌شده') : esc(sp.metaFa.split('·')[0].trim())) + '</span>'
    + (st.critCount > 0 ? '<span aria-hidden="true">·</span><span style="color:#f43f5e;font-weight:800;">' + st.critCount + ' بحرانی</span>' : '')
    + '    </div>'
        + '    <span class="v46-tile-enter">ورود به بخش ←</span>'
        + '  </div>'
        + '</article>';
    }).join('');

    hub.innerHTML = ''
      + '<div class="v46-launcher-inner">'
      + '  <div class="v46-launcher-hero">'
      + '    <div class="v46-launcher-meta v41-num">'
      + '      <span>سوپراپ چندتخصصی پرستاری</span>'
      + (dateFa ? '<span aria-hidden="true">·</span><span>' + esc(dateFa) + '</span>' : '')
      + '      <span aria-hidden="true">·</span>'
      + '      <span>' + esc(nowTime) + '</span>'
      + '    </div>'
      + '    <h2 class="v46-launcher-title">بخش بالینی خود را انتخاب کنید</h2>'
      + '    <p class="v46-launcher-sub">هر تخصص با ابزارهای بالینی اختصاصی، نوار ناوبری ایزوله، ذخیره‌سازی جداگانه و نقشه سه‌بعدی ۱ تا ۳۰ تخت اجرا می‌شود. برای ورود مستقیم در مراجعات بعدی، بخش خود را پین کنید.</p>'
      + '  </div>'
      + '  <div class="v46-launcher-grid">' + cardsHtml + '</div>'
      + '  <div class="v46-launcher-quickbar">'
      + '    <button type="button" class="v46-quick-btn" id="v46LaunchCloudBtn">فضای ابری فایربیس و اتاق بخش</button>'
      + '    <button type="button" class="v46-quick-btn" id="v46LaunchSettingsBtn">تنظیمات کلی، ۴ تم و کیفیت ۳D</button>'
      + '    <button type="button" class="v46-quick-btn" id="v46LaunchContinueBtn">ادامه در بخش فعال (' + esc(getActive().shortNameFa) + ')</button>'
      + '  </div>'
      + '</div>';

    // Bind tile clicks (excluding pin button)
    hub.querySelectorAll('[data-v46-launch]').forEach((card) => {
      card.onclick = (ev) => {
        if (ev.target && ev.target.closest && ev.target.closest('[data-v46-pin]')) return;
        const id = card.getAttribute('data-v46-launch');
        setActive(id, { closeLauncher: true });
      };
    });

    hub.querySelectorAll('[data-v46-pin]').forEach((btn) => {
      btn.onclick = (ev) => {
        ev.stopPropagation();
        const id = btn.getAttribute('data-v46-pin');
        const nextPin = getPinnedId() === id ? '' : id;
        setPinnedId(nextPin);
        const msg = nextPin
          ? ('بخش «' + specialtiesConfig[nextPin].nameFa + '» به‌عنوان بخش پیش‌فرض ورود پین شد')
          : 'پین بخش پیش‌فرض برداشته شد (نمایش لانچر در ورود)';
        if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
      };
    });

    const cloudBtn = document.getElementById('v46LaunchCloudBtn');
    if (cloudBtn) {
      cloudBtn.onclick = () => {
        if (window.V42Cloud && typeof window.V42Cloud.openModal === 'function') window.V42Cloud.openModal();
      };
    }
    const setBtn = document.getElementById('v46LaunchSettingsBtn');
    if (setBtn) {
      setBtn.onclick = () => {
        closeLauncher(true);
        if (typeof window.switchTab === 'function') window.switchTab('settings');
      };
    }
    const contBtn = document.getElementById('v46LaunchContinueBtn');
    if (contBtn) {
      contBtn.onclick = () => {
        setActive(getActiveId(), { closeLauncher: true, silent: true });
      };
    }
  }

  function openLauncher() {
    if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') {
      try { window.V42Heart.closeStudio(true); } catch (e) {}
    }
    if (window.V45Code99 && typeof window.V45Code99.pause === 'function') {
      try { window.V45Code99.pause(); } catch (e) {}
    }
    if (window.V45Pump && typeof window.V45Pump.pause === 'function') {
      try { window.V45Pump.pause(); } catch (e) {}
    }
    if (window.V45Ccu3D && typeof window.V45Ccu3D.pause === 'function') {
      try { window.V45Ccu3D.pause(); } catch (e) {}
    }
    if (window.V45Lung3D && typeof window.V45Lung3D.pause === 'function') {
      try { window.V45Lung3D.pause(); } catch (e) {}
    }
    if (window.V46Workspaces && typeof window.V46Workspaces.pauseAll === 'function') {
      try { window.V46Workspaces.pauseAll(); } catch (e) {}
    }

    launcherOpen = true;
    renderLauncherHub();
    document.body.classList.add('v46-launcher-active');
    updateHeaderSwitcherBtn();
    if (window.V45ThreeCore && typeof window.V45ThreeCore.syncHomeAmbient === 'function') {
      window.V45ThreeCore.syncHomeAmbient();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function closeLauncher(silent) {
    launcherOpen = false;
    document.body.classList.remove('v46-launcher-active');
    updateHeaderSwitcherBtn();
    if (window.V45ThreeCore && typeof window.V45ThreeCore.syncHomeAmbient === 'function') {
      window.V45ThreeCore.syncHomeAmbient();
    }
    if (!silent && window.V41 && typeof window.V41.openHome === 'function') {
      window.V41.openHome();
    }
  }

  function boot() {
    mountHeaderSwitcherBtn();
    applySpecialtyAccent(getActive());
    // Entry behavior: show Launcher Hub on startup unless user pinned a default specialty
    const pinned = getPinnedId();
    if (!pinned) {
      window.setTimeout(() => { openLauncher(); }, 90);
    } else {
      window.setTimeout(() => {
        applySpecialtyAccent(getActive());
        if (window.V41 && typeof window.V41.rebuildNavigation === 'function') {
          window.V41.rebuildNavigation();
        }
      }, 120);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  window.V46Specialties = {
    version: '46',
    config: specialtiesConfig,
    order: SPECIALTY_ORDER,
    icons: SPEC_ICONS,
    getActiveId,
    getActive,
    setActive,
    getPinnedId,
    setPinnedId,
    isLauncherOpen: () => launcherOpen,
    openLauncher,
    closeLauncher,
    renderLauncherHub,
    updateSharedCoreContextBanner,
    mountHeaderSwitcherBtn,
    onChange: (cb) => { if (typeof cb === 'function') listeners.push(cb); },
    store: {
      resolveKey,
      get: storeGet,
      set: storeSet,
      getWardBedCount,
      setWardBedCount
    }
  };
})();

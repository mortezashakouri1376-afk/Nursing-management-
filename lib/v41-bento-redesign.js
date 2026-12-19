/* ============================================================================
 * Cardiac Nursing System v41 — Bento Fluent Motion Controller
 * - Bento Home Hub for all 14 clinical sections (zero feature loss)
 * - 14 Bespoke Animated Clinical SVG Icons
 * - 4 Complete Themes (clinical-night, pearl-light, cardiac-emerald, oled-night)
 * - Generous Font Scale & Motion Intensity Controls
 * - Contextual Back-to-Home Header + 5-Anchor Fluent Thumb Dock + All-14 Sheet
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  if (!Core) return;
  const esc = Core.escHtml;

  const LS = {
    THEME_V41: 'V41_THEME_ID',
    THEME_V12: 'CARDIAC_APP_THEME_V12',
    SCALE: 'V41_FONT_SCALE',
    MOTION: 'V41_MOTION_LEVEL',
    BEDS: 'V37_WARD_BEDS',
    REPORTS: 'HEART_WARD_FINAL_DB_V2',
    INT_HIST: 'CARDIAC_INTERPRET_HISTORY_V23',
    ERR_FEED: 'CARDIAC_ERROR_BRIDGE_FEED_V11',
    PROCS: 'CARDIAC_REPORT_PENDING_PROCS_V16'
  };

  function lsGet(k, fallback) {
    try { return Core.safeJsonParse(localStorage.getItem(k), fallback); } catch (e) { return fallback; }
  }
  function lsSet(k, v) {
    try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (e) {}
  }
  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }

  // --------------------------------------------------------------------------
  // 1. 4 Flagship Themes (Full Contrast-Paired Suite)
  // --------------------------------------------------------------------------
  const V41_THEMES = [
    {
      id: 'clinical-night',
      name: 'شب کلینیکال',
      desc: 'شیشه‌ای سرمه‌ای-زمردی مدرن (پیشنهادی)',
      preview: 'linear-gradient(135deg, #070d19 38%, #10b981 74%, #38bdf8 100%)',
      isLight: false,
      themeColor: '#070d19',
      v12Alias: 'sapphire-clinical'
    },
    {
      id: 'pearl-light',
      name: 'روز مرواریدی',
      desc: 'روشن، تمیز و بسیار خوانا برای شیفت روز',
      preview: 'linear-gradient(135deg, #f8fafc 42%, #0d9488 78%, #0284c7 100%)',
      isLight: true,
      themeColor: '#eef3f9',
      v12Alias: 'pearl-light'
    },
    {
      id: 'cardiac-emerald',
      name: 'زمردی قلب',
      desc: 'طیف زمردی عمیق اختصاصی مراقبت‌های قلبی',
      preview: 'linear-gradient(135deg, #041311 36%, #14b8a6 74%, #34d399 100%)',
      isLight: false,
      themeColor: '#041311',
      v12Alias: 'emerald-crystal'
    },
    {
      id: 'oled-night',
      name: 'شب OLED',
      desc: 'مشکی خالص کم‌مصرف با نور کنترل‌شده شیفت شب',
      preview: 'linear-gradient(135deg, #000000 50%, #0f172a 78%, #22c55e 100%)',
      isLight: false,
      themeColor: '#000000',
      v12Alias: 'classic-dark'
    }
  ];

  function resolveInitialTheme() {
    const saved = localStorage.getItem(LS.THEME_V41);
    if (saved && V41_THEMES.some((t) => t.id === saved)) return saved;
    const v12 = localStorage.getItem(LS.THEME_V12);
    if (v12 === 'pearl-light') return 'pearl-light';
    if (v12 === 'emerald-crystal') return 'cardiac-emerald';
    if (v12 === 'classic-dark') return 'oled-night';
    return 'clinical-night';
  }

  function applyV41Theme(themeId, silent) {
    const theme = V41_THEMES.find((t) => t.id === themeId) || V41_THEMES[0];
    const root = document.documentElement;
    root.setAttribute('data-v41-theme', theme.id);
    root.setAttribute('data-v12-theme', theme.v12Alias);
    root.setAttribute('data-theme', theme.isLight ? 'light' : 'dark');
    if (document.body) document.body.classList.toggle('light-mode', theme.isLight);
    const metaTc = document.querySelector('meta[name="theme-color"]');
    if (metaTc) metaTc.setAttribute('content', theme.themeColor);

    lsSet(LS.THEME_V41, theme.id);
    lsSet(LS.THEME_V12, theme.v12Alias);
    lsSet('NURSING_THEME', theme.isLight ? 'light' : 'dark');
    lsSet('v9-theme', theme.isLight ? 'light' : 'dark');

    syncThemePickerCards(theme.id);
    try {
      const spFrame = document.getElementById('shiftPlannerFrame');
      if (spFrame && spFrame.contentWindow) {
        spFrame.contentWindow.postMessage({
          type: 'CARDIAC_SYNC_THEME',
          source: 'cardiac_app',
          theme: theme.isLight ? 'light' : 'dark',
          v41Theme: theme.id
        }, window.location.origin);
      }
    } catch (e) {}
    if (!silent) toast('تم «' + theme.name + '» فعال شد');
  }

  function syncThemePickerCards(activeId) {
    ['v12ThemeOptions', 'v12SettingsThemes', 'v41SettingsThemeGrid'].forEach((cid) => {
      const box = document.getElementById(cid);
      if (!box) return;
      const isGrid = cid === 'v41SettingsThemeGrid';
      box.innerHTML = V41_THEMES.map((t) => {
        const act = t.id === activeId;
        if (isGrid) {
          return '<button type="button" class="v41-theme-card' + (act ? ' active' : '') + '" data-v41-set-theme="' + t.id + '">'
            + '<div class="v41-theme-preview" style="background:' + t.preview + ';"></div>'
            + '<div style="font-weight:800;font-size:13.5px;">' + esc(t.name) + (act ? ' ✓' : '') + '</div>'
            + '<div style="font-size:11.5px;color:var(--v41-muted);">' + esc(t.desc) + '</div>'
            + '</button>';
        }
        return '<button type="button" class="v12-tm-item' + (act ? ' active' : '') + '" data-v41-set-theme="' + t.id + '">'
          + '<span class="v12-tm-swatch" style="background:' + t.preview + ';"></span>'
          + '<span class="v12-tm-info"><b>' + esc(t.name) + (act ? ' ✓' : '') + '</b><span>' + esc(t.desc) + '</span></span>'
          + '</button>';
      }).join('');

      box.querySelectorAll('[data-v41-set-theme]').forEach((btn) => {
        btn.onclick = () => {
          applyV41Theme(btn.getAttribute('data-v41-set-theme'));
          if (typeof window.v12CloseThemeMenu === 'function') {
            try { window.v12CloseThemeMenu(); } catch (e) {}
          }
        };
      });
    });
  }

  function applyScaleAndMotion() {
    const scale = localStorage.getItem(LS.SCALE) || 'md';
    const motion = localStorage.getItem(LS.MOTION) || 'lively';
    document.documentElement.setAttribute('data-v41-scale', scale);
    document.body.classList.remove('v41-motion-calm', 'v41-motion-low');
    if (motion === 'calm') document.body.classList.add('v41-motion-calm');
    if (motion === 'low') {
      document.body.classList.add('v41-motion-low');
      document.body.classList.add('v40-reduced-motion');
    } else {
      document.body.classList.remove('v40-reduced-motion');
    }
  }

  function getGfxQualityMode() {
    const saved = localStorage.getItem('V45_GFX_QUALITY');
    return saved === 'cinematic' || saved === 'lite' ? saved : 'auto';
  }

  function mountThemeMenuQualityControl() {
    const themeOptions = document.getElementById('v12ThemeOptions');
    if (!themeOptions || document.getElementById('v12GfxQualityControl')) return;
    const control = document.createElement('div');
    control.id = 'v12GfxQualityControl';
    control.className = 'v12-tm-quality';
    control.innerHTML = ''
      + '<label for="v12GfxQualitySel">کیفیت گرافیک</label>'
      + '<select id="v12GfxQualitySel" data-v45-quality-select>'
      + '  <option value="cinematic">گرافیکی — جزئیات بیشتر</option>'
      + '  <option value="auto">متعادل — پیشنهادی</option>'
      + '  <option value="lite">سبک — مصرف کمتر</option>'
      + '</select>'
      + '<small>این انتخاب برای صحنه‌های سه‌بعدی و جلوه‌های نمایشی اعمال می‌شود.</small>';
    themeOptions.parentNode.insertBefore(control, themeOptions.nextSibling);
  }

  function bindGfxQualityControls() {
    const mode = getGfxQualityMode();
    document.querySelectorAll('[data-v45-quality-select]').forEach((select) => {
      select.value = mode;
      select.onchange = () => {
        const nextMode = select.value;
        if (window.V45ThreeCore && typeof window.V45ThreeCore.setQualityMode === 'function') {
          window.V45ThreeCore.setQualityMode(nextMode);
        } else {
          lsSet('V45_GFX_QUALITY', nextMode);
        }
        toast('کیفیت گرافیک ذخیره شد');
      };
    });
  }

  // --------------------------------------------------------------------------
  // 2. 14 Bespoke Animated Clinical SVG Icons (Zero Static Emojis!)
  // --------------------------------------------------------------------------
  const V41_ICONS = {
    home: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="5" rx="2"/><rect x="13" y="10" width="8" height="11" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/></svg></span>',
    grid: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2.2"/><circle cx="12" cy="6" r="2.2"/><circle cx="18" cy="6" r="2.2"/><circle cx="6" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="18" cy="12" r="2.2"/><circle cx="6" cy="18" r="2.2"/><circle cx="12" cy="18" r="2.2"/><circle cx="18" cy="18" r="2.2"/></svg></span>',
    back: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M13 6l6 6-6 6"/></svg>',
    heart3d: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-heart-body" d="M19.5 12.6L12 20.2l-7.5-7.6a5.1 5.1 0 0 1 7.2-7.2l.3.3.3-.3a5.1 5.1 0 0 1 7.2 7.2z"/><path d="M12 6.8v11.2" stroke-dasharray="2 2" opacity="0.7"/><circle cx="12" cy="11.8" r="2.2"/></svg></span>',
    new: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-heart-body" d="M19.5 12.6L12 20.2l-7.5-7.6a5.1 5.1 0 0 1 7.2-7.2l.3.3.3-.3a5.1 5.1 0 0 1 7.2 7.2z"/><path class="v41-ecg-line" d="M3.5 12h4.2l1.6-3.2L11.8 15l1.8-3.8 1.2 1.8h5.7"/></svg></span>',
    chat: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-star-main" d="M11 3l2.1 5.7L18.8 11l-5.7 2.2L11 19l-2.1-5.8L3.2 11l5.7-2.3L11 3z"/><path class="v41-star-sub" d="M19 3l.8 2.1L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.9L19 3z"/></svg></span>',
    voice: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="9" width="2.4" height="6" rx="1.2" fill="currentColor" stroke="none"/><rect x="8.6" y="5" width="2.4" height="14" rx="1.2" fill="currentColor" stroke="none"/><rect x="13.2" y="7" width="2.4" height="10" rx="1.2" fill="currentColor" stroke="none"/><rect x="17.8" y="9" width="2.4" height="6" rx="1.2" fill="currentColor" stroke="none"/></svg></span>',
    interpret: '<span class="v41-svg-ico v41-anim-scan" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 3h6"/><path d="M10 3v6.2L5.3 18a2 2 0 0 0 1.7 3h10a2 2 0 0 0 1.7-3L14 9.2V3"/><line class="v41-scan-beam" x1="5" y1="14" x2="19" y2="14" stroke-width="2.2"/></svg></span>',
    report: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="17" rx="2.5"/><path d="M9 4.5V3h6v1.5"/><path class="v41-check-stroke" d="M8.5 13l2.4 2.4L16 10.2"/></svg></span>',
    calc: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-plunger" d="M15 4l5 5M17.5 6.5l-2 2"/><path d="M14.5 7.5l2 2L9 17l-3.5 1 1-3.5 8-7z"/><path class="v41-drop" d="M5 19.5c0 .9.7 1.5 1.5 1.5S8 20.4 8 19.5 6.5 17.5 6.5 17.5 5 18.6 5 19.5z" fill="currentColor" stroke="none"/></svg></span>',
    meds: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-shield-pulse" d="M12 2.5l7.5 3.8v5.5c0 5-3.2 8.7-7.5 9.7-4.3-1-7.5-4.7-7.5-9.7V6.3L12 2.5z"/><path d="M12 8.5v6M9 11.5h6"/></svg></span>',
    dx: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><g class="v41-anim-steth"><path d="M6 4v5a5 5 0 0 0 10 0V4"/><path d="M11 14v3a4 4 0 0 0 8 0v-2"/><circle cx="19" cy="13" r="2"/></g></svg></span>',
    errors: '<span class="v41-svg-ico v41-anim-alert" aria-hidden="true"><svg viewBox="0 0 24 24"><circle class="v41-beacon-ring" cx="12" cy="11" r="7.5" stroke-width="1.3"/><path d="M10.3 4.2L2.8 17.6A2 2 0 0 0 4.5 20.5h15a2 2 0 0 0 1.7-2.9L13.7 4.2a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9.5" x2="12" y2="13.8"/><circle cx="12" cy="16.8" r="0.9" fill="currentColor" stroke="none"/></svg></span>',
    shiftplanner: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="4.5" width="18" height="16.5" rx="2.5"/><path d="M8 2.5v4M16 2.5v4M3 9.5h18"/><path d="M7.5 13.5h3M13.5 13.5h3M7.5 17h3M13.5 17h3"/></svg></span>',
    stats: '<span class="v41-svg-ico v41-anim-bars" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="13" width="3.8" height="7" rx="1.2"/><rect x="10.1" y="8" width="3.8" height="12" rx="1.2"/><rect x="16.2" y="4" width="3.8" height="16" rx="1.2"/></svg></span>',
    archive: '<span class="v41-svg-ico v41-anim-folder" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-doc-peek" d="M8 7h8M8 10h5"/><path d="M3.5 7.5A2 2 0 0 1 5.5 5.5h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2v-10z"/></svg></span>',
    his: '<span class="v41-svg-ico v41-anim-scan" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M7.5 9v6M11 9v6M14.5 9v6M17 9v6"/><line class="v41-scan-beam" x1="5" y1="12" x2="19" y2="12"/></svg></span>',
    staff: '<span class="v41-svg-ico v41-anim-phone" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20.5 16.5v2.6a1.9 1.9 0 0 1-2.1 1.9A18 18 0 0 1 4 6.6 1.9 1.9 0 0 1 5.9 4.5h2.6a1.9 1.9 0 0 1 1.8 1.5l.6 2.5a1.9 1.9 0 0 1-.5 1.8l-1.3 1.3a14.4 14.4 0 0 0 5.3 5.3l1.3-1.3a1.9 1.9 0 0 1 1.8-.5l2.5.6a1.9 1.9 0 0 1 1.5 1.8z"/><path class="v41-ring-wave" d="M14.5 5a5 5 0 0 1 4.5 4.5"/></svg></span>',
    'v10-quick': '<span class="v41-svg-ico v41-anim-bolt" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="13 2.5 3.5 13.5 11.8 13.5 10.6 21.5 20.5 10.5 12.2 10.5 13 2.5"/></svg></span>',
    accreditation: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-shield-pulse" d="M12 2.5l7.5 3.6v5.4c0 5-3.2 8.8-7.5 10-4.3-1.2-7.5-5-7.5-10V6.1L12 2.5z"/><path class="v41-check-stroke" d="M8.8 12.2l2.2 2.3 4.4-4.6"/></svg></span>',
    code99: '<span class="v41-svg-ico v41-anim-bolt" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M13 2L4 13.5h7L9.8 22 20 10.5h-7L13 2z"/><circle class="v41-beacon-ring" cx="12" cy="12" r="9.5" stroke-width="1.2" opacity="0.55"/></svg></span>',
    pump: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="6" width="14" height="8" rx="2"/><path class="v41-plunger" d="M17 10h4M21 7.5v5"/><path d="M6.5 10h6M9.5 8v4"/><path class="v41-drop" d="M5 18.5c0 .9.7 1.5 1.5 1.5s1.5-.6 1.5-1.5S6.5 16.5 6.5 16.5 5 17.6 5 18.5z" fill="currentColor" stroke="none"/></svg></span>',
    ccu3d: '<span class="v41-svg-ico v41-anim-scan" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2.8L3.5 7.4v9.2L12 21.2l8.5-4.6V7.4L12 2.8z"/><path d="M3.5 7.4L12 12l8.5-4.6"/><path d="M12 12v9.2"/></svg></span>',
    lung3d: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v9"/><path d="M12 9c-1.8 0-3.2-1.8-4.8-1.5C4.8 8 3.5 11.4 3.5 15.2c0 2.6 1.2 4.3 3.4 4.3 2.1 0 3.3-1.4 3.8-3.2"/><path d="M12 9c1.8 0 3.2-1.8 4.8-1.5 2.4.5 3.7 3.9 3.7 7.7 0 2.6-1.2 4.3-3.4 4.3-2.1 0-3.3-1.4-3.8-3.2"/></svg></span>',
    ivgame: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M18 3l3 3-8.5 8.5-4 1 1-4L18 3z"/><path d="M14 7l3 3"/><path d="M3 21l6.5-6.5"/><path d="M5 15c2 0 4 2 4 4"/></svg></span>',
    settings: '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><g class="v41-anim-gear"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></g></svg></span>'
  };

  // All Clinical Sections + 3D Labs + Heart 3D + Cloud grouped for Metro Live Tiles & All-Sections drawer
  const METRO_CATEGORIES = [
    { id: 'all', label: 'همه کاشی‌ها' },
    { id: 'monitoring', label: 'پایش و شیفت' },
    { id: 'sim3d', label: 'شبیه‌ساز ۳D و بحران' },
    { id: 'ai_heart', label: 'هوش مصنوعی و قلب ۳D' },
    { id: 'meds_safety', label: 'دارو و ایمنی' },
    { id: 'admin', label: 'مدیریت و تنظیمات' }
  ];

  const BENTO_GROUPS = [
    {
      title: 'مراقبت فوری و پایش CCU',
      sub: 'تحویل شیفت، تخت‌به‌تخت و گزارش رسمی',
      items: [
        {
          id: 'new', cat: 'monitoring', size: 'wide', tone: 'emerald',
          name: 'اتاق فرمان CCU و ثبت شیفت',
          desc: 'پایش تخت‌ها، NEWS2، تایمرها و آمار شیفت',
          accent: '#10b981', tint: 'rgba(16,185,129,0.16)', wide: true,
          statFn: () => { const b = lsGet(LS.BEDS, []); return Array.isArray(b) && b.length ? (b.length + ' تخت فعال') : 'آماده ثبت'; },
          liveFn: () => {
            const t = computeLiveTelemetry();
            return {
              kicker: 'پایش زنده CCU',
              big: t.totalBeds + ' تخت · ' + t.highRisk + ' پرخطر',
              note: t.highRisk > 0 ? 'هشدار NEWS2 فعال — بررسی فوری تخت‌های بحرانی' : 'وضعیت پایدار — آماده ثبت و تحویل شیفت'
            };
          }
        },
        {
          id: 'report', cat: 'monitoring', size: 'wide', tone: 'cyan',
          name: 'برگ گزارش پرستاری',
          desc: 'پرونده پیوسته، کاردکس، ممیزی قانونی و چاپ',
          accent: '#38bdf8', tint: 'rgba(56,189,248,0.16)', wide: true,
          statFn: () => { const p = lsGet(LS.PROCS, []); return Array.isArray(p) && p.length ? (p.length + ' اقدام باز') : 'پرونده فعال'; },
          liveFn: () => {
            const t = computeLiveTelemetry();
            const p = lsGet(LS.PROCS, []);
            return {
              kicker: 'کامل‌بودن پرونده',
              big: t.chartPct + '%',
              note: (Array.isArray(p) && p.length ? p.length + ' چک‌لیست اقدام باز' : 'پرونده و کاردکس آماده چاپ رسمی')
            };
          }
        },
        {
          id: 'v10-quick', cat: 'monitoring', size: 'square', tone: 'amber',
          name: 'گزارش سریع و SBAR',
          desc: 'ساخت فوری گزارش تلفنی به پزشک',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.16)',
          statFn: () => 'SBAR آماده',
          liveFn: () => ({ kicker: 'قالب استاندارد', big: 'SBAR', note: 'آماده ارسال گزارش تلفنی بحرانی به آنکال قلب' })
        }
      ]
    },
    {
      title: 'هوش مصنوعی و مفسر پاراکلینیک',
      sub: 'قلب سه‌بعدی، مکالمه صوتی زنده و اسکن تصویر',
      items: [
        {
          id: 'heart3d', cat: 'ai_heart', size: 'wide', tone: 'rose', isAction: 'heart3d',
          name: 'استودیو قلب ۳D، PCI و نوار ۱۲ لید',
          desc: 'استنت‌گذاری زنده، اشعه X کت‌لب، شوک کد ۹۹، پیس‌میکر و صدای قلب',
          accent: '#fb7185', tint: 'rgba(244,63,94,0.18)', wide: true,
          statFn: () => {
            try {
              const d = window.V42Heart && window.V42Heart.getDiagnostics ? window.V42Heart.getDiagnostics() : null;
              return d ? (d.bpm + ' BPM · EF ' + (d.ef || 60) + '%') : 'استودیو ۳D v2';
            } catch (e) { return 'استودیو ۳D v2'; }
          },
          liveFn: () => {
            try {
              const d = window.V42Heart && window.V42Heart.getDiagnostics ? window.V42Heart.getDiagnostics() : null;
              const pLabel = d && d.pathology === 'mi' ? 'STEMI / PCI آماده' : (d && d.pathology === 'ischemia' ? 'ایسکمی ST↓' : 'پرفیوژن طبیعی');
              return {
                kicker: 'نوار ۱۲ لید زنده + PCI ۳D',
                big: (d ? d.bpm : 72) + ' BPM · EF ' + (d && d.ef ? d.ef : 60) + '%',
                note: pLabel + ' — اشعه X، هولوگرام، شوک و سمع قلب'
              };
            } catch (e) {
              return { kicker: 'نوار ۱۲ لید زنده + PCI ۳D', big: '72 BPM', note: 'استنت‌گذاری، ایسکمی، MI و صدای قلب' };
            }
          }
        },
        {
          id: 'chat', cat: 'ai_heart', size: 'wide', tone: 'violet',
          name: 'استودیو Gemini AI و صدای زنده',
          desc: 'چت‌بات بالینی، مکالمه صوتی زنده و چت بخش',
          accent: '#a78bfa', tint: 'rgba(167,139,250,0.18)', wide: true,
          statFn: () => 'صوت زنده + چت',
          liveFn: () => ({ kicker: 'دستیار صوتی زنده', big: 'LIVE AI', note: 'پاسخگویی صوتی بلادرنگ و مشاوره بالینی قلب' })
        },
        {
          id: 'interpret', cat: 'ai_heart', size: 'wide', tone: 'cyan',
          name: 'مفسر هوشمند آزمایش، ECG و ABG',
          desc: 'تحلیل تصویر، ABG آفلاین، شکاف آنیونی و گایدلاین',
          accent: '#06b6d4', tint: 'rgba(6,182,212,0.16)', wide: true,
          statFn: () => { const h = lsGet(LS.INT_HIST, []); return Array.isArray(h) && h.length ? (h.length + ' تفسیر') : 'اسکن + آفلاین'; },
          liveFn: () => {
            const h = lsGet(LS.INT_HIST, []);
            const cnt = Array.isArray(h) ? h.length : 0;
            return { kicker: 'مفسر پاراکلینیک', big: cnt + ' پرونده', note: 'اسکن نوار قلب، ABG، تروپونین و عکس سینه' };
          }
        }
      ]
    },
    {
      title: 'شبیه‌سازهای سه‌بعدی و بحران CCU',
      sub: 'اتاق کد ۹۹، پمپ سرنگ هوشمند، نقشه ۳D بخش و ریه/ونتیلاتور',
      items: [
        {
          id: 'code99', cat: 'sim3d', size: 'wide', tone: 'rose',
          name: 'اتاق شبیه‌ساز زنده کد ۹۹ و احیا',
          desc: 'مانیتور زنده، مترونوم ۱۱۰ CPR، شوک بای‌فازیک، ترالی احیا و نمره AHA',
          accent: '#f43f5e', tint: 'rgba(244,63,94,0.2)', wide: true,
          statFn: () => {
            try {
              const s = window.V45Code99 && window.V45Code99.getSummary ? window.V45Code99.getSummary() : null;
              return s && s.lastScore !== null ? ('نمره ' + s.lastScore + '/100') : 'ACLS زنده';
            } catch (e) { return 'ACLS زنده'; }
          },
          liveFn: () => {
            try {
              const s = window.V45Code99 && window.V45Code99.getSummary ? window.V45Code99.getSummary() : null;
              return {
                kicker: 'اتاق احیای قلبی-ریوی',
                big: s && s.lastScore !== null ? ('نمره ' + s.lastScore + '%') : 'CODE 99',
                note: s && s.sessions ? (s.sessions + ' تمرین احیا ثبت شده — VF / VT / Asystole / PEA') : 'مترونوم ۱۱۰/دقیقه، دفیبریلاتور ۲۰۰ ژول و اپی‌نفرین'
              };
            } catch (e) {
              return { kicker: 'اتاق احیای قلبی-ریوی', big: 'CODE 99', note: 'شبیه‌ساز کامل ACLS با شوک و گزارش کد' };
            }
          }
        },
        {
          id: 'pump', cat: 'sim3d', size: 'wide', tone: 'cyan',
          name: 'شبیه‌ساز هوشمند پمپ سرنگ CCU',
          desc: 'تیتر دوکاناله TNG، نوراپی‌نفرین، دوپامین، هپارین و پاسخ زنده MAP/BP',
          accent: '#06b6d4', tint: 'rgba(6,182,212,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V45Pump && window.V45Pump.getSummary ? window.V45Pump.getSummary() : null;
              return s ? ('MAP ' + s.map + ' · ' + s.activeChannels + ' کانال') : '۲ کانال زنده';
            } catch (e) { return '۲ کانال زنده'; }
          },
          liveFn: () => {
            try {
              const s = window.V45Pump && window.V45Pump.getSummary ? window.V45Pump.getSummary() : null;
              return {
                kicker: 'همودینامیک و فارماکودینامیک',
                big: s ? ('MAP ' + s.map + ' mmHg') : 'Smart Pump',
                note: 'پاسخ زنده فشار خون، CO، برون‌ده ادرار و تله ایمنی RV-MI'
              };
            } catch (e) {
              return { kicker: 'همودینامیک و فارماکودینامیک', big: 'Smart Pump', note: 'تیتر زنده نیتروگلیسیرین و وازوپرسورها' };
            }
          }
        },
        {
          id: 'ccu3d', cat: 'sim3d', size: 'wide', tone: 'emerald',
          name: 'نقشه سه‌بعدی تعاملی بخش (۱ تا ۳۰ تخت)',
          desc: 'دوقلوی دیجیتال ۳D با تنظیم ۱ تا ۳۰ تخت، مانیتور بالای سر و پرش به قلب/پمپ',
          accent: '#10b981', tint: 'rgba(16,185,129,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V45Ccu3D && window.V45Ccu3D.getSummary ? window.V45Ccu3D.getSummary() : null;
              return s ? (s.total + ' تخت ۳D') : '۱ تا ۳۰ تخت';
            } catch (e) { return '۱ تا ۳۰ تخت'; }
          },
          liveFn: () => {
            try {
              const s = window.V45Ccu3D && window.V45Ccu3D.getSummary ? window.V45Ccu3D.getSummary() : null;
              return {
                kicker: 'دوقلوی دیجیتال Three.js · ۱ تا ۳۰ تخت',
                big: s ? (s.total + ' تخت · ' + s.critical + ' بحرانی') : 'Ward 3D',
                note: 'تنظیم آزاد تعداد تخت از ۱ تا ۳۰ و زوم سینمایی روی هر بیمار'
              };
            } catch (e) {
              return { kicker: 'دوقلوی دیجیتال Three.js · ۱ تا ۳۰ تخت', big: 'Ward 3D', note: 'نقشه سه‌بعدی زنده تخت‌های بخش' };
            }
          }
        },
        {
          id: 'lung3d', cat: 'sim3d', size: 'wide', tone: 'indigo',
          name: 'آزمایشگاه سه‌بعدی ریه و ونتیلاتور',
          desc: 'ادم ریه کاردیوژنیک ۳D، دیافراگم زنده، PEEP/FiO2، منحنی Paw و ABG',
          accent: '#6366f1', tint: 'rgba(99,102,241,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V45Lung3D && window.V45Lung3D.getSummary ? window.V45Lung3D.getSummary() : null;
              return s ? (s.mode + ' · PEEP ' + s.peep) : 'ونتیلاتور ۳D';
            } catch (e) { return 'ونتیلاتور ۳D'; }
          },
          liveFn: () => {
            try {
              const s = window.V45Lung3D && window.V45Lung3D.getSummary ? window.V45Lung3D.getSummary() : null;
              return {
                kicker: 'ریه ۳D + ادم ریه + ABG',
                big: s ? (s.mode + ' · ادم ' + s.edema + '%') : 'Lung 3D',
                note: 'تنظیم PEEP/Vt/FiO2 و مشاهده زنده سطح مایع آلوئولی و ABG'
              };
            } catch (e) {
              return { kicker: 'ریه ۳D + ادم ریه + ABG', big: 'Lung 3D', note: 'مدل سه‌بعدی ریه، ادم ریه کاردیوژنیک و ونتیلاتور' };
            }
          }
        },
        {
          id: 'ivgame', cat: 'sim3d', size: 'wide', tone: 'cyan',
          name: 'بازی و شبیه‌ساز سه‌بعدی رگ‌گیری و آنژیوکت (IV)',
          desc: 'آناتومی ۳D دست و ۴ ورید سطحی، گارو، Flashback زنده، گیج ۱۸G–۲۴G، خطاهای رگ‌گیری و تست فلاش',
          accent: '#38bdf8', tint: 'rgba(56,189,248,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V53IvGame && window.V53IvGame.getSummary ? window.V53IvGame.getSummary() : null;
              return s && s.attempts > 0 ? ('بهترین ' + s.bestScore + '/100') : 'رگ‌گیری ۳D';
            } catch (e) { return 'رگ‌گیری ۳D'; }
          },
          liveFn: () => {
            try {
              const s = window.V53IvGame && window.V53IvGame.getSummary ? window.V53IvGame.getSummary() : null;
              return {
                kicker: 'شبیه‌ساز بالینی Three.js · ۴ ورید و ۴ گیج',
                big: s && s.attempts > 0 ? (s.successRate + '% موفقیت · ' + s.lastGauge) : '18G · 20G · 22G · 24G',
                note: 'تمرین زاویه ورود، کشش پوست، مشاهده Flashback و تحلیل Blown Vein / هماتوم'
              };
            } catch (e) {
              return { kicker: 'شبیه‌ساز بالینی Three.js', big: 'IV 3D Game', note: 'تمرین تعاملی رگ‌گیری محیطی و ثبت در گزارش پرستاری' };
            }
          }
        }
      ]
    },
    {
      title: 'ایمنی دارو، محاسبات و بالین',
      sub: 'پمپ سرنگ، تداخل Y-Site و خطاها',
      items: [
        {
          id: 'calc', cat: 'meds_safety', size: 'square', tone: 'indigo',
          name: 'محاسبات و پمپ سرنگ',
          desc: 'اینوتروپ، هپارین، QTc، GFR و MAP',
          accent: '#3b82f6', tint: 'rgba(59,130,246,0.16)',
          statFn: () => 'مبدل CCU',
          liveFn: () => ({ kicker: 'محاسبه دقیق دوز', big: 'cc/hr ↔ µg', note: 'نوراپی‌نفرین، نیتروگلیسیرین، هپارین و QTc' })
        },
        {
          id: 'meds', cat: 'meds_safety', size: 'square', tone: 'teal',
          name: 'داروهای قلبی و Y-Site',
          desc: 'سپر ایمنی دارو و رقیق‌سازی',
          accent: '#14b8a6', tint: 'rgba(20,184,166,0.16)',
          statFn: () => 'سپر ایمنی',
          liveFn: () => ({ kicker: 'تداخل و رقیق‌سازی', big: 'Y-Site', note: 'بررسی سازگاری سرنگ‌ها و داروهای پرخطر قلب' })
        },
        {
          id: 'dx', cat: 'meds_safety', size: 'square', tone: 'pink',
          name: 'تشخیص NANDA و بسته‌ها',
          desc: 'بسته‌های STEMI، HF و AFib',
          accent: '#ec4899', tint: 'rgba(236,72,153,0.16)',
          statFn: () => '۴ بسته آماده'
        },
        {
          id: 'errors', cat: 'meds_safety', size: 'square', tone: 'rose',
          name: 'ثبت خطا (NCC MERP)',
          desc: 'ثبت محرمانه خطا، Never Events و اکسل',
          accent: '#ef4444', tint: 'rgba(239,68,68,0.16)',
          statFn: () => { const e = lsGet(LS.ERR_FEED, []); return Array.isArray(e) && e.length ? (e.length + ' مورد ثبت') : 'ایمنی بیمار'; },
          liveFn: () => {
            const e = lsGet(LS.ERR_FEED, []);
            const cnt = Array.isArray(e) ? e.length : 0;
            return { kicker: 'گزارش ایمنی IPSG', big: cnt + ' گزارش', note: 'طبقه‌بندی NCC MERP با خروجی اکسل رسمی' };
          }
        },
        {
          id: 'accreditation', cat: 'meds_safety', size: 'wide', tone: 'emerald',
          name: 'شبیه‌ساز و دستیار اعتباربخشی',
          desc: 'سنجه‌های ویرایش ۵ قلب، خلاصه ۳۰ ثانیه‌ای، مصاحبه AI و ممیزی بخش',
          accent: '#10b981', tint: 'rgba(16,185,129,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V44Accreditation && window.V44Accreditation.getSummary ? window.V44Accreditation.getSummary() : null;
              return s && s.answeredChecklist > 0 ? ('آمادگی ' + s.readinessPct + '%') : 'ویرایش ۵ قلب';
            } catch (e) { return 'ویرایش ۵ قلب'; }
          },
          liveFn: () => {
            try {
              const s = window.V44Accreditation && window.V44Accreditation.getSummary ? window.V44Accreditation.getSummary() : null;
              if (s) {
                return {
                  kicker: 'اعتباربخشی CCU · ۳ سطح',
                  big: s.readinessPct + '% آمادگی',
                  note: s.weakCount > 0 ? (s.weakCount + ' نقطه ضعف مصاحبه — آماده مرور سریع') : 'خط‌مشی ۳۰ ثانیه‌ای + مصاحبه هوشمند ارزیاب'
                };
              }
            } catch (e) {}
            return { kicker: 'اعتباربخشی CCU · ۳ سطح', big: 'ویرایش ۵', note: 'خط‌مشی ۳۰ ثانیه‌ای، درسنامه قلب و شبیه‌ساز ارزیاب' };
          }
        }
      ]
    },
    {
      title: 'مدیریت بخش، آرشیو و تنظیمات',
      sub: 'فضای ابری، آرشیو PDF، آمار، HIS و شخصی‌سازی',
      items: [
        {
          id: 'cloud', cat: 'admin', size: 'wide', tone: 'indigo', isAction: 'cloud',
          name: 'خزانه ابری شخصی (۱۳ بخش و ابزارها)',
          desc: 'همگام‌سازی خودکار پس‌زمینه ۱۳ بخش، AI، کد ۹۹ و آرشیوها',
          accent: '#818cf8', tint: 'rgba(99,102,241,0.18)', wide: true,
          statFn: () => {
            try {
              const st = window.V42Cloud && window.V42Cloud.getState ? window.V42Cloud.getState() : null;
              return st && st.signedIn ? ('همگام · ' + ((st.counts && st.counts.specialtyStates) || 0) + '/13 بخش') : 'ورود گوگل';
            } catch (e) { return 'ابر شخصی'; }
          },
          liveFn: () => {
            try {
              const st = window.V42Cloud && window.V42Cloud.getState ? window.V42Cloud.getState() : null;
              const c = (st && st.counts) || {};
              return {
                kicker: 'خزانه ابری شخصی Firebase',
                big: st && st.signedIn ? 'خودکار فعال' : 'آفلاین امن',
                note: st && st.signedIn
                  ? ('بخش‌ها: ' + (c.specialtyStates || 0) + '/13 · گزارش/کاردکس: ' + ((c.reports || 0) + (c.charts || 0)) + ' · AI/کد۹۹: ' + ((c.aiInterpret || 0) + (c.aiChat || 0) + (c.code99 || 0)))
                  : 'همگام‌سازی خودکار ۱۳ بخش، مفسر AI، چت‌بات، کد ۹۹ و 3D'
              };
            } catch (e) {
              return { kicker: 'خزانه ابری شخصی Firebase', big: 'ابری', note: 'همگام‌سازی خودکار ۱۳ بخش و تمام ابزارها' };
            }
          }
        },
        {
          id: 'shiftplanner', cat: 'admin', size: 'square', tone: 'emerald',
          name: 'شیفت‌ساز هوشمند',
          desc: 'چینش ماهانه، قوانین ویژه، تاریخچه و اکسل',
          accent: '#10b981', tint: 'rgba(16,185,129,0.16)',
          statFn: () => '۳ گزینه + AI',
          liveFn: () => ({ kicker: 'تقویم شمسی', big: 'شیفت‌ساز', note: 'عدالت، ترکیب تجربه، Undo/Redo و خروجی PNG/Excel' })
        },
        {
          id: 'archive', cat: 'admin', size: 'square', tone: 'amber',
          name: 'آرشیو گزارش‌ها و PDF',
          desc: 'فیلتر شیفت و خروجی چاپی',
          accent: '#f97316', tint: 'rgba(249,115,22,0.16)',
          statFn: () => { const r = lsGet(LS.REPORTS, []); return Array.isArray(r) && r.length ? (r.length + ' شیفت') : 'آرشیو شیفت'; },
          liveFn: () => {
            const r = lsGet(LS.REPORTS, []);
            return { kicker: 'بایگانی شیفت‌ها', big: (Array.isArray(r) ? r.length : 0) + ' شیفت', note: 'جستجو و چاپ مجدد پرونده‌های ذخیره‌شده' };
          }
        },
        {
          id: 'stats', cat: 'admin', size: 'square', tone: 'emerald',
          name: 'آمار و شاخص‌های CCU',
          desc: 'نمودار NEWS2 و لاین >۷۲h',
          accent: '#22c55e', tint: 'rgba(34,197,94,0.16)',
          statFn: () => 'پالس زنده'
        },
        {
          id: 'his', cat: 'admin', size: 'square', tone: 'violet',
          name: 'کدهای خدمات HIS',
          desc: 'جستجو و بسته یک‌ضربه‌ای CCU',
          accent: '#8b5cf6', tint: 'rgba(139,92,246,0.16)',
          statFn: () => 'کدهای بخش'
        },
        {
          id: 'staff', cat: 'admin', size: 'square', tone: 'amber',
          name: 'تماس پرسنل و اضطراری',
          desc: 'کد احیا، کت‌لب و آزمایشگاه',
          accent: '#eab308', tint: 'rgba(234,179,8,0.16)',
          statFn: () => 'تماس فوری'
        },
        {
          id: 'settings', cat: 'admin', size: 'square', tone: 'slate',
          name: 'تنظیمات، ۴ تم و بکاپ',
          desc: 'انتخاب تم، فونت، حرکت و پین',
          accent: '#94a3b8', tint: 'rgba(148,163,184,0.16)',
          statFn: () => '۴ تم فعال'
        }
      ]
    }
  ];

  // Classic Cardiology sections & tiles (100% preserved)
  const ALL_SECTIONS = BENTO_GROUPS.flatMap((g) => g.items).filter((item) => !item.isAction);
  const ALL_METRO_TILES = BENTO_GROUPS.flatMap((g) => g.items);

  // Hub & Spoke Specialty Catalogs for ICU, ER, Med-Surg, and Pediatrics/NICU
  function specStoreGet(key, fallback) {
    if (window.V46Specialties && window.V46Specialties.store) {
      return window.V46Specialties.store.get(key, fallback);
    }
    return fallback;
  }

  function makeSharedWardTiles(specId, specNameFa) {
    return [
      {
        id: 'ward-shift', cat: 'shared', size: 'wide', tone: 'teal',
        name: 'آمار شیفت و تحویل بیمار (' + specNameFa + ')',
        desc: 'ثبت تخت‌به‌تخت بیماران بخش، ریسک بالینی و همگام‌سازی زنده با نقشه ۳D',
        accent: '#0d9488', tint: 'rgba(13,148,136,0.16)',
        statFn: () => {
          const b = specStoreGet('ward_beds', []);
          return (Array.isArray(b) && b.length) ? (b.length + ' بیمار فعال') : 'آماده ثبت';
        },
        liveFn: () => {
          const b = specStoreGet('ward_beds', []);
          const list = Array.isArray(b) ? b : [];
          const crit = list.filter((x) => x.risk === 'danger').length;
          return {
            kicker: 'پایش شیفت ' + specNameFa,
            big: list.length + ' بیمار · ' + crit + ' بحرانی',
            note: 'ثبت اختصاصی با ایزوله‌سازی کامل از سایر بخش‌ها'
          };
        }
      },
      {
        id: 'ccu3d', cat: 'sim3d', size: 'wide', tone: 'emerald',
        name: 'نقشه سه‌بعدی بخش ' + specNameFa + ' (۱ تا ۳۰ تخت)',
        desc: 'دوقلوی دیجیتال ۳D با تغییر آزاد ظرفیت بین ۱ تا ۳۰ تخت و مانیتورینگ زنده',
        accent: '#10b981', tint: 'rgba(16,185,129,0.18)',
        statFn: () => {
          const cnt = (window.V46Specialties && window.V46Specialties.store)
            ? window.V46Specialties.store.getWardBedCount(specId)
            : 10;
          return cnt + ' تخت ۳D';
        },
        liveFn: () => {
          const cnt = (window.V46Specialties && window.V46Specialties.store)
            ? window.V46Specialties.store.getWardBedCount(specId)
            : 10;
          return {
            kicker: 'دوقلوی دیجیتال Three.js',
            big: cnt + ' تخت فعال (۱ تا ۳۰)',
            note: 'اسلایدر ۱ تا ۳۰ تخت و زوم سینمایی روی هر بیمار'
          };
        }
      },
      {
        id: 'spec3d', cat: 'sim3d', size: 'wide', tone: 'cyan', isAction: 'spec3d',
        name: (() => {
          const c3 = window.V48Specialty3D && window.V48Specialty3D.getConfig(specId);
          return c3 ? c3.titleFa : ('استودیوی ۳D اختصاصی ' + specNameFa);
        })(),
        desc: 'المان سه‌بعدی تعاملی با نمای طبیعی، اشعه ایکس، هولوگرام، برش آناتومیک و درج در گزارش',
        accent: '#06b6d4', tint: 'rgba(6,182,212,0.18)',
        statFn: () => '۳D تعاملی',
        liveFn: () => {
          const c3 = window.V48Specialty3D && window.V48Specialty3D.getConfig(specId);
          return {
            kicker: c3 ? c3.kickerFa : ('استودیوی ۳D ' + specNameFa),
            big: 'طبیعی · X-Ray · هولوگرام',
            note: 'شبیه‌ساز پاتولوژی، آناتومی لمسی و همگام با ابزارهای بخش'
          };
        }
      },
      {
        id: 'ivgame', cat: 'sim3d', size: 'wide', tone: 'cyan',
        name: 'بازی و شبیه‌ساز سه‌بعدی رگ‌گیری و آنژیوکت (' + specNameFa + ')',
        desc: 'تمرین سه‌بعدی رگ‌گیری محیطی با ۴ ورید، گارو، خطاهای رگ‌گیری، انسداد مکانیکی، تست فلاش و درج در گزارش',
        accent: '#38bdf8', tint: 'rgba(56,189,248,0.18)',
        statFn: () => {
          try {
            const s = window.V53IvGame && window.V53IvGame.getSummary ? window.V53IvGame.getSummary() : null;
            return s && s.attempts > 0 ? ('بهترین ' + s.bestScore + '/100') : 'رگ‌گیری ۳D';
          } catch (e) { return 'رگ‌گیری ۳D'; }
        },
        liveFn: () => ({
          kicker: 'شبیه‌ساز رگ‌گیری ۳D · ' + specNameFa,
          big: '۱۸G · ۲۰G · ۲۲G · ۲۴G',
          note: 'تمرین زاویه ورود، کشش پوست، Flashback و ثبت مستقیم در برگه گزارش پرستاری'
        })
      },
      {
        id: 'report', cat: 'shared', size: 'wide', tone: 'cyan',
        name: 'برگ گزارش پرستاری پیوسته و چاپ',
        desc: 'گزارش‌نویسی هوشمند، ویس به فیلد، فونت دست‌خط و خروجی چاپی استاندارد',
        accent: '#38bdf8', tint: 'rgba(56,189,248,0.16)',
        statFn: () => 'پرونده فعال',
        liveFn: () => {
          const t = computeLiveTelemetry();
          return { kicker: 'کامل‌بودن پرونده', big: t.chartPct + '%', note: 'آماده درج خودکار نتایج ابزارها و چاپ رسمی' };
        }
      },
      {
        id: 'errors', cat: 'shared', size: 'square', tone: 'rose',
        name: 'ثبت خطا (NCC MERP)',
        desc: 'خطای پزشکی، Never Events، IPSG و اکسل',
        accent: '#ef4444', tint: 'rgba(239,68,68,0.16)',
        statFn: () => 'ایمنی بیمار'
      },
      {
        id: 'shiftplanner', cat: 'shared', size: 'square', tone: 'emerald',
        name: 'شیفت‌ساز هوشمند',
        desc: 'برنامه شیفت ماهانه، قوانین ویژه و خروجی اکسل',
        accent: '#10b981', tint: 'rgba(16,185,129,0.16)',
        statFn: () => 'تقویم شمسی'
      },
      {
        id: 'accreditation', cat: 'shared', size: 'square', tone: 'emerald',
        name: 'شبیه‌ساز اعتباربخشی بخش',
        desc: 'خط‌مشی ۳۰ ثانیه‌ای، ممیزی و مصاحبه AI',
        accent: '#10b981', tint: 'rgba(16,185,129,0.16)',
        statFn: () => 'ویرایش ۵'
      },
      {
        id: 'chat', cat: 'shared', size: 'square', tone: 'violet',
        name: 'چت بخش و Gemini AI',
        desc: 'چت‌روم بخش، دستیار بالینی و صدای زنده',
        accent: '#a78bfa', tint: 'rgba(167,139,250,0.18)',
        statFn: () => 'صوت زنده + چت'
      },
      {
        id: 'cloud', cat: 'admin', size: 'square', tone: 'indigo', isAction: 'cloud',
        name: 'خزانه ابری شخصی',
        desc: 'همگام‌سازی خودکار پس‌زمینه ۱۳ بخش و ابزارها',
        accent: '#818cf8', tint: 'rgba(99,102,241,0.18)',
        statFn: () => {
          try {
            const st = window.V42Cloud && window.V42Cloud.getStatus ? window.V42Cloud.getStatus() : null;
            return st && st.signedIn ? 'خودکار فعال' : 'ابر شخصی';
          } catch (e) { return 'ابر شخصی'; }
        }
      },
      {
        id: 'settings', cat: 'admin', size: 'square', tone: 'slate',
        name: 'تنظیمات، ۴ تم و کیفیت ۳D',
        desc: 'شخصی‌سازی رنگ، فونت و موتور سه‌بعدی',
        accent: '#94a3b8', tint: 'rgba(148,163,184,0.16)',
        statFn: () => '۴ تم فعال'
      }
    ];
  }

  function buildSpecialtyCatalog(specId) {
    if (specId === 'icu') {
      const shared = makeSharedWardTiles('icu', 'ICU');
      const tiles = [
        {
          id: 'icu-vent', cat: 'spec_core', size: 'wide', tone: 'teal',
          name: 'محاسبه‌گر ونتیلاتور (PBW / ARDSNet) و ABG',
          desc: 'تعیین Tidal Volume 6-8 mL/kg، تفسیر کامل ABG و نسبت PaO2/FiO2',
          accent: '#0d9488', tint: 'rgba(13,148,136,0.18)',
          statFn: () => 'ARDSNet + ABG',
          liveFn: () => ({ kicker: 'تهویه مکانیکی ICU', big: '6-8 mL/kg', note: 'محاسبه PBW و بررسی اکسیژناسیون (P/F Ratio)' })
        },
        {
          id: 'icu-vaso', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'مبدل وازوپرسور و اینوتروپ (mcg/kg/min ↔ mL/hr)',
          desc: 'نوراپی‌نفرین، اپی‌نفرین، دوپامین، دوبوتامین، TNG و وازوپرسین با دبل‌چک',
          accent: '#06b6d4', tint: 'rgba(6,182,212,0.18)',
          statFn: () => '۶ داروی ویژه',
          liveFn: () => ({ kicker: 'تیتر دقیق پمپ ICU', big: 'µg/kg/min', note: 'تبدیل دوطرفه دوز و سرعت سی‌سی در ساعت' })
        },
        {
          id: 'icu-scales', cat: 'spec_core', size: 'square', tone: 'indigo',
          name: 'مقیاس سدیشن RASS و دلیریوم CAM-ICU',
          desc: 'ارزیابی ۵+ تا ۵- و الگوریتم ۴ مرحله‌ای دلیریوم',
          accent: '#6366f1', tint: 'rgba(99,102,241,0.18)',
          statFn: () => {
            const r = specStoreGet('icu_rass', 0);
            return 'RASS ' + (r > 0 ? '+' + r : r);
          }
        },
        {
          id: 'icu-bundles', cat: 'spec_core', size: 'square', tone: 'emerald',
          name: 'باندل‌های پیشگیری VAP و CLABSI',
          desc: 'چک‌لیست روزانه کنترل عفونت ونتیلاتور و کاتتر مرکزی',
          accent: '#10b981', tint: 'rgba(16,185,129,0.18)',
          statFn: () => 'چک‌لیست روزانه'
        },
        {
          id: 'lung3d', cat: 'sim3d', size: 'wide', tone: 'indigo',
          name: 'آزمایشگاه سه‌بعدی ریه و ونتیلاتور',
          desc: 'مدل سه‌بعدی ریه، ادم ریه، دیافراگم زنده، PEEP و منحنی فشار',
          accent: '#6366f1', tint: 'rgba(99,102,241,0.18)',
          statFn: () => 'ریه ۳D زنده'
        },
        {
          id: 'pump', cat: 'sim3d', size: 'square', tone: 'cyan',
          name: 'شبیه‌ساز زنده پمپ سرنگ',
          desc: 'پاسخ همودینامیک MAP/BP به تیتر دارو',
          accent: '#06b6d4', tint: 'rgba(6,182,212,0.18)',
          statFn: () => '۲ کانال زنده'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای ICU' },
          { id: 'spec_core', label: 'تخصصی ICU' },
          { id: 'sim3d', label: 'شبیه‌ساز ۳D' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'icu-vent', label: 'ونتیلاتور و ABG', icon: 'icu-vent', primary: true },
          { tab: 'icu-vaso', label: 'مبدل وازوپرسور', icon: 'icu-vaso' },
          { tab: 'ccu3d', label: 'نقشه ۳D تخت‌ها (۱-۳۰)', icon: 'ccu3d' }
        ]
      };
    }

    if (specId === 'er') {
      const shared = makeSharedWardTiles('er', 'اورژانس');
      const tiles = [
        {
          id: 'er-triage', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'دستیار تریاژ ۵ سطحی ESI و صف اورژانس',
          desc: 'الگوریتم تصمیم‌گیری ESI v4 با پایش علائم حیاتی پرخطر و ثبت صف زنده',
          accent: '#ea580c', tint: 'rgba(234,88,12,0.18)',
          statFn: () => {
            const q = specStoreGet('er_triage_queue', []);
            return (Array.isArray(q) && q.length) ? (q.length + ' در صف') : 'ESI ۱ تا ۵';
          },
          liveFn: () => {
            const q = specStoreGet('er_triage_queue', []);
            const cnt = Array.isArray(q) ? q.length : 0;
            return { kicker: 'تریاژ استاندارد ESI v4', big: cnt + ' بیمار تریاژشده', note: 'تفکیک فوری سطوح ۱ تا ۵ و انتقال مستقیم به گزارش' };
          }
        },
        {
          id: 'er-code', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'تایمر زنده کد احیا (Code Blue) و داروها',
          desc: 'کرنومتر کد، سیکل ۲ دقیقه CPR، مترونوم ۱۱۰/دقیقه، اپی‌نفرین و ثبت لحظه‌ای',
          accent: '#f43f5e', tint: 'rgba(244,63,94,0.2)',
          statFn: () => 'مترونوم + تایمر',
          liveFn: () => ({ kicker: 'مدیریت لحظه‌ای Code Blue', big: 'CPR 110/m', note: 'ثبت زمان دقیق شوک، اپی‌نفرین، آمیودارون و ROSC' })
        },
        {
          id: 'er-trauma', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'ارزیابی تروما ABCDE و سوختگی (قانون ۹ها)',
          desc: 'چک‌لیست Primary Survey تروما + محاسبه %TBSA و مایع پارکلند ۲۴ ساعته',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.18)',
          statFn: () => 'ABCDE + پارکلند'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای ER' },
          { id: 'spec_core', label: 'تریاژ و بحران' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'er-triage', label: 'شروع تریاژ ESI', icon: 'er-triage', primary: true },
          { tab: 'er-code', label: 'تایمر کد احیا', icon: 'er-code' },
          { tab: 'ccu3d', label: 'نقشه ۳D تخت‌ها (۱-۳۰)', icon: 'ccu3d' }
        ]
      };
    }

    if (specId === 'medsurg') {
      const shared = makeSharedWardTiles('medsurg', 'داخلی-جراحی');
      const tiles = [
        {
          id: 'ms-io', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'پایش تعادل مایعات (Fluid I&O)',
          desc: 'ثبت ورودی IV/PO و خروجی ادرار/درن/NG با محاسبه بیلان خالص شیفت',
          accent: '#0284c7', tint: 'rgba(2,132,199,0.18)',
          statFn: () => {
            const list = specStoreGet('medsurg_io_log', []);
            if (!Array.isArray(list) || !list.length) return 'ثبت I&O';
            const net = list.reduce((s, e) => s + (e.dir === 'in' ? Number(e.ml || 0) : -Number(e.ml || 0)), 0);
            return (net >= 0 ? '+' : '') + net + ' mL';
          },
          liveFn: () => {
            const list = specStoreGet('medsurg_io_log', []);
            const arr = Array.isArray(list) ? list : [];
            const net = arr.reduce((s, e) => s + (e.dir === 'in' ? Number(e.ml || 0) : -Number(e.ml || 0)), 0);
            return { kicker: 'بیلان مایعات شیفت', big: (net >= 0 ? '+' : '') + net + ' mL', note: arr.length + ' مورد ورودی/خروجی ثبت‌شده' };
          }
        },
        {
          id: 'ms-wound', cat: 'spec_core', size: 'wide', tone: 'teal',
          name: 'مقیاس Braden و مدیریت زخم / درن جراحی',
          desc: 'ارزیابی ریسک زخم فشاری (۶ تا ۲۳) + ثبت نوع و حجم ترشح درن‌ها',
          accent: '#14b8a6', tint: 'rgba(20,184,166,0.18)',
          statFn: () => 'Braden + درن'
        },
        {
          id: 'ms-surg', cat: 'spec_core', size: 'square', tone: 'emerald',
          name: 'چک‌لیست قبل و بعد عمل (WHO)',
          desc: 'ایمنی جراحی Pre-Op و مراقبت Post-Op',
          accent: '#10b981', tint: 'rgba(16,185,129,0.18)',
          statFn: () => 'Pre / Post-Op'
        },
        {
          id: 'ms-insulin', cat: 'spec_core', size: 'square', tone: 'indigo',
          name: 'پروتکل انسولین Sliding Scale',
          desc: 'محاسبه واحد انسولین اصلاحی + هشدار هیپوگلیسمی',
          accent: '#3b82f6', tint: 'rgba(59,130,246,0.18)',
          statFn: () => 'دبل‌چک BS'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای بخش' },
          { id: 'spec_core', label: 'داخلی و جراحی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'ms-io', label: 'تعادل مایعات I&O', icon: 'ms-io', primary: true },
          { tab: 'ms-wound', label: 'زخم و Braden', icon: 'ms-wound' },
          { tab: 'ccu3d', label: 'نقشه ۳D تخت‌ها (۱-۳۰)', icon: 'ccu3d' }
        ]
      };
    }

    if (specId === 'peds') {
      const shared = makeSharedWardTiles('peds', 'اطفال و NICU');
      const tiles = [
        {
          id: 'peds-dose', cat: 'spec_core', size: 'wide', tone: 'violet',
          name: 'محاسبه‌گر دوز وزنی (mg/kg) و مایع ۴-۲-۱',
          desc: 'تبدیل دقیق mg/kg به حجم سرنگ (mL) با سقف دوز ایمن و فرمول Holliday-Segar',
          accent: '#7c3aed', tint: 'rgba(124,58,237,0.18)',
          statFn: () => 'mg/kg + ۴-۲-۱',
          liveFn: () => ({ kicker: 'ایمنی دارویی اطفال', big: 'mg/kg → mL', note: 'محاسبه دقیق رقیق‌سازی با هشدار سقف دوز مجاز' })
        },
        {
          id: 'peds-vitals', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'مرجع و ارزیاب علائم حیاتی سنی (PALS)',
          desc: 'مقایسه فوری HR، RR و SBP نوزاد تا نوجوان با محدوده نرمال هر سن',
          accent: '#06b6d4', tint: 'rgba(6,182,212,0.18)',
          statFn: () => '۶ گروه سنی'
        },
        {
          id: 'peds-nicu', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'فتوتراپی / بیلی‌روبین نوزاد و مقیاس درد FLACC',
          desc: 'ارزیابی آستانه فتوتراپی AAP بر اساس ساعت تولد + امتیازدهی درد کودکان',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.18)',
          statFn: () => 'Bili + FLACC'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای اطفال' },
          { id: 'spec_core', label: 'اطفال و NICU' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'peds-dose', label: 'محاسبه دوز mg/kg', icon: 'peds-dose', primary: true },
          { tab: 'peds-vitals', label: 'علائم حیاتی سنی', icon: 'peds-vitals' },
          { tab: 'ccu3d', label: 'نقشه ۳D تخت‌ها (۱-۳۰)', icon: 'ccu3d' }
        ]
      };
    }

    if (specId === 'or') {
      const shared = makeSharedWardTiles('or', 'اتاق عمل و ریکاوری');
      const tiles = [
        {
          id: 'or-who', cat: 'spec_core', size: 'wide', tone: 'emerald',
          name: 'چک‌لیست ایمنی WHO و شمارش گاز/ابزار',
          desc: 'Sign-In، Time-Out، Sign-Out و تابلوی تطابق شمارش استریل با هشدار مغایرت',
          accent: '#059669', tint: 'rgba(5,150,105,0.18)',
          statFn: () => 'WHO + شمارش',
          liveFn: () => ({ kicker: 'ایمنی جراحی WHO', big: '۳ مرحله + شمارش', note: 'تطابق لحظه‌ای گاز، سوزن و ابزار جراحی پیش از بستن موضع' })
        },
        {
          id: 'or-pacu', cat: 'spec_core', size: 'wide', tone: 'teal',
          name: 'مقیاس ترخیص ریکاوری PACU (Aldrete)',
          desc: 'امتیاز ۰ تا ۱۰ آلدرِت با ارزیابی درد NRS و تهوع PONV (هدف ترخیص ≥ ۹)',
          accent: '#14b8a6', tint: 'rgba(20,184,166,0.18)',
          statFn: () => 'Aldrete 0-10',
          liveFn: () => ({ kicker: 'معیار ترخیص PACU', big: 'هدف ≥ 9/10', note: 'ارزیابی فعالیت، تنفس، فشار خون، هوشیاری و SpO2' })
        },
        {
          id: 'or-timer', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'تایمر تورنیکت و تکرار آنتی‌بیوتیک حین عمل',
          desc: 'کرنومتر زنده تورنیکت با هشدار ۶۰/۹۰/۱۲۰ دقیقه + ثبت سفازولین هر ۴ ساعت',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.18)',
          statFn: () => 'تورنیکت + ABX'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای OR' },
          { id: 'spec_core', label: 'اتاق عمل و PACU' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'or-who', label: 'چک‌لیست WHO و شمارش', icon: 'or-who', primary: true },
          { tab: 'or-pacu', label: 'مقیاس Aldrete', icon: 'or-pacu' },
          { tab: 'or-timer', label: 'تایمر تورنیکت', icon: 'or-timer' }
        ]
      };
    }

    if (specId === 'obgyn') {
      const shared = makeSharedWardTiles('obgyn', 'زنان و زایمان');
      const tiles = [
        {
          id: 'ob-scores', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'محاسبه‌گر آپگار نوزاد و امتیاز بیشاپ',
          desc: 'ارزیابی دقیقه ۱ و ۵ تولد (۰–۱۰) + آمادگی سرویکس Bishop (۰–۱۳)',
          accent: '#db2777', tint: 'rgba(219,39,119,0.18)',
          statFn: () => 'Apgar + Bishop',
          liveFn: () => ({ kicker: 'امتیازهای استاندارد مامایی', big: 'Apgar · Bishop', note: 'محاسبه سریع با درج مستقیم در برگ گزارش پرستاری' })
        },
        {
          id: 'ob-pph', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'پایش خونریزی PPH (QBL) و سولفات منیزیم',
          desc: 'ثبت کمی خونریزی (مراحل ۱ تا ۳) + هشدار سمیت MgSO4 و آنتی‌دوت کلسیم',
          accent: '#f43f5e', tint: 'rgba(244,63,94,0.18)',
          statFn: () => 'QBL + MgSO4',
          liveFn: () => ({ kicker: 'اورژانس مامایی', big: 'PPH & MgSO4', note: 'پایش تجمعی QBL، تنفس، ادرار و رفلکس کشککی' })
        },
        {
          id: 'ob-ctg', cat: 'spec_core', size: 'wide', tone: 'pink',
          name: 'تفسیر نوار قلب جنین (CTG Cat I / II / III)',
          desc: 'دسته‌بندی FHR پایه، تغییرپذیری و افت‌ها + پروتکل احیای داخل رحمی',
          accent: '#ec4899', tint: 'rgba(236,72,153,0.18)',
          statFn: () => 'NICHD CTG'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای مامایی' },
          { id: 'spec_core', label: 'زایمان و مامایی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'ob-scores', label: 'آپگار و بیشاپ', icon: 'ob-scores', primary: true },
          { tab: 'ob-pph', label: 'پایش خونریزی PPH', icon: 'ob-pph' },
          { tab: 'ob-ctg', label: 'تفسیر CTG', icon: 'ob-ctg' }
        ]
      };
    }

    if (specId === 'dialysis') {
      const shared = makeSharedWardTiles('dialysis', 'همودیالیز');
      const tiles = [
        {
          id: 'dia-uf', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'محاسبه‌گر نرخ UF، وزن خشک و کفایت (Kt/V)',
          desc: 'محاسبه IDWG، نرخ برداشت mL/kg/hr (هشدار >۱۳)، URR% و Daugirdas spKt/V',
          accent: '#0891b2', tint: 'rgba(8,145,178,0.18)',
          statFn: () => 'UF + Kt/V',
          liveFn: () => ({ kicker: 'پایش جلسه همودیالیز', big: 'UFR ≤ 13', note: 'کنترل نرخ برداشت ایمن و کفایت هدف Kt/V ≥ 1.2' })
        },
        {
          id: 'dia-access', cat: 'spec_core', size: 'wide', tone: 'teal',
          name: 'ارزیابی فیستول AV و دوز هپارین دیالیز',
          desc: 'چک‌لیست Thrill/Bruit و ایمنی دسترسی عروقی + بولوس و نگهداری هپارین',
          accent: '#14b8a6', tint: 'rgba(20,184,166,0.18)',
          statFn: () => 'AVF + هپارین'
        },
        {
          id: 'dia-comp', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'پروتکل بحران دیالیز (IDH / کرامپ / DDS)',
          desc: 'اقدامات فوری افت فشار حین دیالیز، آمبولی هوا و ثبت زمان مداخلات',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.18)',
          statFn: () => 'بحران IDH'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای دیالیز' },
          { id: 'spec_core', label: 'همودیالیز و نفرولوژی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'dia-uf', label: 'محاسبه UF و Kt/V', icon: 'dia-uf', primary: true },
          { tab: 'dia-access', label: 'فیستول AV و هپارین', icon: 'dia-access' },
          { tab: 'dia-comp', label: 'مدیریت بحران IDH', icon: 'dia-comp' }
        ]
      };
    }

    if (specId === 'oncology') {
      const shared = makeSharedWardTiles('oncology', 'انکولوژی');
      const tiles = [
        {
          id: 'onc-calc', cat: 'spec_core', size: 'wide', tone: 'violet',
          name: 'محاسبه‌گر BSA موستلر، کربوپلاتین AUC و ANC',
          desc: 'دبل‌چک دوز mg/m²، فرمول کالورت کربوپلاتین و هشدار نوتروپنی شدید (<۵۰۰)',
          accent: '#9333ea', tint: 'rgba(147,51,234,0.18)',
          statFn: () => 'BSA · AUC · ANC',
          liveFn: () => ({ kicker: 'دبل‌چک شیمی‌درمانی', big: 'BSA & ANC', note: 'محاسبه دقیق دوز سایتوتوکسیک و شمارش مطلق نوتروفیل' })
        },
        {
          id: 'onc-extrav', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'پروتکل نشت شیمی‌درمانی (Extravasation)',
          desc: 'تعیین کمپرس سرد/گرم مجاز و پادزهر اختصاصی آنتراسیکلین، وینکا و تاکسان',
          accent: '#e11d48', tint: 'rgba(225,29,72,0.18)',
          statFn: () => 'پادزهر نشت'
        },
        {
          id: 'onc-safety', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'باندل ۱ ساعته تب نوتروپنیک و ثبت CTCAE',
          desc: 'چک‌لیست Golden Hour تب نوتروپنیک و درجه‌بندی عوارض Grade 1–4',
          accent: '#f59e0b', tint: 'rgba(245,158,11,0.18)',
          statFn: () => 'تب نوتروپنیک'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای انکولوژی' },
          { id: 'spec_core', label: 'انکولوژی و شیمی‌درمانی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'onc-calc', label: 'محاسبه BSA و ANC', icon: 'onc-calc', primary: true },
          { tab: 'onc-extrav', label: 'پروتکل نشت دارو', icon: 'onc-extrav' },
          { tab: 'onc-safety', label: 'تب نوتروپنیک', icon: 'onc-safety' }
        ]
      };
    }

    if (specId === 'neuro') {
      const shared = makeSharedWardTiles('neuro', 'نورولوژی و استروک');
      const tiles = [
        {
          id: 'neu-nihss', cat: 'spec_core', size: 'wide', tone: 'indigo',
          name: 'مقیاس سکته مغزی NIHSS (۰–۴۲) و GCS/مردمک',
          desc: 'امتیازدهی ۱۱ حیطه استاندارد استروک حاد + گلاسکو و بررسی مردمک‌ها',
          accent: '#2563eb', tint: 'rgba(37,99,235,0.18)',
          statFn: () => 'NIHSS + GCS',
          liveFn: () => ({ kicker: 'واحد استروک کد ۷۲۴', big: 'NIHSS 0–42', note: 'ارزیابی سریع شدت استروک و سطح هوشیاری بیمار' })
        },
        {
          id: 'neu-tpa', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'کد ۷۲۴ — دوز Alteplase (tPA) و تایمر ۶۰ دقیقه',
          desc: 'محاسبه ۰.۹ mg/kg (۱۰٪ بولوس + ۹۰٪ انفوزیون)، چک ایمنی و Door-to-Needle',
          accent: '#e11d48', tint: 'rgba(225,29,72,0.18)',
          statFn: () => 'tPA 0.9mg/kg',
          liveFn: () => ({ kicker: 'زمان طلایی ترومبولیتیک', big: 'DTN ≤ 60m', note: 'محاسبه خودکار بولوس و انفوزیون Alteplase تا سقف ۹۰mg' })
        },
        {
          id: 'neu-icp', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'پایش CPP = MAP − ICP و ثبت حملات تشنج',
          desc: 'کنترل هدف CPP ۶۰–۷۰ mmHg + ثبت دقیق نوع و مدت حملات تشنج',
          accent: '#0284c7', tint: 'rgba(2,132,199,0.18)',
          statFn: () => 'CPP + تشنج'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای نورولوژی' },
          { id: 'spec_core', label: 'نورولوژی و استروک' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'neu-nihss', label: 'مقیاس NIHSS و GCS', icon: 'neu-nihss', primary: true },
          { tab: 'neu-tpa', label: 'دوز و تایمر tPA', icon: 'neu-tpa' },
          { tab: 'neu-icp', label: 'پایش CPP و تشنج', icon: 'neu-icp' }
        ]
      };
    }

    if (specId === 'ortho') {
      const shared = makeSharedWardTiles('ortho', 'ارتوپدی و سوختگی');
      const tiles = [
        {
          id: 'ort-6p', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'پایش نوروواسکولار 6P و هشدار کمپارتمان',
          desc: 'بررسی ۶ شاخص Pain/Pallor/Paresthesia/Paralysis/Pulseless/Poikilothermia',
          accent: '#b45309', tint: 'rgba(180,83,9,0.18)',
          statFn: () => '6P + کمپارتمان',
          liveFn: () => ({ kicker: 'ایمنی اندام ارتوپدی', big: 'چک 6P', note: 'تشخیص سریع سندرم کمپارتمان و اقدام فوری باز کردن گچ' })
        },
        {
          id: 'ort-burn', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'احیای مایع سوختگی پارکلند و هدف ادرار UOP',
          desc: 'محاسبه ۴×وزن×%TBSA با کسر زمان سپری‌شده و نرخ ۸ ساعته/۱۶ ساعته',
          accent: '#ea580c', tint: 'rgba(234,88,12,0.18)',
          statFn: () => 'پارکلند + UOP'
        },
        {
          id: 'ort-care', cat: 'spec_core', size: 'wide', tone: 'teal',
          name: 'مراقبت تراکشن، پین‌سایت و غربالگری DVT',
          desc: 'چک‌لیست وزنه‌های تراکشن، پین‌سایت استریل و علائم آمبولی چربی',
          accent: '#0d9488', tint: 'rgba(13,148,136,0.18)',
          statFn: () => 'تراکشن + DVT'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای ارتوپدی' },
          { id: 'spec_core', label: 'ارتوپدی و سوختگی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'ort-6p', label: 'پایش 6P کمپارتمان', icon: 'ort-6p', primary: true },
          { tab: 'ort-burn', label: 'مایع سوختگی پارکلند', icon: 'ort-burn' },
          { tab: 'ort-care', label: 'مراقبت تراکشن/گچ', icon: 'ort-care' }
        ]
      };
    }

    if (specId === 'psych') {
      const shared = makeSharedWardTiles('psych', 'روانپزشکی');
      const tiles = [
        {
          id: 'psy-risk', cat: 'spec_core', size: 'wide', tone: 'emerald',
          name: 'ارزیابی ریسک خودکشی (SAD PERSONS) و اتاق',
          desc: 'امتیاز ۱۰ شاخص خطر خودآسیبی + چک‌لیست ایمنی محیطی ضدآسیب (Ligature)',
          accent: '#4d7c0f', tint: 'rgba(77,124,15,0.18)',
          statFn: () => 'SAD PERSONS',
          liveFn: () => ({ kicker: 'ایمنی بیمار روانپزشکی', big: 'ارزیابی 0–10', note: 'تعیین سطح مشاهده پرستاری و ایمن‌سازی اتاق' })
        },
        {
          id: 'psy-restraint', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'تایمر ۱۵ دقیقه‌ای پایش قانونی مهار فیزیکی',
          desc: 'شمارش معکوس ۱۵ دقیقه با ثبت گردش خون اندام، تنفس، مایعات و رفتار',
          accent: '#ca8a04', tint: 'rgba(202,138,4,0.18)',
          statFn: () => 'چرخه ۱۵ دقیقه'
        },
        {
          id: 'psy-meds', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'غربالگر عوارض EPS / NMS / لیتیوم / کلوزاپین',
          desc: 'پایش فوری سندرم نورولپتیک بدخیم، دیستونی حاد، سمیت لیتیوم و ANC کلوزاپین',
          accent: '#e11d48', tint: 'rgba(225,29,72,0.18)',
          statFn: () => 'EPS · NMS'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای روانپزشکی' },
          { id: 'spec_core', label: 'روانپزشکی و ایمنی' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'psy-risk', label: 'ارزیابی SAD PERSONS', icon: 'psy-risk', primary: true },
          { tab: 'psy-restraint', label: 'پایش مهار ۱۵ دقیقه', icon: 'psy-restraint' },
          { tab: 'psy-meds', label: 'غربالگر EPS/NMS', icon: 'psy-meds' }
        ]
      };
    }

    if (specId === 'infectious') {
      const shared = makeSharedWardTiles('infectious', 'عفونی و کنترل عفونت');
      const tiles = [
        {
          id: 'inf-iso', cat: 'spec_core', size: 'wide', tone: 'rose',
          name: 'ماتریس ایزولاسیون و ترتیب Donning/Doffing PPE',
          desc: 'پروتکل اتاق فشار منفی/مثبت برای ایزوله هوایی، قطره‌ای، تماسی و محافظتی',
          accent: '#b91c1c', tint: 'rgba(185,28,28,0.18)',
          statFn: () => 'ایزوله + PPE',
          liveFn: () => ({ kicker: 'کنترل عفونت بیمارستانی', big: 'Airborne · PPE', note: 'مرجع سریع نوع اتاق، ماسک N95 و ترتیب صحیح PPE' })
        },
        {
          id: 'inf-sepsis', cat: 'spec_core', size: 'wide', tone: 'amber',
          name: 'غربالگری qSOFA و باندل ۱ ساعته سپسیس',
          desc: 'محاسبه qSOFA (۰–۳)، بولوس کریستالوئید 30 mL/kg و چک‌لیست Sepsis-3',
          accent: '#ea580c', tint: 'rgba(234,88,12,0.18)',
          statFn: () => 'qSOFA + 1h'
        },
        {
          id: 'inf-abx', cat: 'spec_core', size: 'wide', tone: 'cyan',
          name: 'برنامه‌ریز سطح سرمی آنتی‌بیوتیک (TDM)',
          desc: 'تعیین ساعت دقیق Trough/Peak ونکومایسین و آمینوگلیکوزیدها',
          accent: '#0891b2', tint: 'rgba(8,145,178,0.18)',
          statFn: () => 'Trough / Peak'
        },
        ...shared
      ];
      return {
        categories: [
          { id: 'all', label: 'همه ابزارهای عفونی' },
          { id: 'spec_core', label: 'عفونی و ایزولاسیون' },
          { id: 'sim3d', label: 'نقشه ۳D تخت‌ها' },
          { id: 'shared', label: 'شیفت و پرونده' },
          { id: 'admin', label: 'مدیریت' }
        ],
        tiles,
        sections: tiles.filter((t) => !t.isAction),
        heroCtas: [
          { tab: 'inf-iso', label: 'ماتریس ایزولاسیون PPE', icon: 'inf-iso', primary: true },
          { tab: 'inf-sepsis', label: 'سپسیس qSOFA', icon: 'inf-sepsis' },
          { tab: 'inf-abx', label: 'زمان‌بندی ونکومایسین', icon: 'inf-abx' }
        ]
      };
    }

    // Default: Cardiology & Cath Lab (100% existing catalog preserved)
    return {
      categories: METRO_CATEGORIES,
      tiles: ALL_METRO_TILES,
      sections: ALL_SECTIONS,
      heroCtas: null
    };
  }

  function getActiveSpec() {
    if (window.V46Specialties && typeof window.V46Specialties.getActive === 'function') {
      return window.V46Specialties.getActive();
    }
    return {
      id: 'cardio',
      nameFa: 'قلب و آنژیوگرافی',
      shortNameFa: 'قلب و CCU',
      taglineFa: 'منوی کاشی‌زنده با دسترسی فوری به استودیو قلب ۳D و PCI، اتاق کد ۹۹، پمپ سرنگ CCU، نقشه ۳D بخش، آزمایشگاه ریه، اعتباربخشی و هوش مصنوعی.'
    };
  }

  function getActiveCatalog() {
    return buildSpecialtyCatalog(getActiveSpec().id);
  }

  let activeMetroCat = 'all';
  let liveTileTimer = null;

  function getCurrentShiftInfo() {
    const h = new Date().getHours();
    if (h >= 7 && h < 14) return { label: 'شیفت صبح', greet: 'صبح به‌خیر همکار گرامی' };
    if (h >= 14 && h < 20) return { label: 'شیفت عصر', greet: 'عصر به‌خیر همکار گرامی' };
    return { label: 'شیفت شب', greet: 'خسته نباشید در شیفت شب' };
  }

  function getJalaliDateText() {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    } catch (e) {
      return document.getElementById('date')?.value || '';
    }
  }

  function computeLiveTelemetry() {
    const beds = (window.V46Specialties && window.V46Specialties.store)
      ? window.V46Specialties.store.get('ward_beds', [])
      : lsGet(LS.BEDS, []);
    const list = Array.isArray(beds) ? beds : [];
    const totalBeds = list.length;
    const configured3dBeds = (window.V46Specialties && window.V46Specialties.store)
      ? window.V46Specialties.store.getWardBedCount()
      : Math.max(6, totalBeds);
    const highRisk = list.filter((b) => (Number(b.news2) >= 5) || b.risk === 'danger' || b.st === 'crit' || b.st === 'بحرانی').length;

    let chartPct = 0;
    try {
      const audit = Core.evaluateChartCompleteness({
        patientName: document.getElementById('rep_adm_name')?.value || '',
        vitalsText: [
          document.getElementById('rep_dur_bp')?.value,
          document.getElementById('rep_dur_pr')?.value,
          document.getElementById('rep_dur_spo2')?.value
        ].filter(Boolean).join(' '),
        notesText: (document.getElementById('rep_dur_notes')?.value || '') + ' ' + (document.getElementById('rep_adm_notes')?.value || ''),
        nurseName: document.getElementById('repNurseName')?.value || '',
        hasSignature: Boolean(localStorage.getItem('CARDIAC_NURSE_SIGNATURE_IMG_V19'))
      });
      chartPct = audit.percent;
    } catch (e) {}

    return { totalBeds, configured3dBeds, highRisk, chartPct };
  }

  function ringOffset(pct) {
    const c = 176;
    const clamped = Math.max(0, Math.min(100, pct));
    return Math.round(c - (c * clamped) / 100);
  }

  // --------------------------------------------------------------------------
  // 3. Build Living Aurora, Metro Live Tiles Home Hub, Section Bar, Dock & Sheet
  // --------------------------------------------------------------------------
  let currentView = 'home';

  function mountAurora() {
    if (document.getElementById('v41Aurora')) return;
    const au = document.createElement('div');
    au.id = 'v41Aurora';
    au.setAttribute('aria-hidden', 'true');
    au.innerHTML = '<span class="v41-blob v41-b1"></span><span class="v41-blob v41-b2"></span><span class="v41-blob v41-b3"></span>';
    document.body.insertBefore(au, document.body.firstChild);
  }

  function enhanceHeader() {
    const hdr = document.querySelector('header');
    if (!hdr) return;

    if (!document.getElementById('v41HdrBackBtn')) {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.id = 'v41HdrBackBtn';
      backBtn.className = 'v41-hdr-back';
      backBtn.title = 'بازگشت به صفحه خانه کاشی‌زنده';
      backBtn.innerHTML = V41_ICONS.back + '<span class="v41-back-txt">خانه</span>';
      backBtn.onclick = () => openHome();
      hdr.insertBefore(backBtn, hdr.firstChild);
    }

    const h1 = hdr.querySelector('h1');
    if (h1) {
      const sm = h1.querySelector('small');
      if (sm) sm.textContent = 'v49';
      h1.title = 'بازگشت به صفحه خانه بخش فعال';
      h1.onclick = () => {
        if (window.V46Specialties && window.V46Specialties.isLauncherOpen && window.V46Specialties.isLauncherOpen()) {
          window.V46Specialties.closeLauncher(false);
        } else {
          openHome();
        }
      };
    }

    if (window.V46Specialties && typeof window.V46Specialties.mountHeaderSwitcherBtn === 'function') {
      window.V46Specialties.mountHeaderSwitcherBtn();
    }

    const errBtn = document.getElementById('headerErrorBtn');
    if (errBtn && !errBtn.dataset.v41Svg) {
      errBtn.dataset.v41Svg = '1';
      const badge = document.getElementById('headerErrBadge');
      errBtn.innerHTML = '<span class="v41-svg-ico" style="width:16px;height:16px;" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg></span><span>ثبت خطا</span>';
      if (badge) errBtn.appendChild(badge);
    }
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn && !themeBtn.dataset.v41Svg) {
      themeBtn.dataset.v41Svg = '1';
      themeBtn.innerHTML = '<span class="v41-svg-ico" style="width:16px;height:16px;" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="13.5" cy="6.5" r=".8" fill="currentColor"/><circle cx="17.5" cy="10.5" r=".8" fill="currentColor"/><circle cx="8.5" cy="7.5" r=".8" fill="currentColor"/><circle cx="6.5" cy="12.5" r=".8" fill="currentColor"/><path d="M12 2a10 10 0 0 0 0 20 2 2 0 0 0 2-2c0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.2a2 2 0 0 1 2-2h2.4A4.6 4.6 0 0 0 22 10.9C22 5.9 17.5 2 12 2z"/></svg></span><span class="theme-btn-lbl">تم</span>';
    }
    const searchBtn = document.getElementById('v39SearchTrigger');
    if (searchBtn && !searchBtn.dataset.v41Svg) {
      searchBtn.dataset.v41Svg = '1';
      searchBtn.innerHTML = '<span class="v41-svg-ico" style="width:16px;height:16px;" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span><span class="v39-search-lbl">جستجو</span>';
    }
  }

  const WORKSPACE_ICON_ALIAS = {
    'icu-vent': 'vent',
    'icu-vaso': 'vaso',
    'icu-scales': 'scales',
    'icu-bundles': 'bundle',
    'er-triage': 'triage',
    'er-code': 'code99',
    'er-trauma': 'trauma',
    'ms-io': 'io',
    'ms-wound': 'wound',
    'ms-surg': 'surg',
    'ms-insulin': 'insulin',
    'peds-dose': 'dose',
    'peds-vitals': 'vitals',
    'peds-nicu': 'nicu',
    'or-who': 'surg',
    'or-pacu': 'scales',
    'or-timer': 'timer',
    'ob-scores': 'obgyn',
    'ob-pph': 'io',
    'ob-ctg': 'vitals',
    'dia-uf': 'dialysis',
    'dia-access': 'vaso',
    'dia-comp': 'triage',
    'onc-calc': 'oncology',
    'onc-extrav': 'triage',
    'onc-safety': 'bundle',
    'neu-nihss': 'neuro',
    'neu-tpa': 'timer',
    'neu-icp': 'vitals',
    'ort-6p': 'ortho',
    'ort-burn': 'io',
    'ort-care': 'wound',
    'psy-risk': 'psych',
    'psy-restraint': 'timer',
    'psy-meds': 'dose',
    'inf-iso': 'infectious',
    'inf-sepsis': 'triage',
    'inf-abx': 'dose',
    'ward-shift': 'shift'
  };

  function getTileIcon(id) {
    if (id === 'cloud') {
      return '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg></span>';
    }
    if (id === 'billing') {
      return '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19"/><path d="M7 15h4"/></svg></span>';
    }
    if (V41_ICONS[id]) return V41_ICONS[id];
    const specIcons = window.V46Specialties && window.V46Specialties.icons;
    if (specIcons) {
      if (specIcons[id]) return specIcons[id];
      const mapped = WORKSPACE_ICON_ALIAS[id];
      if (mapped && specIcons[mapped]) return specIcons[mapped];
      if (mapped && V41_ICONS[mapped]) return V41_ICONS[mapped];
    }
    return V41_ICONS.home;
  }

  function applyMetroCategoryFilter(catId) {
    activeMetroCat = catId || 'all';
    const grid = document.getElementById('v43MetroGrid');
    const bar = document.getElementById('v43MetroBar');
    if (bar) {
      bar.querySelectorAll('.v43-cat-btn').forEach((btn) => {
        btn.classList.toggle('active', btn.getAttribute('data-cat') === activeMetroCat);
      });
    }
    if (!grid) return;
    let visibleIdx = 0;
    grid.querySelectorAll('.v43-live-tile').forEach((tile) => {
      const tCat = tile.getAttribute('data-cat');
      const match = activeMetroCat === 'all' || tCat === activeMetroCat;
      tile.classList.toggle('is-filtered-out', !match);
      if (match) {
        tile.style.setProperty('--tile-idx', String(visibleIdx++));
      }
    });
  }

  function attachMetroTiltPress(tile) {
    let cachedRect = null;
    let rafId = 0;
    let lastEv = null;
    const reset = () => {
      cachedRect = null;
      tile.style.setProperty('--tilt-x', '0deg');
      tile.style.setProperty('--tilt-y', '0deg');
    };
    const applyTilt = (ev) => {
      if (window.__v49IsScrolling || document.body.classList.contains('v41-motion-low') || document.body.classList.contains('v45-gfx-lite')) return;
      if (!cachedRect) cachedRect = tile.getBoundingClientRect();
      if (!cachedRect.width || !cachedRect.height) return;
      const nx = ((ev.clientX - cachedRect.left) / cachedRect.width) - 0.5;
      const ny = ((ev.clientY - cachedRect.top) / cachedRect.height) - 0.5;
      tile.style.setProperty('--tilt-x', (-ny * 7.5).toFixed(2) + 'deg');
      tile.style.setProperty('--tilt-y', (nx * 7.5).toFixed(2) + 'deg');
    };
    tile.addEventListener('pointerdown', (ev) => {
      cachedRect = tile.getBoundingClientRect();
      applyTilt(ev);
    }, { passive: true });
    tile.addEventListener('pointermove', (ev) => {
      if (ev.pointerType !== 'mouse' || window.__v49IsScrolling) return;
      lastEv = ev;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (lastEv) applyTilt(lastEv);
      });
    }, { passive: true });
    tile.addEventListener('pointerup', reset, { passive: true });
    tile.addEventListener('pointercancel', reset, { passive: true });
    tile.addEventListener('pointerleave', reset, { passive: true });
  }

  function startLiveTileScheduler() {
    if (liveTileTimer) {
      window.clearInterval(liveTileTimer);
      liveTileTimer = null;
    }
    const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    liveTileTimer = window.setInterval(() => {
      if (document.hidden || currentView !== 'home' || document.body.classList.contains('v41-motion-low') || document.body.classList.contains('v45-gfx-lite')) return;
      const grid = document.getElementById('v43MetroGrid');
      if (!grid) return;
      const candidates = Array.from(grid.querySelectorAll('.v43-live-tile[data-has-live="1"]:not(.is-filtered-out)'));
      if (!candidates.length) return;

      // Pick 1–2 random live tiles to smoothly flip/unflip like Windows Phone Start screen
      const pick = candidates[Math.floor(Math.random() * candidates.length)];
      if (!pick || pick.matches(':hover')) return;
      pick.classList.toggle('is-flipped');
    }, 3600);
  }

  function buildHeroVisualRibbon(specId) {
    if (specId === 'cardio') {
      return ''
        + '      <div class="v41-hero-ecg" aria-hidden="true">'
        + '        <svg viewBox="0 0 640 36" preserveAspectRatio="none">'
        + '          <path class="v41-hero-ecg-bg" d="M0 20 H70 L82 14 L92 20 H112 L120 4 L128 33 L136 16 L146 20 H210 L222 14 L232 20 H252 L260 4 L268 33 L276 16 L286 20 H360 L372 14 L382 20 H402 L410 4 L418 33 L426 16 L436 20 H510 L522 14 L532 20 H552 L560 4 L568 33 L576 16 L586 20 H640"/>'
        + '          <path class="v41-hero-ecg-live" d="M0 20 H70 L82 14 L92 20 H112 L120 4 L128 33 L136 16 L146 20 H210 L222 14 L232 20 H252 L260 4 L268 33 L276 16 L286 20 H360 L372 14 L382 20 H402 L410 4 L418 33 L426 16 L436 20 H510 L522 14 L532 20 H552 L560 4 L568 33 L576 16 L586 20 H640"/>'
        + '        </svg>'
        + '      </div>';
    }
    if (specId === 'icu') {
      return ''
        + '      <div class="v46-hero-ribbon is-icu" aria-hidden="true">'
        + '        <svg viewBox="0 0 640 38" preserveAspectRatio="none">'
        + '          <path class="v46-rib-bg" d="M0 30 H48 L60 10 Q72 8 104 12 L116 30 H208 L220 10 Q232 8 264 12 L276 30 H368 L380 10 Q392 8 424 12 L436 30 H528 L540 10 Q552 8 584 12 L596 30 H640"/>'
        + '          <path class="v46-rib-live" d="M0 30 H48 L60 10 Q72 8 104 12 L116 30 H208 L220 10 Q232 8 264 12 L276 30 H368 L380 10 Q392 8 424 12 L436 30 H528 L540 10 Q552 8 584 12 L596 30 H640"/>'
        + '          <path class="v46-rib-secondary" d="M0 35 H62 L70 21 H122 L128 35 H222 L230 21 H282 L288 35 H382 L390 21 H442 L448 35 H542 L550 21 H602 L608 35 H640"/>'
        + '        </svg>'
        + '        <span class="v46-rib-tag">Paw · EtCO2</span>'
        + '      </div>';
    }
    if (specId === 'er') {
      return ''
        + '      <div class="v46-hero-ribbon is-er" aria-hidden="true">'
        + '        <div class="v46-esi-strip">'
        + '          <span class="v46-esi-seg s1">ESI 1</span>'
        + '          <span class="v46-esi-seg s2">ESI 2</span>'
        + '          <span class="v46-esi-seg s3">ESI 3</span>'
        + '          <span class="v46-esi-seg s4">ESI 4</span>'
        + '          <span class="v46-esi-seg s5">ESI 5</span>'
        + '        </div>'
        + '      </div>';
    }
    if (specId === 'medsurg') {
      return ''
        + '      <div class="v46-hero-ribbon is-medsurg" aria-hidden="true">'
        + '        <svg viewBox="0 0 640 36" preserveAspectRatio="none">'
        + '          <path class="v46-rib-bg" d="M0 24 C80 12, 140 28, 220 16 C300 6, 370 26, 450 15 C520 7, 580 22, 640 14"/>'
        + '          <path class="v46-rib-live" d="M0 24 C80 12, 140 28, 220 16 C300 6, 370 26, 450 15 C520 7, 580 22, 640 14"/>'
        + '          <path class="v46-rib-secondary" d="M0 28 C90 22, 160 32, 240 24 C320 18, 400 30, 480 22 C550 16, 600 26, 640 22"/>'
        + '        </svg>'
        + '        <span class="v46-rib-tag">I&amp;O · Braden</span>'
        + '      </div>';
    }
    if (specId === 'peds') {
      return ''
        + '      <div class="v46-hero-ribbon is-peds" aria-hidden="true">'
        + '        <svg viewBox="0 0 640 36" preserveAspectRatio="none">'
        + '          <path class="v46-rib-bg" d="M0 30 Q140 26 280 20 T520 10 L640 6"/>'
        + '          <path class="v46-rib-live" d="M0 30 Q140 26 280 20 T520 10 L640 6"/>'
        + '          <circle class="v46-rib-dot" cx="120" cy="27" r="3"/>'
        + '          <circle class="v46-rib-dot" cx="280" cy="20" r="3"/>'
        + '          <circle class="v46-rib-dot" cx="440" cy="13" r="3"/>'
        + '          <circle class="v46-rib-dot" cx="580" cy="8" r="3.5"/>'
        + '        </svg>'
        + '        <span class="v46-rib-tag">PALS · Growth</span>'
        + '      </div>';
    }
    const RIBBON_META = {
      or: { tag: 'WHO · PACU Aldrete', path: 'M0 24 H90 L110 12 L130 24 H250 L270 10 L290 24 H420 L440 12 L460 24 H640' },
      obgyn: { tag: 'CTG · Apgar · QBL', path: 'M0 18 Q40 8 80 18 T160 18 T240 18 T320 18 T400 18 T480 18 T560 18 T640 18' },
      dialysis: { tag: 'UF Rate · Kt/V', path: 'M0 28 C70 28 90 10 160 10 C230 10 250 28 320 28 C390 28 410 10 480 10 C550 10 570 28 640 28' },
      oncology: { tag: 'BSA · ANC · Chemo', path: 'M0 26 L120 22 L240 14 L360 18 L480 10 L640 8' },
      neuro: { tag: 'NIHSS · tPA · EEG', path: 'M0 20 L32 10 L54 28 L86 12 L118 24 L152 8 L190 26 L230 14 L270 22 L310 10 L350 28 L395 14 L445 24 L495 10 L545 26 L595 14 L640 20' },
      ortho: { tag: '6P · Parkland · Cast', path: 'M0 24 H110 L130 16 H250 L270 24 H390 L410 16 H530 L550 24 H640' },
      psych: { tag: 'Safety · 15m Check', path: 'M0 22 Q160 12 320 22 T640 16' },
      infectious: { tag: 'Isolation · Sepsis-3', path: 'M0 26 H80 L96 10 L112 26 H240 L256 10 L272 26 H410 L426 10 L442 26 H640' }
    };
    const rm = RIBBON_META[specId] || { tag: 'Clinical Monitor', path: 'M0 20 Q160 10 320 20 T640 20' };
    return ''
      + '      <div class="v46-hero-ribbon is-' + esc(specId) + '" aria-hidden="true">'
      + '        <svg viewBox="0 0 640 36" preserveAspectRatio="none">'
      + '          <path class="v46-rib-bg" d="' + rm.path + '"/>'
      + '          <path class="v46-rib-live" d="' + rm.path + '"/>'
      + '        </svg>'
      + '        <span class="v46-rib-tag">' + esc(rm.tag) + '</span>'
      + '      </div>';
  }

  const ICU_VENT_PRESETS = [
    { id: 'ards', label: 'ARDSNet 6 mL/kg', vt: '6 mL/kg IBW', peep: '10–14 cmH2O', fio2: '40–60%', note: 'حفاظت ریوی: فشار پلاتو ≤ 30 و Driving Pressure ≤ 15' },
    { id: 'acvc', label: 'AC-VC استاندارد', vt: '7–8 mL/kg IBW', peep: '5–8 cmH2O', fio2: '35–50%', note: 'تهویه پایه در ریه با کمپلیانس طبیعی؛ پایش EtCO2 35–45' },
    { id: 'psv', label: 'PSV / جداسازی', vt: 'حمایت 8–10 cmH2O', peep: '5 cmH2O', fio2: '≤ 40%', note: 'آزمون تنفس خودبه‌خودی (SBT) و بررسی RSBI < 105' },
    { id: 'niv', label: 'BiPAP / NIV', vt: 'IPAP 12–16', peep: 'EPAP 5–8', fio2: 'تیتر SpO2 88–92%', note: 'مناسب COPD و ادم ریوی حاد؛ کنترل نشت ماسک و ABG یک‌ساعته' }
  ];

  const ER_ESI_LEVELS = [
    { lvl: 1, label: 'ESI 1 احیا', color: '#ef4444', wait: 'فوری (۰ دقیقه)', desc: 'تهدید فوری حیات یا نیاز به اقدام نجات‌بخش (ایست قلبی/تنفسی، SpO2 < 90%، شوک شدید).' },
    { lvl: 2, label: 'ESI 2 اورژانسی', color: '#f97316', wait: 'حداکثر ۱۰ دقیقه', desc: 'پرخطر، درد شدید، افت هوشیاری جدید یا علائم حیاتی بحرانی؛ انتقال مستقیم به تخت پایش.' },
    { lvl: 3, label: 'ESI 3 فوری', color: '#eab308', wait: 'تا ۳۰ دقیقه', desc: 'نیازمند ۲ یا بیشتر منبع پاراکلینیک/درمانی (آزمایش، تصویربرداری، سرم IV) با علائم پایدار.' },
    { lvl: 4, label: 'ESI 4 نیمه‌فوری', color: '#22c55e', wait: 'تا ۶۰ دقیقه', desc: 'نیازمند فقط ۱ منبع تشخیصی یا درمانی ساده (مثلاً یک گرافی ساده یا بخیه سطحی).' },
    { lvl: 5, label: 'ESI 5 غیرفوری', color: '#38bdf8', wait: 'سرپایی', desc: 'بدون نیاز به منبع پاراکلینیک؛ معاینه و نسخه سرپایی بدون علائم خطر.' }
  ];

  const PEDS_AGE_GROUPS = [
    { id: 'nb', label: 'نوزاد', hr: '100–160', rr: '30–60', sbp: '60–80', note: 'هیپوگلیسمی و هیپوترمی را در اولویت پایش قرار دهید.' },
    { id: 'inf', label: 'شیرخوار', hr: '100–160', rr: '30–50', sbp: '70–95', note: 'برادیکاردی زیر ۱۰۰ نشانه هیپوکسی جدی است.' },
    { id: 'tod', label: 'نوپا (۱–۳ سال)', hr: '90–150', rr: '24–40', sbp: '80–100', note: 'فشار سیستولیک افت < 70 + (2×سن) معیار هیپوتانسیون PALS.' },
    { id: 'pre', label: 'پیش‌دبستانی', hr: '80–140', rr: '22–34', sbp: '85–105', note: 'محاسبه دوز داروها صرفاً بر اساس وزن دقیق (mg/kg).' },
    { id: 'sch', label: 'مدرسه (۶–۱۲)', hr: '70–120', rr: '18–30', sbp: '90–115', note: 'ارزیابی درد با مقیاس چهره/عددی و کنترل تعادل مایعات.' },
    { id: 'ado', label: 'نوجوان', hr: '60–100', rr: '12–20', sbp: '100–125', note: 'محدوده علائم حیاتی نزدیک به بزرگسال با حفظ سقف دوز.' }
  ];

  function buildSpecialtyShowcaseHtml(specId) {
    if (specId === 'cardio') return '';
    const store = window.V46Specialties && window.V46Specialties.store;

    if (specId === 'icu') {
      const p0 = ICU_VENT_PRESETS[0];
      return ''
        + '<section class="v46-showcase-card is-icu" id="v46SpecialtyShowcaseCard" aria-label="پیش‌نمایش زنده مراقبت‌های ویژه">'
        + '  <div class="v46-sc-head">'
        + '    <div>'
        + '      <div class="v46-sc-kicker">میز کار زنده ICU / CCU · ونتیلاتور و کاپنوگرافی</div>'
        + '      <h3 class="v46-sc-title">مانیتور سریع مدهای ونتیلاتور و آزمایشگاه ریه ۳D</h3>'
        + '    </div>'
        + '    <div class="v46-sc-actions">'
        + '      <button type="button" class="v46-sc-cta is-primary" data-v41-open-tab="lung3d">آزمایشگاه ریه ۳D</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="icu-vent">ونتیلاتور و ABG</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="icu-vaso">محاسبه وازوپرسور</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-sc-pills" role="group" aria-label="انتخاب مد ونتیلاتور">'
        + ICU_VENT_PRESETS.map((p, idx) => (
            '<button type="button" class="v46-sc-pill' + (idx === 0 ? ' is-active' : '') + '" data-sc-icu="' + p.id + '">' + esc(p.label) + '</button>'
          )).join('')
        + '  </div>'
        + '  <div class="v46-sc-body">'
        + '    <div class="v46-sc-metrics">'
        + '      <div class="v46-sc-metric"><span>حجم جاری / حمایت</span><strong class="v41-num" id="v46ScIcuVt">' + esc(p0.vt) + '</strong></div>'
        + '      <div class="v46-sc-metric"><span>PEEP / EPAP</span><strong class="v41-num" id="v46ScIcuPeep">' + esc(p0.peep) + '</strong></div>'
        + '      <div class="v46-sc-metric"><span>FiO2 هدف</span><strong class="v41-num" id="v46ScIcuFio2">' + esc(p0.fio2) + '</strong></div>'
        + '    </div>'
        + '    <p class="v46-sc-note" id="v46ScIcuNote">' + esc(p0.note) + '</p>'
        + '  </div>'
        + '</section>';
    }

    if (specId === 'er') {
      const queue = store ? store.get('er_triage_queue', []) : [];
      const qCount = Array.isArray(queue) ? queue.length : 0;
      const e0 = ER_ESI_LEVELS[0];
      return ''
        + '<section class="v46-showcase-card is-er" id="v46SpecialtyShowcaseCard" aria-label="پایش سریع تریاژ اورژانس">'
        + '  <div class="v46-sc-head">'
        + '    <div>'
        + '      <div class="v46-sc-kicker">اتاق عملیات اورژانس · صف فعلی تریاژ: <b class="v41-num">' + qCount + '</b> بیمار</div>'
        + '      <h3 class="v46-sc-title">راهنمای تعاملی سطح‌بندی ۵ سطحی ESI و کد احیا</h3>'
        + '    </div>'
        + '    <div class="v46-sc-actions">'
        + '      <button type="button" class="v46-sc-cta is-primary" data-v41-open-tab="er-triage">تریاژ ESI</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="er-code">تایمر کد احیا</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-sc-pills" role="group" aria-label="انتخاب سطح تریاژ ESI">'
        + ER_ESI_LEVELS.map((e, idx) => (
            '<button type="button" class="v46-sc-pill' + (idx === 0 ? ' is-active' : '') + '" data-sc-esi="' + e.lvl + '" style="--esi-col:' + e.color + ';">'
            + '<span class="v46-sc-dot" style="background:' + e.color + ';"></span>' + esc(e.label) + '</button>'
          )).join('')
        + '  </div>'
        + '  <div class="v46-sc-body">'
        + '    <div class="v46-sc-metrics">'
        + '      <div class="v46-sc-metric"><span>سطح انتخابی</span><strong id="v46ScErLvl" style="color:' + e0.color + ';">' + esc(e0.label) + '</strong></div>'
        + '      <div class="v46-sc-metric"><span>زمان هدف ویزیت</span><strong id="v46ScErWait">' + esc(e0.wait) + '</strong></div>'
        + '      <div class="v46-sc-metric"><span>بیماران در صف</span><strong class="v41-num">' + qCount + ' نفر</strong></div>'
        + '    </div>'
        + '    <p class="v46-sc-note" id="v46ScErDesc">' + esc(e0.desc) + '</p>'
        + '  </div>'
        + '</section>';
    }

    if (specId === 'medsurg') {
      const entries = store ? store.get('medsurg_io_log', []) : [];
      const list = Array.isArray(entries) ? entries : [];
      const totalIn = list.filter((e) => e.dir === 'in').reduce((s, e) => s + Number(e.ml || 0), 0);
      const totalOut = list.filter((e) => e.dir === 'out').reduce((s, e) => s + Number(e.ml || 0), 0);
      const net = totalIn - totalOut;
      const maxVol = Math.max(100, totalIn + totalOut);
      const inPct = totalIn + totalOut > 0 ? Math.round((totalIn / maxVol) * 100) : 50;
      const br = store ? store.get('medsurg_braden', { sens: 3, moist: 3, act: 3, mob: 3, nutr: 3, fric: 2 }) : { sens: 3, moist: 3, act: 3, mob: 3, nutr: 3, fric: 2 };
      const brScore = Number(br.sens || 3) + Number(br.moist || 3) + Number(br.act || 3) + Number(br.mob || 3) + Number(br.nutr || 3) + Number(br.fric || 2);
      const brRisk = brScore <= 12 ? 'پرخطر زخم بستر' : (brScore <= 14 ? 'خطر متوسط' : 'خطر پایین');
      const drains = store ? store.get('medsurg_drains', []) : [];
      const drainCount = Array.isArray(drains) ? drains.length : 0;

      return ''
        + '<section class="v46-showcase-card is-medsurg" id="v46SpecialtyShowcaseCard" aria-label="خلاصه زنده داخلی و جراحی">'
        + '  <div class="v46-sc-head">'
        + '    <div>'
        + '      <div class="v46-sc-kicker">داشبورد زنده داخلی و جراحی · I&amp;O، Braden و درن‌ها</div>'
        + '      <h3 class="v46-sc-title">وضعیت تعادل مایعات شیفت و ریسک پوستی</h3>'
        + '    </div>'
        + '    <div class="v46-sc-actions">'
        + '      <button type="button" class="v46-sc-cta is-primary" data-v41-open-tab="ms-io">ثبت I&amp;O</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="ms-wound">Braden و درن</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="ms-surg">چک‌لیست جراحی</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-sc-iobar" aria-label="نسبت ورودی به خروجی">'
        + '    <div class="v46-sc-iobar-in" style="width:' + inPct + '%;"></div>'
        + '  </div>'
        + '  <div class="v46-sc-body">'
        + '    <div class="v46-sc-metrics">'
        + '      <div class="v46-sc-metric"><span>ورودی / خروجی</span><strong class="v41-num">' + totalIn + ' / ' + totalOut + ' mL</strong></div>'
        + '      <div class="v46-sc-metric"><span>بیلان خالص</span><strong class="v41-num">' + (net >= 0 ? '+' : '') + net + ' mL</strong></div>'
        + '      <div class="v46-sc-metric"><span>امتیاز Braden</span><strong><span class="v41-num">' + brScore + '</span> · ' + esc(brRisk) + '</strong></div>'
        + '      <div class="v46-sc-metric"><span>درن‌های ثبت‌شده</span><strong class="v41-num">' + drainCount + ' مورد</strong></div>'
        + '    </div>'
        + '  </div>'
        + '</section>';
    }

    if (specId === 'peds') {
      const g0 = PEDS_AGE_GROUPS[1];
      return ''
        + '<section class="v46-showcase-card is-peds" id="v46SpecialtyShowcaseCard" aria-label="مرجع زنده علائم حیاتی اطفال">'
        + '  <div class="v46-sc-head">'
        + '    <div>'
        + '      <div class="v46-sc-kicker">مرجع سریع PALS و NICU · رنج طبیعی بر حسب سن</div>'
        + '      <h3 class="v46-sc-title">انتخاب گروه سنی کودک برای بررسی سریع HR / RR / SBP</h3>'
        + '    </div>'
        + '    <div class="v46-sc-actions">'
        + '      <button type="button" class="v46-sc-cta is-primary" data-v41-open-tab="peds-dose">دوز mg/kg</button>'
        + '      <button type="button" class="v46-sc-cta" data-v41-open-tab="peds-nicu">بیلی و FLACC</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-sc-pills" role="group" aria-label="انتخاب گروه سنی اطفال">'
        + PEDS_AGE_GROUPS.map((g, idx) => (
            '<button type="button" class="v46-sc-pill' + (idx === 1 ? ' is-active' : '') + '" data-sc-peds="' + g.id + '">' + esc(g.label) + '</button>'
          )).join('')
        + '  </div>'
        + '  <div class="v46-sc-body">'
        + '    <div class="v46-sc-metrics">'
        + '      <div class="v46-sc-metric"><span>ضربان قلب (HR)</span><strong class="v41-num" id="v46ScPedsHr">' + esc(g0.hr) + ' /min</strong></div>'
        + '      <div class="v46-sc-metric"><span>تنفس (RR)</span><strong class="v41-num" id="v46ScPedsRr">' + esc(g0.rr) + ' /min</strong></div>'
        + '      <div class="v46-sc-metric"><span>فشار سیستولیک (SBP)</span><strong class="v41-num" id="v46ScPedsSbp">' + esc(g0.sbp) + ' mmHg</strong></div>'
        + '    </div>'
        + '    <p class="v46-sc-note" id="v46ScPedsNote">' + esc(g0.note) + '</p>'
        + '  </div>'
        + '</section>';
    }

    const EXT_SHOWCASE = {
      or: {
        kicker: 'میز کار زنده اتاق عمل و ریکاوری PACU',
        title: 'کنترل لحظه‌ای ایمنی جراحی WHO، شمارش استریل و ترخیص Aldrete',
        ctas: [
          { tab: 'or-who', lbl: 'چک WHO و شمارش', primary: true },
          { tab: 'or-pacu', lbl: 'مقیاس Aldrete' },
          { tab: 'or-timer', lbl: 'تایمر تورنیکت' }
        ],
        metrics: [
          { lbl: 'مراحل ایمنی', val: 'Sign-In / Time-Out / Sign-Out' },
          { lbl: 'معیار ترخیص PACU', val: 'Aldrete ≥ 9/10' },
          { lbl: 'آلارم تورنیکت', val: '60 / 90 / 120 min' }
        ],
        note: 'شمارش کامل گاز، سوزن و ابزار پیش از بستن موضع عمل و ثبت دوز مجدد آنتی‌بیوتیک هر ۴ ساعت.'
      },
      obgyn: {
        kicker: 'میز کار زنده بلوک زایمان، زنان و مامایی',
        title: 'پایش فوری نوزاد (آپگار)، خونریزی مامایی QBL و نوار قلب جنین CTG',
        ctas: [
          { tab: 'ob-scores', lbl: 'آپگار و بیشاپ', primary: true },
          { tab: 'ob-pph', lbl: 'پایش PPH / MgSO4' },
          { tab: 'ob-ctg', lbl: 'تفسیر CTG' }
        ],
        metrics: [
          { lbl: 'آستانه هشدار PPH', val: '≥ 500 / 1000 / 1500 mL' },
          { lbl: 'آنتی‌دوت MgSO4', val: 'کلسیم گلوکونات ۱g' },
          { lbl: 'هدف FHR نرمال', val: '110–160 bpm' }
        ],
        note: 'دسترسی تک‌کلیک به ثبت تجمعی خونریزی، ارزیابی سمیت سولفات منیزیم و پروتکل احیای داخل رحمی.'
      },
      dialysis: {
        kicker: 'میز کار زنده همودیالیز و نفرولوژی',
        title: 'کنترل ایمن نرخ اولترافیلتراسیون، کفایت Kt/V و دسترسی عروقی AVF',
        ctas: [
          { tab: 'dia-uf', lbl: 'محاسبه UF و Kt/V', primary: true },
          { tab: 'dia-access', lbl: 'فیستول AV و هپارین' },
          { tab: 'dia-comp', lbl: 'پروتکل بحران IDH' }
        ],
        metrics: [
          { lbl: 'سقف ایمن UFR', val: '≤ 13 mL/kg/hr' },
          { lbl: 'هدف کفایت دیالیز', val: 'URR ≥ 65% · Kt/V ≥ 1.2' },
          { lbl: 'پایش فیستول', val: 'Thrill + Bruit' }
        ],
        note: 'محاسبه دقیق برداشت مایع بر اساس وزن خشک و مدیریت سریع افت فشار IDH، کرامپ و سندرم عدم تعادل.'
      },
      oncology: {
        kicker: 'میز کار زنده انکولوژی و ایمنی شیمی‌درمانی',
        title: 'دبل‌چک مستقل دوز BSA/Calvert، پایش ANC و پروتکل اورژانس نشت دارو',
        ctas: [
          { tab: 'onc-calc', lbl: 'BSA / AUC / ANC', primary: true },
          { tab: 'onc-extrav', lbl: 'پروتکل نشت دارو' },
          { tab: 'onc-safety', lbl: 'باندل تب نوتروپنیک' }
        ],
        metrics: [
          { lbl: 'آستانه نوتروپنی شدید', val: 'ANC < 500' },
          { lbl: 'ساعت طلایی تب', val: 'آنتی‌بیوتیک IV ≤ 60m' },
          { lbl: 'نشت آنتراسیکلین', val: 'کمپرس سرد + دکسرازوکسان' }
        ],
        note: 'تمام دوزهای سایتوتوکسیک پیش از انفوزیون باید توسط دو پرستار مستقل دبل‌چک شوند.'
      },
      neuro: {
        kicker: 'میز کار زنده واحد استروک (کد ۷۲۴) و نورولوژی',
        title: 'ارزیابی سریع NIHSS/GCS، زمان طلایی tPA و پایش فشار خونرسانی مغزی CPP',
        ctas: [
          { tab: 'neu-nihss', lbl: 'NIHSS و GCS', primary: true },
          { tab: 'neu-tpa', lbl: 'دوز و تایمر tPA' },
          { tab: 'neu-icp', lbl: 'پایش CPP و تشنج' }
        ],
        metrics: [
          { lbl: 'هدف Door-to-Needle', val: '≤ 60 دقیقه' },
          { lbl: 'دوز Alteplase', val: '0.9 mg/kg (سقف 90mg)' },
          { lbl: 'هدف خونرسانی مغز', val: 'CPP 60–70 mmHg' }
        ],
        note: 'پایش مداوم فشار خون زیر 180/105 پس از تزریق ترومبولیتیک و بررسی دیسفاژی پیش از تغذیه خوراکی.'
      },
      ortho: {
        kicker: 'میز کار زنده ارتوپدی، تروما و سوختگی',
        title: 'تشخیص زودرس سندرم کمپارتمان (6P)، احیای پارکلند و مراقبت تراکشن',
        ctas: [
          { tab: 'ort-6p', lbl: 'پایش 6P کمپارتمان', primary: true },
          { tab: 'ort-burn', lbl: 'محاسبه پارکلند' },
          { tab: 'ort-care', lbl: 'تراکشن و DVT' }
        ],
        metrics: [
          { lbl: 'پایش عروقی-عصبی', val: '6P هر ۱–۲ ساعت' },
          { lbl: 'فرمول سوختگی', val: '4 mL × kg × %TBSA' },
          { lbl: 'هدف ادرار سوختگی', val: '≥ 0.5 mL/kg/hr' }
        ],
        note: 'در شک به سندرم کمپارتمان، اندام را هم‌سطح قلب نگه دارید و جهت باز کردن گچ فوراً با ارتوپد هماهنگ شوید.'
      },
      psych: {
        kicker: 'میز کار زنده روانپزشکی و سلامت روان',
        title: 'ارزیابی ریسک خودکشی SAD PERSONS، پایش ۱۵ دقیقه‌ای مهار و عوارض EPS/NMS',
        ctas: [
          { tab: 'psy-risk', lbl: 'ارزیابی SAD PERSONS', primary: true },
          { tab: 'psy-restraint', lbl: 'تایمر مهار ۱۵ دقیقه' },
          { tab: 'psy-meds', lbl: 'غربالگر EPS / NMS' }
        ],
        metrics: [
          { lbl: 'مستندسازی مهار', val: 'پایش الزامی هر ۱۵ دقیقه' },
          { lbl: 'سطح سمیت لیتیوم', val: 'هشدار > 1.5 mEq/L' },
          { lbl: 'ایمنی اتاق', val: 'چک Ligature-Free' }
        ],
        note: 'اولویت نخست در بخش روانپزشکی حفظ ایمنی جسمی بیمار، کرامت انسانی و ثبت دقیق مشاهدات ۱۵ دقیقه‌ای است.'
      },
      infectious: {
        kicker: 'میز کار زنده عفونی و کنترل عفونت بیمارستانی',
        title: 'ماتریس ایزولاسیون و PPE، باندل ۱ ساعته سپسیس و برنامه‌ریز TDM آنتی‌بیوتیک',
        ctas: [
          { tab: 'inf-iso', lbl: 'ماتریس ایزولاسیون', primary: true },
          { tab: 'inf-sepsis', lbl: 'سپسیس qSOFA' },
          { tab: 'inf-abx', lbl: 'سطح سرمی TDM' }
        ],
        metrics: [
          { lbl: 'ایزوله هوایی', val: 'فشار منفی + N95' },
          { lbl: 'باندل سپسیس', val: 'کشت + ABX + 30mL/kg ≤ 1h' },
          { lbl: 'Trough ونکومایسین', val: '۳۰ دقیقه قبل دوز ۴ام' }
        ],
        note: 'رعایت دقیق ترتیب Donning و Doffing وسایل حفاظت فردی کلید پیشگیری از انتقال عفونت‌های بیمارستانی است.'
      }
    };

    const sc = EXT_SHOWCASE[specId];
    if (!sc) return '';
    return ''
      + '<section class="v46-showcase-card is-' + esc(specId) + '" id="v46SpecialtyShowcaseCard" aria-label="' + esc(sc.kicker) + '">'
      + '  <div class="v46-sc-head">'
      + '    <div>'
      + '      <div class="v46-sc-kicker">' + esc(sc.kicker) + '</div>'
      + '      <h3 class="v46-sc-title">' + esc(sc.title) + '</h3>'
      + '    </div>'
      + '    <div class="v46-sc-actions">'
      + sc.ctas.map((c) => '<button type="button" class="v46-sc-cta' + (c.primary ? ' is-primary' : '') + '" data-v41-open-tab="' + esc(c.tab) + '">' + esc(c.lbl) + '</button>').join('')
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-sc-body">'
      + '    <div class="v46-sc-metrics">'
      + sc.metrics.map((m) => '<div class="v46-sc-metric"><span>' + esc(m.lbl) + '</span><strong class="v41-num">' + esc(m.val) + '</strong></div>').join('')
      + '    </div>'
      + '    <p class="v46-sc-note">' + esc(sc.note) + '</p>'
      + '  </div>'
      + '</section>';
  }

  function bindSpecialtyShowcase(home, specId) {
    if (!home || specId === 'cardio') return;
    if (specId === 'icu') {
      home.querySelectorAll('[data-sc-icu]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute('data-sc-icu');
          const p = ICU_VENT_PRESETS.find((x) => x.id === id);
          if (!p) return;
          home.querySelectorAll('[data-sc-icu]').forEach((b) => b.classList.toggle('is-active', b === btn));
          const vt = document.getElementById('v46ScIcuVt');
          const peep = document.getElementById('v46ScIcuPeep');
          const fio2 = document.getElementById('v46ScIcuFio2');
          const note = document.getElementById('v46ScIcuNote');
          if (vt) vt.textContent = p.vt;
          if (peep) peep.textContent = p.peep;
          if (fio2) fio2.textContent = p.fio2;
          if (note) note.textContent = p.note;
        };
      });
    } else if (specId === 'er') {
      home.querySelectorAll('[data-sc-esi]').forEach((btn) => {
        btn.onclick = () => {
          const lvl = Number(btn.getAttribute('data-sc-esi'));
          const e = ER_ESI_LEVELS.find((x) => x.lvl === lvl);
          if (!e) return;
          home.querySelectorAll('[data-sc-esi]').forEach((b) => b.classList.toggle('is-active', b === btn));
          const elLvl = document.getElementById('v46ScErLvl');
          const elWait = document.getElementById('v46ScErWait');
          const elDesc = document.getElementById('v46ScErDesc');
          if (elLvl) { elLvl.textContent = e.label; elLvl.style.color = e.color; }
          if (elWait) elWait.textContent = e.wait;
          if (elDesc) elDesc.textContent = e.desc;
        };
      });
    } else if (specId === 'peds') {
      home.querySelectorAll('[data-sc-peds]').forEach((btn) => {
        btn.onclick = () => {
          const id = btn.getAttribute('data-sc-peds');
          const g = PEDS_AGE_GROUPS.find((x) => x.id === id);
          if (!g) return;
          home.querySelectorAll('[data-sc-peds]').forEach((b) => b.classList.toggle('is-active', b === btn));
          const hr = document.getElementById('v46ScPedsHr');
          const rr = document.getElementById('v46ScPedsRr');
          const sbp = document.getElementById('v46ScPedsSbp');
          const note = document.getElementById('v46ScPedsNote');
          if (hr) hr.textContent = g.hr + ' /min';
          if (rr) rr.textContent = g.rr + ' /min';
          if (sbp) sbp.textContent = g.sbp + ' mmHg';
          if (note) note.textContent = g.note;
        };
      });
    }
  }

  function renderBentoHome() {
    let home = document.getElementById('v41BentoHome');
    if (!home) {
      home = document.createElement('main');
      home.id = 'v41BentoHome';
      home.setAttribute('aria-label', 'صفحه خانه کاشی‌زنده سیستم پرستاری');
      const hdr = document.querySelector('header');
      if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(home, hdr.nextSibling);
      else document.body.appendChild(home);
    }

    const spec = getActiveSpec();
    const isCardio = spec.id === 'cardio';
    const catalog = getActiveCatalog();
    if (!catalog.categories.some((c) => c.id === activeMetroCat)) activeMetroCat = 'all';

    const shift = getCurrentShiftInfo();
    const t = computeLiveTelemetry();
    const bedsPct = Math.min(100, t.totalBeds ? Math.max(18, Math.round((t.totalBeds / Math.max(1, t.configured3dBeds)) * 100)) : 8);
    const riskPct = t.totalBeds ? Math.round((t.highRisk / t.totalBeds) * 100) : 0;
    const nowTime = new Date().toTimeString().slice(0, 5);
    const shiftTabId = isCardio ? 'new' : 'ward-shift';

    const catButtonsHtml = catalog.categories.map((c) => {
      const count = c.id === 'all'
        ? catalog.tiles.length
        : catalog.tiles.filter((item) => item.cat === c.id).length;
      return '<button type="button" class="v43-cat-btn' + (activeMetroCat === c.id ? ' active' : '') + '" data-cat="' + c.id + '">'
        + '<span>' + esc(c.label) + '</span>'
        + '<span class="v43-cat-count v41-num">' + count + '</span>'
        + '</button>';
    }).join('');

    const tilesHtml = catalog.tiles.map((item, idx) => {
      const stat = item.statFn ? item.statFn() : '';
      const liveData = item.liveFn ? item.liveFn() : null;
      const sizeClass = item.size === 'wide' ? 'tile-wide' : 'tile-square';
      const filteredClass = (activeMetroCat !== 'all' && item.cat !== activeMetroCat) ? ' is-filtered-out' : '';
      const actionAttr = item.isAction
        ? 'data-v43-action="' + item.isAction + '"'
        : 'data-v41-open-tab="' + item.id + '"';

      return '<button type="button" class="v43-live-tile ' + sizeClass + filteredClass + '"'
        + ' style="--tile-idx:' + idx + ';"'
        + ' data-cat="' + item.cat + '"'
        + ' data-tone="' + (item.tone || 'cyan') + '"'
        + ' data-has-live="' + (liveData ? '1' : '0') + '"'
        + ' ' + actionAttr + '>'
        + '  <div class="v43-tile-stage">'
        + '    <div class="v43-tile-face v43-tile-front">'
        + '      <div class="v43-tile-top">'
        + '        <span class="v43-tile-ico">' + getTileIcon(item.id) + '</span>'
        + '        <span class="v43-tile-badge">' + esc(stat) + '</span>'
        + '      </div>'
        + '      <div>'
        + '        <div class="v43-tile-title">' + esc(item.name) + '</div>'
        + '        <div class="v43-tile-sub">' + esc(item.desc) + '</div>'
        + '      </div>'
        + '    </div>'
        + (liveData
          ? '    <div class="v43-tile-face v43-tile-live" aria-hidden="true">'
            + '      <div class="v43-tile-top">'
            + '        <span class="v43-live-kicker">' + esc(liveData.kicker) + '</span>'
            + '        <span class="v43-tile-badge">' + esc(item.name.split(' ')[0]) + '</span>'
            + '      </div>'
            + '      <div>'
            + '        <div class="v43-live-big">' + esc(liveData.big) + '</div>'
            + '        <div class="v43-live-note">' + esc(liveData.note) + '</div>'
            + '      </div>'
            + '    </div>'
          : '')
        + '  </div>'
        + '</button>';
    }).join('');

    const heroActionsHtml = isCardio
      ? '<button type="button" class="v41-cta-primary" id="v41HeroLiveBtn">' + V41_ICONS.voice + '<span>گفت‌وگوی صوتی زنده Gemini</span></button>'
        + '<button type="button" class="v41-cta-secondary" id="v41HeroBotBtn">' + V41_ICONS.chat + '<span>چت‌بات بالینی</span></button>'
        + '<button type="button" class="v41-cta-secondary" id="v41HeroCcuBtn">' + V41_ICONS.new + '<span>اتاق فرمان CCU</span></button>'
      : (catalog.heroCtas || []).map((cta) => (
          '<button type="button" class="' + (cta.primary ? 'v41-cta-primary' : 'v41-cta-secondary') + '" data-v41-open-tab="' + cta.tab + '">'
          + getTileIcon(cta.icon) + '<span>' + esc(cta.label) + '</span></button>'
        )).join('');

    const heroTitleText = isCardio
      ? (shift.greet + ' — اتاق فرمان هوشمند پرستاری قلب')
      : (shift.greet + ' — میز کار تخصصی ' + spec.nameFa);
    const heroSubText = isCardio
      ? 'منوی کاشی‌زنده با دسترسی فوری به استودیو قلب ۳D و PCI، اتاق کد ۹۹، پمپ سرنگ CCU، نقشه ۳D بخش (۱ تا ۳۰ تخت)، آزمایشگاه ریه، اعتباربخشی و هوش مصنوعی.'
      : (spec.taglineFa + ' — ایزوله با ذخیره‌سازی جداگانه و نقشه سه‌بعدی ۱ تا ۳۰ تخت.');

    home.innerHTML = ''
      + '<section class="v41-hero-card">'
      + '  <div class="v41-hero-grid">'
      + '    <div>'
      + '      <div class="v41-hero-meta">'
      + '        <span>' + esc(spec.shortNameFa || spec.nameFa) + '</span>'
      + '        <span aria-hidden="true">·</span>'
      + '        <span>' + esc(shift.label) + '</span>'
      + '        <span aria-hidden="true">·</span>'
      + '        <span>' + esc(getJalaliDateText()) + '</span>'
      + '        <span aria-hidden="true">·</span>'
      + '        <span id="v41HeroClock" class="v41-num">' + esc(nowTime) + '</span>'
      + '      </div>'
      + '      <h2 class="v41-hero-title">' + esc(heroTitleText) + '</h2>'
      + '      <p class="v41-hero-sub">' + esc(heroSubText) + '</p>'
      + buildHeroVisualRibbon(spec.id)
      + '      <div class="v41-hero-actions">' + heroActionsHtml + '</div>'
      + '    </div>'
      + '    <div class="v41-rings-grid">'
      + '      <div class="v41-ring-tile" data-v41-open-tab="' + shiftTabId + '" role="button" tabindex="0">'
      + '        <div class="v41-ring-wrap">'
      + '          <svg class="v41-ring-svg" viewBox="0 0 64 64"><circle class="v41-ring-track" cx="32" cy="32" r="28"/><circle class="v41-ring-fill" cx="32" cy="32" r="28" style="stroke:var(--v41-accent);stroke-dashoffset:' + ringOffset(bedsPct) + ';"/></svg>'
      + '          <span class="v41-ring-val v41-num">' + t.totalBeds + '/' + t.configured3dBeds + '</span>'
      + '        </div>'
      + '        <div class="v41-ring-lbl">بیمار / ظرفیت</div>'
      + '      </div>'
      + '      <div class="v41-ring-tile" data-v41-open-tab="' + shiftTabId + '" role="button" tabindex="0">'
      + '        <div class="v41-ring-wrap">'
      + '          <svg class="v41-ring-svg" viewBox="0 0 64 64"><circle class="v41-ring-track" cx="32" cy="32" r="28"/><circle class="v41-ring-fill" cx="32" cy="32" r="28" style="stroke:' + (t.highRisk > 0 ? 'var(--v41-danger)' : 'var(--v41-accent-2)') + ';stroke-dashoffset:' + ringOffset(t.highRisk > 0 ? Math.max(25, riskPct) : 6) + ';"/></svg>'
      + '          <span class="v41-ring-val v41-num">' + t.highRisk + '</span>'
      + '        </div>'
      + '        <div class="v41-ring-lbl">بیمار پرخطر</div>'
      + '      </div>'
      + '      <div class="v41-ring-tile" data-v41-open-tab="report" role="button" tabindex="0">'
      + '        <div class="v41-ring-wrap">'
      + '          <svg class="v41-ring-svg" viewBox="0 0 64 64"><circle class="v41-ring-track" cx="32" cy="32" r="28"/><circle class="v41-ring-fill" cx="32" cy="32" r="28" style="stroke:var(--v41-accent-2);stroke-dashoffset:' + ringOffset(t.chartPct) + ';"/></svg>'
      + '          <span class="v41-ring-val v41-num">' + t.chartPct + '%</span>'
      + '        </div>'
      + '        <div class="v41-ring-lbl">تکمیل پرونده</div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</section>'
      + (spec.id !== 'cardio' && window.V48Specialty3D ? window.V48Specialty3D.renderHomeWidgetHtml(spec.id) : '')
      + buildSpecialtyShowcaseHtml(spec.id)
      + '<section aria-label="منوی کاشی‌های زنده بخش‌ها">'
      + '  <div class="v43-metro-bar" id="v43MetroBar">'
      + '    <div class="v43-filter-scroll">' + catButtonsHtml + '</div>'
      + '  </div>'
      + '  <div class="v43-metro-grid" id="v43MetroGrid">' + tilesHtml + '</div>'
      + '</section>'
      + '<div class="v41-tools-strip">'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolSwitchSpec">لانچر ۱۳ بخش تخصصی</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolQr">انتقال شیفت با QR</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolCopilot">دستیار صوت و عکس</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolNotes">یادداشت سریع شیفت</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolQuickV9">ابزارک‌های سریع بخش</button>'
      + '</div>';

    // Bind Specialty 3D Home Widget & Showcase Interactive Controls (non-cardio)
    if (spec.id !== 'cardio' && window.V48Specialty3D && typeof window.V48Specialty3D.bindHomeWidget === 'function') {
      window.V48Specialty3D.bindHomeWidget(home, spec.id);
    }
    bindSpecialtyShowcase(home, spec.id);

    // Bind Cardio Hero CTAs if present
    const liveBtn = document.getElementById('v41HeroLiveBtn');
    if (liveBtn) {
      liveBtn.onclick = () => {
        if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('live');
        else if (typeof window.switchTab === 'function') window.switchTab('chat');
      };
    }
    const botBtn = document.getElementById('v41HeroBotBtn');
    if (botBtn) {
      botBtn.onclick = () => {
        if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('gemini');
        else if (typeof window.switchTab === 'function') window.switchTab('chat');
      };
    }
    const ccuBtn = document.getElementById('v41HeroCcuBtn');
    if (ccuBtn) {
      ccuBtn.onclick = () => {
        if (typeof window.switchTab === 'function') window.switchTab('new');
      };
    }

    // Bind Category Filter Buttons
    home.querySelectorAll('#v43MetroBar .v43-cat-btn').forEach((btn) => {
      btn.onclick = () => applyMetroCategoryFilter(btn.getAttribute('data-cat'));
    });

    // Bind Metro Live Tiles (Tabs + Special Actions + 3D Tilt Press)
    home.querySelectorAll('.v43-live-tile').forEach((tile) => {
      attachMetroTiltPress(tile);
      const act = tile.getAttribute('data-v43-action');
      if (act === 'heart3d') {
        tile.onclick = () => {
          if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') window.V42Heart.openStudio();
        };
      } else if (act === 'spec3d') {
        tile.onclick = () => {
          if (window.V48Specialty3D && typeof window.V48Specialty3D.openStudio === 'function') {
            window.V48Specialty3D.openStudio(spec.id);
          }
        };
      } else if (act === 'cloud') {
        tile.onclick = () => {
          if (window.V42Cloud && typeof window.V42Cloud.openModal === 'function') window.V42Cloud.openModal();
          else toast('ماژول فضای ابری در حال بارگذاری است');
        };
      }
    });

    home.querySelectorAll('[data-v41-open-tab]').forEach((el) => {
      el.onclick = () => {
        const tid = el.getAttribute('data-v41-open-tab');
        if (tid && typeof window.switchTab === 'function') window.switchTab(tid);
      };
    });

    // Bind Quick Utility Tools
    const swBtn = document.getElementById('v41ToolSwitchSpec');
    if (swBtn) {
      swBtn.onclick = () => {
        if (window.V46Specialties && typeof window.V46Specialties.openLauncher === 'function') {
          window.V46Specialties.openLauncher();
        }
      };
    }
    document.getElementById('v41ToolQr').onclick = () => {
      if (window.V39 && window.V39.openQrHandoverModal) window.V39.openQrHandoverModal();
    };
    document.getElementById('v41ToolCopilot').onclick = () => {
      if (window.V39 && window.V39.openSmartCopilotModal) window.V39.openSmartCopilotModal();
    };
    document.getElementById('v41ToolNotes').onclick = () => {
      if (typeof window.v8ToggleFab === 'function') window.v8ToggleFab();
      else toast('ابزار یادداشت سریع فعال شد');
    };
    document.getElementById('v41ToolQuickV9').onclick = () => {
      const f = document.getElementById('v9-fab');
      if (f) f.click();
    };

    startLiveTileScheduler();
  }

  function mountSectionBar() {
    if (document.getElementById('v41SectionBar')) return;
    const bar = document.createElement('div');
    bar.id = 'v41SectionBar';
    bar.innerHTML = '<div class="v41-sec-inner">'
      + '  <div class="v41-sec-left">'
      + '    <div class="v41-ico-well" id="v41SecIconWell" style="width:44px;height:44px;"></div>'
      + '    <div style="min-width:0;">'
      + '      <h2 class="v41-sec-title" id="v41SecTitle">بخش بالینی</h2>'
      + '      <div class="v41-sec-sub" id="v41SecSub"></div>'
      + '    </div>'
      + '  </div>'
      + '  <button type="button" class="v41-sec-jump" id="v41SecAllBtn">همه بخش‌ها</button>'
      + '</div>';
    const home = document.getElementById('v41BentoHome');
    const hdr = document.querySelector('header');
    if (home && home.parentNode) home.parentNode.insertBefore(bar, home.nextSibling);
    else if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(bar, hdr.nextSibling);
    else document.body.insertBefore(bar, document.body.firstChild);
    document.getElementById('v41SecAllBtn').onclick = openSectionsSheet;
  }

  function updateSectionBar(tabId) {
    const activeSections = getActiveCatalog().sections;
    const billingMeta = tabId === 'billing'
      ? {
          id: 'billing',
          name: 'اشتراک نسخه پرو و درگاه زرین‌پال',
          desc: 'پرداخت آنلاین ۲۵۰٬۰۰۰ تومان · کارت‌به‌کارت · کد اشتراک و تاریخچه فاکتورها',
          accent: '#d97706',
          tint: 'rgba(217, 119, 6, 0.14)'
        }
      : null;
    const meta = billingMeta || activeSections.find((s) => s.id === tabId) || ALL_SECTIONS.find((s) => s.id === tabId);
    const well = document.getElementById('v41SecIconWell');
    const title = document.getElementById('v41SecTitle');
    const sub = document.getElementById('v41SecSub');
    if (well) {
      well.style.setProperty('--card-accent', meta ? meta.accent : 'var(--v41-accent)');
      well.style.setProperty('--card-tint', meta ? meta.tint : 'var(--v41-accent-soft)');
      well.innerHTML = getTileIcon(tabId);
    }
    if (title) title.textContent = meta ? meta.name : 'بخش برنامه';
    if (sub) sub.textContent = meta ? meta.desc : '';
    if (tabId === 'billing' && window.V52Billing && typeof window.V52Billing.renderTab === 'function') {
      window.V52Billing.renderTab();
    }
  }

  function positionDockIndicator() {
    const dock = document.getElementById('v41ThumbDock');
    const ind = document.getElementById('v41DockIndicator');
    if (!dock || !ind) return;
    const activeBtn = dock.querySelector('.v41-dock-btn.active');
    if (!activeBtn) {
      ind.style.opacity = '0';
      return;
    }
    const dockRect = dock.getBoundingClientRect();
    const btnRect = activeBtn.getBoundingClientRect();
    if (!btnRect.width) return;
    const left = btnRect.left - dockRect.left;
    ind.style.opacity = '1';
    ind.style.width = Math.round(btnRect.width) + 'px';
    ind.style.transform = 'translateX(' + Math.round(left) + 'px)';
  }

  function renderThumbDockButtons() {
    const dock = document.getElementById('v41ThumbDock');
    if (!dock) return;
    const spec = getActiveSpec();
    const rawItems = (spec && Array.isArray(spec.bottomNav) && spec.bottomNav.length)
      ? spec.bottomNav.slice()
      : [
          { id: 'home', label: 'خانه', icon: 'home' },
          { id: 'report', label: 'گزارش', icon: 'report' },
          { id: 'interpret', label: 'مفسر AI', icon: 'interpret' },
          { id: 'chat', label: 'Gemini', icon: 'chat' },
          { id: 'sheet', label: 'بخش‌ها', icon: 'grid' }
        ];
    const items = rawItems.slice();
    if (!items.some((x) => x && x.id === 'billing')) {
      const sheetIdx = items.findIndex((x) => x && x.id === 'sheet');
      const billingItem = { id: 'billing', label: 'پرداخت پرو', icon: 'billing' };
      if (sheetIdx >= 0) items.splice(sheetIdx, 0, billingItem);
      else items.push(billingItem);
    }

    dock.innerHTML = '<span id="v41DockIndicator" aria-hidden="true"></span>'
      + items.map((it) => {
          const ico = getTileIcon(it.icon || it.id);
          const isActive = currentView === it.id;
          return '<button type="button" class="v41-dock-btn' + (isActive ? ' active' : '') + '" data-v41-dock="' + esc(it.id) + '" aria-label="' + esc(it.label) + '">'
            + ico + '<span>' + esc(it.label) + '</span></button>';
        }).join('');

    dock.querySelectorAll('[data-v41-dock]').forEach((btn) => {
      btn.onclick = () => {
        const dest = btn.getAttribute('data-v41-dock');
        if (window.V46Specialties && window.V46Specialties.isLauncherOpen && window.V46Specialties.isLauncherOpen()) {
          window.V46Specialties.closeLauncher(true);
        }
        if (dest === 'home') {
          if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
          openHome();
        } else if (dest === 'heart3d') {
          if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') window.V42Heart.openStudio();
        } else if (dest === 'sheet') {
          openSectionsSheet();
        } else {
          if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
          if (typeof window.switchTab === 'function') window.switchTab(dest);
        }
      };
    });

    window.requestAnimationFrame(positionDockIndicator);
  }

  function mountThumbDock() {
    if (!document.getElementById('v41ThumbDock')) {
      const dock = document.createElement('nav');
      dock.id = 'v41ThumbDock';
      dock.setAttribute('aria-label', 'ناوبری اصلی سریع');
      document.body.appendChild(dock);
      window.addEventListener('resize', () => window.requestAnimationFrame(positionDockIndicator), { passive: true });
    }
    renderThumbDockButtons();
  }

  function rebuildNavigation() {
    activeMetroCat = 'all';
    enhanceHeader();
    renderThumbDockButtons();
    if (currentView === 'home') {
      renderBentoHome();
    } else {
      updateSectionBar(currentView);
    }
    syncThumbDock(currentView);
  }

  function syncThumbDock(activeId) {
    document.querySelectorAll('#v41ThumbDock .v41-dock-btn').forEach((b) => {
      const k = b.getAttribute('data-v41-dock');
      b.classList.toggle('active', k === activeId);
    });
    window.requestAnimationFrame(positionDockIndicator);
  }

  function mountSectionsSheet() {
    if (document.getElementById('v41SectionsSheet')) return;
    const bd = document.createElement('div');
    bd.id = 'v41SheetBackdrop';
    bd.onclick = closeSectionsSheet;

    const sheet = document.createElement('div');
    sheet.id = 'v41SectionsSheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'انتخاب سریع میان ابزارهای بخش فعال');
    sheet.innerHTML = '<div class="v41-sheet-handle"></div>'
      + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">'
      + '  <strong style="font-size:16px;" id="v41SheetHeading">دسترسی سریع به ابزارهای بخش</strong>'
      + '  <button type="button" class="v41-sec-jump" id="v41SheetCloseBtn">بستن</button>'
      + '</div>'
      + '<div class="v43-sheet-search-wrap">'
      + '  <span class="v43-sheet-search-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>'
      + '  <input type="search" class="v43-sheet-search" id="v43SheetSearch" placeholder="جستجوی سریع ابزار یا بخش..." autocomplete="off">'
      + '</div>'
      + '<div class="v41-sheet-grid" id="v41SheetGrid"></div>';

    document.body.appendChild(bd);
    document.body.appendChild(sheet);
    document.getElementById('v41SheetCloseBtn').onclick = closeSectionsSheet;

    const searchInput = document.getElementById('v43SheetSearch');
    if (searchInput) {
      searchInput.oninput = () => {
        const q = searchInput.value.trim().toLowerCase();
        const grid = document.getElementById('v41SheetGrid');
        if (!grid) return;
        grid.querySelectorAll('.v41-sheet-item').forEach((item) => {
          const hay = (item.getAttribute('data-search') || item.textContent || '').toLowerCase();
          item.style.display = (!q || hay.includes(q)) ? '' : 'none';
        });
      };
    }
  }

  function openSectionsSheet() {
    mountSectionsSheet();
    const spec = getActiveSpec();
    const isCardio = spec.id === 'cardio';
    const sections = getActiveCatalog().sections;
    const heading = document.getElementById('v41SheetHeading');
    if (heading) heading.textContent = 'ابزارهای بخش «' + spec.nameFa + '»';

    const searchInput = document.getElementById('v43SheetSearch');
    if (searchInput) searchInput.value = '';
    const grid = document.getElementById('v41SheetGrid');
    if (grid) {
      grid.innerHTML = ''
        + '<button type="button" class="v41-sheet-item" data-sheet-dest="launcher" data-search="لانچر تغییر بخش تخصص قلب icu اورژانس داخلی جراحی اطفال اتاق عمل زنان زایمان دیالیز انکولوژی نورولوژی ارتوپدی سوختگی روانپزشکی عفونی">'
        + '<span style="color:var(--v46-accent, var(--v41-accent));">' + (window.V46Specialties ? window.V46Specialties.icons.launcher : V41_ICONS.grid) + '</span><span>تغییر بخش (لانچر ۱۳ تخصص)</span></button>'
        + '<button type="button" class="v41-sheet-item' + (currentView === 'home' ? ' active' : '') + '" data-sheet-dest="home" data-search="خانه کاشی صفحه اصلی">'
        + '<span style="color:var(--v41-accent);">' + V41_ICONS.home + '</span><span>صفحه خانه ' + esc(spec.shortNameFa || spec.nameFa) + '</span></button>'
        + (isCardio
          ? '<button type="button" class="v41-sheet-item' + (currentView === 'heart3d' ? ' active' : '') + '" data-sheet-dest="heart3d" data-search="استودیو قلب سه‌بعدی نوار ecg ایسکمی mi">'
            + '<span style="color:#f43f5e;">' + V41_ICONS.heart3d + '</span><span>استودیو قلب ۳D و نوار ۱۲ لید</span></button>'
          : '')
        + '<button type="button" class="v41-sheet-item' + (currentView === 'billing' ? ' active' : '') + '" data-sheet-dest="billing" data-search="پرداخت زرین پال اشتراک پرو خرید کارت به کارت کد فاکتور">'
        + '<span style="color:#d97706;">' + getTileIcon('billing') + '</span><span>اشتراک پرو و پرداخت زرین‌پال</span></button>'
        + '<button type="button" class="v41-sheet-item" data-sheet-dest="cloud" data-search="فضای ابری فایربیس بکاپ همگام اتاق">'
        + '<span style="color:#818cf8;">' + getTileIcon('cloud') + '</span><span>فضای ابری فایربیس</span></button>'
        + sections.map((s) => '<button type="button" class="v41-sheet-item' + (currentView === s.id ? ' active' : '') + '" data-sheet-dest="' + s.id + '" data-search="' + esc(s.name + ' ' + s.desc) + '">'
          + '<span style="color:' + s.accent + ';">' + getTileIcon(s.id) + '</span><span>' + esc(s.name) + '</span></button>').join('');
      grid.querySelectorAll('[data-sheet-dest]').forEach((btn) => {
        btn.onclick = () => {
          const dest = btn.getAttribute('data-sheet-dest');
          closeSectionsSheet();
          if (dest === 'launcher') {
            if (window.V46Specialties && typeof window.V46Specialties.openLauncher === 'function') {
              window.V46Specialties.openLauncher();
            }
          } else if (dest === 'home') {
            if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
            openHome();
          } else if (dest === 'heart3d') {
            if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') window.V42Heart.openStudio();
          } else if (dest === 'cloud') {
            if (window.V42Cloud && typeof window.V42Cloud.openModal === 'function') window.V42Cloud.openModal();
          } else {
            if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
            if (typeof window.switchTab === 'function') window.switchTab(dest);
          }
        };
      });
    }
    document.getElementById('v41SheetBackdrop')?.classList.add('open');
    document.getElementById('v41SectionsSheet')?.classList.add('open');
  }

  function closeSectionsSheet() {
    document.getElementById('v41SheetBackdrop')?.classList.remove('open');
    document.getElementById('v41SectionsSheet')?.classList.remove('open');
  }

  // --------------------------------------------------------------------------
  // 4. Non-Destructive Navigation Integration (Home <-> All Specialty Tabs)
  // --------------------------------------------------------------------------
  function pauseAllV45Modules(exceptTab) {
    if (exceptTab !== 'code99' && window.V45Code99 && typeof window.V45Code99.pause === 'function') {
      try { window.V45Code99.pause(); } catch (e) {}
    }
    if (exceptTab !== 'pump' && window.V45Pump && typeof window.V45Pump.pause === 'function') {
      try { window.V45Pump.pause(); } catch (e) {}
    }
    if (exceptTab !== 'ccu3d' && window.V45Ccu3D && typeof window.V45Ccu3D.pause === 'function') {
      try { window.V45Ccu3D.pause(); } catch (e) {}
    }
    if (exceptTab !== 'lung3d' && window.V45Lung3D && typeof window.V45Lung3D.pause === 'function') {
      try { window.V45Lung3D.pause(); } catch (e) {}
    }
    if (exceptTab !== 'ivgame' && window.V53IvGame && typeof window.V53IvGame.pause === 'function') {
      try { window.V53IvGame.pause(); } catch (e) {}
    }
    if (window.V46Workspaces && typeof window.V46Workspaces.pauseAll === 'function') {
      try { window.V46Workspaces.pauseAll(exceptTab); } catch (e) {}
    }
  }

  function openHome() {
    pauseAllV45Modules(null);
    currentView = 'home';
    document.body.classList.add('v41-home-active');
    document.body.classList.remove('v41-in-section');
    renderBentoHome();
    syncThumbDock('home');
    if (window.V45ThreeCore && typeof window.V45ThreeCore.syncHomeAmbient === 'function') {
      window.V45ThreeCore.syncHomeAmbient();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function wrapSwitchTab() {
    if (typeof window.switchTab !== 'function' || window.switchTab._v41Wrapped) return;
    const prevSwitch = window.switchTab;
    const wrapped = function (tabId, el) {
      if (window.V46Specialties && window.V46Specialties.isLauncherOpen && window.V46Specialties.isLauncherOpen()) {
        window.V46Specialties.closeLauncher(true);
      }
      if (tabId === 'home') {
        if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
        openHome();
        return;
      }
      if (tabId === 'heart3d') {
        pauseAllV45Modules(null);
        currentView = 'heart3d';
        syncThumbDock('heart3d');
        if (window.V42Heart && typeof window.V42Heart.openStudio === 'function') window.V42Heart.openStudio();
        return;
      }
      if (window.V42Heart && typeof window.V42Heart.closeStudio === 'function') window.V42Heart.closeStudio(true);
      pauseAllV45Modules(tabId);
      currentView = tabId;
      document.body.classList.remove('v41-home-active');
      document.body.classList.add('v41-in-section');
      if (window.V45ThreeCore && typeof window.V45ThreeCore.syncHomeAmbient === 'function') {
        window.V45ThreeCore.syncHomeAmbient();
      }
      if (tabId === 'accreditation' && window.V44Accreditation && typeof window.V44Accreditation.render === 'function') {
        window.V44Accreditation.render();
      }
      const isV46Ws = Boolean(
        window.V46Workspaces &&
        Array.isArray(window.V46Workspaces.tabIds) &&
        window.V46Workspaces.tabIds.includes(tabId)
      );
      if (isV46Ws && tabId !== 'ivgame' && typeof window.V46Workspaces.open === 'function') {
        window.V46Workspaces.open(tabId);
      }
      const res = prevSwitch.apply(this, arguments);
      updateSectionBar(tabId);
      syncThumbDock(tabId);
      if (window.V46Specialties && typeof window.V46Specialties.updateSharedCoreContextBanner === 'function') {
        window.V46Specialties.updateSharedCoreContextBanner();
      }
      if (tabId === 'code99' && window.V45Code99 && typeof window.V45Code99.open === 'function') {
        window.V45Code99.open();
      } else if (tabId === 'pump' && window.V45Pump && typeof window.V45Pump.open === 'function') {
        window.V45Pump.open();
      } else if (tabId === 'ccu3d' && window.V45Ccu3D && typeof window.V45Ccu3D.open === 'function') {
        window.V45Ccu3D.open();
      } else if (tabId === 'lung3d' && window.V45Lung3D && typeof window.V45Lung3D.open === 'function') {
        window.V45Lung3D.open();
      } else if (tabId === 'ivgame' && window.V53IvGame && typeof window.V53IvGame.open === 'function') {
        window.V53IvGame.open();
      }
      if (tabId === 'settings') {
        const tab = document.getElementById('tab-settings');
        const card = document.getElementById('v41DesignPrefsCard');
        if (tab && card && tab.firstChild !== card) tab.insertBefore(card, tab.firstChild);
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return res;
    };
    wrapped._v41Wrapped = true;
    window.switchTab = wrapped;
  }

  // --------------------------------------------------------------------------
  // 5. Settings Appearance, 4-Theme, Scale & Motion Controls
  // --------------------------------------------------------------------------
  function mountDesignSettingsCard() {
    const tab = document.getElementById('tab-settings');
    if (!tab || document.getElementById('v41DesignPrefsCard')) return;

    const scale = localStorage.getItem(LS.SCALE) || 'md';
    const motion = localStorage.getItem(LS.MOTION) || 'lively';
    const gfx = localStorage.getItem('V45_GFX_QUALITY') || 'auto';

    const card = document.createElement('section');
    card.id = 'v41DesignPrefsCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h2 class="v40-fluent-title" style="font-size:16px;">' + V41_ICONS.settings + '<span>طراحی کاشی‌زنده، ۴ تم کلینیکال، کیفیت ۳D و انیمیشن (v45)</span></h2>'
      + '</div>'
      + '<div style="margin-bottom:14px;">'
      + '  <label style="display:block;margin-bottom:8px;">انتخاب تم رنگی کامل سامانه</label>'
      + '  <div class="v41-theme-grid" id="v41SettingsThemeGrid"></div>'
      + '</div>'
      + '<div class="v40-grid-2" style="gap:12px;">'
      + '  <div>'
      + '    <label for="v41ScaleSel">مقیاس اندازه متن و دکمه‌ها</label>'
      + '    <select id="v41ScaleSel">'
      + '      <option value="md"' + (scale === 'md' ? ' selected' : '') + '>استاندارد خوانا (۱۵ پیکسل)</option>'
      + '      <option value="lg"' + (scale === 'lg' ? ' selected' : '') + '>بزرگ‌تر برای موبایل (۱۶.۵ پیکسل)</option>'
      + '      <option value="xl"' + (scale === 'xl' ? ' selected' : '') + '>خیلی خوانا (۱۸ پیکسل)</option>'
      + '    </select>'
      + '  </div>'
      + '  <div>'
      + '    <label for="v41MotionSel">سطح پویایی آیکون‌ها و پس‌زمینه</label>'
      + '    <select id="v41MotionSel">'
      + '      <option value="lively"' + (motion === 'lively' ? ' selected' : '') + '>پرجنب‌وجوش و زنده (پیش‌فرض)</option>'
      + '      <option value="calm"' + (motion === 'calm' ? ' selected' : '') + '>ملایم و آرام</option>'
      + '      <option value="low"' + (motion === 'low' ? ' selected' : '') + '>حداقل حرکت (صرفه‌جویی باتری)</option>'
      + '    </select>'
      + '  </div>'
      + '</div>'
      + '<div style="margin-top:12px;">'
      + '  <label for="v45GfxQualitySel">حالت گرافیک سه‌بعدی (Three.js)</label>'
      + '  <select id="v45GfxQualitySel" data-v45-quality-select>'
      + '    <option value="cinematic"' + (gfx === 'cinematic' ? ' selected' : '') + '>گرافیکی — جزئیات و جلوه‌های بیشتر</option>'
      + '    <option value="auto"' + (gfx === 'auto' ? ' selected' : '') + '>متعادل — پیشنهاد برای استفادهٔ روزمره</option>'
      + '    <option value="lite"' + (gfx === 'lite' ? ' selected' : '') + '>سبک — مصرف کمتر و حرکت روان‌تر</option>'
      + '  </select>'
      + '  <small style="display:block;margin-top:6px;color:var(--v40-muted);">انتخاب ذخیره می‌شود و روی صحنه‌های سه‌بعدی فعال نیز اعمال خواهد شد.</small>'
      + '</div>';

    tab.insertBefore(card, tab.firstChild);
    syncThemePickerCards(localStorage.getItem(LS.THEME_V41) || 'clinical-night');

    document.getElementById('v41ScaleSel').onchange = (e) => {
      lsSet(LS.SCALE, e.target.value);
      applyScaleAndMotion();
      toast('✅ مقیاس نمایش به‌روزرسانی شد');
    };
    document.getElementById('v41MotionSel').onchange = (e) => {
      lsSet(LS.MOTION, e.target.value);
      applyScaleAndMotion();
      toast('✅ سطح پویایی انیمیشن‌ها ذخیره شد');
    };
    bindGfxQualityControls();
  }

  // Pointer Reveal Light tracker for Bento Cards & Hero (mouse-only, scroll-paused, rect-cached)
  function initPointerGlow() {
    let raf = 0;
    let lastEv = null;
    let cachedTarget = null;
    let cachedRect = null;
    window.addEventListener('scroll', () => { cachedTarget = null; cachedRect = null; }, { passive: true });
    document.addEventListener('pointermove', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      if (window.__v49IsScrolling || document.body.classList.contains('v41-motion-low') || document.body.classList.contains('v45-gfx-lite')) return;
      lastEv = ev;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!lastEv || window.__v49IsScrolling) return;
        const target = lastEv.target && lastEv.target.closest ? lastEv.target.closest('.v41-bento-card, .v41-hero-card') : null;
        if (!target) { cachedTarget = null; cachedRect = null; return; }
        if (target !== cachedTarget || !cachedRect) {
          cachedTarget = target;
          cachedRect = target.getBoundingClientRect();
        }
        target.style.setProperty('--fx', Math.round(lastEv.clientX - cachedRect.left) + 'px');
        target.style.setProperty('--fy', Math.round(lastEv.clientY - cachedRect.top) + 'px');
      });
    }, { passive: true });
  }

  // Live clock updater on Bento Home (paused when hidden or away from Home)
  function startClockTick() {
    setInterval(() => {
      if (document.hidden || currentView !== 'home') return;
      const el = document.getElementById('v41HeroClock');
      if (!el) return;
      const next = new Date().toTimeString().slice(0, 5);
      if (el.textContent !== next) el.textContent = next;
    }, 15000);
  }

  function bindThemeMenuSync() {
    mountThemeMenuQualityControl();
    bindGfxQualityControls();
    if (typeof window.v12RenderThemePicker === 'function' && !window.v12RenderThemePicker._v41) {
      const wrapped = function () {
        syncThemePickerCards(localStorage.getItem(LS.THEME_V41) || 'clinical-night');
      };
      wrapped._v41 = true;
      window.v12RenderThemePicker = wrapped;
    }
    if (typeof window.v12ToggleThemeMenu === 'function' && !window.v12ToggleThemeMenu._v41) {
      const prevToggle = window.v12ToggleThemeMenu;
      const wrappedToggle = function () {
        const out = prevToggle.apply(this, arguments);
        syncThemePickerCards(localStorage.getItem(LS.THEME_V41) || 'clinical-night');
        return out;
      };
      wrappedToggle._v41 = true;
      window.v12ToggleThemeMenu = wrappedToggle;
    }
  }

  function init() {
    mountAurora();
    applyScaleAndMotion();
    applyV41Theme(resolveInitialTheme(), true);
    enhanceHeader();
    renderBentoHome();
    mountSectionBar();
    mountThumbDock();
    mountSectionsSheet();
    mountDesignSettingsCard();
    bindThemeMenuSync();
    wrapSwitchTab();
    initPointerGlow();
    startClockTick();

    // Open onto the flagship Bento Home Hub by default
    openHome();

    // Re-sync header badge and Settings order after late v39/v40 hooks
    setTimeout(() => {
      enhanceHeader();
      bindThemeMenuSync();
      const tab = document.getElementById('tab-settings');
      const card = document.getElementById('v41DesignPrefsCard');
      if (tab && card && tab.firstChild !== card) tab.insertBefore(card, tab.firstChild);
    }, 350);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeSectionsSheet();
    });

    // Expose public v41 / v46 navigation API
    window.V41 = {
      version: '49',
      openHome,
      goHome: openHome,
      syncThumbDock,
      rebuildNavigation,
      getCurrentView: () => currentView,
      setCurrentView: (v) => { currentView = v; syncThumbDock(v); },
      openSectionsSheet,
      openSheet: openSectionsSheet,
      closeSectionsSheet,
      closeSheet: closeSectionsSheet,
      applyTheme: applyV41Theme,
      refreshHome: () => { if (currentView === 'home') renderBentoHome(); },
      icons: V41_ICONS
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 20));
  } else {
    setTimeout(init, 20);
  }
})();

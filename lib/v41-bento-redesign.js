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
          name: 'نقشه سه‌بعدی تعاملی بخش CCU',
          desc: 'دوقلوی دیجیتال ۳D تخت‌ها، مانیتور بالای سر و پرش مستقیم به قلب/پمپ',
          accent: '#10b981', tint: 'rgba(16,185,129,0.18)', wide: true,
          statFn: () => {
            try {
              const s = window.V45Ccu3D && window.V45Ccu3D.getSummary ? window.V45Ccu3D.getSummary() : null;
              return s ? (s.total + ' تخت ۳D') : 'نمای ۳D بخش';
            } catch (e) { return 'نمای ۳D بخش'; }
          },
          liveFn: () => {
            try {
              const s = window.V45Ccu3D && window.V45Ccu3D.getSummary ? window.V45Ccu3D.getSummary() : null;
              return {
                kicker: 'دوقلوی دیجیتال Three.js',
                big: s ? (s.total + ' تخت · ' + s.critical + ' بحرانی') : 'CCU 3D',
                note: 'کلیک روی هر تخت برای زوم سینمایی و ورود به قلب ۳D'
              };
            } catch (e) {
              return { kicker: 'دوقلوی دیجیتال Three.js', big: 'CCU 3D', note: 'نقشه سه‌بعدی زنده تخت‌های مراقبت ویژه' };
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
          name: 'فضای ابری فایربیس و اتاق CCU',
          desc: 'همگام‌سازی زنده تخت‌ها، آرشیو ابری و بکاپ خودکار',
          accent: '#818cf8', tint: 'rgba(99,102,241,0.18)', wide: true,
          statFn: () => {
            try {
              const st = window.V42Cloud && window.V42Cloud.getStatus ? window.V42Cloud.getStatus() : null;
              return st && st.signedIn ? (st.wardId ? 'اتاق ' + st.wardId : 'متصل به ابر') : 'ورود گوگل';
            } catch (e) { return 'ابر امن'; }
          },
          liveFn: () => {
            try {
              const st = window.V42Cloud && window.V42Cloud.getStatus ? window.V42Cloud.getStatus() : null;
              return {
                kicker: 'پشتیبان ابری Firebase',
                big: st && st.signedIn ? 'متصل' : 'آفلاین امن',
                note: st && st.signedIn ? 'همگام‌سازی خودکار پرونده شخصی و اتاق بخش' : 'برای همگام‌سازی زنده با گوگل وارد شوید'
              };
            } catch (e) {
              return { kicker: 'پشتیبان ابری Firebase', big: 'ابری', note: 'ذخیره پرونده شخصی و اتاق شیفت CCU' };
            }
          }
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

  // Classic 14 clinical tabs (excluding virtual actions heart3d/cloud) for All-14 section bar & drawer
  const ALL_SECTIONS = BENTO_GROUPS.flatMap((g) => g.items).filter((item) => !item.isAction);
  const ALL_METRO_TILES = BENTO_GROUPS.flatMap((g) => g.items);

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
    const beds = lsGet(LS.BEDS, []);
    const list = Array.isArray(beds) ? beds : [];
    const totalBeds = list.length;
    const highRisk = list.filter((b) => (Number(b.news2) >= 5) || b.st === 'crit' || b.st === 'بحرانی').length;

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

    return { totalBeds, highRisk, chartPct };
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
      if (sm) sm.textContent = 'v45';
      h1.title = 'بازگشت به صفحه خانه کاشی‌زنده';
      h1.onclick = () => openHome();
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

  function getTileIcon(id) {
    if (id === 'cloud') {
      return '<span class="v41-svg-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg></span>';
    }
    return V41_ICONS[id] || V41_ICONS.home;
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
    const reset = () => {
      tile.style.setProperty('--tilt-x', '0deg');
      tile.style.setProperty('--tilt-y', '0deg');
    };
    const updateTilt = (ev) => {
      if (document.body.classList.contains('v41-motion-low')) return;
      const rect = tile.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const nx = ((ev.clientX - rect.left) / rect.width) - 0.5;
      const ny = ((ev.clientY - rect.top) / rect.height) - 0.5;
      tile.style.setProperty('--tilt-x', (-ny * 7.5).toFixed(2) + 'deg');
      tile.style.setProperty('--tilt-y', (nx * 7.5).toFixed(2) + 'deg');
    };
    tile.addEventListener('pointerdown', updateTilt, { passive: true });
    tile.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'mouse') updateTilt(ev);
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
      if (document.hidden || currentView !== 'home' || document.body.classList.contains('v41-motion-low')) return;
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

  function renderBentoHome() {
    let home = document.getElementById('v41BentoHome');
    if (!home) {
      home = document.createElement('main');
      home.id = 'v41BentoHome';
      home.setAttribute('aria-label', 'صفحه خانه کاشی‌زنده سیستم پرستاری قلب');
      const hdr = document.querySelector('header');
      if (hdr && hdr.parentNode) hdr.parentNode.insertBefore(home, hdr.nextSibling);
      else document.body.appendChild(home);
    }

    const shift = getCurrentShiftInfo();
    const t = computeLiveTelemetry();
    const bedsPct = Math.min(100, t.totalBeds ? Math.max(18, Math.round((t.totalBeds / 12) * 100)) : 8);
    const riskPct = t.totalBeds ? Math.round((t.highRisk / t.totalBeds) * 100) : 0;
    const nowTime = new Date().toTimeString().slice(0, 5);

    const catButtonsHtml = METRO_CATEGORIES.map((c) => {
      const count = c.id === 'all'
        ? ALL_METRO_TILES.length
        : ALL_METRO_TILES.filter((item) => item.cat === c.id).length;
      return '<button type="button" class="v43-cat-btn' + (activeMetroCat === c.id ? ' active' : '') + '" data-cat="' + c.id + '">'
        + '<span>' + esc(c.label) + '</span>'
        + '<span class="v43-cat-count v41-num">' + count + '</span>'
        + '</button>';
    }).join('');

    const tilesHtml = ALL_METRO_TILES.map((item, idx) => {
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

    home.innerHTML = ''
      + '<section class="v41-hero-card">'
      + '  <div class="v41-hero-grid">'
      + '    <div>'
      + '      <div class="v41-hero-meta">'
      + '        <span>' + esc(shift.label) + '</span>'
      + '        <span aria-hidden="true">·</span>'
      + '        <span>' + esc(getJalaliDateText()) + '</span>'
      + '        <span aria-hidden="true">·</span>'
      + '        <span id="v41HeroClock" class="v41-num">' + esc(nowTime) + '</span>'
      + '      </div>'
      + '      <h2 class="v41-hero-title">' + esc(shift.greet) + ' — اتاق فرمان هوشمند پرستاری قلب</h2>'
      + '      <p class="v41-hero-sub">منوی کاشی‌زنده با دسترسی فوری به استودیو قلب ۳D و PCI، اتاق کد ۹۹، پمپ سرنگ CCU، نقشه ۳D بخش، آزمایشگاه ریه، اعتباربخشی و هوش مصنوعی.</p>'
      + '      <div class="v41-hero-ecg" aria-hidden="true">'
      + '        <svg viewBox="0 0 640 36" preserveAspectRatio="none">'
      + '          <path class="v41-hero-ecg-bg" d="M0 20 H70 L82 14 L92 20 H112 L120 4 L128 33 L136 16 L146 20 H210 L222 14 L232 20 H252 L260 4 L268 33 L276 16 L286 20 H360 L372 14 L382 20 H402 L410 4 L418 33 L426 16 L436 20 H510 L522 14 L532 20 H552 L560 4 L568 33 L576 16 L586 20 H640"/>'
      + '          <path class="v41-hero-ecg-live" d="M0 20 H70 L82 14 L92 20 H112 L120 4 L128 33 L136 16 L146 20 H210 L222 14 L232 20 H252 L260 4 L268 33 L276 16 L286 20 H360 L372 14 L382 20 H402 L410 4 L418 33 L426 16 L436 20 H510 L522 14 L532 20 H552 L560 4 L568 33 L576 16 L586 20 H640"/>'
      + '        </svg>'
      + '      </div>'
      + '      <div class="v41-hero-actions">'
      + '        <button type="button" class="v41-cta-primary" id="v41HeroLiveBtn">' + V41_ICONS.voice + '<span>گفت‌وگوی صوتی زنده Gemini</span></button>'
      + '        <button type="button" class="v41-cta-secondary" id="v41HeroBotBtn">' + V41_ICONS.chat + '<span>چت‌بات بالینی</span></button>'
      + '        <button type="button" class="v41-cta-secondary" id="v41HeroCcuBtn">' + V41_ICONS.new + '<span>اتاق فرمان CCU</span></button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v41-rings-grid">'
      + '      <div class="v41-ring-tile" data-v41-open-tab="new" role="button" tabindex="0">'
      + '        <div class="v41-ring-wrap">'
      + '          <svg class="v41-ring-svg" viewBox="0 0 64 64"><circle class="v41-ring-track" cx="32" cy="32" r="28"/><circle class="v41-ring-fill" cx="32" cy="32" r="28" style="stroke:var(--v41-accent);stroke-dashoffset:' + ringOffset(bedsPct) + ';"/></svg>'
      + '          <span class="v41-ring-val v41-num">' + t.totalBeds + '</span>'
      + '        </div>'
      + '        <div class="v41-ring-lbl">تخت فعال CCU</div>'
      + '      </div>'
      + '      <div class="v41-ring-tile" data-v41-open-tab="new" role="button" tabindex="0">'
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
      + '<section aria-label="منوی کاشی‌های زنده بخش‌ها">'
      + '  <div class="v43-metro-bar" id="v43MetroBar">'
      + '    <div class="v43-filter-scroll">' + catButtonsHtml + '</div>'
      + '  </div>'
      + '  <div class="v43-metro-grid" id="v43MetroGrid">' + tilesHtml + '</div>'
      + '</section>'
      + '<div class="v41-tools-strip">'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolQr">انتقال شیفت با QR</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolCopilot">دستیار صوت و عکس</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolNotes">یادداشت سریع شیفت</button>'
      + '  <button type="button" class="v41-tool-btn" id="v41ToolQuickV9">ابزارک‌های سریع بخش</button>'
      + '</div>';

    // Bind Hero CTAs
    document.getElementById('v41HeroLiveBtn').onclick = () => {
      if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('live');
      else if (typeof window.switchTab === 'function') window.switchTab('chat');
    };
    document.getElementById('v41HeroBotBtn').onclick = () => {
      if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('gemini');
      else if (typeof window.switchTab === 'function') window.switchTab('chat');
    };
    document.getElementById('v41HeroCcuBtn').onclick = () => {
      if (typeof window.switchTab === 'function') window.switchTab('new');
    };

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
    const meta = ALL_SECTIONS.find((s) => s.id === tabId);
    const well = document.getElementById('v41SecIconWell');
    const title = document.getElementById('v41SecTitle');
    const sub = document.getElementById('v41SecSub');
    if (well) {
      well.style.setProperty('--card-accent', meta ? meta.accent : 'var(--v41-accent)');
      well.style.setProperty('--card-tint', meta ? meta.tint : 'var(--v41-accent-soft)');
      well.innerHTML = V41_ICONS[tabId] || V41_ICONS.home;
    }
    if (title) title.textContent = meta ? meta.name : 'بخش برنامه';
    if (sub) sub.textContent = meta ? meta.desc : '';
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

  function mountThumbDock() {
    if (document.getElementById('v41ThumbDock')) return;
    const dock = document.createElement('nav');
    dock.id = 'v41ThumbDock';
    dock.setAttribute('aria-label', 'ناوبری اصلی سریع');
    dock.innerHTML = ''
      + '<span id="v41DockIndicator" aria-hidden="true"></span>'
      + '<button type="button" class="v41-dock-btn active" data-v41-dock="home">' + V41_ICONS.home + '<span>خانه</span></button>'
      + '<button type="button" class="v41-dock-btn" data-v41-dock="heart3d" aria-label="استودیو قلب ۳D" title="استودیو قلب ۳D">' + V41_ICONS.heart3d + '<span>قلب ۳D</span></button>'
      + '<button type="button" class="v41-dock-btn" data-v41-dock="report">' + V41_ICONS.report + '<span>گزارش</span></button>'
      + '<button type="button" class="v41-dock-btn" data-v41-dock="interpret">' + V41_ICONS.interpret + '<span>مفسر AI</span></button>'
      + '<button type="button" class="v41-dock-btn" data-v41-dock="chat">' + V41_ICONS.chat + '<span>Gemini</span></button>'
      + '<button type="button" class="v41-dock-btn" data-v41-dock="sheet">' + V41_ICONS.grid + '<span>بخش‌ها</span></button>';
    document.body.appendChild(dock);

    dock.querySelectorAll('[data-v41-dock]').forEach((btn) => {
      btn.onclick = () => {
        const dest = btn.getAttribute('data-v41-dock');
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

    window.addEventListener('resize', () => window.requestAnimationFrame(positionDockIndicator), { passive: true });
    window.requestAnimationFrame(positionDockIndicator);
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
    sheet.setAttribute('aria-label', 'انتخاب سریع میان همه بخش‌های برنامه');
    sheet.innerHTML = '<div class="v41-sheet-handle"></div>'
      + '<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">'
      + '  <strong style="font-size:16px;">دسترسی سریع به همه بخش‌های بالینی</strong>'
      + '  <button type="button" class="v41-sec-jump" id="v41SheetCloseBtn">بستن</button>'
      + '</div>'
      + '<div class="v43-sheet-search-wrap">'
      + '  <span class="v43-sheet-search-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>'
      + '  <input type="search" class="v43-sheet-search" id="v43SheetSearch" placeholder="جستجوی سریع بخش (مثلاً اعتباربخشی، دارو، CCU، خطا، قلب...)" autocomplete="off">'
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
    const searchInput = document.getElementById('v43SheetSearch');
    if (searchInput) searchInput.value = '';
    const grid = document.getElementById('v41SheetGrid');
    if (grid) {
      grid.innerHTML = '<button type="button" class="v41-sheet-item' + (currentView === 'home' ? ' active' : '') + '" data-sheet-dest="home" data-search="خانه کاشی صفحه اصلی">'
        + '<span style="color:var(--v41-accent);">' + V41_ICONS.home + '</span><span>صفحه خانه کاشی‌زنده</span></button>'
        + '<button type="button" class="v41-sheet-item' + (currentView === 'heart3d' ? ' active' : '') + '" data-sheet-dest="heart3d" data-search="استودیو قلب سه‌بعدی نوار ecg ایسکمی mi">'
        + '<span style="color:#f43f5e;">' + V41_ICONS.heart3d + '</span><span>استودیو قلب ۳D و نوار ۱۲ لید</span></button>'
        + '<button type="button" class="v41-sheet-item" data-sheet-dest="cloud" data-search="فضای ابری فایربیس بکاپ همگام اتاق">'
        + '<span style="color:#818cf8;">' + getTileIcon('cloud') + '</span><span>فضای ابری و اتاق CCU</span></button>'
        + ALL_SECTIONS.map((s) => '<button type="button" class="v41-sheet-item' + (currentView === s.id ? ' active' : '') + '" data-sheet-dest="' + s.id + '" data-search="' + esc(s.name + ' ' + s.desc) + '">'
          + '<span style="color:' + s.accent + ';">' + (V41_ICONS[s.id] || V41_ICONS.home) + '</span><span>' + esc(s.name) + '</span></button>').join('');
      grid.querySelectorAll('[data-sheet-dest]').forEach((btn) => {
        btn.onclick = () => {
          const dest = btn.getAttribute('data-sheet-dest');
          closeSectionsSheet();
          if (dest === 'home') {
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
  // 4. Non-Destructive Navigation Integration (Home <-> All 14 Tabs)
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
      const res = prevSwitch.apply(this, arguments);
      updateSectionBar(tabId);
      syncThumbDock(tabId);
      if (tabId === 'code99' && window.V45Code99 && typeof window.V45Code99.open === 'function') {
        window.V45Code99.open();
      } else if (tabId === 'pump' && window.V45Pump && typeof window.V45Pump.open === 'function') {
        window.V45Pump.open();
      } else if (tabId === 'ccu3d' && window.V45Ccu3D && typeof window.V45Ccu3D.open === 'function') {
        window.V45Ccu3D.open();
      } else if (tabId === 'lung3d' && window.V45Lung3D && typeof window.V45Lung3D.open === 'function') {
        window.V45Lung3D.open();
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
      + '  <label for="v45GfxQualitySel">کیفیت موتور گرافیکی سه‌بعدی (Three.js)</label>'
      + '  <select id="v45GfxQualitySel">'
      + '    <option value="auto"' + (gfx === 'auto' ? ' selected' : '') + '>هوشمند خودکار (مناسب موبایل، APK و دسکتاپ)</option>'
      + '    <option value="cinematic"' + (gfx === 'cinematic' ? ' selected' : '') + '>حداکثر سینمایی (ذرات و شیدر کامل)</option>'
      + '    <option value="lite"' + (gfx === 'lite' ? ' selected' : '') + '>سبک و کم‌مصرف (صرفه‌جویی باتری)</option>'
      + '  </select>'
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
    const gfxSel = document.getElementById('v45GfxQualitySel');
    if (gfxSel) {
      gfxSel.onchange = (e) => {
        const mode = e.target.value;
        if (window.V45ThreeCore && typeof window.V45ThreeCore.setQualityMode === 'function') {
          window.V45ThreeCore.setQualityMode(mode);
        } else {
          lsSet('V45_GFX_QUALITY', mode);
        }
        toast('✅ کیفیت گرافیک سه‌بعدی تنظیم شد');
      };
    }
  }

  // Pointer Reveal Light tracker for Bento Cards & Hero
  function initPointerGlow() {
    let raf = 0;
    let lastEv = null;
    document.addEventListener('pointermove', (ev) => {
      if (document.body.classList.contains('v41-motion-low')) return;
      lastEv = ev;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!lastEv) return;
        const target = lastEv.target && lastEv.target.closest ? lastEv.target.closest('.v41-bento-card, .v41-hero-card') : null;
        if (!target) return;
        const r = target.getBoundingClientRect();
        target.style.setProperty('--fx', Math.round(lastEv.clientX - r.left) + 'px');
        target.style.setProperty('--fy', Math.round(lastEv.clientY - r.top) + 'px');
      });
    }, { passive: true });
  }

  // Live clock updater on Bento Home
  function startClockTick() {
    setInterval(() => {
      const el = document.getElementById('v41HeroClock');
      if (el) el.textContent = new Date().toTimeString().slice(0, 5);
    }, 15000);
  }

  function bindThemeMenuSync() {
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

    // Expose public v41 API
    window.V41 = {
      version: '41',
      openHome,
      goHome: openHome,
      syncThumbDock,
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

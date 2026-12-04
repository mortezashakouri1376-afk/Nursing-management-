/* ============================================================================
 * Multi-Specialty Nursing Super-App v47 — Hub & Spoke Core Engine (13 Wards)
 * - Complete coverage of all 13 hospital nursing specialties:
 *     1. cardio     (قلب و آنژیوگرافی — Crimson, preserves 100% legacy cardiac data)
 *     2. icu        (مراقبت‌های ویژه ICU/CCU — Deep Teal)
 *     3. er         (اورژانس و تریاژ — Amber/Orange)
 *     4. medsurg    (داخلی و جراحی — Sky Blue)
 *     5. peds       (اطفال و نوزادان — Indigo/Violet)
 *     6. or         (اتاق عمل و ریکاوری OR/PACU — Emerald)
 *     7. obgyn      (زنان، زایمان و مامایی — Rose/Fuchsia)
 *     8. dialysis   (همودیالیز و نفرولوژی — Cyan)
 *     9. oncology   (انکولوژی و شیمی‌درمانی — Purple)
 *    10. neuro      (نورولوژی و استروک — Royal Blue)
 *    11. ortho      (ارتوپدی و سوختگی — Copper/Amber)
 *    12. psych      (روانپزشکی و سلامت روان — Olive)
 *    13. infectious (عفونی و کنترل عفونت — Crimson-Brick)
 * - Reversible Shared Core Localization (zero Cardiology text leakage)
 * - Namespaced localStorage + Cloud/JSON Snapshot Export & Import
 * - Unified Tile Grid Launcher Hub (no filter bar) + Pin-Default support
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

  // Bespoke clinical SVG icons for all 13 specialties & workspace modules
  const SPEC_ICONS = {
    cardio: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path class="v41-heart-body" d="M19.5 12.6L12 20.2l-7.5-7.6a5.1 5.1 0 0 1 7.2-7.2l.3.3.3-.3a5.1 5.1 0 0 1 7.2 7.2z"/><path class="v41-ecg-line" d="M3.5 12h4.2l1.6-3.2L11.8 15l1.8-3.8 1.2 1.8h5.7"/></svg></span>',
    icu: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2.2"/><path d="M5.5 10h3l1.5-3.2 2 6.2 1.8-3h4.7"/><path d="M8 20h8M12 16v4"/></svg></span>',
    er: '<span class="v41-svg-ico v41-anim-bolt" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="13 2 4 13.5 11.2 13.5 10 22 20 10.5 12.8 10.5 13 2"/></svg></span>',
    medsurg: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18"/><rect x="4" y="4" width="16" height="16" rx="3.5"/></svg></span>',
    peds: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="8.5" r="4.2"/><path d="M5.5 20a6.5 6.5 0 0 1 13 0"/><path d="M12 2.2v1.6M7.2 4.3l1.1 1.1M16.8 4.3l-1.1 1.1"/></svg></span>',
    or: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M4 20l5.5-5.5M14.5 9.5L20 4"/><path d="M15 4h5v5"/><path d="M6.5 11.5l6 6"/><circle cx="12" cy="12" r="2.2"/></svg></span>',
    obgyn: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="5"/><path d="M12 14v7M9 18h6"/></svg></span>',
    dialysis: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M8.5 5C6 5 4 7.3 4 10.5c0 3.7 2.2 6.5 4.8 6.5 1.7 0 2.5-1.1 2.5-2.6 0-1.2-.8-1.9-.8-3.4s.8-2.2.8-3.4C11.3 6 10.2 5 8.5 5z"/><path d="M15.5 5c2.5 0 4.5 2.3 4.5 5.5 0 3.7-2.2 6.5-4.8 6.5-1.7 0-2.5-1.1-2.5-2.6 0-1.2.8-1.9.8-3.4s-.8-2.2-.8-3.4c0-1.6 1.1-2.6 2.8-2.6z"/><path d="M10.5 15v5M13.5 15v5"/></svg></span>',
    oncology: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 14.5L7.5 21M12 14.5l4.5 6.5"/><path d="M12 14.5C8 11 7 7.5 8.5 5.2A4.2 4.2 0 0 1 12 3.5a4.2 4.2 0 0 1 3.5 1.7c1.5 2.3.5 5.8-3.5 9.3z"/></svg></span>',
    neuro: '<span class="v41-svg-ico v41-anim-wave" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9.5 4a3.5 3.5 0 0 0-3.4 2.7A3.2 3.2 0 0 0 4 9.7c0 1.2.6 2.2 1.6 2.8A3.3 3.3 0 0 0 7 18.5a3 3 0 0 0 2.5 1.5h2.5V4H9.5z"/><path d="M14.5 4a3.5 3.5 0 0 1 3.4 2.7A3.2 3.2 0 0 1 20 9.7c0 1.2-.6 2.2-1.6 2.8A3.3 3.3 0 0 1 17 18.5a3 3 0 0 1-2.5 1.5H12V4h2.5z"/></svg></span>',
    ortho: '<span class="v41-svg-ico v41-anim-shield" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6.5 4.5a2.2 2.2 0 1 0 1.6 3.7l7.7 7.7a2.2 2.2 0 1 0 3.7-1.6 2.2 2.2 0 1 0-1.6-3.7l-7.7-7.7a2.2 2.2 0 1 0-3.7 1.6z"/></svg></span>',
    psych: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 20c4.5 0 8-3.2 8-7.5S16.5 5 12 5 4 8.2 4 12.5c0 2.4 1.1 4.5 2.8 5.9"/><path d="M9 12.5c0-1.7 1.3-3 3-3s3 1.3 3 3-1.3 3-3 3"/><circle cx="12" cy="12.5" r="0.9" fill="currentColor"/></svg></span>',
    infectious: '<span class="v41-svg-ico v41-anim-alert" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M18.4 5.6l-2.8 2.8M8.4 15.6l-2.8 2.8"/></svg></span>',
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
    surg: '<span class="v41-svg-ico v41-anim-check" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M5 5h14v14H5z"/><path class="v41-check-stroke" d="M8.5 12.2l2.4 2.4 4.8-5"/></svg></span>',
    insulin: '<span class="v41-svg-ico v41-anim-scan" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M15.5 3.5l5 5M18 6l-9.5 9.5-3.5 1 1-3.5L15.5 3.5"/><path d="M10.5 8.5l2.5 2.5"/></svg></span>',
    dose: '<span class="v41-svg-ico v41-anim-pump" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M6 15.5l8.5-8.5a3.5 3.5 0 0 1 5 5L11 20.5a3.5 3.5 0 0 1-5-5z"/><path d="M10.2 11.2l4.6 4.6"/></svg></span>',
    vitals: '<span class="v41-svg-ico v41-anim-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 12h4l2-5 3 10 2.5-6 1.5 1h5"/></svg></span>',
    nicu: '<span class="v41-svg-ico v41-anim-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5"/><path d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M18.7 5.3l-1.8 1.8M7.1 16.9l-1.8 1.8"/></svg></span>',
    shift: '<span class="v41-svg-ico v41-anim-bars" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M7.5 10h9M7.5 14h6"/></svg></span>',
    timer: '<span class="v41-svg-ico v41-anim-bolt" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="13" r="8"/><path d="M12 9v4l2.5 2.5M9 2h6"/></svg></span>'
  };

  // ==========================================================================
  // 1. specialtiesConfig Schema (All 13 Hospital Nursing Specialties)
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
    },
    or: {
      id: 'or',
      prefix: 'or_',
      preserveLegacyKeys: false,
      nameFa: 'اتاق عمل و ریکاوری',
      shortNameFa: 'اتاق عمل OR',
      enTitle: 'Operating Room & PACU',
      taglineFa: 'چک‌لیست ایمنی WHO و شمارش گاز/ابزار، نمره ترخیص Aldrete ریکاوری و تایمر تورنیکت استریل',
      metaFa: 'WHO Checklist · Aldrete · Tourniquet',
      accent: '#059669',
      accent2: '#34d399',
      accentRgb: '5, 150, 105',
      accentSoft: 'rgba(5, 150, 105, 0.16)',
      tone: 'emerald',
      defaultBeds: 8,
      wardLabel3D: 'بخش اتاق عمل و ریکاوری (OR / PACU)',
      bedBlanketHex: 0x047857,
      accreditationFocusFa: 'سنجه‌های ایمنی جراحی WHO، شمارش کامل گاز و ابزار، جلوگیری از جراحی اشتباه و معیار ترخیص PACU',
      bottomNav: [
        { id: 'home', label: 'خانه OR', icon: 'home' },
        { id: 'or-who', label: 'چک WHO', icon: 'surg' },
        { id: 'or-pacu', label: 'Aldrete', icon: 'scales' },
        { id: 'or-timer', label: 'تورنیکت', icon: 'timer' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    obgyn: {
      id: 'obgyn',
      prefix: 'obgyn_',
      preserveLegacyKeys: false,
      nameFa: 'زنان، زایمان و مامایی',
      shortNameFa: 'زنان و زایمان',
      enTitle: 'OB/GYN & Labor Delivery',
      taglineFa: 'امتیاز آپگار و بیشاپ، پایش خونریزی PPH (QBL) و سولفات منیزیم، و دسته‌بندی CTG جنین',
      metaFa: 'Apgar · Bishop · PPH QBL · CTG',
      accent: '#db2777',
      accent2: '#f472b6',
      accentRgb: '219, 39, 119',
      accentSoft: 'rgba(219, 39, 119, 0.16)',
      tone: 'rose',
      defaultBeds: 14,
      wardLabel3D: 'بخش زنان، بلوک زایمان و مامایی',
      bedBlanketHex: 0xbe185d,
      accreditationFocusFa: 'سنجه‌های مادران پرخطر، مدیریت کد خونریزی مامایی (PPH)، اکلامپسی و احیای فوری نوزاد',
      bottomNav: [
        { id: 'home', label: 'خانه مامایی', icon: 'home' },
        { id: 'ob-scores', label: 'آپگار/بیشاپ', icon: 'scales' },
        { id: 'ob-pph', label: 'خونریزی PPH', icon: 'io' },
        { id: 'ob-ctg', label: 'پایش CTG', icon: 'vitals' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    dialysis: {
      id: 'dialysis',
      prefix: 'dialysis_',
      preserveLegacyKeys: false,
      nameFa: 'همودیالیز و نفرولوژی',
      shortNameFa: 'همودیالیز',
      enTitle: 'Hemodialysis & Nephrology',
      taglineFa: 'محاسبه نرخ UF و وزن خشک، کفایت URR و Kt/V، پایش فیستول AV/هپارین و مدیریت افت فشار IDH',
      metaFa: 'UF Rate · Kt/V · AV Fistula · IDH',
      accent: '#0891b2',
      accent2: '#22d3ee',
      accentRgb: '8, 145, 178',
      accentSoft: 'rgba(8, 145, 178, 0.16)',
      tone: 'cyan',
      defaultBeds: 12,
      wardLabel3D: 'بخش همودیالیز و نفرولوژی',
      bedBlanketHex: 0x0e7490,
      accreditationFocusFa: 'سنجه‌های ایمنی دستگاه دیالیز، کنترل عفونت هپاتیت/دسترسی عروقی و پایش وزن خشک بیمار',
      bottomNav: [
        { id: 'home', label: 'خانه دیالیز', icon: 'home' },
        { id: 'dia-uf', label: 'UF / Kt/V', icon: 'io' },
        { id: 'dia-access', label: 'فیستول AV', icon: 'dialysis' },
        { id: 'dia-comp', label: 'بحران IDH', icon: 'triage' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    oncology: {
      id: 'oncology',
      prefix: 'oncology_',
      preserveLegacyKeys: false,
      nameFa: 'انکولوژی و شیمی‌درمانی',
      shortNameFa: 'انکولوژی',
      enTitle: 'Oncology & Chemotherapy',
      taglineFa: 'محاسبه‌گر BSA موستلر، کالورت کربوپلاتین و ANC نوتروپنی، پادزهر نشت دارو و تب نوتروپنیک',
      metaFa: 'BSA · Calvert AUC · ANC · Extravasation',
      accent: '#9333ea',
      accent2: '#c084fc',
      accentRgb: '147, 51, 234',
      accentSoft: 'rgba(147, 51, 234, 0.16)',
      tone: 'violet',
      defaultBeds: 14,
      wardLabel3D: 'بخش انکولوژی و شیمی‌درمانی',
      bedBlanketHex: 0x7e22ce,
      accreditationFocusFa: 'سنجه‌های ایمنی داروهای سایتوتوکسیک، کیت نشت شیمی‌درمانی، دبل‌چک دوز و پروتکل تب نوتروپنیک',
      bottomNav: [
        { id: 'home', label: 'خانه انکو', icon: 'home' },
        { id: 'onc-calc', label: 'BSA / ANC', icon: 'dose' },
        { id: 'onc-extrav', label: 'نشت دارو', icon: 'triage' },
        { id: 'onc-safety', label: 'نوتروپنی', icon: 'bundle' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    neuro: {
      id: 'neuro',
      prefix: 'neuro_',
      preserveLegacyKeys: false,
      nameFa: 'نورولوژی و استروک',
      shortNameFa: 'نورولوژی',
      enTitle: 'Neurology & Stroke Unit',
      taglineFa: 'مقیاس کامل NIHSS و GCS/مردمک، دوز و تایمر طلایی tPA (۰.۹ mg/kg) و پایش CPP/تشنج',
      metaFa: 'NIHSS · tPA 0.9mg/kg · GCS · CPP',
      accent: '#2563eb',
      accent2: '#60a5fa',
      accentRgb: '37, 99, 235',
      accentSoft: 'rgba(37, 99, 235, 0.16)',
      tone: 'indigo',
      defaultBeds: 12,
      wardLabel3D: 'بخش نورولوژی و واحد استروک (Stroke Unit)',
      bedBlanketHex: 0x1d4ed8,
      accreditationFocusFa: 'سنجه‌های کد ۷۲۴ سکته مغزی حاد، زمان Door-to-Needle، ارزیابی دیسفاژی و پیشگیری از آسپیراسیون',
      bottomNav: [
        { id: 'home', label: 'خانه نئورو', icon: 'home' },
        { id: 'neu-nihss', label: 'NIHSS/GCS', icon: 'neuro' },
        { id: 'neu-tpa', label: 'کد tPA', icon: 'timer' },
        { id: 'neu-icp', label: 'ICP / تشنج', icon: 'vitals' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    ortho: {
      id: 'ortho',
      prefix: 'ortho_',
      preserveLegacyKeys: false,
      nameFa: 'ارتوپدی و سوختگی',
      shortNameFa: 'ارتوپدی/سوختگی',
      enTitle: 'Orthopedics & Burn Unit',
      taglineFa: 'پایش نوروواسکولار 6P و هشدار کمپارتمان، احیای مایع پارکلند سوختگی، و مراقبت تراکشن/گچ',
      metaFa: '6P Check · Compartment · Parkland · Cast',
      accent: '#b45309',
      accent2: '#f59e0b',
      accentRgb: '180, 83, 9',
      accentSoft: 'rgba(180, 83, 9, 0.16)',
      tone: 'amber',
      defaultBeds: 18,
      wardLabel3D: 'بخش ارتوپدی، تروما و سوختگی',
      bedBlanketHex: 0x92400e,
      accreditationFocusFa: 'سنجه‌های تشخیص زودرس سندرم کمپارتمان، پروفیلاکسی DVT/آمبولی چربی و کنترل عفونت زخم سوختگی',
      bottomNav: [
        { id: 'home', label: 'خانه ارتو', icon: 'home' },
        { id: 'ort-6p', label: 'پایش 6P', icon: 'ortho' },
        { id: 'ort-burn', label: 'پارکلند', icon: 'io' },
        { id: 'ort-care', label: 'تراکشن/گچ', icon: 'wound' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    psych: {
      id: 'psych',
      prefix: 'psych_',
      preserveLegacyKeys: false,
      nameFa: 'روانپزشکی و سلامت روان',
      shortNameFa: 'روانپزشکی',
      enTitle: 'Psychiatry & Behavioral Health',
      taglineFa: 'ارزیابی ریسک خودکشی SAD PERSONS، تایمر ۱۵ دقیقه‌ای پایش مهار فیزیکی و غربالگری عوارض EPS/NMS',
      metaFa: 'SAD PERSONS · Restraint 15m · EPS/NMS',
      accent: '#4d7c0f',
      accent2: '#84cc16',
      accentRgb: '77, 124, 15',
      accentSoft: 'rgba(77, 124, 15, 0.16)',
      tone: 'emerald',
      defaultBeds: 16,
      wardLabel3D: 'بخش روانپزشکی و سلامت روان',
      bedBlanketHex: 0x3f6212,
      accreditationFocusFa: 'سنجه‌های ایمنی محیطی ضدآسیب، مستندسازی قانونی مهار فیزیکی هر ۱۵ دقیقه و حقوق بیمار روانپزشکی',
      bottomNav: [
        { id: 'home', label: 'خانه روان', icon: 'home' },
        { id: 'psy-risk', label: 'ریسک آسیب', icon: 'psych' },
        { id: 'psy-restraint', label: 'پایش مهار', icon: 'timer' },
        { id: 'psy-meds', label: 'عوارض EPS', icon: 'dose' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    },
    infectious: {
      id: 'infectious',
      prefix: 'infectious_',
      preserveLegacyKeys: false,
      nameFa: 'عفونی و کنترل عفونت',
      shortNameFa: 'عفونی و ایزوله',
      enTitle: 'Infectious Disease & Isolation',
      taglineFa: 'ماتریس ایزولاسیون و ترتیب PPE، باندل ۱ ساعته سپسیس و qSOFA، و زمان‌بندی سطح سرمی آنتی‌بیوتیک',
      metaFa: 'Isolation PPE · qSOFA Sepsis · Vancomycin',
      accent: '#b91c1c',
      accent2: '#f87171',
      accentRgb: '185, 28, 28',
      accentSoft: 'rgba(185, 28, 28, 0.16)',
      tone: 'rose',
      defaultBeds: 16,
      wardLabel3D: 'بخش عفونی و ایزولاسیون تنفسی/تماسی',
      bedBlanketHex: 0x991b1b,
      accreditationFocusFa: 'سنجه‌های کنترل عفونت بیمارستانی، اتاق فشار منفی، مدیریت سپسیس ۱ ساعته و نظارت آنتی‌بیوتیکی',
      bottomNav: [
        { id: 'home', label: 'خانه عفونی', icon: 'home' },
        { id: 'inf-iso', label: 'ایزولاسیون', icon: 'infectious' },
        { id: 'inf-sepsis', label: 'سپسیس qSOFA', icon: 'triage' },
        { id: 'inf-abx', label: 'آنتی‌بیوتیک', icon: 'dose' },
        { id: 'report', label: 'گزارش', icon: 'report' },
        { id: 'sheet', label: 'ابزارها', icon: 'grid' }
      ]
    }
  };

  const SPECIALTY_ORDER = [
    'cardio', 'icu', 'er', 'medsurg', 'peds',
    'or', 'obgyn', 'dialysis', 'oncology', 'neuro',
    'ortho', 'psych', 'infectious'
  ];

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
      if (window.V42Cloud && typeof window.V42Cloud.scheduleAutoSync === 'function') {
        window.V42Cloud.scheduleAutoSync();
      }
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

  // Export structured snapshot for a single specialty (used by Firestore Cloud Vault & JSON Backup)
  function exportSpecialtySnapshot(specId) {
    const id = specialtiesConfig[specId] ? specId : getActiveId();
    const spec = specialtiesConfig[id];
    const prefix = spec.prefix;
    const workspaceData = {};
    let hasCustomData = false;

    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith(prefix)) continue;
        const logical = k.slice(prefix.length);
        if (logical === 'ward_bed_count' || logical === 'ward_beds' || logical === 'shift_handover_note' || logical === 'shift_tasks') continue;
        const raw = localStorage.getItem(k);
        if (raw === null || raw === undefined) continue;
        let parsed = raw;
        try { parsed = JSON.parse(raw); } catch (e) { parsed = raw; }
        workspaceData[logical] = parsed;
        hasCustomData = true;
      }
    } catch (e) {}

    const bedCount = getWardBedCount(id);
    const wardBedsRaw = storeGet('ward_beds', [], id);
    const wardBeds = Array.isArray(wardBedsRaw) ? wardBedsRaw.slice(0, 30) : [];
    const handoverNote = String(storeGet('shift_handover_note', '', id) || '').slice(0, 4000);
    const shiftTasksRaw = storeGet('shift_tasks', [], id);
    const shiftTasks = Array.isArray(shiftTasksRaw) ? shiftTasksRaw.slice(0, 40) : [];
    if (wardBeds.length > 0 || handoverNote.length > 0 || shiftTasks.length > 0 || bedCount !== spec.defaultBeds) {
      hasCustomData = true;
    }

    return {
      specialtyId: id,
      bedCount,
      wardBeds,
      handoverNote,
      shiftTasks,
      workspaceData,
      hasCustomData
    };
  }

  function importSpecialtySnapshot(specId, snap) {
    if (!specialtiesConfig[specId] || !snap || typeof snap !== 'object') return false;
    try {
      if (Number.isFinite(Number(snap.bedCount))) {
        const clamped = Math.max(1, Math.min(30, Math.round(Number(snap.bedCount))));
        localStorage.setItem(resolveKey(specId, 'ward_bed_count'), String(clamped));
      }
      if (Array.isArray(snap.wardBeds) && snap.wardBeds.length > 0) {
        localStorage.setItem(resolveKey(specId, 'ward_beds'), JSON.stringify(snap.wardBeds.slice(0, 30)));
      }
      if (typeof snap.handoverNote === 'string') {
        localStorage.setItem(resolveKey(specId, 'shift_handover_note'), snap.handoverNote.slice(0, 4000));
      }
      if (Array.isArray(snap.shiftTasks)) {
        localStorage.setItem(resolveKey(specId, 'shift_tasks'), JSON.stringify(snap.shiftTasks.slice(0, 40)));
      }
      if (snap.workspaceData && typeof snap.workspaceData === 'object') {
        Object.keys(snap.workspaceData).forEach((logical) => {
          if (!logical || logical.length > 80 || logical === 'shift_tasks') return;
          const val = snap.workspaceData[logical];
          localStorage.setItem(
            resolveKey(specId, logical),
            typeof val === 'string' ? val : JSON.stringify(val)
          );
        });
      }
      return true;
    } catch (e) {
      return false;
    }
  }

  function exportAllSpecialties() {
    const out = {};
    SPECIALTY_ORDER.forEach((id) => {
      const snap = exportSpecialtySnapshot(id);
      if (snap.hasCustomData) out[id] = snap;
    });
    return out;
  }

  function importAllSpecialties(map) {
    if (!map || typeof map !== 'object') return 0;
    let count = 0;
    Object.keys(map).forEach((id) => {
      if (importSpecialtySnapshot(id, map[id])) count++;
    });
    return count;
  }

  // ==========================================================================
  // 3. Reversible Shared-Core Localization (Eliminates Cardio Text Leakage)
  // ==========================================================================
  const origTextCache = new WeakMap();
  const origAttrCache = new WeakMap();
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE']);

  function localizeStringForSpecialty(orig, spec) {
    if (!orig || spec.id === 'cardio') return orig;
    const name = spec.nameFa;
    const shortName = spec.shortNameFa || spec.nameFa;
    return orig
      .replace(/بخش\s*مراقبت[‌ ]*های\s*ویژه\s*قلب\s*\(CCU\)/g, 'بخش ' + name)
      .replace(/پرستاری\s*قلب\s*و\s*آنژیوگرافی/g, 'پرستاری ' + name)
      .replace(/بخش\s*قلب\s*و\s*CCU/g, 'بخش ' + name)
      .replace(/بخش\s*قلب\s*و\s*آنژیوگرافی/g, 'بخش ' + name)
      .replace(/بخش\s*قلب/g, 'بخش ' + name)
      .replace(/پرستاری\s*قلب/g, 'پرستاری ' + name)
      .replace(/بیمار\s*قلبی/g, 'بیمار بخش ' + shortName)
      .replace(/بیماران\s*قلبی/g, 'بیماران بخش ' + shortName)
      .replace(/اتاق\s*مشترک\s*CCU/g, 'اتاق مشترک ' + shortName)
      .replace(/اتاق\s*CCU/g, 'اتاق ' + shortName)
      .replace(/بخش\s*CCU/g, 'بخش ' + shortName)
      .replace(/چک‌لیست\s*قبل\/بعد\s*آنژیوگرافی/g, 'چک‌لیست مراقبت‌های پروسیجر (' + shortName + ')')
      .replace(/قبل\/بعد\s*آنژیوگرافی/g, 'مراقبت‌های پروسیجر ' + shortName)
      .replace(/آنژیوگرافی\/پروسیجر/g, 'پروسیجرهای ' + shortName)
      .replace(/آنژیوگرافی/g, 'پروسیجر تخصصی ' + shortName)
      .replace(/آنژیو/g, 'پروسیجر')
      .replace(/کاتتریزاسیون/g, 'پروسیجر تهاجمی')
      .replace(/کاردیولوژی/g, name)
      .replace(/\bCCU\b/g, shortName)
      .replace(/قلبی/g, shortName);
  }

  function applySharedCoreLocalization(spec) {
    // 1. Update browser tab title dynamically
    document.title = spec.id === 'cardio'
      ? 'سیستم جامع پرستاری قلب'
      : (spec.nameFa + ' — سوپراپ پرستاری');

    // 2. Walk shared tabs safely (skipping print sheet so hospital forms stay untouched)
    const sharedIds = ['tab-report', 'tab-errors', 'tab-chat', 'tab-settings'];
    const hasCardioKeyword = /CCU|قلب|آنژیو|کاتتریزاسیون|کاردیو/;

    sharedIds.forEach((tid) => {
      const root = document.getElementById(tid);
      if (!root) return;

      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(node) {
          const parent = node.parentElement;
          if (!parent) return NodeFilter.FILTER_REJECT;
          if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          if (parent.closest('.v46-shared-scope-bar') || parent.closest('.hw-print-sheet') || parent.closest('#hwPrintArea')) {
            return NodeFilter.FILTER_REJECT;
          }
          const txt = origTextCache.has(node) ? origTextCache.get(node) : node.nodeValue;
          if (!txt || !hasCardioKeyword.test(txt)) return NodeFilter.FILTER_SKIP;
          return NodeFilter.FILTER_ACCEPT;
        }
      });

      const nodes = [];
      while (walker.nextNode()) nodes.push(walker.currentNode);

      nodes.forEach((node) => {
        if (!origTextCache.has(node)) origTextCache.set(node, node.nodeValue);
        const orig = origTextCache.get(node);
        const nextVal = spec.id === 'cardio' ? orig : localizeStringForSpecialty(orig, spec);
        if (node.nodeValue !== nextVal) node.nodeValue = nextVal;
      });

      // Localize placeholders on inputs/textareas reversibly
      root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
        if (el.closest('.v46-shared-scope-bar')) return;
        const origPh = origAttrCache.has(el) ? origAttrCache.get(el) : el.getAttribute('placeholder');
        if (!origPh || !hasCardioKeyword.test(origPh)) return;
        if (!origAttrCache.has(el)) origAttrCache.set(el, origPh);
        const nextPh = spec.id === 'cardio' ? origPh : localizeStringForSpecialty(origPh, spec);
        if (el.getAttribute('placeholder') !== nextPh) el.setAttribute('placeholder', nextPh);
      });
    });

    // 3. Auto-sync default ward name in Error Reporter form when non-cardio
    const errWard = document.getElementById('errWard') || document.querySelector('#tab-errors input[name="ward"]');
    if (errWard && errWard.tagName === 'INPUT') {
      const cur = (errWard.value || '').trim();
      const knownNames = SPECIALTY_ORDER.map((id) => specialtiesConfig[id].nameFa);
      if (!cur || cur === 'CCU' || cur === 'بخش قلب' || knownNames.includes(cur)) {
        errWard.value = spec.id === 'cardio' ? 'CCU' : spec.nameFa;
      }
    }
  }

  // ==========================================================================
  // 4. Active Specialty State, Pin-Default & Theme Accent Application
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
        hdrTitle.innerHTML = '<span class="v46-hdr-title-txt">' + esc(spec.nameFa) + '</span> <small>' + (sm ? esc(sm.textContent) : 'v47') + '</small>';
      } else {
        mainTxt.textContent = spec.nameFa;
      }
    }
    updateHeaderSwitcherBtn();
    updateSharedCoreContextBanner();
    applySharedCoreLocalization(spec);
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
      btn.title = 'تغییر بخش / بازگشت به لانچر ۱۳ تخصص';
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
    const sharedTabs = ['tab-report', 'tab-errors', 'tab-accreditation', 'tab-chat', 'tab-settings'];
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
        + '  <span class="v46-scope-ico">' + (SPEC_ICONS[spec.id] || SPEC_ICONS.launcher) + '</span>'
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
  // 5. Specialty Launcher Hub (Unified 13-Tile Grid — No Filter Bar)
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
        + '    <div class="v46-tile-ico-box">' + (SPEC_ICONS[id] || SPEC_ICONS.launcher) + '</div>'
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
      + '    <div class="v46-launcher-meta">'
      + '      <span>سوپراپ جامع پرستاری بیمارستان</span>'
      + '      <span aria-hidden="true">·</span>'
      + '      <span>۱۳ بخش تخصصی</span>'
      + (dateFa ? '<span aria-hidden="true">·</span><span>' + esc(dateFa) + '</span>' : '')
      + '      <span aria-hidden="true">·</span>'
      + '      <span class="v41-num">' + esc(nowTime) + '</span>'
      + '    </div>'
      + '    <h2 class="v46-launcher-title">بخش بالینی خود را انتخاب کنید</h2>'
      + '    <p class="v46-launcher-sub">پوشش کامل تمام ۱۳ شاخه بیمارستانی؛ هر بخش با ابزارهای بالینی اختصاصی، نوار ناوبری ایزوله، ذخیره‌سازی جداگانه، بکاپ ابری و نقشه سه‌بعدی ۱ تا ۳۰ تخت اجرا می‌شود.</p>'
      + '  </div>'
      + '  <div class="v46-launcher-grid">' + cardsHtml + '</div>'
      + '  <div class="v46-launcher-quickbar">'
      + '    <button type="button" class="v46-quick-btn" id="v46LaunchCloudBtn">خزانه ابری شخصی (۱۳ بخش)</button>'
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

  function getAiSpecialtyPayload() {
    const sp = getActive();
    const sid = sp.id || 'cardio';
    const parts = [];
    parts.push(`بخش فعال: ${sp.nameFa} (${sp.enTitle || sid})`);

    // 1. Active patient chart fields (shared across all wards)
    try {
      const ptName = document.getElementById('rep_adm_name')?.value?.trim() || '';
      const bp = document.getElementById('rep_dur_bp')?.value?.trim() || '';
      const pr = document.getElementById('rep_dur_pr')?.value?.trim() || '';
      const spo2 = document.getElementById('rep_dur_spo2')?.value?.trim() || '';
      const rr = document.getElementById('rep_dur_rr')?.value?.trim() || '';
      const temp = document.getElementById('rep_dur_temp')?.value?.trim() || '';
      if (ptName || bp || pr || spo2) {
        parts.push(`پرونده فعال: ${ptName || 'بیمار فعلی'} | BP:${bp || '-'} HR:${pr || '-'} RR:${rr || '-'} SpO2:${spo2 || '-'} T:${temp || '-'}`);
      }
    } catch (e) {}

    // 2. Live ward-specific data from namespaced store
    try {
      if (sid === 'cardio') {
        const beds = JSON.parse(localStorage.getItem('CARDIAC_CCU_BEDS_V39') || '[]');
        if (Array.isArray(beds) && beds.length) {
          parts.push('تخت‌های CCU: ' + beds.slice(0, 5).map((b) => `تخت ${b.no} (${b.name || '-'}, وضعیت:${b.st || '-'}${b.news2 != null ? ', NEWS2=' + b.news2 : ''}${b.pump ? ', پمپ:' + b.pump : ''})`).join(' | '));
        }
      } else {
        const bedCount = getWardBedCount(sid);
        if (bedCount) parts.push(`تعداد تخت‌های فعال بخش: ${bedCount}`);
        const prefix = sp.prefix || (sid + '_');
        const liveSnippets = [];
        for (let i = 0; i < localStorage.length && liveSnippets.length < 4; i++) {
          const k = localStorage.key(i);
          if (!k || !k.startsWith(prefix) || k.endsWith('ward_beds')) continue;
          const raw = localStorage.getItem(k);
          if (!raw || raw.length > 900) continue;
          try {
            const val = JSON.parse(raw);
            if (val && typeof val === 'object') {
              const label = k.slice(prefix.length);
              const compact = Array.isArray(val)
                ? `${label}: ${val.length} مورد ثبت‌شده`
                : `${label}: ${JSON.stringify(val).slice(0, 180)}`;
              liveSnippets.push(compact);
            }
          } catch (e) {}
        }
        if (liveSnippets.length) parts.push('وضعیت ابزارهای زنده بخش: ' + liveSnippets.join(' | '));
      }
    } catch (e) {}

    // 3. Active 3D Studio pathology if available
    try {
      if (sid === 'cardio' && window.V42Heart && typeof window.V42Heart.getDiagnostics === 'function') {
        const d = window.V42Heart.getDiagnostics();
        if (d) parts.push(`مدل ۳D قلب: ریتم=${d.rhythm || '-'}, HR=${d.bpm || '-'}, شریان=${d.ischemia || 'نرمال'}`);
      } else if (window.V48Specialty3D && typeof window.V48Specialty3D.getActiveState === 'function') {
        const st3d = window.V48Specialty3D.getActiveState(sid);
        if (st3d && st3d.presetTitle) parts.push(`مدل ۳D بخش: ${st3d.presetTitle}`);
      }
    } catch (e) {}

    return {
      specialtyId: sid,
      specialtyNameFa: sp.nameFa,
      specialtyNameEn: sp.enTitle || sid,
      specialtyContext: parts.join('\n').slice(0, 1400)
    };
  }

  window.V46Specialties = {
    version: '49',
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
    applySharedCoreLocalization,
    mountHeaderSwitcherBtn,
    getAiSpecialtyPayload,
    onChange: (cb) => { if (typeof cb === 'function') listeners.push(cb); },
    store: {
      resolveKey,
      get: storeGet,
      set: storeSet,
      getWardBedCount,
      setWardBedCount,
      exportSpecialtySnapshot,
      importSpecialtySnapshot,
      exportAllSpecialties,
      importAllSpecialties
    }
  };
})();

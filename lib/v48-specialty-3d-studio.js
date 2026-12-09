/* ============================================================================
 * Multi-Specialty 3D Clinical Studios v48 — Controller, Config, Home Widget &
 * Full-Screen Interactive WebGL Studio for All 12 Non-Cardiology Specialties
 * - Exact visual & functional parity with Cardiology's 3D Heart Studio
 * - Zero WebGL on Home (reactive inline SVG overview card -> 60fps scroll)
 * - Lazy Three.js mount on modal open via V45ThreeCore (single active context)
 * - Natural PBR / X-Ray Fresnel / Hologram Scanline + Anatomical Cutaway Plane
 * - Live sync with V46Specialties.store calculators + 1-click nursing report
 * ============================================================================ */
(function () {
  'use strict';

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function storeGetFor(specId, key, fallback) {
    try {
      if (window.V46Specialties && window.V46Specialties.store) {
        const raw = localStorage.getItem(specId + '_' + key);
        if (raw !== null) return JSON.parse(raw);
      }
    } catch (e) {}
    return fallback;
  }

  function storeSetFor(specId, key, value) {
    try {
      localStorage.setItem(specId + '_' + key, JSON.stringify(value));
    } catch (e) {}
  }

  function notify(msg) {
    if (typeof window.v41Toast === 'function') window.v41Toast(msg);
    else if (typeof window.showToast === 'function') window.showToast(msg);
  }

  // --------------------------------------------------------------------------
  // 1. Bespoke Reactive Inline SVGs for Home 3D Overview Widget (Zero WebGL)
  // --------------------------------------------------------------------------
  const HOME_SVGS = {
    icu: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gIcu" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2dd4bf"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs>'
      + '<rect x="74" y="10" width="12" height="34" rx="5" fill="#cbd5e1"/>'
      + '<path d="M74 20h12M74 28h12M74 36h12" stroke="#0f172a" stroke-width="1.6"/>'
      + '<path d="M80 42 C60 44 36 62 34 94 C33 114 48 122 62 118 C72 115 76 102 76 86 Z" fill="url(#gIcu)" opacity="0.88" stroke="#99f6e4" stroke-width="1.8"/>'
      + '<path d="M80 42 C100 44 124 62 126 94 C127 114 112 122 98 118 C88 115 84 102 84 86 Z" fill="url(#gIcu)" opacity="0.88" stroke="#99f6e4" stroke-width="1.8"/>'
      + '<path d="M80 42 L60 66 M80 42 L100 66 M60 66 L48 86 M100 66 L112 86" stroke="#f0fdfa" stroke-width="2.2" stroke-linecap="round"/>'
      + '<path d="M36 124 Q80 112 124 124" stroke="#f43f5e" stroke-width="3" stroke-linecap="round" opacity="0.8"/>'
      + '</svg>',

    er: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gEr" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fb923c"/><stop offset="100%" stop-color="#dc2626"/></linearGradient></defs>'
      + '<rect x="64" y="12" width="32" height="14" rx="6" fill="#f59e0b" stroke="#fef3c7" stroke-width="1.5"/>'
      + '<rect x="75" y="28" width="10" height="82" rx="4" fill="#e2e8f0"/>'
      + '<path d="M46 42 Q80 34 114 42 M40 58 Q80 50 120 58 M40 74 Q80 66 120 74 M44 90 Q80 82 116 90 M52 106 Q80 98 108 106" stroke="#e2e8f0" stroke-width="3.2" stroke-linecap="round" opacity="0.85"/>'
      + '<ellipse cx="102" cy="70" rx="18" ry="26" fill="url(#gEr)" opacity="0.55" stroke="#fca5a5" stroke-width="1.8"/>'
      + '<line x1="138" y1="54" x2="110" y2="66" stroke="#38bdf8" stroke-width="3" stroke-linecap="round"/>'
      + '<circle cx="138" cy="54" r="4" fill="#38bdf8"/>'
      + '</svg>',

    medsurg: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gMs" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#34d399"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs>'
      + '<ellipse cx="48" cy="58" rx="18" ry="28" fill="#b45309" stroke="#fde68a" stroke-width="1.6"/>'
      + '<ellipse cx="96" cy="58" rx="18" ry="28" fill="#b45309" stroke="#fde68a" stroke-width="1.6"/>'
      + '<path d="M56 76 Q64 98 66 118 M88 76 Q80 98 78 118" stroke="#fcd34d" stroke-width="2.4" stroke-linecap="round"/>'
      + '<rect x="26" y="102" width="108" height="22" rx="7" fill="url(#gMs)" opacity="0.85" stroke="#a7f3d0" stroke-width="1.5"/>'
      + '<circle cx="128" cy="72" r="14" fill="#0ea5e9" opacity="0.72" stroke="#bae6fd" stroke-width="2"/>'
      + '<path d="M128 86 Q128 106 108 108" stroke="#bae6fd" stroke-width="2.2" fill="none"/>'
      + '</svg>',

    peds: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gPed" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.72"/><stop offset="100%" stop-color="#6366f1" stop-opacity="0.08"/></linearGradient></defs>'
      + '<rect x="44" y="12" width="72" height="12" rx="6" fill="#38bdf8"/>'
      + '<polygon points="48,24 112,24 134,98 26,98" fill="url(#gPed)"/>'
      + '<rect x="28" y="46" width="104" height="58" rx="14" stroke="#a5b4fc" stroke-width="2" fill="rgba(99,102,241,0.12)"/>'
      + '<circle cx="58" cy="76" r="11" fill="#fde68a"/>'
      + '<rect x="68" y="67" width="38" height="19" rx="9" fill="#c7d2fe"/>'
      + '<rect x="22" y="104" width="116" height="18" rx="7" fill="#334155" stroke="#818cf8" stroke-width="1.5"/>'
      + '</svg>',

    or: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gOr" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#38bdf8" stop-opacity="0.65"/><stop offset="100%" stop-color="#0284c7" stop-opacity="0.06"/></linearGradient></defs>'
      + '<ellipse cx="80" cy="24" rx="34" ry="11" fill="#e2e8f0" stroke="#38bdf8" stroke-width="2"/>'
      + '<polygon points="50,30 110,30 132,108 28,108" fill="url(#gOr)"/>'
      + '<rect x="24" y="92" width="112" height="24" rx="8" fill="#0f766e" stroke="#5eead4" stroke-width="1.6"/>'
      + '<rect x="42" y="76" width="76" height="18" rx="9" fill="#eab39c"/>'
      + '<rect x="52" y="72" width="22" height="26" rx="4" fill="#0284c7" stroke="#bae6fd" stroke-width="1.6"/>'
      + '<line x1="84" y1="85" x2="108" y2="85" stroke="#ef4444" stroke-width="2.8" stroke-linecap="round"/>'
      + '</svg>',

    obgyn: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gOb" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#f472b6"/><stop offset="100%" stop-color="#be185d"/></linearGradient></defs>'
      + '<path d="M80 18 C46 20 30 50 38 82 C44 102 64 114 74 124 L86 124 C96 114 116 102 122 82 C130 50 114 20 80 18 Z" fill="url(#gOb)" opacity="0.32" stroke="#f9a8d4" stroke-width="2.2"/>'
      + '<ellipse cx="98" cy="44" rx="14" ry="9" fill="#9f1239"/>'
      + '<circle cx="80" cy="90" r="14" fill="#fbcfe8"/>'
      + '<path d="M76 76 C62 66 64 46 84 48 C96 49 98 66 86 76" fill="#fda4af" opacity="0.9"/>'
      + '<path d="M98 50 Q88 64 82 72" stroke="#38bdf8" stroke-width="2.2" stroke-dasharray="3 2"/>'
      + '<ellipse cx="80" cy="124" rx="14" ry="5" stroke="#f472b6" stroke-width="2.4"/>'
      + '</svg>',

    dialysis: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<rect x="82" y="20" width="38" height="96" rx="12" fill="rgba(14,165,233,0.18)" stroke="#38bdf8" stroke-width="2"/>'
      + '<path d="M92 32 V104 M98 32 V104 M104 32 V104 M110 32 V104" stroke="#f8fafc" stroke-width="1.6" opacity="0.8"/>'
      + '<circle cx="44" cy="68" r="22" fill="rgba(15,23,42,0.75)" stroke="#38bdf8" stroke-width="2.4"/>'
      + '<circle cx="44" cy="68" r="7" fill="#ef4444"/>'
      + '<path d="M44 46 C44 26 70 22 82 32" stroke="#ef4444" stroke-width="3" fill="none"/>'
      + '<path d="M82 104 C66 116 44 108 44 90" stroke="#3b82f6" stroke-width="3" fill="none"/>'
      + '</svg>',

    oncology: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<path d="M86 24 C108 26 116 48 116 118" stroke="#3b82f6" stroke-width="14" stroke-linecap="round" opacity="0.45"/>'
      + '<circle cx="54" cy="74" r="22" fill="#cbd5e1" stroke="#c084fc" stroke-width="2.4"/>'
      + '<circle cx="54" cy="74" r="12" fill="#9333ea"/>'
      + '<path d="M54 74 L54 34 L34 26" stroke="#f8fafc" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'
      + '<path d="M76 74 C92 70 112 52 116 96" stroke="#e879f9" stroke-width="3" fill="none"/>'
      + '<circle cx="116" cy="48" r="4" fill="#38bdf8"/><circle cx="128" cy="76" r="4" fill="#38bdf8"/><circle cx="104" cy="96" r="4" fill="#38bdf8"/>'
      + '</svg>',

    neuro: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<defs><linearGradient id="gNeu" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fbbf24"/><stop offset="100%" stop-color="#d97706"/></linearGradient></defs>'
      + '<path d="M78 26 C48 24 30 46 32 72 C34 94 52 106 76 104 Z" fill="url(#gNeu)" opacity="0.82" stroke="#fde68a" stroke-width="1.8"/>'
      + '<path d="M82 26 C112 24 130 46 128 72 C126 94 108 106 84 104 Z" fill="url(#gNeu)" opacity="0.82" stroke="#fde68a" stroke-width="1.8"/>'
      + '<path d="M52 54 Q64 46 72 58 M46 74 Q60 68 70 80 M108 54 Q96 46 88 58 M114 74 Q100 68 90 80" stroke="#78350f" stroke-width="2.2" stroke-linecap="round"/>'
      + '<circle cx="104" cy="64" r="9" fill="#ef4444" opacity="0.72" stroke="#fecaca" stroke-width="1.5"/>'
      + '<rect x="74" y="102" width="12" height="24" rx="5" fill="#e2e8f0"/>'
      + '</svg>',

    ortho: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<path d="M68 18 L86 18 L82 64 L68 58 Z" fill="#f1ead8" stroke="#fb923c" stroke-width="1.8"/>'
      + '<path d="M70 68 L84 74 L86 122 L68 122 Z" fill="#f1ead8" stroke="#fb923c" stroke-width="1.8"/>'
      + '<line x1="77" y1="22" x2="77" y2="118" stroke="#94a3b8" stroke-width="3.5" stroke-dasharray="5 2"/>'
      + '<path d="M98 22 L104 22 L102 118 L96 118 Z" fill="#e5dec9" opacity="0.8"/>'
      + '<path d="M56 26 Q50 70 58 116" stroke="#ef4444" stroke-width="3" fill="none"/>'
      + '<path d="M64 62 L90 66" stroke="#ef4444" stroke-width="2.6"/>'
      + '</svg>',

    psych: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<ellipse cx="80" cy="70" rx="56" ry="44" stroke="#a78bfa" stroke-width="1.8" stroke-dasharray="5 4" opacity="0.65"/>'
      + '<path d="M24 54 Q52 46 66 70 Q52 94 24 86 Z" fill="#7c3aed" stroke="#ddd6fe" stroke-width="1.8"/>'
      + '<path d="M136 50 Q106 54 100 70 Q106 86 136 90 Z" fill="#4f46e5" stroke="#c7d2fe" stroke-width="1.8"/>'
      + '<circle cx="78" cy="58" r="4.5" fill="#38bdf8"/><circle cx="86" cy="72" r="4.5" fill="#2dd4bf"/><circle cx="76" cy="84" r="4.5" fill="#f472b6"/>'
      + '<circle cx="94" cy="60" r="3.5" fill="#fde047"/><circle cx="92" cy="82" r="3.5" fill="#38bdf8"/>'
      + '</svg>',

    infectious: '<svg viewBox="0 0 160 140" fill="none" aria-hidden="true">'
      + '<rect x="26" y="16" width="108" height="108" rx="16" stroke="#84cc16" stroke-width="2" fill="rgba(132,204,22,0.08)"/>'
      + '<rect x="52" y="10" width="56" height="12" rx="4" fill="#475569" stroke="#bef264" stroke-width="1.4"/>'
      + '<circle cx="80" cy="72" r="24" fill="#dc2626" stroke="#fca5a5" stroke-width="2"/>'
      + '<path d="M80 48 V36 M80 96 V108 M56 72 H44 M104 72 H116 M63 55 L54 46 M97 55 L106 46 M63 89 L54 98 M97 89 L106 98" stroke="#f97316" stroke-width="2.8" stroke-linecap="round"/>'
      + '<path d="M40 96 Q44 56 62 28 M120 96 Q116 56 98 28" stroke="#bef264" stroke-width="1.8" stroke-dasharray="3 3"/>'
      + '</svg>'
  };

  // --------------------------------------------------------------------------
  // 2. Complete Clinical & 3D Studio Configuration for All 12 Non-Cardio Wards
  // --------------------------------------------------------------------------
  const SPEC_3D_CONFIG = {
    icu: {
      id: 'icu',
      titleFa: 'استودیوی سه‌بعدی ریه و ونتیلاتور ICU',
      subtitleFa: 'شبیه‌ساز ۵ لوب ریوی، لوله تراشه، دیافراگم و مکانیک تنفسی زنده',
      kickerFa: 'استودیوی ۳D مراقبت‌های ویژه',
      accentHex: 0x0d9488,
      primaryTabId: 'icu-vent',
      primaryTabLabel: 'ونتیلاتور و ABG',
      param1: { label: 'تعداد تنفس (RR)', unit: '/min', min: 8, max: 36, step: 1, def: 16 },
      param2: { label: 'فشار مثبت انتهای بازدم (PEEP)', unit: 'cmH₂O', min: 4, max: 20, step: 1, def: 8 },
      pathologies: [
        { id: 'normal', label: 'تهویه نرمال', badge: 'پایش روتین', note: 'اتساع متقارن ۵ لوب ریوی با کمپلیانس نرمال و تبادل اکسیژن مطلوب.' },
        { id: 'ards', label: 'سندرم ARDS', badge: 'حفاظت ریوی', note: 'سفتی پارانشیم ریه و کاهش کمپلیانس؛ Tidal Volume معادل 6 mL/kg IBW و PEEP تیتره‌شده طبق ARDSNet اعمال شود.' },
        { id: 'edema', label: 'ادم حاد ریوی', badge: 'تجمع مایع', note: 'تجمع مایع در قاعده دو ریه و افزایش مقاومت راه هوایی؛ پوزیشن نیمه‌نشسته، دیورتیک وریدی و پایش SpO₂ الزامی است.' },
        { id: 'pneumothorax', label: 'پنوموتوراکس چپ', badge: 'اورژانس فوری', note: 'کلاپس ریه چپ همراه با انحراف تراشه به راست و افزایش Peak Pressure؛ آماده دکمپرشن و تعبیه چست‌تیوب.' },
        { id: 'bronchospasm', label: 'برونکواسپاسم حاد', badge: 'مقاومت بالا', note: 'افزایش مقاومت راه‌های هوایی و بازدم طولانی؛ نبولایزر برونکودیلاتور و بررسی Auto-PEEP انجام شود.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای قدامی', pos: [0, 0.25, 5.2], target: [0, 0.1, 0] },
        { id: 'airway', label: 'تراشه و ETT', pos: [0.4, 1.85, 3.1], target: [0, 1.25, 0] },
        { id: 'oblique', label: 'نمای مایل', pos: [3.6, 1.0, 3.8], target: [0, 0.0, 0] },
        { id: 'bases', label: 'قاعده ریه و دیافراگم', pos: [-2.4, -0.5, 4.1], target: [0, -0.55, 0] }
      ],
      anatomy: {
        trachea: { title: 'تراشه و برونش‌های اصلی', desc: 'حلقه‌های غضروفی Cشکل راه هوایی فوقانی. در پنوموتوراکس فشاری دچار انحراف به سمت مقابل می‌شود.' },
        ett: { title: 'لوله تراشه (ETT) و کاف', desc: 'فشار کاف باید بین ۲۰ تا ۳۰ سانتی‌متر آب نگه داشته شود و عمق لوله در گوشه لب در هر شیفت کنترل گردد.' },
        right_lung: { title: 'ریه راست (۳ لوب)', desc: 'دارای لوب‌های فوقانی، میانی و تحتانی. در آسپیراسیون و انتوباسیون عمیق بیشتر درگیر می‌شود.' },
        left_lung: { title: 'ریه چپ (۲ لوب)', desc: 'دارای ناچ قلبی؛ در پنوموتوراکس سمت چپ کاهش صداهای تنفسی و هیپرزونانس در دق ایجاد می‌شود.' },
        edema: { title: 'محدوده تجمع مایع آلوئولی', desc: 'افزایش مایع بینابینی قاعده ریه باعث کراکل دوطرفه و افت نسبت PaO₂/FiO₂ می‌گردد.' },
        diaphragm: { title: 'عضله دیافراگم', desc: 'موتور اصلی دم؛ بالا نگه داشتن سر تخت ۳۰ تا ۴۵ درجه (باندل VAP) کار تنفس را تسهیل می‌کند.' }
      },
      readLiveSync: function () {
        const v = storeGetFor('icu', 'icu_vent_state', null);
        const sc = storeGetFor('icu', 'icu_scales_state', null);
        const rr = v && v.rr ? Number(v.rr) : 16;
        const peep = v && v.peep ? Number(v.peep) : 8;
        const fio2 = v && v.fio2 ? Number(v.fio2) : 40;
        const pao2 = v && v.pao2 ? Number(v.pao2) : 92;
        const pf = fio2 > 0 ? Math.round(pao2 / (fio2 / 100)) : 230;
        const rass = sc && sc.rass != null ? sc.rass : -1;
        const suggestedPathology = pf < 200 ? 'ards' : (peep >= 12 ? 'edema' : 'normal');
        return {
          param1: Math.min(36, Math.max(8, rr)),
          param2: Math.min(20, Math.max(4, peep)),
          suggestedPathology,
          metrics: [
            { label: 'RR', value: rr + '/min' },
            { label: 'PEEP', value: peep + ' cmH₂O' },
            { label: 'P/F', value: String(pf) },
            { label: 'RASS', value: (rass > 0 ? '+' : '') + rass }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی مکانیک تنفسی بخش ICU، وضعیت ریوی بیمار با الگوی «' + pathObj.label
          + '» تحت پایش قرار گرفت (تعداد تنفس ' + st.param1 + ' در دقیقه و PEEP معادل ' + st.param2
          + ' سانتی‌متر آب). ' + pathObj.note + ' فشار کاف لوله تراشه، تقارن حرکت قفسه سینه و باندل پیشگیری از VAP کنترل و ثبت گردید.';
      }
    },

    er: {
      id: 'er',
      titleFa: 'استودیوی سه‌بعدی تروما و راه هوایی اورژانس',
      subtitleFa: 'قفسه سینه ترومایی، کولار گردنی، دکمپرشن سوزنی و احیای ABCDE',
      kickerFa: 'استودیوی ۳D اورژانس و تریاژ',
      accentHex: 0xea580c,
      primaryTabId: 'er-trauma',
      primaryTabLabel: 'تروما ABCDE و سوختگی',
      param1: { label: 'شدت تاکی‌پنه / دیسترس', unit: '/min', min: 12, max: 40, step: 1, def: 20 },
      param2: { label: 'فشار داخل قفسه سینه', unit: 'mmHg', min: 0, max: 40, step: 2, def: 6 },
      pathologies: [
        { id: 'normal', label: 'تروما پایدار (ABCDE)', badge: 'پایش اولیه', note: 'راه هوایی باز با تثبیت مهره‌های گردنی، اتساع متقارن قفسه سینه و همودینامیک پایدار.' },
        { id: 'tension_pneumo', label: 'پنوموتوراکس فشاری', badge: 'دکمپرشن فوری', note: 'انحراف مدیاستین و تراشه به سمت مقابل همراه با کلاپس ریه چپ؛ دکمپرشن سوزنی در فضای بین‌دنده‌ای ۲ خط میدکلاویکولار یا ۵ خط میدآگزیلاری اندیکاسیون فوری دارد.' },
        { id: 'hemorrhage', label: 'هموتوراکس / شوک خونریزی', badge: 'احیای حجمی', note: 'خونریزی فعال در فضای جنب؛ برقراری ۲ رگ محیطی قطور (۱۴–۱۶G)، ترانسفیوژن و فعال‌سازی پروتکل ترانسفیوژن حجیم ضروری است.' },
        { id: 'airway_obs', label: 'انسداد راه هوایی', badge: 'مانور A', note: 'انسداد بحرانی راه هوایی؛ مانور Jaw-Thrust بدون حرکت گردن، ساکشن فوری و آماده‌باش برای انتوباسیون RSI.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای قدامی قفسه سینه', pos: [0, 0.3, 5.1], target: [0, 0.15, 0] },
        { id: 'needle', label: 'محل دکمپرشن سوزنی', pos: [-2.8, 0.9, 3.2], target: [-0.8, 0.4, 0.2] },
        { id: 'collar', label: 'کولار و راه هوایی', pos: [0.3, 1.9, 3.0], target: [0, 1.35, 0] },
        { id: 'side', label: 'نمای جانبی', pos: [4.2, 0.4, 2.2], target: [0, 0.1, 0] }
      ],
      anatomy: {
        ribcage: { title: 'قفسه سینه و استرنوم', desc: 'بررسی شکستگی‌های متعدد دنده (Flail Chest)، کریپتاسیون زیرجلدی و تقارن تنفس در گام B تریاژ.' },
        collar: { title: 'کولار تثبیت مهره‌های گردنی', desc: 'حفظ هم‌راستایی ستون فقرات گردنی (C-Spine) تا رد آسیب نخاعی در تمام بیماران مولتی‌تروما.' },
        airway: { title: 'تراشه و راه هوایی مرکزی', desc: 'انحراف تراشه و برجستگی وریدهای ژوگولار نشانه دیررس و بحرانی پنوموتوراکس فشاری است.' },
        lungs: { title: 'ریه راست (سمت سالم)', desc: 'مقایسه سمع صداهای تنفسی دوطرفه برای تشخیص سریع کاهش صدا یا غیبت تنفس.' },
        pneumo_zone: { title: 'ناحیه پنوموتوراکس / هموتوراکس چپ', desc: 'تجمع هوا یا خون تحت فشار باعث کلاپس ریه و کاهش برگشت وریدی به قلب می‌شود.' },
        decompression: { title: 'کاتتر دکمپرشن سوزنی', desc: 'تخلیه فوری فشار مثبت قفسه سینه و تبدیل پنوموتوراکس فشاری به ساده تا تعبیه چست‌تیوب.' }
      },
      readLiveSync: function () {
        const q = storeGetFor('er', 'er_triage_queue', []);
        const logs = storeGetFor('er', 'er_code_current_logs', []);
        const esi1 = Array.isArray(q) ? q.filter((x) => Number(x.esi) === 1).length : 0;
        return {
          param1: esi1 > 0 ? 30 : 20,
          param2: esi1 > 0 ? 28 : 6,
          suggestedPathology: esi1 > 0 ? 'tension_pneumo' : 'normal',
          metrics: [
            { label: 'صف تریاژ', value: (Array.isArray(q) ? q.length : 0) + ' بیمار' },
            { label: 'سطح ۱ ESI', value: String(esi1) },
            { label: 'ثبت کد احیا', value: (Array.isArray(logs) ? logs.length : 0) + ' رویداد' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی اولیه ABCDE و بازسازی سه‌بعدی تروما در بخش اورژانس، یافته غالب «' + pathObj.label
          + '» با تعداد تنفس ' + st.param1 + ' در دقیقه ثبت شد. ' + pathObj.note
          + ' تثبیت گردنی، پایش مداوم پالس‌اکسیمتر و آمادگی برای مداخله اورژانسی رعایت گردید.';
      }
    },

    medsurg: {
      id: 'medsurg',
      titleFa: 'استودیوی سه‌بعدی تعادل مایعات، زخم و درن',
      subtitleFa: 'پایش کلیوی I&O، لایه‌های بافتی زخم فشاری برادن و درن هموواک/JP',
      kickerFa: 'استودیوی ۳D داخلی و جراحی',
      accentHex: 0x059669,
      primaryTabId: 'ms-io',
      primaryTabLabel: 'بالانس مایعات I&O',
      param1: { label: 'بالانس خالص مایعات (I&O)', unit: 'mL', min: -1500, max: 2000, step: 100, def: 100 },
      param2: { label: 'خروجی درن جراحی', unit: 'mL/h', min: 0, max: 150, step: 5, def: 20 },
      pathologies: [
        { id: 'normal', label: 'بالانس پایدار و زخم تمیز', badge: 'روند مطلوب', note: 'پرفیوژن کلیوی و بالانس مایعات در محدوده متعادل، پانسمان خشک و خروجی درن سروسانگوئینوس اندک.' },
        { id: 'overload', label: 'اضافه‌بار مایعات (Overload)', badge: 'بالانس مثبت', note: 'بالانس مثبت قابل توجه و خطر ادم؛ محدودیت مایعات، پایش وزن روزانه، دیورز و سمع قاعده ریه ضروری است.' },
        { id: 'dehydration', label: 'کم‌آبی / هیپوولمی', badge: 'بالانس منفی', note: 'کاهش حجم داخل عروقی و افت برون‌ده ادراری؛ جایگزینی مایعات ایزوتونیک و پایش الکترولیت‌ها انجام شود.' },
        { id: 'ulcer_stage2', label: 'زخم فشاری درجه ۲', badge: 'پایش برادن', note: 'آسیب اپیدرم و درم سطحی؛ تغییر پوزیشن هر ۲ ساعت، پانسمان هیدروکلوئید/فوم و حمایت تغذیه‌ای.' },
        { id: 'ulcer_stage4', label: 'زخم فشاری درجه ۴ (عمیق)', badge: 'ریسک عفونت', note: 'درگیری تمام ضخامت بافت تا عضله و استخوان؛ مشاوره تیم زخم، دبریدمان تخصصی و کنترل عفونت موضعی.' },
        { id: 'drain_high', label: 'خروجی بالای درن جراحی', badge: 'پایش خونریزی', note: 'افزایش ناگهانی ترشحات خون‌آلود از درن JP؛ حفظ خلاء منفی، ثبت حجم ساعتی و اطلاع به جراح.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کامل کلیه و بافت', pos: [0, 0.35, 5.2], target: [0, 0, 0] },
        { id: 'wound', label: 'بستر زخم و لایه‌ها', pos: [0.2, -0.2, 3.3], target: [0, -0.75, 0.2] },
        { id: 'drain', label: 'درن JP و تخلیه', pos: [2.8, -0.1, 3.2], target: [1.15, -0.5, 0.3] },
        { id: 'kidneys', label: 'سیستم کلیوی', pos: [-1.4, 1.3, 3.6], target: [0, 0.7, -0.1] }
      ],
      anatomy: {
        kidneys: { title: 'کلیه‌ها و حالب‌ها (برون‌ده ادراری)', desc: 'حداقل برون‌ده ادراری ایمن بزرگسالان ۰.۵ mL/kg/hr است؛ کاهش آن نخستین علامت هیپوولمی است.' },
        tissue_layers: { title: 'لایه‌های پوست، چربی و عضله', desc: 'ارزیابی مداوم نقاط تحت فشار بر اساس مقیاس Braden از پیشرفت آسیب بافتی پیشگیری می‌کند.' },
        wound_bed: { title: 'بستر زخم فشاری / جراحی', desc: 'بررسی رنگ بافت (گرانولاسیون، اسلاف، نکروز)، اگزودا و لبه‌های زخم در هر تعویض پانسمان.' },
        jp_drain: { title: 'درن جکسون-پرات (JP) و مخزن خلاء', desc: 'خالی کردن مخزن پیش از پر شدن نصف ظرفیت و فشرده‌سازی مجدد برای حفظ مکش یکنواخت.' }
      },
      readLiveSync: function () {
        const io = storeGetFor('medsurg', 'medsurg_io_log', []);
        const br = storeGetFor('medsurg', 'medsurg_braden', { sens: 3, moist: 3, act: 3, mob: 3, nutr: 3, fric: 2 });
        const drains = storeGetFor('medsurg', 'medsurg_drains', []);
        let intake = 0, output = 0;
        if (Array.isArray(io)) {
          io.forEach((e) => {
            if (e.dir === 'in') intake += Number(e.ml) || 0;
            else output += Number(e.ml) || 0;
          });
        }
        const net = intake - output;
        const brScore = (br.sens || 3) + (br.moist || 3) + (br.act || 3) + (br.mob || 3) + (br.nutr || 3) + (br.fric || 2);
        const drainVol = Array.isArray(drains) ? drains.reduce((s, d) => s + (Number(d.vol) || 0), 0) : 0;
        let suggested = 'normal';
        if (net > 800) suggested = 'overload';
        else if (net < -500) suggested = 'dehydration';
        else if (brScore <= 12) suggested = 'ulcer_stage2';
        return {
          param1: Math.min(2000, Math.max(-1500, net)),
          param2: Math.min(150, Math.max(0, drainVol || 20)),
          suggestedPathology: suggested,
          metrics: [
            { label: 'بالانس I&O', value: (net > 0 ? '+' : '') + net + ' mL' },
            { label: 'امتیاز برادن', value: brScore + '/23' },
            { label: 'مجموع درن', value: drainVol + ' mL' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در بررسی سه‌بعدی تعادل مایعات و تمامیت پوستی بخش داخلی-جراحی، وضعیت «' + pathObj.label
          + '» با بالانس خالص ' + (st.param1 > 0 ? '+' : '') + st.param1 + ' میلی‌لیتر و خروجی درن '
          + st.param2 + ' میلی‌لیتر ارزیابی گردید. ' + pathObj.note;
      }
    },

    peds: {
      id: 'peds',
      titleFa: 'استودیوی سه‌بعدی انکوباتور NICU و فتوتراپی',
      subtitleFa: 'انکوباتور نوزاد، لامپ آبی ۴۶۰ نانومتر، پایش بیلی‌روبین و دیسترس تنفسی',
      kickerFa: 'استودیوی ۳D اطفال و نوزادان',
      accentHex: 0x7c3aed,
      primaryTabId: 'peds-nicu',
      primaryTabLabel: 'فتوتراپی و FLACC',
      param1: { label: 'بیلی‌روبین توتال سرم (TSB)', unit: 'mg/dL', min: 2, max: 24, step: 1, def: 15 },
      param2: { label: 'دمای انکوباتور (Servo)', unit: '°C', min: 32, max: 38, step: 0.5, def: 36.5 },
      pathologies: [
        { id: 'normal', label: 'نوزاد پایدار (نرموترم)', badge: 'پایش NICU', note: 'دمای پوستی پایدار در محیط خنثی حرارتی، تنفس منظم و رنگ پوست صورتی.' },
        { id: 'jaundice_photo', label: 'ایکتر نوزادی + فتوتراپی ۴۶۰nm', badge: 'نورآبی فعال', note: 'پرتو آبی ۴۶۰ نانومتر برای ایزومریزاسیون بیلی‌روبین فعال است؛ محافظ چشم، پوشش گنادها و هیدراتاسیون منظم کنترل شود.' },
        { id: 'rds', label: 'دیسترس تنفسی نوزاد (RDS)', badge: 'تاکی‌پنه و رترکشن', note: 'تاکی‌پنه شدید، ناله بازدمی و رترکشن بین‌دنده‌ای؛ پایش CPAP، اکسیژن‌رسانی هدفمند (SpO₂ ۹۰–۹۵٪) و بررسی سورفکتانت.' },
        { id: 'hypothermia', label: 'هیپوترمی نوزاد', badge: 'استرس سرمایی', note: 'افت دمای مرکزی و افزایش مصرف اکسیژن و گلوکز؛ گرم‌کردن تدریجی با پروب پوستی و کنترل قند خون فوری.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل انکوباتور', pos: [0, 0.7, 5.2], target: [0, 0, 0] },
        { id: 'baby', label: 'نمای نزدیک نوزاد', pos: [1.2, 1.35, 2.7], target: [0, -0.3, 0] },
        { id: 'lamp', label: 'لامپ فتوتراپی ۴۶۰nm', pos: [-2.4, 1.8, 3.6], target: [0, 0.7, 0] },
        { id: 'side', label: 'نمای جانبی', pos: [4.2, 0.8, 1.8], target: [0, -0.1, 0] }
      ],
      anatomy: {
        incubator: { title: 'تخت و سیستم حرارتی انکوباتور', desc: 'تنظیم دمای محیطی خنثی (Neutral Thermal Environment) جهت پیشگیری از استرس سرمایی و هیپوگلیسمی.' },
        newborn: { title: 'نوزاد و محافظ چشمی فتوتراپی', desc: 'در حین فتوتراپی بررسی مداوم قرارگیری صحیح چشم‌بند جهت پیشگیری از آسیب شبکیه و انسداد بینی ضروری است.' },
        hood: { title: 'هود اکریلیک ایزوله و دریچه‌های دست', desc: 'حفظ رطوبت نسبی و کاهش نوسان دما و خطر عفونت بیمارستانی هنگام مراقبت‌های پرستاری.' },
        phototherapy: { title: 'چراغ LED فتوتراپی ۴۶۰ نانومتر', desc: 'حفظ فاصله استاندارد چراغ تا پوست نوزاد و ثبت ساعات تجمعی نوردرمانی در هر شیفت.' }
      },
      readLiveSync: function () {
        const logs = storeGetFor('peds', 'peds_photo_log', []);
        const fl = storeGetFor('peds', 'peds_flacc', { f: 0, l: 0, a: 0, c: 0, co: 0 });
        const latestBili = Array.isArray(logs) && logs.length ? Number(logs[0].bili || 15) : 15;
        const flScore = (fl.f || 0) + (fl.l || 0) + (fl.a || 0) + (fl.c || 0) + (fl.co || 0);
        return {
          param1: Math.min(24, Math.max(2, latestBili)),
          param2: 36.5,
          suggestedPathology: latestBili >= 14 ? 'jaundice_photo' : 'normal',
          metrics: [
            { label: 'آخرین بیلی‌روبین', value: latestBili + ' mg/dL' },
            { label: 'درد FLACC', value: flScore + '/10' },
            { label: 'ثبت فتوتراپی', value: (Array.isArray(logs) ? logs.length : 0) + ' نوبت' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی نوزاد در انکوباتور NICU با الگوی «' + pathObj.label
          + '»، میزان بیلی‌روبین ' + st.param1 + ' میلی‌گرم بر دسی‌لیتر و دمای انکوباتور ' + st.param2
          + ' درجه سانتی‌گراد پایش گردید. ' + pathObj.note;
      }
    },

    or: {
      id: 'or',
      titleFa: 'استودیوی سه‌بعدی اتاق عمل، تورنیکه و فیلد استریل',
      subtitleFa: 'چراغ سیالیتیک، فیلد استریل، کاف تورنیکه پنوماتیک و پرفیوژن دیستال',
      kickerFa: 'استودیوی ۳D اتاق عمل و ریکاوری',
      accentHex: 0x0284c7,
      primaryTabId: 'or-who',
      primaryTabLabel: 'چک‌لیست WHO و شمارش',
      param1: { label: 'زمان بادبودن تورنیکه', unit: 'دقیقه', min: 0, max: 150, step: 5, def: 45 },
      param2: { label: 'نمره آلدرِت ریکاوری', unit: '/10', min: 0, max: 10, step: 1, def: 9 },
      pathologies: [
        { id: 'normal', label: 'آماده‌سازی فیلد استریل', badge: 'پیش از برش', note: 'شان‌گذاری استریل کامل، نور متمرکز سیالیتیک و پرفیوژن شریانی نرمال پیش از بادکردن تورنیکه.' },
        { id: 'tourniquet_safe', label: 'تورنیکه فعال (محدوده ایمن)', badge: 'کمتر از ۹۰ دقیقه', note: 'ایجاد میدان بی‌خون جراحی تحت فشار کنترل‌شده؛ پایش دقیق زمان تورنیکه و یادآوری در دقیقه ۶۰ و ۹۰ الزامی است.' },
        { id: 'ischemia', label: 'هشدار ایسکمی تورنیکه (>۹۰ دقیقه)', badge: 'اقدام فوری', note: 'گذشت بیش از ۹۰–۱۲۰ دقیقه و کاهش شدید خون‌رسانی دیستال؛ اطلاع فوری به جراح برای تخلیه کاف و پیشگیری از آسیب عصبی-عضلانی.' },
        { id: 'pacu_recovery', label: 'ریکاوری PACU و پرفیوژن مجدد', badge: 'پایش پس از عمل', note: 'تخلیه تورنیکه و بازگشت جریان خون دیستال؛ کنترل پانسمان، نمره Aldrete، درد و تهوع پس از بیهوشی.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل اتاق عمل', pos: [0, 1.0, 5.2], target: [0, 0.1, 0] },
        { id: 'cuff', label: 'کاف تورنیکه و موضع عمل', pos: [1.8, 0.9, 3.0], target: [0.1, -0.35, 0] },
        { id: 'lamp', label: 'چراغ سیالیتیک جراحی', pos: [-2.4, 2.0, 3.5], target: [0, 0.85, 0] }
      ],
      anatomy: {
        sterile_field: { title: 'تخت جراحی و فیلد استریل', desc: 'رعایت حریم استریل، پد ایمنی کوتر و شمارش کامل گاز، سوزن و ابزار پیش از بستن حفره.' },
        surgical_site: { title: 'موضع برش جراحی و پرفیوژن اندام', desc: 'انجام Time-Out پیش از برش، تأیید سمت عمل و پایش خونریزی موضع.' },
        tourniquet: { title: 'کاف تورنیکه پنوماتیک', desc: 'حفاظت پوست زیر کاف از نشت محلول پرپ (خطر سوختگی شیمیایی) و ثبت دقیق ساعت بادکردن و تخلیه.' },
        scialytic_lamp: { title: 'چراغ ۶-پاد سیالیتیک بدون سایه', desc: 'تأمین روشنایی متمرکز بدون حرارت اضافه بر بافت باز جراحی.' }
      },
      readLiveSync: function () {
        const ald = storeGetFor('or', 'or_aldrete', { act: 2, resp: 2, circ: 2, cons: 2, spo2: 2 });
        const score = (ald.act || 0) + (ald.resp || 0) + (ald.circ || 0) + (ald.cons || 0) + (ald.spo2 || 0);
        const who = storeGetFor('or', 'or_who_check', {});
        const done = Object.values(who || {}).filter(Boolean).length;
        return {
          param1: 45,
          param2: Math.min(10, Math.max(0, score)),
          suggestedPathology: score < 8 ? 'pacu_recovery' : 'tourniquet_safe',
          metrics: [
            { label: 'چک‌لیست WHO', value: done + ' مورد' },
            { label: 'نمره Aldrete', value: score + '/10' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در پایش سه‌بعدی فیلد جراحی و ایمنی اتاق عمل با وضعیت «' + pathObj.label
          + '»، زمان تورنیکه ' + st.param1 + ' دقیقه و نمره ریکاوری Aldrete معادل ' + st.param2
          + ' از ۱۰ ثبت گردید. ' + pathObj.note;
      }
    },

    obgyn: {
      id: 'obgyn',
      titleFa: 'استودیوی سه‌بعدی رحم، جنین، جفت و پایش زایمان',
      subtitleFa: 'نمایش سه‌بعدی دیلاتاسیون سرویکس، ضربان قلب جنین (FHR) و کنترل PPH',
      kickerFa: 'استودیوی ۳D زنان، زایمان و مامایی',
      accentHex: 0xdb2777,
      primaryTabId: 'ob-ctg',
      primaryTabLabel: 'پارتوگراف و CTG',
      param1: { label: 'ضربان قلب جنین (FHR)', unit: 'bpm', min: 80, max: 190, step: 5, def: 140 },
      param2: { label: 'دیلاتاسیون سرویکس', unit: 'cm', min: 1, max: 10, step: 1, def: 5 },
      pathologies: [
        { id: 'normal', label: 'بارداری ترم و FHR اطمینان‌بخش', badge: 'الگوی Cat I', note: 'ضربان پایه جنین بین ۱۱۰ تا ۱۶۰ با تغییرات نرمال و پرفیوژن مطلوب جفت و بندناف.' },
        { id: 'active_labor', label: 'فاز فعال زایمان (انقباض منظم)', badge: 'پارتوگراف فعال', note: 'انقباضات منظم رحمی و پیشرفت دیلاتاسیون سرویکس؛ ثبت دقیق پارتوگراف، حمایت تنفسی و پایش نزول سر جنین.' },
        { id: 'pph_atony', label: 'آتونی رحم و خونریزی پس از زایمان (PPH)', badge: 'اورژانس مامایی', note: 'رحم شل و خونریزی فعال بالای ۵۰۰–۱۰۰۰ mL؛ ماساژ فوندوس رحم، اکسی‌توسین/میزوپروستول، محاسبه QBL و احیای مایعات فوری.' },
        { id: 'ctg_distress', label: 'دیسترس جنینی (افت متغیر/دیررس)', badge: 'احیای داخل‌رحمی', note: 'اختلال اکسیژن‌رسانی جفتی؛ پوزیشن لترال چپ، اکسیژن مادری، قطع اکسی‌توسین، بولوس سرم و اطلاع فوری به متخصص.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای برش‌خورده رحم', pos: [0, 0.2, 5.2], target: [0, -0.05, 0] },
        { id: 'fetus', label: 'جنین و بندناف', pos: [1.6, 0.5, 3.1], target: [0, 0.05, 0] },
        { id: 'cervix', label: 'سرویکس و دیلاتاسیون', pos: [0, -1.1, 3.3], target: [0, -1.35, 0] },
        { id: 'placenta', label: 'جفت و خون‌رسانی', pos: [2.4, 1.2, 3.0], target: [0.65, 0.65, -0.1] }
      ],
      anatomy: {
        uterus: { title: 'میومتر و فوندوس رحم', desc: 'پس از زایمان باید سفت و منقبض در سطح ناف لمس شود؛ شلی فوندوس شایع‌ترین علت PPH است.' },
        cervix: { title: 'دهانه رحم (سرویکس)', desc: 'پیشرفت دیلاتاسیون از ۴ تا ۱۰ سانتی‌متر و افاسمان در پارتوگراف معیار پیشرفت طبیعی لیبر است.' },
        placenta: { title: 'جفت (بستر تبادل مادری-جنینی)', desc: 'پس از خروج باید از نظر کامل‌بودن لوب‌ها و پرده‌ها برای پیشگیری از بقایای جفتی بررسی شود.' },
        fetus: { title: 'جنین در نمایش ورتکس', desc: 'پایش مستمر ضربان قلب جنین (FHR) و حرکات جنینی کلید پیشگیری از آسفیکسی است.' },
        cord: { title: 'بندناف (۲ شریان و ۱ ورید)', desc: 'بررسی خطر پرولاپس بندناف بلافاصله پس از پارگی کیسه آب (ROM).' }
      },
      readLiveSync: function () {
        const qbl = storeGetFor('obgyn', 'ob_qbl_log', []);
        const totalQbl = Array.isArray(qbl) ? qbl.reduce((s, e) => s + (Number(e.ml) || 0), 0) : 0;
        return {
          param1: 140,
          param2: 5,
          suggestedPathology: totalQbl >= 500 ? 'pph_atony' : 'active_labor',
          metrics: [
            { label: 'خونریزی QBL', value: totalQbl + ' mL' },
            { label: 'سطح خطر PPH', value: totalQbl >= 1000 ? 'بحرانی' : (totalQbl >= 500 ? 'هشدار' : 'نرمال') }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در پایش سه‌بعدی مامایی و وضعیت جنین-مادر با الگوی «' + pathObj.label
          + '»، ضربان قلب جنین ' + st.param1 + ' در دقیقه و دیلاتاسیون سرویکس ' + st.param2
          + ' سانتی‌متر ثبت شد. ' + pathObj.note;
      }
    },

    dialysis: {
      id: 'dialysis',
      titleFa: 'استودیوی سه‌بعدی مدار همودیالیز و فیستول AV',
      subtitleFa: 'فیلتر فیبر توخالی، پمپ خون پریستالتیک، جریان متقابل و تریل فیستول',
      kickerFa: 'استودیوی ۳D همودیالیز و نفرولوژی',
      accentHex: 0x0284c7,
      primaryTabId: 'dia-uf',
      primaryTabLabel: 'محاسبه‌گر UF و Kt/V',
      param1: { label: 'سرعت پمپ خون (Qb)', unit: 'mL/min', min: 150, max: 450, step: 25, def: 300 },
      param2: { label: 'نرخ اولترافیلتراسیون (UFR)', unit: 'mL/h', min: 0, max: 1400, step: 50, def: 650 },
      pathologies: [
        { id: 'normal', label: 'همودیالیز پایدار و فیستول باز', badge: 'تریل مثبت', note: 'جریان متقابل خون و محلول دیالیز بدون لخته، پمپ پریستالتیک منظم و لمس تریل قوی روی فیستول AV.' },
        { id: 'high_uf', label: 'اولترافیلتراسیون شدید (UFR بالا)', badge: 'ریسک IDH', note: 'نرخ بالای برداشت مایع (>10–13 mL/kg/hr) خطر افت فشار و کرامپ عضلانی را افزایش می‌دهد؛ بازبینی وزن خشک ضروری است.' },
        { id: 'idh', label: 'افت فشار حین دیالیز (IDH)', badge: 'پروتکل فوری', note: 'کاهش ناگهانی فشار خون؛ توقف موقت UF، پوزیشن ترندلنبرگ، بولوس نرمال سالین ۱۰۰–۲۵۰ mL و پایش هوشیاری.' },
        { id: 'clot', label: 'ترومبوز فیستول / لخته مدار', badge: 'عدم تریل', note: 'توقف ارتعاش (Thrill) فیستول و افزایش فشار وریدی؛ بررسی دوز هپارین، شست‌وشوی مدار و اطلاع فوری به نفرولوژیست.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل مدار دیالیز', pos: [0, 0.2, 5.2], target: [0, 0, 0] },
        { id: 'dialyzer', label: 'فیلتر فیبر توخالی', pos: [2.2, 0.4, 3.0], target: [0.35, 0.1, 0] },
        { id: 'pump', label: 'پمپ خون پریستالتیک', pos: [-2.6, 0.6, 3.1], target: [-1.15, 0.25, 0.2] },
        { id: 'fistula', label: 'ساعد و فیستول AV', pos: [-0.8, -1.2, 3.2], target: [-0.7, -1.5, 0.35] }
      ],
      anatomy: {
        dialyzer: { title: 'فیلتر دیالایزر (فیبرهای نیمه‌تراوا)', desc: 'جریان متقابل خون (قرمز) و مایع دیالیز (آبی) حداکثر کلیرانس اوره و تعادل الکترولیت را فراهم می‌کند.' },
        blood_pump: { title: 'پمپ خون پریستالتیک (Qb)', desc: 'کنترل نرخ جریان خون بین ۲۵۰ تا ۴۰۰ mL/min و پایش فشار شریانی/وریدی جهت پیشگیری از همولیز.' },
        av_fistula: { title: 'فیستول شریانی-وریدی (AVF)', desc: 'لمس تریل و سمع بروئی پیش از هر کانولاسیون الزامی است؛ گرفتن فشار خون و خونگیری از دست فیستول مطلقاً ممنوع است.' }
      },
      readLiveSync: function () {
        const av = storeGetFor('dialysis', 'dia_av_check', {});
        const comps = storeGetFor('dialysis', 'dia_comp_log', []);
        const done = Object.values(av || {}).filter(Boolean).length;
        return {
          param1: 300,
          param2: 650,
          suggestedPathology: Array.isArray(comps) && comps.length ? 'idh' : 'normal',
          metrics: [
            { label: 'چک‌لیست AVF', value: done + ' مورد' },
            { label: 'عوارض ثبت‌شده', value: (Array.isArray(comps) ? comps.length : 0) + ' مورد' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی مدار همودیالیز و دسترسی عروقی بیمار با وضعیت «' + pathObj.label
          + '»، سرعت پمپ خون ' + st.param1 + ' میلی‌لیتر بر دقیقه و نرخ اولترافیلتراسیون ' + st.param2
          + ' میلی‌لیتر بر ساعت تنظیم گردید. ' + pathObj.note;
      }
    },

    oncology: {
      id: 'oncology',
      titleFa: 'استودیوی سه‌بعدی پورت شیمی‌درمانی، سوزن هوبر و ایمنی ANC',
      subtitleFa: 'محفظه تیتانیومی پورت، کاتتر ورید اجوف فوقانی، نشت دارو و نوتروپنی',
      kickerFa: 'استودیوی ۳D آنکولوژی و شیمی‌درمانی',
      accentHex: 0x9333ea,
      primaryTabId: 'onc-calc',
      primaryTabLabel: 'محاسبه‌گر BSA و ANC',
      param1: { label: 'تعداد مطلق نوتروفیل (ANC)', unit: '/µL', min: 100, max: 4500, step: 100, def: 1800 },
      param2: { label: 'سرعت انفوزیون شیمی‌درمانی', unit: 'mL/h', min: 20, max: 250, step: 10, def: 100 },
      pathologies: [
        { id: 'normal', label: 'انفوزیون ایمن از پورت (بازگشت خون مثبت)', badge: 'مسیر مرکزی باز', note: 'قرارگیری دقیق سوزن هوبر غیربرنده در سپتوم، بازگشت خون تایید شده و جریان آرام دارو در SVC.' },
        { id: 'extravasation', label: 'اکستراوازاسیون (نشت داروی وزیکانت)', badge: 'توقف فوری!', note: 'نشت داروی شیمی‌درمانی به بافت زیرجلدی؛ توقف فوری انفوزیون بدون خارج‌کردن سوزن، آسپیراسیون باقیمانده دارو، آنتی‌دوت و کمپرس اختصاصی طبق پروتکل.' },
        { id: 'neutropenia', label: 'نوتروپنی شدید (ANC < 500)', badge: 'ایزوله محافظتی', note: 'افت شدید سلول‌های ایمنی نوتروفیل؛ رعایت کامل ایزوله معکوس، بررسی دمای بدن برای تب نوتروپنیک و آنتی‌بیوتیک وریدی ظرف ۶۰ دقیقه.' },
        { id: 'chemo_infusion', label: 'انفوزیون فعال سایتوتوکسیک', badge: 'حفاظت PPE', note: 'استفاده از دستکش دوبل شیمی‌درمانی، گان نفوذناپذیر، چک مضاعف دوز بر اساس BSA و پیشگیری از تهوع CINV.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل پورت و SVC', pos: [0, 0.25, 5.0], target: [0, 0.05, 0] },
        { id: 'port', label: 'محفظه پورت و سوزن هوبر', pos: [-2.2, 0.9, 2.7], target: [-1.05, 0.35, 0.25] },
        { id: 'svc', label: 'کاتتر در ورید اجوف فوقانی', pos: [2.2, 0.3, 3.0], target: [0.75, 0.0, -0.1] }
      ],
      anatomy: {
        port_chamber: { title: 'محفظه تیتانیومی پورت و سپتوم سیلیکونی', desc: 'دسترسی وریدی بلندمدت؛ تنها با سوزن غیربرنده Huber و پس از ضدعفونی کلرهگزیدین ۲٪ پونکسیون شود.' },
        huber_needle: { title: 'سوزن هوبر (Non-Coring)', desc: 'پیش از تزریق هر داروی وزیکانت، اطمینان از Blood Return مثبت و شست‌وشوی بدون مقاومت الزامی است.' },
        svc_catheter: { title: 'کاتتر مرکزی و ورید اجوف فوقانی (SVC)', desc: 'نوک کاتتر در محل اتصال کاوواتریال جهت رقیق‌سازی فوری داروهای تحریک‌کننده قرار می‌گیرد.' },
        extravasation: { title: 'محدوده بافتی اکستراوازاسیون', desc: 'تورم، سوزش، اریتم یا مقاومت در تزریق نشانه هشدار نشت بافتی است و نیازمند کیت اکستراوازاسیون است.' }
      },
      readLiveSync: function () {
        const fn = storeGetFor('oncology', 'onc_fn_bundle', {});
        const done = Object.values(fn || {}).filter(Boolean).length;
        return {
          param1: 1800,
          param2: 100,
          suggestedPathology: 'normal',
          metrics: [
            { label: 'باندل تب نوتروپنیک', value: done + ' مورد' },
            { label: 'پایش پورت', value: 'آماده کنترل' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی دسترسی عروقی پورت و وضعیت ایمنی بیمار آنکولوژی با الگوی «' + pathObj.label
          + '»، میزان ANC معادل ' + st.param1 + ' در میکرولیتر و سرعت انفوزیون ' + st.param2
          + ' میلی‌لیتر بر ساعت ثبت گردید. ' + pathObj.note;
      }
    },

    neuro: {
      id: 'neuro',
      titleFa: 'استودیوی سه‌بعدی مغز، حلقه ویلیس و سکته مغزی (Stroke)',
      subtitleFa: 'دو نیمکره مغزی، عروق شریانی MCA، لخته، پنومبرا و ترومبولیز tPA',
      kickerFa: 'استودیوی ۳D مغز و اعصاب و استروک',
      accentHex: 0xd97706,
      primaryTabId: 'neu-nihss',
      primaryTabLabel: 'ارزیابی NIHSS و GCS',
      param1: { label: 'امتیاز شدت سکته (NIHSS)', unit: '/42', min: 0, max: 42, step: 1, def: 10 },
      param2: { label: 'فشار داخل جمجمه (ICP)', unit: 'mmHg', min: 5, max: 35, step: 1, def: 12 },
      pathologies: [
        { id: 'normal', label: 'خون‌رسانی طبیعی مغز و حلقه ویلیس', badge: 'پرفیوژن کامل', note: 'جریان متقارن شریان‌های مغزی میانی و قدامی (MCA/ACA)، هوشیاری کامل و ICP در محدوده طبیعی ۵–۱۵ mmHg.' },
        { id: 'stroke_mca', label: 'سکته ایسکمیک حاد MCA', badge: 'کد استروک', note: 'انسداد شریان MCA چپ با ناحیه پنومبرای قابل نجات؛ ارزیابی سریع NIHSS، سی‌تی اسکن فوری و کنترل فشار خون زیر ۱۸۵/۱۱۰ پیش از tPA.' },
        { id: 'tpa_lysis', label: 'ترومبولیز فعال (انفوزیون r-tPA)', badge: 'پایش ۱۵ دقیقه‌ای', note: 'حل‌شدن تدریجی لخته و بازگشت جریان خون به پنومبرا؛ کنترل عصبی و فشار خون هر ۱۵ دقیقه و حفظ BP زیر ۱۸۰/۱۰۵ الزامی است.' },
        { id: 'hemorrhage', label: 'خونریزی داخل مغزی (ICH)', badge: 'ممنوعیت tPA', note: 'هماتوم پارانشیمی و اثر فشاری؛ منع مطلق ترومبولیز، کنترل دقیق فشار خون سیستولیک، بالا بردن سر تخت ۳۰ درجه و مشاوره جراحی اعصاب.' },
        { id: 'high_icp', label: 'افزایش فشار داخل جمجمه (High ICP)', badge: 'تریاد کوشینگ', note: 'تورم نیمکره‌ها و خطر فتق مغزی؛ حفظ هم‌راستایی گردن، سر تخت ۳۰ درجه، مانیتول/سالین هیپرتونیک و پایش مردمک‌ها.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای سه‌رخ مغز', pos: [2.8, 1.5, 5.4], target: [0, -0.15, 0] },
        { id: 'mca', label: 'حلقه ویلیس و لخته MCA', pos: [3.1, 0.35, 3.1], target: [0.55, 0.0, 0.15] },
        { id: 'top', label: 'نمای فوقانی (آگزیال)', pos: [0, 5.4, 1.5], target: [0, 0.0, 0] },
        { id: 'stem', label: 'مخچه و ساقه مغز', pos: [0, -0.8, -4.8], target: [0, -0.5, -0.4] }
      ],
      anatomy: {
        left_cortex: { title: 'نیمکره چپ مغز (کورتکس)', desc: 'در اغلب افراد غالب برای تکلم (بروکا و ورنیکه) و کنترل حرکتی سمت راست بدن است.' },
        right_cortex: { title: 'نیمکره راست مغز', desc: 'آسیب آن منجر به ضعف نیمه چپ بدن (همی‌پارزی چپ) و غفلت فضایی (Neglect) می‌گردد.' },
        cerebellum: { title: 'مخچه (تعادل و هماهنگی)', desc: 'درگیری آن باعث آتاکسی، سرگیجه شدید و نیستاگموس می‌شود.' },
        brainstem: { title: 'ساقه مغز (مرکز تنفس و هوشیاری)', desc: 'آسیب یا فشار روی ساقه مغز با تغییرات مردمک، اختلال تنفس و افت سریع GCS همراه است.' },
        circle_willis: { title: 'حلقه شریانی ویلیس و MCA', desc: 'شبکه آناستوموز شریانی پایه مغز که جریان کلترال را برای نجات بافت پنومبرا تامین می‌کند.' },
        mca_clot: { title: 'لخته انسدادی شریان MCA', desc: 'هدف اصلی درمان ترومبولیز وریدی (تا ۴.۵ ساعت) یا ترومبکتومی مکانیکی در کد استروک.' },
        penumbra: { title: 'ناحیه پنومبرا / هماتوم مغزی', desc: 'بافت در معرض ایسکمی که با بازگشایی سریع عروق و حفظ پرفیوژن مغزی قابل نجات است (Time is Brain).' }
      },
      readLiveSync: function () {
        const nih = storeGetFor('neuro', 'neu_nihss_vals', {});
        const sz = storeGetFor('neuro', 'neu_seizure_log', []);
        const score = Object.values(nih || {}).reduce((s, v) => s + (Number(v) || 0), 0);
        return {
          param1: Math.min(42, Math.max(0, score || 10)),
          param2: score >= 15 ? 22 : 12,
          suggestedPathology: score >= 8 ? 'stroke_mca' : 'normal',
          metrics: [
            { label: 'امتیاز NIHSS', value: score + '/42' },
            { label: 'ثبت تشنج', value: (Array.isArray(sz) ? sz.length : 0) + ' نوبت' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در بررسی سه‌بعدی نورولوژی و خون‌رسانی حلقه ویلیس با الگوی «' + pathObj.label
          + '»، شدت سکته بر اساس NIHSS معادل ' + st.param1 + ' و فشار داخل جمجمه ' + st.param2
          + ' میلی‌متر جیوه پایش شد. ' + pathObj.note;
      }
    },

    ortho: {
      id: 'ortho',
      titleFa: 'استودیوی سه‌بعدی شکستگی، سندرم کمپارتمان و سوختگی',
      subtitleFa: 'استخوان تیبیا با میل داخل‌مغزی، کمپارتمان فاشیال، شریان و پایش ۶P',
      kickerFa: 'استودیوی ۳D ارتوپدی و سوختگی',
      accentHex: 0xea580c,
      primaryTabId: 'ort-6p',
      primaryTabLabel: 'پایش نوروواسکولار ۶P',
      param1: { label: 'فشار داخل کمپارتمان', unit: 'mmHg', min: 8, max: 60, step: 2, def: 14 },
      param2: { label: 'وسعت سوختگی (TBSA)', unit: '%', min: 0, max: 60, step: 5, def: 15 },
      pathologies: [
        { id: 'normal', label: 'تثبیت پایدار و پرفیوژن ۶P نرمال', badge: 'نبض دیستال قوی', note: 'هم‌راستایی مناسب قطعات شکستگی با میل داخل‌مغزی، کمپارتمان نرم و هر ۶ شاخص نوروواسکولار نرمال.' },
        { id: 'fracture', label: 'شکستگی جابه‌جاشده تیبیا', badge: 'بی‌حرکت‌سازی', note: 'جابه‌جایی قطعات استخوانی و خطر آسیب عروقی-عصبی؛ آتل‌گذاری، کنترل خونریزی و پایش ساعتی نبض دورسالیس پدیس.' },
        { id: 'compartment', label: 'سندرم کمپارتمان حاد (>۳۰ mmHg)', badge: 'اورژانس فاشیوتومی', note: 'تورم شدید و درد غیرمتناسب با کشش پاسیو همراه با تضعیف نبض؛ بازکردن فوری گچ/بانداژ، قرارگیری اندام هم‌سطح قلب و آماده فاشیوتومی.' },
        { id: 'burn_2', label: 'سوختگی درجه ۲ (درم سطحی/عمقی)', badge: 'پانسمان و درد', note: 'تاول و درد شدید پوستی؛ احیای مایعات بر اساس فرمول پارکلند، کنترل درد و پیشگیری از عفونت زخم.' },
        { id: 'burn_3', label: 'سوختگی درجه ۳ (تمام ضخامت)', badge: 'خطر اسکار حلقوی', note: 'تخریب کامل لایه‌های پوستی و بی‌حسی موضعی؛ بررسی نیاز به اسکاروتومی جهت جلوگیری از اختلال گردش خون دیستال.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای قدامی ساق', pos: [0, 0.2, 5.0], target: [0, 0, 0] },
        { id: 'fracture', label: 'خط شکستگی و کمپارتمان', pos: [2.2, 0.1, 2.8], target: [0, 0.0, 0.1] },
        { id: 'artery', label: 'مسیر شریان تیبیال', pos: [-2.4, -0.2, 2.8], target: [-0.45, -0.1, 0.1] }
      ],
      anatomy: {
        tibia_fracture: { title: 'استخوان درشت‌نی (تیبیا) و خط شکستگی', desc: 'شایع‌ترین استخوان بلند درگیر در سندرم کمپارتمان و شکستگی‌های باز.' },
        fixation: { title: 'میل داخل‌مغزی (IM Nail)', desc: 'تثبیت داخلی محور استخوانی؛ مراقبت از محل زخم جراحی و پیشگیری از DVT پس از عمل.' },
        compartment: { title: 'کمپارتمان قدامی فاشیال ساق', desc: 'فشار بالای ۳۰ میلی‌متر جیوه یا اختلاف کمتر از ۳۰ با فشار دیاستولیک نشانه سندرم کمپارتمان است.' },
        tibial_artery: { title: 'شریان تیبیال قدامی و پرفیوژن ۶P', desc: 'پایش ۶P: درد شدید، رنگ‌پریدگی، پارستزی، فلج، فقدان نبض و سردی اندام.' },
        burn_layer: { title: 'پوسته و عمق سوختگی حرارتی', desc: 'تعیین عمق و وسعت سوختگی برای محاسبه دقیق مایع پارکلند و ارزیابی اسکار حلقوی.' }
      },
      readLiveSync: function () {
        const p6 = storeGetFor('ortho', 'ort_6p_state', {});
        const alerts = Object.values(p6 || {}).filter(Boolean).length;
        return {
          param1: alerts >= 2 ? 38 : 14,
          param2: 15,
          suggestedPathology: alerts >= 2 ? 'compartment' : 'normal',
          metrics: [
            { label: 'علائم هشدار ۶P', value: alerts + '/6' },
            { label: 'وضعیت نوروواسکولار', value: alerts >= 2 ? 'بحرانی' : 'پایدار' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی ارتوپدی و نوروواسکولار اندام تحتانی با الگوی «' + pathObj.label
          + '»، فشار تخمینی کمپارتمان ' + st.param1 + ' میلی‌متر جیوه و وسعت سوختگی ' + st.param2
          + ' درصد ارزیابی شد. ' + pathObj.note;
      }
    },

    psych: {
      id: 'psych',
      titleFa: 'استودیوی سه‌بعدی سیناپس عصبی و مدار لیمبیک روان‌پرستاری',
      subtitleFa: 'تعادل سروتونین و دوپامین، بلوک گیرنده‌های D2 و مکانیسم داروهای اعصاب',
      kickerFa: 'استودیوی ۳D روان‌پرستاری',
      accentHex: 0x6d28d9,
      primaryTabId: 'psy-risk',
      primaryTabLabel: 'ریسک ایمنی و SAD PERSONS',
      param1: { label: 'تراکم سروتونین سیناپسی', unit: '%', min: 15, max: 100, step: 5, def: 70 },
      param2: { label: 'اشغال گیرنده دوپامین D2', unit: '%', min: 20, max: 95, step: 5, def: 60 },
      pathologies: [
        { id: 'normal', label: 'تعادل نوروترنسمیترها و لیمبیک', badge: 'وضعیت پایدار', note: 'رهاسازی و بازجذب متعادل سروتونین و دوپامین در فضای سیناپسی همراه با ثبات خلقی و شناختی.' },
        { id: 'serotonin_low', label: 'کمبود سروتونین (افسردگی و خطر خودآسیبی)', badge: 'پایش ایمنی ۱:۱', note: 'کاهش شدید وزیکول‌های سروتونین در شکاف سیناپسی؛ ارزیابی SAD PERSONS، ایمن‌سازی محیط اتاق و مراقبت حمایتی ضروری است.' },
        { id: 'ssri_boost', label: 'پاسخ درمانی SSRI (افزایش سروتونین)', badge: 'پایش سندرم سروتونین', note: 'مهار بازجذب و افزایش دسترسی سروتونین در گیرنده‌های پس‌سیناپسی؛ پایش علائم سندرم سروتونین (تب، لرزش، کلونوس) و تداخلات دارویی.' },
        { id: 'd2_eps', label: 'بلوک شدید D2 و عوارض اکستراپیرامیدال (EPS)', badge: 'آکاتژیا / دیستونی', note: 'اشغال بیش از ۸۰٪ گیرنده‌های دوپامین D2 توسط آنتی‌سایکوتیک‌ها؛ پایش دیستونی حاد، پارکینسونیسم، آکاتژیا و علائم سندرم بدخیم نورولپتیک (NMS).' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل سیناپس و لیمبیک', pos: [0, 0.35, 5.2], target: [0, 0, 0] },
        { id: 'cleft', label: 'شکاف سیناپسی و وزیکول‌ها', pos: [0.3, 0.2, 3.0], target: [0, 0, 0] },
        { id: 'receptors', label: 'گیرنده‌های پس‌سیناپسی D2/5-HT', pos: [2.6, 0.7, 2.8], target: [1.15, 0, 0] }
      ],
      anatomy: {
        limbic: { title: 'مدار لیمبیک (تنظیم خلق و اضطراب)', desc: 'مرکز پردازش هیجانات، پاسخ به استرس و تنظیم خواب در اختلالات خلقی و اضطرابی.' },
        presynaptic: { title: 'پایانه پیش‌سیناپسی و وزیکول‌ها', desc: 'محل ذخیره و رهاسازی سروتونین، دوپامین و نوراپی‌نفرین به داخل شکاف سیناپسی.' },
        receptors: { title: 'گیرنده‌های پس‌سیناپسی (5-HT / D2)', desc: 'هدف داروهای SSRI و آنتی‌سایکوتیک؛ بلوک بیش از حد D2 موجب عوارض EPS و دیسکینزی می‌گردد.' }
      },
      readLiveSync: function () {
        const sad = storeGetFor('psych', 'psy_sad_state', {});
        const score = Object.values(sad || {}).filter(Boolean).length;
        const rest = storeGetFor('psych', 'psy_restraint_log', []);
        return {
          param1: score >= 5 ? 30 : 75,
          param2: Array.isArray(rest) && rest.length ? 85 : 60,
          suggestedPathology: score >= 5 ? 'serotonin_low' : 'normal',
          metrics: [
            { label: 'امتیاز SAD PERSONS', value: score + '/10' },
            { label: 'ثبت محدودیت فیزیکی', value: (Array.isArray(rest) ? rest.length : 0) + ' مورد' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در بررسی سه‌بعدی نوروبیولوژی و پایش دارویی بخش روان‌پرستاری با الگوی «' + pathObj.label
          + '»، وضعیت تعادل سروتونین (' + st.param1 + '٪) و اشغال گیرنده D2 (' + st.param2
          + '٪) مرور گردید. ' + pathObj.note;
      }
    },

    infectious: {
      id: 'infectious',
      titleFa: 'استودیوی سه‌بعدی پاتوژن، اتاق فشار منفی HEPA و سپسیس',
      subtitleFa: 'ویروس پوشش‌دار و اسپایک، فیلتراسیون فشار منفی، ذرات تنفسی و طوفان سایتوکاینی',
      kickerFa: 'استودیوی ۳D عفونی و ایزولاسیون',
      accentHex: 0x65a30d,
      primaryTabId: 'inf-sepsis',
      primaryTabLabel: 'باندل ۱ ساعته سپسیس',
      param1: { label: 'تعداد تعویض هوای HEPA (ACH)', unit: '/hr', min: 4, max: 18, step: 1, def: 12 },
      param2: { label: 'لاکتات سرم (پایش سپسیس)', unit: 'mmol/L', min: 0.8, max: 8.0, step: 0.2, def: 1.6 },
      pathologies: [
        { id: 'standard', label: 'احتیاطات استاندارد (Standard)', badge: 'بهداشت دست', note: 'رعایت ۵ موقعیت بهداشت دست WHO، استفاده هدفمند از PPE و پایش مداوم علائم حیاتی.' },
        { id: 'airborne_hepa', label: 'ایزوله تنفسی فشار منفی (Airborne + HEPA)', badge: 'ماسک N95', note: 'مکش یک‌طرفه آئروسل‌ها به سمت فیلتر HEPA با حداقل ۱۲ تعویض هوا در ساعت؛ بسته نگه‌داشتن درب و استفاده از ماسک N95 فیت‌شده.' },
        { id: 'droplet', label: 'ایزوله قطره‌ای (Droplet < 1.5m)', badge: 'ماسک جراحی', note: 'رسوب ذرات درشت تنفسی در فاصله کمتر از ۱.۵ متر؛ ماسک جراحی، محافظ چشم و فاصله ایمن تخت‌ها.' },
        { id: 'sepsis', label: 'طوفان سایتوکاینی و سپسیس حاد', badge: 'باندل ۱ ساعته', note: 'پاسخ التهابی سیستمیک شدید و افت پرفیوژن؛ اجرای فوری باندل ۱ ساعته: لاکتات، کشت خون پیش از آنتی‌بیوتیک، آنتی‌بیوتیک وسیع‌الطیف و مایع‌درمانی 30 mL/kg.' }
      ],
      cameras: [
        { id: 'front', label: 'نمای کل اتاق ایزوله و پاتوژن', pos: [0, 0.35, 5.2], target: [0, 0, 0] },
        { id: 'pathogen', label: 'ساختار پاتوژن و اسپایک‌ها', pos: [1.8, 0.4, 2.7], target: [0, 0, 0] },
        { id: 'hepa', label: 'دریچه اگزاست فشار منفی HEPA', pos: [-2.2, 2.0, 3.3], target: [0, 1.3, 0] }
      ],
      anatomy: {
        pathogen: { title: 'پاتوژن پوشش‌دار و گلیکوپروتئین‌های سطحی', desc: 'بررسی راه انتقال (تماسی، قطره‌ای یا هوایی) تعیین‌کننده نوع ایزولاسیون و ضدعفونی‌کننده محیطی است.' },
        isolation_room: { title: 'محفظه اتاق ایزوله فشار منفی', desc: 'فشار منفی نسبت به راهرو از خروج ذرات عفونی سل، سرخک و آبله‌مرغان جلوگیری می‌کند.' },
        hepa_filter: { title: 'فیلتر هوای HEPA (راندمان ۹۹.۹۷٪)', desc: 'جذب آئروسل‌های زیر ۰.۳ میکرون و تأمین حداقل ۱۲ بار تعویض هوا در ساعت (ACH).' }
      },
      readLiveSync: function () {
        const sep = storeGetFor('infectious', 'inf_sepsis_bundle', {});
        const done = Object.values(sep || {}).filter(Boolean).length;
        return {
          param1: 12,
          param2: done > 0 ? 3.2 : 1.6,
          suggestedPathology: done > 0 ? 'sepsis' : 'airborne_hepa',
          metrics: [
            { label: 'باندل سپسیس', value: done + ' اقدام انجام‌شده' },
            { label: 'فیلتر HEPA', value: '۱۲ ACH' }
          ]
        };
      },
      buildReportProse: function (st, sync, pathObj) {
        return 'در ارزیابی سه‌بعدی کنترل عفونت و ایزولاسیون با الگوی «' + pathObj.label
          + '»، نرخ تهویه فشار منفی معادل ' + st.param1 + ' بار تعویض هوا در ساعت و سطح لاکتات '
          + st.param2 + ' میلی‌مول بر لیتر پایش گردید. ' + pathObj.note;
      }
    }
  };

  function getConfig(specId) {
    return SPEC_3D_CONFIG[specId] || null;
  }

  function loadPersistedState(specId) {
    const cfg = getConfig(specId);
    if (!cfg) return null;
    const sync = cfg.readLiveSync();
    const saved = storeGetFor(specId, 'spec3d_state', null);
    const validPath = (id) => cfg.pathologies.some((p) => p.id === id);
    return {
      pathology: (saved && validPath(saved.pathology)) ? saved.pathology : (sync.suggestedPathology || cfg.pathologies[0].id),
      visualMode: (saved && ['natural', 'xray', 'hologram'].includes(saved.visualMode)) ? saved.visualMode : 'natural',
      cutaway: (saved && typeof saved.cutaway === 'number') ? saved.cutaway : 0,
      param1: (saved && typeof saved.param1 === 'number') ? saved.param1 : sync.param1,
      param2: (saved && typeof saved.param2 === 'number') ? saved.param2 : sync.param2,
      autoRotate: (saved && typeof saved.autoRotate === 'boolean') ? saved.autoRotate : true,
      dockTab: 'pathology',
      sync
    };
  }

  function persistState(specId, st) {
    storeSetFor(specId, 'spec3d_state', {
      pathology: st.pathology,
      visualMode: st.visualMode,
      cutaway: st.cutaway,
      param1: st.param1,
      param2: st.param2,
      autoRotate: st.autoRotate
    });
  }

  // --------------------------------------------------------------------------
  // 3. Lightweight Home Live 3D Overview Card (Zero WebGL on Home!)
  // --------------------------------------------------------------------------
  function renderHomeWidgetHtml(specId) {
    const cfg = getConfig(specId);
    if (!cfg) return '';
    const st = loadPersistedState(specId);
    const activePath = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
    const svgHtml = HOME_SVGS[specId] || HOME_SVGS.icu;

    const metricsHtml = (st.sync.metrics || []).map((m) =>
      '<span class="v48-hw-sync-item"><span>' + esc(m.label) + ':</span><strong>' + esc(m.value) + '</strong></span>'
    ).join('');

    const presetsHtml = cfg.pathologies.slice(0, 4).map((p) =>
      '<button type="button" class="v48-hw-preset-btn' + (p.id === activePath.id ? ' is-active' : '') + '" data-v48-hw-path="' + esc(p.id) + '">'
      + esc(p.label) + '</button>'
    ).join('');

    return '<section class="v48-home-widget" id="v48Specialty3dWidget" data-spec="' + esc(specId) + '" aria-label="' + esc(cfg.titleFa) + '">'
      + '  <div class="v48-hw-grid">'
      + '    <div class="v48-hw-visual" id="v48HwOpenVisual" role="button" tabindex="0" title="ورود به استودیوی تعاملی ۳D">'
      + svgHtml
      + '      <div class="v48-hw-visual-tag" id="v48HwActiveBadge">' + esc(activePath.label) + ' · ' + esc(activePath.badge) + '</div>'
      + '    </div>'
      + '    <div class="v48-hw-content">'
      + '      <div class="v48-hw-meta">'
      + '        <span>' + esc(cfg.kickerFa) + '</span>'
      + '        <span class="v48-hw-meta-sep">•</span>'
      + '        <span>طبیعی / X-Ray / هولوگرام / برش آناتومیک</span>'
      + '      </div>'
      + '      <h3 class="v48-hw-title">' + esc(cfg.titleFa) + '</h3>'
      + '      <p class="v48-hw-desc" id="v48HwDesc">' + esc(activePath.note) + '</p>'
      + '      <div class="v48-hw-sync-strip">' + metricsHtml + '</div>'
      + '      <div class="v48-hw-presets">' + presetsHtml + '</div>'
      + '      <div class="v48-hw-actions">'
      + '        <button type="button" class="v48-hw-open-btn" id="v48HwOpenStudioBtn">ورود به استودیوی ۳D تمام‌صفحه</button>'
      + '        <button type="button" class="v48-hw-sec-btn" id="v48HwInsertReportBtn">درج خلاصه در گزارش پرستاری</button>'
      + '        <button type="button" class="v48-hw-sec-btn" data-v41-open-tab="' + esc(cfg.primaryTabId) + '">' + esc(cfg.primaryTabLabel) + '</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</section>';
  }

  function bindHomeWidget(container, specId) {
    const cfg = getConfig(specId);
    if (!cfg || !container) return;
    const widget = container.querySelector('#v48Specialty3dWidget');
    if (!widget) return;

    let selectedPath = loadPersistedState(specId).pathology;

    const openBtn = widget.querySelector('#v48HwOpenStudioBtn');
    const visualBox = widget.querySelector('#v48HwOpenVisual');
    const triggerOpen = () => openStudio(specId, { pathology: selectedPath });
    if (openBtn) openBtn.onclick = triggerOpen;
    if (visualBox) {
      visualBox.onclick = triggerOpen;
      visualBox.onkeydown = (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          triggerOpen();
        }
      };
    }

    widget.querySelectorAll('[data-v48-hw-path]').forEach((btn) => {
      btn.onclick = () => {
        selectedPath = btn.getAttribute('data-v48-hw-path');
        const st = loadPersistedState(specId);
        st.pathology = selectedPath;
        persistState(specId, st);
        const pObj = cfg.pathologies.find((p) => p.id === selectedPath) || cfg.pathologies[0];
        widget.querySelectorAll('[data-v48-hw-path]').forEach((b) => {
          b.classList.toggle('is-active', b.getAttribute('data-v48-hw-path') === selectedPath);
        });
        const badgeEl = widget.querySelector('#v48HwActiveBadge');
        const descEl = widget.querySelector('#v48HwDesc');
        if (badgeEl) badgeEl.textContent = pObj.label + ' · ' + pObj.badge;
        if (descEl) descEl.textContent = pObj.note;
        if (window.V48Specialty3DModels && window.V48Specialty3DModels.playSpecialtyCue) {
          window.V48Specialty3DModels.playSpecialtyCue(specId, selectedPath);
        }
      };
    });

    const repBtn = widget.querySelector('#v48HwInsertReportBtn');
    if (repBtn) {
      repBtn.onclick = () => {
        const st = loadPersistedState(specId);
        st.pathology = selectedPath;
        const pObj = cfg.pathologies.find((p) => p.id === selectedPath) || cfg.pathologies[0];
        const prose = cfg.buildReportProse(st, st.sync, pObj);
        insertProseToReport(prose);
      };
    }
  }

  function insertProseToReport(prose) {
    if (window.V46Workspaces && typeof window.V46Workspaces.insertIntoNursingReport === 'function') {
      window.V46Workspaces.insertIntoNursingReport(prose);
      return;
    }
    const ta = document.getElementById('rep_dur_notes') || document.getElementById('rep_adm_notes') || document.getElementById('nurseNotes') || document.getElementById('reportText') || document.querySelector('#tab-report textarea');
    if (ta) {
      ta.value = (ta.value ? ta.value.trim() + '\n' : '') + prose;
      ta.dispatchEvent(new Event('input', { bubbles: true }));
    }
    notify('خلاصه بالینی ۳D با موفقیت در گزارش پرستاری درج شد.');
  }

  // --------------------------------------------------------------------------
  // 4. Full-Screen Dedicated Interactive 3D Studio Modal (#v48Specialty3dModal)
  // --------------------------------------------------------------------------
  let modalEl = null;
  let activeSpecId = null;
  let studioState = null;
  let isModalOpen = false;
  let isDockCollapsed = false;

  // Live Three.js handles (Single WebGL context, cleanly disposed on close/switch)
  let glCtx = null;

  function ensureModalDom() {
    if (modalEl && document.body.contains(modalEl)) return modalEl;
    modalEl = document.createElement('div');
    modalEl.id = 'v48Specialty3dModal';
    modalEl.setAttribute('role', 'dialog');
    modalEl.setAttribute('aria-modal', 'true');
    modalEl.setAttribute('aria-label', 'استودیوی سه‌بعدی تخصصی');
    modalEl.innerHTML = ''
      + '<div class="v48-stage-root">'
      + '  <div class="v48-canvas-mount" id="v48CanvasMount"></div>'
      + '  <div class="v48-loading-veil" id="v48LoadingVeil">'
      + '    <div class="v48-loading-title" id="v48LoadingTitle">در حال آماده‌سازی استودیوی سه‌بعدی...</div>'
      + '    <div class="v48-loading-sub" id="v48LoadingSub">بارگذاری شیدرهای PBR، اشعه ایکس، هولوگرام و هندسه آناتومیک</div>'
      + '    <button type="button" class="v48-hud-btn" id="v48RetryBtn" style="display:none;">تلاش مجدد راه‌اندازی WebGL</button>'
      + '  </div>'
      + '  <div class="v48-top-hud">'
      + '    <div class="v48-top-brand">'
      + '      <div class="v48-top-title-wrap">'
      + '        <h2 class="v48-top-title" id="v48StudioTitle">استودیوی ۳D</h2>'
      + '        <div class="v48-top-sub" id="v48StudioSub">پایش زنده آناتومیک</div>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v48-top-actions">'
      + '      <button type="button" class="v48-hud-btn" id="v48SoundCueBtn" title="پخش صدای بالینی"><span>صدا</span></button>'
      + '      <button type="button" class="v48-hud-btn" id="v48QualityBtn" title="تغییر کیفیت رندر"><span id="v48QualityLbl">خودکار</span></button>'
      + '      <button type="button" class="v48-hud-btn" id="v48ResetCamBtn" title="بازنشانی دوربین"><span class="v48-hide-sm">بازنشانی</span><span aria-hidden="true">↺</span></button>'
      + '      <button type="button" class="v48-hud-btn is-close" id="v48CloseBtn" title="بستن استودیو (Esc)"><span>بستن</span></button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v48-anatomy-pop" id="v48AnatomyPop">'
      + '    <div class="v48-anatomy-head">'
      + '      <strong id="v48AnatTitle">جزئیات آناتومی</strong>'
      + '      <button type="button" class="v48-anatomy-close" id="v48AnatClose" aria-label="بستن">×</button>'
      + '    </div>'
      + '    <p id="v48AnatDesc">روی هر بخش از مدل سه‌بعدی کلیک یا لمس کنید تا راهنمای پرستاری آن نمایش داده شود.</p>'
      + '  </div>'
      + '  <div class="v48-dock-shell" id="v48DockShell">'
      + '    <button type="button" class="v48-zen-toggle" id="v48ZenToggleBtn" title="نمای سینمایی / پنهان کردن پنل (کلید H)">'
      + '      <span id="v48ZenLbl">نمای سینمایی (پنهان کردن کنترل‌ها)</span>'
      + '    </button>'
      + '    <div class="v48-dock-body">'
      + '      <div class="v48-dock-tabs" role="tablist">'
      + '        <button type="button" class="v48-dock-tab is-active" data-v48-tab="pathology">پاتولوژی و پارامترها</button>'
      + '        <button type="button" class="v48-dock-tab" data-v48-tab="visual">نمای بصری و برش ۳D</button>'
      + '        <button type="button" class="v48-dock-tab" data-v48-tab="camera">دوربین و آناتومی</button>'
      + '        <button type="button" class="v48-dock-tab" data-v48-tab="sync">همگام‌سازی و گزارش</button>'
      + '      </div>'
      + '      <div class="v48-dock-panel is-active" id="v48PanelPathology"></div>'
      + '      <div class="v48-dock-panel" id="v48PanelVisual"></div>'
      + '      <div class="v48-dock-panel" id="v48PanelCamera"></div>'
      + '      <div class="v48-dock-panel" id="v48PanelSync"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';
    document.body.appendChild(modalEl);

    // Static modal bindings
    modalEl.querySelector('#v48CloseBtn').onclick = () => closeStudio();
    modalEl.querySelector('#v48AnatClose').onclick = () => hideAnatomyPop();
    modalEl.querySelector('#v48ZenToggleBtn').onclick = () => toggleZenDock();
    modalEl.querySelector('#v48ResetCamBtn').onclick = () => {
      const cfg = getConfig(activeSpecId);
      if (cfg && cfg.cameras && cfg.cameras[0]) focusCameraPreset(cfg.cameras[0]);
    };
    modalEl.querySelector('#v48SoundCueBtn').onclick = () => {
      if (window.V45Audio && typeof window.V45Audio.isMuted === 'function' && window.V45Audio.isMuted()) {
        if (typeof window.V45Audio.toggleMute === 'function') window.V45Audio.toggleMute();
      }
      if (activeSpecId && studioState && window.V48Specialty3DModels) {
        window.V48Specialty3DModels.playSpecialtyCue(activeSpecId, studioState.pathology);
      }
    };
    modalEl.querySelector('#v48QualityBtn').onclick = () => {
      if (window.V45ThreeCore && typeof window.V45ThreeCore.cycleQualityMode === 'function') {
        const nextMode = window.V45ThreeCore.cycleQualityMode();
        updateQualityLabel(nextMode);
        if (activeSpecId && isModalOpen) mountWebGlScene(activeSpecId);
      }
    };
    modalEl.querySelector('#v48RetryBtn').onclick = () => {
      if (activeSpecId) mountWebGlScene(activeSpecId);
    };
    modalEl.querySelectorAll('.v48-dock-tab').forEach((tabBtn) => {
      tabBtn.onclick = () => switchDockTab(tabBtn.getAttribute('data-v48-tab'));
    });

    return modalEl;
  }

  function updateQualityLabel(mode) {
    if (!modalEl) return;
    const lbl = modalEl.querySelector('#v48QualityLbl');
    if (!lbl) return;
    if (window.V45ThreeCore && typeof window.V45ThreeCore.qualityLabelFa === 'function') {
      lbl.textContent = window.V45ThreeCore.qualityLabelFa(mode);
    }
  }

  function toggleZenDock(forceState) {
    isDockCollapsed = typeof forceState === 'boolean' ? forceState : !isDockCollapsed;
    if (!modalEl) return;
    const shell = modalEl.querySelector('#v48DockShell');
    const lbl = modalEl.querySelector('#v48ZenLbl');
    if (shell) shell.classList.toggle('is-collapsed', isDockCollapsed);
    if (lbl) lbl.textContent = isDockCollapsed ? 'نمایش کنترل‌های استودیو' : 'نمای سینمایی (پنهان کردن کنترل‌ها)';
  }

  function switchDockTab(tabName) {
    if (!modalEl) return;
    if (studioState) studioState.dockTab = tabName;
    modalEl.querySelectorAll('.v48-dock-tab').forEach((b) => {
      b.classList.toggle('is-active', b.getAttribute('data-v48-tab') === tabName);
    });
    const map = {
      pathology: '#v48PanelPathology',
      visual: '#v48PanelVisual',
      camera: '#v48PanelCamera',
      sync: '#v48PanelSync'
    };
    Object.entries(map).forEach(([k, sel]) => {
      const p = modalEl.querySelector(sel);
      if (p) p.classList.toggle('is-active', k === tabName);
    });
  }

  function showAnatomyPop(title, desc) {
    if (!modalEl) return;
    const pop = modalEl.querySelector('#v48AnatomyPop');
    const t = modalEl.querySelector('#v48AnatTitle');
    const d = modalEl.querySelector('#v48AnatDesc');
    if (t) t.textContent = title;
    if (d) d.textContent = desc;
    if (pop) pop.classList.add('visible');
  }

  function hideAnatomyPop() {
    if (!modalEl) return;
    const pop = modalEl.querySelector('#v48AnatomyPop');
    if (pop) pop.classList.remove('visible');
  }

  function renderDockPanels(cfg, st) {
    if (!modalEl || !cfg || !st) return;

    // Update top HUD header
    const activePath = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
    const titleEl = modalEl.querySelector('#v48StudioTitle');
    const subEl = modalEl.querySelector('#v48StudioSub');
    if (titleEl) titleEl.textContent = cfg.titleFa;
    if (subEl) subEl.textContent = activePath.label + ' · ' + cfg.param1.label + ': ' + st.param1 + ' ' + cfg.param1.unit;

    // 1. Pathology & Live Clinical Sliders Panel
    const pathChips = cfg.pathologies.map((p) =>
      '<button type="button" class="v48-ctrl-btn' + (p.id === st.pathology ? ' is-active' : '') + '" data-v48-path="' + esc(p.id) + '">'
      + esc(p.label) + '</button>'
    ).join('');

    const pPath = modalEl.querySelector('#v48PanelPathology');
    pPath.innerHTML = ''
      + '<div class="v48-chip-row">' + pathChips + '</div>'
      + '<div class="v48-slider-row">'
      + '  <label class="v48-slider-item">'
      + '    <div class="v48-slider-head"><span>' + esc(cfg.param1.label) + '</span><strong id="v48Param1Val">' + esc(st.param1) + ' ' + esc(cfg.param1.unit) + '</strong></div>'
      + '    <input type="range" id="v48Param1Rng" min="' + cfg.param1.min + '" max="' + cfg.param1.max + '" step="' + cfg.param1.step + '" value="' + st.param1 + '">'
      + '  </label>'
      + '  <label class="v48-slider-item">'
      + '    <div class="v48-slider-head"><span>' + esc(cfg.param2.label) + '</span><strong id="v48Param2Val">' + esc(st.param2) + ' ' + esc(cfg.param2.unit) + '</strong></div>'
      + '    <input type="range" id="v48Param2Rng" min="' + cfg.param2.min + '" max="' + cfg.param2.max + '" step="' + cfg.param2.step + '" value="' + st.param2 + '">'
      + '  </label>'
      + '</div>'
      + '<div class="v48-nursing-banner" id="v48NursingNote">' + esc(activePath.note) + '</div>';

    pPath.querySelectorAll('[data-v48-path]').forEach((btn) => {
      btn.onclick = () => {
        st.pathology = btn.getAttribute('data-v48-path');
        persistState(cfg.id, st);
        const pObj = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
        pPath.querySelectorAll('[data-v48-path]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-v48-path') === st.pathology));
        const noteEl = pPath.querySelector('#v48NursingNote');
        if (noteEl) noteEl.textContent = pObj.note;
        if (subEl) subEl.textContent = pObj.label + ' · ' + cfg.param1.label + ': ' + st.param1 + ' ' + cfg.param1.unit;
        if (window.V48Specialty3DModels) window.V48Specialty3DModels.playSpecialtyCue(cfg.id, st.pathology);
      };
    });

    const r1 = pPath.querySelector('#v48Param1Rng');
    const r2 = pPath.querySelector('#v48Param2Rng');
    if (r1) {
      r1.oninput = () => {
        st.param1 = Number(r1.value);
        const v1 = pPath.querySelector('#v48Param1Val');
        if (v1) v1.textContent = st.param1 + ' ' + cfg.param1.unit;
        const pObj = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
        if (subEl) subEl.textContent = pObj.label + ' · ' + cfg.param1.label + ': ' + st.param1 + ' ' + cfg.param1.unit;
        persistState(cfg.id, st);
      };
    }
    if (r2) {
      r2.oninput = () => {
        st.param2 = Number(r2.value);
        const v2 = pPath.querySelector('#v48Param2Val');
        if (v2) v2.textContent = st.param2 + ' ' + cfg.param2.unit;
        persistState(cfg.id, st);
      };
    }

    // 2. Visual Shader Modes (Natural / X-Ray / Hologram) + Cutaway Plane Slider
    const pVis = modalEl.querySelector('#v48PanelVisual');
    const modes = [
      { id: 'natural', label: 'نمای طبیعی (PBR)' },
      { id: 'xray', label: 'نمای اشعه ایکس (X-Ray)' },
      { id: 'hologram', label: 'نمای هولوگرام (Hologram)' }
    ];
    pVis.innerHTML = ''
      + '<div class="v48-chip-row">'
      + modes.map((m) =>
        '<button type="button" class="v48-ctrl-btn' + (st.visualMode === m.id ? ' is-active' : '') + '" data-v48-vmode="' + m.id + '">' + esc(m.label) + '</button>'
      ).join('')
      + '  <button type="button" class="v48-ctrl-btn' + (st.autoRotate ? ' is-active' : '') + '" id="v48AutoRotBtn">چرخش خودکار</button>'
      + '</div>'
      + '<div class="v48-slider-row">'
      + '  <label class="v48-slider-item" style="grid-column: 1 / -1;">'
      + '    <div class="v48-slider-head"><span>برش آناتومیک عرضی (Anatomical Cutaway)</span><strong id="v48CutVal">' + esc(st.cutaway) + '٪</strong></div>'
      + '    <input type="range" id="v48CutRng" min="0" max="100" step="2" value="' + st.cutaway + '">'
      + '  </label>'
      + '</div>';

    pVis.querySelectorAll('[data-v48-vmode]').forEach((btn) => {
      btn.onclick = () => {
        st.visualMode = btn.getAttribute('data-v48-vmode');
        persistState(cfg.id, st);
        pVis.querySelectorAll('[data-v48-vmode]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-v48-vmode') === st.visualMode));
        if (glCtx && glCtx.modelApi) {
          glCtx.modelApi.applyVisualMode(st.visualMode);
          glCtx.modelApi.update(0.016, glCtx.elapsed || 0.016, st);
          glCtx.renderer.render(glCtx.scene, glCtx.camera);
        }
      };
    });
    const rotBtn = pVis.querySelector('#v48AutoRotBtn');
    if (rotBtn) {
      rotBtn.onclick = () => {
        st.autoRotate = !st.autoRotate;
        rotBtn.classList.toggle('is-active', st.autoRotate);
        persistState(cfg.id, st);
      };
    }
    const cutRng = pVis.querySelector('#v48CutRng');
    if (cutRng) {
      cutRng.oninput = () => {
        st.cutaway = Number(cutRng.value);
        const cv = pVis.querySelector('#v48CutVal');
        if (cv) cv.textContent = st.cutaway + '٪';
        persistState(cfg.id, st);
        if (glCtx && glCtx.clipPlane) {
          glCtx.clipPlane.constant = st.cutaway <= 1 ? 3.2 : (1.85 - (st.cutaway / 100) * 3.35);
          if (glCtx.modelApi) glCtx.modelApi.update(0.016, glCtx.elapsed || 0.016, st);
          glCtx.renderer.render(glCtx.scene, glCtx.camera);
        }
      };
    }

    // 3. Camera Presets & Anatomy Quick Jump
    const pCam = modalEl.querySelector('#v48PanelCamera');
    const camBtns = (cfg.cameras || []).map((c, idx) =>
      '<button type="button" class="v48-ctrl-btn' + (idx === 0 ? ' is-active' : '') + '" data-v48-cam="' + esc(c.id) + '">' + esc(c.label) + '</button>'
    ).join('');
    const anatBtns = Object.entries(cfg.anatomy || {}).map(([k, a]) =>
      '<button type="button" class="v48-ctrl-btn" data-v48-anat="' + esc(k) + '">' + esc(a.title) + '</button>'
    ).join('');

    pCam.innerHTML = ''
      + '<div class="v48-chip-row">' + camBtns + '</div>'
      + '<div class="v48-chip-row">' + anatBtns + '</div>';

    pCam.querySelectorAll('[data-v48-cam]').forEach((btn) => {
      btn.onclick = () => {
        const cid = btn.getAttribute('data-v48-cam');
        const camObj = (cfg.cameras || []).find((c) => c.id === cid);
        pCam.querySelectorAll('[data-v48-cam]').forEach((b) => b.classList.toggle('is-active', b.getAttribute('data-v48-cam') === cid));
        if (camObj) focusCameraPreset(camObj);
      };
    });
    pCam.querySelectorAll('[data-v48-anat]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-v48-anat');
        const info = cfg.anatomy && cfg.anatomy[key];
        if (info) showAnatomyPop(info.title, info.desc);
      };
    });

    // 4. Live Store Sync & 1-Click Nursing Report Insertion
    const pSync = modalEl.querySelector('#v48PanelSync');
    const syncHtml = (st.sync.metrics || []).map((m) =>
      '<span>' + esc(m.label) + ': <strong>' + esc(m.value) + '</strong></span>'
    ).join('');

    pSync.innerHTML = ''
      + '<div class="v48-sync-bar">'
      + '  <div class="v48-sync-metrics">' + syncHtml + '</div>'
      + '  <div class="v48-chip-row">'
      + '    <button type="button" class="v48-ctrl-btn is-primary" id="v48InsertReportBtn">درج خلاصه ۳D در گزارش پرستاری</button>'
      + '    <button type="button" class="v48-ctrl-btn" id="v48LiveEvidenceBtn">شواهد زنده (Parallel / Exa / PubMed)</button>'
      + '    <button type="button" class="v48-ctrl-btn" id="v48RefreshSyncBtn">بازخوانی داده‌های ابزار بخش</button>'
      + '    <button type="button" class="v48-ctrl-btn" id="v48OpenToolBtn">باز کردن ' + esc(cfg.primaryTabLabel) + '</button>'
      + '  </div>'
      + '  <div id="v48EvidenceHost" style="margin-top:8px; max-height:220px; overflow-y:auto;"></div>'
      + '</div>';

    pSync.querySelector('#v48InsertReportBtn').onclick = () => {
      const pObj = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
      const prose = cfg.buildReportProse(st, st.sync, pObj);
      closeStudio();
      insertProseToReport(prose);
    };
    const evBtn = pSync.querySelector('#v48LiveEvidenceBtn');
    const evHost = pSync.querySelector('#v48EvidenceHost');
    if (evBtn && evHost) {
      evBtn.onclick = async () => {
        if (!window.V42Search || typeof window.V42Search.queryGrounding !== 'function') {
          notify('موتور جستجوی زنده در دسترس نیست.');
          return;
        }
        const pObj = cfg.pathologies.find((p) => p.id === st.pathology) || cfg.pathologies[0];
        evBtn.disabled = true;
        evHost.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال دریافت شواهد زنده پزشکی از Parallel، Exa و NCBI PubMed...</div>';
        try {
          const res = await window.V42Search.queryGrounding({
            query: 'آخرین گایدلاین بالینی و اقدامات اولویت‌دار پرستاری برای «' + pObj.label + '» در ' + cfg.titleFa,
            scope: 'ischemia',
            context: pObj.note + ' | ' + cfg.param1.label + ': ' + st.param1 + ' ' + cfg.param1.unit + ' | ' + cfg.param2.label + ': ' + st.param2 + ' ' + cfg.param2.unit
          });
          window.V42Search.renderGroundedResultInto(evHost, res, { label: 'منابع علمی و مقالات PubMed زنده' });
        } catch (err) {
          evHost.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc((err && err.message) || 'خطا در جستجوی زنده') + '</div>';
        } finally {
          evBtn.disabled = false;
        }
      };
    }
    pSync.querySelector('#v48RefreshSyncBtn').onclick = () => {
      st.sync = cfg.readLiveSync();
      st.param1 = st.sync.param1;
      st.param2 = st.sync.param2;
      persistState(cfg.id, st);
      renderDockPanels(cfg, st);
      notify('پارامترهای زنده از ابزارهای بخش همگام‌سازی شدند.');
    };
    pSync.querySelector('#v48OpenToolBtn').onclick = () => {
      closeStudio();
      if (typeof window.switchTab === 'function') window.switchTab(cfg.primaryTabId);
    };
  }

  function computeResponsiveCam(camObj, width, height) {
    const aspect = (width || 1) / Math.max(1, height || 1);
    // Pull back gracefully on portrait mobile viewports so wide 3D assemblies never clip horizontally
    const distScale = aspect < 0.95 ? Math.min(1.85, 1.05 / Math.max(0.55, Math.sqrt(aspect))) : 1.08;
    const dockOffsetY = aspect < 0.95 ? -0.48 : -0.34;
    const tx = camObj.target[0];
    const ty = camObj.target[1] + dockOffsetY;
    const tz = camObj.target[2];
    const dx = (camObj.pos[0] - camObj.target[0]) * distScale;
    const dy = (camObj.pos[1] - camObj.target[1]) * distScale;
    const dz = (camObj.pos[2] - camObj.target[2]) * distScale;
    return { pos: [tx + dx, ty + dy, tz + dz], target: [tx, ty, tz] };
  }

  function focusCameraPreset(camObj) {
    if (!glCtx || !camObj) return;
    const mount = modalEl && modalEl.querySelector('#v48CanvasMount');
    const w = (mount && mount.clientWidth) || window.innerWidth;
    const h = (mount && mount.clientHeight) || window.innerHeight;
    const adj = computeResponsiveCam(camObj, w, h);
    glCtx.camAnim.active = true;
    glCtx.camAnim.targetPos.set(adj.pos[0], adj.pos[1], adj.pos[2]);
    glCtx.camAnim.targetLook.set(adj.target[0], adj.target[1], adj.target[2]);
  }

  // --------------------------------------------------------------------------
  // 5. Three.js WebGL Lifecycle (Lazy Load, RoomEnvironment, Cutaway, Raycast)
  // --------------------------------------------------------------------------
  function disposeWebGlScene() {
    if (!glCtx) return;
    glCtx.disposed = true;
    if (window.V45ThreeCore && glCtx.frameHandle) {
      window.V45ThreeCore.cancelScheduledFrame(glCtx.frameHandle);
    }
    if (glCtx.resizeObserver) {
      try { glCtx.resizeObserver.disconnect(); } catch (e) {}
    }
    if (glCtx.onResizeWin) window.removeEventListener('resize', glCtx.onResizeWin);
    if (glCtx.canvas && glCtx.onPointerDown) {
      glCtx.canvas.removeEventListener('pointerdown', glCtx.onPointerDown);
      glCtx.canvas.removeEventListener('pointerup', glCtx.onPointerUp);
    }
    if (glCtx.canvas && glCtx.onContextLost) {
      glCtx.canvas.removeEventListener('webglcontextlost', glCtx.onContextLost);
      glCtx.canvas.removeEventListener('webglcontextrestored', glCtx.onContextRestored);
    }
    if (glCtx.controls) { try { glCtx.controls.dispose(); } catch (e) {} }
    if (glCtx.modelApi) { try { glCtx.modelApi.dispose(); } catch (e) {} }
    if (glCtx.envRt) { try { glCtx.envRt.dispose(); } catch (e) {} }
    if (glCtx.renderer) {
      try {
        glCtx.renderer.dispose();
        if (glCtx.renderer.domElement && glCtx.renderer.domElement.parentNode) {
          glCtx.renderer.domElement.parentNode.removeChild(glCtx.renderer.domElement);
        }
      } catch (e) {}
    }
    glCtx = null;
  }

  async function mountWebGlScene(specId) {
    disposeWebGlScene();
    const cfg = getConfig(specId);
    if (!cfg || !modalEl) return;

    const mount = modalEl.querySelector('#v48CanvasMount');
    const veil = modalEl.querySelector('#v48LoadingVeil');
    const lTitle = modalEl.querySelector('#v48LoadingTitle');
    const lSub = modalEl.querySelector('#v48LoadingSub');
    const retryBtn = modalEl.querySelector('#v48RetryBtn');

    if (veil) veil.classList.remove('hidden');
    if (lTitle) lTitle.textContent = 'در حال بارگذاری ' + cfg.titleFa + '...';
    if (lSub) lSub.textContent = 'راه‌اندازی موتور Three.js، نورپردازی استودیویی و شیدرهای تعاملی';
    if (retryBtn) retryBtn.style.display = 'none';

    try {
      if (!window.V45ThreeCore || !window.V48Specialty3DModels) {
        throw new Error('هسته سه‌بعدی هنوز بارگذاری نشده است.');
      }

      const { THREE, OrbitControls, RoomEnvironment } = await window.V45ThreeCore.loadThree();
      if (!isModalOpen || activeSpecId !== specId) return;

      const qCfg = window.V45ThreeCore.getQualityConfig();
      updateQualityLabel(qCfg.mode);

      const width = Math.max(320, mount.clientWidth || window.innerWidth);
      const height = Math.max(300, mount.clientHeight || window.innerHeight);

      const renderer = new THREE.WebGLRenderer({
        antialias: qCfg.antialias,
        powerPreference: 'high-performance',
        alpha: false
      });
      renderer.setPixelRatio(Math.min(qCfg.dpr || 1.5, 2));
      renderer.setSize(width, height, false);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.12;
      renderer.localClippingEnabled = true;

      mount.innerHTML = '';
      mount.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x070d1a);
      scene.fog = new THREE.FogExp2(0x070d1a, 0.042);

      // Subtle PMREM RoomEnvironment for lifelike specular highlights
      let envRt = null;
      if (RoomEnvironment && !qCfg.isSoftwareGl) {
        try {
          const pmrem = new THREE.PMREMGenerator(renderer);
          envRt = pmrem.fromScene(new RoomEnvironment(), 0.04);
          scene.environment = envRt.texture;
          pmrem.dispose();
        } catch (e) {}
      }

      // 3-Point Warm/Cool Clinical Studio Lighting + Hemisphere Fill
      const hemi = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 0.95);
      scene.add(hemi);
      const keyLight = new THREE.DirectionalLight(0xfff5eb, 1.85);
      keyLight.position.set(4.5, 6.2, 5.4);
      scene.add(keyLight);
      const rimLight = new THREE.DirectionalLight(cfg.accentHex || 0x38bdf8, 1.35);
      rimLight.position.set(-5.0, 3.0, -4.2);
      scene.add(rimLight);
      const fillLight = new THREE.DirectionalLight(0xbae6fd, 0.65);
      fillLight.position.set(-3.2, -2.5, 4.0);
      scene.add(fillLight);

      const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 60);
      const cam0Raw = (cfg.cameras && cfg.cameras[0]) || { pos: [0, 0.3, 5.2], target: [0, 0, 0] };
      const cam0 = computeResponsiveCam(cam0Raw, width, height);
      camera.position.set(cam0.pos[0], cam0.pos[1], cam0.pos[2]);

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.target.set(cam0.target[0], cam0.target[1], cam0.target[2]);
      controls.enableDamping = !qCfg.isSoftwareGl;
      controls.dampingFactor = 0.075;
      controls.minDistance = 2.0;
      controls.maxDistance = 12.5;
      controls.maxPolarAngle = Math.PI * 0.88;
      controls.update();

      // Dynamic Anatomical Cutaway Plane
      const clipPlane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 3.0);
      const clipPlanes = [clipPlane];

      const modelApi = window.V48Specialty3DModels.buildSpecialtyModel(THREE, specId, {
        maxAniso: renderer.capabilities.getMaxAnisotropy ? renderer.capabilities.getMaxAnisotropy() : 4,
        isSoftwareGl: qCfg.isSoftwareGl,
        particleScale: qCfg.particleScale || 1,
        accentHex: cfg.accentHex,
        clipPlanes
      });
      scene.add(modelApi.group);

      if (studioState) {
        modelApi.applyVisualMode(studioState.visualMode);
      }

      const camAnim = {
        active: false,
        targetPos: new THREE.Vector3(cam0.pos[0], cam0.pos[1], cam0.pos[2]),
        targetLook: new THREE.Vector3(cam0.target[0], cam0.target[1], cam0.target[2])
      };
      controls.addEventListener('start', () => {
        camAnim.active = false;
      });

      // Raycast Click Anatomy Inspection (Distinguish tap vs orbit drag)
      const raycaster = new THREE.Raycaster();
      const ptrNdc = new THREE.Vector2();
      let downX = 0, downY = 0;

      const onPointerDown = (e) => {
        downX = e.clientX;
        downY = e.clientY;
      };
      const onPointerUp = (e) => {
        const dx = e.clientX - downX;
        const dy = e.clientY - downY;
        if (Math.hypot(dx, dy) > 7) return; // Dragged orbit, not a click
        const rect = renderer.domElement.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        ptrNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        ptrNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
        raycaster.setFromCamera(ptrNdc, camera);
        const hits = raycaster.intersectObjects(modelApi.group.children, true);
        for (let i = 0; i < hits.length; i++) {
          let cur = hits[i].object;
          while (cur && cur !== modelApi.group) {
            if (cur.userData && cur.userData.anatomyKey) {
              const info = cfg.anatomy && cfg.anatomy[cur.userData.anatomyKey];
              if (info) {
                showAnatomyPop(info.title, info.desc);
                return;
              }
            }
            cur = cur.parent;
          }
        }
      };
      renderer.domElement.addEventListener('pointerdown', onPointerDown);
      renderer.domElement.addEventListener('pointerup', onPointerUp);

      // WebGL Context Loss & Restore Resilience
      const onContextLost = (e) => {
        e.preventDefault();
        if (glCtx) glCtx.paused = true;
        if (veil) veil.classList.remove('hidden');
        if (lTitle) lTitle.textContent = 'ارتباط گرافیکی WebGL موقتاً قطع شد';
        if (lSub) lSub.textContent = 'برای بازنشانی تصویر سه‌بعدی دکمه زیر را بزنید.';
        if (retryBtn) retryBtn.style.display = 'inline-flex';
      };
      const onContextRestored = () => {
        if (activeSpecId && isModalOpen) mountWebGlScene(activeSpecId);
      };
      renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
      renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

      // Resize Handler
      const handleResize = () => {
        if (!glCtx || glCtx.disposed || !mount) return;
        const w = Math.max(300, mount.clientWidth || window.innerWidth);
        const h = Math.max(260, mount.clientHeight || window.innerHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
      };
      const resizeObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(handleResize) : null;
      if (resizeObserver) resizeObserver.observe(mount);
      window.addEventListener('resize', handleResize);

      glCtx = {
        THREE,
        renderer,
        scene,
        camera,
        controls,
        envRt,
        modelApi,
        clipPlane,
        camAnim,
        canvas: renderer.domElement,
        onPointerDown,
        onPointerUp,
        onContextLost,
        onContextRestored,
        resizeObserver,
        onResizeWin: handleResize,
        isSoftwareGl: qCfg.isSoftwareGl,
        paused: false,
        disposed: false,
        frameHandle: null,
        lastTs: performance.now(),
        elapsed: 0
      };

      // Register with V45ThreeCore single-active-scene scheduler
      window.V45ThreeCore.registerScene('v48-spec3d', {
        pause: () => { if (glCtx) glCtx.paused = true; },
        resume: () => {
          if (glCtx && !glCtx.disposed && isModalOpen) {
            glCtx.paused = false;
            glCtx.lastTs = performance.now();
            scheduleLoop();
          }
        }
      });
      window.V45ThreeCore.claimActive('v48-spec3d');

      const scheduleLoop = () => {
        if (!glCtx || glCtx.disposed || glCtx.paused) return;
        glCtx.frameHandle = window.V45ThreeCore.scheduleNextFrame(glCtx.renderer, glCtx.isSoftwareGl, tick);
      };

      const tick = (now) => {
        if (!glCtx || glCtx.disposed || glCtx.paused) return;
        const ts = (typeof now === 'number' && Number.isFinite(now)) ? now : performance.now();
        const dt = Math.min(0.05, Math.max(0.001, (ts - glCtx.lastTs) / 1000));
        glCtx.lastTs = ts;
        glCtx.elapsed += dt;

        // Smooth cutaway plane transition
        const cutPct = studioState ? (studioState.cutaway || 0) : 0;
        const targetClip = cutPct <= 1 ? 3.2 : (1.85 - (cutPct / 100) * 3.35);
        glCtx.clipPlane.constant += (targetClip - glCtx.clipPlane.constant) * Math.min(1, dt * 8);

        // Auto-rotate model gently when enabled & not dragging
        if (studioState && studioState.autoRotate) {
          glCtx.modelApi.group.rotation.y += dt * 0.24;
        }

        // Smooth camera preset damping
        if (glCtx.camAnim.active) {
          const alpha = 1 - Math.exp(-dt * 6.5);
          glCtx.camera.position.lerp(glCtx.camAnim.targetPos, alpha);
          glCtx.controls.target.lerp(glCtx.camAnim.targetLook, alpha);
          if (glCtx.camera.position.distanceTo(glCtx.camAnim.targetPos) < 0.02) {
            glCtx.camAnim.active = false;
          }
        }

        glCtx.controls.update();
        if (studioState) {
          glCtx.modelApi.update(dt, glCtx.elapsed, studioState);
        }
        glCtx.renderer.render(glCtx.scene, glCtx.camera);
        scheduleLoop();
      };

      // Render first frame immediately & lift loading veil
      if (studioState) modelApi.update(0.016, 0.016, studioState);
      renderer.render(scene, camera);
      if (veil) veil.classList.add('hidden');
      scheduleLoop();
    } catch (err) {
      if (veil) veil.classList.remove('hidden');
      if (lTitle) lTitle.textContent = 'امکان راه‌اندازی موتور سه‌بعدی در این مرورگر فراهم نشد';
      if (lSub) lSub.textContent = (err && err.message) ? err.message : 'خطای WebGL';
      if (retryBtn) retryBtn.style.display = 'inline-flex';
    }
  }

  // --------------------------------------------------------------------------
  // 6. Open / Close API + Keyboard Shortcuts + Specialty Switch Auto-Cleanup
  // --------------------------------------------------------------------------
  function openStudio(specId, opts) {
    const id = specId || (window.V46Specialties ? window.V46Specialties.getActiveId() : '');
    const cfg = getConfig(id);
    if (!cfg) {
      // Fallback to Cardiology 3D Heart Studio if called while in Cardiology
      if (id === 'cardio' && window.V42Heart && typeof window.V42Heart.openStudio === 'function') {
        window.V42Heart.openStudio();
      }
      return;
    }

    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('studio_3d_specialties', 'استودیو سه‌بعدی ' + (cfg.titleFa || 'بخش تخصصی'))) {
        return;
      }
    }

    ensureModalDom();
    activeSpecId = id;
    studioState = loadPersistedState(id);
    if (opts && opts.pathology && cfg.pathologies.some((p) => p.id === opts.pathology)) {
      studioState.pathology = opts.pathology;
      persistState(id, studioState);
    }

    isModalOpen = true;
    isDockCollapsed = false;
    toggleZenDock(false);
    hideAnatomyPop();
    renderDockPanels(cfg, studioState);
    switchDockTab('pathology');

    modalEl.classList.add('open');
    document.body.classList.add('v48-studio-open');

    mountWebGlScene(id);
  }

  function closeStudio() {
    if (!isModalOpen) return;
    isModalOpen = false;
    disposeWebGlScene();
    if (window.V45ThreeCore && typeof window.V45ThreeCore.releaseActive === 'function') {
      window.V45ThreeCore.releaseActive('v48-spec3d');
    }
    if (modalEl) modalEl.classList.remove('open');
    document.body.classList.remove('v48-studio-open');
    hideAnatomyPop();
  }

  // Global keyboard shortcuts inside active studio (Esc to close, H for Zen dock)
  document.addEventListener('keydown', (e) => {
    if (!isModalOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeStudio();
    } else if ((e.key === 'h' || e.key === 'H') && !['INPUT', 'TEXTAREA'].includes((e.target && e.target.tagName) || '')) {
      e.preventDefault();
      toggleZenDock();
    }
  });

  // Automatically close & dispose if user switches specialty
  if (window.V46Specialties && typeof window.V46Specialties.onChange === 'function') {
    window.V46Specialties.onChange(() => {
      if (isModalOpen) closeStudio();
    });
  }

  window.V48Specialty3D = {
    version: '48.0',
    getConfig,
    renderHomeWidgetHtml,
    bindHomeWidget,
    openStudio,
    closeStudio,
    isOpen: () => isModalOpen,
    listSupportedSpecialties: () => Object.keys(SPEC_3D_CONFIG)
  };
})();

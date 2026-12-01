/*!
 * Cardiac Ward Pro v43 — Live 12-Lead Clinical ECG Engine, Ischemia vs. MI Evolution & Quiz
 * Parametric 12-lead ECG synthesizer (I, II, III, aVR, aVL, aVF, V1–V6) on millimeter ECG paper,
 * synchronized in real time with the 3D Heart Studio phase, pathology mode, and MI temporal stages.
 */
(function () {
  'use strict';

  const LEADS_ORDER = ['I', 'II', 'III', 'aVR', 'aVL', 'aVF', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'];

  // Standard baseline physiological morphology per lead (mV scale: 1.0 = 10mm)
  const LEAD_BASE = {
    I:   { p:  0.14, q: -0.05, r:  0.82, s: -0.10, t:  0.24 },
    II:  { p:  0.18, q: -0.06, r:  1.08, s: -0.12, t:  0.30 },
    III: { p:  0.08, q: -0.04, r:  0.52, s: -0.14, t:  0.14 },
    aVR: { p: -0.15, q:  0.00, r:  0.10, s: -0.86, t: -0.24 },
    aVL: { p:  0.07, q: -0.05, r:  0.56, s: -0.12, t:  0.15 },
    aVF: { p:  0.14, q: -0.05, r:  0.84, s: -0.12, t:  0.22 },
    V1:  { p:  0.06, q:  0.00, r:  0.24, s: -0.88, t:  0.08 },
    V2:  { p:  0.09, q:  0.00, r:  0.48, s: -0.92, t:  0.28 },
    V3:  { p:  0.11, q: -0.02, r:  0.82, s: -0.58, t:  0.34 },
    V4:  { p:  0.13, q: -0.05, r:  1.16, s: -0.26, t:  0.34 },
    V5:  { p:  0.14, q: -0.07, r:  1.06, s: -0.12, t:  0.30 },
    V6:  { p:  0.13, q: -0.06, r:  0.92, s: -0.06, t:  0.26 }
  };

  // 6 Clinical Coronary Territories
  const TERRITORY_CLINICAL = {
    normal: {
      id: 'normal',
      shortLabel: 'طبیعی',
      label: 'پرفیوژن طبیعی میوکارد',
      artery: 'تمامی شریان‌های کرونری باز (LMCA, LAD, LCx, RCA)',
      arteryShort: 'بدون انسداد',
      wallFa: 'دیواره‌های بطنی نرمال',
      directLeads: [],
      reciprocalLeads: [],
      extraNote: 'موج P منظم، قطعه ST ایزوالکتریک و موج T طبیعی در تمام لیدها.',
      nursingNormal: 'پایش روتین مانیتور قلبی، کنترل علائم حیاتی هر شیفت و ثبت نوار پایه.',
      nursingIschemia: 'در حالت طبیعی ایسکمی وجود ندارد؛ یک ناحیه کرونری را انتخاب کنید.',
      nursingMi: 'در حالت طبیعی انفارکتوس وجود ندارد؛ یک ناحیه کرونری را انتخاب کنید.',
      query: 'AHA ESC normal 12 lead ECG coronary perfusion nursing assessment'
    },
    anterior_lad: {
      id: 'anterior_lad',
      shortLabel: 'LAD قدامی',
      label: 'ناحیه قدامی-سپتال (شریان LAD)',
      artery: 'شریان نزولی قدامی چپ (Proximal / Mid LAD)',
      arteryShort: 'LAD (قدامی-سپتال)',
      wallFa: 'دیواره قدامی و سپتوم بین‌بطنی بطن چپ',
      directLeads: ['V1', 'V2', 'V3', 'V4'],
      reciprocalLeads: ['II', 'III', 'aVF'],
      extraNote: 'خطر بالا برای بلوک شاخه‌ای، نارسایی حاد بطن چپ (LVF) و آریتمی‌های بطنی (VT/VF).',
      nursingIschemia: 'ایسکمی قدامی (ST↓ / T↓ در V1–V4): استراحت مطلق، اکسیژن در صورت SpO2<90%، نیتروگلیسیرین طبق دستور، بررسی تروپونین سریال و ECG مجدد هر ۱۵ دقیقه.',
      nursingMi: 'STEMI قدامی (ST↑ در V1–V4 + تغییرات معکوس در II,III,aVF): فعال‌سازی فوری کد Primary PCI (هدف Door-to-Balloon < 90 دقیقه)، ASA+P2Y12، سمع ریه از نظر رال و آماده‌باش دفیبریلاتور.',
      query: 'ACC AHA ESC anterior STEMI LAD V1 V2 V3 V4 ischemia vs MI nursing management'
    },
    inferior_rca: {
      id: 'inferior_rca',
      shortLabel: 'RCA تحتانی',
      label: 'ناحیه تحتانی ± بطن راست (شریان RCA)',
      artery: 'شریان کرونری راست (RCA — 85% غالب)',
      arteryShort: 'RCA (تحتانی)',
      wallFa: 'دیواره تحتانی بطن چپ و احتمال درگیری بطن راست (RV)',
      directLeads: ['II', 'III', 'aVF'],
      reciprocalLeads: ['I', 'aVL'],
      extraNote: '⚠️ حتماً لید راست V4R بگیرید! در درگیری RV، نیتروگلیسیرین و مورفین باعث افت شدید فشار خون می‌شوند (Preload-dependent). خطر بلوک AV و برادیکاردی.',
      nursingIschemia: 'ایسکمی تحتانی (ST↓ / T↓ در II, III, aVF): مانیتورینگ دقیق ریتم از نظر بلوک AV، بررسی فشار خون قبل از نیترات و پیگیری تروپونین.',
      nursingMi: 'STEMI تحتانی (ST↑ در II, III, aVF با III>II + ST↓ معکوس در I, aVL): اخذ فوری لید V4R، پرهیز از نیترات/دیورتیک در درگیری RV، حفظ حجم عروقی با نرمال سالین و آماده‌سازی پیس‌میکر موقت.',
      query: 'AHA ESC inferior STEMI RCA II III aVF right ventricular V4R nitroglycerin contraindication'
    },
    lateral_lcx: {
      id: 'lateral_lcx',
      shortLabel: 'LCx جانبی',
      label: 'ناحیه جانبی بلند و پایین (شریان LCx)',
      artery: 'شریان سیرکومفلکس چپ (LCx / Obtuse Marginal)',
      arteryShort: 'LCx (جانبی)',
      wallFa: 'دیواره جانبی بطن چپ (High & Low Lateral)',
      directLeads: ['I', 'aVL', 'V5', 'V6'],
      reciprocalLeads: ['III', 'aVF'],
      extraNote: 'درگیری شریان LCx ممکن است در ECG استاندارد ۱۲ لید کم‌تظاهر باشد؛ لیدهای I و aVL بسیار کلیدی هستند و بررسی لیدهای خلفی V7–V9 توصیه می‌شود.',
      nursingIschemia: 'ایسکمی جانبی (ST↓ / T↓ در I, aVL, V5–V6): کنترل درد قفسه سینه، پایش فشار خون، بررسی نارسایی میترال پاپیلاری و ثبت ECG سریال.',
      nursingMi: 'STEMI جانبی (ST↑ در I, aVL, V5–V6 + ST↓ معکوس در III, aVF): آماده‌سازی فوری برای آنژیوگرافی/PCI، کنترل همودینامیک و سمع سوفل جدید نارسایی میترال.',
      query: 'AHA ESC lateral STEMI LCx I aVL V5 V6 reciprocal changes nursing management'
    },
    posterior: {
      id: 'posterior',
      shortLabel: 'خلفی (V1-V3↓)',
      label: 'ناحیه خلفی بطن چپ (LCx / PDA)',
      artery: 'شریان LCx یا شاخه نزولی خلفی (PDA)',
      arteryShort: 'خلفی (LCx/PDA)',
      wallFa: 'دیواره خلفی بطن چپ (نمای آینه‌ای در V1–V3)',
      directLeads: ['V1', 'V2', 'V3'], // Mirror presentation on standard 12-lead!
      reciprocalLeads: [],
      isPosteriorMirror: true,
      extraNote: '🪞 تله تشخیصی مهم! در ۱۲ لید استاندارد، MI خلفی به شکل «ST↓ افقی + موج R بلند و پهن + موج T مثبت» در V1–V3 دیده می‌شود که معادل ST↑ واقعی در لیدهای خلفی V7–V9 است.',
      nursingIschemia: 'ایسکمی خلفی: افت ST در V1–V3 بدون موج R بلند؛ برای افتراق از STEMI خلفی، فوراً لیدهای خلفی V7, V8, V9 گرفته شود.',
      nursingMi: 'STEMI خلفی (معادل STEMI!): تصویر آینه‌ای در V1–V3 (ST↓ عمیق + R بلند) و ST↑≥0.5mm در V7–V9. نیازمند رپرفیوژن اورژانسی (Primary PCI) — هرگز با NSTEMI ساده اشتباه نشود!',
      query: 'AHA ESC posterior myocardial infarction V1 V2 V3 ST depression tall R wave V7 V8 V9'
    },
    extensive_lmca: {
      id: 'extensive_lmca',
      shortLabel: 'LMCA گسترده',
      label: 'ایسکمی/MI قدامی گسترده یا تنه اصلی چپ (LMCA)',
      artery: 'تنه اصلی کرونری چپ (LMCA) یا LAD پروگزیمال + LCx',
      arteryShort: 'LMCA / گسترده',
      wallFa: 'دیواره‌های قدامی، سپتال و جانبی بطن چپ (وسعت بالا)',
      directLeads: ['I', 'aVL', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6'],
      reciprocalLeads: ['II', 'III', 'aVF'],
      avrElevation: true,
      extraNote: '🚨 وضعیت فوق‌بحرانی (شوک کاردیوژنیک)! صعود ST در aVR همراه با افت گسترده ST (در ایسکمی LMCA) یا صعود گسترده ST در V1–V6, I, aVL (در MI گسترده).',
      nursingIschemia: 'الگوی خطرناک تنه اصلی چپ (LMCA): صعود ST در aVR + افت گسترده ST در بیش از ۶ لید! گزارش فوری به متخصص قلب، پرهیز از تاخیر و آماده‌باش کات‌لب/CABG اورژانسی.',
      nursingMi: 'STEMI قدامی-جانبی گسترده: ریسک بسیار بالای شوک کاردیوژنیک و ادم حاد ریه. آماده‌سازی کد PCI فوری، دو خط وریدی مطمئن، اکسیژن‌تراپی، وازوپرسور در دسترس و مانیتورینگ مداوم.',
      query: 'AHA ESC left main coronary artery LMCA aVR ST elevation extensive anterior STEMI cardiogenic shock'
    }
  };

  // 3 Pathology Modes
  const PATHOLOGY_MODES = {
    normal: {
      id: 'normal',
      label: 'طبیعی',
      short: 'طبیعی',
      timi: 'TIMI 3 (جریان طبیعی)',
      timiShort: 'TIMI 3',
      wallMotion: 'انقباض نرمال (Normokinesis)',
      ecgSummary: 'قطعه ST ایزوالکتریک، موج T و QRS طبیعی'
    },
    ischemia: {
      id: 'ischemia',
      label: 'ایسکمی (ST↓ / T↓)',
      short: 'ایسکمی',
      timi: 'TIMI 2 (تنگی نسبی پلاک)',
      timiShort: 'TIMI 2',
      wallMotion: 'کاهش حرکت دیواره (Hypokinesis)',
      ecgSummary: 'افت قطعه ST (افقی/شیب‌دار) و معکوس‌شدن موج T — بدون موج Q پاتولوژیک'
    },
    mi: {
      id: 'mi',
      label: 'انفارکتوس MI (STEMI / Q)',
      short: 'MI (انفارکتوس)',
      timi: 'TIMI 0–1 (انسداد ترومبوتیک)',
      timiShort: 'TIMI 0–1',
      wallMotion: 'بی‌حرکتی / برآمدگی دیواره (Akinesis / Dyskinesis)',
      ecgSummary: 'صعود قطعه ST (تومب‌استون) + تغییرات معکوس + تکامل موج Q در مراحل بعدی'
    }
  };

  // 4 Temporal MI Evolution Stages (active when pathology === 'mi')
  const MI_STAGES = {
    hyperacute: {
      id: 'hyperacute',
      label: 'فوق‌حاد',
      timeWindow: 'دقایق ۰ تا ۳۰',
      ecgFeature: 'موج T بلند، پهن و نوک‌تیز (Hyperacute T) + شروع بالاآمدن نقطه J',
      tissueNote: 'آسیب شدید سلولی اولیه؛ بهترین پنجره طلایی برای نجات کامل میوکارد.'
    },
    acute: {
      id: 'acute',
      label: 'حاد (STEMI)',
      timeWindow: '۳۰ دقیقه تا ۱۲ ساعت',
      ecgFeature: 'صعود محدب قطعه ST (Tombstone ST↑) + افت معکوس ST در لیدهای مقابل',
      tissueNote: 'انسداد کامل عروقی (TIMI 0)؛ اندیکاسیون اورژانسی Primary PCI یا ترومبولیتیک.'
    },
    subacute: {
      id: 'subacute',
      label: 'تحت‌حاد',
      timeWindow: '۱۲ ساعت تا چند روز',
      ecgFeature: 'شکل‌گیری موج Q پاتولوژیک عمیق + کاهش نسبی ST↑ + موج T معکوس و متقارن عمیق',
      tissueNote: 'نکروز ترانس‌مورال در حال تثبیت؛ کاهش دامنه موج R در لیدهای درگیر.'
    },
    chronic: {
      id: 'chronic',
      label: 'قدیمی (اسکار)',
      timeWindow: 'هفته‌ها تا سال‌ها',
      ecgFeature: 'موج Q پاتولوژیک ماندگار + بازگشت قطعه ST به خط پایه + نرمال‌شدن موج T',
      tissueNote: 'بافت فیبروتیک (اسکار) جایگزین میوکارد؛ دیواره نازک و آکینتیک (خطر آنوریسم LV).'
    }
  };

  // Clinical ECG-to-Artery Quiz Bank
  const QUIZ_CASES = [
    {
      id: 'q_lad_acute',
      territory: 'anterior_lad',
      pathology: 'mi',
      miStage: 'acute',
      bpm: 96,
      vignette: 'آقای ۵۸ ساله با درد فشاری شدید پشت جناغ از ۴۵ دقیقه پیش و تعریق سرد به اورژانس مراجعه کرده است.',
      explain: 'صعود محدب قطعه ST در لیدهای V1 تا V4 همراه با افت معکوس ST در II, III, aVF نشان‌دهنده STEMI قدامی-سپتال ناشی از انسداد شریان LAD است.'
    },
    {
      id: 'q_rca_acute',
      territory: 'inferior_rca',
      pathology: 'mi',
      miStage: 'acute',
      bpm: 54,
      vignette: 'خانم ۶۴ ساله با تهوع، سرگیجه، فشار خون ۹۰/۶۰ و برادیکاردی سینوس به بخش قلب ارجاع شده است.',
      explain: 'صعود قطعه ST در لیدهای تحتانی (II, III, aVF) با افت معکوس در I و aVL نشان‌دهنده STEMI تحتانی (شریان RCA) است. اخذ لید V4R پیش از نیترات الزامی است.'
    },
    {
      id: 'q_lad_ischemia',
      territory: 'anterior_lad',
      pathology: 'ischemia',
      miStage: 'acute',
      bpm: 88,
      vignette: 'بیمار ۶۱ ساله هنگام فعالیت دچار درد قفسه سینه شده که در استراحت تداوم یافته است (آنژین ناپایدار / NSTEMI).',
      explain: 'افت افقی قطعه ST و معکوس‌شدن موج T در V1–V4 بدون صعود ST و بدون موج Q، الگوی کلاسیک ایسکمی ساب‌اندوکاردیال در قلمرو LAD است.'
    },
    {
      id: 'q_lcx_acute',
      territory: 'lateral_lcx',
      pathology: 'mi',
      miStage: 'acute',
      bpm: 92,
      vignette: 'آقای ۵۵ ساله دیابتی با تنگی نفس ناگهانی و درد منتشر به بازوی چپ در CCU بستری شده است.',
      explain: 'صعود ST در لیدهای جانبی I, aVL, V5, V6 همراه با افت معکوس در III و aVF مطرح‌کننده STEMI جانبی ناشی از انسداد شریان LCx است.'
    },
    {
      id: 'q_posterior_mi',
      territory: 'posterior',
      pathology: 'mi',
      miStage: 'acute',
      bpm: 86,
      vignette: 'بیمار ۶۷ ساله با درد بین دو کتف؛ در نگاه اول ممکن است شبیه ایسکمی قدامی به نظر برسد — به ارتفاع موج R در V1–V3 دقت کنید!',
      explain: 'افت عمیق افقی ST همراه با موج R بلند در V1–V3 نمای آینه‌ای STEMI خلفی (شریان LCx/PDA) است و باید با لیدهای V7–V9 تایید و به عنوان STEMI درمان شود.'
    },
    {
      id: 'q_lmca_ischemia',
      territory: 'extensive_lmca',
      pathology: 'ischemia',
      miStage: 'acute',
      bpm: 108,
      vignette: 'آقای ۷۰ ساله با درد شدید قفسه سینه، رنگ‌پریدگی و افت فشار خون. به لید aVR و افت گسترده ST در سایر لیدها دقت کنید!',
      explain: 'صعود قطعه ST در aVR همراه با افت گسترده ST در لیدهای قدامی و جانبی، الگوی پرخطر ایسکمی تنه اصلی چپ (LMCA) یا بیماری شدید سه‌رگ است.'
    },
    {
      id: 'q_rca_ischemia',
      territory: 'inferior_rca',
      pathology: 'ischemia',
      miStage: 'acute',
      bpm: 78,
      vignette: 'خانم ۵۹ ساله با سابقه فشار خون و احساس سنگینی اپی‌گاستر که در پایش CCU تغییرات جدید نوار نشان داده است.',
      explain: 'افت قطعه ST و معکوس‌شدن موج T در لیدهای II, III, aVF بدون صعود ST بیانگر ایسکمی تحتانی در قلمرو شریان RCA است.'
    },
    {
      id: 'q_lad_subacute',
      territory: 'anterior_lad',
      pathology: 'mi',
      miStage: 'subacute',
      bpm: 82,
      vignette: 'بیمار با تاخیر ۲۴ ساعته پس از شروع درد قفسه سینه مراجعه کرده است؛ به موج Q و موج T در V1–V4 توجه کنید.',
      explain: 'ایجاد موج Q پاتولوژیک عمیق همراه با موج T معکوس و ST رو به کاهش در V1–V4 نشان‌دهنده MI تحت‌حاد قدامی (شریان LAD) است.'
    }
  ];

  // Gaussian helper for smooth physiological ECG waves
  function gauss(x, mu, sigma) {
    const d = (x - mu) / sigma;
    return Math.exp(-0.5 * d * d);
  }

  /**
   * Compute per-lead ECG morphology modifiers for any (territory, pathology, miStage).
   * Returns { role: 'normal'|'direct'|'reciprocal'|'avr_lmca', qDepth, rScale, stShift, tShift, tHyper, stConvex, tag }
   */
  function getLeadEffect(leadName, territoryId, pathologyMode, miStage) {
    const terr = TERRITORY_CLINICAL[territoryId] || TERRITORY_CLINICAL.normal;
    if (territoryId === 'normal' || pathologyMode === 'normal') {
      return { role: 'normal', qDepth: 0, rScale: 1, stShift: 0, tShift: 0, tHyper: 0, stConvex: 0, tag: '' };
    }

    const isDirect = terr.directLeads.includes(leadName);
    const isReciprocal = terr.reciprocalLeads.includes(leadName);
    const isPosteriorMirror = Boolean(terr.isPosteriorMirror && isDirect);
    const isAvrLmca = Boolean(terr.avrElevation && leadName === 'aVR');

    // Special case: aVR ST elevation in LMCA / Extensive
    if (isAvrLmca) {
      if (pathologyMode === 'ischemia') {
        return {
          role: 'avr_lmca',
          qDepth: 0,
          rScale: 1.0,
          stShift: 0.28,
          tShift: 0.22,
          tHyper: 0,
          stConvex: 0.14,
          tag: 'ST↑ aVR'
        };
      }
      if (miStage === 'acute' || miStage === 'hyperacute') {
        return {
          role: 'avr_lmca',
          qDepth: 0,
          rScale: 1.0,
          stShift: 0.22,
          tShift: 0.16,
          tHyper: 0,
          stConvex: 0.12,
          tag: 'ST↑ aVR'
        };
      }
    }

    // Special case: Posterior wall mirror image in V1–V3
    if (isPosteriorMirror) {
      if (pathologyMode === 'ischemia') {
        return {
          role: 'direct',
          qDepth: 0,
          rScale: 1.05,
          stShift: -0.22,
          tShift: -0.26,
          tHyper: 0,
          stConvex: -0.05,
          tag: 'ST↓ خلفی'
        };
      }
      // Posterior MI stages in mirror V1-V3
      if (miStage === 'hyperacute') {
        return { role: 'direct', qDepth: 0, rScale: 1.35, stShift: -0.18, tShift: -0.22, tHyper: 0, stConvex: -0.08, tag: 'ST↓ + R↑' };
      }
      if (miStage === 'acute') {
        return { role: 'direct', qDepth: 0, rScale: 2.35, stShift: -0.38, tShift: 0.24, tHyper: 0, stConvex: -0.16, tag: 'آینه‌ای V7-V9↑' };
      }
      if (miStage === 'subacute') {
        return { role: 'direct', qDepth: 0, rScale: 2.55, stShift: -0.16, tShift: 0.36, tHyper: 0, stConvex: -0.06, tag: 'R بلند + T↑' };
      }
      return { role: 'direct', qDepth: 0, rScale: 2.45, stShift: 0.0, tShift: 0.18, tHyper: 0, stConvex: 0, tag: 'R بلند (اسکار)' };
    }

    // ISCHEMIA MODE (Subendocardial ischemia: ST depression + T-wave inversion, NO Q wave)
    if (pathologyMode === 'ischemia') {
      if (isDirect) {
        // Slightly stronger in mid-territory leads
        const weight = (leadName === 'V2' || leadName === 'V3' || leadName === 'II' || leadName === 'III' || leadName === 'aVL' || leadName === 'V5') ? 1.08 : 0.92;
        return {
          role: 'direct',
          qDepth: 0,
          rScale: 0.96,
          stShift: -0.26 * weight,
          tShift: -0.44 * weight,
          tHyper: 0,
          stConvex: -0.06,
          tag: 'ST↓ / T↓'
        };
      }
      return { role: 'normal', qDepth: 0, rScale: 1, stShift: 0, tShift: 0, tHyper: 0, stConvex: 0, tag: '' };
    }

    // MI MODE (Transmural Infarction across 4 temporal stages)
    if (isDirect) {
      const leadWeight = (leadName === 'III' && territoryId === 'inferior_rca') ? 1.18
        : (leadName === 'V2' || leadName === 'V3') ? 1.12
        : 0.96;

      if (miStage === 'hyperacute') {
        return {
          role: 'direct',
          qDepth: 0,
          rScale: 1.04,
          stShift: 0.16 * leadWeight,
          tShift: 0.12,
          tHyper: 0.62 * leadWeight,
          stConvex: 0.10,
          tag: 'T فوق‌حاد↑'
        };
      }
      if (miStage === 'acute') {
        return {
          role: 'direct',
          qDepth: -0.10,
          rScale: 0.92,
          stShift: 0.44 * leadWeight,
          tShift: 0.24 * leadWeight,
          tHyper: 0.16,
          stConvex: 0.26 * leadWeight,
          tag: 'STEMI (ST↑)'
        };
      }
      if (miStage === 'subacute') {
        return {
          role: 'direct',
          qDepth: -0.46 * leadWeight,
          rScale: 0.56,
          stShift: 0.16 * leadWeight,
          tShift: -0.58 * leadWeight,
          tHyper: 0,
          stConvex: 0.08,
          tag: 'Q + T↓'
        };
      }
      // chronic / old MI
      return {
        role: 'direct',
        qDepth: -0.54 * leadWeight,
        rScale: 0.44,
        stShift: 0.02,
        tShift: -0.08,
        tHyper: 0,
        stConvex: 0,
        tag: 'Q پاتولوژیک'
      };
    }

    // Reciprocal changes (most prominent in Acute & Hyperacute STEMI)
    if (isReciprocal) {
      if (miStage === 'acute') {
        return {
          role: 'reciprocal',
          qDepth: 0,
          rScale: 1.0,
          stShift: -0.22,
          tShift: -0.18,
          tHyper: 0,
          stConvex: -0.08,
          tag: 'معکوس ST↓'
        };
      }
      if (miStage === 'hyperacute') {
        return {
          role: 'reciprocal',
          qDepth: 0,
          rScale: 1.0,
          stShift: -0.10,
          tShift: -0.12,
          tHyper: 0,
          stConvex: -0.04,
          tag: 'معکوس خفیف'
        };
      }
      if (miStage === 'subacute') {
        return {
          role: 'reciprocal',
          qDepth: 0,
          rScale: 1.0,
          stShift: -0.08,
          tShift: 0.08,
          tHyper: 0,
          stConvex: 0,
          tag: 'معکوس'
        };
      }
    }

    return { role: 'normal', qDepth: 0, rScale: 1, stShift: 0, tShift: 0, tHyper: 0, stConvex: 0, tag: '' };
  }

  /**
   * Sample ECG voltage (in mV) for a lead at normalized cardiac phase u in [0, 1).
   * Phase timing matches the 3D heart & conduction system:
   *   0.00 - 0.12 : P wave (SA node -> Atrial depolarization)
   *   0.12 - 0.20 : PR segment (AV node physiological delay)
   *   0.20 - 0.30 : QRS complex (His -> Bundle branches -> Purkinje -> Ventricular systole)
   *   0.30 - 0.46 : ST segment (Plateau phase — key ischemia/STEMI window!)
   *   0.46 - 0.66 : T wave (Ventricular repolarization)
   *   0.66 - 1.00 : TP isoelectric diastole
   */
  function sampleLeadVoltage(leadName, u, territoryId, pathologyMode, miStage, rhythmId, opts) {
    const o = opts || {};
    // Ventricular Fibrillation (chaotic high-frequency undulating baseline — Code 99 shockable!)
    if (rhythmId === 'vf_300') {
      const seed = (leadName.charCodeAt(0) + (leadName.charCodeAt(1) || 0)) * 0.7;
      const t = u * Math.PI * 2;
      return (
        Math.sin(t * 7 + seed) * 0.42
        + Math.sin(t * 13 + seed * 1.9) * 0.28
        + Math.cos(t * 21 - seed) * 0.16
      );
    }

    // Monomorphic Ventricular Tachycardia (wide bizarre QRS @ ~180 BPM)
    if (rhythmId === 'vt_180') {
      const baseVt = LEAD_BASE[leadName] || LEAD_BASE.II;
      const pol = (leadName === 'aVR' || leadName === 'V1') ? -1 : 1;
      const w = ((u * 2.2) % 1 + 1) % 1;
      const wideR = 1.25 * pol * gauss(w, 0.32, 0.085);
      const discordT = -0.58 * pol * gauss(w, 0.64, 0.11);
      return (wideR + discordT) * (0.75 + Math.abs(baseVt.r) * 0.25);
    }

    const base = LEAD_BASE[leadName] || LEAD_BASE.II;
    const eff = getLeadEffect(leadName, territoryId, pathologyMode, miStage);
    const rep = Math.max(0, Math.min(1, Number(o.pciReperfusion) || 0));
    const stMult = 1 - rep * 0.88; // Reperfusion resolves ST elevation after stent deployment!
    const isAfib = rhythmId === 'afib_115';
    const isPaced = Boolean(o.pacemakerActive);

    // P wave (or fine fibrillatory f-waves in AFib)
    let v = 0;
    if (isAfib) {
      v += Math.sin(u * Math.PI * 22) * 0.032 + Math.cos(u * Math.PI * 35) * 0.02;
    } else if (!isPaced) {
      v += base.p * gauss(u, 0.085, 0.025);
    }

    // Temporary Pacemaker vertical pacing spike right before QRS
    if (isPaced) {
      v += 1.35 * gauss(u, 0.195, 0.0028);
      v -= 0.45 * gauss(u, 0.201, 0.003);
    }

    // Q wave (physiological + pathological Q in Subacute / Chronic MI)
    const qAmp = base.q + eff.qDepth * (1 - rep * 0.45);
    const qWidth = eff.qDepth < -0.2 ? 0.0155 : 0.009;
    v += qAmp * gauss(u, 0.214, qWidth);

    // R wave (slightly wider LBBB-like QRS during RV apical pacing)
    const rAmp = base.r * eff.rScale;
    v += rAmp * gauss(u, 0.242, isPaced ? 0.024 : 0.012);

    // S wave (attenuated during severe acute STEMI tombstone so ST rises cleanly from R downstroke)
    const sAtten = (eff.stShift * stMult) > 0.25 ? 0.25 : 1.0;
    v += (base.s * sAtten) * gauss(u, isPaced ? 0.285 : 0.268, isPaced ? 0.024 : 0.0125);

    // ST segment elevation / depression + convex tombstone dome (attenuated by PCI reperfusion)
    if (eff.stShift !== 0) {
      const rise = 1 / (1 + Math.exp(-(u - 0.278) / 0.011));
      const fall = 1 / (1 + Math.exp((u - 0.495) / 0.024));
      v += (eff.stShift * stMult) * rise * fall;
      if (eff.stConvex !== 0) {
        v += (eff.stConvex * stMult) * gauss(u, 0.375, 0.068);
      }
    }

    // T wave (normal + hyperacute peaked T + ischemic/subacute T inversion)
    const tCenter = eff.tHyper > 0.2 ? 0.495 : 0.545;
    const tWidth = eff.tHyper > 0.2 ? 0.058 : 0.048;
    const tAmp = base.t + (eff.tShift + eff.tHyper) * stMult;
    v += tAmp * gauss(u, tCenter, tWidth);

    return v;
  }

  /**
   * Returns current electrical conduction stage info for a given cardiac phase u in [0, 1).
   */
  function getPhaseElectricalInfo(u, rhythmId) {
    if (rhythmId === 'vf_300') {
      return {
        code: 'VF!',
        node: 'VF',
        label: 'فیبریلاسیون بطنی (VF) — اورژانس کد ۹۹! نیاز به شوک فوری',
        color: '#f43f5e'
      };
    }
    if (rhythmId === 'vt_180') {
      return {
        code: 'VT!',
        node: 'VT',
        label: 'تاکی‌کاردی بطنی (VT 180) — کمپلکس QRS پهن و بحرانی',
        color: '#fb7185'
      };
    }
    const p = ((u % 1) + 1) % 1;
    if (p < 0.14) {
      return {
        code: 'P',
        node: 'SA',
        label: rhythmId === 'afib_115' ? 'موجک f — فیبریلاسیون دهلیزی' : 'موج P — گره سینوسی (SA) و دهلیزها',
        color: '#38bdf8'
      };
    }
    if (p < 0.205) {
      return {
        code: 'PR',
        node: 'AV',
        label: 'فاصله PR — تاخیر فیزیولوژیک گره AV',
        color: '#facc15'
      };
    }
    if (p < 0.305) {
      return {
        code: 'QRS',
        node: 'PURKINJE',
        label: 'کمپلکس QRS — باندل هیس تا فیبرهای پورکینژ',
        color: '#f43f5e'
      };
    }
    if (p < 0.475) {
      return {
        code: 'ST',
        node: 'PLATEAU',
        label: 'قطعه ST — فاز کفه (پنجره طلایی ایسکمی / STEMI)',
        color: '#fb923c'
      };
    }
    if (p < 0.68) {
      return {
        code: 'T',
        node: 'REPOL',
        label: 'موج T — رپولاریزاسیون بطنی',
        color: '#34d399'
      };
    }
    return {
      code: 'TP',
      node: 'DIASTOLE',
      label: 'دیاستول — پرشدن بطن‌ها و پرفیوژن کرونری',
      color: '#94a3b8'
    };
  }

  /**
   * High-DPI HTML5 Canvas 2D Live 12-Lead ECG Renderer
   */
  class TwelveLeadEcgRenderer {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas ? canvas.getContext('2d') : null;
      this.state = {
        territory: 'normal',
        pathology: 'normal',
        miStage: 'acute',
        rhythm: 'sinus_72',
        bpm: 72,
        phase: 0,
        compareNormal: true,
        quizBlind: false,
        pciReperfusion: 0,
        pacemakerActive: false
      };
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.cssW = 0;
      this.cssH = 0;
      this.resize();
    }

    setState(partial) {
      Object.assign(this.state, partial || {});
    }

    resize() {
      if (!this.canvas) return;
      const rect = this.canvas.getBoundingClientRect();
      const w = Math.max(260, Math.round(rect.width || this.canvas.parentElement?.clientWidth || 320));
      const h = Math.max(200, Math.round(rect.height || this.canvas.parentElement?.clientHeight || 260));
      if (w === this.cssW && h === this.cssH) return;
      this.cssW = w;
      this.cssH = h;
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
    }

    isLightTheme() {
      return document.documentElement.getAttribute('data-v41-theme') === 'pearl-light';
    }

    draw() {
      if (!this.ctx || !this.canvas) return;
      this.resize();
      const ctx = this.ctx;
      const w = this.cssW;
      const h = this.cssH;
      if (w < 40 || h < 40) return;

      ctx.save();
      ctx.scale(this.dpr, this.dpr);

      const light = this.isLightTheme();
      const st = this.state;
      const cols = w < 480 ? 2 : (w < 780 ? 3 : 4);
      const rows = Math.ceil(LEADS_ORDER.length / cols);

      // Millimeter ECG grid background
      ctx.fillStyle = light ? '#fff9f8' : '#08101c';
      ctx.fillRect(0, 0, w, h);

      // Fine 1mm grid + Bold 5mm grid
      const smallStep = Math.max(5, Math.min(9, Math.round(w / (cols * 26))));
      const bigStep = smallStep * 5;

      ctx.lineWidth = 0.6;
      ctx.strokeStyle = light ? 'rgba(239, 68, 68, 0.10)' : 'rgba(239, 68, 68, 0.08)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += smallStep) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y <= h; y += smallStep) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();

      ctx.lineWidth = 0.9;
      ctx.strokeStyle = light ? 'rgba(220, 38, 38, 0.22)' : 'rgba(239, 68, 68, 0.17)';
      ctx.beginPath();
      for (let x = 0; x <= w; x += bigStep) {
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, h);
      }
      for (let y = 0; y <= h; y += bigStep) {
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(w, y + 0.5);
      }
      ctx.stroke();

      const cellW = w / cols;
      const cellH = h / rows;

      // Number of cardiac beats shown per cell (~1.65 beats)
      const beatsPerCell = 1.65;
      const sweepPos = ((st.phase % 1) + 1) % 1;
      const sweepXNorm = (sweepPos * 0.88) + 0.06;

      for (let i = 0; i < LEADS_ORDER.length; i++) {
        const leadName = LEADS_ORDER[i];
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x0 = col * cellW;
        const y0 = row * cellH;
        const eff = getLeadEffect(leadName, st.territory, st.pathology, st.miStage);

        // Highlight cell border/tint based on involvement (hidden tags when quizBlind is active!)
        const showAlertHighlight = !st.quizBlind && eff.role !== 'normal';
        if (showAlertHighlight) {
          if (eff.role === 'direct' || eff.role === 'avr_lmca') {
            ctx.fillStyle = st.pathology === 'ischemia'
              ? (light ? 'rgba(245, 158, 11, 0.12)' : 'rgba(245, 158, 11, 0.13)')
              : (light ? 'rgba(239, 68, 68, 0.12)' : 'rgba(239, 68, 68, 0.15)');
          } else {
            ctx.fillStyle = light ? 'rgba(56, 189, 248, 0.10)' : 'rgba(56, 189, 248, 0.11)';
          }
          ctx.fillRect(x0 + 1, y0 + 1, cellW - 2, cellH - 2);
        }

        // Cell divider
        ctx.strokeStyle = showAlertHighlight
          ? (eff.role === 'reciprocal'
            ? 'rgba(56, 189, 248, 0.55)'
            : (st.pathology === 'ischemia' ? 'rgba(245, 158, 11, 0.65)' : 'rgba(244, 63, 94, 0.72)'))
          : (light ? 'rgba(15, 23, 42, 0.12)' : 'rgba(148, 163, 184, 0.16)');
        ctx.lineWidth = showAlertHighlight ? 1.4 : 0.75;
        ctx.strokeRect(x0 + 1, y0 + 1, cellW - 2, cellH - 2);

        const padX = 8;
        const traceW = Math.max(30, cellW - padX * 2);
        const baselineY = y0 + cellH * 0.58;
        const mvPx = Math.min(cellH * 0.25, 22);

        // Isoelectric baseline reference
        ctx.strokeStyle = light ? 'rgba(15, 23, 42, 0.08)' : 'rgba(148, 163, 184, 0.10)';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        ctx.moveTo(x0 + padX, baselineY);
        ctx.lineTo(x0 + padX + traceW, baselineY);
        ctx.stroke();

        // Optional Ghost Normal Baseline Waveform (Compare with Normal)
        if (st.compareNormal && !st.quizBlind && st.territory !== 'normal' && st.pathology !== 'normal' && eff.role !== 'normal') {
          ctx.save();
          ctx.strokeStyle = light ? 'rgba(100, 116, 139, 0.45)' : 'rgba(148, 163, 184, 0.40)';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          const steps = Math.max(48, Math.round(traceW / 2));
          for (let s = 0; s <= steps; s++) {
            const frac = s / steps;
            const u = ((frac * beatsPerCell) + 0.12) % 1;
            const mv = sampleLeadVoltage(leadName, u, 'normal', 'normal', 'acute', st.rhythm);
            const px = x0 + padX + frac * traceW;
            const py = baselineY - mv * mvPx;
            if (s === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Active Waveform Trace
        let traceColor = light ? '#047857' : '#34d399';
        if (!st.quizBlind && eff.role !== 'normal') {
          if (eff.role === 'reciprocal') traceColor = light ? '#0284c7' : '#38bdf8';
          else if (st.pathology === 'ischemia') traceColor = light ? '#d97706' : '#fbbf24';
          else traceColor = light ? '#dc2626' : '#fb7185';
        }

        const steps = Math.max(64, Math.round(traceW / 1.5));
        ctx.strokeStyle = traceColor;
        ctx.lineWidth = (!st.quizBlind && eff.role !== 'normal') ? 1.95 : 1.5;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.beginPath();
        let dotX = x0 + padX;
        let dotY = baselineY;
        for (let s = 0; s <= steps; s++) {
          const frac = s / steps;
          const u = ((frac * beatsPerCell) + 0.12) % 1;
          const mv = sampleLeadVoltage(leadName, u, st.territory, st.pathology, st.miStage, st.rhythm, {
            pciReperfusion: st.pciReperfusion,
            pacemakerActive: st.pacemakerActive
          });
          const px = x0 + padX + frac * traceW;
          const py = baselineY - mv * mvPx;
          if (s === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);

          // Live sweeping marker synced to cardiac phase u
          const targetFrac = (((st.phase - 0.12) % 1 + 1) % 1) / beatsPerCell;
          if (Math.abs(frac - targetFrac) < (1 / steps)) {
            dotX = px;
            dotY = py;
          }
        }
        ctx.stroke();

        // Live Phase Cursor Dot on the waveform
        ctx.fillStyle = traceColor;
        ctx.beginPath();
        ctx.arc(dotX, dotY, 2.7, 0, Math.PI * 2);
        ctx.fill();

        // Lead Name Label (top-left of cell, LTR)
        ctx.font = '700 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
        ctx.fillStyle = light ? '#0f172a' : '#f1f5f9';
        ctx.fillText(leadName, x0 + 6, y0 + 5);

        // Status tag (top-right of cell, RTL Persian) when not in Quiz Blind mode
        if (!st.quizBlind && eff.tag) {
          ctx.font = '700 9.5px "Vazirmatn", Tahoma, sans-serif';
          ctx.textAlign = 'right';
          ctx.fillStyle = traceColor;
          ctx.fillText(eff.tag, x0 + cellW - 6, y0 + 5);
        }
      }

      // Subtle vertical sweep beam across strip
      const beamX = sweepXNorm * w;
      const grad = ctx.createLinearGradient(beamX - 18, 0, beamX + 2, 0);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(1, light ? 'rgba(2, 132, 199, 0.07)' : 'rgba(56, 189, 248, 0.08)');
      ctx.fillStyle = grad;
      ctx.fillRect(beamX - 18, 0, 20, h);

      ctx.restore();
    }
  }

  window.V42Ecg = {
    version: '43',
    LEADS_ORDER,
    TERRITORY_CLINICAL,
    PATHOLOGY_MODES,
    MI_STAGES,
    QUIZ_CASES,
    getLeadEffect,
    sampleLeadVoltage,
    getPhaseElectricalInfo,
    TwelveLeadEcgRenderer
  };
})();

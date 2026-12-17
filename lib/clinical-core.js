/* ============================================================================
 * Cardiac Nursing System v39 — Pure Clinical Logic, QR Engine & Search Core
 * Dual-environment UMD module (Browser global window.CardiacCore + Node CJS)
 * ============================================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CardiacCore = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PERSIAN_DIGITS = {
    '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
    '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
    '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
    '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
  };

  function normFa(str) {
    return String(str == null ? '' : str)
      .replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGITS[ch] || ch)
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/[أإآ]/g, 'ا')
      .replace(/[\u200c\u200d\u200f\u200e\u0640]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeJsonParse(raw, fallback) {
    if (raw === null || raw === undefined || raw === '') return fallback;
    try {
      const parsed = JSON.parse(raw);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  // --------------------------------------------------------------------------
  // 1. Standard Royal College of Physicians NEWS2 Calculator
  // --------------------------------------------------------------------------
  function calculateNEWS2(v) {
    const raw = v || {};
    const ranges = {
      sbp: [1, 300],
      hr: [1, 300],
      rr: [1, 60],
      spo2: [1, 100],
      temp: [25, 45]
    };
    const numbers = {};
    const invalidFields = [];
    Object.keys(ranges).forEach((key) => {
      const value = raw[key];
      const text = value === null || value === undefined ? '' : String(value).trim();
      const number = Number(text);
      numbers[key] = number;
      if (!text || !Number.isFinite(number) || number < ranges[key][0] || number > ranges[key][1]) {
        invalidFields.push(key);
      }
    });
    const avpu = String(raw.avpu === null || raw.avpu === undefined ? '' : raw.avpu).trim().toUpperCase();
    if (!['A', 'C', 'V', 'P', 'U'].includes(avpu)) invalidFields.push('avpu');
    if (invalidFields.length) {
      return {
        valid: false,
        invalidFields,
        score: null,
        maxSingle: null,
        level: 'incomplete',
        labelFa: 'اطلاعات ناکافی یا نامعتبر',
        actionFa: 'برای محاسبه و ثبت NEWS2، همه علائم حیاتی را با مقادیر معتبر وارد کنید.',
        breakdown: []
      };
    }

    const sbp = numbers.sbp;
    const hr = numbers.hr;
    const rr = numbers.rr;
    const spo2 = numbers.spo2;
    const temp = numbers.temp;
    const onO2 = Boolean(v && v.o2);

    let score = 0;
    let maxSingle = 0;
    const breakdown = [];

    const addPts = (label, pts) => {
      if (pts > 0) {
        score += pts;
        if (pts > maxSingle) maxSingle = pts;
        breakdown.push({ label, pts });
      }
    };

    if (Number.isFinite(rr) && rr > 0) {
      let p = 0;
      if (rr <= 8 || rr >= 25) p = 3;
      else if (rr >= 21) p = 2;
      else if (rr <= 11) p = 1;
      addPts('تنفس (RR)', p);
    }

    if (Number.isFinite(spo2) && spo2 > 0) {
      let p = 0;
      if (spo2 <= 91) p = 3;
      else if (spo2 <= 93) p = 2;
      else if (spo2 <= 95) p = 1;
      addPts('اکسیژن (SpO2)', p);
    }

    if (onO2) addPts('اکسیژن کمکی', 2);

    if (Number.isFinite(sbp) && sbp > 0) {
      let p = 0;
      if (sbp <= 90 || sbp >= 220) p = 3;
      else if (sbp <= 100) p = 2;
      else if (sbp <= 110) p = 1;
      addPts('فشار سیستولیک (SBP)', p);
    }

    if (Number.isFinite(hr) && hr > 0) {
      let p = 0;
      if (hr <= 40 || hr >= 131) p = 3;
      else if (hr >= 111) p = 2;
      else if (hr <= 50 || hr >= 91) p = 1;
      addPts('ضربان قلب (HR)', p);
    }

    if (avpu !== 'A') addPts('سطح هوشیاری (CVPU)', 3);

    if (Number.isFinite(temp) && temp > 0) {
      let p = 0;
      if (temp <= 35.0) p = 3;
      else if (temp >= 39.1) p = 2;
      else if (temp <= 36.0 || temp >= 38.1) p = 1;
      addPts('دما (Temp)', p);
    }

    let level = 'ok';
    let labelFa = 'پایدار (ریسک پایین)';
    let actionFa = 'پایش روتین بخش قلب هر ۴ تا ۶ ساعت';

    if (score >= 7) {
      level = 'crit';
      labelFa = 'بحرانی (ریسک بسیار بالا)';
      actionFa = 'اطلاع فوری به پزشک کشیک، مانیتورینگ مداوم ECG/BP و آمادگی اقدام اورژانسی';
    } else if (score >= 5 || maxSingle >= 3) {
      level = 'watch';
      labelFa = 'نیازمند پایش فوری (ریسک متوسط)';
      actionFa = 'ارزیابی بالینی فوری توسط پزشک/سرپرستار و کنترل علائم حیاتی هر ۱ ساعت';
    } else if (score >= 1) {
      level = 'ok';
      labelFa = 'ریسک پایین — پایش منظم';
      actionFa = 'کنترل علائم حیاتی و ثبت روند تغییرات در شیفت';
    }

    return { valid: true, invalidFields: [], score, maxSingle, level, labelFa, actionFa, breakdown };
  }

  // --------------------------------------------------------------------------
  // 2. Comprehensive Cardiac Drug Safety & Y-Site Interaction Engine
  // --------------------------------------------------------------------------
  const CARDIAC_INTERACTION_RULES = [
    {
      id: 'heparin_amiodarone',
      category: 'Y-Site',
      lv: 'crit',
      a: /heparin|هپارین/i,
      b: /amiodarone|آمیودارون|cordarone|کوردارون/i,
      title: 'ناسازگاری سرمی هپارین + آمیودارون',
      msg: 'رسوب فوری در لاین مشترک (Y-Site) — تزریق حتماً از دو رگ/لومن مجزا انجام شود.'
    },
    {
      id: 'heparin_inotropes_abx',
      category: 'Y-Site',
      lv: 'crit',
      a: /heparin|هپارین/i,
      b: /dobutamine|دوبوتامین|vancomycin|ونکومایسین|gentamicin|جنتامایسین|haloperidol|هالوپریدول/i,
      title: 'ناسازگاری سرمی هپارین با اینوتروپ/آنتی‌بیوتیک',
      msg: 'هپارین با دوبوتامین، ونکومایسین و جنتامایسین در یک لاین ناسازگار است؛ لاین جداگانه یا فلاش کامل با N/S لازم است.'
    },
    {
      id: 'ceftriaxone_calcium',
      category: 'Y-Site',
      lv: 'crit',
      a: /ceftriaxone|سفتریاکسون/i,
      b: /ringer|رینگر|calcium|کلسیم|hartmann|هارتمن/i,
      title: 'خطر رسوب کشنده سفتریاکسون + کلسیم/رینگر',
      msg: 'هرگز سفتریاکسون هم‌زمان با رینگر یا محلول‌های حاوی کلسیم از یک ست یا لاین تزریق نشود.'
    },
    {
      id: 'bicarb_catecholamines',
      category: 'Y-Site',
      lv: 'crit',
      a: /bicarb|بی[‌\s]?کربنات|nahco3/i,
      b: /calcium|کلسیم|epinephrine|اپی[‌\s]?نفرین|norepi|نوراپی|dopamine|دوپامین|dobutamine|دوبوتامین|amiodarone|آمیودارون/i,
      title: 'ناسازگاری شیمیایی بی‌کربنات سدیم',
      msg: 'بی‌کربنات سدیم کاتکول‌آمین‌ها را غیرفعال و با کلسیم رسوب ایجاد می‌کند؛ لاین اختصاصی الزامی است.'
    },
    {
      id: 'furosemide_ysite',
      category: 'Y-Site',
      lv: 'warn',
      a: /lasix|furosemide|لازیکس|فوروزماید/i,
      b: /amiodarone|آمیودارون|dobutamine|دوبوتامین|dopamine|دوپامین|pantozol|pantoprazole|پنتوپرازول|midazolam|میدازولام/i,
      title: 'ناسازگاری لاین فوروزماید (لازیکس)',
      msg: 'فوروزماید در لاین مشترک با آمیودارون، اینوتروپ‌ها، پنتوپرازول و میدازولام کدورت/رسوب می‌دهد.'
    },
    {
      id: 'nitrate_pde5',
      category: 'همودینامیک',
      lv: 'crit',
      a: /\btng\b|nitroglycerin|نیتروگلیسیرین|isosorbide|ایزوسورباید|nitrocantin|نیتروکانتین/i,
      b: /sildenafil|سیلدنافیل|tadalafil|تادالافیل|vardenafil|واردنفیل/i,
      title: 'منع مصرف مطلق نیترات + مهارکننده PDE5',
      msg: 'خطر افت فشار خون شدید، شوک و کلاپس همودینامیک مقاوم — از تجویز هم‌زمان اکیداً خودداری و به پزشک اطلاع دهید.'
    },
    {
      id: 'qtc_prolongation',
      category: 'آریتمی / QTc',
      lv: 'crit',
      a: /amiodarone|آمیودارون|sotalol|سوتالول/i,
      b: /ondansetron|اندانسترون|haloperidol|هالوپریدول|azithromycin|آزیترومایسین|levofloxacin|لووفلوکساسین|cipro|سیپروفلوکساسین|methadone|متادون/i,
      title: 'خطر طولانی شدن QTc و Torsades de Pointes',
      msg: 'پایش مداوم ECG، محاسبه روزانه QTc و حفظ K+ > 4.0 و Mg2+ > 2.0 الزامی است.'
    },
    {
      id: 'bleeding_combo',
      category: 'خونریزی',
      lv: 'warn',
      a: /heparin|هپارین|clexane|enoxaparin|انوکساپارین|warfarin|وارفارین|apixaban|آپیکسابان|rivaroxaban|ریواروکسابان|dabigatran/i,
      b: /plavix|clopidogrel|کلوپیدوگرل|\basa\b|aspirin|آسپرین|ticagrelor|تیکاگرلور|ketorolac|کتورولاک|diclofenac|دیکلوفناک|ibuprofen|ایبوپروفن/i,
      title: 'خطر تجمعی خونریزی (ضدانعقاد + ضدپلاکت/NSAID)',
      msg: 'پایش Hb/Hct، علائم خونریزی گوارشی/مغزی، هماتوم محل رگ/آنژیو و اطمینان از پوشش محافظ معده (PPI).'
    },
    {
      id: 'hyperkalemia_combo',
      category: 'الکترولیت',
      lv: 'warn',
      a: /spironolactone|اسپیرونولاکتون|eplerenone|اپلرنون|captopril|کاپتوپریل|losartan|لوزارتان|enalapril|انالاپریل|valsartan|والسارتان|sacubitril|entresto|انترستو/i,
      b: /\bkcl\b|potassium|پتاسیم|co-?trimoxazole|کوتریموکسازول/i,
      title: 'خطر هایپرکالمی',
      msg: 'کنترل سریال پتاسیم سرم، عملکرد کلیه (Cr/GFR) و پایش موج T در نوار قلب.'
    },
    {
      id: 'digoxin_toxicity',
      category: 'مسمومیت دارویی',
      lv: 'warn',
      a: /digoxin|دیگوکسین/i,
      b: /amiodarone|آمیودارون|verapamil|وراپامیل|diltiazem|دیلتیازم|lasix|furosemide|لازیکس|فوروزماید/i,
      title: 'خطر مسمومیت دیگوکسین',
      msg: 'آمیودارون/وراپامیل سطح سرمی دیگوکسین را افزایش می‌دهند و هیپوکالمی ناشی از لازیکس مسمومیت را تشدید می‌کند؛ چک HR و K+ قبل از دوز.'
    },
    {
      id: 'bradycardia_avblock',
      category: 'هدایت قلبی',
      lv: 'crit',
      a: /metoprolol|متوپرولول|bisoprolol|بیزوپرولول|carvedilol|کارودیلول|atenolol|آتنولول|propranolol|پروپرانولول/i,
      b: /verapamil|وراپامیل|diltiazem|دیلتیازم|ivabradine|ایوابرادین/i,
      title: 'خطر برادی‌کاردی شدید و بلوک AV',
      msg: 'ترکیب بتابلوکر با مهارکننده کانال کلسیم غیر‌دی‌هیدروپیریدین (وراپامیل/دیلتیازم)؛ کنترل دقیق HR، فاصله PR و فشار خون.'
    },
    {
      id: 'clopidogrel_omeprazole',
      category: 'اثربخشی دارو',
      lv: 'warn',
      a: /plavix|clopidogrel|کلوپیدوگرل/i,
      b: /omeprazole|امپرازول|esomeprazole|اس[‌\s]?امپرازول/i,
      title: 'کاهش اثر ضدپلاکتی کلوپیدوگرل با امپرازول',
      msg: 'امپرازول فعال‌سازی CYP2C19 کلوپیدوگرل را مهار می‌کند؛ در صورت نیاز به PPI، پنتوپرازول (پنتوزول) ارجح است.'
    },
    {
      id: 'contrast_metformin',
      category: 'کلیوی / آنژیو',
      lv: 'warn',
      a: /metformin|متفورمین/i,
      b: /contrast|حاجب|angio|آنژیو|pci|کت[‌\s]?لب/i,
      title: 'هشدار متفورمین و ماده حاجب آنژیوگرافی',
      msg: 'بررسی Cr/eGFR، هیدراتاسیون کافی و پیگیری دستور قطع موقت متفورمین تا ۴۸ ساعت پس از ماده حاجب برای پیشگیری از اسیدوز لاکتیک.'
    }
  ];

  function checkDrugInteractions(input) {
    const text = Array.isArray(input) ? input.filter(Boolean).join(' , ') : String(input || '');
    if (!text.trim()) return [];
    const normalized = text.replace(/ي/g, 'ی').replace(/ك/g, 'ک');
    const hits = [];
    for (let i = 0; i < CARDIAC_INTERACTION_RULES.length; i++) {
      const rule = CARDIAC_INTERACTION_RULES[i];
      if (rule.a.test(normalized) && rule.b.test(normalized)) {
        hits.push({
          id: rule.id,
          category: rule.category,
          lv: rule.lv,
          title: rule.title,
          msg: rule.msg
        });
      }
    }
    hits.sort((x, y) => (x.lv === 'crit' ? 0 : 1) - (y.lv === 'crit' ? 0 : 1));
    return hits;
  }

  // --------------------------------------------------------------------------
  // 3. Drift-Proof Timestamp Countdown Helpers
  // --------------------------------------------------------------------------
  function computeRemainingMs(dueMs, nowMs) {
    const now = typeof nowMs === 'number' ? nowMs : Date.now();
    const due = Number(dueMs);
    if (!Number.isFinite(due)) return 0;
    return due - now;
  }

  function formatCountdown(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '00:00';
    const totalSec = Math.floor(ms / 1000);
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    const pad = (n) => (n < 10 ? '0' + n : String(n));
    return h > 0 ? (pad(h) + ':' + pad(m) + ':' + pad(s)) : (pad(m) + ':' + pad(s));
  }

  // --------------------------------------------------------------------------
  // 4. Compact Shift Handover Encoder / Decoder (QR & Offline Code)
  // --------------------------------------------------------------------------
  function utf8ToBase64Url(str) {
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(str, 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function base64UrlToUtf8(b64u) {
    const padLen = (4 - (b64u.length % 4)) % 4;
    const b64 = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat(padLen);
    if (typeof Buffer !== 'undefined') {
      return Buffer.from(b64, 'base64').toString('utf8');
    }
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  function sanitizePlainStr(v, maxLen) {
    return String(v == null ? '' : v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen || 240);
  }

  function encodeShiftTransfer(payload) {
    const src = payload && typeof payload === 'object' ? payload : {};
    const compact = {
      v: 39,
      t: Date.now(),
      s: sanitizePlainStr(src.shift || '', 20),
      d: sanitizePlainStr(src.date || '', 40),
      tot: Math.max(0, Math.min(500, parseInt(src.total, 10) || 0)),
      dis: Math.max(0, Math.min(500, parseInt(src.discharge, 10) || 0)),
      ch: sanitizePlainStr(src.challenges || '', 400),
      beds: (Array.isArray(src.beds) ? src.beds.slice(0, 24) : []).map((b) => ({
        no: sanitizePlainStr(b && b.no, 16),
        name: sanitizePlainStr(b && b.name, 60),
        st: ['ok', 'watch', 'crit'].includes(b && b.st) ? b.st : 'ok',
        pump: sanitizePlainStr(b && b.pump, 80),
        npo: Boolean(b && b.npo),
        n2: Number.isFinite(Number(b && b.news2)) ? Number(b.news2) : null
      })).filter((b) => b.no || b.name)
    };
    return 'CW39:' + utf8ToBase64Url(JSON.stringify(compact));
  }

  function decodeShiftTransfer(raw) {
    const str = String(raw || '').trim();
    if (!str) return { ok: false, error: 'کد انتقال خالی است.' };
    if (str.length > 24000) return { ok: false, error: 'حجم بسته انتقال بیش از حد مجاز است.' };
    const idx = str.indexOf('CW39:');
    if (idx === -1) return { ok: false, error: 'فرمت کد تحویل شیفت (CW39) معتبر نیست.' };
    const token = str.slice(idx + 5).split(/\s+/)[0];
    if (!/^[A-Za-z0-9\-_]+$/.test(token)) return { ok: false, error: 'کاراکترهای کد انتقال نامعتبر هستند.' };
    try {
      const parsed = JSON.parse(base64UrlToUtf8(token));
      if (!parsed || typeof parsed !== 'object' || parsed.v !== 39) {
        return { ok: false, error: 'نسخه بسته انتقال پشتیبانی نمی‌شود.' };
      }
      const beds = (Array.isArray(parsed.beds) ? parsed.beds.slice(0, 24) : []).map((b) => ({
        no: sanitizePlainStr(b && b.no, 16),
        name: sanitizePlainStr(b && b.name, 60),
        st: ['ok', 'watch', 'crit'].includes(b && b.st) ? b.st : 'ok',
        pump: sanitizePlainStr(b && b.pump, 80),
        npo: Boolean(b && b.npo),
        news2: b && b.n2 != null && Number.isFinite(Number(b.n2)) ? Number(b.n2) : null,
        ivAt: Date.now()
      })).filter((b) => b.no || b.name);

      return {
        ok: true,
        data: {
          version: 39,
          createdAt: Number(parsed.t) || Date.now(),
          shift: sanitizePlainStr(parsed.s, 20),
          date: sanitizePlainStr(parsed.d, 40),
          total: Math.max(0, Math.min(500, parseInt(parsed.tot, 10) || 0)),
          discharge: Math.max(0, Math.min(500, parseInt(parsed.dis, 10) || 0)),
          challenges: sanitizePlainStr(parsed.ch, 400),
          beds
        }
      };
    } catch (e) {
      return { ok: false, error: 'امکان رمزگشایی بسته تحویل شیفت وجود نداشت.' };
    }
  }

  // --------------------------------------------------------------------------
  // 5. Pure-JS Offline QR Matrix Encoder (ISO 18004 Byte Mode, ECC-L, v1..10)
  // --------------------------------------------------------------------------
  const QR_CAPACITY_L = [0, 17, 32, 53, 78, 106, 134, 154, 192, 230, 271, 321, 367, 425, 458, 520, 586];
  const QR_TOTAL_CW   = [0, 26, 44, 70, 100, 134, 172, 196, 242, 292, 346, 404, 466, 532, 581, 655, 733];
  const QR_ECC_PER_BLK= [0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24];
  const QR_NUM_BLOCKS = [0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6];
  const QR_ALIGN_POS  = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50],
    [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66],
    [6, 26, 48, 70], [6, 26, 50, 74]
  ];

  const GF_EXP = new Uint8Array(512);
  const GF_LOG = new Uint8Array(256);
  (function initGF() {
    let x = 1;
    for (let i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  function rsGeneratorPoly(degree) {
    let poly = [1];
    for (let i = 0; i < degree; i++) {
      const next = new Array(poly.length + 1).fill(0);
      const factor = GF_EXP[i];
      for (let j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], factor);
      }
      poly = next;
    }
    return poly;
  }

  function rsRemainder(data, eccLen) {
    const gen = rsGeneratorPoly(eccLen);
    const rem = new Uint8Array(eccLen);
    for (let i = 0; i < data.length; i++) {
      const factor = data[i] ^ rem[0];
      for (let j = 0; j < eccLen - 1; j++) rem[j] = rem[j + 1] ^ gfMul(gen[j + 1], factor);
      rem[eccLen - 1] = gfMul(gen[eccLen], factor);
    }
    return rem;
  }

  function generateQrMatrix(text) {
    const str = String(text || '');
    const bytes = typeof Buffer !== 'undefined'
      ? Array.from(Buffer.from(str, 'utf8'))
      : Array.from(new TextEncoder().encode(str));

    let ver = 1;
    while (ver < QR_CAPACITY_L.length && bytes.length > QR_CAPACITY_L[ver]) ver++;
    if (ver >= QR_CAPACITY_L.length) return null;

    const totalCw = QR_TOTAL_CW[ver];
    const eccPerBlk = QR_ECC_PER_BLK[ver];
    const numBlocks = QR_NUM_BLOCKS[ver];
    const dataCwCount = totalCw - eccPerBlk * numBlocks;

    // Bit stream: Byte mode (0100) + length (8 or 16 bits) + data + terminator + pad
    const bits = [];
    const pushBits = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);
    };
    pushBits(0b0100, 4);
    pushBits(bytes.length, ver <= 9 ? 8 : 16);
    for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
    const maxBits = dataCwCount * 8;
    for (let i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);

    const dataCw = [];
    for (let i = 0; i < bits.length; i += 8) {
      let b = 0;
      for (let j = 0; j < 8; j++) b = (b << 1) | bits[i + j];
      dataCw.push(b);
    }
    const padBytes = [0xec, 0x11];
    let padIdx = 0;
    while (dataCw.length < dataCwCount) {
      dataCw.push(padBytes[padIdx % 2]);
      padIdx++;
    }

    // Split into blocks & interleave
    const shortBlockLen = Math.floor(dataCwCount / numBlocks);
    const numLongBlocks = dataCwCount % numBlocks;
    const numShortBlocks = numBlocks - numLongBlocks;
    const dataBlocks = [];
    const eccBlocks = [];
    let offset = 0;
    for (let b = 0; b < numBlocks; b++) {
      const len = shortBlockLen + (b >= numShortBlocks ? 1 : 0);
      const blk = dataCw.slice(offset, offset + len);
      offset += len;
      dataBlocks.push(blk);
      eccBlocks.push(rsRemainder(blk, eccPerBlk));
    }

    const codewords = [];
    const maxDataLen = shortBlockLen + (numLongBlocks > 0 ? 1 : 0);
    for (let i = 0; i < maxDataLen; i++) {
      for (let b = 0; b < numBlocks; b++) {
        if (i < dataBlocks[b].length) codewords.push(dataBlocks[b][i]);
      }
    }
    for (let i = 0; i < eccPerBlk; i++) {
      for (let b = 0; b < numBlocks; b++) codewords.push(eccBlocks[b][i]);
    }

    const size = ver * 4 + 17;
    const grid = Array.from({ length: size }, () => new Uint8Array(size));
    const isFunc = Array.from({ length: size }, () => new Uint8Array(size));

    const setFunc = (r, c, dark) => {
      if (r < 0 || r >= size || c < 0 || c >= size) return;
      grid[r][c] = dark ? 1 : 0;
      isFunc[r][c] = 1;
    };

    const drawFinder = (r0, c0) => {
      for (let dr = -1; dr <= 7; dr++) {
        for (let dc = -1; dc <= 7; dc++) {
          const r = r0 + dr, c = c0 + dc;
          if (r < 0 || r >= size || c < 0 || c >= size) continue;
          const dist = Math.max(Math.abs(dr - 3), Math.abs(dc - 3));
          setFunc(r, c, dist !== 2 && dist !== 4);
        }
      }
    };

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Timing patterns
    for (let i = 0; i < size; i++) {
      if (!isFunc[6][i]) setFunc(6, i, i % 2 === 0);
      if (!isFunc[i][6]) setFunc(i, 6, i % 2 === 0);
    }

    // Alignment patterns
    const pos = QR_ALIGN_POS[ver];
    for (let i = 0; i < pos.length; i++) {
      for (let j = 0; j < pos.length; j++) {
        const cr = pos[i], cc = pos[j];
        if (isFunc[cr][cc]) continue;
        for (let dr = -2; dr <= 2; dr++) {
          for (let dc = -2; dc <= 2; dc++) {
            const dist = Math.max(Math.abs(dr), Math.abs(dc));
            setFunc(cr + dr, cc + dc, dist !== 1);
          }
        }
      }
    }

    // Reserve format areas + dark module
    for (let i = 0; i < 9; i++) {
      if (!isFunc[8][i]) setFunc(8, i, false);
      if (!isFunc[i][8]) setFunc(i, 8, false);
    }
    for (let i = 0; i < 8; i++) {
      setFunc(8, size - 1 - i, false);
      setFunc(size - 1 - i, 8, false);
    }
    setFunc(size - 8, 8, true);

    // Version info for ver >= 7
    if (ver >= 7) {
      let rem = ver;
      for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1f25);
      const vBits = (ver << 12) | rem;
      for (let i = 0; i < 18; i++) {
        const bit = ((vBits >> i) & 1) === 1;
        const a = size - 11 + (i % 3);
        const b = Math.floor(i / 3);
        setFunc(a, b, bit);
        setFunc(b, a, bit);
      }
    }

    // Place data bits with Mask 0 ((r + c) % 2 === 0)
    let bitIdx = 0;
    const totalBits = codewords.length * 8;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const c = right - j;
          const upward = ((right + 1) & 2) === 0;
          const r = upward ? (size - 1 - vert) : vert;
          if (!isFunc[r][c]) {
            let bit = false;
            if (bitIdx < totalBits) {
              bit = ((codewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1) === 1;
              bitIdx++;
            }
            const mask = ((r + c) % 2) === 0;
            grid[r][c] = (bit !== mask) ? 1 : 0;
          }
        }
      }
    }

    // Write format info for ECC-L (01) + Mask 0 (000) => data = 0b01000 = 8
    const fmtData = 0b01000;
    let rem = fmtData;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
    const fmtBits = ((fmtData << 10) | rem) ^ 0x5412;

    for (let i = 0; i <= 5; i++) setFunc(8, i, ((fmtBits >> i) & 1) === 1);
    setFunc(8, 7, ((fmtBits >> 6) & 1) === 1);
    setFunc(8, 8, ((fmtBits >> 7) & 1) === 1);
    setFunc(7, 8, ((fmtBits >> 8) & 1) === 1);
    for (let i = 9; i < 15; i++) setFunc(14 - i, 8, ((fmtBits >> i) & 1) === 1);

    for (let i = 0; i < 8; i++) setFunc(size - 1 - i, 8, ((fmtBits >> i) & 1) === 1);
    for (let i = 8; i < 15; i++) setFunc(8, size - 15 + i, ((fmtBits >> i) & 1) === 1);

    return { version: ver, size, grid };
  }

  function qrToSvg(text, pxSize) {
    const qr = generateQrMatrix(text);
    if (!qr) return '';
    const quiet = 4;
    const dim = qr.size + quiet * 2;
    const paths = [];
    for (let r = 0; r < qr.size; r++) {
      for (let c = 0; c < qr.size; c++) {
        if (qr.grid[r][c]) {
          paths.push('M' + (c + quiet) + ',' + (r + quiet) + 'h1v1h-1z');
        }
      }
    }
    const sz = pxSize || 220;
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim + '" width="' + sz + '" height="' + sz + '" shape-rendering="crispEdges" role="img" aria-label="کد QR تحویل شیفت">'
      + '<rect width="' + dim + '" height="' + dim + '" fill="#ffffff"/>'
      + '<path d="' + paths.join('') + '" fill="#090d16"/>'
      + '</svg>';
  }

  // --------------------------------------------------------------------------
  // 6. Global Clinical Search Engine (Persian-normalized)
  // --------------------------------------------------------------------------
  function searchClinicalItems(items, query, limit) {
    const arr = Array.isArray(items) ? items : [];
    const max = limit || 24;
    const q = normFa(query);
    if (!q) return arr.slice(0, max);

    const tokens = q.split(' ').filter(Boolean);
    const scored = [];
    for (let i = 0; i < arr.length; i++) {
      const it = arr[i];
      const titleN = normFa(it.title);
      const subN = normFa(it.subtitle || '');
      const kwN = normFa(it.keywords || '');
      const hay = titleN + ' ' + subN + ' ' + kwN;
      let allMatch = true;
      for (let t = 0; t < tokens.length; t++) {
        if (hay.indexOf(tokens[t]) === -1) {
          allMatch = false;
          break;
        }
      }
      if (!allMatch) continue;
      let rank = 3;
      if (titleN.startsWith(q)) rank = 0;
      else if (titleN.indexOf(q) !== -1) rank = 1;
      else if (subN.indexOf(q) !== -1) rank = 2;
      scored.push({ item: it, rank });
    }
    scored.sort((a, b) => a.rank - b.rank);
    return scored.slice(0, max).map((x) => x.item);
  }

  // --------------------------------------------------------------------------
  // 7. Backup Payload Validator
  // --------------------------------------------------------------------------
  function validateBackupPayload(data) {
    if (Array.isArray(data)) {
      return { ok: true, kind: 'reports-array', count: data.length };
    }
    if (!data || typeof data !== 'object') {
      return { ok: false, error: 'ساختار فایل پشتیبان نامعتبر است.' };
    }
    const knownKeys = [
      'reports', 'doctors', 'his', 'staff', 'repActiveChart', 'repChartsLib',
      'customMeds', 'v37Beds', 'v37Radar', 'v37News2', 'v37LabHist', 'interpretHistory'
    ];
    const hasKnown = knownKeys.some((k) => Object.prototype.hasOwnProperty.call(data, k));
    if (!hasKnown) {
      return { ok: false, error: 'هیچ بخش معتبری از داده‌های سامانه در این فایل یافت نشد.' };
    }
    return {
      ok: true,
      kind: 'full-backup',
      version: data.version || 20,
      reportCount: Array.isArray(data.reports) ? data.reports.length : 0,
      bedCount: Array.isArray(data.v37Beds) ? data.v37Beds.length : 0
    };
  }

  // --------------------------------------------------------------------------
  // 8. Bedside CCU Infusion Pump Converter (mcg/kg/min, mcg/min, mg/min <-> ml/hr)
  // --------------------------------------------------------------------------
  function calcInfusionRate(params) {
    const p = params || {};
    const drugMg = Number(p.drugMg);
    const volumeMl = Number(p.volumeMl);
    const weightKg = Number(p.weightKg) || 70;
    const unit = String(p.unit || 'mcg/kg/min'); // 'mcg/kg/min' | 'mcg/min' | 'mg/min'
    const mode = String(p.mode || 'doseToMl');   // 'doseToMl' | 'mlToDose'
    const value = Number(p.value);

    if (!(drugMg > 0) || !(volumeMl > 0) || !(value >= 0) || Number.isNaN(value)) {
      return { ok: false, error: 'مقادیر دارو، حجم سرم و دوز باید اعداد معتبر باشند.' };
    }
    const concMgPerMl = drugMg / volumeMl;
    const concMcgPerMl = concMgPerMl * 1000;

    let mlPerHr = 0;
    let dose = 0;
    if (mode === 'doseToMl') {
      dose = value;
      if (unit === 'mcg/kg/min') mlPerHr = (dose * weightKg * 60) / concMcgPerMl;
      else if (unit === 'mcg/min') mlPerHr = (dose * 60) / concMcgPerMl;
      else if (unit === 'mg/min') mlPerHr = (dose * 60) / concMgPerMl;
      else return { ok: false, error: 'واحد دوز نامعتبر است.' };
    } else {
      mlPerHr = value;
      if (unit === 'mcg/kg/min') dose = (mlPerHr * concMcgPerMl) / (weightKg * 60);
      else if (unit === 'mcg/min') dose = (mlPerHr * concMcgPerMl) / 60;
      else if (unit === 'mg/min') dose = (mlPerHr * concMgPerMl) / 60;
      else return { ok: false, error: 'واحد دوز نامعتبر است.' };
    }

    return {
      ok: true,
      concMgPerMl: Number(concMgPerMl.toFixed(3)),
      concMcgPerMl: Number(concMcgPerMl.toFixed(1)),
      mlPerHr: Number(mlPerHr.toFixed(2)),
      dose: Number(dose.toFixed(3)),
      unit
    };
  }

  // --------------------------------------------------------------------------
  // 9. Instant Offline ABG + Winter's Compensation + Anion Gap Interpreter
  // --------------------------------------------------------------------------
  function interpretABGOffline(input) {
    const v = input || {};
    const ph = Number(v.ph);
    const pco2 = Number(v.pco2);
    const hco3 = Number(v.hco3);
    const na = v.na !== undefined && v.na !== '' && v.na !== null ? Number(v.na) : null;
    const cl = v.cl !== undefined && v.cl !== '' && v.cl !== null ? Number(v.cl) : null;

    if (!(ph > 6.5 && ph < 8.0) || !(pco2 > 5 && pco2 < 160) || !(hco3 > 2 && hco3 < 65)) {
      return { ok: false, error: 'مقادیر pH، PaCO2 و HCO3 را در محدوده فیزیولوژیک وارد کنید.' };
    }

    let primary = 'طبیعی (Normal Acid-Base)';
    let level = 'ok';
    let compensation = 'تعادل اسید و باز در محدوده نرمال است.';
    const alerts = [];

    if (ph < 7.35) {
      level = ph < 7.20 ? 'crit' : 'warn';
      if (hco3 < 22 && pco2 > 45) {
        primary = 'اسیدوز مختلط متابولیک و تنفسی (Mixed Acidosis)';
        compensation = 'هر دو محور تنفسی و متابولیک دچار اسیدوز هستند — پایش فوری راه هوایی و همودینامیک.';
      } else if (hco3 < 22) {
        primary = 'اسیدوز متابولیک (Metabolic Acidosis)';
        const winterLow = Number((1.5 * hco3 + 8 - 2).toFixed(1));
        const winterHigh = Number((1.5 * hco3 + 8 + 2).toFixed(1));
        if (pco2 >= winterLow && pco2 <= winterHigh) {
          compensation = `جبران تنفسی مناسب طبق فرمول Winter (PaCO2 مورد انتظار: ${winterLow}–${winterHigh}).`;
        } else if (pco2 > winterHigh) {
          compensation = `جبران تنفسی ناکافی / اسیدوز تنفسی همراه (PaCO2 مورد انتظار: ${winterLow}–${winterHigh}).`;
        } else {
          compensation = `آلکالوز تنفسی همراه (PaCO2 مورد انتظار: ${winterLow}–${winterHigh}).`;
        }
      } else if (pco2 > 45) {
        primary = 'اسیدوز تنفسی (Respiratory Acidosis)';
        compensation = hco3 > 26
          ? 'دارای جبران متابولیک (مزمن یا حاد روی مزمن).'
          : 'حاد و بدون جبران متابولیک قابل‌توجه — بررسی هیپوونتیلاسیون و سطح هوشیاری.';
      } else {
        primary = 'اسیدمی مرزی';
      }
    } else if (ph > 7.45) {
      level = ph > 7.55 ? 'crit' : 'warn';
      if (hco3 > 26 && pco2 < 35) {
        primary = 'آلکالوز مختلط متابولیک و تنفسی (Mixed Alkalosis)';
        compensation = 'خطر آریتمی و هیپوکالمی — بررسی پتاسیم و دیورتیک‌ها.';
      } else if (hco3 > 26) {
        primary = 'آلکالوز متابولیک (Metabolic Alkalosis)';
        compensation = pco2 > 45 ? 'همراه با جبران تنفسی.' : 'بررسی دیورتیک‌های لوپ (لازیکس)، استفراغ و کمبود K+/Cl-.';
      } else if (pco2 < 35) {
        primary = 'آلکالوز تنفسی (Respiratory Alkalosis)';
        compensation = hco3 < 22 ? 'دارای جبران متابولیک.' : 'حاد — بررسی هیپوکسی، درد، اضطراب یا آمبولی ریه.';
      } else {
        primary = 'آلکالمی مرزی';
      }
    } else if (pco2 < 35 || pco2 > 45 || hco3 < 22 || hco3 > 26) {
      level = 'warn';
      primary = 'اختلال جبران‌شده یا مختلط (pH نرمال با PaCO2/HCO3 غیرنرمال)';
      compensation = 'احتمال جبران کامل یا دو اختلال متضاد هم‌زمان وجود دارد.';
    }

    let anionGap = null;
    if (na !== null && cl !== null && !Number.isNaN(na) && !Number.isNaN(cl)) {
      anionGap = Number((na - (cl + hco3)).toFixed(1));
      if (anionGap > 12) {
        alerts.push(`شکاف آنیونی بالا (AG = ${anionGap}) — بررسی لاکتات، شوک کاردیوژنیک، DKA یا نارسایی کلیه.`);
        if (level === 'ok') level = 'warn';
      }
    }
    if (ph < 7.20 || ph > 7.55) alerts.push('مقدار pH در محدوده بحرانی است — اطلاع فوری به پزشک کشیک.');
    if (pco2 > 60) alerts.push('هایپرکاپنی شدید (PaCO2 > 60) — ارزیابی نیاز به NIV/انتوباسیون.');

    return { ok: true, primary, level, compensation, anionGap, alerts };
  }

  // --------------------------------------------------------------------------
  // 10. Nursing Chart Completeness Auditor
  // --------------------------------------------------------------------------
  function evaluateChartCompleteness(snapshot) {
    const s = snapshot || {};
    const checks = [
      { key: 'patient', label: 'مشخصات بیمار و تخت', ok: Boolean(String(s.patientName || '').trim()) },
      { key: 'vitals', label: 'علائم حیاتی ثبت‌شده', ok: Boolean(String(s.bp || '').trim() || String(s.hr || '').trim() || String(s.spo2 || '').trim()) },
      { key: 'meds', label: 'داروها یا اقدامات پرستاری', ok: Boolean(Number(s.procCount || 0) > 0 || String(s.medsText || '').trim()) },
      { key: 'notes', label: 'مشاهدات و شرح حال پرستاری', ok: Boolean(String(s.notesText || '').trim().length >= 12) },
      { key: 'nurse', label: 'نام و امضای پرستار', ok: Boolean(String(s.nurseName || '').trim()) }
    ];
    const done = checks.filter((c) => c.ok).length;
    const percent = Math.round((done / checks.length) * 100);
    return { checks, done, total: checks.length, percent };
  }

  // --------------------------------------------------------------------------
  // 11. Edit-Safe Continuous Persian Voice Dictation & Offline Clinical Parser
  // --------------------------------------------------------------------------
  function normalizeVoiceChunk(text) {
    return String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
  }

  /**
   * Computes only the newly spoken delta from a browser SpeechRecognition final
   * transcript, preventing Android Chrome/Edge cumulative duplicate repetition.
   */
  function extractVoiceFinalDelta(prevFinal, nextFinal) {
    const prev = normalizeVoiceChunk(prevFinal);
    const next = normalizeVoiceChunk(nextFinal);
    if (!next) return '';
    if (!prev) return next;
    if (next === prev) return '';
    if (next.indexOf(prev) === 0) {
      return next.slice(prev.length).trim();
    }
    if (prev.length >= next.length && prev.slice(-next.length) === next) {
      return '';
    }
    // Check partial word-boundary overlap (e.g., prev ends with "فشار خون" and next starts with "فشار خون ۱۴۰")
    const prevWords = prev.split(' ');
    const nextWords = next.split(' ');
    const maxOverlap = Math.min(prevWords.length, nextWords.length, 8);
    for (let k = maxOverlap; k >= 2; k--) {
      const tail = prevWords.slice(prevWords.length - k).join(' ');
      const head = nextWords.slice(0, k).join(' ');
      if (tail === head) {
        return nextWords.slice(k).join(' ').trim();
      }
    }
    return next;
  }

  /**
   * Appends a finalized voice delta to the CURRENT live textarea text without
   * ever restoring text the user manually deleted.
   */
  function appendVoiceDelta(currentText, deltaText) {
    const delta = normalizeVoiceChunk(deltaText);
    if (!delta) return String(currentText == null ? '' : currentText);
    const curRaw = String(currentText == null ? '' : currentText);
    const curTrim = curRaw.trimEnd();
    if (!curTrim) return delta;
    if (curTrim.slice(-delta.length) === delta) return curRaw;
    const sep = /[\s\n]$/.test(curRaw) ? '' : ' ';
    return curRaw + sep + delta;
  }

  /**
   * Edit-safe, infinite-duration Persian SpeechRecognition controller.
   * - Never stores a stale baseText snapshot or overwrites manual deletions.
   * - Commits only deduplicated final deltas onto live textarea.value.
   * - Detects manual user edits/deletions while recording and resets the
   *   underlying browser SR buffer so deleted words can NEVER reappear.
   * - Auto-restarts transparently past Android's ~45-60s hard session cap.
   */
  function createVoiceDictation(opts) {
    const o = opts || {};
    const getTarget = typeof o.getTarget === 'function'
      ? o.getTarget
      : () => (typeof o.target === 'string' && typeof document !== 'undefined' ? document.getElementById(o.target) : o.target);
    const getInterimEl = typeof o.getInterimEl === 'function'
      ? o.getInterimEl
      : () => (typeof o.interimEl === 'string' && typeof document !== 'undefined' ? document.getElementById(o.interimEl) : o.interimEl);
    const lang = o.lang || 'fa-IR';
    const draftKey = o.draftStorageKey || '';

    let active = false;
    let rec = null;
    let restartTimer = null;
    let tickTimer = null;
    let startedAt = 0;
    let isInternalWrite = false;
    let restartingForEdit = false;
    let editDebounceTimer = null;
    let pendingInterim = '';
    let lastFinalInSession = '';
    let processedFinalIdx = 0;
    let consecutiveNetErrors = 0;
    let wakeLock = null;
    let boundTarget = null;

    function saveDraft(val) {
      if (!draftKey || typeof localStorage === 'undefined') return;
      try {
        if (val) localStorage.setItem(draftKey, val);
        else localStorage.removeItem(draftKey);
      } catch (e) {}
    }

    function loadDraft() {
      if (!draftKey || typeof localStorage === 'undefined') return '';
      try { return localStorage.getItem(draftKey) || ''; } catch (e) { return ''; }
    }

    function renderInterim(text) {
      const clean = normalizeVoiceChunk(text);
      const el = getInterimEl();
      if (el) {
        if (clean) {
          el.textContent = 'در حال شنیدن: ' + clean + ' ...';
          el.style.display = 'block';
        } else {
          el.textContent = '';
          el.style.display = 'none';
        }
      }
      if (typeof o.onInterim === 'function') o.onInterim(clean);
    }

    function commitChunk(rawChunk) {
      const el = getTarget();
      const chunk = normalizeVoiceChunk(rawChunk);
      if (!el || !chunk) return false;
      const before = String(el.value || '');
      const next = appendVoiceDelta(before, chunk);
      if (next === before) return false;

      isInternalWrite = true;
      try {
        el.value = next;
        saveDraft(next);
        try {
          el.scrollTop = el.scrollHeight;
        } catch (e) {}
        if (typeof Event === 'function' && typeof el.dispatchEvent === 'function') {
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      } finally {
        isInternalWrite = false;
      }
      if (typeof o.onCommit === 'function') o.onCommit(next, chunk);
      return true;
    }

    function onManualInput() {
      const el = getTarget();
      if (el) saveDraft(el.value);
      if (isInternalWrite || !active) return;
      // User manually edited or deleted text while mic is live:
      // Flush pending interim and restart SR so browser result history can never resurrect deleted words.
      pendingInterim = '';
      lastFinalInSession = '';
      renderInterim('');
      if (editDebounceTimer) clearTimeout(editDebounceTimer);
      editDebounceTimer = setTimeout(() => {
        if (!active || !rec) return;
        restartingForEdit = true;
        try { rec.abort(); } catch (e) {
          try { rec.stop(); } catch (e2) {}
        }
      }, 180);
    }

    function bindTargetListener() {
      const el = getTarget();
      if (boundTarget === el) return;
      if (boundTarget) {
        try { boundTarget.removeEventListener('input', onManualInput); } catch (e) {}
      }
      boundTarget = el || null;
      if (boundTarget) {
        try { boundTarget.addEventListener('input', onManualInput); } catch (e) {}
      }
    }

    function releaseWakeLock() {
      if (wakeLock) {
        try { wakeLock.release(); } catch (e) {}
        wakeLock = null;
      }
    }

    function requestWakeLock() {
      if (typeof navigator !== 'undefined' && navigator.wakeLock && typeof navigator.wakeLock.request === 'function') {
        navigator.wakeLock.request('screen').then((wl) => {
          if (active) wakeLock = wl;
          else { try { wl.release(); } catch (e) {} }
        }).catch(() => {});
      }
    }

    function formatElapsed() {
      const sec = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
      const m = String(Math.floor(sec / 60)).padStart(2, '0');
      const s = String(sec % 60).padStart(2, '0');
      return m + ':' + s;
    }

    function emitState(stateName, extra) {
      if (typeof o.onState === 'function') {
        o.onState(stateName, Object.assign({
          active,
          elapsed: active ? formatElapsed() : '00:00'
        }, extra || {}));
      }
    }

    function launchInstance(delayMs) {
      if (!active) return;
      clearTimeout(restartTimer);
      const run = () => {
        if (!active) return;
        const SR = (typeof o.SpeechRecognitionCtor === 'function')
          ? o.SpeechRecognitionCtor
          : (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition));
        if (!SR) {
          stop('unsupported');
          return;
        }
        processedFinalIdx = 0;
        lastFinalInSession = '';
        pendingInterim = '';
        restartingForEdit = false;

        let instance;
        try {
          instance = new SR();
        } catch (err) {
          stop('error', 'خطا در راه‌اندازی میکروفون');
          return;
        }
        rec = instance;
        instance.lang = lang;
        instance.continuous = true;
        instance.interimResults = true;
        instance.maxAlternatives = 1;

        instance.onresult = (ev) => {
          if (!active || rec !== instance) return;
          consecutiveNetErrors = 0;
          const results = ev && ev.results ? ev.results : [];
          let startIdx = typeof ev.resultIndex === 'number' ? ev.resultIndex : 0;
          if (startIdx < processedFinalIdx) startIdx = processedFinalIdx;

          let interimParts = [];
          for (let i = startIdx; i < results.length; i++) {
            const res = results[i];
            const tr = res && res[0] && res[0].transcript ? normalizeVoiceChunk(res[0].transcript) : '';
            if (!tr) continue;
            if (res.isFinal) {
              const delta = extractVoiceFinalDelta(lastFinalInSession, tr);
              processedFinalIdx = i + 1;
              lastFinalInSession = tr;
              if (delta) commitChunk(delta);
            } else {
              interimParts.push(tr);
            }
          }
          pendingInterim = normalizeVoiceChunk(interimParts.join(' '));
          renderInterim(pendingInterim);
        };

        instance.onerror = (ev) => {
          if (!active || rec !== instance) return;
          const err = ev && ev.error ? String(ev.error) : '';
          // Non-fatal mobile silence / restart errors: let onend seamlessly reconnect
          if (err === 'no-speech' || err === 'aborted') return;
          if (err === 'network') {
            consecutiveNetErrors++;
            if (consecutiveNetErrors <= 2) {
              emitState('reconnecting', { message: 'تلاش مجدد اتصال تشخیص گفتار...' });
              return;
            }
            stop('error', 'تشخیص گفتار آنلاین مرورگر به اینترنت نیاز دارد؛ می‌توانید متن را تایپ یا با کیبورد آفلاین گوشی وارد کنید.');
            return;
          }
          if (err === 'not-allowed' || err === 'service-not-allowed') {
            stop('error', 'دسترسی میکروفون مسدود است؛ در تنظیمات مرورگر اجازه دهید.');
            return;
          }
          if (err === 'audio-capture') {
            stop('error', 'میکروفون دستگاه در دسترس نیست.');
            return;
          }
          // Unknown transient error: attempt gentle restart once
          consecutiveNetErrors++;
          if (consecutiveNetErrors > 3) {
            stop('error', 'خطا در تشخیص گفتار (' + err + ')');
          }
        };

        instance.onend = () => {
          if (rec !== instance) return;
          rec = null;
          const wasEditReset = restartingForEdit;
          restartingForEdit = false;

          if (!wasEditReset && pendingInterim) {
            const delta = extractVoiceFinalDelta(lastFinalInSession, pendingInterim);
            pendingInterim = '';
            renderInterim('');
            if (delta) commitChunk(delta);
          } else {
            pendingInterim = '';
            renderInterim('');
          }

          if (active) {
            // Seamless infinite keep-alive past Android's 45-60s hard cutoff
            launchInstance(wasEditReset ? 110 : 140);
          }
        };

        try {
          instance.start();
        } catch (err) {
          rec = null;
          if (active) launchInstance(340);
        }
      };

      if (delayMs > 0) restartTimer = setTimeout(run, delayMs);
      else run();
    }

    function start() {
      const SR = (typeof o.SpeechRecognitionCtor === 'function')
        ? o.SpeechRecognitionCtor
        : (typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition));
      if (!SR) {
        emitState('unsupported', { message: 'مرورگر این دستگاه از تشخیص گفتار پشتیبانی نمی‌کند؛ متن را تایپ کنید.' });
        return false;
      }
      if (active) return true;
      bindTargetListener();
      active = true;
      startedAt = Date.now();
      consecutiveNetErrors = 0;
      pendingInterim = '';
      lastFinalInSession = '';
      processedFinalIdx = 0;
      requestWakeLock();

      clearInterval(tickTimer);
      tickTimer = setInterval(() => {
        if (!active) return;
        emitState('recording', { elapsed: formatElapsed() });
      }, 1000);

      emitState('recording', { elapsed: '00:00' });
      launchInstance(0);
      return true;
    }

    function stop(reason, message) {
      const wasActive = active;
      active = false;
      clearTimeout(restartTimer);
      clearTimeout(editDebounceTimer);
      clearInterval(tickTimer);
      releaseWakeLock();

      if (pendingInterim && !restartingForEdit) {
        const delta = extractVoiceFinalDelta(lastFinalInSession, pendingInterim);
        pendingInterim = '';
        if (delta) commitChunk(delta);
      }
      pendingInterim = '';
      restartingForEdit = false;
      renderInterim('');

      if (rec) {
        const prevRec = rec;
        rec = null;
        try { prevRec.stop(); } catch (e) {
          try { prevRec.abort(); } catch (e2) {}
        }
      }
      if (wasActive || reason === 'error' || reason === 'unsupported') {
        emitState(reason || 'stopped', { message: message || '' });
      }
    }

    function toggle() {
      if (active) { stop('stopped'); return false; }
      return start();
    }

    function clear() {
      const el = getTarget();
      pendingInterim = '';
      lastFinalInSession = '';
      renderInterim('');
      if (el) {
        isInternalWrite = true;
        try {
          el.value = '';
          saveDraft('');
          if (typeof Event === 'function' && typeof el.dispatchEvent === 'function') {
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }
        } finally {
          isInternalWrite = false;
        }
      }
      if (active && rec) {
        restartingForEdit = true;
        try { rec.abort(); } catch (e) {}
      }
    }

    function destroy() {
      stop('destroyed');
      if (boundTarget) {
        try { boundTarget.removeEventListener('input', onManualInput); } catch (e) {}
        boundTarget = null;
      }
    }

    bindTargetListener();

    return {
      start,
      stop,
      toggle,
      clear,
      destroy,
      loadDraft,
      saveDraft,
      isActive: () => active
    };
  }

  /**
   * 100% offline clinical voice-to-chart fallback extractor.
   * Extracts BP, HR, RR, SpO2, Temp and common cardiac/ward medications from
   * colloquial Persian dictation when no internet connection is available.
   */
  function extractClinicalVoiceOffline(transcript, stage) {
    const raw = String(transcript == null ? '' : transcript).trim();
    const norm = normFa(raw);
    const vitals = {};

    // Blood Pressure: "فشار ۱۴۰ روی ۸۵" or "BP 140/85" or "140 بر 85"
    const bpMatch = norm.match(/(?:فشار(?:\s*خون)?|bp)\s*(?:خون)?\s*[:=]?\s*(\d{2,3})\s*(?:روی|بر|\/|\\|-)\s*(\d{2,3})/i)
      || norm.match(/\b(1\d{2}|[7-9]\d)\s*(?:روی|\/)\s*(\d{2,3})\b/);
    if (bpMatch) {
      const s = Number(bpMatch[1]);
      const d = Number(bpMatch[2]);
      if (s >= 50 && s <= 260 && d >= 30 && d <= 160) vitals.bp = s + '/' + d;
    }

    // Heart Rate: "نبض ۹۶" or "HR 96" or "ضربان قلب 110"
    const hrMatch = norm.match(/(?:نبض|ضربان(?:\s*قلب)?|hr|pr)\s*[:=]?\s*(\d{2,3})/i);
    if (hrMatch) {
      const hr = Number(hrMatch[1]);
      if (hr >= 25 && hr <= 240) vitals.hr = hr;
    }

    // Respiratory Rate: "تنفس ۲۰" or "RR 20"
    const rrMatch = norm.match(/(?:تنفس|تعداد\s*تنفس|rr)\s*[:=]?\s*(\d{1,2})/i);
    if (rrMatch) {
      const rr = Number(rrMatch[1]);
      if (rr >= 6 && rr <= 60) vitals.rr = rr;
    }

    // SpO2: "اکسیژن ۹۵" or "سچوریشن 94" or "spo2 96"
    const spo2Match = norm.match(/(?:اکسیژن|سچوریشن|اشباع|spo2|o2\s*sat)\s*[:=]?\s*(\d{2,3})\s*%?/i);
    if (spo2Match) {
      const sp = Number(spo2Match[1]);
      if (sp >= 50 && sp <= 100) vitals.spo2 = sp;
    }

    // Temperature: "تب ۳۷.۵" or "دمای بدن 38" or "temp 37.2"
    const tempMatch = norm.match(/(?:تب|دما(?:ی\s*بدن)?|temp|t)\s*[:=]?\s*(3\d(?:[.,/]\d)?|4[0-2](?:[.,/]\d)?)/i);
    if (tempMatch) {
      const tVal = Number(tempMatch[1].replace(/[,/]/g, '.'));
      if (tVal >= 34 && tVal <= 42.5) vitals.temp = tVal;
    }

    const drugRules = [
      { re: /\btng\b|نیتروگلیسیرین|تی\s*ان\s*جی/i, name: 'TNG (نیتروگلیسیرین)' },
      { re: /\bheparin\b|هپارین/i, name: 'Heparin (هپارین)' },
      { re: /\b(?:enoxaparin|clexane)\b|انوکساپارین|کلگزان/i, name: 'Enoxaparin (انوکساپارین)' },
      { re: /\b(?:aspirin|asa)\b|اسپرین|آسپرین/i, name: 'ASA (آسپرین)' },
      { re: /\b(?:plavix|clopidogrel)\b|پلاویکس|کلوپیدوگرل/i, name: 'Clopidogrel (پلاویکس)' },
      { re: /\b(?:lasix|furosemide)\b|لازیکس|فوروزماید/i, name: 'Furosemide (لازیکس)' },
      { re: /\bmorphine\b|مورفین|مرفین/i, name: 'Morphine (مورفین)' },
      { re: /\bamiodarone\b|آمیودارون|امیودارون/i, name: 'Amiodarone (آمیودارون)' },
      { re: /\batropine\b|اتروپین|آتروپین/i, name: 'Atropine (آتروپین)' },
      { re: /\b(?:epinephrine|adrenaline)\b|اپی\s*نفرین|آدرنالین/i, name: 'Epinephrine (اپی‌نفرین)' },
      { re: /\bnorepinephrine\b|نوراپی\s*نفرین/i, name: 'Norepinephrine (نوراپی‌نفرین)' },
      { re: /\b(?:apotel|paracetamol)\b|آپوتل|اپوتل/i, name: 'Apotel (آپوتل)' },
      { re: /\bpantoprazole\b|پنتوپرازول/i, name: 'Pantoprazole (پنتوپرازول)' },
      { re: /\bondansetron\b|اندانسترون/i, name: 'Ondansetron (اندانسترون)' },
      { re: /\b(?:ecg|ekg)\b|نوار\s*قلب/i, name: 'اخذ نوار قلب (ECG 12-Lead)' }
    ];

    const nowTime = (() => {
      try { return new Date().toTimeString().slice(0, 5); } catch (e) { return ''; }
    })();
    const procedures = [];
    const seen = new Set();
    for (const rule of drugRules) {
      if (rule.re.test(norm) && !seen.has(rule.name)) {
        seen.add(rule.name);
        procedures.push({ time: nowTime, text: rule.name });
      }
    }

    const stageLead = stage === 'adm'
      ? 'در بدو پذیرش، '
      : (stage === 'dis' ? 'پیش از ترخیص، ' : 'در پیگیری بالینی شیفت، ');
    const vitalParts = [];
    if (vitals.bp) vitalParts.push('فشار خون ' + vitals.bp + ' mmHg');
    if (vitals.hr) vitalParts.push('نبض ' + vitals.hr + '/min');
    if (vitals.rr) vitalParts.push('تنفس ' + vitals.rr + '/min');
    if (vitals.spo2) vitalParts.push('اشباع اکسیژن ' + vitals.spo2 + '%');
    if (vitals.temp) vitalParts.push('دما ' + vitals.temp + '°C');

    const cleanedRaw = raw.replace(/\s+/g, ' ').replace(/[.،]+$/g, '');
    let formalChartFa = stageLead + cleanedRaw + '.';
    if (vitalParts.length) {
      formalChartFa += ' علائم حیاتی ثبت‌شده شامل ' + vitalParts.join('، ') + ' می‌باشد و بیمار تحت پایش مداوم پرستاری قرار دارد.';
    }

    return {
      formalChartFa,
      vitals: Object.keys(vitals).length ? vitals : null,
      procedures
    };
  }

  // --------------------------------------------------------------------------
  // 12. Pro Monthly Subscription & 2-Use Lifetime Trial Quota Engine
  // --------------------------------------------------------------------------
  const PRO_DEFAULT_TRIAL_LIMIT = 2;
  const PRO_PRICE_TOMAN = 250000;
  const PRO_DURATION_DAYS = 30;

  const PRO_FEATURE_CATALOG = Object.freeze([
    // AI & Live Search Suite
    { key: 'ai_interpreter', titleFa: 'مفسر هوشمند آزمایش، ECG و ABG (AI)', category: 'هوش مصنوعی', limit: 2 },
    { key: 'ai_chatbot', titleFa: 'چت‌بات بالینی و دستیار پرستاری AI', category: 'هوش مصنوعی', limit: 2 },
    { key: 'ai_live_voice', titleFa: 'مکالمه صوتی زنده با هوش مصنوعی', category: 'هوش مصنوعی', limit: 2 },
    { key: 'ai_voice_copilot', titleFa: 'تبدیل هوشمند ویس/اسکن عکس به گزارش رسمی', category: 'هوش مصنوعی', limit: 2 },
    { key: 'ai_live_search', titleFa: 'جستجوی زنده مقالات پزشکی (PubMed / Exa / Serper)', category: 'هوش مصنوعی', limit: 2 },
    { key: 'ai_error_rca', titleFa: 'تحلیل ریشه‌ای خطاهای بیمارستانی (AI RCA)', category: 'هوش مصنوعی', limit: 2 },
    // 3D Studios & Clinical Simulators
    { key: 'studio_3d_cardio', titleFa: 'استودیو سه‌بعدی قلب و ایسکمی (CCU)', category: 'شبیه‌ساز و ۳D', limit: 2 },
    { key: 'studio_3d_specialties', titleFa: 'استودیوهای سه‌بعدی آناتومی ۱۳ بخش تخصصی', category: 'شبیه‌ساز و ۳D', limit: 2 },
    { key: 'sim_iv_cannulation', titleFa: 'بازی و شبیه‌ساز سه‌بعدی رگ‌گیری و آنژیوکت (IV)', category: 'شبیه‌ساز و ۳D', limit: 2 },
    { key: 'sim_code99', titleFa: 'شبیه‌ساز احیا و کد ۹۹ (ACLS)', category: 'شبیه‌ساز و ۳D', limit: 2 },
    { key: 'sim_pump_lab', titleFa: 'آزمایشگاه پمپ سرنگ و اینفیوژن هوشمند', category: 'شبیه‌ساز و ۳D', limit: 2 },
    { key: 'accreditation_sim', titleFa: 'آزمون شبیه‌ساز اعتباربخشی بیمارستانی', category: 'شبیه‌ساز و ۳D', limit: 2 },
    // Cloud Sync & Advanced Exports
    { key: 'cloud_vault_sync', titleFa: 'همگام‌سازی کامل خزانه ابری (۱۳ بخش)', category: 'ابری و خروجی', limit: 2 },
    { key: 'qr_handover', titleFa: 'تولید و انتقال کد QR تحویل شیفت', category: 'ابری و خروجی', limit: 2 },
    { key: 'excel_export', titleFa: 'خروجی اکسل (.xlsx) گزارش خطاهای بیمارستانی', category: 'ابری و خروجی', limit: 2 },
    // 13 Nursing Specialties — Special Interactive Tools
    { key: 'spec_cardio_tools', titleFa: 'ابزارهای ویژه بخش قلب و CCU', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_icu_tools', titleFa: 'ابزارهای ویژه بخش مراقبت‌های ویژه (ICU)', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_er_tools', titleFa: 'ابزارهای ویژه بخش اورژانس و تریاژ', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_medsurg_tools', titleFa: 'ابزارهای ویژه بخش داخلی و جراحی', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_peds_tools', titleFa: 'ابزارهای ویژه بخش اطفال و نوزادان', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_or_tools', titleFa: 'ابزارهای ویژه بخش اتاق عمل و ریکاوری', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_obgyn_tools', titleFa: 'ابزارهای ویژه بخش زنان و زایمان', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_dialysis_tools', titleFa: 'ابزارهای ویژه بخش همودیالیز و نفرولوژی', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_oncology_tools', titleFa: 'ابزارهای ویژه بخش انکولوژی و شیمی‌درمانی', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_neuro_tools', titleFa: 'ابزارهای ویژه بخش نورولوژی و استروک', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_ortho_tools', titleFa: 'ابزارهای ویژه بخش ارتوپدی و سوختگی', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_psych_tools', titleFa: 'ابزارهای ویژه بخش روانپزشکی و سلامت روان', category: '۱۳ بخش تخصصی', limit: 2 },
    { key: 'spec_infectious_tools', titleFa: 'ابزارهای ویژه بخش عفونی و کنترل عفونت', category: '۱۳ بخش تخصصی', limit: 2 }
  ]);

  function normalizeRedeemCode(raw) {
    const converted = String(raw == null ? '' : raw)
      .replace(/[۰-۹٠-٩]/g, (ch) => PERSIAN_DIGITS[ch] || ch)
      .trim()
      .toUpperCase()
      .replace(/[\s_]+/g, '-')
      .replace(/[^A-Z0-9-]/g, '')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '');
    if (converted.length < 6 || converted.length > 32) return '';
    return converted;
  }

  function formatToman(amount) {
    const n = Math.max(0, Math.round(Number(amount) || 0));
    try {
      return new Intl.NumberFormat('fa-IR').format(n) + ' تومان';
    } catch (e) {
      return n.toLocaleString('en-US') + ' تومان';
    }
  }

  function parseTimestampMs(ts) {
    if (!ts) return 0;
    if (typeof ts === 'number') return Number.isFinite(ts) ? ts : 0;
    if (typeof ts === 'object') {
      if (typeof ts.toMillis === 'function') {
        const ms = ts.toMillis();
        return Number.isFinite(ms) ? ms : 0;
      }
      if (typeof ts.seconds === 'number') {
        return ts.seconds * 1000 + Math.floor((Number(ts.nanoseconds) || 0) / 1e6);
      }
      if (ts instanceof Date) {
        const ms = ts.getTime();
        return Number.isFinite(ms) ? ms : 0;
      }
    }
    const parsed = Date.parse(String(ts));
    return Number.isFinite(parsed) ? parsed : 0;
  }

  function isSubscriptionActive(sub, nowMs) {
    if (!sub || typeof sub !== 'object') return false;
    if (sub.plan !== 'pro' || sub.status !== 'active') return false;
    const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    const expMs = parseTimestampMs(sub.expiresAt);
    return expMs > now;
  }

  function getRemainingProDays(sub, nowMs) {
    if (!isSubscriptionActive(sub, nowMs)) return 0;
    const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    const expMs = parseTimestampMs(sub.expiresAt);
    return Math.max(1, Math.ceil((expMs - now) / 86400000));
  }

  function computeExtendedExpiryMs(existingSub, durationDays, nowMs) {
    const now = typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
    const days = Math.max(1, Math.min(365, Math.floor(Number(durationDays) || PRO_DURATION_DAYS)));
    const existingExp = existingSub ? parseTimestampMs(existingSub.expiresAt) : 0;
    const baseMs = existingExp > now ? existingExp : now;
    return baseMs + days * 86400000;
  }

  function getFeatureMeta(featureKey) {
    const key = String(featureKey || '').trim();
    for (let i = 0; i < PRO_FEATURE_CATALOG.length; i++) {
      if (PRO_FEATURE_CATALOG[i].key === key) return PRO_FEATURE_CATALOG[i];
    }
    return { key: key || 'special_tool', titleFa: 'قابلیت ویژه', category: 'ابزار ویژه', limit: PRO_DEFAULT_TRIAL_LIMIT };
  }

  function evaluateFeatureAccess(featureKey, usageCounts, sub, isAdmin, nowMs, customLimit) {
    const meta = getFeatureMeta(featureKey);
    const limit = typeof customLimit === 'number' && customLimit >= 0 ? Math.floor(customLimit) : meta.limit;
    const rawUsed = usageCounts && typeof usageCounts === 'object' ? Number(usageCounts[meta.key]) : 0;
    const used = Number.isFinite(rawUsed) && rawUsed > 0 ? Math.floor(rawUsed) : 0;

    if (isAdmin) {
      return { allowed: true, reason: 'admin', isPro: true, isAdmin: true, used, limit, remaining: Infinity, meta };
    }
    if (isSubscriptionActive(sub, nowMs)) {
      return { allowed: true, reason: 'pro', isPro: true, isAdmin: false, used, limit, remaining: Infinity, meta };
    }
    if (used < limit) {
      return { allowed: true, reason: 'trial', isPro: false, isAdmin: false, used, limit, remaining: limit - used, meta };
    }
    return { allowed: false, reason: 'limit_reached', isPro: false, isAdmin: false, used, limit, remaining: 0, meta };
  }

  function recordFeatureTrialUse(featureKey, usageCounts) {
    const key = String(featureKey || '').trim();
    const next = Object.assign({}, usageCounts && typeof usageCounts === 'object' ? usageCounts : {});
    if (!key) return next;
    const prev = Number(next[key]);
    const safePrev = Number.isFinite(prev) && prev > 0 ? Math.floor(prev) : 0;
    next[key] = Math.min(999, safePrev + 1);
    return next;
  }

  function mergeUsageCounts(localCounts, cloudCounts) {
    const merged = {};
    const a = localCounts && typeof localCounts === 'object' ? localCounts : {};
    const b = cloudCounts && typeof cloudCounts === 'object' ? cloudCounts : {};
    const keys = new Set(Object.keys(a).concat(Object.keys(b)));
    keys.forEach((k) => {
      const va = Number(a[k]);
      const vb = Number(b[k]);
      const na = Number.isFinite(va) && va > 0 ? Math.floor(va) : 0;
      const nb = Number.isFinite(vb) && vb > 0 ? Math.floor(vb) : 0;
      if (na > 0 || nb > 0) merged[k] = Math.min(999, Math.max(na, nb));
    });
    return merged;
  }

  // --------------------------------------------------------------------------
  // 13. 3D Peripheral IV Cannulation / Venipuncture Clinical Physics Engine
  // --------------------------------------------------------------------------
  const IV_VEINS_CATALOG = Object.freeze([
    {
      id: 'dorsal_arch',
      nameFa: 'قوس وریدی پشت دست (Dorsal Venous Arch)',
      shortNameFa: 'پشت دست (Dorsal Arch)',
      nameEn: 'Dorsal Venous Arch / Metacarpal',
      zoneFa: 'پشت دست (Dorsum of Hand)',
      diameterMm: 2.1,
      depthMm: 1.8,
      optimalAngleMin: 10,
      optimalAngleMax: 22,
      rollingTendency: 0.78,
      fragility: 0.72,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '20G',
      valvePositionPct: 68,
      cautionFa: 'رگ سطحی، ظریف و مستعد غلتیدن (Rolling)؛ کشش پوست از دیستال الزامی است و از گیج ۱۸G خودداری شود.'
    },
    {
      id: 'cephalic',
      nameFa: 'ورید سفالیک ساعد و مچ (Cephalic Vein)',
      shortNameFa: 'ورید سفالیک (Cephalic)',
      nameEn: 'Cephalic Vein (Radial Forearm)',
      zoneFa: 'سمت رادیال مچ و ساعد',
      diameterMm: 3.4,
      depthMm: 2.8,
      optimalAngleMin: 12,
      optimalAngleMax: 28,
      rollingTendency: 0.45,
      fragility: 0.30,
      recommendedGauges: ['20G', '22G', '18G'],
      maxSafeGauge: '18G',
      valvePositionPct: 74,
      cautionFa: 'ورید استاندارد و مستحکم برای سرم‌تراپی؛ مراقب شاخه سطحی عصب رادیال در نزدیکی مچ باشید.'
    },
    {
      id: 'basilic',
      nameFa: 'ورید بازیلیک داخلی ساعد (Basilic Vein)',
      shortNameFa: 'ورید بازیلیک (Basilic)',
      nameEn: 'Basilic Vein (Medial Forearm)',
      zoneFa: 'سمت اولنار / داخلی ساعد',
      diameterMm: 3.8,
      depthMm: 3.9,
      optimalAngleMin: 15,
      optimalAngleMax: 32,
      rollingTendency: 0.58,
      fragility: 0.35,
      recommendedGauges: ['20G', '18G', '22G'],
      maxSafeGauge: '18G',
      valvePositionPct: 62,
      cautionFa: 'ورید قطور اما عمیق‌تر و در مجاورت ناحیه احتیاط عصب/شریان؛ زاویه بیش از ۳۵ درجه خطر آسیب دیواره خلفی دارد.'
    },
    {
      id: 'median_cubital',
      nameFa: 'ورید مدین کوبیتال حفره آرنج (Median Cubital)',
      shortNameFa: 'مدین کوبیتال (Antecubital)',
      nameEn: 'Median Cubital Vein (Antecubital Fossa)',
      zoneFa: 'حفره آنته‌کوبیتال (آرنج)',
      diameterMm: 4.5,
      depthMm: 2.6,
      optimalAngleMin: 12,
      optimalAngleMax: 30,
      rollingTendency: 0.25,
      fragility: 0.22,
      recommendedGauges: ['18G', '20G'],
      maxSafeGauge: '18G',
      valvePositionPct: 58,
      cautionFa: 'بهترین انتخاب برای احیا، بولوس مایعات و تزریق حاجب؛ خم شدن مفصل آرنج باعث انسداد یا جابه‌جایی کانولا می‌شود.'
    }
  ]);

  const IV_GAUGES_CATALOG = Object.freeze([
    {
      gauge: '18G',
      colorNameFa: 'سبز (Green)',
      hex: '#10b981',
      outerDiameterMm: 1.3,
      flowRateMlMin: 105,
      useCaseFa: 'تروما، احیا، تزریق خون سریع، جراحی بزرگ و سی‌تی آنژیو'
    },
    {
      gauge: '20G',
      colorNameFa: 'صورتی (Pink)',
      hex: '#f472b6',
      outerDiameterMm: 1.1,
      flowRateMlMin: 62,
      useCaseFa: 'استاندارد بزرگسالان، سرم‌تراپی، آنتی‌بیوتیک وریدی و تزریق خون روتین'
    },
    {
      gauge: '22G',
      colorNameFa: 'آبی (Blue)',
      hex: '#38bdf8',
      outerDiameterMm: 0.9,
      flowRateMlMin: 36,
      useCaseFa: 'بیماران سالمند، رگ‌های ظریف پشت دست و داروهای وریدی غیرغلیظ'
    },
    {
      gauge: '24G',
      colorNameFa: 'زرد (Yellow)',
      hex: '#facc15',
      outerDiameterMm: 0.7,
      flowRateMlMin: 20,
      useCaseFa: 'اطفال، نوزادان، سالمندان با رگ بسیار شکننده و شیمی‌درمانی ملایم'
    }
  ]);

  const IV_SCENARIOS_CATALOG = Object.freeze([
    {
      id: 'normal_adult',
      titleFa: 'بیمار بزرگسال پایدار (استاندارد)',
      difficultyFa: 'پایه',
      rollingMult: 1.0,
      fragilityMult: 1.0,
      depthOffsetMm: 0,
      flashbackSpeed: 1.0,
      tremorAmp: 0,
      recommendedGauges: ['20G', '22G'],
      descFa: 'بیمار ۴۲ ساله جهت سرم‌تراپی و آنتی‌بیوتیک وریدی؛ رگ‌ها قابل لمس و با پرفیوژن طبیعی.'
    },
    {
      id: 'fragile_elderly',
      titleFa: 'سالمند ۷۸ ساله با رگ‌های لغزنده و شکننده',
      difficultyFa: 'متوسط',
      rollingMult: 1.65,
      fragilityMult: 1.75,
      depthOffsetMm: -0.3,
      flashbackSpeed: 0.75,
      tremorAmp: 0.15,
      recommendedGauges: ['22G', '24G'],
      descFa: 'پوست نازک با بافت زیرجلدی کم؛ رگ‌ها زیر فشار سوزن فرار می‌کنند (کشش پوست الزامی) و با گیج ۱۸G پاره می‌شوند.'
    },
    {
      id: 'dehydrated_shock',
      titleFa: 'بیمار دهیدراته با افت فشار و رگ‌های کم‌حجم',
      difficultyFa: 'سخت',
      rollingMult: 1.2,
      fragilityMult: 1.25,
      depthOffsetMm: 0.4,
      flashbackSpeed: 0.45,
      tremorAmp: 0.1,
      recommendedGauges: ['20G', '22G'],
      descFa: 'حجم داخل عروقی پایین؛ بدون بستن گارو رگ‌ها کلاپس بوده و برگشت خون (Flashback) آهسته است.'
    },
    {
      id: 'edematous_deep',
      titleFa: 'اندام ادماتو / بافت زیرجلدی ضخیم',
      difficultyFa: 'سخت',
      rollingMult: 0.9,
      fragilityMult: 1.1,
      depthOffsetMm: 1.5,
      flashbackSpeed: 0.85,
      tremorAmp: 0.05,
      recommendedGauges: ['20G', '18G'],
      descFa: 'رگ‌ها در عمق بیشتری قرار دارند؛ زاویه خیلی کم (<14°) در بافت زیرجلد می‌ماند و انتخاب ورید سفالیک یا کوبیتال ارجح است.'
    },
    {
      id: 'anxious_emergency',
      titleFa: 'بیمار مضطرب اورژانس با حرکت خفیف دست',
      difficultyFa: 'چالش شیفت',
      rollingMult: 1.35,
      fragilityMult: 1.15,
      depthOffsetMm: 0.2,
      flashbackSpeed: 1.1,
      tremorAmp: 0.65,
      recommendedGauges: ['18G', '20G'],
      descFa: 'بیمار اورژانسی با درد و لرزش خفیف دست؛ تثبیت پوست (Skin Traction) و انتخاب ورید مدین کوبیتال یا سفالیک حیاتی است.'
    }
  ]);

  const IV_SURFACES_CATALOG = Object.freeze([
    {
      id: 'dorsal',
      labelFa: 'نمای خلفی (پشت دست)',
      shortLabelFa: 'پشت دست (خلفی)',
      nameEn: 'Posterior / Dorsal View',
      modelUrl: '/models/arm_posterior_dorsal.glb',
      defaultScenarioId: 'dorsal_elderly_rolling',
      defaultVeinId: 'dorsal_arch_center',
      subtitleFa: 'قوس وریدی پشت دست، متاکارپال‌های ۱ تا ۴، سفالیک خلفی، سفالیک فرعی و بازیلیک خلفی'
    },
    {
      id: 'anterior',
      labelFa: 'نمای قدامی (گودی آرنج و ساعد)',
      shortLabelFa: 'گودی آرنج و ساعد (قدامی)',
      nameEn: 'Anterior / Palmar & Antecubital View',
      modelUrl: '/models/arm_anterior_palmar.glb',
      defaultScenarioId: 'anterior_emergency_cubital',
      defaultVeinId: 'median_cubital_main',
      subtitleFa: 'مدین کوبیتال گودی آرنج، سفالیک و بازیلیک قدامی، مدین آنته‌براکیال، مچ ولار و قوس کف دست'
    }
  ]);

  const IV_DUAL_SURFACE_VEINS = Object.freeze([
    // --- Posterior / Dorsal Veins ---
    {
      id: 'dorsal_arch_center',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'قوس وریدی پشت دست',
      nameFa: 'قوس وریدی پشت دست — مرکزی (Dorsal Arch Center)',
      shortNameFa: 'قوس پشت دست (مرکزی)',
      nameEn: 'Dorsal Venous Arch (Center)',
      zoneFa: 'ناحیه مرکزی پشت دست (Dorsum of Hand)',
      diameterMm: 2.3,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 22,
      rollingTendency: 0.76,
      fragility: 0.68,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '20G',
      valvePositionPct: 62,
      cautionFa: 'ورید سطحی و لغزنده پشت دست؛ کشش پوست دیستال با دست غیرغالب برای مهار غلتش (Rolling) حیاتی است.'
    },
    {
      id: 'dorsal_arch_radial',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'قوس وریدی پشت دست',
      nameFa: 'قوس وریدی پشت دست — سمت رادیال (Dorsal Arch Radial)',
      shortNameFa: 'قوس پشت دست (رادیال)',
      nameEn: 'Dorsal Venous Arch (Radial)',
      zoneFa: 'بخش رادیال پشت دست',
      diameterMm: 2.5,
      depthMm: 1.8,
      optimalAngleMin: 10,
      optimalAngleMax: 24,
      rollingTendency: 0.66,
      fragility: 0.58,
      recommendedGauges: ['22G', '20G'],
      maxSafeGauge: '20G',
      valvePositionPct: 66,
      cautionFa: 'شاخه نسبتاً مستقیم‌تر در سمت شست که به ورید سفالیک خلفی متصل می‌شود؛ از زاویه بیش از ۲۵° پرهیز کنید.'
    },
    {
      id: 'dorsal_arch_ulnar',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'قوس وریدی پشت دست',
      nameFa: 'قوس وریدی پشت دست — سمت اولنار (Dorsal Arch Ulnar)',
      shortNameFa: 'قوس پشت دست (اولنار)',
      nameEn: 'Dorsal Venous Arch (Ulnar)',
      zoneFa: 'بخش اولنار پشت دست',
      diameterMm: 2.2,
      depthMm: 1.8,
      optimalAngleMin: 10,
      optimalAngleMax: 22,
      rollingTendency: 0.72,
      fragility: 0.66,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '20G',
      valvePositionPct: 64,
      cautionFa: 'در حاشیه اولنار پشت دست قرار دارد و به بازیلیک خلفی می‌ریزد؛ پوست نازک بوده و با گیج بزرگ دچار هماتوم می‌شود.'
    },
    {
      id: 'metacarpal_1_thumb',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'وریدهای متاکارپال',
      nameFa: 'ورید متاکارپال اول — شست (1st Dorsal Metacarpal)',
      shortNameFa: 'متاکارپال ۱ (شست)',
      nameEn: '1st Dorsal Metacarpal Vein',
      zoneFa: 'فضای بین استخوانی اول پشت دست',
      diameterMm: 1.9,
      depthMm: 1.5,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.80,
      fragility: 0.78,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 68,
      cautionFa: 'ورید ظریف و شکننده در نزدیک بند شست و اشاره؛ فقط از گیج ۲۲G یا ۲۴G با زاویه کم استفاده شود.'
    },
    {
      id: 'metacarpal_2_radial',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'وریدهای متاکارپال',
      nameFa: 'ورید متاکارپال دوم (2nd Dorsal Metacarpal)',
      shortNameFa: 'متاکارپال ۲',
      nameEn: '2nd Dorsal Metacarpal Vein',
      zoneFa: 'بین متاکارپ دوم و سوم پشت دست',
      diameterMm: 2.1,
      depthMm: 1.6,
      optimalAngleMin: 10,
      optimalAngleMax: 21,
      rollingTendency: 0.82,
      fragility: 0.74,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '20G',
      valvePositionPct: 65,
      cautionFa: 'یکی از رایج‌ترین رگ‌های پشت دست با مسیر مستقیم؛ بدون کشش پوست به شدت زیر سوزن می‌غلتد.'
    },
    {
      id: 'metacarpal_3_mid',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'وریدهای متاکارپال',
      nameFa: 'ورید متاکارپال سوم — میانی (3rd Dorsal Metacarpal)',
      shortNameFa: 'متاکارپال ۳ (میانی)',
      nameEn: '3rd Dorsal Metacarpal Vein',
      zoneFa: 'بین متاکارپ سوم و چهارم پشت دست',
      diameterMm: 2.0,
      depthMm: 1.6,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.84,
      fragility: 0.76,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 60,
      cautionFa: 'بسیار سطحی و شکننده در بیماران سالمند و دهیدراته؛ پیشروی اضافه سوزن سریعاً دیواره خلفی را پاره می‌کند.'
    },
    {
      id: 'metacarpal_4_ulnar',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'وریدهای متاکارپال',
      nameFa: 'ورید متاکارپال چهارم (4th Dorsal Metacarpal)',
      shortNameFa: 'متاکارپال ۴',
      nameEn: '4th Dorsal Metacarpal Vein',
      zoneFa: 'بین متاکارپ چهارم و پنجم پشت دست',
      diameterMm: 1.8,
      depthMm: 1.5,
      optimalAngleMin: 10,
      optimalAngleMax: 19,
      rollingTendency: 0.86,
      fragility: 0.82,
      recommendedGauges: ['24G', '22G'],
      maxSafeGauge: '22G',
      valvePositionPct: 70,
      cautionFa: 'باریک‌ترین ورید متاکارپال؛ بهترین انتخاب آنژیوکت زرد ۲۴G همراه با تثبیت کامل پوست است.'
    },
    {
      id: 'cephalic_dorsal',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'ساعد خلفی',
      nameFa: 'ورید سفالیک خلفی (Cephalic — Dorsal)',
      shortNameFa: 'سفالیک خلفی',
      nameEn: 'Cephalic Vein (Dorsal)',
      zoneFa: 'بخش رادیال مچ و ساعد خلفی',
      diameterMm: 3.3,
      depthMm: 2.5,
      optimalAngleMin: 12,
      optimalAngleMax: 28,
      rollingTendency: 0.42,
      fragility: 0.30,
      recommendedGauges: ['20G', '22G', '18G'],
      maxSafeGauge: '18G',
      valvePositionPct: 72,
      cautionFa: 'ورید مستحکم و قابل اعتماد روی حاشیه رادیال ساعد خلفی؛ مراقب شاخه حسی عصب رادیال در ناحیه مچ باشید.'
    },
    {
      id: 'accessory_cephalic',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'ساعد خلفی',
      nameFa: 'ورید سفالیک فرعی (Accessory Cephalic)',
      shortNameFa: 'سفالیک فرعی',
      nameEn: 'Accessory Cephalic Vein',
      zoneFa: 'بخش میانی-رادیال ساعد خلفی',
      diameterMm: 2.8,
      depthMm: 2.2,
      optimalAngleMin: 12,
      optimalAngleMax: 25,
      rollingTendency: 0.50,
      fragility: 0.42,
      recommendedGauges: ['20G', '22G'],
      maxSafeGauge: '20G',
      valvePositionPct: 64,
      cautionFa: 'مسیر بلند روی خلف ساعد و جایگزین مناسب در صورت آسیب رگ‌های پشت دست؛ دارای دریچه در میانه مسیر.'
    },
    {
      id: 'basilic_dorsal',
      surface: 'dorsal',
      selectable: true,
      groupFa: 'ساعد خلفی',
      nameFa: 'ورید بازیلیک خلفی (Basilic — Dorsal)',
      shortNameFa: 'بازیلیک خلفی',
      nameEn: 'Basilic Vein (Dorsal)',
      zoneFa: 'بخش اولنار ساعد خلفی',
      diameterMm: 3.2,
      depthMm: 2.8,
      optimalAngleMin: 14,
      optimalAngleMax: 28,
      rollingTendency: 0.52,
      fragility: 0.36,
      recommendedGauges: ['20G', '22G'],
      maxSafeGauge: '18G',
      valvePositionPct: 66,
      cautionFa: 'در حاشیه اولنار خلف ساعد قرار دارد و به دلیل تحرک بافت زیرجلدی نیازمند کشش مناسب پوست است.'
    },
    {
      id: 'dorsal_network_comm',
      surface: 'dorsal',
      selectable: false,
      isBranch: true,
      groupFa: 'شاخه‌های ارتباطی',
      nameFa: 'شاخه ارتباطی شبکه خلفی ساعد',
      shortNameFa: 'ارتباطی خلفی ساعد',
      nameEn: 'Dorsal Network Communicating Branch',
      zoneFa: 'خلف ساعد',
      diameterMm: 1.5,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.72,
      fragility: 0.76,
      recommendedGauges: ['24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 50,
      cautionFa: 'شاخه ارتباطی باریک در شبکه وریدی خلف ساعد.'
    },
    {
      id: 'dorsal_trib_radial_branch',
      surface: 'dorsal',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی رادیال پشت دست (Radial Dorsal Tributary)',
      shortNameFa: 'فرعی رادیال پشت دست',
      nameEn: 'Radial Dorsal Tributary Vein',
      zoneFa: 'انشعاب فرعی رادیال پشت دست',
      diameterMm: 1.9,
      depthMm: 1.5,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.70,
      fragility: 0.68,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 58,
      cautionFa: 'شاخه فرعی سطحی که بین متاکارپال‌ها و سفالیک خلفی قرار می‌گیرد؛ در جوانان پررگ و قابل استفاده با ۲۲G/۲۴G است.'
    },
    {
      id: 'dorsal_trib_intermetacarpal',
      surface: 'dorsal',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی بین‌متاکارپال (Intermetacarpal Tributary)',
      shortNameFa: 'فرعی بین‌متاکارپال',
      nameEn: 'Intermetacarpal Tributary Vein',
      zoneFa: 'شبکه فرعی میانی پشت دست',
      diameterMm: 1.8,
      depthMm: 1.5,
      optimalAngleMin: 10,
      optimalAngleMax: 19,
      rollingTendency: 0.74,
      fragility: 0.72,
      recommendedGauges: ['24G', '22G'],
      maxSafeGauge: '22G',
      valvePositionPct: 62,
      cautionFa: 'شاخه ارتباطی مایل در پشت دست؛ زاویه کم و آنژیوکت ظریف از پارگی دیواره جلوگیری می‌کند.'
    },
    {
      id: 'dorsal_trib_ulnar_forearm',
      surface: 'dorsal',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی اولنار خلف ساعد (Dorsal Ulnar Tributary)',
      shortNameFa: 'فرعی اولنار ساعد',
      nameEn: 'Dorsal Ulnar Forearm Tributary',
      zoneFa: 'شبکه فرعی خلف ساعد',
      diameterMm: 2.2,
      depthMm: 1.9,
      optimalAngleMin: 10,
      optimalAngleMax: 22,
      rollingTendency: 0.56,
      fragility: 0.52,
      recommendedGauges: ['22G', '20G'],
      maxSafeGauge: '20G',
      valvePositionPct: 60,
      cautionFa: 'شاخه فرعی مستقیم روی خلف ساعد؛ در صورت آسیب رگ‌های پشت دست، مسیر مناسبی برای ۲۲G است.'
    },

    // --- Anterior / Palmar & Antecubital Veins ---
    {
      id: 'median_cubital_main',
      surface: 'anterior',
      selectable: true,
      groupFa: 'گودی آرنج',
      nameFa: 'ورید مدین کوبیتال گودی آرنج (Median Cubital)',
      shortNameFa: 'مدین کوبیتال (گودی آرنج)',
      nameEn: 'Median Cubital Vein',
      zoneFa: 'حفره آنته‌کوبیتال (گودی آرنج)',
      diameterMm: 4.6,
      depthMm: 2.5,
      optimalAngleMin: 12,
      optimalAngleMax: 30,
      rollingTendency: 0.22,
      fragility: 0.20,
      recommendedGauges: ['18G', '20G'],
      maxSafeGauge: '18G',
      valvePositionPct: 58,
      cautionFa: 'قطورترین و پایدارترین هدف برای احیا، بولوس اورژانسی و تزریق سریع؛ مراقب عمق بیش از حد و مجاورت شریان براکیال باشید.'
    },
    {
      id: 'cephalic_anterior',
      surface: 'anterior',
      selectable: true,
      groupFa: 'ساعد قدامی',
      nameFa: 'ورید سفالیک قدامی (Cephalic — Anterior)',
      shortNameFa: 'سفالیک قدامی',
      nameEn: 'Cephalic Vein (Anterior)',
      zoneFa: 'بخش رادیال ساعد قدامی',
      diameterMm: 3.5,
      depthMm: 2.7,
      optimalAngleMin: 12,
      optimalAngleMax: 28,
      rollingTendency: 0.38,
      fragility: 0.28,
      recommendedGauges: ['20G', '18G', '22G'],
      maxSafeGauge: '18G',
      valvePositionPct: 72,
      cautionFa: 'گزینه ایده‌آل برای سرم‌تراپی طولانی‌مدت در ساعد قدامی بدون محدودیت خم شدن مفصل آرنج.'
    },
    {
      id: 'basilic_anterior',
      surface: 'anterior',
      selectable: true,
      groupFa: 'ساعد قدامی',
      nameFa: 'ورید بازیلیک قدامی (Basilic — Anterior)',
      shortNameFa: 'بازیلیک قدامی',
      nameEn: 'Basilic Vein (Anterior)',
      zoneFa: 'بخش اولنار/داخلی ساعد قدامی',
      diameterMm: 3.9,
      depthMm: 3.6,
      optimalAngleMin: 15,
      optimalAngleMax: 32,
      rollingTendency: 0.54,
      fragility: 0.34,
      recommendedGauges: ['20G', '18G', '22G'],
      maxSafeGauge: '18G',
      valvePositionPct: 62,
      cautionFa: 'ورید قطور اما عمیق‌تر در سمت داخلی ساعد و نزدیک شریان براکیال و عصب مدیان؛ از زاویه >۳۵° پرهیز شود.'
    },
    {
      id: 'median_antebrachial',
      surface: 'anterior',
      selectable: true,
      groupFa: 'ساعد قدامی',
      nameFa: 'ورید مدین آنته‌براکیال ساعد (Median Antebrachial)',
      shortNameFa: 'مدین آنته‌براکیال',
      nameEn: 'Median Antebrachial Vein',
      zoneFa: 'خط میانی ساعد قدامی',
      diameterMm: 2.9,
      depthMm: 2.4,
      optimalAngleMin: 12,
      optimalAngleMax: 26,
      rollingTendency: 0.44,
      fragility: 0.40,
      recommendedGauges: ['20G', '22G'],
      maxSafeGauge: '20G',
      valvePositionPct: 66,
      cautionFa: 'ورید میانی سطح قدامی ساعد؛ در بیماران با حجم پایین نیازمند بستن گاروی مناسب برای اتساع کامل است.'
    },
    {
      id: 'median_cephalic_branch',
      surface: 'anterior',
      selectable: true,
      groupFa: 'انشعابات آرنج',
      nameFa: 'شاخه مدین سفالیک (Median Cephalic Branch)',
      shortNameFa: 'مدین سفالیک',
      nameEn: 'Median Cephalic Branch',
      zoneFa: 'بخش خارجی گودی آرنج',
      diameterMm: 3.1,
      depthMm: 2.3,
      optimalAngleMin: 12,
      optimalAngleMax: 26,
      rollingTendency: 0.30,
      fragility: 0.32,
      recommendedGauges: ['20G', '18G', '22G'],
      maxSafeGauge: '18G',
      valvePositionPct: 60,
      cautionFa: 'شاخه ایمن‌تر در گودی آرنج نسبت به سمت داخلی؛ پس از Flashback زاویه را به سرعت بخوابانید.'
    },
    {
      id: 'median_basilic_branch',
      surface: 'anterior',
      selectable: true,
      groupFa: 'انشعابات آرنج',
      nameFa: 'شاخه مدین بازیلیک (Median Basilic Branch)',
      shortNameFa: 'مدین بازیلیک',
      nameEn: 'Median Basilic Branch',
      zoneFa: 'بخش داخلی گودی آرنج',
      diameterMm: 3.3,
      depthMm: 2.5,
      optimalAngleMin: 12,
      optimalAngleMax: 26,
      rollingTendency: 0.34,
      fragility: 0.34,
      recommendedGauges: ['20G', '18G'],
      maxSafeGauge: '18G',
      valvePositionPct: 56,
      cautionFa: 'دقیقاً روی آپونوروز عضله دوسر و در مجاورت شریان براکیال قرار دارد؛ نفوذ بیش از حد عمقی بسیار پرخطر است.'
    },
    {
      id: 'volar_wrist_radial',
      surface: 'anterior',
      selectable: true,
      groupFa: 'وریدهای ولار مچ',
      nameFa: 'ورید ولار مچ دست — رادیال (Volar Wrist Radial)',
      shortNameFa: 'ولار مچ (رادیال)',
      nameEn: 'Volar Wrist Vein (Radial)',
      zoneFa: 'سطح قدامی مچ دست (سمت شست)',
      diameterMm: 2.0,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.68,
      fragility: 0.66,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 68,
      cautionFa: 'ناحیه مچ ولار دردناک‌تر و نزدیک شریان رادیال و تاندون‌های فلکسور است؛ تنها در نبود گزینه ساعد با گیج ظریف اقدام کنید.'
    },
    {
      id: 'volar_wrist_ulnar',
      surface: 'anterior',
      selectable: true,
      groupFa: 'وریدهای ولار مچ',
      nameFa: 'ورید ولار مچ دست — اولنار (Volar Wrist Ulnar)',
      shortNameFa: 'ولار مچ (اولنار)',
      nameEn: 'Volar Wrist Vein (Ulnar)',
      zoneFa: 'سطح قدامی مچ دست (سمت اولنار)',
      diameterMm: 1.9,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.70,
      fragility: 0.68,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '22G',
      valvePositionPct: 70,
      cautionFa: 'پوست حساس و رگ‌های باریک ولار مچ؛ کشش پوست و زاویه کم برای جلوگیری از هماتوم الزامی است.'
    },
    {
      id: 'palmar_superficial_arch',
      surface: 'anterior',
      selectable: false,
      isBranch: true,
      groupFa: 'قوس‌های کف دست',
      nameFa: 'قوس وریدی سطحی کف دست (Superficial Palmar Arch)',
      shortNameFa: 'قوس کف دست (سطحی)',
      nameEn: 'Superficial Palmar Venous Arch',
      zoneFa: 'کف دست',
      diameterMm: 1.6,
      depthMm: 1.8,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.55,
      fragility: 0.75,
      recommendedGauges: ['24G'],
      maxSafeGauge: '24G',
      valvePositionPct: 50,
      cautionFa: 'قوس وریدی کف دست به صورت روتین برای IV محیطی انتخاب نمی‌شود (صرفاً جهت نمایش آناتومیک شبکه وریدی).'
    },
    {
      id: 'palmar_digital_1',
      surface: 'anterior',
      selectable: false,
      isBranch: true,
      groupFa: 'قوس‌های کف دست',
      nameFa: 'شاخه وریدی کف دست — بین‌انگشتی ۱',
      shortNameFa: 'بین‌انگشتی کف دست ۱',
      nameEn: 'Palmar Digital Venous Branch 1',
      zoneFa: 'کف دست',
      diameterMm: 1.4,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.50,
      fragility: 0.80,
      recommendedGauges: ['24G'],
      maxSafeGauge: '24G',
      valvePositionPct: 50,
      cautionFa: 'شاخه وریدی بین‌انگشتی کف دست (نمایش آناتومیک).'
    },
    {
      id: 'palmar_digital_2',
      surface: 'anterior',
      selectable: false,
      isBranch: true,
      groupFa: 'قوس‌های کف دست',
      nameFa: 'شاخه وریدی کف دست — بین‌انگشتی ۲',
      shortNameFa: 'بین‌انگشتی کف دست ۲',
      nameEn: 'Palmar Digital Venous Branch 2',
      zoneFa: 'کف دست',
      diameterMm: 1.4,
      depthMm: 1.7,
      optimalAngleMin: 10,
      optimalAngleMax: 20,
      rollingTendency: 0.50,
      fragility: 0.80,
      recommendedGauges: ['24G'],
      maxSafeGauge: '24G',
      valvePositionPct: 50,
      cautionFa: 'شاخه وریدی بین‌انگشتی کف دست (نمایش آناتومیک).'
    },
    {
      id: 'anterior_trib_m_branch',
      surface: 'anterior',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی M-شکل گودی آرنج (Cubital Accessory Branch)',
      shortNameFa: 'فرعی M-شکل آرنج',
      nameEn: 'Cubital Accessory M-Branch',
      zoneFa: 'شبکه فرعی گودی آرنج',
      diameterMm: 2.5,
      depthMm: 2.1,
      optimalAngleMin: 12,
      optimalAngleMax: 25,
      rollingTendency: 0.36,
      fragility: 0.38,
      recommendedGauges: ['20G', '22G'],
      maxSafeGauge: '20G',
      valvePositionPct: 58,
      cautionFa: 'انشعاب فرعی در الگوی M-شکل گودی آرنج؛ در بیماران جوان بسیار واضح و مناسب برای ۲۰G/۲۲G است.'
    },
    {
      id: 'anterior_trib_radial_forearm',
      surface: 'anterior',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی رادیال ساعد قدامی (Anterior Radial Tributary)',
      shortNameFa: 'فرعی رادیال ساعد',
      nameEn: 'Anterior Radial Forearm Tributary',
      zoneFa: 'انشعاب فرعی رادیال ساعد',
      diameterMm: 2.2,
      depthMm: 2.0,
      optimalAngleMin: 12,
      optimalAngleMax: 24,
      rollingTendency: 0.46,
      fragility: 0.46,
      recommendedGauges: ['22G', '20G'],
      maxSafeGauge: '20G',
      valvePositionPct: 64,
      cautionFa: 'شاخه فرعی متصل به سفالیک قدامی؛ به دلیل دوری از مفصل آرنج برای سرم‌تراپی طولانی راحت است.'
    },
    {
      id: 'anterior_trib_ulnar_forearm',
      surface: 'anterior',
      selectable: true,
      isSecondary: true,
      groupFa: 'رگ‌های فرعی و انشعابات',
      nameFa: 'شاخه فرعی اولنار ساعد قدامی (Anterior Ulnar Tributary)',
      shortNameFa: 'فرعی اولنار ساعد',
      nameEn: 'Anterior Ulnar Forearm Tributary',
      zoneFa: 'انشعاب فرعی اولنار ساعد',
      diameterMm: 2.1,
      depthMm: 2.1,
      optimalAngleMin: 12,
      optimalAngleMax: 24,
      rollingTendency: 0.52,
      fragility: 0.50,
      recommendedGauges: ['22G', '24G'],
      maxSafeGauge: '20G',
      valvePositionPct: 62,
      cautionFa: 'شاخه فرعی ظریف در سمت داخلی ساعد؛ در بیماران چاق با دستگاه رگ‌یاب مادون قرمز به خوبی آشکار می‌شود.'
    }
  ]);

  const IV_PATIENT_PROFILES = Object.freeze([
    {
      id: 'young_athletic',
      titleFa: 'جوان ورزشکار (پررگ و فرعی زیاد)',
      shortFa: 'جوان پررگ',
      ageLabelFa: '۲۶ ساله • ورزشکار',
      badgeFa: 'رگ‌های اصلی و فرعی برجسته',
      skinStyle: 'young',
      armScale: { x: 1.0, y: 0.97, z: 0.98 },
      skinTintHex: 0xd8a180,
      roughness: 0.54,
      sheen: 0.42,
      sheenHex: 0xffd5bd,
      clearcoat: 0.06,
      bumpScale: 0.011,
      veinRadiusMult: 1.20,
      veinVisibility: 1.0,
      veinDepthOffsetMm: -0.20,
      secondaryDensity: 1.0,
      rollingMult: 0.85,
      fragilityMult: 0.78,
      flashbackSpeed: 1.25,
      defaultGaugeDorsal: '20G',
      defaultGaugeAnterior: '18G',
      clinicalNoteFa: 'بیمار ۲۶ ساله با توده چربی زیرجلدی کم و شبکه وریدی بسیار غنی (تنه اصلی + شاخه‌های فرعی متعدد و آناستوموزهای واضح).'
    },
    {
      id: 'elderly_fragile',
      titleFa: 'سالمند (پوست نازک و رگ لغزنده)',
      shortFa: 'سالمند',
      ageLabelFa: '۷۹ ساله • پوست شکننده',
      badgeFa: 'رگ غلتان و شکننده',
      skinStyle: 'elderly',
      armScale: { x: 1.0, y: 0.89, z: 0.91 },
      skinTintHex: 0xdec4af,
      roughness: 0.66,
      sheen: 0.50,
      sheenHex: 0xffe8da,
      clearcoat: 0.03,
      bumpScale: 0.018,
      veinRadiusMult: 0.94,
      veinVisibility: 0.94,
      veinDepthOffsetMm: -0.25,
      secondaryDensity: 0.78,
      rollingMult: 1.72,
      fragilityMult: 1.75,
      flashbackSpeed: 0.78,
      defaultGaugeDorsal: '22G',
      defaultGaugeAnterior: '22G',
      clinicalNoteFa: 'بیمار ۷۹ ساله با پوست نازک، چروک‌های سطحی و بافت همبند شل؛ کشش پوست (Traction) و زاویه کم برای جلوگیری از غلتش و پارگی الزامی است.'
    },
    {
      id: 'obese_edematous',
      titleFa: 'چاق / ادماتوز (رگ عمیق و نامحسوس)',
      shortFa: 'چاق / ادماتوز',
      ageLabelFa: '۵۴ ساله • ادم +۲',
      badgeFa: 'نیازمند رگ‌یاب و لمس',
      skinStyle: 'edematous',
      armScale: { x: 1.0, y: 1.16, z: 1.18 },
      skinTintHex: 0xe3b89c,
      roughness: 0.44,
      sheen: 0.56,
      sheenHex: 0xffe2d2,
      clearcoat: 0.14,
      bumpScale: 0.005,
      veinRadiusMult: 0.92,
      veinVisibility: 0.20,
      veinDepthOffsetMm: 0.80,
      secondaryDensity: 0.62,
      rollingMult: 1.15,
      fragilityMult: 1.08,
      flashbackSpeed: 0.88,
      defaultGaugeDorsal: '22G',
      defaultGaugeAnterior: '20G',
      clinicalNoteFa: 'بافت چربی و ادم زیرجلدی باعث پنهان شدن ظاهری رگ‌ها شده است؛ از دستگاه رگ‌یاب مادون قرمز (Vein Finder) یا لمس انگشت (Palpation) کمک بگیرید.'
    },
    {
      id: 'dehydrated_shock',
      titleFa: 'دهیدراته / شوک (رگ باریک و خوابیده)',
      shortFa: 'دهیدراته',
      ageLabelFa: '۶۲ ساله • هیپوولمی',
      badgeFa: 'رگ خوابیده و کم‌فشار',
      skinStyle: 'dehydrated',
      armScale: { x: 1.0, y: 0.93, z: 0.94 },
      skinTintHex: 0xd1b39e,
      roughness: 0.70,
      sheen: 0.30,
      sheenHex: 0xe7cfc0,
      clearcoat: 0.02,
      bumpScale: 0.014,
      veinRadiusMult: 0.74,
      veinVisibility: 0.48,
      veinDepthOffsetMm: 0.25,
      secondaryDensity: 0.68,
      rollingMult: 1.38,
      fragilityMult: 1.65,
      flashbackSpeed: 0.48,
      defaultGaugeDorsal: '24G',
      defaultGaugeAnterior: '22G',
      clinicalNoteFa: 'کاهش حجم داخل عروقی باعث کلاپس رگ‌های اصلی و فرعی شده است؛ بستن گارو، استفاده از رگ‌یاب و پیشروی آرام سوزن برای جلوگیری از پارگی کف رگ ضروری است.'
    }
  ]);

  function getIvPatientProfileMeta(profileId) {
    const id = String(profileId || '').trim();
    for (let i = 0; i < IV_PATIENT_PROFILES.length; i++) {
      if (IV_PATIENT_PROFILES[i].id === id) return IV_PATIENT_PROFILES[i];
    }
    return IV_PATIENT_PROFILES[0];
  }

  const IV_DUAL_SURFACE_SCENARIOS = Object.freeze([
    {
      id: 'dorsal_elderly_rolling',
      surface: 'dorsal',
      titleFa: 'سالمند با رگ‌های غلتان پشت دست',
      difficultyFa: 'متوسط',
      rollingMult: 1.72,
      fragilityMult: 1.75,
      depthOffsetMm: -0.25,
      flashbackSpeed: 0.78,
      tremorAmp: 0.14,
      recommendedGauges: ['22G', '24G'],
      recommendedVeinId: 'dorsal_arch_radial',
      descFa: 'بیمار ۷۹ ساله با پوست نازک و بافت زیرجلدی شل در پشت دست؛ رگ‌های قوس خلفی و متاکارپال بدون کشش پوست (Skin Traction) سریعاً زیر سوزن می‌غلتند و با گیج ۱۸G پاره می‌شوند.'
    },
    {
      id: 'dorsal_dehydrated_metacarpal',
      surface: 'dorsal',
      titleFa: 'بیمار دهیدراته با رگ‌های شکننده متاکارپال',
      difficultyFa: 'سخت',
      rollingMult: 1.38,
      fragilityMult: 1.68,
      depthOffsetMm: 0.15,
      flashbackSpeed: 0.48,
      tremorAmp: 0.08,
      recommendedGauges: ['22G', '24G'],
      recommendedVeinId: 'metacarpal_2_radial',
      descFa: 'بیمار با دهیدراتاسیون متوسط و رگ‌های باریک و شکننده متاکارپال؛ بستن دقیق گارو برای پر شدن رگ‌ها و انتخاب گیج ظریف ۲۲G/۲۴G جهت پیشگیری از Blown Vein ضروری است.'
    },
    {
      id: 'anterior_emergency_cubital',
      surface: 'anterior',
      titleFa: 'رگ‌گیری اورژانسی در گودی آرنج (Median Cubital)',
      difficultyFa: 'چالش اورژانس',
      rollingMult: 1.15,
      fragilityMult: 1.05,
      depthOffsetMm: 0.10,
      flashbackSpeed: 1.15,
      tremorAmp: 0.42,
      recommendedGauges: ['18G', '20G'],
      recommendedVeinId: 'median_cubital_main',
      descFa: 'بیمار اورژانسی نیازمند دسترسی وریدی سریع با قطر بالا (۱۸G یا ۲۰G) جهت بولوس مایعات/داروهای حیاتی در ورید برجسته Median Cubital گودی آرنج.'
    },
    {
      id: 'anterior_low_volume_forearm',
      surface: 'anterior',
      titleFa: 'بیمار با حجم پایین در ساعد قدامی',
      difficultyFa: 'سخت',
      rollingMult: 1.28,
      fragilityMult: 1.32,
      depthOffsetMm: 0.45,
      flashbackSpeed: 0.50,
      tremorAmp: 0.12,
      recommendedGauges: ['20G', '22G'],
      recommendedVeinId: 'cephalic_anterior',
      descFa: 'بیمار دچار هیپوولمی با رگ‌های کم‌حجم و کلاپس در سطح قدامی ساعد؛ بدون بستن گارو برگشت خون بسیار کند است و انتخاب ورید سفالیک قدامی یا مدین آنته‌براکیال ارجح می‌باشد.'
    },
    {
      id: 'dorsal_young_athletic',
      surface: 'dorsal',
      titleFa: 'جوان ورزشکار با رگ‌های برجسته و فرعی پرتعداد',
      difficultyFa: 'استاندارد',
      rollingMult: 0.86,
      fragilityMult: 0.78,
      depthOffsetMm: -0.20,
      flashbackSpeed: 1.25,
      tremorAmp: 0.02,
      recommendedGauges: ['20G', '22G'],
      recommendedVeinId: 'dorsal_arch_center',
      descFa: 'بیمار ۲۶ ساله ورزشکار با شبکه غنی رگ‌های اصلی و فرعی در پشت دست و ساعد خلفی؛ مناسب برای تمرین هدف‌گیری دقیق روی شاخه‌های اصلی و فرعی.'
    },
    {
      id: 'anterior_obese_deep',
      surface: 'anterior',
      titleFa: 'بیمار چاق/ادماتوز با رگ‌های عمیق نامحسوس',
      difficultyFa: 'پیشرفته',
      rollingMult: 1.15,
      fragilityMult: 1.08,
      depthOffsetMm: 0.80,
      flashbackSpeed: 0.88,
      tremorAmp: 0.06,
      recommendedGauges: ['20G', '18G'],
      recommendedVeinId: 'median_cubital_main',
      descFa: 'بیمار با ادم و بافت زیرجلدی ضخیم در گودی آرنج؛ رگ‌ها با چشم غیرمسلح کمرنگ هستند و یافتن آن‌ها با دستگاه رگ‌یاب مادون قرمز یا لمس (Palpation) انجام می‌شود.'
    }
  ]);

  function getIvVeinsBySurface(surface) {
    const s = surface === 'anterior' ? 'anterior' : 'dorsal';
    return IV_DUAL_SURFACE_VEINS.filter((v) => v.surface === s);
  }

  function getIvScenariosBySurface(surface) {
    const s = surface === 'anterior' ? 'anterior' : 'dorsal';
    return IV_DUAL_SURFACE_SCENARIOS.filter((sc) => sc.surface === s);
  }

  const IV_VEIN_ALIASES = Object.freeze({
    metacarpal_1: 'metacarpal_1_thumb',
    metacarpal_2: 'metacarpal_2_radial',
    metacarpal_3: 'metacarpal_3_mid',
    metacarpal_4: 'metacarpal_4_ulnar',
    median_cubital: 'median_cubital_main',
    median_cephalic: 'median_cephalic_branch',
    median_basilic: 'median_basilic_branch',
    palmar_arch_superficial: 'palmar_superficial_arch'
  });

  function getIvVeinMeta(veinId) {
    const rawId = String(veinId || 'cephalic').trim();
    const id = IV_VEIN_ALIASES[rawId] || rawId;
    for (let i = 0; i < IV_DUAL_SURFACE_VEINS.length; i++) {
      if (IV_DUAL_SURFACE_VEINS[i].id === id) return IV_DUAL_SURFACE_VEINS[i];
    }
    for (let i = 0; i < IV_VEINS_CATALOG.length; i++) {
      if (IV_VEINS_CATALOG[i].id === rawId || IV_VEINS_CATALOG[i].id === id) return IV_VEINS_CATALOG[i];
    }
    return IV_VEINS_CATALOG[1];
  }

  function getIvGaugeMeta(gauge) {
    const g = String(gauge || '20G').trim().toUpperCase();
    for (let i = 0; i < IV_GAUGES_CATALOG.length; i++) {
      if (IV_GAUGES_CATALOG[i].gauge === g) return IV_GAUGES_CATALOG[i];
    }
    return IV_GAUGES_CATALOG[1];
  }

  function getIvScenarioMeta(scenarioId) {
    const id = String(scenarioId || 'normal_adult').trim();
    for (let i = 0; i < IV_DUAL_SURFACE_SCENARIOS.length; i++) {
      if (IV_DUAL_SURFACE_SCENARIOS[i].id === id) return IV_DUAL_SURFACE_SCENARIOS[i];
    }
    for (let i = 0; i < IV_SCENARIOS_CATALOG.length; i++) {
      if (IV_SCENARIOS_CATALOG[i].id === id) return IV_SCENARIOS_CATALOG[i];
    }
    return IV_SCENARIOS_CATALOG[0];
  }

  /**
   * Computes real-time 3D lumen entry & blood flashback state while the player
   * adjusts insertion angle, needle depth, and skin traction on the live canvas.
   */
  function computeLiveFlashbackState(params) {
    const p = params || {};
    const vein = getIvVeinMeta(p.veinId);
    const gauge = getIvGaugeMeta(p.gauge);
    const scen = getIvScenarioMeta(p.scenarioId);
    const angle = Number.isFinite(Number(p.insertionAngleDeg)) ? Number(p.insertionAngleDeg) : 18;
    const depth = Number.isFinite(Number(p.needleDepthMm)) ? Number(p.needleDepthMm) : 0;
    const tourniquet = Boolean(p.tourniquetApplied);
    const traction = Boolean(p.skinTraction);
    const lateralErr = Math.abs(Number(p.lateralAimErrorMm) || 0);

    const prof = p.patientProfileId ? getIvPatientProfileMeta(p.patientProfileId) : null;
    const isLowVolume =
      scen.id === 'dehydrated_shock' ||
      scen.id === 'dorsal_dehydrated_metacarpal' ||
      scen.id === 'anterior_low_volume_forearm' ||
      (prof && prof.id === 'dehydrated_shock');
    const radiusMult = prof ? prof.veinRadiusMult : 1.0;
    const depthOffset = prof ? prof.veinDepthOffsetMm : (scen.depthOffsetMm || 0);
    const rollingFactor = prof ? prof.rollingMult : (scen.rollingMult || 1.0);

    const dilationMult = (tourniquet ? 1.28 : (isLowVolume ? 0.68 : 0.85)) * radiusMult;
    const effectiveDiameter = Number((vein.diameterMm * dilationMult).toFixed(2));
    const topWallDepth = Math.max(0.9, Number((vein.depthMm + depthOffset - effectiveDiameter * 0.42).toFixed(2)));
    const bottomWallDepth = Number((topWallDepth + effectiveDiameter * 1.15).toFixed(2));

    const rad = (Math.max(3, Math.min(60, angle)) * Math.PI) / 180;
    const verticalTipDepth = Number((depth * Math.sin(rad) * 1.65).toFixed(2));

    const effectiveRolling = vein.rollingTendency * rollingFactor * (traction ? 0.18 : 1.0);
    const willRollAway = !traction && (effectiveRolling >= 0.62 || (effectiveRolling >= 0.42 && lateralErr > 0.9)) && depth >= 1.8;
    const veinRollOffsetMm = willRollAway ? Number(((effectiveRolling * 2.6) + lateralErr * 0.5).toFixed(2)) : (traction ? 0 : Number((effectiveRolling * 0.45).toFixed(2)));

    const minEntryAngle = scen.id === 'edematous_deep' ? Math.max(13, vein.optimalAngleMin) : Math.min(10, vein.optimalAngleMin);
    const tooShallow = angle < minEntryAngle;
    const tooSteep = angle > 35;
    const missedLaterally = lateralErr > (effectiveDiameter * 0.65);

    const enteredLumen = !tooShallow && !willRollAway && !missedLaterally && verticalTipDepth >= topWallDepth;
    const piercedPosterior = enteredLumen && (verticalTipDepth > bottomWallDepth || (tooSteep && verticalTipDepth >= topWallDepth + effectiveDiameter * 0.65));
    const inLumenNow = enteredLumen && !piercedPosterior;

    let flashbackLevel = 0;
    if (inLumenNow) {
      const pressureFactor = tourniquet ? 1.0 : 0.48;
      flashbackLevel = Math.min(1, Number((0.65 * pressureFactor * scen.flashbackSpeed + 0.35).toFixed(2)));
    } else if (piercedPosterior) {
      flashbackLevel = 0.18; // Residual dark drop after losing lumen
    }

    return {
      veinId: vein.id,
      gauge: gauge.gauge,
      effectiveDiameter,
      topWallDepth,
      bottomWallDepth,
      verticalTipDepth,
      willRollAway,
      veinRollOffsetMm,
      tooShallow,
      tooSteep,
      enteredLumen,
      inLumenNow,
      piercedPosterior,
      flashbackLevel
    };
  }

  /**
   * Evaluates a completed venipuncture attempt across all 8 real-world clinical
   * failure modes + full success, returning anatomical debriefing in Persian
   * and a ready-to-insert Nurse's Note entry.
   */
  function evaluateVenipunctureAttempt(params) {
    const p = params || {};
    const vein = getIvVeinMeta(p.veinId);
    const gauge = getIvGaugeMeta(p.gauge);
    const scen = getIvScenarioMeta(p.scenarioId);

    const tourniquetApplied = Boolean(p.tourniquetApplied);
    const tourniquetReleased = Boolean(p.tourniquetReleasedBeforeFlush);
    const antisepticPrepped = Boolean(p.antisepticPrepped);
    const skinTraction = Boolean(p.skinTraction);

    const insertionAngleDeg = Number.isFinite(Number(p.insertionAngleDeg)) ? Number(p.insertionAngleDeg) : 18;
    const flattenedAngleDeg = Number.isFinite(Number(p.flattenedAngleDeg)) ? Number(p.flattenedAngleDeg) : Math.min(insertionAngleDeg, 14);
    const needleDepthMm = Number.isFinite(Number(p.needleDepthMm)) ? Number(p.needleDepthMm) : 4.2;
    const lateralAimErrorMm = Math.abs(Number(p.lateralAimErrorMm) || 0);
    const catheterAdvancementPct = Number.isFinite(Number(p.catheterAdvancementPct)) ? Number(p.catheterAdvancementPct) : 100;
    const styletRetractedPct = Number.isFinite(Number(p.styletRetractedPct)) ? Number(p.styletRetractedPct) : 100;
    const forcedAtValve = Boolean(p.hitValveZone);

    const live = computeLiveFlashbackState({
      veinId: vein.id,
      gauge: gauge.gauge,
      scenarioId: scen.id,
      patientProfileId: p.patientProfileId,
      insertionAngleDeg,
      needleDepthMm,
      tourniquetApplied,
      skinTraction,
      lateralAimErrorMm
    });

    const isFragileScenario = scen.id === 'fragile_elderly' || scen.id === 'dorsal_elderly_rolling' || scen.id === 'dorsal_dehydrated_metacarpal';
    const isDelicateHandVein = vein.id === 'dorsal_arch' || vein.id.startsWith('dorsal_arch_') || vein.id.startsWith('metacarpal_') || vein.id.startsWith('volar_wrist_');

    const isGaugeTooLargeForVein =
      (gauge.outerDiameterMm >= vein.diameterMm * 0.58) ||
      (isDelicateHandVein && gauge.gauge === '18G') ||
      (isFragileScenario && (gauge.gauge === '18G' || (isDelicateHandVein && gauge.gauge === '20G')));

    let outcomeCode = 'success';
    let ok = true;
    let flashbackAchieved = live.enteredLumen;
    let hematomaSeverity = 0;
    let titleFa = 'موفقیت کامل رگ‌گیری (Successful IV Cannulation)';
    let anatomicalWhyFa = '';
    let wrongStepFa = 'بدون خطای بحرانی — تمامی مراحل استاندارد رعایت شد.';
    let correctionFa = 'ادامه فیکس کردن پانسمان شفاف (Tegaderm)، ثبت تاریخ/ساعت و گیج آنژیوکت روی چسب.';

    // 1. Shallow Angle / Subcutaneous Miss (< 10° or too shallow for edematous tissue)
    if (live.tooShallow || (!live.enteredLumen && insertionAngleDeg < 10)) {
      ok = false;
      outcomeCode = 'shallow_angle';
      flashbackAchieved = false;
      hematomaSeverity = 0.08;
      titleFa = 'زاویه بسیار کم و ماندن در بافت زیرپوستی (Shallow Angle / Subcutaneous Miss)';
      anatomicalWhyFa = `زاویه ورود آنژیوکت ${insertionAngleDeg}° انتخاب شد که کمتر از حداقل زاویه نفوذ به فاسیای سطحی و دیواره قدامی ${vein.shortNameFa} (${scen.id === 'edematous_deep' ? '۱۴° در اندام ادماتو' : '۱۰°'}) است؛ نوک سوزن در لایه درم/زیرجلد بالای رگ متوقف شد و وارد لومن ورید نگردید (بدون Flashback).`;
      wrongStepFa = 'تنظیم زاویه ورود بیش از حد خوابیده قبل از عبور از دیواره قدامی رگ.';
      correctionFa = `ابتدا با زاویه ${vein.optimalAngleMin}° تا ${vein.optimalAngleMax}° وارد پوست و دیواره قدامی رگ شوید، و تنها پس از مشاهده برگشت خون (Flashback) زاویه را به ۱۰°–۱۵° کاهش دهید.`;
    }
    // 2. Rolling Vein (Unanchored superficial vein slips laterally under needle bevel)
    else if (live.willRollAway || (!skinTraction && lateralAimErrorMm > 1.2)) {
      ok = false;
      outcomeCode = 'rolling_vein';
      flashbackAchieved = false;
      hematomaSeverity = 0.22;
      titleFa = 'فرار کردن و غلتیدن رگ زیر سوزن (Rolling Vein)';
      anatomicalWhyFa = `به دلیل عدم اعمال کشش پوست (Skin Traction) با دست غیرغالب در ۵ سانتی‌متری دیستال محل ورود، ${vein.shortNameFa} به میزان ${live.veinRollOffsetMm} میلی‌متر به طرفین لغزید و نوک سوزن بدون ورود به لومن از کنار دیواره رگ عبور کرد.`;
      wrongStepFa = 'عدم تثبیت و کشش پوست (Skin Traction) پیش از ورود نوک سوزن به رگ مستعد غلتش.';
      correctionFa = 'قبل از ورود سوزن، حتماً کلید «کشش پوست با دست غیرغالب (Skin Traction)» را فعال کنید تا بافت زیرجلدی و ورید در محور طولی مهار شوند.';
    }
    // 3. Steep Angle / Posterior Wall Hit (> 35°)
    else if (insertionAngleDeg > 35) {
      ok = false;
      outcomeCode = 'steep_angle';
      flashbackAchieved = true;
      hematomaSeverity = tourniquetApplied ? 0.78 : 0.48;
      titleFa = 'زاویه بیش از حد تند و سوراخ شدن دیواره خلفی (Steep Angle > 35°)';
      anatomicalWhyFa = `زاویه ورود ${insertionAngleDeg}° بیش از حد عمودی بود؛ نوک تیز سوزن فلزی پس از سوراخ کردن دیواره قدامی، با شیب تند مستقیماً از دیواره خلفی (کف رگ) نیز عبور کرد و باعث نشت فوری خون به فضای زیرجلدی شد.`;
      wrongStepFa = `ورود با زاویه تند (${insertionAngleDeg}°) به جای بازه ایمن ${vein.optimalAngleMin}°–${vein.optimalAngleMax}°.`;
      correctionFa = `زاویه ورود را بین ${vein.optimalAngleMin}° تا ${vein.optimalAngleMax}° تنظیم کنید و به محض دیدن اولین قطره خون در محفظه Flashback، زاویه را موازی پوست بخوابانید.`;
    }
    // 4. Blown Vein / Through-and-Through Puncture (Excessive needle depth or oversized gauge rupturing fragile wall)
    else if (live.piercedPosterior || (isGaugeTooLargeForVein && isFragileScenario)) {
      ok = false;
      outcomeCode = 'blown_vein';
      flashbackAchieved = true;
      hematomaSeverity = tourniquetApplied ? 0.85 : 0.55;
      titleFa = 'پارگی دیواره خلفی رگ (Blown Vein / Through-and-Through)';
      anatomicalWhyFa = live.piercedPosterior
        ? `عمق نفوذ عمودی سوزن (${live.verticalTipDepth} mm) از کف لومن ${vein.shortNameFa} (${live.bottomWallDepth} mm) فراتر رفت؛ پس از مشاهده اولیه Flashback، سوزن از دیواره پشتی رگ خارج شد و برگشت خون متوقف گردید.`
        : `استفاده از آنژیوکت قطور ${gauge.gauge} (${gauge.outerDiameterMm} mm) در رگ شکننده ${vein.shortNameFa} با قطر ${vein.diameterMm} mm موجب پارگی دیواره عروقی و Blown Vein شد.`;
      wrongStepFa = live.piercedPosterior
        ? 'پیشروی بیش از حد سوزن در عمق بدون خواباندن زاویه پس از مشاهده Flashback.'
        : `انتخاب گیج نامناسب (${gauge.gauge}) برای رگ ظریف و شکننده.`;
      correctionFa = live.piercedPosterior
        ? 'به محض مشاهده Flashback، پیشروی سوزن فلزی را متوقف کنید، زاویه را به ۱۰°–۱۵° کاهش دهید و فقط غلاف پلاستیکی کانولا را به داخل لومن سر دهید.'
        : `برای این رگ و سناریو از آنژیوکت ${vein.recommendedGauges.join(' یا ')} استفاده نمایید.`;
    }
    // 5. Advancing Steel Needle Instead of Catheter / Stylet Misuse
    else if (styletRetractedPct < 40 || catheterAdvancementPct < 65) {
      ok = false;
      outcomeCode = 'stylet_misuse';
      flashbackAchieved = true;
      hematomaSeverity = styletRetractedPct < 40 ? 0.72 : 0.45;
      titleFa = 'خطا در پیش بردن سوزن فلزی به جای غلاف کانولا (Stylet Misuse)';
      anatomicalWhyFa = styletRetractedPct < 40
        ? `پس از مشاهده برگشت خون در محفظه، سوزن فلزی تیز (Stylet) تنها ${styletRetractedPct}% عقب کشیده شد و همراه کانولا به جلو رانده شد که نوک برنده آن دیواره داخل ورید را خراش داده و پاره کرد.`
        : `غلاف پلاستیکی نرم کانولا تنها ${catheterAdvancementPct}% وارد لومن رگ شد و بخش اصلی کاتتر بیرون از دیواره رگ باقی ماند.`;
      wrongStepFa = 'عدم تفکیک حرکت «جلو راندن کانولای پلاستیکی (Catheter Slide)» از «عقب کشیدن سوزن فلزی (Stylet Retract)».';
      correctionFa = 'پس از رویت Flashback و ۱ تا ۲ میلی‌متر ورود هود، سوزن فلزی را ثابت نگه داشته یا به عقب بکشید (۱۰۰٪) و هم‌زمان غلاف پلاستیکی رنگی را تا هاب (۱۰۰٪) داخل رگ هدایت کنید.';
    }
    // 6. Valves / Bifurcation Resistance (Forcing catheter at steep angle into valve)
    else if (forcedAtValve || (flattenedAngleDeg > 24 && catheterAdvancementPct >= 70)) {
      ok = false;
      outcomeCode = 'valve_resistance';
      flashbackAchieved = true;
      hematomaSeverity = 0.42;
      titleFa = 'برخورد به دریچه وریدی و تا شدن کانولا (Valve / Bifurcation Resistance)';
      anatomicalWhyFa = `در مسیر پیشروی کانولا در ${vein.shortNameFa} (در حدود ${vein.valvePositionPct}% طول مسیر)، نوک کانولا با زاویه ${flattenedAngleDeg}° به دریچه وریدی/انشعاب برخورد کرد و به علت عدم کاهش زاویه به ۱۰°–۱۵° دچار مقاومت و Kinking شد.`;
      wrongStepFa = 'فشار دادن کانولا با زاویه بالا در ناحیه دریچه وریدی بدون خواباندن آنژیوکت.';
      correctionFa = 'هنگام احساس مقاومت دریچه، زاویه آنژیوکت را کاملاً موازی پوست (۱۰° تا ۱۵°) بخوابانید، پوست را بکشید و کانولا را به آرامی یا هم‌زمان با فلاش نرمال‌سالین به جلو هدایت کنید.';
    }
    // 7. Hematoma / Infiltration (Wall punctured/leaking while tourniquet remains tight or lateral miss)
    else if (!live.inLumenNow || (isGaugeTooLargeForVein && tourniquetApplied && !tourniquetReleased)) {
      ok = false;
      outcomeCode = 'hematoma_infiltration';
      flashbackAchieved = live.enteredLumen;
      hematomaSeverity = 0.92;
      titleFa = 'تشکیل هماتوم و نشت زیرجلدی (Hematoma & Infiltration)';
      anatomicalWhyFa = `به دنبال آسیب دیواره ${vein.shortNameFa} در حالی که گارو (Tourniquet) بسته بود و فشار وریدی دیستال بالا قرار داشت، خون وریدی به سرعت در بافت زیرجلدی اطراف محل ورود تجمع یافته و گنبد هماتوم دردناک ایجاد کرد.`;
      wrongStepFa = 'خروج نوک سوزن از مسیر لومن همراه با باقی ماندن فشار گارو.';
      correctionFa = 'در صورت مشاهده تورم/هماتوم، بلافاصله گارو را باز کنید، کانولا را خارج کرده و با گاز استریل به مدت ۲ تا ۳ دقیقه فشار مستقیم اعمال نمایید و رگ‌گیری مجدد را در اندام مقابل یا پروگزیمال‌تر انجام دهید.';
    }
    // 8. Forgotten Tourniquet on Release / Gauge Mismatch
    else if (!tourniquetReleased || !tourniquetApplied || isGaugeTooLargeForVein) {
      ok = false;
      outcomeCode = 'tourniquet_or_gauge_error';
      flashbackAchieved = true;
      hematomaSeverity = !tourniquetReleased ? 0.64 : 0.28;
      if (!tourniquetReleased) {
        titleFa = 'فراموشی باز کردن گارو پیش از فلاش و تثبیت (Forgotten Tourniquet Release)';
        anatomicalWhyFa = `کانولا با موفقیت وارد لومن ${vein.shortNameFa} شد، اما گارو (Tourniquet) پیش از تزریق فلاش نرمال‌سالین و فیکس کردن باز نشد؛ افزایش فشار وریدی پشت گارو باعث پس زدن خون و نشت اطراف محل ورود کاتتر گردید.`;
        wrongStepFa = 'باز نکردن گارو قبل از اتصال سرم/فلاش نهایی.';
        correctionFa = 'بلافاصله پس از هدایت کامل کانولای پلاستیکی به داخل رگ و قبل از خارج کردن کامل ماندن فلزی و فلاش کردن، گارو را باز کنید.';
      } else if (!tourniquetApplied) {
        titleFa = 'اقدام به رگ‌گیری بدون بستن گارو و اتساع وریدی (Missed Tourniquet Application)';
        anatomicalWhyFa = `بدون بستن گارو در ۱۰–۱۵ سانتی‌متری بالای محل رگ‌گیری، فشار وریدی و قطر ${vein.shortNameFa} ناکافی بود و دیواره رگ در برابر ورود کانولا کلاپس کرد.`;
        wrongStepFa = 'شروع رگ‌گیری قبل از بستن گارو و برجسته‌سازی ورید.';
        correctionFa = 'ابتدا گارو را ببندید تا ورید متسع و قابل لمس شود، سپس پس از ورود کانولا گارو را باز نمایید.';
      } else {
        titleFa = `عدم تطابق سایز آنژیوکت (${gauge.gauge}) با قطر رگ (Gauge Mismatch)`;
        anatomicalWhyFa = `آنژیوکت ${gauge.gauge} (قطر خارجی ${gauge.outerDiameterMm} mm) برای ${vein.shortNameFa} با قطر ${vein.diameterMm} mm بیش از حد قطور است و با انسداد جریان خون اطراف کاتتر، ریسک فلبیت مکانیکی و ترومبوز را به شدت افزایش می‌دهد.`;
        wrongStepFa = `انتخاب گیج ${gauge.gauge} برای رگ ظریف پشت دست/سالمند.`;
        correctionFa = `برای ${vein.shortNameFa} از گیج‌های استاندارد ${vein.recommendedGauges.join(' یا ')} استفاده کنید تا جریان خون در اطراف کانولا (Hemodilution) حفظ شود.`;
      }
    } else {
      // Full Success!
      anatomicalWhyFa = `آنژیوکت ${gauge.gauge} (${gauge.colorNameFa}) با زاویه دقیق ${insertionAngleDeg}° و اعمال کشش پوست وارد لومن ${vein.shortNameFa} شد. پس از مشاهده برگشت خون واضح (Flashback)، زاویه به ${flattenedAngleDeg}° کاهش یافت، غلاف کانولا ۱۰۰٪ وارد رگ شد، ماندن فلزی خارج گردید و گارو به موقع باز شد.`;
    }

    const placementSucceeded = ok;
    if (ok && !antisepticPrepped) {
      ok = false;
      outcomeCode = 'aseptic_technique';
      titleFa = 'نقض آماده‌سازی آسپتیک پوست';
      anatomicalWhyFa = 'ورود کانولا از نظر فنی در لومن انجام شده است، اما آماده‌سازی آسپتیک پوست ثبت نشده؛ بنابراین این تلاش نباید به‌عنوان رگ‌گیری کامل و آسپتیک ارزیابی شود.';
      wrongStepFa = 'ورود سوزن پیش از آماده‌سازی و خشک‌شدن محل طبق پروتکل مرکز.';
      correctionFa = 'توقف و ارزیابی وضعیت طبق پروتکل کنترل عفونت مرکز؛ نتیجه را به‌عنوان اقدام آسپتیک صحیح ثبت نکنید.';
    }

    // Calculate Clinical Mastery Score (0..100)
    let score = ok ? 92 : 38;
    if (antisepticPrepped) score += 4;
    else score -= 15;
    if (skinTraction) score += 2;
    else score -= 12;
    if (vein.recommendedGauges.includes(gauge.gauge) && scen.recommendedGauges.includes(gauge.gauge)) {
      score += 2;
    } else if (isGaugeTooLargeForVein) {
      score -= 18;
    }
    score = Math.max(5, Math.min(100, Math.round(score)));

    const nowTime = (() => {
      try { return new Date().toTimeString().slice(0, 5); } catch (e) { return '08:00'; }
    })();

    const nursingNoteFa = placementSucceeded
      ? antisepticPrepped
        ? `ساعت ${nowTime}: رگ‌گیری محیطی (PIV) با آنژیوکت سایز ${gauge.gauge} (${gauge.colorNameFa}) در ناحیه ${vein.zoneFa} (${vein.shortNameFa}) با رعایت آماده‌سازی آسپتیک انجام شد. برگشت خون (Flashback) مشاهده شد. وضعیت فلاش، فیکساسیون و بازشدن گارو باید مطابق اقدامات انجام‌شده و پروتکل مرکز ثبت شود.`
        : `ساعت ${nowTime}: ورود کانولا ${gauge.gauge} در ${vein.shortNameFa} از نظر فنی به لومن رسید، اما آماده‌سازی آسپتیک پیش از ورود انجام/ثبت نشد؛ این تلاش به‌عنوان رگ‌گیری آسپتیک موفق ثبت نشود و اقدام بعدی طبق پروتکل کنترل عفونت مرکز ارزیابی گردد.`
      : `ساعت ${nowTime}: تلاش جهت تعبیه آنژیوکت ${gauge.gauge} در ${vein.shortNameFa} (${vein.zoneFa}) با مشکل «${titleFa}» مواجه شد. وضعیت گارو، خارج‌کردن کانولا، کنترل خونریزی و اقدام بعدی باید بر اساس اقدامات واقعاً انجام‌شده و پروتکل مرکز مستند شود.`;

    return {
      ok,
      outcomeCode,
      score,
      surface: vein.surface || scen.surface || 'dorsal',
      veinId: vein.id,
      veinNameFa: vein.nameFa,
      veinShortFa: vein.shortNameFa,
      gauge: gauge.gauge,
      gaugeColorFa: gauge.colorNameFa,
      gaugeHex: gauge.hex,
      scenarioId: scen.id,
      scenarioTitleFa: scen.titleFa,
      flashbackAchieved,
      hematomaSeverity,
      veinRollOffsetMm: live.veinRollOffsetMm,
      insertionAngleDeg,
      flattenedAngleDeg,
      needleDepthMm,
      catheterAdvancementPct,
      styletRetractedPct,
      antisepticPrepped,
      tourniquetApplied,
      tourniquetReleased,
      skinTraction,
      titleFa,
      anatomicalWhyFa,
      wrongStepFa,
      correctionFa,
      nursingNoteFa
    };
  }

  function evaluateIvFlushAttempt(params) {
    const p = params || {};
    const placementOutcomeCode = String(p.placementOutcomeCode || '');
    const catheterAdvancementPct = Number(p.catheterAdvancementPct);

    if (p.tourniquetTight) {
      return {
        outcomeCode: 'tourniquet_tight',
        plungerTravelPct: 0,
        swelling: false
      };
    }

    const infiltrationOutcomes = [
      'blown_vein',
      'hematoma_infiltration',
      'rolling_vein',
      'shallow_angle',
      'stylet_misuse'
    ];
    if (
      p.forceInfiltration ||
      p.piercedPosterior ||
      p.dislodged ||
      p.cannulaInLumen !== true ||
      !Number.isFinite(catheterAdvancementPct) ||
      catheterAdvancementPct < 55 ||
      infiltrationOutcomes.includes(placementOutcomeCode)
    ) {
      return {
        outcomeCode: 'infiltration',
        plungerTravelPct: 42,
        swelling: true
      };
    }

    if (
      p.catheterKinked ||
      p.hitValveZone ||
      placementOutcomeCode === 'valve_resistance'
    ) {
      return {
        outcomeCode: 'mechanical_occlusion',
        plungerTravelPct: 18,
        swelling: false
      };
    }

    return {
      outcomeCode: 'patent',
      plungerTravelPct: 100,
      swelling: false
    };
  }

  return {
    normFa,
    escHtml,
    safeJsonParse,
    calculateNEWS2,
    CARDIAC_INTERACTION_RULES,
    checkDrugInteractions,
    computeRemainingMs,
    formatCountdown,
    encodeShiftTransfer,
    decodeShiftTransfer,
    generateQrMatrix,
    qrToSvg,
    searchClinicalItems,
    validateBackupPayload,
    calcInfusionRate,
    interpretABGOffline,
    evaluateChartCompleteness,
    extractVoiceFinalDelta,
    appendVoiceDelta,
    createVoiceDictation,
    extractClinicalVoiceOffline,
    PRO_DEFAULT_TRIAL_LIMIT,
    PRO_PRICE_TOMAN,
    PRO_DURATION_DAYS,
    PRO_FEATURE_CATALOG,
    normalizeRedeemCode,
    formatToman,
    parseTimestampMs,
    isSubscriptionActive,
    getRemainingProDays,
    computeExtendedExpiryMs,
    getFeatureMeta,
    evaluateFeatureAccess,
    recordFeatureTrialUse,
    mergeUsageCounts,
    IV_VEINS_CATALOG,
    IV_GAUGES_CATALOG,
    IV_SCENARIOS_CATALOG,
    IV_SURFACES_CATALOG,
    IV_DUAL_SURFACE_VEINS,
    IV_DUAL_SURFACE_SCENARIOS,
    IV_PATIENT_PROFILES,
    getIvPatientProfileMeta,
    getIvVeinsBySurface,
    getIvScenariosBySurface,
    getIvVeinMeta,
    getIvGaugeMeta,
    getIvScenarioMeta,
    computeLiveFlashbackState,
    evaluateVenipunctureAttempt,
    evaluateIvFlushAttempt
  };
});


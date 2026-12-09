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
    const sbp = Number(v && v.sbp);
    const hr = Number(v && v.hr);
    const rr = Number(v && v.rr);
    const spo2 = Number(v && v.spo2);
    const temp = Number(v && v.temp);
    const onO2 = Boolean(v && v.o2);
    const avpu = String((v && v.avpu) || 'A').toUpperCase();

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

    return { score, maxSingle, level, labelFa, actionFa, breakdown };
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
    mergeUsageCounts
  };
});

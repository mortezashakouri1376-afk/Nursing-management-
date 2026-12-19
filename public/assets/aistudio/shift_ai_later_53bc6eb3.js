/* =========================================================================
   فاز ۲: لایه هوش مصنوعی فارسی + ویس + موتور شرایط ویژه (Drop-in Module)
   اتصال خودکار به shift-planner.html بدون نیاز به بازنویسی کدهای فاز ۱
   ========================================================================= */
(function () {
  'use strict';

  const AI_CFG_KEY = 'nursing_shift_ai_cfg_v2';

  const AIState = {
    config: {
      mode: 'offline', // 'worker' | 'direct' | 'offline'
      workerUrl: '',
      apiKey: '',
      model: 'gemini-2.5-flash-lite'
    },
    pendingWardJson: null,
    pendingConstraints: []
  };

  /* -----------------------------------------------------------------------
     ۱. توابع کمکی متن فارسی و تبدیل اعداد
     ----------------------------------------------------------------------- */
  function normalizeFa(str) {
    if (!str) return '';
    const faDigits = '۰۱۲۳۴۵۶۷۸۹';
    const arDigits = '٠١٢٣٤٥٦٧٨٩';
    let out = String(str)
      .replace(/[۰-۹]/g, d => faDigits.indexOf(d))
      .replace(/[٠-٩]/g, d => arDigits.indexOf(d))
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/\u200c/g, ' ');
    return out.trim();
  }

  function extractJsonBlock(rawText) {
    const cleaned = String(rawText || '')
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1) throw new Error('خروجی JSON معتبر یافت نشد.');
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
  }

  /* -----------------------------------------------------------------------
     ۲. پرامپت‌های سیستم مهندسی‌شده برای مدل زبانی (JSON Strict)
     ----------------------------------------------------------------------- */
  const Prompts = {
    wardSystem(context) {
      return `تو یک مهندس برنامه‌ریزی شیفت پرستاری بیمارستان‌های ایران هستی.
وظیفه: متن فارسی سرپرستار درباره ساختار بخش را به یک JSON دقیق و معتبر تبدیل کن. هیچ متن اضافه‌ای خارج از JSON ننویس.

ساختار خروجی الزامی:
{
  "wardName": "نام بخش به فارسی",
  "shifts": {
    "M": { "enabled": true, "normalCount": 4, "holidayCount": 3, "hours": 6.5, "weight": 1.0 },
    "E": { "enabled": true, "normalCount": 3, "holidayCount": 2, "hours": 6.5, "weight": 1.1 },
    "N": { "enabled": true, "normalCount": 2, "holidayCount": 2, "hours": 12.0, "weight": 1.6 },
    "L": { "enabled": false, "normalCount": 0, "holidayCount": 0, "hours": 13.0, "weight": 1.8 }
  },
  "rules": {
    "restAfterNight": "no_day_after",
    "maxConsecNights": 2,
    "maxConsecWork": 5,
    "minSenior": 1,
    "maxNovice": 1,
    "allowOpenSlot": true
  },
  "summaryFa": "خلاصه کوتاه یک‌خطی فارسی از ساختار استخراج‌شده"
}

قوانین تبدیل:
- اگر گفته شد «فردای شب آف کامل» یا «استراحت کامل بعد شب»، مقدار restAfterNight برابر "strict_off" و در غیر این صورت "no_day_after" باشد.
- اگر تعداد روز تعطیل/جمعه ذکر نشده بود، برابر روز عادی در نظر بگیر.
- اگر درباره لانگ (L) صحبت شد enabled را true کن.
- مقادیر فعلی بخش برای پر کردن موارد ذکرنشده: ${JSON.stringify(context.currentConfig)}`;
    },

    requestSystem(context) {
      return `تو یک تحلیل‌گر هوشمند درخواست‌های شیفت پرستاران ایران هستی.
وظیفه: جمله فارسی محاوره‌ای پرستار را به لیستی از قیدهای استاندارد و شرایط ویژه در قالب JSON تبدیل کن. هیچ متن اضافه‌ای خارج از JSON ننویس.

تقویم دوره فعلی: ماه ${context.monthName} سال ${context.jYear} (روزهای ${context.startDay} تا ${context.endDay}).
نگاشت روزهای هفته (daysOfWeek):
0=شنبه، 1=یکشنبه، 2=دوشنبه، 3=سه‌شنبه، 4=چهارشنبه، 5=پنج‌شنبه، 6=جمعه.
توجه مهم تقویم ایران:
- روزهای زوج = [0, 2, 4] (شنبه، دوشنبه، چهارشنبه)
- روزهای فرد = [1, 3, 5] (یکشنبه، سه‌شنبه، پنج‌شنبه)

ساختار خروجی الزامی:
{
  "constraints": [
    {
      "category": "STANDARD | SPECIAL",
      "type": "OFF_DAY | LOCK_SHIFT | AVOID_DOW | AVOID_SHIFT_ON_DOW | MIN_GAP_NIGHTS | MIN_GAP_SHIFTS | ALTERNATING_FRIDAYS | MAX_NIGHTS_MONTH",
      "priority": "MANDATORY | PREFERRED | SUGGESTED",
      "days": [14],
      "daysOfWeek": [],
      "shifts": [],
      "value": null,
      "labelFa": "توضیح کوتاه و خوانای فارسی قید"
    }
  ]
}

قواعد تفکیک دقیق:
1. تاریخ مشخص آف (مثلاً «۱۴ دی عروسی خواهرمه» یا «۵ تا ۷ ماه مسافرتم»):
   category="STANDARD", type="OFF_DAY", days=[14] یا [5,6,7]. برای عروسی/امتحان/سفر/عمل جراحی priority="MANDATORY".
2. الزام به شیفت خاص در روز مشخص (مثلاً «۱۰ ام حتماً صبح باشم»):
   category="STANDARD", type="LOCK_SHIFT", days=[10], shifts=["M"].
3. تکرار هفتگی آف (مثلاً «روزهای فرد کلاس دارم» یا «پنج‌شنبه‌ها آف باشم»):
   category="SPECIAL", type="AVOID_DOW", daysOfWeek=[1,3,5].
4. پرهیز از شیفت خاص در روزهای خاص (مثلاً «روزهای زوج صبح نداشته باشم» یا «پنج‌شنبه‌ها شب نباشم»):
   category="SPECIAL", type="AVOID_SHIFT_ON_DOW", daysOfWeek=[0,2,4], shifts=["M"].
5. فاصله بین شب‌ها یا کشیک‌ها (مثلاً «بین شیفت‌های شبم ۲ روز فاصله باشه»):
   category="SPECIAL", type="MIN_GAP_NIGHTS" (یا "MIN_GAP_SHIFTS"), value=2.
6. جمعه‌های یک هفته در میان (مثلاً «جمعه‌ها یه هفته در میون آف باشم»):
   category="SPECIAL", type="ALTERNATING_FRIDAYS".
7. سقف تعداد شب در ماه (مثلاً «حداکثر ۴ شب داشته باشم»):
   category="SPECIAL", type="MAX_NIGHTS_MONTH", value=4.
8. اگر کلماتی مثل «حتماً / الزامی / عروسی / امتحان» بود MANDATORY، اگر «ترجیحاً / بهتره / کلاس» بود PREFERRED، اگر «اگر شد / پیشنهادی» بود SUGGESTED.`;
    }
  };

  /* -----------------------------------------------------------------------
     ۳. موتور هوشمند آفلاین فارسی (Rule-Based NLP Fallback)
     کارکرد فوری بدون نیاز به اینترنت یا API Key
     ----------------------------------------------------------------------- */
  const OfflinePersianNLP = {
    parseWard(rawText, currentState) {
      const txt = normalizeFa(rawText);
      const res = {
        wardName: currentState.wardName,
        shifts: JSON.parse(JSON.stringify(currentState.shifts)),
        rules: { ...currentState.rules },
        summaryFa: ''
      };

      // تشخیص نام بخش
      const wardMatch = txt.match(/بخش\s+([\u0600-\u06FFa-zA-Z0-9\s]{2,22}?)(?:[،,.\n]|با|داریم|روز|صبح|هر|$)/);
      if (wardMatch) res.wardName = 'بخش ' + wardMatch[1].trim();
      else if (/icu|آی\s*سی\s*یو/i.test(txt)) res.wardName = 'مراقبت ویژه (ICU)';
      else if (/ccu|سی\s*سی\s*یو/i.test(txt)) res.wardName = 'مراقبت ویژه (CCU)';
      else if (/اورژانس/.test(txt)) res.wardName = 'اورژانس';
      else if (/اتاق\s*عمل/.test(txt)) res.wardName = 'اتاق عمل';

      // تفکیک بخش عادی و تعطیل
      const holSplit = txt.split(/(?:روزهای\s*تعطیل|تعطیلات|پنج\s*شنبه\s*و\s*جمعه|جمعه\s*ها|تعطیل)/);
      const normalPart = holSplit[0] || txt;
      const holPart = holSplit[1] || '';

      const extractCounts = (part, isHol) => {
        const key = isHol ? 'holidayCount' : 'normalCount';
        const patterns = [
          ['M', /(?:صبح|M)\s*(?:ها)?\s*[:=]?\s*(\d+)/i],
          ['E', /(?:عصر|E)\s*(?:ها)?\s*[:=]?\s*(\d+)/i],
          ['N', /(?:شب|N)\s*(?:ها)?\s*[:=]?\s*(\d+)/i],
          ['L', /(?:لانگ|L)\s*(?:ها)?\s*[:=]?\s*(\d+)/i]
        ];
        const altPatterns = [
          ['M', /(\d+)\s*(?:نفر)?\s*صبح/],
          ['E', /(\d+)\s*(?:نفر)?\s*عصر/],
          ['N', /(\d+)\s*(?:نفر)?\s*شب/],
          ['L', /(\d+)\s*(?:نفر)?\s*لانگ/]
        ];
        for (const [code, rx] of [...patterns, ...altPatterns]) {
          const m = part.match(rx);
          if (m) {
            const val = Number(m[1]);
            res.shifts[code][key] = val;
            if (!isHol && val > 0) res.shifts[code].enabled = true;
            if (!isHol && !holPart) res.shifts[code].holidayCount = val;
          }
        }
      };

      extractCounts(normalPart, false);
      if (holPart) extractCounts(holPart, true);

      if (/لانگ\s*فعال|با\s*لانگ/.test(txt)) res.shifts.L.enabled = true;
      if (/بدون\s*لانگ|لانگ\s*غیرفعال/.test(txt)) { res.shifts.L.enabled = false; res.shifts.L.normalCount = 0; res.shifts.L.holidayCount = 0; }

      // قوانین ایمنی
      const senMatch = txt.match(/(?:حداقل\s*)?(\d+)\s*(?:نفر\s*)?سنیور/);
      if (senMatch) res.rules.minSenior = Number(senMatch[1]);

      const novMatch = txt.match(/(?:حداکثر\s*)?(\d+)\s*(?:نفر\s*)?(?:تازه\s*کار|طرحی)/);
      if (novMatch) res.rules.maxNovice = Number(novMatch[1]);

      const consecN = txt.match(/(?:حداکثر|سقف)\s*(\d+)\s*شب\s*(?:متوالی|پشت\s*سر\s*هم)/);
      if (consecN) res.rules.maxConsecNights = Number(consecN[1]);

      if (/آف\s*کامل|استراحت\s*کامل|فردای\s*شب\s*آف/.test(txt)) {
        res.rules.restAfterNight = 'strict_off';
      }

      res.summaryFa = `${res.wardName}: عادی (${res.shifts.M.normalCount}ص / ${res.shifts.E.normalCount}ع / ${res.shifts.N.normalCount}ش) • تعطیل (${res.shifts.M.holidayCount}/${res.shifts.E.holidayCount}/${res.shifts.N.holidayCount}) • حداقل ${res.rules.minSenior} سنیور`;
      return res;
    },

    parseRequest(rawText, context) {
      const txt = normalizeFa(rawText);
      const clauses = txt.split(/[،,.\n؛;]|(?:\s+و\s+(?=(?:روز|بین|جمعه|حداکثر|سقف|پنج|شنبه|یکشنبه|دوشنبه|سه|چهار|\d)))/).map(s => s.trim()).filter(Boolean);
      const constraints = [];

      const detectPriority = (s) => {
        if (/حتما|حتماً|الزامی|مجبور|عروسی|امتحان|آزمون|سفر|مسافرت|جراحی|دکتر|بیمارستان|مراسم/.test(s)) return 'MANDATORY';
        if (/اگر\s*شد|اگه\s*شد|پیشنهادی|میشه/.test(s)) return 'SUGGESTED';
        return 'PREFERRED';
      };

      const detectShifts = (s) => {
        const list = [];
        if (/صبح/.test(s)) list.push('M');
        if (/عصر/.test(s)) list.push('E');
        if (/شب/.test(s)) list.push('N');
        if (/لانگ/.test(s)) list.push('L');
        return list;
      };

      const dowMap = [
        [0, /(?<!یک|دو|سه|چهار|پنج\s*)شنبه\s*ها|روزهای\s*شنبه/],
        [1, /یک\s*شنبه\s*ها|یکشنبه\s*ها/],
        [2, /دو\s*شنبه\s*ها|دوشنبه\s*ها/],
        [3, /سه\s*شنبه\s*ها/],
        [4, /چهار\s*شنبه\s*ها/],
        [5, /پنج\s*شنبه\s*ها/],
        [6, /جمعه\s*ها/]
      ];

      for (const c of clauses) {
        const priority = detectPriority(c);

        // ۱. جمعه‌ها یک هفته در میان
        if (/جمعه/.test(c) && /(?:یک|یه|۱|1)\s*هفته\s*در\s*(?:میان|میون)|در\s*میان|در\s*میون/.test(c)) {
          constraints.push({
            category: 'SPECIAL',
            type: 'ALTERNATING_FRIDAYS',
            priority,
            days: [], daysOfWeek: [6], shifts: [], value: 1,
            labelFa: 'جمعه‌ها یک هفته در میان آف باشد'
          });
          continue;
        }

        // ۲. فاصله بین شب‌ها یا کشیک‌ها
        const gapMatch = c.match(/بین\s*(?:شیفت\s*های\s*|کشیک\s*های\s*)?(شب|کشیک|شیفت)[\u0600-\u06FF\s]*?(\d+)\s*روز\s*فاصله/);
        if (gapMatch) {
          const isNight = gapMatch[1] === 'شب';
          const val = Math.max(1, Math.min(7, Number(gapMatch[2])));
          constraints.push({
            category: 'SPECIAL',
            type: isNight ? 'MIN_GAP_NIGHTS' : 'MIN_GAP_SHIFTS',
            priority,
            days: [], daysOfWeek: [], shifts: isNight ? ['N'] : [], value: val,
            labelFa: isNight ? `حداقل ${val} روز فاصله بین شیفت‌های شب` : `حداقل ${val} روز فاصله بین کشیک‌ها`
          });
          continue;
        }

        // ۳. سقف تعداد شب در ماه
        const maxNightMatch = c.match(/(?:حداکثر|بیشتر\s*از|سقف)\s*(\d+)\s*(?:تا\s*)?شب/);
        if (maxNightMatch) {
          const val = Number(maxNightMatch[1]);
          constraints.push({
            category: 'SPECIAL',
            type: 'MAX_NIGHTS_MONTH',
            priority,
            days: [], daysOfWeek: [], shifts: ['N'], value: val,
            labelFa: `حداکثر ${val} شیفت شب در کل دوره`
          });
          continue;
        }

        // ۴. روزهای زوج یا فرد
        if (/روز(?:های|ای)?\s*(زوج|فرد)/.test(c)) {
          const isEven = /زوج/.test(c);
          const dows = isEven ? [0, 2, 4] : [1, 3, 5];
          const sh = detectShifts(c);
          if (sh.length > 0 && /نباش|نداشت|نذار|نزار|معاف/.test(c)) {
            constraints.push({
              category: 'SPECIAL',
              type: 'AVOID_SHIFT_ON_DOW',
              priority,
              days: [], daysOfWeek: dows, shifts: sh, value: null,
              labelFa: `عدم حضور در شیفت (${sh.join('/')}) در روزهای ${isEven ? 'زوج' : 'فرد'}`
            });
          } else {
            constraints.push({
              category: 'SPECIAL',
              type: 'AVOID_DOW',
              priority,
              days: [], daysOfWeek: dows, shifts: [], value: null,
              labelFa: `آف در روزهای ${isEven ? 'زوج (ش/د/چ)' : 'فرد (ی/س/پ)'}`
            });
          }
          continue;
        }

        // ۵. روزهای تکراری هفته (مثلاً پنج‌شنبه‌ها)
        const matchedDows = dowMap.filter(([, rx]) => rx.test(c)).map(([d]) => d);
        if (matchedDows.length > 0) {
          const sh = detectShifts(c);
          const dowNames = matchedDows.map(d => JalaliCal.weekDaysFull[d]).join(' و ');
          if (sh.length > 0 && /نباش|نداشت|نذار|نزار/.test(c)) {
            constraints.push({
              category: 'SPECIAL',
              type: 'AVOID_SHIFT_ON_DOW',
              priority,
              days: [], daysOfWeek: matchedDows, shifts: sh, value: null,
              labelFa: `پرهیز از شیفت (${sh.join('/')}) در ${dowNames}‌ها`
            });
          } else {
            constraints.push({
              category: 'SPECIAL',
              type: 'AVOID_DOW',
              priority,
              days: [], daysOfWeek: matchedDows, shifts: [], value: null,
              labelFa: `آف در ${dowNames}‌ها`
            });
          }
          continue;
        }

        // ۶. بازه تاریخی (مثلاً ۵ تا ۷ ماه)
        const rangeMatch = c.match(/(\d{1,2})\s*(?:ام|م)?\s*تا\s*(\d{1,2})\s*(?:ام|م)?/);
        if (rangeMatch) {
          const a = Math.max(context.startDay, Number(rangeMatch[1]));
          const b = Math.min(context.endDay, Number(rangeMatch[2]));
          if (b >= a) {
            const arr = [];
            for (let d = a; d <= b; d++) arr.push(d);
            constraints.push({
              category: 'STANDARD',
              type: 'OFF_DAY',
              priority,
              days: arr, daysOfWeek: [], shifts: [], value: null,
              labelFa: `آف از روز ${a} تا ${b} (${c.slice(0, 28)})`
            });
            continue;
          }
        }

        // ۷. تاریخ‌های مشخص (آف یا قفل شیفت)
        const dayNums = [...c.matchAll(/(?:^|\s)(\d{1,2})(?:\s*(?:ام|م|فروردین|اردیبهشت|خرداد|تیر|مرداد|شهریور|مهر|آبان|آذر|دی|بهمن|اسفند|\b))/g)]
          .map(m => Number(m[1]))
          .filter(n => n >= context.startDay && n <= context.endDay);

        if (dayNums.length > 0) {
          const uniqDays = [...new Set(dayNums)];
          const sh = detectShifts(c);
          const isLock = sh.length === 1 && !/آف|مرخصی|نباش|نذار|عروسی|مسافرت|کلاس|امتحان/.test(c);
          if (isLock) {
            constraints.push({
              category: 'STANDARD',
              type: 'LOCK_SHIFT',
              priority: 'MANDATORY',
              days: uniqDays, daysOfWeek: [], shifts: [sh[0]], value: null,
              labelFa: `قفل شیفت ${SafetyValidator.SHIFT_META[sh[0]].name} در روز ${uniqDays.join('، ')}`
            });
          } else {
            constraints.push({
              category: 'STANDARD',
              type: 'OFF_DAY',
              priority,
              days: uniqDays, daysOfWeek: [], shifts: [], value: null,
              labelFa: `آف روز ${uniqDays.join('، ')} (${c.slice(0, 30)})`
            });
          }
        }
      }

      return { constraints };
    }
  };

  /* -----------------------------------------------------------------------
     ۴. کلاینت ارتباط با هوش مصنوعی (Worker / Direct Gemini / Offline Fallback)
     ----------------------------------------------------------------------- */
  const AIClient = {
    loadConfig() {
      try {
        const raw = localStorage.getItem(AI_CFG_KEY);
        if (raw) AIState.config = { ...AIState.config, ...JSON.parse(raw) };
      } catch (e) {}
    },

    saveConfig() {
      try { localStorage.setItem(AI_CFG_KEY, JSON.stringify(AIState.config)); } catch (e) {}
    },

    async call(mode, text, context) {
      const cfg = AIState.config;

      // حالت ۱: پروکسی Cloudflare Worker
      if (cfg.mode === 'worker' && cfg.workerUrl) {
        const resp = await fetch(cfg.workerUrl.replace(/\/$/, '') + '/parse', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mode, text, context })
        });
        if (!resp.ok) throw new Error(`خطای سرور پروکسی (${resp.status})`);
        return await resp.json();
      }

      // حالت ۲: اتصال مستقیم به Gemini API
      if (cfg.mode === 'direct' && cfg.apiKey) {
        const sysPrompt = mode === 'ward' ? Prompts.wardSystem(context) : Prompts.requestSystem(context);
        const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model || 'gemini-2.5-flash-lite')}:generateContent?key=${encodeURIComponent(cfg.apiKey)}`;
        const resp = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: sysPrompt + '\n\nمتن کاربر:\n' + text }] }],
            generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
          })
        });
        if (!resp.ok) throw new Error(`خطای API جمنای (${resp.status})`);
        const data = await resp.json();
        const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
        return extractJsonBlock(raw);
      }

      // حالت ۳: موتور هوشمند آفلاین فارسی
      return mode === 'ward'
        ? OfflinePersianNLP.parseWard(text, App.state)
        : OfflinePersianNLP.parseRequest(text, context);
    }
  };

  /* -----------------------------------------------------------------------
     ۵. ورودی صوتی فارسی (Web Speech API)
     ----------------------------------------------------------------------- */
  const VoiceInput = {
    activeRec: null,
    toggle(targetTextareaId, btnEl) {
      const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
      if (!SR) return App.toast('مرورگر شما از تبدیل ویس به متن فارسی پشتیبانی نمی‌کند.');

      if (this.activeRec) {
        this.activeRec.stop();
        this.activeRec = null;
        return;
      }

      const rec = new SR();
      rec.lang = 'fa-IR';
      rec.interimResults = true;
      rec.continuous = false;

      const ta = document.getElementById(targetTextareaId);
      const baseText = ta.value ? ta.value + ' ' : '';
      const origLabel = btnEl.innerHTML;

      rec.onstart = () => {
        this.activeRec = rec;
        btnEl.innerHTML = '🔴 در حال شنیدن...';
        btnEl.style.borderColor = '#ef4444';
      };

      rec.onresult = (e) => {
        let transcript = '';
        for (let i = 0; i < e.results.length; i++) transcript += e.results[i][0].transcript;
        ta.value = (baseText + transcript).trim();
      };

      rec.onerror = () => App.toast('خطا در دریافت صدا؛ دسترسی میکروفون را بررسی کنید.');
      rec.onend = () => {
        this.activeRec = null;
        btnEl.innerHTML = origLabel;
        btnEl.style.borderColor = '';
      };

      rec.start();
    }
  };

  /* -----------------------------------------------------------------------
     ۶. ارزیاب ریاضی «شرایط ویژه» و ارتقای زنده ShiftSolver (فاز ۱ -> فاز ۲)
     ----------------------------------------------------------------------- */
  const SpecialRuleEvaluator = {
    // ارزیابی یک شرط ویژه روی ردیف شیفت‌های یک پرستار
    checkRule(row, days, rule) {
      const totalDays = days.length;
      let misses = 0;

      if (rule.type === 'AVOID_DOW') {
        for (const d of days) {
          if ((rule.daysOfWeek || []).includes(d.dow) && row[d.idx] !== 'OFF') misses++;
        }
        return { passed: misses === 0, misses };
      }

      if (rule.type === 'AVOID_SHIFT_ON_DOW') {
        const targetShifts = rule.shifts || [];
        const targetDows = rule.daysOfWeek || [];
        for (const d of days) {
          const dowMatch = targetDows.length === 0 || targetDows.includes(d.dow);
          if (dowMatch && targetShifts.includes(row[d.idx])) misses++;
        }
        return { passed: misses === 0, misses };
      }

      if (rule.type === 'MIN_GAP_NIGHTS') {
        const minGap = Math.max(1, Number(rule.value) || 2);
        let lastN = -99;
        for (let i = 0; i < totalDays; i++) {
          if (row[i] === 'N') {
            if (lastN >= 0 && (i - lastN - 1) < minGap) misses++;
            lastN = i;
          }
        }
        return { passed: misses === 0, misses };
      }

      if (rule.type === 'MIN_GAP_SHIFTS') {
        const minGap = Math.max(1, Number(rule.value) || 1);
        let lastW = -99;
        for (let i = 0; i < totalDays; i++) {
          if (row[i] !== 'OFF') {
            if (lastW >= 0 && (i - lastW - 1) < minGap) misses++;
            lastW = i;
          }
        }
        return { passed: misses === 0, misses };
      }

      if (rule.type === 'ALTERNATING_FRIDAYS') {
        const fridays = days.filter(d => d.dow === 6).map(d => d.idx);
        for (let i = 0; i < fridays.length - 1; i++) {
          if (row[fridays[i]] !== 'OFF' && row[fridays[i + 1]] !== 'OFF') misses++;
        }
        return { passed: misses === 0, misses };
      }

      if (rule.type === 'MAX_NIGHTS_MONTH') {
        const limit = Number(rule.value) || 4;
        const nCount = row.filter(s => s === 'N').length;
        if (nCount > limit) misses = nCount - limit;
        return { passed: misses === 0, misses };
      }

      return { passed: true, misses: 0 };
    },

    evaluateAll(matrix, state, days) {
      const map = state.specialRules || {};
      let total = 0, met = 0;
      const details = [];

      for (const n of state.nurses) {
        const rules = map[n.id] || [];
        const row = matrix[n.id];
        if (!row) continue;

        for (const r of rules) {
          total++;
          const res = this.checkRule(row, days, r);
          if (res.passed) met++;
          details.push({
            nurseId: n.id,
            nurseName: n.name,
            labelFa: r.labelFa,
            priority: r.priority,
            passed: res.passed,
            misses: res.misses
          });
        }
      }

      const pct = total === 0 ? 100 : Math.round((met / total) * 1000) / 10;
      return { total, met, pct, details };
    }
  };

  function patchPhase1Engine() {
    // اطمینان از وجود فیلد specialRules در State
    if (!App.state.specialRules) App.state.specialRules = {};

    // ۱. تزریق هزینه شرایط ویژه در تابع هدف ShiftSolver
    const origEvalCost = ShiftSolver.evaluateMatrixCost.bind(ShiftSolver);
    ShiftSolver.evaluateMatrixCost = function (matrix, state, days, w) {
      let cost = origEvalCost(matrix, state, days, w);
      const spMap = state.specialRules || {};

      for (const n of state.nurses) {
        const rules = spMap[n.id];
        if (!rules || !rules.length) continue;
        const row = matrix[n.id];
        for (const r of rules) {
          const check = SpecialRuleEvaluator.checkRule(row, days, r);
          if (check.misses > 0) {
            const mult = r.priority === 'MANDATORY' ? w.reqMand * 0.9
              : r.priority === 'PREFERRED' ? w.reqPref * 0.85
              : w.reqSugg * 0.8;
            cost += check.misses * mult;
          }
        }
      }
      return cost;
    };

    // ۲. افزودن آمار شرایط ویژه به خروجی computeMetrics
    const origMetrics = ShiftSolver.computeMetrics.bind(ShiftSolver);
    ShiftSolver.computeMetrics = function (matrix, state, days, openSlots) {
      const m = origMetrics(matrix, state, days, openSlots);
      const sp = SpecialRuleEvaluator.evaluateAll(matrix, state, days);
      m.specialTotal = sp.total;
      m.specialMet = sp.met;
      m.specialPct = sp.pct;
      m.specialDetails = sp.details;
      return m;
    };

    // ۳. افزودن نمایش تطابق شرایط ویژه به کارت‌های مقایسه مرحله ۴
    const origRenderVariants = App.renderVariants.bind(App);
    App.renderVariants = function () {
      origRenderVariants();
      renderSpecialRulesAuditPanel();
    };

    // ۴. پاکسازی شرایط ویژه در کنار درخواست‌های استاندارد
    const origClear = App.clearSelectedNurseReqs.bind(App);
    App.clearSelectedNurseReqs = function () {
      const nid = document.getElementById('reqNurseSelect')?.value;
      if (nid && App.state.specialRules) delete App.state.specialRules[nid];
      origClear();
      renderActiveSpecialRulesList();
    };

    const origCopyNext = App.copyToNextMonth.bind(App);
    App.copyToNextMonth = function () {
      App.state.specialRules = {};
      origCopyNext();
    };

    const origRemoveNurse = App.removeNurse.bind(App);
    App.removeNurse = function (id) {
      if (App.state.specialRules) delete App.state.specialRules[id];
      origRemoveNurse(id);
    };

    // همگام‌سازی لیست شرایط ویژه با تغییر انتخاب پرستار در گام ۳
    const reqSel = document.getElementById('reqNurseSelect');
    if (reqSel) {
      reqSel.addEventListener('change', () => renderActiveSpecialRulesList());
    }

    // تکمیل Hook تعریف‌شده در فاز ۱
    if (window.ShiftPlannerCore) {
      window.ShiftPlannerCore.applyParsedConstraints = applyConstraintsToNurse;
    }
  }

  /* -----------------------------------------------------------------------
     ۷. تزریق رابط کاربری فاز ۲ (درون جایگاه‌های از پیش تعیین‌شده فاز ۱)
     ----------------------------------------------------------------------- */
  function injectPhase2UI() {
    // الف) دکمه تنظیمات موتور AI در هدر بالا
    const headerActions = document.querySelector('.header-actions');
    if (headerActions) {
      const aiBtn = document.createElement('button');
      aiBtn.className = 'chip-btn';
      aiBtn.id = 'aiModeBadgeBtn';
      aiBtn.onclick = openAIConfigModal;
      headerActions.prepend(aiBtn);
      updateAIModeBadge();
    }

    // ب) جایگزینی placeholder گام ۱ (ساخت ساختار بخش با متن/ویس فارسی)
    const step1Placeholder = document.querySelector('#step-1 .phase-placeholder');
    if (step1Placeholder) {
      const box = document.createElement('div');
      box.style.marginTop = '12px';
      box.style.padding = '12px';
      box.style.borderRadius = '14px';
      box.style.background = 'rgba(16, 185, 129, 0.06)';
      box.style.border = '1px solid rgba(16, 185, 129, 0.3)';
      box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
          <strong style="font-size:13px;">🤖 تعریف ساختار بخش با یک جمله فارسی (یا ویس)</strong>
          <button class="btn btn-ghost btn-sm" type="button" onclick="Phase2AI.voice('aiWardInput', this)">🎙️ ورودی صوتی</button>
        </div>
        <textarea id="aiWardInput" class="input" rows="2" style="resize:vertical; margin-bottom:8px;"
          placeholder="مثال: بخش داخلی، روزهای عادی صبح ۴، عصر ۳، شب ۲ نفر. جمعه‌ها صبح ۳، عصر ۲، شب ۲. حداقل ۱ سنیور و حداکثر ۱ طرحی، فردای شب آف کامل باشه."></textarea>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-primary btn-sm" id="aiWardParseBtn" type="button" onclick="Phase2AI.parseWard()">✨ تحلیل و ساخت خودکار ساختار</button>
          <button class="btn btn-ghost btn-sm" type="button" onclick="document.getElementById('aiWardInput').value='بخش جراحی، روزهای عادی صبح ۴، عصر ۳، شب ۲ نفر، لانگ فعال ۱ نفر. تعطیلات صبح ۳، عصر ۲، شب ۲. حداقل ۱ سنیور و حداکثر ۱ تازه‌کار، سقف ۲ شب متوالی.'">📝 متن نمونه</button>
        </div>
        <div id="aiWardPreview" style="margin-top:10px; display:none;"></div>
      `;
      step1Placeholder.replaceWith(box);
    }

    // ج) جایگزینی placeholder گام ۳ (درخواست محاوره‌ای پرستار + تفکیک شرط ویژه)
    const step3Placeholder = document.querySelector('#step-3 .phase-placeholder');
    if (step3Placeholder) {
      const box = document.createElement('div');
      box.style.marginTop = '14px';
      box.style.padding = '12px';
      box.style.borderRadius = '14px';
      box.style.background = 'rgba(249, 115, 22, 0.06)';
      box.style.border = '1px solid rgba(249, 115, 22, 0.32)';
      box.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px; flex-wrap:wrap;">
          <strong style="font-size:13px;">💬 درخواست فارسی محاوره‌ای و شروط ویژه پرستار انتخاب‌شده</strong>
          <button class="btn btn-ghost btn-sm" type="button" onclick="Phase2AI.voice('aiReqInput', this)">🎙️ ویس فارسی</button>
        </div>
        <textarea id="aiReqInput" class="input" rows="2" style="resize:vertical; margin-bottom:8px;"
          placeholder="مثال: پنج‌شنبه ۱۴ ام عروسی خواهرمه، روزهای فرد کلاس دارم، بین شبام ۲ روز فاصله باشه، جمعه‌ها یه هفته در میون آف باشم."></textarea>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn btn-accent btn-sm" id="aiReqParseBtn" type="button" onclick="Phase2AI.parseRequest()">✨ تحلیل هوشمند جمله</button>
          <button class="btn btn-ghost btn-sm" type="button" onclick="document.getElementById('aiReqInput').value='پنج‌شنبه ۱۴ ام عروسی خواهرمه، روزهای فرد کلاس دارم، بین شیفت‌های شبم ۲ روز فاصله باشه، جمعه‌ها یه هفته در میون آف باشم.'">📝 جمله نمونه</button>
        </div>
        <div id="aiReqReviewBox" style="margin-top:10px; display:none;"></div>
        <div id="activeSpecialRulesBox" style="margin-top:12px;"></div>
      `;
      step3Placeholder.replaceWith(box);
    }

    // د) جایگاه گزارش تطابق شرایط ویژه در گام ۴
    const matrixCard = document.getElementById('matrixCard');
    if (matrixCard) {
      const spPanel = document.createElement('div');
      spPanel.id = 'specialAuditCard';
      spPanel.className = 'card';
      spPanel.style.display = 'none';
      matrixCard.parentNode.insertBefore(spPanel, matrixCard);
    }

    // هـ) مودال تنظیمات اتصال هوش مصنوعی
    const modal = document.createElement('div');
    modal.id = 'aiConfigModal';
    modal.className = 'modal-backdrop';
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
    modal.innerHTML = `
      <div class="modal-box">
        <div class="card-header">
          <div>
            <div class="card-title">🤖 تنظیمات موتور هوش مصنوعی فارسی</div>
            <div class="card-sub">پیشنهاد محیط واقعی: پروکسی Cloudflare Worker (بدون نیاز به فیلترشکن و امن)</div>
          </div>
          <button class="icon-btn" onclick="document.getElementById('aiConfigModal').classList.remove('open')">✕</button>
        </div>
        <div class="field" style="margin-bottom:10px;">
          <label>حالت پردازش</label>
          <select id="aiCfgMode" onchange="Phase2AI.toggleCfgFields()">
            <option value="offline">⚡ موتور هوشمند آفلاین فارسی (رایگان و بدون اینترنت)</option>
            <option value="worker">☁️ پروکسی Cloudflare Worker (توصیه‌شده برای LLM)</option>
            <option value="direct">🔑 کلید مستقیم Gemini API (تست توسعه‌دهنده)</option>
          </select>
        </div>
        <div class="field" id="aiCfgWorkerWrap" style="margin-bottom:10px; display:none;">
          <label>آدرس Cloudflare Worker</label>
          <input id="aiCfgWorkerUrl" class="input" dir="ltr" placeholder="https://shift-ai.yourname.workers.dev">
        </div>
        <div id="aiCfgDirectWrap" style="display:none;">
          <div class="field" style="margin-bottom:10px;">
            <label>کلید Gemini API</label>
            <input id="aiCfgApiKey" class="input" type="password" dir="ltr" placeholder="AIzaSy...">
          </div>
          <div class="field" style="margin-bottom:10px;">
            <label>نام مدل</label>
            <input id="aiCfgModel" class="input" dir="ltr" value="gemini-2.5-flash-lite">
          </div>
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-primary" style="flex:1;" onclick="Phase2AI.saveCfgModal()">💾 ذخیره تنظیمات AI</button>
          <button class="btn btn-ghost" onclick="document.getElementById('aiConfigModal').classList.remove('open')">بستن</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    renderActiveSpecialRulesList();
  }

  function updateAIModeBadge() {
    const btn = document.getElementById('aiModeBadgeBtn');
    if (!btn) return;
    const labels = {
      offline: '🤖 AI آفلاین',
      worker: '☁️ AI پروکسی',
      direct: '✨ AI مستقیم'
    };
    btn.textContent = labels[AIState.config.mode] || '🤖 AI';
  }

  function openAIConfigModal() {
    document.getElementById('aiCfgMode').value = AIState.config.mode;
    document.getElementById('aiCfgWorkerUrl').value = AIState.config.workerUrl || '';
    document.getElementById('aiCfgApiKey').value = AIState.config.apiKey || '';
    document.getElementById('aiCfgModel').value = AIState.config.model || 'gemini-2.5-flash-lite';
    Phase2AI.toggleCfgFields();
    document.getElementById('aiConfigModal').classList.add('open');
  }

  /* -----------------------------------------------------------------------
     ۸. منطق بازبینی و اعمال خروجی‌های هوش مصنوعی روی State فاز ۱
     ----------------------------------------------------------------------- */
  function renderWardPreview(parsed) {
    AIState.pendingWardJson = parsed;
    const box = document.getElementById('aiWardPreview');
    box.style.display = 'block';
    box.innerHTML = `
      <div class="audit-box audit-ok" style="margin:0;">
        <div style="font-weight:800; margin-bottom:4px;">✅ ساختار استخراج‌شده:</div>
        <div style="margin-bottom:8px;">${parsed.summaryFa || parsed.wardName}</div>
        <div style="font-size:11px; opacity:0.9; margin-bottom:8px;">
          عادی: صبح ${parsed.shifts.M.normalCount} • عصر ${parsed.shifts.E.normalCount} • شب ${parsed.shifts.N.normalCount} ${parsed.shifts.L.enabled ? `• لانگ ${parsed.shifts.L.normalCount}` : ''}
          | حداقل سنیور: ${parsed.rules.minSenior} | حداکثر تازه‌کار: ${parsed.rules.maxNovice}
        </div>
        <button class="btn btn-primary btn-sm" type="button" onclick="Phase2AI.applyWard()">✔️ تایید و اعمال روی فرم بخش</button>
      </div>`;
  }

  function renderReqReview() {
    const box = document.getElementById('aiReqReviewBox');
    const items = AIState.pendingConstraints;
    if (!items.length) {
      box.style.display = 'block';
      box.innerHTML = `<div class="audit-box audit-err" style="margin:0;">قید مشخصی از این جمله استخراج نشد؛ جمله را دقیق‌تر بنویسید (مثلاً عدد روز یا «روزهای فرد»).</div>`;
      return;
    }

    const prioLabels = { MANDATORY: '🔴 الزامی', PREFERRED: '🟠 ترجیحی', SUGGESTED: '🟡 پیشنهادی' };
    box.style.display = 'block';
    box.innerHTML = `
      <div style="font-size:12px; font-weight:800; margin-bottom:6px; color:#6ee7b7;">
        قیدهای استخراج‌شده (قبل از اعمال می‌توانید اولویت یا نوع شرط را با یک کلیک تغییر دهید):
      </div>
      <div style="display:flex; flex-direction:column; gap:6px; margin-bottom:10px;">
        ${items.map((c, idx) => `
          <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:10px; padding:8px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <div style="font-size:12.5px; font-weight:700;">${c.labelFa}</div>
            <div style="display:flex; gap:5px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="tag-pill on" onclick="Phase2AI.cyclePendingPrio(${idx})">${prioLabels[c.priority]}</button>
              <button type="button" class="tag-pill ${c.category === 'SPECIAL' ? 'senior on' : ''}" onclick="Phase2AI.togglePendingCat(${idx})">
                ${c.category === 'SPECIAL' ? '⭐ شرط ویژه' : '📌 قید استاندارد'}
              </button>
              <button type="button" class="btn btn-danger btn-sm" style="padding:3px 7px;" onclick="Phase2AI.removePending(${idx})">✕</button>
            </div>
          </div>`).join('')}
      </div>
      <button type="button" class="btn btn-primary btn-sm" onclick="Phase2AI.applyPendingRequests()">✅ اعمال ${items.length} قید برای این پرستار</button>
    `;
  }

  function applyConstraintsToNurse(nurseId, constraints) {
    if (!App.state.requests[nurseId]) App.state.requests[nurseId] = {};
    if (!App.state.locks[nurseId]) App.state.locks[nurseId] = {};
    if (!App.state.specialRules) App.state.specialRules = {};
    if (!App.state.specialRules[nurseId]) App.state.specialRules[nurseId] = [];

    const days = App.getDays();

    for (const c of constraints) {
      if (c.category === 'STANDARD' && c.type === 'OFF_DAY' && Array.isArray(c.days)) {
        const mappedPrio = c.priority === 'MANDATORY' ? 'OFF_MANDATORY'
          : c.priority === 'SUGGESTED' ? 'OFF_SUGGESTED' : 'OFF_PREFERRED';
        for (const dNum of c.days) {
          delete App.state.locks[nurseId][dNum];
          App.state.requests[nurseId][dNum] = mappedPrio;
        }
      } else if (c.category === 'STANDARD' && c.type === 'LOCK_SHIFT' && Array.isArray(c.days) && c.shifts?.[0]) {
        const sc = c.shifts[0];
        if (App.state.shifts[sc]?.enabled) {
          for (const dNum of c.days) {
            delete App.state.requests[nurseId][dNum];
            App.state.locks[nurseId][dNum] = sc;
          }
        }
      } else if (c.category === 'STANDARD' && c.type === 'AVOID_DOW' && Array.isArray(c.daysOfWeek)) {
        // اگر کاربر قید روز هفته را به قید استاندارد تبدیل کرد، مستقیم روی روزهای تقویم اعمال می‌شود
        const mappedPrio = c.priority === 'MANDATORY' ? 'OFF_MANDATORY'
          : c.priority === 'SUGGESTED' ? 'OFF_SUGGESTED' : 'OFF_PREFERRED';
        days.filter(d => c.daysOfWeek.includes(d.dow)).forEach(d => {
          App.state.requests[nurseId][d.dayNum] = mappedPrio;
        });
      } else {
        // ذخیره به‌عنوان شرط ویژه برای ارزیابی ریاضی در Solver
        App.state.specialRules[nurseId].push({
          id: 'sp_' + Date.now() + '_' + Math.floor(Math.random() * 999),
          ...c
        });
      }
    }

    App.populateReqNurseSelect();
    App.renderRequestCalendar();
    App.renderConflictPreview();
    App.saveState();
    renderActiveSpecialRulesList();
  }

  function renderActiveSpecialRulesList() {
    const box = document.getElementById('activeSpecialRulesBox');
    const nid = document.getElementById('reqNurseSelect')?.value;
    if (!box) return;
    if (!nid || !App.state.specialRules?.[nid]?.length) {
      box.innerHTML = '';
      return;
    }

    const rules = App.state.specialRules[nid];
    box.innerHTML = `
      <div style="font-size:12px; font-weight:700; color:var(--text-muted); margin-bottom:6px;">⭐ شرایط ویژه ثبت‌شده برای این پرستار (${rules.length} مورد):</div>
      <div class="tag-row">
        ${rules.map((r, i) => `
          <span class="tag-pill senior on" style="display:inline-flex; align-items:center; gap:6px;">
            ${r.labelFa}
            <b style="cursor:pointer; color:#fca5a5;" onclick="Phase2AI.deleteSpecialRule('${nid}', ${i})">✕</b>
          </span>`).join('')}
      </div>`;
  }

  function renderSpecialRulesAuditPanel() {
    const card = document.getElementById('specialAuditCard');
    const variant = App.getActiveVariant();
    if (!card || !variant || !variant.metrics.specialTotal) {
      if (card) card.style.display = 'none';
      return;
    }

    const m = variant.metrics;
    card.style.display = 'block';
    card.innerHTML = `
      <div class="card-header" style="margin-bottom:8px;">
        <div class="card-title">⭐ وضعیت تطابق شرایط ویژه در این گزینه (${m.specialPct}%)</div>
        <span class="mini-badge b-senior">${m.specialMet} از ${m.specialTotal} شرط محقق شد</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:6px;">
        ${m.specialDetails.map(d => `
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; padding:6px 10px; border-radius:9px; background:${d.passed ? 'rgba(16,185,129,0.1)' : 'rgba(239,68,68,0.1)'}; border:1px solid ${d.passed ? 'rgba(16,185,129,0.3)' : 'rgba(239,68,68,0.3)'};">
            <span><b>${d.nurseName}:</b> ${d.labelFa}</span>
            <span style="font-weight:700; color:${d.passed ? '#6ee7b7' : '#fca5a5'};">${d.passed ? '✅ محقق شد' : `⚠️ ${d.misses} مورد تداخل`}</span>
          </div>`).join('')}
      </div>`;
  }

  /* -----------------------------------------------------------------------
     ۹. API عمومی فاز ۲ برای دکمه‌های رابط کاربری
     ----------------------------------------------------------------------- */
  window.Phase2AI = {
    voice: (taId, btn) => VoiceInput.toggle(taId, btn),

    toggleCfgFields() {
      const mode = document.getElementById('aiCfgMode').value;
      document.getElementById('aiCfgWorkerWrap').style.display = mode === 'worker' ? 'block' : 'none';
      document.getElementById('aiCfgDirectWrap').style.display = mode === 'direct' ? 'block' : 'none';
    },

    saveCfgModal() {
      AIState.config = {
        mode: document.getElementById('aiCfgMode').value,
        workerUrl: document.getElementById('aiCfgWorkerUrl').value.trim(),
        apiKey: document.getElementById('aiCfgApiKey').value.trim(),
        model: document.getElementById('aiCfgModel').value.trim() || 'gemini-2.5-flash-lite'
      };
      AIClient.saveConfig();
      updateAIModeBadge();
      document.getElementById('aiConfigModal').classList.remove('open');
      App.toast('تنظیمات موتور هوش مصنوعی ذخیره شد ✅');
    },

    async parseWard() {
      const txt = document.getElementById('aiWardInput').value.trim();
      if (!txt) return App.toast('ابتدا توضیح فارسی ساختار بخش را بنویسید یا با ویس بگویید.');

      const btn = document.getElementById('aiWardParseBtn');
      btn.disabled = true;
      btn.textContent = '⏳ در حال تحلیل...';
      try {
        const parsed = await AIClient.call('ward', txt, {
          currentConfig: { wardName: App.state.wardName, shifts: App.state.shifts, rules: App.state.rules }
        });
        renderWardPreview(parsed);
      } catch (err) {
        App.toast('اتصال آنلاین ناموفق بود؛ تحلیل با موتور آفلاین فارسی انجام شد.');
        renderWardPreview(OfflinePersianNLP.parseWard(txt, App.state));
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ تحلیل و ساخت خودکار ساختار';
      }
    },

    applyWard() {
      const p = AIState.pendingWardJson;
      if (!p) return;
      if (p.wardName) App.state.wardName = p.wardName;
      if (p.shifts) App.state.shifts = { ...App.state.shifts, ...p.shifts };
      if (p.rules) App.state.rules = { ...App.state.rules, ...p.rules };
      App.bindInputsFromState();
      App.renderShiftConfigTable();
      App.renderConflictPreview();
      App.saveState();
      document.getElementById('aiWardPreview').style.display = 'none';
      App.toast('ساختار و قوانین بخش از متن فارسی اعمال شد ✅');
    },

    async parseRequest() {
      const nid = document.getElementById('reqNurseSelect')?.value;
      if (!nid) return App.toast('ابتدا یک پرستار از لیست انتخاب کنید.');
      const txt = document.getElementById('aiReqInput').value.trim();
      if (!txt) return App.toast('جمله درخواست پرستار را وارد کنید.');

      const days = App.getDays();
      const ctx = {
        jYear: App.state.jYear,
        monthName: JalaliCal.months[App.state.jMonth - 1],
        startDay: days[0].dayNum,
        endDay: days[days.length - 1].dayNum
      };

      const btn = document.getElementById('aiReqParseBtn');
      btn.disabled = true;
      btn.textContent = '⏳ در حال تحلیل...';
      try {
        const res = await AIClient.call('request', txt, ctx);
        AIState.pendingConstraints = Array.isArray(res.constraints) ? res.constraints : [];
        renderReqReview();
      } catch (err) {
        App.toast('اتصال آنلاین ناموفق بود؛ تحلیل با موتور آفلاین انجام شد.');
        AIState.pendingConstraints = OfflinePersianNLP.parseRequest(txt, ctx).constraints;
        renderReqReview();
      } finally {
        btn.disabled = false;
        btn.textContent = '✨ تحلیل هوشمند جمله';
      }
    },

    cyclePendingPrio(idx) {
      const order = ['MANDATORY', 'PREFERRED', 'SUGGESTED'];
      const cur = AIState.pendingConstraints[idx].priority;
      AIState.pendingConstraints[idx].priority = order[(order.indexOf(cur) + 1) % 3];
      renderReqReview();
    },

    togglePendingCat(idx) {
      const item = AIState.pendingConstraints[idx];
      item.category = item.category === 'SPECIAL' ? 'STANDARD' : 'SPECIAL';
      renderReqReview();
    },

    removePending(idx) {
      AIState.pendingConstraints.splice(idx, 1);
      renderReqReview();
    },

    applyPendingRequests() {
      const nid = document.getElementById('reqNurseSelect')?.value;
      if (!nid || !AIState.pendingConstraints.length) return;
      applyConstraintsToNurse(nid, AIState.pendingConstraints);
      AIState.pendingConstraints = [];
      document.getElementById('aiReqReviewBox').style.display = 'none';
      document.getElementById('aiReqInput').value = '';
      App.toast('قیدها و شرایط ویژه با موفقیت روی پروفایل پرستار ثبت شد ✅');
    },

    deleteSpecialRule(nid, idx) {
      if (!App.state.specialRules?.[nid]) return;
      App.state.specialRules[nid].splice(idx, 1);
      App.saveState();
      renderActiveSpecialRulesList();
      App.toast('شرط ویژه حذف شد.');
    }
  };

  /* -----------------------------------------------------------------------
     ۱۰. راه‌اندازی خودکار پس از بارگذاری کامل فاز ۱
     ----------------------------------------------------------------------- */
  window.addEventListener('DOMContentLoaded', () => {
    AIClient.loadConfig();
    patchPhase1Engine();
    injectPhase2UI();
  });
})();

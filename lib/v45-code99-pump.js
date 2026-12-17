/* ============================================================================
 * Cardiac Ward Pro v45 — Live Code 99 ACLS Simulator & Smart CCU Syringe Pump
 * - Module 1 (#tab-code99): Multi-parameter ICU Monitor, 2-min CPR Cycle +
 *   110/min Metronome, Biphasic Defibrillator (Charge/Sync/Shock), Crash Cart
 *   IV Meds, Timestamped Training Log & Unofficial Practice Score
 * - Module 2 (#tab-pump): Dual-Channel Smart CCU Syringe Pump (TNG, Norepi,
 *   Dopamine, Dobutamine, Amiodarone, Heparin) + Real-time Pharmacodynamic
 *   Hemodynamic Monitor (BP/MAP/HR/CO/SVR/Urine Output + RV-MI TNG Safety Trap)
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const LS_CODE_HIST = 'V45_CODE99_HISTORY';

  function mountTabSibling(id) {
    let el = document.getElementById('tab-' + id);
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tab-' + id;
    el.className = 'container';
    const anchor = document.getElementById('tab-accreditation') || document.getElementById('tab-settings');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(el, anchor.nextSibling);
    } else {
      document.body.appendChild(el);
    }
    return el;
  }

  function fmtSec(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  // ==========================================================================
  // MODULE 1: LIVE CODE 99 & ACLS MEGA-CODE SIMULATOR (#tab-code99)
  // ==========================================================================
  const CODE_SCENARIOS = {
    vf_stemi: {
      id: 'vf_stemi',
      title: 'VF مقاوم در STEMI قدامی',
      rhythm: 'vf',
      shockable: true,
      shocksNeeded: 2,
      needsAmio: true,
      hr: 0, bp: '0/0', spo2: 72, etco2: 14,
      vignette: 'بیمار ۵۸ ساله در تخت ۳ CCU با Anterior STEMI ناگهان بی‌هوش و بدون نبض شده است؛ مانیتور فیبریلاسیون بطنی (VF) نشان می‌دهد.'
    },
    pvt: {
      id: 'pvt',
      title: 'Pulseless VT (تاکی‌کاردی بطنی بدون نبض)',
      rhythm: 'vt',
      shockable: true,
      shocksNeeded: 1,
      needsAmio: false,
      hr: 192, bp: '0/0', spo2: 76, etco2: 16,
      vignette: 'بیمار با سابقه EF 25% دچار VT مونومورفیک با سرعت ۱۹۲ و بدون نبض کاروتید شده است. در این سناریوی آموزشی چه اقداماتی را تمرین می‌کنید؟'
    },
    asystole: {
      id: 'asystole',
      title: 'آسیستول (خط صاف — غیرقابل شوک)',
      rhythm: 'asystole',
      shockable: false,
      shocksNeeded: 0,
      needsEpi: true,
      hr: 0, bp: '0/0', spo2: 68, etco2: 11,
      vignette: 'مانیتور خط صاف (Asystole) نشان می‌دهد و اتصالات لید تایید شده است. نبض وجود ندارد؛ توجه: شوک در آسیستول ممنوع است!'
    },
    pea: {
      id: 'pea',
      title: 'PEA (فعالیت الکتریکی بدون نبض)',
      rhythm: 'pea',
      shockable: false,
      shocksNeeded: 0,
      needsEpi: true,
      hr: 58, bp: '0/0', spo2: 74, etco2: 13,
      vignette: 'ریتم آهسته روی مانیتور دیده می‌شود اما نبض کاروتید لمس نمی‌شود (PEA). تمرکز روی CPR باکیفیت، اپی‌نفرین زودهنگام و بررسی علل H&T.'
    },
    brady_unstable: {
      id: 'brady_unstable',
      title: 'برادی‌کاردی علامت‌دار ناپایدار',
      rhythm: 'brady',
      shockable: false,
      shocksNeeded: 0,
      needsAtropine: true,
      hr: 34, bp: '72/44', spo2: 88, etco2: 29,
      vignette: 'بیمار با MI تحتانی دچار برادی‌کاردی ۳۴/min، افت فشار خون (72/44) و گیجی شده است. خط اول درمانی چیست؟'
    }
  };

  const code99 = {
    mounted: false,
    active: false,
    scenarioId: 'vf_stemi',
    rhythm: 'vf',
    elapsedSec: 0,
    cprRunning: false,
    cprCycleLeft: 120,
    metronomeOn: false,
    metronomeTimer: 0,
    tickTimer: 0,
    waveTimer: 0,
    wavePhase: 0,
    defibJoules: 200,
    defibSync: false,
    defibCharged: false,
    shocksGiven: 0,
    epiCount: 0,
    lastEpiSec: -999,
    amioGiven: false,
    atropineGiven: false,
    airwaySecured: false,
    rosc: false,
    score: 100,
    mistakes: [],
    log: [],
    soundOn: true
  };

  function getCodeHistory() {
    try {
      const raw = JSON.parse(localStorage.getItem(LS_CODE_HIST) || '[]');
      return Array.isArray(raw) ? raw : [];
    } catch (e) { return []; }
  }

  function saveCodeResult(entry) {
    try {
      const list = getCodeHistory();
      list.unshift(entry);
      localStorage.setItem(LS_CODE_HIST, JSON.stringify(list.slice(0, 12)));
    } catch (e) {}
  }

  function addCodeLog(text, tone) {
    code99.log.unshift({
      time: fmtSec(code99.elapsedSec),
      text,
      tone: tone || 'info'
    });
    if (code99.log.length > 35) code99.log.length = 35;
    renderCodeLog();
  }

  function flashShockScreen() {
    let f = document.getElementById('v45ShockFlash');
    if (!f) {
      f = document.createElement('div');
      f.id = 'v45ShockFlash';
      f.className = 'v45-shock-flash';
      document.body.appendChild(f);
    }
    f.classList.add('on');
    window.setTimeout(() => f.classList.remove('on'), 190);
  }

  function resetCodeScenario(scId) {
    const sc = CODE_SCENARIOS[scId] || CODE_SCENARIOS.vf_stemi;
    code99.scenarioId = sc.id;
    code99.rhythm = sc.rhythm;
    code99.elapsedSec = 0;
    code99.cprRunning = false;
    code99.cprCycleLeft = 120;
    code99.defibCharged = false;
    code99.defibSync = sc.rhythm === 'brady' ? false : false;
    code99.shocksGiven = 0;
    code99.epiCount = 0;
    code99.lastEpiSec = -999;
    code99.amioGiven = false;
    code99.atropineGiven = false;
    code99.airwaySecured = false;
    code99.rosc = false;
    code99.score = 100;
    code99.mistakes = [];
    code99.log = [];
    stopCodeMetronome();
    addCodeLog('شروع سناریو: ' + sc.title, 'warn');
    renderCode99();
  }

  function stopCodeMetronome() {
    code99.metronomeOn = false;
    if (code99.metronomeTimer) {
      window.clearInterval(code99.metronomeTimer);
      code99.metronomeTimer = 0;
    }
  }

  function toggleCodeMetronome(force) {
    const want = typeof force === 'boolean' ? force : !code99.metronomeOn;
    stopCodeMetronome();
    if (!want) {
      syncCodeHud();
      return;
    }
    code99.metronomeOn = true;
    if (window.V45Audio) window.V45Audio.unlock();
    let beat = 0;
    code99.metronomeTimer = window.setInterval(() => {
      if (!code99.active || !code99.metronomeOn) {
        stopCodeMetronome();
        return;
      }
      beat++;
      if (code99.soundOn && window.V45Audio) {
        window.V45Audio.playMetronomeTick(beat % 30 === 1);
      }
    }, Math.round(60000 / 110)); // 110 compressions/min AHA standard
    syncCodeHud();
  }

  function triggerRosc(reason) {
    code99.rosc = true;
    code99.rhythm = 'sinus_rosc';
    code99.cprRunning = false;
    stopCodeMetronome();
    addCodeLog('بازگشت گردش خون خودبه‌خودی (ROSC)! ' + reason, 'ok');
    if (code99.soundOn && window.V45Audio) window.V45Audio.playQrsBeep(98);
    const sc = CODE_SCENARIOS[code99.scenarioId];
    saveCodeResult({
      scenario: sc.title,
      score: Math.max(0, code99.score),
      duration: fmtSec(code99.elapsedSec),
      shocks: code99.shocksGiven,
      epi: code99.epiCount,
      date: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
    });
    renderCode99();
  }

  function handleCodeAction(action, param) {
    const sc = CODE_SCENARIOS[code99.scenarioId] || CODE_SCENARIOS.vf_stemi;
    if (window.V45Audio) window.V45Audio.unlock();

    if (action === 'toggle_cpr') {
      if (code99.rosc) return;
      code99.cprRunning = !code99.cprRunning;
      if (code99.cprRunning) {
        addCodeLog('شروع ماساژ قلبی باکیفیت (۱۱۰/min، عمق ۵-۶ سانتی‌متر)', 'ok');
        toggleCodeMetronome(true);
      } else {
        addCodeLog('توقف موقت ماساژ جهت چک ریتم و نبض (< ۱۰ ثانیه)', 'info');
        toggleCodeMetronome(false);
      }
      syncCodeHud();
      return;
    }

    if (action === 'set_joules') {
      code99.defibJoules = Number(param) || 200;
      code99.defibCharged = false;
      syncCodeHud();
      return;
    }

    if (action === 'toggle_sync') {
      code99.defibSync = !code99.defibSync;
      addCodeLog(code99.defibSync ? 'حالت Sync (کاردیوورژن هم‌زمان) فعال شد' : 'حالت Sync غیرفعال شد (دفیبریلاسیون غیراسنکرون)', 'info');
      syncCodeHud();
      return;
    }

    if (action === 'charge') {
      if (code99.rosc) return;
      code99.defibCharged = true;
      if (code99.soundOn && window.V45Audio) window.V45Audio.playDefibCharge();
      addCodeLog('دفیبریلاتور روی ' + code99.defibJoules + ' ژول شارژ شد — آماده تخلیه!', 'warn');
      syncCodeHud();
      return;
    }

    if (action === 'shock') {
      if (!code99.defibCharged) {
        addCodeLog('ابتدا دکمه «شارژ دستگاه» را بزنید!', 'warn');
        return;
      }
      code99.defibCharged = false;
      code99.shocksGiven += 1;
      flashShockScreen();
      if (code99.soundOn && window.V45Audio) window.V45Audio.playDefibShock();

      if (!sc.shockable) {
        code99.score = Math.max(0, code99.score - 25);
        code99.mistakes.push('تخلیه شوک در ریتم غیرقابل شوک (' + sc.title + ') با قواعد این سناریوی آموزشی ناسازگار است.');
        addCodeLog('خطای مهم تمرینی (-۲۵ امتیاز): این ریتم در سناریو قابل شوک نیست.', 'danger');
        if (code99.soundOn && window.V45Audio) window.V45Audio.playAlarm(true);
        syncCodeHud();
        return;
      }
      if (code99.defibSync && (code99.rhythm === 'vf' || code99.rhythm === 'vt')) {
        code99.score = Math.max(0, code99.score - 10);
        addCodeLog('نکته بالینی (-۱۰ امتیاز): برای VF/pVT حالت Sync را خاموش کنید تا تخلیه بدون تاخیر انجام شود.', 'warn');
      }
      addCodeLog('شوک شماره ' + code99.shocksGiven + ' با انرژی ' + code99.defibJoules + ' ژول تخلیه شد — ادامه فوری CPR!', 'ok');
      code99.cprCycleLeft = 120;

      const metAmio = !sc.needsAmio || code99.amioGiven || code99.shocksGiven >= 3;
      if (code99.shocksGiven >= sc.shocksNeeded && metAmio) {
        triggerRosc('تبدیل موفق ریتم شوک‌پذیر پس از ' + code99.shocksGiven + ' شوک.');
      } else if (sc.needsAmio && !code99.amioGiven) {
        addCodeLog('ریتم همچنان VF مقاوم است! پس از CPR، اپی‌نفرین و آمیودارون ۳۰۰mg تزریق و مجدداً شوک دهید.', 'warn');
      }
      syncCodeHud();
      return;
    }

    if (action === 'med_epi') {
      if (code99.rosc) return;
      const since = code99.elapsedSec - code99.lastEpiSec;
      if (code99.epiCount > 0 && since < 150) {
        code99.score = Math.max(0, code99.score - 8);
        addCodeLog('هشدار فاصله زمانی (-۸ امتیاز): از دوز قبلی اپی‌نفرین کمتر از ۳ دقیقه گذشته است (' + fmtSec(since) + ').', 'warn');
      }
      code99.epiCount += 1;
      code99.lastEpiSec = code99.elapsedSec;
      addCodeLog('تزریق اپی‌نفرین ۱mg وریدی (دوز #' + code99.epiCount + ') + ۲۰cc نرمال سالین فلاش', 'ok');
      if (sc.needsEpi && code99.cprRunning && code99.epiCount >= 1 && code99.airwaySecured) {
        triggerRosc('پاسخ مناسب به CPR باکیفیت، اکسیژناسیون و اپی‌نفرین زودهنگام.');
      }
      syncCodeHud();
      return;
    }

    if (action === 'med_amio') {
      if (code99.rosc) return;
      const dose = code99.amioGiven ? '۱۵۰mg' : '۳۰۰mg';
      code99.amioGiven = true;
      addCodeLog('تزریق آمیودارون ' + dose + ' بولوس وریدی برای VF/pVT مقاوم به شوک', 'ok');
      syncCodeHud();
      return;
    }

    if (action === 'med_atropine') {
      if (code99.rosc) return;
      code99.atropineGiven = true;
      addCodeLog('تزریق آتروپین ۱mg وریدی بولوس', 'ok');
      if (sc.needsAtropine) {
        triggerRosc('افزایش ضربان قلب به ۷۸ و تثبیت فشار خون پس از آتروپین ۱mg.');
      }
      syncCodeHud();
      return;
    }

    if (action === 'med_lido') {
      code99.amioGiven = true;
      addCodeLog('تزریق لیدوکائین ۱–۱.۵ mg/kg وریدی (جایگزین استاندارد آمیودارون)', 'ok');
      syncCodeHud();
      return;
    }

    if (action === 'airway') {
      code99.airwaySecured = true;
      addCodeLog('مدیریت راه هوایی پیشرفته / آمبوبگ با اکسیژن ۱۰۰٪ + پایش EtCO2 (۱۰ تنفس در دقیقه)', 'ok');
      if (sc.needsEpi && code99.cprRunning && code99.epiCount >= 1) {
        triggerRosc('برقراری تهویه موثر همراه با CPR و اپی‌نفرین.');
      }
      syncCodeHud();
      return;
    }

    if (action === 'toggle_sound') {
      code99.soundOn = !code99.soundOn;
      syncCodeHud();
    }
  }

  function sampleCodeWave(rhythm, t) {
    const u = ((t % 1) + 1) % 1;
    const g = (mu, sig) => Math.exp(-0.5 * Math.pow((u - mu) / sig, 2));
    if (rhythm === 'vf') {
      return Math.sin(t * 21) * 0.45 + Math.sin(t * 37) * 0.32 + Math.cos(t * 53) * 0.16;
    }
    if (rhythm === 'vt') {
      const w = ((t * 2.6) % 1 + 1) % 1;
      return 1.15 * Math.exp(-0.5 * Math.pow((w - 0.34) / 0.11, 2)) - 0.55 * Math.exp(-0.5 * Math.pow((w - 0.7) / 0.12, 2));
    }
    if (rhythm === 'asystole') {
      return Math.sin(t * 4) * 0.02 + (code99.cprRunning ? Math.sin(t * 14) * 0.28 : 0);
    }
    if (rhythm === 'brady' || rhythm === 'pea') {
      const s = ((t * 0.55) % 1 + 1) % 1;
      const qrs = 0.95 * Math.exp(-0.5 * Math.pow((s - 0.3) / 0.022, 2)) - 0.22 * Math.exp(-0.5 * Math.pow((s - 0.34) / 0.02, 2));
      const tw = 0.25 * Math.exp(-0.5 * Math.pow((s - 0.52) / 0.06, 2));
      return qrs + tw;
    }
    // sinus_rosc
    return 0.16 * g(0.14, 0.03) - 0.10 * g(0.24, 0.01) + 1.12 * g(0.27, 0.014) - 0.25 * g(0.30, 0.015) + 0.30 * g(0.52, 0.055);
  }

  function drawCodeMonitor() {
    const canvas = document.getElementById('v45CodeMonitorCanvas');
    if (!canvas || !code99.active) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 460));
    const h = Math.max(210, Math.round(rect.height || 230));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    code99.wavePhase += 0.022;
    ctx.fillStyle = '#030711';
    ctx.fillRect(0, 0, w, h);

    // Subtle monitor grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x < w; x += 28) { ctx.moveTo(x, 0); ctx.lineTo(x, h); }
    for (let y = 0; y < h; y += 28) { ctx.moveTo(0, y); ctx.lineTo(w, y); }
    ctx.stroke();

    // 1) ECG Lead II Trace (Green or Crimson in Arrest)
    const ecgY = h * 0.28;
    ctx.strokeStyle = (code99.rhythm === 'vf' || code99.rhythm === 'vt' || code99.rhythm === 'asystole') ? '#fb7185' : '#34d399';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 2) {
      const t = code99.wavePhase + (x / w) * 3.2;
      const v = sampleCodeWave(code99.rhythm, t);
      const y = ecgY - v * 34;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 2) Plethysmograph SpO2 Wave (Cyan)
    const plethY = h * 0.62;
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    const hasPulse = code99.rosc || code99.rhythm === 'brady' || code99.cprRunning;
    for (let x = 0; x < w; x += 2) {
      const u = ((code99.wavePhase * 1.1 + (x / w) * 3.0) % 1 + 1) % 1;
      const amp = hasPulse ? (Math.exp(-Math.pow((u - 0.28) / 0.11, 2)) + 0.35 * Math.exp(-Math.pow((u - 0.52) / 0.12, 2))) : 0.03;
      const y = plethY - amp * (code99.rosc ? 24 : (code99.cprRunning ? 14 : 6));
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // 3) Capnography EtCO2 Wave (Amber)
    const co2Y = h * 0.88;
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    const co2H = code99.rosc ? 26 : (code99.cprRunning ? 16 : 6);
    for (let x = 0; x < w; x += 2) {
      const u = ((code99.wavePhase * 0.45 + (x / w) * 2.2) % 1 + 1) % 1;
      const plateau = (u > 0.25 && u < 0.72) ? 1 : 0;
      const y = co2Y - plateau * co2H;
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Trace Labels
    ctx.font = '700 11px monospace';
    ctx.fillStyle = '#34d399'; ctx.fillText('II  1mV', 10, 18);
    ctx.fillStyle = '#38bdf8'; ctx.fillText('PLETH', 10, plethY - 22);
    ctx.fillStyle = '#fbbf24'; ctx.fillText('EtCO2', 10, co2Y - 24);
  }

  function renderCodeLog() {
    const box = document.getElementById('v45CodeLogList');
    if (!box) return;
    box.innerHTML = code99.log.map((item) => {
      const col = item.tone === 'danger' ? '#fb7185' : (item.tone === 'ok' ? '#34d399' : (item.tone === 'warn' ? '#fbbf24' : 'var(--v45-text)'));
      return '<div class="v45-log-item">'
        + '<span style="color:' + col + ';font-weight:700;">' + esc(item.text) + '</span>'
        + '<span class="v45-num" style="color:var(--v45-muted);flex-shrink:0;">' + esc(item.time) + '</span>'
        + '</div>';
    }).join('');
  }

  function syncCodeHud() {
    const sc = CODE_SCENARIOS[code99.scenarioId] || CODE_SCENARIOS.vf_stemi;
    const hrEl = document.getElementById('v45CodeHr');
    const bpEl = document.getElementById('v45CodeBp');
    const spo2El = document.getElementById('v45CodeSpo2');
    const co2El = document.getElementById('v45CodeCo2');
    const elapsedEl = document.getElementById('v45CodeElapsed');
    const cycleEl = document.getElementById('v45CodeCycle');
    const scoreEl = document.getElementById('v45CodeScore');
    const epiTimerEl = document.getElementById('v45CodeEpiTimer');
    const cprBtn = document.getElementById('v45BtnToggleCpr');
    const shockBtn = document.getElementById('v45BtnShock');
    const syncBtn = document.getElementById('v45BtnSync');
    const soundBtn = document.getElementById('v45BtnCodeSound');

    if (hrEl) hrEl.textContent = code99.rosc ? '82' : (sc.hr ? String(sc.hr) : '---');
    if (bpEl) bpEl.textContent = code99.rosc ? '114/72' : (code99.cprRunning ? '68/30' : sc.bp);
    if (spo2El) spo2El.textContent = (code99.rosc ? 98 : (code99.airwaySecured ? 91 : sc.spo2)) + '%';
    if (co2El) co2El.textContent = (code99.rosc ? 38 : (code99.cprRunning ? 21 : sc.etco2)) + ' mmHg';
    if (elapsedEl) elapsedEl.textContent = fmtSec(code99.elapsedSec);
    if (cycleEl) cycleEl.textContent = fmtSec(code99.cprCycleLeft);
    if (scoreEl) scoreEl.textContent = code99.score + ' / 100';
    if (epiTimerEl) {
      epiTimerEl.textContent = code99.epiCount === 0
        ? 'تزریق نشده'
        : (code99.epiCount + ' دوز (' + fmtSec(code99.elapsedSec - code99.lastEpiSec) + ' پیش)');
    }
    if (cprBtn) {
      cprBtn.textContent = code99.cprRunning ? 'توقف موقت CPR (چک ریتم)' : 'شروع CPR + مترونوم ۱۱۰';
      cprBtn.className = 'v45-btn ' + (code99.cprRunning ? 'is-warn' : 'is-ok');
    }
    if (shockBtn) {
      shockBtn.disabled = !code99.defibCharged;
      shockBtn.textContent = code99.defibCharged
        ? ('تخلیه شوک ' + code99.defibJoules + ' ژول!')
        : 'ابتدا شارژ کنید';
    }
    if (syncBtn) {
      syncBtn.classList.toggle('active', code99.defibSync);
      syncBtn.textContent = code99.defibSync ? 'Sync: روشن' : 'Sync: خاموش';
    }
    if (soundBtn) {
      soundBtn.textContent = code99.soundOn ? 'صدا: روشن' : 'صدا: بی‌صدا';
    }
    document.querySelectorAll('[data-v45-joule]').forEach((b) => {
      b.classList.toggle('active', Number(b.getAttribute('data-v45-joule')) === code99.defibJoules);
    });
  }

  function renderCode99() {
    const root = mountTabSibling('code99');
    const sc = CODE_SCENARIOS[code99.scenarioId] || CODE_SCENARIOS.vf_stemi;
    const hist = getCodeHistory();

    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">اتاق شبیه‌ساز زنده کد ۹۹ و احیای قلبی-ریوی (ACLS)</h2>'
      + '      <p class="v45-sub">تمرین سناریویی ایست قلبی با مانیتور شبیه‌سازی‌شده، دفیبریلاتور و امتیاز تمرین غیررسمی</p>'
      + '    </div>'
      + '    <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + '      <button type="button" class="v45-btn" id="v45BtnCodeSound">' + (code99.soundOn ? 'صدا: روشن' : 'صدا: بی‌صدا') + '</button>'
      + '      <button type="button" class="v45-btn is-primary" id="v45BtnCodeReset">شروع مجدد سناریو</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v45-alert-banner is-warn" role="note" aria-label="محدودیت‌های شبیه‌ساز کد ۹۹">'
      + '    این محیط فقط برای تمرین آموزشی با داده‌های شبیه‌سازی‌شده است؛ الگوریتم‌ها، دوزها، مقادیر مانیتور و نتیجهٔ ROSC اعتبارسنجی بالینی نشده‌اند. برای مراقبت واقعی، تصمیم‌گیری درمانی یا آموزش رسمی/مورد تأیید AHA استفاده نشود. امتیاز و ثبت رویدادها نیز رسمی نیستند.'
      + '  </div>'
      + '  <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + Object.values(CODE_SCENARIOS).map((item) => (
          '<button type="button" class="v45-btn ' + (item.id === sc.id ? 'active' : '') + '" data-v45-sc="' + item.id + '">' + esc(item.title) + '</button>'
        )).join('')
      + '  </div>'
      + '  <div class="v45-alert-banner ' + (code99.rosc ? 'is-ok' : 'is-danger') + '">'
      + '    <strong>' + (code99.rosc ? 'وضعیت: ROSC پایدار — انتقال به مراقبت‌های پس از احیا' : 'سناریوی فعال بحران: ' + esc(sc.title)) + '</strong>'
      + '    <div style="margin-top:4px;">' + esc(sc.vignette) + '</div>'
      + '  </div>'
      + '  <div class="v45-monitor-box">'
      + '    <div class="v45-monitor-top">'
      + '      <span>مانیتور تله‌متری کد ۹۹ — تخت ۳ CCU</span>'
      + '      <div class="v45-meta-line" style="color:#cbd5e1;">'
      + '        <span>زمان کد: <b class="v45-num" id="v45CodeElapsed">00:00</b></span>'
      + '        <span>·</span>'
      + '        <span>چرخه ۲ دقیقه CPR: <b class="v45-num" id="v45CodeCycle" style="color:#fbbf24;">02:00</b></span>'
      + '        <span>·</span>'
      + '        <span>امتیاز تمرین (غیررسمی): <b class="v45-num" id="v45CodeScore" style="color:#34d399;">100 / 100</b></span>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v45-monitor-stage">'
      + '      <div class="v45-monitor-wave"><canvas id="v45CodeMonitorCanvas" aria-label="مانیتور زنده کد ۹۹"></canvas></div>'
      + '      <div class="v45-monitor-vitals">'
      + '        <div class="v45-vital-row"><span class="v45-vital-lbl">HR (BPM)</span><span class="v45-vital-val v45-num" id="v45CodeHr" style="color:#34d399;">---</span></div>'
      + '        <div class="v45-vital-row"><span class="v45-vital-lbl">NIBP (mmHg)</span><span class="v45-vital-val v45-num" id="v45CodeBp" style="color:#fb7185;">0/0</span></div>'
      + '        <div class="v45-vital-row"><span class="v45-vital-lbl">SpO2</span><span class="v45-vital-val v45-num" id="v45CodeSpo2" style="color:#38bdf8;">72%</span></div>'
      + '        <div class="v45-vital-row"><span class="v45-vital-lbl">EtCO2</span><span class="v45-vital-val v45-num" id="v45CodeCo2" style="color:#fbbf24;">14 mmHg</span></div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v45-grid-2">'
      + '    <div style="display:flex;flex-direction:column;gap:14px;">'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>۱. احیا و دفیبریلاتور دوفازی (Biphasic)</span><span class="v45-num" style="font-size:12px;color:var(--v45-muted);">اپی‌نفرین: <b id="v45CodeEpiTimer">تزریق نشده</b></span></h3>'
      + '        <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:10px;">'
      + '          <button type="button" class="v45-btn is-ok" id="v45BtnToggleCpr">شروع CPR + مترونوم ۱۱۰</button>'
      + '          <button type="button" class="v45-btn" id="v45BtnAirway">تامین راه هوایی / آمبوبگ + EtCO2</button>'
      + '        </div>'
      + '        <div class="v45-divider"></div>'
      + '        <div class="v45-defib-console">'
      + '          <button type="button" class="v45-btn" data-v45-joule="120">۱۲۰ ژول</button>'
      + '          <button type="button" class="v45-btn" data-v45-joule="150">۱۵۰ ژول</button>'
      + '          <button type="button" class="v45-btn active" data-v45-joule="200">۲۰۰ ژول</button>'
      + '          <button type="button" class="v45-btn" id="v45BtnSync">Sync: خاموش</button>'
      + '          <button type="button" class="v45-btn is-warn" id="v45BtnCharge">شارژ دستگاه</button>'
      + '          <button type="button" class="v45-btn is-danger" id="v45BtnShock" disabled>ابتدا شارژ کنید</button>'
      + '        </div>'
      + '      </div>'
      + '      <div class="v45-card">'
      + '        <h3 class="v45-card-title"><span>۲. داروهای ترالی احیا (Crash Cart IV Push)</span></h3>'
      + '        <div class="v45-med-grid">'
      + '          <button type="button" class="v45-btn is-primary" id="v45BtnEpi">اپی‌نفرین ۱mg (هر ۳-۵ دقیقه)</button>'
      + '          <button type="button" class="v45-btn" id="v45BtnAmio">آمیودارون ۳۰۰ / ۱۵۰ mg</button>'
      + '          <button type="button" class="v45-btn" id="v45BtnLido">لیدوکائین ۱–۱.۵ mg/kg</button>'
      + '          <button type="button" class="v45-btn" id="v45BtnAtro">آتروپین ۱mg (برادی‌کاردی)</button>'
      + '        </div>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v45-card">'
      + '      <h3 class="v45-card-title"><span>ثبت رویدادهای تمرینی کد ۹۹ (Code Log)</span><button type="button" class="v45-btn" style="min-height:34px;font-size:12px;" id="v45BtnCopyCodeLog">کپی گزارش تمرین</button></h3>'
      + '      <div class="v45-code-log" id="v45CodeLogList"></div>'
      + (hist.length ? (
          '<div class="v45-divider"></div>'
          + '<div style="font-size:12px;color:var(--v45-muted);font-weight:700;margin-bottom:6px;">سوابق اخیر تمرین کد ۹۹:</div>'
          + hist.slice(0, 3).map((h) => (
              '<div class="v45-meta-line" style="justify-content:space-between;padding:4px 0;">'
              + '<span>' + esc(h.scenario) + '</span>'
              + '<span class="v45-num" style="color:var(--v45-ok);font-weight:800;">امتیاز ' + h.score + ' · ' + esc(h.duration) + '</span>'
              + '</div>'
            )).join('')
        ) : '')
      + '    </div>'
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-v45-sc]').forEach((b) => {
      b.onclick = () => resetCodeScenario(b.getAttribute('data-v45-sc'));
    });
    root.querySelectorAll('[data-v45-joule]').forEach((b) => {
      b.onclick = () => handleCodeAction('set_joules', b.getAttribute('data-v45-joule'));
    });
    document.getElementById('v45BtnCodeReset').onclick = () => resetCodeScenario(code99.scenarioId);
    document.getElementById('v45BtnCodeSound').onclick = () => handleCodeAction('toggle_sound');
    document.getElementById('v45BtnToggleCpr').onclick = () => handleCodeAction('toggle_cpr');
    document.getElementById('v45BtnAirway').onclick = () => handleCodeAction('airway');
    document.getElementById('v45BtnSync').onclick = () => handleCodeAction('toggle_sync');
    document.getElementById('v45BtnCharge').onclick = () => handleCodeAction('charge');
    document.getElementById('v45BtnShock').onclick = () => handleCodeAction('shock');
    document.getElementById('v45BtnEpi').onclick = () => handleCodeAction('med_epi');
    document.getElementById('v45BtnAmio').onclick = () => handleCodeAction('med_amio');
    document.getElementById('v45BtnLido').onclick = () => handleCodeAction('med_lido');
    document.getElementById('v45BtnAtro').onclick = () => handleCodeAction('med_atropine');
    document.getElementById('v45BtnCopyCodeLog').onclick = () => {
      const txt = 'گزارش تمرین کد ۹۹ — ' + sc.title + ' | امتیاز تمرین غیررسمی: ' + code99.score + '/100\n'
        + code99.log.slice().reverse().map((l) => '[' + l.time + '] ' + l.text).join('\n');
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).catch(() => {});
      }
      addCodeLog('گزارش تایم‌لاین کد ۹۹ در کلیپ‌بورد کپی شد.', 'info');
    };

    renderCodeLog();
    syncCodeHud();
  }

  function startCode99Loop() {
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('sim_code99')) return;
    }
    code99.active = true;
    if (!code99.mounted) {
      code99.mounted = true;
      resetCodeScenario(code99.scenarioId);
    } else {
      renderCode99();
    }
    if (!code99.tickTimer) {
      code99.tickTimer = window.setInterval(() => {
        if (!code99.active || code99.rosc || document.hidden) return;
        code99.elapsedSec += 1;
        if (code99.cprRunning) {
          code99.cprCycleLeft -= 1;
          if (code99.cprCycleLeft <= 0) {
            code99.cprCycleLeft = 120;
            addCodeLog('پایان چرخه ۲ دقیقه CPR — تعویض فرد ماساژدهنده و چک فوری ریتم!', 'warn');
            if (code99.soundOn && window.V45Audio) window.V45Audio.playAlarm(false);
          }
        }
        syncCodeHud();
      }, 1000);
    }
    syncMonitorWaveTimers();
  }

  function stopCode99Loop() {
    code99.active = false;
    stopCodeMetronome();
    if (code99.tickTimer) { window.clearInterval(code99.tickTimer); code99.tickTimer = 0; }
    if (code99.waveTimer) { window.clearInterval(code99.waveTimer); code99.waveTimer = 0; }
  }

  // ==========================================================================
  // MODULE 2: SMART CCU SYRINGE PUMP & HEMODYNAMIC SIMULATOR (#tab-pump)
  // ==========================================================================
  const PUMP_DRUGS = {
    tng: {
      id: 'tng', name: 'نیتروگلیسیرین (TNG)', concText: '5mg در 50cc (100 µg/mL)',
      unit: 'µg/min', maxRateCc: 24, safeMaxCc: 18,
      rateToDose: (cc) => (cc * 100) / 60, // µg/min
      effect: (cc, p) => {
        const rvPenalty = p.isRvMi ? 2.6 : 1.0;
        return {
          dSbp: -cc * 3.8 * rvPenalty,
          dDbp: -cc * 2.1 * rvPenalty,
          dHr: cc * 1.15,
          dCo: p.isRvMi ? (-cc * 0.14) : (cc * 0.04),
          dSvr: -cc * 28,
          dPain: -cc * 0.55
        };
      }
    },
    norepi: {
      id: 'norepi', name: 'نوراپی‌نفرین (Levophed)', concText: '4mg در 50cc (80 µg/mL)',
      unit: 'µg/kg/min', maxRateCc: 20, safeMaxCc: 14,
      rateToDose: (cc, wt) => (cc * 80) / (60 * Math.max(40, wt)),
      effect: (cc) => ({
        dSbp: cc * 5.2,
        dDbp: cc * 3.1,
        dHr: cc * 0.7,
        dCo: cc * 0.06,
        dSvr: cc * 62,
        dPain: 0
      })
    },
    dobutamine: {
      id: 'dobutamine', name: 'دوبوتامین (اینوتروپ)', concText: '250mg در 50cc (5000 µg/mL)',
      unit: 'µg/kg/min', maxRateCc: 18, safeMaxCc: 14,
      rateToDose: (cc, wt) => (cc * 5000) / (60 * Math.max(40, wt)),
      effect: (cc) => ({
        dSbp: cc * 1.8,
        dDbp: -cc * 0.4,
        dHr: cc * 2.1,
        dCo: cc * 0.24,
        dSvr: -cc * 18,
        dPain: 0.1 * cc
      })
    },
    dopamine: {
      id: 'dopamine', name: 'دوپامین', concText: '200mg در 50cc (4000 µg/mL)',
      unit: 'µg/kg/min', maxRateCc: 20, safeMaxCc: 15,
      rateToDose: (cc, wt) => (cc * 4000) / (60 * Math.max(40, wt)),
      effect: (cc) => ({
        dSbp: cc * 3.6,
        dDbp: cc * 1.9,
        dHr: cc * 2.6,
        dCo: cc * 0.14,
        dSvr: cc * 32,
        dPain: 0
      })
    },
    amiodarone: {
      id: 'amiodarone', name: 'آمیودارون انفوزیون', concText: '300mg در 50cc (6 mg/mL)',
      unit: 'mg/min', maxRateCc: 15, safeMaxCc: 10,
      rateToDose: (cc) => (cc * 6) / 60,
      effect: (cc) => ({
        dSbp: -cc * 1.2,
        dDbp: -cc * 0.8,
        dHr: -cc * 2.4,
        dCo: 0,
        dSvr: -cc * 10,
        dPain: 0
      })
    },
    heparin: {
      id: 'heparin', name: 'هپارین (ضدانعقاد)', concText: '25,000 U در 50cc (500 U/mL)',
      unit: 'U/hr', maxRateCc: 6, safeMaxCc: 4.5,
      rateToDose: (cc) => cc * 500,
      effect: () => ({ dSbp: 0, dDbp: 0, dHr: 0, dCo: 0, dSvr: 0, dPain: 0 })
    }
  };

  const PUMP_PRESETS = {
    hypertensive_edema: {
      id: 'hypertensive_edema',
      label: 'ادم حاد ریه + بحران فشار خون',
      weight: 78,
      base: { sbp: 196, dbp: 112, hr: 114, co: 4.1, svr: 1680, pain: 7 },
      isRvMi: false,
      chA: { drug: 'tng', rate: 6, running: true },
      chB: { drug: 'heparin', rate: 2.0, running: false },
      goal: 'تمرین مشاهدهٔ پاسخ فرضی مدل هنگام تغییر نرخ انفوزیون؛ این سناریو توصیهٔ درمانی نیست.'
    },
    cardiogenic_shock: {
      id: 'cardiogenic_shock',
      label: 'شوک کاردیوژنیک (MAP پایین)',
      weight: 74,
      base: { sbp: 74, dbp: 44, hr: 122, co: 2.3, svr: 1050, pain: 4 },
      isRvMi: false,
      chA: { drug: 'norepi', rate: 5, running: true },
      chB: { drug: 'dobutamine', rate: 4, running: true },
      goal: 'تمرین مشاهدهٔ تغییرات فرضی MAP و برون‌ده قلبی در مدل؛ اعداد هدف، آستانهٔ درمانی نیستند.'
    },
    acs_chestpain: {
      id: 'acs_chestpain',
      label: 'درد قفسه سینه فعال (NSTEMI / ACS)',
      weight: 82,
      base: { sbp: 152, dbp: 90, hr: 92, co: 4.9, svr: 1250, pain: 8 },
      isRvMi: false,
      chA: { drug: 'tng', rate: 3, running: true },
      chB: { drug: 'heparin', rate: 2.4, running: true },
      goal: 'تمرین مشاهدهٔ پاسخ فرضی مدل به تغییر نرخ انفوزیون؛ این سناریو نسخه یا توصیهٔ درمانی نیست.'
    },
    rv_infarct_trap: {
      id: 'rv_infarct_trap',
      label: 'انفارکتوس بطن راست (تله خطرناک TNG!)',
      weight: 76,
      base: { sbp: 102, dbp: 64, hr: 68, co: 3.6, svr: 1180, pain: 6 },
      isRvMi: true,
      chA: { drug: 'tng', rate: 0, running: false },
      chB: { drug: 'norepi', rate: 0, running: false },
      goal: 'تمرین مشاهدهٔ رفتار مدل در سناریوی RV MI؛ هشدار شبیه‌سازی‌شده جایگزین ارزیابی بالینی نیست.'
    }
  };

  const pumpState = {
    mounted: false,
    active: false,
    presetId: 'hypertensive_edema',
    weight: 78,
    channels: [
      { id: 'A', drug: 'tng', rate: 6, running: true, volLeft: 48.0, alarm: '' },
      { id: 'B', drug: 'heparin', rate: 2.0, running: false, volLeft: 50.0, alarm: '' }
    ],
    cur: { sbp: 174, dbp: 100, hr: 118, co: 4.3, svr: 1510, pain: 4 },
    timer: 0,
    waveTimer: 0,
    wavePhase: 0
  };

  function getMonitorFrameInterval() {
    const core = window.V45ThreeCore;
    const config = core && typeof core.getQualityConfig === 'function' ? core.getQualityConfig() : null;
    if (config && config.mode === 'lite') return 100;
    if (config && config.mode === 'cinematic') return 45;
    return 65;
  }

  function syncMonitorWaveTimers() {
    if (code99.waveTimer) {
      window.clearInterval(code99.waveTimer);
      code99.waveTimer = 0;
    }
    if (pumpState.waveTimer) {
      window.clearInterval(pumpState.waveTimer);
      pumpState.waveTimer = 0;
    }
    if (document.hidden) return;
    const interval = getMonitorFrameInterval();
    if (code99.active) code99.waveTimer = window.setInterval(drawCodeMonitor, interval);
    if (pumpState.active) pumpState.waveTimer = window.setInterval(drawPumpArtLine, interval);
  }

  document.addEventListener('visibilitychange', syncMonitorWaveTimers);
  if (window.V45ThreeCore && typeof window.V45ThreeCore.onQualityChange === 'function') {
    window.V45ThreeCore.onQualityChange(syncMonitorWaveTimers);
  }

  function applyPumpPreset(presetId) {
    const p = PUMP_PRESETS[presetId] || PUMP_PRESETS.hypertensive_edema;
    pumpState.presetId = p.id;
    pumpState.weight = p.weight;
    pumpState.channels[0] = { id: 'A', drug: p.chA.drug, rate: p.chA.rate, running: p.chA.running, volLeft: 48.5, alarm: '' };
    pumpState.channels[1] = { id: 'B', drug: p.chB.drug, rate: p.chB.rate, running: p.chB.running, volLeft: 50.0, alarm: '' };
    pumpState.cur = { ...p.base };
    renderPumpTab();
  }

  function computeTargetHemodynamics() {
    const preset = PUMP_PRESETS[pumpState.presetId] || PUMP_PRESETS.hypertensive_edema;
    const t = { ...preset.base };
    pumpState.channels.forEach((ch) => {
      if (!ch.running || ch.alarm || ch.volLeft <= 0) return;
      const d = PUMP_DRUGS[ch.drug];
      if (!d) return;
      const eff = d.effect(ch.rate, preset);
      t.sbp += eff.dSbp;
      t.dbp += eff.dDbp;
      t.hr += eff.dHr;
      t.co += eff.dCo;
      t.svr += eff.dSvr;
      t.pain += eff.dPain;
    });
    t.sbp = Math.max(48, Math.min(230, t.sbp));
    t.dbp = Math.max(28, Math.min(135, t.dbp));
    t.hr = Math.max(36, Math.min(185, t.hr));
    t.co = Math.max(1.2, Math.min(8.5, t.co));
    t.svr = Math.max(550, Math.min(2400, t.svr));
    t.pain = Math.max(0, Math.min(10, t.pain));
    return t;
  }

  function stepPumpPhysiology() {
    if (!pumpState.active || document.hidden) return;
    const target = computeTargetHemodynamics();
    const k = 0.18;
    pumpState.cur.sbp += (target.sbp - pumpState.cur.sbp) * k;
    pumpState.cur.dbp += (target.dbp - pumpState.cur.dbp) * k;
    pumpState.cur.hr += (target.hr - pumpState.cur.hr) * k;
    pumpState.cur.co += (target.co - pumpState.cur.co) * k;
    pumpState.cur.svr += (target.svr - pumpState.cur.svr) * k;
    pumpState.cur.pain += (target.pain - pumpState.cur.pain) * k;

    // Advance syringe plunger smoothly
    pumpState.channels.forEach((ch) => {
      if (ch.running && !ch.alarm && ch.volLeft > 0) {
        ch.volLeft = Math.max(0, ch.volLeft - (ch.rate / 3600) * 18); // accelerated visual feed
        if (ch.volLeft <= 0.1) {
          ch.alarm = 'پایان سرنگ (Syringe Empty)';
          ch.running = false;
          if (window.V45Audio) window.V45Audio.playAlarm(false);
        }
      }
    });
    syncPumpHud();
  }

  function drawPumpArtLine() {
    const c = document.getElementById('v45PumpArtCanvas');
    if (!c || !pumpState.active) return;
    const rect = c.getBoundingClientRect();
    const w = Math.max(240, Math.round(rect.width || 440));
    const h = Math.max(96, Math.round(rect.height || 105));
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const ctx = c.getContext('2d');
    if (!ctx) return;

    pumpState.wavePhase += (pumpState.cur.hr / 60) * 0.045;
    ctx.fillStyle = '#040a16';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.35); ctx.lineTo(w, h * 0.35);
    ctx.moveTo(0, h * 0.72); ctx.lineTo(w, h * 0.72);
    ctx.stroke();

    const sbp = pumpState.cur.sbp;
    const dbp = pumpState.cur.dbp;
    const pulseP = Math.max(14, sbp - dbp);

    ctx.strokeStyle = sbp < 90 ? '#fb7185' : (sbp > 175 ? '#fbbf24' : '#f43f5e');
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let x = 0; x < w; x += 2) {
      const u = ((pumpState.wavePhase + (x / w) * 3.4) % 1 + 1) % 1;
      // Realistic arterial pressure waveform with dicrotic notch
      const sysPeak = Math.exp(-Math.pow((u - 0.24) / 0.08, 2));
      const dicrotic = 0.42 * Math.exp(-Math.pow((u - 0.48) / 0.11, 2));
      const mmHg = dbp + pulseP * Math.min(1, sysPeak + dicrotic * 0.85);
      const y = h - 10 - ((mmHg - 25) / 210) * (h - 22);
      if (x === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.font = '700 11px monospace';
    ctx.fillStyle = '#fca5a5';
    ctx.fillText('ABP (Arterial Line)  ' + Math.round(sbp) + '/' + Math.round(dbp), 10, 16);
  }

  function syncPumpHud() {
    const sbp = Math.round(pumpState.cur.sbp);
    const dbp = Math.round(pumpState.cur.dbp);
    const map = Math.round((sbp + 2 * dbp) / 3);
    const hr = Math.round(pumpState.cur.hr);
    const co = pumpState.cur.co.toFixed(1);
    const svr = Math.round(pumpState.cur.svr);
    const pain = Math.round(pumpState.cur.pain);
    const urine = Math.max(5, Math.round((map - 42) * 1.35));

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('v45PumpBp', sbp + '/' + dbp);
    setTxt('v45PumpMap', String(map));
    setTxt('v45PumpHr', String(hr));
    setTxt('v45PumpCo', co + ' L/m');
    setTxt('v45PumpSvr', String(svr));
    setTxt('v45PumpUrine', urine + ' cc/h');
    setTxt('v45PumpPain', pain + ' / 10');

    // Educational feedback for the synthetic model; not a patient safety assessment.
    const preset = PUMP_PRESETS[pumpState.presetId] || PUMP_PRESETS.hypertensive_edema;
    const alertEl = document.getElementById('v45PumpModelFeedback');
    if (alertEl) {
      const tngActive = pumpState.channels.some((c) => c.drug === 'tng' && c.running && c.rate > 0);
      let cls = 'is-warn';
      let msg = 'پاسخ محاسبه‌شدهٔ مدل در محدودهٔ نمایشی سناریو است؛ این وضعیت، ارزیابی بیمار یا توصیهٔ ادامهٔ درمان نیست.';
      if (preset.isRvMi && tngActive && sbp < 90) {
        cls = 'is-danger';
        msg = 'در مدل، با این ورودی‌ها فشار سیستولیک پایین نمایش داده می‌شود. این هشدار صرفاً آموزشی است و دستور قطع دارو یا تجویز مایع نیست.';
      } else if (map < 65 || sbp < 88) {
        cls = 'is-danger';
        msg = 'مدل مقدار MAP برابر ' + map + ' mmHg را نمایش می‌دهد؛ این خروجی و آستانه‌ها توصیهٔ درمانی یا پیش‌بینی وضعیت بیمار نیستند.';
      } else if (sbp > 180) {
        cls = 'is-warn';
        msg = 'مدل مقدار فشار ' + sbp + '/' + dbp + ' mmHg را نمایش می‌دهد؛ این خروجی مبنای تیتره‌کردن دارو یا هدف بالینی نیست.';
      } else if (hr > 135) {
        cls = 'is-warn';
        msg = 'مدل ضربان ' + hr + ' BPM را نمایش می‌دهد؛ علت‌یابی یا تغییر دوز را نمی‌توان از این شبیه‌سازی نتیجه گرفت.';
      }
      alertEl.className = 'v45-alert-banner ' + cls;
      alertEl.textContent = msg;
    }

    // Update each channel LCD & syringe plunger
    pumpState.channels.forEach((ch, idx) => {
      const d = PUMP_DRUGS[ch.drug] || PUMP_DRUGS.tng;
      const dose = d.rateToDose(ch.rate, pumpState.weight);
      setTxt('v45ChRate' + idx, ch.rate.toFixed(1));
      setTxt('v45ChDose' + idx, (dose >= 10 ? dose.toFixed(0) : dose.toFixed(2)) + ' ' + d.unit);
      setTxt('v45ChVol' + idx, ch.volLeft.toFixed(1) + ' / 50 cc');
      const fill = document.getElementById('v45ChFill' + idx);
      if (fill) fill.style.width = Math.max(0, Math.min(100, (ch.volLeft / 50) * 100)) + '%';
      const stEl = document.getElementById('v45ChStatus' + idx);
      if (stEl) {
        stEl.textContent = ch.alarm ? ('آلارم: ' + ch.alarm) : (ch.running ? 'در حال تزریق' : 'متوقف (Hold)');
        stEl.style.color = ch.alarm ? '#fb7185' : (ch.running ? '#34d399' : '#94a3b8');
      }
    });
  }

  function renderPumpTab() {
    const root = mountTabSibling('pump');
    const preset = PUMP_PRESETS[pumpState.presetId] || PUMP_PRESETS.hypertensive_edema;

    root.innerHTML = ''
      + '<div class="v45-shell">'
      + '  <div class="v45-header">'
      + '    <div>'
      + '      <h2 class="v45-title">شبیه‌ساز هوشمند پمپ سرنگ دوکاناله و همودینامیک CCU</h2>'
      + '      <p class="v45-sub">نمایش فرضی اثر تغییر نرخ انفوزیون داروها بر مقادیر شبیه‌سازی‌شدهٔ BP، MAP و Cardiac Output</p>'
      + '    </div>'
      + '    <div style="display:flex;align-items:center;gap:8px;">'
      + '      <label style="font-size:12.5px;color:var(--v45-muted);">وزن بیمار (kg):</label>'
      + '      <input type="number" id="v45PumpWeight" value="' + pumpState.weight + '" min="40" max="150" style="width:74px;min-height:40px;border-radius:10px;border:1px solid var(--v45-border);background:var(--v45-surface-alt);color:var(--v45-text);padding:0 10px;font-weight:800;">'
      + '    </div>'
      + '  </div>'
      + '  <div class="v45-alert-banner is-warn" role="note" aria-label="محدودیت‌های شبیه‌ساز پمپ CCU">'
      + '    این پمپ و پاسخ‌های همودینامیک آن صرفاً شبیه‌سازی آموزشی و اعتبارسنجی‌نشده‌اند. مقادیر دوز، غلظت، فشار، برون‌ده قلبی، ادرار و هشدارها برای تنظیم پمپ، انتخاب/تغییر دارو یا مراقبت از بیمار قابل استفاده نیستند؛ از فرمولاری و پروتکل مصوب مرکز درمانی پیروی کنید.'
      + '  </div>'
      + '  <div style="display:flex;flex-wrap:wrap;gap:8px;">'
      + Object.values(PUMP_PRESETS).map((p) => (
          '<button type="button" class="v45-btn ' + (p.id === preset.id ? 'active' : '') + '" data-v45-pp="' + p.id + '">' + esc(p.label) + '</button>'
        )).join('')
      + '  </div>'
      + '  <div class="v45-card">'
      + '    <div class="v45-meta-line" style="margin-bottom:10px;"><span>هدف تمرین شبیه‌سازی: <strong style="color:var(--v45-text);">' + esc(preset.goal) + '</strong></span></div>'
      + '    <div class="v45-vent-wave-wrap" style="margin-bottom:12px;"><canvas id="v45PumpArtCanvas" aria-label="منحنی فشار شریانی شبیه‌سازی‌شده"></canvas></div>'
      + '    <div class="v45-hemo-grid">'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">فشار خون (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpBp" style="color:#fb7185;">--/--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">MAP (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpMap" style="color:#38bdf8;">--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">ضربان قلب (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpHr" style="color:#34d399;">--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">برون‌ده قلبی (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpCo">--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">مقاومت عروقی (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpSvr">--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">برون‌ده ادراری (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpUrine">--</div></div>'
      + '      <div class="v45-kpi-cell"><div class="v45-kpi-lbl">درد قفسه سینه (مدل)</div><div class="v45-kpi-big v45-num" id="v45PumpPain">--</div></div>'
      + '    </div>'
      + '    <div style="margin-top:12px;" class="v45-alert-banner is-warn" id="v45PumpModelFeedback">در حال محاسبهٔ مدل آموزشی...</div>'
      + '  </div>'
      + '  <div class="v45-pump-channels">'
      + pumpState.channels.map((ch, idx) => {
          const d = PUMP_DRUGS[ch.drug] || PUMP_DRUGS.tng;
          return '<div class="v45-pump-unit">'
            + '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">'
            + '  <strong>کانال پمپ ' + ch.id + '</strong>'
            + '  <span id="v45ChStatus' + idx + '" style="font-size:12px;font-weight:800;">در حال تزریق</span>'
            + '</div>'
            + '<select data-v45-drug="' + idx + '" style="min-height:42px;border-radius:10px;border:1px solid var(--v45-border);background:var(--v45-surface-alt);color:var(--v45-text);padding:0 10px;font-family:inherit;font-weight:700;">'
            + Object.values(PUMP_DRUGS).map((dr) => '<option value="' + dr.id + '" ' + (dr.id === ch.drug ? 'selected' : '') + '>' + esc(dr.name) + ' — ' + esc(dr.concText) + '</option>').join('')
            + '</select>'
            + '<div class="v45-pump-lcd">'
            + '  <div class="v45-pump-lcd-main">'
            + '    <div><span class="v45-pump-rate v45-num" id="v45ChRate' + idx + '">' + ch.rate.toFixed(1) + '</span> <span style="font-size:12px;color:#94a3b8;">cc/hr</span></div>'
            + '    <div class="v45-num" id="v45ChDose' + idx + '" style="font-size:14px;font-weight:800;color:#34d399;">--</div>'
            + '  </div>'
            + '</div>'
            + '<div class="v45-syringe-track">'
            + '  <div class="v45-syringe-fill" id="v45ChFill' + idx + '" style="width:' + Math.round((ch.volLeft / 50) * 100) + '%;"></div>'
            + '  <div class="v45-syringe-label"><span>سرنگ ۵۰cc</span><span class="v45-num" id="v45ChVol' + idx + '">' + ch.volLeft.toFixed(1) + ' / 50 cc</span></div>'
            + '</div>'
            + '<div style="display:flex;flex-wrap:wrap;gap:6px;">'
            + '  <button type="button" class="v45-btn" data-v45-step="' + idx + ':-1">-۱ cc</button>'
            + '  <button type="button" class="v45-btn" data-v45-step="' + idx + ':-0.5">-۰.۵</button>'
            + '  <button type="button" class="v45-btn" data-v45-step="' + idx + ':0.5">+۰.۵</button>'
            + '  <button type="button" class="v45-btn" data-v45-step="' + idx + ':1">+۱ cc</button>'
            + '  <button type="button" class="v45-btn ' + (ch.running ? 'is-danger' : 'is-ok') + '" data-v45-run="' + idx + '">' + (ch.running ? 'توقف (STOP)' : 'شروع (RUN)') + '</button>'
            + '  <button type="button" class="v45-btn" data-v45-refill="' + idx + '">تعویض سرنگ</button>'
            + '  <button type="button" class="v45-btn is-warn" data-v45-occl="' + idx + '">' + (ch.alarm ? 'رفع آلارم' : 'تست انسداد') + '</button>'
            + '</div>'
            + '</div>';
        }).join('')
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-v45-pp]').forEach((b) => {
      b.onclick = () => applyPumpPreset(b.getAttribute('data-v45-pp'));
    });
    const wIn = document.getElementById('v45PumpWeight');
    if (wIn) wIn.onchange = () => { pumpState.weight = Math.max(40, Math.min(160, Number(wIn.value) || 75)); syncPumpHud(); };

    root.querySelectorAll('[data-v45-drug]').forEach((sel) => {
      sel.onchange = () => {
        const idx = Number(sel.getAttribute('data-v45-drug'));
        pumpState.channels[idx].drug = sel.value;
        pumpState.channels[idx].rate = sel.value === 'heparin' ? 2.0 : 4.0;
        renderPumpTab();
      };
    });
    root.querySelectorAll('[data-v45-step]').forEach((b) => {
      b.onclick = () => {
        const [idxStr, deltaStr] = b.getAttribute('data-v45-step').split(':');
        const ch = pumpState.channels[Number(idxStr)];
        const maxR = (PUMP_DRUGS[ch.drug] && PUMP_DRUGS[ch.drug].maxRateCc) || 20;
        ch.rate = Math.max(0, Math.min(maxR, Math.round((ch.rate + Number(deltaStr)) * 10) / 10));
        syncPumpHud();
      };
    });
    root.querySelectorAll('[data-v45-run]').forEach((b) => {
      b.onclick = () => {
        const ch = pumpState.channels[Number(b.getAttribute('data-v45-run'))];
        if (ch.alarm) ch.alarm = '';
        ch.running = !ch.running;
        renderPumpTab();
      };
    });
    root.querySelectorAll('[data-v45-refill]').forEach((b) => {
      b.onclick = () => {
        const ch = pumpState.channels[Number(b.getAttribute('data-v45-refill'))];
        ch.volLeft = 50.0;
        ch.alarm = '';
        renderPumpTab();
      };
    });
    root.querySelectorAll('[data-v45-occl]').forEach((b) => {
      b.onclick = () => {
        const ch = pumpState.channels[Number(b.getAttribute('data-v45-occl'))];
        if (ch.alarm) {
          ch.alarm = '';
        } else {
          ch.alarm = 'انسداد خط وریدی (Occlusion High)';
          ch.running = false;
          if (window.V45Audio) window.V45Audio.playAlarm(true);
        }
        renderPumpTab();
      };
    });

    syncPumpHud();
  }

  function startPumpLoop() {
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('sim_pump_lab')) return;
    }
    pumpState.active = true;
    if (!pumpState.mounted) {
      pumpState.mounted = true;
      renderPumpTab();
    } else {
      syncPumpHud();
    }
    if (!pumpState.timer) {
      pumpState.timer = window.setInterval(stepPumpPhysiology, 450);
    }
    syncMonitorWaveTimers();
  }

  function stopPumpLoop() {
    pumpState.active = false;
    if (pumpState.timer) { window.clearInterval(pumpState.timer); pumpState.timer = 0; }
    if (pumpState.waveTimer) { window.clearInterval(pumpState.waveTimer); pumpState.waveTimer = 0; }
  }

  window.V45Code99 = {
    open: startCode99Loop,
    pause: stopCode99Loop,
    getSummary: () => {
      const h = getCodeHistory();
      return {
        sessions: h.length,
        lastScore: h.length ? h[0].score : null
      };
    }
  };

  window.V45Pump = {
    open: startPumpLoop,
    pause: stopPumpLoop,
    loadPatientPreset: (presetId) => {
      applyPumpPreset(presetId || 'acs_chestpain');
      if (typeof window.switchTab === 'function') window.switchTab('pump');
    },
    getSummary: () => ({
      activeChannels: pumpState.channels.filter((c) => c.running).length,
      map: Math.round((pumpState.cur.sbp + 2 * pumpState.cur.dbp) / 3)
    })
  };

  function preMountContainers() {
    mountTabSibling('code99');
    mountTabSibling('pump');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preMountContainers);
  } else {
    preMountContainers();
  }
})();

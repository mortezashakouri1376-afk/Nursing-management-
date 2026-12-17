/* ============================================================================
 * Cardiac Nursing System v40 — Fluent Design Motion, Gemini Live Voice API
 * Gemini Live, Multi-Turn Gemini Clinical Chatbot, and Per-Tab Clinical
 * Power-Ups across all 14 tabs. Zero breaking changes to legacy features.
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  if (!Core) return;
  const esc = Core.escHtml;

  const LS = {
    CHAT_HIST: 'V40_GEMINI_CHAT_HIST',
    CHAT_PREF: 'V40_GEMINI_CHAT_PREF',
    EMERGENCY_DIALS: 'V40_EMERGENCY_DIALS',
    FLUENT_PREFS: 'V40_FLUENT_PREFS',
    BEDS: 'V37_WARD_BEDS',
    REPORTS: 'HEART_WARD_FINAL_DB_V2',
    HIS: 'HEART_WARD_HIS_CODES',
    CFG: 'CARDIAC_INTERPRET_CFG_V23',
    PROCS: 'CARDIAC_REPORT_PENDING_PROCS_V16'
  };

  function lsGet(key, fallback) {
    try { return Core.safeJsonParse(localStorage.getItem(key), fallback); } catch (e) { return fallback; }
  }
  function lsSet(key, val) {
    try { localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val)); return true; } catch (e) { return false; }
  }
  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }
  function copyStr(text, msg) {
    if (typeof window.copyTextReliable === 'function') window.copyTextReliable(text, msg || '✅ کپی شد');
    else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast(msg || '✅ کپی شد')).catch(() => {});
  }

  // Clean inline SVG clinical icons
  const ICO = {
    spark: '<span class="v40-ico v40-ico-spark" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 3l1.9 5.3L19 10.2l-5.1 1.9L12 17.4l-1.9-5.3L5 10.2l5.1-1.9L12 3z"/><path d="M19 3l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7L19 3z"/></svg></span>',
    mic: '<span class="v40-ico v40-ico-float" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><line x1="12" y1="18" x2="12" y2="21"/><line x1="8" y1="21" x2="16" y2="21"/></svg></span>',
    heart: '<span class="v40-ico v40-ico-heart" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M19.5 12.6L12 20l-7.5-7.4a5 5 0 0 1 7.1-7.1L12 6l.4-.5a5 5 0 0 1 7.1 7.1z"/><path d="M4 12h4l1.5-2.5L12 14l1.5-2H16"/></svg></span>',
    pump: '<span class="v40-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M18 3l3 3-9.5 9.5-3.5.5.5-3.5L18 3z"/><path d="M14 7l3 3"/><path d="M5 19l-2 2"/></svg></span>',
    abg: '<span class="v40-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 3h6"/><path d="M10 3v6.5L5.2 18a2 2 0 0 0 1.7 3h10.2a2 2 0 0 0 1.7-3L14 9.5V3"/><path d="M7.5 15h9"/></svg></span>',
    check: '<span class="v40-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg></span>',
    phone: '<span class="v40-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1 1 .4 1.9.7 2.8a2 2 0 0 1-.4 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.8.7a2 2 0 0 1 1.7 2z"/></svg></span>',
    bolt: '<span class="v40-ico v40-ico-float" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg></span>',
    shield: '<span class="v40-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><path d="M9 12l2 2 4-4"/></svg></span>',
    gear: '<span class="v40-ico v40-ico-spin-hover" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3h.1a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8v.1a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1z"/></svg></span>'
  };

  function isSelfHostedBackend() {
    const h = String(location.hostname || '').toLowerCase();
    if (/\.run\.app$/i.test(h) || h === 'nursing-management.onrender.com') return true;
    // Only treat http://localhost:<port> (e.g., :3000) as local Node dev server;
    // portless https://localhost or capacitor://localhost inside Android APK must use Render.
    if (location.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/i.test(h) && Boolean(location.port)) return true;
    return false;
  }

  function getApiInfo() {
    const cfg = lsGet(LS.CFG, {});
    const isSelf = isSelfHostedBackend();
    let base = String(cfg.webhookUrl || '').trim();
    if (!base || /nursing-shifts-manager|api\.render\.com\/deploy/i.test(base)) {
      base = isSelf ? location.origin : 'https://nursing-management.onrender.com';
    }
    if (isSelf && /nursing-management\.onrender\.com/i.test(base)) base = location.origin;
    if (!isSelf && /^https?:\/\/(localhost|127\.0\.0\.1)(\/|$)/i.test(base)) {
      base = 'https://nursing-management.onrender.com';
    }
    base = base.replace(/\/webhook\/.*$/i, '').replace(/\/+$/, '');
    const keys = Array.isArray(cfg.geminiKeys) ? cfg.geminiKeys.slice() : [];
    if (cfg.geminiKey && !keys.includes(cfg.geminiKey)) keys.unshift(cfg.geminiKey);
    const headers = { 'Content-Type': 'application/json' };
    return {
      base,
      headers,
      clientGeminiKeys: keys.filter(Boolean),
      clientParallelKey: String(cfg.parallelKey || '').trim(),
      clientExaKey: String(cfg.exaKey || '').trim(),
      clientNcbiKey: String(cfg.ncbiKey || '').trim(),
      clientSerperKey: String(cfg.serperKey || '').trim(),
      clientTavilyKey: String(cfg.tavilyKey || '').trim()
    };
  }

  function getActiveSpecialtyPayload() {
    if (window.V46Specialties && typeof window.V46Specialties.getAiSpecialtyPayload === 'function') {
      return window.V46Specialties.getAiSpecialtyPayload();
    }
    return { specialtyId: 'cardio', specialtyNameFa: 'قلب و آنژیوگرافی', specialtyNameEn: 'Cardiology', specialtyContext: '' };
  }

  function buildActivePatientSummary() {
    const spPayload = getActiveSpecialtyPayload();
    if (spPayload.specialtyContext) return spPayload.specialtyContext;
    const beds = lsGet(LS.BEDS, []);
    const bp = document.getElementById('rep_dur_bp')?.value?.trim() || '';
    const pr = document.getElementById('rep_dur_pr')?.value?.trim() || '';
    const spo2 = document.getElementById('rep_dur_spo2')?.value?.trim() || '';
    const lines = [];
    if (bp || pr || spo2) lines.push(`علائم حیاتی پرونده فعال: BP: ${bp || '-'} | HR: ${pr || '-'} | SpO2: ${spo2 || '-'}`);
    if (Array.isArray(beds) && beds.length) {
      lines.push('وضعیت تخت‌های بخش: ' + beds.slice(0, 6).map((b) => `وضعیت:${b.st || '-'}${b.news2 != null ? ', NEWS2=' + b.news2 : ''}${b.pump ? ', پمپ:' + b.pump : ''}`).join(' | '));
    }
    return lines.join('\n');
  }

  function appendToReportNotes(text) {
    const target = document.getElementById('rep_dur_notes') || document.getElementById('rep_adm_notes');
    if (target) {
      target.value = target.value.trim() ? (target.value.trim() + '\n' + text) : text;
      target.dispatchEvent(new Event('input', { bubbles: true }));
      if (typeof window.switchTab === 'function') window.switchTab('report');
      toast('✅ متن در برگ گزارش پرستاری درج شد');
      return true;
    }
    copyStr(text, '📋 متن کپی شد');
    return false;
  }

  // --------------------------------------------------------------------------
  // 1. Fluent Design Motion & Animated ECG Header Brand
  // --------------------------------------------------------------------------
  function applyFluentPrefs() {
    const prefs = lsGet(LS.FLUENT_PREFS, { glow: true, reducedMotion: false });
    document.body.classList.toggle('v40-no-glow', prefs.glow === false);
    document.body.classList.toggle('v40-reduced-motion', Boolean(prefs.reducedMotion));
  }

  function initFluentMotion() {
    applyFluentPrefs();

    // Inject crisp animated ECG QRS trace beside brand header title
    const h1 = document.querySelector('header h1');
    if (h1 && !h1.querySelector('.v40-ecg-brand')) {
      const span = document.createElement('span');
      span.className = 'v40-ecg-brand';
      span.setAttribute('aria-hidden', 'true');
      span.innerHTML = '<svg class="v40-ecg-svg" viewBox="0 0 36 16"><path class="v40-ecg-path" d="M1 9h7l2-3 2 8 3-12 2.5 11 2-4h6.5l1.5-2 1.5 2H35"/></svg>';
      h1.insertBefore(span, h1.firstChild);
      const small = h1.querySelector('small');
      if (small && !small.textContent.trim()) small.textContent = 'v41';
    }

    // Shared lightweight scroll-activity guard so pointer FX never cause layout thrash during scroll
    if (!window.__v49ScrollGuardBound) {
      window.__v49ScrollGuardBound = true;
      let scrollTimer = 0;
      window.addEventListener('scroll', () => {
        window.__v49IsScrolling = true;
        if (scrollTimer) clearTimeout(scrollTimer);
        scrollTimer = setTimeout(() => { window.__v49IsScrolling = false; }, 140);
      }, { passive: true });
    }

    // Lightweight RAF-throttled, mouse-only, scroll-paused Fluent Reveal Light with rect caching
    let rafId = 0;
    let lastEv = null;
    let cachedCard = null;
    let cachedRect = null;
    window.addEventListener('scroll', () => { cachedCard = null; cachedRect = null; }, { passive: true });
    document.addEventListener('pointermove', (ev) => {
      if (ev.pointerType && ev.pointerType !== 'mouse') return;
      if (window.__v49IsScrolling || document.body.classList.contains('v40-no-glow')) return;
      lastEv = ev;
      if (rafId) return;
      rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!lastEv || window.__v49IsScrolling) return;
        const card = lastEv.target && lastEv.target.closest ? lastEv.target.closest('.v40-fluent-card, #v39CcuHub') : null;
        if (!card) { cachedCard = null; cachedRect = null; return; }
        if (card !== cachedCard || !cachedRect) {
          cachedCard = card;
          cachedRect = card.getBoundingClientRect();
        }
        card.style.setProperty('--fx', Math.round(lastEv.clientX - cachedRect.left) + 'px');
        card.style.setProperty('--fy', Math.round(lastEv.clientY - cachedRect.top) + 'px');
      });
    }, { passive: true });
  }

  // --------------------------------------------------------------------------
  // 2. Gemini AI Studio Hub (Multi-Turn Chatbot + Gemini Live Voice)
  // --------------------------------------------------------------------------
  let liveWs = null;
  let liveMicStream = null;
  let liveInCtx = null;
  let liveOutCtx = null;
  let liveProcessor = null;
  let liveNextPlayTime = 0;
  let liveActiveSources = [];
  let liveMuted = false;
  let liveConnected = false;
  let liveStarting = false;
  let liveStartTimer = 0;
  let liveAnimId = 0;
  let liveAmp = 0.08;
  let liveTranscriptLog = [];

  function downsampleFloat32To16kPcmBase64(float32Arr, sourceRate) {
    let samples = float32Arr;
    if (sourceRate && sourceRate !== 16000) {
      const ratio = sourceRate / 16000;
      const newLen = Math.max(1, Math.round(float32Arr.length / ratio));
      const resampled = new Float32Array(newLen);
      for (let i = 0; i < newLen; i++) {
        const idx = Math.min(float32Arr.length - 1, Math.floor(i * ratio));
        resampled[i] = float32Arr[idx];
      }
      samples = resampled;
    }
    const buf = new ArrayBuffer(samples.length * 2);
    const view = new DataView(buf);
    for (let i = 0; i < samples.length; i++) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    const bytes = new Uint8Array(buf);
    let bin = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function playPcm24kChunk(base64) {
    if (!liveOutCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      liveOutCtx = new AC({ sampleRate: 24000 });
      liveNextPlayTime = 0;
    }
    if (liveOutCtx.state === 'suspended') {
      try { liveOutCtx.resume(); } catch (e) {}
    }
    const bin = atob(base64);
    const len = Math.floor(bin.length / 2);
    if (!len) return;
    const f32 = new Float32Array(len);
    let sumSq = 0;
    for (let i = 0; i < len; i++) {
      let v = bin.charCodeAt(i * 2) | (bin.charCodeAt(i * 2 + 1) << 8);
      if (v >= 0x8000) v -= 0x10000;
      const norm = v / 32768;
      f32[i] = norm;
      sumSq += norm * norm;
    }
    liveAmp = Math.min(1, Math.max(liveAmp, Math.sqrt(sumSq / len) * 4.5));

    const audioBuf = liveOutCtx.createBuffer(1, len, 24000);
    audioBuf.getChannelData(0).set(f32);
    const src = liveOutCtx.createBufferSource();
    src.buffer = audioBuf;
    src.connect(liveOutCtx.destination);

    const now = liveOutCtx.currentTime;
    if (liveNextPlayTime < now + 0.02) liveNextPlayTime = now + 0.04;
    src.start(liveNextPlayTime);
    liveNextPlayTime += audioBuf.duration;
    liveActiveSources.push(src);
    src.onended = () => {
      liveActiveSources = liveActiveSources.filter((s) => s !== src);
    };
  }

  function stopPlaybackQueue() {
    liveActiveSources.forEach((s) => { try { s.stop(); } catch (e) {} });
    liveActiveSources = [];
    liveNextPlayTime = 0;
  }

  function drawLiveVisualizer() {
    const canvas = document.getElementById('v40LiveCanvas');
    if (!canvas) { liveAnimId = 0; return; }
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const bars = 32;
    const gap = 3;
    const bw = (w - gap * (bars + 1)) / bars;
    const t = Date.now() / 160;
    liveAmp = Math.max(0.06, liveAmp * 0.9);

    for (let i = 0; i < bars; i++) {
      const centerWeight = 1 - Math.abs((i - (bars - 1) / 2) / (bars / 2));
      const wave = liveConnected
        ? (0.2 + Math.abs(Math.sin(t + i * 0.45)) * liveAmp * (0.4 + centerWeight * 0.9))
        : (0.08 + 0.04 * Math.sin(t * 0.4 + i * 0.5));
      const bh = Math.max(4, Math.min(h - 8, wave * (h - 6)));
      const x = gap + i * (bw + gap);
      const y = (h - bh) / 2;
      ctx.fillStyle = liveConnected ? (liveMuted ? '#f59e0b' : '#10b981') : 'rgba(148,163,184,0.45)';
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, bw, bh, 3) : ctx.rect(x, y, bw, bh);
      ctx.fill();
    }
    if (liveConnected) {
      liveAnimId = requestAnimationFrame(drawLiveVisualizer);
    } else {
      liveAnimId = 0;
    }
  }

  function renderLiveTranscript() {
    const box = document.getElementById('v40LiveTranscript');
    if (!box) return;
    if (!liveTranscriptLog.length) {
      box.innerHTML = '<div style="color:var(--v39-muted);font-size:12px;">متن زنده گفت‌وگوی شما و دستیار صوتی Gemini اینجا ثبت می‌شود...</div>';
      return;
    }
    box.innerHTML = liveTranscriptLog.map((it) => {
      const who = it.role === 'user' ? 'شما' : 'Gemini Live';
      const col = it.role === 'user' ? 'var(--v40-accent)' : 'var(--v40-accent-2)';
      return '<div style="margin-bottom:6px;"><b style="color:' + col + ';">' + who + ':</b> ' + esc(it.text) + '</div>';
    }).join('');
    box.scrollTop = box.scrollHeight;
  }

  function appendLiveTranscript(role, delta) {
    const clean = String(delta || '').trim();
    if (!clean) return;
    const last = liveTranscriptLog[liveTranscriptLog.length - 1];
    if (last && last.role === role) {
      last.text = (last.text + ' ' + clean).trim();
    } else {
      liveTranscriptLog.push({ role, text: clean });
      if (liveTranscriptLog.length > 30) liveTranscriptLog = liveTranscriptLog.slice(-30);
    }
    renderLiveTranscript();
  }

  function updateLiveUIState(stateText, isLive) {
    liveConnected = Boolean(isLive);
    const stage = document.getElementById('v40LiveStage');
    const stEl = document.getElementById('v40LiveStatus');
    const btnLbl = document.getElementById('v40LiveBtnLbl');
    const muteBtn = document.getElementById('v40LiveMuteBtn');
    const toggleBtn = document.getElementById('v40LiveToggleBtn');
    if (stage) stage.classList.toggle('is-live', liveConnected);
    if (stEl) stEl.textContent = stateText;
    if (btnLbl) btnLbl.textContent = liveConnected ? 'پایان تماس' : 'شروع صدا';
    if (muteBtn) muteBtn.disabled = !liveConnected;
    if (liveConnected) liveStarting = false;
    if (toggleBtn) toggleBtn.disabled = liveStarting;
    if (liveConnected && liveStartTimer) {
      clearTimeout(liveStartTimer);
      liveStartTimer = 0;
    }
    if (liveConnected && !liveAnimId) drawLiveVisualizer();
    else if (!liveConnected) drawLiveVisualizer();
  }

  function stopLiveVoiceSession(reason) {
    liveStarting = false;
    if (liveStartTimer) {
      clearTimeout(liveStartTimer);
      liveStartTimer = 0;
    }
    stopPlaybackQueue();
    if (liveProcessor) { try { liveProcessor.disconnect(); } catch (e) {} liveProcessor = null; }
    if (liveMicStream) {
      liveMicStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
      liveMicStream = null;
    }
    if (liveInCtx) { try { liveInCtx.close(); } catch (e) {} liveInCtx = null; }
    if (liveWs) {
      try {
        if (liveWs.readyState === 1) liveWs.send(JSON.stringify({ type: 'stop' }));
        liveWs.close();
      } catch (e) {}
      liveWs = null;
    }
    liveMuted = false;
    const muteBtn = document.getElementById('v40LiveMuteBtn');
    if (muteBtn) muteBtn.textContent = 'قطع میکروفون';
    if (liveOutCtx) { try { liveOutCtx.close(); } catch (e) {} liveOutCtx = null; }
    updateLiveUIState(reason || 'آماده شروع گفت‌وگوی صوتی زنده با Gemini Live', false);
  }

  async function startLiveVoiceSession() {
    if (liveStarting) return;
    if (liveConnected) {
      stopLiveVoiceSession('مکالمه صوتی پایان یافت.');
      return;
    }
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('ai_live_voice')) return;
    }
    liveStarting = true;
    const toggleBtn = document.getElementById('v40LiveToggleBtn');
    if (toggleBtn) toggleBtn.disabled = true;
    liveStartTimer = setTimeout(() => {
      if (liveStarting) {
        toast('❌ زمان اتصال صوتی به پایان رسید؛ دوباره تلاش کنید.');
        stopLiveVoiceSession('مهلت اتصال تمام شد.');
      }
    }, 30000);

    const info = getApiInfo();
    const wsBase = info.base.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    const wsUrl = wsBase + '/ws/live';

    updateLiveUIState('در حال دریافت مجوز میکروفون و اتصال به Gemini Live...', false);

    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      liveOutCtx = new AC({ sampleRate: 24000 });
      if (liveOutCtx.state === 'suspended') await liveOutCtx.resume();
    } catch (e) {}

    let firebaseIdToken = '';
    try {
      const cloud = window.V42Cloud;
      const user = cloud && typeof cloud.getFirebaseContext === 'function'
        ? cloud.getFirebaseContext().user
        : null;
      if (user && typeof user.getIdToken === 'function') firebaseIdToken = await user.getIdToken();
    } catch (e) {
      stopLiveVoiceSession('احراز هویت برای تماس زنده انجام نشد.');
      toast('❌ برای تماس زنده، ورود امن به حساب لازم است.');
      return;
    }

    let stream = null;
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }
        });
      } catch (e) {
        toast('دسترسی میکروفون داده نشد؛ می‌توانید با متن در حالت صوتی صحبت کنید.');
      }
    }
    if (!liveStarting) {
      if (stream) stream.getTracks().forEach((track) => track.stop());
      return;
    }
    liveMicStream = stream;

    let ws;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      stopLiveVoiceSession('امکان بازکردن اتصال صوتی وجود ندارد.');
      toast('❌ اتصال WebSocket صوتی در دسترس نیست.');
      return;
    }
    liveWs = ws;

    ws.onopen = () => {
      const voiceName = document.getElementById('v40LiveVoiceSel')?.value || 'Zephyr';
      const persona = document.getElementById('v40LivePersonaSel')?.value || 'ccu_supervisor';
      const includeCtx = document.getElementById('v40LiveIncludeCtx')?.checked;
      const spPayload = getActiveSpecialtyPayload();
      ws.send(JSON.stringify({
        type: 'start',
        voiceName,
        persona,
        specialtyId: spPayload.specialtyId,
        specialtyContext: includeCtx ? spPayload.specialtyContext : '',
        patientContext: includeCtx ? buildActivePatientSummary() : '',
        firebaseIdToken,
        clientGeminiKeys: info.clientGeminiKeys
      }));
    };

    ws.onmessage = (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.type === 'ready') {
        updateLiveUIState('متصل و زنده (Gemini Live — ' + (msg.voiceName || 'Zephyr') + ') · اکنون صحبت کنید', true);
        if (liveMicStream && !liveInCtx) {
          try {
            const AC = window.AudioContext || window.webkitAudioContext;
            liveInCtx = new AC({ sampleRate: 16000 });
            const src = liveInCtx.createMediaStreamSource(liveMicStream);
            liveProcessor = liveInCtx.createScriptProcessor(4096, 1, 1);
            liveProcessor.onaudioprocess = (audioEv) => {
              if (!liveConnected || liveMuted || !liveWs || liveWs.readyState !== 1) return;
              const ch = audioEv.inputBuffer.getChannelData(0);
              let sq = 0;
              for (let i = 0; i < ch.length; i += 4) sq += ch[i] * ch[i];
              const rms = Math.sqrt(sq / (ch.length / 4));
              liveAmp = Math.min(1, Math.max(liveAmp, rms * 6));
              const b64 = downsampleFloat32To16kPcmBase64(ch, liveInCtx.sampleRate);
              liveWs.send(JSON.stringify({ type: 'audio', data: b64 }));
            };
            src.connect(liveProcessor);
            liveProcessor.connect(liveInCtx.destination);
          } catch (e) {}
        }
      } else if (msg.type === 'audio' && msg.data) {
        playPcm24kChunk(msg.data);
      } else if (msg.type === 'inputTranscript' && msg.text) {
        appendLiveTranscript('user', msg.text);
      } else if (msg.type === 'outputTranscript' && msg.text) {
        appendLiveTranscript('model', msg.text);
      } else if (msg.type === 'interrupted') {
        stopPlaybackQueue();
      } else if (msg.type === 'error') {
        toast('❌ ' + (msg.error || 'خطا در اتصال صوتی زنده'));
        stopLiveVoiceSession('خطا: ' + (msg.error || 'اتصال برقرار نشد'));
      } else if (msg.type === 'closed') {
        stopLiveVoiceSession('نشست صوتی بسته شد.');
      }
    };

    ws.onerror = () => {
      toast('❌ خطا در برقراری WebSocket صوتی زنده');
      stopLiveVoiceSession('خطا در اتصال به سرور صوتی زنده');
    };
    ws.onclose = () => {
      if (liveConnected) stopLiveVoiceSession('اتصال صوتی قطع شد.');
    };
  }

  // Multi-Turn Gemini Chatbot Logic
  let chatBusy = false;

  function getChatHistory() {
    const h = lsGet(LS.CHAT_HIST, []);
    return Array.isArray(h) ? h : [];
  }
  function saveChatHistory(hist) {
    lsSet(LS.CHAT_HIST, hist.slice(-30));
  }

  function formatSafeMd(raw) {
    const safe = esc(raw || '');
    return safe
      .replace(/^###\s+(.+)$/gm, '<div class="v40-md-h">$1</div>')
      .replace(/^##\s+(.+)$/gm, '<div class="v40-md-h">$1</div>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/^\s*[\*\-]\s+/gm, '• ');
  }

  function renderChatThread() {
    const el = document.getElementById('v40ChatThread');
    if (!el) return;
    const hist = getChatHistory();
    if (!hist.length) {
      el.innerHTML = '<div style="text-align:center;padding:24px 12px;color:var(--v39-muted);font-size:12.5px;">'
        + '<div style="margin-bottom:6px;font-weight:700;color:var(--v39-text);">دستیار بالینی چندمرحله‌ای Gemini آماده پاسخ‌گویی است</div>'
        + 'نقش بالینی و سطح پردازش را انتخاب کنید و سؤال خود را بپرسید یا یکی از سناریوهای آماده زیر را لمس کنید.'
        + '</div>';
      return;
    }
    el.innerHTML = hist.map((m, idx) => {
      const isModel = m.role === 'model';
      const sourcesHtml = (isModel && window.V42Search && typeof window.V42Search.renderSourcesDrawerHtml === 'function')
        ? window.V42Search.renderSourcesDrawerHtml(m.sources || [], m.queries || [], { label: 'منابع تاییدشده جستجوی گوگل' })
        : '';
      return '<div class="v40-msg ' + (isModel ? 'model' : 'user') + '">'
        + '<div>' + (isModel ? formatSafeMd(m.text) : esc(m.text)) + '</div>'
        + sourcesHtml
        + (isModel
          ? ('<div class="v40-msg-meta">'
            + '<span>' + esc(m.via || 'Gemini') + (m.time ? ' · ' + esc(m.time) : '') + '</span>'
            + '<span class="v40-msg-actions">'
            + '<button type="button" class="v40-mini-btn" data-v40-copy="' + idx + '">کپی</button>'
            + '<button type="button" class="v40-mini-btn" data-v40-to-rep="' + idx + '">درج در پرونده</button>'
            + '</span></div>')
          : '')
        + '</div>';
    }).join('');
    if (window.V42Search && typeof window.V42Search.bindCopyButtons === 'function') {
      window.V42Search.bindCopyButtons(el);
    }
    el.querySelectorAll('[data-v40-copy]').forEach((b) => {
      b.onclick = () => {
        const item = hist[Number(b.getAttribute('data-v40-copy'))];
        if (item) copyStr(item.text, '📋 پاسخ کپی شد');
      };
    });
    el.querySelectorAll('[data-v40-to-rep]').forEach((b) => {
      b.onclick = () => {
        const item = hist[Number(b.getAttribute('data-v40-to-rep'))];
        if (item) appendToReportNotes(item.text);
      };
    });
    el.scrollTop = el.scrollHeight;
  }

  async function sendGeminiChatMessage(overrideText) {
    if (chatBusy) return;
    const inp = document.getElementById('v40ChatInput');
    const text = String(overrideText !== undefined ? overrideText : (inp ? inp.value : '')).trim();
    if (!text) return;
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('ai_chatbot')) return;
    }

    const persona = document.getElementById('v40ChatPersona')?.value || 'ccu_supervisor';
    const mode = document.getElementById('v40ChatMode')?.value || 'general';
    const useLiveSearch = Boolean(document.getElementById('v40ChatLiveSearch')?.checked);
    const includeCtx = Boolean(document.getElementById('v40ChatIncludeCtx')?.checked);

    const hist = getChatHistory();
    const priorHistory = hist.map((m) => ({ role: m.role, text: m.text }));
    hist.push({ role: 'user', text, time: new Date().toTimeString().slice(0, 5) });
    saveChatHistory(hist);
    if (inp && overrideText === undefined) inp.value = '';
    renderChatThread();

    const thread = document.getElementById('v40ChatThread');
    const typing = document.createElement('div');
    typing.className = 'v40-msg model';
    typing.id = 'v40ChatTyping';
    typing.textContent = 'در حال تحلیل بالینی با Gemini...';
    if (thread) { thread.appendChild(typing); thread.scrollTop = thread.scrollHeight; }

    chatBusy = true;
    const sendBtn = document.getElementById('v40ChatSendBtn');
    if (sendBtn) sendBtn.disabled = true;

    async function callDirectGeminiChatFallback(info, userMsg, prior, ptCtx, spPayload) {
      const keys = info.clientGeminiKeys || [];
      if (!keys.length) throw new Error('پاسخی از سرور دریافت نشد و کلید دستی Gemini نیز ثبت نشده است.');
      const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
      const contents = prior.slice(-12).map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        parts: [{ text: String(m.text || '').slice(0, 2500) }]
      }));
      contents.push({ role: 'user', parts: [{ text: userMsg }] });
      const spName = (spPayload && spPayload.specialtyNameFa) ? spPayload.specialtyNameFa : 'پرستاری بالینی';
      const sysText = `شما دستیار هوشمند پرستاری متخصص بخش «${spName}» هستید و به فارسی دقیق، عمیق و علمی پاسخ می‌دهید.`
        + (ptCtx ? ('\nاطلاعات زنده بخش و بیمار:\n' + ptCtx) : '');
      let lastErr = '';
      for (const k of keys) {
        const cleanKey = String(k || '').replace(/^["']+|["']+$/g, '').trim();
        if (!cleanKey) continue;
        for (const m of models) {
          try {
            const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(m) + ':generateContent?key=' + encodeURIComponent(cleanKey);
            const isG4 = /^gemini-4-/i.test(m);
            const bodyObj = isG4
              ? { systemInstruction: { parts: [{ text: sysText }] }, contents }
              : { systemInstruction: { parts: [{ text: sysText }] }, contents, generationConfig: { temperature: 0.25, maxOutputTokens: 1800 } };
            const r = await fetch(url, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cleanKey },
              body: JSON.stringify(bodyObj)
            });
            if (r.ok) {
              const j = await r.json();
              const out = j?.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join('\n') || '';
              if (out.trim()) return { reply: out.trim(), via: 'Gemini مستقیم (' + m + ')' };
            }
            lastErr = m + ' HTTP ' + r.status;
          } catch (e) {
            lastErr = m + ': ' + (e.message || 'Network');
          }
        }
      }
      throw new Error(lastErr || 'خطا در اتصال مستقیم به Gemini');
    }

    try {
      const info = getApiInfo();
      const spPayload = getActiveSpecialtyPayload();
      const ptCtx = includeCtx ? buildActivePatientSummary() : '';
      let data = null;
      try {
        const headers = Object.assign({}, info.headers);
        const cloud = window.V42Cloud;
        const user = cloud && typeof cloud.getFirebaseContext === 'function'
          ? cloud.getFirebaseContext().user
          : null;
        if (user && typeof user.getIdToken === 'function') {
          headers.Authorization = 'Bearer ' + await user.getIdToken();
        }
        const resp = await fetch(info.base + '/api/gemini/chat', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            message: text,
            history: priorHistory,
            persona,
            mode,
            useLiveSearch,
            specialtyId: spPayload.specialtyId,
            specialtyContext: includeCtx ? spPayload.specialtyContext : '',
            patientContext: ptCtx,
            clientGeminiKeys: info.clientGeminiKeys,
            clientParallelKey: info.clientParallelKey,
            clientExaKey: info.clientExaKey,
            clientNcbiKey: info.clientNcbiKey,
            clientSerperKey: info.clientSerperKey,
            clientTavilyKey: info.clientTavilyKey
          })
        });
        const parsed = await resp.json().catch(() => ({}));
        if (!resp.ok || parsed.error) throw new Error(parsed.error || ('HTTP ' + resp.status));
        data = parsed;
      } catch (proxyErr) {
        if (info.clientGeminiKeys && info.clientGeminiKeys.length) {
          data = await callDirectGeminiChatFallback(info, text, priorHistory, ptCtx, spPayload);
        } else {
          throw proxyErr;
        }
      }

      const nextHist = getChatHistory();
      nextHist.push({
        role: 'model',
        text: data.reply || '',
        via: data.via || 'Gemini',
        sources: Array.isArray(data.sources) ? data.sources : [],
        queries: Array.isArray(data.queries) ? data.queries : [],
        time: new Date().toTimeString().slice(0, 5)
      });
      saveChatHistory(nextHist);
      renderChatThread();
    } catch (err) {
      if (typing && typing.parentNode) typing.remove();
      toast('❌ ' + (err.message || 'خطا در ارتباط با چت‌بات Gemini'));
    } finally {
      chatBusy = false;
      if (sendBtn) sendBtn.disabled = false;
    }
  }

  function openAiStudio(subTab) {
    if (typeof window.switchTab === 'function') window.switchTab('chat');
    setTimeout(() => {
      const btn = document.getElementById(subTab === 'live' ? 'v40SegLive' : 'v40SegBot');
      if (btn) btn.click();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }, 60);
  }

  function mountAiStudioInChatTab() {
    const tab = document.getElementById('tab-chat');
    if (!tab || document.getElementById('v40AiStudioHub')) return;

    // Wrap existing legacy ward chat nodes so we can cleanly toggle between 3 modes
    const legacyWrap = document.createElement('div');
    legacyWrap.id = 'v40LegacyWardChatWrap';
    legacyWrap.style.display = 'none';
    while (tab.firstChild) legacyWrap.appendChild(tab.firstChild);

    const hub = document.createElement('section');
    hub.id = 'v40AiStudioHub';
    hub.className = 'v40-fluent-card';
    hub.innerHTML = ''
      + '<div class="v40-seg-bar" role="tablist">'
      + '  <button type="button" class="v40-seg-btn active" id="v40SegBot" role="tab">' + ICO.spark + '<span>چت‌بات Gemini</span></button>'
      + '  <button type="button" class="v40-seg-btn" id="v40SegLive" role="tab">' + ICO.mic + '<span>صدای زنده Live</span></button>'
      + '  <button type="button" class="v40-seg-btn" id="v40SegWard" role="tab"><span>چت داخلی بخش</span></button>'
      + '</div>'
      // Pane 1: Multi-turn Gemini Chatbot
      + '<div id="v40PaneBot">'
      + '  <div class="v40-fluent-head">'
      + '    <h2 class="v40-fluent-title">' + ICO.spark + '<span id="v40ChatTitleSpan">چت‌بات تخصصی پرستاری (چندمرحله‌ای)</span></h2>'
      + '    <button type="button" class="v40-mini-btn" id="v40ChatClearBtn">گفت‌وگوی جدید</button>'
      + '  </div>'
      + '  <div class="v40-chat-controls">'
      + '    <div><label for="v40ChatPersona">نقش دستیار (تطبیق خودکار با بخش فعال)</label>'
      + '      <select id="v40ChatPersona">'
      + '        <option value="ccu_supervisor">سوپروایزر بالینی بخش فعال</option>'
      + '        <option value="clinical_pharmacist">داروساز بالینی و Y-Site</option>'
      + '        <option value="ecg_lab_mentor">مفسر آزمایش، ABG و مانیتورینگ</option>'
      + '        <option value="chart_writer">مستندساز برگ گزارش رسمی</option>'
      + '        <option value="patient_educator">مربی آموزش ترخیص بیمار</option>'
      + '      </select>'
      + '    </div>'
      + '    <div><label for="v40ChatMode">مدل و عمق تحلیل</label>'
      + '      <select id="v40ChatMode">'
      + '        <option value="interactive" selected>تحلیل عمیق بالینی (Gemini 4 · Medium)</option>'
      + '        <option value="deep">استدلال فوق‌عمیق (Gemini 4 · High)</option>'
      + '        <option value="general">متعادل بالینی (Gemini 4)</option>'
      + '        <option value="fast">پاسخ سریع (Gemini 3.1 Flash-Lite)</option>'
      + '      </select>'
      + '    </div>'
      + '  </div>'
      + '  <div style="display:flex;gap:12px;flex-wrap:wrap;margin-bottom:8px;font-size:12px;">'
      + '    <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;"><input type="checkbox" id="v40ChatIncludeCtx" style="width:auto;"><span id="v40ChatCtxLbl">ارسال داده‌های بالینی بخش (اختیاری؛ خاموش پیش‌فرض)</span></label>'
      + '    <label style="display:inline-flex;align-items:center;gap:6px;margin:0;cursor:pointer;"><input type="checkbox" id="v40ChatLiveSearch" checked style="width:auto;">استناد به جستجوی زنده پزشکی</label>'
      + '  </div>'
      + '  <div class="v40-prompt-row" id="v40ChatQuickPrompts">'
      + '    <button type="button" class="v40-mini-btn" data-v40-prompt="یک پیام SBAR کوتاه برای بیمار CCU با درد قفسه سینه و افت فشار بنویس.">SBAR فوری</button>'
      + '    <button type="button" class="v40-mini-btn" data-v40-prompt="ناسازگاری Y-Site بین هپارین، آمیودارون و نیتروگلیسیرین و مدیریت لاین‌ها را خلاصه بگو.">چک Y-Site</button>'
      + '    <button type="button" class="v40-mini-btn" data-v40-prompt="مراقبت‌های پرستاری فوری هایپرکالمی K=6.4 با تغییرات ECG چیست؟">پروتکل هایپرکالمی</button>'
      + '    <button type="button" class="v40-mini-btn" data-v40-prompt="این جمله را به نثر رسمی برگ گزارش پرستاری تبدیل کن: بیمار دچار تنگی نفس شد، اکسیژن گذاشتم و لازیکس ۴۰ تزریق شد.">نثر رسمی گزارش</button>'
      + '  </div>'
      + '  <div id="v40ChatThread" class="v40-chat-thread" aria-live="polite"></div>'
      + '  <div class="v40-chat-compose">'
      + '    <textarea id="v40ChatInput" rows="2" placeholder="سؤال بالینی، دارویی یا گزارش خود را بنویسید..."></textarea>'
      + '    <button type="button" class="v39-btn primary" id="v40ChatSendBtn">ارسال</button>'
      + '  </div>'
      + '</div>'
      // Pane 2: Gemini Live Real-Time Voice
      + '<div id="v40PaneLive" style="display:none;">'
      + '  <div class="v40-fluent-head">'
      + '    <h2 class="v40-fluent-title">' + ICO.mic + '<span>گفت‌وگوی صوتی زنده (Gemini Live)</span></h2>'
      + '    <button type="button" class="v40-mini-btn" id="v40LiveToRepBtn">درج مکالمه در گزارش</button>'
      + '  </div>'
      + '  <div class="v40-chat-controls">'
      + '    <div><label for="v40LivePersonaSel">نقش هم‌صحبت بالینی</label>'
      + '      <select id="v40LivePersonaSel">'
      + '        <option value="ccu_supervisor">سوپروایزر بالینی CCU</option>'
      + '        <option value="clinical_pharmacist">داروساز بالینی قلب</option>'
      + '        <option value="ecg_lab_mentor">مربی تفسیر ECG و ABG</option>'
      + '        <option value="patient_educator">مربی آموزش بیمار</option>'
      + '      </select>'
      + '    </div>'
      + '    <div><label for="v40LiveVoiceSel">صدای دستیار</label>'
      + '      <select id="v40LiveVoiceSel">'
      + '        <option value="Zephyr">Zephyr (طبیعی و آرام)</option>'
      + '        <option value="Kore">Kore (شفاف و بالینی)</option>'
      + '        <option value="Puck">Puck (پرانرژی)</option>'
      + '        <option value="Charon">Charon (عمیق)</option>'
      + '        <option value="Fenrir">Fenrir (جدی)</option>'
      + '      </select>'
      + '    </div>'
      + '  </div>'
      + '  <label style="display:inline-flex;align-items:center;gap:6px;margin-bottom:10px;font-size:12px;cursor:pointer;"><input type="checkbox" id="v40LiveIncludeCtx" style="width:auto;">اشتراک‌گذاری خلاصه بالینی بخش (اختیاری؛ خاموش پیش‌فرض)</label>'
      + '  <div class="v40-live-stage" id="v40LiveStage">'
      + '    <div class="v40-live-orb-wrap">'
      + '      <span class="v40-live-ring"></span>'
      + '      <button type="button" class="v40-live-orb-btn" id="v40LiveToggleBtn">' + ICO.mic + '<span id="v40LiveBtnLbl">شروع صدا</span></button>'
      + '    </div>'
      + '    <div id="v40LiveStatus" style="font-size:12.5px;color:var(--v39-muted);">آماده شروع گفت‌وگوی صوتی زنده با Gemini Live</div>'
      + '    <canvas id="v40LiveCanvas" class="v40-live-canvas" width="340" height="52"></canvas>'
      + '    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:center;">'
      + '      <button type="button" class="v39-btn" id="v40LiveMuteBtn" disabled>قطع میکروفون</button>'
      + '      <button type="button" class="v39-btn ghost" id="v40LiveClearTx">پاک‌کردن متن</button>'
      + '    </div>'
      + '    <div class="v40-chat-compose" style="width:100%;">'
      + '      <input type="text" id="v40LiveTextNudge" placeholder="ارسال پیام متنی حین تماس صوتی..." style="flex:1;">'
      + '      <button type="button" class="v39-btn" id="v40LiveSendNudge">ارسال</button>'
      + '    </div>'
      + '    <div id="v40LiveTranscript" class="v40-live-transcript"></div>'
      + '  </div>'
      + '</div>';

    tab.appendChild(hub);
    tab.appendChild(legacyWrap);

    const segBot = document.getElementById('v40SegBot');
    const segLive = document.getElementById('v40SegLive');
    const segWard = document.getElementById('v40SegWard');
    const paneBot = document.getElementById('v40PaneBot');
    const paneLive = document.getElementById('v40PaneLive');

    const selectPane = (which) => {
      [segBot, segLive, segWard].forEach((b) => b.classList.remove('active'));
      paneBot.style.display = which === 'bot' ? 'block' : 'none';
      paneLive.style.display = which === 'live' ? 'block' : 'none';
      legacyWrap.style.display = which === 'ward' ? 'block' : 'none';
      if (which === 'bot') segBot.classList.add('active');
      if (which === 'live') { segLive.classList.add('active'); drawLiveVisualizer(); }
      if (which === 'ward') segWard.classList.add('active');
    };
    segBot.onclick = () => selectPane('bot');
    segLive.onclick = () => selectPane('live');
    segWard.onclick = () => selectPane('ward');

    // Chatbot bindings
    document.getElementById('v40ChatSendBtn').onclick = () => sendGeminiChatMessage();
    document.getElementById('v40ChatInput').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendGeminiChatMessage(); }
    });
    document.getElementById('v40ChatClearBtn').onclick = () => {
      saveChatHistory([]);
      renderChatThread();
      toast('گفت‌وگوی جدید آغاز شد');
    };
    hub.querySelectorAll('[data-v40-prompt]').forEach((btn) => {
      btn.onclick = () => sendGeminiChatMessage(btn.getAttribute('data-v40-prompt'));
    });

    // Live Voice bindings
    document.getElementById('v40LiveToggleBtn').onclick = startLiveVoiceSession;
    document.getElementById('v40LiveMuteBtn').onclick = () => {
      liveMuted = !liveMuted;
      const b = document.getElementById('v40LiveMuteBtn');
      if (b) b.textContent = liveMuted ? 'وصل میکروفون' : 'قطع میکروفون';
    };
    document.getElementById('v40LiveClearTx').onclick = () => { liveTranscriptLog = []; renderLiveTranscript(); };
    document.getElementById('v40LiveSendNudge').onclick = () => {
      const inp = document.getElementById('v40LiveTextNudge');
      const txt = inp ? inp.value.trim() : '';
      if (!txt) return;
      if (!liveWs || liveWs.readyState !== 1 || !liveConnected) {
        toast('ابتدا دکمه «شروع صدا» را بزنید');
        return;
      }
      liveWs.send(JSON.stringify({ type: 'text', text: txt }));
      appendLiveTranscript('user', txt);
      inp.value = '';
    };
    document.getElementById('v40LiveToRepBtn').onclick = () => {
      if (!liveTranscriptLog.length) { toast('متنی از مکالمه صوتی ثبت نشده است'); return; }
      const summary = liveTranscriptLog.map((x) => (x.role === 'user' ? 'پرستار: ' : 'دستیار: ') + x.text).join('\n');
      appendToReportNotes(summary);
    };

    const SPEC_QUICK_PROMPTS = {
      cardio: [
        ['SBAR فوری', 'یک پیام SBAR کوتاه برای بیمار CCU با درد قفسه سینه و افت فشار بنویس.'],
        ['چک Y-Site', 'ناسازگاری Y-Site بین هپارین، آمیودارون و نیتروگلیسیرین و مدیریت لاین‌ها را خلاصه بگو.'],
        ['پروتکل هایپرکالمی', 'مراقبت‌های پرستاری فوری هایپرکالمی K=6.4 با تغییرات ECG چیست؟'],
        ['نثر رسمی گزارش', 'این جمله را به نثر رسمی برگ گزارش پرستاری تبدیل کن: بیمار دچار تنگی نفس شد، اکسیژن گذاشتم و لازیکس ۴۰ تزریق شد.']
      ],
      icu: [
        ['تنظیم ونتیلاتور ARDS', 'پروتکل تهویه محافظتی ریه (ARDSNet) و پایش فشار پلاتو در ICU چیست؟'],
        ['تیتر نوراپی‌نفرین', 'نکات ایمنی پرستاری تیتر نوراپی‌نفرین برای حفظ MAP>=65 و پیشگیری از اکستراوازیشن چیست؟'],
        ['باندل VAP', 'مهم‌ترین اقدامات روزانه باندل پیشگیری از VAP در بیمار انتوبه ICU چیست؟'],
        ['گزارش رسمی ICU', 'این شرح را به نثر رسمی گزارش پرستاری ICU تبدیل کن: بیمار روی مد SIMV آرام بود، ساکشن ترشحات انجام شد و سدیشن ادامه یافت.']
      ],
      er: [
        ['تریاژ ESI 1 vs 2', 'معیارهای افتراق سطح ۱ و ۲ تریاژ ESI و اقدامات دقیقه اول چیست؟'],
        ['کد احیا ACLS', 'توالی دارویی اپی‌نفرین و آمیودارون در ریتم VF مقاوم حین Code Blue چیست؟'],
        ['احیای مایع سوختگی', 'محاسبه و پایش مایع‌درمانی پارکلند و برون‌ده ادراری در سوختگی ۳۵٪ چیست؟'],
        ['SBAR اورژانس', 'یک پیام SBAR سریع برای بیمار ترومای شکمی با تاکی‌کاردی و افت فشار بنویس.']
      ],
      peds: [
        ['دوز تب‌بر اطفال', 'محدوده ایمن دوز استامینوفن و ایبوپروفن بر اساس mg/kg در کودک ۱۴ کیلویی چیست؟'],
        ['مراقبت فتوتراپی', 'اقدامات پرستاری الزامی نوزاد تحت فتوتراپی شدید (پایش چشم، دما و I&O) چیست؟'],
        ['علائم دیسترس تنفسی', 'علائم هشدار دیسترس تنفسی شدید در شیرخوار و اولویت‌های پرستاری چیست؟'],
        ['ارزیابی درد FLACC', 'چگونه امتیاز FLACC را در کودک ۲ ساله ثبت و مدیریت درد را مستند کنیم؟']
      ],
      obgyn: [
        ['پروتکل کد PPH', 'اقدامات اولویت‌دار پرستاری-مامایی در خونریزی پس از زایمان (PPH) با QBL بالای ۱۰۰۰ml چیست؟'],
        ['مسمومیت MgSO4', 'علائم مسمومیت سولفات منیزیم در پره‌اکلامپسی و دوز پادزهر کلسیم گلوکونات چیست؟'],
        ['تفسیر CTG', 'اقدامات فوری احیای داخل رحمی در الگوی Late Deceleration نوار قلب جنین چیست؟'],
        ['گزارش رسمی زایمان', 'یک نمونه گزارش رسمی پرستاری-مامایی برای پایش پس از زایمان طبیعی با رحم سفت بنویس.']
      ],
      dialysis: [
        ['مدیریت افت فشار IDH', 'اقدامات فوری پرستاری هنگام افت فشار حین همودیالیز (IDH) و کرامپ عضلانی چیست؟'],
        ['پایش فیستول AV', 'بررسی Thrill و Bruit فیستول شریانی-وریدی و علائم هشدار ترومبوز چیست؟'],
        ['محدودیت نرخ UF', 'چرا نرخ اولترافیلتراسیون بالای 13 ml/kg/hr خطرناک است و چطور مدیریت می‌شود؟'],
        ['مراقبت کاتتر دیالیز', 'پروتکل استریل اتصال و لاک هپارین کاتتر پرمیکت برای پیشگیری از CLABSI چیست؟']
      ],
      oncology: [
        ['پروتکل نشت شیمی‌درمانی', 'اقدامات فوری پرستاری و پادزهر در صورت نشت (Extravasation) دوکسوروبیسین چیست؟'],
        ['تب نوتروپنیک', 'اقدامات ساعت طلایی پرستاری در تب نوتروپنیک با ANC زیر ۵۰۰ چیست؟'],
        ['ایمنی داروهای سایتوتوکسیک', 'استانداردهای PPE و دبل‌چک پرستاری پیش از شروع انفوزیون شیمی‌درمانی چیست؟'],
        ['آموزش ترخیص انکو', 'علائم هشدار مراجعه فوری بیمار تحت شیمی‌درمانی به اورژانس چیست؟']
      ],
      neuro: [
        ['پایش پس از tPA', 'فواصل کنترل علائم حیاتی، فشارخون و ارزیابی عصبی پس از تزریق آلتپلاز (tPA) چیست؟'],
        ['افزایش ICP', 'علائم افزایش فشار داخل جمجمه (تریاد کوشینگ) و اقدامات فوری پرستاری چیست؟'],
        ['غربالگری دیسفاژی', 'اصول تست غربالگری بلع کنار تخت در بیمار استروک پیش از تجویز داروی خوراکی چیست؟'],
        ['مدیریت تشنج حاد', 'اقدامات ایمنی و دارویی پرستاری در استاتوس اپیلپتیکوس چیست؟']
      ],
      ortho: [
        ['سندرم کمپارتمان 6P', 'علائم زودرس و دیررس سندرم کمپارتمان (6P) و اقدام فوری پرستاری چیست؟'],
        ['پیشگیری از DVT/PE', 'مراقبت‌های پرستاری پیشگیری از ترومبوز وریدی و آمبولی چربی پس از شکستگی فمور چیست؟'],
        ['مراقبت کشش و گچ', 'پایش نوروواسکولار و مراقبت پین‌سایت در بیمار دارای اکسترنال فیکساتور چیست؟'],
        ['گزارش رسمی ارتوپدی', 'یک نمونه گزارش رسمی پرستاری از پایش نوروواسکولار اندام تحتانی گچ‌گرفته بنویس.']
      ],
      psych: [
        ['آرام‌سازی کلامی', 'اصول استاندارد آرام‌سازی کلامی (De-escalation) در بیمار بی‌قرار روانپزشکی چیست؟'],
        ['مسمومیت لیتیوم و NMS', 'علائم هشدار مسمومیت لیتیوم و سندرم بدخیم نورولپتیک (NMS) چیست؟'],
        ['ارزیابی خطر خودآسیبی', 'اقدامات ایمنی محیطی و پایش پرستاری در بیمار با نمره بالای SAD PERSONS چیست؟'],
        ['گزارش رسمی روانپزشکی', 'نکات قانونی و رسمی ثبت وضعیت روانی (MSE) در برگ گزارش پرستاری چیست؟']
      ],
      infectious: [
        ['باندل ۱ ساعته سپسیس', 'اجزای کلیدی باندل ۱ ساعته Surviving Sepsis و اولویت پرستاری چیست؟'],
        ['ایزولاسیون و PPE', 'تفاوت دقیق احتیاطات Airborne، Droplet و Contact و ترتیب پوشیدن/درآوردن PPE چیست؟'],
        ['پایش وانکومایسین', 'نکات انفوزیون وانکومایسین (سندرم Red Man) و زمان خون‌گیری سطح Trough چیست؟'],
        ['کشت خون استاندارد', 'اصول ضدعفونی پوست و حجم استاندارد نمونه‌گیری کشت خون برای کاهش آلودگی چیست؟']
      ],
      or: [
        ['چک‌لیست ایمنی WHO', 'سه فاز کلیدی چک‌لیست ایمنی جراحی WHO (Sign-in, Time-out, Sign-out) چیست؟'],
        ['معیار ترخیص Aldrete', 'حداقل نمره Aldrete و شروط ایمن ترخیص بیمار از ریکاوری (PACU) به بخش چیست؟'],
        ['ایمنی تورنیکت', 'حداکثر زمان مجاز تورنیکت پنوماتیک اندام و پایش پوستی پس از باز کردن آن چیست؟'],
        ['گزارش تحویل PACU', 'یک گزارش تحویل SBAR استاندارد از اتاق عمل به پرستار ریکاوری بنویس.']
      ],
      medsurg: [
        ['پروتکل انسولین', 'مدیریت فوری هیپوگلیسمی علامت‌دار (BS<70) طبق قانون ۱۵-۱۵ در بخش داخلی چیست؟'],
        ['پیشگیری زخم فشاری', 'اقدامات پرستاری اختصاصی برای بیمار با نمره Braden زیر ۱۲ چیست؟'],
        ['تعادل مایعات I&O', 'علائم هشدار اورلود مایع و الیگوری (ادرار زیر 0.5 ml/kg/hr) و اقدام پرستاری چیست؟'],
        ['مراقبت قبل/بعد عمل', 'چک‌لیست آماده‌سازی پیش از جراحی و پایش درن هموواک پس از عمل چیست؟']
      ]
    };

    function syncChatToActiveSpecialty() {
      const spPayload = getActiveSpecialtyPayload();
      const titleEl = document.getElementById('v40ChatTitleSpan');
      if (titleEl) titleEl.textContent = 'چت‌بات تخصصی ' + spPayload.specialtyNameFa;
      const ctxLbl = document.getElementById('v40ChatCtxLbl');
      if (ctxLbl) ctxLbl.textContent = 'ارسال داده‌های زنده بخش «' + spPayload.specialtyNameFa + '» و پرونده';
      const qRow = document.getElementById('v40ChatQuickPrompts');
      if (qRow) {
        const list = SPEC_QUICK_PROMPTS[spPayload.specialtyId] || SPEC_QUICK_PROMPTS.cardio;
        qRow.innerHTML = list.map((item) =>
          '<button type="button" class="v40-mini-btn" data-v40-prompt="' + esc(item[1]) + '">' + esc(item[0]) + '</button>'
        ).join('');
        qRow.querySelectorAll('[data-v40-prompt]').forEach((btn) => {
          btn.onclick = () => sendGeminiChatMessage(btn.getAttribute('data-v40-prompt'));
        });
      }
    }

    syncChatToActiveSpecialty();
    if (window.V46Specialties && typeof window.V46Specialties.onChange === 'function') {
      window.V46Specialties.onChange(syncChatToActiveSpecialty);
    }

    renderChatThread();
    renderLiveTranscript();
  }

  // --------------------------------------------------------------------------
  // 3. Per-Tab Thoughtful Clinical Power-Ups (12 focused bedside modules)
  // --------------------------------------------------------------------------

  // 3A. tab-new: Quick Live Voice button + 1-tap Sync Shift Census from CCU Beds
  function enhanceTabNew() {
    const ccuActions = document.querySelector('#v39CcuHub .v39-ccu-actions');
    if (ccuActions && !document.getElementById('v40HubLiveBtn')) {
      const liveBtn = document.createElement('button');
      liveBtn.id = 'v40HubLiveBtn';
      liveBtn.type = 'button';
      liveBtn.className = 'v39-btn';
      liveBtn.innerHTML = ICO.mic + '<span>صدای زنده</span>';
      liveBtn.onclick = () => openAiStudio('live');
      ccuActions.appendChild(liveBtn);
    }

    const tabNew = document.getElementById('tab-new');
    if (tabNew && !document.getElementById('v40SyncCensusBar')) {
      const bar = document.createElement('div');
      bar.id = 'v40SyncCensusBar';
      bar.className = 'v40-fluent-card';
      bar.style.padding = '10px 12px';
      bar.innerHTML = ''
        + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">'
        + '  <span style="font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:6px;">' + ICO.heart + 'همگام‌سازی سریع آمار شیفت از داشبورد CCU</span>'
        + '  <div style="display:flex;gap:6px;flex-wrap:wrap;">'
        + '    <button type="button" class="v40-mini-btn" id="v40SyncBedsToShift">پر کردن آمار و NPOها</button>'
        + '    <button type="button" class="v40-mini-btn" id="v40OpenBotQuick">چت‌بات Gemini</button>'
        + '  </div>'
        + '</div>';
      const hub = document.getElementById('v39CcuHub');
      if (hub && hub.nextSibling) tabNew.insertBefore(bar, hub.nextSibling);
      else tabNew.insertBefore(bar, tabNew.firstChild);

      document.getElementById('v40SyncBedsToShift').onclick = () => {
        const beds = lsGet(LS.BEDS, []);
        if (!Array.isArray(beds) || !beds.length) {
          toast('ابتدا حداقل یک تخت در داشبورد CCU ثبت کنید');
          return;
        }
        const totalEl = document.getElementById('total');
        if (totalEl) totalEl.value = String(beds.length);
        const npoBeds = beds.filter((b) => b.npo);
        if (npoBeds.length && typeof window.addRow === 'function') {
          npoBeds.forEach((b) => window.addRow('npo', b.name, 'تخت ' + b.no));
        }
        toast('✅ آمار شیفت (' + beds.length + ' بیمار' + (npoBeds.length ? ' و ' + npoBeds.length + ' ناشتا' : '') + ') همگام شد');
      };
      document.getElementById('v40OpenBotQuick').onclick = () => openAiStudio('bot');
    }
  }

  // 3B. tab-calc: CCU Syringe Pump Bidirectional Infusion Converter
  function enhanceTabCalc() {
    const tab = document.getElementById('tab-calc');
    if (!tab || document.getElementById('v40PumpConvCard')) return;
    const presets = [
      { id: 'norepi', name: 'نوراپی‌نفرین (4mg/50ml)', mg: 4, ml: 50, unit: 'mcg/kg/min', def: 0.1 },
      { id: 'dopa', name: 'دوپامین (200mg/50ml)', mg: 200, ml: 50, unit: 'mcg/kg/min', def: 5 },
      { id: 'dobu', name: 'دوبوتامین (250mg/50ml)', mg: 250, ml: 50, unit: 'mcg/kg/min', def: 5 },
      { id: 'tng', name: 'نیتروگلیسیرین (10mg/50ml)', mg: 10, ml: 50, unit: 'mcg/min', def: 15 },
      { id: 'epi', name: 'اپی‌نفرین (4mg/50ml)', mg: 4, ml: 50, unit: 'mcg/kg/min', def: 0.05 },
      { id: 'amio', name: 'آمیودارون (450mg/50ml)', mg: 450, ml: 50, unit: 'mg/min', def: 1 }
    ];

    const card = document.createElement('section');
    card.id = 'v40PumpConvCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h3 class="v40-fluent-title">' + ICO.pump + '<span>مبدل دوطرفه پمپ سرنگ CCU (دوز ⇄ ml/hr)</span></h3>'
      + '</div>'
      + '<div class="v40-prompt-row" id="v40PumpPresets">'
      + presets.map((p) => '<button type="button" class="v40-mini-btn" data-pump-p="' + p.id + '">' + esc(p.name) + '</button>').join('')
      + '</div>'
      + '<div class="v40-grid-3">'
      + '  <div><label for="v40PMg">مقدار دارو (mg)</label><input type="number" step="any" id="v40PMg" value="4"></div>'
      + '  <div><label for="v40PMl">حجم سرنگ (ml)</label><input type="number" step="any" id="v40PMl" value="50"></div>'
      + '  <div><label for="v40PWt">وزن بیمار (kg)</label><input type="number" step="any" id="v40PWt" value="70"></div>'
      + '</div>'
      + '<div class="v40-grid-3" style="margin-top:8px;">'
      + '  <div><label for="v40PUnit">واحد دوز</label><select id="v40PUnit"><option value="mcg/kg/min">mcg/kg/min</option><option value="mcg/min">mcg/min</option><option value="mg/min">mg/min</option></select></div>'
      + '  <div><label for="v40PMode">جهت تبدیل</label><select id="v40PMode"><option value="doseToMl">دوز ← ml/hr</option><option value="mlToDose">ml/hr ← دوز</option></select></div>'
      + '  <div><label for="v40PVal">مقدار ورودی</label><input type="number" step="any" id="v40PVal" value="0.1"></div>'
      + '</div>'
      + '<div id="v40POut" class="v40-result-box is-ok v39-num"></div>'
      + '<div style="display:flex;gap:8px;margin-top:8px;">'
      + '  <button type="button" class="v39-btn primary" id="v40PLogBtn" style="flex:1;">ثبت سرعت پمپ در برگ گزارش</button>'
      + '</div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    let lastLine = '';
    const recalc = () => {
      const r = Core.calcInfusionRate({
        drugMg: document.getElementById('v40PMg').value,
        volumeMl: document.getElementById('v40PMl').value,
        weightKg: document.getElementById('v40PWt').value,
        unit: document.getElementById('v40PUnit').value,
        mode: document.getElementById('v40PMode').value,
        value: document.getElementById('v40PVal').value
      });
      const out = document.getElementById('v40POut');
      if (!r.ok) {
        out.className = 'v40-result-box is-warn';
        out.textContent = r.error;
        lastLine = '';
        return;
      }
      out.className = 'v40-result-box is-ok v39-num';
      out.innerHTML = '<b>سرعت پمپ: ' + r.mlPerHr + ' ml/hr</b> · <b>دوز معادل: ' + r.dose + ' ' + esc(r.unit) + '</b><br>'
        + '<span style="color:var(--v39-muted);font-size:11.5px;">غلظت محلول: ' + r.concMcgPerMl + ' mcg/ml (' + r.concMgPerMl + ' mg/ml)</span>';
      lastLine = `Infusion Pump: ${r.dose} ${r.unit} = ${r.mlPerHr} ml/hr (${document.getElementById('v40PMg').value}mg/${document.getElementById('v40PMl').value}ml)`;
    };

    card.querySelectorAll('[data-pump-p]').forEach((b) => {
      b.onclick = () => {
        const p = presets.find((x) => x.id === b.getAttribute('data-pump-p'));
        if (!p) return;
        document.getElementById('v40PMg').value = p.mg;
        document.getElementById('v40PMl').value = p.ml;
        document.getElementById('v40PUnit').value = p.unit;
        document.getElementById('v40PMode').value = 'doseToMl';
        document.getElementById('v40PVal').value = p.def;
        recalc();
      };
    });
    ['v40PMg', 'v40PMl', 'v40PWt', 'v40PUnit', 'v40PMode', 'v40PVal'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.addEventListener('input', recalc); el.addEventListener('change', recalc); }
    });
    document.getElementById('v40PLogBtn').onclick = () => {
      if (!lastLine) return;
      if (typeof window.repAddCustomProcedure === 'function') {
        window.repAddCustomProcedure(lastLine, new Date().toTimeString().slice(0, 5), true, false);
        toast('✅ دوز پمپ در ستون اقدامات گزارش ثبت شد');
      } else {
        appendToReportNotes(lastLine);
      }
    };
    recalc();
  }

  // 3C. tab-meds: High-Alert Cardiac Dilution & Max Rate Quick Reference
  function enhanceTabMeds() {
    const tab = document.getElementById('tab-meds');
    if (!tab || document.getElementById('v40HighAlertCard')) return;
    const drugs = [
      { k: 'kcl', n: 'پتاسیم کلراید (KCl)', dil: 'حداکثر 40 mEq/L محیطی (تا 100 mEq/L مرکزی)', rate: 'محیطی ≤10 mEq/hr · مرکزی ≤20 mEq/hr با مانیتورینگ ECG', warn: 'هرگز به‌صورت بولوس تزریق نشود!' },
      { k: 'amio', n: 'آمیودارون (Amiodarone)', dil: '150mg در 100ml D5W (لودینگ) · 900mg در 500ml D5W', rate: '150mg طی 10 دقیقه ← 1mg/min (6h) ← 0.5mg/min (18h)', warn: 'فقط با D5W؛ ناسازگار با هپارین و لازیکس در یک لاین.' },
      { k: 'norepi', n: 'نوراپی‌نفرین (Levophed)', dil: '4mg در 50ml D5W (80 mcg/ml)', rate: '0.02 تا 0.5 mcg/kg/min تیتر تا MAP ≥ 65', warn: 'ترجیحاً لاین مرکزی؛ پایش اکستراوازیشن (نکروز بافتی).' },
      { k: 'tng', n: 'نیتروگلیسیرین (TNG)', dil: '10mg در 50ml یا 50mg در 250ml D5W (200 mcg/ml)', rate: 'شروع 5–10 mcg/min افزایش هر 5 دقیقه تا کنترل درد/فشار', warn: 'ممنوع در مصرف سیلدنافیل/تادالافیل و MI بطن راست.' },
      { k: 'mg', n: 'سولفات منیزیم (MgSO4)', dil: '2g در 50–100ml D5W یا NS', rate: 'تورساد دپوآنت: 2g طی 2–15 دقیقه · جبران ساده طی 1–2 ساعت', warn: 'کنترل رفلکس زانو، تعداد تنفس و برون‌ده ادراری.' },
      { k: 'hep', n: 'هپارین انفوزیون (UFH)', dil: '25,000 Unit در 250ml NS یا D5W (100 U/ml)', rate: 'طبق پروتکل وزنی (معمولاً 12 U/kg/hr) و چک aPTT هر 6 ساعت', warn: 'ناسازگار در Y-Site با آمیودارون، دوبوتامین و دوپامین.' }
    ];

    const card = document.createElement('section');
    card.id = 'v40HighAlertCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h3 class="v40-fluent-title">' + ICO.shield + '<span>راهنمای سریع رقیق‌سازی داروهای پرخطر CCU</span></h3>'
      + '</div>'
      + '<div class="v40-prompt-row">'
      + drugs.map((d, i) => '<button type="button" class="v40-mini-btn" data-v40-ha="' + i + '">' + esc(d.n) + '</button>').join('')
      + '</div>'
      + '<div id="v40HighAlertOut" class="v40-result-box">روی هر داروی پرخطر لمس کنید تا رقیق‌سازی استاندارد، حداکثر سرعت تزریق و هشدار لاین نمایش داده شود.</div>';

    const safetyCard = document.getElementById('v39MedsSafetyCard');
    if (safetyCard && safetyCard.nextSibling) tab.insertBefore(card, safetyCard.nextSibling);
    else tab.insertBefore(card, tab.firstChild);

    card.querySelectorAll('[data-v40-ha]').forEach((b) => {
      b.onclick = () => {
        const d = drugs[Number(b.getAttribute('data-v40-ha'))];
        if (!d) return;
        const out = document.getElementById('v40HighAlertOut');
        out.className = 'v40-result-box is-warn';
        out.innerHTML = '<b>' + esc(d.n) + '</b><br>'
          + '• <b>رقیق‌سازی:</b> ' + esc(d.dil) + '<br>'
          + '• <b>سرعت مجاز:</b> ' + esc(d.rate) + '<br>'
          + '• <b>هشدار ایمنی:</b> ' + esc(d.warn)
          + '<div style="margin-top:8px;"><button type="button" class="v40-mini-btn" id="v40AskPharmBtn">سؤال بیشتر از داروساز AI</button></div>';
        document.getElementById('v40AskPharmBtn').onclick = () => {
          openAiStudio('bot');
          setTimeout(() => {
            const p = document.getElementById('v40ChatPersona');
            if (p) p.value = 'clinical_pharmacist';
            sendGeminiChatMessage('نکات کلیدی پایش پرستاری و تداخلات مهم برای ' + d.n + ' در CCU را خلاصه بگو.');
          }, 160);
        };
      };
    });
  }

  // 3D. tab-dx: 1-Tap Cardiac Nursing Care Bundles
  function enhanceTabDx() {
    const tab = document.getElementById('tab-dx');
    if (!tab || document.getElementById('v40CareBundlesCard')) return;
    const bundles = [
      { id: 'acs', label: 'ACS / STEMI', text: 'تشخیص پرستاری: درد حاد قفسه سینه مرتبط با ایسکمی میوکارد و خطر کاهش برون‌ده قلبی.\nمداخلات (NIC): پایش مداوم ECG ۱۲ لید و تله‌متری، ارزیابی شدت درد با مقیاس NRS، تجویز اکسیژن در صورت SpO2<90%، تزریق نیترات/مسکن و ضدانعقاد طبق اردر، پیگیری تروپونین سریال و آماده‌سازی کت‌لب.\nپیامد مورد انتظار (NOC): کاهش درد به زیر ۳، پایداری همودینامیک و عدم بروز دیس‌ریتمی خطرناک.' },
      { id: 'hf', label: 'ادم حاد ریه / HF', text: 'تشخیص پرستاری: اختلال تبادل گازی و افزایش حجم مایعات مرتبط با نارسایی بطن چپ.\nمداخلات (NIC): وضعیت نیمه‌نشسته (High-Fowler)، پایش SpO2 و ریت تنفس، ثبت دقیق I&O و وزن روزانه، تجویز دیورتیک IV و وازودیلاتور طبق دستور، سمع ریه از نظر کراکل و کنترل الکترولیت‌ها (K+, Cr).\nپیامد مورد انتظار (NOC): بهبود اکسیژناسیون، کاهش دیس‌پنه و برقراری تعادل منفی مایعات.' },
      { id: 'afib', label: 'AFib با RVR', text: 'تشخیص پرستاری: کاهش برون‌ده قلبی و خطر خونریزی/ترومبوآمبولی مرتبط با فیبریلاسیون دهلیزی با پاسخ بطنی سریع.\nمداخلات (NIC): پایش پیوسته ریتم و فشار خون، کنترل ضربان اپیکال، اجرای دقیق داروهای کنترل ریت/ریتم و ضدانعقاد، پایش علائم خونریزی و وضعیت نورولوژیک.\nپیامد مورد انتظار (NOC): کنترل ضربان بطنی زیر ۱۱۰، پایداری فشار خون و پیشگیری از عوارض آمبولیک.' },
      { id: 'pci', label: 'مراقبت Post-PCI', text: 'تشخیص پرستاری: خطر خونریزی موضعی، اختلال پرفیوژن اندام و نفروپاتی ناشی از کنتراست.\nمداخلات (NIC): کنترل مکرر محل شیت رادیال/فمورال از نظر هماتوم و خونریزی، بررسی نبض‌های دیستال، رنگ و گرمای اندام، هیدراتاسیون کافی، ثبت I&O و پیگیری ECG پس از پروسیجر.\nپیامد مورد انتظار (NOC): هموستاز کامل محل پانکچر، پرفیوژن طبیعی اندام و حفظ عملکرد کلیوی.' }
    ];
    const card = document.createElement('section');
    card.id = 'v40CareBundlesCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head"><h3 class="v40-fluent-title">' + ICO.heart + '<span>بسته‌های مراقبتی آماده بخش قلب (NANDA + NIC + NOC)</span></h3></div>'
      + '<div class="v40-prompt-row">'
      + bundles.map((b) => '<button type="button" class="v40-mini-btn" data-v40-bnd="' + b.id + '">' + esc(b.label) + '</button>').join('')
      + '</div>'
      + '<div id="v40BundleOut" class="v40-result-box" style="display:none;white-space:pre-wrap;"></div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    card.querySelectorAll('[data-v40-bnd]').forEach((btn) => {
      btn.onclick = () => {
        const b = bundles.find((x) => x.id === btn.getAttribute('data-v40-bnd'));
        if (!b) return;
        const out = document.getElementById('v40BundleOut');
        out.style.display = 'block';
        out.innerHTML = '<div>' + esc(b.text) + '</div>'
          + '<div style="display:flex;gap:6px;margin-top:8px;">'
          + '<button type="button" class="v39-btn primary" id="v40BndInsert">درج در برگ گزارش</button>'
          + '<button type="button" class="v39-btn" id="v40BndCopy">کپی متن</button>'
          + '</div>';
        document.getElementById('v40BndInsert').onclick = () => appendToReportNotes(b.text);
        document.getElementById('v40BndCopy').onclick = () => copyStr(b.text, '📋 بسته مراقبتی کپی شد');
      };
    });
  }

  // 3E. tab-report: Legal Chart Completeness Auditor
  function enhanceTabReport() {
    const tab = document.getElementById('tab-report');
    if (!tab || document.getElementById('v40ChartAuditCard')) return;
    const card = document.createElement('section');
    card.id = 'v40ChartAuditCard';
    card.className = 'v40-fluent-card';
    card.style.padding = '10px 12px';
    card.innerHTML = ''
      + '<div class="v40-fluent-head" style="margin-bottom:4px;">'
      + '  <h3 class="v40-fluent-title">' + ICO.check + '<span>ممیزی کامل‌بودن مستندات قانونی پرونده</span></h3>'
      + '  <b id="v40AuditPct" class="v39-num" style="font-size:13px;color:var(--v40-accent);">0%</b>'
      + '</div>'
      + '<div class="v40-progress-bar"><div id="v40AuditFill" class="v40-progress-fill" style="width:0%;"></div></div>'
      + '<div id="v40AuditList"></div>';
    const shield = document.getElementById('v39ReportDrugShield');
    if (shield && shield.nextSibling) tab.insertBefore(card, shield.nextSibling);
    else tab.insertBefore(card, tab.firstChild);

    const refreshAudit = () => {
      const procs = lsGet(LS.PROCS, []);
      const res = Core.evaluateChartCompleteness({
        patientName: document.getElementById('rep_adm_name')?.value || '',
        bp: document.getElementById('rep_dur_bp')?.value || document.getElementById('rep_adm_bp')?.value || '',
        hr: document.getElementById('rep_dur_pr')?.value || document.getElementById('rep_adm_pr')?.value || '',
        spo2: document.getElementById('rep_dur_spo2')?.value || '',
        procCount: Array.isArray(procs) ? procs.length : 0,
        medsText: document.getElementById('rep_dur_meds')?.value || document.getElementById('rep_dis_meds')?.value || '',
        notesText: (document.getElementById('rep_dur_notes')?.value || '') + (document.getElementById('rep_adm_notes')?.value || ''),
        nurseName: document.getElementById('rep_nurse_name')?.value || ''
      });
      const pctEl = document.getElementById('v40AuditPct');
      const fillEl = document.getElementById('v40AuditFill');
      const listEl = document.getElementById('v40AuditList');
      if (pctEl) pctEl.textContent = res.percent + '% (' + res.done + '/' + res.total + ')';
      if (fillEl) fillEl.style.width = res.percent + '%';
      if (listEl) {
        listEl.innerHTML = res.checks.map((c) => '<div class="v40-checklist-row">'
          + '<span>' + esc(c.label) + '</span>'
          + '<span style="font-weight:700;color:' + (c.ok ? 'var(--v40-accent)' : 'var(--v40-warn)') + ';">' + (c.ok ? 'تکمیل ✓' : 'ناقص') + '</span>'
          + '</div>').join('');
      }
    };

    tab.addEventListener('input', refreshAudit, { passive: true });
    tab.addEventListener('change', refreshAudit, { passive: true });
    refreshAudit();
    window._v40RefreshChartAudit = refreshAudit;
  }

  // 3F. tab-interpret: Instant Offline ABG + Anion Gap Bedside Interpreter
  function enhanceTabInterpret() {
    const tab = document.getElementById('tab-interpret');
    if (!tab || document.getElementById('v40AbgQuickCard')) return;
    const card = document.createElement('section');
    card.id = 'v40AbgQuickCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head"><h3 class="v40-fluent-title">' + ICO.abg + '<span>تفسیرگر فوری ABG و شکاف آنیونی (آفلاین)</span></h3></div>'
      + '<div class="v40-grid-3">'
      + '  <div><label for="v40AbgPh">pH</label><input type="number" step="0.01" id="v40AbgPh" placeholder="7.28"></div>'
      + '  <div><label for="v40AbgCo2">PaCO2</label><input type="number" step="0.1" id="v40AbgCo2" placeholder="28"></div>'
      + '  <div><label for="v40AbgHco3">HCO3</label><input type="number" step="0.1" id="v40AbgHco3" placeholder="13"></div>'
      + '</div>'
      + '<div class="v40-grid-2" style="margin-top:8px;">'
      + '  <div><label for="v40AbgNa">Na+ (اختیاری برای AG)</label><input type="number" step="0.1" id="v40AbgNa" placeholder="140"></div>'
      + '  <div><label for="v40AbgCl">Cl- (اختیاری برای AG)</label><input type="number" step="0.1" id="v40AbgCl" placeholder="103"></div>'
      + '</div>'
      + '<div style="display:flex;gap:8px;margin-top:8px;">'
      + '  <button type="button" class="v39-btn primary" id="v40AbgRunBtn" style="flex:1;">تفسیر فوری آفلاین</button>'
      + '  <button type="button" class="v39-btn" id="v40AbgAiBtn">تحلیل عمیق با Gemini</button>'
      + '</div>'
      + '<div id="v40AbgOut" class="v40-result-box" style="display:none;"></div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    const runAbg = () => {
      const r = Core.interpretABGOffline({
        ph: document.getElementById('v40AbgPh').value,
        pco2: document.getElementById('v40AbgCo2').value,
        hco3: document.getElementById('v40AbgHco3').value,
        na: document.getElementById('v40AbgNa').value,
        cl: document.getElementById('v40AbgCl').value
      });
      const out = document.getElementById('v40AbgOut');
      out.style.display = 'block';
      if (!r.ok) {
        out.className = 'v40-result-box is-warn';
        out.textContent = r.error;
        return;
      }
      out.className = 'v40-result-box is-' + r.level;
      out.innerHTML = '<b>' + esc(r.primary) + '</b><br>'
        + '<span>' + esc(r.compensation) + '</span>'
        + (r.anionGap != null ? ('<div class="v39-num" style="margin-top:4px;"><b>Anion Gap:</b> ' + r.anionGap + ' mEq/L</div>') : '')
        + (r.alerts.length ? ('<div style="margin-top:6px;color:#f87171;">• ' + r.alerts.map(esc).join('<br>• ') + '</div>') : '');
    };
    document.getElementById('v40AbgRunBtn').onclick = runAbg;
    document.getElementById('v40AbgAiBtn').onclick = () => {
      const ph = document.getElementById('v40AbgPh').value || '?';
      const co2 = document.getElementById('v40AbgCo2').value || '?';
      const hco3 = document.getElementById('v40AbgHco3').value || '?';
      const na = document.getElementById('v40AbgNa').value;
      const cl = document.getElementById('v40AbgCl').value;
      openAiStudio('bot');
      setTimeout(() => {
        const p = document.getElementById('v40ChatPersona');
        if (p) p.value = 'ecg_lab_mentor';
        sendGeminiChatMessage(`این ABG بیمار بخش قلب را تحلیل و اقدامات پرستاری فوری را مشخص کن: pH=${ph}, PaCO2=${co2}, HCO3=${hco3}${na ? ', Na=' + na : ''}${cl ? ', Cl=' + cl : ''}`);
      }, 160);
    };
  }

  // 3G. tab-his: 1-Tap Cardiac HIS Service Pack
  function enhanceTabHis() {
    const tab = document.getElementById('tab-his');
    if (!tab || document.getElementById('v40HisPackCard')) return;
    const pack = [
      { code: '900112', name: 'نوار قلب ۱۲ لید (ECG 12-Lead)' },
      { code: '900245', name: 'مانیتورینگ مداوم تله‌متری قلب (۲۴ ساعته)' },
      { code: '701420', name: 'تروپونین I کمی (High-Sensitivity Troponin)' },
      { code: '701815', name: 'گازهای خون شریانی (ABG)' },
      { code: '704110', name: 'اکوکاردیوگرافی ترانس‌توراسیک (TTE)' },
      { code: '902310', name: 'آماده‌سازی آنژیوگرافی / PCI و شیت‌کشی' },
      { code: '901905', name: 'شوک الکتریکی همگام (Cardioversion)' }
    ];
    const card = document.createElement('section');
    card.id = 'v40HisPackCard';
    card.className = 'v40-fluent-card';
    card.style.padding = '10px 12px';
    card.innerHTML = ''
      + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">'
      + '  <span style="font-size:12.5px;font-weight:700;">بسته آماده کدهای پرکاربرد بخش قلب (۷ خدمت)</span>'
      + '  <button type="button" class="v39-btn primary" id="v40ImportHisPack">افزودن یک‌کلیکی به لیست</button>'
      + '</div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    document.getElementById('v40ImportHisPack').onclick = () => {
      const cur = lsGet(LS.HIS, []);
      const list = Array.isArray(cur) ? cur : [];
      let added = 0;
      pack.forEach((p) => {
        if (!list.some((x) => String(x.code) === p.code)) {
          list.push(p);
          added++;
        }
      });
      lsSet(LS.HIS, list);
      if (typeof window.loadHisCodes === 'function') window.loadHisCodes();
      toast(added ? ('✅ ' + added + ' کد پرکاربرد بخش قلب اضافه شد') : 'تمام کدهای بسته قلب از قبل در لیست وجود دارند');
    };
  }

  // 3H. tab-staff: Hospital Emergency Quick-Dial Strip
  function enhanceTabStaff() {
    const tab = document.getElementById('tab-staff');
    if (!tab || document.getElementById('v40EmergDialCard')) return;
    const defaults = [
      { id: 'code', label: 'کد احیا (Code Blue)', ext: '2222' },
      { id: 'cath', label: 'کت‌لب آنکال', ext: '3100' },
      { id: 'lab', label: 'آزمایشگاه اورژانس', ext: '2400' },
      { id: 'blood', label: 'بانک خون', ext: '2410' },
      { id: 'sup', label: 'سوپروایزر کشیک', ext: '2000' },
      { id: 'rad', label: 'رادیولوژی پرتابل', ext: '2500' }
    ];
    const card = document.createElement('section');
    card.id = 'v40EmergDialCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h3 class="v40-fluent-title">' + ICO.phone + '<span>شماره‌گیری سریع داخلی‌های اضطراری</span></h3>'
      + '  <button type="button" class="v40-mini-btn" id="v40EditDialsBtn">ویرایش شماره‌ها</button>'
      + '</div>'
      + '<div id="v40DialGrid" class="v40-dial-grid"></div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    const renderDials = () => {
      const saved = lsGet(LS.EMERGENCY_DIALS, defaults);
      const list = Array.isArray(saved) && saved.length ? saved : defaults;
      document.getElementById('v40DialGrid').innerHTML = list.map((d) => {
        const cleanTel = String(d.ext || '').replace(/[^0-9+*#\-]/g, '');
        return '<a class="v40-dial-btn" href="tel:' + esc(cleanTel) + '">'
          + '<b>' + esc(d.label) + '</b>'
          + '<span class="v39-num" style="color:var(--v40-accent);font-weight:700;">داخلی ' + esc(d.ext) + '</span>'
          + '</a>';
      }).join('');
    };
    document.getElementById('v40EditDialsBtn').onclick = () => {
      const saved = lsGet(LS.EMERGENCY_DIALS, defaults);
      const list = Array.isArray(saved) && saved.length ? saved : defaults;
      if (!window.V39 || typeof window.V39.openModal !== 'function') return;
      window.V39.openModal('ویرایش داخلی‌های اضطراری بیمارستان', list.map((d, i) => ''
        + '<div class="row" style="margin-bottom:6px;align-items:center;">'
        + '<span style="flex:1.4;font-size:12px;">' + esc(d.label) + '</span>'
        + '<input type="tel" class="v40-dial-inp" data-idx="' + i + '" value="' + esc(d.ext) + '" style="flex:1;">'
        + '</div>').join('')
        + '<button type="button" class="v39-btn primary" id="v40SaveDialsBtn" style="width:100%;margin-top:8px;">ذخیره داخلی‌ها</button>');
      document.getElementById('v40SaveDialsBtn').onclick = () => {
        const next = list.map((d, i) => {
          const inp = document.querySelector('.v40-dial-inp[data-idx="' + i + '"]');
          return Object.assign({}, d, { ext: inp ? inp.value.trim() : d.ext });
        });
        lsSet(LS.EMERGENCY_DIALS, next);
        renderDials();
        window.V39.closeDialog();
        toast('✅ شماره‌های اضطراری ذخیره شدند');
      };
    };
    renderDials();
  }

  // 3I. tab-archive: Shift Filter & Summary Strip
  function enhanceTabArchive() {
    const tab = document.getElementById('tab-archive');
    if (!tab || document.getElementById('v40ArchiveFilterCard')) return;
    const card = document.createElement('section');
    card.id = 'v40ArchiveFilterCard';
    card.className = 'v40-fluent-card';
    card.style.padding = '10px 12px';
    card.innerHTML = ''
      + '<div class="v40-fluent-head" style="margin-bottom:6px;">'
      + '  <span style="font-size:12.5px;font-weight:700;">فیلتر سریع شیفت و خلاصه آرشیو</span>'
      + '  <span id="v40ArchSummary" class="v39-num" style="font-size:11.5px;color:var(--v39-muted);"></span>'
      + '</div>'
      + '<div class="v40-prompt-row" style="margin:0;">'
      + '  <button type="button" class="v40-mini-btn" data-arch-f="">همه شیفت‌ها</button>'
      + '  <button type="button" class="v40-mini-btn" data-arch-f="صبح">شیفت صبح</button>'
      + '  <button type="button" class="v40-mini-btn" data-arch-f="عصر">شیفت عصر</button>'
      + '  <button type="button" class="v40-mini-btn" data-arch-f="شب">شیفت شب</button>'
      + '</div>';
    tab.insertBefore(card, tab.firstChild);

    const applyFilter = (sh) => {
      const db = lsGet(LS.REPORTS, []);
      const arr = Array.isArray(db) ? db : [];
      const filtered = sh ? arr.filter((r) => String(r.shift || '').includes(sh)) : arr;
      const totDis = filtered.reduce((s, r) => s + (Number(r.discharges || r.discharge) || 0), 0);
      document.getElementById('v40ArchSummary').textContent = filtered.length + ' گزارش · ' + totDis + ' ترخیص';
      document.querySelectorAll('#archiveList .report-card').forEach((el) => {
        el.style.display = (!sh || el.innerText.includes('شیفت ' + sh)) ? '' : 'none';
      });
    };
    card.querySelectorAll('[data-arch-f]').forEach((b) => {
      b.onclick = () => applyFilter(b.getAttribute('data-arch-f'));
    });
    window._v40RefreshArchiveSummary = () => applyFilter('');
    applyFilter('');
  }

  // 3J. tab-stats: Live CCU Quality Pulse
  function enhanceTabStats() {
    const tab = document.getElementById('tab-stats');
    if (!tab || document.getElementById('v40CcuQualityCard')) return;
    const card = document.createElement('section');
    card.id = 'v40CcuQualityCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head"><h3 class="v40-fluent-title">' + ICO.heart + '<span>نبض کیفیت و ایمنی زنده CCU</span></h3></div>'
      + '<div class="v40-grid-3 v39-num" id="v40QualityGrid"></div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    const refresh = () => {
      const beds = lsGet(LS.BEDS, []);
      const list = Array.isArray(beds) ? beds : [];
      const scored = list.filter((b) => b.news2 != null);
      const avgN2 = scored.length ? (scored.reduce((s, b) => s + Number(b.news2 || 0), 0) / scored.length).toFixed(1) : '—';
      const oldIv = list.filter((b) => b.ivAt && ((Date.now() - b.ivAt) / 3600000) >= 72).length;
      const crit = list.filter((b) => b.st === 'crit').length;
      document.getElementById('v40QualityGrid').innerHTML = ''
        + '<div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">میانگین NEWS2</span><span class="v39-ccu-kpi-val ok">' + avgN2 + '</span></div>'
        + '<div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">تخت بحرانی فعال</span><span class="v39-ccu-kpi-val crit">' + crit + '</span></div>'
        + '<div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">آنژیوکت بالای ۷۲h</span><span class="v39-ccu-kpi-val warn">' + oldIv + '</span></div>';
    };
    window._v40RefreshStatsPulse = refresh;
    refresh();
  }

  // 3K. tab-errors: Post-Incident Bedside Safety Protocol + Neutral SBAR Builder
  function enhanceTabErrors() {
    const tab = document.getElementById('tab-errors');
    if (!tab || document.getElementById('v40PostErrCard')) return;
    const card = document.createElement('section');
    card.id = 'v40PostErrCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h3 class="v40-fluent-title">' + ICO.shield + '<span>پروتکل ایمنی فوری پس از وقوع خطا</span></h3>'
      + '  <button type="button" class="v40-mini-btn" id="v40ErrSbarBtn">کپی قالب SBAR بی‌طرفانه</button>'
      + '</div>'
      + '<div class="v40-grid-2" style="font-size:12px;">'
      + '  <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" style="width:auto;">۱) پایدارسازی و ارزیابی علائم حیاتی بیمار</label>'
      + '  <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" style="width:auto;">۲) اطلاع فوری به پزشک معالج / کشیک</label>'
      + '  <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" style="width:auto;">۳) ثبت عینی و بی‌طرفانه در پرونده</label>'
      + '  <label style="display:flex;align-items:center;gap:6px;margin:0;"><input type="checkbox" style="width:auto;">۴) ثبت محرمانه در سامانه خطای زیر</label>'
      + '</div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    document.getElementById('v40ErrSbarBtn').onclick = () => {
      const tpl = 'S (موقعیت): رویداد ایمنی بیمار در بخش قلب مشاهده شد و بیمار بلافاصله ارزیابی گردید.\nB (سابقه): علائم حیاتی فعلی کنترل و مستند شد.\nA (ارزیابی): وضعیت همودینامیک تحت پایش نزدیک است.\nR (درخواست): لطفاً جهت بررسی و دستورات پیگیری اقدام فرمایید.';
      copyStr(tpl, '📋 قالب SBAR ایمنی بیمار کپی شد');
    };
  }

  // 3L. tab-v10-quick: 1-Tap Telephone SBAR Generator from CCU Bed
  function enhanceTabV10Quick() {
    const tab = document.getElementById('tab-v10-quick');
    if (!tab || document.getElementById('v40QuickSbarCard')) return;
    const card = document.createElement('section');
    card.id = 'v40QuickSbarCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head">'
      + '  <h3 class="v40-fluent-title">' + ICO.bolt + '<span>سازنده فوری SBAR تماس تلفنی با پزشک</span></h3>'
      + '  <button type="button" class="v39-btn primary" id="v40BuildSbarBtn">ساخت از تخت فعال</button>'
      + '</div>'
      + '<textarea id="v40QuickSbarTxt" rows="4" placeholder="با لمس «ساخت از تخت فعال»، متن SBAR استاندارد آماده تماس و کپی تولید می‌شود..."></textarea>'
      + '<div style="display:flex;gap:8px;margin-top:6px;">'
      + '  <button type="button" class="v39-btn" id="v40CopyQuickSbar" style="flex:1;">کپی SBAR</button>'
      + '  <button type="button" class="v39-btn" id="v40PolishQuickSbar">ویرایش حرفه‌ای با Gemini</button>'
      + '</div>';
    tab.insertBefore(card, tab.children[1] || tab.firstChild);

    document.getElementById('v40BuildSbarBtn').onclick = () => {
      const beds = lsGet(LS.BEDS, []);
      const b = Array.isArray(beds) && beds.length
        ? (beds.find((x) => x.st === 'crit') || beds[0])
        : null;
      const v = b && b.vitals ? b.vitals : {};
      const txt = b
        ? `S: سلام دکتر، از بخش قلب تماس می‌گیرم برای بیمار ${b.name} (تخت ${b.no}).\nB: ${b.pump ? 'در حال دریافت ' + b.pump : 'تحت مانیتورینگ مداوم'}${b.npo ? '، NPO' : ''}.\nA: علائم حیاتی فعلی BP=${v.sbp || '-'}, HR=${v.hr || '-'}, RR=${v.rr || '-'}, SpO2=${v.spo2 || '-'}%${b.news2 != null ? ' (امتیاز NEWS2=' + b.news2 + ')' : ''}.\nR: لطفاً جهت ویزیت یا صدور دستور تکمیلی راهنمایی بفرمایید.`
        : 'S: سلام دکتر، از بخش قلب تماس می‌گیرم.\nB: بیمار تحت مانیتورینگ است.\nA: نیاز به ارزیابی تغییر علائم حیاتی دارد.\nR: لطفاً دستور لازم را بفرمایید.';
      document.getElementById('v40QuickSbarTxt').value = txt;
      toast('✅ متن SBAR آماده شد');
    };
    document.getElementById('v40CopyQuickSbar').onclick = () => {
      const v = document.getElementById('v40QuickSbarTxt').value.trim();
      if (v) copyStr(v, '📋 متن SBAR کپی شد');
    };
    document.getElementById('v40PolishQuickSbar').onclick = () => {
      const v = document.getElementById('v40QuickSbarTxt').value.trim();
      if (!v) { toast('ابتدا متن SBAR را بسازید یا وارد کنید'); return; }
      openAiStudio('bot');
      setTimeout(() => sendGeminiChatMessage('این پیام SBAR را کوتاه، حرفه‌ای و دقیق برای تماس با متخصص قلب بازنویسی کن:\n' + v), 160);
    };
  }

  // 3M. tab-settings: Fluent Design & Motion Preferences
  function enhanceTabSettings() {
    const tab = document.getElementById('tab-settings');
    if (!tab || document.getElementById('v40FluentPrefsCard')) return;
    const prefs = lsGet(LS.FLUENT_PREFS, { glow: true, reducedMotion: false });
    const card = document.createElement('section');
    card.id = 'v40FluentPrefsCard';
    card.className = 'v40-fluent-card';
    card.innerHTML = ''
      + '<div class="v40-fluent-head"><h3 class="v40-fluent-title">' + ICO.gear + '<span>تنظیمات طراحی Fluent و انیمیشن‌ها (v40)</span></h3></div>'
      + '<div style="display:flex;flex-direction:column;gap:8px;font-size:12.5px;">'
      + '  <label style="display:flex;align-items:center;justify-content:space-between;margin:0;cursor:pointer;">'
      + '    <span>جلوه نور تعاملی کارت‌ها (Fluent Reveal Light)</span>'
      + '    <input type="checkbox" id="v40PrefGlow" style="width:auto;"' + (prefs.glow !== false ? ' checked' : '') + '>'
      + '  </label>'
      + '  <label style="display:flex;align-items:center;justify-content:space-between;margin:0;cursor:pointer;">'
      + '    <span>حالت کاهش انیمیشن (بهینه برای گوشی‌های ضعیف‌تر)</span>'
      + '    <input type="checkbox" id="v40PrefReduced" style="width:auto;"' + (prefs.reducedMotion ? ' checked' : '') + '>'
      + '  </label>'
      + '</div>';
    const bCard = document.getElementById('v39BackupCard');
    if (bCard && bCard.nextSibling) tab.insertBefore(card, bCard.nextSibling);
    else tab.insertBefore(card, tab.firstChild);

    const save = () => {
      lsSet(LS.FLUENT_PREFS, {
        glow: document.getElementById('v40PrefGlow').checked,
        reducedMotion: document.getElementById('v40PrefReduced').checked
      });
      applyFluentPrefs();
      toast('✅ تنظیمات ظاهری Fluent ذخیره شد');
    };
    document.getElementById('v40PrefGlow').onchange = save;
    document.getElementById('v40PrefReduced').onchange = save;
  }

  // Hook switchTab to refresh v40 dynamic widgets smoothly
  function hookTabUpdates() {
    if (typeof window.switchTab === 'function' && !window.switchTab._v40Wrapped) {
      const prev = window.switchTab;
      const wrapped = function (tabId, el) {
        const res = prev.call(this, tabId, el);
        if (tabId === 'report' && window._v40RefreshChartAudit) window._v40RefreshChartAudit();
        if (tabId === 'archive' && window._v40RefreshArchiveSummary) window._v40RefreshArchiveSummary();
        if (tabId === 'stats' && window._v40RefreshStatsPulse) window._v40RefreshStatsPulse();
        return res;
      };
      wrapped._v40Wrapped = true;
      window.switchTab = wrapped;
    }
  }

  window.V40 = {
    version: '40',
    openAiStudio,
    sendGeminiChatMessage,
    startLiveVoiceSession,
    stopLiveVoiceSession
  };

  function bootV40() {
    initFluentMotion();
    mountAiStudioInChatTab();
    enhanceTabNew();
    enhanceTabCalc();
    enhanceTabMeds();
    enhanceTabDx();
    enhanceTabReport();
    enhanceTabInterpret();
    enhanceTabHis();
    enhanceTabStaff();
    enhanceTabArchive();
    enhanceTabStats();
    enhanceTabErrors();
    enhanceTabV10Quick();
    enhanceTabSettings();
    hookTabUpdates();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV40, 180));
  } else {
    setTimeout(bootV40, 180);
  }
})();

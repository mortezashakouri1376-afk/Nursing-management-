/* ============================================================================
 * Nursing Command Center v51.0 — App-Wide Personal Cloud Vault & Silent Sync Bus
 * - Google Sign-In (signInWithPopup ONLY)
 * - Offline-First Firestore persistentLocalCache (with databaseId)
 * - Silent Background Auto-Sync Bus across ALL 13 Specialties & ALL Tools:
 *     • Settings, Themes, Active/Pinned Specialty, Handwriting & Nurse Profile
 *     • Personal Protocols, Custom Drugs, HIS Codes, Physicians, Staff & Dials
 *     • All 13 Specialty Workspaces (Beds, Shift Handover Notes, Shift Tasks, Tools)
 *     • Nursing Shift Reports & Continuous Charts / Kardex
 *     • AI Interpreter Archive (text-only, zero base64) & Clinical Chatbot Threads
 *     • Code 99 ACLS Logs, Procedure Checklists, Pending Procs & 13x 3D Studios
 *     • Hospital Error Reports (NCC MERP / IPSG) & Accreditation / Custom Policies
 * - Zero API keys, lock PINs, or raw image blobs ever leave the device
 * - Zero extra buttons inside clinical tabs (pure background sync)
 * ============================================================================ */
(function () {
  'use strict';

  const LS = {
    BEDS: 'V37_WARD_BEDS',
    CCU_BEDS: 'CARDIAC_CCU_BEDS_V39',
    REPORTS: 'HEART_WARD_FINAL_DB_V2',
    REPORT_DRAFT: 'NURSING_AUTOSAVE_DRAFT',
    CHARTS_LIB: 'CARDIAC_CONTINUOUS_REPORTS_LIB_V16',
    CHART_ACTIVE: 'CARDIAC_CONTINUOUS_REPORT_ACTIVE_V16',
    PROCS: 'CARDIAC_REPORT_PENDING_PROCS_V16',
    ATTACHED: 'CARDIAC_REPORT_ATTACHED_CALCS_V15',
    NURSE_PROF: 'CARDIAC_REPORT_NURSE_PROFILE_V16',
    HW_PREFS: 'CARDIAC_REPORT_HW_PREFS_V18',
    ERR_FEED: 'CARDIAC_ERROR_BRIDGE_FEED_V11',
    THEME_V41: 'V41_THEME_ID',
    THEME_V12: 'CARDIAC_APP_THEME_V12',
    SCALE: 'V41_FONT_SCALE',
    MOTION: 'V41_MOTION_LEVEL',
    ACTIVE_SPEC: 'V46_ACTIVE_SPECIALTY',
    PINNED_SPEC: 'V46_PINNED_SPECIALTY',
    FLUENT_PREFS: 'V40_FLUENT_PREFS',
    HIS: 'HEART_WARD_HIS_CODES',
    CUSTOM_MEDS: 'HEART_WARD_DRUG_CUSTOM_V2',
    DOCTORS: 'HEART_WARD_DOCTORS',
    EMERG_DIALS: 'V40_EMERGENCY_DIALS',
    STAFF: 'HEART_WARD_STAFF_CONTACTS',
    PROC_CUSTOM: 'CARDIAC_PROC_CARE_CUSTOM_V34',
    PROC_STATE: 'CARDIAC_PROC_CARE_STATE_V34',
    AI_INTERPRET_HIST: 'CARDIAC_INTERPRET_HISTORY_V23',
    AI_CHAT_HIST: 'V40_GEMINI_CHAT_HIST',
    AI_CHAT_PREF: 'V40_GEMINI_CHAT_PREF',
    CODE99_HIST: 'V45_CODE99_HISTORY',
    ACCRED_STATE: 'V44_ACCREDITATION_STATE_V1',
    CUSTOM_POLICIES: 'V44_CUSTOM_HOSPITAL_POLICIES_V1',
    CLOUD_META: 'V42_FIREBASE_CLOUD_META'
  };

  // Keys that MUST NEVER be uploaded to Firestore (secrets, PINs, raw signatures, local caches)
  const BLOCKED_KEYS = new Set([
    'CARDIAC_INTERPRET_CFG_V23',
    'V37_LOCK_PIN',
    'CARDIAC_REPORT_CUSTOM_SIG_V16',
    'V42_FIREBASE_CLOUD_META',
    'V11_OFFLINE_HTML_CACHE',
    'V11_OFFLINE_META_CACHE',
    'CARDIAC_WARD_CHAT_URL_V13',
    'NURSING_THEME',
    'v9-theme',
    'V39_COPILOT_VOICE_DRAFT',
    'V37_VOICE_RAW_DRAFT',
    'NURSING_VOICE_SHIFT_DRAFT',
    'V52_PRO_BILLING_STATE',
    'V52_PRO_USAGE_COUNTS',
    'V52_PRO_ZP_TOKEN',
    'V52_PRO_CONFIG_CACHE'
  ]);

  const SPECIALTY_LIST = [
    { id: 'cardio', nameFa: 'قلب و آنژیوگرافی (CCU)', accent: '#e11d48' },
    { id: 'icu', nameFa: 'مراقبت‌های ویژه (ICU)', accent: '#0d9488' },
    { id: 'er', nameFa: 'اورژانس و تریاژ', accent: '#ea580c' },
    { id: 'medsurg', nameFa: 'داخلی و جراحی', accent: '#0284c7' },
    { id: 'peds', nameFa: 'اطفال و نوزادان', accent: '#6366f1' },
    { id: 'or', nameFa: 'اتاق عمل و ریکاوری', accent: '#059669' },
    { id: 'obgyn', nameFa: 'زنان و زایمان', accent: '#db2777' },
    { id: 'dialysis', nameFa: 'همودیالیز و نفرولوژی', accent: '#0891b2' },
    { id: 'oncology', nameFa: 'انکولوژی و شیمی‌درمانی', accent: '#7c3aed' },
    { id: 'neuro', nameFa: 'نورولوژی و استروک', accent: '#2563eb' },
    { id: 'ortho', nameFa: 'ارتوپدی و سوختگی', accent: '#d97706' },
    { id: 'psych', nameFa: 'روانپزشکی و سلامت روان', accent: '#65a30d' },
    { id: 'infectious', nameFa: 'عفونی و کنترل عفونت', accent: '#b91c1c' }
  ];

  const ALLOWED_SPECIALTIES = new Set(SPECIALTY_LIST.map((s) => s.id));
  const ALLOWED_THEMES = new Set(['clinical-night', 'pearl-light', 'cardiac-emerald', 'oled-night']);
  const ALLOWED_MOTION = new Set(['full', 'balanced', 'low']);
  const ALLOWED_ERR_STATUS = new Set(['recorded', 'reviewed', 'closed']);
  const ALLOWED_ACCRED_LEVELS = new Set(['all', 'internal', 'provincial', 'national']);
  const ALLOWED_ACCRED_AXES = new Set([
    'clinical_care', 'patient_safety_ipsg', 'meds_equipment',
    'infection_control', 'patient_rights', 'management_leadership'
  ]);

  const OperationType = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write'
  });

  const state = {
    sdkReady: false,
    sdkError: '',
    config: null,
    fb: null,
    app: null,
    auth: null,
    db: null,
    user: null,
    profile: null,
    online: typeof navigator !== 'undefined' ? navigator.onLine !== false : true,
    cloudReachable: true,
    syncing: false,
    initialHydrated: false,
    lastSyncAt: '',
    lastError: '',
    activeTab: 'overview', // 'overview' | 'specialties' | 'archive'
    archiveFilter: 'all', // 'all' | 'reports' | 'ai' | 'clinical' | 'library'
    archiveQuery: '',
    specQuery: '',
    editingSpecId: '',
    // Cached cloud snapshots
    cloudSettings: null,
    cloudLibrary: null,
    cloudAiArchive: null,
    cloudClinicalTools: null,
    cloudAccreditation: null,
    cloudReports: [],
    cloudCharts: [],
    cloudErrors: [],
    cloudCustomPolicies: [],
    cloudSpecialtyStates: {}, // map: specId -> doc data
    teamWard: null,
    teamMembers: [],
    teamTasks: [],
    teamHandovers: [],
    teamAcknowledgements: {},
    teamLoading: false,
    teamBusy: false,
    teamError: '',
    teamDrafts: {
      createWardName: '',
      joinWardCode: '',
      taskTitle: '',
      taskAssigneeUid: '',
      taskDueAt: '',
      handoverFrom: 'صبح',
      handoverTo: 'عصر',
      handoverSummary: ''
    }
  };

  const personalUnsubs = [];
  const teamUnsubs = [];
  const handoverAckUnsubs = [];
  const dirtyDomains = new Set();
  const dirtySpecialties = new Set();
  const syncedHashes = Object.create(null);

  let flushTimer = null;
  let isApplyingRemote = false;

  // --------------------------------------------------------------------------
  // Helpers & Defensive Payload Sanitizers
  // --------------------------------------------------------------------------
  function esc(str) {
    if (window.CardiacCore && typeof window.CardiacCore.escHtml === 'function') {
      return window.CardiacCore.escHtml(str);
    }
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function lsGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return JSON.parse(raw);
    } catch (e) {
      return fallback;
    }
  }

  function lsGetRaw(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null || raw === undefined ? fallback : raw;
    } catch (e) {
      return fallback;
    }
  }

  function lsSetSilent(key, value) {
    const prev = isApplyingRemote;
    isApplyingRemote = true;
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
    } finally {
      isApplyingRemote = prev;
    }
  }

  function toast(msg) {
    const text = String(msg || '').trim();
    if (!text) return;
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(text);
    else if (typeof window.v8Toast === 'function') window.v8Toast(text);
  }

  function clip(val, maxLen) {
    const s = String(val == null ? '' : val).trim();
    return s.length > maxLen ? s.slice(0, maxLen) : s;
  }

  function sanitizeId(raw, prefix) {
    const cleaned = String(raw || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    if (cleaned.length >= 1 && cleaned.length <= 120) return cleaned;
    return (prefix || 'doc') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getJalaliNow(withTime) {
    try {
      const opts = withTime
        ? { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }
        : { year: 'numeric', month: '2-digit', day: '2-digit' };
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', opts).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, withTime ? 16 : 10);
    }
  }

  function formatTs(ts) {
    if (!ts) return '—';
    try {
      const date = typeof ts.toDate === 'function' ? ts.toDate() : new Date(ts);
      if (isNaN(date.getTime())) return '—';
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(date);
    } catch (e) {
      return '—';
    }
  }

  function toNum(v, min, max, fallback) {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    if (n < min) return min;
    if (n > max) return max;
    return Math.round(n * 100) / 100;
  }

  function mapScaleToNum(scaleStr) {
    if (scaleStr === 'lg') return 1.1;
    if (scaleStr === 'xl') return 1.25;
    const n = Number(scaleStr);
    if (Number.isFinite(n) && n >= 0.8 && n <= 1.5) return n;
    return 1.0;
  }

  function mapNumToScale(num) {
    if (num >= 1.2) return 'xl';
    if (num >= 1.06) return 'lg';
    return 'md';
  }

  function mapMotionToCloud(val) {
    if (val === 'low') return 'low';
    if (val === 'calm' || val === 'balanced') return 'balanced';
    return 'full';
  }

  function mapMotionFromCloud(val) {
    if (val === 'low') return 'low';
    if (val === 'balanced') return 'calm';
    return 'lively';
  }

  function isBase64Blob(str) {
    if (typeof str !== 'string') return false;
    return /^data:image\//i.test(str) || /^data:audio\//i.test(str) || (str.length > 6000 && /^[A-Za-z0-9+/=]+$/.test(str.slice(0, 128)));
  }

  function sanitizeFlatMap(obj, maxKeys, maxValLen) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    const keys = Object.keys(obj).slice(0, maxKeys);
    for (const k of keys) {
      const key = clip(k, 56);
      if (!key) continue;
      const v = obj[k];
      if (v === null || v === undefined || typeof v === 'function') continue;
      if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.round(v * 1000) / 1000;
      else if (typeof v === 'boolean') out[key] = v;
      else if (typeof v === 'string') {
        if (isBase64Blob(v)) continue;
        out[key] = clip(v, maxValLen || 240);
      } else {
        const s = clip(String(v), maxValLen || 240);
        if (!isBase64Blob(s)) out[key] = s;
      }
    }
    return out;
  }

  function sanitizeSafeTree(val, maxKeys, maxValLen, depth) {
    const lvl = depth || 0;
    if (val === null || val === undefined) return '';
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val * 1000) / 1000 : 0;
    if (typeof val === 'string') {
      if (isBase64Blob(val)) return '';
      return clip(val, maxValLen || 1200);
    }
    if (lvl >= 3) return clip(String(val), 240);
    if (Array.isArray(val)) {
      return val.slice(0, 40).map((it) => sanitizeSafeTree(it, maxKeys, maxValLen, lvl + 1));
    }
    if (typeof val === 'object') {
      const out = {};
      const keys = Object.keys(val).slice(0, maxKeys || 40);
      for (const rawKey of keys) {
        if (/key|token|secret|password|pin|image|imgdata|dataurl|base64|signature/i.test(rawKey)) continue;
        const k = clip(rawKey, 64);
        if (!k) continue;
        const v = val[rawKey];
        if (v === undefined || typeof v === 'function') continue;
        out[k] = sanitizeSafeTree(v, maxKeys, maxValLen, lvl + 1);
      }
      return out;
    }
    return clip(String(val), 240);
  }

  function sanitizeMapList(arr, maxItems, maxKeys, maxValLen) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < maxItems; i++) {
      const item = arr[i];
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        out.push(sanitizeFlatMap(item, maxKeys || 12, maxValLen || 320));
      } else if (typeof item === 'string' && item.trim() && !isBase64Blob(item)) {
        out.push({ label: clip(item, maxValLen || 220) });
      }
    }
    return out;
  }

  function sanitizeStringList(arr, maxItems, maxLen) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < maxItems; i++) {
      const raw = typeof arr[i] === 'object' && arr[i] ? (arr[i].name || arr[i].label || arr[i].title || '') : arr[i];
      const s = clip(raw, maxLen || 140);
      if (s && !isBase64Blob(s)) out.push(s);
    }
    return out;
  }

  function sanitizeInterpretHistory(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < 40; i++) {
      const it = arr[i];
      if (!it || typeof it !== 'object') continue;
      const resultText = clip(it.result || it.analysis || it.text || it.markdown || it.output || '', 3600);
      const title = clip(it.title || it.label || it.testType || it.mode || 'تفسیر بالینی AI', 160);
      if (!resultText && !title) continue;
      out.push({
        id: sanitizeId(it.id || ('ai_' + i), 'ai'),
        title,
        mode: clip(it.mode || it.type || it.category || 'general', 48),
        date: clip(it.date || it.jalaliDate || it.time || '', 48),
        summary: clip(it.summary || resultText.slice(0, 260), 300),
        result: resultText,
        specialtyId: ALLOWED_SPECIALTIES.has(it.specialtyId) ? it.specialtyId : ''
      });
    }
    return out;
  }

  function sanitizeChatHistory(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    const slice = arr.slice(-50);
    for (let i = 0; i < slice.length; i++) {
      const m = slice[i];
      if (!m || typeof m !== 'object') continue;
      const text = clip(m.text || m.content || m.message || '', 2400);
      if (!text || isBase64Blob(text)) continue;
      out.push({
        role: m.role === 'model' || m.role === 'assistant' ? 'model' : 'user',
        text,
        ts: clip(m.ts || m.time || m.date || '', 48),
        specialtyId: ALLOWED_SPECIALTIES.has(m.specialtyId) ? m.specialtyId : ''
      });
    }
    return out;
  }

  function sanitizeCode99History(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < 20; i++) {
      const it = arr[i];
      if (!it || typeof it !== 'object') continue;
      out.push(sanitizeFlatMap({
        scenario: it.scenario || it.title || it.scenarioId || 'Code 99',
        date: it.date || it.time || '',
        score: Number.isFinite(Number(it.score)) ? Number(it.score) : 0,
        rosc: Boolean(it.rosc),
        duration: it.duration || it.elapsed || '',
        shocks: Number.isFinite(Number(it.shocks)) ? Number(it.shocks) : 0,
        epi: Number.isFinite(Number(it.epi)) ? Number(it.epi) : 0,
        notes: it.notes || it.summary || ''
      }, 10, 400));
    }
    return out;
  }

  function sanitizeShiftTasks(arr) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < 40; i++) {
      const t = arr[i];
      if (typeof t === 'string' && t.trim()) {
        out.push({ id: sanitizeId('t_' + i, 't'), text: clip(t, 240), done: false, updatedAt: '' });
      } else if (t && typeof t === 'object') {
        const text = clip(t.text || t.title || t.label || '', 240);
        if (!text) continue;
        out.push({
          id: sanitizeId(t.id || ('t_' + i), 't'),
          text,
          done: Boolean(t.done),
          updatedAt: clip(t.updatedAt || '', 40)
        });
      }
    }
    return out;
  }

  function collectStudio3DStates() {
    const out = {};
    for (const sp of SPECIALTY_LIST) {
      const raw = lsGet(sp.id + '_spec3d_state', null);
      if (raw && typeof raw === 'object') {
        out[sp.id] = sanitizeFlatMap(raw, 16, 200);
      }
    }
    // Also capture Cardiology 3D Heart saved preset/state if present
    const cardio3d = lsGet('cardio_heart3d_state', null) || lsGet('V42_HEART3D_STATE', null);
    if (cardio3d && typeof cardio3d === 'object') {
      out.cardio_heart = sanitizeFlatMap(cardio3d, 16, 200);
    }
    return out;
  }

  function quickHash(obj) {
    try {
      const s = JSON.stringify(obj);
      let h = 2166136261;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = (h * 16777619) >>> 0;
      }
      return h.toString(36) + '_' + s.length;
    } catch (e) {
      return String(Date.now());
    }
  }

  function getDisplayName() {
    if (state.profile && state.profile.displayName) return clip(state.profile.displayName, 120);
    if (state.user && state.user.displayName) return clip(state.user.displayName, 120);
    const localProf = lsGet(LS.NURSE_PROF, null);
    if (localProf && localProf.name) return clip(localProf.name, 120);
    if (state.user && state.user.email) return clip(state.user.email.split('@')[0], 120);
    return 'پرستار';
  }

  function emitDomainSynced(domain, specId) {
    try {
      window.dispatchEvent(new CustomEvent('v42cloud:domain-synced', {
        detail: { domain, specId: specId || '' }
      }));
    } catch (e) {}
  }

  // --------------------------------------------------------------------------
  // Structured Firestore Error Handling (Mandatory Contract)
  // --------------------------------------------------------------------------
  function handleFirestoreError(error, operationType, path) {
    const authUser = state.auth && state.auth.currentUser;
    const errInfo = {
      error: error instanceof Error ? error.message : String(error),
      operationType: operationType || OperationType.WRITE,
      path: path || '',
      authInfo: {
        userId: authUser ? authUser.uid : undefined,
        email: authUser ? authUser.email : undefined,
        emailVerified: authUser ? authUser.emailVerified : undefined,
        isAnonymous: authUser ? authUser.isAnonymous : undefined,
        tenantId: authUser ? authUser.tenantId : undefined,
        providerInfo: authUser && Array.isArray(authUser.providerData)
          ? authUser.providerData.map((p) => ({
            providerId: p.providerId,
            displayName: p.displayName,
            email: p.email,
            photoUrl: p.photoURL
          }))
          : []
      }
    };
    console.error('Firestore Error: ', JSON.stringify(errInfo));

    const code = (error && error.code) ? String(error.code) : '';
    if (/Quota exceeded/i.test(errInfo.error) || code === 'resource-exhausted') {
      state.lastError = 'سهمیه روزانه رایگان فایربیس تکمیل شده است؛ داده‌ها محلی ذخیره می‌شوند و فردا همگام می‌شوند.';
    } else if (code === 'permission-denied') {
      state.lastError = 'عدم مجوز دسترسی در فضای ابری؛ لطفاً دوباره با حساب گوگل وارد شوید.';
    } else if (code === 'unavailable' || /offline/i.test(errInfo.error)) {
      state.lastError = 'اتصال اینترنت ناپایدار است؛ تغییرات در صف آفلاین ذخیره شدند.';
    } else {
      state.lastError = 'خطا در همگام‌سازی ابری: ' + clip(errInfo.error, 140);
    }
    renderAllViews();
    return errInfo;
  }

  // --------------------------------------------------------------------------
  // Firebase SDK Bootstrap (Offline-Safe Local Vendor Modules)
  // --------------------------------------------------------------------------
  async function loadFirebaseModules() {
    const base = typeof document !== 'undefined' && document.baseURI ? document.baseURI : window.location.href;
    try {
      const [appMod, authMod, fsMod] = await Promise.all([
        import(new URL('./vendor/firebase/firebase-app.js', base).href),
        import(new URL('./vendor/firebase/firebase-auth.js', base).href),
        import(new URL('./vendor/firebase/firebase-firestore.js', base).href)
      ]);
      return { ...appMod, ...authMod, ...fsMod };
    } catch (localErr) {
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        throw localErr;
      }
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js')
      ]);
      return { ...appMod, ...authMod, ...fsMod };
    }
  }

  let connectionProbedForUid = '';
  async function testConnection(uid) {
    if (!state.db || !state.fb) return;
    if (!state.online || (typeof navigator !== 'undefined' && navigator.onLine === false)) return;
    if (uid && connectionProbedForUid === uid) return;
    if (uid) connectionProbedForUid = uid;
    try {
      await state.fb.getDocFromServer(state.fb.doc(state.db, 'test', 'connection'));
      state.cloudReachable = true;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      const code = error && error.code ? String(error.code) : '';
      if (
        msg.includes('the client is offline') ||
        code === 'unavailable' ||
        code === 'deadline-exceeded' ||
        /unavailable|offline|timeout|didn't respond/i.test(msg)
      ) {
        // Offline or proxy-restricted network: stay usable via persistentLocalCache/localStorage
        state.cloudReachable = false;
        if (typeof navigator !== 'undefined' && navigator.onLine === false) {
          state.online = false;
        }
      }
    }
  }

  let bootInFlight = false;
  async function bootFirebase() {
    if (state.sdkReady || bootInFlight) return;
    bootInFlight = true;
    try {
      // Standard cache-friendly fetch so Service Worker serves config instantaneously offline
      const resp = await fetch('./firebase-applet-config.json');
      if (!resp.ok) throw new Error('firebase-applet-config.json unavailable (' + resp.status + ')');
      const config = await resp.json();
      if (!config || !config.apiKey || !config.projectId) {
        throw new Error('پیکربندی فایربیس ناقص است.');
      }

      const fb = await loadFirebaseModules();
      const app = fb.getApps && fb.getApps().length ? fb.getApps()[0] : fb.initializeApp(config);
      const auth = fb.getAuth(app);

      // Prefer native WebChannel streaming with automatic fallback to long-polling on restrictive proxies/VPNs
      const transportOpts = {
        experimentalAutoDetectLongPolling: true
      };

      let db;
      try {
        db = fb.initializeFirestore(
          app,
          Object.assign(
            {
              localCache: fb.persistentLocalCache({
                tabManager: fb.persistentMultipleTabManager()
              })
            },
            transportOpts
          ),
          config.firestoreDatabaseId
        );
      } catch (cacheErr) {
        try {
          db = fb.initializeFirestore(
            app,
            Object.assign(
              fb.memoryLocalCache ? { localCache: fb.memoryLocalCache() } : {},
              transportOpts
            ),
            config.firestoreDatabaseId
          );
        } catch (fallbackErr) {
          db = fb.getFirestore(app, config.firestoreDatabaseId);
        }
      }

      state.config = config;
      state.fb = fb;
      state.app = app;
      state.auth = auth;
      state.db = db;
      state.sdkReady = true;
      state.sdkError = '';

      if (!state.online && typeof fb.disableNetwork === 'function') {
        fb.disableNetwork(db).catch(() => {});
      }

      fb.onAuthStateChanged(auth, async (user) => {
        clearPersonalListeners();
        dirtyDomains.clear();
        dirtySpecialties.clear();

        state.user = user || null;
        state.profile = null;
        state.cloudSettings = null;
        state.cloudLibrary = null;
        state.cloudAiArchive = null;
        state.cloudClinicalTools = null;
        state.cloudAccreditation = null;
        state.cloudReports = [];
        state.cloudCharts = [];
        state.cloudErrors = [];
        state.cloudCustomPolicies = [];
        state.cloudSpecialtyStates = {};
        state.initialHydrated = false;
        state.lastError = '';

        if (user) {
          // Run startup connection check only after auth is ready (matches /test/connection rule)
          if (state.online) testConnection(user.uid);
          await ensureNurseProfile(user);
          attachPersonalListeners(user.uid);
          attachTeamWorkspace(state.profile ? state.profile.activeWardId : '');
          // Background reconciliation after initial snapshots arrive
          setTimeout(() => {
            if (state.user && state.user.uid === user.uid) {
              state.initialHydrated = true;
              if (state.online) syncAllPersonalVault(true);
            }
          }, 2600);
        } else {
          connectionProbedForUid = '';
        }
        try {
          window.dispatchEvent(new CustomEvent('v42cloud:auth', {
            detail: { user: state.user, sdkReady: state.sdkReady, online: state.online }
          }));
        } catch (e) {}
        renderAllViews();
      });

      try {
        window.dispatchEvent(new CustomEvent('v42cloud:auth', {
          detail: { user: state.user, sdkReady: state.sdkReady, online: state.online }
        }));
      } catch (e) {}
      renderAllViews();
    } catch (err) {
      state.sdkReady = false;
      state.sdkError = err instanceof Error ? err.message : String(err);
      if (state.online) {
        console.warn('[V42Cloud] Firebase boot deferred:', state.sdkError);
      }
      renderAllViews();
    } finally {
      bootInFlight = false;
    }
  }

  // --------------------------------------------------------------------------
  // Auth Actions (Google signInWithPopup ONLY)
  // --------------------------------------------------------------------------
  async function signInWithGoogle() {
    if (!state.sdkReady || !state.auth || !state.fb) {
      toast('سرویس ابری در حال آماده‌سازی است؛ لطفاً لحظه‌ای صبر کنید.');
      return;
    }
    try {
      state.lastError = '';
      const provider = new state.fb.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const res = await state.fb.signInWithPopup(state.auth, provider);
      if (res && res.user) {
        toast('ورود به خزانه ابری شخصی با حساب ' + (res.user.displayName || res.user.email) + ' انجام شد');
      }
    } catch (err) {
      const code = err && err.code ? String(err.code) : '';
      if (code === 'auth/popup-closed-by-user') {
        toast('پنجره ورود گوگل بسته شد.');
      } else if (code === 'auth/popup-blocked') {
        state.lastError = 'مرورگر پنجره ورود گوگل را مسدود کرد؛ لطفاً اجازه Popup بدهید.';
        toast(state.lastError);
      } else {
        state.lastError = 'خطا در ورود گوگل: ' + clip(err && err.message ? err.message : err, 120);
        toast(state.lastError);
      }
      renderAllViews();
    }
  }

  async function signOutUser() {
    if (!state.auth || !state.fb) return;
    try {
      clearPersonalListeners();
      await state.fb.signOut(state.auth);
      toast('از حساب ابری خارج شدید؛ تمام داده‌های محلی دستگاه محفوظ هستند.');
      renderAllViews();
    } catch (err) {
      state.lastError = 'خطا در خروج از حساب ابری.';
      renderAllViews();
    }
  }

  // --------------------------------------------------------------------------
  // Personal Vault Profile & Live Listeners (Strictly Owner-Only)
  // --------------------------------------------------------------------------
  function clearPersonalListeners() {
    while (personalUnsubs.length) {
      const fn = personalUnsubs.pop();
      try { fn(); } catch (e) {}
    }
    clearTeamListeners();
  }

  function clearTeamListeners() {
    while (teamUnsubs.length) {
      const fn = teamUnsubs.pop();
      try { fn(); } catch (e) {}
    }
    while (handoverAckUnsubs.length) {
      const fn = handoverAckUnsubs.pop();
      try { fn(); } catch (e) {}
    }
    state.teamWard = null;
    state.teamMembers = [];
    state.teamTasks = [];
    state.teamHandovers = [];
    state.teamAcknowledgements = {};
    state.teamLoading = false;
    state.teamError = '';
    state.teamDrafts = {
      createWardName: '',
      joinWardCode: '',
      taskTitle: '',
      taskAssigneeUid: '',
      taskDueAt: '',
      handoverFrom: 'صبح',
      handoverTo: 'عصر',
      handoverSummary: ''
    };
  }

  async function ensureNurseProfile(user) {
    const path = 'users/' + user.uid + '/private/profile';
    const ref = state.fb.doc(state.db, 'users', user.uid, 'private', 'profile');
    let op = OperationType.GET;
    try {
      const snap = await state.fb.getDoc(ref);
      if (snap.exists()) {
        state.profile = snap.data();
        state.cloudReachable = true;
      } else {
        const activeSp = lsGetRaw(LS.ACTIVE_SPEC, 'cardio');
        const spMeta = SPECIALTY_LIST.find((s) => s.id === activeSp);
        const initial = {
          uid: user.uid,
          displayName: clip(user.displayName || (user.email ? user.email.split('@')[0] : 'پرستار'), 120),
          email: clip(user.email || '', 160),
          wardName: spMeta ? clip(spMeta.nameFa, 120) : 'بخش قلب و CCU',
          activeWardId: '',
          autoSync: true,
          createdAt: state.fb.serverTimestamp(),
          updatedAt: state.fb.serverTimestamp()
        };
        op = OperationType.WRITE;
        await state.fb.setDoc(ref, initial);
        op = OperationType.GET;
        const createdSnap = await state.fb.getDoc(ref);
        state.profile = createdSnap.exists() ? createdSnap.data() : initial;
        state.cloudReachable = true;
      }
    } catch (err) {
      const code = err && err.code ? String(err.code) : '';
      const msg = err instanceof Error ? err.message : String(err || '');
      if (code === 'unavailable' || /the client is offline|unavailable/i.test(msg)) {
        state.cloudReachable = false;
        state.lastError = 'اتصال اینترنت ناپایدار است؛ تغییرات در صف آفلاین ذخیره شدند.';
        renderAllViews();
        return;
      }
      handleFirestoreError(err, op, path);
    }
  }

  function attachTeamWorkspace(wardId) {
    clearTeamListeners();
    const cleanWardId = clip(wardId, 128);
    if (!state.user || !state.db || !state.fb || !cleanWardId) {
      renderSheet();
      return;
    }

    state.teamLoading = true;
    const fb = state.fb;
    const db = state.db;
    const wardPath = 'wards/' + cleanWardId;
    teamUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'wards', cleanWardId),
      (snap) => {
        if (!state.profile || state.profile.activeWardId !== cleanWardId) return;
        state.teamWard = snap.exists() ? snap.data() : null;
        state.teamLoading = false;
        renderSheet();
      },
      (err) => reportTeamError(err, OperationType.GET, wardPath)
    ));
    teamUnsubs.push(fb.onSnapshot(
      fb.collection(db, 'wards', cleanWardId, 'members'),
      (snap) => {
        if (!state.profile || state.profile.activeWardId !== cleanWardId) return;
        state.teamMembers = snap.docs.map((item) => item.data())
          .sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || ''), 'fa'));
        renderSheet();
      },
      (err) => reportTeamError(err, OperationType.LIST, wardPath + '/members')
    ));
    teamUnsubs.push(fb.onSnapshot(
      fb.query(
        fb.collection(db, 'wards', cleanWardId, 'tasks'),
        fb.orderBy('createdAt', 'desc'),
        fb.limit(100)
      ),
      (snap) => {
        if (!state.profile || state.profile.activeWardId !== cleanWardId) return;
        state.teamTasks = snap.docs.map((item) => item.data());
        renderSheet();
      },
      (err) => reportTeamError(err, OperationType.LIST, wardPath + '/tasks')
    ));
    teamUnsubs.push(fb.onSnapshot(
      fb.query(
        fb.collection(db, 'wards', cleanWardId, 'handovers'),
        fb.orderBy('createdAt', 'desc'),
        fb.limit(10)
      ),
      (snap) => {
        if (!state.profile || state.profile.activeWardId !== cleanWardId) return;
        state.teamHandovers = snap.docs.map((item) => item.data());
        attachHandoverAcknowledgementListeners(cleanWardId);
        renderSheet();
      },
      (err) => reportTeamError(err, OperationType.LIST, wardPath + '/handovers')
    ));
  }

  function attachHandoverAcknowledgementListeners(wardId) {
    while (handoverAckUnsubs.length) {
      const fn = handoverAckUnsubs.pop();
      try { fn(); } catch (e) {}
    }
    state.teamAcknowledgements = {};
    state.teamHandovers.slice(0, 10).forEach((handover) => {
      if (!handover || !handover.handoverId) return;
      const path = 'wards/' + wardId + '/handovers/' + handover.handoverId + '/acks';
      handoverAckUnsubs.push(state.fb.onSnapshot(
        state.fb.collection(state.db, 'wards', wardId, 'handovers', handover.handoverId, 'acks'),
        (snap) => {
          if (!state.profile || state.profile.activeWardId !== wardId) return;
          state.teamAcknowledgements[handover.handoverId] = snap.docs.map((item) => item.data());
          renderSheet();
        },
        (err) => reportTeamError(err, OperationType.LIST, path)
      ));
    });
  }

  function reportTeamError(error, operationType, path) {
    const message = error instanceof Error ? error.message : String(error || 'Unknown error');
    const code = error && error.code ? String(error.code) : '';
    console.error('[V42Cloud] Shared ward operation failed:', JSON.stringify({
      operationType,
      path,
      code,
      error: clip(message, 240)
    }));
    state.teamError = code === 'permission-denied'
      ? 'دسترسی به فضای تیمی رد شد؛ ورود تأییدشده و عضویت در همان تیم لازم است.'
      : code === 'unavailable'
        ? 'اتصال به فضای تیمی برقرار نیست؛ وضعیت پس از وصل‌شدن اینترنت دوباره بررسی می‌شود.'
        : 'خطا در فضای تیمی: ' + clip(message, 140);
    renderSheet();
  }

  function attachPersonalListeners(uid) {
    const fb = state.fb;
    const db = state.db;

    // 1. Settings
    const settingsPath = 'users/' + uid + '/private/settings';
    personalUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'private', 'settings'),
      (snap) => {
        if (snap.exists()) {
          state.cloudSettings = snap.data();
          hydrateSettingsIfEmpty(state.cloudSettings);
        }
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.GET, settingsPath)
    ));

    // 2. Personal Library (HIS, Custom Meds, Doctors, Staff, Emergency Dials, Custom Proc Protocols)
    const libPath = 'users/' + uid + '/private/library';
    personalUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'private', 'library'),
      (snap) => {
        if (snap.exists()) {
          state.cloudLibrary = snap.data();
          hydrateLibraryFromCloud(state.cloudLibrary, false);
        }
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.GET, libPath)
    ));

    // 3. AI Archive (Interpreter History + Clinical Chatbot History + Chat Prefs)
    const aiPath = 'users/' + uid + '/private/aiArchive';
    personalUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'private', 'aiArchive'),
      (snap) => {
        if (snap.exists()) {
          state.cloudAiArchive = snap.data();
          hydrateAiArchiveFromCloud(state.cloudAiArchive, false);
        }
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.GET, aiPath)
    ));

    // 4. Clinical Tools (Code 99, Procedure Checklists, Pending Procs, Attached Calcs, CCU Beds, 13x 3D Studios)
    const toolsPath = 'users/' + uid + '/private/clinicalTools';
    personalUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'private', 'clinicalTools'),
      (snap) => {
        if (snap.exists()) {
          state.cloudClinicalTools = snap.data();
          hydrateClinicalToolsFromCloud(state.cloudClinicalTools, false);
        }
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.GET, toolsPath)
    ));

    // 5. All 13 Specialty States (Beds, Shift Handover Notes, Shift Tasks, Workspaces)
    const specPath = 'users/' + uid + '/specialtyStates';
    personalUnsubs.push(fb.onSnapshot(
      fb.collection(db, 'users', uid, 'specialtyStates'),
      (snap) => {
        const nextMap = {};
        snap.forEach((docSnap) => {
          const d = docSnap.data();
          if (d && ALLOWED_SPECIALTIES.has(d.specialtyId || docSnap.id)) {
            nextMap[d.specialtyId || docSnap.id] = d;
          }
        });
        state.cloudSpecialtyStates = nextMap;
        hydrateSpecialtiesFromCloud(nextMap, false);
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, specPath)
    ));

    // 6. Shift Reports
    const reportsPath = 'users/' + uid + '/reports';
    personalUnsubs.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'users', uid, 'reports'), fb.orderBy('updatedAt', 'desc'), fb.limit(50)),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        state.cloudReports = arr;
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, reportsPath)
    ));

    // 7. Continuous Charts / Kardex
    const chartsPath = 'users/' + uid + '/charts';
    personalUnsubs.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'users', uid, 'charts'), fb.orderBy('updatedAt', 'desc'), fb.limit(40)),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        state.cloudCharts = arr;
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, chartsPath)
    ));

    // 8. Hospital Errors (NCC MERP / IPSG)
    const errorsPath = 'users/' + uid + '/errors';
    personalUnsubs.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'users', uid, 'errors'), fb.orderBy('updatedAt', 'desc'), fb.limit(50)),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        state.cloudErrors = arr;
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, errorsPath)
    ));

    // 9. Accreditation State
    const accPath = 'users/' + uid + '/accreditation/state';
    personalUnsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'accreditation', 'state'),
      (snap) => {
        if (snap.exists()) {
          state.cloudAccreditation = snap.data();
          hydrateAccreditationFromCloud(state.cloudAccreditation, false);
        }
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.GET, accPath)
    ));

    // 10. Custom Hospital Policies
    const polPath = 'users/' + uid + '/customPolicies';
    personalUnsubs.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'users', uid, 'customPolicies'), fb.orderBy('updatedAt', 'desc'), fb.limit(60)),
      (snap) => {
        const arr = [];
        snap.forEach((d) => arr.push({ id: d.id, ...d.data() }));
        state.cloudCustomPolicies = arr;
        hydrateCustomPoliciesFromCloud(arr, false);
        renderAllViews();
      },
      (err) => handleFirestoreError(err, OperationType.LIST, polPath)
    ));
  }

  // --------------------------------------------------------------------------
  // Inbound Cloud -> Local Hydration (Loop-Safe, Non-Destructive)
  // --------------------------------------------------------------------------
  function hydrateSettingsIfEmpty(data, force) {
    if (!data) return;
    if (force || !lsGetRaw(LS.THEME_V41, '')) {
      if (ALLOWED_THEMES.has(data.theme)) lsSetSilent(LS.THEME_V41, data.theme);
    }
    if (force || !lsGetRaw(LS.SCALE, '')) {
      if (typeof data.fontScale === 'number') lsSetSilent(LS.SCALE, mapNumToScale(data.fontScale));
    }
    if (force || !lsGetRaw(LS.MOTION, '')) {
      if (ALLOWED_MOTION.has(data.motionMode)) lsSetSilent(LS.MOTION, mapMotionFromCloud(data.motionMode));
    }
    if (force && data.activeSpecialtyId && ALLOWED_SPECIALTIES.has(data.activeSpecialtyId)) {
      lsSetSilent(LS.ACTIVE_SPEC, data.activeSpecialtyId);
    }
    if ((force || !lsGetRaw(LS.PINNED_SPEC, '')) && data.pinnedSpecialtyId && ALLOWED_SPECIALTIES.has(data.pinnedSpecialtyId)) {
      lsSetSilent(LS.PINNED_SPEC, data.pinnedSpecialtyId);
    }
    if ((force || !lsGet(LS.FLUENT_PREFS, null)) && data.fluentPrefs && Object.keys(data.fluentPrefs).length) {
      lsSetSilent(LS.FLUENT_PREFS, data.fluentPrefs);
    }
    if ((force || !lsGet(LS.HW_PREFS, null)) && data.hwPrefs && Object.keys(data.hwPrefs).length) {
      lsSetSilent(LS.HW_PREFS, data.hwPrefs);
    }
    if ((force || !lsGet(LS.NURSE_PROF, null)) && data.nurseProfile && Object.keys(data.nurseProfile).length) {
      lsSetSilent(LS.NURSE_PROF, data.nurseProfile);
    }
    if (force && data.reportDraft && Object.keys(data.reportDraft).length) {
      lsSetSilent(LS.REPORT_DRAFT, data.reportDraft);
    }
    // Backward compatibility: if library doc didn't exist yet, hydrate from settings arrays
    if (!state.cloudLibrary) {
      if ((force || !lsGet(LS.HIS, []).length) && Array.isArray(data.hisCodes) && data.hisCodes.length) lsSetSilent(LS.HIS, data.hisCodes);
      if ((force || !lsGet(LS.CUSTOM_MEDS, []).length) && Array.isArray(data.customMeds) && data.customMeds.length) lsSetSilent(LS.CUSTOM_MEDS, data.customMeds);
      if ((force || !lsGet(LS.DOCTORS, []).length) && Array.isArray(data.doctors) && data.doctors.length) lsSetSilent(LS.DOCTORS, data.doctors);
      if ((force || !lsGet(LS.STAFF, []).length) && Array.isArray(data.staffContacts) && data.staffContacts.length) lsSetSilent(LS.STAFF, data.staffContacts);
      if ((force || !lsGet(LS.EMERG_DIALS, []).length) && Array.isArray(data.emergencyDials) && data.emergencyDials.length) lsSetSilent(LS.EMERG_DIALS, data.emergencyDials);
    }
    emitDomainSynced('settings');
  }

  function hydrateLibraryFromCloud(data, force) {
    if (!data) return;
    if ((force || !lsGet(LS.HIS, []).length) && Array.isArray(data.hisCodes) && data.hisCodes.length) {
      lsSetSilent(LS.HIS, data.hisCodes);
    }
    if ((force || !lsGet(LS.CUSTOM_MEDS, []).length) && Array.isArray(data.customMeds) && data.customMeds.length) {
      lsSetSilent(LS.CUSTOM_MEDS, data.customMeds);
    }
    if ((force || !lsGet(LS.DOCTORS, []).length) && Array.isArray(data.doctors) && data.doctors.length) {
      lsSetSilent(LS.DOCTORS, data.doctors);
    }
    if ((force || !lsGet(LS.STAFF, []).length) && Array.isArray(data.staffContacts) && data.staffContacts.length) {
      lsSetSilent(LS.STAFF, data.staffContacts);
    }
    if ((force || !lsGet(LS.EMERG_DIALS, []).length) && Array.isArray(data.emergencyDials) && data.emergencyDials.length) {
      lsSetSilent(LS.EMERG_DIALS, data.emergencyDials);
    }
    const localProcCustom = lsGet(LS.PROC_CUSTOM, {});
    if ((force || !Object.keys(localProcCustom || {}).length) && data.customProcItems && Object.keys(data.customProcItems).length) {
      lsSetSilent(LS.PROC_CUSTOM, data.customProcItems);
    }
    emitDomainSynced('library');
  }

  function hydrateAiArchiveFromCloud(data, force) {
    if (!data) return;
    const localInterp = lsGet(LS.AI_INTERPRET_HIST, []);
    if (Array.isArray(data.interpretHistory) && data.interpretHistory.length && (force || !localInterp.length)) {
      lsSetSilent(LS.AI_INTERPRET_HIST, data.interpretHistory);
    }
    const localChat = lsGet(LS.AI_CHAT_HIST, []);
    if (Array.isArray(data.chatHistory) && data.chatHistory.length && (force || !localChat.length)) {
      lsSetSilent(LS.AI_CHAT_HIST, data.chatHistory);
    }
    const localPref = lsGet(LS.AI_CHAT_PREF, null);
    if (data.chatPrefs && Object.keys(data.chatPrefs).length && (force || !localPref)) {
      lsSetSilent(LS.AI_CHAT_PREF, data.chatPrefs);
    }
    emitDomainSynced('aiArchive');
  }

  function hydrateClinicalToolsFromCloud(data, force) {
    if (!data) return;
    if (Array.isArray(data.code99History) && data.code99History.length && (force || !lsGet(LS.CODE99_HIST, []).length)) {
      lsSetSilent(LS.CODE99_HIST, data.code99History);
    }
    if (data.procCheckedState && Object.keys(data.procCheckedState).length && (force || !Object.keys(lsGet(LS.PROC_STATE, {}) || {}).length)) {
      lsSetSilent(LS.PROC_STATE, data.procCheckedState);
    }
    if (Array.isArray(data.pendingProcs) && data.pendingProcs.length && (force || !lsGet(LS.PROCS, []).length)) {
      lsSetSilent(LS.PROCS, data.pendingProcs);
    }
    if (Array.isArray(data.attachedCalcs) && data.attachedCalcs.length && (force || !lsGet(LS.ATTACHED, []).length)) {
      lsSetSilent(LS.ATTACHED, data.attachedCalcs);
    }
    if (Array.isArray(data.ccuBeds) && data.ccuBeds.length && (force || !lsGet(LS.CCU_BEDS, []).length)) {
      lsSetSilent(LS.CCU_BEDS, data.ccuBeds);
    }
    if (data.studio3dStates && typeof data.studio3dStates === 'object') {
      Object.keys(data.studio3dStates).forEach((k) => {
        const val = data.studio3dStates[k];
        if (!val || typeof val !== 'object') return;
        const targetKey = k === 'cardio_heart' ? 'cardio_heart3d_state' : (k + '_spec3d_state');
        if (force || !lsGet(targetKey, null)) {
          lsSetSilent(targetKey, val);
        }
      });
    }
    emitDomainSynced('clinicalTools');
  }

  function hydrateSpecialtiesFromCloud(map, force) {
    if (!map || !window.V46Specialties || typeof window.V46Specialties.importSpecialtySnapshot !== 'function') return;
    const prev = isApplyingRemote;
    isApplyingRemote = true;
    try {
      Object.keys(map).forEach((specId) => {
        const cloudSnap = map[specId];
        if (!cloudSnap) return;
        const localSnap = window.V46Specialties.exportSpecialtySnapshot(specId);
        if (force || !localSnap || !localSnap.hasCustomData) {
          window.V46Specialties.importSpecialtySnapshot(specId, cloudSnap);
          emitDomainSynced('specialty', specId);
        }
      });
    } finally {
      isApplyingRemote = prev;
    }
  }

  function hydrateAccreditationFromCloud(data, force) {
    if (!data) return;
    const local = lsGet(LS.ACCRED_STATE, null);
    if (!force && local && Object.keys(local.checklistStatus || {}).length > 0) return;
    lsSetSilent(LS.ACCRED_STATE, {
      activeLevel: data.activeLevel || 'all',
      checklistStatus: data.checklistStatus || {},
      checklistNotes: data.checklistNotes || {},
      weakQuestionIds: Array.isArray(data.weakQuestionIds) ? data.weakQuestionIds : [],
      bookmarkedPolicyIds: Array.isArray(data.bookmarkedPolicyIds) ? data.bookmarkedPolicyIds : [],
      simStats: data.simStats || {},
      lastAuditDate: data.lastAuditDate || ''
    });
    if (window.V44Accreditation && typeof window.V44Accreditation.refresh === 'function') {
      try { window.V44Accreditation.refresh(); } catch (e) {}
    }
    emitDomainSynced('accreditation');
  }

  function hydrateCustomPoliciesFromCloud(list, force) {
    if (!Array.isArray(list) || !list.length) return;
    const local = lsGet(LS.CUSTOM_POLICIES, []);
    if (!force && Array.isArray(local) && local.length >= list.length) return;
    const mapped = list.map((p) => ({
      id: p.policyId || p.id,
      code: p.code || 'CUSTOM',
      titleFa: p.titleFa || '',
      axisId: p.axisId || 'clinical_care',
      levels: Array.isArray(p.levels) && p.levels.length ? p.levels : ['internal'],
      keywords: Array.isArray(p.keywords) ? p.keywords : [],
      oneLiner: p.oneLiner || '',
      threeActions: Array.isArray(p.threeActions) ? p.threeActions : [],
      evidenceChecked: p.evidenceChecked || '',
      fullProtocol: p.fullProtocol || ''
    }));
    lsSetSilent(LS.CUSTOM_POLICIES, mapped);
    if (window.V44Accreditation && typeof window.V44Accreditation.refresh === 'function') {
      try { window.V44Accreditation.refresh(); } catch (e) {}
    }
  }

  // --------------------------------------------------------------------------
  // Outbound Local -> Firestore Sync Writers (Strictly Schema-Validated)
  // --------------------------------------------------------------------------
  async function writeSingletonDoc(subpathParts, cachedDoc, buildPayload, domainKey) {
    const uid = state.user.uid;
    const fb = state.fb;
    const ref = fb.doc(state.db, 'users', uid, ...subpathParts);
    const fullPath = 'users/' + uid + '/' + subpathParts.join('/');

    const coreData = buildPayload(uid);
    const hash = quickHash(coreData);
    if (syncedHashes[domainKey] === hash) return false;

    try {
      let existingCreatedAt = cachedDoc && cachedDoc.createdAt ? cachedDoc.createdAt : null;
      if (!existingCreatedAt) {
        const snap = await fb.getDoc(ref);
        if (snap.exists() && snap.data() && snap.data().createdAt) {
          existingCreatedAt = snap.data().createdAt;
        }
      }
      const payload = {
        ...coreData,
        createdAt: existingCreatedAt || fb.serverTimestamp(),
        updatedAt: fb.serverTimestamp()
      };
      await fb.setDoc(ref, payload);
      syncedHashes[domainKey] = hash;
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, fullPath);
      return false;
    }
  }

  async function syncSettingsToCloud() {
    return writeSingletonDoc(['private', 'settings'], state.cloudSettings, (uid) => {
      const rawTheme = lsGetRaw(LS.THEME_V41, 'clinical-night');
      const theme = ALLOWED_THEMES.has(rawTheme) ? rawTheme : 'clinical-night';
      const fontScale = toNum(mapScaleToNum(lsGetRaw(LS.SCALE, 'md')), 0.8, 1.5, 1.0);
      const motionMode = mapMotionToCloud(lsGetRaw(LS.MOTION, 'lively'));
      const activeRaw = lsGetRaw(LS.ACTIVE_SPEC, 'cardio');
      const pinnedRaw = lsGetRaw(LS.PINNED_SPEC, '');

      const nurseProfRaw = lsGet(LS.NURSE_PROF, {});
      const draftRaw = lsGet(LS.REPORT_DRAFT, {});

      return {
        uid,
        theme,
        fontScale,
        motionMode,
        activeSpecialtyId: ALLOWED_SPECIALTIES.has(activeRaw) ? activeRaw : 'cardio',
        pinnedSpecialtyId: ALLOWED_SPECIALTIES.has(pinnedRaw) ? pinnedRaw : '',
        hisCodes: sanitizeMapList(lsGet(LS.HIS, []), 150, 8, 180),
        customMeds: sanitizeMapList(lsGet(LS.CUSTOM_MEDS, []), 120, 10, 220),
        doctors: sanitizeMapList(lsGet(LS.DOCTORS, []), 100, 8, 160),
        emergencyDials: sanitizeMapList(lsGet(LS.EMERG_DIALS, []), 50, 6, 140),
        staffContacts: sanitizeMapList(lsGet(LS.STAFF, []), 100, 8, 160),
        fluentPrefs: sanitizeFlatMap(lsGet(LS.FLUENT_PREFS, {}), 25, 120),
        hwPrefs: sanitizeFlatMap(lsGet(LS.HW_PREFS, {}), 30, 120),
        nurseProfile: sanitizeFlatMap(nurseProfRaw, 25, 160),
        reportDraft: sanitizeFlatMap(draftRaw, 80, 500)
      };
    }, 'settings');
  }

  async function syncLibraryToCloud() {
    return writeSingletonDoc(['private', 'library'], state.cloudLibrary, (uid) => {
      const customProcRaw = lsGet(LS.PROC_CUSTOM, {});
      const safeProcItems = sanitizeSafeTree(customProcRaw && typeof customProcRaw === 'object' ? customProcRaw : {}, 80, 400, 0);
      return {
        uid,
        hisCodes: sanitizeMapList(lsGet(LS.HIS, []), 150, 8, 180),
        customMeds: sanitizeMapList(lsGet(LS.CUSTOM_MEDS, []), 120, 10, 220),
        doctors: sanitizeMapList(lsGet(LS.DOCTORS, []), 100, 8, 160),
        staffContacts: sanitizeMapList(lsGet(LS.STAFF, []), 100, 8, 160),
        emergencyDials: sanitizeMapList(lsGet(LS.EMERG_DIALS, []), 50, 6, 140),
        customProcItems: (safeProcItems && typeof safeProcItems === 'object' && !Array.isArray(safeProcItems)) ? safeProcItems : {}
      };
    }, 'library');
  }

  async function syncAiArchiveToCloud() {
    return writeSingletonDoc(['private', 'aiArchive'], state.cloudAiArchive, (uid) => {
      const interp = sanitizeInterpretHistory(lsGet(LS.AI_INTERPRET_HIST, []));
      const chat = sanitizeChatHistory(lsGet(LS.AI_CHAT_HIST, []));
      const chatPrefs = sanitizeFlatMap(lsGet(LS.AI_CHAT_PREF, {}), 30, 200);
      return {
        uid,
        interpretHistory: interp,
        chatHistory: chat,
        chatPrefs
      };
    }, 'aiArchive');
  }

  async function syncClinicalToolsToCloud() {
    return writeSingletonDoc(['private', 'clinicalTools'], state.cloudClinicalTools, (uid) => {
      const procStateRaw = lsGet(LS.PROC_STATE, {});
      return {
        uid,
        code99History: sanitizeCode99History(lsGet(LS.CODE99_HIST, [])),
        procCheckedState: sanitizeFlatMap(procStateRaw, 120, 120),
        pendingProcs: sanitizeMapList(lsGet(LS.PROCS, []), 30, 10, 240),
        attachedCalcs: sanitizeMapList(lsGet(LS.ATTACHED, []), 30, 10, 240),
        ccuBeds: sanitizeMapList(lsGet(LS.CCU_BEDS, []), 30, 14, 240),
        studio3dStates: collectStudio3DStates()
      };
    }, 'clinicalTools');
  }

  async function syncSingleSpecialtyToCloud(specId) {
    if (!ALLOWED_SPECIALTIES.has(specId)) return false;
    if (!window.V46Specialties || typeof window.V46Specialties.exportSpecialtySnapshot !== 'function') return false;
    const snap = window.V46Specialties.exportSpecialtySnapshot(specId);
    if (!snap || !snap.hasCustomData) return false;

    const uid = state.user.uid;
    const fb = state.fb;
    const ref = fb.doc(state.db, 'users', uid, 'specialtyStates', specId);
    const path = 'users/' + uid + '/specialtyStates/' + specId;

    const safeWorkspace = sanitizeSafeTree(snap.workspaceData || {}, 60, 1600, 0);
    const core = {
      uid,
      specialtyId: specId,
      bedCount: toNum(snap.bedCount, 1, 30, 6),
      wardBeds: sanitizeMapList(snap.wardBeds || [], 30, 14, 300),
      handoverNote: clip(snap.handoverNote || '', 4000),
      shiftTasks: sanitizeShiftTasks(snap.shiftTasks || []),
      workspaceData: (safeWorkspace && typeof safeWorkspace === 'object' && !Array.isArray(safeWorkspace)) ? safeWorkspace : {}
    };

    const hashKey = 'spec:' + specId;
    const hash = quickHash(core);
    if (syncedHashes[hashKey] === hash) return false;

    try {
      const cached = state.cloudSpecialtyStates[specId];
      let existingCreatedAt = cached && cached.createdAt ? cached.createdAt : null;
      if (!existingCreatedAt) {
        const cur = await fb.getDoc(ref);
        if (cur.exists() && cur.data() && cur.data().createdAt) {
          existingCreatedAt = cur.data().createdAt;
        }
      }
      await fb.setDoc(ref, {
        ...core,
        createdAt: existingCreatedAt || fb.serverTimestamp(),
        updatedAt: fb.serverTimestamp()
      });
      syncedHashes[hashKey] = hash;
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function syncSpecialtyStatesToCloud(targetIds) {
    const ids = Array.isArray(targetIds) && targetIds.length
      ? targetIds
      : SPECIALTY_LIST.map((s) => s.id);
    let synced = 0;
    for (const id of ids) {
      if (await syncSingleSpecialtyToCloud(id)) synced++;
    }
    return synced;
  }

  async function syncReportsToCloud() {
    const uid = state.user.uid;
    const fb = state.fb;
    const localReports = lsGet(LS.REPORTS, []);
    if (!Array.isArray(localReports) || !localReports.length) return 0;

    const existingMap = new Map(state.cloudReports.map((r) => [r.reportId || r.id, r]));
    let synced = 0;
    for (let i = 0; i < Math.min(localReports.length, 30); i++) {
      const item = localReports[i];
      if (!item || typeof item !== 'object') continue;
      const reportId = sanitizeId(item.id || ('rep_' + (item.timestamp || i)), 'rep');
      const core = {
        uid,
        reportId,
        patientName: clip(item.patientName || item.name || 'بیمار بدون نام', 140),
        bedNo: clip(item.bedNo || item.bed || '', 40),
        shiftType: clip(item.shift || item.shiftType || 'شیفت', 40),
        jalaliDate: clip(item.date || item.jalaliDate || getJalaliNow(false), 40) || getJalaliNow(false),
        diagnosis: clip(item.diagnosis || item.dx || '', 240),
        narrative: clip(item.text || item.narrative || item.report || '', 12000),
        vitals: sanitizeFlatMap(item.vitals || {}, 14, 60),
        scores: sanitizeFlatMap(item.scores || {}, 14, 60),
        ivStatus: clip(item.ivStatus || '', 240),
        procedures: sanitizeStringList(item.procedures || [], 20, 120)
      };
      const hk = 'rep:' + reportId;
      const h = quickHash(core);
      if (syncedHashes[hk] === h) continue;

      const ref = fb.doc(state.db, 'users', uid, 'reports', reportId);
      const prev = existingMap.get(reportId);
      try {
        await fb.setDoc(ref, {
          ...core,
          createdAt: prev && prev.createdAt ? prev.createdAt : fb.serverTimestamp(),
          updatedAt: fb.serverTimestamp()
        });
        syncedHashes[hk] = h;
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'users/' + uid + '/reports/' + reportId);
      }
    }
    return synced;
  }

  async function syncChartsToCloud() {
    const uid = state.user.uid;
    const fb = state.fb;
    const lib = lsGet(LS.CHARTS_LIB, []);
    const active = lsGet(LS.CHART_ACTIVE, null);
    const list = Array.isArray(lib) ? lib.slice(0, 25) : [];
    if (active && typeof active === 'object' && (active.patientName || active.kardexText || active.shiftNotes)) {
      const existsInLib = list.some((c) => c && c.id && active.id && c.id === active.id);
      if (!existsInLib) list.unshift({ ...active, id: active.id || 'active_chart' });
    }
    if (!list.length) return 0;

    const existingMap = new Map(state.cloudCharts.map((c) => [c.chartId || c.id, c]));
    let synced = 0;
    for (let i = 0; i < Math.min(list.length, 25); i++) {
      const ch = list[i];
      if (!ch || typeof ch !== 'object') continue;
      const chartId = sanitizeId(ch.id || ('ch_' + i), 'ch');
      const core = {
        uid,
        chartId,
        patientName: clip(ch.patientName || ch.name || 'پرونده بیمار', 140),
        bedNo: clip(ch.bedNo || ch.bed || '', 40),
        jalaliDate: clip(ch.jalaliDate || ch.date || getJalaliNow(false), 40) || getJalaliNow(false),
        kardexText: clip(ch.kardexText || ch.kardex || '', 6000),
        admissionNotes: clip(ch.admissionNotes || ch.admNotes || '', 8000),
        shiftNotes: clip(ch.shiftNotes || ch.notes || '', 12000),
        nurseName: clip(ch.nurseName || getDisplayName(), 120),
        pendingProcs: sanitizeMapList(ch.pendingProcs || [], 20, 8, 180),
        attachedCalcs: sanitizeMapList(ch.attachedCalcs || [], 20, 8, 180)
      };
      const hk = 'ch:' + chartId;
      const h = quickHash(core);
      if (syncedHashes[hk] === h) continue;

      const ref = fb.doc(state.db, 'users', uid, 'charts', chartId);
      const prev = existingMap.get(chartId);
      try {
        await fb.setDoc(ref, {
          ...core,
          createdAt: prev && prev.createdAt ? prev.createdAt : fb.serverTimestamp(),
          updatedAt: fb.serverTimestamp()
        });
        syncedHashes[hk] = h;
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'users/' + uid + '/charts/' + chartId);
      }
    }
    return synced;
  }

  async function syncErrorsToCloud() {
    const uid = state.user.uid;
    const fb = state.fb;
    const feed = lsGet(LS.ERR_FEED, []);
    if (!Array.isArray(feed) || !feed.length) return 0;

    const existingMap = new Map(state.cloudErrors.map((e) => [e.errorId || e.id, e]));
    let synced = 0;
    for (let i = 0; i < Math.min(feed.length, 30); i++) {
      const it = feed[i];
      if (!it || typeof it !== 'object') continue;
      const errorId = sanitizeId(it.id || ('err_' + i), 'err');
      const prev = existingMap.get(errorId);
      if (prev && prev.status === 'closed') continue; // Terminal lock respected

      const statusRaw = String(it.status || 'recorded').toLowerCase();
      const status = prev ? (ALLOWED_ERR_STATUS.has(statusRaw) ? statusRaw : 'recorded') : 'recorded';
      const core = {
        uid,
        errorId,
        jalaliDate: prev && prev.jalaliDate ? prev.jalaliDate : (clip(it.date || it.jalaliDate || getJalaliNow(false), 40) || getJalaliNow(false)),
        shiftType: clip(it.shift || it.shiftType || '', 40),
        wardName: clip(it.ward || it.wardName || 'بخش بالینی', 120),
        category: clip(it.category || it.type || 'خطای بالینی', 160) || 'خطای بالینی',
        nccMerp: clip(it.nccMerp || it.severity || 'C', 16) || 'C',
        neverEvent: Boolean(it.neverEvent),
        ipsgGoal: clip(it.ipsgGoal || it.ipsg || '', 160),
        summary: clip(it.summary || it.description || it.desc || 'گزارش ثبت‌شده', 4000) || 'گزارش ثبت‌شده',
        correctiveAction: clip(it.correctiveAction || it.action || '', 3000),
        status
      };
      const hk = 'err:' + errorId;
      const h = quickHash(core);
      if (syncedHashes[hk] === h) continue;

      const ref = fb.doc(state.db, 'users', uid, 'errors', errorId);
      try {
        await fb.setDoc(ref, {
          ...core,
          createdAt: prev && prev.createdAt ? prev.createdAt : fb.serverTimestamp(),
          updatedAt: fb.serverTimestamp()
        });
        syncedHashes[hk] = h;
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, 'users/' + uid + '/errors/' + errorId);
      }
    }
    return synced;
  }

  async function syncAccreditationStateToCloud() {
    const raw = lsGet(LS.ACCRED_STATE, null);
    if (!raw || typeof raw !== 'object') return false;
    return writeSingletonDoc(['accreditation', 'state'], state.cloudAccreditation, (uid) => {
      const level = ALLOWED_ACCRED_LEVELS.has(raw.activeLevel) ? raw.activeLevel : 'all';
      const stMap = sanitizeFlatMap(raw.checklistStatus || {}, 160, 24);
      const total = Object.keys(stMap).length;
      const done = Object.values(stMap).filter((v) => v === 'done' || v === 'pass' || v === true).length;
      const pct = total ? Math.round((done / total) * 100) : 0;
      return {
        uid,
        activeLevel: level,
        checklistStatus: stMap,
        checklistNotes: sanitizeFlatMap(raw.checklistNotes || {}, 120, 400),
        weakQuestionIds: sanitizeStringList(raw.weakQuestionIds || [], 80, 64),
        bookmarkedPolicyIds: sanitizeStringList(raw.bookmarkedPolicyIds || [], 120, 64),
        simStats: sanitizeFlatMap(raw.simStats || {}, 24, 60),
        lastAuditDate: clip(raw.lastAuditDate || getJalaliNow(false), 40),
        readinessPct: toNum(raw.readinessPct != null ? raw.readinessPct : pct, 0, 100, 0)
      };
    }, 'accreditation');
  }

  async function upsertCustomPolicyToCloud(policy) {
    if (!state.user || !state.db || !state.fb || !policy) return false;
    const uid = state.user.uid;
    const fb = state.fb;
    const policyId = sanitizeId(policy.id || policy.policyId, 'pol');
    const path = 'users/' + uid + '/customPolicies/' + policyId;
    const ref = fb.doc(state.db, 'users', uid, 'customPolicies', policyId);

    const levels = sanitizeStringList(policy.levels || ['internal'], 3, 24)
      .filter((l) => l === 'internal' || l === 'provincial' || l === 'national');
    const prev = state.cloudCustomPolicies.find((p) => (p.policyId || p.id) === policyId);

    const payload = {
      uid,
      policyId,
      code: clip(policy.code || 'CUSTOM', 40) || 'CUSTOM',
      titleFa: clip(policy.titleFa || 'خط‌مشی اختصاصی', 200),
      axisId: ALLOWED_ACCRED_AXES.has(policy.axisId) ? policy.axisId : 'clinical_care',
      levels: levels.length ? levels : ['internal'],
      keywords: sanitizeStringList(policy.keywords || [], 20, 40),
      oneLiner: clip(policy.oneLiner || policy.titleFa || 'خلاصه پروتکل', 600),
      threeActions: sanitizeStringList(policy.threeActions || [], 6, 200),
      evidenceChecked: clip(policy.evidenceChecked || '', 500),
      fullProtocol: clip(policy.fullProtocol || '', 4000),
      createdAt: prev && prev.createdAt ? prev.createdAt : fb.serverTimestamp(),
      updatedAt: fb.serverTimestamp()
    };
    if (payload.titleFa.length < 2) payload.titleFa = 'خط‌مشی اختصاصی';
    if (payload.oneLiner.length < 2) payload.oneLiner = payload.titleFa;

    try {
      await fb.setDoc(ref, payload);
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function deleteCustomPolicyFromCloud(policyId) {
    if (!state.user || !state.db || !state.fb || !policyId) return false;
    const uid = state.user.uid;
    const cleanId = sanitizeId(policyId, 'pol');
    const path = 'users/' + uid + '/customPolicies/' + cleanId;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'users', uid, 'customPolicies', cleanId));
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
      return false;
    }
  }

  async function syncCustomPoliciesToCloud() {
    const localPols = lsGet(LS.CUSTOM_POLICIES, []);
    if (!Array.isArray(localPols) || !localPols.length) return 0;
    let count = 0;
    for (let i = 0; i < Math.min(localPols.length, 40); i++) {
      const p = localPols[i];
      if (!p) continue;
      const hk = 'pol:' + (p.id || i);
      const h = quickHash(p);
      if (syncedHashes[hk] === h) continue;
      if (await upsertCustomPolicyToCloud(p)) {
        syncedHashes[hk] = h;
        count++;
      }
    }
    return count;
  }

  // --------------------------------------------------------------------------
  // Dirty-Domain Flush Engine & Full Vault Sync / Restore
  // --------------------------------------------------------------------------
  function markSyncDone() {
    state.lastSyncAt = getJalaliNow(true);
    lsSetSilent(LS.CLOUD_META, { lastSyncAt: state.lastSyncAt, uid: state.user ? state.user.uid : '' });
  }

  async function flushDirtyDomains() {
    if (!state.user || !state.db || !state.fb || state.syncing) return;
    if (!dirtyDomains.size && !dirtySpecialties.size) return;
    if (window.V52Billing && typeof window.V52Billing.canUseSilent === 'function' && !window.V52Billing.canUseSilent('cloud_vault_sync')) {
      return;
    }

    const domains = Array.from(dirtyDomains);
    const specs = Array.from(dirtySpecialties);
    dirtyDomains.clear();
    dirtySpecialties.clear();

    state.syncing = true;
    renderHeaderButton();
    try {
      const tasks = [];
      if (domains.includes('settings')) tasks.push(syncSettingsToCloud());
      if (domains.includes('library')) tasks.push(syncLibraryToCloud());
      if (domains.includes('aiArchive')) tasks.push(syncAiArchiveToCloud());
      if (domains.includes('clinicalTools')) tasks.push(syncClinicalToolsToCloud());
      if (domains.includes('reports')) tasks.push(syncReportsToCloud());
      if (domains.includes('charts')) tasks.push(syncChartsToCloud());
      if (domains.includes('errors')) tasks.push(syncErrorsToCloud());
      if (domains.includes('accreditation')) {
        tasks.push(syncAccreditationStateToCloud());
        tasks.push(syncCustomPoliciesToCloud());
      }
      if (specs.length) tasks.push(syncSpecialtyStatesToCloud(specs));

      await Promise.allSettled(tasks);
      markSyncDone();
    } finally {
      state.syncing = false;
      renderAllViews();
    }
  }

  async function syncAllPersonalVault(silent) {
    if (!state.user || !state.db || !state.fb) {
      if (!silent) toast('ابتدا با حساب گوگل وارد فضای ابری شوید.');
      return false;
    }
    if (window.V52Billing) {
      if (silent && typeof window.V52Billing.canUseSilent === 'function' && !window.V52Billing.canUseSilent('cloud_vault_sync')) {
        return false;
      }
      if (!silent && typeof window.V52Billing.requireFeature === 'function' && !window.V52Billing.requireFeature('cloud_vault_sync')) {
        return false;
      }
    }
    if (state.syncing) return false;
    state.syncing = true;
    state.lastError = '';
    renderAllViews();

    try {
      await Promise.allSettled([
        syncSettingsToCloud(),
        syncLibraryToCloud(),
        syncAiArchiveToCloud(),
        syncClinicalToolsToCloud(),
        syncReportsToCloud(),
        syncChartsToCloud(),
        syncErrorsToCloud(),
        syncAccreditationStateToCloud(),
        syncCustomPoliciesToCloud(),
        syncSpecialtyStatesToCloud()
      ]);
      dirtyDomains.clear();
      dirtySpecialties.clear();
      markSyncDone();
      if (!silent) toast('همگام‌سازی کامل خزانه شخصی (۱۳ بخش و تمام ابزارها) با موفقیت انجام شد.');
      return true;
    } finally {
      state.syncing = false;
      renderAllViews();
    }
  }

  function restoreFullVaultToDevice() {
    if (!state.user) {
      toast('ابتدا وارد حساب گوگل شوید.');
      return;
    }
    hydrateSettingsIfEmpty(state.cloudSettings, true);
    hydrateLibraryFromCloud(state.cloudLibrary, true);
    hydrateAiArchiveFromCloud(state.cloudAiArchive, true);
    hydrateClinicalToolsFromCloud(state.cloudClinicalTools, true);
    hydrateSpecialtiesFromCloud(state.cloudSpecialtyStates, true);
    hydrateAccreditationFromCloud(state.cloudAccreditation, true);
    hydrateCustomPoliciesFromCloud(state.cloudCustomPolicies, true);

    // Merge reports, charts, errors into local storage cleanly
    if (state.cloudReports.length) {
      const localReps = lsGet(LS.REPORTS, []);
      const merged = new Map();
      (Array.isArray(localReps) ? localReps : []).forEach((r) => {
        if (r && r.id) merged.set(String(r.id), r);
      });
      state.cloudReports.forEach((r) => {
        const id = r.reportId || r.id;
        merged.set(id, {
          id,
          patientName: r.patientName || '',
          bedNo: r.bedNo || '',
          shift: r.shiftType || '',
          date: r.jalaliDate || '',
          diagnosis: r.diagnosis || '',
          text: r.narrative || '',
          vitals: r.vitals || {},
          scores: r.scores || {},
          ivStatus: r.ivStatus || '',
          procedures: r.procedures || []
        });
      });
      lsSetSilent(LS.REPORTS, Array.from(merged.values()).slice(0, 60));
    }

    if (state.cloudCharts.length) {
      const mapped = state.cloudCharts.map((c) => ({
        id: c.chartId || c.id,
        patientName: c.patientName || '',
        bedNo: c.bedNo || '',
        jalaliDate: c.jalaliDate || '',
        kardexText: c.kardexText || '',
        admissionNotes: c.admissionNotes || '',
        shiftNotes: c.shiftNotes || '',
        nurseName: c.nurseName || '',
        pendingProcs: c.pendingProcs || [],
        attachedCalcs: c.attachedCalcs || []
      }));
      lsSetSilent(LS.CHARTS_LIB, mapped.slice(0, 40));
    }

    if (state.cloudErrors.length) {
      const mappedErr = state.cloudErrors.map((e) => ({
        id: e.errorId || e.id,
        date: e.jalaliDate || '',
        shift: e.shiftType || '',
        ward: e.wardName || '',
        category: e.category || '',
        nccMerp: e.nccMerp || 'C',
        neverEvent: Boolean(e.neverEvent),
        ipsgGoal: e.ipsgGoal || '',
        summary: e.summary || '',
        correctiveAction: e.correctiveAction || '',
        status: e.status || 'recorded'
      }));
      lsSetSilent(LS.ERR_FEED, mappedErr.slice(0, 50));
    }

    if (window.V41 && typeof window.V41.refreshHome === 'function') {
      try { window.V41.refreshHome(); } catch (e) {}
    }
    toast('بازیابی کامل خزانه ابری روی این دستگاه انجام شد.');
    renderAllViews();
  }

  // --------------------------------------------------------------------------
  // Silent Storage Sync Bus (O(1) Key Classifier + 3s Debounced Dirty Queue)
  // --------------------------------------------------------------------------
  function classifyStorageKey(key) {
    if (!key || typeof key !== 'string' || BLOCKED_KEYS.has(key)) return null;
    if (/^V11_OFFLINE_|^__v9t__/.test(key)) return null;

    if (
      key === LS.THEME_V41 || key === LS.THEME_V12 || key === LS.SCALE ||
      key === LS.MOTION || key === LS.ACTIVE_SPEC || key === LS.PINNED_SPEC ||
      key === LS.FLUENT_PREFS || key === LS.HW_PREFS || key === LS.NURSE_PROF ||
      key === LS.REPORT_DRAFT
    ) {
      return { domain: 'settings' };
    }

    if (
      key === LS.HIS || key === LS.CUSTOM_MEDS || key === LS.DOCTORS ||
      key === LS.STAFF || key === LS.EMERG_DIALS || key === LS.PROC_CUSTOM
    ) {
      return { domain: 'library' };
    }

    if (key === LS.AI_INTERPRET_HIST || key === LS.AI_CHAT_HIST || key === LS.AI_CHAT_PREF) {
      return { domain: 'aiArchive' };
    }

    if (
      key === LS.CODE99_HIST || key === LS.PROC_STATE || key === LS.PROCS ||
      key === LS.ATTACHED || key === LS.CCU_BEDS || /_spec3d_state$|_heart3d_state$|V42_HEART3D_STATE/.test(key)
    ) {
      return { domain: 'clinicalTools' };
    }

    if (key === LS.REPORTS) return { domain: 'reports' };
    if (key === LS.CHARTS_LIB || key === LS.CHART_ACTIVE) return { domain: 'charts' };
    if (key === LS.ERR_FEED) return { domain: 'errors' };
    if (key === LS.ACCRED_STATE || key === LS.CUSTOM_POLICIES) return { domain: 'accreditation' };
    if (key === LS.BEDS) return { domain: 'specialty', specId: 'cardio' };

    const underscoreIdx = key.indexOf('_');
    if (underscoreIdx > 1 && underscoreIdx <= 12) {
      const prefix = key.slice(0, underscoreIdx);
      if (ALLOWED_SPECIALTIES.has(prefix)) {
        return { domain: 'specialty', specId: prefix };
      }
    }
    return null;
  }

  function scheduleFlush(delayMs) {
    if (!state.user) return;
    if (flushTimer) clearTimeout(flushTimer);
    flushTimer = setTimeout(() => {
      flushTimer = null;
      flushDirtyDomains();
    }, typeof delayMs === 'number' ? delayMs : 3000);
  }

  function notifyLocalChange(key) {
    if (isApplyingRemote || !state.user) return;
    const hit = classifyStorageKey(key);
    if (!hit) return;
    if (hit.domain === 'specialty' && hit.specId) {
      dirtySpecialties.add(hit.specId);
      // Also capture 3D studio state if it was a spec3d key
      if (/_spec3d_state$/.test(key)) dirtyDomains.add('clinicalTools');
    } else {
      dirtyDomains.add(hit.domain);
    }
    scheduleFlush(3000);
  }

  function scheduleAutoSync(domainHint) {
    if (isApplyingRemote || !state.user) return;
    if (typeof domainHint === 'string' && domainHint) {
      if (ALLOWED_SPECIALTIES.has(domainHint)) dirtySpecialties.add(domainHint);
      else dirtyDomains.add(domainHint);
    } else {
      dirtyDomains.add('settings');
      dirtyDomains.add('library');
      dirtyDomains.add('clinicalTools');
      const activeSp = lsGetRaw(LS.ACTIVE_SPEC, 'cardio');
      if (ALLOWED_SPECIALTIES.has(activeSp)) dirtySpecialties.add(activeSp);
    }
    scheduleFlush(3000);
  }

  function installStorageSyncBus() {
    // 1. Intercept all direct localStorage writes across all 13 specialties & modules
    try {
      const proto = window.Storage && window.Storage.prototype;
      if (proto && typeof proto.setItem === 'function' && !proto.setItem._v51CloudBus) {
        const origSet = proto.setItem;
        const wrappedSet = function (key, value) {
          const res = origSet.call(this, key, value);
          if (this === window.localStorage && !isApplyingRemote && state.user) {
            notifyLocalChange(key);
          }
          return res;
        };
        wrappedSet._v51CloudBus = true;
        proto.setItem = wrappedSet;
      }
      if (proto && typeof proto.removeItem === 'function' && !proto.removeItem._v51CloudBus) {
        const origRemove = proto.removeItem;
        const wrappedRemove = function (key) {
          const res = origRemove.call(this, key);
          if (this === window.localStorage && !isApplyingRemote && state.user) {
            notifyLocalChange(key);
          }
          return res;
        };
        wrappedRemove._v51CloudBus = true;
        proto.removeItem = wrappedRemove;
      }
    } catch (e) {}

    // 2. Cross-tab storage listener (e.g., hospital-error-reporter.html)
    window.addEventListener('storage', (ev) => {
      if (ev && ev.key && state.user) notifyLocalChange(ev.key);
    });

    // 3. Online/Offline & Tab Hide Flush
    window.addEventListener('online', () => {
      state.online = true;
      state.cloudReachable = true;
      state.lastError = '';
      renderAllViews();
      if (!state.sdkReady) {
        bootFirebase();
      } else {
        if (state.db && state.fb && typeof state.fb.enableNetwork === 'function') {
          state.fb.enableNetwork(state.db).catch(() => {});
        }
        if (state.user) {
          connectionProbedForUid = '';
          testConnection(state.user.uid);
          toast('اتصال اینترنت برقرار شد؛ همگام‌سازی خودکار فضای ابری فعال شد.');
          scheduleFlush(600);
        }
      }
    });

    window.addEventListener('offline', () => {
      state.online = false;
      state.cloudReachable = false;
      state.lastError = '';
      if (state.db && state.fb && typeof state.fb.disableNetwork === 'function') {
        state.fb.disableNetwork(state.db).catch(() => {});
      }
      renderAllViews();
    });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden' && state.user && (dirtyDomains.size || dirtySpecialties.size)) {
        flushDirtyDomains();
      }
    });
  }

  // --------------------------------------------------------------------------
  // Coverage Metrics Computation (Honest Live Counts — Zero Fake Telemetry)
  // --------------------------------------------------------------------------
  function getCoverageSummary() {
    const localLibCount =
      (lsGet(LS.HIS, []) || []).length +
      (lsGet(LS.CUSTOM_MEDS, []) || []).length +
      (lsGet(LS.DOCTORS, []) || []).length +
      (lsGet(LS.STAFF, []) || []).length +
      (lsGet(LS.EMERG_DIALS, []) || []).length;

    const cloudLibCount = state.cloudLibrary
      ? ((state.cloudLibrary.hisCodes || []).length +
         (state.cloudLibrary.customMeds || []).length +
         (state.cloudLibrary.doctors || []).length +
         (state.cloudLibrary.staffContacts || []).length +
         (state.cloudLibrary.emergencyDials || []).length)
      : 0;

    const aiInterpCount = state.cloudAiArchive ? (state.cloudAiArchive.interpretHistory || []).length : (lsGet(LS.AI_INTERPRET_HIST, []) || []).length;
    const aiChatCount = state.cloudAiArchive ? (state.cloudAiArchive.chatHistory || []).length : (lsGet(LS.AI_CHAT_HIST, []) || []).length;
    const code99Count = state.cloudClinicalTools ? (state.cloudClinicalTools.code99History || []).length : (lsGet(LS.CODE99_HIST, []) || []).length;
    const studios3dCount = state.cloudClinicalTools
      ? Object.keys(state.cloudClinicalTools.studio3dStates || {}).length
      : Object.keys(collectStudio3DStates()).length;
    const syncedSpecsCount = Object.keys(state.cloudSpecialtyStates || {}).length;

    return {
      reportsCount: state.cloudReports.length,
      chartsCount: state.cloudCharts.length,
      errorsCount: state.cloudErrors.length,
      policiesCount: state.cloudCustomPolicies.length,
      syncedSpecsCount,
      aiInterpCount,
      aiChatCount,
      code99Count,
      studios3dCount,
      libraryCount: Math.max(cloudLibCount, localLibCount),
      hasSettings: Boolean(state.cloudSettings),
      hasAccred: Boolean(state.cloudAccreditation)
    };
  }

  // --------------------------------------------------------------------------
  // UI Icons & Status Metadata
  // --------------------------------------------------------------------------
  const ICONS = {
    cloud: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M17.5 19H9a5 5 0 1 1 .9-9.9A6 6 0 0 1 21 12a4 4 0 0 1-3.5 7z"/></svg></span>',
    sync: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg></span>',
    download: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span>',
    shield: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/><path d="M9 12l2 2 4-4"/></svg></span>',
    layers: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg></span>',
    archive: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><polyline points="21 8 21 21 3 21 3 8"/><rect x="1" y="3" width="22" height="5"/><line x1="10" y1="12" x2="14" y2="12"/></svg></span>'
  };

  function getStatusMeta() {
    if (!state.online) return { dot: 'is-offline', text: 'آفلاین (ذخیره محلی)', short: 'آفلاین' };
    if (state.syncing) return { dot: 'is-syncing', text: 'در حال همگام‌سازی خودکار...', short: 'همگام‌سازی' };
    if (state.lastError) return { dot: 'is-error', text: 'نیازمند بررسی اتصال', short: 'خطا' };
    if (state.user) return { dot: 'is-online', text: 'همگام‌سازی خودکار فعال', short: 'ابری' };
    return { dot: '', text: 'آماده اتصال به خزانه شخصی', short: 'ابری' };
  }

  // --------------------------------------------------------------------------
  // Header Button & Settings Card (Zero Buttons Injected Into Other Tabs)
  // --------------------------------------------------------------------------
  function ensureHeaderButton() {
    const hdr = document.querySelector('header');
    if (!hdr) return;
    let btn = document.getElementById('v42CloudHdrBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v42CloudHdrBtn';
      btn.className = 'v42c-hide-print';
      btn.setAttribute('aria-label', 'خزانه ابری شخصی');
      btn.onclick = () => openSheet('overview');
      const actions = hdr.querySelector('.v41-hdr-actions') || hdr.querySelector('.header-actions') || hdr;
      actions.appendChild(btn);
    }
    const meta = getStatusMeta();
    btn.title = meta.text;
    btn.innerHTML = '<span class="v42c-hdr-dot ' + meta.dot + '"></span>' + ICONS.cloud + '<span>' + esc(meta.short) + '</span>';
  }

  function renderHeaderButton() {
    ensureHeaderButton();
  }

  function cleanupLegacyWardChatCard() {
    const oldCard = document.getElementById('v42WardChatCard');
    if (oldCard && oldCard.parentNode) oldCard.parentNode.removeChild(oldCard);
  }

  function renderSettingsCloudCard() {
    const tab = document.getElementById('tab-settings');
    if (!tab) return;
    let card = document.getElementById('v42CloudSettingsCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42CloudSettingsCard';
      card.className = 'v42c-hide-print';
      const designCard = document.getElementById('v41DesignPrefsCard');
      if (designCard && designCard.nextSibling) tab.insertBefore(card, designCard.nextSibling);
      else tab.insertBefore(card, tab.firstChild);
    }

    const meta = getStatusMeta();
    const cov = getCoverageSummary();
    card.innerHTML = ''
      + '<div class="v42c-box-head">'
      + '  <h2 class="v42c-box-title">' + ICONS.cloud + '<span>ذخیره‌سازی آفلاین-محور + پشتیبان ابری اختیاری</span></h2>'
      + '  <span class="v42c-meta"><span class="v42c-hdr-dot ' + meta.dot + '" style="display:inline-block;margin-left:5px;"></span>' + esc(meta.text) + '</span>'
      + '</div>'
      + '<div class="v42c-meta">'
      + (state.user
        ? 'ذخیره اصلی: حافظه آفلاین دستگاه (LocalStorage — همیشه فعال حتی بدون اینترنت) · پشتیبان ابری فعال: ' + esc(getDisplayName()) + ' (' + esc(state.user.email || '') + ') · بخش‌ها: ' + cov.syncedSpecsCount + '/13 · گزارش‌ها: ' + cov.reportsCount + ' · آخرین همگام‌سازی: ' + esc(state.lastSyncAt || '—')
        : 'تمام اطلاعات ۱۳ بخش تخصصی، گزارش‌ها، تخت‌ها، داروها، کدهای HIS و تنظیمات همواره اول در حافظه آفلاین دستگاه (LocalStorage) ذخیره می‌شوند تا بدون اینترنت بدون هیچ مشکلی بالا بیایند. اتصال حساب گوگل کاملاً اختیاری و صرفاً برای پشتیبان‌گیری پس‌زمینه روی چند دستگاه است.')
      + '</div>'
      + '<div class="v42c-btn-row">'
      + (!state.user
        ? '<button type="button" class="v42c-btn is-primary is-sm" id="v42cSetSignInBtn"' + (!state.sdkReady || !state.online ? ' disabled' : '') + '>' + (!state.online ? 'ورود ابری (نیازمند اینترنت)' : 'اتصال پشتیبان ابری گوگل') + '</button>'
        : '<button type="button" class="v42c-btn is-primary is-sm" id="v42cSetSyncBtn"' + (state.syncing || !state.online ? ' disabled' : '') + '>' + ICONS.sync + '<span>همگام‌سازی فوری</span></button>')
      + '  <button type="button" class="v42c-btn is-sm" id="v42cSetOpenVaultBtn">مدیریت خزانه و پشتیبان</button>'
      + '</div>';

    const bIn = card.querySelector('#v42cSetSignInBtn');
    if (bIn) bIn.onclick = signInWithGoogle;
    const bSy = card.querySelector('#v42cSetSyncBtn');
    if (bSy) bSy.onclick = () => syncAllPersonalVault(false);
    const bV = card.querySelector('#v42cSetOpenVaultBtn');
    if (bV) bV.onclick = () => openSheet('overview');
  }

  // --------------------------------------------------------------------------
  // Streamlined 3-Tab Personal Cloud Vault Drawer
  // --------------------------------------------------------------------------
  function ensureSheetDom() {
    let bd = document.getElementById('v42CloudSheetBackdrop');
    if (bd) return bd;
    bd = document.createElement('div');
    bd.id = 'v42CloudSheetBackdrop';
    bd.className = 'v42c-hide-print';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.setAttribute('aria-label', 'خزانه ابری شخصی پرستاری');
    bd.innerHTML = '<div id="v42CloudSheet"></div>';
    bd.addEventListener('click', (ev) => {
      if (ev.target === bd) closeSheet();
    });
    document.body.appendChild(bd);
    return bd;
  }

  function openSheet(tabName) {
    if (tabName === 'overview' || tabName === 'specialties' || tabName === 'archive') {
      state.activeTab = tabName;
    } else {
      state.activeTab = 'overview';
    }
    const bd = ensureSheetDom();
    bd.classList.add('is-open');
    renderSheet();
  }

  function closeSheet() {
    const bd = document.getElementById('v42CloudSheetBackdrop');
    if (bd) bd.classList.remove('is-open');
  }

  function renderOverviewTab() {
    const cov = getCoverageSummary();
    if (!state.user) {
      return ''
        + '<section class="v42c-section">'
        + '  <h3 class="v42c-box-title">' + ICONS.shield + '<span>ذخیره اصلی آفلاین (LocalStorage) + پشتیبان ابری اختیاری</span></h3>'
        + '  <div class="v42c-meta">تمام اطلاعات شما در ۱۳ بخش تخصصی، گزارش‌های شیفت، کاردکس، کتابخانه داروها/کدهای HIS، خطاها و تنظیمات همیشه ابتدا روی حافظه محلی دستگاه (LocalStorage) ذخیره می‌شوند و بدون اینترنت کاملاً در دسترس هستند. در صورت تمایل می‌توانید حساب گوگل خود را برای پشتیبان‌گیری خودکار پس‌زمینه متصل کنید.</div>'
        + '  <div class="v42c-notice">کلیدهای API (جمینای، سرچ پزشکی)، پین قفل صفحه، پیش‌نویس‌های صوتی و تصاویر خام هرگز به فضای ابری ارسال نمی‌شوند و فقط روی دستگاه شما می‌مانند.</div>'
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-primary" id="v42cSignInBtn"' + (!state.sdkReady || !state.online ? ' disabled' : '') + '>' + ICONS.cloud + '<span>' + (!state.online ? 'آفلاین — برای اتصال ابری اینترنت لازم است' : 'ورود با حساب گوگل') + '</span></button>'
        + '  </div>'
        + '</section>';
    }

    const photo = state.user.photoURL ? '<img src="' + esc(state.user.photoURL) + '" alt="">' : esc((getDisplayName() || 'پ').charAt(0));
    const rows = [
      { name: 'تنظیمات ظاهر، بخش فعال/پین‌شده، دست‌نویس و پروفایل', count: cov.hasSettings ? 'متصل' : 'آماده', dirty: dirtyDomains.has('settings') },
      { name: '۱۳ بخش تخصصی (تخت‌ها، تحویل شیفت و چک‌لیست وظایف)', count: cov.syncedSpecsCount + ' / 13 بخش', dirty: dirtySpecialties.size > 0 },
      { name: 'کتابخانه شخصی (دارو، کد HIS، پزشکان، پرسنل، پروتکل پروسیجر)', count: cov.libraryCount + ' مورد', dirty: dirtyDomains.has('library') },
      { name: 'گزارش‌های شیفت و پرونده‌های کاردکس پیوسته', count: (cov.reportsCount + cov.chartsCount) + ' سند', dirty: dirtyDomains.has('reports') || dirtyDomains.has('charts') },
      { name: 'آرشیو مفسر AI (بدون تصویر خام) و چت‌بات بالینی', count: (cov.aiInterpCount + cov.aiChatCount) + ' مورد', dirty: dirtyDomains.has('aiArchive') },
      { name: 'کد ۹۹ (ACLS)، چک‌لیست پروسیجرها و استودیوهای ۳D', count: (cov.code99Count + cov.studios3dCount) + ' مورد', dirty: dirtyDomains.has('clinicalTools') },
      { name: 'خطاهای بیمارستانی (NCC MERP / Never Events / IPSG)', count: cov.errorsCount + ' رکورد', dirty: dirtyDomains.has('errors') },
      { name: 'اعتباربخشی بیمارستانی و خط‌مشی‌های اختصاصی', count: cov.policiesCount + ' خط‌مشی', dirty: dirtyDomains.has('accreditation') }
    ];

    return ''
      + '<section class="v42c-section">'
      + '  <div class="v42c-account-row">'
      + '    <div style="display:flex;align-items:center;gap:10px;min-width:0;">'
      + '      <div class="v42c-avatar">' + photo + '</div>'
      + '      <div style="min-width:0;">'
      + '        <div class="v42c-row-title">' + esc(getDisplayName()) + '</div>'
      + '        <div class="v42c-meta">' + esc(state.user.email || '') + ' · آخرین همگام‌سازی: ' + esc(state.lastSyncAt || '—') + '</div>'
      + '      </div>'
      + '    </div>'
      + '    <button type="button" class="v42c-btn is-danger is-sm" id="v42cSignOutBtn">خروج</button>'
      + '  </div>'
      + '  <div class="v42c-kpi-grid">'
      + '    <div class="v42c-kpi"><div class="v42c-kpi-val">' + cov.syncedSpecsCount + '/13</div><div class="v42c-kpi-lbl">بخش‌های همگام</div></div>'
      + '    <div class="v42c-kpi"><div class="v42c-kpi-val">' + (cov.reportsCount + cov.chartsCount) + '</div><div class="v42c-kpi-lbl">گزارش و کاردکس</div></div>'
      + '    <div class="v42c-kpi"><div class="v42c-kpi-val">' + (cov.aiInterpCount + cov.aiChatCount + cov.code99Count) + '</div><div class="v42c-kpi-lbl">آرشیو AI و کد ۹۹</div></div>'
      + '    <div class="v42c-kpi"><div class="v42c-kpi-val">' + cov.libraryCount + '</div><div class="v42c-kpi-lbl">کتابخانه و HIS</div></div>'
      + '  </div>'
      + '  <div class="v42c-btn-row">'
      + '    <button type="button" class="v42c-btn is-primary" id="v42cSyncNowBtn"' + (state.syncing ? ' disabled' : '') + '>' + ICONS.sync + '<span>' + (state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی فوری همه بخش‌ها') + '</span></button>'
      + '    <button type="button" class="v42c-btn" id="v42cRestoreAllBtn">' + ICONS.download + '<span>بازیابی کامل روی این دستگاه</span></button>'
      + '  </div>'
      + '</section>'
      + '<section class="v42c-section">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">' + ICONS.layers + '<span>پوشش همگام‌سازی خودکار پس‌زمینه</span></h3>'
      + '    <span class="v42c-meta">فقط دامنه‌های تغییریافته ارسال می‌شوند</span>'
      + '  </div>'
      + '  <table class="v42c-table">'
      + '    <thead><tr><th>بخش / ابزار تحت پوشش</th><th style="text-align:left;">وضعیت</th></tr></thead>'
      + '    <tbody>'
      + rows.map((r) => '<tr><td><span class="v42c-state-dot ' + (r.dirty ? 'is-dirty' : '') + '"></span>' + esc(r.name) + '</td><td class="v42c-col-num">' + esc(r.count) + '</td></tr>').join('')
      + '    </tbody>'
      + '  </table>'
      + '</section>';
  }

  function renderSpecialtiesTab() {
    const q = state.specQuery.trim().toLowerCase();
    const studioMap = state.cloudClinicalTools ? (state.cloudClinicalTools.studio3dStates || {}) : collectStudio3DStates();

    const filtered = SPECIALTY_LIST.filter((sp) => !q || sp.nameFa.toLowerCase().includes(q) || sp.id.includes(q));

    let editorHtml = '';
    if (state.editingSpecId && ALLOWED_SPECIALTIES.has(state.editingSpecId)) {
      const sp = SPECIALTY_LIST.find((s) => s.id === state.editingSpecId);
      const localSnap = window.V46Specialties && window.V46Specialties.exportSpecialtySnapshot
        ? window.V46Specialties.exportSpecialtySnapshot(sp.id)
        : { handoverNote: '', shiftTasks: [], bedCount: 6 };
      const cloudSnap = state.cloudSpecialtyStates[sp.id];
      const handover = localSnap.handoverNote || (cloudSnap && cloudSnap.handoverNote) || '';
      const tasks = (localSnap.shiftTasks && localSnap.shiftTasks.length)
        ? localSnap.shiftTasks
        : ((cloudSnap && Array.isArray(cloudSnap.shiftTasks)) ? cloudSnap.shiftTasks : []);

      editorHtml = ''
        + '<section class="v42c-section" style="border-right:4px solid ' + sp.accent + ';">'
        + '  <div class="v42c-box-head">'
        + '    <h3 class="v42c-box-title">تابلوی تحویل شیفت و وظایف شخصی — ' + esc(sp.nameFa) + '</h3>'
        + '    <button type="button" class="v42c-btn is-sm" id="v42cCloseSpecEditor">بستن ویرایشگر</button>'
        + '  </div>'
        + '  <label class="v42c-meta" for="v42cSpecHandoverInput">یادداشت تحویل شیفت بخش (همگام‌سازی خودکار با ابر)</label>'
        + '  <textarea id="v42cSpecHandoverInput" class="v42c-textarea" maxlength="4000" placeholder="خلاصه وضعیت تخت‌ها، بیماران بحرانی، سفارش‌های باقی‌مانده و نکات تحویل شیفت...">' + esc(handover) + '</textarea>'
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-primary is-sm" id="v42cSaveHandoverBtn">ذخیره یادداشت تحویل شیفت</button>'
        + '  </div>'
        + '  <div class="v42c-meta" style="margin-top:4px;">چک‌لیست وظایف شیفت (' + tasks.filter((t) => t.done).length + '/' + tasks.length + ')</div>'
        + '  <div class="v42c-list" id="v42cSpecTasksList">'
        + (tasks.length ? tasks.map((t, idx) => ''
          + '<div class="v42c-task-row">'
          + '  <label class="v42c-task-label' + (t.done ? ' is-done' : '') + '">'
          + '    <input type="checkbox" data-v42c-toggle-task="' + idx + '"' + (t.done ? ' checked' : '') + '>'
          + '    <span>' + esc(t.text) + '</span>'
          + '  </label>'
          + '  <button type="button" class="v42c-btn is-danger is-sm" data-v42c-del-task="' + idx + '">حذف</button>'
          + '</div>').join('') : '<div class="v42c-meta">هنوز وظیفه‌ای برای این بخش ثبت نشده است.</div>')
        + '  </div>'
        + '  <form id="v42cAddTaskForm" style="display:flex;gap:8px;">'
        + '    <input id="v42cNewTaskInput" class="v42c-input" maxlength="220" placeholder="افزودن وظیفه جدید شیفت (مثلاً کنترل K+ تخت ۴ ساعت ۱۴)...">'
        + '    <button type="submit" class="v42c-btn is-secondary">افزودن</button>'
        + '  </form>'
        + '</section>';
    }

    return ''
      + editorHtml
      + '<section class="v42c-section">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">' + ICONS.layers + '<span>همگام‌سازی ۱۳ بخش تخصصی بیمارستان</span></h3>'
      + '    <span class="v42c-meta">' + Object.keys(state.cloudSpecialtyStates).length + ' / 13 بخش در ابر</span>'
      + '  </div>'
      + '  <input type="search" id="v42cSpecSearchInput" class="v42c-input" value="' + esc(state.specQuery) + '" placeholder="جستجوی نام بخش (مثلاً ICU، اورژانس، اطفال، قلب)...">'
      + '  <div class="v42c-list">'
      + filtered.map((sp) => {
        const cloud = state.cloudSpecialtyStates[sp.id];
        const local = window.V46Specialties && window.V46Specialties.exportSpecialtySnapshot
          ? window.V46Specialties.exportSpecialtySnapshot(sp.id)
          : null;
        const beds = (local && local.wardBeds && local.wardBeds.length) || (cloud && cloud.wardBeds ? cloud.wardBeds.length : 0);
        const bedCap = (local && local.bedCount) || (cloud && cloud.bedCount) || 6;
        const tasksCount = (local && local.shiftTasks ? local.shiftTasks.length : 0) || (cloud && cloud.shiftTasks ? cloud.shiftTasks.length : 0);
        const note = (local && local.handoverNote) || (cloud && cloud.handoverNote) || '';
        const has3d = Boolean(studioMap && (studioMap[sp.id] || (sp.id === 'cardio' && studioMap.cardio_heart)));
        const synced = Boolean(cloud);

        return ''
          + '<div class="v42c-row-item" style="border-right:4px solid ' + sp.accent + ';">'
          + '  <div class="v42c-row-top">'
          + '    <div class="v42c-row-title">' + esc(sp.nameFa) + '</div>'
          + '    <span class="v42c-meta">' + (synced ? 'ذخیره‌شده در ابر' : 'محلی') + ' · ظرفیت ' + bedCap + ' تخت · ثبت‌شده: ' + beds + ' · وظایف: ' + tasksCount + (has3d ? ' · 3D ذخیره' : '') + '</span>'
          + '  </div>'
          + (note ? '<div class="v42c-row-body">' + esc(clip(note, 180)) + '</div>' : '')
          + '  <div class="v42c-btn-row">'
          + '    <button type="button" class="v42c-btn is-sm" data-v42c-edit-spec="' + sp.id + '">تحویل شیفت و چک‌لیست</button>'
          + '    <button type="button" class="v42c-btn is-sm" data-v42c-open-spec="' + sp.id + '">ورود به بخش</button>'
          + '  </div>'
          + '</div>';
      }).join('')
      + '  </div>'
      + '</section>';
  }

  function renderTeamTab() {
    if (!state.user) {
      return ''
        + '<section class="v42c-section">'
        + '  <h3 class="v42c-box-title">تحویل شیفت تیمی</h3>'
        + '  <p class="v42c-meta">برای ساخت یا پیوستن به فضای تیمی، ابتدا با حساب گوگل وارد شوید.</p>'
        + '  <button type="button" class="v42c-btn is-primary" id="v42cSignInBtn">ورود با حساب گوگل</button>'
        + '</section>';
    }

    if (!state.profile) {
      return '<div class="v42c-notice">در حال آماده‌سازی حساب ابری…</div>';
    }

    const activeWardId = clip(state.profile.activeWardId || '', 128);
    const isBusy = state.teamBusy || !state.online;
    const disabled = isBusy ? ' disabled' : '';
    const statusNotice = !state.online
      ? '<div class="v42c-notice">برای تغییر در فضای تیمی اتصال اینترنت لازم است. اطلاعات قبلی تا زمان اتصال نمایش داده می‌شوند.</div>'
      : '';
    const errorNotice = state.teamError
      ? '<div class="v42c-notice is-error" role="alert">' + esc(state.teamError) + '</div>'
      : '';

    if (!activeWardId) {
      return ''
        + statusNotice
        + errorNotice
        + '<section class="v42c-section">'
        + '  <h3 class="v42c-box-title">ساخت فضای تیمی</h3>'
        + '  <p class="v42c-meta">گزارش‌ها و پیگیری‌ها فقط برای اعضای تأییدشدهٔ این تیم قابل مشاهده‌اند. از ثبت نام بیمار یا اطلاعات شناسایی مستقیم خودداری کنید.</p>'
        + '  <form id="v42cCreateWardForm" class="v42c-team-form">'
        + '    <label for="v42cCreateWardName">نام بخش / تیم</label>'
        + '    <input id="v42cCreateWardName" class="v42c-input" maxlength="100" required value="' + esc(state.teamDrafts.createWardName) + '" placeholder="مثلاً CCU غربی">'
        + '    <button type="submit" class="v42c-btn is-primary"' + disabled + '>ساخت تیم و دریافت کد دعوت</button>'
        + '  </form>'
        + '</section>'
        + '<section class="v42c-section">'
        + '  <h3 class="v42c-box-title">پیوستن با کد دعوت</h3>'
        + '  <form id="v42cJoinWardForm" class="v42c-team-form">'
        + '    <label for="v42cJoinWardCode">کد دعوت تیم</label>'
        + '    <input id="v42cJoinWardCode" class="v42c-input" maxlength="12" autocomplete="off" autocapitalize="characters" required value="' + esc(state.teamDrafts.joinWardCode) + '" placeholder="کد ۶ تا ۱۲ کاراکتری">'
        + '    <button type="submit" class="v42c-btn is-secondary"' + disabled + '>پیوستن به تیم</button>'
        + '  </form>'
        + '</section>';
    }

    if (!state.teamWard) {
      return ''
        + statusNotice
        + errorNotice
        + '<section class="v42c-section">'
        + '  <h3 class="v42c-box-title">بارگذاری فضای تیمی</h3>'
        + '  <p class="v42c-meta">' + (state.teamLoading ? 'در حال دریافت اطلاعات تیم…' : 'تیم فعال در دسترس نیست. ممکن است عضویت شما لغو شده باشد.') + '</p>'
        + '  <button type="button" class="v42c-btn is-sm" id="v42cLeaveWardBtn"' + disabled + '>قطع اتصال این حساب از تیم</button>'
        + '</section>';
    }

    const ward = state.teamWard;
    const myMember = state.teamMembers.find((member) => member.uid === state.user.uid);
    const isOwner = Boolean(myMember && myMember.role === 'owner');
    const membersHtml = state.teamMembers.length
      ? state.teamMembers.map((member) => ''
        + '<div class="v42c-team-member">'
        + '  <span>' + esc(member.displayName || 'عضو تیم') + (member.uid === state.user.uid ? ' (شما)' : '') + '</span>'
        + '  <span class="v42c-meta">' + (member.role === 'owner' ? 'مدیر تیم' : 'پرستار') + '</span>'
        + '</div>').join('')
      : '<div class="v42c-meta">فهرست اعضا هنوز دریافت نشده است.</div>';
    const assigneeOptions = '<option value="">بدون مسئول مشخص</option>' + state.teamMembers.map((member) => ''
      + '<option value="' + esc(member.uid) + '"' + (state.teamDrafts.taskAssigneeUid === member.uid ? ' selected' : '') + '>' + esc(member.displayName || 'عضو تیم') + '</option>').join('');
    const taskRows = state.teamTasks.length
      ? state.teamTasks.map((task) => {
        const completedBy = task.doneByName ? ' · تکمیل توسط ' + esc(task.doneByName) : '';
        const canComplete = !task.done && Boolean(myMember) && !state.teamBusy;
        return ''
          + '<div class="v42c-team-item' + (task.done ? ' is-done' : '') + '">'
          + '  <label class="v42c-task-label' + (task.done ? ' is-done' : '') + '">'
          + '    <input type="checkbox" data-v42c-team-complete="' + esc(task.taskId) + '"' + (task.done ? ' checked' : '') + (canComplete ? '' : ' disabled') + '>'
          + '    <span>' + esc(task.title) + '</span>'
          + '  </label>'
          + '  <div class="v42c-team-meta">مسئول: ' + esc(task.assigneeName || 'تعیین‌نشده') + ' · مهلت: ' + esc(task.dueAt ? formatTs(task.dueAt) : 'بدون مهلت') + ' · ثبت: ' + esc(formatTs(task.createdAt)) + (task.done ? completedBy + ' · زمان تکمیل: ' + esc(formatTs(task.doneAt)) : '') + '</div>'
          + '</div>';
      }).join('')
      : '<div class="v42c-meta">هنوز پیگیری‌ای برای این تیم ثبت نشده است.</div>';
    const handoverRows = state.teamHandovers.length
      ? state.teamHandovers.slice(0, 10).map((handover) => {
        const acknowledgements = state.teamAcknowledgements[handover.handoverId] || [];
        const acknowledged = acknowledgements.some((ack) => ack.uid === state.user.uid);
        const canAcknowledge = handover.createdByUid !== state.user.uid && !acknowledged && Boolean(myMember);
        const acknowledgementText = acknowledgements.length
          ? 'دریافت‌شده توسط ' + acknowledgements.map((ack) => esc(ack.displayName || 'عضو تیم')).join('، ')
          : 'هنوز تأیید دریافتی ثبت نشده است';
        return ''
          + '<article class="v42c-team-item">'
          + '  <div class="v42c-row-top"><strong>' + esc(handover.fromShift) + ' به ' + esc(handover.toShift) + '</strong><span class="v42c-meta">' + esc(formatTs(handover.createdAt)) + '</span></div>'
          + '  <div class="v42c-team-meta">ثبت‌کننده: ' + esc(handover.createdByName || 'عضو تیم') + '</div>'
          + '  <div class="v42c-row-body">' + esc(handover.summary) + '</div>'
          + '  <div class="v42c-team-meta">' + acknowledgementText + '</div>'
          + (canAcknowledge
            ? '<button type="button" class="v42c-btn is-sm" data-v42c-ack-handover="' + esc(handover.handoverId) + '"' + disabled + '>تأیید دریافت تحویل</button>'
            : (acknowledged ? '<span class="v42c-team-ack">دریافت را تأیید کرده‌اید</span>' : ''))
          + '</article>';
      }).join('')
      : '<div class="v42c-meta">هنوز گزارش تحویل شیفتی ثبت نشده است.</div>';

    return ''
      + statusNotice
      + errorNotice
      + '<section class="v42c-section">'
      + '  <div class="v42c-box-head">'
      + '    <div><h3 class="v42c-box-title">' + esc(ward.name || 'فضای تیمی') + '</h3><div class="v42c-meta">' + state.teamMembers.length + ' عضو · ' + state.teamTasks.filter((task) => task.done).length + ' از ' + state.teamTasks.length + ' پیگیری تکمیل‌شده</div></div>'
      + (isOwner
        ? '    <span class="v42c-meta">مالک تیم</span>'
        : '    <button type="button" class="v42c-btn is-sm" id="v42cLeaveWardBtn"' + disabled + '>خروج از تیم</button>')
      + '  </div>'
      + '  <div class="v42c-team-invite"><span>کد دعوت: <strong dir="ltr">' + esc(ward.joinCode || '—') + '</strong></span><button type="button" class="v42c-btn is-sm" id="v42cCopyWardCodeBtn">کپی کد دعوت</button></div>'
      + '  <div class="v42c-team-members" aria-label="اعضای تیم">' + membersHtml + '</div>'
      + '  <p class="v42c-meta">برای حفظ حریم خصوصی، نام و شناسهٔ بیمار را در یادداشت‌ها یا پیگیری‌ها وارد نکنید؛ در صورت نیاز فقط از شماره تختِ مجاز بیمارستان استفاده کنید.</p>'
      + '</section>'
      + '<section class="v42c-section">'
      + '  <h3 class="v42c-box-title">ثبت تحویل شیفت</h3>'
      + '  <form id="v42cTeamHandoverForm" class="v42c-team-form">'
      + '    <div class="v42c-team-shifts"><div><label for="v42cHandoverFrom">از شیفت</label><select id="v42cHandoverFrom" class="v42c-input"><option' + (state.teamDrafts.handoverFrom === 'صبح' ? ' selected' : '') + '>صبح</option><option' + (state.teamDrafts.handoverFrom === 'عصر' ? ' selected' : '') + '>عصر</option><option' + (state.teamDrafts.handoverFrom === 'شب' ? ' selected' : '') + '>شب</option></select></div><div><label for="v42cHandoverTo">به شیفت</label><select id="v42cHandoverTo" class="v42c-input"><option' + (state.teamDrafts.handoverTo === 'صبح' ? ' selected' : '') + '>صبح</option><option' + (state.teamDrafts.handoverTo === 'عصر' ? ' selected' : '') + '>عصر</option><option' + (state.teamDrafts.handoverTo === 'شب' ? ' selected' : '') + '>شب</option></select></div></div>'
      + '    <label for="v42cHandoverSummary">خلاصهٔ تحویل</label>'
      + '    <textarea id="v42cHandoverSummary" class="v42c-textarea" maxlength="1200" required placeholder="موارد مهم برای پیگیری در شیفت بعد؛ بدون نام یا شناسهٔ بیمار">' + esc(state.teamDrafts.handoverSummary) + '</textarea>'
      + '    <button type="submit" class="v42c-btn is-primary"' + disabled + '>ثبت گزارش تحویل</button>'
      + '  </form>'
      + '  <div class="v42c-list">' + handoverRows + '</div>'
      + '</section>'
      + '<section class="v42c-section">'
      + '  <h3 class="v42c-box-title">پیگیری‌های تیم</h3>'
      + '  <form id="v42cTeamTaskForm" class="v42c-team-form">'
      + '    <label for="v42cTeamTaskTitle">اقدام مورد پیگیری</label>'
      + '    <input id="v42cTeamTaskTitle" class="v42c-input" maxlength="220" required value="' + esc(state.teamDrafts.taskTitle) + '" placeholder="شرح کوتاه اقدام؛ بدون اطلاعات شناسایی بیمار">'
      + '    <label for="v42cTeamTaskAssignee">مسئول پیگیری</label>'
      + '    <select id="v42cTeamTaskAssignee" class="v42c-input">' + assigneeOptions + '</select>'
      + '    <label for="v42cTeamTaskDueAt">مهلت (اختیاری)</label>'
      + '    <input id="v42cTeamTaskDueAt" class="v42c-input" type="datetime-local" value="' + esc(state.teamDrafts.taskDueAt) + '">'
      + '    <button type="submit" class="v42c-btn is-secondary"' + disabled + '>افزودن پیگیری</button>'
      + '  </form>'
      + '  <div class="v42c-list">' + taskRows + '</div>'
      + '</section>';
  }

  function runTeamMutation(operationType, path, action) {
    if (state.teamBusy) return Promise.resolve();
    if (!state.online || !state.user || !state.db || !state.fb) {
      state.teamError = !state.online
        ? 'برای تغییر در فضای تیمی اتصال اینترنت لازم است.'
        : 'ابتدا وارد حساب ابری شوید.';
      renderSheet();
      return Promise.resolve();
    }

    state.teamBusy = true;
    state.teamError = '';
    renderSheet();
    return Promise.resolve()
      .then(action)
      .then(() => true)
      .catch((error) => {
        reportTeamError(error, operationType, path);
        return false;
      })
      .finally(() => {
        state.teamBusy = false;
        renderSheet();
      });
  }

  function buildProfileForWard(wardId, wardName) {
    if (!state.profile || !state.user) throw new Error('پروفایل حساب ابری آماده نیست.');
    return Object.assign({}, state.profile, {
      activeWardId: clip(wardId, 128),
      wardName: clip(wardName || '', 120),
      updatedAt: state.fb.serverTimestamp()
    });
  }

  function getCurrentTeamMemberName() {
    const member = state.teamMembers.find((item) => item.uid === (state.user && state.user.uid));
    return clip(member && member.displayName ? member.displayName : getDisplayName() || 'پرستار', 120);
  }

  function activateTeamLocally(wardId, wardName) {
    state.profile = Object.assign({}, state.profile, {
      activeWardId: clip(wardId, 128),
      wardName: clip(wardName || '', 120)
    });
    attachTeamWorkspace(wardId);
  }

  function randomWardId() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
      throw new Error('مرورگر مولد شناسهٔ امن در دسترس ندارد.');
    }
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  }

  function randomWardJoinCode() {
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
      throw new Error('مرورگر مولد کد دعوت امن در دسترس ندارد.');
    }
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const bytes = new Uint8Array(10);
    window.crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => alphabet[byte & 31]).join('');
  }

  function createSharedWard(name) {
    const wardName = clip(name, 100);
    if (wardName.length < 2) {
      state.teamError = 'نام تیم باید دست‌کم ۲ نویسه باشد.';
      renderSheet();
      return Promise.resolve();
    }
    return runTeamMutation(OperationType.CREATE, 'wards', async () => {
      const wardId = randomWardId();
      const joinCode = randomWardJoinCode();
      const ownerName = clip(getDisplayName() || 'پرستار', 120);
      const fb = state.fb;
      const now = fb.serverTimestamp();
      const batch = fb.writeBatch(state.db);
      batch.set(fb.doc(state.db, 'wards', wardId), {
        wardId,
        name: wardName,
        joinCode,
        ownerId: state.user.uid,
        ownerName,
        createdAt: now,
        updatedAt: now
      });
      batch.set(fb.doc(state.db, 'wards', wardId, 'members', state.user.uid), {
        uid: state.user.uid,
        wardId,
        displayName: ownerName,
        role: 'owner',
        joinedAt: now,
        updatedAt: now
      });
      batch.set(fb.doc(state.db, 'wardCodes', joinCode), {
        joinCode,
        wardId,
        wardName,
        ownerId: state.user.uid,
        createdAt: now
      });
      batch.set(
        fb.doc(state.db, 'users', state.user.uid, 'private', 'profile'),
        buildProfileForWard(wardId, wardName)
      );
      await batch.commit();
      activateTeamLocally(wardId, wardName);
      state.teamDrafts.createWardName = '';
      toast('فضای تیمی ساخته شد؛ کد دعوت را فقط با اعضای مجاز به اشتراک بگذارید.');
    });
  }

  function joinSharedWard(rawCode) {
    const joinCode = clip(rawCode, 12).toUpperCase().replace(/[^A-Z0-9-]/g, '');
    if (!/^[A-Z0-9-]{6,12}$/.test(joinCode)) {
      state.teamError = 'کد دعوت معتبر نیست؛ کد باید ۶ تا ۱۲ کاراکتر باشد.';
      renderSheet();
      return Promise.resolve();
    }

    return runTeamMutation(OperationType.GET, 'wardCodes/' + joinCode, async () => {
      const fb = state.fb;
      const codeSnap = await fb.getDoc(fb.doc(state.db, 'wardCodes', joinCode));
      if (!codeSnap.exists()) throw new Error('کد دعوت پیدا نشد یا دیگر فعال نیست.');
      const invite = codeSnap.data();
      const wardId = clip(invite.wardId, 128);
      const wardName = clip(invite.wardName, 100);
      if (!/^[a-zA-Z0-9_-]{1,128}$/.test(wardId) || wardName.length < 2) {
        throw new Error('اطلاعات کد دعوت ناقص است؛ از مدیر تیم کد تازه بگیرید.');
      }

      const memberRef = fb.doc(state.db, 'wards', wardId, 'members', state.user.uid);
      const memberSnap = await fb.getDoc(memberRef);
      const batch = fb.writeBatch(state.db);
      if (!memberSnap.exists()) {
        const displayName = clip(getDisplayName() || 'پرستار', 120);
        batch.set(memberRef, {
          uid: state.user.uid,
          wardId,
          displayName,
          role: 'nurse',
          inviteCode: joinCode,
          joinedAt: fb.serverTimestamp(),
          updatedAt: fb.serverTimestamp()
        });
      } else if (memberSnap.data().wardId !== wardId) {
        throw new Error('عضویت ذخیره‌شده با کد دعوت هم‌خوانی ندارد.');
      }
      batch.set(
        fb.doc(state.db, 'users', state.user.uid, 'private', 'profile'),
        buildProfileForWard(wardId, wardName)
      );
      await batch.commit();
      activateTeamLocally(wardId, wardName);
      state.teamDrafts.joinWardCode = '';
      toast('با موفقیت به فضای تیمی پیوستید.');
    });
  }

  function leaveSharedWard() {
    const wardId = clip(state.profile && state.profile.activeWardId, 128);
    const myMember = state.teamMembers.find((member) => member.uid === state.user.uid);
    if (!wardId) {
      state.teamError = 'فضای تیمی فعالی برای این حساب ثبت نشده است.';
      renderSheet();
      return Promise.resolve();
    }
    if (!myMember && !state.teamWard) {
      return runTeamMutation(OperationType.UPDATE, 'users/' + state.user.uid + '/private/profile', async () => {
        const fb = state.fb;
        const wardName = state.profile.wardName || '';
        await fb.setDoc(
          fb.doc(state.db, 'users', state.user.uid, 'private', 'profile'),
          buildProfileForWard('', wardName)
        );
        activateTeamLocally('', wardName);
        toast('اتصال تیمی این حساب پاک شد؛ عضویت سرور تغییر نکرد.');
      });
    }
    if (!myMember) {
      state.teamError = 'عضویت تیم در دسترس نیست؛ پس از دریافت کامل فهرست اعضا دوباره تلاش کنید.';
      renderSheet();
      return Promise.resolve();
    }
    if (myMember.role === 'owner') {
      state.teamError = 'مالک تیم نمی‌تواند از تیم خارج شود؛ ابتدا مالکیت را واگذار کنید.';
      renderSheet();
      return Promise.resolve();
    }

    return runTeamMutation(OperationType.DELETE, 'wards/' + wardId + '/members/' + state.user.uid, async () => {
      const fb = state.fb;
      const batch = fb.writeBatch(state.db);
      batch.delete(fb.doc(state.db, 'wards', wardId, 'members', state.user.uid));
      batch.set(
        fb.doc(state.db, 'users', state.user.uid, 'private', 'profile'),
        buildProfileForWard('', state.profile.wardName)
      );
      await batch.commit();
      activateTeamLocally('', state.profile.wardName);
      toast('از فضای تیمی خارج شدید.');
    });
  }

  function addSharedTask(title, assigneeUid, dueValue) {
    const cleanTitle = clip(title, 220);
    const wardId = clip(state.profile && state.profile.activeWardId, 128);
    if (!cleanTitle) {
      state.teamError = 'شرح پیگیری را وارد کنید.';
      renderSheet();
      return Promise.resolve();
    }
    const assignee = state.teamMembers.find((member) => member.uid === assigneeUid);
    if (assigneeUid && !assignee) {
      state.teamError = 'مسئول انتخاب‌شده عضو این تیم نیست.';
      renderSheet();
      return Promise.resolve();
    }
    let dueAt = null;
    if (dueValue) {
      dueAt = new Date(dueValue);
      if (!Number.isFinite(dueAt.getTime())) {
        state.teamError = 'مهلت واردشده معتبر نیست.';
        renderSheet();
        return Promise.resolve();
      }
    }

    return runTeamMutation(OperationType.CREATE, 'wards/' + wardId + '/tasks', async () => {
      const fb = state.fb;
      const taskRef = fb.doc(fb.collection(state.db, 'wards', wardId, 'tasks'));
      const now = fb.serverTimestamp();
      await fb.setDoc(taskRef, {
        taskId: taskRef.id,
        wardId,
        title: cleanTitle,
        assigneeUid: assignee ? assignee.uid : '',
        assigneeName: assignee ? clip(assignee.displayName || '', 120) : '',
        dueAt,
        done: false,
        doneByUid: '',
        doneByName: '',
        doneAt: null,
        createdByUid: state.user.uid,
        createdByName: getCurrentTeamMemberName(),
        createdAt: now,
        updatedAt: now
      });
      toast('پیگیری به تابلوی مشترک تیم اضافه شد.');
    }).then((succeeded) => {
      if (succeeded) {
        state.teamDrafts.taskTitle = '';
        state.teamDrafts.taskAssigneeUid = '';
        state.teamDrafts.taskDueAt = '';
        renderSheet();
      }
    });
  }

  function completeSharedTask(taskId) {
    const wardId = clip(state.profile && state.profile.activeWardId, 128);
    const task = state.teamTasks.find((item) => item.taskId === taskId);
    if (!task || task.done) return Promise.resolve();
    return runTeamMutation(OperationType.UPDATE, 'wards/' + wardId + '/tasks/' + taskId, async () => {
      await state.fb.updateDoc(state.fb.doc(state.db, 'wards', wardId, 'tasks', taskId), {
        done: true,
        doneByUid: state.user.uid,
        doneByName: getCurrentTeamMemberName(),
        doneAt: state.fb.serverTimestamp(),
        updatedAt: state.fb.serverTimestamp()
      });
      toast('پیگیری به‌عنوان انجام‌شده ثبت شد.');
    });
  }

  function addSharedHandover(fromShift, toShift, summary) {
    const cleanSummary = clip(summary, 1200);
    const wardId = clip(state.profile && state.profile.activeWardId, 128);
    const validShifts = ['صبح', 'عصر', 'شب'];
    if (!validShifts.includes(fromShift) || !validShifts.includes(toShift) || fromShift === toShift) {
      state.teamError = 'شیفت مبدأ و مقصد را بررسی کنید.';
      renderSheet();
      return Promise.resolve();
    }
    if (!cleanSummary) {
      state.teamError = 'خلاصهٔ تحویل را وارد کنید.';
      renderSheet();
      return Promise.resolve();
    }

    return runTeamMutation(OperationType.CREATE, 'wards/' + wardId + '/handovers', async () => {
      const fb = state.fb;
      const handoverRef = fb.doc(fb.collection(state.db, 'wards', wardId, 'handovers'));
      await fb.setDoc(handoverRef, {
        handoverId: handoverRef.id,
        wardId,
        fromShift,
        toShift,
        summary: cleanSummary,
        createdByUid: state.user.uid,
        createdByName: getCurrentTeamMemberName(),
        createdAt: fb.serverTimestamp()
      });
      toast('گزارش تحویل برای اعضای تیم ارسال شد.');
    }).then((succeeded) => {
      if (succeeded) {
        state.teamDrafts.handoverSummary = '';
        renderSheet();
      }
    });
  }

  function acknowledgeSharedHandover(handoverId) {
    const wardId = clip(state.profile && state.profile.activeWardId, 128);
    const handover = state.teamHandovers.find((item) => item.handoverId === handoverId);
    if (!handover || handover.createdByUid === state.user.uid) return Promise.resolve();
    const acknowledgements = state.teamAcknowledgements[handoverId] || [];
    if (acknowledgements.some((ack) => ack.uid === state.user.uid)) return Promise.resolve();

    return runTeamMutation(OperationType.CREATE, 'wards/' + wardId + '/handovers/' + handoverId + '/acks/' + state.user.uid, async () => {
      const fb = state.fb;
      await fb.setDoc(fb.doc(state.db, 'wards', wardId, 'handovers', handoverId, 'acks', state.user.uid), {
        handoverId,
        wardId,
        uid: state.user.uid,
        displayName: getCurrentTeamMemberName(),
        createdAt: fb.serverTimestamp()
      });
      toast('دریافت گزارش تحویل تأیید شد.');
    });
  }

  function renderArchiveTab() {
    const f = state.archiveFilter;
    const q = state.archiveQuery.trim().toLowerCase();
    const items = [];

    if (f === 'all' || f === 'reports') {
      state.cloudReports.forEach((r) => {
        items.push({
          group: 'گزارش شیفت',
          title: (r.patientName || 'بیمار') + (r.bedNo ? ' · تخت ' + r.bedNo : ''),
          meta: (r.jalaliDate || '') + (r.shiftType ? ' · ' + r.shiftType : ''),
          body: clip(r.narrative || r.diagnosis || '', 260),
          copyText: r.narrative || ''
        });
      });
      state.cloudCharts.forEach((c) => {
        items.push({
          group: 'کاردکس',
          title: (c.patientName || 'پرونده') + (c.bedNo ? ' · تخت ' + c.bedNo : ''),
          meta: c.jalaliDate || '',
          body: clip(c.shiftNotes || c.kardexText || c.admissionNotes || '', 260),
          copyText: c.shiftNotes || c.kardexText || ''
        });
      });
    }

    if (f === 'all' || f === 'ai') {
      const interp = (state.cloudAiArchive && state.cloudAiArchive.interpretHistory) || lsGet(LS.AI_INTERPRET_HIST, []);
      (Array.isArray(interp) ? interp : []).forEach((it) => {
        items.push({
          group: 'مفسر AI',
          title: it.title || it.mode || 'تفسیر بالینی',
          meta: it.date || '',
          body: clip(it.summary || it.result || '', 260),
          copyText: it.result || it.summary || ''
        });
      });
      const chats = (state.cloudAiArchive && state.cloudAiArchive.chatHistory) || lsGet(LS.AI_CHAT_HIST, []);
      (Array.isArray(chats) ? chats : []).slice(-15).reverse().forEach((m) => {
        items.push({
          group: m.role === 'model' ? 'پاسخ چت‌بات' : 'سوال چت‌بات',
          title: m.role === 'model' ? 'دستیار بالینی Gemini' : 'پرسش پرستار',
          meta: m.ts || '',
          body: clip(m.text || '', 240),
          copyText: m.text || ''
        });
      });
    }

    if (f === 'all' || f === 'clinical') {
      const codeHist = (state.cloudClinicalTools && state.cloudClinicalTools.code99History) || lsGet(LS.CODE99_HIST, []);
      (Array.isArray(codeHist) ? codeHist : []).forEach((c) => {
        items.push({
          group: 'کد ۹۹ (ACLS)',
          title: c.scenario || 'سناریوی احیا',
          meta: (c.date || '') + ' · امتیاز ' + (c.score != null ? c.score : '—') + (c.rosc ? ' · ROSC' : ''),
          body: clip(c.notes || ('شوک: ' + (c.shocks || 0) + ' · اپی‌نفرین: ' + (c.epi || 0)), 220),
          copyText: (c.scenario || '') + ' — امتیاز: ' + (c.score || 0)
        });
      });
      state.cloudErrors.forEach((e) => {
        items.push({
          group: 'خطای پزشکی ' + (e.nccMerp || ''),
          title: e.category || 'گزارش خطا',
          meta: (e.jalaliDate || '') + ' · ' + (e.wardName || ''),
          body: clip(e.summary || '', 240),
          copyText: e.summary || ''
        });
      });
    }

    if (f === 'all' || f === 'library') {
      const meds = (state.cloudLibrary && state.cloudLibrary.customMeds) || lsGet(LS.CUSTOM_MEDS, []);
      (Array.isArray(meds) ? meds : []).forEach((m) => {
        items.push({
          group: 'داروی سفارشی',
          title: m.name || m.title || m.label || 'دارو',
          meta: m.dose || m.route || '',
          body: clip(m.notes || m.dilution || m.desc || '', 200),
          copyText: (m.name || '') + ' ' + (m.notes || '')
        });
      });
      const his = (state.cloudLibrary && state.cloudLibrary.hisCodes) || lsGet(LS.HIS, []);
      (Array.isArray(his) ? his : []).forEach((h) => {
        items.push({
          group: 'کد HIS',
          title: h.title || h.name || h.label || 'کد HIS',
          meta: h.code || '',
          body: clip(h.desc || h.notes || h.code || '', 180),
          copyText: (h.code || '') + ' ' + (h.title || h.name || '')
        });
      });
      state.cloudCustomPolicies.forEach((p) => {
        items.push({
          group: 'خط‌مشی اختصاصی',
          title: (p.code ? p.code + ' — ' : '') + (p.titleFa || 'پروتکل'),
          meta: p.axisId || '',
          body: clip(p.oneLiner || p.fullProtocol || '', 240),
          copyText: p.oneLiner || p.fullProtocol || ''
        });
      });
    }

    const visible = items.filter((it) => {
      if (!q) return true;
      return (it.group + ' ' + it.title + ' ' + it.body + ' ' + it.meta).toLowerCase().includes(q);
    }).slice(0, 60);

    const segs = [
      { id: 'all', lbl: 'همه' },
      { id: 'reports', lbl: 'گزارش و کاردکس' },
      { id: 'ai', lbl: 'مفسر AI و چت‌بات' },
      { id: 'clinical', lbl: 'کد ۹۹ و خطاها' },
      { id: 'library', lbl: 'کتابخانه و پروتکل' }
    ];

    return ''
      + '<section class="v42c-section">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">' + ICONS.archive + '<span>آرشیو یکپارچه ابری</span></h3>'
      + '    <span class="v42c-meta">' + visible.length + ' مورد</span>'
      + '  </div>'
      + '  <div class="v42c-seg-bar">'
      + segs.map((s) => '<button type="button" class="v42c-seg-btn' + (f === s.id ? ' is-active' : '') + '" data-v42c-arch="' + s.id + '">' + s.lbl + '</button>').join('')
      + '  </div>'
      + '  <input type="search" id="v42cArchSearchInput" class="v42c-input" value="' + esc(state.archiveQuery) + '" placeholder="جستجو در گزارش‌ها، تفسیرهای AI، چت‌بات، کد ۹۹، داروها و کدهای HIS...">'
      + (state.syncing && !visible.length
        ? '<div class="v42c-skeleton"></div><div class="v42c-skeleton"></div>'
        : visible.length
          ? '<div class="v42c-list">' + visible.map((it, idx) => ''
            + '<div class="v42c-row-item">'
            + '  <div class="v42c-row-top">'
            + '    <div class="v42c-row-title">[' + esc(it.group) + '] ' + esc(it.title) + '</div>'
            + '    <span class="v42c-meta">' + esc(it.meta) + '</span>'
            + '  </div>'
            + (it.body ? '<div class="v42c-row-body">' + esc(it.body) + '</div>' : '')
            + (it.copyText ? '<div class="v42c-btn-row"><button type="button" class="v42c-btn is-sm" data-v42c-copy-idx="' + idx + '">کپی متن</button></div>' : '')
            + '</div>').join('') + '</div>'
          : '<div class="v42c-notice">هنوز موردی در این دسته ثبت نشده است؛ به‌محض کار با ابزارهای برنامه، داده‌ها به‌صورت خودکار اینجا همگام می‌شوند.</div>')
      + '</section>';
  }

  function renderSheet() {
    const bd = document.getElementById('v42CloudSheetBackdrop');
    if (!bd || !bd.classList.contains('is-open')) return;
    const sheet = document.getElementById('v42CloudSheet');
    if (!sheet) return;

    const meta = getStatusMeta();
    let bodyHtml = '';
    if (state.activeTab === 'specialties') bodyHtml = renderSpecialtiesTab();
    else if (state.activeTab === 'team') bodyHtml = renderTeamTab();
    else if (state.activeTab === 'archive') bodyHtml = renderArchiveTab();
    else bodyHtml = renderOverviewTab();

    sheet.innerHTML = ''
      + '<div class="v42c-sheet-head">'
      + '  <div class="v42c-sheet-title-wrap">'
      + '    <h2 class="v42c-sheet-title">' + ICONS.cloud + '<span>خزانه ابری و تیم شیفت</span></h2>'
      + '    <div class="v42c-sheet-sub"><span class="v42c-hdr-dot ' + meta.dot + '"></span><span>' + esc(meta.text) + '</span>' + (state.lastSyncAt ? '<span>· ' + esc(state.lastSyncAt) + '</span>' : '') + '</div>'
      + '  </div>'
      + '  <button type="button" class="v42c-close-btn" id="v42cCloseSheetBtn" aria-label="بستن">×</button>'
      + '</div>'
      + '<div class="v42c-tabs">'
      + '  <button type="button" class="v42c-tab-btn' + (state.activeTab === 'overview' ? ' is-active' : '') + '" data-v42c-tab="overview">خزانه</button>'
      + '  <button type="button" class="v42c-tab-btn' + (state.activeTab === 'specialties' ? ' is-active' : '') + '" data-v42c-tab="specialties">۱۳ بخش</button>'
      + '  <button type="button" class="v42c-tab-btn' + (state.activeTab === 'team' ? ' is-active' : '') + '" data-v42c-tab="team">تیم شیفت</button>'
      + '  <button type="button" class="v42c-tab-btn' + (state.activeTab === 'archive' ? ' is-active' : '') + '" data-v42c-tab="archive">آرشیو AI</button>'
      + '</div>'
      + '<div class="v42c-sheet-body">'
      + (state.lastError ? '<div class="v42c-notice is-error">' + esc(state.lastError) + '</div>' : '')
      + bodyHtml
      + '</div>';

    // Bind Sheet Events
    const closeBtn = sheet.querySelector('#v42cCloseSheetBtn');
    if (closeBtn) closeBtn.onclick = closeSheet;

    sheet.querySelectorAll('[data-v42c-tab]').forEach((btn) => {
      btn.onclick = () => {
        state.activeTab = btn.getAttribute('data-v42c-tab') || 'overview';
        renderSheet();
      };
    });

    const bIn = sheet.querySelector('#v42cSignInBtn');
    if (bIn) bIn.onclick = signInWithGoogle;
    const bOut = sheet.querySelector('#v42cSignOutBtn');
    if (bOut) bOut.onclick = signOutUser;
    const bSync = sheet.querySelector('#v42cSyncNowBtn');
    if (bSync) bSync.onclick = () => syncAllPersonalVault(false);
    const bRest = sheet.querySelector('#v42cRestoreAllBtn');
    if (bRest) bRest.onclick = restoreFullVaultToDevice;

    const bindTeamDraft = (selector, key, eventName) => {
      const input = sheet.querySelector(selector);
      if (input) input.addEventListener(eventName || 'input', () => {
        state.teamDrafts[key] = input.value;
      });
    };
    bindTeamDraft('#v42cCreateWardName', 'createWardName');
    bindTeamDraft('#v42cJoinWardCode', 'joinWardCode');
    bindTeamDraft('#v42cTeamTaskTitle', 'taskTitle');
    bindTeamDraft('#v42cTeamTaskAssignee', 'taskAssigneeUid', 'change');
    bindTeamDraft('#v42cTeamTaskDueAt', 'taskDueAt', 'change');
    bindTeamDraft('#v42cHandoverFrom', 'handoverFrom', 'change');
    bindTeamDraft('#v42cHandoverTo', 'handoverTo', 'change');
    bindTeamDraft('#v42cHandoverSummary', 'handoverSummary');

    const createWardForm = sheet.querySelector('#v42cCreateWardForm');
    if (createWardForm) {
      createWardForm.onsubmit = (ev) => {
        ev.preventDefault();
        const name = sheet.querySelector('#v42cCreateWardName');
        createSharedWard(name ? name.value : '');
      };
    }

    const joinWardForm = sheet.querySelector('#v42cJoinWardForm');
    if (joinWardForm) {
      joinWardForm.onsubmit = (ev) => {
        ev.preventDefault();
        const code = sheet.querySelector('#v42cJoinWardCode');
        joinSharedWard(code ? code.value : '');
      };
    }

    const leaveWardBtn = sheet.querySelector('#v42cLeaveWardBtn');
    if (leaveWardBtn) leaveWardBtn.onclick = leaveSharedWard;

    const copyWardCodeBtn = sheet.querySelector('#v42cCopyWardCodeBtn');
    if (copyWardCodeBtn) {
      copyWardCodeBtn.onclick = () => {
        const code = state.teamWard && state.teamWard.joinCode;
        if (!code) return;
        if (typeof window.copyTextReliable === 'function') {
          window.copyTextReliable(code, 'کد دعوت تیم کپی شد.');
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(code)
            .then(() => toast('کد دعوت تیم کپی شد.'))
            .catch((error) => reportTeamError(error, OperationType.GET, 'clipboard'));
        } else {
          state.teamError = 'مرورگر امکان کپی خودکار ندارد؛ کد را دستی کپی کنید.';
          renderSheet();
        }
      };
    }

    const teamTaskForm = sheet.querySelector('#v42cTeamTaskForm');
    if (teamTaskForm) {
      teamTaskForm.onsubmit = (ev) => {
        ev.preventDefault();
        const title = sheet.querySelector('#v42cTeamTaskTitle');
        const assignee = sheet.querySelector('#v42cTeamTaskAssignee');
        const dueAt = sheet.querySelector('#v42cTeamTaskDueAt');
        addSharedTask(title ? title.value : '', assignee ? assignee.value : '', dueAt ? dueAt.value : '');
      };
    }

    sheet.querySelectorAll('[data-v42c-team-complete]').forEach((input) => {
      input.onchange = () => {
        const taskId = input.getAttribute('data-v42c-team-complete');
        if (input.checked && taskId) completeSharedTask(taskId);
      };
    });

    const teamHandoverForm = sheet.querySelector('#v42cTeamHandoverForm');
    if (teamHandoverForm) {
      teamHandoverForm.onsubmit = (ev) => {
        ev.preventDefault();
        const from = sheet.querySelector('#v42cHandoverFrom');
        const to = sheet.querySelector('#v42cHandoverTo');
        const summary = sheet.querySelector('#v42cHandoverSummary');
        addSharedHandover(from ? from.value : '', to ? to.value : '', summary ? summary.value : '');
      };
    }

    sheet.querySelectorAll('[data-v42c-ack-handover]').forEach((button) => {
      button.onclick = () => {
        const handoverId = button.getAttribute('data-v42c-ack-handover');
        if (handoverId) acknowledgeSharedHandover(handoverId);
      };
    });

    // Specialties Search & Handover/Tasks Editor
    const spSearch = sheet.querySelector('#v42cSpecSearchInput');
    if (spSearch) {
      spSearch.oninput = () => {
        state.specQuery = spSearch.value;
        const pos = spSearch.selectionStart;
        renderSheet();
        const nextInp = document.getElementById('v42cSpecSearchInput');
        if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch (e) {} }
      };
    }

    sheet.querySelectorAll('[data-v42c-edit-spec]').forEach((btn) => {
      btn.onclick = () => {
        state.editingSpecId = btn.getAttribute('data-v42c-edit-spec') || '';
        renderSheet();
      };
    });

    sheet.querySelectorAll('[data-v42c-open-spec]').forEach((btn) => {
      btn.onclick = () => {
        const sid = btn.getAttribute('data-v42c-open-spec');
        closeSheet();
        if (sid && window.V46Specialties && typeof window.V46Specialties.setActive === 'function') {
          window.V46Specialties.setActive(sid, { closeLauncher: true });
        }
      };
    });

    const closeEd = sheet.querySelector('#v42cCloseSpecEditor');
    if (closeEd) closeEd.onclick = () => { state.editingSpecId = ''; renderSheet(); };

    const saveHandoverBtn = sheet.querySelector('#v42cSaveHandoverBtn');
    if (saveHandoverBtn && state.editingSpecId) {
      saveHandoverBtn.onclick = () => {
        const ta = sheet.querySelector('#v42cSpecHandoverInput');
        const txt = ta ? clip(ta.value, 4000) : '';
        if (window.V46Specialties && window.V46Specialties.store) {
          window.V46Specialties.store.set('shift_handover_note', txt, state.editingSpecId);
        }
        toast('یادداشت تحویل شیفت ذخیره و در صف همگام‌سازی ابری قرار گرفت.');
        renderSheet();
      };
    }

    const updateTasksForSpec = (mutateFn) => {
      if (!state.editingSpecId || !window.V46Specialties || !window.V46Specialties.store) return;
      const cur = window.V46Specialties.store.get('shift_tasks', [], state.editingSpecId);
      const list = Array.isArray(cur) ? cur.slice() : [];
      mutateFn(list);
      window.V46Specialties.store.set('shift_tasks', sanitizeShiftTasks(list), state.editingSpecId);
      renderSheet();
    };

    const addTaskForm = sheet.querySelector('#v42cAddTaskForm');
    if (addTaskForm) {
      addTaskForm.onsubmit = (ev) => {
        ev.preventDefault();
        const inp = sheet.querySelector('#v42cNewTaskInput');
        const txt = inp ? clip(inp.value, 220) : '';
        if (!txt) return;
        updateTasksForSpec((list) => {
          list.unshift({ id: sanitizeId('t_' + Date.now(), 't'), text: txt, done: false, updatedAt: getJalaliNow(true) });
        });
      };
    }

    sheet.querySelectorAll('[data-v42c-toggle-task]').forEach((cb) => {
      cb.onchange = () => {
        const idx = Number(cb.getAttribute('data-v42c-toggle-task'));
        updateTasksForSpec((list) => {
          if (list[idx]) list[idx].done = Boolean(cb.checked);
        });
      };
    });

    sheet.querySelectorAll('[data-v42c-del-task]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-v42c-del-task'));
        updateTasksForSpec((list) => {
          if (idx >= 0 && idx < list.length) list.splice(idx, 1);
        });
      };
    });

    // Archive Filters, Search & Copy
    sheet.querySelectorAll('[data-v42c-arch]').forEach((btn) => {
      btn.onclick = () => {
        state.archiveFilter = btn.getAttribute('data-v42c-arch') || 'all';
        renderSheet();
      };
    });

    const archSearch = sheet.querySelector('#v42cArchSearchInput');
    if (archSearch) {
      archSearch.oninput = () => {
        state.archiveQuery = archSearch.value;
        const pos = archSearch.selectionStart;
        renderSheet();
        const nextInp = document.getElementById('v42cArchSearchInput');
        if (nextInp) { nextInp.focus(); try { nextInp.setSelectionRange(pos, pos); } catch (e) {} }
      };
    }

    sheet.querySelectorAll('[data-v42c-copy-idx]').forEach((btn) => {
      btn.onclick = () => {
        const row = btn.closest('.v42c-row-item');
        const bodyEl = row && row.querySelector('.v42c-row-body');
        const text = bodyEl ? bodyEl.textContent : '';
        if (!text) return;
        if (typeof window.copyTextReliable === 'function') window.copyTextReliable(text, 'متن آرشیو کپی شد');
        else if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => toast('متن آرشیو کپی شد')).catch(() => {});
      };
    });
  }

  function renderAllViews() {
    ensureHeaderButton();
    cleanupLegacyWardChatCard();
    renderSettingsCloudCard();
    renderSheet();
  }

  // --------------------------------------------------------------------------
  // Bootstrap & Public API
  // --------------------------------------------------------------------------
  function init() {
    const savedMeta = lsGet(LS.CLOUD_META, null);
    if (savedMeta && savedMeta.lastSyncAt) state.lastSyncAt = savedMeta.lastSyncAt;

    installStorageSyncBus();
    renderAllViews();
    bootFirebase();

    setTimeout(() => {
      renderAllViews();
    }, 600);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeSheet();
    });

    window.V42Cloud = {
      version: '51.0',
      openSheet,
      openModal: openSheet,
      closeSheet,
      signIn: signInWithGoogle,
      signOut: signOutUser,
      syncNow: () => syncAllPersonalVault(false),
      restoreAll: restoreFullVaultToDevice,
      scheduleAutoSync,
      notifyLocalChange,
      syncSpecialties: () => (state.user && state.db ? syncSpecialtyStatesToCloud() : Promise.resolve(0)),
      syncAccreditation: () => {
        if (state.user && state.db) {
          dirtyDomains.add('accreditation');
          scheduleFlush(1200);
        }
      },
      upsertCustomPolicy: upsertCustomPolicyToCloud,
      deleteCustomPolicy: deleteCustomPolicyFromCloud,
      getFirebaseContext: () => ({
        fb: state.fb,
        auth: state.auth,
        db: state.db,
        user: state.user,
        online: state.online,
        sdkReady: state.sdkReady
      }),
      getIdToken: (forceRefresh = false) => (
        state.user && typeof state.user.getIdToken === 'function'
          ? state.user.getIdToken(Boolean(forceRefresh)).catch(() => '')
          : Promise.resolve('')
      ),
      getCoverageReport: getCoverageSummary,
      getStatus: () => ({
        signedIn: Boolean(state.user),
        online: state.online,
        syncing: state.syncing,
        wardId: state.profile ? clip(state.profile.activeWardId || '', 128) : ''
      }),
      getState: () => {
        const cov = getCoverageSummary();
        return {
          sdkReady: state.sdkReady,
          online: state.online,
          signedIn: Boolean(state.user),
          uid: state.user ? state.user.uid : '',
          lastSyncAt: state.lastSyncAt,
          counts: {
            reports: cov.reportsCount,
            charts: cov.chartsCount,
            errors: cov.errorsCount,
            customPolicies: cov.policiesCount,
            specialtyStates: cov.syncedSpecsCount,
            aiInterpret: cov.aiInterpCount,
            aiChat: cov.aiChatCount,
            code99: cov.code99Count,
            studios3d: cov.studios3dCount,
            library: cov.libraryCount
          }
        };
      }
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 60));
  } else {
    setTimeout(init, 60);
  }
})();

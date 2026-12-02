/* ============================================================================
 * Cardiac Nursing System v42.4 — Firebase Cloud Vault & Live CCU Sync Engine
 * - Google Sign-In (signInWithPopup ONLY)
 * - Offline-First Firestore persistentLocalCache (with databaseId)
 * - Strict Personal Nurse Vault (/users/{uid}/...) for PII charts, reports,
 *   Kardex, NCC MERP hospital errors & settings/HIS/custom meds/contacts
 * - Opt-in Shared CCU Ward Room (/wards/{wardId}/...) for live bed board sync,
 *   real-time ward chat, and urgent pinnable team alerts
 * - Strict Blueprint Validation + Structured FirestoreErrorInfo handling
 * ============================================================================ */
(function () {
  'use strict';

  const LS = {
    BEDS: 'V37_WARD_BEDS',
    REPORTS: 'HEART_WARD_FINAL_DB_V2',
    CHARTS_LIB: 'CARDIAC_CONTINUOUS_REPORTS_LIB_V16',
    CHART_ACTIVE: 'CARDIAC_CONTINUOUS_REPORT_ACTIVE_V16',
    PROCS: 'CARDIAC_REPORT_PENDING_PROCS_V16',
    ATTACHED: 'CARDIAC_REPORT_ATTACHED_CALCS_V15',
    NURSE_PROF: 'CARDIAC_REPORT_NURSE_PROFILE_V16',
    ERR_FEED: 'CARDIAC_ERROR_BRIDGE_FEED_V11',
    THEME_V41: 'V41_THEME_ID',
    THEME_V12: 'CARDIAC_APP_THEME_V12',
    SCALE: 'V41_FONT_SCALE',
    MOTION: 'V41_MOTION_LEVEL',
    HIS: 'HEART_WARD_HIS_CODES',
    CUSTOM_MEDS: 'HEART_WARD_DRUG_CUSTOM_V2',
    DOCTORS: 'HEART_WARD_DOCTORS',
    EMERG_DIALS: 'V40_EMERGENCY_DIALS',
    STAFF: 'HEART_WARD_STAFF_CONTACTS',
    CLOUD_META: 'V42_FIREBASE_CLOUD_META',
    ACCRED_STATE: 'V44_ACCREDITATION_STATE_V1',
    CUSTOM_POLICIES: 'V44_CUSTOM_HOSPITAL_POLICIES_V1'
  };

  const OperationType = Object.freeze({
    CREATE: 'create',
    UPDATE: 'update',
    DELETE: 'delete',
    LIST: 'list',
    GET: 'get',
    WRITE: 'write'
  });

  const ALLOWED_THEMES = new Set(['clinical-night', 'pearl-light', 'cardiac-emerald', 'oled-night']);
  const ALLOWED_MOTION = new Set(['full', 'balanced', 'low']);
  const ALLOWED_BED_STATUS = new Set(['stable', 'watch', 'crit']);
  const ALLOWED_ALERT_SEV = new Set(['info', 'urgent', 'critical']);
  const ALLOWED_ERR_STATUS = new Set(['recorded', 'reviewed', 'closed']);
  const ALLOWED_ACCRED_LEVELS = new Set(['all', 'internal', 'provincial', 'national']);
  const ALLOWED_ACCRED_AXES = new Set([
    'clinical_care', 'patient_safety_ipsg', 'meds_equipment',
    'infection_control', 'patient_rights', 'management_leadership'
  ]);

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
    syncing: false,
    pendingWrites: false,
    lastSyncAt: '',
    lastError: '',
    activeTab: 'vault', // 'vault' | 'ward' | 'chat'
    activeWardId: '',
    wardRoom: null,
    wardMembers: [],
    wardBeds: [],
    wardMessages: [],
    wardAlerts: [],
    cloudReports: [],
    cloudCharts: [],
    cloudErrors: [],
    cloudCustomPolicies: [],
    cloudSpecialtyStates: [],
    cloudSettingsUpdatedAt: null
  };

  const ALLOWED_SPECIALTIES = new Set([
    'cardio', 'icu', 'er', 'medsurg', 'peds',
    'or', 'obgyn', 'dialysis', 'oncology', 'neuro',
    'ortho', 'psych', 'infectious'
  ]);

  const unsubscribers = {
    personal: [],
    ward: []
  };

  let autoSyncTimer = null;
  let suppressLocalBedSync = false;

  // --------------------------------------------------------------------------
  // Helpers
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

  function lsSet(key, value) {
    try {
      localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
      return true;
    } catch (e) {
      return false;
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

  function sanitizeJoinCode(raw) {
    return String(raw || '').toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12);
  }

  function generateJoinCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let out = 'CCU';
    for (let i = 0; i < 4; i++) {
      out += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return out;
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

  function sanitizeFlatMap(obj, maxKeys, maxValLen) {
    const out = {};
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return out;
    const keys = Object.keys(obj).slice(0, maxKeys);
    for (const k of keys) {
      const key = clip(k, 48);
      if (!key) continue;
      const v = obj[k];
      if (typeof v === 'number' && Number.isFinite(v)) out[key] = v;
      else if (typeof v === 'boolean') out[key] = v;
      else if (v !== null && v !== undefined) out[key] = clip(v, maxValLen || 200);
    }
    return out;
  }

  function sanitizeMapList(arr, maxItems, maxKeys) {
    if (!Array.isArray(arr)) return [];
    const result = [];
    for (let i = 0; i < arr.length && result.length < maxItems; i++) {
      const item = arr[i];
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        result.push(sanitizeFlatMap(item, maxKeys || 10, 220));
      } else if (typeof item === 'string' && item.trim()) {
        result.push({ label: clip(item, 180) });
      }
    }
    return result;
  }

  function sanitizeStringList(arr, maxItems, maxLen) {
    if (!Array.isArray(arr)) return [];
    const out = [];
    for (let i = 0; i < arr.length && out.length < maxItems; i++) {
      const s = clip(typeof arr[i] === 'object' && arr[i] ? (arr[i].name || arr[i].label || arr[i].title || '') : arr[i], maxLen || 140);
      if (s) out.push(s);
    }
    return out;
  }

  function sanitizeWorkspaceValue(val, depth) {
    const level = depth || 0;
    if (val === null || val === undefined) return '';
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return Number.isFinite(val) ? Math.round(val * 1000) / 1000 : 0;
    if (typeof val === 'string') return clip(val, 2000);
    if (level >= 3) return clip(String(val), 240);
    if (Array.isArray(val)) {
      return val.slice(0, 40).map((item) => sanitizeWorkspaceValue(item, level + 1));
    }
    if (typeof val === 'object') {
      const out = {};
      const keys = Object.keys(val).slice(0, 40);
      for (const rawKey of keys) {
        const key = clip(rawKey, 64);
        if (!key) continue;
        const v = val[rawKey];
        if (v === undefined || typeof v === 'function') continue;
        out[key] = sanitizeWorkspaceValue(v, level + 1);
      }
      return out;
    }
    return clip(String(val), 240);
  }

  function getDisplayName() {
    if (state.profile && state.profile.displayName) return clip(state.profile.displayName, 120);
    if (state.user && state.user.displayName) return clip(state.user.displayName, 120);
    const localProf = lsGet(LS.NURSE_PROF, null);
    if (localProf && localProf.name) return clip(localProf.name, 120);
    if (state.user && state.user.email) return clip(state.user.email.split('@')[0], 120);
    return 'پرستار CCU';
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
    const serialized = JSON.stringify(errInfo);
    console.error('Firestore Error: ', serialized);

    const code = (error && error.code) ? String(error.code) : '';
    if (code === 'permission-denied') {
      state.lastError = 'عدم مجوز دسترسی در فضای ابری (بررسی عضویت یا ورود مجدد لازم است).';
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
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js')
      ]);
      return { ...appMod, ...authMod, ...fsMod };
    }
  }

  async function testConnection() {
    if (!state.db || !state.fb) return;
    try {
      await state.fb.getDocFromServer(state.fb.doc(state.db, 'test', 'connection'));
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
        state.lastError = 'ارتباط با سرور فایربیس برقرار نشد (حالت آفلاین فعال است).';
      }
      // permission-denied on test/connection confirms live server reachability under default-deny rules.
    }
  }

  async function bootFirebase() {
    try {
      const resp = await fetch('./firebase-applet-config.json', { cache: 'no-cache' });
      if (!resp.ok) throw new Error('firebase-applet-config.json unavailable (' + resp.status + ')');
      const config = await resp.json();
      if (!config || !config.apiKey || !config.projectId) {
        throw new Error('پیکربندی فایربیس ناقص است.');
      }

      const fb = await loadFirebaseModules();
      const app = fb.getApps && fb.getApps().length ? fb.getApps()[0] : fb.initializeApp(config);
      const auth = fb.getAuth(app);

      let db;
      try {
        db = fb.initializeFirestore(
          app,
          {
            localCache: fb.persistentLocalCache({
              tabManager: fb.persistentMultipleTabManager()
            })
          },
          config.firestoreDatabaseId
        );
      } catch (cacheErr) {
        db = fb.getFirestore(app, config.firestoreDatabaseId);
      }

      state.config = config;
      state.fb = fb;
      state.app = app;
      state.auth = auth;
      state.db = db;
      state.sdkReady = true;
      state.sdkError = '';

      testConnection();

      fb.onAuthStateChanged(auth, async (user) => {
        clearPersonalListeners();
        clearWardListeners();

        state.user = user || null;
        state.profile = null;
        state.wardRoom = null;
        state.wardMembers = [];
        state.wardBeds = [];
        state.wardMessages = [];
        state.wardAlerts = [];
        state.cloudReports = [];
        state.cloudCharts = [];
        state.cloudErrors = [];
        state.cloudCustomPolicies = [];
        state.cloudSpecialtyStates = [];
        state.activeWardId = '';
        state.lastError = '';

        if (user) {
          await ensureNurseProfile(user);
          attachPersonalListeners(user.uid);
          if (state.activeWardId) {
            attachWardListeners(state.activeWardId);
          }
        }
        renderAllViews();
      });

      renderAllViews();
    } catch (err) {
      state.sdkReady = false;
      state.sdkError = err instanceof Error ? err.message : String(err);
      console.warn('[V42Cloud] Firebase boot deferred:', state.sdkError);
      renderAllViews();
    }
  }

  // --------------------------------------------------------------------------
  // Auth Actions (Google signInWithPopup ONLY)
  // --------------------------------------------------------------------------
  async function signInWithGoogle() {
    if (!state.sdkReady || !state.auth || !state.fb) {
      toast('سرویس ابری هنوز آماده نشده است؛ لطفاً چند لحظه بعد دوباره تلاش کنید.');
      return;
    }
    try {
      state.lastError = '';
      const provider = new state.fb.GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const res = await state.fb.signInWithPopup(state.auth, provider);
      if (res && res.user) {
        toast('ورود به فضای ابری با حساب ' + (res.user.displayName || res.user.email) + ' انجام شد');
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
      clearWardListeners();
      await state.fb.signOut(state.auth);
      toast('از حساب ابری خارج شدید؛ داده‌های محلی دستگاه همچنان در دسترس هستند.');
      renderAllViews();
    } catch (err) {
      state.lastError = 'خطا در خروج از حساب ابری.';
      renderAllViews();
    }
  }

  // --------------------------------------------------------------------------
  // Personal Vault Profile & Real-Time Listeners
  // --------------------------------------------------------------------------
  function clearPersonalListeners() {
    while (unsubscribers.personal.length) {
      const fn = unsubscribers.personal.pop();
      try { fn(); } catch (e) {}
    }
  }

  function clearWardListeners() {
    while (unsubscribers.ward.length) {
      const fn = unsubscribers.ward.pop();
      try { fn(); } catch (e) {}
    }
  }

  async function ensureNurseProfile(user) {
    const path = 'users/' + user.uid + '/private/profile';
    const ref = state.fb.doc(state.db, 'users', user.uid, 'private', 'profile');
    try {
      const snap = await state.fb.getDoc(ref);
      if (snap.exists()) {
        const data = snap.data();
        state.profile = data;
        state.activeWardId = data.activeWardId || '';
      } else {
        const initial = {
          uid: user.uid,
          displayName: clip(user.displayName || (user.email ? user.email.split('@')[0] : 'پرستار CCU'), 120),
          email: clip(user.email || '', 160),
          wardName: 'CCU',
          activeWardId: '',
          autoSync: true,
          createdAt: state.fb.serverTimestamp(),
          updatedAt: state.fb.serverTimestamp()
        };
        await state.fb.setDoc(ref, initial);
        state.profile = initial;
        state.activeWardId = '';
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    }
  }

  function attachPersonalListeners(uid) {
    const { doc, collection, query, orderBy, limit, onSnapshot } = state.fb;

    // 1. Profile
    const profPath = 'users/' + uid + '/private/profile';
    unsubscribers.personal.push(
      onSnapshot(
        doc(state.db, 'users', uid, 'private', 'profile'),
        { includeMetadataChanges: true },
        (snap) => {
          state.pendingWrites = Boolean(snap.metadata && snap.metadata.hasPendingWrites);
          if (snap.exists()) {
            const data = snap.data();
            const prevWard = state.activeWardId;
            state.profile = data;
            state.activeWardId = data.activeWardId || '';
            if (state.activeWardId && state.activeWardId !== prevWard) {
              attachWardListeners(state.activeWardId);
            } else if (!state.activeWardId && prevWard) {
              clearWardListeners();
              state.wardRoom = null;
              state.wardMembers = [];
              state.wardBeds = [];
              state.wardMessages = [];
              state.wardAlerts = [];
            }
          }
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.GET, profPath)
      )
    );

    // 2. Settings
    const setPath = 'users/' + uid + '/private/settings';
    unsubscribers.personal.push(
      onSnapshot(
        doc(state.db, 'users', uid, 'private', 'settings'),
        (snap) => {
          if (snap.exists()) {
            const d = snap.data();
            state.cloudSettingsUpdatedAt = d.updatedAt || null;
          }
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.GET, setPath)
      )
    );

    // 3. Reports Archive
    const repPath = 'users/' + uid + '/reports';
    unsubscribers.personal.push(
      onSnapshot(
        query(collection(state.db, 'users', uid, 'reports'), orderBy('updatedAt', 'desc'), limit(60)),
        (snap) => {
          state.cloudReports = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, repPath)
      )
    );

    // 4. Continuous Charts & Kardex
    const chPath = 'users/' + uid + '/charts';
    unsubscribers.personal.push(
      onSnapshot(
        query(collection(state.db, 'users', uid, 'charts'), orderBy('updatedAt', 'desc'), limit(40)),
        (snap) => {
          state.cloudCharts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, chPath)
      )
    );

    // 5. Confidential Hospital Errors (NCC MERP)
    const errPath = 'users/' + uid + '/errors';
    unsubscribers.personal.push(
      onSnapshot(
        query(collection(state.db, 'users', uid, 'errors'), orderBy('updatedAt', 'desc'), limit(60)),
        (snap) => {
          state.cloudErrors = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, errPath)
      )
    );

    // 6. Accreditation Readiness & Weak-Point State
    const accStatePath = 'users/' + uid + '/accreditation/state';
    unsubscribers.personal.push(
      onSnapshot(
        doc(state.db, 'users', uid, 'accreditation', 'state'),
        (snap) => {
          if (snap.exists() && window.V44Accreditation && typeof window.V44Accreditation.applyCloudState === 'function') {
            window.V44Accreditation.applyCloudState(snap.data());
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, accStatePath)
      )
    );

    // 7. Custom Hospital Accreditation Policies
    const cpolPath = 'users/' + uid + '/customPolicies';
    unsubscribers.personal.push(
      onSnapshot(
        query(collection(state.db, 'users', uid, 'customPolicies'), orderBy('updatedAt', 'desc'), limit(60)),
        (snap) => {
          state.cloudCustomPolicies = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          if (window.V44Accreditation && typeof window.V44Accreditation.applyCloudCustomPolicies === 'function') {
            window.V44Accreditation.applyCloudCustomPolicies(state.cloudCustomPolicies);
          }
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, cpolPath)
      )
    );

    // 8. Isolated Per-Specialty Workspace States (All 13 Specialties)
    const specPath = 'users/' + uid + '/specialtyStates';
    unsubscribers.personal.push(
      onSnapshot(
        query(collection(state.db, 'users', uid, 'specialtyStates'), limit(20)),
        (snap) => {
          state.cloudSpecialtyStates = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          if (!state.syncing && window.V46Specialties && window.V46Specialties.store && typeof window.V46Specialties.store.importSpecialtySnapshot === 'function') {
            state.cloudSpecialtyStates.forEach((docData) => {
              const sid = docData.specialtyId || docData.id;
              if (ALLOWED_SPECIALTIES.has(sid)) {
                window.V46Specialties.store.importSpecialtySnapshot(sid, docData);
              }
            });
          }
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, specPath)
      )
    );
  }

  // --------------------------------------------------------------------------
  // Personal Vault Push & Restore Engines
  // --------------------------------------------------------------------------
  async function syncSettingsToCloud() {
    if (!state.user || !state.db) return false;
    const uid = state.user.uid;
    const path = 'users/' + uid + '/private/settings';
    const rawTheme = localStorage.getItem(LS.THEME_V41) || 'clinical-night';
    const theme = ALLOWED_THEMES.has(rawTheme) ? rawTheme : 'clinical-night';
    const fontScale = mapScaleToNum(localStorage.getItem(LS.SCALE) || 'md');
    const motionMode = mapMotionToCloud(localStorage.getItem(LS.MOTION) || 'lively');

    const hisRaw = lsGet(LS.HIS, []);
    const customMedsRaw = lsGet(LS.CUSTOM_MEDS, []);
    const doctorsRaw = lsGet(LS.DOCTORS, []);
    const dialsRaw = lsGet(LS.EMERG_DIALS, []);
    const staffRaw = lsGet(LS.STAFF, []);

    const payload = {
      uid,
      theme,
      fontScale: toNum(fontScale, 0.8, 1.5, 1.0),
      motionMode: ALLOWED_MOTION.has(motionMode) ? motionMode : 'full',
      hisCodes: sanitizeMapList(Array.isArray(hisRaw) ? hisRaw : Object.values(hisRaw || {}), 120, 8),
      customMeds: sanitizeMapList(Array.isArray(customMedsRaw) ? customMedsRaw : Object.values(customMedsRaw || {}), 100, 10),
      doctors: sanitizeStringList(doctorsRaw, 80, 120),
      emergencyDials: sanitizeMapList(dialsRaw, 40, 8),
      staffContacts: sanitizeMapList(staffRaw, 80, 10),
      updatedAt: state.fb.serverTimestamp()
    };

    try {
      const ref = state.fb.doc(state.db, 'users', uid, 'private', 'settings');
      const existing = await state.fb.getDoc(ref);
      if (existing.exists()) {
        await state.fb.updateDoc(ref, {
          theme: payload.theme,
          fontScale: payload.fontScale,
          motionMode: payload.motionMode,
          hisCodes: payload.hisCodes,
          customMeds: payload.customMeds,
          doctors: payload.doctors,
          emergencyDials: payload.emergencyDials,
          staffContacts: payload.staffContacts,
          updatedAt: state.fb.serverTimestamp()
        });
      } else {
        await state.fb.setDoc(ref, {
          ...payload,
          createdAt: state.fb.serverTimestamp()
        });
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function restoreSettingsFromCloud() {
    if (!state.user || !state.db) return false;
    const uid = state.user.uid;
    const path = 'users/' + uid + '/private/settings';
    try {
      const snap = await state.fb.getDoc(state.fb.doc(state.db, 'users', uid, 'private', 'settings'));
      if (!snap.exists()) {
        toast('تنظیمات پشتیبان‌گیری‌شده‌ای در فضای ابری ثبت نشده است.');
        return false;
      }
      const d = snap.data();
      if (d.theme && ALLOWED_THEMES.has(d.theme)) {
        lsSet(LS.THEME_V41, d.theme);
        if (window.V41 && typeof window.V41.applyTheme === 'function') {
          window.V41.applyTheme(d.theme, true);
        }
      }
      if (typeof d.fontScale === 'number') {
        lsSet(LS.SCALE, mapNumToScale(d.fontScale));
      }
      if (d.motionMode) {
        lsSet(LS.MOTION, mapMotionFromCloud(d.motionMode));
      }
      if (Array.isArray(d.hisCodes) && d.hisCodes.length) lsSet(LS.HIS, d.hisCodes);
      if (Array.isArray(d.customMeds) && d.customMeds.length) lsSet(LS.CUSTOM_MEDS, d.customMeds);
      if (Array.isArray(d.doctors) && d.doctors.length) lsSet(LS.DOCTORS, d.doctors);
      if (Array.isArray(d.emergencyDials) && d.emergencyDials.length) lsSet(LS.EMERG_DIALS, d.emergencyDials);
      if (Array.isArray(d.staffContacts) && d.staffContacts.length) lsSet(LS.STAFF, d.staffContacts);
      toast('تنظیمات، تم، کدهای HIS و داروهای اختصاصی از فضای ابری بازیابی شدند');
      renderAllViews();
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, path);
      return false;
    }
  }

  async function syncReportsToCloud() {
    if (!state.user || !state.db) return 0;
    const uid = state.user.uid;
    const localReports = lsGet(LS.REPORTS, []);
    if (!Array.isArray(localReports) || !localReports.length) return 0;

    let synced = 0;
    const slice = localReports.slice(0, 30);
    for (let i = 0; i < slice.length; i++) {
      const r = slice[i] || {};
      const reportId = sanitizeId(r.id || r.reportId || ('rep_' + (r.date || i) + '_' + (r.bed || i)), 'rep');
      const path = 'users/' + uid + '/reports/' + reportId;
      const ref = state.fb.doc(state.db, 'users', uid, 'reports', reportId);
      const narrative = clip(r.narrative || r.text || r.report || r.notes || r.summary || 'گزارش شیفت پرستاری ثبت‌شده', 12000);
      const jalaliDate = clip(r.jalaliDate || r.date || getJalaliNow(false), 40) || getJalaliNow(false);

      const mutable = {
        patientName: clip(r.patientName || r.patient || r.name || '', 140),
        bedNo: clip(r.bedNo || r.bed || '', 40),
        shiftType: clip(r.shiftType || r.shift || 'شیفت', 40),
        jalaliDate,
        diagnosis: clip(r.diagnosis || r.dx || '', 240),
        narrative,
        vitals: sanitizeFlatMap(r.vitals || { bp: r.bp, hr: r.hr || r.pr, spo2: r.spo2, temp: r.temp, rr: r.rr }, 20, 60),
        scores: sanitizeFlatMap(r.scores || { morse: r.morse, braden: r.braden, rass: r.rass, nrs: r.nrs, news2: r.news2 }, 16, 40),
        ivStatus: clip(r.ivStatus || r.iv || '', 240),
        procedures: sanitizeStringList(r.procedures || r.procs || [], 20, 120),
        updatedAt: state.fb.serverTimestamp()
      };

      try {
        const snap = await state.fb.getDoc(ref);
        if (snap.exists()) {
          await state.fb.updateDoc(ref, mutable);
        } else {
          await state.fb.setDoc(ref, {
            uid,
            reportId,
            ...mutable,
            createdAt: state.fb.serverTimestamp()
          });
        }
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }
    return synced;
  }

  async function syncChartsToCloud() {
    if (!state.user || !state.db) return 0;
    const uid = state.user.uid;
    const lib = lsGet(LS.CHARTS_LIB, []);
    const active = lsGet(LS.CHART_ACTIVE, null);
    const pendingProcs = lsGet(LS.PROCS, []);
    const attachedCalcs = lsGet(LS.ATTACHED, []);

    const list = Array.isArray(lib) ? [...lib] : [];
    if (active && typeof active === 'object') {
      const activeId = active.id || active.chartId || 'active_chart';
      if (!list.some((c) => (c && (c.id || c.chartId)) === activeId)) {
        list.unshift({ ...active, id: activeId });
      }
    }

    let synced = 0;
    const slice = list.slice(0, 20);
    for (let i = 0; i < slice.length; i++) {
      const c = slice[i] || {};
      const chartId = sanitizeId(c.id || c.chartId || ('chart_' + i), 'chart');
      const path = 'users/' + uid + '/charts/' + chartId;
      const ref = state.fb.doc(state.db, 'users', uid, 'charts', chartId);
      const jalaliDate = clip(c.jalaliDate || c.date || getJalaliNow(false), 40) || getJalaliNow(false);

      const mutable = {
        patientName: clip(c.patientName || c.adm_name || c.name || '', 140),
        bedNo: clip(c.bedNo || c.bed || '', 40),
        jalaliDate,
        kardexText: clip(c.kardexText || c.kardex || '', 6000),
        admissionNotes: clip(c.admissionNotes || c.adm_notes || '', 8000),
        shiftNotes: clip(c.shiftNotes || c.dur_notes || c.notes || '', 12000),
        nurseName: clip(c.nurseName || getDisplayName(), 120),
        pendingProcs: sanitizeMapList(c.pendingProcs || (i === 0 ? pendingProcs : []), 20, 8),
        attachedCalcs: sanitizeMapList(c.attachedCalcs || (i === 0 ? attachedCalcs : []), 20, 8),
        updatedAt: state.fb.serverTimestamp()
      };

      try {
        const snap = await state.fb.getDoc(ref);
        if (snap.exists()) {
          await state.fb.updateDoc(ref, mutable);
        } else {
          await state.fb.setDoc(ref, {
            uid,
            chartId,
            ...mutable,
            createdAt: state.fb.serverTimestamp()
          });
        }
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }
    return synced;
  }

  async function syncErrorsToCloud() {
    if (!state.user || !state.db) return 0;
    const uid = state.user.uid;
    const feed = lsGet(LS.ERR_FEED, []);
    if (!Array.isArray(feed) || !feed.length) return 0;

    let synced = 0;
    const slice = feed.slice(0, 30);
    for (let i = 0; i < slice.length; i++) {
      const e = slice[i] || {};
      const errorId = sanitizeId(e.id || e.errorId || ('err_' + (e.timestamp || i)), 'err');
      const path = 'users/' + uid + '/errors/' + errorId;
      const ref = state.fb.doc(state.db, 'users', uid, 'errors', errorId);
      const summary = clip(e.summary || e.description || e.title || e.text || 'گزارش ایمنی بیمار و خطای بالینی', 4000) || 'گزارش ایمنی بیمار';
      const nccMerp = clip(e.nccMerp || e.ncc || e.severity || 'C', 16) || 'C';
      const jalaliDate = clip(e.jalaliDate || e.date || getJalaliNow(false), 40) || getJalaliNow(false);

      const mutable = {
        shiftType: clip(e.shiftType || e.shift || '', 40),
        wardName: clip(e.wardName || e.ward || 'CCU', 120),
        category: clip(e.category || e.type || 'ایمنی دارو/مراقبت', 160),
        nccMerp,
        neverEvent: Boolean(e.neverEvent || e.isNeverEvent),
        ipsgGoal: clip(e.ipsgGoal || e.ipsg || '', 160),
        summary,
        correctiveAction: clip(e.correctiveAction || e.action || '', 3000),
        updatedAt: state.fb.serverTimestamp()
      };

      try {
        const snap = await state.fb.getDoc(ref);
        if (snap.exists()) {
          const cur = snap.data();
          if (cur.status !== 'closed') {
            await state.fb.updateDoc(ref, {
              ...mutable,
              status: cur.status || 'recorded'
            });
          }
        } else {
          await state.fb.setDoc(ref, {
            uid,
            errorId,
            jalaliDate,
            ...mutable,
            status: 'recorded',
            createdAt: state.fb.serverTimestamp()
          });
        }
        synced++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }
    return synced;
  }

  async function updateErrorStatus(errorId, nextStatus) {
    if (!state.user || !state.db || !ALLOWED_ERR_STATUS.has(nextStatus)) return;
    const uid = state.user.uid;
    const path = 'users/' + uid + '/errors/' + errorId;
    try {
      await state.fb.updateDoc(state.fb.doc(state.db, 'users', uid, 'errors', errorId), {
        status: nextStatus,
        updatedAt: state.fb.serverTimestamp()
      });
      toast('وضعیت گزارش خطا به «' + translateErrorStatus(nextStatus) + '» به‌روزرسانی شد');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function deleteCloudItem(subcol, docId) {
    if (!state.user || !state.db) return;
    const uid = state.user.uid;
    const path = 'users/' + uid + '/' + subcol + '/' + docId;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'users', uid, subcol, docId));
      toast('مورد انتخاب‌شده از فضای ابری حذف شد');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  function restoreReportToLocal(item) {
    const reports = lsGet(LS.REPORTS, []);
    const list = Array.isArray(reports) ? reports : [];
    const mapped = {
      id: item.reportId || item.id,
      patientName: item.patientName || '',
      bed: item.bedNo || '',
      shift: item.shiftType || '',
      date: item.jalaliDate || getJalaliNow(false),
      diagnosis: item.diagnosis || '',
      narrative: item.narrative || '',
      vitals: item.vitals || {},
      scores: item.scores || {},
      ivStatus: item.ivStatus || '',
      procedures: item.procedures || []
    };
    const idx = list.findIndex((r) => r && (r.id === mapped.id || r.reportId === mapped.id));
    if (idx >= 0) list[idx] = mapped;
    else list.unshift(mapped);
    lsSet(LS.REPORTS, list);
    if (window.V41 && typeof window.V41.refreshHome === 'function') window.V41.refreshHome();
    toast('گزارش پرستاری در آرشیو دستگاه بازیابی شد');
  }

  function restoreChartToLocal(item) {
    const lib = lsGet(LS.CHARTS_LIB, []);
    const list = Array.isArray(lib) ? lib : [];
    const mapped = {
      id: item.chartId || item.id,
      patientName: item.patientName || '',
      bedNo: item.bedNo || '',
      jalaliDate: item.jalaliDate || getJalaliNow(false),
      kardexText: item.kardexText || '',
      admissionNotes: item.admissionNotes || '',
      shiftNotes: item.shiftNotes || '',
      nurseName: item.nurseName || ''
    };
    const idx = list.findIndex((c) => c && (c.id === mapped.id || c.chartId === mapped.id));
    if (idx >= 0) list[idx] = mapped;
    else list.unshift(mapped);
    lsSet(LS.CHARTS_LIB, list);
    lsSet(LS.CHART_ACTIVE, mapped);
    if (Array.isArray(item.pendingProcs)) lsSet(LS.PROCS, item.pendingProcs);
    if (Array.isArray(item.attachedCalcs)) lsSet(LS.ATTACHED, item.attachedCalcs);
    toast('برگ گزارش پیوسته و کاردکس روی دستگاه بازیابی شد');
  }

  async function syncAccreditationStateToCloud() {
    if (!state.user || !state.db) return false;
    const uid = state.user.uid;
    const path = 'users/' + uid + '/accreditation/state';
    const raw = (window.V44Accreditation && typeof window.V44Accreditation.getCloudPayload === 'function')
      ? window.V44Accreditation.getCloudPayload()
      : lsGet(LS.ACCRED_STATE, null);
    if (!raw || typeof raw !== 'object') return false;

    const activeLevel = ALLOWED_ACCRED_LEVELS.has(raw.activeLevel) ? raw.activeLevel : 'all';
    const mutable = {
      activeLevel,
      checklistStatus: sanitizeFlatMap(raw.checklistStatus || {}, 60, 24),
      checklistNotes: sanitizeFlatMap(raw.checklistNotes || {}, 60, 300),
      weakQuestionIds: sanitizeStringList(raw.weakQuestionIds || [], 80, 64),
      bookmarkedPolicyIds: sanitizeStringList(raw.bookmarkedPolicyIds || [], 120, 64),
      simStats: sanitizeFlatMap(raw.simStats || { answered: 0, correct: 0, streak: 0, aiSessions: 0 }, 10, 24),
      lastAuditDate: clip(raw.lastAuditDate || '', 40),
      readinessPct: toNum(raw.readinessPct, 0, 100, 0),
      updatedAt: state.fb.serverTimestamp()
    };

    try {
      const ref = state.fb.doc(state.db, 'users', uid, 'accreditation', 'state');
      const snap = await state.fb.getDoc(ref);
      if (snap.exists()) {
        await state.fb.updateDoc(ref, mutable);
      } else {
        await state.fb.setDoc(ref, {
          uid,
          ...mutable,
          createdAt: state.fb.serverTimestamp()
        });
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function upsertCustomPolicyToCloud(policy) {
    if (!state.user || !state.db || !policy) return false;
    const uid = state.user.uid;
    const policyId = sanitizeId(policy.policyId || policy.id || ('cpol_' + Date.now()), 'cpol');
    const path = 'users/' + uid + '/customPolicies/' + policyId;
    const axisId = ALLOWED_ACCRED_AXES.has(policy.axisId) ? policy.axisId : 'management_leadership';
    const rawLevels = Array.isArray(policy.levels) ? policy.levels.filter((l) => l === 'internal' || l === 'provincial' || l === 'national') : [];
    const levels = rawLevels.length ? rawLevels.slice(0, 3) : ['internal'];

    const mutable = {
      code: clip(policy.code || 'HOSP-CUSTOM', 40) || 'HOSP-CUSTOM',
      titleFa: clip(policy.titleFa || 'خط‌مشی اختصاصی', 200) || 'خط‌مشی اختصاصی',
      axisId,
      levels,
      keywords: sanitizeStringList(policy.keywords || [], 20, 48),
      oneLiner: clip(policy.oneLiner || (policy.summary30s && policy.summary30s.oneLiner) || 'خلاصه خط‌مشی بیمارستانی', 600) || 'خلاصه خط‌مشی',
      threeActions: sanitizeStringList(policy.threeActions || (policy.summary30s && policy.summary30s.threeActions) || [], 6, 260),
      evidenceChecked: clip(policy.evidenceChecked || (policy.summary30s && policy.summary30s.evidenceChecked) || '', 500),
      fullProtocol: clip(policy.fullProtocol || '', 4000),
      updatedAt: state.fb.serverTimestamp()
    };

    try {
      const ref = state.fb.doc(state.db, 'users', uid, 'customPolicies', policyId);
      const snap = await state.fb.getDoc(ref);
      if (snap.exists()) {
        await state.fb.updateDoc(ref, mutable);
      } else {
        await state.fb.setDoc(ref, {
          uid,
          policyId,
          ...mutable,
          createdAt: state.fb.serverTimestamp()
        });
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function deleteCustomPolicyFromCloud(policyId) {
    if (!state.user || !state.db || !policyId) return false;
    const uid = state.user.uid;
    const cleanId = sanitizeId(policyId, 'cpol');
    const path = 'users/' + uid + '/customPolicies/' + cleanId;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'users', uid, 'customPolicies', cleanId));
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
      return false;
    }
  }

  async function syncAllCustomPoliciesToCloud() {
    if (!state.user || !state.db) return 0;
    const list = (window.V44Accreditation && typeof window.V44Accreditation.getCustomPolicies === 'function')
      ? window.V44Accreditation.getCustomPolicies()
      : lsGet(LS.CUSTOM_POLICIES, []);
    if (!Array.isArray(list) || !list.length) return 0;
    let count = 0;
    for (const p of list.slice(0, 30)) {
      const ok = await upsertCustomPolicyToCloud(p);
      if (ok) count++;
    }
    return count;
  }

  async function syncSpecialtyStatesToCloud() {
    if (!state.user || !state.db) return 0;
    if (!window.V46Specialties || !window.V46Specialties.store || typeof window.V46Specialties.store.exportAllSpecialties !== 'function') {
      return 0;
    }
    const uid = state.user.uid;
    const allSnaps = window.V46Specialties.store.exportAllSpecialties();
    if (!allSnaps || typeof allSnaps !== 'object') return 0;

    let syncedCount = 0;
    const specIds = Object.keys(allSnaps).filter((id) => ALLOWED_SPECIALTIES.has(id));
    for (const specId of specIds) {
      const snap = allSnaps[specId];
      if (!snap || typeof snap !== 'object') continue;
      if (!snap.hasCustomData && (!snap.wardBeds || !snap.wardBeds.length) && !snap.handoverNote && (!snap.workspaceData || !Object.keys(snap.workspaceData).length)) {
        continue;
      }
      const path = 'users/' + uid + '/specialtyStates/' + specId;
      const bedCount = Math.max(1, Math.min(30, Math.round(toNum(snap.bedCount, 1, 30, 6))));
      const wardBeds = sanitizeMapList(Array.isArray(snap.wardBeds) ? snap.wardBeds : [], 30, 12);
      const handoverNote = clip(snap.handoverNote || '', 4000);
      const workspaceData = sanitizeWorkspaceValue(snap.workspaceData && typeof snap.workspaceData === 'object' ? snap.workspaceData : {}, 0);
      const mutable = {
        bedCount,
        wardBeds,
        handoverNote,
        workspaceData: (workspaceData && typeof workspaceData === 'object' && !Array.isArray(workspaceData)) ? workspaceData : {},
        updatedAt: state.fb.serverTimestamp()
      };

      try {
        const ref = state.fb.doc(state.db, 'users', uid, 'specialtyStates', specId);
        const existingSnap = await state.fb.getDoc(ref);
        if (existingSnap.exists()) {
          await state.fb.updateDoc(ref, mutable);
        } else {
          await state.fb.setDoc(ref, {
            uid,
            specialtyId: specId,
            ...mutable,
            createdAt: state.fb.serverTimestamp()
          });
        }
        syncedCount++;
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, path);
      }
    }
    return syncedCount;
  }

  async function syncAllPersonalVault(silent) {
    if (!state.user || !state.db) {
      if (!silent) toast('برای همگام‌سازی ابری ابتدا با حساب گوگل وارد شوید.');
      return;
    }
    if (state.syncing) return;
    state.syncing = true;
    state.lastError = '';
    renderAllViews();

    try {
      await syncSettingsToCloud();
      const [repCount, chCount, errCount, , , specCount] = await Promise.all([
        syncReportsToCloud(),
        syncChartsToCloud(),
        syncErrorsToCloud(),
        syncAccreditationStateToCloud(),
        syncAllCustomPoliciesToCloud(),
        syncSpecialtyStatesToCloud()
      ]);
      state.lastSyncAt = getJalaliNow(true);
      lsSet(LS.CLOUD_META, { lastSyncAt: state.lastSyncAt });
      if (!silent) {
        toast('همگام‌سازی انجام شد (' + repCount + ' گزارش، ' + chCount + ' پرونده، ' + errCount + ' خطا و ' + (specCount || 0) + ' بخش تخصصی)');
      }
    } finally {
      state.syncing = false;
      renderAllViews();
    }
  }

  function scheduleAutoSync() {
    if (!state.user || !state.sdkReady) return;
    if (state.profile && state.profile.autoSync === false) return;
    if (autoSyncTimer) clearTimeout(autoSyncTimer);
    autoSyncTimer = setTimeout(() => {
      autoSyncTimer = null;
      syncAllPersonalVault(true);
    }, 4500);
  }

  // --------------------------------------------------------------------------
  // Shared CCU Ward Room: Create, Join, Leave, Live Beds, Chat & Alerts
  // --------------------------------------------------------------------------
  async function createWardRoom(wardNameInput) {
    if (!state.user || !state.db) {
      toast('ابتدا با حساب گوگل وارد شوید.');
      return;
    }
    const name = clip(wardNameInput || 'بخش CCU قلب', 100);
    if (name.length < 2) {
      toast('نام اتاق بخش باید حداقل ۲ کاراکتر باشد.');
      return;
    }
    if (!state.profile) {
      await ensureNurseProfile(state.user);
    }
    const uid = state.user.uid;
    const ownerName = getDisplayName();
    const wardId = sanitizeId('ward_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), 'ward');
    const joinCode = generateJoinCode();

    const batch = state.fb.writeBatch(state.db);
    const wardRef = state.fb.doc(state.db, 'wards', wardId);
    const memberRef = state.fb.doc(state.db, 'wards', wardId, 'members', uid);
    const codeRef = state.fb.doc(state.db, 'wardCodes', joinCode);
    const profRef = state.fb.doc(state.db, 'users', uid, 'private', 'profile');

    batch.set(wardRef, {
      wardId,
      name,
      joinCode,
      ownerId: uid,
      ownerName,
      createdAt: state.fb.serverTimestamp(),
      updatedAt: state.fb.serverTimestamp()
    });
    batch.set(memberRef, {
      uid,
      wardId,
      displayName: ownerName,
      role: 'owner',
      joinedAt: state.fb.serverTimestamp(),
      updatedAt: state.fb.serverTimestamp()
    });
    batch.set(codeRef, {
      joinCode,
      wardId,
      wardName: name,
      ownerId: uid,
      createdAt: state.fb.serverTimestamp()
    });
    batch.update(profRef, {
      activeWardId: wardId,
      wardName: name,
      updatedAt: state.fb.serverTimestamp()
    });

    try {
      await batch.commit();
      state.activeWardId = wardId;
      attachWardListeners(wardId);
      toast('اتاق بخش «' + name + '» با کد دعوت ' + joinCode + ' ساخته شد');
      renderAllViews();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'wards/' + wardId);
    }
  }

  async function joinWardByCode(rawCode) {
    if (!state.user || !state.db) {
      toast('ابتدا با حساب گوگل وارد شوید.');
      return;
    }
    const code = sanitizeJoinCode(rawCode);
    if (code.length < 6) {
      toast('کد دعوت اتاق بخش باید حداقل ۶ کاراکتر انگلیسی و عدد باشد.');
      return;
    }
    if (!state.profile) {
      await ensureNurseProfile(state.user);
    }
    const uid = state.user.uid;
    const codePath = 'wardCodes/' + code;
    try {
      const codeSnap = await state.fb.getDoc(state.fb.doc(state.db, 'wardCodes', code));
      if (!codeSnap.exists()) {
        toast('اتاق بخشی با این کد دعوت پیدا نشد.');
        return;
      }
      const { wardId, wardName } = codeSnap.data();
      const memberRef = state.fb.doc(state.db, 'wards', wardId, 'members', uid);
      const memberSnap = await state.fb.getDoc(memberRef);
      if (!memberSnap.exists()) {
        await state.fb.setDoc(memberRef, {
          uid,
          wardId,
          displayName: getDisplayName(),
          role: 'nurse',
          joinedAt: state.fb.serverTimestamp(),
          updatedAt: state.fb.serverTimestamp()
        });
      }
      await state.fb.updateDoc(state.fb.doc(state.db, 'users', uid, 'private', 'profile'), {
        activeWardId: wardId,
        wardName: clip(wardName || 'CCU', 120),
        updatedAt: state.fb.serverTimestamp()
      });
      state.activeWardId = wardId;
      attachWardListeners(wardId);
      toast('با موفقیت به اتاق «' + (wardName || wardId) + '» پیوستید');
      renderAllViews();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, codePath);
    }
  }

  async function leaveActiveWard() {
    if (!state.user || !state.db || !state.activeWardId) return;
    const uid = state.user.uid;
    const wardId = state.activeWardId;
    clearWardListeners();
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'wards', wardId, 'members', uid));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, 'wards/' + wardId + '/members/' + uid);
    }
    try {
      await state.fb.updateDoc(state.fb.doc(state.db, 'users', uid, 'private', 'profile'), {
        activeWardId: '',
        updatedAt: state.fb.serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, 'users/' + uid + '/private/profile');
    }
    state.activeWardId = '';
    state.wardRoom = null;
    state.wardMembers = [];
    state.wardBeds = [];
    state.wardMessages = [];
    state.wardAlerts = [];
    toast('از اتاق مشترک بخش خارج شدید');
    renderAllViews();
  }

  function attachWardListeners(wardId) {
    clearWardListeners();
    if (!state.user || !state.db || !wardId) return;
    const { doc, collection, query, orderBy, limit, onSnapshot } = state.fb;

    // 1. Ward Room Metadata
    const roomPath = 'wards/' + wardId;
    unsubscribers.ward.push(
      onSnapshot(
        doc(state.db, 'wards', wardId),
        (snap) => {
          state.wardRoom = snap.exists() ? { id: snap.id, ...snap.data() } : null;
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.GET, roomPath)
      )
    );

    // 2. Members
    const memPath = 'wards/' + wardId + '/members';
    unsubscribers.ward.push(
      onSnapshot(
        collection(state.db, 'wards', wardId, 'members'),
        (snap) => {
          state.wardMembers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, memPath)
      )
    );

    // 3. Live CCU Beds
    const bedPath = 'wards/' + wardId + '/beds';
    unsubscribers.ward.push(
      onSnapshot(
        query(collection(state.db, 'wards', wardId, 'beds'), orderBy('updatedAt', 'desc'), limit(40)),
        { includeMetadataChanges: true },
        (snap) => {
          state.pendingWrites = Boolean(snap.metadata && snap.metadata.hasPendingWrites);
          state.wardBeds = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          applyWardBedsToLocalApp(state.wardBeds);
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, bedPath)
      )
    );

    // 4. Live Ward Chat Messages
    const msgPath = 'wards/' + wardId + '/messages';
    unsubscribers.ward.push(
      onSnapshot(
        query(collection(state.db, 'wards', wardId, 'messages'), orderBy('createdAt', 'desc'), limit(80)),
        (snap) => {
          state.wardMessages = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, msgPath)
      )
    );

    // 5. Urgent Pinnable Ward Alerts
    const alertPath = 'wards/' + wardId + '/alerts';
    unsubscribers.ward.push(
      onSnapshot(
        query(collection(state.db, 'wards', wardId, 'alerts'), orderBy('createdAt', 'desc'), limit(35)),
        (snap) => {
          state.wardAlerts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
          renderAllViews();
        },
        (err) => handleFirestoreError(err, OperationType.LIST, alertPath)
      )
    );
  }

  function applyWardBedsToLocalApp(wardBeds) {
    if (!Array.isArray(wardBeds) || !wardBeds.length) return;
    suppressLocalBedSync = true;
    try {
      const mapped = wardBeds.map((b) => ({
        id: b.bedId || b.id,
        bed: b.bedNo,
        name: b.caseCode || ('بیمار تخت ' + b.bedNo),
        st: b.status || 'stable',
        hr: b.hr != null ? b.hr : '',
        bp: b.bp || '',
        spo2: b.spo2 != null ? b.spo2 : '',
        rr: b.rr != null ? b.rr : '',
        temp: b.temp != null ? b.temp : '',
        news2: Number(b.news2) || 0,
        rhythm: b.rhythm || '',
        drips: b.drips || '',
        note: b.handoffNote || '',
        updatedBy: b.updatedByName || ''
      }));
      lsSet(LS.BEDS, mapped);
      if (window.V37 && typeof window.V37.renderBeds === 'function') {
        try { window.V37.renderBeds(); } catch (e) {}
      }
      if (window.V39 && typeof window.V39.renderCcuHub === 'function') {
        try { window.V39.renderCcuHub(); } catch (e) {}
      }
      if (window.V41 && typeof window.V41.refreshHome === 'function') {
        try { window.V41.refreshHome(); } catch (e) {}
      }
    } finally {
      setTimeout(() => { suppressLocalBedSync = false; }, 150);
    }
  }

  async function upsertWardBed(bedInput) {
    if (!state.user || !state.db || !state.activeWardId) {
      toast('ابتدا به یک اتاق بخش بپیوندید یا اتاق بسازید.');
      return false;
    }
    const wardId = state.activeWardId;
    const bedNo = clip(bedInput.bedNo || bedInput.bed || '', 32);
    if (!bedNo) {
      toast('شماره تخت الزامی است.');
      return false;
    }
    const bedId = sanitizeId(bedInput.bedId || ('bed_' + bedNo), 'bed');
    const path = 'wards/' + wardId + '/beds/' + bedId;
    const ref = state.fb.doc(state.db, 'wards', wardId, 'beds', bedId);

    const rawStatus = bedInput.status || bedInput.st || 'stable';
    const status = ALLOWED_BED_STATUS.has(rawStatus)
      ? rawStatus
      : (rawStatus === 'بحرانی' ? 'crit' : (rawStatus === 'تحت نظر' ? 'watch' : 'stable'));

    const mutable = {
      bedNo,
      caseCode: clip(bedInput.caseCode || ('Case-' + bedNo), 64),
      status,
      hr: toNum(bedInput.hr, 0, 300, 78),
      bp: clip(bedInput.bp || '120/80', 24),
      spo2: toNum(bedInput.spo2, 0, 100, 97),
      rr: toNum(bedInput.rr, 0, 80, 16),
      temp: toNum(bedInput.temp, 30, 44, 36.8),
      news2: toNum(bedInput.news2, 0, 25, 0),
      rhythm: clip(bedInput.rhythm || 'NSR', 80),
      drips: clip(bedInput.drips || '', 400),
      handoffNote: clip(bedInput.handoffNote || bedInput.note || '', 2000),
      updatedByUid: state.user.uid,
      updatedByName: getDisplayName(),
      updatedAt: state.fb.serverTimestamp()
    };

    try {
      const snap = await state.fb.getDoc(ref);
      if (snap.exists()) {
        await state.fb.updateDoc(ref, mutable);
      } else {
        await state.fb.setDoc(ref, {
          bedId,
          wardId,
          ...mutable,
          createdAt: state.fb.serverTimestamp()
        });
      }
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
      return false;
    }
  }

  async function pushLocalBedsToWard() {
    if (!state.user || !state.db || !state.activeWardId) {
      toast('ابتدا وارد یک اتاق بخش شوید.');
      return;
    }
    const localBeds = lsGet(LS.BEDS, []);
    if (!Array.isArray(localBeds) || !localBeds.length) {
      toast('تختی در لیست محلی CCU دستگاه ثبت نشده است.');
      return;
    }
    let count = 0;
    for (const b of localBeds.slice(0, 24)) {
      const ok = await upsertWardBed({
        bedId: b.id,
        bedNo: b.bed || b.bedNo || String(count + 1),
        caseCode: b.caseCode || ('CCU-' + (b.bed || (count + 1))),
        status: b.st || b.status || 'stable',
        hr: b.hr || 78,
        bp: b.bp || '120/80',
        spo2: b.spo2 || 97,
        rr: b.rr || 16,
        temp: b.temp || 36.8,
        news2: b.news2 || 0,
        rhythm: b.rhythm || 'NSR',
        drips: b.drips || '',
        handoffNote: b.note || b.handoffNote || ''
      });
      if (ok) count++;
    }
    toast(count + ' تخت CCU بدون نام هویتی بیمار به اتاق بخش همگام شد');
  }

  async function deleteWardBed(bedId) {
    if (!state.user || !state.db || !state.activeWardId) return;
    const path = 'wards/' + state.activeWardId + '/beds/' + bedId;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'beds', bedId));
      toast('تخت از تابلوی زنده بخش حذف شد');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async function sendWardMessage(textInput, kindInput) {
    if (!state.user || !state.db || !state.activeWardId) {
      toast('برای ارسال پیام ابتدا وارد اتاق بخش شوید.');
      return false;
    }
    const text = clip(textInput, 1200);
    if (!text) return false;
    const kind = kindInput === 'handoff' ? 'handoff' : 'chat';
    const messageId = sanitizeId('msg_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), 'msg');
    const path = 'wards/' + state.activeWardId + '/messages/' + messageId;
    try {
      await state.fb.setDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'messages', messageId), {
        messageId,
        wardId: state.activeWardId,
        authorUid: state.user.uid,
        authorName: getDisplayName(),
        text,
        kind,
        createdAt: state.fb.serverTimestamp()
      });
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      return false;
    }
  }

  async function deleteWardMessage(messageId) {
    if (!state.user || !state.db || !state.activeWardId) return;
    const path = 'wards/' + state.activeWardId + '/messages/' + messageId;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'messages', messageId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  async function createWardAlert(titleInput, bodyInput, severityInput, pinnedInput) {
    if (!state.user || !state.db || !state.activeWardId) {
      toast('برای ثبت اعلان فوری ابتدا وارد اتاق بخش شوید.');
      return false;
    }
    const title = clip(titleInput, 160);
    const body = clip(bodyInput, 1000);
    if (!title || !body) {
      toast('عنوان و متن اعلان هر دو الزامی هستند.');
      return false;
    }
    const severity = ALLOWED_ALERT_SEV.has(severityInput) ? severityInput : 'urgent';
    const alertId = sanitizeId('alt_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), 'alt');
    const path = 'wards/' + state.activeWardId + '/alerts/' + alertId;
    try {
      await state.fb.setDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'alerts', alertId), {
        alertId,
        wardId: state.activeWardId,
        authorUid: state.user.uid,
        authorName: getDisplayName(),
        title,
        body,
        severity,
        pinned: Boolean(pinnedInput),
        status: 'active',
        createdAt: state.fb.serverTimestamp(),
        updatedAt: state.fb.serverTimestamp()
      });
      toast('اعلان فوری در بخش منتشر شد');
      return true;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, path);
      return false;
    }
  }

  async function resolveWardAlert(alertId) {
    if (!state.user || !state.db || !state.activeWardId) return;
    const path = 'wards/' + state.activeWardId + '/alerts/' + alertId;
    try {
      await state.fb.updateDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'alerts', alertId), {
        status: 'resolved',
        pinned: false,
        updatedAt: state.fb.serverTimestamp()
      });
      toast('اعلان به وضعیت «برطرف‌شده» منتقل شد');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function togglePinWardAlert(alert) {
    if (!state.user || !state.db || !state.activeWardId || !alert || alert.status === 'resolved') return;
    const path = 'wards/' + state.activeWardId + '/alerts/' + alert.alertId;
    try {
      await state.fb.updateDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'alerts', alert.alertId), {
        pinned: !alert.pinned,
        updatedAt: state.fb.serverTimestamp()
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, path);
    }
  }

  async function removeWardMember(memberUid) {
    if (!state.user || !state.db || !state.activeWardId) return;
    const path = 'wards/' + state.activeWardId + '/members/' + memberUid;
    try {
      await state.fb.deleteDoc(state.fb.doc(state.db, 'wards', state.activeWardId, 'members', memberUid));
      toast('عضو از اتاق بخش حذف شد');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  // --------------------------------------------------------------------------
  // Labels & Icons
  // --------------------------------------------------------------------------
  function translateErrorStatus(st) {
    if (st === 'reviewed') return 'بازبینی‌شده';
    if (st === 'closed') return 'بسته‌شده (قفل)';
    return 'ثبت‌شده';
  }

  function translateBedStatus(st) {
    if (st === 'crit') return 'بحرانی';
    if (st === 'watch') return 'تحت نظر';
    return 'پایدار';
  }

  function translateSeverity(sev) {
    if (sev === 'critical') return 'بحرانی';
    if (sev === 'urgent') return 'فوری';
    return 'اطلاع‌رسانی';
  }

  const ICONS = {
    cloud: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M17.5 19H7a4.5 4.5 0 0 1-.5-8.97A6 6 0 0 1 18.2 8.2 4 4 0 0 1 17.5 19z"/></svg></span>',
    sync: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 12a9 9 0 0 0-15.5-6.36L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 15.5 6.36L21 16"/><path d="M16 16h5v5"/></svg></span>',
    lock: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg></span>',
    ward: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 10.5L12 4l9 6.5V20a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-9.5z"/><path d="M9 21v-6h6v6"/></svg></span>',
    chat: '<span class="v42c-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></span>'
  };

  function getStatusMeta() {
    if (!state.online) return { dot: 'is-offline', text: 'آفلاین (ذخیره محلی فعال)' };
    if (state.syncing || state.pendingWrites) return { dot: 'is-syncing', text: 'در حال همگام‌سازی ابری...' };
    if (state.lastError) return { dot: 'is-error', text: 'نیاز به بررسی اتصال ابری' };
    if (state.user) return { dot: 'is-online', text: 'متصل به فضای ابری امن' };
    return { dot: '', text: 'آماده ورود با حساب گوگل' };
  }

  // --------------------------------------------------------------------------
  // UI Mounting: Header Button, Settings Card, #tab-chat Ward Panel, Main Sheet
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
      btn.title = 'فضای ابری پرستار و اتاق مشترک CCU';
      btn.onclick = () => openSheet();
      const searchBtn = document.getElementById('v39SearchTrigger');
      const themeBtn = document.getElementById('themeToggleBtn');
      const anchor = searchBtn || themeBtn;
      if (anchor && anchor.parentNode) {
        anchor.parentNode.insertBefore(btn, anchor);
      } else {
        hdr.appendChild(btn);
      }
    }
    const meta = getStatusMeta();
    const label = state.user
      ? (state.wardRoom ? clip(state.wardRoom.name, 12) : 'ابر من')
      : 'ابر';
    btn.innerHTML = ICONS.cloud
      + '<span class="v42c-hdr-dot ' + meta.dot + '"></span>'
      + '<span>' + esc(label) + '</span>';
  }

  function ensureBentoToolButton() {
    const strip = document.querySelector('#v41BentoHome .v41-tools-strip');
    if (!strip || document.getElementById('v42BentoCloudBtn')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'v42BentoCloudBtn';
    btn.className = 'v41-tool-btn';
    btn.textContent = 'فضای ابری و اتاق CCU';
    btn.onclick = () => openSheet();
    strip.insertBefore(btn, strip.firstChild);
  }

  function ensureSheetShell() {
    let bd = document.getElementById('v42CloudSheetBackdrop');
    if (bd) return bd;
    bd = document.createElement('div');
    bd.id = 'v42CloudSheetBackdrop';
    bd.className = 'v42c-hide-print';
    bd.setAttribute('role', 'dialog');
    bd.setAttribute('aria-modal', 'true');
    bd.setAttribute('aria-label', 'مرکز همگام‌سازی ابری و اتاق بخش CCU');
    bd.innerHTML = ''
      + '<div id="v42CloudSheet">'
      + '  <div class="v42c-sheet-head">'
      + '    <div class="v42c-sheet-title-wrap">'
      + '      <h2 class="v42c-sheet-title">' + ICONS.cloud + '<span>مرکز فضای ابری پرستار و اتاق بخش CCU</span></h2>'
      + '      <div class="v42c-sheet-sub" id="v42CloudSheetSub"></div>'
      + '    </div>'
      + '    <button type="button" class="v42c-close-btn" id="v42CloudCloseBtn" aria-label="بستن">×</button>'
      + '  </div>'
      + '  <div class="v42c-tabs" role="tablist">'
      + '    <button type="button" class="v42c-tab-btn" data-v42c-tab="vault">فضای شخصی من</button>'
      + '    <button type="button" class="v42c-tab-btn" data-v42c-tab="ward">اتاق مشترک CCU</button>'
      + '    <button type="button" class="v42c-tab-btn" data-v42c-tab="chat">چت و اعلان بخش</button>'
      + '  </div>'
      + '  <div class="v42c-sheet-body" id="v42CloudSheetBody"></div>'
      + '</div>';

    bd.addEventListener('click', (e) => {
      if (e.target === bd) closeSheet();
    });
    document.body.appendChild(bd);

    document.getElementById('v42CloudCloseBtn').onclick = closeSheet;
    bd.querySelectorAll('[data-v42c-tab]').forEach((tabBtn) => {
      tabBtn.onclick = () => {
        state.activeTab = tabBtn.getAttribute('data-v42c-tab') || 'vault';
        renderSheet();
      };
    });
    return bd;
  }

  function openSheet(initialTab) {
    ensureSheetShell();
    if (initialTab) state.activeTab = initialTab;
    const bd = document.getElementById('v42CloudSheetBackdrop');
    if (bd) bd.classList.add('is-open');
    renderSheet();
  }

  function closeSheet() {
    const bd = document.getElementById('v42CloudSheetBackdrop');
    if (bd) bd.classList.remove('is-open');
  }

  // --------------------------------------------------------------------------
  // Render Sheet Content (3 Tabs)
  // --------------------------------------------------------------------------
  function renderSheet() {
    const bd = document.getElementById('v42CloudSheetBackdrop');
    if (!bd || !bd.classList.contains('is-open')) return;

    const meta = getStatusMeta();
    const sub = document.getElementById('v42CloudSheetSub');
    if (sub) {
      sub.innerHTML = '<span class="v42c-hdr-dot ' + meta.dot + '"></span>'
        + '<span>' + esc(meta.text) + '</span>'
        + (state.lastSyncAt ? '<span>| آخرین همگام‌سازی: ' + esc(state.lastSyncAt) + '</span>' : '');
    }

    bd.querySelectorAll('[data-v42c-tab]').forEach((btn) => {
      btn.classList.toggle('is-active', btn.getAttribute('data-v42c-tab') === state.activeTab);
    });

    const body = document.getElementById('v42CloudSheetBody');
    if (!body) return;

    let html = '';
    if (state.sdkError) {
      html += '<div class="v42c-notice is-error">اتصال کتابخانه ابری در دسترس نیست (' + esc(state.sdkError) + '). تمام امکانات آفلاین برنامه بدون محدودیت فعال هستند.</div>';
    }
    if (state.lastError) {
      html += '<div class="v42c-notice is-error">' + esc(state.lastError) + '</div>';
    }

    if (state.activeTab === 'vault') {
      html += buildVaultTabHtml();
    } else if (state.activeTab === 'ward') {
      html += buildWardTabHtml();
    } else {
      html += buildWardChatTabHtml();
    }

    body.innerHTML = html;
    bindSheetEvents(body);
  }

  function buildAuthBannerHtml() {
    if (!state.user) {
      return ''
        + '<div class="v42c-box">'
        + '  <div class="v42c-box-head">'
        + '    <h3 class="v42c-box-title">' + ICONS.lock + '<span>ورود امن با حساب گوگل</span></h3>'
        + '    <span class="v42c-meta">حالت آفلاین-اول فعال</span>'
        + '  </div>'
        + '  <div class="v42c-notice">پرونده‌های کامل بیماران، گزارش‌های شیفت، کاردکس و ثبت خطاهای NCC MERP صرفاً در فضای شخصی رمزنگاری‌شده حساب گوگل شما ذخیره می‌شوند و برای هیچ کاربر دیگری قابل مشاهده نیستند.</div>'
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-primary" id="v42cSignInBtn"' + (!state.sdkReady ? ' disabled' : '') + '>ورود با حساب گوگل</button>'
        + '  </div>'
        + '</div>';
    }

    const name = getDisplayName();
    const initials = clip(name, 2);
    return ''
      + '<div class="v42c-box">'
      + '  <div class="v42c-account-row">'
      + '    <div style="display:flex;align-items:center;gap:10px;min-width:0;">'
      + '      <div class="v42c-avatar">' + (state.user.photoURL ? '<img src="' + esc(state.user.photoURL) + '" alt="" referrerpolicy="no-referrer">' : esc(initials)) + '</div>'
      + '      <div style="min-width:0;">'
      + '        <div style="font-weight:800;font-size:14px;">' + esc(name) + '</div>'
      + '        <div class="v42c-meta" dir="ltr" style="text-align:right;">' + esc(state.user.email || '') + '</div>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v42c-btn-row">'
      + '      <button type="button" class="v42c-btn is-primary is-sm" id="v42cSyncNowBtn"' + (state.syncing ? ' disabled' : '') + '>' + ICONS.sync + '<span>' + (state.syncing ? 'در حال همگام‌سازی...' : 'همگام‌سازی اکنون') + '</span></button>'
      + '      <button type="button" class="v42c-btn is-danger is-sm" id="v42cSignOutBtn">خروج</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';
  }

  function buildVaultTabHtml() {
    let html = buildAuthBannerHtml();
    if (!state.user) return html;

    const localReports = lsGet(LS.REPORTS, []);
    const localCharts = lsGet(LS.CHARTS_LIB, []);
    const localErrors = lsGet(LS.ERR_FEED, []);

    html += ''
      + '<div class="v42c-kpi-grid">'
      + '  <div class="v42c-kpi"><span class="v42c-kpi-val">' + state.cloudReports.length + '</span><span class="v42c-kpi-lbl">گزارش شیفت ابری</span></div>'
      + '  <div class="v42c-kpi"><span class="v42c-kpi-val">' + state.cloudCharts.length + '</span><span class="v42c-kpi-lbl">پرونده و کاردکس</span></div>'
      + '  <div class="v42c-kpi"><span class="v42c-kpi-val">' + state.cloudErrors.length + '</span><span class="v42c-kpi-lbl">خطای NCC MERP</span></div>'
      + '  <div class="v42c-kpi"><span class="v42c-kpi-val">' + (state.cloudSettingsUpdatedAt ? 'فعال' : 'آماده') + '</span><span class="v42c-kpi-lbl">بکاپ تنظیمات/HIS</span></div>'
      + '</div>'
      + '<div class="v42c-box">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">پشتیبان‌گیری خودکار تنظیمات، ۴ تم، HIS و داروها</h3>'
      + '    <span class="v42c-meta">' + (state.cloudSettingsUpdatedAt ? 'آخرین ذخیره: ' + esc(formatTs(state.cloudSettingsUpdatedAt)) : 'هنوز ذخیره نشده') + '</span>'
      + '  </div>'
      + '  <div class="v42c-btn-row">'
      + '    <button type="button" class="v42c-btn is-sm is-primary" id="v42cPushSettingsBtn">ذخیره تنظیمات در ابر</button>'
      + '    <button type="button" class="v42c-btn is-sm" id="v42cPullSettingsBtn">بازیابی روی این دستگاه</button>'
      + '  </div>'
      + '</div>';

    // Cloud Reports List
    html += '<div class="v42c-box">'
      + '<div class="v42c-box-head"><h3 class="v42c-box-title">آرشیو ابری گزارش‌های شیفت پرستاری</h3><span class="v42c-meta">محلی: ' + (Array.isArray(localReports) ? localReports.length : 0) + ' | ابری: ' + state.cloudReports.length + '</span></div>';
    if (!state.cloudReports.length) {
      html += '<div class="v42c-meta">هنوز گزارشی در آرشیو ابری ذخیره نشده است. با دکمه «همگام‌سازی اکنون» گزارش‌های دستگاه را منتقل کنید.</div>';
    } else {
      html += '<div class="v42c-list">' + state.cloudReports.slice(0, 12).map((r) => ''
        + '<div class="v42c-item">'
        + '  <div class="v42c-item-top">'
        + '    <div class="v42c-item-title">' + esc(r.patientName || 'بیمار قلبی') + (r.bedNo ? ' — تخت ' + esc(r.bedNo) : '') + '</div>'
        + '    <span class="v42c-meta">' + esc(r.jalaliDate || '') + ' | ' + esc(r.shiftType || '') + '</span>'
        + '  </div>'
        + '  <div class="v42c-item-body">' + esc(clip(r.narrative || '', 180)) + '</div>'
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-sm" data-v42c-restore-rep="' + esc(r.reportId || r.id) + '">بازیابی روی دستگاه</button>'
        + '    <button type="button" class="v42c-btn is-sm is-danger" data-v42c-del-col="reports" data-v42c-del-id="' + esc(r.reportId || r.id) + '">حذف</button>'
        + '  </div>'
        + '</div>').join('') + '</div>';
    }
    html += '</div>';

    // Continuous Charts & Kardex
    html += '<div class="v42c-box">'
      + '<div class="v42c-box-head"><h3 class="v42c-box-title">برگ گزارش‌های پیوسته و کاردکس</h3><span class="v42c-meta">محلی: ' + (Array.isArray(localCharts) ? localCharts.length : 0) + ' | ابری: ' + state.cloudCharts.length + '</span></div>';
    if (!state.cloudCharts.length) {
      html += '<div class="v42c-meta">هنوز برگ گزارش پیوسته‌ای همگام نشده است.</div>';
    } else {
      html += '<div class="v42c-list">' + state.cloudCharts.slice(0, 10).map((c) => ''
        + '<div class="v42c-item">'
        + '  <div class="v42c-item-top">'
        + '    <div class="v42c-item-title">' + esc(c.patientName || 'پرونده پیوسته') + (c.bedNo ? ' — تخت ' + esc(c.bedNo) : '') + '</div>'
        + '    <span class="v42c-meta">' + esc(c.jalaliDate || '') + '</span>'
        + '  </div>'
        + '  <div class="v42c-item-body">' + esc(clip(c.shiftNotes || c.admissionNotes || c.kardexText || 'بدون یادداشت', 150)) + '</div>'
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-sm" data-v42c-restore-chart="' + esc(c.chartId || c.id) + '">بازیابی در برگ گزارش</button>'
        + '    <button type="button" class="v42c-btn is-sm is-danger" data-v42c-del-col="charts" data-v42c-del-id="' + esc(c.chartId || c.id) + '">حذف</button>'
        + '  </div>'
        + '</div>').join('') + '</div>';
    }
    html += '</div>';

    // Hospital Error Archive (NCC MERP)
    html += '<div class="v42c-box">'
      + '<div class="v42c-box-head"><h3 class="v42c-box-title">آرشیو امن خطاهای بیمارستانی (NCC MERP / IPSG)</h3><span class="v42c-meta">محلی: ' + (Array.isArray(localErrors) ? localErrors.length : 0) + ' | ابری: ' + state.cloudErrors.length + '</span></div>';
    if (!state.cloudErrors.length) {
      html += '<div class="v42c-meta">موردی از سامانه ثبت خطا همگام نشده است. پس از ثبت در «سامانه خطاها» به‌صورت خودکار آرشیو می‌شود.</div>';
    } else {
      html += '<div class="v42c-list">' + state.cloudErrors.slice(0, 12).map((e) => {
        const isClosed = e.status === 'closed';
        const sevClass = e.neverEvent ? 'is-crit' : 'is-watch';
        return ''
          + '<div class="v42c-item ' + sevClass + '">'
          + '  <div class="v42c-item-top">'
          + '    <div class="v42c-item-title">کد ' + esc(e.nccMerp) + (e.neverEvent ? ' — Never Event' : '') + ' | ' + esc(e.category || 'خطای بالینی') + '</div>'
          + '    <span class="v42c-meta">' + esc(e.jalaliDate || '') + ' | ' + esc(translateErrorStatus(e.status)) + '</span>'
          + '  </div>'
          + '  <div class="v42c-item-body">' + esc(clip(e.summary || '', 220)) + '</div>'
          + '  <div class="v42c-btn-row">'
          + (!isClosed && e.status === 'recorded' ? '<button type="button" class="v42c-btn is-sm" data-v42c-err-st="reviewed" data-v42c-err-id="' + esc(e.errorId || e.id) + '">ثبت بازبینی</button>' : '')
          + (!isClosed ? '<button type="button" class="v42c-btn is-sm is-secondary" data-v42c-err-st="closed" data-v42c-err-id="' + esc(e.errorId || e.id) + '">بستن و قفل نهایی</button>' : '<span class="v42c-meta">قفل دائمی پس از بستن</span>')
          + (!isClosed ? '<button type="button" class="v42c-btn is-sm is-danger" data-v42c-del-col="errors" data-v42c-del-id="' + esc(e.errorId || e.id) + '">حذف</button>' : '')
          + '  </div>'
          + '</div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    return html;
  }

  function buildWardTabHtml() {
    if (!state.user) return buildAuthBannerHtml();

    if (!state.activeWardId) {
      return ''
        + '<div class="v42c-notice">برای همگام‌سازی زنده تخت‌های CCU، تحویل شیفت، چت بخش و اعلانات فوری میان همکاران، یک اتاق بخش بسازید یا کد دعوت اتاق بخش خود را وارد کنید. در اتاق مشترک نام هویتی بیمار ارسال نمی‌شود و صرفاً شماره تخت، کد کیس، علائم حیاتی، NEWS2 و دریپ‌ها نمایش داده می‌شوند.</div>'
        + '<div class="v42c-box">'
        + '  <h3 class="v42c-box-title">' + ICONS.ward + '<span>پیوستن به اتاق بخش با کد دعوت</span></h3>'
        + '  <div class="v42c-field">'
        + '    <label for="v42cJoinCodeInput">کد دعوت (مثلاً CCU7K2M)</label>'
        + '    <input type="text" id="v42cJoinCodeInput" class="v42c-input" dir="ltr" placeholder="CCU7K2M" maxlength="12" autocomplete="off">'
        + '  </div>'
        + '  <button type="button" class="v42c-btn is-primary" id="v42cJoinWardBtn">پیوستن به اتاق بخش</button>'
        + '</div>'
        + '<div class="v42c-box">'
        + '  <h3 class="v42c-box-title">ایجاد اتاق بخش CCU جدید</h3>'
        + '  <div class="v42c-field">'
        + '    <label for="v42cCreateWardName">نام بخش یا شیفت</label>'
        + '    <input type="text" id="v42cCreateWardName" class="v42c-input" placeholder="مثلاً CCU قلب — بیمارستان امام" maxlength="100">'
        + '  </div>'
        + '  <button type="button" class="v42c-btn is-secondary" id="v42cCreateWardBtn">ایجاد اتاق و دریافت کد دعوت</button>'
        + '</div>';
    }

    const roomName = (state.wardRoom && state.wardRoom.name) ? state.wardRoom.name : state.activeWardId;
    const joinCode = (state.wardRoom && state.wardRoom.joinCode) ? state.wardRoom.joinCode : '—';
    const isOwner = Boolean(state.wardRoom && state.wardRoom.ownerId === state.user.uid);

    let html = ''
      + '<div class="v42c-box">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">' + ICONS.ward + '<span>' + esc(roomName) + '</span></h3>'
      + '    <span class="v42c-meta">' + state.wardMembers.length + ' همکار عضو | ' + state.wardBeds.length + ' تخت زنده</span>'
      + '  </div>'
      + '  <div class="v42c-code-box">'
      + '    <div><div class="v42c-meta">کد دعوت همکاران بخش</div><div class="v42c-join-code">' + esc(joinCode) + '</div></div>'
      + '    <div class="v42c-btn-row">'
      + '      <button type="button" class="v42c-btn is-sm" id="v42cCopyCodeBtn">کپی کد</button>'
      + '      <button type="button" class="v42c-btn is-sm is-danger" id="v42cLeaveWardBtn">خروج از اتاق</button>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    // Quick Add / Update CCU Bed
    html += ''
      + '<div class="v42c-box">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">تابلوی زنده تخت‌های CCU (بدون PII)</h3>'
      + '    <button type="button" class="v42c-btn is-sm is-secondary" id="v42cPushLocalBedsBtn">ارسال تخت‌های محلی به بخش</button>'
      + '  </div>'
      + '  <form id="v42cBedForm" style="display:flex;flex-direction:column;gap:8px;">'
      + '    <div class="v42c-grid-2">'
      + '      <div class="v42c-field"><label for="v42cBedNo">شماره تخت *</label><input id="v42cBedNo" class="v42c-input" placeholder="مثلاً 1 یا CCU-3" required maxlength="32"></div>'
      + '      <div class="v42c-field"><label for="v42cBedStatus">وضعیت بالینی</label><select id="v42cBedStatus" class="v42c-select"><option value="stable">پایدار</option><option value="watch">تحت نظر</option><option value="crit">بحرانی</option></select></div>'
      + '      <div class="v42c-field"><label for="v42cBedHr">ضربان قلب (HR)</label><input id="v42cBedHr" type="number" min="0" max="300" value="78" class="v42c-input"></div>'
      + '      <div class="v42c-field"><label for="v42cBedBp">فشار خون (BP)</label><input id="v42cBedBp" value="120/80" class="v42c-input" dir="ltr" maxlength="24"></div>'
      + '      <div class="v42c-field"><label for="v42cBedSpo2">SpO2 (%)</label><input id="v42cBedSpo2" type="number" min="0" max="100" value="97" class="v42c-input"></div>'
      + '      <div class="v42c-field"><label for="v42cBedNews2">امتیاز NEWS2</label><input id="v42cBedNews2" type="number" min="0" max="25" value="1" class="v42c-input"></div>'
      + '    </div>'
      + '    <div class="v42c-grid-2">'
      + '      <div class="v42c-field"><label for="v42cBedRhythm">ریتم ECG</label><input id="v42cBedRhythm" class="v42c-input" placeholder="NSR / AFib / ST-Elev" maxlength="80"></div>'
      + '      <div class="v42c-field"><label for="v42cBedDrips">دریپ‌های فعال</label><input id="v42cBedDrips" class="v42c-input" placeholder="TNG 10 mcg/min, Heparin" maxlength="400"></div>'
      + '    </div>'
      + '    <div class="v42c-field"><label for="v42cBedNote">خلاصه تحویل شیفت تخت</label><textarea id="v42cBedNote" class="v42c-textarea" placeholder="تغییرات بالینی، اقدامات در انتظار (بدون نام و کد ملی بیمار)..." maxlength="2000"></textarea></div>'
      + '    <button type="submit" class="v42c-btn is-primary">ثبت و همگام‌سازی زنده تخت</button>'
      + '  </form>'
      + '  <hr class="v42c-divider">';

    if (!state.wardBeds.length) {
      html += '<div class="v42c-meta">هنوز تختی در این اتاق ثبت نشده است.</div>';
    } else {
      html += '<div class="v42c-list">' + state.wardBeds.map((b) => ''
        + '<div class="v42c-item is-' + esc(b.status || 'stable') + '">'
        + '  <div class="v42c-item-top">'
        + '    <div class="v42c-item-title">تخت ' + esc(b.bedNo) + ' — ' + esc(translateBedStatus(b.status)) + ' | NEWS2: ' + esc(b.news2) + '</div>'
        + '    <span class="v42c-meta">' + esc(b.updatedByName || '') + ' | ' + esc(formatTs(b.updatedAt)) + '</span>'
        + '  </div>'
        + '  <div class="v42c-meta" dir="ltr" style="text-align:right;">HR: ' + esc(b.hr) + ' | BP: ' + esc(b.bp) + ' | SpO2: ' + esc(b.spo2) + '% | ' + esc(b.rhythm || 'NSR') + '</div>'
        + (b.drips ? '<div class="v42c-item-body">دریپ: ' + esc(b.drips) + '</div>' : '')
        + (b.handoffNote ? '<div class="v42c-item-body">' + esc(b.handoffNote) + '</div>' : '')
        + '  <div class="v42c-btn-row">'
        + '    <button type="button" class="v42c-btn is-sm is-danger" data-v42c-del-bed="' + esc(b.bedId || b.id) + '">حذف تخت</button>'
        + '  </div>'
        + '</div>').join('') + '</div>';
    }
    html += '</div>';

    // Members Roster
    html += '<div class="v42c-box">'
      + '<h3 class="v42c-box-title">اعضای فعال اتاق بخش (' + state.wardMembers.length + ')</h3>'
      + '<div class="v42c-list">' + state.wardMembers.map((m) => ''
        + '<div class="v42c-item">'
        + '  <div class="v42c-item-top">'
        + '    <div class="v42c-item-title">' + esc(m.displayName || 'پرستار') + ' (' + (m.role === 'owner' ? 'سرپرست اتاق' : 'پرستار بخش') + ')</div>'
        + (isOwner && m.uid !== state.user.uid ? '<button type="button" class="v42c-btn is-sm is-danger" data-v42c-kick="' + esc(m.uid) + '">حذف عضو</button>' : '<span class="v42c-meta">' + (m.uid === state.user.uid ? 'شما' : '') + '</span>')
        + '  </div>'
        + '</div>').join('') + '</div>'
      + '</div>';

    return html;
  }

  function buildWardChatTabHtml() {
    if (!state.user) return buildAuthBannerHtml();
    if (!state.activeWardId) {
      return ''
        + '<div class="v42c-box">'
        + '  <div class="v42c-notice">برای استفاده از چت زنده پرستاران بخش و اعلانات فوری، ابتدا در تب «اتاق مشترک CCU» یک اتاق بسازید یا کد دعوت را وارد کنید.</div>'
        + '  <button type="button" class="v42c-btn is-primary" id="v42cGoWardTabBtn">رفتن به تنظیمات اتاق مشترک CCU</button>'
        + '</div>';
    }

    const activeAlerts = state.wardAlerts.filter((a) => a.status !== 'resolved');
    const isOwner = Boolean(state.wardRoom && state.wardRoom.ownerId === state.user.uid);

    let html = ''
      + '<div class="v42c-box">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">اعلانات فوری و پین‌شده تیم پرستاری</h3>'
      + '    <span class="v42c-meta">' + activeAlerts.length + ' اعلان فعال</span>'
      + '  </div>'
      + '  <form id="v42cAlertForm" style="display:flex;flex-direction:column;gap:8px;">'
      + '    <div class="v42c-grid-2">'
      + '      <div class="v42c-field"><label for="v42cAlertTitle">عنوان اعلان *</label><input id="v42cAlertTitle" class="v42c-input" placeholder="مثلاً کمبود سرنگ پمپ یا کد کت‌لب" required maxlength="160"></div>'
      + '      <div class="v42c-field"><label for="v42cAlertSev">سطح فوریت</label><select id="v42cAlertSev" class="v42c-select"><option value="info">اطلاع‌رسانی</option><option value="urgent" selected>فوری</option><option value="critical">بحرانی</option></select></div>'
      + '    </div>'
      + '    <div class="v42c-field"><label for="v42cAlertBody">متن اعلان *</label><input id="v42cAlertBody" class="v42c-input" placeholder="توضیح کوتاه و دقیق برای همکاران شیفت..." required maxlength="1000"></div>'
      + '    <div class="v42c-btn-row">'
      + '      <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;cursor:pointer;"><input type="checkbox" id="v42cAlertPin" checked> پین در بالای بخش</label>'
      + '      <button type="submit" class="v42c-btn is-sm is-primary">انتشار اعلان</button>'
      + '    </div>'
      + '  </form>';

    if (activeAlerts.length) {
      html += '<div class="v42c-list">' + activeAlerts.map((a) => ''
        + '<div class="v42c-item is-' + esc(a.severity || 'urgent') + '">'
        + '  <div class="v42c-item-top">'
        + '    <div class="v42c-item-title">' + (a.pinned ? '[پین] ' : '') + esc(a.title) + ' — ' + esc(translateSeverity(a.severity)) + '</div>'
        + '    <span class="v42c-meta">' + esc(a.authorName || '') + ' | ' + esc(formatTs(a.createdAt)) + '</span>'
        + '  </div>'
        + '  <div class="v42c-item-body">' + esc(a.body) + '</div>'
        + '  <div class="v42c-btn-row">'
        + ((a.authorUid === state.user.uid || isOwner) ? '<button type="button" class="v42c-btn is-sm" data-v42c-pin-alert="' + esc(a.alertId || a.id) + '">' + (a.pinned ? 'برداشتن پین' : 'پین کردن') + '</button>' : '')
        + '    <button type="button" class="v42c-btn is-sm is-secondary" data-v42c-resolve-alert="' + esc(a.alertId || a.id) + '">اعلام برطرف‌شدن</button>'
        + '  </div>'
        + '</div>').join('') + '</div>';
    } else {
      html += '<div class="v42c-meta">اعلان فعالی در بخش ثبت نشده است.</div>';
    }
    html += '</div>';

    // Live Chat Box
    html += ''
      + '<div class="v42c-box">'
      + '  <div class="v42c-box-head">'
      + '    <h3 class="v42c-box-title">' + ICONS.chat + '<span>چت زنده پرستاران اتاق ' + esc((state.wardRoom && state.wardRoom.name) || 'CCU') + '</span></h3>'
      + '    <span class="v42c-meta">' + state.wardMessages.length + ' پیام</span>'
      + '  </div>'
      + '  <form id="v42cChatForm" style="display:flex;flex-direction:column;gap:8px;">'
      + '    <div class="v42c-grid-2">'
      + '      <div class="v42c-field"><label for="v42cMsgKind">نوع پیام</label><select id="v42cMsgKind" class="v42c-select"><option value="chat">پیام عادی بخش</option><option value="handoff">یادداشت تحویل شیفت</option></select></div>'
      + '      <div class="v42c-field"><label for="v42cMsgText">متن پیام</label><input id="v42cMsgText" class="v42c-input" placeholder="پیام خود را برای همکاران بنویسید..." maxlength="1200" required></div>'
      + '    </div>'
      + '    <button type="submit" class="v42c-btn is-primary">ارسال زنده به اتاق بخش</button>'
      + '  </form>'
      + '  <div class="v42c-chat-feed">'
      + (state.wardMessages.length ? state.wardMessages.map((m) => {
        const mine = m.authorUid === state.user.uid;
        return ''
          + '<div class="v42c-msg' + (mine ? ' is-mine' : '') + (m.kind === 'handoff' ? ' is-handoff' : '') + '">'
          + '  <div class="v42c-item-top">'
          + '    <div class="v42c-item-title">' + esc(m.authorName || 'همکار') + (m.kind === 'handoff' ? ' [تحویل شیفت]' : '') + '</div>'
          + '    <span class="v42c-meta">' + esc(formatTs(m.createdAt)) + '</span>'
          + '  </div>'
          + '  <div class="v42c-item-body">' + esc(m.text) + '</div>'
          + ((mine || isOwner) ? '<div><button type="button" class="v42c-btn is-sm is-danger" data-v42c-del-msg="' + esc(m.messageId || m.id) + '">حذف</button></div>' : '')
          + '</div>';
      }).join('') : '<div class="v42c-meta">هنوز پیامی ارسال نشده است.</div>')
      + '  </div>'
      + '</div>';

    return html;
  }

  function bindSheetEvents(root) {
    const signInBtn = root.querySelector('#v42cSignInBtn');
    if (signInBtn) signInBtn.onclick = signInWithGoogle;

    const signOutBtn = root.querySelector('#v42cSignOutBtn');
    if (signOutBtn) signOutBtn.onclick = signOutUser;

    const syncNowBtn = root.querySelector('#v42cSyncNowBtn');
    if (syncNowBtn) syncNowBtn.onclick = () => syncAllPersonalVault(false);

    const pushSetBtn = root.querySelector('#v42cPushSettingsBtn');
    if (pushSetBtn) pushSetBtn.onclick = async () => {
      const ok = await syncSettingsToCloud();
      if (ok) toast('تنظیمات، تم و کدهای HIS در فضای ابری ذخیره شدند');
    };

    const pullSetBtn = root.querySelector('#v42cPullSettingsBtn');
    if (pullSetBtn) pullSetBtn.onclick = restoreSettingsFromCloud;

    root.querySelectorAll('[data-v42c-restore-rep]').forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute('data-v42c-restore-rep');
        const found = state.cloudReports.find((r) => (r.reportId || r.id) === id);
        if (found) restoreReportToLocal(found);
      };
    });

    root.querySelectorAll('[data-v42c-restore-chart]').forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute('data-v42c-restore-chart');
        const found = state.cloudCharts.find((c) => (c.chartId || c.id) === id);
        if (found) restoreChartToLocal(found);
      };
    });

    root.querySelectorAll('[data-v42c-del-col]').forEach((b) => {
      b.onclick = () => deleteCloudItem(b.getAttribute('data-v42c-del-col'), b.getAttribute('data-v42c-del-id'));
    });

    root.querySelectorAll('[data-v42c-err-st]').forEach((b) => {
      b.onclick = () => updateErrorStatus(b.getAttribute('data-v42c-err-id'), b.getAttribute('data-v42c-err-st'));
    });

    const createBtn = root.querySelector('#v42cCreateWardBtn');
    if (createBtn) {
      createBtn.onclick = () => {
        const inp = root.querySelector('#v42cCreateWardName');
        createWardRoom(inp ? inp.value : '');
      };
    }

    const joinBtn = root.querySelector('#v42cJoinWardBtn');
    if (joinBtn) {
      joinBtn.onclick = () => {
        const inp = root.querySelector('#v42cJoinCodeInput');
        joinWardByCode(inp ? inp.value : '');
      };
    }

    const copyBtn = root.querySelector('#v42cCopyCodeBtn');
    if (copyBtn && state.wardRoom && state.wardRoom.joinCode) {
      copyBtn.onclick = async () => {
        try {
          await navigator.clipboard.writeText(state.wardRoom.joinCode);
          toast('کد دعوت ' + state.wardRoom.joinCode + ' کپی شد');
        } catch (e) {
          toast('کد دعوت: ' + state.wardRoom.joinCode);
        }
      };
    }

    const leaveBtn = root.querySelector('#v42cLeaveWardBtn');
    if (leaveBtn) leaveBtn.onclick = leaveActiveWard;

    const pushBedsBtn = root.querySelector('#v42cPushLocalBedsBtn');
    if (pushBedsBtn) pushBedsBtn.onclick = pushLocalBedsToWard;

    const bedForm = root.querySelector('#v42cBedForm');
    if (bedForm) {
      bedForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const ok = await upsertWardBed({
          bedNo: root.querySelector('#v42cBedNo').value,
          status: root.querySelector('#v42cBedStatus').value,
          hr: root.querySelector('#v42cBedHr').value,
          bp: root.querySelector('#v42cBedBp').value,
          spo2: root.querySelector('#v42cBedSpo2').value,
          news2: root.querySelector('#v42cBedNews2').value,
          rhythm: root.querySelector('#v42cBedRhythm').value,
          drips: root.querySelector('#v42cBedDrips').value,
          handoffNote: root.querySelector('#v42cBedNote').value
        });
        if (ok) {
          bedForm.reset();
          toast('تخت در تابلوی زنده CCU ثبت و همگام شد');
        }
      };
    }

    root.querySelectorAll('[data-v42c-del-bed]').forEach((b) => {
      b.onclick = () => deleteWardBed(b.getAttribute('data-v42c-del-bed'));
    });

    root.querySelectorAll('[data-v42c-kick]').forEach((b) => {
      b.onclick = () => removeWardMember(b.getAttribute('data-v42c-kick'));
    });

    const goWardBtn = root.querySelector('#v42cGoWardTabBtn');
    if (goWardBtn) {
      goWardBtn.onclick = () => {
        state.activeTab = 'ward';
        renderSheet();
      };
    }

    const alertForm = root.querySelector('#v42cAlertForm');
    if (alertForm) {
      alertForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const ok = await createWardAlert(
          root.querySelector('#v42cAlertTitle').value,
          root.querySelector('#v42cAlertBody').value,
          root.querySelector('#v42cAlertSev').value,
          root.querySelector('#v42cAlertPin').checked
        );
        if (ok) alertForm.reset();
      };
    }

    root.querySelectorAll('[data-v42c-pin-alert]').forEach((b) => {
      b.onclick = () => {
        const id = b.getAttribute('data-v42c-pin-alert');
        const found = state.wardAlerts.find((a) => (a.alertId || a.id) === id);
        if (found) togglePinWardAlert(found);
      };
    });

    root.querySelectorAll('[data-v42c-resolve-alert]').forEach((b) => {
      b.onclick = () => resolveWardAlert(b.getAttribute('data-v42c-resolve-alert'));
    });

    const chatForm = root.querySelector('#v42cChatForm');
    if (chatForm) {
      chatForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const txt = root.querySelector('#v42cMsgText');
        const knd = root.querySelector('#v42cMsgKind');
        const ok = await sendWardMessage(txt ? txt.value : '', knd ? knd.value : 'chat');
        if (ok && txt) txt.value = '';
      };
    }

    root.querySelectorAll('[data-v42c-del-msg]').forEach((b) => {
      b.onclick = () => deleteWardMessage(b.getAttribute('data-v42c-del-msg'));
    });
  }

  // --------------------------------------------------------------------------
  // Embedded Settings Card & Native #tab-chat Live Ward Card
  // --------------------------------------------------------------------------
  function renderSettingsCloudCard() {
    const tab = document.getElementById('tab-settings');
    if (!tab) return;
    let card = document.getElementById('v42CloudSettingsCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42CloudSettingsCard';
      card.className = 'v42c-hide-print';
      const designCard = document.getElementById('v41DesignPrefsCard');
      if (designCard && designCard.nextSibling) {
        tab.insertBefore(card, designCard.nextSibling);
      } else {
        tab.insertBefore(card, tab.firstChild);
      }
    }

    const meta = getStatusMeta();
    card.innerHTML = ''
      + '<div class="v42c-box-head">'
      + '  <h2 class="v42c-box-title">' + ICONS.cloud + '<span>فضای ابری فایربیس، بکاپ خودکار و اتاق زنده CCU</span></h2>'
      + '  <span class="v42c-meta"><span class="v42c-hdr-dot ' + meta.dot + '" style="display:inline-block;margin-left:5px;"></span>' + esc(meta.text) + '</span>'
      + '</div>'
      + '<div class="v42c-meta">'
      + (state.user
        ? 'وارد شده با: ' + esc(getDisplayName()) + ' (' + esc(state.user.email || '') + ') | گزارش‌های ابری: ' + state.cloudReports.length + ' | پرونده‌ها: ' + state.cloudCharts.length + ' | خطاها: ' + state.cloudErrors.length + (state.wardRoom ? ' | اتاق فعال: ' + esc(state.wardRoom.name) : '')
        : 'برای پشتیبان‌گیری ابری از تنظیمات، گزارش‌ها، کاردکس، خطاهای NCC MERP و همگام‌سازی زنده تخت‌های CCU با حساب گوگل وارد شوید. در قطعی اینترنت، برنامه کاملاً آفلاین کار می‌کند و پس از اتصال همگام می‌شود.')
      + '</div>'
      + '<div class="v42c-btn-row">'
      + (!state.user
        ? '<button type="button" class="v42c-btn is-primary is-sm" id="v42cSetSignInBtn"' + (!state.sdkReady ? ' disabled' : '') + '>ورود با حساب گوگل</button>'
        : '<button type="button" class="v42c-btn is-primary is-sm" id="v42cSetSyncBtn">همگام‌سازی ابری اکنون</button>')
      + '  <button type="button" class="v42c-btn is-sm" id="v42cSetOpenVaultBtn">مدیریت آرشیو ابری</button>'
      + '  <button type="button" class="v42c-btn is-sm" id="v42cSetOpenWardBtn">اتاق مشترک CCU</button>'
      + '</div>';

    const bIn = card.querySelector('#v42cSetSignInBtn');
    if (bIn) bIn.onclick = signInWithGoogle;
    const bSy = card.querySelector('#v42cSetSyncBtn');
    if (bSy) bSy.onclick = () => syncAllPersonalVault(false);
    const bV = card.querySelector('#v42cSetOpenVaultBtn');
    if (bV) bV.onclick = () => openSheet('vault');
    const bW = card.querySelector('#v42cSetOpenWardBtn');
    if (bW) bW.onclick = () => openSheet('ward');
  }

  function renderEmbeddedWardChatCard() {
    const tab = document.getElementById('tab-chat');
    if (!tab) return;
    let card = document.getElementById('v42WardChatCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v42WardChatCard';
      card.className = 'v42c-hide-print';
      const frameWrap = document.getElementById('wardChatFrameWrap');
      if (frameWrap && frameWrap.parentNode === tab) {
        tab.insertBefore(card, frameWrap);
      } else {
        tab.insertBefore(card, tab.firstChild);
      }
    }

    if (!state.user || !state.activeWardId) {
      card.innerHTML = ''
        + '<div class="v42c-box-head">'
        + '  <h3 class="v42c-box-title">' + ICONS.chat + '<span>چت زنده ابری بخش و اعلانات فوری تیم CCU</span></h3>'
        + '  <span class="v42c-meta">همگام‌سازی لحظه‌ای فایربیس</span>'
        + '</div>'
        + '<div class="v42c-meta">'
        + (!state.user
          ? 'برای ارتباط لحظه‌ای درون‌برنامه‌ای با همکاران شیفت و دریافت اعلانات پین‌شده، وارد حساب گوگل شوید و به اتاق بخش بپیوندید (چت‌روم Render پایین نیز همچنان در دسترس است).'
          : 'وارد حساب کاربری شده‌اید؛ برای فعال شدن چت زنده و اعلانات تیمی، اتاق بخش CCU بسازید یا کد دعوت همکاران را وارد کنید.')
        + '</div>'
        + '<div class="v42c-btn-row">'
        + (!state.user
          ? '<button type="button" class="v42c-btn is-primary is-sm" id="v42cEmbSignInBtn"' + (!state.sdkReady ? ' disabled' : '') + '>ورود با گوگل</button>'
          : '<button type="button" class="v42c-btn is-primary is-sm" id="v42cEmbWardBtn">ساخت یا پیوستن به اتاق بخش</button>')
        + '</div>';
      const b1 = card.querySelector('#v42cEmbSignInBtn');
      if (b1) b1.onclick = signInWithGoogle;
      const b2 = card.querySelector('#v42cEmbWardBtn');
      if (b2) b2.onclick = () => openSheet('ward');
      return;
    }

    const pinned = state.wardAlerts.filter((a) => a.status !== 'resolved' && a.pinned).slice(0, 3);
    const recentMsgs = state.wardMessages.slice(0, 6);

    card.innerHTML = ''
      + '<div class="v42c-box-head">'
      + '  <h3 class="v42c-box-title">' + ICONS.chat + '<span>اتاق زنده ' + esc((state.wardRoom && state.wardRoom.name) || 'CCU') + '</span></h3>'
      + '  <div class="v42c-btn-row">'
      + '    <button type="button" class="v42c-btn is-sm" id="v42cEmbOpenFullChat">مدیریت کامل چت و اعلانات</button>'
      + '    <button type="button" class="v42c-btn is-sm" id="v42cEmbOpenBeds">تابلوی تخت‌ها (' + state.wardBeds.length + ')</button>'
      + '  </div>'
      + '</div>'
      + (pinned.length
        ? '<div class="v42c-alert-strip">' + pinned.map((a) => ''
          + '<div class="v42c-item is-' + esc(a.severity || 'urgent') + '">'
          + '  <div class="v42c-item-top"><div class="v42c-item-title">[پین فوری] ' + esc(a.title) + '</div><span class="v42c-meta">' + esc(a.authorName || '') + '</span></div>'
          + '  <div class="v42c-item-body">' + esc(a.body) + '</div>'
          + '</div>').join('') + '</div>'
        : '')
      + '<div class="v42c-chat-feed">'
      + (recentMsgs.length ? recentMsgs.map((m) => ''
        + '<div class="v42c-msg' + (m.authorUid === state.user.uid ? ' is-mine' : '') + '">'
        + '  <div class="v42c-item-top"><div class="v42c-item-title">' + esc(m.authorName || 'همکار') + (m.kind === 'handoff' ? ' [تحویل شیفت]' : '') + '</div><span class="v42c-meta">' + esc(formatTs(m.createdAt)) + '</span></div>'
        + '  <div class="v42c-item-body">' + esc(m.text) + '</div>'
        + '</div>').join('') : '<div class="v42c-meta">پیامی در اتاق بخش ثبت نشده است.</div>')
      + '</div>'
      + '<form id="v42cEmbQuickChatForm" style="display:flex;gap:8px;align-items:center;">'
      + '  <input id="v42cEmbQuickMsg" class="v42c-input" placeholder="ارسال سریع پیام به همکاران اتاق بخش..." maxlength="1200" required>'
      + '  <button type="submit" class="v42c-btn is-primary">ارسال</button>'
      + '</form>';

    const bChat = card.querySelector('#v42cEmbOpenFullChat');
    if (bChat) bChat.onclick = () => openSheet('chat');
    const bBeds = card.querySelector('#v42cEmbOpenBeds');
    if (bBeds) bBeds.onclick = () => openSheet('ward');
    const qForm = card.querySelector('#v42cEmbQuickChatForm');
    if (qForm) {
      qForm.onsubmit = async (ev) => {
        ev.preventDefault();
        const inp = card.querySelector('#v42cEmbQuickMsg');
        const ok = await sendWardMessage(inp ? inp.value : '', 'chat');
        if (ok && inp) inp.value = '';
      };
    }
  }

  function renderAllViews() {
    ensureHeaderButton();
    ensureBentoToolButton();
    renderSettingsCloudCard();
    renderEmbeddedWardChatCard();
    renderSheet();
  }

  // --------------------------------------------------------------------------
  // Offline/Online Listeners & Non-Destructive Local Storage Auto-Sync Hook
  // --------------------------------------------------------------------------
  function hookLocalStorageSync() {
    window.addEventListener('online', () => {
      state.online = true;
      renderAllViews();
      if (state.user) {
        toast('اتصال اینترنت برقرار شد؛ همگام‌سازی خودکار فضای ابری آغاز شد.');
        scheduleAutoSync();
      }
    });

    window.addEventListener('offline', () => {
      state.online = false;
      renderAllViews();
      toast('اتصال اینترنت قطع شد؛ برنامه در حالت آفلاین ذخیره می‌کند و پس از اتصال همگام می‌شود.');
    });

    // Cross-tab bridge (e.g., hospital-error-reporter.html writing CARDIAC_ERROR_BRIDGE_FEED_V11)
    window.addEventListener('storage', (ev) => {
      if (!ev || !ev.key) return;
      if (ev.key === LS.ERR_FEED || ev.key === LS.REPORTS || ev.key === LS.CHARTS_LIB) {
        scheduleAutoSync();
      }
    });

    // Non-destructive wrap on window.safeLSSet for automatic background vault backup
    if (typeof window.safeLSSet === 'function' && !window.safeLSSet._v42CloudWrapped) {
      const prevSet = window.safeLSSet;
      const wrapped = function (key, val) {
        const res = prevSet.apply(this, arguments);
        if (
          !suppressLocalBedSync &&
          (key === LS.REPORTS || key === LS.CHARTS_LIB || key === LS.CHART_ACTIVE ||
           key === LS.ERR_FEED || key === LS.HIS || key === LS.CUSTOM_MEDS ||
           key === LS.DOCTORS || key === LS.STAFF || key === LS.THEME_V41)
        ) {
          scheduleAutoSync();
        }
        return res;
      };
      wrapped._v42CloudWrapped = true;
      window.safeLSSet = wrapped;
    }

    // Re-inject Bento tool button whenever Home hub re-renders
    if (window.V41 && typeof window.V41.refreshHome === 'function' && !window.V41.refreshHome._v42Cloud) {
      const prevRefresh = window.V41.refreshHome;
      const wrappedRefresh = function () {
        const out = prevRefresh.apply(this, arguments);
        ensureBentoToolButton();
        return out;
      };
      wrappedRefresh._v42Cloud = true;
      window.V41.refreshHome = wrappedRefresh;
    }
  }

  function init() {
    const savedMeta = lsGet(LS.CLOUD_META, null);
    if (savedMeta && savedMeta.lastSyncAt) state.lastSyncAt = savedMeta.lastSyncAt;

    renderAllViews();
    hookLocalStorageSync();
    bootFirebase();

    setTimeout(() => {
      hookLocalStorageSync();
      renderAllViews();
    }, 650);

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeSheet();
    });

    window.V42Cloud = {
      version: '47.0',
      openSheet,
      openModal: openSheet,
      closeSheet,
      signIn: signInWithGoogle,
      signOut: signOutUser,
      syncNow: () => syncAllPersonalVault(false),
      scheduleAutoSync,
      syncSpecialties: () => {
        if (state.user && state.db) return syncSpecialtyStatesToCloud();
        return Promise.resolve(0);
      },
      syncAccreditation: () => {
        if (state.user && state.db) syncAccreditationStateToCloud();
      },
      upsertCustomPolicy: upsertCustomPolicyToCloud,
      deleteCustomPolicy: deleteCustomPolicyFromCloud,
      createWard: createWardRoom,
      joinWard: joinWardByCode,
      leaveWard: leaveActiveWard,
      pushLocalBeds: pushLocalBedsToWard,
      getStatus: () => ({
        signedIn: Boolean(state.user),
        wardId: state.activeWardId || ''
      }),
      getState: () => ({
        sdkReady: state.sdkReady,
        online: state.online,
        signedIn: Boolean(state.user),
        uid: state.user ? state.user.uid : '',
        activeWardId: state.activeWardId,
        wardName: state.wardRoom ? state.wardRoom.name : '',
        counts: {
          reports: state.cloudReports.length,
          charts: state.cloudCharts.length,
          errors: state.cloudErrors.length,
          customPolicies: state.cloudCustomPolicies.length,
          specialtyStates: state.cloudSpecialtyStates.length,
          beds: state.wardBeds.length,
          messages: state.wardMessages.length,
          alerts: state.wardAlerts.length
        }
      })
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 60));
  } else {
    setTimeout(init, 60);
  }
})();

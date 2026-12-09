/* ============================================================================
 * Nursing Command Center v52.0 — Pro Monthly Subscription & Trial Quota Engine
 * - 250,000 Toman / 30-day Pro Monthly Plan (نسخه پرو)
 * - 3 Activation Paths:
 *     1. ZarinPal Online Payment Gateway (/api/billing/zarinpal/request + verify)
 *     2. Card-to-Card Receipt Submission + Admin Approval Panel
 *     3. Atomic Single-Use Redeem/License Codes (PRO-XXXX-XXXX)
 * - Lifetime 2-Use Free Trial per Special Feature across all 13 Specialties
 * - Core daily nursing tools & localStorage stay 100% Free & Offline-First
 * ============================================================================ */
(function () {
  'use strict';

  const ADMIN_EMAIL = 'mortezashakouri1376@gmail.com';
  const LS_KEYS = {
    SUB_CACHE: 'V52_PRO_BILLING_STATE',
    USAGE: 'V52_PRO_USAGE_COUNTS',
    ZP_TOKEN: 'V52_PRO_ZP_TOKEN',
    CONFIG_CACHE: 'V52_PRO_CONFIG_CACHE'
  };

  const DEFAULT_CONFIG = {
    priceToman: 250000,
    durationDays: 30,
    cardNumber: '',
    cardHolder: '',
    bankName: '',
    supportContact: ''
  };

  const state = {
    activeTab: 'upgrade', // 'upgrade' | 'status' | 'admin'
    lockedFeatureKey: '',
    lockedFeatureTitle: '',
    busyAction: '',
    feedback: '', // { type: 'ok'|'err'|'warn', text: '' }
    gateway: { checked: false, zarinpalConfigured: false, sandbox: false, priceToman: 250000, durationDays: 30 },
    config: { ...DEFAULT_CONFIG },
    cloudSub: null,
    sqlSub: null,
    zpSub: null, // verified HMAC token subscription from ZarinPal
    sqlTransactions: [],
    sqlAdmin: null,
    sqlLoading: false,
    usageCounts: {},
    myRequests: [],
    adminRequests: [],
    adminCodes: [],
    user: null,
    sdkReady: false
  };

  const unsubs = [];

  // --------------------------------------------------------------------------
  // Core Delegation & Defensive Helpers
  // --------------------------------------------------------------------------
  function Core() {
    return window.CardiacCore || {};
  }

  function esc(str) {
    if (Core().escHtml) return Core().escHtml(str);
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function clip(val, maxLen) {
    const s = String(val == null ? '' : val).trim();
    return s.length > maxLen ? s.slice(0, maxLen) : s;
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

  function lsSet(key, val) {
    try {
      localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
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

  function formatToman(amount) {
    if (Core().formatToman) return Core().formatToman(amount);
    return Number(amount || 250000).toLocaleString('fa-IR') + ' تومان';
  }

  function formatFaNum(n) {
    try {
      return new Intl.NumberFormat('fa-IR').format(Number(n) || 0);
    } catch (e) {
      return String(n || 0);
    }
  }

  function formatJalaliDate(ts) {
    const ms = Core().parseTimestampMs ? Core().parseTimestampMs(ts) : Number(ts || 0);
    if (!ms) return '—';
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date(ms));
    } catch (e) {
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  function formatJalaliDateTime(ts) {
    const ms = Core().parseTimestampMs ? Core().parseTimestampMs(ts) : Number(ts || 0);
    if (!ms) return '—';
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
      }).format(new Date(ms));
    } catch (e) {
      return new Date(ms).toISOString().slice(0, 16);
    }
  }

  function sanitizeId(raw, prefix) {
    const cleaned = String(raw || '')
      .replace(/[^a-zA-Z0-9_-]/g, '_')
      .replace(/_+/g, '_')
      .replace(/^_|_$/g, '');
    if (cleaned.length >= 1 && cleaned.length <= 120) return cleaned;
    return (prefix || 'req') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function getFbCtx() {
    if (window.V42Cloud && typeof window.V42Cloud.getFirebaseContext === 'function') {
      return window.V42Cloud.getFirebaseContext();
    }
    return { fb: null, auth: null, db: null, user: null, online: navigator.onLine !== false, sdkReady: false };
  }

  function isAdminUser() {
    const u = state.user || getFbCtx().user;
    return Boolean(u && u.email && u.emailVerified !== false && String(u.email).toLowerCase() === ADMIN_EMAIL);
  }

  // Pick the active subscription with the latest expiry between Firestore sub, Cloud SQL sub, verified ZP token sub, and offline cache
  function getEffectiveSubscription() {
    const parseMs = Core().parseTimestampMs || ((v) => Number(v || 0));
    const isAct = Core().isSubscriptionActive || (() => false);
    const candidates = [];

    if (state.cloudSub && isAct(state.cloudSub)) candidates.push(state.cloudSub);
    if (state.sqlSub && isAct(state.sqlSub)) candidates.push(state.sqlSub);
    if (state.zpSub && isAct(state.zpSub)) candidates.push(state.zpSub);

    if (!candidates.length) {
      const cached = lsGet(LS_KEYS.SUB_CACHE, null);
      if (cached && isAct(cached)) {
        // Only trust cached sub if offline or signed-in uid matches (or anonymous zarinpal)
        const curUid = state.user ? state.user.uid : '';
        if (!curUid || !cached.uid || cached.uid === curUid || cached.source === 'zarinpal') {
          candidates.push(cached);
        }
      }
    }

    if (!candidates.length) return state.cloudSub || state.sqlSub || state.zpSub || null;
    candidates.sort((a, b) => parseMs(b.expiresAt) - parseMs(a.expiresAt));
    return candidates[0];
  }

  function persistSubscriptionCache(sub) {
    if (!sub || typeof sub !== 'object') return;
    const parseMs = Core().parseTimestampMs || ((v) => Number(v || 0));
    lsSet(LS_KEYS.SUB_CACHE, {
      uid: sub.uid || '',
      plan: sub.plan || 'free',
      status: sub.status || 'none',
      source: sub.source || 'none',
      priceToman: Number(sub.priceToman) || 0,
      refId: sub.refId || '',
      redeemCode: sub.redeemCode || '',
      startedAt: parseMs(sub.startedAt),
      expiresAt: parseMs(sub.expiresAt),
      updatedAt: Date.now()
    });
  }

  function isProActive() {
    if (isAdminUser()) return true;
    const sub = getEffectiveSubscription();
    const fn = Core().isSubscriptionActive;
    return fn ? fn(sub) : false;
  }

  function getRemainingDays() {
    if (isAdminUser()) return 999;
    const sub = getEffectiveSubscription();
    const fn = Core().getRemainingProDays;
    return fn ? fn(sub) : 0;
  }

  function loadLocalUsage() {
    const saved = lsGet(LS_KEYS.USAGE, {});
    state.usageCounts = (saved && typeof saved === 'object' && !Array.isArray(saved)) ? saved : {};
  }

  function saveLocalUsage() {
    lsSet(LS_KEYS.USAGE, state.usageCounts);
  }

  async function syncUsageToCloud() {
    const ctx = getFbCtx();
    if (!ctx.user || !ctx.db || !ctx.fb) return;
    try {
      const ref = ctx.fb.doc(ctx.db, 'users', ctx.user.uid, 'billing', 'usage');
      await ctx.fb.setDoc(ref, {
        uid: ctx.user.uid,
        counts: state.usageCounts,
        updatedAt: ctx.fb.serverTimestamp()
      });
    } catch (err) {
      console.warn('[V52Billing] usage sync skipped:', err && err.message ? err.message : err);
    }
  }

  // --------------------------------------------------------------------------
  // Unified 2-Use Trial Gate API
  // --------------------------------------------------------------------------
  function canUseSilent(featureKey) {
    if (isAdminUser() || isProActive()) return true;
    const evalFn = Core().evaluateFeatureAccess;
    if (!evalFn) return true;
    const res = evalFn(featureKey, state.usageCounts, getEffectiveSubscription(), isAdminUser());
    return Boolean(res.allowed);
  }

  function requireFeature(featureKey, customTitleFa) {
    const evalFn = Core().evaluateFeatureAccess;
    const recFn = Core().recordFeatureTrialUse;
    if (!evalFn || !recFn) return true;

    const access = evalFn(featureKey, state.usageCounts, getEffectiveSubscription(), isAdminUser());
    if (access.isAdmin || access.isPro) {
      return true;
    }

    const title = customTitleFa || (access.meta && access.meta.titleFa) || 'قابلیت ویژه';
    if (access.allowed) {
      state.usageCounts = recFn(access.meta.key, state.usageCounts);
      saveLocalUsage();
      syncUsageToCloud();
      const usedNow = state.usageCounts[access.meta.key] || 1;
      const left = Math.max(0, access.limit - usedNow);
      const msg = left > 0
        ? `استفاده ${formatFaNum(usedNow)} از ${formatFaNum(access.limit)} تست رایگان «${title}» (${formatFaNum(left)} بار دیگر باقی مانده)`
        : `آخرین تست رایگان (${formatFaNum(usedNow)} از ${formatFaNum(access.limit)}) برای «${title}» فعال شد — برای استفاده نامحدود نسخه پرو را تهیه کنید.`;
      toast(msg);
      renderAll();
      return true;
    }

    // Trial exhausted -> open upgrade drawer focused on this feature
    openDrawer('upgrade', access.meta.key, title);
    return false;
  }

  // --------------------------------------------------------------------------
  // Backend Gateway Status & ZarinPal Token Verification
  // --------------------------------------------------------------------------
  async function checkGatewayStatus() {
    try {
      const resp = await fetch('./api/billing/status', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data && data.ok) {
        state.gateway = {
          checked: true,
          zarinpalConfigured: Boolean(data.zarinpalConfigured),
          sandbox: Boolean(data.sandbox),
          priceToman: Number(data.priceToman) || 250000,
          durationDays: Number(data.durationDays) || 30
        };
        if (!state.config.priceToman) state.config.priceToman = state.gateway.priceToman;
        renderSheet();
      }
    } catch (e) {
      // Offline or static hosting — card-to-card & redeem code still work cleanly
    }
  }

  async function verifyStoredZarinPalToken() {
    const rawToken = (() => {
      try { return localStorage.getItem(LS_KEYS.ZP_TOKEN) || ''; } catch (e) { return ''; }
    })();
    if (!rawToken) return;
    try {
      const resp = await fetch('./api/billing/verify-token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: rawToken })
      });
      const data = await resp.json();
      if (resp.ok && data && data.ok && data.valid && data.subscription) {
        const s = data.subscription;
        state.zpSub = {
          uid: s.uid || '',
          plan: 'pro',
          status: 'active',
          source: 'zarinpal',
          priceToman: Number(s.priceToman) || 250000,
          refId: String(s.refId || ''),
          redeemCode: '',
          startedAt: Number(s.startedAt || s.startedAtMs) || Date.now(),
          expiresAt: Number(s.expiresAt || s.expiresAtMs) || 0
        };
        persistSubscriptionCache(state.zpSub);
        renderAll();
      } else if (resp.ok && data && data.valid === false) {
        // Token expired or tampered — clear local token
        try { localStorage.removeItem(LS_KEYS.ZP_TOKEN); } catch (e) {}
        state.zpSub = null;
      }
    } catch (e) {
      // Offline: keep cached sub intact until next online check
    }
  }

  async function getFirebaseBearerHeaders(extra) {
    const headers = Object.assign({ 'Content-Type': 'application/json' }, extra || {});
    try {
      const ctx = getFbCtx();
      if (ctx.user && typeof ctx.user.getIdToken === 'function') {
        const idToken = await ctx.user.getIdToken();
        if (idToken) headers['Authorization'] = 'Bearer ' + idToken;
      }
    } catch (e) {}
    return headers;
  }

  async function fetchSqlBillingHistory() {
    const ctx = getFbCtx();
    if (!ctx.user || navigator.onLine === false) return;
    state.sqlLoading = true;
    try {
      const headers = await getFirebaseBearerHeaders();
      const resp = await fetch('./api/billing/sql/history', { headers, cache: 'no-store' });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data && data.ok) {
        state.sqlTransactions = Array.isArray(data.transactions) ? data.transactions : [];
        if (data.activeSubscription) {
          state.sqlSub = Object.assign({ uid: ctx.user.uid }, data.activeSubscription);
          persistSubscriptionCache(state.sqlSub);
        } else {
          state.sqlSub = null;
        }
      }
    } catch (e) {
      // Offline or transient failure: preserve existing cached state
    } finally {
      state.sqlLoading = false;
      renderAll();
    }
  }

  async function fetchAdminSqlAnalytics() {
    if (!isAdminUser() || navigator.onLine === false) return;
    try {
      const headers = await getFirebaseBearerHeaders();
      const resp = await fetch('./api/billing/sql/admin-analytics', { headers, cache: 'no-store' });
      const data = await resp.json().catch(() => ({}));
      if (resp.ok && data && data.ok) {
        state.sqlAdmin = data;
        renderAll();
      }
    } catch (e) {}
  }

  async function handleZarinPalCallbackIfPresent() {
    let params;
    try {
      params = new URLSearchParams(window.location.search);
    } catch (e) {
      return;
    }
    if (params.get('zp_callback') !== '1') return;

    const authority = params.get('Authority') || '';
    const status = params.get('Status') || '';

    // Clean URL immediately so refresh never re-submits
    try {
      const cleanUrl = new URL(window.location.href);
      cleanUrl.searchParams.delete('zp_callback');
      cleanUrl.searchParams.delete('Authority');
      cleanUrl.searchParams.delete('Status');
      window.history.replaceState({}, document.title, cleanUrl.pathname + cleanUrl.search + cleanUrl.hash);
    } catch (e) {}

    if (status !== 'OK' || !authority) {
      state.feedback = { type: 'warn', text: 'پرداخت در درگاه زرین‌پال لغو یا ناتمام ماند.' };
      openBillingTab('upgrade');
      return;
    }

    state.feedback = { type: 'warn', text: 'در حال تایید نهایی تراکنش با زرین‌پال...' };
    openBillingTab('status');

    try {
      const ctx = getFbCtx();
      const headers = await getFirebaseBearerHeaders();
      const resp = await fetch('./api/billing/zarinpal/verify', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          authority,
          status,
          uid: ctx.user ? ctx.user.uid : '',
          email: ctx.user ? ctx.user.email : ''
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        state.feedback = { type: 'err', text: (data && data.error) || 'تایید پرداخت زرین‌پال ناموفق بود.' };
        renderAll();
        return;
      }

      if (data.token) {
        try { localStorage.setItem(LS_KEYS.ZP_TOKEN, data.token); } catch (e) {}
      }
      state.zpSub = {
        uid: (ctx.user && ctx.user.uid) || '',
        plan: 'pro',
        status: 'active',
        source: 'zarinpal',
        priceToman: Number(data.priceToman) || 250000,
        refId: String(data.refId || ''),
        redeemCode: '',
        startedAt: Number(data.startedAt) || Date.now(),
        expiresAt: Number(data.expiresAt) || (Date.now() + 30 * 86400000)
      };
      persistSubscriptionCache(state.zpSub);
      state.feedback = {
        type: 'ok',
        text: `اشتراک پرو ماهانه با موفقیت فعال شد! کد پیگیری زرین‌پال: ${data.refId || 'ثبت شد'}`
      };
      toast('اشتراک نسخه پرو با موفقیت فعال شد.');
      fetchSqlBillingHistory();
      renderAll();
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در ارتباط با سرور تایید پرداخت؛ لطفاً اتصال اینترنت را بررسی کنید.' };
      renderAll();
    }
  }

  // --------------------------------------------------------------------------
  // Firestore Listeners (Billing Config, User Sub, Usage, Requests, Admin)
  // --------------------------------------------------------------------------
  function clearListeners() {
    while (unsubs.length) {
      const fn = unsubs.pop();
      try { fn(); } catch (e) {}
    }
  }

  function attachBillingListeners() {
    clearListeners();
    const ctx = getFbCtx();
    state.user = ctx.user || null;
    state.sdkReady = Boolean(ctx.sdkReady);

    if (!ctx.sdkReady || !ctx.db || !ctx.fb || !ctx.user) {
      state.cloudSub = null;
      state.myRequests = [];
      state.adminRequests = [];
      state.adminCodes = [];
      renderAll();
      return;
    }

    const { fb, db, user } = ctx;
    const uid = user.uid;

    // 1. Public Billing Config (Card-to-Card details)
    unsubs.push(fb.onSnapshot(
      fb.doc(db, 'billingConfig', 'settings'),
      (snap) => {
        if (snap.exists()) {
          const d = snap.data() || {};
          state.config = {
            priceToman: Number(d.priceToman) || 250000,
            durationDays: Number(d.durationDays) || 30,
            cardNumber: String(d.cardNumber || ''),
            cardHolder: String(d.cardHolder || ''),
            bankName: String(d.bankName || ''),
            supportContact: String(d.supportContact || '')
          };
          lsSet(LS_KEYS.CONFIG_CACHE, state.config);
          renderSheet();
        }
      },
      () => {}
    ));

    // 2. User Subscription Status
    unsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'billing', 'subscription'),
      (snap) => {
        if (snap.exists()) {
          state.cloudSub = snap.data();
          persistSubscriptionCache(state.cloudSub);
        } else {
          state.cloudSub = null;
        }
        renderAll();
      },
      () => {}
    ));

    // 3. User Trial Usage Counts (Merge Math.max with local)
    unsubs.push(fb.onSnapshot(
      fb.doc(db, 'users', uid, 'billing', 'usage'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {};
          const cloudCounts = data.counts && typeof data.counts === 'object' ? data.counts : {};
          const mergeFn = Core().mergeUsageCounts;
          state.usageCounts = mergeFn ? mergeFn(state.usageCounts, cloudCounts) : { ...state.usageCounts, ...cloudCounts };
          saveLocalUsage();
          renderAll();
        } else if (Object.keys(state.usageCounts).length > 0) {
          syncUsageToCloud();
        }
      },
      () => {}
    ));

    // 4. User's Own Payment Requests (client-sorted to avoid composite index requirement)
    unsubs.push(fb.onSnapshot(
      fb.query(fb.collection(db, 'paymentRequests'), fb.where('uid', '==', uid), fb.limit(25)),
      (snap) => {
        const rows = [];
        snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
        const parseMs = Core().parseTimestampMs || ((v) => Number(v || 0));
        rows.sort((a, b) => parseMs(b.createdAt) - parseMs(a.createdAt));
        state.myRequests = rows;
        renderSheet();
      },
      () => {}
    ));

    // 5. Admin Queues (Only attached for Admin account)
    if (isAdminUser()) {
      unsubs.push(fb.onSnapshot(
        fb.query(fb.collection(db, 'paymentRequests'), fb.orderBy('createdAt', 'desc'), fb.limit(60)),
        (snap) => {
          const rows = [];
          snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
          state.adminRequests = rows;
          renderSheet();
        },
        () => {}
      ));

      unsubs.push(fb.onSnapshot(
        fb.query(fb.collection(db, 'redeemCodes'), fb.orderBy('createdAt', 'desc'), fb.limit(80)),
        (snap) => {
          const rows = [];
          snap.forEach((d) => rows.push({ id: d.id, ...d.data() }));
          state.adminCodes = rows;
          renderSheet();
        },
        () => {}
      ));
    }

    fetchSqlBillingHistory();
    if (isAdminUser()) fetchAdminSqlAnalytics();
    renderAll();
  }

  // --------------------------------------------------------------------------
  // Payment & Activation Flows (ZarinPal, Card-to-Card, Redeem Code)
  // --------------------------------------------------------------------------
  async function startZarinPalCheckout() {
    if (state.busyAction) return;
    if (navigator.onLine === false) {
      state.feedback = { type: 'err', text: 'برای پرداخت آنلاین اتصال اینترنت لازم است.' };
      renderAll();
      return;
    }
    state.busyAction = 'zarinpal';
    state.feedback = '';
    renderAll();
    try {
      const ctx = getFbCtx();
      const headers = await getFirebaseBearerHeaders();
      const callbackUrl = window.location.origin + window.location.pathname;
      const resp = await fetch('./api/billing/zarinpal/request', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          uid: ctx.user ? ctx.user.uid : '',
          email: ctx.user ? ctx.user.email : '',
          callbackUrl
        })
      });
      const data = await resp.json();
      if (!resp.ok || !data.ok) {
        if (data && data.code === 'gateway_unconfigured') {
          state.feedback = {
            type: 'warn',
            text: 'درگاه آنلاین زرین‌پال هنوز توسط مدیر سامانه تنظیم نشده است. می‌توانید همین الان از روش کارت‌به‌کارت یا کد اشتراک استفاده کنید.'
          };
        } else {
          state.feedback = { type: 'err', text: (data && data.error) || 'خطا در اتصال به درگاه زرین‌پال.' };
        }
        return;
      }
      if (data.paymentUrl) {
        window.location.href = data.paymentUrl;
      }
    } catch (err) {
      state.feedback = { type: 'err', text: 'ارتباط با سرور پرداخت برقرار نشد. از کارت‌به‌کارت یا کد اشتراک استفاده کنید.' };
    } finally {
      state.busyAction = '';
      renderAll();
    }
  }

  async function submitCardToCardReceipt(trackingCode, cardLast4, payerNote) {
    const ctx = getFbCtx();
    if (!ctx.user || !ctx.db || !ctx.fb) {
      state.feedback = { type: 'warn', text: 'برای ثبت رسید کارت‌به‌کارت ابتدا با حساب گوگل وارد شوید.' };
      renderSheet();
      return;
    }
    const cleanTrack = clip(trackingCode, 64).replace(/[۰-۹٠-٩]/g, (c) => (Core().normFa ? Core().normFa(c) : c));
    const cleanLast4 = clip(cardLast4, 8).replace(/[^0-9۰-۹]/g, '').slice(0, 4);
    if (cleanTrack.length < 4) {
      state.feedback = { type: 'err', text: 'شماره پیگیری یا مرجع بانکی باید حداقل ۴ کاراکتر باشد.' };
      renderSheet();
      return;
    }

    state.busyAction = 'card';
    state.feedback = '';
    renderSheet();
    try {
      const reqId = sanitizeId('c2c_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6), 'c2c');
      const ref = ctx.fb.doc(ctx.db, 'paymentRequests', reqId);
      await ctx.fb.setDoc(ref, {
        requestId: reqId,
        uid: ctx.user.uid,
        userEmail: clip(ctx.user.email || '', 160),
        userName: clip(ctx.user.displayName || 'پرستار', 120),
        method: 'card_to_card',
        amountToman: Number(state.config.priceToman) || 250000,
        durationDays: Number(state.config.durationDays) || 30,
        trackingCode: cleanTrack,
        cardLast4: cleanLast4,
        payerNote: clip(payerNote, 400),
        status: 'pending',
        adminNote: '',
        createdAt: ctx.fb.serverTimestamp(),
        updatedAt: ctx.fb.serverTimestamp()
      });
      state.feedback = {
        type: 'ok',
        text: 'رسید کارت‌به‌کارت با موفقیت ثبت شد و در صف تایید مدیر قرار گرفت. پس از تایید، نسخه پرو به‌صورت خودکار روی حساب شما فعال می‌شود.'
      };
      toast('رسید کارت‌به‌کارت ثبت شد.');
      state.activeTab = 'status';
    } catch (err) {
      state.feedback = { type: 'err', text: 'ثبت رسید ناموفق بود: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  async function redeemProCode(rawCode) {
    const ctx = getFbCtx();
    if (!ctx.user || !ctx.db || !ctx.fb) {
      state.feedback = { type: 'warn', text: 'برای فعال‌سازی کد اشتراک ابتدا با حساب گوگل وارد شوید.' };
      renderSheet();
      return;
    }
    const normCode = Core().normalizeRedeemCode ? Core().normalizeRedeemCode(rawCode) : String(rawCode || '').trim().toUpperCase();
    if (!normCode) {
      state.feedback = { type: 'err', text: 'فرمت کد اشتراک معتبر نیست (مثال: PRO-XXXX-XXXX).' };
      renderSheet();
      return;
    }

    state.busyAction = 'redeem';
    state.feedback = '';
    renderSheet();
    try {
      const { fb, db, user } = ctx;
      const codeRef = fb.doc(db, 'redeemCodes', normCode);
      const codeSnap = await fb.getDoc(codeRef);
      if (!codeSnap.exists()) {
        state.feedback = { type: 'err', text: 'کد اشتراک واردشده یافت نشد.' };
        return;
      }
      const codeData = codeSnap.data();
      if (!codeData || codeData.status !== 'active') {
        state.feedback = { type: 'err', text: codeData && codeData.status === 'used' ? 'این کد اشتراک قبلاً مصرف شده است.' : 'این کد اشتراک غیرفعال یا لغو شده است.' };
        return;
      }

      const subRef = fb.doc(db, 'users', user.uid, 'billing', 'subscription');
      const existingSubSnap = await fb.getDoc(subRef);
      const existingSub = existingSubSnap.exists() ? existingSubSnap.data() : null;

      const nowMs = Date.now();
      const durationDays = Math.max(1, Math.min(365, Math.floor(Number(codeData.durationDays) || 30)));
      const nextExpMs = Core().computeExtendedExpiryMs
        ? Core().computeExtendedExpiryMs(existingSub, durationDays, nowMs)
        : (nowMs + durationDays * 86400000);

      const batch = fb.writeBatch(db);
      batch.update(codeRef, {
        status: 'used',
        redeemedByUid: user.uid,
        redeemedByEmail: clip(user.email || '', 160),
        updatedAt: fb.serverTimestamp()
      });
      batch.set(subRef, {
        uid: user.uid,
        plan: 'pro',
        status: 'active',
        source: 'redeem_code',
        priceToman: 0,
        refId: '',
        redeemCode: normCode,
        startedAt: fb.Timestamp.fromMillis(nowMs),
        expiresAt: fb.Timestamp.fromMillis(nextExpMs),
        updatedAt: fb.serverTimestamp()
      });
      await batch.commit();

      state.feedback = {
        type: 'ok',
        text: `کد اشتراک ${normCode} تایید شد! نسخه پرو به مدت ${formatFaNum(durationDays)} روز روی حساب شما فعال شد.`
      };
      toast('نسخه پرو با کد اشتراک فعال شد.');
      state.activeTab = 'status';
      renderAll();
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در فعال‌سازی کد اشتراک: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  // --------------------------------------------------------------------------
  // Admin Actions (Approve/Reject Card-to-Card, Generate/Revoke Codes, Config)
  // --------------------------------------------------------------------------
  async function adminApproveRequest(req, adminNote) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb) return;

    state.busyAction = 'adm_' + req.requestId;
    state.feedback = '';
    renderSheet();
    try {
      const { fb, db } = ctx;
      const reqRef = fb.doc(db, 'paymentRequests', req.requestId);
      const subRef = fb.doc(db, 'users', req.uid, 'billing', 'subscription');
      const existingSnap = await fb.getDoc(subRef);
      const existingSub = existingSnap.exists() ? existingSnap.data() : null;

      const nowMs = Date.now();
      const durationDays = Math.max(1, Math.min(365, Math.floor(Number(req.durationDays) || 30)));
      const nextExpMs = Core().computeExtendedExpiryMs
        ? Core().computeExtendedExpiryMs(existingSub, durationDays, nowMs)
        : (nowMs + durationDays * 86400000);

      const batch = fb.writeBatch(db);
      batch.update(reqRef, {
        status: 'approved',
        adminNote: clip(adminNote || 'تایید شد و اشتراک پرو فعال گردید', 300),
        updatedAt: fb.serverTimestamp()
      });
      batch.set(subRef, {
        uid: req.uid,
        plan: 'pro',
        status: 'active',
        source: 'card_to_card',
        priceToman: Number(req.amountToman) || 250000,
        refId: clip(req.trackingCode || '', 120),
        redeemCode: '',
        startedAt: fb.Timestamp.fromMillis(nowMs),
        expiresAt: fb.Timestamp.fromMillis(nextExpMs),
        updatedAt: fb.serverTimestamp()
      });
      await batch.commit();

      state.feedback = { type: 'ok', text: `رسید کاربر ${req.userEmail || req.uid} تایید و اشتراک پرو فعال شد.` };
      toast('اشتراک کاربر فعال شد.');
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در تایید رسید: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  async function adminRejectRequest(req, adminNote) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb) return;

    state.busyAction = 'adm_' + req.requestId;
    state.feedback = '';
    renderSheet();
    try {
      const { fb, db } = ctx;
      const reqRef = fb.doc(db, 'paymentRequests', req.requestId);
      await fb.updateDoc(reqRef, {
        status: 'rejected',
        adminNote: clip(adminNote || 'رسید بانکی قابل تطبیق نبود', 300),
        updatedAt: fb.serverTimestamp()
      });
      state.feedback = { type: 'warn', text: 'درخواست پرداخت رد شد.' };
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در رد درخواست: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  function generateRandomCode() {
    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    const part = (len) => {
      let out = '';
      const bytes = new Uint8Array(len);
      if (window.crypto && window.crypto.getRandomValues) {
        window.crypto.getRandomValues(bytes);
      } else {
        for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
      }
      for (let i = 0; i < len; i++) out += alphabet[bytes[i] % alphabet.length];
      return out;
    };
    return 'PRO-' + part(4) + '-' + part(4);
  }

  async function adminGenerateCodes(count, durationDays, note) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb || !ctx.user) return;

    const safeCount = Math.max(1, Math.min(10, Math.floor(Number(count) || 1)));
    const safeDays = Math.max(1, Math.min(365, Math.floor(Number(durationDays) || 30)));
    const safeNote = clip(note || '', 160);

    state.busyAction = 'gen_codes';
    state.feedback = '';
    renderSheet();
    try {
      const { fb, db, user } = ctx;
      const created = [];
      const batch = fb.writeBatch(db);
      for (let i = 0; i < safeCount; i++) {
        const code = generateRandomCode();
        created.push(code);
        batch.set(fb.doc(db, 'redeemCodes', code), {
          code,
          durationDays: safeDays,
          note: safeNote,
          status: 'active',
          createdByUid: user.uid,
          redeemedByUid: '',
          redeemedByEmail: '',
          createdAt: fb.serverTimestamp(),
          updatedAt: fb.serverTimestamp()
        });
      }
      await batch.commit();
      state.feedback = { type: 'ok', text: `${formatFaNum(created.length)} کد اشتراک ساخته شد: ${created.join(' , ')}` };
      toast('کد اشتراک جدید ایجاد شد.');
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در ساخت کد اشتراک: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  async function adminRevokeCode(codeId) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb) return;
    try {
      await ctx.fb.updateDoc(ctx.fb.doc(ctx.db, 'redeemCodes', codeId), {
        status: 'revoked',
        updatedAt: ctx.fb.serverTimestamp()
      });
      toast('کد ' + codeId + ' لغو شد.');
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در لغو کد: ' + clip(err && err.message ? err.message : err, 120) };
      renderSheet();
    }
  }

  async function adminSaveBillingConfig(cfg) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb) return;
    state.busyAction = 'save_cfg';
    state.feedback = '';
    renderSheet();
    try {
      const payload = {
        priceToman: Math.max(10000, Math.min(10000000, Math.floor(Number(cfg.priceToman) || 250000))),
        durationDays: Math.max(1, Math.min(365, Math.floor(Number(cfg.durationDays) || 30))),
        cardNumber: clip(cfg.cardNumber, 32),
        cardHolder: clip(cfg.cardHolder, 120),
        bankName: clip(cfg.bankName, 80),
        supportContact: clip(cfg.supportContact, 160),
        updatedAt: ctx.fb.serverTimestamp()
      };
      await ctx.fb.setDoc(ctx.fb.doc(ctx.db, 'billingConfig', 'settings'), payload);
      state.feedback = { type: 'ok', text: 'مشخصات شماره کارت و تعرفه با موفقیت ذخیره شد.' };
      toast('تنظیمات پرداخت ذخیره شد.');
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در ذخیره تنظیمات: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  async function adminGrantDirectPro(targetUid, durationDays) {
    if (!isAdminUser()) return;
    const ctx = getFbCtx();
    if (!ctx.db || !ctx.fb) return;
    const uid = clip(targetUid, 128);
    if (!/^[a-zA-Z0-9_-]{4,128}$/.test(uid)) {
      state.feedback = { type: 'err', text: 'شناسه کاربر (UID) معتبر نیست.' };
      renderSheet();
      return;
    }
    state.busyAction = 'grant_uid';
    state.feedback = '';
    renderSheet();
    try {
      const { fb, db } = ctx;
      const subRef = fb.doc(db, 'users', uid, 'billing', 'subscription');
      const existingSnap = await fb.getDoc(subRef);
      const existingSub = existingSnap.exists() ? existingSnap.data() : null;
      const nowMs = Date.now();
      const days = Math.max(1, Math.min(365, Math.floor(Number(durationDays) || 30)));
      const nextExpMs = Core().computeExtendedExpiryMs
        ? Core().computeExtendedExpiryMs(existingSub, days, nowMs)
        : (nowMs + days * 86400000);

      await fb.setDoc(subRef, {
        uid,
        plan: 'pro',
        status: 'active',
        source: 'admin_grant',
        priceToman: 0,
        refId: 'ADMIN',
        redeemCode: '',
        startedAt: fb.Timestamp.fromMillis(nowMs),
        expiresAt: fb.Timestamp.fromMillis(nextExpMs),
        updatedAt: fb.serverTimestamp()
      });
      state.feedback = { type: 'ok', text: `اشتراک پرو ${formatFaNum(days)} روزه برای کاربر ${uid} فعال شد.` };
      toast('اشتراک مستقیم فعال شد.');
    } catch (err) {
      state.feedback = { type: 'err', text: 'خطا در فعال‌سازی مستقیم: ' + clip(err && err.message ? err.message : err, 120) };
    } finally {
      state.busyAction = '';
      renderSheet();
    }
  }

  // --------------------------------------------------------------------------
  // UI Rendering (Header Entry, Settings Card, 3-Tab Pro Drawer)
  // --------------------------------------------------------------------------
  const ICONS = {
    crown: '<span class="v52p-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M3 18h18l-2-11-4.5 4.5L12 5l-2.5 6.5L5 7l-2 11z"/></svg></span>',
    check: '<span class="v52p-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg></span>',
    card: '<span class="v52p-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2"/><line x1="2" y1="10" x2="22" y2="10"/></svg></span>',
    key: '<span class="v52p-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="7.5" cy="15.5" r="4.5"/><path d="M21 2l-9.6 9.6"/><path d="M15.5 7.5l3 3"/></svg></span>',
    shield: '<span class="v52p-ico" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M12 2l7 4v6c0 5-3.5 9-7 10-3.5-1-7-5-7-10V6l7-4z"/></svg></span>'
  };

  function copyReliable(text, msg) {
    if (!text) return;
    if (typeof window.copyTextReliable === 'function') {
      window.copyTextReliable(text, msg || 'کپی شد');
    } else if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(msg || 'کپی شد')).catch(() => {});
    }
  }

  function openBillingTab(subTab) {
    if (subTab === 'admin' && !isAdminUser()) state.activeTab = 'upgrade';
    else if (subTab) state.activeTab = subTab;
    closeDrawer();
    if (typeof window.switchTab === 'function') {
      window.switchTab('billing');
    }
    if (!state.gateway.checked) checkGatewayStatus();
    if (state.user) {
      fetchSqlBillingHistory();
      if (isAdminUser()) fetchAdminSqlAnalytics();
    }
    renderDedicatedTab();
  }

  function ensureHeaderButton() {
    const hdr = document.querySelector('header');
    if (!hdr) return;
    let btn = document.getElementById('v52ProHdrBtn');
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.id = 'v52ProHdrBtn';
      btn.className = 'v52p-hide-print';
      btn.setAttribute('aria-label', 'تب پرداخت زرین‌پال و اشتراک نسخه پرو');
      btn.onclick = () => openBillingTab(isAdminUser() ? 'admin' : (isProActive() ? 'status' : 'upgrade'));

      const cloudBtn = document.getElementById('v42CloudHdrBtn');
      if (cloudBtn && cloudBtn.parentNode) {
        cloudBtn.parentNode.insertBefore(btn, cloudBtn);
      } else {
        const actions = hdr.querySelector('.hdr-actions, .header-actions, .top-actions') || hdr;
        actions.appendChild(btn);
      }
    }

    const admin = isAdminUser();
    const pro = isProActive();
    const days = getRemainingDays();
    btn.classList.toggle('is-admin', admin);
    btn.classList.toggle('is-pro', !admin && pro);
    if (admin) {
      btn.innerHTML = ICONS.shield + '<span>مدیریت پرو</span>';
    } else if (pro) {
      btn.innerHTML = ICONS.crown + '<span>پرو · ' + formatFaNum(days) + ' روز</span>';
    } else {
      btn.innerHTML = ICONS.crown + '<span>خرید پرو</span>';
    }
  }

  function renderSettingsCard() {
    const tab = document.getElementById('tab-settings');
    if (!tab) return;
    let card = document.getElementById('v52ProSettingsCard');
    if (!card) {
      card = document.createElement('section');
      card.id = 'v52ProSettingsCard';
      card.className = 'v52p-hide-print';
      const cloudCard = document.getElementById('v42CloudSettingsCard');
      if (cloudCard && cloudCard.parentNode === tab) {
        tab.insertBefore(card, cloudCard);
      } else {
        tab.insertBefore(card, tab.firstChild);
      }
    }

    const admin = isAdminUser();
    const pro = isProActive();
    const sub = getEffectiveSubscription();
    const days = getRemainingDays();
    const priceStr = formatToman(state.config.priceToman || 250000);

    card.innerHTML = ''
      + '<div class="v52p-sec-head">'
      + '  <h3 class="v52p-sec-title">' + ICONS.crown + '<span>اشتراک نسخه پرو و درگاه زرین‌پال</span></h3>'
      + '  <span class="v52p-meta">' + (admin ? 'دسترسی مدیر کل (نامحدود)' : (pro ? ('فعال · ' + formatFaNum(days) + ' روز باقی‌مانده') : ('پلن رایگان · ارتقا ' + priceStr + '/ماه'))) + '</span>'
      + '</div>'
      + '<div class="v52p-meta">'
      + (pro
        ? ('تمام قابلیت‌های هوش مصنوعی، استودیوهای سه‌بعدی، شبیه‌سازها و ابزارهای ویژه ۱۳ بخش تخصصی بدون محدودیت فعال هستند.' + (sub && sub.expiresAt ? ' تاریخ انقضا: ' + formatJalaliDate(sub.expiresAt) : ''))
        : 'امکانات روزمره شیفت و ذخیره‌سازی آفلاین همیشه رایگان است. هر ابزار ویژه در ۱۳ بخش تخصصی دارای ۲ بار تست رایگان دائمی است.')
      + '</div>'
      + '<div class="v52p-btn-row">'
      + '  <button type="button" class="v52p-btn ' + (pro ? '' : 'is-gold') + '" id="v52SetOpenUpgrade">' + (pro ? 'باز کردن تب پرداخت و تمدید' : 'ورود به درگاه زرین‌پال و خرید پرو (' + priceStr + ')') + '</button>'
      + '  <button type="button" class="v52p-btn" id="v52SetOpenStatus">سوابق فاکتورها و سهمیه‌ها</button>'
      + (admin ? '  <button type="button" class="v52p-btn is-secondary" id="v52SetOpenAdmin">پنل مدیریت مالی و اشتراک‌ها</button>' : '')
      + '</div>';

    const b1 = card.querySelector('#v52SetOpenUpgrade');
    if (b1) b1.onclick = () => openBillingTab('upgrade');
    const b2 = card.querySelector('#v52SetOpenStatus');
    if (b2) b2.onclick = () => openBillingTab('status');
    const b3 = card.querySelector('#v52SetOpenAdmin');
    if (b3) b3.onclick = () => openBillingTab('admin');
  }

  function ensureBackdrop() {
    let bd = document.getElementById('v52ProSheetBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v52ProSheetBackdrop';
      bd.className = 'v52p-hide-print';
      bd.innerHTML = '<div id="v52ProSheet" role="dialog" aria-modal="true" aria-label="مدیریت اشتراک پرو"></div>';
      bd.addEventListener('click', (ev) => {
        if (ev.target === bd) closeDrawer();
      });
      document.body.appendChild(bd);
    }
    return bd;
  }

  function openDrawer(tab, lockedFeatureKey, lockedFeatureTitle) {
    ensureBackdrop();
    if (tab === 'admin' && !isAdminUser()) state.activeTab = 'upgrade';
    else if (tab) state.activeTab = tab;

    if (lockedFeatureKey) {
      state.lockedFeatureKey = lockedFeatureKey;
      state.lockedFeatureTitle = lockedFeatureTitle || (Core().getFeatureMeta ? Core().getFeatureMeta(lockedFeatureKey).titleFa : '');
    } else if (tab !== 'upgrade') {
      state.lockedFeatureKey = '';
      state.lockedFeatureTitle = '';
    }

    const bd = document.getElementById('v52ProSheetBackdrop');
    if (bd) bd.classList.add('is-open');
    if (!state.gateway.checked) checkGatewayStatus();
    renderSheet();
  }

  function closeDrawer() {
    const bd = document.getElementById('v52ProSheetBackdrop');
    if (bd) bd.classList.remove('is-open');
  }

  function renderUpgradeTab() {
    const priceStr = formatToman(state.config.priceToman || 250000);
    const daysStr = formatFaNum(state.config.durationDays || 30);
    const pro = isProActive();
    const sub = getEffectiveSubscription();
    const signedIn = Boolean(state.user);

    const lockedNotice = state.lockedFeatureKey
      ? '<div class="v52p-notice is-warn"><strong>سهمیه ۲ بار تست رایگان تکمیل شد:</strong> برای استفاده نامحدود از «' + esc(state.lockedFeatureTitle || state.lockedFeatureKey) + '» و تمام ابزارهای ویژه ۱۳ بخش تخصصی، نسخه پرو ماهانه را فعال کنید. ابزارهای روزمره شیفت و گزارش‌نویسی همچنان رایگان و فعال هستند.</div>'
      : '';

    const activeNotice = pro && !isAdminUser()
      ? '<div class="v52p-notice is-ok"><strong>اشتراک نسخه پرو شما فعال است</strong> (اعتبار تا ' + esc(formatJalaliDate(sub && sub.expiresAt)) + ' · ' + formatFaNum(getRemainingDays()) + ' روز باقی‌مانده). تمدید مجدد به انتهای اعتبار فعلی اضافه می‌شود.</div>'
      : '';

    const cardDetailsHtml = state.config.cardNumber
      ? '<div class="v52p-card-box">'
        + '  <div class="v52p-sec-head">'
        + '    <span class="v52p-meta">شماره کارت جهت واریز ' + esc(priceStr) + '</span>'
        + '    <button type="button" class="v52p-btn is-sm" id="v52CopyCardBtn">کپی شماره کارت</button>'
        + '  </div>'
        + '  <div class="v52p-card-num">' + esc(state.config.cardNumber) + '</div>'
        + '  <div class="v52p-meta">'
        + (state.config.cardHolder ? ('به نام: <strong>' + esc(state.config.cardHolder) + '</strong>') : '')
        + (state.config.bankName ? (' · بانک: ' + esc(state.config.bankName)) : '')
        + (state.config.supportContact ? (' · پشتیبانی: ' + esc(state.config.supportContact)) : '')
        + '  </div>'
        + '</div>'
      : '<div class="v52p-notice">شماره کارت بانکی هنوز در تنظیمات مدیر ثبت نشده است. پس از ثبت شماره کارت توسط مدیر، مشخصات واریز اینجا نمایش داده می‌شود.</div>';

    return ''
      + lockedNotice
      + activeNotice
      + '<section class="v52p-section">'
      + '  <div class="v52p-price-row">'
      + '    <div>'
      + '      <div class="v52p-sec-title">' + ICONS.crown + '<span>اشتراک ماهانه نسخه پرو (Pro)</span></div>'
      + '      <div class="v52p-meta">دسترسی نامحدود به تمام ابزارهای هوشمند، ۳D و ۱۳ بخش تخصصی</div>'
      + '    </div>'
      + '    <div><span class="v52p-price-main">' + esc(priceStr) + '</span><span class="v52p-price-unit">/ ' + daysStr + ' روز</span></div>'
      + '  </div>'
      + '  <table class="v52p-table" aria-label="مقایسه نسخه رایگان و نسخه پرو">'
      + '    <thead><tr><th>بخش و قابلیت</th><th>نسخه رایگان</th><th>نسخه پرو</th></tr></thead>'
      + '    <tbody>'
      + '      <tr><td>گزارش‌نویسی پرستاری، پرینت فرم، تخت‌ها، NEWS2 و مقیاس‌ها</td><td class="v52p-status-ok">رایگان دائمی</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '      <tr><td>ذخیره‌سازی آفلاین محلی (بدون نیاز به اینترنت)</td><td class="v52p-status-ok">رایگان دائمی</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '      <tr><td>ابزارهای ویژه و ماشین‌حساب‌های ۱۳ بخش تخصصی</td><td class="v52p-status-warn">۲ بار هر بخش</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '      <tr><td>مفسر AI، چت‌بات بالینی، ویس زنده، سرچ مقالات</td><td class="v52p-status-warn">۲ بار هر ابزار</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '      <tr><td>استودیوهای سه‌بعدی (قلب و ۱۳ بخش)، کد ۹۹، پمپ سرنگ</td><td class="v52p-status-warn">۲ بار هر ابزار</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '      <tr><td>همگام‌سازی ابری کامل، آزمون اعتباربخشی، اکسل و QR</td><td class="v52p-status-warn">۲ بار هر ابزار</td><td class="v52p-status-ok">نامحدود</td></tr>'
      + '    </tbody>'
      + '  </table>'
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.check + '<span>روش ۱: پرداخت آنلاین سریع (درگاه زرین‌پال)</span></h3>'
      + '    <span class="v52p-meta">' + (state.gateway.zarinpalConfigured ? (state.gateway.sandbox ? 'درگاه آزمایشی آماده' : 'فعال‌سازی آنی') : 'در انتظار اتصال مرچنت‌کد') + '</span>'
      + '  </div>'
      + '  <button type="button" class="v52p-btn is-gold is-full is-cta" id="v52ZarinPalBtn"' + (state.busyAction ? ' disabled' : '') + '>'
      + (state.busyAction === 'zarinpal' ? 'در حال انتقال به درگاه زرین‌پال...' : ('پرداخت آنلاین ' + esc(priceStr) + ' با کارت‌های عضو شتاب (زرین‌پال)'))
      + '  </button>'
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.card + '<span>روش ۲: پرداخت کارت‌به‌کارت و ثبت رسید</span></h3>'
      + '    <span class="v52p-meta">تایید توسط مدیر</span>'
      + '  </div>'
      + cardDetailsHtml
      + (!signedIn
        ? '<div class="v52p-btn-row"><button type="button" class="v52p-btn is-primary" id="v52SignInForCardBtn">ورود با حساب گوگل برای ثبت رسید کارت‌به‌کارت</button></div>'
        : '<form id="v52CardForm" class="v52p-list">'
          + '  <div class="v52p-grid-2">'
          + '    <label class="v52p-field"><span class="v52p-label">شماره پیگیری / مرجع بانکی *</span><input type="text" id="v52TrackInput" class="v52p-input is-ltr" required minlength="4" maxlength="64" placeholder="مثال: 9482716354"></label>'
          + '    <label class="v52p-field"><span class="v52p-label">۴ رقم آخر کارت واریزکننده</span><input type="text" id="v52Last4Input" class="v52p-input is-ltr" maxlength="4" placeholder="مثال: 4812"></label>'
          + '  </div>'
          + '  <label class="v52p-field"><span class="v52p-label">توضیح اختیاری (ساعت واریز یا نام واریزکننده)</span><input type="text" id="v52PayerNoteInput" class="v52p-input" maxlength="200" placeholder="مثال: واریز ساعت ۱۴:۳۰ به نام ..."></label>'
          + '  <button type="submit" class="v52p-btn is-primary"' + (state.busyAction ? ' disabled' : '') + '>' + (state.busyAction === 'card' ? 'در حال ثبت رسید...' : 'ثبت رسید و ارسال برای تایید مدیر') + '</button>'
          + '</form>')
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.key + '<span>روش ۳: فعال‌سازی با کد اشتراک (کد لایسنس)</span></h3>'
      + '    <span class="v52p-meta">فعال‌سازی فوری</span>'
      + '  </div>'
      + (!signedIn
        ? '<div class="v52p-btn-row"><button type="button" class="v52p-btn is-secondary" id="v52SignInForCodeBtn">ورود با حساب گوگل برای وارد کردن کد اشتراک</button></div>'
        : '<form id="v52RedeemForm" class="v52p-btn-row">'
          + '  <input type="text" id="v52CodeInput" class="v52p-input is-ltr" style="flex:1;min-width:190px;" required maxlength="32" placeholder="PRO-XXXX-XXXX">'
          + '  <button type="submit" class="v52p-btn is-secondary"' + (state.busyAction ? ' disabled' : '') + '>' + (state.busyAction === 'redeem' ? 'در حال بررسی...' : 'فعال‌سازی کد') + '</button>'
          + '</form>')
      + '</section>';
  }

  function renderStatusTab() {
    const admin = isAdminUser();
    const pro = isProActive();
    const sub = getEffectiveSubscription();
    const days = getRemainingDays();
    const catalog = Core().PRO_FEATURE_CATALOG || [];

    const sourceLabel = (src) => {
      if (src === 'zarinpal') return 'درگاه زرین‌پال';
      if (src === 'card_to_card') return 'کارت‌به‌کارت';
      if (src === 'redeem_code') return 'کد اشتراک';
      if (src === 'admin_grant') return 'فعال‌سازی مدیر';
      return 'رایگان';
    };

    const reqStatusLabel = (st) => {
      if (st === 'approved') return '<span class="v52p-status-ok">تاییدشده</span>';
      if (st === 'rejected') return '<span class="v52p-status-lock">ردشده</span>';
      return '<span class="v52p-status-warn">در انتظار تایید</span>';
    };

    const rowsHtml = catalog.map((item) => {
      const used = Math.max(0, Math.floor(Number(state.usageCounts[item.key]) || 0));
      const limit = item.limit || 2;
      let statusCell;
      if (pro) {
        statusCell = '<span class="v52p-status-ok">نامحدود (پرو)</span>';
      } else if (used >= limit) {
        statusCell = '<span class="v52p-status-lock">' + formatFaNum(used) + ' از ' + formatFaNum(limit) + ' · قفل‌شده</span>';
      } else {
        statusCell = '<span class="v52p-status-ok">' + formatFaNum(used) + ' از ' + formatFaNum(limit) + ' · ' + formatFaNum(limit - used) + ' باقی‌مانده</span>';
      }
      return '<tr><td>' + esc(item.titleFa) + '</td><td class="v52p-meta">' + esc(item.category) + '</td><td class="v52p-col-num">' + statusCell + '</td></tr>';
    }).join('');

    const myReqsHtml = state.myRequests.length
      ? '<div class="v52p-list">' + state.myRequests.map((r) => ''
        + '<div class="v52p-item">'
        + '  <div class="v52p-item-top">'
        + '    <span class="v52p-item-title">کد پیگیری: ' + esc(r.trackingCode) + ' · ' + esc(formatToman(r.amountToman)) + '</span>'
        + '    <span>' + reqStatusLabel(r.status) + '</span>'
        + '  </div>'
        + '  <div class="v52p-meta">تاریخ ثبت: ' + esc(formatJalaliDateTime(r.createdAt)) + (r.cardLast4 ? ' · کارت: ****' + esc(r.cardLast4) : '') + (r.adminNote ? ' · پاسخ مدیر: ' + esc(r.adminNote) : '') + '</div>'
        + '</div>').join('') + '</div>'
      : '<div class="v52p-meta">هنوز رسید پرداختی برای این حساب ثبت نشده است.</div>';

    return ''
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.crown + '<span>وضعیت اشتراک فعلی</span></h3>'
      + '    <span class="v52p-meta">' + (state.user ? esc(state.user.email || '') : 'حالت آفلاین / مهمان') + '</span>'
      + '  </div>'
      + '  <div class="v52p-price-row">'
      + '    <div>'
      + '      <div class="v52p-item-title">' + (admin ? 'حساب مدیر کل سامانه' : (pro ? 'نسخه پرو فعال (نامحدود)' : 'نسخه رایگان (۲ بار تست برای هر ابزار ویژه)')) + '</div>'
      + '      <div class="v52p-meta">' + (pro && sub ? ('روش فعال‌سازی: ' + sourceLabel(sub.source) + (sub.expiresAt ? ' · تاریخ انقضا: ' + formatJalaliDate(sub.expiresAt) : '')) : 'کارهای روزمره شیفت و ذخیره محلی همیشه بدون محدودیت رایگان هستند.') + '</div>'
      + '    </div>'
      + '    <div class="v52p-price-main">' + (admin ? '∞' : (pro ? (formatFaNum(days) + ' روز') : 'رایگان')) + '</div>'
      + '  </div>'
      + (state.user ? '<div class="v52p-meta">شناسه کاربری (UID): <span class="v52p-code-mono">' + esc(state.user.uid) + '</span> <button type="button" class="v52p-btn is-sm" id="v52CopyUidBtn">کپی UID</button></div>' : '')
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title"><span>سهمیه تست رایگان قابلیت‌های ویژه (دائمی تا خرید پرو)</span></h3>'
      + '    <span class="v52p-meta">' + formatFaNum(catalog.length) + ' قابلیت</span>'
      + '  </div>'
      + '  <table class="v52p-table">'
      + '    <thead><tr><th>قابلیت ویژه</th><th>دسته</th><th class="v52p-col-num">وضعیت سهمیه</th></tr></thead>'
      + '    <tbody>' + rowsHtml + '</tbody>'
      + '  </table>'
      + '</section>'
      + renderSqlInvoicesSection()
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head"><h3 class="v52p-sec-title"><span>تاریخچه درخواست‌های کارت‌به‌کارت</span></h3></div>'
      + myReqsHtml
      + '</section>';
  }

  function renderSqlInvoicesSection() {
    const signedIn = Boolean(state.user);
    if (!signedIn) {
      return '<section class="v52p-section">'
        + '  <div class="v52p-sec-head"><h3 class="v52p-sec-title"><span>فاکتورها و تراکنش‌های ثبت‌شده زرین‌پال</span></h3></div>'
        + '  <div class="v52p-meta">برای مشاهده سوابق دائمی فاکتورهای زرین‌پال، با حساب گوگل وارد شوید.</div>'
        + '</section>';
    }
    const rows = state.sqlTransactions || [];
    const statusMap = {
      verified: { cls: 'v52p-status-ok', label: 'تاییدشده' },
      pending: { cls: 'v52p-status-warn', label: 'در انتظار پرداخت' },
      failed: { cls: 'v52p-status-lock', label: 'ناموفق / لغو' }
    };
    const body = rows.length
      ? '<div class="v52p-table-wrap"><table class="v52p-table">'
        + '  <thead><tr><th>شماره مرجع / پیگیری</th><th>تاریخ</th><th class="v52p-col-num">مبلغ</th><th>وضعیت</th></tr></thead>'
        + '  <tbody>' + rows.map((tx) => {
          const st = statusMap[tx.status] || { cls: 'v52p-meta', label: tx.status || 'ثبت‌شده' };
          return '<tr>'
            + '<td class="v52p-code-mono">' + esc(tx.refId || tx.authority || '—') + '</td>'
            + '<td class="v52p-meta">' + esc(formatJalaliDateTime(tx.verifiedAt || tx.createdAt)) + '</td>'
            + '<td class="v52p-col-num">' + esc(formatToman(tx.amountToman)) + '</td>'
            + '<td class="' + st.cls + '">' + esc(st.label) + '</td>'
            + '</tr>';
        }).join('') + '</tbody>'
        + '</table></div>'
      : '<div class="v52p-meta">' + (state.sqlLoading ? 'در حال بارگذاری سوابق فاکتورها...' : 'هنوز تراکنش آنلاین زرین‌پالی برای این حساب ثبت نشده است.') + '</div>';

    return '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title"><span>فاکتورها و تراکنش‌های زرین‌پال</span></h3>'
      + '    <button type="button" class="v52p-btn is-sm" id="v52RefreshSqlBtn">بروزرسانی فاکتورها</button>'
      + '  </div>'
      + body
      + '</section>';
  }

  function renderAdminSqlSection() {
    const a = state.sqlAdmin;
    if (!a) return '';
    return '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.shield + '<span>گزارش مالی و اشتراک‌های ثبت‌شده در پایگاه داده</span></h3>'
      + '    <button type="button" class="v52p-btn is-sm" id="v52RefreshAdminSqlBtn">بروزرسانی آمار</button>'
      + '  </div>'
      + '  <div class="v52p-kpi-strip">'
      + '    <div class="v52p-kpi-card"><span class="v52p-kpi-val">' + esc(formatToman(a.totalRevenueToman || 0)) + '</span><span class="v52p-kpi-lbl">مجموع درآمد تاییدشده</span></div>'
      + '    <div class="v52p-kpi-card"><span class="v52p-kpi-val">' + formatFaNum(a.activeSubscribers || 0) + '</span><span class="v52p-kpi-lbl">مشترکین فعال پرو</span></div>'
      + '    <div class="v52p-kpi-card"><span class="v52p-kpi-val">' + formatFaNum(a.verifiedTransactions || 0) + '</span><span class="v52p-kpi-lbl">تراکنش‌های موفق زرین‌پال</span></div>'
      + '    <div class="v52p-kpi-card"><span class="v52p-kpi-val">' + formatFaNum(a.totalAuditLogs || 0) + '</span><span class="v52p-kpi-lbl">گزارش‌های تحلیلی ثبت‌شده</span></div>'
      + '  </div>'
      + '</section>';
  }

  function renderAdminTab() {
    if (!isAdminUser()) return '<div class="v52p-notice is-err">دسترسی فقط برای مدیر سامانه مجاز است.</div>';

    const pendingReqs = state.adminRequests.filter((r) => r.status === 'pending');
    const historyReqs = state.adminRequests.filter((r) => r.status !== 'pending').slice(0, 15);

    const pendingHtml = pendingReqs.length
      ? '<div class="v52p-list">' + pendingReqs.map((r) => ''
        + '<div class="v52p-item">'
        + '  <div class="v52p-item-top">'
        + '    <span class="v52p-item-title">' + esc(r.userName || 'کاربر') + ' (' + esc(r.userEmail || r.uid) + ')</span>'
        + '    <span class="v52p-status-warn">' + esc(formatToman(r.amountToman)) + ' · ' + formatFaNum(r.durationDays) + ' روز</span>'
        + '  </div>'
        + '  <div class="v52p-meta">کد پیگیری: <strong class="v52p-code-mono">' + esc(r.trackingCode) + '</strong>' + (r.cardLast4 ? ' · کارت: ****' + esc(r.cardLast4) : '') + ' · زمان: ' + esc(formatJalaliDateTime(r.createdAt)) + '</div>'
        + (r.payerNote ? '<div class="v52p-meta">توضیح کاربر: ' + esc(r.payerNote) + '</div>' : '')
        + '  <div class="v52p-btn-row">'
        + '    <button type="button" class="v52p-btn is-primary is-sm" data-v52-approve="' + esc(r.requestId) + '"' + (state.busyAction ? ' disabled' : '') + '>تایید و فعال‌سازی ' + formatFaNum(r.durationDays) + ' روزه</button>'
        + '    <button type="button" class="v52p-btn is-danger is-sm" data-v52-reject="' + esc(r.requestId) + '"' + (state.busyAction ? ' disabled' : '') + '>رد درخواست</button>'
        + '  </div>'
        + '</div>').join('') + '</div>'
      : '<div class="v52p-meta">هیچ رسید کارت‌به‌کارت در انتظار تاییدی وجود ندارد.</div>';

    const codesHtml = state.adminCodes.length
      ? '<div class="v52p-list">' + state.adminCodes.slice(0, 30).map((c) => {
        const stLabel = c.status === 'active'
          ? '<span class="v52p-status-ok">فعال</span>'
          : (c.status === 'used' ? '<span class="v52p-meta">مصرف‌شده (' + esc(c.redeemedByEmail || c.redeemedByUid || '') + ')</span>' : '<span class="v52p-status-lock">لغوشده</span>');
        return '<div class="v52p-item">'
          + '  <div class="v52p-item-top">'
          + '    <span class="v52p-code-mono">' + esc(c.code) + '</span>'
          + '    <span>' + stLabel + '</span>'
          + '  </div>'
          + '  <div class="v52p-item-top">'
          + '    <span class="v52p-meta">' + formatFaNum(c.durationDays) + ' روز' + (c.note ? ' · ' + esc(c.note) : '') + '</span>'
          + '    <div class="v52p-btn-row">'
          + '      <button type="button" class="v52p-btn is-sm" data-v52-copy-code="' + esc(c.code) + '">کپی کد</button>'
          + (c.status === 'active' ? '<button type="button" class="v52p-btn is-danger is-sm" data-v52-revoke-code="' + esc(c.code) + '">لغو</button>' : '')
          + '    </div>'
          + '  </div>'
          + '</div>';
      }).join('') + '</div>'
      : '<div class="v52p-meta">هنوز کد اشتراکی ساخته نشده است.</div>';

    const histHtml = historyReqs.length
      ? '<div class="v52p-list">' + historyReqs.map((r) => ''
        + '<div class="v52p-item">'
        + '  <div class="v52p-item-top">'
        + '    <span class="v52p-meta">' + esc(r.userEmail || r.uid) + ' · ' + esc(r.trackingCode) + '</span>'
        + '    <span class="' + (r.status === 'approved' ? 'v52p-status-ok' : 'v52p-status-lock') + '">' + (r.status === 'approved' ? 'تاییدشده' : 'ردشده') + '</span>'
        + '  </div>'
        + '</div>').join('') + '</div>'
      : '';

    return ''
      + renderAdminSqlSection()
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.card + '<span>صف تایید رسیدهای کارت‌به‌کارت</span></h3>'
      + '    <span class="v52p-meta">' + formatFaNum(pendingReqs.length) + ' در انتظار تایید</span>'
      + '  </div>'
      + pendingHtml
      + (histHtml ? '<div class="v52p-meta" style="margin-top:4px;">رسیدهای بررسی‌شده اخیر:</div>' + histHtml : '')
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head">'
      + '    <h3 class="v52p-sec-title">' + ICONS.key + '<span>تولید و مدیریت کدهای اشتراک (لایسنس)</span></h3>'
      + '    <span class="v52p-meta">' + formatFaNum(state.adminCodes.length) + ' کد</span>'
      + '  </div>'
      + '  <form id="v52AdminGenCodeForm" class="v52p-list">'
      + '    <div class="v52p-grid-2">'
      + '      <label class="v52p-field"><span class="v52p-label">تعداد کد (۱ تا ۱۰)</span><input type="number" id="v52GenCount" class="v52p-input" min="1" max="10" value="1"></label>'
      + '      <label class="v52p-field"><span class="v52p-label">مدت اعتبار (روز)</span><input type="number" id="v52GenDays" class="v52p-input" min="1" max="365" value="30"></label>'
      + '    </div>'
      + '    <label class="v52p-field"><span class="v52p-label">برچسب اختیاری (نام بیمارستان یا همکار)</span><input type="text" id="v52GenNote" class="v52p-input" maxlength="160" placeholder="مثال: بخش CCU - دی‌ماه"></label>'
      + '    <button type="submit" class="v52p-btn is-secondary"' + (state.busyAction ? ' disabled' : '') + '>ساخت کد اشتراک جدید</button>'
      + '  </form>'
      + codesHtml
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head"><h3 class="v52p-sec-title"><span>تنظیم شماره کارت بانکی و تعرفه ماهانه</span></h3></div>'
      + '  <form id="v52AdminCfgForm" class="v52p-list">'
      + '    <div class="v52p-grid-2">'
      + '      <label class="v52p-field"><span class="v52p-label">شماره کارت ۱۶ رقمی</span><input type="text" id="v52CfgCard" class="v52p-input is-ltr" maxlength="32" value="' + esc(state.config.cardNumber) + '" placeholder="6037-9975-XXXX-XXXX"></label>'
      + '      <label class="v52p-field"><span class="v52p-label">نام صاحب کارت</span><input type="text" id="v52CfgHolder" class="v52p-input" maxlength="120" value="' + esc(state.config.cardHolder) + '" placeholder="نام و نام خانوادگی"></label>'
      + '    </div>'
      + '    <div class="v52p-grid-2">'
      + '      <label class="v52p-field"><span class="v52p-label">نام بانک</span><input type="text" id="v52CfgBank" class="v52p-input" maxlength="80" value="' + esc(state.config.bankName) + '" placeholder="مثال: بانک ملی / ملت"></label>'
      + '      <label class="v52p-field"><span class="v52p-label">راه ارتباطی پشتیبانی (تلگرام/واتساپ/تلفن)</span><input type="text" id="v52CfgSupport" class="v52p-input" maxlength="160" value="' + esc(state.config.supportContact) + '" placeholder="@support یا شماره تماس"></label>'
      + '    </div>'
      + '    <div class="v52p-grid-2">'
      + '      <label class="v52p-field"><span class="v52p-label">مبلغ ماهانه (تومان)</span><input type="number" id="v52CfgPrice" class="v52p-input" min="10000" max="10000000" value="' + esc(state.config.priceToman || 250000) + '"></label>'
      + '      <label class="v52p-field"><span class="v52p-label">مدت دوره (روز)</span><input type="number" id="v52CfgDays" class="v52p-input" min="1" max="365" value="' + esc(state.config.durationDays || 30) + '"></label>'
      + '    </div>'
      + '    <button type="submit" class="v52p-btn is-primary"' + (state.busyAction ? ' disabled' : '') + '>ذخیره تنظیمات کارت‌به‌کارت</button>'
      + '  </form>'
      + '</section>'
      + '<section class="v52p-section">'
      + '  <div class="v52p-sec-head"><h3 class="v52p-sec-title"><span>فعال‌سازی مستقیم اشتراک با شناسه کاربر (UID)</span></h3></div>'
      + '  <form id="v52AdminGrantForm" class="v52p-btn-row">'
      + '    <input type="text" id="v52GrantUid" class="v52p-input is-ltr" style="flex:1;min-width:180px;" required placeholder="UID کاربر">'
      + '    <input type="number" id="v52GrantDays" class="v52p-input" style="width:96px;" min="1" max="365" value="30">'
      + '    <button type="submit" class="v52p-btn is-gold"' + (state.busyAction ? ' disabled' : '') + '>فعال‌سازی پرو</button>'
      + '  </form>'
      + '</section>';
  }

  function bindBillingEvents(root, isDrawer) {
    if (!root) return;
    if (isDrawer) {
      const closeBtn = root.querySelector('#v52CloseBtn');
      if (closeBtn) closeBtn.onclick = closeDrawer;
      const openFullBtn = root.querySelector('#v52OpenFullTabBtn');
      if (openFullBtn) openFullBtn.onclick = () => openBillingTab(state.activeTab);
    }

    root.querySelectorAll('[data-v52-tab]').forEach((b) => {
      b.onclick = () => {
        state.activeTab = b.getAttribute('data-v52-tab') || 'upgrade';
        state.feedback = '';
        if (state.activeTab === 'status' && state.user) fetchSqlBillingHistory();
        if (state.activeTab === 'admin' && isAdminUser()) fetchAdminSqlAnalytics();
        renderAll();
      };
    });

    const zpBtn = root.querySelector('#v52ZarinPalBtn');
    if (zpBtn) zpBtn.onclick = startZarinPalCheckout;

    const refreshSqlBtn = root.querySelector('#v52RefreshSqlBtn');
    if (refreshSqlBtn) refreshSqlBtn.onclick = () => fetchSqlBillingHistory();

    const refreshAdminSqlBtn = root.querySelector('#v52RefreshAdminSqlBtn');
    if (refreshAdminSqlBtn) refreshAdminSqlBtn.onclick = () => fetchAdminSqlAnalytics();

    const copyCardBtn = root.querySelector('#v52CopyCardBtn');
    if (copyCardBtn) copyCardBtn.onclick = () => copyReliable(state.config.cardNumber, 'شماره کارت کپی شد');

    const copyUidBtn = root.querySelector('#v52CopyUidBtn');
    if (copyUidBtn && state.user) copyUidBtn.onclick = () => copyReliable(state.user.uid, 'شناسه کاربری کپی شد');

    const signInCardBtn = root.querySelector('#v52SignInForCardBtn');
    if (signInCardBtn) signInCardBtn.onclick = () => window.V42Cloud && window.V42Cloud.signIn && window.V42Cloud.signIn();

    const signInCodeBtn = root.querySelector('#v52SignInForCodeBtn');
    if (signInCodeBtn) signInCodeBtn.onclick = () => window.V42Cloud && window.V42Cloud.signIn && window.V42Cloud.signIn();

    const cardForm = root.querySelector('#v52CardForm');
    if (cardForm) {
      cardForm.onsubmit = (ev) => {
        ev.preventDefault();
        const t = root.querySelector('#v52TrackInput');
        const l4 = root.querySelector('#v52Last4Input');
        const n = root.querySelector('#v52PayerNoteInput');
        submitCardToCardReceipt(t ? t.value : '', l4 ? l4.value : '', n ? n.value : '');
      };
    }

    const redeemForm = root.querySelector('#v52RedeemForm');
    if (redeemForm) {
      redeemForm.onsubmit = (ev) => {
        ev.preventDefault();
        const c = root.querySelector('#v52CodeInput');
        redeemProCode(c ? c.value : '');
      };
    }

    root.querySelectorAll('[data-v52-approve]').forEach((b) => {
      b.onclick = () => {
        const rid = b.getAttribute('data-v52-approve');
        const req = state.adminRequests.find((x) => x.requestId === rid);
        if (req) adminApproveRequest(req, '');
      };
    });

    root.querySelectorAll('[data-v52-reject]').forEach((b) => {
      b.onclick = () => {
        const rid = b.getAttribute('data-v52-reject');
        const req = state.adminRequests.find((x) => x.requestId === rid);
        if (req) adminRejectRequest(req, 'رسید بانکی تایید نشد');
      };
    });

    root.querySelectorAll('[data-v52-copy-code]').forEach((b) => {
      b.onclick = () => copyReliable(b.getAttribute('data-v52-copy-code'), 'کد اشتراک کپی شد');
    });

    root.querySelectorAll('[data-v52-revoke-code]').forEach((b) => {
      b.onclick = () => adminRevokeCode(b.getAttribute('data-v52-revoke-code'));
    });

    const genForm = root.querySelector('#v52AdminGenCodeForm');
    if (genForm) {
      genForm.onsubmit = (ev) => {
        ev.preventDefault();
        const cnt = root.querySelector('#v52GenCount');
        const days = root.querySelector('#v52GenDays');
        const note = root.querySelector('#v52GenNote');
        adminGenerateCodes(cnt ? cnt.value : 1, days ? days.value : 30, note ? note.value : '');
      };
    }

    const cfgForm = root.querySelector('#v52AdminCfgForm');
    if (cfgForm) {
      cfgForm.onsubmit = (ev) => {
        ev.preventDefault();
        adminSaveBillingConfig({
          cardNumber: (root.querySelector('#v52CfgCard') || {}).value || '',
          cardHolder: (root.querySelector('#v52CfgHolder') || {}).value || '',
          bankName: (root.querySelector('#v52CfgBank') || {}).value || '',
          supportContact: (root.querySelector('#v52CfgSupport') || {}).value || '',
          priceToman: (root.querySelector('#v52CfgPrice') || {}).value || 250000,
          durationDays: (root.querySelector('#v52CfgDays') || {}).value || 30
        });
      };
    }

    const grantForm = root.querySelector('#v52AdminGrantForm');
    if (grantForm) {
      grantForm.onsubmit = (ev) => {
        ev.preventDefault();
        const uidInp = root.querySelector('#v52GrantUid');
        const daysInp = root.querySelector('#v52GrantDays');
        adminGrantDirectPro(uidInp ? uidInp.value : '', daysInp ? daysInp.value : 30);
      };
    }
  }

  function renderSheet() {
    const bd = document.getElementById('v52ProSheetBackdrop');
    if (!bd || !bd.classList.contains('is-open')) return;
    const sheet = document.getElementById('v52ProSheet');
    if (!sheet) return;

    const admin = isAdminUser();
    const pro = isProActive();
    let bodyHtml = '';
    if (state.activeTab === 'admin' && admin) bodyHtml = renderAdminTab();
    else if (state.activeTab === 'status') bodyHtml = renderStatusTab();
    else bodyHtml = renderUpgradeTab();

    const fbHtml = state.feedback && state.feedback.text
      ? '<div class="v52p-notice ' + (state.feedback.type === 'ok' ? 'is-ok' : (state.feedback.type === 'err' ? 'is-err' : 'is-warn')) + '">' + esc(state.feedback.text) + '</div>'
      : '';

    sheet.innerHTML = ''
      + '<div class="v52p-head">'
      + '  <div class="v52p-title-wrap">'
      + '    <h2 class="v52p-title">' + ICONS.crown + '<span>اشتراک نسخه پرو و درگاه زرین‌پال</span></h2>'
      + '    <div class="v52p-sub">' + (admin ? 'مدیر کل سامانه · دسترسی کامل' : (pro ? ('نسخه پرو فعال · ' + formatFaNum(getRemainingDays()) + ' روز باقی‌مانده') : ('نسخه رایگان · ارتقا ' + formatToman(state.config.priceToman || 250000) + ' / ماه'))) + '</div>'
      + '  </div>'
      + '  <div class="v52p-btn-row">'
      + '    <button type="button" class="v52p-btn is-sm" id="v52OpenFullTabBtn">نمای کامل صفحه پرداخت</button>'
      + '    <button type="button" class="v52p-close" id="v52CloseBtn" aria-label="بستن">×</button>'
      + '  </div>'
      + '</div>'
      + '<div class="v52p-tabs' + (admin ? ' has-admin' : '') + '">'
      + '  <button type="button" class="v52p-tab' + (state.activeTab === 'upgrade' ? ' is-active' : '') + '" data-v52-tab="upgrade">خرید و فعال‌سازی</button>'
      + '  <button type="button" class="v52p-tab' + (state.activeTab === 'status' ? ' is-active' : '') + '" data-v52-tab="status">سهمیه‌ها و فاکتورها</button>'
      + (admin ? '  <button type="button" class="v52p-tab' + (state.activeTab === 'admin' ? ' is-active' : '') + '" data-v52-tab="admin">پنل مدیریت (' + formatFaNum(state.adminRequests.filter((r) => r.status === 'pending').length) + ')</button>' : '')
      + '</div>'
      + '<div class="v52p-body">' + fbHtml + bodyHtml + '</div>';

    bindBillingEvents(sheet, true);
  }

  function renderDedicatedTab() {
    const tab = document.getElementById('tab-billing');
    if (!tab) return;

    const admin = isAdminUser();
    const pro = isProActive();
    const fbHtml = state.feedback && state.feedback.text
      ? '<div class="v52p-notice ' + (state.feedback.type === 'ok' ? 'is-ok' : (state.feedback.type === 'err' ? 'is-err' : 'is-warn')) + '">' + esc(state.feedback.text) + '</div>'
      : '';

    let contentHtml = '';
    if (state.activeTab === 'admin' && admin) {
      contentHtml = renderAdminTab();
    } else if (state.activeTab === 'status') {
      contentHtml = renderStatusTab();
    } else {
      contentHtml = '<div class="v52p-page-grid">'
        + '  <div class="v52p-page-col">' + renderUpgradeTab() + '</div>'
        + '  <div class="v52p-page-col">' + renderStatusTab() + '</div>'
        + '</div>';
    }

    tab.innerHTML = ''
      + '<div class="v52p-page-shell">'
      + '  <div class="v52p-page-header">'
      + '    <div class="v52p-title-wrap">'
      + '      <h1 class="v52p-page-title">' + ICONS.crown + '<span>پرداخت آنلاین زرین‌پال و اشتراک نسخه پرو</span></h1>'
      + '      <div class="v52p-sub">' + (admin ? 'مدیر کل سامانه · دسترسی کامل نامحدود' : (pro ? ('اشتراک پرو فعال · ' + formatFaNum(getRemainingDays()) + ' روز باقی‌مانده') : ('پلن رایگان · ارتقا به نسخه پرو با ' + formatToman(state.config.priceToman || 250000) + ' ماهانه'))) + '</div>'
      + '    </div>'
      + '    <div class="v52p-page-tabs">'
      + '      <button type="button" class="v52p-tab' + (state.activeTab === 'upgrade' ? ' is-active' : '') + '" data-v52-tab="upgrade">پرداخت و خرید پرو</button>'
      + '      <button type="button" class="v52p-tab' + (state.activeTab === 'status' ? ' is-active' : '') + '" data-v52-tab="status">سهمیه‌ها و فاکتورها</button>'
      + (admin ? '      <button type="button" class="v52p-tab' + (state.activeTab === 'admin' ? ' is-active' : '') + '" data-v52-tab="admin">پنل مدیریت (' + formatFaNum(state.adminRequests.filter((r) => r.status === 'pending').length) + ')</button>' : '')
      + '    </div>'
      + '  </div>'
      + fbHtml
      + contentHtml
      + '</div>';

    bindBillingEvents(tab, false);
  }

  function renderAll() {
    ensureHeaderButton();
    renderSettingsCard();
    renderDedicatedTab();
    renderSheet();
  }

  // --------------------------------------------------------------------------
  // Bootstrap & Public API
  // --------------------------------------------------------------------------
  function init() {
    loadLocalUsage();
    const cachedCfg = lsGet(LS_KEYS.CONFIG_CACHE, null);
    if (cachedCfg && typeof cachedCfg === 'object') {
      state.config = { ...DEFAULT_CONFIG, ...cachedCfg };
    }

    renderAll();
    checkGatewayStatus();
    verifyStoredZarinPalToken();
    handleZarinPalCallbackIfPresent();

    window.addEventListener('v42cloud:auth', () => {
      attachBillingListeners();
    });

    // Cross-tab sync (e.g., hospital-error-reporter.html updating trial counts)
    window.addEventListener('storage', (ev) => {
      if (ev && ev.key === LS_KEYS.USAGE) {
        loadLocalUsage();
        renderAll();
      } else if (ev && (ev.key === LS_KEYS.SUB_CACHE || ev.key === LS_KEYS.ZP_TOKEN)) {
        renderAll();
      }
    });

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closeDrawer();
    });

    // Attach immediately if V42Cloud already booted before us
    setTimeout(() => {
      attachBillingListeners();
      renderAll();
    }, 350);

    window.V52Billing = {
      version: '52.1',
      requireFeature,
      canUseSilent,
      isPro: isProActive,
      isAdmin: isAdminUser,
      getRemainingDays,
      openDrawer,
      closeDrawer,
      openBillingTab,
      renderTab: renderDedicatedTab,
      refreshSqlHistory: fetchSqlBillingHistory,
      getUsageSnapshot: () => ({ ...state.usageCounts })
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 90));
  } else {
    setTimeout(init, 90);
  }
})();

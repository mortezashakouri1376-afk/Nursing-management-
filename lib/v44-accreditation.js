/* ============================================================================
 * Cardiac Nursing System v44 — Accreditation Simulator & Assistant Controller
 * Iran Ministry of Health 5th Edition Standards (Cardiac / CCU / Post-Cath)
 *
 * Four Core Modules:
 *   A) Policies & SOPs Repository (3-Tier filter, instant Persian search,
 *      30-Second Golden Flash Summary, bookmarks, Custom Hospital Policies CRUD)
 *   B) Cardiac-Specific Study Guides & Golden Inspector Answer Tips
 *   C) Hybrid Inspector Q&A Simulator (Offline Bank + Live Gemini AI Roleplay)
 *   D) Ward Readiness & Rapid Click-Only Self-Audit Checklist + A4 Print Report
 * ============================================================================ */
(function () {
  'use strict';

  const LS_STATE = 'V44_ACCREDITATION_STATE_V1';
  const LS_CUSTOM_POLICIES = 'V44_CUSTOM_HOSPITAL_POLICIES_V1';

  const RING_CIRCUMFERENCE = 2 * Math.PI * 23; // r=23 -> ~144.51

  const DEFAULT_STATE = {
    activeLevel: 'all', // 'all' | 'internal' | 'provincial' | 'national'
    activeModule: 'policies', // 'policies' | 'guides' | 'simulator' | 'checklist'
    selectedAxis: 'all',
    searchQuery: '',
    onlyBookmarked: false,
    onlyCustom: false,
    expandedPolicyId: '',
    bookmarkedPolicyIds: [],
    simMode: 'offline', // 'offline' | 'ai'
    simAxis: 'all',
    simOnlyWeak: false,
    simCurrentIndex: 0,
    simSelectedOpt: -1,
    simStats: { answered: 0, correct: 0, streak: 0, aiSessions: 0 },
    weakQuestionIds: [],
    checklistStatus: {}, // { [itemId]: 'compliant' | 'partial' | 'noncompliant' }
    checklistNotes: {},  // { [itemId]: string }
    lastAuditDate: ''
  };

  let state = loadState();
  let customPolicies = loadCustomPolicies();
  let editingPolicyId = '';

  // Transient AI Roleplay state (kept clean per session)
  const aiSession = {
    loading: false,
    error: '',
    axisId: 'patient_safety_ipsg',
    scenario: '',
    inspectorPersona: '',
    standardRef: '',
    history: [], // [{ role: 'inspector' | 'nurse' | 'eval', text, evalData }]
    lastEval: null
  };

  // --------------------------------------------------------------------------
  // Utilities
  // --------------------------------------------------------------------------
  function getData() {
    return window.V44AccreditationData || {
      AXES: [],
      LEVELS: [],
      QUICK_KEYWORDS: [],
      POLICIES: [],
      CARDIAC_GUIDES: [],
      INSPECTOR_QUESTIONS: [],
      READINESS_CHECKLIST: []
    };
  }

  function esc(val) {
    if (window.CardiacCore && typeof window.CardiacCore.escHtml === 'function') {
      return window.CardiacCore.escHtml(val);
    }
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function normFa(str) {
    return String(str || '')
      .replace(/ي/g, 'ی')
      .replace(/ك/g, 'ک')
      .replace(/ة/g, 'ه')
      .replace(/[\u200c\u200f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }

  function getJalaliToday() {
    try {
      return new Intl.DateTimeFormat('fa-IR-u-ca-persian', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(new Date());
    } catch (e) {
      return new Date().toISOString().slice(0, 10);
    }
  }

  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') {
      window.V39.toast(msg);
    } else if (typeof window.v8Toast === 'function') {
      window.v8Toast(msg);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(LS_STATE);
      if (!raw) return cloneDefault();
      const parsed = JSON.parse(raw);
      return {
        ...cloneDefault(),
        ...(parsed && typeof parsed === 'object' ? parsed : {}),
        simStats: {
          ...DEFAULT_STATE.simStats,
          ...(parsed && parsed.simStats && typeof parsed.simStats === 'object' ? parsed.simStats : {})
        },
        checklistStatus: (parsed && parsed.checklistStatus && typeof parsed.checklistStatus === 'object') ? parsed.checklistStatus : {},
        checklistNotes: (parsed && parsed.checklistNotes && typeof parsed.checklistNotes === 'object') ? parsed.checklistNotes : {},
        bookmarkedPolicyIds: Array.isArray(parsed && parsed.bookmarkedPolicyIds) ? parsed.bookmarkedPolicyIds : [],
        weakQuestionIds: Array.isArray(parsed && parsed.weakQuestionIds) ? parsed.weakQuestionIds : []
      };
    } catch (e) {
      return cloneDefault();
    }
  }

  function cloneDefault() {
    return {
      ...DEFAULT_STATE,
      bookmarkedPolicyIds: [],
      weakQuestionIds: [],
      simStats: { ...DEFAULT_STATE.simStats },
      checklistStatus: {},
      checklistNotes: {}
    };
  }

  function loadCustomPolicies() {
    try {
      const raw = localStorage.getItem(LS_CUSTOM_POLICIES);
      const arr = raw ? JSON.parse(raw) : [];
      return Array.isArray(arr) ? arr : [];
    } catch (e) {
      return [];
    }
  }

  function persistState(notifyCloud) {
    try {
      localStorage.setItem(LS_STATE, JSON.stringify(state));
    } catch (e) {}
    emitChanged(notifyCloud !== false);
  }

  function persistCustomPolicies(notifyCloud) {
    try {
      localStorage.setItem(LS_CUSTOM_POLICIES, JSON.stringify(customPolicies));
    } catch (e) {}
    emitChanged(notifyCloud !== false);
  }

  function emitChanged(shouldSyncCloud) {
    try {
      window.dispatchEvent(new CustomEvent('v44-accreditation-changed', {
        detail: { summary: getSummary(), shouldSyncCloud: Boolean(shouldSyncCloud) }
      }));
    } catch (e) {}
    if (shouldSyncCloud && window.V42Cloud && typeof window.V42Cloud.syncAccreditation === 'function') {
      window.V42Cloud.syncAccreditation();
    }
    if (window.V41 && typeof window.V41.refreshHome === 'function') {
      window.V41.refreshHome();
    }
  }

  // --------------------------------------------------------------------------
  // Scoring & Filtering Helpers
  // --------------------------------------------------------------------------
  function getAxisMeta(axisId) {
    const D = getData();
    return D.AXES.find((a) => a.id === axisId) || { id: axisId, titleFa: 'عمومی', shortFa: 'عمومی', tone: 'slate' };
  }

  function getLevelLabel(levelId) {
    if (levelId === 'internal') return 'درون‌بیمارستانی';
    if (levelId === 'provincial') return 'استانی';
    if (levelId === 'national') return 'کشوری';
    return 'همه سطوح';
  }

  function matchesLevel(levelsArr, activeLevel) {
    if (!activeLevel || activeLevel === 'all') return true;
    if (Array.isArray(levelsArr)) return levelsArr.includes(activeLevel);
    return levelsArr === activeLevel;
  }

  function getAllPolicies() {
    const D = getData();
    const mappedCustom = customPolicies.map((cp) => ({
      id: cp.id || cp.policyId,
      code: cp.code || 'HOSP-CUSTOM',
      titleFa: cp.titleFa || '',
      axisId: cp.axisId || 'management_leadership',
      levels: Array.isArray(cp.levels) && cp.levels.length ? cp.levels : ['internal'],
      cardiacUnits: ['CCU', 'Cardiology'],
      keywords: Array.isArray(cp.keywords) ? cp.keywords : [],
      summary30s: {
        oneLiner: cp.oneLiner || (cp.summary30s && cp.summary30s.oneLiner) || '',
        threeActions: Array.isArray(cp.threeActions)
          ? cp.threeActions
          : (cp.summary30s && Array.isArray(cp.summary30s.threeActions) ? cp.summary30s.threeActions : []),
        evidenceChecked: cp.evidenceChecked || (cp.summary30s && cp.summary30s.evidenceChecked) || ''
      },
      fullProtocol: cp.fullProtocol || '',
      ipsgLink: 'خط‌مشی اختصاصی بیمارستان',
      isCustom: true
    }));
    return [...mappedCustom, ...D.POLICIES];
  }

  function computeReadiness(levelFilter) {
    const D = getData();
    const lvl = levelFilter || state.activeLevel || 'all';
    const items = D.READINESS_CHECKLIST.filter((item) => matchesLevel(item.levels, lvl));

    let totalWeight = 0;
    let earnedWeight = 0;
    let compliantCount = 0;
    let partialCount = 0;
    let nonCompliantCount = 0;
    let answeredCount = 0;

    const byAxis = {};
    D.AXES.forEach((ax) => {
      byAxis[ax.id] = { id: ax.id, titleFa: ax.shortFa, earned: 0, total: 0, pct: 0, count: 0 };
    });

    items.forEach((item) => {
      const w = Number(item.weight) || 1;
      totalWeight += w;
      if (byAxis[item.axisId]) {
        byAxis[item.axisId].total += w;
        byAxis[item.axisId].count += 1;
      }
      const st = state.checklistStatus[item.id];
      if (st === 'compliant') {
        earnedWeight += w;
        compliantCount += 1;
        answeredCount += 1;
        if (byAxis[item.axisId]) byAxis[item.axisId].earned += w;
      } else if (st === 'partial') {
        earnedWeight += w * 0.5;
        partialCount += 1;
        answeredCount += 1;
        if (byAxis[item.axisId]) byAxis[item.axisId].earned += w * 0.5;
      } else if (st === 'noncompliant') {
        nonCompliantCount += 1;
        answeredCount += 1;
      }
    });

    const pct = totalWeight > 0 ? Math.round((earnedWeight / totalWeight) * 100) : 0;
    Object.values(byAxis).forEach((ax) => {
      ax.pct = ax.total > 0 ? Math.round((ax.earned / ax.total) * 100) : 0;
    });

    return {
      pct,
      totalItems: items.length,
      answeredCount,
      compliantCount,
      partialCount,
      nonCompliantCount,
      byAxis: Object.values(byAxis).filter((ax) => ax.count > 0)
    };
  }

  function getSummary() {
    const rAll = computeReadiness('all');
    const simAcc = state.simStats.answered > 0
      ? Math.round((state.simStats.correct / state.simStats.answered) * 100)
      : 0;
    return {
      readinessPct: rAll.pct,
      answeredChecklist: rAll.answeredCount,
      totalChecklist: rAll.totalItems,
      nonCompliantCount: rAll.nonCompliantCount,
      weakCount: state.weakQuestionIds.length,
      simAccuracy: simAcc,
      simAnswered: state.simStats.answered,
      customPoliciesCount: customPolicies.length,
      activeLevel: state.activeLevel,
      lastAuditDate: state.lastAuditDate || ''
    };
  }

  function getRingColor(pct) {
    if (pct >= 80) return '#10b981';
    if (pct >= 50) return '#f59e0b';
    return '#ef4444';
  }

  function getRingDashOffset(pct) {
    const clamped = Math.max(0, Math.min(100, Number(pct) || 0));
    return (RING_CIRCUMFERENCE * (1 - clamped / 100)).toFixed(1);
  }

  // --------------------------------------------------------------------------
  // DOM Mounting (Non-destructive sibling tab inside main page flow)
  // --------------------------------------------------------------------------
  function ensureTabContainer() {
    let tab = document.getElementById('tab-accreditation');
    if (tab) return tab;

    tab = document.createElement('div');
    tab.id = 'tab-accreditation';
    tab.className = 'container';
    tab.setAttribute('role', 'region');
    tab.setAttribute('aria-label', 'شبیه‌ساز و دستیار اعتباربخشی بیمارستانی');

    const anchor = document.getElementById('tab-settings') || document.querySelector('.container');
    if (anchor && anchor.parentNode) {
      anchor.parentNode.insertBefore(tab, anchor.nextSibling);
    } else {
      document.body.appendChild(tab);
    }
    return tab;
  }

  function ensureModalAndPrintSheet() {
    if (!document.getElementById('v44PolicyModalBackdrop')) {
      const bd = document.createElement('div');
      bd.id = 'v44PolicyModalBackdrop';
      bd.setAttribute('role', 'dialog');
      bd.setAttribute('aria-modal', 'true');
      bd.setAttribute('aria-label', 'ثبت یا ویرایش خط‌مشی اختصاصی بیمارستان');
      bd.innerHTML = '<div class="v44-modal-sheet" id="v44PolicyModalSheet"></div>';
      bd.addEventListener('click', (ev) => {
        if (ev.target === bd) closePolicyModal();
      });
      document.body.appendChild(bd);
    }

    if (!document.getElementById('v44PrintSheet')) {
      const sheet = document.createElement('div');
      sheet.id = 'v44PrintSheet';
      sheet.setAttribute('aria-hidden', 'true');
      document.body.appendChild(sheet);
    }
  }

  // --------------------------------------------------------------------------
  // Main Render
  // --------------------------------------------------------------------------
  function render() {
    const tab = ensureTabContainer();
    ensureModalAndPrintSheet();

    const D = getData();
    const readiness = computeReadiness(state.activeLevel);
    const simAcc = state.simStats.answered > 0
      ? Math.round((state.simStats.correct / state.simStats.answered) * 100)
      : 0;
    const cloudSt = window.V42Cloud && typeof window.V42Cloud.getState === 'function'
      ? window.V42Cloud.getState()
      : null;

    const levelBtnsHtml = D.LEVELS.map((lv) => (
      '<button type="button" class="v44-level-btn' + (state.activeLevel === lv.id ? ' active' : '') + '" data-v44-level="' + lv.id + '" title="' + esc(lv.descFa) + '">'
      + esc(lv.labelFa)
      + '</button>'
    )).join('');

    const modBtns = [
      { id: 'policies', label: 'خط‌مشی و خلاصه ۳۰ ثانیه‌ای' },
      { id: 'guides', label: 'درسنامه قلب و CCU' },
      { id: 'simulator', label: 'شبیه‌ساز ارزیاب (آفلاین + AI)' },
      { id: 'checklist', label: 'چک‌لیست آمادگی و ممیزی' }
    ];

    const modTabsHtml = modBtns.map((m) => (
      '<button type="button" class="v44-mod-btn' + (state.activeModule === m.id ? ' active' : '') + '" data-v44-mod="' + m.id + '">'
      + esc(m.label)
      + '</button>'
    )).join('');

    let bodyHtml = '';
    if (state.activeModule === 'policies') bodyHtml = renderPoliciesModule();
    else if (state.activeModule === 'guides') bodyHtml = renderGuidesModule();
    else if (state.activeModule === 'simulator') bodyHtml = renderSimulatorModule();
    else bodyHtml = renderChecklistModule(readiness);

    tab.innerHTML = ''
      + '<section class="v44-hero">'
      + '  <div class="v44-hero-top">'
      + '    <div class="v44-hero-copy">'
      + '      <div class="v44-meta-line">'
      + '        <span>استانداردهای اعتباربخشی ویرایش ۵ وزارت بهداشت</span>'
      + '        <span class="v44-meta-sep">·</span>'
      + '        <span>ویژه CCU، Post-Cath و بخش قلب</span>'
      + '        <span class="v44-meta-sep">·</span>'
      + '        <span>آماده آفلاین</span>'
      + '      </div>'
      + '      <h2 class="v44-hero-title">شبیه‌ساز و دستیار اعتباربخشی پرستاری قلب</h2>'
      + '      <p class="v44-hero-desc">جستجوی فوری خط‌مشی‌ها با خلاصه طلایی ۳۰ ثانیه‌ای، درسنامه اختصاصی پاسخ به ارزیاب، مصاحبه هوشمند Gemini AI و چک‌لیست ممیزی آماده چاپ.</p>'
      + '    </div>'
      + '    <div class="v44-hero-kpis">'
      + '      <div class="v44-kpi-block">'
      + '        <div class="v44-ring-wrap">'
      + '          <svg class="v44-ring-svg" viewBox="0 0 54 54"><circle class="v44-ring-track" cx="27" cy="27" r="23"/><circle class="v44-ring-fill" cx="27" cy="27" r="23" style="stroke:' + getRingColor(readiness.pct) + ';stroke-dashoffset:' + getRingDashOffset(readiness.pct) + ';"/></svg>'
      + '          <span class="v44-ring-val v44-num">' + readiness.pct + '%</span>'
      + '        </div>'
      + '        <div class="v44-kpi-meta">'
      + '          <span class="v44-kpi-lbl">آمادگی بخش</span>'
      + '          <span class="v44-kpi-sub v44-num">' + readiness.answeredCount + ' از ' + readiness.totalItems + ' سنجه</span>'
      + '        </div>'
      + '      </div>'
      + '      <div class="v44-kpi-block">'
      + '        <div class="v44-ring-wrap">'
      + '          <svg class="v44-ring-svg" viewBox="0 0 54 54"><circle class="v44-ring-track" cx="27" cy="27" r="23"/><circle class="v44-ring-fill" cx="27" cy="27" r="23" style="stroke:' + (state.simStats.answered ? getRingColor(simAcc) : '#38bdf8') + ';stroke-dashoffset:' + getRingDashOffset(simAcc) + ';"/></svg>'
      + '          <span class="v44-ring-val v44-num">' + (state.simStats.answered ? (simAcc + '%') : '—') + '</span>'
      + '        </div>'
      + '        <div class="v44-kpi-meta">'
      + '          <span class="v44-kpi-lbl">تسلط مصاحبه</span>'
      + '          <span class="v44-kpi-sub v44-num">' + state.weakQuestionIds.length + ' نقطه ضعف</span>'
      + '        </div>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v44-level-bar">'
      + '    <div class="v44-level-group" role="tablist" aria-label="سطح ارزیابی اعتباربخشی">' + levelBtnsHtml + '</div>'
      + '    <div class="v44-cloud-hint">'
      + '      <span>' + (cloudSt && cloudSt.signedIn ? 'همگام با خزانه ابری پرستار' : 'ذخیره‌سازی آفلاین روی دستگاه') + '</span>'
      + '      <span class="v44-meta-sep">·</span>'
      + '      <button type="button" class="v44-inline-link" id="v44CloudActionBtn">' + (cloudSt && cloudSt.signedIn ? 'همگام‌سازی فوری' : 'اتصال به ابر') + '</button>'
      + '    </div>'
      + '  </div>'
      + '</section>'
      + '<nav class="v44-mod-tabs" aria-label="بخش‌های اعتباربخشی">' + modTabsHtml + '</nav>'
      + '<div id="v44ModuleBody">' + bodyHtml + '</div>';

    bindEvents(tab);
  }

  // --------------------------------------------------------------------------
  // Module A: Policies & SOPs Repository
  // --------------------------------------------------------------------------
  function renderPoliciesModule() {
    const D = getData();
    const allPolicies = getAllPolicies();
    const q = normFa(state.searchQuery);

    const filtered = allPolicies.filter((p) => {
      if (!matchesLevel(p.levels, state.activeLevel)) return false;
      if (state.selectedAxis !== 'all' && p.axisId !== state.selectedAxis) return false;
      if (state.onlyBookmarked && !state.bookmarkedPolicyIds.includes(p.id)) return false;
      if (state.onlyCustom && !p.isCustom) return false;
      if (q) {
        const hay = normFa([
          p.code,
          p.titleFa,
          (p.keywords || []).join(' '),
          p.summary30s && p.summary30s.oneLiner,
          p.summary30s && (p.summary30s.threeActions || []).join(' '),
          p.fullProtocol,
          p.ipsgLink
        ].join(' '));
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const axisBtns = '<button type="button" class="v44-filter-btn' + (state.selectedAxis === 'all' ? ' active' : '') + '" data-v44-axis="all">همه محورها</button>'
      + D.AXES.map((ax) => (
        '<button type="button" class="v44-filter-btn' + (state.selectedAxis === ax.id ? ' active' : '') + '" data-v44-axis="' + ax.id + '">' + esc(ax.shortFa) + '</button>'
      )).join('');

    const kwBtns = D.QUICK_KEYWORDS.map((kw) => {
      const isAct = normFa(state.searchQuery) === normFa(kw);
      return '<button type="button" class="v44-kw-btn' + (isAct ? ' active' : '') + '" data-v44-kw="' + esc(kw) + '">' + esc(kw) + '</button>';
    }).join('');

    const cardsHtml = filtered.length
      ? filtered.map((p) => {
        const ax = getAxisMeta(p.axisId);
        const isSaved = state.bookmarkedPolicyIds.includes(p.id);
        const isExpanded = state.expandedPolicyId === p.id;
        const lvText = (p.levels || []).map(getLevelLabel).join(' · ');
        const actionsHtml = (p.summary30s && Array.isArray(p.summary30s.threeActions) ? p.summary30s.threeActions : [])
          .map((a) => '<li>' + esc(a) + '</li>')
          .join('');

        return '<article class="v44-policy-card' + (isExpanded ? ' is-expanded' : '') + '" data-policy-id="' + esc(p.id) + '">'
          + '  <div class="v44-card-head">'
          + '    <div style="min-width:0;">'
          + '      <div class="v44-meta-line">'
          + '        <span class="v44-num">' + esc(p.code) + '</span>'
          + '        <span class="v44-meta-sep">·</span>'
          + '        <span>' + esc(ax.shortFa) + '</span>'
          + '        <span class="v44-meta-sep">·</span>'
          + '        <span>' + esc(lvText) + '</span>'
          + (p.isCustom ? '<span class="v44-meta-sep">·</span><span style="color:var(--v41-accent);">اختصاصی بیمارستان</span>' : '')
          + '      </div>'
          + '      <h3 class="v44-card-title">' + esc(p.titleFa) + '</h3>'
          + '    </div>'
          + '    <button type="button" class="v44-icon-btn' + (isSaved ? ' is-saved' : '') + '" data-v44-bookmark="' + esc(p.id) + '" title="' + (isSaved ? 'حذف از نشان‌شده‌ها' : 'نشان کردن خط‌مشی') + '" aria-label="نشان کردن خط‌مشی">'
          + '      <svg width="18" height="18" viewBox="0 0 24 24" fill="' + (isSaved ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="2"><path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>'
          + '    </button>'
          + '  </div>'
          + '  <p class="v44-one-liner">' + esc(p.summary30s ? p.summary30s.oneLiner : '') + '</p>'
          + (isExpanded
            ? '<div class="v44-flash-box">'
              + '  <div>'
              + '    <div class="v44-flash-section-title">خلاصه طلایی ۳۰ ثانیه‌ای — ۳ اقدام کلیدی پرستار در بازدید</div>'
              + '    <ol class="v44-list">' + actionsHtml + '</ol>'
              + '  </div>'
              + '  <div class="v44-evidence-line"><strong>مدارک و شواهد مورد بررسی ارزیاب:</strong> ' + esc(p.summary30s ? p.summary30s.evidenceChecked : '') + '</div>'
              + (p.fullProtocol ? '<div><div class="v44-flash-section-title">شرح اجرایی استاندارد در بخش قلب و CCU</div><p class="v44-protocol-prose">' + esc(p.fullProtocol) + '</p></div>' : '')
              + '</div>'
            : '')
          + '  <div class="v44-card-foot">'
          + '    <span style="font-size:12px;color:var(--v41-muted);">' + esc(p.ipsgLink || '') + '</span>'
          + '    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">'
          + (p.isCustom
            ? '<button type="button" class="v44-filter-btn" data-v44-edit-policy="' + esc(p.id) + '">ویرایش</button>'
              + '<button type="button" class="v44-filter-btn" data-v44-del-policy="' + esc(p.id) + '" style="color:#f87171;">حذف</button>'
            : '')
          + '      <button type="button" class="v44-btn-secondary" style="min-height:38px;padding:0 12px;font-size:12px;" data-v44-toggle-policy="' + esc(p.id) + '">'
          + (isExpanded ? 'بستن خلاصه ۳۰ ثانیه‌ای' : 'خلاصه طلایی ۳۰ ثانیه‌ای')
          + '      </button>'
          + '    </div>'
          + '  </div>'
          + '</article>';
      }).join('')
      : '<div class="v44-sim-shell" style="text-align:center;padding:28px;">'
        + '<p style="margin:0 0 12px;color:var(--v41-text-2);">خط‌مشی مطابق فیلتر یا عبارت جستجو پیدا نشد.</p>'
        + '<div><button type="button" class="v44-btn-secondary" id="v44ResetPolicyFilter">نمایش همه خط‌مشی‌ها</button></div>'
        + '</div>';

    return ''
      + '<div class="v44-toolbar">'
      + '  <div class="v44-search-box">'
      + '    <span class="v44-search-ico" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg></span>'
      + '    <input type="search" id="v44PolicySearch" class="v44-search-input" value="' + esc(state.searchQuery) + '" placeholder="جستجوی فوری خط‌مشی (مثلاً کد ۹۹، هپارین، ترانسفوزیون، مهار فیزیکی...)" autocomplete="off">'
      + '  </div>'
      + '  <button type="button" class="v44-btn-secondary' + (state.onlyBookmarked ? ' active' : '') + '" id="v44ToggleBookmarked">نشان‌شده‌ها (<span class="v44-num">' + state.bookmarkedPolicyIds.length + '</span>)</button>'
      + '  <button type="button" class="v44-btn-secondary' + (state.onlyCustom ? ' active' : '') + '" id="v44ToggleCustom">بیمارستان من (<span class="v44-num">' + customPolicies.length + '</span>)</button>'
      + '  <button type="button" class="v44-btn-primary" id="v44AddCustomPolicyBtn">+ افزودن خط‌مشی بیمارستان</button>'
      + '</div>'
      + '<div class="v44-scroll-row" role="group" aria-label="فیلتر محور اعتباربخشی">' + axisBtns + '</div>'
      + '<div class="v44-kw-row"><span class="v44-kw-lbl">کلیدواژه سریع:</span>' + kwBtns + '</div>'
      + '<div class="v44-card-grid">' + cardsHtml + '</div>';
  }

  // --------------------------------------------------------------------------
  // Module B: Cardiac-Specific Study Guides
  // --------------------------------------------------------------------------
  function renderGuidesModule() {
    const D = getData();
    const guides = D.CARDIAC_GUIDES.filter((g) => (
      matchesLevel(g.levels, state.activeLevel) &&
      (state.selectedAxis === 'all' || g.axisId === state.selectedAxis)
    ));

    const axisBtns = '<button type="button" class="v44-filter-btn' + (state.selectedAxis === 'all' ? ' active' : '') + '" data-v44-axis="all">همه محورها</button>'
      + D.AXES.map((ax) => (
        '<button type="button" class="v44-filter-btn' + (state.selectedAxis === ax.id ? ' active' : '') + '" data-v44-axis="' + ax.id + '">' + esc(ax.shortFa) + '</button>'
      )).join('');

    const cards = guides.length
      ? guides.map((g) => {
        const ax = getAxisMeta(g.axisId);
        const lvText = (g.levels || []).map(getLevelLabel).join(' · ');
        const lookItems = (g.whatInspectorsLookFor || []).map((t) => '<li>' + esc(t) + '</li>').join('');
        const goldItems = (g.goldenAnswerTips || []).map((t) => '<li>' + esc(t) + '</li>').join('');
        const trapItems = (g.commonTraps || []).map((t) => '<li>' + esc(t) + '</li>').join('');
        const firstLinked = (g.linkedPolicyIds && g.linkedPolicyIds[0]) || '';

        return '<article class="v44-guide-card">'
          + '  <div>'
          + '    <div class="v44-meta-line"><span>' + esc(ax.titleFa) + '</span><span class="v44-meta-sep">·</span><span>' + esc(lvText) + '</span></div>'
          + '    <h3 class="v44-card-title" style="font-size:16px;">' + esc(g.titleFa) + '</h3>'
          + '  </div>'
          + '  <div class="v44-evidence-line"><strong>چرا این سنجه در بخش قلب حیاتی است؟</strong> ' + esc(g.whyItExists) + '</div>'
          + '  <div>'
          + '    <div class="v44-flash-section-title">ارزیاب دقیقاً چه چیزی را کنار تخت و پرونده بررسی می‌کند؟</div>'
          + '    <ul class="v44-list">' + lookItems + '</ul>'
          + '  </div>'
          + '  <div class="v44-guide-split">'
          + '    <div class="v44-callout-gold">'
          + '      <div class="v44-flash-section-title">نکات طلایی پاسخگویی مطمئن به ارزیاب</div>'
          + '      <ul class="v44-list">' + goldItems + '</ul>'
          + '    </div>'
          + '    <div class="v44-callout-trap">'
          + '      <div class="v44-flash-section-title" style="color:#f87171;">دام‌های رایج و جملاتی که نباید بگویید</div>'
          + '      <ul class="v44-list">' + trapItems + '</ul>'
          + '    </div>'
          + '  </div>'
          + '  <div class="v44-card-foot">'
          + '    <span style="font-size:12px;color:var(--v41-muted);">درسنامه فشرده ویژه پرستاران CCU و قلب</span>'
          + '    <div style="display:flex;gap:8px;flex-wrap:wrap;">'
          + (firstLinked ? '<button type="button" class="v44-btn-secondary" style="min-height:38px;font-size:12px;" data-v44-jump-policy="' + esc(firstLinked) + '">مشاهده خط‌مشی مرتبط</button>' : '')
          + '      <button type="button" class="v44-btn-primary" style="min-height:38px;font-size:12px;" data-v44-practice-axis="' + esc(g.axisId) + '">تمرین مصاحبه این محور</button>'
          + '    </div>'
          + '  </div>'
          + '</article>';
      }).join('')
      : '<div class="v44-sim-shell" style="text-align:center;">در این محور و سطح ارزیابی درسنامه‌ای انتخاب نشده است؛ سطح «همه سطوح» یا «همه محورها» را انتخاب کنید.</div>';

    return '<div class="v44-scroll-row">' + axisBtns + '</div>'
      + '<div style="display:flex;flex-direction:column;gap:14px;">' + cards + '</div>';
  }

  // --------------------------------------------------------------------------
  // Module C: Hybrid Inspector Simulator (Offline Bank + Live Gemini AI)
  // --------------------------------------------------------------------------
  function getFilteredOfflineQuestions() {
    const D = getData();
    return D.INSPECTOR_QUESTIONS.filter((q) => {
      if (state.activeLevel !== 'all' && q.level !== state.activeLevel) return false;
      if (state.simAxis !== 'all' && q.axisId !== state.simAxis) return false;
      if (state.simOnlyWeak && !state.weakQuestionIds.includes(q.id)) return false;
      return true;
    });
  }

  function renderSimulatorModule() {
    const D = getData();
    const modeBar = ''
      + '<div class="v44-sim-mode-bar">'
      + '  <div class="v44-level-group" role="tablist" aria-label="حالت شبیه‌ساز ارزیاب">'
      + '    <button type="button" class="v44-level-btn' + (state.simMode === 'offline' ? ' active' : '') + '" data-v44-sim-mode="offline">بانک آزمون آفلاین (<span class="v44-num">' + D.INSPECTOR_QUESTIONS.length + '</span> سناریو)</button>'
      + '    <button type="button" class="v44-level-btn' + (state.simMode === 'ai' ? ' active' : '') + '" data-v44-sim-mode="ai">مصاحبه زنده Gemini AI</button>'
      + '  </div>'
      + '  <div class="v44-meta-line" style="margin:0;">'
      + '    <span>پاسخ‌داده‌شده: <strong class="v44-num">' + state.simStats.answered + '</strong></span>'
      + '    <span class="v44-meta-sep">·</span>'
      + '    <span>پاسخ صحیح: <strong class="v44-num">' + state.simStats.correct + '</strong></span>'
      + '    <span class="v44-meta-sep">·</span>'
      + '    <span>نوار موفقیت: <strong class="v44-num">' + state.simStats.streak + '</strong></span>'
      + '  </div>'
      + '</div>';

    if (state.simMode === 'ai') {
      return modeBar + renderAiRoleplayView();
    }
    return modeBar + renderOfflineQuizView();
  }

  function renderOfflineQuizView() {
    const D = getData();
    const list = getFilteredOfflineQuestions();
    const axisBtns = '<button type="button" class="v44-filter-btn' + (state.simAxis === 'all' ? ' active' : '') + '" data-v44-sim-axis="all">همه محورها</button>'
      + D.AXES.map((ax) => (
        '<button type="button" class="v44-filter-btn' + (state.simAxis === ax.id ? ' active' : '') + '" data-v44-sim-axis="' + ax.id + '">' + esc(ax.shortFa) + '</button>'
      )).join('')
      + '<button type="button" class="v44-filter-btn' + (state.simOnlyWeak ? ' active' : '') + '" id="v44ToggleWeakOnly">فقط نقاط ضعف (<span class="v44-num">' + state.weakQuestionIds.length + '</span>)</button>';

    if (!list.length) {
      return '<div class="v44-scroll-row">' + axisBtns + '</div>'
        + '<div class="v44-sim-shell" style="text-align:center;padding:28px;">'
        + '  <p style="margin:0 0 12px;color:var(--v41-text-2);">'
        + (state.simOnlyWeak ? 'آفرین! هیچ نقطه ضعف باز برای مرور در این فیلتر ثبت نشده است.' : 'سناریویی با این ترکیب سطح و محور پیدا نشد.')
        + '  </p>'
        + '  <div><button type="button" class="v44-btn-secondary" id="v44ResetSimFilter">نمایش همه سناریوها</button></div>'
        + '</div>';
    }

    const safeIdx = ((state.simCurrentIndex % list.length) + list.length) % list.length;
    const q = list[safeIdx];
    const ax = getAxisMeta(q.axisId);
    const answered = state.simSelectedOpt >= 0;
    const isCorrect = answered && state.simSelectedOpt === q.correctIndex;
    const isWeak = state.weakQuestionIds.includes(q.id);

    const optsHtml = q.options.map((opt, idx) => {
      let cls = 'v44-opt-btn';
      if (answered) {
        if (idx === q.correctIndex) cls += ' is-correct';
        else if (idx === state.simSelectedOpt && idx !== q.correctIndex) cls += ' is-wrong';
      }
      return '<button type="button" class="' + cls + '" data-v44-opt="' + idx + '"' + (answered ? ' disabled' : '') + '>'
        + '<strong class="v44-num" style="margin-inline-end:6px;">' + (idx + 1) + '.</strong>' + esc(opt)
        + '</button>';
    }).join('');

    const feedbackHtml = answered
      ? '<div class="v44-feedback-panel ' + (isCorrect ? 'is-pass' : 'is-fail') + '">'
        + '  <div style="font-weight:800;font-size:14px;">' + (isCorrect ? 'پاسخ کاملاً منطبق با استاندارد اعتباربخشی' : 'نیازمند اصلاح — به لیست نقاط ضعف اضافه شد') + '</div>'
        + '  <div style="font-size:13.5px;line-height:1.7;"><strong>پاسخ رسمی استاندارد:</strong> ' + esc(q.standardAnswer) + '</div>'
        + '  <div style="font-size:13px;line-height:1.65;color:var(--v41-text-2);"><strong>نکته طلایی در حضور ارزیاب:</strong> ' + esc(q.goldenTip) + '</div>'
        + '  <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:4px;">'
        + '    <button type="button" class="v44-btn-primary" id="v44NextQuestionBtn">سناریوی بعدی</button>'
        + (q.linkedPolicyId ? '<button type="button" class="v44-btn-secondary" data-v44-jump-policy="' + esc(q.linkedPolicyId) + '">مرور خط‌مشی مرجع</button>' : '')
        + '  </div>'
        + '</div>'
      : '';

    return '<div class="v44-scroll-row">' + axisBtns + '</div>'
      + '<div class="v44-sim-shell">'
      + '  <div class="v44-card-head">'
      + '    <div>'
      + '      <div class="v44-meta-line">'
      + '        <span>' + esc(q.inspectorPersona) + '</span>'
      + '        <span class="v44-meta-sep">·</span>'
      + '        <span>' + esc(getLevelLabel(q.level)) + '</span>'
      + '        <span class="v44-meta-sep">·</span>'
      + '        <span>' + esc(ax.shortFa) + '</span>'
      + (isWeak ? '<span class="v44-meta-sep">·</span><span style="color:#f59e0b;">نیازمند مرور</span>' : '')
      + '      </div>'
      + '    </div>'
      + '    <span class="v44-num" style="font-size:12.5px;color:var(--v41-muted);">سؤال ' + (safeIdx + 1) + ' از ' + list.length + '</span>'
      + '  </div>'
      + '  <div class="v44-scenario-box">' + esc(q.scenario) + '</div>'
      + '  <div class="v44-opt-list">' + optsHtml + '</div>'
      + feedbackHtml
      + '  <div class="v44-card-foot">'
      + '    <button type="button" class="v44-btn-secondary" id="v44PrevQuestionBtn" style="min-height:38px;font-size:12px;">سناریوی قبلی</button>'
      + '    <button type="button" class="v44-btn-secondary" id="v44SkipQuestionBtn" style="min-height:38px;font-size:12px;">سناریوی بعدی</button>'
      + '  </div>'
      + '</div>';
  }

  function renderAiRoleplayView() {
    const D = getData();
    const online = typeof navigator === 'undefined' ? true : navigator.onLine !== false;
    const axisOptions = D.AXES.map((ax) => (
      '<option value="' + ax.id + '"' + (aiSession.axisId === ax.id ? ' selected' : '') + '>' + esc(ax.titleFa) + '</option>'
    )).join('');

    let feedHtml = '';
    if (!aiSession.history.length && !aiSession.loading) {
      feedHtml = '<div class="v44-evidence-line">'
        + 'در حالت مصاحبه زنده، هوش مصنوعی نقش <strong>ارزیاب سخت‌گیر اعتباربخشی ویرایش ۵</strong> را در بخش CCU/قلب بازی می‌کند. یک سناریوی واقعی می‌پرسد، پاسخ تشریحی شما را بین ۰ تا ۱۰۰ نمره‌دهی می‌کند و نقاط قوت، کمبودها و پاسخ طلایی رسمی را نشان می‌دهد.'
        + '</div>';
    } else {
      feedHtml = '<div class="v44-ai-feed">'
        + aiSession.history.map((m) => {
          if (m.role === 'inspector') {
            return '<div class="v44-ai-msg is-inspector">'
              + '  <div class="v44-meta-line"><strong>' + esc(m.persona || 'ارزیاب اعتباربخشی') + '</strong>' + (m.standardRef ? '<span class="v44-meta-sep">·</span><span>' + esc(m.standardRef) + '</span>' : '') + '</div>'
              + '  <div>' + esc(m.text) + '</div>'
              + '</div>';
          }
          if (m.role === 'nurse') {
            return '<div class="v44-ai-msg is-nurse">'
              + '  <div class="v44-meta-line"><strong>پاسخ شما (پرستار بخش قلب)</strong></div>'
              + '  <div>' + esc(m.text) + '</div>'
              + '</div>';
          }
          const ev = m.evalData || {};
          const sc = Number(ev.score) || 0;
          const cls = sc >= 80 ? 'is-pass' : (sc >= 55 ? 'is-warn' : 'is-fail');
          const strHtml = (Array.isArray(ev.strengths) ? ev.strengths : []).map((s) => '<li>' + esc(s) + '</li>').join('');
          const missHtml = (Array.isArray(ev.missingPoints) ? ev.missingPoints : []).map((s) => '<li>' + esc(s) + '</li>').join('');
          return '<div class="v44-feedback-panel ' + cls + '">'
            + '  <div class="v44-card-head">'
            + '    <strong>ارزیابی پاسخ شما: ' + esc(ev.verdict || '') + '</strong>'
            + '    <span class="v44-num" style="font-size:16px;font-weight:800;">نمره ' + sc + ' / 100</span>'
            + '  </div>'
            + (strHtml ? '<div><div class="v44-flash-section-title">نقاط قوت پاسخ</div><ul class="v44-list">' + strHtml + '</ul></div>' : '')
            + (missHtml ? '<div><div class="v44-flash-section-title" style="color:#f59e0b;">موارد جاافتاده در پاسخ</div><ul class="v44-list">' + missHtml + '</ul></div>' : '')
            + (ev.goldenAnswer ? '<div style="font-size:13.5px;line-height:1.7;"><strong>پاسخ طلایی استاندارد:</strong> ' + esc(ev.goldenAnswer) + '</div>' : '')
            + '</div>';
        }).join('')
        + (aiSession.loading ? '<div class="v44-skeleton" aria-label="در حال دریافت پاسخ ارزیاب هوشمند"></div>' : '')
        + '</div>';
    }

    const offlineBanner = !online
      ? '<div class="v44-feedback-panel is-warn"><span>اتصال اینترنت در دسترس نیست. می‌توانید بلافاصله از بانک ۱۵ سناریوی آفلاین استفاده کنید.</span></div>'
      : '';
    const errBanner = aiSession.error
      ? '<div class="v44-feedback-panel is-fail"><span>' + esc(aiSession.error) + '</span></div>'
      : '';

    return '<div class="v44-sim-shell">'
      + '  <div class="v44-toolbar" style="margin-bottom:0;">'
      + '    <div class="v44-field" style="flex:1 1 240px;">'
      + '      <label for="v44AiAxisSelect">محور مصاحبه ارزیاب هوشمند</label>'
      + '      <select id="v44AiAxisSelect">' + axisOptions + '</select>'
      + '    </div>'
      + '    <button type="button" class="v44-btn-primary" id="v44StartAiRoleplayBtn"' + (aiSession.loading || !online ? ' disabled' : '') + ' style="align-self:flex-end;">'
      + (aiSession.scenario ? 'شروع سناریوی جدید' : 'شروع مصاحبه با ارزیاب AI')
      + '    </button>'
      + '  </div>'
      + offlineBanner
      + errBanner
      + feedHtml
      + (aiSession.scenario
        ? '<div style="display:flex;flex-direction:column;gap:8px;">'
          + '  <textarea id="v44AiAnswerInput" class="v44-ai-textarea" placeholder="پاسخ بالینی خود را همان‌طور که در حضور ارزیاب بیان می‌کنید بنویسید (مثلاً نام خط‌مشی، اقدامات فوری، مستندات و زمان‌بندی)..."></textarea>'
          + '  <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">'
          + '    <span style="font-size:12px;color:var(--v41-muted);">سطح فعال: ' + esc(getLevelLabel(state.activeLevel)) + '</span>'
          + '    <button type="button" class="v44-btn-primary" id="v44SubmitAiAnswerBtn"' + (aiSession.loading || !online ? ' disabled' : '') + '>ارسال پاسخ و دریافت نمره ارزیاب</button>'
          + '  </div>'
          + '</div>'
        : '')
      + '</div>';
  }

  // --------------------------------------------------------------------------
  // Module D: Ward Readiness & Rapid Self-Audit Checklist
  // --------------------------------------------------------------------------
  function renderChecklistModule(readiness) {
    const D = getData();
    const items = D.READINESS_CHECKLIST.filter((item) => (
      matchesLevel(item.levels, state.activeLevel) &&
      (state.selectedAxis === 'all' || item.axisId === state.selectedAxis)
    ));

    const axisCardsHtml = readiness.byAxis.map((ax) => (
      '<div class="v44-axis-prog">'
      + '  <div class="v44-axis-prog-head">'
      + '    <span>' + esc(ax.titleFa) + '</span>'
      + '    <span class="v44-num" style="color:' + getRingColor(ax.pct) + ';">' + ax.pct + '%</span>'
      + '  </div>'
      + '  <div class="v44-prog-track"><div class="v44-prog-fill" style="width:' + ax.pct + '%;background:' + getRingColor(ax.pct) + ';"></div></div>'
      + '</div>'
    )).join('');

    const axisFilterHtml = '<button type="button" class="v44-filter-btn' + (state.selectedAxis === 'all' ? ' active' : '') + '" data-v44-axis="all">همه محورها</button>'
      + D.AXES.map((ax) => (
        '<button type="button" class="v44-filter-btn' + (state.selectedAxis === ax.id ? ' active' : '') + '" data-v44-axis="' + ax.id + '">' + esc(ax.shortFa) + '</button>'
      )).join('');

    const rowsHtml = items.map((item) => {
      const st = state.checklistStatus[item.id] || '';
      const note = state.checklistNotes[item.id] || '';
      const ax = getAxisMeta(item.axisId);

      return '<div class="v44-check-row" data-chk-id="' + esc(item.id) + '">'
        + '  <div class="v44-check-top">'
        + '    <div class="v44-check-copy">'
        + '      <div class="v44-meta-line">'
        + '        <span>' + esc(ax.shortFa) + '</span>'
        + '        <span class="v44-meta-sep">·</span>'
        + '        <span>' + esc(item.linkedIpsgGoal) + '</span>'
        + '        <span class="v44-meta-sep">·</span>'
        + '        <span class="v44-num">وزن ' + item.weight + '</span>'
        + '      </div>'
        + '      <div class="v44-check-title">' + esc(item.titleFa) + '</div>'
        + '      <div class="v44-check-hint">روش راستی‌آزمایی: ' + esc(item.verificationHint) + '</div>'
        + '    </div>'
        + '    <div class="v44-tri-group" role="group" aria-label="وضعیت انطباق سنجه">'
        + '      <button type="button" class="v44-tri-btn is-ok' + (st === 'compliant' ? ' active' : '') + '" data-v44-chk-id="' + esc(item.id) + '" data-v44-chk-val="compliant">منطبق</button>'
        + '      <button type="button" class="v44-tri-btn is-fix' + (st === 'partial' ? ' active' : '') + '" data-v44-chk-id="' + esc(item.id) + '" data-v44-chk-val="partial">نیاز به اصلاح</button>'
        + '      <button type="button" class="v44-tri-btn is-no' + (st === 'noncompliant' ? ' active' : '') + '" data-v44-chk-id="' + esc(item.id) + '" data-v44-chk-val="noncompliant">نامنطبق</button>'
        + '    </div>'
        + '  </div>'
        + (st === 'partial' || st === 'noncompliant'
          ? '<div class="v44-note-bar">'
            + '  <input type="text" class="v44-note-input" data-v44-chk-note="' + esc(item.id) + '" value="' + esc(note) + '" placeholder="یادداشت اقدام اصلاحی یا مسئول پیگیری (در گزارش ممیزی چاپ می‌شود)...">'
            + (st === 'noncompliant'
              ? '<button type="button" class="v44-btn-secondary" style="min-height:38px;font-size:12px;" data-v44-open-error="' + esc(item.id) + '">ثبت در گزارش خطا (IPSG)</button>'
              : '')
            + '</div>'
          : '')
        + '</div>';
    }).join('');

    return ''
      + '<div class="v44-toolbar">'
      + '  <div class="v44-meta-line" style="margin:0;flex:1 1 220px;">'
      + '    <span>منطبق: <strong class="v44-num" style="color:#10b981;">' + readiness.compliantCount + '</strong></span>'
      + '    <span class="v44-meta-sep">·</span>'
      + '    <span>نیاز به اصلاح: <strong class="v44-num" style="color:#f59e0b;">' + readiness.partialCount + '</strong></span>'
      + '    <span class="v44-meta-sep">·</span>'
      + '    <span>نامنطبق: <strong class="v44-num" style="color:#ef4444;">' + readiness.nonCompliantCount + '</strong></span>'
      + (state.lastAuditDate ? '<span class="v44-meta-sep">·</span><span>آخرین ممیزی: ' + esc(state.lastAuditDate) + '</span>' : '')
      + '  </div>'
      + '  <button type="button" class="v44-btn-primary" id="v44PrintAuditBtn">چاپ گزارش رسمی ممیزی (A4)</button>'
      + '  <button type="button" class="v44-btn-secondary" id="v44CopyAuditBtn">کپی / دانلود گزارش</button>'
      + '  <button type="button" class="v44-btn-secondary" id="v44ResetAuditBtn">شروع ممیزی جدید</button>'
      + '</div>'
      + '<div class="v44-audit-summary">' + axisCardsHtml + '</div>'
      + '<div class="v44-scroll-row">' + axisFilterHtml + '</div>'
      + '<div class="v44-check-list">' + rowsHtml + '</div>';
  }

  // --------------------------------------------------------------------------
  // Custom Hospital Policy Modal CRUD
  // --------------------------------------------------------------------------
  function openPolicyModal(policyId) {
    ensureModalAndPrintSheet();
    const D = getData();
    const existing = policyId ? customPolicies.find((p) => (p.id || p.policyId) === policyId) : null;
    editingPolicyId = existing ? (existing.id || existing.policyId) : '';

    const axisOptions = D.AXES.map((ax) => (
      '<option value="' + ax.id + '"' + ((existing ? existing.axisId : 'patient_safety_ipsg') === ax.id ? ' selected' : '') + '>' + esc(ax.titleFa) + '</option>'
    )).join('');

    const levels = existing && Array.isArray(existing.levels) ? existing.levels : ['internal', 'provincial', 'national'];
    const actionsText = existing && Array.isArray(existing.threeActions) ? existing.threeActions.join('\n') : '';
    const keywordsText = existing && Array.isArray(existing.keywords) ? existing.keywords.join('، ') : '';

    const sheet = document.getElementById('v44PolicyModalSheet');
    sheet.innerHTML = ''
      + '<div class="v44-card-head">'
      + '  <h3 style="margin:0;font-size:17px;">' + (existing ? 'ویرایش خط‌مشی اختصاصی بیمارستان' : 'افزودن خط‌مشی اختصاصی بیمارستان') + '</h3>'
      + '  <button type="button" class="v44-filter-btn" id="v44ClosePolicyModal">بستن</button>'
      + '</div>'
      + '<form id="v44PolicyForm" class="v44-form-grid">'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44PTitle">عنوان خط‌مشی یا روش اجرایی *</label>'
      + '    <input id="v44PTitle" required maxlength="200" value="' + esc(existing ? existing.titleFa : '') + '" placeholder="مثلاً: خط‌مشی انتقال بیمار CCU به آنژیوگرافی در بیمارستان ...">'
      + '  </div>'
      + '  <div class="v44-field">'
      + '    <label for="v44PCode">کد سند بیمارستانی</label>'
      + '    <input id="v44PCode" maxlength="40" value="' + esc(existing ? existing.code : 'HOSP-CCU-01') + '" placeholder="HOSP-CCU-01">'
      + '  </div>'
      + '  <div class="v44-field">'
      + '    <label for="v44PAxis">محور اعتباربخشی</label>'
      + '    <select id="v44PAxis">' + axisOptions + '</select>'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label>سطوح ارزیابی مرتبط</label>'
      + '    <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:13px;">'
      + '      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" name="v44PLevel" value="internal"' + (levels.includes('internal') ? ' checked' : '') + ' style="width:auto;min-height:auto;"> درون‌بیمارستانی</label>'
      + '      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" name="v44PLevel" value="provincial"' + (levels.includes('provincial') ? ' checked' : '') + ' style="width:auto;min-height:auto;"> استانی</label>'
      + '      <label style="display:inline-flex;align-items:center;gap:6px;cursor:pointer;"><input type="checkbox" name="v44PLevel" value="national"' + (levels.includes('national') ? ' checked' : '') + ' style="width:auto;min-height:auto;"> کشوری</label>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44POneLiner">خلاصه طلایی یک‌خطی (برای مرور ۳۰ ثانیه‌ای) *</label>'
      + '    <textarea id="v44POneLiner" required maxlength="600" placeholder="در یک تا دو جمله اصل خط‌مشی را خلاصه کنید...">' + esc(existing ? existing.oneLiner : '') + '</textarea>'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44PActions">۳ اقدام کلیدی پرستار (هر اقدام در یک خط)</label>'
      + '    <textarea id="v44PActions" maxlength="1200" placeholder="اقدام ۱&#10;اقدام ۲&#10;اقدام ۳">' + esc(actionsText) + '</textarea>'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44PEvidence">مدارک و شواهد مورد بررسی ارزیاب</label>'
      + '    <input id="v44PEvidence" maxlength="500" value="' + esc(existing ? existing.evidenceChecked : '') + '" placeholder="مثلاً: چک‌لیست اعزام، دفتر تحویل شیفت، برگه آموزش">'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44PKeywords">کلیدواژه‌های جستجو (با کاما جدا کنید)</label>'
      + '    <input id="v44PKeywords" maxlength="300" value="' + esc(keywordsText) + '" placeholder="کت‌لب، انتقال، هپارین">'
      + '  </div>'
      + '  <div class="v44-field is-full">'
      + '    <label for="v44PProtocol">متن تکمیلی خط‌مشی (اختیاری)</label>'
      + '    <textarea id="v44PProtocol" maxlength="4000" placeholder="جزئیات اختصاصی بخش یا بیمارستان شما...">' + esc(existing ? existing.fullProtocol : '') + '</textarea>'
      + '  </div>'
      + '  <div class="v44-field is-full" style="flex-direction:row;justify-content:flex-end;gap:8px;margin-top:4px;">'
      + '    <button type="button" class="v44-btn-secondary" id="v44CancelPolicyBtn">انصراف</button>'
      + '    <button type="submit" class="v44-btn-primary">ذخیره خط‌مشی اختصاصی</button>'
      + '  </div>'
      + '</form>';

    document.getElementById('v44PolicyModalBackdrop').classList.add('open');
    document.getElementById('v44ClosePolicyModal').onclick = closePolicyModal;
    document.getElementById('v44CancelPolicyBtn').onclick = closePolicyModal;
    document.getElementById('v44PolicyForm').onsubmit = handleSaveCustomPolicy;
  }

  function closePolicyModal() {
    const bd = document.getElementById('v44PolicyModalBackdrop');
    if (bd) bd.classList.remove('open');
    editingPolicyId = '';
  }

  function handleSaveCustomPolicy(ev) {
    ev.preventDefault();
    const titleFa = String(document.getElementById('v44PTitle').value || '').trim().slice(0, 200);
    const oneLiner = String(document.getElementById('v44POneLiner').value || '').trim().slice(0, 600);
    if (titleFa.length < 2 || oneLiner.length < 2) {
      toast('عنوان و خلاصه یک‌خطی خط‌مشی را کامل وارد کنید.');
      return;
    }
    const code = String(document.getElementById('v44PCode').value || 'HOSP-CUSTOM').trim().slice(0, 40) || 'HOSP-CUSTOM';
    const axisId = String(document.getElementById('v44PAxis').value || 'management_leadership');
    const checkedLevels = Array.from(document.querySelectorAll('input[name="v44PLevel"]:checked')).map((el) => el.value);
    const levels = checkedLevels.length ? checkedLevels : ['internal'];
    const threeActions = String(document.getElementById('v44PActions').value || '')
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 6);
    const evidenceChecked = String(document.getElementById('v44PEvidence').value || '').trim().slice(0, 500);
    const keywords = String(document.getElementById('v44PKeywords').value || '')
      .split(/[,،]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
    const fullProtocol = String(document.getElementById('v44PProtocol').value || '').trim().slice(0, 4000);

    const id = editingPolicyId || ('cpol_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6));
    const item = {
      id,
      policyId: id,
      code,
      titleFa,
      axisId,
      levels,
      keywords,
      oneLiner,
      threeActions,
      evidenceChecked,
      fullProtocol,
      isCustom: true,
      updatedAtLocal: Date.now()
    };

    const idx = customPolicies.findIndex((p) => (p.id || p.policyId) === id);
    if (idx >= 0) customPolicies[idx] = item;
    else customPolicies.unshift(item);

    state.expandedPolicyId = id;
    persistCustomPolicies(false);
    if (window.V42Cloud && typeof window.V42Cloud.upsertCustomPolicy === 'function') {
      window.V42Cloud.upsertCustomPolicy(item);
    }
    closePolicyModal();
    render();
    toast('خط‌مشی اختصاصی بیمارستان ذخیره شد');
  }

  function deleteCustomPolicy(policyId) {
    customPolicies = customPolicies.filter((p) => (p.id || p.policyId) !== policyId);
    state.bookmarkedPolicyIds = state.bookmarkedPolicyIds.filter((id) => id !== policyId);
    if (state.expandedPolicyId === policyId) state.expandedPolicyId = '';
    persistCustomPolicies(false);
    persistState(false);
    if (window.V42Cloud && typeof window.V42Cloud.deleteCustomPolicy === 'function') {
      window.V42Cloud.deleteCustomPolicy(policyId);
    }
    render();
    toast('خط‌مشی اختصاصی حذف شد');
  }

  // --------------------------------------------------------------------------
  // Live Gemini AI Inspector Roleplay (Server-Side /api/accreditation/roleplay)
  // --------------------------------------------------------------------------
  function getRoleplayEndpoint() {
    const isFileOrSub = location.protocol === 'file:';
    if (!isFileOrSub && /^https?:$/i.test(location.protocol)) {
      return '/api/accreditation/roleplay';
    }
    return 'https://nursing-management.onrender.com/api/accreditation/roleplay';
  }

  async function callAiRoleplay(payload) {
    const endpoint = getRoleplayEndpoint();
    let extraCfg = {};
    try { extraCfg = JSON.parse(localStorage.getItem('CARDIAC_INTERPRET_CFG_V23') || '{}') || {}; } catch (e) {}
    const headers = { 'Content-Type': 'application/json' };
    const cloud = window.V42Cloud;
    const user = cloud && typeof cloud.getFirebaseContext === 'function'
      ? cloud.getFirebaseContext().user
      : null;
    if (user && typeof user.getIdToken === 'function') {
      headers.Authorization = 'Bearer ' + await user.getIdToken();
    }
    const keys = [extraCfg.geminiKey, ...(Array.isArray(extraCfg.geminiKeys) ? extraCfg.geminiKeys : [])]
      .map((k) => String(k || '').trim()).filter(Boolean);
    const sp = (window.V46Specialties && typeof window.V46Specialties.getAiSpecialtyPayload === 'function')
      ? window.V46Specialties.getAiSpecialtyPayload()
      : { specialtyId: 'cardio', specialtyContext: '' };
    const res = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(Object.assign({
        specialtyId: sp.specialtyId,
        specialtyContext: sp.specialtyContext,
        clientGeminiKeys: keys
      }, payload))
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      throw new Error(data.error || ('خطای سرور (' + res.status + ')'));
    }
    return data.data || {};
  }

  async function startAiRoleplay() {
    if (aiSession.loading) return;
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('accreditation_sim')) return;
    }
    const ax = getAxisMeta(aiSession.axisId);
    aiSession.loading = true;
    aiSession.error = '';
    aiSession.history = [];
    aiSession.scenario = '';
    aiSession.lastEval = null;
    render();

    try {
      const result = await callAiRoleplay({
        action: 'start',
        level: state.activeLevel === 'all' ? 'national' : state.activeLevel,
        axisId: ax.id,
        axisTitle: ax.titleFa
      });
      aiSession.scenario = result.scenario || 'ارزیاب کنار تخت بیمار CCU می‌پرسد: لطفاً مراحل شناسایی صحیح بیمار و ایمنی داروهای پرخطر را توضیح دهید.';
      aiSession.inspectorPersona = result.inspectorPersona || 'ارزیاب اعتباربخشی وزارت بهداشت';
      aiSession.standardRef = result.standardRef || 'ویرایش ۵ اعتباربخشی قلب';
      aiSession.history.push({
        role: 'inspector',
        persona: aiSession.inspectorPersona,
        standardRef: aiSession.standardRef,
        text: aiSession.scenario
      });
    } catch (err) {
      aiSession.error = (err && err.message) ? err.message : 'ارتباط با ارزیاب هوشمند برقرار نشد. از بانک آفلاین استفاده کنید.';
    } finally {
      aiSession.loading = false;
      render();
    }
  }

  async function submitAiRoleplayAnswer() {
    if (aiSession.loading || !aiSession.scenario) return;
    const inputEl = document.getElementById('v44AiAnswerInput');
    const answer = String(inputEl ? inputEl.value : '').trim();
    if (answer.length < 4) {
      toast('پاسخ خود را کامل‌تر بنویسید و سپس ارسال کنید.');
      return;
    }

    const ax = getAxisMeta(aiSession.axisId);
    aiSession.history.push({ role: 'nurse', text: answer });
    aiSession.loading = true;
    aiSession.error = '';
    render();

    try {
      const result = await callAiRoleplay({
        action: 'evaluate',
        level: state.activeLevel === 'all' ? 'national' : state.activeLevel,
        axisId: ax.id,
        axisTitle: ax.titleFa,
        scenario: aiSession.scenario,
        nurseAnswer: answer
      });

      aiSession.lastEval = result;
      aiSession.history.push({ role: 'eval', evalData: result });
      if (result.followUpQuestion) {
        aiSession.scenario = result.followUpQuestion;
        aiSession.history.push({
          role: 'inspector',
          persona: aiSession.inspectorPersona || 'ارزیاب اعتباربخشی',
          standardRef: 'سؤال پیگیری ارزیاب',
          text: result.followUpQuestion
        });
      }
      state.simStats.aiSessions = (Number(state.simStats.aiSessions) || 0) + 1;
      state.simStats.answered += 1;
      if ((Number(result.score) || 0) >= 75) {
        state.simStats.correct += 1;
        state.simStats.streak += 1;
      } else {
        state.simStats.streak = 0;
      }
      persistState(true);
    } catch (err) {
      aiSession.error = (err && err.message) ? err.message : 'خطا در ارزیابی پاسخ با Gemini AI.';
    } finally {
      aiSession.loading = false;
      render();
    }
  }

  // --------------------------------------------------------------------------
  // Official A4 Printable Ward Readiness Audit Report + Text Copy/Download
  // --------------------------------------------------------------------------
  function statusFa(st) {
    if (st === 'compliant') return 'منطبق';
    if (st === 'partial') return 'نیازمند اصلاح';
    if (st === 'noncompliant') return 'نامنطبق';
    return 'ارزیابی‌نشده';
  }

  function buildAuditPlainText() {
    const D = getData();
    const readiness = computeReadiness(state.activeLevel);
    const items = D.READINESS_CHECKLIST.filter((i) => matchesLevel(i.levels, state.activeLevel));
    const lines = [
      'گزارش رسمی خودارزیابی و آمادگی اعتباربخشی بخش قلب و CCU (ویرایش ۵ وزارت بهداشت)',
      'تاریخ: ' + (state.lastAuditDate || getJalaliToday()) + ' | سطح ارزیابی: ' + getLevelLabel(state.activeLevel),
      'درصد آمادگی کل: ' + readiness.pct + '% | منطبق: ' + readiness.compliantCount + ' | نیازمند اصلاح: ' + readiness.partialCount + ' | نامنطبق: ' + readiness.nonCompliantCount,
      '------------------------------------------------------------'
    ];
    items.forEach((it, idx) => {
      const st = statusFa(state.checklistStatus[it.id]);
      const note = state.checklistNotes[it.id] ? (' | اقدام اصلاحی: ' + state.checklistNotes[it.id]) : '';
      lines.push((idx + 1) + '. [' + st + '] (' + getAxisMeta(it.axisId).shortFa + ') ' + it.titleFa + note);
    });
    return lines.join('\n');
  }

  function printAuditReport() {
    ensureModalAndPrintSheet();
    const D = getData();
    const readiness = computeReadiness(state.activeLevel);
    const items = D.READINESS_CHECKLIST.filter((i) => matchesLevel(i.levels, state.activeLevel));
    const today = state.lastAuditDate || getJalaliToday();

    const rows = items.map((it, idx) => (
      '<tr>'
      + '<td>' + (idx + 1) + '</td>'
      + '<td>' + esc(getAxisMeta(it.axisId).shortFa) + '</td>'
      + '<td>' + esc(it.titleFa) + '<div style="font-size:8.5pt;color:#475569;">' + esc(it.linkedIpsgGoal) + '</div></td>'
      + '<td>' + esc(statusFa(state.checklistStatus[it.id])) + '</td>'
      + '<td>' + esc(state.checklistNotes[it.id] || '—') + '</td>'
      + '</tr>'
    )).join('');

    const sheet = document.getElementById('v44PrintSheet');
    sheet.innerHTML = ''
      + '<h1>گزارش ممیزی و آمادگی اعتباربخشی بخش قلب و CCU</h1>'
      + '<div class="v44-pr-meta">'
      + '  <span><strong>تاریخ ممیزی:</strong> ' + esc(today) + '</span>'
      + '  <span><strong>سطح ارزیابی:</strong> ' + esc(getLevelLabel(state.activeLevel)) + '</span>'
      + '  <span><strong>امتیاز آمادگی:</strong> ' + readiness.pct + '% (' + readiness.compliantCount + ' منطبق / ' + readiness.partialCount + ' نیازمند اصلاح / ' + readiness.nonCompliantCount + ' نامنطبق)</span>'
      + '</div>'
      + '<table>'
      + '  <thead><tr><th>ردیف</th><th>محور</th><th>شرح سنجه و هدف IPSG</th><th>وضعیت</th><th>یادداشت اقدام اصلاحی</th></tr></thead>'
      + '  <tbody>' + rows + '</tbody>'
      + '</table>'
      + '<div class="v44-pr-sign">'
      + '  <span>ممیزی‌کننده / پرستار مسئول: ..........................</span>'
      + '  <span>سرپرستار بخش CCU / قلب: ..........................</span>'
      + '  <span>سوپروایزر اعتباربخشی: ..........................</span>'
      + '</div>';

    document.body.classList.add('v44-print-accreditation');
    const cleanup = () => {
      document.body.classList.remove('v44-print-accreditation');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    try {
      window.print();
    } catch (e) {
      cleanup();
      copyOrDownloadAuditReport();
    }
    setTimeout(cleanup, 1500);
  }

  function copyOrDownloadAuditReport() {
    const txt = buildAuditPlainText();
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      navigator.clipboard.writeText(txt)
        .then(() => toast('گزارش کامل ممیزی در حافظه کپی شد'))
        .catch(() => downloadTextFile(txt));
    } else {
      downloadTextFile(txt);
    }
  }

  function downloadTextFile(txt) {
    try {
      const blob = new Blob([txt], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'accreditation-audit-' + Date.now() + '.txt';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('فایل گزارش ممیزی دانلود شد');
    } catch (e) {
      toast('خطا در ذخیره فایل گزارش');
    }
  }

  // --------------------------------------------------------------------------
  // Event Binding
  // --------------------------------------------------------------------------
  function bindEvents(root) {
    // 3-Tier Level Switcher
    root.querySelectorAll('[data-v44-level]').forEach((btn) => {
      btn.onclick = () => {
        state.activeLevel = btn.getAttribute('data-v44-level') || 'all';
        state.simCurrentIndex = 0;
        state.simSelectedOpt = -1;
        persistState(true);
        render();
      };
    });

    // Cloud Sync quick link
    const cloudBtn = root.querySelector('#v44CloudActionBtn');
    if (cloudBtn) {
      cloudBtn.onclick = () => {
        if (window.V42Cloud) {
          const st = window.V42Cloud.getState ? window.V42Cloud.getState() : null;
          if (st && st.signedIn && typeof window.V42Cloud.syncNow === 'function') {
            window.V42Cloud.syncNow();
          } else if (typeof window.V42Cloud.openSheet === 'function') {
            window.V42Cloud.openSheet();
          }
        } else {
          toast('همگام‌سازی ابری در دسترس نیست؛ داده‌ها آفلاین ذخیره می‌شوند.');
        }
      };
    }

    // 4 Core Module Tabs
    root.querySelectorAll('[data-v44-mod]').forEach((btn) => {
      btn.onclick = () => {
        state.activeModule = btn.getAttribute('data-v44-mod') || 'policies';
        persistState(false);
        render();
      };
    });

    // Axis filters (Policies, Guides, Checklist)
    root.querySelectorAll('[data-v44-axis]').forEach((btn) => {
      btn.onclick = () => {
        state.selectedAxis = btn.getAttribute('data-v44-axis') || 'all';
        render();
      };
    });

    // Policies Search
    const searchEl = root.querySelector('#v44PolicySearch');
    if (searchEl) {
      searchEl.oninput = () => {
        const val = searchEl.value;
        const pos = searchEl.selectionStart;
        state.searchQuery = val;
        render();
        const nextInput = document.getElementById('v44PolicySearch');
        if (nextInput) {
          nextInput.focus();
          try { nextInput.setSelectionRange(pos, pos); } catch (e) {}
        }
      };
    }

    // Quick keywords
    root.querySelectorAll('[data-v44-kw]').forEach((btn) => {
      btn.onclick = () => {
        const kw = btn.getAttribute('data-v44-kw') || '';
        state.searchQuery = normFa(state.searchQuery) === normFa(kw) ? '' : kw;
        render();
      };
    });

    const bmBtn = root.querySelector('#v44ToggleBookmarked');
    if (bmBtn) bmBtn.onclick = () => { state.onlyBookmarked = !state.onlyBookmarked; render(); };

    const custBtn = root.querySelector('#v44ToggleCustom');
    if (custBtn) custBtn.onclick = () => { state.onlyCustom = !state.onlyCustom; render(); };

    const addPolicyBtn = root.querySelector('#v44AddCustomPolicyBtn');
    if (addPolicyBtn) addPolicyBtn.onclick = () => openPolicyModal('');

    const resetPolBtn = root.querySelector('#v44ResetPolicyFilter');
    if (resetPolBtn) {
      resetPolBtn.onclick = () => {
        state.activeLevel = 'all';
        state.selectedAxis = 'all';
        state.searchQuery = '';
        state.onlyBookmarked = false;
        state.onlyCustom = false;
        render();
      };
    }

    // Policy Bookmark / Expand / Edit / Delete
    root.querySelectorAll('[data-v44-bookmark]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-v44-bookmark');
        if (state.bookmarkedPolicyIds.includes(id)) {
          state.bookmarkedPolicyIds = state.bookmarkedPolicyIds.filter((x) => x !== id);
        } else {
          state.bookmarkedPolicyIds = [id, ...state.bookmarkedPolicyIds].slice(0, 120);
        }
        persistState(true);
        render();
      };
    });

    root.querySelectorAll('[data-v44-toggle-policy]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-v44-toggle-policy');
        state.expandedPolicyId = state.expandedPolicyId === id ? '' : id;
        render();
      };
    });

    root.querySelectorAll('[data-v44-edit-policy]').forEach((btn) => {
      btn.onclick = () => openPolicyModal(btn.getAttribute('data-v44-edit-policy'));
    });

    root.querySelectorAll('[data-v44-del-policy]').forEach((btn) => {
      btn.onclick = () => deleteCustomPolicy(btn.getAttribute('data-v44-del-policy'));
    });

    // Cross-module jumps
    root.querySelectorAll('[data-v44-jump-policy]').forEach((btn) => {
      btn.onclick = () => {
        const pid = btn.getAttribute('data-v44-jump-policy');
        state.activeModule = 'policies';
        state.activeLevel = 'all';
        state.selectedAxis = 'all';
        state.searchQuery = '';
        state.onlyBookmarked = false;
        state.onlyCustom = false;
        state.expandedPolicyId = pid;
        render();
        setTimeout(() => {
          const card = document.querySelector('[data-policy-id="' + pid + '"]');
          if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 60);
      };
    });

    root.querySelectorAll('[data-v44-practice-axis]').forEach((btn) => {
      btn.onclick = () => {
        state.activeModule = 'simulator';
        state.simMode = 'offline';
        state.simAxis = btn.getAttribute('data-v44-practice-axis') || 'all';
        state.simOnlyWeak = false;
        state.simCurrentIndex = 0;
        state.simSelectedOpt = -1;
        render();
      };
    });

    // Simulator Mode & Filters
    root.querySelectorAll('[data-v44-sim-mode]').forEach((btn) => {
      btn.onclick = () => {
        state.simMode = btn.getAttribute('data-v44-sim-mode') || 'offline';
        render();
      };
    });

    root.querySelectorAll('[data-v44-sim-axis]').forEach((btn) => {
      btn.onclick = () => {
        state.simAxis = btn.getAttribute('data-v44-sim-axis') || 'all';
        state.simCurrentIndex = 0;
        state.simSelectedOpt = -1;
        render();
      };
    });

    const weakOnlyBtn = root.querySelector('#v44ToggleWeakOnly');
    if (weakOnlyBtn) {
      weakOnlyBtn.onclick = () => {
        state.simOnlyWeak = !state.simOnlyWeak;
        state.simCurrentIndex = 0;
        state.simSelectedOpt = -1;
        render();
      };
    }

    const resetSimBtn = root.querySelector('#v44ResetSimFilter');
    if (resetSimBtn) {
      resetSimBtn.onclick = () => {
        state.activeLevel = 'all';
        state.simAxis = 'all';
        state.simOnlyWeak = false;
        state.simCurrentIndex = 0;
        state.simSelectedOpt = -1;
        render();
      };
    }

    // Offline Quiz Option Answer
    root.querySelectorAll('[data-v44-opt]').forEach((btn) => {
      btn.onclick = () => {
        if (state.simSelectedOpt >= 0) return;
        const list = getFilteredOfflineQuestions();
        if (!list.length) return;
        const safeIdx = ((state.simCurrentIndex % list.length) + list.length) % list.length;
        const q = list[safeIdx];
        const chosen = Number(btn.getAttribute('data-v44-opt'));
        state.simSelectedOpt = chosen;
        state.simStats.answered += 1;
        if (chosen === q.correctIndex) {
          state.simStats.correct += 1;
          state.simStats.streak += 1;
          state.weakQuestionIds = state.weakQuestionIds.filter((id) => id !== q.id);
        } else {
          state.simStats.streak = 0;
          if (!state.weakQuestionIds.includes(q.id)) {
            state.weakQuestionIds = [q.id, ...state.weakQuestionIds].slice(0, 80);
          }
        }
        persistState(true);
        render();
      };
    });

    const nextQ = () => {
      const list = getFilteredOfflineQuestions();
      if (!list.length) return;
      state.simCurrentIndex = (state.simCurrentIndex + 1) % list.length;
      state.simSelectedOpt = -1;
      render();
    };
    const prevQ = () => {
      const list = getFilteredOfflineQuestions();
      if (!list.length) return;
      state.simCurrentIndex = (state.simCurrentIndex - 1 + list.length) % list.length;
      state.simSelectedOpt = -1;
      render();
    };
    const nextBtn = root.querySelector('#v44NextQuestionBtn');
    const skipBtn = root.querySelector('#v44SkipQuestionBtn');
    const prevBtn = root.querySelector('#v44PrevQuestionBtn');
    if (nextBtn) nextBtn.onclick = nextQ;
    if (skipBtn) skipBtn.onclick = nextQ;
    if (prevBtn) prevBtn.onclick = prevQ;

    // AI Roleplay controls
    const aiAxisSel = root.querySelector('#v44AiAxisSelect');
    if (aiAxisSel) {
      aiAxisSel.onchange = () => { aiSession.axisId = aiAxisSel.value; };
    }
    const startAiBtn = root.querySelector('#v44StartAiRoleplayBtn');
    if (startAiBtn) startAiBtn.onclick = startAiRoleplay;
    const submitAiBtn = root.querySelector('#v44SubmitAiAnswerBtn');
    if (submitAiBtn) submitAiBtn.onclick = submitAiRoleplayAnswer;

    // Checklist 3-state clicks
    root.querySelectorAll('[data-v44-chk-id]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-v44-chk-id');
        const val = btn.getAttribute('data-v44-chk-val');
        if (state.checklistStatus[id] === val) {
          delete state.checklistStatus[id];
        } else {
          state.checklistStatus[id] = val;
        }
        state.lastAuditDate = getJalaliToday();
        persistState(true);
        render();
      };
    });

    // Checklist Corrective Notes
    root.querySelectorAll('[data-v44-chk-note]').forEach((inp) => {
      inp.onchange = () => {
        const id = inp.getAttribute('data-v44-chk-note');
        const text = String(inp.value || '').trim().slice(0, 300);
        if (text) state.checklistNotes[id] = text;
        else delete state.checklistNotes[id];
        persistState(true);
      };
    });

    // Jump non-compliant item directly to Hospital Error Reporter (IPSG bridge)
    root.querySelectorAll('[data-v44-open-error]').forEach((btn) => {
      btn.onclick = () => {
        if (typeof window.switchTab === 'function') {
          window.switchTab('errors');
          toast('برای ثبت عدم انطباق و پیگیری اصلاحی، فرم گزارش خطای ایمنی بیمار باز شد');
        }
      };
    });

    // Audit Print / Copy / Reset
    const printBtn = root.querySelector('#v44PrintAuditBtn');
    if (printBtn) printBtn.onclick = printAuditReport;
    const copyBtn = root.querySelector('#v44CopyAuditBtn');
    if (copyBtn) copyBtn.onclick = copyOrDownloadAuditReport;
    const resetAuditBtn = root.querySelector('#v44ResetAuditBtn');
    if (resetAuditBtn) {
      resetAuditBtn.onclick = () => {
        state.checklistStatus = {};
        state.checklistNotes = {};
        state.lastAuditDate = '';
        persistState(true);
        render();
        toast('چک‌لیست برای ممیزی جدید پاک‌سازی شد');
      };
    }
  }

  // --------------------------------------------------------------------------
  // Cloud Sync Inbound Hooks (Called by V42Cloud Firestore listeners)
  // --------------------------------------------------------------------------
  function applyCloudState(cloudDoc) {
    if (!cloudDoc || typeof cloudDoc !== 'object') return;
    if (['all', 'internal', 'provincial', 'national'].includes(cloudDoc.activeLevel)) {
      state.activeLevel = cloudDoc.activeLevel;
    }
    if (cloudDoc.checklistStatus && typeof cloudDoc.checklistStatus === 'object') {
      state.checklistStatus = { ...cloudDoc.checklistStatus };
    }
    if (cloudDoc.checklistNotes && typeof cloudDoc.checklistNotes === 'object') {
      state.checklistNotes = { ...cloudDoc.checklistNotes };
    }
    if (Array.isArray(cloudDoc.weakQuestionIds)) {
      state.weakQuestionIds = cloudDoc.weakQuestionIds.slice(0, 80);
    }
    if (Array.isArray(cloudDoc.bookmarkedPolicyIds)) {
      state.bookmarkedPolicyIds = cloudDoc.bookmarkedPolicyIds.slice(0, 120);
    }
    if (cloudDoc.simStats && typeof cloudDoc.simStats === 'object') {
      state.simStats = {
        answered: Number(cloudDoc.simStats.answered) || 0,
        correct: Number(cloudDoc.simStats.correct) || 0,
        streak: Number(cloudDoc.simStats.streak) || 0,
        aiSessions: Number(cloudDoc.simStats.aiSessions) || 0
      };
    }
    if (typeof cloudDoc.lastAuditDate === 'string') {
      state.lastAuditDate = cloudDoc.lastAuditDate;
    }
    persistState(false);
    render();
  }

  function applyCloudCustomPolicies(list) {
    if (!Array.isArray(list)) return;
    customPolicies = list.map((cp) => ({
      id: cp.policyId || cp.id,
      policyId: cp.policyId || cp.id,
      code: cp.code || 'HOSP-CUSTOM',
      titleFa: cp.titleFa || '',
      axisId: cp.axisId || 'management_leadership',
      levels: Array.isArray(cp.levels) && cp.levels.length ? cp.levels : ['internal'],
      keywords: Array.isArray(cp.keywords) ? cp.keywords : [],
      oneLiner: cp.oneLiner || '',
      threeActions: Array.isArray(cp.threeActions) ? cp.threeActions : [],
      evidenceChecked: cp.evidenceChecked || '',
      fullProtocol: cp.fullProtocol || '',
      isCustom: true
    }));
    persistCustomPolicies(false);
    render();
  }

  function getCloudPayload() {
    const r = computeReadiness('all');
    return {
      activeLevel: state.activeLevel || 'all',
      checklistStatus: state.checklistStatus || {},
      checklistNotes: state.checklistNotes || {},
      weakQuestionIds: (state.weakQuestionIds || []).slice(0, 80),
      bookmarkedPolicyIds: (state.bookmarkedPolicyIds || []).slice(0, 120),
      simStats: {
        answered: Number(state.simStats.answered) || 0,
        correct: Number(state.simStats.correct) || 0,
        streak: Number(state.simStats.streak) || 0,
        aiSessions: Number(state.simStats.aiSessions) || 0
      },
      lastAuditDate: state.lastAuditDate || '',
      readinessPct: r.pct
    };
  }

  function openTab(modId) {
    ensureTabContainer();
    if (modId && ['policies', 'guides', 'simulator', 'checklist'].includes(modId)) {
      state.activeModule = modId;
    }
    render();
    if (typeof window.switchTab === 'function') {
      window.switchTab('accreditation');
    }
  }

  function init() {
    ensureTabContainer();
    ensureModalAndPrintSheet();
    render();

    document.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') closePolicyModal();
    });

    window.V44Accreditation = {
      version: '44.0',
      openTab,
      render,
      getSummary,
      getCloudPayload,
      getCustomPolicies: () => [...customPolicies],
      applyCloudState,
      applyCloudCustomPolicies,
      printAuditReport
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 10));
  } else {
    setTimeout(init, 10);
  }
})();

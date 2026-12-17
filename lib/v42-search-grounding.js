/* ============================================================================
 * Cardiac Nursing System v42 — Native Google Search Grounding UI Controller
 * - Uses server-side Gemini 4 Hydrogen + googleSearch tool (/api/gemini/search-grounding)
 * - Shared Collapsible Sources Drawer (closed by default, clickable external links)
 * - Active across all 4 clinical touchpoints:
 *   1) Clinical Gemini Chatbot (#tab-chat)
 *   2) Lab / ECG / ABG Smart Interpreter (#tab-interpret)
 *   3) Cardiac Drugs & Y-Site Safety (#tab-drugs)
 *   4) Global Search Command Palette (#v39CmdModal)
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  if (!Core) return;
  const esc = Core.escHtml;

  const DEFAULT_PROXY_URL = 'https://nursing-management.onrender.com';
  const IS_SELF_HOSTED = (
    location.protocol === 'http:' ||
    (location.protocol === 'https:' && Boolean(location.port) && /^(localhost|127\.0\.0\.1)$/i.test(location.hostname)) ||
    /\.run\.app$|\.onrender\.com$/i.test(location.hostname)
  );

  const LS = {
    CFG: 'CARDIAC_INTERPRET_CFG_V23',
    LAST_INTERP_SOURCES: 'V42_LAST_INTERP_SOURCES'
  };

  function lsGet(k, fallback) {
    try { return Core.safeJsonParse(localStorage.getItem(k), fallback); } catch (e) { return fallback; }
  }

  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }

  function copyStr(text, okMsg) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => toast(okMsg || 'کپی شد')).catch(() => {});
    }
  }

  function getApiInfo() {
    const cfg = lsGet(LS.CFG, {}) || {};
    let customUrl = String(cfg.webhookUrl || cfg.serverUrl || '').trim().replace(/\/webhook\/.*$/i, '').replace(/\/+$/, '');
    if (/nursing-shifts-manager|api\.render\.com\/deploy/i.test(customUrl)) customUrl = '';
    const base = IS_SELF_HOSTED ? '' : (customUrl || DEFAULT_PROXY_URL);
    const headers = { 'Content-Type': 'application/json' };
    const rawKeys = [cfg.geminiKey, ...(Array.isArray(cfg.geminiKeys) ? cfg.geminiKeys : [])]
      .map((k) => String(k || '').trim()).filter(Boolean);
    return {
      base,
      headers,
      clientGeminiKeys: rawKeys,
      clientParallelKey: String(cfg.parallelKey || '').trim(),
      clientExaKey: String(cfg.exaKey || '').trim(),
      clientNcbiKey: String(cfg.ncbiKey || '').trim(),
      clientSerperKey: String(cfg.serperKey || '').trim(),
      clientTavilyKey: String(cfg.tavilyKey || '').trim()
    };
  }

  function getActiveSpecialtyMeta() {
    if (window.V46Specialties && typeof window.V46Specialties.getAiSpecialtyPayload === 'function') {
      return window.V46Specialties.getAiSpecialtyPayload();
    }
    return { specialtyId: 'cardio', specialtyNameFa: 'قلب و آنژیوگرافی', specialtyContext: '' };
  }

  function formatSafeMd(raw) {
    const safe = esc(raw || '');
    return safe
      .replace(/^###\s+(.+)$/gm, '<div class="v40-md-h">$1</div>')
      .replace(/^##\s+(.+)$/gm, '<div class="v40-md-h">$1</div>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/^\s*[\*\-]\s+/gm, '• ')
      .replace(/\n/g, '<br>');
  }

  function sanitizeSources(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set();
    const out = [];
    for (const s of list) {
      const url = String(s?.url || s?.uri || s?.link || '').trim();
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      let domain = String(s?.domain || '').trim();
      if (!domain) {
        try { domain = new URL(url).hostname.replace(/^www\./i, ''); } catch (e) {}
      }
      out.push({
        title: String(s?.title || domain || 'منبع معتبر پزشکی').trim(),
        url,
        domain,
        provider: String(s?.provider || '').trim()
      });
    }
    return out;
  }

  const GOOGLE_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>';

  // --------------------------------------------------------------------------
  // 1. Shared Collapsible Sources Drawer Component (Closed by default!)
  // --------------------------------------------------------------------------
  function renderSourcesDrawerHtml(rawSources, rawQueries, opts) {
    const sources = sanitizeSources(rawSources);
    const queries = Array.isArray(rawQueries) ? rawQueries.filter(Boolean).slice(0, 5) : [];
    if (!sources.length && !queries.length) return '';

    const drawerId = 'v42src_' + Math.random().toString(36).slice(2, 9);
    const label = (opts && opts.label) || 'منابع تاییدشده جستجوی زنده پزشکی';
    const countBadge = sources.length ? (sources.length + ' منبع') : 'تایید زنده';

    const itemsHtml = sources.map((s) => (
      '<a class="v42-source-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">'
      + '<span class="v42-source-title">' + esc(s.title) + '</span>'
      + '<span class="v42-source-domain">' + esc(s.provider ? (s.provider + (s.domain ? ' · ' + s.domain : '')) : (s.domain || '')) + '</span>'
      + '</a>'
    )).join('');

    const queriesHtml = queries.length
      ? '<div class="v42-sources-queries">' + queries.map((q) => '<span class="v42-query-tag">' + esc(q) + '</span>').join('') + '</div>'
      : '<span></span>';

    const copyPayload = sources.map((s, i) => (i + 1) + '. ' + s.title + ' — ' + s.url).join('\n');

    return '<details class="v42-sources-drawer" id="' + drawerId + '">'
      + '<summary class="v42-sources-summary">'
      + '  <span class="v42-sources-sum-left">'
      + '    <span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span>'
      + '    <span>' + esc(label) + '</span>'
      + '    <span class="v42-sources-count">' + esc(countBadge) + '</span>'
      + '  </span>'
      + '  <span class="v42-sources-chev" aria-hidden="true">▾</span>'
      + '</summary>'
      + '<div class="v42-sources-body">'
      + (itemsHtml ? '<div class="v42-sources-list">' + itemsHtml + '</div>' : '<div style="margin-top:8px;font-size:12px;color:var(--v41-muted);">پاسخ با جستجوی زنده گوگل بررسی شد.</div>')
      + '<div class="v42-sources-foot">'
      + queriesHtml
      + (copyPayload ? '<button type="button" class="v42-copy-src-btn" data-v42-copy-src="' + esc(copyPayload) + '">کپی منابع</button>' : '')
      + '</div>'
      + '</div>'
      + '</details>';
  }

  function bindCopyButtons(root) {
    if (!root) return;
    root.querySelectorAll('[data-v42-copy-src]').forEach((btn) => {
      if (btn.dataset.v42Bound) return;
      btn.dataset.v42Bound = '1';
      btn.onclick = (e) => {
        e.stopPropagation();
        copyStr(btn.getAttribute('data-v42-copy-src') || '', 'منابع معتبر کپی شدند');
      };
    });
  }

  // --------------------------------------------------------------------------
  // 2. Unified API Client for /api/gemini/search-grounding
  // --------------------------------------------------------------------------
  async function queryGrounding({ query, scope = 'global', context = '', providerFilter = 'all' }) {
    const cleanQ = String(query || '').trim();
    if (!cleanQ) throw new Error('لطفاً عبارت جستجو را وارد کنید.');
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('ai_live_search')) {
        throw new Error('سهمیه ۲ بار تست رایگان جستجوی زنده پزشکی تکمیل شده است — برای استفاده نامحدود نسخه پرو را فعال کنید.');
      }
    }
    const info = getApiInfo();
    const headers = Object.assign({}, info.headers);
    const cloud = window.V42Cloud;
    const user = cloud && typeof cloud.getFirebaseContext === 'function'
      ? cloud.getFirebaseContext().user
      : null;
    if (user && typeof user.getIdToken === 'function') {
      headers.Authorization = 'Bearer ' + await user.getIdToken();
    }
    const spMeta = getActiveSpecialtyMeta();
    const resp = await fetch(info.base + '/api/gemini/search-grounding', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        query: cleanQ,
        scope,
        providerFilter,
        context: String(context || '').slice(0, 1200),
        specialtyId: spMeta.specialtyId,
        specialtyContext: spMeta.specialtyContext,
        clientGeminiKeys: info.clientGeminiKeys,
        clientParallelKey: info.clientParallelKey,
        clientExaKey: info.clientExaKey,
        clientNcbiKey: info.clientNcbiKey,
        clientSerperKey: info.clientSerperKey,
        clientTavilyKey: info.clientTavilyKey
      })
    });
    const parsed = await resp.json().catch(() => ({}));
    if (!resp.ok || parsed.error) {
      throw new Error(parsed.error || ('خطای سرور (HTTP ' + resp.status + ')'));
    }
    return {
      answer: String(parsed.answer || '').trim(),
      sources: sanitizeSources(parsed.sources),
      queries: Array.isArray(parsed.queries) ? parsed.queries : [],
      model: parsed.model || 'gemini-4-hydrogen',
      via: parsed.via || 'Gemini (gemini-4-hydrogen) + Live Search'
    };
  }

  function renderGroundedResultInto(container, res, opts) {
    if (!container) return;
    const drawerHtml = renderSourcesDrawerHtml(res.sources, res.queries, opts);
    container.innerHTML = '<div class="v42-answer-box">'
      + '<div>' + formatSafeMd(res.answer) + '</div>'
      + drawerHtml
      + '<div class="v42-answer-meta">'
      + '  <span>' + esc(res.via || 'Gemini + Google Search') + '</span>'
      + '  <button type="button" class="v42-copy-src-btn" data-v42-copy-ans="1">کپی پاسخ</button>'
      + '</div>'
      + '</div>';
    bindCopyButtons(container);
    const copyAnsBtn = container.querySelector('[data-v42-copy-ans]');
    if (copyAnsBtn) {
      copyAnsBtn.onclick = () => copyStr(res.answer, 'پاسخ بالینی کپی شد');
    }
  }

  // --------------------------------------------------------------------------
  // 3. Touchpoint 1: Clinical Gemini Chatbot (#tab-chat)
  // --------------------------------------------------------------------------
  function enhanceChatbotGrounding() {
    const cb = document.getElementById('v40ChatLiveSearch');
    if (cb && !cb.dataset.v42Init) {
      cb.dataset.v42Init = '1';
      cb.checked = true;
      const lbl = cb.closest('label');
      if (lbl) {
        const sp = getActiveSpecialtyMeta();
        const txt = ' جستجوی زنده گوگل (Gemini 4 · ' + (sp.specialtyId === 'cardio' ? 'AHA/ESC' : sp.specialtyNameFa) + ')';
        Array.from(lbl.childNodes).forEach((n) => {
          if (n.nodeType === 3 && n.textContent.trim()) n.textContent = txt;
        });
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. Touchpoint 2: Lab / ECG / ABG Smart Interpreter (#tab-interpret)
  // --------------------------------------------------------------------------
  function mountInterpretGrounding() {
    const tab = document.getElementById('tab-interpret');
    if (!tab || document.getElementById('v42InterpretGroundingCard')) return;

    const liveSearchCb = document.getElementById('int_use_serper') || document.getElementById('intUseLiveSearch') || document.getElementById('interpLiveSearch');
    if (liveSearchCb && !liveSearchCb.dataset.v42Init) {
      liveSearchCb.dataset.v42Init = '1';
      liveSearchCb.checked = true;
    }

    const spMeta = getActiveSpecialtyMeta();
    const card = document.createElement('section');
    card.id = 'v42InterpretGroundingCard';
    card.className = 'v42-grounding-card';
    card.innerHTML = ''
      + '<div class="v42-grounding-head">'
      + '  <h3 class="v42-grounding-title"><span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span><span id="v42InterpTitleSpan">استناد زنده به گایدلاین‌های بالینی (' + esc(spMeta.specialtyNameFa) + ')</span></h3>'
      + '  <span class="v42-grounding-sub">تفسیر مستند با Parallel AI + Exa + NCBI PubMed + Serper / Google</span>'
      + '</div>'
      + '<div class="v42-search-row">'
      + '  <input type="text" id="v42InterpQuery" placeholder="مثلاً: گایدلاین جدید مدیریت هایپرکالمی، اسیدوز متابولیک یا تروپونین بالا...">'
      + '  <button type="button" class="v42-search-btn" id="v42InterpAskBtn">استعلام شواهد</button>'
      + '</div>'
      + '<div class="v42-chip-row">'
      + '  <button type="button" class="v42-chip" data-v42-iq="آخرین گایدلاین ESC برای تفسیر و مدیریت Acute STEMI و زمان Door-to-Balloon">گایدلاین STEMI</button>'
      + '  <button type="button" class="v42-chip" data-v42-iq="پروتکل فوری پرستاری هایپرکالمی شدید با تغییرات ECG موج T بلند">پروتکل هایپرکالمی</button>'
      + '  <button type="button" class="v42-chip" data-v42-iq="معیارهای جدید ارزیابی تروپونین حساسیت بالا hs-cTnI در NSTEMI">الگوریتم hs-Troponin</button>'
      + '  <button type="button" class="v42-chip" id="v42InterpPubmedBtn">مقالات PubMed (NCBI)</button>'
      + '  <button type="button" class="v42-chip" id="v42InterpFromResultBtn">جستجوی گایدلاین برای آخرین تفسیر همین صفحه</button>'
      + '</div>'
      + '<div id="v42InterpResultHost"></div>';

    tab.insertBefore(card, tab.firstChild);

    const inp = document.getElementById('v42InterpQuery');
    const btn = document.getElementById('v42InterpAskBtn');
    const host = document.getElementById('v42InterpResultHost');

    async function runInterpretGrounding(q, extraCtx, providerFilter) {
      const query = String(q || inp.value || '').trim();
      if (!query) { toast('لطفاً موضوع یا یافته آزمایش/تصویربرداری را وارد کنید'); return; }
      btn.disabled = true;
      host.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال جستجوی زنده در Parallel / Exa / NCBI PubMed و بررسی گایدلاین‌های بالینی...</div>';
      try {
        const res = await queryGrounding({ query, scope: 'guideline', context: extraCtx || '', providerFilter: providerFilter || 'all' });
        renderGroundedResultInto(host, res, { label: providerFilter === 'pubmed' ? 'مقالات تاییدشده NCBI PubMed' : 'منابع گایدلاین و مقالات زنده پزشکی' });
      } catch (err) {
        host.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc(err.message || 'خطا در جستجوی زنده') + '</div>';
      } finally {
        btn.disabled = false;
      }
    }

    btn.onclick = () => runInterpretGrounding(inp.value);
    const pmBtn = document.getElementById('v42InterpPubmedBtn');
    if (pmBtn) {
      pmBtn.onclick = () => {
        const q = String(inp.value || document.getElementById('int_report_text')?.value || '').trim() || ('آخرین شواهد PubMed در ' + getActiveSpecialtyMeta().specialtyNameFa);
        inp.value = q;
        runInterpretGrounding(q, '', 'pubmed');
      };
    }
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runInterpretGrounding(inp.value); } });
    card.querySelectorAll('[data-v42-iq]').forEach((c) => {
      c.onclick = () => { inp.value = c.getAttribute('data-v42-iq'); runInterpretGrounding(inp.value); };
    });

    const fromResBtn = document.getElementById('v42InterpFromResultBtn');
    if (fromResBtn) {
      fromResBtn.onclick = () => {
        const candidates = [
          document.getElementById('intAiResultBox'),
          document.getElementById('intLabResultBox'),
          document.getElementById('intRadResultBox'),
          document.getElementById('v40AbgOut'),
          tab.querySelector('.int-result-box.show, .interp-result')
        ];
        let txt = '';
        for (const el of candidates) {
          if (!el) continue;
          const t = String(el.textContent || '').trim();
          if (t) { txt = t; break; }
        }
        const fallbackTxt = (document.getElementById('int_report_text')?.value || '').trim();
        const combined = txt || fallbackTxt;
        if (!combined) {
          toast('ابتدا یک تفسیر آزمایش/ریپورت انجام دهید یا متنی در کادر ریپورت وارد کنید');
          return;
        }
        const sp = getActiveSpecialtyMeta();
        const q = 'آخرین گایدلاین بالینی و اقدامات اولویت‌دار پرستاری بخش ' + sp.specialtyNameFa + ' برای این نتیجه چیست؟';
        inp.value = q;
        runInterpretGrounding(q, combined.slice(0, 1100));
      };
    }

    if (window.V46Specialties && typeof window.V46Specialties.onChange === 'function') {
      window.V46Specialties.onChange(() => {
        const sp = getActiveSpecialtyMeta();
        const t = document.getElementById('v42InterpTitleSpan');
        if (t) t.textContent = 'استناد زنده به گایدلاین‌های بالینی (' + sp.specialtyNameFa + ')';
      });
    }

    // Upgrade legacy interpret sources box if populated (rAF-coalesced)
    const legacySrc = document.getElementById('intSourcesBox');
    if (legacySrc && !legacySrc.dataset.v42Observed) {
      legacySrc.dataset.v42Observed = '1';
      let moRaf = 0;
      const mo = new MutationObserver(() => {
        if (moRaf) return;
        moRaf = requestAnimationFrame(() => {
          moRaf = 0;
          const links = Array.from(legacySrc.querySelectorAll('a[href]')).map((a) => ({
            title: a.textContent.trim(),
            url: a.getAttribute('href')
          }));
          if (links.length && !legacySrc.querySelector('.v42-sources-drawer')) {
            legacySrc.innerHTML = renderSourcesDrawerHtml(links, [], { label: 'منابع زنده تفسیر پاراکلینیک' });
            bindCopyButtons(legacySrc);
          }
        });
      });
      mo.observe(legacySrc, { childList: true });
    }
  }

  // --------------------------------------------------------------------------
  // 5. Touchpoint 3: Cardiac Drugs & Y-Site Grounding (#tab-meds)
  // --------------------------------------------------------------------------
  function mountDrugGrounding() {
    const tab = document.getElementById('tab-meds') || document.getElementById('tab-drugs');
    if (!tab) return;

    const ensureCard = () => {
      if (document.getElementById('v42DrugGroundingCard')) return;
      const card = document.createElement('section');
      card.id = 'v42DrugGroundingCard';
      card.className = 'v42-grounding-card';
      card.innerHTML = ''
        + '<div class="v42-grounding-head">'
        + '  <h3 class="v42-grounding-title"><span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span><span>استعلام زنده دارویی، تداخل Y-Site و مقالات PubMed</span></h3>'
        + '  <span class="v42-grounding-sub">بررسی شواهد روز داروشناسی با Parallel AI + Exa + NCBI PubMed + Google</span>'
        + '</div>'
        + '<div class="v42-search-row">'
        + '  <input type="text" id="v42DrugQuery" placeholder="نام دارو، ترکیب Y-Site یا شرایط کلیوی بیمار (مثلاً آمیودارون + هپارین)...">'
        + '  <button type="button" class="v42-search-btn" id="v42DrugAskBtn">استعلام زنده</button>'
        + '</div>'
        + '<div class="v42-chip-row">'
        + '  <button type="button" class="v42-chip" data-v42-dq="سازگاری Y-Site تزریق هم‌زمان آمیودارون و هپارین یا فوروزماید در CCU">تداخل Y-Site آمیودارون</button>'
        + '  <button type="button" class="v42-chip" data-v42-dq="تنظیم دوز انوکساپارین (Clexane) در CrCl کمتر از 30 در بیماران ACS">دوز انوکساپارین در CrCl&lt;30</button>'
        + '  <button type="button" class="v42-chip" data-v42-dq="پروتکل انفوزیون نیتروگلیسیرین و پایش فشارخون در ادم حاد ریه قلبی">پروتکل TNG در ادم ریه</button>'
        + '  <button type="button" class="v42-chip" data-v42-dq="خطر طولانی شدن QTc با ترکیب آمیودارون، اندانسترون و لووفلوکساسین">هشدار QTc داروها</button>'
        + '  <button type="button" class="v42-chip" id="v42DrugPubmedBtn">مقالات دارویی PubMed</button>'
        + '</div>'
        + '<div id="v42DrugResultHost"></div>';

      tab.insertBefore(card, tab.firstChild);

      const inp = document.getElementById('v42DrugQuery');
      const btn = document.getElementById('v42DrugAskBtn');
      const host = document.getElementById('v42DrugResultHost');

      async function runDrugQuery(q, providerFilter) {
        const query = String(q || inp.value || '').trim();
        if (!query) { toast('لطفاً نام دارو یا تداخل مورد نظر را بنویسید'); return; }
        btn.disabled = true;
        host.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال استعلام زنده دارویی از Parallel / Exa / NCBI PubMed...</div>';
        try {
          const res = await queryGrounding({ query, scope: 'drug', providerFilter: providerFilter || 'all' });
          renderGroundedResultInto(host, res, { label: providerFilter === 'pubmed' ? 'مقالات دارویی NCBI PubMed' : 'منابع دارویی تاییدشده زنده' });
        } catch (err) {
          host.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc(err.message || 'خطا در استعلام دارویی') + '</div>';
        } finally {
          btn.disabled = false;
        }
      }

      btn.onclick = () => runDrugQuery(inp.value);
      const drugPmBtn = document.getElementById('v42DrugPubmedBtn');
      if (drugPmBtn) {
        drugPmBtn.onclick = () => {
          const q = String(inp.value || '').trim() || 'amiodarone heparin Y-site compatibility nursing';
          inp.value = q;
          runDrugQuery(q, 'pubmed');
        };
      }
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runDrugQuery(inp.value); } });
      card.querySelectorAll('[data-v42-dq]').forEach((c) => {
        c.onclick = () => { inp.value = c.getAttribute('data-v42-dq'); runDrugQuery(inp.value); };
      });
    };

    ensureCard();
    if (!tab.dataset.v42Observed) {
      tab.dataset.v42Observed = '1';
      const mo = new MutationObserver(() => {
        if (!document.getElementById('v42DrugGroundingCard')) ensureCard();
      });
      mo.observe(tab, { childList: true });
    }
  }

  // --------------------------------------------------------------------------
  // 6. Touchpoint 4: Global Search Command Palette (#v39CmdBackdrop)
  // --------------------------------------------------------------------------
  function hookCommandPalette() {
    const bindIntoModal = () => {
      const modal = document.getElementById('v39CmdBackdrop') || document.getElementById('v39CmdModal');
      const inp = document.getElementById('v39CmdInput');
      const results = document.getElementById('v39CmdResults');
      if (!modal || !inp || !results || document.getElementById('v42CmdGoogleBox')) return;

      const getDefaultGoogleLbl = () => {
        const sid = window.V46Specialties && typeof window.V46Specialties.getActiveId === 'function'
          ? window.V46Specialties.getActiveId()
          : 'cardio';
        return sid === 'cardio'
          ? 'پرسش سریع پزشکی از جستجوی زنده گوگل (AHA/ESC)'
          : 'پرسش سریع بالینی از جستجوی زنده گوگل (گایدلاین‌های معتبر)';
      };

      const box = document.createElement('div');
      box.id = 'v42CmdGoogleBox';
      box.innerHTML = '<button type="button" class="v42-cmd-google-trigger" id="v42CmdGoogleBtn">'
        + '<span style="display:inline-flex;align-items:center;gap:8px;"><span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span><span id="v42CmdGoogleLbl">' + getDefaultGoogleLbl() + '</span></span>'
        + '<span style="font-size:12px;color:#38bdf8;">جستجو ↵</span>'
        + '</button>'
        + '<div id="v42CmdGoogleResult"></div>';
      results.parentNode.insertBefore(box, results.nextSibling);

      const gBtn = document.getElementById('v42CmdGoogleBtn');
      const gLbl = document.getElementById('v42CmdGoogleLbl');
      const gRes = document.getElementById('v42CmdGoogleResult');

      inp.addEventListener('input', () => {
        const q = inp.value.trim();
        gLbl.textContent = q
          ? ('پرسش زنده از گوگل درباره: «' + q.slice(0, 42) + '»')
          : getDefaultGoogleLbl();
      });
      if (window.V46Specialties && typeof window.V46Specialties.onChange === 'function') {
        window.V46Specialties.onChange(() => {
          if (!inp.value.trim()) gLbl.textContent = getDefaultGoogleLbl();
        });
      }

      gBtn.onclick = async () => {
        const q = inp.value.trim();
        if (!q) {
          toast('ابتدا عبارت پزشکی را در کادر جستجو تایپ کنید');
          inp.focus();
          return;
        }
        gBtn.disabled = true;
        gRes.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال جستجوی زنده گوگل و استخراج منابع معتبر بالینی...</div>';
        try {
          const res = await queryGrounding({ query: q, scope: 'global' });
          renderGroundedResultInto(gRes, res, { label: 'منابع تاییدشده گوگل' });
        } catch (err) {
          gRes.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc(err.message || 'خطا در جستجوی گوگل') + '</div>';
        } finally {
          gBtn.disabled = false;
        }
      };
    };

    bindIntoModal();
    if (!document.getElementById('v42CmdGoogleBox')) {
      // Observe body only until v39CmdBackdrop mounts, then disconnect immediately to avoid perpetual overhead
      const bodyObs = new MutationObserver(() => {
        if (document.getElementById('v39CmdBackdrop') || document.getElementById('v39CmdModal')) {
          bindIntoModal();
          if (document.getElementById('v42CmdGoogleBox')) bodyObs.disconnect();
        }
      });
      bodyObs.observe(document.body, { childList: true });
    }
  }

  function init() {
    enhanceChatbotGrounding();
    mountInterpretGrounding();
    mountDrugGrounding();
    hookCommandPalette();

    // Re-check after late v40 mounts
    setTimeout(() => {
      enhanceChatbotGrounding();
      mountInterpretGrounding();
      mountDrugGrounding();
    }, 450);

    window.V42Search = {
      queryGrounding,
      renderSourcesDrawerHtml,
      bindCopyButtons,
      renderGroundedResultInto,
      sanitizeSources
    };
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(init, 60));
  } else {
    setTimeout(init, 60);
  }
})();

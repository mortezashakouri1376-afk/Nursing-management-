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
    const customUrl = String(cfg.serverUrl || '').trim().replace(/\/+$/, '');
    const base = IS_SELF_HOSTED ? '' : (customUrl || DEFAULT_PROXY_URL);
    const headers = { 'Content-Type': 'application/json' };
    if (cfg.serverSecret) headers['x-app-secret'] = cfg.serverSecret;
    const rawKeys = [cfg.geminiKey, ...(Array.isArray(cfg.geminiKeys) ? cfg.geminiKeys : [])]
      .map((k) => String(k || '').trim()).filter(Boolean);
    return { base, headers, clientGeminiKeys: rawKeys };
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
      const url = String(s?.url || s?.uri || '').trim();
      if (!url || !/^https?:\/\//i.test(url) || seen.has(url)) continue;
      seen.add(url);
      let domain = String(s?.domain || '').trim();
      if (!domain) {
        try { domain = new URL(url).hostname.replace(/^www\./i, ''); } catch (e) {}
      }
      out.push({
        title: String(s?.title || domain || 'منبع معتبر پزشکی').trim(),
        url,
        domain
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
    const label = (opts && opts.label) || 'منابع تاییدشده جستجوی گوگل';
    const countBadge = sources.length ? (sources.length + ' منبع') : 'تایید گوگل';

    const itemsHtml = sources.map((s) => (
      '<a class="v42-source-link" href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">'
      + '<span class="v42-source-title">' + esc(s.title) + '</span>'
      + (s.domain ? '<span class="v42-source-domain">' + esc(s.domain) + '</span>' : '')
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
  async function queryGrounding({ query, scope = 'global', context = '' }) {
    const cleanQ = String(query || '').trim();
    if (!cleanQ) throw new Error('لطفاً عبارت جستجو را وارد کنید.');
    const info = getApiInfo();
    const resp = await fetch(info.base + '/api/gemini/search-grounding', {
      method: 'POST',
      headers: info.headers,
      body: JSON.stringify({
        query: cleanQ,
        scope,
        context: String(context || '').slice(0, 1200),
        clientGeminiKeys: info.clientGeminiKeys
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
      via: parsed.via || 'Gemini (gemini-4-hydrogen) + Google Search'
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
      cb.checked = true; // Enable Google Search Grounding by default for up-to-date guidelines
      const lbl = cb.closest('label');
      if (lbl) {
        const span = lbl.querySelector('span') || lbl;
        if (span !== lbl) span.textContent = 'استناد به جستجوی زنده گوگل (AHA/ESC)';
        else {
          Array.from(lbl.childNodes).forEach((n) => {
            if (n.nodeType === 3 && n.textContent.trim()) {
              n.textContent = ' استناد به جستجوی زنده گوگل (AHA/ESC)';
            }
          });
        }
      }
    }
  }

  // --------------------------------------------------------------------------
  // 4. Touchpoint 2: Lab / ECG / ABG Smart Interpreter (#tab-interpret)
  // --------------------------------------------------------------------------
  function mountInterpretGrounding() {
    const tab = document.getElementById('tab-interpret');
    if (!tab || document.getElementById('v42InterpretGroundingCard')) return;

    // Default live search toggle in interpret tab ON if present
    const liveSearchCb = document.getElementById('intUseLiveSearch') || document.getElementById('interpLiveSearch');
    if (liveSearchCb && !liveSearchCb.dataset.v42Init) {
      liveSearchCb.dataset.v42Init = '1';
      liveSearchCb.checked = true;
    }

    const card = document.createElement('section');
    card.id = 'v42InterpretGroundingCard';
    card.className = 'v42-grounding-card';
    card.innerHTML = ''
      + '<div class="v42-grounding-head">'
      + '  <h3 class="v42-grounding-title"><span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span><span>استناد زنده به گایدلاین‌های AHA/ESC (جستجوی گوگل)</span></h3>'
      + '  <span class="v42-grounding-sub">تفسیر مستند آزمایش، ECG و ABG با جستجوی زنده گوگل</span>'
      + '</div>'
      + '<div class="v42-search-row">'
      + '  <input type="text" id="v42InterpQuery" placeholder="مثلاً: گایدلاین جدید AHA برای مدیریت STEMI تحتانی یا هایپرکالمی K=6.4...">'
      + '  <button type="button" class="v42-search-btn" id="v42InterpAskBtn">استعلام گایدلاین</button>'
      + '</div>'
      + '<div class="v42-chip-row">'
      + '  <button type="button" class="v42-chip" data-v42-iq="آخرین گایدلاین ESC برای تفسیر و مدیریت Acute STEMI و زمان Door-to-Balloon">گایدلاین STEMI</button>'
      + '  <button type="button" class="v42-chip" data-v42-iq="پروتکل فوری پرستاری هایپرکالمی شدید با تغییرات ECG موج T بلند">پروتکل هایپرکالمی</button>'
      + '  <button type="button" class="v42-chip" data-v42-iq="معیارهای جدید ارزیابی تروپونین حساسیت بالا hs-cTnI در NSTEMI">الگوریتم hs-Troponin</button>'
      + '  <button type="button" class="v42-chip" id="v42InterpFromResultBtn">جستجوی گایدلاین برای آخرین تفسیر همین صفحه</button>'
      + '</div>'
      + '<div id="v42InterpResultHost"></div>';

    tab.insertBefore(card, tab.firstChild);

    const inp = document.getElementById('v42InterpQuery');
    const btn = document.getElementById('v42InterpAskBtn');
    const host = document.getElementById('v42InterpResultHost');

    async function runInterpretGrounding(q, extraCtx) {
      const query = String(q || inp.value || '').trim();
      if (!query) { toast('لطفاً موضوع یا یافته آزمایش/ECG را وارد کنید'); return; }
      btn.disabled = true;
      host.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال جستجوی زنده گوگل و بررسی آخرین گایدلاین‌های AHA/ESC...</div>';
      try {
        const res = await queryGrounding({ query, scope: 'guideline', context: extraCtx || '' });
        renderGroundedResultInto(host, res, { label: 'منابع گایدلاین تاییدشده گوگل' });
      } catch (err) {
        host.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc(err.message || 'خطا در جستجوی گوگل') + '</div>';
      } finally {
        btn.disabled = false;
      }
    }

    btn.onclick = () => runInterpretGrounding(inp.value);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); runInterpretGrounding(inp.value); } });
    card.querySelectorAll('[data-v42-iq]').forEach((c) => {
      c.onclick = () => { inp.value = c.getAttribute('data-v42-iq'); runInterpretGrounding(inp.value); };
    });

    const fromResBtn = document.getElementById('v42InterpFromResultBtn');
    if (fromResBtn) {
      fromResBtn.onclick = () => {
        const resEl = document.getElementById('intResultText') || document.getElementById('intOutput') || tab.querySelector('.interp-result, #v40AbgOut');
        const txt = resEl ? String(resEl.textContent || '').trim() : '';
        if (!txt) {
          toast('ابتدا یک تفسیر آزمایش یا ABG انجام دهید یا موضوعی در کادر بالا بنویسید');
          return;
        }
        runInterpretGrounding('آخرین گایدلاین AHA/ESC و اقدامات اولویت‌دار پرستاری برای این نتیجه پاراکلینیک چیست؟', txt.slice(0, 1100));
      };
    }

    // Also upgrade legacy interpret sources box if populated by /webhook/interpret
    const legacySrc = document.getElementById('intSourcesBox');
    if (legacySrc && !legacySrc.dataset.v42Observed) {
      legacySrc.dataset.v42Observed = '1';
      const mo = new MutationObserver(() => {
        const links = Array.from(legacySrc.querySelectorAll('a[href]')).map((a) => ({
          title: a.textContent.trim(),
          url: a.getAttribute('href')
        }));
        if (links.length && !legacySrc.querySelector('.v42-sources-drawer')) {
          legacySrc.innerHTML = renderSourcesDrawerHtml(links, [], { label: 'منابع زنده تفسیر پاراکلینیک' });
          bindCopyButtons(legacySrc);
        }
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
        + '  <h3 class="v42-grounding-title"><span class="v42-g-badge" aria-hidden="true">' + GOOGLE_SVG + '</span><span>استعلام زنده دارویی، تداخل Y-Site و دوزهای جدید (گوگل)</span></h3>'
        + '  <span class="v42-grounding-sub">بررسی شواهد روز داروشناسی قلب با جستجوی زنده گوگل</span>'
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
        + '</div>'
        + '<div id="v42DrugResultHost"></div>';

      tab.insertBefore(card, tab.firstChild);

      const inp = document.getElementById('v42DrugQuery');
      const btn = document.getElementById('v42DrugAskBtn');
      const host = document.getElementById('v42DrugResultHost');

      async function runDrugQuery(q) {
        const query = String(q || inp.value || '').trim();
        if (!query) { toast('لطفاً نام دارو یا تداخل مورد نظر را بنویسید'); return; }
        btn.disabled = true;
        host.innerHTML = '<div class="v42-answer-box" style="color:var(--v41-muted);">در حال استعلام زنده از گوگل برای جدیدترین هشدارها و گایدلاین‌های دارویی...</div>';
        try {
          const res = await queryGrounding({ query, scope: 'drug' });
          renderGroundedResultInto(host, res, { label: 'منابع دارویی تاییدشده گوگل' });
        } catch (err) {
          host.innerHTML = '<div class="v42-answer-box" style="border-color:rgba(239,68,68,0.45);color:#fca5a5;">' + esc(err.message || 'خطا در استعلام دارویی') + '</div>';
        } finally {
          btn.disabled = false;
        }
      }

      btn.onclick = () => runDrugQuery(inp.value);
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
    // v39CmdBackdrop is created on first open — observe body safely
    const bodyObs = new MutationObserver(() => {
      if (document.getElementById('v39CmdBackdrop') || document.getElementById('v39CmdModal')) bindIntoModal();
    });
    bodyObs.observe(document.body, { childList: true });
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

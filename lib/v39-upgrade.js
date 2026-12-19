/* ============================================================================
 * Cardiac Nursing System v39 — Revolutionary Clinical Command Hub & Bug-Fix Layer
 * Preserves 100% of existing 14 tabs & features while unifying CCU Command Center,
 * Global Search, Voice/Vision Auto-Fill Copilot, Drug Safety Shield, Offline QR
 * Shift Handover, SafeStorage + IndexedDB Auto-Snapshots, and SHA-256 PIN Lock.
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  if (!Core) return;

  const esc = Core.escHtml;
  const safeParse = Core.safeJsonParse;

  const LS_KEYS = {
    REPORTS: 'HEART_WARD_FINAL_DB_V2',
    DOCTORS: 'HEART_WARD_DOCTORS',
    HIS: 'HEART_WARD_HIS_CODES',
    STAFF: 'HEART_WARD_STAFF_CONTACTS',
    BEDS: 'V37_WARD_BEDS',
    RADAR: 'V37_SHIFT_RADAR',
    BLOOD: 'V37_BLOOD_GUARD',
    NEWS2: 'V37_NEWS2_TREND',
    LAB_HIST: 'V37_LAB_TREND_HIST',
    BS_LOG: 'V37_BS_LOG',
    PIN: 'V37_PRIVACY_PIN',
    DIM: 'V37_NIGHT_DIM',
    CFG: 'CARDIAC_INTERPRET_CFG_V23',
    INT_HIST: 'CARDIAC_INTERPRET_HISTORY_V23',
    CHARTS_LIB: 'CARDIAC_CONTINUOUS_REPORTS_LIB_V16',
    CHART_ACTIVE: 'CARDIAC_CONTINUOUS_REPORT_ACTIVE_V16',
    PROCS: 'CARDIAC_REPORT_PENDING_PROCS_V16',
    ATTACHED: 'CARDIAC_REPORT_ATTACHED_CALCS_V15',
    NURSE_PROF: 'CARDIAC_REPORT_NURSE_PROFILE_V16',
    SIG: 'CARDIAC_NURSE_SIGNATURE_IMG_V19',
    HW_PREFS: 'CARDIAC_REPORT_HW_PREFS_V18',
    CUSTOM_MEDS: 'HEART_WARD_DRUG_CUSTOM_V2',
    ERR_FEED: 'CARDIAC_ERROR_BRIDGE_FEED_V11',
    THEME: 'CARDIAC_APP_THEME_V12',
    CHAT_URL: 'CARDIAC_WARD_CHAT_URL_V13',
    PROC_CUSTOM: 'CARDIAC_PROC_CARE_CUSTOM_V34',
    PROC_STATE: 'CARDIAC_PROC_CARE_STATE_V34',
    QUICK_NOTES: 'NURSING_QUICKNOTES',
    REMINDERS: 'NURSING_REMINDERS'
  };

  // Safe localStorage helpers exposed globally
  function safeLSGet(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (raw === null || raw === undefined) return fallback;
      return safeParse(raw, fallback);
    } catch (e) {
      return fallback;
    }
  }

  function safeLSSet(key, val) {
    try {
      localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
      scheduleAutoSnapshot();
      return true;
    } catch (e) {
      toast('⚠️ حافظه دستگاه تقریباً پر است؛ توصیه می‌شود فایل پشتیبان بگیرید.');
      return false;
    }
  }

  window.safeLSGet = safeLSGet;
  window.safeLSSet = safeLSSet;

  // --------------------------------------------------------------------------
  // 1. Unified Non-Blocking Toast & Accessible Modal Dialogs (Zero alert/confirm)
  // --------------------------------------------------------------------------
  function ensureToastStack() {
    let stack = document.getElementById('v39ToastStack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'v39ToastStack';
      stack.className = 'v39-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function toast(msg, ms) {
    const text = String(msg == null ? '' : msg).trim();
    if (!text) return;
    const stack = ensureToastStack();
    if (/^بخش «.+» فعال شد$/.test(text)) {
      Array.from(stack.children).forEach((child) => {
        if (/^بخش «.+» فعال شد$/.test(child.textContent || '')) child.remove();
      });
    }
    const el = document.createElement('div');
    el.className = 'v39-toast-item';
    el.textContent = text;
    stack.appendChild(el);
    while (stack.children.length > 2) stack.removeChild(stack.firstChild);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.2s ease';
      setTimeout(() => { if (el.parentNode) el.parentNode.removeChild(el); }, 220);
    }, ms || 2600);
  }

  // Override blocking browser alert() across legacy code with non-blocking toast
  try {
    window._nativeAlert = window.alert;
    window.alert = function (msg) { toast(msg, 3800); };
  } catch (e) {}

  function ensureDialogHost() {
    let bd = document.getElementById('v39DialogBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v39DialogBackdrop';
      bd.className = 'v39-backdrop';
      bd.setAttribute('role', 'dialog');
      bd.setAttribute('aria-modal', 'true');
      bd.innerHTML = '<div class="v39-modal" id="v39DialogBox"></div>';
      bd.addEventListener('click', (e) => {
        if (e.target === bd) closeDialog();
      });
      document.body.appendChild(bd);
    }
    return bd;
  }

  let activeDialogCleanup = null;

  function closeDialog() {
    const bd = document.getElementById('v39DialogBackdrop');
    if (bd) bd.classList.remove('open');
    if (typeof activeDialogCleanup === 'function') {
      const fn = activeDialogCleanup;
      activeDialogCleanup = null;
      try { fn(); } catch (e) {}
    }
  }

  function openModal(title, bodyHtml, onClose) {
    closeDialog();
    const bd = ensureDialogHost();
    const box = document.getElementById('v39DialogBox');
    box.innerHTML = ''
      + '<div class="v39-modal-head">'
      + '  <h3 class="v39-modal-title">' + esc(title) + '</h3>'
      + '  <button type="button" class="v39-close-btn" aria-label="بستن پنجره" id="v39ModalCloseBtn">✕</button>'
      + '</div>'
      + '<div id="v39ModalBody">' + bodyHtml + '</div>';
    document.getElementById('v39ModalCloseBtn').onclick = closeDialog;
    activeDialogCleanup = onClose || null;
    bd.classList.add('open');
    return box;
  }

  function confirmDialog(title, message, confirmLabel, danger) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        closeDialog();
        resolve(val);
      };
      openModal(title || 'تایید عملیات', ''
        + '<p style="margin:0 0 14px 0;font-size:13px;line-height:1.7;">' + esc(message) + '</p>'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;">'
        + '  <button type="button" class="v39-btn ghost" id="v39ConfNo">انصراف</button>'
        + '  <button type="button" class="v39-btn ' + (danger ? 'danger' : 'primary') + '" id="v39ConfYes">' + esc(confirmLabel || 'تایید') + '</button>'
        + '</div>', () => { if (!settled) { settled = true; resolve(false); } });
      document.getElementById('v39ConfNo').onclick = () => done(false);
      document.getElementById('v39ConfYes').onclick = () => done(true);
    });
  }

  function promptDialog(title, label, defaultVal, placeholder) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (val) => {
        if (settled) return;
        settled = true;
        closeDialog();
        resolve(val);
      };
      openModal(title || 'ورود اطلاعات', ''
        + '<label for="v39PromptInp" style="display:block;font-size:12.5px;margin-bottom:6px;">' + esc(label || '') + '</label>'
        + '<input type="text" id="v39PromptInp" value="' + esc(defaultVal || '') + '" placeholder="' + esc(placeholder || '') + '" style="margin-bottom:12px;">'
        + '<div style="display:flex;gap:8px;justify-content:flex-end;">'
        + '  <button type="button" class="v39-btn ghost" id="v39PrCancel">انصراف</button>'
        + '  <button type="button" class="v39-btn primary" id="v39PrOk">ذخیره</button>'
        + '</div>', () => { if (!settled) { settled = true; resolve(null); } });
      const inp = document.getElementById('v39PromptInp');
      setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) {} }, 40);
      document.getElementById('v39PrCancel').onclick = () => done(null);
      document.getElementById('v39PrOk').onclick = () => done(inp.value);
      inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(inp.value); });
    });
  }

  // --------------------------------------------------------------------------
  // 2. Resilient IndexedDB Auto-Snapshot & Complete v39 Full Backup
  // --------------------------------------------------------------------------
  const IDB_NAME = 'CARDIAC_WARD_RESILIENT_V39';
  const IDB_STORE = 'snapshots';
  let snapTimer = null;

  function openSnapDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IDB'));
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  function buildFullBackupObject() {
    return {
      version: 39,
      exportedAt: new Date().toISOString(),
      reports: safeLSGet(LS_KEYS.REPORTS, []),
      doctors: safeLSGet(LS_KEYS.DOCTORS, []),
      his: safeLSGet(LS_KEYS.HIS, []),
      staff: safeLSGet(LS_KEYS.STAFF, []),
      repActiveChart: safeLSGet(LS_KEYS.CHART_ACTIVE, null),
      repChartsLib: safeLSGet(LS_KEYS.CHARTS_LIB, []),
      repNurseProfile: safeLSGet(LS_KEYS.NURSE_PROF, null),
      repNurseSignature: localStorage.getItem(LS_KEYS.SIG) || '',
      repHwPrefs: safeLSGet(LS_KEYS.HW_PREFS, null),
      repPendingProcs: safeLSGet(LS_KEYS.PROCS, []),
      repAttachedCalcs: safeLSGet(LS_KEYS.ATTACHED, []),
      customMeds: safeLSGet(LS_KEYS.CUSTOM_MEDS, []),
      errorFeed: safeLSGet(LS_KEYS.ERR_FEED, []),
      theme: localStorage.getItem(LS_KEYS.THEME) || '',
      wardChatUrl: localStorage.getItem(LS_KEYS.CHAT_URL) || '',
      quickNotes: safeLSGet(LS_KEYS.QUICK_NOTES, []),
      reminders: safeLSGet(LS_KEYS.REMINDERS, []),
      interpretHistory: safeLSGet(LS_KEYS.INT_HIST, []),
      interpretConfig: safeLSGet(LS_KEYS.CFG, null),
      procCustom: safeLSGet(LS_KEYS.PROC_CUSTOM, {}),
      procState: safeLSGet(LS_KEYS.PROC_STATE, {}),
      v37Beds: safeLSGet(LS_KEYS.BEDS, []),
      v37Radar: safeLSGet(LS_KEYS.RADAR, []),
      v37Blood: safeLSGet(LS_KEYS.BLOOD, null),
      v37News2: safeLSGet(LS_KEYS.NEWS2, []),
      v37LabHist: safeLSGet(LS_KEYS.LAB_HIST, []),
      v37BsLog: safeLSGet(LS_KEYS.BS_LOG, []),
      v37Dim: localStorage.getItem(LS_KEYS.DIM) || '0',
      specialtyStates: (window.V46Specialties && window.V46Specialties.store && typeof window.V46Specialties.store.exportAllSpecialties === 'function')
        ? window.V46Specialties.store.exportAllSpecialties()
        : {}
    };
  }

  function restoreFullBackupObject(data) {
    const check = Core.validateBackupPayload(data);
    if (!check.ok) return check;
    const put = (k, val) => {
      if (val === undefined || val === null) return;
      try { localStorage.setItem(k, typeof val === 'string' ? val : JSON.stringify(val)); } catch (e) {}
    };
    if (Array.isArray(data)) {
      put(LS_KEYS.REPORTS, data);
      return { ok: true };
    }
    if (data.reports) put(LS_KEYS.REPORTS, data.reports);
    if (data.doctors) put(LS_KEYS.DOCTORS, data.doctors);
    if (data.his) put(LS_KEYS.HIS, data.his);
    if (data.staff) put(LS_KEYS.STAFF, data.staff);
    if (data.repActiveChart) put(LS_KEYS.CHART_ACTIVE, data.repActiveChart);
    if (data.repChartsLib) put(LS_KEYS.CHARTS_LIB, data.repChartsLib);
    if (data.repNurseProfile) put(LS_KEYS.NURSE_PROF, data.repNurseProfile);
    if (typeof data.repNurseSignature === 'string' && data.repNurseSignature) put(LS_KEYS.SIG, data.repNurseSignature);
    if (data.repHwPrefs) put(LS_KEYS.HW_PREFS, data.repHwPrefs);
    if (data.repPendingProcs) put(LS_KEYS.PROCS, data.repPendingProcs);
    if (data.repAttachedCalcs) put(LS_KEYS.ATTACHED, data.repAttachedCalcs);
    if (data.customMeds) put(LS_KEYS.CUSTOM_MEDS, data.customMeds);
    if (data.errorFeed) put(LS_KEYS.ERR_FEED, data.errorFeed);
    if (data.theme) put(LS_KEYS.THEME, data.theme);
    if (data.wardChatUrl) put(LS_KEYS.CHAT_URL, data.wardChatUrl);
    if (data.quickNotes) put(LS_KEYS.QUICK_NOTES, data.quickNotes);
    if (data.reminders) put(LS_KEYS.REMINDERS, data.reminders);
    if (data.interpretHistory) put(LS_KEYS.INT_HIST, data.interpretHistory);
    if (data.interpretConfig) put(LS_KEYS.CFG, data.interpretConfig);
    if (data.procCustom) put(LS_KEYS.PROC_CUSTOM, data.procCustom);
    if (data.procState) put(LS_KEYS.PROC_STATE, data.procState);
    if (data.v37Beds) put(LS_KEYS.BEDS, data.v37Beds);
    if (data.v37Radar) put(LS_KEYS.RADAR, data.v37Radar);
    if (data.v37Blood) put(LS_KEYS.BLOOD, data.v37Blood);
    if (data.v37News2) put(LS_KEYS.NEWS2, data.v37News2);
    if (data.v37LabHist) put(LS_KEYS.LAB_HIST, data.v37LabHist);
    if (data.v37BsLog) put(LS_KEYS.BS_LOG, data.v37BsLog);
    if (data.v37Dim !== undefined) put(LS_KEYS.DIM, String(data.v37Dim));
    if (data.specialtyStates && typeof data.specialtyStates === 'object' && window.V46Specialties && window.V46Specialties.store && typeof window.V46Specialties.store.importAllSpecialties === 'function') {
      window.V46Specialties.store.importAllSpecialties(data.specialtyStates);
    }
    return { ok: true };
  }

  async function saveAutoSnapshot(reason) {
    try {
      const db = await openSnapDB();
      const snap = {
        id: Date.now(),
        reason: reason || 'ذخیره خودکار',
        dateFa: new Date().toLocaleString('fa-IR'),
        data: buildFullBackupObject()
      };
      await new Promise((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(snap);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      // Prune to keep 5 most recent snapshots
      const all = await listAutoSnapshots();
      if (all.length > 5) {
        const toDel = all.slice(5);
        await new Promise((resolve) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          const st = tx.objectStore(IDB_STORE);
          toDel.forEach((item) => st.delete(item.id));
          tx.oncomplete = resolve;
          tx.onerror = resolve;
        });
      }
      renderSnapshotsUI();
    } catch (e) {}
  }

  function scheduleAutoSnapshot() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(() => saveAutoSnapshot('بکاپ خودکار شیفت'), 6000);
  }

  async function listAutoSnapshots() {
    try {
      const db = await openSnapDB();
      return await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => {
          const rows = Array.isArray(req.result) ? req.result : [];
          rows.sort((a, b) => b.id - a.id);
          resolve(rows);
        };
        req.onerror = () => resolve([]);
      });
    } catch (e) {
      return [];
    }
  }

  async function renderSnapshotsUI() {
    const box = document.getElementById('v39SnapshotsList');
    if (!box) return;
    const rows = await listAutoSnapshots();
    if (!rows.length) {
      box.innerHTML = '<div style="font-size:12px;color:var(--v39-muted);">هنوز اسنپ‌شات خودکاری ثبت نشده است.</div>';
      return;
    }
    box.innerHTML = rows.map((r) => {
      const repCount = Array.isArray(r.data && r.data.reports) ? r.data.reports.length : 0;
      const bedCount = Array.isArray(r.data && r.data.v37Beds) ? r.data.v37Beds.length : 0;
      return '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;padding:8px 0;border-bottom:1px solid var(--v39-border);font-size:12px;">'
        + '<div><b>' + esc(r.dateFa) + '</b><div style="color:var(--v39-muted);font-size:11px;">' + esc(r.reason) + ' · ' + repCount + ' گزارش · ' + bedCount + ' تخت</div></div>'
        + '<button type="button" class="v39-btn" data-snap-restore="' + r.id + '">بازگردانی</button>'
        + '</div>';
    }).join('');
    box.querySelectorAll('[data-snap-restore]').forEach((btn) => {
      btn.onclick = async () => {
        const id = Number(btn.getAttribute('data-snap-restore'));
        const ok = await confirmDialog('بازگردانی اسنپ‌شات', 'داده‌های فعلی دستگاه با این نسخه جایگزین می‌شوند. ادامه می‌دهید؟', 'بازگردانی', false);
        if (!ok) return;
        const found = rows.find((x) => x.id === id);
        if (!found) return;
        restoreFullBackupObject(found.data);
        toast('✅ اسنپ‌شات با موفقیت بازگردانی شد');
        setTimeout(() => location.reload(), 650);
      };
    });
  }

  function mountResilientBackupCard() {
    const host = document.getElementById('tab-settings');
    if (!host || document.getElementById('v39BackupCard')) return;
    const card = document.createElement('div');
    card.id = 'v39BackupCard';
    card.className = 'category-card';
    card.style.marginTop = '12px';
    card.innerHTML = ''
      + '<div class="v39-ccu-top">'
      + '  <h3 class="v39-ccu-title">حافظه آفلاین مقاوم و اسنپ‌شات خودکار (v39)</h3>'
      + '  <button type="button" class="v39-btn primary" id="v39SnapNowBtn">ثبت اسنپ‌شات فوری</button>'
      + '</div>'
      + '<p style="font-size:12px;color:var(--v39-muted);margin:0 0 10px 0;">۵ نسخه اخیر تمام داده‌ها (گزارش‌ها، پرونده‌ها، تخت‌های CCU، داروها و رادار شیفت) به‌صورت خودکار در حافظه مقاوم IndexedDB ذخیره می‌شوند.</p>'
      + '<div id="v39SnapshotsList"></div>'
      + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">'
      + '  <button type="button" class="v39-btn" id="v39FullExportBtn">دانلود بکاپ کامل v39</button>'
      + '  <button type="button" class="v39-btn" id="v39OpenQrFromSettings">انتقال شیفت با QR</button>'
      + '</div>';
    host.insertBefore(card, host.firstChild);
    document.getElementById('v39SnapNowBtn').onclick = async () => {
      await saveAutoSnapshot('اسنپ‌شات دستی');
      toast('✅ اسنپ‌شات فوری در حافظه مقاوم ذخیره شد');
    };
    document.getElementById('v39FullExportBtn').onclick = () => {
      const payload = buildFullBackupObject();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Cardiac_Ward_Backup_v39_' + new Date().toLocaleDateString('fa-IR').replace(/\//g, '-') + '.json';
      document.body.appendChild(a);
      a.click();
      setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 1500);
      toast('✅ فایل بکاپ کامل v39 دانلود شد');
    };
    document.getElementById('v39OpenQrFromSettings').onclick = openQrHandoverModal;
    renderSnapshotsUI();
  }

  // Upgrade legacy downloadJSON / importJSON / clearAllData safely
  window.downloadJSON = function () {
    const payload = buildFullBackupObject();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Heart_Full_Backup_v39_' + new Date().toLocaleDateString('fa-IR').replace(/\//g, '-') + '.json';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { document.body.removeChild(link); URL.revokeObjectURL(url); }, 1500);
    toast('✅ فایل پشتیبان جامع v39 آماده و دانلود شد');
  };

  window.importJSON = function (input) {
    if (!input || !input.files || !input.files[0]) return;
    const reader = new FileReader();
    reader.onload = async function (e) {
      try {
        const parsed = JSON.parse(e.target.result);
        const check = Core.validateBackupPayload(parsed);
        if (!check.ok) {
          toast('❌ ' + check.error);
          return;
        }
        const ok = await confirmDialog(
          'بازگردانی فایل پشتیبان',
          'آیا از بازگردانی این فایل پشتیبان اطمینان دارید؟ قبل از بازگردانی، یک اسنپ‌شات خودکار از وضعیت فعلی ذخیره می‌شود.',
          'تایید بازگردانی',
          false
        );
        if (!ok) return;
        await saveAutoSnapshot('پیش از بازگردانی فایل');
        restoreFullBackupObject(parsed);
        toast('✅ تمام اطلاعات (گزارش‌ها، پرونده‌ها، تخت‌ها، داروها و تنظیمات) بازگردانی شد');
        setTimeout(() => location.reload(), 700);
      } catch (err) {
        toast('❌ فایل پشتیبان نامعتبر یا خراب است');
      }
    };
    reader.readAsText(input.files[0]);
  };

  window.clearAllData = async function () {
    const ok = await confirmDialog(
      'پاک‌سازی کامل داده‌ها',
      'تمام گزارش‌ها، پرونده‌ها و تنظیمات محلی حذف خواهند شد. قبل از حذف، یک اسنپ‌شات اضطراری در حافظه IndexedDB نگه داشته می‌شود.',
      'حذف کامل',
      true
    );
    if (!ok) return;
    await saveAutoSnapshot('اسنپ‌شات پیش از پاک‌سازی');
    localStorage.clear();
    location.reload();
  };

  // --------------------------------------------------------------------------
  // 3. CCU Command Center Dashboard (Bed-to-Bed + Live NEWS2 + Drift-Proof Timers)
  // --------------------------------------------------------------------------
  function getBeds() {
    const list = safeLSGet(LS_KEYS.BEDS, []);
    return Array.isArray(list) ? list : [];
  }

  function saveBeds(beds) {
    beds.sort((a, b) => (parseInt(a.no, 10) || 999) - (parseInt(b.no, 10) || 999));
    safeLSSet(LS_KEYS.BEDS, beds);
    renderCcuHub();
    if (window.V37 && typeof window.V37.renderBeds === 'function') {
      try { window.V37.renderBeds(); } catch (e) {}
    }
  }

  function openBedEditorModal(existingNo) {
    const beds = getBeds();
    const cur = existingNo ? beds.find((b) => String(b.no) === String(existingNo)) : null;
    const ivHrsCur = cur && cur.ivAt ? Math.max(0, Math.floor((Date.now() - cur.ivAt) / 3600000)) : '';

    openModal(cur ? ('ویرایش تخت ' + cur.no) : 'افزودن تخت جدید به داشبورد CCU', ''
      + '<div class="row" style="margin-bottom:8px;">'
      + '  <div class="col"><label for="v39BedNo">شماره تخت</label><input type="text" id="v39BedNo" value="' + esc(cur ? cur.no : '') + '" placeholder="مثلاً 4"></div>'
      + '  <div class="col" style="flex:2;"><label for="v39BedName">نام بیمار</label><input type="text" id="v39BedName" value="' + esc(cur ? cur.name : '') + '" placeholder="نام و نام خانوادگی"></div>'
      + '</div>'
      + '<div class="row" style="margin-bottom:8px;">'
      + '  <div class="col"><label for="v39BedSt">وضعیت بالینی</label>'
      + '    <select id="v39BedSt">'
      + '      <option value="ok"' + (cur && cur.st === 'ok' ? ' selected' : '') + '>پایدار</option>'
      + '      <option value="watch"' + (cur && cur.st === 'watch' ? ' selected' : '') + '>نیازمند پایش</option>'
      + '      <option value="crit"' + (cur && cur.st === 'crit' ? ' selected' : '') + '>بحرانی</option>'
      + '    </select>'
      + '  </div>'
      + '  <div class="col"><label for="v39BedIv">عمر آنژیوکت (ساعت)</label><input type="number" id="v39BedIv" value="' + esc(ivHrsCur) + '" placeholder="مثلاً 24"></div>'
      + '</div>'
      + '<div class="form-group"><label for="v39BedPump">پمپ / انفوزیون فعال</label><input type="text" id="v39BedPump" value="' + esc(cur ? cur.pump : '') + '" placeholder="مثلاً Heparin 1000U/hr + TNG 15mcg/min"></div>'
      + '<label style="display:flex;align-items:center;gap:8px;margin-bottom:12px;cursor:pointer;"><input type="checkbox" id="v39BedNpo" style="width:auto;"' + (cur && cur.npo ? ' checked' : '') + '> بیمار ناشتا (NPO) است</label>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;">'
      + '  <button type="button" class="v39-btn ghost" id="v39BedCancel">انصراف</button>'
      + '  <button type="button" class="v39-btn primary" id="v39BedSave">ذخیره تخت</button>'
      + '</div>');

    document.getElementById('v39BedCancel').onclick = closeDialog;
    document.getElementById('v39BedSave').onclick = () => {
      const no = document.getElementById('v39BedNo').value.trim();
      const name = document.getElementById('v39BedName').value.trim();
      if (!no || !name) {
        toast('شماره تخت و نام بیمار الزامی است');
        return;
      }
      const ivHrs = parseFloat(document.getElementById('v39BedIv').value);
      const next = getBeds().filter((b) => String(b.no) !== String(no));
      next.push({
        no,
        name,
        st: document.getElementById('v39BedSt').value,
        pump: document.getElementById('v39BedPump').value.trim(),
        npo: document.getElementById('v39BedNpo').checked,
        ivAt: Number.isFinite(ivHrs) ? (Date.now() - ivHrs * 3600000) : (cur && cur.ivAt ? cur.ivAt : Date.now()),
        news2: cur && cur.news2 != null ? cur.news2 : null,
        vitals: cur && cur.vitals ? cur.vitals : null
      });
      saveBeds(next);
      closeDialog();
      toast('✅ تخت ' + no + ' به‌روزرسانی شد');
    };
  }

  function openBedVitalsModal(bedNo) {
    const bed = getBeds().find((b) => String(b.no) === String(bedNo));
    if (!bed) return;
    const v = bed.vitals || {};
    const savedAvpu = String(v.avpu || '').toUpperCase();
    openModal('ثبت علائم حیاتی و محاسبه NEWS2 — تخت ' + bed.no, ''
      + '<div style="font-size:12px;color:var(--v39-muted);margin-bottom:10px;">بیمار: <b>' + esc(bed.name) + '</b></div>'
      + '<div class="row" style="margin-bottom:8px;">'
      + '  <div class="col"><label for="v39VSbp">SBP (فشار سیستولیک)</label><input type="number" id="v39VSbp" value="' + esc(v.sbp || '') + '" placeholder="120"></div>'
      + '  <div class="col"><label for="v39VHr">HR (ضربان قلب)</label><input type="number" id="v39VHr" value="' + esc(v.hr || '') + '" placeholder="80"></div>'
      + '</div>'
      + '<div class="row" style="margin-bottom:8px;">'
      + '  <div class="col"><label for="v39VRr">RR (تنفس)</label><input type="number" id="v39VRr" value="' + esc(v.rr || '') + '" placeholder="16"></div>'
      + '  <div class="col"><label for="v39VSpo2">SpO2 (%)</label><input type="number" id="v39VSpo2" value="' + esc(v.spo2 || '') + '" placeholder="97"></div>'
      + '</div>'
      + '<div class="row" style="margin-bottom:8px;">'
      + '  <div class="col"><label for="v39VTemp">Temp (°C)</label><input type="number" step="0.1" id="v39VTemp" value="' + esc(v.temp || '') + '" placeholder="36.8"></div>'
      + '  <div class="col"><label for="v39VAvpu">هوشیاری (AVPU)</label>'
      + '    <select id="v39VAvpu"><option value="" ' + (['A', 'C', 'V', 'P', 'U'].includes(savedAvpu) ? '' : 'selected') + '>انتخاب وضعیت هوشیاری</option>'
      + '      <option value="A" ' + (savedAvpu === 'A' ? 'selected' : '') + '>هوشیار (A)</option>'
      + '      <option value="C" ' + (savedAvpu === 'C' ? 'selected' : '') + '>گیجی جدید (C)</option>'
      + '      <option value="V" ' + (savedAvpu === 'V' ? 'selected' : '') + '>پاسخ به صدا (V)</option>'
      + '      <option value="P" ' + (savedAvpu === 'P' ? 'selected' : '') + '>پاسخ به درد (P)</option>'
      + '      <option value="U" ' + (savedAvpu === 'U' ? 'selected' : '') + '>بدون پاسخ (U)</option></select>'
      + '  </div>'
      + '</div>'
      + '<label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;cursor:pointer;"><input type="checkbox" id="v39VO2" style="width:auto;"' + (v.o2 ? ' checked' : '') + '> دریافت اکسیژن کمکی</label>'
      + '<div id="v39N2LivePreview" style="padding:10px;border-radius:10px;background:var(--v39-surface-2);border:1px solid var(--v39-border);font-size:12.5px;margin-bottom:12px;">مقادیر را وارد کنید تا امتیاز NEWS2 زنده محاسبه شود.</div>'
      + '<div style="display:flex;gap:8px;justify-content:flex-end;">'
      + '  <button type="button" class="v39-btn ghost" id="v39VCancel">انصراف</button>'
      + '  <button type="button" class="v39-btn primary" id="v39VSave">ثبت در تخت و روند NEWS2</button>'
      + '</div>');

    const readV = () => ({
      sbp: document.getElementById('v39VSbp').value,
      hr: document.getElementById('v39VHr').value,
      rr: document.getElementById('v39VRr').value,
      spo2: document.getElementById('v39VSpo2').value,
      temp: document.getElementById('v39VTemp').value,
      avpu: document.getElementById('v39VAvpu').value,
      o2: document.getElementById('v39VO2').checked
    });

    const updatePreview = () => {
      const r = Core.calculateNEWS2(readV());
      const pv = document.getElementById('v39N2LivePreview');
      if (!pv) return;
      const saveBtn = document.getElementById('v39VSave');
      if (saveBtn) saveBtn.disabled = !r.valid;
      if (!r.valid) {
        pv.innerHTML = '<b>' + esc(r.labelFa) + '</b>'
          + '<div style="margin-top:4px;color:var(--v39-muted);font-size:11.5px;">' + esc(r.actionFa) + '</div>';
        return;
      }
      pv.innerHTML = '<b>امتیاز NEWS2: <span class="v39-num">' + r.score + '</span> — ' + esc(r.labelFa) + '</b>'
        + '<div style="margin-top:4px;color:var(--v39-muted);font-size:11.5px;">' + esc(r.actionFa) + '</div>';
    };

    ['v39VSbp', 'v39VHr', 'v39VRr', 'v39VSpo2', 'v39VTemp', 'v39VAvpu', 'v39VO2'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) { el.addEventListener('input', updatePreview); el.addEventListener('change', updatePreview); }
    });
    updatePreview();

    document.getElementById('v39VCancel').onclick = closeDialog;
    document.getElementById('v39VSave').onclick = () => {
      const vitals = readV();
      const res = Core.calculateNEWS2(vitals);
      if (!res.valid) {
        updatePreview();
        toast('برای ثبت NEWS2، همه علائم حیاتی معتبر را وارد کنید.');
        return;
      }
      const beds = getBeds().map((b) => {
        if (String(b.no) !== String(bedNo)) return b;
        return Object.assign({}, b, {
          st: res.level,
          news2: res.score,
          vitals,
          vitalsAt: Date.now()
        });
      });
      saveBeds(beds);
      const trend = safeLSGet(LS_KEYS.NEWS2, []);
      if (Array.isArray(trend)) {
        trend.push({ t: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }), score: res.score, bed: bed.no });
        safeLSSet(LS_KEYS.NEWS2, trend.slice(-16));
      }
      closeDialog();
      toast('✅ NEWS2 تخت ' + bed.no + ' ثبت شد (امتیاز ' + res.score + ')');
    };
  }

  function openBedChart(bedNo) {
    const bed = getBeds().find((b) => String(b.no) === String(bedNo));
    if (!bed) return;
    const nameEl = document.getElementById('rep_adm_name');
    const roomEl = document.getElementById('rep_adm_room');
    if (nameEl) nameEl.value = bed.name || '';
    if (roomEl) roomEl.value = bed.no || '';
    if (bed.vitals) {
      if (bed.vitals.sbp && document.getElementById('rep_dur_bp')) document.getElementById('rep_dur_bp').value = String(bed.vitals.sbp);
      if (bed.vitals.hr && document.getElementById('rep_dur_pr')) document.getElementById('rep_dur_pr').value = String(bed.vitals.hr);
      if (bed.vitals.rr && document.getElementById('rep_dur_rr')) document.getElementById('rep_dur_rr').value = String(bed.vitals.rr);
      if (bed.vitals.spo2 && document.getElementById('rep_dur_spo2')) document.getElementById('rep_dur_spo2').value = String(bed.vitals.spo2);
      if (bed.vitals.temp && document.getElementById('rep_dur_t')) document.getElementById('rep_dur_t').value = String(bed.vitals.temp);
    }
    if (typeof window.repLiveHeaderSync === 'function') window.repLiveHeaderSync();
    if (typeof window.switchTab === 'function') window.switchTab('report');
    refreshDrugSafetyShield();
    toast('📋 پرونده تخت ' + bed.no + ' (' + bed.name + ') آماده شد');
  }

  function renderCcuTimers() {
    const box = document.getElementById('v39CcuTimers');
    if (!box) return;
    const rows = [];
    const bld = safeLSGet(LS_KEYS.BLOOD, null);
    if (bld && bld.end) {
      const rem = Core.computeRemainingMs(bld.end);
      const overdue = rem <= 0;
      rows.push('<div class="v39-timer-row' + (overdue ? ' overdue' : '') + '">'
        + '<span>تزریق خون (' + esc(bld.type || 'کیسه فعال') + ')' + (overdue ? ' — اتمام مهلت ۴ ساعته!' : '') + '</span>'
        + '<b class="v39-timer-val">' + Core.formatCountdown(rem) + '</b>'
        + '</div>');
    }
    const rad = safeLSGet(LS_KEYS.RADAR, []);
    if (Array.isArray(rad)) {
      rad.slice().sort((a, b) => a.due - b.due).slice(0, 3).forEach((it) => {
        const rem = Core.computeRemainingMs(it.due);
        const overdue = rem <= 0;
        rows.push('<div class="v39-timer-row' + (overdue ? ' overdue' : '') + '">'
          + '<span>' + (overdue ? 'زمان رسید: ' : 'رادار شیفت: ') + esc(it.label) + '</span>'
          + '<b class="v39-timer-val">' + Core.formatCountdown(rem) + '</b>'
          + '</div>');
      });
    }
    box.innerHTML = rows.join('');
    box.style.display = rows.length ? 'flex' : 'none';
  }

  function renderCcuHub() {
    const hub = document.getElementById('v39CcuHub');
    if (!hub) return;
    const beds = getBeds();
    const critCount = beds.filter((b) => b.st === 'crit').length;
    const watchCount = beds.filter((b) => b.st === 'watch').length;
    const rad = safeLSGet(LS_KEYS.RADAR, []);
    const bld = safeLSGet(LS_KEYS.BLOOD, null);
    const activeTimers = (Array.isArray(rad) ? rad.length : 0) + (bld && bld.end ? 1 : 0);

    const kTotal = document.getElementById('v39KpiTotal');
    const kCrit = document.getElementById('v39KpiCrit');
    const kTimers = document.getElementById('v39KpiTimers');
    if (kTotal) kTotal.textContent = String(beds.length);
    if (kCrit) kCrit.textContent = String(critCount + watchCount);
    if (kTimers) kTimers.textContent = String(activeTimers);

    const grid = document.getElementById('v39CcuBedsGrid');
    if (!grid) return;
    if (!beds.length) {
      grid.innerHTML = '<div style="grid-column:1/-1;padding:12px;border-radius:10px;background:var(--v39-surface-2);font-size:12.5px;color:var(--v39-muted);text-align:center;">'
        + 'هنوز تخت فعالی در داشبورد CCU ثبت نشده است. با دکمه «افزودن تخت» وضعیت بیماران شیفت را پایش کنید.'
        + '</div>';
      renderCcuTimers();
      return;
    }

    const stLabel = { ok: 'پایدار', watch: 'نیازمند پایش', crit: 'بحرانی' };
    grid.innerHTML = beds.map((b) => {
      const ivHrs = Math.max(0, Math.floor((Date.now() - (b.ivAt || Date.now())) / 3600000));
      const metaParts = [];
      if (b.news2 != null) metaParts.push('NEWS2: ' + b.news2);
      if (b.pump) metaParts.push('پمپ: ' + b.pump);
      if (b.npo) metaParts.push('NPO');
      metaParts.push(ivHrs >= 72 ? ('تعویض آنژیوکت (' + ivHrs + ' ساعت)') : ('عمر لاین: ' + ivHrs + ' ساعت'));
      const pumpHits = b.pump ? Core.checkDrugInteractions(b.pump) : [];
      const pumpWarn = pumpHits.length
        ? '<div style="font-size:11.5px;color:#f87171;font-weight:700;">هشدار تداخل پمپ: ' + esc(pumpHits[0].title) + '</div>'
        : '';
      return '<div class="v39-bed-card st-' + esc(b.st || 'ok') + '">'
        + '<div class="v39-bed-head">'
        + '  <span class="v39-bed-title">تخت ' + esc(b.no) + ' — ' + esc(b.name) + '</span>'
        + '  <span class="v39-bed-status ' + esc(b.st || 'ok') + '">' + esc(stLabel[b.st] || 'پایدار') + '</span>'
        + '</div>'
        + '<div class="v39-bed-meta v39-num">' + esc(metaParts.join(' · ')) + '</div>'
        + pumpWarn
        + '<div class="v39-bed-foot">'
        + '  <button type="button" class="v39-btn primary" data-open-bed="' + esc(b.no) + '">پرونده</button>'
        + '  <button type="button" class="v39-btn" data-vitals-bed="' + esc(b.no) + '">علائم / NEWS2</button>'
        + '  <button type="button" class="v39-btn ghost" aria-label="حذف تخت ' + esc(b.no) + '" data-del-bed="' + esc(b.no) + '">✕</button>'
        + '</div>'
        + '</div>';
    }).join('');

    grid.querySelectorAll('[data-open-bed]').forEach((btn) => {
      btn.onclick = () => openBedChart(btn.getAttribute('data-open-bed'));
    });
    grid.querySelectorAll('[data-vitals-bed]').forEach((btn) => {
      btn.onclick = () => openBedVitalsModal(btn.getAttribute('data-vitals-bed'));
    });
    grid.querySelectorAll('[data-del-bed]').forEach((btn) => {
      btn.onclick = async () => {
        const no = btn.getAttribute('data-del-bed');
        const ok = await confirmDialog('حذف تخت از داشبورد', 'تخت شماره ' + no + ' از نمای CCU حذف شود؟', 'حذف', true);
        if (!ok) return;
        saveBeds(getBeds().filter((b) => String(b.no) !== String(no)));
        toast('تخت ' + no + ' حذف شد');
      };
    });
    renderCcuTimers();
  }

  function mountCcuHub() {
    const host = document.getElementById('tab-new');
    if (!host || document.getElementById('v39CcuHub')) return;
    const sec = document.createElement('section');
    sec.id = 'v39CcuHub';
    sec.setAttribute('aria-label', 'داشبورد فرماندهی CCU');
    sec.innerHTML = ''
      + '<div class="v39-ccu-top">'
      + '  <h2 class="v39-ccu-title">اتاق فرمان CCU و پایش تخت‌به‌تخت</h2>'
      + '  <div class="v39-ccu-actions">'
      + '    <button type="button" class="v39-btn primary" id="v39AddBedBtn">افزودن تخت</button>'
      + '    <button type="button" class="v39-btn" id="v39CopilotFromHubBtn">دستیار صوت/عکس</button>'
      + '    <button type="button" class="v39-btn" id="v39QrFromHubBtn">تحویل شیفت QR</button>'
      + '  </div>'
      + '</div>'
      + '<div class="v39-ccu-kpis">'
      + '  <div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">تخت‌های فعال</span><span class="v39-ccu-kpi-val ok" id="v39KpiTotal">0</span></div>'
      + '  <div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">پرخطر / نیازمند پایش</span><span class="v39-ccu-kpi-val crit" id="v39KpiCrit">0</span></div>'
      + '  <div class="v39-ccu-kpi"><span class="v39-ccu-kpi-lbl">تایمرهای فعال</span><span class="v39-ccu-kpi-val warn" id="v39KpiTimers">0</span></div>'
      + '</div>'
      + '<div class="v39-ccu-timers" id="v39CcuTimers" style="display:none;"></div>'
      + '<div class="v39-beds-grid" id="v39CcuBedsGrid"></div>';
    host.insertBefore(sec, host.firstChild);

    document.getElementById('v39AddBedBtn').onclick = () => openBedEditorModal(null);
    document.getElementById('v39CopilotFromHubBtn').onclick = openSmartCopilotModal;
    document.getElementById('v39QrFromHubBtn').onclick = openQrHandoverModal;
    renderCcuHub();

    // Ensure CCU Command Center stays at the very top even if V37 injects its strip slightly later
    setTimeout(() => {
      if (sec.parentNode === host && host.firstChild !== sec) {
        host.insertBefore(sec, host.firstChild);
      }
    }, 260);
  }

  // --------------------------------------------------------------------------
  // 4. Global Search / Command Palette Across All 14 Tabs & Clinical Data
  // --------------------------------------------------------------------------
  function buildGlobalIndex() {
    const items = [];
    const specApi = window.V46Specialties;
    const activeSpec = (specApi && typeof specApi.getActive === 'function') ? specApi.getActive() : { id: 'cardio', nameFa: 'قلب و آنژیوگرافی' };
    const isCardio = activeSpec.id === 'cardio';

    // 1. Direct 1-click jumps to all 13 hospital specialties
    if (specApi && Array.isArray(specApi.order) && specApi.config) {
      specApi.order.forEach((sid) => {
        const sp = specApi.config[sid];
        if (!sp) return;
        items.push({
          id: 'spec:' + sid,
          title: 'بخش تخصصی: ' + sp.nameFa,
          subtitle: sp.enTitle || 'تغییر بخش',
          keywords: [sp.shortNameFa, sp.taglineFa, sp.metaFa, sid].filter(Boolean).join(' '),
          action: () => {
            if (typeof specApi.selectSpecialty === 'function') specApi.selectSpecialty(sid, { openHome: true });
          }
        });
      });
    }

    // 2. Active specialty tabs first
    if (!isCardio && activeSpec && Array.isArray(activeSpec.bottomNav)) {
      activeSpec.bottomNav.forEach((nav) => {
        if (!nav || nav.id === 'home' || nav.id === 'sheet') return;
        items.push({
          id: 'spec-tab:' + nav.id,
          title: nav.label + ' — ' + activeSpec.nameFa,
          subtitle: 'ابزار بخش فعال',
          keywords: nav.id + ' ' + activeSpec.nameFa + ' ' + (activeSpec.metaFa || ''),
          action: () => { if (typeof window.switchTab === 'function') window.switchTab(nav.id); }
        });
      });
      items.push({
        id: 'tab:ward-shift',
        title: 'آمار شیفت و تحویل بیمار — ' + activeSpec.nameFa,
        subtitle: 'بخش فعال',
        keywords: 'شیفت تحویل تخت بیمار آمار',
        action: () => { if (typeof window.switchTab === 'function') window.switchTab('ward-shift'); }
      });
      items.push({
        id: 'tab:ccu3d',
        title: 'نقشه سه‌بعدی تخت‌های ' + activeSpec.nameFa + ' (۱ تا ۳۰ تخت)',
        subtitle: 'بخش فعال',
        keywords: 'سه بعدی 3d تخت نقشه',
        action: () => { if (typeof window.switchTab === 'function') window.switchTab('ccu3d'); }
      });
    }

    const sharedTabs = [
      { id: 'report', title: 'برگ گزارش پرستاری رسمی و پرونده بیمار', kw: 'پرونده گزارش کاردکس امضا چاپ' },
      { id: 'errors', title: 'سامانه ثبت خطای بیمارستانی (NCC MERP / IPSG)', kw: 'خطا ایمنی بیمار گزارش خطا' },
      { id: 'shiftplanner', title: 'شیفت‌ساز هوشمند پرستاری (تقویم شمسی)', kw: 'شیفت برنامه ریزی شیفت ساز آف مرخصی کشیک اکسل' },
      { id: 'accreditation', title: 'شبیه‌ساز و دستیار اعتباربخشی بخش', kw: 'اعتباربخشی سنجه خط مشی ممیزی' },
      { id: 'chat', title: 'چت بخش و استودیو Gemini AI (صوت زنده)', kw: 'چت پیام هماهنگی gemini live صوتی هوشمند چت بات' },
      { id: 'settings', title: 'تنظیمات، بکاپ خودکار، ۴ تم و قفل پین', kw: 'تنظیمات بکاپ پین قفل دیمر فلوئنت انیمیشن' }
    ];
    sharedTabs.forEach((t) => items.push({
      id: 'tab:' + t.id, title: t.title, subtitle: 'بخش مشترک', keywords: t.kw,
      action: () => { if (typeof window.switchTab === 'function') window.switchTab(t.id); }
    }));

    const cardioTabs = [
      { id: 'new', title: 'ثبت گزارش شیفت و داشبورد CCU', kw: 'شیفت تحویل ثبت جدید تخت قلب ccu' },
      { id: 'interpret', title: 'مفسر هوشمند AI (آزمایش، نوار قلب، رادیولوژی)', kw: 'هوش مصنوعی ecg lab abg echo cxr' },
      { id: 'calc', title: 'محاسبات بالینی قلب (اینوتروپ، MAP، GFR، QTc، هپارین)', kw: 'دوز سرم heparin grace timi news2' },
      { id: 'meds', title: 'پایگاه داروهای قلبی و تداخلات Y-Site', kw: 'دارو فارماکولوژی هپارین آمیودارون تداخل' },
      { id: 'dx', title: 'تشخیص‌های پرستاری NANDA قلب', kw: 'تشخیص پرستاری nanda مراقبت' },
      { id: 'his', title: 'کدهای خدمات HIS بیمارستان', kw: 'کد his خدمت' },
      { id: 'staff', title: 'دفترچه تماس پرسنل و پزشکان بخش', kw: 'تلفن شماره تماس پزشک پرستار' },
      { id: 'archive', title: 'آرشیو گزارش‌های شیفت و خروجی PDF/Excel', kw: 'آرشیو pdf excel word' },
      { id: 'stats', title: 'آمار و نمودارهای بخش قلب', kw: 'آمار نمودار' },
      { id: 'v10-quick', title: 'گزارش سریع v10 و SBAR تلفنی', kw: 'سریع v10 sbar تلفنی' }
    ];
    cardioTabs.forEach((t) => items.push({
      id: 'tab:' + t.id,
      title: t.title,
      subtitle: isCardio ? 'بخش قلب و CCU' : 'بخش قلب (تغییر خودکار)',
      keywords: t.kw,
      action: () => {
        if (!isCardio && specApi && typeof specApi.selectSpecialty === 'function') {
          specApi.selectSpecialty('cardio', { openHome: false });
        }
        if (typeof window.switchTab === 'function') window.switchTab(t.id);
      }
    }));

    // Quick tools
    items.push({
      id: 'tool:gemini-chat', title: 'چت‌بات هوشمند چندنوبتی Gemini', subtitle: 'استودیو Gemini AI', keywords: 'چت بات gemini مشاوره دارو ecg فارماکولوژی',
      action: () => { if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('gemini'); else if (typeof window.switchTab === 'function') window.switchTab('chat'); }
    });
    items.push({
      id: 'tool:gemini-live', title: 'گفت‌وگوی صوتی زنده (Gemini Live)', subtitle: 'استودیو Gemini AI', keywords: 'صدا صوتی زنده live مکالمه میکروفن gemini',
      action: () => { if (window.V40 && window.V40.openAiStudio) window.V40.openAiStudio('live'); else if (typeof window.switchTab === 'function') window.switchTab('chat'); }
    });
    items.push({
      id: 'tool:qr', title: 'انتقال و اسکن تحویل شیفت با QR (آفلاین)', subtitle: 'ابزار هوشمند', keywords: 'qr انتقال شیفت اسکن',
      action: openQrHandoverModal
    });
    items.push({
      id: 'tool:copilot', title: 'دستیار صوتی و تصویری پر کردن خودکار پرونده', subtitle: 'هوش مصنوعی', keywords: 'ویس صدا عکس آزمایش مانیتور اردر کاردکس',
      action: openSmartCopilotModal
    });

    // Active CCU beds
    getBeds().forEach((b) => {
      items.push({
        id: 'bed:' + b.no,
        title: 'تخت ' + b.no + ' — ' + b.name,
        subtitle: 'داشبورد CCU' + (b.news2 != null ? ' · NEWS2 ' + b.news2 : ''),
        keywords: (b.pump || '') + ' ' + (b.npo ? 'npo' : ''),
        action: () => openBedChart(b.no)
      });
    });

    // Saved patient charts
    const charts = safeLSGet(LS_KEYS.CHARTS_LIB, []);
    if (Array.isArray(charts)) {
      charts.slice(0, 40).forEach((ch) => {
        const nm = (ch && (ch.patientName || ch.name)) || 'پرونده ذخیره‌شده';
        items.push({
          id: 'chart:' + (ch.id || nm),
          title: 'پرونده: ' + nm,
          subtitle: 'برگ گزارش',
          keywords: String(ch.room || '') + ' ' + String(ch.diagnosis || ''),
          action: () => {
            if (typeof window.switchTab === 'function') window.switchTab('report');
            if (typeof window.repSelectSavedChart === 'function' && ch.id) {
              try { window.repSelectSavedChart(ch.id); } catch (e) {}
            }
          }
        });
      });
    }

    // HIS codes
    const his = safeLSGet(LS_KEYS.HIS, []);
    if (Array.isArray(his)) {
      his.slice(0, 80).forEach((h) => {
        items.push({
          id: 'his:' + h.code,
          title: (h.name || '') + ' (' + (h.code || '') + ')',
          subtitle: 'کد HIS',
          keywords: String(h.code || ''),
          action: () => {
            if (typeof window.switchTab === 'function') window.switchTab('his');
            if (typeof window.copyTextReliable === 'function' && h.code) window.copyTextReliable(h.code, 'کد HIS کپی شد: ' + h.code);
          }
        });
      });
    }

    // Staff contacts
    const staff = safeLSGet(LS_KEYS.STAFF, []);
    if (Array.isArray(staff)) {
      staff.slice(0, 60).forEach((s) => {
        items.push({
          id: 'staff:' + (s.name || s.phone),
          title: (s.name || '') + (s.role ? ' — ' + s.role : ''),
          subtitle: 'پرسنل · ' + (s.phone || ''),
          keywords: String(s.phone || ''),
          action: () => { if (typeof window.switchTab === 'function') window.switchTab('staff'); }
        });
      });
    }

    // Custom & built-in cardiac drugs
    const customMeds = safeLSGet(LS_KEYS.CUSTOM_MEDS, []);
    if (Array.isArray(customMeds)) {
      customMeds.slice(0, 80).forEach((m) => {
        items.push({
          id: 'med:' + (m.name || m.en || ''),
          title: m.name || m.en || 'دارو',
          subtitle: 'داروهای بخش',
          keywords: (m.en || '') + ' ' + (m.cat || '') + ' ' + (m.dose || ''),
          action: () => {
            if (typeof window.switchTab === 'function') window.switchTab('meds');
            const inp = document.querySelector('#tab-meds input[type="search"], #tab-meds input[type="text"]');
            if (inp) { inp.value = m.name || m.en || ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
          }
        });
      });
    }

    // Key cardiac calculators & protocols
    const calcs = [
      { title: 'محاسبه اینوتروپ و پمپ انفوزیون', kw: 'inotrope dopamine dobutamine norepi epi' },
      { title: 'نوموگرام هپارین بر اساس وزن و PTT', kw: 'heparin ptt bolus drip' },
      { title: 'محاسبه MAP و برون‌ده قلبی (CO)', kw: 'map bp cardiac output' },
      { title: 'محاسبه QTc اصلاح‌شده و GFR کلیوی', kw: 'qtc qt gfr creatinine' },
      { title: 'امتیاز GRACE، TIMI، CHA2DS2-VASc و HAS-BLED', kw: 'grace timi chads hasbled afib' },
      { title: 'پروتکل‌های اورژانس ACLS (ادم ریه، هایپرکالمی، شوک)', kw: 'acls pulmonary edema hyperkalemia shock thrombolytic' }
    ];
    calcs.forEach((c, idx) => {
      items.push({
        id: 'calc:' + idx,
        title: c.title,
        subtitle: 'محاسبات و پروتکل‌ها',
        keywords: c.kw,
        action: () => { if (typeof window.switchTab === 'function') window.switchTab('calc'); }
      });
    });

    return items;
  }

  function openCommandPalette() {
    let bd = document.getElementById('v39CmdBackdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'v39CmdBackdrop';
      bd.className = 'v39-backdrop';
      bd.setAttribute('role', 'dialog');
      bd.setAttribute('aria-modal', 'true');
      bd.innerHTML = ''
        + '<div class="v39-modal">'
        + '  <div class="v39-modal-head">'
        + '    <h3 class="v39-modal-title">جستجوی سراسری سامانه</h3>'
        + '    <button type="button" class="v39-close-btn" aria-label="بستن جستجو" id="v39CmdClose">✕</button>'
        + '  </div>'
        + '  <input type="search" id="v39CmdInput" placeholder="نام تب، تخت، دارو، کد HIS، پرسنل یا محاسبه‌گر..." aria-label="جستجوی سراسری">'
        + '  <div class="v39-cmd-list" id="v39CmdResults"></div>'
        + '</div>';
      bd.addEventListener('click', (e) => { if (e.target === bd) bd.classList.remove('open'); });
      document.body.appendChild(bd);
      document.getElementById('v39CmdClose').onclick = () => bd.classList.remove('open');
    }

    const index = buildGlobalIndex();
    const inp = document.getElementById('v39CmdInput');
    const listEl = document.getElementById('v39CmdResults');

    const renderList = () => {
      const matches = Core.searchClinicalItems(index, inp.value, 18);
      if (!matches.length) {
        listEl.innerHTML = '<div style="padding:14px;text-align:center;font-size:12.5px;color:var(--v39-muted);">موردی با این عبارت یافت نشد.</div>';
        return;
      }
      listEl.innerHTML = matches.map((m, i) => ''
        + '<button type="button" class="v39-cmd-item" data-cmd-idx="' + i + '">'
        + '  <span>' + esc(m.title) + '</span>'
        + '  <span class="v39-cmd-meta">' + esc(m.subtitle) + '</span>'
        + '</button>').join('');
      listEl.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
        btn.onclick = () => {
          const item = matches[Number(btn.getAttribute('data-cmd-idx'))];
          bd.classList.remove('open');
          if (item && typeof item.action === 'function') item.action();
        };
      });
    };

    inp.value = '';
    inp.oninput = renderList;
    renderList();
    bd.classList.add('open');
    setTimeout(() => { try { inp.focus(); } catch (e) {} }, 40);
  }

  function mountHeaderSearchTrigger() {
    const hdr = document.querySelector('header');
    if (!hdr || document.getElementById('v39SearchTrigger')) return;
    const btn = document.createElement('button');
    btn.id = 'v39SearchTrigger';
    btn.type = 'button';
    btn.setAttribute('aria-label', 'جستجوی سراسری');
    btn.innerHTML = '<span>🔍</span><span class="v39-search-lbl">جستجو</span>';
    btn.onclick = openCommandPalette;

    let actionsWrap = hdr.querySelector('.v39-hdr-actions');
    if (!actionsWrap) {
      actionsWrap = document.createElement('div');
      actionsWrap.className = 'v39-hdr-actions';
      hdr.appendChild(actionsWrap);
    }
    actionsWrap.appendChild(btn);

    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn && themeBtn.parentNode === hdr) {
      actionsWrap.appendChild(themeBtn);
    }
    const lockBtn = document.getElementById('v37HdrLockBtn');
    if (lockBtn && lockBtn.parentNode === hdr) {
      actionsWrap.insertBefore(lockBtn, btn);
    }
    document.addEventListener('keydown', (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        openCommandPalette();
      } else if (e.key === 'Escape') {
        const cmd = document.getElementById('v39CmdBackdrop');
        if (cmd && cmd.classList.contains('open')) cmd.classList.remove('open');
        closeDialog();
      }
    });
  }

  // --------------------------------------------------------------------------
  // 5. Live Drug Safety Shield (Auto-wired to tab-report & tab-meds)
  // --------------------------------------------------------------------------
  function collectActiveReportDrugText() {
    const parts = [];
    const procs = safeLSGet(LS_KEYS.PROCS, []);
    if (Array.isArray(procs)) procs.forEach((p) => { if (p && p.text) parts.push(p.text); });
    ['rep_proc_manual_text', 'rep_dur_meds', 'rep_dis_meds', 'rep_adm_meds', 'v39QuickDrugInput'].forEach((id) => {
      const el = document.getElementById(id);
      if (el && el.value) parts.push(el.value);
    });
    const chart = safeLSGet(LS_KEYS.CHART_ACTIVE, null);
    if (chart && Array.isArray(chart.entries)) {
      chart.entries.slice(-3).forEach((en) => {
        if (en && en.text) parts.push(en.text);
        if (en && Array.isArray(en.procs)) en.procs.forEach((p) => { if (p && p.text) parts.push(p.text); });
      });
    }
    return parts.join(' , ');
  }

  function renderSafetyBox(box, hits, rawText) {
    if (!box) return;
    const hasCrit = hits.some((h) => h.lv === 'crit');
    const hasWarn = hits.some((h) => h.lv === 'warn');
    box.className = 'v39-drug-shield' + (hasCrit ? ' has-crit' : (hasWarn ? ' has-warn' : ''));

    if (!hits.length) {
      box.innerHTML = '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">'
        + '<span><b>سپر ایمنی دارو و تداخل Y-Site:</b> تداخل پرخطری در لیست فعلی شناسایی نشد.</span>'
        + '<button type="button" class="v39-btn" data-v39-recheck="1">بررسی مجدد</button>'
        + '</div>';
    } else {
      box.innerHTML = ''
        + '<div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;flex-wrap:wrap;">'
        + '  <b>سپر ایمنی دارو (' + hits.length + ' هشدار فعال)</b>'
        + '  <div style="display:flex;gap:6px;">'
        + '    <button type="button" class="v39-btn" data-v39-add-note="1">ثبت هشدار در پرونده</button>'
        + '    <button type="button" class="v39-btn primary" data-v39-ai-check="1">تحلیل عمیق AI</button>'
        + '  </div>'
        + '</div>'
        + hits.map((h) => ''
          + '<div class="v39-shield-item">'
          + '  <div><b style="color:' + (h.lv === 'crit' ? '#f87171' : '#fbbf24') + ';">' + (h.lv === 'crit' ? 'بحرانی' : 'احتیاط') + ' · ' + esc(h.category) + ' — ' + esc(h.title) + '</b></div>'
          + '  <div style="color:var(--v39-muted);font-size:12px;">' + esc(h.msg) + '</div>'
          + '</div>').join('');
    }

    const reBtn = box.querySelector('[data-v39-recheck]');
    if (reBtn) reBtn.onclick = refreshDrugSafetyShield;
    const noteBtn = box.querySelector('[data-v39-add-note]');
    if (noteBtn) {
      noteBtn.onclick = () => {
        const summary = 'پایش ایمنی دارو: ' + hits.map((h) => h.title).join('؛ ') + '. تمهیدات لاین مجزا و پایش بالینی رعایت شد.';
        const target = document.getElementById('rep_dur_notes') || document.getElementById('rep_adm_notes');
        if (target) {
          target.value = target.value.trim() ? (target.value.trim() + '\n' + summary) : summary;
          toast('✅ نکته پایش ایمنی دارو در پرونده درج شد');
        } else {
          toast(summary);
        }
      };
    }
    const aiBtn = box.querySelector('[data-v39-ai-check]');
    if (aiBtn) {
      aiBtn.onclick = () => runDeepDrugInteractionAI(rawText || collectActiveReportDrugText());
    }
  }

  async function runDeepDrugInteractionAI(drugText) {
    if (!String(drugText || '').trim()) {
      toast('ابتدا نام حداقل دو دارو را وارد کنید');
      return;
    }
    openModal('تحلیل عمیق تداخل دارویی (AI)', '<div id="v39AiDrugOut" style="font-size:13px;line-height:1.7;">در حال ارتباط با موتور هوشمند تحلیل تداخلات قلبی...</div>');
    try {
      const res = await postClinicalApi('/webhook/clinical-generate', {
        task: 'drug_interaction',
        data: { drugs: drugText }
      });
      const out = document.getElementById('v39AiDrugOut');
      if (out) {
        out.innerHTML = '<div style="white-space:pre-wrap;">' + esc(res.result || '') + '</div>'
          + '<div style="margin-top:10px;font-size:11px;color:var(--v39-muted);">منبع: ' + esc(res.via || 'Gemini') + '</div>';
      }
    } catch (e) {
      const out = document.getElementById('v39AiDrugOut');
      if (out) out.innerHTML = '<div style="color:#f87171;">خطا در تحلیل آنلاین: ' + esc(e.message) + '</div>';
    }
  }

  function refreshDrugSafetyShield() {
    const repBox = document.getElementById('v39ReportDrugShield');
    if (repBox) {
      const txt = collectActiveReportDrugText();
      renderSafetyBox(repBox, Core.checkDrugInteractions(txt), txt);
    }
    const medInp = document.getElementById('v39QuickDrugInput');
    const medBox = document.getElementById('v39MedDrugShield');
    if (medBox && medInp) {
      const txt = medInp.value.trim();
      if (txt) renderSafetyBox(medBox, Core.checkDrugInteractions(txt), txt);
      else medBox.innerHTML = '<div style="font-size:12px;color:var(--v39-muted);">نام دو یا چند دارو را وارد کنید (مثلاً: Heparin + Amiodarone یا TNG + Sildenafil) تا تداخل Y-Site و قلبی فوراً بررسی شود.</div>';
    }
  }

  function mountDrugSafetyShields() {
    const repTab = document.getElementById('tab-report');
    if (repTab && !document.getElementById('v39CopilotBar')) {
      const bar = document.createElement('div');
      bar.id = 'v39CopilotBar';
      bar.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;';
      bar.innerHTML = ''
        + '<button type="button" class="v39-btn primary" id="v39OpenCopilotReportBtn" style="flex:1;">دستیار صوتی و تصویری پر کردن خودکار پرونده</button>'
        + '<button type="button" class="v39-btn" id="v39CheckReportDrugsBtn">بررسی ایمنی داروهای پرونده</button>';
      const shield = document.createElement('div');
      shield.id = 'v39ReportDrugShield';
      shield.className = 'v39-drug-shield';
      repTab.insertBefore(shield, repTab.firstChild);
      repTab.insertBefore(bar, shield);
      document.getElementById('v39OpenCopilotReportBtn').onclick = openSmartCopilotModal;
      document.getElementById('v39CheckReportDrugsBtn').onclick = refreshDrugSafetyShield;
    }

    const medsTab = document.getElementById('tab-meds');
    if (medsTab && !document.getElementById('v39MedsSafetyCard')) {
      const card = document.createElement('div');
      card.id = 'v39MedsSafetyCard';
      card.className = 'category-card';
      card.style.marginBottom = '12px';
      card.innerHTML = ''
        + '<h3 class="v39-ccu-title" style="margin-bottom:8px;">پایشگر فوری ایمنی دارو و تداخل Y-Site</h3>'
        + '<div style="display:flex;gap:6px;margin-bottom:8px;">'
        + '  <input type="text" id="v39QuickDrugInput" placeholder="مثال: Heparin, Amiodarone, Ondansetron" aria-label="بررسی تداخل دارویی">'
        + '  <button type="button" class="v39-btn primary" id="v39QuickDrugBtn">بررسی</button>'
        + '</div>'
        + '<div id="v39MedDrugShield" class="v39-drug-shield" style="margin:0;"></div>';
      medsTab.insertBefore(card, medsTab.firstChild);
      const inp = document.getElementById('v39QuickDrugInput');
      inp.addEventListener('input', refreshDrugSafetyShield);
      document.getElementById('v39QuickDrugBtn').onclick = refreshDrugSafetyShield;
    }

    refreshDrugSafetyShield();
  }

  // --------------------------------------------------------------------------
  // 6. Smart Voice & Vision Copilot (Structured Preview -> Auto-Fill Chart)
  // --------------------------------------------------------------------------
  function getApiBaseAndHeaders() {
    const cfg = safeLSGet(LS_KEYS.CFG, {});
    const h = String(location.hostname || '').toLowerCase();
    const isSelf = /\.run\.app$/i.test(h)
      || h === 'nursing-management.onrender.com'
      || (location.protocol === 'http:' && /^(localhost|127\.0\.0\.1)$/i.test(h) && Boolean(location.port));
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
      model: String(cfg.geminiModel || 'gemini-4-hydrogen').trim(),
      clientGeminiKeys: keys.filter(Boolean),
      clientParallelKey: String(cfg.parallelKey || '').trim(),
      clientExaKey: String(cfg.exaKey || '').trim(),
      clientNcbiKey: String(cfg.ncbiKey || '').trim(),
      clientSerperKey: String(cfg.serperKey || '').trim(),
      clientTavilyKey: String(cfg.tavilyKey || '').trim()
    };
  }

  async function postClinicalApi(endpoint, body, signal) {
    const info = getApiBaseAndHeaders();
    const headers = Object.assign({}, info.headers);
    const cloud = window.V42Cloud;
    const user = cloud && typeof cloud.getFirebaseContext === 'function'
      ? cloud.getFirebaseContext().user
      : null;
    if (user && typeof user.getIdToken === 'function') {
      headers.Authorization = 'Bearer ' + await user.getIdToken();
    }
    const sp = (window.V46Specialties && typeof window.V46Specialties.getAiSpecialtyPayload === 'function')
      ? window.V46Specialties.getAiSpecialtyPayload()
      : { specialtyId: 'cardio', specialtyContext: '' };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 45000);
    if (signal) signal.addEventListener('abort', () => ctrl.abort(), { once: true });
    try {
      const r = await fetch(info.base + endpoint, {
        method: 'POST',
        headers,
        signal: ctrl.signal,
        body: JSON.stringify(Object.assign({
          model: info.model,
          specialtyId: sp.specialtyId,
          specialtyContext: sp.specialtyContext,
          clientGeminiKeys: info.clientGeminiKeys,
          clientParallelKey: info.clientParallelKey,
          clientExaKey: info.clientExaKey,
          clientNcbiKey: info.clientNcbiKey,
          clientSerperKey: info.clientSerperKey,
          clientTavilyKey: info.clientTavilyKey
        }, body))
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || data.error) throw new Error(data.error || ('HTTP ' + r.status));
      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  function fileToBase64Image(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const res = String(reader.result || '');
        const comma = res.indexOf(',');
        if (comma === -1) return reject(new Error('تصویر معتبر نیست'));
        resolve({ mimeType: file.type || 'image/jpeg', base64: res.slice(comma + 1) });
      };
      reader.onerror = () => reject(new Error('خطا در خواندن تصویر'));
      reader.readAsDataURL(file);
    });
  }

  function openSmartCopilotModal() {
    let activeAbort = null;
    let voiceCtrl = null;
    let extractedPayload = null;
    const DRAFT_KEY = 'V39_COPILOT_VOICE_DRAFT';

    openModal('دستیار صوتی و تصویری پر کردن خودکار پرونده', ''
      + '<div style="display:flex;gap:6px;margin-bottom:10px;">'
      + '  <button type="button" class="v39-btn primary" id="v39CopTabVoice" style="flex:1;">گزارش صوتی / متنی</button>'
      + '  <button type="button" class="v39-btn" id="v39CopTabPhoto" style="flex:1;">اسکن عکس (آزمایش/مانیتور/اردر)</button>'
      + '</div>'
      + '<div id="v39CopVoicePane">'
      + '  <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">'
      + '    <button type="button" class="v39-btn" id="v39CopMicBtn" style="flex:1;min-width:165px;">شروع ضبط ویس فارسی</button>'
      + '    <select id="v39CopStage" style="flex:1;min-width:110px;"><option value="dur">حین بستری</option><option value="adm">بدو ورود</option><option value="dis">ترخیص</option></select>'
      + '    <button type="button" class="v39-btn" id="v39CopClearVoice" title="پاک کردن متن" style="padding:0 10px;">پاک کردن</button>'
      + '  </div>'
      + '  <textarea id="v39CopTranscript" rows="4" placeholder="شرح بالینی را بگویید یا بنویسید؛ مثلاً: بیمار تخت ۴ با درد سینه، فشار ۱۴۰ روی ۸۵، نبض ۹۶، اکسیژن ۹۵ درصد، یک عدد TNG زیرزبانی و ۵۰۰۰ واحد هپارین تزریق شد..."></textarea>'
      + '  <div id="v39CopInterim" style="display:none;margin-top:6px;padding:6px 10px;border-radius:8px;background:var(--v39-surface-2);border:1px dashed var(--v39-border);font-size:12px;color:var(--v39-muted);line-height:1.6;"></div>'
      + '  <div id="v39CopVoiceHint" style="margin-top:5px;font-size:11px;color:var(--v39-muted);">ذخیره خودکار در حافظه آفلاین دستگاه · حین ضبط می‌توانید هر کلمه را ویرایش یا حذف کنید بدون اینکه متن پاک‌شده برگردد.</div>'
      + '  <button type="button" class="v39-btn primary" id="v39CopRunVoice" style="width:100%;margin-top:8px;">تبدیل هوشمند به گزارش رسمی و استخراج دارو</button>'
      + '</div>'
      + '<div id="v39CopPhotoPane" style="display:none;">'
      + '  <div class="form-group"><label for="v39CopPhotoMode">نوع مدرک تصویری</label>'
      + '    <select id="v39CopPhotoMode">'
      + '      <option value="order_kardex">اردر دست‌نویس پزشک / کاردکس</option>'
      + '      <option value="vitals_monitor">صفحه مانیتور علائم حیاتی</option>'
      + '      <option value="lab_abg">برگه آزمایشگاه / ABG</option>'
      + '      <option value="radiology_echo">اکوکاردیوگرافی / رادیولوژی / آنژیو</option>'
      + '    </select>'
      + '  </div>'
      + '  <input type="file" id="v39CopPhotoFile" accept="image/*" capture="environment" style="margin-bottom:8px;">'
      + '  <button type="button" class="v39-btn primary" id="v39CopRunPhoto" style="width:100%;">اسکن و استخراج ساختاریافته</button>'
      + '</div>'
      + '<div id="v39CopStatus" style="display:none;margin-top:10px;padding:10px;border-radius:10px;background:var(--v39-surface-2);font-size:12px;">'
      + '  <span id="v39CopStatusTxt">در حال پردازش...</span>'
      + '  <button type="button" class="v39-btn danger" id="v39CopCancelReq" style="margin-top:8px;width:100%;">لغو درخواست</button>'
      + '</div>'
      + '<div id="v39CopPreview" style="display:none;margin-top:12px;border-top:1px solid var(--v39-border);padding-top:10px;">'
      + '  <label for="v39CopFormalEdit">پیش‌نمایش قابل ویرایش متن رسمی پرونده</label>'
      + '  <textarea id="v39CopFormalEdit" rows="4" style="margin-bottom:8px;"></textarea>'
      + '  <div id="v39CopExtractedMeta" style="font-size:12px;color:var(--v39-muted);margin-bottom:8px;"></div>'
      + '  <div id="v39CopDrugAlert"></div>'
      + '  <button type="button" class="v39-btn primary" id="v39CopApplyBtn" style="width:100%;margin-top:8px;">تایید و تزریق خودکار به پرونده و کاردکس</button>'
      + '</div>', () => {
        if (activeAbort) activeAbort.abort();
        if (voiceCtrl) { try { voiceCtrl.destroy(); } catch (e) {} voiceCtrl = null; }
      });

    const tabV = document.getElementById('v39CopTabVoice');
    const tabP = document.getElementById('v39CopTabPhoto');
    const paneV = document.getElementById('v39CopVoicePane');
    const paneP = document.getElementById('v39CopPhotoPane');
    tabV.onclick = () => { paneV.style.display = 'block'; paneP.style.display = 'none'; tabV.classList.add('primary'); tabP.classList.remove('primary'); };
    tabP.onclick = () => { paneP.style.display = 'block'; paneV.style.display = 'none'; tabP.classList.add('primary'); tabV.classList.remove('primary'); };

    const micBtn = document.getElementById('v39CopMicBtn');
    const trEl = document.getElementById('v39CopTranscript');
    const interimEl = document.getElementById('v39CopInterim');
    const clearBtn = document.getElementById('v39CopClearVoice');

    voiceCtrl = Core.createVoiceDictation({
      target: trEl,
      interimEl: interimEl,
      draftStorageKey: DRAFT_KEY,
      onState: (st, info) => {
        if (!micBtn) return;
        if (st === 'recording') {
          micBtn.classList.add('danger');
          micBtn.textContent = '⏹ توقف ضبط (' + (info.elapsed || '00:00') + ')';
        } else if (st === 'reconnecting') {
          micBtn.classList.add('danger');
          micBtn.textContent = 'در حال اتصال مجدد...';
        } else {
          micBtn.classList.remove('danger');
          micBtn.textContent = 'شروع ضبط ویس فارسی';
          if ((st === 'error' || st === 'unsupported') && info && info.message) {
            toast(info.message);
          }
        }
      }
    });

    const savedDraft = voiceCtrl.loadDraft();
    if (savedDraft && trEl && !trEl.value.trim()) {
      trEl.value = savedDraft;
    }

    micBtn.onclick = () => {
      if (voiceCtrl) voiceCtrl.toggle();
    };

    if (clearBtn) {
      clearBtn.onclick = () => {
        if (voiceCtrl) voiceCtrl.clear();
        const prev = document.getElementById('v39CopPreview');
        if (prev) prev.style.display = 'none';
        toast('متن پیش‌نویس پاک شد');
      };
    }

    const showStatus = (show, msg) => {
      const st = document.getElementById('v39CopStatus');
      const tx = document.getElementById('v39CopStatusTxt');
      if (st) st.style.display = show ? 'block' : 'none';
      if (tx && msg) tx.textContent = msg;
    };

    const showPreview = (formalText, procedures, vitals, extraNote) => {
      extractedPayload = { procedures: procedures || [], vitals: vitals || null };
      document.getElementById('v39CopPreview').style.display = 'block';
      document.getElementById('v39CopFormalEdit').value = formalText || '';
      const metaParts = [];
      if (procedures && procedures.length) metaParts.push('دارو/اقدام استخراج‌شده: ' + procedures.map((p) => p.text).join('، '));
      if (vitals && Object.values(vitals).some((x) => x != null && x !== '')) {
        metaParts.push('علائم حیاتی شناسایی‌شده: ' + Object.entries(vitals).filter(([, v]) => v != null && v !== '').map(([k, v]) => k.toUpperCase() + '=' + v).join(' · '));
      }
      if (extraNote) metaParts.push(extraNote);
      document.getElementById('v39CopExtractedMeta').textContent = metaParts.join(' | ');

      const combinedDrugs = (procedures || []).map((p) => p.text).join(' , ') + ' , ' + collectActiveReportDrugText();
      const hits = Core.checkDrugInteractions(combinedDrugs);
      const alertBox = document.getElementById('v39CopDrugAlert');
      if (hits.length) {
        alertBox.innerHTML = '<div class="v39-drug-shield has-crit" style="margin:6px 0;"><b>هشدار ایمنی روی داروهای استخراج‌شده:</b> ' + esc(hits.map((h) => h.title).join(' · ')) + '</div>';
      } else {
        alertBox.innerHTML = '';
      }
    };

    document.getElementById('v39CopCancelReq').onclick = () => {
      if (activeAbort) { activeAbort.abort(); activeAbort = null; }
      showStatus(false);
      toast('درخواست لغو شد');
    };

    document.getElementById('v39CopRunVoice').onclick = async () => {
      if (voiceCtrl && voiceCtrl.isActive()) voiceCtrl.stop('stopped');
      const transcript = trEl.value.trim();
      if (!transcript) { toast('ابتدا متن یا ویس بالینی را وارد کنید'); return; }
      const stage = document.getElementById('v39CopStage').value;

      // Offline-first fallback when device has no internet (always free)
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        const localRes = Core.extractClinicalVoiceOffline(transcript, stage);
        showPreview(localRes.formalChartFa, localRes.procedures, localRes.vitals, 'پردازش آفلاین روی دستگاه (بدون نیاز به اینترنت)');
        toast('آفلاین: علائم حیاتی و داروها به‌صورت محلی استخراج شدند');
        return;
      }

      if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
        if (!window.V52Billing.requireFeature('ai_voice_copilot')) return;
      }

      activeAbort = new AbortController();
      showStatus(true, 'در حال تبدیل گفتار به نثر رسمی برگ گزارش و استخراج داروها...');
      try {
        const res = await postClinicalApi('/webhook/voice-to-chart', {
          transcript,
          stage
        }, activeAbort.signal);
        const d = res.data || {};
        showPreview(d.formalChartFa || transcript, Array.isArray(d.procedures) ? d.procedures : [], d.vitals || null, 'پاسخ از ' + (res.via || 'Gemini'));
      } catch (e) {
        if (e.name !== 'AbortError') {
          const localRes = Core.extractClinicalVoiceOffline(transcript, stage);
          showPreview(localRes.formalChartFa, localRes.procedures, localRes.vitals, 'حالت پشتیبان آفلاین (عدم دسترسی به سرور)');
          toast('ارتباط آنلاین برقرار نشد؛ پردازش آفلاین روی دستگاه انجام شد');
        }
      } finally {
        activeAbort = null;
        showStatus(false);
      }
    };

    document.getElementById('v39CopRunPhoto').onclick = async () => {
      const inp = document.getElementById('v39CopPhotoFile');
      const file = inp && inp.files && inp.files[0];
      if (!file) { toast('ابتدا عکس مدرک را انتخاب کنید'); return; }
      if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
        if (!window.V52Billing.requireFeature('ai_voice_copilot', 'اسکن هوشمند تصویر آزمایش/مانیتور/اردر')) return;
      }
      const mode = document.getElementById('v39CopPhotoMode').value;
      activeAbort = new AbortController();
      showStatus(true, 'در حال اسکن هوشمند تصویر و استخراج فیلدهای بالینی...');
      try {
        const img = await fileToBase64Image(file);
        const res = await postClinicalApi('/webhook/extract-fields', { mode, images: [img] }, activeAbort.signal);
        const d = res.data || {};
        if (mode === 'order_kardex') {
          const procs = (Array.isArray(d.orders) ? d.orders : []).map((o) => ({
            time: o.time || '',
            text: (o.needsDoubleCheck ? '[دبل‌چک] ' : '') + (o.drugLine || '')
          })).filter((p) => p.text);
          showPreview(d.summaryFa || '', procs, null, 'تعداد دستورات استخراج‌شده: ' + procs.length);
        } else if (mode === 'vitals_monitor') {
          const v = {
            bp: (d.bp_sys && d.bp_dia) ? (d.bp_sys + '/' + d.bp_dia) : (d.bp_sys || null),
            hr: d.hr, rr: d.rr, spo2: d.spo2, temp: d.temp
          };
          const line = 'علائم حیاتی ثبت‌شده از مانیتور: ' + Object.entries(v).filter(([, val]) => val != null).map(([k, val]) => k.toUpperCase() + ': ' + val).join('، ') + (d.rhythm ? (' | ریتم: ' + d.rhythm) : '') + (d.notesFa ? (' — ' + d.notesFa) : '');
          showPreview(line, [], v, '');
        } else {
          showPreview(d.summaryFa || d.abgInterpretationFa || '', [], null, Array.isArray(d.panicFlags) && d.panicFlags.length ? ('مقادیر بحرانی: ' + d.panicFlags.join('، ')) : '');
        }
      } catch (e) {
        if (e.name !== 'AbortError') toast('❌ ' + e.message);
      } finally {
        activeAbort = null;
        showStatus(false);
      }
    };

    document.getElementById('v39CopApplyBtn').onclick = () => {
      const text = (document.getElementById('v39CopFormalEdit').value || '').trim();
      const stageVal = document.getElementById('v39CopStage')?.value || 'dur';
      const targetId = stageVal === 'adm' ? 'rep_adm_notes' : (stageVal === 'dis' ? 'rep_dis_notes' : 'rep_dur_notes');
      const target = document.getElementById(targetId) || document.getElementById('rep_dur_notes') || document.getElementById('rep_adm_notes');
      if (target && text) {
        target.value = target.value.trim() ? (target.value.trim() + '\n' + text) : text;
        target.dispatchEvent(new Event('input', { bubbles: true }));
      }
      if (extractedPayload && Array.isArray(extractedPayload.procedures)) {
        const nowT = new Date().toTimeString().slice(0, 5);
        extractedPayload.procedures.forEach((p) => {
          if (p && p.text && typeof window.repAddCustomProcedure === 'function') {
            window.repAddCustomProcedure(p.text, p.time || nowT, true, true);
          }
        });
      }
      if (extractedPayload && extractedPayload.vitals) {
        const v = extractedPayload.vitals;
        if (v.bp && document.getElementById('rep_dur_bp')) document.getElementById('rep_dur_bp').value = String(v.bp);
        if (v.hr && document.getElementById('rep_dur_pr')) document.getElementById('rep_dur_pr').value = String(v.hr);
        if (v.rr && document.getElementById('rep_dur_rr')) document.getElementById('rep_dur_rr').value = String(v.rr);
        if (v.spo2 && document.getElementById('rep_dur_spo2')) document.getElementById('rep_dur_spo2').value = String(v.spo2);
        if (v.temp && document.getElementById('rep_dur_t')) document.getElementById('rep_dur_t').value = String(v.temp);
      }
      if (voiceCtrl) voiceCtrl.saveDraft('');
      closeDialog();
      if (typeof window.switchTab === 'function') window.switchTab('report');
      refreshDrugSafetyShield();
      toast('✅ گزارش، علائم و داروها با موفقیت در پرونده درج شدند');
    };
  }

  // --------------------------------------------------------------------------
  // 7. Offline QR Shift Handover (Zero-CDN Pure-JS QR Generator + Scanner)
  // --------------------------------------------------------------------------
  function buildCurrentShiftHandoverData() {
    return {
      shift: document.getElementById('shift')?.value || 'صبح',
      date: new Date().toLocaleDateString('fa-IR'),
      total: parseInt(document.getElementById('total')?.value, 10) || getBeds().length,
      discharge: parseInt(document.getElementById('discharges')?.value || document.getElementById('discharge')?.value, 10) || 0,
      challenges: (document.getElementById('challenges')?.value || '').trim(),
      beds: getBeds()
    };
  }

  function openQrHandoverModal() {
    if (window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature('qr_handover')) return;
    }
    let mediaStream = null;
    let scanActive = false;

    const stopCam = () => {
      scanActive = false;
      if (mediaStream) {
        mediaStream.getTracks().forEach((t) => { try { t.stop(); } catch (e) {} });
        mediaStream = null;
      }
    };

    const code = Core.encodeShiftTransfer(buildCurrentShiftHandoverData());
    const qrSvg = Core.qrToSvg(code, 224);

    openModal('تحویل شیفت آفلاین با کد QR', ''
      + '<div style="display:flex;gap:6px;margin-bottom:12px;">'
      + '  <button type="button" class="v39-btn primary" id="v39QrTabSend" style="flex:1;">ارسال شیفت (ساخت QR)</button>'
      + '  <button type="button" class="v39-btn" id="v39QrTabRecv" style="flex:1;">دریافت شیفت (اسکن / کد)</button>'
      + '</div>'
      + '<div id="v39QrSendPane">'
      + '  <div style="font-size:12px;color:var(--v39-muted);margin-bottom:8px;">پرستار شیفت بعد می‌تواند این کد QR را بدون نیاز به اینترنت اسکن کند یا کد فشرده را وارد نماید.</div>'
      + (qrSvg
        ? ('<div class="v39-qr-box">' + qrSvg + '</div>')
        : '<div style="padding:10px;border-radius:10px;background:var(--v39-surface-2);font-size:12px;margin-bottom:8px;">حجم داده‌های شیفت از ظرفیت یک کد QR بیشتر است؛ از دکمه «کپی کد فشرده» برای ارسال مستقیم استفاده کنید.</div>')
      + '  <textarea id="v39QrCodeOut" rows="2" readonly dir="ltr" style="font-size:11px;font-family:monospace;margin-bottom:8px;">' + esc(code) + '</textarea>'
      + '  <button type="button" class="v39-btn primary" id="v39QrCopyBtn" style="width:100%;">کپی کد تحویل شیفت (CW39)</button>'
      + '</div>'
      + '<div id="v39QrRecvPane" style="display:none;">'
      + '  <div style="display:flex;gap:6px;margin-bottom:8px;flex-wrap:wrap;">'
      + '    <button type="button" class="v39-btn primary" id="v39QrStartCam">اسکن با دوربین گوشی</button>'
      + '    <label class="v39-btn" style="margin:0;cursor:pointer;">اسکن از عکس گالری<input type="file" id="v39QrImgFile" accept="image/*" style="display:none;"></label>'
      + '  </div>'
      + '  <video id="v39QrVideo" playsinline muted style="display:none;width:100%;max-height:220px;border-radius:10px;background:#000;margin-bottom:8px;"></video>'
      + '  <label for="v39QrPasteInp">یا کد تحویل شیفت (CW39:...) را اینجا جای‌گذاری کنید</label>'
      + '  <textarea id="v39QrPasteInp" rows="3" dir="ltr" placeholder="CW39:..."></textarea>'
      + '  <button type="button" class="v39-btn" id="v39QrDecodeBtn" style="width:100%;margin-top:6px;">بررسی و پیش‌نمایش بسته دریافتی</button>'
      + '  <div id="v39QrPreviewBox" style="display:none;margin-top:10px;padding:10px;border-radius:10px;background:var(--v39-surface-2);border:1px solid var(--v39-border);font-size:12.5px;"></div>'
      + '</div>', stopCam);

    const tabS = document.getElementById('v39QrTabSend');
    const tabR = document.getElementById('v39QrTabRecv');
    const paneS = document.getElementById('v39QrSendPane');
    const paneR = document.getElementById('v39QrRecvPane');
    tabS.onclick = () => { stopCam(); paneS.style.display = 'block'; paneR.style.display = 'none'; tabS.classList.add('primary'); tabR.classList.remove('primary'); };
    tabR.onclick = () => { paneR.style.display = 'block'; paneS.style.display = 'none'; tabR.classList.add('primary'); tabS.classList.remove('primary'); };

    document.getElementById('v39QrCopyBtn').onclick = () => {
      if (typeof window.copyTextReliable === 'function') window.copyTextReliable(code, '✅ کد تحویل شیفت کپی شد');
      else if (navigator.clipboard) navigator.clipboard.writeText(code).then(() => toast('✅ کد کپی شد')).catch(() => {});
    };

    const previewDecoded = (rawStr) => {
      const dec = Core.decodeShiftTransfer(rawStr);
      const box = document.getElementById('v39QrPreviewBox');
      if (!dec.ok) {
        toast('❌ ' + dec.error);
        return;
      }
      const d = dec.data;
      box.style.display = 'block';
      box.innerHTML = ''
        + '<div><b>بسته تحویل شیفت ' + esc(d.shift) + ' (' + esc(d.date) + ')</b></div>'
        + '<div style="margin-top:4px;color:var(--v39-muted);">تعداد کل: ' + d.total + ' · ترخیص: ' + d.discharge + ' · تخت‌های CCU: ' + d.beds.length + '</div>'
        + (d.challenges ? ('<div style="margin-top:6px;">چالش‌ها: ' + esc(d.challenges) + '</div>') : '')
        + (d.beds.length ? ('<div style="margin-top:6px;">تخت‌ها: ' + esc(d.beds.map((b) => 'تخت ' + b.no + ' (' + b.name + ')').join('، ')) + '</div>') : '')
        + '<button type="button" class="v39-btn primary" id="v39QrMergeBtn" style="width:100%;margin-top:10px;">ادغام ایمن در داشبورد CCU و آرشیو</button>';

      document.getElementById('v39QrMergeBtn').onclick = () => {
        if (d.beds.length) {
          const curBeds = getBeds();
          const map = new Map(curBeds.map((b) => [String(b.no), b]));
          d.beds.forEach((b) => map.set(String(b.no), b));
          saveBeds(Array.from(map.values()));
        }
        const db = safeLSGet(LS_KEYS.REPORTS, []);
        if (Array.isArray(db)) {
          db.unshift({
            id: Date.now(),
            date: d.date + ' (دریافت QR)',
            shift: d.shift || 'صبح',
            total: d.total,
            discharges: d.discharge,
            discharge: d.discharge,
            challenges: d.challenges,
            categories: {}
          });
          safeLSSet(LS_KEYS.REPORTS, db);
        }
        if (d.challenges && document.getElementById('challenges') && !document.getElementById('challenges').value.trim()) {
          document.getElementById('challenges').value = d.challenges;
        }
        closeDialog();
        toast('✅ بسته تحویل شیفت با موفقیت ادغام شد');
      };
    };

    document.getElementById('v39QrDecodeBtn').onclick = () => {
      previewDecoded(document.getElementById('v39QrPasteInp').value);
    };

    document.getElementById('v39QrStartCam').onclick = async () => {
      if (!('BarcodeDetector' in window) || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        toast('اسکنر زنده دوربین در این مرورگر فعال نیست؛ کد CW39 را جای‌گذاری کنید.');
        return;
      }
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        mediaStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        const video = document.getElementById('v39QrVideo');
        video.srcObject = mediaStream;
        video.style.display = 'block';
        await video.play();
        scanActive = true;
        const tick = async () => {
          if (!scanActive) return;
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length && codes[0].rawValue) {
              stopCam();
              video.style.display = 'none';
              document.getElementById('v39QrPasteInp').value = codes[0].rawValue;
              previewDecoded(codes[0].rawValue);
              return;
            }
          } catch (e) {}
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      } catch (e) {
        toast('امکان دسترسی به دوربین وجود نداشت');
      }
    };

    document.getElementById('v39QrImgFile').onchange = async (ev) => {
      const f = ev.target && ev.target.files && ev.target.files[0];
      if (!f) return;
      if (!('BarcodeDetector' in window)) {
        toast('تشخیص QR از تصویر در این مرورگر پشتیبانی نمی‌شود؛ کد CW39 را وارد کنید.');
        return;
      }
      try {
        const bmp = await createImageBitmap(f);
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const codes = await detector.detect(bmp);
        if (codes && codes.length && codes[0].rawValue) {
          document.getElementById('v39QrPasteInp').value = codes[0].rawValue;
          previewDecoded(codes[0].rawValue);
        } else {
          toast('کد QR معتبری در تصویر یافت نشد');
        }
      } catch (e) {
        toast('خطا در اسکن تصویر QR');
      }
    };
  }

  // --------------------------------------------------------------------------
  // 8. SHA-256 Privacy PIN Upgrade (Migrates Legacy Plaintext PIN Securely)
  // --------------------------------------------------------------------------
  async function hashPin(pin) {
    const clean = String(pin || '').trim();
    if (window.crypto && window.crypto.subtle) {
      const enc = new TextEncoder().encode('cardiac-ward-pin-v39:' + clean);
      const buf = await window.crypto.subtle.digest('SHA-256', enc);
      const hex = Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
      return 'sha256:' + hex;
    }
    return 'v39h:' + btoa('cw39:' + clean);
  }

  async function upgradePinSecurity() {
    const raw = localStorage.getItem(LS_KEYS.PIN) || '';
    if (/^\d{4}$/.test(raw)) {
      const hashed = await hashPin(raw);
      try { localStorage.setItem(LS_KEYS.PIN, hashed); } catch (e) {}
    }

    if (!window.V37) return;
    let pinBuf = '';

    window.V37.savePin = async function () {
      const inp = document.getElementById('v37_pin_new');
      const p = (inp ? inp.value : '').trim();
      if (!/^\d{4}$/.test(p)) { toast('پین باید دقیقاً ۴ رقم عددی باشد'); return; }
      const hashed = await hashPin(p);
      safeLSSet(LS_KEYS.PIN, hashed);
      if (inp) inp.value = '';
      const b = document.getElementById('v37HdrLockBtn');
      if (b) b.style.display = 'inline-flex';
      toast('🔒 قفل پین ۴ رقمی با رمزنگاری SHA-256 فعال شد');
    };

    window.V37.lockNow = function () {
      if (!localStorage.getItem(LS_KEYS.PIN)) { toast('ابتدا در تب تنظیمات یک پین ۴ رقمی ذخیره کنید'); return; }
      pinBuf = '';
      document.querySelectorAll('#v37PinDots span').forEach((s) => s.classList.remove('on'));
      document.getElementById('v37PinOverlay')?.classList.add('open');
    };

    window.V37.pinKey = async function (k) {
      const saved = localStorage.getItem(LS_KEYS.PIN) || '';
      if (k === 'C') pinBuf = '';
      else if (k === 'B') pinBuf = pinBuf.slice(0, -1);
      else if (pinBuf.length < 4) pinBuf += String(k);
      document.querySelectorAll('#v37PinDots span').forEach((s, i) => s.classList.toggle('on', i < pinBuf.length));
      if (pinBuf.length === 4) {
        const candidate = await hashPin(pinBuf);
        const match = (saved === candidate) || (/^\d{4}$/.test(saved) && saved === pinBuf);
        if (match) {
          if (/^\d{4}$/.test(saved)) localStorage.setItem(LS_KEYS.PIN, candidate);
          document.getElementById('v37PinOverlay')?.classList.remove('open');
          pinBuf = '';
          const msg = document.getElementById('v37PinMsg');
          if (msg) msg.textContent = 'پین ۴ رقمی خود را وارد کنید';
        } else {
          const msg = document.getElementById('v37PinMsg');
          if (msg) msg.textContent = '❌ پین اشتباه است؛ دوباره تلاش کنید';
          pinBuf = '';
          document.querySelectorAll('#v37PinDots span').forEach((s) => s.classList.remove('on'));
        }
      }
    };
  }

  // --------------------------------------------------------------------------
  // 9. Patch Legacy UX Gaps (Heparin Button, Error Bridge Prompt, Bottom Nav)
  // --------------------------------------------------------------------------
  function patchLegacyUX() {
    // 1. Auto-center active bottom nav item & refresh CCU/Shield on tab switch
    if (typeof window.switchTab === 'function' && !window.switchTab._v39Wrapped) {
      const origSwitch = window.switchTab;
      const wrapped = function (tabId, el) {
        const ret = origSwitch.call(this, tabId, el);
        const activeNav = el || document.querySelector('.bottom-nav .nav-item[onclick*="\'' + tabId + '\'"]')
          || document.querySelector('.bottom-nav .nav-item[data-tab="' + tabId + '"]')
          || document.querySelector('.bottom-nav .nav-item.active, .bottom-nav .nav-item[class*="-active"]');
        if (activeNav && typeof activeNav.scrollIntoView === 'function') {
          try { activeNav.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); } catch (e) {}
        }
        if (tabId === 'new') renderCcuHub();
        if (tabId === 'report' || tabId === 'meds') refreshDrugSafetyShield();
        if (tabId === 'settings') renderSnapshotsUI();
        return ret;
      };
      wrapped._v39Wrapped = true;
      window.switchTab = wrapped;
    }

    // 2. Replace prompt() in cardiacBridgePromptUrl with in-app promptDialog
    if (typeof window.cardiacBridgePromptUrl === 'function') {
      window.cardiacBridgePromptUrl = async function () {
        const cur = localStorage.getItem('CARDIAC_ERROR_APP_URL_V11') || 'hospital-error-reporter.html';
        const val = await promptDialog('آدرس فایل سامانه خطا', 'آدرس فایل یا URL سامانه ثبت خطا را وارد کنید:', cur, 'hospital-error-reporter.html');
        if (val === null) return;
        const clean = val.trim() || 'hospital-error-reporter.html';
        if (/^javascript:/i.test(clean)) { toast('آدرس نامعتبر است'); return; }
        safeLSSet('CARDIAC_ERROR_APP_URL_V11', clean);
        const inp = document.getElementById('settingsErrorAppUrl');
        if (inp) inp.value = clean;
        if (typeof window.cardiacBridgeClearOfflineFile === 'function') window.cardiacBridgeClearOfflineFile(true);
        if (typeof window.cardiacBridgeReloadFrame === 'function') window.cardiacBridgeReloadFrame();
        toast('✅ آدرس سامانه خطا به‌روزرسانی شد');
      };
    }

    // 3. Hook repAddCustomProcedure & V37.addBed to keep CCU Hub & Drug Shield synced
    if (typeof window.repAddCustomProcedure === 'function' && !window.repAddCustomProcedure._v39Wrapped) {
      const origAddProc = window.repAddCustomProcedure;
      const wrappedProc = function () {
        const r = origAddProc.apply(this, arguments);
        setTimeout(refreshDrugSafetyShield, 60);
        scheduleAutoSnapshot();
        return r;
      };
      wrappedProc._v39Wrapped = true;
      window.repAddCustomProcedure = wrappedProc;
    }

    if (window.V37 && typeof window.V37.addBed === 'function' && !window.V37.addBed._v39Wrapped) {
      const origAddBed = window.V37.addBed;
      window.V37.addBed = function () {
        const r = origAddBed.apply(this, arguments);
        renderCcuHub();
        scheduleAutoSnapshot();
        return r;
      };
      window.V37.addBed._v39Wrapped = true;
    }

    // 4. Sync V37 Heparin Nomogram button (safe click without broken JSON quotes in HTML attribute)
    if (window.V37 && typeof window.V37.calcHeparinNomogram === 'function') {
      const origHep = window.V37.calcHeparinNomogram;
      window.V37.calcHeparinNomogram = function () {
        origHep.apply(this, arguments);
        const out = document.getElementById('v37_hep_out');
        if (!out) return;
        const btn = out.querySelector('button.v37-btn.ok');
        if (btn) {
          const txt = out.querySelector('.v37-alert')?.textContent?.replace(/\s+/g, ' ').trim() || '';
          btn.removeAttribute('onclick');
          btn.onclick = () => {
            if (typeof window.repAddCustomProcedure === 'function' && txt) {
              window.repAddCustomProcedure('تنظیم هپارین: ' + txt, new Date().toTimeString().slice(0, 5), true, false);
              toast('✅ دستور تنظیم هپارین در برگ گزارش ثبت شد');
            }
          };
        }
      };
    }

    // 5. Drift-proof timer refresh on visibilitychange (when returning to Android TWA)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        renderCcuTimers();
        renderCcuHub();
      }
    });
    setInterval(() => {
      if (document.hidden || window.__v49IsScrolling) return;
      const tabNew = document.getElementById('tab-new');
      if (!tabNew || !tabNew.classList.contains('active')) return;
      renderCcuTimers();
    }, 1000);
  }

  // Expose V39 API globally
  window.V39 = {
    version: '39',
    toast,
    confirm: confirmDialog,
    prompt: promptDialog,
    openModal,
    closeDialog,
    openCommandPalette,
    openSmartCopilotModal,
    openQrHandoverModal,
    openBedEditorModal,
    openBedVitalsModal,
    openBedChart,
    renderCcuHub,
    refreshDrugSafetyShield,
    saveAutoSnapshot
  };

  function bootV39() {
    mountHeaderSearchTrigger();
    mountCcuHub();
    mountDrugSafetyShields();
    mountResilientBackupCard();
    patchLegacyUX();
    upgradePinSecurity();
    // Initial snapshot check after boot
    setTimeout(async () => {
      const snaps = await listAutoSnapshots();
      if (!snaps.length) saveAutoSnapshot('اسنپ‌شات اولیه v39');
    }, 3500);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => setTimeout(bootV39, 80));
  } else {
    setTimeout(bootV39, 80);
  }
})();

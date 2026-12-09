/* ============================================================================
 * Multi-Specialty Nursing Super-App v46 — Bespoke Clinical Workspaces
 * Lazy-mounted per active specialty, fully isolated via V46Specialties.store:
 *   - Shared New-Ward Shift Roster & Handover (#tab-ward-shift)
 *   - ICU / CCU:  #tab-icu-vent, #tab-icu-vaso, #tab-icu-scales, #tab-icu-bundles
 *   - Emergency:  #tab-er-triage, #tab-er-code, #tab-er-trauma
 *   - Med-Surg:   #tab-ms-io, #tab-ms-wound, #tab-ms-surg, #tab-ms-insulin
 *   - Pediatrics: #tab-peds-dose, #tab-peds-vitals, #tab-peds-nicu
 * ============================================================================ */
(function () {
  'use strict';

  const Core = window.CardiacCore;
  const esc = (Core && Core.escHtml) ? Core.escHtml : (s) => String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  function S() { return window.V46Specialties; }
  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }

  function insertIntoNursingReport(text) {
    const clean = String(text || '').trim();
    if (!clean) return;
    const dur = document.getElementById('rep_dur_notes') || document.getElementById('rep_adm_notes');
    if (dur) {
      dur.value = dur.value ? (dur.value.trim() + '\n' + clean) : clean;
      dur.dispatchEvent(new Event('input', { bubbles: true }));
      toast('در برگ گزارش پرستاری درج شد');
      if (typeof window.switchTab === 'function') window.switchTab('report');
    } else {
      try { navigator.clipboard.writeText(clean); } catch (e) {}
      toast('متن گزارش کپی شد');
    }
  }

  function ensureTabContainer(id) {
    let el = document.getElementById('tab-' + id);
    if (el) return el;
    el = document.createElement('div');
    el.id = 'tab-' + id;
    el.className = 'container';
    const anchor = document.getElementById('tab-lung3d') || document.getElementById('tab-ccu3d') || document.getElementById('tab-settings');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(el, anchor.nextSibling);
    else document.body.appendChild(el);
    return el;
  }

  const ALL_WORKSPACE_TABS = [
    'ward-shift',
    'icu-vent', 'icu-vaso', 'icu-scales', 'icu-bundles',
    'er-triage', 'er-code', 'er-trauma',
    'ms-io', 'ms-wound', 'ms-surg', 'ms-insulin',
    'peds-dose', 'peds-vitals', 'peds-nicu'
  ];

  // ==========================================================================
  // 0. SHARED PER-SPECIALTY SHIFT STATS & PATIENT ROSTER (#tab-ward-shift)
  // ==========================================================================
  function renderWardShift() {
    const spec = S().getActive();
    const store = S().store;
    const root = ensureTabContainer('ward-shift');
    const beds = store.get('ward_beds', []);
    const list = Array.isArray(beds) ? beds : [];
    const cap = store.getWardBedCount();
    const crit = list.filter((b) => b.risk === 'danger').length;
    const warn = list.filter((b) => b.risk === 'warn').length;
    const handoverNote = store.get('shift_handover_note', '');

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">آمار شیفت و لیست بیماران — ' + esc(spec.nameFa) + '</h2>'
      + '      <p class="v46-ws-sub">داده‌های این بخش کاملاً ایزوله هستند و به‌صورت مستقیم روی نقشه سه‌بعدی (' + cap + ' تخت) نمایش داده می‌شوند.</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v46Open3dFromShift">نقشه سه‌بعدی تخت‌ها</button>'
      + '      <button type="button" class="v46-btn" id="v46ShiftToReport">ارسال خلاصه به گزارش</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-kpi-strip">'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">تخت‌های فعال ثبت‌شده</div><div class="v46-kpi-val">' + list.length + ' / ' + cap + '</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">بیماران بحرانی</div><div class="v46-kpi-val" style="color:#f43f5e;">' + crit + '</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">نیازمند پایش نزدیک</div><div class="v46-kpi-val" style="color:#f59e0b;">' + warn + '</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">تخت خالی</div><div class="v46-kpi-val" style="color:#10b981;">' + Math.max(0, cap - list.length) + '</div></div>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">پذیرش یا ثبت سریع بیمار روی تخت</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>شماره تخت (۱ تا ' + cap + ')</label><input type="number" id="v46ShBedNo" min="1" max="30" value="' + Math.min(cap, list.length + 1) + '"></div>'
      + '        <div class="v46-field"><label>نام بیمار و سن</label><input type="text" id="v46ShName" placeholder="مثلاً آقای مرادی (۵۸س)"></div>'
      + '        <div class="v46-field"><label>تشخیص اصلی</label><input type="text" id="v46ShDx" placeholder="تشخیص بالینی"></div>'
      + '        <div class="v46-field"><label>وضعیت خطر</label><select id="v46ShRisk"><option value="ok">پایدار</option><option value="warn">پایش نزدیک</option><option value="danger">بحرانی</option></select></div>'
      + '        <div class="v46-field"><label>HR (تپش/دقیقه)</label><input type="number" id="v46ShHr" value="84"></div>'
      + '        <div class="v46-field"><label>فشار خون BP</label><input type="text" id="v46ShBp" value="122/76"></div>'
      + '        <div class="v46-field"><label>SpO2 (%)</label><input type="number" id="v46ShSpo2" value="96"></div>'
      + '      </div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v46ShAddBtn">ثبت بیمار در بخش</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">خلاصه تحویل شیفت (Handover)</h3>'
      + '      <div class="v46-field">'
      + '        <label>نکات کلیدی تحویل به شیفت بعد (موارد NPO، آزمایش‌های پیگیری، بیماران بدحال)</label>'
      + '        <textarea id="v46ShNote" placeholder="نکات مهم تحویل شیفت بخش ' + esc(spec.nameFa) + '...">' + esc(handoverNote) + '</textarea>'
      + '      </div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-ok" id="v46ShSaveNoteBtn">ذخیره یادداشت تحویل</button>'
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <h3 class="v46-panel-title">لیست بیماران بستری بخش (' + list.length + ')</h3>'
      + (list.length === 0
          ? '<div class="v46-result-box">هنوز بیماری در این بخش ثبت نشده است. از فرم بالا بیمار اضافه کنید تا در نقشه سه‌بعدی هم نمایش داده شود.</div>'
          : '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>تخت</th><th>بیمار</th><th>تشخیص</th><th>علائم حیاتی</th><th>وضعیت</th><th>عملیات</th></tr></thead><tbody>'
            + list.map((b, i) => '<tr>'
              + '<td><strong>' + esc(b.bedNo) + '</strong></td>'
              + '<td>' + esc(b.name) + '</td>'
              + '<td>' + esc(b.dx) + '</td>'
              + '<td>HR ' + esc(b.hr) + ' · BP ' + esc(b.bp) + ' · SpO2 ' + esc(b.spo2) + '%</td>'
              + '<td style="font-weight:800;color:' + (b.risk === 'danger' ? '#f43f5e' : (b.risk === 'warn' ? '#f59e0b' : '#10b981')) + ';">' + (b.risk === 'danger' ? 'بحرانی' : (b.risk === 'warn' ? 'پایش نزدیک' : 'پایدار')) + '</td>'
              + '<td><button type="button" class="v46-btn" style="min-height:34px;padding:0 10px;" data-v46-del-bed="' + i + '">ترخیص/حذف</button></td>'
              + '</tr>').join('')
            + '</tbody></table></div>')
      + '  </div>'
      + '</div>';

    document.getElementById('v46Open3dFromShift').onclick = () => {
      if (typeof window.switchTab === 'function') window.switchTab('ccu3d');
    };
    document.getElementById('v46ShAddBtn').onclick = () => {
      const no = Math.max(1, Math.min(30, Number(document.getElementById('v46ShBedNo').value) || 1));
      const name = document.getElementById('v46ShName').value.trim() || ('بیمار تخت ' + no);
      const dx = document.getElementById('v46ShDx').value.trim() || 'تحت نظر و پایش بخش';
      const risk = document.getElementById('v46ShRisk').value;
      const hr = Number(document.getElementById('v46ShHr').value) || 82;
      const bp = document.getElementById('v46ShBp').value.trim() || '120/76';
      const spo2 = Number(document.getElementById('v46ShSpo2').value) || 96;
      const next = list.slice();
      next.push({ id: spec.id + '-b-' + Date.now(), bedNo: 'تخت ' + no, bedNum: no, name, dx, risk, hr, bp, spo2 });
      store.set('ward_beds', next);
      if (no > cap) store.setWardBedCount(no);
      toast('بیمار در تخت ' + no + ' ثبت شد');
      renderWardShift();
    };
    document.getElementById('v46ShSaveNoteBtn').onclick = () => {
      store.set('shift_handover_note', document.getElementById('v46ShNote').value);
      toast('یادداشت تحویل شیفت ذخیره شد');
    };
    document.getElementById('v46ShiftToReport').onclick = () => {
      const note = document.getElementById('v46ShNote').value.trim();
      const summary = 'تحویل شیفت بخش ' + spec.nameFa + ': تعداد ' + list.length + ' بیمار بستری (بحرانی: ' + crit + '، پایش نزدیک: ' + warn + '). ' + (note || '');
      insertIntoNursingReport(summary);
    };
    root.querySelectorAll('[data-v46-del-bed]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-v46-del-bed'));
        const next = list.filter((_, i) => i !== idx);
        store.set('ward_beds', next);
        renderWardShift();
      };
    });
  }

  // ==========================================================================
  // 1. ICU / CCU WORKSPACES
  // ==========================================================================
  function renderIcuVent() {
    const root = ensureTabContainer('icu-vent');
    const saved = S().store.get('icu_vent_state', {
      sex: 'male', heightCm: 172, mode: 'AC-VC', vtKg: 6, rr: 16, peep: 8, fio2: 50,
      ph: 7.31, paco2: 54, hco3: 26, pao2: 78
    });

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">دستیار ونتیلاتور، حجم جاری محافظ ریه و تفسیر ABG (ICU)</h2>'
      + '      <p class="v46-ws-sub">محاسبه وزن ایده‌آل (PBW) برای ARDSNet (۶-۸ mL/kg)، تحلیل کامل گازهای خون شریانی و نسبت P/F</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v46IcuOpenLung3d">آزمایشگاه سه‌بعدی ریه و ونتیلاتور</button>'
      + '      <button type="button" class="v46-btn" id="v46IcuVentToRep">درج در برگ گزارش</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تنظیمات ونتیلاتور و محاسبه PBW</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>جنسیت بیمار</label><select id="v46IvSex"><option value="male"' + (saved.sex === 'male' ? ' selected' : '') + '>مرد</option><option value="female"' + (saved.sex === 'female' ? ' selected' : '') + '>زن</option></select></div>'
      + '        <div class="v46-field"><label>قد (cm)</label><input type="number" id="v46IvHt" min="130" max="215" value="' + saved.heightCm + '"></div>'
      + '        <div class="v46-field"><label>هدف حجم جاری (mL/kg PBW)</label><select id="v46IvVtKg"><option value="6"' + (saved.vtKg == 6 ? ' selected' : '') + '>6 mL/kg (ARDS محافظتی)</option><option value="7"' + (saved.vtKg == 7 ? ' selected' : '') + '>7 mL/kg (استاندارد)</option><option value="8"' + (saved.vtKg == 8 ? ' selected' : '') + '>8 mL/kg (ریه سالم)</option></select></div>'
      + '        <div class="v46-field"><label>مد ونتیلاتور</label><select id="v46IvMode"><option' + (saved.mode === 'AC-VC' ? ' selected' : '') + '>AC-VC</option><option' + (saved.mode === 'AC-PC' ? ' selected' : '') + '>AC-PC</option><option' + (saved.mode === 'SIMV' ? ' selected' : '') + '>SIMV</option><option' + (saved.mode === 'PSV / CPAP' ? ' selected' : '') + '>PSV / CPAP</option></select></div>'
      + '        <div class="v46-field"><label>RR (تنفس/دقیقه)</label><input type="number" id="v46IvRr" min="6" max="40" value="' + saved.rr + '"></div>'
      + '        <div class="v46-field"><label>PEEP (cmH2O)</label><input type="number" id="v46IvPeep" min="0" max="24" value="' + saved.peep + '"></div>'
      + '        <div class="v46-field"><label>FiO2 (%)</label><input type="number" id="v46IvFio2" min="21" max="100" value="' + saved.fio2 + '"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v46IvVentKpis"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تفسیر فوری ABG و شاخص اکسیژناسیون (P/F Ratio)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>pH (7.35-7.45)</label><input type="number" step="0.01" id="v46AbgPh" value="' + saved.ph + '"></div>'
      + '        <div class="v46-field"><label>PaCO2 (35-45 mmHg)</label><input type="number" step="0.5" id="v46AbgCo2" value="' + saved.paco2 + '"></div>'
      + '        <div class="v46-field"><label>HCO3 (22-26 mEq/L)</label><input type="number" step="0.5" id="v46AbgHco3" value="' + saved.hco3 + '"></div>'
      + '        <div class="v46-field"><label>PaO2 (80-100 mmHg)</label><input type="number" id="v46AbgO2" value="' + saved.pao2 + '"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46AbgResult"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let lastSummary = '';
    function recalc() {
      const sex = document.getElementById('v46IvSex').value;
      const ht = Math.max(130, Math.min(220, Number(document.getElementById('v46IvHt').value) || 170));
      const vtKg = Number(document.getElementById('v46IvVtKg').value) || 6;
      const mode = document.getElementById('v46IvMode').value;
      const rr = Math.max(6, Number(document.getElementById('v46IvRr').value) || 16);
      const peep = Math.max(0, Number(document.getElementById('v46IvPeep').value) || 5);
      const fio2 = Math.max(21, Math.min(100, Number(document.getElementById('v46IvFio2').value) || 40));
      const ph = Number(document.getElementById('v46AbgPh').value) || 7.4;
      const paco2 = Number(document.getElementById('v46AbgCo2').value) || 40;
      const hco3 = Number(document.getElementById('v46AbgHco3').value) || 24;
      const pao2 = Number(document.getElementById('v46AbgO2').value) || 90;

      S().store.set('icu_vent_state', { sex, heightCm: ht, mode, vtKg, rr, peep, fio2, ph, paco2, hco3, pao2 });

      // Devine Predicted Body Weight (PBW)
      const base = sex === 'female' ? 45.5 : 50;
      const pbw = Math.max(35, base + 0.91 * (ht - 152.4));
      const targetVt = Math.round(pbw * vtKg);
      const mv = ((targetVt * rr) / 1000).toFixed(1);
      const pf = Math.round(pao2 / (fio2 / 100));

      document.getElementById('v46IvVentKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">وزن ایده‌آل (PBW)</div><div class="v46-kpi-val">' + pbw.toFixed(1) + ' kg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">حجم جاری هدف (Vt)</div><div class="v46-kpi-val">' + targetVt + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">تهویه دقیقه‌ای (MV)</div><div class="v46-kpi-val">' + mv + ' L/min</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">شاخص P/F Ratio</div><div class="v46-kpi-val" style="color:' + (pf < 200 ? '#f43f5e' : (pf < 300 ? '#f59e0b' : '#10b981')) + ';">' + pf + '</div></div>';

      let dx = 'تعادل اسید-باز در محدوده طبیعی';
      let cls = 'is-ok';
      let tip = 'ادامه تنظیمات فعلی و پایش EtCO2 و SpO2.';
      if (ph < 7.35) {
        cls = ph < 7.25 ? 'is-danger' : 'is-warn';
        if (paco2 > 45 && hco3 < 22) {
          dx = 'اسیدوز مختلط (تنفسی + متابولیک)';
          tip = 'افزایش تهویه دقیقه‌ای (RR/Vt) و بررسی لاکتات، شکاف آنیونی و پرفیوژن.';
        } else if (paco2 > 45) {
          dx = 'اسیدوز تنفسی ' + (hco3 > 26 ? '(با جبران متابولیک نسبی)' : '(حاد / جبران‌نشده)');
          tip = 'بررسی انسداد لوله تراشه، ساکشن، افزایش RR یا Vt جهت کاهش PaCO2.';
        } else {
          const winter = (1.5 * hco3 + 8).toFixed(1);
          dx = 'اسیدوز متابولیک (PaCO2 مورد انتظار وینتر: ' + winter + ' ± 2)';
          tip = 'بررسی شوک، سپسیس، DKA، نارسایی کلیه و شکاف آنیونی.';
        }
      } else if (ph > 7.45) {
        cls = ph > 7.55 ? 'is-danger' : 'is-warn';
        if (paco2 < 35) {
          dx = 'آلکالوز تنفسی';
          tip = 'کاهش RR ونتیلاتور، بررسی درد، اضطراب، تب یا هیپوکسی بیمار.';
        } else {
          dx = 'آلکالوز متابولیک';
          tip = 'بررسی دیورتیک‌ها، ساکشن NG، پتاسیم و کلر سرم.';
        }
      }

      const ards = pf < 100 ? 'هیپوکسمی شدید (ARDS شدید <100)' : (pf < 200 ? 'هیپوکسمی متوسط (ARDS متوسط 100-200)' : (pf < 300 ? 'هیپوکسمی خفیف (200-300)' : 'اکسیژناسیون مطلوب (>300)'));
      const box = document.getElementById('v46AbgResult');
      box.className = 'v46-result-box ' + cls;
      box.innerHTML = '<strong>تشخیص ABG:</strong> ' + esc(dx)
        + '<br><strong>وضعیت اکسیژناسیون:</strong> ' + esc(ards) + ' (P/F = ' + pf + ')'
        + '<br><strong>اقدام پرستاری ICU:</strong> ' + esc(tip);

      lastSummary = 'بیمار تحت ونتیلاتور مد ' + mode + ' (Vt=' + targetVt + 'mL, RR=' + rr + ', PEEP=' + peep + ', FiO2=' + fio2 + '%)؛ نتیجه ABG: pH=' + ph + ', PaCO2=' + paco2 + ', HCO3=' + hco3 + ', PaO2=' + pao2 + ' (P/F=' + pf + ' — ' + dx + ').';
    }

    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', recalc));
    document.getElementById('v46IcuOpenLung3d').onclick = () => {
      if (typeof window.switchTab === 'function') window.switchTab('lung3d');
    };
    document.getElementById('v46IcuVentToRep').onclick = () => insertIntoNursingReport(lastSummary);
    recalc();
  }

  function renderIcuVaso() {
    const root = ensureTabContainer('icu-vaso');
    const DRUGS = [
      { id: 'norepi', name: 'نوراپی‌نفرین (Levophed)', unit: 'mcg/kg/min', mg: 4, vol: 50, rate: 5, range: '0.02 – 0.5 mcg/kg/min (بیشینه 1-2)', note: 'تزریق ترجیحاً از لاین مرکزی (CVL)؛ پایش دقیق ایسکمی انتهاها و نشت بافتی.' },
      { id: 'epi', name: 'اپی‌نفرین (Adrenaline)', unit: 'mcg/kg/min', mg: 4, vol: 50, rate: 3, range: '0.01 – 0.5 mcg/kg/min', note: 'پایش تاکی‌کاردی، لاکتات و هیپرگلیسمی.' },
      { id: 'dopa', name: 'دوپامین (Dopamine)', unit: 'mcg/kg/min', mg: 200, vol: 50, rate: 6, range: '2 – 20 mcg/kg/min', note: 'دوز 5-10 بتا (اینوتروپ)، >10 آلفا (وازوپرسور)؛ پایش آریتمی.' },
      { id: 'dobut', name: 'دوبوتامین (Dobutamine)', unit: 'mcg/kg/min', mg: 250, vol: 50, rate: 5, range: '2.5 – 20 mcg/kg/min', note: 'اینوتروپ اصلی شوک کاردیوژنیک؛ امکان افت فشار به‌دلیل وازودیلاتاسیون.' },
      { id: 'tng', name: 'نیتروگلیسیرین (TNG)', unit: 'mcg/min', mg: 50, vol: 50, rate: 3, range: '5 – 200 mcg/min', note: 'کنترل درد قفسه سینه و ادم ریه؛ کنتراندیکه در SBP<90 و RV-MI.' },
      { id: 'vaso', name: 'وازوپرسین (Vasopressin)', unit: 'U/min', mg: 20, vol: 50, rate: 4.5, range: '0.01 – 0.04 U/min (ثابت 0.03)', note: 'دوز ثابت در شوک سپتیک مقاوم به نوراپی‌نفرین (غلظت: ۲۰ واحد در ۵۰ سی‌سی).' }
    ];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">محاسبه‌گر دقیق وازوپرسور و اینوتروپ (mcg/kg/min ↔ mL/hr)</h2>'
      + '      <p class="v46-ws-sub">تبدیل دوطرفه سرعت پمپ سرنگ به دوز بالینی و برعکس با غلظت‌های استاندارد ICU ایران</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v46IcuOpenPumpSim">شبیه‌ساز زنده پمپ سرنگ</button>'
      + '      <button type="button" class="v46-btn" id="v46IcuVasoToRep">درج در گزارش</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-btn-row" id="v46VasoPresets">'
      + DRUGS.map((d, i) => '<button type="button" class="v46-btn' + (i === 0 ? ' is-active' : '') + '" data-vaso-idx="' + i + '">' + esc(d.name) + '</button>').join('')
      + '    </div>'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v46VsWt" min="20" max="200" value="75"></div>'
      + '      <div class="v46-field"><label id="v46VsAmtLbl">مقدار دارو در سرنگ (mg)</label><input type="number" step="0.5" id="v46VsMg" value="4"></div>'
      + '      <div class="v46-field"><label>حجم کل سرنگ/سرم (mL)</label><input type="number" step="1" id="v46VsVol" value="50"></div>'
      + '      <div class="v46-field"><label>جهت محاسبه</label><select id="v46VsDir"><option value="rate2dose">از سرعت پمپ (mL/hr) به دوز</option><option value="dose2rate">از دوز هدف به سرعت پمپ (mL/hr)</option></select></div>'
      + '      <div class="v46-field"><label id="v46VsInLbl">سرعت پمپ (mL/hr)</label><input type="number" step="0.01" id="v46VsInput" value="5"></div>'
      + '    </div>'
      + '    <div class="v46-kpi-strip" id="v46VsOutKpis"></div>'
      + '    <div class="v46-result-box" id="v46VsNote"></div>'
      + '  </div>'
      + '</div>';

    let selIdx = 0;
    let lastReport = '';

    function calcVaso() {
      const d = DRUGS[selIdx];
      const wt = Math.max(10, Number(document.getElementById('v46VsWt').value) || 70);
      const amt = Math.max(0.1, Number(document.getElementById('v46VsMg').value) || d.mg);
      const vol = Math.max(1, Number(document.getElementById('v46VsVol').value) || 50);
      const dir = document.getElementById('v46VsDir').value;
      const val = Math.max(0, Number(document.getElementById('v46VsInput').value) || 0);

      document.getElementById('v46VsAmtLbl').textContent = d.unit === 'U/min' ? 'مقدار دارو در سرنگ (Unit)' : 'مقدار دارو در سرنگ (mg)';
      document.getElementById('v46VsInLbl').textContent = dir === 'rate2dose' ? 'سرعت پمپ (mL/hr)' : ('دوز هدف (' + d.unit + ')');

      let rateMlHr = 0;
      let dose = 0;
      let concLabel = '';
      if (d.unit === 'U/min') {
        const concUml = amt / vol;
        concLabel = concUml.toFixed(2) + ' U/mL';
        if (dir === 'rate2dose') {
          rateMlHr = val;
          dose = (rateMlHr * concUml) / 60;
        } else {
          dose = val;
          rateMlHr = (dose * 60) / concUml;
        }
      } else if (d.unit === 'mcg/min') {
        const concMcgMl = (amt * 1000) / vol;
        concLabel = Math.round(concMcgMl) + ' mcg/mL';
        if (dir === 'rate2dose') {
          rateMlHr = val;
          dose = (rateMlHr * concMcgMl) / 60;
        } else {
          dose = val;
          rateMlHr = (dose * 60) / concMcgMl;
        }
      } else {
        const concMcgMl = (amt * 1000) / vol;
        concLabel = Math.round(concMcgMl) + ' mcg/mL';
        if (dir === 'rate2dose') {
          rateMlHr = val;
          dose = (rateMlHr * concMcgMl) / (wt * 60);
        } else {
          dose = val;
          rateMlHr = (dose * wt * 60) / concMcgMl;
        }
      }

      const doseStr = d.unit === 'mcg/min' ? dose.toFixed(1) : dose.toFixed(3);
      document.getElementById('v46VsOutKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">سرعت پمپ سرنگ</div><div class="v46-kpi-val">' + rateMlHr.toFixed(2) + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">دوز دریافتی بیمار</div><div class="v46-kpi-val">' + doseStr + ' ' + d.unit + '</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">غلظت محلول</div><div class="v46-kpi-val">' + concLabel + '</div></div>';

      document.getElementById('v46VsNote').innerHTML = '<strong>محدوده درمانی:</strong> ' + esc(d.range) + '<br><strong>هشدار ایمنی ICU:</strong> ' + esc(d.note);
      lastReport = 'انفوزیون ' + d.name + ' (' + amt + (d.unit === 'U/min' ? 'U' : 'mg') + '/' + vol + 'mL) با سرعت ' + rateMlHr.toFixed(1) + ' mL/hr معادل ' + doseStr + ' ' + d.unit + ' (وزن ' + wt + 'kg) برقرار است.';
    }

    root.querySelectorAll('[data-vaso-idx]').forEach((btn) => {
      btn.onclick = () => {
        selIdx = Number(btn.getAttribute('data-vaso-idx'));
        const d = DRUGS[selIdx];
        document.getElementById('v46VsMg').value = d.mg;
        document.getElementById('v46VsVol').value = d.vol;
        document.getElementById('v46VsDir').value = 'rate2dose';
        document.getElementById('v46VsInput').value = d.rate;
        root.querySelectorAll('[data-vaso-idx]').forEach((b) => b.classList.toggle('is-active', b === btn));
        calcVaso();
      };
    });
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calcVaso));
    document.getElementById('v46IcuOpenPumpSim').onclick = () => {
      if (typeof window.switchTab === 'function') window.switchTab('pump');
    };
    document.getElementById('v46IcuVasoToRep').onclick = () => insertIntoNursingReport(lastReport);
    calcVaso();
  }

  function renderIcuScales() {
    const root = ensureTabContainer('icu-scales');
    const RASS_LEVELS = [
      { v: 4, t: '+4 ستیزه‌جو (Combative)', d: 'پرخاشگر و خطر فوری برای پرسنل' },
      { v: 3, t: '+3 بی‌قرار شدید', d: 'کشیدن لوله تراشه یا کاتترها' },
      { v: 2, t: '+2 بی‌قرار (Agitated)', d: 'حرکات غیرهدفمند مکرر، ناهماهنگی با ونتیلاتور' },
      { v: 1, t: '+1 مضطرب (Restless)', d: 'نگران ولی بدون حرکات تهاجمی' },
      { v: 0, t: '0 هوشیار و آرام (Alert & Calm)', d: 'هدف مطلوب اکثر بیماران' },
      { v: -1, t: '-1 خواب‌آلود (Drowsy)', d: 'بیدار شدن با صدا و تماس چشمی بیش از ۱۰ ثانیه' },
      { v: -2, t: '-2 سدیشن خفیف', d: 'تماس چشمی کمتر از ۱۰ ثانیه با صدا (هدف رایج ICU)' },
      { v: -3, t: '-3 سدیشن متوسط', d: 'حرکت یا باز کردن چشم با صدا بدون تماس چشمی' },
      { v: -4, t: '-4 سدیشن عمیق', d: 'بدون پاسخ به صدا، حرکت با تحریک فیزیکی' },
      { v: -5, t: '-5 غیرقابل بیدار شدن', d: 'عدم پاسخ به صدا و تحریک فیزیکی (CAM-ICU غیرقابل ارزیابی)' }
    ];

    const st = S().store.get('icu_scales_state', { rass: -1, f1: false, f2: false, f3: false, f4: false });

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">ارزیابی سدیشن (RASS) و دلیریوم (CAM-ICU)</h2>'
      + '      <p class="v46-ws-sub">الگوریتم استاندارد ارزیابی سطح آرام‌بخشی و غربالگری دلیریوم در بیماران مراقبت‌های ویژه</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46IcuScalesToRep">درج نتیجه در گزارش پرستاری</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">۱. مقیاس RASS (-5 تا +4)</h3>'
      + '      <div class="v46-checklist" id="v46RassList">'
      + RASS_LEVELS.map((r) => '<button type="button" class="v46-btn' + (st.rass === r.v ? ' is-active' : '') + '" data-rass="' + r.v + '" style="justify-content:space-between;text-align:right;height:auto;padding:10px 12px;white-space:normal;">'
          + '<span><strong>' + esc(r.t) + '</strong><br><small style="color:var(--v46-muted);font-weight:500;">' + esc(r.d) + '</small></span>'
          + '</button>').join('')
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">۲. الگوریتم دلیریوم CAM-ICU</h3>'
      + '      <div class="v46-checklist">'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46Cam1"' + (st.f1 ? ' checked' : '') + '><span>معیار ۱: تغییر حاد وضعیت ذهنی یا نوسان در ۲۴ ساعت اخیر</span></label>'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46Cam2"' + (st.f2 ? ' checked' : '') + '><span>معیار ۲: عدم تمرکز (بیش از ۲ خطا در آزمون SAVEAHAART)</span></label>'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46Cam3"' + (st.f3 ? ' checked' : '') + '><span>معیار ۳: سطح هوشیاری تغییریافته (RASS غیر از صفر)</span></label>'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46Cam4"' + (st.f4 ? ' checked' : '') + '><span>معیار ۴: تفکر آشفته (بیش از ۱ خطا در ۴ پرسش ساده و فرمان)</span></label>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46CamResult"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let summary = '';
    function updateScales() {
      st.f1 = document.getElementById('v46Cam1').checked;
      st.f2 = document.getElementById('v46Cam2').checked;
      st.f3 = st.rass !== 0 ? true : document.getElementById('v46Cam3').checked;
      document.getElementById('v46Cam3').checked = st.f3;
      st.f4 = document.getElementById('v46Cam4').checked;
      S().store.set('icu_scales_state', st);

      const box = document.getElementById('v46CamResult');
      if (st.rass <= -4) {
        box.className = 'v46-result-box is-warn';
        box.innerHTML = '<strong>RASS = ' + st.rass + ' (سدیشن عمیق/کما):</strong> آزمون CAM-ICU در این سطح قابل ارزیابی نیست (UTA). کاهش سدیشن روزانه (SAT) را با پزشک بررسی کنید.';
        summary = 'ارزیابی سدیشن: RASS=' + st.rass + '؛ CAM-ICU غیرقابل ارزیابی (UTA).';
      } else {
        const positive = st.f1 && st.f2 && (st.f3 || st.f4);
        box.className = 'v46-result-box ' + (positive ? 'is-danger' : 'is-ok');
        box.innerHTML = positive
          ? '<strong>CAM-ICU مثبت (دلیریوم فعال):</strong> علل قابل برگشت (هیپوکسی، عفونت، درد، احتباس ادراری، بنزودیازپین) بررسی شود؛ جهت‌یابی مجدد، تنظیم خواب و تحرک زودهنگام انجام شود.'
          : '<strong>CAM-ICU منفی (فاقد دلیریوم در حال حاضر):</strong> ادامه ارزیابی هر شیفت و حفظ الگوی خواب/بیداری.';
        summary = 'ارزیابی ICU: امتیاز RASS=' + (st.rass > 0 ? ('+' + st.rass) : st.rass) + ' و نتیجه CAM-ICU ' + (positive ? 'مثبت (دلیریوم فعال)' : 'منفی') + ' ثبت گردید.';
      }
    }

    root.querySelectorAll('[data-rass]').forEach((btn) => {
      btn.onclick = () => {
        st.rass = Number(btn.getAttribute('data-rass'));
        root.querySelectorAll('[data-rass]').forEach((b) => b.classList.toggle('is-active', b === btn));
        updateScales();
      };
    });
    ['v46Cam1', 'v46Cam2', 'v46Cam3', 'v46Cam4'].forEach((id) => {
      document.getElementById(id).onchange = updateScales;
    });
    document.getElementById('v46IcuScalesToRep').onclick = () => insertIntoNursingReport(summary);
    updateScales();
  }

  function renderIcuBundles() {
    const root = ensureTabContainer('icu-bundles');
    const VAP_ITEMS = [
      'بالا بودن سر تخت بین ۳۰ تا ۴۵ درجه (HOB 30-45°)',
      'شست‌وشوی دهان با کلرهگزیدین ۰.۱۲٪ طبق پروتکل شیفت',
      'وقفه روزانه سدیشن (SAT) و ارزیابی آمادگی جداسازی از ونتیلاتور (SBT)',
      'پروفیلاکسی زخم استرسی (PPI / H2B) در صورت اندیکاسیون',
      'پروفیلاکسی DVT (هپارین / انوکساپارین یا پمپ پنوماتیک)',
      'کنترل فشار کاف لوله تراشه در محدوده ۲۰ تا ۳۰ cmH2O و ساکشن بسته'
    ];
    const CLABSI_ITEMS = [
      'بهداشت دست قبل و بعد از هر دستکاری کاتتر مرکزی (CVL)',
      'ضدعفونی هاب کاتتر با الکل ۷۰٪ یا کلرهگزیدین (Scrub the Hub ۱۵ ثانیه)',
      'سالم، خشک و بدون نشت بودن پانسمان شفاف استریل و ثبت تاریخ تعویض',
      'بررسی روزانه ضرورت ادامه وجود CVL و خروج سریع در صورت عدم نیاز',
      'بررسی محل ورود کاتتر از نظر قرمزی، ترشح، درد یا تب بدون علت'
    ];

    const checked = S().store.get('icu_bundles_checked', {});

    function draw() {
      const vapDone = VAP_ITEMS.filter((_, i) => checked['v' + i]).length;
      const claDone = CLABSI_ITEMS.filter((_, i) => checked['c' + i]).length;
      const pct = Math.round(((vapDone + claDone) / (VAP_ITEMS.length + CLABSI_ITEMS.length)) * 100);

      root.innerHTML = ''
        + '<div class="v46-ws">'
        + '  <div class="v46-ws-head">'
        + '    <div>'
        + '      <h2 class="v46-ws-title">چک‌لیست روزانه باندل‌های پیشگیری از عفونت ICU (VAP & CLABSI)</h2>'
        + '      <p class="v46-ws-sub">انطباق کل شیفت: <strong class="v41-num">' + pct + '%</strong> (VAP: ' + vapDone + '/' + VAP_ITEMS.length + ' · CLABSI: ' + claDone + '/' + CLABSI_ITEMS.length + ')</p>'
        + '    </div>'
        + '    <div class="v46-btn-row">'
        + '      <button type="button" class="v46-btn is-primary" id="v46BndToRep">درج انطباق در گزارش</button>'
        + '      <button type="button" class="v46-btn" id="v46BndReset">شروع شیفت جدید</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-grid-2">'
        + '    <div class="v46-panel">'
        + '      <h3 class="v46-panel-title">باندل پیشگیری از پنومونی ونتیلاتور (VAP Bundle)</h3>'
        + '      <div class="v46-checklist">'
        + VAP_ITEMS.map((txt, i) => '<label class="v46-check-row' + (checked['v' + i] ? ' is-done' : '') + '"><input type="checkbox" data-bnd="v' + i + '"' + (checked['v' + i] ? ' checked' : '') + '><span>' + esc(txt) + '</span></label>').join('')
        + '      </div>'
        + '    </div>'
        + '    <div class="v46-panel">'
        + '      <h3 class="v46-panel-title">باندل پیشگیری از عفونت کاتتر مرکزی (CLABSI Bundle)</h3>'
        + '      <div class="v46-checklist">'
        + CLABSI_ITEMS.map((txt, i) => '<label class="v46-check-row' + (checked['c' + i] ? ' is-done' : '') + '"><input type="checkbox" data-bnd="c' + i + '"' + (checked['c' + i] ? ' checked' : '') + '><span>' + esc(txt) + '</span></label>').join('')
        + '      </div>'
        + '    </div>'
        + '  </div>'
        + '</div>';

      root.querySelectorAll('[data-bnd]').forEach((cb) => {
        cb.onchange = () => {
          checked[cb.getAttribute('data-bnd')] = cb.checked;
          S().store.set('icu_bundles_checked', checked);
          draw();
        };
      });
      document.getElementById('v46BndReset').onclick = () => {
        Object.keys(checked).forEach((k) => delete checked[k]);
        S().store.set('icu_bundles_checked', {});
        draw();
      };
      document.getElementById('v46BndToRep').onclick = () => {
        insertIntoNursingReport('باندل‌های کنترل عفونت ICU چک شد: انطباق VAP ' + vapDone + '/' + VAP_ITEMS.length + ' و CLABSI ' + claDone + '/' + CLABSI_ITEMS.length + ' (' + pct + '%).');
      };
    }
    draw();
  }

  // ==========================================================================
  // 2. EMERGENCY & TRIAGE WORKSPACES
  // ==========================================================================
  function renderErTriage() {
    const root = ensureTabContainer('er-triage');
    const queue = S().store.get('er_triage_queue', []);
    const list = Array.isArray(queue) ? queue : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">دستیار هوشمند تریاژ ۵ سطحی (ESI v4) اورژانس</h2>'
      + '      <p class="v46-ws-sub">الگوریتم تصمیم‌گیری A/B/C/D، بررسی علائم حیاتی ناحیه خطر و صف بیماران تریاژشده</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46EsiToRep">درج تریاژ در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ارزیابی بالینی بیمار</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>نام بیمار / شکایت اصلی</label><input type="text" id="v46EsiName" placeholder="مثلاً درد قفسه سینه / تنگی نفس"></div>'
      + '        <div class="v46-field"><label>تعداد منابع مورد نیاز (آزمایش، عکس، IV، مشاوره)</label><select id="v46EsiRes"><option value="0">۰ منبع (فقط معاینه/نسخه)</option><option value="1">۱ منبع (مثلاً فقط گرافی یا آزمایش)</option><option value="2" selected>۲ منبع یا بیشتر</option></select></div>'
      + '      </div>'
      + '      <div class="v46-checklist">'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46EsiA"><span>نقطه A: نیازمند اقدام فوری نجات‌بخش حیات؟ (ایست قلبی/تنفسی، SpO2<90 شدید، بی‌پاسخی، شوک)</span></label>'
      + '        <label class="v46-check-row"><input type="checkbox" id="v46EsiB"><span>نقطه B: وضعیت پرخطر؟ (درد صدری قلبی، لتارژی/گیجی، دیسترس یا درد شدید NRS≥7)</span></label>'
      + '      </div>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>HR</label><input type="number" id="v46EsiHr" value="92"></div>'
      + '        <div class="v46-field"><label>RR</label><input type="number" id="v46EsiRr" value="18"></div>'
      + '        <div class="v46-field"><label>SpO2 (%)</label><input type="number" id="v46EsiSpo2" value="96"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46EsiResult"></div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v46EsiAddQueue">ثبت در صف تریاژ اورژانس</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">صف بیماران تریاژشده (' + list.length + ')</h3>'
      + (list.length === 0
          ? '<div class="v46-result-box">هنوز بیماری در صف تریاژ ثبت نشده است.</div>'
          : '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>سطح</th><th>بیمار / شکایت</th><th>ساعت</th><th>حذف</th></tr></thead><tbody>'
            + list.map((it, idx) => '<tr>'
              + '<td style="font-weight:900;color:' + it.color + ';">ESI ' + it.level + '</td>'
              + '<td>' + esc(it.name) + '</td>'
              + '<td>' + esc(it.time) + '</td>'
              + '<td><button type="button" class="v46-btn" style="min-height:32px;padding:0 8px;" data-esi-del="' + idx + '">✕</button></td>'
              + '</tr>').join('')
            + '</tbody></table></div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    let curEsi = { level: 3, label: '', color: '#f59e0b', action: '' };
    function calcEsi() {
      const a = document.getElementById('v46EsiA').checked;
      const b = document.getElementById('v46EsiB').checked;
      const res = Number(document.getElementById('v46EsiRes').value);
      const hr = Number(document.getElementById('v46EsiHr').value) || 80;
      const rr = Number(document.getElementById('v46EsiRr').value) || 16;
      const spo2 = Number(document.getElementById('v46EsiSpo2').value) || 98;
      const dangerVitals = hr > 100 || rr > 20 || spo2 < 92;

      if (a) {
        curEsi = { level: 1, label: 'سطح ۱ — احیا (فوری / ۰ دقیقه)', color: '#e11d48', cls: 'is-danger', action: 'انتقال فوری به اتاق احیا (CPR/Resus)، باز کردن راه هوایی و مانیتورینگ کامل.' };
      } else if (b || (res >= 2 && dangerVitals)) {
        curEsi = { level: 2, label: 'سطح ۲ — اورژانسی پرخطر (حداکثر ۱۰ دقیقه)', color: '#ea580c', cls: 'is-danger', action: (dangerVitals && !b ? 'ارتقا به سطح ۲ به‌دلیل علائم حیاتی ناحیه خطر! ' : '') + 'تخت مانیتوردار، ECG ظرف ۱۰ دقیقه و ویزیت فوری پزشک.' };
      } else if (res >= 2) {
        curEsi = { level: 3, label: 'سطح ۳ — فوری (۲ منبع یا بیشتر)', color: '#f59e0b', cls: 'is-warn', action: 'پذیرش در بخش تحت نظر اورژانس، رگ‌گیری و پیگیری آزمایش/تصویربرداری.' };
      } else if (res === 1) {
        curEsi = { level: 4, label: 'سطح ۴ — کم‌فوریت (۱ منبع)', color: '#0284c7', cls: 'is-ok', action: 'مسیر سریع (Fast-Track) اورژانس و انجام یک اقدام تشخیصی.' };
      } else {
        curEsi = { level: 5, label: 'سطح ۵ — غیرفوری (۰ منبع)', color: '#10b981', cls: 'is-ok', action: 'ویزیت سرپایی یا ارجاع به درمانگاه.' };
      }
      const box = document.getElementById('v46EsiResult');
      box.className = 'v46-result-box ' + curEsi.cls;
      box.innerHTML = '<strong style="color:' + curEsi.color + ';">' + esc(curEsi.label) + '</strong><br>' + esc(curEsi.action);
    }

    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calcEsi));
    root.querySelectorAll('input[type="checkbox"]').forEach((el) => el.addEventListener('change', calcEsi));
    document.getElementById('v46EsiAddQueue').onclick = () => {
      const name = document.getElementById('v46EsiName').value.trim() || 'بیمار اورژانس';
      const next = [{ level: curEsi.level, color: curEsi.color, name, time: new Date().toTimeString().slice(0, 5) }, ...list].slice(0, 30);
      S().store.set('er_triage_queue', next);
      toast('بیمار در سطح ESI ' + curEsi.level + ' ثبت شد');
      renderErTriage();
    };
    document.getElementById('v46EsiToRep').onclick = () => {
      const name = document.getElementById('v46EsiName').value.trim() || 'بیمار';
      insertIntoNursingReport('تریاژ اورژانس (' + name + '): ' + curEsi.label + ' — ' + curEsi.action);
    };
    root.querySelectorAll('[data-esi-del]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.getAttribute('data-esi-del'));
        S().store.set('er_triage_queue', list.filter((_, i) => i !== idx));
        renderErTriage();
      };
    });
    calcEsi();
  }

  // Live ER Code Blue CPR Timer & Medication Logger
  const erCodeState = {
    running: false,
    elapsedSec: 0,
    cycleSec: 120,
    epiSec: 0,
    metronomeOn: false,
    timerId: 0,
    metroId: 0,
    logs: []
  };

  function pauseErCodeTimer() {
    if (erCodeState.timerId) { window.clearInterval(erCodeState.timerId); erCodeState.timerId = 0; }
    if (erCodeState.metroId) { window.clearInterval(erCodeState.metroId); erCodeState.metroId = 0; }
    erCodeState.running = false;
    erCodeState.metronomeOn = false;
  }

  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  }

  function renderErCode() {
    const root = ensureTabContainer('er-code');
    if (!erCodeState.logs.length) {
      const saved = S().store.get('er_code_current_logs', []);
      if (Array.isArray(saved)) erCodeState.logs = saved;
    }

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">تایمر زنده کد احیا (Code Blue) و ثبت زمان‌بندی داروها</h2>'
      + '      <p class="v46-ws-sub">شمارش معکوس چرخه ۲ دقیقه‌ای CPR، یادآور صوتی اپی‌نفرین (هر ۳-۵ دقیقه)، مترونوم ۱۱۰ و ثبت دقیق رویدادها</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v46ErCodeToRep">ارسال گزارش کد به پرونده</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-kpi-strip">'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">زمان کل کد احیا</div><div class="v46-kpi-val" id="v46ErTotal">' + fmtMMSS(erCodeState.elapsedSec) + '</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">چک ریتم / تعویض CPR (۲ دقیقه)</div><div class="v46-kpi-val" id="v46ErCycle" style="color:#f59e0b;">' + fmtMMSS(erCodeState.cycleSec) + '</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">زمان از آخرین اپی‌نفرین</div><div class="v46-kpi-val" id="v46ErEpi">' + (erCodeState.epiSec ? fmtMMSS(erCodeState.epiSec) : '--:--') + '</div></div>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-danger" id="v46ErStartBtn">' + (erCodeState.running ? 'توقف موقت کد' : 'شروع کد احیا (Start Code)') + '</button>'
      + '      <button type="button" class="v46-btn" id="v46ErMetroBtn">' + (erCodeState.metronomeOn ? 'توقف مترونوم ۱۱۰' : 'مترونوم ۱۱۰ CPR') + '</button>'
      + '      <button type="button" class="v46-btn is-ok" id="v46ErRoscBtn">ثبت ROSC (بازگشت نبض)</button>'
      + '      <button type="button" class="v46-btn" id="v46ErResetBtn">ریست کد جدید</button>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" data-er-ev="شوک بای‌فازیک 200J داده شد">⚡ شوک 200J</button>'
      + '      <button type="button" class="v46-btn" data-er-ev="اپی‌نفرین 1mg IV + فلاش ۲۰ سی‌سی" data-er-epi="1">💉 اپی‌نفرین 1mg</button>'
      + '      <button type="button" class="v46-btn" data-er-ev="آمیودارون 300mg IV بولوس">💉 آمیودارون 300mg</button>'
      + '      <button type="button" class="v46-btn" data-er-ev="آمیودارون 150mg IV (دوز دوم)">💉 آمیودارون 150mg</button>'
      + '      <button type="button" class="v46-btn" data-er-ev="لوله‌گذاری تراشه (Intubation) و EtCO2 تایید شد">🫁 انتوباسیون</button>'
      + '      <button type="button" class="v46-btn" data-er-ev="چک ریتم و نبض انجام شد">🩺 چک ریتم</button>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v46ErAlertBox">آماده شروع کد احیا. با زدن «شروع کد»، شمارنده ۲ دقیقه‌ای و هشدار اپی‌نفرین فعال می‌شود.</div>'
      + '    <div id="v46ErLogList"></div>'
      + '  </div>'
      + '</div>';

    function paintLogs() {
      const box = document.getElementById('v46ErLogList');
      if (!box) return;
      if (!erCodeState.logs.length) {
        box.innerHTML = '<div style="font-size:12.5px;color:var(--v46-muted);">هنوز اقدامی ثبت نشده است.</div>';
        return;
      }
      box.innerHTML = '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>زمان کد</th><th>اقدام / دارو</th></tr></thead><tbody>'
        + erCodeState.logs.map((l) => '<tr><td>' + esc(l.clock) + '</td><td>' + esc(l.at) + '</td><td>' + esc(l.text) + '</td></tr>').join('')
        + '</tbody></table></div>';
    }

    function addLog(text, isEpi) {
      if (isEpi) erCodeState.epiSec = 1;
      erCodeState.logs.unshift({
        clock: new Date().toTimeString().slice(0, 8),
        at: fmtMMSS(erCodeState.elapsedSec),
        text
      });
      S().store.set('er_code_current_logs', erCodeState.logs);
      paintLogs();
    }

    function syncClockDom() {
      const tEl = document.getElementById('v46ErTotal');
      const cEl = document.getElementById('v46ErCycle');
      const eEl = document.getElementById('v46ErEpi');
      const aEl = document.getElementById('v46ErAlertBox');
      if (tEl) tEl.textContent = fmtMMSS(erCodeState.elapsedSec);
      if (cEl) cEl.textContent = fmtMMSS(erCodeState.cycleSec);
      if (eEl) eEl.textContent = erCodeState.epiSec ? fmtMMSS(erCodeState.epiSec) : '--:--';
      if (aEl && erCodeState.running) {
        if (erCodeState.cycleSec <= 10) {
          aEl.className = 'v46-result-box is-danger';
          aEl.textContent = 'هشدار پایان چرخه ۲ دقیقه: آماده چک ریتم، تعویض ماساژور و در صورت نیاز شوک باشید!';
        } else if (erCodeState.epiSec >= 180) {
          aEl.className = 'v46-result-box is-warn';
          aEl.textContent = 'یادآور اپی‌نفرین: بیش از ۳ دقیقه از آخرین دوز اپی‌نفرین گذشته است.';
        } else {
          aEl.className = 'v46-result-box is-ok';
          aEl.textContent = 'احیا در حال اجراست — عمق ۵ تا ۶ سانتی‌متر، سرعت ۱۰۰ تا ۱۲۰ در دقیقه، حداقل وقفه در ماساژ.';
        }
      }
    }

    document.getElementById('v46ErStartBtn').onclick = () => {
      if (window.V45Audio) window.V45Audio.unlock();
      if (erCodeState.running) {
        pauseErCodeTimer();
        document.getElementById('v46ErStartBtn').textContent = 'ادامه کد احیا';
        return;
      }
      erCodeState.running = true;
      if (erCodeState.elapsedSec === 0) addLog('اعلام کد احیا (Code Blue) و شروع CPR باکیفیت', false);
      document.getElementById('v46ErStartBtn').textContent = 'توقف موقت کد';
      erCodeState.timerId = window.setInterval(() => {
        erCodeState.elapsedSec += 1;
        erCodeState.cycleSec -= 1;
        if (erCodeState.epiSec > 0) erCodeState.epiSec += 1;
        if (erCodeState.cycleSec <= 0) {
          erCodeState.cycleSec = 120;
          if (window.V45Audio) window.V45Audio.playAlarm(true);
          addLog('پایان چرخه ۲ دقیقه‌ای — هشدار چک ریتم و تعویض ماساژور', false);
        }
        if (erCodeState.epiSec === 180 && window.V45Audio) window.V45Audio.playAlarm(false);
        syncClockDom();
      }, 1000);
      syncClockDom();
    };

    document.getElementById('v46ErMetroBtn').onclick = () => {
      if (window.V45Audio) window.V45Audio.unlock();
      if (erCodeState.metronomeOn) {
        if (erCodeState.metroId) window.clearInterval(erCodeState.metroId);
        erCodeState.metroId = 0;
        erCodeState.metronomeOn = false;
        document.getElementById('v46ErMetroBtn').textContent = 'مترونوم ۱۱۰ CPR';
      } else {
        erCodeState.metronomeOn = true;
        let beat = 0;
        document.getElementById('v46ErMetroBtn').textContent = 'توقف مترونوم ۱۱۰';
        erCodeState.metroId = window.setInterval(() => {
          beat += 1;
          if (window.V45Audio) window.V45Audio.playMetronomeTick(beat % 30 === 1);
        }, Math.round(60000 / 110));
      }
    };

    document.getElementById('v46ErRoscBtn').onclick = () => {
      pauseErCodeTimer();
      addLog('بازگشت خودبه‌خودی گردش خون (ROSC) — شروع مراقبت پس از احیا', false);
      toast('ROSC ثبت شد');
      document.getElementById('v46ErStartBtn').textContent = 'شروع کد احیا';
    };

    document.getElementById('v46ErResetBtn').onclick = () => {
      pauseErCodeTimer();
      erCodeState.elapsedSec = 0;
      erCodeState.cycleSec = 120;
      erCodeState.epiSec = 0;
      erCodeState.logs = [];
      S().store.set('er_code_current_logs', []);
      renderErCode();
    };

    root.querySelectorAll('[data-er-ev]').forEach((btn) => {
      btn.onclick = () => {
        if (window.V45Audio) {
          window.V45Audio.unlock();
          if (btn.getAttribute('data-er-ev').includes('شوک')) window.V45Audio.playDefibShock();
        }
        addLog(btn.getAttribute('data-er-ev'), btn.getAttribute('data-er-epi') === '1');
      };
    });

    document.getElementById('v46ErCodeToRep').onclick = () => {
      const txt = 'گزارش کد احیا (مدت ' + fmtMMSS(erCodeState.elapsedSec) + '): ' + erCodeState.logs.slice().reverse().map((l) => '[' + l.clock + '] ' + l.text).join('؛ ');
      insertIntoNursingReport(txt);
    };
    paintLogs();
  }

  function renderErTrauma() {
    const root = ensureTabContainer('er-trauma');
    const REGIONS = [
      { id: 'head', label: 'سر و گردن', pct: 9 },
      { id: 'chest', label: 'قفسه سینه و شکم (قدام)', pct: 18 },
      { id: 'back', label: 'پشت و کمر (خلف)', pct: 18 },
      { id: 'rarm', label: 'دست راست', pct: 9 },
      { id: 'larm', label: 'دست چپ', pct: 9 },
      { id: 'rleg', label: 'پای راست', pct: 18 },
      { id: 'lleg', label: 'پای چپ', pct: 18 },
      { id: 'perineum', label: 'پرینه', pct: 1 }
    ];
    const ABCDE = [
      'A (Airway): راه هوایی باز + محافظت ستون فقرات گردنی (C-Spine Collar)',
      'B (Breathing): سمع دوطرفه ریه، SpO2، رد پنوموتوراکس فشاری',
      'C (Circulation): کنترل خونریزی فعال، ۲ رگ محیطی بزرگ (16-18G)، کراس‌مچ و سرم رینگر',
      'D (Disability): امتیاز GCS، مردمک‌ها و چک قند خون فوری (BS)',
      'E (Exposure): برهنه کردن کامل برای یافتن آسیب مخفی و پیشگیری از هیپوترمی'
    ];
    const sel = S().store.get('er_burn_sel', {});
    const abc = S().store.get('er_abcde_sel', {});

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">تروما ABCDE و محاسبه‌گر سوختگی (قانون ۹ها + فرمول پارکلند)</h2>'
      + '      <p class="v46-ws-sub">ارزیابی اولیه تروما و محاسبه دقیق درصد سطح سوختگی (TBSA) و مایع‌درمانی ۲۴ ساعت اول</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46TrToRep">درج در برگ گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر قانون ۹ها و فرمول پارکلند (4 mL × kg × %TBSA)</h3>'
      + '      <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v46BurnWt" min="10" max="180" value="70"></div>'
      + '      <div class="v46-btn-row" id="v46BurnBtns">'
      + REGIONS.map((r) => '<button type="button" class="v46-btn' + (sel[r.id] ? ' is-active' : '') + '" data-burn-id="' + r.id + '">' + esc(r.label) + ' (' + r.pct + '%)</button>').join('')
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v46BurnKpis"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ارزیابی اولیه تروما (Primary Survey — ABCDE)</h3>'
      + '      <div class="v46-checklist">'
      + ABCDE.map((t, i) => '<label class="v46-check-row' + (abc['a' + i] ? ' is-done' : '') + '"><input type="checkbox" data-abc="a' + i + '"' + (abc['a' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '      </div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let reportTxt = '';
    function recalcBurn() {
      const wt = Math.max(10, Number(document.getElementById('v46BurnWt').value) || 70);
      const tbsa = REGIONS.reduce((acc, r) => acc + (sel[r.id] ? r.pct : 0), 0);
      const total24 = Math.round(4 * wt * tbsa);
      const first8 = Math.round(total24 / 2);
      const hr8 = Math.round(first8 / 8);
      const hr16 = Math.round(first8 / 16);
      document.getElementById('v46BurnKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">وسعت سوختگی (%TBSA)</div><div class="v46-kpi-val" style="color:' + (tbsa >= 20 ? '#f43f5e' : '#f59e0b') + ';">' + tbsa + '%</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">کل سرم رینگر ۲۴h</div><div class="v46-kpi-val">' + total24 + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">۸ ساعت اول (از زمان حادثه)</div><div class="v46-kpi-val">' + hr8 + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">۱۶ ساعت بعدی</div><div class="v46-kpi-val">' + hr16 + ' mL/hr</div></div>';
      const abcCnt = ABCDE.filter((_, i) => abc['a' + i]).length;
      reportTxt = 'ارزیابی تروما ABCDE (' + abcCnt + '/5 تکمیل)؛ سوختگی برآوردی ' + tbsa + '% TBSA (وزن ' + wt + 'kg) — مایع پارکلند ۲۴h: ' + total24 + ' mL (' + hr8 + ' mL/hr در ۸ ساعت اول و ' + hr16 + ' mL/hr در ۱۶ ساعت بعد).';
    }

    root.querySelectorAll('[data-burn-id]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-burn-id');
        sel[id] = !sel[id];
        btn.classList.toggle('is-active', !!sel[id]);
        S().store.set('er_burn_sel', sel);
        recalcBurn();
      };
    });
    root.querySelectorAll('[data-abc]').forEach((cb) => {
      cb.onchange = () => {
        abc[cb.getAttribute('data-abc')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        S().store.set('er_abcde_sel', abc);
        recalcBurn();
      };
    });
    document.getElementById('v46BurnWt').addEventListener('input', recalcBurn);
    document.getElementById('v46TrToRep').onclick = () => insertIntoNursingReport(reportTxt);
    recalcBurn();
  }

  // ==========================================================================
  // 3. MED-SURG WORKSPACES
  // ==========================================================================
  function renderMsIo() {
    const root = ensureTabContainer('ms-io');
    const entries = S().store.get('medsurg_io_log', []);
    const list = Array.isArray(entries) ? entries : [];
    const totalIn = list.filter((e) => e.dir === 'in').reduce((s, e) => s + Number(e.ml || 0), 0);
    const totalOut = list.filter((e) => e.dir === 'out').reduce((s, e) => s + Number(e.ml || 0), 0);
    const balance = totalIn - totalOut;

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">پایش تعادل مایعات (Fluid Intake & Output — I&O)</h2>'
      + '      <p class="v46-ws-sub">ثبت ورودی خوراکی/وریدی و خروجی ادرار، درن و NG با محاسبه بیلان مثبت یا منفی</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v46IoToRep">درج I&O در گزارش</button>'
      + '      <button type="button" class="v46-btn" id="v46IoClear">پاکسازی شیفت</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-kpi-strip">'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">جمع ورودی (Intake)</div><div class="v46-kpi-val" style="color:#38bdf8;">' + totalIn + ' mL</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">جمع خروجی (Output)</div><div class="v46-kpi-val" style="color:#f59e0b;">' + totalOut + ' mL</div></div>'
      + '    <div class="v46-kpi"><div class="v46-kpi-lbl">بیلان خالص (Net Balance)</div><div class="v46-kpi-val" style="color:' + (balance > 1000 || balance < -1000 ? '#f43f5e' : '#10b981') + ';">' + (balance >= 0 ? '+' : '') + balance + ' mL</div></div>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ثبت مورد جدید</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>نوع</label><select id="v46IoDir"><option value="in">ورودی (Intake)</option><option value="out">خروجی (Output)</option></select></div>'
      + '        <div class="v46-field"><label>منبع</label><select id="v46IoSrc"><option>سرم IV</option><option>مایعات PO / گاواژ</option><option>فرآورده خونی</option><option>ادرار (فولی/عادی)</option><option>درن جراحی / هموواک</option><option>NG / استفراغ</option></select></div>'
      + '        <div class="v46-field"><label>حجم (mL)</label><input type="number" id="v46IoMl" min="5" max="5000" value="250"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-primary" id="v46IoAddBtn">افزودن به جدول I&O</button>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تاریخچه ثبت‌شده (' + list.length + ')</h3>'
      + (list.length === 0
          ? '<div class="v46-result-box">موردی ثبت نشده است.</div>'
          : '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>نوع</th><th>منبع</th><th>حجم</th><th>✕</th></tr></thead><tbody>'
            + list.map((e, i) => '<tr><td>' + esc(e.time) + '</td><td style="color:' + (e.dir === 'in' ? '#38bdf8' : '#f59e0b') + ';font-weight:800;">' + (e.dir === 'in' ? 'ورودی' : 'خروجی') + '</td><td>' + esc(e.src) + '</td><td>' + e.ml + ' mL</td><td><button type="button" class="v46-btn" style="min-height:30px;padding:0 8px;" data-io-del="' + i + '">✕</button></td></tr>').join('')
            + '</tbody></table></div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v46IoAddBtn').onclick = () => {
      const dir = document.getElementById('v46IoDir').value;
      const src = document.getElementById('v46IoSrc').value;
      const ml = Math.max(1, Number(document.getElementById('v46IoMl').value) || 0);
      S().store.set('medsurg_io_log', [{ time: new Date().toTimeString().slice(0, 5), dir, src, ml }, ...list]);
      renderMsIo();
    };
    document.getElementById('v46IoClear').onclick = () => {
      S().store.set('medsurg_io_log', []);
      renderMsIo();
    };
    document.getElementById('v46IoToRep').onclick = () => {
      insertIntoNursingReport('تعادل مایعات (I&O): ورودی کل ' + totalIn + ' mL، خروجی کل ' + totalOut + ' mL و بیلان خالص ' + (balance >= 0 ? '+' : '') + balance + ' mL ثبت شد.');
    };
    root.querySelectorAll('[data-io-del]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.getAttribute('data-io-del'));
        S().store.set('medsurg_io_log', list.filter((_, i) => i !== idx));
        renderMsIo();
      };
    });
  }

  function renderMsWound() {
    const root = ensureTabContainer('ms-wound');
    const br = S().store.get('medsurg_braden', { sens: 3, moist: 3, act: 3, mob: 3, nutr: 3, fric: 2 });
    const drains = S().store.get('medsurg_drains', []);
    const dList = Array.isArray(drains) ? drains : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">مقیاس Braden (زخم فشاری) و مدیریت درن / زخم جراحی</h2>'
      + '      <p class="v46-ws-sub">محاسبه امتیاز برادن (۶ تا ۲۳) با اقدامات پیشگیرانه خودکار + پایش پانسمان و درن‌ها</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46BrToRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ارزیابی مقیاس Braden</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>ادراک حسی (۱-۴)</label><select id="v46Br1"><option value="1">۱ (محدود کامل)</option><option value="2">۲ (بسیار محدود)</option><option value="3" selected>۳ (کمی محدود)</option><option value="4">۴ (بدون اختلال)</option></select></div>'
      + '        <div class="v46-field"><label>رطوبت پوست (۱-۴)</label><select id="v46Br2"><option value="1">۱ (مدام مرطوب)</option><option value="2">۲ (اغلب مرطوب)</option><option value="3" selected>۳ (گاه‌به‌گاه)</option><option value="4">۴ (به‌ندرت)</option></select></div>'
      + '        <div class="v46-field"><label>فعالیت (۱-۴)</label><select id="v46Br3"><option value="1">۱ (محدود به تخت)</option><option value="2">۲ (محدود به صندلی)</option><option value="3" selected>۳ (راه‌رفتن گاه‌به‌گاه)</option><option value="4">۴ (راه‌رفتن مکرر)</option></select></div>'
      + '        <div class="v46-field"><label>تحرک (۱-۴)</label><select id="v46Br4"><option value="1">۱ (کاملاً بی‌حرکت)</option><option value="2">۲ (بسیار محدود)</option><option value="3" selected>۳ (کمی محدود)</option><option value="4">۴ (بدون محدودیت)</option></select></div>'
      + '        <div class="v46-field"><label>تغذیه (۱-۴)</label><select id="v46Br5"><option value="1">۱ (بسیار ضعیف)</option><option value="2">۲ (احتمالاً ناکافی)</option><option value="3" selected>۳ (کافی)</option><option value="4">۴ (عالی)</option></select></div>'
      + '        <div class="v46-field"><label>اصطکاک و برش (۱-۳)</label><select id="v46Br6"><option value="1">۱ (مشکل دارد)</option><option value="2" selected>۲ (مشکل بالقوه)</option><option value="3">۳ (مشکل ظاهری ندارد)</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46BrRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ثبت وضعیت درن و زخم</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>محل درن / زخم</label><input type="text" id="v46DrSite" placeholder="مثلاً هموواک شکم / پانسمان ساکروم"></div>'
      + '        <div class="v46-field"><label>نوع ترشح</label><select id="v46DrChar"><option>سروزی (شفاف)</option><option>سروزانژینو (صورتی)</option><option>خونی (Sanguineous)</option><option>چرکی (Purulent)</option><option>خشک و تمیز</option></select></div>'
      + '        <div class="v46-field"><label>حجم تخلیه (mL)</label><input type="number" id="v46DrVol" value="40"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-primary" id="v46DrAddBtn">ثبت درن/پانسمان</button>'
      + (dList.length
          ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>محل</th><th>ترشح</th><th>حجم</th><th>✕</th></tr></thead><tbody>'
            + dList.map((d, i) => '<tr><td>' + esc(d.site) + '</td><td>' + esc(d.char) + '</td><td>' + d.vol + ' mL</td><td><button type="button" class="v46-btn" style="min-height:30px;padding:0 8px;" data-dr-del="' + i + '">✕</button></td></tr>').join('')
            + '</tbody></table></div>'
          : '<div style="font-size:12.5px;color:var(--v46-muted);">هنوز درن یا پانسمانی ثبت نشده است.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v46Br1').value = br.sens;
    document.getElementById('v46Br2').value = br.moist;
    document.getElementById('v46Br3').value = br.act;
    document.getElementById('v46Br4').value = br.mob;
    document.getElementById('v46Br5').value = br.nutr;
    document.getElementById('v46Br6').value = br.fric;

    let brSummary = '';
    function calcBraden() {
      const vals = [1, 2, 3, 4, 5, 6].map((n) => Number(document.getElementById('v46Br' + n).value));
      S().store.set('medsurg_braden', { sens: vals[0], moist: vals[1], act: vals[2], mob: vals[3], nutr: vals[4], fric: vals[5] });
      const sum = vals.reduce((a, b) => a + b, 0);
      let tier = 'بدون ریسک (۱۹-۲۳)', cls = 'is-ok', act = 'پایش روتین پوست هر شیفت.';
      if (sum <= 9) { tier = 'خطر بسیار شدید (≤۹)'; cls = 'is-danger'; act = 'تشک مواج، تغییر پوزیشن هر ۲ ساعت، محافظ پاشنه و مشاوره تغذیه فوری.'; }
      else if (sum <= 12) { tier = 'خطر بالا (۱۰-۱۲)'; cls = 'is-danger'; act = 'تشک مواج و تغییر پوزیشن منظم هر ۲ ساعت با ثبت جدول چرخش.'; }
      else if (sum <= 14) { tier = 'خطر متوسط (۱۳-۱۴)'; cls = 'is-warn'; act = 'تغییر پوزیشن، کنترل رطوبت و بررسی برجستگی‌های استخوانی.'; }
      else if (sum <= 18) { tier = 'خطر خفیف (۱۵-۱۸)'; cls = 'is-warn'; act = 'تشویق به تحرک و مراقبت پوستی.'; }
      const box = document.getElementById('v46BrRes');
      box.className = 'v46-result-box ' + cls;
      box.innerHTML = '<strong>امتیاز Braden: ' + sum + ' / 23 — ' + tier + '</strong><br>' + act;
      brSummary = 'ارزیابی زخم فشاری: امتیاز Braden=' + sum + ' (' + tier + ')؛ ' + act;
    }

    [1, 2, 3, 4, 5, 6].forEach((n) => document.getElementById('v46Br' + n).addEventListener('change', calcBraden));
    document.getElementById('v46DrAddBtn').onclick = () => {
      const site = document.getElementById('v46DrSite').value.trim() || 'درن جراحی';
      const char = document.getElementById('v46DrChar').value;
      const vol = Number(document.getElementById('v46DrVol').value) || 0;
      S().store.set('medsurg_drains', [{ site, char, vol }, ...dList]);
      renderMsWound();
    };
    root.querySelectorAll('[data-dr-del]').forEach((b) => {
      b.onclick = () => {
        const idx = Number(b.getAttribute('data-dr-del'));
        S().store.set('medsurg_drains', dList.filter((_, i) => i !== idx));
        renderMsWound();
      };
    });
    document.getElementById('v46BrToRep').onclick = () => insertIntoNursingReport(brSummary);
    calcBraden();
  }

  function renderMsSurg() {
    const root = ensureTabContainer('ms-surg');
    const PRE = [
      'تایید هویت بیمار با دو شناسه (نام و کد ملی) و دستبند شناسایی',
      'اخذ رضایت‌نامه آگاهانه عمل جراحی و بیهوشی با امضای بیمار و پزشک',
      'علامت‌گذاری صحیح موضع عمل (Site Marking) و تایید سمت راست/چپ',
      'اطمینان از NPO بودن بیمار و خروج پروتز دندان، زیورآلات و لاک ناخن',
      'چک آزمایش‌ها (CBC، PT/INR، کراس‌مچ)، رگ‌گیری مناسب و آنتی‌بیوتیک پروفیلاکسی'
    ];
    const POST = [
      'پایش علائم حیاتی هر ۱۵ دقیقه (ساعت اول) و کنترل راه هوایی و سطح هوشیاری',
      'بررسی پانسمان محل عمل از نظر خونریزی فعال و وضعیت درن‌ها',
      'ارزیابی درد (NRS)، تهوع/استفراغ و تجویز مسکن طبق دستور',
      'کنترل برون‌ده ادراری (اولین ادرار پس از عمل حداکثر ظرف ۶-۸ ساعت)',
      'آموزش سرفه موثر، تنفس عمیق و پیشگیری از DVT (تحرک زودهنگام)'
    ];
    const st = S().store.get('medsurg_surg_check', {});

    function draw() {
      const preCnt = PRE.filter((_, i) => st['pr' + i]).length;
      const postCnt = POST.filter((_, i) => st['po' + i]).length;
      root.innerHTML = ''
        + '<div class="v46-ws">'
        + '  <div class="v46-ws-head">'
        + '    <div>'
        + '      <h2 class="v46-ws-title">چک‌لیست ایمنی جراحی قبل و بعد از عمل (Pre / Post-Op WHO)</h2>'
        + '      <p class="v46-ws-sub">قبل عمل: ' + preCnt + '/' + PRE.length + ' · بعد عمل: ' + postCnt + '/' + POST.length + '</p>'
        + '    </div>'
        + '    <div class="v46-btn-row">'
        + '      <button type="button" class="v46-btn is-primary" id="v46SgToRep">درج در گزارش</button>'
        + '      <button type="button" class="v46-btn" id="v46SgReset">ریست چک‌لیست</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-grid-2">'
        + '    <div class="v46-panel"><h3 class="v46-panel-title">آماده‌سازی قبل از عمل (Pre-Op)</h3><div class="v46-checklist">'
        + PRE.map((t, i) => '<label class="v46-check-row' + (st['pr' + i] ? ' is-done' : '') + '"><input type="checkbox" data-sg="pr' + i + '"' + (st['pr' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
        + '    </div></div>'
        + '    <div class="v46-panel"><h3 class="v46-panel-title">مراقبت پس از عمل (Post-Op)</h3><div class="v46-checklist">'
        + POST.map((t, i) => '<label class="v46-check-row' + (st['po' + i] ? ' is-done' : '') + '"><input type="checkbox" data-sg="po' + i + '"' + (st['po' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
        + '    </div></div>'
        + '  </div>'
        + '</div>';

      root.querySelectorAll('[data-sg]').forEach((cb) => {
        cb.onchange = () => {
          st[cb.getAttribute('data-sg')] = cb.checked;
          S().store.set('medsurg_surg_check', st);
          draw();
        };
      });
      document.getElementById('v46SgReset').onclick = () => {
        Object.keys(st).forEach((k) => delete st[k]);
        S().store.set('medsurg_surg_check', {});
        draw();
      };
      document.getElementById('v46SgToRep').onclick = () => {
        insertIntoNursingReport('چک‌لیست ایمنی جراحی تکمیل شد: قبل عمل (' + preCnt + '/' + PRE.length + ') و مراقبت بعد عمل (' + postCnt + '/' + POST.length + ').');
      };
    }
    draw();
  }

  function renderMsInsulin() {
    const root = ensureTabContainer('ms-insulin');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">دستیار انسولین اصلاحی (Sliding Scale) و پروتکل هیپوگلیسمی</h2>'
      + '      <p class="v46-ws-sub">محاسبه واحد انسولین رگولار/سریع‌الاثر بر اساس قند خون (BS) و حساسیت بیمار (همراه با دبل‌چک پرستاری)</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46InsToRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>قند خون بیمار — BS (mg/dL)</label><input type="number" id="v46InsBs" min="20" max="800" value="235"></div>'
      + '      <div class="v46-field"><label>سطح حساسیت پروتکل</label><select id="v46InsSens"><option value="low">حساس (سالمند، لاغر، نارسایی کلیه)</option><option value="std" selected>معمولی (استاندارد بستری)</option><option value="high">مقاوم (چاقی، کورتون، عفونت شدید)</option></select></div>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v46InsRes"></div>'
      + '  </div>'
      + '</div>';

    let insText = '';
    function calcIns() {
      const bs = Number(document.getElementById('v46InsBs').value) || 0;
      const sens = document.getElementById('v46InsSens').value;
      const box = document.getElementById('v46InsRes');
      if (bs < 70) {
        box.className = 'v46-result-box is-danger';
        box.innerHTML = '<strong>هشدار هیپوگلیسمی (BS = ' + bs + ' mg/dL):</strong> انسولین تزریق نشود! اگر بیمار هوشیار است ۱۵ گرم کربوهیدرات خوراکی؛ در صورت NPO یا کاهش هوشیاری، ۵۰ سی‌سی دکستروز ۵۰٪ وریدی (یا ۲۵ گرم) و چک مجدد BS پس از ۱۵ دقیقه.';
        insText = 'قند خون بیمار ' + bs + ' mg/dL (هیپوگلیسمی)؛ پروتکل هیپوگلیسمی اجرا و اطلاع به پزشک انجام شد.';
        return;
      }
      if (bs <= 150) {
        box.className = 'v46-result-box is-ok';
        box.innerHTML = '<strong>قند خون مطلوب (' + bs + ' mg/dL):</strong> ۰ واحد انسولین اصلاحی.';
        insText = 'قند خون بیمار ' + bs + ' mg/dL بود؛ نیازی به دوز اصلاحی انسولین نبود.';
        return;
      }
      const step = Math.min(5, Math.floor((bs - 151) / 50) + 1);
      const table = { low: [1, 2, 3, 4, 5], std: [2, 4, 6, 8, 10], high: [3, 6, 9, 12, 15] };
      const units = table[sens][step - 1];
      const critical = bs >= 350;
      box.className = 'v46-result-box ' + (critical ? 'is-danger' : 'is-warn');
      box.innerHTML = '<strong>دوز پیشنهادی (پروتکل ' + (sens === 'low' ? 'حساس' : (sens === 'high' ? 'مقاوم' : 'استاندارد')) + '): ' + units + ' واحد انسولین رگولار زیرجلدی (SC)</strong>'
        + '<br>حتماً پیش از تزریق، دستور پزشک و دوز کشیده‌شده با پرستار دوم <strong>دبل‌چک</strong> شود.'
        + (critical ? '<br><strong>هشدار BS ≥ 350:</strong> به پزشک اطلاع دهید و از نظر DKA/HHS (کتون، ABG و پتاسیم) بررسی شود.' : '');
      insText = 'قند خون بیمار ' + bs + ' mg/dL؛ طبق اسلایدینگ اسکیل و دبل‌چک، ' + units + ' واحد انسولین رگولار SC تزریق شد.';
    }
    document.getElementById('v46InsBs').addEventListener('input', calcIns);
    document.getElementById('v46InsSens').addEventListener('change', calcIns);
    document.getElementById('v46InsToRep').onclick = () => insertIntoNursingReport(insText);
    calcIns();
  }

  // ==========================================================================
  // 4. PEDIATRICS & NICU WORKSPACES
  // ==========================================================================
  function renderPedsDose() {
    const root = ensureTabContainer('peds-dose');
    const PEDS_DRUGS = [
      { name: 'استامینوفن (Paracetamol)', mgKg: 15, concMg: 120, concMl: 5, maxSingle: 1000, freq: 'هر ۴ تا ۶ ساعت (حداکثر ۷۵ mg/kg/day)' },
      { name: 'ایبوپروفن (Ibuprofen)', mgKg: 10, concMg: 100, concMl: 5, maxSingle: 400, freq: 'هر ۶ تا ۸ ساعت (بالای ۶ ماه)' },
      { name: 'سفتریاکسون IV (Ceftriaxone)', mgKg: 50, concMg: 100, concMl: 1, maxSingle: 2000, freq: 'هر ۲۴ ساعت (در مننژیت ۱۰۰ mg/kg) — ممنوع در زردی نوزاد!' },
      { name: 'آموکسی‌سیلین (Amoxicillin)', mgKg: 25, concMg: 250, concMl: 5, maxSingle: 1000, freq: 'هر ۸-۱۲ ساعت (معمولاً ۴۵-۹۰ mg/kg/day)' },
      { name: 'اندانسترون IV (Ondansetron)', mgKg: 0.15, concMg: 2, concMl: 1, maxSingle: 4, freq: 'تک‌دوز ضدتهوع آهسته IV' },
      { name: 'اپی‌نفرین احیا (1:10,000)', mgKg: 0.01, concMg: 0.1, concMl: 1, maxSingle: 1, freq: '0.1 mL/kg از محلول رقیق‌شده 1:10,000 هر ۳-۵ دقیقه' }
    ];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">محاسبه‌گر دوز دارویی بر اساس وزن (mg/kg) و مایع نگهدارنده ۴-۲-۱</h2>'
      + '      <p class="v46-ws-sub">محاسبه دقیق میلی‌گرم و حجم رقیق‌سازی (mL) با سقف دوز مجاز + فرمول Holliday-Segar</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46PdToRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-btn-row">'
      + PEDS_DRUGS.map((d, i) => '<button type="button" class="v46-btn' + (i === 0 ? ' is-active' : '') + '" data-pd-idx="' + i + '">' + esc(d.name) + '</button>').join('')
      + '    </div>'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>وزن کودک/نوزاد (kg)</label><input type="number" step="0.1" id="v46PdWt" min="0.5" max="80" value="12"></div>'
      + '      <div class="v46-field"><label>دوز تجویزی (mg/kg/dose)</label><input type="number" step="0.01" id="v46PdMgKg" value="15"></div>'
      + '      <div class="v46-field"><label>غلظت دارو (mg)</label><input type="number" step="0.1" id="v46PdCmg" value="120"></div>'
      + '      <div class="v46-field"><label>در حجم (mL)</label><input type="number" step="0.5" id="v46PdCml" value="5"></div>'
      + '    </div>'
      + '    <div class="v46-kpi-strip" id="v46PdKpis"></div>'
      + '    <div class="v46-result-box" id="v46PdNote"></div>'
      + '  </div>'
      + '</div>';

    let pIdx = 0;
    let repTxt = '';
    function calcPeds() {
      const d = PEDS_DRUGS[pIdx];
      const wt = Math.max(0.5, Number(document.getElementById('v46PdWt').value) || 10);
      const mgKg = Math.max(0, Number(document.getElementById('v46PdMgKg').value) || 0);
      const cmg = Math.max(0.01, Number(document.getElementById('v46PdCmg').value) || 1);
      const cml = Math.max(0.1, Number(document.getElementById('v46PdCml').value) || 1);

      const rawMg = wt * mgKg;
      const capped = rawMg > d.maxSingle;
      const finalMg = Math.min(rawMg, d.maxSingle);
      const volMl = (finalMg * cml) / cmg;

      // Holliday-Segar 4-2-1 maintenance fluid
      let maintHr = 0;
      if (wt <= 10) maintHr = wt * 4;
      else if (wt <= 20) maintHr = 40 + (wt - 10) * 2;
      else maintHr = 60 + (wt - 20) * 1;

      document.getElementById('v46PdKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">دوز هر نوبت</div><div class="v46-kpi-val">' + finalMg.toFixed(finalMg < 1 ? 2 : 1) + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">حجم کشیده‌شده (mL)</div><div class="v46-kpi-val" style="color:var(--v46-accent-2);">' + volMl.toFixed(2) + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">مایع نگهدارنده ۴-۲-۱</div><div class="v46-kpi-val">' + Math.round(maintHr) + ' mL/hr</div></div>';

      const box = document.getElementById('v46PdNote');
      box.className = 'v46-result-box ' + (capped ? 'is-warn' : 'is-ok');
      box.innerHTML = '<strong>دستورالعمل ' + esc(d.name) + ':</strong> ' + esc(d.freq)
        + (capped ? '<br><strong>هشدار سقف دوز:</strong> دوز محاسبه‌شده (' + rawMg.toFixed(1) + ' mg) به سقف مجاز تک‌دوز (' + d.maxSingle + ' mg) محدود شد.' : '')
        + '<br>مایع نگهدارنده ۲۴ ساعته (Holliday-Segar): <strong>' + Math.round(maintHr * 24) + ' mL/24h</strong>.';
      repTxt = 'محاسبه داروی اطفال (وزن ' + wt + 'kg): ' + d.name + ' به میزان ' + finalMg.toFixed(1) + ' mg معادل ' + volMl.toFixed(2) + ' mL (با دبل‌چک پرستاری)؛ مایع نگهدارنده ' + Math.round(maintHr) + ' mL/hr.';
    }

    root.querySelectorAll('[data-pd-idx]').forEach((b) => {
      b.onclick = () => {
        pIdx = Number(b.getAttribute('data-pd-idx'));
        const d = PEDS_DRUGS[pIdx];
        document.getElementById('v46PdMgKg').value = d.mgKg;
        document.getElementById('v46PdCmg').value = d.concMg;
        document.getElementById('v46PdCml').value = d.concMl;
        root.querySelectorAll('[data-pd-idx]').forEach((x) => x.classList.toggle('is-active', x === b));
        calcPeds();
      };
    });
    root.querySelectorAll('input').forEach((el) => el.addEventListener('input', calcPeds));
    document.getElementById('v46PdToRep').onclick = () => insertIntoNursingReport(repTxt);
    calcPeds();
  }

  function renderPedsVitals() {
    const root = ensureTabContainer('peds-vitals');
    const GROUPS = [
      { id: 'neonate', label: 'نوزاد (۰ تا ۲۸ روز)', hr: [100, 165], rr: [30, 60], sbp: [60, 85] },
      { id: 'infant', label: 'شیرخوار (۱ تا ۱۲ ماه)', hr: [100, 155], rr: [30, 50], sbp: [70, 100] },
      { id: 'toddler', label: 'نوپا (۱ تا ۳ سال)', hr: [90, 140], rr: [24, 40], sbp: [80, 105] },
      { id: 'preschool', label: 'پیش‌دبستانی (۳ تا ۶ سال)', hr: [80, 120], rr: [22, 34], sbp: [85, 110] },
      { id: 'school', label: 'سنین مدرسه (۶ تا ۱۲ سال)', hr: [70, 110], rr: [18, 30], sbp: [90, 115] },
      { id: 'teen', label: 'نوجوان (۱۲ تا ۱۸ سال)', hr: [60, 100], rr: [12, 20], sbp: [100, 125] }
    ];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">مرجع و ارزیاب علائم حیاتی نرمال اطفال بر اساس سن</h2>'
      + '      <p class="v46-ws-sub">مقایسه فوری HR، RR و فشار سیستولیک بیمار با محدوده استاندارد هر گروه سنی (PALS)</p>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">چک سریع علائم حیاتی کودک</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>گروه سنی</label><select id="v46PvAge">'
      + GROUPS.map((g, i) => '<option value="' + i + '">' + esc(g.label) + '</option>').join('')
      + '        </select></div>'
      + '        <div class="v46-field"><label>ضربان قلب (HR)</label><input type="number" id="v46PvHr" value="132"></div>'
      + '        <div class="v46-field"><label>تعداد تنفس (RR)</label><input type="number" id="v46PvRr" value="42"></div>'
      + '        <div class="v46-field"><label>فشار سیستولیک (SBP)</label><input type="number" id="v46PvSbp" value="74"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46PvCheck"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">جدول مرجع استاندارد سنی (PALS)</h3>'
      + '      <div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>گروه سنی</th><th>HR</th><th>RR</th><th>SBP</th></tr></thead><tbody>'
      + GROUPS.map((g) => '<tr><td><strong>' + esc(g.label) + '</strong></td><td>' + g.hr[0] + '-' + g.hr[1] + '</td><td>' + g.rr[0] + '-' + g.rr[1] + '</td><td>' + g.sbp[0] + '-' + g.sbp[1] + '</td></tr>').join('')
      + '      </tbody></table></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    function checkPv() {
      const g = GROUPS[Number(document.getElementById('v46PvAge').value) || 0];
      const hr = Number(document.getElementById('v46PvHr').value) || 0;
      const rr = Number(document.getElementById('v46PvRr').value) || 0;
      const sbp = Number(document.getElementById('v46PvSbp').value) || 0;
      const flags = [];
      if (hr > g.hr[1]) flags.push('تاکی‌کاردی (بالاتر از ' + g.hr[1] + ')');
      else if (hr < g.hr[0]) flags.push('برادی‌کاردی (پایین‌تر از ' + g.hr[0] + ' — هشدار هیپوکسی!)');
      if (rr > g.rr[1]) flags.push('تاکی‌پنه (بالاتر از ' + g.rr[1] + ')');
      else if (rr < g.rr[0]) flags.push('برادی‌پنه / دیسترس خستگی تنفسی');
      if (sbp < g.sbp[0]) flags.push('هیپوتانسیون (زیر ' + g.sbp[0] + ' mmHg — نشانه دیررس شوک در کودکان!)');
      const box = document.getElementById('v46PvCheck');
      box.className = 'v46-result-box ' + (flags.length ? 'is-danger' : 'is-ok');
      box.innerHTML = flags.length
        ? ('<strong>یافته‌های غیرطبیعی در گروه ' + esc(g.label) + ':</strong><br>• ' + flags.join('<br>• '))
        : ('<strong>تمام علائم در محدوده طبیعی گروه ' + esc(g.label) + ' قرار دارد.</strong>');
    }
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', checkPv));
    checkPv();
  }

  function renderPedsNicu() {
    const root = ensureTabContainer('peds-nicu');
    const flacc = S().store.get('peds_flacc', { f: 0, l: 0, a: 0, c: 0, co: 0 });
    const photoLog = S().store.get('peds_photo_log', []);
    const pList = Array.isArray(photoLog) ? photoLog : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">پایش فتوتراپی / بیلی‌روبین نوزاد (NICU) و مقیاس درد FLACC</h2>'
      + '      <p class="v46-ws-sub">ارزیابی آستانه فتوتراپی بر اساس سن به ساعت و عوامل خطر (AAP) + سنجش درد غیرکلامی کودکان</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v46NicuToRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">۱. پایش بیلی‌روبین و فتوتراپی نوزاد</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>سن نوزاد (ساعت پس از تولد)</label><input type="number" id="v46BiHr" min="6" max="240" value="48"></div>'
      + '        <div class="v46-field"><label>بیلی‌روبین تام سرم — TSB (mg/dL)</label><input type="number" step="0.1" id="v46BiVal" min="1" max="35" value="14.2"></div>'
      + '        <div class="v46-field"><label>سن بارداری و ریسک</label><select id="v46BiRisk"><option value="low">≥ ۳۸ هفته، بدون ریسک همولیز</option><option value="med" selected>۳۵-۳۷ هفته یا ریسک متوسط (ABO/G6PD)</option><option value="high">نارس < ۳۵ هفته یا همولیز/آسفیکسی</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46BiRes"></div>'
      + '      <div class="v46-btn-row"><button type="button" class="v46-btn is-primary" id="v46BiSaveBtn">ثبت نوبت فتوتراپی / بیلی‌روبین</button></div>'
      + (pList.length
          ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت ثبت</th><th>سن (h)</th><th>TSB</th><th>وضعیت</th></tr></thead><tbody>'
            + pList.slice(0, 8).map((p) => '<tr><td>' + esc(p.clock) + '</td><td>' + p.ageH + 'h</td><td><strong>' + p.tsb + '</strong></td><td>' + esc(p.status) + '</td></tr>').join('')
            + '</tbody></table></div>'
          : '')
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">۲. مقیاس درد FLACC (نوزادان و کودکان ۲ ماه تا ۷ سال)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>F — چهره (Face)</label><select id="v46Fl1"><option value="0">۰ آرام / لبخند</option><option value="1">۱ اخم گاه‌به‌گاه</option><option value="2">۲ اخم مداوم / لرزش چانه</option></select></div>'
      + '        <div class="v46-field"><label>L — پاها (Legs)</label><select id="v46Fl2"><option value="0">۰ حالت طبیعی و راحت</option><option value="1">۱ بی‌قرار / منقبض</option><option value="2">۲ لگد زدن / جمع کردن پاها</option></select></div>'
      + '        <div class="v46-field"><label>A — فعالیت (Activity)</label><select id="v46Fl3"><option value="0">۰ درازکش آرام</option><option value="1">۱ پیچ‌وتاب خوردن</option><option value="2">۲ قوس کمر / سفتی شدید</option></select></div>'
      + '        <div class="v46-field"><label>C — گریه (Cry)</label><select id="v46Fl4"><option value="0">۰ بدون گریه</option><option value="1">۱ ناله یا گریه مقطعی</option><option value="2">۲ گریه پیوسته یا جیغ</option></select></div>'
      + '        <div class="v46-field"><label>C — آرام‌پذیری (Consolability)</label><select id="v46Fl5"><option value="0">۰ راحت و آرام</option><option value="1">۱ با لمس/آغوش آرام می‌شود</option><option value="2">۲ به‌سختی آرام می‌شود</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v46FlRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v46Fl1').value = flacc.f;
    document.getElementById('v46Fl2').value = flacc.l;
    document.getElementById('v46Fl3').value = flacc.a;
    document.getElementById('v46Fl4').value = flacc.c;
    document.getElementById('v46Fl5').value = flacc.co;

    let nicuRep = '';
    let curBiStatus = '';
    function recalcNicu() {
      const ageH = Math.max(6, Number(document.getElementById('v46BiHr').value) || 48);
      const tsb = Math.max(0.5, Number(document.getElementById('v46BiVal').value) || 10);
      const risk = document.getElementById('v46BiRisk').value;
      // Simplified AAP phototherapy threshold curve by postnatal hour & risk tier
      const hourFactor = Math.min(1, (ageH - 12) / 84);
      const baseLow = 11.5 + hourFactor * 7.5; // ~11.5 at 12h -> 19 at 96h
      const offset = risk === 'low' ? 0 : (risk === 'med' ? -2.5 : -4.8);
      const threshold = Number((baseLow + offset).toFixed(1));
      const needsPhoto = tsb >= threshold;
      const intensive = tsb >= (threshold + 3.0);
      curBiStatus = intensive ? 'فتوتراپی اینتنسیو + آمادگی تعویض خون' : (needsPhoto ? 'شروع/ادامه فتوتراپی' : 'تحت پایش و پیگیری');
      const biBox = document.getElementById('v46BiRes');
      biBox.className = 'v46-result-box ' + (intensive ? 'is-danger' : (needsPhoto ? 'is-warn' : 'is-ok'));
      biBox.innerHTML = '<strong>آستانه تقریبی فتوتراپی (' + ageH + ' ساعت): ' + threshold + ' mg/dL</strong><br>'
        + '<strong>وضعیت:</strong> ' + esc(curBiStatus)
        + '<br>مراقبت پرستاری فتوتراپی: محافظ چشم و ناحیه ژنیتال، کنترل دمای نوزاد هر ۳ ساعت، هیدراتاسیون/شیردهی مکرر و پایش دفع ادرار و مدفوع.';

      const fv = [1, 2, 3, 4, 5].map((n) => Number(document.getElementById('v46Fl' + n).value));
      S().store.set('peds_flacc', { f: fv[0], l: fv[1], a: fv[2], c: fv[3], co: fv[4] });
      const score = fv.reduce((a, b) => a + b, 0);
      const flTier = score === 0 ? 'راحت و بدون درد (۰)' : (score <= 3 ? 'درد خفیف (۱-۳)' : (score <= 6 ? 'درد متوسط (۴-۶)' : 'درد شدید (۷-۱۰)'));
      const flBox = document.getElementById('v46FlRes');
      flBox.className = 'v46-result-box ' + (score >= 7 ? 'is-danger' : (score >= 4 ? 'is-warn' : 'is-ok'));
      flBox.innerHTML = '<strong>امتیاز درد FLACC: ' + score + ' / 10 — ' + flTier + '</strong><br>'
        + (score >= 4 ? 'اقدام غیردارویی (آغوش/مکیدن/سوکروز نوزاد) + بررسی مسکن بر اساس وزن طبق دستور پزشک.' : 'راحت‌سازی محیطی و ارزیابی مجدد در شیفت.');

      nicuRep = 'پایش NICU/اطفال: سن نوزاد ' + ageH + ' ساعت، بیلی‌روبین تام ' + tsb + ' mg/dL (' + curBiStatus + ')؛ امتیاز درد FLACC=' + score + '/10 (' + flTier + ').';
    }

    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', recalcNicu));
    document.getElementById('v46BiSaveBtn').onclick = () => {
      const next = [{
        clock: new Date().toTimeString().slice(0, 5),
        ageH: Number(document.getElementById('v46BiHr').value) || 48,
        tsb: Number(document.getElementById('v46BiVal').value) || 10,
        status: curBiStatus
      }, ...pList].slice(0, 20);
      S().store.set('peds_photo_log', next);
      toast('رکورد بیلی‌روبین و فتوتراپی ثبت شد');
      renderPedsNicu();
    };
    document.getElementById('v46NicuToRep').onclick = () => insertIntoNursingReport(nicuRep);
    recalcNicu();
  }

  // ==========================================================================
  // 5. Lazy Mount Dispatcher & Lifecycle Control
  // ==========================================================================
  const RENDERERS = {
    'ward-shift': renderWardShift,
    'icu-vent': renderIcuVent,
    'icu-vaso': renderIcuVaso,
    'icu-scales': renderIcuScales,
    'icu-bundles': renderIcuBundles,
    'er-triage': renderErTriage,
    'er-code': renderErCode,
    'er-trauma': renderErTrauma,
    'ms-io': renderMsIo,
    'ms-wound': renderMsWound,
    'ms-surg': renderMsSurg,
    'ms-insulin': renderMsInsulin,
    'peds-dose': renderPedsDose,
    'peds-vitals': renderPedsVitals,
    'peds-nicu': renderPedsNicu
  };

  const extraPauseHooks = [];

  function registerWorkspaces(extraRenderers, pauseHook) {
    if (extraRenderers && typeof extraRenderers === 'object') {
      Object.keys(extraRenderers).forEach((tabId) => {
        RENDERERS[tabId] = extraRenderers[tabId];
        if (!ALL_WORKSPACE_TABS.includes(tabId)) ALL_WORKSPACE_TABS.push(tabId);
        ensureTabContainer(tabId);
      });
    }
    if (typeof pauseHook === 'function') {
      extraPauseHooks.push(pauseHook);
    }
  }

  function pauseAllWorkspaces() {
    pauseErCodeTimer();
    extraPauseHooks.forEach((fn) => {
      try { fn(); } catch (e) {}
    });
  }

  const WORKSPACE_PREFIX_TO_FEATURE = {
    icu: 'spec_icu_tools',
    er: 'spec_er_tools',
    ms: 'spec_medsurg_tools',
    peds: 'spec_peds_tools',
    or: 'spec_or_tools',
    ob: 'spec_obgyn_tools',
    dia: 'spec_dialysis_tools',
    onc: 'spec_oncology_tools',
    neu: 'spec_neuro_tools',
    ort: 'spec_ortho_tools',
    psy: 'spec_psych_tools',
    inf: 'spec_infectious_tools'
  };

  function openWorkspace(tabId) {
    if (!RENDERERS[tabId]) return false;
    const prefix = String(tabId || '').split('-')[0];
    const featKey = WORKSPACE_PREFIX_TO_FEATURE[prefix];
    if (featKey && window.V52Billing && typeof window.V52Billing.requireFeature === 'function') {
      if (!window.V52Billing.requireFeature(featKey)) {
        return false;
      }
    }
    if (tabId !== 'er-code') pauseAllWorkspaces();
    RENDERERS[tabId]();
    return true;
  }

  function preMountContainers() {
    ALL_WORKSPACE_TABS.forEach(ensureTabContainer);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', preMountContainers);
  } else {
    preMountContainers();
  }

  window.V46Workspaces = {
    tabIds: ALL_WORKSPACE_TABS,
    open: openWorkspace,
    pauseAll: pauseAllWorkspaces,
    register: registerWorkspaces,
    ensureTabContainer,
    insertIntoNursingReport
  };
})();

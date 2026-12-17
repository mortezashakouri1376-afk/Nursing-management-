/* ============================================================================
 * Multi-Specialty Nursing Super-App v47 — Extended Clinical Workspaces (8 Wards)
 * 24 bespoke interactive clinical modules registered via V46Workspaces.register:
 *   - OR / PACU:   or-who, or-pacu, or-timer
 *   - OB/GYN:      ob-scores, ob-pph, ob-ctg
 *   - Dialysis:    dia-uf, dia-access, dia-comp
 *   - Oncology:    onc-calc, onc-extrav, onc-safety
 *   - Neurology:   neu-nihss, neu-tpa, neu-icp
 *   - Ortho/Burn:  ort-6p, ort-burn, ort-care
 *   - Psychiatry:  psy-risk, psy-restraint, psy-meds
 *   - Infectious:  inf-iso, inf-sepsis, inf-abx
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
  function W() { return window.V46Workspaces; }
  function toast(msg) {
    if (window.V39 && typeof window.V39.toast === 'function') window.V39.toast(msg);
    else if (typeof window.v8Toast === 'function') window.v8Toast(msg);
  }
  function ensureTab(id) { return W().ensureTabContainer(id); }
  function toReport(txt) {
    W().insertIntoNursingReport(txt + ' [پیش‌نویس کمکی؛ این متن به‌تنهایی اثبات‌کننده انجام مراقبت نیست و باید با مشاهده واقعی، پرونده بیمار و پروتکل مصوب مرکز تطبیق داده شود.]');
  }
  function nowClock() { return new Date().toTimeString().slice(0, 5); }
  function fmtMMSS(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return String(m).padStart(2, '0') + ':' + String(r).padStart(2, '0');
  }

  // Live timers state (cleanly paused on tab/specialty switch)
  const timers = {
    tourniquet: { running: false, sec: 0, iv: 0 },
    tpa: { running: false, sec: 0, iv: 0 },
    restraint: { running: false, remSec: 900, iv: 0 }
  };

  function pauseAllExtendedTimers() {
    Object.keys(timers).forEach((k) => {
      if (timers[k].iv) {
        window.clearInterval(timers[k].iv);
        timers[k].iv = 0;
      }
      timers[k].running = false;
    });
  }

  // ==========================================================================
  // 1. OPERATING ROOM & PACU (or-who, or-pacu, or-timer)
  // ==========================================================================
  function renderOrWho() {
    const root = ensureTab('or-who');
    const SIGN_IN = [
      'تایید هویت بیمار، محل عمل، نوع عمل و رضایت‌نامه آگاهانه',
      'علامت‌گذاری صحیح موضع عمل (Site Marking) توسط جراح',
      'تکمیل چک ایمنی ماشین بیهوشی، داروهای اضطراری و پالس‌اکسیمتر متصل',
      'بررسی آلرژی شناخته‌شده، راه هوایی دشوار و خطر خونریزی >500mL (دسترسی ۲ رگ)'
    ];
    const TIME_OUT = [
      'معرفی تمام اعضای تیم جراحی و تایید نام بیمار، عمل و موضع قبل از برش',
      'تزریق آنتی‌بیوتیک پروفیلاکسی ظرف ۶۰ دقیقه قبل از برش پوست',
      'مرور نکات بحرانی جراح (مدت، خونریزی احتمالی)، بیهوشی و استریلیتی ابزارها',
      'نمایش تصویربرداری‌های ضروری بیمار در اتاق عمل'
    ];
    const SIGN_OUT = [
      'تایید نام عمل ثبت‌شده و برچسب‌گذاری صحیح نمونه‌های پاتولوژی (دو شناسه)',
      'تطابق کامل شمارش گازها، سوزن‌ها و ابزار جراحی (بدون کسری)',
      'گزارش نقص تجهیزات (در صورت وجود) و مرور برنامه مراقبت ریکاوری PACU'
    ];

    const st = S().store.get('or_who_check_v2', {});
    const cnt = S().store.get('or_counts_v2', {
      gauzeInit: '', gauzeAdd: '', gauzeFinal: '',
      needleInit: '', needleAdd: '', needleFinal: '',
      instInit: '', instAdd: '', instFinal: ''
    });

    function draw() {
      const doneIn = SIGN_IN.filter((_, i) => st['in' + i]).length;
      const doneTo = TIME_OUT.filter((_, i) => st['to' + i]).length;
      const doneSo = SIGN_OUT.filter((_, i) => st['so' + i]).length;
      const countComplete = Object.keys(cnt).every((key) => cnt[key] !== '' && cnt[key] != null && Number.isFinite(Number(cnt[key])) && Number(cnt[key]) >= 0);
      const gDiff = countComplete ? (Number(cnt.gauzeInit) + Number(cnt.gauzeAdd)) - Number(cnt.gauzeFinal) : null;
      const nDiff = countComplete ? (Number(cnt.needleInit) + Number(cnt.needleAdd)) - Number(cnt.needleFinal) : null;
      const iDiff = countComplete ? (Number(cnt.instInit) + Number(cnt.instAdd)) - Number(cnt.instFinal) : null;
      const hasDiscrepancy = countComplete && (gDiff !== 0 || nDiff !== 0 || iDiff !== 0);

      root.innerHTML = ''
        + '<div class="v46-ws">'
        + '  <div class="v46-ws-head">'
        + '    <div>'
        + '      <h2 class="v46-ws-title">چک‌لیست ایمنی جراحی WHO و شمارش گاز، سوزن و ابزار</h2>'
        + '      <p class="v46-ws-sub">Sign-In (' + doneIn + '/' + SIGN_IN.length + ') · Time-Out (' + doneTo + '/' + TIME_OUT.length + ') · Sign-Out (' + doneSo + '/' + SIGN_OUT.length + ')</p>'
        + '    </div>'
        + '    <div class="v46-btn-row">'
        + '      <button type="button" class="v46-btn is-primary" id="v47OrWhoRep">درج در گزارش پرستاری</button>'
        + '      <button type="button" class="v46-btn" id="v47OrWhoReset">شروع کیس جدید</button>'
        + '    </div>'
        + '  </div>'
        + '  <div class="v46-grid-3">'
        + '    <div class="v46-panel"><h3 class="v46-panel-title">۱. قبل از القای بیهوشی (Sign-In)</h3><div class="v46-checklist">'
        + SIGN_IN.map((t, i) => '<label class="v46-check-row' + (st['in' + i] ? ' is-done' : '') + '"><input type="checkbox" data-who="in' + i + '"' + (st['in' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
        + '    </div></div>'
        + '    <div class="v46-panel"><h3 class="v46-panel-title">۲. قبل از برش پوست (Time-Out)</h3><div class="v46-checklist">'
        + TIME_OUT.map((t, i) => '<label class="v46-check-row' + (st['to' + i] ? ' is-done' : '') + '"><input type="checkbox" data-who="to' + i + '"' + (st['to' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
        + '    </div></div>'
        + '    <div class="v46-panel"><h3 class="v46-panel-title">۳. قبل از خروج از اتاق (Sign-Out)</h3><div class="v46-checklist">'
        + SIGN_OUT.map((t, i) => '<label class="v46-check-row' + (st['so' + i] ? ' is-done' : '') + '"><input type="checkbox" data-who="so' + i + '"' + (st['so' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
        + '    </div></div>'
        + '  </div>'
        + '  <div class="v46-panel">'
        + '    <h3 class="v46-panel-title">تابلوی شمارش استریل (Scrub / Circulating Count)</h3>'
        + '    <div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>قلم شمارش</th><th>شمارش اولیه</th><th>افزوده‌شده حین عمل</th><th>شمارش نهایی</th><th>وضعیت تطابق</th></tr></thead><tbody>'
        + '      <tr><td>گاز و لانگ‌گاز</td><td><input type="number" min="0" data-cnt="gauzeInit" value="' + cnt.gauzeInit + '"></td><td><input type="number" min="0" data-cnt="gauzeAdd" value="' + cnt.gauzeAdd + '"></td><td><input type="number" min="0" data-cnt="gauzeFinal" value="' + cnt.gauzeFinal + '"></td><td style="font-weight:800;color:' + (countComplete ? (gDiff === 0 ? '#10b981' : '#f43f5e') : '#64748b') + ';">' + (!countComplete ? 'ناقص' : (gDiff === 0 ? 'مقادیر واردشده مطابق' : ('مغایرت ' + gDiff))) + '</td></tr>'
        + '      <tr><td>سوزن و تیغ بیستوری</td><td><input type="number" min="0" data-cnt="needleInit" value="' + cnt.needleInit + '"></td><td><input type="number" min="0" data-cnt="needleAdd" value="' + cnt.needleAdd + '"></td><td><input type="number" min="0" data-cnt="needleFinal" value="' + cnt.needleFinal + '"></td><td style="font-weight:800;color:' + (countComplete ? (nDiff === 0 ? '#10b981' : '#f43f5e') : '#64748b') + ';">' + (!countComplete ? 'ناقص' : (nDiff === 0 ? 'مقادیر واردشده مطابق' : ('مغایرت ' + nDiff))) + '</td></tr>'
        + '      <tr><td>ابزار و پنس جراحی</td><td><input type="number" min="0" data-cnt="instInit" value="' + cnt.instInit + '"></td><td><input type="number" min="0" data-cnt="instAdd" value="' + cnt.instAdd + '"></td><td><input type="number" min="0" data-cnt="instFinal" value="' + cnt.instFinal + '"></td><td style="font-weight:800;color:' + (countComplete ? (iDiff === 0 ? '#10b981' : '#f43f5e') : '#64748b') + ';">' + (!countComplete ? 'ناقص' : (iDiff === 0 ? 'مقادیر واردشده مطابق' : ('مغایرت ' + iDiff))) + '</td></tr>'
        + '    </tbody></table></div>'
        + '    <div class="v46-result-box ' + (hasDiscrepancy ? 'is-danger' : (countComplete ? 'is-warn' : '')) + '">'
        + (hasDiscrepancy
          ? '<strong>مقادیر واردشده ناسازگارند.</strong> این محاسبه، شمارش فیزیکی را تأیید نمی‌کند؛ مغایرت را طبق پروتکل اتاق عمل بررسی کنید.'
          : (countComplete
            ? '<strong>جمع مقادیر واردشده برابر است.</strong> این ابزار نمی‌تواند شمارش فیزیکی یا تأیید اعضای تیم را اثبات کند.'
            : 'شمارش ناقص است؛ همه مقادیر را وارد کنید. تطابق محاسباتی، شمارش فیزیکی را تأیید نمی‌کند.'))
        + '    </div>'
        + '  </div>'
        + '</div>';

      root.querySelectorAll('[data-who]').forEach((cb) => {
        cb.onchange = () => {
          st[cb.getAttribute('data-who')] = cb.checked;
          S().store.set('or_who_check_v2', st);
          draw();
        };
      });
      root.querySelectorAll('[data-cnt]').forEach((inp) => {
        inp.onchange = () => {
          cnt[inp.getAttribute('data-cnt')] = inp.value === '' ? '' : Math.max(0, Number(inp.value));
          S().store.set('or_counts_v2', cnt);
          draw();
        };
      });
      document.getElementById('v47OrWhoReset').onclick = () => {
        Object.keys(st).forEach((k) => delete st[k]);
        S().store.set('or_who_check_v2', {});
        S().store.set('or_counts_v2', {
          gauzeInit: '', gauzeAdd: '', gauzeFinal: '',
          needleInit: '', needleAdd: '', needleFinal: '',
          instInit: '', instAdd: '', instFinal: ''
        });
        toast('چک‌لیست WHO برای کیس جدید آماده شد');
        renderOrWho();
      };
      document.getElementById('v47OrWhoRep').onclick = () => {
        const countSummary = !countComplete
          ? 'شمارش ناقص است.'
          : (hasDiscrepancy ? 'مقادیر واردشده ناسازگارند.' : 'مقادیر واردشده از نظر محاسباتی برابرند، اما شمارش فیزیکی/تأیید تیم در این ابزار احراز نمی‌شود.');
        toReport('چک‌لیست جراحی: موارد علامت‌خورده Sign-In (' + doneIn + '/' + SIGN_IN.length + ')، Time-Out (' + doneTo + '/' + TIME_OUT.length + ') و Sign-Out (' + doneSo + '/' + SIGN_OUT.length + '). ' + countSummary);
      };
    }
    draw();
  }

  function renderOrPacu() {
    const root = ensureTab('or-pacu');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">مقیاس ترخیص ریکاوری PACU (Modified Aldrete Score 0–10)</h2>'
      + '      <p class="v46-ws-sub">امتیاز به‌تنهایی آمادگی انتقال یا ترخیص را تعیین نمی‌کند؛ همه فیلدها باید بر اساس ارزیابی واقعی تکمیل شوند.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47AldRep">درج در گزارش پرستاری</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>۱. فعالیت حرکتی (Activity)</label><select id="v47AldAct"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — حرکت ارادی ۴ اندام</option><option value="1">۱ — حرکت ۲ اندام</option><option value="0">۰ — بدون حرکت اندام</option></select></div>'
      + '      <div class="v46-field"><label>۲. تنفس (Respiration)</label><select id="v47AldResp"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — تنفس عمیق و سرفه موثر</option><option value="1">۱ — دیسپنه یا تنفس محدود</option><option value="0">۰ — آپنه / نیاز به تهویه</option></select></div>'
      + '      <div class="v46-field"><label>۳. گردش خون (BP نسبت به پایه)</label><select id="v47AldCirc"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — تغییر BP کمتر از ۲۰٪ پایه</option><option value="1">۱ — تغییر BP بین ۲۰ تا ۵۰٪</option><option value="0">۰ — تغییر BP بیش از ۵۰٪</option></select></div>'
      + '      <div class="v46-field"><label>۴. هوشیاری (Consciousness)</label><select id="v47AldCons"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — کاملاً بیدار و آگاه</option><option value="1">۱ — با صدا زدن بیدار می‌شود</option><option value="0">۰ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>۵. اکسیژناسیون (SpO2)</label><select id="v47AldSpo2"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — SpO2 > 92% در هوای اتاق</option><option value="1">۱ — نیاز به O2 برای SpO2 > 90%</option><option value="0">۰ — SpO2 < 90% حتی با O2</option></select></div>'
      + '      <div class="v46-field"><label>درد پس از عمل (NRS 0-10)</label><input type="number" id="v47AldPain" min="0" max="10"></div>'
      + '      <div class="v46-field"><label>تهوع/استفراغ (PONV)</label><select id="v47AldPonv"><option value="" selected>ثبت‌نشده</option><option value="خیر">خیر</option><option value="خفیف">خفیف</option><option value="شدید">شدید / استفراغ فعال</option></select></div>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v47AldRes"></div>'
      + '  </div>'
      + '</div>';

    let repTxt = '';
    function calc() {
      const scoreValues = ['v47AldAct', 'v47AldResp', 'v47AldCirc', 'v47AldCons', 'v47AldSpo2']
        .map((id) => document.getElementById(id).value);
      const painValue = document.getElementById('v47AldPain').value;
      const ponv = document.getElementById('v47AldPonv').value;
      const box = document.getElementById('v47AldRes');
      const complete = scoreValues.every((value) => value !== '') && painValue !== '' && ponv !== '';
      if (!complete) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'برای محاسبه، همه مؤلفه‌ها را ثبت کنید؛ خانه خالی وضعیت طبیعی فرض نمی‌شود.';
        repTxt = 'ارزیابی PACU ناقص است؛ امتیاز یا آمادگی انتقال در این ابزار تعیین نشد.';
        return;
      }
      const values = scoreValues.map(Number);
      const pain = Number(painValue);
      if (!values.every(Number.isFinite) || !Number.isFinite(pain) || pain < 0 || pain > 10) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'ورودی نامعتبر است؛ مقادیر را بررسی کنید.';
        repTxt = 'ارزیابی PACU انجام نشد: ورودی نامعتبر است.';
        return;
      }
      const total = values.reduce((sum, value) => sum + value, 0);
      box.className = 'v46-result-box is-warn';
      box.textContent = 'امتیاز Modified Aldrete محاسبه‌شده: ' + total + ' / 10. امتیاز، آمادگی انتقال یا ترخیص را به‌تنهایی تعیین نمی‌کند.';
      repTxt = 'امتیاز ثبت‌شده PACU: Modified Aldrete=' + total + '/10، درد NRS=' + pain + '، PONV=' + ponv + '. این ابزار آمادگی انتقال را تعیین نمی‌کند.';
    }
    root.querySelectorAll('select, input').forEach((el) => el.addEventListener('change', calc));
    document.getElementById('v47AldRep').onclick = () => toReport(repTxt);
    calc();
  }

  function renderOrTimer() {
    const root = ensureTab('or-timer');
    const abxLogs = S().store.get('or_abx_log_v2', []);
    const list = Array.isArray(abxLogs) ? abxLogs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">یادآور زمان تورنیکت و ثبت زمان آنتی‌بیوتیک حین عمل</h2>'
      + '      <p class="v46-ws-sub">این ابزار حد ایمنی تورنیکت یا زمان‌بندی تکرار دارو را تعیین نمی‌کند؛ به پروتکل مصوب و شرایط بیمار رجوع شود.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OrTmRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تایمر زنده تورنیکت اندام</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>اندام هدف</label><select id="v47TqLimb"><option>اندام تحتانی راست</option><option>اندام تحتانی چپ</option><option>اندام فوقانی راست</option><option>اندام فوقانی چپ</option></select></div>'
      + '        <div class="v46-field"><label>فشار کاف ثبت‌شده (mmHg)</label><input type="number" id="v47TqPress" min="0"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip">'
      + '        <div class="v46-kpi"><div class="v46-kpi-lbl">زمان باد شدن تورنیکت</div><div class="v46-kpi-val" id="v47TqClock">' + fmtMMSS(timers.tourniquet.sec) + '</div></div>'
      + '        <div class="v46-kpi"><div class="v46-kpi-lbl">وضعیت تایمر</div><div class="v46-kpi-val" id="v47TqStat" style="font-size:15px;">متوقف</div></div>'
      + '      </div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v47TqToggle">' + (timers.tourniquet.running ? 'توقف موقت' : 'شروع تایمر') + '</button>'
      + '        <button type="button" class="v46-btn" id="v47TqReset">بازنشانی تایمر</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ثبت زمان دارو (بدون پیشنهاد دوز یا زمان تکرار)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>داروی ثبت‌شده</label><select id="v47OrAbxDrug"><option value="" selected>انتخاب کنید</option><option>سفازولین</option><option>کلیندامایسین</option><option>ونکومایسین</option><option>مترونیدازول</option></select></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-ok" id="v47OrAbxAdd">ثبت زمان انتخاب‌شده</button>'
      + (list.length
          ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>آنتی‌بیوتیک</th></tr></thead><tbody>'
            + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.drug) + '</td></tr>').join('')
            + '</tbody></table></div>'
          : '<div class="v46-result-box">هنوز تزریق آنتی‌بیوتیک حین عمل ثبت نشده است.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    function paintTq() {
      const clk = document.getElementById('v47TqClock');
      const st = document.getElementById('v47TqStat');
      if (!clk || !st) return;
      clk.textContent = fmtMMSS(timers.tourniquet.sec);
      st.textContent = timers.tourniquet.running ? 'تایمر در حال اجرا' : 'تایمر متوقف است';
      st.style.color = '';
    }

    document.getElementById('v47TqToggle').onclick = () => {
      if (timers.tourniquet.running) {
        window.clearInterval(timers.tourniquet.iv);
        timers.tourniquet.iv = 0;
        timers.tourniquet.running = false;
        document.getElementById('v47TqToggle').textContent = 'ادامه تایمر';
      } else {
        timers.tourniquet.running = true;
        document.getElementById('v47TqToggle').textContent = 'توقف موقت';
        timers.tourniquet.iv = window.setInterval(() => {
          timers.tourniquet.sec += 1;
          paintTq();
        }, 1000);
      }
      paintTq();
    };
    document.getElementById('v47TqReset').onclick = () => {
      if (timers.tourniquet.iv) window.clearInterval(timers.tourniquet.iv);
      timers.tourniquet.iv = 0;
      timers.tourniquet.running = false;
      timers.tourniquet.sec = 0;
      document.getElementById('v47TqToggle').textContent = 'شروع تایمر';
      paintTq();
    };
    document.getElementById('v47OrAbxAdd').onclick = () => {
      const drug = document.getElementById('v47OrAbxDrug').value;
      if (!drug) {
        toast('دارو را برای ثبت انتخاب کنید.');
        return;
      }
      S().store.set('or_abx_log_v2', [{ time: nowClock(), drug }, ...list].slice(0, 12));
      toast('زمان انتخاب‌شده ثبت شد؛ این ابزار تزریق را تأیید نمی‌کند.');
      renderOrTimer();
    };
    document.getElementById('v47OrTmRep').onclick = () => {
      const limb = document.getElementById('v47TqLimb').value;
      const p = document.getElementById('v47TqPress').value;
      const abxTxt = list.length ? ('؛ آنتی‌بیوتیک: ' + list.map((x) => x.drug + ' (' + x.time + ')').join('، ')) : '';
      toReport('اطلاعات واردشده در یادآور تورنیکت: اندام=' + limb + '، فشار ثبت‌شده=' + (p || 'ثبت‌نشده') + ' mmHg، زمان تایمر=' + fmtMMSS(timers.tourniquet.sec) + abxTxt + '. این ابزار اعمال/تخلیه کاف یا انجام بررسی پس از آن را تأیید نمی‌کند.');
    };
    paintTq();
  }

  // ==========================================================================
  // 2. OB/GYN & LABOR DELIVERY (ob-scores, ob-pph, ob-ctg)
  // ==========================================================================
  function renderObScores() {
    const root = ensureTab('ob-scores');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">محاسبه‌گر امتیاز آپگار نوزاد (Apgar) و نمره بیشاپ (Bishop Score)</h2>'
      + '      <p class="v46-ws-sub">امتیازدهی استاندارد دقیقه ۱ و ۵ تولد + ارزیابی آمادگی سرویکس برای القای زایمان</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47ObScRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">امتیاز آپگار نوزاد (۰ تا ۱۰)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>رنگ پوست (Appearance)</label><select id="v47Ap1"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — کاملاً صورتی</option><option value="1">۱ — تنه صورتی، انتهاها کبود</option><option value="0">۰ — سیانوز یا رنگ‌پریدگی کامل</option></select></div>'
      + '        <div class="v46-field"><label>ضربان قلب (Pulse)</label><select id="v47Ap2"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — ≥ ۱۰۰ ضربه/دقیقه</option><option value="1">۱ — کمتر از ۱۰۰</option><option value="0">۰ — بدون ضربان</option></select></div>'
      + '        <div class="v46-field"><label>پاسخ تحریکی (Grimace)</label><select id="v47Ap3"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — گریه قوی / عطسه</option><option value="1">۱ — چین‌خوردگی صورت</option><option value="0">۰ — بدون پاسخ</option></select></div>'
      + '        <div class="v46-field"><label>تون عضلانی (Activity)</label><select id="v47Ap4"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — حرکت فعال اندام‌ها</option><option value="1">۱ — فلکسیون خفیف</option><option value="0">۰ — شل و بی‌حرکت</option></select></div>'
      + '        <div class="v46-field"><label>تنفس (Respiration)</label><select id="v47Ap5"><option value="" selected>ثبت‌نشده</option><option value="2">۲ — منظم و گریه قوی</option><option value="1">۱ — آهسته و نامنظم</option><option value="0">۰ — آپنه / بدون تنفس</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47ApRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">امتیاز بیشاپ (Bishop Score 0–13)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>دیلاتاسیون سرویکس</label><select id="v47Bi1"><option value="" selected>ثبت‌نشده</option><option value="0">۰ — بسته</option><option value="1">۱ — ۱ تا ۲ سانتی‌متر</option><option value="2">۲ — ۳ تا ۴ سانتی‌متر</option><option value="3">۳ — ≥ ۵ سانتی‌متر</option></select></div>'
      + '        <div class="v46-field"><label>افاسمان (%)</label><select id="v47Bi2"><option value="" selected>ثبت‌نشده</option><option value="0">۰ — ۰ تا ۳۰٪</option><option value="1">۱ — ۴۰ تا ۵۰٪</option><option value="2">۲ — ۶۰ تا ۷۰٪</option><option value="3">۳ — ≥ ۸۰٪</option></select></div>'
      + '        <div class="v46-field"><label>استیشن سر جنین</label><select id="v47Bi3"><option value="" selected>ثبت‌نشده</option><option value="0">۰ — (-3)</option><option value="1">۱ — (-2)</option><option value="2">۲ — (-1 یا 0)</option><option value="3">۳ — (+1 یا +2)</option></select></div>'
      + '        <div class="v46-field"><label>قوام سرویکس</label><select id="v47Bi4"><option value="" selected>ثبت‌نشده</option><option value="0">۰ — سفت</option><option value="1">۱ — متوسط</option><option value="2">۲ — نرم</option></select></div>'
      + '        <div class="v46-field"><label>موقعیت سرویکس</label><select id="v47Bi5"><option value="" selected>ثبت‌نشده</option><option value="0">۰ — خلفی</option><option value="1">۱ — میانی</option><option value="2">۲ — قدامی</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47BiRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const apValues = [1, 2, 3, 4, 5].map((n) => document.getElementById('v47Ap' + n).value);
      const apBox = document.getElementById('v47ApRes');
      const biValues = [1, 2, 3, 4, 5].map((n) => document.getElementById('v47Bi' + n).value);
      const apComplete = apValues.every((value) => value !== '');
      const biComplete = biValues.every((value) => value !== '');
      const ap = apComplete ? apValues.reduce((sum, value) => sum + Number(value), 0) : null;
      apBox.className = 'v46-result-box is-warn';
      apBox.textContent = apComplete
        ? 'امتیاز آپگار ثبت‌شده: ' + ap + ' / 10. امتیاز، ارزیابی بالینی و تصمیم‌های احیایی را جایگزین نمی‌کند.'
        : 'برای محاسبه، هر پنج مؤلفه آپگار را ثبت کنید.';

      const biBox = document.getElementById('v47BiRes');
      const bi = biComplete ? biValues.reduce((sum, value) => sum + Number(value), 0) : null;
      biBox.className = 'v46-result-box is-warn';
      biBox.textContent = biComplete
        ? 'امتیاز بیشاپ ثبت‌شده: ' + bi + ' / 13. تفسیر و تصمیم بالینی باید با زمینه بیمار و پروتکل مصوب انجام شود.'
        : 'برای محاسبه، هر پنج مؤلفه بیشاپ را ثبت کنید.';

      rep = 'محاسبه امتیازها: آپگار=' + (apComplete ? ap + '/10' : 'ناقص؛ محاسبه نشد') + '؛ بیشاپ=' + (biComplete ? bi + '/13' : 'ناقص؛ محاسبه نشد') + '.';
    }
    root.querySelectorAll('select').forEach((s) => s.addEventListener('change', calc));
    document.getElementById('v47ObScRep').onclick = () => toReport(rep);
    calc();
  }

  function renderObPph() {
    const root = ensureTab('ob-pph');
    const qblLog = S().store.get('ob_qbl_log', []);
    const list = Array.isArray(qblLog) ? qblLog : [];
    const totalMl = list.reduce((s, x) => s + Number(x.ml || 0), 0);
    const stage = {
      s: 'QBL ثبت‌شده: ' + totalMl + ' mL',
      cls: 'is-warn',
      act: 'این مقدار به‌تنهایی خونریزی پس از زایمان را تشخیص یا رد نمی‌کند؛ تفسیر به وضعیت بیمار، روند خونریزی و پروتکل مصوب وابسته است.'
    };

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">پایش کمی خونریزی پس از زایمان (PPH / QBL) و سمیت سولفات منیزیم</h2>'
      + '      <p class="v46-ws-sub">محاسبه دقیق حجم خون ازدست‌رفته (۱ گرم افزایش وزن پد = ۱ میلی‌لیتر خون) + پایش پره‌اکلامپسی</p>'
      + '    </div>'
      + '    <div class="v46-btn-row">'
      + '      <button type="button" class="v46-btn is-primary" id="v47PphRep">درج در گزارش</button>'
      + '      <button type="button" class="v46-btn" id="v47PphClr">پاکسازی QBL</button>'
      + '    </div>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ثبت کمی خونریزی (Quantitative Blood Loss)</h3>'
      + '      <div class="v46-kpi-strip"><div class="v46-kpi"><div class="v46-kpi-lbl">جمع کل QBL ثبت‌شده</div><div class="v46-kpi-val">' + totalMl + ' mL</div></div></div>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>منبع اندازه‌گیری</label><select id="v47QblSrc"><option value="" selected>انتخاب کنید</option><option>پد/زیرانداز توزین‌شده</option><option>درپ مدرج زیر باسن</option><option>مخزن ساکشن (پس از کسر مایع آمنیوتیک)</option><option>گاز جراحی آغشته</option></select></div>'
      + '        <div class="v46-field"><label>حجم خون خالص (mL)</label><input type="number" id="v47QblMl" min="0" max="3000"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-primary" id="v47QblAdd">افزودن به QBL</button>'
      + '      <div class="v46-result-box ' + stage.cls + '"><strong>' + stage.s + '</strong><br>' + stage.act + '</div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">پایش سمیت سولفات منیزیم (MgSO4 — پره‌اکلامپسی)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>تعداد تنفس RR (/min)</label><input type="number" id="v47MgRr" min="0" max="100"></div>'
      + '        <div class="v46-field"><label>برون‌ده ادرار (mL/hr)</label><input type="number" id="v47MgUop" min="0" max="300"></div>'
      + '        <div class="v46-field"><label>رفلکس تاندونی (DTR)</label><select id="v47MgDtr"><option value="" selected>ثبت‌نشده</option><option value="normal">حاضر</option><option value="brisk">تشدیدیافته</option><option value="absent">کاهش‌یافته یا غایب</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47MgRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let mgSummary = '';
    function calcMg() {
      const rrValue = document.getElementById('v47MgRr').value;
      const uopValue = document.getElementById('v47MgUop').value;
      const dtr = document.getElementById('v47MgDtr').value;
      const box = document.getElementById('v47MgRes');
      const complete = rrValue !== '' && uopValue !== '' && dtr !== '';
      const rr = complete ? Number(rrValue) : null;
      const uop = complete ? Number(uopValue) : null;
      box.className = 'v46-result-box is-warn';
      box.textContent = complete
        ? 'مقادیر ثبت‌شده: RR=' + rr + '/min، برون‌ده ادرار=' + uop + ' mL/hr، DTR=' + dtr + '. این ابزار سمیت را تشخیص یا رد نمی‌کند و دوز پادزهر ارائه نمی‌دهد؛ در صورت نگرانی از سمیت، ارزیابی فوری بالینی و پروتکل مصوب مرکز لازم است.'
        : 'هر سه مورد را ثبت کنید. نبود داده به‌معنای طبیعی یا ایمن بودن بیمار نیست.';
      mgSummary = complete
        ? 'پایش ثبت‌شده MgSO4: RR=' + rr + '/min، برون‌ده ادرار=' + uop + ' mL/hr، DTR=' + dtr + '.'
        : 'پایش MgSO4 ناقص است؛ داده‌ای برای گزارش ثبت نشد.';
    }

    document.getElementById('v47QblAdd').onclick = () => {
      const src = document.getElementById('v47QblSrc').value;
      const mlValue = document.getElementById('v47QblMl').value;
      const ml = Number(mlValue);
      if (!src || mlValue === '' || !Number.isFinite(ml) || ml < 0) {
        toast('منبع اندازه‌گیری و حجم ثبت‌شده را وارد کنید.');
        return;
      }
      S().store.set('ob_qbl_log', [{ time: nowClock(), src, ml }, ...list].slice(0, 20));
      renderObPph();
    };
    document.getElementById('v47PphClr').onclick = () => {
      S().store.set('ob_qbl_log', []);
      renderObPph();
    };
    ['v47MgRr', 'v47MgUop', 'v47MgDtr'].forEach((id) => document.getElementById(id).addEventListener('input', calcMg));
    document.getElementById('v47PphRep').onclick = () => {
      toReport('پایش خونریزی مامایی (QBL): جمع خونریزی ' + totalMl + ' mL (' + stage.s + '). ' + mgSummary);
    };
    calcMg();
  }

  function renderObCtg() {
    const root = ensureTab('ob-ctg');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">تفسیر و دسته‌بندی نوار قلب جنین (CTG — NICHD Category I / II / III)</h2>'
      + '      <p class="v46-ws-sub">ثبت ورودی‌ها بدون دسته‌بندی خودکار یا پیشنهاد اقدام بالینی</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47CtgRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>FHR پایه (bpm)</label><input type="number" id="v47CtgFhr" min="0"></div>'
      + '      <div class="v46-field"><label>تغییرپذیری (Variability)</label><select id="v47CtgVar"><option value="" selected>ثبت‌نشده</option><option value="mod">متوسط (6–25 bpm)</option><option value="min">حداقل (≤5 bpm)</option><option value="absent">غایب (0 bpm)</option><option value="marked">شدید (>25 bpm)</option></select></div>'
      + '      <div class="v46-field"><label>افت ضربان (Decelerations)</label><select id="v47CtgDec"><option value="" selected>ثبت‌نشده</option><option value="none">بدون افت یا افت زودرس</option><option value="var">افت متغیر</option><option value="late">افت دیررس تکرارشونده</option><option value="sinus">الگوی سینوسی</option></select></div>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v47CtgRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const fhrValue = document.getElementById('v47CtgFhr').value;
      const v = document.getElementById('v47CtgVar').value;
      const d = document.getElementById('v47CtgDec').value;
      const box = document.getElementById('v47CtgRes');
      if (fhrValue === '' || v === '' || d === '') {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'برای ثبت، هر سه ورودی را تکمیل کنید؛ تفسیر بالینی در این ابزار انجام نمی‌شود.';
        rep = 'ثبت CTG ناقص است؛ دسته‌بندی یا اقدام از این ابزار تولید نشد.';
        return;
      }
      const fhr = Number(fhrValue);
      if (!Number.isFinite(fhr) || fhr <= 0) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'FHR معتبر وارد کنید؛ این ابزار نوار را تفسیر نمی‌کند.';
        rep = 'ثبت CTG انجام نشد: مقدار FHR نامعتبر است.';
        return;
      }
      box.className = 'v46-result-box is-warn';
      box.textContent = 'ورودی‌های ثبت‌شده: FHR=' + fhr + ' bpm، تغییرپذیری=' + v + '، افت=' + d + '. نوار CTG باید توسط فرد واجد صلاحیت و طبق پروتکل مصوب تفسیر شود.';
      rep = 'ورودی‌های CTG ثبت‌شده: FHR=' + fhr + ' bpm، تغییرپذیری=' + v + '، افت=' + d + '. این ابزار دسته‌بندی یا اقدام بالینی تعیین نمی‌کند.';
    }
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47CtgRep').onclick = () => toReport(rep);
    calc();
  }

  // ==========================================================================
  // 3. HEMODIALYSIS & NEPHROLOGY (dia-uf, dia-access, dia-comp)
  // ==========================================================================
  function renderDiaUf() {
    const root = ensureTab('dia-uf');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">محاسبه‌گر نرخ اولترافیلتراسیون (UF Rate)، وزن خشک و کفایت دیالیز (URR / Kt/V)</h2>'
      + '      <p class="v46-ws-sub">محاسبه شاخص‌های جلسه؛ خروجی به‌تنهایی ایمنی یا کفایت درمان را تعیین نمی‌کند.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47DiaUfRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تنظیم وزن خشک و نرخ UF</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>وزن قبل دیالیز (kg)</label><input type="number" step="0.1" id="v47DiaPreW" min="0"></div>'
      + '        <div class="v46-field"><label>وزن خشک ثبت‌شده (kg)</label><input type="number" step="0.1" id="v47DiaDryW" min="0"></div>'
      + '        <div class="v46-field"><label>مایع خالص اضافه برای برداشت طبق ثبت جلسه (mL)</label><input type="number" id="v47DiaPrime" min="0"></div>'
      + '        <div class="v46-field"><label>مدت جلسه دیالیز (ساعت)</label><input type="number" step="0.5" id="v47DiaHrs" min="0.1" max="24"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v47DiaUfKpis"></div>'
      + '      <div class="v46-result-box" id="v47DiaUfRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">کفایت دیالیز — URR% و Daugirdas spKt/V</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>BUN قبل دیالیز (mg/dL)</label><input type="number" id="v47DiaBunPre" min="0"></div>'
      + '        <div class="v46-field"><label>BUN بعد دیالیز (mg/dL)</label><input type="number" id="v47DiaBunPost" min="0"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47DiaKtvRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const preWValue = document.getElementById('v47DiaPreW').value;
      const dryWValue = document.getElementById('v47DiaDryW').value;
      const primeValue = document.getElementById('v47DiaPrime').value;
      const hrsValue = document.getElementById('v47DiaHrs').value;
      const bunPreValue = document.getElementById('v47DiaBunPre').value;
      const bunPostValue = document.getElementById('v47DiaBunPost').value;
      const ufBox = document.getElementById('v47DiaUfRes');
      const ktvBox = document.getElementById('v47DiaKtvRes');
      if ([preWValue, dryWValue, primeValue, hrsValue, bunPreValue, bunPostValue].some((value) => value === '')) {
        ufBox.className = 'v46-result-box is-warn';
        ufBox.textContent = 'برای محاسبه، همه ورودی‌ها را ثبت کنید؛ مقدار پیش‌فرضی فرض نمی‌شود.';
        ktvBox.className = 'v46-result-box is-warn';
        ktvBox.textContent = 'محاسبه پس از ثبت BUN قبل و بعد دیالیز انجام می‌شود.';
        rep = 'محاسبه شاخص‌های دیالیز انجام نشد: داده‌های ورودی ناقص است.';
        return;
      }

      const preW = Number(preWValue);
      const dryW = Number(dryWValue);
      const prime = Number(primeValue);
      const hrs = Number(hrsValue);
      const bunPre = Number(bunPreValue);
      const bunPost = Number(bunPostValue);
      if (![preW, dryW, prime, hrs, bunPre, bunPost].every(Number.isFinite)
        || preW <= 0 || dryW <= 0 || prime < 0 || hrs <= 0 || bunPre <= 0 || bunPost <= 0 || bunPost >= bunPre || preW < dryW) {
        ufBox.className = 'v46-result-box is-warn';
        ufBox.textContent = 'ورودی نامعتبر است؛ وزن‌ها و BUN باید مثبت باشند، BUN پس از دیالیز باید کمتر از مقدار پیش از آن باشد، وزن قبل نباید کمتر از وزن خشک باشد و مقادیر مایع/مدت باید معتبر باشند.';
        ktvBox.className = 'v46-result-box is-warn';
        ktvBox.textContent = 'ورودی‌های BUN را بررسی کنید.';
        rep = 'محاسبه شاخص‌های دیالیز انجام نشد: داده‌های ورودی نامعتبر است.';
        return;
      }

      const idwg = preW - dryW;
      const totalUf = Math.round(idwg * 1000 + prime);
      const ufRate = Math.round(totalUf / hrs);
      const ufrKg = Number((ufRate / dryW).toFixed(1));

      document.getElementById('v47DiaUfKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">افزایش وزن بین ۲ جلسه (IDWG)</div><div class="v46-kpi-val">' + idwg.toFixed(1) + ' kg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">کل UF هدف</div><div class="v46-kpi-val">' + totalUf + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">نرخ ساعتی UF</div><div class="v46-kpi-val">' + ufRate + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">UFR وزنی محاسبه‌شده</div><div class="v46-kpi-val">' + ufrKg + ' mL/kg/h</div></div>';

      ufBox.className = 'v46-result-box is-warn';
      ufBox.textContent = 'نرخ محاسبه‌شده به‌تنهایی نشان‌دهنده ایمنی برداشت مایع یا مناسب‌بودن نسخه نیست؛ تفسیر باید با وضعیت بیمار و نسخه مصوب انجام شود.';

      const R = bunPost / bunPre;
      if (R - 0.008 * hrs <= 0) {
        ktvBox.className = 'v46-result-box is-warn';
        ktvBox.textContent = 'برآورد spKt/V برای این ورودی‌ها محاسبه‌پذیر نیست؛ مقادیر را بررسی کنید.';
        rep = 'محاسبه UF انجام شد؛ برآورد URR/spKt/V برای این ورودی‌ها انجام نشد.';
        return;
      }
      const urr = ((1 - R) * 100).toFixed(1);
      const ufL = totalUf / 1000;
      const ktv = -Math.log(R - 0.008 * hrs) + (4 - 3.5 * R) * (ufL / dryW);
      ktvBox.className = 'v46-result-box is-warn';
      ktvBox.innerHTML = '<strong>URR محاسبه‌شده: ' + urr + '% · برآورد spKt/V: ' + ktv.toFixed(2) + '</strong><br>'
        + 'این برآورد به‌تنهایی کفایت درمان را تعیین نمی‌کند؛ روش نمونه‌گیری، پارامترهای جلسه و هدف تجویزی باید بررسی شوند.';

      rep = 'پایش همودیالیز: وزن قبل ' + preW + 'kg، وزن خشک ' + dryW + 'kg (IDWG=' + idwg.toFixed(1) + 'kg)، هدف UF=' + totalUf + ' mL طی ' + hrs + ' ساعت (نرخ ' + ufRate + ' mL/hr معادل ' + ufrKg + ' mL/kg/hr)؛ URR=' + urr + '% و Kt/V=' + ktv.toFixed(2) + '.';
    }
    root.querySelectorAll('input').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47DiaUfRep').onclick = () => toReport(rep);
    calc();
  }

  function renderDiaAccess() {
    const root = ensureTab('dia-access');
    const CHECKS = [
      'لمس Thrill (لرزش ممتد) و سمع Bruit واضح در طول فیستول/گرافت AV',
      'بررسی عدم وجود قرمزی، تورم، ترشح، آنوریسم یا سردی انگشتان (Steal Syndrome)',
      'رعایت چرخش محل سوزن‌گذاری (Rope-Ladder) و ضدعفونی کامل پوست',
      'اطمینان از نصب تابلو ممنوعیت فشارسنج و رگ‌گیری روی دست دارای فیستول'
    ];
    const st = {};
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">ارزیابی دسترسی عروقی (AV Fistula / Permcath)</h2>'
      + '      <p class="v46-ws-sub">موارد ثبت‌شده در چک‌لیست به‌تنهایی سلامت دسترسی را تأیید نمی‌کنند.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47DiaAccRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">چک‌لیست پایش فیستول / کاتتر</h3>'
      + '      <div class="v46-checklist">'
      + CHECKS.map((t, i) => '<label class="v46-check-row' + (st['c' + i] ? ' is-done' : '') + '"><input type="checkbox" data-av="c' + i + '"' + (st['c' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">ضدانعقاد حین همودیالیز</h3>'
      + '      <div class="v46-result-box is-warn">این ماژول دوز یا برنامه ضدانعقاد پیشنهاد نمی‌کند. انتخاب دارو، مقدار و زمان‌بندی باید بر اساس نسخه بیمار و پروتکل مصوب مرکز باشد.</div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-av]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-av')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
      };
    });
    document.getElementById('v47DiaAccRep').onclick = () => {
      const done = CHECKS.filter((_, i) => st['c' + i]).length;
      toReport('موارد علامت‌خورده در چک‌لیست دسترسی عروقی دیالیز: ' + done + '/' + CHECKS.length + '.');
    };
  }

  function renderDiaComp() {
    const root = ensureTab('dia-comp');
    const protocolNotice = 'این ابزار اقدامات درمانی را پیشنهاد نمی‌کند؛ از پروتکل مصوب مرکز و ارزیابی تیم بالینی پیروی کنید.';
    const PROTOCOLS = [
      { id: 'idh', title: 'افت فشار حین دیالیز (IDH)', act: protocolNotice },
      { id: 'cramp', title: 'کرامپ عضلانی شدید', act: protocolNotice },
      { id: 'dds', title: 'سندرم عدم تعادل دیالیز (DDS)', act: protocolNotice },
      { id: 'air', title: 'احتمال آمبولی هوا', act: protocolNotice }
    ];
    const logs = S().store.get('dia_comp_log_v2', []);
    const list = Array.isArray(logs) ? logs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ثبت رخدادهای حین همودیالیز</h2><p class="v46-ws-sub">این فهرست جایگزین پروتکل بالینی یا ثبت شرح مداخله نیست.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47DiaCmpRep">درج رویدادها در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + PROTOCOLS.map((p) => '<div class="v46-panel"><h3 class="v46-panel-title">' + esc(p.title) + '</h3><div class="v46-result-box is-warn">' + esc(p.act) + '</div><button type="button" class="v46-btn is-danger" data-dc-log="' + esc(p.title) + '">ثبت رخداد مشاهده‌شده</button></div>').join('')
      + '  </div>'
      + '  <div class="v46-panel"><h3 class="v46-panel-title">رخدادهای ثبت‌شده (' + list.length + ')</h3>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>رخداد؛ شرح اقدام ثبت نشده</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.title) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">رخدادی در این ابزار ثبت نشده است؛ این ابزار رخداد یا مداخله را مستقلاً پایش نمی‌کند.</div>')
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-dc-log]').forEach((btn) => {
      btn.onclick = () => {
        S().store.set('dia_comp_log_v2', [{ time: nowClock(), title: btn.getAttribute('data-dc-log') }, ...list].slice(0, 15));
        toast('عنوان رخداد ثبت شد؛ شرح اقدام باید جداگانه مستند شود.');
        renderDiaComp();
      };
    });
    document.getElementById('v47DiaCmpRep').onclick = () => {
      toReport('رخدادهای واردشده در ابزار حین همودیالیز: ' + (list.length ? list.map((x) => '[' + x.time + '] ' + x.title + ' (شرح اقدام وارد نشده)').join('؛ ') : 'هیچ رخدادی در این ابزار ثبت نشده است.'));
    };
  }

  // ==========================================================================
  // 4. ONCOLOGY & CHEMOTHERAPY (onc-calc, onc-extrav, onc-safety)
  // ==========================================================================
  function renderOncCalc() {
    const root = ensureTab('onc-calc');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">محاسبه‌گر سطح بدن (Mosteller BSA)، کربوپلاتین (Calvert AUC) و ANC نوتروپنی</h2>'
      + '      <p class="v46-ws-sub">محاسبه ریاضی بر اساس ورودی ثبت‌شده؛ این خروجی نسخه یا مجوز تزریق نیست.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OncRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه BSA موستلر و دوز دارو (mg/m²)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>قد ثبت‌شده (cm)</label><input type="number" id="v47OncHt" min="0"></div>'
      + '        <div class="v46-field"><label>وزن ثبت‌شده (kg)</label><input type="number" id="v47OncWt" min="0"></div>'
      + '        <div class="v46-field"><label>دوز تجویزی بیمار (mg/m²)</label><input type="number" id="v47OncDoseM2" min="0"></div>'
      + '        <div class="v46-field"><label>مقدار عملکرد کلیه تأییدشده برای فرمول Calvert (mL/min)</label><input type="number" id="v47OncGfr" min="0"></div>'
      + '        <div class="v46-field"><label>هدف AUC تجویزشده</label><input type="number" id="v47OncAuc" min="0" step="0.1"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v47OncKpis"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر شمارش مطلق نوتروفیل (ANC)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>WBC (سلول در میکرولیتر)</label><input type="number" id="v47OncWbc" min="0"></div>'
      + '        <div class="v46-field"><label>درصد نوتروفیل (%Segs)</label><input type="number" id="v47OncNeut" min="0" max="100"></div>'
      + '        <div class="v46-field"><label>درصد باند (%Bands)</label><input type="number" id="v47OncBand" min="0" max="100"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47OncAncRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const inputIds = ['v47OncHt', 'v47OncWt', 'v47OncDoseM2', 'v47OncGfr', 'v47OncAuc', 'v47OncWbc', 'v47OncNeut', 'v47OncBand'];
      const inputValues = inputIds.map((id) => document.getElementById(id).value);
      const kpis = document.getElementById('v47OncKpis');
      const ancBox = document.getElementById('v47OncAncRes');
      if (inputValues.some((value) => value === '')) {
        kpis.innerHTML = '';
        ancBox.className = 'v46-result-box is-warn';
        ancBox.textContent = 'برای محاسبه ANC، WBC و هر دو درصد نوتروفیل را وارد کنید؛ مقدار پیش‌فرضی فرض نمی‌شود.';
        rep = 'محاسبه انکولوژی انجام نشد: یک یا چند ورودی ناقص است.';
        return;
      }

      const [ht, wt, dm2, gfr, auc, wbc, neut, band] = inputValues.map(Number);
      if (![ht, wt, dm2, gfr, auc, wbc, neut, band].every(Number.isFinite)
        || ht <= 0 || wt <= 0 || dm2 < 0 || gfr <= 0 || auc <= 0 || wbc < 0
        || neut < 0 || band < 0 || neut > 100 || band > 100 || neut + band > 100) {
        kpis.innerHTML = '';
        ancBox.className = 'v46-result-box is-warn';
        ancBox.textContent = 'ورودی نامعتبر است؛ مقادیر قد/وزن/GFR/AUC را بررسی کنید و مجموع درصد نوتروفیل‌ها را از ۱۰۰٪ بیشتر وارد نکنید.';
        rep = 'محاسبه انکولوژی انجام نشد: یک یا چند ورودی نامعتبر است.';
        return;
      }

      const bsa = Math.sqrt((ht * wt) / 3600);
      const totalDose = Math.round(bsa * dm2);
      const carboDose = Math.round(auc * (gfr + 25));

      kpis.innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">BSA (موستلر)</div><div class="v46-kpi-val">' + bsa.toFixed(2) + ' m²</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">حاصل‌ضرب BSA × دوز واردشده</div><div class="v46-kpi-val">' + totalDose + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">برآورد ریاضی Calvert</div><div class="v46-kpi-val">' + carboDose + ' mg</div></div>';

      const anc = Math.round(wbc * (neut + band) / 100);
      ancBox.className = 'v46-result-box is-warn';
      ancBox.textContent = 'ANC محاسبه‌شده: ' + anc + ' cells/µL. تفسیر، تصمیم درباره شیمی‌درمانی و اعتبار ورودی کلیوی باید توسط تیم انکولوژی و طبق پروتکل مصوب انجام شود.';
      rep = 'محاسبات انکولوژی (نه تأیید نسخه): BSA=' + bsa.toFixed(2) + ' m²، حاصل‌ضرب BSA × دوز واردشده=' + totalDose + 'mg، برآورد ریاضی Calvert=' + carboDose + 'mg، ANC=' + anc + ' cells/µL.';
    }
    root.querySelectorAll('input').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47OncRep').onclick = () => toReport(rep);
    calc();
  }

  function renderOncExtrav() {
    const root = ensureTab('onc-extrav');
    const AGENTS = [
      { id: 'anthra', name: 'آنتراسیکلین‌ها (دوکسوروبیسین، اپی‌روبیسین)' },
      { id: 'vinca', name: 'آلکالوئیدهای وینکا (وینکریستین، وینبلاستین)' },
      { id: 'taxane', name: 'تاکسان‌ها (پاکلی‌تاکسل، دوستاکسل)' },
      { id: 'plat', name: 'پلاتین‌ها (اگزالی‌پلاتین، سیس‌پلاتین)' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ثبت موضوع نشت داروی شیمی‌درمانی (Extravasation)</h2><p class="v46-ws-sub">این ابزار کمپرس، پادزهر یا اقدام درمانی پیشنهاد نمی‌کند؛ پروتکل اختصاصی دارو و مرکز را بررسی کنید.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47ExtRep">درج حادثه نشت در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>انتخاب گروه داروی سایتوتوکسیک</label><select id="v47ExtDrug">'
      + '<option value="" selected>انتخاب کنید</option>'
      + AGENTS.map((a) => '<option value="' + a.id + '">' + esc(a.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-warn" id="v47ExtBox">ابتدا گروه دارویی را برای ثبت انتخاب کنید؛ انتخاب، اقدام انجام‌شده را ثابت نمی‌کند.</div>'
      + '  </div>'
      + '</div>';

    let cur = null;
    function paint() {
      cur = AGENTS.find((a) => a.id === document.getElementById('v47ExtDrug').value) || null;
      document.getElementById('v47ExtBox').textContent = cur
        ? 'گروه انتخاب‌شده: ' + cur.name + '. برای مدیریت، به پروتکل جاری دارو و مرکز مراجعه کنید.'
        : 'ابتدا گروه دارویی را برای ثبت انتخاب کنید؛ انتخاب، اقدام انجام‌شده را ثابت نمی‌کند.';
    }
    document.getElementById('v47ExtDrug').onchange = paint;
    document.getElementById('v47ExtRep').onclick = () => {
      toReport('گروه دارویی انتخاب‌شده برای ثبت موضوع نشت: ' + (cur ? cur.name : 'هیچ گروهی انتخاب نشده') + '. اقدام درمانی در این ابزار ثبت یا تأیید نمی‌شود.');
    };
    paint();
  }

  function renderOncSafety() {
    const root = ensureTab('onc-safety');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ثبت عارضه و یادآوری ارزیابی تیم انکولوژی</h2><p class="v46-ws-sub">این ابزار دستور آنتی‌بیوتیک یا تصمیم تعویق/ادامه درمان صادر نمی‌کند.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OncSafRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">تب در بیمار با احتمال نوتروپنی</h3><div class="v46-result-box is-warn">به ارزیابی فوری بالینی و پروتکل مصوب مرکز نیاز است؛ این ابزار زمان‌بندی آزمایش، انتخاب آنتی‌بیوتیک یا درمان را تعیین نمی‌کند.</div></div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">ثبت نوع عارضه و درجه انتخاب‌شده</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>عارضه</label><select id="v47CtType"><option value="" selected>ثبت‌نشده</option><option>موکوزیت دهانی</option><option>تهوع و استفراغ (CINV)</option><option>نوروپاتی محیطی</option><option>اسهال ناشی از شیمی‌درمانی</option></select></div>'
      + '        <div class="v46-field"><label>درجه CTCAE ارزیابی‌شده توسط کاربر</label><select id="v47CtGr"><option value="" selected>ثبت‌نشده</option><option value="1">Grade 1</option><option value="2">Grade 2</option><option value="3">Grade 3</option><option value="4">Grade 4</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box is-warn" id="v47CtNote">درجه انتخاب‌شده در این ابزار تأیید بالینی یا تصمیم درمانی محسوب نمی‌شود.</div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v47OncSafRep').onclick = () => {
      const t = document.getElementById('v47CtType').value;
      const g = document.getElementById('v47CtGr').value;
      toReport('ثبت انتخاب‌شده برای بررسی عارضه انکولوژی: نوع=' + (t || 'ثبت‌نشده') + '، درجه=' + (g || 'ثبت‌نشده') + '. این ابزار درجه را تأیید یا تصمیم درمانی صادر نمی‌کند.');
    };
  }

  // ==========================================================================
  // 5. NEUROLOGY & STROKE UNIT (neu-nihss, neu-tpa, neu-icp)
  // ==========================================================================
  function renderNeuNihss() {
    const root = ensureTab('neu-nihss');
    const DOMAINS = [
      { id: 'loc', lbl: '۱. سطح هوشیاری و پاسخ (0-7)', max: 7 },
      { id: 'gaze', lbl: '۲. حرکت چشم / Gaze (0-2)', max: 2 },
      { id: 'vis', lbl: '۳. میدان بینایی (0-3)', max: 3 },
      { id: 'fac', lbl: '۴. فلج صورت (0-3)', max: 3 },
      { id: 'arm', lbl: '۵. ضعف حرکتی دو دست (0-8)', max: 8 },
      { id: 'leg', lbl: '۶. ضعف حرکتی دو پا (0-8)', max: 8 },
      { id: 'atax', lbl: '۷. آتاکسی اندام‌ها (0-2)', max: 2 },
      { id: 'sens', lbl: '۸. اختلال حسی (0-2)', max: 2 },
      { id: 'lang', lbl: '۹. تکلم / آفازی (0-3)', max: 3 },
      { id: 'dys', lbl: '۱۰. دیس‌آرتری (0-2)', max: 2 },
      { id: 'neg', lbl: '۱۱. غفلت / Extinction (0-2)', max: 2 }
    ];
    const st = {};
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ثبت امتیازهای NIHSS و GCS</h2><p class="v46-ws-sub">این محاسبه‌گر تشخیص، واجدشرایط‌بودن درمان یا تصمیم راه هوایی را تعیین نمی‌کند.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47NihRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">مقیاس کامل NIHSS</h3><div class="v46-field-grid">'
      + DOMAINS.map((d) => '<div class="v46-field"><label>' + esc(d.lbl) + '</label><input type="number" min="0" max="' + d.max + '" data-nih="' + d.id + '"></div>').join('')
      + '    </div><div class="v46-result-box" id="v47NihRes"></div></div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">مقیاس کمای گلاسکو (GCS) و مردمک‌ها</h3><div class="v46-field-grid">'
      + '      <div class="v46-field"><label>چشم (E 1-4)</label><select id="v47GcsE"><option value="" selected>ثبت‌نشده</option><option value="4">۴ — خودبه‌خود</option><option value="3">۳ — با صدا</option><option value="2">۲ — با درد</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>کلام (V 1-5)</label><select id="v47GcsV"><option value="" selected>ثبت‌نشده</option><option value="5">۵ — آگاه</option><option value="4">۴ — گیج</option><option value="3">۳ — کلمات نامربوط</option><option value="2">۲ — اصوات نامفهوم</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>حرکت (M 1-6)</label><select id="v47GcsM"><option value="" selected>ثبت‌نشده</option><option value="6">۶ — اطاعت دستور</option><option value="5">۵ — لوکالیزه درد</option><option value="4">۴ — عقب کشیدن</option><option value="3">۳ — دکورتیکه</option><option value="2">۲ — دسربره</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>مردمک راست / چپ</label><input type="text" id="v47Pupil" placeholder="یافته‌های مشاهده‌شده را وارد کنید"></div>'
      + '    </div><div class="v46-result-box" id="v47GcsRes"></div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const nihInputs = Array.from(root.querySelectorAll('[data-nih]'));
      const nihComplete = nihInputs.every((inp) => inp.value !== ''
        && Number.isFinite(Number(inp.value)) && Number(inp.value) >= 0 && Number(inp.value) <= Number(inp.max));
      const nih = nihComplete ? nihInputs.reduce((sum, inp) => sum + Number(inp.value), 0) : null;
      const nBox = document.getElementById('v47NihRes');
      nBox.className = 'v46-result-box is-warn';
      nBox.textContent = nihComplete
        ? 'امتیاز محاسبه‌شده NIHSS: ' + nih + ' / 42. امتیاز به‌تنهایی ارزیابی سکته یا تصمیم درمانی را تعیین نمی‌کند.'
        : 'برای محاسبه، همه حوزه‌های NIHSS را تکمیل کنید؛ خانه خالی صفر فرض نمی‌شود.';

      const eValue = document.getElementById('v47GcsE').value;
      const vValue = document.getElementById('v47GcsV').value;
      const mValue = document.getElementById('v47GcsM').value;
      const e = Number(eValue);
      const v = Number(vValue);
      const m = Number(mValue);
      const gcsComplete = eValue !== '' && vValue !== '' && mValue !== '';
      const gcs = gcsComplete ? e + v + m : null;
      const pup = document.getElementById('v47Pupil').value.trim();
      const gBox = document.getElementById('v47GcsRes');
      gBox.className = 'v46-result-box is-warn';
      gBox.textContent = gcsComplete
        ? 'GCS ثبت‌شده: ' + gcs + '/15 (E' + e + ' V' + v + ' M' + m + '). این عدد به‌تنهایی تصمیم راه هوایی را تعیین نمی‌کند. مردمک‌ها: ' + (pup || 'ثبت‌نشده')
        : 'برای محاسبه، E، V و M را تکمیل کنید؛ مقدار پیش‌فرضی فرض نمی‌شود.';
      rep = 'ثبت عصبی: NIHSS=' + (nihComplete ? nih + '/42' : 'ناقص؛ محاسبه نشد')
        + '؛ GCS=' + (gcsComplete ? gcs + '/15 (E' + e + 'V' + v + 'M' + m + ')' : 'ناقص؛ محاسبه نشد')
        + '؛ مردمک‌ها=' + (pup || 'ثبت‌نشده') + '.';
    }
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47NihRep').onclick = () => toReport(rep);
    calc();
  }

  function renderNeuTpa() {
    const root = ensureTab('neu-tpa');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ابزار کمکی سکته مغزی — محاسبه ریاضی Alteplase و تایمر</h2><p class="v46-ws-sub">محاسبه یا زمان‌سنج، واجدشرایط‌بودن بیمار یا دستور درمان را تعیین نمی‌کند.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47TpaRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر ریاضی دوز بر اساس وزن ثبت‌شده</h3>'
      + '      <div class="v46-field"><label>وزن اندازه‌گیری‌شده بیمار (kg)</label><input type="number" id="v47TpaWt" min="0"></div>'
      + '      <div class="v46-kpi-strip" id="v47TpaKpis"></div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-danger" id="v47TpaToggle">' + (timers.tpa.running ? 'توقف کرنومتر' : 'شروع تایمر Door-to-Needle') + '</button>'
      + '        <button type="button" class="v46-btn" id="v47TpaReset">صفر کردن تایمر</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">محدودیت‌های ابزار</h3><div class="v46-result-box is-warn">این ابزار معیارهای کامل ورود/منع درمان، تصویربرداری، تداخل‌ها و استثناهای پروتکل را ارزیابی نمی‌کند. تصمیم درمانی و تأیید دوز باید مستقل و طبق پروتکل مصوب انجام شود.</div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const wtValue = document.getElementById('v47TpaWt').value;
      const late = timers.tpa.sec > 3600;
      const kpis = document.getElementById('v47TpaKpis');
      if (wtValue === '' || !Number.isFinite(Number(wtValue)) || Number(wtValue) <= 0) {
        kpis.innerHTML = '<div class="v46-kpi"><div class="v46-kpi-lbl">محاسبه دوز</div><div class="v46-kpi-val">وزن معتبر وارد نشده</div></div>'
          + '<div class="v46-kpi"><div class="v46-kpi-lbl">Door-to-Needle</div><div class="v46-kpi-val" id="v47TpaClk" style="color:' + (late ? '#f43f5e' : '#10b981') + ';">' + fmtMMSS(timers.tpa.sec) + '</div></div>';
        rep = 'دوز محاسبه نشد: وزن معتبر ثبت نشده است؛ زمان سپری‌شده ' + fmtMMSS(timers.tpa.sec) + '.';
        return;
      }
      const wt = Number(wtValue);
      const total = Math.min(90, Number((wt * 0.9).toFixed(1)));
      const bolus = Number((total * 0.1).toFixed(1));
      const inf = Number((total - bolus).toFixed(1));
      kpis.innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">دوز کل (سقف ۹۰mg)</div><div class="v46-kpi-val">' + total + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">بولوس ۱۰٪ (۱ دقیقه)</div><div class="v46-kpi-val">' + bolus + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">انفوزیون ۹۰٪ (۶۰ دقیقه)</div><div class="v46-kpi-val">' + inf + ' mg/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">Door-to-Needle</div><div class="v46-kpi-val" id="v47TpaClk" style="color:' + (late ? '#f43f5e' : '#10b981') + ';">' + fmtMMSS(timers.tpa.sec) + '</div></div>';
      rep = 'محاسبه ریاضی Alteplase بر اساس وزن واردشده ' + wt + 'kg: کل ' + total + 'mg (بولوس محاسباتی ' + bolus + 'mg + مقدار باقیمانده ' + inf + 'mg). این خروجی صلاحیت یا دستور تزریق نیست؛ زمان سپری‌شده ' + fmtMMSS(timers.tpa.sec) + '.';
    }
    document.getElementById('v47TpaToggle').onclick = () => {
      if (timers.tpa.running) {
        window.clearInterval(timers.tpa.iv); timers.tpa.iv = 0; timers.tpa.running = false;
        document.getElementById('v47TpaToggle').textContent = 'ادامه کرنومتر';
      } else {
        timers.tpa.running = true;
        document.getElementById('v47TpaToggle').textContent = 'توقف کرنومتر';
        timers.tpa.iv = window.setInterval(() => {
          timers.tpa.sec += 1;
          const el = document.getElementById('v47TpaClk');
          if (el) { el.textContent = fmtMMSS(timers.tpa.sec); el.style.color = timers.tpa.sec > 3600 ? '#f43f5e' : '#10b981'; }
        }, 1000);
      }
    };
    document.getElementById('v47TpaReset').onclick = () => {
      if (timers.tpa.iv) window.clearInterval(timers.tpa.iv);
      timers.tpa.iv = 0; timers.tpa.running = false; timers.tpa.sec = 0;
      document.getElementById('v47TpaToggle').textContent = 'شروع تایمر';
      calc();
    };
    document.getElementById('v47TpaWt').addEventListener('input', calc);
    document.getElementById('v47TpaRep').onclick = () => toReport(rep);
    calc();
  }

  function renderNeuIcp() {
    const root = ensureTab('neu-icp');
    const logs = S().store.get('neu_seizure_log_v2', []);
    const list = Array.isArray(logs) ? logs : [];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">محاسبه شاخص‌های فشار و ثبت دستی رخداد تشنج</h2><p class="v46-ws-sub">اعداد محاسبه‌شده به‌تنهایی حد هدف یا برنامه درمانی را تعیین نمی‌کنند.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47IcpRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">محاسبه‌گر CPP و ICP</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>فشار سیستولیک SBP (mmHg)</label><input type="number" id="v47IcpSbp" min="0"></div>'
      + '        <div class="v46-field"><label>فشار دیاستولیک DBP (mmHg)</label><input type="number" id="v47IcpDbp" min="0"></div>'
      + '        <div class="v46-field"><label>فشار داخل جمجمه ICP (mmHg)</label><input type="number" id="v47IcpVal" min="0"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47IcpRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">ثبت حمله تشنج (Seizure Observation)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>نوع رخداد</label><select id="v47SzType"><option value="" selected>ثبت‌نشده</option><option>تونیک-کلونیک ژنرالیزه</option><option>کانونی (Focal) با حفظ هوشیاری</option><option>کانونی با افت هوشیاری</option><option>سایر / نامشخص</option></select></div>'
      + '        <div class="v46-field"><label>مدت ثبت‌شده (ثانیه)</label><input type="number" id="v47SzDur" min="0"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-danger" id="v47SzAdd">ثبت حمله تشنج</button>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>نوع</th><th>مدت</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.type) + '</td><td>' + x.dur + ' ثانیه</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">حمله تشنجی ثبت نشده است.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const sbpValue = document.getElementById('v47IcpSbp').value;
      const dbpValue = document.getElementById('v47IcpDbp').value;
      const icpValue = document.getElementById('v47IcpVal').value;
      const box = document.getElementById('v47IcpRes');
      if ([sbpValue, dbpValue, icpValue].some((value) => value === '')) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'برای محاسبه، SBP، DBP و ICP را ثبت کنید؛ مقدار پیش‌فرضی فرض نمی‌شود.';
        rep = 'محاسبه شاخص‌های فشار انجام نشد: ورودی ناقص است.';
        return;
      }
      const sbp = Number(sbpValue);
      const dbp = Number(dbpValue);
      const icp = Number(icpValue);
      if (![sbp, dbp, icp].every(Number.isFinite) || sbp < 0 || dbp < 0 || icp < 0) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'ورودی نامعتبر است؛ مقادیر معتبر و غیرمنفی وارد کنید.';
        rep = 'محاسبه شاخص‌های فشار انجام نشد: ورودی نامعتبر است.';
        return;
      }
      const map = Math.round((sbp + 2 * dbp) / 3);
      const cpp = map - icp;
      box.className = 'v46-result-box is-warn';
      box.innerHTML = '<strong>MAP محاسبه‌شده: ' + map + ' mmHg · ICP واردشده: ' + icp + ' · CPP محاسبه‌شده: ' + cpp + ' mmHg</strong><br>'
        + 'تفسیر و حدود هدف به زمینه بیمار و پروتکل تخصصی وابسته است؛ این ابزار هشدار یا دستور درمان تولید نمی‌کند.';
      rep = 'پایش فشار داخل جمجمه: BP ' + sbp + '/' + dbp + ' (MAP=' + map + ')، ICP=' + icp + ' و CPP=' + cpp + ' mmHg.' + (list.length ? (' حملات تشنج ثبت‌شده: ' + list.map((x) => x.type + ' (' + x.dur + 'ثانیه ساعت ' + x.time + ')').join('، ') + '.') : '');
    }
    ['v47IcpSbp', 'v47IcpDbp', 'v47IcpVal'].forEach((id) => document.getElementById(id).addEventListener('input', calc));
    document.getElementById('v47SzAdd').onclick = () => {
      const type = document.getElementById('v47SzType').value;
      const durValue = document.getElementById('v47SzDur').value;
      const dur = Number(durValue);
      if (!type || durValue === '' || !Number.isFinite(dur) || dur < 0) {
        toast('نوع رخداد و مدت ثبت‌شده را وارد کنید.');
        return;
      }
      S().store.set('neu_seizure_log_v2', [{ time: nowClock(), type, dur }, ...list].slice(0, 15));
      toast('رخداد ثبت شد.');
      renderNeuIcp();
    };
    document.getElementById('v47IcpRep').onclick = () => toReport(rep);
    calc();
  }

  // ==========================================================================
  // 6. ORTHOPEDICS & BURN UNIT (ort-6p, ort-burn, ort-care)
  // ==========================================================================
  function renderOrt6p() {
    const root = ensureTab('ort-6p');
    const P6 = [
      { id: 'pain', lbl: 'Pain — درد شدید پیشرونده و نامتناسب با آسیب (مقاوم به مسکن و تشدید با کشش غیرفعال)' },
      { id: 'pallor', lbl: 'Pallor — رنگ‌پریدگی یا سیانوز اندام دیستال (پرشدگی مویرگی > ۳ ثانیه)' },
      { id: 'paresthesia', lbl: 'Paresthesia — گزگز، بی‌حسی یا کاهش حس دیستال' },
      { id: 'paralysis', lbl: 'Paralysis — ناتوانی یا ضعف حرکت انگشتان اندام' },
      { id: 'pulseless', lbl: 'Pulselessness — کاهش یا عدم لمس نبض دیستال (یا سمع داپلر ضعیف)' },
      { id: 'poikilo', lbl: 'Poikilothermia — سردی قابل توجه اندام نسبت به سمت مقابل' }
    ];
    const st = {};
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ثبت یافته‌های ارزیابی نوروواسکولار 6P</h2><p class="v46-ws-sub">این فهرست تشخیص را رد یا تأیید نمی‌کند و نباید جای ارزیابی بالینی را بگیرد.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47SixRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>اندام تحت ارزیابی</label><input type="text" id="v47SixLimb" placeholder="اندام را وارد کنید"></div>'
      + '    <div class="v46-checklist">'
      + P6.map((p) => '<label class="v46-check-row' + (st[p.id] ? ' is-done' : '') + '"><input type="checkbox" data-p6="' + p.id + '"' + (st[p.id] ? ' checked' : '') + '><span>' + esc(p.lbl) + '</span></label>').join('')
      + '    </div>'
      + '    <div class="v46-result-box" id="v47SixRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const pos = P6.filter((p) => st[p.id]);
      const limb = document.getElementById('v47SixLimb').value.trim() || 'ثبت‌نشده';
      const box = document.getElementById('v47SixRes');
      if (pos.length > 0) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'موارد علامت‌خورده: ' + pos.length + ' از 6P. ابزار تشخیص یا اقدام درمانی تعیین نمی‌کند؛ یافته‌ها را فوراً با تیم بالینی و پروتکل مصوب بررسی کنید.';
      } else {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'هیچ موردی در این ابزار علامت‌گذاری نشده است؛ این موضوع طبیعی‌بودن معاینه یا رد سندرم کمپارتمان را اثبات نمی‌کند.';
      }
      rep = 'موارد علامت‌خورده در فهرست 6P برای ' + limb + ': ' + (pos.length ? pos.map((x) => x.id).join('، ') : 'هیچ موردی علامت‌گذاری نشده؛ نتیجه طبیعی‌بودن معاینه را ثابت نمی‌کند') + '.';
    }
    root.querySelectorAll('[data-p6]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-p6')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        calc();
      };
    });
    document.getElementById('v47SixLimb').addEventListener('input', calc);
    document.getElementById('v47SixRep').onclick = () => toReport(rep);
    calc();
  }

  function renderOrtBurn() {
    const root = ensureTab('ort-burn');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">احیای مایع سوختگی</h2><p class="v46-ws-sub">محاسبه‌گر فعلاً غیرفعال است.</p></div>'
      + '  </div>'
      + '  <div class="v46-panel"><div class="v46-result-box is-warn">فرمول و اهداف مایع‌رسانی به جمعیت بیمار، وسعت/نوع سوختگی، زمان شروع و پروتکل مرکز وابسته‌اند. تا زمان تأیید منبع بالینی و بازبینی متخصص، این ماژول حجم یا نرخ انفوزیون پیشنهاد نمی‌کند.</div></div>'
      + '</div>';
  }

  function renderOrtCare() {
    const root = ensureTab('ort-care');
    const CHECKS = [
      'وضعیت وزنه‌های تراکشن و مسیر طناب‌ها ارزیابی شود',
      'پوست اطراف پین‌ها از نظر قرمزی، ترشح و شل‌شدگی ارزیابی و یافته‌ها ثبت شود',
      'برنامه پیشگیری از DVT طبق دستور بیمار بررسی و مستند شود',
      'علائم احتمالی آمبولی چربی در زمینه بالینی بیمار بررسی و یافته‌ها ثبت شود'
    ];
    const st = {};
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">مراقبت تراکشن، پین‌سایت، گچ و غربالگری DVT / آمبولی چربی</h2><p class="v46-ws-sub">چک‌لیست اختصاصی ایمنی پرستاری بخش ارتوپدی و پیشگیری از عوارض بی‌حرکتی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OrtCareRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel"><div class="v46-checklist">'
      + CHECKS.map((t, i) => '<label class="v46-check-row' + (st['k' + i] ? ' is-done' : '') + '"><input type="checkbox" data-oc="k' + i + '"' + (st['k' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '  </div></div>'
      + '</div>';
    root.querySelectorAll('[data-oc]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-oc')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
      };
    });
    document.getElementById('v47OrtCareRep').onclick = () => {
      const done = CHECKS.filter((_, i) => st['k' + i]).length;
      toReport('موارد علامت‌خورده برای بازبینی در چک‌لیست ارتوپدی: ' + done + '/' + CHECKS.length + '. این شمارش انجام یا نتیجه ارزیابی را اثبات نمی‌کند.');
    };
  }

  // ==========================================================================
  // 7. PSYCHIATRY & BEHAVIORAL HEALTH (psy-risk, psy-restraint, psy-meds)
  // ==========================================================================
  function renderPsyRisk() {
    const root = ensureTab('psy-risk');
    const ASSESSMENT = [
      'افکار فعلی یا اخیر درباره خودکشی',
      'وجود قصد، برنامه یا اقدام مقدماتی',
      'دسترسی به وسیله یا روش موردنظر',
      'سابقه اقدام به خودکشی یا خودآسیبی',
      'تغییرات حاد مانند مسمومیت، روان‌پریشی یا آشفتگی',
      'عوامل حمایتی و زمینه بالینی مرتبط'
    ];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">موضوعات ارزیابی ایمنی روان‌پزشکی</h2><p class="v46-ws-sub">این فهرست امتیاز خطر نمی‌سازد و سطح پایش یا تصمیم درمانی تعیین نمی‌کند.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47PsyRRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel"><h3 class="v46-panel-title">حوزه‌هایی که توسط کاربر مرور شده‌اند</h3><div class="v46-checklist">'
      + ASSESSMENT.map((t, i) => '<label class="v46-check-row"><input type="checkbox" data-psy-assessment="' + i + '"><span>' + esc(t) + '</span></label>').join('')
      + '  </div><div class="v46-result-box is-warn" id="v47SadRes">تیک‌ها فقط مرور موضوع را نشان می‌دهند؛ وجود یا نبود مورد، سطح خطر، و برنامه مشاهده را ثبت نمی‌کنند. ارزیابی و تصمیم‌گیری باید توسط تیم بالینی و طبق سیاست مرکز انجام شود.</div></div>'
      + '</div>';

    document.getElementById('v47PsyRRep').onclick = () => {
      const reviewed = Array.from(root.querySelectorAll('[data-psy-assessment]:checked'))
        .map((cb) => ASSESSMENT[Number(cb.getAttribute('data-psy-assessment'))]);
      toReport('ارزیابی ایمنی روان‌پزشکی: موضوعات مرورشده در این ابزار (' + (reviewed.length ? reviewed.join('؛ ') : 'هیچ موضوعی انتخاب نشده') + '). این فهرست نتیجه ارزیابی، سطح خطر یا برنامه پایش را تعیین نمی‌کند.');
    };
  }

  function renderPsyRestraint() {
    const root = ensureTab('psy-restraint');
    const logs = S().store.get('psy_restraint_log_v2', []);
    const list = Array.isArray(logs) ? logs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">یادآور و ثبت دستی ارزیابی بیمار در زمان مهار</h2><p class="v46-ws-sub">یادآور ۱۵ دقیقه‌ای صرفاً ابزار کمکی است؛ فاصله و موارد ارزیابی باید طبق مقررات و سیاست مصوب مرکز تعیین شود.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47ResRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">شمارش معکوس یادآور ۱۵ دقیقه‌ای</h3>'
      + '      <div class="v46-kpi-strip"><div class="v46-kpi"><div class="v46-kpi-lbl">زمان تا پایش بعدی</div><div class="v46-kpi-val" id="v47ResClk">' + fmtMMSS(timers.restraint.remSec) + '</div></div></div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v47ResToggle">' + (timers.restraint.running ? 'توقف تایمر' : 'شروع چرخه ۱۵ دقیقه') + '</button>'
      + '        <button type="button" class="v46-btn is-ok" id="v47ResLogBtn">ثبت یادداشت ارزیابی انجام‌شده</button>'
      + '      </div>'
      + '      <div class="v46-field"><label>یادداشت ارزیابی واقعی که انجام شده است</label><input type="text" id="v47ResNote" placeholder="یافته‌ها و زمان ارزیابی را وارد کنید"></div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">یادداشت‌های ثبت‌شده (' + list.length + ')</h3>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>یادداشت ارزیابی ثبت‌شده</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.note) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">یادداشتی ثبت نشده است؛ این ابزار انجام ارزیابی را تأیید نمی‌کند.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v47ResToggle').onclick = () => {
      if (timers.restraint.running) {
        window.clearInterval(timers.restraint.iv); timers.restraint.iv = 0; timers.restraint.running = false;
        document.getElementById('v47ResToggle').textContent = 'ادامه یادآور';
      } else {
        timers.restraint.running = true;
        document.getElementById('v47ResToggle').textContent = 'توقف تایمر';
        timers.restraint.iv = window.setInterval(() => {
          timers.restraint.remSec = Math.max(0, timers.restraint.remSec - 1);
          const el = document.getElementById('v47ResClk');
          if (el) {
            el.textContent = fmtMMSS(timers.restraint.remSec);
            el.style.color = timers.restraint.remSec <= 60 ? '#f43f5e' : '';
          }
          if (timers.restraint.remSec === 0) {
            toast('زمان یادآور ۱۵ دقیقه‌ای رسید؛ ارزیابی واقعی و ثبت آن را جداگانه انجام دهید.');
            timers.restraint.remSec = 900;
          }
        }, 1000);
      }
    };
    document.getElementById('v47ResLogBtn').onclick = () => {
      const note = document.getElementById('v47ResNote').value.trim();
      if (!note) {
        toast('برای ثبت، یادداشت ارزیابی واقعی را وارد کنید.');
        return;
      }
      timers.restraint.remSec = 900;
      S().store.set('psy_restraint_log_v2', [{ time: nowClock(), note }, ...list].slice(0, 24));
      toast('یادداشت ثبت شد؛ یادآور ریست شد.');
      renderPsyRestraint();
    };
    document.getElementById('v47ResRep').onclick = () => {
      toReport('یادداشت‌های ثبت‌شده درباره ارزیابی در زمان مهار: ' + (list.length ? list.slice(0, 6).map((x) => '[' + x.time + '] ' + x.note).join('؛ ') : 'هیچ یادداشتی در این ابزار ثبت نشده است.'));
    };
  }

  function renderPsyMeds() {
    const root = ensureTab('psy-meds');
    const clinicalNotice = 'این ابزار عارضه را تشخیص نمی‌دهد و تغییر/قطع/نگه‌داشتن دارو یا درمان پیشنهاد نمی‌کند؛ پروتکل مصوب و ارزیابی تیم درمان لازم است.';
    const SCREENS = [
      { id: 'eps', name: 'عوارض اکستراپیرامیدال (EPS)' },
      { id: 'nms', name: 'سندرم نورولپتیک بدخیم (NMS)' },
      { id: 'lith', name: 'سمیت احتمالی لیتیوم' },
      { id: 'cloz', name: 'عوارض احتمالی کلوزاپین' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">موضوعات بازبینی داروهای اعصاب و روان</h2><p class="v46-ws-sub">این فهرست غربالگری تشخیصی یا دستور دارویی نیست.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47PsyMedRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>انتخاب سندرم / داروی تحت پایش</label><select id="v47PsyMedSel">'
      + '<option value="" selected>انتخاب کنید</option>'
      + SCREENS.map((s) => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-warn" id="v47PsyMedBox">موضوعی برای بازبینی انتخاب کنید. این ابزار تشخیص یا اقدام درمانی ارائه نمی‌کند.</div>'
      + '  </div>'
      + '</div>';

    let cur = null;
    function paint() {
      cur = SCREENS.find((s) => s.id === document.getElementById('v47PsyMedSel').value) || null;
      document.getElementById('v47PsyMedBox').textContent = cur
        ? cur.name + '. ' + clinicalNotice
        : 'موضوعی برای بازبینی انتخاب کنید. این ابزار تشخیص یا اقدام درمانی ارائه نمی‌کند.';
    }
    document.getElementById('v47PsyMedSel').onchange = paint;
    document.getElementById('v47PsyMedRep').onclick = () => toReport('موضوع بازبینی دارویی انتخاب‌شده: ' + (cur ? cur.name : 'هیچ موضوعی انتخاب نشده') + '. اقدام درمانی یا تشخیص در این ابزار ثبت نمی‌شود.');
  }

  // ==========================================================================
  // 8. INFECTIOUS DISEASE & ISOLATION (inf-iso, inf-sepsis, inf-abx)
  // ==========================================================================
  function renderInfIso() {
    const root = ensureTab('inf-iso');
    const MODES = [
      { id: 'air', name: 'هوایی (Airborne)' },
      { id: 'drop', name: 'قطره‌ای (Droplet)' },
      { id: 'cont', name: 'تماسی (Contact)' },
      { id: 'prot', name: 'محافظتی (Protective)' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">موضوع ایزولاسیون برای بازبینی</h2><p class="v46-ws-sub">انتخاب دسته به‌تنهایی نیازهای بیمار یا PPE را تعیین نمی‌کند؛ عامل بیماری‌زا و پروتکل جاری مرکز را بررسی کنید.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47IsoRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>نوع ایزولاسیون بیمار</label><select id="v47IsoSel">'
      + '<option value="" selected>انتخاب کنید</option>'
      + MODES.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-warn" id="v47IsoBox">انتخابی انجام نشده است. PPE، اتاق و انتقال باید طبق ارزیابی کنترل عفونت برای عامل مشخص تعیین شوند.</div>'
      + '  </div>'
      + '</div>';

    let cur = null;
    function paint() {
      cur = MODES.find((m) => m.id === document.getElementById('v47IsoSel').value) || null;
      document.getElementById('v47IsoBox').textContent = cur
        ? cur.name + ' انتخاب شد. اقدامات باید براساس عامل مشخص و پروتکل جاری مرکز تعیین شوند.'
        : 'انتخابی انجام نشده است. PPE، اتاق و انتقال باید طبق ارزیابی کنترل عفونت برای عامل مشخص تعیین شوند.';
    }
    document.getElementById('v47IsoSel').onchange = paint;
    document.getElementById('v47IsoRep').onclick = () => toReport('دسته ایزولاسیون انتخاب‌شده برای بازبینی: ' + (cur ? cur.name : 'هیچ دسته‌ای انتخاب نشده') + '. این ابزار برقرارشدن ایزولاسیون یا PPE را تأیید نمی‌کند.');
  }

  function renderInfSepsis() {
    const root = ensureTab('inf-sepsis');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">محاسبه اجزای qSOFA</h2><p class="v46-ws-sub">این محاسبه به‌تنهایی سپسیس را تشخیص یا رد نمی‌کند و دستور درمان یا احیای مایع نیست.</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47SepRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel"><h3 class="v46-panel-title">ورودی‌های امتیاز</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>تنفس RR (/min)</label><input type="number" id="v47SepRr" min="0" required></div>'
      + '        <div class="v46-field"><label>فشار سیستولیک SBP (mmHg)</label><input type="number" id="v47SepSbp" min="0" required></div>'
      + '        <div class="v46-field"><label>تغییر هوشیاری (GCS &lt; 15)</label><select id="v47SepGcs"><option value="" selected>نامشخص / وارد نشده</option><option value="0">خیر</option><option value="1">بله</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47SepRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const rrValue = document.getElementById('v47SepRr').value;
      const sbpValue = document.getElementById('v47SepSbp').value;
      const gcsValue = document.getElementById('v47SepGcs').value;
      const box = document.getElementById('v47SepRes');
      if (rrValue === '' || sbpValue === '' || gcsValue === '') {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'برای محاسبه، هر سه مؤلفه را وارد کنید؛ مقدار پیش‌فرضی فرض نمی‌شود.';
        rep = 'محاسبه اجزای qSOFA انجام نشد: داده‌های ورودی ناقص است.';
        return;
      }

      const rr = Number(rrValue);
      const sbp = Number(sbpValue);
      const gcs = Number(gcsValue);
      if (!Number.isFinite(rr) || rr < 0 || !Number.isFinite(sbp) || sbp < 0) {
        box.className = 'v46-result-box is-warn';
        box.textContent = 'مقادیر معتبر و غیرمنفی وارد کنید.';
        rep = 'محاسبه اجزای qSOFA انجام نشد: داده‌های ورودی نامعتبر است.';
        return;
      }
      const q = (rr >= 22 ? 1 : 0) + (sbp <= 100 ? 1 : 0) + gcs;
      box.className = 'v46-result-box is-warn';
      box.innerHTML = '<strong>اجزای محاسبه‌شده qSOFA: ' + q + ' / 3</strong><br>'
        + 'این عدد به‌تنهایی برای غربالگری یا رد سپسیس، تعیین شدت، یا انتخاب درمان کافی نیست.';
      rep = 'اجزای qSOFA محاسبه‌شده: ' + q + '/3 (RR=' + rr + '، SBP=' + sbp + ' mmHg، تغییر هوشیاری=' + (gcs ? 'بله' : 'خیر') + '). این عدد تشخیص یا دستور درمان نیست.';
    }
    ['v47SepRr', 'v47SepSbp'].forEach((id) => document.getElementById(id).addEventListener('input', calc));
    document.getElementById('v47SepGcs').addEventListener('change', calc);
    document.getElementById('v47SepRep').onclick = () => toReport(rep);
    calc();
  }

  function renderInfAbx() {
    const root = ensureTab('inf-abx');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">پایش سطح سرمی آنتی‌بیوتیک (TDM)</h2><p class="v46-ws-sub">محاسبه زمان نمونه‌گیری غیرفعال است تا توسط داروساز و پروتکل دارو/مرکز بازبینی شود.</p></div>'
      + '  </div>'
      + '  <div class="v46-panel"><div class="v46-result-box is-warn">زمان‌بندی نمونه و تفسیر غلظت به دارو، رژیم، زمان/مدت انفوزیون، عملکرد کلیه، وضعیت بیمار و روش پایش وابسته است. خروجی پیش‌فرض یا زمان‌بندی عمومی می‌تواند گمراه‌کننده باشد؛ تا تعیین مرجع معتبر، ابزار محاسبه ارائه نمی‌شود.</div></div>'
      + '</div>';
  }

  // Register all 24 extended workspaces with V46Workspaces
  const EXTENDED_RENDERERS = {
    'or-who': renderOrWho,
    'or-pacu': renderOrPacu,
    'or-timer': renderOrTimer,
    'ob-scores': renderObScores,
    'ob-pph': renderObPph,
    'ob-ctg': renderObCtg,
    'dia-uf': renderDiaUf,
    'dia-access': renderDiaAccess,
    'dia-comp': renderDiaComp,
    'onc-calc': renderOncCalc,
    'onc-extrav': renderOncExtrav,
    'onc-safety': renderOncSafety,
    'neu-nihss': renderNeuNihss,
    'neu-tpa': renderNeuTpa,
    'neu-icp': renderNeuIcp,
    'ort-6p': renderOrt6p,
    'ort-burn': renderOrtBurn,
    'ort-care': renderOrtCare,
    'psy-risk': renderPsyRisk,
    'psy-restraint': renderPsyRestraint,
    'psy-meds': renderPsyMeds,
    'inf-iso': renderInfIso,
    'inf-sepsis': renderInfSepsis,
    'inf-abx': renderInfAbx
  };

  if (window.V46Workspaces && typeof window.V46Workspaces.register === 'function') {
    window.V46Workspaces.register(EXTENDED_RENDERERS, pauseAllExtendedTimers);
  }
})();

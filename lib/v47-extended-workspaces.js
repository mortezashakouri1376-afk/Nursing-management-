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
  function toReport(txt) { W().insertIntoNursingReport(txt); }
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

    const st = S().store.get('or_who_check', {});
    const cnt = S().store.get('or_counts', {
      gauzeInit: 20, gauzeAdd: 0, gauzeFinal: 20,
      needleInit: 4, needleAdd: 0, needleFinal: 4,
      instInit: 18, instAdd: 0, instFinal: 18
    });

    function draw() {
      const doneIn = SIGN_IN.filter((_, i) => st['in' + i]).length;
      const doneTo = TIME_OUT.filter((_, i) => st['to' + i]).length;
      const doneSo = SIGN_OUT.filter((_, i) => st['so' + i]).length;
      const gDiff = (Number(cnt.gauzeInit) + Number(cnt.gauzeAdd)) - Number(cnt.gauzeFinal);
      const nDiff = (Number(cnt.needleInit) + Number(cnt.needleAdd)) - Number(cnt.needleFinal);
      const iDiff = (Number(cnt.instInit) + Number(cnt.instAdd)) - Number(cnt.instFinal);
      const hasDiscrepancy = gDiff !== 0 || nDiff !== 0 || iDiff !== 0;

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
        + '      <tr><td>گاز و لانگ‌گاز</td><td><input type="number" min="0" data-cnt="gauzeInit" value="' + cnt.gauzeInit + '"></td><td><input type="number" min="0" data-cnt="gauzeAdd" value="' + cnt.gauzeAdd + '"></td><td><input type="number" min="0" data-cnt="gauzeFinal" value="' + cnt.gauzeFinal + '"></td><td style="font-weight:800;color:' + (gDiff === 0 ? '#10b981' : '#f43f5e') + ';">' + (gDiff === 0 ? 'مطابق ✓' : ('مغایرت ' + gDiff)) + '</td></tr>'
        + '      <tr><td>سوزن و تیغ بیستوری</td><td><input type="number" min="0" data-cnt="needleInit" value="' + cnt.needleInit + '"></td><td><input type="number" min="0" data-cnt="needleAdd" value="' + cnt.needleAdd + '"></td><td><input type="number" min="0" data-cnt="needleFinal" value="' + cnt.needleFinal + '"></td><td style="font-weight:800;color:' + (nDiff === 0 ? '#10b981' : '#f43f5e') + ';">' + (nDiff === 0 ? 'مطابق ✓' : ('مغایرت ' + nDiff)) + '</td></tr>'
        + '      <tr><td>ابزار و پنس جراحی</td><td><input type="number" min="0" data-cnt="instInit" value="' + cnt.instInit + '"></td><td><input type="number" min="0" data-cnt="instAdd" value="' + cnt.instAdd + '"></td><td><input type="number" min="0" data-cnt="instFinal" value="' + cnt.instFinal + '"></td><td style="font-weight:800;color:' + (iDiff === 0 ? '#10b981' : '#f43f5e') + ';">' + (iDiff === 0 ? 'مطابق ✓' : ('مغایرت ' + iDiff)) + '</td></tr>'
        + '    </tbody></table></div>'
        + '    <div class="v46-result-box ' + (hasDiscrepancy ? 'is-danger' : 'is-ok') + '">'
        + (hasDiscrepancy
          ? '<strong>هشدار مغایرت شمارش (Never Event Alert)!</strong> بستن موضع عمل متوقف شود، جراح مطلع گردد، محیط و سطل‌ها بازرسی و در صورت عدم یافتن، گرافی حین عمل (C-Arm / X-Ray) انجام شود.'
          : '<strong>شمارش کامل و صحیح است:</strong> تعداد اولیه + افزوده‌شده با شمارش نهایی گاز، سوزن و ابزار کاملاً منطبق است.')
        + '    </div>'
        + '  </div>'
        + '</div>';

      root.querySelectorAll('[data-who]').forEach((cb) => {
        cb.onchange = () => {
          st[cb.getAttribute('data-who')] = cb.checked;
          S().store.set('or_who_check', st);
          draw();
        };
      });
      root.querySelectorAll('[data-cnt]').forEach((inp) => {
        inp.onchange = () => {
          cnt[inp.getAttribute('data-cnt')] = Math.max(0, Number(inp.value) || 0);
          S().store.set('or_counts', cnt);
          draw();
        };
      });
      document.getElementById('v47OrWhoReset').onclick = () => {
        Object.keys(st).forEach((k) => delete st[k]);
        S().store.set('or_who_check', {});
        S().store.set('or_counts', { gauzeInit: 20, gauzeAdd: 0, gauzeFinal: 20, needleInit: 4, needleAdd: 0, needleFinal: 4, instInit: 18, instAdd: 0, instFinal: 18 });
        toast('چک‌لیست WHO برای کیس جدید آماده شد');
        renderOrWho();
      };
      document.getElementById('v47OrWhoRep').onclick = () => {
        toReport('چک‌لیست ایمنی جراحی WHO تکمیل شد: Sign-In (' + doneIn + '/' + SIGN_IN.length + ')، Time-Out (' + doneTo + '/' + TIME_OUT.length + ')، Sign-Out (' + doneSo + '/' + SIGN_OUT.length + '). وضعیت شمارش گاز/سوزن/ابزار: ' + (hasDiscrepancy ? 'دارای مغایرت — نیاز به بررسی فوری و گرافی.' : 'کاملاً مطابق و بدون کسری (تایید پرستار اسکراب و سیرکولر).'));
      };
    }
    draw();
  }

  function renderOrPacu() {
    const root = ensureTab('or-pacu');
    const saved = S().store.get('or_aldrete', { act: 2, resp: 2, circ: 2, cons: 2, spo2: 2, pain: 2, ponv: 'خیر' });
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">مقیاس ترخیص ریکاوری PACU (Modified Aldrete Score 0–10)</h2>'
      + '      <p class="v46-ws-sub">امتیاز ≥ ۹ از ۱۰ معیار استاندارد ترخیص ایمن بیمار از ریکاوری به بخش بستری است.</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47AldRep">درج در گزارش پرستاری</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>۱. فعالیت حرکتی (Activity)</label><select id="v47AldAct"><option value="2">۲ — حرکت ارادی ۴ اندام</option><option value="1">۱ — حرکت ۲ اندام</option><option value="0">۰ — بدون حرکت اندام</option></select></div>'
      + '      <div class="v46-field"><label>۲. تنفس (Respiration)</label><select id="v47AldResp"><option value="2">۲ — تنفس عمیق و سرفه موثر</option><option value="1">۱ — دیسپنه یا تنفس محدود</option><option value="0">۰ — آپنه / نیاز به تهویه</option></select></div>'
      + '      <div class="v46-field"><label>۳. گردش خون (BP نسبت به پایه)</label><select id="v47AldCirc"><option value="2">۲ — تغییر BP کمتر از ۲۰٪ پایه</option><option value="1">۱ — تغییر BP بین ۲۰ تا ۵۰٪</option><option value="0">۰ — تغییر BP بیش از ۵۰٪</option></select></div>'
      + '      <div class="v46-field"><label>۴. هوشیاری (Consciousness)</label><select id="v47AldCons"><option value="2">۲ — کاملاً بیدار و آگاه</option><option value="1">۱ — با صدا زدن بیدار می‌شود</option><option value="0">۰ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>۵. اکسیژناسیون (SpO2)</label><select id="v47AldSpo2"><option value="2">۲ — SpO2 > 92% در هوای اتاق</option><option value="1">۱ — نیاز به O2 برای SpO2 > 90%</option><option value="0">۰ — SpO2 < 90% حتی با O2</option></select></div>'
      + '      <div class="v46-field"><label>درد پس از عمل (NRS 0-10)</label><input type="number" id="v47AldPain" min="0" max="10" value="' + esc(saved.pain) + '"></div>'
      + '      <div class="v46-field"><label>تهوع/استفراغ (PONV)</label><select id="v47AldPonv"><option value="خیر">خیر (کنترل‌شده)</option><option value="خفیف">خفیف — نیاز به اندانسترون</option><option value="شدید">شدید / استفراغ فعال</option></select></div>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v47AldRes"></div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v47AldAct').value = saved.act;
    document.getElementById('v47AldResp').value = saved.resp;
    document.getElementById('v47AldCirc').value = saved.circ;
    document.getElementById('v47AldCons').value = saved.cons;
    document.getElementById('v47AldSpo2').value = saved.spo2;
    document.getElementById('v47AldPonv').value = saved.ponv || 'خیر';

    let repTxt = '';
    function calc() {
      const act = Number(document.getElementById('v47AldAct').value);
      const resp = Number(document.getElementById('v47AldResp').value);
      const circ = Number(document.getElementById('v47AldCirc').value);
      const cons = Number(document.getElementById('v47AldCons').value);
      const spo2 = Number(document.getElementById('v47AldSpo2').value);
      const pain = Math.max(0, Math.min(10, Number(document.getElementById('v47AldPain').value) || 0));
      const ponv = document.getElementById('v47AldPonv').value;
      S().store.set('or_aldrete', { act, resp, circ, cons, spo2, pain, ponv });
      const total = act + resp + circ + cons + spo2;
      const ready = total >= 9 && pain <= 4 && ponv !== 'شدید';
      const box = document.getElementById('v47AldRes');
      box.className = 'v46-result-box ' + (ready ? 'is-ok' : (total >= 7 ? 'is-warn' : 'is-danger'));
      box.innerHTML = '<strong>امتیاز Modified Aldrete: ' + total + ' / 10</strong> — '
        + (ready ? 'آماده ترخیص ایمن از ریکاوری PACU به بخش (با تایید متخصص بیهوشی).' : 'هنوز واجد شرایط ترخیص نیست — ادامه پایش هر ۱۵ دقیقه، کنترل درد/PONV و اکسیژناسیون.');
      repTxt = 'ارزیابی ریکاوری PACU: امتیاز Modified Aldrete برابر ' + total + '/10 (درد NRS=' + pain + '، PONV: ' + ponv + ')؛ ' + (ready ? 'بیمار با وضعیت پایدار آماده انتقال به بخش است.' : 'ادامه پایش در ریکاوری تا دستیابی به امتیاز ≥9.');
    }
    root.querySelectorAll('select, input').forEach((el) => el.addEventListener('change', calc));
    document.getElementById('v47AldRep').onclick = () => toReport(repTxt);
    calc();
  }

  function renderOrTimer() {
    const root = ensureTab('or-timer');
    const abxLogs = S().store.get('or_abx_log', []);
    const list = Array.isArray(abxLogs) ? abxLogs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">تایمر تورنیکت پنوماتیک و زمان‌بندی تکرار آنتی‌بیوتیک حین عمل</h2>'
      + '      <p class="v46-ws-sub">هشدار ایمنی ایسکمی اندام در ۶۰، ۹۰ و ۱۲۰ دقیقه + یادآور دوز مجدد سفازولین هر ۴ ساعت</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OrTmRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تایمر زنده تورنیکت اندام</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>اندام هدف</label><select id="v47TqLimb"><option>اندام تحتانی راست</option><option>اندام تحتانی چپ</option><option>اندام فوقانی راست</option><option>اندام فوقانی چپ</option></select></div>'
      + '        <div class="v46-field"><label>فشار کاف (mmHg)</label><input type="number" id="v47TqPress" value="280" min="150" max="400"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip">'
      + '        <div class="v46-kpi"><div class="v46-kpi-lbl">زمان باد شدن تورنیکت</div><div class="v46-kpi-val" id="v47TqClock">' + fmtMMSS(timers.tourniquet.sec) + '</div></div>'
      + '        <div class="v46-kpi"><div class="v46-kpi-lbl">وضعیت ایمنی</div><div class="v46-kpi-val" id="v47TqStat" style="font-size:15px;">آماده</div></div>'
      + '      </div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v47TqToggle">' + (timers.tourniquet.running ? 'توقف موقت' : 'باد کردن و شروع تایمر') + '</button>'
      + '        <button type="button" class="v46-btn" id="v47TqReset">تخلیه و صفر کردن</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">ثبت آنتی‌بیوتیک پروفیلاکسی حین عمل (Redosing)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>دارو</label><select id="v47OrAbxDrug"><option>سفازولین ۲ گرم IV (تکرار هر ۴ ساعت)</option><option>کلیندامایسین ۹۰۰mg IV (تکرار هر ۶ ساعت)</option><option>ونکومایسین ۱ گرم IV (انفوزیون آهسته)</option><option>مترونیدازول ۵۰۰mg IV</option></select></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-ok" id="v47OrAbxAdd">ثبت زمان تزریق اکنون</button>'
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
      const mins = Math.floor(timers.tourniquet.sec / 60);
      if (mins >= 120) { st.textContent = 'بحرانی ≥۱۲۰ دقیقه — تخلیه فوری!'; st.style.color = '#f43f5e'; }
      else if (mins >= 90) { st.textContent = 'هشدار ≥۹۰ دقیقه — اطلاع به جراح'; st.style.color = '#f59e0b'; }
      else if (mins >= 60) { st.textContent = 'پایش ۶۰ دقیقه گذشت'; st.style.color = '#f59e0b'; }
      else { st.textContent = timers.tourniquet.running ? 'در محدوده ایمن (<۶۰ دقیقه)' : 'آماده'; st.style.color = '#10b981'; }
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
      document.getElementById('v47TqToggle').textContent = 'باد کردن و شروع تایمر';
      paintTq();
    };
    document.getElementById('v47OrAbxAdd').onclick = () => {
      const drug = document.getElementById('v47OrAbxDrug').value;
      S().store.set('or_abx_log', [{ time: nowClock(), drug }, ...list].slice(0, 12));
      toast('زمان تزریق آنتی‌بیوتیک ثبت شد');
      renderOrTimer();
    };
    document.getElementById('v47OrTmRep').onclick = () => {
      const limb = document.getElementById('v47TqLimb').value;
      const p = document.getElementById('v47TqPress').value;
      const abxTxt = list.length ? ('؛ آنتی‌بیوتیک: ' + list.map((x) => x.drug + ' (' + x.time + ')').join('، ')) : '';
      toReport('پایش حین عمل: تورنیکت روی ' + limb + ' با فشار ' + p + ' mmHg به مدت ' + fmtMMSS(timers.tourniquet.sec) + ' (پوست زیر کاف و نبض دیستال پس از تخلیه بررسی شد)' + abxTxt + '.');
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
      + '        <div class="v46-field"><label>رنگ پوست (Appearance)</label><select id="v47Ap1"><option value="2" selected>۲ — کاملاً صورتی</option><option value="1">۱ — تنه صورتی، انتهاها کبود</option><option value="0">۰ — سیانوز یا رنگ‌پریدگی کامل</option></select></div>'
      + '        <div class="v46-field"><label>ضربان قلب (Pulse)</label><select id="v47Ap2"><option value="2" selected>۲ — ≥ ۱۰۰ ضربه/دقیقه</option><option value="1">۱ — کمتر از ۱۰۰</option><option value="0">۰ — بدون ضربان</option></select></div>'
      + '        <div class="v46-field"><label>پاسخ تحریکی (Grimace)</label><select id="v47Ap3"><option value="2" selected>۲ — گریه قوی / عطسه</option><option value="1">۱ — چین‌خوردگی صورت</option><option value="0">۰ — بدون پاسخ</option></select></div>'
      + '        <div class="v46-field"><label>تون عضلانی (Activity)</label><select id="v47Ap4"><option value="2" selected>۲ — حرکت فعال اندام‌ها</option><option value="1">۱ — فلکسیون خفیف</option><option value="0">۰ — شل و بی‌حرکت</option></select></div>'
      + '        <div class="v46-field"><label>تنفس (Respiration)</label><select id="v47Ap5"><option value="2" selected>۲ — منظم و گریه قوی</option><option value="1">۱ — آهسته و نامنظم</option><option value="0">۰ — آپنه / بدون تنفس</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47ApRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">امتیاز بیشاپ (Bishop Score 0–13)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>دیلاتاسیون سرویکس</label><select id="v47Bi1"><option value="0">۰ — بسته</option><option value="1">۱ — ۱ تا ۲ سانتی‌متر</option><option value="2" selected>۲ — ۳ تا ۴ سانتی‌متر</option><option value="3">۳ — ≥ ۵ سانتی‌متر</option></select></div>'
      + '        <div class="v46-field"><label>افاسمان (%)</label><select id="v47Bi2"><option value="0">۰ — ۰ تا ۳۰٪</option><option value="1">۱ — ۴۰ تا ۵۰٪</option><option value="2" selected>۲ — ۶۰ تا ۷۰٪</option><option value="3">۳ — ≥ ۸۰٪</option></select></div>'
      + '        <div class="v46-field"><label>استیشن سر جنین</label><select id="v47Bi3"><option value="0">۰ — (-3)</option><option value="1" selected>۱ — (-2)</option><option value="2">۲ — (-1 یا 0)</option><option value="3">۳ — (+1 یا +2)</option></select></div>'
      + '        <div class="v46-field"><label>قوام سرویکس</label><select id="v47Bi4"><option value="0">۰ — سفت</option><option value="1" selected>۱ — متوسط</option><option value="2">۲ — نرم</option></select></div>'
      + '        <div class="v46-field"><label>موقعیت سرویکس</label><select id="v47Bi5"><option value="0">۰ — خلفی</option><option value="1" selected>۱ — میانی</option><option value="2">۲ — قدامی</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47BiRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const ap = [1, 2, 3, 4, 5].reduce((s, n) => s + Number(document.getElementById('v47Ap' + n).value), 0);
      const apBox = document.getElementById('v47ApRes');
      const apTier = ap >= 7 ? 'نرمال و پایدار (۷-۱۰)' : (ap >= 4 ? 'نیازمند تحریک، اکسیژن یا تهویه کمکی (۴-۶)' : 'بحرانی — احیای فوری نوزاد NRP (۰-۳)');
      apBox.className = 'v46-result-box ' + (ap >= 7 ? 'is-ok' : (ap >= 4 ? 'is-warn' : 'is-danger'));
      apBox.innerHTML = '<strong>امتیاز آپگار: ' + ap + ' / 10</strong> — ' + apTier;

      const bi = [1, 2, 3, 4, 5].reduce((s, n) => s + Number(document.getElementById('v47Bi' + n).value), 0);
      const biBox = document.getElementById('v47BiRes');
      const biTier = bi >= 8 ? 'سرویکس مطلوب — شانس بالای موفقیت القای زایمان طبیعی (≥۸)' : (bi >= 6 ? 'آمادگی متوسط — بررسی نیاز به رسیده کردن سرویکس' : 'سرویکس نامطلوب (≤۵) — نیاز به Cervical Ripening');
      biBox.className = 'v46-result-box ' + (bi >= 8 ? 'is-ok' : 'is-warn');
      biBox.innerHTML = '<strong>امتیاز بیشاپ: ' + bi + ' / 13</strong> — ' + biTier;

      rep = 'ارزیابی مامایی و نوزاد: امتیاز آپگار ' + ap + '/10 (' + apTier + ')؛ امتیاز بیشاپ سرویکس ' + bi + '/13 (' + biTier + ').';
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
    const stage = totalMl >= 1500 ? { s: 'مرحله ۳ بحرانی (≥1500mL)', cls: 'is-danger', act: 'فعال‌سازی فوری پروتکل تزریق خون حجیم (MTP)، ۲ رگ 16G، اکس‌توسین/متیل‌ارگونوین/میزوپروستول/ترانگزامیک اسید و اطلاع به اتاق عمل.' }
      : (totalMl >= 1000 ? { s: 'مرحله ۲ هشدار خونریزی (1000–1499mL)', cls: 'is-danger', act: 'فراخوان تیم مامایی/بیهوشی، ماساژ فوندوس رحم، ارزیابی ۴T (Tone, Trauma, Tissue, Thrombin) و آماده‌سازی ۲ واحد پک‌سل.' }
        : (totalMl >= 500 ? { s: 'مرحله ۱ خونریزی (500–999mL)', cls: 'is-warn', act: 'افزایش پایش علائم حیاتی هر ۵-۱۰ دقیقه، ماساژ رحم، بررسی مثانه پر و تجویز یوتروتونیک خط اول.' }
          : { s: 'محدوده قابل انتظار (<500mL)', cls: 'is-ok', act: 'ادامه پایش روتین فوندوس رحم، لوکیا و علائم حیاتی مادر.' }));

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
      + '      <div class="v46-kpi-strip"><div class="v46-kpi"><div class="v46-kpi-lbl">جمع کل QBL</div><div class="v46-kpi-val" style="color:' + (totalMl >= 1000 ? '#f43f5e' : '#10b981') + ';">' + totalMl + ' mL</div></div></div>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>منبع اندازه‌گیری</label><select id="v47QblSrc"><option>پد/زیرانداز توزین‌شده</option><option>درپ مدرج زیر باسن</option><option>مخزن ساکشن (پس از کسر مایع آمنیوتیک)</option><option>گاز جراحی آغشته</option></select></div>'
      + '        <div class="v46-field"><label>حجم خون خالص (mL)</label><input type="number" id="v47QblMl" min="10" max="3000" value="150"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-primary" id="v47QblAdd">افزودن به QBL</button>'
      + '      <div class="v46-result-box ' + stage.cls + '"><strong>' + stage.s + '</strong><br>' + stage.act + '</div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">پایش سمیت سولفات منیزیم (MgSO4 — پره‌اکلامپسی)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>تعداد تنفس RR (/min)</label><input type="number" id="v47MgRr" value="16" min="4" max="40"></div>'
      + '        <div class="v46-field"><label>برون‌ده ادرار (mL/hr)</label><input type="number" id="v47MgUop" value="45" min="0" max="300"></div>'
      + '        <div class="v46-field"><label>رفلکس تاندونی (DTR)</label><select id="v47MgDtr"><option value="normal">طبیعی (+2)</option><option value="brisk">تشدیدیافته (+3/+4)</option><option value="absent">کاهش‌یافته یا غایب (0)</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47MgRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let mgSummary = '';
    function calcMg() {
      const rr = Number(document.getElementById('v47MgRr').value) || 0;
      const uop = Number(document.getElementById('v47MgUop').value) || 0;
      const dtr = document.getElementById('v47MgDtr').value;
      const toxic = rr < 12 || uop < 30 || dtr === 'absent';
      const box = document.getElementById('v47MgRes');
      box.className = 'v46-result-box ' + (toxic ? 'is-danger' : 'is-ok');
      box.innerHTML = toxic
        ? '<strong>هشدار سمیت سولفات منیزیم!</strong> انفوزیون MgSO4 فوراً قطع شود، پزشک مطلع گردد و آنتی‌دوت <strong>گلوکونات کلسیم ۱۰٪ (۱ گرم آهسته IV در ۳ دقیقه)</strong> آماده و طبق دستور تزریق شود.'
        : '<strong>پایش MgSO4 در محدوده ایمن:</strong> تنفس ≥ ۱۲، ادرار ≥ ۳۰ mL/hr و رفلکس کشککی حاضر است.';
      mgSummary = 'پایش MgSO4: RR=' + rr + '، ادرار=' + uop + ' mL/hr، DTR=' + dtr + (toxic ? ' (هشدار سمیت — آمادگی گلوکونات کلسیم).' : ' (ایمن).');
    }

    document.getElementById('v47QblAdd').onclick = () => {
      const src = document.getElementById('v47QblSrc').value;
      const ml = Math.max(1, Number(document.getElementById('v47QblMl').value) || 0);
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
      + '      <p class="v46-ws-sub">تحلیل FHR پایه، تغییرپذیری و افت‌ها همراه با اقدامات فوری احیای داخل رحمی</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47CtgRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>FHR پایه (bpm)</label><input type="number" id="v47CtgFhr" value="138" min="60" max="220"></div>'
      + '      <div class="v46-field"><label>تغییرپذیری (Variability)</label><select id="v47CtgVar"><option value="mod" selected>متوسط (6–25 bpm — نرمال)</option><option value="min">حداقل (≤5 bpm)</option><option value="absent">غایب (0 bpm)</option><option value="marked">شدید (>25 bpm)</option></select></div>'
      + '      <div class="v46-field"><label>افت ضربان (Decelerations)</label><select id="v47CtgDec"><option value="none" selected>بدون افت یا افت زودرس (Early)</option><option value="var">افت متغیر (Variable)</option><option value="late">افت دیررس تکرارشونده (Recurrent Late)</option><option value="sinus">الگوی سینوسی (Sinusoidal)</option></select></div>'
      + '    </div>'
      + '    <div class="v46-result-box" id="v47CtgRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const fhr = Number(document.getElementById('v47CtgFhr').value) || 135;
      const v = document.getElementById('v47CtgVar').value;
      const d = document.getElementById('v47CtgDec').value;
      let cat = 'Category I (نرمال)', cls = 'is-ok', act = 'وضعیت اسید-باز جنین اطمینان‌بخش است؛ ادامه پایش روتین مامایی.';
      if (d === 'sinus' || (v === 'absent' && (d === 'late' || d === 'var' || fhr < 110))) {
        cat = 'Category III (غیرطبیعی — اورژانس مامایی)';
        cls = 'is-danger';
        act = 'احیای فوری داخل رحمی: پوزیشن به پهلوی چپ، قطع اکسی‌توسین، بولوس سرم رینگر، اکسیژن مادر، معاینه پرولاپس بند ناف و آمادگی فوری برای ختم بارداری/سزارین اورژانسی.';
      } else if (fhr < 110 || fhr > 160 || v !== 'mod' || d !== 'none') {
        cat = 'Category II (نامشخص — نیازمند پایش مستمر)';
        cls = 'is-warn';
        act = 'تغییر پوزیشن مادر، هیدراسیون IV، کاهش/قطع محرک رحمی در صورت تاکی‌سیستول و ارزیابی مجدد مداوم نوار CTG همراه اطلاع به پزشک.';
      }
      const box = document.getElementById('v47CtgRes');
      box.className = 'v46-result-box ' + cls;
      box.innerHTML = '<strong>' + cat + '</strong><br>' + act;
      rep = 'ارزیابی CTG جنین: FHR پایه ' + fhr + ' bpm، دسته‌بندی ' + cat + '؛ ' + act;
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
      + '      <p class="v46-ws-sub">پایش ایمنی نرخ برداشت مایع (هشدار >13 mL/kg/hr) و ارزیابی کفایت جلسه همودیالیز</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47DiaUfRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">تنظیم وزن خشک و نرخ UF</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>وزن فعلی قبل دیالیز (kg)</label><input type="number" step="0.1" id="v47DiaPreW" value="72.8"></div>'
      + '        <div class="v46-field"><label>وزن خشک هدف (kg)</label><input type="number" step="0.1" id="v47DiaDryW" value="70.0"></div>'
      + '        <div class="v46-field"><label>مایع پرایم/شستشو/خوراکی (mL)</label><input type="number" id="v47DiaPrime" value="300"></div>'
      + '        <div class="v46-field"><label>مدت جلسه دیالیز (ساعت)</label><input type="number" step="0.5" id="v47DiaHrs" value="4" min="1" max="8"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v47DiaUfKpis"></div>'
      + '      <div class="v46-result-box" id="v47DiaUfRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">کفایت دیالیز — URR% و Daugirdas spKt/V</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>BUN قبل دیالیز (mg/dL)</label><input type="number" id="v47DiaBunPre" value="72"></div>'
      + '        <div class="v46-field"><label>BUN بعد دیالیز (mg/dL)</label><input type="number" id="v47DiaBunPost" value="21"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47DiaKtvRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const preW = Math.max(20, Number(document.getElementById('v47DiaPreW').value) || 70);
      const dryW = Math.max(20, Number(document.getElementById('v47DiaDryW').value) || 68);
      const prime = Math.max(0, Number(document.getElementById('v47DiaPrime').value) || 0);
      const hrs = Math.max(0.5, Number(document.getElementById('v47DiaHrs').value) || 4);
      const idwg = Math.max(0, preW - dryW);
      const totalUf = Math.round(idwg * 1000 + prime);
      const ufRate = Math.round(totalUf / hrs);
      const ufrKg = Number((ufRate / dryW).toFixed(1));
      const highUfr = ufrKg > 13;

      document.getElementById('v47DiaUfKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">افزایش وزن بین ۲ جلسه (IDWG)</div><div class="v46-kpi-val">' + idwg.toFixed(1) + ' kg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">کل UF هدف</div><div class="v46-kpi-val">' + totalUf + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">نرخ ساعتی UF</div><div class="v46-kpi-val">' + ufRate + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">UFR وزنی</div><div class="v46-kpi-val" style="color:' + (highUfr ? '#f43f5e' : '#10b981') + ';">' + ufrKg + ' mL/kg/h</div></div>';

      const ufBox = document.getElementById('v47DiaUfRes');
      ufBox.className = 'v46-result-box ' + (highUfr ? 'is-danger' : 'is-ok');
      ufBox.innerHTML = highUfr
        ? '<strong>هشدار نرخ بالای UF (> 13 mL/kg/hr)!</strong> خطر شدید افت فشار حین دیالیز (IDH) و آسیب قلبی؛ با پزشک جهت افزایش زمان جلسه یا تعدیل UF هماهنگ شود.'
        : '<strong>نرخ اولترافیلتراسیون ایمن (≤ 13 mL/kg/hr):</strong> مناسب برای انجام جلسه با پایش منظم فشار خون هر ۳۰ دقیقه.';

      const bunPre = Math.max(1, Number(document.getElementById('v47DiaBunPre').value) || 70);
      const bunPost = Math.max(1, Number(document.getElementById('v47DiaBunPost').value) || 20);
      const R = Math.min(0.99, Math.max(0.05, bunPost / bunPre));
      const urr = ((1 - R) * 100).toFixed(1);
      const ufL = totalUf / 1000;
      const ktv = Math.max(0, -Math.log(Math.max(0.01, R - 0.008 * hrs)) + (4 - 3.5 * R) * (ufL / dryW));
      const ktvOk = ktv >= 1.2 && Number(urr) >= 65;
      const ktvBox = document.getElementById('v47DiaKtvRes');
      ktvBox.className = 'v46-result-box ' + (ktvOk ? 'is-ok' : 'is-warn');
      ktvBox.innerHTML = '<strong>URR: ' + urr + '% · spKt/V: ' + ktv.toFixed(2) + '</strong><br>'
        + (ktvOk ? 'کفایت دیالیز در محدوده هدف KDOQI (URR ≥ 65% و Kt/V ≥ 1.2) است.' : 'کفایت زیر حد مطلوب — بررسی سرعت پمپ خون (QB)، بازچرخش فیستول و مدت جلسه.');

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
    const st = S().store.get('dia_av_check', {});
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div>'
      + '      <h2 class="v46-ws-title">ارزیابی دسترسی عروقی (AV Fistula / Permcath) و دوز هپارین دیالیز</h2>'
      + '      <p class="v46-ws-sub">پایش سلامت فیستول پیش از کانولاسیون + محاسبه‌گر هپارین بولوس و نگهداری ساعتی</p>'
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
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر هپارین حین همودیالیز</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v47HepW" value="70" min="25" max="160"></div>'
      + '        <div class="v46-field"><label>ریسک خونریزی</label><select id="v47HepRisk"><option value="std" selected>استاندارد (بولوس 50 U/kg + نگهداری 1000 U/hr)</option><option value="low">کم‌دوز (بولوس 25 U/kg + نگهداری 500 U/hr)</option><option value="free">دیالیز بدون هپارین (شستشو 100mL NS هر 30 دقیقه)</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box is-ok" id="v47HepRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calcHep() {
      const w = Math.max(25, Number(document.getElementById('v47HepW').value) || 70);
      const r = document.getElementById('v47HepRisk').value;
      const done = CHECKS.filter((_, i) => st['c' + i]).length;
      let txt = '';
      if (r === 'free') {
        txt = 'پروتکل بدون هپارین (Heparin-Free): شستشوی مدار با 100 mL نرمال سالین هر ۳۰ دقیقه و پایش مداوم فشار وریدی جهت جلوگیری از لخته شدن صافی.';
      } else {
        const bolus = Math.round(w * (r === 'std' ? 50 : 25));
        const hrly = r === 'std' ? 1000 : 500;
        txt = 'دوز پیشنهادی هپارین (طبق دستور پزشک): بولوس اولیه ' + bolus + ' واحد + انفوزیون ' + hrly + ' واحد/ساعت (قطع پمپ هپارین ۳۰ تا ۶۰ دقیقه قبل از پایان جلسه).';
      }
      document.getElementById('v47HepRes').innerHTML = '<strong>نتیجه محاسبه آنتی‌کوآگولاسیون:</strong><br>' + txt;
      rep = 'ارزیابی دسترسی عروقی دیالیز (' + done + '/' + CHECKS.length + ' مورد تایید — Thrill/Bruit بررسی شد). ' + txt;
    }
    root.querySelectorAll('[data-av]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-av')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        S().store.set('dia_av_check', st);
        calcHep();
      };
    });
    ['v47HepW', 'v47HepRisk'].forEach((id) => document.getElementById(id).addEventListener('input', calcHep));
    document.getElementById('v47DiaAccRep').onclick = () => toReport(rep);
    calcHep();
  }

  function renderDiaComp() {
    const root = ensureTab('dia-comp');
    const PROTOCOLS = [
      { id: 'idh', title: 'افت فشار حین دیالیز (IDH)', act: '۱) توقف یا کاهش فوری UF، ۲) پوزیشن ترندلنبرگ، ۳) بولوس 100–250 mL نرمال سالین، ۴) کاهش QB و پایش BP هر ۵ دقیقه، ۵) اطلاع به نفرولوژیست.' },
      { id: 'cramp', title: 'کرامپ عضلانی شدید', act: '۱) کاهش نرخ UF، ۲) تزریق بولوس نرمال سالین یا دکستروز هایپرتونیک طبق دستور، ۳) ماساژ موضعی و بررسی مجدد وزن خشک بیمار.' },
      { id: 'dds', title: 'سندرم عدم تعادل دیالیز (DDS)', act: 'سردرد، تهوع، بی‌قراری یا تشنج در جلسات اول: کاهش فوری QB، توقف دیالیز در علائم شدید و اطلاع اورژانسی به پزشک جهت مانیتول/محافظت راه هوایی.' },
      { id: 'air', title: 'آمبولی هوا (اورژانس فوری)', act: '۱) کلمپ فوری لاین وریدی و توقف پمپ خون، ۲) پوزیشن به پهلوی چپ با سر پایین (Durant)، ۳) اکسیژن ۱۰۰٪ و فراخوان کد احیا.' }
    ];
    const logs = S().store.get('dia_comp_log', []);
    const list = Array.isArray(logs) ? logs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">پروتکل مدیریت بحران‌های حین همودیالیز (IDH / کرامپ / DDS / آمبولی هوا)</h2><p class="v46-ws-sub">دسترسی سریع به اقدامات نجات‌بخش و ثبت زمان دقیق مداخله پرستاری</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47DiaCmpRep">درج رویدادها در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + PROTOCOLS.map((p) => '<div class="v46-panel"><h3 class="v46-panel-title">' + esc(p.title) + '</h3><div class="v46-result-box is-warn">' + esc(p.act) + '</div><button type="button" class="v46-btn is-danger" data-dc-log="' + esc(p.title) + '">ثبت رخداد و اقدام در ساعت اکنون</button></div>').join('')
      + '  </div>'
      + '  <div class="v46-panel"><h3 class="v46-panel-title">گزارش رویدادهای این جلسه (' + list.length + ')</h3>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>عارضه / مداخله ثبت‌شده</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.title) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">عارضه‌ای در این جلسه ثبت نشده است.</div>')
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-dc-log]').forEach((btn) => {
      btn.onclick = () => {
        S().store.set('dia_comp_log', [{ time: nowClock(), title: btn.getAttribute('data-dc-log') + ' — پروتکل پرستاری اجرا شد' }, ...list].slice(0, 15));
        toast('رویداد بالینی ثبت شد');
        renderDiaComp();
      };
    });
    document.getElementById('v47DiaCmpRep').onclick = () => {
      toReport('پایش عوارض حین همودیالیز: ' + (list.length ? list.map((x) => '[' + x.time + '] ' + x.title).join('؛ ') : 'جلسه بدون افت فشار یا عارضه حاد سپری شد.'));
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
      + '      <p class="v46-ws-sub">دبل‌چک مستقل پرستاری دوز شیمی‌درمانی + هشدار خودکار نوتروپنی شدید (ANC < 500)</p>'
      + '    </div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OncRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه BSA موستلر و دوز دارو (mg/m²)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>قد (cm)</label><input type="number" id="v47OncHt" value="168" min="80" max="220"></div>'
      + '        <div class="v46-field"><label>وزن (kg)</label><input type="number" id="v47OncWt" value="68" min="15" max="180"></div>'
      + '        <div class="v46-field"><label>دوز تجویزی (mg/m²)</label><input type="number" id="v47OncDoseM2" value="175" min="1" max="5000"></div>'
      + '        <div class="v46-field"><label>GFR (برای Calvert AUC)</label><input type="number" id="v47OncGfr" value="85" min="10" max="125"></div>'
      + '        <div class="v46-field"><label>هدف AUC کربوپلاتین</label><input type="number" id="v47OncAuc" value="5" min="2" max="7" step="0.5"></div>'
      + '      </div>'
      + '      <div class="v46-kpi-strip" id="v47OncKpis"></div>'
      + '    </div>'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر شمارش مطلق نوتروفیل (ANC)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>WBC (سلول در میکرولیتر)</label><input type="number" id="v47OncWbc" value="2400" min="100" max="100000"></div>'
      + '        <div class="v46-field"><label>درصد نوتروفیل (%Segs)</label><input type="number" id="v47OncNeut" value="35" min="0" max="100"></div>'
      + '        <div class="v46-field"><label>درصد باند (%Bands)</label><input type="number" id="v47OncBand" value="2" min="0" max="50"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47OncAncRes"></div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const ht = Math.max(80, Number(document.getElementById('v47OncHt').value) || 168);
      const wt = Math.max(15, Number(document.getElementById('v47OncWt').value) || 68);
      const dm2 = Math.max(0, Number(document.getElementById('v47OncDoseM2').value) || 0);
      const gfr = Math.min(125, Math.max(10, Number(document.getElementById('v47OncGfr').value) || 80));
      const auc = Math.max(1, Number(document.getElementById('v47OncAuc').value) || 5);
      const bsa = Math.sqrt((ht * wt) / 3600);
      const totalDose = Math.round(bsa * dm2);
      const carboDose = Math.round(auc * (gfr + 25));

      document.getElementById('v47OncKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">BSA (موستلر)</div><div class="v46-kpi-val">' + bsa.toFixed(2) + ' m²</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">دوز کل (mg/m²)</div><div class="v46-kpi-val">' + totalDose + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">کربوپلاتین (Calvert)</div><div class="v46-kpi-val">' + carboDose + ' mg</div></div>';

      const wbc = Math.max(0, Number(document.getElementById('v47OncWbc').value) || 0);
      const neut = Math.max(0, Number(document.getElementById('v47OncNeut').value) || 0);
      const band = Math.max(0, Number(document.getElementById('v47OncBand').value) || 0);
      const anc = Math.round(wbc * (neut + band) / 100);
      let tier = 'طبیعی (≥ 1500)', cls = 'is-ok', act = 'مانعی از نظر ANC برای ادامه پروتکل وجود ندارد.';
      if (anc < 500) { tier = 'نوتروپنی شدید (< 500) — خطر بحرانی عفونت!'; cls = 'is-danger'; act = 'ایزولاسیون محافظتی، ممنوعیت تزریق بدون تایید مجدد انکولوژیست، پایش تب و بررسی G-CSF.'; }
      else if (anc < 1000) { tier = 'نوتروپنی متوسط (500–999)'; cls = 'is-warn'; act = 'بررسی با پزشک معالج پیش از تزریق، رعایت اکید بهداشت دست و آموزش علائم خطر.'; }
      else if (anc < 1500) { tier = 'نوتروپنی خفیف (1000–1499)'; cls = 'is-warn'; act = 'پایش آزمایش CBC و هماهنگی دوز با انکولوژیست.'; }

      const box = document.getElementById('v47OncAncRes');
      box.className = 'v46-result-box ' + cls;
      box.innerHTML = '<strong>ANC محاسبه‌شده: ' + anc + ' cells/µL — ' + tier + '</strong><br>' + act;
      rep = 'دبل‌چک انکولوژی: BSA=' + bsa.toFixed(2) + ' m² (دوز ' + dm2 + 'mg/m² = ' + totalDose + 'mg، کربوپلاتین AUC ' + auc + ' = ' + carboDose + 'mg)؛ ANC=' + anc + ' (' + tier + ').';
    }
    root.querySelectorAll('input').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47OncRep').onclick = () => toReport(rep);
    calc();
  }

  function renderOncExtrav() {
    const root = ensureTab('onc-extrav');
    const AGENTS = [
      { id: 'anthra', name: 'آنتراسیکلین‌ها (دوکسوروبیسین، اپی‌روبیسین)', thermal: 'کمپرس سرد (Cold Compress) ۱۵-۲۰ دقیقه q6h', antidote: 'دکسرازوکسان (Dexrazoxane IV) ظرف ۶ ساعت یا DMSO موضعی طبق پروتکل' },
      { id: 'vinca', name: 'آلکالوئیدهای وینکا (وینکریستین، وینبلاستین)', thermal: 'کمپرس گرم خشک (Warm Compress) — سرد ممنوع!', antidote: 'هیالورونیداز زیرجلدی (Hyaluronidase) اطراف موضع برای پخش و جذب' },
      { id: 'taxane', name: 'تاکسان‌ها (پاکلی‌تاکسل، دوستاکسل)', thermal: 'کمپرس سرد (پاکلی‌تاکسل) یا طبق دستور مرکز', antidote: 'هیالورونیداز زیرجلدی طبق پروتکل انکولوژی' },
      { id: 'plat', name: 'پلاتین‌ها (اگزالی‌پلاتین، سیس‌پلاتین)', thermal: 'اگزالی‌پلاتین: کمپرس گرم (سرد موجب نوروپاتی حاد می‌شود)', antidote: 'تیوسولفات سدیم برای غلظت بالای سیس‌پلاتین' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">پروتکل اورژانس نشت داروی شیمی‌درمانی (Extravasation) و کیت نشت محیطی</h2><p class="v46-ws-sub">توقف فوری انفوزیون، آسپیراسیون بدون خروج آنژیوکت، تعیین کمپرس سرد/گرم و پادزهر اختصاصی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47ExtRep">درج حادثه نشت در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>انتخاب گروه داروی سایتوتوکسیک</label><select id="v47ExtDrug">'
      + AGENTS.map((a) => '<option value="' + a.id + '">' + esc(a.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-danger" id="v47ExtBox"></div>'
      + '    <div class="v46-result-box is-warn"><strong>مراحل طلایی فوری پرستاری:</strong> ۱) انفوزیون را فوراً متوقف کنید اما آنژیوکت را خارج نکنید. ۲) ۳ تا ۵ میلی‌لیتر خون/دارو را با سرنگ خالی آسپیره کنید. ۳) از شستشو (Flush) موضع اکیداً خودداری کنید. ۴) محدوده تورم/قرمزی را با ماژیک خط بکشید و اندام را بالا نگه دارید. ۵) پادزهر و کمپرس صحیح را اجرا و به انکولوژیست گزارش دهید.</div>'
      + '  </div>'
      + '</div>';

    let cur = AGENTS[0];
    function paint() {
      cur = AGENTS.find((a) => a.id === document.getElementById('v47ExtDrug').value) || AGENTS[0];
      document.getElementById('v47ExtBox').innerHTML = '<strong>دارو: ' + esc(cur.name) + '</strong><br>'
        + '• کمپرس مجاز: <strong>' + esc(cur.thermal) + '</strong><br>'
        + '• پادزهر اختصاصی: <strong>' + esc(cur.antidote) + '</strong>';
    }
    document.getElementById('v47ExtDrug').onchange = paint;
    document.getElementById('v47ExtRep').onclick = () => {
      toReport('پروتکل نشت شیمی‌درمانی (' + cur.name + '): انفوزیون متوقف و آسپیراسیون انجام شد، محدوده موضع علامت‌گذاری گردید؛ ' + cur.thermal + ' و هماهنگی پادزهر (' + cur.antidote + ') به پزشک اطلاع داده شد.');
    };
    paint();
  }

  function renderOncSafety() {
    const root = ensureTab('onc-safety');
    const BUNDLE = [
      'ثبت تب ≥ 38.3°C یک‌بار یا ≥ 38.0°C پایدار بیش از ۱ ساعت در بیمار نوتروپنیک',
      'ارسال فوری ۲ ست کشت خون (محیطی و پورت/کاتتر مرکزی) + CBC/Diff و لاکتات',
      'شروع آنتی‌بیوتیک وسیع‌الطیف ضدسودوموناس IV ظرف حداکثر ۶۰ دقیقه (Golden Hour)',
      'رعایت ایزولاسیون محافظتی، ممنوعیت معاینه رکتال/شیاف و پایش علائم سپسیس'
    ];
    const st = S().store.get('onc_fn_bundle', {});
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">باندل ۱ ساعته تب نوتروپنیک و ثبت عوارض CTCAE (درجه ۱ تا ۴)</h2><p class="v46-ws-sub">مدیریت اورژانس تب نوتروپنیک و پایش عوارض گوارشی، موکوزیت و نوروپاتی شیمی‌درمانی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47OncSafRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">چک‌لیست طلایی تب نوتروپنیک (۱ ساعته)</h3><div class="v46-checklist">'
      + BUNDLE.map((t, i) => '<label class="v46-check-row' + (st['b' + i] ? ' is-done' : '') + '"><input type="checkbox" data-fn="b' + i + '"' + (st['b' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '    </div></div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">ثبت درجه سمیت CTCAE</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>عارضه</label><select id="v47CtType"><option>موکوزیت دهانی</option><option>تهوع و استفراغ (CINV)</option><option>نوروپاتی محیطی</option><option>اسهال ناشی از شیمی‌درمانی</option></select></div>'
      + '        <div class="v46-field"><label>شدت CTCAE</label><select id="v47CtGr"><option value="1">Grade 1 — خفیف</option><option value="2">Grade 2 — متوسط</option><option value="3">Grade 3 — شدید (نیاز به مداخله/بستری)</option><option value="4">Grade 4 — تهدیدکننده حیات</option></select></div>'
      + '      </div>'
      + '      <div class="v46-result-box is-warn" id="v47CtNote">عوارض Grade 3 و 4 مستلزم تعویق سیکل شیمی‌درمانی و اطلاع فوری به انکولوژیست هستند.</div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    root.querySelectorAll('[data-fn]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-fn')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        S().store.set('onc_fn_bundle', st);
      };
    });
    document.getElementById('v47OncSafRep').onclick = () => {
      const done = BUNDLE.filter((_, i) => st['b' + i]).length;
      const t = document.getElementById('v47CtType').value;
      const g = document.getElementById('v47CtGr').value;
      toReport('پایش ایمنی انکولوژی: باندل تب نوتروپنیک (' + done + '/' + BUNDLE.length + ' تکمیل)؛ ارزیابی سمیت CTCAE: ' + t + ' با شدت Grade ' + g + '.');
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
    const st = S().store.get('neu_nihss_vals', {});
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">مقیاس سکته مغزی NIHSS (۰ تا ۴۲) و ارزیابی GCS + مردمک‌ها</h2><p class="v46-ws-sub">امتیازدهی ۱۱ حیطه استاندارد استروک حاد به همراه پایش نورولوژیک روتین</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47NihRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">مقیاس کامل NIHSS</h3><div class="v46-field-grid">'
      + DOMAINS.map((d) => '<div class="v46-field"><label>' + esc(d.lbl) + '</label><input type="number" min="0" max="' + d.max + '" data-nih="' + d.id + '" value="' + (Number(st[d.id]) || 0) + '"></div>').join('')
      + '    </div><div class="v46-result-box" id="v47NihRes"></div></div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">مقیاس کمای گلاسکو (GCS) و مردمک‌ها</h3><div class="v46-field-grid">'
      + '      <div class="v46-field"><label>چشم (E 1-4)</label><select id="v47GcsE"><option value="4" selected>۴ — خودبه‌خود</option><option value="3">۳ — با صدا</option><option value="2">۲ — با درد</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>کلام (V 1-5)</label><select id="v47GcsV"><option value="5" selected>۵ — آگاه</option><option value="4">۴ — گیج</option><option value="3">۳ — کلمات نامربوط</option><option value="2">۲ — اصوات نامفهوم</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>حرکت (M 1-6)</label><select id="v47GcsM"><option value="6" selected>۶ — اطاعت دستور</option><option value="5">۵ — لوکالیزه درد</option><option value="4">۴ — عقب کشیدن</option><option value="3">۳ — دکورتیکه</option><option value="2">۲ — دسربره</option><option value="1">۱ — بدون پاسخ</option></select></div>'
      + '      <div class="v46-field"><label>مردمک راست / چپ</label><input type="text" id="v47Pupil" value="3mm دوطرفه، متقارن و واکنش‌پذیر به نور"></div>'
      + '    </div><div class="v46-result-box" id="v47GcsRes"></div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      let nih = 0;
      root.querySelectorAll('[data-nih]').forEach((inp) => {
        const id = inp.getAttribute('data-nih');
        const mx = Number(inp.max) || 8;
        const val = Math.max(0, Math.min(mx, Number(inp.value) || 0));
        st[id] = val;
        nih += val;
      });
      S().store.set('neu_nihss_vals', st);
      const nihTier = nih === 0 ? 'بدون نقص (0)' : (nih <= 4 ? 'استروک خفیف (1–4)' : (nih <= 15 ? 'استروک متوسط (5–15)' : (nih <= 20 ? 'استروک متوسط تا شدید (16–20)' : 'استروک شدید (21–42)')));
      const nBox = document.getElementById('v47NihRes');
      nBox.className = 'v46-result-box ' + (nih >= 16 ? 'is-danger' : (nih >= 5 ? 'is-warn' : 'is-ok'));
      nBox.innerHTML = '<strong>امتیاز کل NIHSS: ' + nih + ' / 42 — ' + nihTier + '</strong>';

      const e = Number(document.getElementById('v47GcsE').value);
      const v = Number(document.getElementById('v47GcsV').value);
      const m = Number(document.getElementById('v47GcsM').value);
      const gcs = e + v + m;
      const pup = document.getElementById('v47Pupil').value.trim();
      const gBox = document.getElementById('v47GcsRes');
      gBox.className = 'v46-result-box ' + (gcs <= 8 ? 'is-danger' : (gcs <= 12 ? 'is-warn' : 'is-ok'));
      gBox.innerHTML = '<strong>GCS: ' + gcs + '/15 (E' + e + ' V' + v + ' M' + m + ')</strong> — ' + (gcs <= 8 ? 'هشدار راه هوایی (GCS ≤ 8 — آمادگی انتوباسیون)' : 'وضعیت هوشیاری ثبت شد') + '<br>مردمک‌ها: ' + esc(pup);
      rep = 'معاینه نورولوژیک: NIHSS=' + nih + '/42 (' + nihTier + ')، GCS=' + gcs + '/15 (E' + e + 'V' + v + 'M' + m + ')، مردمک‌ها: ' + pup + '.';
    }
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47NihRep').onclick = () => toReport(rep);
    calc();
  }

  function renderNeuTpa() {
    const root = ensureTab('neu-tpa');
    const CHECKS = [
      'شروع علائم ≤ ۴.۵ ساعت (Last Known Well) و رد خونریزی در CT مغز بدون کنتراست',
      'فشار خون کنترل‌شده پیش از تزریق (< 185/110 mmHg) و هدف حین/پس از تزریق (< 180/105)',
      'قند خون چک شد (> 50 mg/dL)، پلاکت ≥ 100,000 و INR ≤ 1.7',
      'دو رگ محیطی مناسب برقرار است و رضایت‌نامه ترومبولیتیک اخذ شد'
    ];
    const st = S().store.get('neu_tpa_check', {});

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">کد ۷۲۴ سکته مغزی — محاسبه دوز Alteplase (tPA) و تایمر Door-to-Needle</h2><p class="v46-ws-sub">۰.۹ mg/kg (سقف ۹۰mg): ۱۰٪ بولوس در ۱ دقیقه + ۹۰٪ انفوزیون در ۶۰ دقیقه · هدف زمان طلایی ≤ ۶۰ دقیقه</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47TpaRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel">'
      + '      <h3 class="v46-panel-title">محاسبه‌گر دوز Alteplase و کرنومتر کد ۷۲۴</h3>'
      + '      <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v47TpaWt" value="75" min="35" max="160"></div>'
      + '      <div class="v46-kpi-strip" id="v47TpaKpis"></div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-danger" id="v47TpaToggle">' + (timers.tpa.running ? 'توقف کرنومتر' : 'شروع تایمر Door-to-Needle') + '</button>'
      + '        <button type="button" class="v46-btn" id="v47TpaReset">صفر کردن تایمر</button>'
      + '      </div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">چک‌لیست ایمنی پیش از تزریق tPA</h3><div class="v46-checklist">'
      + CHECKS.map((t, i) => '<label class="v46-check-row' + (st['t' + i] ? ' is-done' : '') + '"><input type="checkbox" data-tpa="t' + i + '"' + (st['t' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '    </div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const wt = Math.max(35, Number(document.getElementById('v47TpaWt').value) || 75);
      const total = Math.min(90, Number((wt * 0.9).toFixed(1)));
      const bolus = Number((total * 0.1).toFixed(1));
      const inf = Number((total - bolus).toFixed(1));
      const late = timers.tpa.sec > 3600;
      document.getElementById('v47TpaKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">دوز کل (سقف ۹۰mg)</div><div class="v46-kpi-val">' + total + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">بولوس ۱۰٪ (۱ دقیقه)</div><div class="v46-kpi-val">' + bolus + ' mg</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">انفوزیون ۹۰٪ (۶۰ دقیقه)</div><div class="v46-kpi-val">' + inf + ' mg/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">Door-to-Needle</div><div class="v46-kpi-val" id="v47TpaClk" style="color:' + (late ? '#f43f5e' : '#10b981') + ';">' + fmtMMSS(timers.tpa.sec) + '</div></div>';
      const done = CHECKS.filter((_, i) => st['t' + i]).length;
      rep = 'کد ۷۲۴ سکته مغزی: وزن ' + wt + 'kg — دوز Alteplase کل ' + total + 'mg (بولوس ' + bolus + 'mg در ۱ دقیقه + انفوزیون ' + inf + 'mg در ۶۰ دقیقه)، چک‌لیست ایمنی ' + done + '/' + CHECKS.length + '، زمان سپری‌شده ' + fmtMMSS(timers.tpa.sec) + '.';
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
      document.getElementById('v47TpaToggle').textContent = 'شروع تایمر Door-to-Needle';
      calc();
    };
    document.getElementById('v47TpaWt').addEventListener('input', calc);
    root.querySelectorAll('[data-tpa]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-tpa')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        S().store.set('neu_tpa_check', st);
        calc();
      };
    });
    document.getElementById('v47TpaRep').onclick = () => toReport(rep);
    calc();
  }

  function renderNeuIcp() {
    const root = ensureTab('neu-icp');
    const logs = S().store.get('neu_seizure_log', []);
    const list = Array.isArray(logs) ? logs : [];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">پایش فشار خونرسانی مغزی (CPP = MAP − ICP) و ثبت حملات تشنج</h2><p class="v46-ws-sub">هدف بالینی CPP بین ۶۰ تا ۷۰ mmHg و ICP ≤ ۲۰ mmHg + ثبت دقیق مشخصات تشنج</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47IcpRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">محاسبه‌گر CPP و ICP</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>فشار سیستولیک SBP</label><input type="number" id="v47IcpSbp" value="130"></div>'
      + '        <div class="v46-field"><label>فشار دیاستولیک DBP</label><input type="number" id="v47IcpDbp" value="80"></div>'
      + '        <div class="v46-field"><label>فشار داخل جمجمه ICP (mmHg)</label><input type="number" id="v47IcpVal" value="14"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47IcpRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">ثبت حمله تشنج (Seizure Observation)</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>نوع تشنج</label><select id="v47SzType"><option>تونیک-کلونیک ژنرالیزه</option><option>کانونی (Focal) با حفظ هوشیاری</option><option>کانونی با افت هوشیاری</option><option>استاتوس اپیلپتیکوس (>۵ دقیقه)</option></select></div>'
      + '        <div class="v46-field"><label>مدت (ثانیه)</label><input type="number" id="v47SzDur" value="45"></div>'
      + '      </div>'
      + '      <button type="button" class="v46-btn is-danger" id="v47SzAdd">ثبت حمله تشنج</button>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>نوع</th><th>مدت</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.type) + '</td><td>' + x.dur + ' ثانیه</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">حمله تشنجی ثبت نشده است.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const sbp = Number(document.getElementById('v47IcpSbp').value) || 120;
      const dbp = Number(document.getElementById('v47IcpDbp').value) || 75;
      const icp = Number(document.getElementById('v47IcpVal').value) || 12;
      const map = Math.round((sbp + 2 * dbp) / 3);
      const cpp = map - icp;
      const bad = cpp < 60 || icp > 20;
      const box = document.getElementById('v47IcpRes');
      box.className = 'v46-result-box ' + (bad ? 'is-danger' : 'is-ok');
      box.innerHTML = '<strong>MAP: ' + map + ' mmHg · ICP: ' + icp + ' · CPP: ' + cpp + ' mmHg</strong><br>'
        + (bad ? 'هشدار فشار خونرسانی مغزی! سر تخت ۳۰ درجه، گردن در خط وسط، بررسی اکسیژناسیون/تب و اطلاع فوری به نورولوژیست/جراح مغز.' : 'CPP در محدوده مطلوب (۶۰–۷۰ mmHg) و ICP کنترل‌شده است.');
      rep = 'پایش فشار داخل جمجمه: BP ' + sbp + '/' + dbp + ' (MAP=' + map + ')، ICP=' + icp + ' و CPP=' + cpp + ' mmHg.' + (list.length ? (' حملات تشنج ثبت‌شده: ' + list.map((x) => x.type + ' (' + x.dur + 'ثانیه ساعت ' + x.time + ')').join('، ') + '.') : '');
    }
    ['v47IcpSbp', 'v47IcpDbp', 'v47IcpVal'].forEach((id) => document.getElementById(id).addEventListener('input', calc));
    document.getElementById('v47SzAdd').onclick = () => {
      S().store.set('neu_seizure_log', [{ time: nowClock(), type: document.getElementById('v47SzType').value, dur: Number(document.getElementById('v47SzDur').value) || 30 }, ...list].slice(0, 15));
      toast('حمله تشنج ثبت شد');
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
    const st = S().store.get('ort_6p_state', {});
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">پایش نوروواسکولار 6P و هشدار سندرم کمپارتمان</h2><p class="v46-ws-sub">تشخیص زودرس سندرم کمپارتمان حاد در شکستگی‌ها، گچ‌گیری و سوختگی‌های حلقوی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47SixRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>اندام تحت ارزیابی</label><input type="text" id="v47SixLimb" value="ساق پای راست (گچ بلند)"></div>'
      + '    <div class="v46-checklist">'
      + P6.map((p) => '<label class="v46-check-row' + (st[p.id] ? ' is-done' : '') + '"><input type="checkbox" data-p6="' + p.id + '"' + (st[p.id] ? ' checked' : '') + '><span>' + esc(p.lbl) + '</span></label>').join('')
      + '    </div>'
      + '    <div class="v46-result-box" id="v47SixRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const pos = P6.filter((p) => st[p.id]);
      const limb = document.getElementById('v47SixLimb').value.trim() || 'اندام هدف';
      const box = document.getElementById('v47SixRes');
      if (pos.length > 0) {
        box.className = 'v46-result-box is-danger';
        box.innerHTML = '<strong>هشدار سندرم کمپارتمان (' + pos.length + ' علامت مثبت از 6P)!</strong> اندام را هم‌سطح قلب قرار دهید (بالاتر نبرید)، یخ نگذارید، پانسمان/گچ تنگ را با هماهنگی پزشک باز (Bivalve) کنید و جراح ارتوپدی را فوراً جهت بررسی فاسیوتومی مطلع نمایید.';
      } else {
        box.className = 'v46-result-box is-ok';
        box.innerHTML = '<strong>پایش نوروواسکولار 6P طبیعی است:</strong> نبض دیستال پر، پرشدگی مویرگی < ۲ ثانیه، حس و حرکت انگشتان سالم و بدون درد نامتناسب.';
      }
      rep = 'پایش نوروواسکولار 6P (' + limb + '): ' + (pos.length ? ('علائم مثبت شامل ' + pos.map((x) => x.id).join('، ') + ' — هشدار سندرم کمپارتمان به پزشک گزارش شد.') : 'کاملاً طبیعی (نبض، رنگ، گرما، حس و حرکت دیستال برقرار است).');
    }
    root.querySelectorAll('[data-p6]').forEach((cb) => {
      cb.onchange = () => {
        st[cb.getAttribute('data-p6')] = cb.checked;
        cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked);
        S().store.set('ort_6p_state', st);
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
      + '    <div><h2 class="v46-ws-title">احیای مایع سوختگی (فرمول پارکلند) و پایش برون‌ده ادراری (UOP)</h2><p class="v46-ws-sub">محاسبه 4 mL × وزن × %TBSA با کسر زمان سپری‌شده از حادثه و هدف ادرار 0.5–1 mL/kg/hr</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47BnRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v47BnWt" value="70" min="5" max="180"></div>'
      + '      <div class="v46-field"><label>درصد سوختگی (%TBSA)</label><input type="number" id="v47BnTbsa" value="25" min="1" max="100"></div>'
      + '      <div class="v46-field"><label>ساعت سپری‌شده از حادثه</label><input type="number" id="v47BnElap" value="1" min="0" max="7" step="0.5"></div>'
      + '      <div class="v46-field"><label>نوع سوختگی</label><select id="v47BnType"><option value="therm">حرارتی (هدف UOP: 0.5 mL/kg/hr)</option><option value="elec">الکتریکی (هدف UOP: 1–1.5 mL/kg/hr برای میوگلوبینوری)</option></select></div>'
      + '    </div>'
      + '    <div class="v46-kpi-strip" id="v47BnKpis"></div>'
      + '    <div class="v46-result-box is-ok" id="v47BnRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const wt = Math.max(5, Number(document.getElementById('v47BnWt').value) || 70);
      const tbsa = Math.max(1, Math.min(100, Number(document.getElementById('v47BnTbsa').value) || 20));
      const elap = Math.max(0, Math.min(7.5, Number(document.getElementById('v47BnElap').value) || 0));
      const elec = document.getElementById('v47BnType').value === 'elec';
      const total24 = Math.round(4 * wt * tbsa);
      const first8 = Math.round(total24 / 2);
      const remHrs = Math.max(0.5, 8 - elap);
      const rate8 = Math.round(first8 / remHrs);
      const rate16 = Math.round(first8 / 16);
      const uopTarget = Math.round(wt * (elec ? 1.2 : 0.5));

      document.getElementById('v47BnKpis').innerHTML = ''
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">کل سرم رینگر ۲۴h</div><div class="v46-kpi-val">' + total24 + ' mL</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">نرخ فعلی (باقی‌مانده ۸h اول)</div><div class="v46-kpi-val">' + rate8 + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">نرخ ۱۶ ساعت دوم</div><div class="v46-kpi-val">' + rate16 + ' mL/hr</div></div>'
        + '<div class="v46-kpi"><div class="v46-kpi-lbl">هدف حداقل ادرار</div><div class="v46-kpi-val">' + uopTarget + ' mL/hr</div></div>';
      document.getElementById('v47BnRes').innerHTML = 'نرخ سرم را صرفاً بر اساس <strong>برون‌ده ادراری ساعتی (≥ ' + uopTarget + ' mL/hr)</strong> تیتر کنید. در سوختگی راه هوایی یا سوختگی حلقوی قفسه سینه/اندام، اکسیژناسیون و نیاز به اسکاروتومی پایش شود.';
      rep = 'پروتکل احیای مایع سوختگی پارکلند (وزن ' + wt + 'kg، ' + tbsa + '% TBSA): حجم کل ۲۴ ساعته ' + total24 + ' mL رینگر لاکتات — نرخ فعلی ' + rate8 + ' mL/hr و ۱۶ ساعت دوم ' + rate16 + ' mL/hr با هدف ادرار ≥ ' + uopTarget + ' mL/hr.';
    }
    root.querySelectorAll('input, select').forEach((el) => el.addEventListener('input', calc));
    document.getElementById('v47BnRep').onclick = () => toReport(rep);
    calc();
  }

  function renderOrtCare() {
    const root = ensureTab('ort-care');
    const CHECKS = [
      'وزنه‌های تراکشن آزادانه آویزان هستند و طناب‌ها روی قرقره بدون گره و تماس با زمین/تخت قرار دارند',
      'پوست اطراف پین‌ها (Pin-Site Care) از نظر قرمزی، ترشح چرکی و شل‌شدگی بررسی و استریل تمیز شد',
      'پروفیلاکسی DVT (انوکساپارین / جوراب واریس / پمپ پنوماتیک) و تمرین مچ پا اجرا شد',
      'عدم وجود علائم آمبولی چربی (پتشی قفسه سینه/ملتحمه، تاکی‌پنه ناگهانی، افت SpO2 و گیجی در شکستگی استخوان دراز)'
    ];
    const st = S().store.get('ort_care_check', {});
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
        S().store.set('ort_care_check', st);
      };
    });
    document.getElementById('v47OrtCareRep').onclick = () => {
      const done = CHECKS.filter((_, i) => st['k' + i]).length;
      toReport('مراقبت ارتوپدی (تراکشن، پین‌سایت، پروفیلاکسی DVT و غربالگری آمبولی چربی): ' + done + '/' + CHECKS.length + ' مورد ارزیابی و ثبت شد.');
    };
  }

  // ==========================================================================
  // 7. PSYCHIATRY & BEHAVIORAL HEALTH (psy-risk, psy-restraint, psy-meds)
  // ==========================================================================
  function renderPsyRisk() {
    const root = ensureTab('psy-risk');
    const ITEMS = [
      'S — جنس مذکر (یا الگوی پرخطر اقدام)',
      'A — سن زیر ۱۹ یا بالای ۴۵ سال',
      'D — افسردگی شدید یا احساس ناامیدی (Depression / Hopelessness)',
      'P — سابقه اقدام قبلی به خودکشی یا خودآسیبی',
      'E — مصرف الکل یا مواد مخدر (Ethanol / Substance)',
      'R — اختلال تفکر منطقی / سایکوز / توهم آمرانه',
      'S — فقدان حمایت اجتماعی (تنهایی / طلاق / سوگ)',
      'O — نقشه سازمان‌یافته یا دسترسی به وسیله کشنده',
      'N — نداشتن همسر یا پیوند عاطفی حامی',
      'S — بیماری جسمی مزمن، دردناک یا ناتوان‌کننده'
    ];
    const ROOM = [
      'بررسی کامل اتاق از نظر نبود بند، کمربند، سیم شارژر، اشیای برنده و کیسه پلاستیکی (Ligature-Free)',
      'اطمینان از بلع کامل دارو در حضور پرستار (Cheek Check)',
      'تعیین سطح مشاهده پرستاری (۱ به ۱ مستقیم یا چک هر ۱۵ دقیقه)'
    ];
    const st = S().store.get('psy_sad_state', {});
    const rm = S().store.get('psy_room_state', {});

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ارزیابی ریسک خودکشی (SAD PERSONS) و ایمنی محیطی اتاق روانپزشکی</h2><p class="v46-ws-sub">امتیاز ۰ تا ۱۰ برای تعیین سطح مشاهده پرستاری و پیشگیری از خودآسیبی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47PsyRRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">شاخص ۱۰ موردی SAD PERSONS</h3><div class="v46-checklist">'
      + ITEMS.map((t, i) => '<label class="v46-check-row' + (st['s' + i] ? ' is-done' : '') + '"><input type="checkbox" data-sad="s' + i + '"' + (st['s' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '    </div></div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">نتیجه ارزیابی و ایمنی محیط (Ligature Check)</h3><div class="v46-result-box" id="v47SadRes"></div><div class="v46-checklist">'
      + ROOM.map((t, i) => '<label class="v46-check-row' + (rm['r' + i] ? ' is-done' : '') + '"><input type="checkbox" data-rm="r' + i + '"' + (rm['r' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '    </div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const score = ITEMS.filter((_, i) => st['s' + i]).length;
      const roomCnt = ROOM.filter((_, i) => rm['r' + i]).length;
      let tier = 'ریسک پایین (۰–۴)', cls = 'is-ok', act = 'پایش روتین بخش و گفت‌وگوی حمایتی.';
      if (score >= 7) { tier = 'ریسک بالا (۷–۱۰) — اورژانس ایمنی!'; cls = 'is-danger'; act = 'مشاهده مستقیم ۱ به ۱ مداوم، محیط کاملاً ضدآسیب و اطلاع فوری به روانپزشک آنکال.'; }
      else if (score >= 5) { tier = 'ریسک متوسط (۵–۶)'; cls = 'is-warn'; act = 'پایش نزدیک هر ۱۵ دقیقه و بررسی مداوم اتاق و وسایل بیمار.'; }
      const box = document.getElementById('v47SadRes');
      box.className = 'v46-result-box ' + cls;
      box.innerHTML = '<strong>امتیاز SAD PERSONS: ' + score + ' / 10 — ' + tier + '</strong><br>' + act;
      rep = 'ارزیابی ایمنی روانپزشکی: امتیاز SAD PERSONS برابر ' + score + '/10 (' + tier + ')؛ چک ایمنی محیط اتاق (' + roomCnt + '/' + ROOM.length + ' تایید)؛ ' + act;
    }
    root.querySelectorAll('[data-sad]').forEach((cb) => {
      cb.onchange = () => { st[cb.getAttribute('data-sad')] = cb.checked; cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked); S().store.set('psy_sad_state', st); calc(); };
    });
    root.querySelectorAll('[data-rm]').forEach((cb) => {
      cb.onchange = () => { rm[cb.getAttribute('data-rm')] = cb.checked; cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked); S().store.set('psy_room_state', rm); calc(); };
    });
    document.getElementById('v47PsyRRep').onclick = () => toReport(rep);
    calc();
  }

  function renderPsyRestraint() {
    const root = ensureTab('psy-restraint');
    const logs = S().store.get('psy_restraint_log', []);
    const list = Array.isArray(logs) ? logs : [];

    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">تایمر ۱۵ دقیقه‌ای پایش مهار فیزیکی و ثبت قانونی مراقبت بیمار</h2><p class="v46-ws-sub">الزام قانونی و اعتباربخشی: بررسی هر ۱۵ دقیقه گردش خون اندام‌ها، تنفس، رفتار، آب/تغذیه و رفع مهار به محض آرامش</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47ResRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">شمارش معکوس ۱۵ دقیقه‌ای پایش</h3>'
      + '      <div class="v46-kpi-strip"><div class="v46-kpi"><div class="v46-kpi-lbl">زمان تا پایش بعدی</div><div class="v46-kpi-val" id="v47ResClk">' + fmtMMSS(timers.restraint.remSec) + '</div></div></div>'
      + '      <div class="v46-btn-row">'
      + '        <button type="button" class="v46-btn is-primary" id="v47ResToggle">' + (timers.restraint.running ? 'توقف تایمر' : 'شروع چرخه ۱۵ دقیقه') + '</button>'
      + '        <button type="button" class="v46-btn is-ok" id="v47ResLogBtn">ثبت پایش ۱۵ دقیقه‌ای الان (سالم)</button>'
      + '      </div>'
      + '      <div class="v46-field"><label>شرح کوتاه وضعیت (گردش خون، رفتار، مایعات/سرویس)</label><input type="text" id="v47ResNote" value="گردش خون اندام‌ها طبیعی، تنفس منظم، بیمار آرام‌تر و آب خوراکی پیشنهاد شد"></div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">جدول مستندسازی قانونی مهار (' + list.length + ')</h3>'
      + (list.length ? '<div class="v46-table-wrap"><table class="v46-table"><thead><tr><th>ساعت</th><th>گزارش پایش ۱۵ دقیقه‌ای</th></tr></thead><tbody>' + list.map((x) => '<tr><td>' + esc(x.time) + '</td><td>' + esc(x.note) + '</td></tr>').join('') + '</tbody></table></div>' : '<div class="v46-result-box">هنوز رکورد پایش مهار ثبت نشده است.</div>')
      + '    </div>'
      + '  </div>'
      + '</div>';

    document.getElementById('v47ResToggle').onclick = () => {
      if (timers.restraint.running) {
        window.clearInterval(timers.restraint.iv); timers.restraint.iv = 0; timers.restraint.running = false;
        document.getElementById('v47ResToggle').textContent = 'ادامه چرخه ۱۵ دقیقه';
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
            toast('زمان پایش ۱۵ دقیقه‌ای مهار فیزیکی فرا رسید!');
            timers.restraint.remSec = 900;
          }
        }, 1000);
      }
    };
    document.getElementById('v47ResLogBtn').onclick = () => {
      const note = document.getElementById('v47ResNote').value.trim() || 'پایش ۱۵ دقیقه‌ای انجام شد';
      timers.restraint.remSec = 900;
      S().store.set('psy_restraint_log', [{ time: nowClock(), note }, ...list].slice(0, 24));
      toast('پایش ۱۵ دقیقه‌ای ثبت و تایمر ریست شد');
      renderPsyRestraint();
    };
    document.getElementById('v47ResRep').onclick = () => {
      toReport('مستندسازی پایش مهار فیزیکی (هر ۱۵ دقیقه): ' + (list.length ? list.slice(0, 6).map((x) => '[' + x.time + '] ' + x.note).join('؛ ') : 'پایش انجام شد و نیاز به مهار مجدد ارزیابی گردید.'));
    };
  }

  function renderPsyMeds() {
    const root = ensureTab('psy-meds');
    const SCREENS = [
      { id: 'eps', name: 'عوارض اکستراپیرامیدال (EPS — دیستونی حاد، آکاتیزیا، پارکینسونیسم)', act: 'بررسی سفتی گردن/انحراف چشم (بحران اکولوژیر)، بی‌قراری حرکتی؛ اطلاع به پزشک جهت بی‌پریدن (Biperiden) یا دیفن‌هیدرامین طبق دستور.' },
      { id: 'nms', name: 'سندرم نورولپتیک بدخیم (NMS — تب بالا، سفتی لوله سربی، افت هوشیاری، CPK بالا)', act: 'اورژانس تهدیدکننده حیات! قطع فوری داروی آنتی‌سایکوتیک، خنک‌سازی، سرم‌درمانی IV، پایش مداوم علائم حیاتی و اطلاع اورژانسی به پزشک/ICU.' },
      { id: 'lith', name: 'سمیت لیتیوم (لرزش خشن، آتاکسی، اسهال/استفراغ، گیجی — سطح > 1.5 mEq/L)', act: 'نگه داشتن (Hold) دوز بعدی لیتیوم، ارسال فوری سطح سرمی لیتیوم و الکترولیت‌ها/کراتینین و اطلاع به روانپزشک.' },
      { id: 'cloz', name: 'پایش کلوزاپین (آگرانولوسیتوز ANC / میوکاردیت / یبوست شدید)', act: 'بررسی اجباری CBC/ANC قبل از تحویل دارو، کنترل تب/گلودرد، تاکی‌کاردی پایدار و عملکرد روده.' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">غربالگر عوارض داروهای اعصاب و روان (EPS / NMS / لیتیوم / کلوزاپین)</h2><p class="v46-ws-sub">تشخیص سریع عوارض پرخطر داروهای آنتی‌سایکوتیک و تثبیت‌کننده خلق</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47PsyMedRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>انتخاب سندرم / داروی تحت پایش</label><select id="v47PsyMedSel">'
      + SCREENS.map((s) => '<option value="' + s.id + '">' + esc(s.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-danger" id="v47PsyMedBox"></div>'
      + '  </div>'
      + '</div>';

    let cur = SCREENS[0];
    function paint() {
      cur = SCREENS.find((s) => s.id === document.getElementById('v47PsyMedSel').value) || SCREENS[0];
      document.getElementById('v47PsyMedBox').innerHTML = '<strong>' + esc(cur.name) + '</strong><br>' + esc(cur.act);
    }
    document.getElementById('v47PsyMedSel').onchange = paint;
    document.getElementById('v47PsyMedRep').onclick = () => toReport('غربالگری ایمنی داروی روانپزشکی (' + cur.name + '): ' + cur.act);
    paint();
  }

  // ==========================================================================
  // 8. INFECTIOUS DISEASE & ISOLATION (inf-iso, inf-sepsis, inf-abx)
  // ==========================================================================
  function renderInfIso() {
    const root = ensureTab('inf-iso');
    const MODES = [
      { id: 'air', name: 'ایزولاسیون هوایی (Airborne — سل TB، سرخک، آبله‌مرغان)', room: 'اتاق فشار منفی (AIIR) با درب کاملاً بسته و ≥ ۱۲ تعویض هوا در ساعت', ppe: 'ماسک تنفسی N95 فیت‌شده (تست نشت قبل از ورود) + بهداشت دست + در صورت ترشحات گان/دستکش', trans: 'قرار دادن ماسک جراحی روی صورت بیمار حین انتقال ضروری' },
      { id: 'drop', name: 'ایزولاسیون قطره‌ای (Droplet — آنفلوانزا، مننژیت، سیاه‌سرفه)', room: 'اتاق ایزوله اختصاصی یا فاصله ≥ ۱ تا ۲ متر با پرده جداکننده', ppe: 'ماسک جراحی و محافظ چشم/شیلد در فاصله نزدیک + بهداشت دست', trans: 'ماسک جراحی برای بیمار هنگام خروج از اتاق' },
      { id: 'cont', name: 'ایزولاسیون تماسی (Contact — MRSA، VRE، C.diff، زخم مقاوم)', room: 'اتاق اختصاصی و وسایل معاینه اختصاصی (گوشی، فشارسنج، ترمومتر)', ppe: 'گان و دستکش قبل از ورود؛ در C.diff شستشوی دست با آب و صابون (نه فقط الکل!)', trans: 'پوشاندن زخم و تعویض گان/دستکش پیش از خروج' },
      { id: 'prot', name: 'ایزولاسیون محافظتی (Protective — نوتروپنی شدید / پیوند)', room: 'اتاق فشار مثبت با فیلتر HEPA، ممنوعیت گل طبیعی و میوه خام پوست‌نکنده', ppe: 'بهداشت اکید دست و ماسک برای پرسنل/ملاقات‌کننده بدون علامت عفونی', trans: 'ماسک N95/جراحی برای بیمار هنگام خروج از بخش' }
    ];
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">ماتریس ایزولاسیون بیمارستانی و ترتیب استاندارد پوشیدن/درآوردن PPE</h2><p class="v46-ws-sub">استاندارد کنترل عفونت CDC/وزارت بهداشت برای ایزوله هوایی، قطره‌ای، تماسی و محافظتی</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47IsoRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field"><label>نوع ایزولاسیون بیمار</label><select id="v47IsoSel">'
      + MODES.map((m) => '<option value="' + m.id + '">' + esc(m.name) + '</option>').join('')
      + '    </select></div>'
      + '    <div class="v46-result-box is-warn" id="v47IsoBox"></div>'
      + '    <div class="v46-grid-2">'
      + '      <div class="v46-result-box is-ok"><strong>ترتیب پوشیدن (Donning):</strong><br>۱. بهداشت دست → ۲. گان → ۳. ماسک/N95 → ۴. عینک/شیلد → ۵. دستکش</div>'
      + '      <div class="v46-result-box is-danger"><strong>ترتیب درآوردن (Doffing):</strong><br>۱. دستکش → ۲. عینک/شیلد → ۳. گان → ۴. بهداشت دست → ۵. ماسک (خارج از اتاق در ایزوله هوایی) → ۶. بهداشت دست نهایی</div>'
      + '    </div>'
      + '  </div>'
      + '</div>';

    let cur = MODES[0];
    function paint() {
      cur = MODES.find((m) => m.id === document.getElementById('v47IsoSel').value) || MODES[0];
      document.getElementById('v47IsoBox').innerHTML = '<strong>' + esc(cur.name) + '</strong><br>'
        + '• شرایط اتاق: ' + esc(cur.room) + '<br>'
        + '• تجهیزات حفاظت فردی (PPE): ' + esc(cur.ppe) + '<br>'
        + '• انتقال بیمار: ' + esc(cur.trans);
    }
    document.getElementById('v47IsoSel').onchange = paint;
    document.getElementById('v47IsoRep').onclick = () => toReport('پروتکل کنترل عفونت و ایزولاسیون: ' + cur.name + ' برقرار شد (' + cur.room + '؛ PPE: ' + cur.ppe + ').');
    paint();
  }

  function renderInfSepsis() {
    const root = ensureTab('inf-sepsis');
    const BUNDLE = [
      'اندازه‌گیری لاکتات سرم (در صورت > 2 mmol/L تکرار ظرف ۲-۴ ساعت)',
      'ارسال ۲ ست کشت خون قبل از تجویز آنتی‌بیوتیک (بدون ایجاد تاخیر در درمان)',
      'شروع آنتی‌بیوتیک وسیع‌الطیف وریدی ظرف حداکثر ۱ ساعت',
      'شروع احیای سریع کریستالوئید 30 mL/kg در هیپوتانسیون یا لاکتات ≥ 4',
      'شروع وازوپرسور (نوراپی‌نفرین) در صورت تداوم MAP < 65 mmHg حین/پس از مایع‌درمانی'
    ];
    const st = S().store.get('inf_sepsis_bundle', {});
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">غربالگری سریع سپسیس (qSOFA) و باندل ۱ ساعته Sepsis-3</h2><p class="v46-ws-sub">محاسبه خودکار qSOFA + حجم کریستالوئید 30 mL/kg و چک‌لیست Hour-1 Bundle</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47SepRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-grid-2">'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">محاسبه‌گر qSOFA و بولوس کریستالوئید</h3>'
      + '      <div class="v46-field-grid">'
      + '        <div class="v46-field"><label>تنفس RR (/min)</label><input type="number" id="v47SepRr" value="24"></div>'
      + '        <div class="v46-field"><label>فشار سیستولیک SBP</label><input type="number" id="v47SepSbp" value="94"></div>'
      + '        <div class="v46-field"><label>تغییر هوشیاری (GCS < 15)</label><select id="v47SepGcs"><option value="0">خیر (هوشیار کامل)</option><option value="1">بله (گیج / افت هوشیاری)</option></select></div>'
      + '        <div class="v46-field"><label>وزن بیمار (kg)</label><input type="number" id="v47SepWt" value="72"></div>'
      + '      </div>'
      + '      <div class="v46-result-box" id="v47SepRes"></div>'
      + '    </div>'
      + '    <div class="v46-panel"><h3 class="v46-panel-title">باندل ۱ ساعته سپسیس (Surviving Sepsis)</h3><div class="v46-checklist">'
      + BUNDLE.map((t, i) => '<label class="v46-check-row' + (st['b' + i] ? ' is-done' : '') + '"><input type="checkbox" data-sep="b' + i + '"' + (st['b' + i] ? ' checked' : '') + '><span>' + esc(t) + '</span></label>').join('')
      + '    </div></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const rr = Number(document.getElementById('v47SepRr').value) || 18;
      const sbp = Number(document.getElementById('v47SepSbp').value) || 110;
      const gcs = Number(document.getElementById('v47SepGcs').value) || 0;
      const wt = Math.max(20, Number(document.getElementById('v47SepWt').value) || 70);
      const q = (rr >= 22 ? 1 : 0) + (sbp <= 100 ? 1 : 0) + (gcs ? 1 : 0);
      const bolus = Math.round(wt * 30);
      const box = document.getElementById('v47SepRes');
      box.className = 'v46-result-box ' + (q >= 2 ? 'is-danger' : (q === 1 ? 'is-warn' : 'is-ok'));
      box.innerHTML = '<strong>امتیاز qSOFA: ' + q + ' / 3</strong> · حجم بولوس کریستالوئید (30 mL/kg): <strong>' + bolus + ' mL</strong><br>'
        + (q >= 2 ? 'هشدار بالای سپسیس (qSOFA ≥ 2)! اجرای فوری باندل ۱ ساعته و اطلاع اورژانسی به پزشک.' : 'پایش مداوم علائم حیاتی و بررسی منشا عفونت.');
      const done = BUNDLE.filter((_, i) => st['b' + i]).length;
      rep = 'ارزیابی سپسیس: qSOFA=' + q + '/3 (RR=' + rr + '، SBP=' + sbp + ')، حجم محاسبه‌شده کریستالوئید ' + bolus + ' mL (30mL/kg)؛ باندل ۱ ساعته (' + done + '/' + BUNDLE.length + ' مورد انجام شد).';
    }
    ['v47SepRr', 'v47SepSbp', 'v47SepGcs', 'v47SepWt'].forEach((id) => document.getElementById(id).addEventListener('input', calc));
    root.querySelectorAll('[data-sep]').forEach((cb) => {
      cb.onchange = () => { st[cb.getAttribute('data-sep')] = cb.checked; cb.closest('.v46-check-row')?.classList.toggle('is-done', cb.checked); S().store.set('inf_sepsis_bundle', st); calc(); };
    });
    document.getElementById('v47SepRep').onclick = () => toReport(rep);
    calc();
  }

  function renderInfAbx() {
    const root = ensureTab('inf-abx');
    root.innerHTML = ''
      + '<div class="v46-ws">'
      + '  <div class="v46-ws-head">'
      + '    <div><h2 class="v46-ws-title">برنامه‌ریز سطح سرمی آنتی‌بیوتیک (TDM — ونکومایسین و آمینوگلیکوزید)</h2><p class="v46-ws-sub">تعیین زمان دقیق نمونه‌گیری Trough / Peak و جلوگیری از سمیت کلیوی و گوش</p></div>'
      + '    <button type="button" class="v46-btn is-primary" id="v47AbxRep">درج در گزارش</button>'
      + '  </div>'
      + '  <div class="v46-panel">'
      + '    <div class="v46-field-grid">'
      + '      <div class="v46-field"><label>آنتی‌بیوتیک</label><select id="v47AbxDrug"><option value="vanc">ونکومایسین (Vancomycin IV)</option><option value="gent">جنتامایسین / آمیکاسین (Aminoglycoside)</option></select></div>'
      + '      <div class="v46-field"><label>فاصله دوزدهی (ساعت)</label><select id="v47AbxInt"><option value="12" selected>هر ۱۲ ساعت (q12h)</option><option value="8">هر ۸ ساعت (q8h)</option><option value="24">هر ۲۴ ساعت (q24h)</option></select></div>'
      + '      <div class="v46-field"><label>ساعت تزریق دوز چهارم (یا بعدی)</label><input type="time" id="v47AbxTime" value="20:00"></div>'
      + '    </div>'
      + '    <div class="v46-result-box is-ok" id="v47AbxRes"></div>'
      + '  </div>'
      + '</div>';

    let rep = '';
    function calc() {
      const drug = document.getElementById('v47AbxDrug').value;
      const tVal = document.getElementById('v47AbxTime').value || '20:00';
      const parts = tVal.split(':').map(Number);
      const mins = (parts[0] || 0) * 60 + (parts[1] || 0);
      const troughMins = (mins - 30 + 1440) % 1440;
      const peakMins = (mins + 90) % 1440;
      const fmt = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
      const box = document.getElementById('v47AbxRes');
      if (drug === 'vanc') {
        box.innerHTML = '<strong>زمان نمونه‌گیری Trough ونکومایسین: ساعت ' + fmt(troughMins) + '</strong> (۳۰ دقیقه قبل از تزریق دوز چهارم)<br>'
          + '• محدوده هدف Trough: 10–20 mcg/mL (عفونت‌های شدید 15–20 یا AUC/MIC 400–600).<br>'
          + '• انفوزیون آهسته حداقل ۶۰ دقیقه به ازای هر ۱ گرم جهت پیشگیری از سندرم Red Man و پایش روزانه کراتینین.';
        rep = 'برنامه‌ریزی TDM ونکومایسین: نمونه‌گیری Trough در ساعت ' + fmt(troughMins) + ' (۳۰ دقیقه پیش از دوز ' + tVal + ')، انفوزیون آهسته و پایش عملکرد کلیه.';
      } else {
        box.innerHTML = '<strong>Trough (پیش از دوز): ساعت ' + fmt(troughMins) + ' · Peak (۳۰ دقیقه پس از پایان انفوزیون ۱ ساعته): ساعت ' + fmt(peakMins) + '</strong><br>'
          + '• پایش روزانه کراتینین، برون‌ده ادراری و علائم اتوتوکسیسیتی (وزوز گوش/سرگیجه).';
        rep = 'برنامه‌ریزی TDM آمینوگلیکوزید: زمان نمونه Trough ساعت ' + fmt(troughMins) + ' و نمونه Peak ساعت ' + fmt(peakMins) + ' هماهنگ شد.';
      }
    }
    ['v47AbxDrug', 'v47AbxInt', 'v47AbxTime'].forEach((id) => document.getElementById(id).addEventListener('input', calc));
    document.getElementById('v47AbxRep').onclick = () => toReport(rep);
    calc();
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

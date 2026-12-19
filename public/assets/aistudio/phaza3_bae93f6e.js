/* =========================================================================
   فاز ۳: لینک دعوت پرستاران + قرعه‌کشی شفاف با کد رهگیری + تعویض شیفت (Swap)
   پشتیبانی دوحالته:
   1) حالت فوری بدون سرور (Zero-Server): انتقال امن با لینک فشرده و کد پاسخ
   2) حالت آنلاین ابری (Cloudflare Worker + KV): همگام‌سازی مستقیم بدون کپی کد
   ========================================================================= */
(function () {
  'use strict';

  const SYNC_CFG_KEY = 'nursing_shift_sync_cfg_v3';

  const SyncConfig = {
    mode: 'zeroserver', // 'zeroserver' | 'cloud'
    workerUrl: ''
  };

  /* -----------------------------------------------------------------------
     ۱. ابزارهای رمزنگاری URL-Safe (پشتیبانی کامل از UTF-8 و فارسی) + هش قطعی
     ----------------------------------------------------------------------- */
  const Codec = {
    encode(obj) {
      const json = JSON.stringify(obj);
      const bytes = new TextEncoder().encode(json);
      let bin = '';
      for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
      return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    },

    decode(str) {
      const clean = String(str || '').trim().replace(/^.*?([A-Za-z0-9\-_]{12,}).*$/, '$1');
      let b64 = clean.replace(/-/g, '+').replace(/_/g, '/');
      while (b64.length % 4) b64 += '=';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return JSON.parse(new TextDecoder().decode(bytes));
    },

    // هش قطعی FNV-1a 32-bit برای تولید Seed و کد رهگیری قابل استناد
    fnv1a(str) {
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193);
      }
      return h >>> 0;
    },

    mulberry32(seed) {
      let a = seed >>> 0;
      return function () {
        a |= 0;
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    },

    randomRoomCode() {
      const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      let out = 'WRD-';
      for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
      return out;
    }
  };

  function copyText(text, okMsg = 'در حافظه کپی شد ✅') {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => App.toast(okMsg)).catch(() => fallbackCopy(text, okMsg));
    } else {
      fallbackCopy(text, okMsg);
    }
  }

  function fallbackCopy(text, okMsg) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.top = '-999px';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); App.toast(okMsg); } catch (e) { App.toast('کپی خودکار ناموفق بود؛ متن را دستی کپی کنید.'); }
    document.body.removeChild(ta);
  }

  /* -----------------------------------------------------------------------
     ۲. موتور قرعه‌کشی شفاف روزهای پرتقاضا (با اولویت جبرانی و کد رهگیری)
     ----------------------------------------------------------------------- */
  const TransparentLottery = {
    getConflicts() {
      const days = App.getDays();
      const totalNurses = App.state.nurses.length;
      const list = [];

      for (const d of days) {
        const dailyNeed = ['M', 'E', 'N', 'L']
          .filter(c => App.state.shifts[c].enabled)
          .reduce((s, c) => s + (d.isHoliday ? App.state.shifts[c].holidayCount : App.state.shifts[c].normalCount), 0);

        const maxOffCap = Math.max(0, totalNurses - dailyNeed);
        const requesters = App.state.nurses.filter(
          n => (App.state.requests[n.id] || {})[d.dayNum] === 'OFF_MANDATORY'
        );

        if (requesters.length > maxOffCap) {
          list.push({ day: d, capacity: maxOffCap, requesters });
        }
      }
      return list;
    },

    runForDay(dayNum) {
      const conflict = this.getConflicts().find(c => c.day.dayNum === dayNum);
      if (!conflict) return App.toast('برای این روز تعارض ظرفیتی وجود ندارد.');

      const { day, capacity, requesters } = conflict;
      const compMap = App.state.compensatoryPoints || {};
      const roomCode = ensureRoomCode();

      // ساخت Seed شفاف و قابل استناد از مشخصات ثابت دوره و آیدی متقاضیان
      const sortedIds = requesters.map(n => n.id).sort();
      const seedInput = `${roomCode}|${App.state.jYear}-${App.state.jMonth}-D${dayNum}|CAP:${capacity}|IDS:${sortedIds.join(',')}`;
      const seedHash = Codec.fnv1a(seedInput);
      const rng = Codec.mulberry32(seedHash);
      const trackingCode = `LOT-${App.state.jYear}${String(App.state.jMonth).padStart(2, '0')}${String(dayNum).padStart(2, '0')}-${seedHash.toString(16).toUpperCase().padStart(8, '0').slice(0, 6)}`;

      // گروه‌بندی بر اساس امتیاز جبرانی ماه‌های قبل (دارندگان امتیاز بالاتر در اولویت)
      const scored = requesters.map(n => ({
        id: n.id,
        name: n.name,
        tier: n.tier,
        compBefore: compMap[n.id] || 0,
        drawScore: rng()
      }));

      scored.sort((a, b) => (b.compBefore - a.compBefore) || (a.drawScore - b.drawScore));

      const winners = scored.slice(0, capacity);
      const losers = scored.slice(capacity);

      // اعمال نتیجه روی State: برندگان آف الزامی می‌مانند (امتیاز جبرانی مصرف می‌شود)،
      // بازندگان به آف پیشنهادی تغییر می‌یابند و +1 امتیاز جبرانی برای ماه بعد می‌گیرند
      if (!App.state.compensatoryPoints) App.state.compensatoryPoints = {};
      if (!App.state.lotteryRecords) App.state.lotteryRecords = {};

      winners.forEach(w => {
        if ((App.state.compensatoryPoints[w.id] || 0) > 0) {
          App.state.compensatoryPoints[w.id] = Math.max(0, App.state.compensatoryPoints[w.id] - 1);
        }
      });

      losers.forEach(l => {
        if (App.state.requests[l.id]) {
          App.state.requests[l.id][dayNum] = 'OFF_SUGGESTED';
        }
        App.state.compensatoryPoints[l.id] = (App.state.compensatoryPoints[l.id] || 0) + 1;
      });

      const record = {
        dayNum,
        dayLabel: `${day.dowFull} ${dayNum} ${JalaliCal.months[App.state.jMonth - 1]} ${App.state.jYear}`,
        capacity,
        trackingCode,
        seedInput,
        timestamp: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        winners: winners.map(w => ({ id: w.id, name: w.name, compBefore: w.compBefore })),
        losers: losers.map(l => ({ id: l.id, name: l.name, compBefore: l.compBefore }))
      };

      App.state.lotteryRecords[dayNum] = record;
      App.saveState();
      App.populateReqNurseSelect();
      App.renderRequestCalendar();
      App.renderConflictPreview();
      App.toast(`قرعه‌کشی انجام شد • کد رهگیری: ${trackingCode}`);
    },

    buildReceiptText(rec) {
      const wNames = rec.winners.length ? rec.winners.map(w => `✅ ${w.name}${w.compBefore > 0 ? ` (اولویت جبرانی ${w.compBefore})` : ''}`).join('\n') : '—';
      const lNames = rec.losers.length ? rec.losers.map(l => `⏳ ${l.name} (+۱ اولویت جبرانی ماه بعد)`).join('\n') : '—';
      return [
        `🎲 گزارش قرعه‌کشی شفاف آف (${App.state.wardName})`,
        `📅 تاریخ: ${rec.dayLabel} | ظرفیت آف: ${rec.capacity} نفر`,
        `🔖 کد رهگیری: ${rec.trackingCode}`,
        ``,
        `برندگان آف الزامی:`,
        wNames,
        ``,
        `ذخیره اولویت برای ماه آینده:`,
        lNames,
        ``,
        `🔐 شناسه استناد الگوریتم: ${rec.seedInput}`
      ].join('\n');
    }
  };

  /* -----------------------------------------------------------------------
     ۳. مدیریت اتاق دعوت و همگام‌سازی (Zero-Server + Cloud Worker)
     ----------------------------------------------------------------------- */
  function ensureRoomCode() {
    if (!App.state.inviteCode) {
      App.state.inviteCode = Codec.randomRoomCode();
      App.saveState();
    }
    return App.state.inviteCode;
  }

  const CollabAPI = {
    loadSyncConfig() {
      try {
        const raw = localStorage.getItem(SYNC_CFG_KEY);
        if (raw) Object.assign(SyncConfig, JSON.parse(raw));
      } catch (e) {}
    },

    saveSyncConfig() {
      try { localStorage.setItem(SYNC_CFG_KEY, JSON.stringify(SyncConfig)); } catch (e) {}
    },

    buildInvitePayload() {
      return {
        c: ensureRoomCode(),
        w: App.state.wardName || 'بخش پرستاری',
        y: App.state.jYear,
        m: App.state.jMonth,
        p: App.state.periodType,
        h: App.state.customHolidays || {},
        n: App.state.nurses.map(x => [x.id, x.name, x.tier]),
        s: SyncConfig.mode === 'cloud' ? SyncConfig.workerUrl : ''
      };
    },

    buildInviteUrl() {
      const base = window.location.origin + window.location.pathname;
      if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
        const code = ensureRoomCode();
        return `${base}?portal=member&code=${encodeURIComponent(code)}&sync=${encodeURIComponent(SyncConfig.workerUrl)}`;
      }
      const data = Codec.encode(this.buildInvitePayload());
      return `${base}?portal=member&data=${data}`;
    },

    buildPublishedSwapUrl() {
      const pub = App.state.publishedSchedule;
      if (!pub) return '';
      const base = window.location.origin + window.location.pathname;
      if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
        return `${base}?portal=swap&code=${encodeURIComponent(ensureRoomCode())}&sync=${encodeURIComponent(SyncConfig.workerUrl)}`;
      }
      // فشرده‌سازی ماتریس برای لینک Zero-Server
      const compactMatrix = App.state.nurses.map(n => (pub.matrix[n.id] || []).join(''));
      const payload = {
        c: ensureRoomCode(),
        w: App.state.wardName,
        y: App.state.jYear,
        m: App.state.jMonth,
        p: App.state.periodType,
        h: App.state.customHolidays || {},
        v: pub.title,
        r: App.state.rules,
        sh: App.state.shifts,
        n: App.state.nurses.map(x => [x.id, x.name, x.tier, x.flags.exemptNight ? 1 : 0, x.flags.fixedMorning ? 1 : 0, x.flags.longWorker ? 1 : 0]),
        mx: compactMatrix
      };
      return `${base}?portal=swap&data=${Codec.encode(payload)}`;
    },

    async pushRoomToCloud() {
      if (SyncConfig.mode !== 'cloud' || !SyncConfig.workerUrl) return;
      const code = ensureRoomCode();
      const resp = await fetch(SyncConfig.workerUrl.replace(/\/$/, '') + `/api/room/${encodeURIComponent(code)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invitePayload: this.buildInvitePayload(),
          publishedSchedule: App.state.publishedSchedule || null,
          nurses: App.state.nurses,
          rules: App.state.rules,
          shifts: App.state.shifts
        })
      });
      if (!resp.ok) throw new Error('خطا در همگام‌سازی با سرور ابری');
      return await resp.json();
    },

    async pullSubmissionsFromCloud() {
      if (SyncConfig.mode !== 'cloud' || !SyncConfig.workerUrl) return App.toast('حالت ابری تنظیم نشده است.');
      const code = ensureRoomCode();
      const resp = await fetch(SyncConfig.workerUrl.replace(/\/$/, '') + `/api/room/${encodeURIComponent(code)}/submissions`);
      if (!resp.ok) throw new Error('خطا در دریافت درخواست‌ها');
      const data = await resp.json();
      let imported = 0;
      (data.submissions || []).forEach(sub => {
        if (importMemberSubmissionObj(sub, false)) imported++;
      });
      App.populateReqNurseSelect();
      App.renderRequestCalendar();
      App.renderConflictPreview();
      renderCollabCard();
      App.saveState();
      App.toast(`${imported} درخواست پرستار از سرور دریافت و اعمال شد ✅`);
    },

    async pullSwapsFromCloud() {
      if (SyncConfig.mode !== 'cloud' || !SyncConfig.workerUrl) return App.toast('حالت ابری تنظیم نشده است.');
      const code = ensureRoomCode();
      const resp = await fetch(SyncConfig.workerUrl.replace(/\/$/, '') + `/api/room/${encodeURIComponent(code)}/swaps`);
      if (!resp.ok) throw new Error('خطا در دریافت درخواست‌های جابجایی');
      const data = await resp.json();
      let count = 0;
      (data.swaps || []).forEach(sw => {
        if (importSwapRequestObj(sw, false)) count++;
      });
      renderPublishAndSwapPanel();
      App.saveState();
      App.toast(`${count} درخواست تعویض شیفت بروزرسانی شد ✅`);
    }
  };

  function importMemberSubmissionObj(sub, notify = true) {
    if (!sub || !sub.nid) return false;
    const exists = App.state.nurses.some(n => n.id === sub.nid);
    if (!exists) {
      if (notify) App.toast('این کد مربوط به بخش دیگری است (شناسه پرستار یافت نشد).');
      return false;
    }

    if (!App.state.requests[sub.nid]) App.state.requests[sub.nid] = {};
    if (!App.state.submittedMembers) App.state.submittedMembers = {};

    // ادغام درخواست‌های تقویمی
    Object.assign(App.state.requests[sub.nid], sub.req || {});

    // ادغام متن فارسی (در صورت وجود، به شرایط ویژه تبدیل یا ذخیره می‌شود)
    if (sub.note && sub.note.trim()) {
      if (!App.state.specialRules) App.state.specialRules = {};
      if (!App.state.specialRules[sub.nid]) App.state.specialRules[sub.nid] = [];
      // اگر فاز ۲ فعال بود، از تحلیلگر آن استفاده یا یادداشت را ثبت می‌کنیم
      App.state.submittedMembers[sub.nid] = {
        at: sub.at || new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        note: sub.note.trim()
      };
    } else {
      App.state.submittedMembers[sub.nid] = {
        at: sub.at || new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' }),
        note: ''
      };
    }

    if (Array.isArray(sub.sp) && sub.sp.length && window.ShiftPlannerCore?.applyParsedConstraints) {
      window.ShiftPlannerCore.applyParsedConstraints(sub.nid, sub.sp);
    }

    return true;
  }

  function importSwapRequestObj(sw, notify = true) {
    if (!sw || !sw.fromId || !sw.toId || sw.dayIdx === undefined) return false;
    if (!App.state.swapRequests) App.state.swapRequests = [];
    const id = sw.id || `SWP-${sw.fromId}-${sw.toId}-${sw.dayIdx}`;
    if (App.state.swapRequests.some(x => x.id === id)) return false;

    App.state.swapRequests.unshift({
      id,
      fromId: sw.fromId,
      toId: sw.toId,
      dayIdx: Number(sw.dayIdx),
      dayNum: Number(sw.dayNum),
      reason: sw.reason || 'درخواست جابجایی همکار',
      status: 'PENDING', // PENDING | APPROVED | REJECTED
      createdAt: sw.at || new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
    });
    if (notify) App.toast('درخواست تعویض شیفت به صندوق بررسی اضافه شد ✅');
    return true;
  }

  /* -----------------------------------------------------------------------
     ۴. پرتال اختصاصی پرستار: حالت ۱ (ثبت درخواست) و حالت ۲ (برنامه + Swap)
     ----------------------------------------------------------------------- */
  async function checkAndMountExternalPortal() {
    const params = new URLSearchParams(window.location.search);
    const portalType = params.get('portal');
    if (!portalType) return false;

    // مخفی‌کردن رابط مدیریت سرپرستار
    document.querySelectorAll('.app-header, .stepper-wrap, main.container, .bottom-bar').forEach(el => {
      el.style.display = 'none';
    });

    const root = document.createElement('div');
    root.id = 'externalPortalRoot';
    root.style.maxWidth = '680px';
    root.style.margin = '0 auto';
    root.style.padding = '16px 14px 40px';
    document.body.appendChild(root);

    try {
      let payload = null;
      const syncUrl = params.get('sync') || '';
      const code = params.get('code') || '';

      if (params.get('data')) {
        payload = Codec.decode(params.get('data'));
      } else if (code && syncUrl) {
        root.innerHTML = `<div class="card" style="text-align:center; padding:30px;">⏳ در حال بارگذاری اطلاعات بخش از سرور...</div>`;
        const resp = await fetch(syncUrl.replace(/\/$/, '') + `/api/room/${encodeURIComponent(code)}`);
        if (!resp.ok) throw new Error('کد دعوت نامعتبر یا منقضی شده است.');
        const remote = await resp.json();
        payload = portalType === 'member' ? remote.invitePayload : remote;
        payload._syncUrl = syncUrl;
      }

      if (!payload) throw new Error('لینک دعوت ناقص است.');

      if (portalType === 'member') renderMemberRequestPortal(root, payload);
      else if (portalType === 'swap') renderMemberSwapPortal(root, payload);
      return true;
    } catch (err) {
      root.innerHTML = `
        <div class="card">
          <div class="card-title" style="color:#fca5a5;">⚠️ خطا در باز کردن لینک</div>
          <p style="font-size:13px; color:var(--text-muted); margin:8px 0 12px;">${err.message}</p>
          <a class="btn btn-primary btn-sm" href="${window.location.pathname}">بازگشت به صفحه اصلی</a>
        </div>`;
      return true;
    }
  }

  // الف) پرتال ثبت درخواست پرستار (با کد/لینک دعوت)
  function renderMemberRequestPortal(root, payload) {
    const days = JalaliCal.buildDays(payload.y, payload.m, payload.p, payload.h || {});
    const nurses = payload.n.map(([id, name, tier]) => ({ id, name, tier }));
    const mName = JalaliCal.months[payload.m - 1];

    const localState = {
      nurseId: nurses[0]?.id || '',
      brush: 'OFF_MANDATORY',
      req: {} // { dayNum: 'OFF_...' }
    };

    root.innerHTML = `
      <div class="card" style="background:linear-gradient(145deg, rgba(16,185,129,0.16), var(--surface));">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <div>
            <div style="font-size:11px; color:var(--primary); font-weight:700;">پرتال عضو بخش • کد اتاق: ${payload.c}</div>
            <h2 style="font-size:17px; font-weight:800; margin-top:2px;">${payload.w} — ${mName} ${payload.y}</h2>
          </div>
          <a href="${window.location.pathname}" class="chip-btn">پنل سرپرستار</a>
        </div>
        <p style="font-size:12px; color:var(--text-muted); margin-top:6px;">
          نام خود را انتخاب کنید، روزهای آف را روی تقویم علامت بزنید و در پایان دکمه ارسال را بزنید.
        </p>
      </div>

      <div class="card">
        <div class="field" style="margin-bottom:12px;">
          <label>۱. نام شما در لیست بخش</label>
          <select id="mpNurseSel">${nurses.map(n => `<option value="${n.id}">${n.name}</option>`).join('')}</select>
        </div>

        <label style="font-size:12px; color:var(--text-muted); font-weight:700; display:block; margin-bottom:6px;">۲. اولویت درخواست را انتخاب و روی تقویم کلیک کنید:</label>
        <div class="brush-bar" id="mpBrushBar">
          <button type="button" class="brush-btn active" data-b="OFF_MANDATORY">🔴 آف الزامی</button>
          <button type="button" class="brush-btn" data-b="OFF_PREFERRED">🟠 آف ترجیحی</button>
          <button type="button" class="brush-btn" data-b="OFF_SUGGESTED">🟡 آف پیشنهادی</button>
          <button type="button" class="brush-btn" data-b="CLEAR">🧹 پاک‌کن</button>
        </div>

        <div id="mpCal" class="cal-grid" style="margin-bottom:14px;"></div>

        <div class="field" style="margin-bottom:12px;">
          <label>۳. شرط ویژه یا توضیح فارسی (اختیاری)</label>
          <textarea id="mpNote" class="input" rows="2" placeholder="مثلاً: بین شیفت‌های شبم ۲ روز فاصله باشه، پنج‌شنبه ۱۴ ام مراسم خانوادگی دارم..."></textarea>
        </div>

        <button type="button" class="btn btn-primary btn-block" id="mpSubmitBtn">🚀 ثبت و ارسال درخواست به سرپرستار</button>
        <div id="mpResultBox" style="margin-top:12px; display:none;"></div>
      </div>
    `;

    const drawCal = () => {
      const wrap = document.getElementById('mpCal');
      let html = JalaliCal.weekDaysShort.map(w => `<div class="cal-head">${w}</div>`).join('');
      for (let pad = 0; pad < days[0].dow; pad++) html += `<div class="cal-cell empty"></div>`;
      for (const d of days) {
        const r = localState.req[d.dayNum];
        const tag = r === 'OFF_MANDATORY'
          ? `<span class="d-tag" style="background:rgba(239,68,68,0.28);color:#fca5a5;">الزامی</span>`
          : r === 'OFF_PREFERRED'
          ? `<span class="d-tag" style="background:rgba(249,115,22,0.28);color:#fdba74;">ترجیحی</span>`
          : r === 'OFF_SUGGESTED'
          ? `<span class="d-tag" style="background:rgba(234,179,8,0.25);color:#fde047;">پیشنهادی</span>` : '';
        html += `<div class="cal-cell ${d.isHoliday ? 'holiday' : ''}" data-day="${d.dayNum}"><span class="d-num">${d.dayNum}</span>${tag}</div>`;
      }
      wrap.innerHTML = html;
      wrap.querySelectorAll('.cal-cell[data-day]').forEach(el => {
        el.onclick = () => {
          const dn = Number(el.dataset.day);
          if (localState.brush === 'CLEAR' || localState.req[dn] === localState.brush) delete localState.req[dn];
          else localState.req[dn] = localState.brush;
          drawCal();
        };
      });
    };

    document.getElementById('mpNurseSel').onchange = (e) => { localState.nurseId = e.target.value; };
    document.querySelectorAll('#mpBrushBar .brush-btn').forEach(btn => {
      btn.onclick = () => {
        document.querySelectorAll('#mpBrushBar .brush-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        localState.brush = btn.dataset.b;
      };
    });

    document.getElementById('mpSubmitBtn').onclick = async () => {
      const note = document.getElementById('mpNote').value.trim();
      const submission = {
        c: payload.c,
        nid: localState.nurseId,
        req: localState.req,
        note,
        at: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
      };

      const resBox = document.getElementById('mpResultBox');
      resBox.style.display = 'block';

      if (payload.s || payload._syncUrl) {
        try {
          const url = (payload.s || payload._syncUrl).replace(/\/$/, '') + `/api/room/${encodeURIComponent(payload.c)}/request`;
          const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(submission) });
          if (!r.ok) throw new Error('خطا در ارسال آنلاین');
          resBox.innerHTML = `<div class="audit-box audit-ok" style="margin:0;">✅ درخواست شما مستقیماً در پنل سرپرستار ثبت شد! دیگر نیازی به ارسال پیام نیست.</div>`;
          return;
        } catch (e) {
          // افتادن خودکار روی کد پاسخ بدون سرور
        }
      }

      const responseCode = 'REQ:' + Codec.encode(submission);
      const nurseName = nurses.find(n => n.id === localState.nurseId)?.name || '';
      resBox.innerHTML = `
        <div class="audit-box audit-ok" style="margin:0;">
          <b>✅ کد درخواست شما آماده است (${nurseName}):</b><br>
          کد زیر را کپی کنید و در تلگرام/واتساپ/ایتا برای سرپرستار بفرستید تا با یک کلیک وارد جدول شود:
          <textarea class="input" rows="2" readonly style="margin:8px 0; font-size:11px;" dir="ltr" id="mpCodeOut">${responseCode}</textarea>
          <button type="button" class="btn btn-primary btn-sm btn-block" onclick="navigator.clipboard?.writeText(document.getElementById('mpCodeOut').value); App.toast('کد درخواست کپی شد ✅')">📋 کپی کد درخواست</button>
        </div>`;
    };

    drawCal();
  }

  // ب) پرتال برنامه منتشرشده + درخواست تعویض شیفت (Swap) با ممیزی زنده ایمنی
  function renderMemberSwapPortal(root, payload) {
    const isCloud = Boolean(payload.publishedSchedule);
    const wardName = isCloud ? (payload.invitePayload?.w || 'بخش پرستاری') : payload.w;
    const jYear = isCloud ? payload.invitePayload.y : payload.y;
    const jMonth = isCloud ? payload.invitePayload.m : payload.m;
    const periodType = isCloud ? payload.invitePayload.p : payload.p;
    const customHol = isCloud ? (payload.invitePayload.h || {}) : (payload.h || {});
    const rules = payload.r || payload.rules;
    const shifts = payload.sh || payload.shifts;

    const nurses = isCloud
      ? payload.nurses
      : payload.n.map(([id, name, tier, en, fm, lw]) => ({
          id, name, tier,
          flags: { exemptNight: Boolean(en), fixedMorning: Boolean(fm), longWorker: Boolean(lw) }
        }));

    const days = JalaliCal.buildDays(jYear, jMonth, periodType, customHol);
    const matrix = {};
    if (isCloud) {
      Object.assign(matrix, payload.publishedSchedule.matrix);
    } else {
      nurses.forEach((n, idx) => {
        const raw = payload.mx[idx] || '';
        // تبدیل رشته فشرده به آرایه شیفت‌ها
        const arr = [];
        for (let i = 0; i < raw.length; ) {
          if (raw.slice(i, i + 3) === 'OFF') { arr.push('OFF'); i += 3; }
          else { arr.push(raw[i]); i += 1; }
        }
        matrix[n.id] = arr;
      });
    }

    const mName = JalaliCal.months[jMonth - 1];
    root.innerHTML = `
      <div class="card" style="background:linear-gradient(145deg, rgba(249,115,22,0.14), var(--surface));">
        <div style="font-size:11px; color:#fdba74; font-weight:700;">برنامه نهایی منتشرشده + درخواست تعویض شیفت</div>
        <h2 style="font-size:17px; font-weight:800; margin-top:2px;">${wardName} — ${mName} ${jYear}</h2>
      </div>

      <div class="card">
        <div class="form-grid" style="margin-bottom:12px;">
          <div class="field">
            <label>۱. نام شما</label>
            <select id="spMyId">${nurses.map(n => `<option value="${n.id}">${n.name}</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>۲. روز مورد نظر برای تعویض</label>
            <select id="spDayIdx">${days.map(d => `<option value="${d.idx}">${d.dayNum} ${mName} (${d.dowFull})</option>`).join('')}</select>
          </div>
          <div class="field">
            <label>۳. همکار جایگزین</label>
            <select id="spTargetId"></select>
          </div>
        </div>

        <div id="spSafetyPreview" class="audit-box audit-ok">در حال بررسی ایمنی...</div>

        <div class="field" style="margin-bottom:10px;">
          <label>توضیح کوتاه برای سرپرستار (اختیاری)</label>
          <input id="spReason" class="input" placeholder="مثلاً: با همکار هماهنگ شده است">
        </div>

        <button type="button" class="btn btn-accent btn-block" id="spSubmitBtn">🔄 ثبت درخواست تعویض شیفت</button>
        <div id="spOutBox" style="margin-top:12px; display:none;"></div>
      </div>

      <div class="card">
        <div class="card-title" style="margin-bottom:8px;">📅 برنامه شخصی شما در این دوره</div>
        <div id="spPersonalStrip" class="cal-grid"></div>
      </div>
    `;

    const refreshTargetList = () => {
      const myId = document.getElementById('spMyId').value;
      const dIdx = Number(document.getElementById('spDayIdx').value);
      const mySh = matrix[myId]?.[dIdx] || 'OFF';
      const tSel = document.getElementById('spTargetId');
      tSel.innerHTML = nurses
        .filter(n => n.id !== myId)
        .map(n => {
          const sh = matrix[n.id]?.[dIdx] || 'OFF';
          return `<option value="${n.id}">${n.name} — شیفت فعلی: ${SafetyValidator.SHIFT_META[sh].name}</option>`;
        }).join('');
      drawPersonalStrip(myId);
      runLiveSafetyCheck();
      return mySh;
    };

    const drawPersonalStrip = (myId) => {
      const wrap = document.getElementById('spPersonalStrip');
      let html = JalaliCal.weekDaysShort.map(w => `<div class="cal-head">${w}</div>`).join('');
      for (let pad = 0; pad < days[0].dow; pad++) html += `<div class="cal-cell empty"></div>`;
      for (const d of days) {
        const sc = matrix[myId]?.[d.idx] || 'OFF';
        html += `<div class="cal-cell ${d.isHoliday ? 'holiday' : ''}"><span class="d-num">${d.dayNum}</span><span class="sh-badge sh-${sc}" style="height:20px;font-size:10px;">${SafetyValidator.SHIFT_META[sc].short}</span></div>`;
      }
      wrap.innerHTML = html;
    };

    const runLiveSafetyCheck = () => {
      const myId = document.getElementById('spMyId').value;
      const toId = document.getElementById('spTargetId').value;
      const dIdx = Number(document.getElementById('spDayIdx').value);
      const box = document.getElementById('spSafetyPreview');

      if (!myId || !toId) return;
      if (matrix[myId][dIdx] === matrix[toId][dIdx]) {
        box.className = 'audit-box audit-err';
        box.innerHTML = '⚠️ شیفت شما و این همکار در این روز یکسان است.';
        return;
      }

      const testMx = {};
      for (const k in matrix) testMx[k] = [...matrix[k]];
      const tmp = testMx[myId][dIdx];
      testMx[myId][dIdx] = testMx[toId][dIdx];
      testMx[toId][dIdx] = tmp;

      const nA = nurses.find(n => n.id === myId);
      const nB = nurses.find(n => n.id === toId);
      const errs = [
        ...SafetyValidator.checkNurseDay(testMx, nA, dIdx, testMx[myId][dIdx], rules, days.length),
        ...SafetyValidator.checkNurseDay(testMx, nB, dIdx, testMx[toId][dIdx], rules, days.length)
      ];
      if (dIdx + 1 < days.length) {
        errs.push(...SafetyValidator.checkNurseDay(testMx, nA, dIdx + 1, testMx[myId][dIdx + 1], rules, days.length));
        errs.push(...SafetyValidator.checkNurseDay(testMx, nB, dIdx + 1, testMx[toId][dIdx + 1], rules, days.length));
      }
      const dObj = days[dIdx];
      ['M', 'E', 'N', 'L'].filter(c => shifts[c]?.enabled).forEach(sc => {
        const req = dObj.isHoliday ? shifts[sc].holidayCount : shifts[sc].normalCount;
        errs.push(...SafetyValidator.checkDaySkillMix(testMx, nurses, dIdx, sc, rules, req));
      });

      const uniq = [...new Set(errs)];
      if (uniq.length === 0) {
        box.className = 'audit-box audit-ok';
        box.innerHTML = `✅ <b>جابجایی کاملاً ایمن است:</b> تعویض (${SafetyValidator.SHIFT_META[matrix[myId][dIdx]].name} ⇄ ${SafetyValidator.SHIFT_META[matrix[toId][dIdx]].name}) هیچ قانون ایمنی بالینی را نقض نمی‌کند.`;
      } else {
        box.className = 'audit-box audit-err';
        box.innerHTML = `⚠️ <b>هشدار ایمنی (نیازمند بررسی سرپرستار):</b><br>• ${uniq.join('<br>• ')}`;
      }
    };

    document.getElementById('spMyId').onchange = refreshTargetList;
    document.getElementById('spDayIdx').onchange = refreshTargetList;
    document.getElementById('spTargetId').onchange = runLiveSafetyCheck;

    document.getElementById('spSubmitBtn').onclick = async () => {
      const myId = document.getElementById('spMyId').value;
      const toId = document.getElementById('spTargetId').value;
      const dIdx = Number(document.getElementById('spDayIdx').value);
      const sw = {
        id: 'SWP-' + Date.now().toString(36).toUpperCase(),
        fromId: myId,
        toId,
        dayIdx: dIdx,
        dayNum: days[dIdx].dayNum,
        reason: document.getElementById('spReason').value.trim(),
        at: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
      };

      const out = document.getElementById('spOutBox');
      out.style.display = 'block';

      if (payload._syncUrl) {
        try {
          const code = payload.invitePayload?.c || payload.c;
          const r = await fetch(payload._syncUrl.replace(/\/$/, '') + `/api/room/${encodeURIComponent(code)}/swap`, {
            method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sw)
          });
          if (!r.ok) throw new Error('err');
          out.innerHTML = `<div class="audit-box audit-ok" style="margin:0;">✅ درخواست تعویض شیفت مستقیماً به صندوق سرپرستار ارسال شد.</div>`;
          return;
        } catch (e) {}
      }

      const codeStr = 'SWAP:' + Codec.encode(sw);
      out.innerHTML = `
        <div class="audit-box audit-ok" style="margin:0;">
          <b>✅ کد درخواست تعویض شیفت ساخته شد:</b><br>
          این کد را برای سرپرستار ارسال کنید تا پس از تایید، جدول نهایی به‌صورت خودکار آپدیت شود:
          <textarea class="input" rows="2" readonly dir="ltr" style="margin:8px 0;font-size:11px;" id="spCodeOut">${codeStr}</textarea>
          <button type="button" class="btn btn-primary btn-sm btn-block" onclick="navigator.clipboard?.writeText(document.getElementById('spCodeOut').value); App.toast('کد جابجایی کپی شد ✅')">📋 کپی کد درخواست تعویض</button>
        </div>`;
    };

    refreshTargetList();
  }

  /* -----------------------------------------------------------------------
     ۵. تزریق پنل‌های فاز ۳ در رابط سرپرستار (گام ۳ و گام ۵)
     ----------------------------------------------------------------------- */
  function injectHeadNursePhase3UI() {
    // ۱. دکمه تنظیمات همگام‌سازی در هدر
    const headerActions = document.querySelector('.header-actions');
    if (headerActions) {
      const btn = document.createElement('button');
      btn.className = 'chip-btn';
      btn.id = 'syncModeBadgeBtn';
      btn.onclick = openSyncConfigModal;
      headerActions.prepend(btn);
      updateSyncBadge();
    }

    // ۲. کارت «لینک دعوت پرستاران و دریافت درخواست‌ها» در گام ۳
    const step3 = document.getElementById('step-3');
    if (step3) {
      const inviteCard = document.createElement('div');
      inviteCard.id = 'phase3InviteCard';
      inviteCard.className = 'card';
      step3.insertBefore(inviteCard, step3.firstChild);
    }

    // ۳. کارت «انتشار رسمی و مدیریت تعویض شیفت (Swap)» در گام ۵
    const step5 = document.getElementById('step-5');
    if (step5) {
      const swapCard = document.createElement('div');
      swapCard.id = 'phase3PublishSwapCard';
      swapCard.className = 'card';
      step5.appendChild(swapCard);
    }

    // ۴. مودال تنظیمات حالت همگام‌سازی (Zero-Server / Cloud Worker)
    const modal = document.createElement('div');
    modal.id = 'syncConfigModal';
    modal.className = 'modal-backdrop';
    modal.onclick = (e) => { if (e.target === modal) modal.classList.remove('open'); };
    modal.innerHTML = `
      <div class="modal-box">
        <div class="card-header">
          <div>
            <div class="card-title">🔗 تنظیمات لینک دعوت و همگام‌سازی تیمی</div>
            <div class="card-sub">در حالت بدون سرور بدون نیاز به دیتابیس کار می‌کند؛ در حالت ابری کاملاً خودکار است.</div>
          </div>
          <button class="icon-btn" onclick="document.getElementById('syncConfigModal').classList.remove('open')">✕</button>
        </div>
        <div class="field" style="margin-bottom:10px;">
          <label>حالت تبادل با پرستاران</label>
          <select id="syncCfgMode" onchange="Phase3Collab.toggleSyncFields()">
            <option value="zeroserver">⚡ بدون سرور (لینک فشرده + کد پاسخ برای تلگرام/ایتا)</option>
            <option value="cloud">☁️ سرور آنلاین (Cloudflare Worker + KV)</option>
          </select>
        </div>
        <div class="field" id="syncCfgUrlWrap" style="margin-bottom:10px; display:none;">
          <label>آدرس Cloudflare Worker همگام‌سازی</label>
          <input id="syncCfgUrl" class="input" dir="ltr" placeholder="https://shift-sync.yourname.workers.dev">
        </div>
        <div style="display:flex; gap:8px; margin-top:12px;">
          <button class="btn btn-primary" style="flex:1;" onclick="Phase3Collab.saveSyncCfg()">💾 ذخیره</button>
          <button class="btn btn-ghost" onclick="document.getElementById('syncConfigModal').classList.remove('open')">بستن</button>
        </div>
      </div>`;
    document.body.appendChild(modal);

    renderCollabCard();
    renderPublishAndSwapPanel();
  }

  function updateSyncBadge() {
    const btn = document.getElementById('syncModeBadgeBtn');
    if (!btn) return;
    btn.textContent = SyncConfig.mode === 'cloud' ? '☁️ تیمی آنلاین' : '🔗 لینک دعوت';
  }

  function openSyncConfigModal() {
    document.getElementById('syncCfgMode').value = SyncConfig.mode;
    document.getElementById('syncCfgUrl').value = SyncConfig.workerUrl || '';
    Phase3Collab.toggleSyncFields();
    document.getElementById('syncConfigModal').classList.add('open');
  }

  // رندر کارت دعوت و دریافت درخواست‌ها در گام ۳
  function renderCollabCard() {
    const card = document.getElementById('phase3InviteCard');
    if (!card) return;
    const code = ensureRoomCode();
    const submitted = App.state.submittedMembers || {};
    const subCount = Object.keys(submitted).length;
    const compMap = App.state.compensatoryPoints || {};
    const compHolders = App.state.nurses.filter(n => (compMap[n.id] || 0) > 0);

    card.innerHTML = `
      <div class="card-header">
        <div>
          <div class="card-title">🔗 جمع‌آوری تیمی درخواست‌ها (کد اتاق: <span style="color:var(--primary);">${code}</span>)</div>
          <div class="card-sub">لینک دعوت را در گروه بخش بفرستید تا هر پرستار از گوشی خودش آف‌ها و شرایطش را ثبت کند.</div>
        </div>
        <span class="mini-badge b-senior" style="background:var(--primary-dim);color:#6ee7b7;">تحویل‌شده: ${subCount} از ${App.state.nurses.length}</span>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:10px;">
        <button type="button" class="btn btn-primary btn-sm" onclick="Phase3Collab.copyInviteLink()">📋 کپی لینک دعوت پرستاران</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="Phase3Collab.openInvitePreview()">👁️ تست پرتال پرستار</button>
        ${SyncConfig.mode === 'cloud' ? `<button type="button" class="btn btn-accent btn-sm" onclick="Phase3Collab.syncCloudRequests()">☁️ دریافت آنلاین درخواست‌ها</button>` : ''}
      </div>

      <div style="display:flex; gap:8px; align-items:stretch; flex-wrap:wrap;">
        <input id="importMemberCodeInput" class="input" style="flex:1; min-width:200px;" dir="ltr" placeholder="کد پاسخ پرستار (شروع با REQ:...) را اینجا بچسبانید">
        <button type="button" class="btn btn-accent btn-sm" onclick="Phase3Collab.importMemberCode()">📥 وارد کردن درخواست</button>
      </div>

      ${compHolders.length ? `
        <div style="margin-top:10px; font-size:11.5px; color:#fcd34d; background:var(--warning-dim); padding:7px 10px; border-radius:10px;">
          🏅 <b>دارندگان اولویت جبرانی از قرعه‌کشی قبلی:</b>
          ${compHolders.map(n => `${n.name} (${compMap[n.id]}+)`).join(' • ')}
        </div>` : ''}
    `;
  }

  // ارتقای باکس تعارض گام ۳ با دکمه قرعه‌کشی شفاف + رسید کد رهگیری
  function renderEnhancedConflictAndLotteryBox() {
    const box = document.getElementById('conflictPreviewBox');
    if (!box) return;
    if (App.state.nurses.length === 0) {
      box.textContent = 'لیست پرستاران خالی است.';
      return;
    }

    const conflicts = TransparentLottery.getConflicts();
    const records = Object.values(App.state.lotteryRecords || {});
    let html = '';

    if (conflicts.length) {
      html += `
        <div class="audit-box audit-err" style="margin:0 0 10px 0;">
          <div style="font-weight:800; margin-bottom:8px;">⚠️ روزهای پرتقاضا (آماده قرعه‌کشی شفاف با کد رهگیری):</div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${conflicts.map(c => `
              <div style="background:rgba(11,17,32,0.55); border-radius:10px; padding:9px 10px; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
                <div>
                  <b>${c.day.dowFull} ${c.day.dayNum} ${JalaliCal.months[App.state.jMonth - 1]}:</b>
                  ${c.requesters.length} متقاضی آف الزامی • ظرفیت: ${c.capacity} نفر
                  <div style="font-size:11px; opacity:0.85;">متقاضیان: ${c.requesters.map(n => n.name).join('، ')}</div>
                </div>
                <button type="button" class="btn btn-accent btn-sm" onclick="Phase3Collab.runLottery(${c.day.dayNum})">🎲 قرعه‌کشی شفاف</button>
              </div>`).join('')}
          </div>
        </div>`;
    } else {
      html += `<div class="audit-box audit-ok" style="margin:0 0 10px 0;">✅ تمام روزهای پرتقاضا تراز هستند و هیچ تعارض ظرفیتی باقی نمانده است.</div>`;
    }

    if (records.length) {
      html += `
        <div style="margin-top:8px;">
          <div style="font-size:12px; font-weight:800; color:#6ee7b7; margin-bottom:6px;">🔖 رسید قرعه‌کشی‌های انجام‌شده (قابل استناد در گروه بخش):</div>
          <div style="display:flex; flex-direction:column; gap:8px;">
            ${records.map(r => `
              <div style="background:var(--surface-2); border:1px solid rgba(16,185,129,0.35); border-radius:12px; padding:10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">
                  <span style="font-weight:800; font-size:12.5px;">📅 ${r.dayLabel}</span>
                  <span class="mini-badge" style="background:var(--primary-dim);color:#6ee7b7;" dir="ltr">${r.trackingCode}</span>
                </div>
                <div style="font-size:11.5px; margin-bottom:4px;">✅ <b>برندگان آف:</b> ${r.winners.map(w => w.name).join('، ') || '—'}</div>
                <div style="font-size:11.5px; color:#fcd34d; margin-bottom:8px;">⏳ <b>ذخیره +۱ اولویت ماه بعد:</b> ${r.losers.map(l => l.name).join('، ') || '—'}</div>
                <button type="button" class="btn btn-ghost btn-sm" onclick="Phase3Collab.copyLotteryReceipt(${r.dayNum})">📋 کپی متن رسمی رسید برای گروه بخش</button>
              </div>`).join('')}
          </div>
        </div>`;
    }

    box.innerHTML = html;
  }

  // رندر کارت انتشار رسمی و صندوق تعویض شیفت (Swap) در گام ۵
  function renderPublishAndSwapPanel() {
    const card = document.getElementById('phase3PublishSwapCard');
    if (!card) return;
    const pub = App.state.publishedSchedule;
    const swaps = App.state.swapRequests || [];

    if (!pub) {
      card.innerHTML = `
        <div class="card-header">
          <div>
            <div class="card-title">📢 انتشار رسمی و فعال‌سازی تعویض شیفت (Swap)</div>
            <div class="card-sub">پس از نهایی کردن گزینه انتخابی در گام ۴، آن را منتشر کنید تا لینک مشاهده و درخواست جابجایی برای پرستاران فعال شود.</div>
          </div>
        </div>
        <button type="button" class="btn btn-accent btn-block" onclick="Phase3Collab.publishActiveSchedule()">🚀 انتشار رسمی برنامه انتخاب‌شده</button>
      `;
      return;
    }

    const days = App.getDays();
    const swapRows = swaps.length
      ? swaps.map(sw => {
          const nA = App.state.nurses.find(n => n.id === sw.fromId);
          const nB = App.state.nurses.find(n => n.id === sw.toId);
          if (!nA || !nB) return '';
          const shA = pub.matrix[nA.id]?.[sw.dayIdx] || 'OFF';
          const shB = pub.matrix[nB.id]?.[sw.dayIdx] || 'OFF';

          // ممیزی ایمنی زنده برای این درخواست Swap
          const errs = auditSwapOnPublished(pub.matrix, sw);
          const statusBadge = sw.status === 'APPROVED'
            ? `<span class="mini-badge" style="background:var(--primary-dim);color:#6ee7b7;">✅ تایید و اعمال شد</span>`
            : sw.status === 'REJECTED'
            ? `<span class="mini-badge" style="background:var(--danger-dim);color:#fca5a5;">✕ رد شد</span>`
            : `<span class="mini-badge" style="background:var(--warning-dim);color:#fcd34d;">⏳ در انتظار بررسی</span>`;

          return `
            <div style="background:var(--surface-2); border:1px solid var(--border); border-radius:12px; padding:10px; margin-bottom:8px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
                <span style="font-weight:800; font-size:13px;">🔄 ${nA.name} (${SafetyValidator.SHIFT_META[shA].name}) ⇄ ${nB.name} (${SafetyValidator.SHIFT_META[shB].name})</span>
                ${statusBadge}
              </div>
              <div style="font-size:11.5px; color:var(--text-muted); margin-bottom:6px;">
                📅 روز ${days[sw.dayIdx]?.dayNum || sw.dayNum} (${days[sw.dayIdx]?.dowFull || ''}) • توضیح: ${sw.reason}
              </div>
              ${sw.status === 'PENDING' ? `
                <div class="audit-box ${errs.length === 0 ? 'audit-ok' : 'audit-err'}" style="margin:6px 0; padding:7px 10px;">
                  ${errs.length === 0 ? '✅ ممیزی ایمنی بالینی سالم (بدون نقض قوانین)' : `⚠️ هشدار ایمنی: ${errs.join(' | ')}`}
                </div>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="btn btn-primary btn-sm" onclick="Phase3Collab.resolveSwap('${sw.id}','APPROVED')">✅ تایید و اعمال روی جدول</button>
                  <button type="button" class="btn btn-danger btn-sm" onclick="Phase3Collab.resolveSwap('${sw.id}','REJECTED')">✕ رد درخواست</button>
                </div>` : ''}
            </div>`;
        }).join('')
      : `<div style="font-size:12px; color:var(--text-muted); text-align:center; padding:12px;">هنوز درخواست تعویض شیفتی ثبت نشده است.</div>`;

    card.innerHTML = `
      <div class="card-header">
        <div>
          <div class="card-title">📢 برنامه منتشرشده (${pub.title})</div>
          <div class="card-sub">منتشرشده در ساعت ${pub.publishedAt} • لینک را در گروه بخش بگذارید تا پرستاران برنامه شخصی و درخواست Swap را ثبت کنند.</div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" onclick="Phase3Collab.publishActiveSchedule()">🔄 بروزرسانی نسخه منتشرشده</button>
      </div>

      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:12px;">
        <button type="button" class="btn btn-primary btn-sm" onclick="Phase3Collab.copyPublishedSwapLink()">📋 کپی لینک برنامه + تعویض شیفت</button>
        <button type="button" class="btn btn-ghost btn-sm" onclick="Phase3Collab.openSwapPreview()">👁️ تست پرتال تعویض شیفت</button>
        ${SyncConfig.mode === 'cloud' ? `<button type="button" class="btn btn-accent btn-sm" onclick="Phase3Collab.syncCloudSwaps()">☁️ دریافت درخواست‌های Swap</button>` : ''}
      </div>

      <div style="display:flex; gap:8px; margin-bottom:12px; flex-wrap:wrap;">
        <input id="importSwapCodeInput" class="input" style="flex:1; min-width:200px;" dir="ltr" placeholder="کد تعویض شیفت (شروع با SWAP:...) را اینجا بچسبانید">
        <button type="button" class="btn btn-accent btn-sm" onclick="Phase3Collab.importSwapCode()">📥 بررسی درخواست جابجایی</button>
      </div>

      <div style="font-size:12.5px; font-weight:800; margin-bottom:8px;">📬 صندوق درخواست‌های تعویض شیفت (${swaps.length})</div>
      <div>${swapRows}</div>
    `;
  }

  function auditSwapOnPublished(matrix, sw) {
    const days = App.getDays();
    const testMx = {};
    for (const k in matrix) testMx[k] = [...matrix[k]];
    const tmp = testMx[sw.fromId][sw.dayIdx];
    testMx[sw.fromId][sw.dayIdx] = testMx[sw.toId][sw.dayIdx];
    testMx[sw.toId][sw.dayIdx] = tmp;

    const nA = App.state.nurses.find(n => n.id === sw.fromId);
    const nB = App.state.nurses.find(n => n.id === sw.toId);
    const errs = [];
    if (nA) errs.push(...SafetyValidator.checkNurseDay(testMx, nA, sw.dayIdx, testMx[nA.id][sw.dayIdx], App.state.rules, days.length));
    if (nB) errs.push(...SafetyValidator.checkNurseDay(testMx, nB, sw.dayIdx, testMx[nB.id][sw.dayIdx], App.state.rules, days.length));
    if (sw.dayIdx + 1 < days.length) {
      if (nA) errs.push(...SafetyValidator.checkNurseDay(testMx, nA, sw.dayIdx + 1, testMx[nA.id][sw.dayIdx + 1], App.state.rules, days.length));
      if (nB) errs.push(...SafetyValidator.checkNurseDay(testMx, nB, sw.dayIdx + 1, testMx[nB.id][sw.dayIdx + 1], App.state.rules, days.length));
    }
    const dObj = days[sw.dayIdx];
    if (dObj) {
      ['M', 'E', 'N', 'L'].filter(c => App.state.shifts[c].enabled).forEach(sc => {
        const req = dObj.isHoliday ? App.state.shifts[sc].holidayCount : App.state.shifts[sc].normalCount;
        errs.push(...SafetyValidator.checkDaySkillMix(testMx, App.state.nurses, sw.dayIdx, sc, App.state.rules, req));
      });
    }
    return [...new Set(errs)];
  }

  /* -----------------------------------------------------------------------
     ۶. وصله تمیز روی متدهای فاز ۱ و ۲
     ----------------------------------------------------------------------- */
  function patchAppForPhase3() {
    if (!App.state.compensatoryPoints) App.state.compensatoryPoints = {};
    if (!App.state.lotteryRecords) App.state.lotteryRecords = {};
    if (!App.state.submittedMembers) App.state.submittedMembers = {};
    if (!App.state.swapRequests) App.state.swapRequests = [];

    App.renderConflictPreview = function () {
      renderEnhancedConflictAndLotteryBox();
    };

    const origRenderExport = App.renderExportPreview.bind(App);
    App.renderExportPreview = function () {
      origRenderExport();
      renderPublishAndSwapPanel();
    };

    const origRenderNurseList = App.renderNurseList.bind(App);
    App.renderNurseList = function () {
      origRenderNurseList();
      renderCollabCard();
    };

    // حفظ «امتیاز اولویت جبرانی» هنگام انتقال به ماه بعد (ولی پاکسازی قرعه‌کشی و انتشار ماه قبل)
    const origCopyNext = App.copyToNextMonth.bind(App);
    App.copyToNextMonth = function () {
      const preservedComp = { ...(App.state.compensatoryPoints || {}) };
      App.state.lotteryRecords = {};
      App.state.submittedMembers = {};
      App.state.publishedSchedule = null;
      App.state.swapRequests = [];
      App.state.inviteCode = Codec.randomRoomCode();
      origCopyNext();
      App.state.compensatoryPoints = preservedComp;
      App.saveState();
      renderCollabCard();
      renderPublishAndSwapPanel();
    };
  }

  /* -----------------------------------------------------------------------
     ۷. API عمومی فاز ۳
     ----------------------------------------------------------------------- */
  window.Phase3Collab = {
    toggleSyncFields() {
      const m = document.getElementById('syncCfgMode').value;
      document.getElementById('syncCfgUrlWrap').style.display = m === 'cloud' ? 'block' : 'none';
    },

    saveSyncCfg() {
      SyncConfig.mode = document.getElementById('syncCfgMode').value;
      SyncConfig.workerUrl = document.getElementById('syncCfgUrl').value.trim();
      CollabAPI.saveSyncConfig();
      updateSyncBadge();
      renderCollabCard();
      renderPublishAndSwapPanel();
      document.getElementById('syncConfigModal').classList.remove('open');
      App.toast('تنظیمات همگام‌سازی تیمی ذخیره شد ✅');
    },

    async copyInviteLink() {
      if (!App.state.nurses.length) return App.toast('ابتدا در گام ۲ لیست پرستاران بخش را وارد کنید.');
      if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
        try { await CollabAPI.pushRoomToCloud(); } catch (e) { App.toast('خطا در همگام‌سازی ابری؛ تنظیمات Worker را بررسی کنید.'); return; }
      }
      copyText(CollabAPI.buildInviteUrl(), 'لینک دعوت پرستاران کپی شد؛ در گروه بخش ارسال کنید ✅');
    },

    async openInvitePreview() {
      if (!App.state.nurses.length) return App.toast('ابتدا در گام ۲ پرستار اضافه کنید (یا «بخش نمونه» را بزنید).');
      if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
        try { await CollabAPI.pushRoomToCloud(); } catch (e) {}
      }
      window.open(CollabAPI.buildInviteUrl(), '_blank');
    },

    importMemberCode() {
      const inp = document.getElementById('importMemberCodeInput');
      const raw = inp.value.trim();
      if (!raw) return App.toast('کد پاسخ پرستار (REQ:...) را وارد کنید.');
      try {
        const cleaned = raw.replace(/^REQ:/i, '');
        const sub = Codec.decode(cleaned);
        if (importMemberSubmissionObj(sub, true)) {
          inp.value = '';
          App.populateReqNurseSelect();
          App.renderRequestCalendar();
          App.renderConflictPreview();
          renderCollabCard();
          App.saveState();
          const nName = App.state.nurses.find(n => n.id === sub.nid)?.name || 'پرستار';
          App.toast(`درخواست‌های «${nName}» با موفقیت وارد شد ✅`);
          if (sub.note) {
            // پر کردن خودکار باکس متن فارسی فاز ۲ در صورت وجود یادداشت
            const reqSel = document.getElementById('reqNurseSelect');
            if (reqSel) reqSel.value = sub.nid;
            const aiIn = document.getElementById('aiReqInput');
            if (aiIn) {
              aiIn.value = sub.note;
              App.toast(`یادداشت فارسی «${nName}» در باکس تحلیل هوشمند قرار گرفت.`);
            }
          }
        }
      } catch (e) {
        App.toast('کد واردشده معتبر نیست؛ مطمئن شوید کامل کپی شده است.');
      }
    },

    syncCloudRequests: () => CollabAPI.pullSubmissionsFromCloud().catch(e => App.toast(e.message)),
    syncCloudSwaps: () => CollabAPI.pullSwapsFromCloud().catch(e => App.toast(e.message)),

    runLottery: (dayNum) => TransparentLottery.runForDay(dayNum),

    copyLotteryReceipt(dayNum) {
      const rec = App.state.lotteryRecords?.[dayNum];
      if (!rec) return;
      copyText(TransparentLottery.buildReceiptText(rec), 'رسید رسمی قرعه‌کشی با کد رهگیری کپی شد ✅');
    },

    async publishActiveSchedule() {
      const variant = App.getActiveVariant();
      if (!variant) return App.toast('ابتدا در گام ۴ برنامه را تولید کنید.');

      const mxCopy = {};
      for (const k in variant.matrix) mxCopy[k] = [...variant.matrix[k]];

      App.state.publishedSchedule = {
        variantId: variant.variantId,
        title: variant.title,
        matrix: mxCopy,
        publishedAt: new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })
      };

      if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
        try { await CollabAPI.pushRoomToCloud(); } catch (e) { App.toast('ذخیره محلی انجام شد اما همگام‌سازی ابری ناموفق بود.'); }
      }

      App.saveState();
      renderPublishAndSwapPanel();
      App.toast('برنامه با موفقیت منتشر شد؛ لینک جابجایی فعال است 🚀');
    },

    copyPublishedSwapLink() {
      const url = CollabAPI.buildPublishedSwapUrl();
      if (!url) return App.toast('ابتدا برنامه را منتشر کنید.');
      copyText(url, 'لینک برنامه منتشرشده و درخواست تعویض شیفت کپی شد ✅');
    },

    openSwapPreview() {
      const url = CollabAPI.buildPublishedSwapUrl();
      if (!url) return App.toast('ابتدا برنامه را منتشر کنید.');
      window.open(url, '_blank');
    },

    importSwapCode() {
      const inp = document.getElementById('importSwapCodeInput');
      const raw = inp.value.trim();
      if (!raw) return App.toast('کد درخواست تعویض (SWAP:...) را وارد کنید.');
      try {
        const sw = Codec.decode(raw.replace(/^SWAP:/i, ''));
        if (importSwapRequestObj(sw, true)) {
          inp.value = '';
          App.saveState();
          renderPublishAndSwapPanel();
        }
      } catch (e) {
        App.toast('کد تعویض شیفت نامعتبر است.');
      }
    },

    async resolveSwap(swapId, newStatus) {
      const sw = (App.state.swapRequests || []).find(x => x.id === swapId);
      const pub = App.state.publishedSchedule;
      if (!sw || !pub) return;

      sw.status = newStatus;
      if (newStatus === 'APPROVED') {
        const tmp = pub.matrix[sw.fromId][sw.dayIdx];
        pub.matrix[sw.fromId][sw.dayIdx] = pub.matrix[sw.toId][sw.dayIdx];
        pub.matrix[sw.toId][sw.dayIdx] = tmp;

        // همگام‌سازی جدول فعال در گام ۴ و ۵ با تعویض جدید
        const activeVar = App.getActiveVariant();
        if (activeVar) {
          activeVar.matrix[sw.fromId][sw.dayIdx] = pub.matrix[sw.fromId][sw.dayIdx];
          activeVar.matrix[sw.toId][sw.dayIdx] = pub.matrix[sw.toId][sw.dayIdx];
          activeVar.metrics = ShiftSolver.computeMetrics(activeVar.matrix, App.state, App.getDays(), activeVar.openSlots);
          App.renderVariants();
          App.renderMatrix();
          App.renderExportPreview();
        }
        if (SyncConfig.mode === 'cloud' && SyncConfig.workerUrl) {
          try { await CollabAPI.pushRoomToCloud(); } catch (e) {}
        }
        App.toast('جابجایی شیفت تایید و روی جدول نهایی اعمال شد ✅');
      } else {
        App.toast('درخواست تعویض شیفت رد شد.');
      }

      App.saveState();
      renderPublishAndSwapPanel();
    }
  };

  /* -----------------------------------------------------------------------
     ۸. راه‌اندازی خودکار فاز ۳
     ----------------------------------------------------------------------- */
  window.addEventListener('DOMContentLoaded', async () => {
    CollabAPI.loadSyncConfig();
    const isPortal = await checkAndMountExternalPortal();
    if (!isPortal) {
      patchAppForPhase3();
      injectHeadNursePhase3UI();
      App.renderConflictPreview();
    }
  });
})();

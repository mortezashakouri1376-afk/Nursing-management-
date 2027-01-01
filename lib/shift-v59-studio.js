(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root && typeof root === 'object') {
    root.ShiftStudioPure = api.ShiftStudioPure;
    root.ShiftStudio = api.ShiftStudio;
    root.ShiftVoice = api.ShiftVoice;
  }
})(typeof window !== 'undefined' ? window : globalThis, function () {
  'use strict';

  const NIGHT_CODES = new Set(['N', 'DN', 'EN']);
  const COMBINED_CODES = new Set(['ED', 'DN', 'EN']);

  function hasNightComponent(code) {
    return NIGHT_CODES.has(String(code || 'OFF'));
  }

  function isCombinedCode(code) {
    return COMBINED_CODES.has(String(code || 'OFF'));
  }

  function shiftHoursFallback(code, shiftsCfg) {
    const c = String(code || 'OFF');
    if (c === 'OFF' || c === '') return 0;
    const m = Number(shiftsCfg?.M?.hours) || 7;
    const e = Number(shiftsCfg?.E?.hours) || 7;
    const n = Number(shiftsCfg?.N?.hours) || 13;
    const l = Number(shiftsCfg?.L?.hours) || 13;
    if (c === 'M') return m;
    if (c === 'E') return e;
    if (c === 'N') return n;
    if (c === 'L') return l;
    if (c === 'ED') return m + e;
    if (c === 'DN') return m + n;
    if (c === 'EN') return e + n;
    return 0;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function spreadOf(nums) {
    const arr = (nums || []).filter((v) => Number.isFinite(v));
    if (arr.length < 2) return 0;
    return Math.max(...arr) - Math.min(...arr);
  }

  function minMaxOf(nums) {
    const arr = (nums || []).filter((v) => Number.isFinite(v));
    if (!arr.length) return { min: 0, max: 0, spread: 0 };
    const min = Math.min(...arr);
    const max = Math.max(...arr);
    return { min, max, spread: max - min };
  }

  /* =========================================================================
   * Pure Logic Module (Unit-Testable via node:test)
   * ========================================================================= */
  const ShiftStudioPure = {
    computePureOff(row) {
      const r = Array.isArray(row) ? row : [];
      let count = 0;
      for (let i = 0; i < r.length; i++) {
        const cur = r[i] || 'OFF';
        if (cur !== 'OFF') continue;
        const prev = i > 0 ? (r[i - 1] || 'OFF') : 'OFF';
        if (hasNightComponent(prev)) continue;
        count++;
      }
      return count;
    },

    computeFairnessRows(state, variant, days) {
      const nurses = Array.isArray(state?.nurses) ? state.nurses : [];
      const dayList = Array.isArray(days) ? days : [];
      const matrix = variant?.matrix || {};
      const statsMap = variant?.metrics?.nurseStats || {};
      const leavesMap = state?.leaves || {};
      const wo = state?.wardOptions || {};
      const rows = nurses.map((n) => {
        const row = matrix[n.id] || dayList.map(() => 'OFF');
        const st = statsMap[n.id] || {};
        const excludedClinic = Boolean(wo.clinicManualOnly && n.flags?.clinicNurse);
        let nights = 0;
        let holidays = 0;
        let fridays = 0;
        let combined = 0;
        let calcHours = 0;
        for (let i = 0; i < dayList.length; i++) {
          const d = dayList[i];
          const sc = row[i] || 'OFF';
          if (hasNightComponent(sc)) nights++;
          if (isCombinedCode(sc)) combined++;
          if (sc !== 'OFF') {
            calcHours += shiftHoursFallback(sc, state?.shifts);
            if (d?.isHoliday) holidays++;
            if (d?.isFriday || d?.dow === 6 || d?.dowIdx === 6 || d?.dowShort === 'ج' || d?.dowShort === 'جم') fridays++;
          }
        }
        const pureOff = Number.isFinite(st.pureOffCount)
          ? st.pureOffCount
          : (Number.isFinite(st.pureOff) ? st.pureOff : this.computePureOff(row));
        const totalOff = Number.isFinite(st.offCount)
          ? st.offCount
          : row.filter((s) => (s || 'OFF') === 'OFF').length;
        const hours = Number.isFinite(st.hours) ? st.hours : calcHours;
        const targetHours = Number.isFinite(st.targetHours)
          ? st.targetHours
          : (Number(n.targetHours) || 135);
        const overtime = Number.isFinite(st.overtime) ? st.overtime : Math.max(0, hours - targetHours);
        const maxOT = Number.isFinite(Number(n.maxOvertime)) ? Number(n.maxOvertime) : 120;
        const nLeaves = leavesMap[n.id] || {};
        const leaves = Object.keys(nLeaves).length;
        return {
          id: n.id,
          name: n.name || n.id,
          tier: n.tier || 'regular',
          habitGroup: Number(n.habitGroup) || 0,
          canSupervise: Boolean(n.canSupervise),
          clinicManual: excludedClinic,
          pureOff,
          totalOff,
          nights,
          holidays,
          fridays,
          hours,
          targetHours,
          overtime,
          maxOT,
          combined,
          leaves,
          overCap: Boolean(st.overCap || overtime > maxOT + 0.01)
        };
      });

      const active = rows.filter((r) => !r.clinicManual || r.hours > 0);
      const sups = active.filter((r) => r.canSupervise && r.tier !== 'head' && r.tier !== 'staff');
      const g5 = active.filter((r) => {
        const src = nurses.find((n) => n.id === r.id);
        return r.habitGroup === 5 && !src?.strictOnlyCombinedEN;
      });
      const seniors = active.filter((r) => r.tier === 'senior');
      const regulars = active.filter((r) => r.tier === 'regular');
      const novices = active.filter((r) => r.tier === 'novice');

      const spreadByGroup = {
        allPureOff: minMaxOf(active.map((r) => r.pureOff)),
        supervisorsPureOff: minMaxOf(sups.map((r) => r.pureOff)),
        group5PureOff: minMaxOf(g5.map((r) => r.pureOff)),
        seniorPureOff: minMaxOf(seniors.map((r) => r.pureOff)),
        regularPureOff: minMaxOf(regulars.map((r) => r.pureOff)),
        novicePureOff: minMaxOf(novices.map((r) => r.pureOff)),
        nightSpread: spreadOf(active.filter((r) => r.tier !== 'head' && r.tier !== 'staff' && r.nights > 0).map((r) => r.nights)),
        holidaySpread: spreadOf(active.map((r) => r.holidays))
      };

      return { rows, spreadByGroup };
    },

    computeWeekCopyPlan(matrix, locks, requests, nurseId, srcStartIdx, targetStartIdxs, totalDays, days) {
      const row = Array.isArray(matrix?.[nurseId]) ? matrix[nurseId] : [];
      const nLocks = locks?.[nurseId] || {};
      const nReqs = requests?.[nurseId] || {};
      const targets = Array.isArray(targetStartIdxs) ? targetStartIdxs : [];
      const dayList = Array.isArray(days) ? days : [];
      const ops = [];
      let skipped = 0;

      for (const startIdx of targets) {
        for (let offset = 0; offset < 7; offset++) {
          const dstIdx = startIdx + offset;
          const srcIdx = srcStartIdx + offset;
          if (dstIdx < 0 || dstIdx >= totalDays || srcIdx < 0 || srcIdx >= totalDays) continue;
          const dayNum = dayList[dstIdx]?.dayNum ?? (dstIdx + 1);
          if (nLocks[dayNum]) {
            skipped++;
            continue;
          }
          if (nReqs[dayNum] === 'OFF_MANDATORY') {
            skipped++;
            continue;
          }
          const nextShift = row[srcIdx] || 'OFF';
          const curShift = row[dstIdx] || 'OFF';
          if (nextShift !== curShift) {
            ops.push({ nurseId, dayIdx: dstIdx, dayNum, from: curShift, to: nextShift });
          }
        }
      }
      return { ops, applied: ops.length, skipped };
    },

    computeCarryoverSnapshot(state, variant, days) {
      const nurses = Array.isArray(state?.nurses) ? state.nurses : [];
      const dayList = Array.isArray(days) ? days : [];
      const matrix = variant?.matrix || {};
      const leavesMap = state?.leaves || {};
      const defaultAnnualQuota = Number(state?.rules?.annualLeaveQuota) || 30;
      const existingCredits = state?.carryoverCredits || {};
      const tailLen = Math.min(3, dayList.length);
      const nursesSnap = {};

      for (const n of nurses) {
        const row = matrix[n.id] || [];
        const trailingDays = [];
        for (let i = Math.max(0, dayList.length - tailLen); i < dayList.length; i++) {
          trailingDays.push(row[i] || 'OFF');
        }
        const lastShift = dayList.length ? (row[dayList.length - 1] || 'OFF') : 'OFF';
        let nights = 0;
        let holidays = 0;
        for (let i = 0; i < dayList.length; i++) {
          const sc = row[i] || 'OFF';
          if (hasNightComponent(sc)) nights++;
          if (sc !== 'OFF' && dayList[i]?.isHoliday) holidays++;
        }
        const nLeaves = leavesMap[n.id] || {};
        const usedAnnual = Object.values(nLeaves).filter((v) => v === 'LEAVE_ANNUAL').length;
        const prevBalance = Number.isFinite(existingCredits[n.id]?.remainingAnnualLeave)
          ? existingCredits[n.id].remainingAnnualLeave
          : defaultAnnualQuota;
        nursesSnap[n.id] = {
          name: n.name || n.id,
          trailingDays,
          lastDayHasNight: hasNightComponent(lastShift),
          cumulativeNights: (Number(existingCredits[n.id]?.cumulativeNights) || 0) + nights,
          cumulativeHolidays: (Number(existingCredits[n.id]?.cumulativeHolidays) || 0) + holidays,
          usedAnnualThisMonth: usedAnnual,
          remainingAnnualLeave: Math.max(0, prevBalance - usedAnnual)
        };
      }

      return {
        savedAt: new Date().toISOString(),
        wardName: state?.wardName || 'بخش پرستاری',
        jYear: Number(state?.jYear) || 1405,
        jMonth: Number(state?.jMonth) || 1,
        nurseCount: nurses.length,
        nurses: nursesSnap
      };
    },

    applyCarryoverToMonth(state, snapshot, days) {
      const next = state || {};
      if (!next.requests) next.requests = {};
      if (!next.carryoverCredits) next.carryoverCredits = {};
      const dayList = Array.isArray(days) ? days : [];
      const day1Num = dayList[0]?.dayNum ?? 1;
      const snapNurses = snapshot?.nurses || {};
      const appliedRestIds = [];
      let creditCount = 0;

      for (const n of (next.nurses || [])) {
        const sn = snapNurses[n.id];
        if (!sn) continue;
        next.carryoverCredits[n.id] = {
          trailingDays: Array.isArray(sn.trailingDays) ? sn.trailingDays.slice(-3) : [],
          lastDayHasNight: Boolean(sn.lastDayHasNight),
          cumulativeNights: Number(sn.cumulativeNights) || 0,
          cumulativeHolidays: Number(sn.cumulativeHolidays) || 0,
          remainingAnnualLeave: Number.isFinite(sn.remainingAnnualLeave) ? sn.remainingAnnualLeave : 30
        };
        creditCount++;
        if (sn.lastDayHasNight) {
          if (!next.requests[n.id]) next.requests[n.id] = {};
          next.requests[n.id][day1Num] = 'OFF_MANDATORY';
          appliedRestIds.push(n.id);
        }
      }
      return { appliedRestIds, creditCount };
    },

    computeDayRequestConflicts(state, days) {
      const nurses = Array.isArray(state?.nurses) ? state.nurses : [];
      const dayList = Array.isArray(days) ? days : [];
      const reqs = state?.requests || {};
      const leaves = state?.leaves || {};
      const shifts = state?.shifts || {};
      const wo = state?.wardOptions || {};
      const activeNurses = nurses.filter((n) => !(wo.clinicManualOnly && n.flags?.clinicNurse));

      return dayList.map((d) => {
        const dayNum = d.dayNum;
        let offCount = 0;
        let leaveCount = 0;
        for (const n of activeNurses) {
          const lv = leaves[n.id]?.[dayNum];
          const rq = reqs[n.id]?.[dayNum];
          if (lv) {
            leaveCount++;
            offCount++;
          } else if (rq === 'OFF_MANDATORY') {
            offCount++;
          }
        }
        const mReq = d.isHoliday ? (Number(shifts.M?.holidayCount) || 2) : (Number(shifts.M?.normalCount) || 3);
        const eReq = d.isHoliday ? (Number(shifts.E?.holidayCount) || 2) : (Number(shifts.E?.normalCount) || 2);
        const nReq = d.isHoliday ? (Number(shifts.N?.holidayCount) || 2) : (Number(shifts.N?.normalCount) || 2);
        const required = mReq + eReq + nReq;
        const available = Math.max(0, activeNurses.length - offCount);
        return {
          dayNum,
          offCount,
          leaveCount,
          available,
          required,
          conflict: available < required
        };
      });
    },

    isSwapPairAllowedByFirewall(nA, nB) {
      if (!nA || !nB) return false;
      const isSupA = nA.tier === 'head' || nA.tier === 'staff';
      const isSupB = nB.tier === 'head' || nB.tier === 'staff';
      if (isSupA !== isSupB) return false;
      return true;
    }
  };

  /* =========================================================================
   * Storage Keys & Constants
   * ========================================================================= */
  const CARRYOVER_KEY = 'nursing_shift_carryover_v1';
  const TEMPLATES_KEY = 'nursing_shift_templates_v1';

  const BRUSH_META = [
    { key: 'OFF_MANDATORY', label: 'آف الزامی', short: 'آف!', cls: 'st-bc-OFF_MANDATORY' },
    { key: 'OFF_PREFERRED', label: 'آف ترجیحی', short: 'آف', cls: 'st-bc-OFF_PREFERRED' },
    { key: 'OFF_SUGGESTED', label: 'آف پیشنهادی', short: 'پش', cls: 'st-bc-OFF_SUGGESTED' },
    { key: 'LEAVE_ANNUAL', label: 'استحقاقی', short: 'م', cls: 'st-bc-LEAVE_ANNUAL' },
    { key: 'LEAVE_SICK', label: 'استعلاجی', short: 'س', cls: 'st-bc-LEAVE_SICK' },
    { key: 'LEAVE_EMERGENCY', label: 'اضطراری', short: 'ض', cls: 'st-bc-LEAVE_EMERGENCY' },
    { key: 'LEAVE_MISSION', label: 'مأموریت', short: 'أ', cls: 'st-bc-LEAVE_MISSION' },
    { key: 'LOCK_M', label: 'قفل صبح', short: 'ص*', cls: 'st-bc-LOCK' },
    { key: 'LOCK_E', label: 'قفل عصر', short: 'ع*', cls: 'st-bc-LOCK' },
    { key: 'LOCK_N', label: 'قفل شب', short: 'ش*', cls: 'st-bc-LOCK' },
    { key: 'LOCK_EN', label: 'قفل EN', short: 'EN*', cls: 'st-bc-LOCK' },
    { key: 'LOCK_L', label: 'قفل لانگ', short: 'L*', cls: 'st-bc-LOCK' },
    { key: 'CLEAR', label: 'پاک‌کن', short: '', cls: '' }
  ];

  const BRUSH_MAP = Object.fromEntries(BRUSH_META.map((b) => [b.key, b]));

  const TIER_LABEL = {
    head: 'سرپرستار',
    staff: 'استف / مسئول',
    senior: 'ارشد',
    regular: 'عادی',
    novice: 'طرحی'
  };

  /* =========================================================================
   * Helpers
   * ========================================================================= */
  function readJson(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch (_) {
      return fallback;
    }
  }

  function writeJson(key, val) {
    try {
      localStorage.setItem(key, JSON.stringify(val));
      return true;
    } catch (_) {
      return false;
    }
  }

  function getApp() {
    return (typeof window !== 'undefined' && window.App) ? window.App : null;
  }

  function fmtNum(n, digits = 0) {
    const v = Number(n);
    if (!Number.isFinite(v)) return '0';
    return digits > 0 ? v.toFixed(digits) : String(Math.round(v));
  }

  function monthNameFa(m) {
    const months = (typeof window !== 'undefined' && window.JalaliCal?.months) || [
      'فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور',
      'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'
    ];
    return months[(Number(m) || 1) - 1] || '';
  }

  function ensureLeavesObj(state) {
    if (!state.leaves || typeof state.leaves !== 'object') state.leaves = {};
    return state.leaves;
  }

  function getBrushKeyForCell(state, nurseId, dayNum) {
    const lv = state.leaves?.[nurseId]?.[dayNum];
    if (lv) return lv;
    const lk = state.locks?.[nurseId]?.[dayNum];
    if (lk) return `LOCK_${lk}`;
    const rq = state.requests?.[nurseId]?.[dayNum];
    if (rq) return rq;
    return '';
  }

  function applyBrushToCell(state, nurseId, dayNum, brushKey) {
    if (!state.requests) state.requests = {};
    if (!state.locks) state.locks = {};
    const leaves = ensureLeavesObj(state);
    if (!state.requests[nurseId]) state.requests[nurseId] = {};
    if (!state.locks[nurseId]) state.locks[nurseId] = {};
    if (!leaves[nurseId]) leaves[nurseId] = {};

    delete state.requests[nurseId][dayNum];
    delete state.locks[nurseId][dayNum];
    delete leaves[nurseId][dayNum];

    if (!brushKey || brushKey === 'CLEAR') return;
    if (brushKey.startsWith('LEAVE_')) {
      leaves[nurseId][dayNum] = brushKey;
      state.requests[nurseId][dayNum] = 'OFF_MANDATORY';
      return;
    }
    if (brushKey.startsWith('LOCK_')) {
      state.locks[nurseId][dayNum] = brushKey.slice(5);
      return;
    }
    state.requests[nurseId][dayNum] = brushKey;
  }

  /* =========================================================================
   * Dual-Mode Persian Voice Controller (Dictation AI + Live Voice WS)
   * ========================================================================= */
  const LIVE_SHIFT_ALIASES = {
    'آف': 'OFF', 'اف': 'OFF', 'استراحت': 'OFF', 'off': 'OFF', 'OFF': 'OFF',
    'صبح': 'M', 'm': 'M', 'M': 'M',
    'عصر': 'E', 'e': 'E', 'E': 'E',
    'شب': 'N', 'n': 'N', 'N': 'N',
    'لانگ': 'L', 'l': 'L', 'L': 'L',
    'صبح و عصر': 'ED', 'ed': 'ED', 'ED': 'ED',
    'صبح و شب': 'DN', 'dn': 'DN', 'DN': 'DN',
    'عصر و شب': 'EN', 'en': 'EN', 'EN': 'EN', 'شام': 'EN',
    'تمام وقت': 'DEN', 'den': 'DEN', 'DEN': 'DEN'
  };

  const VOICE_HISTORY_KEY = 'st_voice_history_v1';
  const VOICE_HISTORY_MAX = 30;

  const LIVE_SHIFT_LABELS = {
    OFF: 'آف', M: 'صبح', E: 'عصر', N: 'شب', L: 'لانگ',
    ED: 'صبح+عصر', DN: 'صبح+شب', EN: 'عصر+شب', DEN: 'سه‌شیفت'
  };

  const RULE_LABELS_FA = {
    wardName: 'نام بخش',
    restAfterNight: 'استراحت پساشب',
    maxConsecNights: 'سقف شب متوالی',
    maxConsecWork: 'سقف کار متوالی',
    maxConsecOff: 'سقف آف متوالی',
    minSenior: 'حداقل ارشد/مسئول',
    maxNovice: 'حداکثر طرحی/تازه‌کار',
    workloadPolicy: 'سیاست بارکاری',
    allowOpenSlot: 'مجاز بودن کسری نیرو',
    allowED: 'شیفت ترکیبی صبح+عصر (ED)',
    allowDN: 'شیفت ترکیبی صبح+شب (DN)',
    allowEN: 'شیفت ترکیبی عصر+شب (EN)',
    combinedRequireApproval: 'نیاز به تأیید شیفت ترکیبی',
    forbidEveningToMorning: 'ممنوعیت عصر به صبح',
    requireShiftSupervisor: 'الزام مسئول شیفت',
    restrictCombinedToGroup5: 'محدودیت ترکیبی به گروه ۵',
    annualLeaveQuota: 'سهمیه مرخصی سالانه'
  };

  const TIER_LABELS_FA = {
    head: 'سرپرستار',
    staff: 'استف',
    senior: 'ارشد',
    regular: 'رسمی/عادی',
    tarhi: 'طرحی',
    novice: 'تازه‌کار'
  };

  const REST_MODE_FA = {
    no_day_after: 'ممنوعیت صبح/عصر',
    strict_off: 'آف کامل',
    none: 'آزاد'
  };

  const BRUSH_LABELS_FA = {
    OFF_MANDATORY: 'آف الزامی',
    OFF_PREFERRED: 'آف ترجیحی',
    LEAVE: 'مرخصی استحقاقی',
    LEAVE_ANNUAL: 'مرخصی استحقاقی',
    LOCK_M: 'قفل صبح',
    LOCK_E: 'قفل عصر',
    LOCK_N: 'قفل شب',
    LOCK_EN: 'قفل عصر+شب',
    LOCK_ED: 'قفل صبح+عصر',
    LOCK_DN: 'قفل صبح+شب',
    LOCK_L: 'قفل لانگ',
    CLEAR: 'پاک‌سازی'
  };

  function formatFaNow() {
    try {
      return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
    } catch (_) {
      return new Date().toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function cloneDeep(obj) {
    try { return JSON.parse(JSON.stringify(obj)); } catch (_) { return obj; }
  }

  const ShiftVoice = {
    mode: 'dictate', // 'dictate' | 'live' | 'history'
    isOpen: false,
    mediaRecorder: null,
    mediaStream: null,
    audioChunks: [],
    isRecording: false,
    isTranscribing: false,
    isBuildingPreview: false,
    webRec: null,
    draftTranscript: '',
    liveTextDraft: '',
    statusText: 'آماده ضبط دستور فارسی',
    errorText: '',
    needsAuth: false,
    authBusy: false,
    lastAudioBlob: null,
    lastProposal: null,
    pendingPlan: null,
    pendingPlanBusy: false,
    showScenarioDiff: false,
    lastAppliedInfo: null,
    _thinkingTimer: null,
    _structuralUndoStack: [],
    // History & memory state (device-local)
    historyQuery: '',
    expandedHistoryId: '',
    confirmClearHistoryFlag: false,
    activeSessionId: '',
    memoryDismissedForSession: false,
    selectedMemorySessionId: '',
    // Live WS & auto-reconnect state
    ws: null,
    liveActive: false,
    liveStatus: 'آماده شروع گفت‌وگوی زنده',
    liveLogs: [],
    inputCtx: null,
    inputSrc: null,
    inputProc: null,
    inputStream: null,
    outputCtx: null,
    nextStartTime: 0,
    activeSources: [],
    pendingToolCall: null,
    userRequestedStop: false,
    reconnecting: false,
    reconnectAttempts: 0,
    maxReconnectAttempts: 4,
    _reconnectTimer: null,
    _heartbeatTimer: null,
    _stableConnTimer: null,
    _lastDisconnectReason: '',
    _visibilityBound: false,
    resumeHandle: '',
    _lastActionsInSession: [],

    ensureSheet() {
      let backdrop = document.getElementById('stVoiceBackdrop');
      if (backdrop) return backdrop;
      backdrop = document.createElement('div');
      backdrop.id = 'stVoiceBackdrop';
      backdrop.className = 'st-voice-sheet-backdrop';
      backdrop.setAttribute('role', 'dialog');
      backdrop.setAttribute('aria-modal', 'true');
      backdrop.setAttribute('aria-label', 'دستور صوتی سرپرستار');
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) this.close();
      });
      backdrop.innerHTML = `<div class="st-voice-sheet" id="stVoiceSheetBody"></div>`;
      document.body.appendChild(backdrop);
      this.bindVisibilityRecovery();
      return backdrop;
    },

    bindVisibilityRecovery() {
      if (this._visibilityBound || typeof document === 'undefined') return;
      this._visibilityBound = true;
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible' && this.liveActive) {
          if (this.outputCtx && this.outputCtx.state === 'suspended') {
            this.outputCtx.resume().catch(() => {});
          }
          if (this.inputCtx && this.inputCtx.state === 'suspended') {
            this.inputCtx.resume().catch(() => {});
          }
          if (!this.ws || this.ws.readyState === WebSocket.CLOSED) {
            if (!this.userRequestedStop && !this.reconnecting) {
              this.scheduleReconnect('بازگشت به صفحه');
            }
          }
        }
      });
    },

    // ---------------- Device-Local History & Memory ----------------
    loadHistory() {
      const list = readJson(VOICE_HISTORY_KEY, []);
      return Array.isArray(list) ? list : [];
    },

    saveHistory(list) {
      const trimmed = (Array.isArray(list) ? list : []).slice(0, VOICE_HISTORY_MAX);
      writeJson(VOICE_HISTORY_KEY, trimmed);
    },

    buildSessionTitle(messages, actions) {
      const firstUser = (messages || []).find((m) => m.role === 'user' && String(m.text || '').trim());
      if (firstUser) {
        const clean = String(firstUser.text).trim().replace(/\s+/g, ' ');
        return clean.length > 46 ? `${clean.slice(0, 45)}…` : clean;
      }
      if (actions && actions.length) {
        const firstAct = String(actions[0] || '').trim();
        return firstAct.length > 46 ? `${firstAct.slice(0, 45)}…` : firstAct;
      }
      return 'مکالمه صوتی سرپرستار';
    },

    buildSessionSummary(messages, actions) {
      const parts = [];
      if (actions && actions.length) {
        parts.push(`اقدامات انجام‌شده: ${actions.slice(-4).join('؛ ')}`);
      }
      const tail = (messages || []).slice(-4).map((m) => `${m.role === 'user' ? 'سرپرستار' : 'دستیار'}: ${String(m.text || '').slice(0, 120)}`);
      if (tail.length) parts.push(tail.join(' | '));
      return parts.join('\n').slice(0, 900);
    },

    ensureActiveSession() {
      if (!this.activeSessionId) {
        this.activeSessionId = `vs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        this._lastActionsInSession = [];
      }
      return this.activeSessionId;
    },

    persistActiveSession() {
      if (!this.liveLogs.length && !this._lastActionsInSession.length) return;
      const id = this.ensureActiveSession();
      const list = this.loadHistory();
      const now = Date.now();
      const idx = list.findIndex((s) => s.id === id);
      const messages = this.liveLogs.slice(-60).map((m) => ({
        role: m.role === 'user' ? 'user' : 'ai',
        text: String(m.text || '').slice(0, 500)
      }));
      const actionsApplied = this._lastActionsInSession.slice(-20);
      const rec = {
        id,
        startedAt: idx >= 0 ? (list[idx].startedAt || now) : now,
        updatedAt: now,
        dateLabelFa: idx >= 0 ? (list[idx].dateLabelFa || formatFaNow()) : formatFaNow(),
        title: this.buildSessionTitle(messages, actionsApplied),
        messages,
        actionsApplied,
        summaryFa: this.buildSessionSummary(messages, actionsApplied)
      };
      if (idx >= 0) list.splice(idx, 1);
      list.unshift(rec);
      this.saveHistory(list);
    },

    recordAppliedAction(label) {
      const clean = String(label || '').trim();
      if (!clean) return;
      this.ensureActiveSession();
      this._lastActionsInSession.push(clean);
      if (this._lastActionsInSession.length > 20) this._lastActionsInSession = this._lastActionsInSession.slice(-20);
      this.persistActiveSession();
    },

    getMemoryCandidate() {
      const list = this.loadHistory();
      if (!list.length) return null;
      if (this.selectedMemorySessionId) {
        const found = list.find((s) => s.id === this.selectedMemorySessionId);
        if (found) return found;
      }
      const other = list.find((s) => s.id !== this.activeSessionId && ((s.messages && s.messages.length) || (s.actionsApplied && s.actionsApplied.length)));
      return other || null;
    },

    getLastSessionMemory() {
      if (this.memoryDismissedForSession) return '';
      const s = this.getMemoryCandidate();
      if (!s) return '';
      return `تاریخ: ${s.dateLabelFa || ''} | عنوان: ${s.title || ''}\n${s.summaryFa || ''}`.trim().slice(0, 1400);
    },

    dismissMemoryBanner() {
      this.memoryDismissedForSession = true;
      this.selectedMemorySessionId = '';
      this.render();
    },

    startFreshConversation() {
      this.persistActiveSession();
      this.liveLogs = [];
      this.activeSessionId = `vs_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      this._lastActionsInSession = [];
      this.resumeHandle = '';
      this.lastAppliedInfo = null;
      this.pendingPlan = null;
      this.lastProposal = null;
      this.memoryDismissedForSession = true;
      this.selectedMemorySessionId = '';
      this.render();
    },

    toggleExpandHistory(id) {
      this.expandedHistoryId = this.expandedHistoryId === id ? '' : id;
      this.render();
    },

    continueFromHistorySession(id) {
      const list = this.loadHistory();
      const s = list.find((x) => x.id === id);
      if (!s) return;
      this.selectedMemorySessionId = s.id;
      this.memoryDismissedForSession = false;
      this.liveLogs = (s.messages || []).slice(-16).map((m) => ({
        role: m.role === 'user' ? 'user' : 'ai',
        text: m.text,
        locked: true
      }));
      this.activeSessionId = s.id;
      this._lastActionsInSession = (s.actionsApplied || []).slice();
      this.mode = 'live';
      this.resumeHandle = '';
      this.render();
    },

    deleteHistorySession(id) {
      const list = this.loadHistory().filter((x) => x.id !== id);
      this.saveHistory(list);
      if (this.expandedHistoryId === id) this.expandedHistoryId = '';
      if (this.selectedMemorySessionId === id) this.selectedMemorySessionId = '';
      if (this.activeSessionId === id) this.activeSessionId = '';
      this.render();
    },

    requestClearHistory() {
      this.confirmClearHistoryFlag = true;
      this.render();
    },

    cancelClearHistory() {
      this.confirmClearHistoryFlag = false;
      this.render();
    },

    clearAllHistory() {
      this.saveHistory([]);
      this.confirmClearHistoryFlag = false;
      this.expandedHistoryId = '';
      this.selectedMemorySessionId = '';
      this.render();
    },

    open(mode = 'dictate') {
      this.mode = (mode === 'live' || mode === 'history') ? mode : 'dictate';
      this.errorText = '';
      this.confirmClearHistoryFlag = false;
      this.isOpen = true;
      const backdrop = this.ensureSheet();
      backdrop.classList.add('open');
      this.render();
    },

    close() {
      this.persistActiveSession();
      this.stopDictation(true);
      this.stopLive(false, true);
      this.isOpen = false;
      const backdrop = document.getElementById('stVoiceBackdrop');
      if (backdrop) backdrop.classList.remove('open');
    },

    setMode(mode) {
      if (mode === this.mode) return;
      if (this.mode === 'live' && mode !== 'live') {
        this.persistActiveSession();
        this.stopLive(false, true);
      }
      if (this.mode === 'dictate' && mode !== 'dictate') {
        this.stopDictation(true);
      }
      this.errorText = '';
      this.confirmClearHistoryFlag = false;
      this.mode = (mode === 'live' || mode === 'history') ? mode : 'dictate';
      this.render();
    },

    async getAuthToken() {
      try {
        if (typeof window !== 'undefined' && window.ShiftAuth?.getToken) {
          return (await window.ShiftAuth.getToken(false)) || '';
        }
      } catch (_) {}
      return '';
    },

    resolveNurseId(idOrName, appOverride = null) {
      const app = appOverride || getApp();
      const nurses = app?.state?.nurses || [];
      const raw = String(idOrName || '').trim();
      if (!raw || !nurses.length) return '';
      const exactId = nurses.find((n) => n.id === raw);
      if (exactId) return exactId.id;
      const norm = (s) => String(s || '').replace(/[\u200c\s]+/g, ' ').replace(/ي/g, 'ی').replace(/ك/g, 'ک').trim().toLowerCase();
      const q = norm(raw);
      const exactName = nurses.find((n) => norm(n.name) === q);
      if (exactName) return exactName.id;
      const partial = nurses.find((n) => norm(n.name).includes(q) || q.includes(norm(n.name)));
      if (partial) return partial.id;
      const tokens = q.split(' ').filter((t) => t.length >= 2);
      if (tokens.length) {
        const byTok = nurses.find((n) => tokens.some((t) => norm(n.name).includes(t)));
        if (byTok) return byTok.id;
      }
      return '';
    },

    normalizeShiftCode(val) {
      const raw = String(val || '').trim();
      if (!raw) return '';
      if (LIVE_SHIFT_ALIASES[raw]) return LIVE_SHIFT_ALIASES[raw];
      const upper = raw.toUpperCase();
      return LIVE_SHIFT_ALIASES[upper] || upper;
    },

    normalizeShiftAction(raw, appOverride = null) {
      const app = appOverride || getApp();
      if (!raw || typeof raw !== 'object') return null;
      const type = String(raw.type || '').trim();
      if (!type) return null;
      const act = {
        type,
        scope: String(raw.scope || '').trim(),
        reasonFa: String(raw.reasonFa || '').trim().slice(0, 160)
      };
      if (raw.nurseId) act.nurseId = this.resolveNurseId(raw.nurseId, app) || String(raw.nurseId).trim();
      if (raw.otherNurseId) act.otherNurseId = this.resolveNurseId(raw.otherNurseId, app) || String(raw.otherNurseId).trim();
      if (Array.isArray(raw.nurseIds) && raw.nurseIds.length) {
        act.nurseIds = [...new Set(raw.nurseIds.map((x) => this.resolveNurseId(x, app) || String(x || '').trim()).filter(Boolean))].slice(0, 6);
      }
      if (raw.category) act.category = String(raw.category).trim().toLowerCase();
      if (Array.isArray(raw.days) && raw.days.length) {
        const maxDay = Number(app?.getDays?.()?.length) || 31;
        act.days = [...new Set(raw.days.map(Number).filter((x) => Number.isInteger(x) && x >= 1 && x <= maxDay))].slice(0, 10);
      }
      if (raw.dayStart !== undefined && raw.dayStart !== null && Number(raw.dayStart) > 0) act.dayStart = Number(raw.dayStart);
      if (raw.dayEnd !== undefined && raw.dayEnd !== null && Number(raw.dayEnd) > 0) act.dayEnd = Number(raw.dayEnd);
      if (raw.otherDay !== undefined && raw.otherDay !== null && Number(raw.otherDay) > 0) act.otherDay = Number(raw.otherDay);
      if (Array.isArray(raw.weekdays) && raw.weekdays.length) act.weekdays = raw.weekdays.map(Number).filter((x) => x >= 0 && x <= 6);
      if (raw.holidaysOnly) act.holidaysOnly = true;
      if (raw.weekIndex !== undefined && Number(raw.weekIndex) > 0) act.weekIndex = Number(raw.weekIndex);
      if (raw.shift) act.shift = this.normalizeShiftCode(raw.shift);
      if (raw.fromShift) act.fromShift = this.normalizeShiftCode(raw.fromShift);
      if (raw.amount !== undefined && raw.amount !== null && Number.isFinite(Number(raw.amount))) act.amount = Number(raw.amount);
      if (raw.delta !== undefined && raw.delta !== null && Number.isFinite(Number(raw.delta))) act.delta = Number(raw.delta);
      if (raw.mode) act.mode = String(raw.mode).trim();
      if (raw.offMode) act.offMode = String(raw.offMode).trim();
      if (raw.explicitOverrideSpecial) act.explicitOverrideSpecial = true;
      if (type === 'set_off' && !act.shift) act.shift = 'OFF';
      if (act.nurseId && !act.scope) act.scope = 'nurse';
      return act;
    },

    buildRosterSummary() {
      const app = getApp();
      if (!app) return '';
      const v = app.getActiveVariant?.();
      const days = app.getDays?.() || [];
      const nurses = app.state?.nurses || [];
      const rules = app.state?.rules || {};
      const shifts = app.state?.shifts || {};
      const mName = monthNameFa(app.state?.jMonth);
      const holidays = days.filter((d) => d.isHoliday).map((d) => d.dayNum).join(',');
      const fridays = days.filter((d) => d.dow === 6).map((d) => d.dayNum).join(',');
      const header = `بخش ${app.state?.wardName || ''} | ${mName} ${app.state?.jYear || ''} | ${days.length} روز | ${nurses.length} پرستار | تعطیلات: [${holidays}] | جمعه‌ها: [${fridays}]`;

      const rulesLine = `قوانین فعال: استراحت‌ پساشب=${rules.restAfterNight || 'no_day_after'}، سقف‌شب‌متوالی=${rules.maxConsecNights ?? 2}، سقف‌کارمتوالی=${rules.maxConsecWork ?? 6}، سقف‌آف‌متوالی=${rules.maxConsecOff ?? 2}، حداقل‌ارشد=${rules.minSenior ?? 1}، حداکثر‌طرحی=${rules.maxNovice ?? 2}، ممنوعیت‌E→M=${rules.forbidEveningToMorning !== false ? 'فعال' : 'غیرفعال'}، مسئول‌شیفت=${rules.requireShiftSupervisor !== false ? 'الزامی' : 'آزاد'}، ترکیبی(ED=${rules.allowED ? '✓' : '✗'},DN=${rules.allowDN ? '✓' : '✗'},EN=${rules.allowEN ? '✓' : '✗'},فقط‌گ۵=${rules.restrictCombinedToGroup5 !== false ? '✓' : '✗'})، سیاست=${rules.workloadPolicy || 'iran_teaching'}، سهمیه‌مرخصی=${rules.annualLeaveQuota ?? 30}`;
      const shiftLine = `ظرفیت شیفت‌ها: صبح(${shifts.M?.normalCount ?? 0}/${shifts.M?.holidayCount ?? 0}) عصر(${shifts.E?.normalCount ?? 0}/${shifts.E?.holidayCount ?? 0}) شب(${shifts.N?.normalCount ?? 0}/${shifts.N?.holidayCount ?? 0}) لانگ(${shifts.L?.enabled ? `${shifts.L.normalCount}/${shifts.L.holidayCount}` : 'خاموش'}) | استثنای روزانه: ${Object.keys(app.state?.dailyOverrides || {}).length}`;
      const reqCount = Object.values(app.state?.requests || {}).reduce((acc, m) => acc + Object.keys(m || {}).length, 0);
      const lockCount = Object.values(app.state?.locks || {}).reduce((acc, m) => acc + Object.keys(m || {}).length, 0);
      const srCount = Object.values(app.state?.specialRules || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0);
      const tplCount = readJson(TEMPLATES_KEY, []).length;
      const hasCarryover = Boolean(readJson(CARRYOVER_KEY, null));
      const metaLine = `درخواست‌ها=${reqCount} | قفل‌ها=${lockCount} | قوانین‌فردی=${srCount} | قالب‌ها=${tplCount} | اسنپ‌شات‌ماه‌قبل=${hasCarryover ? 'دارد' : 'ندارد'}`;

      if (!v) {
        const staffShort = nurses.map((n) => `${n.id}:${n.name}(گ${n.habitGroup || 0},${TIER_LABELS_FA[n.tier] || n.tier})`).join('، ');
        return `${header}\n${rulesLine}\n${shiftLine}\n${metaLine}\nهنوز برنامه تولید نشده (می‌توانی با app_control و generate_roster بسازی).\nکادر: ${staffShort}`;
      }
      const { rows, spreadByGroup } = ShiftStudioPure.computeFairnessRows(app.state, v, days);
      const sup = spreadByGroup.supervisorsPureOff;
      const g5 = spreadByGroup.group5PureOff;
      const openSlots = v.metrics?.openSlotsCount || 0;
      const vIdx = Number(app.activeVariantIdx ?? 0);
      const varCount = Array.isArray(app.variants) ? app.variants.length : 1;
      const lineStats = rows.map((r) => {
        const n = nurses.find((x) => x.id === r.id) || {};
        const flags = [];
        if (n.tier === 'head' || n.tier === 'staff') flags.push('مسئول-کل');
        if (n.flags?.clinicNurse) flags.push('کلینیک');
        if (n.strictOnlyCombinedEN) flags.push('EN-فقط');
        if (n.flags?.exemptNight) flags.push('معاف-شب');
        if (n.flags?.fixedMorning) flags.push('ثابت-صبح');
        if (r.isSupervisor) flags.push('سرکشیک');
        const srList = Array.isArray(app.state?.specialRules?.[r.id]) ? app.state.specialRules[r.id] : [];
        if (srList.length) flags.push(`قانون‌ویژه=${srList.length}`);
        return `${r.id}:${r.name}(گ${n.habitGroup || 0},${r.tierLabel},آف‌خالص=${r.pureOff},آف‌کل=${r.totalOff},شب=${r.nights},جمعه=${r.fridays},تعطیل=${r.holidays},اضاف=${r.overtime}/${r.maxOT}${flags.length ? ',' + flags.join('/') : ''})`;
      }).join('\n');
      return `${header}\n${rulesLine}\n${shiftLine}\n${metaLine}\nگزینه فعال: ${vIdx + 1}/${varCount} (${v.label || ''}) | کسری نیرو: ${openSlots} | آف خالص مسئولین: ${sup.min}-${sup.max} (اختلاف ${sup.spread}) | آف خالص گروه ۵: ${g5.min}-${g5.max} (اختلاف ${g5.spread})\nپرستاران:\n${lineStats}`;
    },

    renderLivePreviewCard() {
      const p = this.pendingPlan;
      if (!p) return '';
      if (p.kind === 'structural') {
        const rows = Array.isArray(p.diffRows) ? p.diffRows : [];
        return `
          <div class="st-voice-preview-box" id="stLivePreviewCard">
            <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:8px;">
              <div>
                <span class="st-plan-badge">${esc(p.categoryFa || 'تغییر تنظیمی / اجرایی')}</span>
                <div style="font-weight:800; font-size:13.5px;">${esc(p.titleFa || 'پیش‌نمایش تغییر')}</div>
                <div style="font-size:11.5px; color:var(--st-muted); margin-top:2px;">${rows.length} مورد تغییر — با دکمه زیر اجرا کنید یا با صدا بگویید: «تأیید» یا «انصراف»</div>
              </div>
            </div>
            ${rows.length ? `
              <div class="st-live-diff-wrap">
                <table class="st-live-diff-table">
                  <thead><tr><th>مورد</th><th>تغییر (قبل ← بعد)</th></tr></thead>
                  <tbody>
                    ${rows.slice(0, 12).map((r) => `<tr><td>${esc(r.label)}</td><td><span class="st-diff-old">${esc(r.before)}</span> ← <b class="st-diff-new">${esc(r.after)}</b></td></tr>`).join('')}
                  </tbody>
                </table>
                ${rows.length > 12 ? `<div style="font-size:11px; color:var(--st-muted); margin-top:4px; padding:0 6px 4px;">و ${rows.length - 12} مورد دیگر در همین بسته…</div>` : ''}
              </div>` : ''}
            ${p.noteFa ? `<div style="font-size:11.5px; color:var(--st-warn); margin-top:6px; line-height:1.6;">• ${esc(p.noteFa)}</div>` : ''}
            <div class="st-inline-row" style="margin-top:10px;">
              <button type="button" class="st-primary-cta" style="min-height:40px; flex:1;" onclick="ShiftVoice.applyStagedPlan()" ${this.pendingPlanBusy ? 'disabled' : ''}>اجرای فوری</button>
              <button type="button" class="st-tool-btn" style="min-height:40px;" onclick="ShiftVoice.dismissProposal()">انصراف</button>
            </div>
          </div>
        `;
      }
      const b = p.beforeMetrics || {};
      const a = p.afterMetrics || {};
      const kpiChip = (label, bv, av, unit = '') => {
        const changed = bv !== av;
        const valHtml = changed
          ? `<span class="st-kpi-delta"><span>${esc(bv)}</span><span aria-hidden="true"> ← </span><span>${esc(av)}${esc(unit)}</span></span>`
          : esc(`${av}${unit}`);
        return `<div class="st-live-kpi-chip ${changed ? 'is-changed' : ''}"><span>${esc(label)}</span><b>${valHtml}</b></div>`;
      };
      const shLabel = (code) => LIVE_SHIFT_LABELS[code] || code || 'آف';
      const ops = Array.isArray(p.ops) ? p.ops : [];
      const shownOps = ops.slice(0, 8);
      const scenarios = Array.isArray(p.scenarios) ? p.scenarios : [];
      const selIdx = Math.max(0, Math.min(Math.max(0, scenarios.length - 1), Number(p.selectedScenarioIdx) || 0));
      const riskLabel = (rl) => rl === 'relaxed' ? 'تعدیل قانون' : (rl === 'caution' ? 'احتیاط' : 'ایمن');
      const riskCls = (rl) => rl === 'relaxed' ? 'relaxed' : (rl === 'caution' ? 'caution' : 'safe');
      const scenariosHtml = scenarios.length > 1 ? `
        <div class="st-scen-grid" role="radiogroup" aria-label="گزینه‌های پیشنهادی راه‌حل‌ساز">
          ${scenarios.map((sc, idx) => {
            const isSel = idx === selIdx;
            const isRel = sc.riskLevel === 'relaxed' || (Array.isArray(sc.relaxedRulesFa) && sc.relaxedRulesFa.length > 0);
            const fDelta = Number(sc.fairnessDelta || 0);
            const oDelta = Number(sc.otDelta || 0);
            const sDelta = Number(sc.openSlotsDelta || 0);
            return `
              <div class="st-scen-card ${isSel ? 'is-selected' : ''} ${isRel ? 'is-relaxed' : ''}" role="radio" aria-checked="${isSel ? 'true' : 'false'}" tabindex="0" onclick="ShiftVoice.selectPreviewScenario(${idx})">
                <div class="st-scen-head">
                  <div class="st-scen-title">${sc.recommended ? '★ ' : ''}گزینه ${idx + 1}: ${esc(sc.labelFa || 'راه‌حل')}</div>
                  <span class="st-scen-badge ${riskCls(sc.riskLevel)}">${esc(riskLabel(sc.riskLevel))}</span>
                </div>
                <div class="st-scen-stats">
                  <span>تغییر: <b>${esc(sc.opsCount ?? 0)}</b></span>
                  <span>عدالت: <b>${esc(sc.fairnessScore ?? 0)}${fDelta ? ` (${fDelta > 0 ? '+' : ''}${fDelta})` : ''}</b></span>
                  <span>اضافه‌کار: <b>${oDelta > 0 ? '+' : ''}${esc(oDelta)} س</b></span>
                  <span>کسری: <b>${sDelta > 0 ? '+' : ''}${esc(sDelta)}</b></span>
                </div>
                ${sc.relaxedRulesFa?.length ? `<div class="st-scen-relax">تعدیل شفاف: ${esc(sc.relaxedRulesFa.join('، '))}</div>` : ''}
                <div style="margin-top:6px; display:flex; gap:6px;">
                  <button type="button" class="${isSel ? 'st-primary-cta' : 'st-tool-btn'}" style="min-height:32px; font-size:11.5px; padding:4px 10px; flex:1;" onclick="event.stopPropagation(); ShiftVoice.applyStagedScenario(${idx})" ${this.pendingPlanBusy ? 'disabled' : ''}>اجرای گزینه ${idx + 1}</button>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      ` : '';
      const showDiffTable = scenarios.length <= 1 || this.showScenarioDiff;
      return `
        <div class="st-voice-preview-box" id="stLivePreviewCard">
          <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:8px; margin-bottom:8px;">
            <div>
              <div style="font-weight:800; font-size:13.5px;">${esc(p.titleFa || 'پیش‌نمایش تغییرات')}</div>
              <div style="font-size:11.5px; color:var(--st-muted); margin-top:2px;">${scenarios.length > 1 ? `${scenarios.length} سناریوی مقایسه‌ای آماده است — بگویید «گزینه ۱/۲/۳ را بزن» یا انتخاب کنید` : `${ops.length} تغییر سلول آماده اعمال — یا با صدا بگویید: «تأیید» یا «انصراف»`}</div>
            </div>
          </div>
          ${scenariosHtml}
          <div class="st-live-kpi-row">
            ${kpiChip('عدالت', b.fairnessScore ?? 0, a.fairnessScore ?? 0)}
            ${kpiChip('اضافه‌کار', b.totalOvertime ?? 0, a.totalOvertime ?? 0, ' س')}
            ${kpiChip('کمبود مسئول', b.missingSupCount ?? 0, a.missingSupCount ?? 0)}
            ${kpiChip('کسری نیرو', b.openSlotsCount ?? 0, a.openSlotsCount ?? 0)}
          </div>
          ${scenarios.length > 1 && shownOps.length ? `
            <button type="button" class="st-tool-btn" style="width:100%; min-height:32px; font-size:11.5px; margin-bottom:6px;" onclick="ShiftVoice.toggleScenarioDiff()">
              ${this.showScenarioDiff ? 'بستن جزئیات سلول‌ها' : `جزئیات سلول‌های گزینه ${selIdx + 1} (${ops.length} تغییر)`}
            </button>
          ` : ''}
          ${showDiffTable && shownOps.length ? `
            <div class="st-live-diff-wrap">
              <table class="st-live-diff-table">
                <thead><tr><th>روز</th><th>پرستار</th><th>تغییر</th></tr></thead>
                <tbody>
                  ${shownOps.map((o) => `<tr><td class="st-num">${esc(o.dayNum)}</td><td>${esc(o.nurseName || o.nurseId)}</td><td><span class="st-diff-old">${esc(shLabel(o.oldShift))}</span> ← <b class="st-diff-new">${esc(shLabel(o.newShift))}</b></td></tr>`).join('')}
                </tbody>
              </table>
              ${ops.length > shownOps.length ? `<div style="font-size:11px; color:var(--st-muted); margin-top:4px; padding:0 6px 4px;">و ${ops.length - shownOps.length} تغییر دیگر در همین بسته…</div>` : ''}
            </div>` : ''}
          ${p.softNotesFa?.length ? `<div style="font-size:11.5px; color:var(--st-warn); margin-top:6px; line-height:1.6;">• ${esc(p.softNotesFa[0])}</div>` : ''}
          <div class="st-inline-row" style="margin-top:10px;">
            <button type="button" class="st-primary-cta" style="min-height:40px; flex:1;" onclick="ShiftVoice.applyStagedPlan()" ${this.pendingPlanBusy ? 'disabled' : ''}>${scenarios.length > 1 ? `اجرای فوری گزینه ${selIdx + 1}` : 'اجرای فوری'}</button>
            ${p.solverModeUsed !== 'relax_soft' ? `<button type="button" class="st-tool-btn" style="min-height:40px;" onclick="ShiftVoice.retryWithDeeperSolver('${p.solverModeUsed === 'creative' ? 'relax_soft' : 'creative'}')" ${this.pendingPlanBusy ? 'disabled' : ''}>${p.solverModeUsed === 'creative' ? 'تعدیل نرم' : 'دست بازتر'}</button>` : ''}
            <button type="button" class="st-tool-btn" style="min-height:40px;" onclick="ShiftVoice.dismissProposal()">انصراف</button>
          </div>
        </div>
      `;
    },

    renderHistoryTab() {
      const list = this.loadHistory();
      const q = String(this.historyQuery || '').trim().toLowerCase();
      const filtered = q
        ? list.filter((s) =>
            String(s.title || '').toLowerCase().includes(q)
            || String(s.dateLabelFa || '').toLowerCase().includes(q)
            || (s.actionsApplied || []).some((a) => String(a).toLowerCase().includes(q))
            || (s.messages || []).some((m) => String(m.text || '').toLowerCase().includes(q))
          )
        : list;
      const cardsHtml = filtered.length
        ? filtered.map((s) => {
            const expanded = this.expandedHistoryId === s.id;
            const isActive = this.activeSessionId === s.id;
            const msgCount = (s.messages || []).length;
            const actCount = (s.actionsApplied || []).length;
            return `
              <div class="st-history-card ${isActive ? 'is-active' : ''}">
                <div class="st-history-head">
                  <div>
                    <div class="st-history-title">${esc(s.title || 'مکالمه صوتی')}</div>
                    <div class="st-history-meta">${esc(s.dateLabelFa || '')} · ${msgCount} پیام${actCount ? ` · ${actCount} اقدام` : ''}</div>
                  </div>
                </div>
                ${s.summaryFa && !expanded ? `<div class="st-history-preview">${esc(s.summaryFa.replace(/\n/g, ' · ').slice(0, 150))}</div>` : ''}
                ${expanded ? `
                  <div class="st-history-transcript">
                    ${(s.messages || []).length
                      ? (s.messages || []).map((m) => `<div class="st-tr-msg ${m.role === 'user' ? 'st-tr-user' : 'st-tr-ai'}">${esc(m.text)}</div>`).join('')
                      : `<div style="font-size:12px; color:var(--st-muted);">پیام متنی ذخیره نشده است.</div>`}
                  </div>
                  ${(s.actionsApplied || []).length ? `<div style="font-size:11.5px; color:var(--st-accent); line-height:1.6;"><b>اقدامات:</b> ${esc(s.actionsApplied.join(' · '))}</div>` : ''}
                ` : ''}
                <div class="st-inline-row" style="margin-top:4px;">
                  <button type="button" class="st-tool-btn" style="min-height:34px;" onclick="ShiftVoice.continueFromHistorySession('${esc(s.id)}')">ادامه همین مکالمه</button>
                  <button type="button" class="st-tool-btn" style="min-height:34px;" onclick="ShiftVoice.toggleExpandHistory('${esc(s.id)}')">${expanded ? 'بستن متن' : 'مشاهده متن'}</button>
                  <button type="button" class="st-tool-btn" style="min-height:34px; color:var(--st-danger);" onclick="ShiftVoice.deleteHistorySession('${esc(s.id)}')">حذف</button>
                </div>
              </div>
            `;
          }).join('')
        : `<div class="st-voice-preview-box" style="margin-top:4px; text-align:center; color:var(--st-muted);">${q ? 'مکالمه‌ای با این جستجو پیدا نشد.' : 'هنوز مکالمه‌ای ذخیره نشده است. پس از شروع گفت‌وگوی زنده، جلسات به‌صورت خودکار همین‌جا نگهداری می‌شوند.'}</div>`;

      return `
        <div class="st-voice-history-toolbar">
          <input id="stVoiceHistorySearch" class="st-input" type="search" placeholder="جستجو در عنوان، پیام‌ها یا اقدامات..." style="flex:1; min-width:150px;" value="${esc(this.historyQuery)}">
          ${list.length
            ? (this.confirmClearHistoryFlag
              ? `<button type="button" class="st-primary-cta" style="min-height:38px; background:var(--st-danger); border-color:var(--st-danger);" onclick="ShiftVoice.clearAllHistory()">تأیید پاک کردن همه</button>
                 <button type="button" class="st-tool-btn" style="min-height:38px;" onclick="ShiftVoice.cancelClearHistory()">انصراف</button>`
              : `<button type="button" class="st-tool-btn" style="min-height:38px; color:var(--st-danger);" onclick="ShiftVoice.requestClearHistory()">پاک کردن تاریخچه</button>`)
            : ''}
        </div>
        <div class="st-voice-history-list">${cardsHtml}</div>
      `;
    },

    render() {
      const box = document.getElementById('stVoiceSheetBody');
      if (!box) return;
      const isLive = this.liveActive || this.isRecording;
      const statusLabel = this.mode === 'live'
        ? this.liveStatus
        : (this.mode === 'history' ? `${this.loadHistory().length} جلسه ذخیره‌شده روی دستگاه` : this.statusText);
      const app = getApp();
      const hasVariant = Boolean(app?.getActiveVariant?.());

      let bodyHtml = '';
      const appliedHtml = this.lastAppliedInfo
        ? `<div class="st-voice-success-box">
            <div><b>اعمال شد:</b> ${esc(this.lastAppliedInfo.label)}${this.lastAppliedInfo.opsCount ? ` (${this.lastAppliedInfo.opsCount} مورد)` : ''}</div>
            <button type="button" class="st-tool-btn" style="min-height:32px; padding:0 10px;" onclick="ShiftVoice.undoLastApplied()">بازگشت (Undo)</button>
          </div>`
        : '';
      const canWebSpeech = (typeof window !== 'undefined') && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
      if (this.mode === 'dictate') {
        bodyHtml = `
          <div style="font-size:12.5px; color:var(--st-muted); line-height:1.6;">
            دستور خود را به فارسی بگویید یا تایپ کنید؛ پیش‌نمایش تغییرات همین‌جا ساخته می‌شود و پس از تأیید شما اعمال می‌گردد.
          </div>
          <textarea id="stVoiceDraft" class="st-input" rows="3" style="width:100%; height:auto; padding:10px; margin-top:10px; line-height:1.6;" placeholder="مثلاً: روز ۱۵ شکوری رو آف کن یا آف خالص مسئولین رو متعادل کن...">${esc(this.draftTranscript)}</textarea>
          <div class="st-voice-controls">
            <button type="button" class="st-primary-cta" style="min-height:42px; flex:1;" onclick="ShiftVoice.toggleDictation()" ${this.isTranscribing || this.isBuildingPreview ? 'disabled' : ''}>
              ${this.isTranscribing ? 'در حال تبدیل صوت به متن...' : (this.isRecording ? 'توقف و تبدیل به متن' : 'شروع ضبط صدا')}
            </button>
            ${canWebSpeech ? `<button type="button" class="st-tool-btn" style="min-height:42px;" onclick="ShiftVoice.startWebSpeechFallback()" ${this.isRecording || this.isTranscribing || this.isBuildingPreview ? 'disabled' : ''}>تایپ سریع</button>` : ''}
            <button type="button" class="st-tool-btn" style="min-height:42px;" onclick="ShiftVoice.sendDraftToPreview()" ${!this.draftTranscript.trim() || !hasVariant || this.isBuildingPreview ? 'disabled' : ''}>
              ${this.isBuildingPreview ? 'در حال ساخت پیش‌نمایش...' : 'ساخت پیش‌نمایش تغییر'}
            </button>
            <button type="button" class="st-tool-btn" style="min-height:42px;" onclick="ShiftVoice.clearDraft()" ${this.isBuildingPreview ? 'disabled' : ''}>پاک کردن</button>
          </div>
          ${appliedHtml}
          ${this.pendingPlan ? this.renderLivePreviewCard() : ''}
          ${!hasVariant ? `<div class="st-voice-preview-box">برای اجرای دستورات روی جدول، ابتدا از بخش «تولید و ویرایش» برنامه را بسازید.</div>` : ''}
        `;
      } else if (this.mode === 'history') {
        bodyHtml = this.renderHistoryTab();
      } else {
        const memCand = !this.memoryDismissedForSession ? this.getMemoryCandidate() : null;
        const memBannerHtml = memCand
          ? `<div class="st-voice-memory-banner">
              <div style="min-width:0; flex:1;">
                <b>یادآوری جلسه قبل: ${esc(memCand.title || 'مکالمه قبلی')}</b>
                <div class="st-voice-memory-meta">${esc(memCand.dateLabelFa || '')}${memCand.actionsApplied?.length ? ` · ${memCand.actionsApplied.length} اقدام ثبت‌شده` : ''}</div>
              </div>
              <div class="st-inline-row" style="flex-shrink:0;">
                <button type="button" class="st-tool-btn" style="min-height:32px; padding:0 8px;" onclick="ShiftVoice.continueFromHistorySession('${esc(memCand.id)}')">بارگذاری</button>
                <button type="button" class="st-tool-btn" style="min-height:32px; padding:0 8px;" onclick="ShiftVoice.dismissMemoryBanner()" aria-label="بستن یادآوری">✕</button>
              </div>
            </div>`
          : '';
        const logHtml = this.liveLogs.length
          ? this.liveLogs.map((l) => `<div class="st-tr-msg ${l.role === 'user' ? 'st-tr-user' : 'st-tr-ai'}">${esc(l.text)}</div>`).join('')
          : `<div style="color:var(--st-muted); font-size:12.5px; line-height:1.65;">دستیار اجرایی کامل بخش شما آماده است: می‌توانید تغییرات شیفت، قوانین و ظرفیت بخش، افزودن یا ویرایش پرستار، ثبت گروهی آف/قفل، تحلیل عدالت و تخلفات، چرخش ماه و قالب‌ها را با صدا یا تایپ درخواست کنید.</div>`;
        const propHtml = this.pendingPlan
          ? this.renderLivePreviewCard()
          : (this.lastProposal
            ? `<div class="st-voice-preview-box">
                <div style="font-weight:800; margin-bottom:4px;">پیشنهاد آماده برای پیش‌نمایش ایمن</div>
                <div style="margin-bottom:8px;">${esc(this.lastProposal.summary || this.lastProposal.commandText)}</div>
                <div class="st-inline-row">
                  <button type="button" class="st-primary-cta" onclick="ShiftVoice.confirmLiveProposal()">بررسی و پیش‌نمایش تغییر</button>
                  <button type="button" class="st-tool-btn" onclick="ShiftVoice.dismissProposal()">انصراف</button>
                </div>
              </div>`
            : '');
        bodyHtml = `
          ${memBannerHtml}
          <div class="st-transcript-log" id="stLiveLog">${logHtml}</div>
          ${appliedHtml}
          ${propHtml}
          ${this.liveActive ? `
            <div class="st-live-text-row">
              <input id="stLiveTextInput" class="st-input" type="text" placeholder="یا دستور متنی را اینجا بنویسید..." style="flex:1; min-width:140px;" value="${esc(this.liveTextDraft)}" onkeydown="if(event.key==='Enter') ShiftVoice.sendLiveText()">
              <button type="button" class="st-tool-btn" style="min-height:40px;" onclick="ShiftVoice.sendLiveText()">ارسال</button>
            </div>` : ''}
          <div class="st-voice-controls">
            <button type="button" class="st-primary-cta" style="min-height:42px; flex:1;" onclick="ShiftVoice.toggleLive()">
              ${this.liveActive ? 'پایان گفت‌وگوی زنده' : 'شروع گفت‌وگوی صوتی زنده'}
            </button>
            ${this.liveLogs.length ? `<button type="button" class="st-tool-btn" style="min-height:42px;" onclick="ShiftVoice.startFreshConversation()">مکالمه جدید</button>` : ''}
          </div>
        `;
      }

      const historyCount = this.loadHistory().length;
      const indicatorCls = this.reconnecting ? 'is-reconnecting' : (isLive ? 'is-live' : '');
      box.innerHTML = `
        <div class="st-sheet-handle"></div>
        <div style="display:flex; align-items:center; justify-content:space-between; gap:10px; margin-bottom:12px;">
          <div>
            <div style="font-size:16px; font-weight:800;">دستور صوتی سرپرستار</div>
            <div class="st-live-indicator ${indicatorCls}" id="stLiveIndicator">
              <span class="st-live-dot"></span>
              <span id="stLiveStatusText">${esc(statusLabel)}</span>
            </div>
          </div>
          <button type="button" class="st-back-btn" onclick="ShiftVoice.close()" aria-label="بستن">✕</button>
        </div>
        <div class="st-seg-group" style="margin-bottom:12px; width:100%;">
          <button type="button" class="st-seg-btn ${this.mode === 'dictate' ? 'active' : ''}" style="flex:1;" onclick="ShiftVoice.setMode('dictate')">دیکته AI</button>
          <button type="button" class="st-seg-btn ${this.mode === 'live' ? 'active' : ''}" style="flex:1;" onclick="ShiftVoice.setMode('live')">گفت‌وگوی زنده</button>
          <button type="button" class="st-seg-btn ${this.mode === 'history' ? 'active' : ''}" style="flex:1;" onclick="ShiftVoice.setMode('history')">تاریخچه${historyCount ? ` (${historyCount})` : ''}</button>
        </div>
        ${this.errorText ? `<div class="st-voice-preview-box" style="background:var(--st-danger-soft); border-color:var(--st-danger); color:var(--st-danger); margin-bottom:10px;">${esc(this.errorText)}</div>` : ''}
        ${this.needsAuth ? `
          <div class="st-voice-preview-box" style="margin-top:0; margin-bottom:10px;">
            <div style="font-weight:800; margin-bottom:6px;">باز کردن قفل دستیار صوتی</div>
            <div style="font-size:12px; color:var(--st-muted); margin-bottom:8px;">برای استفاده از دیکته دقیق فارسی و گفت‌وگوی صوتی زنده، رمز عبور ناظر هوشمند را وارد کنید.</div>
            <div class="st-inline-row">
              <input id="stVoicePasscode" class="st-input" type="password" inputmode="text" placeholder="رمز ناظر هوشمند" style="flex:1; min-width:140px;" onkeydown="if(event.key==='Enter') ShiftVoice.unlockAndRetry()">
              <button type="button" class="st-primary-cta" onclick="ShiftVoice.unlockAndRetry()" ${this.authBusy ? 'disabled' : ''}>${this.authBusy ? 'در حال بررسی...' : 'تأیید و ادامه'}</button>
            </div>
          </div>` : ''}
        ${bodyHtml}
      `;

      const draftEl = document.getElementById('stVoiceDraft');
      if (draftEl) {
        draftEl.addEventListener('input', () => {
          this.draftTranscript = draftEl.value;
        });
      }
      const liveTextEl = document.getElementById('stLiveTextInput');
      if (liveTextEl) {
        liveTextEl.addEventListener('input', () => {
          this.liveTextDraft = liveTextEl.value;
        });
      }
      const searchEl = document.getElementById('stVoiceHistorySearch');
      if (searchEl) {
        searchEl.addEventListener('input', () => {
          this.historyQuery = searchEl.value;
          const pos = searchEl.selectionStart;
          this.render();
          const re = document.getElementById('stVoiceHistorySearch');
          if (re) {
            re.focus();
            try { re.setSelectionRange(pos, pos); } catch (_) {}
          }
        });
      }
      const logEl = document.getElementById('stLiveLog');
      if (logEl) logEl.scrollTop = logEl.scrollHeight;
    },

    async unlockAndRetry() {
      const inp = document.getElementById('stVoicePasscode');
      const raw = String(inp?.value || '').trim();
      const passcode = (typeof window !== 'undefined' && window.ShiftAuth?.normalizeDigits)
        ? window.ShiftAuth.normalizeDigits(raw)
        : raw;
      if (passcode.length < 4) {
        this.errorText = 'رمز عبور باید حداقل ۴ کاراکتر باشد.';
        this.render();
        return;
      }
      this.authBusy = true;
      this.errorText = '';
      this.render();
      try {
        const apiBase = (typeof window !== 'undefined' && window.ShiftAuth?.getApiBase?.()) || '';
        const resp = await fetch(`${apiBase}/api/shift/ai-auth/verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ passcode })
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data?.ok || !data?.token) {
          this.errorText = data?.error || 'رمز عبور اشتباه است.';
          this.authBusy = false;
          this.render();
          return;
        }
        if (window.ShiftAI) window.ShiftAI.passcodeToken = String(data.token);
        if (window.SupervisorAI) {
          window.SupervisorAI.needsAuth = false;
          window.SupervisorAI.authConfigured = true;
        }
        this.needsAuth = false;
        this.authBusy = false;
        this.errorText = '';
        if (this.mode === 'dictate' && this.lastAudioBlob) {
          const blob = this.lastAudioBlob;
          this.lastAudioBlob = null;
          await this.uploadAudioForTranscription(blob);
        } else if (this.mode === 'live') {
          await this.startLive();
        } else {
          this.statusText = 'قفل باز شد؛ آماده ضبط دستور فارسی';
          this.render();
        }
      } catch (_) {
        this.errorText = 'ارتباط با سرور برای بررسی رمز برقرار نشد.';
        this.authBusy = false;
        this.render();
      }
    },

    clearDraft() {
      this.draftTranscript = '';
      this.errorText = '';
      this.render();
    },

    async toggleDictation() {
      if (this.isRecording) {
        this.stopDictation(false);
        return;
      }
      await this.startDictation();
    },

    async startDictation() {
      this.errorText = '';
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined') {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/ogg'];
          const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
          const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
          this.mediaStream = stream;
          this.mediaRecorder = rec;
          this.audioChunks = [];
          this.isRecording = true;
          this.statusText = 'در حال ضبط... صحبت کنید';

          rec.ondataavailable = (ev) => {
            if (ev.data && ev.data.size > 0) this.audioChunks.push(ev.data);
          };
          rec.onerror = () => {
            this.isRecording = false;
            this.stopMediaTracks();
            this.errorText = 'خطا در ضبط صدا؛ می‌توانید از دکمه «تایپ سریع» یا تایپ دستی استفاده کنید.';
            this.statusText = 'آماده تلاش مجدد';
            this.render();
          };
          rec.onstop = async () => {
            const chunks = this.audioChunks.slice();
            this.audioChunks = [];
            this.stopMediaTracks();
            if (!chunks.length || this._abortUpload) {
              this._abortUpload = false;
              return;
            }
            const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
            if (blob.size < 300) {
              this.errorText = 'صدای ضبط‌شده خیلی کوتاه بود؛ لطفاً حداقل ۱ ثانیه نزدیک‌تر به میکروفون صحبت کنید.';
              this.statusText = 'آماده تلاش مجدد';
              this.render();
              return;
            }
            await this.uploadAudioForTranscription(blob);
          };
          rec.start(250);
          this.render();
          return;
        } catch (err) {
          this.stopMediaTracks();
          const errName = String(err?.name || '');
          if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
            this.errorText = 'دسترسی میکروفون مسدود شده است؛ لطفاً در تنظیمات مرورگر اجازه میکروفون را فعال کنید.';
            this.statusText = 'نیاز به اجازه میکروفون';
            this.render();
            return;
          }
          this.startWebSpeechFallback();
          return;
        }
      }
      this.startWebSpeechFallback();
    },

    stopMediaTracks() {
      if (this.mediaStream) {
        try { this.mediaStream.getTracks().forEach((t) => t.stop()); } catch (_) {}
        this.mediaStream = null;
      }
    },

    stopDictation(abortUpload = false) {
      this._abortUpload = Boolean(abortUpload);
      if (this.mediaRecorder && this.mediaRecorder.state !== 'inactive') {
        try { this.mediaRecorder.stop(); } catch (_) {}
      }
      if (this.webRec) {
        try { this.webRec.stop(); } catch (_) {}
        this.webRec = null;
      }
      this.isRecording = false;
      if (abortUpload) {
        this.stopMediaTracks();
        this.statusText = 'آماده ضبط دستور فارسی';
      }
      if (this.isOpen) this.render();
    },

    async uploadAudioForTranscription(blob) {
      this.isTranscribing = true;
      this.errorText = '';
      this.statusText = 'در حال تبدیل دقیق فارسی با هوش مصنوعی...';
      this.render();
      const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 28000) : null;
      try {
        const base64 = await new Promise((resolve, reject) => {
          const fr = new FileReader();
          fr.onload = () => {
            const s = String(fr.result || '');
            const comma = s.indexOf(',');
            resolve(comma >= 0 ? s.slice(comma + 1) : s);
          };
          fr.onerror = () => reject(new Error('خواندن فایل صوتی ناموفق بود.'));
          fr.readAsDataURL(blob);
        });
        const tok = await this.getAuthToken();
        const apiBase = (typeof window !== 'undefined' && window.ShiftAuth?.getApiBase?.()) || '';
        const nurseNames = (getApp()?.state?.nurses || []).map((n) => n.name).slice(0, 40);
        const resp = await fetch(`${apiBase}/api/shift/transcribe`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tok ? { Authorization: `Bearer ${tok}` } : {})
          },
          body: JSON.stringify({
            audioBase64: base64,
            mimeType: blob.type || 'audio/webm',
            nurseNames
          }),
          ...(ctrl ? { signal: ctrl.signal } : {})
        });
        const data = await resp.json().catch(() => ({}));
        if (!resp.ok || !data.ok) {
          if (resp.status === 401 || data.needsAuth) {
            this.needsAuth = true;
            this.lastAudioBlob = blob;
          }
          throw new Error(data.error || `خطای سرور (${resp.status})`);
        }
        const text = String(data.transcript || data.text || '').trim();
        this.needsAuth = false;
        this.lastAudioBlob = null;
        this.draftTranscript = this.draftTranscript ? `${this.draftTranscript} ${text}`.trim() : text;
        this.statusText = text ? 'متن آماده است؛ دکمه «ساخت پیش‌نمایش تغییر» را بزنید' : 'صدایی شناسایی نشد';
        this.errorText = '';
      } catch (err) {
        const isAbort = err?.name === 'AbortError';
        this.errorText = this.needsAuth
          ? (err?.message || 'برای تبدیل صوت فارسی، رمز عبور ناظر هوشمند را وارد کنید.')
          : isAbort
            ? 'زمان انتظار تبدیل صوت به پایان رسید. دوباره امتحان کنید یا از «تایپ سریع» استفاده کنید.'
            : `${err?.message || 'تبدیل هوش مصنوعی ناموفق بود.'} می‌توانید از «تایپ سریع» یا تایپ دستی ادامه دهید.`;
        this.statusText = this.needsAuth ? 'نیاز به رمز ناظر هوشمند' : 'آماده تلاش مجدد';
      } finally {
        if (timer) clearTimeout(timer);
        this.isTranscribing = false;
        this.render();
      }
    },

    startWebSpeechFallback() {
      const SR = (typeof window !== 'undefined') && (window.SpeechRecognition || window.webkitSpeechRecognition);
      if (!SR) {
        this.errorText = 'دسترسی به تشخیص صوت سریع در این مرورگر ممکن نیست؛ می‌توانید دستور را تایپ کنید.';
        this.render();
        return;
      }
      try {
        const rec = new SR();
        rec.lang = 'fa-IR';
        rec.interimResults = false;
        rec.continuous = false;
        this.webRec = rec;
        this.isRecording = true;
        this.errorText = '';
        this.statusText = 'تایپ صوتی سریع فعال است... صحبت کنید';
        rec.onresult = (ev) => {
          const t = ev.results?.[0]?.[0]?.transcript || '';
          if (t) this.draftTranscript = this.draftTranscript ? `${this.draftTranscript} ${t}`.trim() : t;
        };
        rec.onerror = (ev) => {
          this.errorText = ev?.error === 'not-allowed'
            ? 'اجازه میکروفون داده نشد؛ دسترسی میکروفون مرورگر را فعال کنید.'
            : 'تشخیص صوت مرورگر ناموفق بود.';
        };
        rec.onend = () => {
          this.isRecording = false;
          this.webRec = null;
          this.statusText = this.draftTranscript.trim() ? 'متن آماده است؛ «ساخت پیش‌نمایش تغییر» را بزنید' : 'آماده ضبط دستور فارسی';
          this.render();
        };
        rec.start();
        this.render();
      } catch (_) {
        this.isRecording = false;
        this.errorText = 'شروع ضبط صدا ممکن نشد.';
        this.render();
      }
    },

    async sendDraftToPreview() {
      const draftEl = document.getElementById('stVoiceDraft');
      const text = String(draftEl ? draftEl.value : this.draftTranscript || '').trim();
      this.draftTranscript = text;
      if (!text || this.isBuildingPreview) return;
      const app = getApp();
      if (!app?.getActiveVariant?.()) {
        this.errorText = 'ابتدا یک برنامه شیفت تولید کنید تا پیش‌نمایش تغییر ساخته شود.';
        this.render();
        return;
      }
      this.isBuildingPreview = true;
      this.errorText = '';
      this.lastAppliedInfo = null;
      this.statusText = 'در حال تحلیل دستور و ساخت پیش‌نمایش ایمن...';
      this.render();
      try {
        const res = await this.execServerAiCommandInSheet({ commandFa: text, summaryFa: text.slice(0, 56) }, app);
        if (!res?.ok) {
          this.errorText = res?.error || 'تبدیل دستور به تغییر ممکن نشد.';
          this.statusText = 'نیاز به بررسی دستور';
        } else if (res.opsCount > 0) {
          this.statusText = `پیش‌نمایش با ${res.opsCount} تغییر آماده تأیید است`;
        } else {
          this.errorText = res.answerFa || res.messageFa || 'تغییری برای این دستور پیدا نشد.';
          this.statusText = 'بررسی کامل شد';
        }
      } finally {
        this.isBuildingPreview = false;
        this.render();
      }
    },

    /* ---------------- Live Two-Way Voice Session (/ws/shift-live) ---------------- */
    async toggleLive() {
      if (this.liveActive || this.reconnecting) {
        this.stopLive(false, true);
        return;
      }
      await this.startLive();
    },

    resolveLiveWsUrl() {
      const apiBase = (typeof window !== 'undefined' && window.ShiftAuth?.getApiBase?.()) || '';
      if (apiBase) {
        try {
          const u = new URL(apiBase, location.href);
          const wsProto = u.protocol === 'https:' ? 'wss:' : 'ws:';
          return `${wsProto}//${u.host}/ws/shift-live`;
        } catch (_) {}
      }
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${proto}//${location.host}/ws/shift-live`;
    },

    sendLiveToolResult(callId, name, result) {
      if (!callId || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      try {
        this.ws.send(JSON.stringify({
          type: 'tool_result',
          callId,
          name,
          result: result && typeof result === 'object' ? result : { ok: Boolean(result) }
        }));
      } catch (_) {}
    },

    pushContextUpdate() {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      try {
        this.ws.send(JSON.stringify({
          type: 'context_update',
          rosterSummary: this.buildRosterSummary()
        }));
      } catch (_) {}
    },

    sendLiveText() {
      const inp = document.getElementById('stLiveTextInput');
      const text = String(inp ? inp.value : this.liveTextDraft || '').trim();
      if (!text || !this.ws || this.ws.readyState !== WebSocket.OPEN) return;
      this.liveTextDraft = '';
      if (inp) inp.value = '';
      this.pushLiveLog('user', text);
      try {
        this.ws.send(JSON.stringify({ type: 'text', text }));
      } catch (_) {}
      this.syncLiveLogDOM();
    },

    async handleLiveToolCall(msg) {
      const callId = String(msg?.callId || '');
      const name = String(msg?.name || '');
      const args = (msg?.args && typeof msg.args === 'object') ? msg.args : {};
      const app = getApp();

      if (!app) {
        this.sendLiveToolResult(callId, name, { ok: false, error: 'برنامه شیفت‌ساز هنوز آماده نیست.' });
        return;
      }

      if (name === 'inspect_nurse_schedule') {
        this.sendLiveToolResult(callId, name, this.execInspectNurse(args.nurseId, app));
        return;
      }

      if (name === 'inspect_ward_overview') {
        this.sendLiveToolResult(callId, name, this.execInspectWardOverview(args, app));
        return;
      }

      if (name === 'stage_roster_changes') {
        this.sendLiveToolResult(callId, name, this.execStageRosterChanges(args, app));
        return;
      }

      if (name === 'stage_rules_update') {
        this.sendLiveToolResult(callId, name, this.execStageRulesUpdate(args, app));
        return;
      }

      if (name === 'stage_staff_change') {
        this.sendLiveToolResult(callId, name, this.execStageStaffChange(args, app));
        return;
      }

      if (name === 'stage_requests_and_locks') {
        this.sendLiveToolResult(callId, name, this.execStageRequestsAndLocks(args, app));
        return;
      }

      if (name === 'manage_carryover_templates') {
        this.sendLiveToolResult(callId, name, this.execManageCarryoverTemplates(args, app));
        return;
      }

      if (name === 'confirm_pending_plan') {
        const decision = String(args.decision || 'apply').toLowerCase();
        const scenIdx = Number.isInteger(Number(args.scenarioIndex)) && args.scenarioIndex !== undefined && args.scenarioIndex !== null
          ? Number(args.scenarioIndex)
          : undefined;
        const res = decision === 'cancel' ? this.cancelStagedPlanInternal() : this.applyStagedPlanInternal(app, scenIdx);
        this.sendLiveToolResult(callId, name, res);
        return;
      }

      if (name === 'update_request_cell') {
        this.sendLiveToolResult(callId, name, this.execUpdateRequestCell(args, app));
        return;
      }

      if (name === 'app_control') {
        this.sendLiveToolResult(callId, name, this.execAppControl(args, app));
        return;
      }

      if (name === 'propose_shift_command') {
        const res = await this.execServerAiCommandInSheet(args, app);
        this.sendLiveToolResult(callId, name, res);
        return;
      }

      this.sendLiveToolResult(callId, name, { ok: false, error: `ابزار ناشناخته: ${name}` });
    },

    resolveScopeNurses(scope, nurseId, app) {
      const nurses = app.state?.nurses || [];
      if (nurseId) {
        const nid = this.resolveNurseId(nurseId, app);
        const found = nurses.find((n) => n.id === nid);
        return found ? [found] : [];
      }
      const s = String(scope || 'all').toLowerCase();
      if (s === 'all') return nurses;
      if (s === 'supervisors') return nurses.filter((n) => ['head', 'staff', 'senior'].includes(n.tier));
      if (s === 'group5') return nurses.filter((n) => Number(n.habitGroup) === 5);
      if (s === 'novice' || s === 'tarhi' || s === 'regular' || s === 'senior') {
        return nurses.filter((n) => n.tier === s);
      }
      return nurses;
    },

    captureStructuralSnapshot(app) {
      return {
        wardName: app.state.wardName,
        rules: cloneDeep(app.state.rules || {}),
        shifts: cloneDeep(app.state.shifts || {}),
        dailyOverrides: cloneDeep(app.state.dailyOverrides || {}),
        nurses: cloneDeep(app.state.nurses || []),
        requests: cloneDeep(app.state.requests || {}),
        locks: cloneDeep(app.state.locks || {}),
        leaves: cloneDeep(app.state.leaves || {}),
        specialRules: cloneDeep(app.state.specialRules || {}),
        templates: cloneDeep(readJson(TEMPLATES_KEY, [])),
        carryover: cloneDeep(readJson(CARRYOVER_KEY, null))
      };
    },

    restoreStructuralSnapshot(snap, app) {
      if (!snap || !app?.state) return;
      app.state.wardName = snap.wardName;
      app.state.rules = cloneDeep(snap.rules || {});
      app.state.shifts = cloneDeep(snap.shifts || {});
      app.state.dailyOverrides = cloneDeep(snap.dailyOverrides || {});
      app.state.nurses = cloneDeep(snap.nurses || []);
      app.state.requests = cloneDeep(snap.requests || {});
      app.state.locks = cloneDeep(snap.locks || {});
      app.state.leaves = cloneDeep(snap.leaves || {});
      app.state.specialRules = cloneDeep(snap.specialRules || {});
      writeJson(TEMPLATES_KEY, cloneDeep(snap.templates || []));
      if (snap.carryover) writeJson(CARRYOVER_KEY, cloneDeep(snap.carryover));
      else {
        try { localStorage.removeItem(CARRYOVER_KEY); } catch (_) {}
      }
      app.bindInputsFromState?.();
      app.renderNurseList?.();
      app.populateReqNurseSelect?.();
      app.renderRequestCalendar?.();
      app.renderConflictPreview?.();
      app.updateHeaderMeta?.();
      app.saveState?.(false);
      window.ShiftStudio?.onAppRender?.();
      window.ShiftStudio?.renderBatchMatrix?.();
      window.ShiftStudio?.renderTemplatesPanel?.();
      window.ShiftStudio?.renderHomeTiles?.();
    },

    stageStructuralPlan({ titleFa, categoryFa, diffRows, noteFa, applyFn }) {
      if (!diffRows || !diffRows.length) {
        return { ok: true, opsCount: 0, messageFa: noteFa || 'تغییری نسبت به وضعیت فعلی نیاز نیست.', needsConfirmation: false };
      }
      this.pendingPlan = {
        kind: 'structural',
        titleFa: String(titleFa || 'پیش‌نمایش تغییر').slice(0, 72),
        categoryFa: String(categoryFa || 'تنظیمات بخش'),
        diffRows,
        noteFa: String(noteFa || ''),
        applyFn,
        sourceTool: 'voice'
      };
      this.lastProposal = null;
      this.lastAppliedInfo = null;
      this.liveStatus = 'پیش‌نمایش آماده تأیید شماست';
      this.render();
      return {
        ok: true,
        opsCount: diffRows.length,
        titleFa: this.pendingPlan.titleFa,
        categoryFa: this.pendingPlan.categoryFa,
        needsConfirmation: true,
        changes: diffRows.slice(0, 12),
        noteFa: this.pendingPlan.noteFa
      };
    },

    execInspectNurse(idOrName, app) {
      const v = app.getActiveVariant?.();
      const days = app.getDays?.() || [];
      const nid = this.resolveNurseId(idOrName, app);
      const nurse = (app.state?.nurses || []).find((n) => n.id === nid);
      if (!nurse) return { ok: false, error: `پرستار «${idOrName || ''}» پیدا نشد.` };
      const reqs = app.state?.requests?.[nid] || {};
      const locks = app.state?.locks?.[nid] || {};
      const leaves = app.state?.leaves?.[nid] || {};
      const specialRules = app.state?.specialRules?.[nid] || [];
      if (!v) {
        return {
          ok: true,
          nurseId: nid,
          nurseName: nurse.name,
          tier: nurse.tier,
          tierLabel: TIER_LABELS_FA[nurse.tier] || nurse.tier,
          habitGroup: nurse.habitGroup || 0,
          shiftPattern: nurse.shiftPattern || 'MEN',
          targetHours: nurse.targetHours,
          maxOT: nurse.maxOvertime ?? 120,
          flags: nurse.flags || {},
          requests: reqs,
          locks,
          leaves,
          specialRules,
          note: 'هنوز جدول شیفت ماه تولید نشده است.'
        };
      }
      const row = v.matrix?.[nid] || [];
      const counts = { M: 0, E: 0, N: 0, L: 0, ED: 0, DN: 0, EN: 0, DEN: 0, OFF: 0 };
      let fridays = 0;
      let holidays = 0;
      const schedule = [];
      for (const d of days) {
        const code = row[d.idx] || 'OFF';
        counts[code] = (counts[code] || 0) + 1;
        if (d.dow === 6 && code !== 'OFF') fridays++;
        if (d.isHoliday && code !== 'OFF') holidays++;
        schedule.push(`${d.dayNum}:${code}`);
      }
      const pureOff = window.ShiftChainSolver?.countPureOffs
        ? window.ShiftChainSolver.countPureOffs(row)
        : ShiftStudioPure.countPureOff(row);
      const stats = window.ShiftSolver?.computeNurseStats
        ? window.ShiftSolver.computeNurseStats(v.matrix, app.state, days)?.[nid]
        : null;
      return {
        ok: true,
        nurseId: nid,
        nurseName: nurse.name,
        tier: nurse.tier,
        tierLabel: TIER_LABELS_FA[nurse.tier] || nurse.tier,
        habitGroup: nurse.habitGroup || 0,
        shiftPattern: nurse.shiftPattern || 'MEN',
        pureOff,
        totalOff: counts.OFF,
        counts,
        fridaysWorked: fridays,
        holidaysWorked: holidays,
        overtime: Number((stats?.overtime || 0).toFixed(1)),
        maxOT: Number((stats?.maxOvertime ?? nurse.maxOvertime ?? 120).toFixed(1)),
        flags: nurse.flags || {},
        requests: reqs,
        locks,
        leaves,
        specialRules,
        scheduleCompact: schedule.join(' ')
      };
    },

    execInspectWardOverview(args, app) {
      const days = app.getDays?.() || [];
      const rules = app.state?.rules || {};
      const shifts = app.state?.shifts || {};
      const nurses = app.state?.nurses || [];
      const v = app.getActiveVariant?.();
      const templates = readJson(TEMPLATES_KEY, []);
      const carryover = readJson(CARRYOVER_KEY, null);
      const out = {
        ok: true,
        wardName: app.state?.wardName || '',
        jYear: app.state?.jYear,
        jMonth: app.state?.jMonth,
        monthName: monthNameFa(app.state?.jMonth),
        daysCount: days.length,
        nursesCount: nurses.length,
        rules,
        shiftStaffing: {
          M: { enabled: shifts.M?.enabled !== false, normal: shifts.M?.normalCount ?? 0, holiday: shifts.M?.holidayCount ?? 0, hours: shifts.M?.hours ?? 7 },
          E: { enabled: shifts.E?.enabled !== false, normal: shifts.E?.normalCount ?? 0, holiday: shifts.E?.holidayCount ?? 0, hours: shifts.E?.hours ?? 7 },
          N: { enabled: shifts.N?.enabled !== false, normal: shifts.N?.normalCount ?? 0, holiday: shifts.N?.holidayCount ?? 0, hours: shifts.N?.hours ?? 13 },
          L: { enabled: Boolean(shifts.L?.enabled), normal: shifts.L?.normalCount ?? 0, holiday: shifts.L?.holidayCount ?? 0, hours: shifts.L?.hours ?? 13 }
        },
        dailyOverridesCount: Object.keys(app.state?.dailyOverrides || {}).length,
        requestsCount: Object.values(app.state?.requests || {}).reduce((acc, m) => acc + Object.keys(m || {}).length, 0),
        locksCount: Object.values(app.state?.locks || {}).reduce((acc, m) => acc + Object.keys(m || {}).length, 0),
        specialRulesCount: Object.values(app.state?.specialRules || {}).reduce((acc, arr) => acc + (Array.isArray(arr) ? arr.length : 0), 0),
        templatesCount: templates.length,
        hasCarryoverSnapshot: Boolean(carryover),
        variants: (app.variants || []).map((vv, idx) => ({
          index: idx,
          active: idx === Number(app.activeVariantIdx ?? 0),
          label: vv?.label || `گزینه ${idx + 1}`,
          openSlots: vv?.metrics?.openSlotsCount ?? 0,
          score: vv?.metrics?.score ?? null
        }))
      };
      if (v) {
        const { rows, spreadByGroup } = ShiftStudioPure.computeFairnessRows(app.state, v, days);
        out.fairnessSpreads = spreadByGroup;
        out.overCapNurses = rows.filter((r) => r.overCap).map((r) => `${r.name}(${r.overtime}/${r.maxOT})`);
        out.missingSupervisorDays = [];
        out.deficitDays = [];
        const longOffNurses = [];
        for (const n of nurses) {
          const row = v.matrix?.[n.id] || [];
          let consecOff = 0;
          for (let i = 0; i < days.length; i++) {
            const c = row[i] || 'OFF';
            const prev = i > 0 ? String(row[i - 1] || '') : '';
            const isPostNight = prev.includes('N');
            if (c === 'OFF' && !isPostNight) consecOff++;
            else consecOff = 0;
            if (consecOff > (rules.maxConsecOff ?? 2)) {
              longOffNurses.push(`${n.name} روز ${days[i].dayNum}`);
              break;
            }
          }
        }
        out.longOffWarnings = longOffNurses.slice(0, 12);
        out.openSlotsCount = v.metrics?.openSlotsCount || 0;
        out.topFairnessSample = rows.slice(0, 20).map((r) => ({
          id: r.id, name: r.name, tier: r.tierLabel, pureOff: r.pureOff, nights: r.nights, fridays: r.fridays, holidays: r.holidays, ot: r.overtime, maxOT: r.maxOT
        }));
        const solver = typeof window !== 'undefined' ? window.ShiftChainSolver : null;
        if (solver?.findLocalAuditFindings) {
          const findings = solver.findLocalAuditFindings(v.matrix, app.state, days) || [];
          out.auditFindings = findings.slice(0, 10).map((f) => ({
            id: f.id,
            severity: f.severity,
            category: f.category,
            titleFa: f.titleFa,
            detailFa: f.detailFa,
            infoOnly: Boolean(f.infoOnly),
            action: f.action || null
          }));
        }
      }
      return out;
    },

    execStageRulesUpdate(args, app) {
      const rules = app.state?.rules || {};
      const shifts = app.state?.shifts || {};
      const diffRows = [];
      const rulePatch = {};

      const fmtVal = (k, val) => {
        if (k === 'restAfterNight') return REST_MODE_FA[val] || val;
        if (typeof val === 'boolean') return val ? 'فعال' : 'غیرفعال';
        return String(val ?? '—');
      };

      if (typeof args.wardName === 'string' && args.wardName.trim() && args.wardName.trim() !== app.state.wardName) {
        diffRows.push({ label: RULE_LABELS_FA.wardName, before: app.state.wardName || '—', after: args.wardName.trim() });
      }

      const ruleKeys = [
        'restAfterNight', 'maxConsecNights', 'maxConsecWork', 'maxConsecOff',
        'minSenior', 'maxNovice', 'workloadPolicy', 'allowOpenSlot',
        'allowED', 'allowDN', 'allowEN', 'combinedRequireApproval',
        'forbidEveningToMorning', 'requireShiftSupervisor', 'restrictCombinedToGroup5',
        'annualLeaveQuota'
      ];
      for (const k of ruleKeys) {
        if (args[k] === undefined || args[k] === null) continue;
        const cur = rules[k];
        if (cur !== args[k]) {
          rulePatch[k] = args[k];
          diffRows.push({
            label: RULE_LABELS_FA[k] || k,
            before: fmtVal(k, cur),
            after: fmtVal(k, args[k])
          });
        }
      }

      const shiftPatches = Array.isArray(args.shiftStaffing) ? args.shiftStaffing : [];
      for (const sp of shiftPatches) {
        const sc = String(sp?.shift || '').toUpperCase();
        if (!['M', 'E', 'N', 'L'].includes(sc)) continue;
        const curSh = shifts[sc] || {};
        const lbl = LIVE_SHIFT_LABELS[sc] || sc;
        if (sp.enabled !== undefined && Boolean(sp.enabled) !== Boolean(curSh.enabled)) {
          diffRows.push({ label: `وضعیت شیفت ${lbl}`, before: curSh.enabled ? 'فعال' : 'خاموش', after: sp.enabled ? 'فعال' : 'خاموش' });
        }
        if (sp.normalCount !== undefined && Number(sp.normalCount) !== Number(curSh.normalCount)) {
          diffRows.push({ label: `تعداد عادی ${lbl}`, before: String(curSh.normalCount ?? 0), after: String(Number(sp.normalCount)) });
        }
        if (sp.holidayCount !== undefined && Number(sp.holidayCount) !== Number(curSh.holidayCount)) {
          diffRows.push({ label: `تعداد تعطیل ${lbl}`, before: String(curSh.holidayCount ?? 0), after: String(Number(sp.holidayCount)) });
        }
        if (sp.hours !== undefined && Number(sp.hours) !== Number(curSh.hours)) {
          diffRows.push({ label: `ساعت شیفت ${lbl}`, before: String(curSh.hours ?? 0), after: String(Number(sp.hours)) });
        }
      }

      const ov = args.dailyOverride;
      if (ov && Number(ov.dayNum) > 0) {
        const dn = Number(ov.dayNum);
        const curOv = app.state?.dailyOverrides?.[dn] || null;
        if (ov.clear) {
          if (curOv) diffRows.push({ label: `استثنای روز ${dn}`, before: JSON.stringify(curOv), after: 'حذف استثنا' });
        } else {
          const nextOv = { ...(curOv || {}) };
          for (const sc of ['M', 'E', 'N', 'L']) {
            if (ov[sc] !== undefined && ov[sc] !== null) nextOv[sc] = Math.max(0, Number(ov[sc]));
          }
          diffRows.push({ label: `ظرفیت اختصاصی روز ${dn}`, before: curOv ? `ص${curOv.M ?? '-'} ع${curOv.E ?? '-'} ش${curOv.N ?? '-'}` : 'پیش‌فرض', after: `ص${nextOv.M ?? '-'} ع${nextOv.E ?? '-'} ش${nextOv.N ?? '-'}` });
        }
      }

      const nextWardName = (typeof args.wardName === 'string' && args.wardName.trim()) ? args.wardName.trim() : null;
      return this.stageStructuralPlan({
        titleFa: args.titleFa || 'به‌روزرسانی قوانین و ظرفیت بخش',
        categoryFa: 'قوانین و تنظیمات بخش',
        diffRows,
        noteFa: 'پس از اعمال، می‌توانید در صورت نیاز گزینه «تولید مجدد برنامه» را اجرا کنید تا جدول جدید بر اساس قوانین تازه ساخته شود.',
        applyFn: () => {
          if (nextWardName) app.state.wardName = nextWardName;
          if (!app.state.rules) app.state.rules = {};
          Object.assign(app.state.rules, rulePatch);
          if (!app.state.shifts) app.state.shifts = {};
          for (const sp of shiftPatches) {
            const sc = String(sp?.shift || '').toUpperCase();
            if (!['M', 'E', 'N', 'L'].includes(sc)) continue;
            if (!app.state.shifts[sc]) app.state.shifts[sc] = { enabled: true, normalCount: 0, holidayCount: 0, hours: sc === 'N' || sc === 'L' ? 13 : 7 };
            if (sp.enabled !== undefined) app.state.shifts[sc].enabled = Boolean(sp.enabled);
            if (sp.normalCount !== undefined) app.state.shifts[sc].normalCount = Math.max(0, Math.round(Number(sp.normalCount)));
            if (sp.holidayCount !== undefined) app.state.shifts[sc].holidayCount = Math.max(0, Math.round(Number(sp.holidayCount)));
            if (sp.hours !== undefined) app.state.shifts[sc].hours = Math.max(1, Number(sp.hours));
          }
          if (ov && Number(ov.dayNum) > 0) {
            const dn = Number(ov.dayNum);
            if (!app.state.dailyOverrides) app.state.dailyOverrides = {};
            if (ov.clear) delete app.state.dailyOverrides[dn];
            else {
              const nextOv = { ...(app.state.dailyOverrides[dn] || {}) };
              for (const sc of ['M', 'E', 'N', 'L']) {
                if (ov[sc] !== undefined && ov[sc] !== null) nextOv[sc] = Math.max(0, Math.round(Number(ov[sc])));
              }
              app.state.dailyOverrides[dn] = nextOv;
            }
          }
          app.scheduleStale = true;
          app.bindInputsFromState?.();
          app.renderConflictPreview?.();
          app.updateHeaderMeta?.();
          app.saveState?.(false);
        }
      });
    },

    execStageStaffChange(args, app) {
      const op = String(args.operation || '').trim();
      const nurses = app.state?.nurses || [];
      const diffRows = [];

      if (op === 'add') {
        const name = String(args.name || '').trim().slice(0, 60);
        if (!name) return { ok: false, error: 'برای افزودن پرستار، نام کامل لازم است.' };
        const tier = ['head', 'staff', 'senior', 'regular', 'tarhi', 'novice'].includes(args.tier) ? args.tier : 'regular';
        const habitGroup = args.habitGroup ? Math.max(1, Math.min(5, Number(args.habitGroup))) : 3;
        const shiftPattern = ['M', 'E', 'N', 'ME', 'MN', 'EN', 'MEN'].includes(args.shiftPattern) ? args.shiftPattern : (args.fixedMorning ? 'M' : (args.exemptNight ? 'ME' : 'MEN'));
        const maxOvertime = args.maxOvertime !== undefined ? Math.max(0, Number(args.maxOvertime)) : 120;
        const targetHours = args.targetHours !== undefined ? Math.max(20, Math.min(300, Number(args.targetHours))) : 154;
        const reductionHours = args.reductionHours !== undefined ? Math.max(0, Math.min(60, Number(args.reductionHours))) : 0;
        diffRows.push({ label: 'افزودن پرستار جدید', before: '—', after: `${name} (${TIER_LABELS_FA[tier] || tier})` });
        diffRows.push({ label: 'گروه هم‌رده و الگو', before: '—', after: `گروه ${habitGroup} · ${shiftPattern}` });
        diffRows.push({ label: 'موظفی / سقف اضافه‌کار', before: '—', after: `${targetHours} س / ${maxOvertime} س` });
        return this.stageStructuralPlan({
          titleFa: args.titleFa || `افزودن ${name}`,
          categoryFa: 'مدیریت کادر بخش',
          diffRows,
          noteFa: 'پرستار جدید به لیست کادر اضافه می‌شود؛ پس از آن می‌توانید برنامه را بازتولید کنید.',
          applyFn: () => {
            const newId = 'n_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
            app.state.nurses.push({
              id: newId,
              name,
              tier,
              habitGroup,
              shiftPattern,
              targetHoursMode: args.targetHours !== undefined ? 'manual' : 'auto',
              targetHours,
              maxOvertime,
              maxCombinedPerMonth: args.maxCombinedPerMonth !== undefined ? Number(args.maxCombinedPerMonth) : 2,
              reductionHours,
              employmentType: String(args.employmentType || '').slice(0, 24),
              education: String(args.education || '').slice(0, 30),
              seniority: String(args.seniority || '').slice(0, 12),
              strictOnlyCombinedEN: Boolean(args.strictOnlyCombinedEN),
              flags: {
                exemptNight: Boolean(args.exemptNight || shiftPattern === 'M' || shiftPattern === 'ME' || args.clinicNurse),
                fixedMorning: Boolean(args.fixedMorning || shiftPattern === 'M'),
                clinicNurse: Boolean(args.clinicNurse),
                longWorker: Boolean(args.longWorker)
              }
            });
            app.scheduleStale = true;
            app.renderNurseList?.();
            app.populateReqNurseSelect?.();
            app.renderConflictPreview?.();
            app.updateHeaderMeta?.();
            app.saveState?.(false);
          }
        });
      }

      const nid = this.resolveNurseId(args.nurseId || args.name, app);
      const nurse = nurses.find((n) => n.id === nid);
      if (!nurse) return { ok: false, error: `پرستار «${args.nurseId || args.name || ''}» در لیست کادر پیدا نشد.` };

      if (op === 'remove') {
        diffRows.push({ label: 'حذف پرستار از بخش', before: `${nurse.name} (${TIER_LABELS_FA[nurse.tier] || nurse.tier})`, after: 'حذف‌شده' });
        return this.stageStructuralPlan({
          titleFa: args.titleFa || `حذف ${nurse.name}`,
          categoryFa: 'مدیریت کادر بخش',
          diffRows,
          noteFa: 'تمام درخواست‌ها و قفل‌های این پرستار نیز حذف می‌شود (با دکمه بازگشت قابل بازیابی است).',
          applyFn: () => {
            app.state.nurses = (app.state.nurses || []).filter((x) => x.id !== nid);
            if (app.state.requests) delete app.state.requests[nid];
            if (app.state.locks) delete app.state.locks[nid];
            if (app.state.leaves) delete app.state.leaves[nid];
            if (app.state.specialRules) delete app.state.specialRules[nid];
            app.scheduleStale = true;
            app.renderNurseList?.();
            app.populateReqNurseSelect?.();
            app.renderRequestCalendar?.();
            app.renderConflictPreview?.();
            app.updateHeaderMeta?.();
            app.saveState?.(false);
          }
        });
      }

      if (op === 'set_special_rule') {
        const text = String(args.specialRuleText || args.titleFa || '').trim();
        if (!text) return { ok: false, error: 'متن قانون ویژه فردی خالی است.' };
        const prevCount = Array.isArray(app.state?.specialRules?.[nid]) ? app.state.specialRules[nid].length : 0;
        diffRows.push({ label: `قانون ویژه ${nurse.name}`, before: `${prevCount} قانون ثبت‌شده`, after: text });
        return this.stageStructuralPlan({
          titleFa: args.titleFa || `قانون ویژه ${nurse.name}`,
          categoryFa: 'قانون ویژه فردی',
          diffRows,
          applyFn: () => {
            if (!app.state.specialRules) app.state.specialRules = {};
            if (!Array.isArray(app.state.specialRules[nid])) app.state.specialRules[nid] = [];
            app.state.specialRules[nid].push({
              id: `sr_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
              type: args.specialRuleType || 'note',
              shift: args.specialRuleShift || undefined,
              weekdays: Array.isArray(args.specialRuleWeekdays) ? args.specialRuleWeekdays : undefined,
              rawText: text,
              createdAt: Date.now()
            });
            app.scheduleStale = true;
            app.saveState?.(false);
            window.ShiftAI?.renderActiveSpecialRules?.();
          }
        });
      }

      if (op === 'clear_special_rules') {
        const prevCount = Array.isArray(app.state?.specialRules?.[nid]) ? app.state.specialRules[nid].length : 0;
        if (!prevCount) return { ok: true, opsCount: 0, messageFa: `${nurse.name} قانون ویژه فعالی ندارد.` };
        diffRows.push({ label: `پاک‌سازی قوانین ویژه ${nurse.name}`, before: `${prevCount} قانون`, after: '۰ قانون' });
        return this.stageStructuralPlan({
          titleFa: args.titleFa || `حذف قوانین ویژه ${nurse.name}`,
          categoryFa: 'قانون ویژه فردی',
          diffRows,
          applyFn: () => {
            if (app.state.specialRules) delete app.state.specialRules[nid];
            app.scheduleStale = true;
            app.saveState?.(false);
            window.ShiftAI?.renderActiveSpecialRules?.();
          }
        });
      }

      // op === 'update'
      const fieldUpdates = {};
      if (args.name && String(args.name).trim() !== nurse.name) {
        fieldUpdates.name = String(args.name).trim().slice(0, 60);
        diffRows.push({ label: 'نام پرستار', before: nurse.name, after: fieldUpdates.name });
      }
      if (args.tier && args.tier !== nurse.tier) {
        fieldUpdates.tier = args.tier;
        diffRows.push({ label: 'نقش/رده', before: TIER_LABELS_FA[nurse.tier] || nurse.tier, after: TIER_LABELS_FA[args.tier] || args.tier });
      }
      if (args.habitGroup !== undefined && Number(args.habitGroup) !== Number(nurse.habitGroup)) {
        fieldUpdates.habitGroup = Math.max(1, Math.min(5, Number(args.habitGroup)));
        diffRows.push({ label: 'گروه هم‌رده', before: String(nurse.habitGroup || 0), after: String(fieldUpdates.habitGroup) });
      }
      if (args.shiftPattern && args.shiftPattern !== nurse.shiftPattern) {
        fieldUpdates.shiftPattern = args.shiftPattern;
        diffRows.push({ label: 'الگوی مجاز شیفت', before: nurse.shiftPattern || 'MEN', after: args.shiftPattern });
      }
      if (args.targetHours !== undefined && Number(args.targetHours) !== Number(nurse.targetHours)) {
        fieldUpdates.targetHours = Math.max(20, Math.min(300, Number(args.targetHours)));
        fieldUpdates.targetHoursMode = 'manual';
        diffRows.push({ label: 'موظفی ماهانه', before: `${nurse.targetHours ?? 0} س`, after: `${fieldUpdates.targetHours} س` });
      }
      if (args.maxOvertime !== undefined && Number(args.maxOvertime) !== Number(nurse.maxOvertime)) {
        fieldUpdates.maxOvertime = Math.max(0, Math.min(200, Number(args.maxOvertime)));
        diffRows.push({ label: 'سقف اضافه‌کار', before: `${nurse.maxOvertime ?? 120} س`, after: `${fieldUpdates.maxOvertime} س` });
      }
      if (args.reductionHours !== undefined && Number(args.reductionHours) !== Number(nurse.reductionHours)) {
        fieldUpdates.reductionHours = Math.max(0, Math.min(60, Number(args.reductionHours)));
        diffRows.push({ label: 'تقلیل ساعت', before: `${nurse.reductionHours ?? 0} س`, after: `${fieldUpdates.reductionHours} س` });
      }
      if (args.maxCombinedPerMonth !== undefined && Number(args.maxCombinedPerMonth) !== Number(nurse.maxCombinedPerMonth)) {
        fieldUpdates.maxCombinedPerMonth = Math.max(0, Number(args.maxCombinedPerMonth));
        diffRows.push({ label: 'سقف ترکیبی ماهانه', before: String(nurse.maxCombinedPerMonth ?? 2), after: String(fieldUpdates.maxCombinedPerMonth) });
      }
      if (args.strictOnlyCombinedEN !== undefined && Boolean(args.strictOnlyCombinedEN) !== Boolean(nurse.strictOnlyCombinedEN)) {
        fieldUpdates.strictOnlyCombinedEN = Boolean(args.strictOnlyCombinedEN);
        diffRows.push({ label: 'فقط شیفت EN ترکیبی', before: nurse.strictOnlyCombinedEN ? 'بله' : 'خیر', after: fieldUpdates.strictOnlyCombinedEN ? 'بله' : 'خیر' });
      }
      const flagUpdates = {};
      for (const fk of ['exemptNight', 'fixedMorning', 'clinicNurse', 'longWorker']) {
        if (args[fk] !== undefined && Boolean(args[fk]) !== Boolean(nurse.flags?.[fk])) {
          flagUpdates[fk] = Boolean(args[fk]);
          const fLbl = { exemptNight: 'معاف از شب', fixedMorning: 'ثابت صبح', clinicNurse: 'پرستار کلینیک', longWorker: 'لانگ‌کار' }[fk];
          diffRows.push({ label: fLbl, before: nurse.flags?.[fk] ? 'فعال' : 'غیرفعال', after: flagUpdates[fk] ? 'فعال' : 'غیرفعال' });
        }
      }

      return this.stageStructuralPlan({
        titleFa: args.titleFa || `ویرایش مشخصات ${nurse.name}`,
        categoryFa: 'مدیریت کادر بخش',
        diffRows,
        applyFn: () => {
          const target = (app.state.nurses || []).find((x) => x.id === nid);
          if (!target) return;
          Object.assign(target, fieldUpdates);
          if (Object.keys(flagUpdates).length) {
            target.flags = { ...(target.flags || {}), ...flagUpdates };
          }
          app.scheduleStale = true;
          app.renderNurseList?.();
          app.populateReqNurseSelect?.();
          app.renderConflictPreview?.();
          app.updateHeaderMeta?.();
          app.saveState?.(false);
        }
      });
    },

    execStageRequestsAndLocks(args, app) {
      const days = app.getDays?.() || [];
      const maxDay = days.length || 30;
      const targets = this.resolveScopeNurses(args.scope, args.nurseId, app);
      if (!targets.length) {
        return { ok: false, error: 'هیچ پرستاری مطابق درخواست برای ثبت گروهی پیدا نشد.' };
      }
      const start = Math.max(1, Math.min(maxDay, Number(args.dayStart) || 1));
      const end = Math.max(start, Math.min(maxDay, Number(args.dayEnd) || (args.dayStart ? start : maxDay)));
      const weekdays = Array.isArray(args.weekdays) && args.weekdays.length ? new Set(args.weekdays.map(Number)) : null;
      const holidaysOnly = Boolean(args.holidaysOnly);
      const rawBrush = String(args.brush || 'OFF_MANDATORY').trim();
      const brush = rawBrush === 'LEAVE' ? 'LEAVE_ANNUAL' : rawBrush;

      const selectedDays = days.filter((d) => {
        if (d.dayNum < start || d.dayNum > end) return false;
        if (weekdays && !weekdays.has(d.dow)) return false;
        if (holidaysOnly && !d.isHoliday) return false;
        return true;
      });
      if (!selectedDays.length) {
        return { ok: false, error: 'هیچ روزی در بازه و شرط مشخص‌شده وجود ندارد.' };
      }

      const diffRows = [];
      for (const n of targets) {
        for (const d of selectedDays) {
          const prevKey = getBrushKeyForCell(app.state, n.id, d.dayNum);
          const nextKey = brush === 'CLEAR' ? '' : brush;
          if (prevKey !== nextKey) {
            diffRows.push({
              label: `${n.name} · روز ${d.dayNum}`,
              before: BRUSH_LABELS_FA[prevKey] || 'خالی',
              after: BRUSH_LABELS_FA[nextKey] || 'پاک‌سازی'
            });
          }
        }
      }

      return this.stageStructuralPlan({
        titleFa: args.titleFa || `ثبت گروهی ${BRUSH_LABELS_FA[brush] || brush}`,
        categoryFa: 'درخواست‌ها و قفل‌ها',
        diffRows,
        applyFn: () => {
          for (const n of targets) {
            for (const d of selectedDays) {
              applyBrushToCell(app.state, n.id, d.dayNum, brush);
            }
          }
          app.scheduleStale = true;
          app.renderRequestCalendar?.();
          app.saveState?.(false);
        }
      });
    },

    execManageCarryoverTemplates(args, app) {
      const action = String(args.action || '').trim();
      const days = app.getDays?.() || [];
      const v = app.getActiveVariant?.();
      const templates = readJson(TEMPLATES_KEY, []);

      if (action === 'list_templates') {
        const snap = readJson(CARRYOVER_KEY, null);
        return {
          ok: true,
          templates: templates.map((t) => ({ id: t.id, title: t.title, nursesCount: t.nursesCount || 0 })),
          hasCarryoverSnapshot: Boolean(snap),
          carryoverMeta: snap ? `${snap.wardName} · ${monthNameFa(snap.jMonth)} ${snap.jYear}` : null
        };
      }

      if (action === 'save_carryover') {
        if (!v) return { ok: false, error: 'برای ذخیره اسنپ‌شات پایان ماه، ابتدا برنامه را تولید کنید.' };
        return this.stageStructuralPlan({
          titleFa: 'ذخیره اسنپ‌شات پایان ماه (Carryover)',
          categoryFa: 'چرخش بین ماه‌ها',
          diffRows: [{ label: 'اسنپ‌شات پایان ماه', before: readJson(CARRYOVER_KEY, null) ? 'اسنپ‌شات قبلی' : 'ندارد', after: `${app.state.wardName} · ${monthNameFa(app.state.jMonth)} ${app.state.jYear}` }],
          applyFn: () => {
            const snap = ShiftStudioPure.computeCarryoverSnapshot(app.state, v, days);
            writeJson(CARRYOVER_KEY, snap);
            window.ShiftStudio?.renderTemplatesPanel?.();
            window.ShiftStudio?.renderHomeTiles?.();
          }
        });
      }

      if (action === 'apply_carryover') {
        const snap = readJson(CARRYOVER_KEY, null);
        if (!snap) return { ok: false, error: 'اسنپ‌شات پایان ماه قبلی یافت نشد.' };
        return this.stageStructuralPlan({
          titleFa: 'اعمال چرخش ماه قبل روی ماه جاری',
          categoryFa: 'چرخش بین ماه‌ها',
          diffRows: [{ label: 'انتقال استراحت پساشب و سوابق عدالت', before: 'ماه جدید بدون سابقه', after: `از ${monthNameFa(snap.jMonth)} ${snap.jYear} (${snap.nurseCount} پرستار)` }],
          applyFn: () => {
            ShiftStudioPure.applyCarryoverToMonth(app.state, snap, days);
            app.scheduleStale = true;
            app.saveState?.(false);
            app.renderRequestCalendar?.();
            window.ShiftStudio?.renderBatchMatrix?.();
          }
        });
      }

      if (action === 'save_template') {
        if (!v) return { ok: false, error: 'ابتدا باید یک برنامه شیفت تولید شود.' };
        const title = String(args.templateTitle || `قالب ${app.state.wardName || ''} ${monthNameFa(app.state.jMonth)}`).trim().slice(0, 60);
        return this.stageStructuralPlan({
          titleFa: `ذخیره قالب «${title}»`,
          categoryFa: 'قالب‌های برنامه',
          diffRows: [{ label: 'قالب جدید', before: `${templates.length} قالب`, after: `${templates.length + 1} قالب (${title})` }],
          applyFn: () => {
            const cur = readJson(TEMPLATES_KEY, []);
            cur.unshift({
              id: `tpl_${Date.now()}`,
              title,
              wardName: app.state.wardName,
              nursesCount: (app.state.nurses || []).length,
              matrix: cloneDeep(v.matrix),
              createdAt: Date.now()
            });
            writeJson(TEMPLATES_KEY, cur.slice(0, 20));
            window.ShiftStudio?.renderTemplatesPanel?.();
          }
        });
      }

      if (action === 'apply_template') {
        const tpl = templates.find((t) => t.id === args.templateId || (args.templateTitle && String(t.title).includes(args.templateTitle))) || templates[0];
        if (!tpl) return { ok: false, error: 'هیچ قالبی برای اعمال یافت نشد.' };
        if (!v) return { ok: false, error: 'ابتدا یک برنامه اولیه تولید کنید تا قالب روی آن اعمال شود.' };
        return this.stageStructuralPlan({
          titleFa: `اعمال قالب «${tpl.title}»`,
          categoryFa: 'قالب‌های برنامه',
          diffRows: [{ label: 'اعمال قالب با حفظ قفل‌ها', before: v.label || 'برنامه فعلی', after: tpl.title }],
          applyFn: () => {
            window.ShiftStudio?.applyTemplate?.(tpl.id);
          }
        });
      }

      if (action === 'delete_template') {
        const tpl = templates.find((t) => t.id === args.templateId || (args.templateTitle && String(t.title).includes(args.templateTitle)));
        if (!tpl) return { ok: false, error: 'قالب مورد نظر یافت نشد.' };
        return this.stageStructuralPlan({
          titleFa: `حذف قالب «${tpl.title}»`,
          categoryFa: 'قالب‌های برنامه',
          diffRows: [{ label: 'حذف قالب', before: tpl.title, after: 'حذف‌شده' }],
          applyFn: () => {
            window.ShiftStudio?.deleteTemplate?.(tpl.id);
          }
        });
      }

      return { ok: false, error: `عملیات چرخش/قالب ناشناخته: ${action}` };
    },

    execStageRosterChanges(args, app) {
      const v = app.getActiveVariant?.();
      if (!v) {
        return { ok: false, error: 'هنوز برنامه شیفت تولید نشده است. ابتدا با app_control و generate_roster برنامه را بسازید.' };
      }
      const solver = window.ShiftChainSolver;
      if (!solver?.solveActions) {
        return { ok: false, error: 'موتور حل ایمن (ShiftChainSolver) در دسترس نیست.' };
      }
      const days = app.getDays?.() || [];
      const rawActions = Array.isArray(args.actions) ? args.actions : [];
      const normalized = rawActions.map((a) => this.normalizeShiftAction(a, app)).filter(Boolean);
      if (!normalized.length) {
        return { ok: false, error: 'هیچ عملیات معتبری برای اعمال ارسال نشد.' };
      }
      const titleFa = String(args.titleFa || args.summaryFa || 'پیش‌نمایش تغییر صوتی').trim().slice(0, 72);
      const solverMode = ['strict', 'balanced', 'creative', 'relax_soft'].includes(args.solverMode) ? args.solverMode : 'creative';
      const plan = solver.solveActions(v.matrix, normalized, app.state, days, {
        titleFa,
        sourceTool: 'voice',
        solverMode
      });
      const ops = Array.isArray(plan?.ops) ? plan.ops : [];
      const blockingRulesFa = Array.isArray(plan?.blockingRulesFa) ? plan.blockingRulesFa : [];
      if (!ops.length) {
        const why = [...(plan?.stepsFa || []), ...(plan?.softNotesFa || []), ...blockingRulesFa].filter(Boolean).join(' · ')
          || 'برنامه از قبل مطابق این درخواست است یا تغییری بدون نقض قوانین سخت بخش پیدا نشد.';
        this.pushLiveLog('ai', `نتیجه بررسی «${titleFa}»: ${why}`, true);
        this.render();
        return {
          ok: true,
          opsCount: 0,
          messageFa: why,
          blockingRulesFa,
          solverModeUsed: plan?.solverModeUsed || solverMode,
          needsConfirmation: false
        };
      }
      this.pendingPlan = { ...plan, kind: 'roster', sourceActions: normalized };
      this.showScenarioDiff = false;
      this.lastProposal = null;
      this.lastAppliedInfo = null;
      this.liveStatus = (plan.scenarios?.length > 1)
        ? `${plan.scenarios.length} سناریو آماده انتخاب و تأیید شماست`
        : 'پیش‌نمایش آماده تأیید شماست';
      if (window.SupervisorAI) {
        window.SupervisorAI.pendingPlan = { ...plan, sourceActions: normalized };
      }
      this.render();
      const scenariosSummary = (Array.isArray(plan.scenarios) ? plan.scenarios : []).map((sc, idx) => ({
        index: idx,
        titleFa: sc.labelFa,
        riskLevel: sc.riskLevel,
        opsCount: sc.opsCount,
        fairnessScore: sc.fairnessScore,
        fairnessDelta: sc.fairnessDelta,
        otDelta: sc.otDelta,
        openSlotsDelta: sc.openSlotsDelta,
        relaxedRulesFa: sc.relaxedRulesFa || [],
        recommended: Boolean(sc.recommended)
      }));
      return {
        ok: true,
        opsCount: ops.length,
        titleFa,
        solverModeUsed: plan?.solverModeUsed || solverMode,
        needsConfirmation: true,
        selectedScenarioIdx: Number(plan.selectedScenarioIdx) || 0,
        scenarios: scenariosSummary,
        blockingRulesFa,
        changedCells: ops.slice(0, 12).map((o) => ({
          day: o.dayNum,
          nurse: o.nurseName || o.nurseId,
          from: LIVE_SHIFT_LABELS[o.oldShift] || o.oldShift,
          to: LIVE_SHIFT_LABELS[o.newShift] || o.newShift
        })),
        beforeMetrics: plan.beforeMetrics || {},
        afterMetrics: plan.afterMetrics || {},
        notesFa: [...(plan.stepsFa || []), ...(plan.softNotesFa || [])].slice(0, 4)
      };
    },

    retryWithDeeperSolver(nextMode = 'creative') {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      const solver = typeof window !== 'undefined' ? window.ShiftChainSolver : null;
      const actions = this.pendingPlan?.sourceActions;
      if (!app || !v || !solver?.solveActions || !Array.isArray(actions) || !actions.length) return;
      const mode = ['strict', 'balanced', 'creative', 'relax_soft'].includes(nextMode) ? nextMode : 'creative';
      const titleFa = String(this.pendingPlan?.titleFa || 'جستجوی عمیق راه‌حل‌ساز').replace(/^دست بازتر · /, '');
      const plan = solver.solveActions(v.matrix, actions, app.state, app.getDays?.() || [], {
        titleFa: `دست بازتر · ${titleFa}`,
        sourceTool: 'voice',
        solverMode: mode
      });
      if (!plan?.ops?.length) {
        this.pushLiveLog('ai', 'با جستجوی بازتر هم تغییر جدیدی بدون شکستن قوانین ایمنی پیدا نشد.', true);
        this.render();
        return;
      }
      this.pendingPlan = { ...plan, kind: 'roster', sourceActions: actions };
      this.showScenarioDiff = false;
      if (window.SupervisorAI) window.SupervisorAI.pendingPlan = this.pendingPlan;
      this.render();
    },

    selectPreviewScenario(idx) {
      const solver = window.ShiftChainSolver;
      if (!this.pendingPlan || this.pendingPlan.kind !== 'roster' || !solver?.selectScenario) return;
      const next = solver.selectScenario(this.pendingPlan, idx);
      if (!next) return;
      this.pendingPlan = { ...next, kind: 'roster' };
      if (window.SupervisorAI) {
        window.SupervisorAI.pendingPlan = next;
      }
      this.render();
    },

    toggleScenarioDiff() {
      this.showScenarioDiff = !this.showScenarioDiff;
      this.render();
    },

    applyStagedScenario(idx) {
      const app = getApp();
      if (!app || !this.pendingPlan) return;
      const res = this.applyStagedPlanInternal(app, idx);
      if (res.ok) {
        const countPart = res.opsCount ? ` (${res.opsCount} مورد)` : '';
        this.pushLiveLog('ai', `اعمال شد: ${res.titleFa}${countPart}.`, true);
        this.render();
      }
    },

    applyStagedPlan() {
      const app = getApp();
      if (!app || !this.pendingPlan) return;
      const res = this.applyStagedPlanInternal(app);
      if (res.ok) {
        const countPart = res.opsCount ? ` (${res.opsCount} مورد)` : '';
        this.pushLiveLog('ai', `اعمال شد: ${res.titleFa}${countPart}.`, true);
        this.render();
      }
    },

    applyStagedPlanInternal(app, scenarioIndex) {
      let plan = this.pendingPlan;
      if (!plan) {
        return { ok: false, error: 'هیچ پیش‌نمایش آماده‌ای برای اعمال وجود ندارد.' };
      }
      if (plan.kind === 'roster' && scenarioIndex !== undefined && scenarioIndex !== null && Array.isArray(plan.scenarios) && plan.scenarios.length) {
        const solver = (typeof window !== 'undefined' && window.ShiftChainSolver) ? window.ShiftChainSolver : null;
        if (solver?.selectScenario) {
          plan = { ...solver.selectScenario(plan, scenarioIndex), kind: 'roster' };
          this.pendingPlan = plan;
        }
      }
      if (plan.kind === 'structural') {
        const label = String(plan.titleFa || 'تغییر تنظیمی').slice(0, 60);
        const count = Array.isArray(plan.diffRows) ? plan.diffRows.length : 1;
        this._structuralUndoStack.push({ label, snap: this.captureStructuralSnapshot(app) });
        if (this._structuralUndoStack.length > 15) this._structuralUndoStack.shift();
        try {
          plan.applyFn?.();
        } catch (err) {
          this._structuralUndoStack.pop();
          return { ok: false, error: String(err?.message || 'خطا در اعمال تغییر ساختاری.') };
        }
        this.pendingPlan = null;
        this.lastProposal = null;
        this.lastAppliedInfo = { label, opsCount: count, kind: 'structural' };
        this.recordAppliedAction(label);
        window.ShiftStudio?.onAppRender?.();
        window.ShiftStudio?.renderHomeTiles?.();
        window.ShiftStudio?.renderTemplatesPanel?.();
        app.toast?.(`«${label}» با موفقیت اعمال شد.`);
        this.liveStatus = this.liveActive ? 'متصل — تغییر اعمال شد' : 'آماده شروع گفت‌وگوی زنده';
        this.pushContextUpdate();
        this.render();
        return { ok: true, applied: true, kind: 'structural', titleFa: label, opsCount: count };
      }

      const v = app.getActiveVariant?.();
      if (!v || !plan.matrix) {
        return { ok: false, error: 'هیچ پیش‌نمایش آماده‌ای برای اعمال وجود ندارد.' };
      }
      const opsCount = Array.isArray(plan.ops) ? plan.ops.length : 0;
      if (!opsCount) {
        this.pendingPlan = null;
        this.render();
        return { ok: false, error: 'تغییری در پیش‌نمایش باقی نمانده است.' };
      }
      const label = String(plan.titleFa || 'تغییرات گفت‌وگوی زنده').slice(0, 60);
      app.pushUndo?.(label);
      const cloneFn = window.SmartReplacer?.cloneMatrix;
      v.matrix = cloneFn
        ? cloneFn(plan.matrix)
        : Object.fromEntries(Object.entries(plan.matrix).map(([k, arr]) => [k, Array.isArray(arr) ? arr.slice() : arr]));
      this.pendingPlan = null;
      this.lastProposal = null;
      this.lastAppliedInfo = { label, opsCount, kind: 'roster' };
      this.recordAppliedAction(`${label} (${opsCount} سلول)`);
      if (window.SupervisorAI) {
        window.SupervisorAI.pendingPlan = null;
        window.SupervisorAI.lastAppliedUndoLabel = label;
      }
      app.refreshVariantAfterShortageChange?.(v);
      window.ShiftStudio?.onAppRender?.();
      window.SupervisorAI?.render?.();
      app.toast?.(`${opsCount} تغییر سلول از گفت‌وگوی زنده اعمال شد.`);
      this.liveStatus = this.liveActive ? 'متصل — تغییر اعمال شد' : 'آماده شروع گفت‌وگوی زنده';
      this.pushContextUpdate();
      this.render();
      return {
        ok: true,
        applied: true,
        kind: 'roster',
        titleFa: label,
        opsCount,
        afterMetrics: plan.afterMetrics || {}
      };
    },

    cancelStagedPlanInternal() {
      const had = Boolean(this.pendingPlan || this.lastProposal);
      this.pendingPlan = null;
      this.lastProposal = null;
      if (window.SupervisorAI?.pendingPlan?.sourceTool === 'voice') {
        window.SupervisorAI.pendingPlan = null;
        window.SupervisorAI.render?.();
      }
      this.liveStatus = this.liveActive ? 'متصل — صحبت کنید' : 'آماده شروع گفت‌وگوی زنده';
      this.render();
      return { ok: true, cancelled: true, hadPendingPlan: had };
    },

    undoLastApplied() {
      const app = getApp();
      if (!app) return;
      if (this.lastAppliedInfo?.kind === 'structural' && this._structuralUndoStack.length) {
        const entry = this._structuralUndoStack.pop();
        this.restoreStructuralSnapshot(entry.snap, app);
        this.lastAppliedInfo = null;
        this.pushLiveLog('ai', `تغییر «${entry.label}» با موفقیت بازگردانده شد.`, true);
        this.pushContextUpdate();
        this.render();
        return;
      }
      if (!app?.undoStack?.length) {
        this.lastAppliedInfo = null;
        this.render();
        return;
      }
      app.undo?.();
      this.lastAppliedInfo = null;
      window.ShiftStudio?.onAppRender?.();
      window.SupervisorAI?.render?.();
      this.pushLiveLog('ai', 'آخرین تغییر با موفقیت بازگردانده شد.', true);
      this.pushContextUpdate();
      this.render();
    },

    execUpdateRequestCell(args, app) {
      const nid = this.resolveNurseId(args.nurseId, app);
      const nurse = (app.state?.nurses || []).find((n) => n.id === nid);
      if (!nurse) return { ok: false, error: `پرستار «${args.nurseId || ''}» یافت نشد.` };
      const days = app.getDays?.() || [];
      const maxDay = days.length || 30;
      const start = Math.max(1, Math.min(maxDay, Number(args.dayStart) || 1));
      const end = Math.max(start, Math.min(maxDay, Number(args.dayEnd) || start));
      const brush = String(args.brush || 'OFF_MANDATORY').trim();
      app.pushUndo?.(`درخواست ${nurse.name} (روز ${start}${end > start ? '-' + end : ''})`);
      const updated = [];
      for (let d = start; d <= end; d++) {
        applyBrushToCell(app.state, nid, d, brush);
        updated.push(d);
      }
      app.saveState?.();
      window.ShiftStudio?.onAppRender?.();
      const lbl = `ثبت درخواست ${nurse.name} (روز ${start}${end > start ? ' تا ' + end : ''})`;
      app.toast?.(`درخواست ${nurse.name} برای ${updated.length} روز ثبت شد.`);
      this.lastAppliedInfo = { label: lbl, opsCount: updated.length, kind: 'roster' };
      this.recordAppliedAction(lbl);
      this.pushContextUpdate();
      this.render();
      return { ok: true, nurseId: nid, nurseName: nurse.name, brush, daysUpdated: updated };
    },

    execAppControl(args, app) {
      const action = String(args.action || '').trim();
      if (action === 'undo') {
        if (this.lastAppliedInfo?.kind === 'structural' && this._structuralUndoStack.length) {
          this.undoLastApplied();
          return { ok: true, action: 'undo', messageFa: 'آخرین تغییر تنظیمی بازگردانده شد.' };
        }
        if (!app.undoStack?.length) return { ok: false, error: 'موردی برای بازگشت وجود ندارد.' };
        app.undo?.();
        this.lastAppliedInfo = null;
        window.ShiftStudio?.onAppRender?.();
        window.SupervisorAI?.render?.();
        this.pushContextUpdate();
        this.render();
        return { ok: true, action: 'undo', messageFa: 'آخرین تغییر بازگردانده شد.' };
      }
      if (action === 'redo') {
        if (!app.redoStack?.length) return { ok: false, error: 'موردی برای تکرار وجود ندارد.' };
        app.redo?.();
        window.ShiftStudio?.onAppRender?.();
        window.SupervisorAI?.render?.();
        this.pushContextUpdate();
        this.render();
        return { ok: true, action: 'redo', messageFa: 'تغییر مجدداً اعمال شد.' };
      }
      if (action === 'save') {
        app.saveState?.(true);
        return { ok: true, action: 'save', messageFa: 'برنامه ذخیره شد.' };
      }
      if (action === 'open_view') {
        const view = String(args.view || 'roster').trim();
        window.ShiftStudio?.goView?.(view, false);
        return { ok: true, action: 'open_view', view };
      }
      if (action === 'select_variant') {
        const idx = Math.max(0, Math.min(2, Number(args.variantIndex) || 0));
        if (!app.variants?.[idx]) return { ok: false, error: 'گزینه انتخاب‌شده وجود ندارد.' };
        app.activeVariantIdx = idx;
        app.renderVariants?.();
        app.renderMatrix?.();
        app.renderExportPreview?.();
        window.ShiftStudio?.onAppRender?.();
        this.pushContextUpdate();
        this.render();
        return { ok: true, action: 'select_variant', variantIndex: idx, label: app.variants[idx].label || '' };
      }
      if (action === 'compare_variants') {
        const days = app.getDays?.() || [];
        const list = (app.variants || []).map((vv, idx) => {
          const { spreadByGroup } = ShiftStudioPure.computeFairnessRows(app.state, vv, days);
          return {
            index: idx,
            label: vv?.label || `گزینه ${idx + 1}`,
            openSlots: vv?.metrics?.openSlotsCount ?? 0,
            supPureOffSpread: spreadByGroup.supervisorsPureOff?.spread ?? 0,
            group5PureOffSpread: spreadByGroup.group5PureOff?.spread ?? 0
          };
        });
        return { ok: true, action: 'compare_variants', variants: list };
      }
      if (action === 'generate_roster') {
        window.ShiftStudio?.quickGenerate?.();
        setTimeout(() => {
          this.pushContextUpdate();
          this.render();
        }, 300);
        return { ok: true, action: 'generate_roster', messageFa: 'در حال تولید برنامه جدید.' };
      }
      return { ok: false, error: `فرمان کنترلی ناشناخته: ${action}` };
    },

    async execServerAiCommandInSheet(args, app) {
      const commandText = String(args.commandFa || args.commandText || '').trim();
      const summary = String(args.summaryFa || args.summary || '').trim();
      const v = app.getActiveVariant?.();
      if (!commandText) return { ok: false, error: 'متن دستور خالی است.' };
      if (!v) return { ok: false, error: 'ابتدا باید یک برنامه شیفت تولید شود.' };
      this.updateLiveStatusDOM('در حال تحلیل دقیق دستور...');
      try {
        const days = app.getDays?.() || [];
        const stats = window.ShiftSolver?.computeNurseStats
          ? window.ShiftSolver.computeNurseStats(v.matrix, app.state, days)
          : {};
        const payload = {
          message: commandText,
          ward: {
            name: app.state.wardName || 'بخش پرستاری',
            maxConsecWork: app.state.rules?.maxConsecWork ?? 5,
            maxConsecNights: app.state.rules?.maxConsecNights ?? 2,
            maxConsecOff: app.state.rules?.maxConsecOff ?? 2,
            restAfterNight: app.state.rules?.restAfterNight !== false,
            forbidED: app.state.rules?.forbidEveningToMorning !== false,
            legalOtCap: app.state.rules?.legalOtCap ?? 120
          },
          days: days.map((d) => ({ dayNum: d.dayNum, dow: d.dowFull, dowIdx: d.dow, isHoliday: Boolean(d.isHoliday) })),
          nurses: (app.state.nurses || []).map((n) => ({
            id: n.id,
            name: n.name,
            tierLabel: n.tier || '',
            habitGroup: n.habitGroup || 0,
            allowCombined: Boolean(n.allowCombined),
            ot: Number((stats[n.id]?.overtime || 0).toFixed(1)),
            maxOT: Number((stats[n.id]?.maxOvertime ?? 120).toFixed(1)),
            nights: stats[n.id]?.nights || 0,
            holidays: stats[n.id]?.holidays || 0,
            pureOff: window.ShiftChainSolver?.countPureOffs ? window.ShiftChainSolver.countPureOffs(v.matrix[n.id]) : 0
          })),
          history: this.liveLogs.slice(-6).map((m) => ({ role: m.role === 'user' ? 'user' : 'assistant', text: m.text }))
        };
        const tok = await this.getAuthToken();
        const apiBase = (typeof window !== 'undefined' && window.ShiftAuth?.getApiBase?.()) || '';
        const resp = await fetch(`${apiBase}/api/shift/ai-command`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(tok ? { Authorization: `Bearer ${tok}` } : {})
          },
          body: JSON.stringify(payload)
        });
        const data = await resp.json().catch(() => ({}));
        if (resp.status === 401 || data?.needsAuth) {
          this.needsAuth = true;
          this.errorText = data?.error || 'برای پردازش دستور، رمز ناظر هوشمند را وارد کنید.';
          this.liveStatus = 'نیاز به رمز ناظر هوشمند';
          this.render();
          return { ok: false, needsAuth: true, error: this.errorText };
        }
        const cmdPayload = data?.command || data?.result || null;
        if (!resp.ok || !data?.ok || !cmdPayload) {
          const msgErr = data?.error || `خطای سرور هوش مصنوعی (${resp.status})`;
          this.updateLiveStatusDOM('متصل — صحبت کنید');
          return { ok: false, error: msgErr };
        }
        const actions = Array.isArray(cmdPayload.actions) ? cmdPayload.actions : [];
        if (!actions.length || actions.every((a) => a?.type === 'answer_only')) {
          this.updateLiveStatusDOM('متصل — صحبت کنید');
          return { ok: true, opsCount: 0, answerFa: cmdPayload.answerFa || cmdPayload.assistantSummaryFa || '' };
        }
        return this.execStageRosterChanges({
          titleFa: summary || commandText.slice(0, 56),
          summaryFa: cmdPayload.assistantSummaryFa || summary,
          solverMode: cmdPayload.solverMode || 'creative',
          actions
        }, app);
      } catch (err) {
        this.updateLiveStatusDOM('متصل — صحبت کنید');
        return { ok: false, error: String(err?.message || 'ارتباط با تحلیلگر سرور برقرار نشد.') };
      }
    },

    clearHeartbeat() {
      if (this._heartbeatTimer) {
        clearInterval(this._heartbeatTimer);
        this._heartbeatTimer = null;
      }
    },

    startHeartbeat() {
      this.clearHeartbeat();
      this._heartbeatTimer = setInterval(() => {
        if (this.ws && this.ws.readyState === WebSocket.OPEN) {
          try { this.ws.send(JSON.stringify({ type: 'ping' })); } catch (_) {}
        }
      }, 18000);
    },

    clearReconnectTimer() {
      if (this._reconnectTimer) {
        clearTimeout(this._reconnectTimer);
        this._reconnectTimer = null;
      }
    },

    clearStableConnTimer() {
      if (this._stableConnTimer) {
        clearTimeout(this._stableConnTimer);
        this._stableConnTimer = null;
      }
    },

    armStableConnTimer() {
      this.clearStableConnTimer();
      this._stableConnTimer = setTimeout(() => {
        if (this.liveActive && !this.reconnecting && this.ws && this.ws.readyState === WebSocket.OPEN) {
          this.reconnectAttempts = 0;
          this._lastDisconnectReason = '';
        }
      }, 10000);
    },

    async ensureMicStream() {
      const liveTrack = this.inputStream?.getAudioTracks?.().find((t) => t.readyState === 'live');
      if (liveTrack) return true;
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        this.inputStream = stream;
        const track = stream.getAudioTracks?.()[0];
        if (track) {
          track.onended = () => {
            if (this.liveActive && !this.userRequestedStop) {
              this.reacquireMicSilently();
            }
          };
        }
        return true;
      } catch (_) {
        return false;
      }
    },

    async reacquireMicSilently() {
      this.updateLiveStatusDOM('در حال فعال‌سازی مجدد میکروفون...');
      const ok = await this.ensureMicStream();
      if (ok && this.liveActive) {
        if (this.inputProc) { try { this.inputProc.disconnect(); } catch (_) {} this.inputProc = null; }
        if (this.inputSrc) { try { this.inputSrc.disconnect(); } catch (_) {} this.inputSrc = null; }
        if (this.inputCtx) { try { this.inputCtx.close(); } catch (_) {} this.inputCtx = null; }
        this.startPcmCapture();
        this.updateLiveStatusDOM('متصل — میکروفون مجدداً فعال شد');
      } else if (!this.userRequestedStop) {
        this.errorText = 'دسترسی میکروفون قطع شد. می‌توانید از تایپ یا دکمه شروع مجدد استفاده کنید.';
        this.render();
      }
    },

    scheduleReconnect(reason = '') {
      if (this.userRequestedStop || this.needsAuth) return;
      const cleanReason = String(reason || '').trim();
      if (cleanReason && !/^(ws_error|ws_close|upstream_closed|network_blip)$/i.test(cleanReason)) {
        this._lastDisconnectReason = cleanReason;
      }
      // Deduplicate rapid back-to-back calls (e.g. ws.onerror followed immediately by ws.onclose)
      if (this._reconnectTimer) return;
      if (this.reconnectAttempts >= this.maxReconnectAttempts) {
        this.clearStableConnTimer();
        this.reconnecting = false;
        const detail = this._lastDisconnectReason ? ` (${this._lastDisconnectReason})` : '';
        this.errorText = `ارتباط صوتی قطع شد${detail}. تاریخچه مکالمه حفظ شده است؛ برای ادامه دوباره شروع را بزنید.`;
        this.stopLive(true, true);
        return;
      }
      this.clearHeartbeat();
      this.clearStableConnTimer();
      this.reconnecting = true;
      this.reconnectAttempts += 1;
      const delays = [900, 1800, 3200, 5000];
      const delay = delays[Math.min(this.reconnectAttempts - 1, delays.length - 1)];
      this.updateLiveStatusDOM(`در حال اتصال مجدد (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
      const ind = document.getElementById('stLiveIndicator');
      if (ind) {
        ind.classList.remove('is-live');
        ind.classList.add('is-reconnecting');
      }
      this._reconnectTimer = setTimeout(() => {
        this._reconnectTimer = null;
        if (this.userRequestedStop || !this.isOpen || this.mode !== 'live') return;
        this.openLiveSocket(true, cleanReason);
      }, delay);
    },

    async startLive() {
      this.userRequestedStop = false;
      this.reconnecting = false;
      this.reconnectAttempts = 0;
      this.resumeHandle = '';
      this._lastDisconnectReason = '';
      this.clearStableConnTimer();
      this.clearReconnectTimer();
      this.errorText = '';
      this.needsAuth = false;
      this.ensureActiveSession();
      this.liveStatus = 'در حال اتصال صوتی زنده...';
      this.render();

      // Pre-unlock 24kHz playback context inside user tap gesture for mobile browsers
      try {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC && !this.outputCtx) {
          this.outputCtx = new AC({ sampleRate: 24000 });
          this.nextStartTime = this.outputCtx.currentTime;
        }
        if (this.outputCtx && this.outputCtx.state === 'suspended') {
          this.outputCtx.resume().catch(() => {});
        }
      } catch (_) {}

      const micOk = await this.ensureMicStream();
      if (!micOk) {
        this.errorText = 'اجازه دسترسی به میکروفون داده نشد.';
        this.liveStatus = 'آماده شروع گفت‌وگوی زنده';
        this.render();
        return;
      }

      this.openLiveSocket(false, '');
    },

    async openLiveSocket(isReconnect = false) {
      if (this.ws) {
        const prevWs = this.ws;
        this.ws = null;
        try {
          prevWs.onclose = null;
          prevWs.onerror = null;
          if (prevWs.readyState === WebSocket.OPEN) prevWs.send(JSON.stringify({ type: 'stop' }));
          prevWs.close();
        } catch (_) {}
      }
      const authToken = await this.getAuthToken();
      const wsUrl = this.resolveLiveWsUrl();
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      this.liveActive = true;
      let sawAuthError = false;
      let sawFatalError = false;

      ws.onopen = () => {
        let memoryText = this.getLastSessionMemory();
        if (isReconnect && this.liveLogs.length) {
          const recap = this.liveLogs.slice(-8).map((m) => `${m.role === 'user' ? 'سرپرستار' : 'دستیار'}: ${m.text}`).join(' | ');
          memoryText = `${memoryText ? memoryText + '\n' : ''}ادامه مکالمه فعال همین الان: ${recap}`.slice(0, 1700);
        }
        ws.send(JSON.stringify({
          type: 'start',
          authToken,
          voiceName: 'Puck',
          rosterSummary: this.buildRosterSummary(),
          lastSessionMemory: memoryText,
          resumeHandle: isReconnect ? (this.resumeHandle || '') : ''
        }));
      };

      ws.onmessage = async (ev) => {
        let msg = null;
        try { msg = JSON.parse(ev.data); } catch (_) { return; }
        if (msg.type === 'pong') return;
        if (msg.type === 'resumption') {
          this.resumeHandle = String(msg.handle || '');
          return;
        }
        if (msg.type === 'reconnecting') {
          this.reconnecting = true;
          this.updateLiveStatusDOM('در حال حفظ و ادامه نشست...');
          const ind = document.getElementById('stLiveIndicator');
          if (ind) { ind.classList.remove('is-live'); ind.classList.add('is-reconnecting'); }
          return;
        }
        if (msg.type === 'resumed') {
          this.reconnecting = false;
          if (msg.handle) this.resumeHandle = String(msg.handle);
          this.armStableConnTimer();
          this.updateLiveStatusDOM('متصل — ادامه مکالمه');
          const ind = document.getElementById('stLiveIndicator');
          if (ind) { ind.classList.remove('is-reconnecting'); ind.classList.add('is-live'); }
          return;
        }
        if (msg.type === 'ready') {
          this.clearThinkingWatchdog();
          this.clearReconnectTimer();
          this.reconnecting = false;
          this.needsAuth = false;
          this.errorText = '';
          this.liveStatus = (isReconnect || msg.resumed) ? 'متصل — ادامه مکالمه' : 'متصل — صحبت کنید';
          this.startHeartbeat();
          this.armStableConnTimer();
          await this.ensureMicStream();
          if (!this.inputProc) this.startPcmCapture();
          this.render();
        } else if (msg.type === 'audio' && msg.data) {
          this.clearThinkingWatchdog();
          if (this.liveStatus.includes('در حال تحلیل')) this.updateLiveStatusDOM('در حال پاسخ صوتی...');
          this.playPcm24k(msg.data);
        } else if (msg.type === 'interrupted') {
          this.clearThinkingWatchdog();
          this.clearPlaybackQueue();
          this.updateLiveStatusDOM('متصل — صحبت کنید');
        } else if (msg.type === 'turnComplete') {
          this.clearThinkingWatchdog();
          this.updateLiveStatusDOM('متصل — صحبت کنید');
          this.persistActiveSession();
        } else if (msg.type === 'thinking') {
          if (msg.busy) {
            this.updateLiveStatusDOM('در حال تحلیل و اقدام...');
            this.armThinkingWatchdog();
          } else {
            this.clearThinkingWatchdog();
            this.updateLiveStatusDOM('متصل — صحبت کنید');
          }
        } else if ((msg.type === 'inputTranscript' || msg.type === 'input_transcript') && msg.text) {
          this.pushLiveLog('user', msg.text);
        } else if ((msg.type === 'outputTranscript' || msg.type === 'output_transcript') && msg.text) {
          this.clearThinkingWatchdog();
          if (this.liveStatus.includes('در حال تحلیل')) this.updateLiveStatusDOM('در حال پاسخ...');
          this.pushLiveLog('ai', msg.text);
        } else if (msg.type === 'tool_call') {
          this.clearThinkingWatchdog();
          this.handleLiveToolCall(msg);
        } else if (msg.type === 'propose_command') {
          this.clearThinkingWatchdog();
          this.handleLiveToolCall({
            callId: msg.callId || '',
            name: 'propose_shift_command',
            args: {
              commandFa: msg.commandFa || msg.commandText || '',
              summaryFa: msg.summaryFa || msg.summary || ''
            }
          });
        } else if (msg.type === 'error') {
          this.clearThinkingWatchdog();
          if (msg.needsAuth) {
            sawAuthError = true;
            this.needsAuth = true;
            this.errorText = msg.error || msg.message || 'رمز ناظر هوشمند لازم است.';
            this.liveStatus = 'نیاز به رمز ناظر هوشمند';
            this.stopLive(true, true);
            return;
          }
          const errMsg = msg.error || msg.message || 'خطا در اتصال صوتی زنده.';
          if (msg.recoverable && !this.userRequestedStop) {
            this.scheduleReconnect(errMsg);
          } else {
            sawFatalError = true;
            this.errorText = errMsg;
            this.liveStatus = 'خطا در اتصال زنده';
            this.stopLive(true, true);
          }
        } else if (msg.type === 'closed') {
          this.clearThinkingWatchdog();
          this.clearStableConnTimer();
          if (msg.handle) this.resumeHandle = String(msg.handle);
          const closeCode = Number(msg.code || 1000);
          const closeReason = String(msg.reason || '').trim();
          if (closeReason) this._lastDisconnectReason = closeReason;
          const permanent = msg.recoverable === false || closeCode === 1003 || closeCode === 1007 || closeCode === 1008 || closeCode === 1009;
          if (!this.userRequestedStop && !permanent && !sawAuthError && !sawFatalError) {
            this.scheduleReconnect(closeReason || 'upstream_closed');
          } else {
            if (closeCode !== 1000 && !this.errorText) {
              sawFatalError = true;
              this.errorText = closeReason
                ? `اتصال گفت‌وگوی زنده بسته شد: ${closeReason}`
                : `اتصال گفت‌وگوی زنده متوقف شد (کد ${closeCode}).`;
              this.liveStatus = 'خطا در اتصال زنده';
            }
            this.stopLive(sawAuthError || sawFatalError || Boolean(this.errorText), true);
          }
        }
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        if (!this.userRequestedStop && !sawAuthError && !sawFatalError) {
          this.scheduleReconnect('ws_error');
        }
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.clearHeartbeat();
        this.clearStableConnTimer();
        if (!this.userRequestedStop && !sawAuthError && !sawFatalError && this.liveActive) {
          this.scheduleReconnect('ws_close');
        } else if (this.liveActive) {
          this.stopLive(sawAuthError || sawFatalError || Boolean(this.errorText), true);
        }
      };
      this.render();
    },

    armThinkingWatchdog() {
      this.clearThinkingWatchdog();
      this._thinkingTimer = setTimeout(() => {
        if (this.liveActive && this.liveStatus.includes('در حال تحلیل')) {
          this.updateLiveStatusDOM('متصل — دوباره بگویید یا تایپ کنید');
        }
      }, 12000);
    },

    clearThinkingWatchdog() {
      if (this._thinkingTimer) {
        clearTimeout(this._thinkingTimer);
        this._thinkingTimer = null;
      }
    },

    updateLiveStatusDOM(label) {
      this.liveStatus = label;
      const el = document.getElementById('stLiveStatusText');
      if (el) el.textContent = label;
    },

    syncLiveLogDOM() {
      const logEl = document.getElementById('stLiveLog');
      if (!logEl) {
        if (this.isOpen) this.render();
        return;
      }
      logEl.innerHTML = this.liveLogs.length
        ? this.liveLogs.map((l) => `<div class="st-tr-msg ${l.role === 'user' ? 'st-tr-user' : 'st-tr-ai'}">${esc(l.text)}</div>`).join('')
        : `<div style="color:var(--st-muted); font-size:12.5px; line-height:1.65;">پس از اتصال زنده، می‌توانید با صدا یا تایپ دستور واقعی بدهید.</div>`;
      logEl.scrollTop = logEl.scrollHeight;
    },

    pushLiveLog(role, text, forceNew = false) {
      const clean = String(text || '').trim();
      if (!clean) return;
      this.ensureActiveSession();
      const last = this.liveLogs[this.liveLogs.length - 1];
      if (!forceNew && last && !last.locked && last.role === role && last.text.length < 220) {
        last.text = `${last.text} ${clean}`.trim();
      } else {
        this.liveLogs.push({ role, text: clean, locked: Boolean(forceNew) });
      }
      if (this.liveLogs.length > 40) this.liveLogs = this.liveLogs.slice(-40);
      this.persistActiveSession();
      this.syncLiveLogDOM();
    },

    downsampleFloat32To16k(buffer, inputSampleRate) {
      const inRate = Number(inputSampleRate) || 16000;
      const targetRate = 16000;
      if (inRate === targetRate) return buffer;
      if (inRate < targetRate) return buffer;
      const ratio = inRate / targetRate;
      const outLen = Math.max(1, Math.round(buffer.length / ratio));
      const out = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const pos = i * ratio;
        const left = Math.floor(pos);
        const right = Math.min(buffer.length - 1, left + 1);
        const frac = pos - left;
        out[i] = buffer[left] * (1 - frac) + buffer[right] * frac;
      }
      return out;
    },

    startPcmCapture() {
      if (!this.inputStream) return;
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        // Use device native sampleRate on Android/iOS browsers and accurately resample to 16kHz PCM
        const ctx = new AC();
        if (ctx.state === 'suspended') ctx.resume().catch(() => {});
        const src = ctx.createMediaStreamSource(this.inputStream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (ev) => {
          if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
          const rawF32 = ev.inputBuffer.getChannelData(0);
          const f32 = this.downsampleFloat32To16k(rawF32, ctx.sampleRate || 16000);
          const i16 = new Int16Array(f32.length);
          for (let i = 0; i < f32.length; i++) {
            const s = Math.max(-1, Math.min(1, f32[i]));
            i16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
          }
          const bytes = new Uint8Array(i16.buffer);
          let bin = '';
          for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
          this.ws.send(JSON.stringify({ type: 'audio', data: btoa(bin) }));
        };
        src.connect(proc);
        proc.connect(ctx.destination);
        this.inputCtx = ctx;
        this.inputSrc = src;
        this.inputProc = proc;
      } catch (err) {
        this.errorText = 'راه‌اندازی میکروفون زنده ناموفق بود.';
        this.render();
      }
    },

    playPcm24k(base64) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      try {
        if (!this.outputCtx) {
          this.outputCtx = new AC({ sampleRate: 24000 });
          this.nextStartTime = this.outputCtx.currentTime;
        }
        if (this.outputCtx.state === 'suspended') this.outputCtx.resume().catch(() => {});
        const bin = atob(base64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const i16 = new Int16Array(bytes.buffer);
        const f32 = new Float32Array(i16.length);
        for (let i = 0; i < i16.length; i++) f32[i] = i16[i] / 0x8000;
        const buf = this.outputCtx.createBuffer(1, f32.length, 24000);
        buf.getChannelData(0).set(f32);
        const src = this.outputCtx.createBufferSource();
        src.buffer = buf;
        src.connect(this.outputCtx.destination);
        const startAt = Math.max(this.outputCtx.currentTime, this.nextStartTime);
        src.start(startAt);
        this.nextStartTime = startAt + buf.duration;
        this.activeSources.push(src);
        src.onended = () => {
          this.activeSources = this.activeSources.filter((s) => s !== src);
        };
      } catch (_) {}
    },

    clearPlaybackQueue() {
      for (const s of this.activeSources) {
        try { s.stop(); } catch (_) {}
      }
      this.activeSources = [];
      if (this.outputCtx) this.nextStartTime = this.outputCtx.currentTime;
    },

    confirmLiveProposal() {
      if (this.pendingPlan) {
        this.applyStagedPlan();
        return;
      }
      const p = this.lastProposal;
      if (!p || !p.commandText) return;
      this.draftTranscript = p.commandText;
      this.lastProposal = null;
      this.sendDraftToPreview();
    },

    dismissProposal() {
      this.cancelStagedPlanInternal();
    },

    stopLive(keepError = false, userStop = true) {
      if (userStop) this.userRequestedStop = true;
      this.clearThinkingWatchdog();
      this.clearReconnectTimer();
      this.clearHeartbeat();
      this.clearStableConnTimer();
      this.reconnecting = false;
      this.liveActive = false;
      this.persistActiveSession();
      if (!keepError) {
        this.liveStatus = 'آماده شروع گفت‌وگوی زنده';
        this.errorText = '';
      }
      if (this.ws) {
        const old = this.ws;
        this.ws = null;
        try {
          old.onclose = null;
          old.onerror = null;
          if (old.readyState === WebSocket.OPEN) old.send(JSON.stringify({ type: 'stop' }));
          old.close();
        } catch (_) {}
      }
      if (this.inputProc) { try { this.inputProc.disconnect(); } catch (_) {} this.inputProc = null; }
      if (this.inputSrc) { try { this.inputSrc.disconnect(); } catch (_) {} this.inputSrc = null; }
      if (this.inputCtx) { try { this.inputCtx.close(); } catch (_) {} this.inputCtx = null; }
      if (this.inputStream) {
        try { this.inputStream.getTracks().forEach((t) => { t.onended = null; t.stop(); }); } catch (_) {}
        this.inputStream = null;
      }
      this.clearPlaybackQueue();
      if (this.outputCtx) { try { this.outputCtx.close(); } catch (_) {} this.outputCtx = null; }
      if (this.isOpen) this.render();
    }
  };

  /* =========================================================================
   * ShiftStudio Controller (Live Tile Hub + Batch Matrix + Toolbox + Fairness + Carryover)
   * ========================================================================= */
  const VIEW_TO_STEP = {
    setup: 1,
    staff: 2,
    requests: 3,
    roster: 4,
    export: 5
  };

  const STEP_TO_VIEW = {
    1: 'setup',
    2: 'staff',
    3: 'requests',
    4: 'roster',
    5: 'export'
  };

  const ShiftStudio = {
    currentView: 'home',
    batchBrush: 'OFF_MANDATORY',
    isPainting: false,
    swapMode: false,
    swapOrigin: null, // { nurseId, dayIdx, dayNum }
    pendingSwap: null,
    fairFilter: 'all',
    fairSortKey: 'pureOff',
    fairSortDir: 1,
    copySrcWeek: 1,
    copySrcNurseId: '',
    copyDstNurseId: '',
    _initialized: false,

    init() {
      if (this._initialized) return;
      this._initialized = true;
      document.addEventListener('pointerup', () => {
        this.isPainting = false;
      });
      this.bindMotion3D();
      this.goView('home', false);
      this.renderAll();
    },

    bindMotion3D() {
      if (this._motionBound || typeof document === 'undefined') return;
      this._motionBound = true;
      const reduced = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduced) return;

      const TILT_SEL = '.st-live-tile, .st-audit-radar, .st-panel-card, .variant-card, .preset-tile';
      const PRESS_SEL = '.st-live-tile, .st-audit-radar, .st-tool-btn, .st-primary-cta, .st-brush, .st-seg-btn, .st-dock-btn, .st-batch-cell, td.matrix-cell, .preset-tile, .variant-card';
      const finePointer = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

      let activeTiltEl = null;
      let tiltRaf = 0;
      let pendingEvt = null;

      const resetTilt = (el) => {
        if (!el) return;
        el.style.setProperty('--st-rx', '0deg');
        el.style.setProperty('--st-ry', '0deg');
        el.style.setProperty('--st-ty', '0px');
        el.style.setProperty('--st-sc', '1');
        el.style.setProperty('--st-sheen-o', '0');
      };

      if (finePointer) {
        document.addEventListener('pointermove', (e) => {
          const card = e.target?.closest?.(TILT_SEL);
          if (activeTiltEl && activeTiltEl !== card) {
            resetTilt(activeTiltEl);
            activeTiltEl = null;
          }
          if (!card) return;
          activeTiltEl = card;
          pendingEvt = { card, x: e.clientX, y: e.clientY };
          if (tiltRaf) return;
          tiltRaf = requestAnimationFrame(() => {
            tiltRaf = 0;
            if (!pendingEvt) return;
            const { card: el, x, y } = pendingEvt;
            const rect = el.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const nx = (x - rect.left) / rect.width;
            const ny = (y - rect.top) / rect.height;
            const rx = ((0.5 - ny) * 6.5).toFixed(2) + 'deg';
            const ry = ((nx - 0.5) * 7.5).toFixed(2) + 'deg';
            el.setAttribute('data-st-tilt', '1');
            el.style.setProperty('--st-rx', rx);
            el.style.setProperty('--st-ry', ry);
            el.style.setProperty('--st-ty', '-2px');
            el.style.setProperty('--st-sc', '1.008');
            el.style.setProperty('--st-px', `${(nx * 100).toFixed(1)}%`);
            el.style.setProperty('--st-py', `${(ny * 100).toFixed(1)}%`);
            el.style.setProperty('--st-sheen-o', '1');
          });
        }, { passive: true });

        document.addEventListener('pointerleave', () => {
          if (activeTiltEl) {
            resetTilt(activeTiltEl);
            activeTiltEl = null;
          }
        }, { passive: true });
      }

      document.addEventListener('pointerdown', (e) => {
        const target = e.target?.closest?.(PRESS_SEL);
        if (!target || target.disabled) return;
        target.classList.add('st-is-pressed');
        setTimeout(() => target.classList.remove('st-is-pressed'), 170);

        if (!target.matches('td.matrix-cell, .st-batch-cell')) {
          const rect = target.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const spark = document.createElement('span');
            spark.className = 'st-tap-spark';
            spark.style.left = `${e.clientX ? (e.clientX - rect.left) : rect.width * 0.5}px`;
            spark.style.top = `${e.clientY ? (e.clientY - rect.top) : rect.height * 0.5}px`;
            target.appendChild(spark);
            setTimeout(() => spark.remove(), 340);
          }
        }
      }, { passive: true });
    },

    onAppRender() {
      if (!this._initialized) return;
      this.syncHeaderMeta();
      this.renderHomeTiles();
      if (this.currentView === 'requests') this.renderBatchMatrix();
      if (this.currentView === 'roster') {
        this.renderRosterToolbox();
        this.enhanceRosterGrid();
      }
      if (this.currentView === 'fairness') this.renderFairnessPanel();
      if (this.currentView === 'templates') this.renderTemplatesPanel();
    },

    onAppGoStep(step) {
      if (!this._initialized) return;
      const v = STEP_TO_VIEW[Number(step)] || 'setup';
      this.setActiveViewDOM(v);
      this.onAppRender();
    },

    setActiveViewDOM(view) {
      this.currentView = view;
      const studioViews = ['studio-home', 'studio-fairness', 'studio-templates'];
      studioViews.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.remove('active');
      });
      document.querySelectorAll('.step-panel').forEach((p) => p.classList.remove('active'));

      if (view === 'home') {
        document.getElementById('studio-home')?.classList.add('active');
      } else if (view === 'fairness') {
        document.getElementById('studio-fairness')?.classList.add('active');
      } else if (view === 'templates') {
        document.getElementById('studio-templates')?.classList.add('active');
      } else if (VIEW_TO_STEP[view]) {
        const stepEl = document.getElementById(`step-${VIEW_TO_STEP[view]}`);
        if (stepEl) stepEl.classList.add('active');
      }

      // Sync nav links & bottom dock
      document.querySelectorAll('[data-st-nav]').forEach((btn) => {
        const target = btn.getAttribute('data-st-nav');
        btn.classList.toggle('active', target === view);
      });

      const subbar = document.getElementById('stSubbar');
      if (subbar) subbar.style.display = view === 'home' ? 'none' : 'flex';
      const bottomBar = document.querySelector('.bottom-bar');
      if (bottomBar) {
        bottomBar.style.display = VIEW_TO_STEP[view] ? '' : 'none';
      }
    },

    goView(view, scrollTop = true) {
      const app = getApp();
      if (VIEW_TO_STEP[view] && app) {
        const step = VIEW_TO_STEP[view];
        app.currentStep = step;
        if (view === 'requests') {
          app.renderWardOptionsPanel?.();
          app.populateReqNurseSelect?.();
          app.renderRequestCalendar?.();
          window.ShiftAI?.renderActiveSpecialRules?.();
          app.renderConflictPreview?.();
        } else if (view === 'roster') {
          app.renderVariants?.();
          app.renderMatrix?.();
        } else if (view === 'export') {
          app.renderExportPreview?.();
        }
        const ind = document.getElementById('stepIndicatorText');
        if (ind) ind.textContent = `گام ${step} از ۵`;
        const prev = document.getElementById('prevStepBtn');
        const next = document.getElementById('nextStepBtn');
        if (prev) prev.style.visibility = step === 1 ? 'hidden' : 'visible';
        if (next) next.style.visibility = step === 5 ? 'hidden' : 'visible';
      }
      this.setActiveViewDOM(view);
      this.renderAll();
      if (scrollTop && typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    },

    renderAll() {
      this.syncHeaderMeta();
      this.renderHomeTiles();
      this.renderBatchMatrix();
      this.renderRosterToolbox();
      this.enhanceRosterGrid();
      this.renderFairnessPanel();
      this.renderTemplatesPanel();
    },

    syncHeaderMeta() {
      const app = getApp();
      const metaEl = document.getElementById('stToolbarMeta');
      if (!metaEl || !app) return;
      const ward = app.state?.wardName || 'بخش پرستاری';
      const mName = monthNameFa(app.state?.jMonth);
      const yr = app.state?.jYear || 1405;
      const nCount = app.state?.nurses?.length || 0;
      metaEl.textContent = `${ward} · ${mName} ${yr} · ${nCount} پرستار`;
      const undoBtn = document.getElementById('undoBtn');
      const redoBtn = document.getElementById('redoBtn');
      if (undoBtn) undoBtn.disabled = !app.undoStack?.length;
      if (redoBtn) redoBtn.disabled = !app.redoStack?.length;
    },

    /* ---------------- Live Tile Hub ---------------- */
    renderHomeTiles() {
      const mount = document.getElementById('studio-home');
      const app = getApp();
      if (!mount || !app) return;

      const state = app.state || {};
      const days = app.getDays?.() || [];
      const v = app.getActiveVariant?.();
      const nurses = state.nurses || [];
      const sups = nurses.filter((n) => n.canSupervise || n.tier === 'head' || n.tier === 'staff');
      const conflicts = ShiftStudioPure.computeDayRequestConflicts(state, days);
      const conflictDays = conflicts.filter((c) => c.conflict).length;
      let totalReqs = 0;
      let totalLeaves = 0;
      for (const n of nurses) {
        totalReqs += Object.keys(state.requests?.[n.id] || {}).length;
        totalLeaves += Object.keys(state.leaves?.[n.id] || {}).length;
      }

      const fair = v ? ShiftStudioPure.computeFairnessRows(state, v, days) : null;
      const supRange = fair ? fair.spreadByGroup.supervisorsPureOff : null;
      const g5Spread = fair ? fair.spreadByGroup.group5PureOff.spread : 0;
      const openSlots = v ? (v.metrics?.openSlotsCount || 0) : 0;
      const readyScore = (nurses.length >= 6 ? 35 : (nurses.length > 0 ? 15 : 0))
        + (days.length >= 28 ? 20 : 0)
        + (v ? 45 : 0);
      const templates = readJson(TEMPLATES_KEY, []);
      const carryover = readJson(CARRYOVER_KEY, null);
      const hasCarryover = Boolean(carryover?.nurses && Object.keys(carryover.nurses).length);

      const fairScore = v ? Math.round(v.metrics?.fairnessScore || 0) : 0;
      const missSupDays = v ? (v.metrics?.missingSupDays || 0) : 0;
      const localFindings = (v && window.ShiftChainSolver?.findLocalAuditFindings)
        ? window.ShiftChainSolver.findLocalAuditFindings(v.matrix, state, days)
        : [];
      const critCount = localFindings.filter((f) => f.severity === 'critical' || f.severity === 'error').length;
      const warnCount = localFindings.filter((f) => f.severity !== 'critical' && f.severity !== 'error').length;

      // Compute monthly shift coverage distribution for practical 3D bar preview
      let cntM = 0; let cntE = 0; let cntN = 0; let cntL = 0;
      if (v?.matrix) {
        for (const row of Object.values(v.matrix)) {
          for (const sh of (row || [])) {
            if (sh === 'M' || sh === 'ED' || sh === 'DN') cntM++;
            if (sh === 'E' || sh === 'ED' || sh === 'EN') cntE++;
            if (sh === 'N' || sh === 'DN' || sh === 'EN') cntN++;
            if (sh === 'L') cntL++;
          }
        }
      }
      const maxC = Math.max(1, cntM, cntE, cntN, cntL);
      const barH = (c) => v ? Math.max(14, Math.round((c / maxC) * 58)) : 18;

      const radarHeadline = !v
        ? 'آماده پایش لحظه‌ای بخش'
        : (critCount || missSupDays)
          ? `${critCount + missSupDays} مورد نیازمند بررسی`
          : warnCount ? `${warnCount} هشدار خستگی/عدالت` : 'برنامه کاملاً ایمن و متوازن';
      const radarDesc = !v
        ? 'با ساخت برنامه یا بارگذاری نمونه، توزیع شیفت‌ها و خطاهای بالینی اینجا پایش می‌شود.'
        : (localFindings.length
          ? 'کلیک کنید تا مستقیم به جدول بروید و اصلاح هوشمند را پیش‌نمایش ببینید.'
          : 'استراحت پساشب، سرشیفت‌ها و تعادل کار پرستاران بدون خطا تأیید شده است.');

      mount.innerHTML = `
        <div class="st-hero-banner" data-st-tilt="1">
          <div>
            <h2 class="st-hub-title">مرکز فرمان شیفت‌ساز هوشمند</h2>
            <p class="st-hub-sub">${esc(state.wardName || 'بخش پرستاری')} · ${monthNameFa(state.jMonth)} ${state.jYear || 1405} — چیدمان یکپارچه، ممیزی ایمنی و عدالت هم‌رده‌ها</p>
            <div class="st-hero-kpi-strip">
              <div class="st-hero-kpi"><span>پرستاران فعال</span><b>${nurses.length} نفر</b></div>
              <div class="st-hero-kpi"><span>شاخص عدالت</span><b>${v ? `${fairScore}%` : '—'}</b></div>
              <div class="st-hero-kpi"><span>جایگاه خالی</span><b>${v ? openSlots : '—'}</b></div>
              <div class="st-hero-kpi"><span>کمبود سرشیفت</span><b>${v ? `${missSupDays} روز` : '—'}</b></div>
            </div>
            <div class="st-inline-row" style="margin-top:14px;">
              <button type="button" class="st-primary-cta" onclick="ShiftStudio.quickGenerate()">
                ${v ? 'بازتولید ۳ برنامه' : 'تولید برنامه هوشمند'}
              </button>
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.quickAuditFromRoster()">
                <span class="st-ico-3d is-accent" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/></svg>
                </span>
                ${v ? 'اسکن و اصلاح هوشمند' : 'مشاهده جدول برنامه'}
              </button>
            </div>
          </div>

          <button type="button" class="st-audit-radar" data-st-tilt="1" onclick="ShiftStudio.quickAuditFromRoster()">
            <div style="min-width:0;">
              <div style="display:flex; align-items:center; gap:7px; margin-bottom:4px;">
                <span class="st-ico-3d ${critCount || missSupDays ? 'is-danger' : 'is-accent'}" aria-hidden="true">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M12 8v4"/><path d="M12 16h.01"/></svg>
                </span>
                <span style="font-size:11.5px; color:var(--st-accent); font-weight:800;">پایش ایمنی و بارکاری ماه</span>
              </div>
              <div style="font-size:14.5px; font-weight:800; color:var(--st-text); margin:2px 0;">${radarHeadline}</div>
              <p class="st-tile-note">${radarDesc}</p>
            </div>
            <div class="st-radar-bars" aria-hidden="true">
              <div class="st-radar-col"><span class="st-radar-bar" style="height:${barH(cntM)}px;background:#38bdf8;"></span><small>ص</small></div>
              <div class="st-radar-col"><span class="st-radar-bar" style="height:${barH(cntE)}px;background:#f59e0b;"></span><small>ع</small></div>
              <div class="st-radar-col"><span class="st-radar-bar" style="height:${barH(cntN)}px;background:#8b5cf6;"></span><small>ش</small></div>
              <div class="st-radar-col"><span class="st-radar-bar" style="height:${barH(cntL)}px;background:#10b981;"></span><small>L</small></div>
            </div>
          </button>
        </div>

        <div class="st-tile-grid">
          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('setup')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d st-ico-spin3d" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.42 1.09H21a2 2 0 1 1 0 4h-.09c-.65.09-1.16.49-1.51 1z"/></svg></span>
                <span>آمادگی برنامه</span>
              </span>
              <span class="st-num">${readyScore}%</span>
            </div>
            <div class="st-tile-value">${v ? 'آماده' : 'نیاز به تولید'}</div>
            <div>
              <div class="st-tile-name">ساختار و تقویم</div>
              <p class="st-tile-note">${days.length || 30} روز · ${esc(state.wardName || 'بخش')}</p>
              <div class="st-tile-bar"><span style="width:${readyScore}%;"></span></div>
            </div>
          </button>

          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('staff')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d is-accent" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></span>
                <span>کادر بخش</span>
              </span>
              <span class="st-num">${sups.length} مسئول</span>
            </div>
            <div class="st-tile-value">${nurses.length}</div>
            <div>
              <div class="st-tile-name">پرستاران و نقش‌ها</div>
              <p class="st-tile-note">سرپرستار، استف، ارشد، طرحی و کلینیک</p>
            </div>
          </button>

          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('requests')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d ${conflictDays ? 'is-warn' : 'is-accent'}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><path d="m9 14 2 2 4-4"/></svg></span>
                <span>ثبت سریع سرپرستار</span>
              </span>
              <span class="${conflictDays ? 'st-tone-warn' : 'st-tone-ok'} st-num">${conflictDays ? `${conflictDays} روز پرتقاضا` : 'بدون تعارض'}</span>
            </div>
            <div class="st-tile-value">${totalReqs}</div>
            <div>
              <div class="st-tile-name">درخواست‌ها و مرخصی</div>
              <p class="st-tile-note">ماتریس گروهی آف، مرخصی (${totalLeaves}) و قفل‌ها</p>
            </div>
          </button>

          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('roster')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d ${openSlots ? 'is-danger' : 'is-accent'}" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18"/></svg></span>
                <span>جدول و ابزار ویرایش</span>
              </span>
              <span class="${openSlots ? 'st-tone-risk' : 'st-tone-ok'} st-num">${openSlots ? `${openSlots} کسری` : 'ایمن'}</span>
            </div>
            <div class="st-tile-value text-mode">${v ? esc(v.title || 'برنامه فعال') : 'هنوز ساخته نشده'}</div>
            <div>
              <div class="st-tile-name">درگ‌انددراپ و کپی هفته</div>
              <p class="st-tile-note">جابه‌جایی ایمن با هشدار لحظه‌ای و قفل سلولی</p>
            </div>
          </button>

          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('fairness')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d st-ico-balance" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v18"/><path d="M5 7h14"/><path d="m2 14 3-7 3 7a3 3 0 0 1-6 0Z"/><path d="m16 14 3-7 3 7a3 3 0 0 1-6 0Z"/></svg></span>
                <span>عدالت هم‌رده‌ها</span>
              </span>
              <span class="${supRange && supRange.spread > 2 ? 'st-tone-warn' : 'st-tone-ok'} st-num">${g5Spread <= 1 ? 'متعادل' : `اختلاف ${g5Spread}`}</span>
            </div>
            <div class="st-tile-value">${supRange ? `${supRange.min}–${supRange.max}` : '—'}</div>
            <div>
              <div class="st-tile-name">مقایسه آف خالص و شب‌ها</div>
              <p class="st-tile-note">مسئولین: بازه آف خالص · گروه ۵ اختلاف: ${g5Spread}</p>
            </div>
          </button>

          <button type="button" class="st-live-tile span-2 tile-voice" data-st-tilt="1" onclick="ShiftVoice.open('dictate')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d is-accent st-ico-wave" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="4" y="8" width="3" height="8" rx="1.5" fill="currentColor" stroke="none"/><rect x="10.5" y="4" width="3" height="16" rx="1.5" fill="currentColor" stroke="none"/><rect x="17" y="7" width="3" height="10" rx="1.5" fill="currentColor" stroke="none"/></svg></span>
                <span>تحلیل هوشمند و دستور صوتی</span>
              </span>
              <span>پیش‌نمایش قبل از اعمال</span>
            </div>
            <div class="st-tile-value text-mode">گفت‌وگوی صوتی زنده یا دیکته فارسی</div>
            <div>
              <div class="st-tile-name">مکالمه طبیعی با هوش مصنوعی برای تحلیل و اصلاح جدول</div>
              <p class="st-tile-note">تبدیل دقیق اصطلاحات پرستاری فارسی؛ هیچ تغییری بدون تأیید سرپرستار روی برنامه اعمال نمی‌شود.</p>
            </div>
            <div class="st-tile-foot">
              <span>باز کردن پنل صوتی</span>
              <span>دیکته AI · مکالمه زنده ←</span>
            </div>
          </button>

          <button type="button" class="st-live-tile" data-st-tilt="1" onclick="ShiftStudio.goView('templates')">
            <div class="st-tile-kicker">
              <span style="display:inline-flex;align-items:center;gap:7px;">
                <span class="st-ico-3d st-ico-spin3d is-accent" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg></span>
                <span>چرخش بین ماه‌ها</span>
              </span>
              <span class="st-num">${templates.length} قالب</span>
            </div>
            <div class="st-tile-value text-mode">${hasCarryover ? 'ذخیره‌شده' : 'ثبت نشده'}</div>
            <div>
              <div class="st-tile-name">استراحت پساشب و قالب‌ها</div>
              <p class="st-tile-note">انتقال ۳ روز آخر، مرخصی و عدالت تجمعی</p>
            </div>
          </button>
        </div>

        <div class="st-hub-actions">
          <div style="font-size:13px; color:var(--st-muted);">میانبرهای سریع سرپرستار:</div>
          <div class="st-hub-action-btns">
            <button type="button" class="st-tool-btn" onclick="ShiftVoice.open('live')">شروع گفت‌وگوی صوتی زنده</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.goView('requests')">ماتریس ثبت سریع آف</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.goView('roster')">جدول و جابه‌جایی لمسی</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.goView('export')">خروجی رسمی A4 و اکسل</button>
          </div>
        </div>
      `;
    },

    quickAuditFromRoster() {
      const app = getApp();
      if (!app) return;
      if (!app.getActiveVariant?.()) {
        if (!app.state?.nurses?.length) app.loadSampleWard?.();
        this.goView('roster');
        app.runSolver?.();
        let tries = 0;
        const waitSolver = () => {
          if (app.getActiveVariant?.()) {
            this.onAppRender();
            window.SupervisorAI?.previewAllLocalSafe?.();
          } else if (tries++ < 20) {
            setTimeout(waitSolver, 60);
          }
        };
        setTimeout(waitSolver, 80);
        return;
      }
      this.goView('roster');
      if (window.SupervisorAI?.previewAllLocalSafe) {
        setTimeout(() => window.SupervisorAI.previewAllLocalSafe(), 80);
      }
    },

    quickGenerate() {
      const app = getApp();
      if (!app) return;
      this.goView('roster');
      app.runSolver?.();
      setTimeout(() => this.onAppRender(), 120);
    },

    /* ---------------- Batch Requests & Leaves Matrix ---------------- */
    renderBatchMatrix() {
      const mount = document.getElementById('stBatchReqMount');
      const app = getApp();
      if (!mount || !app) return;

      const state = app.state || {};
      const days = app.getDays?.() || [];
      const nurses = state.nurses || [];
      if (!days.length || !nurses.length) {
        mount.innerHTML = `<div class="st-batch-card"><div class="st-batch-title">ماتریس ثبت گروهی درخواست‌ها</div><p style="font-size:12.5px; color:var(--st-muted); margin:6px 0 0;">ابتدا پرستاران و تقویم ماه را بارگذاری کنید.</p></div>`;
        return;
      }

      const conflicts = ShiftStudioPure.computeDayRequestConflicts(state, days);
      const conflictByDay = new Map(conflicts.map((c) => [c.dayNum, c]));
      const leaveQuota = Number(state.rules?.annualLeaveQuota) || 30;

      const brushHtml = BRUSH_META.map((b) => `
        <button type="button" class="st-brush ${this.batchBrush === b.key ? 'active' : ''}" onclick="ShiftStudio.setBatchBrush('${b.key}')">
          ${esc(b.label)}
        </button>`).join('');

      const headHtml = days.map((d) => {
        const cf = conflictByDay.get(d.dayNum);
        const cls = [d.isHoliday ? 'is-hol' : '', cf?.conflict ? 'has-conflict' : ''].filter(Boolean).join(' ');
        const title = cf ? `آف/مرخصی: ${cf.offCount} · موجود: ${cf.available} / نیاز: ${cf.required}` : '';
        return `<th class="${cls}" title="${esc(title)}"><div>${d.dayNum}</div><div style="font-weight:500; opacity:0.85;">${esc(d.dowShort)}</div></th>`;
      }).join('');

      const rowsHtml = nurses.map((n) => {
        const leaves = state.leaves?.[n.id] || {};
        const usedAnnual = Object.values(leaves).filter((v) => v === 'LEAVE_ANNUAL').length;
        const cells = days.map((d) => {
          const bk = getBrushKeyForCell(state, n.id, d.dayNum);
          const meta = bk ? BRUSH_MAP[bk] : null;
          const cls = meta ? (meta.cls || 'st-bc-LOCK') : '';
          const txt = meta ? meta.short : '';
          return `<td><div class="st-batch-cell ${cls}" data-nid="${esc(n.id)}" data-day="${d.dayNum}" role="button" tabindex="0" aria-label="${esc(n.name)} روز ${d.dayNum}">${esc(txt)}</div></td>`;
        }).join('');
        return `<tr>
          <td class="st-sticky-col" title="${esc(n.name)} · مرخصی استفاده‌شده: ${usedAnnual}/${leaveQuota}">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:6px;">
              <span style="overflow:hidden; text-overflow:ellipsis;">${esc(n.name)}</span>
              <span class="st-num" style="font-size:10.5px; color:var(--st-muted);">${usedAnnual ? `م:${usedAnnual}` : ''}</span>
            </div>
          </td>
          ${cells}
        </tr>`;
      }).join('');

      const nurseOpts = nurses.map((n) => `<option value="${esc(n.id)}">${esc(n.name)}</option>`).join('');

      mount.innerHTML = `
        <div class="st-batch-card">
          <div class="st-batch-head">
            <div>
              <h3 class="st-batch-title">ثبت گروهی درخواست‌های آف، مرخصی و قفل توسط سرپرستار</h3>
              <div style="font-size:12px; color:var(--st-muted); margin-top:2px;">قلم را انتخاب کنید و روی سلول‌ها بزنید یا بکشید؛ تمام مرخصی‌ها به‌صورت خودکار به‌عنوان آف الزامی در برنامه‌ریزی لحاظ می‌شوند.</div>
            </div>
            <div class="st-inline-row">
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.fillAllFridaysPreferred()">جمعه‌ها ترجیحی</button>
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.clearAllRequestsBatch()">پاک‌سازی همه</button>
            </div>
          </div>
          <div class="st-brush-row">${brushHtml}</div>
          <div class="st-inline-row" style="margin-bottom:12px;">
            <select id="stRangeNurse" class="st-input" aria-label="پرستار">${nurseOpts}</select>
            <select id="stRangeType" class="st-input" aria-label="نوع">
              <option value="LEAVE_ANNUAL">مرخصی استحقاقی</option>
              <option value="LEAVE_SICK">مرخصی استعلاجی</option>
              <option value="LEAVE_EMERGENCY">مرخصی اضطراری</option>
              <option value="LEAVE_MISSION">مأموریت</option>
              <option value="OFF_MANDATORY">آف الزامی</option>
              <option value="OFF_PREFERRED">آف ترجیحی</option>
              <option value="CLEAR">پاک‌سازی بازه</option>
            </select>
            <label style="font-size:12px; color:var(--st-muted);">از روز <input id="stRangeStart" class="st-input st-num" type="number" min="1" max="${days.length}" value="1" style="width:60px;"></label>
            <label style="font-size:12px; color:var(--st-muted);">تا روز <input id="stRangeEnd" class="st-input st-num" type="number" min="1" max="${days.length}" value="3" style="width:60px;"></label>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.applyLeaveRange()">اعمال بازه</button>
          </div>
          <div class="st-batch-scroll" id="stBatchScroll">
            <table class="st-batch-table">
              <thead><tr><th class="st-sticky-col">پرستار</th>${headHtml}</tr></thead>
              <tbody>${rowsHtml}</tbody>
            </table>
          </div>
        </div>
      `;

      const scrollEl = document.getElementById('stBatchScroll');
      if (scrollEl) {
        scrollEl.querySelectorAll('.st-batch-cell').forEach((cell) => {
          cell.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            e.preventDefault();
            this.isPainting = true;
            this.paintCell(cell);
          });
          cell.addEventListener('pointerenter', () => {
            if (this.isPainting) this.paintCell(cell);
          });
        });
      }
    },

    setBatchBrush(key) {
      this.batchBrush = key;
      this.renderBatchMatrix();
    },

    paintCell(cellEl) {
      const app = getApp();
      if (!app) return;
      const nid = cellEl.getAttribute('data-nid');
      const dayNum = Number(cellEl.getAttribute('data-day'));
      if (!nid || !dayNum) return;
      const cur = getBrushKeyForCell(app.state, nid, dayNum);
      const next = cur === this.batchBrush ? 'CLEAR' : this.batchBrush;
      applyBrushToCell(app.state, nid, dayNum, next);
      const meta = next !== 'CLEAR' ? BRUSH_MAP[next] : null;
      cellEl.className = `st-batch-cell ${meta ? meta.cls : ''}`;
      cellEl.textContent = meta ? meta.short : '';
      app.scheduleStale = true;
      app.saveState?.(false);
      app.renderRequestCalendar?.();
      app.renderConflictPreview?.();
      this.renderHomeTiles();
    },

    applyLeaveRange() {
      const app = getApp();
      if (!app) return;
      const nid = document.getElementById('stRangeNurse')?.value;
      const type = document.getElementById('stRangeType')?.value || 'LEAVE_ANNUAL';
      const s = Math.max(1, Number(document.getElementById('stRangeStart')?.value) || 1);
      const e = Math.min(app.getDays?.().length || 30, Number(document.getElementById('stRangeEnd')?.value) || s);
      if (!nid) return;
      app.pushUndo?.('ثبت بازه مرخصی/درخواست');
      for (let d = Math.min(s, e); d <= Math.max(s, e); d++) {
        applyBrushToCell(app.state, nid, d, type);
      }
      app.scheduleStale = true;
      app.saveState?.(false);
      app.renderRequestCalendar?.();
      app.renderConflictPreview?.();
      this.renderBatchMatrix();
      this.renderHomeTiles();
      app.toast?.(`بازه روزهای ${Math.min(s, e)} تا ${Math.max(s, e)} ثبت شد.`);
    },

    fillAllFridaysPreferred() {
      const app = getApp();
      if (!app) return;
      const days = app.getDays?.() || [];
      app.pushUndo?.('علامت‌گذاری جمعه‌ها به‌عنوان آف ترجیحی');
      for (const n of (app.state.nurses || [])) {
        for (const d of days) {
          if (d.isFriday || d.dowShort === 'جم') {
            if (!getBrushKeyForCell(app.state, n.id, d.dayNum)) {
              applyBrushToCell(app.state, n.id, d.dayNum, 'OFF_PREFERRED');
            }
          }
        }
      }
      app.scheduleStale = true;
      app.saveState?.(false);
      this.renderBatchMatrix();
      app.toast?.('جمعه‌های خالی به‌عنوان آف ترجیحی علامت خوردند.');
    },

    clearAllRequestsBatch() {
      const app = getApp();
      if (!app) return;
      app.pushUndo?.('پاک‌سازی گروهی درخواست‌ها');
      app.state.requests = {};
      app.state.leaves = {};
      app.scheduleStale = true;
      app.saveState?.(false);
      app.renderRequestCalendar?.();
      app.renderConflictPreview?.();
      this.renderBatchMatrix();
      this.renderHomeTiles();
      app.toast?.('همه درخواست‌ها و مرخصی‌های ماتریس پاک شدند.');
    },

    /* ---------------- Roster Toolbox + Drag/Drop + Two-Tap Swap ---------------- */
    renderRosterToolbox() {
      const mount = document.getElementById('stRosterToolboxMount');
      const app = getApp();
      if (!mount || !app) return;
      const v = app.getActiveVariant?.();
      if (!v) {
        mount.innerHTML = '';
        return;
      }
      const nurses = app.state?.nurses || [];
      if (!this.copySrcNurseId && nurses.length) this.copySrcNurseId = nurses[0].id;
      if (!this.copyDstNurseId && nurses.length > 1) this.copyDstNurseId = nurses[1].id;
      const nurseOpts = (sel) => nurses.map((n) => `<option value="${esc(n.id)}" ${n.id === sel ? 'selected' : ''}>${esc(n.name)}</option>`).join('');

      const swapPreviewHtml = this.pendingSwap ? `
        <div class="st-voice-preview-box" style="width:100%; margin-top:4px;">
          <div style="font-weight:800; margin-bottom:4px;">پیش‌نمایش جابه‌جایی ایمن</div>
          <div style="margin-bottom:8px;">
            ${esc(this.pendingSwap.nameA)} (روز ${this.pendingSwap.dayNumA}: <b>${esc(this.pendingSwap.shiftA)}</b>)
            ⇄
            ${esc(this.pendingSwap.nameB)} (روز ${this.pendingSwap.dayNumB}: <b>${esc(this.pendingSwap.shiftB)}</b>)
            — ${this.pendingSwap.safe
              ? '<span class="st-tone-ok"><b>ایمن و مطابق قوانین بخش</b></span>'
              : `<span class="st-tone-risk"><b>هشدار ایمنی:</b> ${esc(this.pendingSwap.reason)}</span>`}
          </div>
          <div class="st-inline-row">
            <button type="button" class="st-primary-cta" onclick="ShiftStudio.commitPendingSwap()">تأیید و اعمال جابه‌جایی</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.cancelPendingSwap()">انصراف</button>
          </div>
        </div>` : '';

      mount.innerHTML = `
        <div class="st-toolbox-bar">
          <div class="st-toolbox-group">
            <button type="button" class="st-tool-btn ${this.swapMode ? 'is-active' : ''}" onclick="ShiftStudio.toggleSwapMode()">
              ${this.swapMode ? 'حالت جابه‌جایی لمسی: فعال (۲ سلول بزنید)' : 'جابه‌جایی لمسی (۲ ضربه)'}
            </button>
            <button type="button" class="st-tool-btn" onclick="SupervisorAI.previewAllLocalSafe()">اسکن و اصلاح هوشمند خطاها</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.saveCurrentAsTemplate()">ذخیره به‌عنوان قالب</button>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.goView('fairness')">مقایسه عدالت هم‌رده‌ها</button>
            <button type="button" class="st-tool-btn" onclick="ShiftVoice.open('dictate')">دستور صوتی</button>
          </div>
          <div class="st-toolbox-group">
            <select id="stCopyWeekNurse" class="st-input" aria-label="پرستار برای کپی هفته">${nurseOpts(this.copySrcNurseId)}</select>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.copyWeek1ToRest()">کپی هفته ۱ ← ۲ تا ۴</button>
            <select id="stCopyDstNurse" class="st-input" aria-label="مقصد کپی الگو">${nurseOpts(this.copyDstNurseId)}</select>
            <button type="button" class="st-tool-btn" onclick="ShiftStudio.copyNursePattern()">کپی الگو به نفر دوم</button>
          </div>
          ${swapPreviewHtml}
        </div>
      `;
    },

    enhanceRosterGrid() {
      const app = getApp();
      const scroll = document.getElementById('matrixScroll');
      if (!app || !scroll) return;
      const days = app.getDays?.() || [];
      const dayIdxByNum = new Map(days.map((d) => [d.dayNum, d.idx]));

      scroll.querySelectorAll('td.matrix-cell[data-nurse-id][data-day-num]').forEach((td) => {
        const nid = td.getAttribute('data-nurse-id');
        const dayNum = Number(td.getAttribute('data-day-num'));
        const dayIdx = dayIdxByNum.get(dayNum);
        if (dayIdx === undefined) return;

        td.setAttribute('draggable', 'true');
        td.classList.toggle('st-swap-origin', Boolean(this.swapOrigin && this.swapOrigin.nurseId === nid && this.swapOrigin.dayNum === dayNum));

        if (td.dataset.stBound === '1') return;
        td.dataset.stBound = '1';

        td.addEventListener('dragstart', (e) => {
          this.swapOrigin = { nurseId: nid, dayIdx, dayNum };
          td.classList.add('st-dragging');
          try { e.dataTransfer.setData('text/plain', `${nid}|${dayIdx}|${dayNum}`); } catch (_) {}
        });
        td.addEventListener('dragend', () => {
          td.classList.remove('st-dragging');
          scroll.querySelectorAll('.st-drop-target').forEach((x) => x.classList.remove('st-drop-target'));
        });
        td.addEventListener('dragover', (e) => {
          e.preventDefault();
          td.classList.add('st-drop-target');
        });
        td.addEventListener('dragleave', () => {
          td.classList.remove('st-drop-target');
        });
        td.addEventListener('drop', (e) => {
          e.preventDefault();
          td.classList.remove('st-drop-target');
          if (!this.swapOrigin) return;
          if (this.swapOrigin.nurseId === nid && this.swapOrigin.dayNum === dayNum) return;
          this.proposeSwap(this.swapOrigin, { nurseId: nid, dayIdx, dayNum });
          this.swapOrigin = null;
        });

        td.addEventListener('click', (e) => {
          if (!this.swapMode) return;
          e.stopPropagation();
          e.preventDefault();
          if (!this.swapOrigin) {
            this.swapOrigin = { nurseId: nid, dayIdx, dayNum };
            this.enhanceRosterGrid();
            app.toast?.('سلول دوم را برای جابه‌جایی انتخاب کنید.');
          } else if (this.swapOrigin.nurseId === nid && this.swapOrigin.dayNum === dayNum) {
            this.swapOrigin = null;
            this.enhanceRosterGrid();
          } else {
            const origin = this.swapOrigin;
            this.swapOrigin = null;
            this.proposeSwap(origin, { nurseId: nid, dayIdx, dayNum });
            this.enhanceRosterGrid();
          }
        }, true);
      });
    },

    toggleSwapMode() {
      this.swapMode = !this.swapMode;
      this.swapOrigin = null;
      this.renderRosterToolbox();
      this.enhanceRosterGrid();
      getApp()?.toast?.(this.swapMode ? 'حالت جابه‌جایی لمسی فعال شد؛ روی ۲ سلول بزنید.' : 'حالت جابه‌جایی لمسی خاموش شد.');
    },

    proposeSwap(a, b) {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      if (!app || !v) return;
      const days = app.getDays?.() || [];
      const nA = app.state.nurses.find((n) => n.id === a.nurseId);
      const nB = app.state.nurses.find((n) => n.id === b.nurseId);
      if (!nA || !nB) return;

      const shiftA = v.matrix[nA.id]?.[a.dayIdx] || 'OFF';
      const shiftB = v.matrix[nB.id]?.[b.dayIdx] || 'OFF';
      const fwOk = ShiftStudioPure.isSwapPairAllowedByFirewall(nA, nB);
      let safe = fwOk;
      let reason = fwOk ? '' : 'جابه‌جایی مستقیم بین مسئولین (سرپرستار/استف) و نیروهای غیرمسئول مجاز نیست.';

      if (safe && window.SupervisorAI?.checkHardMoveSafety) {
        const ops = [
          { nurseId: nA.id, dayIdx: a.dayIdx, shift: shiftB },
          { nurseId: nB.id, dayIdx: b.dayIdx, shift: shiftA }
        ];
        const chk = window.SupervisorAI.checkHardMoveSafety(v.matrix, ops, app.state, days);
        if (!chk.ok) {
          safe = false;
          reason = chk.reason || (chk.violations || []).join('، ') || 'مغایر با قوانین ایمنی بخش.';
        }
      }

      this.pendingSwap = {
        a, b,
        nameA: nA.name,
        nameB: nB.name,
        dayNumA: a.dayNum,
        dayNumB: b.dayNum,
        shiftA,
        shiftB,
        safe,
        reason
      };
      this.renderRosterToolbox();
    },

    commitPendingSwap() {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      const ps = this.pendingSwap;
      if (!app || !v || !ps) return;
      app.pushUndo?.('جابه‌جایی دو سلول');
      v.matrix[ps.a.nurseId][ps.a.dayIdx] = ps.shiftB;
      v.matrix[ps.b.nurseId][ps.b.dayIdx] = ps.shiftA;
      const days = app.getDays?.() || [];
      v.metrics = window.ShiftSolver.computeMetrics(v.matrix, app.state, days, v.openSlots, v.combinedApprovals, v.studentMatrix);
      this.pendingSwap = null;
      app.renderVariants?.();
      app.renderMatrix?.();
      app.renderExportPreview?.();
      app.saveState?.(false);
      app.toast?.('جابه‌جایی با موفقیت اعمال شد.');
      this.onAppRender();
    },

    cancelPendingSwap() {
      this.pendingSwap = null;
      this.renderRosterToolbox();
    },

    copyWeek1ToRest() {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      if (!app || !v) return;
      const nid = document.getElementById('stCopyWeekNurse')?.value || this.copySrcNurseId;
      if (!nid) return;
      this.copySrcNurseId = nid;
      const days = app.getDays?.() || [];
      const plan = ShiftStudioPure.computeWeekCopyPlan(
        v.matrix, app.state.locks, app.state.requests, nid, 0, [7, 14, 21], days.length, days
      );
      if (!plan.ops.length) {
        app.toast?.(`تغییری برای کپی نبود (${plan.skipped} سلول قفل/آف الزامی حفظ شد).`);
        return;
      }
      app.pushUndo?.('کپی الگوی هفته ۱ به هفته‌های بعد');
      for (const op of plan.ops) {
        v.matrix[op.nurseId][op.dayIdx] = op.to;
      }
      v.metrics = window.ShiftSolver.computeMetrics(v.matrix, app.state, days, v.openSlots, v.combinedApprovals, v.studentMatrix);
      app.renderVariants?.();
      app.renderMatrix?.();
      app.saveState?.(false);
      app.toast?.(`الگوی هفته ۱ کپی شد (${plan.applied} تغییر، ${plan.skipped} سلول قفل/الزامی حفظ شد).`);
      this.onAppRender();
    },

    copyNursePattern() {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      if (!app || !v) return;
      const srcId = document.getElementById('stCopyWeekNurse')?.value;
      const dstId = document.getElementById('stCopyDstNurse')?.value;
      if (!srcId || !dstId || srcId === dstId) {
        app.toast?.('دو پرستار متفاوت را برای کپی الگو انتخاب کنید.');
        return;
      }
      const nA = app.state.nurses.find((n) => n.id === srcId);
      const nB = app.state.nurses.find((n) => n.id === dstId);
      if (!ShiftStudioPure.isSwapPairAllowedByFirewall(nA, nB)) {
        app.toast?.('کپی مستقیم الگو بین مسئولین و غیرمسئولین مجاز نیست.');
        return;
      }
      const days = app.getDays?.() || [];
      app.pushUndo?.('کپی الگوی یک پرستار به پرستار دیگر');
      let applied = 0;
      let skipped = 0;
      for (const d of days) {
        if (app.state.locks?.[dstId]?.[d.dayNum] || app.state.requests?.[dstId]?.[d.dayNum] === 'OFF_MANDATORY') {
          skipped++;
          continue;
        }
        v.matrix[dstId][d.idx] = v.matrix[srcId]?.[d.idx] || 'OFF';
        applied++;
      }
      v.metrics = window.ShiftSolver.computeMetrics(v.matrix, app.state, days, v.openSlots, v.combinedApprovals, v.studentMatrix);
      app.renderVariants?.();
      app.renderMatrix?.();
      app.saveState?.(false);
      app.toast?.(`الگو کپی شد (${applied} روز اعمال، ${skipped} روز قفل/الزامی حفظ شد).`);
      this.onAppRender();
    },

    saveCurrentAsTemplate() {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      if (!app || !v) return;
      const list = readJson(TEMPLATES_KEY, []);
      const title = `${app.state.wardName || 'بخش'} · ${monthNameFa(app.state.jMonth)} ${app.state.jYear} (${v.title || 'الگو'})`;
      list.unshift({
        id: `tpl_${Date.now()}`,
        title,
        savedAt: new Date().toISOString(),
        wardName: app.state.wardName,
        nursesCount: app.state.nurses.length,
        matrix: JSON.parse(JSON.stringify(v.matrix))
      });
      writeJson(TEMPLATES_KEY, list.slice(0, 12));
      this.renderTemplatesPanel();
      this.renderHomeTiles();
      app.toast?.('الگوی فعلی در کتابخانه قالب‌ها ذخیره شد.');
    },

    /* ---------------- Fairness Comparison Panel ---------------- */
    renderFairnessPanel() {
      const mount = document.getElementById('studio-fairness');
      const app = getApp();
      if (!mount || !app) return;
      const v = app.getActiveVariant?.();
      if (!v) {
        mount.innerHTML = `<div class="st-panel-card">
          <h2 class="st-batch-title">مقایسه عدالت هم‌رده‌ها</h2>
          <p style="font-size:13px; color:var(--st-muted); margin:8px 0 12px;">ابتدا برنامه را تولید کنید تا مقایسه دقیق آف خالص، شب‌ها، تعطیلات و اضافه‌کار بین هم‌رده‌ها نمایش داده شود.</p>
          <button type="button" class="st-primary-cta" onclick="ShiftStudio.quickGenerate()">تولید برنامه هوشمند</button>
        </div>`;
        return;
      }

      const days = app.getDays?.() || [];
      const { rows, spreadByGroup } = ShiftStudioPure.computeFairnessRows(app.state, v, days);
      const filtered = rows.filter((r) => {
        if (this.fairFilter === 'supervisors') return r.canSupervise || r.tier === 'head' || r.tier === 'staff';
        if (this.fairFilter === 'group5') return r.habitGroup === 5;
        if (['senior', 'regular', 'novice'].includes(this.fairFilter)) return r.tier === this.fairFilter;
        return true;
      });
      filtered.sort((a, b) => {
        const av = a[this.fairSortKey];
        const bv = b[this.fairSortKey];
        if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * this.fairSortDir;
        return String(av || '').localeCompare(String(bv || ''), 'fa') * this.fairSortDir;
      });

      const maxPureOff = Math.max(1, ...rows.map((r) => r.pureOff));
      const maxNights = Math.max(1, ...rows.map((r) => r.nights));
      const maxOT = Math.max(1, ...rows.map((r) => r.overtime));

      const tabs = [
        ['all', 'همه'],
        ['supervisors', 'مسئولین'],
        ['group5', 'گروه ۵'],
        ['senior', 'ارشد'],
        ['regular', 'عادی'],
        ['novice', 'طرحی']
      ].map(([k, lbl]) => `<button type="button" class="st-seg-btn ${this.fairFilter === k ? 'active' : ''}" onclick="ShiftStudio.setFairFilter('${k}')">${lbl}</button>`).join('');

      const sup = spreadByGroup.supervisorsPureOff;
      const g5 = spreadByGroup.group5PureOff;

      mount.innerHTML = `
        <div class="st-panel-card">
          <div class="st-batch-head">
            <div>
              <h2 class="st-batch-title">مقایسه عدالت هم‌رده‌ها (${esc(v.title || 'برنامه فعال')})</h2>
              <p style="font-size:12.5px; color:var(--st-muted); margin:4px 0 0;">آف خالص بدون احتساب استراحت اجباری پس از شب محاسبه می‌شود.</p>
            </div>
            <div class="st-inline-row">
              <button type="button" class="st-tool-btn" onclick="ShiftVoice.open('dictate')">درخواست اصلاح صوتی</button>
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.goView('roster')">بازگشت به جدول</button>
            </div>
          </div>
          <div class="st-grid-2" style="margin-bottom:14px;">
            <div class="st-panel-card" style="margin:0; padding:12px 14px;">
              <div style="font-size:12px; color:var(--st-muted);">آف خالص مسئولین</div>
              <div class="st-num" style="font-size:20px; font-weight:800; margin-top:4px;">${sup.min} تا ${sup.max} روز</div>
              <div style="font-size:12px; margin-top:2px;" class="${sup.spread > 2 ? 'st-tone-warn' : 'st-tone-ok'}">اختلاف: ${sup.spread} روز</div>
            </div>
            <div class="st-panel-card" style="margin:0; padding:12px 14px;">
              <div style="font-size:12px; color:var(--st-muted);">آف خالص گروه ۵ · اختلاف شب‌ها</div>
              <div class="st-num" style="font-size:20px; font-weight:800; margin-top:4px;">${g5.min} تا ${g5.max} روز</div>
              <div style="font-size:12px; margin-top:2px;" class="${g5.spread > 1 ? 'st-tone-warn' : 'st-tone-ok'}">اختلاف گروه ۵: ${g5.spread} · اختلاف شب: ${spreadByGroup.nightSpread}</div>
            </div>
          </div>
          <div class="st-seg-group" style="margin-bottom:12px; overflow-x:auto; max-width:100%;">${tabs}</div>
          <div class="st-fair-table-wrap">
            <table class="st-fair-table">
              <thead>
                <tr>
                  <th onclick="ShiftStudio.sortFair('name')">پرستار</th>
                  <th>رده</th>
                  <th onclick="ShiftStudio.sortFair('pureOff')">آف خالص</th>
                  <th onclick="ShiftStudio.sortFair('nights')">شب</th>
                  <th onclick="ShiftStudio.sortFair('holidays')">تعطیل</th>
                  <th onclick="ShiftStudio.sortFair('fridays')">جمعه</th>
                  <th onclick="ShiftStudio.sortFair('combined')">ترکیبی</th>
                  <th onclick="ShiftStudio.sortFair('hours')">کارکرد</th>
                  <th onclick="ShiftStudio.sortFair('overtime')">اضافه‌کار</th>
                  <th onclick="ShiftStudio.sortFair('leaves')">مرخصی</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.map((r) => `
                  <tr>
                    <td style="font-weight:700;">${esc(r.name)}${r.clinicManual ? ' <small style="color:var(--st-muted);">(کلینیک)</small>' : ''}</td>
                    <td style="color:var(--st-muted); font-size:12px;">${esc(TIER_LABEL[r.tier] || r.tier)}</td>
                    <td class="st-num-cell">${r.pureOff}<span class="st-fair-bar"><i style="width:${Math.round((r.pureOff / maxPureOff) * 100)}%;"></i></span></td>
                    <td class="st-num-cell">${r.nights}<span class="st-fair-bar"><i style="width:${Math.round((r.nights / maxNights) * 100)}%; background:var(--st-purple);"></i></span></td>
                    <td class="st-num-cell">${r.holidays}</td>
                    <td class="st-num-cell">${r.fridays}</td>
                    <td class="st-num-cell">${r.combined}</td>
                    <td class="st-num-cell">${fmtNum(r.hours, 0)}</td>
                    <td class="st-num-cell ${r.overCap ? 'st-tone-risk' : ''}">${fmtNum(r.overtime, 0)}<span class="st-fair-bar"><i style="width:${Math.round((r.overtime / maxOT) * 100)}%; background:${r.overCap ? 'var(--st-danger)' : 'var(--st-warn)'};"></i></span></td>
                    <td class="st-num-cell">${r.leaves}</td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      `;
    },

    setFairFilter(key) {
      this.fairFilter = key;
      this.renderFairnessPanel();
    },

    sortFair(key) {
      if (this.fairSortKey === key) this.fairSortDir *= -1;
      else {
        this.fairSortKey = key;
        this.fairSortDir = key === 'name' ? 1 : -1;
      }
      this.renderFairnessPanel();
    },

    /* ---------------- Carryover & Templates Panel ---------------- */
    renderTemplatesPanel() {
      const mount = document.getElementById('studio-templates');
      const app = getApp();
      if (!mount || !app) return;

      const snap = readJson(CARRYOVER_KEY, null);
      const templates = readJson(TEMPLATES_KEY, []);
      const v = app.getActiveVariant?.();
      const nightEndingCount = snap?.nurses
        ? Object.values(snap.nurses).filter((x) => x.lastDayHasNight).length
        : 0;

      const tplRows = templates.length
        ? templates.map((t) => `
            <div class="st-template-item">
              <div>
                <div style="font-weight:700; font-size:13.5px;">${esc(t.title)}</div>
                <div style="font-size:12px; color:var(--st-muted);">${t.nursesCount || 0} پرستار</div>
              </div>
              <div class="st-inline-row">
                <button type="button" class="st-tool-btn" onclick="ShiftStudio.applyTemplate('${esc(t.id)}')">اعمال روی ماه جاری</button>
                <button type="button" class="st-tool-btn" onclick="ShiftStudio.deleteTemplate('${esc(t.id)}')">حذف</button>
              </div>
            </div>`).join('')
        : `<div style="font-size:13px; color:var(--st-muted); padding:8px 0;">هنوز قالبی ذخیره نشده است. از نوار ابزار بالای جدول روی «ذخیره به‌عنوان قالب» بزنید.</div>`;

      mount.innerHTML = `
        <div class="st-grid-2">
          <div class="st-panel-card">
            <h2 class="st-batch-title">چرخش خودکار بین ماه‌ها (Carryover)</h2>
            <p style="font-size:12.5px; color:var(--st-muted); line-height:1.65; margin:8px 0 12px;">
              ۳ روز پایانی ماه قبل، استراحت اجباری روز اول بعد از شب آخر ماه، شمارنده تجمعی شب و تعطیلات و مانده مرخصی استحقاقی را به ماه جدید منتقل کنید.
            </p>
            <div class="st-inline-row" style="margin-bottom:12px;">
              <button type="button" class="st-primary-cta" onclick="ShiftStudio.saveCarryover()" ${!v ? 'disabled' : ''}>ذخیره اسنپ‌شات پایان ماه</button>
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.applyCarryover()" ${!snap ? 'disabled' : ''}>اعمال روی ماه فعلی</button>
            </div>
            ${snap ? `
              <div class="st-voice-preview-box" style="margin-top:0;">
                <div style="font-weight:800;">آخرین اسنپ‌شات ذخیره‌شده</div>
                <div style="margin-top:4px;">${esc(snap.wardName)} · ${monthNameFa(snap.jMonth)} ${snap.jYear} · ${snap.nurseCount} پرستار</div>
                <div style="font-size:12px; color:var(--st-muted); margin-top:2px;">نفر نیازمند استراحت روز اول پس از شب آخر: <b class="st-num">${nightEndingCount}</b> نفر</div>
              </div>` : `<div style="font-size:12.5px; color:var(--st-muted);">هنوز اسنپ‌شات پایان ماه ذخیره نشده است.</div>`}
          </div>

          <div class="st-panel-card">
            <div class="st-batch-head">
              <h2 class="st-batch-title">کتابخانه قالب‌های برنامه</h2>
              <button type="button" class="st-tool-btn" onclick="ShiftStudio.saveCurrentAsTemplate()" ${!v ? 'disabled' : ''}>ذخیره قالب فعلی</button>
            </div>
            ${tplRows}
          </div>
        </div>
      `;
    },

    saveCarryover() {
      const app = getApp();
      const v = app?.getActiveVariant?.();
      if (!app || !v) return;
      const days = app.getDays?.() || [];
      const snap = ShiftStudioPure.computeCarryoverSnapshot(app.state, v, days);
      writeJson(CARRYOVER_KEY, snap);
      this.renderTemplatesPanel();
      this.renderHomeTiles();
      app.toast?.('اسنپ‌شات پایان ماه برای انتقال به ماه بعد ذخیره شد.');
    },

    applyCarryover() {
      const app = getApp();
      const snap = readJson(CARRYOVER_KEY, null);
      if (!app || !snap) return;
      const days = app.getDays?.() || [];
      app.pushUndo?.('اعمال چرخش بین ماه‌ها');
      const res = ShiftStudioPure.applyCarryoverToMonth(app.state, snap, days);
      app.scheduleStale = true;
      app.saveState?.(false);
      app.renderRequestCalendar?.();
      this.renderBatchMatrix();
      this.renderHomeTiles();
      app.toast?.(`اعمال شد: ${res.appliedRestIds.length} استراحت اجباری روز اول و ${res.creditCount} سابقه عدالت.`);
    },

    applyTemplate(tplId) {
      const app = getApp();
      const list = readJson(TEMPLATES_KEY, []);
      const tpl = list.find((t) => t.id === tplId);
      const v = app?.getActiveVariant?.();
      if (!app || !tpl) return;
      if (!v) {
        app.toast?.('ابتدا یک برنامه اولیه تولید کنید تا قالب روی آن اعمال شود.');
        return;
      }
      const days = app.getDays?.() || [];
      app.pushUndo?.('اعمال قالب برنامه');
      for (const n of (app.state.nurses || [])) {
        if (!Array.isArray(tpl.matrix?.[n.id])) continue;
        for (let i = 0; i < days.length; i++) {
          const dayNum = days[i].dayNum;
          if (app.state.locks?.[n.id]?.[dayNum] || app.state.requests?.[n.id]?.[dayNum] === 'OFF_MANDATORY') continue;
          v.matrix[n.id][i] = tpl.matrix[n.id][i] || 'OFF';
        }
      }
      v.metrics = window.ShiftSolver.computeMetrics(v.matrix, app.state, days, v.openSlots, v.combinedApprovals, v.studentMatrix);
      app.renderVariants?.();
      app.renderMatrix?.();
      app.saveState?.(false);
      this.goView('roster');
      app.toast?.('قالب با حفظ قفل‌ها و آف‌های الزامی اعمال شد.');
    },

    deleteTemplate(tplId) {
      const list = readJson(TEMPLATES_KEY, []).filter((t) => t.id !== tplId);
      writeJson(TEMPLATES_KEY, list);
      this.renderTemplatesPanel();
      this.renderHomeTiles();
    }
  };

  return { ShiftStudioPure, ShiftStudio, ShiftVoice };
});

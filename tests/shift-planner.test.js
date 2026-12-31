import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';

const htmlPath = path.resolve(process.cwd(), 'shift-planner.html');
const html = fs.readFileSync(htmlPath, 'utf8');

// Extract the main inline <script> block (last script without src)
const scriptMatches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
const mainScript = scriptMatches.map(m => m[1]).sort((a, b) => b.length - a.length)[0];
assert.ok(mainScript && mainScript.length > 1000, 'Main inline script must be extracted from shift-planner.html');

function createHarness() {
  const noop = () => {};
  const makeEl = () => ({
    value: '',
    textContent: '',
    innerHTML: '',
    checked: false,
    disabled: false,
    style: {},
    classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
    setAttribute: noop,
    getAttribute: () => null,
    appendChild: noop,
    removeChild: noop,
    addEventListener: noop,
    querySelector: () => makeEl(),
    querySelectorAll: () => [],
    cloneNode: () => makeEl()
  });

  const store = new Map();
  const sandbox = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Boolean,
    Array,
    Object,
    RegExp,
    Error,
    Set,
    Map,
    Infinity,
    NaN,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    setTimeout: () => 0,
    clearTimeout: noop,
    setInterval: () => 0,
    clearInterval: noop,
    encodeURIComponent,
    decodeURIComponent,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    URLSearchParams,
    AbortController,
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k)
    },
    location: { origin: 'http://127.0.0.1:3000', href: 'http://127.0.0.1:3000/shift-planner.html' },
    history: { length: 1, back: noop },
    document: {
      documentElement: { setAttribute: noop, getAttribute: () => 'dark' },
      body: makeEl(),
      getElementById: () => makeEl(),
      querySelector: () => makeEl(),
      querySelectorAll: () => [],
      createElement: () => makeEl(),
      addEventListener: noop
    },
    window: null,
    navigator: {}
  };
  sandbox.window = sandbox;
  sandbox.window.parent = sandbox;
  sandbox.window.addEventListener = noop;
  sandbox.window.postMessage = noop;
  sandbox.window.scrollTo = noop;

  const ctx = vm.createContext(sandbox);
  vm.runInContext(mainScript, ctx, { filename: 'shift-planner.inline.js' });
  // Run App.init so window.ShiftPlannerCore is mounted
  vm.runInContext('App.init();', ctx);
  return {
    ctx,
    sandbox,
    core: sandbox.ShiftPlannerCore,
    escHtml: vm.runInContext('escHtml', ctx),
    App: vm.runInContext('App', ctx)
  };
}

const { core, escHtml, App } = createHarness();

test('JalaliCal handles leap years, month lengths, and holidays', () => {
  const { JalaliCal } = core;
  assert.equal(JalaliCal.isLeap(1403), true);
  assert.equal(JalaliCal.isLeap(1404), false);
  assert.equal(JalaliCal.daysInMonth(1403, 12), 30);
  assert.equal(JalaliCal.daysInMonth(1404, 12), 29);
  assert.equal(JalaliCal.daysInMonth(1405, 1), 31);
  assert.equal(JalaliCal.daysInMonth(1405, 10), 30);

  const farvardinDays = JalaliCal.buildDays(1405, 1, 'month', {});
  assert.equal(farvardinDays.length, 31);
  assert.equal(farvardinDays[0].isHoliday, true, 'Farvardin 1 must be a holiday');
  assert.equal(farvardinDays[12].isHoliday, true, 'Farvardin 13 must be a holiday');

  const customOverride = JalaliCal.buildDays(1405, 1, 'weekly', { 1: false });
  assert.equal(customOverride.length, 7);
  assert.equal(customOverride[0].isHoliday, false, 'Custom override should disable holiday');
});

test('escHtml safely escapes script tags, quotes, and ampersands', () => {
  assert.equal(
    escHtml(`<script>alert("x&y'z")</script>`),
    '&lt;script&gt;alert(&quot;x&amp;y&#39;z&quot;)&lt;/script&gt;'
  );
  assert.equal(escHtml(null), '');
  assert.equal(escHtml(undefined), '');
});

test('SpecialRuleEvaluator verifies all 8 rule types accurately', () => {
  const { SpecialRuleEvaluator, JalaliCal } = core;
  const days = JalaliCal.buildDays(1405, 10, 'month', {});
  const row = new Array(days.length).fill('OFF');
  row[0] = 'M';
  row[1] = 'N';
  row[2] = 'N'; // consecutive nights -> violates MIN_GAP_NIGHTS(2) and MIN_GAP_SHIFTS(1)
  row[5] = 'N';
  row[9] = 'N';
  row[13] = 'N';

  const plain = (x) => JSON.parse(JSON.stringify(x));

  // OFF_DAY
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'OFF_DAY', days: [1, 4] })),
    { passed: false, misses: 1 }
  );
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'OFF_DAY', days: [4, 5] })),
    { passed: true, misses: 0 }
  );

  // LOCK_SHIFT
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'LOCK_SHIFT', days: [1], shifts: ['M'] })),
    { passed: true, misses: 0 }
  );
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'LOCK_SHIFT', days: [1], shifts: ['E'] })),
    { passed: false, misses: 1 }
  );

  // AVOID_DOW
  const day0Dow = days[0].dow;
  assert.equal(
    SpecialRuleEvaluator.checkRule(row, days, { type: 'AVOID_DOW', daysOfWeek: [day0Dow] }).passed,
    false
  );

  // AVOID_SHIFT_ON_DOW
  assert.equal(
    SpecialRuleEvaluator.checkRule(row, days, { type: 'AVOID_SHIFT_ON_DOW', daysOfWeek: [day0Dow], shifts: ['M'] }).passed,
    false
  );
  assert.equal(
    SpecialRuleEvaluator.checkRule(row, days, { type: 'AVOID_SHIFT_ON_DOW', daysOfWeek: [day0Dow], shifts: ['E'] }).passed,
    true
  );

  // MIN_GAP_NIGHTS
  assert.equal(
    SpecialRuleEvaluator.checkRule(row, days, { type: 'MIN_GAP_NIGHTS', value: 2 }).passed,
    false
  );

  // MIN_GAP_SHIFTS
  assert.equal(
    SpecialRuleEvaluator.checkRule(row, days, { type: 'MIN_GAP_SHIFTS', value: 1 }).passed,
    false
  );

  // ALTERNATING_FRIDAYS
  const fridays = days.filter(d => d.dow === 6).map(d => d.idx);
  assert.ok(fridays.length >= 2);
  const friRow = new Array(days.length).fill('OFF');
  friRow[fridays[0]] = 'M';
  friRow[fridays[1]] = 'E';
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(friRow, days, { type: 'ALTERNATING_FRIDAYS' })),
    { passed: false, misses: 1 }
  );
  friRow[fridays[1]] = 'OFF';
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(friRow, days, { type: 'ALTERNATING_FRIDAYS' })),
    { passed: true, misses: 0 }
  );

  // MAX_NIGHTS_MONTH (row has 5 nights: indices 1,2,5,9,13)
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'MAX_NIGHTS_MONTH', value: 3 })),
    { passed: false, misses: 2 }
  );
  assert.deepEqual(
    plain(SpecialRuleEvaluator.checkRule(row, days, { type: 'MAX_NIGHTS_MONTH', value: 5 })),
    { passed: true, misses: 0 }
  );
});

test('OfflinePersianNLP.parseWard resets restAfterNight and clamps counts', () => {
  const { OfflinePersianNLP } = core;
  const base = {
    wardName: 'بخش داخلی',
    shifts: {
      M: { enabled: true, normalCount: 4, holidayCount: 3, hours: 6.5, weight: 1.0 },
      E: { enabled: true, normalCount: 3, holidayCount: 2, hours: 6.5, weight: 1.1 },
      N: { enabled: true, normalCount: 2, holidayCount: 2, hours: 12.0, weight: 1.6 },
      L: { enabled: false, normalCount: 0, holidayCount: 0, hours: 13.0, weight: 1.8 }
    },
    rules: {
      restAfterNight: 'strict_off',
      maxConsecNights: 2,
      maxConsecWork: 5,
      minSenior: 1,
      maxNovice: 1,
      allowOpenSlot: true
    }
  };

  const parsed = OfflinePersianNLP.parseWard(
    'بخش ICU صبح ۹۹ نفر، عصر ۳ نفر، شب ۲ نفر، آف کامل لازم نیست، سقف 9 شب متوالی',
    base
  );
  assert.equal(parsed.wardName, 'بخش ICU');
  assert.equal(parsed.shifts.M.normalCount, 30, 'Should clamp excessive shift count to 30');
  assert.equal(parsed.rules.maxConsecNights, 4, 'Should clamp maxConsecNights to 4');
  assert.equal(parsed.rules.restAfterNight, 'no_day_after', 'Should reset strict_off when not required');

  const strictParsed = OfflinePersianNLP.parseWard('فردای شب آف کامل باشد', parsed);
  assert.equal(strictParsed.rules.restAfterNight, 'strict_off');
});

test('OfflinePersianNLP.parseRequest avoids matching duration numbers as day numbers', () => {
  const { OfflinePersianNLP } = core;
  const ctx = { startDay: 1, endDay: 30 };

  const resGap = OfflinePersianNLP.parseRequest('بین شیفت‌های شبم ۲ روز فاصله باشه', ctx);
  assert.equal(resGap.constraints.some(c => c.type === 'MIN_GAP_NIGHTS' && c.value === 2), true);
  assert.equal(resGap.constraints.some(c => c.type === 'OFF_DAY' && c.days.includes(2)), false);

  const resDurationOnly = OfflinePersianNLP.parseRequest('حداقل 2 روز استراحت', ctx);
  assert.equal(resDurationOnly.constraints.some(c => c.type === 'OFF_DAY' && c.days.includes(2)), false);

  const resAltFri = OfflinePersianNLP.parseRequest('جمعه‌ها یک هفته در میان آف باشم', ctx);
  assert.equal(resAltFri.constraints.some(c => c.type === 'ALTERNATING_FRIDAYS'), true);

  const resMaxN = OfflinePersianNLP.parseRequest('حداکثر ۴ شب در ماه', ctx);
  assert.equal(resMaxN.constraints.some(c => c.type === 'MAX_NIGHTS_MONTH' && c.value === 4), true);

  const resRange = OfflinePersianNLP.parseRequest('۱۰ تا ۱۳ مسافرت هستم', ctx);
  const rangeRule = resRange.constraints.find(c => c.type === 'OFF_DAY');
  assert.deepEqual(Array.from(rangeRule?.days || []), [10, 11, 12, 13]);
  assert.equal(rangeRule?.priority, 'MANDATORY');

  const resLock = OfflinePersianNLP.parseRequest('روز ۱۵ صبح', ctx);
  assert.equal(resLock.constraints.some(c => c.type === 'LOCK_SHIFT' && c.shifts[0] === 'M' && c.days[0] === 15), true);
});

test('SafetyValidator guards bounds, disabled shifts, flags, rest rules, and skill mix', () => {
  const { SafetyValidator } = core;
  const shifts = {
    M: { enabled: true },
    E: { enabled: true },
    N: { enabled: true },
    L: { enabled: false }
  };
  const rules = { restAfterNight: 'strict_off', maxConsecNights: 2, maxConsecWork: 4, minSenior: 1, maxNovice: 1 };
  const nurse = { id: 'n1', name: 'تست', tier: 'regular', flags: { exemptNight: true, fixedMorning: false, longWorker: false } };
  const matrix = { n1: ['OFF', 'OFF', 'OFF', 'OFF', 'OFF'] };

  assert.equal(SafetyValidator.checkNurseDay(matrix, nurse, -1, 'M', rules, 5, shifts).length, 0);
  assert.equal(SafetyValidator.checkNurseDay(matrix, nurse, 99, 'M', rules, 5, shifts).length, 0);
  assert.ok(SafetyValidator.checkNurseDay(matrix, nurse, 0, 'INVALID', rules, 5, shifts).length > 0);
  assert.ok(SafetyValidator.checkNurseDay(matrix, nurse, 0, 'L', rules, 5, shifts).length > 0);
  assert.ok(SafetyValidator.checkNurseDay(matrix, nurse, 0, 'N', rules, 5, shifts).length > 0);

  const novA = { id: 'a', name: 'الف', tier: 'novice', flags: {} };
  const novB = { id: 'b', name: 'ب', tier: 'novice', flags: {} };
  const mixMatrix = { a: ['M'], b: ['M'] };
  const mixErrs = SafetyValidator.checkDaySkillMix(mixMatrix, [novA, novB], 0, 'M', rules, 2);
  assert.ok(mixErrs.length >= 2, 'Should flag both missing senior and too many novices');
});

test('ShiftSolver generates 3 variants with skillMix and special rules audit on sample ward', () => {
  App.loadSampleWard();
  const state = core.getState();
  const days = core.getDays();
  assert.ok(state.nurses.length >= 12, 'Sample ward should have nurses');

  const variants = core.ShiftSolver.generateAll(state, days);
  assert.equal(variants.length, 3);
  for (const v of variants) {
    assert.ok(typeof v.metrics.satisfactionPct === 'number');
    assert.ok(typeof v.metrics.safetyPct === 'number');
    assert.ok(typeof v.metrics.skillMixViolations === 'number');
    assert.ok(typeof v.metrics.openSlotsCount === 'number');
    assert.ok(Array.isArray(v.metrics.specialDetails));
    assert.ok(v.metrics.specialTotal >= 0);
  }
});

test('validateBackupSchema accepts valid backup, clamps out-of-range fields, and rejects corrupt data', () => {
  assert.equal(core.validateBackupSchema(null), null);
  assert.equal(core.validateBackupSchema({ foo: 'bar' }), null);

  const cleaned = core.validateBackupSchema({
    state: {
      wardName: 'ICU',
      jYear: 1999,
      jMonth: 99,
      periodType: 'bad',
      shifts: {
        M: { enabled: true, normalCount: 500, holidayCount: -3, hours: 100, weight: 99 }
      },
      rules: { maxConsecNights: 99, maxConsecWork: 1, minSenior: -2, maxNovice: 40 },
      nurses: [{ id: '1', name: 'زهرا', tier: 'invalid', targetHours: 9999 }]
    },
    results: [{ variantId: 'fairness' }],
    selectedVariantIdx: 5
  });

  assert.ok(cleaned);
  assert.equal(cleaned.state.jYear, 1410);
  assert.equal(cleaned.state.jMonth, 12);
  assert.equal(cleaned.state.periodType, 'month');
  assert.equal(cleaned.state.shifts.M.normalCount, 30);
  assert.equal(cleaned.state.shifts.M.holidayCount, 0);
  assert.equal(cleaned.state.shifts.M.hours, 24);
  assert.equal(cleaned.state.shifts.M.weight, 5);
  assert.equal(cleaned.state.rules.maxConsecNights, 4);
  assert.equal(cleaned.state.rules.maxConsecWork, 3);
  assert.equal(cleaned.state.rules.minSenior, 0);
  assert.equal(cleaned.state.rules.maxNovice, 8);
  assert.equal(cleaned.state.nurses[0].tier, 'regular');
  assert.equal(cleaned.state.nurses[0].targetHours, 300);
  assert.equal(cleaned.selectedVariantIdx, 0);
});

test('Phase 3 Codec encodes/decodes Persian payloads, prefixes, compact matrices, and rejects invalid codes', () => {
  const { Codec } = core;
  const sample = { c: 'WRD-ABC234', nid: 's1', req: { 5: 'OFF_MANDATORY' }, note: 'پنج‌شنبه عروسی خواهرمه' };
  const encoded = 'REQ:' + Codec.encode(sample);
  const decoded = JSON.parse(JSON.stringify(Codec.decode(encoded, 'REQ')));
  assert.deepEqual(decoded, sample);

  assert.throws(() => Codec.decode('not-valid-base64!!!', 'REQ'));
  assert.throws(() => Codec.decode('short', 'REQ'));

  const nurses = [{ id: 'a' }, { id: 'b' }];
  const matrix = { a: ['M', 'OFF', 'N', 'E'], b: ['OFF', 'OFF', 'L', 'M'] };
  const compact = Codec.encodeMatrixCompact(nurses, matrix);
  const restored = JSON.parse(JSON.stringify(Codec.decodeMatrixCompact(nurses, compact)));
  assert.deepEqual(restored, matrix);

  // Backward compatibility with legacy "OFF" concatenated strings
  const legacyRestored = JSON.parse(JSON.stringify(Codec.decodeMatrixCompact(nurses, ['MOFFNE', 'OFFOFFLM'])));
  assert.deepEqual(legacyRestored, matrix);
});

test('Phase 3 TransparentLottery is deterministic, prioritizes compensatory points, updates Undo/stale, and carries points to next month', () => {
  App.loadSampleWard();
  const state = core.getState();
  const days = core.getDays();
  // Create guaranteed conflict on day 14: set requests for ALL 20 nurses to OFF_MANDATORY
  state.nurses.forEach(n => {
    state.requests[n.id] = state.requests[n.id] || {};
    state.requests[n.id][14] = 'OFF_MANDATORY';
  });
  state.compensatoryPoints = { dh16: 3, dh15: 2 };

  const conflicts = core.TransparentLottery.getConflicts(state, days);
  const c14 = conflicts.find(c => c.day.dayNum === 14);
  assert.ok(c14, 'Day 14 should be detected as a conflict');

  // Same seed produces exact same deterministic draw
  const draw1 = core.TransparentLottery.computeDraw(state, c14, state.inviteCode);
  const draw2 = core.TransparentLottery.computeDraw(state, c14, state.inviteCode);
  assert.equal(draw1.trackingCode, draw2.trackingCode);
  assert.deepEqual(draw1.winners.map(w => w.id), draw2.winners.map(w => w.id));
  assert.equal(draw1.winners[0].id, 'dh16', 'Highest compensatory points must win priority first');
  assert.equal(draw1.winners[1].id, 'dh15', 'Second highest compensatory points must win next');

  // Run lottery and check state updates + receipt + Undo
  const undoBefore = App.undoStack.length;
  core.TransparentLottery.runForDay(14);
  assert.equal(App.undoStack.length, undoBefore + 1, 'Lottery run must push Undo snapshot');
  assert.ok(state.lotteryRecords[14]?.trackingCode.startsWith('LOT-'));
  const loserId = draw1.losers[0]?.id;
  if (loserId) {
    assert.equal(state.requests[loserId][14], 'OFF_SUGGESTED');
    assert.ok((state.compensatoryPoints[loserId] || 0) >= 1);
  }

  const savedComp = JSON.parse(JSON.stringify(state.compensatoryPoints));
  App.copyToNextMonth();
  assert.deepEqual(JSON.parse(JSON.stringify(core.getState().compensatoryPoints)), savedComp);
  assert.equal(Object.keys(core.getState().lotteryRecords).length, 0);
  assert.equal(core.getState().publishedSchedule, null);
  assert.equal(core.getState().swapRequests.length, 0);
});

test('Phase 3 validateBackupSchema preserves and sanitizes Phase 3 entities', () => {
  const cleaned = core.validateBackupSchema({
    state: {
      wardName: 'CCU',
      jYear: 1405,
      jMonth: 10,
      periodType: 'month',
      shifts: { M: { enabled: true, normalCount: 2, holidayCount: 2, hours: 6.5, weight: 1 } },
      rules: { restAfterNight: 'no_day_after', maxConsecNights: 2, maxConsecWork: 5, minSenior: 1, maxNovice: 1 },
      nurses: [{ id: 'a', name: 'علی', tier: 'senior', targetHours: 160 }, { id: 'b', name: 'رضا', tier: 'regular', targetHours: 160 }],
      inviteCode: 'WRD-BAD!!',
      compensatoryPoints: { a: 99, b: -4 },
      lotteryRecords: {
        14: { dayLabel: 'پنج‌شنبه ۱۴', capacity: 2, trackingCode: 'LOT-14051014-ABCDEF', seedInput: 's', timestamp: '10:00', winners: [], losers: [] }
      },
      submittedMembers: { a: { at: '12:00', note: 'توضیح' } },
      publishedSchedule: { variantId: 'fairness', title: 'گزینه ۱', publishedAt: '12:30', matrix: { a: ['M', 'BAD', 'OFF'] } },
      swapRequests: [
        { id: 'SWP-1', fromId: 'a', toId: 'b', dayIdx: 0, dayNum: 1, reason: 'هماهنگ شد', status: 'PENDING' },
        { id: 'SWP-BAD', fromId: 'a', toId: 'a', dayIdx: 0, dayNum: 1, reason: 'خودش', status: 'PENDING' }
      ]
    }
  });

  assert.ok(cleaned);
  assert.match(cleaned.state.inviteCode, /^WRD-[A-HJ-NP-Z2-9]{6}$/);
  assert.equal(cleaned.state.compensatoryPoints.a, 50);
  assert.equal(cleaned.state.compensatoryPoints.b, 0);
  assert.equal(cleaned.state.lotteryRecords[14].trackingCode, 'LOT-14051014-ABCDEF');
  assert.equal(cleaned.state.submittedMembers.a.note, 'توضیح');
  assert.deepEqual(Array.from(cleaned.state.publishedSchedule.matrix.a), ['M', 'OFF', 'OFF']);
  assert.equal(cleaned.state.swapRequests.length, 1, 'Self-swap must be filtered out');
});

test('Deep audit fixes: Codec embedded token, parseWard long active count, removeNurse Phase 3 cleanup, loadSampleWard reset, and backup corrupt results filter', () => {
  const { Codec, OfflinePersianNLP } = core;

  // 1. Embedded chat message containing REQ:...
  const sub = { c: 'WRD-ABC234', nid: 's1', req: { 3: 'OFF_MANDATORY' }, note: 'تست' };
  const chatMsg = `سلام سرپرستار، این کد درخواست منه: REQ:${Codec.encode(sub)} ممنون`;
  assert.deepEqual(JSON.parse(JSON.stringify(Codec.decode(chatMsg, 'REQ'))), sub);

  // 2. "لانگ فعال ۱ نفر" extracts normalCount = 1
  const baseWard = {
    wardName: 'اورژانس',
    shifts: {
      M: { enabled: true, normalCount: 4, holidayCount: 4, hours: 6.5, weight: 1 },
      E: { enabled: true, normalCount: 3, holidayCount: 3, hours: 6.5, weight: 1.1 },
      N: { enabled: true, normalCount: 2, holidayCount: 2, hours: 12, weight: 1.6 },
      L: { enabled: false, normalCount: 0, holidayCount: 0, hours: 13, weight: 1.8 }
    },
    rules: { restAfterNight: 'no_day_after', maxConsecNights: 2, maxConsecWork: 5, minSenior: 1, maxNovice: 1, allowOpenSlot: true }
  };
  const parsedLong = OfflinePersianNLP.parseWard('اورژانس، صبح ۴، عصر ۳، شب ۲ نفر، لانگ فعال ۱ نفر.', baseWard);
  assert.equal(parsedLong.shifts.L.enabled, true);
  assert.equal(parsedLong.shifts.L.normalCount, 1);

  // 3. removeNurse cleans compensatoryPoints, submittedMembers, and swapRequests
  App.loadSampleWard();
  const st = core.getState();
  st.compensatoryPoints.dh15 = 2;
  st.submittedMembers.dh15 = { at: '10:00', note: 'test' };
  st.swapRequests = [{ id: 'SWP-1', fromId: 'dh15', toId: 'dh16', dayIdx: 0, dayNum: 1, reason: 'r', status: 'PENDING' }];
  App.removeNurse('dh15');
  assert.equal(core.getState().compensatoryPoints.dh15, undefined);
  assert.equal(core.getState().submittedMembers.dh15, undefined);
  assert.equal(core.getState().swapRequests.length, 0);

  // 4. loadSampleWard clears stale Phase 3 data
  core.getState().compensatoryPoints.dh16 = 5;
  core.getState().submittedMembers.dh16 = { at: '11:00', note: 'old' };
  core.getState().lotteryRecords[5] = { dayNum: 5, winners: [], losers: [] };
  App.loadSampleWard();
  assert.equal(Object.keys(core.getState().compensatoryPoints).length, 0);
  assert.equal(Object.keys(core.getState().submittedMembers).length, 0);
  assert.equal(Object.keys(core.getState().lotteryRecords).length, 0);

  // 5. validateBackupSchema filters corrupt results missing matrix/metrics
  const cleaned = core.validateBackupSchema({
    state: { nurses: [{ id: 'a', name: 'تست', tier: 'regular', targetHours: 160 }], shifts: baseWard.shifts },
    results: [{ variantId: 'broken' }, { variantId: 'ok', matrix: { a: ['M'] }, metrics: { safetyPct: 100 } }]
  });
  assert.equal(cleaned.results.length, 1);
  assert.equal(cleaned.results[0].variantId, 'ok');
});

test('App Bento 4-theme cycling covers clinical-night, pearl-light, cardiac-emerald, and oled-night', () => {
  const seen = [];
  const attrs = {};
  const h = createHarness();
  h.ctx.document.documentElement.setAttribute = (k, v) => { attrs[k] = v; };
  h.ctx.document.documentElement.getAttribute = (k) => attrs[k] || null;
  h.App.applyTheme('clinical-night', true);
  seen.push(attrs['data-v41-theme']);
  for (let i = 0; i < 4; i++) {
    h.App.toggleTheme();
    seen.push(attrs['data-v41-theme']);
  }
  assert.deepEqual(seen, ['clinical-night', 'pearl-light', 'cardiac-emerald', 'oled-night', 'clinical-night']);
});

test('VoiceInput stays continuous across no-speech/onend, never overwrites edits, and stops cleanly on step switch', () => {
  const h = createHarness();
  // Wire real lib/clinical-core.js into the harness so we verify the primary CardiacCore voice engine path
  const coreCode = fs.readFileSync(path.resolve(process.cwd(), 'lib/clinical-core.js'), 'utf8');
  vm.runInContext(coreCode, h.ctx, { filename: 'lib/clinical-core.js' });
  assert.equal(typeof h.ctx.CardiacCore?.createVoiceDictation, 'function');

  const elements = {
    aiWardInput: { value: 'بخش داخلی', scrollTop: 0, scrollHeight: 100, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => {} },
    aiWardInterim: { textContent: '', style: { display: 'none' } },
    aiWardVoiceBtn: { textContent: 'ورودی صوتی', classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false } },
    aiReqInput: { value: '', scrollTop: 0, scrollHeight: 100, addEventListener: () => {}, removeEventListener: () => {}, dispatchEvent: () => {} },
    aiReqInterim: { textContent: '', style: { display: 'none' } },
    aiReqVoiceBtn: { textContent: 'ویس فارسی', classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false } }
  };
  h.ctx.document.getElementById = (id) => elements[id] || {
    value: '', textContent: '', innerHTML: '', style: {}, classList: { add: () => {}, remove: () => {}, toggle: () => {}, contains: () => false },
    setAttribute: () => {}, getAttribute: () => null, querySelectorAll: () => [], querySelector: () => null
  };

  const instances = [];
  const timers = [];
  h.ctx.setTimeout = (fn) => { timers.push(fn); return timers.length; };
  h.ctx.clearTimeout = () => {};
  h.ctx.SpeechRecognition = function FakeSR() {
    this.lang = '';
    this.continuous = false;
    this.interimResults = false;
    this.start = () => { this.started = true; };
    this.stop = () => { this.stopped = true; if (this.onend) this.onend(); };
    this.abort = () => { this.aborted = true; if (this.onend) this.onend(); };
    instances.push(this);
  };

  const VoiceInput = h.core.VoiceInput;
  const started = VoiceInput.toggle('aiWardInput', elements.aiWardVoiceBtn);
  assert.equal(started, true);
  assert.equal(instances.length, 1);
  assert.equal(instances[0].continuous, true, 'Voice recognition must stay in continuous mode');
  assert.equal(instances[0].interimResults, true);

  // Simulate Android silence error + premature session end -> must auto-restart and keep recording active
  instances[0].onerror({ error: 'no-speech' });
  instances[0].onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'صبح ۴ نفر' } }]
  });
  assert.equal(elements.aiWardInput.value, 'بخش داخلی صبح ۴ نفر');

  instances[0].onend();
  assert.ok(timers.length >= 1, 'onend while active must schedule automatic reconnect');
  // Execute reconnect timer
  timers.shift()();
  assert.equal(instances.length, 2, 'Should spin up a fresh recognition session automatically');
  assert.equal(VoiceInput.activeTargetId, 'aiWardInput');

  // Switching to step 4 must stop recording cleanly
  h.App.goStep(4);
  assert.equal(VoiceInput.activeTargetId, null);
});

test('Iranian teaching hospital policy keeps head/staff at 0 overtime and shifts extra hours to Tarhi/novice over senior', () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  // Synthetic teaching-ward configuration where head/staff explicitly have 0 maxOvertime
  state.productivity = { ...state.productivity, enabled: false };
  state.shifts = {
    M: { enabled: true, normalCount: 5, holidayCount: 4, hours: 6.5, weight: 1.0 },
    E: { enabled: true, normalCount: 4, holidayCount: 3, hours: 6.5, weight: 1.1 },
    N: { enabled: true, normalCount: 3, holidayCount: 3, hours: 12.0, weight: 1.6 },
    L: { enabled: false, normalCount: 0, holidayCount: 0, hours: 13.0, weight: 1.8 }
  };
  state.rules = {
    ...state.rules,
    workloadPolicy: 'iran_teaching',
    maxNovice: 2,
    allowED: false,
    allowDN: false,
    allowEN: false,
    requireShiftSupervisor: false
  };
  state.nurses = [
    { id: 'h1', name: 'سرپرستار', tier: 'head', shiftPattern: 'M', targetHours: 125, maxOvertime: 0, reductionHours: 24, flags: { exemptNight: true, fixedMorning: true, longWorker: false } },
    { id: 'st1', name: 'استف', tier: 'staff', shiftPattern: 'M', targetHours: 125, maxOvertime: 0, reductionHours: 24, flags: { exemptNight: true, fixedMorning: true, longWorker: false } },
    ...Array.from({ length: 5 }, (_, i) => ({ id: `sn${i+1}`, name: `ارشد ${i+1}`, tier: 'senior', shiftPattern: 'MEN', targetHours: 128, maxOvertime: 30, reductionHours: 20, flags: { exemptNight: false, fixedMorning: false, longWorker: false } })),
    ...Array.from({ length: 5 }, (_, i) => ({ id: `rg${i+1}`, name: `رسمی ${i+1}`, tier: 'regular', shiftPattern: 'MEN', targetHours: 132, maxOvertime: 60, reductionHours: 16, flags: { exemptNight: false, fixedMorning: false, longWorker: false } })),
    ...Array.from({ length: 4 }, (_, i) => ({ id: `nv${i+1}`, name: `طرحی ${i+1}`, tier: 'novice', shiftPattern: 'MEN', targetHours: 135, maxOvertime: 100, reductionHours: 12, flags: { exemptNight: false, fixedMorning: false, longWorker: true } }))
  ];
  state.requests = {};
  state.locks = {};
  state.specialRules = {};

  const variants = h.core.ShiftSolver.generateAll(state, days);
  assert.equal(variants.length, 3);
  for (const v of variants) {
    const rs = v.metrics.roleSummary;
    assert.ok(rs, 'roleSummary must be computed');
    assert.equal(rs.head.avgOvertime, 0, 'Head nurse must have zero overtime');
    assert.equal(rs.staff.avgOvertime, 0, 'Staff nurse must have zero overtime');
    assert.ok(
      rs.novice.avgHours > rs.senior.avgHours,
      `Expected novice/Tarhi avgHours (${rs.novice.avgHours}) > senior avgHours (${rs.senior.avgHours}) in ${v.variantId}`
    );
    assert.ok(
      rs.novice.avgOvertime >= rs.senior.avgOvertime,
      `Expected novice/Tarhi avgOvertime (${rs.novice.avgOvertime}) >= senior avgOvertime (${rs.senior.avgOvertime}) in ${v.variantId}`
    );
  }
});

test('Hospital formatting helpers match official Iranian roster sheet (HH:MM, post-night rest -, supervisor *, and legacy backup migration)', () => {
  const { formatHoursMM, formatHospitalCell, Exporter, validateBackupSchema } = core;
  assert.equal(formatHoursMM(157.5), '157:30');
  assert.equal(formatHoursMM(121.6667), '121:40');
  assert.equal(formatHoursMM(0), '0:00');

  assert.equal(formatHospitalCell('OFF', 'N', false, 'en_hospital', false).text, '-');
  assert.equal(formatHospitalCell('OFF', 'M', false, 'en_hospital', false).text, 'OFF');
  assert.equal(formatHospitalCell('OFF', 'M', false, 'en_hospital', true).text, '');
  assert.equal(formatHospitalCell('M', 'OFF', true, 'en_hospital', false).text, '*D');
  assert.equal(formatHospitalCell('N', 'OFF', false, 'en_hospital', false).text, 'N');
  assert.equal(formatHospitalCell('M', 'OFF', true, 'fa_short', false).text, '*ص');

  // Legacy backup without new fields migrates cleanly with defaults
  const legacy = validateBackupSchema({
    state: {
      wardName: 'CCU',
      shifts: { M: { enabled: true, normalCount: 2, holidayCount: 2, hours: 6.5, weight: 1 } },
      rules: { maxConsecNights: 2, maxConsecWork: 5 },
      nurses: [
        { id: 'h', name: 'زهرا', tier: 'head', targetHours: 125 },
        { id: 'st', name: 'مریم', tier: 'staff', targetHours: 125 },
        { id: 'nv', name: 'سارا', tier: 'novice', targetHours: 135 }
      ]
    }
  });
  assert.equal(legacy.state.rules.workloadPolicy, 'iran_teaching');
  assert.equal(legacy.state.nurses[0].tier, 'head');
  assert.equal(legacy.state.nurses[0].maxOvertime, 0);
  assert.equal(legacy.state.nurses[1].tier, 'staff');
  assert.equal(legacy.state.nurses[1].maxOvertime, 0);
  assert.equal(legacy.state.nurses[2].reductionHours, 12);
  assert.equal(legacy.state.nurses[2].employmentType, 'طرحی');

  // Official table preview renders required Iranian hospital columns and legend
  const h = createHarness();
  h.App.loadSampleWard();
  const variants = h.core.ShiftSolver.generateAll(h.core.getState(), h.core.getDays());
  const htmlOut = h.core.Exporter.buildOfficialTableHTML(variants[0]);
  for (const marker of ['ردیف', 'نام و نام خانوادگی', 'نوع', 'سمت', 'استخدام', 'مدرک', 'سابقه', 'کاهش', 'کارکرد', 'موظفی', 'اضافه', 'کسر', 'مسئول شیفت', 'استراحت']) {
    assert.ok(htmlOut.includes(marker), `Official export preview missing "${marker}"`);
  }
  assert.equal(Exporter.colLetter(0), 'A');
  assert.equal(Exporter.colLetter(25), 'Z');
  assert.equal(Exporter.colLetter(26), 'AA');
});

test('Combined shifts (ED, DN, EN) obey clinical safety, night-rest, component skill-mix, and hospital formatting', () => {
  const { SafetyValidator, getShiftComponents, hasNightComponent, getShiftHours, formatHospitalCell, computeSupervisorMap, isCombinedShift } = core;
  assert.equal(isCombinedShift('ED'), true);
  assert.equal(isCombinedShift('DN'), true);
  assert.equal(isCombinedShift('EN'), true);
  assert.equal(isCombinedShift('M'), false);
  assert.deepEqual(Array.from(getShiftComponents('ED')), ['M', 'E']);
  assert.deepEqual(Array.from(getShiftComponents('DN')), ['M', 'N']);
  assert.deepEqual(Array.from(getShiftComponents('EN')), ['E', 'N']);
  assert.equal(hasNightComponent('ED'), false);
  assert.equal(hasNightComponent('DN'), true);
  assert.equal(hasNightComponent('EN'), true);

  const shifts = {
    M: { enabled: true, hours: 6.5, weight: 1.0 },
    E: { enabled: true, hours: 6.5, weight: 1.1 },
    N: { enabled: true, hours: 12.0, weight: 1.6 },
    L: { enabled: false, hours: 13.0, weight: 1.8 }
  };
  assert.equal(getShiftHours('ED', shifts), 13);
  assert.equal(getShiftHours('DN', shifts), 18.5);
  assert.equal(getShiftHours('EN', shifts), 18.5);

  const rulesDisabled = { allowED: false, allowDN: false, allowEN: false, restAfterNight: 'no_day_after', maxConsecNights: 2, maxConsecWork: 5, minSenior: 1, maxNovice: 2 };
  const rulesEnabled = { ...rulesDisabled, allowED: true, allowDN: true, allowEN: true };
  const nurse = { id: 'n1', name: 'علی', tier: 'regular', flags: { exemptNight: false, fixedMorning: false, longWorker: true } };
  const exemptNurse = { id: 'n2', name: 'زهرا', tier: 'regular', flags: { exemptNight: true, fixedMorning: false, longWorker: true } };

  // Disabled flags block combined shifts
  assert.ok(SafetyValidator.checkNurseDay({ n1: ['ED', 'OFF', 'OFF'] }, nurse, 0, 'ED', rulesDisabled, 3, shifts).length > 0);
  // Enabled flags allow ED when safe
  assert.equal(SafetyValidator.checkNurseDay({ n1: ['ED', 'OFF', 'OFF'] }, nurse, 0, 'ED', rulesEnabled, 3, shifts).length, 0);
  // exemptNight blocks DN and EN, allows ED
  assert.ok(SafetyValidator.checkNurseDay({ n2: ['DN', 'OFF'] }, exemptNurse, 0, 'DN', rulesEnabled, 2, shifts).length > 0);
  assert.ok(SafetyValidator.checkNurseDay({ n2: ['EN', 'OFF'] }, exemptNurse, 0, 'EN', rulesEnabled, 2, shifts).length > 0);
  assert.equal(SafetyValidator.checkNurseDay({ n2: ['ED', 'OFF'] }, exemptNurse, 0, 'ED', rulesEnabled, 2, shifts).length, 0);
  // Post-night rest enforced after DN and EN
  assert.ok(SafetyValidator.checkNurseDay({ n1: ['DN', 'M'] }, nurse, 1, 'M', rulesEnabled, 2, shifts).length > 0);
  assert.ok(SafetyValidator.checkNurseDay({ n1: ['EN', 'E'] }, nurse, 1, 'E', rulesEnabled, 2, shifts).length > 0);
  assert.equal(SafetyValidator.checkNurseDay({ n1: ['DN', 'OFF'] }, nurse, 0, 'DN', rulesEnabled, 2, shifts).length, 0);
  // Consecutive night count includes DN/EN
  assert.ok(SafetyValidator.checkNurseDay({ n1: ['DN', 'N', 'N'] }, nurse, 2, 'N', rulesEnabled, 3, shifts).length > 0);

  // Dual-shift skill-mix coverage: ED counts for both M and E
  const senior = { id: 's1', name: 'ارشد', tier: 'senior', flags: {} };
  const novice = { id: 'v1', name: 'طرحی', tier: 'novice', flags: {} };
  const mixMx = { s1: ['ED'], v1: ['M'] };
  assert.equal(SafetyValidator.checkDaySkillMix(mixMx, [senior, novice], 0, 'M', rulesEnabled, 2).length, 0);
  assert.equal(SafetyValidator.checkDaySkillMix(mixMx, [senior, novice], 0, 'E', rulesEnabled, 1).length, 0);

  // Hospital cell formatting & post-night rest dash after DN/EN
  assert.equal(formatHospitalCell('ED', 'OFF', false, 'en_hospital', false).text, 'D,E');
  assert.equal(formatHospitalCell('DN', 'OFF', false, 'en_hospital', false).text, 'D,N');
  assert.equal(formatHospitalCell('EN', 'OFF', false, 'en_hospital', false).text, 'E,N');
  assert.equal(formatHospitalCell('ED', 'OFF', true, 'en_hospital', false).text, '*D,E');
  assert.equal(formatHospitalCell('ED', 'OFF', false, 'fa_short', false).text, 'ع/ص');
  assert.equal(formatHospitalCell('OFF', 'DN', false, 'en_hospital', false).text, '-');
  assert.equal(formatHospitalCell('OFF', 'EN', false, 'en_hospital', false).text, '-');

  const supMapHol = computeSupervisorMap({ s1: ['ED'], v1: ['M'] }, [senior, novice], [{ idx: 0, isHoliday: true }]);
  assert.equal(supMapHol[0].M, 's1');
  const supMapWork = computeSupervisorMap({ s1: ['ED'], v1: ['M'] }, [senior, novice], [{ idx: 0, isHoliday: false, dow: 0 }]);
  assert.equal(supMapWork[0].M, undefined);
});

test('Combined shifts Codec round-trip, backup schema, solver pending proposal, and approve/reject workflow with export lock', () => {
  const { Codec, validateBackupSchema, ShiftSolver } = core;
  const nurses = [{ id: 'a' }, { id: 'b' }];
  const matrix = {
    a: ['M', 'ED', 'OFF', 'DN'],
    b: ['EN', 'OFF', 'N', 'L']
  };
  const encoded = Codec.encodeMatrixCompact(nurses, matrix);
  assert.deepEqual(JSON.parse(JSON.stringify(Codec.decodeMatrixCompact(nurses, encoded))), matrix);

  // Legacy compact string still decodes accurately
  const legacyDec = JSON.parse(JSON.stringify(Codec.decodeMatrixCompact(nurses, ['MOFFNE', 'OFFLM'])));
  assert.deepEqual(legacyDec, { a: ['M', 'OFF', 'N', 'E'], b: ['OFF', 'L', 'M'] });

  // Short-staffed ward with ED/DN/EN enabled proposes PENDING combined shifts that require approval before export
  const h = createHarness();
  const st = h.core.getState();
  st.periodType = 'weekly';
  st.jYear = 1405;
  st.jMonth = 10;
  st.shifts = {
    M: { enabled: true, normalCount: 2, holidayCount: 2, hours: 6.5, weight: 1.0 },
    E: { enabled: true, normalCount: 2, holidayCount: 2, hours: 6.5, weight: 1.1 },
    N: { enabled: true, normalCount: 1, holidayCount: 1, hours: 12.0, weight: 1.6 },
    L: { enabled: false, normalCount: 0, holidayCount: 0, hours: 13.0, weight: 1.8 }
  };
  st.rules = {
    restAfterNight: 'no_day_after',
    maxConsecNights: 2,
    maxConsecWork: 6,
    minSenior: 1,
    maxNovice: 2,
    workloadPolicy: 'iran_teaching',
    allowOpenSlot: true,
    allowED: true,
    allowDN: true,
    allowEN: true,
    combinedRequireApproval: true
  };
  st.nurses = [
    { id: 's1', name: 'سارا', tier: 'senior', targetHours: 40, maxOvertime: 60, reductionHours: 0, flags: { exemptNight: false, fixedMorning: false, longWorker: true } },
    { id: 'r1', name: 'نیما', tier: 'regular', targetHours: 40, maxOvertime: 60, reductionHours: 0, flags: { exemptNight: false, fixedMorning: false, longWorker: true } },
    { id: 'v1', name: 'مهسا', tier: 'novice', targetHours: 40, maxOvertime: 80, reductionHours: 0, flags: { exemptNight: false, fixedMorning: false, longWorker: true } }
  ];
  st.requests = {};
  st.locks = {};
  st.specialRules = {};

  const variants = ShiftSolver.generateAll(st, h.core.getDays());
  h.App.results = variants;
  h.App.selectedVariantIdx = 0;

  const v0 = variants[0];
  assert.ok(v0.combinedApprovals.length > 0, 'Short-staffed ward with combined shifts enabled should propose at least one combined shift');
  assert.ok(v0.combinedApprovals.every(a => a.status === 'PENDING'), 'All solver-proposed combined shifts must start PENDING');
  assert.ok(v0.metrics.pendingCombinedCount > 0);

  // Export guardrail MUST block while pending approvals exist
  assert.equal(h.App.ensureCombinedApprovedForExport('خروجی اکسل'), false);

  // Approve first item -> status APPROVED & Undo recorded
  const undoBefore = h.App.undoStack.length;
  const firstItem = v0.combinedApprovals[0];
  h.core.approveCombinedShift(firstItem.id);
  assert.equal(firstItem.status, 'APPROVED');
  assert.equal(h.App.undoStack.length, undoBefore + 1);

  // Reject remaining items (if any) -> cell reverts to prevShift
  const nextPending = h.core.getPendingCombinedApprovals(v0);
  if (nextPending.length > 0) {
    const rItem = nextPending[0];
    h.core.rejectCombinedShift(rItem.id);
    assert.equal(rItem.status, 'REJECTED');
    assert.equal(v0.matrix[rItem.nurseId][rItem.dayIdx], rItem.prevShift);
  }
  h.App.rejectAllCombinedShifts();
  assert.equal(h.core.getPendingCombinedApprovals(v0).length, 0);
  assert.equal(h.App.ensureCombinedApprovedForExport('خروجی اکسل'), true);

  // Backup schema preserves combined rules and combinedApprovals
  const backup = validateBackupSchema({ state: st, results: variants, selectedVariantIdx: 0 });
  assert.equal(backup.state.rules.allowED, true);
  assert.equal(backup.state.rules.allowDN, true);
  assert.equal(backup.state.rules.allowEN, true);
  assert.equal(backup.state.rules.combinedRequireApproval, true);
  assert.ok(backup.results[0].combinedApprovals.length > 0);
});

test('Productivity Law engine computes exact duty hours and normal/holiday/combined shift hours', () => {
  const { calcAutoTargetHours, calcShiftHoursForDay, formatHoursMM } = core;
  const prod = {
    enabled: true,
    baseMonthlyHours: 145,
    baseHoursZeroRed: 146 + 40/60,
    reductionFactorMin: 50,
    morningNormalMult: 1.0,
    morningHolidayMult: 1.5,
    eveningNormalMult: 1.2,
    eveningHolidayMult: 1.5,
    nightNormalMult: 1.5,
    nightHolidayMult: 1.5,
    legalOvertimeCap: 80
  };
  const shifts = {
    M: { enabled: true, hours: 7.0 },
    E: { enabled: true, hours: 7.0 },
    N: { enabled: true, hours: 13.0 },
    L: { enabled: false, hours: 13.0 }
  };

  // Auto duty formula (موظفی بر اساس کاهش کار)
  assert.equal(formatHoursMM(calcAutoTargetHours(0, prod)), '146:40');
  assert.equal(formatHoursMM(calcAutoTargetHours(12, prod)), '135:00');
  assert.equal(formatHoursMM(calcAutoTargetHours(16, prod)), '131:40');
  assert.equal(formatHoursMM(calcAutoTargetHours(20, prod)), '128:20');
  assert.equal(formatHoursMM(calcAutoTargetHours(24, prod)), '125:00');
  assert.equal(formatHoursMM(calcAutoTargetHours(28, prod)), '121:40');

  // Normal day vs Holiday multipliers (sc, isHoliday, shiftsCfg, prod)
  assert.equal(formatHoursMM(calcShiftHoursForDay('M', false, shifts, prod)), '7:00');
  assert.equal(formatHoursMM(calcShiftHoursForDay('M', true, shifts, prod)), '10:30');
  assert.equal(formatHoursMM(calcShiftHoursForDay('E', false, shifts, prod)), '8:24');
  assert.equal(formatHoursMM(calcShiftHoursForDay('E', true, shifts, prod)), '10:30');
  assert.equal(formatHoursMM(calcShiftHoursForDay('N', false, shifts, prod)), '19:30');
  assert.equal(formatHoursMM(calcShiftHoursForDay('N', true, shifts, prod)), '19:30');
  // Combined shifts sum component minutes for that day
  assert.equal(formatHoursMM(calcShiftHoursForDay('ED', false, shifts, prod)), '15:24');
  assert.equal(formatHoursMM(calcShiftHoursForDay('ED', true, shifts, prod)), '21:00');
  assert.equal(formatHoursMM(calcShiftHoursForDay('DN', false, shifts, prod)), '26:30');
  assert.equal(formatHoursMM(calcShiftHoursForDay('EN', false, shifts, prod)), '27:54');
  assert.equal(formatHoursMM(calcShiftHoursForDay('EN', true, shifts, prod)), '30:00');
});

test('Confirmed 17-nurse Dr. Heshmat Bahman 1405 roster enforces 6-group habits, hard 120h OT cap, E->D ban, *E/*N eligibility, Ashkan 7-8x EN, zero deficit, and auto-scheduled students', () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();

  assert.equal(state.nurses.length, 17, 'Must contain strictly the 17 confirmed real nurses');
  assert.equal(state.jYear, 1405);
  assert.equal(state.jMonth, 11, 'Bahman 1405 must be loaded by default');
  assert.equal(days.length, 30);
  assert.equal(days[0].dow, 5, '1 Bahman 1405 must be Thursday');
  assert.deepEqual(
    Array.from(days.filter(d => d.isHoliday).map(d => d.dayNum)),
    [2, 4, 9, 16, 22, 23, 30],
    'Bahman 1405 holidays must include Fridays plus 4 Bahman (Nim-e Shaban) and 22 Bahman'
  );
  assert.equal(state.productivity.hardOvertimeCap, 120);
  assert.equal(state.rules.maxConsecNights, 1);
  assert.equal(state.rules.forbidEveningToMorning, true);
  assert.equal(state.rules.requireShiftSupervisor, true);
  assert.equal(state.rules.restrictCombinedToGroup5, true);

  const expectedNames = [
    'سکینه مولائی ویشکائی',
    'لیلا مبرهن یکتا',
    'محمود آرزومندی',
    'ایوب بهاری',
    'سیده شیوا سید مدلل کار',
    'معصومه خرسند بنکدهی',
    'اشکان کرمی چروده',
    'سیده مریم زبردست',
    'سیده هانیه درندی شیرکوهی',
    'مهسا پورشادمان',
    'فتانه خلیلی',
    'سیده سمانه جلالی اصلی چکوسری',
    'مرتضی شکوری زارع',
    'حسین هژبر سروندانی',
    'آیدین شفقت رودسری',
    'محمدمهدی محمدی',
    'علی محمدی'
  ];
  assert.deepEqual(Array.from(state.nurses.map(n => n.name)), expectedNames);

  const dh16 = state.nurses.find(n => n.id === 'dh16');
  const dh17 = state.nurses.find(n => n.id === 'dh17');
  const dh4 = state.nurses.find(n => n.id === 'dh4');
  assert.equal(dh16.name, 'محمدمهدی محمدی');
  assert.equal(dh17.name, 'علی محمدی');
  assert.equal(dh16.seniority, '0,9');
  assert.equal(dh17.seniority, '0,9');
  assert.equal(dh16.employmentType, 'طرحی');
  assert.equal(dh17.employmentType, 'طرحی');
  assert.equal(h.core.formatHoursMM(dh16.targetHours), '135:00');
  assert.equal(h.core.formatHoursMM(dh17.targetHours), '135:00');
  assert.ok(state.nurses.indexOf(dh16) < state.nurses.indexOf(dh17), 'محمدمهدی محمدی must rank above علی محمدی');

  // Supervisor eligibility guardrails (explicit excluded staff + eligible pool)
  const excludedSupIds = ['dh3', 'dh4', 'dh7', 'dh10', 'dh13', 'dh15', 'dh16', 'dh17'];
  const eligibleSupIds = ['dh5', 'dh6', 'dh8', 'dh9', 'dh11', 'dh12', 'dh14'];
  for (const id of excludedSupIds) {
    assert.equal(h.core.isNurseEligibleSupervisor(state.nurses.find(n => n.id === id)), false, `${id} must NOT be eligible supervisor`);
  }
  for (const id of eligibleSupIds) {
    assert.equal(h.core.isNurseEligibleSupervisor(state.nurses.find(n => n.id === id)), true, `${id} MUST be eligible supervisor`);
  }

  const dh7 = state.nurses.find(n => n.id === 'dh7');
  assert.equal(dh7.shiftPattern, 'EN');
  assert.equal(dh7.strictOnlyCombinedEN, true);
  assert.equal(dh7.habitGroup, 5);
  assert.equal(dh7.combinedTargetMin, 7);
  assert.equal(dh7.combinedTargetMax, 8);

  const dh8 = state.nurses.find(n => n.id === 'dh8');
  const dh12 = state.nurses.find(n => n.id === 'dh12');
  assert.equal(dh8.flags.clinicNurse, true);
  assert.equal(dh12.flags.clinicNurse, true);

  // Verify default 2 auto-scheduled auxiliary students (A, B)
  assert.equal(state.students.enabled, true);
  assert.equal(state.students.count, 2);
  assert.equal(state.students.autoSchedule, true);

  // Verify SafetyValidator enforces clinic nurse (Sat-Wed M only; Thu/Fri/Holiday M or E), strict EN, Group 5 combined ban, and E->D ban directly
  const nonHolSatWed = days.find(d => !d.isHoliday && d.dow >= 0 && d.dow <= 4);
  const thuNonHol = days.find(d => !d.isHoliday && d.dow === 5);
  const holDay = days.find(d => d.isHoliday);
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, nonHolSatWed.idx, 'E', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  // Default clinicHolidaysOnly=true blocks Sat-Wed ward shifts; toggling false allows M
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, nonHolSatWed.idx, 'M', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  state.wardOptions.clinicHolidaysOnly = false;
  assert.equal(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, nonHolSatWed.idx, 'M', state.rules, days.length, state.shifts, nonHolSatWed).length, 0);
  state.wardOptions.clinicHolidaysOnly = true;
  assert.equal(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, thuNonHol.idx, 'E', state.rules, days.length, state.shifts, thuNonHol).length, 0);
  assert.equal(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, holDay.idx, 'E', state.rules, days.length, state.shifts, holDay).length, 0);
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh8: Array(days.length).fill('OFF') }, dh8, holDay.idx, 'N', state.rules, days.length, state.shifts, holDay).length > 0);
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh7: Array(days.length).fill('OFF') }, dh7, nonHolSatWed.idx, 'M', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh7: Array(days.length).fill('OFF') }, dh7, nonHolSatWed.idx, 'E', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh7: Array(days.length).fill('OFF') }, dh7, nonHolSatWed.idx, 'N', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  // Group 4 nurse cannot take combined shifts
  const dh6 = state.nurses.find(n => n.id === 'dh6');
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh6: Array(days.length).fill('OFF') }, dh6, nonHolSatWed.idx, 'EN', state.rules, days.length, state.shifts, nonHolSatWed).length > 0);
  // Reverse E->D rotation forbidden
  const edRow = Array(days.length).fill('OFF');
  edRow[0] = 'E';
  edRow[1] = 'M';
  assert.ok(h.core.SafetyValidator.checkNurseDay({ dh6: edRow }, dh6, 1, 'M', state.rules, days.length, state.shifts, days[1]).length > 0);

  // Verify ALL 3 generated variants obey every hard constraint
  const group5Ids = new Set(['dh7', 'dh13', 'dh14', 'dh15', 'dh16', 'dh17']);
  const bannedSupIds = new Set(['dh1', 'dh2', ...excludedSupIds]);
  assert.equal(h.App.results.length, 3);
  const expectedCaps = {
    dh1: 35, dh2: 35, dh3: 70, dh4: 80, dh5: 60, dh6: 70, dh7: 110,
    dh8: 40, dh9: 70, dh10: 70, dh11: 70, dh12: 40, dh13: 100,
    dh14: 100, dh15: 100, dh16: 100, dh17: 100
  };
  for (const [id, cap] of Object.entries(expectedCaps)) {
    assert.equal(state.nurses.find(n => n.id === id).maxOvertime, cap, `${id} default maxOvertime must be ${cap}`);
  }
  for (const v of h.App.results) {
    const stats = h.core.ShiftSolver.computeNurseStats(v.matrix, state, days);
    assert.equal(v.metrics.overCapCount, 0, `${v.variantId}: must have 0 nurses exceeding personal OT cap`);
    assert.equal(v.metrics.deficitCount, 0, `${v.variantId}: must have 0 deficit nurses`);
    assert.equal(v.metrics.reverseEDTotal, 0, `${v.variantId}: must have 0 reverse E->D transitions`);
    if (v.metrics.openSlotsCount > 0) {
      const { proposals } = h.core.ShortageResolver.buildProposals(v.matrix, state, days, {}, new Set());
      assert.equal(proposals.length, v.metrics.openSlotsCount, `${v.variantId}: ShortageResolver must propose cover for every open slot`);
      assert.ok(proposals.some(p => p.cand !== null), `${v.variantId}: ShortageResolver must find candidates waiting for approval`);
    }
    for (const n of state.nurses) {
      assert.ok(stats[n.id].overtime <= expectedCaps[n.id] + 0.01, `${v.variantId}: ${n.id} exceeded ${expectedCaps[n.id]}h OT cap (${h.core.formatHoursMM(stats[n.id].overtime)})`);
      assert.ok(stats[n.id].deficit <= 0.01, `${v.variantId}: ${n.id} has deficit (${h.core.formatHoursMM(stats[n.id].deficit)})`);
      // Combined shifts strictly restricted to Group 5
      if (!group5Ids.has(n.id)) {
        const hasComb = v.matrix[n.id].some(sc => h.core.isCombinedShift(sc));
        assert.equal(hasComb, false, `${v.variantId}: non-Group-5 nurse ${n.id} got a combined shift`);
      }
    }
    // Check supervisor map never picks excluded staff, *D only on Thu/Fri/Hol? strictly Fri/Hol without head/staff, and dh5 is ALWAYS *E on her 3 E shifts
    const supMap = h.core.computeSupervisorMap(v.matrix, state.nurses, days);
    let dh5ECount = 0;
    let dh6MCount = 0;
    for (const d of days) {
      for (const sc of ['E', 'N']) {
        const hasSc = state.nurses.some(nn => h.core.getShiftComponents(v.matrix[nn.id][d.idx]).includes(sc));
        if (!hasSc) continue;
        const sid = supMap[d.idx]?.[sc];
        if (v.metrics.openSlotsCount === 0) {
          assert.ok(sid && !bannedSupIds.has(sid), `${v.variantId}: invalid supervisor ${sid} on day ${d.dayNum} ${sc}`);
        } else if (sid) {
          assert.ok(!bannedSupIds.has(sid), `${v.variantId}: banned supervisor ${sid} on day ${d.dayNum} ${sc}`);
        }
      }
      const isHolOrFri = d.isHoliday || d.dow === 6;
      const hasHeadOrStaffM = ['dh1', 'dh2'].some(id => v.matrix[id][d.idx] === 'M');
      if (!isHolOrFri) {
        assert.ok(!supMap[d.idx]?.M, `${v.variantId}: unexpected *D supervisor on non-holiday day ${d.dayNum}`);
      } else if (!hasHeadOrStaffM && v.metrics.openSlotsCount === 0) {
        assert.ok(supMap[d.idx]?.M && !bannedSupIds.has(supMap[d.idx].M), `${v.variantId}: missing or invalid *D supervisor on holiday/Friday day ${d.dayNum}`);
      } else if (supMap[d.idx]?.M) {
        assert.ok(!bannedSupIds.has(supMap[d.idx].M), `${v.variantId}: banned *D supervisor on holiday/Friday day ${d.dayNum}`);
      }
      if (v.matrix.dh4[d.idx] === 'M' || v.matrix.dh4[d.idx] === 'DN' || v.matrix.dh4[d.idx] === 'DE') {
        assert.ok(d.isHoliday || d.dow === 5 || d.dow === 6, `${v.variantId}: dh4 got morning shift on non-Thu/Fri/Hol day ${d.dayNum}`);
      }
      if (v.matrix.dh5[d.idx] === 'E') {
        dh5ECount++;
        assert.equal(supMap[d.idx]?.E, 'dh5', `${v.variantId}: dh5 on day ${d.dayNum} E must be *E supervisor`);
      }
      if (v.matrix.dh6[d.idx] === 'M') dh6MCount++;
    }
    assert.equal(dh5ECount, 3, `${v.variantId}: dh5 E count ${dh5ECount} must be exactly 3`);
    assert.ok(dh6MCount >= 1, `${v.variantId}: dh6 must have at least 1 M shift, got ${dh6MCount}`);
    // Mollaei (dh1) & Mobarehan (dh2) non-holiday Thursdays: 2 weeks both M, 1 week dh1 OFF, adjacent week dh2 OFF
    const nonHolThus = days.filter(d => !d.isHoliday && d.dow === 5);
    assert.equal(nonHolThus.length, 4, `${v.variantId}: Bahman 1405 must have 4 non-holiday Thursdays`);
    let thuBothM = 0, thuDh1Off = -1, thuDh2Off = -1;
    nonHolThus.forEach((d, pos) => {
      const s1 = v.matrix.dh1[d.idx], s2 = v.matrix.dh2[d.idx];
      if (s1 === 'M' && s2 === 'M') thuBothM++;
      else if (s1 === 'OFF' && s2 === 'M') thuDh1Off = pos;
      else if (s1 === 'M' && s2 === 'OFF') thuDh2Off = pos;
      else assert.fail(`${v.variantId}: unexpected dh1/dh2 Thursday pair ${s1}/${s2} on day ${d.dayNum}`);
    });
    assert.equal(thuBothM, 2, `${v.variantId}: dh1 & dh2 must both work exactly 2 non-holiday Thursdays`);
    assert.ok(thuDh1Off >= 0 && thuDh2Off >= 0 && Math.abs(thuDh1Off - thuDh2Off) === 1, `${v.variantId}: dh1 and dh2 Thursday OFFs must be in consecutive non-holiday weeks`);
    // Clinic rule (default clinicManualOnly=true): separated from ward roster & strictly blank (OFF) for manual head-nurse decision
    assert.equal(state.wardOptions.clinicManualOnly, true);
    for (const cId of ['dh8', 'dh12']) {
      const cTotal = v.matrix[cId].filter(sc => sc !== 'OFF').length;
      assert.equal(cTotal, 0, `${v.variantId}: separated manual clinic nurse ${cId} must stay blank (OFF), got ${cTotal}`);
      assert.equal(stats[cId].excludedFromTotals, true, `${v.variantId}: clinic nurse ${cId} must be excluded from ward totals`);
      assert.equal(stats[cId].overtime, 0, `${v.variantId}: excluded clinic nurse ${cId} must have 0 ward overtime`);
      assert.equal(h.core.isNurseEligibleSupervisor(state.nurses.find(n => n.id === cId)), true, `${cId} must stay eligible supervisor (*) when head nurse assigns manually`);
    }
    // Ashkan strict 100% EN (7-8x/month) with min 3-day spacing (EN, OFF, OFF)
    const ashRow = v.matrix.dh7;
    const ashEnIdx = [];
    ashRow.forEach((s, idx) => {
      assert.ok(s === 'EN' || s === 'OFF', `${v.variantId}: dh7 must work ONLY EN or OFF, got ${s} on idx ${idx}`);
      if (s === 'EN') ashEnIdx.push(idx);
    });
    assert.ok(ashEnIdx.length >= 7 && ashEnIdx.length <= 8, `${v.variantId}: dh7 must have 7-8 EN shifts, got ${ashEnIdx.length}`);
    for (let i = 1; i < ashEnIdx.length; i++) {
      assert.ok(ashEnIdx[i] - ashEnIdx[i - 1] >= 3, `${v.variantId}: dh7 EN spacing < 3 days`);
    }
    // Auto-scheduled students A & B: only E (1-3) and N (5-7, non-holiday), zero D, <= 146:40
    const activeStu = h.core.getActiveStudents(state);
    assert.equal(activeStu.length, 2);
    for (const stu of activeStu) {
      let eCnt = 0, nCnt = 0, mins = 0;
      for (const d of days) {
        const sc = h.core.getStudentShiftOnDay(v, stu, d);
        assert.ok(sc === 'OFF' || sc === 'E' || sc === 'N', `${v.variantId}: student ${stu.id} got ${sc}`);
        if (sc === 'E') eCnt++;
        if (sc === 'N') {
          nCnt++;
          assert.equal(d.isHoliday, false, `${v.variantId}: student ${stu.id} assigned holiday night on day ${d.dayNum}`);
        }
        if (sc !== 'OFF') mins += h.core.calcShiftMinutesForDay(sc, d.isHoliday, state.shifts, state.productivity);
      }
      assert.ok(nCnt >= 5 && nCnt <= 7, `${v.variantId}: student ${stu.id} N count ${nCnt} out of [5..7]`);
      assert.ok(eCnt >= 1 && eCnt <= 3, `${v.variantId}: student ${stu.id} E count ${eCnt} out of [1..3]`);
      assert.ok(mins / 60 <= (146 + 40 / 60) + 0.01, `${v.variantId}: student ${stu.id} exceeded 146:40 target`);
    }
    assert.equal(v.metrics.roleSummary.head.count, 1);
    assert.equal(v.metrics.roleSummary.staff.count, 1);
    assert.equal(v.metrics.roleSummary.senior.count, 7);
    assert.equal(v.metrics.roleSummary.regular.count, 4);
    assert.equal(v.metrics.roleSummary.novice.count, 4);
  }
});

test('Weekday staffing defaults, per-day overrides, and auxiliary students behave accurately across exports and backups', () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();

  const satWed = days.find(d => !d.isHoliday && d.dow >= 0 && d.dow <= 4);
  const thu = days.find(d => d.dow === 5 && !d.label);
  const fri = days.find(d => d.dow === 6);
  const midHol = days.find(d => d.isHoliday && d.dow >= 0 && d.dow <= 4);
  assert.ok(satWed && thu && fri && midHol, 'Bahman 1405 must contain Sat-Wed, Thu, Fri, and mid-week holiday (4 Bahman)');
  const day22 = days.find(d => d.dayNum === 22);
  assert.equal(h.core.getDayCategory(day22), 'holiday', '22 Bahman (Thursday) must be categorized as official holiday');
  assert.equal(h.core.isStrictStaffingDay(day22), false);

  assert.equal(h.core.getRequiredCount(state, satWed, 'M'), 5);
  assert.equal(h.core.getRequiredCount(state, satWed, 'E'), 3);
  assert.equal(h.core.getRequiredCount(state, satWed, 'N'), 3);
  assert.equal(h.core.getRequiredCount(state, thu, 'M'), 4);
  assert.equal(h.core.getRequiredCount(state, thu, 'E'), 2);
  assert.equal(h.core.getRequiredCount(state, thu, 'N'), 2);
  assert.equal(h.core.getRequiredCount(state, fri, 'M'), 3);
  assert.equal(h.core.getRequiredCount(state, midHol, 'M'), 3);
  assert.equal(h.core.isStrictStaffingDay(satWed), true);
  assert.equal(h.core.isStrictStaffingDay(thu), true);
  assert.equal(h.core.isStrictStaffingDay(fri), false);
  assert.equal(h.core.isStrictStaffingDay(midHol), false);

  // Per-day override beats weekday default
  state.dailyOverrides[satWed.dayNum] = { M: 5, E: 4, N: 2 };
  assert.equal(h.core.getRequiredCount(state, satWed, 'M'), 5);
  assert.equal(h.core.getRequiredCount(state, satWed, 'E'), 4);
  assert.equal(h.core.getRequiredCount(state, satWed, 'N'), 2);
  delete state.dailyOverrides[satWed.dayNum];

  // Enable auxiliary students (A, B, C) — must appear in HTML/Excel without changing nurse headcount/totals
  state.students.enabled = true;
  state.students.count = 3;
  state.students.list[2].active = true;
  state.students.list[0].days = [fri.dayNum];
  state.students.list[1].days = [fri.dayNum];
  state.students.list[2].days = [midHol.dayNum];
  const officialHtml = h.core.Exporter.buildOfficialTableHTML(h.App.results[0]);
  assert.ok(officialHtml.includes('جمع پرسنل: 17'), 'Auxiliary students must NOT inflate main nurse count');
  assert.ok(officialHtml.includes('دانشجوی A (کمکی)') && officialHtml.includes('دانشجوی B (کمکی)') && officialHtml.includes('دانشجوی C (کمکی)'));
  assert.ok(officialHtml.includes('جدول کنترل روزانه'), 'Official export HTML must include Daily Audit table');
  assert.ok(officialHtml.includes('>کلینیک</td>'), 'Excluded clinic nurses must display کلینیک in total columns');
  assert.ok(!officialHtml.includes('دکتر حشمت رشت — برنامه شیفت قلب مردان —'), 'Header must not duplicate hospital name');

  // Verify partial combined supervision formats cleanly as D,*E
  const partFmt = h.core.formatHospitalCell('ED', 'OFF', true, 'en_hospital', false, ['E']);
  assert.equal(partFmt.text, 'D,*E');
  assert.equal(partFmt.partialSup, true);

  // Verify header deduplication even for legacy saved wardName containing hospital name
  assert.equal(
    h.core.formatRosterHeaderTitle(
      { hospitalName: 'مرکز آموزشی درمانی ۸۰۸ تختخوابی دکتر حشمت رشت' },
      'قلب مردان — مرکز آموزشی درمانی دکتر حشمت رشت',
      'بهمن',
      1405
    ),
    'مرکز آموزشی درمانی ۸۰۸ تختخوابی دکتر حشمت رشت — برنامه شیفت قلب مردان (بهمن 1405)'
  );

  // Customize wardOptions and confirm round-trip through backup schema
  state.wardOptions.headStaffThuMode = 'both_on';
  state.wardOptions.clinicMinShifts = 3;
  state.wardOptions.clinicMaxShifts = 4;
  state.wardOptions.noviceMaxCombined = 2;
  const cleaned = h.core.validateBackupSchema({
    state,
    results: h.App.results,
    selectedVariantIdx: 0
  });
  assert.equal(cleaned.state.productivity.enabled, true);
  assert.equal(cleaned.state.productivity.hardOvertimeCap, 120);
  assert.equal(cleaned.state.productivity.eveningNormalMult, 1.2);
  assert.equal(cleaned.state.productivity.nightNormalMult, 1.5);
  assert.equal(cleaned.state.productivity.morningHolidayMult, 1.5);
  assert.equal(cleaned.state.productivity.legalOvertimeCap, 80);
  assert.equal(cleaned.state.weekdayDefaults.normal.M, 5);
  assert.equal(cleaned.state.weekdayDefaults.thursday.M, 4);
  assert.equal(cleaned.state.wardOptions.clinicHolidaysOnly, true);
  assert.equal(cleaned.state.wardOptions.clinicAlwaysSupervisor, true);
  assert.equal(cleaned.state.wardOptions.clinicExcludeFromTotals, true);
  assert.equal(cleaned.state.wardOptions.headStaffThuMode, 'both_on');
  assert.equal(cleaned.state.wardOptions.clinicMinShifts, 3);
  assert.equal(cleaned.state.wardOptions.noviceMaxCombined, 2);
  assert.equal(cleaned.state.rules.forbidEveningToMorning, true);
  assert.equal(cleaned.state.rules.requireShiftSupervisor, true);
  assert.equal(cleaned.state.rules.restrictCombinedToGroup5, true);
  assert.equal(cleaned.state.students.enabled, true);
  assert.equal(cleaned.state.students.autoSchedule, true);
  assert.equal(cleaned.state.students.list.length, 3);
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh7').shiftPattern, 'EN');
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh7').strictOnlyCombinedEN, true);
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh7').maxCombinedPerMonth, 8);
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh4').canSupervise, false);
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh8').flags.clinicNurse, true);
  assert.equal(cleaned.state.nurses.find(n => n.id === 'dh12').flags.clinicNurse, true);
  assert.ok(cleaned.results[0].studentMatrix?.stu_a, 'studentMatrix must survive backup round-trip');

  // Mock minimal XLSX writer to inspect Sheet 1 (roster), Sheet 2 (کنترل روزانه), and Sheet 3 (آمار و تفکیک رده)
  const capturedSheets = {};
  h.ctx.XLSX = {
    utils: {
      aoa_to_sheet: (aoa) => {
        const ws = {};
        aoa.forEach((row, r) => row.forEach((v, c) => {
          ws[h.core.Exporter.colLetter(c) + (r + 1)] = { v, t: typeof v === 'number' ? 'n' : 's' };
        }));
        return ws;
      },
      book_new: () => ({ SheetNames: [], Sheets: {} }),
      book_append_sheet: (wb, ws, name) => { capturedSheets[name] = ws; wb.SheetNames.push(name); wb.Sheets[name] = ws; }
    },
    writeFile: () => {}
  };
  // Export guardrail must block Excel while combined shifts remain PENDING
  h.core.Exporter.downloadExcel(h.App.results[0]);
  assert.equal(Object.keys(capturedSheets).length, 0, 'Excel export must be blocked while combined shifts await approval');
  h.App.approveAllCombinedShifts();
  h.core.Exporter.downloadExcel(h.App.results[0]);
  const sheetNames = Object.keys(capturedSheets);
  assert.equal(sheetNames.length, 3, 'Workbook must contain 3 sheets (roster, daily audit, stats)');
  const capturedSheet = capturedSheets[sheetNames[0]];
  assert.ok(capturedSheet, 'Workbook Sheet 1 must be generated');
  const auditSheet = capturedSheets['کنترل روزانه'];
  assert.ok(auditSheet, 'Workbook must include Sheet 2 (کنترل روزانه)');
  const statsSheet = capturedSheets['آمار و تفکیک رده'];
  assert.ok(statsSheet, 'Workbook must include Sheet 3 (آمار و تفکیک رده)');
  const statsVals = Object.values(statsSheet).map(c => String(c?.v ?? ''));
  assert.ok(statsVals.includes('E,N') && statsVals.includes('D,E') && statsVals.includes('D,N'), 'Sheet 3 must include per-nurse shift count breakdown');
  const formulaCells = Object.values(capturedSheet).filter(c => c && typeof c.f === 'string' && c.f.includes('COUNTIF'));
  assert.ok(formulaCells.length >= 17, 'Each of the 17 nurse rows must have a live COUNTIF productivity formula');
  assert.ok(formulaCells[0].f.includes('10.5') || formulaCells[0].f.includes('8.4') || formulaCells[0].f.includes('19.5'),
    `Formula must apply normal/holiday productivity weights, got: ${formulaCells[0].f}`);
  const sheetVals = Object.values(capturedSheet).map(c => String(c?.v ?? ''));
  assert.ok(sheetVals.includes('دانشجوی A (کمکی)') && sheetVals.includes('+'), 'Auxiliary students must render in Excel with + marker');
  assert.ok(capturedSheet['!cols'][1].wch >= 29, 'Name column in Excel must be widened to avoid clipping long names');
});

test('Obsolete Dr. Heshmat draft rosters migrate safely, option edits never mutate nurses, and saveState survives quota errors', () => {
  const h = createHarness();
  const confirmed = h.core.CONFIRMED_DR_HESHMAT_NURSES;
  assert.equal(confirmed.length, 17);
  assert.equal(h.core.isLegacyDrHeshmatRoster(confirmed), false);
  assert.equal(h.core.isLegacyDrHeshmatRoster([{ name: 'الهام یتیمی' }]), true);
  assert.equal(h.core.isLegacyDrHeshmatRoster([{ name: 'سیده شیوا سید منال کار' }]), true);
  assert.equal(h.core.isLegacyDrHeshmatRoster([{ name: 'زهرا رضایی' }, { name: 'سارا احمدی' }]), false);

  // 1. Legacy 20-nurse draft in localStorage migrates cleanly while keeping user-edited rules
  const legacyPayload = {
    state: {
      wardName: 'دکتر حشمت',
      jYear: 1405,
      jMonth: 10,
      periodType: 'month',
      shifts: { M: { enabled: true, normalCount: 6, holidayCount: 3, hours: 7, weight: 1 } },
      rules: { maxConsecNights: 3, maxConsecWork: 5, minSenior: 2, maxNovice: 2, allowEN: true },
      weekdayDefaults: { enabled: true, normal: { M: 5, E: 3, N: 3, L: 0 }, thursday: { M: 4, E: 2, N: 2, L: 0 }, friday: { M: 3, E: 2, N: 2, L: 0 }, holiday: { M: 3, E: 2, N: 2, L: 0 } },
      nurses: [
        { id: 'dh5', name: 'سیده شیوا سید منال کار', tier: 'senior', targetHours: 121.67 },
        { id: 'dh19', name: 'الهام یتیمی', tier: 'novice', targetHours: 146.67 }
      ]
    },
    results: [{ variantId: 'old', matrix: { dh19: ['M'] }, metrics: { safetyPct: 100 } }],
    selectedVariantIdx: 0
  };
  h.ctx.localStorage.setItem('nursing_shift_planner_v2', JSON.stringify(legacyPayload));
  h.App.loadState();
  assert.equal(h.App.state.nurses.length, 17, 'Legacy draft must migrate to exact 17 confirmed nurses');
  assert.equal(h.App.state.nurses[4].name, 'سیده شیوا سید مدلل کار');
  assert.equal(h.App.state.nurses[15].name, 'محمدمهدی محمدی');
  assert.equal(h.App.state.nurses[16].name, 'علی محمدی');
  assert.equal(h.App.state.rules.maxConsecNights, 3, 'User-edited rules must be preserved during migration');
  assert.equal(h.App.state.weekdayDefaults.normal.M, 5, 'User-edited weekday defaults must be preserved during migration');
  assert.equal(h.App.results.length, 0, 'Stale mismatched results must be cleared after roster migration');

  // 2. Custom ward roster is NEVER overwritten by migration
  const customPayload = {
    state: {
      wardName: 'CCU شخصی',
      shifts: { M: { enabled: true, normalCount: 2, holidayCount: 2, hours: 7, weight: 1 } },
      nurses: [
        { id: 'c1', name: 'مریم رضایی', tier: 'head', targetHours: 125 },
        { id: 'c2', name: 'نگار کریمی', tier: 'novice', targetHours: 135 }
      ]
    }
  };
  h.ctx.localStorage.setItem('nursing_shift_planner_v2', JSON.stringify(customPayload));
  h.App.loadState();
  assert.deepEqual(Array.from(h.App.state.nurses.map(n => n.name)), ['مریم رضایی', 'نگار کریمی']);

  // 3. Changing options never mutates nurses list
  h.App.loadSampleWard();
  const snapBefore = JSON.stringify(h.App.state.nurses);
  h.App.syncProductivity();
  h.App.syncWeekdayDefaults();
  h.App.updateDailyOverride(5, 'M', 5);
  h.App.resetDailyOverrides();
  h.App.syncStudentsEnabled(true);
  h.App.syncStudentsAutoSchedule(false);
  h.App.syncStudentsAutoSchedule(true);
  h.App.syncStudentsEnabled(false);
  h.App.updateShiftCfg('M', 'normalCount', 5);
  h.App.syncRules();
  h.App.applyPreset('general');
  h.App.toggleHoliday(5, false);
  h.App.syncExportMeta(true);
  assert.equal(JSON.stringify(h.App.state.nurses), snapBefore, 'Option changes must never alter the nurse list');

  // 4. saveState falls back to state-only when full payload exceeds localStorage quota
  let savedRaw = null;
  h.ctx.localStorage.setItem = (k, v) => {
    if (String(v).length > 25000) throw new Error('QuotaExceededError');
    savedRaw = String(v);
  };
  h.App.saveState(false);
  assert.ok(savedRaw, 'saveState must fall back to saving state without heavy results on quota errors');
  const recovered = JSON.parse(savedRaw);
  assert.equal(recovered.state.nurses.length, 17);
  assert.deepEqual(recovered.results, []);
});

test('SmartReplacer ranks minimal-disruption replacements, supports decline-to-next, live rebalance, LOCK_EN, and baseline backup round-trip', () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.App.results[0];
  assert.ok(v.baselineMatrix, 'Generated variant must capture baselineMatrix');

  // 1. Arzoomandi (dh3) sick leave on E shift: #1 is minimal-disruption, safe, preserves supervisor, and under OT cap
  const eIdx = v.matrix.dh3.findIndex(sc => sc === 'E');
  assert.ok(eIdx >= 0);
  const r1 = h.core.SmartReplacer.rankCandidates(v.matrix, state, days, 'dh3', eIdx, { reasonLabel: 'استعلاجی' });
  assert.ok(r1.candidates.length >= 2, 'Must provide multiple ranked replacement candidates');
  const first = r1.candidates[0];
  assert.equal(first.safetyErrors.length, 0);
  assert.equal(first.preservesSup, true);
  assert.equal(first.overCap, false);
  assert.ok(first.totalChanges <= 4, `Minimal-disruption cover must change at most 4 cells, got ${first.totalChanges}`);

  // 2. Declining #1 promotes #2 cleanly
  const r2 = h.core.SmartReplacer.rankCandidates(v.matrix, state, days, 'dh3', eIdx, { declinedIds: [first.candId] });
  assert.equal(r2.declined.length, 1);
  assert.equal(r2.declined[0].candId, first.candId);
  assert.notEqual(r2.candidates[0].candId, first.candId);

  // 3. Auto-rebalance adds 0 unnecessary ripples when replacement keeps roster legal & balanced
  const prot = first.changedCells.map(c => `${c.nurseId}|${c.dayIdx}`);
  const autoReb = h.core.SmartReplacer.rebalanceMinimal(first.matrix, state, days, { extraProtectedKeys: prot });
  assert.ok(autoReb.changeCount <= 8, `Auto-rebalance must stay bounded (<= 8 cells), got ${autoReb.changeCount}`);
  assert.equal(autoReb.afterMetrics.deficitCount, 0);
  assert.equal(autoReb.afterMetrics.overCapCount, 0);

  // 4. Manual polish stays strictly bounded (open-slot fill + <= 4 swaps)
  const manReb = h.core.SmartReplacer.rebalanceMinimal(autoReb.matrix, state, days, { extraProtectedKeys: prot, polishFairness: true });
  assert.ok(manReb.changeCount <= 12, `Manual polish exceeded bounded limit: ${manReb.changeCount}`);

  // 5. diffMatrices accurately detects baseline delta & backup preserves baselineMatrix + absenceLog
  const diff = h.core.SmartReplacer.diffMatrices(v.baselineMatrix, first.matrix, state.nurses, days);
  assert.equal(diff.count, first.totalChanges);
  v.absenceLog = [{ at: new Date().toISOString(), dayNum: days[eIdx].dayNum, absentName: 'محمود آرزومندی', shift: 'E', replName: first.candName, reason: 'استعلاجی', totalChanges: first.totalChanges, declinedNames: [] }];
  const cleaned = h.core.validateBackupSchema({ state, results: [v], selectedVariantIdx: 0 });
  assert.ok(cleaned.results[0].baselineMatrix?.dh3);
  assert.equal(cleaned.results[0].absenceLog.length, 1);

  // 6. LOCK_EN on dh7 day 3 is honored across all 3 variants without error
  state.locks.dh7 = { 3: 'EN' };
  const withLock = h.core.ShiftSolver.generateAll(state, days);
  for (const res of withLock) {
    assert.equal(res.matrix.dh7[2], 'EN', `${res.variantId}: LOCK_EN on dh7 day 3 must be respected`);
  }
});

test('ShiftChainSolver local audit has zero false overCap and handles blank manual clinic nurse cleanly', () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  const findings = h.core.ShiftChainSolver.findLocalAuditFindings(v.matrix, state, days);
  const stats = h.core.ShiftSolver.computeNurseStats(v.matrix, state, days);
  const overCapFinding = findings.find(f => f.id === 'local_overcap');
  const realOver = state.nurses.filter(n => !stats[n.id]?.excludedFromTotals && stats[n.id]?.overCap);
  assert.equal(Boolean(overCapFinding), realOver.length > 0, 'local_overcap must match real overCap nurses strictly');
  const defFinding = findings.find(f => f.id === 'local_def');
  if (defFinding) {
    assert.ok(!defFinding.nurseIds.includes('dh12'), 'Blank manual clinic nurse dh12 must never be flagged as deficit');
  }
  const clinicInfo = findings.find(f => f.id === 'local_clinic_info');
  if (clinicInfo) {
    assert.equal(clinicInfo.infoOnly, true, 'dh12 blank status must be infoOnly, not an actionable error');
    assert.equal(clinicInfo.action, null);
  }
});

test('ShiftChainSolver resolves hard conflicts and all action types across sample and clinic presets', () => {
  for (const preset of ['sample', 'clinic']) {
    const h = createHarness();
    if (preset === 'clinic') h.App.loadClinicStaffWard();
    else h.App.loadSampleWard();
    const state = h.core.getState();
    const days = h.core.getDays();
    const v = h.core.ShiftSolver.generateAll(state, days)[0];
    const baseMx = v.matrix;
    const wo = h.core.normalizeWardOptions(state.wardOptions);
    const supMap = h.core.computeSupervisorMap(baseMx, state.nurses, days, wo);

    // Find a working day for a regular eligible nurse (and a *E/*N supervisor day!)
    const targetNurse = state.nurses.find(n => n.id === 'dh3') || state.nurses.find(n => !['head', 'staff'].includes(n.tier) && !n.flags?.clinicNurse && !n.strictOnlyCombinedEN);
    const workDay = days.find(d => ['M', 'E', 'N'].includes(baseMx[targetNurse.id][d.idx]));
    const nightDay = days.find(d => baseMx[targetNurse.id][d.idx] === 'N') || workDay;
    const supEntry = days.find(d => supMap[d.idx]?.E && !state.nurses.find(n => n.id === supMap[d.idx].E)?.strictOnlyCombinedEN && !state.nurses.find(n => n.id === supMap[d.idx].E)?.flags?.clinicFixedM);
    const supId = supEntry ? supMap[supEntry.idx].E : targetNurse.id;
    const supDayNum = supEntry ? supEntry.dayNum : workDay.dayNum;

    const actionCases = [
      { type: 'set_off', nurseId: targetNurse.id, dayStart: workDay.dayNum, dayEnd: workDay.dayNum },
      { type: 'set_off', nurseId: supId, dayStart: supDayNum, dayEnd: supDayNum }, // hard conflict: *E supervisor!
      { type: 'set_shift', nurseId: targetNurse.id, dayStart: workDay.dayNum, dayEnd: workDay.dayNum, shift: 'M' },
      { type: 'apply_leave', nurseId: targetNurse.id, dayStart: workDay.dayNum, dayEnd: Math.min(days.length, workDay.dayNum + 2) },
      { type: 'swap_nurses', nurseId: targetNurse.id, otherNurseId: state.nurses.find(n => n.id !== targetNurse.id && !['head', 'staff'].includes(n.tier) && !n.flags?.clinicNurse && !n.strictOnlyCombinedEN).id, dayStart: workDay.dayNum },
      { type: 'swap_days', nurseId: targetNurse.id, dayStart: workDay.dayNum, otherDay: Math.min(days.length, workDay.dayNum + 3) },
      { type: 'reduce_ot', nurseId: targetNurse.id, amount: 1 },
      { type: 'reduce_nights', nurseId: targetNurse.id, amount: 1 },
      { type: 'balance_nights' },
      { type: 'balance_holidays' },
      { type: 'fix_supervisor', dayStart: 0 },
      { type: 'fix_long_off' },
      { type: 'fix_coverage', dayStart: 0 },
      { type: 'rebalance_month' },
      { type: 'answer_only' }
    ];

    for (const act of actionCases) {
      const plan = h.core.ShiftChainSolver.solveActions(baseMx, [act], state, days, { titleFa: act.type, sourceTool: 'chat' });
      assert.equal(plan.ok, true, `${preset}/${act.type}: solver must return ok=true (no dead-end refusal)`);
      if (act.type === 'answer_only') {
        assert.equal(plan.isAnswerOnly, true);
        assert.equal(plan.ops.length, 0);
        continue;
      }
      assert.ok(plan.afterMetrics, `${preset}/${act.type}: must include afterMetrics`);
      assert.ok(plan.beforeMetrics, `${preset}/${act.type}: must include beforeMetrics`);
      assert.ok(plan.tierUsed >= 1 && plan.tierUsed <= 4, `${preset}/${act.type}: tierUsed must be in 1..4`);
      if (act.type === 'set_off') {
        assert.equal(plan.matrix[act.nurseId][act.dayStart - 1], 'OFF', `${preset}/set_off: target cell must become OFF`);
      }
      if (act.type === 'apply_leave') {
        for (let dn = act.dayStart; dn <= act.dayEnd; dn++) {
          assert.equal(plan.matrix[act.nurseId][dn - 1], 'OFF', `${preset}/apply_leave: day ${dn} must become OFF`);
        }
      }
      // Special nurses stay untouched when explicitOverrideSpecial is false
      if (preset === 'clinic' && act.nurseId !== 'dh12') {
        const dh12Changed = plan.ops.some(o => o.nurseId === 'dh12');
        assert.equal(dh12Changed, false, `${preset}/${act.type}: blank manual clinic dh12 must stay protected`);
      }
    }

    // Explicit override on special nurse dh12 (clinic only)
    if (preset === 'clinic') {
      const ovPlan = h.core.ShiftChainSolver.solveActions(baseMx, [
        { type: 'set_shift', nurseId: 'dh12', dayStart: 10, dayEnd: 10, shift: 'E', explicitOverrideSpecial: true }
      ], state, days, { sourceTool: 'chat' });
      assert.equal(ovPlan.ok, true);
      assert.equal(ovPlan.matrix.dh12[9], 'E', 'explicitOverrideSpecial must allow editing dh12 day 10 to E');
      assert.ok(ovPlan.softNotesFa.length > 0, 'explicit override must disclose note in preview');
    }
  }
});

test('ShiftChainSolver emergency leave replacement supports single-day, multi-day, decline, and Undo round-trip', () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  h.App.runSolver();
  const state = h.core.getState();
  const days = h.core.getDays();
  const origJson = JSON.stringify(h.App.getActiveVariant().matrix);
  const target = state.nurses.find(n => n.id === 'dh3');
  const wDay = days.find(d => ['M', 'E', 'N'].includes(h.App.getActiveVariant().matrix[target.id][d.idx]));
  assert.ok(wDay, 'Target nurse must have a working shift');

  // 1. Single-day replacement + decline-to-next
  const single = h.core.ShiftChainSolver.buildLeaveReplacementPlan(
    h.App.getActiveVariant().matrix, target.id, wDay.dayNum, wDay.dayNum, 'استعلاجی', state, days, [], ''
  );
  assert.ok(!single.error);
  assert.ok(single.candidates.length >= 2, 'Should rank multiple replacement candidates');
  assert.ok(single.plan && single.plan.ops.length >= 1, 'Should build preview plan');
  const firstId = single.candidates[0].candId;
  const declined = h.core.ShiftChainSolver.buildLeaveReplacementPlan(
    h.App.getActiveVariant().matrix, target.id, wDay.dayNum, wDay.dayNum, 'استعلاجی', state, days, [firstId], ''
  );
  assert.notEqual(declined.candidates[0]?.candId, firstId, 'Declining #1 must promote #2');

  // 2. Multi-day leave preview -> Apply -> Undo restores exact matrix
  const multi = h.core.ShiftChainSolver.buildLeaveReplacementPlan(
    h.App.getActiveVariant().matrix, target.id, wDay.dayNum, Math.min(days.length, wDay.dayNum + 2), 'مرخصی', state, days, [], ''
  );
  assert.ok(!multi.error && multi.plan && multi.plan.ops.length >= 1);
  for (let dn = wDay.dayNum; dn <= Math.min(days.length, wDay.dayNum + 2); dn++) {
    assert.equal(multi.plan.matrix[target.id][dn - 1], 'OFF');
  }
  h.core.SupervisorAI.pendingPlan = multi.plan;
  h.core.SupervisorAI.applyPendingPlan();
  assert.notEqual(JSON.stringify(h.App.getActiveVariant().matrix), origJson, 'Apply must mutate active matrix');
  assert.equal(h.core.SupervisorAI.pendingPlan, null, 'Apply must clear pendingPlan');
  assert.ok(h.core.SupervisorAI.lastAppliedUndoLabel.length > 0, 'Apply must record Undo label');
  h.core.SupervisorAI.undoLastApplied();
  assert.equal(JSON.stringify(h.App.getActiveVariant().matrix), origJson, 'Undo must restore exact original matrix');
});

test('ShiftChainSolver preserves dh5 (3 *E) and dh6 (>=1 M) and keeps dh8 clinicFixedM intact under quick commands', () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  const rebPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [{ type: 'rebalance_month' }], state, days, { sourceTool: 'chat' });
  const mx = rebPlan.matrix;
  const dh5E = mx.dh5.filter(c => h.core.getShiftComponents(c).includes('E')).length;
  const dh6M = mx.dh6.filter(c => h.core.getShiftComponents(c).includes('M')).length;
  const dh8E = mx.dh8.filter(c => h.core.getShiftComponents(c).includes('E')).length;
  assert.equal(dh5E, 3, `dh5 must remain at 3 *E, got ${dh5E}`);
  assert.ok(dh6M >= 1, `dh6 must keep at least 1 M, got ${dh6M}`);
  assert.equal(dh8E, 2, `dh8 must keep 2 *E, got ${dh8E}`);
  const supMap = h.core.computeSupervisorMap(mx, state.nurses, days, state.wardOptions);
  for (const d of days) {
    assert.notEqual(supMap[d.idx]?.M, 'dh8', `dh8 must never supervise M on day ${d.dayNum}`);
  }
});

test('ShiftChainSolver handles set_shift_count and SupervisorAI accepts HTTP 200 data.command payloads', async () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  h.App.state.results = [v];
  h.App.state.activeVariantIdx = 0;

  const eligible = state.nurses.filter(n => !n.flags?.fixedMorning && !n.flags?.clinicNurse).slice(0, 2);
  const n1 = eligible[0], n2 = eligible[1];
  const mCount = (mx, id) => mx[id].filter(s => s === 'M').length;
  const orig1 = mCount(v.matrix, n1.id);
  const orig2 = mCount(v.matrix, n2.id);
  const t1 = orig1 >= 2 ? orig1 - 2 : orig1 + 2;
  const t2 = orig2 <= 6 ? orig2 + 2 : orig2 - 2;

  const plan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'set_shift_count', nurseId: n1.id, shift: 'M', amount: t1, reasonFa: 'تست تعداد صبح ۱' },
    { type: 'set_shift_count', nurseId: n2.id, shift: 'M', amount: t2, reasonFa: 'تست تعداد صبح ۲' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(plan.ops.length > 0, 'set_shift_count batch should produce cell changes');
  assert.notEqual(mCount(plan.matrix, n1.id), orig1, 'first nurse morning count must change toward target');
  assert.notEqual(mCount(plan.matrix, n2.id), orig2, 'second nurse morning count must change toward target');

  const prevFetch = h.sandbox.fetch;
  try {
    h.sandbox.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        model: 'gemini-3.5-flash-lite',
        command: {
          assistantSummaryFa: 'تغییر تعداد شیفت صبح آماده پیش‌نمایش است.',
          answerFa: '',
          actions: [{ type: 'set_shift_count', nurseId: n1.id, shift: 'M', amount: t1, reasonFa: 'تنظیم تعداد صبح' }]
        }
      })
    });
    h.core.SupervisorAI.chatError = '';
    h.core.SupervisorAI.pendingPlan = null;
    await h.core.SupervisorAI.sendChatCommand(`به ${n1.name} ${t1} تا صبح بده`);
    assert.equal(h.core.SupervisorAI.chatError, '', 'HTTP 200 { ok: true, command } must NOT raise an error');
    assert.ok(h.core.SupervisorAI.pendingPlan && h.core.SupervisorAI.pendingPlan.ops.length > 0, 'pendingPlan must be populated from data.command');
  } finally {
    h.sandbox.fetch = prevFetch;
  }
});

test('ShiftChainSolver executes adjust_shift_count (+3 M for dh17) and transfer_shift (N from dh16 to dh15) and reports zero-change honestly', async () => {
  const h = createHarness();
  h.App.loadSampleWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  h.App.state.results = [v];
  h.App.state.activeVariantIdx = 0;

  const mCnt = (mx, id) => mx[id].filter(s => s === 'M').length;
  const nCnt = (mx, id) => mx[id].filter(s => s === 'N').length;
  const dh17M0 = mCnt(v.matrix, 'dh17');
  const dh16N0 = nCnt(v.matrix, 'dh16');
  const dh15N0 = nCnt(v.matrix, 'dh15');

  const plan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'adjust_shift_count', nurseId: 'dh17', shift: 'M', delta: 3, reasonFa: '۳ صبح بیشتر برای علی محمدی' },
    { type: 'transfer_shift', nurseId: 'dh16', otherNurseId: 'dh15', shift: 'N', amount: 1, dayStart: 0, reasonFa: 'انتقال یک شب از محمدمهدی محمدی به آیدین شفقت' }
  ], state, days, { sourceTool: 'chat' });

  assert.ok(plan.ops.length > 0, 'Combined adjust_shift_count + transfer_shift must create concrete cell changes');
  assert.ok(mCnt(plan.matrix, 'dh17') > dh17M0, `dh17 mornings must increase (was ${dh17M0}, got ${mCnt(plan.matrix, 'dh17')})`);
  assert.equal(nCnt(plan.matrix, 'dh16'), dh16N0 - 1, `dh16 nights must decrease by 1 (was ${dh16N0}, got ${nCnt(plan.matrix, 'dh16')})`);
  assert.equal(nCnt(plan.matrix, 'dh15'), dh15N0 + 1, `dh15 nights must increase by 1 (was ${dh15N0}, got ${nCnt(plan.matrix, 'dh15')})`);

  // swap_nurses with dayStart:0 must also resolve via transfer_shift fallback
  const swapZero = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'swap_nurses', nurseId: 'dh16', otherNurseId: 'dh15', shift: 'N', dayStart: 0, amount: 1 }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(swapZero.ops.length > 0, 'swap_nurses with dayStart=0 must fall back to transfer_shift cleanly');

  // Honest chat bubble when plan produces 0 ops: must NEVER say "اعمال می‌شود" or "اعمال شد"
  const prevFetch = h.sandbox.fetch;
  try {
    h.sandbox.fetch = async () => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        model: 'gemini-3.5-flash-lite',
        command: {
          assistantSummaryFa: 'تغییر درخواستی اعمال می‌شود.',
          answerFa: '',
          actions: [{ type: 'set_shift', nurseId: '', dayStart: 0, shift: 'M', reasonFa: 'ناقص' }]
        }
      })
    });
    const vk = h.core.SupervisorAI.getVariantKey();
    h.core.SupervisorAI.chatByVariant[vk] = [];
    await h.core.SupervisorAI.sendChatCommand('تست خروجی صفر');
    const lastMsg = h.core.SupervisorAI.chatByVariant[vk].at(-1);
    assert.ok(lastMsg && lastMsg.text.includes('هیچ تغییر عملی'), 'Zero-change plan must explicitly tell user no practical change occurred');
    assert.ok(!lastMsg.text.includes('اعمال می‌شود'), 'Zero-change plan must never claim it was/is applied');
  } finally {
    h.sandbox.fetch = prevFetch;
  }
});

test('ShiftChainSolver supports weekday rules, off patterns, shift conversion, group caps/balance, and conditional actions while preserving special rules', () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];

  // 1. Weekday rule: make Thursdays (dow=5) OFF for dh10 where legally safe
  const wkPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'set_weekday_rule', scope: 'nurse', nurseId: 'dh10', weekdays: [5], shift: 'OFF', reasonFa: 'پنج‌شنبه‌ها آف برای پورشادمان' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(wkPlan.stepsFa.length > 0, 'set_weekday_rule must return Persian step summary');

  // 2. Weekly OFF pattern: at least 1 OFF per week for dh13
  const patPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'set_off_pattern', scope: 'nurse', nurseId: 'dh13', amount: 1, reasonFa: 'حداقل ۱ آف در هفته' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(patPlan.ok, 'set_off_pattern must succeed cleanly');

  // 3. Shift conversion: convert 1 E -> M for dh17 (or M -> E if no E)
  const dh17E = v.matrix.dh17.filter(s => s === 'E').length;
  const convFrom = dh17E > 0 ? 'E' : 'M';
  const convTo = convFrom === 'E' ? 'M' : 'E';
  const convPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'convert_shift_type', scope: 'nurse', nurseId: 'dh17', fromShift: convFrom, shift: convTo, amount: 1, reasonFa: 'تبدیل نوع شیفت' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(convPlan.ops.length > 0, 'convert_shift_type must execute a concrete swap or conversion');

  // 4. Group cap on tarhi/novice nurses (max 7 nights) + group balance + balance_fridays
  const capPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'cap_shift_count', scope: 'tarhi', shift: 'N', amount: 7, mode: 'max', reasonFa: 'سقف ۷ شب برای طرحی‌ها' },
    { type: 'group_balance', scope: 'tarhi', shift: 'N', reasonFa: 'تعادل شب طرحی‌ها' },
    { type: 'balance_fridays', scope: 'all', reasonFa: 'تعادل جمعه‌ها' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(capPlan.stepsFa.length > 0, 'group cap + balance batch must report clear Persian steps');

  // 5. Conditional multi-clause: unmet condition must skip ONLY that clause and explain why
  const d1 = days[0];
  const dh6Actual = v.matrix.dh6[d1.idx];
  const wrongShift = dh6Actual === 'N' ? 'M' : 'N';
  const condPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    {
      type: 'set_off', scope: 'nurse', nurseId: 'dh17', dayStart: d1.dayNum, dayEnd: d1.dayNum,
      condition: { type: 'if_shift', nurseId: 'dh6', dayNum: d1.dayNum, shift: wrongShift, value: 0 },
      reasonFa: 'شرط محقق‌نشده'
    },
    {
      type: 'set_off', scope: 'nurse', nurseId: 'dh17', dayStart: d1.dayNum, dayEnd: d1.dayNum,
      condition: { type: 'if_shift', nurseId: 'dh6', dayNum: d1.dayNum, shift: dh6Actual, value: 0 },
      reasonFa: 'شرط محقق‌شده'
    }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(condPlan.softNotesFa.some(n => n.includes('شرط محقق نشد')), 'Unmet condition must emit clear Persian explanation');
  assert.equal(condPlan.matrix.dh17[d1.idx], 'OFF', 'Satisfied condition clause must still execute');

  // 6. Special nurse rule protection: dh12 (manual clinic) stays untouched without explicitOverrideSpecial
  const protPlan = h.core.ShiftChainSolver.solveActions(v.matrix, [
    { type: 'set_weekday_rule', scope: 'all', weekdays: [5], shift: 'M', explicitOverrideSpecial: false }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(protPlan.matrix.dh12.every(c => !c || c === 'OFF'), 'dh12 manual clinic nurse must stay blank when explicitOverrideSpecial is false');
  assert.equal(protPlan.matrix.dh8.filter(c => h.core.getShiftComponents(c).includes('E')).length, 2, 'dh8 must keep strictly 2 *E without explicit override');
});

test('Role-hierarchy firewall isolates head/staff (dh1<->dh2 only), blocks dh15<->dh2 in solveFixLongOff, and prioritizes same-tier swaps', () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const byId = Object.fromEntries(state.nurses.map(n => [n.id, n]));
  const CS = h.core.ShiftChainSolver;
  const SR = h.core.SmartReplacer;

  // 1. Direct helper contract: head/staff ONLY with head/staff; strict same-tier rank ordering
  assert.equal(CS.isHeadOrStaff(byId.dh1), true, 'dh1 must be head/staff');
  assert.equal(CS.isHeadOrStaff(byId.dh2), true, 'dh2 must be head/staff');
  assert.equal(CS.isHeadOrStaff(byId.dh15), false, 'dh15 (novice) must NOT be head/staff');
  assert.equal(CS.canSwapPair(byId.dh1, byId.dh2), true, 'head <-> staff must be allowed');
  assert.equal(CS.canSwapPair(byId.dh2, byId.dh15), false, 'staff <-> novice MUST be hard blocked');
  assert.equal(CS.canSwapPair(byId.dh1, byId.dh15), false, 'head <-> novice MUST be hard blocked');
  assert.equal(CS.canSwapPair(byId.dh2, byId.dh6), false, 'staff <-> supervisor MUST be hard blocked');
  assert.equal(CS.canSwapPair(byId.dh2, byId.dh3), false, 'staff <-> regular MUST be hard blocked');

  assert.equal(CS.roleSwapRank(byId.dh1, byId.dh2), 0, 'head <-> staff rank must be 0');
  assert.equal(CS.roleSwapRank(byId.dh6, byId.dh9), 0, 'supervisor <-> supervisor rank must be 0');
  assert.equal(CS.roleSwapRank(byId.dh15, byId.dh16), 0, 'novice <-> novice rank must be 0');
  assert.equal(CS.roleSwapRank(byId.dh15, byId.dh3), 1, 'novice <-> regular rank must be 1');
  assert.equal(CS.roleSwapRank(byId.dh6, byId.dh15), 2, 'supervisor <-> novice emergency rank must be 2');
  assert.equal(CS.roleSwapRank(byId.dh2, byId.dh15), 999, 'staff <-> novice rank must be 999 (blocked)');

  // 2. Exact screenshot regression: generate roster, force a 3-day OFF run on dh15 overlapping a day dh2 works M
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  const mx = SR.cloneMatrix(v.matrix);
  const dh2MorningIdx = days.findIndex(d => !d.isHoliday && mx.dh2[d.idx] === 'M' && d.idx >= 2 && d.idx <= days.length - 3);
  assert.ok(dh2MorningIdx >= 2, 'Expected a weekday morning shift for dh2');
  mx.dh15[dh2MorningIdx - 1] = 'OFF';
  mx.dh15[dh2MorningIdx] = 'OFF';
  mx.dh15[dh2MorningIdx + 1] = 'OFF';
  const dh1Before = mx.dh1.slice();
  const dh2Before = mx.dh2.slice();

  const fixRes = CS.solveFixLongOff(mx, state, days, 'dh15');
  assert.deepEqual(fixRes.mx.dh1, dh1Before, 'solveFixLongOff for dh15 MUST NEVER alter dh1 (head)');
  assert.deepEqual(fixRes.mx.dh2, dh2Before, 'solveFixLongOff for dh15 MUST NEVER alter dh2 (staff)');
  assert.ok(!fixRes.steps.some(s => /مولائی|مبرهن/.test(s)), 'solveFixLongOff steps for dh15 must never mention dh1 or dh2');

  // 3. SmartReplacer firewall: dh2 replacement MUST only propose dh1 (never novice/regular/senior)
  const dh2Rank = SR.rankCandidates(v.matrix, state, days, 'dh2', dh2MorningIdx);
  for (const c of dh2Rank.candidates) {
    assert.equal(c.candId, 'dh1', `Replacement for staff dh2 must ONLY be head dh1, got ${c.candId}`);
  }
  const dh15WorkIdx = days.findIndex(d => ['M', 'E', 'N'].includes(v.matrix.dh15[d.idx]));
  if (dh15WorkIdx >= 0) {
    const dh15Rank = SR.rankCandidates(v.matrix, state, days, 'dh15', dh15WorkIdx);
    assert.ok(dh15Rank.candidates.every(c => c.candId !== 'dh1' && c.candId !== 'dh2'), 'Replacement for novice dh15 must NEVER include head/staff');
  }

  // 4. Transfer & swap_nurses firewall: dh2 <-> dh15 MUST be blocked with clear Persian reason
  const trBlock = CS.solveAction(v.matrix, { type: 'transfer_shift', nurseId: 'dh2', otherNurseId: 'dh15', shift: 'M', amount: 1 }, state, days);
  assert.equal(trBlock.ok, false, 'transfer_shift dh2 -> dh15 must be blocked');
  assert.ok(trBlock.softNotesFa.some(t => /سرپرستار و استف/.test(t)), 'Blocked transfer must explain head/staff rule in Persian');

  const swBlock = CS.solveAction(v.matrix, { type: 'swap_nurses', nurseId: 'dh2', otherNurseId: 'dh15', dayStart: days[dh2MorningIdx].dayNum }, state, days);
  assert.equal(swBlock.ok, false, 'swap_nurses dh2 <-> dh15 must be blocked');
  assert.ok(swBlock.softNotesFa.some(t => /سرپرستار و استف/.test(t)), 'Blocked swap must explain head/staff rule in Persian');
});

test('pure OFF counting, zero supervisor regression, atomic fuseActions, and SupervisorAI context work end-to-end', async () => {
  const h = createHarness();
  h.App.loadClinicStaffWard();
  const state = h.core.getState();
  const days = h.core.getDays();
  const v = h.core.ShiftSolver.generateAll(state, days)[0];
  h.App.state.results = [v];
  h.App.state.activeVariantIdx = 0;
  const CS = h.core.ShiftChainSolver;
  const SR = h.core.SmartReplacer;

  // 1. countPureOffs strictly excludes post-night rest OFFs
  const sampleRow = ['N', 'OFF', 'OFF', 'M', 'EN', 'OFF', 'E', 'OFF'];
  assert.equal(CS.countPureOffs(sampleRow), 2, 'Only OFFs not following N/EN/DN must count as pure OFF');
  assert.equal(CS.countShiftForGoal(sampleRow, 'OFF', 'pure'), 2);
  assert.equal(CS.countShiftForGoal(sampleRow, 'OFF', 'total'), 4);

  // 2. Exact screenshot regression: adjust_shift_count / set_shift_count with shift:'OFF' NEVER turn OFF into M or increase missingSupCount
  const baseSnap = CS.metricsSnapshot(v.matrix, state, days);
  const dh14BeforeM = v.matrix.dh14.filter(s => s === 'M').length;
  const dh14BeforePureOff = CS.countPureOffs(v.matrix.dh14);

  const adjPlan = CS.solveActions(v.matrix, [
    { type: 'adjust_shift_count', nurseId: 'dh14', shift: 'OFF', delta: 1, offMode: 'pure' }
  ], state, days, { sourceTool: 'chat' });
  assert.equal(adjPlan.matrix.dh14.filter(s => s === 'M').length <= dh14BeforeM, true, 'Increasing OFF must NEVER increase morning (M) shifts');
  assert.ok(adjPlan.afterMetrics.missingSupCount <= baseSnap.missingSupCount, 'Increasing OFF must NEVER worsen missingSupCount');
  if (adjPlan.ops.length > 0) {
    assert.equal(CS.countPureOffs(adjPlan.matrix.dh14), dh14BeforePureOff + 1, 'When feasible, pure OFF must increase by exactly 1');
    const impact14 = adjPlan.nurseImpact.find(x => x.nurseId === 'dh14');
    assert.ok(impact14 && impact14.newPureOff === impact14.oldPureOff + 1, 'nurseImpact must track oldPureOff/newPureOff');
  }

  const setOffPlan = CS.solveActions(v.matrix, [
    { type: 'set_shift_count', nurseId: 'dh14', shift: 'OFF', amount: dh14BeforePureOff + 1, offMode: 'pure' }
  ], state, days, { sourceTool: 'chat' });
  assert.equal(setOffPlan.matrix.dh14.filter(s => s === 'M').length <= dh14BeforeM, true, 'set_shift_count OFF must NEVER silently map to M');
  assert.ok(setOffPlan.afterMetrics.missingSupCount <= baseSnap.missingSupCount, 'set_shift_count OFF must NEVER worsen missingSupCount');

  // Invalid shift string must be cleanly rejected instead of defaulting to M
  const badShiftRes = CS.solveAction(v.matrix, { type: 'adjust_shift_count', nurseId: 'dh14', shift: 'INVALID', delta: 1 }, state, days);
  assert.equal(badShiftRes.ok, false, 'Invalid shift code must be rejected safely');

  // cap_shift_count with shift:'OFF', mode:'min', offMode:'pure'
  const capRes = CS.solveActions(v.matrix, [
    { type: 'cap_shift_count', scope: 'nurse', nurseId: 'dh14', shift: 'OFF', mode: 'min', amount: dh14BeforePureOff + 1, offMode: 'pure' }
  ], state, days, { sourceTool: 'chat' });
  assert.ok(capRes.afterMetrics.missingSupCount <= baseSnap.missingSupCount, 'cap_shift_count OFF must NEVER worsen missingSupCount');
  assert.equal(capRes.matrix.dh14.filter(s => s === 'M').length <= dh14BeforeM, true, 'cap_shift_count OFF must NEVER increase M');

  // 3. fuseActions atomically merges set_off(A, d) + set_shift(B, d, sh) -> single replace_nurse_day
  const workIdx = days.findIndex(d => ['M', 'E', 'N'].includes(v.matrix.dh15[d.idx]) && v.matrix.dh16[d.idx] === 'OFF');
  const testDayNum = workIdx >= 0 ? days[workIdx].dayNum : 5;
  const fused = CS.fuseActions([
    { type: 'set_off', nurseId: 'dh15', dayStart: testDayNum, dayEnd: testDayNum },
    { type: 'set_shift', nurseId: 'dh16', dayStart: testDayNum, dayEnd: testDayNum, shift: workIdx >= 0 ? v.matrix.dh15[workIdx] : 'M' }
  ], v.matrix, state, days);
  assert.equal(fused.length, 1, 'Dual-clause off + replace must fuse into ONE action');
  assert.equal(fused[0].type, 'replace_nurse_day');
  assert.equal(fused[0].nurseId, 'dh15');
  assert.equal(fused[0].otherNurseId, 'dh16');

  // Reverse order also fuses cleanly
  const fusedRev = CS.fuseActions([
    { type: 'set_shift', nurseId: 'dh16', dayStart: testDayNum, dayEnd: testDayNum, shift: 'M' },
    { type: 'set_off', nurseId: 'dh15', dayStart: testDayNum, dayEnd: testDayNum }
  ], v.matrix, state, days);
  assert.equal(fusedRev.length, 1);
  assert.equal(fusedRev[0].type, 'replace_nurse_day');

  // set_off + transfer_shift also fuses cleanly
  const fusedTr = CS.fuseActions([
    { type: 'apply_leave', nurseId: 'dh15', dayStart: testDayNum, dayEnd: testDayNum },
    { type: 'transfer_shift', nurseId: 'dh15', otherNurseId: 'dh16', dayStart: 0 }
  ], v.matrix, state, days);
  assert.equal(fusedTr.length, 1);
  assert.equal(fusedTr[0].type, 'replace_nurse_day');

  // replace_nurse_day respects head/staff firewall
  const fwBlock = CS.solveAction(v.matrix, { type: 'replace_nurse_day', nurseId: 'dh2', otherNurseId: 'dh15', dayStart: testDayNum, dayEnd: testDayNum }, state, days);
  assert.equal(fwBlock.ok, false, 'replace_nurse_day must block dh2 <-> dh15');
  assert.ok(fwBlock.softNotesFa.some(t => /سرپرستار و استف/.test(t)));

  // When dh15 works and dh16 is OFF on workIdx, atomic replace hands shift directly to dh16 with NO random third nurse C
  if (workIdx >= 0) {
    const atomPlan = CS.solveActions(v.matrix, [
      { type: 'set_off', nurseId: 'dh15', dayStart: testDayNum, dayEnd: testDayNum },
      { type: 'set_shift', nurseId: 'dh16', dayStart: testDayNum, dayEnd: testDayNum, shift: v.matrix.dh15[workIdx] }
    ], state, days, { sourceTool: 'chat' });
    assert.ok(atomPlan.afterMetrics.missingSupCount <= baseSnap.missingSupCount);
    if (atomPlan.ops.length > 0) {
      assert.equal(atomPlan.matrix.dh15[workIdx], 'OFF');
      assert.equal(atomPlan.matrix.dh16[workIdx], v.matrix.dh15[workIdx]);
    }
  }

  // 4. Tier-4 zero-regression helper blocks any matrix increasing missingSupCount / revEDCount / restViolCount
  assert.equal(CS.hasHardSafetyRegression({ missingSupCount: 4, revEDCount: 0, restViolCount: 0 }, { missingSupCount: 5, revEDCount: 0, restViolCount: 0 }), true);
  assert.equal(CS.hasHardSafetyRegression({ missingSupCount: 4, revEDCount: 0, restViolCount: 0 }, { missingSupCount: 4, revEDCount: 1, restViolCount: 0 }), true);
  assert.equal(CS.hasHardSafetyRegression({ missingSupCount: 4, revEDCount: 0, restViolCount: 0 }, { missingSupCount: 4, revEDCount: 0, restViolCount: 1 }), true);
  assert.equal(CS.hasHardSafetyRegression({ missingSupCount: 4, revEDCount: 0, restViolCount: 0 }, { missingSupCount: 4, revEDCount: 0, restViolCount: 0 }), false);

  // 5. SupervisorAI sends pureOff + lastContext, saves lastContext on success, and keeps chatDraft on error
  const capturedPayloads = [];
  const prevFetch = h.sandbox.fetch;
  try {
    h.sandbox.fetch = async (url, init) => {
      capturedPayloads.push(JSON.parse(init.body));
      if (capturedPayloads.length === 1) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            ok: true,
            model: 'gemini-helium',
            command: {
              assistantSummaryFa: 'افزایش آف خالص حسین هژبر آماده پیش‌نمایش است.',
              answerFa: '',
              actions: [{ type: 'adjust_shift_count', nurseId: 'dh14', shift: 'OFF', delta: 1, offMode: 'pure' }]
            }
          })
        };
      }
      return { ok: false, status: 500, json: async () => ({ ok: false, error: 'خطای موقت سرور' }) };
    };
    const vKey = h.core.SupervisorAI.getVariantKey();
    h.core.SupervisorAI.lastContextByVariant[vKey] = null;
    await h.core.SupervisorAI.sendChatCommand('آف‌های هژبر رو یکی بیشتر کن');
    assert.equal(typeof capturedPayloads[0].nurses.find(n => n.id === 'dh14').pureOff, 'number', 'Payload must include pureOff per nurse');
    assert.ok(h.core.SupervisorAI.lastContextByVariant[vKey]?.nurseIds.includes('dh14'), 'lastContext must remember touched nurseId');
    assert.equal(h.core.SupervisorAI.chatDraft, '', 'chatDraft must clear on success');

    await h.core.SupervisorAI.sendChatCommand('همون روز جاش کس دیگه بذار');
    assert.ok(capturedPayloads[1].lastContext?.nurseIds.includes('dh14'), 'Follow-up request must send lastContext');
    assert.equal(h.core.SupervisorAI.chatDraft, 'همون روز جاش کس دیگه بذار', 'chatDraft must be preserved on error for 1-click retry');
  } finally {
    h.sandbox.fetch = prevFetch;
  }

  // Silence unused lint warning if any
  assert.ok(SR.cloneMatrix(v.matrix).dh14);
});

test('Pure OFF fairness keeps active supervisors in [7..9] and balances Group 5 peers', () => {
  const h = createHarness();
  const { JalaliCal, ShiftSolver } = h.core;

  // 1. Default clinic preset: all 6 active supervisors strictly in [7..9], Group 5 spread <= 1 across ALL 3 variants
  h.App.loadClinicStaffWard();
  const clinicState = h.App.state;
  const clinicDays = JalaliCal.buildDays(clinicState.jYear, clinicState.jMonth, clinicState.horizon || 'month', clinicState.customHolidays || {});
  const clinicVariants = ShiftSolver.generateAll(clinicState, clinicDays);
  assert.equal(clinicVariants.length, 3);
  for (const v of clinicVariants) {
    assert.equal(v.metrics.missingSupDays, 0, `${v.variantId}: missingSupDays must stay 0`);
    assert.equal(v.metrics.reverseEDTotal, 0, `${v.variantId}: reverseEDTotal must stay 0`);
    assert.equal(v.metrics.deficitCount, 0, `${v.variantId}: deficitCount must stay 0`);
    assert.equal(v.metrics.overCapCount, 0, `${v.variantId}: overCapCount must stay 0`);
    assert.equal(v.metrics.longUnrequestedOffCount, 0, `${v.variantId}: longUnrequestedOffCount must stay 0`);
    assert.ok(v.matrix.dh12.every(c => c === 'OFF'), `${v.variantId}: dh12 must stay blank in clinic preset`);

    for (const supId of ['dh5', 'dh6', 'dh8', 'dh9', 'dh11', 'dh14']) {
      const po = ShiftSolver.computePureOffCount(v.matrix[supId]);
      assert.ok(po >= 7 && po <= 9, `${v.variantId} clinic supervisor ${supId} pureOff=${po} must be in [7..9]`);
      assert.equal(v.metrics.nurseStats[supId].pureOffCount, po, `${supId} nurseStats.pureOffCount must match row`);
    }

    const g5Offs = ['dh13', 'dh14', 'dh15', 'dh16', 'dh17'].map(id => ShiftSolver.computePureOffCount(v.matrix[id]));
    const spread = Math.max(...g5Offs) - Math.min(...g5Offs);
    assert.ok(spread <= 1, `${v.variantId} clinic Group 5 pureOff=[${g5Offs.join(',')}] spread=${spread} must be <= 1`);
    for (const id of ['dh13', 'dh14', 'dh15', 'dh16', 'dh17']) {
      const nurse = clinicState.nurses.find(n => n.id === id);
      const combCount = v.matrix[id].filter(c => c === 'ED' || c === 'DN' || c === 'EN').length;
      if (nurse && Number.isFinite(Number(nurse.maxCombinedPerMonth))) {
        assert.ok(combCount <= Number(nurse.maxCombinedPerMonth), `${v.variantId} clinic ${id} combined=${combCount} exceeds maxCombinedPerMonth=${nurse.maxCombinedPerMonth}`);
      }
    }
  }

  // 2. Sample preset (dh8 blank, dh14 carries solo *E+*N load): dh5/dh6/dh9/dh11 stay strictly in [7..9] with zero 10-day spikes
  h.App.loadSampleWard();
  const sampleState = h.App.state;
  const sampleDays = JalaliCal.buildDays(sampleState.jYear, sampleState.jMonth, sampleState.horizon || 'month', sampleState.customHolidays || {});
  const sampleVariants = ShiftSolver.generateAll(sampleState, sampleDays);
  assert.equal(sampleVariants.length, 3);
  for (const v of sampleVariants) {
    assert.equal(v.metrics.reverseEDTotal, 0);
    assert.equal(v.metrics.deficitCount, 0);
    assert.equal(v.metrics.overCapCount, 0);
    for (const supId of ['dh5', 'dh6', 'dh9', 'dh11']) {
      const po = ShiftSolver.computePureOffCount(v.matrix[supId]);
      assert.ok(po >= 7 && po <= 9, `${v.variantId} sample supervisor ${supId} pureOff=${po} must be in [7..9]`);
    }
    const shakouri = ShiftSolver.computePureOffCount(v.matrix.dh13);
    const hozhabr = ShiftSolver.computePureOffCount(v.matrix.dh14);
    assert.ok(hozhabr >= 6 && shakouri - hozhabr <= 3, `${v.variantId} sample dh13=${shakouri} vs dh14=${hozhabr}`);
  }
});


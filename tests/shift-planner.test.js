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
  // Create guaranteed conflict on day 14: set requests for ALL 16 nurses to OFF_MANDATORY
  state.nurses.forEach(n => {
    state.requests[n.id] = state.requests[n.id] || {};
    state.requests[n.id][14] = 'OFF_MANDATORY';
  });
  state.compensatoryPoints = { v3: 3, v2: 2 };

  const conflicts = core.TransparentLottery.getConflicts(state, days);
  const c14 = conflicts.find(c => c.day.dayNum === 14);
  assert.ok(c14, 'Day 14 should be detected as a conflict');

  // Same seed produces exact same deterministic draw
  const draw1 = core.TransparentLottery.computeDraw(state, c14, state.inviteCode);
  const draw2 = core.TransparentLottery.computeDraw(state, c14, state.inviteCode);
  assert.equal(draw1.trackingCode, draw2.trackingCode);
  assert.deepEqual(draw1.winners.map(w => w.id), draw2.winners.map(w => w.id));
  assert.equal(draw1.winners[0].id, 'v3', 'Highest compensatory points must win priority first');
  assert.equal(draw1.winners[1].id, 'v2', 'Second highest compensatory points must win next');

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
  st.compensatoryPoints.s1 = 2;
  st.submittedMembers.s1 = { at: '10:00', note: 'test' };
  st.swapRequests = [{ id: 'SWP-1', fromId: 's1', toId: 's2', dayIdx: 0, dayNum: 1, reason: 'r', status: 'PENDING' }];
  App.removeNurse('s1');
  assert.equal(core.getState().compensatoryPoints.s1, undefined);
  assert.equal(core.getState().submittedMembers.s1, undefined);
  assert.equal(core.getState().swapRequests.length, 0);

  // 4. loadSampleWard clears stale Phase 3 data
  core.getState().compensatoryPoints.s2 = 5;
  core.getState().submittedMembers.s2 = { at: '11:00', note: 'old' };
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


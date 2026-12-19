const test = require('node:test');
const assert = require('node:assert/strict');
const Core = require('./clinical-core.js');

test('normFa normalizes Persian/Arabic numerals and characters', () => {
  assert.equal(Core.normFa('كپسول هپارين ۱۲۳۴۵'), 'کپسول هپارین 12345');
  assert.equal(Core.normFa('  آمیودارون\u200cتزریقی  '), 'امیودارون تزریقی');
});

test('safeJsonParse recovers safely from corrupted JSON', () => {
  assert.deepEqual(Core.safeJsonParse('{broken', []), []);
  assert.deepEqual(Core.safeJsonParse('', { a: 1 }), { a: 1 });
  assert.deepEqual(Core.safeJsonParse('{"k":6.2}', {}), { k: 6.2 });
});

test('calculateNEWS2 scores normal, medium, and critical cardiac vitals accurately', () => {
  const normal = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 98, temp: 36.8, o2: false, avpu: 'A' });
  assert.equal(normal.valid, true);
  assert.equal(normal.score, 0);
  assert.equal(normal.level, 'ok');

  const newConfusion = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 98, temp: 36.8, o2: false, avpu: 'C' });
  assert.equal(newConfusion.score, 3);
  assert.equal(newConfusion.level, 'watch');

  const medium = Core.calculateNEWS2({ sbp: 105, hr: 118, rr: 22, spo2: 96, temp: 37.0, o2: false, avpu: 'A' });
  assert.equal(medium.score, 5);
  assert.equal(medium.level, 'watch');

  const critical = Core.calculateNEWS2({ sbp: 84, hr: 138, rr: 28, spo2: 88, temp: 37.2, o2: true, avpu: 'V' });
  assert.ok(critical.score >= 12);
  assert.equal(critical.level, 'crit');
});

test('calculateNEWS2 refuses incomplete and out-of-range observations', () => {
  const empty = Core.calculateNEWS2({});
  assert.equal(empty.valid, false);
  assert.equal(empty.score, null);
  assert.equal(empty.level, 'incomplete');

  const missingTemperature = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 98, temp: '', avpu: 'A' });
  assert.equal(missingTemperature.valid, false);

  const invalidOxygenSaturation = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 101, temp: 36.8, avpu: 'A' });
  assert.equal(invalidOxygenSaturation.valid, false);
  assert.equal(invalidOxygenSaturation.invalidFields.includes('spo2'), true);

  const missingAvpu = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 98, temp: 36.8, o2: false });
  assert.equal(missingAvpu.valid, false);
  assert.equal(missingAvpu.score, null);
  assert.equal(missingAvpu.invalidFields.includes('avpu'), true);

  const blankAvpu = Core.calculateNEWS2({ sbp: 120, hr: 76, rr: 16, spo2: 98, temp: 36.8, avpu: ' ' });
  assert.equal(blankAvpu.valid, false);
  assert.equal(blankAvpu.invalidFields.includes('avpu'), true);
});

test('checkDrugInteractions detects Y-Site, QTc, nitrate+PDE5, and bleeding interactions in FA/EN', () => {
  const ySite = Core.checkDrugInteractions(['Amp Heparin 5000U', 'Amp Amiodarone 150mg']);
  assert.ok(ySite.some((h) => h.id === 'heparin_amiodarone' && h.lv === 'crit'));

  const nitrate = Core.checkDrugInteractions('نیتروگلیسیرین زیرزبانی + سیلدنافیل');
  assert.ok(nitrate.some((h) => h.id === 'nitrate_pde5' && h.lv === 'crit'));

  const qtc = Core.checkDrugInteractions(['آمیودارون', 'اندانسترون']);
  assert.ok(qtc.some((h) => h.id === 'qtc_prolongation' && h.lv === 'crit'));

  const clean = Core.checkDrugInteractions(['Acetaminophen 500mg', 'Pantoprazole 40mg']);
  assert.equal(clean.length, 0);
});

test('computeRemainingMs and formatCountdown are drift-proof', () => {
  const now = 1700000000000;
  const due = now + 3725000; // 1h 2m 5s
  assert.equal(Core.computeRemainingMs(due, now), 3725000);
  assert.equal(Core.formatCountdown(3725000), '01:02:05');
  assert.equal(Core.formatCountdown(95000), '01:35');
  assert.equal(Core.formatCountdown(-5000), '00:00');
});

test('encodeShiftTransfer and decodeShiftTransfer round-trip Persian shift data and reject invalid payloads', () => {
  const encoded = Core.encodeShiftTransfer({
    shift: 'شب',
    date: '۱۴۰۵/۰۹/۰۸',
    total: 14,
    discharge: 2,
    challenges: 'تخت ۴ در انتظار آنژیو اورژانسی',
    beds: [{ no: '4', name: 'علی رضایی', st: 'crit', pump: 'TNG 15mcg/min', npo: true, news2: 8 }]
  });
  assert.ok(encoded.startsWith('CW39:'));

  const decoded = Core.decodeShiftTransfer(encoded);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.data.shift, 'شب');
  assert.equal(decoded.data.total, 14);
  assert.equal(decoded.data.beds.length, 1);
  assert.equal(decoded.data.beds[0].name, 'علی رضایی');
  assert.equal(decoded.data.beds[0].news2, 8);

  const bad = Core.decodeShiftTransfer('INVALID_PAYLOAD');
  assert.equal(bad.ok, false);
});

test('generateQrMatrix and qrToSvg generate valid offline QR SVG for compact handover code', () => {
  const code = Core.encodeShiftTransfer({ shift: 'صبح', total: 10, beds: [{ no: '1', name: 'تست', st: 'ok' }] });
  const qr = Core.generateQrMatrix(code);
  assert.ok(qr && qr.size >= 21);
  const svg = Core.qrToSvg(code, 200);
  assert.ok(svg.startsWith('<svg ') && svg.includes('</svg>'));
});

test('searchClinicalItems matches Persian normalized titles and keywords ranked cleanly', () => {
  const index = [
    { id: '1', title: 'محاسبه MAP و فشار متوسط', subtitle: 'محاسبات', keywords: 'bp map فشار' },
    { id: '2', title: 'هپارین تزریقی (Heparin)', subtitle: 'داروها', keywords: 'ضدانعقاد ptt' },
    { id: '3', title: 'تخت ۴ — بیمار قلبی', subtitle: 'CCU', keywords: 'تخت 4 هپارین' }
  ];
  const res = Core.searchClinicalItems(index, 'هپارين');
  assert.equal(res.length, 2);
  assert.equal(res[0].id, '2'); // title startsWith ranks first
});

test('validateBackupPayload accepts valid backups and rejects arbitrary JSON', () => {
  assert.equal(Core.validateBackupPayload([{ id: 1 }]).ok, true);
  assert.equal(Core.validateBackupPayload({ version: 39, reports: [], v37Beds: [{ no: '1' }] }).ok, true);
  assert.equal(Core.validateBackupPayload({ hello: 'world' }).ok, false);
  assert.equal(Core.validateBackupPayload(null).ok, false);
});

test('calcInfusionRate converts mcg/kg/min and mcg/min accurately to ml/hr and back', () => {
  // Norepinephrine 4mg in 50ml (80 mcg/ml), 70kg patient, 0.1 mcg/kg/min -> (0.1*70*60)/80 = 5.25 ml/hr
  const forward = Core.calcInfusionRate({ drugMg: 4, volumeMl: 50, weightKg: 70, unit: 'mcg/kg/min', mode: 'doseToMl', value: 0.1 });
  assert.equal(forward.ok, true);
  assert.equal(forward.mlPerHr, 5.25);

  const reverse = Core.calcInfusionRate({ drugMg: 4, volumeMl: 50, weightKg: 70, unit: 'mcg/kg/min', mode: 'mlToDose', value: 5.25 });
  assert.equal(reverse.ok, true);
  assert.equal(reverse.dose, 0.1);
});

test('interpretABGOffline detects HAGMA with Winter compensation and respiratory acidosis', () => {
  const hagma = Core.interpretABGOffline({ ph: 7.24, pco2: 26, hco3: 12, na: 140, cl: 102 });
  assert.equal(hagma.ok, true);
  assert.ok(hagma.primary.includes('متابولیک'));
  assert.equal(hagma.anionGap, 26);
  assert.ok(hagma.alerts.some((a) => a.includes('شکاف آنیونی')));

  const resp = Core.interpretABGOffline({ ph: 7.26, pco2: 64, hco3: 24 });
  assert.equal(resp.ok, true);
  assert.ok(resp.primary.includes('تنفسی'));
  assert.ok(resp.alerts.length >= 1);
});

test('evaluateChartCompleteness scores filled vs missing legal nursing fields', () => {
  const partial = Core.evaluateChartCompleteness({ patientName: 'علی رضایی', bp: '120/80', procCount: 0, notesText: '', nurseName: '' });
  assert.equal(partial.done, 2);
  assert.equal(partial.percent, 40);

  const full = Core.evaluateChartCompleteness({ patientName: 'علی رضایی', bp: '120/80', procCount: 2, notesText: 'بیمار با وضعیت پایدار تحت مانیتورینگ مداوم است.', nurseName: 'مرتضی شکوری' });
  assert.equal(full.percent, 100);
});

test('extractVoiceFinalDelta and appendVoiceDelta prevent Android cumulative duplicates', () => {
  assert.equal(Core.extractVoiceFinalDelta('بیمار فشار', 'بیمار فشار ۱۴۰ روی ۸۵'), '۱۴۰ روی ۸۵');
  assert.equal(Core.extractVoiceFinalDelta('فشار ۱۴۰', 'فشار ۱۴۰'), '');
  assert.equal(Core.extractVoiceFinalDelta('تخت ۴ با درد سینه', 'با درد سینه و تنگی نفس'), 'و تنگی نفس');
  assert.equal(Core.appendVoiceDelta('بیمار تخت ۴', 'فشار ۱۴۰ روی ۸۵'), 'بیمار تخت ۴ فشار ۱۴۰ روی ۸۵');
  assert.equal(Core.appendVoiceDelta('بیمار تخت ۴ فشار ۱۴۰', 'فشار ۱۴۰'), 'بیمار تخت ۴ فشار ۱۴۰');
});

test('createVoiceDictation never resurrects manually deleted words and stays alive past Android 1-minute cutoff', async () => {
  const listeners = {};
  const fakeTextarea = {
    value: '',
    scrollHeight: 0,
    scrollTop: 0,
    addEventListener(type, fn) { listeners[type] = fn; },
    removeEventListener(type) { delete listeners[type]; },
    dispatchEvent(ev) { if (listeners[ev.type]) listeners[ev.type](ev); }
  };

  const instances = [];
  class FakeSR {
    constructor() {
      instances.push(this);
      this.started = false;
      this.aborted = false;
    }
    start() { this.started = true; }
    stop() { if (this.onend) this.onend(); }
    abort() { this.aborted = true; if (this.onend) this.onend(); }
  }

  const ctrl = Core.createVoiceDictation({
    target: fakeTextarea,
    SpeechRecognitionCtor: FakeSR
  });

  ctrl.start();
  assert.equal(ctrl.isActive(), true);
  assert.equal(instances.length, 1);

  // First dictated phrase
  instances[0].onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'بیمار تخت ۴ با درد سینه' } }]
  });
  assert.equal(fakeTextarea.value, 'بیمار تخت ۴ با درد سینه');

  // Nurse manually deletes "با درد سینه" while mic is still recording
  fakeTextarea.value = 'بیمار تخت ۴';
  listeners.input({ type: 'input' });

  // Wait for debounce abort (180ms) + restart (110ms)
  await new Promise((r) => setTimeout(r, 360));
  assert.equal(instances[0].aborted, true);
  assert.ok(instances.length >= 2, 'should restart clean SR instance after manual edit');

  // Nurse continues speaking on fresh SR instance
  const freshRec = instances[instances.length - 1];
  freshRec.onresult({
    resultIndex: 0,
    results: [{ isFinal: true, 0: { transcript: 'فشار ۱۴۰ روی ۸۵' } }]
  });
  assert.equal(fakeTextarea.value, 'بیمار تخت ۴ فشار ۱۴۰ روی ۸۵');
  assert.ok(!fakeTextarea.value.includes('درد سینه'), 'deleted phrase must never reappear');

  // Simulate Android 1-minute cutoff: no-speech + onend
  const countBeforeCutoff = instances.length;
  freshRec.onerror({ error: 'no-speech' });
  freshRec.onend();
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(ctrl.isActive(), true, 'must stay active after Android no-speech/onend cutoff');
  assert.equal(instances.length, countBeforeCutoff + 1, 'must auto-restart fresh SR instance');

  ctrl.destroy();
  assert.equal(ctrl.isActive(), false);
});

test('extractClinicalVoiceOffline parses Persian vitals and cardiac drugs cleanly without internet', () => {
  const res = Core.extractClinicalVoiceOffline(
    'بیمار تخت ۴ با درد سینه، فشار ۱۴۰ روی ۸۵، نبض ۹۶، تنفس ۲۰، اکسیژن ۹۵ درصد، تب ۳۷.۴، یک عدد TNG زیرزبانی و ۵۰۰۰ واحد هپارین تزریق شد و نوار قلب گرفته شد',
    'dur'
  );
  assert.equal(res.vitals.bp, '140/85');
  assert.equal(res.vitals.hr, 96);
  assert.equal(res.vitals.rr, 20);
  assert.equal(res.vitals.spo2, 95);
  assert.equal(res.vitals.temp, 37.4);
  assert.ok(res.procedures.some((p) => p.text.includes('TNG')));
  assert.ok(res.procedures.some((p) => p.text.includes('Heparin')));
  assert.ok(res.procedures.some((p) => p.text.includes('ECG')));
  assert.ok(res.formalChartFa.includes('140/85'));
});

test('Pro subscription 2-use lifetime trial allows 2 uses then locks on 3rd, while active Pro & Admin bypass', () => {
  const now = 1750000000000;
  let usage = {};

  // 1st use allowed
  const a1 = Core.evaluateFeatureAccess('spec_icu_tools', usage, null, false, now);
  assert.equal(a1.allowed, true);
  assert.equal(a1.reason, 'trial');
  assert.equal(a1.remaining, 2);
  usage = Core.recordFeatureTrialUse('spec_icu_tools', usage);

  // 2nd use allowed
  const a2 = Core.evaluateFeatureAccess('spec_icu_tools', usage, null, false, now);
  assert.equal(a2.allowed, true);
  assert.equal(a2.remaining, 1);
  usage = Core.recordFeatureTrialUse('spec_icu_tools', usage);

  // 3rd use blocked on free plan
  const a3 = Core.evaluateFeatureAccess('spec_icu_tools', usage, null, false, now);
  assert.equal(a3.allowed, false);
  assert.equal(a3.reason, 'limit_reached');
  assert.equal(a3.remaining, 0);

  // Another specialty still has its own independent 2 uses
  const erCheck = Core.evaluateFeatureAccess('spec_er_tools', usage, null, false, now);
  assert.equal(erCheck.allowed, true);
  assert.equal(erCheck.remaining, 2);

  // Active Pro unlocks immediately
  const activeSub = { plan: 'pro', status: 'active', expiresAt: now + 15 * 86400000 };
  const proCheck = Core.evaluateFeatureAccess('spec_icu_tools', usage, activeSub, false, now);
  assert.equal(proCheck.allowed, true);
  assert.equal(proCheck.reason, 'pro');
  assert.equal(Core.getRemainingProDays(activeSub, now), 15);

  // Expired Pro re-locks exhausted trial features
  const expiredSub = { plan: 'pro', status: 'active', expiresAt: now - 1000 };
  const expCheck = Core.evaluateFeatureAccess('spec_icu_tools', usage, expiredSub, false, now);
  assert.equal(expCheck.allowed, false);
  assert.equal(Core.getRemainingProDays(expiredSub, now), 0);

  // Admin always bypasses
  const adminCheck = Core.evaluateFeatureAccess('spec_icu_tools', usage, null, true, now);
  assert.equal(adminCheck.allowed, true);
  assert.equal(adminCheck.reason, 'admin');
});

test('normalizeRedeemCode, mergeUsageCounts, and computeExtendedExpiryMs handle Persian digits and stacking', () => {
  assert.equal(Core.normalizeRedeemCode('  pro ۱۲۳۴ abcd  '), 'PRO-1234-ABCD');
  assert.equal(Core.normalizeRedeemCode('ab'), '');

  const merged = Core.mergeUsageCounts({ ai_interpreter: 2, spec_er_tools: 1 }, { ai_interpreter: 1, spec_icu_tools: 2 });
  assert.deepEqual(merged, { ai_interpreter: 2, spec_er_tools: 1, spec_icu_tools: 2 });

  const now = 1750000000000;
  const freshExp = Core.computeExtendedExpiryMs(null, 30, now);
  assert.equal(freshExp, now + 30 * 86400000);

  const stackedExp = Core.computeExtendedExpiryMs({ expiresAt: now + 10 * 86400000 }, 30, now);
  assert.equal(stackedExp, now + 40 * 86400000);
});

test('3D IV Cannulation catalog and sim_iv_cannulation 2-use lifetime free trial quota are registered', () => {
  assert.equal(Core.IV_VEINS_CATALOG.length, 4);
  assert.equal(Core.IV_GAUGES_CATALOG.length, 4);
  assert.equal(Core.IV_SCENARIOS_CATALOG.length, 5);
  const feat = Core.getFeatureMeta('sim_iv_cannulation');
  assert.equal(feat.key, 'sim_iv_cannulation');
  assert.equal(feat.limit, 2);

  let usage = {};
  const u1 = Core.evaluateFeatureAccess('sim_iv_cannulation', usage, null, false);
  assert.equal(u1.allowed, true);
  assert.equal(u1.remaining, 2);
  usage = Core.recordFeatureTrialUse('sim_iv_cannulation', usage);

  const u2 = Core.evaluateFeatureAccess('sim_iv_cannulation', usage, null, false);
  assert.equal(u2.allowed, true);
  assert.equal(u2.remaining, 1);
  usage = Core.recordFeatureTrialUse('sim_iv_cannulation', usage);

  const u3 = Core.evaluateFeatureAccess('sim_iv_cannulation', usage, null, false);
  assert.equal(u3.allowed, false);
  assert.equal(u3.reason, 'limit_reached');
});

test('evaluateVenipunctureAttempt deterministically simulates full success and all 8 real-world clinical failure modes', () => {
  // 0. Full Clinical Success
  const success = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    tourniquetApplied: true,
    tourniquetReleasedBeforeFlush: true,
    antisepticPrepped: true,
    skinTraction: true,
    insertionAngleDeg: 18,
    flattenedAngleDeg: 12,
    needleDepthMm: 4.5,
    lateralAimErrorMm: 0.1,
    catheterAdvancementPct: 100,
    styletRetractedPct: 100
  });
  assert.equal(success.ok, true);
  assert.equal(success.outcomeCode, 'success');
  assert.equal(success.flashbackAchieved, true);
  assert.ok(success.score >= 95);
  assert.ok(success.nursingNoteFa.includes('20G'));
  assert.equal(success.nursingNoteFa.includes('اولین تلاش'), false);

  const missingAsepticPrep = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    tourniquetApplied: true,
    tourniquetReleasedBeforeFlush: true,
    antisepticPrepped: false,
    skinTraction: true,
    insertionAngleDeg: 18,
    flattenedAngleDeg: 12,
    needleDepthMm: 4.5,
    lateralAimErrorMm: 0.1,
    catheterAdvancementPct: 100,
    styletRetractedPct: 100
  });
  assert.equal(missingAsepticPrep.ok, false);
  assert.equal(missingAsepticPrep.outcomeCode, 'aseptic_technique');
  assert.match(missingAsepticPrep.nursingNoteFa, /آماده‌سازی آسپتیک پیش از ورود انجام\/ثبت نشد/);
  assert.equal(missingAsepticPrep.nursingNoteFa.includes('پس از ضدعفونی'), false);

  // 1. Shallow Angle / Subcutaneous Miss (< 10°)
  const shallow = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    insertionAngleDeg: 6,
    needleDepthMm: 3.5,
    skinTraction: true
  });
  assert.equal(shallow.ok, false);
  assert.equal(shallow.outcomeCode, 'shallow_angle');
  assert.equal(shallow.flashbackAchieved, false);

  // 2. Rolling Vein (No skin traction on dorsal arch / fragile elderly)
  const rolling = Core.evaluateVenipunctureAttempt({
    veinId: 'dorsal_arch',
    gauge: '22G',
    scenarioId: 'fragile_elderly',
    skinTraction: false,
    insertionAngleDeg: 16,
    needleDepthMm: 3.5
  });
  assert.equal(rolling.ok, false);
  assert.equal(rolling.outcomeCode, 'rolling_vein');
  assert.ok(rolling.veinRollOffsetMm > 1.0);

  // 3. Steep Angle / Posterior Wall Hit (> 35°)
  const steep = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    skinTraction: true,
    insertionAngleDeg: 40,
    needleDepthMm: 5.5
  });
  assert.equal(steep.ok, false);
  assert.equal(steep.outcomeCode, 'steep_angle');

  // 4. Blown Vein / Through-and-Through Puncture (Advancing too deep through posterior wall)
  const blown = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    skinTraction: true,
    insertionAngleDeg: 24,
    needleDepthMm: 10.5
  });
  assert.equal(blown.ok, false);
  assert.equal(blown.outcomeCode, 'blown_vein');
  assert.ok(blown.hematomaSeverity >= 0.5);

  // 5. Stylet Misuse (Advancing steel needle instead of retracting stylet / incomplete catheter slide)
  const styletMisuse = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    skinTraction: true,
    insertionAngleDeg: 18,
    needleDepthMm: 4.5,
    catheterAdvancementPct: 90,
    styletRetractedPct: 10
  });
  assert.equal(styletMisuse.ok, false);
  assert.equal(styletMisuse.outcomeCode, 'stylet_misuse');

  // 6. Valve / Bifurcation Resistance (Forcing catheter at steep angle into valve)
  const valveHit = Core.evaluateVenipunctureAttempt({
    veinId: 'basilic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    skinTraction: true,
    insertionAngleDeg: 20,
    flattenedAngleDeg: 28,
    needleDepthMm: 5.2,
    catheterAdvancementPct: 95,
    styletRetractedPct: 100,
    hitValveZone: true
  });
  assert.equal(valveHit.ok, false);
  assert.equal(valveHit.outcomeCode, 'valve_resistance');

  // 7. Hematoma / Infiltration (Missed lumen laterally while tourniquet tight)
  const hematoma = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    tourniquetApplied: true,
    skinTraction: true,
    insertionAngleDeg: 18,
    needleDepthMm: 4.5,
    lateralAimErrorMm: 4.2,
    catheterAdvancementPct: 100,
    styletRetractedPct: 100
  });
  assert.equal(hematoma.ok, false);
  assert.equal(hematoma.outcomeCode, 'hematoma_infiltration');
  assert.ok(hematoma.hematomaSeverity >= 0.8);

  // 8. Forgotten Tourniquet Release / Gauge Mismatch
  const forgottenTourniquet = Core.evaluateVenipunctureAttempt({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    tourniquetApplied: true,
    tourniquetReleasedBeforeFlush: false,
    skinTraction: true,
    insertionAngleDeg: 18,
    flattenedAngleDeg: 12,
    needleDepthMm: 4.5,
    catheterAdvancementPct: 100,
    styletRetractedPct: 100
  });
  assert.equal(forgottenTourniquet.ok, false);
  assert.equal(forgottenTourniquet.outcomeCode, 'tourniquet_or_gauge_error');

  // 9. Verify mid-lumen trajectory achieves primary Flashback and full success across all 4 veins x 5 scenarios
  for (const vein of Core.IV_VEINS_CATALOG) {
    for (const scen of Core.IV_SCENARIOS_CATALOG) {
      const optAngle = Math.round((vein.optimalAngleMin + vein.optimalAngleMax) / 2);
      const effDiam = Number((vein.diameterMm * 1.28).toFixed(2));
      const topWall = Math.max(
        0.9,
        Number((vein.depthMm + (scen.depthOffsetMm || 0) - effDiam * 0.42).toFixed(2))
      );
      const botWall = Number((topWall + effDiam * 1.15).toFixed(2));
      const midVert = (topWall + botWall) * 0.5;
      const rad = (optAngle * Math.PI) / 180;
      const idealDepth = Number(
        (Math.round(Math.max(2.0, Math.min(10.0, midVert / (Math.sin(rad) * 1.65))) * 2) / 2).toFixed(1)
      );
      const safeGauge =
        scen.id === 'fragile_elderly'
          ? '22G'
          : vein.recommendedGauges[0];

      const live = Core.computeLiveFlashbackState({
        veinId: vein.id,
        gauge: safeGauge,
        scenarioId: scen.id,
        insertionAngleDeg: optAngle,
        needleDepthMm: idealDepth,
        tourniquetApplied: true,
        skinTraction: true,
        lateralAimErrorMm: 0
      });
      assert.equal(
        live.inLumenNow,
        true,
        `Expected inLumenNow=true for ${vein.id} in ${scen.id} at depth=${idealDepth}mm`
      );
      assert.ok(live.flashbackLevel > 0.3);

      const attempt = Core.evaluateVenipunctureAttempt({
        veinId: vein.id,
        gauge: safeGauge,
        scenarioId: scen.id,
        tourniquetApplied: true,
        tourniquetReleasedBeforeFlush: true,
        antisepticPrepped: true,
        skinTraction: true,
        insertionAngleDeg: optAngle,
        flattenedAngleDeg: 12,
        needleDepthMm: idealDepth,
        lateralAimErrorMm: 0,
        catheterAdvancementPct: 100,
        styletRetractedPct: 100
      });
      assert.equal(
        attempt.ok,
        true,
        `Expected ok=true for ${vein.id} (${safeGauge}) in ${scen.id}, got ${attempt.outcomeCode}`
      );
    }
  }

  // 10. Verify two-stage manual aiming (lateral offset) and progressive manual depth insertion
  const offCenterAim = Core.computeLiveFlashbackState({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    insertionAngleDeg: 18,
    needleDepthMm: 4.5,
    tourniquetApplied: true,
    skinTraction: true,
    lateralAimErrorMm: 3.4 // Off-center to the right during Stage 1 aim
  });
  assert.equal(offCenterAim.inLumenNow, false);
  assert.equal(offCenterAim.flashbackLevel, 0);

  const alignedAimAtSurface = Core.computeLiveFlashbackState({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    insertionAngleDeg: 18,
    needleDepthMm: 0.0, // Stage 1 aligned on skin surface before pushing needle in
    tourniquetApplied: true,
    skinTraction: true,
    lateralAimErrorMm: 0.2
  });
  assert.equal(alignedAimAtSurface.inLumenNow, false);
  assert.equal(alignedAimAtSurface.flashbackLevel, 0);

  const manualPunctureMidLumen = Core.computeLiveFlashbackState({
    veinId: 'cephalic',
    gauge: '20G',
    scenarioId: 'normal_adult',
    insertionAngleDeg: 18,
    needleDepthMm: 4.5, // Stage 2 manual forward drag into vein lumen
    tourniquetApplied: true,
    skinTraction: true,
    lateralAimErrorMm: 0.2
  });
  assert.equal(manualPunctureMidLumen.inLumenNow, true);
  assert.ok(manualPunctureMidLumen.flashbackLevel > 0.6);
});

test('Dual-surface IV simulator catalogs, scenarios, and sculpted GLB models with userData.veins are complete', () => {
  const fs = require('node:fs');
  const path = require('node:path');

  assert.equal(Core.IV_SURFACES_CATALOG.length, 2);
  const dorsalVeins = Core.getIvVeinsBySurface('dorsal');
  const anteriorVeins = Core.getIvVeinsBySurface('anterior');
  assert.ok(dorsalVeins.length >= 13);
  assert.ok(anteriorVeins.length >= 11);
  assert.ok(dorsalVeins.some((v) => v.isSecondary));
  assert.ok(anteriorVeins.some((v) => v.isSecondary));
  assert.equal(Core.IV_PATIENT_PROFILES.length, 4);

  const dorsalScenarios = Core.getIvScenariosBySurface('dorsal');
  const anteriorScenarios = Core.getIvScenariosBySurface('anterior');
  assert.ok(dorsalScenarios.length >= 2);
  assert.ok(anteriorScenarios.length >= 2);

  // Verify fragile elderly dorsal metacarpal vein rolling without traction
  const dorsalRoll = Core.evaluateVenipunctureAttempt({
    veinId: 'metacarpal_2',
    gauge: '22G',
    scenarioId: 'dorsal_elderly_rolling',
    tourniquetApplied: true,
    skinTraction: false,
    insertionAngleDeg: 16,
    needleDepthMm: 3.5
  });
  assert.equal(dorsalRoll.ok, false);
  assert.equal(dorsalRoll.outcomeCode, 'rolling_vein');

  // Verify emergency anterior median cubital cannulation succeeds with 18G
  const cubitalOk = Core.evaluateVenipunctureAttempt({
    veinId: 'median_cubital',
    gauge: '18G',
    scenarioId: 'anterior_emergency_cubital',
    tourniquetApplied: true,
    tourniquetReleasedBeforeFlush: true,
    antisepticPrepped: true,
    skinTraction: true,
    insertionAngleDeg: 20,
    flattenedAngleDeg: 12,
    needleDepthMm: 4.0,
    lateralAimErrorMm: 0.1,
    catheterAdvancementPct: 100,
    styletRetractedPct: 100
  });
  assert.equal(cubitalOk.ok, true);
  assert.equal(cubitalOk.surface, 'anterior');

  // Verify both user-sculpted GLB binary files in public/models/ exist, have valid glTF 2.0 header, and embed extras.veins
  for (const rel of ['public/models/arm_posterior_dorsal.glb', 'public/models/arm_anterior_palmar.glb']) {
    const abs = path.join(__dirname, '..', rel);
    assert.ok(fs.existsSync(abs), `${rel} must exist`);
    const buf = fs.readFileSync(abs);
    assert.equal(buf.readUInt32LE(0), 0x46546c67, `${rel} must have glTF magic header`);
    assert.equal(buf.readUInt32LE(4), 2, `${rel} must be glTF version 2`);
    const jsonLen = buf.readUInt32LE(12);
    const jsonChunk = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'));
    const veins = jsonChunk.nodes?.[0]?.extras?.veins || jsonChunk.scenes?.[0]?.extras?.veins || [];
    assert.ok(Array.isArray(veins) && veins.length === 11, `${rel} must embed all 11 veins in node extras`);
  }
  // Verify all 4 patient phenotypes across both surfaces succeed cleanly at optimal mid-lumen depth
  for (const surf of ['dorsal', 'anterior']) {
    const veins = Core.getIvVeinsBySurface(surf);
    const scens = Core.getIvScenariosBySurface(surf);
    for (const prof of Core.IV_PATIENT_PROFILES) {
      for (const vein of veins) {
        const optAngle = Math.round((vein.optimalAngleMin + vein.optimalAngleMax) / 2);
        const effDiam = Number((vein.diameterMm * 1.28 * prof.veinRadiusMult).toFixed(2));
        const topWall = Math.max(0.9, Number((vein.depthMm + prof.veinDepthOffsetMm - effDiam * 0.42).toFixed(2)));
        const botWall = Number((topWall + effDiam * 1.15).toFixed(2));
        const midVert = (topWall + botWall) * 0.5;
        const rad = (optAngle * Math.PI) / 180;
        const idealDepth = Number((Math.round(Math.max(2.0, Math.min(10.0, midVert / (Math.sin(rad) * 1.65))) * 2) / 2).toFixed(1));
        const safeGauge = vein.recommendedGauges.includes('22G') ? '22G' : vein.recommendedGauges[0];

        const liveAtPuncture = Core.computeLiveFlashbackState({
          veinId: vein.id,
          gauge: safeGauge,
          scenarioId: scens[0].id,
          patientProfileId: prof.id,
          insertionAngleDeg: optAngle,
          needleDepthMm: idealDepth,
          tourniquetApplied: true,
          skinTraction: true,
          lateralAimErrorMm: 0
        });
        assert.equal(liveAtPuncture.inLumenNow, true, `${prof.id}:${vein.id} must hit lumen`);
        assert.equal(liveAtPuncture.piercedPosterior, false, `${prof.id}:${vein.id} must not pierce posterior wall`);

        const evalRes = Core.evaluateVenipunctureAttempt({
          veinId: vein.id,
          gauge: safeGauge,
          scenarioId: scens[0].id,
          patientProfileId: prof.id,
          tourniquetApplied: true,
          tourniquetReleasedBeforeFlush: true,
          antisepticPrepped: true,
          skinTraction: true,
          insertionAngleDeg: optAngle,
          flattenedAngleDeg: 12,
          needleDepthMm: idealDepth,
          lateralAimErrorMm: 0,
          catheterAdvancementPct: 100,
          styletRetractedPct: 100
        });
        assert.equal(evalRes.ok, true, `${prof.id}:${vein.id} must evaluate ok=true`);
      }
    }
  }
});

test('IV flush separates mechanical occlusion, infiltration, and a released-tourniquet stop', () => {
  const validPlacement = {
    cannulaInLumen: true,
    catheterAdvancementPct: 100
  };

  assert.deepEqual(Core.evaluateIvFlushAttempt(validPlacement), {
    outcomeCode: 'patent',
    plungerTravelPct: 100,
    swelling: false
  });

  const kinked = Core.evaluateIvFlushAttempt({
    ...validPlacement,
    catheterKinked: true
  });
  assert.equal(kinked.outcomeCode, 'mechanical_occlusion');
  assert.equal(kinked.plungerTravelPct < 25, true);
  assert.equal(kinked.swelling, false);

  const valveResistance = Core.evaluateIvFlushAttempt({
    ...validPlacement,
    placementOutcomeCode: 'valve_resistance'
  });
  assert.equal(valveResistance.outcomeCode, 'mechanical_occlusion');
  assert.equal(valveResistance.swelling, false);

  const misplaced = Core.evaluateIvFlushAttempt({
    ...validPlacement,
    cannulaInLumen: false
  });
  assert.equal(misplaced.outcomeCode, 'infiltration');
  assert.equal(misplaced.swelling, true);

  const posteriorWallPuncture = Core.evaluateIvFlushAttempt({
    ...validPlacement,
    piercedPosterior: true,
    catheterKinked: true
  });
  assert.equal(posteriorWallPuncture.outcomeCode, 'infiltration');
  assert.equal(posteriorWallPuncture.swelling, true);

  const tourniquetTight = Core.evaluateIvFlushAttempt({
    ...validPlacement,
    tourniquetTight: true
  });
  assert.equal(tourniquetTight.outcomeCode, 'tourniquet_tight');
  assert.equal(tourniquetTight.plungerTravelPct, 0);
});





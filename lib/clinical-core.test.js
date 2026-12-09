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
  assert.equal(normal.score, 0);
  assert.equal(normal.level, 'ok');

  const medium = Core.calculateNEWS2({ sbp: 105, hr: 118, rr: 22, spo2: 96, temp: 37.0, o2: false, avpu: 'A' });
  assert.equal(medium.score, 5);
  assert.equal(medium.level, 'watch');

  const critical = Core.calculateNEWS2({ sbp: 84, hr: 138, rr: 28, spo2: 88, temp: 37.2, o2: true, avpu: 'V' });
  assert.ok(critical.score >= 12);
  assert.equal(critical.level, 'crit');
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


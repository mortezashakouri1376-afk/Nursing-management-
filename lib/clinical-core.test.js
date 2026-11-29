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

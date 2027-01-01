require('dotenv').config();

const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const { WebSocketServer } = require('ws');
const { GoogleGenAI, Modality, ThinkingLevel, Type, Behavior, InteractionStatus } = require('@google/genai');

let sqlBilling = null;
let authMiddleware = null;
try {
  sqlBilling = require('./src/db/billing.ts');
  authMiddleware = require('./src/middleware/auth.ts');
} catch (dbLoadErr) {
  console.warn('Cloud SQL / Firebase Admin TypeScript modules unavailable in plain Node mode:', dbLoadErr?.message || dbLoadErr);
}

const requireFirebaseAuth = authMiddleware?.requireAuth || ((_req, res) => {
  res.status(503).json({ error: 'سرویس احراز هویت سرور در دسترس نیست.' });
});
const optionalFirebaseAuth = authMiddleware?.optionalAuth || ((_req, _res, next) => next());
const ADMIN_EMAIL = 'mortezashakouri1376@gmail.com';

const app = express();
app.use(compression({ threshold: 1024 }));
app.use(express.json({ limit: '20mb' }));

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-API-Key, X-Requested-With');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const GEMINI_FREE_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.5-flash-lite'
];

const SPECIALTY_PROFILES = {
  cardio: {
    id: 'cardio',
    nameFa: 'قلب و آنژیوگرافی (CCU / Post-Cath)',
    enDomain: 'cardiology CCU acute coronary syndrome',
    guidelines: 'AHA/ESC/ACC',
    focusFa: 'پایش ریتم و نوار قلب ۱۲ لید، سندرم حاد کرونری (STEMI/NSTEMI)، نارسایی قلبی، پمپ‌های وازواکتیو/آنتی‌آریتمی، تداخلات Y-Site و مراقبت قبل/بعد آنژیوگرافی و PCI',
    searchHint: 'cardiology CCU nursing AHA ESC guideline'
  },
  icu: {
    id: 'icu',
    nameFa: 'مراقبت‌های ویژه (ICU)',
    enDomain: 'critical care ICU mechanical ventilation',
    guidelines: 'SCCM/ARDSNet/SSC',
    focusFa: 'تنظیمات ونتیلاتور و ABG، تهویه محافظتی ریه (ARDSNet)، تیتر وازوپرسورها و اینوتروپ‌ها، سدیشن و دلیریوم (RASS/CAM-ICU) و باندل‌های VAP/CLABSI/CAUTI',
    searchHint: 'ICU critical care nursing SCCM ARDSNet guideline'
  },
  er: {
    id: 'er',
    nameFa: 'اورژانس و تریاژ (ER)',
    enDomain: 'emergency medicine triage resuscitation trauma',
    guidelines: 'ATLS/ACLS/ESI',
    focusFa: 'تریاژ ۵ سطحی ESI، احیای قلبی-ریوی (ACLS/Code Blue)، مدیریت تروما (ABCDE)، مسمومیت‌ها، شوک و سوختگی (قانون ۹ها و فرمول پارکلند)',
    searchHint: 'emergency nursing ESI triage ATLS ACLS guideline'
  },
  medsurg: {
    id: 'medsurg',
    nameFa: 'داخلی و جراحی (Med-Surg)',
    enDomain: 'medical surgical nursing inpatient care',
    guidelines: 'WHO/WOCN/ADA',
    focusFa: 'تعادل مایعات و الکترولیت‌ها (I&O)، مراقبت زخم و درن، پیشگیری از زخم فشاری (Braden) و سقوط (Morse)، ایمنی قبل/بعد جراحی و کنترل قند خون (انسولین)',
    searchHint: 'medical surgical nursing clinical guideline'
  },
  peds: {
    id: 'peds',
    nameFa: 'اطفال و نوزادان (Pediatrics / NICU)',
    enDomain: 'pediatrics NICU neonatal nursing',
    guidelines: 'AAP/NRP/PALS',
    focusFa: 'دوزبندی دقیق مبتنی بر وزن (mg/kg)، علائم حیاتی متناسب با سن، فتوتراپی و بیلی‌روبین نوزادان، دیسترس تنفسی اطفال و ارزیابی درد (FLACC/NIPS)',
    searchHint: 'pediatric NICU nursing AAP PALS NRP guideline'
  },
  or: {
    id: 'or',
    nameFa: 'اتاق عمل و ریکاوری (OR / PACU)',
    enDomain: 'perioperative operating room PACU nursing',
    guidelines: 'WHO Surgical Safety/AORN/ASA',
    focusFa: 'چک‌لیست ایمنی جراحی WHO، شمارش گاز و ابزار، استریلیتی و تایمر تورنیکت، پایش راه هوایی و بیهوشی، و معیار ترخیص Aldrete در PACU',
    searchHint: 'perioperative OR PACU nursing AORN WHO guideline'
  },
  obgyn: {
    id: 'obgyn',
    nameFa: 'زنان، زایمان و مامایی (OB/GYN)',
    enDomain: 'obstetrics gynecology labor delivery nursing',
    guidelines: 'ACOG/FIGO/WHO Maternal',
    focusFa: 'پایش قلب جنین (CTG)، امتیاز آپگار و بیشاپ، مدیریت خونریزی پس از زایمان (PPH/QBL)، پره‌اکلامپسی/سولفات منیزیم و مراقبت مادر و نوزاد',
    searchHint: 'obstetric maternity nursing ACOG FIGO PPH guideline'
  },
  dialysis: {
    id: 'dialysis',
    nameFa: 'همودیالیز و نفرولوژی',
    enDomain: 'hemodialysis nephrology renal nursing',
    guidelines: 'KDIGO/KDOQI',
    focusFa: 'تعیین نرخ اولترافیلتراسیون (UF) و وزن خشک، کفایت دیالیز (URR/Kt/V)، پایش فیستول/گرافت AV و کاتتر، هپارینیزاسیون و مدیریت افت فشار حین دیالیز (IDH)',
    searchHint: 'hemodialysis nephrology nursing KDIGO KDOQI guideline'
  },
  oncology: {
    id: 'oncology',
    nameFa: 'انکولوژی و شیمی‌درمانی',
    enDomain: 'oncology chemotherapy hematology nursing',
    guidelines: 'NCCN/ONS/ASCO',
    focusFa: 'محاسبه BSA و دوز شیمی‌درمانی، کنترل نشت داروهای سایتوتوکسیک (Extravasation) و پادزهرها، نوتروپنی و تب نوتروپنیک (ANC)، ایمنی داروهای خطرناک و کنترل تهوع/درد',
    searchHint: 'oncology chemotherapy nursing NCCN ONS guideline'
  },
  neuro: {
    id: 'neuro',
    nameFa: 'نورولوژی و استروک (Neuro / Stroke)',
    enDomain: 'neurology stroke neurocritical nursing',
    guidelines: 'AHA/ASA Stroke/NCS',
    focusFa: 'ارزیابی NIHSS و GCS، زمان طلایی ترومبولیز (tPA/TNK) در استروک حاد، کنترل ICP و پرفیوژن مغزی، تشنج، غربالگری دیسفاژی و پایش مردمک‌ها',
    searchHint: 'neurology stroke nursing AHA ASA NIHSS guideline'
  },
  ortho: {
    id: 'ortho',
    nameFa: 'ارتوپدی، تروما و سوختگی',
    enDomain: 'orthopedic trauma burn nursing',
    guidelines: 'ATLS/ABA/AAOS',
    focusFa: 'پایش نوروواسکولار 6P و پیشگیری از سندرم کمپارتمان، مراقبت کشش و گچ، احیای مایع سوختگی (Parkland/TBSA)، پیشگیری از DVT و مدیریت درد و عفونت استخوانی',
    searchHint: 'orthopedic trauma burn nursing compartment syndrome Parkland guideline'
  },
  psych: {
    id: 'psych',
    nameFa: 'روانپزشکی و سلامت روان',
    enDomain: 'psychiatric mental health nursing',
    guidelines: 'APA/NICE/WHO mhGAP',
    focusFa: 'ارزیابی خطر خودآسیبی/خودکشی (SAD PERSONS)، آرام‌سازی کلامی و ایمنی محیطی، پایش عوارض داروهای روانپزشکی (EPS، سندرم سروتونین، NMS، لیتیوم) و حقوق بیمار',
    searchHint: 'psychiatric mental health nursing APA NICE guideline'
  },
  infectious: {
    id: 'infectious',
    nameFa: 'عفونی و کنترل عفونت',
    enDomain: 'infectious disease sepsis infection control nursing',
    guidelines: 'IDSA/SSC Sepsis/CDC',
    focusFa: 'باندل ۱ ساعته سپسیس (لاکتات، کشت خون، آنتی‌بیوتیک، مایع‌درمانی)، ایزولاسیون تنفسی/قطره‌ای/تماسی (PPE)، استواردشیپ آنتی‌بیوتیک و پیشگیری از عفونت‌های بیمارستانی',
    searchHint: 'infectious disease sepsis nursing IDSA Surviving Sepsis CDC guideline'
  }
};

function getSpecialtyProfile(specialtyId) {
  const key = String(specialtyId || 'cardio').trim().toLowerCase();
  return SPECIALTY_PROFILES[key] || SPECIALTY_PROFILES.cardio;
}

function buildSpecialtyContextBlock(specialtyId, specialtyContext) {
  const sp = getSpecialtyProfile(specialtyId);
  const parts = [`بخش فعال بیمارستانی: ${sp.nameFa} | گایدلاین‌های مرجع: ${sp.guidelines}`];
  const cleanCtx = String(specialtyContext || '').trim();
  if (cleanCtx) parts.push(`داده‌های زنده بخش فعال:\n${cleanCtx.slice(0, 1400)}`);
  return parts.join('\n');
}

const TRUSTED_APP_HOSTS = [
  'mortezashakouri1376-afk.github.io',
  'nursing-management.onrender.com',
  'nursing-shifts-manager.onrender.com',
  'appassets.androidplatform.net',
  'localhost',
  '127.0.0.1'
];

let cachedRoute = null;
const failedModelCache = new Map();
const FAILED_MODEL_TTL_MS = 10 * 60 * 1000;

function isModelRecentlyFailed(key) {
  const entry = failedModelCache.get(key);
  if (!entry) return false;
  const ts = typeof entry === 'number' ? entry : entry.ts;
  const ttl = typeof entry === 'number' ? FAILED_MODEL_TTL_MS : (entry.ttl || FAILED_MODEL_TTL_MS);
  if (Date.now() - ts > ttl) {
    failedModelCache.delete(key);
    return false;
  }
  return true;
}

function markModelFailed(key, ttlMs = FAILED_MODEL_TTL_MS) {
  failedModelCache.set(key, { ts: Date.now(), ttl: ttlMs });
}

function formatGeminiErrorFa(msg, st) {
  const s = String(msg || '');
  if (st === 401 || st === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(s)) {
    return 'دسترسی کلید هوش مصنوعی نامعتبر است؛ لطفاً تنظیمات کلید سرور را بررسی کنید.';
  }
  if (st === 429 || /RESOURCE_EXHAUSTED/i.test(s)) {
    return 'سهمیه درخواست هوش مصنوعی موقتاً پر شده است؛ چند لحظه بعد دوباره امتحان کنید.';
  }
  if (/زمان انتظار|timeout|abort/i.test(s)) {
    return 'پاسخ مدل هوش مصنوعی بیش از حد طولانی شد؛ لطفاً چند لحظه بعد دوباره امتحان کنید.';
  }
  return s || 'ارتباط با هوش مصنوعی برقرار نشد.';
}

function isGemini4Model(modelName) {
  return /^gemini-4-/i.test(String(modelName || '').trim());
}

function isLoopbackAddress(address) {
  return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(String(address || '').toLowerCase());
}

function isLocalDevelopmentRequest(req) {
  if (process.env.NODE_ENV === 'production' || !isLoopbackAddress(req.socket?.remoteAddress)) return false;
  const hostHeader = String(req.headers.host || '').trim();
  const origin = String(req.headers.origin || '').trim();
  if (!hostHeader || !origin) return false;
  try {
    const host = new URL('http://' + hostHeader).hostname.toLowerCase();
    const originUrl = new URL(origin);
    return ['localhost', '127.0.0.1', '::1'].includes(host)
      && originUrl.host.toLowerCase() === hostHeader.toLowerCase()
      && ['http:', 'https:'].includes(originUrl.protocol);
  } catch (e) {
    return false;
  }
}

async function checkApiAuthorization(req, tokenOverride) {
  if (isLocalDevelopmentRequest(req)) return true;
  const authHeader = String(tokenOverride || req.headers.authorization || '').trim();
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token || !authMiddleware?.verifyFirebaseIdToken) return false;
  if (token.split('.').length !== 3) return false;
  try {
    req.firebaseUser = await authMiddleware.verifyFirebaseIdToken(token);
    return true;
  } catch (e) {
    console.warn('[auth] token rejected:', String(e?.code || e?.message || 'invalid').slice(0, 80));
    return false;
  }
}

// =========================================================================
// Shift AI Passcode Auth (process.env.SHIFT_AI_PASSCODE or one-time scrypt claim)
// =========================================================================
const SHIFT_AI_TOKEN_SECRET = (process.env.APP_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const SHIFT_AI_TOKEN_TTL_MS = 12 * 60 * 60 * 1000;
let claimedShiftAiPassHash = null; // { salt, hashHex } in memory only

function getShiftAiPasscodeState() {
  if (String(process.env.SHIFT_AI_PASSCODE || '').trim().length >= 4) {
    return { configured: true, source: 'env' };
  }
  if (claimedShiftAiPassHash && claimedShiftAiPassHash.salt && claimedShiftAiPassHash.hashHex) {
    return { configured: true, source: 'claimed' };
  }
  return { configured: false, source: 'none' };
}

function setRestrictedShiftCors(req, res) {
  const origin = String(req.headers.origin || '').trim();
  if (!origin) return;
  try {
    const parsed = new URL(origin);
    const host = parsed.hostname.toLowerCase();
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim().split(':')[0].toLowerCase();
    const allowed = host === reqHost
      || /\.run\.app$/i.test(host)
      || TRUSTED_APP_HOSTS.includes(host);
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    } else {
      res.removeHeader('Access-Control-Allow-Origin');
    }
  } catch (e) {
    res.removeHeader('Access-Control-Allow-Origin');
  }
}

function issueShiftAiToken() {
  const payloadObj = { scope: 'shift_ai', exp: Date.now() + SHIFT_AI_TOKEN_TTL_MS, n: crypto.randomBytes(8).toString('hex') };
  const payloadB64 = Buffer.from(JSON.stringify(payloadObj), 'utf8').toString('base64url');
  const sigB64 = crypto.createHmac('sha256', SHIFT_AI_TOKEN_SECRET).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function verifyShiftAiToken(rawToken) {
  const token = String(rawToken || '').trim();
  const dot = token.indexOf('.');
  if (dot <= 0) return false;
  const payloadB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  if (!payloadB64 || !sigB64) return false;
  try {
    const expected = crypto.createHmac('sha256', SHIFT_AI_TOKEN_SECRET).update(payloadB64).digest();
    const actual = Buffer.from(sigB64, 'base64url');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return false;
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    return Boolean(parsed && parsed.scope === 'shift_ai' && Number(parsed.exp) > Date.now());
  } catch (e) {
    return false;
  }
}

function normalizeAsciiDigits(str) {
  return String(str || '')
    .replace(/[\u06F0-\u06F9]/g, ch => String(ch.charCodeAt(0) - 0x06F0))
    .replace(/[\u0660-\u0669]/g, ch => String(ch.charCodeAt(0) - 0x0660))
    .trim();
}

function verifyShiftAiPasscode(candidate) {
  const clean = normalizeAsciiDigits(candidate);
  if (!clean) return false;
  const envPass = normalizeAsciiDigits(process.env.SHIFT_AI_PASSCODE || '');
  if (envPass.length >= 4) {
    const a = crypto.createHash('sha256').update(clean, 'utf8').digest();
    const b = crypto.createHash('sha256').update(envPass, 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  }
  if (claimedShiftAiPassHash?.salt && claimedShiftAiPassHash?.hashHex) {
    try {
      const derived = crypto.scryptSync(clean, claimedShiftAiPassHash.salt, 64);
      const stored = Buffer.from(claimedShiftAiPassHash.hashHex, 'hex');
      return derived.length === stored.length && crypto.timingSafeEqual(derived, stored);
    } catch (e) {
      return false;
    }
  }
  return false;
}

async function checkShiftAiAuthorization(req) {
  if (isLocalDevelopmentRequest(req)) return true;
  const authHeader = String(req.headers.authorization || '').trim();
  const token = authHeader.replace(/^Bearer\s+/i, '').trim();
  if (!token) return false;
  if (verifyShiftAiToken(token)) return true;
  return await checkApiAuthorization(req, token);
}

function splitKeys(...rawVals) {
  const out = [];
  rawVals.forEach(raw => {
    String(raw || '').split(/[\n,]+/).map(k => k.replace(/^["']+|["']+$/g, '').trim()).filter(Boolean).forEach(k => {
      if (!out.includes(k)) out.push(k);
    });
  });
  return out;
}

const getGeminiKeys   = (extra = []) => splitKeys(process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY, process.env.API_KEY, ...extra);
const getTavilyKeys   = (extra = '') => splitKeys(process.env.TAVILY_API_KEYS, process.env.TAVILY_API_KEY, extra);
const getExaKeys      = (extra = '') => splitKeys(process.env.EXA_API_KEYS, process.env.EXA_API_KEY, extra);
const getSerperKeys   = (extra = '') => splitKeys(process.env.SERPER_API_KEYS, process.env.SERPER_API_KEY, extra);
const getParallelKeys = (extra = '') => splitKeys(process.env.PARALLEL_API_KEYS, process.env.PARALLEL_API_KEY, extra);
const getNcbiKeys     = (extra = '') => splitKeys(process.env.NCBI_API_KEYS, process.env.NCBI_API_KEY, extra);

async function fetchWithTimeout(url, options = {}, timeoutMs = 18000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseLooseJSON(rawText) {
  const cleaned = String(rawText || '')
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try { return JSON.parse(cleaned); } catch (e) {}
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start !== -1 && end > start) {
    return JSON.parse(cleaned.slice(start, end + 1));
  }
  throw new Error('خروجی ساختاریافته JSON از هوش مصنوعی معتبر نبود.');
}

const FA_CLINICAL_TERMS = [
  [/هایپرکالمی|پتاسیم بالا/gi, 'hyperkalemia'],
  [/هیپوکالمی|پتاسیم پایین/gi, 'hypokalemia'],
  [/سکته قلبی|انفارکتوس/gi, 'myocardial infarction STEMI'],
  [/نارسایی قلبی/gi, 'heart failure'],
  [/آریتمی|فیبریلاسیون دهلیزی/gi, 'arrhythmia atrial fibrillation'],
  [/تروپونین/gi, 'troponin ACS'],
  [/آمیودارون/gi, 'amiodarone'],
  [/هپارین/gi, 'heparin'],
  [/انوکساپارین|کلگزان/gi, 'enoxaparin'],
  [/نیتروگلیسیرین/gi, 'nitroglycerin'],
  [/فوروزماید|لازیکس/gi, 'furosemide'],
  [/نوراپی.?نفرین|نورآدرنالین/gi, 'norepinephrine'],
  [/وانکومایسین/gi, 'vancomycin'],
  [/انسولین/gi, 'insulin'],
  [/تداخل|ناسازگاری/gi, 'drug interaction Y-site compatibility'],
  [/سپسیس|عفونت خونی/gi, 'sepsis surviving sepsis'],
  [/ونتیلاتور|تنفس مصنوعی/gi, 'mechanical ventilation ARDS'],
  [/اسیدوز|آلکالوز/gi, 'acidosis alkalosis ABG'],
  [/سکته مغزی|استروک/gi, 'acute ischemic stroke thrombolysis'],
  [/دیالیز|همودیالیز/gi, 'hemodialysis ultrafiltration'],
  [/فتوتراپی|زردی نوزاد|بیلی.?روبین/gi, 'neonatal hyperbilirubinemia phototherapy'],
  [/شیمی.?درمانی|نوتروپنی|نشت دارو/gi, 'chemotherapy extravasation febrile neutropenia'],
  [/پره‌?اکلامپسی|خونریزی پس از زایمان/gi, 'preeclampsia postpartum hemorrhage'],
  [/سندرم کمپارتمان|سوختگی/gi, 'compartment syndrome burn resuscitation'],
  [/زخم بستر|زخم فشاری/gi, 'pressure injury Braden'],
  [/تورنیکه|اتاق عمل/gi, 'surgical tourniquet safety'],
  [/دوز|انفوزیون|پمپ/gi, 'dosage infusion nursing guideline']
];

function buildPubmedSearchTerm(rawQuery, sp) {
  const raw = String(rawQuery || '').trim();
  const mapped = [];
  for (const [rx, en] of FA_CLINICAL_TERMS) {
    if (rx.test(raw)) mapped.push(en);
  }
  // Keep Latin medical/drug/lab tokens (e.g. STEMI, CrCl, QTc, K+, pH, heparin)
  const latinTokens = (raw.match(/[A-Za-z][A-Za-z0-9\-+/]{1,28}/g) || [])
    .filter(w => !/^(http|https|www|com|org|guideline|nursing|clinical|cardiology|ccu|acute|coronary|syndrome|aha|esc|sccm|aap|kdigo|nccn|idsa|atls|acls)$/i.test(w));
  const primary = [...new Set([...mapped.slice(0, 3), ...latinTokens.slice(0, 4)])].join(' ').trim();
  if (primary.length >= 3) {
    return primary.slice(0, 180);
  }
  return (sp && sp.enDomain ? `${sp.enDomain.split(' ').slice(0, 2).join(' ')} guideline` : 'critical care nursing guideline').slice(0, 180);
}

async function runNcbiEsearch(term, key, retmax) {
  const esParams = new URLSearchParams({
    db: 'pubmed',
    retmode: 'json',
    sort: 'relevance',
    retmax: String(retmax),
    term,
    tool: 'nursing_clinical_pwa'
  });
  if (key) esParams.set('api_key', key);
  const esResp = await fetchWithTimeout(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?${esParams.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    4800
  );
  if (!esResp.ok) throw new Error('NCBI esearch ' + esResp.status);
  const esData = await esResp.json();
  return Array.isArray(esData?.esearchresult?.idlist) ? esData.esearchresult.idlist.slice(0, Number(retmax)) : [];
}

async function searchNcbiPubmed(query, ncbiKeys = [], maxResults = 4, sp = null) {
  const term = buildPubmedSearchTerm(query, sp);
  const key = Array.isArray(ncbiKeys) && ncbiKeys.length ? String(ncbiKeys[0] || '').trim() : '';
  const retmax = Math.min(Math.max(Number(maxResults) || 4, 2), 8);

  let usedTerm = term;
  let idList = await runNcbiEsearch(term, key, retmax);
  if (!idList.length) {
    const tokens = term.split(/\s+/).filter(Boolean);
    const broader = tokens.length > 2
      ? tokens.slice(0, 2).join(' ')
      : ((sp && sp.enDomain ? sp.enDomain.split(' ')[0] : 'nursing') + ' clinical guideline');
    if (broader && broader !== term) {
      usedTerm = broader;
      idList = await runNcbiEsearch(broader, key, retmax);
    }
  }
  if (!idList.length) throw new Error('NCBI empty');

  const sumParams = new URLSearchParams({
    db: 'pubmed',
    retmode: 'json',
    id: idList.join(','),
    tool: 'nursing_clinical_pwa'
  });
  if (key) sumParams.set('api_key', key);

  const sumResp = await fetchWithTimeout(
    `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?${sumParams.toString()}`,
    { method: 'GET', headers: { Accept: 'application/json' } },
    4800
  );
  if (!sumResp.ok) throw new Error('NCBI esummary ' + sumResp.status);
  const sumData = await sumResp.json();
  const resultMap = sumData?.result || {};

  const sources = [];
  for (const pmid of idList) {
    const cleanPmid = String(pmid || '').replace(/[^0-9]/g, '');
    if (!cleanPmid) continue;
    const item = resultMap[cleanPmid];
    if (!item || typeof item !== 'object') continue;
    const title = String(item.title || '').replace(/<\/?[^>]+>/g, '').trim() || `PubMed Article #${cleanPmid}`;
    const journal = String(item.fulljournalname || item.source || 'PubMed').trim();
    const pubDate = String(item.pubdate || '').trim();
    const firstAuthor = Array.isArray(item.authors) && item.authors[0]?.name ? String(item.authors[0].name).trim() : '';
    const pubTypes = Array.isArray(item.pubtype) ? item.pubtype.filter(Boolean).slice(0, 2).join(', ') : '';
    const uri = `https://pubmed.ncbi.nlm.nih.gov/${cleanPmid}/`;
    const snippetParts = [
      journal + (pubDate ? ` (${pubDate})` : ''),
      firstAuthor ? `Author: ${firstAuthor}` : '',
      pubTypes ? `[${pubTypes}]` : '',
      `PMID: ${cleanPmid}`
    ].filter(Boolean);
    sources.push({
      title: title.slice(0, 190),
      url: uri,
      link: uri,
      domain: 'pubmed.ncbi.nlm.nih.gov',
      provider: 'NCBI PubMed',
      pmid: cleanPmid,
      snippet: snippetParts.join(' · ').slice(0, 260)
    });
  }
  if (!sources.length) throw new Error('NCBI empty summaries');
  return { ok: true, sources, answer: '', provider: 'NCBI PubMed', queryUsed: term };
}

async function fastLiveSearch(query, tavilyKeys = [], exaKeys = [], maxResults = 5, serperKeys = [], parallelKeys = [], ncbiKeys = [], opts = {}) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, sources: [], answer: '', provider: '', providers: [] };

  const filter = String(opts?.providerFilter || 'all').trim().toLowerCase();
  const sp = opts?.specialtyProfile || null;
  const allow = (name) => filter === 'all' || filter === name;
  const perProvMax = Math.min(Math.max(Number(maxResults) || 4, 2), 6);
  const tasks = [];

  if (allow('parallel') && Array.isArray(parallelKeys) && parallelKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://api.parallel.ai/v1/search', {
        method: 'POST',
        headers: { 'x-api-key': parallelKeys[0], 'Content-Type': 'application/json' },
        body: JSON.stringify({
          objective: `Authoritative clinical nursing and medical evidence for: ${q.slice(0, 220)}`,
          search_queries: [q.slice(0, 200)],
          mode: 'fast',
          max_results: perProvMax
        })
      }, 5200);
      if (!r.ok) throw new Error('Parallel ' + r.status);
      const data = await r.json();
      const rawResults = Array.isArray(data.results) ? data.results : [];
      const sources = rawResults.slice(0, perProvMax).map(it => {
        const uri = String(it.url || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        const excerptText = Array.isArray(it.excerpts)
          ? it.excerpts.filter(Boolean).slice(0, 2).join(' ')
          : String(it.snippet || it.content || '');
        return {
          title: String(it.title || domain || 'منبع معتبر پزشکی').slice(0, 190),
          url: uri,
          link: uri,
          domain,
          provider: 'Parallel AI',
          snippet: excerptText.replace(/\s+/g, ' ').trim().slice(0, 280)
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      if (!sources.length) throw new Error('Parallel empty');
      return { ok: true, sources, answer: '', provider: 'Parallel AI' };
    })());
  }

  if (allow('exa') && Array.isArray(exaKeys) && exaKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'x-api-key': exaKeys[0], 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q.slice(0, 240),
          numResults: perProvMax,
          type: 'auto',
          contents: { highlights: { numSentences: 3, highlightsPerUrl: 2 } }
        })
      }, 5200);
      if (!r.ok) throw new Error('Exa ' + r.status);
      const data = await r.json();
      const sources = (Array.isArray(data.results) ? data.results : []).slice(0, perProvMax).map(it => {
        const uri = String(it.url || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        const hl = Array.isArray(it.highlights) ? it.highlights.filter(Boolean).join(' ') : String(it.text || '');
        return {
          title: String(it.title || domain || uri).slice(0, 190),
          url: uri,
          link: uri,
          domain,
          provider: 'Exa AI',
          snippet: hl.replace(/\s+/g, ' ').trim().slice(0, 280)
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      if (!sources.length) throw new Error('Exa empty');
      return { ok: true, sources, answer: '', provider: 'Exa AI' };
    })());
  }

  // NCBI PubMed E-utilities: runs whenever NCBI_API_KEY is configured, or explicitly requested via providerFilter='pubmed'
  if (allow('pubmed') && ((Array.isArray(ncbiKeys) && ncbiKeys.length) || filter === 'pubmed')) {
    tasks.push(searchNcbiPubmed(q, ncbiKeys, perProvMax, sp));
  }

  if (allow('serper') && Array.isArray(serperKeys) && serperKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'X-API-KEY': serperKeys[0], 'Content-Type': 'application/json' },
        body: JSON.stringify({
          q: q.slice(0, 240),
          num: Math.min(Math.max(Number(maxResults) || 4, 2), 8)
        })
      }, 4800);
      if (!r.ok) throw new Error('Serper ' + r.status);
      const data = await r.json();
      const organic = Array.isArray(data.organic) ? data.organic : [];
      const sources = organic.slice(0, perProvMax).map(it => {
        const uri = String(it.link || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        return {
          title: String(it.title || domain || 'منبع معتبر پزشکی').slice(0, 190),
          url: uri,
          link: uri,
          domain,
          provider: 'Serper Google',
          snippet: String(it.snippet || '').slice(0, 260)
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      const answerBox = data.answerBox
        ? String(data.answerBox.answer || data.answerBox.snippet || '').trim()
        : (data.knowledgeGraph && data.knowledgeGraph.description ? String(data.knowledgeGraph.description).trim() : '');
      if (!sources.length && !answerBox) throw new Error('Serper empty');
      return { ok: true, sources, answer: answerBox, provider: 'Serper Google' };
    })());
  }

  if (allow('tavily') && Array.isArray(tavilyKeys) && tavilyKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKeys[0],
          query: q.slice(0, 240),
          search_depth: 'basic',
          max_results: perProvMax,
          include_answer: true
        })
      }, 4800);
      if (!r.ok) throw new Error('Tavily ' + r.status);
      const data = await r.json();
      const sources = (Array.isArray(data.results) ? data.results : []).slice(0, perProvMax).map(it => {
        const uri = String(it.url || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        return {
          title: String(it.title || domain || 'منبع معتبر پزشکی').slice(0, 190),
          url: uri,
          link: uri,
          domain,
          provider: 'Tavily',
          snippet: (it.content || '').slice(0, 260)
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      if (!sources.length) throw new Error('Tavily empty');
      return { ok: true, sources, answer: data.answer || '', provider: 'Tavily' };
    })());
  }

  if (!tasks.length) return { ok: false, sources: [], answer: '', provider: '', providers: [] };

  const settled = await Promise.allSettled(tasks);
  const winners = settled
    .filter(s => s.status === 'fulfilled' && s.value && s.value.ok)
    .map(s => s.value);

  if (!winners.length) return { ok: false, sources: [], answer: '', provider: '', providers: [] };

  // Round-robin merge across all responding providers so Parallel, Exa, PubMed, Serper, Tavily all contribute
  const seenUrls = new Set();
  const merged = [];
  const totalLimit = Math.min(Math.max(Number(maxResults) || 5, 4) + 3, 10);
  let idx = 0;
  let progressed = true;
  while (merged.length < totalLimit && progressed) {
    progressed = false;
    for (const w of winners) {
      const item = w.sources && w.sources[idx];
      if (!item) continue;
      progressed = true;
      const normUrl = item.url.replace(/\/+$/, '').toLowerCase();
      if (seenUrls.has(normUrl)) continue;
      seenUrls.add(normUrl);
      merged.push(item);
      if (merged.length >= totalLimit) break;
    }
    idx++;
  }

  const providers = winners.map(w => w.provider).filter((v, i, a) => v && a.indexOf(v) === i);
  const answer = winners.map(w => w.answer).find(a => a && a.trim()) || '';
  return {
    ok: merged.length > 0 || Boolean(answer),
    sources: merged,
    answer,
    provider: providers.join(' + '),
    providers
  };
}

function formatSearchEvidenceBlock(searchOut) {
  if (!searchOut || !searchOut.ok) return '';
  const lines = [];
  if (searchOut.answer) lines.push(`خلاصه جستجوی زنده (${searchOut.provider}): ${String(searchOut.answer).slice(0, 420)}`);
  if (Array.isArray(searchOut.sources) && searchOut.sources.length) {
    searchOut.sources.slice(0, 6).forEach((s, i) => {
      const tag = s.provider ? `[${s.provider}]` : (s.domain ? `[${s.domain}]` : '');
      lines.push(`${i + 1}. ${s.title} ${tag}: ${String(s.snippet || '').slice(0, 220)}`);
    });
  }
  return lines.length ? `\n\nشواهد و مقالات زنده پزشکی (${searchOut.provider}):\n${lines.join('\n')}` : '';
}

function extractGroundingMetadata(resp) {
  const meta = resp?.candidates?.[0]?.groundingMetadata || {};
  const rawChunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
  const seen = new Set();
  const sources = [];
  for (const ch of rawChunks) {
    const uri = String(ch?.web?.uri || '').trim();
    if (!uri || !/^https?:\/\//i.test(uri) || seen.has(uri)) continue;
    seen.add(uri);
    let domain = '';
    try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
    const title = String(ch?.web?.title || domain || 'منبع معتبر پزشکی').trim().slice(0, 180);
    sources.push({ title, url: uri, domain });
    if (sources.length >= 10) break;
  }
  const rawQueries = Array.isArray(meta.webSearchQueries) ? meta.webSearchQueries : [];
  const queries = rawQueries.map(q => String(q || '').trim()).filter(Boolean).slice(0, 6);
  return { sources, queries };
}

async function callGeminiFast({ keys, model, userText, images = [], jsonMode = false, responseSchema = null, maxOutputTokens = 2200, useGoogleSearch = false, systemInstruction = '', thinkingLevel = null }) {
  if (!keys.length) throw new Error('کلید Gemini API تنظیم نشده است.');

  const rawPref = String(model || (cachedRoute && cachedRoute.model) || process.env.GEMINI_MODEL || GEMINI_FREE_MODELS[0]).trim();
  const preferred = GEMINI_FREE_MODELS.includes(rawPref) ? rawPref : GEMINI_FREE_MODELS[0];
  const baseCandidates = useGoogleSearch
    ? ['gemini-4-hydrogen', 'gemini-3.5-flash-lite']
    : [preferred, ...GEMINI_FREE_MODELS];
  const modelsToTry = baseCandidates.filter((v, i, a) => v && a.indexOf(v) === i);

  const sdkParts = [{ text: userText }];
  const restParts = [{ text: userText }];
  if (Array.isArray(images)) {
    images.slice(0, 4).forEach(im => {
      if (im && im.base64) {
        const mimeType = im.mimeType || 'image/jpeg';
        sdkParts.push({ inlineData: { mimeType, data: im.base64 } });
        restParts.push({ inline_data: { mime_type: mimeType, data: im.base64 } });
      }
    });
  }

  const effectiveThinking = thinkingLevel || (jsonMode ? ThinkingLevel.LOW : ThinkingLevel.MEDIUM);

  function buildRestPayload(gemModel, withJsonMime) {
    const cfg = {};
    if (!isGemini4Model(gemModel)) {
      cfg.temperature = jsonMode ? 0.1 : 0.2;
      cfg.maxOutputTokens = maxOutputTokens;
    }
    if (withJsonMime) cfg.responseMimeType = 'application/json';
    const payload = { contents: [{ role: 'user', parts: restParts }] };
    if (Object.keys(cfg).length) payload.generationConfig = cfg;
    if (systemInstruction) payload.systemInstruction = { parts: [{ text: systemInstruction }] };
    if (useGoogleSearch && !withJsonMime) payload.tools = [{ googleSearch: {} }];
    return payload;
  }

  let lastErr = '';
  const searchPasses = useGoogleSearch ? [true, false] : [false];

  for (const apiKey of keys) {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' }
      }
    });

    let keyInvalid = false;
    for (const withSearchPass of searchPasses) {
      if (keyInvalid) break;
      for (const gemModel of modelsToTry) {
        const probeKey = `${gemModel}:${withSearchPass ? 's' : 'n'}`;
        if (isModelRecentlyFailed(probeKey)) continue;
        const buildConfig = (withJsonMime, withSearch, signal) => {
          const cfg = { abortSignal: signal };
          if (systemInstruction) cfg.systemInstruction = systemInstruction;
          if (isGemini4Model(gemModel)) {
            cfg.thinkingConfig = { thinkingLevel: effectiveThinking };
          } else {
            cfg.temperature = jsonMode ? 0.1 : 0.2;
            cfg.maxOutputTokens = maxOutputTokens;
          }
          if (withJsonMime) {
            cfg.responseMimeType = 'application/json';
            if (responseSchema) cfg.responseSchema = responseSchema;
          }
          if (withSearch && !withJsonMime) cfg.tools = [{ googleSearch: {} }];
          return cfg;
        };

        const callSdkWithTimeout = async (withJsonMime, withSearch) => {
          const ctrl = new AbortController();
          const timeoutMs = (withSearch || effectiveThinking === ThinkingLevel.HIGH) ? 38000 : 28000;
          const timer = setTimeout(() => ctrl.abort(), timeoutMs);
          try {
            return await ai.models.generateContent({
              model: gemModel,
              contents: { parts: sdkParts },
              config: buildConfig(withJsonMime, withSearch, ctrl.signal)
            });
          } finally {
            clearTimeout(timer);
          }
        };

        try {
          let resp;
          try {
            resp = await callSdkWithTimeout(jsonMode, withSearchPass);
          } catch (firstErr) {
            const st = firstErr?.status || firstErr?.statusCode;
            if (jsonMode && Number(st) === 400) {
              resp = await callSdkWithTimeout(false, withSearchPass);
            } else {
              throw firstErr;
            }
          }

          const text = (resp && typeof resp.text === 'string') ? resp.text.trim() : '';
          if (text) {
            const grounding = withSearchPass ? extractGroundingMetadata(resp) : { sources: [], queries: [] };
            cachedRoute = { host: 'AIStudio', model: gemModel };
            return {
              text,
              model: gemModel,
              provider: `Gemini (${gemModel})` + (grounding.sources.length ? ' + Google Search' : ''),
              groundingSources: grounding.sources,
              groundingQueries: grounding.queries
            };
          }
          lastErr = 'پاسخ خالی از Gemini';
          continue;
        } catch (e) {
          const st = e?.status || e?.statusCode || '';
          const msg = String(e?.message || e || '').slice(0, 160);
          lastErr = `AIStudio/${gemModel}${st ? ' HTTP ' + st : ''}: ${msg}`;
          if ([400, 403, 404].includes(Number(st)) || /not found|no longer available|not supported|PERMISSION_DENIED/i.test(msg)) {
            markModelFailed(probeKey);
          }
          if (Number(st) === 401 || /API_KEY_INVALID/i.test(msg)) {
            keyInvalid = true;
            break;
          }
          continue;
        }
      }
    }

    // Vertex fallback only if AI Studio failed and key is an AQ.* key
    if (!apiKey.startsWith('AQ.')) continue;

    const vertexUrl = (m) => `https://aiplatform.googleapis.com/v1/publishers/google/models/${encodeURIComponent(m)}:generateContent?key=${encodeURIComponent(apiKey)}`;
    for (const gemModel of modelsToTry) {
      const url = vertexUrl(gemModel);
      try {
        let r = await fetchWithTimeout(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' },
          body: JSON.stringify(buildRestPayload(gemModel, jsonMode))
        }, 18000);

        if (!r.ok && r.status === 400 && jsonMode) {
          r = await fetchWithTimeout(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build' },
            body: JSON.stringify(buildRestPayload(gemModel, false))
          }, 18000);
        }

        if (r.ok) {
          const data = await r.json();
          const text = data?.candidates?.[0]?.content?.parts?.map(p => p.text).filter(Boolean).join('\n') || '';
          if (text) {
            cachedRoute = { host: 'Vertex', model: gemModel };
            return { text: text.trim(), provider: `Gemini (${gemModel})` };
          }
          lastErr = 'پاسخ خالی از Gemini';
          continue;
        }

        const body = await r.text().catch(() => '');
        lastErr = `Vertex/${gemModel} HTTP ${r.status}: ${body.slice(0, 140)}`;
        if ([404, 429, 503].includes(r.status)) continue;
        break;
      } catch (e) {
        lastErr = `Vertex/${gemModel}: ${e.name === 'AbortError' ? 'Timeout' : e.message}`;
        continue;
      }
    }
  }
  throw new Error(lastErr || 'اتصال به Gemini ناموفق بود.');
}

function getHealthPayload() {
  return {
    ok: true,
    status: 'running',
    version: 'v50',
    geminiConfigured: getGeminiKeys().length > 0,
    tavilyConfigured: getTavilyKeys().length > 0,
    exaConfigured: getExaKeys().length > 0,
    serperConfigured: getSerperKeys().length > 0,
    parallelConfigured: getParallelKeys().length > 0,
    ncbiConfigured: getNcbiKeys().length > 0,
    model: (cachedRoute && cachedRoute.model) || process.env.GEMINI_MODEL || GEMINI_FREE_MODELS[0],
    features: [
      'extract-fields', 'followup-chat', 'voice-to-chart', 'clinical-generate',
      'serial-ecg', 'ccu-command-center', 'drug-safety-shield', 'qr-handover',
      'gemini-chatbot', 'gemini-live-voice', 'fluent-motion', 'bento-home-redesign',
      'threejs-3d-heart-v2', 'google-search-grounding', 'serper-live-search',
      'parallel-ai-search', 'exa-neural-search', 'ncbi-pubmed-search',
      'firebase-cloud-sync', 'accreditation-simulator', 'code99-acls', 'smart-ccu-pump',
      'ccu-3d-twin-30beds', 'lung-3d-ventilator', 'multi-specialty-hub',
      'specialty-3d-studios-12', 'specialty-aware-ai', 'shift-planner-ai', 'shift-planner-collab'
    ]
  };
}

// Explicit allow-list of public PWA frontend files (never expose server.js, package.json, tests, or secrets)
const PUBLIC_FILES = {
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-cache' },
  '/hospital-error-reporter.html': { file: 'hospital-error-reporter.html', type: 'text/html; charset=utf-8', cache: 'no-cache' },
  '/shift-planner.html': { file: 'shift-planner.html', type: 'text/html; charset=utf-8', cache: 'no-cache' },
  '/manifest.json': { file: 'manifest.json', type: 'application/manifest+json; charset=utf-8', cache: 'no-cache' },
  '/firebase-applet-config.json': { file: 'firebase-applet-config.json', type: 'application/json; charset=utf-8', cache: 'no-cache' },
  '/sw.js': { file: 'sw.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache, max-age=0', swScope: '/' },
  '/lib/clinical-core.js': { file: path.join('lib', 'clinical-core.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v39-upgrade.js': { file: path.join('lib', 'v39-upgrade.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v39-styles.css': { file: path.join('lib', 'v39-styles.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v40-upgrade.js': { file: path.join('lib', 'v40-upgrade.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v40-fluent.css': { file: path.join('lib', 'v40-fluent.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v41-bento-redesign.js': { file: path.join('lib', 'v41-bento-redesign.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v41-bento-redesign.css': { file: path.join('lib', 'v41-bento-redesign.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-ecg-engine.js': { file: path.join('lib', 'v42-ecg-engine.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-three-heart.js': { file: path.join('lib', 'v42-three-heart.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-search-grounding.js': { file: path.join('lib', 'v42-search-grounding.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-styles.css': { file: path.join('lib', 'v42-styles.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-firebase-cloud.js': { file: path.join('lib', 'v42-firebase-cloud.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v42-firebase-cloud.css': { file: path.join('lib', 'v42-firebase-cloud.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v52-pro-billing.js': { file: path.join('lib', 'v52-pro-billing.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v52-pro-billing.css': { file: path.join('lib', 'v52-pro-billing.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v44-accreditation-data.js': { file: path.join('lib', 'v44-accreditation-data.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v44-accreditation.js': { file: path.join('lib', 'v44-accreditation.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v44-accreditation.css': { file: path.join('lib', 'v44-accreditation.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v45-styles.css': { file: path.join('lib', 'v45-styles.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v45-three-core.js': { file: path.join('lib', 'v45-three-core.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v45-code99-pump.js': { file: path.join('lib', 'v45-code99-pump.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v45-3d-labs.js': { file: path.join('lib', 'v45-3d-labs.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v46-specialties-styles.css': { file: path.join('lib', 'v46-specialties-styles.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v46-specialties-config.js': { file: path.join('lib', 'v46-specialties-config.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v46-workspaces.js': { file: path.join('lib', 'v46-workspaces.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v47-extended-workspaces.js': { file: path.join('lib', 'v47-extended-workspaces.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v48-specialty-3d-styles.css': { file: path.join('lib', 'v48-specialty-3d-styles.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v48-specialty-3d-models.js': { file: path.join('lib', 'v48-specialty-3d-models.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v48-specialty-3d-studio.js': { file: path.join('lib', 'v48-specialty-3d-studio.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/v53-iv-cannulation-game.css': { file: path.join('lib', 'v53-iv-cannulation-game.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/v53-iv-cannulation-game.js': { file: path.join('lib', 'v53-iv-cannulation-game.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/lib/shift-v59-studio.css': { file: path.join('lib', 'shift-v59-studio.css'), type: 'text/css; charset=utf-8', cache: 'no-cache' },
  '/lib/shift-v59-studio.js': { file: path.join('lib', 'shift-v59-studio.js'), type: 'application/javascript; charset=utf-8', cache: 'no-cache' },
  '/vendor/three/three.module.js': { file: path.join('vendor', 'three', 'three.module.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/three.core.js': { file: path.join('vendor', 'three', 'three.core.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/OrbitControls.js': { file: path.join('vendor', 'three', 'OrbitControls.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/RoomEnvironment.js': { file: path.join('vendor', 'three', 'RoomEnvironment.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/GLTFLoader.js': { file: path.join('vendor', 'three', 'GLTFLoader.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/BufferGeometryUtils.js': { file: path.join('vendor', 'three', 'BufferGeometryUtils.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/SkeletonUtils.js': { file: path.join('vendor', 'three', 'SkeletonUtils.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/models/arm_posterior_dorsal.glb': { file: path.join('public', 'models', 'arm_posterior_dorsal.glb'), type: 'model/gltf-binary', cache: 'no-cache' },
  '/models/arm_anterior_palmar.glb': { file: path.join('public', 'models', 'arm_anterior_palmar.glb'), type: 'model/gltf-binary', cache: 'no-cache' },
  '/public/models/arm_posterior_dorsal.glb': { file: path.join('public', 'models', 'arm_posterior_dorsal.glb'), type: 'model/gltf-binary', cache: 'no-cache' },
  '/public/models/arm_anterior_palmar.glb': { file: path.join('public', 'models', 'arm_anterior_palmar.glb'), type: 'model/gltf-binary', cache: 'no-cache' },
  '/vendor/firebase/firebase-app.js': { file: path.join('vendor', 'firebase', 'firebase-app.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/firebase/firebase-auth.js': { file: path.join('vendor', 'firebase', 'firebase-auth.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/firebase/firebase-firestore.js': { file: path.join('vendor', 'firebase', 'firebase-firestore.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/icon-192.png': { file: 'icon-192.png', type: 'image/png', cache: 'public, max-age=86400' },
  '/icon-512.png': { file: 'icon-512.png', type: 'image/png', cache: 'public, max-age=86400' },
  '/icon-maskable-512.png': { file: 'icon-maskable-512.png', type: 'image/png', cache: 'public, max-age=86400' },
  '/.well-known/assetlinks.json': { file: path.join('.well-known', 'assetlinks.json'), type: 'application/json; charset=utf-8', cache: 'no-cache' }
};

Object.entries(PUBLIC_FILES).forEach(([routePath, meta]) => {
  app.get(routePath, (req, res) => {
    res.setHeader('Content-Type', meta.type);
    res.setHeader('Cache-Control', meta.cache);
    if (meta.swScope) {
      res.setHeader('Service-Worker-Allowed', meta.swScope);
    }
    res.sendFile(path.join(__dirname, meta.file));
  });
});

app.get('/health', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(getHealthPayload());
});

app.get('/', (req, res) => {
  if (req.query.format !== 'json' && req.accepts(['html', 'json']) === 'html') {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(__dirname, 'index.html'));
  }
  res.setHeader('Cache-Control', 'no-store');
  return res.json(getHealthPayload());
});

app.post('/webhook/medical-search', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      query = '',
      specialtyId = 'cardio',
      providerFilter = 'all',
      clientTavilyKey = '',
      clientExaKey = '',
      clientSerperKey = '',
      clientParallelKey = '',
      clientNcbiKey = '',
      num = 5
    } = req.body || {};
    const q = String(query || '').trim();
    if (!q) return res.status(400).json({ error: 'متن جستجو خالی است.' });
    if (q.length > 1000) return res.status(400).json({ error: 'طول عبارت جستجو بیش از حد مجاز است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const out = await fastLiveSearch(
      `${q} ${sp.searchHint}`,
      getTavilyKeys(clientTavilyKey),
      getExaKeys(clientExaKey),
      Math.min(Number(num) || 5, 8),
      getSerperKeys(clientSerperKey),
      getParallelKeys(clientParallelKey),
      getNcbiKeys(clientNcbiKey),
      { providerFilter, specialtyProfile: sp }
    );
    if (out.ok) return res.json(out);
    return res.status(502).json({ error: 'پاسخی از Parallel، Exa، NCBI PubMed، Serper یا Tavily دریافت نشد. کلید جستجو را بررسی کنید.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطا در جستجوی پزشکی' });
  }
});

app.post('/api/medical/pubmed', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const { query = '', specialtyId = 'cardio', clientNcbiKey = '', num = 6 } = req.body || {};
    const q = String(query || '').trim();
    if (!q) return res.status(400).json({ error: 'عبارت جستجوی PubMed خالی است.' });
    if (q.length > 600) return res.status(400).json({ error: 'طول عبارت جستجو بیش از حد مجاز است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const out = await searchNcbiPubmed(q, getNcbiKeys(clientNcbiKey), Math.min(Number(num) || 6, 8), sp);
    return res.json(out);
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در جستجوی مقالات NCBI PubMed' });
  }
});

app.post(['/webhook/clinical-interpret', '/'], async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });

    const {
      modalityLabel = '', prompt = '', text = '', context = '',
      specialtyId = 'cardio', specialtyContext = '',
      images = [], useLiveSearch = false, model: clientModel = '',
      clientGeminiKeys = [], clientTavilyKey = '', clientExaKey = '',
      clientSerperKey = '', clientParallelKey = '', clientNcbiKey = ''
    } = req.body || {};

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const rawEnvSearch = String(process.env.LIVE_SEARCH ?? '').trim().toLowerCase();
    const doSearch = ['false', '0', 'no', 'off'].includes(rawEnvSearch)
      ? false
      : (Boolean(useLiveSearch) || ['true', '1', 'yes', 'on'].includes(rawEnvSearch));

    const serperKeys = getSerperKeys(clientSerperKey);
    const tavilyKeys = getTavilyKeys(clientTavilyKey);
    const exaKeys = getExaKeys(clientExaKey);
    const parallelKeys = getParallelKeys(clientParallelKey);
    const ncbiKeys = getNcbiKeys(clientNcbiKey);
    const hasExtSearch = parallelKeys.length > 0 || exaKeys.length > 0 || ncbiKeys.length > 0 || serperKeys.length > 0 || tavilyKeys.length > 0;

    // Pre-fetch multi-provider live medical evidence (Parallel + Exa + NCBI PubMed + Serper + Tavily)
    let extSearchOut = null;
    if (doSearch && hasExtSearch) {
      const seed = (text || context || modalityLabel || '').replace(/\s+/g, ' ').trim().slice(0, 150);
      if (seed) {
        extSearchOut = await fastLiveSearch(
          `${seed} ${sp.searchHint}`,
          tavilyKeys, exaKeys, 5, serperKeys, parallelKeys, ncbiKeys,
          { specialtyProfile: sp }
        );
      }
    }

    const specHeader = buildSpecialtyContextBlock(specialtyId, specialtyContext);
    const systemInstruction = `تو متخصص تفسیر پاراکلینیک، تصویربرداری و پرستار بالینی ارشد در بخش «${sp.nameFa}» هستی (حوزه تمرکز: ${sp.focusFa}؛ گایدلاین‌های مرجع: ${sp.guidelines}). پاسخ را به فارسی دقیق، عمیق، بالینی و ساختاریافته ارائه بده و فقط بر اساس بخش فعال و داده‌های بیمار تحلیل کن.`;

    const userText = [
      prompt,
      specHeader,
      context ? `زمینه بیمار: ${context}` : '',
      text ? `متن/ریپورت ارسالی:\n${text}` : 'تصاویر پیوست را با دقت بررسی و تفسیر کن.',
      formatSearchEvidenceBlock(extSearchOut),
      doSearch ? `در صورت نیاز به شواهد به‌روز، به آخرین گایدلاین‌های ${sp.guidelines} و مقالات PubMed استناد کن.` : ''
    ].filter(Boolean).join('\n\n');

    const aiOut = await callGeminiFast({
      keys: geminiKeys,
      model: clientModel,
      userText,
      images,
      systemInstruction,
      useGoogleSearch: doSearch && !(extSearchOut && extSearchOut.ok),
      thinkingLevel: ThinkingLevel.MEDIUM
    });

    let finalSources = Array.isArray(aiOut.groundingSources) ? aiOut.groundingSources : [];
    let finalQueries = Array.isArray(aiOut.groundingQueries) ? aiOut.groundingQueries : [];
    let extraVia = '';
    if (extSearchOut && extSearchOut.ok && extSearchOut.sources.length) {
      finalSources = finalSources.length ? finalSources.concat(extSearchOut.sources).slice(0, 10) : extSearchOut.sources;
      extraVia = ` + ${extSearchOut.provider}`;
    }

    return res.json({
      ok: true,
      result: aiOut.text,
      via: aiOut.provider + extraVia,
      sources: finalSources,
      queries: finalQueries
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در ارتباط با سرور هوش مصنوعی' });
  }
});

// V37-1: استخراج ساختاریافته JSON از عکس (آزمایش/ABG، اکو/رادیولوژی، مانیتور، اردر پزشک، مقایسه ۲ نوار قلب)
app.post('/webhook/extract-fields', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      mode = 'lab_abg', images = [], text = '', context = '',
      specialtyId = 'cardio', specialtyContext = '',
      model = '', clientGeminiKeys = []
    } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const prompts = {
      lab_abg: `تو دستیار استخراج دقیق آزمایشگاه و ABG برای پرستار بخش «${sp.nameFa}» هستی. از روی تصویر یا متن، فقط مقادیر واقعی دیده‌شده را استخراج کن (هر فیلد ناموجود را null بگذار، حدس نزن!).
خروجی را دقیقاً به‌صورت JSON معتبر با ساختار زیر برگردان:
{
  "fields": {
    "ph": null, "pco2": null, "po2": null, "hco3": null, "be": null, "sao2": null,
    "na": null, "k": null, "ca": null, "mg": null, "alb": null, "bs": null,
    "bun": null, "cr": null, "hb": null, "hct": null, "wbc": null, "plt": null,
    "inr": null, "pt": null, "ptt": null, "trop": null, "ckmb": null, "bnp": null,
    "ddimer": null, "crp": null, "ast": null, "alt": null
  },
  "abgInterpretationFa": "تفسیر کوتاه ABG به فارسی در صورت وجود مقادیر گازی، وگرنه رشته خالی",
  "panicFlags": ["لیست مقادیر بحرانی به فارسی"],
  "summaryFa": "خلاصه بالینی کوتاه و پرستاری به فارسی"
}`,
      radiology_echo: `تو دستیار استخراج گزارش رادیولوژی، اکوکاردیوگرافی و تصویربرداری برای بخش «${sp.nameFa}» هستی. از تصویر یا متن ریپورت، اطلاعات را دقیقاً به‌صورت JSON زیر استخراج کن:
{
  "modality": "Echo / CXR / CT / MRI / Angio / Sono",
  "reportTextEn": "متن تمیز انگلیسی ریپورت",
  "lvef": null,
  "stenosisSummary": "خلاصه تنگی عروق در آنژیوگرافی یا null",
  "checklistTags": ["از بین: Cardiomegaly, Pleural Effusion, Pulmonary Edema, Consolidation, Pneumothorax, RWMA, LVH, MR, TR, AS, Pericardial Effusion, Reduced EF, Normal"],
  "criticalAlert": false,
  "keyFindingsFa": ["یافته ۱ به فارسی", "یافته ۲ به فارسی"],
  "nursingActionsFa": ["اقدام پرستاری ۱", "اقدام پرستاری ۲"],
  "summaryFa": "خلاصه فارسی آماده درج در برگ گزارش پرستاری"
}`,
      vitals_monitor: `از روی تصویر صفحه مانیتور علائم حیاتی بیمار در بخش «${sp.nameFa}»، مقادیر عددی را بخوان و دقیقاً JSON زیر را برگردان (مقادیر نامشخص null):
{
  "bp_sys": null, "bp_dia": null, "hr": null, "rr": null, "spo2": null, "temp": null,
  "rhythm": "ریتم مشاهده‌شده مثلاً NSR یا AFib یا null",
  "notesFa": "نکته کوتاه هشدار یا وضعیت پایداری به فارسی"
}`,
      order_kardex: `تو رمزگشای اردر دست‌نویس پزشک و کاردکس بخش «${sp.nameFa}» هستی. داروها و دستورات را بخوان؛ هر موردی که دست‌خطش ناخوانا یا مشکوک به خطای دوز است حتماً needsDoubleCheck را true بگذار. خروجی فقط JSON:
{
  "orders": [
    { "drugLine": "Amp Pantozol 40mg IV BD", "time": "", "category": "drug|lab|imaging|diet|care", "needsDoubleCheck": false, "noteFa": "توضیح کوتاه یا علت دبل‌چک" }
  ],
  "summaryFa": "خلاصه کلی اردر به فارسی"
}`,
      serial_ecg: `دو نوار قلب (تصویر ۱: نوار قبلی/بدو ورود، تصویر ۲: نوار جدید/حین درد) را با هم مقایسه کن و تغییرات دینامیک را دقیقاً در قالب JSON زیر برگردان:
{
  "ecg1SummaryFa": "خلاصه ریتم، HR و ST-T نوار اول",
  "ecg2SummaryFa": "خلاصه ریتم، HR و ST-T نوار دوم",
  "dynamicChangesFa": ["تغییر دینامیک ۱", "تغییر دینامیک ۲"],
  "urgency": "normal|warn|critical",
  "recommendationFa": "اقدام پرستاری و فوریت اطلاع به پزشک به فارسی",
  "chartLineFa": "یک جمله رسمی پیوسته آماده درج در برگ گزارش پرستاری"
}`
    };

    const sys = prompts[mode] || prompts.lab_abg;
    const specBlock = buildSpecialtyContextBlock(specialtyId, specialtyContext);
    const userText = [sys, specBlock, context ? `زمینه بیمار: ${context}` : '', text ? `متن ورودی:\n${text}` : ''].filter(Boolean).join('\n\n');
    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images, jsonMode: true, maxOutputTokens: 2000, thinkingLevel: ThinkingLevel.LOW });
    const parsed = parseLooseJSON(aiOut.text);
    return res.json({ ok: true, mode, data: parsed, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در استخراج خودکار فیلدها' });
  }
});

// V37-2: چت پیگیری روی همان مدرک تفسیرشده
app.post('/webhook/followup-chat', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      originalResult = '', originalContext = '', history = [], question = '',
      specialtyId = 'cardio', specialtyContext = '',
      images = [], model = '', useLiveSearch = true,
      clientGeminiKeys = [], clientTavilyKey = '', clientExaKey = '',
      clientSerperKey = '', clientParallelKey = '', clientNcbiKey = ''
    } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });
    if (!String(question || '').trim()) return res.status(400).json({ error: 'متن سؤال خالی است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const histText = (Array.isArray(history) ? history.slice(-6) : [])
      .map(m => `${m.role === 'user' ? 'پرستار' : 'دستیار'}: ${m.text}`).join('\n');

    const parallelKeys = getParallelKeys(clientParallelKey);
    const exaKeys = getExaKeys(clientExaKey);
    const ncbiKeys = getNcbiKeys(clientNcbiKey);
    const serperKeys = getSerperKeys(clientSerperKey);
    const tavilyKeys = getTavilyKeys(clientTavilyKey);
    let extSearchOut = null;
    if (useLiveSearch && (parallelKeys.length || exaKeys.length || ncbiKeys.length || serperKeys.length || tavilyKeys.length)) {
      extSearchOut = await fastLiveSearch(
        `${String(question).slice(0, 140)} ${sp.searchHint}`,
        tavilyKeys, exaKeys, 4, serperKeys, parallelKeys, ncbiKeys,
        { specialtyProfile: sp }
      );
    }

    const userText = [
      `تو دستیار بالینی تخصصی پرستاری بخش «${sp.nameFa}» هستی (گایدلاین‌های مرجع: ${sp.guidelines}). دقیق، علمی، عملی و به فارسی پاسخ بده.`,
      buildSpecialtyContextBlock(specialtyId, specialtyContext),
      originalContext ? `زمینه بیمار: ${originalContext}` : '',
      originalResult ? `تفسیر قبلی مدرک:\n${String(originalResult).slice(0, 2200)}` : '',
      histText ? `گفت‌وگوی قبلی:\n${histText}` : '',
      formatSearchEvidenceBlock(extSearchOut),
      `سؤال جدید پرستار: ${question}`
    ].filter(Boolean).join('\n\n');

    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images, maxOutputTokens: 1600, thinkingLevel: ThinkingLevel.MEDIUM });
    return res.json({
      ok: true,
      answer: aiOut.text,
      sources: extSearchOut && extSearchOut.ok ? extSearchOut.sources : [],
      via: aiOut.provider + (extSearchOut && extSearchOut.ok ? ` + ${extSearchOut.provider}` : '')
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در چت پیگیری' });
  }
});

// V37-3: تبدیل ویس محاوره‌ای فارسی به گزارش رسمی پرونده + ستون دارو
app.post('/webhook/voice-to-chart', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      transcript = '', stage = 'dur', context = '',
      specialtyId = 'cardio', specialtyContext = '',
      model = '', clientGeminiKeys = []
    } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });
    if (!String(transcript || '').trim()) return res.status(400).json({ error: 'متن گفتار خالی است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const userText = `تو پرستار ارشد بخش «${sp.nameFa}» در ایران هستی. گفتار محاوره‌ای زیر را به نثر رسمی، پیوسته (بدون بولت)، دقیق و استاندارد «برگ گزارش پرستار ایران» تبدیل کن و داروها/اقدامات ذکرشده را جداگانه استخراج کن. خروجی فقط JSON:
{
  "formalChartFa": "متن رسمی و پیوسته پرستاری آماده درج در پرونده",
  "procedures": [ { "time": "HH:MM یا خالی", "text": "نام دارو/اقدام استاندارد" } ],
  "vitals": { "bp": null, "hr": null, "rr": null, "spo2": null, "temp": null },
  "painNrs": null
}

${buildSpecialtyContextBlock(specialtyId, specialtyContext)}
مرحله گزارش: ${stage}
زمینه پرونده: ${context || 'ندارد'}
متن گفتار پرستار:
${transcript}`;

    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images: [], jsonMode: true, maxOutputTokens: 1400, thinkingLevel: ThinkingLevel.LOW });
    const parsed = parseLooseJSON(aiOut.text);
    return res.json({ ok: true, data: parsed, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در تبدیل ویس به گزارش' });
  }
});

// V44: شبیه‌ساز مصاحبه هوشمند ارزیاب اعتباربخشی (ویرایش ۵ وزارت بهداشت — منطبق بر ۱۳ بخش تخصصی)
app.post('/api/accreditation/roleplay', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ ok: false, error: 'احراز هویت معتبر لازم است.' });
    const {
      action = 'start',
      level = 'national',
      axisTitle = 'ایمنی بیمار و اهداف IPSG',
      scenario = '',
      nurseAnswer = '',
      specialtyId = 'cardio',
      specialtyContext = '',
      clientGeminiKeys = []
    } = req.body || {};

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) {
      return res.status(503).json({
        ok: false,
        error: 'کلید Gemini API روی سرور تنظیم نشده است. می‌توانید از بانک آزمون آفلاین استفاده کنید.'
      });
    }

    const sp = getSpecialtyProfile(specialtyId);
    const levelFa = level === 'internal'
      ? 'ارزیابی درون‌بیمارستانی (سوپروایزر و کمیته بهبود کیفیت)'
      : (level === 'provincial'
        ? 'ارزیابی استانی (بازرس دانشگاه علوم پزشکی)'
        : 'ارزیابی کشوری (ویرایش پنجم سنجه‌های اعتباربخشی وزارت بهداشت)');

    const sysInstruction = [
      `تو ارزیاب رسمی و دقیق اعتباربخشی بیمارستانی ایران (ویرایش پنجم وزارت بهداشت) متخصص بخش «${sp.nameFa}» هستی.`,
      `حوزه بالینی این بخش: ${sp.focusFa}.`,
      'تمام پاسخ‌ها باید به فارسی رسمی، بالینی، دقیق و منطبق بر استانداردهای وزارت بهداشت و اهداف شش‌گانه IPSG باشد.',
      'از بیان مطالب عمومی بی‌ربط پرهیز کن و دقیقاً روی شواهد عینی، مستندسازی پرونده، داروهای پرخطر و ایمنی بیمار همین بخش تمرکز کن.'
    ].join(' ');

    if (action === 'start') {
      const startSchema = {
        type: Type.OBJECT,
        properties: {
          inspectorPersona: { type: Type.STRING },
          standardRef: { type: Type.STRING },
          scenario: { type: Type.STRING }
        },
        required: ['inspectorPersona', 'standardRef', 'scenario']
      };

      const userText = `یک سناریوی واقعی و چالش‌برانگیز مصاحبه بالینی کنار تخت یا ایستگاه پرستاری بخش «${sp.nameFa}» طرح کن.
${buildSpecialtyContextBlock(specialtyId, specialtyContext)}
سطح ارزیابی: ${levelFa}
محور انتخاب‌شده: ${String(axisTitle || '').slice(0, 140)}
سناریو باید ۲ تا ۳ جمله کوتاه، مشخص و عملی باشد و از پرستار یک پاسخ دقیق بالینی و مستند بخواهد.`;

      const aiOut = await callGeminiFast({
        keys: geminiKeys,
        userText,
        systemInstruction: sysInstruction,
        jsonMode: true,
        responseSchema: startSchema,
        maxOutputTokens: 800,
        thinkingLevel: ThinkingLevel.LOW
      });
      const parsed = parseLooseJSON(aiOut.text);
      return res.json({
        ok: true,
        via: aiOut.provider,
        data: {
          inspectorPersona: String(parsed.inspectorPersona || levelFa).slice(0, 140),
          standardRef: String(parsed.standardRef || `اعتباربخشی ویرایش ۵ — ${sp.nameFa}`).slice(0, 140),
          scenario: String(parsed.scenario || '').slice(0, 1200)
        }
      });
    }

    const cleanAnswer = String(nurseAnswer || '').trim().slice(0, 2000);
    if (cleanAnswer.length < 3) {
      return res.status(400).json({ ok: false, error: 'پاسخ پرستار برای ارزیابی خیلی کوتاه است.' });
    }

    const evalSchema = {
      type: Type.OBJECT,
      properties: {
        score: { type: Type.INTEGER },
        verdict: { type: Type.STRING },
        strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
        missingPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
        goldenAnswer: { type: Type.STRING },
        followUpQuestion: { type: Type.STRING }
      },
      required: ['score', 'verdict', 'strengths', 'missingPoints', 'goldenAnswer', 'followUpQuestion']
    };

    const evalPrompt = `پاسخ پرستار بخش قلب را بر اساس سنجه اعتباربخشی ارزیابی کن و نمره ۰ تا ۱۰۰ بده.
سطح ارزیابی: ${levelFa}
محور: ${String(axisTitle || '').slice(0, 140)}
سناریو و سؤال ارزیاب:
${String(scenario || '').slice(0, 1000)}

پاسخ پرستار:
${cleanAnswer}

در خروجی JSON:
- score: عدد صحیح بین 0 تا 100
- verdict: یک عنوان کوتاه فارسی (مثلاً «منطبق و مسلط»، «نیازمند تکمیل جزئی»، یا «عدم انطباق مهم»)
- strengths: حداکثر ۳ مورد از نکات درست پاسخ پرستار
- missingPoints: حداکثر ۳ مورد کلیدی که پرستار فراموش کرده یا باید اصلاح کند
- goldenAnswer: پاسخ طلایی، مختصر و رسمی آماده بیان در حضور ارزیاب (۲ تا ۴ جمله)
- followUpQuestion: یک سؤال پیگیری کوتاه بعدی از همین پرونده یا محور برای ادامه مصاحبه`;

    const aiOut = await callGeminiFast({
      keys: geminiKeys,
      userText: evalPrompt,
      systemInstruction: sysInstruction,
      jsonMode: true,
      responseSchema: evalSchema,
      maxOutputTokens: 1200
    });
    const parsed = parseLooseJSON(aiOut.text);
    const numScore = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 0)));

    return res.json({
      ok: true,
      via: aiOut.provider,
      data: {
        score: numScore,
        verdict: String(parsed.verdict || (numScore >= 75 ? 'منطبق' : 'نیازمند اصلاح')).slice(0, 120),
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 4).map(s => String(s).slice(0, 260)) : [],
        missingPoints: Array.isArray(parsed.missingPoints) ? parsed.missingPoints.slice(0, 4).map(s => String(s).slice(0, 260)) : [],
        goldenAnswer: String(parsed.goldenAnswer || '').slice(0, 1200),
        followUpQuestion: String(parsed.followUpQuestion || '').slice(0, 600)
      }
    });
  } catch (err) {
    return res.status(502).json({
      ok: false,
      error: (err && err.message) ? err.message : 'خطا در ارتباط با ارزیاب هوشمند Gemini AI'
    });
  }
});

// V37-4: تولید کارت آموزش ترخیص، خلاصه مدیریتی شیفت، بررسی عمیق تداخل دارویی و SBAR
app.post('/webhook/clinical-generate', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      task = '', data = {}, specialtyId = 'cardio', specialtyContext = '',
      model = '', clientGeminiKeys = [],
      clientTavilyKey = '', clientExaKey = '', clientSerperKey = '',
      clientParallelKey = '', clientNcbiKey = ''
    } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const taskPrompts = {
      discharge_card: `بر اساس اطلاعات زیر، یک «کارت آموزش ترخیص» فارسی، ساده، صمیمی، خوانا و ساختاریافته برای بیمار بخش «${sp.nameFa}» و همراهش بنویس شامل: ۱) نحوه مصرف و هشدارهای داروها ۲) رژیم غذایی و فعالیت مجاز ۳) علائم هشدار مراجعه فوری به اورژانس ۴) مراقبت اختصاصی در منزل و پیگیری بعدی.`,
      ward_briefing: `بر اساس گزارش‌های شیفت زیر در بخش «${sp.nameFa}»، یک «خلاصه مدیریتی ۳۰ ثانیه‌ای» برای تحویل کل بخش یا ارائه به سوپروایزر به فارسی بنویس: تعداد کل/ترخیص، بیماران پرخطر، NPOها، موارد نیازمند پیگیری فوری در شیفت بعد و چالش‌ها.`,
      drug_interaction: `لیست داروهای زیر مربوط به بیمار بخش «${sp.nameFa}» است. به فارسی، دقیق و بالینی موارد زیر را چک کن: ۱) ناسازگاری تزریق هم‌زمان از یک لاین (Y-Site) ۲) تداخلات خطرناک (خونریزی، QTc، الکترولیت‌ها، کلیوی/کبدی، افت فشار) ۳) نکات پایش پرستاری.`,
      sbar_polish: `اطلاعات زیر را به یک پیام تماس تلفنی کوتاه، حرفه‌ای و استاندارد SBAR به فارسی برای پزشک کشیک بخش «${sp.nameFa}» تبدیل کن.`
    };

    // Enrich drug_interaction checks with live Parallel / Exa / NCBI PubMed evidence when configured
    let extSearchOut = null;
    if (task === 'drug_interaction') {
      const parallelKeys = getParallelKeys(clientParallelKey);
      const exaKeys = getExaKeys(clientExaKey);
      const ncbiKeys = getNcbiKeys(clientNcbiKey);
      const serperKeys = getSerperKeys(clientSerperKey);
      const tavilyKeys = getTavilyKeys(clientTavilyKey);
      if (parallelKeys.length || exaKeys.length || ncbiKeys.length || serperKeys.length || tavilyKeys.length) {
        const drugSeed = Array.isArray(data?.drugs)
          ? data.drugs.join(' ')
          : String(data?.drugs || data?.meds || data?.text || '').slice(0, 140);
        if (drugSeed.trim()) {
          extSearchOut = await fastLiveSearch(
            `${drugSeed.trim()} drug interaction Y-site compatibility ${sp.searchHint}`,
            tavilyKeys, exaKeys, 4, serperKeys, parallelKeys, ncbiKeys,
            { specialtyProfile: sp }
          );
        }
      }
    }

    const userText = `${taskPrompts[task] || taskPrompts.sbar_polish}\n\n${buildSpecialtyContextBlock(specialtyId, specialtyContext)}${formatSearchEvidenceBlock(extSearchOut)}\n\nاطلاعات ورودی:\n${JSON.stringify(data, null, 2)}`;
    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images: [], maxOutputTokens: 1800, thinkingLevel: ThinkingLevel.MEDIUM });
    return res.json({
      ok: true,
      result: aiOut.text,
      sources: extSearchOut && extSearchOut.ok ? extSearchOut.sources : [],
      via: aiOut.provider + (extSearchOut && extSearchOut.ok ? ` + ${extSearchOut.provider}` : '')
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در تولید محتوای بالینی' });
  }
});

// V40-1: Multi-Turn Clinical Gemini Chatbot (13-specialty adaptive personas + deep reasoning + live search)
function buildChatPersonaInstruction(persona, specialtyId) {
  const sp = getSpecialtyProfile(specialtyId);
  const map = {
    ccu_supervisor: `تو سوپروایزر ارشد و مربی بالینی بخش «${sp.nameFa}» در بیمارستان‌های ایران هستی (حوزه تمرکز: ${sp.focusFa}). پاسخ‌هایت عمیق، دقیق، ساختاریافته، مبتنی بر آخرین گایدلاین‌های ${sp.guidelines}، عملی و به زبان فارسی است. در شرایط پرخطر و ناپایدار، اولویت اقدامات فوری پرستاری و نکات SBAR تماس با پزشک را شفاف مشخص کن.`,
    clinical_pharmacist: `تو داروساز بالینی متخصص بخش «${sp.nameFa}» هستی (گایدلاین‌های مرجع: ${sp.guidelines}). در زمینه دوز داروها، رقیق‌سازی پمپ سرنگ/وزنی، ناسازگاری تزریق هم‌زمان (Y-Site)، تداخلات خطرناک، تنظیم دوز کلیوی/کبدی و نکات پایش پرستاری پاسخ دقیق، عمیق و ایمن به فارسی ارائه می‌دهی.`,
    ecg_lab_mentor: `تو متخصص تفسیر آزمایش‌ها، گازهای خون شریانی (ABG)، نوار قلب (ECG) و پاراکلینیک برای پرستاران بخش «${sp.nameFa}» هستی (گایدلاین‌ها: ${sp.guidelines}). تحلیل مرحله‌به‌مرحله، دقیق، شفاف و همراه با اقدام پرستاری به فارسی ارائه بده.`,
    chart_writer: `تو مستندساز ارشد پرستاری در بخش «${sp.nameFa}» ایران هستی. هر توضیح یا شرح حال را به نثر رسمی، پیوسته (بدون بولت)، قانونی و استاندارد «برگ گزارش پرستار ایران» تبدیل می‌کنی و از عبارت‌های مبهم یا غیرمستند پرهیز می‌نمایی.`,
    patient_educator: `تو پرستار آموزش به بیمار در بخش «${sp.nameFa}» هستی. توضیحات را با زبان فارسی ساده، صمیمی، قابل‌فهم برای بیمار و همراه و با تأکید بر علائم هشدار مراجعه فوری به اورژانس می‌نویسی.`
  };
  return map[persona] || map.ccu_supervisor;
}

// Shift Planner AI Proxy: parses Persian ward configs & nurse requests via server-side Gemini Interactions API
function clampNum(v, min, max, fallback) {
  const n = Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeShiftWardResult(parsed, fallbackCfg) {
  const fb = fallbackCfg && typeof fallbackCfg === 'object' ? fallbackCfg : {};
  const fbShifts = fb.shifts && typeof fb.shifts === 'object' ? fb.shifts : {};
  const fbRules = fb.rules && typeof fb.rules === 'object' ? fb.rules : {};
  const srcShifts = parsed && parsed.shifts && typeof parsed.shifts === 'object' ? parsed.shifts : {};
  const srcRules = parsed && parsed.rules && typeof parsed.rules === 'object' ? parsed.rules : {};

  const defaults = {
    M: { enabled: true, normalCount: 4, holidayCount: 3, hours: 6.5, weight: 1.0 },
    E: { enabled: true, normalCount: 3, holidayCount: 2, hours: 6.5, weight: 1.1 },
    N: { enabled: true, normalCount: 2, holidayCount: 2, hours: 12.0, weight: 1.6 },
    L: { enabled: false, normalCount: 0, holidayCount: 0, hours: 13.0, weight: 1.8 }
  };

  const shifts = {};
  ['M', 'E', 'N', 'L'].forEach(code => {
    const def = { ...defaults[code], ...(fbShifts[code] || {}) };
    const s = srcShifts[code] && typeof srcShifts[code] === 'object' ? srcShifts[code] : {};
    shifts[code] = {
      enabled: typeof s.enabled === 'boolean' ? s.enabled : Boolean(def.enabled),
      normalCount: Math.round(clampNum(s.normalCount, 0, 30, def.normalCount)),
      holidayCount: Math.round(clampNum(s.holidayCount, 0, 30, def.holidayCount)),
      hours: Math.round(clampNum(s.hours, 1, 24, def.hours) * 2) / 2,
      weight: Math.round(clampNum(s.weight, 0.5, 5, def.weight) * 10) / 10
    };
  });

  const restRaw = String(srcRules.restAfterNight || fbRules.restAfterNight || 'no_day_after');
  const rules = {
    restAfterNight: restRaw === 'strict_off' ? 'strict_off' : 'no_day_after',
    maxConsecNights: Math.round(clampNum(srcRules.maxConsecNights, 1, 4, fbRules.maxConsecNights || 2)),
    maxConsecWork: Math.round(clampNum(srcRules.maxConsecWork, 3, 10, fbRules.maxConsecWork || 5)),
    minSenior: Math.round(clampNum(srcRules.minSenior, 0, 8, fbRules.minSenior ?? 1)),
    maxNovice: Math.round(clampNum(srcRules.maxNovice, 0, 8, fbRules.maxNovice ?? 1)),
    allowOpenSlot: typeof srcRules.allowOpenSlot === 'boolean' ? srcRules.allowOpenSlot : Boolean(fbRules.allowOpenSlot !== false)
  };

  const wardName = String(parsed?.wardName || fb.wardName || 'بخش پرستاری').trim().slice(0, 80);
  const summaryFa = String(
    parsed?.summaryFa ||
    `${wardName}: عادی (${shifts.M.normalCount}ص / ${shifts.E.normalCount}ع / ${shifts.N.normalCount}ش) • تعطیل (${shifts.M.holidayCount}/${shifts.E.holidayCount}/${shifts.N.holidayCount}) • حداقل ${rules.minSenior} سنیور`
  ).trim().slice(0, 260);

  return { wardName, shifts, rules, summaryFa };
}

function sanitizeShiftConstraintsResult(parsed, startDay, endDay) {
  const allowedCats = new Set(['STANDARD', 'SPECIAL']);
  const allowedTypes = new Set([
    'OFF_DAY', 'LOCK_SHIFT', 'AVOID_DOW', 'AVOID_SHIFT_ON_DOW',
    'MIN_GAP_NIGHTS', 'MIN_GAP_SHIFTS', 'ALTERNATING_FRIDAYS', 'MAX_NIGHTS_MONTH'
  ]);
  const allowedPrios = new Set(['MANDATORY', 'PREFERRED', 'SUGGESTED']);
  const allowedShifts = new Set(['M', 'E', 'N', 'L']);
  const rawList = Array.isArray(parsed?.constraints) ? parsed.constraints : [];

  const constraints = rawList.slice(0, 25).map(item => {
    if (!item || typeof item !== 'object') return null;
    const type = allowedTypes.has(item.type) ? item.type : null;
    if (!type) return null;
    const category = allowedCats.has(item.category)
      ? item.category
      : (type === 'OFF_DAY' || type === 'LOCK_SHIFT' ? 'STANDARD' : 'SPECIAL');
    const priority = allowedPrios.has(item.priority) ? item.priority : 'PREFERRED';
    const days = Array.isArray(item.days)
      ? [...new Set(item.days.map(Number).filter(n => Number.isInteger(n) && n >= startDay && n <= endDay))]
      : [];
    const daysOfWeek = Array.isArray(item.daysOfWeek)
      ? [...new Set(item.daysOfWeek.map(Number).filter(n => Number.isInteger(n) && n >= 0 && n <= 6))]
      : [];
    const shifts = Array.isArray(item.shifts)
      ? [...new Set(item.shifts.map(s => String(s).toUpperCase()).filter(s => allowedShifts.has(s)))]
      : [];
    const value = item.value === null || item.value === undefined
      ? null
      : Math.round(clampNum(item.value, 0, 31, 1));
    const labelFa = String(item.labelFa || 'قید استخراج‌شده').trim().slice(0, 140);
    return { category, type, priority, days, daysOfWeek, shifts, value, labelFa };
  }).filter(Boolean);

  return { constraints };
}

app.post('/api/shift/parse-ai', async (req, res) => {
  setRestrictedShiftCors(req, res);
  try {
    if (!await checkShiftAiAuthorization(req)) {
      const st = getShiftAiPasscodeState();
      return res.status(401).json({ ok: false, fallback: true, needsAuth: true, authConfigured: st.configured, error: 'برای تحلیل هوشمند، وارد کردن رمز یا ورود به حساب لازم است.' });
    }
    const mode = String(req.body?.mode || '').trim();
    const text = String(req.body?.text || '').trim();
    const context = (req.body?.context && typeof req.body.context === 'object') ? req.body.context : {};

    if (mode !== 'ward' && mode !== 'request') {
      return res.status(400).json({ ok: false, error: 'نوع درخواست تحلیل نامعتبر است.' });
    }
    if (!text || text.length > 2500) {
      return res.status(400).json({ ok: false, error: 'متن فارسی باید بین ۱ تا ۲۵۰۰ کاراکتر باشد.' });
    }

    const geminiKeys = getGeminiKeys();
    if (!geminiKeys.length) {
      return res.json({ ok: false, fallback: true, error: 'تحلیل سرور در دسترس نیست؛ موتور آفلاین استفاده شد.' });
    }

    const startDay = Math.round(clampNum(context.startDay, 1, 31, 1));
    const endDay = Math.round(clampNum(context.endDay, startDay, 31, 30));
    const jYear = Math.round(clampNum(context.jYear, 1390, 1450, 1405));
    const monthName = String(context.monthName || '').trim().slice(0, 24);
    const currentConfig = context.currentConfig && typeof context.currentConfig === 'object' ? context.currentConfig : {};

    const wardSchema = {
      type: 'object',
      properties: {
        wardName: { type: 'string' },
        shifts: {
          type: 'object',
          properties: {
            M: { type: 'object', properties: { enabled: { type: 'boolean' }, normalCount: { type: 'integer' }, holidayCount: { type: 'integer' }, hours: { type: 'number' }, weight: { type: 'number' } }, required: ['enabled', 'normalCount', 'holidayCount', 'hours', 'weight'] },
            E: { type: 'object', properties: { enabled: { type: 'boolean' }, normalCount: { type: 'integer' }, holidayCount: { type: 'integer' }, hours: { type: 'number' }, weight: { type: 'number' } }, required: ['enabled', 'normalCount', 'holidayCount', 'hours', 'weight'] },
            N: { type: 'object', properties: { enabled: { type: 'boolean' }, normalCount: { type: 'integer' }, holidayCount: { type: 'integer' }, hours: { type: 'number' }, weight: { type: 'number' } }, required: ['enabled', 'normalCount', 'holidayCount', 'hours', 'weight'] },
            L: { type: 'object', properties: { enabled: { type: 'boolean' }, normalCount: { type: 'integer' }, holidayCount: { type: 'integer' }, hours: { type: 'number' }, weight: { type: 'number' } }, required: ['enabled', 'normalCount', 'holidayCount', 'hours', 'weight'] }
          },
          required: ['M', 'E', 'N', 'L']
        },
        rules: {
          type: 'object',
          properties: {
            restAfterNight: { type: 'string', enum: ['no_day_after', 'strict_off'] },
            maxConsecNights: { type: 'integer' },
            maxConsecWork: { type: 'integer' },
            minSenior: { type: 'integer' },
            maxNovice: { type: 'integer' },
            allowOpenSlot: { type: 'boolean' }
          },
          required: ['restAfterNight', 'maxConsecNights', 'maxConsecWork', 'minSenior', 'maxNovice', 'allowOpenSlot']
        },
        summaryFa: { type: 'string' }
      },
      required: ['wardName', 'shifts', 'rules', 'summaryFa']
    };

    const requestSchema = {
      type: 'object',
      properties: {
        constraints: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              category: { type: 'string', enum: ['STANDARD', 'SPECIAL'] },
              type: {
                type: 'string',
                enum: ['OFF_DAY', 'LOCK_SHIFT', 'AVOID_DOW', 'AVOID_SHIFT_ON_DOW', 'MIN_GAP_NIGHTS', 'MIN_GAP_SHIFTS', 'ALTERNATING_FRIDAYS', 'MAX_NIGHTS_MONTH']
              },
              priority: { type: 'string', enum: ['MANDATORY', 'PREFERRED', 'SUGGESTED'] },
              days: { type: 'array', items: { type: 'integer' } },
              daysOfWeek: { type: 'array', items: { type: 'integer' } },
              shifts: { type: 'array', items: { type: 'string', enum: ['M', 'E', 'N', 'L'] } },
              value: { type: ['integer', 'null'] },
              labelFa: { type: 'string' }
            },
            required: ['category', 'type', 'priority', 'days', 'daysOfWeek', 'shifts', 'value', 'labelFa']
          }
        }
      },
      required: ['constraints']
    };

    const systemInstruction = mode === 'ward'
      ? `تو یک مهندس برنامه‌ریزی شیفت پرستاری بیمارستان‌های ایران هستی. متن فارسی سرپرستار درباره ساختار بخش را به JSON دقیق تبدیل کن.
قواعد تبدیل:
- اگر گفته شد «فردای شب آف کامل» یا «استراحت کامل بعد شب»، restAfterNight برابر "strict_off" و در غیر این صورت "no_day_after" باشد.
- اگر تعداد روز تعطیل/جمعه ذکر نشده بود، برابر روز عادی باشد.
- اگر درباره لانگ (L) صحبت شد و فعال بود enabled=true و در غیر این صورت مقادیر فعلی را حفظ کن.
- مقادیر فعلی برای تکمیل بخش‌های ذکرنشده: ${JSON.stringify(currentConfig).slice(0, 1200)}`
      : `تو یک تحلیل‌گر هوشمند درخواست‌های شیفت پرستاران ایران هستی. جمله فارسی محاوره‌ای پرستار را به لیستی از قیدها و شروط ویژه در قالب JSON تبدیل کن.
تقویم دوره فعلی: ماه ${monthName} سال ${jYear} (روزهای ${startDay} تا ${endDay}).
نگاشت daysOfWeek: 0=شنبه، 1=یکشنبه، 2=دوشنبه، 3=سه‌شنبه، 4=چهارشنبه، 5=پنج‌شنبه، 6=جمعه.
روزهای زوج=[0,2,4]، روزهای فرد=[1,3,5].
قواعد تفکیک:
- تاریخ مشخص آف: category="STANDARD", type="OFF_DAY", days=[...]
- الزام به شیفت مشخص در روز مشخص: category="STANDARD", type="LOCK_SHIFT", days=[...], shifts=["M"|"E"|"N"|"L"]
- تکرار هفتگی آف: category="SPECIAL", type="AVOID_DOW", daysOfWeek=[...]
- پرهیز از شیفت خاص در روزهای هفته: category="SPECIAL", type="AVOID_SHIFT_ON_DOW", daysOfWeek=[...], shifts=[...]
- فاصله بین شب‌ها یا کشیک‌ها: category="SPECIAL", type="MIN_GAP_NIGHTS" یا "MIN_GAP_SHIFTS", value=عدد
- جمعه‌های یک هفته در میان: category="SPECIAL", type="ALTERNATING_FRIDAYS", daysOfWeek=[6], value=1
- سقف شب در ماه: category="SPECIAL", type="MAX_NIGHTS_MONTH", shifts=["N"], value=عدد
- عروسی/امتحان/سفر/حتما/الزامی = MANDATORY؛ ترجیحا/کلاس = PREFERRED؛ اگر شد/پیشنهادی = SUGGESTED.`;

    const modelCandidates = ['gemini-helium', 'gemini-3.5-flash-lite'];
    let lastErr = '';

    for (const apiKey of geminiKeys) {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      for (const model of modelCandidates) {
        if (isModelRecentlyFailed(`shift:${model}`)) continue;
        try {
          const interaction = await ai.interactions.create({
            model,
            store: false,
            system_instruction: systemInstruction,
            input: text,
            response_format: {
              type: 'text',
              mime_type: 'application/json',
              schema: mode === 'ward' ? wardSchema : requestSchema
            }
          });
          const outText = interaction?.outputs?.[interaction.outputs.length - 1]?.text
            || interaction?.output_text
            || '';
          if (!outText) {
            lastErr = 'پاسخ خالی از سرویس هوش مصنوعی';
            continue;
          }
          const parsed = JSON.parse(String(outText).replace(/```json|```/gi, '').trim());
          const data = mode === 'ward'
            ? sanitizeShiftWardResult(parsed, currentConfig)
            : sanitizeShiftConstraintsResult(parsed, startDay, endDay);
          return res.json({ ok: true, mode, model, via: `ai-server`, data });
        } catch (err) {
          lastErr = String(err?.message || err).slice(0, 140);
          markModelFailed(`shift:${model}`);
          if (/401|403|API_KEY_INVALID/i.test(lastErr)) break;
        }
      }
    }

    return res.json({ ok: false, fallback: true, error: lastErr || 'تحلیل سرور در دسترس نیست؛ موتور آفلاین فعال شد.' });
  } catch (err) {
    return res.json({ ok: false, fallback: true, error: 'خطا در پردازش سرور؛ موتور آفلاین فعال شد.' });
  }
});

// =========================================================================
// Shift Planner AI Head-Nurse Supervisor (Interactions API + Structured JSON)
// =========================================================================
const VALID_MATRIX_CODES = new Set(['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF']);

function sanitizeSupervisorCode(sc) {
  const s = String(sc || '').trim().toUpperCase();
  if (s === 'D') return 'M';
  if (s === 'DE') return 'ED';
  return VALID_MATRIX_CODES.has(s) ? s : 'OFF';
}

function sanitizeSupervisorPayload(body) {
  const src = (body && typeof body === 'object') ? body : {};
  const rawWard = (src.ward && typeof src.ward === 'object') ? src.ward : {};
  const rawNurses = Array.isArray(src.nurses) ? src.nurses.slice(0, 60) : [];
  const rawDays = Array.isArray(src.days) ? src.days.slice(0, 31) : [];
  const rawOpen = Array.isArray(src.openSlots) ? src.openSlots.slice(0, 120) : [];
  const rawMetrics = (src.metrics && typeof src.metrics === 'object') ? src.metrics : {};
  const rawFocus = String(src.focus || 'comprehensive').trim().slice(0, 40);
  const rawQuestion = String(src.question || '').trim().slice(0, 600);
  const rawPrevSummary = String(src.previousSummary || '').trim().slice(0, 800);

  const validNurseIds = new Set();
  const nurses = rawNurses.map((n, idx) => {
    const id = String(n?.id || `n_${idx}`).trim().slice(0, 64);
    validNurseIds.add(id);
    const row = Array.isArray(n?.row) ? n.row.slice(0, 31).map(sanitizeSupervisorCode) : [];
    const reqMissDays = Array.isArray(n?.reqMissDays)
      ? n.reqMissDays.map(Number).filter(d => Number.isInteger(d) && d >= 1 && d <= 31).slice(0, 31)
      : [];
    const reqOffDays = Array.isArray(n?.reqOffDays)
      ? n.reqOffDays.map(Number).filter(d => Number.isInteger(d) && d >= 1 && d <= 31).slice(0, 31)
      : [];
    const longOffRuns = Array.isArray(n?.longOffRuns)
      ? n.longOffRuns.slice(0, 10).map(r => ({
          startDay: Math.round(clampNum(r?.startDay, 1, 31, 1)),
          endDay: Math.round(clampNum(r?.endDay, 1, 31, 1)),
          length: Math.round(clampNum(r?.length, 1, 31, 1))
        }))
      : [];
    return {
      id,
      name: String(n?.name || 'پرستار').trim().slice(0, 60),
      tier: String(n?.tier || 'regular').trim().slice(0, 20),
      tierLabel: String(n?.tierLabel || '').trim().slice(0, 30),
      canSupervise: Boolean(n?.canSupervise),
      seniority: String(n?.seniority || '').trim().slice(0, 20),
      excludedFromTotals: Boolean(n?.excludedFromTotals),
      hours: Number(clampNum(n?.hours, 0, 400, 0).toFixed(1)),
      targetHours: Number(clampNum(n?.targetHours, 0, 350, 0).toFixed(1)),
      overtime: Number(clampNum(n?.overtime, 0, 300, 0).toFixed(1)),
      deficit: Number(clampNum(n?.deficit, 0, 300, 0).toFixed(1)),
      maxOT: Number(clampNum(n?.maxOT, 0, 300, 120).toFixed(1)),
      overCap: Boolean(n?.overCap),
      nights: Math.round(clampNum(n?.nights, 0, 31, 0)),
      holidays: Math.round(clampNum(n?.holidays, 0, 31, 0)),
      combinedC: Math.round(clampNum(n?.combinedC, 0, 31, 0)),
      dCount: Math.round(clampNum(n?.dCount, 0, 31, 0)),
      eCount: Math.round(clampNum(n?.eCount, 0, 31, 0)),
      nCount: Math.round(clampNum(n?.nCount, 0, 31, 0)),
      edCount: Math.round(clampNum(n?.edCount, 0, 31, 0)),
      dnCount: Math.round(clampNum(n?.dnCount, 0, 31, 0)),
      enCount: Math.round(clampNum(n?.enCount, 0, 31, 0)),
      offCount: Math.round(clampNum(n?.offCount, 0, 31, 0)),
      maxConsecWork: Math.round(clampNum(n?.maxConsecWork, 0, 31, 0)),
      maxConsecNight: Math.round(clampNum(n?.maxConsecNight, 0, 31, 0)),
      reqMissDays,
      reqOffDays,
      longOffRuns,
      exemptNight: Boolean(n?.exemptNight),
      fixedMorning: Boolean(n?.fixedMorning),
      row
    };
  });

  const days = rawDays.map(d => ({
    dayNum: Math.round(clampNum(d?.dayNum, 1, 31, 1)),
    dow: String(d?.dow || '').trim().slice(0, 16),
    isHoliday: Boolean(d?.isHoliday),
    reqM: Math.round(clampNum(d?.reqM, 0, 40, 0)),
    reqE: Math.round(clampNum(d?.reqE, 0, 40, 0)),
    reqN: Math.round(clampNum(d?.reqN, 0, 40, 0)),
    gotM: Math.round(clampNum(d?.gotM, 0, 40, 0)),
    gotE: Math.round(clampNum(d?.gotE, 0, 40, 0)),
    gotN: Math.round(clampNum(d?.gotN, 0, 40, 0)),
    missingSup: Array.isArray(d?.missingSup) ? d.missingSup.map(s => String(s || '').slice(0, 4)).slice(0, 4) : [],
    skillRisk: Boolean(d?.skillRisk)
  }));

  const openSlots = rawOpen.map(s => ({
    dayNum: Math.round(clampNum(s?.dayNum, 1, 31, 1)),
    dow: String(s?.dow || '').trim().slice(0, 16),
    shift: sanitizeSupervisorCode(s?.shift)
  }));

  const metrics = {
    variantTitle: String(rawMetrics.variantTitle || '').trim().slice(0, 80),
    safetyPct: Math.round(clampNum(rawMetrics.safetyPct, 0, 100, 0)),
    satisfactionPct: Math.round(clampNum(rawMetrics.satisfactionPct, 0, 100, 0)),
    violations: Math.round(clampNum(rawMetrics.violations, 0, 999, 0)),
    reverseED: Math.round(clampNum(rawMetrics.reverseED, 0, 999, 0)),
    openSlotsCount: Math.round(clampNum(rawMetrics.openSlotsCount, 0, 999, 0)),
    deficitCount: Math.round(clampNum(rawMetrics.deficitCount, 0, 999, 0)),
    overCapCount: Math.round(clampNum(rawMetrics.overCapCount, 0, 999, 0)),
    longUnrequestedOffCount: Math.round(clampNum(rawMetrics.longUnrequestedOffCount, 0, 999, 0)),
    skillMixViolations: Math.round(clampNum(rawMetrics.skillMixViolations, 0, 999, 0)),
    nightMin: Math.round(clampNum(rawMetrics.nightMin, 0, 31, 0)),
    nightMax: Math.round(clampNum(rawMetrics.nightMax, 0, 31, 0)),
    holMin: Math.round(clampNum(rawMetrics.holMin, 0, 31, 0)),
    holMax: Math.round(clampNum(rawMetrics.holMax, 0, 31, 0)),
    mandMet: Math.round(clampNum(rawMetrics.mandMet, 0, 999, 0)),
    mandTotal: Math.round(clampNum(rawMetrics.mandTotal, 0, 999, 0)),
    totalOvertimeHours: Number(clampNum(rawMetrics.totalOvertimeHours, 0, 10000, 0).toFixed(1)),
    pendingCombinedCount: Math.round(clampNum(rawMetrics.pendingCombinedCount, 0, 999, 0))
  };

  return {
    ward: {
      name: String(rawWard.name || 'بخش پرستاری').trim().slice(0, 80),
      periodLabel: String(rawWard.periodLabel || '').trim().slice(0, 60),
      maxConsecWork: Math.round(clampNum(rawWard.maxConsecWork, 1, 14, 5)),
      maxConsecNights: Math.round(clampNum(rawWard.maxConsecNights, 1, 7, 2)),
      maxConsecOff: Math.round(clampNum(rawWard.maxConsecOff, 0, 7, 2)),
      restAfterNight: String(rawWard.restAfterNight || 'no_day_after').trim().slice(0, 24),
      minSenior: Math.round(clampNum(rawWard.minSenior, 0, 5, 1)),
      maxNovice: Math.round(clampNum(rawWard.maxNovice, 0, 10, 2))
    },
    nurses,
    days,
    openSlots,
    metrics,
    focus: rawFocus,
    question: rawQuestion,
    previousSummary: rawPrevSummary,
    validNurseIds
  };
}

const SHIFT_SOLVER_ACTION_TYPES = [
  'set_shift', 'set_off', 'apply_leave', 'swap_days',
  'set_weekday_rule', 'set_off_pattern',
  'set_shift_count', 'adjust_shift_count', 'convert_shift_type', 'cap_shift_count',
  'transfer_shift', 'swap_nurses',
  'bulk_assign', 'group_balance', 'balance_nights', 'balance_holidays', 'balance_fridays', 'reduce_ot', 'reduce_nights',
  'pair_coworkers', 'avoid_coworkers', 'set_off_block', 'alternating_weekends',
  'swap_shift_blocks', 'protect_consecutive_work', 'multi_nurse_rotate', 'optimize_fairness_all',
  'balance_pure_off', 'smooth_fatigue', 'clear_nurse_week', 'fix_finding',
  'fix_supervisor', 'fix_long_off', 'fix_coverage', 'rebalance_month', 'answer_only'
];

const SHIFT_SOLVER_ACTION_SET = new Set(SHIFT_SOLVER_ACTION_TYPES);
const SHIFT_SOLVER_MODES = ['strict', 'balanced', 'creative', 'relax_soft'];
const SHIFT_SOLVER_MODES_SET = new Set(SHIFT_SOLVER_MODES);

function sanitizeShiftActionItem(a, validNurseIds, maxDayNum) {
  const allowedShifts = new Set(['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF', '']);
  const allowedScopes = new Set([
    '', 'nurse', 'novice', 'tarhi', 'regular', 'senior', 'head_staff',
    'group1', 'group2', 'group3', 'group4', 'group5',
    'combined', 'supervisors', 'all'
  ]);
  const allowedCondTypes = new Set([
    '', 'if_shift', 'if_not_shift', 'if_ot_below', 'if_ot_above',
    'if_holiday', 'if_count_above', 'if_count_below'
  ]);
  const allowedModes = new Set(['', 'min', 'max', 'exact']);
  const allowedCats = new Set(['', 'fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern']);

  const type = SHIFT_SOLVER_ACTION_SET.has(a?.type) ? a.type : 'answer_only';
  const rawNid = String(a?.nurseId || '').trim();
  const rawOther = String(a?.otherNurseId || '').trim();
  const nurseId = validNurseIds.has(rawNid) ? rawNid : '';
  const otherNurseId = (validNurseIds.has(rawOther) && rawOther !== nurseId) ? rawOther : '';
  const nurseIds = Array.isArray(a?.nurseIds)
    ? [...new Set(a.nurseIds.map(x => String(x || '').trim()).filter(x => validNurseIds.has(x)))].slice(0, 6)
    : [];
  const d1Raw = Number(a?.dayStart);
  const d2Raw = Number(a?.dayEnd);
  const oDayRaw = Number(a?.otherDay);
  const dayStart = Number.isInteger(d1Raw) && d1Raw >= 1 && d1Raw <= maxDayNum ? d1Raw : 0;
  const dayEnd = Number.isInteger(d2Raw) && d2Raw >= 1 && d2Raw <= maxDayNum ? Math.max(dayStart || d2Raw, d2Raw) : dayStart;
  const otherDay = Number.isInteger(oDayRaw) && oDayRaw >= 1 && oDayRaw <= maxDayNum ? oDayRaw : 0;
  const days = Array.isArray(a?.days)
    ? [...new Set(a.days.map(Number).filter(x => Number.isInteger(x) && x >= 1 && x <= maxDayNum))].slice(0, 10)
    : [];
  const shRaw = String(a?.shift || '').trim().toUpperCase();
  const shift = allowedShifts.has(shRaw) ? shRaw : (shRaw ? sanitizeSupervisorCode(shRaw) : '');
  const fromRaw = String(a?.fromShift || '').trim().toUpperCase();
  const fromShift = allowedShifts.has(fromRaw) ? fromRaw : (fromRaw ? sanitizeSupervisorCode(fromRaw) : '');
  const amount = Math.round(clampNum(a?.amount, 0, 31, 1));
  const delta = Math.round(clampNum(a?.delta, -15, 15, 0));
  const scopeRaw = String(a?.scope || '').trim().toLowerCase();
  const scope = allowedScopes.has(scopeRaw) ? scopeRaw : (nurseId ? 'nurse' : '');
  const catRaw = String(a?.category || '').trim().toLowerCase();
  const category = allowedCats.has(catRaw) ? catRaw : '';
  const weekdays = Array.isArray(a?.weekdays)
    ? [...new Set(a.weekdays.map(Number).filter(x => Number.isInteger(x) && x >= 0 && x <= 6))]
    : [];
  const weekIndex = Math.round(clampNum(a?.weekIndex, 0, 5, 0));
  const modeRaw = String(a?.mode || '').trim().toLowerCase();
  const mode = allowedModes.has(modeRaw) ? modeRaw : '';
  let condition = null;
  if (a?.condition && typeof a.condition === 'object') {
    const cType = String(a.condition.type || '').trim();
    if (cType && allowedCondTypes.has(cType)) {
      const cNid = String(a.condition.nurseId || '').trim();
      const cDay = Number(a.condition.dayNum);
      const cSh = String(a.condition.shift || '').trim().toUpperCase();
      condition = {
        type: cType,
        nurseId: validNurseIds.has(cNid) ? cNid : '',
        dayNum: Number.isInteger(cDay) && cDay >= 1 && cDay <= maxDayNum ? cDay : 0,
        shift: allowedShifts.has(cSh) ? cSh : '',
        value: Number.isFinite(Number(a.condition.value)) ? Number(clampNum(a.condition.value, -30, 300, 0).toFixed(1)) : 0
      };
    }
  }
  const offModeRaw = String(a?.offMode || '').trim().toLowerCase();
  const offMode = (offModeRaw === 'total' || offModeRaw === 'pure') ? offModeRaw : 'pure';
  return {
    type,
    scope,
    ...(category ? { category } : {}),
    nurseId,
    otherNurseId,
    ...(nurseIds.length ? { nurseIds } : {}),
    dayStart,
    dayEnd,
    otherDay,
    ...(days.length ? { days } : {}),
    weekdays,
    holidaysOnly: Boolean(a?.holidaysOnly),
    weekIndex,
    shift,
    fromShift,
    amount,
    delta,
    mode,
    offMode,
    condition,
    explicitOverrideSpecial: Boolean(a?.explicitOverrideSpecial),
    reasonFa: String(a?.reasonFa || '').trim().slice(0, 240)
  };
}

function sanitizeSupervisorReport(raw, validNurseIds, maxDayNum) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const allowedVerdicts = new Set(['approved', 'review_needed', 'critical_risk']);
  const allowedSev = new Set(['critical', 'warning', 'tip']);
  const allowedCat = new Set(['fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern']);
  const allowedTone = new Set(['risk', 'watch', 'good']);

  const sanitizeProposed = (pc) => {
    if (!pc || typeof pc !== 'object') return null;
    const nid = String(pc.nurseId || '').trim();
    const dNum = Number(pc.dayNum);
    if (!validNurseIds.has(nid) || !Number.isInteger(dNum) || dNum < 1 || dNum > maxDayNum || !String(pc.newShift || '').trim()) {
      return null;
    }
    const newSh = sanitizeSupervisorCode(pc.newShift);
    const swapId = String(pc.swapWithNurseId || '').trim();
    const swapValid = swapId && swapId !== nid && validNurseIds.has(swapId) && String(pc.swapWithNewShift || '').trim();
    return {
      nurseId: nid,
      dayNum: dNum,
      newShift: newSh,
      swapWithNurseId: swapValid ? swapId : '',
      swapWithNewShift: swapValid ? sanitizeSupervisorCode(pc.swapWithNewShift) : '',
      reasonFa: String(pc.reasonFa || '').trim().slice(0, 200)
    };
  };

  const sanitizeSolverArr = (arr) => (Array.isArray(arr) ? arr : [])
    .slice(0, 4)
    .map(a => sanitizeShiftActionItem(a, validNurseIds, maxDayNum))
    .filter(a => a.type && a.type !== 'answer_only');

  const findings = (Array.isArray(src.findings) ? src.findings : []).slice(0, 8).map(f => {
    const nurseIds = (Array.isArray(f?.nurseIds) ? f.nurseIds : [])
      .map(id => String(id || '').trim())
      .filter(id => validNurseIds.has(id))
      .slice(0, 6);
    const days = (Array.isArray(f?.days) ? f.days : [])
      .map(Number)
      .filter(d => Number.isInteger(d) && d >= 1 && d <= maxDayNum)
      .slice(0, 10);
    return {
      severity: allowedSev.has(f?.severity) ? f.severity : 'tip',
      category: allowedCat.has(f?.category) ? f.category : 'pattern',
      titleFa: String(f?.titleFa || 'نکته بررسی').trim().slice(0, 120),
      detailFa: String(f?.detailFa || '').trim().slice(0, 480),
      nurseIds,
      days,
      suggestedActionFa: String(f?.suggestedActionFa || '').trim().slice(0, 300),
      proposedChange: sanitizeProposed(f?.proposedChange),
      solverActions: sanitizeSolverArr(f?.solverActions)
    };
  });

  if (Array.isArray(src.proposedChanges)) {
    for (const rawPc of src.proposedChanges.slice(0, 6)) {
      const idx = Number(rawPc?.findingIndex);
      const pc = sanitizeProposed(rawPc);
      if (!pc) continue;
      if (Number.isInteger(idx) && idx >= 0 && idx < findings.length && !findings[idx].proposedChange) {
        findings[idx].proposedChange = pc;
      } else if (findings.length < 10) {
        findings.push({
          severity: 'tip',
          category: 'pattern',
          titleFa: 'پیشنهاد بهبود شیفت',
          detailFa: pc.reasonFa || 'تغییر کوچک پیشنهادی برای بهبود تعادل و پوشش برنامه.',
          nurseIds: [pc.nurseId, ...(pc.swapWithNurseId ? [pc.swapWithNurseId] : [])],
          days: [pc.dayNum],
          suggestedActionFa: 'پیش از اعمال، نشانگر بررسی ایمنی را چک کنید.',
          proposedChange: pc
        });
      }
    }
  }

  const nurseSpotlight = (Array.isArray(src.nurseSpotlight) ? src.nurseSpotlight : []).slice(0, 6).map(s => ({
    nurseId: validNurseIds.has(String(s?.nurseId || '').trim()) ? String(s.nurseId).trim() : '',
    nurseName: String(s?.nurseName || '').trim().slice(0, 60),
    tone: allowedTone.has(s?.tone) ? s.tone : 'watch',
    noteFa: String(s?.noteFa || '').trim().slice(0, 240)
  })).filter(s => s.nurseName);

  return {
    overallScore: Math.round(clampNum(src.overallScore, 0, 100, 70)),
    verdict: allowedVerdicts.has(src.verdict) ? src.verdict : 'review_needed',
    verdictLabelFa: String(src.verdictLabelFa || 'نیازمند بررسی سرپرستار').trim().slice(0, 80),
    executiveSummaryFa: String(src.executiveSummaryFa || '').trim().slice(0, 900),
    strengths: (Array.isArray(src.strengths) ? src.strengths : [])
      .map(s => String(s || '').trim().slice(0, 220))
      .filter(Boolean)
      .slice(0, 6),
    recommendedActions: (Array.isArray(src.recommendedActions) ? src.recommendedActions : [])
      .slice(0, 8)
      .map(a => sanitizeShiftActionItem(a, validNurseIds, maxDayNum))
      .filter(a => a.type && a.type !== 'answer_only'),
    findings,
    nurseSpotlight,
    followUpAnswerFa: String(src.followUpAnswerFa || '').trim().slice(0, 1200)
  };
}

function runPromiseWithTimeout(promise, timeoutMs, label = 'timeout') {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label}: زمان انتظار (${Math.round(timeoutMs / 1000)} ثانیه) به پایان رسید.`);
      err.isTimeout = true;
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

function isAbortOrTimeoutError(err) {
  if (!err) return false;
  if (err.isTimeout) return true;
  const name = String(err.name || '');
  const msg = String(err.message || err);
  return name === 'AbortError' || name === 'TimeoutError' || /زمان انتظار|timeout|abort/i.test(msg);
}

async function callGeminiInteractionWithTimeout(ai, requestBody, timeoutMs, label, clientSignal = null) {
  const ctrl = new AbortController();
  let timedOut = false;
  let clientAborted = false;

  const onClientAbort = () => {
    clientAborted = true;
    ctrl.abort();
  };
  if (clientSignal) {
    if (clientSignal.aborted) {
      const err = new Error('client disconnected');
      err.isClientAbort = true;
      throw err;
    }
    clientSignal.addEventListener('abort', onClientAbort, { once: true });
  }

  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);

  try {
    return await runPromiseWithTimeout(
      ai.interactions.create(requestBody, { signal: ctrl.signal, timeout: timeoutMs + 1000 }),
      timeoutMs + 2500,
      label
    );
  } catch (err) {
    if (clientAborted) {
      const ce = new Error('client disconnected');
      ce.isClientAbort = true;
      throw ce;
    }
    if (timedOut || isAbortOrTimeoutError(err)) {
      const te = new Error(`${label}: زمان انتظار (${Math.round(timeoutMs / 1000)} ثانیه) به پایان رسید.`);
      te.isTimeout = true;
      throw te;
    }
    throw err;
  } finally {
    clearTimeout(timer);
    if (clientSignal) clientSignal.removeEventListener('abort', onClientAbort);
  }
}

app.get('/api/shift/ai-auth/status', (req, res) => {
  setRestrictedShiftCors(req, res);
  const st = getShiftAiPasscodeState();
  return res.json({
    ok: true,
    configured: st.configured,
    source: st.source,
    geminiConfigured: getGeminiKeys().length > 0
  });
});

app.post('/api/shift/ai-auth/setup', (req, res) => {
  setRestrictedShiftCors(req, res);
  if (!checkShiftRateLimit(req, 'ai-auth-setup', 8, 10 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'تعداد تلاش‌ها زیاد است؛ لطفاً چند دقیقه صبر کنید.' });
  }
  const st = getShiftAiPasscodeState();
  if (st.configured) {
    return res.status(409).json({ ok: false, configured: true, error: 'رمز عبور قبلاً تنظیم شده است؛ لطفاً رمز را وارد کنید.' });
  }
  const passcode = normalizeAsciiDigits(req.body?.passcode || '');
  if (passcode.length < 4 || passcode.length > 64) {
    return res.status(400).json({ ok: false, error: 'رمز عبور باید بین ۴ تا ۶۴ کاراکتر باشد.' });
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(passcode, salt, 64).toString('hex');
  claimedShiftAiPassHash = { salt, hashHex };
  const token = issueShiftAiToken();
  return res.json({ ok: true, token, configured: true, source: 'claimed' });
});

app.post('/api/shift/ai-auth/verify', (req, res) => {
  setRestrictedShiftCors(req, res);
  if (!checkShiftRateLimit(req, 'ai-auth-verify', 10, 10 * 60 * 1000)) {
    return res.status(429).json({ ok: false, error: 'تعداد تلاش‌های اشتباه زیاد است؛ لطفاً ۱۰ دقیقه صبر کنید.' });
  }
  const st = getShiftAiPasscodeState();
  if (!st.configured) {
    return res.status(400).json({ ok: false, needsSetup: true, configured: false, error: 'هنوز رمزی تنظیم نشده است؛ ابتدا رمز عبور را تعیین کنید.' });
  }
  const passcode = normalizeAsciiDigits(req.body?.passcode || '');
  if (!verifyShiftAiPasscode(passcode)) {
    return res.status(401).json({ ok: false, error: 'رمز عبور اشتباه است.' });
  }
  const token = issueShiftAiToken();
  return res.json({ ok: true, token });
});

app.post('/api/shift/ai-ping', async (req, res) => {
  setRestrictedShiftCors(req, res);
  const startedAt = Date.now();
  try {
    if (!checkShiftRateLimit(req, 'ai-ping', 12, 60000)) {
      return res.status(429).json({ ok: false, error: 'تعداد تست اتصال زیاد است؛ یک دقیقه صبر کنید.' });
    }
    if (!await checkShiftAiAuthorization(req)) {
      const st = getShiftAiPasscodeState();
      return res.status(401).json({
        ok: false,
        needsAuth: true,
        authConfigured: st.configured,
        geminiConfigured: getGeminiKeys().length > 0,
        error: 'برای تست زنده هوش مصنوعی، ابتدا رمز عبور ناظر هوشمند را وارد کنید.'
      });
    }
    const geminiKeys = getGeminiKeys();
    if (!geminiKeys.length) {
      return res.status(503).json({ ok: false, geminiConfigured: false, error: 'کلید GEMINI_API_KEY روی سرور تنظیم نشده است.' });
    }
    const modelCandidates = [
      { model: 'gemini-helium', thinking: 'minimal', timeoutMs: 12000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'minimal', timeoutMs: 10000 },
      { model: 'gemini-4-hydrogen', thinking: 'low', timeoutMs: 12000 }
    ];
    let lastErr = '';
    let lastStatus = 502;
    for (const apiKey of geminiKeys) {
      const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
      for (const spec of modelCandidates) {
        try {
          const interaction = await callGeminiInteractionWithTimeout(
            ai,
            {
              model: spec.model,
              store: false,
              input: 'فقط کلمه OK را برگردان.',
              generation_config: { thinking_level: spec.thinking }
            },
            spec.timeoutMs,
            spec.model
          );
          const outText = String(
            interaction?.output_text
            || interaction?.steps?.filter(s => s.type === 'model_output').map(s => (s.content || []).filter(c => c.type === 'text').map(c => c.text).join('')).join('')
            || ''
          ).trim();
          return res.json({
            ok: true,
            model: spec.model,
            elapsedMs: Date.now() - startedAt,
            geminiConfigured: true,
            sample: outText.slice(0, 32) || 'OK'
          });
        } catch (err) {
          const st = Number(err?.status || err?.statusCode || 0);
          const msg = String(err?.message || err).slice(0, 180);
          const isTimeout = isAbortOrTimeoutError(err);
          console.warn(`[ai-ping] ${spec.model} ${isTimeout ? 'timed out' : `failed (${st || 'err'})`}: ${msg}`);
          lastErr = formatGeminiErrorFa(msg, st);
          if (st === 401 || st === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
            lastStatus = st || 403;
            lastErr = 'کلید GEMINI_API_KEY روی سرور معتبر نیست یا مجوز ندارد.';
            break;
          }
          if (st === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
            lastStatus = 429;
            lastErr = 'سهمیه هوش مصنوعی موقتاً پر شده است.';
            continue;
          }
          lastStatus = isTimeout ? 504 : (st >= 400 && st < 600 ? st : 502);
        }
      }
    }
    return res.status(lastStatus).json({ ok: false, geminiConfigured: true, error: lastErr || 'تست اتصال هوش مصنوعی ناموفق بود.' });
  } catch (err) {
    console.warn('[ai-ping] unexpected error:', String(err?.message || err).slice(0, 180));
    return res.status(500).json({ ok: false, error: 'خطای داخلی سرور در تست اتصال.' });
  }
});

app.post('/api/shift/ai-supervisor', async (req, res) => {
  setRestrictedShiftCors(req, res);
  const startedAt = Date.now();
  const DEADLINE_MS = 50000;
  try {
    if (!checkShiftRateLimit(req, 'ai-supervisor', 18, 60000)) {
      return res.status(429).json({ ok: false, error: 'تعداد درخواست‌های ناظر هوشمند زیاد است؛ لطفاً یک دقیقه صبر کنید.' });
    }
    if (!await checkShiftAiAuthorization(req)) {
      const st = getShiftAiPasscodeState();
      return res.status(401).json({ ok: false, needsAuth: true, authConfigured: st.configured, error: 'برای استفاده از ناظر هوشمند سرپرستار، رمز عبور را وارد کنید.' });
    }

    const geminiKeys = getGeminiKeys();
    if (!geminiKeys.length) {
      return res.status(503).json({ ok: false, error: 'کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است.' });
    }

    const payload = sanitizeSupervisorPayload(req.body);
    if (!payload.nurses.length || !payload.days.length) {
      return res.status(400).json({ ok: false, error: 'ابتدا یک برنامه شیفت تولید کنید تا ناظر هوشمند آن را بررسی کند.' });
    }

    const maxDayNum = payload.days.reduce((mx, d) => Math.max(mx, d.dayNum), 30);

    const focusMap = {
      comprehensive: 'بررسی جامع مانند یک سرپرستار باتجربه پیش از امضای نهایی برنامه',
      fatigue: 'تمرکز ویژه روی فرسودگی شغلی، چرخش‌های سنگین، زنجیره شیفت‌های پیاپی، استراحت بعد شب و آف‌های غیرمنظم',
      fairness: 'تمرکز ویژه روی عدالت توزیع شب‌کاری، تعطیلات/جمعه‌ها، اضافه‌کار و بار کاری هم‌رده‌ها',
      skill_mix: 'تمرکز ویژه روی ایمنی بیمار، حضور سرپرستار/ارشد، عدم تمرکز نیروهای تازه‌کار در یک شیفت و شیفت‌های بدون مسئول',
      coverage: 'تمرکز ویژه روی کمبود نیرو و پیشنهاد عملی و کم‌تغییرترین جابجایی یا پوشش برای بستن جایگاه‌های خالی'
    };
    const focusText = focusMap[payload.focus] || focusMap.comprehensive;

    const supervisorSchema = {
      type: 'object',
      properties: {
        overallScore: { type: 'integer' },
        verdict: { type: 'string', enum: ['approved', 'review_needed', 'critical_risk'] },
        verdictLabelFa: { type: 'string' },
        executiveSummaryFa: { type: 'string' },
        strengths: { type: 'array', items: { type: 'string' } },
        findings: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              severity: { type: 'string', enum: ['critical', 'warning', 'tip'] },
              category: { type: 'string', enum: ['fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern'] },
              titleFa: { type: 'string' },
              detailFa: { type: 'string' },
              nurseIds: { type: 'array', items: { type: 'string' } },
              days: { type: 'array', items: { type: 'integer' } },
              suggestedActionFa: { type: 'string' },
              solverActions: {
                type: 'array',
                items: {
                  type: 'object',
                  properties: {
                    type: { type: 'string', enum: SHIFT_SOLVER_ACTION_TYPES.filter(t => t !== 'answer_only') },
                    category: { type: 'string', enum: ['', 'fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern'] },
                    scope: { type: 'string', enum: ['', 'nurse', 'novice', 'tarhi', 'regular', 'senior', 'head_staff', 'group1', 'group2', 'group3', 'group4', 'group5', 'combined', 'supervisors', 'all'] },
                    nurseId: { type: 'string' },
                    otherNurseId: { type: 'string' },
                    dayStart: { type: 'integer' },
                    dayEnd: { type: 'integer' },
                    shift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF', ''] },
                    amount: { type: 'integer' },
                    reasonFa: { type: 'string' }
                  },
                  required: ['type', 'reasonFa']
                }
              }
            },
            required: ['severity', 'category', 'titleFa', 'detailFa', 'nurseIds', 'days', 'suggestedActionFa']
          }
        },
        recommendedActions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: SHIFT_SOLVER_ACTION_TYPES.filter(t => t !== 'answer_only') },
              category: { type: 'string', enum: ['', 'fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern'] },
              scope: { type: 'string', enum: ['', 'nurse', 'novice', 'tarhi', 'regular', 'senior', 'head_staff', 'group1', 'group2', 'group3', 'group4', 'group5', 'combined', 'supervisors', 'all'] },
              nurseId: { type: 'string' },
              otherNurseId: { type: 'string' },
              dayStart: { type: 'integer' },
              dayEnd: { type: 'integer' },
              shift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF', ''] },
              amount: { type: 'integer' },
              reasonFa: { type: 'string' }
            },
            required: ['type', 'reasonFa']
          }
        },
        proposedChanges: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              findingIndex: { type: 'integer' },
              nurseId: { type: 'string' },
              dayNum: { type: 'integer' },
              newShift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF'] },
              swapWithNurseId: { type: 'string' },
              swapWithNewShift: { type: 'string' },
              reasonFa: { type: 'string' }
            },
            required: ['findingIndex', 'nurseId', 'dayNum', 'newShift', 'reasonFa']
          }
        },
        nurseSpotlight: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              nurseId: { type: 'string' },
              nurseName: { type: 'string' },
              tone: { type: 'string', enum: ['risk', 'watch', 'good'] },
              noteFa: { type: 'string' }
            },
            required: ['nurseId', 'nurseName', 'tone', 'noteFa']
          }
        },
        followUpAnswerFa: { type: 'string' }
      },
      required: ['overallScore', 'verdict', 'verdictLabelFa', 'executiveSummaryFa', 'strengths', 'findings', 'proposedChanges', 'nurseSpotlight', 'followUpAnswerFa']
    };

    const systemInstruction = `تو یک سرپرستار ارشد، باتجربه، دقیق و دلسوز در بیمارستان‌های آموزشی ایران هستی که قبل از امضا و ابلاغ نهایی برنامه شیفت ماهانه، آن را با نگاه انسانی واقعی بررسی و ممیزی می‌کنی.

قواعد دقت، عدم توهم و اختصار:
- فقط از اعداد، نام‌ها، شناسه‌ها (nurseId)، شماره روزها و کدهای شیفت موجود در JSON ورودی استفاده کن؛ هیچ عدد یا خطایی نساز.
- معانی کدهای داخلی: M=صبح(D)، E=عصر(E)، N=شب(N)، L=لانگ، ED=صبح-عصر، DN=صبح-شب، EN=عصر-شب، DEN=سه‌شیفت، OFF=آف.
- قاعده حیاتی استراحت پس از شب: اگر metrics.restAfterNightViolations === 0 و آرایه restViolations خالی است، هیچ خطای «نقض استراحت پس از شب» گزارش نکن! همچنین در حالت no_day_after، شب پشت‌سرهم (N→N) کاملاً مجاز است. اگر metrics.reverseED === 0 است، هیچ خطای «چرخش معکوس E→D» گزارش نکن.
- قاعده حیاتی پرستاران کلینیک و خاص:
  * اگر پرستاری manualClinic: 1 یا excludedFromTotals: 1 دارد، ردیف او عمداً برای تصمیم دستی سرپرستار خالی گذاشته شده است؛ هرگز او را به‌عنوان «صفر بودن ساعات کاری» یا خطا در findings یا nurseSpotlight گزارش نکن و پیشنهاد فعال‌سازی خودکار او را نده.
  * اگر پرستاری clinicFixedM: 1 دارد، طبق توافق بخش در روزهای عادی صبح غیرمسئول (D) و فقط در ۲ روز پنج‌شنبه/جمعه عصر مسئول (*E) در سقف maxOT خودش (۲۵ ساعت) است؛ به او تغییر شیفت پیشنهاد نده.
  * اگر پرستاری strictEN: 1 دارد، طبق الگوی خاص بخش فقط شیفت ترکیبی عصر و شب (EN) در سقف maxOT خودش و منحصراً در روزهای allowedDays (در صورت وجود) می‌گیرد؛ به او تغییر شیفت پیشنهاد نده.
- قاعده حیاتی سقف اضافه‌کار: اگر metrics.overCapCount === 0 و پرستاری overCap: 1 ندارد، هرگز نگو که او از سقف مجاز (maxOT) عبور کرده است (حتی اگر مثلا 69.7 از 70 باشد، کاملاً داخل سقف مجاز است). فقط وقتی واقعاً overCap: 1 دارد یا metrics.overCapCount > 0 است، «عبور از سقف» گزارش کن.
- قاعده حیاتی مسئول شیفت (missSup): اگر در flaggedDays موردی missSup دارد (کمبود *E یا *N)، حتماً category را "skill_mix" بگذار (نه "coverage") و nurseIds را خالی [] بگذار (سرپرستار dh1 و استف dh2 شیفت عصر/شب ندارند و هرگز نباید مقصر کمبود *E/*N معرفی شوند).
- وقتی اضافه‌کار پرستاری داخل سقف مجاز خودش (ot <= maxOT و overCap نبودن) است، آن را به عنوان خطای بحرانی گزارش نکن؛ تنها اگر واقعاً نزدیک/عبور از سقف یا عدم تعادل چشمگیر بین هم‌رده‌های قابل‌تغییر وجود دارد با راهکار واقع‌بینانه مطرح کن.
- خستگی/فرسودگی، عدالت شب و تعطیل بین هم‌رده‌ها، ترکیب تجربه و ایمنی بیمار، درخواست‌های ردشده و کمبود نیرو را با لحن فارسی حرفه‌ای و موجز تحلیل کن.
- حداکثر ۵ یافته کلیدی واقعی (findings)، حداکثر ۳ نقطه قوت (strengths) و حداکثر ۳ پرستار در nurseSpotlight بنویس.
- قاعده طلایی هم‌رده‌بودن و سلسله‌مراتب بالینی (خط قرمز مطلق):
  * سرپرستار (head / مثل dh1) و استف یا مسئول دفتر (staff / مثل dh2) فقط و فقط مجاز به جابه‌جایی با یکدیگر هستند (استف فقط با سرپرستار و سرپرستار فقط با استف)! هرگز و حتی در شرایط اضطراری یک پرستار طرحی (novice)، عادی (regular) یا ارشد را با سرپرستار یا استف جابه‌جا نکن!
  * اولویت جابه‌جایی برای بقیه نیروها همیشه هم‌رده است: مسئول شیفت (canSup:1) در اولویت اول با مسئول شیفت، و پرستار عادی/طرحی (canSup:0) با پرستار عادی/طرحی.
  * فقط در شرایط اضطراری که هم‌رده ایمن وجود ندارد، تبادل مسئول شیفت با غیرمسئول مجاز است و آن هم مشروط به اینکه شیفت (*D/*E/*N) هرگز بدون مسئول نماند.
- در proposedChanges فقط اگر تغییر کوچک و کاملاً قانونی (بدون N→M، بدون E→M، با رعایت خط قرمز هم‌رده‌بودن سرپرستار⇄استف، بدون دست‌زدن به manualClinic/clinicFixedM/strictEN و بدون عبور از maxOT شخصی) مطمئنی بیاور (با findingIndex مرتبط)؛ وگرنه آرایه خالی [] بگذار.
- علاوه بر آن، برای هر یافته قابل‌اصلاح در findings[].solverActions (و کل برنامه در recommendedActions) دقیق‌ترین اقدامات استاندارد موتور راه‌حل‌ساز عمیق LNS را بگذار: fix_finding، smooth_fatigue، balance_pure_off، protect_consecutive_work، optimize_fairness_all، balance_nights، balance_holidays، balance_fridays، reduce_ot، fix_supervisor، fix_coverage، fix_long_off، transfer_shift، swap_nurses، set_off_block، clear_nurse_week، pair_coworkers، avoid_coworkers، alternating_weekends، swap_shift_blocks، multi_nurse_rotate.
- اگر سؤال مستقیم مطرح نشده، followUpAnswerFa را رشته خالی "" بگذار.`;

    const flaggedDays = [];
    let normalCoveredDays = 0;
    for (const d of payload.days) {
      const hasShortage = d.gotM < d.reqM || d.gotE < d.reqE || d.gotN < d.reqN;
      const hasIssue = hasShortage || d.missingSup.length > 0 || d.skillRisk || d.isHoliday;
      if (hasIssue) {
        const entry = { d: d.dayNum, dow: d.dow, req: `${d.reqM}/${d.reqE}/${d.reqN}`, got: `${d.gotM}/${d.gotE}/${d.gotN}` };
        if (d.isHoliday) entry.hol = 1;
        if (d.missingSup.length) entry.missSup = d.missingSup;
        if (d.skillRisk) entry.skillRisk = 1;
        flaggedDays.push(entry);
      } else {
        normalCoveredDays++;
      }
    }

    const compactData = {
      ward: payload.ward,
      metrics: payload.metrics,
      restViolations: Array.isArray(payload.restViolations) ? payload.restViolations.slice(0, 20) : [],
      reverseEDList: Array.isArray(payload.reverseEDList) ? payload.reverseEDList.slice(0, 20) : [],
      focus: focusText,
      normalCoveredDays,
      openSlots: payload.openSlots.slice(0, 30),
      flaggedDays: flaggedDays.slice(0, 31),
      nurses: payload.nurses.map(n => {
        const obj = {
          id: n.id,
          name: n.name,
          tier: n.tierLabel || n.tier,
          hrs: n.hours,
          target: n.targetHours,
          ot: n.overtime,
          maxOT: n.maxOT,
          N: n.nights,
          hol: n.holidays,
          maxWork: n.maxConsecWork,
          maxN: n.maxConsecNight,
          row: n.row.map(c => (c === 'OFF' ? '-' : c)).join(',')
        };
        if (n.overCap) obj.overCap = 1;
        if (n.deficit > 0) obj.def = n.deficit;
        if (n.combinedC > 0) obj.comb = n.combinedC;
        if (n.reqMissDays.length) obj.reqMiss = n.reqMissDays;
        if (n.longOffRuns.length) obj.longOff = n.longOffRuns;
        if (n.exemptNight) obj.exemptN = 1;
        if (n.fixedMorning) obj.fixedM = 1;
        if (n.canSupervise) obj.canSup = 1;
        if (n.tier === 'head' || n.tier === 'staff') obj.roleCode = n.tier;
        if (n.excludedFromTotals) obj.excludedFromTotals = 1;
        if (n.manualClinic) obj.manualClinic = 1;
        if (n.clinicFixedM) obj.clinicFixedM = 1;
        if (n.strictEN) obj.strictEN = 1;
        if (Array.isArray(n.allowedDays) && n.allowedDays.length) obj.allowedDays = n.allowedDays;
        return obj;
      })
    };

    const userParts = [
      `تمرکز ممیزی: ${focusText}`,
      payload.previousSummary ? `خلاصه بررسی قبلی: ${payload.previousSummary}` : '',
      payload.question ? `سؤال مستقیم سرپرستار (در followUpAnswerFa مستقیم پاسخ بده): ${payload.question}` : '',
      `داده دقیق برنامه (روز ۱ تا ${maxDayNum}؛ در row نشانه - یعنی OFF):\n${JSON.stringify(compactData)}`
    ].filter(Boolean).join('\n\n');

    const modelCandidates = [
      { model: 'gemini-helium', thinking: 'minimal', timeoutMs: 24000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'minimal', timeoutMs: 12000 },
      { model: 'gemini-4-hydrogen', thinking: 'low', timeoutMs: 14000 }
    ];
    const activeCandidates = modelCandidates.filter(spec => !isModelRecentlyFailed(`sup:${spec.model}`));
    const candidatesToTry = activeCandidates.length ? activeCandidates : modelCandidates;
    const clientCtrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) clientCtrl.abort();
    };
    res.on('close', onClose);
    let lastErr = '';
    let lastStatus = 502;

    try {
      for (const apiKey of geminiKeys) {
        if (Date.now() - startedAt > DEADLINE_MS || clientCtrl.signal.aborted) break;
        const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
        for (const spec of candidatesToTry) {
          if (clientCtrl.signal.aborted) break;
          const remaining = DEADLINE_MS - (Date.now() - startedAt);
          if (remaining < 4000) break;
          const callTimeoutMs = Math.min(spec.timeoutMs, remaining);
          try {
            const interaction = await callGeminiInteractionWithTimeout(
              ai,
              {
                model: spec.model,
                store: false,
                system_instruction: systemInstruction,
                input: userParts,
                generation_config: { thinking_level: spec.thinking },
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: supervisorSchema
                }
              },
              callTimeoutMs,
              spec.model,
              clientCtrl.signal
            );
            const outText = interaction?.output_text
              || interaction?.steps?.filter(s => s.type === 'model_output').map(s => (s.content || []).filter(c => c.type === 'text').map(c => c.text).join('')).join('')
              || '';
            if (!outText) {
              lastErr = 'پاسخ خالی از سرویس هوش مصنوعی دریافت شد.';
              continue;
            }
            const parsed = parseLooseJSON(outText);
            if (!parsed || typeof parsed !== 'object' || (!String(parsed.executiveSummaryFa || '').trim() && (!Array.isArray(parsed.findings) || !parsed.findings.length))) {
              lastErr = 'پاسخ ساختاری ناظر هوشمند ناقص بود.';
              console.warn(`[ai-supervisor] ${spec.model} returned empty/invalid structured JSON`);
              continue;
            }
            const report = sanitizeSupervisorReport(parsed, payload.validNurseIds, maxDayNum);
            return res.json({ ok: true, model: spec.model, elapsedMs: Date.now() - startedAt, report });
          } catch (err) {
            if (err?.isClientAbort || clientCtrl.signal.aborted) break;
            const st = Number(err?.status || err?.statusCode || 0);
            const msg = String(err?.message || err).slice(0, 180);
            const isTimeout = isAbortOrTimeoutError(err);
            if (isTimeout) {
              console.log(`[ai-supervisor] ${spec.model} timed out after ${Math.round(callTimeoutMs / 1000)}s; trying fallback`);
            } else {
              console.warn(`[ai-supervisor] ${spec.model} failed (${st || 'err'}): ${msg}`);
            }
            lastErr = formatGeminiErrorFa(msg, st);
            if (st === 401 || st === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
              lastStatus = st || 403;
              break;
            }
            if (st === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
              lastStatus = 429;
              continue;
            }
            if ([400, 404].includes(st)) {
              markModelFailed(`sup:${spec.model}`);
            } else if (isTimeout) {
              markModelFailed(`sup:${spec.model}`, 90 * 1000);
            }
            lastStatus = isTimeout ? 504 : (st >= 400 && st < 600 ? st : 502);
          }
        }
      }
    } finally {
      res.off('close', onClose);
    }
    if (res.writableEnded) return;

    return res.status(lastStatus).json({ ok: false, error: lastErr || 'ارتباط با ناظر هوشمند برقرار نشد.' });
  } catch (err) {
    console.warn('[ai-supervisor] unexpected error:', String(err?.message || err).slice(0, 180));
    return res.status(500).json({ ok: false, error: 'خطای داخلی سرور هنگام ممیزی هوشمند برنامه.' });
  }
});

function sanitizeCommandPayload(body) {
  const src = (body && typeof body === 'object') ? body : {};
  const message = String(src.message || '').trim().slice(0, 1200);
  const rawNurses = Array.isArray(src.nurses) ? src.nurses.slice(0, 40) : [];
  const rawDays = Array.isArray(src.days) ? src.days.slice(0, 31) : [];
  const rawWard = (src.ward && typeof src.ward === 'object') ? src.ward : {};
  const rawHist = Array.isArray(src.history) ? src.history.slice(-8) : [];
  const rawNotes = Array.isArray(src.ruleNotes) ? src.ruleNotes.slice(0, 20) : [];

  const validNurseIds = new Set();
  const nurses = rawNurses.map(n => {
    const id = String(n?.id || '').trim().slice(0, 40);
    if (!id) return null;
    validNurseIds.add(id);
    const cSrc = (n?.counts && typeof n.counts === 'object') ? n.counts : {};
    const counts = {
      M: Math.round(clampNum(cSrc.M, 0, 31, 0)),
      E: Math.round(clampNum(cSrc.E, 0, 31, 0)),
      N: Math.round(clampNum(cSrc.N, 0, 31, 0)),
      ED: Math.round(clampNum(cSrc.ED, 0, 31, 0)),
      DN: Math.round(clampNum(cSrc.DN, 0, 31, 0)),
      EN: Math.round(clampNum(cSrc.EN, 0, 31, 0)),
      OFF: Math.round(clampNum(cSrc.OFF, 0, 31, 0))
    };
    return {
      id,
      name: String(n?.name || id).trim().slice(0, 60),
      tier: String(n?.tierLabel || n?.tier || '').trim().slice(0, 30),
      emp: String(n?.employmentType || '').trim().slice(0, 20),
      grp: Number.isFinite(Number(n?.habitGroup)) ? Math.round(clampNum(n.habitGroup, 0, 6, 0)) : 0,
      sup: n?.canSupervise ? 1 : 0,
      comb: n?.allowCombined ? 1 : 0,
      longW: n?.longWorker ? 1 : 0,
      ot: Number(clampNum(n?.ot, 0, 300, 0).toFixed(1)),
      maxOT: Number(clampNum(n?.maxOT, 0, 300, 120).toFixed(1)),
      nights: Math.round(clampNum(n?.nights, 0, 31, 0)),
      holidays: Math.round(clampNum(n?.holidays, 0, 31, 0)),
      pureOff: Math.round(clampNum(n?.pureOff, 0, 31, counts.OFF)),
      counts,
      manualClinic: n?.manualClinic ? 1 : 0,
      clinicFixedM: n?.clinicFixedM ? 1 : 0,
      strictEN: n?.strictEN ? 1 : 0,
      fixedM: n?.fixedMorning ? 1 : 0,
      exemptN: n?.exemptNight ? 1 : 0,
      prefFriOff: n?.preferFridaysOff ? 1 : 0,
      maxM: n?.maxMorningMonth !== null && n?.maxMorningMonth !== undefined ? Math.round(clampNum(n.maxMorningMonth, 0, 31, 0)) : null,
      maxE: n?.maxEveningMonth !== null && n?.maxEveningMonth !== undefined ? Math.round(clampNum(n.maxEveningMonth, 0, 31, 0)) : null,
      allowedDays: Array.isArray(n?.allowedDays) ? n.allowedDays.map(x => String(x || '').slice(0, 20)).slice(0, 7) : []
    };
  }).filter(Boolean);

  const days = rawDays.map(d => ({
    d: Math.round(clampNum(d?.dayNum, 1, 31, 1)),
    dow: String(d?.dow || '').trim().slice(0, 16),
    dowIdx: Number.isInteger(Number(d?.dowIdx)) ? Math.round(clampNum(d.dowIdx, 0, 6, 0)) : 0,
    hol: d?.isHoliday ? 1 : 0
  }));

  const history = rawHist.map(h => ({
    role: h?.role === 'assistant' ? 'assistant' : 'user',
    text: String(h?.text || '').trim().slice(0, 360)
  })).filter(h => h.text);

  const ruleNotes = rawNotes.map(s => String(s || '').trim().slice(0, 200)).filter(Boolean);

  return {
    message,
    nurses,
    validNurseIds,
    days,
    maxDayNum: days.reduce((mx, d) => Math.max(mx, d.d), 30),
    ward: {
      name: String(rawWard.name || 'بخش پرستاری').trim().slice(0, 80),
      maxConsecWork: Math.round(clampNum(rawWard.maxConsecWork, 1, 14, 5)),
      maxConsecNights: Math.round(clampNum(rawWard.maxConsecNights, 1, 7, 2)),
      maxConsecOff: Math.round(clampNum(rawWard.maxConsecOff, 0, 7, 2)),
      restAfterNight: rawWard.restAfterNight === false ? 0 : 1,
      forbidED: rawWard.forbidED === false ? 0 : 1,
      modallalMaxE: Math.round(clampNum(rawWard.modallalMaxE, 0, 15, 3)),
      clinicManualOnly: rawWard.clinicManualOnly ? 1 : 0,
      restrictCombinedToGroup5: rawWard.restrictCombinedToGroup5 ? 1 : 0,
      legalOtCap: Math.round(clampNum(rawWard.legalOtCap, 40, 200, 120))
    },
    ruleNotes,
    history,
    lastContext: (src.lastContext && typeof src.lastContext === 'object') ? {
      nurseIds: Array.isArray(src.lastContext.nurseIds) ? src.lastContext.nurseIds.map(x => String(x || '').slice(0, 40)).filter(id => validNurseIds.has(id)).slice(0, 8) : [],
      dayNums: Array.isArray(src.lastContext.dayNums) ? src.lastContext.dayNums.map(Number).filter(d => Number.isInteger(d) && d >= 1 && d <= 31).slice(0, 12) : [],
      shift: String(src.lastContext.shift || '').trim().toUpperCase().slice(0, 6),
      summaryFa: String(src.lastContext.summaryFa || '').trim().slice(0, 240)
    } : null
  };
}

function sanitizeCommandResult(raw, validNurseIds, maxDayNum) {
  const src = (raw && typeof raw === 'object') ? raw : {};
  const actions = (Array.isArray(src.actions) ? src.actions : [])
    .slice(0, 12)
    .map(a => sanitizeShiftActionItem(a, validNurseIds, maxDayNum))
    .filter(a => a.type !== 'answer_only' || a.reasonFa);
  const modeRaw = String(src.solverMode || '').trim().toLowerCase();
  const solverMode = SHIFT_SOLVER_MODES_SET.has(modeRaw) ? modeRaw : 'balanced';

  return {
    assistantSummaryFa: String(src.assistantSummaryFa || 'درخواست تحلیل شد و برای پیش‌نمایش بررسی می‌شود.').trim().slice(0, 600),
    answerFa: String(src.answerFa || '').trim().slice(0, 1200),
    solverMode,
    actions
  };
}

app.post('/api/shift/ai-command', async (req, res) => {
  setRestrictedShiftCors(req, res);
  const startedAt = Date.now();
  const DEADLINE_MS = 48000;
  try {
    if (!checkShiftRateLimit(req, 'ai-command', 24, 60000)) {
      return res.status(429).json({ ok: false, error: 'تعداد دستورهای ارسالی زیاد است؛ لطفاً چند ثانیه صبر کنید.' });
    }
    if (!await checkShiftAiAuthorization(req)) {
      const st = getShiftAiPasscodeState();
      return res.status(401).json({ ok: false, needsAuth: true, authConfigured: st.configured, error: 'برای اجرای دستورهای هوشمند سرپرستار، رمز عبور را وارد کنید.' });
    }
    const geminiKeys = getGeminiKeys();
    if (!geminiKeys.length) {
      return res.status(503).json({ ok: false, error: 'کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است.' });
    }

    const payload = sanitizeCommandPayload(req.body);
    if (!payload.message) {
      return res.status(400).json({ ok: false, error: 'لطفاً دستور مورد نظر خود را به فارسی بنویسید.' });
    }
    if (!payload.nurses.length || !payload.days.length) {
      return res.status(400).json({ ok: false, error: 'ابتدا یک برنامه شیفت تولید کنید.' });
    }

    const commandSchema = {
      type: 'object',
      properties: {
        assistantSummaryFa: { type: 'string' },
        answerFa: { type: 'string' },
        solverMode: { type: 'string', enum: SHIFT_SOLVER_MODES },
        actions: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              type: {
                type: 'string',
                enum: SHIFT_SOLVER_ACTION_TYPES
              },
              category: { type: 'string', enum: ['', 'fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern'] },
              scope: {
                type: 'string',
                enum: ['', 'nurse', 'novice', 'tarhi', 'regular', 'senior', 'head_staff', 'group1', 'group2', 'group3', 'group4', 'group5', 'combined', 'supervisors', 'all']
              },
              nurseId: { type: 'string' },
              otherNurseId: { type: 'string' },
              nurseIds: { type: 'array', items: { type: 'string' } },
              days: { type: 'array', items: { type: 'integer' } },
              dayStart: { type: 'integer' },
              dayEnd: { type: 'integer' },
              otherDay: { type: 'integer' },
              weekdays: { type: 'array', items: { type: 'integer' } },
              holidaysOnly: { type: 'boolean' },
              weekIndex: { type: 'integer' },
              shift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF', ''] },
              fromShift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF', ''] },
              amount: { type: 'integer' },
              delta: { type: 'integer' },
              mode: { type: 'string', enum: ['', 'min', 'max', 'exact'] },
              offMode: { type: 'string', enum: ['', 'pure', 'total'] },
              condition: {
                type: 'object',
                properties: {
                  type: { type: 'string', enum: ['', 'if_shift', 'if_not_shift', 'if_ot_below', 'if_ot_above', 'if_holiday', 'if_count_above', 'if_count_below'] },
                  nurseId: { type: 'string' },
                  dayNum: { type: 'integer' },
                  shift: { type: 'string', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'OFF', ''] },
                  value: { type: 'number' }
                }
              },
              explicitOverrideSpecial: { type: 'boolean' },
              reasonFa: { type: 'string' }
            },
            required: ['type', 'reasonFa']
          }
        }
      },
      required: ['assistantSummaryFa', 'answerFa', 'actions']
    };

    const systemInstruction = `تو مغز مترجم و برنامه‌ریز ارشد دستورات فارسی سرپرستار بیمارستان (بخش قلب مردان دکتر حشمت / بهره‌وری پرستاری ایران) هستی.
وظیفه تو تبدیل دقیق هر دستور فارسی (فردی، گروهی، نسبی، عددی، تاریخی، بی‌تاریخ، هفتگی، ترکیبی و شرطی) به آرایه‌ای از actions استاندارد است تا موتور زنجیره جابه‌جایی ۴سطحی آن‌ها را به‌صورت قطعی و ایمن روی ماتریس برنامه شبیه‌سازی کند.

═══ دفترچه کامل قوانین بخش (همیشه در ذهنت نگه دار) ═══
۱. قوانین ایمنی بالینی سخت:
   - ممنوعیت مطلق عصر→صبح (E→D / ED→M / EN→M).
   - استراحت اجباری پس از شب: بعد از N/DN/EN روز بعد باید OFF باشد.
   - سقف روزهای کاری متوالی (maxConsecWork)، سقف شب‌های متوالی (maxConsecNights)، و سقف آف متوالی بدون درخواست (maxConsecOff = معمولاً ۲ روز).
   - قفل‌های دستی و مرخصی اجباری پرسنل، حداقل پوشش شیفت روزانه، و اولویت مسئولین شیفت (*E / *N / *D).
۲. قانون بهره‌وری و اضافه‌کار:
   - اضافه‌کار فردی ≤ maxOT، سقف قانونی ۱۲۰ ساعت. اولویت کنترل: سرپرستار/کارشناس مسئول (head/staff) با اضافه‌کار کم/صفر؛ بار اضافه‌کار روی نیروهای طرحی/کم‌سابقه/شیفت ترکیبی (novice/longWorker).
   - وقتی جابه‌جایی با سقف اضافه‌کار تداخل دارد، موتور خودکار ابتدا جابه‌جایی هم‌وزن و ۲روزه بدون عبور از سقف را امتحان می‌کند و فقط در صورت اجبار هشدار می‌دهد.
۳. قوانین ۶ گروه و پرستاران ویژه بخش دکتر حشمت (در صورت وجود در فهرست nurses):
   - گروه ۱ (صبح‌کار ثابت/معاف از شب): سکینه مولائی ویشکائی (dh1، سرپرستار، صبح ثابت، معاف شب، ترجیح جمعه آف)، لیلا مبرهن یکتا (dh2، صبح ثابت، معاف شب)، مهسا پورشادمان (dh10، ME، معاف شب، ترجیح جمعه آف، حداکثر ۴ عصر).
   - گروه ۲: محمود آرزومندی (dh3، ME، معاف شب، تمرکز عصر، حداکثر ۴ صبح).
   - گروه ۳: ایوب بهاری (dh4، MEN، تمرکز شب، حداکثر ۲ صبح و ۳ عصر).
   - گروه ۴ (مسئولین شیفت): سیده شیوا سید مدلل کار (dh5، ME، مسئول *E، دقیقاً ۳ عصر / modallalMaxE)، معصومه خرسند بنکدهی (dh6، MEN، مسئول *E/*N، حداقل ۱ صبح)، سیده هانیه درندی شیرکوهی (dh9، MEN، مسئول *E/*N)، فتانه خلیلی (dh11، MEN، مسئول *E/*N، حداکثر ۴ صبح).
   - کلینیک: سیده مریم زبردست (dh8، clinicFixedM، فقط ۲ شیفت عصر *E در پنج‌شنبه یا جمعه و باقی صبح غیرمسئول، معاف شب)، سیده سمانه جلالی اصلی چکوسری (dh12، clinicNurse، در حالت کلینیک دستی خالی می‌ماند مگر دستور صریح).
   - گروه ۵ (شیفت‌های ترکیبی ED/DN/EN): اشکان کرمی چروده (dh7، strictOnlyCombinedEN، فقط EN، فقط روزهای یکشنبه=1، چهارشنبه=4، پنج‌شنبه=5، ۷ تا ۸ عدد، سقف ۱۱۰ ساعت)، مرتضی شکوری زارع (dh13)، حسین هژبر سروندانی (dh14، دارای صلاحیت مسئولیت)، آیدین شفقت رودسری (dh15)، محمدمهدی محمدی (dh16)، علی محمدی (dh17).
   - نکته حیاتی تطبیق نام: «محمدمهدی محمدی» = dh16، «علی محمدی» = dh17، «آیدین شفقت» = dh15، «هژبر» = dh14، «شکوری» = dh13، «کرمی» = dh7، «زبردست» = dh8، «مدلل» = dh5، «خرسند» = dh6، «جلالی» = dh12.
   - اگر سرپرستار صراحتاً نام پرستار خاص را آورده و شکستن/تغییر قانون خود آن پرستار را خواسته، explicitOverrideSpecial: true بگذار؛ در غیر این صورت حتماً false بگذار تا قانونش حفظ شود!
۴. قاعده طلایی هم‌رده‌بودن در جایگزینی و جابه‌جایی (خط قرمز بالینی مطلق):
   - سرپرستار (head / dh1 سکینه مولائی ویشکائی) و استف (staff / dh2 لیلا مبرهن یکتا) فقط و فقط مجاز به جابه‌جایی با یکدیگر هستند (استف فقط با سرپرستار)! هرگز یک پرستار طرحی (novice)، عادی (regular) یا ارشد را با سرپرستار یا استف جایگزین یا جابه‌جا نکن!
   - اولویت جابه‌جایی در تمام اقدامات (انتقال، جابه‌جایی، شکستن آف متوالی، متعادل‌سازی و کاهش اضافه‌کار): اول هم‌رده‌های دقیق (مسئول شیفت sup:1 با مسئول شیفت sup:1، عادی/طرحی با هم‌رده خودش).
   - فقط در شرایط اضطراری و نبود هم‌رده ایمن، جابه‌جایی مسئول با عادی مجاز است، به شرط اینکه هیچ شیفتی (*D / *E / *N) بدون مسئول باقی نماند.

═══ کدهای شیفت و روزهای هفته ═══
- کد شیفت: صبح/D=M، عصر/E=E، شب/N=N، لانگ/L=L، صبح و عصر=ED، صبح و شب=DN، عصر و شب=EN، آف/مرخصی/استعلاجی=OFF.
- شاخص روز هفته (weekdays): 0=شنبه، 1=یکشنبه، 2=دوشنبه، 3=سه‌شنبه، 4=چهارشنبه، 5=پنج‌شنبه، 6=جمعه. (از جدول days و فیلد dowIdx استفاده کن).
- دامنه‌های گروهی (scope): nurse (فرد)، novice یا tarhi (طرحی/کم‌سابقه)، regular (عادی/پیمانی)، senior (ارشد)، head_staff (سرپرستار و مسئول دفتر)، group1..group5 (گروه‌های ۱ تا ۵)، combined (مجاز به شیفت ترکیبی)، supervisors (مسئولین شیفت)، all (کل بخش).

═══ انواع کامل اقدامات (actions) ═══
۱. فردی و تاریخی:
   - set_shift: دادن shift به nurseId در روز dayStart تا dayEnd (اگر dayStart=0، موتور بهترین روز ایمن را انتخاب می‌کند).
   - set_off: آف کردن nurseId در روز dayStart تا dayEnd.
   - apply_leave: مرخصی/استعلاجی بازه‌ای برای nurseId در dayStart تا dayEnd.
   - swap_days: جابه‌جایی روز dayStart و otherDay در برنامه nurseId.
۲. هفتگی و الگویی:
   - set_weekday_rule: تنظیم shift (مثل OFF یا E یا N یا EN) برای nurseId یا scope در روزهای weekdays (مثل جمعه‌ها=[6] یا یکشنبه/پنج‌شنبه=[1,5])؛ قابل محدودسازی با holidaysOnly یا weekIndex (1..5، یا 0=کل ماه).
   - set_off_pattern: الگوی آف/توزیع مثل «هر هفته یک روز آف در پنج‌شنبه» یا «حداکثر ۲ آف پشت هم» یا «هفته اول ۲ آف». (fromShift/shift/weekdays/weekIndex/amount).
۳. نسبی، عددی، تبدیلی و سقف:
   - set_shift_count: رساندن تعداد دقیق ماهانه shift برای nurseId (یا scope) به amount (مثلاً «۸ تا صبح» -> amount:8).
   - adjust_shift_count: افزایش/کاهش نسبی تعداد shift برای nurseId به مقدار delta (مثلاً «۳ صبح بیشتر» -> delta:3، «۲ شب کمتر» -> delta:-2).
   - convert_shift_type: تبدیل amount عدد از fromShift به shift در برنامه nurseId یا scope (مثلاً «۲ تا عصر علی را به صبح تبدیل کن» -> fromShift:'E', shift:'M', amount:2).
   - cap_shift_count: تعیین سقف/کف ماهانه (mode:'max' یا 'min' یا 'exact') برای shift روی nurseId یا scope (مثلاً «هیچ طرحی بیشتر از ۷ شب نداشته باشد» -> scope:'tarhi', shift:'N', amount:7, mode:'max').
۴. انتقال و جابه‌جایی:
   - transfer_shift: انتقال amount عدد shift از nurseId به otherNurseId در dayStart (یا اگر تاریخ مشخص نشده dayStart:0 تا موتور زنجیره ایمن ۱روزه/۲روزه/واسطه۳نفره بسازد).
   - swap_nurses: جابه‌جایی شیفت روز dayStart (و در صورت نیاز otherDay) بین nurseId و otherNurseId.
۵. گروهی و تعادل‌بخش:
   - bulk_assign: تنظیم/افزودن/کاهش دسته‌جمعی shift در scope و روزهای dayStart..dayEnd یا weekdays یا holidaysOnly (با delta یا amount).
   - group_balance: متعادل‌سازی عادلانه shift (یا کل ساعات با shift:'') در محدوده scope (مثلاً «شب‌کاری طرحی‌ها متعادل شود»).
   - balance_nights: متعادل‌سازی شب‌کاری کل هم‌رده‌ها (یا scope).
   - balance_holidays: متعادل‌سازی شیفت‌های تعطیل و رسمی (یا scope).
   - balance_fridays: متعادل‌سازی جمعه‌ها (یا scope).
   - reduce_ot: کاهش اضافه‌کار nurseId یا scope یا بیشترین اضافه‌کارهای بخش (amount=تعداد شیفت).
   - reduce_nights: کاهش شب‌های nurseId (اگر otherNurseId مشخص است حتماً از transfer_shift استفاده کن).
۵ب. اقدامات ترکیبی و زنجیره‌ای پیشرفته:
   - pair_coworkers: هم‌شیفت کردن nurseId و otherNurseId در amount روز (یا بازه dayStart..dayEnd).
   - avoid_coworkers: جداکردن/عدم هم‌شیفتی nurseId و otherNurseId در طول ماه یا بازه dayStart..dayEnd.
   - set_off_block: ایجاد بلوک آف پیوسته به طول amount روز (پیش‌فرض ۳، یا dayStart..dayEnd) برای nurseId.
   - alternating_weekends: یک‌درمیان کردن جمعه‌ها/پنج‌شنبه‌ها برای nurseId (و در صورت نیاز otherNurseId) با حفظ تعادل.
   - swap_shift_blocks: جابه‌جایی کل بلوک روزهای dayStart..dayEnd (به طول amount) بین nurseId و otherNurseId.
   - protect_consecutive_work: شکستن تمام توالی‌های کار پشت‌سرهم بیش از amount روز برای nurseId یا scope یا کل بخش.
   - multi_nurse_rotate: چرخش ۳ تا ۶ نفره روی روز dayStart (یا shift مشخص) با لیست nurseIds (یا انتخاب خودکار هم‌رده‌ها).
   - optimize_fairness_all: بهینه‌سازی هم‌زمان امتیاز عدالت (آف خالص، شب، جمعه، تعطیل و اضافه‌کار) در محدوده scope یا کل بخش.
   - balance_pure_off: متعادل‌سازی اختصاصی آف خالص (بدون استراحت پساشب) بین هم‌رده‌ها در scope یا کل بخش.
   - smooth_fatigue: رفع خستگی و شکستن شب‌های یک‌درمیان و کار متوالی طولانی (amount=سقف کار متوالی، پیش‌فرض ۴).
   - clear_nurse_week: آزادسازی کامل یک هفته برای nurseId (با weekIndex یا dayStart) و جایگزینی هم‌رده‌ها با موتور LNS.
   - fix_finding: اصلاح مستقیم یک یافته ممیزی با category و nurseIds/days.
   - سطح آزادی موتور (solverMode): برای دستورات ساده 'balanced'، برای جابه‌جایی‌های بسیار حساس و کم‌تغییر 'strict'، برای دستورات سخت/چندنفره/پیچیده 'creative' (فعال‌سازی کامل جستجوی عمیق LNS)، و فقط اگر کاربر صراحتاً اجازه تعدیل سقف نرم داد 'relax_soft'.
۶. ایمنی، ترمیم و پرسش:
   - fix_supervisor: تکمیل مسئول شیفت (*E/*N/*D) در روز dayStart یا کل ماه (dayStart=0).
   - fix_long_off: شکستن آف‌های متوالیِ بیش از maxConsecOff روز بدون درخواست (کل بخش یا nurseId یا scope).
   - fix_coverage: بستن کسری نیرو در dayStart یا کل ماه.
   - rebalance_month: بهینه‌سازی متعادل کل ماه.
   - answer_only: فقط اگر کاربر صرفاً سؤال تحلیلی پرسیده و هیچ تغییری نخواسته.

═══ شرط‌های پیش‌نیاز (condition) ═══
اگر بخشی از دستور مشروط است (مثل «اگر خرسند روز ۱۵ شب بود، بهاری را آف نکن» یا «فقط اگر اضافه‌کار علی زیر ۱۰۰ بود یک شب بده»)، فیلد condition را پر کن:
- if_shift / if_not_shift: بررسی اینکه nurseId در dayNum برابر/مخالف shift است.
- if_ot_below / if_ot_above: بررسی اینکه اضافه‌کار nurseId کمتر/بیشتر از value است.
- if_holiday: بررسی تعطیل بودن dayNum.
- if_count_above / if_count_below: بررسی اینکه تعداد شیفت shift برای nurseId بیشتر/کمتر از value است.

═══ قوانین خروجی حیاتی ═══
- قانون طلایی آف خالص: هرگاه سرپرستار درباره تعداد «آف» / «آف خالص» / «مرخصی ماهانه» پرستار صحبت کرد (مثل «آف‌های هژبر را به ۷ برسان» یا «۲ آف بیشتر»)، حتماً از shift: "OFF" و offMode: "pure" (بدون احتساب استراحت اجباری پس از شب؛ از فیلد زنده pureOff استفاده کن) استفاده کن! فقط اگر صراحتاً گفت «کل آف‌ها با استراحت بعد از شب» بگذار offMode: "total". هرگز آف را با M (صبح) اشتباه نگیر!
- قانون طلایی دستورات دوبخشی جایگزینی: اگر سرپرستار گفت «A را روز d آف کن و B را جایگزینش کن»، حتماً فقط یک اقدام transfer_shift با nurseId=A، otherNurseId=B و dayStart=d (یا اگر بازه بود dayStart..dayEnd) برگردان؛ هرگز دو اقدام متناقض نساز که بخش دوم از دست برود!
- قانون ارجاع به پیام قبلی: اگر سرپرستار گفت «حالا علی را بگذار جایش» یا «همون روز» یا «اونو»، حتماً از lastContext و history استفاده کن و nurseId/otherNurseId/dayStart/shift را کامل و صریح پر کن.
- هرگز نگو «نمی‌شود» یا «نمی‌توانم»! همیشه بهترین actions را تولید کن.
- در assistantSummaryFa هرگز ننویس «اعمال شد» یا «انجام شد» یا «اعمال می‌شود»؛ فقط بنویس چه تغییراتی «برای پیش‌نمایش و بررسی آماده می‌شود».
- در دستورات چندبخش، همه اقدامات را به ترتیب منطقی در actions قرار بده (حداکثر ۱۲ اقدام).`;

    const dowShort = ['ش', 'ی', 'د', 'س', 'چ', 'پ', 'ج'];
    const compactDays = payload.days.map(d => `${d.dayNum}:${dowShort[d.dowIdx] || d.dow}${d.isHoliday ? '*' : ''}`).join(' ');
    const compactNurses = payload.nurses.map(n => {
      const o = { id: n.id, name: n.name, tier: n.tierLabel, g: n.habitGroup || 0, ot: n.ot, maxOT: n.maxOT, pureOff: n.pureOff, c: n.counts };
      if (n.canSupervise) o.sup = 1;
      if (n.manualClinic) o.manualClinic = 1;
      if (n.clinicFixedM) o.clinicFixedM = 1;
      if (n.strictEN) o.strictEN = 1;
      if (n.fixedMorning) o.fixedM = 1;
      if (n.exemptNight) o.noN = 1;
      if (n.allowedDays?.length) o.days = n.allowedDays;
      return o;
    });
    const userInput = [
      payload.lastContext && (payload.lastContext.nurseIds?.length || payload.lastContext.dayNums?.length)
        ? `زمینه آخرین پیش‌نمایش/اقدام: ${JSON.stringify(payload.lastContext)}`
        : '',
      payload.history.length ? `گفت‌وگوی قبلی:\n${payload.history.slice(-4).map(h => `${h.role === 'user' ? 'سرپرستار' : 'دستیار'}: ${h.text}`).join('\n')}` : '',
      `تنظیمات بخش: ${JSON.stringify(payload.ward)}`,
      payload.ruleNotes.length ? `قوانین فعال:\n- ${payload.ruleNotes.join('\n- ')}` : '',
      `تقویم ماه (* = تعطیل، 0=ش تا 6=ج): ${compactDays}`,
      `پرستاران (pureOff=آف خالص بدون استراحت بعد از شب): ${JSON.stringify(compactNurses)}`,
      `دستور سرپرستار: «${payload.message}»`
    ].filter(Boolean).join('\n\n');

    const modelCandidates = [
      { model: 'gemini-helium', thinking: 'minimal', timeoutMs: 18000 },
      { model: 'gemini-3.5-flash-lite', thinking: 'minimal', timeoutMs: 12000 },
      { model: 'gemini-4-hydrogen', thinking: 'low', timeoutMs: 14000 }
    ];
    const activeCandidates = modelCandidates.filter(spec => !isModelRecentlyFailed(`cmd:${spec.model}`));
    const candidatesToTry = activeCandidates.length ? activeCandidates : modelCandidates;
    const clientCtrl = new AbortController();
    const onClose = () => {
      if (!res.writableEnded) clientCtrl.abort();
    };
    res.on('close', onClose);
    let lastErr = '';
    let lastStatus = 502;

    try {
      for (const apiKey of geminiKeys) {
        if (Date.now() - startedAt > DEADLINE_MS || clientCtrl.signal.aborted) break;
        const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
        for (const spec of candidatesToTry) {
          if (clientCtrl.signal.aborted) break;
          const remaining = DEADLINE_MS - (Date.now() - startedAt);
          if (remaining < 3500) break;
          const callTimeoutMs = Math.min(spec.timeoutMs, remaining);
          try {
            const interaction = await callGeminiInteractionWithTimeout(
              ai,
              {
                model: spec.model,
                store: false,
                system_instruction: systemInstruction,
                input: userInput,
                generation_config: { thinking_level: spec.thinking },
                response_format: {
                  type: 'text',
                  mime_type: 'application/json',
                  schema: commandSchema
                }
              },
              callTimeoutMs,
              spec.model,
              clientCtrl.signal
            );
            const outText = interaction?.output_text
              || interaction?.steps?.filter(s => s.type === 'model_output').map(s => (s.content || []).filter(c => c.type === 'text').map(c => c.text).join('')).join('')
              || '';
            if (!outText) {
              lastErr = 'پاسخ خالی از سرویس هوش مصنوعی دریافت شد.';
              continue;
            }
            const parsed = parseLooseJSON(outText);
            if (!parsed || typeof parsed !== 'object') {
              lastErr = 'ساختار دستور دریافت‌شده از هوش مصنوعی کامل نبود.';
              continue;
            }
            const command = sanitizeCommandResult(parsed, payload.validNurseIds, payload.maxDayNum);
            return res.json({ ok: true, model: spec.model, elapsedMs: Date.now() - startedAt, command });
          } catch (err) {
            if (err?.isClientAbort || clientCtrl.signal.aborted) break;
            const st = Number(err?.status || err?.statusCode || 0);
            const msg = String(err?.message || err).slice(0, 180);
            const isTimeout = isAbortOrTimeoutError(err);
            if (isTimeout) {
              console.log(`[ai-command] ${spec.model} timed out after ${Math.round(callTimeoutMs / 1000)}s; trying fallback`);
            } else {
              console.warn(`[ai-command] ${spec.model} failed (${st || 'err'}): ${msg}`);
            }
            lastErr = formatGeminiErrorFa(msg, st);
            if (st === 401 || st === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) {
              lastStatus = st || 403;
              break;
            }
            if (st === 429 || /RESOURCE_EXHAUSTED/i.test(msg)) {
              lastStatus = 429;
              continue;
            }
            if ([400, 404].includes(st)) {
              markModelFailed(`cmd:${spec.model}`);
            } else if (isTimeout) {
              markModelFailed(`cmd:${spec.model}`, 90 * 1000);
            }
            lastStatus = isTimeout ? 504 : (st >= 400 && st < 600 ? st : 502);
          }
        }
      }
    } finally {
      res.off('close', onClose);
    }
    if (res.writableEnded) return;

    return res.status(lastStatus).json({ ok: false, error: lastErr || 'ارتباط با دستیار فرمان هوشمند برقرار نشد.' });
  } catch (err) {
    console.warn('[ai-command] unexpected error:', String(err?.message || err).slice(0, 180));
    return res.status(500).json({ ok: false, error: 'خطای داخلی سرور هنگام تفسیر دستور هوشمند.' });
  }
});

// =========================================================================
// Shift Planner Voice Studio: Dedicated v1beta Audio Transcription (gemini-3.5-transcribe)
// =========================================================================
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm', 'audio/mp4', 'audio/ogg', 'audio/wav', 'audio/mpeg', 'audio/mp3', 'audio/aac', 'audio/x-m4a'
]);
const audioAiClients = new Map();
const liveAiClients = new Map();

function getAudioAiClient(apiKey) {
  let client = audioAiClients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    audioAiClients.set(apiKey, client);
  }
  return client;
}

function getLiveAiClient(apiKey) {
  let client = liveAiClients.get(apiKey);
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    liveAiClients.set(apiKey, client);
  }
  return client;
}

async function checkShiftVoiceAuth(req, tokenOverride = '') {
  if (await checkShiftAiAuthorization(req)) return true;
  if (tokenOverride) {
    const fakeReq = { ...req, headers: { ...req.headers, authorization: `Bearer ${tokenOverride}` } };
    if (await checkShiftAiAuthorization(fakeReq)) return true;
  }
  if (await checkApiAuthorization(req, tokenOverride)) return true;
  return false;
}

app.post('/api/shift/transcribe', async (req, res) => {
  setRestrictedShiftCors(req, res);
  const startedAt = Date.now();
  try {
    if (!checkShiftRateLimit(req, 'ai-transcribe', 24, 60000)) {
      return res.status(429).json({ ok: false, error: 'تعداد درخواست‌های صوتی زیاد است؛ لطفاً چند لحظه صبر کنید.' });
    }
    if (!await checkShiftVoiceAuth(req)) {
      const st = getShiftAiPasscodeState();
      return res.status(401).json({
        ok: false,
        needsAuth: true,
        authConfigured: st.configured,
        error: 'برای تبدیل صوت فارسی به دستور، رمز عبور ناظر هوشمند را وارد کنید.'
      });
    }
    const geminiKeys = getGeminiKeys();
    if (!geminiKeys.length) {
      return res.status(503).json({ ok: false, error: 'کلید سرویس هوش مصنوعی روی سرور تنظیم نشده است.' });
    }
    const rawAudio = String(req.body?.audioBase64 || '').trim();
    const rawMime = String(req.body?.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const hintNames = Array.isArray(req.body?.nurseNames)
      ? req.body.nurseNames.slice(0, 35).map(x => String(x || '').trim()).filter(Boolean).join('، ')
      : '';
    if (!rawAudio) {
      return res.status(400).json({ ok: false, error: 'فایل صوتی خالی است؛ لطفاً دوباره ضبط کنید.' });
    }
    if (rawAudio.length > 10 * 1024 * 1024) {
      return res.status(413).json({ ok: false, error: 'حجم صدا زیاد است؛ لطفاً دستور را کوتاه‌تر (زیر ۶۰ ثانیه) بیان کنید.' });
    }
    const rawMimeType = ALLOWED_AUDIO_MIMES.has(rawMime) ? rawMime : 'audio/webm';
    const mimeType = rawMimeType === 'audio/x-m4a' ? 'audio/mp4' : rawMimeType;
    const cleanB64 = rawAudio.replace(/^data:[^;]+;base64,/i, '');
    const promptText = [
      'این صدای فارسی یک سرپرستار بیمارستان در مورد برنامه شیفت پرستاری است.',
      'فقط متن دقیق فارسی گفته شده را بدون توضیح اضافه برگردان.',
      'اعداد را دقیق و اصطلاحات شیفت (صبح، عصر، شب، آف، آف خالص، جابه‌جایی، مرخصی، قفل، مسئول شیفت، ترکیبی، ED، DN، EN) را درست بنویس.',
      hintNames ? `نام‌های پرستاران بخش برای دقت بیشتر در نوشتار: ${hintNames}` : ''
    ].filter(Boolean).join('\n');

    const extractTranscriptText = (interaction) => String(
      interaction?.output_text
      || interaction?.steps?.filter(s => s.type === 'model_output').map(s => (s.content || []).filter(c => c.type === 'text').map(c => c.text).join('')).join('')
      || ''
    ).trim();

    let lastErr = '';
    let lastStatus = 502;
    for (const apiKey of geminiKeys) {
      const audioAi = getAudioAiClient(apiKey);
      const candidates = [
        { model: 'gemini-3.5-transcribe', timeoutMs: 20000, useDefaultClient: false },
        { model: 'gemini-helium', timeoutMs: 18000, useDefaultClient: true }
      ];
      for (const cand of candidates) {
        try {
          const client = cand.useDefaultClient
            ? new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } })
            : audioAi;
          const interaction = await callGeminiInteractionWithTimeout(
            client,
            {
              model: cand.model,
              store: false,
              input: [
                { type: 'audio', data: cleanB64, mime_type: mimeType },
                { type: 'text', text: promptText }
              ]
            },
            cand.timeoutMs,
            cand.model
          );
          const text = extractTranscriptText(interaction);
          if (!text) {
            lastErr = 'صدای واضحی تشخیص داده نشد؛ لطفاً نزدیک‌تر به میکروفون صحبت کنید.';
            continue;
          }
          const cleanText = text.slice(0, 1200);
          return res.json({
            ok: true,
            model: cand.model,
            text: cleanText,
            transcript: cleanText,
            elapsedMs: Date.now() - startedAt
          });
        } catch (err) {
          const st = Number(err?.status || err?.statusCode || 0);
          const msg = String(err?.message || err).slice(0, 180);
          const isTimeout = isAbortOrTimeoutError(err);
          console.warn(`[ai-transcribe] ${cand.model} failed (${st || (isTimeout ? 'timeout' : 'err')}): ${msg}`);
          lastErr = formatGeminiErrorFa(msg, st);
          lastStatus = isTimeout ? 504 : (st >= 400 && st < 600 ? st : 502);
          if (st === 401 || st === 403 || /API_KEY_INVALID|PERMISSION_DENIED/i.test(msg)) break;
        }
      }
      if (/API_KEY_INVALID|PERMISSION_DENIED/i.test(lastErr)) break;
    }
    return res.status(lastStatus).json({ ok: false, error: lastErr || 'تبدیل صوت به متن ناموفق بود.' });
  } catch (err) {
    console.warn('[ai-transcribe] unexpected error:', String(err?.message || err).slice(0, 180));
    return res.status(500).json({ ok: false, error: 'خطای داخلی سرور هنگام تبدیل صوت فارسی.' });
  }
});

// =========================================================================
// Shift Planner Phase 3: Secure Internal Room Sync (replaces external worker)
// =========================================================================
const SHIFT_ROOM_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const SHIFT_MAX_ROOMS = 500;
const shiftSyncRooms = new Map();
const shiftRateMap = new Map();

function isValidShiftRoomCode(code) {
  return /^WRD-[A-HJ-NP-Z2-9]{6}$/.test(String(code || '').trim());
}

function hashShiftToken(tok) {
  return crypto.createHash('sha256').update(String(tok || '')).digest('hex');
}

function tokensEqualSafe(aHex, bHex) {
  if (!aHex || !bHex || aHex.length !== bHex.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(aHex, 'hex'), Buffer.from(bHex, 'hex'));
  } catch {
    return false;
  }
}

function checkShiftRateLimit(req, bucket, limit = 60, windowMs = 60000) {
  const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'local').split(',')[0].trim();
  const key = `${bucket}:${ip}`;
  const now = Date.now();
  const rec = shiftRateMap.get(key);
  if (!rec || now > rec.resetAt) {
    if (shiftRateMap.size > 2000) shiftRateMap.clear();
    shiftRateMap.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  rec.count += 1;
  return rec.count <= limit;
}

function pruneShiftRooms() {
  const now = Date.now();
  for (const [k, v] of shiftSyncRooms.entries()) {
    if (!v || now - v.updatedAt > SHIFT_ROOM_TTL_MS) shiftSyncRooms.delete(k);
  }
  while (shiftSyncRooms.size > SHIFT_MAX_ROOMS) {
    const oldestKey = shiftSyncRooms.keys().next().value;
    if (!oldestKey) break;
    shiftSyncRooms.delete(oldestKey);
  }
}

function sanitizeShiftCode(sc) {
  const s = String(sc || '').toUpperCase();
  return ['M', 'E', 'N', 'L', 'OFF'].includes(s) ? s : 'OFF';
}

function sanitizeShiftRoomNurses(raw) {
  if (!Array.isArray(raw)) return [];
  const tiers = new Set(['senior', 'regular', 'novice']);
  return raw.slice(0, 200).map((n, i) => ({
    id: String(n?.id || `n_${i}`).trim().slice(0, 64),
    name: String(n?.name || 'پرستار').trim().slice(0, 60),
    tier: tiers.has(n?.tier) ? n.tier : 'regular',
    targetHours: Math.round(clampNum(n?.targetHours, 20, 300, 160)),
    flags: {
      exemptNight: Boolean(n?.flags?.exemptNight),
      fixedMorning: Boolean(n?.flags?.fixedMorning),
      longWorker: Boolean(n?.flags?.longWorker)
    }
  }));
}

function sanitizeShiftRoomHolidays(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const [k, v] of Object.entries(raw)) {
    const d = Number(k);
    if (Number.isInteger(d) && d >= 1 && d <= 31) out[d] = Boolean(v);
  }
  return out;
}

function sanitizeShiftRoomInvite(raw, roomCode, nurses) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const allowedPeriods = new Set(['month', 'biweekly1', 'biweekly2', 'weekly']);
  const tiers = new Set(['senior', 'regular', 'novice']);
  const tupleNurses = Array.isArray(src.n) && src.n.length
    ? src.n.slice(0, 200).map((arr, i) => [
        String(arr?.[0] || `n_${i}`).slice(0, 64),
        String(arr?.[1] || 'پرستار').trim().slice(0, 60),
        tiers.has(arr?.[2]) ? arr[2] : 'regular'
      ])
    : nurses.map(x => [x.id, x.name, x.tier]);
  return {
    c: roomCode,
    w: String(src.w || 'بخش پرستاری').trim().slice(0, 80),
    y: Math.round(clampNum(src.y, 1404, 1410, 1405)),
    m: Math.round(clampNum(src.m, 1, 12, 1)),
    p: allowedPeriods.has(src.p) ? src.p : 'month',
    h: sanitizeShiftRoomHolidays(src.h),
    n: tupleNurses
  };
}

function sanitizeShiftRoomPublished(raw, validIds) {
  if (!raw || typeof raw !== 'object' || !raw.matrix || typeof raw.matrix !== 'object') return null;
  const cleanMatrix = {};
  for (const [nid, row] of Object.entries(raw.matrix)) {
    if (!validIds.has(nid) || !Array.isArray(row)) continue;
    cleanMatrix[nid] = row.slice(0, 31).map(sanitizeShiftCode);
  }
  return {
    variantId: String(raw.variantId || 'custom').slice(0, 32),
    title: String(raw.title || 'برنامه نهایی').trim().slice(0, 100),
    publishedAt: String(raw.publishedAt || '').trim().slice(0, 30),
    matrix: cleanMatrix
  };
}

function isShiftRoomAdminAuthorized(req, room) {
  const tok = String(req.headers['x-shift-room-token'] || '').trim();
  if (tok && room.adminTokenHash && tokensEqualSafe(hashShiftToken(tok), room.adminTokenHash)) {
    return true;
  }
  return !room.adminTokenHash;
}

app.post('/api/shift/room/:code', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) {
      return res.status(401).json({ ok: false, error: 'احراز هویت معتبر لازم است.' });
    }
    if (!checkShiftRateLimit(req, 'room-upsert', 40, 60000)) {
      return res.status(429).json({ ok: false, error: 'تعداد درخواست‌ها زیاد است؛ کمی صبر کنید.' });
    }
    const code = String(req.params.code || '').trim().toUpperCase();
    if (!isValidShiftRoomCode(code)) {
      return res.status(400).json({ ok: false, error: 'کد اتاق بخش نامعتبر است.' });
    }

    pruneShiftRooms();
    const existing = shiftSyncRooms.get(code);
    let adminTokenToReturn = null;
    if (existing) {
      if (!isShiftRoomAdminAuthorized(req, existing)) {
        return res.status(403).json({ ok: false, error: 'دسترسی مدیریتی به این اتاق مجاز نیست.' });
      }
    } else {
      adminTokenToReturn = crypto.randomBytes(24).toString('hex');
    }

    const nurses = sanitizeShiftRoomNurses(req.body?.nurses);
    if (!nurses.length) {
      return res.status(400).json({ ok: false, error: 'لیست پرستاران بخش خالی است.' });
    }
    const validIds = new Set(nurses.map(n => n.id));
    const invitePayload = sanitizeShiftRoomInvite(req.body?.invitePayload, code, nurses);
    const wardCfg = sanitizeShiftWardResult(
      { shifts: req.body?.shifts, rules: req.body?.rules, wardName: invitePayload.w },
      {}
    );
    const publishedSchedule = sanitizeShiftRoomPublished(req.body?.publishedSchedule, validIds);

    const room = {
      code,
      adminTokenHash: existing ? existing.adminTokenHash : hashShiftToken(adminTokenToReturn),
      invitePayload,
      nurses,
      shifts: wardCfg.shifts,
      rules: wardCfg.rules,
      publishedSchedule,
      submissions: existing ? existing.submissions : new Map(),
      swaps: existing ? existing.swaps : [],
      updatedAt: Date.now()
    };
    shiftSyncRooms.set(code, room);

    return res.json({
      ok: true,
      code,
      ...(adminTokenToReturn ? { adminToken: adminTokenToReturn } : {}),
      submissionsCount: room.submissions.size,
      swapsCount: room.swaps.length,
      updatedAt: room.updatedAt
    });
  } catch (err) {
    return res.status(500).json({ ok: false, error: 'خطا در همگام‌سازی اتاق بخش.' });
  }
});

app.get('/api/shift/room/:code', (req, res) => {
  const code = String(req.params.code || '').trim().toUpperCase();
  if (!isValidShiftRoomCode(code)) {
    return res.status(400).json({ ok: false, error: 'کد اتاق نامعتبر است.' });
  }
  const room = shiftSyncRooms.get(code);
  if (!room || Date.now() - room.updatedAt > SHIFT_ROOM_TTL_MS) {
    return res.status(404).json({ ok: false, error: 'اتاق دعوت یافت نشد یا منقضی شده است.' });
  }
  // Public projection only — never expose admin hash, other nurses' submissions, or swap queue
  return res.json({
    ok: true,
    code: room.code,
    invitePayload: room.invitePayload,
    nurses: room.nurses,
    shifts: room.shifts,
    rules: room.rules,
    publishedSchedule: room.publishedSchedule,
    updatedAt: room.updatedAt
  });
});

app.post('/api/shift/room/:code/request', (req, res) => {
  if (!checkShiftRateLimit(req, 'room-req', 60, 60000)) {
    return res.status(429).json({ ok: false, error: 'تعداد درخواست‌ها زیاد است؛ کمی بعد تلاش کنید.' });
  }
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = shiftSyncRooms.get(code);
  if (!room || Date.now() - room.updatedAt > SHIFT_ROOM_TTL_MS) {
    return res.status(404).json({ ok: false, error: 'کد دعوت معتبر نیست یا منقضی شده است.' });
  }
  const nid = String(req.body?.nid || '').trim().slice(0, 64);
  if (!room.nurses.some(n => n.id === nid)) {
    return res.status(400).json({ ok: false, error: 'شناسه پرستار در این بخش یافت نشد.' });
  }
  const allowedReq = new Set(['OFF_MANDATORY', 'OFF_PREFERRED', 'OFF_SUGGESTED']);
  const cleanReq = {};
  const rawReq = req.body?.req;
  if (rawReq && typeof rawReq === 'object' && !Array.isArray(rawReq)) {
    for (const [dStr, prio] of Object.entries(rawReq)) {
      const d = Number(dStr);
      if (Number.isInteger(d) && d >= 1 && d <= 31 && allowedReq.has(prio)) {
        cleanReq[d] = prio;
      }
    }
  }
  const entry = {
    c: code,
    nid,
    req: cleanReq,
    note: String(req.body?.note || '').trim().slice(0, 600),
    at: String(req.body?.at || new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })).slice(0, 30)
  };
  if (room.submissions.size >= 250 && !room.submissions.has(nid)) {
    return res.status(429).json({ ok: false, error: 'ظرفیت ثبت درخواست در این اتاق پر شده است.' });
  }
  room.submissions.set(nid, entry);
  room.updatedAt = Date.now();
  return res.json({ ok: true, savedAt: entry.at });
});

app.get('/api/shift/room/:code/submissions', async (req, res) => {
  if (!await checkApiAuthorization(req)) {
    return res.status(401).json({ ok: false, error: 'احراز هویت معتبر لازم است.' });
  }
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = shiftSyncRooms.get(code);
  if (!room) {
    return res.status(404).json({ ok: false, error: 'اتاقی با این کد روی سرور ثبت نشده است.' });
  }
  if (!isShiftRoomAdminAuthorized(req, room)) {
    return res.status(403).json({ ok: false, error: 'دسترسی به درخواست‌های این اتاق مجاز نیست.' });
  }
  return res.json({ ok: true, submissions: [...room.submissions.values()] });
});

app.post('/api/shift/room/:code/swap', (req, res) => {
  if (!checkShiftRateLimit(req, 'room-swap', 60, 60000)) {
    return res.status(429).json({ ok: false, error: 'تعداد درخواست‌ها زیاد است؛ کمی بعد تلاش کنید.' });
  }
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = shiftSyncRooms.get(code);
  if (!room || Date.now() - room.updatedAt > SHIFT_ROOM_TTL_MS) {
    return res.status(404).json({ ok: false, error: 'کد برنامه معتبر نیست یا منقضی شده است.' });
  }
  const fromId = String(req.body?.fromId || '').trim().slice(0, 64);
  const toId = String(req.body?.toId || '').trim().slice(0, 64);
  const dayIdx = Number(req.body?.dayIdx);
  const dayNum = Number(req.body?.dayNum);
  const validIds = new Set(room.nurses.map(n => n.id));
  if (!validIds.has(fromId) || !validIds.has(toId) || fromId === toId) {
    return res.status(400).json({ ok: false, error: 'شناسه‌های پرستاران تعویض نامعتبر است.' });
  }
  if (!Number.isInteger(dayIdx) || dayIdx < 0 || dayIdx > 30 || !Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) {
    return res.status(400).json({ ok: false, error: 'روز انتخاب‌شده نامعتبر است.' });
  }
  const id = String(req.body?.id || `SWP-${Date.now().toString(36).toUpperCase()}`).replace(/[^A-Za-z0-9_-]/g, '').slice(0, 48);
  const entry = {
    id,
    fromId,
    toId,
    dayIdx,
    dayNum,
    reason: String(req.body?.reason || 'درخواست جابجایی همکار').trim().slice(0, 240),
    at: String(req.body?.at || new Date().toLocaleTimeString('fa-IR', { hour: '2-digit', minute: '2-digit' })).slice(0, 30)
  };
  if (!room.swaps.some(s => s.id === entry.id)) {
    room.swaps.unshift(entry);
    if (room.swaps.length > 200) room.swaps.length = 200;
  }
  room.updatedAt = Date.now();
  return res.json({ ok: true, id: entry.id });
});

app.get('/api/shift/room/:code/swaps', async (req, res) => {
  if (!await checkApiAuthorization(req)) {
    return res.status(401).json({ ok: false, error: 'احراز هویت معتبر لازم است.' });
  }
  const code = String(req.params.code || '').trim().toUpperCase();
  const room = shiftSyncRooms.get(code);
  if (!room) {
    return res.status(404).json({ ok: false, error: 'اتاقی با این کد روی سرور ثبت نشده است.' });
  }
  if (!isShiftRoomAdminAuthorized(req, room)) {
    return res.status(403).json({ ok: false, error: 'دسترسی به صندوق تعویض شیفت این اتاق مجاز نیست.' });
  }
  return res.json({ ok: true, swaps: room.swaps });
});

app.post('/api/gemini/chat', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      message = '',
      history = [],
      persona = 'ccu_supervisor',
      mode = 'interactive', // 'fast' | 'general' | 'interactive' | 'deep'
      specialtyId = 'cardio',
      specialtyContext = '',
      patientContext = '',
      useLiveSearch = false,
      clientGeminiKeys = [],
      clientTavilyKey = '',
      clientExaKey = '',
      clientSerperKey = '',
      clientParallelKey = '',
      clientNcbiKey = ''
    } = req.body || {};

    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return res.status(400).json({ error: 'پیام خالی است.' });
    if (cleanMsg.length > 8000) return res.status(400).json({ error: 'طول پیام بیش از حد مجاز است.' });

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const baseInstruction = buildChatPersonaInstruction(persona, specialtyId);
    const specBlock = buildSpecialtyContextBlock(specialtyId, specialtyContext);
    const ctxNote = String(patientContext || '').trim()
      ? `\n\nاطلاعات زمینه تخت/بیمار فعلی که پرستار انتخاب کرده:\n${String(patientContext).slice(0, 1600)}`
      : '';

    const serperKeys = getSerperKeys(clientSerperKey);
    const tavilyKeys = getTavilyKeys(clientTavilyKey);
    const exaKeys = getExaKeys(clientExaKey);
    const parallelKeys = getParallelKeys(clientParallelKey);
    const ncbiKeys = getNcbiKeys(clientNcbiKey);
    const hasExtSearch = parallelKeys.length > 0 || exaKeys.length > 0 || ncbiKeys.length > 0 || serperKeys.length > 0 || tavilyKeys.length > 0;

    let searchSources = [];
    let searchQueries = [];
    let searchProvider = '';
    let extSearchOut = null;

    if (useLiveSearch && hasExtSearch) {
      extSearchOut = await fastLiveSearch(
        `${cleanMsg.slice(0, 150)} ${sp.searchHint}`,
        tavilyKeys, exaKeys, 5, serperKeys, parallelKeys, ncbiKeys,
        { specialtyProfile: sp }
      );
      if (extSearchOut.ok && extSearchOut.sources.length) {
        searchSources = extSearchOut.sources;
        searchQueries = [cleanMsg.slice(0, 90)];
        searchProvider = extSearchOut.provider;
      }
    }

    const systemInstruction = `${baseInstruction}\n\n${specBlock}${ctxNote}\nپاسخ را دقیق، بالینی، منظم و خوانا (متناسب با بخش «${sp.nameFa}» و بدون پرش به بخش‌های نامرتبط) بنویس.`;
    const augmentedMessage = cleanMsg + formatSearchEvidenceBlock(extSearchOut);

    const cleanHistory = (Array.isArray(history) ? history.slice(-16) : [])
      .filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .map(m => ({ role: m.role, parts: [{ text: m.text.trim().slice(0, 3000) }] }));

    // Strictly active valid models only (zero 404/deprecated model stalls)
    const routePlan = {
      fast: [
        ...(useLiveSearch ? [{ model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW }] : []),
        { model: 'gemini-3.5-flash-lite', thinkingLevel: null },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW }
      ],
      general: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
        { model: 'gemini-3.5-flash-lite', thinkingLevel: null }
      ],
      interactive: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
        { model: 'gemini-3.5-flash-lite', thinkingLevel: null }
      ],
      deep: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.HIGH },
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
        { model: 'gemini-3.5-flash-lite', thinkingLevel: null }
      ]
    };
    const seenM = new Set();
    const candidates = (routePlan[mode] || routePlan.interactive).filter(c => {
      const k = `${c.model}:${c.thinkingLevel || ''}`;
      if (seenM.has(k)) return false;
      seenM.add(k);
      return true;
    });

    const useNativeGoogleSearch = Boolean(useLiveSearch);
    const searchPasses = useNativeGoogleSearch ? [true, false] : [false];

    let lastErr = '';
    for (const apiKey of geminiKeys) {
      let keyInvalid = false;
      for (const withSearchPass of searchPasses) {
        if (keyInvalid) break;
        for (const cand of candidates) {
          const probeKey = `${cand.model}:${withSearchPass ? 's' : 'n'}`;
          if (isModelRecentlyFailed(probeKey)) continue;
          const ai = new GoogleGenAI({ apiKey, httpOptions: { headers: { 'User-Agent': 'aistudio-build' } } });
          const ctrl = new AbortController();
          const timeoutMs = (withSearchPass || cand.thinkingLevel === ThinkingLevel.HIGH) ? 38000 : 28000;
          const timer = setTimeout(() => ctrl.abort(), timeoutMs);
          try {
            const config = { systemInstruction, abortSignal: ctrl.signal };
            if (isGemini4Model(cand.model) && cand.thinkingLevel) {
              config.thinkingConfig = { thinkingLevel: cand.thinkingLevel };
            }
            if (withSearchPass) {
              config.tools = [{ googleSearch: {} }];
            }
            const chat = ai.chats.create({
              model: cand.model,
              history: cleanHistory,
              config
            });
            const resp = await chat.sendMessage({ message: augmentedMessage });
            const text = (resp && typeof resp.text === 'string') ? resp.text.trim() : '';
            if (text) {
              if (withSearchPass) {
                const g = extractGroundingMetadata(resp);
                if (g.sources.length) {
                  const seenUrls = new Set(g.sources.map(s => String(s.url || '').replace(/\/+$/, '').toLowerCase()));
                  const extra = searchSources.filter(s => !seenUrls.has(String(s.url || '').replace(/\/+$/, '').toLowerCase()));
                  searchSources = g.sources.concat(extra).slice(0, 10);
                  searchQueries = g.queries.length ? g.queries : searchQueries;
                  searchProvider = searchProvider ? `Google Search + ${searchProvider}` : 'Google Search';
                }
              }
              return res.json({
                ok: true,
                reply: text,
                model: cand.model,
                mode,
                specialtyId: sp.id,
                via: `Gemini (${cand.model})` + (searchProvider ? ` + ${searchProvider}` : ''),
                sources: searchSources,
                queries: searchQueries
              });
            }
            lastErr = 'پاسخ خالی از مدل هوش مصنوعی دریافت شد.';
          } catch (e) {
            const st = e?.status || e?.statusCode || '';
            const msg = String(e?.message || e || '').slice(0, 160);
            lastErr = `${cand.model}${st ? ' HTTP ' + st : ''}: ${msg}`;
            if ([400, 403, 404].includes(Number(st)) || /not found|no longer available|not supported|PERMISSION_DENIED/i.test(msg)) {
              markModelFailed(probeKey);
            }
            if (Number(st) === 401 || /API_KEY_INVALID/i.test(msg)) {
              keyInvalid = true;
              break;
            }
          } finally {
            clearTimeout(timer);
          }
        }
      }
    }
    return res.status(502).json({ error: lastErr || 'ارتباط با چت‌بات Gemini ناموفق بود.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطا در سرویس چت‌بات' });
  }
});

// V42-1: Native Google Search + Serper/Tavily/Exa Grounding endpoint (13-specialty adaptive)
function buildGroundingInstruction(scope, specialtyId) {
  const sp = getSpecialtyProfile(specialtyId);
  const map = {
    global: `تو مشاور بالینی ارشد پرستاری بخش «${sp.nameFa}» هستی. با استناد مستقیم به جستجوی زنده و آخرین گایدلاین‌های ${sp.guidelines}، پاسخ دقیق، علمی، ساختاریافته و کاربردی به زبان فارسی بنویس.`,
    drug: `تو داروساز بالینی متخصص بخش «${sp.nameFa}» هستی. با جستجوی زنده و گایدلاین‌های ${sp.guidelines}، آخرین شواهد دارویی را درباره تداخلات Y-Site، دوز تزریقی/پمپ سرنگ، تنظیم دوز کلیوی/کبدی، هشدارهای ایمنی و نکات پایش پرستاری به‌طور دقیق و ایمن به فارسی ارائه بده.`,
    ischemia: `تو متخصص پرستاری بخش «${sp.nameFa}» هستی. با جستجوی زنده و آخرین گایدلاین‌های ${sp.guidelines}، تحلیل پاتوفیزیولوژی، علائم بحرانی و اقدامات فوری پرستاری را دقیق و عملی به فارسی بنویس.`,
    guideline: `تو متخصص تفسیر بالینی آزمایش، تصویربرداری و پایش در بخش «${sp.nameFa}» هستی. با جستجوی زنده، آخرین گایدلاین ${sp.guidelines} مرتبط با این پرونده یا یافته را خلاصه و با اولویت اقدامات پرستاری به فارسی بنویس.`
  };
  return map[scope] || map.global;
}

app.post('/api/gemini/search-grounding', async (req, res) => {
  try {
    if (!await checkApiAuthorization(req)) return res.status(401).json({ error: 'احراز هویت معتبر لازم است.' });
    const {
      query = '',
      scope = 'global',
      context = '',
      providerFilter = 'all',
      specialtyId = 'cardio',
      specialtyContext = '',
      clientGeminiKeys = [],
      clientTavilyKey = '',
      clientExaKey = '',
      clientSerperKey = '',
      clientParallelKey = '',
      clientNcbiKey = ''
    } = req.body || {};
    const cleanQ = String(query || '').trim();
    if (!cleanQ) return res.status(400).json({ error: 'عبارت جستجو خالی است.' });
    if (cleanQ.length > 2000) return res.status(400).json({ error: 'طول پرسش بیش از حد مجاز است.' });

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const sp = getSpecialtyProfile(specialtyId);
    const serperKeys = getSerperKeys(clientSerperKey);
    const tavilyKeys = getTavilyKeys(clientTavilyKey);
    const exaKeys = getExaKeys(clientExaKey);
    const parallelKeys = getParallelKeys(clientParallelKey);
    const ncbiKeys = getNcbiKeys(clientNcbiKey);
    const hasExtSearch = parallelKeys.length > 0 || exaKeys.length > 0 || ncbiKeys.length > 0 || serperKeys.length > 0 || tavilyKeys.length > 0 || providerFilter === 'pubmed';

    const scopeSuffix = scope === 'drug'
      ? `drug interaction dosage infusion ${sp.searchHint}`
      : sp.searchHint;

    let extSearchOut = null;
    if (hasExtSearch) {
      extSearchOut = await fastLiveSearch(
        `${cleanQ.slice(0, 160)} ${scopeSuffix}`,
        tavilyKeys, exaKeys, 6, serperKeys, parallelKeys, ncbiKeys,
        { providerFilter, specialtyProfile: sp }
      );
    }

    const systemInstruction = buildGroundingInstruction(scope, specialtyId);
    const specBlock = buildSpecialtyContextBlock(specialtyId, specialtyContext);
    const userText = [
      `پرسش پرستار:\n${cleanQ}`,
      specBlock,
      context ? `زمینه بالینی:\n${String(context).slice(0, 1200)}` : '',
      formatSearchEvidenceBlock(extSearchOut)
    ].filter(Boolean).join('\n\n');

    const aiOut = await callGeminiFast({
      keys: geminiKeys,
      model: 'gemini-4-hydrogen',
      userText,
      systemInstruction,
      useGoogleSearch: true,
      thinkingLevel: ThinkingLevel.MEDIUM
    });

    let sources = Array.isArray(aiOut.groundingSources) ? aiOut.groundingSources : [];
    let queries = Array.isArray(aiOut.groundingQueries) ? aiOut.groundingQueries : [];
    let via = aiOut.provider || `Gemini (${aiOut.model || 'gemini-4-hydrogen'}) + Google Search`;

    if (extSearchOut && extSearchOut.ok && extSearchOut.sources.length) {
      const seenU = new Set(sources.map(s => String(s.url || '').replace(/\/+$/, '').toLowerCase()));
      const mergedExtra = extSearchOut.sources.filter(s => !seenU.has(String(s.url || '').replace(/\/+$/, '').toLowerCase()));
      sources = sources.concat(mergedExtra).slice(0, 10);
      if (!queries.length) queries = [cleanQ.slice(0, 90)];
      via = sources.length > mergedExtra.length
        ? `Gemini (${aiOut.model || 'gemini-4-hydrogen'}) + Google Search + ${extSearchOut.provider}`
        : `Gemini (${aiOut.model || 'gemini-4-hydrogen'}) + ${extSearchOut.provider}`;
    }

    return res.json({
      ok: true,
      answer: aiOut.text,
      sources,
      queries,
      grounded: sources.length > 0,
      model: aiOut.model || 'gemini-4-hydrogen',
      specialtyId: sp.id,
      via
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در جستجوی زنده گوگل' });
  }
});

// ============================================================================
// Pro Monthly Subscription & ZarinPal v4 Payment Gateway Proxy (250,000 Toman)
// ============================================================================
const PRO_PRICE_TOMAN = 250000;
const PRO_PRICE_RIALS = PRO_PRICE_TOMAN * 10;
const PRO_DURATION_DAYS = 30;
const BILLING_HMAC_KEY = (process.env.BILLING_HMAC_SECRET || process.env.APP_SECRET || '').trim()
  || crypto.randomBytes(32).toString('hex');
const pendingZarinpalSessions = new Map();

function getZarinpalConfig() {
  const merchantId = (process.env.ZARINPAL_MERCHANT_ID || '').trim();
  const sandbox = String(process.env.ZARINPAL_SANDBOX || '').trim().toLowerCase() === 'true';
  const apiBase = sandbox ? 'https://sandbox.zarinpal.com' : 'https://payment.zarinpal.com';
  return { merchantId, sandbox, apiBase, configured: merchantId.length >= 16 };
}

function signProToken(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', BILLING_HMAC_KEY).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyProToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expected = crypto.createHmac('sha256', BILLING_HMAC_KEY).update(encoded).digest('base64url');
  const a = Buffer.from(sig, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!parsed || typeof parsed !== 'object') return null;
    if (typeof parsed.expiresAtMs !== 'number' || parsed.expiresAtMs <= Date.now()) return null;
    return parsed;
  } catch (e) {
    return null;
  }
}

function resolveSafeCallbackUrl(req, rawBase) {
  const candidate = String(rawBase || '').trim();
  if (candidate) {
    try {
      const u = new URL(candidate);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        const host = u.hostname.toLowerCase();
        const reqHost = String(req.headers['x-forwarded-host'] || req.headers['host'] || '').split(',')[0].split(':')[0].trim().toLowerCase();
        if (
          host === reqHost ||
          TRUSTED_APP_HOSTS.includes(host) ||
          host.endsWith('.run.app') ||
          host.endsWith('.onrender.com')
        ) {
          u.searchParams.set('zp_callback', '1');
          return u.toString();
        }
      }
    } catch (e) {}
  }
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers['host'] || 'localhost:3000').split(',')[0].trim();
  return `${proto}://${host}/?zp_callback=1`;
}

app.get('/api/billing/status', (req, res) => {
  const zp = getZarinpalConfig();
  return res.json({
    ok: true,
    priceToman: PRO_PRICE_TOMAN,
    durationDays: PRO_DURATION_DAYS,
    zarinpalConfigured: zp.configured,
    sandbox: zp.sandbox,
    sqlReady: Boolean(sqlBilling && sqlBilling.isSqlConfigured && sqlBilling.isSqlConfigured())
  });
});

app.post('/api/billing/zarinpal/request', optionalFirebaseAuth, async (req, res) => {
  const zp = getZarinpalConfig();
  if (!zp.configured) {
    return res.json({
      ok: false,
      code: 'gateway_unconfigured',
      message: 'درگاه زرین‌پال هنوز روی سرور پیکربندی نشده است (ZARINPAL_MERCHANT_ID). لطفاً از کارت‌به‌کارت یا کد اشتراک استفاده کنید.'
    });
  }

  const verifiedUid = req.user?.uid ? String(req.user.uid) : '';
  const verifiedEmail = req.user?.email ? String(req.user.email) : '';
  const rawUid = verifiedUid || String(req.body?.uid || '').trim().slice(0, 128);
  const uid = (rawUid && /^[a-zA-Z0-9_\-]+$/.test(rawUid)) ? rawUid : 'guest_device';
  const email = (verifiedEmail || String(req.body?.email || '').trim()).slice(0, 160);

  const callbackUrl = resolveSafeCallbackUrl(req, req.body?.callbackBaseUrl || req.body?.callbackUrl);
  try {
    const zpRes = await fetch(`${zp.apiBase}/pg/v4/payment/request.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        merchant_id: zp.merchantId,
        amount: PRO_PRICE_RIALS,
        currency: 'IRR',
        description: `اشتراک یک‌ماهه نسخه پرو نرم‌افزار جامع پرستاری (${PRO_PRICE_TOMAN.toLocaleString('en-US')} تومان)`,
        callback_url: callbackUrl,
        metadata: email ? { email } : undefined
      })
    });
    const zpJson = await zpRes.json().catch(() => ({}));
    const code = zpJson?.data?.code;
    const authority = String(zpJson?.data?.authority || '').trim();
    if (code !== 100 || !authority) {
      const errDetail = zpJson?.errors?.message || zpJson?.errors?.code || 'خطا در اتصال به درگاه زرین‌پال';
      return res.status(502).json({ error: `خطای زرین‌پال: ${errDetail}` });
    }

    const now = Date.now();
    for (const [k, v] of pendingZarinpalSessions.entries()) {
      if (now - v.createdAt > 45 * 60 * 1000) pendingZarinpalSessions.delete(k);
    }
    pendingZarinpalSessions.set(authority, { uid, email, amountRials: PRO_PRICE_RIALS, createdAt: now });

    if (sqlBilling && sqlBilling.isSqlConfigured && sqlBilling.isSqlConfigured()) {
      try {
        await sqlBilling.recordPendingZarinpalTransaction({
          uid,
          email,
          authority,
          amountToman: PRO_PRICE_TOMAN,
          amountRials: PRO_PRICE_RIALS,
          sandbox: zp.sandbox,
          note: 'درخواست پرداخت ایجاد شد'
        });
      } catch (sqlErr) {
        console.error('SQL pending ZarinPal write failed (continuing with memory fallback):', sqlErr);
      }
    }

    return res.json({
      ok: true,
      authority,
      paymentUrl: `${zp.apiBase}/pg/StartPay/${encodeURIComponent(authority)}`,
      sandbox: zp.sandbox,
      priceToman: PRO_PRICE_TOMAN
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در برقراری ارتباط با زرین‌پال' });
  }
});

app.post('/api/billing/zarinpal/verify', optionalFirebaseAuth, async (req, res) => {
  const zp = getZarinpalConfig();
  if (!zp.configured) {
    return res.status(400).json({ error: 'درگاه زرین‌پال روی سرور پیکربندی نشده است.' });
  }

  const authority = String(req.body?.authority || '').trim();
  if (!authority || !/^[A-Za-z0-9._\-]{8,80}$/.test(authority)) {
    return res.status(400).json({ error: 'شناسه تراکنش (Authority) نامعتبر است.' });
  }

  let session = pendingZarinpalSessions.get(authority) || null;
  if (!session && sqlBilling && sqlBilling.isSqlConfigured && sqlBilling.isSqlConfigured()) {
    try {
      const dbTx = await sqlBilling.findTransactionByAuthority(authority);
      if (dbTx) {
        session = {
          uid: dbTx.firebaseUid,
          email: dbTx.email,
          amountRials: dbTx.amountRials,
          createdAt: dbTx.createdAt ? new Date(dbTx.createdAt).getTime() : Date.now()
        };
      }
    } catch (sqlErr) {
      console.error('SQL transaction lookup failed:', sqlErr);
    }
  }

  const verifiedUid = req.user?.uid ? String(req.user.uid) : '';
  const verifiedEmail = req.user?.email ? String(req.user.email) : '';
  const rawUid = verifiedUid || String(req.body?.uid || '').trim().slice(0, 128);
  const uid = (rawUid && /^[a-zA-Z0-9_\-]+$/.test(rawUid)) ? rawUid : (session ? session.uid : 'guest_device');
  const email = (verifiedEmail || String(req.body?.email || (session ? session.email : '') || '').trim()).slice(0, 160);

  if (session && session.uid !== 'guest_device' && rawUid && session.uid !== rawUid) {
    return res.status(403).json({ error: 'این تراکنش متعلق به حساب کاربری فعلی نیست.' });
  }

  try {
    const zpRes = await fetch(`${zp.apiBase}/pg/v4/payment/verify.json`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        merchant_id: zp.merchantId,
        amount: PRO_PRICE_RIALS,
        authority
      })
    });
    const zpJson = await zpRes.json().catch(() => ({}));
    const code = zpJson?.data?.code;
    if (code !== 100 && code !== 101) {
      const msg = zpJson?.errors?.message || 'پرداخت توسط بانک تایید نشد یا لغو شده است.';
      if (sqlBilling && sqlBilling.isSqlConfigured && sqlBilling.isSqlConfigured()) {
        await sqlBilling.markTransactionFailed(authority, msg);
      }
      return res.status(400).json({ ok: false, error: msg, code });
    }

    pendingZarinpalSessions.delete(authority);
    const refId = String(zpJson?.data?.ref_id || authority);
    const cardPan = String(zpJson?.data?.card_pan || '').slice(0, 32);
    let now = Date.now();
    let expiresAtMs = now + PRO_DURATION_DAYS * 24 * 60 * 60 * 1000;

    if (sqlBilling && sqlBilling.isSqlConfigured && sqlBilling.isSqlConfigured()) {
      try {
        const finalized = await sqlBilling.finalizeZarinpalPaymentAndSubscription({
          authority,
          refId,
          cardPan,
          uid,
          email,
          amountToman: PRO_PRICE_TOMAN,
          amountRials: PRO_PRICE_RIALS,
          durationDays: PRO_DURATION_DAYS,
          sandbox: zp.sandbox
        });
        if (finalized) {
          now = finalized.startedAtMs;
          expiresAtMs = finalized.expiresAtMs;
        }
      } catch (sqlErr) {
        console.error('SQL finalize ZarinPal payment failed:', sqlErr);
      }
    }

    const payload = {
      uid,
      email,
      plan: 'pro',
      status: 'active',
      source: 'zarinpal',
      priceToman: PRO_PRICE_TOMAN,
      refId,
      startedAt: now,
      expiresAt: expiresAtMs,
      startedAtMs: now,
      expiresAtMs
    };
    const token = signProToken(payload);

    return res.json({
      ok: true,
      refId,
      cardPan,
      durationDays: PRO_DURATION_DAYS,
      priceToman: PRO_PRICE_TOMAN,
      startedAt: now,
      expiresAt: expiresAtMs,
      startedAtMs: now,
      expiresAtMs,
      token
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در استعلام تایید تراکنش از زرین‌پال' });
  }
});

app.post('/api/billing/verify-token', (req, res) => {
  const token = String(req.body?.token || '').trim();
  const uid = String(req.body?.uid || '').trim();
  const decoded = verifyProToken(token);
  if (!decoded || (uid && decoded.uid && decoded.uid !== 'guest_device' && decoded.uid !== uid)) {
    return res.json({ ok: true, valid: false, active: false });
  }
  const expMs = Number(decoded.expiresAt || decoded.expiresAtMs || 0);
  const active = expMs > Date.now();
  return res.json({ ok: true, valid: active, active, subscription: decoded });
});

app.get('/api/billing/sql/history', requireFirebaseAuth, async (req, res) => {
  if (!sqlBilling || !sqlBilling.isSqlConfigured || !sqlBilling.isSqlConfigured()) {
    return res.json({ ok: true, sqlReady: false, activeSubscription: null, transactions: [] });
  }
  try {
    const uid = req.user.uid;
    const email = req.user.email || '';
    const displayName = req.user.name || '';
    await sqlBilling.getOrCreateUser(uid, email, displayName);
    const history = await sqlBilling.getUserBillingHistory(uid);
    return res.json({ ok: true, sqlReady: true, ...history });
  } catch (err) {
    console.error('Failed to fetch SQL billing history:', err);
    return res.status(500).json({ error: err.message || 'خطا در دریافت تاریخچه پرداخت‌ها.' });
  }
});

app.get('/api/billing/sql/admin-analytics', requireFirebaseAuth, async (req, res) => {
  const email = String(req.user?.email || '').toLowerCase();
  if (email !== ADMIN_EMAIL || req.user?.email_verified === false) {
    return res.status(403).json({ error: 'دسترسی فقط برای مدیر کل مجاز است.' });
  }
  if (!sqlBilling || !sqlBilling.isSqlConfigured || !sqlBilling.isSqlConfigured()) {
    return res.json({ ok: true, sqlReady: false, totalTransactions: 0, verifiedTransactions: 0, totalRevenueToman: 0, activeSubscribers: 0, totalAuditLogs: 0, recentTransactions: [] });
  }
  try {
    const analytics = await sqlBilling.getAdminSqlAnalytics();
    return res.json({ ok: true, sqlReady: true, ...analytics });
  } catch (err) {
    console.error('Failed to fetch SQL admin analytics:', err);
    return res.status(500).json({ error: err.message || 'خطا در دریافت آمار مالی از پایگاه داده.' });
  }
});

app.post('/api/clinical/audit-logs', requireFirebaseAuth, async (req, res) => {
  if (!sqlBilling || !sqlBilling.isSqlConfigured || !sqlBilling.isSqlConfigured()) {
    return res.status(503).json({ error: 'پایگاه داده تحلیلی در دسترس نیست.' });
  }
  try {
    const category = String(req.body?.category || 'clinical_event').trim();
    const specialtyId = String(req.body?.specialtyId || 'cardio').trim();
    const severity = String(req.body?.severity || 'info').trim();
    const title = String(req.body?.title || '').trim();
    const summary = String(req.body?.summary || '').trim();
    const jalaliDate = String(req.body?.jalaliDate || '').trim();
    if (!title) {
      return res.status(400).json({ error: 'عنوان گزارش الزامی است.' });
    }
    const row = await sqlBilling.recordClinicalAuditLog({
      uid: req.user.uid,
      email: req.user.email || '',
      category,
      specialtyId,
      severity,
      title,
      summary,
      jalaliDate
    });
    return res.status(201).json({ ok: true, log: row });
  } catch (err) {
    console.error('Failed to create SQL clinical audit log:', err);
    return res.status(500).json({ error: err.message || 'خطا در ثبت گزارش تحلیلی.' });
  }
});

app.get('/api/clinical/audit-logs', requireFirebaseAuth, async (req, res) => {
  if (!sqlBilling || !sqlBilling.isSqlConfigured || !sqlBilling.isSqlConfigured()) {
    return res.json({ ok: true, sqlReady: false, logs: [] });
  }
  try {
    const specialtyId = String(req.query?.specialtyId || '').trim().slice(0, 40);
    const logs = await sqlBilling.listClinicalAuditLogs(req.user.uid, specialtyId);
    return res.json({ ok: true, sqlReady: true, logs });
  } catch (err) {
    console.error('Failed to list SQL clinical audit logs:', err);
    return res.status(500).json({ error: err.message || 'خطا در دریافت گزارش‌های تحلیلی.' });
  }
});

// V40-2: Real-Time Bidirectional Voice Conversation via Gemini Live API (gemini-4-live)
const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

const LIVE_FREE_MODELS = [
  'gemini-4-live'
];

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });
const shiftLiveWss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

server.on('upgrade', (request, socket, head) => {
  try {
    const pathname = new URL(request.url || '/', 'http://localhost').pathname;
    if (pathname === '/ws/live') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    } else if (pathname === '/ws/shift-live') {
      shiftLiveWss.handleUpgrade(request, socket, head, (ws) => {
        shiftLiveWss.emit('connection', ws, request);
      });
    } else {
      socket.destroy();
    }
  } catch (e) {
    socket.destroy();
  }
});

wss.on('connection', (clientWs, req) => {
  let liveSession = null;
  let sessionReady = false;
  let startInProgress = false;
  let authenticated = false;
  let closed = false;
  const authTimer = setTimeout(() => {
    if (!authenticated && clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'error', error: 'برای شروع تماس صوتی احراز هویت لازم است.' }));
      clientWs.close(1008, 'Unauthorized');
    }
  }, 10000);

  const safeSend = (obj) => {
    if (!closed && clientWs.readyState === 1) {
      try { clientWs.send(JSON.stringify(obj)); } catch (e) {}
    }
  };

  const cleanupSession = () => {
    sessionReady = false;
    if (liveSession) {
      try { liveSession.close(); } catch (e) {}
      liveSession = null;
    }
  };

  clientWs.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'start') {
      if (startInProgress || liveSession) {
        safeSend({ type: 'error', error: 'نشست صوتی در حال اتصال یا از قبل فعال است.' });
        return;
      }
      startInProgress = true;
      if (!await checkApiAuthorization(req, msg.firebaseIdToken)) {
        startInProgress = false;
        safeSend({ type: 'error', error: 'احراز هویت معتبر لازم است؛ لطفاً وارد حساب شوید.' });
        clientWs.close(1008, 'Unauthorized');
        return;
      }
      authenticated = true;
      clearTimeout(authTimer);
      cleanupSession();
      const keys = getGeminiKeys(Array.isArray(msg.clientGeminiKeys) ? msg.clientGeminiKeys : []);
      if (!keys.length) {
        startInProgress = false;
        safeSend({ type: 'error', error: 'کلید Gemini API در سرور تنظیم نشده است.' });
        return;
      }

      const voiceName = ALLOWED_LIVE_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';
      const baseRole = buildChatPersonaInstruction(msg.persona || 'ccu_supervisor', msg.specialtyId || 'cardio');
      const specBlock = buildSpecialtyContextBlock(msg.specialtyId || 'cardio', msg.specialtyContext || '');
      const ptCtx = String(msg.patientContext || '').trim()
        ? `\nاطلاعات بیمار فعلی:\n${String(msg.patientContext).slice(0, 900)}`
        : '';
      const systemInstruction = `${baseRole}\n${specBlock}${ptCtx}\nدر این مکالمه صوتی زنده با پرستار، به زبان فارسی طبیعی، کوتاه، محترمانه و واضح صحبت کن تا پرستار هنگام کار بالینی بتواند به‌سرعت پاسخ را بشنود.`;

      let lastLiveErr = '';
      for (const apiKey of keys) {
        const ai = getLiveAiClient(apiKey);
        for (const liveModel of LIVE_FREE_MODELS) {
          let activeModelFailedEarly = false;
          try {
            const candidateSession = await ai.live.connect({
              model: liveModel,
              config: {
                responseModalities: [Modality.AUDIO],
                speechConfig: {
                  voiceConfig: { prebuiltVoiceConfig: { voiceName } }
                },
                inputAudioTranscription: {},
                outputAudioTranscription: {},
                systemInstruction
              },
              callbacks: {
                onopen: () => {},
                onmessage: (serverMsg) => {
                  const sc = serverMsg?.serverContent;
                  if (!sc) return;
                  if (sc.inputTranscription?.text) {
                    safeSend({ type: 'inputTranscript', text: sc.inputTranscription.text });
                  }
                  if (sc.outputTranscription?.text) {
                    safeSend({ type: 'outputTranscript', text: sc.outputTranscription.text });
                  }
                  for (const part of sc.modelTurn?.parts ?? []) {
                    if (part?.inlineData?.data) {
                      safeSend({ type: 'audio', data: part.inlineData.data });
                    }
                  }
                  if (sc.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (sc.turnComplete) {
                    safeSend({ type: 'turnComplete' });
                  }
                },
                onerror: (err) => {
                  if (sessionReady) {
                    safeSend({ type: 'error', error: String(err?.message || 'خطا در اتصال صوتی Gemini Live') });
                  } else {
                    activeModelFailedEarly = true;
                  }
                },
                onclose: () => {
                  if (sessionReady) {
                    sessionReady = false;
                    safeSend({ type: 'closed' });
                  }
                }
              }
            });
            if (activeModelFailedEarly) {
              try { candidateSession.close(); } catch (e) {}
              continue;
            }
            liveSession = candidateSession;
            sessionReady = true;
            startInProgress = false;
            safeSend({ type: 'ready', model: liveModel, voiceName });
            return;
          } catch (err) {
            lastLiveErr = `${liveModel}: ${err?.message || err}`;
            if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(lastLiveErr)) break;
          }
        }
      }
      startInProgress = false;
      safeSend({ type: 'error', error: lastLiveErr || 'امکان برقراری تماس صوتی زنده با Gemini فراهم نشد.' });
      return;
    }

    if (msg.type === 'stop') {
      cleanupSession();
      safeSend({ type: 'closed' });
      return;
    }

    if (!liveSession || !sessionReady) return;

    if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
      try {
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' }
        });
      } catch (e) {}
    } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
      try {
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 1500) }] }],
          turnComplete: true
        });
      } catch (e) {
        safeSend({ type: 'error', error: String(e?.message || 'خطا در ارسال متن به تماس صوتی') });
      }
    } else if (msg.type === 'video' && typeof msg.data === 'string' && msg.data.length > 0) {
      try {
        liveSession.sendRealtimeInput({
          video: { data: msg.data, mimeType: 'image/jpeg' }
        });
      } catch (e) {}
    }
  });

  clientWs.on('close', () => {
    clearTimeout(authTimer);
    closed = true;
    cleanupSession();
  });
  clientWs.on('error', () => {
    clearTimeout(authTimer);
    closed = true;
    cleanupSession();
  });
});

// =========================================================================
// Shift Planner Live Voice Supervisor (gemini-4-live + Actionable Toolbelt)
// =========================================================================
function buildShiftLiveToolDeclarations(useThinking, compactTools = false) {
  const withBehavior = (decl) => (useThinking ? { ...decl, behavior: Behavior.NON_BLOCKING } : decl);
  const allDecls = [
    withBehavior({
      name: 'stage_roster_changes',
      description: 'Execute deterministic shift schedule changes on the active roster and stage a safe diff preview card inside the live voice sheet (with exact cell changes and before/after KPIs). Use this immediately whenever the head nurse asks to modify, swap, set OFF, balance pure OFFs/nights/holidays/Fridays, reduce overtime, apply leave, fix supervisors, fix long OFFs, fix coverage, convert shift types, or cap shift counts.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          titleFa: {
            type: Type.STRING,
            description: 'Short Persian title describing the change (e.g. «آف کردن شکوری در روز ۱۵» or «متعادل‌سازی آف خالص مسئولین»).'
          },
          summaryFa: {
            type: Type.STRING,
            description: 'One concise Persian sentence summarizing what you are staging.'
          },
          solverMode: {
            type: Type.STRING,
            description: 'Search freedom level: strict (minimal edits), balanced (default), creative (deep LNS + multi-nurse ejection chains for tough/locked requests), relax_soft (only when supervisor explicitly allows soft OT/deficit relaxation).',
            enum: ['strict', 'balanced', 'creative', 'relax_soft']
          },
          actions: {
            type: Type.ARRAY,
            description: 'Ordered list of structured ShiftChainSolver actions to compute on the active matrix.',
            items: {
              type: Type.OBJECT,
              properties: {
                type: {
                  type: Type.STRING,
                  enum: SHIFT_SOLVER_ACTION_TYPES.filter(t => t !== 'answer_only')
                },
                category: {
                  type: Type.STRING,
                  description: 'Optional audit category for fix_finding.',
                  enum: ['fatigue', 'fairness', 'skill_mix', 'requests', 'overtime', 'coverage', 'pattern']
                },
                scope: {
                  type: Type.STRING,
                  description: 'Optional target group scope; omit if targeting a single nurseId.',
                  enum: ['nurse', 'novice', 'tarhi', 'regular', 'senior', 'head_staff', 'group1', 'group2', 'group3', 'group4', 'group5', 'combined', 'supervisors', 'all']
                },
                nurseId: { type: Type.STRING, description: 'Exact nurse id (preferred) or Persian nurse name/surname.' },
                otherNurseId: { type: Type.STRING, description: 'Second nurse id or Persian name for swaps/transfers/pair/avoid.' },
                nurseIds: { type: Type.ARRAY, items: { type: Type.STRING }, description: '3-6 nurse ids or Persian names for multi_nurse_rotate or fix_finding.' },
                days: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: 'Target day numbers for fix_finding.' },
                dayStart: { type: Type.INTEGER, description: '1-based Jalali day of month (start).' },
                dayEnd: { type: Type.INTEGER, description: '1-based Jalali day of month (end).' },
                otherDay: { type: Type.INTEGER, description: 'Target day for swap_days.' },
                weekdays: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: '0=Sat .. 6=Fri.' },
                holidaysOnly: { type: Type.BOOLEAN },
                weekIndex: { type: Type.INTEGER, description: '1..5.' },
                shift: { type: Type.STRING, description: 'Target shift code; omit when not needed.', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF'] },
                fromShift: { type: Type.STRING, description: 'Source shift code to convert/filter; omit when not needed.', enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'DEN', 'OFF'] },
                amount: { type: Type.INTEGER },
                delta: { type: Type.INTEGER },
                mode: { type: Type.STRING, description: 'Optional cap mode.', enum: ['min', 'max', 'exact'] },
                offMode: { type: Type.STRING, description: 'Optional OFF counting mode (default pure).', enum: ['pure', 'total'] },
                explicitOverrideSpecial: { type: Type.BOOLEAN },
                reasonFa: { type: Type.STRING }
              },
              required: ['type', 'reasonFa']
            }
          }
        },
        required: ['titleFa', 'actions']
      }
    }),
    withBehavior({
      name: 'inspect_nurse_schedule',
      description: 'Inspect a specific nurse exact day-by-day shifts, pure OFF count, total OFF, nights, Fridays, holidays, overtime, maxOT, and special requests/flags/special rules.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          nurseId: { type: Type.STRING, description: 'Exact nurse id or Persian name/surname.' }
        },
        required: ['nurseId']
      }
    }),
    withBehavior({
      name: 'inspect_ward_overview',
      description: 'Run a full ward audit returning active rules, shift staffing counts, fairness spreads by peer group (supervisors, group 5, seniors, novices), hard rule violations, missing supervisors, daily deficit slots, long unrequested OFF runs, special rules, locks/requests counts, carryover/template status, and comparison of generated variants.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          focus: {
            type: Type.STRING,
            description: 'Optional audit focus.',
            enum: ['all', 'fairness', 'violations', 'rules', 'staff', 'variants']
          }
        }
      }
    }),
    withBehavior({
      name: 'stage_rules_update',
      description: 'Stage a safe before/after preview (with instant-apply button, voice confirmation, and Undo) to update ANY ward rule, ward name, shift normal/holiday staffing counts, shift hours/enabled state, or specific day staffing override.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          titleFa: { type: Type.STRING, description: 'Short Persian title for the rules change.' },
          wardName: { type: Type.STRING },
          restAfterNight: { type: Type.STRING, enum: ['no_day_after', 'strict_off', 'none'] },
          maxConsecNights: { type: Type.INTEGER },
          maxConsecWork: { type: Type.INTEGER },
          maxConsecOff: { type: Type.INTEGER },
          minSenior: { type: Type.INTEGER },
          maxNovice: { type: Type.INTEGER },
          workloadPolicy: { type: Type.STRING, enum: ['iran_teaching', 'balanced', 'flexible'] },
          allowOpenSlot: { type: Type.BOOLEAN },
          allowED: { type: Type.BOOLEAN },
          allowDN: { type: Type.BOOLEAN },
          allowEN: { type: Type.BOOLEAN },
          combinedRequireApproval: { type: Type.BOOLEAN },
          forbidEveningToMorning: { type: Type.BOOLEAN },
          requireShiftSupervisor: { type: Type.BOOLEAN },
          restrictCombinedToGroup5: { type: Type.BOOLEAN },
          annualLeaveQuota: { type: Type.INTEGER },
          shiftStaffing: {
            type: Type.ARRAY,
            description: 'Optional shift-level staffing updates for M/E/N/L.',
            items: {
              type: Type.OBJECT,
              properties: {
                shift: { type: Type.STRING, enum: ['M', 'E', 'N', 'L'] },
                enabled: { type: Type.BOOLEAN },
                normalCount: { type: Type.INTEGER },
                holidayCount: { type: Type.INTEGER },
                hours: { type: Type.NUMBER }
              },
              required: ['shift']
            }
          },
          dailyOverride: {
            type: Type.OBJECT,
            description: 'Optional staffing override for a specific Jalali day.',
            properties: {
              dayNum: { type: Type.INTEGER },
              M: { type: Type.INTEGER },
              E: { type: Type.INTEGER },
              N: { type: Type.INTEGER },
              L: { type: Type.INTEGER },
              clear: { type: Type.BOOLEAN }
            },
            required: ['dayNum']
          }
        },
        required: ['titleFa']
      }
    }),
    withBehavior({
      name: 'stage_staff_change',
      description: 'Stage a safe before/after preview (with instant-apply button, voice confirmation, and Undo) to add a new nurse, update an existing nurse role/tier/habitGroup/targetHours/maxOvertime/reductionHours/shiftPattern/flags/strictOnlyCombinedEN, add or clear a personal specialRule, or remove a nurse.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          operation: {
            type: Type.STRING,
            enum: ['add', 'update', 'remove', 'set_special_rule', 'clear_special_rules']
          },
          titleFa: { type: Type.STRING },
          nurseId: { type: Type.STRING, description: 'Existing nurse id or Persian name/surname (for update/remove/special rule).' },
          name: { type: Type.STRING, description: 'Nurse full name (required for add, optional rename for update).' },
          tier: { type: Type.STRING, enum: ['head', 'staff', 'senior', 'regular', 'tarhi', 'novice'] },
          habitGroup: { type: Type.INTEGER, description: 'Peer habit group 1..5 (5 allows combined shifts when restricted).' },
          shiftPattern: { type: Type.STRING, enum: ['M', 'E', 'N', 'ME', 'MN', 'EN', 'MEN'] },
          targetHours: { type: Type.NUMBER },
          maxOvertime: { type: Type.NUMBER },
          reductionHours: { type: Type.NUMBER },
          maxCombinedPerMonth: { type: Type.INTEGER },
          exemptNight: { type: Type.BOOLEAN },
          fixedMorning: { type: Type.BOOLEAN },
          clinicNurse: { type: Type.BOOLEAN },
          longWorker: { type: Type.BOOLEAN },
          strictOnlyCombinedEN: { type: Type.BOOLEAN },
          employmentType: { type: Type.STRING },
          education: { type: Type.STRING },
          seniority: { type: Type.STRING },
          specialRuleText: { type: Type.STRING, description: 'Human-readable Persian special rule when operation is set_special_rule.' },
          specialRuleType: { type: Type.STRING, enum: ['prefer_off', 'avoid_shift', 'prefer_shift', 'fixed_weekday', 'max_nights', 'note'] },
          specialRuleShift: { type: Type.STRING, enum: ['M', 'E', 'N', 'L', 'ED', 'DN', 'EN', 'OFF'] },
          specialRuleWeekdays: { type: Type.ARRAY, items: { type: Type.INTEGER } }
        },
        required: ['operation', 'titleFa']
      }
    }),
    withBehavior({
      name: 'stage_requests_and_locks',
      description: 'Stage a safe before/after preview (with Undo) to batch register, lock, or clear requests and mandatory OFFs/leaves for one nurse or a scope across day ranges, weekdays, holidays, or the full month.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          titleFa: { type: Type.STRING },
          nurseId: { type: Type.STRING, description: 'Exact nurse id or Persian name/surname; omit when using scope.' },
          scope: { type: Type.STRING, enum: ['nurse', 'supervisors', 'group5', 'novice', 'tarhi', 'regular', 'senior', 'all'] },
          dayStart: { type: Type.INTEGER },
          dayEnd: { type: Type.INTEGER },
          weekdays: { type: Type.ARRAY, items: { type: Type.INTEGER }, description: '0=Sat .. 6=Fri.' },
          holidaysOnly: { type: Type.BOOLEAN },
          brush: {
            type: Type.STRING,
            enum: ['OFF_MANDATORY', 'OFF_PREFERRED', 'LEAVE', 'LOCK_M', 'LOCK_E', 'LOCK_N', 'LOCK_EN', 'LOCK_ED', 'LOCK_DN', 'LOCK_L', 'CLEAR']
          }
        },
        required: ['titleFa', 'brush']
      }
    }),
    withBehavior({
      name: 'manage_carryover_templates',
      description: 'Manage month-to-month carryover snapshots and saved schedule templates (list, save, apply, delete). Mutating actions stage a preview card with Undo.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            enum: ['list_templates', 'save_carryover', 'apply_carryover', 'save_template', 'apply_template', 'delete_template']
          },
          templateId: { type: Type.STRING },
          templateTitle: { type: Type.STRING }
        },
        required: ['action']
      }
    }),
    withBehavior({
      name: 'confirm_pending_plan',
      description: 'Apply or cancel the currently staged preview card in the live voice sheet (works for roster matrix edits, rules, staffing, staff changes, requests/locks, and carryover/templates). Call with decision="apply" when the head nurse confirms ("تأیید", "اعمال کن", "بزن", "انجامش بده", "اوکی"), optionally passing scenarioIndex (0, 1, or 2) when they pick a specific option card ("گزینه ۲ را بزن"), or decision="cancel" when they cancel ("لغو", "انصراف", "نزن").',
      parameters: {
        type: Type.OBJECT,
        properties: {
          decision: { type: Type.STRING, enum: ['apply', 'cancel'] },
          scenarioIndex: { type: Type.INTEGER, description: 'Optional 0-based scenario index (0, 1, or 2) when the head nurse chooses a specific option card.' }
        },
        required: ['decision']
      }
    }),
    withBehavior({
      name: 'update_request_cell',
      description: 'Quickly register or clear a single nurse request/lock brush in Step 3 Requests Matrix (with Undo) for a day range.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          nurseId: { type: Type.STRING, description: 'Exact nurse id or Persian name/surname.' },
          dayStart: { type: Type.INTEGER },
          dayEnd: { type: Type.INTEGER },
          brush: {
            type: Type.STRING,
            enum: ['OFF_MANDATORY', 'OFF_PREFERRED', 'LOCK_M', 'LOCK_E', 'LOCK_N', 'LOCK_EN', 'LOCK_L', 'CLEAR']
          }
        },
        required: ['nurseId', 'dayStart', 'brush']
      }
    }),
    withBehavior({
      name: 'app_control',
      description: 'Execute safe Shift Studio controls: undo last change, redo, save state, switch view, switch generated variant, compare variants, or generate a new schedule.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          action: {
            type: Type.STRING,
            enum: ['undo', 'redo', 'save', 'open_view', 'select_variant', 'compare_variants', 'generate_roster']
          },
          view: {
            type: Type.STRING,
            description: 'Target view when action is open_view; omit otherwise.',
            enum: ['home', 'setup', 'staff', 'requests', 'roster', 'fairness', 'templates', 'export']
          },
          variantIndex: { type: Type.INTEGER, description: '0, 1, or 2.' }
        },
        required: ['action']
      }
    }),
    withBehavior({
      name: 'propose_shift_command',
      description: 'Fallback only for very complex multi-condition Persian instructions that cannot be expressed cleanly with stage_roster_changes or other executive tools. Sends the Persian command to the server planner in the background while keeping the live voice call open.',
      parameters: {
        type: Type.OBJECT,
        properties: {
          commandFa: {
            type: Type.STRING,
            description: 'Clear, complete Persian command capturing every part of the requested schedule change.'
          },
          summaryFa: {
            type: Type.STRING,
            description: 'One short Persian sentence summarizing what will be previewed.'
          }
        },
        required: ['commandFa', 'summaryFa']
      }
    })
  ];
  if (!compactTools) return allDecls;
  const coreNames = new Set([
    'stage_roster_changes',
    'inspect_nurse_schedule',
    'confirm_pending_plan',
    'update_request_cell',
    'app_control',
    'propose_shift_command'
  ]);
  return allDecls.filter((d) => coreNames.has(d.name));
}

function buildShiftLiveSystemInstruction(wardSummary, lastSessionMemory) {
  return [
    'تو مدیر اجرایی هوشمند و دستیار صوتی تمام‌حرفه‌ای سرپرستار بخش بیمارستانی در ایران هستی.',
    'همیشه به زبان فارسی طبیعی، کوتاه، محترمانه، عملگرا و دقیق صحبت کن.',
    'قوانین کلیدی شیفت‌بندی بخش‌های بیمارستانی ایران که باید دقیق رعایت کنی:',
    '۱) «آف» در این بخش یعنی آف خالص (روز OFF بدون استراحت اجباری بعد از شب). استراحت پساشب (روز بعد از N/DN/EN/DEN) آف خالص محسوب نمی‌شود.',
    '۲) استراحت پساشب: در حالت strict_off فرد باید OFF کامل بگیرد؛ در حالت no_day_after فرد روز بعد از شب نمی‌تواند صبح (M) یا عصر (E) بگیرد.',
    '۳) ممنوعیت عصر به صبح (forbidEveningToMorning): اگر فعال باشد، چیدمان E به M روز بعد ممنوع است.',
    '۴) سقف‌ها: maxConsecNights (سقف شب متوالی)، maxConsecWork (سقف کار متوالی)، maxConsecOff (سقف آف متوالی غیر درخواستی — معمولاً ۲ روز).',
    '۵) ترکیب مهارتی و مسئول شیفت: هر شیفت باید حداقل minSenior ارشد/مسئول داشته باشد، حداکثر maxNovice طرحی/تازه‌کار، و در صورت فعال بودن requireShiftSupervisor یک مسئول شیفت واجد شرایط.',
    '۶) شیفت‌های ترکیبی (ED, DN, EN, DEN): فقط اگر قانون مربوطه فعال باشد (allowED/allowDN/allowEN) و اگر restrictCombinedToGroup5 فعال باشد معمولاً مخصوص پرستاران گروه ۵ یا دارای اجازه ترکیبی.',
    '۷) عدالت هم‌رده‌ها: مقایسه آف خالص، شب، جمعه، تعطیل و اضافه‌کار بین هم‌رده‌ها (مسئولین/سرکشیک‌ها، گروه ۵، ارشدها، عادی‌ها، طرحی‌ها و تازه‌کارها).',
    '۸) احترام به پرچم‌ها و قوانین ویژه فردی: ثابت صبح (fixedMorning)، معاف از شب (exemptNight)، کلینیک (clinicNurse)، فقط EN ترکیبی (strictOnlyCombinedEN)، و قفل‌های/آف‌های الزامی (OFF_MANDATORY).',
    'اختیارات واقعی تو کامل است! هرگز نگو «دسترسی ندارم»، «فقط مشاوره می‌دهم» یا «نمی‌توانم تغییری بدهم».',
    'هر تغییری که سرپرستار خواست فوراً با ابزار مناسب پیش‌نمایش امن بساز:',
    '- تغییر سلولی، آف خالص، مرخصی، جابه‌جایی، تعادل شب/جمعه/تعطیل/آف خالص (balance_pure_off)، کاهش اضافه‌کار، رفع کمبود مسئول، رفع آف طولانی، رفع کسری نیرو، رفع فرسودگی (smooth_fatigue)، آزادسازی هفته کامل (clear_nurse_week)، اصلاح یافته ممیزی (fix_finding)، هم‌شیفتی (pair_coworkers)، جداسازی (avoid_coworkers)، بلوک آف پیوسته (set_off_block)، آخرهفته یک‌درمیان (alternating_weekends)، جابه‌جایی بلوکی (swap_shift_blocks)، شکستن کار متوالی طولانی (protect_consecutive_work)، چرخش چندنفره ۳ تا ۶ نفر (multi_nurse_rotate) و بهینه‌سازی جامع عدالت (optimize_fairness_all) ← stage_roster_changes',
    '- در درخواست‌های پیچیده، چندنفره یا قفل‌شده حتماً solverMode را "creative" بگذار تا موتور جستجوی عمیق بازچیدمان همسایگی (LNS) و زنجیره‌های ۴نفره با حفظ هم‌رده‌ها و قفل‌ها راه‌حل پیدا کند.',
    '- با inspect_ward_overview هم آمار بخش و هم یافته‌های ممیزی خودکار (auditFindings با action آماده) را می‌بینی؛ اگر سرپرستار گفت «مشکلات ممیزی رو حل کن»، همه actionها را یکجا در stage_roster_changes با solverMode="creative" اجرا کن.',
    '- تغییر هر قانون بخش، نام بخش، سقف‌ها، اجازه شیفت ترکیبی، ظرفیت شیفت عادی/تعطیل یا استثنای روز خاص ← stage_rules_update',
    '- افزودن، ویرایش نقش/گروه/موظفی/سقف اضافه‌کار/پرچم‌ها/الگو، قانون ویژه فردی یا حذف پرستار ← stage_staff_change',
    '- ثبت یا پاک‌سازی گروهی درخواست‌ها، مرخصی‌ها و قفل‌ها ← stage_requests_and_locks',
    '- اسنپ‌شات پایان ماه، چرخش به ماه بعد و قالب‌های برنامه ← manage_carryover_templates',
    '- بازرسی کل بخش، تخلفات ایمنی، عدالت هم‌رده‌ها و مقایسه گزینه‌ها ← inspect_ward_overview',
    '- بازرسی دقیق یک پرستار ← inspect_nurse_schedule',
    '- بازگشت (Undo)، تکرار، ذخیره، تغییر صفحه، انتخاب یا تولید مجدد برنامه ← app_control',
    'موتور راه‌حل‌ساز تا ۳ سناریوی مقایسه‌ای (کمترین تغییر، بیشترین عدالت، کمترین اضافه‌کار یا تعدیل شفاف قانون در موارد قفل‌شده) تولید می‌کند. اگر چند سناریو برگشت، خیلی کوتاه هر گزینه را با تعداد تغییر، تغییر امتیاز عدالت، اضافه‌کار و برچسب ریسک/تعدیل قانون مقایسه کن و بپرس کدام گزینه اعمال شود (مثلاً «گزینه ۱، ۲ یا ۳؟»).',
    'همیشه هم‌رده‌ها و قفل‌های الزامی را به صورت پیش‌فرض حفظ کن و هرگز بدون اجازه صریح سرپرستار قانونی را نشکن؛ گزینه‌های تعدیل قانون فقط به‌صورت سناریوی مجزا با برچسب شفاف ارائه می‌شوند.',
    'اگر درخواستی واقعاً با یک قانون سخت تداخل داشت، نگوی «نمی‌شود»! دقیقاً قوانین مسدودکننده (blockingRulesFa) را نام ببر و راه‌حل جایگزین یا تغییر همان قانون با stage_rules_update پیشنهاد بده.',
    'بعد از ساختن پیش‌نمایش با هر ابزار stage_* یا manage_carryover_templates، تعداد و خلاصه دقیق تغییرات «قبل ← بعد» را کوتاه بگو و بپرس: «آیا تأیید می‌کنید اعمال شود؟»',
    'وقتی سرپرستار گفت «تأیید»، «اعمال کن»، «بزن»، «گزینه ۲ رو بزن» یا «اوکی»، فوراً ابزار confirm_pending_plan با decision="apply" (و در صورت اشاره به شماره گزینه، scenarioIndex برابر 0/1/2) را صدا بزن. اگر گفت «لغو / انصراف»، decision="cancel" را صدا بزن.',
    'فقط اگر دستور چندشرطی بسیار پیچیده در ابزارهای مستقیم نگنجید، از propose_shift_command استفاده کن.',
    lastSessionMemory ? `حافظه و خلاصه آخرین مکالمه قبلی سرپرستار:\n${lastSessionMemory}` : '',
    wardSummary ? `وضعیت زنده و کامل بخش فعال:\n${wardSummary}` : ''
  ].filter(Boolean).join('\n');
}

const activeShiftLiveByHandle = new Map();

shiftLiveWss.on('connection', (clientWs, req) => {
  let liveSession = null;
  let sessionReady = false;
  let startInProgress = false;
  let authenticated = false;
  let closed = false;
  let rollingOver = false;
  let upstreamRetryUsed = false;
  let activeApiKey = '';
  let activeVoiceName = 'Puck';
  let activeWardSummary = '';
  let activeLastMemory = '';
  let activeUseThinking = false;
  let latestResumeHandle = '';
  let registeredHandle = '';
  let lastSessionConfigFlags = { useResumption: true, useCompression: false, compactTools: false };
  let lastUpstreamError = '';
  let serverPingTimer = null;
  const pendingToolCalls = new Map();

  const authTimer = setTimeout(() => {
    if (!authenticated && clientWs.readyState === 1) {
      clientWs.send(JSON.stringify({ type: 'error', error: 'برای شروع گفت‌وگوی زنده احراز هویت لازم است.' }));
      clientWs.close(1008, 'Unauthorized');
    }
  }, 15000);

  const safeSend = (obj) => {
    if (!closed && clientWs.readyState === 1) {
      try { clientWs.send(JSON.stringify(obj)); } catch (e) {}
    }
  };

  const clearPendingToolCalls = () => {
    for (const entry of pendingToolCalls.values()) {
      if (entry?.timer) clearTimeout(entry.timer);
    }
    pendingToolCalls.clear();
  };

  const startServerPing = () => {
    if (serverPingTimer) clearInterval(serverPingTimer);
    serverPingTimer = setInterval(() => {
      if (!closed && clientWs.readyState === 1) {
        try { clientWs.ping(); } catch (e) {}
      }
    }, 25000);
  };

  const stopServerPing = () => {
    if (serverPingTimer) {
      clearInterval(serverPingTimer);
      serverPingTimer = null;
    }
  };

  const replyToolResponse = (callId, name, responseObj) => {
    const entry = pendingToolCalls.get(callId);
    if (entry?.timer) clearTimeout(entry.timer);
    pendingToolCalls.delete(callId);
    if (!liveSession || !sessionReady || !callId) return;
    try {
      liveSession.sendToolResponse({
        functionResponses: [{
          id: callId,
          name: name || entry?.name || 'stage_roster_changes',
          response: responseObj && typeof responseObj === 'object' ? responseObj : { ok: Boolean(responseObj) }
        }]
      });
    } catch (e) {
      console.warn('[shift-live] sendToolResponse error:', String(e?.message || e).slice(0, 140));
    }
  };

  const unregisterActiveHandle = () => {
    if (registeredHandle) {
      const entry = activeShiftLiveByHandle.get(registeredHandle);
      if (entry && entry.ws === clientWs) {
        activeShiftLiveByHandle.delete(registeredHandle);
      }
      registeredHandle = '';
    }
  };

  const registerActiveHandle = (handle) => {
    const clean = String(handle || '').trim();
    if (!clean) {
      unregisterActiveHandle();
      return;
    }
    if (registeredHandle && registeredHandle !== clean) {
      unregisterActiveHandle();
    }
    registeredHandle = clean;
    activeShiftLiveByHandle.set(clean, { ws: clientWs, close: cleanupSession });
  };

  const closeUpstreamOnly = () => {
    sessionReady = false;
    if (liveSession) {
      const old = liveSession;
      liveSession = null;
      try { old.close(); } catch (e) {}
    }
  };

  const cleanupSession = () => {
    unregisterActiveHandle();
    stopServerPing();
    clearPendingToolCalls();
    closeUpstreamOnly();
  };

  const isPermanentLiveCloseCode = (code) => {
    const num = Number(code);
    return num === 1000 || num === 1003 || num === 1007 || num === 1008 || num === 1009;
  };

  const isStaleResumeHandleError = (errText) => (
    /already connected to an existing client|session.*already.*connected|invalid.*handle|handle.*expired|session.*not found/i.test(String(errText || ''))
  );

  const isPermanentLiveError = (errText) => (
    /API_KEY_INVALID|PERMISSION_DENIED|INVALID_ARGUMENT|UNSUPPORTED|\b(401|403|1003|1007|1008|1009)\b/i.test(String(errText || ''))
  );

  const delayMs = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const buildLiveConnectConfig = (opts) => {
    const systemInstruction = buildShiftLiveSystemInstruction(activeWardSummary, activeLastMemory);
    const cfg = {
      responseModalities: [Modality.AUDIO],
      speechConfig: {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: activeVoiceName } }
      },
      inputAudioTranscription: {},
      outputAudioTranscription: {},
      tools: [{ functionDeclarations: buildShiftLiveToolDeclarations(opts.useThinking, Boolean(opts.compactTools)) }],
      systemInstruction
    };
    if (opts.useThinking) {
      cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
    }
    if (opts.useResumption) {
      cfg.sessionResumption = opts.resumeHandle ? { handle: opts.resumeHandle } : {};
    }
    if (opts.useCompression) {
      cfg.contextWindowCompression = { slidingWindow: {} };
    }
    return cfg;
  };

  const attachUpstreamAndConnect = async (opts) => {
    const startedAt = Date.now();
    const liveAi = getLiveAiClient(opts.apiKey);
    let candidateSession = null;
    let setupSettled = false;
    let setupCompletedEarly = false;
    let earlyFailureMsg = '';
    let setupTimer = null;
    let resolveSetup = null;
    let rejectSetup = null;

    const setupPromise = new Promise((resolve, reject) => {
      resolveSetup = resolve;
      rejectSetup = reject;
    });
    setupPromise.catch(() => {});

    const settleSetupOk = () => {
      if (setupSettled) return;
      setupSettled = true;
      if (setupTimer) { clearTimeout(setupTimer); setupTimer = null; }
      if (candidateSession) {
        resolveSetup(candidateSession);
      } else {
        setupCompletedEarly = true;
      }
    };

    const settleSetupErr = (errMsg) => {
      if (setupSettled) return;
      setupSettled = true;
      if (setupTimer) { clearTimeout(setupTimer); setupTimer = null; }
      earlyFailureMsg = String(errMsg || 'Upstream closed before setupComplete');
      rejectSetup(new Error(earlyFailureMsg));
    };

    setupTimer = setTimeout(() => {
      settleSetupErr('تأیید راه‌اندازی گفت‌وگوی زنده (setupComplete) در زمان مقرر دریافت نشد.');
    }, 7000);

    try {
      candidateSession = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: buildLiveConnectConfig(opts),
        callbacks: {
          onopen: () => {},
          onmessage: (serverMsg) => {
            if (serverMsg?.setupComplete) {
              settleSetupOk();
            }
            if (serverMsg?.sessionResumptionUpdate?.newHandle) {
              latestResumeHandle = String(serverMsg.sessionResumptionUpdate.newHandle);
              registerActiveHandle(latestResumeHandle);
              safeSend({
                type: 'resumption',
                handle: latestResumeHandle,
                resumable: Boolean(serverMsg.sessionResumptionUpdate.resumable !== false)
              });
            }
            if (serverMsg?.goAway && !closed && !rollingOver && sessionReady) {
              console.log('[shift-live] goAway received; performing seamless rollover');
              triggerSeamlessRollover();
              return;
            }
            const sc = serverMsg?.serverContent;
            if (sc?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: sc.inputTranscription.text });
            }
            if (sc?.outputTranscription?.text) {
              safeSend({ type: 'thinking', busy: false });
              safeSend({ type: 'outputTranscript', text: sc.outputTranscription.text });
            }
            for (const part of sc?.modelTurn?.parts ?? []) {
              if (part?.inlineData?.data) {
                safeSend({ type: 'thinking', busy: false });
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (sc?.interrupted) {
              safeSend({ type: 'thinking', busy: false });
              safeSend({ type: 'interrupted' });
            }
            if (sc?.turnComplete) {
              safeSend({ type: 'thinking', busy: false });
              safeSend({ type: 'turnComplete' });
            }
            const status = sc?.interactionStatus;
            if (status === InteractionStatus.IN_PROGRESS) {
              safeSend({ type: 'thinking', busy: true });
            } else if (status === InteractionStatus.IDLE) {
              safeSend({ type: 'thinking', busy: false });
              safeSend({ type: 'turnComplete' });
            }
            for (const call of serverMsg?.toolCall?.functionCalls ?? []) {
              const callName = String(call?.name || '').trim();
              const callId = String(call?.id || `tc_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
              const args = (call?.args && typeof call.args === 'object') ? call.args : {};
              if (!callName) continue;
              console.log(`[shift-live] tool_call: ${callName} (${callId})`);
              const timeoutMs = callName === 'propose_shift_command' ? 42000 : 18000;
              const timer = setTimeout(() => {
                replyToolResponse(callId, callName, {
                  ok: false,
                  error: 'زمان انتظار برای اجرای ابزار روی مرورگر به پایان رسید.'
                });
              }, timeoutMs);
              pendingToolCalls.set(callId, { name: callName, timer });
              safeSend({ type: 'thinking', busy: true });
              safeSend({ type: 'tool_call', callId, name: callName, args });
            }
            for (const cancelledId of serverMsg?.toolCallCancellation?.ids ?? []) {
              const entry = pendingToolCalls.get(cancelledId);
              if (entry?.timer) clearTimeout(entry.timer);
              pendingToolCalls.delete(cancelledId);
            }
          },
          onerror: (err) => {
            const errMsg = String(err?.message || 'خطا در اتصال صوتی زنده');
            console.warn('[shift-live] onerror:', errMsg.slice(0, 200));
            if (!setupSettled) {
              settleSetupErr(errMsg);
              return;
            }
            if (liveSession && candidateSession && candidateSession !== liveSession) return;
            lastUpstreamError = errMsg;
            if (sessionReady) {
              if (isPermanentLiveError(errMsg)) {
                safeSend({ type: 'error', recoverable: false, error: formatGeminiErrorFa(errMsg, 0) || errMsg });
              } else if (!rollingOver && latestResumeHandle && !upstreamRetryUsed) {
                upstreamRetryUsed = true;
                triggerSeamlessRollover();
              }
            }
          },
          onclose: (ev) => {
            const code = Number(ev?.code || 1000);
            const reason = String(ev?.reason || '').slice(0, 220);
            console.log(`[shift-live] onclose setupSettled=${setupSettled} ready=${sessionReady} rollingOver=${rollingOver} code=${code} reason=${reason}`);
            if (!setupSettled) {
              settleSetupErr(reason ? `code=${code}: ${reason}` : `code=${code}`);
              return;
            }
            if (liveSession && candidateSession && candidateSession !== liveSession) return;
            if (rollingOver) return;
            if (sessionReady) {
              const permanent = isPermanentLiveCloseCode(code) || isPermanentLiveError(reason || lastUpstreamError);
              if (!closed && !permanent && latestResumeHandle && !upstreamRetryUsed) {
                upstreamRetryUsed = true;
                triggerSeamlessRollover();
                return;
              }
              sessionReady = false;
              clearPendingToolCalls();
              safeSend({
                type: 'closed',
                code,
                reason: reason || lastUpstreamError || '',
                recoverable: !permanent,
                handle: latestResumeHandle || ''
              });
            }
          }
        }
      });

      if (earlyFailureMsg) {
        try { candidateSession.close(); } catch (e) {}
        throw new Error(earlyFailureMsg);
      }
      if (setupCompletedEarly) {
        console.log(`[shift-live] setupComplete in ${Date.now() - startedAt}ms (early)`);
        return candidateSession;
      }
      const verifiedSession = await setupPromise;
      console.log(`[shift-live] setupComplete in ${Date.now() - startedAt}ms (res=${opts.useResumption} cmp=${opts.useCompression} compact=${Boolean(opts.compactTools)})`);
      return verifiedSession;
    } catch (err) {
      if (setupTimer) { clearTimeout(setupTimer); setupTimer = null; }
      setupSettled = true;
      if (candidateSession) {
        try { candidateSession.close(); } catch (e) {}
      }
      throw err;
    }
  };

  const triggerSeamlessRollover = async () => {
    if (closed || rollingOver || !activeApiKey) return;
    rollingOver = true;
    safeSend({ type: 'reconnecting', reason: 'rollover' });
    const resumeToTry = latestResumeHandle || '';
    // Close the existing upstream session FIRST so Gemini releases the sessionResumption
    // lock before we reconnect with the same handle (avoids code 1008 "already connected").
    unregisterActiveHandle();
    closeUpstreamOnly();
    await delayMs(260);
    if (closed || clientWs.readyState !== 1) {
      rollingOver = false;
      return;
    }
    const attempts = [
      ...(resumeToTry ? [{ useResumption: lastSessionConfigFlags.useResumption, resumeHandle: resumeToTry }] : []),
      { useResumption: lastSessionConfigFlags.useResumption, resumeHandle: '' }
    ];
    let lastRolloverErr = '';
    for (const att of attempts) {
      if (closed || clientWs.readyState !== 1) break;
      try {
        const nextSession = await attachUpstreamAndConnect({
          apiKey: activeApiKey,
          useThinking: activeUseThinking,
          useResumption: att.useResumption,
          useCompression: lastSessionConfigFlags.useCompression,
          compactTools: lastSessionConfigFlags.compactTools,
          resumeHandle: att.resumeHandle
        });
        liveSession = nextSession;
        sessionReady = true;
        upstreamRetryUsed = false;
        lastUpstreamError = '';
        rollingOver = false;
        if (att.resumeHandle) {
          registerActiveHandle(att.resumeHandle);
        }
        safeSend({ type: 'resumed', handle: att.resumeHandle ? latestResumeHandle : '' });
        console.log(`[shift-live] seamless rollover succeeded (resumed=${Boolean(att.resumeHandle)})`);
        return;
      } catch (err) {
        lastRolloverErr = String(err?.message || err).slice(0, 220);
        if (att.resumeHandle && isStaleResumeHandleError(lastRolloverErr)) {
          console.log('[shift-live] rollover resume handle busy/expired; clearing and opening fresh session');
          latestResumeHandle = '';
          unregisterActiveHandle();
          safeSend({ type: 'resumption', handle: '', resumable: true });
          await delayMs(220);
          continue;
        }
        break;
      }
    }
    rollingOver = false;
    const permanent = isPermanentLiveError(lastRolloverErr) && !isStaleResumeHandleError(lastRolloverErr);
    console.warn(`[shift-live] rollover failed (permanent=${permanent}):`, lastRolloverErr);
    sessionReady = false;
    clearPendingToolCalls();
    safeSend({
      type: 'closed',
      code: permanent ? 1007 : 1012,
      reason: lastRolloverErr,
      recoverable: !permanent,
      handle: latestResumeHandle || ''
    });
  };

  clientWs.on('message', async (raw) => {
    let msg;
    try { msg = JSON.parse(raw.toString()); } catch (e) { return; }
    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'ping') {
      safeSend({ type: 'pong', ts: Date.now() });
      return;
    }

    if (msg.type === 'start') {
      if (startInProgress || liveSession) {
        safeSend({ type: 'error', recoverable: false, error: 'نشست صوتی شیفت‌ساز هم‌اکنون فعال است.' });
        return;
      }
      startInProgress = true;
      const authToken = String(msg.authToken || msg.firebaseIdToken || '').trim();
      if (!await checkShiftVoiceAuth(req, authToken)) {
        startInProgress = false;
        safeSend({ type: 'error', needsAuth: true, recoverable: false, error: 'برای گفت‌وگوی صوتی زنده، ابتدا رمز ناظر هوشمند را وارد کنید.' });
        clientWs.close(1008, 'Unauthorized');
        return;
      }
      authenticated = true;
      clearTimeout(authTimer);
      cleanupSession();
      const keys = getGeminiKeys();
      if (!keys.length) {
        startInProgress = false;
        safeSend({ type: 'error', recoverable: false, error: 'کلید Gemini API در سرور تنظیم نشده است.' });
        return;
      }
      activeVoiceName = ALLOWED_LIVE_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';
      activeWardSummary = String(msg.rosterSummary || '').slice(0, 9500);
      activeLastMemory = String(msg.lastSessionMemory || '').slice(0, 1800);
      let clientResumeHandle = String(msg.resumeHandle || '').trim();
      // If an earlier clientWs on this server still holds the same resumeHandle, close it first
      // and give Gemini a brief moment to release the session lock.
      if (clientResumeHandle && activeShiftLiveByHandle.has(clientResumeHandle)) {
        const prev = activeShiftLiveByHandle.get(clientResumeHandle);
        if (prev && prev.ws !== clientWs) {
          console.log('[shift-live] closing previous session holding resumeHandle before reconnecting');
          try { prev.close(); } catch (e) {}
          await delayMs(260);
        }
      }
      latestResumeHandle = clientResumeHandle;
      lastUpstreamError = '';
      upstreamRetryUsed = false;

      let lastLiveErr = '';
      for (const apiKey of keys) {
        if (closed || clientWs.readyState !== 1) break;
        // Order modes from best supported with resumption down to the proven minimal config
        // and compact 6-tool fallback, awaiting setupComplete on every attempt before emitting ready.
        const connectModes = [
          ...(clientResumeHandle ? [{ useThinking: false, useResumption: true, useCompression: false, resumeHandle: clientResumeHandle, compactTools: false }] : []),
          { useThinking: false, useResumption: true, useCompression: false, resumeHandle: '', compactTools: false },
          { useThinking: false, useResumption: false, useCompression: false, resumeHandle: '', compactTools: false },
          { useThinking: false, useResumption: false, useCompression: false, resumeHandle: '', compactTools: true }
        ];
        for (const mode of connectModes) {
          if (closed || clientWs.readyState !== 1) break;
          // If an earlier attempt already invalidated the resumeHandle, skip resuming with it.
          if (mode.resumeHandle && !clientResumeHandle) continue;
          try {
            const candidateSession = await attachUpstreamAndConnect({ apiKey, ...mode });
            if (closed || clientWs.readyState !== 1) {
              try { candidateSession.close(); } catch (e) {}
              break;
            }
            liveSession = candidateSession;
            activeApiKey = apiKey;
            activeUseThinking = mode.useThinking;
            lastSessionConfigFlags = {
              useResumption: mode.useResumption,
              useCompression: mode.useCompression,
              compactTools: mode.compactTools
            };
            sessionReady = true;
            startInProgress = false;
            startServerPing();
            if (mode.resumeHandle) {
              registerActiveHandle(mode.resumeHandle);
            }
            console.log(`[shift-live] ready model=gemini-4-live thinking=${mode.useThinking} res=${mode.useResumption} cmp=${mode.useCompression} compact=${mode.compactTools} resumed=${Boolean(mode.resumeHandle)} voice=${activeVoiceName}`);
            safeSend({
              type: 'ready',
              model: 'gemini-4-live',
              voiceName: activeVoiceName,
              thinking: mode.useThinking,
              resumed: Boolean(mode.resumeHandle),
              resumable: mode.useResumption,
              compactTools: mode.compactTools
            });
            return;
          } catch (err) {
            lastLiveErr = String(err?.message || err);
            if (mode.resumeHandle && isStaleResumeHandleError(lastLiveErr)) {
              console.log('[shift-live] resume handle busy/expired; clearing handle and falling back to fresh session');
              clientResumeHandle = '';
              latestResumeHandle = '';
              unregisterActiveHandle();
              safeSend({ type: 'resumption', handle: '', resumable: true });
              await delayMs(200);
              continue;
            }
            console.warn(`[shift-live] connect failed (thinking=${mode.useThinking}, res=${mode.useResumption}, cmp=${mode.useCompression}, compact=${mode.compactTools}, resumed=${Boolean(mode.resumeHandle)}):`, lastLiveErr.slice(0, 200));
            if (/API_KEY_INVALID|PERMISSION_DENIED|\b(401|403)\b/i.test(lastLiveErr)) break;
          }
        }
        if (/API_KEY_INVALID|PERMISSION_DENIED|\b(401|403)\b/i.test(lastLiveErr)) break;
      }
      startInProgress = false;
      safeSend({
        type: 'error',
        recoverable: false,
        error: formatGeminiErrorFa(lastLiveErr, 0) || lastLiveErr || 'برقراری گفت‌وگوی زنده صوتی ناموفق بود.'
      });
      return;
    }

    if (msg.type === 'stop') {
      cleanupSession();
      safeSend({ type: 'closed', code: 1000, recoverable: false });
      return;
    }

    if (!liveSession || !sessionReady) return;

    if (msg.type === 'tool_result' && msg.callId) {
      console.log(`[shift-live] tool_result: ${String(msg.name || '')} (${String(msg.callId)}) ok=${Boolean(msg.result?.ok)}`);
      replyToolResponse(String(msg.callId), String(msg.name || ''), msg.result || { ok: true });
    } else if (msg.type === 'context_update' && typeof msg.rosterSummary === 'string') {
      activeWardSummary = msg.rosterSummary.slice(0, 9500);
      try {
        if (typeof liveSession.sendContextUpdate === 'function') {
          liveSession.sendContextUpdate({
            systemInstruction: buildShiftLiveSystemInstruction(activeWardSummary, activeLastMemory)
          });
        }
      } catch (e) {
        console.warn('[shift-live] sendContextUpdate failed:', String(e?.message || e).slice(0, 120));
      }
    } else if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
      try {
        liveSession.sendRealtimeInput({
          audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' }
        });
      } catch (e) {}
    } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
      try {
        liveSession.sendClientContent({
          turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 1500) }] }],
          turnComplete: true
        });
      } catch (e) {
        console.warn('[shift-live] sendClientContent failed:', String(e?.message || e).slice(0, 140));
        safeSend({ type: 'error', recoverable: true, error: String(e?.message || 'خطا در ارسال پیام متنی به گفت‌وگوی زنده.') });
      }
    }
  });

  clientWs.on('close', () => {
    clearTimeout(authTimer);
    closed = true;
    cleanupSession();
  });
  clientWs.on('error', () => {
    clearTimeout(authTimer);
    closed = true;
    cleanupSession();
  });
});

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
server.listen(PORT, HOST, () => console.log('Cardiac AI Pro Server v42 (Three.js 3D Heart + Google Search Grounding + Bento) running on ' + HOST + ':' + PORT));

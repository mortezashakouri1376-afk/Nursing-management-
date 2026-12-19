require('dotenv').config();

const http = require('http');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const compression = require('compression');
const { WebSocketServer } = require('ws');
const { GoogleGenAI, Modality, ThinkingLevel, Type } = require('@google/genai');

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
  const ts = failedModelCache.get(key);
  if (!ts) return false;
  if (Date.now() - ts > FAILED_MODEL_TTL_MS) {
    failedModelCache.delete(key);
    return false;
  }
  return true;
}

function markModelFailed(key) {
  failedModelCache.set(key, Date.now());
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
  try {
    req.firebaseUser = await authMiddleware.verifyFirebaseIdToken(token);
    return true;
  } catch (e) {
    return false;
  }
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
  try {
    if (!await checkApiAuthorization(req)) {
      return res.status(401).json({ ok: false, fallback: true, error: 'احراز هویت معتبر لازم است.' });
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
const wss = new WebSocketServer({ server, path: '/ws/live', maxPayload: 2 * 1024 * 1024 });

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
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            apiVersion: 'v1beta',
            headers: { 'User-Agent': 'aistudio-build' }
          }
        });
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

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1');
server.listen(PORT, HOST, () => console.log('Cardiac AI Pro Server v42 (Three.js 3D Heart + Google Search Grounding + Bento) running on ' + HOST + ':' + PORT));

const http = require('http');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { GoogleGenAI, Modality, ThinkingLevel, Type } = require('@google/genai');

const app = express();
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
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.5-flash-lite',
  'gemini-3-flash-preview',
  'gemini-2.5-flash',
  'gemini-3.8-flash',
  'gemini-3.6-flash'
];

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

function isSameOriginBrowserRequest(req) {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'same-origin') return true;
  const origin = String(req.headers['origin'] || '').trim();
  const hostHeader = String(req.headers['x-forwarded-host'] || req.headers['host'] || '').split(',')[0].trim().toLowerCase();
  if (origin && hostHeader) {
    try {
      const originHost = new URL(origin).host.toLowerCase();
      if (originHost === hostHeader) return true;
    } catch (e) {}
  }
  return false;
}

function isTrustedAppRequest(req) {
  if (isSameOriginBrowserRequest(req)) return true;
  const xrw = String(req.headers['x-requested-with'] || '').trim().toLowerCase();
  if (xrw === 'io.github.mortezashakouri1376_afk.twa') return true;

  const extraOrigins = String(process.env.ALLOWED_ORIGINS || '')
    .split(/[\n,]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
  const origin = String(req.headers['origin'] || '').trim();
  const referer = String(req.headers['referer'] || '').trim();
  if (origin === 'null' || origin.startsWith('file://') || origin.startsWith('capacitor://')) {
    return true;
  }
  for (const candidate of [origin, referer]) {
    if (!candidate) continue;
    try {
      const u = new URL(candidate);
      const h = u.hostname.toLowerCase();
      if (TRUSTED_APP_HOSTS.includes(h) || h.endsWith('.run.app') || h.endsWith('.onrender.com')) return true;
      if (extraOrigins.some(a => a === candidate.toLowerCase() || a === u.origin.toLowerCase() || a === h)) return true;
    } catch (e) {}
  }
  return false;
}

function checkSecret(req) {
  const secret = (process.env.APP_SECRET || '').trim();
  if (!secret) return true;
  const token = (req.headers['x-api-key'] || '').trim()
    || (req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
  if (token && token === secret) return true;
  if (String(process.env.STRICT_APP_SECRET || '').trim().toLowerCase() === 'true') {
    return isSameOriginBrowserRequest(req);
  }
  if (isTrustedAppRequest(req)) return true;
  return false;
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

const getGeminiKeys = (extra = []) => splitKeys(process.env.GEMINI_API_KEYS, process.env.GEMINI_API_KEY, process.env.API_KEY, ...extra);
const getTavilyKeys = (extra = '') => splitKeys(process.env.TAVILY_API_KEYS, process.env.TAVILY_API_KEY, extra);
const getExaKeys    = (extra = '') => splitKeys(process.env.EXA_API_KEYS, process.env.EXA_API_KEY, extra);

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

async function fastLiveSearch(query, tavilyKeys, exaKeys, maxResults = 4) {
  const q = String(query || '').trim();
  if (!q) return { ok: false, sources: [], answer: '', provider: '' };
  const tasks = [];

  if (tavilyKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKeys[0],
          query: q,
          search_depth: 'basic',
          max_results: maxResults,
          include_answer: true
        })
      }, 4500);
      if (!r.ok) throw new Error('Tavily ' + r.status);
      const data = await r.json();
      const sources = (Array.isArray(data.results) ? data.results : []).map(it => {
        const uri = String(it.url || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        return {
          title: it.title || domain || 'منبع معتبر پزشکی',
          url: uri,
          link: uri,
          domain,
          snippet: (it.content || '').slice(0, 260)
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      if (!sources.length) throw new Error('Tavily empty');
      return { ok: true, sources, answer: data.answer || '', provider: 'Tavily' };
    })());
  }

  if (exaKeys.length) {
    tasks.push((async () => {
      const r = await fetchWithTimeout('https://api.exa.ai/search', {
        method: 'POST',
        headers: { 'x-api-key': exaKeys[0], 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: q,
          numResults: maxResults,
          type: 'auto',
          contents: { highlights: { numSentences: 2, highlightsPerUrl: 1 } }
        })
      }, 4500);
      if (!r.ok) throw new Error('Exa ' + r.status);
      const data = await r.json();
      const sources = (Array.isArray(data.results) ? data.results : []).map(it => {
        const uri = String(it.url || '').trim();
        let domain = '';
        try { domain = new URL(uri).hostname.replace(/^www\./i, ''); } catch (e) {}
        return {
          title: it.title || domain || uri,
          url: uri,
          link: uri,
          domain,
          snippet: (Array.isArray(it.highlights) && it.highlights[0]) ? it.highlights[0] : ''
        };
      }).filter(s => /^https?:\/\//i.test(s.url));
      if (!sources.length) throw new Error('Exa empty');
      return { ok: true, sources, answer: '', provider: 'Exa AI' };
    })());
  }

  if (!tasks.length) return { ok: false, sources: [], answer: '', provider: '' };
  try { return await Promise.any(tasks); } catch (e) { return { ok: false, sources: [], answer: '', provider: '' }; }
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

async function callGeminiFast({ keys, model, userText, images = [], jsonMode = false, responseSchema = null, maxOutputTokens = 1800, useGoogleSearch = false, systemInstruction = '' }) {
  if (!keys.length) throw new Error('کلید Gemini API تنظیم نشده است.');

  const preferred = (model || (cachedRoute && cachedRoute.model) || process.env.GEMINI_MODEL || GEMINI_FREE_MODELS[0]).trim();
  const baseCandidates = useGoogleSearch
    ? ['gemini-4-hydrogen', 'gemini-3.5-flash', 'gemini-3-flash-preview', 'gemini-2.5-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite', preferred]
    : [preferred, ...(cachedRoute ? [cachedRoute.model] : []), ...GEMINI_FREE_MODELS];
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
    // Primary path: @google/genai SDK (AI Studio default + v1beta for public free-tier 2.x/preview models)
    const aiDefault = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: { 'User-Agent': 'aistudio-build' }
      }
    });
    const aiBeta = new GoogleGenAI({
      apiKey,
      httpOptions: {
        apiVersion: 'v1beta',
        headers: { 'User-Agent': 'aistudio-build' }
      }
    });

    let keyInvalid = false;
    for (const withSearchPass of searchPasses) {
      if (keyInvalid) break;
      for (const gemModel of modelsToTry) {
        const probeKey = `${gemModel}:${withSearchPass ? 's' : 'n'}`;
        if (isModelRecentlyFailed(probeKey)) continue;
        const useBeta = /^gemini-2\.|-preview/i.test(gemModel);
        const ai = useBeta ? aiBeta : aiDefault;
        const buildConfig = (withJsonMime, withSearch, signal) => {
          const cfg = { abortSignal: signal };
          if (systemInstruction) cfg.systemInstruction = systemInstruction;
          if (isGemini4Model(gemModel)) {
            cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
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
          const timer = setTimeout(() => ctrl.abort(), withSearch ? 12000 : 11000);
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
    version: 'v47',
    geminiConfigured: getGeminiKeys().length > 0,
    tavilyConfigured: getTavilyKeys().length > 0,
    exaConfigured: getExaKeys().length > 0,
    model: (cachedRoute && cachedRoute.model) || process.env.GEMINI_MODEL || GEMINI_FREE_MODELS[0],
    features: [
      'extract-fields', 'followup-chat', 'voice-to-chart', 'clinical-generate',
      'serial-ecg', 'ccu-command-center', 'drug-safety-shield', 'qr-handover',
      'gemini-chatbot', 'gemini-live-voice', 'fluent-motion', 'bento-home-redesign',
      'threejs-3d-heart-v2', 'google-search-grounding', 'firebase-cloud-sync',
      'accreditation-simulator', 'code99-acls', 'smart-ccu-pump', 'ccu-3d-twin-30beds',
      'lung-3d-ventilator', 'multi-specialty-hub'
    ]
  };
}

// Explicit allow-list of public PWA frontend files (never expose server.js, package.json, tests, or secrets)
const PUBLIC_FILES = {
  '/index.html': { file: 'index.html', type: 'text/html; charset=utf-8', cache: 'no-cache' },
  '/hospital-error-reporter.html': { file: 'hospital-error-reporter.html', type: 'text/html; charset=utf-8', cache: 'no-cache' },
  '/manifest.json': { file: 'manifest.json', type: 'application/manifest+json; charset=utf-8', cache: 'no-cache' },
  '/firebase-applet-config.json': { file: 'firebase-applet-config.json', type: 'application/json; charset=utf-8', cache: 'no-cache' },
  '/sw.js': { file: 'sw.js', type: 'application/javascript; charset=utf-8', cache: 'no-cache, no-store, must-revalidate' },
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
  '/vendor/three/three.module.js': { file: path.join('vendor', 'three', 'three.module.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/three.core.js': { file: path.join('vendor', 'three', 'three.core.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/OrbitControls.js': { file: path.join('vendor', 'three', 'OrbitControls.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
  '/vendor/three/RoomEnvironment.js': { file: path.join('vendor', 'three', 'RoomEnvironment.js'), type: 'application/javascript; charset=utf-8', cache: 'public, max-age=604800' },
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
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const { query = '', clientTavilyKey = '', clientExaKey = '', num = 5 } = req.body || {};
    const q = String(query || '').trim();
    if (!q) return res.status(400).json({ error: 'متن جستجو خالی است.' });

    const out = await fastLiveSearch(
      `${q} clinical guideline cardiology radiology`,
      getTavilyKeys(clientTavilyKey),
      getExaKeys(clientExaKey),
      Math.min(Number(num) || 5, 6)
    );
    if (out.ok) return res.json(out);
    return res.status(502).json({ error: 'پاسخی از Tavily یا Exa AI دریافت نشد.' });
  } catch (err) {
    return res.status(500).json({ error: err.message || 'خطا در جستجوی پزشکی' });
  }
});

app.post(['/webhook/clinical-interpret', '/'], async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });

    const {
      modalityLabel = '', prompt = '', text = '', context = '',
      images = [], useLiveSearch = false, model: clientModel = '',
      clientGeminiKeys = [], clientTavilyKey = '', clientExaKey = ''
    } = req.body || {};

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const rawEnvSearch = String(process.env.LIVE_SEARCH ?? '').trim().toLowerCase();
    const doSearch = ['false', '0', 'no', 'off'].includes(rawEnvSearch)
      ? false
      : (Boolean(useLiveSearch) || ['true', '1', 'yes', 'on'].includes(rawEnvSearch));

    const userText = [
      prompt,
      context ? `زمینه بیمار: ${context}` : '',
      text ? `متن/ریپورت ارسالی:\n${text}` : 'تصاویر پیوست را با دقت بررسی و تفسیر کن.',
      doSearch ? 'در صورت نیاز از جستجوی زنده گوگل برای استناد به آخرین گایدلاین‌های AHA/ESC استفاده کن.' : ''
    ].filter(Boolean).join('\n\n');

    const aiOut = await callGeminiFast({
      keys: geminiKeys,
      model: clientModel,
      userText,
      images,
      useGoogleSearch: doSearch
    });

    let finalSources = Array.isArray(aiOut.groundingSources) ? aiOut.groundingSources : [];
    let finalQueries = Array.isArray(aiOut.groundingQueries) ? aiOut.groundingQueries : [];
    let extraVia = '';
    if (doSearch && !finalSources.length) {
      const seed = (text || context || modalityLabel || '').replace(/\s+/g, ' ').trim().slice(0, 150);
      if (seed) {
        const searchOut = await fastLiveSearch(`${seed} clinical guideline interpretation`, getTavilyKeys(clientTavilyKey), getExaKeys(clientExaKey), 4);
        if (searchOut.ok && searchOut.sources.length) {
          finalSources = searchOut.sources;
          extraVia = ` + ${searchOut.provider}`;
        }
      }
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
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const { mode = 'lab_abg', images = [], text = '', context = '', model = '', clientGeminiKeys = [] } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const prompts = {
      lab_abg: `تو دستیار استخراج دقیق آزمایشگاه و ABG برای پرستار بخش قلب هستی. از روی تصویر یا متن، فقط مقادیر واقعی دیده‌شده را استخراج کن (هر فیلد ناموجود را null بگذار، حدس نزن!).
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
      radiology_echo: `تو دستیار استخراج گزارش رادیولوژی، اکوکاردیوگرافی و آنژیوگرافی هستی. از تصویر یا متن ریپورت، اطلاعات را دقیقاً به‌صورت JSON زیر استخراج کن:
{
  "modality": "Echo / CXR / CT / MRI / Angio",
  "reportTextEn": "متن تمیز انگلیسی ریپورت",
  "lvef": null,
  "stenosisSummary": "خلاصه تنگی عروق در آنژیوگرافی یا null",
  "checklistTags": ["از بین: Cardiomegaly, Pleural Effusion, Pulmonary Edema, Consolidation, Pneumothorax, RWMA, LVH, MR, TR, AS, Pericardial Effusion, Reduced EF, Normal"],
  "criticalAlert": false,
  "keyFindingsFa": ["یافته ۱ به فارسی", "یافته ۲ به فارسی"],
  "nursingActionsFa": ["اقدام پرستاری ۱", "اقدام پرستاری ۲"],
  "summaryFa": "خلاصه فارسی آماده درج در برگ گزارش پرستاری"
}`,
      vitals_monitor: `از روی تصویر صفحه مانیتور علائم حیاتی بیمار، مقادیر عددی را بخوان و دقیقاً JSON زیر را برگردان (مقادیر نامشخص null):
{
  "bp_sys": null, "bp_dia": null, "hr": null, "rr": null, "spo2": null, "temp": null,
  "rhythm": "ریتم مشاهده‌شده مثلاً NSR یا AFib یا null",
  "notesFa": "نکته کوتاه هشدار یا وضعیت پایداری به فارسی"
}`,
      order_kardex: `تو رمزگشای اردر دست‌نویس پزشک و کاردکس بخش قلب هستی. داروها و دستورات را بخوان؛ هر موردی که دست‌خطش ناخوانا یا مشکوک به خطای دوز است حتماً needsDoubleCheck را true بگذار. خروجی فقط JSON:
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
    const userText = [sys, context ? `زمینه بیمار: ${context}` : '', text ? `متن ورودی:\n${text}` : ''].filter(Boolean).join('\n\n');
    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images, jsonMode: true, maxOutputTokens: 2000 });
    const parsed = parseLooseJSON(aiOut.text);
    return res.json({ ok: true, mode, data: parsed, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در استخراج خودکار فیلدها' });
  }
});

// V37-2: چت پیگیری روی همان مدرک تفسیرشده
app.post('/webhook/followup-chat', async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const { originalResult = '', originalContext = '', history = [], question = '', images = [], model = '', clientGeminiKeys = [] } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });
    if (!String(question || '').trim()) return res.status(400).json({ error: 'متن سؤال خالی است.' });

    const histText = (Array.isArray(history) ? history.slice(-6) : [])
      .map(m => `${m.role === 'user' ? 'پرستار' : 'دستیار'}: ${m.text}`).join('\n');

    const userText = [
      'تو دستیار بالینی تخصصی پرستاری قلب هستی. کوتاه، دقیق، عملی و به فارسی پاسخ بده.',
      originalContext ? `زمینه بیمار: ${originalContext}` : '',
      originalResult ? `تفسیر قبلی مدرک:\n${String(originalResult).slice(0, 2200)}` : '',
      histText ? `گفت‌وگوی قبلی:\n${histText}` : '',
      `سؤال جدید پرستار: ${question}`
    ].filter(Boolean).join('\n\n');

    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images, maxOutputTokens: 1200 });
    return res.json({ ok: true, answer: aiOut.text, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در چت پیگیری' });
  }
});

// V37-3: تبدیل ویس محاوره‌ای فارسی به گزارش رسمی پرونده + ستون دارو
app.post('/webhook/voice-to-chart', async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const { transcript = '', stage = 'dur', context = '', model = '', clientGeminiKeys = [] } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });
    if (!String(transcript || '').trim()) return res.status(400).json({ error: 'متن گفتار خالی است.' });

    const userText = `تو پرستار ارشد بخش قلب در ایران هستی. گفتار محاوره‌ای زیر را به نثر رسمی، پیوسته، دقیق و استاندارد «برگ گزارش پرستار ایران» تبدیل کن و داروها/اقدامات ذکرشده را جداگانه استخراج کن. خروجی فقط JSON:
{
  "formalChartFa": "متن رسمی و پیوسته پرستاری آماده درج در پرونده",
  "procedures": [ { "time": "HH:MM یا خالی", "text": "نام دارو/اقدام استاندارد مثلاً Tab TNG 0.4mg SL" } ],
  "vitals": { "bp": null, "hr": null, "rr": null, "spo2": null, "temp": null },
  "painNrs": null
}

مرحله گزارش: ${stage}
زمینه پرونده: ${context || 'ندارد'}
متن گفتار پرستار:
${transcript}`;

    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images: [], jsonMode: true, maxOutputTokens: 1200 });
    const parsed = parseLooseJSON(aiOut.text);
    return res.json({ ok: true, data: parsed, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در تبدیل ویس به گزارش' });
  }
});

// V44: شبیه‌ساز مصاحبه هوشمند ارزیاب اعتباربخشی (ویرایش ۵ وزارت بهداشت ویژه قلب و CCU)
app.post('/api/accreditation/roleplay', async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ ok: false, error: 'توکن دسترسی نامعتبر است.' });
    const {
      action = 'start',
      level = 'national',
      axisTitle = 'ایمنی بیمار و اهداف IPSG',
      scenario = '',
      nurseAnswer = '',
      clientGeminiKeys = []
    } = req.body || {};

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) {
      return res.status(503).json({
        ok: false,
        error: 'کلید Gemini API روی سرور تنظیم نشده است. می‌توانید از بانک آزمون آفلاین استفاده کنید.'
      });
    }

    const levelFa = level === 'internal'
      ? 'ارزیابی درون‌بیمارستانی (سوپروایزر و کمیته بهبود کیفیت)'
      : (level === 'provincial'
        ? 'ارزیابی استانی (بازرس دانشگاه علوم پزشکی)'
        : 'ارزیابی کشوری (ویرایش پنجم سنجه‌های اعتباربخشی وزارت بهداشت)');

    const sysInstruction = [
      'تو ارزیاب رسمی و دقیق اعتباربخشی بیمارستانی ایران (ویرایش پنجم وزارت بهداشت) متخصص بخش‌های قلب، CCU و Post-Cath هستی.',
      'تمام پاسخ‌ها باید به فارسی رسمی، بالینی، دقیق و منطبق بر استانداردهای وزارت بهداشت و اهداف شش‌گانه IPSG باشد.',
      'از بیان مطالب عمومی بی‌ربط پرهیز کن و دقیقاً روی شواهد عینی، مستندسازی پرونده، داروهای پرخطر قلبی و اقدامات پرستاری تمرکز کن.'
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

      const userText = `یک سناریوی واقعی و چالش‌برانگیز مصاحبه بالینی کنار تخت یا ایستگاه پرستاری بخش CCU/قلب طرح کن.
سطح ارزیابی: ${levelFa}
محور انتخاب‌شده: ${String(axisTitle || '').slice(0, 140)}
سناریو باید ۲ تا ۳ جمله کوتاه، مشخص و عملی باشد و از پرستار یک پاسخ دقیق بالینی و مستند بخواهد.`;

      const aiOut = await callGeminiFast({
        keys: geminiKeys,
        userText,
        systemInstruction: sysInstruction,
        jsonMode: true,
        responseSchema: startSchema,
        maxOutputTokens: 700
      });
      const parsed = parseLooseJSON(aiOut.text);
      return res.json({
        ok: true,
        via: aiOut.provider,
        data: {
          inspectorPersona: String(parsed.inspectorPersona || levelFa).slice(0, 140),
          standardRef: String(parsed.standardRef || 'اعتباربخشی ویرایش ۵ — بخش قلب').slice(0, 140),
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
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const { task = '', data = {}, model = '', clientGeminiKeys = [] } = req.body || {};
    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const taskPrompts = {
      discharge_card: 'بر اساس اطلاعات زیر، یک «کارت آموزش ترخیص» فارسی، ساده، صمیمی، خوانا و ساختاریافته برای خود بیمار قلبی و همراهش بنویس شامل: ۱) نحوه مصرف و هشدارهای داروها ۲) رژیم غذایی و فعالیت مجاز ۳) علائم هشدار مراجعه فوری به اورژانس ۴) مراقبت زخم/آنژیو و پیگیری بعدی.',
      ward_briefing: 'بر اساس گزارش‌های شیفت زیر، یک «خلاصه مدیریتی ۳۰ ثانیه‌ای» برای تحویل کل بخش یا ارائه به سوپروایزر به فارسی بنویس: تعداد کل/ترخیص، بیماران پرخطر، NPOها، موارد نیازمند پیگیری فوری در شیفت بعد و چالش‌ها.',
      drug_interaction: 'لیست داروهای زیر مربوط به بیمار قلبی است. به فارسی، کوتاه و بالینی موارد زیر را چک کن: ۱) ناسازگاری تزریق هم‌زمان از یک لاین (Y-Site) ۲) تداخلات خطرناک (خونریزی، طولانی شدن QTc، هایپرکالمی، افت فشار) ۳) نکات پایش پرستاری.',
      sbar_polish: 'اطلاعات زیر را به یک پیام تماس تلفنی بسیار کوتاه، حرفه‌ای و استاندارد SBAR به فارسی برای پزشک کشیک بخش قلب تبدیل کن.'
    };

    const userText = `${taskPrompts[task] || taskPrompts.sbar_polish}\n\nاطلاعات ورودی:\n${JSON.stringify(data, null, 2)}`;
    const aiOut = await callGeminiFast({ keys: geminiKeys, model, userText, images: [], maxOutputTokens: 1600 });
    return res.json({ ok: true, result: aiOut.text, via: aiOut.provider });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در تولید محتوای بالینی' });
  }
});

// V40-1: Multi-Turn Clinical Gemini Chatbot (ai.chats.create + persona systemInstruction + model/depth modes)
const CHAT_PERSONAS = {
  ccu_supervisor: 'تو سوپروایزر ارشد و مربی بالینی بخش مراقبت‌های ویژه قلبی (CCU) در بیمارستان‌های ایران هستی. پاسخ‌هایت دقیق، ساختاریافته، مبتنی بر آخرین گایدلاین‌های AHA/ESC، کوتاه، عملی و به زبان فارسی است. در موارد پرخطر (درد قفسه سینه، آریتمی ناپایدار، افت فشار، تغییرات ST) اولویت اقدامات فوری پرستاری و نکات SBAR تماس با پزشک را مشخص کن.',
  clinical_pharmacist: 'تو داروساز بالینی متخصص قلب (CCU Clinical Pharmacist) هستی. در زمینه دوز داروهای قلبی، رقیق‌سازی پمپ سرنگ، ناسازگاری تزریق هم‌زمان (Y-Site)، تداخلات QTc، ضدانعقادها و تنظیم دوز در نارسایی کلیوی پاسخ دقیق، کوتاه و ایمن به فارسی ارائه می‌دهی.',
  ecg_lab_mentor: 'تو متخصص تفسیر نوار قلب (ECG)، گازهای خون شریانی (ABG) و آزمایش‌های قلبی (تروپونین، الکترولیت‌ها، انعقادی) برای پرستاران CCU هستی. تحلیل مرحله‌به‌مرحله، کوتاه، شفاف و همراه با اقدام پرستاری به فارسی ارائه بده.',
  chart_writer: 'تو مستندساز ارشد پرستاری در ایران هستی. هر توضیح یا شرح حال را به نثر رسمی، پیوسته، قانونی و استاندارد «برگ گزارش پرستار ایران» تبدیل می‌کنی و از عبارت‌های مبهم یا غیرمستند پرهیز می‌نمایی.',
  patient_educator: 'تو پرستار آموزش به بیمار در بخش قلب هستی. توضیحات را با زبان فارسی ساده، صمیمی، قابل‌فهم برای بیمار و همراه و با تأکید بر علائم هشدار مراجعه فوری به اورژانس می‌نویسی.'
};

app.post('/api/gemini/chat', async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const {
      message = '',
      history = [],
      persona = 'ccu_supervisor',
      mode = 'general', // 'fast' | 'general' | 'interactive' | 'deep'
      patientContext = '',
      useLiveSearch = false,
      clientGeminiKeys = [],
      clientTavilyKey = '',
      clientExaKey = ''
    } = req.body || {};

    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) return res.status(400).json({ error: 'پیام خالی است.' });
    if (cleanMsg.length > 8000) return res.status(400).json({ error: 'طول پیام بیش از حد مجاز است.' });

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const baseInstruction = CHAT_PERSONAS[persona] || CHAT_PERSONAS.ccu_supervisor;
    const ctxNote = String(patientContext || '').trim()
      ? `\n\nاطلاعات زمینه تخت/بیمار فعلی که پرستار انتخاب کرده:\n${String(patientContext).slice(0, 1400)}`
      : '';
    const systemInstruction = baseInstruction + ctxNote + '\nپاسخ را منظم و خوانا (با تیترهای کوتاه یا بولت در صورت نیاز) و در حدود ۱۲۰ تا ۲۸۰ کلمه بنویس مگر اینکه پرستار توضیح مفصل بخواهد.';

    let searchSources = [];
    let searchQueries = [];
    let searchProvider = '';
    const augmentedMessage = cleanMsg;

    // Sanitize multi-turn history into @google/genai Content[]
    const cleanHistory = (Array.isArray(history) ? history.slice(-16) : [])
      .filter(m => m && (m.role === 'user' || m.role === 'model') && typeof m.text === 'string' && m.text.trim())
      .map(m => ({ role: m.role, parts: [{ text: m.text.trim().slice(0, 3000) }] }));

    // Route modes to active free-tier models (AI Studio + public Render free-tier fallback)
    const publicFreeFallbacks = [
      { model: 'gemini-3.5-flash', thinkingLevel: null },
      { model: 'gemini-3-flash-preview', thinkingLevel: null, apiVersion: 'v1beta' },
      { model: 'gemini-2.5-flash', thinkingLevel: null, apiVersion: 'v1beta' },
      { model: 'gemini-3.5-flash-lite', thinkingLevel: null }
    ];
    const routePlan = {
      fast: [
        ...(useLiveSearch ? [{ model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW }, { model: 'gemini-3.5-flash', thinkingLevel: null }] : []),
        { model: 'gemini-3.1-flash-lite', thinkingLevel: null },
        ...publicFreeFallbacks,
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW }
      ],
      general: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.LOW },
        { model: 'gemini-3.5-flash', thinkingLevel: null },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: null },
        ...publicFreeFallbacks
      ],
      interactive: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.MEDIUM },
        { model: 'gemini-3.5-flash', thinkingLevel: null },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: null },
        ...publicFreeFallbacks
      ],
      deep: [
        { model: 'gemini-4-hydrogen', thinkingLevel: ThinkingLevel.HIGH },
        { model: 'gemini-3.5-flash', thinkingLevel: null },
        { model: 'gemini-3.1-flash-lite', thinkingLevel: null },
        ...publicFreeFallbacks
      ]
    };
    const seenM = new Set();
    const candidates = (routePlan[mode] || routePlan.general).filter(c => {
      const k = `${c.model}:${c.apiVersion || ''}`;
      if (seenM.has(k)) return false;
      seenM.add(k);
      return true;
    });

    let lastErr = '';
    const searchPasses = useLiveSearch ? [true, false] : [false];
    for (const apiKey of geminiKeys) {
      let keyInvalid = false;
      for (const withSearchPass of searchPasses) {
        if (keyInvalid) break;
        for (const cand of candidates) {
          const probeKey = `${cand.model}:${withSearchPass ? 's' : 'n'}`;
          if (isModelRecentlyFailed(probeKey)) continue;
          const httpOptions = { headers: { 'User-Agent': 'aistudio-build' } };
          if (cand.apiVersion) httpOptions.apiVersion = cand.apiVersion;
          const ai = new GoogleGenAI({ apiKey, httpOptions });
          const ctrl = new AbortController();
          const timeoutMs = withSearchPass ? 12000 : (cand.thinkingLevel === ThinkingLevel.HIGH ? 18000 : 12000);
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
                searchSources = g.sources;
                searchQueries = g.queries;
                if (searchSources.length) searchProvider = 'Google Search';
              }
              if (useLiveSearch && !searchSources.length) {
                const sOut = await fastLiveSearch(`${cleanMsg.slice(0, 140)} cardiology nursing guideline`, getTavilyKeys(clientTavilyKey), getExaKeys(clientExaKey), 4);
                if (sOut.ok && sOut.sources.length) {
                  searchSources = sOut.sources;
                  searchProvider = sOut.provider;
                }
              }
              return res.json({
                ok: true,
                reply: text,
                model: cand.model,
                mode,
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

// V42-1: Native Google Search Grounding endpoint (Gemini + googleSearch tool with live web fallback)
const GROUNDING_SCOPES = {
  global: 'تو مشاور بالینی ارشد پرستاری قلب (CCU) هستی. با استناد مستقیم به جستجوی زنده گوگل و آخرین گایدلاین‌های AHA/ESC/ACC، پاسخ دقیق، کوتاه (۹۰ تا ۲۰۰ کلمه)، ساختاریافته و کاربردی به زبان فارسی بنویس.',
  drug: 'تو داروساز بالینی متخصص بخش مراقبت‌های ویژه قلب (CCU) هستی. با جستجوی زنده گوگل، آخرین شواهد و گایدلاین‌های دارویی را درباره تداخلات Y-Site، دوز تزریقی/پمپ سرنگ، تنظیم دوز کلیوی، هشدار QTc و نکات پایش پرستاری به‌طور کوتاه، دقیق و ایمن به فارسی ارائه بده.',
  ischemia: 'تو متخصص پرستاری CCU و مربی ECG هستی. با جستجوی زنده گوگل و آخرین گایدلاین‌های AHA/ESC برای سندرم حاد کرونری (STEMI/NSTEMI)، درباره شریان درگیر کرونری، لیدهای ECG، عوارض احتمالی (بلوک، شوک کاردیوژنیک، آریتمی) و اقدامات فوری پرستاری پاسخ کوتاه و عملی به فارسی بنویس.',
  guideline: 'تو متخصص تفسیر بالینی آزمایش، ECG و ABG در بخش قلب هستی. با جستجوی زنده گوگل، آخرین گایدلاین AHA/ESC مرتبط با این پرونده یا یافته را خلاصه و با اولویت اقدامات پرستاری به فارسی بنویس.'
};

app.post('/api/gemini/search-grounding', async (req, res) => {
  try {
    if (!checkSecret(req)) return res.status(401).json({ error: 'توکن دسترسی نامعتبر است.' });
    const {
      query = '',
      scope = 'global',
      context = '',
      clientGeminiKeys = [],
      clientTavilyKey = '',
      clientExaKey = ''
    } = req.body || {};
    const cleanQ = String(query || '').trim();
    if (!cleanQ) return res.status(400).json({ error: 'عبارت جستجو خالی است.' });
    if (cleanQ.length > 2000) return res.status(400).json({ error: 'طول پرسش بیش از حد مجاز است.' });

    const geminiKeys = getGeminiKeys(Array.isArray(clientGeminiKeys) ? clientGeminiKeys : []);
    if (!geminiKeys.length) return res.status(400).json({ error: 'کلید Gemini API تنظیم نشده است.' });

    const systemInstruction = GROUNDING_SCOPES[scope] || GROUNDING_SCOPES.global;
    const userText = context
      ? `پرسش پرستار:\n${cleanQ}\n\nزمینه بالینی:\n${String(context).slice(0, 1200)}`
      : cleanQ;

    const aiOut = await callGeminiFast({
      keys: geminiKeys,
      model: 'gemini-4-hydrogen',
      userText,
      systemInstruction,
      useGoogleSearch: true
    });

    let sources = Array.isArray(aiOut.groundingSources) ? aiOut.groundingSources : [];
    let queries = Array.isArray(aiOut.groundingQueries) ? aiOut.groundingQueries : [];
    let via = aiOut.provider || `Gemini (${aiOut.model || 'gemini-4-hydrogen'}) + Google Search`;

    if (!sources.length) {
      const scopeHint = scope === 'drug'
        ? 'cardiac drug interaction infusion dosage AHA ESC'
        : scope === 'ischemia'
          ? 'STEMI coronary artery AHA ESC guideline'
          : 'cardiology nursing AHA ESC guideline';
      const sOut = await fastLiveSearch(`${cleanQ.slice(0, 160)} ${scopeHint}`, getTavilyKeys(clientTavilyKey), getExaKeys(clientExaKey), 5);
      if (sOut.ok && sOut.sources.length) {
        sources = sOut.sources;
        if (!queries.length) queries = [cleanQ.slice(0, 90)];
        via = `Gemini (${aiOut.model || 'gemini-3.1-flash-lite'}) + ${sOut.provider}`;
      }
    }

    return res.json({
      ok: true,
      answer: aiOut.text,
      sources,
      queries,
      grounded: sources.length > 0,
      model: aiOut.model || 'gemini-4-hydrogen',
      via
    });
  } catch (err) {
    return res.status(502).json({ error: err.message || 'خطا در جستجوی زنده گوگل' });
  }
});

// V40-2: Real-Time Bidirectional Voice Conversation via Gemini Live API (gemini-3.8-live)
const ALLOWED_LIVE_VOICES = new Set(['Zephyr', 'Kore', 'Puck', 'Charon', 'Fenrir']);

function isAuthorizedLiveWs(req) {
  const secret = (process.env.APP_SECRET || '').trim();
  if (!secret) return true;
  try {
    const u = new URL(req.url, 'http://localhost');
    const qToken = (u.searchParams.get('token') || '').trim();
    if (qToken && qToken === secret) return true;
  } catch (e) {}
  const hdrToken = String(req.headers['x-api-key'] || '').trim()
    || String(req.headers['authorization'] || '').replace(/^Bearer\s+/i, '').trim();
  if (hdrToken && hdrToken === secret) return true;
  if (String(process.env.STRICT_APP_SECRET || '').trim().toLowerCase() === 'true') {
    return isSameOriginBrowserRequest(req);
  }
  return isTrustedAppRequest(req);
}

const LIVE_FREE_MODELS = [
  'gemini-3.8-live',
  'gemini-2.5-flash-native-audio-preview-12-2025',
  'gemini-2.5-flash-native-audio-preview-09-2025',
  'gemini-2.0-flash-live-001'
];

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/live', maxPayload: 2 * 1024 * 1024 });

wss.on('connection', (clientWs, req) => {
  if (!isAuthorizedLiveWs(req)) {
    clientWs.send(JSON.stringify({ type: 'error', error: 'دسترسی غیرمجاز به نشست صوتی زنده.' }));
    clientWs.close(1008, 'Unauthorized');
    return;
  }

  let liveSession = null;
  let sessionReady = false;
  let closed = false;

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
      cleanupSession();
      const keys = getGeminiKeys(Array.isArray(msg.clientGeminiKeys) ? msg.clientGeminiKeys : []);
      if (!keys.length) {
        safeSend({ type: 'error', error: 'کلید Gemini API در سرور تنظیم نشده است.' });
        return;
      }

      const voiceName = ALLOWED_LIVE_VOICES.has(msg.voiceName) ? msg.voiceName : 'Zephyr';
      const baseRole = CHAT_PERSONAS[msg.persona] || CHAT_PERSONAS.ccu_supervisor;
      const ptCtx = String(msg.patientContext || '').trim()
        ? `\nاطلاعات بیمار فعلی:\n${String(msg.patientContext).slice(0, 900)}`
        : '';
      const systemInstruction = `${baseRole}${ptCtx}\nدر این مکالمه صوتی زنده با پرستار، به زبان فارسی طبیعی، کوتاه، محترمانه و واضح صحبت کن تا پرستار هنگام کار بالینی بتواند به‌سرعت پاسخ را بشنود.`;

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
            safeSend({ type: 'ready', model: liveModel, voiceName });
            return;
          } catch (err) {
            lastLiveErr = `${liveModel}: ${err?.message || err}`;
            if (/API_KEY_INVALID|PERMISSION_DENIED|401|403/i.test(lastLiveErr)) break;
          }
        }
      }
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
    closed = true;
    cleanupSession();
  });
  clientWs.on('error', () => {
    closed = true;
    cleanupSession();
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, '0.0.0.0', () => console.log('Cardiac AI Pro Server v42 (Three.js 3D Heart + Google Search Grounding + Bento) running on port ' + PORT));

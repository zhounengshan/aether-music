// 随我听 — Hybrid Dual-Engine Music API Client
// Engine A: Direct-CORS Zero-Server Engine (works natively on GitHub Pages in Mainland China!)
// Engine B: flac.music.hi.cn Serverless Proxy Engine (active on Vercel / Cloudflare / Local Python)

const URL_CACHE_KEY = 'aether_url_cache_v1';
const LYRIC_CACHE_KEY = 'aether_lyric_cache_v1';
const PIC_CACHE_KEY = 'aether_pic_cache_v1';
const URL_CACHE_TTL = 45 * 60 * 1000; // 45 minutes

const GD_API_BASE = 'https://music-api.gdstudio.xyz/api.php';

export const PLATFORMS = [
  { id: 'auto', label: '智能聚合 · 自动换源', short: '智能聚合', badge: 'AUTO', desc: '自动聚合多曲源并去重，播放失败自动无缝切源（支持 GitHub Pages 直连）' },
  { id: 'gd:netease', label: '云音直连 · 无损免代理', short: '云音直连', badge: 'FLAC', desc: '免服务器直连无损 FLAC/320K 与双语歌词，GitHub Pages 直接可用' },
  { id: 'gd:joox', label: 'JOOX 直连 · 免代理', short: 'JOOX直连', badge: 'HQ', desc: '免服务器直连海外/粤语曲库，适合作为自动备源' },
  { id: 'kuwo', label: 'K · 酷我无损（代理）', short: 'K 无损', badge: 'FLAC', desc: 'flac.music.hi.cn 酷我无损线路（需 Vercel/本地代理）' },
  { id: 'myhkw:wy', label: 'B · 聚合备用（代理）', short: 'B 备用', badge: 'MP3', desc: 'flac.music.hi.cn 备用线路（需 Vercel/本地代理）' },
  { id: 'quark', label: '夸克 · 网盘资源（代理）', short: '夸克', badge: '云盘', desc: '夸克网盘无损分享链接（需 Vercel/本地代理）' },
];

export const DEFAULT_COVER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#0b152b"/>
          <stop offset="50%" stop-color="#141132"/>
          <stop offset="100%" stop-color="#091f2c"/>
        </linearGradient>
        <linearGradient id="n" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="#00f0ff"/>
          <stop offset="100%" stop-color="#8b5cf6"/>
        </linearGradient>
      </defs>
      <rect width="300" height="300" fill="url(#g)"/>
      <circle cx="150" cy="150" r="95" fill="none" stroke="url(#n)" stroke-width="2" opacity="0.28"/>
      <circle cx="150" cy="150" r="64" fill="none" stroke="url(#n)" stroke-width="2" stroke-dasharray="8 8" opacity="0.45"/>
      <circle cx="150" cy="150" r="24" fill="#06080f" stroke="url(#n)" stroke-width="3"/>
      <circle cx="150" cy="150" r="6" fill="#00f0ff"/>
    </svg>`
  );

let _proxyUrl = '';
let _proxyProvider = null;
let _hasProxy = false;

export function setProxyUrl(url) {
  _proxyUrl = String(url || '').trim().replace(/\/+$/, '');
}

export function getProxyEndpoint() {
  if (_proxyUrl) {
    return _proxyUrl.includes('/api/proxy') ? _proxyUrl : `${_proxyUrl}`;
  }
  return '/api/proxy';
}

export function getProxyProvider() {
  return _proxyProvider;
}

export function hasProxyEngine() {
  return _hasProxy;
}

export function isGdSong(song) {
  return Boolean(song && String(song.platform || '').startsWith('gd:'));
}

export function getSourceLabel(song) {
  if (!song) return 'AUTO';
  if (song.localUrl) return 'LOCAL';
  if (song.platform === 'gd:netease') return '云音直连';
  if (song.platform === 'gd:joox') return 'JOOX 直连';
  if (song.media_id?.startsWith('myhkw:wy:')) return 'B 网易源';
  if (song.media_id?.startsWith('myhkw:kw:')) return 'A 备用源';
  if (song.platform === 'kuwo') return 'K 无损源';
  if (song.platform === 'quark') return '夸克网盘';
  return String(song.platform || 'AUTO').toUpperCase();
}

export function getSongKey(song) {
  if (!song) return '';
  if (song.localUrl) return `local:${song.id}`;
  const plat = song.platform || 'kuwo';
  const sid = song.media_id || song.id;
  return `${plat}:${sid}`;
}

function normText(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/[\(\[（【《》\]\)\-—_·\s]/g, '');
}

function dedupeKey(song) {
  return `${normText(song.name)}::${normText(song.artist).slice(0, 12)}`;
}

export function normalizeCover(url, hiRes = true) {
  if (!url || typeof url !== 'string') return DEFAULT_COVER_SVG;
  let clean = url.trim();
  if (clean.startsWith('//')) clean = `https:${clean}`;
  else if (clean.startsWith('http://')) clean = clean.replace(/^http:\/\//i, 'https://');
  if (hiRes && clean.includes('kuwo.cn/star/albumcover/120/')) {
    clean = clean.replace('/120/', '/500/');
  }
  return clean;
}

export function fallbackCover(url) {
  if (!url || typeof url !== 'string') return DEFAULT_COVER_SVG;
  if (url.includes('/500/')) return url.replace('/500/', '/120/');
  return DEFAULT_COVER_SVG;
}

export function formatDuration(sec) {
  const n = Number(sec);
  if (!Number.isFinite(n) || n <= 0) return '00:00';
  const m = Math.floor(n / 60);
  const s = Math.floor(n % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function formatSongFilename(song, ext = 'mp3') {
  const base = song.artist ? `${song.name} - ${song.artist}` : song.name;
  const safe = String(base || 'track').replace(/[\\/:*?"<>|]/g, '_').trim();
  return `${safe}.${ext}`;
}

export function parseMusicLink(raw) {
  const text = String(raw || '').trim();
  if (!/^(?:https?:\/\/)?(?:(?:y\.)?music\.163\.com|(?:www\.|m\.)?kuwo\.cn)(?:[/?#]|$)/i.test(text)) {
    return null;
  }
  const normalized = /^https?:\/\//i.test(text) ? text : `https://${text.replace(/^\/+/, '')}`;
  let u;
  try {
    u = new URL(normalized);
  } catch {
    return null;
  }
  const host = u.hostname.toLowerCase();
  if (host.endsWith('kuwo.cn')) {
    const path = decodeURIComponent(u.pathname || '').replace(/\/+$/, '');
    const patterns = [
      { type: 'album', re: /\/album_detail\/(\d+)$/ },
      { type: 'playlist', re: /\/playlist_detail\/(\d+)$/ },
      { type: 'song', re: /\/play_detail\/(\d+)$/ },
    ];
    for (const p of patterns) {
      const m = path.match(p.re);
      if (m) return { platform: 'kuwo', type: p.type, id: m[1] };
    }
  }
  if (host.endsWith('music.163.com')) {
    let inner = u;
    const hash = (u.hash || '').replace(/^#/, '');
    if (hash.startsWith('/')) {
      try {
        inner = new URL(hash, 'https://music.163.com');
      } catch {
        inner = u;
      }
    }
    const path = decodeURIComponent(inner.pathname || '').replace(/\/+$/, '');
    for (const type of ['album', 'playlist', 'song']) {
      const m = path.match(new RegExp(`(?:^|/)(?:m/)?${type}(?:/(\\d+))?$`));
      if (m) {
        const id = m[1] || inner.searchParams.get('id');
        if (id && /^\d+$/.test(id)) {
          return { platform: 'kuwo', type, id };
        }
      }
    }
  }
  return null;
}

// --- Cache Helpers ---
function readCacheMap(key) {
  try {
    return JSON.parse(localStorage.getItem(key) || '{}');
  } catch {
    return {};
  }
}

function writeCacheMap(key, map, maxEntries = 100) {
  try {
    const entries = Object.entries(map);
    if (entries.length > maxEntries) {
      entries.sort((a, b) => (b[1].ts || 0) - (a[1].ts || 0));
      map = Object.fromEntries(entries.slice(0, maxEntries));
    }
    localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

// --- Engine Health Detection (Auto-Enables Direct Engine on GitHub Pages!) ---
export async function pingProxy() {
  const endpoint = getProxyEndpoint();
  // Skip hitting /api/proxy on static *.github.io unless user explicitly configured a custom proxy URL
  const isStaticGhPages = !_proxyUrl && typeof location !== 'undefined' && location.hostname.endsWith('.github.io');

  if (!isStaticGhPages) {
    try {
      const sep = endpoint.includes('?') ? '&' : '?';
      const res = await fetch(`${endpoint}${sep}act=ping`, { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (data && data.code === 0) {
          _hasProxy = true;
          _proxyProvider = data.provider || 'custom';
          return { ok: true, provider: _proxyProvider, mode: 'hybrid' };
        }
      }
    } catch {}
  }

  // Fallback / Static GitHub Pages mode: verify Direct-CORS Zero-Server Engine
  _hasProxy = false;
  try {
    const testRes = await fetch(`${GD_API_BASE}?types=search&source=netease&name=a&count=1&pages=1`, { cache: 'no-store' });
    if (testRes.ok) {
      _proxyProvider = 'direct-cors';
      return { ok: true, provider: 'direct-cors', mode: 'direct' };
    }
  } catch {}

  _proxyProvider = 'direct-cors';
  return { ok: true, provider: 'direct-cors', mode: 'direct' };
}

// --- Engine A: Direct-CORS Zero-Server API (GD Studio) ---
async function callGdApi(params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${GD_API_BASE}?${qs}`);
  if (!res.ok) throw new Error(`直连曲源响应异常 (${res.status})`);
  return res.json();
}

function enrichGdSongs(list, source) {
  const picCache = readCacheMap(PIC_CACHE_KEY);
  return (list || []).map((item) => {
    const artistStr = Array.isArray(item.artist) ? item.artist.join(' / ') : String(item.artist || '');
    const pid = item.pic_id ? String(item.pic_id) : '';
    const cachedPic = pid ? picCache[`${source}:${pid}`]?.url || '' : '';
    return {
      id: String(item.id ?? item.url_id ?? ''),
      name: String(item.name || ''),
      artist: artistStr,
      album_name: String(item.album || ''),
      platform: `gd:${source}`,
      gdSource: source,
      pic_id: pid,
      lyric_id: String(item.lyric_id ?? item.id ?? ''),
      pic_url: cachedPic ? normalizeCover(cachedPic, false) : '',
      duration: 0,
      hasSQ: source === 'netease',
      hasHQ: true,
      minfo:
        source === 'netease'
          ? [
              { format: 'flac', bitrate: '999', size: '' },
              { format: 'mp3', bitrate: '320', size: '' },
              { format: 'mp3', bitrate: '128', size: '' },
            ]
          : [
              { format: 'mp3', bitrate: '320', size: '' },
              { format: 'mp3', bitrate: '128', size: '' },
            ],
    };
  });
}

async function searchGdSingle({ source = 'netease', keyword, page = 1, size = 20 }) {
  const data = await callGdApi({
    types: 'search',
    source,
    name: keyword,
    count: size,
    pages: page,
  });
  if (!Array.isArray(data)) throw new Error(data?.detail || '直连搜索返回异常');
  const list = enrichGdSongs(data, source);
  return {
    list,
    total: list.length >= size ? page * size + size : (page - 1) * size + list.length,
    hasMore: list.length >= size,
    info: null,
  };
}

export async function resolveSongCover(song, size = 500) {
  if (!song) return DEFAULT_COVER_SVG;
  if (song.pic_url && song.pic_url.startsWith('http')) return normalizeCover(song.pic_url, size >= 400);
  if (!isGdSong(song) || !song.pic_id) return DEFAULT_COVER_SVG;

  const source = song.gdSource || song.platform.slice(3);
  const cacheKey = `${source}:${song.pic_id}`;
  const picCache = readCacheMap(PIC_CACHE_KEY);
  if (picCache[cacheKey]?.url) {
    song.pic_url = normalizeCover(picCache[cacheKey].url, size >= 400);
    return song.pic_url;
  }

  try {
    const data = await callGdApi({ types: 'pic', source, id: song.pic_id, size });
    if (data?.url) {
      const clean = normalizeCover(data.url, size >= 400);
      song.pic_url = clean;
      picCache[cacheKey] = { url: clean, ts: Date.now() };
      writeCacheMap(PIC_CACHE_KEY, picCache, 240);
      return clean;
    }
  } catch {}
  return DEFAULT_COVER_SVG;
}

/**
 * Hydrate album covers lazily for GD songs without blocking initial render
 */
export async function hydrateCoversForList(songs, onCoverReady) {
  const pending = (songs || []).filter((s) => isGdSong(s) && s.pic_id && !s.pic_url).slice(0, 16);
  const concurrency = 4;
  let cursor = 0;
  async function worker() {
    while (cursor < pending.length) {
      const song = pending[cursor++];
      const url = await resolveSongCover(song, 300);
      if (url && url !== DEFAULT_COVER_SVG && onCoverReady) {
        onCoverReady(getSongKey(song), url);
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, pending.length) }, worker));
}

async function fetchGdUrl(song, preferredQuality = '320') {
  const source = song.gdSource || song.platform.slice(3);
  const brOrder =
    preferredQuality === 'flac'
      ? ['999', '320', '192', '128']
      : preferredQuality === '128'
        ? ['128', '192', '320']
        : ['320', '192', '128', '999'];

  let lastErr;
  for (const br of brOrder) {
    try {
      const data = await callGdApi({ types: 'url', source, id: song.id, br });
      if (data?.url) {
        const cleanUrl = String(data.url).replace(/^http:\/\//i, 'https://');
        const actualBr = Number(data.br) || Number(br);
        const isFlac = cleanUrl.toLowerCase().includes('.flac') || actualBr > 400;
        const sizeMb = data.size ? `${(Number(data.size) / (1024 * 1024)).toFixed(2)}Mb` : '';
        return {
          url: cleanUrl,
          format: isFlac ? 'flac' : 'mp3',
          bitrate: String(actualBr),
          size: sizeMb,
          freshSong: song,
        };
      }
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error('直连曲源暂无法解析播放地址');
}

async function fetchGdLyric(song) {
  const source = song.gdSource || song.platform.slice(3);
  const data = await callGdApi({ types: 'lyric', source, id: song.lyric_id || song.id });
  const main = typeof data?.lyric === 'string' ? data.lyric : '';
  const trans = typeof data?.tlyric === 'string' ? data.tlyric : '';
  return trans ? `${main}\n${trans}` : main;
}

// --- Engine B: flac.music.hi.cn Proxy API ---
async function callProxy(act, params = {}) {
  const endpoint = getProxyEndpoint();
  const payload = { ...params };
  if (act === 'search' && String(payload.platform || '').startsWith('myhkw:')) {
    payload.type = payload.platform.slice('myhkw:'.length);
    payload.platform = 'myhkw';
  }
  const body = new URLSearchParams();
  Object.entries(payload).forEach(([k, v]) => body.append(k, v ?? ''));

  const sep = endpoint.includes('?') ? '&' : '?';
  const res = await fetch(`${endpoint}${sep}act=${encodeURIComponent(act)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
    body,
  });

  if (!res.ok) {
    if (res.status === 404 || res.status === 405) {
      throw new Error('该代理线路需要 Vercel 或本地代理支持，请切换到「智能聚合」或「云音直连」');
    }
    throw new Error(`接口请求失败 (${res.status})`);
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('代理返回格式异常');
  }
  return data;
}

function enrichSongs(list, platform) {
  return (list || []).map((item) => ({
    ...item,
    id: String(item.id ?? item.media_id ?? ''),
    platform: item.platform || (String(platform).startsWith('myhkw:') ? 'myhkw' : platform) || 'kuwo',
    pic_url: normalizeCover(item.pic_url, false),
    duration: Number(item.duration) || 0,
    minfo: Array.isArray(item.minfo) ? item.minfo : [],
  }));
}

async function searchSinglePlatform({ platform, keyword, page = 1, size = 20 }) {
  if (platform.startsWith('gd:')) {
    return searchGdSingle({ source: platform.slice(3), keyword, page, size });
  }
  const res = await callProxy('search', { platform, keyword, page, size });
  if (res.code !== 0) throw new Error(res.msg || '搜索失败');
  const list = enrichSongs(res.data?.list, platform);
  const total = res.data?.total ?? list.length;
  const hasMore =
    typeof res.data?.has_more === 'boolean'
      ? res.data.has_more
      : list.length >= size && page * size < (Number(total) || Infinity);
  return { list, total, hasMore, info: null };
}

/**
 * Unified Multi-Source Aggregated Search:
 * - On Vercel/Local (hybrid): aggregates kuwo + gd:netease + myhkw:wy
 * - On pure GitHub Pages (direct-cors): aggregates gd:netease + gd:joox natively with ZERO server!
 */
export async function searchSongs({ platform = 'auto', keyword, page = 1, size = 20 }) {
  if (platform !== 'auto') {
    return searchSinglePlatform({ platform, keyword, page, size });
  }

  const tasks = _hasProxy
    ? [
        searchSinglePlatform({ platform: 'kuwo', keyword, page, size }),
        searchGdSingle({ source: 'netease', keyword, page, size }),
        searchSinglePlatform({ platform: 'myhkw:wy', keyword, page, size }),
      ]
    : [
        searchGdSingle({ source: 'netease', keyword, page, size }),
        searchGdSingle({ source: 'joox', keyword, page, size: Math.min(12, size) }),
      ];

  const settled = await Promise.allSettled(tasks);
  const merged = [];
  const mapByNorm = new Map();
  let anyMore = false;
  let maxTotal = 0;

  const ingest = (song) => {
    const dk = dedupeKey(song);
    if (mapByNorm.has(dk)) {
      const primary = mapByNorm.get(dk);
      if (!primary._altSources) primary._altSources = [];
      if (!primary._altSources.some((x) => getSongKey(x) === getSongKey(song))) {
        primary._altSources.push(song);
      }
      if ((!primary.pic_url || primary.pic_url === DEFAULT_COVER_SVG) && song.pic_url) {
        primary.pic_url = song.pic_url;
      }
    } else {
      const clone = { ...song, _altSources: [] };
      mapByNorm.set(dk, clone);
      merged.push(clone);
    }
  };

  for (const r of settled) {
    if (r.status === 'fulfilled') {
      r.value.list.forEach(ingest);
      if (r.value.hasMore) anyMore = true;
      if (Number(r.value.total) > maxTotal) maxTotal = Number(r.value.total);
    }
  }

  if (!merged.length) {
    const firstErr = settled.find((r) => r.status === 'rejected')?.reason;
    if (firstErr && settled.every((r) => r.status === 'rejected')) {
      throw new Error(firstErr.message || '搜索请求失败，请检查网络连接');
    }
    return { list: [], total: 0, hasMore: false, info: null };
  }

  return {
    list: merged,
    total: Math.max(maxTotal, merged.length),
    hasMore: anyMore,
    info: null,
  };
}

export async function fetchCollection({ type, platform = 'kuwo', id, page = 1, size = 30 }) {
  const targetPlat = platform === 'auto' || platform.startsWith('gd:') ? 'kuwo' : platform;
  const params = type === 'album' ? { platform: targetPlat, id } : { platform: targetPlat, id, page, size };
  const res = await callProxy(type, params);
  if (res.code !== 0) throw new Error(res.msg || '解析链接失败');
  const list = enrichSongs(res.data?.list, targetPlat);
  return {
    list,
    total: res.data?.total ?? list.length,
    hasMore: type === 'playlist' && list.length >= size,
    info: res.data?.info || null,
  };
}

function resolveSearchPlatformForSong(song) {
  if (isGdSong(song)) return song.platform;
  if (song.media_id?.startsWith('myhkw:wy:')) return 'myhkw:wy';
  if (song.media_id?.startsWith('myhkw:kw:')) return 'myhkw:kw';
  if (song.platform === 'kuwo') return 'kuwo';
  return _hasProxy ? 'kuwo' : 'gd:netease';
}

export async function refreshSongSignature(song) {
  if (isGdSong(song)) return song;
  const plat = resolveSearchPlatformForSong(song);
  if (plat === 'kuwo' && song.id && /^\d+$/.test(String(song.id))) {
    try {
      const res = await callProxy('song', { platform: 'kuwo', id: song.id });
      const fresh = res?.data?.list?.[0];
      if (res.code === 0 && fresh) {
        return { ...song, ...enrichSongs([fresh], 'kuwo')[0], _altSources: song._altSources || [] };
      }
    } catch {}
  }
  const keyword = [song.name, song.artist].filter(Boolean).join(' ');
  if (!keyword) return song;
  const searchRes = await searchSinglePlatform({ platform: plat, keyword, page: 1, size: 10 });
  const exact =
    searchRes.list.find((s) => (s.media_id || s.id) === (song.media_id || song.id)) ||
    searchRes.list.find((s) => normText(s.name) === normText(song.name) && (!song.artist || normText(s.artist) === normText(song.artist))) ||
    searchRes.list[0];
  return exact ? { ...song, ...exact, _altSources: song._altSources || [] } : song;
}

export function pickQualityOption(song, preferred = '320') {
  const minfo = Array.isArray(song.minfo) ? song.minfo : [];
  if (!minfo.length) {
    return { format: 'mp3', bitrate: song.platform === 'myhkw' ? '' : '320' };
  }
  const flac = minfo.find((m) => m.format === 'flac');
  const mp320 = minfo.find((m) => m.format === 'mp3' && String(m.bitrate) === '320');
  const mp128 = minfo.find((m) => m.format === 'mp3' && String(m.bitrate) === '128');
  const anyMp3 = minfo.find((m) => m.format === 'mp3');

  if (preferred === 'flac') return flac || mp320 || anyMp3 || minfo[0];
  if (preferred === '128') return mp128 || anyMp3 || mp320 || minfo[0];
  return mp320 || anyMp3 || flac || minfo[0];
}

async function fetchDirectUrl(song, opt) {
  const songid = song.media_id || song.id;
  const plat = song.platform === 'myhkw' || String(song.platform).startsWith('myhkw:') ? 'myhkw' : song.platform || 'kuwo';
  const res = await callProxy('getUrl', {
    platform: plat,
    songid,
    format: opt.format || 'mp3',
    bitrate: opt.bitrate ?? '',
    time: song.time || '',
    sign: song.sign || '',
  });
  if (res.code !== 0 || !res.data?.url) {
    throw new Error(res.msg || '获取播放地址失败');
  }
  return res.data.url;
}

export async function resolvePlayUrl(song, preferredQuality = '320', forceFresh = false) {
  if (song.localUrl) {
    return {
      url: song.localUrl,
      format: song.localFormat || 'local',
      bitrate: 'LOCAL',
      size: song.localSize || '',
      freshSong: song,
    };
  }

  // Direct-CORS GD Studio engine
  if (isGdSong(song)) {
    const cacheId = `${getSongKey(song)}:${preferredQuality}`;
    if (!forceFresh) {
      const cache = readCacheMap(URL_CACHE_KEY);
      const hit = cache[cacheId];
      if (hit && Date.now() - hit.ts < URL_CACHE_TTL && hit.url) {
        return { url: hit.url, format: hit.format || 'mp3', bitrate: hit.bitrate || '320', size: hit.size || '', freshSong: song };
      }
    }
    const resolved = await fetchGdUrl(song, preferredQuality);
    const cache = readCacheMap(URL_CACHE_KEY);
    cache[cacheId] = { url: resolved.url, format: resolved.format, bitrate: resolved.bitrate, size: resolved.size, ts: Date.now() };
    writeCacheMap(URL_CACHE_KEY, cache, 80);
    return resolved;
  }

  // If proxy isn't available (e.g. old kuwo favorite opened on pure GitHub Pages), throw cleanly so failover switches to direct engine!
  if (!_hasProxy) {
    throw new Error('纯静态模式自动切至免代理直连线路');
  }

  let targetSong = song;
  const opt = pickQualityOption(targetSong, preferredQuality);
  const cacheId = `${getSongKey(targetSong)}:${opt.format}:${opt.bitrate}`;

  if (!forceFresh) {
    const cache = readCacheMap(URL_CACHE_KEY);
    const hit = cache[cacheId];
    if (hit && Date.now() - hit.ts < URL_CACHE_TTL && hit.url) {
      return { url: hit.url, format: opt.format, bitrate: opt.bitrate, size: opt.size || '', freshSong: targetSong };
    }
  }

  const tryQualityCascade = async (s) => {
    const order = preferredQuality === 'flac' ? ['flac', '320', '128'] : preferredQuality === '128' ? ['128', '320'] : ['320', '128', 'flac'];
    const triedOpts = new Set();
    let lastErr;
    for (const q of order) {
      const o = pickQualityOption(s, q);
      const sig = `${o.format}:${o.bitrate}`;
      if (triedOpts.has(sig)) continue;
      triedOpts.add(sig);
      try {
        const url = await fetchDirectUrl(s, o);
        const cache = readCacheMap(URL_CACHE_KEY);
        cache[`${getSongKey(s)}:${sig}`] = { url, ts: Date.now() };
        writeCacheMap(URL_CACHE_KEY, cache, 80);
        return { url, format: o.format, bitrate: o.bitrate, size: o.size || '', freshSong: s };
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('该曲源暂不可用');
  };

  try {
    if (!targetSong.sign || !targetSong.time || forceFresh) {
      targetSong = await refreshSongSignature(targetSong);
    }
    return await tryQualityCascade(targetSong);
  } catch {
    targetSong = await refreshSongSignature(targetSong);
    return await tryQualityCascade(targetSong);
  }
}

/**
 * Automatic Cross-Source Playback Failover across BOTH Direct-CORS & Proxy Engines!
 */
export async function findPlayableFailover(originalSong, triedKeys = new Set(), preferredQuality = '320') {
  const origKey = getSongKey(originalSong);
  triedKeys.add(origKey);

  const tryCandidate = async (cand) => {
    const k = getSongKey(cand);
    if (triedKeys.has(k)) return null;
    triedKeys.add(k);
    try {
      const q = preferredQuality === 'flac' ? '320' : preferredQuality;
      const resolved = await resolvePlayUrl(cand, q, true);
      return {
        ...resolved,
        sourceLabel: getSourceLabel(resolved.freshSong || cand),
      };
    } catch {
      return null;
    }
  };

  // 1. Pre-attached alternate sources first
  if (Array.isArray(originalSong._altSources)) {
    for (const alt of originalSong._altSources) {
      const hit = await tryCandidate(alt);
      if (hit) return hit;
    }
  }

  // 2. Actively search across all available sources
  const cleanName = String(originalSong.name || '').replace(/[\(\[（【].*?[\)\]）】]/g, '').trim() || originalSong.name;
  const keywordFull = [cleanName, originalSong.artist].filter(Boolean).join(' ');
  const currentPlat = resolveSearchPlatformForSong(originalSong);

  const allPlats = _hasProxy
    ? ['gd:netease', 'myhkw:wy', 'kuwo', 'gd:joox']
    : ['gd:netease', 'gd:joox'];
  const platformOrder = allPlats.sort((a, b) => (a === currentPlat ? 1 : b === currentPlat ? -1 : 0));

  const results = await Promise.allSettled(
    platformOrder.map((p) => searchSinglePlatform({ platform: p, keyword: keywordFull, page: 1, size: 8 }))
  );

  const candidates = [];
  const targetNameNorm = normText(cleanName);
  const targetArtistNorm = normText(originalSong.artist);

  for (const r of results) {
    if (r.status !== 'fulfilled') continue;
    for (const s of r.value.list) {
      if (triedKeys.has(getSongKey(s))) continue;
      const sn = normText(s.name);
      const sa = normText(s.artist);
      let score = 0;
      if (sn === targetNameNorm) score += 100;
      else if (sn.includes(targetNameNorm) || targetNameNorm.includes(sn)) score += 60;
      if (targetArtistNorm && sa && (sa === targetArtistNorm || sa.includes(targetArtistNorm) || targetArtistNorm.includes(sa))) {
        score += 50;
      }
      if (resolveSearchPlatformForSong(s) !== currentPlat) score += 20;
      if (score >= 50) candidates.push({ song: s, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  for (const { song } of candidates.slice(0, 6)) {
    const hit = await tryCandidate(song);
    if (hit) return hit;
  }

  throw new Error('所有可用曲源均暂无法播放该曲目');
}

export async function resolveLyric(song) {
  if (!song) return '';
  if (song.localLrc) return song.localLrc;
  const key = getSongKey(song);
  const cache = readCacheMap(LYRIC_CACHE_KEY);
  if (cache[key]?.lrc) {
    return cache[key].lrc;
  }

  let lrc = '';

  if (isGdSong(song)) {
    try {
      lrc = await fetchGdLyric(song);
    } catch {}
  } else if (_hasProxy) {
    const fetchLrcOnce = async (s) => {
      const songid = s.media_id || s.id;
      const plat = s.platform === 'myhkw' || String(s.platform).startsWith('myhkw:') ? 'myhkw' : s.platform || 'kuwo';
      const res = await callProxy('getLyric', {
        platform: plat,
        songid,
        time: s.time || '',
        sign: s.sign || '',
      });
      if (res.code !== 0) throw new Error(res.msg || '获取歌词失败');
      return typeof res.data === 'string' ? res.data : '';
    };
    try {
      let target = song;
      if (!target.sign || !target.time) target = await refreshSongSignature(target);
      lrc = await fetchLrcOnce(target);
    } catch {
      try {
        const fresh = await refreshSongSignature(song);
        lrc = await fetchLrcOnce(fresh);
      } catch {}
    }
  }

  // Fallback to attached alternate sources if primary had no lyrics
  if (!lrc && Array.isArray(song._altSources)) {
    for (const alt of song._altSources) {
      try {
        lrc = isGdSong(alt) ? await fetchGdLyric(alt) : '';
        if (lrc) break;
      } catch {}
    }
  }

  // Universal direct-CORS lyric lookup fallback by song name + artist
  if (!lrc && song.name) {
    try {
      const cleanName = String(song.name).replace(/[\(\[（【].*?[\)\]）】]/g, '').trim() || song.name;
      const kw = [cleanName, song.artist].filter(Boolean).join(' ');
      const found = await searchGdSingle({ source: 'netease', keyword: kw, page: 1, size: 5 });
      const targetNorm = normText(cleanName);
      const match =
        found.list.find((s) => normText(s.name) === targetNorm) ||
        found.list[0];
      if (match) {
        lrc = await fetchGdLyric(match);
      }
    } catch {}
  }

  if (lrc) {
    cache[key] = { lrc, ts: Date.now() };
    writeCacheMap(LYRIC_CACHE_KEY, cache, 120);
  }
  return lrc;
}

export async function getQuarkShare(song, code = '') {
  const res = await callProxy('getShare', {
    platform: 'quark',
    songid: song.id,
    time: song.time,
    sign: song.sign,
    code,
  });
  if (res.code !== 0) {
    const err = new Error(res.msg || '获取夸克分享失败');
    err.codeRequired = Boolean(res.data?.code_required);
    throw err;
  }
  return res.data;
}

export function buildProxyDownloadUrl(audioUrl, filename) {
  const endpoint = getProxyEndpoint();
  const sep = endpoint.includes('?') ? '&' : '?';
  return `${endpoint}${sep}act=download&url=${encodeURIComponent(audioUrl)}&filename=${encodeURIComponent(filename)}`;
}

export function canStreamDownloadViaProxy() {
  return _proxyProvider === 'local-python' || _proxyProvider === 'cloudflare-pages' || _proxyProvider === 'cloudflare-worker';
}

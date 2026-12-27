// Aether Sound — API Client for flac.music.hi.cn (via Zero-Server Proxy)

const URL_CACHE_KEY = 'aether_url_cache_v1';
const LYRIC_CACHE_KEY = 'aether_lyric_cache_v1';
const URL_CACHE_TTL = 45 * 60 * 1000; // 45 minutes

export const PLATFORMS = [
  { id: 'kuwo', label: 'K · 无损主力', short: 'K 无损', badge: 'FLAC', desc: '支持 2000K FLAC 无损、320K MP3、专辑与歌单链接解析' },
  { id: 'myhkw:kw', label: 'A · 备用音源', short: 'A 备用', badge: 'MP3', desc: '聚合备用线路 A' },
  { id: 'myhkw:wy', label: 'B · 网易备用', short: 'B 网易', badge: 'MP3', desc: '聚合备用线路 B' },
  { id: 'quark', label: '夸克 · 网盘资源', short: '夸克', badge: '云盘', desc: '搜索夸克网盘无损分享链接' },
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

export function getSongKey(song) {
  if (!song) return '';
  if (song.localUrl) return `local:${song.id}`;
  const plat = song.platform || 'kuwo';
  const sid = song.media_id || song.id;
  return `${plat}:${sid}`;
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

export async function pingProxy() {
  const endpoint = getProxyEndpoint();
  try {
    const sep = endpoint.includes('?') ? '&' : '?';
    const res = await fetch(`${endpoint}${sep}act=ping`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    if (data && data.code === 0) {
      _proxyProvider = data.provider || 'custom';
      return { ok: true, provider: _proxyProvider };
    }
    throw new Error(data?.msg || 'Invalid proxy response');
  } catch (err) {
    _proxyProvider = null;
    return { ok: false, error: err.message || 'Unreachable' };
  }
}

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
      throw new Error('代理接口未配置（如部署在纯 GitHub Pages，请在设置中填写 Cloudflare Worker 地址或改用 Vercel 一键部署）');
    }
    throw new Error(`接口请求失败 (${res.status})`);
  }

  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error('代理返回格式异常，请检查代理配置');
  }
  return data;
}

function enrichSongs(list, platform) {
  return (list || []).map((item) => ({
    ...item,
    id: String(item.id ?? item.media_id ?? ''),
    platform: item.platform || platform || 'kuwo',
    pic_url: normalizeCover(item.pic_url, false),
    duration: Number(item.duration) || 0,
    minfo: Array.isArray(item.minfo) ? item.minfo : [],
  }));
}

export async function searchSongs({ platform = 'kuwo', keyword, page = 1, size = 20 }) {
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

export async function fetchCollection({ type, platform = 'kuwo', id, page = 1, size = 30 }) {
  const params = type === 'album' ? { platform, id } : { platform, id, page, size };
  const res = await callProxy(type, params);
  if (res.code !== 0) throw new Error(res.msg || '解析链接失败');
  const list = enrichSongs(res.data?.list, platform);
  return {
    list,
    total: res.data?.total ?? list.length,
    hasMore: type === 'playlist' && list.length >= size,
    info: res.data?.info || null,
  };
}

export async function refreshSongSignature(song) {
  const platform = song.platform || 'kuwo';
  if (platform === 'kuwo' && song.id && /^\d+$/.test(String(song.id))) {
    try {
      const res = await callProxy('song', { platform: 'kuwo', id: song.id });
      const fresh = res?.data?.list?.[0];
      if (res.code === 0 && fresh) {
        return { ...song, ...enrichSongs([fresh], platform)[0] };
      }
    } catch {
      // Fallback to search below
    }
  }
  const keyword = [song.name, song.artist].filter(Boolean).join(' ');
  if (!keyword) return song;
  const searchRes = await searchSongs({ platform: platform === 'quark' ? 'kuwo' : platform, keyword, page: 1, size: 10 });
  const exact =
    searchRes.list.find((s) => String(s.id) === String(song.id)) ||
    searchRes.list.find((s) => s.name === song.name && (!song.artist || s.artist === song.artist)) ||
    searchRes.list[0];
  return exact ? { ...song, ...exact } : song;
}

export function pickQualityOption(song, preferred = '320') {
  const minfo = Array.isArray(song.minfo) ? song.minfo : [];
  if (!minfo.length) {
    return { format: 'mp3', bitrate: '320' };
  }
  const flac = minfo.find((m) => m.format === 'flac');
  const mp320 = minfo.find((m) => m.format === 'mp3' && String(m.bitrate) === '320');
  const mp128 = minfo.find((m) => m.format === 'mp3' && String(m.bitrate) === '128');
  const anyMp3 = minfo.find((m) => m.format === 'mp3');

  if (preferred === 'flac') return flac || mp320 || anyMp3 || minfo[0];
  if (preferred === '128') return mp128 || anyMp3 || mp320 || minfo[0];
  return mp320 || anyMp3 || flac || minfo[0];
}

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
  } catch {
    // Ignore quota errors
  }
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

  const requestOnce = async (s, o) => {
    const songid = s.media_id || s.id;
    const plat = s.platform === 'myhkw' || String(s.platform).startsWith('myhkw:') ? 'myhkw' : s.platform || 'kuwo';
    const res = await callProxy('getUrl', {
      platform: plat,
      songid,
      format: o.format,
      bitrate: o.bitrate,
      time: s.time || '',
      sign: s.sign || '',
    });
    if (res.code !== 0 || !res.data?.url) {
      throw new Error(res.msg || '获取播放地址失败');
    }
    return res.data.url;
  };

  let url;
  try {
    if (!targetSong.sign || !targetSong.time || forceFresh) {
      targetSong = await refreshSongSignature(targetSong);
    }
    const freshOpt = pickQualityOption(targetSong, preferredQuality);
    url = await requestOnce(targetSong, freshOpt);
    const cache = readCacheMap(URL_CACHE_KEY);
    cache[cacheId] = { url, ts: Date.now() };
    writeCacheMap(URL_CACHE_KEY, cache, 80);
    return { url, format: freshOpt.format, bitrate: freshOpt.bitrate, size: freshOpt.size || '', freshSong: targetSong };
  } catch (firstErr) {
    // Retry once with refreshed signature
    targetSong = await refreshSongSignature(targetSong);
    const freshOpt = pickQualityOption(targetSong, preferredQuality);
    url = await requestOnce(targetSong, freshOpt);
    const cache = readCacheMap(URL_CACHE_KEY);
    cache[cacheId] = { url, ts: Date.now() };
    writeCacheMap(URL_CACHE_KEY, cache, 80);
    return { url, format: freshOpt.format, bitrate: freshOpt.bitrate, size: freshOpt.size || '', freshSong: targetSong };
  }
}

export async function resolveLyric(song) {
  if (!song) return '';
  if (song.localLrc) return song.localLrc;
  const key = getSongKey(song);
  const cache = readCacheMap(LYRIC_CACHE_KEY);
  if (cache[key]?.lrc) {
    return cache[key].lrc;
  }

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

  let lrc = '';
  try {
    let target = song;
    if (!target.sign || !target.time) {
      target = await refreshSongSignature(target);
    }
    lrc = await fetchLrcOnce(target);
  } catch {
    try {
      const fresh = await refreshSongSignature(song);
      lrc = await fetchLrcOnce(fresh);
    } catch {
      lrc = '';
    }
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

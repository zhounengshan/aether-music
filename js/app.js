// 随我听 — Main UI Controller & Views

import {
  buildProxyDownloadUrl,
  canStreamDownloadViaProxy,
  DEFAULT_COVER_SVG,
  fallbackCover,
  fetchCollection,
  fetchCuratedPlaylist,
  formatDuration,
  formatSongFilename,
  getQuarkShare,
  getSongKey,
  getSourceLabel,
  hydrateCoversForList,
  normalizeCover,
  parseMusicLink,
  pingProxy,
  PLATFORMS,
  resolveLyric,
  resolvePlayUrl,
  createSearchPager,
} from './api.js?v=20261228d';
import { DesktopLyricsController, hexToRgba, LYRIC_COLOR_PRESETS } from './desktop-lyrics.js';
import { downloadLrcFile } from './lyrics.js?v=20261228d';
import { player } from './player.js?v=20261228d';
import { store } from './store.js?v=20261228d';

let desktopLyrics = null;

// --- Crisp Inline SVG Icon Library ---
const ICONS = {
  compass: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/></svg>`,
  heart: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  heartFill: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/></svg>`,
  layers: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/></svg>`,
  queue: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>`,
  settings: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`,
  search: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>`,
  upload: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>`,
  download: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>`,
  lyrics: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h12"/><path d="M4 12h8"/><path d="M4 18h10"/><circle cx="18" cy="16" r="2.5"/><path d="M20.5 16V8l-4 1"/></svg>`,
  expand: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`,
  chevronDown: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>`,
  chevronLeft: `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"/></svg>`,
  play: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 4 20 12 6 20 6 4"/></svg>`,
  pause: `<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>`,
  prev: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="19 20 9 12 19 4 19 20"/><rect x="5" y="5" width="2.5" height="14" rx="1"/></svg>`,
  next: `<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 4 15 12 5 20 5 4"/><rect x="16.5" y="5" width="2.5" height="14" rx="1"/></svg>`,
  repeat: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>`,
  repeatOne: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/><text x="12" y="15" text-anchor="middle" font-size="8" font-weight="700" fill="currentColor" stroke="none">1</text></svg>`,
  shuffle: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="16 3 21 3 21 8"/><line x1="4" y1="20" x2="21" y2="3"/><polyline points="21 16 21 21 16 21"/><line x1="15" y1="15" x2="21" y2="21"/><line x1="4" y1="4" x2="9" y2="9"/></svg>`,
  volume: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>`,
  volumeMute: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`,
  folderPlus: `<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/><line x1="12" y1="11" x2="12" y2="17"/><line x1="9" y1="14" x2="15" y2="14"/></svg>`,
  edit: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
  trash: `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>`,
  music: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>`,
  up: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="18 15 12 9 6 15"/></svg>`,
  down: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>`,
  sliders: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="4" y1="21" x2="4" y2="14"/><line x1="4" y1="10" x2="4" y2="3"/><line x1="12" y1="21" x2="12" y2="12"/><line x1="12" y1="8" x2="12" y2="3"/><line x1="20" y1="21" x2="20" y2="16"/><line x1="20" y1="12" x2="20" y2="3"/><line x1="1" y1="14" x2="7" y2="14"/><line x1="9" y1="8" x2="15" y2="8"/><line x1="17" y1="16" x2="23" y2="16"/></svg>`,
};

const MUSIC_CATEGORIES = [
  {
    id: 'classic',
    title: '经典老歌',
    kicker: 'CLASSICS · 115首',
    desc: '80/90 怀旧金曲 · 岁月留声',
    playlistId: '988690134',
    query: '经典老歌',
    subTags: ['精选歌单', '粤语经典', 'Beyond', '张国荣', '邓丽君', '张学友', '刘德华'],
    grad: 'linear-gradient(135deg, #92400e 0%, #b45309 42%, #312e81 100%)',
  },
  {
    id: 'red',
    title: '红歌精选',
    kicker: 'ANTHEMS · 150首',
    desc: '时代旋律 · 热血豪情传唱',
    playlistId: '8620035436',
    query: '红歌',
    subTags: ['精选歌单', '我和我的祖国', '歌唱祖国', '东方红', '军歌', '经典革命歌曲'],
    grad: 'linear-gradient(135deg, #991b1b 0%, #dc2626 48%, #7c2d12 100%)',
  },
  {
    id: 'pop',
    title: '流行音乐',
    kicker: 'POP HITS · 200首',
    desc: '华语热歌 · 官方人气榜单',
    playlistId: '3778678',
    query: '流行热歌',
    subTags: ['热歌榜单', '陈奕迅', '林俊杰', '周深', '邓紫棋', '薛之谦', '五月天'],
    grad: 'linear-gradient(135deg, #0284c7 0%, #2563eb 52%, #4f46e5 100%)',
  },
  {
    id: 'dj',
    title: 'DJ 热曲',
    kicker: 'CYBER DJ · 110首',
    desc: '车载低音 · 劲爆电音狂欢',
    playlistId: '12371791907',
    query: 'DJ舞曲',
    subTags: ['精选歌单', '车载DJ', '电音热曲', '夜店DJ', '慢摇DJ', '凤凰传奇 DJ'],
    grad: 'linear-gradient(135deg, #7e22ce 0%, #c026d3 52%, #e11d48 100%)',
  },
  {
    id: 'ost',
    title: '影视金曲',
    kicker: 'CINEMA OST · 94首',
    desc: '电影剧集原声 · 听见画面',
    playlistId: '3080778854',
    query: '影视金曲',
    subTags: ['精选歌单', '电视剧主题曲', '电影插曲', '仙剑奇侠传', '大话西游', '古风影视'],
    grad: 'linear-gradient(135deg, #0f766e 0%, #0e7490 48%, #1e1b4b 100%)',
  },
  {
    id: 'signature',
    title: '一人一首成名曲',
    kicker: 'LEGENDARY · 388首',
    desc: '前奏一响封神 · 时代代表作',
    playlistId: '83169609',
    query: '一人一首成名曲',
    subTags: ['精选歌单', '华语经典代表作', '封神金曲', 'KTV必点金曲', '刀郎', '伍佰'],
    grad: 'linear-gradient(135deg, #be123c 0%, #9333ea 54%, #1d4ed8 100%)',
  },
  {
    id: 'folk',
    title: '治愈民谣',
    kicker: 'INDIE FOLK · 101首',
    desc: '深夜故事 · 吉他清唱治愈',
    playlistId: '8268089528',
    query: '民谣',
    subTags: ['精选歌单', '毛不易', '赵雷', '李健', '朴树', '房东的猫'],
    grad: 'linear-gradient(135deg, #047857 0%, #0f766e 50%, #1e293b 100%)',
  },
  {
    id: 'ambient',
    title: '纯音乐 · 轻音',
    kicker: 'HI-RES · 195首',
    desc: '钢琴古筝 · 专注助眠轻音',
    playlistId: '360062344',
    query: '纯音乐',
    subTags: ['精选歌单', '钢琴曲', '班得瑞', '古筝纯音乐', '久石让', '轻音乐'],
    grad: 'linear-gradient(135deg, #155e75 0%, #1d4ed8 55%, #312e81 100%)',
  },
];

const TRENDING_ARTISTS = [
  { name: '陈奕迅', tag: '粤语流行', grad: 'linear-gradient(135deg,#00c6ff,#0072ff)' },
  { name: '林俊杰', tag: '行走CD', grad: 'linear-gradient(135deg,#7f00ff,#e100ff)' },
  { name: '周深', tag: '天籁OST', grad: 'linear-gradient(135deg,#06b6d4,#6366f1)' },
  { name: '邓紫棋', tag: '巨肺唱将', grad: 'linear-gradient(135deg,#f43f5e,#f97316)' },
  { name: '刀郎', tag: '情怀金曲', grad: 'linear-gradient(135deg,#d97706,#991b1b)' },
  { name: '凤凰传奇', tag: '国民热曲', grad: 'linear-gradient(135deg,#ec4899,#8b5cf6)' },
  { name: 'Beyond', tag: '摇滚传奇', grad: 'linear-gradient(135deg,#ef4444,#4338ca)' },
  { name: '毛不易', tag: '走心民谣', grad: 'linear-gradient(135deg,#10b981,#0284c7)' },
  { name: '五月天', tag: '青春摇滚', grad: 'linear-gradient(135deg,#3b82f6,#06b6d4)' },
  { name: '王菲', tag: '空灵天后', grad: 'linear-gradient(135deg,#a855f7,#ec4899)' },
];

// --- UI State ---
const ui = {
  view: 'discover', // 'discover' | 'favorites' | 'playlist' | 'playlists-hub' | 'manager' | 'queue' | 'settings'
  playlistId: null,
  activeCategory: null, // MUSIC_CATEGORIES item when browsing a category channel
  searchQuery: '',
  searchType: 'search', // 'search' | 'album' | 'playlist' | 'song'
  searchTargetId: '',
  searchPlatform: store.state.settings.platform || 'auto',
  searchResults: [],
  searchTotal: null,
  searchPage: 1,
  searchHasMore: false,
  searchCollectionInfo: null,
  searchLoading: false,
  searchLoadingMore: false,
  searchError: '',
  // Manager view filters & selection
  mgrQuery: '',
  mgrFilter: 'all', // 'all' | 'flac' | 'fav' | 'local' | 'history'
  mgrSort: 'addedAt', // 'addedAt' | 'playCount' | 'name' | 'artist'
  selectedKeys: new Set(),
  // Favorites local filter
  favQuery: '',
  // Proxy live status
  proxyStatus: { checked: false, ok: false, provider: '', error: '' },
};

// --- DOM Helpers ---
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function hydrateStaticIcons(root = document) {
  root.querySelectorAll('[data-icon]').forEach((el) => {
    const name = el.getAttribute('data-icon');
    if (ICONS[name]) el.innerHTML = ICONS[name];
  });
}

function toast(msg, type = 'info') {
  const stack = $('#toastStack');
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.textContent = msg;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(16px)';
    el.style.transition = 'all 0.2s ease';
    setTimeout(() => el.remove(), 220);
  }, 3000);
}

async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {}
  ta.remove();
  return ok;
}

// --- Modal System ---
function openModal(title, htmlContent, onBind) {
  $('#modalTitle').textContent = title;
  $('#modalBody').innerHTML = htmlContent;
  $('#modalBackdrop').classList.remove('hidden');
  hydrateStaticIcons($('#modalBody'));
  if (onBind) onBind($('#modalBody'));
}

function closeModal() {
  $('#modalBackdrop').classList.add('hidden');
  $('#modalBody').innerHTML = '';
}

// --- Proxy Status Check ---
async function checkProxyHealth(silent = true) {
  const badge = $('#proxyStatusBadge');
  const text = $('#proxyStatusText');
  const mobPill = $('#mobileStatusPill');
  const res = await pingProxy();
  ui.proxyStatus = { checked: true, ...res };
  badge.classList.remove('online', 'offline');
  if (res.ok) {
    badge.classList.add('online');
    const labelMap = {
      'desktop-domestic': '国内极速桌面版',
      'direct-cors': 'DIRECT ENGINE',
      'vercel-bridge': 'HYBRID FLAC',
      aliyun: 'ALIYUN',
      'local-python': 'LOCAL ENGINE',
      vercel: 'VERCEL EDGE',
      'cloudflare-pages': 'CF PAGES',
      'cloudflare-worker': 'CF WORKER',
    };
    text.textContent =
      res.provider === 'desktop-domestic' ? '国内极速直连 · 在线' : `${labelMap[res.provider] || 'ENGINE'} ONLINE`;
    if (mobPill) mobPill.textContent = res.provider === 'desktop-domestic' ? '国内极速直连' : res.provider === 'direct-cors' ? '极速直连在线' : '无损双引擎在线';
    if (!silent) toast(`代理连接正常 (${res.provider})`, 'success');
  } else {
    badge.classList.add('offline');
    text.textContent = '未连接代理 · 点击设置';
    if (mobPill) mobPill.textContent = '需配置代理';
    if (!silent) toast('未能连接到代理接口，请在“引擎与云同步”查看配置说明', 'error');
  }
  if (ui.view === 'settings' || ui.view === 'discover') renderView();
}

// --- In-App Navigation History & Back Button ---
const navStack = [];

function snapshotRoute() {
  return {
    view: ui.view,
    playlistId: ui.playlistId,
    activeCategoryId: ui.activeCategory?.id || null,
    searchQuery: ui.searchQuery,
    searchType: ui.searchType,
    searchTargetId: ui.searchTargetId,
    searchPlatform: ui.searchPlatform,
  };
}

function isAtRootHome() {
  return ui.view === 'discover' && !ui.searchQuery && !ui.activeCategory;
}

function updateBackButtons() {
  const show = !isAtRootHome() || navStack.length > 0;
  $('#btnMobileBack')?.classList.toggle('hidden', !show);
  $('#btnDesktopBack')?.classList.toggle('hidden', !show);
}

function pushNavSnapshot() {
  const snap = snapshotRoute();
  const last = navStack[navStack.length - 1];
  if (!last || JSON.stringify(last) !== JSON.stringify(snap)) {
    navStack.push(snap);
    if (navStack.length > 25) navStack.shift();
    try {
      window.history.pushState({ aetherIdx: navStack.length }, '');
    } catch {}
  }
}

function goBack() {
  // Close immersive player or modal first if open
  if (!$('#modalBackdrop').classList.contains('hidden')) {
    closeModal();
    return;
  }
  if ($('#immersiveStage').classList.contains('open')) {
    closeImmersive();
    return;
  }

  const prev = navStack.pop();
  if (!prev) {
    goHome(true);
    return;
  }

  const changed = prev.searchQuery !== ui.searchQuery || prev.searchPlatform !== ui.searchPlatform || prev.searchType !== ui.searchType;
  if (changed) {
    searchGeneration++;
    ui.searchResults = [];
    ui.searchLoading = ui.searchLoadingMore = false;
    ui.searchField = '';
  }
  ui.view = prev.view;
  ui.playlistId = prev.playlistId;
  ui.activeCategory = prev.activeCategoryId ? MUSIC_CATEGORIES.find((c) => c.id === prev.activeCategoryId) || null : null;
  ui.searchQuery = prev.searchQuery || '';
  ui.searchType = prev.searchType || 'search';
  ui.searchTargetId = prev.searchTargetId || '';
  ui.searchPlatform = prev.searchPlatform || 'auto';
  if (!ui.searchQuery) {
    ui.searchResults = [];
    ui.searchError = '';
    ui.searchCollectionInfo = null;
    $('#searchInput').value = '';
    $('#clearSearchBtn').classList.add('hidden');
  } else {
    $('#searchInput').value = ui.activeCategory ? '' : ui.searchQuery;
    $('#clearSearchBtn').classList.toggle('hidden', !$('#searchInput').value);
    if (!ui.searchResults.length) {
      if (ui.searchType === 'curated' && ui.activeCategory) openCategoryChannel(ui.activeCategory.id);
      else fetchSearchPage(1);
    }
  }
  ui.selectedKeys.clear();
  updateNavActive();
  updateBackButtons();
  renderView();
  $('#viewScroll').scrollTop = 0;
}

// --- Navigation & Sidebar ---
function navigate(view, opts = {}) {
  if (!opts.skipPush && (view !== ui.view || (view === 'playlist' && opts.playlistId !== ui.playlistId))) {
    pushNavSnapshot();
  }
  ui.view = view;
  if (view === 'playlist') ui.playlistId = opts.playlistId || null;
  ui.selectedKeys.clear();
  updateNavActive();
  updateBackButtons();
  renderView();
  $('#viewScroll').scrollTop = 0;
}

function updateNavActive() {
  $$('.nav-item').forEach((btn) => {
    const v = btn.dataset.view;
    const pid = btn.dataset.playlistId;
    const active = pid ? ui.view === 'playlist' && ui.playlistId === pid : ui.view === v;
    btn.classList.toggle('active', active);
  });
  $$('.mobile-tab').forEach((btn) => {
    const v = btn.dataset.view;
    const active =
      v === 'playlists-hub'
        ? ui.view === 'playlists-hub' || ui.view === 'favorites' || ui.view === 'playlist'
        : ui.view === v;
    btn.classList.toggle('active', active);
  });
}

function renderSidebar() {
  $('#navFavCount').textContent = store.state.favorites.length;
  $('#navLibCount').textContent = Object.keys(store.state.library).length;
  $('#navQueueCount').textContent = store.state.queue.length;

  const container = $('#sidebarPlaylists');
  const playlists = store.state.playlists;
  if (!playlists.length) {
    container.innerHTML = `<div class="sidebar-pl-empty">暂无自建歌单，点击右上角 + 创建</div>`;
    return;
  }
  container.innerHTML = playlists
    .map(
      (pl) => `
      <button class="nav-item ${ui.view === 'playlist' && ui.playlistId === pl.id ? 'active' : ''}" data-view="playlist" data-playlist-id="${esc(pl.id)}">
        <span class="nav-icon">${ICONS.music}</span>
        <span class="truncate">${esc(pl.name)}</span>
        <span class="nav-badge">${pl.songs.length}</span>
      </button>`
    )
    .join('');

  container.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => navigate('playlist', { playlistId: btn.dataset.playlistId }));
  });
}

function goHome(clearStack = false) {
  searchGeneration++;
  ui.searchLoading = ui.searchLoadingMore = false;
  if (clearStack) navStack.length = 0;
  else if (!isAtRootHome()) pushNavSnapshot();
  ui.activeCategory = null;
  ui.searchQuery = '';
  ui.searchResults = [];
  ui.searchError = '';
  ui.searchCollectionInfo = null;
  $('#searchInput').value = '';
  $('#clearSearchBtn').classList.add('hidden');
  navigate('discover', { skipPush: true });
}

async function openCategoryChannel(catId, subQuery = null) {
  const cat = MUSIC_CATEGORIES.find((c) => c.id === catId);
  if (!cat) return;
  if (!ui.activeCategory || ui.activeCategory.id !== cat.id) {
    pushNavSnapshot();
  }
  ui.activeCategory = cat;

  // Use curated 100–388 song playlist when opening the channel or tapping the first curated tag (0.1–0.6s!)
  const isDefaultCurated = !subQuery || subQuery === cat.subTags[0];
  if (isDefaultCurated && cat.playlistId) {
    const generation = ++searchGeneration;
    ui.searchLoadingMore = false;
    ui.searchPlatform = 'gd:netease';
    ui.searchType = 'curated';
    ui.searchTargetId = cat.playlistId;
    ui.searchQuery = cat.subTags[0];
    ui.searchPage = 1;
    ui.searchResults = [];
    ui.displayLimit = 50;
    ui.searchTotal = null;
    ui.searchHasMore = false;
    ui.searchCollectionInfo = null;
    ui.searchError = '';
    ui.searchLoading = true;
    if (ui.view !== 'discover') navigate('discover', { skipPush: true });
    else {
      updateBackButtons();
      renderView();
    }
    try {
      const res = await fetchCuratedPlaylist(cat.playlistId);
      if (generation !== searchGeneration) return;
      ui.searchResults = res.list;
      ui.searchTotal = res.list.length;
      ui.searchHasMore = false;
      ui.searchError = '';
    } catch (err) {
      if (generation !== searchGeneration) return;
      // Seamless fallback to keyword search if playlist mirror ever fails
      ui.searchLoading = false;
      await executeSearch(cat.query, { platform: 'auto', keepCategory: true, skipHistory: true, skipPush: true });
      return;
    } finally {
      if (generation !== searchGeneration) return;
      ui.searchLoading = false;
      renderView();
    }
    return;
  }

  await executeSearch(subQuery, {
    platform: 'auto',
    keepCategory: true,
    skipHistory: true,
    skipPush: true,
  });
}

// --- Search & Link Parsing ---
async function executeSearch(rawInput, opts = {}) {
  const input = String(rawInput ?? $('#searchInput').value).trim();
  if (!input) {
    toast('请输入歌名、歌手或音乐链接', 'info');
    return;
  }

  if (!opts.skipPush) {
    pushNavSnapshot();
  }

  if (!opts.keepCategory) {
    ui.activeCategory = null;
  }

  const platform = opts.platform || $('#platformSelect').value || 'auto';
  if (!opts.keepCategory) {
    $('#searchInput').value = input;
    $('#clearSearchBtn').classList.toggle('hidden', !input);
  }

  const parsedLink = !platform.startsWith('myhkw:') ? parseMusicLink(input) : null;
  ui.searchPlatform = parsedLink ? parsedLink.platform : platform;
  ui.searchType = parsedLink ? parsedLink.type : opts.type || 'search';
  ui.searchTargetId = parsedLink ? parsedLink.id : opts.id || '';
  ui.searchQuery = input;
  ui.searchField = '';
  $('#viewScroll').scrollTop = 0;
  ui.searchPage = 1;
  ui.searchResults = [];
  ui.searchTotal = null;
  ui.searchHasMore = false;
  ui.searchCollectionInfo = null;
  ui.searchError = '';
  ui.searchLoading = true;

  if (ui.searchType === 'search' && !opts.skipHistory) store.addSearchHistory(input);
  if (ui.view !== 'discover') navigate('discover', { skipPush: true });
  else {
    updateBackButtons();
    renderView();
  }

  await fetchSearchPage(1);
}

let searchGeneration = 0;
let nextBatch;
function filteredResults() {
  if (!ui.searchField || ui.searchType !== 'search') return ui.searchResults;
  const normalize = value => String(value || '').normalize('NFKC').toLowerCase().replace(/\s/g,'');
  const query = normalize(ui.searchQuery);
  return ui.searchResults.filter(song => normalize(song[ui.searchField]).includes(query));
}
async function fetchSearchPage(page) {
  if (page > 1 && (ui.searchLoading || ui.searchLoadingMore || !ui.searchHasMore)) return;
  const generation = ++searchGeneration;
  if (page === 1) {
    ui.searchLoadingMore = false;
    ui.searchStalled = false;
    ui.retryPages = '';
    ui.searchLoading = true;
    if (ui.searchType === 'search') nextBatch = createSearchPager(ui.searchPlatform,ui.searchQuery);
  }
  else ui.searchLoadingMore = true;
  renderView();

  try {
    let res;
    if (ui.searchType === 'search') {
      res = await searchSongs({
        platform: ui.searchPlatform,
        keyword: ui.searchQuery,
        page,
        size: ui.proxyStatus.provider === 'desktop-domestic' ? 50 : 20,
      });
    } else {
      res = await fetchCollection({
        type: ui.searchType,
        platform: ui.searchPlatform,
        id: ui.searchTargetId,
        page,
        size: 30,
      });
    }
    if (generation !== searchGeneration) return;
    ui.retryPages = res.retry || '';
    ui.searchStalled = res.stalled;
    if (page === 1 || ui.searchType === 'search') {
      ui.searchResults = res.list;
    } else {
      const seen = new Set(ui.searchResults.map((s) => getSongKey(s)));
      const fresh = res.list.filter((s) => {
        const k = getSongKey(s);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      ui.searchResults = [...ui.searchResults, ...fresh];
      if (!fresh.length) ui.searchStalled = true;
    }
    ui.searchTotal = res.total;
    ui.searchPage = page;
    ui.searchHasMore = Boolean(res.hasMore);
    if (page === 1) ui.searchCollectionInfo = res.info;
    ui.searchError = '';
  } catch (err) {
    if (generation !== searchGeneration) return;
    ui.searchStalled = true;
    if (page === 1) {
      ui.searchError = err.message || '请求出错';
    }
    toast(err.message || '加载更多失败，请稍后重试', 'error');
  } finally {
    if (generation !== searchGeneration) return;
    ui.searchLoading = false;
    ui.searchLoadingMore = false;
    renderView();
  }
}

// --- Shared Track List Renderer ---
function renderTrackListHTML(songs, opts = {}) {
  const {
    selectable = false,
    showReorder = false,
    showRemove = false,
    showEdit = false,
    showPlayCount = false,
    listContextId = 'list',
  } = opts;

  const activeKey = player.currentSong ? getSongKey(player.currentSong) : '';

  return `<div class="track-list" data-list-context="${esc(listContextId)}">
    ${songs
      .map((song, idx) => {
        const key = getSongKey(song);
        const isPlaying = key === activeKey;
        const liked = store.isFavorite(key);
        const cover = normalizeCover(song.pic_url, false);
        const libEntry = store.state.library[key];
        const tags = libEntry?.tags || [];
        const hasSQ = song.hasSQ || song.minfo?.some((m) => m.format === 'flac');
        const hasHQ = song.hasHQ || song.minfo?.some((m) => String(m.bitrate) === '320');

        return `
        <div class="track-row ${isPlaying ? 'playing' : ''}" data-index="${idx}" data-key="${esc(key)}">
          ${
            selectable
              ? `<input type="checkbox" class="track-check" data-action="select" data-key="${esc(key)}" ${ui.selectedKeys.has(key) ? 'checked' : ''} aria-label="选择歌曲" />`
              : `<div class="track-index">${
                  isPlaying && player.isPlaying
                    ? `<span class="eq-bars"><i></i><i></i><i></i></span>`
                    : String(idx + 1).padStart(2, '0')
                }</div>`
          }
          <div class="track-cover-wrap" data-action="play" data-index="${idx}">
            <img src="${esc(cover)}" alt="" loading="lazy" onerror="this.src='${DEFAULT_COVER_SVG}'" />
            <div class="track-cover-play">${isPlaying && player.isPlaying ? ICONS.pause : ICONS.play}</div>
          </div>
          <div class="track-main" data-action="play" data-index="${idx}">
            <div class="track-title-line">
              <span class="track-name truncate">${esc(song.name)}</span>
              ${song.localUrl ? `<span class="q-badge q-local">LOCAL</span>` : ''}
              ${hasSQ ? `<span class="q-badge q-sq">FLAC</span>` : hasHQ ? `<span class="q-badge q-hq">320K</span>` : ''}
            </div>
            <div class="track-sub">
              <button type="button" class="track-link truncate" data-action="artist" data-artist="${esc(song.artist || '')}">${esc(song.artist || '未知歌手')}</button>
              ${tags.slice(0, 2).map((t) => `<span class="tag-pill">#${esc(t)}</span>`).join('')}
              ${showPlayCount && libEntry?.playCount ? `<span class="time-mono">▶ ${libEntry.playCount}</span>` : ''}
            </div>
          </div>
          <div class="track-album truncate">
            ${
              song.album_name && song.album_id && !song.localUrl
                ? `<button type="button" class="track-link truncate" data-action="album" data-index="${idx}">《${esc(song.album_name)}》</button>`
                : esc(song.album_name || '-')
            }
          </div>
          <div class="track-duration">${song.duration ? formatDuration(song.duration) : '--:--'}</div>
          <div class="track-actions">
            <button class="icon-btn tiny like-btn ${liked ? 'liked' : ''}" data-action="like" data-index="${idx}" title="${liked ? '取消收藏' : '收藏'}">
              ${liked ? ICONS.heartFill : ICONS.heart}
            </button>
            <button class="icon-btn tiny" data-action="addPl" data-index="${idx}" title="添加到歌单">
              ${ICONS.folderPlus}
            </button>
            ${
              song.localUrl
                ? ''
                : `<button class="icon-btn tiny" data-action="download" data-index="${idx}" title="下载无损/MP3/歌词">${ICONS.download}</button>`
            }
            ${showEdit ? `<button class="icon-btn tiny" data-action="edit" data-key="${esc(key)}" title="编辑标签与备注">${ICONS.edit}</button>` : ''}
            ${
              showReorder
                ? `<button class="icon-btn tiny" data-action="moveUp" data-index="${idx}" title="上移">${ICONS.up}</button>
                   <button class="icon-btn tiny" data-action="moveDown" data-index="${idx}" title="下移">${ICONS.down}</button>`
                : ''
            }
            ${showRemove ? `<button class="icon-btn tiny" data-action="remove" data-index="${idx}" data-key="${esc(key)}" title="移除">${ICONS.trash}</button>` : ''}
          </div>
        </div>`;
      })
      .join('')}
  </div>`;
}

function bindTrackListEvents(container, songs, callbacks = {}) {
  container.addEventListener('click', (e) => {
    const target = (e.pointerType === 'touch' && e.target.closest('.track-main')) || e.target.closest('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    const idx = Number(target.dataset.index);
    const key = target.dataset.key;
    const song = Number.isInteger(idx) && songs[idx] ? songs[idx] : null;

    if (action === 'select') {
      if (target.checked) ui.selectedKeys.add(key);
      else ui.selectedKeys.delete(key);
      if (callbacks.onSelectChange) callbacks.onSelectChange();
      return;
    }

    e.stopPropagation();

    if (action === 'play' && song) {
      if (player.currentSong && getSongKey(player.currentSong) === getSongKey(song)) {
        if (e.detail > 1 || player.loading) return;
        player.togglePlay();
      } else {
        player.playSong(song, songs.filter((s) => s.platform !== 'quark'));
      }
    } else if (action === 'like' && song) {
      const liked = store.toggleFavorite(song);
      toast(liked ? `已收藏《${song.name}》` : `已取消收藏《${song.name}》`, liked ? 'success' : 'info');
    } else if (action === 'addPl' && song) {
      openAddToPlaylistModal([song]);
    } else if (action === 'download' && song) {
      if (song.platform === 'quark') openQuarkShareModal(song);
      else openDownloadModal(song);
    } else if (action === 'artist') {
      const artist = target.dataset.artist;
      if (artist) executeSearch(artist, { platform: ui.searchPlatform === 'quark' ? 'kuwo' : ui.searchPlatform });
    } else if (action === 'album' && song) {
      if (song.album_id) {
        executeSearch(song.album_name || song.album_id, {
          type: 'album',
          id: String(song.album_id),
          platform: song.platform || 'kuwo',
        });
      }
    } else if (action === 'edit' && key) {
      openEditSongMetaModal(key);
    } else if (action === 'moveUp' && callbacks.onMove) {
      callbacks.onMove(idx, idx - 1);
    } else if (action === 'moveDown' && callbacks.onMove) {
      callbacks.onMove(idx, idx + 1);
    } else if (action === 'remove' && callbacks.onRemove) {
      callbacks.onRemove(idx, key, song);
    }
  });
}

// --- Views ---
function renderView() {
  const root = $('#viewContainer');
  if (ui.view === 'discover') renderDiscoverView(root);
  else if (ui.view === 'favorites') renderFavoritesView(root);
  else if (ui.view === 'playlist') renderPlaylistView(root);
  else if (ui.view === 'playlists-hub') renderPlaylistsHubView(root);
  else if (ui.view === 'manager') renderManagerView(root);
  else if (ui.view === 'queue') renderQueueView(root);
  else if (ui.view === 'settings') renderSettingsView(root);
  hydrateStaticIcons(root);
}

function renderDiscoverView(root) {
  root.onclick = (event) => {
    if (event.target.closest('#channelShuffle')) {
      const category = MUSIC_CATEGORIES[Math.floor(Math.random() * MUSIC_CATEGORIES.length)];
      openCategoryChannel(category.id);
    }
  };
  const hasSearched = Boolean(ui.searchQuery || ui.searchResults.length || ui.searchLoading || ui.searchError);
  const proxyBanner = ui.proxyStatus.checked && !ui.proxyStatus.ok
    ? '<div class="deploy-tip-box">暂时无法连接音源，请稍后重试。 <button class="track-link" id="btnGoSettingsFromBanner">检查设置</button></div>' : '';

  if (!hasSearched) {
    root.innerHTML = `
      ${proxyBanner}
      <section class="cyber-hero">
        <div class="aether-record" aria-hidden="true"><i></i></div>
        <div class="cyber-hero-kicker">SUIWOTING / HI-RES</div>
        <h1>随心所听，自由无损声场</h1>
        <button class="btn btn-ghost btn-sm" id="channelShuffle">随机听一个频道 ${ICONS.play}</button>
      </section>

      <section class="section-card">
        <div class="section-header">
          <h3 class="section-title">精选音乐频道 <span class="count-pill">${MUSIC_CATEGORIES.length} 大分类</span></h3>
          <span class="time-mono">TAP TO LISTEN</span>
        </div>
        <div class="category-grid" id="categoryGrid">
          ${MUSIC_CATEGORIES.map(
            (cat) => `
            <button class="category-card" data-cat-id="${esc(cat.id)}" style="--cat-grad:${cat.grad}">
              <div class="cat-top">
                <span class="cat-kicker">${esc(cat.kicker)}</span>
                <span class="cat-play-pill">${ICONS.play}</span>
              </div>
              <div class="cat-bottom">
                <div class="cat-title">${esc(cat.title)}</div>
                <div class="cat-desc truncate">${esc(cat.desc)}</div>
              </div>
            </button>`
          ).join('')}
        </div>
      </section>

      <section class="section-card">
        <div class="section-header">
          <h3 class="section-title">热门歌手雷达</h3>
          <span class="time-mono">左右滑动</span>
        </div>
        <div class="artist-rail" id="artistRail">
          ${TRENDING_ARTISTS.map(
            (a) => `
            <button class="artist-pill-card" data-q="${esc(a.name)}">
              <span class="artist-avatar" style="--av-grad:${a.grad}">${esc(a.name.slice(0, 1))}</span>
              <span class="artist-pill-meta">
                <span class="artist-pill-name">${esc(a.name)}</span>
                <span class="artist-pill-tag">${esc(a.tag)}</span>
              </span>
            </button>`
          ).join('')}
        </div>
      </section>

      ${
        store.state.history.length
          ? `<section class="section-card">
              <div class="section-header">
                <h3 class="section-title">最近播放 <span class="count-pill">${store.state.history.length}</span></h3>
                <button class="btn btn-primary btn-sm" id="btnPlayRecentAll">全部播放</button>
              </div>
              <div id="recentTracksMount"></div>
            </section>`
          : ''
      }

      ${
        store.state.searchHistory.length
          ? `<section class="section-card">
              <div class="section-header">
                <h3 class="section-title">搜索历史</h3>
                <button class="btn btn-ghost btn-sm" id="btnClearHistory">清空</button>
              </div>
              <div class="chip-row" id="historyChipRow">
                ${store.state.searchHistory.map((q) => `<button class="chip-btn" data-q="${esc(q)}">${esc(q)}</button>`).join('')}
              </div>
            </section>`
          : ''
      }
    `;

    root.querySelectorAll('[data-cat-id]').forEach((card) => {
      card.addEventListener('click', () => openCategoryChannel(card.dataset.catId));
    });
    root.querySelectorAll('[data-q]').forEach((btn) => {
      btn.addEventListener('click', () => executeSearch(btn.dataset.q));
    });
    $('#btnClearHistory')?.addEventListener('click', () => {
      store.clearSearchHistory();
      renderView();
    });
    $('#btnGoSettingsFromBanner')?.addEventListener('click', () => navigate('settings'));

    const recentMount = $('#recentTracksMount');
    if (recentMount) {
      const recent = store.state.history.slice(0, 10);
      recentMount.innerHTML = renderTrackListHTML(recent, { listContextId: 'recent' });
      bindTrackListEvents(recentMount, recent);
      $('#btnPlayRecentAll')?.addEventListener('click', () => {
        if (recent.length) player.playSong(recent[0], recent);
      });
    }
    return;
  }

  // Category Channel or Search Results View
  const shown = filteredResults();
  const col = ui.searchCollectionInfo;
  const cat = ui.activeCategory;
  root.innerHTML = `
    ${proxyBanner}
    <div class="chip-row">
      <button class="chip-btn" id="btnBackDiscover">← 返回音乐首页</button>
      ${
        cat
          ? cat.subTags
              .map(
                (tag) =>
                  `<button class="chip-btn ${ui.searchQuery === tag ? 'active' : ''}" data-cat-tag="${esc(tag)}">${esc(tag)}</button>`
              )
              .join('')
          : MUSIC_CATEGORIES.slice(0, 6)
              .map((c) => `<button class="chip-btn" data-cat-jump="${esc(c.id)}">${esc(c.title)}</button>`)
              .join('')
      }
    </div>

    ${
      cat
        ? `<section class="channel-hero" style="--cat-grad:${cat.grad}">
            <div class="channel-hero-inner">
              <span class="cat-kicker" style="align-self:flex-start">${esc(cat.kicker)} // 随我听精选频道</span>
              <h2>${esc(cat.title)}</h2>
              <p>${esc(cat.desc)} · 当前关键词「${esc(ui.searchQuery)}」</p>
              <div class="collection-actions" style="margin-top:4px">
                <button class="btn btn-primary" id="btnPlayResultsAll" ${!ui.searchResults.length ? 'disabled' : ''}>一键全部播放</button>
                <button class="btn btn-ghost" id="btnSaveResultsToPl" ${!ui.searchResults.length ? 'disabled' : ''}>全部收入歌单</button>
              </div>
            </div>
          </section>`
        : col
          ? `<section class="collection-hero">
              <img class="collection-cover" src="${esc(normalizeCover(col.pic_url, true))}" onerror="this.src='${DEFAULT_COVER_SVG}'" alt="" />
              <div class="collection-meta">
                <span class="tele-pill">${ui.searchType === 'album' ? 'ALBUM // 专辑' : 'PLAYLIST // 歌单'}</span>
                <h2>${esc(col.name || ui.searchQuery)}</h2>
                <p>${esc(String(col.description || '').replace(/<[^>]+>/g, ' ').trim() || '来自开放音乐资源解析')}</p>
                <div class="collection-actions">
                  <button class="btn btn-primary" id="btnPlayResultsAll">全部播放</button>
                  <button class="btn btn-ghost" id="btnSaveResultsToPl">全部收入歌单</button>
                </div>
              </div>
            </section>`
          : ''
    }

    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">
          ${cat ? `${esc(cat.title)} · ${esc(ui.searchQuery)}` : ui.searchType === 'search' ? `搜索「${esc(ui.searchQuery)}」` : '解析结果'}
          ${
            ui.searchResults.length
              ? `<span class="count-pill">${
                  ui.searchTotal && ui.searchTotal > ui.searchResults.length
                    ? `共 ${ui.searchTotal} 首 · 已加载 ${ui.searchResults.length} 首`
                    : ui.searchHasMore
                      ? `已加载 ${ui.searchResults.length} 首+`
                      : `${ui.searchResults.length} 首`
                }</span>`
              : ''
          }
        </h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${
            ui.searchResults.length
              ? `<button class="btn btn-primary btn-sm" id="btnPlayAllSearch">全部播放</button>
                 <button class="btn btn-ghost btn-sm" id="btnSaveAllSearch">收藏到歌单</button>`
              : ''
          }
        </div>
      </div>

      ${ui.searchType === 'search' ? `<div class="search-filters">
        ${[['','全部'],['name','歌曲'],['artist','歌手'],['album_name','专辑']].map(([field,label]) =>
          `<button class="chip-btn" data-field="${field}" aria-pressed="${(ui.searchField || '') === field}">${label}</button>`).join('')}
        <small>${ui.searchField ? '匹配 ' + shown.length + ' 首 · ' : ''}${ui.searchTotal ? (ui.searchPlatform === 'auto' || ui.searchPlatform === 'kuwo' ? '酷我' : '音源') + '约 ' + Number(ui.searchTotal) + ' 首' : ''}</small>
      </div>` : ''}
      ${
        ui.searchLoading
          ? `<div class="loading-spinner"></div>`
          : ui.searchError
            ? `<div class="empty-state">
                <h3>请求未成功</h3>
                <p>${esc(ui.searchError)}</p>
                <button class="btn btn-primary" id="btnRetrySearch">重试</button>
                <button class="btn btn-ghost" id="btnOpenSettingsErr">检查代理设置</button>
              </div>`
            : ui.searchResults.length || ui.searchHasMore
              ? `<div id="searchTracksMount"></div>
                 ${!shown.length ? '<p>当前已加载的歌曲中没有匹配项。</p>' : ''}
                 ${ui.searchStalled && ui.retryPages ? '<p>待重试：' + esc(ui.retryPages) + '</p>' : ''}
                 ${
                   ui.searchHasMore
                     ? `<div style="text-align:center;margin-top:16px">
                          <button class="btn btn-ghost" id="btnLoadMore" ${ui.searchLoadingMore ? 'disabled' : ''}>
                            ${ui.searchLoadingMore ? '加载中...' : ui.searchStalled && ui.retryPages ? '重试并继续加载' : '加载更多歌曲'}
                          </button>
                        </div>`
                     : ''
                 }`
              : `<div class="empty-state">
                  <h3>没有找到相关歌曲</h3>
                  <p>可尝试更换关键词，或切换左上角音源接口（推荐使用 K 无损主力）</p>
                </div>`
      }
    </section>
  `;

  $('#btnBackDiscover')?.addEventListener('click', goHome);
  root.querySelectorAll('[data-cat-tag]').forEach((btn) => {
    btn.addEventListener('click', () => openCategoryChannel(cat.id, btn.dataset.catTag));
  });
  root.querySelectorAll('[data-cat-jump]').forEach((btn) => {
    btn.addEventListener('click', () => openCategoryChannel(btn.dataset.catJump));
  });
  $('#btnRetrySearch')?.addEventListener('click', () => fetchSearchPage(1));
  $('#btnOpenSettingsErr')?.addEventListener('click', () => navigate('settings'));
  $('#btnGoSettingsFromBanner')?.addEventListener('click', () => navigate('settings'));

  $$('.search-filters button').forEach(button => button.onclick = () => {
    ui.searchField = button.dataset.field;
    renderView();
  });
  const mount = $('#searchTracksMount');
  if (mount) {
    const limit = ui.searchType === 'curated' ? (ui.displayLimit || 50) : ui.searchResults.length;
    const visibleSongs = shown.slice(0, limit);
    mount.innerHTML = renderTrackListHTML(visibleSongs, { listContextId: 'search' });
    bindTrackListEvents(mount, visibleSongs);
    if (ui.searchType === 'curated' && ui.searchResults.length > visibleSongs.length) {
      const moreWrap = document.createElement('div');
      moreWrap.style.cssText = 'text-align:center;margin-top:14px';
      moreWrap.innerHTML = `<button class="btn btn-ghost" id="btnShowMoreCurated">展开更多（剩余 ${ui.searchResults.length - visibleSongs.length} 首）</button>`;
      mount.appendChild(moreWrap);
      moreWrap.querySelector('#btnShowMoreCurated').addEventListener('click', () => {
        ui.displayLimit = (ui.displayLimit || 50) + 50;
        renderView();
      });
    }
  }

  const playable = shown.filter((s) => s.platform !== 'quark');
  $('#btnPlayAllSearch')?.addEventListener('click', () => {
    if (playable.length) player.playSong(playable[0], playable);
  });
  $('#btnPlayResultsAll')?.addEventListener('click', () => {
    if (playable.length) player.playSong(playable[0], playable);
  });
  $('#btnSaveAllSearch')?.addEventListener('click', () => {
    if (playable.length) openAddToPlaylistModal(playable);
  });
  $('#btnSaveResultsToPl')?.addEventListener('click', () => {
    if (playable.length) openAddToPlaylistModal(playable);
  });
  $('#btnLoadMore')?.addEventListener('click', () => fetchSearchPage(ui.searchPage + 1));
}

function renderFavoritesView(root) {
  const allFavs = store.state.favorites;
  const q = ui.favQuery.trim().toLowerCase();
  const filtered = q
    ? allFavs.filter(
        (s) =>
          (s.name || '').toLowerCase().includes(q) ||
          (s.artist || '').toLowerCase().includes(q) ||
          (s.album_name || '').toLowerCase().includes(q)
      )
    : allFavs;

  const cover = allFavs[0] ? normalizeCover(allFavs[0].pic_url, true) : DEFAULT_COVER_SVG;

  root.innerHTML = `
    <section class="collection-hero">
      <img class="collection-cover" src="${esc(cover)}" onerror="this.src='${DEFAULT_COVER_SVG}'" alt="" />
      <div class="collection-meta">
        <span class="tele-pill">FAVORITES // 我的收藏</span>
        <h2>我喜欢的音乐</h2>
        <p>共收藏 ${allFavs.length} 首曲目 · 自动支持跨天签名刷新与同步歌词缓存</p>
        <div class="collection-actions">
          <button class="btn btn-primary" id="btnFavPlayAll" ${!filtered.length ? 'disabled' : ''}>全部播放</button>
          <button class="btn btn-ghost" id="btnFavShuffle" ${!filtered.length ? 'disabled' : ''}>随机播放</button>
          <button class="btn btn-ghost" id="btnFavToPl" ${!filtered.length ? 'disabled' : ''}>转存到歌单</button>
        </div>
      </div>
    </section>

    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">收藏列表 <span class="count-pill">${filtered.length}</span></h3>
        <input type="search" class="manager-input" id="favFilterInput" style="max-width:260px" placeholder="筛选收藏歌名/歌手..." value="${esc(ui.favQuery)}" />
      </div>
      ${
        filtered.length
          ? `<div id="favTracksMount"></div>`
          : `<div class="empty-state">
              <h3>${allFavs.length ? '未匹配到筛选条件' : '还没有收藏的歌曲'}</h3>
              <p>在搜索结果或播放器点击 ♥ 即可永久收藏到你的个人空间</p>
              <button class="btn btn-primary" id="btnFavGoDiscover">去探索音乐</button>
            </div>`
      }
    </section>
  `;

  $('#favFilterInput')?.addEventListener('input', (e) => {
    ui.favQuery = e.target.value;
    renderView();
    const inp = $('#favFilterInput');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  $('#btnFavGoDiscover')?.addEventListener('click', () => navigate('discover'));
  $('#btnFavPlayAll')?.addEventListener('click', () => {
    if (filtered.length) player.playSong(filtered[0], filtered);
  });
  $('#btnFavShuffle')?.addEventListener('click', () => {
    if (!filtered.length) return;
    store.updateSettings({ playMode: 'shuffle' });
    const rand = filtered[Math.floor(Math.random() * filtered.length)];
    player.playSong(rand, filtered);
  });
  $('#btnFavToPl')?.addEventListener('click', () => {
    if (filtered.length) openAddToPlaylistModal(filtered);
  });

  const mount = $('#favTracksMount');
  if (mount) {
    mount.innerHTML = renderTrackListHTML(filtered, { listContextId: 'favorites', showEdit: true });
    bindTrackListEvents(mount, filtered);
  }
}

function renderPlaylistsHubView(root) {
  const favCover = store.state.favorites[0] ? normalizeCover(store.state.favorites[0].pic_url, true) : DEFAULT_COVER_SVG;
  root.innerHTML = `
    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">我的收藏与歌单</h3>
        <button class="btn btn-primary btn-sm" id="btnHubNewPl">+ 新建歌单</button>
      </div>
      <div class="playlist-cards-grid">
        <button class="playlist-card" data-open-fav="1">
          <img class="playlist-card-cover" src="${esc(favCover)}" onerror="this.src='${DEFAULT_COVER_SVG}'" alt="" />
          <div class="playlist-card-title truncate">♥ 我喜欢的音乐</div>
          <div class="playlist-card-sub">${store.state.favorites.length} 首收藏</div>
        </button>
        ${store.state.playlists
          .map((pl) => {
            const c = pl.songs[0] ? normalizeCover(pl.songs[0].pic_url, true) : DEFAULT_COVER_SVG;
            return `
            <button class="playlist-card" data-open-pl="${esc(pl.id)}">
              <img class="playlist-card-cover" src="${esc(c)}" onerror="this.src='${DEFAULT_COVER_SVG}'" alt="" />
              <div class="playlist-card-title truncate">${esc(pl.name)}</div>
              <div class="playlist-card-sub">${pl.songs.length} 首曲目</div>
            </button>`;
          })
          .join('')}
      </div>
    </section>
  `;

  $('#btnHubNewPl')?.addEventListener('click', () => openCreatePlaylistModal());
  root.querySelector('[data-open-fav]')?.addEventListener('click', () => navigate('favorites'));
  root.querySelectorAll('[data-open-pl]').forEach((card) => {
    card.addEventListener('click', () => navigate('playlist', { playlistId: card.dataset.openPl }));
  });
}

function renderPlaylistView(root) {
  const pl = store.state.playlists.find((p) => p.id === ui.playlistId);
  if (!pl) {
    navigate('favorites');
    return;
  }
  const cover = pl.songs[0] ? normalizeCover(pl.songs[0].pic_url, true) : DEFAULT_COVER_SVG;

  root.innerHTML = `
    <section class="collection-hero">
      <img class="collection-cover" src="${esc(cover)}" onerror="this.src='${DEFAULT_COVER_SVG}'" alt="" />
      <div class="collection-meta">
        <span class="tele-pill">PLAYLIST // 自建歌单</span>
        <h2>${esc(pl.name)}</h2>
        <p>${esc(pl.description || `包含 ${pl.songs.length} 首歌曲 · 支持自由排序与跨设备同步`)}</p>
        <div class="collection-actions">
          <button class="btn btn-primary" id="btnPlPlayAll" ${!pl.songs.length ? 'disabled' : ''}>全部播放</button>
          <button class="btn btn-ghost" id="btnPlEdit">编辑歌单</button>
          <button class="btn btn-danger" id="btnPlDelete">删除歌单</button>
        </div>
      </div>
    </section>

    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">歌单曲目 <span class="count-pill">${pl.songs.length}</span></h3>
      </div>
      ${
        pl.songs.length
          ? `<div id="plTracksMount"></div>`
          : `<div class="empty-state">
              <h3>歌单还是空的</h3>
              <p>在搜索结果或歌曲管理中点击“添加到歌单”即可加入这里</p>
              <button class="btn btn-primary" id="btnPlGoSearch">去添加歌曲</button>
            </div>`
      }
    </section>
  `;

  $('#btnPlPlayAll')?.addEventListener('click', () => {
    if (pl.songs.length) player.playSong(pl.songs[0], pl.songs);
  });
  $('#btnPlEdit')?.addEventListener('click', () => openCreatePlaylistModal(pl));
  $('#btnPlDelete')?.addEventListener('click', () => {
    openModal(
      '删除歌单',
      `<p style="margin:0;color:var(--text-2)">确定要删除歌单「<strong>${esc(pl.name)}</strong>」吗？歌曲仍会保留在歌曲管理库中。</p>
       <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:8px">
         <button class="btn btn-ghost" id="cancelDelPl">取消</button>
         <button class="btn btn-danger" id="confirmDelPl">确认删除</button>
       </div>`,
      (body) => {
        body.querySelector('#cancelDelPl').addEventListener('click', closeModal);
        body.querySelector('#confirmDelPl').addEventListener('click', () => {
          store.deletePlaylist(pl.id);
          closeModal();
          toast('已删除歌单', 'info');
          navigate('favorites');
        });
      }
    );
  });
  $('#btnPlGoSearch')?.addEventListener('click', () => navigate('discover'));

  const mount = $('#plTracksMount');
  if (mount) {
    mount.innerHTML = renderTrackListHTML(pl.songs, {
      listContextId: `pl_${pl.id}`,
      showReorder: true,
      showRemove: true,
      showEdit: true,
    });
    bindTrackListEvents(mount, pl.songs, {
      onMove: (from, to) => {
        store.moveSongInPlaylist(pl.id, from, to);
        renderView();
      },
      onRemove: (idx, key) => {
        store.removeSongsFromPlaylist(pl.id, [key]);
        toast('已从歌单移除', 'info');
      },
    });
  }
}

function renderManagerView(root) {
  const libEntries = store.getLibraryList();
  const totalPlays = libEntries.reduce((sum, e) => sum + (e.playCount || 0), 0);

  let entries = [...libEntries];
  if (ui.mgrFilter === 'flac') {
    entries = entries.filter((e) => e.song.hasSQ || e.song.minfo?.some((m) => m.format === 'flac'));
  } else if (ui.mgrFilter === 'fav') {
    entries = entries.filter((e) => store.isFavorite(e.key));
  } else if (ui.mgrFilter === 'local') {
    entries = entries.filter((e) => Boolean(e.song.localUrl));
  } else if (ui.mgrFilter === 'history') {
    const histKeys = new Set(store.state.history.map((s) => getSongKey(s)));
    entries = entries.filter((e) => histKeys.has(e.key));
  }

  const q = ui.mgrQuery.trim().toLowerCase();
  if (q) {
    entries = entries.filter((e) => {
      const s = e.song;
      return (
        (s.name || '').toLowerCase().includes(q) ||
        (s.artist || '').toLowerCase().includes(q) ||
        (s.album_name || '').toLowerCase().includes(q) ||
        (e.note || '').toLowerCase().includes(q) ||
        (e.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }

  entries.sort((a, b) => {
    if (ui.mgrSort === 'playCount') return (b.playCount || 0) - (a.playCount || 0);
    if (ui.mgrSort === 'name') return (a.song.name || '').localeCompare(b.song.name || '', 'zh');
    if (ui.mgrSort === 'artist') return (a.song.artist || '').localeCompare(b.song.artist || '', 'zh');
    return (b.addedAt || 0) - (a.addedAt || 0);
  });

  const songs = entries.map((e) => e.song);
  const selectedCount = ui.selectedKeys.size;

  root.innerHTML = `
    <div class="stats-grid">
      <div class="stat-card">
        <div class="stat-label">LIBRARY // 曲库总数</div>
        <div class="stat-value cyan">${libEntries.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">FAVORITES // 已收藏</div>
        <div class="stat-value magenta">${store.state.favorites.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">PLAYLISTS // 自建歌单</div>
        <div class="stat-value violet">${store.state.playlists.length}</div>
      </div>
      <div class="stat-card">
        <div class="stat-label">PLAYS // 累计播放</div>
        <div class="stat-value">${totalPlays}</div>
      </div>
    </div>

    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">歌曲管理中心 <span class="count-pill">${songs.length}</span></h3>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" id="btnMgrImportLocal">+ 导入本地音频/歌词</button>
          <button class="btn btn-ghost btn-sm" id="btnMgrExportJson">导出备份 JSON</button>
          <button class="btn btn-ghost btn-sm" id="btnMgrImportJson">导入备份</button>
        </div>
      </div>

      <div class="manager-toolbar" style="margin-bottom:12px">
        <input type="search" class="manager-input" id="mgrSearchInput" placeholder="按歌名、歌手、标签或备注检索..." value="${esc(ui.mgrQuery)}" />
        <select class="platform-select" id="mgrSortSelect" style="height:36px">
          <option value="addedAt" ${ui.mgrSort === 'addedAt' ? 'selected' : ''}>按最近入库</option>
          <option value="playCount" ${ui.mgrSort === 'playCount' ? 'selected' : ''}>按播放次数</option>
          <option value="name" ${ui.mgrSort === 'name' ? 'selected' : ''}>按歌名排序</option>
          <option value="artist" ${ui.mgrSort === 'artist' ? 'selected' : ''}>按歌手排序</option>
        </select>
        <button class="btn btn-ghost btn-sm" id="btnMgrSelectAll">${selectedCount === songs.length && songs.length ? '取消全选' : '全选'}</button>
      </div>

      <div class="chip-row" style="margin-bottom:14px">
        ${[
          ['all', '全部曲目'],
          ['flac', '无损 FLAC'],
          ['fav', '仅看收藏'],
          ['local', '本地导入'],
          ['history', '最近播放'],
        ]
          .map(([id, label]) => `<button class="chip-btn ${ui.mgrFilter === id ? 'active' : ''}" data-mgr-filter="${id}">${label}</button>`)
          .join('')}
      </div>

      ${
        selectedCount
          ? `<div class="batch-bar" style="margin-bottom:14px">
              <strong style="color:var(--cyan);font-size:13px">已选中 ${selectedCount} 首</strong>
              <div class="spacer"></div>
              <button class="btn btn-primary btn-sm" id="btnBatchPlay">播放选中</button>
              <button class="btn btn-ghost btn-sm" id="btnBatchAddPl">加入歌单</button>
              <button class="btn btn-ghost btn-sm" id="btnBatchFav">批量收藏</button>
              <button class="btn btn-danger btn-sm" id="btnBatchDelete">批量删除</button>
            </div>`
          : ''
      }

      ${
        songs.length
          ? `<div id="mgrTracksMount"></div>`
          : `<div class="empty-state">
              <h3>曲库暂无匹配歌曲</h3>
              <p>播放、收藏、加入歌单的歌曲都会自动收录到歌曲管理中心，也支持直接导入本地 MP3/FLAC 文件！</p>
              <button class="btn btn-primary" id="btnMgrGoDiscover">去搜索歌曲</button>
            </div>`
      }
    </section>
  `;

  $('#mgrSearchInput')?.addEventListener('input', (e) => {
    ui.mgrQuery = e.target.value;
    renderView();
    const inp = $('#mgrSearchInput');
    if (inp) {
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  });
  $('#mgrSortSelect')?.addEventListener('change', (e) => {
    ui.mgrSort = e.target.value;
    renderView();
  });
  root.querySelectorAll('[data-mgr-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ui.mgrFilter = btn.dataset.mgrFilter;
      ui.selectedKeys.clear();
      renderView();
    });
  });

  $('#btnMgrSelectAll')?.addEventListener('click', () => {
    if (ui.selectedKeys.size === songs.length && songs.length) {
      ui.selectedKeys.clear();
    } else {
      songs.forEach((s) => ui.selectedKeys.add(getSongKey(s)));
    }
    renderView();
  });

  $('#btnMgrImportLocal')?.addEventListener('click', () => $('#localAudioInput').click());
  $('#btnMgrExportJson')?.addEventListener('click', exportBackupFile);
  $('#btnMgrImportJson')?.addEventListener('click', () => $('#importJsonInput').click());
  $('#btnMgrGoDiscover')?.addEventListener('click', () => navigate('discover'));

  const getSelectedSongs = () => songs.filter((s) => ui.selectedKeys.has(getSongKey(s)));
  $('#btnBatchPlay')?.addEventListener('click', () => {
    const sel = getSelectedSongs();
    if (sel.length) player.playSong(sel[0], sel);
  });
  $('#btnBatchAddPl')?.addEventListener('click', () => {
    const sel = getSelectedSongs();
    if (sel.length) openAddToPlaylistModal(sel);
  });
  $('#btnBatchFav')?.addEventListener('click', () => {
    const sel = getSelectedSongs();
    let added = 0;
    sel.forEach((s) => {
      if (!store.isFavorite(s)) {
        store.toggleFavorite(s);
        added++;
      }
    });
    toast(`已批量收藏 ${added} 首新曲目`, 'success');
  });
  $('#btnBatchDelete')?.addEventListener('click', () => {
    const keys = Array.from(ui.selectedKeys);
    store.deleteLibrarySongs(keys);
    ui.selectedKeys.clear();
    toast(`已从曲库删除 ${keys.length} 首歌曲`, 'info');
  });

  const mount = $('#mgrTracksMount');
  if (mount) {
    mount.innerHTML = renderTrackListHTML(songs, {
      listContextId: 'manager',
      selectable: true,
      showEdit: true,
      showRemove: true,
      showPlayCount: true,
    });
    bindTrackListEvents(mount, songs, {
      onSelectChange: () => renderView(),
      onRemove: (idx, key) => {
        store.deleteLibrarySongs([key]);
        ui.selectedKeys.delete(key);
        toast('已从个人曲库删除', 'info');
      },
    });
  }
}

function renderQueueView(root) {
  const queue = store.state.queue;
  root.innerHTML = `
    <section class="section-card">
      <div class="section-header">
        <h3 class="section-title">当前播放队列 <span class="count-pill">${queue.length}</span></h3>
        <div style="display:flex;gap:8px">
          <button class="btn btn-ghost btn-sm" id="btnQueueSavePl" ${!queue.length ? 'disabled' : ''}>队列存为歌单</button>
          <button class="btn btn-danger btn-sm" id="btnQueueClear" ${!queue.length ? 'disabled' : ''}>清空队列</button>
        </div>
      </div>
      ${
        queue.length
          ? `<div id="queueTracksMount"></div>`
          : `<div class="empty-state">
              <h3>播放队列为空</h3>
              <p>点击任意歌曲开始播放，将自动生成播放队列</p>
            </div>`
      }
    </section>
  `;

  $('#btnQueueSavePl')?.addEventListener('click', () => openAddToPlaylistModal(queue));
  $('#btnQueueClear')?.addEventListener('click', () => {
    store.clearQueue();
    toast('已清空播放队列', 'info');
  });

  const mount = $('#queueTracksMount');
  if (mount) {
    mount.innerHTML = renderTrackListHTML(queue, { listContextId: 'queue', showRemove: true });
    bindTrackListEvents(mount, queue, {
      onRemove: (idx) => {
        store.removeFromQueue(idx);
      },
    });
  }
}

function renderSettingsView(root) {
  const s = store.state.settings;
  const st = ui.proxyStatus;

  root.innerHTML = `
    <div class="settings-grid">
      <section class="section-card">
        <div class="section-header">
          <h3 class="section-title">零服务器代理引擎</h3>
          <span class="tele-pill ${st.ok ? '' : 'muted'}">${st.ok ? `ONLINE · ${st.provider}` : '未连接'}</span>
        </div>
        <div class="field-group">
          <label class="field-label" for="setProxyUrl">自定义代理地址（Vercel / Cloudflare Pages / 本地运行留空即可）</label>
          <input class="field-input" id="setProxyUrl" placeholder="例如 https://aether-proxy.你的域名.workers.dev" value="${esc(s.proxyUrl || '')}" />
          <div class="field-hint">
            因为源站 <code>flac.music.hi.cn</code> 禁止浏览器直接跨域（CORS），所以需要极轻量的免费无服务器转发函数。
          </div>
        </div>
        <div style="display:flex;gap:8px;margin-bottom:14px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" id="btnSaveProxy">保存并测试连接</button>
          <button class="btn btn-ghost btn-sm" id="btnResetProxy">恢复默认 (/api/proxy)</button>
        </div>
        <div class="deploy-tip-box">
          <strong>🚀 两种 0 元免服务器上线方案（仅需 GitHub 账号）：</strong><br/>
          1. <strong>最推荐（20 秒全功能上线）</strong>：点击下方按钮用 GitHub 登录 Vercel 一键部署，内置 <code>/api/proxy</code> 自动生效，手机和电脑直接搜歌、听无损、看同步歌词！<br/>
          <a href="https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fzhounengshan%2Faether-music" target="_blank" rel="noopener noreferrer" class="btn btn-neon btn-sm" style="margin:8px 0 10px;text-decoration:none">⚡ 一键部署到 Vercel（免费带音源代理）</a><br/>
          2. <strong>纯 GitHub Pages 方案</strong>：将仓库里的 <code>cloudflare-worker.js</code> 粘贴到免费 Cloudflare Worker，把 Worker 地址填入上方输入框保存即可。
        </div>
      </section>

      <section class="section-card">
        <div class="section-header">
          <h3 class="section-title">音质与声场偏好</h3>
        </div>
        <div class="field-group">
          <label class="field-label" for="setQuality">默认在线播放音质</label>
          <select class="field-input" id="setQuality">
            <option value="320" ${s.quality === '320' ? 'selected' : ''}>极高音质 · 320K MP3（推荐，秒开且流畅）</option>
            <option value="flac" ${s.quality === 'flac' ? 'selected' : ''}>无损音质 · 2000K FLAC（Wi-Fi 发烧首选）</option>
            <option value="128" ${s.quality === '128' ? 'selected' : ''}>标准省流 · 128K MP3</option>
          </select>
        </div>
        <div class="field-group">
          <label class="field-label" style="display:flex;align-items:center;gap:10px;cursor:pointer">
            <input type="checkbox" id="setVisualizer" ${s.visualizer ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--cyan)" />
            开启赛博频谱律动可视化（Spectrum Analyzer）
          </label>
        </div>

        <div class="field-group" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
          <label class="field-label">歌词外观与桌面歌词</label>
          <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
            <span class="time-mono" style="min-width:64px">字号 ${Math.round((s.lyricSize || 1) * 100)}%</span>
            <input type="range" id="setLyricSizeRange" min="0.75" max="1.65" step="0.05" value="${s.lyricSize || 1}" style="flex:1;accent-color:var(--cyan)" />
          </div>
          <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
            <span class="time-mono" style="min-width:64px">歌词颜色</span>
            <div class="lyric-swatches" data-swatch-bar="settings"></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-primary btn-sm" id="btnSetDesktopLrc">
              ${desktopLyrics?.isOpen ? '关闭桌面悬浮歌词' : '开启桌面悬浮歌词（置顶窗口）'}
            </button>
            <button class="btn btn-ghost btn-sm" id="btnSetFloatLrc">
              ${s.floatingLyric ? '隐藏页内悬浮词' : '开启页内悬浮词'}
            </button>
          </div>
          <div class="field-hint">电脑端 Chrome / Edge / Safari 点击“桌面悬浮歌词”可弹出始终置顶的悬浮歌词条，切换微信或办公软件也能实时看歌词！</div>
        </div>

        <div class="field-group" style="margin-top:14px">
          <label class="field-label">本地数据备份</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn btn-ghost btn-sm" id="btnSetExport">导出全部歌单/收藏 (.json)</button>
            <button class="btn btn-ghost btn-sm" id="btnSetImport">导入备份 (.json)</button>
          </div>
        </div>
      </section>

      <section class="section-card" style="grid-column:1 / -1">
        <div class="section-header">
          <h3 class="section-title">GitHub Gist 跨设备云同步（手机 ↔ 电脑）</h3>
          ${s.lastSyncAt ? `<span class="time-mono">上次同步: ${new Date(s.lastSyncAt).toLocaleString()}</span>` : ''}
        </div>
        <div class="settings-grid" style="gap:12px">
          <div class="field-group">
            <label class="field-label" for="setGistToken">GitHub Personal Access Token（仅需勾选 gist 权限）</label>
            <input type="password" class="field-input" id="setGistToken" placeholder="ghp_xxxxxxxxxxxx（仅保存在你当前浏览器本地）" value="${esc(s.gistToken || '')}" />
          </div>
          <div class="field-group">
            <label class="field-label" for="setGistId">Gist ID（首次同步留空自动创建/自动查找）</label>
            <input class="field-input" id="setGistId" placeholder="自动生成，可留空" value="${esc(s.gistId || '')}" />
          </div>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
          <button class="btn btn-neon btn-sm" id="btnGistPush">推送到 GitHub 云端</button>
          <button class="btn btn-primary btn-sm" id="btnGistPull">从 GitHub 云端拉取合并</button>
          <span class="field-hint">使用你自己的私有 Gist 存储收藏、自建歌单与标签备注，零服务器实现手机与电脑实时同步。</span>
        </div>
      </section>
    </div>
  `;

  $('#btnSaveProxy')?.addEventListener('click', async () => {
    store.updateSettings({ proxyUrl: $('#setProxyUrl').value.trim() });
    await checkProxyHealth(false);
  });
  $('#btnResetProxy')?.addEventListener('click', async () => {
    store.updateSettings({ proxyUrl: '' });
    await checkProxyHealth(false);
  });
  $('#setQuality')?.addEventListener('change', (e) => {
    player.switchQuality(e.target.value);
    toast(`已切换默认音质为 ${e.target.value.toUpperCase()}`, 'success');
  });
  $('#setVisualizer')?.addEventListener('change', (e) => {
    store.updateSettings({ visualizer: e.target.checked });
  });
  $('#setLyricSizeRange')?.addEventListener('input', (e) => {
    store.updateSettings({ lyricSize: Number(e.target.value) });
    applyLyricAppearance();
    const lbl = e.target.previousElementSibling;
    if (lbl) lbl.textContent = `字号 ${Math.round(Number(e.target.value) * 100)}%`;
  });
  $('#btnSetDesktopLrc')?.addEventListener('click', async () => {
    await handleToggleDesktopLyrics();
    renderView();
  });
  $('#btnSetFloatLrc')?.addEventListener('click', () => {
    toggleInPageFloatingLyrics();
    renderView();
  });
  renderSwatchBars(root);
  $('#btnSetExport')?.addEventListener('click', exportBackupFile);
  $('#btnSetImport')?.addEventListener('click', () => $('#importJsonInput').click());

  $('#btnGistPush')?.addEventListener('click', async () => {
    store.updateSettings({
      gistToken: $('#setGistToken').value.trim(),
      gistId: $('#setGistId').value.trim(),
    });
    try {
      toast('正在同步到 GitHub Gist...', 'info');
      await store.pushToGitHubGist();
      toast('云端推送成功！手机端拉取即可同步歌单', 'success');
      renderView();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  $('#btnGistPull')?.addEventListener('click', async () => {
    store.updateSettings({
      gistToken: $('#setGistToken').value.trim(),
      gistId: $('#setGistId').value.trim(),
    });
    try {
      toast('正在从 GitHub Gist 拉取...', 'info');
      await store.pullFromGitHubGist();
      toast('云端歌单与收藏拉取合并成功！', 'success');
      renderView();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
}

// --- Modals (Download, Playlist, Metadata, Quark) ---
function openDownloadModal(song) {
  const minfo = song.minfo?.length
    ? song.minfo
    : [
        { format: 'flac', bitrate: '2000', size: '' },
        { format: 'mp3', bitrate: '320', size: '' },
        { format: 'mp3', bitrate: '128', size: '' },
      ];

  const html = `
    <div style="display:flex;align-items:center;gap:12px;margin-bottom:4px">
      <img src="${esc(normalizeCover(song.pic_url, false))}" onerror="this.src='${DEFAULT_COVER_SVG}'" style="width:52px;height:52px;border-radius:10px;object-fit:cover" alt="" />
      <div style="min-width:0">
        <div class="truncate" style="font-weight:700;font-size:15px">${esc(song.name)}</div>
        <div class="truncate" style="font-size:12.5px;color:var(--text-2)">${esc(song.artist || '未知歌手')}</div>
      </div>
    </div>
    ${minfo
      .map((m, idx) => {
        const isFlac = m.format === 'flac';
        const label = isFlac ? '无损母带音质 (FLAC)' : String(m.bitrate) === '320' ? '极高音质 (320K MP3)' : `标准音质 (${m.bitrate || 128}K MP3)`;
        return `
        <button class="download-option" data-dl-idx="${idx}">
          <div class="dl-left">
            <span class="dl-title">${label}</span>
            <span class="dl-sub">${esc(String(m.format || 'mp3').toUpperCase())} · ${esc(m.bitrate || '')}kbps ${m.size ? `· ${esc(m.size)}` : ''}</span>
          </div>
          <span class="q-badge ${isFlac ? 'q-sq' : 'q-hq'}">下载 ↓</span>
        </button>`;
      })
      .join('')}
    <button class="download-option" id="btnDlLrcModal">
      <div class="dl-left">
        <span class="dl-title">同步歌词文件 (LRC)</span>
        <span class="dl-sub">标准时间轴歌词 · 适配主流播放器</span>
      </div>
      <span class="q-badge q-local">LRC ↓</span>
    </button>
    <div id="dlDirectFallback" class="hidden deploy-tip-box"></div>
  `;

  openModal('无损音乐与歌词下载', html, (body) => {
    body.querySelectorAll('[data-dl-idx]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const opt = minfo[Number(btn.dataset.dlIdx)];
        const preferred = opt.format === 'flac' ? 'flac' : String(opt.bitrate) === '128' ? '128' : '320';
        btn.disabled = true;
        toast('正在解析高速下载地址...', 'info');
        try {
          const resolved = await resolvePlayUrl(song, preferred);
          const ext = resolved.format || opt.format || 'mp3';
          const filename = formatSongFilename(song, ext);

          if (canStreamDownloadViaProxy()) {
            const a = document.createElement('a');
            a.href = buildProxyDownloadUrl(resolved.url, filename);
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            toast(`已开始下载：${filename}`, 'success');
          } else {
            await copyText(filename.replace(/\.[^.]+$/, ''));
            const box = body.querySelector('#dlDirectFallback');
            box.classList.remove('hidden');
            box.innerHTML = `
              已复制标准文件名「<strong>${esc(filename)}</strong>」到剪贴板。<br/>
              <a href="${esc(resolved.url)}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm" style="margin-top:8px">点击直接保存音频文件</a>
            `;
            window.open(resolved.url, '_blank', 'noopener,noreferrer');
            toast('已打开直链并复制歌曲名', 'success');
          }
        } catch (err) {
          toast(`获取下载地址失败: ${err.message}`, 'error');
        } finally {
          btn.disabled = false;
        }
      });
    });

    body.querySelector('#btnDlLrcModal')?.addEventListener('click', async () => {
      toast('正在获取歌词文件...', 'info');
      const lrc = await resolveLyric(song);
      if (lrc) {
        downloadLrcFile(song, lrc);
        toast('已下载 LRC 歌词文件', 'success');
      } else {
        toast('该曲目暂无可用歌词', 'error');
      }
    });
  });
}

function openAddToPlaylistModal(songs) {
  const playlists = store.state.playlists;
  const html = `
    <div style="font-size:12.5px;color:var(--text-2)">将 <strong>${songs.length}</strong> 首歌曲添加到：</div>
    <div style="display:flex;gap:8px">
      <input class="field-input" id="inlineNewPlName" placeholder="或输入新歌单名称快速创建..." />
      <button class="btn btn-primary btn-sm" id="btnInlineCreatePl" style="height:40px">创建并加入</button>
    </div>
    <div style="display:flex;flex-direction:column;gap:8px;margin-top:4px">
      ${
        playlists.length
          ? playlists
              .map(
                (pl) => `
              <button class="download-option" data-pick-pl="${esc(pl.id)}">
                <div class="dl-left">
                  <span class="dl-title">${esc(pl.name)}</span>
                  <span class="dl-sub">${pl.songs.length} 首曲目</span>
                </div>
                <span class="tele-pill">加入 +</span>
              </button>`
              )
              .join('')
          : `<div style="text-align:center;padding:16px;color:var(--text-3);font-size:12.5px">还没有自建歌单，请在上方输入名称直接创建</div>`
      }
    </div>
  `;

  openModal('添加到歌单', html, (body) => {
    body.querySelector('#btnInlineCreatePl').addEventListener('click', () => {
      const name = body.querySelector('#inlineNewPlName').value.trim();
      if (!name) return toast('请输入歌单名称', 'info');
      const pl = store.createPlaylist(name);
      const n = store.addSongsToPlaylist(pl.id, songs);
      closeModal();
      toast(`已创建「${pl.name}」并加入 ${n} 首歌曲`, 'success');
    });
    body.querySelectorAll('[data-pick-pl]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pid = btn.dataset.pickPl;
        const n = store.addSongsToPlaylist(pid, songs);
        closeModal();
        toast(n > 0 ? `已加入 ${n} 首歌曲到歌单` : '所选歌曲已在该歌单中', n > 0 ? 'success' : 'info');
      });
    });
  });
}

function openCreatePlaylistModal(existing = null) {
  const html = `
    <div class="field-group">
      <label class="field-label" for="plNameInp">歌单名称</label>
      <input class="field-input" id="plNameInp" placeholder="例如：深夜代码 · 无损纯音" value="${esc(existing?.name || '')}" />
    </div>
    <div class="field-group">
      <label class="field-label" for="plDescInp">歌单简介（可选）</label>
      <textarea class="field-textarea" id="plDescInp" rows="3" placeholder="记录这个歌单的氛围或场景...">${esc(existing?.description || '')}</textarea>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="btn btn-ghost" id="btnCancelPl">取消</button>
      <button class="btn btn-primary" id="btnSavePl">${existing ? '保存修改' : '立即创建'}</button>
    </div>
  `;

  openModal(existing ? '编辑歌单' : '新建歌单', html, (body) => {
    const nameInp = body.querySelector('#plNameInp');
    setTimeout(() => nameInp.focus(), 50);
    body.querySelector('#btnCancelPl').addEventListener('click', closeModal);
    body.querySelector('#btnSavePl').addEventListener('click', () => {
      const name = nameInp.value.trim();
      const desc = body.querySelector('#plDescInp').value.trim();
      if (!name) return toast('请输入歌单名称', 'info');
      if (existing) {
        store.updatePlaylist(existing.id, { name, description: desc });
        toast('歌单信息已更新', 'success');
      } else {
        const pl = store.createPlaylist(name, desc);
        toast(`已创建歌单「${pl.name}」`, 'success');
        navigate('playlist', { playlistId: pl.id });
      }
      closeModal();
    });
  });
}

function openEditSongMetaModal(key) {
  const entry = store.state.library[key];
  if (!entry) return;
  const s = entry.song;
  const html = `
    <div class="field-group">
      <label class="field-label">歌曲名称</label>
      <input class="field-input" id="editName" value="${esc(s.name || '')}" />
    </div>
    <div class="field-group">
      <label class="field-label">歌手</label>
      <input class="field-input" id="editArtist" value="${esc(s.artist || '')}" />
    </div>
    <div class="field-group">
      <label class="field-label">专辑</label>
      <input class="field-input" id="editAlbum" value="${esc(s.album_name || '')}" />
    </div>
    <div class="field-group">
      <label class="field-label">自定义标签（用逗号或空格分隔）</label>
      <input class="field-input" id="editTags" placeholder="例如：开车 粤语 无损 深夜" value="${esc((entry.tags || []).join(', '))}" />
    </div>
    <div class="field-group">
      <label class="field-label">个人备注</label>
      <textarea class="field-textarea" id="editNote" rows="2" placeholder="写点听歌心情或备注...">${esc(entry.note || '')}</textarea>
    </div>
    <div style="display:flex;justify-content:flex-end;gap:8px">
      <button class="btn btn-ghost" id="btnCancelMeta">取消</button>
      <button class="btn btn-primary" id="btnSaveMeta">保存修改</button>
    </div>
  `;

  openModal('管理歌曲信息与标签', html, (body) => {
    body.querySelector('#btnCancelMeta').addEventListener('click', closeModal);
    body.querySelector('#btnSaveMeta').addEventListener('click', () => {
      const tagsRaw = body.querySelector('#editTags').value;
      const tags = tagsRaw.split(/[,，\s]+/).map((t) => t.trim()).filter(Boolean);
      store.updateSongMeta(key, {
        name: body.querySelector('#editName').value,
        artist: body.querySelector('#editArtist').value,
        album_name: body.querySelector('#editAlbum').value,
        tags,
        note: body.querySelector('#editNote').value,
      });
      closeModal();
      toast('已保存歌曲信息', 'success');
    });
  });
}

async function openQuarkShareModal(song) {
  openModal('夸克网盘资源', `<div class="loading-spinner"></div>`);
  const load = async (code = '') => {
    try {
      const data = await getQuarkShare(song, code);
      $('#modalBody').innerHTML = `
        <div class="deploy-tip-box">
          <strong>${esc(song.name)} - ${esc(song.artist || '')}</strong><br/>
          分享链接：<a href="${esc(data.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--cyan)">${esc(data.url)}</a>
          ${data.passcode ? `<br/>提取码：<code>${esc(data.passcode)}</code>` : ''}
        </div>
        <div style="display:flex;gap:8px;justify-content:flex-end">
          <a class="btn btn-primary" href="${esc(data.url)}" target="_blank" rel="noopener noreferrer">前往夸克网盘</a>
        </div>
      `;
    } catch (err) {
      if (err.codeRequired) {
        $('#modalBody').innerHTML = `
          <p style="margin:0;color:var(--text-2)">${esc(err.message || '需要输入验证码或口令')}</p>
          <input class="field-input" id="quarkCodeInp" placeholder="请输入口令" />
          <button class="btn btn-primary" id="btnQuarkSubmit">提交获取</button>
        `;
        $('#btnQuarkSubmit').addEventListener('click', () => load($('#quarkCodeInp').value.trim()));
      } else {
        $('#modalBody').innerHTML = `<p style="color:#fda4af">${esc(err.message)}</p>`;
      }
    }
  };
  load();
}

// --- Local File Import & JSON Backup ---
async function handleLocalFilesSelected(files) {
  const list = Array.from(files || []);
  if (!list.length) return;
  const lrcMap = new Map();
  const audioFiles = [];

  for (const f of list) {
    if (f.name.toLowerCase().endsWith('.lrc')) {
      const base = f.name.replace(/\.lrc$/i, '');
      lrcMap.set(base, await f.text());
    } else {
      audioFiles.push(f);
    }
  }

  let firstSong = null;
  for (const af of audioFiles) {
    const base = af.name.replace(/\.[^.]+$/, '');
    const song = store.addLocalAudioFile(af, lrcMap.get(base) || '');
    if (!firstSong) firstSong = song;
  }

  if (firstSong) {
    toast(`已导入 ${audioFiles.length} 首本地音频（支持同名 .lrc 歌词）`, 'success');
    player.playSong(firstSong);
    navigate('manager');
  } else if (lrcMap.size && player.currentSong) {
    const firstLrc = lrcMap.values().next().value;
    player.currentSong.localLrc = firstLrc;
    player.rawLrc = firstLrc;
    player._loadLyricsFor(player.currentSong, player._playToken);
    toast('已将 LRC 歌词加载到当前播放曲目', 'success');
  }
}

function exportBackupFile() {
  const data = store.exportDataObject();
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `aether-sound-backup-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('已导出个人曲库备份 JSON', 'success');
}

// --- Player & Lyrics UI Synchronization ---
function renderLyricsContainers() {
  const lines = player.lrcLines;
  const viewports = [$('#railLyricsViewport'), $('#immLyricsViewport')];

  const html = !player.currentSong
    ? `<div class="lyrics-empty"><p>播放音乐后将自动同步滚动歌词</p><span>点击任意歌词行可精准跳转进度</span></div>`
    : !lines.length
      ? `<div class="lyrics-empty"><p>${player.loading ? '正在解析同步歌词...' : '纯音乐或暂无同步歌词'}</p><span>可导入本地 .lrc 歌词文件或尝试其他音源</span></div>`
      : lines
          .map(
            (l, i) => `
            <div class="lyric-line ${i === player.activeLrcIndex ? 'active' : ''}" data-lrc-idx="${i}" data-time="${l.time}">
              <span>${esc(l.text)}</span>
              ${l.subtext ? `<span class="lyric-sub">${esc(l.subtext)}</span>` : ''}
            </div>`
          )
          .join('');

  for (const vp of viewports) {
    vp.innerHTML = html;
    vp.querySelectorAll('.lyric-line').forEach((el) => {
      el.addEventListener('click', () => {
        const t = Number(el.dataset.time);
        if (t >= 0) {
          player.seek(Math.max(0, t - player.lyricOffset));
          if (!player.isPlaying) player.play();
        }
      });
    });
  }
  scrollActiveLyrics(true);
  requestAnimationFrame(() => scrollActiveLyrics(true));
}

function scrollActiveLyrics(instant = false) {
  const idx = player.activeLrcIndex;
  const viewports = [$('#railLyricsViewport'), $('#immLyricsViewport')];
  for (const vp of viewports) {
    if (!vp) continue;
    vp.querySelectorAll('.lyric-line.active').forEach((el) => el.classList.remove('active'));
    if (idx < 0) continue;
    const activeEl = vp.querySelector(`.lyric-line[data-lrc-idx="${idx}"]`);
    if (activeEl) {
      activeEl.classList.add('active');
      const vpRect = vp.getBoundingClientRect();
      if (vpRect.height > 20) {
        const elRect = activeEl.getBoundingClientRect();
        const delta = elRect.top + elRect.height / 2 - (vpRect.top + vpRect.height * 0.48);
        const nextTop = Math.max(0, vp.scrollTop + delta);
        vp.scrollTo({ top: nextTop, behavior: instant ? 'auto' : 'smooth' });
      }
    }
  }

  const lineText = player.currentLyricText;
  $('#dockLiveLyric').textContent = lineText ? `♪ ${lineText}` : '';
  const immPreview = $('#immMiniLyricPreview');
  if (immPreview) {
    immPreview.textContent = lineText ? `♪ ${lineText}` : '左滑或轻点查看全屏歌词';
  }
  if (player.currentSong) {
    $('#miniLyric').textContent = lineText || `${player.currentSong.artist || '未知歌手'} · 同步歌词`;
  }
  updateFloatingLyricBar();
}

function openLyricStudioModal() {
  const s = store.state.settings;
  const pct = Math.round((s.lyricSize || 1) * 100);
  const sign = player.lyricOffset > 0 ? '+' : '';
  const offTxt = `${sign}${player.lyricOffset.toFixed(1)}s`;

  const html = `
    <div class="lrc-studio-section">
      <div class="lrc-studio-head">
        <span>歌词字号</span>
        <span class="time-mono" id="studioSizeVal">${pct}%</span>
      </div>
      <div class="lrc-studio-row">
        <button class="chip-btn tiny" id="studioSizeMinus">A-</button>
        <input type="range" id="studioSizeRange" min="0.75" max="1.65" step="0.05" value="${s.lyricSize || 1}" style="flex:1;accent-color:var(--cyan)" />
        <button class="chip-btn tiny" id="studioSizePlus">A+</button>
      </div>
    </div>

    <div class="lrc-studio-section">
      <div class="lrc-studio-head">
        <span>高亮配色</span>
        <span class="time-mono">实时预览</span>
      </div>
      <div class="lrc-studio-row">
        <div class="lyric-swatches" data-swatch-bar="studio"></div>
      </div>
    </div>

    <div class="lrc-studio-section">
      <div class="lrc-studio-head">
        <span>歌词时间微调</span>
        <span class="time-mono" id="studioOffsetVal">${offTxt}</span>
      </div>
      <div class="lrc-studio-row">
        <button class="btn btn-ghost btn-sm" id="studioOffMinus" style="flex:1">提前 0.5s</button>
        <button class="btn btn-ghost btn-sm" id="studioOffReset">重置</button>
        <button class="btn btn-ghost btn-sm" id="studioOffPlus" style="flex:1">延后 0.5s</button>
      </div>
    </div>

    <div class="lrc-studio-section">
      <div class="lrc-studio-head">
        <span>悬浮与导出</span>
      </div>
      <div class="lrc-studio-row">
        <button class="btn btn-primary btn-sm" id="studioDesktopLrc" style="flex:1">${desktopLyrics?.isOpen ? '关闭桌面词' : '桌面悬浮词'}</button>
        <button class="btn btn-ghost btn-sm" id="studioFloatLrc" style="flex:1">${s.floatingLyric ? '关闭页内词' : '页内悬浮词'}</button>
      </div>
      <div class="lrc-studio-row">
        <button class="btn btn-ghost btn-sm" id="studioCopyLrc" style="flex:1">复制纯文本</button>
        <button class="btn btn-ghost btn-sm" id="studioDownloadLrc" style="flex:1">下载 .LRC</button>
      </div>
    </div>
  `;

  openModal('歌词调节', html, (body) => {
    renderSwatchBars(body);
    const syncSizeUI = () => {
      const val = Number(store.state.settings.lyricSize || 1);
      body.querySelector('#studioSizeRange').value = val;
      body.querySelector('#studioSizeVal').textContent = `${Math.round(val * 100)}%`;
    };
    const syncOffUI = () => {
      const sg = player.lyricOffset > 0 ? '+' : '';
      body.querySelector('#studioOffsetVal').textContent = `${sg}${player.lyricOffset.toFixed(1)}s`;
    };

    body.querySelector('#studioSizeRange').addEventListener('input', (e) => {
      store.updateSettings({ lyricSize: Number(e.target.value) });
      applyLyricAppearance();
      syncSizeUI();
    });
    body.querySelector('#studioSizeMinus').addEventListener('click', () => {
      adjustLyricSize(-0.1);
      syncSizeUI();
    });
    body.querySelector('#studioSizePlus').addEventListener('click', () => {
      adjustLyricSize(0.1);
      syncSizeUI();
    });
    body.querySelector('#studioOffMinus').addEventListener('click', () => {
      player.adjustLyricOffset(-0.5);
      syncOffUI();
    });
    body.querySelector('#studioOffPlus').addEventListener('click', () => {
      player.adjustLyricOffset(0.5);
      syncOffUI();
    });
    body.querySelector('#studioOffReset').addEventListener('click', () => {
      player.resetLyricOffset();
      syncOffUI();
    });
    body.querySelector('#studioDesktopLrc').addEventListener('click', async () => {
      await handleToggleDesktopLyrics();
      closeModal();
    });
    body.querySelector('#studioFloatLrc').addEventListener('click', () => {
      toggleInPageFloatingLyrics();
      closeModal();
    });
    body.querySelector('#studioCopyLrc').addEventListener('click', async () => {
      if (!player.rawLrc) return toast('当前暂无可复制的歌词', 'info');
      await copyText(player.lrcLines.map((l) => l.text).join('\n'));
      toast('已复制纯文本歌词', 'success');
    });
    body.querySelector('#studioDownloadLrc').addEventListener('click', () => {
      if (!player.currentSong || !player.rawLrc) return toast('当前暂无可下载的歌词', 'info');
      downloadLrcFile(player.currentSong, player.rawLrc);
      toast('已下载 LRC 歌词文件', 'success');
    });
  });
}

// --- Lyric Appearance (Color & Font Size) + Desktop / Floating Lyrics ---
function applyLyricAppearance() {
  const color = store.state.settings.lyricColor || '#00f0ff';
  const scale = Math.max(0.75, Math.min(1.65, Number(store.state.settings.lyricSize || 1)));
  const root = document.documentElement;
  root.style.setProperty('--lyric-color', color);
  root.style.setProperty('--lyric-glow', hexToRgba(color, 0.68));
  root.style.setProperty('--lyric-tint', hexToRgba(color, 0.13));
  root.style.setProperty('--lyric-scale', String(scale));

  const pct = `${Math.round(scale * 100)}%`;
  const studioVal = $('#studioSizeVal');
  if (studioVal) studioVal.textContent = pct;

  $$('.color-swatch').forEach((sw) => {
    sw.classList.toggle('active', sw.dataset.hex?.toLowerCase() === color.toLowerCase());
  });
  $$('.custom-lrc-color-input').forEach((inp) => {
    inp.value = color;
  });
}

function adjustLyricSize(delta) {
  const cur = Number(store.state.settings.lyricSize || 1);
  const next = Math.max(0.75, Math.min(1.65, Math.round((cur + delta) * 100) / 100));
  store.updateSettings({ lyricSize: next });
  applyLyricAppearance();
}

function cycleLyricColor() {
  const cur = store.state.settings.lyricColor || '#00f0ff';
  const idx = LYRIC_COLOR_PRESETS.findIndex((p) => p.hex.toLowerCase() === cur.toLowerCase());
  const next = LYRIC_COLOR_PRESETS[(idx + 1) % LYRIC_COLOR_PRESETS.length];
  store.updateSettings({ lyricColor: next.hex });
  applyLyricAppearance();
  toast(`歌词颜色：${next.name}`, 'info');
}

function renderSwatchBars(scope = document) {
  const cur = (store.state.settings.lyricColor || '#00f0ff').toLowerCase();
  scope.querySelectorAll('[data-swatch-bar]').forEach((bar) => {
    bar.innerHTML =
      LYRIC_COLOR_PRESETS.map(
        (p) =>
          `<button type="button" class="color-swatch ${p.hex.toLowerCase() === cur ? 'active' : ''}" data-hex="${p.hex}" title="${p.name}" style="background:${p.hex};color:${p.hex}"></button>`
      ).join('') +
      `<label class="color-picker-wrap" title="自定义歌词颜色"><input type="color" class="custom-lrc-color-input" value="${cur}" aria-label="自定义歌词颜色" /></label>`;

    bar.querySelectorAll('.color-swatch').forEach((btn) => {
      btn.addEventListener('click', () => {
        store.updateSettings({ lyricColor: btn.dataset.hex });
        applyLyricAppearance();
      });
    });
    bar.querySelector('.custom-lrc-color-input')?.addEventListener('input', (e) => {
      store.updateSettings({ lyricColor: e.target.value });
      applyLyricAppearance();
    });
  });
}

function updateFloatingLyricBar() {
  const bar = $('#floatingLyricBar');
  if (!bar) return;
  const visible = Boolean(store.state.settings.floatingLyric);
  bar.classList.toggle('hidden', !visible);
  if (!visible) return;

  const song = player.currentSong;
  const idx = player.activeLrcIndex;
  const lines = player.lrcLines || [];
  const cur = idx >= 0 && lines[idx] ? lines[idx] : null;
  const next = idx >= 0 && lines[idx + 1] ? lines[idx + 1] : !cur && lines[0] ? lines[0] : null;

  $('#floatLrcSong').textContent = song ? `${song.name}${song.artist ? ` - ${song.artist}` : ''}` : '随我听 · 悬浮歌词';
  $('#floatLrcMain').textContent = cur ? cur.text : song ? `${song.name} - ${song.artist || '随我听'}` : '随我听 · 无损音乐空间';
  $('#floatLrcSub').textContent = cur?.subtext || next?.text || '拖动顶部可任意移动位置';
  $('#btnFloatPlay').textContent = player.isPlaying ? '⏸' : '▶';
}

function toggleInPageFloatingLyrics(forceVal = null) {
  const next = forceVal === null ? !store.state.settings.floatingLyric : Boolean(forceVal);
  store.updateSettings({ floatingLyric: next });
  updateFloatingLyricBar();
  updateDesktopLyricButtons();
  toast(next ? '已开启悬浮歌词条（可自由拖动位置）' : '已关闭悬浮歌词条', 'info');
}

function updateDesktopLyricButtons() {
  const active = Boolean(desktopLyrics?.isOpen || store.state.settings.floatingLyric);
  [$('#btnDockDesktopLrc'), $('#btnRailDesktopLrc'), $('#btnMobileFloatLrc')].forEach((b) => {
    b?.classList.toggle('active-toggle', active);
    b?.classList.toggle('active', active);
  });
}

async function handleToggleDesktopLyrics() {
  if (!desktopLyrics) return;
  const res = await desktopLyrics.toggle();
  if (res.mode === 'doc-pip') {
    toast('已开启桌面置顶悬浮歌词窗口（切换其他软件也能看）', 'success');
  } else if (res.mode === 'video-pip') {
    toast('已开启系统画中画桌面歌词窗口', 'success');
  } else if (res.mode === 'closed') {
    toast('已关闭桌面歌词窗口', 'info');
  } else {
    // Browser doesn't support desktop PiP -> toggle sleek in-page draggable floating lyric bar
    toggleInPageFloatingLyrics();
  }
  updateDesktopLyricButtons();
}

function initFloatingLyricDrag() {
  const bar = $('#floatingLyricBar');
  const handle = $('#floatLrcDragHandle');
  if (!bar || !handle) return;

  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;

  handle.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    dragging = true;
    const rect = bar.getBoundingClientRect();
    offsetX = e.clientX - rect.left;
    offsetY = e.clientY - rect.top;
    bar.style.left = `${rect.left}px`;
    bar.style.top = `${rect.top}px`;
    bar.style.bottom = 'auto';
    bar.style.transform = 'none';
    handle.setPointerCapture(e.pointerId);
  });

  handle.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const x = Math.max(8, Math.min(window.innerWidth - bar.offsetWidth - 8, e.clientX - offsetX));
    const y = Math.max(8, Math.min(window.innerHeight - bar.offsetHeight - 8, e.clientY - offsetY));
    bar.style.left = `${x}px`;
    bar.style.top = `${y}px`;
  });

  handle.addEventListener('pointerup', () => {
    dragging = false;
  });
}

function installMobileZoomLock() {
  // Block iOS Safari pinch gestures
  ['gesturestart', 'gesturechange', 'gestureend'].forEach((evt) => {
    document.addEventListener(evt, (e) => e.preventDefault(), { passive: false });
  });
  // Block multi-touch pinch zoom
  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches && e.touches.length > 1) e.preventDefault();
    },
    { passive: false }
  );
  // Block rapid double-tap zoom on non-interactive/non-input areas
  let lastTouchEnd = 0;
  document.addEventListener(
    'touchend',
    (e) => {
      if (e.target?.closest('button, a, input, textarea, select, [data-action]')) return;
      const now = Date.now();
      if (now - lastTouchEnd <= 300) {
        e.preventDefault();
      }
      lastTouchEnd = now;
    },
    { passive: false }
  );
}

function updatePlayerTrackUI() {
  const song = player.currentSong;
  const coverHi = song ? normalizeCover(song.pic_url, true) : DEFAULT_COVER_SVG;
  const coverLo = song ? normalizeCover(song.pic_url, false) : DEFAULT_COVER_SVG;
  const setImg = (el, src) => {
    el.onerror = () => {
      el.onerror = () => {
        el.src = DEFAULT_COVER_SVG;
      };
      el.src = fallbackCover(src);
    };
    el.src = src;
  };

  setImg($('#dockCover'), coverLo);
  setImg($('#miniCover'), coverLo);
  setImg($('#railCover'), coverHi);
  setImg($('#immCover'), coverHi);
  $('#immersiveBackdrop').style.backgroundImage = song && coverHi.startsWith('http') ? `url("${coverHi}")` : 'none';

  const title = song?.name || '随我听 · 未选择曲目';
  const artist = song?.artist || '随我听 HI-RES';
  $('#dockTitle').textContent = title;
  $('#dockArtist').textContent = artist;
  $('#miniTitle').textContent = song ? song.name : '随我听 · 无损音乐';
  $('#railTitle').textContent = song ? song.name : '随我听 · 等待播放';
  $('#railArtist').textContent = song ? artist : '选择分类或搜索歌曲开始畅听';
  $('#immTitle').textContent = song ? song.name : '等待播放';
  $('#immArtist').textContent = artist;
  $('#immHeaderTitle').textContent = song ? `${song.name} - ${artist}` : '随我听';
  $('#immAlbumPill').textContent = song?.album_name || '无损声场';

  const meta = player.currentMeta;
  const qText = song?.localUrl
    ? (meta?.format || 'LOCAL').toUpperCase()
    : meta?.format === 'flac'
      ? 'FLAC'
      : `${meta?.bitrate || store.state.settings.quality || '320'}K`;
  $('#dockQualityBtn').textContent = qText;
  $('#immQualityBtn').textContent = qText;
  $('#railQualityPill').textContent = meta?.format === 'flac' ? `FLAC · ${meta.bitrate || 2000}KBPS` : `${qText} AUDIO`;
  $('#railSourcePill').textContent = getSourceLabel(song);
  updateFloatingLyricBar();

  updateLikeButtons();
  updateOffsetLabels();
  // Highlight playing row in current view without losing scroll
  const activeKey = song ? getSongKey(song) : '';
  $$('.track-row').forEach((row) => {
    row.classList.toggle('playing', row.dataset.key === activeKey);
  });
}

function updateLikeButtons() {
  const liked = player.currentSong ? store.isFavorite(player.currentSong) : false;
  [$('#btnDockLike'), $('#btnImmLike')].forEach((btn) => {
    btn.classList.toggle('liked', liked);
    btn.innerHTML = liked ? ICONS.heartFill : ICONS.heart;
  });
}

function updatePlayerStateUI() {
  const playing = player.isPlaying;
  const playIcon = playing ? ICONS.pause : ICONS.play;
  [$('#btnDockPlay'), $('#btnImmPlay'), $('#btnMiniPlay')].forEach((btn) => {
    btn.innerHTML = playIcon;
    btn.classList.toggle('loading', player.loading);
  });
  $('#railDisc').classList.toggle('spinning', playing);
  $('#immDisc').classList.toggle('spinning', playing);
  $('#miniCoverRing')?.classList.toggle('spinning', playing);

  // Play mode icon
  const mode = store.state.settings.playMode || 'list';
  const modeIcon = mode === 'one' ? ICONS.repeatOne : mode === 'shuffle' ? ICONS.shuffle : ICONS.repeat;
  const modeLabel = mode === 'one' ? '单曲循环' : mode === 'shuffle' ? '随机播放' : '列表循环';
  [$('#btnDockMode'), $('#btnImmMode')].forEach((btn) => {
    btn.innerHTML = modeIcon;
    btn.title = modeLabel;
  });

  // Volume icon
  $('#btnDockMute').innerHTML = player.audio.muted || player.audio.volume === 0 ? ICONS.volumeMute : ICONS.volume;
  $('#dockVolume').value = player.audio.muted ? 0 : player.audio.volume;
}

function updateTimeUI() {
  const cur = player.currentTime;
  const dur = player.duration;
  const pct = dur > 0 ? Math.min(100, (cur / dur) * 100) : 0;

  $('#dockProgressFill').style.width = `${pct}%`;
  $('#dockProgressThumb').style.left = `${pct}%`;
  $('#miniProgressFill').style.width = `${pct}%`;
  $('#immSeekFill').style.width = `${pct}%`;
  $('#immSeekThumb').style.left = `${pct}%`;

  const curStr = formatDuration(cur);
  const durStr = formatDuration(dur);
  $('#dockTime').textContent = `${curStr} / ${durStr}`;
  $('#immTimeCur').textContent = curStr;
  $('#immTimeDur').textContent = durStr;
}

function updateOffsetLabels() {
  const sign = player.lyricOffset > 0 ? '+' : '';
  const txt = `${sign}${player.lyricOffset.toFixed(1)}s`;
  const studioEl = $('#studioOffsetVal');
  if (studioEl) studioEl.textContent = txt;
}

function openImmersive(tab = null) {
  const stage = $('#immersiveStage');
  stage.classList.add('open');
  stage.setAttribute('aria-hidden', 'false');
  try {
    window.history.pushState({ immersive: true }, '');
  } catch {}
  if (tab) setImmersiveMobileTab(tab);
  setTimeout(() => scrollActiveLyrics(true), 80);
}

function closeImmersive() {
  const stage = $('#immersiveStage');
  stage.classList.remove('open');
  stage.setAttribute('aria-hidden', 'true');
}

function setImmersiveMobileTab(tab) {
  const body = $('#immersiveBody');
  const track = $('#immSwipeTrack');
  body.dataset.mobileTab = tab;
  if (track) {
    track.style.transition = '';
    track.style.transform = '';
  }
  $$('.immersive-mobile-switch .seg-btn').forEach((b) => b.classList.toggle('active', b.dataset.immTab === tab));
  if (tab === 'lyrics') {
    scrollActiveLyrics(true);
    setTimeout(() => scrollActiveLyrics(true), 120);
    setTimeout(() => scrollActiveLyrics(true), 340);
  }
}

function bindSeekBar(el) {
  const seekFromEvent = (clientX) => {
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    if (player.duration > 0) player.seek(ratio * player.duration);
  };
  let dragging = false;
  el.addEventListener('pointerdown', (e) => {
    dragging = true;
    el.setPointerCapture(e.pointerId);
    seekFromEvent(e.clientX);
  });
  el.addEventListener('pointermove', (e) => {
    if (dragging) seekFromEvent(e.clientX);
  });
  el.addEventListener('pointerup', () => {
    dragging = false;
  });
}

function cycleQualityQuick() {
  const order = ['320', 'flac', '128'];
  const cur = store.state.settings.quality || '320';
  const next = order[(order.indexOf(cur) + 1) % order.length];
  player.switchQuality(next);
  toast(`切换播放音质：${next === 'flac' ? 'FLAC 无损' : `${next}K MP3`}`, 'info');
}

// --- Bootstrap ---
function init() {
  hydrateStaticIcons();

  // Populate platform select
  const sel = $('#platformSelect');
  sel.innerHTML = PLATFORMS.map((p) => `<option value="${p.id}">${p.label}</option>`).join('');
  sel.value = store.state.settings.platform || 'auto';
  sel.addEventListener('change', () => {
    store.updateSettings({ platform: sel.value });
    if (ui.view === 'discover' && ui.searchType === 'search' && ui.searchQuery) {
      executeSearch(ui.searchQuery,{platform:sel.value,skipPush:true,skipHistory:true});
    }
  });

  // Initialize Desktop Lyrics Controller + Mobile Zoom Lock + Lyric Styling
  desktopLyrics = new DesktopLyricsController(player, store, updateDesktopLyricButtons);
  installMobileZoomLock();
  renderSwatchBars(document);
  applyLyricAppearance();
  initFloatingLyricDrag();

  // Back buttons & browser back gesture
  $('#btnMobileBack')?.addEventListener('click', goBack);
  $('#btnDesktopBack')?.addEventListener('click', goBack);
  window.addEventListener('popstate', () => {
    if ($('#immersiveStage').classList.contains('open')) {
      closeImmersive();
    } else if (!$('#modalBackdrop').classList.contains('hidden')) {
      closeModal();
    } else if (navStack.length > 0 || !isAtRootHome()) {
      goBack();
    }
  });

  // Lyric Studio & Desktop / Floating lyrics buttons
  [$('#btnImmLrcStudio'), $('#btnRailLrcStudio')].forEach((b) => b?.addEventListener('click', openLyricStudioModal));
  [$('#btnDockDesktopLrc'), $('#btnRailDesktopLrc')].forEach((b) =>
    b?.addEventListener('click', handleToggleDesktopLyrics)
  );
  $('#btnMobileFloatLrc')?.addEventListener('click', () => toggleInPageFloatingLyrics());
  $('#btnFloatPrev')?.addEventListener('click', () => player.prev());
  $('#btnFloatPlay')?.addEventListener('click', () => player.togglePlay());
  $('#btnFloatNext')?.addEventListener('click', () => player.next());
  $('#btnFloatSizeDown')?.addEventListener('click', () => adjustLyricSize(-0.1));
  $('#btnFloatSizeUp')?.addEventListener('click', () => adjustLyricSize(0.1));
  $('#btnFloatColor')?.addEventListener('click', cycleLyricColor);
  $('#btnFloatClose')?.addEventListener('click', () => toggleInPageFloatingLyrics(false));

  // Search form
  $('#searchForm').addEventListener('submit', (e) => {
    e.preventDefault();
    executeSearch($('#searchInput').value);
  });
  $('#searchInput').addEventListener('input', (e) => {
    $('#clearSearchBtn').classList.toggle('hidden', !e.target.value);
  });
  $('#clearSearchBtn').addEventListener('click', () => {
    $('#searchInput').value = '';
    $('#clearSearchBtn').classList.add('hidden');
    $('#searchInput').focus();
  });

  // Navigation clicks
  $$('.sidebar .nav-item[data-view]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'discover') goHome();
      else navigate(btn.dataset.view);
    });
  });
  $$('.mobile-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.view === 'discover' && ui.view === 'discover' && (ui.searchQuery || ui.activeCategory)) {
        goHome();
      } else {
        navigate(btn.dataset.view);
      }
    });
  });
  $('#desktopBrandHome')?.addEventListener('click', goHome);
  $('#mobileBrandHome')?.addEventListener('click', goHome);
  $('#proxyStatusBadge').addEventListener('click', (e) => {
    e.stopPropagation();
    navigate('settings');
  });
  $('#btnNewPlaylistSidebar').addEventListener('click', () => openCreatePlaylistModal());
  $('#btnImportLocalQuick').addEventListener('click', () => $('#localAudioInput').click());
  $('#btnMobileImport')?.addEventListener('click', () => $('#localAudioInput').click());
  $('#btnMobileQueue')?.addEventListener('click', () => navigate('queue'));
  $('#btnToggleLyricPanel').addEventListener('click', () => {
    $('#appShell').classList.toggle('lyrics-collapsed');
  });

  // File inputs
  $('#localAudioInput').addEventListener('change', (e) => {
    handleLocalFilesSelected(e.target.files);
    e.target.value = '';
  });
  $('#importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      store.importDataObject(parsed, true);
      toast('成功导入并合并歌单与收藏！', 'success');
    } catch (err) {
      toast(`导入失败：${err.message}`, 'error');
    }
    e.target.value = '';
  });

  // Player controls
  [$('#btnDockPlay'), $('#btnImmPlay'), $('#btnMiniPlay')].forEach((b) => b.addEventListener('click', () => player.togglePlay()));
  [$('#btnDockPrev'), $('#btnImmPrev'), $('#btnMiniPrev')].forEach((b) => b.addEventListener('click', () => player.prev()));
  [$('#btnDockNext'), $('#btnImmNext'), $('#btnMiniNext')].forEach((b) => b.addEventListener('click', () => player.next()));
  [$('#btnDockMode'), $('#btnImmMode')].forEach((b) =>
    b.addEventListener('click', () => {
      const m = player.cyclePlayMode();
      toast(m === 'one' ? '单曲循环' : m === 'shuffle' ? '随机播放' : '列表循环', 'info');
    })
  );
  [$('#btnDockLike'), $('#btnImmLike')].forEach((b) =>
    b.addEventListener('click', () => {
      if (!player.currentSong) return;
      const liked = store.toggleFavorite(player.currentSong);
      toast(liked ? '已添加到我喜欢的音乐' : '已取消收藏', liked ? 'success' : 'info');
    })
  );
  [$('#btnDockDownload'), $('#btnImmDownload')].forEach((b) =>
    b.addEventListener('click', () => {
      if (!player.currentSong) return toast('请先选择一首歌曲', 'info');
      if (player.currentSong.localUrl) return toast('本地导入的音频已在你的设备中', 'info');
      openDownloadModal(player.currentSong);
    })
  );
  [$('#btnDockAddPl'), $('#btnImmAddPl')].forEach((b) =>
    b.addEventListener('click', () => {
      if (!player.currentSong) return toast('请先选择一首歌曲', 'info');
      openAddToPlaylistModal([player.currentSong]);
    })
  );
  $('#btnDockQueue').addEventListener('click', () => navigate('queue'));
  $('#btnImmQueue').addEventListener('click', () => {
    closeImmersive();
    navigate('queue');
  });

  [$('#dockQualityBtn'), $('#immQualityBtn')].forEach((b) => b.addEventListener('click', cycleQualityQuick));
  [$('#btnRailSwitchSource'), $('#btnImmSwitchSource')].forEach((b) =>
    b?.addEventListener('click', () => player.switchSourceManually())
  );

  $('#btnDockMute').addEventListener('click', () => player.toggleMute());
  $('#dockVolume').addEventListener('input', (e) => player.setVolume(e.target.value));
  bindSeekBar($('#dockProgressWrap'));
  bindSeekBar($('#immSeekTrack'));

  // Immersive stage controls
  $('#dockCoverBtn').addEventListener('click', () => openImmersive());
  $('#btnDockFullscreen').addEventListener('click', () => openImmersive());
  $('#btnRailFullscreen').addEventListener('click', () => openImmersive());
  $('#miniTrackTap').addEventListener('click', () => openImmersive());
  $('#btnCloseImmersive').addEventListener('click', closeImmersive);
  $$('.immersive-mobile-switch .seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => setImmersiveMobileTab(btn.dataset.immTab));
  });
  $('#immDiscWrap').addEventListener('click', () => {
    if (window.innerWidth <= 820) setImmersiveMobileTab('lyrics');
  });
  $('#immMiniLyricPreview')?.addEventListener('click', () => setImmersiveMobileTab('lyrics'));

  // Mobile native touch gestures:
  // 1) Smooth horizontal finger-swipe between 歌曲 (disc) <-> 歌词 (lyrics)
  // 2) Vertical swipe-down on header/disc to dismiss Fullscreen Player Sheet
  (() => {
    const stage = $('#immersiveStage');
    const body = $('#immersiveBody');
    const track = $('#immSwipeTrack');
    const header = stage.querySelector('.immersive-header');
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let mode = null; // 'h' | 'v' | null
    let lastDx = 0;
    let lastDy = 0;
    let canDismissDown = false;

    const onStart = (e) => {
      if (window.innerWidth > 820 || !e.touches || e.touches.length !== 1) return;
      if (e.target.closest('.imm-seek-track') || e.target.closest('button')) return;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startTime = Date.now();
      mode = null;
      lastDx = 0;
      lastDy = 0;
      const inHeader = Boolean(header?.contains(e.target));
      const inDisc = body.dataset.mobileTab !== 'lyrics';
      canDismissDown = inHeader || inDisc;
    };

    const onMove = (e) => {
      if (window.innerWidth > 820 || !e.touches || e.touches.length !== 1) return;
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;

      if (!mode) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (Math.abs(dx) > Math.abs(dy) * 1.15 && body.contains(e.target)) {
          mode = 'h';
          if (track) track.style.transition = 'none';
        } else if (dy > 0 && canDismissDown) {
          mode = 'v';
          stage.style.transition = 'none';
        } else {
          mode = 'scroll';
          return;
        }
      }

      if (mode === 'h' && track) {
        lastDx = dx;
        const w = body.clientWidth || window.innerWidth;
        const isLyrics = body.dataset.mobileTab === 'lyrics';
        let offsetPx = (isLyrics ? -w : 0) + dx;
        // Soft rubber-band resistance at edges
        if (offsetPx > 0) offsetPx *= 0.28;
        if (offsetPx < -w) offsetPx = -w + (offsetPx + w) * 0.28;
        track.style.transform = `translate3d(${offsetPx}px, 0, 0)`;
      } else if (mode === 'v') {
        lastDy = Math.max(0, dy);
        stage.style.transform = `translateY(${lastDy}px)`;
      }
    };

    const onEnd = () => {
      if (mode === 'h' && track) {
        const w = body.clientWidth || window.innerWidth;
        const dt = Date.now() - startTime;
        const isLyrics = body.dataset.mobileTab === 'lyrics';
        const threshold = w * 0.18;
        const fastFlick = Math.abs(lastDx) > 36 && dt < 280;

        let targetTab = isLyrics ? 'lyrics' : 'disc';
        if (!isLyrics && (lastDx < -threshold || (fastFlick && lastDx < 0))) {
          targetTab = 'lyrics';
        } else if (isLyrics && (lastDx > threshold || (fastFlick && lastDx > 0))) {
          targetTab = 'disc';
        }
        setImmersiveMobileTab(targetTab);
      } else if (mode === 'v') {
        stage.style.transition = '';
        stage.style.transform = '';
        if (lastDy > 110) closeImmersive();
      }
      mode = null;
    };

    stage.addEventListener('touchstart', onStart, { passive: true });
    stage.addEventListener('touchmove', onMove, { passive: true });
    stage.addEventListener('touchend', onEnd);
    stage.addEventListener('touchcancel', onEnd);
  })();

  // Modal close
  $('#modalCloseBtn').addEventListener('click', closeModal);
  $('#modalBackdrop').addEventListener('click', (e) => {
    if (e.target === $('#modalBackdrop')) closeModal();
  });

  // Register Spectrum Visualizer canvases
  player.registerVisualizerCanvas($('#railSpectrum'));
  player.registerVisualizerCanvas($('#immSpectrum'));

  // Subscribe to player events
  player.addEventListener('track', updatePlayerTrackUI);
  player.addEventListener('state', updatePlayerStateUI);
  player.addEventListener('time', updateTimeUI);
  player.addEventListener('lyrics', renderLyricsContainers);
  player.addEventListener('lyric-line', () => scrollActiveLyrics(false));
  player.addEventListener('lyrics-offset', () => {
    updateOffsetLabels();
    scrollActiveLyrics(false);
  });
  player.addEventListener('error', (e) => toast(e.detail, 'error'));
  player.addEventListener('failover', (e) => toast(e.detail, 'info'));
  player.addEventListener('quark', (e) => openQuarkShareModal(e.detail));

  // Subscribe to store updates
  store.subscribe((state, event) => {
    renderSidebar();
    updateLikeButtons();
    updatePlayerStateUI();
    updateFloatingLyricBar();
    if (event === 'settings') applyLyricAppearance();
    if (['favorites', 'playlists', 'library', 'queue', 'import'].includes(event)) {
      renderView();
    }
  });

  // Desktop keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    const tag = document.activeElement?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (e.code === 'Space') {
      e.preventDefault();
      player.togglePlay();
    } else if (e.key === 'l' || e.key === 'L') {
      if ($('#immersiveStage').classList.contains('open')) closeImmersive();
      else openImmersive();
    } else if (e.key === 'Escape') {
      closeModal();
      closeImmersive();
    } else if (e.key === '/') {
      e.preventDefault();
      $('#searchInput').focus();
    } else if (e.key === 'ArrowRight' && (e.ctrlKey || e.metaKey)) {
      player.next();
    } else if (e.key === 'ArrowLeft' && (e.ctrlKey || e.metaKey)) {
      player.prev();
    } else if (e.key === 'ArrowRight') {
      player.seek(player.currentTime + 5);
    } else if (e.key === 'ArrowLeft') {
      player.seek(player.currentTime - 5);
    }
  });

  // Smooth infinite scroll auto-pagination for search results & curated playlists (throttled)
  (() => {
    const scroller = $('#viewScroll');

    scroller?.addEventListener(
      'scroll',
      () => {
        if (ui.view !== 'discover' || !ui.searchResults.length) return;
        const nearBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 260;
        if (!nearBottom) return;

        // Instant local expansion for 100–388 song curated channels (preserve exact scroll position!)
        if (ui.searchType === 'curated' && ui.searchResults.length > (ui.displayLimit || 50)) {
          const prevTop = scroller.scrollTop;
          ui.displayLimit = (ui.displayLimit || 50) + 50;
          renderView();
          scroller.scrollTop = prevTop;
          return;
        }

        if (!ui.searchHasMore || ui.searchLoading || ui.searchLoadingMore) return;
        if (!ui.searchStalled) fetchSearchPage(ui.searchPage + 1);
      },
      { passive: true }
    );
  })();

  // Initial render & health check
  renderSidebar();
  updatePlayerTrackUI();
  updatePlayerStateUI();
  updateBackButtons();
  updateFloatingLyricBar();
  updateDesktopLyricButtons();
  renderView();
  checkProxyHealth(true);
}

init();

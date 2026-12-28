// Aether Sound — Reactive Persistent Store + Song Manager + GitHub Gist Cloud Sync

import { getSongKey, setProxyUrl } from './api.js?v=20261228d';

const STORAGE_KEY = 'aether_sound_state_v1';
const GIST_FILENAME = 'aether-sound-library.json';

function defaultState() {
  return {
    favorites: [],
    playlists: [],
    library: {}, // keyed by songKey: { song, tags: [], note: '', playCount: 0, addedAt: number }
    history: [],
    searchHistory: ['陈奕迅', '林俊杰', '周深', '邓紫棋', '毛不易', '五月天'],
    queue: [],
    queueIndex: -1,
    settings: {
      proxyUrl: '',
      quality: '320', // 'flac' | '320' | '128'
      platform: 'auto',
      playMode: 'list', // 'list' | 'one' | 'shuffle'
      volume: 0.85,
      visualizer: true,
      lyricColor: '#00f0ff',
      lyricSize: 1.0,
      floatingLyric: false,
      gistToken: '',
      gistId: '',
      lastSyncAt: null,
    },
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    const base = defaultState();
    const mergedSettings = { ...base.settings, ...(parsed.settings || {}) };
    // Auto-upgrade legacy default 'kuwo' to smart aggregated 'auto' once
    if (!parsed._migratedAutoSource && mergedSettings.platform === 'kuwo') {
      mergedSettings.platform = 'auto';
    }
    return {
      ...base,
      ...parsed,
      _migratedAutoSource: true,
      settings: mergedSettings,
      library: parsed.library && typeof parsed.library === 'object' ? parsed.library : {},
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
      playlists: Array.isArray(parsed.playlists) ? parsed.playlists : [],
      history: Array.isArray(parsed.history) ? parsed.history : [],
      searchHistory: Array.isArray(parsed.searchHistory) ? parsed.searchHistory : base.searchHistory,
      queue: Array.isArray(parsed.queue) ? parsed.queue : [],
      queueIndex: Number.isInteger(parsed.queueIndex) ? parsed.queueIndex : -1,
    };
  } catch {
    return defaultState();
  }
}

class Store {
  constructor() {
    this.state = loadState();
    this.listeners = new Set();
    setProxyUrl(this.state.settings.proxyUrl);
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(event = 'change') {
    this.save();
    for (const fn of this.listeners) {
      try {
        fn(this.state, event);
      } catch (e) {
        console.error('[Store listener]', e);
      }
    }
  }

  save() {
    try {
      // Avoid persisting temporary blob URLs from local files across reloads
      const serializable = {
        ...this.state,
        queue: this.state.queue.filter((s) => !s.localUrl).slice(0, 200),
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(serializable));
    } catch (e) {
      console.warn('[Store save failed]', e);
    }
  }

  // --- Settings ---
  updateSettings(patch) {
    this.state.settings = { ...this.state.settings, ...patch };
    if ('proxyUrl' in patch) {
      setProxyUrl(this.state.settings.proxyUrl);
    }
    this.emit('settings');
  }

  // --- Library (Song Management) ---
  upsertLibrarySong(song, extra = {}) {
    const key = getSongKey(song);
    if (!key) return null;
    const prev = this.state.library[key];
    const cleanSong = { ...song };
    const entry = {
      key,
      song: { ...(prev?.song || {}), ...cleanSong },
      tags: Array.isArray(extra.tags) ? extra.tags : prev?.tags || [],
      note: typeof extra.note === 'string' ? extra.note : prev?.note || '',
      playCount: typeof extra.playCount === 'number' ? extra.playCount : prev?.playCount || 0,
      addedAt: prev?.addedAt || Date.now(),
      updatedAt: Date.now(),
    };
    this.state.library[key] = entry;
    return entry;
  }

  getLibraryList() {
    return Object.values(this.state.library);
  }

  updateSongMeta(key, { name, artist, album_name, tags, note }) {
    const entry = this.state.library[key];
    if (!entry) return;
    if (name) entry.song.name = name.trim();
    if (typeof artist === 'string') entry.song.artist = artist.trim();
    if (typeof album_name === 'string') entry.song.album_name = album_name.trim();
    if (Array.isArray(tags)) entry.tags = tags.map((t) => t.trim()).filter(Boolean);
    if (typeof note === 'string') entry.note = note.trim();
    entry.updatedAt = Date.now();

    // Sync updated display metadata into favorites & playlists
    const syncSong = (list) =>
      list.map((s) => (getSongKey(s) === key ? { ...s, name: entry.song.name, artist: entry.song.artist, album_name: entry.song.album_name } : s));
    this.state.favorites = syncSong(this.state.favorites);
    this.state.playlists = this.state.playlists.map((pl) => ({ ...pl, songs: syncSong(pl.songs) }));
    this.state.queue = syncSong(this.state.queue);
    this.emit('library');
  }

  deleteLibrarySongs(keys) {
    const set = new Set(keys);
    for (const k of set) {
      delete this.state.library[k];
    }
    this.state.favorites = this.state.favorites.filter((s) => !set.has(getSongKey(s)));
    this.state.playlists = this.state.playlists.map((pl) => ({
      ...pl,
      songs: pl.songs.filter((s) => !set.has(getSongKey(s))),
    }));
    this.state.history = this.state.history.filter((s) => !set.has(getSongKey(s)));
    this.emit('library');
  }

  addLocalAudioFile(file, lrcText = '') {
    const url = URL.createObjectURL(file);
    const rawName = file.name.replace(/\.[^.]+$/, '');
    const ext = (file.name.split('.').pop() || 'mp3').toLowerCase();
    const parts = rawName.split(/\s*-\s*/);
    const name = parts.length >= 2 ? parts[0].trim() : rawName;
    const artist = parts.length >= 2 ? parts.slice(1).join(' - ').trim() : '本地音乐';
    const sizeMb = `${(file.size / (1024 * 1024)).toFixed(2)}Mb`;

    const song = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name,
      artist,
      album_name: '本地导入',
      platform: 'local',
      localUrl: url,
      localFormat: ext,
      localSize: sizeMb,
      localLrc: lrcText,
      pic_url: '',
      duration: 0,
      hasSQ: ext === 'flac' || ext === 'wav',
      hasHQ: true,
      minfo: [{ format: ext, bitrate: ext === 'flac' ? '2000' : '320', size: sizeMb }],
    };
    this.upsertLibrarySong(song, { tags: ['本地'] });
    this.emit('library');
    return song;
  }

  // --- Favorites ---
  isFavorite(song) {
    const key = typeof song === 'string' ? song : getSongKey(song);
    return this.state.favorites.some((s) => getSongKey(s) === key);
  }

  toggleFavorite(song) {
    const key = getSongKey(song);
    const idx = this.state.favorites.findIndex((s) => getSongKey(s) === key);
    let liked = false;
    if (idx >= 0) {
      this.state.favorites.splice(idx, 1);
      liked = false;
    } else {
      this.state.favorites.unshift(song);
      this.upsertLibrarySong(song);
      liked = true;
    }
    this.emit('favorites');
    return liked;
  }

  // --- Playlists ---
  createPlaylist(name, description = '') {
    const pl = {
      id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: String(name || '新建歌单').trim(),
      description: String(description || '').trim(),
      createdAt: Date.now(),
      updatedAt: Date.now(),
      songs: [],
    };
    this.state.playlists.unshift(pl);
    this.emit('playlists');
    return pl;
  }

  updatePlaylist(id, { name, description }) {
    const pl = this.state.playlists.find((p) => p.id === id);
    if (!pl) return;
    if (name) pl.name = name.trim();
    if (typeof description === 'string') pl.description = description.trim();
    pl.updatedAt = Date.now();
    this.emit('playlists');
  }

  deletePlaylist(id) {
    this.state.playlists = this.state.playlists.filter((p) => p.id !== id);
    this.emit('playlists');
  }

  addSongsToPlaylist(playlistId, songs) {
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (!pl) return 0;
    const existing = new Set(pl.songs.map((s) => getSongKey(s)));
    let added = 0;
    for (const song of songs) {
      const k = getSongKey(song);
      if (!existing.has(k)) {
        pl.songs.push(song);
        existing.add(k);
        this.upsertLibrarySong(song);
        added++;
      }
    }
    if (added > 0) {
      pl.updatedAt = Date.now();
      this.emit('playlists');
    }
    return added;
  }

  removeSongsFromPlaylist(playlistId, songKeys) {
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    const set = new Set(songKeys);
    pl.songs = pl.songs.filter((s) => !set.has(getSongKey(s)));
    pl.updatedAt = Date.now();
    this.emit('playlists');
  }

  moveSongInPlaylist(playlistId, fromIndex, toIndex) {
    const pl = this.state.playlists.find((p) => p.id === playlistId);
    if (!pl) return;
    if (toIndex < 0 || toIndex >= pl.songs.length) return;
    const [item] = pl.songs.splice(fromIndex, 1);
    pl.songs.splice(toIndex, 0, item);
    pl.updatedAt = Date.now();
    this.emit('playlists');
  }

  // --- History & Search History ---
  recordPlay(song) {
    const key = getSongKey(song);
    const entry = this.upsertLibrarySong(song);
    if (entry) entry.playCount = (entry.playCount || 0) + 1;

    this.state.history = [song, ...this.state.history.filter((s) => getSongKey(s) !== key)].slice(0, 60);
    this.emit('history');
  }

  addSearchHistory(term) {
    const clean = String(term || '').trim();
    if (!clean) return;
    this.state.searchHistory = [clean, ...this.state.searchHistory.filter((t) => t !== clean)].slice(0, 14);
    this.emit('searchHistory');
  }

  clearSearchHistory() {
    this.state.searchHistory = [];
    this.emit('searchHistory');
  }

  // --- Queue ---
  setQueue(songs, startIndex = 0) {
    this.state.queue = [...songs];
    this.state.queueIndex = Math.max(0, Math.min(startIndex, songs.length - 1));
    this.emit('queue');
  }

  enqueueNext(song) {
    const key = getSongKey(song);
    const cur = this.state.queue[this.state.queueIndex];
    if (cur && getSongKey(cur) === key) return;
    const existingIdx = this.state.queue.findIndex((s) => getSongKey(s) === key);
    if (existingIdx >= 0) {
      this.state.queue.splice(existingIdx, 1);
      if (existingIdx < this.state.queueIndex) this.state.queueIndex--;
    }
    const insertAt = Math.max(0, this.state.queueIndex + 1);
    this.state.queue.splice(insertAt, 0, song);
    this.emit('queue');
  }

  removeFromQueue(index) {
    if (index < 0 || index >= this.state.queue.length) return;
    this.state.queue.splice(index, 1);
    if (index < this.state.queueIndex) this.state.queueIndex--;
    else if (index === this.state.queueIndex) {
      this.state.queueIndex = Math.min(this.state.queueIndex, this.state.queue.length - 1);
    }
    this.emit('queue');
  }

  clearQueue() {
    this.state.queue = [];
    this.state.queueIndex = -1;
    this.emit('queue');
  }

  // --- Backup & GitHub Gist Cloud Sync ---
  exportDataObject() {
    // Strip temporary local blob URLs
    const cleanLib = {};
    for (const [k, v] of Object.entries(this.state.library)) {
      if (!v.song?.localUrl) cleanLib[k] = v;
    }
    return {
      schema: 'aether-sound-v1',
      exportedAt: new Date().toISOString(),
      favorites: this.state.favorites.filter((s) => !s.localUrl),
      playlists: this.state.playlists.map((pl) => ({
        ...pl,
        songs: pl.songs.filter((s) => !s.localUrl),
      })),
      library: cleanLib,
      history: this.state.history.filter((s) => !s.localUrl).slice(0, 40),
    };
  }

  importDataObject(data, merge = true) {
    if (!data || typeof data !== 'object') throw new Error('无效的备份文件格式');
    if (merge) {
      const favKeys = new Set(this.state.favorites.map((s) => getSongKey(s)));
      for (const s of data.favorites || []) {
        const k = getSongKey(s);
        if (!favKeys.has(k)) {
          this.state.favorites.push(s);
          favKeys.add(k);
        }
      }
      const plMap = new Map(this.state.playlists.map((p) => [p.id, p]));
      for (const pl of data.playlists || []) {
        if (plMap.has(pl.id)) {
          const cur = plMap.get(pl.id);
          const keys = new Set(cur.songs.map((s) => getSongKey(s)));
          for (const s of pl.songs || []) {
            if (!keys.has(getSongKey(s))) cur.songs.push(s);
          }
        } else {
          this.state.playlists.push(pl);
        }
      }
      this.state.library = { ...(data.library || {}), ...this.state.library };
    } else {
      this.state.favorites = data.favorites || [];
      this.state.playlists = data.playlists || [];
      this.state.library = data.library || {};
      if (Array.isArray(data.history)) this.state.history = data.history;
    }
    this.emit('import');
  }

  async pushToGitHubGist() {
    const token = (this.state.settings.gistToken || '').trim();
    if (!token) throw new Error('请先填写 GitHub Personal Access Token（需勾选 gist 权限）');
    const content = JSON.stringify(this.exportDataObject(), null, 2);
    let gistId = (this.state.settings.gistId || '').trim();

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
    };

    const payload = {
      description: '随我听 (SuiWoTing) 个人无损曲库云同步',
      public: false,
      files: { [GIST_FILENAME]: { content } },
    };

    const url = gistId ? `https://api.github.com/gists/${encodeURIComponent(gistId)}` : 'https://api.github.com/gists';
    const method = gistId ? 'PATCH' : 'POST';
    const res = await fetch(url, { method, headers, body: JSON.stringify(payload) });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || `GitHub API 错误 (${res.status})`);
    }
    const created = await res.json();
    this.updateSettings({ gistId: created.id, lastSyncAt: new Date().toISOString() });
    return created;
  }

  async pullFromGitHubGist() {
    const token = (this.state.settings.gistToken || '').trim();
    let gistId = (this.state.settings.gistId || '').trim();
    if (!token) throw new Error('请先填写 GitHub Personal Access Token');

    const headers = {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
    };

    // Auto-discover existing Aether Sound gist if gistId is blank
    if (!gistId) {
      const listRes = await fetch('https://api.github.com/gists?per_page=30', { headers });
      if (!listRes.ok) throw new Error(`获取 Gist 列表失败 (${listRes.status})`);
      const gists = await listRes.json();
      const found = gists.find((g) => g.files && g.files[GIST_FILENAME]);
      if (!found) throw new Error('未在你的 GitHub 账号下找到已同步的歌单 Gist，请先在另一台设备点击“推送到云端”');
      gistId = found.id;
    }

    const res = await fetch(`https://api.github.com/gists/${encodeURIComponent(gistId)}`, { headers });
    if (!res.ok) throw new Error(`拉取 Gist 失败 (${res.status})`);
    const gist = await res.json();
    const file = gist.files?.[GIST_FILENAME];
    if (!file) throw new Error('该 Gist 中不包含歌单备份文件');

    let rawContent = file.content;
    if (file.truncated && file.raw_url) {
      rawContent = await fetch(file.raw_url).then((r) => r.text());
    }
    const parsed = JSON.parse(rawContent);
    this.importDataObject(parsed, true);
    this.updateSettings({ gistId, lastSyncAt: new Date().toISOString() });
    return parsed;
  }
}

export const store = new Store();

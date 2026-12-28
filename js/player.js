// Aether Sound — Audio Engine, Media Session & Cyber Spectrum Visualizer

import { findPlayableFailover, getSongKey, getSourceLabel, normalizeCover, resolveLyric, resolvePlayUrl, resolveSongCover } from './api.js?v=20261228b';
import { findActiveLyricIndex, parseLrc } from './lyrics.js?v=20261228b';
import { store } from './store.js?v=20261228b';

export class AudioEngine extends EventTarget {
  constructor() {
    super();
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.volume = store.state.settings.volume ?? 0.85;

    this.currentSong = null;
    this.currentMeta = null; // { url, format, bitrate, size }
    this.rawLrc = '';
    this.lrcLines = [];
    this.activeLrcIndex = -1;
    this.lyricOffset = 0;
    this.loading = false;
    this._playToken = 0;
    this._triedSources = new Set();
    this._failoverAttempts = 0;
    this._activePlaybackSong = null;
    this._rootSong = null;
    this._expectedDuration = 0;
    this._fallbackClip = null;
    this._playingFallbackClip = false;
    this._resolvingFailover = false;

    // Visualizer state
    this._canvases = new Set();
    this._rafId = null;
    this._bars = new Float32Array(48);
    this._peaks = new Float32Array(48);
    this._phase = 0;

    this._bindAudioEvents();
    this._setupMediaSession();
    this._startVisualizerLoop();
  }

  _bindAudioEvents() {
    const a = this.audio;

    a.addEventListener('play', () => this.dispatchEvent(new Event('state')));
    a.addEventListener('pause', () => this.dispatchEvent(new Event('state')));
    a.addEventListener('waiting', () => {
      this.loading = true;
      this.dispatchEvent(new Event('state'));
    });
    a.addEventListener('canplay', () => {
      this.loading = false;
      this.dispatchEvent(new Event('state'));
    });
    a.addEventListener('loadedmetadata', () => {
      const actualDur = a.duration;
      if (
        this.currentSong &&
        !this.currentSong.localUrl &&
        !this._playingFallbackClip &&
        Number.isFinite(actualDur) &&
        actualDur > 0
      ) {
        const expected = this._expectedDuration || 0;
        const isShortTrial =
          (expected > 60 && actualDur < Math.min(60, expected * 0.45)) ||
          (expected === 0 && actualDur <= 33);

        if (isShortTrial && this._failoverAttempts < 5) {
          if (!this._fallbackClip || actualDur > this._fallbackClip.duration) {
            this._fallbackClip = {
              url: a.src,
              song: this.currentSong,
              meta: this.currentMeta,
              duration: actualDur,
            };
          }
          a.pause();
          this._attemptFailover(
            this._playToken,
            `检测到试听片段（仅 ${Math.round(actualDur)} 秒）`,
            { skipSameSourceDowngrade: true }
          );
          return;
        }
      }

      if (this.currentSong && (!this.currentSong.duration || this.currentSong.duration <= 0) && Number.isFinite(actualDur)) {
        this.currentSong.duration = Math.floor(actualDur);
      }
      this.dispatchEvent(new Event('time'));
    });
    a.addEventListener('timeupdate', () => {
      this._syncLyricIndex();
      this.dispatchEvent(new Event('time'));
    });
    a.addEventListener('ended', () => {
      const mode = store.state.settings.playMode;
      if (mode === 'one') {
        a.currentTime = 0;
        a.play().catch(() => {});
      } else {
        this.next(true);
      }
    });
    a.addEventListener('error', async () => {
      if (!a.error || this._starting === this._playToken) return;
      if (!this.currentSong || this.currentSong.localUrl) {
        this.loading = false;
        this.dispatchEvent(new CustomEvent('error', { detail: '本地音频格式不受当前浏览器支持' }));
        return;
      }
      await this._attemptFailover(this._playToken, '音频加载失败');
    });
  }

  _setupMediaSession() {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    const safeHandler = (action, fn) => {
      try {
        ms.setActionHandler(action, fn);
      } catch {}
    };
    safeHandler('play', () => this.play());
    safeHandler('pause', () => this.pause());
    safeHandler('previoustrack', () => this.prev());
    safeHandler('nexttrack', () => this.next());
    safeHandler('seekto', (details) => {
      if (details.seekTime != null) this.seek(details.seekTime);
    });
  }

  _updateMediaSessionMetadata(song) {
    if (!('mediaSession' in navigator) || !song) return;
    try {
      const cover = normalizeCover(song.pic_url, true);
      navigator.mediaSession.metadata = new MediaMetadata({
        title: song.name || '未知歌曲',
        artist: song.artist || '未知歌手',
        album: song.album_name || 'Aether Sound',
        artwork: cover.startsWith('http')
          ? [
              { src: cover, sizes: '512x512', type: 'image/jpeg' },
              { src: cover, sizes: '256x256', type: 'image/jpeg' },
            ]
          : [],
      });
    } catch {}
  }

  async playSong(song, queueList = null, explicitQuality = null) {
    if (!song) return;
    if (song.platform === 'quark') {
      this.dispatchEvent(new CustomEvent('quark', { detail: song }));
      return;
    }

    const token = ++this._playToken;
    this.audio.pause();
    this.audio.removeAttribute('src');
    this.audio.load();
    this.currentMeta = null;
    this._starting = token;
    this._triedSources = new Set();
    this._failoverAttempts = 0;
    this._activePlaybackSong = song;
    this._rootSong = song;
    this._expectedDuration = Number(song.duration) || 0;
    this._fallbackClip = null;
    this._playingFallbackClip = false;
    this._resolvingFailover = false;
    this.loading = true;
    this.lyricOffset = 0;

    if (Array.isArray(queueList) && queueList.length) {
      const key = getSongKey(song);
      const idx = queueList.findIndex((s) => getSongKey(s) === key);
      store.setQueue(queueList, idx >= 0 ? idx : 0);
    } else {
      const key = getSongKey(song);
      const idx = store.state.queue.findIndex((s) => getSongKey(s) === key);
      if (idx >= 0) {
        store.state.queueIndex = idx;
        store.emit('queue');
      } else {
        const nextQueue = [song, ...store.state.queue];
        store.setQueue(nextQueue, 0);
      }
    }

    this.currentSong = song;
    this.rawLrc = '';
    this.lrcLines = [];
    this.activeLrcIndex = -1;
    this.dispatchEvent(new Event('track'));
    this.dispatchEvent(new Event('lyrics'));
    this.dispatchEvent(new Event('state'));

    // Start loading lyrics & HD cover IMMEDIATELY in parallel with audio URL resolution!
    this._loadLyricsFor(song, token);
    this._loadCoverFor(song, token);

    const quality = explicitQuality || store.state.settings.quality || '320';

    try {
      const resolved = await resolvePlayUrl(song, quality);
      if (token !== this._playToken) return;

      this.currentSong = resolved.freshSong || song;
      this._activePlaybackSong = this.currentSong;
      this.currentMeta = resolved;
      const curKey = getSongKey(this.currentSong);
      if (curKey) this._triedSources.add(curKey);
      if (this.currentSong._activeMirror) this._triedSources.add(`${curKey}#mirror:${this.currentSong._activeMirror}`);

      this._updateMediaSessionMetadata(this.currentSong);
      this.audio.src = resolved.url;
      await this.audio.play();
      if (token !== this._playToken) return;
      store.recordPlay(this.currentSong);
      this.loading = false;
      this.dispatchEvent(new Event('track'));
      this.dispatchEvent(new Event('state'));

      if (!this.lrcLines.length) {
        this._loadLyricsFor(this.currentSong, token);
      }
      this._loadCoverFor(this.currentSong, token);
    } catch (err) {
      if (token !== this._playToken || err?.name === 'AbortError') return;
      if (song.localUrl || err.name === 'NotAllowedError') {
        this.loading = false;
        this.dispatchEvent(new CustomEvent('error', {detail:song.localUrl ? '本地文件无法播放，请重新导入' : '请轻点播放按钮开始播放'}));
        return;
      }
      await this._attemptFailover(token, err.message || '当前音源不可用');
    } finally {
      if (this._starting === token) this._starting = null;
    }
  }

  async _restoreFallbackClip(token) {
    if (!this._fallbackClip || token !== this._playToken) return false;
    const clip = this._fallbackClip;
    this._playingFallbackClip = true;
    this.currentSong = clip.song;
    this._activePlaybackSong = clip.song;
    this.currentMeta = clip.meta;
    this.audio.src = clip.url;
    try {
      await this.audio.play();
    } catch {}
    if (token !== this._playToken) return true;
    this.loading = false;
    this.dispatchEvent(new Event('track'));
    this.dispatchEvent(new Event('state'));
    this.dispatchEvent(
      new CustomEvent('failover', {
        detail: `未找到更长完整版，已为你保留当前可播片段（${Math.round(clip.duration)}秒）`,
      })
    );
    return true;
  }

  async switchSourceManually() {
    if (!this.currentSong) {
      this.dispatchEvent(new CustomEvent('failover', { detail: '请先播放一首歌曲后再切换曲源' }));
      return;
    }
    if (this.currentSong.localUrl) {
      this.dispatchEvent(new CustomEvent('failover', { detail: '本地音频无需切换在线曲源' }));
      return;
    }
    this._failoverAttempts = 0;
    this._playingFallbackClip = false;
    this._fallbackClip = null;
    const cur = this._activePlaybackSong || this.currentSong;
    const curKey = getSongKey(cur);
    if (curKey) this._triedSources.add(curKey);
    if (cur._activeMirror) this._triedSources.add(`${curKey}#mirror:${cur._activeMirror}`);
    await this._attemptFailover(this._playToken, '正在切换至其他可用曲源', {
      skipSameSourceDowngrade: true,
      isManualSwitch: true,
    });
  }

  async _attemptFailover(token, reason = '', opts = {}) {
    if (token !== this._playToken || !this.currentSong || this._resolvingFailover) return;
    if (this._failoverAttempts >= 5) {
      if (await this._restoreFallbackClip(token)) return;
      this.loading = false;
      this.dispatchEvent(new Event('state'));
      this.dispatchEvent(new CustomEvent('error', { detail: '已尝试所有可用曲源，该歌曲暂无法播放' }));
      return;
    }

    this._failoverAttempts += 1;
    this.loading = true;
    this.dispatchEvent(new Event('state'));

    // Step 1: If FLAC stream failed on current source (common on Safari/mobile), downgrade to 320K MP3 on same source first
    if (!opts.skipSameSourceDowngrade && this._failoverAttempts === 1 && this.currentMeta?.format === 'flac') {
      this._resolvingFailover = true;
      try {
        this.dispatchEvent(new CustomEvent('failover', { detail: '无损流暂不支持，自动切换 320K 高品质...' }));
        const resolved = await resolvePlayUrl(this._activePlaybackSong || this.currentSong, '320', true);
        this._resolvingFailover = false;
        if (token !== this._playToken) return;
        this.currentMeta = resolved;
        this.audio.src = resolved.url;
        await this.audio.play();
        if (token !== this._playToken) return;
        this.loading = false;
        this.dispatchEvent(new Event('track'));
        this.dispatchEvent(new Event('state'));
        return;
      } catch {
        this._resolvingFailover = false;
        // Proceed to cross-source failover below
      }
    }

    // Step 2: Cross-source automatic switch (kuwo <-> gd:netease <-> myhkw:wy <-> alternate edition)
    this._resolvingFailover = true;
    try {
      const notice = opts.isManualSwitch
        ? '正在为你切换至其他曲源...'
        : `${reason ? `${reason}，` : ''}正在自动切换完整可用曲源...`;
      this.dispatchEvent(new CustomEvent('failover', { detail: notice }));

      const active = this._activePlaybackSong || this.currentSong;
      const root = this._rootSong || active;
      const mergedAlts = [];
      const seenAltKeys = new Set();
      for (const list of [active._altSources, root._altSources]) {
        if (!Array.isArray(list)) continue;
        for (const item of list) {
          const k = getSongKey(item);
          if (k && !seenAltKeys.has(k)) {
            seenAltKeys.add(k);
            mergedAlts.push(item);
          }
        }
      }
      const lookupSong = {
        ...active,
        name: root.name || active.name,
        artist: root.artist || active.artist,
        album_name: root.album_name || active.album_name,
        _altSources: mergedAlts,
      };

      let switched;
      try {
        switched = await findPlayableFailover(
          lookupSong,
          this._triedSources,
          store.state.settings.quality || '320'
        );
      } catch (firstErr) {
        // On manual switch, allow wrapping back around once all sources have been cycled
        if (opts.isManualSwitch && this._triedSources.size > 1) {
          this._triedSources = new Set([getSongKey(active)]);
          if (active._activeMirror) this._triedSources.add(`${getSongKey(active)}#mirror:${active._activeMirror}`);
          switched = await findPlayableFailover(
            lookupSong,
            this._triedSources,
            store.state.settings.quality || '320'
          );
        } else {
          throw firstErr;
        }
      }

      this._resolvingFailover = false;
      if (token !== this._playToken) return;

      const altSong = switched.freshSong;
      this._activePlaybackSong = { ...altSong, _altSources: mergedAlts };
      if (this._expectedDuration === 0 && Number(altSong.duration) > 60) {
        this._expectedDuration = Number(altSong.duration);
      }
      // Preserve clean cover & metadata if original had better ones
      this.currentSong = {
        ...altSong,
        _altSources: mergedAlts,
        pic_url: altSong.pic_url || this.currentSong.pic_url,
        album_name: altSong.album_name || this.currentSong.album_name,
      };
      this.currentMeta = switched;
      this._updateMediaSessionMetadata(this.currentSong);
      this.audio.src = switched.url;
      await this.audio.play();
      if (token !== this._playToken) return;
      store.recordPlay(this.currentSong);
      this.loading = false;
      this.dispatchEvent(new Event('track'));
      this.dispatchEvent(new Event('state'));
      this.dispatchEvent(
        new CustomEvent('failover', {
          detail: `已切换至可用线路：${switched.sourceLabel || getSourceLabel(altSong)}`,
        })
      );

      this._loadLyricsFor(this.currentSong, token);
      this._loadCoverFor(this.currentSong, token);
    } catch (err) {
      this._resolvingFailover = false;
      if (token !== this._playToken || err?.name === 'AbortError') return;
      if (this.audio.error && err.name === 'NotSupportedError') {
        return this._attemptFailover(token, reason, opts);
      }
      if (await this._restoreFallbackClip(token)) return;
      this.loading = false;
      this.dispatchEvent(new Event('state'));
      this.dispatchEvent(new CustomEvent('error', { detail: err.message || '暂无可播放的曲源' }));
    }
  }

  async _loadCoverFor(song, token) {
    if (!song || (song.pic_url && song.pic_url.startsWith('http'))) return;
    try {
      const url = await resolveSongCover(song, 500);
      if (token !== this._playToken || !url || !url.startsWith('http')) return;
      if (this.currentSong) {
        this.currentSong.pic_url = url;
        this._updateMediaSessionMetadata(this.currentSong);
        this.dispatchEvent(new Event('track'));
      }
    } catch {}
  }

  async _loadLyricsFor(song, token) {
    const request = this._lyricRequest = Symbol();
    try {
      const lrc = await resolveLyric(song);
      if (token !== this._playToken || request !== this._lyricRequest) return;
      this.rawLrc = lrc || '';
      this.lrcLines = parseLrc(this.rawLrc);
      this._syncLyricIndex(true);
      this.dispatchEvent(new Event('lyrics'));
    } catch {
      if (token !== this._playToken || request !== this._lyricRequest) return;
      this.rawLrc = '';
      this.lrcLines = [];
      this.dispatchEvent(new Event('lyrics'));
    }
  }

  async switchQuality(quality) {
    store.updateSettings({ quality });
    if (!this.currentSong || this.currentSong.localUrl) return;
    const resumeAt = this.audio.currentTime || 0;
    const wasPlaying = !this.audio.paused;
    this.loading = true;
    this.dispatchEvent(new Event('state'));
    try {
      const resolved = await resolvePlayUrl(this.currentSong, quality, true);
      this.currentMeta = resolved;
      this.audio.src = resolved.url;
      this.audio.currentTime = resumeAt;
      if (wasPlaying) await this.audio.play();
      this.loading = false;
      this.dispatchEvent(new Event('track'));
      this.dispatchEvent(new Event('state'));
    } catch (err) {
      this.loading = false;
      this.dispatchEvent(new Event('state'));
      this.dispatchEvent(new CustomEvent('error', { detail: `切换音质失败: ${err.message}` }));
    }
  }

  play() {
    if (!this.loading && this.currentSong && (!this.audio.src || this.audio.error)) {
      return this.playSong(this.currentSong);
    }
    if (!this.audio.src) {
      if (store.state.queue.length) {
        const idx = Math.max(0, store.state.queueIndex);
        this.playSong(store.state.queue[idx]);
      }
      return;
    }
    this.audio.play().catch((err) => {
      if (err?.name === 'AbortError') return;
      if (err?.name === 'NotSupportedError' && this.currentSong && !this.currentSong.localUrl) {
        this._attemptFailover(this._playToken, '当前音频节点不可用');
        return;
      }
      this.dispatchEvent(new CustomEvent('error', { detail: '请轻点播放按钮开始播放' }));
    });
  }

  pause() {
    this.audio.pause();
  }

  togglePlay() {
    if (this.audio.paused) this.play();
    else this.pause();
  }

  seek(seconds) {
    if (!Number.isFinite(seconds)) return;
    const dur = this.duration;
    this.audio.currentTime = Math.max(0, Math.min(seconds, dur || seconds));
    this._syncLyricIndex(true);
    this.dispatchEvent(new Event('time'));
  }

  setVolume(val) {
    const v = Math.max(0, Math.min(1, Number(val)));
    this.audio.volume = v;
    this.audio.muted = v === 0;
    store.updateSettings({ volume: v });
    this.dispatchEvent(new Event('state'));
  }

  toggleMute() {
    this.audio.muted = !this.audio.muted;
    this.dispatchEvent(new Event('state'));
  }

  adjustLyricOffset(deltaSec) {
    this.lyricOffset = Math.round((this.lyricOffset + deltaSec) * 10) / 10;
    this._syncLyricIndex(true);
    this.dispatchEvent(new Event('lyrics-offset'));
  }

  resetLyricOffset() {
    this.lyricOffset = 0;
    this._syncLyricIndex(true);
    this.dispatchEvent(new Event('lyrics-offset'));
  }

  next(auto = false) {
    const q = store.state.queue;
    if (!q.length) return;
    let nextIdx;
    if (store.state.settings.playMode === 'shuffle' && q.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * q.length);
      } while (nextIdx === store.state.queueIndex);
    } else {
      nextIdx = (store.state.queueIndex + 1) % q.length;
    }
    store.state.queueIndex = nextIdx;
    store.emit('queue');
    this.playSong(q[nextIdx]);
  }

  prev() {
    const q = store.state.queue;
    if (!q.length) return;
    if (this.audio.currentTime > 4) {
      this.seek(0);
      return;
    }
    const prevIdx = (store.state.queueIndex - 1 + q.length) % q.length;
    store.state.queueIndex = prevIdx;
    store.emit('queue');
    this.playSong(q[prevIdx]);
  }

  cyclePlayMode() {
    const order = ['list', 'one', 'shuffle'];
    const cur = store.state.settings.playMode || 'list';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    store.updateSettings({ playMode: next });
    return next;
  }

  get isPlaying() {
    return !this.audio.paused && !this.audio.ended && Boolean(this.audio.src);
  }

  get currentTime() {
    return this.audio.currentTime || 0;
  }

  get duration() {
    if (Number.isFinite(this.audio.duration) && this.audio.duration > 0) return this.audio.duration;
    return Number(this.currentSong?.duration) || 0;
  }

  get currentLyricText() {
    if (this.activeLrcIndex >= 0 && this.lrcLines[this.activeLrcIndex]) {
      return this.lrcLines[this.activeLrcIndex].text;
    }
    return '';
  }

  _syncLyricIndex(force = false) {
    const idx = findActiveLyricIndex(this.lrcLines, this.currentTime, this.lyricOffset);
    if (force || idx !== this.activeLrcIndex) {
      this.activeLrcIndex = idx;
      this.dispatchEvent(new Event('lyric-line'));
    }
  }

  // --- Cyber Frequency Spectrum Visualizer ---
  registerVisualizerCanvas(canvas) {
    if (canvas) this._canvases.add(canvas);
  }

  _startVisualizerLoop() {
    const render = () => {
      this._rafId = requestAnimationFrame(render);
      if (!store.state.settings.visualizer) return;

      const active = this.isPlaying;
      const vol = this.audio.muted ? 0.1 : Math.max(0.25, this.audio.volume);
      if (active) this._phase += 0.075;

      const count = this._bars.length;
      for (let i = 0; i < count; i++) {
        let target = 0.04;
        if (active) {
          const norm = i / count;
          const bass = Math.exp(-norm * 3.8) * (0.55 + 0.45 * Math.sin(this._phase * 2.1 + i * 0.25));
          const mid = Math.sin(this._phase * 1.45 + i * 0.48) * 0.35 + 0.35;
          const high = Math.cos(this._phase * 3.1 - i * 0.85) * 0.22 + 0.22;
          const pulse = Math.pow(Math.sin(this._phase * 0.9) * 0.5 + 0.5, 2) * 0.28;
          target = Math.min(1, (bass * 0.52 + mid * 0.38 + high * 0.22 + pulse) * vol);
        }
        this._bars[i] += (target - this._bars[i]) * (active ? 0.22 : 0.1);
        if (this._bars[i] > this._peaks[i]) this._peaks[i] = this._bars[i];
        else this._peaks[i] = Math.max(this._bars[i], this._peaks[i] - 0.012);
      }

      for (const canvas of this._canvases) {
        if (!canvas.isConnected || canvas.offsetParent === null) continue;
        this._drawCanvas(canvas);
      }
    };
    this._rafId = requestAnimationFrame(render);
  }

  _drawCanvas(canvas) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (!w || !h) return;
    if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.save();
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);

    const bars = w < 260 ? 28 : 42;
    const gap = 3;
    const barW = Math.max(2, (w - gap * (bars - 1)) / bars);

    const grad = ctx.createLinearGradient(0, h, w, 0);
    grad.addColorStop(0, '#00f0ff');
    grad.addColorStop(0.55, '#7c5cff');
    grad.addColorStop(1, '#f43f5e');

    for (let i = 0; i < bars; i++) {
      const idx = Math.floor((i / bars) * this._bars.length);
      const val = this._bars[idx];
      const peak = this._peaks[idx];
      const bh = Math.max(3, val * (h - 8));
      const x = i * (barW + gap);
      const y = h - bh;

      ctx.fillStyle = grad;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.roundRect(x, y, barW, bh, 2);
      ctx.fill();

      // Glowing peak cap
      const py = Math.max(2, h - peak * (h - 8) - 3);
      ctx.globalAlpha = 0.95;
      ctx.fillStyle = '#e0faff';
      ctx.fillRect(x, py, barW, 2);
    }
    ctx.restore();
  }
}

export const player = new AudioEngine();

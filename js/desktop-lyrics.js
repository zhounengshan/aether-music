// 随我听 — Desktop Always-On-Top Floating Lyrics Engine
// Tier 1: Document Picture-in-Picture API (Chrome / Edge Desktop — interactive always-on-top window)
// Tier 2: Canvas-to-Video Picture-in-Picture (Safari / Firefox — OS-level floating lyrics window)
// Tier 3: In-page draggable floating lyric bar (works on every device including mobile)

export const LYRIC_COLOR_PRESETS = [
  { id: 'cyan', name: '极光青', hex: '#00f0ff' },
  { id: 'violet', name: '流光紫', hex: '#c084fc' },
  { id: 'rose', name: '炽热红', hex: '#fb7185' },
  { id: 'amber', name: '琥珀金', hex: '#fbbf24' },
  { id: 'emerald', name: '翡翠绿', hex: '#34d399' },
  { id: 'white', name: '纯净白', hex: '#ffffff' },
];

export function hexToRgba(hex, alpha = 0.65) {
  const clean = String(hex || '#00f0ff').replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  if (Number.isNaN(num)) return `rgba(0, 240, 255, ${alpha})`;
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export class DesktopLyricsController {
  constructor(player, store, onNotify) {
    this.player = player;
    this.store = store;
    this.onNotify = onNotify || (() => {});

    this.docPipWin = null;
    this.canvas = null;
    this.video = null;
    this.videoPipActive = false;
    this._canvasTimer = null;

    this._bindEvents();
  }

  _bindEvents() {
    const sync = () => this.render();
    this.player.addEventListener('track', sync);
    this.player.addEventListener('state', sync);
    this.player.addEventListener('lyrics', sync);
    this.player.addEventListener('lyric-line', sync);
    this.player.addEventListener('time', () => {
      if (this.videoPipActive) this._drawCanvasFrame();
      if (this.docPipWin && !this.docPipWin.closed) this._updateDocPipProgress();
    });
    this.store.subscribe((_s, evt) => {
      if (evt === 'settings') this.render();
    });
  }

  get isOpen() {
    return Boolean((this.docPipWin && !this.docPipWin.closed) || this.videoPipActive);
  }

  _getLines() {
    const song = this.player.currentSong;
    const idx = this.player.activeLrcIndex;
    const lines = this.player.lrcLines || [];
    if (!song) {
      return {
        title: '随我听 · 桌面歌词',
        main: '随我听 · 无损音乐空间',
        sub: '播放歌曲后将自动同步显示桌面歌词',
      };
    }
    const cur = idx >= 0 && lines[idx] ? lines[idx] : null;
    const next = idx >= 0 && lines[idx + 1] ? lines[idx + 1] : !cur && lines[0] ? lines[0] : null;
    return {
      title: `${song.name}${song.artist ? ` - ${song.artist}` : ''}`,
      main: cur ? cur.text : `${song.name} - ${song.artist || '随我听'}`,
      sub: cur?.subtext || next?.text || (lines.length ? '' : '纯音乐或暂无同步歌词'),
    };
  }

  async toggle() {
    if (this.isOpen) {
      await this.close();
      return { active: false, mode: 'closed' };
    }
    return this.open();
  }

  async close() {
    if (this.docPipWin && !this.docPipWin.closed) {
      this.docPipWin.close();
    }
    this.docPipWin = null;
    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch {}
    }
    this.videoPipActive = false;
    if (this._canvasTimer) {
      clearInterval(this._canvasTimer);
      this._canvasTimer = null;
    }
    this.onNotify('status');
  }

  async open() {
    // Tier 1: Document Picture-in-Picture (Chrome / Edge Desktop)
    if ('documentPictureInPicture' in window) {
      try {
        const win = await window.documentPictureInPicture.requestWindow({
          width: 600,
          height: 152,
        });
        this.docPipWin = win;
        this._mountDocPipUI(win);
        win.addEventListener('pagehide', () => {
          this.docPipWin = null;
          this.onNotify('status');
        });
        this.render();
        this.onNotify('status');
        return { active: true, mode: 'doc-pip' };
      } catch (err) {
        console.warn('[DocPiP fallback]', err);
      }
    }

    // Tier 2: Canvas-to-Video Picture-in-Picture (Safari / Firefox / iPadOS)
    if (document.pictureInPictureEnabled && typeof HTMLCanvasElement.prototype.captureStream === 'function') {
      try {
        await this._openCanvasVideoPip();
        this.onNotify('status');
        return { active: true, mode: 'video-pip' };
      } catch (err) {
        console.warn('[VideoPiP fallback]', err);
      }
    }

    // Tier 3: Fallback signal for in-page floating lyric overlay
    return { active: false, mode: 'in-page-fallback' };
  }

  _mountDocPipUI(win) {
    const doc = win.document;
    doc.title = '随我听 · 桌面歌词';
    doc.head.innerHTML = `
      <meta charset="UTF-8" />
      <style>
        * { box-sizing: border-box; margin: 0; padding: 0; user-select: none; }
        html, body {
          width: 100%; height: 100%; overflow: hidden;
          background: radial-gradient(circle at 20% 0%, rgba(0,240,255,0.16), #070b17 70%);
          color: #f1f5ff;
          font-family: 'PingFang SC', 'Microsoft YaHei', -apple-system, sans-serif;
          display: flex; flex-direction: column; justify-content: space-between;
          padding: 10px 16px 12px;
        }
        .top {
          display: flex; align-items: center; justify-content: space-between; gap: 8px;
          font-size: 11px; color: rgba(180,198,232,0.72);
        }
        .song { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 55%; }
        .ctrls { display: flex; align-items: center; gap: 5px; }
        button {
          background: rgba(255,255,255,0.08); color: #e2e8f0; border: 1px solid rgba(255,255,255,0.14);
          border-radius: 7px; padding: 2px 7px; font-size: 11px; cursor: pointer; line-height: 1.5;
        }
        button:hover { background: rgba(0,240,255,0.22); border-color: rgba(0,240,255,0.5); color: #fff; }
        .lyrics {
          flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center;
          text-align: center; gap: 5px; padding: 4px 0;
        }
        .main {
          font-weight: 700; line-height: 1.28;
          transition: color 0.2s, font-size 0.15s;
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
        }
        .sub {
          font-size: 12.5px; color: rgba(180,198,232,0.68);
          overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 100%;
        }
        .bar { height: 3px; border-radius: 99px; background: rgba(255,255,255,0.1); overflow: hidden; }
        .fill { height: 100%; width: 0%; transition: width 0.25s linear; }
      </style>
    `;
    doc.body.innerHTML = `
      <div class="top">
        <span class="song" id="pipSong">随我听 · 桌面歌词</span>
        <div class="ctrls">
          <button id="pipPrev" title="上一曲">⏮</button>
          <button id="pipPlay" title="播放/暂停">⏯</button>
          <button id="pipNext" title="下一曲">⏭</button>
          <button id="pipSmaller" title="缩小字号">A-</button>
          <button id="pipLarger" title="放大字号">A+</button>
          <button id="pipColor" title="切换歌词颜色">🎨</button>
        </div>
      </div>
      <div class="lyrics">
        <div class="main" id="pipMain">随我听 · 无损音乐</div>
        <div class="sub" id="pipSub">等待播放</div>
      </div>
      <div class="bar"><div class="fill" id="pipFill"></div></div>
    `;

    doc.getElementById('pipPrev').onclick = () => this.player.prev();
    doc.getElementById('pipPlay').onclick = () => this.player.togglePlay();
    doc.getElementById('pipNext').onclick = () => this.player.next();
    doc.getElementById('pipSmaller').onclick = () => {
      const cur = Number(this.store.state.settings.lyricSize || 1);
      this.store.updateSettings({ lyricSize: Math.max(0.75, Math.round((cur - 0.1) * 100) / 100) });
    };
    doc.getElementById('pipLarger').onclick = () => {
      const cur = Number(this.store.state.settings.lyricSize || 1);
      this.store.updateSettings({ lyricSize: Math.min(1.65, Math.round((cur + 0.1) * 100) / 100) });
    };
    doc.getElementById('pipColor').onclick = () => {
      const cur = this.store.state.settings.lyricColor || '#00f0ff';
      const idx = LYRIC_COLOR_PRESETS.findIndex((p) => p.hex.toLowerCase() === cur.toLowerCase());
      const next = LYRIC_COLOR_PRESETS[(idx + 1) % LYRIC_COLOR_PRESETS.length];
      this.store.updateSettings({ lyricColor: next.hex });
    };
  }

  _updateDocPipProgress() {
    if (!this.docPipWin || this.docPipWin.closed) return;
    const fill = this.docPipWin.document.getElementById('pipFill');
    if (!fill) return;
    const pct = this.player.duration > 0 ? Math.min(100, (this.player.currentTime / this.player.duration) * 100) : 0;
    fill.style.width = `${pct}%`;
  }

  async _openCanvasVideoPip() {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = 960;
      this.canvas.height = 240;
    }
    if (!this.video) {
      this.video = document.createElement('video');
      this.video.muted = true;
      this.video.playsInline = true;
      this.video.style.position = 'fixed';
      this.video.style.width = '1px';
      this.video.style.height = '1px';
      this.video.style.opacity = '0.001';
      this.video.style.pointerEvents = 'none';
      document.body.appendChild(this.video);
      this.video.addEventListener('leavepictureinpicture', () => {
        this.videoPipActive = false;
        if (this._canvasTimer) {
          clearInterval(this._canvasTimer);
          this._canvasTimer = null;
        }
        this.onNotify('status');
      });
    }

    this._drawCanvasFrame();
    const stream = this.canvas.captureStream(15);
    this.video.srcObject = stream;
    await this.video.play();
    await this.video.requestPictureInPicture();
    this.videoPipActive = true;
    this._canvasTimer = setInterval(() => this._drawCanvasFrame(), 250);
  }

  _drawCanvasFrame() {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    const w = this.canvas.width;
    const h = this.canvas.height;
    const color = this.store.state.settings.lyricColor || '#00f0ff';
    const scale = Number(this.store.state.settings.lyricSize || 1);
    const { title, main, sub } = this._getLines();

    const bg = ctx.createLinearGradient(0, 0, w, h);
    bg.addColorStop(0, '#071022');
    bg.addColorStop(1, '#120b24');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle border
    ctx.strokeStyle = hexToRgba(color, 0.35);
    ctx.lineWidth = 3;
    ctx.strokeRect(4, 4, w - 8, h - 8);

    // Song header
    ctx.fillStyle = 'rgba(180, 198, 232, 0.65)';
    ctx.font = '600 20px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(title.slice(0, 48), w / 2, 18);

    // Active lyric line
    const mainPx = Math.round(42 * Math.max(0.75, Math.min(1.45, scale)));
    ctx.save();
    ctx.fillStyle = color;
    ctx.shadowColor = hexToRgba(color, 0.75);
    ctx.shadowBlur = 18;
    ctx.font = `700 ${mainPx}px "PingFang SC", "Microsoft YaHei", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(main, w / 2, h * 0.5, w - 64);
    ctx.restore();

    // Next / translation line
    if (sub) {
      ctx.fillStyle = 'rgba(203, 213, 225, 0.72)';
      ctx.font = '500 24px "PingFang SC", "Microsoft YaHei", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(sub, w / 2, h * 0.77, w - 72);
    }

    // Progress bar
    const pct = this.player.duration > 0 ? Math.min(1, this.player.currentTime / this.player.duration) : 0;
    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(36, h - 18, w - 72, 6);
    ctx.fillStyle = color;
    ctx.fillRect(36, h - 18, (w - 72) * pct, 6);
  }

  render() {
    const color = this.store.state.settings.lyricColor || '#00f0ff';
    const scale = Number(this.store.state.settings.lyricSize || 1);
    const { title, main, sub } = this._getLines();

    if (this.docPipWin && !this.docPipWin.closed) {
      const doc = this.docPipWin.document;
      const songEl = doc.getElementById('pipSong');
      const mainEl = doc.getElementById('pipMain');
      const subEl = doc.getElementById('pipSub');
      const playEl = doc.getElementById('pipPlay');
      const fillEl = doc.getElementById('pipFill');
      if (songEl) songEl.textContent = title;
      if (mainEl) {
        mainEl.textContent = main;
        mainEl.style.color = color;
        mainEl.style.textShadow = `0 0 18px ${hexToRgba(color, 0.72)}`;
        mainEl.style.fontSize = `${Math.round(23 * scale)}px`;
      }
      if (subEl) subEl.textContent = sub;
      if (playEl) playEl.textContent = this.player.isPlaying ? '⏸' : '▶';
      if (fillEl) fillEl.style.background = color;
      this._updateDocPipProgress();
    }

    if (this.videoPipActive) {
      this._drawCanvasFrame();
    }
  }
}

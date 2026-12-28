// Aether Sound — LRC Synced Lyrics Parser & Engine

import { formatSongFilename } from './api.js?v=20261228b';

const TIME_TAG_RE = /\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g;
const OFFSET_RE = /\[offset:([+-]?\d+)\]/i;

/**
 * Parse LRC text into sorted timeline entries:
 * [{ time: number (sec), text: string, subtext?: string }]
 */
export function parseLrc(rawLrc) {
  if (!rawLrc || typeof rawLrc !== 'string') return [];

  let globalOffsetSec = 0;
  const offMatch = rawLrc.match(OFFSET_RE);
  if (offMatch) {
    globalOffsetSec = parseInt(offMatch[1], 10) / 1000;
  }

  const rawLines = rawLrc.replace(/\r\n?/g, '\n').split('\n');
  const entries = [];

  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const times = [];
    let match;
    TIME_TAG_RE.lastIndex = 0;
    while ((match = TIME_TAG_RE.exec(trimmed)) !== null) {
      const min = parseInt(match[1], 10);
      const sec = parseInt(match[2], 10);
      const fracRaw = match[3] || '0';
      const frac = fracRaw.length === 3 ? parseInt(fracRaw, 10) / 1000 : parseInt(fracRaw, 10) / 100;
      times.push(Math.max(0, min * 60 + sec + frac + globalOffsetSec));
    }

    if (!times.length) continue;
    const text = trimmed.replace(TIME_TAG_RE, '').trim();
    if (!text) continue;

    for (const t of times) {
      entries.push({ time: t, text });
    }
  }

  if (!entries.length) {
    // Fallback: plain untimed lyrics
    const plain = rawLines
      .map((l) => l.replace(/\[[^\]]*\]/g, '').trim())
      .filter(Boolean);
    if (plain.length) {
      return plain.map((text, idx) => ({ time: -1, text, untimed: true, idx }));
    }
    return [];
  }

  entries.sort((a, b) => a.time - b.time);

  // Merge translation / bilingual lines sharing virtually identical timestamp (within 0.08s)
  const merged = [];
  for (const item of entries) {
    const prev = merged[merged.length - 1];
    if (prev && Math.abs(prev.time - item.time) < 0.08 && prev.text !== item.text) {
      prev.subtext = prev.subtext ? `${prev.subtext} / ${item.text}` : item.text;
    } else {
      merged.push({ ...item });
    }
  }

  return merged;
}

export function findActiveLyricIndex(lines, currentTime, userOffsetSec = 0) {
  if (!lines || !lines.length || lines[0].untimed) return -1;
  const t = currentTime + userOffsetSec;
  if (t < lines[0].time) return -1;

  let lo = 0;
  let hi = lines.length - 1;
  let ans = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (lines[mid].time <= t) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

export function downloadLrcFile(song, rawLrc) {
  if (!rawLrc) return false;
  const blob = new Blob([rawLrc], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = formatSongFilename(song, 'lrc');
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

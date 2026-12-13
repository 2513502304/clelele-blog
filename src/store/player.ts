/**
 * Global media player state management (audio + video).
 *
 * Each player instance (AudioPlayer or VideoPlayer) has a unique ID.
 * Only one player may be actively playing at any time — starting playback
 * on one player pauses all others. Volume and playback mode preferences
 * persist in localStorage and are shared across audio and video players.
 */

import { atom } from 'nanostores';

export type PlayMode = 'order' | 'random' | 'loop';

/** The active audio, video or character voice, or null if none. */
export const $activePlayerId = atom<string | null>(null);

let sequence = 0;
let lastStarted = 0;

/** Record intent without interrupting the current owner while media buffers. */
export function reservePlayback(): number {
  return ++sequence;
}

/** Immediate claims (including character voices) share the same ordering as
 * delayed media. A stale start must stop, even if the newer voice has ended. */
export function claimActivePlayer(playerId: string, request = reservePlayback()): boolean {
  if (request < lastStarted) return false;
  lastStarted = request;
  $activePlayerId.set(playerId);
  return true;
}

/** Compare-and-clear prevents a stale player from releasing a newer owner's claim. */
export function releaseActivePlayer(playerId: string): boolean {
  if ($activePlayerId.get() !== playerId) return false;
  $activePlayerId.set(null);
  return true;
}

const STORAGE_KEY_MODE = 'audio-player-mode';
const STORAGE_KEY_VOLUME = 'audio-player-volume';

/** Read persisted play mode from localStorage. */
export function getStoredMode(): PlayMode {
  try {
    const v = localStorage.getItem(STORAGE_KEY_MODE);
    if (v === 'order' || v === 'random' || v === 'loop') return v;
  } catch {
    // SSR or unavailable
  }
  return 'order';
}

/** Persist play mode to localStorage. */
export function setStoredMode(mode: PlayMode): void {
  try {
    localStorage.setItem(STORAGE_KEY_MODE, mode);
  } catch {
    // skip
  }
}

/** Read persisted volume (0-1) from localStorage. */
export function getStoredVolume(): number {
  try {
    const v = localStorage.getItem(STORAGE_KEY_VOLUME);
    if (v != null) {
      const n = Number.parseFloat(v);
      if (Number.isFinite(n) && n >= 0 && n <= 1) return n;
    }
  } catch {
    // skip
  }
  return 0.7;
}

/** Persist volume to localStorage. */
export function setStoredVolume(volume: number): void {
  try {
    localStorage.setItem(STORAGE_KEY_VOLUME, String(volume));
  } catch {
    // skip
  }
}

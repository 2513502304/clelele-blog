/**
 * Shared media player hook for audio and video players.
 *
 * Encapsulates common playback logic: state management, event binding,
 * play mode cycling, track navigation, volume, and global mutex.
 * Audio/video specifics are abstracted via the `getElement` accessor.
 */

import { useStore } from '@nanostores/react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPlaybackTimeStore, type PlaybackTimeStore } from '../lib/playback-time-store';
import {
  $activePlayerId,
  claimActivePlayer,
  getStoredMode,
  getStoredVolume,
  type PlayMode,
  releaseActivePlayer,
  setStoredMode,
  setStoredVolume,
} from '../store/player';

// A slow start must not take over from a newer successful one. A rejected
// request, on the other hand, leaves every other player undisturbed.
let nextRequest = 0;
let lastStarted = 0;

export interface MediaPlayerState {
  playing: boolean;
  currentIndex: number;
  loading: boolean;
  error: string | null;
  mode: PlayMode;
  volume: number;
  muted: boolean;
}

export type { PlaybackTimeStore };

export interface UseMediaPlayerOptions<T> {
  tracks: T[];
  getUrl: (track: T) => string;
  getElement: () => HTMLMediaElement | null;
}

export function useMediaPlayer<T>({ tracks, getUrl, getElement }: UseMediaPlayerOptions<T>) {
  const playerId = useId();
  const activeId = useStore($activePlayerId);

  // Track the media element via callback-ref pattern so that the event-binding
  // effect re-runs when the element becomes available (handles video ref timing).
  const [boundElement, setBoundElement] = useState<HTMLMediaElement | null>(null);

  const tracksRef = useRef(tracks);
  tracksRef.current = tracks;
  const getUrlRef = useRef(getUrl);
  getUrlRef.current = getUrl;
  const getElementRef = useRef(getElement);
  getElementRef.current = getElement;
  const loadAndPlayRef = useRef<(index: number) => void>(() => {});
  const [timeStore] = useState(() => createPlaybackTimeStore());

  const [state, setState] = useState<MediaPlayerState>({
    playing: false,
    currentIndex: 0,
    loading: false,
    error: null,
    mode: getStoredMode(),
    volume: getStoredVolume(),
    muted: false,
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const playAttempt = useRef(0);
  const requestPlay = useCallback(async (el: HTMLMediaElement) => {
    const attempt = ++nextRequest;
    playAttempt.current = attempt;
    try {
      await el.play();
    } catch (reason) {
      // A denied play() may never dispatch a media error. A late rejection
      // from a previous song must not replace the active song's controls.
      if (attempt !== playAttempt.current || el !== getElementRef.current()) return;
      playAttempt.current = 0;
      const interrupted = reason instanceof DOMException && reason.name === 'AbortError';
      setState((s) => ({
        ...s,
        playing: false,
        loading: false,
        error: interrupted ? s.error : 'Failed to play media',
      }));
    }
  }, []);

  const loadAndPlay = useCallback(
    (index: number) => {
      const el = getElementRef.current();
      const currentTracks = tracksRef.current;
      if (!el || !currentTracks[index]) return;
      el.src = getUrlRef.current(currentTracks[index]);
      timeStore.reset();
      setState((s) => ({ ...s, currentIndex: index, playing: false, loading: true, error: null }));
      void requestPlay(el);
    },
    [requestPlay, timeStore],
  );
  loadAndPlayRef.current = loadAndPlay;

  // Poll for the media element becoming available (handles video ref timing).
  // Once resolved, setBoundElement triggers the event-binding effect below.
  useEffect(() => {
    const el = getElementRef.current();
    if (el) {
      setBoundElement(el);
      return;
    }
    // Element not yet available — poll until it is (e.g. video ref after first render)
    let unmounted = false;
    let attempts = 0;
    const MAX_ATTEMPTS = 100; // 5 seconds at 50ms intervals
    const id = setInterval(() => {
      if (unmounted) {
        clearInterval(id);
        return;
      }
      const resolved = getElementRef.current();
      if (resolved) {
        setBoundElement(resolved);
        clearInterval(id);
      } else if (++attempts >= MAX_ATTEMPTS) {
        clearInterval(id);
      }
    }, 50);
    return () => {
      unmounted = true;
      clearInterval(id);
    };
  }, []);

  // Bind media events — re-runs when boundElement changes from null → element
  useEffect(() => {
    const el = boundElement;
    if (!el) return;

    const onTimeUpdate = () => timeStore.setCurrentTime(el.currentTime);
    const onDurationChange = () => timeStore.setDuration(el.duration || 0);
    const onPlaying = () => {
      if (el.paused || el !== getElementRef.current()) return;
      const attempt = playAttempt.current;
      playAttempt.current = 0;
      if (attempt && attempt < lastStarted) {
        el.pause();
        return;
      }
      if (attempt) lastStarted = attempt;
      claimActivePlayer(playerId);
      setState((s) => ({ ...s, playing: true, loading: false, error: null }));
    };
    const onPause = () => {
      releaseActivePlayer(playerId);
      setState((s) => ({ ...s, playing: false, loading: false }));
    };
    const onWaiting = () => setState((s) => ({ ...s, loading: true }));
    const onError = () => {
      releaseActivePlayer(playerId);
      setState((s) => ({ ...s, playing: false, loading: false, error: 'Failed to load media' }));
    };
    const onEnded = () => {
      releaseActivePlayer(playerId);
      const currentTracks = tracksRef.current;
      const prev = stateRef.current;
      if (currentTracks.length === 0) {
        setState((s) => ({ ...s, playing: false }));
        return;
      }
      let nextIndex: number;
      if (prev.mode === 'loop') {
        nextIndex = prev.currentIndex;
      } else if (prev.mode === 'random') {
        nextIndex = currentTracks.length > 1 ? Math.floor(Math.random() * currentTracks.length) : 0;
      } else {
        nextIndex = prev.currentIndex + 1 >= currentTracks.length ? 0 : prev.currentIndex + 1;
      }
      loadAndPlayRef.current(nextIndex);
    };

    el.addEventListener('timeupdate', onTimeUpdate);
    el.addEventListener('durationchange', onDurationChange);
    el.addEventListener('playing', onPlaying);
    el.addEventListener('pause', onPause);
    el.addEventListener('waiting', onWaiting);
    el.addEventListener('error', onError);
    el.addEventListener('ended', onEnded);

    return () => {
      releaseActivePlayer(playerId);
      el.removeEventListener('timeupdate', onTimeUpdate);
      el.removeEventListener('durationchange', onDurationChange);
      el.removeEventListener('playing', onPlaying);
      el.removeEventListener('pause', onPause);
      el.removeEventListener('waiting', onWaiting);
      el.removeEventListener('error', onError);
      el.removeEventListener('ended', onEnded);
    };
  }, [boundElement, playerId, timeStore]);

  // Pause when another player starts
  useEffect(() => {
    if (activeId !== null && activeId !== playerId && state.playing) {
      getElementRef.current()?.pause();
    }
  }, [activeId, playerId, state.playing]);

  const play = useCallback(
    (index?: number) => {
      const el = getElementRef.current();
      if (!el || tracksRef.current.length === 0) return;
      const targetIndex = index ?? state.currentIndex;
      if (index != null || !el.src || el.error) {
        loadAndPlay(targetIndex);
      } else {
        setState((s) => ({ ...s, loading: true, error: null }));
        void requestPlay(el);
      }
    },
    [state.currentIndex, loadAndPlay, requestPlay],
  );

  const pause = useCallback(() => {
    getElementRef.current()?.pause();
  }, []);

  const togglePlay = useCallback(() => {
    if (state.playing) pause();
    else play();
  }, [state.playing, pause, play]);

  const nextTrack = useCallback(() => {
    const currentTracks = tracksRef.current;
    if (currentTracks.length === 0) return;
    let next: number;
    if (state.mode === 'random') {
      next = currentTracks.length > 1 ? Math.floor(Math.random() * currentTracks.length) : 0;
    } else {
      next = (state.currentIndex + 1) % currentTracks.length;
    }
    loadAndPlay(next);
  }, [state.mode, state.currentIndex, loadAndPlay]);

  const prevTrack = useCallback(() => {
    const currentTracks = tracksRef.current;
    if (currentTracks.length === 0) return;
    let prev: number;
    if (state.mode === 'random') {
      prev = currentTracks.length > 1 ? Math.floor(Math.random() * currentTracks.length) : 0;
    } else {
      prev = state.currentIndex - 1 < 0 ? currentTracks.length - 1 : state.currentIndex - 1;
    }
    loadAndPlay(prev);
  }, [state.mode, state.currentIndex, loadAndPlay]);

  const seek = useCallback(
    (time: number) => {
      const el = getElementRef.current();
      if (el) {
        el.currentTime = time;
        timeStore.setCurrentTime(time);
      }
    },
    [timeStore],
  );

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    const el = getElementRef.current();
    if (el) {
      el.volume = clamped;
      // Dragging the visible slider from a muted state is an explicit request to hear that level.
      el.muted = clamped === 0;
    }
    setStoredVolume(clamped);
    setState((s) => ({ ...s, volume: clamped, muted: clamped === 0 }));
  }, []);

  const toggleMute = useCallback(() => {
    const el = getElementRef.current();
    if (!el) return;
    const newMuted = !state.muted;
    el.muted = newMuted;
    setState((s) => ({ ...s, muted: newMuted }));
  }, [state.muted]);

  const setMode = useCallback((mode: PlayMode) => {
    setStoredMode(mode);
    setState((s) => ({ ...s, mode }));
  }, []);

  return {
    state,
    timeStore,
    play,
    pause,
    togglePlay,
    nextTrack,
    prevTrack,
    seek,
    setVolume,
    toggleMute,
    setMode,
  };
}

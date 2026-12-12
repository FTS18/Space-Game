'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { ArcadeRadioEngine } from '../../lib/radioEngine';
import {
  BUILTIN_RADIO_TRACKS,
  GAME_MOOD_PRESET,
  type RadioStationId,
  type RadioTrack,
} from '../../lib/radioTracks';

interface RadioContextValue {
  tracks: RadioTrack[];
  currentTrack: RadioTrack;
  isPlaying: boolean;
  volume: number;
  isShuffled: boolean;
  autoMood: boolean;
  isDrawerOpen: boolean;
  stationFilter: 'all' | RadioStationId;
  togglePlay: () => void;
  nextTrack: () => void;
  prevTrack: () => void;
  selectTrack: (trackId: string) => void;
  setVolume: (nextVol: number) => void;
  toggleShuffle: () => void;
  toggleAutoMood: () => void;
  setDrawerOpen: (open: boolean) => void;
  setStationFilter: (station: 'all' | RadioStationId) => void;
  addLocalFiles: (files: FileList | null) => number;
  removeCustomTrack: (trackId: string) => void;
  getVisualizerLevels: (bars?: number) => number[];
}

const RadioContext = createContext<RadioContextValue | null>(null);

const STORAGE_VOLUME = 'finixx_radio_volume';
const STORAGE_TRACK = 'finixx_radio_track';
const STORAGE_SHUFFLE = 'finixx_radio_shuffle';
const STORAGE_AUTO_MOOD = 'finixx_radio_automood';

export function RadioProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const pathname = usePathname();
  const engineRef = useRef<ArcadeRadioEngine | null>(null);
  const objectUrlsRef = useRef<string[]>([]);

  const [bundledTracks, setBundledTracks] = useState<RadioTrack[]>([]);
  const [customTracks, setCustomTracks] = useState<RadioTrack[]>([]);
  const [currentTrackId, setCurrentTrackId] = useState<string>(BUILTIN_RADIO_TRACKS[0].id);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [volume, setVolumeState] = useState<number>(0.45);
  const [isShuffled, setIsShuffled] = useState<boolean>(false);
  const [autoMood, setAutoMood] = useState<boolean>(true);
  const [isDrawerOpen, setDrawerOpen] = useState<boolean>(false);
  const [stationFilter, setStationFilter] = useState<'all' | RadioStationId>('all');
  const [hydrated, setHydrated] = useState<boolean>(false);

  const tracks = useMemo<RadioTrack[]>(
    () => [...BUILTIN_RADIO_TRACKS, ...bundledTracks, ...customTracks],
    [bundledTracks, customTracks]
  );

  const currentTrack = useMemo<RadioTrack>(
    () => tracks.find((t) => t.id === currentTrackId) || tracks[0],
    [tracks, currentTrackId]
  );

  // Restore user preferences + inspect optional drop-in tracks.json after hydration commits
  useEffect(() => {
    setHydrated(true);
    if (typeof window === 'undefined') return;
    const rawVol = localStorage.getItem(STORAGE_VOLUME);
    if (rawVol !== null && rawVol !== '') {
      const savedVol = Number(rawVol);
      if (Number.isFinite(savedVol) && savedVol >= 0 && savedVol <= 1) {
        setVolumeState(savedVol);
      }
    }
    const savedTrack = localStorage.getItem(STORAGE_TRACK);
    if (savedTrack) setCurrentTrackId(savedTrack);
    if (localStorage.getItem(STORAGE_SHUFFLE) === 'true') setIsShuffled(true);
    if (localStorage.getItem(STORAGE_AUTO_MOOD) === 'false') setAutoMood(false);

    fetch('/assets/music/radio/tracks.json')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!data || !Array.isArray(data.bundledTracks)) return;
        const valid: RadioTrack[] = data.bundledTracks
          .filter((t: unknown): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
          .map((t: Record<string, unknown>, idx: number): RadioTrack => ({
            id: typeof t.id === 'string' && t.id ? t.id : `bundled-${idx}`,
            title: typeof t.title === 'string' && t.title ? t.title : `Track ${idx + 1}`,
            artist: typeof t.artist === 'string' && t.artist ? t.artist : 'NCS Artist',
            station: t.station === 'custom' ? 'custom' : 'ncs',
            bpm: Number(t.bpm) || 128,
            sourceType: 'audio',
            src: typeof t.src === 'string' ? t.src : '',
            credit: typeof t.credit === 'string' ? t.credit : undefined,
          }))
          .filter((t: RadioTrack) => Boolean(t.src));
        setBundledTracks(valid);
      })
      .catch(() => {
        // Ignore optional manifest load failure offline
      });
  }, []);

  // Init & dispose single audio engine
  useEffect(() => {
    const engine = new ArcadeRadioEngine();
    engineRef.current = engine;
    const activeUrls = objectUrlsRef.current;

    return () => {
      engine.dispose();
      engineRef.current = null;
      activeUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    engineRef.current?.setVolume(volume);
  }, [volume]);

  const playTargetTrack = useCallback(async (track: RadioTrack) => {
    const engine = engineRef.current;
    if (!engine) return;
    setCurrentTrackId(track.id);
    try {
      localStorage.setItem(STORAGE_TRACK, track.id);
    } catch {
      // ignore storage failure
    }
    const ok = await engine.playTrack(track);
    setIsPlaying(ok);
  }, []);

  const nextTrack = useCallback(() => {
    if (tracks.length === 0) return;
    const pool = stationFilter === 'all' ? tracks : tracks.filter((t) => t.station === stationFilter);
    const activePool = pool.length > 0 ? pool : tracks;
    if (isShuffled && activePool.length > 1) {
      const candidates = activePool.filter((t) => t.id !== currentTrack.id);
      const picked = candidates[Math.floor(Math.random() * candidates.length)];
      if (picked) playTargetTrack(picked);
      return;
    }
    const idx = activePool.findIndex((t) => t.id === currentTrack.id);
    const next = activePool[(idx + 1) % activePool.length];
    if (next) playTargetTrack(next);
  }, [tracks, stationFilter, isShuffled, currentTrack.id, playTargetTrack]);

  useEffect(() => {
    engineRef.current?.setOnEnded(() => {
      nextTrack();
    });
  }, [nextTrack]);

  // Auto-match station mood when switching into a game after hydration
  useEffect(() => {
    if (!hydrated || !autoMood || !pathname.startsWith('/games/')) return;
    const slug = pathname.split('/').pop() || '';
    const moodTrackId = GAME_MOOD_PRESET[slug];
    if (!moodTrackId) return;
    // Allow users who chose a custom MP3 to keep listening across games
    if (currentTrack.station === 'custom') return;
    if (moodTrackId === currentTrackId) return;
    const target = tracks.find((t) => t.id === moodTrackId);
    if (!target) return;

    if (isPlaying) {
      playTargetTrack(target);
    } else {
      setCurrentTrackId(target.id);
    }
  }, [hydrated, pathname, autoMood, isPlaying, currentTrackId, currentTrack.station, tracks, playTargetTrack]);

  const togglePlay = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      engine.pause();
      setIsPlaying(false);
    } else {
      engine.playTrack(currentTrack).then((ok) => setIsPlaying(ok));
    }
  }, [isPlaying, currentTrack]);

  const prevTrack = useCallback(() => {
    if (tracks.length === 0) return;
    const pool = stationFilter === 'all' ? tracks : tracks.filter((t) => t.station === stationFilter);
    const activePool = pool.length > 0 ? pool : tracks;
    const idx = activePool.findIndex((t) => t.id === currentTrack.id);
    const prevIdx = idx <= 0 ? activePool.length - 1 : idx - 1;
    const prev = activePool[prevIdx];
    if (prev) playTargetTrack(prev);
  }, [tracks, stationFilter, currentTrack.id, playTargetTrack]);

  const selectTrack = useCallback(
    (trackId: string) => {
      const target = tracks.find((t) => t.id === trackId);
      if (target) playTargetTrack(target);
    },
    [tracks, playTargetTrack]
  );

  const setVolume = useCallback((nextVol: number) => {
    const clamped = Math.max(0, Math.min(1, nextVol));
    setVolumeState(clamped);
    try {
      localStorage.setItem(STORAGE_VOLUME, String(clamped));
    } catch {
      // ignore storage failure
    }
  }, []);

  const toggleShuffle = useCallback(() => {
    setIsShuffled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_SHUFFLE, String(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const toggleAutoMood = useCallback(() => {
    setAutoMood((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(STORAGE_AUTO_MOOD, String(next));
      } catch {
        // ignore storage failure
      }
      return next;
    });
  }, []);

  const addLocalFiles = useCallback(
    (files: FileList | null): number => {
      if (!files || files.length === 0) return 0;
      const added: RadioTrack[] = [];
      Array.from(files).forEach((file) => {
        if (!file.type.startsWith('audio/') && !/\.(mp3|wav|ogg|m4a|flac)$/i.test(file.name)) return;
        const objectUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(objectUrl);
        const cleanTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').slice(0, 48);
        added.push({
          id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          title: cleanTitle || 'Local Track',
          artist: 'Local Audio Deck',
          station: 'custom',
          bpm: 128,
          sourceType: 'audio',
          src: objectUrl,
          credit: `Loaded locally (${file.name})`,
        });
      });

      if (added.length > 0) {
        setCustomTracks((prev) => [...prev, ...added]);
        setStationFilter('custom');
        playTargetTrack(added[0]);
      }
      return added.length;
    },
    [playTargetTrack]
  );

  const removeCustomTrack = useCallback(
    (trackId: string) => {
      setCustomTracks((prev) => prev.filter((t) => t.id !== trackId));
      if (currentTrackId === trackId) {
        engineRef.current?.pause();
        setIsPlaying(false);
        setCurrentTrackId(BUILTIN_RADIO_TRACKS[0].id);
      }
    },
    [currentTrackId]
  );

  const getVisualizerLevels = useCallback((bars = 8): number[] => {
    return engineRef.current ? engineRef.current.getVisualizerLevels(bars) : new Array(bars).fill(0.08);
  }, []);

  return (
    <RadioContext.Provider
      value={{
        tracks,
        currentTrack,
        isPlaying,
        volume,
        isShuffled,
        autoMood,
        isDrawerOpen,
        stationFilter,
        togglePlay,
        nextTrack,
        prevTrack,
        selectTrack,
        setVolume,
        toggleShuffle,
        toggleAutoMood,
        setDrawerOpen,
        setStationFilter,
        addLocalFiles,
        removeCustomTrack,
        getVisualizerLevels,
      }}
    >
      {children}
    </RadioContext.Provider>
  );
}

export function useRadio(): RadioContextValue {
  const ctx = useContext(RadioContext);
  if (!ctx) {
    throw new Error('useRadio must be used within RadioProvider');
  }
  return ctx;
}

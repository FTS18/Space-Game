'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRadio } from '../providers/RadioProvider';
import { useToast } from '../providers/ToastProvider';
import { RADIO_STATIONS } from '../../lib/radioTracks';

export function SidebarRadioDock(): React.JSX.Element {
  const {
    currentTrack,
    isPlaying,
    volume,
    togglePlay,
    nextTrack,
    setVolume,
    setDrawerOpen,
    getVisualizerLevels,
  } = useRadio();
  const [bars, setBars] = useState<number[]>(() => new Array(8).fill(0.12));

  useEffect(() => {
    if (!isPlaying) {
      setBars(new Array(8).fill(0.1));
      return;
    }
    const timer = setInterval(() => {
      setBars(getVisualizerLevels(8));
    }, 90);
    return () => clearInterval(timer);
  }, [isPlaying, getVisualizerLevels]);

  return (
    <div className="sidebar-radio-dock">
      <div className="radio-dock-top">
        <div className="radio-dock-meta">
          <span className="radio-dock-label">ARCADE RADIO</span>
          <span className="radio-dock-title" title={`${currentTrack.title} - ${currentTrack.artist}`}>
            {currentTrack.title}
          </span>
        </div>
        <div className="radio-eq" aria-hidden="true">
          {bars.map((level, idx) => (
            <span
              key={idx}
              className={`radio-eq-bar ${isPlaying ? 'active' : ''}`}
              style={{ height: `${Math.max(20, Math.round(level * 100))}%` }}
            />
          ))}
        </div>
      </div>

      <div className="radio-dock-controls">
        <button
          type="button"
          className={`radio-mini-btn ${isPlaying ? 'playing' : ''}`}
          onClick={togglePlay}
          aria-label={isPlaying ? 'Pause Arcade Radio' : 'Play Arcade Radio'}
          title={isPlaying ? 'Pause' : 'Play'}
        >
          <i className={`fas ${isPlaying ? 'fa-pause' : 'fa-play'}`} />
        </button>
        <button
          type="button"
          className="radio-mini-btn"
          onClick={nextTrack}
          aria-label="Next Track"
          title="Next Track"
        >
          <i className="fas fa-forward-step" />
        </button>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(volume * 100)}
          onChange={(e) => setVolume(Number(e.target.value) / 100)}
          className="radio-vol-slider"
          aria-label="Radio Volume"
          title={`Radio Volume: ${Math.round(volume * 100)}%`}
        />
        <button
          type="button"
          className="radio-expand-btn"
          onClick={() => setDrawerOpen(true)}
          aria-label="Open Radio Stations"
          title="Open Stations & NCS Deck"
        >
          DECK
        </button>
      </div>
    </div>
  );
}

export function RadioModalDrawer(): React.JSX.Element | null {
  const {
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
  } = useRadio();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement>(null);

  if (!isDrawerOpen) return null;

  const filteredTracks =
    stationFilter === 'all' ? tracks : tracks.filter((t) => t.station === stationFilter);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const count = addLocalFiles(e.target.files);
    if (count > 0) {
      showToast(`Added ${count} audio track${count > 1 ? 's' : ''} to Radio Deck.`, 'success');
    } else {
      showToast('Select valid .mp3, .ogg, .wav, or .m4a files.', 'error');
    }
    e.target.value = '';
  };

  return (
    <div
      className="finixx-radio-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Arcade Radio Deck"
      onClick={(e) => {
        if (e.target === e.currentTarget) setDrawerOpen(false);
      }}
    >
      <div className="finixx-radio-drawer">
        <div className="radio-drawer-header">
          <div>
            <h2>ARCADE RADIO DECK</h2>
            <p className="radio-subtext">
              Continuous BGM across all games — independent of in-game SFX mute.
            </p>
          </div>
          <button
            type="button"
            className="radio-close-btn"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close Radio Deck"
          >
            CLOSE
          </button>
        </div>

        <div className="radio-now-playing">
          <div className="radio-now-info">
            <span className="radio-station-tag">{currentTrack.station.toUpperCase()} · {currentTrack.bpm} BPM</span>
            <h3>{currentTrack.title}</h3>
            <p>{currentTrack.artist}</p>
            {currentTrack.credit && <small>{currentTrack.credit}</small>}
          </div>
          <div className="radio-transport">
            <button type="button" className="radio-ctrl-btn" onClick={prevTrack} aria-label="Previous Track">
              <i className="fas fa-backward-step" />
            </button>
            <button type="button" className="radio-ctrl-btn primary" onClick={togglePlay} aria-label={isPlaying ? 'Pause' : 'Play'}>
              <i className={`fas ${isPlaying ? 'fa-pause' : 'fa-play'}`} />
            </button>
            <button type="button" className="radio-ctrl-btn" onClick={nextTrack} aria-label="Next Track">
              <i className="fas fa-forward-step" />
            </button>
          </div>
        </div>

        <div className="radio-prefs-row">
          <label className="radio-vol-label">
            <span>BGM VOL ({Math.round(volume * 100)}%)</span>
            <input
              type="range"
              min={0}
              max={100}
              value={Math.round(volume * 100)}
              onChange={(e) => setVolume(Number(e.target.value) / 100)}
            />
          </label>
          <div className="radio-toggles">
            <button
              type="button"
              className={`radio-pill-btn ${isShuffled ? 'active' : ''}`}
              onClick={toggleShuffle}
            >
              SHUFFLE: {isShuffled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className={`radio-pill-btn ${autoMood ? 'active' : ''}`}
              onClick={toggleAutoMood}
              title="Automatically picks synthwave, 8-bit, or lofi based on the game"
            >
              AUTO-MOOD: {autoMood ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              className="radio-pill-btn accent"
              onClick={() => fileInputRef.current?.click()}
            >
              + LOAD LOCAL MP3S
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="audio/*,.mp3,.ogg,.wav,.m4a"
              multiple
              hidden
              onChange={handleFileChange}
            />
          </div>
        </div>

        <div className="radio-station-tabs">
          {RADIO_STATIONS.map((station) => (
            <button
              key={station.id}
              type="button"
              className={`radio-station-tab ${stationFilter === station.id ? 'active' : ''}`}
              onClick={() => setStationFilter(station.id)}
            >
              {station.label}
            </button>
          ))}
        </div>

        <div className="radio-track-list">
          {filteredTracks.length === 0 ? (
            <div className="radio-empty-msg">
              No custom MP3s queued yet. Click <strong>+ LOAD LOCAL MP3S</strong> above to queue Spectre, Blank, Sky High, Mortals, or any audio file from your device.
            </div>
          ) : (
            filteredTracks.map((track) => {
              const active = track.id === currentTrack.id;
              return (
                <div
                  key={track.id}
                  className={`radio-track-row ${active ? 'active' : ''}`}
                  onClick={() => selectTrack(track.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      selectTrack(track.id);
                    }
                  }}
                >
                  <div className="radio-track-left">
                    <span className="radio-track-state">
                      <i className={`fas ${active && isPlaying ? 'fa-volume-high' : 'fa-music'}`} />
                    </span>
                    <div>
                      <div className="radio-track-name">{track.title}</div>
                      <div className="radio-track-artist">{track.artist}</div>
                    </div>
                  </div>
                  <div className="radio-track-right">
                    <span className="radio-track-badge">{track.station.toUpperCase()}</span>
                    {track.station === 'custom' && (
                      <button
                        type="button"
                        className="radio-remove-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          removeCustomTrack(track.id);
                        }}
                        aria-label={`Remove ${track.title}`}
                      >
                        REMOVE
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="radio-ncs-guide">
          <div className="radio-ncs-heading">NCS BGM RADIO</div>
          <p>
            10 NoCopyrightSounds (NCS) tracks stream cleanly across all games. Use <strong>+ LOAD LOCAL MP3S</strong> to queue additional files from your device.
          </p>
        </div>
      </div>
    </div>
  );
}

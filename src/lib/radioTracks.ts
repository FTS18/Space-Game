export type RadioStationId = 'ncs' | 'custom';

export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  station: RadioStationId;
  bpm: number;
  sourceType: 'synth' | 'audio';
  src?: string;
  preset?: 'ncs-drive' | 'ncs-sky' | 'synth-drift' | 'chiptune-blitz' | 'lofi-focus';
  credit?: string;
}

export const RADIO_STATIONS: Array<{ id: 'all' | RadioStationId; label: string }> = [
  { id: 'all', label: 'ALL NCS' },
  { id: 'ncs', label: 'NCS CLASSICS' },
  { id: 'custom', label: 'MY MP3S' },
];

export const GAME_MOOD_PRESET: Record<string, string> = {
  'neon-drift': 'ncs-sky-high',
  'space-fire': 'ncs-mortals',
  pacman: 'ncs-nekozilla',
  'ping-pong': 'ncs-invincible',
  '2048': 'ncs-blank',
  ludo: 'ncs-on-and-on',
  'tic-tac-toe': 'ncs-symbolism',
  scribble: 'ncs-heroes-tonight',
};

export const BUILTIN_RADIO_TRACKS: RadioTrack[] = [
  {
    id: 'ncs-blank',
    title: 'Blank',
    artist: 'Disfigure',
    station: 'ncs',
    bpm: 140,
    sourceType: 'audio',
    src: '/assets/music/radio/blank.mp3',
    credit: 'Music provided by NoCopyrightSounds · Disfigure - Blank [NCS Release]',
  },
  {
    id: 'ncs-sky-high',
    title: 'Sky High',
    artist: 'Elektronomia',
    station: 'ncs',
    bpm: 128,
    sourceType: 'audio',
    src: '/assets/music/radio/sky-high.mp3',
    credit: 'Music provided by NoCopyrightSounds · Elektronomia - Sky High [NCS Release]',
  },
  {
    id: 'ncs-mortals',
    title: 'Mortals',
    artist: 'Warriyo feat. Laura Brehm',
    station: 'ncs',
    bpm: 128,
    sourceType: 'audio',
    src: '/assets/music/radio/mortals.mp3',
    credit: 'Music provided by NoCopyrightSounds · Warriyo - Mortals (feat. Laura Brehm) [NCS Release]',
  },
  {
    id: 'ncs-invincible',
    title: 'Invincible',
    artist: 'DEAF KEV',
    station: 'ncs',
    bpm: 100,
    sourceType: 'audio',
    src: '/assets/music/radio/invincible.mp3',
    credit: 'Music provided by NoCopyrightSounds · DEAF KEV - Invincible [NCS Release]',
  },
  {
    id: 'ncs-on-and-on',
    title: 'On & On',
    artist: 'Cartoon & Jéja feat. Daniel Levi',
    station: 'ncs',
    bpm: 174,
    sourceType: 'audio',
    src: '/assets/music/radio/on-and-on.mp3',
    credit: 'Music provided by NoCopyrightSounds · Cartoon, Jéja - On & On (feat. Daniel Levi) [NCS Release]',
  },
  {
    id: 'ncs-symbolism',
    title: 'Symbolism',
    artist: 'Electro-Light',
    station: 'ncs',
    bpm: 105,
    sourceType: 'audio',
    src: '/assets/music/radio/symbolism.mp3',
    credit: 'Music provided by NoCopyrightSounds · Electro-Light - Symbolism [NCS Release]',
  },
  {
    id: 'ncs-heroes-tonight',
    title: 'Heroes Tonight',
    artist: 'Janji feat. Johnning',
    station: 'ncs',
    bpm: 128,
    sourceType: 'audio',
    src: '/assets/music/radio/heroes-tonight.mp3',
    credit: 'Music provided by NoCopyrightSounds · Janji - Heroes Tonight (feat. Johnning) [NCS Release]',
  },
  {
    id: 'ncs-nekozilla',
    title: 'Nekozilla',
    artist: 'Different Heaven',
    station: 'ncs',
    bpm: 128,
    sourceType: 'audio',
    src: '/assets/music/radio/nekozilla.mp3',
    credit: 'Music provided by NoCopyrightSounds · Different Heaven - Nekozilla [NCS Release]',
  },
  {
    id: 'ncs-my-heart',
    title: 'My Heart',
    artist: 'Different Heaven & EH!DE',
    station: 'ncs',
    bpm: 140,
    sourceType: 'audio',
    src: '/assets/music/radio/my-heart.mp3',
    credit: 'Music provided by NoCopyrightSounds · Different Heaven & EH!DE - My Heart [NCS Release]',
  },
  {
    id: 'ncs-cradles',
    title: 'Cradles',
    artist: 'Sub Urban',
    station: 'ncs',
    bpm: 79,
    sourceType: 'audio',
    src: '/assets/music/radio/cradles.mp3',
    credit: 'Music provided by NoCopyrightSounds · Sub Urban - Cradles [NCS Release]',
  },
];

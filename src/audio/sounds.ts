import type { AudioPlayer } from 'expo-audio';
import { AppState } from 'react-native';

/**
 * expo-audio yerel modül: yüklü olan geliştirme build'inde yoksa require hata fırlatır.
 * O durumda oyun çökmesin, sessiz çalışsın.
 */
type AudioLib = typeof import('expo-audio');
let Audio: AudioLib | null = null;
try {
  Audio = require('expo-audio') as AudioLib;
} catch (e) {
  console.warn('[audio] expo-audio yüklenemedi', e);
  Audio = null;
}

/** Son ses hatası (teşhis için). Ayarlar ekranında geçici gösterebilirsin. */
let lastAudioError = '';
export const getAudioDebug = () => ({
  lib: !!Audio,
  pools: pools.size,
  music: !!music,
  modeSet,
  lastError: lastAudioError,
});
function logErr(tag: string, e: unknown) {
  lastAudioError = `${tag}: ${String((e as Error)?.message ?? e)}`;
  console.warn('[audio]', lastAudioError);
}

export type SoundName =
  | 'exit'
  | 'bump'
  | 'lifeLost'
  | 'win'
  | 'fail'
  | 'star'
  | 'click'
  | 'hint'
  | 'lifeGain';

/** Kombo: kaç çıkışta bir "Mükemmel!" yazısı çıkar. */
export const COMBO_PRAISE_EVERY = 5;
/** Kombo: ton en fazla kaç yarım ses yükselir. */
const COMBO_MAX_SEMITONES = 4;

export function comboRate(combo: number): number {
  const steps = Math.min(Math.max(combo - 1, 0), COMBO_MAX_SEMITONES);
  return Math.pow(2, steps / 12);
}

type Def = {
  sources: number[];
  voices: number;
  volume: number;
};

// Player sayısı düşürüldü (toplam 9 efekt + 1 müzik): zayıf cihazlarda decoder limiti için.
const DEFS: Partial<Record<SoundName, Def>> = {
  exit: {
    sources: [
      require('../../assets/audio/dalgaSesi.mp3'),
      require('../../assets/audio/dalgaSesi2.mp3'),
      require('../../assets/audio/dalgaSesi1.mp3'),
    ],
    voices: 3,
    volume: 0.1,
  },
  win: { sources: [require('../../assets/audio/level-complate.mp3')], voices: 1, volume: 1 },
  click: { sources: [require('../../assets/audio/click.mp3')], voices: 1, volume: 1 },
  hint: { sources: [require('../../assets/audio/hint.mp3')], voices: 1, volume: 0.8 },
  lifeGain: { sources: [require('../../assets/audio/power-up.mp3')], voices: 1, volume: 0.9 },
  bump: { sources: [require('../../assets/audio/ship_bump.mp3')], voices: 1, volume: 0.9 },
  // lifeLost: { sources: [require('../../assets/audio/life_lost.mp3')], voices: 1, volume: 0.9 },
  fail: { sources: [require('../../assets/audio/level_fail.mp3')], voices: 1, volume: 1 },
  // star: { sources: [require('../../assets/audio/star_1.mp3')], voices: 1, volume: 0.9 },
};

type Pool = { players: AudioPlayer[]; next: number; volume: number };
const pools = new Map<SoundName, Pool>();
const playerRates = new Map<AudioPlayer, number>();
let enabled = true;
let modeSet = false;
let modePending = false;

/** Ses modunu kurar. Başarısız olursa bir sonraki çağrıda tekrar dener. */
function ensureMode() {
  if (modeSet || modePending || !Audio) return;
  modePending = true;
  const mode = {
    playsInSilentMode: true,
    interruptionMode: 'mixWithOthers',
    interruptionModeAndroid: 'duckOthers',
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
    allowsRecording: false,
  };
  Promise.resolve(Audio.setAudioModeAsync(mode as any))
    .then(() => {
      modeSet = true;
    })
    .catch((e) => logErr('setAudioMode', e))
    .finally(() => {
      modePending = false;
    });
}

function destroyPool(name: SoundName) {
  const pool = pools.get(name);
  if (!pool) return;
  pool.players.forEach((p) => {
    playerRates.delete(p);
    try {
      p.remove();
    } catch {
      // yoksay
    }
  });
  pools.delete(name);
}

function poolFor(name: SoundName): Pool | null {
  const hit = pools.get(name);
  if (hit) return hit;
  const def = DEFS[name];
  if (!def || !Audio) return null;
  ensureMode();
  const players: AudioPlayer[] = [];
  try {
    for (let i = 0; i < def.voices; i++) {
      const p = Audio.createAudioPlayer(def.sources[i % def.sources.length]);
      p.volume = def.volume;
      players.push(p);
    }
  } catch (e) {
    logErr(`create:${name}`, e);
    players.forEach((p) => {
      try {
        p.remove();
      } catch {
        // yoksay
      }
    });
    return null;
  }
  const pool = { players, next: 0, volume: def.volume };
  pools.set(name, pool);
  return pool;
}

function applyRate(p: AudioPlayer, rate: number) {
  try {
    (p as unknown as { shouldCorrectPitch?: boolean }).shouldCorrectPitch = false;
  } catch {
    // yoksay
  }
  try {
    p.setPlaybackRate(rate);
  } catch {
    // yoksay
  }
}

/**
 * Arka plan müziği (loop). Efekt havuzlarından ayrı tek player.
 */
const MUSIC_SOURCE = require('../../assets/audio/bgm_loop.mp3');
const MUSIC_VOLUME = 0.08;
const MUSIC_DUCK_VOLUME = 0.04;
const DUCK_MS: Partial<Record<SoundName, number>> = { win: 2600, fail: 2200 };

let music: AudioPlayer | null = null;
let musicWanted = false;
let musicEnabled = true;
let duckTimer: ReturnType<typeof setTimeout> | null = null;
let appStateHooked = false;

function musicPlayer(): AudioPlayer | null {
  if (music) return music;
  if (!Audio) return null;
  ensureMode();
  try {
    const p = Audio.createAudioPlayer(MUSIC_SOURCE);
    p.loop = true;
    p.volume = MUSIC_VOLUME;
    music = p;
    return p;
  } catch (e) {
    logErr('create:music', e);
    return null;
  }
}

function musicShouldPlay() {
  return musicEnabled && musicWanted && AppState.currentState !== 'background' && AppState.currentState !== 'inactive';
}

function syncMusic() {
  try {
    if (musicShouldPlay()) {
      const p = musicPlayer();
      if (p) p.play();
    } else if (music?.playing) {
      music.pause();
    }
  } catch (e) {
    logErr('music', e);
    // bozulduysa bir sonraki denemede yeniden oluşturulsun
    try {
      music?.remove();
    } catch {
      // yoksay
    }
    music = null;
  }
}

function hookAppState() {
  if (appStateHooked) return;
  appStateHooked = true;
  try {
    AppState.addEventListener('change', syncMusic);
  } catch {
    // yoksay
  }
}

function duckMusic(ms: number) {
  if (!music) return;
  try {
    music.volume = MUSIC_DUCK_VOLUME;
    if (duckTimer) clearTimeout(duckTimer);
    duckTimer = setTimeout(() => {
      duckTimer = null;
      try {
        if (music) music.volume = MUSIC_VOLUME;
      } catch {
        // yoksay
      }
    }, ms);
  } catch {
    // yoksay
  }
}

export function startMusic() {
  musicWanted = true;
  hookAppState();
  syncMusic();
}

export function stopMusic() {
  musicWanted = false;
  syncMusic();
}

export function setMusicEnabled(on: boolean) {
  musicEnabled = on;
  syncMusic();
}
export const isMusicEnabled = () => musicEnabled;

/**
 * Açılışta bir kez çağır. Player'lar aynı anda değil, sırayla (aralıklı) oluşturulur:
 * zayıf cihazlarda toplu decoder açılışı hata veriyor olabilir.
 */
export function preloadSounds() {
  ensureMode();
  const names = Object.keys(DEFS) as SoundName[];
  let delay = 0;
  names.forEach((n) => {
    setTimeout(() => {
      try {
        poolFor(n);
      } catch (e) {
        logErr(`preload:${n}`, e);
      }
    }, delay);
    delay += 120;
  });
  setTimeout(() => {
    try {
      musicPlayer();
    } catch (e) {
      logErr('preload:music', e);
    }
  }, delay);
}

export function playSound(name: SoundName, rate = 1) {
  if (!enabled) return;
  try {
    const pool = poolFor(name);
    if (!pool) return;
    const p = pool.players[pool.next++ % pool.players.length];
    if ((playerRates.get(p) ?? 1) !== rate) {
      applyRate(p, rate);
      playerRates.set(p, rate);
    }
    p.seekTo(0);
    p.play();
    const duck = DUCK_MS[name];
    if (duck) duckMusic(duck);
  } catch (e) {
    logErr(`play:${name}`, e);
    destroyPool(name); // bozulan havuz bir sonraki çağrıda yeniden kurulsun
  }
}

export function setSoundEnabled(on: boolean) {
  enabled = on;
}
export const isSoundEnabled = () => enabled;
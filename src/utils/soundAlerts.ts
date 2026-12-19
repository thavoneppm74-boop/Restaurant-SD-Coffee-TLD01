import type { LanguageCode } from '../types/cafe';

let sharedAudioCtx: AudioContext | null = null;
let unlockListenersInstalled = false;
let audioUnlocked = false;
let lastOnlineSoundAt = 0;
let lastNewSoundAt = 0;
let lastReadySoundAt = 0;
type SoundKind = 'online' | 'new' | 'ready';
let pendingRetrySound: { kind: SoundKind; lang: LanguageCode; text?: string } | null = null;

type ToneSpec = {
  freq: number;
  delayMs: number;
  durationMs: number;
  type?: OscillatorType;
  gain?: number;
};

// 1. Online Order / Booking Alert: distinct warm 4-note ascending chime
const ONLINE_ORDER_NOTES: ToneSpec[] = [
  { freq: 523.25, delayMs: 0, durationMs: 140, type: 'sine', gain: 0.44 },
  { freq: 659.25, delayMs: 120, durationMs: 140, type: 'sine', gain: 0.46 },
  { freq: 783.99, delayMs: 240, durationMs: 160, type: 'sine', gain: 0.48 },
  { freq: 1046.5, delayMs: 380, durationMs: 420, type: 'triangle', gain: 0.42 },
];

// 2. Kitchen / KDS Incoming Ticket Alert: punchy double-beep kitchen pass tone
const NEW_ORDER_NOTES: ToneSpec[] = [
  { freq: 440.0, delayMs: 0, durationMs: 140, type: 'triangle', gain: 0.48 },
  { freq: 587.33, delayMs: 130, durationMs: 170, type: 'triangle', gain: 0.5 },
  { freq: 880.0, delayMs: 310, durationMs: 150, type: 'triangle', gain: 0.48 },
  { freq: 880.0, delayMs: 490, durationMs: 260, type: 'triangle', gain: 0.46 },
];

// 3. Order Ready to Serve Alert: crisp high service bell triad
const ORDER_READY_NOTES: ToneSpec[] = [
  { freq: 1046.5, delayMs: 0, durationMs: 160, type: 'sine', gain: 0.46 },
  { freq: 1318.51, delayMs: 140, durationMs: 180, type: 'sine', gain: 0.48 },
  { freq: 1567.98, delayMs: 300, durationMs: 360, type: 'sine', gain: 0.5 },
  { freq: 1567.98, delayMs: 600, durationMs: 340, type: 'sine', gain: 0.44 },
];

let cachedOnlineOrderWavUrl: string | null = null;
let cachedNewOrderWavUrl: string | null = null;
let cachedReadyOrderWavUrl: string | null = null;

function buildChimeWavDataUrl(notes: ToneSpec[]): string {
  const sampleRate = 22050;
  const maxEndMs = Math.max(...notes.map((n) => n.delayMs + n.durationMs)) + 60;
  const numSamples = Math.ceil((maxEndMs / 1000) * sampleRate);
  const samples = new Float32Array(numSamples);

  for (const note of notes) {
    const startIdx = Math.floor((note.delayMs / 1000) * sampleRate);
    const len = Math.floor((note.durationMs / 1000) * sampleRate);
    const amp = note.gain ?? 0.45;
    for (let i = 0; i < len && startIdx + i < numSamples; i++) {
      const t = i / sampleRate;
      const envAttack = Math.min(1, i / (sampleRate * 0.015));
      const envDecay = Math.pow(1 - i / len, 1.5);
      const wave =
        note.type === 'triangle'
          ? (2 / Math.PI) * Math.asin(Math.sin(2 * Math.PI * note.freq * t))
          : Math.sin(2 * Math.PI * note.freq * t);
      samples[startIdx + i] += wave * amp * envAttack * envDecay;
    }
  }

  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) {
      view.setUint8(offset + i, s.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-0.98, Math.min(0.98, samples[i]));
    view.setInt16(44 + i * 2, Math.round(clamped * 32767), true);
  }

  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return `data:audio/wav;base64,${btoa(binary)}`;
}

function getWavUrl(kind: SoundKind): string {
  if (kind === 'online') {
    if (!cachedOnlineOrderWavUrl) cachedOnlineOrderWavUrl = buildChimeWavDataUrl(ONLINE_ORDER_NOTES);
    return cachedOnlineOrderWavUrl;
  }
  if (kind === 'new') {
    if (!cachedNewOrderWavUrl) cachedNewOrderWavUrl = buildChimeWavDataUrl(NEW_ORDER_NOTES);
    return cachedNewOrderWavUrl;
  }
  if (!cachedReadyOrderWavUrl) cachedReadyOrderWavUrl = buildChimeWavDataUrl(ORDER_READY_NOTES);
  return cachedReadyOrderWavUrl;
}

function getOrCreateAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextCtor();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

export async function unlockSoundAudio(): Promise<boolean> {
  const ctx = getOrCreateAudioCtx();
  if (!ctx) return false;
  try {
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (ctx.state === 'running' && !audioUnlocked) {
      // Play a silent 1-sample buffer to ensure iOS/Safari/Chrome hardware audio stays awake
      const silentBuffer = ctx.createBuffer(1, 1, 22050);
      const source = ctx.createBufferSource();
      source.buffer = silentBuffer;
      source.connect(ctx.destination);
      source.start(0);
      audioUnlocked = true;
    } else if (ctx.state === 'running') {
      audioUnlocked = true;
    }

    if (audioUnlocked && pendingRetrySound) {
      const queued = pendingRetrySound;
      pendingRetrySound = null;
      if (queued.kind === 'online') {
        playOnlineOrderSound(queued.lang, queued.text, { force: true });
      } else if (queued.kind === 'new') {
        playNewOrderSound(queued.lang, queued.text, { force: true });
      } else {
        playOrderReadySound(queued.lang, queued.text, { force: true });
      }
    }
    return ctx.state === 'running';
  } catch {
    return false;
  }
}

export function installAudioUnlockListeners(): void {
  if (typeof window === 'undefined' || unlockListenersInstalled) return;
  unlockListenersInstalled = true;
  const handleGesture = () => {
    void unlockSoundAudio();
  };
  const events: Array<keyof WindowEventMap> = ['pointerdown', 'touchstart', 'keydown', 'click'];
  for (const ev of events) {
    window.addEventListener(ev, handleGesture, { passive: true, capture: true });
  }
}

installAudioUnlockListeners();

async function playWavFallback(kind: SoundKind): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return false;
  try {
    const audio = new Audio(getWavUrl(kind));
    audio.volume = 1;
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

async function playToneSequence(notes: ToneSpec[], fallbackKind: SoundKind): Promise<boolean> {
  const ctx = getOrCreateAudioCtx();
  if (ctx) {
    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (ctx.state === 'running') {
        const now = ctx.currentTime + 0.015;
        for (const n of notes) {
          const osc = ctx.createOscillator();
          const gainNode = ctx.createGain();
          osc.type = n.type || 'sine';
          osc.frequency.setValueAtTime(n.freq, now + n.delayMs / 1000);
          const start = now + n.delayMs / 1000;
          const end = start + n.durationMs / 1000;
          const peak = n.gain ?? 0.45;
          gainNode.gain.setValueAtTime(0.001, start);
          gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.018);
          gainNode.gain.exponentialRampToValueAtTime(0.001, end);
          osc.connect(gainNode);
          gainNode.connect(ctx.destination);
          osc.start(start);
          osc.stop(end + 0.02);
        }
        audioUnlocked = true;
        return true;
      }
    } catch {
      // fall through to HTMLAudio fallback
    }
  }
  return playWavFallback(fallbackKind);
}

function speakCue(text: string, lang: LanguageCode) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    const voices = synth.getVoices();
    const targetPrefix = lang === 'lo' ? 'lo' : 'en';
    const hasMatchingVoice = voices.some((v) => v.lang.toLowerCase().startsWith(targetPrefix));
    // Skip speechSynthesis on systems without Lao TTS voice so it doesn't stall or stay silent
    if (lang === 'lo' && voices.length > 0 && !hasMatchingVoice) {
      return;
    }
    if (synth.speaking || synth.pending) {
      synth.cancel();
    }
    window.setTimeout(() => {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = lang === 'lo' ? 'lo-LA' : 'en-US';
        utter.rate = 1.0;
        utter.volume = 0.95;
        synth.speak(utter);
      } catch {
        // ignore speech errors
      }
    }, 60);
  } catch {
    // ignore speech errors
  }
}

export function playOnlineOrderSound(
  lang: LanguageCode = 'lo',
  customAnnouncement?: string,
  options?: { force?: boolean },
) {
  const nowMs = Date.now();
  if (!options?.force && nowMs - lastOnlineSoundAt < 900) return;
  lastOnlineSoundAt = nowMs;

  void playToneSequence(ONLINE_ORDER_NOTES, 'online').then((played) => {
    if (!played) {
      pendingRetrySound = { kind: 'online', lang, text: customAnnouncement };
    }
  });
  const msg = customAnnouncement || (lang === 'lo' ? 'ມີອໍເດີອອນລາຍໃໝ່ເຂົ້າມາ' : 'New online order received');
  window.setTimeout(() => speakCue(msg, lang), 540);
}

export function playNewOrderSound(
  lang: LanguageCode = 'lo',
  customAnnouncement?: string,
  options?: { force?: boolean },
) {
  const nowMs = Date.now();
  if (!options?.force && nowMs - lastNewSoundAt < 900) return;
  lastNewSoundAt = nowMs;

  void playToneSequence(NEW_ORDER_NOTES, 'new').then((played) => {
    if (!played) {
      pendingRetrySound = { kind: 'new', lang, text: customAnnouncement };
    }
  });
  const msg = customAnnouncement || (lang === 'lo' ? 'ມີອໍເດີໃໝ່ສົ່ງເຂົ້າຄົວ' : 'New kitchen ticket received');
  window.setTimeout(() => speakCue(msg, lang), 520);
}

export function playOrderReadySound(
  lang: LanguageCode = 'lo',
  customAnnouncement?: string,
  options?: { force?: boolean },
) {
  const nowMs = Date.now();
  if (!options?.force && nowMs - lastReadySoundAt < 900) return;
  lastReadySoundAt = nowMs;

  void playToneSequence(ORDER_READY_NOTES, 'ready').then((played) => {
    if (!played) {
      pendingRetrySound = { kind: 'ready', lang, text: customAnnouncement };
    }
  });
  const msg = customAnnouncement || (lang === 'lo' ? 'ອໍເດີແຕ່ງສຳເລັດ ພ້ອມເສີບແລ້ວ' : 'Order is ready to serve');
  window.setTimeout(() => speakCue(msg, lang), 540);
}

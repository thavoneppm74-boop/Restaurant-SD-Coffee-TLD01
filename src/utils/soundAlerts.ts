import type { LanguageCode } from '../types/cafe';

let sharedAudioCtx: AudioContext | null = null;

function getAudioCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  try {
    const AudioContextCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioContextCtor();
    }
    if (sharedAudioCtx.state === 'suspended') {
      void sharedAudioCtx.resume();
    }
    return sharedAudioCtx;
  } catch {
    return null;
  }
}

function playToneSequence(notes: { freq: number; delayMs: number; durationMs: number; type?: OscillatorType; gain?: number }[]) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const n of notes) {
    try {
      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();
      osc.type = n.type || 'sine';
      osc.frequency.setValueAtTime(n.freq, now + n.delayMs / 1000);
      const start = now + n.delayMs / 1000;
      const end = start + n.durationMs / 1000;
      const peak = n.gain ?? 0.22;
      gainNode.gain.setValueAtTime(0.001, start);
      gainNode.gain.exponentialRampToValueAtTime(peak, start + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.001, end);
      osc.connect(gainNode);
      gainNode.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    } catch {
      // ignore blocked audio context before user gesture
    }
  }
}

function speakCue(text: string, lang: LanguageCode) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    const synth = window.speechSynthesis;
    if (!synth) return;
    synth.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = lang === 'lo' ? 'lo-LA' : 'en-US';
    utter.rate = 1.02;
    utter.volume = 0.85;
    synth.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export function playNewOrderSound(lang: LanguageCode = 'lo', customAnnouncement?: string) {
  // Bright 2-note doorbell chime (E5 -> G#5 -> B5)
  playToneSequence([
    { freq: 659.25, delayMs: 0, durationMs: 170, type: 'triangle', gain: 0.24 },
    { freq: 830.61, delayMs: 140, durationMs: 190, type: 'triangle', gain: 0.26 },
    { freq: 987.77, delayMs: 280, durationMs: 320, type: 'sine', gain: 0.24 },
  ]);
  const msg = customAnnouncement || (lang === 'lo' ? 'ມີອໍເດີໃໝ່ເຂົ້າມາ' : 'New order received');
  setTimeout(() => speakCue(msg, lang), 380);
}

export function playOrderReadySound(lang: LanguageCode = 'lo', customAnnouncement?: string) {
  // Distinct crisp double-bell kitchen ready alert (C6 -> E6 -> G6)
  playToneSequence([
    { freq: 1046.5, delayMs: 0, durationMs: 160, type: 'sine', gain: 0.25 },
    { freq: 1318.51, delayMs: 150, durationMs: 180, type: 'sine', gain: 0.28 },
    { freq: 1567.98, delayMs: 320, durationMs: 360, type: 'triangle', gain: 0.24 },
  ]);
  const msg = customAnnouncement || (lang === 'lo' ? 'ອໍເດີແຕ່ງສຳເລັດ ພ້ອມເສີບແລ້ວ' : 'Order is ready to serve');
  setTimeout(() => speakCue(msg, lang), 420);
}

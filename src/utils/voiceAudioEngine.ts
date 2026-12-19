import type { MicDistanceMode } from '../types/cafe';

const INPUT_SAMPLE_RATE = 16000;
const OUTPUT_SAMPLE_RATE = 24000;
const PREROLL_SECONDS = 1.25;
const PREROLL_MAX_SAMPLES = Math.round(INPUT_SAMPLE_RATE * PREROLL_SECONDS); // 20,000 samples

export interface VoiceAudioCallbacks {
  onSpeechDetected?: (pcm16: Int16Array, mimeType: string) => void;
  onLiveAudioChunk?: (base64Pcm16: string) => void;
  onSpeakingStateChange?: (isUserSpeaking: boolean) => void;
  onAssistantPlaybackChange?: (isAssistantPlaying: boolean) => void;
  onBargeIn?: () => void;
  onNoiseFloorUpdate?: (rms: number) => void;
}

export function getMicDistanceGain(mode: MicDistanceMode): number {
  switch (mode) {
    case 'near':
      return 1.05;
    case 'far':
      return 3.15;
    case 'medium':
    default:
      return 1.85;
  }
}

function downsampleTo16k(input: Float32Array, sourceRate: number): Float32Array {
  if (sourceRate === INPUT_SAMPLE_RATE) return input;
  const ratio = sourceRate / INPUT_SAMPLE_RATE;
  const outLen = Math.max(1, Math.floor(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    let count = 0;
    for (let j = start; j < end; j += 1) {
      sum += input[j];
      count += 1;
    }
    out[i] = count > 0 ? sum / count : input[start] || 0;
  }
  return out;
}

function floatToInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    out[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }
  return out;
}

export function encodeInt16ToBase64(pcm16: Int16Array): string {
  const bytes = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function encodePcm16AsWavBase64(pcm16: Int16Array, sampleRate = INPUT_SAMPLE_RATE): string {
  const byteLen = pcm16.byteLength;
  const buffer = new ArrayBuffer(44 + byteLen);
  const view = new DataView(buffer);

  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i += 1) view.setUint8(offset + i, s.charCodeAt(i));
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + byteLen, true);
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
  view.setUint32(40, byteLen, true);

  new Uint8Array(buffer, 44).set(new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength));
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Low-latency bidirectional audio engine:
 * - Pre-unlocked 24kHz Output AudioContext created synchronously on user click (never blocked by autoplay!)
 * - Continuous 16kHz PCM frame streaming in Live Mode (2048 buffer = ~42ms, instant server VAD)
 * - 1.25s continuous ring pre-roll buffer flushed automatically upon voice wake-up
 * - Tactile feedback chimes + gapless 24kHz PCM & WAV playback with barge-in queue flush
 */
export class VoiceAudioEngine {
  private callbacks: VoiceAudioCallbacks;
  private stream: MediaStream | null = null;
  private captureCtx: AudioContext | null = null;
  private playbackCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private isCapturing = false;
  private isSleepingMode = false;
  private liveStreamActive = false;

  // Ring pre-roll buffer (circular Int16 buffer)
  private preRollBuffer = new Int16Array(PREROLL_MAX_SAMPLES);
  private preRollWritePos = 0;
  private preRollFilled = 0;

  // Utterance VAD assembly
  private ambientNoiseFloor = 0.011;
  private inSpeech = false;
  private speechFrames: Int16Array[] = [];
  private speechStartMs = 0;
  private lastVoiceActivityMs = 0;
  private bargeInCooldownMs = 0;

  // 24kHz Playback queue
  private nextPlaybackTime = 0;
  private activeSources: Set<AudioBufferSourceNode> = new Set();
  private playbackIdleTimer: number | null = null;
  private currentPlaybackEndedResolvers: Array<() => void> = [];

  constructor(callbacks: VoiceAudioCallbacks) {
    this.callbacks = callbacks;
  }

  public setCallbacks(cb: VoiceAudioCallbacks) {
    this.callbacks = cb;
  }

  /**
   * Call synchronously inside any click/tap handler so Chrome/Safari/Edge unlocks 24kHz speaker output forever.
   */
  public unlockPlaybackAudio(): AudioContext {
    const ctx = this.ensurePlaybackCtx();
    try {
      const silent = ctx.createBuffer(1, 1, ctx.sampleRate);
      const src = ctx.createBufferSource();
      src.buffer = silent;
      src.connect(ctx.destination);
      src.start(0);
    } catch {
      // ignore if already running
    }
    return ctx;
  }

  public playCueChime(kind: 'wake' | 'added' | 'alert' | 'sleep' = 'wake') {
    try {
      const ctx = this.ensurePlaybackCtx();
      const now = ctx.currentTime;
      const playTone = (freq: number, startOffset: number, dur: number, vol = 0.09) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(0.0001, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(vol, now + startOffset + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffset + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + dur + 0.02);
      };

      if (kind === 'wake') {
        playTone(587.33, 0, 0.09, 0.08); // D5
        playTone(880, 0.08, 0.14, 0.09); // A5
      } else if (kind === 'added') {
        playTone(783.99, 0, 0.08, 0.07); // G5
      } else if (kind === 'alert') {
        playTone(659.25, 0, 0.11, 0.1);
        playTone(880, 0.12, 0.12, 0.11);
        playTone(1046.5, 0.25, 0.16, 0.1);
      } else {
        playTone(659.25, 0, 0.09, 0.06);
        playTone(440, 0.09, 0.15, 0.05);
      }
    } catch {
      // ignore if audio context unavailable
    }
  }

  public setSleepMode(sleeping: boolean) {
    this.isSleepingMode = sleeping;
    if (!sleeping && this.liveStreamActive) {
      // Immediately flush recent 1.25s pre-roll into Live WS so wake phrase + command are captured intact
      const preRoll = this.drainPreRollCopy();
      if (preRoll.length > 0) {
        this.callbacks.onLiveAudioChunk?.(encodeInt16ToBase64(preRoll));
      }
    }
  }

  public setLiveStreamActive(active: boolean) {
    this.liveStreamActive = active;
  }

  public setMicDistance(mode: MicDistanceMode) {
    if (this.gainNode && this.captureCtx) {
      this.gainNode.gain.setTargetAtTime(getMicDistanceGain(mode), this.captureCtx.currentTime, 0.04);
    }
  }

  public async startCapture(micDistance: MicDistanceMode): Promise<void> {
    this.unlockPlaybackAudio();
    if (this.isCapturing) {
      this.setMicDistance(micDistance);
      return;
    }

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    const source = ctx.createMediaStreamSource(stream);
    const gain = ctx.createGain();
    gain.gain.value = getMicDistanceGain(micDistance);

    // 2048 buffer = ~42ms latency per chunk (twice as fast as 4096!)
    const processor = ctx.createScriptProcessor(2048, 1, 1);
    const silentSink = ctx.createGain();
    silentSink.gain.value = 0;

    source.connect(gain);
    gain.connect(processor);
    processor.connect(silentSink);
    silentSink.connect(ctx.destination);

    this.stream = stream;
    this.captureCtx = ctx;
    this.gainNode = gain;
    this.processorNode = processor;
    this.isCapturing = true;
    this.preRollWritePos = 0;
    this.preRollFilled = 0;

    processor.onaudioprocess = (ev) => {
      if (!this.isCapturing) return;
      const raw = ev.inputBuffer.getChannelData(0);
      const down = downsampleTo16k(raw, ctx.sampleRate);
      const pcm16 = floatToInt16(down);
      this.processIncomingPcm16(pcm16);
    };
  }

  public stopCapture() {
    this.isCapturing = false;
    this.inSpeech = false;
    this.speechFrames = [];
    this.callbacks.onSpeakingStateChange?.(false);

    if (this.processorNode) {
      this.processorNode.disconnect();
      this.processorNode.onaudioprocess = null;
      this.processorNode = null;
    }
    if (this.gainNode) {
      this.gainNode.disconnect();
      this.gainNode = null;
    }
    if (this.captureCtx) {
      void this.captureCtx.close();
      this.captureCtx = null;
    }
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
  }

  private appendPreRoll(samples: Int16Array) {
    for (let i = 0; i < samples.length; i += 1) {
      this.preRollBuffer[this.preRollWritePos] = samples[i];
      this.preRollWritePos = (this.preRollWritePos + 1) % PREROLL_MAX_SAMPLES;
      if (this.preRollFilled < PREROLL_MAX_SAMPLES) {
        this.preRollFilled += 1;
      }
    }
  }

  private drainPreRollCopy(): Int16Array {
    if (this.preRollFilled === 0) return new Int16Array(0);
    const out = new Int16Array(this.preRollFilled);
    const start = this.preRollFilled === PREROLL_MAX_SAMPLES ? this.preRollWritePos : 0;
    for (let i = 0; i < this.preRollFilled; i += 1) {
      out[i] = this.preRollBuffer[(start + i) % PREROLL_MAX_SAMPLES];
    }
    return out;
  }

  private processIncomingPcm16(pcm16: Int16Array) {
    let sumSq = 0;
    for (let i = 0; i < pcm16.length; i += 1) {
      const s = pcm16[i] / 32768;
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, pcm16.length));
    const now = Date.now();

    if (!this.inSpeech) {
      this.ambientNoiseFloor = Math.max(0.006, Math.min(0.055, this.ambientNoiseFloor * 0.94 + rms * 0.06));
      this.callbacks.onNoiseFloorUpdate?.(this.ambientNoiseFloor);
    }

    const speechThreshold = Math.max(0.02, this.ambientNoiseFloor * 2.35);
    // Snappy 480ms silence hangover so REST commands & backup sleep-wake react rapidly
    const hangoverMs = 480;

    // Continuous streaming in Live Mode (sending silence gaps lets Gemini Live's server-side VAD trigger end-of-turn in ~250ms!)
    if (this.liveStreamActive && !this.isSleepingMode) {
      this.callbacks.onLiveAudioChunk?.(encodeInt16ToBase64(pcm16));
    }

    if (rms >= speechThreshold) {
      // Instant barge-in when owner interrupts assistant playback
      if (this.activeSources.size > 0 && rms >= speechThreshold * 1.3 && now - this.bargeInCooldownMs > 450) {
        this.bargeInCooldownMs = now;
        this.stopAllPlayback();
        this.callbacks.onBargeIn?.();
      }

      if (!this.inSpeech) {
        this.inSpeech = true;
        this.speechStartMs = now;
        this.callbacks.onSpeakingStateChange?.(true);
        const preRoll = this.drainPreRollCopy();
        this.speechFrames = preRoll.length > 0 ? [preRoll, pcm16] : [pcm16];
      } else {
        this.speechFrames.push(pcm16);
      }
      this.lastVoiceActivityMs = now;
    } else if (this.inSpeech) {
      this.speechFrames.push(pcm16);
      const silenceElapsed = now - this.lastVoiceActivityMs;
      const totalElapsed = now - this.speechStartMs;

      if (silenceElapsed >= hangoverMs || totalElapsed >= 10000) {
        this.flushCapturedUtterance();
      }
    }

    this.appendPreRoll(pcm16);
  }

  private flushCapturedUtterance() {
    this.inSpeech = false;
    this.callbacks.onSpeakingStateChange?.(false);

    const frames = this.speechFrames;
    this.speechFrames = [];
    if (frames.length === 0) return;

    let totalSamples = 0;
    for (const f of frames) totalSamples += f.length;

    if (totalSamples < 4800) return;

    const merged = new Int16Array(totalSamples);
    let offset = 0;
    for (const f of frames) {
      merged.set(f, offset);
      offset += f.length;
    }

    this.callbacks.onSpeechDetected?.(merged, 'audio/wav');
  }

  private ensurePlaybackCtx(): AudioContext {
    if (!this.playbackCtx || this.playbackCtx.state === 'closed') {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.playbackCtx = new AudioCtx({ sampleRate: OUTPUT_SAMPLE_RATE });
      this.nextPlaybackTime = this.playbackCtx.currentTime;
    }
    if (this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume();
    }
    return this.playbackCtx;
  }

  public enqueuePcm24kBase64(base64Pcm: string, sampleRate = OUTPUT_SAMPLE_RATE) {
    if (!base64Pcm) return;
    const ctx = this.ensurePlaybackCtx();
    const bin = atob(base64Pcm);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    const pcm16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
    if (pcm16.length === 0) return;

    const floats = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i += 1) floats[i] = pcm16[i] / 32768;

    const buffer = ctx.createBuffer(1, floats.length, sampleRate);
    buffer.copyToChannel(floats, 0);

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);

    const now = ctx.currentTime;
    if (this.nextPlaybackTime < now + 0.015) {
      this.nextPlaybackTime = now + 0.015;
    }
    const startAt = this.nextPlaybackTime;
    this.nextPlaybackTime = startAt + buffer.duration;

    this.activeSources.add(src);
    this.callbacks.onAssistantPlaybackChange?.(true);

    if (this.playbackIdleTimer !== null) {
      window.clearTimeout(this.playbackIdleTimer);
      this.playbackIdleTimer = null;
    }

    src.onended = () => {
      this.activeSources.delete(src);
      if (this.activeSources.size === 0) {
        this.playbackIdleTimer = window.setTimeout(() => {
          if (this.activeSources.size === 0) {
            this.callbacks.onAssistantPlaybackChange?.(false);
            const resolvers = this.currentPlaybackEndedResolvers.splice(0);
            resolvers.forEach((r) => r());
          }
        }, 90);
      }
    };

    src.start(startAt);
  }

  public stopAllPlayback() {
    for (const src of this.activeSources) {
      try {
        src.stop();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (this.playbackCtx) {
      this.nextPlaybackTime = this.playbackCtx.currentTime;
    }
    this.callbacks.onAssistantPlaybackChange?.(false);
    if ('speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    const resolvers = this.currentPlaybackEndedResolvers.splice(0);
    resolvers.forEach((r) => r());
  }

  public waitForPlaybackIdle(): Promise<void> {
    if (this.activeSources.size === 0 && !('speechSynthesis' in window && window.speechSynthesis.speaking)) {
      return Promise.resolve();
    }
    return new Promise((resolve) => {
      this.currentPlaybackEndedResolvers.push(resolve);
      window.setTimeout(() => resolve(), 9000);
    });
  }

  public destroy() {
    this.stopCapture();
    this.stopAllPlayback();
    if (this.playbackCtx && this.playbackCtx.state !== 'closed') {
      void this.playbackCtx.close();
      this.playbackCtx = null;
    }
  }
}

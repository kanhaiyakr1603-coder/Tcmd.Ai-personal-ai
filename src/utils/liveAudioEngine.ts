/**
 * Real-time PCM16 audio capture (16 kHz) & gapless playback (24 kHz) engine for Sonal Gemini Live API.
 * Pure PCM math functions are exported for deterministic Node unit testing.
 */

export const LIVE_INPUT_SAMPLE_RATE = 16000;
export const LIVE_OUTPUT_SAMPLE_RATE = 24000;

/**
 * Downsamples (or copies) mono Float32 PCM audio [-1, 1] into 16-bit little-endian signed Int16 PCM
 * at the requested target sample rate (default 16 kHz for Gemini Live input).
 */
export function downsampleFloat32ToInt16(
  input: Float32Array,
  inputSampleRate: number,
  targetSampleRate = LIVE_INPUT_SAMPLE_RATE
): Int16Array {
  if (input.length === 0) return new Int16Array(0);
  const safeInputRate = inputSampleRate > 0 ? inputSampleRate : targetSampleRate;
  const ratio = safeInputRate / targetSampleRate;

  if (Math.abs(ratio - 1) < 0.001) {
    const out = new Int16Array(input.length);
    for (let i = 0; i < input.length; i++) {
      const clamped = Math.max(-1, Math.min(1, input[i]));
      out[i] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    }
    return out;
  }

  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const out = new Int16Array(outputLength);
  let offsetResult = 0;
  let offsetBuffer = 0;

  while (offsetResult < outputLength) {
    const nextOffsetBuffer = Math.min(input.length, Math.round((offsetResult + 1) * ratio));
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer; i++) {
      accum += input[i];
      count++;
    }
    const sample = count > 0 ? accum / count : 0;
    const clamped = Math.max(-1, Math.min(1, sample));
    out[offsetResult] = clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }

  return out;
}

/**
 * Converts a 16-bit PCM Int16Array (little-endian) to Base64 string.
 * Works identically in both browser (btoa) and Node (Buffer).
 */
export function int16ToBase64(samples: Int16Array): string {
  const bytes = new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
  if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

/**
 * Decodes a Base64 PCM16 little-endian audio payload into Int16Array.
 */
export function base64ToInt16(base64: string): Int16Array {
  if (!base64) return new Int16Array(0);
  let bytes: Uint8Array;
  if (typeof Buffer !== 'undefined' && typeof atob === 'undefined') {
    const buf = Buffer.from(base64, 'base64');
    bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  } else {
    const binary = atob(base64);
    bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
  }
  const usableBytes = bytes.byteLength - (bytes.byteLength % 2);
  const view = new DataView(bytes.buffer, bytes.byteOffset, usableBytes);
  const samples = new Int16Array(usableBytes / 2);
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(i * 2, true);
  }
  return samples;
}

/**
 * Converts Int16 PCM samples into normalized Float32 [-1, 1] for Web Audio AudioBuffer playback.
 */
export function int16ToFloat32(samples: Int16Array): Float32Array {
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] / 32768;
  }
  return out;
}

/**
 * Computes normalized audio energy level [0..1] for responsive UI waveform/star animation.
 */
export function computeRmsLevel(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < samples.length; i++) {
    sumSq += samples[i] * samples[i];
  }
  const rms = Math.sqrt(sumSq / samples.length);
  return Math.min(1, Math.max(0, rms * 3.5));
}

export interface LiveAudioCallbacks {
  onMicPcmBase64: (base64Pcm16k: string, level: number) => void;
  onPlaybackStart?: () => void;
  onPlaybackIdle?: () => void;
  onPlaybackLevel?: (level: number) => void;
}

/**
 * Browser Web Audio engine managing:
 * - 16 kHz mono microphone capture with echo cancellation & noise suppression
 * - 24 kHz gapless scheduled AudioBuffer playback queue
 * - Instant barge-in interruption (stops all queued & playing nodes cleanly)
 * - Master volume + speaking playback rate controls
 * - Guaranteed teardown of all MediaStreamTracks & AudioContexts
 */
export class LiveAudioController {
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private gainNode: GainNode | null = null;
  private mediaStream: MediaStream | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processorNode: ScriptProcessorNode | null = null;
  private activeSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private muted = false;
  private volume = 0.9;
  private playbackRate = 1.0;
  private isPlaying = false;
  private callbacks: LiveAudioCallbacks;

  constructor(callbacks: LiveAudioCallbacks) {
    this.callbacks = callbacks;
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    if (this.gainNode && this.outputCtx) {
      this.gainNode.gain.setTargetAtTime(this.volume, this.outputCtx.currentTime, 0.02);
    }
  }

  setPlaybackRate(rate: number): void {
    this.playbackRate = Math.max(0.75, Math.min(1.4, rate));
  }

  async start(options: { deviceId?: string; volume?: number; playbackRate?: number; muted?: boolean } = {}): Promise<void> {
    if (options.volume !== undefined) this.volume = Math.max(0, Math.min(1, options.volume));
    if (options.playbackRate !== undefined) this.playbackRate = Math.max(0.75, Math.min(1.4, options.playbackRate));
    if (options.muted !== undefined) this.muted = options.muted;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone capture is not supported in this browser.');
    }

    const audioConstraints: MediaTrackConstraints = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
      ...(options.deviceId ? { deviceId: { ideal: options.deviceId } } : {}),
    };

    this.mediaStream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });

    const AudioCtxCtor =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    this.inputCtx = new AudioCtxCtor({ sampleRate: LIVE_INPUT_SAMPLE_RATE });
    this.outputCtx = new AudioCtxCtor({ sampleRate: LIVE_OUTPUT_SAMPLE_RATE });

    if (this.inputCtx.state === 'suspended') await this.inputCtx.resume();
    if (this.outputCtx.state === 'suspended') await this.outputCtx.resume();

    this.gainNode = this.outputCtx.createGain();
    this.gainNode.gain.value = this.volume;
    this.gainNode.connect(this.outputCtx.destination);
    this.nextStartTime = this.outputCtx.currentTime;

    this.sourceNode = this.inputCtx.createMediaStreamSource(this.mediaStream);
    // 2048 frames @ 16kHz (~128ms chunks) balances low latency & smooth streaming
    this.processorNode = this.inputCtx.createScriptProcessor(2048, 1, 1);

    // Connect through a zero-gain node to destination so Safari/Chrome keep audio graph active without mic echo
    const silentMonitor = this.inputCtx.createGain();
    silentMonitor.gain.value = 0;

    this.processorNode.onaudioprocess = (event) => {
      if (this.muted) {
        this.callbacks.onMicPcmBase64('', 0);
        return;
      }
      const inputBuffer = event.inputBuffer.getChannelData(0);
      const level = computeRmsLevel(inputBuffer);
      const pcm16 = downsampleFloat32ToInt16(inputBuffer, this.inputCtx?.sampleRate || LIVE_INPUT_SAMPLE_RATE, LIVE_INPUT_SAMPLE_RATE);
      const base64 = int16ToBase64(pcm16);
      this.callbacks.onMicPcmBase64(base64, level);
    };

    this.sourceNode.connect(this.processorNode);
    this.processorNode.connect(silentMonitor);
    silentMonitor.connect(this.inputCtx.destination);
  }

  enqueueOutputPcm24k(base64Pcm: string): void {
    if (!this.outputCtx || !this.gainNode || !base64Pcm) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const int16 = base64ToInt16(base64Pcm);
    if (int16.length === 0) return;

    const float32 = int16ToFloat32(int16);
    const level = computeRmsLevel(float32);
    this.callbacks.onPlaybackLevel?.(level);

    const buffer = this.outputCtx.createBuffer(1, float32.length, LIVE_OUTPUT_SAMPLE_RATE);
    buffer.getChannelData(0).set(float32);

    const source = this.outputCtx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = this.playbackRate;
    source.connect(this.gainNode);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(now + 0.01, this.nextStartTime);
    const effectiveDuration = buffer.duration / this.playbackRate;
    this.nextStartTime = startAt + effectiveDuration;

    if (!this.isPlaying) {
      this.isPlaying = true;
      this.callbacks.onPlaybackStart?.();
    }

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      if (this.activeSources.size === 0 && this.isPlaying) {
        this.isPlaying = false;
        this.callbacks.onPlaybackLevel?.(0);
        this.callbacks.onPlaybackIdle?.();
      }
    };

    source.start(startAt);
  }

  interruptPlayback(): void {
    for (const source of this.activeSources) {
      try {
        source.onended = null;
        source.stop();
        source.disconnect();
      } catch {
        // already stopped
      }
    }
    this.activeSources.clear();
    if (this.outputCtx) {
      this.nextStartTime = this.outputCtx.currentTime;
    }
    if (this.isPlaying) {
      this.isPlaying = false;
      this.callbacks.onPlaybackLevel?.(0);
      this.callbacks.onPlaybackIdle?.();
    }
  }

  async stop(): Promise<void> {
    this.interruptPlayback();

    if (this.processorNode) {
      this.processorNode.onaudioprocess = null;
      try {
        this.processorNode.disconnect();
      } catch {
        // ignore
      }
      this.processorNode = null;
    }

    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch {
        // ignore
      }
      this.sourceNode = null;
    }

    if (this.mediaStream) {
      for (const track of this.mediaStream.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore
        }
      }
      this.mediaStream = null;
    }

    if (this.gainNode) {
      try {
        this.gainNode.disconnect();
      } catch {
        // ignore
      }
      this.gainNode = null;
    }

    if (this.inputCtx) {
      try {
        await this.inputCtx.close();
      } catch {
        // ignore
      }
      this.inputCtx = null;
    }

    if (this.outputCtx) {
      try {
        await this.outputCtx.close();
      } catch {
        // ignore
      }
      this.outputCtx = null;
    }
  }
}

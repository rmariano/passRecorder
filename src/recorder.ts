import { RECORDING_FORMATS, extensionForMime, pickRecordingFormat, type RecordingFormat } from './mime';

export interface RecorderSnapshot {
  recording: boolean;
  elapsedMs: number;
  level: number;
  format: RecordingFormat | null;
}

export interface FinishedRecording {
  blob: Blob;
  mimeType: string;
  startedAt: number;
  durationMs: number;
  format: RecordingFormat;
}

type Listener = (snapshot: RecorderSnapshot) => void;

export class PassRecorder {
  private stream: MediaStream | null = null;
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private meterData: Uint8Array<ArrayBuffer> | null = null;
  private startedAt = 0;
  private raf = 0;
  private wakeLock: WakeLockSentinel | null = null;
  private format: RecordingFormat | null = null;
  private listeners = new Set<Listener>();
  private radioMode = true;

  onChange(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  setRadioMode(enabled: boolean): void {
    this.radioMode = enabled;
  }

  isRecording(): boolean {
    return this.mediaRecorder?.state === 'recording';
  }

  async start(): Promise<void> {
    if (this.isRecording()) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser cannot access the microphone.');
    }
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record audio.');
    }

    this.stream = await this.openMicrophone();
    this.chunks = [];

    try {
      const created = createMediaRecorder(this.stream);
      this.mediaRecorder = created.recorder;
      this.format = created.format;
    } catch (error) {
      await this.cleanup();
      throw error;
    }

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) this.chunks.push(event.data);
    };

    await this.startMeter(this.stream);
    await this.requestWakeLock();

    this.startedAt = Date.now();
    this.mediaRecorder.start(1000);
    this.tick();
    this.emit();
  }

  async stop(): Promise<FinishedRecording> {
    const recorder = this.mediaRecorder;
    if (!recorder || recorder.state === 'inactive') {
      throw new Error('Nothing is recording.');
    }

    const startedAt = this.startedAt;
    const durationMs = Date.now() - startedAt;
    const blob = await new Promise<Blob>((resolve, reject) => {
      recorder.onerror = () => reject(new Error('Recording failed.'));
      recorder.onstop = () => {
        const mimeType = recorder.mimeType || this.format?.mimeType || 'audio/mp4';
        resolve(new Blob(this.chunks, { type: mimeType }));
      };
      recorder.stop();
    });

    const format = this.format ?? pickRecordingFormat();
    await this.cleanup();
    this.emit();

    return {
      blob,
      mimeType: blob.type || format.mimeType || 'audio/mp4',
      startedAt,
      durationMs,
      format,
    };
  }

  async handleVisibilityChange(): Promise<void> {
    if (this.isRecording() && document.visibilityState === 'visible') {
      await this.requestWakeLock();
    }
  }

  private snapshot(): RecorderSnapshot {
    return {
      recording: this.isRecording(),
      elapsedMs: this.isRecording() ? Date.now() - this.startedAt : 0,
      level: this.readLevel(),
      format: this.format,
    };
  }

  private emit(): void {
    const snapshot = this.snapshot();
    for (const listener of this.listeners) listener(snapshot);
  }

  private tick = (): void => {
    this.emit();
    if (this.isRecording()) {
      this.raf = requestAnimationFrame(this.tick);
    }
  };

  private readLevel(): number {
    if (!this.analyser || !this.meterData) return 0;
    this.analyser.getByteTimeDomainData(this.meterData);
    let sum = 0;
    for (const sample of this.meterData) {
      const centered = (sample - 128) / 128;
      sum += centered * centered;
    }
    return Math.min(1, Math.sqrt(sum / this.meterData.length) * 3);
  }

  private async openMicrophone(): Promise<MediaStream> {
    try {
      return await this.requestMicrophone();
    } catch (error) {
      throw microphoneError(error);
    }
  }

  private async requestMicrophone(): Promise<MediaStream> {
    const radioConstraints: MediaStreamConstraints = {
      audio: {
        echoCancellation: !this.radioMode,
        noiseSuppression: !this.radioMode,
        autoGainControl: !this.radioMode,
        channelCount: 1,
      },
      video: false,
    };

    try {
      return await navigator.mediaDevices.getUserMedia(radioConstraints);
    } catch (error) {
      if (!this.radioMode) throw error;
      return navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    }
  }

  private async startMeter(stream: MediaStream): Promise<void> {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.audioContext = new AudioCtx();
    if (this.audioContext.state === 'suspended') {
      await this.audioContext.resume();
    }
    const source = this.audioContext.createMediaStreamSource(stream);
    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 1024;
    this.meterData = new Uint8Array(this.analyser.fftSize);
    source.connect(this.analyser);
  }

  private async requestWakeLock(): Promise<void> {
    try {
      if ('wakeLock' in navigator) {
        this.wakeLock = await navigator.wakeLock.request('screen');
      }
    } catch {
      this.wakeLock = null;
    }
  }

  private async cleanup(): Promise<void> {
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.mediaRecorder = null;
    this.chunks = [];
    this.analyser = null;
    this.meterData = null;
    this.format = null;

    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }

    if (this.audioContext && this.audioContext.state !== 'closed') {
      await this.audioContext.close().catch(() => {});
    }
    this.audioContext = null;

    if (this.wakeLock) {
      await this.wakeLock.release().catch(() => {});
      this.wakeLock = null;
    }
  }
}

function createMediaRecorder(stream: MediaStream): { recorder: MediaRecorder; format: RecordingFormat } {
  for (const format of RECORDING_FORMATS) {
    if (!MediaRecorder.isTypeSupported(format.mimeType)) continue;
    try {
      return {
        recorder: new MediaRecorder(stream, { mimeType: format.mimeType }),
        format,
      };
    } catch {
      // Some Android Chrome builds report a type as supported, then reject it.
    }
  }

  try {
    const recorder = new MediaRecorder(stream);
    const mimeType = recorder.mimeType || pickRecordingFormat().mimeType;
    return {
      recorder,
      format: {
        mimeType,
        extension: extensionForMime(mimeType || 'audio/mp4'),
        label: mimeType || 'Browser default',
      },
    };
  } catch {
    throw new Error('This browser cannot record audio.');
  }
}

function microphoneError(error: unknown): Error {
  const name = error instanceof DOMException ? error.name : '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return new Error('Microphone permission was denied. Allow it in Chrome settings and try again.');
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return new Error('No microphone was found on this device.');
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return new Error('The microphone is already in use by another app.');
  }
  if (error instanceof Error) return error;
  return new Error('Could not start the microphone.');
}

/**
 * Audio Manager for J.A.R.V.I.S. Voice Assistant
 * Full-duplex raw PCM streaming (16kHz input -> Gemini Live, 24kHz output <- Gemini Live)
 * Real-time frequency analysis and instant interruption support
 */

export class AudioManager {
  private inputAudioCtx: AudioContext | null = null;
  private outputAudioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;

  public inputAnalyser: AnalyserNode | null = null;
  public outputAnalyser: AnalyserNode | null = null;

  private activeSources: AudioBufferSourceNode[] = [];
  private nextScheduledTime: number = 0;
  private isMuted: boolean = false;
  private isRecording: boolean = false;

  private inputFreqData: Uint8Array | null = null;
  private outputFreqData: Uint8Array | null = null;

  /**
   * Initializes microphone capture and streams 16kHz PCM chunks
   */
  async startRecording(onChunk: (base64Audio: string) => void): Promise<void> {
    if (this.isRecording) return;

    // Check mediaDevices support
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('Microphone audio capture is not supported in this browser.');
    }

    // Request high-quality speech microphone stream
    this.micStream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });

    const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.inputAudioCtx = new AudioContextClass();
    if (this.inputAudioCtx.state === 'suspended') {
      await this.inputAudioCtx.resume();
    }

    // Set up Input Analyser for HUD visualizer
    this.inputAnalyser = this.inputAudioCtx.createAnalyser();
    this.inputAnalyser.fftSize = 256;
    this.inputAnalyser.smoothingTimeConstant = 0.8;
    this.inputFreqData = new Uint8Array(this.inputAnalyser.frequencyBinCount);

    this.micSource = this.inputAudioCtx.createMediaStreamSource(this.micStream);
    this.micSource.connect(this.inputAnalyser);

    // Buffer size 4096 (~85ms chunks at 48kHz, ~92ms at 44.1kHz)
    this.processor = this.inputAudioCtx.createScriptProcessor(4096, 1, 1);
    this.inputAnalyser.connect(this.processor);
    // Connect processor to destination so it fires onaudioprocess (with silent gain to avoid echo)
    const silentGain = this.inputAudioCtx.createGain();
    silentGain.gain.value = 0;
    this.processor.connect(silentGain);
    silentGain.connect(this.inputAudioCtx.destination);

    const actualSampleRate = this.inputAudioCtx.sampleRate;

    this.processor.onaudioprocess = (e: AudioProcessingEvent) => {
      if (!this.isRecording || this.isMuted) return;

      const inputChannel = e.inputBuffer.getChannelData(0);
      const pcm16 = this.downsampleAndConvertToPcm16(inputChannel, actualSampleRate, 16000);
      if (pcm16.length === 0) return;

      const base64 = this.pcm16ToBase64(pcm16);
      onChunk(base64);
    };

    this.isRecording = true;
  }

  /**
   * Initializes the 24kHz output playback context
   */
  async ensureOutputContext(): Promise<AudioContext> {
    if (!this.outputAudioCtx || this.outputAudioCtx.state === 'closed') {
      const AudioContextClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.outputAudioCtx = new AudioContextClass({ sampleRate: 24000 });
      this.nextScheduledTime = this.outputAudioCtx.currentTime;

      // Set up Output Analyser for AI speech visualizer
      this.outputAnalyser = this.outputAudioCtx.createAnalyser();
      this.outputAnalyser.fftSize = 256;
      this.outputAnalyser.smoothingTimeConstant = 0.8;
      this.outputFreqData = new Uint8Array(this.outputAnalyser.frequencyBinCount);
      this.outputAnalyser.connect(this.outputAudioCtx.destination);
    }

    if (this.outputAudioCtx.state === 'suspended') {
      await this.outputAudioCtx.resume();
    }

    return this.outputAudioCtx;
  }

  /**
   * Enqueues and schedules a 24kHz raw PCM chunk from Gemini Live
   */
  async playChunk(base64Pcm: string): Promise<void> {
    try {
      const ctx = await this.ensureOutputContext();

      // Convert base64 to binary
      const binaryStr = atob(base64Pcm);
      const len = binaryStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
      }

      // Convert Int16 little-endian to Float32
      const numSamples = Math.floor(len / 2);
      if (numSamples === 0) return;

      const dataView = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const float32 = new Float32Array(numSamples);

      for (let i = 0; i < numSamples; i++) {
        const int16 = dataView.getInt16(i * 2, true);
        float32[i] = int16 < 0 ? int16 / 32768.0 : int16 / 32767.0;
      }

      // Create audio buffer (24kHz, 1 channel)
      const audioBuffer = ctx.createBuffer(1, numSamples, 24000);
      audioBuffer.copyToChannel(float32, 0);

      // Create buffer source
      const source = ctx.createBufferSource();
      source.buffer = audioBuffer;

      if (this.outputAnalyser) {
        source.connect(this.outputAnalyser);
      } else {
        source.connect(ctx.destination);
      }

      const now = ctx.currentTime;
      const startTime = Math.max(now, this.nextScheduledTime);
      source.start(startTime);
      this.nextScheduledTime = startTime + audioBuffer.duration;

      this.activeSources.push(source);
      source.onended = () => {
        const index = this.activeSources.indexOf(source);
        if (index !== -1) {
          this.activeSources.splice(index, 1);
        }
      };
    } catch (err) {
      console.error('[AudioManager] Failed to play audio chunk:', err);
    }
  }

  /**
   * Immediately stops all currently playing AI speech when interrupted
   */
  interruptPlayback(): void {
    for (const source of this.activeSources) {
      try {
        source.stop();
        source.disconnect();
      } catch {
        // Source might have already finished
      }
    }
    this.activeSources = [];
    if (this.outputAudioCtx) {
      this.nextScheduledTime = this.outputAudioCtx.currentTime;
    }
  }

  /**
   * Check if J.A.R.V.I.S. is currently outputting audible speech
   */
  isAiSpeaking(): boolean {
    if (this.activeSources.length > 0) return true;
    return this.getOutputEnergy() > 0.04;
  }

  /**
   * Calculates current User vocal energy level (0.0 to 1.0)
   */
  getInputEnergy(): number {
    if (!this.inputAnalyser || !this.inputFreqData || this.isMuted) return 0;
    this.inputAnalyser.getByteFrequencyData(this.inputFreqData as any);
    let sum = 0;
    for (let i = 0; i < this.inputFreqData.length; i++) {
      sum += this.inputFreqData[i];
    }
    const avg = sum / this.inputFreqData.length;
    return Math.min(1, avg / 128);
  }

  /**
   * Calculates current J.A.R.V.I.S. vocal energy level (0.0 to 1.0)
   */
  getOutputEnergy(): number {
    if (!this.outputAnalyser || !this.outputFreqData) return 0;
    this.outputAnalyser.getByteFrequencyData(this.outputFreqData as any);
    let sum = 0;
    for (let i = 0; i < this.outputFreqData.length; i++) {
      sum += this.outputFreqData[i];
    }
    const avg = sum / this.outputFreqData.length;
    return Math.min(1, avg / 128);
  }

  /**
   * Populate frequency buffer for circular visualizer
   */
  getFrequencyBins(inputArray: Uint8Array, outputArray: Uint8Array): void {
    if (this.inputAnalyser) {
      this.inputAnalyser.getByteFrequencyData(inputArray as any);
    } else {
      inputArray.fill(0);
    }

    if (this.outputAnalyser) {
      this.outputAnalyser.getByteFrequencyData(outputArray as any);
    } else {
      outputArray.fill(0);
    }
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
  }

  getMuted(): boolean {
    return this.isMuted;
  }

  /**
   * Downsamples input audio from native rate to 16kHz and formats as 16-bit PCM
   */
  private downsampleAndConvertToPcm16(
    buffer: Float32Array,
    fromRate: number,
    toRate: number = 16000
  ): Int16Array {
    if (fromRate === toRate) {
      const pcm16 = new Int16Array(buffer.length);
      for (let i = 0; i < buffer.length; i++) {
        const s = Math.max(-1, Math.min(1, buffer[i]));
        pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
      }
      return pcm16;
    }

    const ratio = fromRate / toRate;
    const newLength = Math.round(buffer.length / ratio);
    const result = new Int16Array(newLength);

    for (let i = 0; i < newLength; i++) {
      const origIndex = Math.min(Math.floor(i * ratio), buffer.length - 1);
      const s = Math.max(-1, Math.min(1, buffer[origIndex]));
      result[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }

    return result;
  }

  /**
   * Formats Int16Array into base64 string
   */
  private pcm16ToBase64(pcmData: Int16Array): string {
    const uint8 = new Uint8Array(pcmData.buffer, pcmData.byteOffset, pcmData.byteLength);
    let binary = '';
    const len = uint8.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(uint8[i]);
    }
    return btoa(binary);
  }

  /**
   * Completely closes and tears down all audio streams
   */
  stop(): void {
    this.isRecording = false;
    this.interruptPlayback();

    if (this.processor) {
      try {
        this.processor.disconnect();
      } catch {}
      this.processor = null;
    }

    if (this.micSource) {
      try {
        this.micSource.disconnect();
      } catch {}
      this.micSource = null;
    }

    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }

    if (this.inputAudioCtx) {
      try {
        this.inputAudioCtx.close();
      } catch {}
      this.inputAudioCtx = null;
    }

    if (this.outputAudioCtx) {
      try {
        this.outputAudioCtx.close();
      } catch {}
      this.outputAudioCtx = null;
    }
  }
}

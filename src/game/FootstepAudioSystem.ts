/**
 * FootstepAudioSystem — Custom User Footstep Sound Integration
 *
 * Isolates the 8 individual shoe-impact transients from the user-supplied
 * `/audio/footsteps/walkingsound.mp3` recording into clean sub-buffers and
 * plays them strictly in sync with Remy & Aarav's actual left/right foot strikes.
 * Shares EnvironmentalAudioSystem's single AudioContext & authoritative masterGain.
 */

const WALKING_SOUND_URL = '/audio/footsteps/walkingsound.mp3';

// Measured natural footstep impact windows [startSec, endSec] inside walkingsound.mp3
const ISOLATED_STEP_WINDOWS: ReadonlyArray<[number, number]> = [
  [0.31, 0.56],
  [0.94, 1.19],
  [1.38, 1.63],
  [2.45, 2.7],
  [3.08, 3.33],
  [3.52, 3.77],
  [4.17, 4.42],
  [4.61, 4.86],
];

export class FootstepAudioSystem {
  private ctx: AudioContext;
  private bus: GainNode;
  private isOutputSilentFn: () => boolean;

  private stepBuffers: AudioBuffer[] = [];
  private isLoaded = false;
  private isLoading = false;
  private isDisposed = false;

  private activeSources = new Set<AudioBufferSourceNode>();
  private lastLeftIdx = -1;
  private lastRightIdx = -1;
  private lastStepTimeMs = 0;

  constructor(
    ctx: AudioContext,
    footstepBus: GainNode,
    isOutputSilentFn: () => boolean
  ) {
    this.ctx = ctx;
    this.bus = footstepBus;
    this.isOutputSilentFn = isOutputSilentFn;

    void this.preloadAndIsolateSteps();
  }

  private async preloadAndIsolateSteps(): Promise<void> {
    if (this.isLoading || this.isLoaded || this.isDisposed) return;
    this.isLoading = true;
    try {
      const res = await fetch(WALKING_SOUND_URL);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} fetching ${WALKING_SOUND_URL}`);
      }
      const arrBuf = await res.arrayBuffer();
      if (this.isDisposed) return;

      const fullBuffer = await this.ctx.decodeAudioData(arrBuf);
      if (this.isDisposed) return;

      const sr = fullBuffer.sampleRate;
      const channels = fullBuffer.numberOfChannels;
      const fadeInSamples = Math.max(1, Math.floor(sr * 0.008));
      const fadeOutSamples = Math.max(1, Math.floor(sr * 0.022));

      for (const [startSec, endSec] of ISOLATED_STEP_WINDOWS) {
        const s0 = Math.max(0, Math.floor(startSec * sr));
        const s1 = Math.min(fullBuffer.length, Math.floor(endSec * sr));
        const len = s1 - s0;
        if (len <= fadeInSamples + fadeOutSamples) continue;

        const slice = this.ctx.createBuffer(channels, len, sr);
        for (let ch = 0; ch < channels; ch++) {
          const srcData = fullBuffer.getChannelData(ch);
          const dstData = slice.getChannelData(ch);
          for (let i = 0; i < len; i++) {
            let env = 1.0;
            if (i < fadeInSamples) {
              env = i / fadeInSamples;
            } else if (i >= len - fadeOutSamples) {
              env = (len - 1 - i) / fadeOutSamples;
            }
            dstData[i] = srcData[s0 + i] * env;
          }
        }
        this.stepBuffers.push(slice);
      }

      this.isLoaded = this.stepBuffers.length > 0;
    } catch (err) {
      console.warn('FootstepAudioSystem failed to load walkingsound.mp3:', err);
    } finally {
      this.isLoading = false;
    }
  }

  public getIsolatedStepCount(): number {
    return this.stepBuffers.length;
  }

  public setVolume(volume: number): void {
    const v = Math.max(0, Math.min(1, volume));
    const now = this.ctx.currentTime;
    this.bus.gain.cancelScheduledValues(now);
    this.bus.gain.setTargetAtTime(v, now, 0.03);
  }

  public triggerFootstep(
    foot: 'left' | 'right',
    speed: number,
    isSprinting: boolean
  ): void {
    if (
      this.isDisposed ||
      !this.isLoaded ||
      this.stepBuffers.length === 0 ||
      this.ctx.state !== 'running' ||
      this.isOutputSilentFn()
    ) {
      return;
    }

    const nowMs = performance.now();
    // Prevent duplicate fires within same stance frame
    if (nowMs - this.lastStepTimeMs < 135) {
      return;
    }
    this.lastStepTimeMs = nowMs;

    // Partition odd/even isolated impacts naturally across left & right feet without back-to-back repeats
    const candidates =
      this.stepBuffers.length >= 4
        ? this.stepBuffers
            .map((_, idx) => idx)
            .filter((idx) => (foot === 'left' ? idx % 2 === 0 : idx % 2 === 1))
        : this.stepBuffers.map((_, idx) => idx);

    const lastIdx = foot === 'left' ? this.lastLeftIdx : this.lastRightIdx;
    const filtered = candidates.length > 1 ? candidates.filter((i) => i !== lastIdx) : candidates;
    const chosenIdx = filtered[Math.floor(Math.random() * filtered.length)];
    if (foot === 'left') this.lastLeftIdx = chosenIdx;
    else this.lastRightIdx = chosenIdx;

    const buffer = this.stepBuffers[chosenIdx];
    if (!buffer) return;

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    // Subtle speed-aligned cadence adjustment without distorting original shoe character
    const microPitch = 0.985 + Math.random() * 0.03;
    source.playbackRate.value = isSprinting ? microPitch * 1.03 : microPitch;

    const gainNode = this.ctx.createGain();
    const cadenceGain = isSprinting || speed > 3.6 ? 0.96 : 0.78;
    const microGain = 0.94 + Math.random() * 0.12;
    gainNode.gain.value = cadenceGain * microGain;

    source.connect(gainNode);
    gainNode.connect(this.bus);

    this.activeSources.add(source);
    source.onended = () => {
      this.activeSources.delete(source);
      try {
        source.disconnect();
        gainNode.disconnect();
      } catch {
        // Ignore cleanup errors on already-disconnected nodes
      }
    };

    try {
      source.start(this.ctx.currentTime);
    } catch {
      this.activeSources.delete(source);
    }
  }

  public stopImmediately(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore stopped source errors
      }
    }
    this.activeSources.clear();
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.stopImmediately();
    try {
      this.bus.disconnect();
    } catch {
      // Ignore disconnect errors
    }
    this.stepBuffers = [];
  }
}

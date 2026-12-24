import * as THREE from 'three';
import { AudioSettingsState, CampusZone } from '../types/game';
import { EnvironmentalWind } from './EnvironmentalWind';
import { BirdWildlifeSystem } from './BirdWildlifeSystem';

const AUDIO_PREFS_STORAGE_KEY = 'cvr_campus_audio_prefs_v1';

export const DEFAULT_AUDIO_SETTINGS: AudioSettingsState = {
  masterVolume: 0.65,
  environmentalVolume: 0.58,
  birdVolume: 0.72,
  windVolume: 0.64,
  footstepVolume: 0.75,
  muted: false,
  isUnlocked: false,
  isLoaded: false,
};

interface SpatialBirdVoice {
  audio: THREE.PositionalAudio;
  targetName: string | null;
  species: 'pigeon' | 'eagle';
}

interface TreeRustleSlot {
  audio: THREE.PositionalAudio;
  filter: BiquadFilterNode;
  treeX: number;
  treeZ: number;
  active: boolean;
  targetGain: number;
}

export interface EnvironmentalAudioTelemetry {
  isUnlocked: boolean;
  isLoaded: boolean;
  enabled: boolean;
  muted: boolean;
  audioContextState: string;
  audioContextCount: number;
  audioListenerCount: number;
  decodedBufferCount: number;
  decodedMemoryMb: number;
  activeLoopSources: number;
  activeBirdVoices: number;
  activeLeafEmitters: number;
  activeTotalSources: number;
  avgUpdateCpuMs: number;
  currentZone: string;
  dayWeight: number;
  nightWeight: number;
  lastBirdCallInfo: string;
}

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * EnvironmentalAudioSystem — Upgrade 13 Phase B
 *
 * Lightweight, natural spatial environmental audio built around a single THREE.AudioListener
 * and single shared Web AudioContext:
 *  - Decodes & caches 10 natural field recordings once in shared AudioBuffers
 *  - Spatial 3D pigeon cooing & rare soaring eagle calls synced to BirdWildlifeSystem state
 *  - Dynamic wind breeze, gusts & pooled nearby tree leaf rustle synced to EnvironmentalWind
 *  - Location-aware & astronomical day/night blending across CVR campus zones
 *  - Non-blocking autoplay unlock + Master/Env/Bird/Wind sliders & mute persisted locally
 */
export class EnvironmentalAudioSystem {
  private scene: THREE.Scene;
  private camera: THREE.Camera;
  private listener: THREE.AudioListener;
  private ctx: AudioContext;

  private masterGain: GainNode;
  private envBus: GainNode;
  private birdBus: GainNode;
  private windBus: GainNode;
  private footstepBus: GainNode;
  private recordDest: MediaStreamAudioDestinationNode | null = null;

  private buffers = new Map<string, AudioBuffer>();
  private decodedBytes = 0;
  private isLoading = false;
  private isDisposed = false;
  public systemEnabled = true;

  private settings: AudioSettingsState;

  // Continuous ambient loops & filters
  private windGentleAudio: THREE.Audio | null = null;
  private windGentleFilter: BiquadFilterNode | null = null;
  private windGustAudio: THREE.Audio | null = null;
  private windGustFilter: BiquadFilterNode | null = null;
  private dayAmbienceAudio: THREE.Audio | null = null;
  private nightParkInsects: THREE.PositionalAudio | null = null;
  private nightAvenueInsects: THREE.PositionalAudio | null = null;
  private loopsStarted = false;

  // Pooled emitters (bounded CPU & Web Audio voice footprint)
  private treeSlots: TreeRustleSlot[] = [];
  private birdPool: SpatialBirdVoice[] = [];
  private heroTrees: { x: number; z: number }[] = [];

  // Scheduling & smooth envelopes (wall-clock dt only — immune to 60x accelerated time)
  private treeScanTimer = 0;
  private globalPigeonCooldown = 3.2;
  private eagleCooldown = 18.0;
  private perBirdCooldowns = new Map<string, number>();
  private lastBirdCallInfo = 'none';

  // Smoothed envelopes
  private smoothedWindGain = 0;
  private smoothedGustGain = 0;
  private smoothedDayGain = 0;
  private smoothedNightGain = 0;
  private currentZone: CampusZone = 'Main Entrance Gate & Bus Bay';
  private zoneOpenness = 0.7;
  private zoneNatureBias = 0.85;
  private lastDayWeight = 1.0;
  private lastNightWeight = 0.0;
  private lastSolarElevationDeg: number | null = null;
  private pendingTimeJumpReset = false;

  private readonly onUserGestureBound: () => void;
  private readonly onVisibilityChangeBound: () => void;
  private totalUpdateCpuMs = 0;
  private updateSamples = 0;

  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    treePositions: { x: number; z: number }[] = []
  ) {
    this.scene = scene;
    this.camera = camera;
    this.heroTrees = treePositions;

    // Preserve user volume preferences across sessions
    this.settings = this.loadPersistedSettings();

    // Ensure single THREE.AudioListener attached to main camera (StrictMode-safe)
    const staleListeners = this.camera.children.filter((c) => c instanceof THREE.AudioListener);
    for (const stale of staleListeners) {
      this.camera.remove(stale);
    }
    this.listener = new THREE.AudioListener();
    this.camera.add(this.listener);
    this.ctx = this.listener.context;

    // Single authoritative Master Gain -> AudioListener input, fed by all sub-buses
    this.masterGain = this.ctx.createGain();
    this.envBus = this.ctx.createGain();
    this.birdBus = this.ctx.createGain();
    this.windBus = this.ctx.createGain();
    this.footstepBus = this.ctx.createGain();
    this.envBus.connect(this.masterGain);
    this.birdBus.connect(this.masterGain);
    this.windBus.connect(this.masterGain);
    this.footstepBus.connect(this.masterGain);
    this.masterGain.connect(this.listener.getInput());

    this.applyAllGains(true);

    // Pre-allocate small spatial bird voice pool (max 3 simultaneous 3D bird calls)
    for (let i = 0; i < 3; i++) {
      const audio = new THREE.PositionalAudio(this.listener);
      audio.setRefDistance(9.0);
      audio.setMaxDistance(75.0);
      audio.setRolloffFactor(1.45);
      audio.setDistanceModel('exponential');
      audio.gain.disconnect();
      audio.gain.connect(this.birdBus);
      this.scene.add(audio);
      this.birdPool.push({ audio, targetName: null, species: 'pigeon' });
    }

    // Pre-allocate 2 pooled positional tree foliage rustle emitters
    for (let i = 0; i < 2; i++) {
      const audio = new THREE.PositionalAudio(this.listener);
      audio.setRefDistance(5.5);
      audio.setMaxDistance(30.0);
      audio.setRolloffFactor(1.55);
      audio.setDistanceModel('exponential');
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 280;
      audio.setFilter(filter);
      audio.gain.disconnect();
      audio.gain.connect(this.windBus);
      audio.setLoop(true);
      audio.setVolume(0);
      this.scene.add(audio);
      this.treeSlots.push({
        audio,
        filter,
        treeX: 0,
        treeZ: 0,
        active: false,
        targetGain: 0,
      });
    }

    this.onUserGestureBound = () => {
      void this.unlock();
    };
    this.onVisibilityChangeBound = () => {
      this.handleVisibilityChange();
    };

    window.addEventListener('pointerdown', this.onUserGestureBound, { passive: true, capture: true });
    window.addEventListener('keydown', this.onUserGestureBound, { passive: true, capture: true });
    window.addEventListener('touchstart', this.onUserGestureBound, { passive: true, capture: true });
    document.addEventListener('visibilitychange', this.onVisibilityChangeBound);

    if (this.ctx.state === 'running') {
      this.settings.isUnlocked = true;
    }

    void this.preloadAllAssets();
  }

  public setTreePositions(treePositions: { x: number; z: number }[]): void {
    this.heroTrees = treePositions;
  }

  private loadPersistedSettings(): AudioSettingsState {
    const base = { ...DEFAULT_AUDIO_SETTINGS };
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(AUDIO_PREFS_STORAGE_KEY) : null;
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed.masterVolume === 'number') base.masterVolume = clamp01(parsed.masterVolume);
        if (typeof parsed.environmentalVolume === 'number') base.environmentalVolume = clamp01(parsed.environmentalVolume);
        if (typeof parsed.birdVolume === 'number') base.birdVolume = clamp01(parsed.birdVolume);
        if (typeof parsed.windVolume === 'number') base.windVolume = clamp01(parsed.windVolume);
        if (typeof parsed.footstepVolume === 'number') base.footstepVolume = clamp01(parsed.footstepVolume);
        if (typeof parsed.muted === 'boolean') base.muted = parsed.muted;
      }
    } catch {
      // Ignore storage access failures
    }
    return base;
  }

  private savePersistedSettings(): void {
    try {
      if (typeof localStorage === 'undefined') return;
      localStorage.setItem(
        AUDIO_PREFS_STORAGE_KEY,
        JSON.stringify({
          masterVolume: this.settings.masterVolume,
          environmentalVolume: this.settings.environmentalVolume,
          birdVolume: this.settings.birdVolume,
          windVolume: this.settings.windVolume,
          footstepVolume: this.settings.footstepVolume,
          muted: this.settings.muted,
        })
      );
    } catch {
      // Ignore storage errors
    }
  }

  public getSettings(): AudioSettingsState {
    return { ...this.settings };
  }

  public updateSettings(patch: Partial<Pick<AudioSettingsState, 'masterVolume' | 'environmentalVolume' | 'birdVolume' | 'windVolume' | 'footstepVolume' | 'muted'>>): void {
    if (patch.masterVolume !== undefined) this.settings.masterVolume = clamp01(patch.masterVolume);
    if (patch.environmentalVolume !== undefined) this.settings.environmentalVolume = clamp01(patch.environmentalVolume);
    if (patch.birdVolume !== undefined) this.settings.birdVolume = clamp01(patch.birdVolume);
    if (patch.windVolume !== undefined) this.settings.windVolume = clamp01(patch.windVolume);
    if (patch.footstepVolume !== undefined) this.settings.footstepVolume = clamp01(patch.footstepVolume);
    if (patch.muted !== undefined) this.settings.muted = Boolean(patch.muted);

    this.applyAllGains(false);
    this.savePersistedSettings();
  }

  public setMuted(muted: boolean): void {
    this.updateSettings({ muted });
  }

  /** Enable/disable environmental sound generation for matched performance benchmarks without destroying nodes. */
  public setSystemEnabled(enabled: boolean): void {
    this.systemEnabled = enabled;
    this.applyAllGains(false);
  }

  private setGainParam(param: AudioParam, value: number, rampSeconds: number): void {
    const now = this.ctx.currentTime;
    param.cancelScheduledValues(now);
    if (rampSeconds <= 0) {
      param.setValueAtTime(value, now);
    } else {
      param.setValueAtTime(param.value, now);
      param.linearRampToValueAtTime(value, now + rampSeconds);
    }
  }

  private stopAudioNode(audio: THREE.Audio<AudioNode> | null): void {
    if (!audio) return;
    const now = this.ctx.currentTime;
    audio.gain.gain.cancelScheduledValues(now);
    audio.gain.gain.setValueAtTime(0, now);
    if (audio.isPlaying) {
      try {
        audio.stop();
      } catch {
        // Ignore already-stopped source errors
      }
    }
  }

  private stopAllActiveAudioSources(): void {
    this.stopAudioNode(this.windGentleAudio);
    this.stopAudioNode(this.windGustAudio);
    this.stopAudioNode(this.dayAmbienceAudio);
    this.stopAudioNode(this.nightParkInsects);
    this.stopAudioNode(this.nightAvenueInsects);
    for (let i = 0; i < this.treeSlots.length; i++) {
      this.stopAudioNode(this.treeSlots[i].audio);
    }
    for (let i = 0; i < this.birdPool.length; i++) {
      this.stopAudioNode(this.birdPool[i].audio);
    }
    this.loopsStarted = false;
  }

  private applyAllGains(immediate: boolean): void {
    const isAudible =
      this.systemEnabled && !this.settings.muted && this.settings.masterVolume > 0.001;
    const targetMaster = isAudible ? this.settings.masterVolume : 0.0;
    const ramp = immediate ? 0 : isAudible ? 0.06 : 0.04;

    this.setGainParam(this.masterGain.gain, targetMaster, ramp);
    this.setGainParam(this.listener.gain.gain, isAudible ? 1.0 : 0.0, ramp);
    this.setGainParam(this.envBus.gain, isAudible ? this.settings.environmentalVolume : 0.0, ramp);
    this.setGainParam(this.birdBus.gain, isAudible ? this.settings.birdVolume : 0.0, ramp);
    this.setGainParam(this.windBus.gain, isAudible ? this.settings.windVolume : 0.0, ramp);
    this.setGainParam(this.footstepBus.gain, isAudible ? this.settings.footstepVolume : 0.0, ramp);

    if (!isAudible) {
      // Stop every active loop & spatial voice and suspend this AudioContext hardware output
      this.stopAllActiveAudioSources();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
    } else if (this.ctx.state === 'suspended' && this.settings.isUnlocked) {
      void this.unlock();
    }
  }

  public handleTimeJump(): void {
    if (this.isDisposed) return;
    this.pendingTimeJumpReset = true;
  }

  public unlock(): Promise<void> {
    if (this.isDisposed) return Promise.resolve();
    const shouldBeSilent =
      !this.systemEnabled || this.settings.muted || this.settings.masterVolume <= 0.001;
    if (shouldBeSilent) {
      this.stopAllActiveAudioSources();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      return Promise.resolve();
    }
    if (this.ctx.state === 'running') {
      this.settings.isUnlocked = true;
      this.applyAllGains(true);
      if (this.settings.isLoaded && !this.loopsStarted) {
        this.startAmbientLoops();
      }
      return Promise.resolve();
    }
    return this.ctx
      .resume()
      .then(() => {
        if (this.isDisposed) return;
        if (!this.systemEnabled || this.settings.muted || this.settings.masterVolume <= 0.001) {
          this.stopAllActiveAudioSources();
          if (this.ctx.state === 'running') {
            void this.ctx.suspend().catch(() => {});
          }
          return;
        }
        this.settings.isUnlocked = this.ctx.state === 'running';
        this.applyAllGains(true);
        if (this.settings.isUnlocked && this.settings.isLoaded && !this.loopsStarted) {
          this.startAmbientLoops();
        }
      })
      .catch(() => {
        // Ignore when browser blocks resume outside trusted user gesture
      });
  }

  private handleVisibilityChange(): void {
    if (this.isDisposed) return;
    if (document.hidden) {
      this.setGainParam(this.masterGain.gain, 0, 0.04);
      this.setGainParam(this.listener.gain.gain, 0, 0.04);
      // Clear active cooldown backlog so returning doesn't burst bird calls
      this.globalPigeonCooldown = 3.0;
      this.eagleCooldown = 14.0;
    } else {
      if (!this.settings.muted && this.systemEnabled && this.settings.masterVolume > 0.001) {
        void this.unlock();
      }
      this.applyAllGains(false);
    }
  }

  private async preloadAllAssets(): Promise<void> {
    if (this.isLoading || this.isDisposed) return;
    this.isLoading = true;

    const files = [
      'pigeon_coo_1.m4a',
      'pigeon_coo_2.m4a',
      'pigeon_coo_3.m4a',
      'eagle_call.m4a',
      'wind_gentle.m4a',
      'wind_gust.m4a',
      'leaves_rustle.m4a',
      'daytime_ambience.m4a',
      'night_insects_1.m4a',
      'night_insects_2.m4a',
    ];

    try {
      await Promise.all(
        files.map(async (file) => {
          if (this.isDisposed || this.buffers.has(file)) return;
          const resp = await fetch(`/audio/environment/${file}`);
          if (!resp.ok) {
            console.warn(`EnvironmentalAudioSystem: failed to fetch ${file} (${resp.status})`);
            return;
          }
          const arrBuf = await resp.arrayBuffer();
          if (this.isDisposed) return;
          const decoded = await this.ctx.decodeAudioData(arrBuf);
          this.buffers.set(file, decoded);
          this.decodedBytes += decoded.length * decoded.numberOfChannels * 4;
        })
      );
      if (this.isDisposed) return;
      this.setupLoopNodes();
      this.settings.isLoaded = true;
      this.applyAllGains(true);
      if (this.settings.isUnlocked && !this.loopsStarted && !this.settings.muted && this.systemEnabled) {
        this.startAmbientLoops();
      }
    } catch (err) {
      console.warn('EnvironmentalAudioSystem: asset preload error:', err);
    } finally {
      this.isLoading = false;
    }
  }

  private setupLoopNodes(): void {
    const bindLoop = (
      file: string,
      bus: GainNode,
      filterFreq?: number,
      filterType: BiquadFilterType = 'lowpass'
    ): { audio: THREE.Audio; filter: BiquadFilterNode | null } | null => {
      const buf = this.buffers.get(file);
      if (!buf) return null;
      const audio = new THREE.Audio(this.listener);
      audio.setBuffer(buf);
      audio.setLoop(true);
      audio.setVolume(0);
      audio.gain.disconnect();
      audio.gain.connect(bus);

      let filter: BiquadFilterNode | null = null;
      if (filterFreq !== undefined) {
        filter = this.ctx.createBiquadFilter();
        filter.type = filterType;
        filter.frequency.value = filterFreq;
        audio.setFilter(filter);
      }
      return { audio, filter };
    };

    const gWind = bindLoop('wind_gentle.m4a', this.windBus, 800, 'lowpass');
    if (gWind) {
      this.windGentleAudio = gWind.audio;
      this.windGentleFilter = gWind.filter;
    }

    const gust = bindLoop('wind_gust.m4a', this.windBus, 900, 'lowpass');
    if (gust) {
      this.windGustAudio = gust.audio;
      this.windGustFilter = gust.filter;
    }

    const dayAmb = bindLoop('daytime_ambience.m4a', this.envBus, 2400, 'lowpass');
    if (dayAmb) {
      this.dayAmbienceAudio = dayAmb.audio;
    }

    // Two calm spatial nighttime insect choruses positioned in CVR Park & Entrance/Avenue greenery
    const parkBuf = this.buffers.get('night_insects_2.m4a');
    if (parkBuf) {
      const nPark = new THREE.PositionalAudio(this.listener);
      nPark.setBuffer(parkBuf);
      nPark.setLoop(true);
      nPark.setRefDistance(28.0);
      nPark.setMaxDistance(155.0);
      nPark.setRolloffFactor(0.95);
      nPark.setDistanceModel('exponential');
      nPark.setVolume(0);
      nPark.gain.disconnect();
      nPark.gain.connect(this.envBus);
      nPark.position.set(72.0, 1.2, -72.0); // CVR Park garden center
      this.scene.add(nPark);
      this.nightParkInsects = nPark;
    }

    const aveBuf = this.buffers.get('night_insects_1.m4a');
    if (aveBuf) {
      const nAve = new THREE.PositionalAudio(this.listener);
      nAve.setBuffer(aveBuf);
      nAve.setLoop(true);
      nAve.setRefDistance(26.0);
      nAve.setMaxDistance(140.0);
      nAve.setRolloffFactor(1.0);
      nAve.setDistanceModel('exponential');
      nAve.setVolume(0);
      nAve.gain.disconnect();
      nAve.gain.connect(this.envBus);
      nAve.position.set(25.0, 1.2, -138.0); // Entrance Avenue green divider & planters
      this.scene.add(nAve);
      this.nightAvenueInsects = nAve;
    }

    const leafBuf = this.buffers.get('leaves_rustle.m4a');
    if (leafBuf) {
      this.treeSlots.forEach((slot, idx) => {
        slot.audio.setBuffer(leafBuf);
        slot.audio.offset = idx === 0 ? 0 : 6.8;
        slot.audio.setPlaybackRate(idx === 0 ? 0.97 : 1.04);
      });
    }
  }

  private ensureLoopRunning(audio: THREE.Audio<AudioNode> | null, offset = 0, rate = 1.0): void {
    if (!audio || !audio.buffer || audio.isPlaying) return;
    if (this.isDisposed || this.settings.muted || !this.systemEnabled || !this.settings.isUnlocked || this.ctx.state !== 'running') {
      return;
    }
    const now = this.ctx.currentTime;
    audio.gain.gain.cancelScheduledValues(now);
    audio.gain.gain.setValueAtTime(0, now);
    audio.offset = offset;
    audio.setPlaybackRate(rate);
    audio.play();
  }

  private startAmbientLoops(): void {
    if (
      this.loopsStarted ||
      this.isDisposed ||
      this.settings.muted ||
      !this.systemEnabled ||
      this.ctx.state !== 'running'
    ) {
      return;
    }
    this.loopsStarted = true;

    // Only start wind and tree loops unconditionally when unmuted;
    // dayAmbience and nightInsects are started/stopped dynamically by solar elevation!
    this.ensureLoopRunning(this.windGentleAudio, 0);
    this.ensureLoopRunning(this.windGustAudio, 3.5);
    this.treeSlots.forEach((slot, i) => this.ensureLoopRunning(slot.audio, i === 0 ? 0 : 6.8, i === 0 ? 0.97 : 1.04));
  }

  /**
   * Expose mixed spatial stereo MediaStream so browser verification can capture synchronized
   * video + live game Web Audio into WebM without disturbing normal speaker output.
   */
  public getRecordingStream(): MediaStream | null {
    if (this.isDisposed) return null;
    if (!this.recordDest) {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.listener.gain.connect(this.recordDest);
    }
    return this.recordDest.stream;
  }

  public update(
    realDeltaTime: number,
    playerPos: { x: number; y: number; z: number },
    zone: CampusZone,
    solarElevationDeg: number,
    wind: EnvironmentalWind,
    birds: BirdWildlifeSystem
  ): void {
    if (this.isDisposed || !this.settings.isLoaded) return;

    const dt = Math.min(Math.max(realDeltaTime, 0.0), 0.1);
    if (dt <= 0) return;

    if (!this.settings.isUnlocked || this.ctx.state !== 'running') {
      return;
    }

    if (!this.systemEnabled || this.settings.muted || this.settings.masterVolume <= 0.001) {
      this.stopAllActiveAudioSources();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      return;
    }

    if (!this.loopsStarted) {
      this.startAmbientLoops();
    } else {
      this.ensureLoopRunning(this.windGentleAudio, 0);
      this.ensureLoopRunning(this.windGustAudio, 3.5);
      this.treeSlots.forEach((slot, i) => this.ensureLoopRunning(slot.audio, i === 0 ? 0 : 6.8, i === 0 ? 0.97 : 1.04));
    }

    const cpuT0 = performance.now();

    const jumpedTime =
      this.pendingTimeJumpReset ||
      (this.lastSolarElevationDeg !== null && Math.abs(solarElevationDeg - this.lastSolarElevationDeg) > 1.5);
    this.pendingTimeJumpReset = false;
    this.lastSolarElevationDeg = solarElevationDeg;

    // 1. Location-aware smooth zone acoustic character (no abrupt steps)
    this.currentZone = zone;
    let targetOpenness = 0.72;
    let targetNatureBias = 0.85;
    if (zone === 'Landscape Garden & HT Tower') {
      targetOpenness = 0.65;
      targetNatureBias = 1.42; // CVR Park feels extra peaceful & lush
    } else if (zone === 'Central 12M Spine Avenue') {
      targetOpenness = 0.62;
      targetNatureBias = 1.15;
    } else if (zone === 'Main Entrance Gate & Bus Bay') {
      // Bus bay east apron vs entrance gate trees
      targetOpenness = playerPos.x > 42 ? 1.08 : 0.76;
      targetNatureBias = playerPos.x > 42 ? 0.56 : 0.95;
    } else if (zone === 'Main Building (East Portico)' || zone === 'PG Block') {
      targetOpenness = 0.58;
      targetNatureBias = 0.78;
    } else {
      targetOpenness = 0.88;
      targetNatureBias = 0.75;
    }
    const zoneLerp = 1.0 - Math.exp(-dt * 0.75);
    this.zoneOpenness += (targetOpenness - this.zoneOpenness) * zoneLerp;
    this.zoneNatureBias += (targetNatureBias - this.zoneNatureBias) * zoneLerp;

    // 2. Solar-elevation day/night audio crossfade envelopes:
    //    - Daytime ambience & dawn chorus active from civil dawn through sunset
    //    - Nighttime insects strictly ZERO throughout full daylight, sunrise & sunset (el >= -2.5°),
    //      fading in smoothly after dusk (-2.5° -> -10.5°) and fading out completely before sunrise.
    const dayWeight = smoothstep(-5.5, 5.5, solarElevationDeg);
    const nightWeight = smoothstep(-2.5, -10.5, solarElevationDeg);
    const dawnFactor = Math.exp(-Math.pow((solarElevationDeg - 3.5) / 5.0, 2)); // Richer peaceful dawn chorus
    this.lastDayWeight = dayWeight;
    this.lastNightWeight = nightWeight;

    // 3. Synchronize Wind Breeze, Gust Swells & Ambient Loops cleanly
    const windStr = wind.enabled ? wind.windStrength : 0.15;
    const gustLvl = wind.enabled ? wind.gustLevel : 0.0;
    const nightCalmFactor = 1.0 - nightWeight * 0.44; // Quieter calmer wind overnight

    const targetWindGain = (0.14 + 0.16 * clamp01(windStr / 1.35)) * this.zoneOpenness * nightCalmFactor;
    const targetGustGain = (0.015 + 0.24 * Math.pow(clamp01(gustLvl), 1.1)) * this.zoneOpenness * (0.75 + 0.25 * dayWeight);
    const targetDayGain = dayWeight > 0.001 ? (0.12 + 0.06 * dawnFactor) * dayWeight * this.zoneNatureBias : 0;
    const targetNightGain = nightWeight > 0.001 ? 0.22 * nightWeight * (0.75 + 0.25 * this.zoneNatureBias) : 0;

    if (jumpedTime) {
      this.smoothedWindGain = targetWindGain;
      this.smoothedGustGain = targetGustGain;
      this.smoothedDayGain = targetDayGain;
      this.smoothedNightGain = targetNightGain;
      if (solarElevationDeg < -3.5) {
        for (let i = 0; i < this.birdPool.length; i++) {
          this.stopAudioNode(this.birdPool[i].audio);
        }
        this.globalPigeonCooldown = Math.max(this.globalPigeonCooldown, 2.5);
      }
    } else {
      const envLerp = 1.0 - Math.exp(-dt * 2.2);
      this.smoothedWindGain += (targetWindGain - this.smoothedWindGain) * envLerp;
      this.smoothedGustGain += (targetGustGain - this.smoothedGustGain) * envLerp;
      this.smoothedDayGain = targetDayGain === 0 && this.smoothedDayGain < 0.001
        ? 0
        : this.smoothedDayGain + (targetDayGain - this.smoothedDayGain) * envLerp;
      this.smoothedNightGain = targetNightGain === 0 && this.smoothedNightGain < 0.001
        ? 0
        : this.smoothedNightGain + (targetNightGain - this.smoothedNightGain) * envLerp;
    }

    const now = this.ctx.currentTime;
    const updateLoopGain = (audio: THREE.Audio<AudioNode> | null, gainVal: number, tc: number) => {
      if (!audio?.isPlaying) return;
      audio.gain.gain.cancelScheduledValues(now);
      if (jumpedTime) {
        audio.gain.gain.setValueAtTime(gainVal, now);
      } else {
        audio.gain.gain.setTargetAtTime(gainVal, now, tc);
      }
    };

    updateLoopGain(this.windGentleAudio, this.smoothedWindGain, 0.08);
    if (this.windGentleAudio?.isPlaying && this.windGentleFilter) {
      this.windGentleFilter.frequency.cancelScheduledValues(now);
      this.windGentleFilter.frequency.setTargetAtTime(520 + windStr * 750 + gustLvl * 520, now, 0.1);
    }

    updateLoopGain(this.windGustAudio, this.smoothedGustGain, 0.08);
    if (this.windGustAudio?.isPlaying && this.windGustFilter) {
      this.windGustFilter.frequency.cancelScheduledValues(now);
      this.windGustFilter.frequency.setTargetAtTime(520 + gustLvl * 950, now, 0.1);
    }

    if (dayWeight > 0.001) {
      this.ensureLoopRunning(this.dayAmbienceAudio, 1.2);
      updateLoopGain(this.dayAmbienceAudio, this.smoothedDayGain, 0.08);
    } else if (this.smoothedDayGain <= 0.001 || jumpedTime) {
      this.smoothedDayGain = 0;
      this.stopAudioNode(this.dayAmbienceAudio);
    } else {
      updateLoopGain(this.dayAmbienceAudio, this.smoothedDayGain, 0.06);
    }

    if (nightWeight > 0.001) {
      this.ensureLoopRunning(this.nightParkInsects, 0);
      this.ensureLoopRunning(this.nightAvenueInsects, 2.2);
      updateLoopGain(this.nightParkInsects, this.smoothedNightGain * 1.1, 0.08);
      updateLoopGain(this.nightAvenueInsects, this.smoothedNightGain * 0.9, 0.08);
    } else if (this.smoothedNightGain <= 0.001 || jumpedTime) {
      this.smoothedNightGain = 0;
      this.stopAudioNode(this.nightParkInsects);
      this.stopAudioNode(this.nightAvenueInsects);
    } else {
      updateLoopGain(this.nightParkInsects, this.smoothedNightGain * 1.1, 0.05);
      updateLoopGain(this.nightAvenueInsects, this.smoothedNightGain * 0.9, 0.05);
    }

    // 4. Pooled Nearby Tree Leaf Rustling (max 2 emitters, throttled 4 Hz spatial scan)
    this.treeScanTimer -= dt;
    if (this.treeScanTimer <= 0 && this.heroTrees.length > 0) {
      this.treeScanTimer = 0.25;
      this.assignNearestTrees(playerPos, windStr, gustLvl, nightCalmFactor);
    }
    for (let i = 0; i < this.treeSlots.length; i++) {
      const slot = this.treeSlots[i];
      if (!slot.audio.isPlaying) continue;
      slot.audio.gain.gain.cancelScheduledValues(now);
      slot.audio.gain.gain.setTargetAtTime(slot.targetGain, now, 0.1);
    }

    // 5. Update Positions of Active Spatial Bird Voices & Schedule Natural Bird Calls
    this.updateActiveBirdVoices(birds);
    this.scheduleNaturalBirdCalls(dt, playerPos, solarElevationDeg, dayWeight, dawnFactor, birds);

    this.totalUpdateCpuMs += performance.now() - cpuT0;
    this.updateSamples++;
  }

  private assignNearestTrees(
    playerPos: { x: number; y: number; z: number },
    windStr: number,
    gustLvl: number,
    nightCalmFactor: number
  ): void {
    let best1 = -1;
    let best2 = -1;
    let d1Sq = 28 * 28;
    let d2Sq = 28 * 28;

    for (let i = 0; i < this.heroTrees.length; i++) {
      const t = this.heroTrees[i];
      const dx = t.x - playerPos.x;
      const dz = t.z - playerPos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < d1Sq) {
        best2 = best1;
        d2Sq = d1Sq;
        best1 = i;
        d1Sq = dSq;
      } else if (dSq < d2Sq) {
        best2 = i;
        d2Sq = dSq;
      }
    }

    const picks = [best1, best2];
    const dists = [Math.sqrt(d1Sq), Math.sqrt(d2Sq)];

    for (let s = 0; s < this.treeSlots.length; s++) {
      const slot = this.treeSlots[s];
      const idx = picks[s];
      if (idx >= 0) {
        const tree = this.heroTrees[idx];
        slot.treeX = tree.x;
        slot.treeZ = tree.z;
        slot.audio.position.set(tree.x, 4.6, tree.z);
        slot.active = true;
        const distFade = 1.0 - smoothstep(10.0, 28.0, dists[s]);
        slot.targetGain = (0.14 + 0.16 * clamp01(windStr / 1.3) + 0.24 * clamp01(gustLvl)) * distFade * nightCalmFactor;
      } else {
        slot.active = false;
        slot.targetGain = 0;
      }
    }
  }

  private updateActiveBirdVoices(birds: BirdWildlifeSystem): void {
    const birdStates = birds.getAllBirdStates();
    for (let i = 0; i < this.birdPool.length; i++) {
      const slot = this.birdPool[i];
      if (!slot.audio.isPlaying || !slot.targetName) continue;
      const match = birdStates.find((b) => b.name === slot.targetName);
      if (match) {
        slot.audio.position.set(match.position.x, match.position.y, match.position.z);
      }
    }
  }

  private scheduleNaturalBirdCalls(
    realDt: number,
    playerPos: { x: number; y: number; z: number },
    solarElevationDeg: number,
    dayWeight: number,
    dawnFactor: number,
    birds: BirdWildlifeSystem
  ): void {
    // Tick down cooldowns strictly in real wall-clock seconds
    for (const [name, rem] of this.perBirdCooldowns.entries()) {
      const next = rem - realDt;
      if (next <= 0) this.perBirdCooldowns.delete(name);
      else this.perBirdCooldowns.set(name, next);
    }

    // No daytime bird calls at night or while muted
    if (this.settings.muted || !this.systemEnabled || solarElevationDeg < -3.5) {
      this.globalPigeonCooldown = Math.max(this.globalPigeonCooldown, 2.5);
      return;
    }

    const birdStates = birds.getAllBirdStates();

    // --- Pigeon Cooing (prioritize perched pigeons near player/camera) ---
    this.globalPigeonCooldown -= realDt;
    if (this.globalPigeonCooldown <= 0) {
      const candidates = birdStates.filter((b) => {
        if (b.species !== 'pigeon' || !b.visible) return false;
        if (this.perBirdCooldowns.has(b.name)) return false;
        const dist = Math.hypot(b.position.x - playerPos.x, b.position.y - playerPos.y, b.position.z - playerPos.z);
        return dist < 70.0;
      });

      if (candidates.length > 0) {
        // Weight perched pigeons strongly so coos originate naturally from branches
        candidates.sort((a, b) => {
          const scoreA = (a.lifecycle === 'PERCHED' ? 0 : 32) + Math.hypot(a.position.x - playerPos.x, a.position.z - playerPos.z);
          const scoreB = (b.lifecycle === 'PERCHED' ? 0 : 32) + Math.hypot(b.position.x - playerPos.x, b.position.z - playerPos.z);
          return scoreA - scoreB;
        });
        const topSlice = candidates.slice(0, Math.min(3, candidates.length));
        const chosen = topSlice[Math.floor(Math.random() * topSlice.length)];

        const cooIdx = 1 + Math.floor(Math.random() * 3);
        const buf = this.buffers.get(`pigeon_coo_${cooIdx}.m4a`);
        const slot = this.birdPool.find((v) => !v.audio.isPlaying);
        if (buf && slot) {
          slot.targetName = chosen.name;
          slot.species = 'pigeon';
          slot.audio.setRefDistance(9.0);
          slot.audio.setMaxDistance(75.0);
          slot.audio.setRolloffFactor(1.45);
          slot.audio.setBuffer(buf);
          slot.audio.setPlaybackRate(0.95 + Math.random() * 0.11);
          slot.audio.position.set(chosen.position.x, chosen.position.y, chosen.position.z);
          slot.audio.setVolume((0.52 + 0.22 * dawnFactor) * Math.max(0.35, dayWeight));
          slot.audio.play();

          this.perBirdCooldowns.set(chosen.name, 14.0 + Math.random() * 14.0);
          this.lastBirdCallInfo = `${chosen.name} (${chosen.lifecycle}) -> pigeon_coo_${cooIdx}`;
        }
      }
      // Calmer dusk tapering vs active dawn/day
      const intervalBase = solarElevationDeg < 4.0 ? 8.5 : 3.2 - 0.9 * dawnFactor;
      this.globalPigeonCooldown = intervalBase + Math.random() * 3.8;
    }

    // --- Rare Distant Eagle Call (ONLY when airborne above campus in daytime) ---
    this.eagleCooldown -= realDt;
    if (this.eagleCooldown <= 0 && solarElevationDeg >= 4.0) {
      const eagle = birdStates.find(
        (b) => b.species === 'eagle' && b.visible && (b.lifecycle === 'SOARING' || b.lifecycle === 'ARRIVING')
      );
      if (eagle) {
        const buf = this.buffers.get('eagle_call.m4a');
        const slot = this.birdPool.find((v) => !v.audio.isPlaying);
        if (buf && slot) {
          slot.targetName = eagle.name;
          slot.species = 'eagle';
          slot.audio.setRefDistance(24.0);
          slot.audio.setMaxDistance(195.0);
          slot.audio.setRolloffFactor(1.05);
          slot.audio.setBuffer(buf);
          slot.audio.setPlaybackRate(0.97 + Math.random() * 0.06);
          slot.audio.position.set(eagle.position.x, eagle.position.y, eagle.position.z);
          slot.audio.setVolume(0.45 * dayWeight);
          slot.audio.play();
          this.lastBirdCallInfo = `${eagle.name} (${eagle.lifecycle}) -> eagle_call`;
        }
      }
      this.eagleCooldown = 28.0 + Math.random() * 26.0;
    }
  }

  /**
   * Diagnostic / test helper: triggers an immediate spatial pigeon coo on a real nearby bird
   * cleanly through the voice pool so directional camera & distance tests are deterministic.
   */
  public triggerVerificationBirdCall(birds: BirdWildlifeSystem, playerPos: { x: number; y: number; z: number }): string | null {
    if (!this.settings.isUnlocked || !this.settings.isLoaded || !this.systemEnabled || this.settings.muted) return null;
    const list = birds.getAllBirdStates().filter((b) => b.species === 'pigeon' && b.visible);
    if (list.length === 0) return null;
    list.sort(
      (a, b) =>
        Math.hypot(a.position.x - playerPos.x, a.position.z - playerPos.z) -
        Math.hypot(b.position.x - playerPos.x, b.position.z - playerPos.z)
    );
    const chosen = list[0];
    const buf = this.buffers.get('pigeon_coo_1.m4a');
    const slot = this.birdPool.find((v) => !v.audio.isPlaying) || this.birdPool[0];
    if (!buf || !slot) return null;
    if (slot.audio.isPlaying) slot.audio.stop();
    slot.targetName = chosen.name;
    slot.species = 'pigeon';
    slot.audio.setRefDistance(9.0);
    slot.audio.setMaxDistance(75.0);
    slot.audio.setRolloffFactor(1.45);
    slot.audio.setBuffer(buf);
    slot.audio.position.set(chosen.position.x, chosen.position.y, chosen.position.z);
    slot.audio.setVolume(0.75);
    slot.audio.play();
    this.lastBirdCallInfo = `${chosen.name} (${chosen.lifecycle}) -> pigeon_coo_1 [verified]`;
    return chosen.name;
  }

  public getTelemetry(): EnvironmentalAudioTelemetry {
    const activeLoopSources = [
      this.windGentleAudio,
      this.windGustAudio,
      this.dayAmbienceAudio,
      this.nightParkInsects,
      this.nightAvenueInsects,
    ].filter((a) => a && a.isPlaying).length;

    const activeLeafEmitters = this.treeSlots.filter((s) => s.audio.isPlaying && s.active).length;
    const activeBirdVoices = this.birdPool.filter((b) => b.audio.isPlaying).length;
    const listenerCount = this.camera.children.filter((c) => c instanceof THREE.AudioListener).length;

    return {
      isUnlocked: this.settings.isUnlocked,
      isLoaded: this.settings.isLoaded,
      enabled: this.systemEnabled,
      muted: this.settings.muted,
      audioContextState: this.ctx.state,
      audioContextCount: 1,
      audioListenerCount: listenerCount,
      decodedBufferCount: this.buffers.size,
      decodedMemoryMb: Number((this.decodedBytes / (1024 * 1024)).toFixed(2)),
      activeLoopSources,
      activeBirdVoices,
      activeLeafEmitters,
      activeTotalSources: activeLoopSources + activeLeafEmitters + activeBirdVoices,
      avgUpdateCpuMs: this.updateSamples > 0 ? Number((this.totalUpdateCpuMs / this.updateSamples).toFixed(4)) : 0,
      currentZone: this.currentZone,
      dayWeight: Number(this.lastDayWeight.toFixed(2)),
      nightWeight: Number(this.lastNightWeight.toFixed(2)),
      lastBirdCallInfo: this.lastBirdCallInfo,
    };
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;

    window.removeEventListener('pointerdown', this.onUserGestureBound, { capture: true });
    window.removeEventListener('keydown', this.onUserGestureBound, { capture: true });
    window.removeEventListener('touchstart', this.onUserGestureBound, { capture: true });
    document.removeEventListener('visibilitychange', this.onVisibilityChangeBound);

    const stopAndDetach = (a: THREE.Audio<AudioNode> | null) => {
      if (!a) return;
      try {
        if (a.isPlaying) a.stop();
        a.disconnect();
        a.removeFromParent();
      } catch {}
    };

    stopAndDetach(this.windGentleAudio);
    stopAndDetach(this.windGustAudio);
    stopAndDetach(this.dayAmbienceAudio);
    stopAndDetach(this.nightParkInsects);
    stopAndDetach(this.nightAvenueInsects);
    this.treeSlots.forEach((s) => stopAndDetach(s.audio));
    this.birdPool.forEach((v) => stopAndDetach(v.audio));

    try {
      this.stopAllActiveAudioSources();
      this.envBus.disconnect();
      this.birdBus.disconnect();
      this.windBus.disconnect();
      this.footstepBus.disconnect();
      this.masterGain.disconnect();
      if (this.recordDest) {
        try {
          this.listener.getInput().disconnect(this.recordDest);
        } catch {}
        this.recordDest = null;
      }
      this.listener.removeFromParent();
      if (this.ctx.state === 'running') {
        void this.ctx.suspend().catch(() => {});
      }
      // Never close Three.js global singleton AudioContext in dispose() so StrictMode remounts keep clean audio.
    } catch {}

    this.buffers.clear();
    this.perBirdCooldowns.clear();
  }

  public getAudioContext(): AudioContext {
    return this.ctx;
  }

  public getFootstepBus(): GainNode {
    return this.footstepBus;
  }

  public isOutputSilent(): boolean {
    return !this.systemEnabled || this.settings.muted || this.settings.masterVolume <= 0.001;
  }
}

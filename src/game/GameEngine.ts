import * as THREE from 'three';
import { LivingSky } from './LivingSky';
import { BirdWildlifeSystem } from './BirdWildlifeSystem';
import { PhysicsWorld } from './PhysicsWorld';
import { CVRCampusMap } from './CVRCampusMap';
import { PlayerController } from './PlayerController';
import { VehicleController } from './VehicleController';
import { ThirdPersonCamera } from './ThirdPersonCamera';
import { DayNightCycle, AtmosphereFrame, IBLStopDescriptor } from './DayNightCycle';
import { EnvironmentalWind } from './EnvironmentalWind';
import { CloudShadowSystem } from './CloudShadowSystem';
import { EnvironmentalAudioSystem } from './EnvironmentalAudioSystem';
import { FootstepAudioSystem } from './FootstepAudioSystem';
import { GameState, AudioSettingsState } from '../types/game';

export class GameEngine {
  private canvas: HTMLCanvasElement;
  private renderer!: THREE.WebGLRenderer;
  public scene!: THREE.Scene;
  private dirLight!: THREE.DirectionalLight;
  private hemiLight!: THREE.HemisphereLight;
  private ambientLight!: THREE.AmbientLight;
  private sunVec = new THREE.Vector3();
  public livingSky!: LivingSky;
  public dayNightCycle!: DayNightCycle;
  public wind!: EnvironmentalWind;
  public cloudShadows!: CloudShadowSystem;
  private readonly fogColor = new THREE.Color(0xc5d7e8);
  private iblStopTextures: THREE.Texture[] = [];
  private activeIblStopIndex = -1;

  private physics!: PhysicsWorld;
  private campus!: CVRCampusMap;
  public player!: PlayerController;
  public vehicles!: VehicleController;
  public cameraController!: ThirdPersonCamera;
  public birds!: BirdWildlifeSystem;
  public audio!: EnvironmentalAudioSystem;
  public footsteps!: FootstepAudioSystem;

  // Fixed Timestep Loop Accumulator (60Hz physics for Apple Silicon & desktop)
  private readonly fixedTimeStep = 1 / 60;
  private accumulator = 0;
  private lastTime = 0;
  private animationFrameId: number | null = null;
  private isRunning = false;
  private isDisposed = false;
  private asyncGLBAttachTimer = 0;
  private asyncGLBScanRemaining = 20.0;
  private readonly shadowRayOrigin = { x: 0, y: 0, z: 0 };
  private readonly shadowRayDir = { x: 0, y: -1, z: 0 };
  private readonly shadowRight = new THREE.Vector3();
  private readonly shadowUp = new THREE.Vector3();
  private readonly shadowForward = new THREE.Vector3();
  private readonly worldUp = new THREE.Vector3(0, 1, 0);
  private readonly altUp = new THREE.Vector3(0, 0, 1);
  private readonly shadowExtent = 75;
  private readonly shadowMapRes = 2048;
  private playerContactShadowMesh: THREE.Mesh | null = null;
  private playerContactShadowMat: THREE.MeshBasicMaterial | null = null;
  private playerContactShadowTex: THREE.CanvasTexture | null = null;
  private lastGroundedShadowY = 0.03;

  // FPS and State Reporting
  private stateCallback: ((state: GameState) => void) | null = null;
  private frameCount = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private statePublishTimer = 0;

  // Key tracking for vehicle interactions
  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onResizeBound: () => void;
  private resizeSettleTimer: number | null = null;
  private readonly mobileDriveKeys: Record<string, boolean> = {};

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.onResizeBound = this.handleViewportChange.bind(this);
    this.onKeyDownBound = this.handleKeyDown.bind(this);
  }

  public async init(): Promise<void> {
    // 1. Initialize Rapier Physics World
    const physicsWorld = await PhysicsWorld.create({ x: 0.0, y: -9.81, z: 0.0 });
    if (this.isDisposed) {
      physicsWorld.dispose();
      return;
    }
    this.physics = physicsWorld;

    // 2. Initialize Three.js Scene & Calibrated Atmospheric Fog
    this.scene = new THREE.Scene();
    (window as any).THREE = THREE;
    this.scene.fog = new THREE.FogExp2(this.fogColor.clone(), 0.0019);

    // 3. Configure WebGL2 High-Performance Renderer (Calibrated Filmic Exposure)
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;

    // 4. Real-Time Hyderabad Day/Night Cycle & Pre-baked Outdoor IBL Stops (0ms runtime transition cost)
    this.dayNightCycle = new DayNightCycle();
    const initialFrame = this.dayNightCycle.getCurrentFrame();

    const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    pmremGenerator.compileEquirectangularShader();
    for (const stop of this.dayNightCycle.getIBLStopDescriptors()) {
      const { scene: iblScene, disposeResources } = this.createOutdoorIBLScene(stop);
      this.iblStopTextures.push(pmremGenerator.fromScene(iblScene, 0.04).texture);
      disposeResources();
    }
    this.activeIblStopIndex = initialFrame.iblStopIndex;
    this.scene.environment = this.iblStopTextures[this.activeIblStopIndex] ?? null;
    this.scene.environmentIntensity = initialFrame.envIntensity;
    pmremGenerator.dispose();

    // 5. Sky Dome & Physical Sun Position
    this.setupSkyAndSun();
    this.applyAtmosphereFrame(initialFrame, true);
    this.dayNightCycle.onResync(() => {
      this.applyAtmosphereFrame(this.dayNightCycle.update(0), true);
      this.audio?.handleTimeJump();
    });

    // 6. Initialize Shared Environmental Wind, Cloud Shadow System & Build CVR Campus Layout + Colliders
    this.wind = new EnvironmentalWind();
    this.cloudShadows = new CloudShadowSystem();
    this.livingSky.syncWind(this.wind.cloudSpeed, this.wind.windDir);
    this.campus = new CVRCampusMap(this.physics, this.wind);
    this.scene.add(this.campus.group);
    this.applyAtmosphereFrame(initialFrame, true);

    // 7. Spawn Rigged Humanoid Student Character & soft contact grounding shadow
    this.player = new PlayerController(this.scene, this.physics);
    this.initPlayerContactShadow();

    // 8. Spawn Interactive Vehicles (CVR Bus, Campus Car, Campus Scooter)
    this.vehicles = new VehicleController(this.scene, this.physics);

    // 9. Initialize Bird Wildlife System (Telangana Campus Sky Species, initialized to current IST time)
    this.birds = new BirdWildlifeSystem(this.scene, {
      solarElevationDeg: initialFrame.solar.elevationDeg,
      minutesSinceMidnight: initialFrame.solar.minutesSinceMidnight,
      sunriseMinutes: initialFrame.solar.sunriseMinutes,
      sunsetMinutes: initialFrame.solar.sunsetMinutes,
    });

    // 10. Setup Smooth Orbit Camera with physics raycasting for spring-arm collision
    this.cameraController = new ThirdPersonCamera(this.canvas, this.physics);

    // 11. Initialize Spatial Environmental Audio System (single AudioListener on camera)
    this.audio = new EnvironmentalAudioSystem(
      this.scene,
      this.cameraController.camera,
      this.birds.getHeroTreePositions()
    );

    // 12. Initialize Footstep Audio System sharing EnvironmentalAudioSystem's AudioContext & masterGain
    this.footsteps = new FootstepAudioSystem(
      this.audio.getAudioContext(),
      this.audio.getFootstepBus(),
      () => this.audio.isOutputSilent()
    );
    this.player.onFootstep = (foot, speed, isSprinting) => {
      if (this.vehicles.isDriving || !this.player.isGrounded || speed <= 0.35) {
        return;
      }
      this.footsteps.triggerFootstep(foot, speed, isSprinting);
    };
    this.player.onLocomotionStateChange = (movingGrounded) => {
      if (!movingGrounded || this.vehicles.isDriving) {
        this.footsteps.stopImmediately();
      }
    };

    // Sync Reset Gate (R) from PlayerController directly to GameEngine reset
    this.player.onResetRequested = () => {
      this.resetPlayerPosition();
    };

    // Snap initial camera behind player looking South (+Z)
    const spawn = this.player.defaultSpawn;
    this.cameraController.snapView(
      Math.PI,
      1.42,
      5.2,
      { x: spawn.x, y: spawn.y + 0.42, z: spawn.z }
    );

    // Patch all scene lit materials with shared GPU world-space cloud shadows (trees, roads, buses, buildings, birds, player)
    this.cloudShadows.attachToObject(this.scene);

    // Pre-compile both daytime & dusk campus light shader variants during load so dusk never stalls FPS
    this.campus.setNightLightingFactor(0.01);
    this.renderer.compile(this.scene, this.cameraController.camera);
    this.applyAtmosphereFrame(initialFrame, true);

    // 10. Attach Event Listeners
    window.addEventListener('resize', this.onResizeBound);
    window.addEventListener('orientationchange', this.onResizeBound);
    document.addEventListener('fullscreenchange', this.onResizeBound);
    document.addEventListener('webkitfullscreenchange', this.onResizeBound);
    window.visualViewport?.addEventListener('resize', this.onResizeBound);
    window.addEventListener('keydown', this.onKeyDownBound);
  }

  private createOutdoorIBLScene(
    stop: IBLStopDescriptor
  ): { scene: THREE.Scene; disposeResources: () => void } {
    const iblScene = new THREE.Scene();

    // Outdoor atmospheric sky dome for crisp outdoor reflections on metal, glass, and vehicles
    const skyGeo = new THREE.SphereGeometry(20, 24, 16);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uHorizon: { value: stop.horizon.clone() },
        uZenith: { value: stop.zenith.clone() },
        uGround: { value: new THREE.Vector3(0.24, 0.20, 0.16) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uHorizon;
        uniform vec3 uZenith;
        uniform vec3 uGround;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.65))
            : mix(uHorizon, uGround, smoothstep(0.0, -0.35, y));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    iblScene.add(new THREE.Mesh(skyGeo, skyMat));

    // Soft distant solar specular highlight disk in IBL aligned with keyframe sun direction
    const sunGeo = new THREE.SphereGeometry(1.6, 12, 12);
    const sunDiscMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(
        stop.sunSkyColor.x * 2.4,
        stop.sunSkyColor.y * 2.4,
        stop.sunSkyColor.z * 2.4
      ),
    });
    const sunDisc = new THREE.Mesh(sunGeo, sunDiscMat);
    sunDisc.position.copy(stop.sunDirection).multiplyScalar(14);
    iblScene.add(sunDisc);

    return {
      scene: iblScene,
      disposeResources: () => {
        skyGeo.dispose();
        skyMat.dispose();
        sunGeo.dispose();
        sunDiscMat.dispose();
      },
    };
  }

  private setupSkyAndSun(): void {
    // Living Sky Dome with continuous procedural clouds
    this.livingSky = new LivingSky({
      sunDirection: new THREE.Vector3(0.5, 0.64, -0.4),
      fogColor: this.fogColor,
      windDirection: new THREE.Vector2(0.65, 0.35),
      windSpeed: 0.018,
      cloudCoverage: 0.44,
    });
    this.scene.add(this.livingSky.mesh);

    // Directional Sunlight with 2048x2048 Soft Shadow Map
    this.dirLight = new THREE.DirectionalLight(0xfff3de, 2.25);
    this.dirLight.castShadow = true;

    this.dirLight.shadow.mapSize.width = this.shadowMapRes;
    this.dirLight.shadow.mapSize.height = this.shadowMapRes;
    this.dirLight.shadow.camera.near = 10;
    this.dirLight.shadow.camera.far = 380;
    this.dirLight.shadow.bias = -0.0004;
    this.dirLight.shadow.normalBias = 0.015;

    const shadowExtent = this.shadowExtent;
    this.dirLight.shadow.camera.left = -shadowExtent;
    this.dirLight.shadow.camera.right = shadowExtent;
    this.dirLight.shadow.camera.top = shadowExtent;
    this.dirLight.shadow.camera.bottom = -shadowExtent;

    this.scene.add(this.dirLight);
    this.scene.add(this.dirLight.target);

    // Natural sky-to-earth bounce fill light
    this.hemiLight = new THREE.HemisphereLight(0x89b7e8, 0x473a2c, 0.42);
    this.scene.add(this.hemiLight);

    // Minimal ambient floor so cast shadows keep natural blue-sky contrast
    this.ambientLight = new THREE.AmbientLight(0xfff4e0, 0.02);
    this.scene.add(this.ambientLight);
  }

  public applyAtmosphereFrame(frame: AtmosphereFrame, forceCloudRefresh = false): void {
    this.sunVec.copy(frame.shadowLightDirection);

    this.dirLight.color.copy(frame.shadowLightColor);
    this.dirLight.intensity = frame.shadowLightIntensity;
    if (this.player) {
      const p = this.player.getInterpolatedPosition();
      this.updateSnappedDirectionalShadow(p.x, p.z);
    } else {
      this.updateSnappedDirectionalShadow(0, 0);
    }

    this.hemiLight.color.copy(frame.hemiSkyColor);
    this.hemiLight.groundColor.copy(frame.hemiGroundColor);
    this.hemiLight.intensity = frame.hemiIntensity;
    this.ambientLight.intensity = frame.ambientIntensity;

    if (
      frame.iblStopIndex !== this.activeIblStopIndex &&
      this.iblStopTextures[frame.iblStopIndex]
    ) {
      this.scene.environment = this.iblStopTextures[frame.iblStopIndex];
      this.activeIblStopIndex = frame.iblStopIndex;
    }
    this.scene.environmentIntensity = frame.envIntensity;
    this.renderer.toneMappingExposure = frame.exposure;

    this.fogColor.copy(frame.fogColor);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.fogColor);
      this.scene.fog.density = frame.fogDensity;
    } else {
      this.scene.fog = new THREE.FogExp2(this.fogColor.clone(), frame.fogDensity);
    }

    this.livingSky.setAtmosphere({
      sunDirection: frame.sunDirection,
      moonDirection: frame.moonDirection,
      zenith: frame.zenith,
      midSky: frame.midSky,
      horizon: frame.horizon,
      sunColor: frame.sunSkyColor,
      fogColor: this.fogColor,
      cloudLitTint: frame.cloudLitTint,
      cloudShadeTint: frame.cloudShadeTint,
      sunDiscVisibility: frame.sunDiscVisibility,
      starVisibility: frame.starVisibility,
      moonVisibility: frame.moonVisibility,
      moonPhaseIllumination: frame.solar.lunar.illumination,
      moonlightStrength: frame.moonlightStrength,
      forceCloudRefresh,
    });

    if (this.cloudShadows && this.renderer && this.livingSky) {
      if (forceCloudRefresh) this.cloudShadows.invalidate();
      this.cloudShadows.update(
        this.renderer,
        this.sunVec,
        frame.solar.elevationDeg,
        this.livingSky.getDriftOffset(),
        this.livingSky.getMorphTime(),
        this.livingSky.getCloudCoverage(),
        forceCloudRefresh
      );
    }

    // Gradually activate campus street/architectural lighting from sunset (+4 deg) through civil dusk (-5.5 deg)
    if (this.campus) {
      const t = THREE.MathUtils.clamp((4.0 - frame.solar.elevationDeg) / 9.5, 0, 1);
      const duskFactor = t * t * (3 - 2 * t);
      this.campus.setNightLightingFactor(duskFactor);
    }

    // Sync time-aware natural wildlife with continuous solar state (preserving zero teleportation on jumps)
    if (this.birds) {
      this.birds.setSolarState({
        solarElevationDeg: frame.solar.elevationDeg,
        minutesSinceMidnight: frame.solar.minutesSinceMidnight,
        sunriseMinutes: frame.solar.sunriseMinutes,
        sunsetMinutes: frame.solar.sunsetMinutes,
        isTimeJump: forceCloudRefresh,
      });
    }

    if (this.player && this.physics) {
      this.updatePlayerContactShadow(frame.solar.elevationDeg);
    }
  }

  private finishTimeModeTransition(prevMinutes: number): void {
    const nextFrame = this.dayNightCycle.getCurrentFrame();
    let deltaMinutes = nextFrame.solar.minutesSinceMidnight - prevMinutes;
    if (deltaMinutes < -720) deltaMinutes += 1440;
    else if (deltaMinutes > 720) deltaMinutes -= 1440;
    this.livingSky?.advanceDriftForTimeJump(deltaMinutes);
    this.applyAtmosphereFrame(nextFrame, true);
    this.audio?.handleTimeJump();
    this.reportState();
  }

  public setTimePreview(hours: number, minutes = 0, seconds = 0): void {
    const prevMinutes = this.dayNightCycle.getCurrentFrame().solar.minutesSinceMidnight;
    this.dayNightCycle.setPreviewTime(hours, minutes, seconds);
    this.finishTimeModeTransition(prevMinutes);
  }

  public setDateTimePreview(
    year: number,
    month: number,
    day: number,
    hours: number,
    minutes = 0,
    seconds = 0
  ): void {
    const prevMinutes = this.dayNightCycle.getCurrentFrame().solar.minutesSinceMidnight;
    this.dayNightCycle.setPreviewDateTime(year, month, day, hours, minutes, seconds);
    this.finishTimeModeTransition(prevMinutes);
  }

  public setRealTimeMode(): void {
    const prevMinutes = this.dayNightCycle.getCurrentFrame().solar.minutesSinceMidnight;
    this.dayNightCycle.setRealTimeMode();
    this.finishTimeModeTransition(prevMinutes);
  }

  public setAcceleratedDayNight(speedMultiplier = 60, startFromHour?: number): void {
    const prevMinutes = this.dayNightCycle.getCurrentFrame().solar.minutesSinceMidnight;
    this.dayNightCycle.setAcceleratedMode(speedMultiplier, startFromHour);
    this.finishTimeModeTransition(prevMinutes);
  }

  private toggleVehicleInteraction(): void {
    if (this.vehicles.isDriving) {
      // Exit active vehicle
      this.vehicles.exitVehicle((x, y, z, facingAngle) => {
        this.player.teleportTo(x, y, z, facingAngle);
        this.player.setVisible(true);
      });
    } else {
      // Check proximity to vehicle
      const playerPos = this.player.getPosition();
      const nearby = this.vehicles.getNearbyVehicle(playerPos, 4.2);
      if (nearby) {
        this.footsteps?.stopImmediately();
        this.vehicles.enterVehicle(nearby);
        this.player.setVisible(false);
      }
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.code === 'KeyF') {
      this.toggleVehicleInteraction();
    }
  }

  public setTouchMode(enabled: boolean): void {
    this.cameraController?.setTouchMode(enabled);
    if (!enabled) {
      this.resetAllMobileInputs();
    }
  }

  public triggerContextAction(): void {
    if (this.vehicles.isDriving || this.vehicles.getNearbyVehicle(this.player.getPosition(), 4.2)) {
      this.toggleVehicleInteraction();
      return;
    }
    // On foot away from vehicles, contextual action triggers traversal/vault/jump
    this.player.triggerContextJumpPulse();
  }

  public resetAllMobileInputs(): void {
    this.player?.resetMobileInput();
  }

  private getEffectiveVehicleKeys(): Record<string, boolean> {
    const mi = this.player.mobileInput;
    if (Math.abs(mi.forward) < 0.15 && Math.abs(mi.right) < 0.15 && !mi.jump) {
      return this.player.keys;
    }
    const base = this.player.keys;
    const out = this.mobileDriveKeys;
    out['KeyW'] = Boolean(base['KeyW'] || base['ArrowUp'] || mi.forward > 0.15);
    out['KeyS'] = Boolean(base['KeyS'] || base['ArrowDown'] || mi.forward < -0.15);
    out['KeyA'] = Boolean(base['KeyA'] || base['ArrowLeft'] || mi.right < -0.15);
    out['KeyD'] = Boolean(base['KeyD'] || base['ArrowRight'] || mi.right > 0.15);
    out['Space'] = Boolean(base['Space'] || mi.jump);
    return out;
  }

  public start(): void {
    if (this.isRunning || this.isDisposed) return;
    this.isRunning = true;
    this.lastTime = performance.now();
    this.tick(this.lastTime);
  }

  private tick = (currentTime: number): void => {
    if (!this.isRunning || this.isDisposed) return;

    this.animationFrameId = requestAnimationFrame(this.tick);

    const frameDelta = Math.min((currentTime - this.lastTime) / 1000, 0.1);
    this.lastTime = currentTime;

    // Fixed-timestep physics accumulator (60Hz)
    this.accumulator += frameDelta;
    const cameraAzimuth = this.cameraController.getAzimuth();

    while (this.accumulator >= this.fixedTimeStep) {
      this.player.capturePreviousPhysicsTransform();
      this.physics.step();

      if (this.vehicles.isDriving && this.vehicles.activeVehicle) {
        this.vehicles.physicsUpdate(this.fixedTimeStep, this.getEffectiveVehicleKeys());
        // Keep player position anchored to vehicle so zone tracking & teleporting stays coherent
        const vPos = this.vehicles.activeVehicle.rigidBody.translation();
        this.player.rigidBody.setTranslation({ x: vPos.x, y: vPos.y + 1.0, z: vPos.z }, true);
        this.player.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        this.player.resetInterpolationHistory(vPos.x, vPos.y + 1.0, vPos.z);
      } else {
        this.player.physicsUpdate(this.fixedTimeStep, cameraAzimuth);
        this.vehicles.physicsUpdate(this.fixedTimeStep, this.player.keys);
        this.player.syncCurrentPhysicsTransform();
      }

      this.accumulator -= this.fixedTimeStep;
    }

    // Interpolate visual character transform by accumulator remainder alpha in [0, 1)
    const renderAlpha = this.accumulator / this.fixedTimeStep;
    this.player.updateVisuals(renderAlpha);
    this.vehicles.updateVisuals();
    this.campus.update(frameDelta, this.player.getPosition());

    // Continuous 24-hour Hyderabad Day/Night Cycle & Sky Updates
    const atmosphereFrame = this.dayNightCycle.update(frameDelta);
    this.applyAtmosphereFrame(atmosphereFrame, false);

    // Determine target entity for smooth interpolated camera follow & texel-snapped sunlight
    let focusPos: { x: number; y: number; z: number };
    let activeSpeed = this.player.currentSpeed;

    if (this.vehicles.isDriving && this.vehicles.activeVehicle) {
      const v = this.vehicles.activeVehicle;
      const vPos = v.rigidBody.translation();
      focusPos = { x: vPos.x, y: vPos.y + 0.6, z: vPos.z };
      activeSpeed = Math.abs(v.speed);

      // Follow vehicle with camera (distance = 7.5m for clear vehicle framing)
      this.cameraController.update(frameDelta, focusPos, 0.4, 7.5, v.collider);
    } else {
      focusPos = this.player.getInterpolatedPosition();
      this.cameraController.update(frameDelta, focusPos, 0.42, undefined, this.player.collider);
    }

    this.updatePlayerContactShadow(atmosphereFrame.solar.elevationDeg, focusPos);
    this.updateSnappedDirectionalShadow(focusPos.x, focusPos.z);

    // Update Shared Wind, Living Sky & continuous cloud simulation
    this.wind.update(frameDelta);
    this.livingSky.syncWind(this.wind.cloudSpeed, this.wind.windDir);
    const cloudDt = this.dayNightCycle.getMode() === 'ACCELERATED' ? frameDelta * 2.5 : frameDelta;
    this.livingSky.update(cloudDt, this.cameraController.camera.position, this.renderer);
    this.cloudShadows.update(
      this.renderer,
      this.sunVec,
      atmosphereFrame.solar.elevationDeg,
      this.livingSky.getDriftOffset(),
      this.livingSky.getMorphTime(),
      this.livingSky.getCloudCoverage()
    );

    // Attach cloud shadows cleanly to any async-loaded GLB models (trees, pigeons, eagle, buses, characters) during load window
    if (this.asyncGLBScanRemaining > 0) {
      this.asyncGLBScanRemaining -= frameDelta;
      this.asyncGLBAttachTimer -= frameDelta;
      if (this.asyncGLBAttachTimer <= 0) {
        this.asyncGLBAttachTimer = 0.75;
        this.cloudShadows.attachToObject(this.scene);
      }
    }

    // Update Bird Wildlife System (flocks, branch lifecycle, obstacle & vehicle avoidance, live wind perch sync)
    const activeVehiclePositions: { x: number; y: number; z: number }[] = [];
    this.vehicles.vehicles.forEach((v) => {
      const vp = v.rigidBody.translation();
      activeVehiclePositions.push({ x: vp.x, y: vp.y, z: vp.z });
    });
    this.birds.update(
      frameDelta,
      focusPos,
      this.cameraController.camera.position,
      activeVehiclePositions,
      this.wind
    );

    // Update Spatial Environmental Audio (wind, leaves, spatial bird calls, zone & day/night ambience)
    const audioZone = this.campus.detectZone(focusPos);
    this.audio.update(
      frameDelta,
      focusPos,
      audioZone.zone,
      atmosphereFrame.solar.elevationDeg,
      this.wind,
      this.birds
    );

    // Render WebGL frame
    this.renderer.render(this.scene, this.cameraController.camera);

    // FPS Counter
    this.frameCount++;
    this.fpsTimer += frameDelta;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.frameCount / this.fpsTimer);
      this.frameCount = 0;
      this.fpsTimer = 0;
    }

    // Report live state to React UI ~15 times per second
    this.statePublishTimer += frameDelta;
    if (this.statePublishTimer >= 0.066) {
      this.statePublishTimer = 0;
      this.reportState(activeSpeed);
    }
  };

  public reportState(activeSpeed = this.player.currentSpeed): void {
    if (!this.stateCallback) return;
    const playerPos = this.player.getPosition();
    const zoneInfo = this.campus.detectZone(playerPos);
    const nearbyVehicle = this.vehicles.isDriving ? null : this.vehicles.getNearbyVehicle(playerPos, 4.2);

    this.stateCallback({
      fps: this.currentFps,
      currentZone: zoneInfo.zone,
      zoneDescription: zoneInfo.description,
      playerPosition: {
        x: Number(playerPos.x.toFixed(1)),
        y: Number(playerPos.y.toFixed(1)),
        z: Number(playerPos.z.toFixed(1)),
      },
      playerRotationY:
        this.vehicles.isDriving && this.vehicles.activeVehicle
          ? this.vehicles.activeVehicle.yaw
          : this.player.getRotationY(),
      playerSpeed: Number(activeSpeed.toFixed(1)),
      isSprinting: this.player.isSprinting && activeSpeed > 0.25,
      isGrounded: this.player.isGrounded,
      isPointerLocked: this.cameraController.isPointerLocked,
      vehicleInteraction:
        this.vehicles.isDriving && this.vehicles.activeVehicle
          ? {
            vehicleId: this.vehicles.activeVehicle.id,
            vehicleName: this.vehicles.activeVehicle.name,
            isDriving: true,
            speedKmh: Math.round(Math.abs(this.vehicles.activeVehicle.speed) * 3.6),
          }
          : nearbyVehicle
            ? {
              vehicleId: nearbyVehicle.id,
              vehicleName: nearbyVehicle.name,
              isDriving: false,
              speedKmh: 0,
            }
            : null,
      activeCharacterId: this.player.activePreset?.id,
      activeCharacterName: this.player.activeCharacterName,
      dayNight: (() => {
        const solar = this.dayNightCycle.getCurrentFrame().solar;
        return {
          mode: solar.mode,
          formattedTime24: solar.formattedTime24,
          formattedTime12: solar.formattedTime12,
          formattedDate: solar.formattedDate,
          minutesSinceMidnight: solar.minutesSinceMidnight,
          phase: solar.phase,
          solarElevationDeg: solar.elevationDeg,
          solarAzimuthDeg: solar.azimuthDeg,
          sunriseFormatted: solar.sunriseFormatted,
          sunsetFormatted: solar.sunsetFormatted,
          moonPhaseName: solar.lunar.phaseName,
          moonIlluminationPct: solar.lunar.illuminationPct,
          moonElevationDeg: solar.lunar.elevationDeg,
          moonAzimuthDeg: solar.lunar.azimuthDeg,
        };
      })(),
      audio: this.audio ? this.audio.getSettings() : undefined,
      animDiag: this.player ? this.player.getAnimationDiagnosticState() : undefined,
    });
  }

  public updateAudioSettings(
    patch: Partial<Pick<AudioSettingsState, 'masterVolume' | 'environmentalVolume' | 'birdVolume' | 'windVolume' | 'footstepVolume' | 'muted'>>
  ): void {
    if (!this.audio) return;
    const prev = this.audio.getSettings();
    const nextMuted = patch.muted !== undefined ? Boolean(patch.muted) : prev.muted;
    const nextMaster = patch.masterVolume !== undefined ? patch.masterVolume : prev.masterVolume;
    this.audio.updateSettings(patch);
    if (nextMuted || nextMaster <= 0.001) {
      this.footsteps?.stopImmediately();
    } else {
      void this.audio.unlock();
    }
    this.reportState();
  }

  public async selectCharacter(presetOrUrl: import('../types/game').CharacterPreset | string): Promise<void> {
    await this.player.setCharacter(presetOrUrl);
    const pos = this.player.getPosition();
    this.player.resetInterpolationHistory(pos.x, pos.y, pos.z, this.player.getRotationY());
    this.cloudShadows?.attachToObject(this.scene);
    this.reportState();
  }

  public onStateUpdate(callback: (state: GameState) => void): void {
    this.stateCallback = callback;
  }

  public requestPointerLock(): void {
    this.cameraController.requestPointerLock();
  }

  public resetPlayerPosition(): void {
    if (this.vehicles.isDriving) {
      this.vehicles.exitVehicle((x, y, z, facingAngle) => {
        this.player.teleportTo(x, y, z, facingAngle);
        this.player.setVisible(true);
      });
    } else {
      this.player.resetPosition();
    }
    const spawn = this.player.defaultSpawn;
    this.cameraController.snapView(
      Math.PI,
      1.42,
      5.2,
      { x: spawn.x, y: spawn.y + 0.42, z: spawn.z }
    );
  }

  public teleportPlayer(x: number, y: number, z: number, facingAngle: number = 0): void {
    if (this.vehicles.isDriving) {
      this.vehicles.exitVehicle((ex, ey, ez, ef) => {
        this.player.teleportTo(x, y, z, facingAngle || ef);
        this.player.setVisible(true);
      });
    } else {
      this.player.teleportTo(x, y, z, facingAngle);
    }
    this.cameraController.snapView(
      facingAngle + Math.PI,
      1.25,
      3.4,
      { x, y: y + 0.42, z }
    );
  }

  private initPlayerContactShadow(): void {
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(32, 32, 3, 32, 32, 30);
      grad.addColorStop(0.0, 'rgba(4, 6, 10, 0.86)');
      grad.addColorStop(0.38, 'rgba(4, 6, 10, 0.54)');
      grad.addColorStop(0.72, 'rgba(4, 6, 10, 0.18)');
      grad.addColorStop(1.0, 'rgba(4, 6, 10, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 64, 64);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(1.05, 1.05);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.renderOrder = 3;
    mesh.position.set(this.player.defaultSpawn.x, 0.045, this.player.defaultSpawn.z);
    this.scene.add(mesh);
    this.playerContactShadowTex = tex;
    this.playerContactShadowMat = mat;
    this.playerContactShadowMesh = mesh;
  }

  /**
   * Snaps the directional light target in light-space orthographic texel increments so
   * world shadows remain sub-texel stationary across the campus while running or turning.
   */
  private updateSnappedDirectionalShadow(focusX: number, focusZ: number): void {
    this.shadowForward.copy(this.sunVec).normalize();
    const refUp = Math.abs(this.shadowForward.y) > 0.995 ? this.altUp : this.worldUp;
    this.shadowRight.crossVectors(refUp, this.shadowForward).normalize();
    this.shadowUp.crossVectors(this.shadowForward, this.shadowRight).normalize();

    const texelSize = (this.shadowExtent * 2) / this.shadowMapRes;
    const rawU = focusX * this.shadowRight.x + focusZ * this.shadowRight.z;
    const rawV = focusX * this.shadowUp.x + focusZ * this.shadowUp.z;
    const rawW = focusX * this.shadowForward.x + focusZ * this.shadowForward.z;

    const snapU = Math.round(rawU / texelSize) * texelSize;
    const snapV = Math.round(rawV / texelSize) * texelSize;

    const tx = this.shadowRight.x * snapU + this.shadowUp.x * snapV + this.shadowForward.x * rawW;
    const ty = this.shadowRight.y * snapU + this.shadowUp.y * snapV + this.shadowForward.y * rawW;
    const tz = this.shadowRight.z * snapU + this.shadowUp.z * snapV + this.shadowForward.z * rawW;

    this.dirLight.target.position.set(tx, ty, tz);
    this.dirLight.position.set(
      tx + this.shadowForward.x * 160,
      ty + this.shadowForward.y * 160,
      tz + this.shadowForward.z * 160
    );
    this.dirLight.target.updateMatrixWorld();
    this.dirLight.updateMatrixWorld();
  }

  private updatePlayerContactShadow(
    solarElevationDeg: number,
    interpolatedPlayerPos?: { x: number; y: number; z: number }
  ): void {
    if (!this.playerContactShadowMesh || !this.playerContactShadowMat) return;
    if (this.vehicles.isDriving) {
      this.playerContactShadowMesh.visible = false;
      return;
    }
    this.playerContactShadowMesh.visible = true;
    const p = interpolatedPlayerPos ?? this.player.getInterpolatedPosition();
    const footY = p.y - 0.83;

    // Project onto exact supporting terrain/step height below character via downward raycast
    this.shadowRayOrigin.x = p.x;
    this.shadowRayOrigin.y = p.y - 0.15;
    this.shadowRayOrigin.z = p.z;
    const hit = this.physics.castRay(
      this.shadowRayOrigin,
      this.shadowRayDir,
      5.0,
      true,
      this.player.collider
    );
    const groundY = hit?.point ? hit.point.y : this.player.isGrounded ? footY : this.lastGroundedShadowY;
    this.lastGroundedShadowY = groundY;

    const airHeight = Math.max(0, footY - groundY);
    const heightScale = 1.0 + Math.min(airHeight * 0.45, 0.4);
    const heightFade = Math.max(0.15, 1.0 - airHeight * 0.85);
    // Crisp contact grounding shadow under night/dusk architectural lights while staying subtle in sunlight
    const nightBoost = THREE.MathUtils.clamp((6.0 - solarElevationDeg) / 14.0, 0, 1);
    const baseOpacity = 0.26 + nightBoost * 0.56;
    this.playerContactShadowMat.opacity = baseOpacity * heightFade;
    this.playerContactShadowMesh.scale.set(heightScale, 1, heightScale);
    this.playerContactShadowMesh.position.set(p.x, groundY + 0.046, p.z);
  }

  private handleViewportChange(): void {
    this.onResize();
    if (this.resizeSettleTimer !== null) {
      window.clearTimeout(this.resizeSettleTimer);
    }
    this.resizeSettleTimer = window.setTimeout(() => {
      this.resizeSettleTimer = null;
      this.onResize();
    }, 120);
  }

  private onResize(): void {
    if (!this.renderer || !this.cameraController) return;
    const width = Math.max(1, Math.round(window.visualViewport?.width ?? window.innerWidth));
    const height = Math.max(1, Math.round(window.visualViewport?.height ?? window.innerHeight));
    this.renderer.setSize(width, height);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.cameraController.resize(width, height);
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.isRunning = false;

    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }

    if (this.resizeSettleTimer !== null) {
      window.clearTimeout(this.resizeSettleTimer);
      this.resizeSettleTimer = null;
    }

    window.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('orientationchange', this.onResizeBound);
    document.removeEventListener('fullscreenchange', this.onResizeBound);
    document.removeEventListener('webkitfullscreenchange', this.onResizeBound);
    window.visualViewport?.removeEventListener('resize', this.onResizeBound);
    window.removeEventListener('keydown', this.onKeyDownBound);

    this.dayNightCycle?.dispose();
    for (const envTex of this.iblStopTextures) {
      envTex?.dispose();
    }
    this.iblStopTextures = [];

    this.cameraController?.dispose();
    this.player?.dispose();
    if (this.playerContactShadowMesh) {
      this.playerContactShadowMesh.geometry.dispose();
      this.playerContactShadowMesh.removeFromParent();
      this.playerContactShadowMesh = null;
    }
    this.playerContactShadowMat?.dispose();
    this.playerContactShadowTex?.dispose();
    this.vehicles?.dispose();
    this.campus?.dispose();
    this.livingSky?.dispose();
    this.cloudShadows?.dispose();
    this.footsteps?.dispose();
    this.audio?.dispose();
    this.birds?.dispose();
    this.physics?.dispose();
    this.renderer?.dispose();
  }
}

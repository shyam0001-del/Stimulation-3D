import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { PhysicsWorld } from './PhysicsWorld';
import {
  StaircaseFootIK,
  StaircaseState,
  StairFlightSpec,
  findActiveStairFlight,
} from './StaircaseFootIK';
import { ParkourTraversalSystem, TraversalState } from './ParkourTraversalSystem';
import { CharacterPreset, CHARACTER_PRESETS } from '../types/game';

const GRAVITY_MAG = 9.81;

const MIXAMO_RETARGET_BONES = [
  'mixamorigHips',
  'mixamorigSpine',
  'mixamorigSpine1',
  'mixamorigSpine2',
  'mixamorigNeck',
  'mixamorigHead',
  'mixamorigLeftShoulder',
  'mixamorigLeftArm',
  'mixamorigLeftForeArm',
  'mixamorigLeftHand',
  'mixamorigRightShoulder',
  'mixamorigRightArm',
  'mixamorigRightForeArm',
  'mixamorigRightHand',
  'mixamorigLeftUpLeg',
  'mixamorigLeftLeg',
  'mixamorigLeftFoot',
  'mixamorigLeftToeBase',
  'mixamorigRightUpLeg',
  'mixamorigRightLeg',
  'mixamorigRightFoot',
  'mixamorigRightToeBase',
];

export class PlayerController {
  public mesh: THREE.Group;
  public rigidBody: RAPIER.RigidBody;
  public collider: RAPIER.Collider;

  private physics: PhysicsWorld;
  public gltfLoader: GLTFLoader;

  // Character physical dimensions (1.75m human standard)
  public readonly targetHeight = 1.75;
  private readonly capsuleHalfHeight = 0.48;
  private readonly capsuleRadius = 0.35;

  // Movement Speeds (m/s) — Preserved original walk & sprint speeds
  private readonly walkSpeed = 2.75;
  private readonly sprintSpeed = 6.28;
  private readonly acceleration = 16.0;
  private readonly deceleration = 11.0;

  // State
  public isGrounded = true;
  public isSprinting = false;
  public currentSpeed = 0;
  public currentVel = { x: 0, y: 0, z: 0 };
  private walkCycle = 0;
  private groundGraceTimer = 0;
  private wasSpacePressed = false;
  private jumpCooldown = 0;

  // Isolated mobile touch input channels (remain 0/false on desktop)
  public mobileInput = {
    forward: 0,
    right: 0,
    sprint: false,
    jump: false,
  };
  private mobileContextJump = false;

  // Context-Aware Jump, Obstacle & Staircase Locomotion State
  private airTime = 0;
  private peakFallSpeed = 0;
  private landingTimer = 0;
  private expectedAscentTime = 0.32;
  private jumpElapsed = 0;
  private isJumpAscending = false;
  private prevGrounded = true;
  private prevCapsulePos: { x: number; y: number; z: number } | null = null;
  private smoothedActualSpeed = 0;
  private isBlockedAgainstWall = false;

  // Separate visual render interpolation state (authoritative physics remains in rigidBody)
  private readonly prevRenderPos = new THREE.Vector3();
  private readonly currRenderPos = new THREE.Vector3();
  private readonly interpolatedPos = new THREE.Vector3();
  private prevRenderYaw = 0;
  private currRenderYaw = 0;
  private hasRenderHistory = false;

  // Separate render-time skeletal pose interpolation state (slerped per render frame without double-stepping AnimationMixer)
  private poseBones: THREE.Object3D[] = [];
  private prevPoseQuats: THREE.Quaternion[] = [];
  private currPoseQuats: THREE.Quaternion[] = [];
  private poseHipsBone: THREE.Object3D | null = null;
  private readonly prevHipsPos = new THREE.Vector3();
  private readonly currHipsPos = new THREE.Vector3();
  private hasPoseHistory = false;
  private snapNextPoseHistory = false;
  private diagBones: { lHip: THREE.Object3D | null; rHip: THREE.Object3D | null; lKnee: THREE.Object3D | null; rKnee: THREE.Object3D | null } = {
    lHip: null,
    rHip: null,
    lKnee: null,
    rKnee: null,
  };
  private diagRestQuats: { lHip: THREE.Quaternion; rHip: THREE.Quaternion; lKnee: THREE.Quaternion; rKnee: THREE.Quaternion } = {
    lHip: new THREE.Quaternion(),
    rHip: new THREE.Quaternion(),
    lKnee: new THREE.Quaternion(),
    rKnee: new THREE.Quaternion(),
  };
  private diagTrace: Record<string, unknown>[] = [];
  private activeStairFlight: StairFlightSpec | null = null;
  public stairState: StaircaseState = 'NONE';
  private stairIK = new StaircaseFootIK();
  private parkour: ParkourTraversalSystem;
  public traversalState: TraversalState = 'NONE';
  private landingDuration = 0.34;
  private landingKind: 'SOFT' | 'MEDIUM' | 'HEAVY_STATIC' | 'ROLL' = 'SOFT';
  private rollForwardDir = { x: 0, z: 0 };
  private isHeavyLanding = false;
  private currentModelMesh: THREE.Object3D | null = null;
  private sharedJumpSourceScene: THREE.Object3D | null = null;
  private sharedJumpSourceClip: THREE.AnimationClip | null = null;
  private sharedJumpCache = new Map<string, THREE.AnimationClip>();

  // Rigged GLTF Model & Animation Mixer
  private mixer: THREE.AnimationMixer | null = null;
  private animations: Map<string, THREE.AnimationAction> = new Map();
  private sharedClips: Map<string, THREE.AnimationClip> = new Map();
  private currentAction: THREE.AnimationAction | null = null;
  public isGltfLoaded = false;
  private prevStridePhase = -1;
  private prevMovingGrounded = false;
  public onFootstep?: (foot: 'left' | 'right', speed: number, isSprinting: boolean) => void;
  public onLocomotionStateChange?: (movingGrounded: boolean) => void;

  // Active Character Representation
  public activePreset: CharacterPreset | null = null;
  public activeCharacterName = 'Aarav';
  private currentModelContainer: THREE.Group | null = null;

  // Procedural Fallback Meshes
  private proceduralGroup: THREE.Group;
  private torsoGroup!: THREE.Group;
  private leftArmGroup!: THREE.Group;
  private rightArmGroup!: THREE.Group;
  private leftLegGroup!: THREE.Group;
  private rightLegGroup!: THREE.Group;

  // Input Tracking
  public keys: Record<string, boolean> = {};

  // Reset Request Callback (delegated to GameEngine to sync player & camera)
  public onResetRequested?: () => void;

  // Spawn Point: North Main Entrance Gate Forecourt, facing South (+Z) into campus
  public readonly defaultSpawn = { x: 25.0, y: 1.0, z: -184.0 };
  private pendingTeleport: { x: number; y: number; z: number; facingAngle: number } | null = null;

  constructor(scene: THREE.Scene, physics: PhysicsWorld) {
    this.physics = physics;
    this.parkour = new ParkourTraversalSystem(physics);
    this.gltfLoader = new GLTFLoader();
    const dracoLoader = new DRACOLoader();
    dracoLoader.setDecoderPath('/draco/gltf/');
    this.gltfLoader.setDRACOLoader(dracoLoader);

    // 1. Create Rapier Physics Dynamic Capsule
    const { body, collider } = this.physics.createDynamicCapsule(
      this.defaultSpawn.x,
      this.defaultSpawn.y,
      this.defaultSpawn.z,
      this.capsuleHalfHeight,
      this.capsuleRadius,
      70.0
    );
    this.rigidBody = body;
    this.collider = collider;

    // 2. Create Root Character Container Group
    this.mesh = new THREE.Group();
    this.mesh.name = 'PlayerCharacter';
    this.mesh.rotation.y = 0; // Face South (+Z) down central 12M spine
    scene.add(this.mesh);

    // 3. Immediate Procedural Articulated Student Mesh (visible while GLTF decodes)
    this.proceduralGroup = this.createProceduralStudentMesh();
    this.mesh.add(this.proceduralGroup);

    // 4. Initialize Student Character from Presets / Cache
    const savedPresetId = (typeof localStorage !== 'undefined' && localStorage.getItem('cvr_selected_avatar_id')) || 'remy';
    this.initCharacters(savedPresetId);

    // 5. Setup Keyboard Listeners
    this.setupInputs();
  }

  /**
   * Initializes shared animations and sets initial character preset
   */
  public async initCharacters(initialPresetId = 'remy'): Promise<void> {
    try {
      // Preload avatar_male.glb and remy.glb in parallel to populate shared Mixamo clips cleanly
      const [maleGltf, remyGltf] = await Promise.all([
        this.gltfLoader.loadAsync('/models/avatar_male.glb'),
        this.gltfLoader.loadAsync('/models/remy.glb').catch(() => null),
      ]);
      if (maleGltf.animations) {
        maleGltf.animations.forEach((clip) => {
          const lower = clip.name.toLowerCase();
          this.sharedClips.set(lower, clip);
        });
      }
      if (remyGltf?.animations) {
        const jClip = remyGltf.animations.find((c) => c.name.toLowerCase() === 'jump');
        if (jClip) {
          const normalizedTemplate = SkeletonUtils.clone(remyGltf.scene);
          const rawBox = new THREE.Box3().setFromObject(normalizedTemplate);
          const rawH = rawBox.getSize(new THREE.Vector3()).y || 1.75;
          const s = this.targetHeight / rawH;
          normalizedTemplate.scale.set(s, s, s);
          normalizedTemplate.updateMatrixWorld(true);
          const scaledBox = new THREE.Box3().setFromObject(normalizedTemplate);
          const ctr = scaledBox.getCenter(new THREE.Vector3());
          normalizedTemplate.position.set(-ctr.x, -scaledBox.min.y, -ctr.z);
          normalizedTemplate.updateMatrixWorld(true);
          this.sharedJumpSourceScene = normalizedTemplate;
          this.sharedJumpSourceClip = jClip;
        }
      }

      // Apply initial preset
      const preset = CHARACTER_PRESETS.find((p) => p.id === initialPresetId) || CHARACTER_PRESETS[0];
      await this.setCharacter(preset);
    } catch (err) {
      console.warn('Fallback character initialization:', err);
      const preset = CHARACTER_PRESETS.find((p) => p.id === initialPresetId) || CHARACTER_PRESETS[0];
      await this.setCharacter(preset);
    }
  }

  /**
   * Loads and live-swaps character model (presets or custom user .glb)
   */
  public async setCharacter(presetOrUrl: CharacterPreset | string): Promise<void> {
    let preset: CharacterPreset | null = null;
    let url = '';

    if (typeof presetOrUrl === 'string') {
      const found = CHARACTER_PRESETS.find((p) => p.id === presetOrUrl || p.modelUrl === presetOrUrl);
      if (found) {
        preset = found;
        url = found.modelUrl;
      } else {
        url = presetOrUrl;
      }
    } else {
      preset = presetOrUrl;
      url = preset.modelUrl;
    }

    if (preset) {
      this.activePreset = preset;
      this.activeCharacterName = preset.name;
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('cvr_selected_avatar_id', preset.id);
      }
    } else {
      this.activePreset = null;
      this.activeCharacterName = 'Custom Avatar';
    }

    try {
      const gltf = await this.gltfLoader.loadAsync(url);
      const model = gltf.scene;
      model.name = 'RiggedStudentGLTF';

      // 1. Metric Normalization: Measure exact height and scale to 1.75m
      const rawBox = new THREE.Box3().setFromObject(model);
      const rawSize = rawBox.getSize(new THREE.Vector3());
      const rawHeight = rawSize.y || 1.75;
      const uniformScale = this.targetHeight / rawHeight;
      model.scale.set(uniformScale, uniformScale, uniformScale);

      // 2. Place soles cleanly at y = 0 and center horizontally
      const scaledBox = new THREE.Box3().setFromObject(model);
      const center = scaledBox.getCenter(new THREE.Vector3());
      model.position.set(-center.x, -scaledBox.min.y, -center.z);

      // 3. Natural Forward Alignment:
      // Xbot and Michelle glTF models face forward along +Z.
      const pivot = new THREE.Group();
      pivot.name = 'CharacterPivot';
      pivot.rotation.y = 0;
      pivot.add(model);

      // 4. Customize Materials & Colors
      model.traverse((child) => {
        if (child instanceof THREE.Mesh || child instanceof THREE.SkinnedMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          child.frustumCulled = false; // Prevent skinned limbs from clipping

          if (preset && child.material) {
            const origMat = child.material as THREE.MeshStandardMaterial;
            if (child.material.name === 'Beta_Joints_MAT') {
              // Accent joints / trim (dark navy or gold)
              child.material = new THREE.MeshStandardMaterial({
                color: new THREE.Color(preset.outfit.accentColor),
                roughness: 0.45,
                metalness: 0.2,
              });
            } else if (child.material.name === 'asdf1:Beta_HighLimbsGeoSG2') {
              // Main torso, limbs & hoodie coat
              child.material = new THREE.MeshStandardMaterial({
                color: new THREE.Color(preset.outfit.primaryColor),
                roughness: 0.55,
                metalness: 0.1,
              });
            } else if (child.material.name === 'Ch03_Body') {
              // Female jacket & casual wear tint
              const cloned = origMat.clone();
              cloned.color = new THREE.Color(preset.outfit.primaryColor);
              child.material = cloned;
            } else if (preset.id === 'remy') {
              // Remy PBR Material Realism: normal maps, soft fabric reflections & hair alpha cutout
              const mats = Array.isArray(child.material) ? child.material : [child.material];
              mats.forEach((mat) => {
                const stdMat = mat as THREE.MeshStandardMaterial;
                if (child.name === 'Hair' || mat.name === 'Hairmat') {
                  mat.transparent = false;
                  mat.depthWrite = true;
                  mat.alphaTest = 0.5;
                  mat.alphaToCoverage = true;
                  if (stdMat.normalMap) stdMat.normalScale.set(0.6, 0.6);
                  stdMat.roughness = 0.65;
                  stdMat.envMapIntensity = 0.35; // Natural sheen along soft black hair strands
                  mat.needsUpdate = true;
                } else if (child.name === 'Eyelashes' || mat.name === 'Eyelashmat') {
                  mat.transparent = false;
                  mat.depthWrite = true;
                  mat.alphaTest = 0.7;
                  mat.alphaToCoverage = true;
                  mat.needsUpdate = true;
                } else if (child.name === 'Tops' || mat.name === 'Topmat') {
                  if (stdMat.normalMap) stdMat.normalScale.set(1.0, 1.0);
                  stdMat.roughnessMap = null;
                  stdMat.metalnessMap = null;
                  stdMat.roughness = 0.95;
                  stdMat.metalness = 0.0;
                  stdMat.envMapIntensity = 0.05; // Plain matte navy cotton T-shirt
                  mat.needsUpdate = true;
                } else if (child.name === 'Bottoms' || mat.name === 'Bottommat') {
                  if (stdMat.normalMap) stdMat.normalScale.set(1.0, 1.0);
                  stdMat.roughnessMap = null;
                  stdMat.metalnessMap = null;
                  stdMat.roughness = 0.95;
                  stdMat.metalness = 0.0;
                  stdMat.envMapIntensity = 0.05; // Dark blue matte denim jeans
                  mat.needsUpdate = true;
                } else if (child.name === 'Shoes' || mat.name === 'Shoesmat') {
                  if (stdMat.normalMap) stdMat.normalScale.set(1.0, 1.0);
                  stdMat.roughness = 0.80;
                  stdMat.metalness = 0.0;
                  stdMat.envMapIntensity = 0.20; // Clean white sneakers
                  mat.needsUpdate = true;
                } else if (child.name === 'Body' || mat.name === 'Bodymat') {
                  if (stdMat.normalMap) stdMat.normalScale.set(0.7, 0.7); // Subtle skin pores/musculature
                  stdMat.roughness = 0.78;
                  stdMat.envMapIntensity = 0.45;
                  mat.needsUpdate = true;
                }
              });
            }
          }
        }
      });

      // 5. Attach Stylized 3D College Backpack to Spine Bone (if enabled for preset)
      const spineBone =
        model.getObjectByName('mixamorigSpine1') ||
        model.getObjectByName('mixamorig:Spine1') ||
        model.getObjectByName('mixamorigSpine') ||
        model.getObjectByName('mixamorig:Spine');
      if (spineBone && (!preset || preset.hasBackpack !== false)) {
        const backpack = this.createSpineBackpackMesh(preset ? preset.outfit.backpackColor : '#f97316');
        spineBone.add(backpack);
      }

      // 6. Setup AnimationMixer & Clip Bindings
      if (this.mixer) {
        this.mixer.stopAllAction();
      }
      this.mixer = new THREE.AnimationMixer(model);
      this.animations.clear();

      // Collect available clips from glTF
      const clipsToBind: THREE.AnimationClip[] = [];
      if (gltf.animations && gltf.animations.length > 0) {
        gltf.animations.forEach((clip) => {
          this.normalizeRunClipLoopStart(clip);
          clipsToBind.push(clip);
          const lower = clip.name.toLowerCase();
          if (['idle', 'walk', 'run', 'jump'].includes(lower)) {
            this.sharedClips.set(lower, clip);
          }
        });
      }

      // If glTF lacks walk/run/idle (e.g. Michelle.glb), bind adapted clips from shared Mixamo library
      ['idle', 'walk', 'run'].forEach((clipName) => {
        const hasClip = clipsToBind.some((c) => c.name.toLowerCase() === clipName);
        if (!hasClip && this.sharedClips.has(clipName)) {
          const rawClip = this.sharedClips.get(clipName)!;
          // Adapt shared clip for meter-scaled skeletons (like Michelle.glb)
          const adaptedClip = rawClip.clone();
          adaptedClip.name = clipName;
          adaptedClip.tracks = adaptedClip.tracks.filter((t) => {
            if (t.name.endsWith('.position')) {
              if (t.name.includes('Hips') || t.name.includes('hips')) {
                // Scale root hip translation from Mixamo centimeters to meters
                for (let i = 0; i < t.values.length; i++) {
                  t.values[i] *= 0.01;
                }
                return true;
              }
              // Drop non-hip position tracks so character maintains its own natural skeletal bone offsets
              return false;
            }
            // Keep all rotation (quaternion) tracks
            return true;
          });
          clipsToBind.push(adaptedClip);
        }
      });

      // Bind native Remy Mixamo jump clip retargeted onto characters lacking a dedicated jump (e.g. Aarav)
      const hasNativeJump = clipsToBind.some((c) => c.name.toLowerCase() === 'jump');
      if (!hasNativeJump && this.sharedJumpSourceScene && this.sharedJumpSourceClip) {
        const cacheKey = preset ? preset.id : url;
        let retargetedJump = this.sharedJumpCache.get(cacheKey);
        if (!retargetedJump) {
          retargetedJump = this.retargetMixamoJumpClip(model, this.sharedJumpSourceScene, this.sharedJumpSourceClip) || undefined;
          if (retargetedJump) {
            this.sharedJumpCache.set(cacheKey, retargetedJump);
          }
        }
        if (retargetedJump) {
          clipsToBind.push(retargetedJump);
        }
      }

      // Bind all actions to mixer (LoopRepeat keeps action active cleanly across phase scrubbing)
      clipsToBind.forEach((clip) => {
        if (this.mixer) {
          const action = this.mixer.clipAction(clip);
          const lower = clip.name.toLowerCase();
          if (lower === 'jump') {
            action.setLoop(THREE.LoopRepeat, Infinity);
            action.clampWhenFinished = false;
          }
          this.animations.set(clip.name.toLowerCase(), action);
          this.animations.set(clip.name, action);
        }
      });

      // Bind Staircase Foot IK and Parkour Arm/Foot IK against the character's rest pose before playing idle
      this.stairIK.bindCharacter(model, 0);
      this.parkour.bindCharacter(model);
      this.currentModelMesh = model;

      // Asynchronously load & retarget traversal clips (vault, freefall, landing) for this rig
      const traversalCacheKey = preset ? preset.id : url;
      const expectedMesh = model;
      void this.parkour.prepareClipsForCharacter(traversalCacheKey, expectedMesh).then((bundle) => {
        if (!bundle || !this.mixer || this.currentModelMesh !== expectedMesh) return;
        const bindTraversal = (clip: THREE.AnimationClip, loopOnce: boolean) => {
          if (!this.mixer) return;
          const act = this.mixer.clipAction(clip);
          if (loopOnce) {
            act.setLoop(THREE.LoopOnce, 1);
            act.clampWhenFinished = true;
          } else {
            act.setLoop(THREE.LoopRepeat, Infinity);
            act.clampWhenFinished = false;
          }
          this.animations.set(clip.name.toLowerCase(), act);
        };
        bindTraversal(bundle.vault, true);
        bindTraversal(bundle.climbUp, true);
        bindTraversal(bundle.fallIdle, false);
        bindTraversal(bundle.landing, true);
        bindTraversal(bundle.landHeavy, true);
        bindTraversal(bundle.parkourRoll, true);
      });

      // Start initial idle state
      this.prevStridePhase = -1;
      const idleAction = this.animations.get('idle') || this.animations.get('Idle');
      if (idleAction) {
        idleAction.play();
        this.currentAction = idleAction;
        this.mixer?.update(0);
      }
      this.bindPoseInterpolation(model);
      const findDiagBone = (re: RegExp): THREE.Object3D | null => {
        let found: THREE.Object3D | null = null;
        model.traverse((o) => {
          if (!found && re.test(o.name)) found = o;
        });
        return found;
      };
      this.diagBones = {
        lHip: findDiagBone(/LeftUpLeg$/i),
        rHip: findDiagBone(/RightUpLeg$/i),
        lKnee: findDiagBone(/LeftLeg$/i),
        rKnee: findDiagBone(/RightLeg$/i),
      };
      if (this.diagBones.lHip) this.diagRestQuats.lHip.copy(this.diagBones.lHip.quaternion);
      if (this.diagBones.rHip) this.diagRestQuats.rHip.copy(this.diagBones.rHip.quaternion);
      if (this.diagBones.lKnee) this.diagRestQuats.lKnee.copy(this.diagBones.lKnee.quaternion);
      if (this.diagBones.rKnee) this.diagRestQuats.rKnee.copy(this.diagBones.rKnee.quaternion);

      // 7. Live Swap Container in this.mesh
      if (this.currentModelContainer) {
        this.mesh.remove(this.currentModelContainer);
      }
      this.mesh.remove(this.proceduralGroup);
      this.currentModelContainer = pivot;
      this.mesh.add(pivot);
      this.isGltfLoaded = true;
    } catch (err) {
      console.error('Failed to set character:', err);
    }
  }

  /**
   * Builds a properly proportioned 3D college backpack (metric meters) for spine bone
   */
  private createSpineBackpackMesh(backpackColor = '#f97316'): THREE.Group {
    const group = new THREE.Group();
    group.name = 'StudentBackpack';

    const backpackMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(backpackColor),
      roughness: 0.65,
      metalness: 0.1,
    });
    const pocketMat = new THREE.MeshStandardMaterial({
      color: new THREE.Color(backpackColor).multiplyScalar(0.82),
      roughness: 0.7,
    });
    const strapMat = new THREE.MeshStandardMaterial({
      color: 0x18181b, // Dark nylon straps
      roughness: 0.8,
    });
    const zipperMat = new THREE.MeshStandardMaterial({
      color: 0xd4d4d8,
      metalness: 0.85,
      roughness: 0.3,
    });

    // Main pack body: 0.30m wide, 0.38m tall, 0.16m deep
    const mainMesh = new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.38, 0.16), backpackMat);
    mainMesh.castShadow = true;
    group.add(mainMesh);

    // Front pocket
    const pocketMesh = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.08), pocketMat);
    pocketMesh.position.set(0, -0.05, 0.11);
    pocketMesh.castShadow = true;
    group.add(pocketMesh);

    // Silver zipper pull
    const zipperMesh = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.02, 0.02), zipperMat);
    zipperMesh.position.set(0, 0.06, 0.155);
    group.add(zipperMesh);

    // Left and Right straps
    const strapGeo = new THREE.BoxGeometry(0.045, 0.34, 0.03);
    const leftStrap = new THREE.Mesh(strapGeo, strapMat);
    leftStrap.position.set(-0.10, 0.02, -0.08);
    group.add(leftStrap);

    const rightStrap = new THREE.Mesh(strapGeo, strapMat);
    rightStrap.position.set(0.10, 0.02, -0.08);
    group.add(rightStrap);

    // Position securely on back of spine
    group.position.set(0, -0.05, -0.15);
    group.rotation.x = Math.PI; // Flip so pocket faces outward
    return group;
  }

  /**
   * Procedural stylized student mesh fallback
   */
  private createProceduralStudentMesh(): THREE.Group {
    const root = new THREE.Group();
    root.name = 'ProceduralStudentMesh';

    const skinMat = new THREE.MeshLambertMaterial({ color: 0xdeb887 });
    const hoodieMat = new THREE.MeshLambertMaterial({ color: 0x14b8a6 }); // Teal hoodie
    const pantsMat = new THREE.MeshLambertMaterial({ color: 0x1e293b }); // Dark denim
    const shoeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const backpackMat = new THREE.MeshLambertMaterial({ color: 0xe67e22 });
    const hairMat = new THREE.MeshLambertMaterial({ color: 0x211a14 });

    this.torsoGroup = new THREE.Group();
    this.torsoGroup.position.set(0, 0.85, 0);

    const torsoMesh = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.55, 0.3), hoodieMat);
    torsoMesh.castShadow = true;
    this.torsoGroup.add(torsoMesh);

    const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.34, 0.32), skinMat);
    head.position.set(0, 0.44, 0);
    head.castShadow = true;
    this.torsoGroup.add(head);

    const hair = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.14, 0.34), hairMat);
    hair.position.set(0, 0.15, 0);
    head.add(hair);

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.42, 0.2), backpackMat);
    backpack.position.set(0, -0.02, -0.22);
    backpack.castShadow = true;
    this.torsoGroup.add(backpack);

    // Arms
    this.leftArmGroup = new THREE.Group();
    this.leftArmGroup.position.set(-0.32, 0.2, 0);
    const leftArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.16), hoodieMat);
    leftArmMesh.position.set(0, -0.2, 0);
    leftArmMesh.castShadow = true;
    this.leftArmGroup.add(leftArmMesh);
    this.torsoGroup.add(this.leftArmGroup);

    this.rightArmGroup = new THREE.Group();
    this.rightArmGroup.position.set(0.32, 0.2, 0);
    const rightArmMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.48, 0.16), hoodieMat);
    rightArmMesh.position.set(0, -0.2, 0);
    rightArmMesh.castShadow = true;
    this.rightArmGroup.add(rightArmMesh);
    this.torsoGroup.add(this.rightArmGroup);

    root.add(this.torsoGroup);

    // Legs
    this.leftLegGroup = new THREE.Group();
    this.leftLegGroup.position.set(-0.14, 0.55, 0);
    const leftPants = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.18), pantsMat);
    leftPants.position.set(0, -0.27, 0);
    leftPants.castShadow = true;
    this.leftLegGroup.add(leftPants);
    const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.24), shoeMat);
    leftShoe.position.set(0, -0.52, 0.03);
    this.leftLegGroup.add(leftShoe);
    root.add(this.leftLegGroup);

    this.rightLegGroup = new THREE.Group();
    this.rightLegGroup.position.set(0.14, 0.55, 0);
    const rightPants = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.55, 0.18), pantsMat);
    rightPants.position.set(0, -0.27, 0);
    rightPants.castShadow = true;
    this.rightLegGroup.add(rightPants);
    const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.24), shoeMat);
    rightShoe.position.set(0, -0.52, 0.03);
    this.rightLegGroup.add(rightShoe);
    root.add(this.rightLegGroup);

    return root;
  }

  private setupInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.keys[e.code] = true;
      if (e.code === 'KeyR') {
        if (this.onResetRequested) {
          this.onResetRequested();
        } else {
          this.resetPosition();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });
  }

  public resetMobileInput(): void {
    this.mobileInput.forward = 0;
    this.mobileInput.right = 0;
    this.mobileInput.jump = false;
    this.mobileContextJump = false;
  }

  public triggerContextJumpPulse(): void {
    this.mobileContextJump = true;
  }

  public resetPosition(
    x = this.defaultSpawn.x,
    y = this.defaultSpawn.y,
    z = this.defaultSpawn.z,
    facingAngle = 0
  ): void {
    this.pendingTeleport = { x, y, z, facingAngle };
    this.resetInterpolationHistory(x, y, z, facingAngle);
  }

  /**
   * Immediately snaps both previous and current visual interpolation history so teleports,
   * respawns, avatar switches, and vehicle exits never interpolate across stale world coordinates.
   */
  public resetInterpolationHistory(
    x: number,
    y: number,
    z: number,
    facingAngle = this.mesh.rotation.y
  ): void {
    this.prevRenderPos.set(x, y, z);
    this.currRenderPos.set(x, y, z);
    this.interpolatedPos.set(x, y, z);
    this.prevRenderYaw = facingAngle;
    this.currRenderYaw = facingAngle;
    this.hasRenderHistory = true;
    this.mesh.position.set(x, y - (this.capsuleHalfHeight + this.capsuleRadius), z);
    this.mesh.rotation.y = facingAngle;
    if (this.hasPoseHistory) {
      this.captureCurrentBonePoseInto(this.currPoseQuats, this.currHipsPos);
      for (let i = 0; i < this.poseBones.length; i++) {
        this.prevPoseQuats[i].copy(this.currPoseQuats[i]);
      }
      this.prevHipsPos.copy(this.currHipsPos);
    }
    this.snapNextPoseHistory = false;
  }

  private bindPoseInterpolation(model: THREE.Object3D): void {
    this.poseBones = [];
    this.prevPoseQuats = [];
    this.currPoseQuats = [];
    let hipsBone: THREE.Object3D | null = null;

    model.traverse((obj) => {
      if ((obj as THREE.Bone).isBone) {
        this.poseBones.push(obj);
        this.prevPoseQuats.push(obj.quaternion.clone());
        this.currPoseQuats.push(obj.quaternion.clone());
        if (!hipsBone && /hips$/i.test(obj.name)) {
          hipsBone = obj;
        }
      }
    });

    this.poseHipsBone = hipsBone;
    if (hipsBone) {
      this.prevHipsPos.copy((hipsBone as THREE.Object3D).position);
      this.currHipsPos.copy((hipsBone as THREE.Object3D).position);
    } else {
      this.prevHipsPos.set(0, 0, 0);
      this.currHipsPos.set(0, 0, 0);
    }
    this.hasPoseHistory = this.poseBones.length > 0;
    this.snapNextPoseHistory = false;
  }

  private captureCurrentBonePoseInto(targetQuats: THREE.Quaternion[], targetHipsPos: THREE.Vector3): void {
    for (let i = 0; i < this.poseBones.length; i++) {
      targetQuats[i].copy(this.poseBones[i].quaternion);
    }
    if (this.poseHipsBone) {
      targetHipsPos.copy(this.poseHipsBone.position);
    }
  }

  private restorePoseFrom(sourceQuats: THREE.Quaternion[], sourceHipsPos: THREE.Vector3): void {
    for (let i = 0; i < this.poseBones.length; i++) {
      this.poseBones[i].quaternion.copy(sourceQuats[i]);
    }
    if (this.poseHipsBone) {
      this.poseHipsBone.position.copy(sourceHipsPos);
    }
  }

  /** Captures capsule translation, yaw & skeletal pose immediately before a fixed physics step. */
  public capturePreviousPhysicsTransform(): void {
    if (this.pendingTeleport) {
      const t = this.pendingTeleport;
      this.prevRenderPos.set(t.x, t.y, t.z);
      this.currRenderPos.set(t.x, t.y, t.z);
      this.prevRenderYaw = t.facingAngle;
      this.currRenderYaw = t.facingAngle;
      this.hasRenderHistory = true;
      this.mesh.rotation.y = t.facingAngle;
      if (this.hasPoseHistory) {
        this.restorePoseFrom(this.currPoseQuats, this.currHipsPos);
      }
      this.snapNextPoseHistory = true;
      return;
    }
    try {
      if (this.rigidBody && typeof this.rigidBody.translation === 'function') {
        const pos = this.rigidBody.translation();
        if (!this.hasRenderHistory) {
          this.prevRenderPos.set(pos.x, pos.y, pos.z);
          this.currRenderPos.set(pos.x, pos.y, pos.z);
          this.prevRenderYaw = this.mesh.rotation.y;
          this.currRenderYaw = this.mesh.rotation.y;
          this.hasRenderHistory = true;
        } else {
          this.prevRenderPos.copy(this.currRenderPos);
          this.prevRenderYaw = this.currRenderYaw;
          this.mesh.rotation.y = this.currRenderYaw;
        }
      }
      if (this.hasPoseHistory) {
        for (let i = 0; i < this.poseBones.length; i++) {
          this.prevPoseQuats[i].copy(this.currPoseQuats[i]);
        }
        this.prevHipsPos.copy(this.currHipsPos);
        this.restorePoseFrom(this.currPoseQuats, this.currHipsPos);
      }
    } catch {
      // Suppress transient WASM borrow error
    }
  }

  /** Records authoritative capsule translation, yaw & skeletal pose immediately after a fixed physics step. */
  public syncCurrentPhysicsTransform(): void {
    try {
      if (this.rigidBody && typeof this.rigidBody.translation === 'function') {
        const pos = this.rigidBody.translation();
        this.currRenderPos.set(pos.x, pos.y, pos.z);
        this.currRenderYaw = this.mesh.rotation.y;
        if (!this.hasRenderHistory) {
          this.prevRenderPos.copy(this.currRenderPos);
          this.prevRenderYaw = this.currRenderYaw;
          this.hasRenderHistory = true;
        }
      }
      if (this.hasPoseHistory) {
        this.captureCurrentBonePoseInto(this.currPoseQuats, this.currHipsPos);
        if (this.snapNextPoseHistory) {
          for (let i = 0; i < this.poseBones.length; i++) {
            this.prevPoseQuats[i].copy(this.currPoseQuats[i]);
          }
          this.prevHipsPos.copy(this.currHipsPos);
          this.snapNextPoseHistory = false;
        }
      }
    } catch {
      // Suppress transient WASM borrow error
    }
  }

  public teleportTo(x: number, y: number, z: number, facingAngle = 0): void {
    this.resetPosition(x, y, z, facingAngle);
  }

  public setVisible(visible: boolean): void {
    this.mesh.visible = visible;
    if (!visible) {
      this.prevStridePhase = -1;
      if (this.prevMovingGrounded) {
        this.prevMovingGrounded = false;
        this.onLocomotionStateChange?.(false);
      }
      // Cleanly transition to idle state when player is hidden (e.g. inside vehicle)
      const idleAction =
        this.animations.get('idle') ||
        this.animations.get('Idle') ||
        this.animations.get('IDLE');
      if (idleAction && this.currentAction && this.currentAction !== idleAction) {
        this.currentAction.stop();
        idleAction.reset().play();
        this.currentAction = idleAction;
      }
    }
  }

  public getAnimationDiagnosticState() {
    const getW = (k: string) => {
      const a = this.animations.get(k);
      return a && a.isRunning() ? Number(a.getEffectiveWeight().toFixed(2)) : 0;
    };
    const degFromRest = (obj: THREE.Object3D | null, rest: THREE.Quaternion) =>
      obj ? Math.round(THREE.MathUtils.radToDeg(obj.quaternion.angleTo(rest))) : 0;
    const act = this.currentAction;
    return {
      actionName: act?.getClip()?.name ?? 'none',
      actionTime: Number((act?.time ?? 0).toFixed(3)),
      actionDuration: Number((act?.getClip()?.duration ?? 0).toFixed(3)),
      actionWeight: Number((act?.getEffectiveWeight() ?? 0).toFixed(2)),
      timeScale: Number((act?.timeScale ?? 0).toFixed(2)),
      paused: Boolean(act?.paused),
      enabled: Boolean(act?.enabled),
      idleWeight: getW('idle'),
      walkWeight: getW('walk'),
      runWeight: getW('run'),
      jumpWeight: getW('jump'),
      leftHipDeg: degFromRest(this.diagBones.lHip, this.diagRestQuats.lHip),
      rightHipDeg: degFromRest(this.diagBones.rHip, this.diagRestQuats.rHip),
      leftKneeDeg: degFromRest(this.diagBones.lKnee, this.diagRestQuats.lKnee),
      rightKneeDeg: degFromRest(this.diagBones.rKnee, this.diagRestQuats.rKnee),
      grounded: this.isGrounded,
      blocked: this.isBlockedAgainstWall,
      stairState: this.stairState,
      traversalState: this.traversalState,
      landingTimer: Number(this.landingTimer.toFixed(2)),
      poseInterp: this.hasPoseHistory,
    };
  }

  public getAnimationDiagnosticTrace(): Record<string, unknown>[] {
    return this.diagTrace;
  }

  public getRotationY(): number {
    return this.mesh.rotation.y;
  }

  /**
   * Eliminates the initial keyframe clamp at t0 > 0 (e.g. Mixamo 1-indexed 0.041667s start)
   * on the Run loop while preserving exact clip duration, poses, stride cadence, and footsteps.
   */
  private normalizeRunClipLoopStart(clip: THREE.AnimationClip): void {
    if (clip.name.toLowerCase() !== 'run' || clip.duration <= 0.1) return;
    const tagged = clip as THREE.AnimationClip & { _loopNormalized?: boolean };
    if (tagged._loopNormalized) return;

    let minStart = Infinity;
    let maxEnd = -Infinity;
    for (const track of clip.tracks) {
      if (track.times.length >= 2) {
        if (track.times[0] < minStart) minStart = track.times[0];
        const last = track.times[track.times.length - 1];
        if (last > maxEnd) maxEnd = last;
      }
    }

    const span = maxEnd - minStart;
    if (!Number.isFinite(minStart) || minStart <= 0.005 || span <= 0.05) {
      tagged._loopNormalized = true;
      return;
    }

    const scale = clip.duration / span;
    const rawCopies = clip.tracks.map((t) => new Float32Array(t.times));
    for (let idx = 0; idx < clip.tracks.length; idx++) {
      const track = clip.tracks[idx];
      const rawCopy = rawCopies[idx];
      const normCopy = new Float32Array(rawCopy.length);
      for (let i = 0; i < rawCopy.length; i++) {
        normCopy[i] = Math.max(0, (rawCopy[i] - minStart) * scale);
      }
      if (normCopy.length > 0 && Math.abs(normCopy[0]) < 1e-4) normCopy[0] = 0;
      if (normCopy.length > 1 && Math.abs(normCopy[normCopy.length - 1] - clip.duration) < 1e-4) {
        normCopy[normCopy.length - 1] = clip.duration;
      }
      // Assign an independent buffer per track in case GLTFLoader shared an accessor Float32Array
      track.times = normCopy;
    }
    tagged._loopNormalized = true;
  }

  private retargetMixamoJumpClip(
    targetModel: THREE.Object3D,
    srcRestScene: THREE.Object3D,
    srcJumpClip: THREE.AnimationClip
  ): THREE.AnimationClip | null {
    const findBone = (root: THREE.Object3D, name: string) =>
      root.getObjectByName(name) || root.getObjectByName(name.replace('mixamorig', 'mixamorig:'));

    if (!findBone(targetModel, 'mixamorigHips') || !findBone(srcRestScene, 'mixamorigHips')) {
      return null;
    }

    targetModel.updateMatrixWorld(true);
    srcRestScene.updateMatrixWorld(true);

    const srcRestInv = new Map<string, THREE.Quaternion>();
    const tgtRestQ = new Map<string, THREE.Quaternion>();
    for (const bn of MIXAMO_RETARGET_BONES) {
      const sb = findBone(srcRestScene, bn);
      const tb = findBone(targetModel, bn);
      if (!sb || !tb) continue;
      const qs = new THREE.Quaternion();
      const qt = new THREE.Quaternion();
      sb.getWorldQuaternion(qs);
      tb.getWorldQuaternion(qt);
      srcRestInv.set(bn, qs.invert());
      tgtRestQ.set(bn, qt);
    }

    const srcSim = SkeletonUtils.clone(srcRestScene);
    const srcMixer = new THREE.AnimationMixer(srcSim);
    srcMixer.clipAction(srcJumpClip).play();

    const tgtSim = SkeletonUtils.clone(targetModel);
    tgtSim.updateMatrixWorld(true);

    const nKeys = 24;
    const times = new Float32Array(nKeys);
    const dt = srcJumpClip.duration / (nKeys - 1);
    const qBufs = new Map<string, Float32Array>();
    for (const bn of MIXAMO_RETARGET_BONES) {
      if (srcRestInv.has(bn) && tgtRestQ.has(bn)) {
        qBufs.set(bn, new Float32Array(nKeys * 4));
      }
    }

    const qS = new THREE.Quaternion();
    const qD = new THREE.Quaternion();
    const qT = new THREE.Quaternion();
    const qP = new THREE.Quaternion();
    const qL = new THREE.Quaternion();

    for (let f = 0; f < nKeys; f++) {
      times[f] = f * dt;
      srcMixer.setTime(times[f]);
      srcSim.updateMatrixWorld(true);

      for (const bn of MIXAMO_RETARGET_BONES) {
        const sb = findBone(srcSim, bn);
        const tb = findBone(tgtSim, bn);
        const inv = srcRestInv.get(bn);
        const rst = tgtRestQ.get(bn);
        const buf = qBufs.get(bn);
        if (!sb || !tb || !inv || !rst || !buf) continue;

        sb.getWorldQuaternion(qS);
        qD.multiplyQuaternions(qS, inv);
        qT.multiplyQuaternions(qD, rst);

        if (tb.parent) {
          tb.parent.getWorldQuaternion(qP);
          qL.multiplyQuaternions(qP.invert(), qT).normalize();
        } else {
          qL.copy(qT).normalize();
        }
        tb.quaternion.copy(qL);
        tb.updateMatrixWorld(true);

        buf[f * 4] = qL.x;
        buf[f * 4 + 1] = qL.y;
        buf[f * 4 + 2] = qL.z;
        buf[f * 4 + 3] = qL.w;
      }
    }

    const tracks: THREE.KeyframeTrack[] = [];
    for (const [bn, buf] of qBufs.entries()) {
      const tb = findBone(targetModel, bn);
      if (tb) {
        tracks.push(new THREE.QuaternionKeyframeTrack(`${tb.name}.quaternion`, times, buf));
      }
    }
    return new THREE.AnimationClip('jump', srcJumpClip.duration, tracks);
  }

  private checkGrounded(): boolean {
    const pos = this.rigidBody.translation();
    const vel = this.rigidBody.linvel();

    // Only reject upward vertical velocity when genuinely launching from a Space jump.
    // Normal uphill traversal on a 25.4 deg staircase creates vel.y ~ +1.2 to +2.7 m/s and MUST stay grounded!
    if (this.jumpCooldown > 0 || (this.isJumpAscending && vel.y > 0.45)) {
      return false;
    }

    const rayOrigin = {
      x: pos.x,
      y: pos.y - this.capsuleHalfHeight,
      z: pos.z,
    };
    const rayDir = { x: 0, y: -1, z: 0 };
    // Allow extra vertical clearance for steep 25.4 deg stair ramps (0.35 / cos(25.4) ~ 0.39m)
    const maxDistance = this.capsuleRadius + 0.28;

    // 1. Primary center ray — reject vertical walls/corners via normal.y threshold (>= 0.70, < ~45 deg slope)
    const centerHit = this.physics.castRayWithNormal(rayOrigin, rayDir, maxDistance, true, this.collider);
    if (centerHit !== null && centerHit.timeOfImpact <= maxDistance && centerHit.normal.y >= 0.70) {
      return true;
    }

    // 2. Multi-point edge probes around the capsule foot circle (0.18m offset) strictly for walkable tops
    const probeOffset = 0.18;
    const probeDeltas = [
      { dx: probeOffset, dz: 0 },
      { dx: -probeOffset, dz: 0 },
      { dx: 0, dz: probeOffset },
      { dx: 0, dz: -probeOffset },
    ];

    for (let i = 0; i < probeDeltas.length; i++) {
      const probeOrigin = {
        x: pos.x + probeDeltas[i].dx,
        y: pos.y - this.capsuleHalfHeight,
        z: pos.z + probeDeltas[i].dz,
      };
      const probeHit = this.physics.castRayWithNormal(probeOrigin, rayDir, maxDistance, true, this.collider);
      if (probeHit !== null && probeHit.timeOfImpact <= maxDistance && probeHit.normal.y >= 0.70) {
        return true;
      }
    }

    return false;
  }

  /**
   * Projects desired horizontal velocity out of obstructing vertical wall faces so the player
   * slides cleanly along walls instead of generating wall friction that hangs the capsule mid-air.
   */
  private projectVelocityOutOfWalls(
    pos: { x: number; y: number; z: number },
    vx: number,
    vz: number
  ): { vx: number; vz: number; blockedHeadOn: boolean } {
    const speed = Math.hypot(vx, vz);
    if (speed < 0.05) return { vx, vz, blockedHeadOn: false };

    const dirX = vx / speed;
    const dirZ = vz / speed;
    const footY = pos.y - (this.capsuleHalfHeight + this.capsuleRadius);
    const maxCheck = this.capsuleRadius + 0.16;

    // Probe shin, hip/waist, and chest heights along horizontal travel direction
    const heights = [footY + 0.28, footY + 0.78, footY + 1.32];
    let outVx = vx;
    let outVz = vz;
    let blockedHeadOn = false;

    for (let i = 0; i < heights.length; i++) {
      const hit = this.physics.castRayWithNormal(
        { x: pos.x, y: heights[i], z: pos.z },
        { x: dirX, y: 0, z: dirZ },
        maxCheck,
        true,
        this.collider
      );
      if (hit && Math.abs(hit.normal.y) < 0.55) {
        // Horizontal wall normal facing away from wall
        const nLen = Math.hypot(hit.normal.x, hit.normal.z);
        if (nLen > 0.01) {
          const nx = hit.normal.x / nLen;
          const nz = hit.normal.z / nLen;
          const dot = outVx * nx + outVz * nz;
          if (dot < 0) {
            outVx -= dot * nx;
            outVz -= dot * nz;
            if (-dot > speed * 0.65) {
              blockedHeadOn = true;
            }
          }
        }
      }
    }

    return { vx: outVx, vz: outVz, blockedHeadOn };
  }

  /**
   * Probes obstacle distance, top surface height, landing surface validity, and headroom
   * in front of the player to select an appropriate human jump height or reject unreachable obstacles.
   */
  private computeContextualJumpHeight(
    pos: { x: number; y: number; z: number },
    dirX: number,
    dirZ: number,
    horizSpeed: number
  ): number {
    const footY = pos.y - (this.capsuleHalfHeight + this.capsuleRadius);
    const defaultStandingH = 0.44;
    const defaultMovingH = horizSpeed >= 3.6 ? 0.58 : horizSpeed >= 1.2 ? 0.50 : defaultStandingH;

    // 1. Check overhead headroom directly above player first
    const headRay = this.physics.castRayWithNormal(
      { x: pos.x, y: footY + this.targetHeight * 0.75, z: pos.z },
      { x: 0, y: 1, z: 0 },
      1.6,
      true,
      this.collider
    );
    const overheadClearance = headRay
      ? headRay.timeOfImpact + this.targetHeight * 0.75
      : 3.35;

    if (overheadClearance < this.targetHeight + 0.15) {
      return 0.18;
    }

    // 2. Probe forward at shin/knee/hip levels to detect reachable obstacles ahead
    const lookAhead = Math.min(1.35, 0.75 + horizSpeed * 0.12);
    let closestObstacleHit: { timeOfImpact: number; normal: { x: number; y: number; z: number } } | null = null;
    for (const hOff of [0.22, 0.45, 0.72]) {
      const hit = this.physics.castRayWithNormal(
        { x: pos.x, y: footY + hOff, z: pos.z },
        { x: dirX, y: 0, z: dirZ },
        lookAhead,
        true,
        this.collider
      );
      if (hit && Math.abs(hit.normal.y) < 0.65) {
        if (!closestObstacleHit || hit.timeOfImpact < closestObstacleHit.timeOfImpact) {
          closestObstacleHit = hit;
        }
      }
    }

    let selectedH = defaultMovingH;

    if (closestObstacleHit) {
      // Probe straight down just past the obstacle face to measure obstacle top height & valid landing top
      const probeDist = closestObstacleHit.timeOfImpact + 0.28;
      const probeX = pos.x + dirX * probeDist;
      const probeZ = pos.z + dirZ * probeDist;
      const topProbeStartY = footY + 1.55;
      const topHit = this.physics.castRayWithNormal(
        { x: probeX, y: topProbeStartY, z: probeZ },
        { x: 0, y: -1, z: 0 },
        1.6,
        true,
        this.collider
      );

      if (topHit && topHit.point && topHit.normal.y >= 0.78) {
        const obsHeight = topHit.point.y - footY;
        // Verify landing surface also has standing headroom above it
        const landingHead = this.physics.castRayWithNormal(
          { x: probeX, y: topHit.point.y + 0.2, z: probeZ },
          { x: 0, y: 1, z: 0 },
          1.75,
          true,
          this.collider
        );
        const hasLandingHeadroom = !landingHead || landingHead.timeOfImpact >= 1.55;

        if (hasLandingHeadroom && obsHeight > 0.14 && obsHeight <= 0.35) {
          // LOW_HOP: compact obstacle clearance
          selectedH = THREE.MathUtils.clamp(obsHeight + 0.14, 0.28, 0.48);
        } else if (hasLandingHeadroom && obsHeight > 0.35 && obsHeight <= 0.64) {
          // ATHLETIC_JUMP: reachable waist/knee-high ledge
          selectedH = THREE.MathUtils.clamp(obsHeight + 0.14, 0.48, 0.68);
        }
        // If obsHeight > 0.64m (e.g., 1.00m CVR Park hedge or walls), keep realistic NORMAL_JUMP (never boost/clip!)
      }
    }

    const maxAllowedByCeiling = Math.max(0.20, overheadClearance - this.targetHeight);
    return Math.min(selectedH, maxAllowedByCeiling);
  }

  /**
   * Gently steps up small flat curbs (~5-20 cm) when walking on ground without triggering a jump
   * or interfering with continuous staircase ramps.
   */
  private tryStepUpSmallCurb(
    pos: { x: number; y: number; z: number },
    dirX: number,
    dirZ: number
  ): boolean {
    const footY = pos.y - (this.capsuleHalfHeight + this.capsuleRadius);
    const shinDist = this.capsuleRadius + 0.16;

    // 1. Detect small lip at ankle height (0.06m above feet)
    const lowHit = this.physics.castRayWithNormal(
      { x: pos.x, y: footY + 0.06, z: pos.z },
      { x: dirX, y: 0, z: dirZ },
      shinDist,
      true,
      this.collider
    );
    if (!lowHit || Math.abs(lowHit.normal.y) >= 0.72) return false;

    // 2. Ensure waist/upper-shin is clear (not a tall wall/hedge)
    const upperClear = this.physics.castRayWithNormal(
      { x: pos.x, y: footY + 0.24, z: pos.z },
      { x: dirX, y: 0, z: dirZ },
      shinDist + 0.12,
      true,
      this.collider
    );
    if (upperClear) return false;

    // 3. Verify flat walkable top ahead <= 0.20m and full standing headroom
    const stepX = pos.x + dirX * (lowHit.timeOfImpact + 0.16);
    const stepZ = pos.z + dirZ * (lowHit.timeOfImpact + 0.16);
    const topHit = this.physics.castRayWithNormal(
      { x: stepX, y: footY + 0.28, z: stepZ },
      { x: 0, y: -1, z: 0 },
      0.26,
      true,
      this.collider
    );
    if (!topHit || !topHit.point || topHit.normal.y < 0.82) return false;

    const rise = topHit.point.y - footY;
    if (rise <= 0.04 || rise > 0.20) return false;

    const headClear = this.physics.castRayWithNormal(
      { x: stepX, y: topHit.point.y + 0.2, z: stepZ },
      { x: 0, y: 1, z: 0 },
      1.6,
      true,
      this.collider
    );
    if (headClear && headClear.timeOfImpact < 1.50) return false;

    this.rigidBody.setTranslation({ x: pos.x, y: pos.y + rise + 0.01, z: pos.z }, true);
    return true;
  }

  public physicsUpdate(dt: number, cameraAzimuth: number): void {
    this.jumpCooldown = Math.max(0, this.jumpCooldown - dt);
    this.landingTimer = Math.max(0, this.landingTimer - dt);

    // Process deferred teleport to avoid Rapier3D WASM linear borrow conflict
    if (this.pendingTeleport) {
      const { x, y, z, facingAngle } = this.pendingTeleport;
      try {
        this.rigidBody.setTranslation({ x, y, z }, true);
        this.rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
      } catch (err) {
        console.warn('Deferred rigidBody teleport:', err);
      }
      this.mesh.position.set(x, y - (this.capsuleHalfHeight + this.capsuleRadius), z);
      this.mesh.rotation.y = facingAngle;
      this.prevCapsulePos = { x, y, z };
      this.prevRenderPos.set(x, y, z);
      this.currRenderPos.set(x, y, z);
      this.interpolatedPos.set(x, y, z);
      this.prevRenderYaw = facingAngle;
      this.currRenderYaw = facingAngle;
      this.hasRenderHistory = true;
      this.smoothedActualSpeed = 0;
      this.airTime = 0;
      this.peakFallSpeed = 0;
      this.landingTimer = 0;
      this.landingKind = 'SOFT';
      this.isHeavyLanding = false;
      this.parkour.activePlan = null;
      this.parkour.justExitedVault = false;
      this.parkour.resetPelvisOffset();
      this.traversalState = 'NONE';
      this.pendingTeleport = null;
      return;
    }

    const pos = this.rigidBody.translation();
    let rawVel = this.rigidBody.linvel();
    let footY = pos.y - (this.capsuleHalfHeight + this.capsuleRadius);

    // Active Universal Traversal (Window/Railing/Low Vault or Supported Ledge Climb)
    if (this.parkour.activePlan) {
      this.wasSpacePressed = !!this.keys['Space'];
      const activeKind = this.parkour.activePlan.kind;
      const status = this.parkour.stepTraversal(
        dt,
        this.rigidBody,
        this.mesh,
        this.capsuleHalfHeight,
        this.capsuleRadius,
        this.collider
      );
      const afterPos = this.rigidBody.translation();
      this.prevCapsulePos = { x: afterPos.x, y: afterPos.y, z: afterPos.z };
      if (status === 'ACTIVE') {
        this.isGrounded = false;
        this.prevGrounded = false;
        this.groundGraceTimer = 0;
        this.isJumpAscending = false;
        this.currentSpeed = activeKind === 'CLIMB_UP' ? 1.8 : 2.4;
        this.currentVel = { x: 0, y: 0, z: 0 };
        this.stairState = 'NONE';
        this.traversalState = activeKind;
        if (this.isGltfLoaded && this.mixer) {
          this.updateGLTFAnimation(dt, false, afterPos.y - (this.capsuleHalfHeight + this.capsuleRadius));
        }
        return;
      } else if (status === 'COMPLETED_VAULT') {
        this.isGrounded = false;
        this.prevGrounded = false;
        this.groundGraceTimer = 0;
        this.isJumpAscending = false;
        this.airTime = 0.25;
        this.peakFallSpeed = 1.1;
        this.traversalState = 'FREE_FALL';
        rawVel = this.rigidBody.linvel();
      } else if (status === 'COMPLETED_CLIMB') {
        this.isGrounded = true;
        this.prevGrounded = true;
        this.groundGraceTimer = 0.08;
        this.airTime = 0;
        this.peakFallSpeed = 0;
        this.traversalState = 'NONE';
        this.jumpCooldown = 0.28;
        rawVel = this.rigidBody.linvel();
        footY = afterPos.y - (this.capsuleHalfHeight + this.capsuleRadius);
      } else {
        this.isGrounded = true;
        this.prevGrounded = true;
        this.traversalState = 'NONE';
        this.jumpCooldown = 0.25;
      }
    }

    // High-speed fall anti-tunneling guard (prevents 15-20 m/s rooftop drops passing through 0.28m floor slabs)
    if (!this.isGrounded && !this.parkour.activePlan && rawVel.y < -6.5) {
      const dropLook = Math.abs(rawVel.y) * dt + this.capsuleHalfHeight + this.capsuleRadius + 0.10;
      const floorHit = this.physics.castRayWithNormal(
        { x: pos.x, y: pos.y, z: pos.z },
        { x: 0, y: -1, z: 0 },
        dropLook,
        true,
        this.collider
      );
      if (floorHit && floorHit.point && floorHit.normal.y >= 0.70) {
        const snapCenterY = floorHit.point.y + this.capsuleHalfHeight + this.capsuleRadius;
        if (pos.y - snapCenterY <= Math.abs(rawVel.y) * dt * 1.15) {
          this.rigidBody.setTranslation({ x: pos.x, y: snapCenterY, z: pos.z }, true);
          this.rigidBody.setLinvel({ x: rawVel.x, y: -0.5, z: rawVel.z }, true);
          rawVel = { x: rawVel.x, y: -0.5, z: rawVel.z };
          footY = floorHit.point.y;
        }
      }
    }

    // Clear active jump ascent latch once vertical velocity peaks or drops
    if (this.isJumpAscending && (rawVel.y <= 0.25 || this.airTime > 0.45 && rawVel.y < 0.4)) {
      this.isJumpAscending = false;
    }

    // Measure actual capsule physical horizontal speed (prevents sprint/run animation while blocked on walls)
    if (this.prevCapsulePos && dt > 0.0001) {
      const dx = pos.x - this.prevCapsulePos.x;
      const dz = pos.z - this.prevCapsulePos.z;
      const instActual = Math.hypot(dx, dz) / dt;
      if (instActual < 15.0) {
        this.smoothedActualSpeed = THREE.MathUtils.lerp(
          this.smoothedActualSpeed,
          instActual,
          Math.min(1.0, 14.0 * dt)
        );
      }
    }
    this.prevCapsulePos = { x: pos.x, y: pos.y, z: pos.z };

    this.activeStairFlight = findActiveStairFlight(pos.x, footY, pos.z);

    const rawGrounded = this.checkGrounded();
    if (rawGrounded) {
      if (!this.prevGrounded && (this.airTime > 0.16 || this.parkour.justExitedVault)) {
        const dropPeak = Math.max(this.peakFallSpeed, this.parkour.justExitedVault ? 4.2 : 0);
        const hSpeed = Math.hypot(rawVel.x, rawVel.z);
        if (dropPeak > 12.2) {
          this.isHeavyLanding = true;
          if (hSpeed > 1.8 && this.animations.has('parkourroll')) {
            this.landingKind = 'ROLL';
            this.landingDuration = 0.72;
            this.rollForwardDir = { x: rawVel.x / hSpeed, z: rawVel.z / hSpeed };
          } else {
            this.landingKind = 'HEAVY_STATIC';
            this.landingDuration = 0.80;
          }
        } else if (dropPeak > 8.0) {
          this.isHeavyLanding = true;
          this.landingKind = 'MEDIUM';
          this.landingDuration = 0.56;
        } else if (dropPeak > 3.2) {
          this.isHeavyLanding = false;
          this.landingKind = 'SOFT';
          this.landingDuration = 0.32;
        } else {
          this.isHeavyLanding = false;
          this.landingKind = 'SOFT';
          this.landingDuration = 0.14;
        }
        this.landingTimer = this.landingDuration;
      }
      this.parkour.justExitedVault = false;
      this.isGrounded = true;
      this.groundGraceTimer = 0.08;
      this.airTime = 0;
      this.peakFallSpeed = 0;
      this.isJumpAscending = false;
    } else {
      this.groundGraceTimer = Math.max(0, this.groundGraceTimer - dt);
      if (this.groundGraceTimer <= 0) {
        this.isGrounded = false;
        this.airTime += dt;
        this.jumpElapsed += dt;
        if (rawVel.y < 0) {
          this.peakFallSpeed = Math.max(this.peakFallSpeed, -rawVel.y);
        }
      }
    }
    this.prevGrounded = this.isGrounded;

    let inputForward = 0;
    let inputRight = 0;

    if (this.keys['KeyW'] || this.keys['ArrowUp']) inputForward += 1;
    if (this.keys['KeyS'] || this.keys['ArrowDown']) inputForward -= 1;
    if (this.keys['KeyD'] || this.keys['ArrowRight']) inputRight += 1;
    if (this.keys['KeyA'] || this.keys['ArrowLeft']) inputRight -= 1;

    const hasKeyboardInput = inputForward !== 0 || inputRight !== 0;
    if (!hasKeyboardInput) {
      const joyMag = Math.hypot(this.mobileInput.forward, this.mobileInput.right);
      if (joyMag > 0.12) {
        inputForward = this.mobileInput.forward;
        inputRight = this.mobileInput.right;
      }
    }

    this.isSprinting = !!(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.mobileInput.sprint);
    const joyScale =
      hasKeyboardInput
        ? 1.0
        : THREE.MathUtils.clamp((Math.hypot(inputForward, inputRight) - 0.12) / 0.72, 0.28, 1.0);
    const targetSpeed = (this.isSprinting ? this.sprintSpeed : this.walkSpeed) * joyScale;

    let targetVx = 0;
    let targetVz = 0;
    let worldDirX = Math.sin(this.mesh.rotation.y);
    let worldDirZ = Math.cos(this.mesh.rotation.y);

    const hasInput = inputForward !== 0 || inputRight !== 0;

    if (hasInput) {
      const inputLength = Math.hypot(inputForward, inputRight);
      const nx = inputRight / inputLength;
      const nz = inputForward / inputLength;

      const sinA = Math.sin(cameraAzimuth);
      const cosA = Math.cos(cameraAzimuth);

      worldDirX = nx * cosA - nz * sinA;
      worldDirZ = -nx * sinA - nz * cosA;

      targetVx = worldDirX * targetSpeed;
      targetVz = worldDirZ * targetSpeed;

      // Smoothly rotate character to face the direction of movement (preserved ground rotation)
      const targetAngle = Math.atan2(worldDirX, worldDirZ);
      let angleDiff = targetAngle - this.mesh.rotation.y;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      this.mesh.rotation.y += angleDiff * Math.min(1.0, (this.isGrounded ? 13.5 : 4.5) * dt);
    }

    const spacePressed = !!(this.keys['Space'] || this.mobileInput.jump || this.mobileContextJump);
    this.mobileContextJump = false;

    // Small curb traversal (5-20 cm) strictly off stairs so ramp surfaces remain smooth
    if (this.isGrounded && hasInput && !spacePressed && !this.activeStairFlight) {
      this.tryStepUpSmallCurb(pos, worldDirX, worldDirZ);
    }

    // Project target velocity away from blocking vertical obstacles to eliminate wall-hang friction
    const projected = this.projectVelocityOutOfWalls(pos, targetVx, targetVz);
    targetVx = projected.vx;
    targetVz = projected.vz;

    // Restrained mid-air steering while airborne; full crisp original responsiveness on ground
    const rateScalar = this.isGrounded
      ? hasInput
        ? this.acceleration
        : this.deceleration
      : hasInput
      ? 3.4
      : 1.5;
    const lerpRate = rateScalar * dt;
    let newVx = THREE.MathUtils.lerp(rawVel.x, targetVx, Math.min(1.0, lerpRate));
    let newVz = THREE.MathUtils.lerp(rawVel.z, targetVz, Math.min(1.0, lerpRate));

    // Also strip inward velocity against wall face immediately while airborne so falling stays vertical
    const projectedLive = this.projectVelocityOutOfWalls(pos, newVx, newVz);
    newVx = projectedLive.vx;
    newVz = projectedLive.vz;

    // During heavy impact recovery or forward roll, modulate horizontal velocity naturally
    if (this.isGrounded && this.landingTimer > 0) {
      if (this.landingKind === 'ROLL') {
        const rollU = 1.0 - this.landingTimer / Math.max(0.1, this.landingDuration);
        const rollSpd = rollU < 0.72 ? 2.85 : THREE.MathUtils.lerp(2.85, hasInput ? targetSpeed : 0, (rollU - 0.72) / 0.28);
        newVx = this.rollForwardDir.x * rollSpd;
        newVz = this.rollForwardDir.z * rollSpd;
      } else if (this.landingKind === 'HEAVY_STATIC' && this.landingTimer > this.landingDuration * 0.40) {
        newVx *= 0.25;
        newVz *= 0.25;
      }
    }

    let newVy = rawVel.y;
    const isSpaceJustPressed = spacePressed && !this.wasSpacePressed;
    this.wasSpacePressed = spacePressed;

    if (isSpaceJustPressed && this.jumpCooldown <= 0 && (this.isGrounded || this.groundGraceTimer > 0)) {
      if (!this.activeStairFlight) {
        const plan = this.parkour.probeTraversal(
          pos,
          footY,
          this.capsuleHalfHeight,
          this.capsuleRadius,
          worldDirX,
          worldDirZ,
          this.animations.has('vault'),
          this.animations.has('climbup'),
          this.collider
        );
        if (plan) {
          this.parkour.startTraversal(plan, this.mesh.rotation.y);
          this.jumpCooldown = 0.35;
          this.isGrounded = false;
          this.prevGrounded = false;
          this.groundGraceTimer = 0;
          this.isJumpAscending = false;
          this.traversalState = plan.kind;
          this.stairState = 'NONE';
          this.parkour.stepTraversal(
            Math.min(dt, 0.02),
            this.rigidBody,
            this.mesh,
            this.capsuleHalfHeight,
            this.capsuleRadius,
            this.collider
          );
          if (this.isGltfLoaded && this.mixer) {
            this.updateGLTFAnimation(dt, false, footY);
          }
          return;
        }
      }

      const jumpH = this.computeContextualJumpHeight(
        pos,
        worldDirX,
        worldDirZ,
        Math.hypot(newVx, newVz)
      );
      const jumpVy = Math.sqrt(2.0 * GRAVITY_MAG * jumpH);
      newVy = jumpVy;
      this.expectedAscentTime = jumpVy / GRAVITY_MAG;
      this.jumpElapsed = 0;
      this.landingTimer = 0;
      this.isJumpAscending = true;
      this.isGrounded = false;
      this.prevGrounded = false;
      this.groundGraceTimer = 0;
      this.jumpCooldown = 0.24; // Prevents double-launching
    } else if (this.activeStairFlight && this.isGrounded && !this.isJumpAscending && hasInput) {
      // Keep capsule smoothly glued to ramp surface when descending stairs (prevents airborne bouncing)
      const climbAxisVel = newVx * this.activeStairFlight.upDirX;
      if (climbAxisVel < -0.25) {
        const slopeTan =
          (this.activeStairFlight.yHigh - this.activeStairFlight.yLow) /
          Math.max(0.5, this.activeStairFlight.maxX - this.activeStairFlight.minX);
        newVy = Math.min(newVy, climbAxisVel * slopeTan - 0.55);
      }
    }

    this.currentVel.x = newVx;
    this.currentVel.y = newVy;
    this.currentVel.z = newVz;
    this.rigidBody.setLinvel({ x: newVx, y: newVy, z: newVz }, true);

    // Report actual physical horizontal speed when obstructed so blocked walls never display fake sprint speed
    this.isBlockedAgainstWall = projected.blockedHeadOn || projectedLive.blockedHeadOn;
    const commandedSpeed = Math.hypot(newVx, newVz);
    this.currentSpeed = this.isBlockedAgainstWall
      ? Math.min(commandedSpeed, this.smoothedActualSpeed)
      : commandedSpeed;

    // Classify dedicated staircase locomotion state
    if (this.activeStairFlight && this.isGrounded) {
      if (this.currentSpeed <= 0.28 || !hasInput) {
        this.stairState = 'STAIR_IDLE';
      } else {
        const climbComponent = newVx * this.activeStairFlight.upDirX;
        const isAscending = climbComponent >= 0;
        const isRunPace = this.isSprinting && this.currentSpeed > 3.0;
        if (isAscending) {
          this.stairState = isRunPace ? 'STAIR_ASCEND_RUN' : 'STAIR_ASCEND_WALK';
        } else {
          this.stairState = isRunPace ? 'STAIR_DESCEND_RUN' : 'STAIR_DESCEND_WALK';
        }
      }
    } else {
      this.stairState = 'NONE';
    }

    // Update animations + Staircase Two-Bone Foot IK
    if (this.isGltfLoaded && this.mixer) {
      this.updateGLTFAnimation(dt, hasInput, footY);
    } else {
      this.animateProceduralLimbs(dt, hasInput);
    }
  }

  /**
   * Smoothly cross-fades rigged GLTF animations with physics-synchronized Jump/Air/Landing phases
   * and locked original idle, walk, and run cycles.
   */
  private updateGLTFAnimation(dt: number, hasInput: boolean, footY: number): void {
    if (!this.mixer) return;

    let targetActionName = 'idle';
    let timeScale = 1.0;

    const jumpAct =
      this.animations.get('jump') ||
      this.animations.get('Jump') ||
      this.animations.get('JUMP');
    const vaultAct = this.animations.get('vault');
    const climbAct = this.animations.get('climbup');
    const fallAct = this.animations.get('fallidle');
    const landAct = this.animations.get('landing');
    const heavyLandAct = this.animations.get('landheavy');
    const rollAct = this.animations.get('parkourroll');

    const isPhysicallyMoving =
      this.currentSpeed > 0.28 && (!this.isBlockedAgainstWall || this.smoothedActualSpeed > 0.35);

    let desiredClipTime = -1;
    let crouchPelvisDrop = 0;

    if (this.parkour.activePlan) {
      const plan = this.parkour.activePlan;
      this.traversalState = plan.kind;
      const u = THREE.MathUtils.clamp(this.parkour.elapsed / plan.duration, 0, 1);
      if (plan.kind === 'CLIMB_UP' && climbAct) {
        targetActionName = 'climbup';
        const dur = climbAct.getClip().duration || 0.625;
        desiredClipTime = THREE.MathUtils.lerp(dur * 0.04, dur * 0.94, u);
        climbAct.time = desiredClipTime;
        timeScale = 0;
      } else if (vaultAct) {
        targetActionName = 'vault';
        const dur = vaultAct.getClip().duration || 1.167;
        desiredClipTime = THREE.MathUtils.lerp(dur * 0.06, dur * 0.78, u);
        vaultAct.time = desiredClipTime;
        timeScale = 0;
      }
    } else if (!this.isGrounded) {
      const enterFreeFall =
        fallAct &&
        (this.parkour.justExitedVault ||
          (this.airTime > 0.28 && this.currentVel.y < -1.6) ||
          (!this.isJumpAscending && this.currentVel.y < -2.6));

      if (enterFreeFall && fallAct) {
        targetActionName = 'fallidle';
        this.traversalState = 'FREE_FALL';
        timeScale = 1.0;
      } else if (jumpAct) {
        targetActionName = 'jump';
        this.traversalState = 'NONE';
        const vy = this.currentVel.y;
        const dur = jumpAct.getClip().duration || 1.0;
        desiredClipTime = dur * 0.28;
        if (vy > 0.35) {
          const u = THREE.MathUtils.clamp(this.jumpElapsed / Math.max(0.18, this.expectedAscentTime), 0, 1);
          desiredClipTime = THREE.MathUtils.lerp(dur * 0.14, dur * 0.30, u);
        } else {
          desiredClipTime = dur * 0.30 + Math.sin(this.airTime * 3.0) * (dur * 0.025);
        }
        desiredClipTime = THREE.MathUtils.clamp(desiredClipTime, dur * 0.14, dur * 0.33);
        jumpAct.time = desiredClipTime;
        timeScale = 0;
      } else if (isPhysicallyMoving && this.currentSpeed > 3.0) {
        targetActionName = 'run';
        this.traversalState = 'FREE_FALL';
        timeScale = 0.85;
      } else if (isPhysicallyMoving) {
        targetActionName = 'walk';
        this.traversalState = 'FREE_FALL';
        timeScale = 0.90;
      } else {
        targetActionName = 'idle';
        this.traversalState = 'FREE_FALL';
        timeScale = 1.0;
      }
    } else if (
      this.landingTimer > 0 &&
      (this.landingKind === 'ROLL' ||
        this.landingKind === 'HEAVY_STATIC' ||
        !isPhysicallyMoving ||
        this.landingTimer > this.landingDuration * 0.52)
    ) {
      const landProg = 1.0 - THREE.MathUtils.clamp(this.landingTimer / Math.max(0.1, this.landingDuration), 0, 1);
      if (this.landingKind === 'ROLL' && rollAct) {
        targetActionName = 'parkourroll';
        this.traversalState = 'HEAVY_LAND';
        const dur = rollAct.getClip().duration || 1.833;
        desiredClipTime = THREE.MathUtils.lerp(dur * 0.06, dur * 0.92, landProg);
        rollAct.time = desiredClipTime;
        timeScale = 0;
        if (landProg < 0.78) {
          crouchPelvisDrop = 0.38 * Math.sin(Math.PI * (landProg / 0.78));
        }
      } else if (this.landingKind === 'HEAVY_STATIC' && heavyLandAct && landAct) {
        this.traversalState = 'HEAVY_LAND';
        if (landProg < 0.58) {
          targetActionName = 'landheavy';
          const dur = heavyLandAct.getClip().duration || 1.458;
          desiredClipTime = THREE.MathUtils.lerp(dur * 0.18, dur * 0.62, landProg / 0.58);
          heavyLandAct.time = desiredClipTime;
          timeScale = 0;
          crouchPelvisDrop = 0.22 * Math.sin(Math.PI * Math.min(1, (landProg / 0.58) * 0.8 + 0.1));
        } else {
          targetActionName = 'landing';
          const dur = landAct.getClip().duration || 1.067;
          desiredClipTime = THREE.MathUtils.lerp(dur * 0.56, dur * 0.96, (landProg - 0.58) / 0.42);
          landAct.time = desiredClipTime;
          timeScale = 0;
        }
      } else if (landAct && this.landingDuration >= 0.30) {
        targetActionName = 'landing';
        this.traversalState = this.isHeavyLanding ? 'HEAVY_LAND' : 'SOFT_LAND';
        const dur = landAct.getClip().duration || 1.067;
        const startFrac = this.landingKind === 'MEDIUM' ? 0.14 : 0.26;
        desiredClipTime = THREE.MathUtils.lerp(dur * startFrac, dur * 0.95, landProg);
        landAct.time = desiredClipTime;
        timeScale = 0;
      } else if (jumpAct && !isPhysicallyMoving) {
        targetActionName = 'jump';
        this.traversalState = 'SOFT_LAND';
        const dur = jumpAct.getClip().duration || 1.0;
        const landFrac = THREE.MathUtils.clamp(this.landingTimer / Math.max(0.14, this.landingDuration), 0, 1);
        desiredClipTime = THREE.MathUtils.lerp(dur * 0.10, dur * 0.15, landFrac);
        jumpAct.time = desiredClipTime;
        timeScale = 0;
      } else {
        this.traversalState = 'NONE';
      }
    } else if (hasInput && isPhysicallyMoving) {
      this.traversalState = 'NONE';
      if (this.stairState === 'STAIR_ASCEND_RUN' || this.stairState === 'STAIR_DESCEND_RUN') {
        targetActionName = 'run';
        timeScale = THREE.MathUtils.clamp(this.currentSpeed / 5.9, 0.72, 1.18);
      } else if (this.stairState === 'STAIR_ASCEND_WALK' || this.stairState === 'STAIR_DESCEND_WALK') {
        targetActionName = 'walk';
        timeScale = THREE.MathUtils.clamp(this.currentSpeed / 2.45, 0.70, 1.15);
      } else if (this.isSprinting && this.currentSpeed > 3.0) {
        targetActionName = 'run';
        timeScale = THREE.MathUtils.clamp(this.currentSpeed / 5.4, 0.75, 1.35);
      } else {
        targetActionName = 'walk';
        timeScale = THREE.MathUtils.clamp(this.currentSpeed / 2.15, 0.65, 1.35);
      }
    } else {
      this.traversalState = 'NONE';
      targetActionName = 'idle';
      timeScale = 1.0;
    }

    const targetAction =
      this.animations.get(targetActionName) ||
      this.animations.get(targetActionName.toUpperCase()) ||
      this.animations.get(targetActionName.charAt(0).toUpperCase() + targetActionName.slice(1));

    if (targetAction && targetAction !== this.currentAction) {
      const prevAction = this.currentAction;
      const isLocomotionTransition =
        prevAction &&
        ((prevAction === this.animations.get('walk') && targetAction === this.animations.get('run')) ||
         (prevAction === this.animations.get('run') && targetAction === this.animations.get('walk')));

      targetAction.reset();
      if (desiredClipTime >= 0) {
        targetAction.time = desiredClipTime;
      }
      targetAction.enabled = true;
      targetAction.paused = false;
      targetAction.timeScale = timeScale;

      if (isLocomotionTransition && prevAction) {
        const prevDuration = prevAction.getClip().duration;
        const targetDuration = targetAction.getClip().duration;
        if (prevDuration > 0 && targetDuration > 0) {
          const stridePhase = (prevAction.time / prevDuration) % 1.0;
          targetAction.time = stridePhase * targetDuration;
        }
      }

      const isFastTraversal =
        targetAction === vaultAct ||
        prevAction === vaultAct ||
        targetAction === climbAct ||
        prevAction === climbAct ||
        targetAction === fallAct ||
        targetAction === landAct ||
        targetAction === heavyLandAct ||
        targetAction === rollAct;
      const fadeDuration = isFastTraversal
        ? 0.12
        : prevAction === jumpAct || targetAction === jumpAct
        ? 0.14
        : isLocomotionTransition
        ? 0.25
        : 0.2;
      if (prevAction) {
        targetAction.play();
        prevAction.crossFadeTo(targetAction, fadeDuration, false);
      } else {
        targetAction.setEffectiveWeight(1).play();
      }
      this.currentAction = targetAction;
    } else if (this.currentAction) {
      this.currentAction.enabled = true;
      this.currentAction.timeScale = timeScale;
    }

    this.parkour.resetPelvisOffset();
    this.mixer.update(dt);
    if (this.currentModelMesh) {
      if (this.parkour.activePlan) {
        this.parkour.applyTraversalIK(this.currentModelMesh);
      } else if (crouchPelvisDrop > 0.005) {
        this.parkour.applyCrouchPelvisOffset(this.currentModelMesh, crouchPelvisDrop);
      } else {
        this.stairIK.apply(
          dt,
          this.currentModelMesh,
          this.mesh,
          footY,
          this.activeStairFlight,
          this.stairState,
          this.isGrounded
        );
      }
    }
    this.observeFootstepContact(hasInput && isPhysicallyMoving && this.traversalState === 'NONE');
    const st = this.getAnimationDiagnosticState();
    this.diagTrace.push({
      tMs: Math.round(performance.now()),
      char: this.activePreset?.id ?? 'custom',
      spd: Number(this.currentSpeed.toFixed(2)),
      hasInput,
      sprint: this.isSprinting,
      ...st,
    });
    if (this.diagTrace.length > 240) {
      this.diagTrace.shift();
    }
  }

  private didCrossStridePhase(prev: number, curr: number, target: number): boolean {
    if (prev <= curr) {
      return prev < target && curr >= target;
    }
    return prev < target || curr >= target;
  }

  /**
   * Observes the unmodified walk/run clip phase and fires left/right footstep events
   * at the actual plantar contact points (phase ~0.38 left, ~0.88 right).
   */
  private observeFootstepContact(hasInput: boolean): void {
    const activeName = this.currentAction?.getClip().name.toLowerCase() || '';
    const isMovingGrounded =
      this.mesh.visible &&
      this.isGrounded &&
      hasInput &&
      this.currentSpeed > 0.35 &&
      (activeName === 'walk' || activeName === 'run');

    if (!isMovingGrounded || !this.currentAction) {
      this.prevStridePhase = -1;
      if (this.prevMovingGrounded) {
        this.prevMovingGrounded = false;
        this.onLocomotionStateChange?.(false);
      }
      return;
    }

    if (!this.prevMovingGrounded) {
      this.prevMovingGrounded = true;
      this.onLocomotionStateChange?.(true);
    }

    const dur = this.currentAction.getClip().duration || 1.0;
    const phase = ((this.currentAction.time / dur) % 1 + 1) % 1;

    if (this.prevStridePhase < 0) {
      this.prevStridePhase = phase;
      return;
    }

    if (this.didCrossStridePhase(this.prevStridePhase, phase, 0.38)) {
      this.onFootstep?.('left', this.currentSpeed, this.isSprinting);
    }
    if (this.didCrossStridePhase(this.prevStridePhase, phase, 0.88)) {
      this.onFootstep?.('right', this.currentSpeed, this.isSprinting);
    }
    this.prevStridePhase = phase;
  }

  private animateProceduralLimbs(dt: number, hasInput: boolean): void {
    if (this.isGrounded && hasInput && this.currentSpeed > 0.25) {
      const frequency = this.isSprinting ? 11.0 : 6.5;
      this.walkCycle += dt * frequency;

      const armSwing = Math.sin(this.walkCycle) * 0.45;
      const legSwing = Math.sin(this.walkCycle) * 0.55;

      this.leftArmGroup.rotation.x = armSwing;
      this.rightArmGroup.rotation.x = -armSwing;
      this.leftLegGroup.rotation.x = -legSwing;
      this.rightLegGroup.rotation.x = legSwing;
      this.torsoGroup.position.y = 0.85 + Math.abs(Math.sin(this.walkCycle * 2)) * 0.04;
    } else if (!this.isGrounded) {
      // Natural airborne pose for procedural student: arms slightly out, legs staggered
      this.leftArmGroup.rotation.x = THREE.MathUtils.lerp(this.leftArmGroup.rotation.x, -0.5, 10 * dt);
      this.rightArmGroup.rotation.x = THREE.MathUtils.lerp(this.rightArmGroup.rotation.x, -0.5, 10 * dt);
      this.leftLegGroup.rotation.x = THREE.MathUtils.lerp(this.leftLegGroup.rotation.x, 0.35, 10 * dt);
      this.rightLegGroup.rotation.x = THREE.MathUtils.lerp(this.rightLegGroup.rotation.x, -0.25, 10 * dt);
      this.torsoGroup.position.y = 0.88;
    } else {
      this.leftArmGroup.rotation.x *= 0.85;
      this.rightArmGroup.rotation.x *= 0.85;
      this.leftLegGroup.rotation.x *= 0.85;
      this.rightLegGroup.rotation.x *= 0.85;
      this.torsoGroup.position.y = 0.85;
    }
  }

  public updateVisuals(alpha = 1.0): void {
    try {
      if (!this.hasRenderHistory && this.rigidBody && typeof this.rigidBody.translation === 'function') {
        const pos = this.rigidBody.translation();
        this.resetInterpolationHistory(pos.x, pos.y, pos.z, this.mesh.rotation.y);
      }
      const a = THREE.MathUtils.clamp(alpha, 0, 1);
      this.interpolatedPos.lerpVectors(this.prevRenderPos, this.currRenderPos, a);
      const bottomY = this.interpolatedPos.y - (this.capsuleHalfHeight + this.capsuleRadius);
      this.mesh.position.set(this.interpolatedPos.x, bottomY, this.interpolatedPos.z);

      let yawDiff = this.currRenderYaw - this.prevRenderYaw;
      while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
      while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
      this.mesh.rotation.y = this.prevRenderYaw + yawDiff * a;

      if (this.hasPoseHistory) {
        for (let i = 0; i < this.poseBones.length; i++) {
          this.poseBones[i].quaternion.slerpQuaternions(this.prevPoseQuats[i], this.currPoseQuats[i], a);
        }
        if (this.poseHipsBone) {
          this.poseHipsBone.position.lerpVectors(this.prevHipsPos, this.currHipsPos, a);
        }
      }
    } catch {
      // Suppress transient WASM borrow error
    }
  }

  /** Returns visual interpolated capsule center for smooth camera follow and contact shadow sync. */
  public getInterpolatedPosition(): { x: number; y: number; z: number } {
    if (this.pendingTeleport) {
      return { x: this.pendingTeleport.x, y: this.pendingTeleport.y, z: this.pendingTeleport.z };
    }
    if (!this.hasRenderHistory) {
      return this.getPosition();
    }
    return {
      x: this.interpolatedPos.x,
      y: this.interpolatedPos.y,
      z: this.interpolatedPos.z,
    };
  }

  public getPosition(): { x: number; y: number; z: number } {
    if (this.pendingTeleport) {
      return { x: this.pendingTeleport.x, y: this.pendingTeleport.y, z: this.pendingTeleport.z };
    }
    try {
      if (this.rigidBody && typeof this.rigidBody.translation === 'function') {
        return this.rigidBody.translation();
      }
    } catch {
      // Fallback to mesh position if Rapier WASM is reloading
    }
    return {
      x: this.mesh.position.x,
      y: this.mesh.position.y + (this.capsuleHalfHeight + this.capsuleRadius),
      z: this.mesh.position.z,
    };
  }

  /**
   * Helper to verify dot product between world forward vector and movement vector
   */
  public getForwardAlignmentWithMovement(): number {
    try {
      const vel = this.rigidBody.linvel();
      const speed = Math.hypot(vel.x, vel.z);
      if (speed < 0.2) return 1.0;

      const moveDir = new THREE.Vector3(vel.x, 0, vel.z).normalize();
      // In our container, local +Z is forward
      const forwardInWorld = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(0, this.mesh.rotation.y, 0)).normalize();
      return forwardInWorld.dot(moveDir);
    } catch {
      return 1.0;
    }
  }

  public dispose(): void {
    if (this.mixer) {
      this.mixer.stopAllAction();
    }
  }
}

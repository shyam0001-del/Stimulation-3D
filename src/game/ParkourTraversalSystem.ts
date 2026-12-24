import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { PhysicsWorld } from './PhysicsWorld';

export type TraversalState =
  | 'NONE'
  | 'LOW_VAULT'
  | 'WINDOW_VAULT'
  | 'RAILING_VAULT'
  | 'CLIMB_UP'
  | 'FREE_FALL'
  | 'SOFT_LAND'
  | 'HEAVY_LAND';

export type ActiveTraversalKind = 'LOW_VAULT' | 'WINDOW_VAULT' | 'RAILING_VAULT' | 'CLIMB_UP';

export interface TraversalPlan {
  kind: ActiveTraversalKind;
  duration: number;
  startPos: THREE.Vector3;
  crestPos: THREE.Vector3;
  exitPos: THREE.Vector3;
  intoX: number;
  intoZ: number;
  targetYaw: number;
  sillY: number;
  handTargetLeft: THREE.Vector3;
  handTargetRight?: THREE.Vector3;
  exitDirSpeed: number;
  isVaultOverDrop: boolean;
  exteriorGroundY: number;
}

export interface RetargetedTraversalClips {
  vault: THREE.AnimationClip;
  climbUp: THREE.AnimationClip;
  fallIdle: THREE.AnimationClip;
  landing: THREE.AnimationClip;
  landHeavy: THREE.AnimationClip;
  parkourRoll: THREE.AnimationClip;
}

interface ArmBoneRig {
  upperArm: THREE.Object3D;
  foreArm: THREE.Object3D;
  hand: THREE.Object3D;
}

interface LegBoneRig {
  upLeg: THREE.Object3D;
  leg: THREE.Object3D;
  foot: THREE.Object3D;
}

const BONE_TRIPLE_MAP: [string, string, string][] = [
  ['mixamorig:Hips', 'Hips', 'pelvis'],
  ['mixamorig:Spine', 'Spine', 'spine_01'],
  ['mixamorig:Spine1', 'Spine1', 'spine_02'],
  ['mixamorig:Spine2', 'Spine2', 'spine_03'],
  ['mixamorig:Neck', 'Neck', 'neck_01'],
  ['mixamorig:Head', 'Head', 'head'],
  ['mixamorig:LeftShoulder', 'LeftShoulder', 'clavicle_l'],
  ['mixamorig:LeftArm', 'LeftArm', 'upperarm_l'],
  ['mixamorig:LeftForeArm', 'LeftForeArm', 'lowerarm_l'],
  ['mixamorig:LeftHand', 'LeftHand', 'hand_l'],
  ['mixamorig:RightShoulder', 'RightShoulder', 'clavicle_r'],
  ['mixamorig:RightArm', 'RightArm', 'upperarm_r'],
  ['mixamorig:RightForeArm', 'RightForeArm', 'lowerarm_r'],
  ['mixamorig:RightHand', 'RightHand', 'hand_r'],
  ['mixamorig:LeftUpLeg', 'LeftUpLeg', 'thigh_l'],
  ['mixamorig:LeftLeg', 'LeftLeg', 'calf_l'],
  ['mixamorig:LeftFoot', 'LeftFoot', 'foot_l'],
  ['mixamorig:LeftToeBase', 'LeftToeBase', 'ball_l'],
  ['mixamorig:RightUpLeg', 'RightUpLeg', 'thigh_r'],
  ['mixamorig:RightLeg', 'RightLeg', 'calf_r'],
  ['mixamorig:RightFoot', 'RightFoot', 'foot_r'],
  ['mixamorig:RightToeBase', 'RightToeBase', 'ball_r'],
];

const MAX_FALL_PROBE_DIST = 60.0;

/**
 * Geometry-based universal campus traversal system supporting open window vaulting,
 * low-wall / balcony-railing / rooftop-parapet vaulting, supported ledge climbing,
 * unlimited-height freefall, and velocity-graded landing with Two-Bone Hand/Foot IK.
 */
export class ParkourTraversalSystem {
  private physics: PhysicsWorld;
  private fbxLoader = new FBXLoader();
  private gltfLoader = new GLTFLoader();

  private rawSourcesPromise: Promise<{
    vaultGroup: THREE.Group;
    vaultClip: THREE.AnimationClip;
    fallGroup: THREE.Group;
    fallClip: THREE.AnimationClip;
    landGroup: THREE.Group;
    landClip: THREE.AnimationClip;
    climbScene: THREE.Group;
    climbClip: THREE.AnimationClip;
    heavyScene: THREE.Group;
    heavyClip: THREE.AnimationClip;
    rollScene: THREE.Group;
    rollClip: THREE.AnimationClip;
  } | null> | null = null;

  private retargetCache = new Map<string, RetargetedTraversalClips>();

  // Active traversal state
  public activePlan: TraversalPlan | null = null;
  public elapsed = 0;
  private startYaw = 0;
  public justExitedVault = false;

  // Limb IK rigs for current character model
  private leftArm: ArmBoneRig | null = null;
  private rightArm: ArmBoneRig | null = null;
  private leftLeg: LegBoneRig | null = null;
  private rightLeg: LegBoneRig | null = null;
  private pelvisBone: THREE.Object3D | null = null;
  private pelvisRestLocalPos = new THREE.Vector3();

  // Scratch vectors/quaternions (zero per-frame heap allocations)
  private readonly vA = new THREE.Vector3();
  private readonly vB = new THREE.Vector3();
  private readonly vC = new THREE.Vector3();
  private readonly vRoot = new THREE.Vector3();
  private readonly vMid = new THREE.Vector3();
  private readonly vEnd = new THREE.Vector3();
  private readonly vTarget = new THREE.Vector3();
  private readonly vAxis = new THREE.Vector3();
  private readonly vPole = new THREE.Vector3();
  private readonly vN1 = new THREE.Vector3();
  private readonly vN2 = new THREE.Vector3();
  private readonly vPelvisCur = new THREE.Vector3();
  private readonly vPelvisGoal = new THREE.Vector3();
  private readonly qParent = new THREE.Quaternion();
  private readonly qDelta = new THREE.Quaternion();
  private readonly qBend = new THREE.Quaternion();
  private readonly qTargetLocal = new THREE.Quaternion();

  constructor(physics: PhysicsWorld) {
    this.physics = physics;
    const draco = new DRACOLoader();
    draco.setDecoderPath('/draco/gltf/');
    this.gltfLoader.setDRACOLoader(draco);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }

  private findBone(root: THREE.Object3D, remyOrMixamoName: string): THREE.Object3D | null {
    return (
      root.getObjectByName(remyOrMixamoName) ||
      root.getObjectByName(remyOrMixamoName.replace('mixamorig:', 'mixamorig')) ||
      root.getObjectByName(remyOrMixamoName.replace(':', '')) ||
      null
    );
  }

  public bindCharacter(model: THREE.Object3D): void {
    const lUpper = this.findBone(model, 'mixamorig:LeftArm');
    const lFore = this.findBone(model, 'mixamorig:LeftForeArm');
    const lHand = this.findBone(model, 'mixamorig:LeftHand');
    this.leftArm = lUpper && lFore && lHand ? { upperArm: lUpper, foreArm: lFore, hand: lHand } : null;

    const rUpper = this.findBone(model, 'mixamorig:RightArm');
    const rFore = this.findBone(model, 'mixamorig:RightForeArm');
    const rHand = this.findBone(model, 'mixamorig:RightHand');
    this.rightArm = rUpper && rFore && rHand ? { upperArm: rUpper, foreArm: rFore, hand: rHand } : null;

    const lUp = this.findBone(model, 'mixamorig:LeftUpLeg');
    const lLeg = this.findBone(model, 'mixamorig:LeftLeg');
    const lFoot = this.findBone(model, 'mixamorig:LeftFoot');
    this.leftLeg = lUp && lLeg && lFoot ? { upLeg: lUp, leg: lLeg, foot: lFoot } : null;

    const rUp = this.findBone(model, 'mixamorig:RightUpLeg');
    const rLeg = this.findBone(model, 'mixamorig:RightLeg');
    const rFoot = this.findBone(model, 'mixamorig:RightFoot');
    this.rightLeg = rUp && rLeg && rFoot ? { upLeg: rUp, leg: rLeg, foot: rFoot } : null;

    this.pelvisBone = this.findBone(model, 'mixamorig:Hips');
    if (this.pelvisBone) {
      this.pelvisRestLocalPos.copy(this.pelvisBone.position);
    }
  }

  private ensureRawSourcesLoaded() {
    if (!this.rawSourcesPromise) {
      this.rawSourcesPromise = (async () => {
        try {
          const [vaultGroup, fallGroup, landGroup, climbGltf, heavyGltf, rollGltf] = await Promise.all([
            this.fbxLoader.loadAsync('/animations/traversal/VaultFence.fbx'),
            this.fbxLoader.loadAsync('/animations/traversal/FallIdle.fbx'),
            this.fbxLoader.loadAsync('/animations/traversal/FallingToLanding.fbx'),
            this.gltfLoader.loadAsync('/animations/traversal/ClimbUp_1m.glb'),
            this.gltfLoader.loadAsync('/animations/traversal/LandThreePoint.glb'),
            this.gltfLoader.loadAsync('/animations/traversal/ParkourRoll.glb'),
          ]);
          const vaultClip = vaultGroup.animations[0];
          const fallClip = fallGroup.animations[0];
          const landClip = landGroup.animations[0];
          const climbClip = climbGltf.animations[0];
          const heavyClip = heavyGltf.animations[0];
          const rollClip = rollGltf.animations[0];
          if (!vaultClip || !fallClip || !landClip || !climbClip || !heavyClip || !rollClip) return null;
          return {
            vaultGroup,
            vaultClip,
            fallGroup,
            fallClip,
            landGroup,
            landClip,
            climbScene: climbGltf.scene,
            climbClip,
            heavyScene: heavyGltf.scene,
            heavyClip,
            rollScene: rollGltf.scene,
            rollClip,
          };
        } catch (err) {
          console.warn('Parkour traversal animation preload skipped:', err);
          return null;
        }
      })();
    }
    return this.rawSourcesPromise;
  }

  /**
   * Loads & retargets both Mixamo FBX and CC0 Mesh2Motion GLB clips into the target rig once per character.
   */
  public async prepareClipsForCharacter(
    cacheKey: string,
    targetModel: THREE.Object3D
  ): Promise<RetargetedTraversalClips | null> {
    const existing = this.retargetCache.get(cacheKey);
    if (existing) return existing;

    const sources = await this.ensureRawSourcesLoaded();
    if (!sources) return null;

    const vault = this.retargetClip(targetModel, sources.vaultGroup, sources.vaultClip, 'vault', false);
    const fallIdle = this.retargetClip(targetModel, sources.fallGroup, sources.fallClip, 'fallidle', false);
    const landing = this.retargetClip(targetModel, sources.landGroup, sources.landClip, 'landing', false);
    const climbUp = this.retargetClip(targetModel, sources.climbScene, sources.climbClip, 'climbup', true);
    const landHeavy = this.retargetClip(targetModel, sources.heavyScene, sources.heavyClip, 'landheavy', true);
    const parkourRoll = this.retargetClip(targetModel, sources.rollScene, sources.rollClip, 'parkourroll', true);
    if (!vault || !fallIdle || !landing || !climbUp || !landHeavy || !parkourRoll) return null;

    const bundle = { vault, climbUp, fallIdle, landing, landHeavy, parkourRoll };
    this.retargetCache.set(cacheKey, bundle);
    return bundle;
  }

  private retargetClip(
    targetModel: THREE.Object3D,
    srcGroup: THREE.Object3D,
    srcClip: THREE.AnimationClip,
    clipName: string,
    isM2M: boolean
  ): THREE.AnimationClip | null {
    const tgtRest = SkeletonUtils.clone(targetModel);
    tgtRest.position.set(0, 0, 0);
    tgtRest.rotation.set(0, 0, 0);
    tgtRest.updateMatrixWorld(true);

    srcGroup.position.set(0, 0, 0);
    srcGroup.rotation.set(0, 0, 0);
    srcGroup.updateMatrixWorld(true);

    const srcRestInv = new Map<string, THREE.Quaternion>();
    const tgtRestQ = new Map<string, THREE.Quaternion>();
    const tgtBoneNames = new Map<string, string>();

    for (const [mixName, fbxName, m2mName] of BONE_TRIPLE_MAP) {
      const sb = isM2M
        ? srcGroup.getObjectByName(m2mName)
        : srcGroup.getObjectByName(fbxName) || this.findBone(srcGroup, mixName);
      const tb = this.findBone(tgtRest, mixName);
      if (!sb || !tb) continue;
      const qs = new THREE.Quaternion();
      const qt = new THREE.Quaternion();
      sb.getWorldQuaternion(qs);
      tb.getWorldQuaternion(qt);
      srcRestInv.set(mixName, qs.invert());
      tgtRestQ.set(mixName, qt);
      tgtBoneNames.set(mixName, tb.name);
    }

    if (!srcRestInv.has('mixamorig:Hips')) return null;

    const srcMixer = new THREE.AnimationMixer(srcGroup);
    srcMixer.clipAction(srcClip).play();

    const tgtSim = SkeletonUtils.clone(tgtRest);
    tgtSim.updateMatrixWorld(true);

    const nKeys = Math.max(20, Math.min(36, Math.round(srcClip.duration * 26)));
    const times = new Float32Array(nKeys);
    const dt = srcClip.duration / (nKeys - 1);
    const qBufs = new Map<string, Float32Array>();
    for (const [mixName] of BONE_TRIPLE_MAP) {
      if (srcRestInv.has(mixName) && tgtRestQ.has(mixName)) {
        qBufs.set(mixName, new Float32Array(nKeys * 4));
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
      srcGroup.updateMatrixWorld(true);

      for (const [mixName, fbxName, m2mName] of BONE_TRIPLE_MAP) {
        const sb = isM2M
          ? srcGroup.getObjectByName(m2mName)
          : srcGroup.getObjectByName(fbxName) || this.findBone(srcGroup, mixName);
        const tb = this.findBone(tgtSim, mixName);
        const inv = srcRestInv.get(mixName);
        const rst = tgtRestQ.get(mixName);
        const buf = qBufs.get(mixName);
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

    srcMixer.stopAllAction();

    const tracks: THREE.KeyframeTrack[] = [];
    for (const [mixName, buf] of qBufs.entries()) {
      const targetName = tgtBoneNames.get(mixName) || mixName;
      tracks.push(new THREE.QuaternionKeyframeTrack(`${targetName}.quaternion`, times, buf));
    }
    return new THREE.AnimationClip(clipName, srcClip.duration, tracks);
  }

  /**
   * Probes geometry & colliders directly ahead of the player to select an appropriate
   * window vault, railing/parapet vault, low-wall vault, or ledge climb-up without hardcoded coordinates.
   */
  public probeTraversal(
    pos: { x: number; y: number; z: number },
    footY: number,
    capsuleHalfHeight: number,
    capsuleRadius: number,
    dirX: number,
    dirZ: number,
    canVault: boolean,
    canClimb: boolean,
    excludeCollider: RAPIER.Collider
  ): TraversalPlan | null {
    if (!canVault && !canClimb) return null;

    // 1. Verify headroom above player
    const playerHead = this.physics.castRayWithNormal(
      { x: pos.x, y: footY + 1.35, z: pos.z },
      { x: 0, y: 1, z: 0 },
      0.85,
      true,
      excludeCollider
    );
    if (playerHead && playerHead.timeOfImpact < 0.42) return null;

    // 2. Find front obstacle face across shin/waist/chest heights
    let wallHit: ReturnType<PhysicsWorld['castRayWithNormal']> = null;
    for (const hOff of [0.38, 0.65, 0.95, 1.30]) {
      const h = this.physics.castRayWithNormal(
        { x: pos.x, y: footY + hOff, z: pos.z },
        { x: dirX, y: 0, z: dirZ },
        1.30,
        true,
        excludeCollider
      );
      if (h && Math.abs(h.normal.y) < 0.40) {
        if (!wallHit || h.timeOfImpact < wallHit.timeOfImpact) {
          wallHit = h;
        }
      }
    }
    if (!wallHit || !wallHit.point) return null;

    const nLen = Math.hypot(wallHit.normal.x, wallHit.normal.z);
    if (nLen < 0.01) return null;
    const intoX = -wallHit.normal.x / nLen;
    const intoZ = -wallHit.normal.z / nLen;
    if (dirX * intoX + dirZ * intoZ < 0.50) return null;

    const tanX = -intoZ;
    const tanZ = intoX;

    // Snap perpendicular contact point on wall face
    let perpWall: ReturnType<PhysicsWorld['castRayWithNormal']> = null;
    for (const hOff of [0.45, 0.72, 1.05]) {
      const h = this.physics.castRayWithNormal(
        { x: pos.x, y: footY + hOff, z: pos.z },
        { x: intoX, y: 0, z: intoZ },
        1.32,
        true,
        excludeCollider
      );
      if (h && h.point && Math.abs(h.normal.y) < 0.40) {
        perpWall = h;
        break;
      }
    }
    if (!perpWall || !perpWall.point || perpWall.timeOfImpact > 1.24) return null;

    const probeBack = 0.25;
    const openOriginX = perpWall.point.x - intoX * probeBack;
    const openOriginZ = perpWall.point.z - intoZ * probeBack;

    // 3. Probe whether chest & head corridor above obstacle is clear (distinguishes open window / parapet / low wall from closed glass / ledge)
    let chestOrHeadBlocked = false;
    for (const hOff of [1.40, 1.78]) {
      const hit = this.physics.castRayWithNormal(
        { x: openOriginX, y: footY + hOff, z: openOriginZ },
        { x: intoX, y: 0, z: intoZ },
        1.35,
        true,
        excludeCollider
      );
      if (hit) {
        chestOrHeadBlocked = true;
        break;
      }
    }

    if (!chestOrHeadBlocked && canVault) {
      // --- Candidate A: Open Window, Balcony/Rooftop Parapet, Low Wall, or Waist Climbable Ledge ---
      const sillCheck = this.physics.castRayWithNormal(
        { x: perpWall.point.x + intoX * 0.16, y: footY + 1.58, z: perpWall.point.z + intoZ * 0.16 },
        { x: 0, y: -1, z: 0 },
        1.35,
        true,
        excludeCollider
      );
      if (sillCheck && sillCheck.point && sillCheck.normal.y >= 0.78) {
        const sillY = sillCheck.point.y;
        const sillRelY = sillY - footY;
        if (sillRelY >= 0.42 && sillRelY <= 1.36) {
          // Check overhead lintel / ceiling clearance directly above sill
          const lintelCheck = this.physics.castRayWithNormal(
            { x: perpWall.point.x + intoX * 0.16, y: sillY + 0.15, z: perpWall.point.z + intoZ * 0.16 },
            { x: 0, y: 1, z: 0 },
            2.4,
            true,
            excludeCollider
          );
          const apertureHeight = lintelCheck ? lintelCheck.timeOfImpact + 0.15 : 99.0;
          if (apertureHeight >= 1.25) {
            // Measure obstacle depth across top face
            let wallDepth = 0.85;
            for (let d = 0.22; d <= 0.84; d += 0.08) {
              const dp = this.physics.castRayWithNormal(
                { x: perpWall.point.x + intoX * d, y: sillY + 0.30, z: perpWall.point.z + intoZ * d },
                { x: 0, y: -1, z: 0 },
                0.55,
                true,
                excludeCollider
              );
              if (!dp || !dp.point || dp.point.y < sillY - 0.18) {
                wallDepth = d;
                break;
              }
            }

            if (wallDepth <= 0.76) {
              // Lateral clearance check & subtle center nudge around mullions/frames
              let centerLatShift = 0;
              const probeLat = (shift: number): boolean => {
                const bx = openOriginX + tanX * shift;
                const bz = openOriginZ + tanZ * shift;
                for (const lat of [-0.36, 0, 0.36]) {
                  const through = this.physics.castRayWithNormal(
                    { x: bx + tanX * lat, y: sillY + 0.46, z: bz + tanZ * lat },
                    { x: intoX, y: 0, z: intoZ },
                    1.35,
                    true,
                    excludeCollider
                  );
                  if (through) return false;
                }
                return true;
              };
              let latOk = probeLat(0);
              if (!latOk) {
                for (const cand of [-0.25, 0.25, -0.45, 0.45]) {
                  if (probeLat(cand)) {
                    centerLatShift = cand;
                    latOk = true;
                    break;
                  }
                }
              }

              if (latOk) {
                const outDist = wallDepth + 0.76;
                const exitX = perpWall.point.x + intoX * outDist + tanX * centerLatShift;
                const exitZ = perpWall.point.z + intoZ * outDist + tanZ * centerLatShift;
                // Unlimited-height ground check (covers up to 60 m rooftop/upper-floor drops)
                const groundProbe = this.physics.castRayWithNormal(
                  { x: exitX, y: sillY + 0.45, z: exitZ },
                  { x: 0, y: -1, z: 0 },
                  MAX_FALL_PROBE_DIST,
                  true,
                  excludeCollider
                );

                if (groundProbe && groundProbe.point && groundProbe.normal.y >= 0.70) {
                  const kind: ActiveTraversalKind = lintelCheck
                    ? 'WINDOW_VAULT'
                    : sillRelY >= 0.85
                    ? 'RAILING_VAULT'
                    : 'LOW_VAULT';

                  const startCenterY = pos.y;
                  const crestX = perpWall.point.x + intoX * (wallDepth * 0.5) + tanX * centerLatShift;
                  const crestZ = perpWall.point.z + intoZ * (wallDepth * 0.5) + tanZ * centerLatShift;
                  const tuckedHalfH = 0.20;
                  const tuckedRad = 0.26;
                  // Extra coping clearance on open railings/parapets (decorative coping caps add +0.12..0.14m above collider)
                  const topClearMargin = kind === 'RAILING_VAULT' ? 0.34 : 0.24;
                  const crestY = sillY + tuckedHalfH + tuckedRad + topClearMargin;

                  const approachX = perpWall.point.x - intoX * 0.44 + tanX * centerLatShift;
                  const approachZ = perpWall.point.z - intoZ * 0.44 + tanZ * centerLatShift;
                  const exitY = Math.max(
                    sillY + capsuleHalfHeight + capsuleRadius + 0.04,
                    groundProbe.point.y + capsuleHalfHeight + capsuleRadius + 0.22
                  );

                  const sweepOk = this.verifyVaultCapsuleSweeps(
                    approachX,
                    startCenterY,
                    approachZ,
                    crestX,
                    crestY,
                    crestZ,
                    exitX,
                    exitZ,
                    intoX,
                    intoZ,
                    outDist - wallDepth * 0.5 + 0.12,
                    Math.max(0.25, sillY - groundProbe.point.y - 0.12),
                    tuckedHalfH,
                    tuckedRad,
                    capsuleRadius,
                    excludeCollider
                  );

                  if (sweepOk) {
                    const handOffsetY = kind === 'RAILING_VAULT' ? 0.16 : 0.04;
                    return {
                      kind,
                      duration: kind === 'LOW_VAULT' ? 0.68 : 0.80,
                      startPos: new THREE.Vector3(pos.x, startCenterY, pos.z),
                      crestPos: new THREE.Vector3(crestX, crestY, crestZ),
                      exitPos: new THREE.Vector3(exitX, exitY, exitZ),
                      intoX,
                      intoZ,
                      targetYaw: Math.atan2(intoX, intoZ),
                      sillY,
                      handTargetLeft: new THREE.Vector3(
                        perpWall.point.x + intoX * (wallDepth * 0.45) + tanX * (centerLatShift + 0.16),
                        sillY + handOffsetY,
                        perpWall.point.z + intoZ * (wallDepth * 0.45) + tanZ * (centerLatShift + 0.16)
                      ),
                      exitDirSpeed: kind === 'LOW_VAULT' ? 2.55 : 2.35,
                      isVaultOverDrop: true,
                      exteriorGroundY: groundProbe.point.y,
                    };
                  }
                }
              }
            }
          }
        }
      }
    }

    // --- Candidate B: Supported Ledge Climb-Up onto flat elevated surfaces (0.72..1.75 m tall) ---
    // Note: rejects solid glass windows & tall building walls because ledgeTop must be <= 1.75 m with >= 1.65 m headroom!
    if (canClimb) {
      const topProbe = this.physics.castRayWithNormal(
        { x: perpWall.point.x + intoX * 0.52, y: footY + 1.98, z: perpWall.point.z + intoZ * 0.52 },
        { x: 0, y: -1, z: 0 },
        1.30,
        true,
        excludeCollider
      );
      if (topProbe && topProbe.point && topProbe.normal.y >= 0.82) {
        const ledgeY = topProbe.point.y;
        const ledgeRelY = ledgeY - footY;
        if (ledgeRelY >= 0.72 && ledgeRelY <= 1.72) {
          // Verify flat standing platform & full upright headroom on the ledge
          const standX = perpWall.point.x + intoX * 0.58;
          const standZ = perpWall.point.z + intoZ * 0.58;
          const headClear = this.physics.castRayWithNormal(
            { x: standX, y: ledgeY + 0.15, z: standZ },
            { x: 0, y: 1, z: 0 },
            1.75,
            true,
            excludeCollider
          );
          if (!headClear || headClear.timeOfImpact >= 1.60) {
            const standY = ledgeY + capsuleHalfHeight + capsuleRadius + 0.02;
            const tuckedHalfH = 0.22;
            const tuckedRad = 0.26;
            const crestY = ledgeY + tuckedHalfH + tuckedRad + 0.12;
            const riseClear = !this.physics.castCapsuleShape(
              { x: pos.x, y: pos.y, z: pos.z },
              { x: 0, y: 1, z: 0 },
              tuckedHalfH,
              tuckedRad,
              Math.max(0.1, crestY - pos.y),
              true,
              excludeCollider
            );
            const fwdLen = Math.hypot(standX - pos.x, standZ - pos.z);
            const fwdClear =
              riseClear &&
              !this.physics.castCapsuleShape(
                { x: pos.x, y: crestY, z: pos.z },
                { x: (standX - pos.x) / (fwdLen || 1), y: 0, z: (standZ - pos.z) / (fwdLen || 1) },
                tuckedHalfH,
                tuckedRad,
                fwdLen + 0.05,
                true,
                excludeCollider
              );

            if (fwdClear) {
              return {
                kind: 'CLIMB_UP',
                duration: 0.72,
                startPos: new THREE.Vector3(pos.x, pos.y, pos.z),
                crestPos: new THREE.Vector3(perpWall.point.x + intoX * 0.18, crestY, perpWall.point.z + intoZ * 0.18),
                exitPos: new THREE.Vector3(standX, standY, standZ),
                intoX,
                intoZ,
                targetYaw: Math.atan2(intoX, intoZ),
                sillY: ledgeY,
                handTargetLeft: new THREE.Vector3(
                  perpWall.point.x + intoX * 0.14 + tanX * 0.18,
                  ledgeY + 0.03,
                  perpWall.point.z + intoZ * 0.14 + tanZ * 0.18
                ),
                handTargetRight: new THREE.Vector3(
                  perpWall.point.x + intoX * 0.14 - tanX * 0.18,
                  ledgeY + 0.03,
                  perpWall.point.z + intoZ * 0.14 - tanZ * 0.18
                ),
                exitDirSpeed: 0.8,
                isVaultOverDrop: false,
                exteriorGroundY: ledgeY,
              };
            }
          }
        }
      }
    }

    return null;
  }

  private verifyVaultCapsuleSweeps(
    approachX: number,
    startCenterY: number,
    approachZ: number,
    crestX: number,
    crestY: number,
    crestZ: number,
    exitX: number,
    exitZ: number,
    intoX: number,
    intoZ: number,
    crestToExitDist: number,
    clearDropLen: number,
    tuckedHalfH: number,
    tuckedRad: number,
    capsuleRadius: number,
    excludeCollider: RAPIER.Collider
  ): boolean {
    const riseHit = this.physics.castCapsuleShape(
      { x: approachX, y: startCenterY, z: approachZ },
      { x: 0, y: 1, z: 0 },
      tuckedHalfH,
      tuckedRad,
      Math.max(0.05, crestY - startCenterY),
      true,
      excludeCollider
    );
    if (riseHit) return false;

    const spanToCrest = Math.hypot(crestX - approachX, crestZ - approachZ);
    const sweepHit1 = this.physics.castCapsuleShape(
      { x: approachX, y: crestY, z: approachZ },
      { x: (crestX - approachX) / (spanToCrest || 1), y: 0, z: (crestZ - approachZ) / (spanToCrest || 1) },
      tuckedHalfH,
      tuckedRad,
      spanToCrest + 0.05,
      true,
      excludeCollider
    );
    if (sweepHit1) return false;

    const sweepHit2 = this.physics.castCapsuleShape(
      { x: crestX, y: crestY, z: crestZ },
      { x: intoX, y: 0, z: intoZ },
      tuckedHalfH,
      tuckedRad,
      crestToExitDist,
      true,
      excludeCollider
    );
    if (sweepHit2) return false;

    if (clearDropLen > 0.25) {
      const extFit = this.physics.castCapsuleShape(
        { x: exitX, y: crestY, z: exitZ },
        { x: 0, y: -1, z: 0 },
        tuckedHalfH,
        capsuleRadius,
        Math.min(clearDropLen, 2.2),
        true,
        excludeCollider
      );
      if (extFit) return false;
    }

    return true;
  }

  public startTraversal(plan: TraversalPlan, currentYaw: number): void {
    this.activePlan = plan;
    this.elapsed = 0;
    this.startYaw = currentYaw;
    this.justExitedVault = false;
  }

  /**
   * Advances swept capsule traversal across an obstacle or onto a ledge with continuous obstruction checking.
   */
  public stepTraversal(
    dt: number,
    rigidBody: RAPIER.RigidBody,
    mesh: THREE.Group,
    capsuleHalfHeight: number,
    capsuleRadius: number,
    collider: RAPIER.Collider
  ): 'ACTIVE' | 'COMPLETED_VAULT' | 'COMPLETED_CLIMB' | 'ABORTED' {
    const p = this.activePlan;
    if (!p) return 'ABORTED';

    this.elapsed += dt;
    const u = THREE.MathUtils.clamp(this.elapsed / p.duration, 0, 1);

    let yawDiff = p.targetYaw - this.startYaw;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    const yawU = THREE.MathUtils.smoothstep(u, 0, 0.28);
    mesh.rotation.y = this.startYaw + yawDiff * yawU;

    let targetX: number;
    let targetY: number;
    let targetZ: number;
    if (u <= 0.48) {
      const t = THREE.MathUtils.smoothstep(u / 0.48, 0, 1);
      targetX = THREE.MathUtils.lerp(p.startPos.x, p.crestPos.x, t);
      targetZ = THREE.MathUtils.lerp(p.startPos.z, p.crestPos.z, t);
      targetY = THREE.MathUtils.lerp(p.startPos.y, p.crestPos.y, Math.sin(t * Math.PI * 0.5));
    } else {
      const t = THREE.MathUtils.smoothstep((u - 0.48) / 0.52, 0, 1);
      targetX = THREE.MathUtils.lerp(p.crestPos.x, p.exitPos.x, t);
      targetZ = THREE.MathUtils.lerp(p.crestPos.z, p.exitPos.z, t);
      targetY = p.isVaultOverDrop
        ? THREE.MathUtils.lerp(p.crestPos.y, p.exitPos.y, t * t)
        : THREE.MathUtils.lerp(p.crestPos.y, p.exitPos.y, t);
    }

    const cur = rigidBody.translation();
    const dx = targetX - cur.x;
    const dy = targetY - cur.y;
    const dz = targetZ - cur.z;
    const stepLen = Math.hypot(dx, dy, dz);
    if (stepLen > 0.005 && u > 0.52) {
      const hit = this.physics.castCapsuleShape(
        { x: cur.x, y: cur.y, z: cur.z },
        { x: dx / stepLen, y: dy / stepLen, z: dz / stepLen },
        0.20,
        0.24,
        stepLen,
        true,
        collider
      );
      if (hit && Math.abs(hit.normal.y) < 0.45) {
        rigidBody.setTranslation({ x: p.startPos.x, y: p.startPos.y, z: p.startPos.z }, true);
        rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
        mesh.position.set(p.startPos.x, p.startPos.y - (capsuleHalfHeight + capsuleRadius), p.startPos.z);
        this.activePlan = null;
        return 'ABORTED';
      }
    }

    rigidBody.setTranslation({ x: targetX, y: targetY, z: targetZ }, true);
    rigidBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    mesh.position.set(targetX, targetY - (capsuleHalfHeight + capsuleRadius), targetZ);

    if (u >= 1.0) {
      const wasVault = p.isVaultOverDrop;
      rigidBody.setLinvel(
        {
          x: p.intoX * p.exitDirSpeed,
          y: wasVault ? -1.1 : -0.1,
          z: p.intoZ * p.exitDirSpeed,
        },
        true
      );
      this.activePlan = null;
      this.justExitedVault = wasVault;
      return wasVault ? 'COMPLETED_VAULT' : 'COMPLETED_CLIMB';
    }
    return 'ACTIVE';
  }

  /**
   * Anchors hands onto sill/railing/ledge contact targets and guards feet above sill/ledge height.
   */
  public applyTraversalIK(model: THREE.Object3D): void {
    const p = this.activePlan;
    if (!p) return;
    const u = THREE.MathUtils.clamp(this.elapsed / p.duration, 0, 1);

    model.updateMatrixWorld(true);

    if (this.leftArm && u >= 0.12 && u <= 0.66) {
      const fadeIn = THREE.MathUtils.smoothstep(u, 0.12, 0.25);
      const fadeOut = 1.0 - THREE.MathUtils.smoothstep(u, 0.50, 0.66);
      const wL = fadeIn * fadeOut * 0.90;
      if (wL > 0.02) {
        this.solveTwoBoneIK(
          this.leftArm.upperArm,
          this.leftArm.foreArm,
          this.leftArm.hand,
          p.handTargetLeft,
          -p.intoX,
          -p.intoZ,
          wL,
          -1
        );
      }
    }

    if (p.kind === 'CLIMB_UP' && p.handTargetRight && this.rightArm && u >= 0.14 && u <= 0.62) {
      const fadeIn = THREE.MathUtils.smoothstep(u, 0.14, 0.26);
      const fadeOut = 1.0 - THREE.MathUtils.smoothstep(u, 0.46, 0.62);
      const wR = fadeIn * fadeOut * 0.88;
      if (wR > 0.02) {
        this.solveTwoBoneIK(
          this.rightArm.upperArm,
          this.rightArm.foreArm,
          this.rightArm.hand,
          p.handTargetRight,
          -p.intoX,
          -p.intoZ,
          wR,
          -1
        );
      }
    }

    if (u >= 0.26 && u <= 0.72) {
      const legs: (LegBoneRig | null)[] = [this.leftLeg, this.rightLeg];
      const minClearY = p.sillY + (p.kind === 'RAILING_VAULT' ? 0.16 : 0.08);
      for (const rig of legs) {
        if (!rig) continue;
        rig.foot.getWorldPosition(this.vC);
        if (this.vC.y < minClearY) {
          this.vTarget.copy(this.vC);
          this.vTarget.y = minClearY;
          this.solveTwoBoneIK(rig.upLeg, rig.leg, rig.foot, this.vTarget, p.intoX, p.intoZ, 0.85, 1);
        }
      }
    }
  }

  /**
   * Lowers pelvis vertically during deep parkour rolls & three-point heavy landings so feet/hands stay grounded.
   */
  public applyCrouchPelvisOffset(model: THREE.Object3D, dropMeters: number): void {
    if (!this.pelvisBone || dropMeters <= 0.005) return;
    model.updateMatrixWorld(true);
    this.pelvisBone.getWorldPosition(this.vPelvisCur);
    this.vPelvisGoal.set(this.vPelvisCur.x, this.vPelvisCur.y - dropMeters, this.vPelvisCur.z);
    if (this.pelvisBone.parent) {
      this.pelvisBone.parent.worldToLocal(this.vPelvisGoal);
      this.pelvisBone.position.copy(this.vPelvisGoal);
    }
  }

  public resetPelvisOffset(): void {
    if (this.pelvisBone) {
      this.pelvisBone.position.copy(this.pelvisRestLocalPos);
    }
  }

  private solveTwoBoneIK(
    rootBone: THREE.Object3D,
    midBone: THREE.Object3D,
    endBone: THREE.Object3D,
    targetWorld: THREE.Vector3,
    fwdX: number,
    fwdZ: number,
    weight: number,
    bendDirSign: number
  ): void {
    rootBone.getWorldPosition(this.vRoot);
    midBone.getWorldPosition(this.vMid);
    endBone.getWorldPosition(this.vEnd);

    const len1 = this.vRoot.distanceTo(this.vMid);
    const len2 = this.vMid.distanceTo(this.vEnd);
    if (len1 < 0.05 || len2 < 0.05) return;

    this.vA.subVectors(targetWorld, this.vRoot);
    const rawDist = this.vA.length();
    const maxReach = (len1 + len2) * 0.985;
    const minReach = Math.abs(len1 - len2) + 0.04;
    const d = THREE.MathUtils.clamp(rawDist, minReach, maxReach);
    if (rawDist < 0.001) return;

    this.vB.copy(this.vA).divideScalar(rawDist);
    const curVec = this.vC.subVectors(this.vEnd, this.vRoot);
    if (curVec.lengthSq() < 1e-6) return;
    curVec.normalize();

    this.qDelta.setFromUnitVectors(curVec, this.vB);
    this.applyWorldDeltaToBone(rootBone, this.qDelta, weight);
    rootBone.updateMatrixWorld(true);

    const cosRoot = THREE.MathUtils.clamp((len1 * len1 + d * d - len2 * len2) / (2 * len1 * d), -0.999, 0.999);
    const targetRootAngle = Math.acos(cosRoot);

    rootBone.getWorldPosition(this.vRoot);
    midBone.getWorldPosition(this.vMid);
    endBone.getWorldPosition(this.vEnd);

    this.vN1.subVectors(this.vMid, this.vRoot).normalize();
    this.vN2.subVectors(this.vEnd, this.vMid).normalize();
    const curChord = this.vA.subVectors(this.vEnd, this.vRoot).normalize();
    const curAngle = Math.acos(THREE.MathUtils.clamp(this.vN1.dot(curChord), -0.999, 0.999));

    const bendAxis = this.vAxis.crossVectors(this.vN1, this.vN2);
    if (bendAxis.lengthSq() < 1e-5) {
      this.vPole.set(fwdX * bendDirSign, 0, fwdZ * bendDirSign);
      bendAxis.crossVectors(curChord, this.vPole);
    }
    if (bendAxis.lengthSq() < 1e-5) return;
    bendAxis.normalize();

    const angleAdjust = (targetRootAngle - curAngle) * weight;
    if (Math.abs(angleAdjust) > 0.003) {
      this.qBend.setFromAxisAngle(bendAxis, angleAdjust);
      this.applyWorldDeltaToBone(rootBone, this.qBend, 1.0);
      rootBone.updateMatrixWorld(true);
    }

    rootBone.getWorldPosition(this.vRoot);
    midBone.getWorldPosition(this.vMid);
    endBone.getWorldPosition(this.vEnd);
    const endDir = this.vA.subVectors(this.vEnd, this.vMid).normalize();
    const remDir = this.vC.subVectors(targetWorld, this.vMid);
    if (remDir.lengthSq() > 0.0004) {
      remDir.normalize();
      this.qDelta.setFromUnitVectors(endDir, remDir);
      this.applyWorldDeltaToBone(midBone, this.qDelta, weight * 0.9);
      midBone.updateMatrixWorld(true);
    }
  }

  private applyWorldDeltaToBone(bone: THREE.Object3D, worldDelta: THREE.Quaternion, weight: number): void {
    const worldQ = this.qDelta.copy(worldDelta);
    bone.getWorldQuaternion(this.qTargetLocal);
    this.qTargetLocal.premultiply(worldQ);
    if (bone.parent) {
      bone.parent.getWorldQuaternion(this.qParent);
      this.qTargetLocal.premultiply(this.qParent.invert());
    }
    if (weight >= 0.999) {
      bone.quaternion.copy(this.qTargetLocal).normalize();
    } else {
      bone.quaternion.slerp(this.qTargetLocal.normalize(), weight);
    }
  }
}

import * as THREE from 'three';

export type StaircaseState =
  | 'NONE'
  | 'STAIR_IDLE'
  | 'STAIR_ASCEND_WALK'
  | 'STAIR_ASCEND_RUN'
  | 'STAIR_DESCEND_WALK'
  | 'STAIR_DESCEND_RUN';

export interface StairFlightSpec {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  yLow: number;
  yHigh: number;
  steps: number;
  /** +1 if steps ascend toward +X, -1 if steps ascend toward -X */
  upDirX: 1 | -1;
}

function buildCampusStairFlights(): StairFlightSpec[] {
  const flights: StairFlightSpec[] = [];

  // 1. Central Library NW Dog-Leg Staircase (G -> 1F -> 2F -> Rooftop 12.05m, shifted -12.0m for Option C)
  const libHalfRise = 1.9;
  for (let level = 0; level < 3; level++) {
    const y0 = 0.65 + level * 3.8;
    const midY = y0 + libHalfRise;
    flights.push({
      id: `lib_L${level}_A`,
      minX: -39.0,
      maxX: -35.0,
      minZ: -30.94,
      maxZ: -29.18,
      yLow: y0,
      yHigh: midY,
      steps: 12,
      upDirX: -1,
    });
    flights.push({
      id: `lib_L${level}_B`,
      minX: -39.0,
      maxX: -35.0,
      minZ: -32.94,
      maxZ: -31.18,
      yLow: midY,
      yHigh: midY + libHalfRise,
      steps: 12,
      upDirX: 1,
    });
  }

  // Central Library Symmetrical Granite Entrance Approach Steps
  flights.push({
    id: 'lib_front_N',
    minX: -1.6,
    maxX: 0.8,
    minZ: -28.0,
    maxZ: -24.6,
    yLow: 0.03,
    yHigh: 0.65,
    steps: 5,
    upDirX: -1,
  });
  flights.push({
    id: 'lib_front_S',
    minX: -1.6,
    maxX: 0.8,
    minZ: -21.4,
    maxZ: -18.0,
    yLow: 0.03,
    yHigh: 0.65,
    steps: 5,
    upDirX: -1,
  });

  // 2. Relocated G+2 Main Block Active Phase A Stair Flights
  // East Portico Granite Entrance Steps (North half of Z=-68.0 portico: X=7.65..8.35, Z=-73.0..-69.2)
  flights.push({
    id: 'main_portico_entry',
    minX: 7.65,
    maxX: 8.35,
    minZ: -73.0,
    maxZ: -69.2,
    yLow: 0.02,
    yHigh: 0.6,
    steps: 4,
    upDirX: -1,
  });

  // Provisional Narrow Secondary Staircase (X=-24.4..-18.4, Z=-75.0..-72.4)
  flights.push({
    id: 'main_narrow_stair',
    minX: -24.4,
    maxX: -18.4,
    minZ: -75.0,
    maxZ: -72.4,
    yLow: 0.6,
    yHigh: 2.5,
    steps: 14,
    upDirX: 1,
  });

  // 3. CSE Block Cellar 21-Riser Descending Staircase (~17.14cm risers, total -3.60m depth)
  flights.push({
    id: 'cse_cellar_upper',
    minX: 118.3,
    maxX: 121.8,
    minZ: -30.55,
    maxZ: -26.95,
    yLow: -(10 / 21) * 3.6,
    yHigh: 0.0,
    steps: 10,
    upDirX: -1,
  });
  flights.push({
    id: 'cse_cellar_lower',
    minX: 123.15,
    maxX: 127.0,
    minZ: -30.55,
    maxZ: -26.95,
    yLow: -3.6,
    yHigh: -(10 / 21) * 3.6,
    steps: 11,
    upDirX: -1,
  });

  return flights;
}

export const CAMPUS_STAIR_FLIGHTS: ReadonlyArray<StairFlightSpec> = buildCampusStairFlights();

export function findActiveStairFlight(
  x: number,
  footY: number,
  z: number
): StairFlightSpec | null {
  let best: StairFlightSpec | null = null;
  let bestDist = Infinity;

  for (let i = 0; i < CAMPUS_STAIR_FLIGHTS.length; i++) {
    const f = CAMPUS_STAIR_FLIGHTS[i];
    if (
      x < f.minX - 0.14 ||
      x > f.maxX + 0.14 ||
      z < f.minZ - 0.05 ||
      z > f.maxZ + 0.05
    ) {
      continue;
    }

    const rampY = sampleRampHeight(f, x);
    const dy = Math.abs(footY - rampY);
    if (dy <= 0.28 && dy < bestDist) {
      bestDist = dy;
      best = f;
    }
  }
  return best;
}

export function sampleRampHeight(f: StairFlightSpec, x: number): number {
  const span = f.maxX - f.minX;
  const rawT = f.upDirX < 0 ? (f.maxX - x) / span : (x - f.minX) / span;
  const t = Math.max(0, Math.min(1, rawT));
  return f.yLow + t * (f.yHigh - f.yLow);
}

/**
 * Samples the exact visible stair tread top surface height at world X, clamped smoothly
 * across the entry/exit boundaries.
 */
export function sampleVisibleTreadHeight(f: StairFlightSpec, x: number): number {
  const span = f.maxX - f.minX;
  const rawT = f.upDirX < 0 ? (f.maxX - x) / span : (x - f.minX) / span;
  if (rawT <= 0) return f.yLow;
  if (rawT >= 1) return f.yHigh;

  const stepIdx = Math.min(f.steps - 1, Math.floor(rawT * f.steps));
  return f.yLow + ((stepIdx + 1) / f.steps) * (f.yHigh - f.yLow);
}

function findBone(root: THREE.Object3D, sanitized: string): THREE.Object3D | undefined {
  return (
    root.getObjectByName(sanitized) ||
    root.getObjectByName(sanitized.replace('mixamorig', 'mixamorig:'))
  );
}

interface LegRigRefs {
  upLeg: THREE.Object3D;
  leg: THREE.Object3D;
  foot: THREE.Object3D;
  toe: THREE.Object3D;
  thighLen: number;
  shinLen: number;
  ankleToSole: number;
}

/**
 * Real-time Analytical Two-Bone Leg IK + Pelvis Compression for natural human staircase climbing
 * and descending on Remy and Aarav without altering flat-ground locomotion.
 */
export class StaircaseFootIK {
  private hips: THREE.Object3D | null = null;
  private spine: THREE.Object3D | null = null;
  private spine1: THREE.Object3D | null = null;
  private leftLeg: LegRigRefs | null = null;
  private rightLeg: LegRigRefs | null = null;

  private ikWeight = 0;
  private smoothedPelvisOffsetY = 0;
  private smoothedTorsoPitch = 0;
  private restHipsY = 0;
  private hasRestHips = false;

  // Scratch vectors & quaternions (zero per-frame heap allocations)
  private readonly tmpV0 = new THREE.Vector3();
  private readonly tmpV1 = new THREE.Vector3();
  private readonly tmpV2 = new THREE.Vector3();
  private readonly tmpH = new THREE.Vector3();
  private readonly tmpK = new THREE.Vector3();
  private readonly tmpT = new THREE.Vector3();
  private readonly tmpFwd = new THREE.Vector3();
  private readonly tmpPole = new THREE.Vector3();
  private readonly tmpSide = new THREE.Vector3();
  private readonly tmpBendDir = new THREE.Vector3();
  private readonly tmpDir = new THREE.Vector3();
  private readonly tmpCurDir = new THREE.Vector3();
  private readonly tmpDeltaQ = new THREE.Quaternion();
  private readonly tmpParentQ = new THREE.Quaternion();
  private readonly tmpWorldQ = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpOffsetQ = new THREE.Quaternion();

  public bindCharacter(model: THREE.Object3D, soleYWorld: number): void {
    this.hips = findBone(model, 'mixamorigHips') || null;
    this.spine = findBone(model, 'mixamorigSpine') || null;
    this.spine1 = findBone(model, 'mixamorigSpine1') || null;
    this.hasRestHips = false;
    this.smoothedPelvisOffsetY = 0;
    this.smoothedTorsoPitch = 0;
    this.ikWeight = 0;

    model.updateMatrixWorld(true);
    if (this.hips) {
      this.restHipsY = this.hips.position.y;
      this.hasRestHips = true;
    }

    this.leftLeg = this.measureLeg(model, 'Left', soleYWorld);
    this.rightLeg = this.measureLeg(model, 'Right', soleYWorld);
  }

  private measureLeg(model: THREE.Object3D, side: 'Left' | 'Right', soleYWorld: number): LegRigRefs | null {
    const upLeg = findBone(model, `mixamorig${side}UpLeg`);
    const leg = findBone(model, `mixamorig${side}Leg`);
    const foot = findBone(model, `mixamorig${side}Foot`);
    const toe = findBone(model, `mixamorig${side}ToeBase`) || foot;
    if (!upLeg || !leg || !foot || !toe) return null;

    const pHip = new THREE.Vector3();
    const pKnee = new THREE.Vector3();
    const pAnkle = new THREE.Vector3();
    const pToe = new THREE.Vector3();
    upLeg.getWorldPosition(pHip);
    leg.getWorldPosition(pKnee);
    foot.getWorldPosition(pAnkle);
    toe.getWorldPosition(pToe);

    const thighLen = Math.max(0.25, pHip.distanceTo(pKnee));
    const shinLen = Math.max(0.25, pKnee.distanceTo(pAnkle));
    const ankleToSole = THREE.MathUtils.clamp(pAnkle.y - soleYWorld, 0.05, 0.14);

    return { upLeg, leg, foot, toe, thighLen, shinLen, ankleToSole };
  }

  /**
   * Applies natural stair pelvis compression, uphill/downhill torso lean, and two-bone leg IK
   * placing each foot cleanly on its individual visible stair tread.
   */
  public apply(
    dt: number,
    model: THREE.Object3D,
    playerRoot: THREE.Object3D,
    capsuleBottomY: number,
    flight: StairFlightSpec | null,
    stairState: StaircaseState,
    isGrounded: boolean
  ): void {
    if (!this.hips || !this.leftLeg || !this.rightLeg) return;

    const activeOnStairs = flight !== null && isGrounded && stairState !== 'NONE';
    const targetWeight = activeOnStairs ? 1.0 : 0.0;
    const wRate = activeOnStairs ? 14.0 : 12.0;
    this.ikWeight = THREE.MathUtils.lerp(this.ikWeight, targetWeight, Math.min(1.0, wRate * dt));

    // Smooth torso pitch tilt (slight forward lean ascending, slight brace descending)
    let desiredPitch = 0;
    if (activeOnStairs) {
      if (stairState === 'STAIR_ASCEND_RUN') desiredPitch = 0.16;
      else if (stairState === 'STAIR_ASCEND_WALK') desiredPitch = 0.10;
      else if (stairState === 'STAIR_DESCEND_RUN') desiredPitch = -0.07;
      else if (stairState === 'STAIR_DESCEND_WALK') desiredPitch = -0.04;
      else desiredPitch = 0.02;
    }
    this.smoothedTorsoPitch = THREE.MathUtils.lerp(
      this.smoothedTorsoPitch,
      desiredPitch,
      Math.min(1.0, 9.0 * dt)
    );

    if (this.ikWeight <= 0.004 || !flight) {
      this.smoothedPelvisOffsetY = THREE.MathUtils.lerp(
        this.smoothedPelvisOffsetY,
        0,
        Math.min(1.0, 12.0 * dt)
      );
      return;
    }

    playerRoot.updateMatrixWorld(true);

    // 1. Subtle uphill/downhill spine lean applied cleanly atop base animation
    if (this.spine && Math.abs(this.smoothedTorsoPitch) > 0.002) {
      this.tmpEuler.set(this.smoothedTorsoPitch * 0.65 * this.ikWeight, 0, 0);
      this.tmpOffsetQ.setFromEuler(this.tmpEuler);
      this.spine.quaternion.multiply(this.tmpOffsetQ);
    }
    if (this.spine1 && Math.abs(this.smoothedTorsoPitch) > 0.002) {
      this.tmpEuler.set(this.smoothedTorsoPitch * 0.45 * this.ikWeight, 0, 0);
      this.tmpOffsetQ.setFromEuler(this.tmpEuler);
      this.spine1.quaternion.multiply(this.tmpOffsetQ);
    }

    model.updateMatrixWorld(true);

    // 2. Measure current animated ankle & toe world positions relative to capsule bottom
    this.leftLeg.foot.getWorldPosition(this.tmpV0);
    this.rightLeg.foot.getWorldPosition(this.tmpV1);

    const lClearance = Math.max(0, this.tmpV0.y - this.leftLeg.ankleToSole - capsuleBottomY);
    const rClearance = Math.max(0, this.tmpV1.y - this.rightLeg.ankleToSole - capsuleBottomY);

    // Sample visible individual stair tread height directly beneath each foot
    const lTreadY = sampleVisibleTreadHeight(flight, this.tmpV0.x);
    const rTreadY = sampleVisibleTreadHeight(flight, this.tmpV1.x);

    // Extra swing clearance lift over step riser when a foot is actively swinging between steps
    const lSwingFactor = THREE.MathUtils.smoothstep(lClearance, 0.02, 0.09);
    const rSwingFactor = THREE.MathUtils.smoothstep(rClearance, 0.02, 0.09);

    const stepRise = (flight.yHigh - flight.yLow) / flight.steps;
    const lDesiredSoleY = lTreadY + lSwingFactor * (stepRise * 0.85 + 0.06);
    const rDesiredSoleY = rTreadY + rSwingFactor * (stepRise * 0.85 + 0.06);

    const lDesiredAnkleY = lDesiredSoleY + this.leftLeg.ankleToSole;
    const rDesiredAnkleY = rDesiredSoleY + this.rightLeg.ankleToSole;

    // 3. Lower pelvis vertically so the lower foot reaches its tread comfortably without leg stretching
    const lDelta = lDesiredAnkleY - this.tmpV0.y;
    const rDelta = rDesiredAnkleY - this.tmpV1.y;
    const neededPelvisShift = THREE.MathUtils.clamp(Math.min(lDelta, rDelta) - 0.015, -0.22, 0.04);
    this.smoothedPelvisOffsetY = THREE.MathUtils.lerp(
      this.smoothedPelvisOffsetY,
      neededPelvisShift,
      Math.min(1.0, 15.0 * dt)
    );

    if (this.hasRestHips && this.hips.parent) {
      // Shift hips in world Y and transform accurately into hips.parent local coordinates
      this.hips.getWorldPosition(this.tmpV2);
      this.tmpV2.y += this.smoothedPelvisOffsetY * this.ikWeight;
      this.hips.parent.worldToLocal(this.tmpV2);
      this.hips.position.copy(this.tmpV2);
      model.updateMatrixWorld(true);
    }

    // 4. Solve analytical Two-Bone IK for both Left and Right legs toward exact tread targets
    // Forward knee pole direction from character yaw
    const yaw = playerRoot.rotation.y;
    this.tmpFwd.set(Math.sin(yaw), 0, Math.cos(yaw)).normalize();

    this.solveLegIK(this.leftLeg, lDesiredAnkleY, this.tmpFwd, this.ikWeight);
    this.solveLegIK(this.rightLeg, rDesiredAnkleY, this.tmpFwd, this.ikWeight);

    model.updateMatrixWorld(true);
  }

  private solveLegIK(
    leg: LegRigRefs,
    desiredAnkleWorldY: number,
    charForward: THREE.Vector3,
    weight: number
  ): void {
    leg.upLeg.getWorldPosition(this.tmpH);
    leg.leg.getWorldPosition(this.tmpK);
    leg.foot.getWorldPosition(this.tmpT);

    // Target ankle keeps horizontal foot position from animation while snapping vertically to tread
    const curY = this.tmpT.y;
    this.tmpT.y = THREE.MathUtils.lerp(curY, desiredAnkleWorldY, weight);

    // Blend thigh -> ankle distance safely inside [0.35*(L1+L2), 0.985*(L1+L2)]
    this.tmpDir.subVectors(this.tmpT, this.tmpH);
    const L1 = leg.thighLen;
    const L2 = leg.shinLen;
    const rawDist = this.tmpDir.length();
    const minDist = (L1 + L2) * 0.35;
    const maxDist = (L1 + L2) * 0.985;
    const dist = THREE.MathUtils.clamp(rawDist, minDist, maxDist);
    if (rawDist < 1e-4) return;
    this.tmpDir.divideScalar(rawDist);

    // Compute bend normal orthogonal to (H -> T) using character forward pole vector
    this.tmpPole.copy(charForward);
    this.tmpSide.crossVectors(this.tmpDir, this.tmpPole);
    if (this.tmpSide.lengthSq() < 1e-5) {
      this.tmpSide.set(1, 0, 0);
    } else {
      this.tmpSide.normalize();
    }
    this.tmpBendDir.crossVectors(this.tmpSide, this.tmpDir).normalize();
    if (this.tmpBendDir.dot(charForward) < 0) {
      this.tmpBendDir.negate();
    }

    // Law of cosines for exact knee angle & world knee point K_target
    const cosA = THREE.MathUtils.clamp(
      (L1 * L1 + dist * dist - L2 * L2) / (2 * L1 * dist),
      -0.995,
      0.995
    );
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));

    // K_target = H + dir * (L1 * cosA) + bendDir * (L1 * sinA)
    const kx = this.tmpH.x + this.tmpDir.x * (L1 * cosA) + this.tmpBendDir.x * (L1 * sinA);
    const ky = this.tmpH.y + this.tmpDir.y * (L1 * cosA) + this.tmpBendDir.y * (L1 * sinA);
    const kz = this.tmpH.z + this.tmpDir.z * (L1 * cosA) + this.tmpBendDir.z * (L1 * sinA);

    // Aim UpLeg from H toward K_target
    this.tmpCurDir.subVectors(this.tmpK, this.tmpH).normalize();
    this.tmpV0.set(kx - this.tmpH.x, ky - this.tmpH.y, kz - this.tmpH.z).normalize();
    this.aimBone(leg.upLeg, this.tmpCurDir, this.tmpV0, weight);
    leg.upLeg.updateMatrixWorld(true);

    // Recompute updated Knee -> Ankle vector and aim Shin toward Target Ankle
    leg.leg.getWorldPosition(this.tmpK);
    leg.foot.getWorldPosition(this.tmpV1);
    this.tmpCurDir.subVectors(this.tmpV1, this.tmpK).normalize();
    this.tmpV0.subVectors(this.tmpT, this.tmpK).normalize();
    this.aimBone(leg.leg, this.tmpCurDir, this.tmpV0, weight);
    leg.leg.updateMatrixWorld(true);
  }

  private aimBone(
    bone: THREE.Object3D,
    fromWorldDir: THREE.Vector3,
    toWorldDir: THREE.Vector3,
    weight: number
  ): void {
    const dot = THREE.MathUtils.clamp(fromWorldDir.dot(toWorldDir), -1, 1);
    if (dot > 0.99995) return;

    this.tmpDeltaQ.setFromUnitVectors(fromWorldDir, toWorldDir);
    if (weight < 0.999) {
      this.tmpDeltaQ.slerp(new THREE.Quaternion(), 1 - weight);
    }

    bone.getWorldQuaternion(this.tmpWorldQ);
    this.tmpWorldQ.premultiply(this.tmpDeltaQ);

    if (bone.parent) {
      bone.parent.getWorldQuaternion(this.tmpParentQ);
      bone.quaternion.multiplyQuaternions(this.tmpParentQ.invert(), this.tmpWorldQ).normalize();
    } else {
      bone.quaternion.copy(this.tmpWorldQ).normalize();
    }
  }
}

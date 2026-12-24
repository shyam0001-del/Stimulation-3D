import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PhysicsWorld } from './PhysicsWorld';
import { MainBlockBuildContext, WallOpening } from './MainBlockBuilder';

const SLAB_THICK = 0.28;
const FLOOR_HEIGHT = 3.8; // 0.28m slab + 3.52m clear ceiling headroom
const PLINTH_Y = 0.65; // Matches 5 dark granite approach steps + central red ramp
const FLOOR_COUNT = 3; // G, 1F, 2F
const ROOF_Y = PLINTH_Y + FLOOR_COUNT * FLOOR_HEIGHT; // 12.05m rooftop terrace

const LIB_SHIFT_X = -12.0;

// Library main building bounds translated -12.0m (-X) for Option C spacious entrance garden
const LIB_MIN_X = -31.8 + LIB_SHIFT_X; // -43.8
const LIB_MAX_X = 9.0 + LIB_SHIFT_X;   // -3.0
const LIB_MIN_Z = -33.4;
const LIB_MAX_Z = -12.0;
const LIB_CENTER_Z = -23.0; // Central entrance portal & dome aligned to campus crosswalk axis

// Central recessed entrance bay bounds (z = -28.0 to -18.0)
const BAY_MIN_Z = -28.0;
const BAY_MAX_Z = -18.0;
const RECESS_FACADE_X = 7.2 + LIB_SHIFT_X; // -4.8
const UPPER_ATRIUM_X = 8.6 + LIB_SHIFT_X;  // -3.4
const VERANDA_EAST_X = 10.4 + LIB_SHIFT_X; // -1.6
const STEPS_EAST_X = 12.8 + LIB_SHIFT_X;   // +0.8

export const LIBRARY_LAYOUT_BOUNDS = {
  shiftX: LIB_SHIFT_X,
  minX: LIB_MIN_X,
  maxX: LIB_MAX_X,
  minZ: LIB_MIN_Z,
  maxZ: LIB_MAX_Z,
  centerZ: LIB_CENTER_Z,
  bayMinZ: BAY_MIN_Z,
  bayMaxZ: BAY_MAX_Z,
  stepsBottomX: STEPS_EAST_X,
} as const;

// NW Dog-Leg Staircase Core (G -> 1F -> 2F -> Rooftop)
const SHAFT_WEST_X = -29.0 + LIB_SHIFT_X;
const RAMP_WEST_X = -27.0 + LIB_SHIFT_X;
const RAMP_EAST_X = -23.0 + LIB_SHIFT_X;
const SHAFT_EAST_X = -21.0 + LIB_SHIFT_X;
const SHAFT_MIN_Z = -33.06;
const SHAFT_MAX_Z = -29.06;
const LANE_A_Z = -30.06; // Near-hallway flight (East -> West up +1.90m)
const LANE_B_Z = -32.06; // Outer flight (West -> East up +1.90m)

// Central Rooftop Ribbed Dome (approx center behind canopy silhouette)
const DOME_CENTER_X = -9.5 + LIB_SHIFT_X;
const DOME_CENTER_Z = -23.0;
const DOME_RADIUS = 4.85;

/**
 * Reconstructs the authentic G+2 CVR Central Library from reference photographs
 * with three furnished walkable floors, curved canopy, beige-grey ribbed dome,
 * central accessible ramp, symmetrical dark stone steps, and unobstructed rooftop views.
 */
export function buildWalkableCentralLibrary(ctx: MainBlockBuildContext): {
  interiorGroup: THREE.Group;
} {
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'CentralLibraryInteriorCulled';
  ctx.group.add(interiorGroup);

  const interiorBatches = new Map<
    string,
    { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
  >();
  const batchObj = new THREE.Object3D();

  // --- Procedural Authentic Library PBR Materials ---
  const plasterTex = createWeatheredPlasterTextures();
  const paverTex = createInterlockingPaverTextures();
  const mosaicTex = createOliveMosaicTextures();
  const meshTex = createProtectiveWireMeshTexture();
  const librarySignTex = createAuthenticLibrarySignTexture();
  const visionTex = createPlaqueBoardTexture('VISION');
  const missionTex = createPlaqueBoardTexture('MISSION');
  const boardTex = createNoticeBoardTexture();
  ctx.disposables.push(
    plasterTex.map,
    plasterTex.roughnessMap,
    paverTex.map,
    paverTex.roughnessMap,
    paverTex.bumpMap,
    mosaicTex.map,
    mosaicTex.bumpMap,
    meshTex,
    librarySignTex,
    visionTex,
    missionTex,
    boardTex
  );

  const offWhiteWallMat = new THREE.MeshStandardMaterial({
    color: 0xe6e5de,
    map: plasterTex.map,
    roughnessMap: plasterTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.0,
  });
  const oliveWallMat = new THREE.MeshStandardMaterial({
    color: 0x4f6d3c,
    roughnessMap: plasterTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.0,
  });
  const oliveMosaicMat = new THREE.MeshStandardMaterial({
    color: 0x52634c,
    map: mosaicTex.map,
    bumpMap: mosaicTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.72,
    metalness: 0.04,
  });
  const redBrownMullionMat = new THREE.MeshStandardMaterial({
    color: 0x5c3329,
    roughness: 0.42,
    metalness: 0.35,
  });
  const lightFrameMat = new THREE.MeshStandardMaterial({
    color: 0xd0cec5,
    roughness: 0.48,
    metalness: 0.25,
  });
  const libraryGlassMat = new THREE.MeshStandardMaterial({
    color: 0x587f9a,
    roughness: 0.1,
    metalness: 0.55,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const protectiveMeshMat = new THREE.MeshStandardMaterial({
    map: meshTex,
    transparent: true,
    alphaTest: 0.2,
    roughness: 0.45,
    metalness: 0.5,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const canopyMetalMat = new THREE.MeshStandardMaterial({
    color: 0x22262b,
    roughness: 0.38,
    metalness: 0.78,
  });
  const canopyPolyMat = new THREE.MeshStandardMaterial({
    color: 0xe6d6b8,
    roughness: 0.28,
    metalness: 0.05,
    transparent: true,
    opacity: 0.52,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const domeCladdingMat = new THREE.MeshStandardMaterial({
    color: 0xa9a094,
    roughnessMap: plasterTex.roughnessMap,
    roughness: 0.64,
    metalness: 0.18,
  });
  const domeRibMat = new THREE.MeshStandardMaterial({
    color: 0x706962,
    roughness: 0.48,
    metalness: 0.45,
  });
  const darkStoneStepMat = new THREE.MeshStandardMaterial({
    color: 0x2d3136,
    roughness: 0.68,
    metalness: 0.05,
  });
  const dustyPinkRampMat = new THREE.MeshStandardMaterial({
    color: 0xc28a82,
    roughness: 0.78,
    metalness: 0.02,
  });
  const stainlessSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e7ec,
    roughness: 0.16,
    metalness: 0.92,
  });
  const interlockingPaverMat = new THREE.MeshStandardMaterial({
    map: paverTex.map,
    roughnessMap: paverTex.roughnessMap,
    bumpMap: paverTex.bumpMap,
    bumpScale: 0.035,
    roughness: 0.84,
    metalness: 0.0,
  });
  const curbstripeMat = new THREE.MeshStandardMaterial({
    color: 0xf4c41c,
    roughness: 0.75,
  });
  const curbBlackMat = new THREE.MeshStandardMaterial({
    color: 0x1d2025,
    roughness: 0.82,
  });
  const interiorTileMat = new THREE.MeshStandardMaterial({
    color: 0xd6d1c6,
    roughness: 0.72,
    metalness: 0.03,
  });
  const woodFurnitureMat = new THREE.MeshStandardMaterial({
    color: 0x875c38,
    roughness: 0.62,
    metalness: 0.04,
  });
  const shelfSteelMat = new THREE.MeshStandardMaterial({
    color: 0x454d58,
    roughness: 0.44,
    metalness: 0.65,
  });
  const ceilingStripMat = new THREE.MeshStandardMaterial({
    color: 0xfff5df,
    emissive: new THREE.Color(0xffe5b5),
    emissiveIntensity: 0.0,
    roughness: 0.42,
  });

  ctx.disposables.push(
    offWhiteWallMat,
    oliveWallMat,
    oliveMosaicMat,
    redBrownMullionMat,
    lightFrameMat,
    libraryGlassMat,
    protectiveMeshMat,
    canopyMetalMat,
    canopyPolyMat,
    domeCladdingMat,
    domeRibMat,
    darkStoneStepMat,
    dustyPinkRampMat,
    stainlessSteelMat,
    interlockingPaverMat,
    curbstripeMat,
    curbBlackMat,
    interiorTileMat,
    woodFurnitureMat,
    shelfSteelMat,
    ceilingStripMat
  );
  ctx.signEmissiveMats.push({ mat: ceilingStripMat, scale: 0.9 });

  const addShellBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    hasCollision = true,
    rotZ = 0,
    castShadow?: boolean
  ): void => {
    const geo = new THREE.BoxGeometry(w, h, d);
    batchObj.position.set(x, y, z);
    batchObj.rotation.set(0, 0, rotZ);
    batchObj.scale.set(1, 1, 1);
    batchObj.updateMatrix();
    const shouldCast = castShadow ?? (mat !== libraryGlassMat && mat !== protectiveMeshMat && h > 0.2);
    ctx.enqueueStatic(geo, mat, shouldCast, true, batchObj.matrix);
    if (hasCollision) {
      if (Math.abs(rotZ) > 0.0001) {
        createZRotatedStaticBox(ctx.physics, x, y, z, w, h, d, rotZ);
      } else {
        ctx.physics.createStaticBox(x, y, z, w, h, d);
      }
    }
  };

  const addInteriorBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    hasCollision = true
  ): void => {
    const geo = new THREE.BoxGeometry(w, h, d);
    batchObj.position.set(x, y, z);
    batchObj.rotation.set(0, 0, 0);
    batchObj.scale.set(1, 1, 1);
    batchObj.updateMatrix();
    geo.applyMatrix4(batchObj.matrix);

    const key = `${mat.uuid}_0_1`;
    let bucket = interiorBatches.get(key);
    if (!bucket) {
      bucket = { mat, castShadow: false, receiveShadow: true, geos: [] };
      interiorBatches.set(key, bucket);
    }
    bucket.geos.push(geo);
    if (hasCollision) {
      ctx.physics.createStaticBox(x, y, z, w, h, d);
    }
  };

  const addRectBounds = (
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    minZ: number,
    maxZ: number,
    mat: THREE.Material,
    hasCollision = true,
    toInterior = false,
    castShadow?: boolean
  ): void => {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    const cz = (minZ + maxZ) * 0.5;
    if (toInterior) {
      addInteriorBox(cx, cy, cz, w, h, d, mat, hasCollision);
    } else {
      addShellBox(cx, cy, cz, w, h, d, mat, hasCollision, 0, castShadow);
    }
  };

  const addWallWithOpenings = (
    axis: 'X' | 'Z',
    fixedCoord: number,
    spanStart: number,
    spanEnd: number,
    yBase: number,
    wallHeight: number,
    thick: number,
    mat: THREE.Material,
    openings: WallOpening[],
    mullionMat: THREE.Material = lightFrameMat,
    horizontalBars = 0,
    withProtectiveMesh = false
  ): void => {
    const sorted = [...openings].sort((a, b) => a.from - b.from);
    const halfT = thick * 0.5;
    let cursor = spanStart;

    const emitPiece = (
      s0: number,
      s1: number,
      y0: number,
      y1: number,
      pieceMat: THREE.Material,
      collidable: boolean,
      customHalfT = halfT,
      cast?: boolean
    ) => {
      if (axis === 'X') {
        addRectBounds(s0, s1, y0, y1, fixedCoord - customHalfT, fixedCoord + customHalfT, pieceMat, collidable, false, cast);
      } else {
        addRectBounds(fixedCoord - customHalfT, fixedCoord + customHalfT, y0, y1, s0, s1, pieceMat, collidable, false, cast);
      }
    };

    for (const op of sorted) {
      const a = Math.max(spanStart, op.from);
      const b = Math.min(spanEnd, op.to);
      if (a > cursor + 0.02) {
        emitPiece(cursor, a, yBase, yBase + wallHeight, mat, true);
      }
      if (b > a + 0.05) {
        const yOpenBottom = yBase + Math.max(0, op.bottomRelY);
        const yOpenTop = yBase + Math.min(wallHeight, op.topRelY);
        if (yOpenBottom > yBase + 0.02) emitPiece(a, b, yBase, yOpenBottom, mat, true);
        if (yOpenTop < yBase + wallHeight - 0.02) emitPiece(a, b, yOpenTop, yBase + wallHeight, mat, true);

        if (op.kind === 'window') {
          const panes = op.panes ?? Math.max(2, Math.round((b - a) / 1.4));
          const frameHalf = halfT * 0.72;
          const openSet = !withProtectiveMesh && op.openPanes && op.openPanes.length > 0 ? new Set(op.openPanes) : null;
          const hasOpen = openSet !== null;
          emitPiece(a, b, yOpenBottom, yOpenBottom + 0.08, mullionMat, hasOpen, frameHalf, false);
          emitPiece(a, b, yOpenTop - 0.08, yOpenTop, mullionMat, hasOpen, frameHalf, false);
          for (let p = 0; p <= panes; p++) {
            const mp = a + ((b - a) * p) / panes;
            const touchesOpen = !!(openSet && (openSet.has(p) || openSet.has(p - 1)));
            emitPiece(mp - 0.04, mp + 0.04, yOpenBottom, yOpenTop, mullionMat, touchesOpen, frameHalf, false);
          }
          if (!openSet) {
            for (let h = 1; h <= horizontalBars; h++) {
              const hy = yOpenBottom + ((yOpenTop - yOpenBottom) * h) / (horizontalBars + 1);
              emitPiece(a, b, hy - 0.035, hy + 0.035, mullionMat, false, frameHalf, false);
            }
            emitPiece(a + 0.04, b - 0.04, yOpenBottom + 0.04, yOpenTop - 0.04, libraryGlassMat, true, 0.05, false);
            if (withProtectiveMesh) {
              emitPiece(a + 0.04, b - 0.04, yOpenBottom + 0.04, yOpenTop - 0.04, protectiveMeshMat, false, 0.015, false);
            }
          } else {
            for (let p = 0; p < panes; p++) {
              const p0 = a + ((b - a) * p) / panes;
              const p1 = a + ((b - a) * (p + 1)) / panes;
              if (openSet.has(p)) {
                const sashW = Math.min(0.28, (p1 - p0) * 0.18);
                emitPiece(p1 - sashW - 0.04, p1 - 0.04, yOpenBottom + 0.06, yOpenTop - 0.06, libraryGlassMat, true, 0.04, false);
                emitPiece(p1 - sashW - 0.06, p1 - sashW - 0.02, yOpenBottom + 0.06, yOpenTop - 0.06, mullionMat, true, frameHalf * 0.6, false);
              } else {
                for (let h = 1; h <= horizontalBars; h++) {
                  const hy = yOpenBottom + ((yOpenTop - yOpenBottom) * h) / (horizontalBars + 1);
                  emitPiece(p0 + 0.04, p1 - 0.04, hy - 0.035, hy + 0.035, mullionMat, false, frameHalf, false);
                }
                emitPiece(p0 + 0.04, p1 - 0.04, yOpenBottom + 0.04, yOpenTop - 0.04, libraryGlassMat, true, 0.05, false);
              }
            }
          }
        } else {
          // Framed open architectural doorway
          const frameHalf = halfT + 0.025;
          emitPiece(a, a + 0.07, yOpenBottom, yOpenTop, mullionMat, false, frameHalf, false);
          emitPiece(b - 0.07, b, yOpenBottom, yOpenTop, mullionMat, false, frameHalf, false);
          emitPiece(a, b, yOpenTop - 0.08, yOpenTop, mullionMat, false, frameHalf, false);
        }
      }
      cursor = Math.max(cursor, b);
    }
    if (spanEnd > cursor + 0.02) {
      emitPiece(cursor, spanEnd, yBase, yBase + wallHeight, mat, true);
    }
  };

  // =========================================================================
  // 1. ENTRANCE VERANDA, DUSTY-PINK ACCESSIBLE RAMP & GRANITE STEPS
  //    (Spacious 21.8m frontage gardens & passages handled by LibraryFrontageBuilder)
  // =========================================================================
  // Foundation skirt under plinth
  addRectBounds(LIB_MIN_X, RECESS_FACADE_X, 0.0, PLINTH_Y - SLAB_THICK, LIB_MIN_Z, LIB_MAX_Z, offWhiteWallMat, false);
  addRectBounds(RECESS_FACADE_X, LIB_MAX_X, 0.0, PLINTH_Y - SLAB_THICK, LIB_MIN_Z, BAY_MIN_Z, oliveWallMat, false);
  addRectBounds(RECESS_FACADE_X, LIB_MAX_X, 0.0, PLINTH_Y - SLAB_THICK, BAY_MAX_Z, LIB_MAX_Z, oliveWallMat, false);

  // Entrance apron immediately meeting bottom of stairs & ramp (x = STEPS_EAST_X .. STEPS_EAST_X + 3.0)
  const paverMainGeo = new THREE.BoxGeometry(3.2, 0.046, 10.2);
  batchObj.position.set(STEPS_EAST_X + 1.5, 0.023, LIB_CENTER_Z);
  batchObj.rotation.set(0, 0, 0);
  batchObj.updateMatrix();
  ctx.enqueueStatic(paverMainGeo, interlockingPaverMat, false, true, batchObj.matrix);

  // Sheltered Veranda / Entrance Porch Landing (x = RECESS_FACADE_X..VERANDA_EAST_X, z = -28.0..-18.0, top y = 0.65m)
  addRectBounds(RECESS_FACADE_X, VERANDA_EAST_X, 0.0, PLINTH_Y, BAY_MIN_Z, BAY_MAX_Z, interiorTileMat, true);

  // Central Dusty-Pink Accessible Ramp (z = -24.4..-21.6, rises East x=STEPS_EAST_X y=0.03 -> West x=VERANDA_EAST_X y=0.65)
  const rampRun = 2.4;
  const rampRise = 0.62;
  const frontRampPitch = Math.atan2(rampRise, rampRun);
  const frontRampLen = Math.hypot(rampRun, rampRise) + 0.06;
  const rSin = Math.sin(frontRampPitch);
  const rCos = Math.cos(frontRampPitch);
  const rampMidX = (VERANDA_EAST_X + STEPS_EAST_X) * 0.5;
  const addFrontRampBox = (z0: number, z1: number, mat: THREE.Material, hasCol: boolean) => {
    addShellBox(
      rampMidX - 0.1 * rSin,
      0.34 - 0.1 * rCos,
      (z0 + z1) * 0.5,
      frontRampLen,
      0.2,
      z1 - z0,
      mat,
      hasCol,
      -frontRampPitch
    );
  };
  addFrontRampBox(-24.4, -21.6, dustyPinkRampMat, true);
  // Subtle wedge fill under pink ramp
  addRectBounds(VERANDA_EAST_X, STEPS_EAST_X - 0.2, 0.0, 0.25, -24.4, -21.6, darkStoneStepMat, false);

  // Symmetrical Dark Charcoal Granite Staircases on BOTH sides of ramp (z = -28.0..-24.6 & z = -21.4..-18.0)
  const stairZones: [number, number][] = [
    [-28.0, -24.6],
    [-21.4, -18.0],
  ];
  for (const [sz0, sz1] of stairZones) {
    for (let s = 0; s < 5; s++) {
      const stepW = rampRun / 5;
      const sx1 = VERANDA_EAST_X + (s + 1) * stepW;
      const sx0 = VERANDA_EAST_X + s * stepW;
      const yTop = PLINTH_Y - s * (rampRise / 5);
      addRectBounds(sx0, sx1, 0.0, yTop, sz0, sz1, darkStoneStepMat, false);
    }
    // Smooth underlying ramp collider on each stone staircase for snag-free walk/sprint
    createZRotatedStaticBox(
      ctx.physics,
      rampMidX - 0.1 * rSin,
      0.34 - 0.1 * rCos,
      (sz0 + sz1) * 0.5,
      frontRampLen,
      0.2,
      sz1 - sz0,
      -frontRampPitch
    );
  }

  // Polished Stainless-Steel Tubular Handrails (both ramp sides + both stair outer flanks)
  const railZPositions = [-27.95, -24.5, -21.5, -18.05];
  for (const rz of railZPositions) {
    addSlopedHandrail(ctx.enqueueStatic, ctx.disposables, stainlessSteelMat, STEPS_EAST_X, 0.04, VERANDA_EAST_X - 0.05, PLINTH_Y, rz, 0.9);
  }

  // Yellow low bag-rack & cork bulletin board under sheltered veranda South cheek wall (matching Photo 2)
  addShellBox(8.6 + LIB_SHIFT_X, PLINTH_Y + 0.36, -27.55, 2.2, 0.72, 0.45, curbstripeMat, true);
  const noticePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 0.95),
    new THREE.MeshStandardMaterial({ map: boardTex, roughness: 0.7 })
  );
  noticePlane.position.set(8.6 + LIB_SHIFT_X, PLINTH_Y + 1.85, -27.95);
  ctx.group.add(noticePlane);
  ctx.disposables.push(noticePlane.geometry, noticePlane.material as THREE.Material);

  // =========================================================================
  // 2. FLOOR SLABS (G, 1F, 2F, ROOFTOP) WITH STAIR SHAFT CUTOUTS & CORNICES
  // =========================================================================
  for (let level = 0; level <= FLOOR_COUNT; level++) {
    const floorTopY = PLINTH_Y + level * FLOOR_HEIGHT;
    const slabBottomY = floorTopY - SLAB_THICK;
    const isGround = level === 0;
    const isRoof = level === FLOOR_COUNT;
    const mat = isRoof ? ctx.materials.avenueConcrete : interiorTileMat;

    // Ground center entrance recesses at x=7.2 inside BAY_MIN_Z..BAY_MAX_Z, whereas 1F/2F advance to UPPER_ATRIUM_X=8.6 and Roof to LIB_MAX_X=9.0
    const bayEastX = isGround ? RECESS_FACADE_X : isRoof ? LIB_MAX_X : UPPER_ATRIUM_X;

    if (isGround) {
      addRectBounds(LIB_MIN_X, bayEastX, slabBottomY, floorTopY, LIB_MIN_Z, LIB_MAX_Z, mat, true);
      // Ground flanking wing slabs extending to LIB_MAX_X=9.0 north & south of veranda
      addRectBounds(bayEastX, LIB_MAX_X, slabBottomY, floorTopY, LIB_MIN_Z, BAY_MIN_Z, mat, true);
      addRectBounds(bayEastX, LIB_MAX_X, slabBottomY, floorTopY, BAY_MAX_Z, LIB_MAX_Z, mat, true);
    } else {
      // Exact 4 non-overlapping rectangles around NW stair cutout [SHAFT_WEST_X=-29, RAMP_EAST_X=-23] x [SHAFT_MIN_Z=-33.06, SHAFT_MAX_Z=-29.06]
      addRectBounds(LIB_MIN_X, SHAFT_WEST_X, slabBottomY, floorTopY, LIB_MIN_Z, LIB_MAX_Z, mat, true);
      addRectBounds(RAMP_EAST_X, bayEastX, slabBottomY, floorTopY, LIB_MIN_Z, LIB_MAX_Z, mat, true);
      addRectBounds(SHAFT_WEST_X, RAMP_EAST_X, slabBottomY, floorTopY, LIB_MIN_Z, SHAFT_MIN_Z, mat, true);
      addRectBounds(SHAFT_WEST_X, RAMP_EAST_X, slabBottomY, floorTopY, SHAFT_MAX_Z, LIB_MAX_Z, mat, true);

      if (bayEastX < LIB_MAX_X) {
        addRectBounds(bayEastX, LIB_MAX_X, slabBottomY, floorTopY, LIB_MIN_Z, BAY_MIN_Z, mat, true);
        addRectBounds(bayEastX, LIB_MAX_X, slabBottomY, floorTopY, BAY_MAX_Z, LIB_MAX_Z, mat, true);
      }
    }

    // Exterior horizontal architectural brow ledges / cornice bands on flanking wings
    if (level > 0) {
      addRectBounds(LIB_MAX_X - 0.1, LIB_MAX_X + 0.35, slabBottomY, floorTopY + 0.05, LIB_MIN_Z - 0.1, BAY_MIN_Z + 0.05, lightFrameMat, false);
      addRectBounds(LIB_MAX_X - 0.1, LIB_MAX_X + 0.35, slabBottomY, floorTopY + 0.05, BAY_MAX_Z - 0.05, LIB_MAX_Z + 0.1, lightFrameMat, false);
    }
  }

  // Olive-green soffit ceiling above sheltered Ground veranda (x = 7.2..8.72, y = 4.17..4.45)
  addRectBounds(RECESS_FACADE_X, UPPER_ATRIUM_X + 0.12, PLINTH_Y + FLOOR_HEIGHT - SLAB_THICK, PLINTH_Y + FLOOR_HEIGHT, BAY_MIN_Z, BAY_MAX_Z, oliveWallMat, false);

  // =========================================================================
  // 3. PER-FLOOR OUTER WALLS, PHOTO-MATCHED GLAZING, SIGNAGE & STAIR CORE (G..2F)
  // =========================================================================
  for (let level = 0; level < FLOOR_COUNT; level++) {
    const floorTopY = PLINTH_Y + level * FLOOR_HEIGHT;
    const clearH = FLOOR_HEIGHT - SLAB_THICK; // 3.52m
    const wingEastX = LIB_MAX_X - 0.16;

    // --- A. East Facade: North & South Off-White Wings with Olive-Green Ground Cheek Walls ---
    const wingMat = level === 0 ? oliveWallMat : offWhiteWallMat;
    addWallWithOpenings(
      'Z',
      wingEastX,
      LIB_MIN_Z,
      BAY_MIN_Z,
      floorTopY,
      clearH,
      0.32,
      wingMat,
      [{ from: -31.8, to: -28.6, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }],
      lightFrameMat,
      1,
      level === 2
    );
    addWallWithOpenings(
      'Z',
      wingEastX,
      BAY_MAX_Z,
      LIB_MAX_Z,
      floorTopY,
      clearH,
      0.32,
      wingMat,
      [{ from: -17.4, to: -13.8, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }],
      lightFrameMat,
      1,
      level === 2
    );

    // Side Cheek Walls bordering the recessed Central Bay (olive green matching photos!)
    const cheekMat = level === 0 ? oliveWallMat : offWhiteWallMat;
    if (level === 0) {
      addRectBounds(RECESS_FACADE_X, LIB_MAX_X, floorTopY, floorTopY + clearH, BAY_MIN_Z - 0.24, BAY_MIN_Z + 0.08, cheekMat, true);
      addRectBounds(RECESS_FACADE_X, LIB_MAX_X, floorTopY, floorTopY + clearH, BAY_MAX_Z - 0.08, BAY_MAX_Z + 0.24, cheekMat, true);
    } else {
      addRectBounds(UPPER_ATRIUM_X, LIB_MAX_X, floorTopY, floorTopY + clearH, BAY_MIN_Z - 0.2, BAY_MIN_Z + 0.08, oliveMosaicMat, true);
      addRectBounds(UPPER_ATRIUM_X, LIB_MAX_X, floorTopY, floorTopY + clearH, BAY_MAX_Z - 0.08, BAY_MAX_Z + 0.2, oliveMosaicMat, true);
    }

    // --- B. Central Glazed Entrance & Atrium Curtain Walls (Photo 1 & 2 exact feature match!) ---
    if (level === 0) {
      // Recessed Glass Entrance Wall (x=7.2) with reddish-brown 5-bay grid & central open double door
      addWallWithOpenings(
        'Z',
        RECESS_FACADE_X,
        BAY_MIN_Z,
        BAY_MAX_Z,
        floorTopY,
        clearH,
        0.22,
        oliveWallMat,
        [
          { from: -27.7, to: -24.1, bottomRelY: 0.15, topRelY: 2.85, kind: 'window', panes: 2 },
          { from: -24.1, to: -21.9, bottomRelY: 0.0, topRelY: 2.85, kind: 'door' }, // Open central double door
          { from: -21.9, to: -18.3, bottomRelY: 0.15, topRelY: 2.85, kind: 'window', panes: 2 },
        ],
        redBrownMullionMat,
        1
      );
    } else if (level === 1) {
      // 1F Tall Reddish-Brown Curtain Wall (6x3 panes) + Olive Mosaic Lower Spandrel
      addWallWithOpenings(
        'Z',
        UPPER_ATRIUM_X,
        BAY_MIN_Z,
        BAY_MAX_Z,
        floorTopY,
        clearH,
        0.24,
        oliveMosaicMat,
        [{ from: -27.6, to: -18.4, bottomRelY: 0.35, topRelY: 3.3, kind: 'window', panes: 6 }],
        redBrownMullionMat,
        2
      );
    } else {
      // 2F Upper Glazed Band with Olive Mosaic Surround, Light Frames & Fine Protective Wire Mesh
      addWallWithOpenings(
        'Z',
        UPPER_ATRIUM_X,
        BAY_MIN_Z,
        BAY_MAX_Z,
        floorTopY,
        clearH,
        0.24,
        oliveMosaicMat,
        [{ from: -27.6, to: -18.4, bottomRelY: 0.4, topRelY: 3.1, kind: 'window', panes: 5 }],
        lightFrameMat,
        1,
        true
      );
    }

    // --- C. North, South & West Exterior Walls (Multi-pane Off-White Plastered Elevations) ---
    // Approved open panes strictly on G & 1F; 2F protective wire-meshed windows stay closed
    const openLibBay = level < 2 ? { openPanes: [1] } : {};
    addWallWithOpenings(
      'X',
      LIB_MIN_Z + 0.17,
      LIB_MIN_X,
      LIB_MAX_X,
      floorTopY,
      clearH,
      0.34,
      offWhiteWallMat,
      [
        { from: -28.0 + LIB_SHIFT_X, to: -23.0 + LIB_SHIFT_X, bottomRelY: 1.0, topRelY: 2.85, kind: 'window', panes: 3 }, // Stairwell shaft daylight
        { from: -19.0 + LIB_SHIFT_X, to: -11.0 + LIB_SHIFT_X, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
        { from: -7.0 + LIB_SHIFT_X, to: 1.0 + LIB_SHIFT_X, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4, ...openLibBay },
      ],
      lightFrameMat,
      1,
      level === 2
    );
    addWallWithOpenings(
      'X',
      LIB_MAX_Z - 0.17,
      LIB_MIN_X,
      LIB_MAX_X,
      floorTopY,
      clearH,
      0.34,
      offWhiteWallMat,
      [
        { from: -28.5 + LIB_SHIFT_X, to: -21.5 + LIB_SHIFT_X, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
        { from: -17.5 + LIB_SHIFT_X, to: -10.5 + LIB_SHIFT_X, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4, ...openLibBay },
        { from: -6.5 + LIB_SHIFT_X, to: 0.5 + LIB_SHIFT_X, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
      ],
      lightFrameMat,
      1,
      level === 2
    );
    addWallWithOpenings(
      'Z',
      LIB_MIN_X + 0.17,
      LIB_MIN_Z,
      LIB_MAX_Z,
      floorTopY,
      clearH,
      0.34,
      offWhiteWallMat,
      [
        { from: -28.0, to: -20.5, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4, ...openLibBay },
        { from: -18.0, to: -13.5, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 },
      ],
      lightFrameMat,
      1,
      level === 2
    );

    // --- D. NW Stairwell Core Safety Enclosure & Hallway Entrance Portal ---
    // Corridor side (z = SHAFT_MAX_Z = -29.06): closed balustrade on upper floors, 2.0m doorway x=[-23.0..-21.0]
    addWallWithOpenings(
      'X',
      SHAFT_MAX_Z,
      SHAFT_WEST_X,
      SHAFT_EAST_X,
      floorTopY,
      clearH,
      0.22,
      offWhiteWallMat,
      [
        ...(level > 0
          ? [{ from: SHAFT_WEST_X + 0.15, to: RAMP_EAST_X, bottomRelY: 1.08, topRelY: 3.1, kind: 'door' as const }]
          : []),
        { from: RAMP_EAST_X, to: SHAFT_EAST_X - 0.15, bottomRelY: 0.0, topRelY: 3.0, kind: 'door' },
      ],
      lightFrameMat
    );
    // West wall separating stairwell from West reading aisle (stays clear at West end)
    addRectBounds(SHAFT_WEST_X - 0.22, SHAFT_WEST_X, floorTopY, floorTopY + clearH, SHAFT_MIN_Z, SHAFT_MAX_Z, offWhiteWallMat, true);

    // Subtle interior ceiling lighting strips (nighttime reading legibility without glare)
    const ceilY = floorTopY + clearH - 0.04;
    for (let sx = -20; sx <= 4; sx += 8) {
      addInteriorBox(sx + LIB_SHIFT_X, ceilY, -26.5, 2.4, 0.05, 0.26, ceilingStripMat, false);
      addInteriorBox(sx + LIB_SHIFT_X, ceilY, -19.5, 2.4, 0.05, 0.26, ceilingStripMat, false);
    }
  }

  // Authentic Signage above Ground Doorway: Blue LIBRARY + flanking dark brown VISION / MISSION plaques
  const libSignMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 0.62),
    ctx.createSignMaterial(librarySignTex, false, 0.28)
  );
  libSignMesh.rotation.y = Math.PI / 2;
  libSignMesh.position.set(RECESS_FACADE_X + 0.2, PLINTH_Y + 3.08, LIB_CENTER_Z);
  ctx.group.add(libSignMesh);
  ctx.disposables.push(libSignMesh.geometry, libSignMesh.material as THREE.Material);

  // Vision on Left (facing West -> South = +Z), Mission on Right (North = -Z) matching Photo 2
  const visionMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.74),
    ctx.createSignMaterial(visionTex, false, 0.08)
  );
  visionMesh.rotation.y = Math.PI / 2;
  visionMesh.position.set(RECESS_FACADE_X + 0.18, PLINTH_Y + 2.98, LIB_CENTER_Z + 2.6);
  const missionMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(1.18, 0.74),
    ctx.createSignMaterial(missionTex, false, 0.08)
  );
  missionMesh.rotation.y = Math.PI / 2;
  missionMesh.position.set(RECESS_FACADE_X + 0.18, PLINTH_Y + 2.98, LIB_CENTER_Z - 2.6);
  ctx.group.add(visionMesh, missionMesh);
  ctx.disposables.push(
    visionMesh.geometry,
    visionMesh.material as THREE.Material,
    missionMesh.geometry,
    missionMesh.material as THREE.Material
  );

  // =========================================================================
  // 4. CONTINUOUS NW DOG-LEG STAIRCASE (G -> 1F -> 2F -> ROOFTOP 12.05m)
  // =========================================================================
  const sRun = RAMP_EAST_X - RAMP_WEST_X; // 4.0m
  const sHalfRise = FLOOR_HEIGHT * 0.5; // 1.90m
  const sPitch = Math.atan2(sHalfRise, sRun);
  const sRampLen = Math.hypot(sRun, sHalfRise) + 0.08;
  const sSin = Math.sin(sPitch);
  const sCos = Math.cos(sPitch);
  const stepsCount = 12;

  for (let level = 0; level < FLOOR_COUNT; level++) {
    const y0 = PLINTH_Y + level * FLOOR_HEIGHT;
    const midY = y0 + sHalfRise;

    // Flat West Mid-Landing
    addRectBounds(SHAFT_WEST_X, RAMP_WEST_X, midY - 0.22, midY, SHAFT_MIN_Z, SHAFT_MAX_Z, interiorTileMat, true);

    // Flight A (East -> West up +1.90m along LANE_A_Z)
    for (let s = 0; s < stepsCount; s++) {
      const sx = RAMP_EAST_X - (s + 0.5) * (sRun / stepsCount);
      const stepTop = y0 + (s + 1) * (sHalfRise / stepsCount);
      addShellBox(sx, stepTop - 0.11, LANE_A_Z, sRun / stepsCount + 0.02, 0.22, 1.76, darkStoneStepMat, false);
    }
    createZRotatedStaticBox(
      ctx.physics,
      (RAMP_WEST_X + RAMP_EAST_X) * 0.5 - 0.12 * sSin,
      y0 + sHalfRise * 0.5 - 0.12 * sCos,
      LANE_A_Z,
      sRampLen,
      0.24,
      1.76,
      -sPitch
    );

    // Flight B (West -> East up +1.90m along LANE_B_Z)
    for (let s = 0; s < stepsCount; s++) {
      const sx = RAMP_WEST_X + (s + 0.5) * (sRun / stepsCount);
      const stepTop = midY + (s + 1) * (sHalfRise / stepsCount);
      addShellBox(sx, stepTop - 0.11, LANE_B_Z, sRun / stepsCount + 0.02, 0.22, 1.76, darkStoneStepMat, false);
    }
    createZRotatedStaticBox(
      ctx.physics,
      (RAMP_WEST_X + RAMP_EAST_X) * 0.5 + 0.12 * sSin,
      midY + sHalfRise * 0.5 - 0.12 * sCos,
      LANE_B_Z,
      sRampLen,
      0.24,
      1.76,
      +sPitch
    );

    // Central Stair Spine Partition separating Flight A and Flight B
    addInteriorBox((RAMP_WEST_X + RAMP_EAST_X) * 0.5, midY, (LANE_A_Z + LANE_B_Z) * 0.5, sRun, FLOOR_HEIGHT, 0.16, lightFrameMat, true);
    if (level === FLOOR_COUNT - 1) {
      addInteriorBox((RAMP_WEST_X + RAMP_EAST_X) * 0.5, ROOF_Y + 0.55, (LANE_A_Z + LANE_B_Z) * 0.5, sRun, 1.1, 0.16, lightFrameMat, true);
    }
  }

  // =========================================================================
  // 5. WALKABLE ROOFTOP TERRACE (12.05m), RIBBED BEIGE-GREY DOME & CURVED CANOPY
  // =========================================================================
  const parapetTopY = ROOF_Y + 1.15; // 13.20m
  addRectBounds(LIB_MIN_X, LIB_MAX_X, ROOF_Y, parapetTopY, LIB_MIN_Z, LIB_MIN_Z + 0.34, offWhiteWallMat, true);
  addRectBounds(LIB_MIN_X, LIB_MAX_X, ROOF_Y, parapetTopY, LIB_MAX_Z - 0.34, LIB_MAX_Z, offWhiteWallMat, true);
  addRectBounds(LIB_MIN_X, LIB_MIN_X + 0.34, ROOF_Y, parapetTopY, LIB_MIN_Z, LIB_MAX_Z, offWhiteWallMat, true);
  addRectBounds(LIB_MAX_X - 0.34, LIB_MAX_X, ROOF_Y, parapetTopY, LIB_MIN_Z, LIB_MAX_Z, offWhiteWallMat, true);
  // Subtle roof parapet stone coping band
  addRectBounds(LIB_MIN_X - 0.06, LIB_MAX_X + 0.06, parapetTopY, parapetTopY + 0.12, LIB_MIN_Z - 0.06, LIB_MIN_Z + 0.4, lightFrameMat, false);
  addRectBounds(LIB_MIN_X - 0.06, LIB_MAX_X + 0.06, parapetTopY, parapetTopY + 0.12, LIB_MAX_Z - 0.4, LIB_MAX_Z + 0.06, lightFrameMat, false);
  addRectBounds(LIB_MIN_X - 0.06, LIB_MIN_X + 0.4, parapetTopY, parapetTopY + 0.12, LIB_MIN_Z - 0.06, LIB_MAX_Z + 0.06, lightFrameMat, false);
  addRectBounds(LIB_MAX_X - 0.4, LIB_MAX_X + 0.06, parapetTopY, parapetTopY + 0.12, LIB_MIN_Z - 0.06, LIB_MAX_Z + 0.06, lightFrameMat, false);

  // NW Rooftop Stairwell Penthouse (opening cleanly South onto roof terrace, north wall flush at LIB_MIN_Z=-33.4)
  const pentTopY = ROOF_Y + 3.05; // 15.10m
  addRectBounds(SHAFT_WEST_X - 0.24, SHAFT_WEST_X + 0.08, ROOF_Y, pentTopY, LIB_MIN_Z, SHAFT_MAX_Z + 0.2, offWhiteWallMat, true);
  addRectBounds(SHAFT_EAST_X - 0.08, SHAFT_EAST_X + 0.24, ROOF_Y, pentTopY, LIB_MIN_Z, SHAFT_MAX_Z + 0.2, offWhiteWallMat, true);
  addRectBounds(SHAFT_WEST_X - 0.24, SHAFT_EAST_X + 0.24, ROOF_Y, pentTopY, LIB_MIN_Z, SHAFT_MIN_Z + 0.06, offWhiteWallMat, true);
  addWallWithOpenings(
    'X',
    SHAFT_MAX_Z,
    SHAFT_WEST_X - 0.1,
    SHAFT_EAST_X + 0.1,
    ROOF_Y,
    3.05,
    0.24,
    offWhiteWallMat,
    [{ from: RAMP_EAST_X, to: SHAFT_EAST_X - 0.15, bottomRelY: 0.0, topRelY: 2.65, kind: 'door' }]
  );
  addRectBounds(SHAFT_WEST_X - 0.36, SHAFT_EAST_X + 0.36, pentTopY, pentTopY + 0.24, SHAFT_MIN_Z - 0.3, SHAFT_MAX_Z + 0.3, lightFrameMat, false);

  // Distinct Beige-Grey Ribbed Rooftop Dome (structurally separate with cylindrical collider so you walk all around it!)
  buildRibbedRooftopDome(ctx.enqueueStatic, domeCladdingMat, domeRibMat, DOME_CENTER_X, ROOF_Y, DOME_CENTER_Z, DOME_RADIUS);
  ctx.physics.createStaticCylinder(DOME_CENTER_X, ROOF_Y + 2.8, DOME_CENTER_Z, 5.6, DOME_RADIUS + 0.18);

  // Subtle North-wing roof weather mast / lightning arrester visible in Photo 1 right skyline
  addShellBox(5.5 + LIB_SHIFT_X, ROOF_Y + 1.8, -15.5, 0.09, 3.6, 0.09, stainlessSteelMat, false, 0, false);

  // Authentic Curved Translucent Entrance Canopy
  buildCurvedEntranceCanopy(ctx.enqueueStatic, canopyMetalMat, canopyPolyMat, UPPER_ATRIUM_X, 13.4 + LIB_SHIFT_X, ROOF_Y - 0.45, LIB_CENTER_Z);

  // =========================================================================
  // 6. INSTANCED LIBRARY FURNITURE ACROSS ALL THREE FLOORS (60 FPS)
  // =========================================================================
  buildInstancedLibraryFurniture(
    ctx.physics,
    interiorGroup,
    ctx.disposables,
    addInteriorBox,
    woodFurnitureMat,
    shelfSteelMat,
    interiorTileMat
  );

  // Flush culled interior static batches (interior walls & ceiling fixtures)
  for (const bucket of interiorBatches.values()) {
    const { mat, castShadow, receiveShadow, geos } = bucket;
    if (geos.length === 0) continue;
    const prepared = geos.map((g) => {
      for (const attr of Object.keys(g.attributes)) {
        if (attr !== 'position' && attr !== 'normal' && attr !== 'uv') {
          g.deleteAttribute(attr);
        }
      }
      return g;
    });
    const merged = mergeGeometries(prepared, false);
    prepared.forEach((g) => g.dispose());
    if (merged) {
      merged.computeBoundingSphere();
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = castShadow;
      mesh.receiveShadow = receiveShadow;
      interiorGroup.add(mesh);
      ctx.disposables.push(merged);
    }
  }
  interiorBatches.clear();

  // Library-specific subtle warm interior + sheltered porch night lighting
  const libLights: [number, number, number, number, number][] = [
    [8.8 + LIB_SHIFT_X, 3.7, LIB_CENTER_Z, 11.0, 14.0],     // Entrance Veranda & Signboard fill
    [0.0 + LIB_SHIFT_X, 3.5, LIB_CENTER_Z, 10.0, 18.0],     // Ground Reception & Book Stacks
    [-8.0 + LIB_SHIFT_X, 7.3, LIB_CENTER_Z, 10.0, 18.0],    // 1F Collection Hall
    [-8.0 + LIB_SHIFT_X, 11.1, LIB_CENTER_Z, 9.0, 18.0],    // 2F Study & Reference Floor
  ];
  for (const [lx, ly, lz, intensity, distance] of libLights) {
    const light = new THREE.PointLight(0xffe6bd, 0, distance, 1.8);
    light.position.set(lx, ly, lz);
    light.castShadow = false;
    light.visible = false;
    ctx.group.add(light);
    ctx.dynamicNightLights.push({ light, maxIntensity: intensity });
    ctx.disposables.push(light);
  }

  return { interiorGroup };
}

function buildCurvedEntranceCanopy(
  enqueue: MainBlockBuildContext['enqueueStatic'],
  metalMat: THREE.Material,
  polyMat: THREE.Material,
  xStart: number,
  xEnd: number,
  baseY: number,
  centerZ: number
): void {
  const mat4 = new THREE.Matrix4();
  const obj = new THREE.Object3D();
  const halfZ = 5.0; // Total span 10.0m (-28..-18)
  const depthX = xEnd - xStart; // 4.8m
  const segments = 14;
  const archRise = 0.72;

  // Curved polycarbonate arched shell panels (stepped smooth arched strip quads)
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    const z0 = centerZ - halfZ + t0 * (halfZ * 2);
    const z1 = centerZ - halfZ + t1 * (halfZ * 2);
    const y0 = baseY + Math.sin(t0 * Math.PI) * archRise;
    const y1 = baseY + Math.sin(t1 * Math.PI) * archRise;
    const segLen = Math.hypot(z1 - z0, y1 - y0);
    const rotX = Math.atan2(y1 - y0, z1 - z0);

    const panelGeo = new THREE.BoxGeometry(depthX, 0.035, segLen + 0.02);
    obj.position.set((xStart + xEnd) * 0.5, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    obj.rotation.set(-rotX, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    enqueue(panelGeo, polyMat, false, true, obj.matrix);

    // Outer East rim arched steel fascia beam + mid curved transverse purlin
    const outerBeam = new THREE.BoxGeometry(0.14, 0.16, segLen + 0.03);
    obj.position.set(xEnd, (y0 + y1) * 0.5, (z0 + z1) * 0.5);
    obj.updateMatrix();
    enqueue(outerBeam, metalMat, true, true, obj.matrix);

    if (i % 2 === 0) {
      // Crosswise steel rib back to facade wall
      const rib = new THREE.BoxGeometry(depthX, 0.08, 0.08);
      obj.position.set((xStart + xEnd) * 0.5, y0 - 0.04, z0);
      obj.rotation.set(0, 0, 0);
      obj.updateMatrix();
      enqueue(rib, metalMat, true, true, obj.matrix);
    }
  }

  // Genuine Curved Central Elliptical Steel Ring & Radial Framework (Photo 1 & 2 unmistakable signature!)
  const ringSegs = 24;
  const ringRx = 1.9;
  const ringRz = 3.2;
  const ringCenterX = (xStart + xEnd) * 0.5;
  const ringY = baseY + archRise * 0.72;
  for (let i = 0; i < ringSegs; i++) {
    const a0 = (i / ringSegs) * Math.PI * 2;
    const a1 = ((i + 1) / ringSegs) * Math.PI * 2;
    const x0 = ringCenterX + Math.cos(a0) * ringRx;
    const z0 = centerZ + Math.sin(a0) * ringRz;
    const x1 = ringCenterX + Math.cos(a1) * ringRx;
    const z1 = centerZ + Math.sin(a1) * ringRz;
    const chord = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(x1 - x0, z1 - z0);
    const segGeo = new THREE.CylinderGeometry(0.048, 0.048, chord + 0.03, 6);
    segGeo.rotateX(Math.PI / 2);
    obj.position.set((x0 + x1) * 0.5, ringY, (z0 + z1) * 0.5);
    obj.rotation.set(0, yaw, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    enqueue(segGeo, metalMat, true, true, obj.matrix);

    if (i % 2 === 0) {
      // Radial steel spoke out to perimeter steel rectangle frame
      const outerX = Math.max(xStart, Math.min(xEnd, ringCenterX + Math.cos(a0) * 2.55));
      const outerZ = Math.max(centerZ - halfZ, Math.min(centerZ + halfZ, centerZ + Math.sin(a0) * 5.0));
      const spokeLen = Math.hypot(outerX - x0, outerZ - z0);
      const spokeYaw = Math.atan2(outerX - x0, outerZ - z0);
      const spokeGeo = new THREE.CylinderGeometry(0.036, 0.036, spokeLen, 6);
      spokeGeo.rotateX(Math.PI / 2);
      obj.position.set((x0 + outerX) * 0.5, ringY, (z0 + outerZ) * 0.5);
      obj.rotation.set(0, spokeYaw, 0);
      obj.updateMatrix();
      enqueue(spokeGeo, metalMat, true, true, obj.matrix);
    }
  }

  // Side perimeter steel border beams
  const northEdge = new THREE.BoxGeometry(depthX, 0.14, 0.14);
  mat4.makeTranslation((xStart + xEnd) * 0.5, baseY, centerZ - halfZ);
  enqueue(northEdge, metalMat, true, true, mat4);
  const southEdge = new THREE.BoxGeometry(depthX, 0.14, 0.14);
  mat4.makeTranslation((xStart + xEnd) * 0.5, baseY, centerZ + halfZ);
  enqueue(southEdge, metalMat, true, true, mat4);
}

function buildRibbedRooftopDome(
  enqueue: MainBlockBuildContext['enqueueStatic'],
  claddingMat: THREE.Material,
  ribMat: THREE.Material,
  cx: number,
  roofY: number,
  cz: number,
  radius: number
): void {
  const obj = new THREE.Object3D();

  // Drum base collar (y = roofY .. roofY + 0.90)
  const drumH = 0.9;
  const drumGeo = new THREE.CylinderGeometry(radius + 0.1, radius + 0.15, drumH, 32);
  obj.position.set(cx, roofY + drumH * 0.5, cz);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);
  obj.updateMatrix();
  enqueue(drumGeo, claddingMat, true, true, obj.matrix);

  // Curved beige-grey hemisphere shell (height ~4.65m above drum -> peak ~17.60m)
  const domeBaseY = roofY + drumH;
  const domeGeo = new THREE.SphereGeometry(radius, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.5);
  obj.position.set(cx, domeBaseY, cz);
  obj.scale.set(1, 0.96, 1);
  obj.updateMatrix();
  enqueue(domeGeo, claddingMat, true, true, obj.matrix);

  // 18 Raised Vertical Meridian Ribs curving cleanly from drum rim to crown hub
  const ribCount = 18;
  const latSegs = 8;
  for (let r = 0; r < ribCount; r++) {
    const theta = (r / ribCount) * Math.PI * 2;
    const cosT = Math.cos(theta);
    const sinT = Math.sin(theta);

    for (let s = 0; s < latSegs; s++) {
      const phi0 = (s / latSegs) * (Math.PI * 0.48);
      const phi1 = ((s + 1) / latSegs) * (Math.PI * 0.48);
      const rad0 = (radius + 0.04) * Math.cos(phi0);
      const y0 = domeBaseY + (radius + 0.04) * Math.sin(phi0) * 0.96;
      const rad1 = (radius + 0.04) * Math.cos(phi1);
      const y1 = domeBaseY + (radius + 0.04) * Math.sin(phi1) * 0.96;

      const x0 = cx + rad0 * cosT;
      const z0 = cz + rad0 * sinT;
      const x1 = cx + rad1 * cosT;
      const z1 = cz + rad1 * sinT;
      const segLen = Math.hypot(x1 - x0, y1 - y0, z1 - z0);

      const p0 = new THREE.Vector3(x0, y0, z0);
      const p1 = new THREE.Vector3(x1, y1, z1);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      const dir = p1.clone().sub(p0).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);

      const ribGeo = new THREE.BoxGeometry(0.11, segLen + 0.03, 0.14);
      const mat4 = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
      enqueue(ribGeo, ribMat, true, true, mat4);
    }
  }

  // Top lantern crown ring cap
  const crownGeo = new THREE.CylinderGeometry(0.65, 0.85, 0.35, 18);
  obj.position.set(cx, domeBaseY + radius * 0.96, cz);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);
  obj.updateMatrix();
  enqueue(crownGeo, ribMat, true, true, obj.matrix);
}

function buildInstancedLibraryFurniture(
  physics: PhysicsWorld,
  interiorGroup: THREE.Group,
  disposables: { dispose: () => void }[],
  addInteriorBox: (x: number, y: number, z: number, w: number, h: number, d: number, mat: THREE.Material, hasCol?: boolean) => void,
  woodMat: THREE.Material,
  steelMat: THREE.Material,
  counterTopMat: THREE.Material
): void {
  // Ground Floor L-Shaped Reception & Book-Issuing Desk (south flank of foyer leaving > 4m wide center aisle)
  addInteriorBox(2.8 + LIB_SHIFT_X, PLINTH_Y + 0.52, -16.8, 3.6, 1.04, 0.85, woodMat, true);
  addInteriorBox(2.8 + LIB_SHIFT_X, PLINTH_Y + 1.06, -16.8, 3.7, 0.06, 0.95, counterTopMat, false);

  const shelfTransforms: { x: number; y: number; z: number }[] = [];
  const tableTransforms: { x: number; y: number; z: number }[] = [];
  const chairTransforms: { x: number; y: number; z: number; rotY: number }[] = [];
  const bookTransforms: { x: number; y: number; z: number; sx: number; sy: number; color: number }[] = [];

  const bookPalette = [0x9f2d2d, 0x1e4e79, 0x2f6b47, 0xb87b22, 0x5c366b, 0x2b6d7c];

  // Populate G, 1F, and 2F with organized shelf rows (>= 2.2m aisle spacing) & reading table sets
  for (let level = 0; level < FLOOR_COUNT; level++) {
    const fy = PLINTH_Y + level * FLOOR_HEIGHT;

    // 4 double-sided bookshelf bays along Center & North-Central collection aisles
    const shelfXCols = (level === 0 ? [-15.5, -10.5, -5.5] : [-15.5, -10.5, -5.5, -0.5]).map(
      (x) => x + LIB_SHIFT_X
    );
    const shelfZRows = [-25.5, -18.5];
    for (const sx of shelfXCols) {
      for (const sz of shelfZRows) {
        shelfTransforms.push({ x: sx, y: fy, z: sz });
        physics.createStaticBox(sx, fy + 1.05, sz, 0.72, 2.1, 3.2);

        // 4 shelves vertical x 4 book clusters along shelf Z = lots of rich library detail at 1 draw call!
        for (let tier = 0; tier < 4; tier++) {
          const by = fy + 0.36 + tier * 0.44;
          for (let b = 0; b < 5; b++) {
            const bz = sz - 1.2 + b * 0.6;
            const col = bookPalette[(tier * 5 + b + level + Math.abs(Math.round(sx))) % bookPalette.length];
            bookTransforms.push({ x: sx + 0.14, y: by, z: bz, sx: 0.24, sy: 0.28 + ((b % 2) * 0.04), color: col });
            bookTransforms.push({ x: sx - 0.14, y: by, z: bz, sx: 0.24, sy: 0.28 + (((b + 1) % 2) * 0.04), color: bookPalette[(col + b) % bookPalette.length] });
          }
        }
      }
    }

    // Study & Reading Tables (wide spacing in West Hall & South/East glazed bays)
    const tables: [number, number][] = (
      level === 0
        ? [[-26.5, -23.0], [-26.5, -17.0]]
        : [[4.2, -25.2], [4.2, -20.8], [-26.5, -23.0], [-26.5, -17.0]]
    ).map(([x, z]) => [x + LIB_SHIFT_X, z] as [number, number]);
    for (const [tx, tz] of tables) {
      tableTransforms.push({ x: tx, y: fy, z: tz });
      physics.createStaticBox(tx, fy + 0.42, tz, 1.4, 0.84, 2.4);
      chairTransforms.push({ x: tx - 0.9, y: fy, z: tz - 0.55, rotY: Math.PI / 2 });
      chairTransforms.push({ x: tx - 0.9, y: fy, z: tz + 0.55, rotY: Math.PI / 2 });
      chairTransforms.push({ x: tx + 0.9, y: fy, z: tz - 0.55, rotY: -Math.PI / 2 });
      chairTransforms.push({ x: tx + 0.9, y: fy, z: tz + 0.55, rotY: -Math.PI / 2 });
    }
  }

  const dummy = new THREE.Object3D();

  // 1. Instanced Steel Bookshelf Frames (open +X/-X faces so colorful books shine into every aisle, slim x=0 center spine)
  const shelfParts: THREE.BufferGeometry[] = [];
  const shelfTop = new THREE.BoxGeometry(0.7, 0.06, 3.2);
  shelfParts.push(shelfTop.translate(0, 2.08, 0));
  for (let tier = 0; tier < 4; tier++) {
    const p = new THREE.BoxGeometry(0.68, 0.04, 3.16);
    shelfParts.push(p.translate(0, 0.2 + tier * 0.44, 0));
  }
  shelfParts.push(new THREE.BoxGeometry(0.03, 2.1, 3.16).translate(0, 1.05, 0));
  shelfParts.push(new THREE.BoxGeometry(0.7, 2.1, 0.06).translate(0, 1.05, -1.57));
  shelfParts.push(new THREE.BoxGeometry(0.7, 2.1, 0.06).translate(0, 1.05, 1.57));
  const shelfGeo = mergeGeometries(shelfParts, false)!;
  shelfParts.forEach((g) => g.dispose());
  const shelfInst = new THREE.InstancedMesh(shelfGeo, steelMat, shelfTransforms.length);
  shelfTransforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    shelfInst.setMatrixAt(i, dummy.matrix);
  });
  shelfInst.instanceMatrix.needsUpdate = true;
  shelfInst.computeBoundingSphere();
  interiorGroup.add(shelfInst);
  disposables.push(shelfGeo, shelfInst);

  // 2. Instanced Multi-Colored Book Clusters
  const bookGeo = new THREE.BoxGeometry(1, 1, 0.52);
  const bookMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78 });
  const bookInst = new THREE.InstancedMesh(bookGeo, bookMat, bookTransforms.length);
  const cTmp = new THREE.Color();
  bookTransforms.forEach((b, i) => {
    dummy.position.set(b.x, b.y, b.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(b.sx, b.sy, 1);
    dummy.updateMatrix();
    bookInst.setMatrixAt(i, dummy.matrix);
    bookInst.setColorAt(i, cTmp.setHex(b.color));
  });
  bookInst.instanceMatrix.needsUpdate = true;
  if (bookInst.instanceColor) bookInst.instanceColor.needsUpdate = true;
  bookInst.computeBoundingSphere();
  interiorGroup.add(bookInst);
  disposables.push(bookGeo, bookMat, bookInst);

  // 3. Instanced Reading Tables
  const tableParts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(1.36, 0.06, 2.36).translate(0, 0.78, 0),
    new THREE.BoxGeometry(0.08, 0.75, 0.08).translate(-0.58, 0.375, -1.06),
    new THREE.BoxGeometry(0.08, 0.75, 0.08).translate(0.58, 0.375, -1.06),
    new THREE.BoxGeometry(0.08, 0.75, 0.08).translate(-0.58, 0.375, 1.06),
    new THREE.BoxGeometry(0.08, 0.75, 0.08).translate(0.58, 0.375, 1.06),
  ];
  const tableGeo = mergeGeometries(tableParts, false)!;
  tableParts.forEach((g) => g.dispose());
  const tableInst = new THREE.InstancedMesh(tableGeo, woodMat, tableTransforms.length);
  tableTransforms.forEach((t, i) => {
    dummy.position.set(t.x, t.y, t.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    tableInst.setMatrixAt(i, dummy.matrix);
  });
  tableInst.instanceMatrix.needsUpdate = true;
  tableInst.computeBoundingSphere();
  interiorGroup.add(tableInst);
  disposables.push(tableGeo, tableInst);

  // 4. Instanced Chairs
  const chairParts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(0.44, 0.05, 0.44).translate(0, 0.45, 0),
    new THREE.BoxGeometry(0.44, 0.45, 0.05).translate(0, 0.68, -0.2),
    new THREE.BoxGeometry(0.05, 0.45, 0.05).translate(-0.18, 0.225, -0.18),
    new THREE.BoxGeometry(0.05, 0.45, 0.05).translate(0.18, 0.225, -0.18),
    new THREE.BoxGeometry(0.05, 0.45, 0.05).translate(-0.18, 0.225, 0.18),
    new THREE.BoxGeometry(0.05, 0.45, 0.05).translate(0.18, 0.225, 0.18),
  ];
  const chairGeo = mergeGeometries(chairParts, false)!;
  chairParts.forEach((g) => g.dispose());
  const chairInst = new THREE.InstancedMesh(chairGeo, steelMat, chairTransforms.length);
  chairTransforms.forEach((ch, i) => {
    dummy.position.set(ch.x, ch.y, ch.z);
    dummy.rotation.set(0, ch.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    chairInst.setMatrixAt(i, dummy.matrix);
  });
  chairInst.instanceMatrix.needsUpdate = true;
  chairInst.computeBoundingSphere();
  interiorGroup.add(chairInst);
  disposables.push(chairGeo, chairInst);
}

function addSlopedHandrail(
  enqueue: MainBlockBuildContext['enqueueStatic'],
  disposables: { dispose: () => void }[],
  mat: THREE.Material,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  z: number,
  height: number
): void {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const pitch = Math.atan2(y1 - y0, x0 - x1);
  const midX = (x0 + x1) * 0.5;
  const midY = (y0 + y1) * 0.5;
  const obj = new THREE.Object3D();

  // Horizontal top & mid stainless rails
  for (const hOff of [height, height * 0.58]) {
    const railGeo = new THREE.CylinderGeometry(0.028, 0.028, len + 0.04, 8);
    railGeo.rotateZ(Math.PI / 2);
    obj.position.set(midX, midY + hOff, z);
    obj.rotation.set(0, 0, -pitch);
    obj.updateMatrix();
    enqueue(railGeo, mat, true, true, obj.matrix);
  }
  // Vertical stanchion balusters (4 posts)
  for (let p = 0; p < 4; p++) {
    const t = p / 3;
    const px = x0 + (x1 - x0) * t;
    const py = y0 + (y1 - y0) * t;
    const postGeo = new THREE.CylinderGeometry(0.022, 0.022, height, 6);
    obj.position.set(px, py + height * 0.5, z);
    obj.rotation.set(0, 0, 0);
    obj.updateMatrix();
    enqueue(postGeo, mat, true, true, obj.matrix);
  }
  void disposables;
}

function createZRotatedStaticBox(
  physics: PhysicsWorld,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  rotationZ: number
): void {
  const halfAngle = rotationZ * 0.5;
  const { body } = physics.createStaticBox(x, y, z, width, height, depth);
  body.setRotation({ x: 0, y: 0, z: Math.sin(halfAngle), w: Math.cos(halfAngle) }, true);
}

// --- Procedural Canvas Textures (Photo-accurate finishes without photographic cutouts) ---

function createWeatheredPlasterTextures(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;

  const rCan = document.createElement('canvas');
  rCan.width = size;
  rCan.height = size;
  const rCtx = rCan.getContext('2d')!;

  dCtx.fillStyle = '#e7e6df';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Subtle vertical monsoon weathering & fine sand finish
  for (let i = 0; i < 65; i++) {
    const sx = (i * 43) % size;
    const sw = 6 + (i % 14);
    const sh = 45 + ((i * 29) % 160);
    dCtx.fillStyle = i % 3 === 0 ? 'rgba(92, 95, 88, 0.06)' : 'rgba(255, 255, 250, 0.05)';
    dCtx.fillRect(sx, 0, sw, sh);
  }
  for (let i = 0; i < 2400; i++) {
    const x = (i * 197) % size;
    const y = (i * 313) % size;
    dCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,255,0.03)';
    dCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rCan);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 2);
  return { map, roughnessMap };
}

function createInterlockingPaverTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;

  const rCan = document.createElement('canvas');
  rCan.width = size;
  rCan.height = size;
  const rCtx = rCan.getContext('2d')!;

  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#5a5753';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

  // Authentic CVR Library entrance zig-zag interlocking red-pink & concrete-grey pavers
  const rows = 16;
  const cols = 8;
  const rw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const isRedRow = Math.floor(r / 2) % 2 === 1;
    const xShift = (r % 2) * (rw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const bx = c * rw + xShift;
      const by = r * rh;
      const jitter = ((r * 7 + c * 13) % 9) - 4;
      dCtx.fillStyle = isRedRow
        ? `rgb(${176 + jitter}, ${124 + jitter}, ${120 + jitter})`
        : `rgb(${156 + jitter}, ${156 + jitter}, ${152 + jitter})`;
      dCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
      rCtx.fillStyle = '#c4c4c4';
      rCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
      bCtx.fillStyle = '#b8b8b8';
      bCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
    }
  }

  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 6);
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(rCan);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 6);

  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 6);
  return { map, roughnessMap, bumpMap };
}

function createOliveMosaicTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;
  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#3d4c39';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#505050';
  bCtx.fillRect(0, 0, size, size);

  const tile = 16;
  for (let y = 0; y < size; y += tile) {
    for (let x = 0; x < size; x += tile) {
      const shade = ((x * 3 + y * 5) % 14) - 7;
      dCtx.fillStyle = `rgb(${80 + shade}, ${96 + shade}, ${74 + shade})`;
      dCtx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
      bCtx.fillStyle = '#c8c8c8';
      bCtx.fillRect(x + 1, y + 1, tile - 2, tile - 2);
    }
  }
  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(4, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(4, 2);
  return { map, bumpMap };
}

function createProtectiveWireMeshTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(42, 46, 52, 0.78)';
  ctx.lineWidth = 2.0;
  const step = 16;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAuthenticLibrarySignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1842b4';
  ctx.fillRect(0, 0, 1024, 192);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 1008, 176);
  ctx.fillStyle = '#f8fafc';
  ctx.font = '900 108px "Arial Black", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '12px';
  ctx.fillText('LIBRARY', 512, 98);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPlaqueBoardTexture(heading: 'VISION' | 'MISSION'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4f2c1f';
  ctx.fillRect(0, 0, 384, 256);
  ctx.strokeStyle = '#8b5e3c';
  ctx.lineWidth = 10;
  ctx.strokeRect(6, 6, 372, 244);

  ctx.fillStyle = '#f1dec4';
  ctx.font = '800 34px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(heading, 192, 52);

  // Subtle decorative text rules (no unreadable invented copy)
  ctx.fillStyle = 'rgba(241, 222, 196, 0.72)';
  for (let i = 0; i < 4; i++) {
    const w = 260 - (i === 3 ? 80 : 0);
    ctx.fillRect(192 - w / 2, 92 + i * 32, w, 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createNoticeBoardTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#5d3b22';
  ctx.fillRect(0, 0, 384, 256);
  ctx.fillStyle = '#b48a5a';
  ctx.fillRect(16, 16, 352, 224);
  const sheets = [
    [34, 34, 86, 104, '#f8fafc'],
    [140, 34, 96, 104, '#fef3c7'],
    [254, 34, 86, 104, '#e0f2fe'],
    [40, 152, 120, 68, '#f1f5f9'],
    [186, 152, 130, 68, '#fee2e2'],
  ] as const;
  for (const [x, y, w, h, c] of sheets) {
    ctx.fillStyle = c;
    ctx.fillRect(x, y, w, h);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

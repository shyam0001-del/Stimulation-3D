import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { PhysicsWorld } from './PhysicsWorld';
import { evaluateSingleArcFrontage, MAIN_BLOCK_ARC_CONFIG } from './MainBlockFrontageBuilder';

export interface MainBlockMaterialSet {
  mainBlockBeige: THREE.MeshStandardMaterial;
  academicWall: THREE.MeshStandardMaterial;
  academicCornice: THREE.MeshStandardMaterial;
  granitePillar: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  avenueConcrete: THREE.MeshStandardMaterial;
  windowFrameWhite: THREE.MeshStandardMaterial;
  ironGateBlack: THREE.MeshStandardMaterial;
  chromeStrut: THREE.MeshStandardMaterial;
  grassLawn: THREE.MeshStandardMaterial;
  hedgeGreen: THREE.MeshStandardMaterial;
}

export interface MainBlockBuildContext {
  physics: PhysicsWorld;
  group: THREE.Group;
  materials: MainBlockMaterialSet;
  enqueueStatic: (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    matrix?: THREE.Matrix4
  ) => void;
  mainBlockSignTex: THREE.CanvasTexture;
  roofSignTex: THREE.CanvasTexture;
  createSignMaterial: (
    tex: THREE.CanvasTexture,
    transparent?: boolean,
    emissiveScale?: number
  ) => THREE.MeshStandardMaterial;
  signEmissiveMats: { mat: THREE.MeshStandardMaterial; scale: number }[];
  dynamicNightLights: { light: THREE.PointLight | THREE.SpotLight; maxIntensity: number }[];
  disposables: { dispose: () => void }[];
}

export interface WallOpening {
  from: number;
  to: number;
  bottomRelY: number;
  topRelY: number;
  kind: 'door' | 'window';
  panes?: number;
  openPanes?: number[];
}

// =========================================================================
// UPGRADE 17 PHASE A — RELOCATED G+2 MAIN BLOCK ARCHITECTURAL BLOCKOUT
// Correct height: Ground (0.60m), 1F (4.40m), 2F (8.20m), Rooftop (12.00m)
// Correct placement: Z = -91.0..-45.0 (14.3m concrete forecourt from PG Road)
// =========================================================================
const SLAB_THICK = 0.28;
const FLOOR_HEIGHT = 3.8; // 0.28m slab + 3.52m clear ceiling headroom
const PLINTH_Y = 0.6;
const FLOOR_COUNT = 3; // G, 1F, 2F -> G+2 (3 storeys total)
const ROOF_Y = PLINTH_Y + FLOOR_COUNT * FLOOR_HEIGHT; // 12.00m

const OUTER_WALL_THICK = 0.34;
const INNER_WALL_THICK = 0.24;

const B_MIN_X = MAIN_BLOCK_ARC_CONFIG.bldgWestX; // -32.0
const B_MIN_Z = MAIN_BLOCK_ARC_CONFIG.bldgMinZ;  // -91.0 (Entrance/PG-facing side elevation)
const B_MAX_Z = MAIN_BLOCK_ARC_CONFIG.bldgMaxZ;  // -45.0 (Library-facing side)
const B_CENTER_Z = MAIN_BLOCK_ARC_CONFIG.centerZ; // -68.0
const EAST_WALL_NORTH_X = evaluateSingleArcFrontage(B_MIN_Z).xBuildingEastWall;
const EAST_WALL_SOUTH_X = evaluateSingleArcFrontage(B_MAX_Z).xBuildingEastWall;
const EAST_WALL_CENTER_X = evaluateSingleArcFrontage(B_CENTER_Z).xBuildingEastWall; // ~7.20m

// Shared straight symmetry axis (X = -11.0) aligning Central North Gate <-> Wide Staircase
const CENTRAL_GATE_X = -11.0;

/**
 * Builds the Upgrade 17 Phase A G+2 Main Block blockout:
 * - Complete G+2 massing & walkable 1F/2F/Rooftop (12.00m) at Z = -91..-45
 * - Photo-faithful Entrance-Facing North Side Elevation (cream/beige, prominent vertical columns,
 *   recessed 1F/2F open corridors with railings, central reddish-brown grid glazing, metal grille
 *   gates, blue MAIN BLOCK sign over canopy, granite steps + steel handrails, barred ground windows,
 *   concrete forecourt & narrow vertical Ashoka-style trees)
 * - Confirmed Ground-Floor Circulation Plan blockout (Curved East Lobby -> Left Library exit,
 *   Right curved passage -> Central Gate aligned with Wide Staircase -> curved continuation ->
 *   Narrow Secondary Staircase)
 */
export function buildWalkableMainBlock(ctx: MainBlockBuildContext): {
  interiorGroup: THREE.Group;
} {
  const interiorGroup = new THREE.Group();
  interiorGroup.name = 'MainBlockInteriorCulled';
  ctx.group.add(interiorGroup);

  const interiorBatches = new Map<
    string,
    { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
  >();
  const batchObj = new THREE.Object3D();

  const plasterPbr = createPbrArchitecturalPlasterTextures();
  const extBeigePlasterMat = new THREE.MeshStandardMaterial({
    color: 0xd5bc97,
    map: plasterPbr.map,
    roughnessMap: plasterPbr.roughnessMap,
    bumpMap: plasterPbr.bumpMap,
    bumpScale: 0.02,
    roughness: 0.88,
    metalness: 0.0,
  });
  const facadeCreamMat = new THREE.MeshStandardMaterial({
    color: 0xe8e1d3,
    map: plasterPbr.map,
    roughnessMap: plasterPbr.roughnessMap,
    bumpMap: plasterPbr.bumpMap,
    bumpScale: 0.015,
    roughness: 0.87,
    metalness: 0.0,
  });
  const chhajjaBeigeMat = new THREE.MeshStandardMaterial({
    color: 0xdccdb6,
    map: plasterPbr.map,
    roughness: 0.84,
    metalness: 0.0,
  });
  const windowFrameMat = new THREE.MeshStandardMaterial({
    color: 0xc2c8d0,
    roughness: 0.42,
    metalness: 0.35,
  });
  // Iconic reddish-brown grid-pattern glazing mullions matching North Side Elevation reference
  const reddishGridFrameMat = new THREE.MeshStandardMaterial({
    color: 0x6f2d22,
    roughness: 0.48,
    metalness: 0.25,
  });
  const mainBlockGlass = new THREE.MeshStandardMaterial({
    color: 0x334e63,
    roughness: 0.08,
    metalness: 0.62,
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    envMapIntensity: 1.15,
  });
  const brownStonePbr = createPbrBrownStoneCladdingTextures();
  const brownStonePillarMat = new THREE.MeshStandardMaterial({
    color: 0xcbb4a2,
    map: brownStonePbr.map,
    roughnessMap: brownStonePbr.roughnessMap,
    bumpMap: brownStonePbr.bumpMap,
    bumpScale: 0.03,
    roughness: 0.34,
    metalness: 0.05,
  });
  const interiorTilePbr = createPbrInteriorTileTextures();
  const corridorFloorMat = new THREE.MeshStandardMaterial({
    color: 0xe2dcd0,
    map: interiorTilePbr.map,
    roughnessMap: interiorTilePbr.roughnessMap,
    bumpMap: interiorTilePbr.bumpMap,
    bumpScale: 0.015,
    roughness: 0.46,
    metalness: 0.02,
  });
  // Distinct muted earth-beige top tint on provisional non-circulated Ground zones so circulation corridors read cleanly
  const provisionalInfillMat = new THREE.MeshStandardMaterial({
    color: 0xc4b9a6,
    roughness: 0.88,
    metalness: 0.0,
  });
  const stairStepMat = new THREE.MeshStandardMaterial({
    color: 0x9aa0a8,
    roughness: 0.65,
    metalness: 0.08,
  });
  const exteriorGraniteStepMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e44,
    roughness: 0.54,
    metalness: 0.06,
  });
  const canopySoffitMat = new THREE.MeshStandardMaterial({
    color: 0xe2ddd2,
    map: plasterPbr.map,
    roughness: 0.88,
    metalness: 0.0,
  });
  const handrailMat = new THREE.MeshStandardMaterial({
    color: 0x3f4650,
    roughness: 0.35,
    metalness: 0.72,
  });
  const refinedMainBlockSignTex = createRefinedMainBlockSignTexture();
  const refinedRooflineSignTex = createHighContrastRooflineSignTexture();

  ctx.disposables.push(
    plasterPbr.map,
    plasterPbr.roughnessMap,
    plasterPbr.bumpMap,
    extBeigePlasterMat,
    facadeCreamMat,
    chhajjaBeigeMat,
    windowFrameMat,
    reddishGridFrameMat,
    mainBlockGlass,
    brownStonePbr.map,
    brownStonePbr.roughnessMap,
    brownStonePbr.bumpMap,
    brownStonePillarMat,
    interiorTilePbr.map,
    interiorTilePbr.roughnessMap,
    interiorTilePbr.bumpMap,
    corridorFloorMat,
    provisionalInfillMat,
    stairStepMat,
    exteriorGraniteStepMat,
    canopySoffitMat,
    handrailMat,
    refinedMainBlockSignTex,
    refinedRooflineSignTex
  );

  const enqueueToMap = (
    mapBucket: Map<
      string,
      { mat: THREE.Material; castShadow: boolean; receiveShadow: boolean; geos: THREE.BufferGeometry[] }
    >,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    matrix?: THREE.Matrix4
  ) => {
    if (matrix) geo.applyMatrix4(matrix);
    const key = `${mat.uuid}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let b = mapBucket.get(key);
    if (!b) {
      b = { mat, castShadow, receiveShadow, geos: [] };
      mapBucket.set(key, b);
    }
    b.geos.push(geo);
  };

  type TargetLayer = 'shell' | 'upper' | 'interior';

  const emitRawGeo = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    layer: TargetLayer,
    matrix?: THREE.Matrix4
  ) => {
    if (layer === 'interior') {
      enqueueToMap(interiorBatches, geo, mat, castShadow, receiveShadow, matrix);
    } else {
      // Merge 1F..Roof exterior shell cleanly into shared campus static batches for minimum draw calls
      ctx.enqueueStatic(geo, mat, castShadow, receiveShadow, matrix);
    }
  };

  const addBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    hasCollision = true,
    layer: TargetLayer = 'shell',
    rotZ = 0,
    rotY = 0,
    rotX = 0,
    castShadow?: boolean
  ): void => {
    const geo = new THREE.BoxGeometry(w, h, d);
    batchObj.position.set(x, y, z);
    batchObj.rotation.set(rotX, rotY, rotZ);
    batchObj.scale.set(1, 1, 1);
    batchObj.updateMatrix();
    const shouldCast =
      castShadow ??
      (layer !== 'interior' &&
        mat !== mainBlockGlass &&
        mat !== reddishGridFrameMat &&
        mat !== handrailMat &&
        h > 0.25);
    emitRawGeo(geo, mat, shouldCast, true, layer, batchObj.matrix);
    if (hasCollision) {
      if (Math.abs(rotZ) > 0.0001) {
        createZRotatedStaticBox(ctx.physics, x, y, z, w, h, d, rotZ);
      } else if (Math.abs(rotX) > 0.0001) {
        createXRotatedStaticBox(ctx.physics, x, y, z, w, h, d, rotX);
      } else {
        ctx.physics.createStaticBox(x, y, z, w, h, d, rotY);
      }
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
    layer: TargetLayer = 'shell',
    castShadow?: boolean
  ): void => {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
    addBox((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5, w, h, d, mat, hasCollision, layer, 0, 0, 0, castShadow);
  };

  const addCurvedEastSlabSpan = (
    xWest: number,
    z0: number,
    z1: number,
    y0: number,
    y1: number,
    mat: THREE.Material,
    hasCollision = true,
    layer: TargetLayer = 'shell'
  ): void => {
    if (z1 - z0 <= 0.05 || y1 - y0 <= 0.01) return;
    const segs = Math.max(1, Math.round((z1 - z0) / 3.0));
    for (let i = 0; i < segs; i++) {
      const za = z0 + ((z1 - z0) * i) / segs;
      const zb = z0 + ((z1 - z0) * (i + 1)) / segs;
      const xea = evaluateSingleArcFrontage(za).xBuildingEastWall;
      const xeb = evaluateSingleArcFrontage(zb).xBuildingEastWall;
      if (Math.min(xea, xeb) <= xWest + 0.05) continue;

      const showNorthCap = i === 0;
      const showSouthCap = i === segs - 1;
      const positions = new Float32Array([
        // Top (0..3)
        xWest, y1, za, xea, y1, za, xWest, y1, zb, xeb, y1, zb,
        // Bottom (4..7)
        xWest, y0, zb, xeb, y0, zb, xWest, y0, za, xea, y0, za,
        // East outer curved face (8..11)
        xea, y0, za, xeb, y0, zb, xea, y1, za, xeb, y1, zb,
        // West straight inner face (12..15)
        xWest, y0, zb, xWest, y0, za, xWest, y1, zb, xWest, y1, za,
        // North end cap (16..19)
        xWest, y0, za, xea, y0, za, xWest, y1, za, xea, y1, za,
        // South end cap (20..23)
        xeb, y0, zb, xWest, y0, zb, xeb, y1, zb, xWest, y1, zb,
      ]);
      const uvs = new Float32Array([
        0, 0, (xea - xWest) * 0.25, 0, 0, 1, (xeb - xWest) * 0.25, 1,
        0, 0, 1, 0, 0, 1, 1, 1,
        0, 0, 1, 0, 0, 1, 1, 1,
        0, 0, 1, 0, 0, 1, 1, 1,
        0, 0, 1, 0, 0, 1, 1, 1,
        0, 0, 1, 0, 0, 1, 1, 1,
      ]);
      const indices = [
        0, 2, 1, 1, 2, 3,
        4, 6, 5, 5, 6, 7,
        8, 10, 9, 9, 10, 11,
        12, 14, 13, 13, 14, 15,
        ...(showNorthCap ? [16, 18, 17, 17, 18, 19] : []),
        ...(showSouthCap ? [20, 22, 21, 21, 22, 23] : []),
      ];
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
      geo.setIndex(indices);
      geo.computeVertexNormals();
      emitRawGeo(geo, mat, y1 > 0.8, true, layer);

      if (hasCollision) {
        const minXe = Math.min(xea, xeb);
        const cz = (za + zb) * 0.5;
        const h = y1 - y0;
        const cy = (y0 + y1) * 0.5;
        if (minXe > xWest + 0.08) {
          ctx.physics.createStaticBox((xWest + minXe) * 0.5, cy, cz, minXe - xWest, h, zb - za);
        }
        const midXe = (xea + xeb) * 0.5;
        const chordLen = Math.hypot(xeb - xea, zb - za) + 0.06;
        const rotY = Math.atan2(xeb - xea, zb - za);
        const edgeStripW = Math.min(2.2, Math.max(0.6, (midXe - xWest) * 0.9));
        ctx.physics.createStaticBox(
          midXe - edgeStripW * 0.5 * Math.cos(rotY),
          cy,
          cz + edgeStripW * 0.5 * Math.sin(rotY),
          edgeStripW,
          h,
          chordLen,
          rotY
        );
      }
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
    layer: TargetLayer = 'shell',
    barredGround = false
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
        addRectBounds(s0, s1, y0, y1, fixedCoord - customHalfT, fixedCoord + customHalfT, pieceMat, collidable, layer, cast);
      } else {
        addRectBounds(fixedCoord - customHalfT, fixedCoord + customHalfT, y0, y1, s0, s1, pieceMat, collidable, layer, cast);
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
          const openSet = op.openPanes && op.openPanes.length > 0 ? new Set(op.openPanes) : null;
          const hasOpen = openSet !== null;
          emitPiece(a, b, yOpenBottom, yOpenBottom + 0.08, windowFrameMat, hasOpen, frameHalf, false);
          emitPiece(a, b, yOpenTop - 0.08, yOpenTop, windowFrameMat, hasOpen, frameHalf, false);
          for (let p = 0; p <= panes; p++) {
            const mp = a + ((b - a) * p) / panes;
            const touchesOpen = !!(openSet && (openSet.has(p) || openSet.has(p - 1)));
            emitPiece(mp - 0.04, mp + 0.04, yOpenBottom, yOpenTop, windowFrameMat, touchesOpen, frameHalf, false);
          }
          if (barredGround && !openSet) {
            // Horizontal protective security bars across ground-floor windows
            for (const barT of [0.22, 0.44, 0.66, 0.84]) {
              const by = yOpenBottom + (yOpenTop - yOpenBottom) * barT;
              emitPiece(a + 0.04, b - 0.04, by - 0.022, by + 0.022, ctx.materials.ironGateBlack, false, 0.03, false);
            }
          }
          if (!openSet) {
            emitPiece(a + 0.04, b - 0.04, yOpenBottom + 0.04, yOpenTop - 0.04, mainBlockGlass, true, 0.05, false);
          } else {
            for (let p = 0; p < panes; p++) {
              const p0 = a + ((b - a) * p) / panes;
              const p1 = a + ((b - a) * (p + 1)) / panes;
              if (openSet.has(p)) {
                const sashW = Math.min(0.28, (p1 - p0) * 0.18);
                emitPiece(p1 - sashW - 0.04, p1 - 0.04, yOpenBottom + 0.06, yOpenTop - 0.06, mainBlockGlass, true, 0.04, false);
                emitPiece(p1 - sashW - 0.06, p1 - sashW - 0.02, yOpenBottom + 0.06, yOpenTop - 0.06, windowFrameMat, true, frameHalf * 0.6, false);
              } else {
                emitPiece(p0 + 0.04, p1 - 0.04, yOpenBottom + 0.04, yOpenTop - 0.04, mainBlockGlass, true, 0.05, false);
              }
            }
          }
        }
      }
      cursor = Math.max(cursor, b);
    }
    if (spanEnd > cursor + 0.02) {
      emitPiece(cursor, spanEnd, yBase, yBase + wallHeight, mat, true);
    }
  };

  const addCurvedEastWallSegment = (
    zStart: number,
    zEnd: number,
    yBase: number,
    wallHeight: number,
    openings: WallOpening[],
    layer: TargetLayer = 'shell'
  ): void => {
    const xStart = evaluateSingleArcFrontage(zStart).xBuildingEastWall;
    const xEnd = evaluateSingleArcFrontage(zEnd).xBuildingEastWall;
    const dx = xEnd - xStart;
    const dz = zEnd - zStart;
    const L = Math.hypot(dx, dz);
    if (L < 0.05) return;
    const rotY = Math.atan2(dx, dz);
    const cosR = Math.cos(rotY);
    const sinR = Math.sin(rotY);
    const halfT = OUTER_WALL_THICK * 0.5;
    const wallCenterX = (xStart + xEnd) * 0.5 - halfT * cosR;
    const wallCenterZ = (zStart + zEnd) * 0.5 + halfT * sinR;

    const emitLocalBox = (
      localXOffset: number,
      y0: number,
      y1: number,
      s0: number,
      s1: number,
      thickX: number,
      mat: THREE.Material,
      collidable: boolean,
      cast?: boolean
    ) => {
      const len = s1 - s0;
      const h = y1 - y0;
      if (len <= 0.015 || h <= 0.015) return;
      const sMid = (s0 + s1) * 0.5 - L * 0.5;
      const wx = wallCenterX + localXOffset * cosR + sMid * sinR;
      const wz = wallCenterZ - localXOffset * sinR + sMid * cosR;
      addBox(wx, (y0 + y1) * 0.5, wz, thickX, h, len, mat, collidable, layer, 0, rotY, 0, cast);
    };

    const sorted = [...openings].sort((a, b) => a.from - b.from);
    let cursor = 0;

    for (const op of sorted) {
      const a = THREE.MathUtils.clamp((op.from - zStart) / dz, 0, 1) * L;
      const b = THREE.MathUtils.clamp((op.to - zStart) / dz, 0, 1) * L;
      if (a > cursor + 0.02) {
        emitLocalBox(0.02, yBase, yBase + wallHeight, cursor, a, OUTER_WALL_THICK + 0.04, extBeigePlasterMat, true);
      }
      if (b > a + 0.05) {
        const yOpenBottom = yBase + Math.max(0, op.bottomRelY);
        const yOpenTop = yBase + Math.min(wallHeight, op.topRelY);
        if (yOpenBottom > yBase + 0.02) emitLocalBox(-0.04, yBase, yOpenBottom, a, b, OUTER_WALL_THICK - 0.06, facadeCreamMat, true);
        if (yOpenTop < yBase + wallHeight - 0.02) emitLocalBox(-0.04, yOpenTop, yBase + wallHeight, a, b, OUTER_WALL_THICK - 0.06, facadeCreamMat, true);

        if (op.kind === 'window') {
          emitLocalBox(0.16, yOpenTop + 0.04, yOpenTop + 0.16, Math.max(0, a - 0.08), Math.min(L, b + 0.08), 0.36, chhajjaBeigeMat, false, true);
          const panes = op.panes ?? Math.max(2, Math.round((b - a) / 1.4));
          const frameThick = 0.16;
          const insetX = -0.05;
          const openSet = op.openPanes && op.openPanes.length > 0 ? new Set(op.openPanes) : null;
          const hasOpen = openSet !== null;

          emitLocalBox(insetX, yOpenBottom, yOpenBottom + 0.08, a, b, frameThick, windowFrameMat, hasOpen, false);
          emitLocalBox(insetX, yOpenTop - 0.08, yOpenTop, a, b, frameThick, windowFrameMat, hasOpen, false);
          for (let p = 0; p <= panes; p++) {
            const mp = a + ((b - a) * p) / panes;
            const touchesOpen = !!(openSet && (openSet.has(p) || openSet.has(p - 1)));
            emitLocalBox(insetX, yOpenBottom, yOpenTop, mp - 0.042, mp + 0.042, frameThick, windowFrameMat, touchesOpen, false);
          }
          if (!openSet) {
            emitLocalBox(insetX, yOpenBottom + 0.04, yOpenTop - 0.04, a + 0.04, b - 0.04, 0.08, mainBlockGlass, true, false);
          } else {
            for (let p = 0; p < panes; p++) {
              const p0 = a + ((b - a) * p) / panes;
              const p1 = a + ((b - a) * (p + 1)) / panes;
              if (openSet.has(p)) {
                const sashW = Math.min(0.28, (p1 - p0) * 0.18);
                emitLocalBox(insetX, yOpenBottom + 0.06, yOpenTop - 0.06, p1 - sashW - 0.04, p1 - 0.04, 0.06, mainBlockGlass, true, false);
                emitLocalBox(insetX, yOpenBottom + 0.06, yOpenTop - 0.06, p1 - sashW - 0.06, p1 - sashW - 0.02, frameThick * 0.65, windowFrameMat, true, false);
              } else {
                emitLocalBox(insetX, yOpenBottom + 0.04, yOpenTop - 0.04, p0 + 0.04, p1 - 0.04, 0.08, mainBlockGlass, true, false);
              }
            }
          }
        }
      }
      cursor = Math.max(cursor, b);
    }
    if (L > cursor + 0.02) {
      emitLocalBox(0.02, yBase, yBase + wallHeight, cursor, L, OUTER_WALL_THICK + 0.04, extBeigePlasterMat, true);
    }
  };

  // =========================================================================
  // 1. FOUNDATION SKIRT & FULL GROUND SLAB (G = 0.60m) + CURVED EAST PORTICO
  // =========================================================================
  addRectBounds(B_MIN_X, 0.0, 0.0, PLINTH_Y, B_MIN_Z, B_MAX_Z, ctx.materials.academicCornice, false, 'shell');
  addCurvedEastSlabSpan(0.0, B_MIN_Z, B_MAX_Z, 0.0, PLINTH_Y, ctx.materials.academicCornice, true, 'shell');

  // Walkable Continuous Ground Circulation Slab across entire footprint (y = 0.60m)
  addRectBounds(B_MIN_X, 0.0, SLAB_THICK, PLINTH_Y, B_MIN_Z, B_MAX_Z, corridorFloorMat, true, 'shell');
  addCurvedEastSlabSpan(0.0, B_MIN_Z, B_MAX_Z, SLAB_THICK, PLINTH_Y, corridorFloorMat, true, 'shell');

  // Curved East Entrance Canopy Portico (Z = -73.6..-62.4, X = 7.20 -> 13.45, top y = 8.20m flush with 2F)
  const PORTICO_WALL_X = EAST_WALL_CENTER_X; // ~7.20m
  const PORTICO_PODIUM_EAST_X = 7.65;
  const PORTICO_STEPS_EAST_X = 8.35;
  const PORTICO_CANOPY_EAST_X = MAIN_BLOCK_ARC_CONFIG.porticoMaxX; // 13.45
  const PORTICO_MIN_Z = B_CENTER_Z - 5.5; // -73.5
  const PORTICO_MAX_Z = B_CENTER_Z + 5.5; // -62.5
  const floor2Y = PLINTH_Y + 2 * FLOOR_HEIGHT; // 8.20m
  const pillarH = floor2Y - SLAB_THICK;

  addRectBounds(PORTICO_WALL_X - 0.15, PORTICO_PODIUM_EAST_X, 0.0, PLINTH_Y, PORTICO_MIN_Z, PORTICO_MAX_Z, ctx.materials.concrete, true, 'shell');
  for (let s = 0; s < 4; s++) {
    const x1 = PORTICO_PODIUM_EAST_X + (s + 1) * 0.175;
    const x0 = PORTICO_PODIUM_EAST_X + s * 0.175;
    addRectBounds(x0, x1, 0.0, PLINTH_Y - s * 0.145, PORTICO_MIN_Z + 0.5, B_CENTER_Z - 1.2, exteriorGraniteStepMat, false, 'shell');
  }
  const eastPitch = Math.atan2(0.58, 0.7);
  createZRotatedStaticBox(ctx.physics, (PORTICO_PODIUM_EAST_X + PORTICO_STEPS_EAST_X) * 0.5 + 0.06, 0.3, B_CENTER_Z - 3.1, Math.hypot(0.7, 0.58) + 0.1, 0.2, 4.6, -eastPitch);

  // Accessible concrete ramp + stainless railings (south half of canopy bay)
  {
    const rMinZ = B_CENTER_Z - 1.2;
    const rMaxZ = PORTICO_MAX_Z - 0.4;
    const rRun = rMaxZ - rMinZ;
    const rRise = PLINTH_Y - 0.025;
    const rPitch = Math.atan2(rRise, rRun);
    const rLen = Math.hypot(rRun, rRise) + 0.06;
    const rMidZ = (rMinZ + rMaxZ) * 0.5;
    const rMidY = 0.025 + rRise * 0.5;
    addBox((PORTICO_PODIUM_EAST_X + PORTICO_STEPS_EAST_X) * 0.5, rMidY - 0.06 * Math.cos(rPitch), rMidZ - 0.06 * Math.sin(rPitch), 0.7, 0.12, rLen, ctx.materials.concrete, true, 'shell', 0, 0, rPitch);
    const railX = PORTICO_STEPS_EAST_X - 0.04;
    for (const rz of [rMinZ + 0.15, rMidZ, rMaxZ - 0.15]) {
      const t = (rMaxZ - rz) / rRun;
      const baseY = 0.025 + rRise * THREE.MathUtils.clamp(t, 0, 1);
      ctx.enqueueStatic(new THREE.CylinderGeometry(0.02, 0.02, 0.9, 8), ctx.materials.chromeStrut, true, true, new THREE.Matrix4().makeTranslation(railX, baseY + 0.45, rz));
    }
    addBox(railX, rMidY + 0.88, rMidZ, 0.044, 0.044, rLen - 0.12, ctx.materials.chromeStrut, false, 'shell', 0, 0, rPitch);
  }

  for (const pz of [PORTICO_MIN_Z + 0.9, PORTICO_MAX_Z - 0.9]) {
    addBox(13.06, pillarH * 0.5, pz, 0.68, pillarH, 0.68, brownStonePillarMat, true, 'shell');
    addBox(PORTICO_WALL_X + 0.25, pillarH * 0.5, pz, 0.52, pillarH, 0.64, brownStonePillarMat, true, 'shell');
  }

  // East Canopy Slab & 2F Terrace Parapets (upper group so ground-floor top-down view cuts away cleanly)
  addRectBounds(PORTICO_WALL_X, PORTICO_CANOPY_EAST_X, floor2Y - SLAB_THICK, floor2Y, PORTICO_MIN_Z, PORTICO_MAX_Z, extBeigePlasterMat, true, 'upper');
  addRectBounds(PORTICO_WALL_X, PORTICO_CANOPY_EAST_X - 0.02, floor2Y - SLAB_THICK - 0.015, floor2Y - SLAB_THICK, PORTICO_MIN_Z + 0.04, PORTICO_MAX_Z - 0.04, canopySoffitMat, false, 'upper');
  addRectBounds(PORTICO_CANOPY_EAST_X - 0.24, PORTICO_CANOPY_EAST_X, floor2Y, floor2Y + 1.08, PORTICO_MIN_Z, PORTICO_MAX_Z, extBeigePlasterMat, true, 'upper');
  addRectBounds(PORTICO_WALL_X, PORTICO_CANOPY_EAST_X, floor2Y, floor2Y + 1.08, PORTICO_MIN_Z, PORTICO_MIN_Z + 0.24, extBeigePlasterMat, true, 'upper');
  addRectBounds(PORTICO_WALL_X, PORTICO_CANOPY_EAST_X, floor2Y, floor2Y + 1.08, PORTICO_MAX_Z - 0.24, PORTICO_MAX_Z, extBeigePlasterMat, true, 'upper');

  const canopyMidX = (PORTICO_STEPS_EAST_X + PORTICO_CANOPY_EAST_X) * 0.5;
  for (const [w, h, x, y, z, rotY] of [
    [4.4, 0.6, canopyMidX, floor2Y + 0.46, PORTICO_MIN_Z - 0.04, Math.PI],
    [4.4, 0.6, canopyMidX, floor2Y + 0.46, PORTICO_MAX_Z + 0.04, 0],
    [5.4, 0.7, PORTICO_CANOPY_EAST_X + 0.05, floor2Y + 0.46, B_CENTER_Z, Math.PI / 2],
  ] as [number, number, number, number, number, number][]) {
    const signM = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h),
      ctx.createSignMaterial(refinedMainBlockSignTex, false, 0.22)
    );
    signM.rotation.y = rotY;
    signM.position.set(x, y, z);
    ctx.group.add(signM);
    ctx.disposables.push(signM.geometry);
  }

  // =========================================================================
  // 2. ENTRANCE-FACING NORTH SIDE ELEVATION (Z = -91.0, FACING PG BLOCK ROAD)
  //    Matches user reference features across G, 1F & 2F:
  //    - Cream & beige 3-storey elevation
  //    - Prominent vertical full-height beige architectural columns
  //    - Recessed open 1F & 2F corridors with railings behind the columns
  //    - Central tall reddish-brown grid glazing aligned over Central Gate (X = -11.0)
  //    - Metal grille gates, flat canopy + blue MAIN BLOCK sign, granite steps & steel rails
  //    - Ground-floor horizontally barred windows & narrow vertical forecourt trees
  // =========================================================================
  const SIDE_WALL_Z = B_MIN_Z; // -91.0 (flush North face!)
  const GRID_MIN_X = CENTRAL_GATE_X - 3.8; // -14.8
  const GRID_MAX_X = CENTRAL_GATE_X + 3.8; // -7.2
  const CORRIDOR_RECESS_Z = SIDE_WALL_Z + 1.55; // -89.45 (1F & 2F recessed open corridors)

  // Prominent Full-Height Vertical Architectural Columns framing bays across the entire North facade
  const colPositionsX = [-31.5, -26.5, -21.5, -16.5, GRID_MIN_X - 0.35, GRID_MAX_X + 0.35, -3.0, 2.0, 6.8, EAST_WALL_NORTH_X - 0.35];
  for (const cx of colPositionsX) {
    // Ground segment stays solid; upper column rises continuously to rooftop fascia
    addRectBounds(cx - 0.32, cx + 0.32, 0.0, PLINTH_Y + FLOOR_HEIGHT, SIDE_WALL_Z - 0.25, SIDE_WALL_Z + 0.42, extBeigePlasterMat, true, 'shell');
    addRectBounds(cx - 0.32, cx + 0.32, PLINTH_Y + FLOOR_HEIGHT, ROOF_Y + 1.1, SIDE_WALL_Z - 0.25, SIDE_WALL_Z + 0.42, extBeigePlasterMat, true, 'upper');
  }

  // Ground Floor North Facade Wall (barred windows flanking Central Grille Gate at X = -13.4 .. -8.6)
  addWallWithOpenings(
    'X',
    SIDE_WALL_Z + OUTER_WALL_THICK * 0.5,
    B_MIN_X,
    EAST_WALL_NORTH_X,
    PLINTH_Y,
    FLOOR_HEIGHT - SLAB_THICK,
    OUTER_WALL_THICK,
    facadeCreamMat,
    [
      { from: -30.5, to: -27.5, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
      { from: -25.5, to: -22.5, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
      { from: -20.5, to: -17.5, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
      { from: GRID_MIN_X + 1.4, to: GRID_MAX_X - 1.4, bottomRelY: 0.0, topRelY: 3.15, kind: 'door' }, // Central Side Gate
      { from: -6.0, to: -3.6, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
      { from: -2.0, to: 1.0, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
      { from: 3.0, to: 6.0, bottomRelY: 0.95, topRelY: 2.8, kind: 'window', panes: 2 },
    ],
    'shell',
    true // horizontal/vertical bars on ground windows
  );

  // Twin Open Metal Grille Gate Leaves flanking Central Side Entrance (leaves 3.2m central passage clear)
  for (const [gx0, gx1] of [
    [CENTRAL_GATE_X - 2.4, CENTRAL_GATE_X - 1.6],
    [CENTRAL_GATE_X + 1.6, CENTRAL_GATE_X + 2.4],
  ]) {
    const midX = (gx0 + gx1) * 0.5;
    addRectBounds(gx0, gx0 + 0.05, PLINTH_Y, PLINTH_Y + 3.05, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.1, ctx.materials.ironGateBlack, true, 'shell');
    addRectBounds(gx1 - 0.05, gx1, PLINTH_Y, PLINTH_Y + 3.05, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.1, ctx.materials.ironGateBlack, true, 'shell');
    addRectBounds(gx0, gx1, PLINTH_Y, PLINTH_Y + 0.06, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.1, ctx.materials.ironGateBlack, false, 'shell');
    addRectBounds(gx0, gx1, PLINTH_Y + 1.4, PLINTH_Y + 1.47, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.1, ctx.materials.ironGateBlack, false, 'shell');
    addRectBounds(gx0, gx1, PLINTH_Y + 2.98, PLINTH_Y + 3.06, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.1, ctx.materials.ironGateBlack, false, 'shell');
    for (let b = 1; b <= 4; b++) {
      const bx = gx0 + ((gx1 - gx0) * b) / 5;
      addRectBounds(bx - 0.02, bx + 0.02, PLINTH_Y + 0.04, PLINTH_Y + 3.0, SIDE_WALL_Z, SIDE_WALL_Z + 0.06, ctx.materials.ironGateBlack, false, 'shell');
    }
    addRectBounds(midX - 0.03, midX + 0.03, PLINTH_Y + 1.1, PLINTH_Y + 1.4, SIDE_WALL_Z - 0.05, SIDE_WALL_Z + 0.11, ctx.materials.chromeStrut, false, 'shell');
  }
  addRectBounds(CENTRAL_GATE_X - 2.4, CENTRAL_GATE_X + 2.4, PLINTH_Y + 3.05, PLINTH_Y + 3.16, SIDE_WALL_Z - 0.05, SIDE_WALL_Z + 0.12, ctx.materials.ironGateBlack, false, 'shell');

  // North Central Canopy (X = -15.0..-7.0, projecting to Z = -93.8) + Blue MAIN BLOCK Sign + Granite Steps + Handrails
  const N_CANOPY_Z = SIDE_WALL_Z - 2.6; // -93.6
  addRectBounds(GRID_MIN_X - 0.2, GRID_MAX_X + 0.2, PLINTH_Y + 3.25, PLINTH_Y + 3.65, N_CANOPY_Z, SIDE_WALL_Z, extBeigePlasterMat, true, 'shell');
  addRectBounds(GRID_MIN_X - 0.3, GRID_MAX_X + 0.3, PLINTH_Y + 3.55, PLINTH_Y + 3.74, N_CANOPY_Z - 0.12, SIDE_WALL_Z, chhajjaBeigeMat, false, 'shell');
  const northSignM = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 0.72),
    ctx.createSignMaterial(refinedMainBlockSignTex, false, 0.22)
  );
  northSignM.rotation.y = Math.PI;
  northSignM.position.set(CENTRAL_GATE_X, PLINTH_Y + 3.92, N_CANOPY_Z - 0.06);
  ctx.group.add(northSignM);
  ctx.disposables.push(northSignM.geometry);

  // North Entrance Steps (-93.4..-91.0) + Stainless-Steel Tubular Handrails (left, center, right)
  addRectBounds(CENTRAL_GATE_X - 3.0, CENTRAL_GATE_X + 3.0, 0.0, PLINTH_Y, SIDE_WALL_Z - 1.2, SIDE_WALL_Z, ctx.materials.concrete, true, 'shell');
  for (let s = 0; s < 4; s++) {
    const z0 = SIDE_WALL_Z - 1.2 - (s + 1) * 0.3;
    const z1 = SIDE_WALL_Z - 1.2 - s * 0.3;
    addRectBounds(CENTRAL_GATE_X - 2.8, CENTRAL_GATE_X + 2.8, 0.0, PLINTH_Y - s * 0.145, z0, z1, exteriorGraniteStepMat, false, 'shell');
  }
  const nStepPitch = Math.atan2(0.58, 1.2);
  addBox(CENTRAL_GATE_X, 0.3, SIDE_WALL_Z - 1.8, 5.6, 0.2, Math.hypot(1.2, 0.58) + 0.1, ctx.materials.concrete, true, 'shell', 0, 0, nStepPitch, false);
  for (const hx of [CENTRAL_GATE_X - 2.75, CENTRAL_GATE_X, CENTRAL_GATE_X + 2.75]) {
    addBox(hx, 0.6 + 0.45, SIDE_WALL_Z - 1.2, 0.044, 0.9, 0.044, ctx.materials.chromeStrut, false, 'shell');
    addBox(hx, 0.04 + 0.45, SIDE_WALL_Z - 2.35, 0.044, 0.9, 0.044, ctx.materials.chromeStrut, false, 'shell');
    addBox(hx, 0.32 + 0.88, SIDE_WALL_Z - 1.78, 0.044, 0.044, Math.hypot(1.2, 0.58), ctx.materials.chromeStrut, false, 'shell', 0, 0, nStepPitch);
  }

  // 1F & 2F Side Elevation Features: Central Reddish-Brown Grid Glazing + Recessed Flanking Open Corridors w/ Railings
  // Central tall reddish-brown grid-pattern glazing spanning 1F & 2F above canopy (y = 4.40 .. 11.80)
  addRectBounds(GRID_MIN_X, GRID_MAX_X, PLINTH_Y + FLOOR_HEIGHT, ROOF_Y - 0.15, SIDE_WALL_Z + 0.02, SIDE_WALL_Z + 0.12, mainBlockGlass, true, 'upper');
  const gridCols = 5;
  const gridRows = 6;
  for (let gc = 0; gc <= gridCols; gc++) {
    const gx = GRID_MIN_X + ((GRID_MAX_X - GRID_MIN_X) * gc) / gridCols;
    addRectBounds(gx - 0.06, gx + 0.06, PLINTH_Y + FLOOR_HEIGHT, ROOF_Y - 0.1, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.16, reddishGridFrameMat, false, 'upper');
  }
  for (let gr = 0; gr <= gridRows; gr++) {
    const gy = PLINTH_Y + FLOOR_HEIGHT + ((ROOF_Y - (PLINTH_Y + FLOOR_HEIGHT)) * gr) / gridRows;
    addRectBounds(GRID_MIN_X, GRID_MAX_X, gy - 0.06, gy + 0.06, SIDE_WALL_Z - 0.04, SIDE_WALL_Z + 0.16, reddishGridFrameMat, false, 'upper');
  }

  // Recessed Open 1F & 2F Corridors behind the front vertical columns (West wing & East wing flanking center grid)
  for (const lvl of [1, 2]) {
    const fy = PLINTH_Y + lvl * FLOOR_HEIGHT;
    for (const [wMinX, wMaxX] of [
      [B_MIN_X, GRID_MIN_X - 0.25],
      [GRID_MAX_X + 0.25, EAST_WALL_NORTH_X - 0.25],
    ]) {
      // Corridor recessed slab edge projecting to columns + low parapet + steel rail + back cream interior wall
      addRectBounds(wMinX, wMaxX, fy - SLAB_THICK, fy, SIDE_WALL_Z, CORRIDOR_RECESS_Z + 0.2, facadeCreamMat, true, 'upper');
      addRectBounds(wMinX, wMaxX, fy, fy + 0.78, SIDE_WALL_Z + 0.1, SIDE_WALL_Z + 0.3, facadeCreamMat, true, 'upper');
      addRectBounds(wMinX, wMaxX, fy + 0.96, fy + 1.04, SIDE_WALL_Z + 0.15, SIDE_WALL_Z + 0.24, handrailMat, false, 'upper');
      addRectBounds(wMinX, wMaxX, fy, fy + FLOOR_HEIGHT - SLAB_THICK, CORRIDOR_RECESS_Z, CORRIDOR_RECESS_Z + 0.28, facadeCreamMat, true, 'upper');
    }
  }

  // Realistic Narrow Vertical Ashoka-Style Foliage Trees flanking North Forecourt (leaving center sightline clear)
  const northForecourtTrees: [number, number, number][] = [
    [-29.5, -101.0, 1.05], [-23.5, -101.0, 1.15], [-18.2, -99.5, 0.95],
    [-4.2, -99.5, 1.0], [2.2, -101.0, 1.12], [8.5, -100.5, 1.08],
  ];
  for (let ti = 0; ti < northForecourtTrees.length; ti++) {
    const [tx, tz, sc] = northForecourtTrees[ti];
    ctx.physics.createStaticCylinder(tx, 1.8 * sc, tz, 3.6 * sc, 0.18);
    ctx.enqueueStatic(new THREE.CylinderGeometry(0.1 * sc, 0.17 * sc, 2.5 * sc, 8), brownStonePillarMat, true, true, new THREE.Matrix4().makeTranslation(tx, 1.25 * sc, tz));
    // Slender multi-cluster organic columnar crown instead of primitive geometric cones
    const crownTiers: [number, number, number, number, number][] = [
      [2.5 * sc, 0.0, 0.0, 0.72 * sc, 1.25],
      [3.3 * sc, 0.12, -0.1, 0.68 * sc, 1.35],
      [4.1 * sc, -0.1, 0.12, 0.62 * sc, 1.4],
      [4.9 * sc, 0.08, 0.08, 0.54 * sc, 1.4],
      [5.7 * sc, -0.06, -0.06, 0.44 * sc, 1.45],
      [6.4 * sc, 0.0, 0.0, 0.32 * sc, 1.5],
    ];
    for (let k = 0; k < crownTiers.length; k++) {
      const [cy, ox, oz, r, sy] = crownTiers[k];
      const ang = ti * 1.1 + k * 0.9;
      batchObj.position.set(tx + Math.cos(ang) * ox * sc, cy, tz + Math.sin(ang) * oz * sc);
      batchObj.rotation.set(0.08 * (k % 2), ang, 0.08 * ((k + 1) % 2));
      batchObj.scale.set(1, sy, 1);
      batchObj.updateMatrix();
      ctx.enqueueStatic(new THREE.DodecahedronGeometry(r, 0), ctx.materials.hedgeGreen, true, true, batchObj.matrix);
    }
  }
  batchObj.scale.set(1, 1, 1);

  // =========================================================================
  // 3. CONFIRMED GROUND-FLOOR CIRCULATION BLOCKOUT (Image 2 Layout)
  //    A: Curved East Main Entrance -> Flat Lobby
  //    B: Left (South) Passage -> Library-side Exit Doorway into Outside Gap
  //    C: Right (North) Curved Passage -> Connects Central North Gate & continues
  //    D: Central Gate (X=-11.0) <-> Aligned WIDE STAIRCASE (5.4m wide, X=-13.7..-8.3)
  //    E: Curved Continuation Past Central Gate -> Turns Inward -> Narrow Staircase
  //    Upper floors & undefined rooms remain clean structural massing only.
  // =========================================================================
  const WALL_H = FLOOR_HEIGHT - SLAB_THICK; // 3.52m
  const L_Y = PLINTH_Y;

  // Library-Facing South Wall (Z = -45.0) with open Left Passage Exit (-2.8 .. +1.2) -> steps into Outside Gap!
  addWallWithOpenings(
    'X',
    B_MAX_Z - OUTER_WALL_THICK * 0.5,
    B_MIN_X,
    EAST_WALL_SOUTH_X,
    L_Y,
    WALL_H,
    OUTER_WALL_THICK,
    extBeigePlasterMat,
    [
      { from: -2.8, to: 1.2, bottomRelY: 0.0, topRelY: 3.15, kind: 'door' }, // Library-Side Exit
    ],
    'shell'
  );
  // South Library Exit Granite Steps down to Outside Gap (-45.0..-43.8)
  for (let s = 0; s < 3; s++) {
    addRectBounds(-2.8, 1.2, 0.0, PLINTH_Y - s * 0.19, B_MAX_Z + s * 0.38, B_MAX_Z + (s + 1) * 0.38, exteriorGraniteStepMat, false, 'shell');
  }
  addBox(-0.8, 0.3, B_MAX_Z + 0.57, 4.0, 0.18, 1.28, ctx.materials.concrete, true, 'shell', 0, 0, -Math.atan2(0.57, 1.14));

  // West Back Facade (X = -32.0, solid ground blockout wall)
  addRectBounds(B_MIN_X, B_MIN_X + OUTER_WALL_THICK, L_Y, L_Y + WALL_H, B_MIN_Z, B_MAX_Z, extBeigePlasterMat, true, 'shell');

  // Curved East Ground Facade with central MAIN ENTRANCE opening (-72.6..-63.4 -> Z = -68.0)
  addCurvedEastWallSegment(B_MIN_Z, -82.5, L_Y, WALL_H, [{ from: -89.8, to: -84.0, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }], 'shell');
  addCurvedEastWallSegment(-82.5, -73.6, L_Y, WALL_H, [{ from: -82.3, to: -79.8, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 2, openPanes: [0] }], 'shell');
  addCurvedEastWallSegment(-73.6, -62.4, L_Y, WALL_H, [
    { from: -72.8, to: -71.2, bottomRelY: 0.4, topRelY: 3.1, kind: 'window', panes: 1 },
    { from: -70.8, to: -65.2, bottomRelY: 0.0, topRelY: 3.2, kind: 'door' }, // Main Curved Entrance Portal
    { from: -64.8, to: -63.2, bottomRelY: 0.4, topRelY: 3.1, kind: 'window', panes: 1 },
  ], 'shell');
  addCurvedEastWallSegment(-62.4, -53.2, L_Y, WALL_H, [{ from: -55.8, to: -53.3, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 2, openPanes: [1] }], 'shell');
  addCurvedEastWallSegment(-53.2, B_MAX_Z, L_Y, WALL_H, [{ from: -52.0, to: -46.2, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }], 'shell');

  // --- Interior Circulation Enclosures on Ground Floor (Culled at Distance) ---
  // 1) South-East Provisional Quadrant (East of Left Passage: X = +1.2..EastWall, Z = -63.0..-45.34)
  addCurvedEastSlabSpan(1.2, -62.8, B_MAX_Z - 0.34, L_Y, L_Y + WALL_H, provisionalInfillMat, true, 'interior');

  // 2) South-West Provisional Wing (West of Left Passage & South of Wide Staircase: X = -31.6..-2.8, Z = -63.0..-45.34)
  addRectBounds(B_MIN_X + 0.34, -2.8, L_Y, L_Y + WALL_H, -63.0, B_MAX_Z - 0.34, provisionalInfillMat, true, 'interior', false);

  // 3) Central West Wing partitions
  addRectBounds(-8.3, -1.8, L_Y, L_Y + WALL_H, -80.6, -73.0, provisionalInfillMat, true, 'interior', false);
  for (let c = 0; c < 4; c++) {
    const t0 = c / 4;
    const t1 = (c + 1) / 4;
    const z0 = -73.0 - t0 * 7.6;
    const z1 = -73.0 - t1 * 7.6;
    const xEnd0 = -1.8 - t0 * 4.5;
    const xEnd1 = -1.8 - t1 * 4.5;
    addRectBounds(-8.3, Math.max(-8.1, (xEnd0 + xEnd1) * 0.5), L_Y, L_Y + WALL_H, Math.min(z0, z1), Math.max(z0, z1), provisionalInfillMat, true, 'interior', false);
  }
  addCurvedEastSlabSpan(-7.2, B_MIN_Z + 0.34, -85.2, L_Y, L_Y + WALL_H, provisionalInfillMat, true, 'interior');
  addRectBounds(-28.4, -14.8, L_Y, L_Y + WALL_H, B_MIN_Z + 0.34, -85.2, provisionalInfillMat, true, 'interior', false);

  // 4) Central Wide Staircase (5.3m wide, X = -13.65..-8.35, Z = -80.2..-68.5, aligned with Central North Gate)
  const wideSteps = 18;
  const wStartZ = -80.2;
  const wEndZ = -68.5;
  const wRun = wEndZ - wStartZ;
  const wRise = FLOOR_HEIGHT;
  for (let i = 0; i < wideSteps; i++) {
    const z0 = wStartZ + (wRun * i) / wideSteps;
    const z1 = wStartZ + (wRun * (i + 1)) / wideSteps;
    const yTop = PLINTH_Y + (wRise * (i + 1)) / wideSteps;
    addRectBounds(CENTRAL_GATE_X - 2.65, CENTRAL_GATE_X + 2.65, PLINTH_Y, yTop, z0, z1, stairStepMat, false, 'interior', false);
  }
  const wPitch = Math.atan2(wRise, wRun);
  addBox(CENTRAL_GATE_X, PLINTH_Y + wRise * 0.5 - 0.1 * Math.cos(wPitch), (wStartZ + wEndZ) * 0.5, 5.3, 0.18, Math.hypot(wRun, wRise) + 0.1, stairStepMat, true, 'interior', 0, 0, -wPitch, false);
  addRectBounds(CENTRAL_GATE_X - 2.9, CENTRAL_GATE_X - 2.65, L_Y, L_Y + WALL_H, wStartZ, wEndZ + 2.0, facadeCreamMat, true, 'interior', false);
  addRectBounds(CENTRAL_GATE_X + 2.65, CENTRAL_GATE_X + 2.9, L_Y, L_Y + WALL_H, wStartZ, wEndZ + 2.0, facadeCreamMat, true, 'interior', false);

  // 5) Center Island Block separating Wide Staircase from West Corridor Turn & Narrow Staircase
  addRectBounds(-18.2, -13.9, L_Y, L_Y + WALL_H, -80.4, -63.0, provisionalInfillMat, true, 'interior', false);

  // 6) Secondary Narrower Staircase (2.6m wide, X = -24.4..-18.4, Z = -75.0..-72.4, NON-spiral straight provisional flight!)
  const narrowSteps = 14;
  const nStartX = -24.4;
  const nEndX = -18.4;
  const nRun = nEndX - nStartX;
  for (let i = 0; i < narrowSteps; i++) {
    const x0 = nStartX + (nRun * i) / narrowSteps;
    const x1 = nStartX + (nRun * (i + 1)) / narrowSteps;
    const yTop = PLINTH_Y + (FLOOR_HEIGHT * 0.5 * (i + 1)) / narrowSteps;
    addRectBounds(x0, x1, PLINTH_Y, yTop, -75.0, -72.4, stairStepMat, false, 'interior', false);
  }
  const nStairPitch = Math.atan2(FLOOR_HEIGHT * 0.5, nRun);
  addBox((nStartX + nEndX) * 0.5, PLINTH_Y + FLOOR_HEIGHT * 0.25 - 0.1 * Math.cos(nStairPitch), -73.7, Math.hypot(nRun, FLOOR_HEIGHT * 0.5) + 0.1, 0.18, 2.6, stairStepMat, true, 'interior', -nStairPitch, 0, 0, false);
  addRectBounds(-24.4, -18.2, L_Y, L_Y + WALL_H, -80.4, -75.1, provisionalInfillMat, true, 'interior', false);
  addRectBounds(-24.4, -18.2, L_Y, L_Y + WALL_H, -72.3, -63.0, provisionalInfillMat, true, 'interior', false);
  addRectBounds(B_MIN_X + 0.34, -28.4, L_Y, L_Y + WALL_H, -80.6, -63.0, provisionalInfillMat, true, 'interior', false);

  // =========================================================================
  // 4. COMPLETE G+2 UPPER ENVELOPE & ROOFTOP (1F=4.40m, 2F=8.20m, Roof=12.00m)
  //    Upper cutaway group allows instant inspection of Ground Circulation Plan,
  //    while gameplay keeps full solid G+2 building, curved bays & walkable rooftop!
  // =========================================================================
  for (const level of [1, 2, 3]) {
    const floorTopY = PLINTH_Y + level * FLOOR_HEIGHT; // 4.40, 8.20, 12.00
    const slabBotY = floorTopY - SLAB_THICK;
    const isRoof = level === 3;
    const mat = isRoof ? ctx.materials.avenueConcrete : corridorFloorMat;

    // 1F/2F/Roof main slabs (leaving clean stairwell cutout above Wide Staircase on 1F/2F, continuous roof except stair access cap)
    if (!isRoof) {
      addRectBounds(B_MIN_X, CENTRAL_GATE_X - 2.7, slabBotY, floorTopY, CORRIDOR_RECESS_Z, B_MAX_Z, mat, true, 'upper');
      addRectBounds(CENTRAL_GATE_X + 2.7, 0.0, slabBotY, floorTopY, CORRIDOR_RECESS_Z, B_MAX_Z, mat, true, 'upper');
      addRectBounds(CENTRAL_GATE_X - 2.7, CENTRAL_GATE_X + 2.7, slabBotY, floorTopY, CORRIDOR_RECESS_Z, wStartZ, mat, true, 'upper');
      addRectBounds(CENTRAL_GATE_X - 2.7, CENTRAL_GATE_X + 2.7, slabBotY, floorTopY, wEndZ, B_MAX_Z, mat, true, 'upper');
      addCurvedEastSlabSpan(0.0, CORRIDOR_RECESS_Z, B_MAX_Z, slabBotY, floorTopY, mat, true, 'upper');
    } else {
      addRectBounds(B_MIN_X, 0.0, slabBotY, floorTopY, B_MIN_Z, B_MAX_Z, mat, true, 'upper');
      addCurvedEastSlabSpan(0.0, B_MIN_Z, B_MAX_Z, slabBotY, floorTopY, mat, true, 'upper');
    }

    // Horizontal architectural stringcourse cornice belts
    addRectBounds(B_MIN_X - 0.14, EAST_WALL_NORTH_X + 0.14, slabBotY, floorTopY + 0.04, B_MIN_Z - 0.14, B_MIN_Z + 0.04, chhajjaBeigeMat, false, 'upper');
    addRectBounds(B_MIN_X - 0.14, EAST_WALL_SOUTH_X + 0.14, slabBotY, floorTopY + 0.04, B_MAX_Z - 0.04, B_MAX_Z + 0.14, chhajjaBeigeMat, false, 'upper');
    addRectBounds(B_MIN_X - 0.14, B_MIN_X + 0.04, slabBotY, floorTopY + 0.04, B_MIN_Z - 0.14, B_MAX_Z + 0.14, chhajjaBeigeMat, false, 'upper');

    const cSegs = 16;
    for (let cs = 0; cs < cSegs; cs++) {
      const cz0 = B_MIN_Z + ((B_MAX_Z - B_MIN_Z) * cs) / cSegs;
      const cz1 = B_MIN_Z + ((B_MAX_Z - B_MIN_Z) * (cs + 1)) / cSegs;
      const x0 = evaluateSingleArcFrontage(cz0).xBuildingEastWall;
      const x1 = evaluateSingleArcFrontage(cz1).xBuildingEastWall;
      const cLen = Math.hypot(x1 - x0, cz1 - cz0) + 0.04;
      const rotY = Math.atan2(x1 - x0, cz1 - cz0);
      addBox((x0 + x1) * 0.5 + 0.05 * Math.cos(rotY), (slabBotY + floorTopY + 0.04) * 0.5, (cz0 + cz1) * 0.5 - 0.05 * Math.sin(rotY), 0.24, SLAB_THICK + 0.04, cLen, chhajjaBeigeMat, false, 'upper', 0, rotY);
    }
  }

  // 1F & 2F Outer Walls (Curved East + Straight West & South + Rooftop Parapet at 12.00m)
  for (const level of [1, 2]) {
    const fY = PLINTH_Y + level * FLOOR_HEIGHT;
    const cH = FLOOR_HEIGHT - SLAB_THICK;

    // Curved East 1F & 2F Facade (preserving Balcony door onto 2F Portico Terrace!)
    addCurvedEastWallSegment(B_MIN_Z, -82.5, fY, cH, [{ from: -89.8, to: -84.0, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }], 'upper');
    addCurvedEastWallSegment(-82.5, -73.6, fY, cH, [{ from: -82.3, to: -79.8, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 2, openPanes: [0] }], 'upper');
    if (level === 2) {
      addCurvedEastWallSegment(-73.6, -62.4, fY, cH, [
        { from: -72.8, to: -70.8, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 1 },
        { from: -70.4, to: -65.6, bottomRelY: 0.0, topRelY: 2.9, kind: 'door' },
        { from: -65.2, to: -63.2, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 1 },
      ], 'upper');
    } else {
      addCurvedEastWallSegment(-73.6, -62.4, fY, cH, [
        { from: -72.8, to: -63.2, bottomRelY: 0.15, topRelY: 3.05, kind: 'window', panes: 5 },
      ], 'upper');
    }
    addCurvedEastWallSegment(-62.4, -53.2, fY, cH, [{ from: -55.8, to: -53.3, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 2, openPanes: [1] }], 'upper');
    addCurvedEastWallSegment(-53.2, B_MAX_Z, fY, cH, [{ from: -52.0, to: -46.2, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 }], 'upper');

    // West & South 1F/2F Facades
    addWallWithOpenings('Z', B_MIN_X + OUTER_WALL_THICK * 0.5, B_MIN_Z, B_MAX_Z, fY, cH, OUTER_WALL_THICK, extBeigePlasterMat, [
      { from: -86.5, to: -79.5, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
      { from: -72.0, to: -64.0, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
      { from: -57.0, to: -49.5, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
    ], 'upper');
    addWallWithOpenings('X', B_MAX_Z - OUTER_WALL_THICK * 0.5, B_MIN_X, EAST_WALL_SOUTH_X, fY, cH, OUTER_WALL_THICK, extBeigePlasterMat, [
      { from: -28.0, to: -20.0, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
      { from: -14.0, to: -6.0, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 4 },
      { from: 0.0, to: 6.5, bottomRelY: 0.95, topRelY: 2.85, kind: 'window', panes: 3 },
    ], 'upper');
  }

  // Rooftop Perimeter Parapets at ROOF_Y = 12.00m + Raised East Center Frieze w/ CVR COLLEGE OF ENGINEERING
  const roofParapetH = 1.1;
  const roofParapetTop = ROOF_Y + roofParapetH;
  const pThick = 0.28;
  addRectBounds(B_MIN_X, B_MIN_X + pThick, ROOF_Y, roofParapetTop, B_MIN_Z, B_MAX_Z, extBeigePlasterMat, true, 'upper');
  addRectBounds(B_MIN_X, EAST_WALL_NORTH_X, ROOF_Y, roofParapetTop, B_MIN_Z, B_MIN_Z + pThick, extBeigePlasterMat, true, 'upper');
  addRectBounds(B_MIN_X, EAST_WALL_SOUTH_X, ROOF_Y, roofParapetTop, B_MAX_Z - pThick, B_MAX_Z, extBeigePlasterMat, true, 'upper');

  const roofSegs = 16;
  for (let rs = 0; rs < roofSegs; rs++) {
    const rz0 = B_MIN_Z + ((B_MAX_Z - B_MIN_Z) * rs) / roofSegs;
    const rz1 = B_MIN_Z + ((B_MAX_Z - B_MIN_Z) * (rs + 1)) / roofSegs;
    const x0 = evaluateSingleArcFrontage(rz0).xBuildingEastWall;
    const x1 = evaluateSingleArcFrontage(rz1).xBuildingEastWall;
    const cLen = Math.hypot(x1 - x0, rz1 - rz0) + 0.04;
    const rotY = Math.atan2(x1 - x0, rz1 - rz0);
    const mx = (x0 + x1) * 0.5 - pThick * 0.5 * Math.cos(rotY);
    const mz = (rz0 + rz1) * 0.5 + pThick * 0.5 * Math.sin(rotY);
    addBox(mx, ROOF_Y + roofParapetH * 0.5, mz, pThick, roofParapetH, cLen, extBeigePlasterMat, true, 'upper', 0, rotY);
    addBox(mx, roofParapetTop + 0.05, mz, pThick + 0.1, 0.1, cLen + 0.04, chhajjaBeigeMat, false, 'upper', 0, rotY);
  }

  // Raised East center frieze panel & unobscured CVR COLLEGE OF ENGINEERING lettering
  addCurvedEastWallSegment(-77.5, -73.6, roofParapetTop, 0.95, [], 'upper');
  addCurvedEastWallSegment(-73.6, -62.4, roofParapetTop, 0.95, [], 'upper');
  addCurvedEastWallSegment(-62.4, -58.5, roofParapetTop, 0.95, [], 'upper');
  const roofSignM = new THREE.Mesh(
    new THREE.PlaneGeometry(10.0, 0.8),
    ctx.createSignMaterial(refinedRooflineSignTex, true, 0.28)
  );
  roofSignM.rotation.y = Math.PI / 2;
  roofSignM.position.set(evaluateSingleArcFrontage(B_CENTER_Z - 5.6).xBuildingEastWall + 0.14, roofParapetTop + 0.5, B_CENTER_Z);
  ctx.group.add(roofSignM);
  ctx.disposables.push(roofSignM.geometry);

  // Flush distance-culled interior group (corridor walls, stairs & provisional infill)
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
  // Main Block lobby interior is illuminated softly by CVRCampusMap's zero-cost radial ground pool & portico PointLight (saves 1 dynamic shader PointLight)
  interiorBatches.clear();

  return { interiorGroup };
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

function createXRotatedStaticBox(
  physics: PhysicsWorld,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  depth: number,
  rotationX: number
): void {
  const halfAngle = rotationX * 0.5;
  const { body } = physics.createStaticBox(x, y, z, width, height, depth);
  body.setRotation({ x: Math.sin(halfAngle), y: 0, z: 0, w: Math.cos(halfAngle) }, true);
}

function createPbrBrownStoneCladdingTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 512;
  const h = 512;
  const diff = document.createElement('canvas');
  diff.width = w;
  diff.height = h;
  const dCtx = diff.getContext('2d')!;
  const rough = document.createElement('canvas');
  rough.width = w;
  rough.height = h;
  const rCtx = rough.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d')!;

  dCtx.fillStyle = '#684c3d';
  dCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, w, h);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, w, h);

  const cols = 3;
  const rows = 5;
  const cw = w / cols;
  const rh = h / rows;
  const hsh = (n: number) => {
    const v = Math.sin(n * 19.37 + 4.13) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw;
      const y = r * rh;
      const t1 = hsh(r * 37 + c * 13);
      const t2 = hsh(r * 53 + c * 19);
      dCtx.fillStyle = `hsl(${22 + t1 * 7}, ${21 + t2 * 10}%, ${31 + t1 * 10}%)`;
      dCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      for (let v = 0; v < 4; v++) {
        const vx = x + 6 + hsh(r * 71 + c * 23 + v * 7) * (cw - 24);
        const vy = y + 8 + hsh(r * 83 + c * 31 + v * 11) * (rh - 18);
        dCtx.fillStyle = 'rgba(235, 212, 192, 0.08)';
        dCtx.fillRect(vx, vy, 22 + t2 * 24, 2);
      }
      dCtx.fillStyle = 'rgba(28, 18, 14, 0.34)';
      dCtx.fillRect(x, y + rh - 2, cw, 2);
      dCtx.fillRect(x + cw - 2, y, 2, rh);
      rCtx.fillStyle = t2 > 0.5 ? '#565656' : '#6c6c6c';
      rCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      bCtx.fillStyle = '#929292';
      bCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }
  const mkTex = (c: HTMLCanvasElement, isColor: boolean) => {
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(1, 2);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };
  return { map: mkTex(diff, true), roughnessMap: mkTex(rough, false), bumpMap: mkTex(bump, false) };
}

function createPbrArchitecturalPlasterTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const dCtx = diff.getContext('2d')!;
  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  dCtx.fillStyle = '#f2efe9';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const hsh = (n: number) => {
    const v = Math.sin(n * 17.13 + 9.41) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let i = 0; i < 120; i++) {
    const x = hsh(i * 5.1) * size;
    const y = hsh(i * 8.7) * size;
    const r = 18 + hsh(i * 12.3) * 46;
    dCtx.fillStyle = hsh(i * 15.9) > 0.5 ? 'rgba(130,118,98,0.035)' : 'rgba(255,255,255,0.035)';
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();
  }
  for (let i = 0; i < 2400; i++) {
    const x = hsh(i * 3.3) * size;
    const y = hsh(i * 7.7) * size;
    const lum = Math.floor(215 + hsh(i * 11.9) * 35);
    dCtx.fillStyle = `rgba(${lum},${lum - 2},${lum - 5},0.16)`;
    dCtx.fillRect(x, y, 2, 2);
    const bv = Math.floor(114 + hsh(i * 19.1) * 28);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }
  const mk = (c: HTMLCanvasElement, color: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(diff, true), roughnessMap: mk(rough, false), bumpMap: mk(bump, false) };
}

function createPbrInteriorTileTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const dCtx = diff.getContext('2d')!;
  const rough = document.createElement('canvas');
  rough.width = size;
  rough.height = size;
  const rCtx = rough.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  dCtx.fillStyle = '#ddd7ca';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#888888';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  const tiles = 4;
  const tw = size / tiles;
  const hsh = (n: number) => {
    const v = Math.sin(n * 21.7 + 3.1) * 43758.5453;
    return v - Math.floor(v);
  };
  for (let r = 0; r < tiles; r++) {
    for (let c = 0; c < tiles; c++) {
      const shade = Math.floor(216 + (hsh(r * 13 + c * 7) - 0.5) * 14);
      dCtx.fillStyle = `rgb(${shade + 3},${shade},${shade - 6})`;
      dCtx.fillRect(c * tw + 2, r * tw + 2, tw - 4, tw - 4);
      dCtx.strokeStyle = 'rgba(130, 124, 114, 0.45)';
      dCtx.lineWidth = 2;
      dCtx.strokeRect(c * tw, r * tw, tw, tw);
      bCtx.strokeStyle = '#505050';
      bCtx.lineWidth = 2;
      bCtx.strokeRect(c * tw, r * tw, tw, tw);
    }
  }
  const mk = (c: HTMLCanvasElement, color: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(2, 2);
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(diff, true), roughnessMap: mk(rough, false), bumpMap: mk(bump, false) };
}

function createRefinedMainBlockSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#1b4b94';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 6;
  ctx.strokeRect(6, 6, canvas.width - 12, canvas.height - 12);
  ctx.font = '900 108px "Arial Black", sans-serif';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = '6px';
  ctx.fillText('MAIN BLOCK', canvas.width / 2, canvas.height / 2 + 4);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createHighContrastRooflineSignTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 256;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.font = '900 96px "Arial Black", sans-serif';
  ctx.letterSpacing = '10px';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1a1e24';
  ctx.fillText('CVR COLLEGE OF ENGINEERING', canvas.width / 2 + 5, canvas.height / 2 + 7);
  ctx.strokeStyle = '#252930';
  ctx.lineWidth = 8;
  ctx.strokeText('CVR COLLEGE OF ENGINEERING', canvas.width / 2, canvas.height / 2);
  ctx.fillStyle = '#f4f6f8';
  ctx.fillText('CVR COLLEGE OF ENGINEERING', canvas.width / 2, canvas.height / 2);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

import * as THREE from 'three';
import { PhysicsWorld } from './PhysicsWorld';
import { EnvironmentalWind } from './EnvironmentalWind';
import { LIBRARY_LAYOUT_BOUNDS } from './CentralLibraryBuilder';

export interface LibraryFrontageContext {
  physics: PhysicsWorld;
  wind: EnvironmentalWind;
  group: THREE.Group;
  enqueueStatic: (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    matrix?: THREE.Matrix4
  ) => void;
  patchVegetationWindShader: (
    shader: THREE.WebGLProgramParametersWithUniforms,
    minLocalY: number,
    maxLocalY: number,
    ampScale: number
  ) => void;
  disposables: { dispose: () => void }[];
}

export interface LibraryGardenTreeConfig {
  x: number;
  y: number;
  z: number;
  variant: 1 | 2;
  scale: number;
  rotationY: number;
}

/** Raised garden terrace elevation (~3 ft / 0.91 m) above the central pedestrian passage. */
const GARDEN_ELEV_Y = 0.91;

/**
 * Authoritative mature realistic tree placements inside the raised Option C Library gardens.
 * Merged into the campus-wide InstancedMesh tree pass for zero extra draw calls.
 */
export function getLibraryGardenTreeConfigs(): LibraryGardenTreeConfig[] {
  return [
    // Front-left hero mature shade tree centered inside the raised circular masonry seating
    { x: 12.2, y: GARDEN_ELEV_Y, z: -15.0, variant: 2, scale: 1.42, rotationY: 1.35 },
    // Left garden supporting mature trees (well clear of Library walls, stairs & seating)
    { x: 3.2, y: GARDEN_ELEV_Y, z: -15.2, variant: 1, scale: 1.16, rotationY: 3.60 },
    { x: 7.4, y: GARDEN_ELEV_Y, z: -13.9, variant: 2, scale: 1.06, rotationY: 0.55 },
    // Right garden mature shade trees (raised terrace East of the 3.0m right-side exit passage)
    { x: 8.4, y: GARDEN_ELEV_Y, z: -29.6, variant: 1, scale: 1.24, rotationY: 2.15 },
    { x: 14.5, y: GARDEN_ELEV_Y, z: -29.3, variant: 2, scale: 1.16, rotationY: 4.80 },
  ];
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** Smooth S-curve boundary Z for the central pedestrian passage as X moves from steps (0.8) to road (18.8). */
function evalCentralPassageHalfZ(x: number): { zNorth: number; zSouth: number } {
  const t = THREE.MathUtils.clamp((x - 3.8) / 5.0, 0, 1);
  const s = t * t * (3 - 2 * t);
  const zNorth = THREE.MathUtils.lerp(-28.0, -25.5, s);
  const zSouth = THREE.MathUtils.lerp(-18.0, -20.5, s);
  return { zNorth, zSouth };
}

/**
 * Builds the raised (+0.91m / ~3ft) Left and Right Library gardens with realistic weathered masonry
 * retaining walls + top black-and-yellow curb coping, central ground-level interlocking paved passage,
 * flat unobstructed right-side exit passage, dark granite access staircase to the raised Left Garden,
 * and elevated circular tree seating.
 */
export function buildLibraryExpandedFrontage(ctx: LibraryFrontageContext): void {
  const { maxX: libEastX, minZ: libMinZ, bayMinZ, bayMaxZ, stepsBottomX } = LIBRARY_LAYOUT_BOUNDS;
  const spineCurbX = 18.8;
  const spineCurbInnerX = 18.58;
  const cross7SouthZ = -33.5;
  const cross8NorthZ = -11.0;

  // Raised Left Garden circular seating & access staircase bounds
  const seatX = 12.2;
  const seatZ = -15.0;
  const seatInnerR = 1.60;
  const seatOuterR = 2.30; // 4.60m outer diameter
  const stairX0 = seatX - 1.20; // 11.0
  const stairX1 = seatX + 1.20; // 13.4
  const stairStartZ = -20.5;
  const stairTopZ = -17.8; // 2.70m run + 0.50m top landing (-17.8..-17.3)

  const paverPbr = createRedGreyPaverTextures();
  const lawnPbr = createGardenLawnTextures();
  const masonryPbr = createWeatheredMasonryTextures();
  const soilTex = createDarkLoamTexture();
  const weatheredCurbTex = createWeatheredCurbTexture();
  const shrubTex = createShrubLeafTexture();

  ctx.disposables.push(
    paverPbr.map,
    paverPbr.roughnessMap,
    paverPbr.bumpMap,
    lawnPbr.map,
    lawnPbr.bumpMap,
    masonryPbr.map,
    masonryPbr.bumpMap,
    soilTex,
    weatheredCurbTex,
    shrubTex
  );

  const paverMat = new THREE.MeshStandardMaterial({
    map: paverPbr.map,
    roughnessMap: paverPbr.roughnessMap,
    bumpMap: paverPbr.bumpMap,
    bumpScale: 0.035,
    roughness: 0.85,
    metalness: 0.0,
  });

  const lawnMat = new THREE.MeshStandardMaterial({
    color: 0x5c893e,
    map: lawnPbr.map,
    bumpMap: lawnPbr.bumpMap,
    bumpScale: 0.022,
    roughness: 0.93,
    metalness: 0.0,
  });

  const soilMat = new THREE.MeshStandardMaterial({
    color: 0x4d3a29,
    map: soilTex,
    roughness: 0.97,
    metalness: 0.0,
  });

  const masonryMat = new THREE.MeshStandardMaterial({
    color: 0xbeb5a7,
    map: masonryPbr.map,
    bumpMap: masonryPbr.bumpMap,
    bumpScale: 0.032,
    roughness: 0.85,
    metalness: 0.02,
  });

  const copingStoneMat = new THREE.MeshStandardMaterial({
    color: 0xd5cec2,
    map: masonryPbr.map,
    roughness: 0.72,
    metalness: 0.03,
  });

  const plinthStoneMat = new THREE.MeshStandardMaterial({
    color: 0x3b3e44,
    roughness: 0.78,
    metalness: 0.04,
  });

  const stainlessSteelMat = new THREE.MeshStandardMaterial({
    color: 0xe2e7ec,
    roughness: 0.18,
    metalness: 0.90,
  });

  const lowCurbMat = new THREE.MeshStandardMaterial({
    map: weatheredCurbTex,
    roughness: 0.88,
    metalness: 0.0,
  });

  const shrubMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: shrubTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  shrubMat.customProgramCacheKey = () => 'libGardenShrubWind_u18a';
  shrubMat.onBeforeCompile = (shader) => {
    ctx.patchVegetationWindShader(shader, -0.32, 0.45, 0.022);
  };

  ctx.disposables.push(
    paverMat,
    lawnMat,
    soilMat,
    masonryMat,
    copingStoneMat,
    plinthStoneMat,
    stainlessSteelMat,
    lowCurbMat,
    shrubMat
  );

  // World-UV horizontal strip helper
  const emitXStrip = (
    x0: number,
    x1: number,
    segs: number,
    yTop: number,
    getZBounds: (x: number) => [number, number],
    mat: THREE.Material,
    uvScale: number
  ) => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const x = x0 + ((x1 - x0) * i) / segs;
      const [za, zb] = getZBounds(x);
      const zMin = Math.min(za, zb);
      const zMax = Math.max(za, zb);
      pos.push(x, yTop, zMin, x, yTop, zMax);
      norm.push(0, 1, 0, 0, 1, 0);
      uv.push(x * uvScale, zMin * uvScale, x * uvScale, zMax * uvScale);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    ctx.enqueueStatic(geo, mat, false, true);
  };

  const emitFlatRect = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yTop: number,
    mat: THREE.Material,
    uvScale: number
  ) => emitXStrip(x0, x1, 1, yTop, () => [z0, z1], mat, uvScale);

  const addTerrainBox = (minX: number, maxX: number, minY: number, maxY: number, minZ: number, maxZ: number) => {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    if (w <= 0.02 || h <= 0.02 || d <= 0.02) return;
    ctx.physics.createStaticBox((minX + maxX) * 0.5, (minY + maxY) * 0.5, (minZ + maxZ) * 0.5, w, h, d);
  };

  // =========================================================================
  // 1. RAISED LEFT GARDEN (+0.91m / ~3ft) WITH STAIRCASE ACCESS NOTCH
  // =========================================================================
  const leftSouthZ = cross8NorthZ - 0.16; // -11.16

  // West section beside South wing & granite steps (x = -3.0..+0.8, z = -18.0..-11.16)
  emitFlatRect(libEastX, stepsBottomX, bayMaxZ, leftSouthZ, GARDEN_ELEV_Y, lawnMat, 0.32);
  addTerrainBox(libEastX, stepsBottomX, 0, GARDEN_ELEV_Y, bayMaxZ, leftSouthZ);

  // Mid-West curved Left Garden section (x = 0.8..11.0)
  emitXStrip(stepsBottomX, stairX0, 14, GARDEN_ELEV_Y, (x) => [evalCentralPassageHalfZ(x).zSouth, leftSouthZ], lawnMat, 0.32);
  addTerrainBox(stepsBottomX, 3.8, 0, GARDEN_ELEV_Y, bayMaxZ, leftSouthZ);
  for (let i = 0; i < 6; i++) {
    const xa = 3.8 + (5.1 * i) / 6;
    const xb = 3.8 + (5.1 * (i + 1)) / 6;
    const zEdge = evalCentralPassageHalfZ((xa + xb) * 0.5).zSouth;
    addTerrainBox(xa, xb, 0, GARDEN_ELEV_Y, zEdge, leftSouthZ);
  }
  addTerrainBox(8.9, stairX0, 0, GARDEN_ELEV_Y, -20.5, leftSouthZ);

  // Staircase Corridor Back Landing + South Lawn (x = 11.0..13.4, notched cleanly at z >= -17.8)
  emitFlatRect(stairX0, stairX1, stairTopZ, seatZ - seatInnerR, GARDEN_ELEV_Y + 0.008, paverMat, 0.38);
  emitFlatRect(stairX0, stairX1, seatZ - seatInnerR, leftSouthZ, GARDEN_ELEV_Y, lawnMat, 0.32);
  addTerrainBox(stairX0, stairX1, 0, GARDEN_ELEV_Y, stairTopZ, leftSouthZ);

  // Front-East Left Garden section (x = 13.4..18.58, z = -20.5..-11.16)
  emitFlatRect(stairX1, spineCurbInnerX, -20.5, leftSouthZ, GARDEN_ELEV_Y, lawnMat, 0.32);
  addTerrainBox(stairX1, spineCurbInnerX, 0, GARDEN_ELEV_Y, -20.5, leftSouthZ);

  // Raised dark mulch bed along South Wing wall (-3.0..-1.7, z = -18.0..-12.0)
  emitFlatRect(libEastX, libEastX + 1.3, bayMaxZ + 0.1, -12.0, GARDEN_ELEV_Y + 0.007, soilMat, 0.45);

  // =========================================================================
  // 2. RAISED RIGHT GARDEN (+0.91m / ~3ft, East of 3.0m Right-Side Exit Passage)
  // =========================================================================
  const rightWestX = stepsBottomX + 3.07; // 3.87 (leaves x=0.8..3.8 completely open!)
  const rightNorthZ = cross7SouthZ + 0.22; // -33.28

  emitXStrip(rightWestX, spineCurbInnerX, 20, GARDEN_ELEV_Y, (x) => [rightNorthZ, evalCentralPassageHalfZ(x).zNorth], lawnMat, 0.32);
  for (let i = 0; i < 6; i++) {
    const xa = rightWestX + ((8.9 - rightWestX) * i) / 6;
    const xb = rightWestX + ((8.9 - rightWestX) * (i + 1)) / 6;
    const zEdge = evalCentralPassageHalfZ((xa + xb) * 0.5).zNorth;
    addTerrainBox(xa, xb, 0, GARDEN_ELEV_Y, rightNorthZ, zEdge);
  }
  addTerrainBox(8.9, spineCurbInnerX, 0, GARDEN_ELEV_Y, rightNorthZ, -25.5);

  // =========================================================================
  // 3. CENTRAL PEDESTRIAN PASSAGE, RIGHT EXIT PASSAGE & NW BORDER (Ground Level 0.024m)
  // =========================================================================
  // Central Interlocking Paved Approach (stays at existing ground elevation 0.024m!)
  emitXStrip(
    stepsBottomX,
    spineCurbX + 0.25,
    24,
    0.024,
    (x) => {
      const { zNorth, zSouth } = evalCentralPassageHalfZ(x);
      return [zNorth, zSouth];
    },
    paverMat,
    0.38
  );

  // Right-Side Exit Passage (3.0m wide: x = 0.8..3.8, z = -33.5..-28.0, stays open & flat at 0.024m!)
  emitFlatRect(stepsBottomX, stepsBottomX + 3.0, cross7SouthZ - 0.1, bayMinZ + 0.05, 0.024, paverMat, 0.38);

  // NW Wing low building-side planter strip West of Right Exit Passage (stays low so exit stays roomy)
  emitFlatRect(libEastX, stepsBottomX, libMinZ, bayMinZ, 0.016, lawnMat, 0.32);
  emitFlatRect(libEastX, libEastX + 1.2, libMinZ + 0.1, bayMinZ - 0.1, 0.022, soilMat, 0.45);

  // =========================================================================
  // 4. RETAINING WALLS + WEATHERED BLACK-AND-YELLOW TOP CURBS
  // =========================================================================
  const wallThick = 0.22;
  const curbThick = 0.24;
  const plinthH = 0.12;
  const wallBodyH = 0.66; // 0.12 + 0.66 = 0.78m
  const topCurbH = 0.16;  // 0.78 + 0.16 = 0.94m (3cm above 0.91m grass!)
  const stripePeriod = 1.15;

  const emitRetainingSegment = (x0: number, z0: number, x1: number, z1: number, withCurb = true) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const yaw = Math.atan2(dx, dz);
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    const obj = new THREE.Object3D();

    const remapAlongUV = (geo: THREE.BufferGeometry, period: number) => {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = (pos.getZ(i) + len * 0.5) / period;
        const v = pos.getY(i) * 1.4 + pos.getX(i) * 0.9 + 0.5;
        uv.setXY(i, u, v);
      }
    };

    // 1) Dark stone base toe plinth (y = 0..0.12)
    const plinthGeo = new THREE.BoxGeometry(wallThick + 0.03, plinthH, len + 0.02);
    obj.position.set(cx, plinthH * 0.5, cz);
    obj.rotation.set(0, yaw, 0);
    obj.updateMatrix();
    ctx.enqueueStatic(plinthGeo, plinthStoneMat, true, true, obj.matrix);

    // 2) Weathered masonry retaining wall body (y = 0.12..0.78)
    const wallGeo = new THREE.BoxGeometry(wallThick, wallBodyH, len + 0.02);
    remapAlongUV(wallGeo, 1.8);
    obj.position.set(cx, plinthH + wallBodyH * 0.5, cz);
    obj.updateMatrix();
    ctx.enqueueStatic(wallGeo, masonryMat, true, true, obj.matrix);

    // 3) Weathered black-and-yellow curb coping crowning top edge (y = 0.78..0.94)
    if (withCurb) {
      const curbGeo = new THREE.BoxGeometry(curbThick, topCurbH, len + 0.03);
      const pos = curbGeo.attributes.position as THREE.BufferAttribute;
      const uv = curbGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const along = pos.getZ(i) + len * 0.5;
        const cross = (pos.getX(i) + pos.getY(i)) * 0.5;
        uv.setXY(i, along / stripePeriod, cross * 2.0 + 0.5);
      }
      obj.position.set(cx, plinthH + wallBodyH + topCurbH * 0.5, cz);
      obj.updateMatrix();
      ctx.enqueueStatic(curbGeo, lowCurbMat, true, true, obj.matrix);
    }

    // Solid retaining wall collider (0..0.94m)
    const totalH = withCurb ? plinthH + wallBodyH + topCurbH : plinthH + wallBodyH;
    const { body } = ctx.physics.createStaticBox(cx, totalH * 0.5, cz, curbThick, totalH, len + 0.02);
    body.setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }, true);
  };

  const emitSampledRetaining = (x0: number, x1: number, getZ: (x: number) => number) => {
    const segs = 12;
    for (let i = 0; i < segs; i++) {
      const xa = x0 + ((x1 - x0) * i) / segs;
      const xb = x0 + ((x1 - x0) * (i + 1)) / segs;
      emitRetainingSegment(xa, getZ(xa), xb, getZ(xb), true);
    }
  };

  // Low 14cm curb helper strictly for low NW Wing border strip
  const emitLowCurb = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const yaw = Math.atan2(dx, dz);
    const geo = new THREE.BoxGeometry(0.14, 0.14, len);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getZ(i) + len * 0.5) / stripePeriod, (pos.getX(i) + pos.getY(i)) + 0.5);
    }
    const obj = new THREE.Object3D();
    obj.position.set((x0 + x1) * 0.5, 0.07, (z0 + z1) * 0.5);
    obj.rotation.set(0, yaw, 0);
    obj.updateMatrix();
    ctx.enqueueStatic(geo, lowCurbMat, true, true, obj.matrix);
    const { body } = ctx.physics.createStaticBox((x0 + x1) * 0.5, 0.07, (z0 + z1) * 0.5, 0.14, 0.14, len);
    body.setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }, true);
  };

  // --- A. Left Garden Retaining Walls + Top Curbs ---
  // Retaining wall separating raised Left Garden from Library South granite steps (z = -18.0, x = -3.0..3.8)
  emitRetainingSegment(libEastX, bayMaxZ + wallThick * 0.5, 3.8, bayMaxZ + wallThick * 0.5);
  // Curved shoulder along Central Passage (x = 3.8..8.9)
  emitSampledRetaining(3.8, 8.9, (x) => evalCentralPassageHalfZ(x).zSouth + wallThick * 0.5);
  // North edge East & West of the 2.4m staircase opening (x = 8.9..11.0 and x = 13.4..18.58)
  emitRetainingSegment(8.9, -20.5 + wallThick * 0.5, stairX0, -20.5 + wallThick * 0.5);
  emitRetainingSegment(stairX1, -20.5 + wallThick * 0.5, spineCurbInnerX - wallThick * 0.4, -20.5 + wallThick * 0.5);
  // Cheek retaining walls enclosing both sides of the staircase cut (z = -20.5..-17.8)
  emitRetainingSegment(stairX0 - wallThick * 0.5, stairStartZ, stairX0 - wallThick * 0.5, stairTopZ);
  emitRetainingSegment(stairX1 + wallThick * 0.5, stairStartZ, stairX1 + wallThick * 0.5, stairTopZ);
  // South border along Cross-Road #8 & East border facing Spine Avenue
  emitRetainingSegment(libEastX, leftSouthZ, spineCurbInnerX - wallThick * 0.4, leftSouthZ);
  emitRetainingSegment(spineCurbInnerX - wallThick * 0.4, -20.5 + wallThick * 0.5, spineCurbInnerX - wallThick * 0.4, leftSouthZ);

  // --- B. Right Garden Retaining Walls + Top Curbs ---
  // Curved & straight South edge facing Central Passage (from exit passage east corner x=3.87 to Spine x=18.5)
  emitSampledRetaining(rightWestX, 8.9, (x) => evalCentralPassageHalfZ(x).zNorth - wallThick * 0.5);
  emitRetainingSegment(8.9, -25.5 - wallThick * 0.5, spineCurbInnerX - wallThick * 0.4, -25.5 - wallThick * 0.5);
  // West edge framing East side of the 3.0m Right-Side Exit Passage (keeps x=0.8..3.8 completely open!)
  emitRetainingSegment(rightWestX, bayMinZ, rightWestX, rightNorthZ);
  // North edge facing Cross-Road #7 & East edge facing Spine Avenue
  emitRetainingSegment(rightWestX, rightNorthZ, spineCurbInnerX - wallThick * 0.4, rightNorthZ);
  emitRetainingSegment(spineCurbInnerX - wallThick * 0.4, rightNorthZ, spineCurbInnerX - wallThick * 0.4, -25.5 - wallThick * 0.5);

  // --- C. NW Wing Low Planter Border (stays flat beside building so exit passage feels wide) ---
  emitLowCurb(libEastX, cross7SouthZ + 0.22, stepsBottomX - 0.08, cross7SouthZ + 0.22);
  emitLowCurb(stepsBottomX - 0.08, cross7SouthZ + 0.22, stepsBottomX - 0.08, bayMinZ);

  // =========================================================================
  // 5. NATURAL GRANITE STAIRCASE FROM CENTRAL PASSAGE TO RAISED LEFT GARDEN
  // =========================================================================
  buildGardenAccessStaircase(ctx, stairX0, stairX1, stairStartZ, stairTopZ, GARDEN_ELEV_Y, plinthStoneMat, stainlessSteelMat);

  // =========================================================================
  // 6. RAISED CIRCULAR MASONRY TREE SEATING (+0.91m BASE + 0.46m SITTING HEIGHT)
  // =========================================================================
  buildCircularTreeSeating(ctx, seatX, seatZ, GARDEN_ELEV_Y, seatInnerR, seatOuterR, masonryMat, copingStoneMat, plinthStoneMat, soilMat);

  // =========================================================================
  // 7. LUSH INSTANCED GARDEN SHRUBS (Raised Consistently with Garden Surfaces)
  // =========================================================================
  buildLibraryGardenShrubs(ctx, shrubMat, seatX, seatZ, seatOuterR);
}

function buildGardenAccessStaircase(
  ctx: LibraryFrontageContext,
  x0: number,
  x1: number,
  zBottom: number,
  zTop: number,
  topY: number,
  stepMat: THREE.Material,
  railMat: THREE.Material
): void {
  const width = x1 - x0; // 2.40m
  const cx = (x0 + x1) * 0.5;
  const run = zTop - zBottom; // 2.70m (ascending South +Z)
  const rise = topY - 0.024;
  const steps = 5;
  const treadD = run / steps;
  const stepRise = rise / steps;
  const obj = new THREE.Object3D();

  // Solid granite stepped treads (visually matching Library's dark granite entrance stairs)
  for (let s = 0; s < steps; s++) {
    const stepTopY = 0.024 + (s + 1) * stepRise;
    const szCenter = zBottom + (s + 0.5) * treadD;
    const geo = new THREE.BoxGeometry(width, stepTopY, treadD + 0.02);
    obj.position.set(cx, stepTopY * 0.5, szCenter);
    obj.rotation.set(0, 0, 0);
    obj.updateMatrix();
    ctx.enqueueStatic(geo, stepMat, true, true, obj.matrix);
  }

  // Smooth rotated Rapier ramp collider (zero catching while walking or sprinting up/down)
  const pitch = Math.atan2(rise, run);
  const rampLen = Math.hypot(run, rise) + 0.08;
  const pSin = Math.sin(pitch);
  const pCos = Math.cos(pitch);
  const { body } = ctx.physics.createStaticBox(
    cx,
    0.024 + rise * 0.5 - 0.1 * pCos,
    (zBottom + zTop) * 0.5 + 0.1 * pSin,
    width,
    0.2,
    rampLen
  );
  body.setRotation({ x: Math.sin(-pitch * 0.5), y: 0, z: 0, w: Math.cos(-pitch * 0.5) }, true);

  // Brushed stainless-steel side handrails along both sides of the garden access steps
  for (const rx of [x0 + 0.08, x1 - 0.08]) {
    for (const hOff of [0.88, 0.52]) {
      const railGeo = new THREE.CylinderGeometry(0.024, 0.024, rampLen, 8);
      railGeo.rotateX(Math.PI / 2);
      obj.position.set(rx, 0.024 + rise * 0.5 + hOff, (zBottom + zTop) * 0.5);
      obj.rotation.set(-pitch, 0, 0);
      obj.updateMatrix();
      ctx.enqueueStatic(railGeo, railMat, true, true, obj.matrix);
    }
    for (let p = 0; p < 3; p++) {
      const t = p / 2;
      const pz = THREE.MathUtils.lerp(zBottom + 0.12, zTop - 0.12, t);
      const basePy = THREE.MathUtils.lerp(0.024, topY, t);
      const postGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.88, 6);
      obj.position.set(rx, basePy + 0.44, pz);
      obj.rotation.set(0, 0, 0);
      obj.updateMatrix();
      ctx.enqueueStatic(postGeo, railMat, true, true, obj.matrix);
    }
  }
}

function buildCircularTreeSeating(
  ctx: LibraryFrontageContext,
  cx: number,
  cz: number,
  baseY: number,
  innerR: number,
  outerR: number,
  masonryMat: THREE.Material,
  copingMat: THREE.Material,
  plinthMat: THREE.Material,
  soilMat: THREE.Material
): void {
  const segs = 24;
  const obj = new THREE.Object3D();

  // Exposed dark natural garden soil bed slightly mounded around trunk inside raised seating ring
  const soilGeo = new THREE.CylinderGeometry(innerR - 0.16, innerR + 0.04, 0.16, 24);
  obj.position.set(cx, baseY + 0.08, cz);
  obj.rotation.set(0, 0, 0);
  obj.scale.set(1, 1, 1);
  obj.updateMatrix();
  ctx.enqueueStatic(soilGeo, soilMat, false, true, obj.matrix);

  // Comfortable 0.46m sitting height ABOVE the 0.91m raised garden surface (0.91m .. 1.37m)
  const midWallR = (innerR + outerR) * 0.5;
  const wallThick = outerR - innerR; // 0.70m

  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    const aMid = (a0 + a1) * 0.5;
    const arcChord = 2 * outerR * Math.sin(Math.PI / segs) + 0.025;
    const sx = cx + Math.cos(aMid) * midWallR;
    const sz = cz + Math.sin(aMid) * midWallR;
    const yaw = -aMid;

    // 1) Toe plinth (baseY + 0.00..0.08)
    obj.position.set(sx, baseY + 0.04, sz);
    obj.rotation.set(0, yaw, 0);
    obj.updateMatrix();
    ctx.enqueueStatic(new THREE.BoxGeometry(wallThick - 0.06, 0.08, arcChord * 0.94), plinthMat, true, true, obj.matrix);

    // 2) Weathered masonry wall (baseY + 0.08..0.40)
    obj.position.set(sx, baseY + 0.24, sz);
    obj.updateMatrix();
    ctx.enqueueStatic(new THREE.BoxGeometry(wallThick, 0.32, arcChord), masonryMat, true, true, obj.matrix);

    // 3) Stone coping bench top (baseY + 0.40..0.46)
    obj.position.set(sx, baseY + 0.43, sz);
    obj.updateMatrix();
    ctx.enqueueStatic(new THREE.BoxGeometry(wallThick + 0.06, 0.06, arcChord * 1.03), copingMat, true, true, obj.matrix);

    const { body } = ctx.physics.createStaticBox(sx, baseY + 0.23, sz, wallThick + 0.04, 0.46, arcChord);
    body.setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }, true);
  }
}

function buildLibraryGardenShrubs(
  ctx: LibraryFrontageContext,
  shrubMat: THREE.Material,
  seatX: number,
  seatZ: number,
  seatOuterR: number
): void {
  const { maxX: libEastX, minZ: libMinZ, maxZ: libMaxZ, bayMinZ, bayMaxZ, stepsBottomX } = LIBRARY_LAYOUT_BOUNDS;
  const shrubGeo = new THREE.DodecahedronGeometry(0.38, 1);
  shrubGeo.scale(1.16, 0.78, 1.16);

  interface ShrubNode {
    x: number;
    y: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    yaw: number;
    tint: number;
  }
  const nodes: ShrubNode[] = [];
  const palette = [0x4f842c, 0x3f6e24, 0x5c9635, 0x366220, 0x679e3c];

  const pushNode = (x: number, groundY: number, z: number, seed: number, scaleBase = 1.0) => {
    const r1 = hash01(seed * 13.7 + 1.1);
    const r2 = hash01(seed * 29.3 + 4.7);
    const r3 = hash01(seed * 41.9 + 9.2);
    const s = scaleBase * (0.76 + r1 * 0.46);
    nodes.push({
      x: x + (r2 - 0.5) * 0.22,
      y: groundY + 0.24 * s,
      z: z + (r3 - 0.5) * 0.22,
      sx: s * (0.95 + r2 * 0.25),
      sy: s * (0.82 + r3 * 0.24),
      sz: s * (0.95 + r1 * 0.25),
      yaw: r2 * Math.PI * 2,
      tint: palette[Math.floor(r3 * palette.length) % palette.length],
    });
  };

  // 1. NW Wing low border shrubs (ground level, west of exit passage)
  for (let z = libMinZ + 0.8; z <= bayMinZ - 0.7; z += 1.05) {
    pushNode(libEastX + 0.65, 0.02, z, z * 11.3, 0.92);
  }

  // 2. Left Garden South Wing wall shrubs (raised +0.91m)
  for (let z = bayMaxZ + 0.7; z <= libMaxZ - 0.6; z += 0.98) {
    pushNode(libEastX + 0.65, GARDEN_ELEV_Y, z, z * 17.9 + 3, 0.98);
  }

  // 3. Left Garden perimeter shrub clusters (keeping staircase spur x=10.2..14.1 & circular seating clear)
  for (let x = 1.6; x <= 17.8; x += 1.25) {
    if (Math.hypot(x - seatX, -11.9 - seatZ) > seatOuterR + 0.55) {
      pushNode(x, GARDEN_ELEV_Y, -11.9, x * 23.1, 0.95);
    }
    if (x < 10.2 || x > 14.1) {
      const bz = evalCentralPassageHalfZ(x).zSouth + 0.75;
      pushNode(x, GARDEN_ELEV_Y, bz, x * 19.7 + 7, 0.88);
    }
  }
  for (const [gx, gz, sc] of [
    [1.8, -14.0, 1.08],
    [5.4, -17.2, 1.04],
    [6.2, -12.6, 1.12],
    [8.8, -17.8, 0.96],
    [16.2, -14.4, 1.05],
    [17.2, -17.8, 0.98],
  ] as [number, number, number][]) {
    pushNode(gx, GARDEN_ELEV_Y, gz, gx * 7.1 + gz * 3.3, sc);
  }

  // 4. Right Garden perimeter & cluster shrubs (raised +0.91m, East of 3.0m exit passage)
  for (let x = stepsBottomX + 3.85; x <= 17.8; x += 1.22) {
    pushNode(x, GARDEN_ELEV_Y, -32.6, x * 31.3, 0.92);
    const nz = evalCentralPassageHalfZ(x).zNorth - 0.72;
    if (x >= 4.8) pushNode(x, GARDEN_ELEV_Y, nz, x * 13.9 + 5, 0.88);
  }
  for (let z = -31.8; z <= -27.2; z += 1.1) {
    pushNode(stepsBottomX + 3.85, GARDEN_ELEV_Y, z, z * 41.1, 0.9);
    pushNode(17.7, GARDEN_ELEV_Y, z, z * 27.7, 0.94);
  }
  for (const [gx, gz, sc] of [
    [6.2, -29.2, 1.04],
    [11.4, -30.5, 1.10],
    [11.8, -28.0, 0.98],
    [16.2, -31.2, 1.06],
  ] as [number, number, number][]) {
    pushNode(gx, GARDEN_ELEV_Y, gz, gx * 5.7 + gz * 2.9, sc);
  }

  const inst = new THREE.InstancedMesh(shrubGeo, shrubMat, nodes.length);
  inst.castShadow = false;
  inst.receiveShadow = true;
  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  nodes.forEach((n, idx) => {
    dummy.position.set(n.x, n.y, n.z);
    dummy.rotation.set(0, n.yaw, 0);
    dummy.scale.set(n.sx, n.sy, n.sz);
    dummy.updateMatrix();
    inst.setMatrixAt(idx, dummy.matrix);
    col.setHex(n.tint);
    inst.setColorAt(idx, col);
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.computeBoundingSphere();
  ctx.group.add(inst);
  ctx.disposables.push(shrubGeo, inst);
}

// --- Procedural PBR Canvas Textures ---

function createRedGreyPaverTextures(): {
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

  dCtx.fillStyle = '#5d5955';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);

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
        ? `rgb(${168 + jitter}, ${118 + jitter}, ${112 + jitter})`
        : `rgb(${150 + jitter}, ${149 + jitter}, ${144 + jitter})`;
      dCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
      rCtx.fillStyle = '#c4c4c4';
      rCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect(bx + 2, by + 2, rw - 4, rh - 4);
    }
  }

  for (let i = 0; i < 1800; i++) {
    const x = (i * 193) % size;
    const y = (i * 277) % size;
    dCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.03)' : 'rgba(255,250,240,0.025)';
    dCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(rCan);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;

  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, roughnessMap, bumpMap };
}

function createGardenLawnTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;
  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#4e7b35';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 5500; i++) {
    const x = (i * 173 + (i % 19) * 7) % size;
    const y = (i * 251 + (i % 13) * 11) % size;
    const tone = i % 5;
    dCtx.fillStyle =
      tone === 0 ? '#659445' : tone === 1 ? '#3f692a' : tone === 2 ? '#59873b' : tone === 3 ? '#719b4d' : '#4a6f33';
    dCtx.fillRect(x, y, 3, 2 + (i % 3));
    bCtx.fillStyle = tone % 2 === 0 ? '#9e9e9e' : '#585858';
    bCtx.fillRect(x, y, 2, 2);
  }

  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function createWeatheredMasonryTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;
  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#8b8378';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#404040';
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 4;
  const bw = size / cols;
  const bh = size / rows;
  for (let r = 0; r < rows; r++) {
    const xOff = (r % 2) * (bw * 0.5);
    for (let c = -1; c <= cols; c++) {
      const shade = ((r * 11 + c * 17) % 16) - 8;
      dCtx.fillStyle = `rgb(${178 + shade}, ${170 + shade}, ${156 + shade})`;
      dCtx.fillRect(c * bw + xOff + 2, r * bh + 2, bw - 4, bh - 4);
      bCtx.fillStyle = '#b8b8b8';
      bCtx.fillRect(c * bw + xOff + 2, r * bh + 2, bw - 4, bh - 4);
    }
  }
  for (let i = 0; i < 650; i++) {
    dCtx.fillStyle = i % 3 === 0 ? 'rgba(55,50,42,0.12)' : 'rgba(255,250,240,0.06)';
    dCtx.fillRect((i * 107) % size, (i * 181) % size, 3, 2);
  }

  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

function createDarkLoamTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4a3625';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 2400; i++) {
    const x = (i * 137) % size;
    const y = (i * 223) % size;
    ctx.fillStyle = i % 3 === 0 ? '#362619' : i % 3 === 1 ? '#5d4732' : '#6b553f';
    ctx.fillRect(x, y, 2 + (i % 2), 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWeatheredCurbTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#b49a56';
  ctx.fillRect(0, 0, 128, h);
  ctx.fillStyle = '#36383c';
  ctx.fillRect(128, 0, 128, h);
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,245,0.06)';
    ctx.fillRect((i * 71) % w, (i * 37) % h, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createShrubLeafTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#4c7c2c';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = (i * 67) % size;
    const y = (i * 103) % size;
    ctx.fillStyle = i % 3 === 0 ? '#65993b' : i % 3 === 1 ? '#396121' : '#588a34';
    ctx.fillRect(x, y, 3, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

import * as THREE from 'three';
import { PhysicsWorld } from './PhysicsWorld';
import { EnvironmentalWind } from './EnvironmentalWind';

export interface CSEWalkwayCellarContext {
  physics: PhysicsWorld;
  wind: EnvironmentalWind;
  group: THREE.Group;
  grassMaterial: THREE.MeshStandardMaterial;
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
  dynamicNightLights: { light: THREE.Light; maxIntensity: number }[];
  proximityNightLights?: {
    light: THREE.PointLight;
    baseIntensity: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    cellarOnly: boolean;
  }[];
  signEmissiveMats: { mat: THREE.MeshStandardMaterial; scale: number }[];
  disposables: { dispose: () => void }[];
}

export interface CSEWalkwayTreeConfig {
  x: number;
  y?: number;
  z: number;
  variant: 1 | 2;
  scale: number;
  rotationY: number;
}

/** Authoritative coordinates shared between CVRCampusMap terrain cutout, CSE Block, StaircaseFootIK & Cellar. */
export const CSE_PHASE_A_LAYOUT = {
  // Relocated CSE Block (+8.0m South)
  cseMinX: 34.0,
  cseMaxX: 118.0,
  cseMinZ: -24.0,
  cseMaxZ: -6.0,
  cseCenterX: 76.0,
  cseCenterZ: -15.0,

  // Middle Entrance (E) halfway along North wall
  midEntranceX: 76.0,
  midEntranceHalfW: 2.0, // 4.0m opening (x = 74.0..78.0)

  // Unified Spacious Pedestrian Walkway Plaza (CVR Park edge z=-40.0 to CSE Block z=-24.0)
  // Outer North & Inner South landscaped strips (2.25m each) border a 11.5m continuous paved central area
  walkStartX: 31.2,
  walkEndX: 118.0,
  walkMinZ: -37.75,
  walkMaxZ: -26.25,
  walkCenterZ: -32.0,
  stairCenterZ: -28.75, // Preserves cellar staircase alignment with Room 1 & CSE Block

  // Terrain Excavation Box (exact cutout in CVRCampusMap groundMesh & physics slab)
  excMinX: 117.8,
  excMaxX: 141.6,
  excMinZ: -31.0,
  excMaxZ: -6.6,

  // 21-Riser Descending Cellar Staircase (total drop 3.60m -> ~17.14cm per riser)
  stairWidthMinZ: -30.55,
  stairWidthMaxZ: -26.95, // 3.60m wide centered at z = -28.75
  stairTopApronX0: 118.0,
  stairUpperX0: 118.3,
  stairUpperX1: 121.8, // 10 risers * 0.35m = 3.50m (y: 0.00 -> -1.7143m)
  stairMidLandingX1: 123.15, // 1.35m mid-landing (y = -1.7143m)
  stairLowerX1: 127.0, // 11 risers * 0.35m = 3.85m (y: -1.7143 -> -3.600m)
  upperRisers: 10,
  lowerRisers: 11,
  midLandingY: -(10 / 21) * 3.6, // -1.714286m
  cellarFloorY: -3.6,
  cellarCeilingY: -0.3, // 3.30m clear headroom under 0.30m structural roof slab

  // Bottom Cellar Corridor & Two Same-Column Rooms on RIGHT (+Z South) side of Staircase
  corridorMinX: 127.0,
  corridorMaxX: 130.2, // 3.2m wide
  roomsMinX: 130.2,
  roomsMaxX: 141.2, // 11.0m wide column
  room1MinZ: -25.5,
  room1MaxZ: -16.25, // 9.25m deep
  room2MinZ: -16.0,
  room2MaxZ: -7.0, // 9.0m deep
} as const;

/**
 * Mature realistic trees along BOTH sides of the CSE Block walkway (keeps Spine entrance & Middle Entrance clear).
 * Merged into CVRCampusMap InstancedMesh trees for zero extra tree draw calls.
 */
export function getCSEWalkwayTreeConfigs(): CSEWalkwayTreeConfig[] {
  const treeXPositions = [38.0, 49.0, 60.0, 70.0, 82.0, 93.0, 104.0, 114.0];
  const configs: CSEWalkwayTreeConfig[] = [];
  treeXPositions.forEach((tx, idx) => {
    // North outer landscaped strip against CVR Park boundary (z = -38.85, inside -40.0..-37.75)
    configs.push({
      x: tx,
      z: -38.85,
      variant: idx % 2 === 0 ? 1 : 2,
      scale: 1.06 + (idx % 3) * 0.05,
      rotationY: ((idx * 1.47) % (Math.PI * 2)),
    });
    // South inner landscaped strip close to CSE Block wall (z = -25.12, inside -26.25..-24.0)
    configs.push({
      x: tx,
      z: -25.12,
      variant: idx % 2 === 0 ? 2 : 1,
      scale: 1.04 + ((idx + 1) % 3) * 0.05,
      rotationY: ((idx * 2.13 + 0.9) % (Math.PI * 2)),
    });
  });
  return configs;
}

/**
 * Builds the CSE Block tree-lined walkway, Middle Entrance (E) cross-spur, 21-riser descending
 * cellar staircase (17.14cm risers + mid-landing), and the two same-column underground rooms.
 */
export function buildCSEWalkwayAndCellar(ctx: CSEWalkwayCellarContext): void {
  const L = CSE_PHASE_A_LAYOUT;

  const walkTex = createWalkwayPaverTextures();
  const lawnTex = createWalkwayLawnTextures();
  const weatheredCurbTex = createWeatheredCurbTexture();
  const cellarWallTex = createCellarConcreteTextures();

  ctx.disposables.push(
    walkTex.map,
    walkTex.roughnessMap,
    walkTex.bumpMap,
    lawnTex.map,
    lawnTex.bumpMap,
    weatheredCurbTex,
    cellarWallTex.map,
    cellarWallTex.bumpMap
  );

  const walkwayPaverMat = new THREE.MeshStandardMaterial({
    map: walkTex.map,
    roughnessMap: walkTex.roughnessMap,
    bumpMap: walkTex.bumpMap,
    bumpScale: 0.03,
    roughness: 0.85,
    metalness: 0.0,
  });

  const stripLawnMat = new THREE.MeshStandardMaterial({
    color: 0x56833c,
    map: lawnTex.map,
    bumpMap: lawnTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.93,
    metalness: 0.0,
  });

  const loamSoilMat = new THREE.MeshStandardMaterial({
    color: 0x4d3a29,
    roughness: 0.96,
    metalness: 0.0,
  });

  const lowCurbMat = new THREE.MeshStandardMaterial({
    map: weatheredCurbTex,
    roughness: 0.88,
    metalness: 0.0,
  });

  const graniteStepMat = new THREE.MeshStandardMaterial({
    color: 0x383c42,
    roughness: 0.72,
    metalness: 0.05,
  });

  const trenchWallMat = new THREE.MeshStandardMaterial({
    color: 0x9ea2a6,
    map: cellarWallTex.map,
    bumpMap: cellarWallTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.86,
    metalness: 0.02,
  });

  const cellarWallMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3cb,
    map: cellarWallTex.map,
    bumpMap: cellarWallTex.bumpMap,
    bumpScale: 0.02,
    roughness: 0.84,
    metalness: 0.02,
  });

  const cellarFloorMat = new THREE.MeshStandardMaterial({
    color: 0xbcb8af,
    map: walkTex.map,
    roughness: 0.74,
    metalness: 0.04,
  });

  const cellarCeilingMat = new THREE.MeshStandardMaterial({
    color: 0xe3e0d8,
    roughness: 0.86,
    metalness: 0.0,
  });

  const handrailMat = new THREE.MeshStandardMaterial({
    color: 0xdde3ea,
    roughness: 0.22,
    metalness: 0.88,
  });

  const cellarLightFixtureMat = new THREE.MeshStandardMaterial({
    color: 0xfff5e0,
    emissive: new THREE.Color(0xffe7bd),
    emissiveIntensity: 0.95,
    roughness: 0.3,
  });

  ctx.disposables.push(
    walkwayPaverMat,
    stripLawnMat,
    loamSoilMat,
    lowCurbMat,
    graniteStepMat,
    trenchWallMat,
    cellarWallMat,
    cellarFloorMat,
    cellarCeilingMat,
    handrailMat,
    cellarLightFixtureMat
  );

  const obj = new THREE.Object3D();

  const addBoxStatic = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    hasCol = true,
    castShadow = true,
    uvTileScale = 0
  ) => {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (uvTileScale > 0) {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      const nrm = geo.attributes.normal as THREE.BufferAttribute;
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const nx = Math.abs(nrm.getX(i));
        const ny = Math.abs(nrm.getY(i));
        if (ny > 0.5) {
          uv.setXY(i, (x + pos.getX(i)) * uvTileScale, (z + pos.getZ(i)) * uvTileScale);
        } else if (nx > 0.5) {
          uv.setXY(i, (z + pos.getZ(i)) * uvTileScale, (y + pos.getY(i)) * uvTileScale);
        } else {
          uv.setXY(i, (x + pos.getX(i)) * uvTileScale, (y + pos.getY(i)) * uvTileScale);
        }
      }
    }
    obj.position.set(x, y, z);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    ctx.enqueueStatic(geo, mat, castShadow, true, obj.matrix);
    if (hasCol) {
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
    hasCol = true,
    castShadow = true,
    uvTileScale = 0
  ) => {
    const w = maxX - minX;
    const h = maxY - minY;
    const d = maxZ - minZ;
    if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
    addBoxStatic(
      (minX + maxX) * 0.5,
      (minY + maxY) * 0.5,
      (minZ + maxZ) * 0.5,
      w,
      h,
      d,
      mat,
      hasCol,
      castShadow,
      uvTileScale
    );
  };

  const emitFlatUVSurface = (
    x0: number,
    x1: number,
    z0: number,
    z1: number,
    yTop: number,
    mat: THREE.Material,
    uvScale: number
  ) => {
    const w = x1 - x0;
    const d = z1 - z0;
    if (w <= 0.01 || d <= 0.01) return;
    const geo = new THREE.PlaneGeometry(w, d);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    const cx = (x0 + x1) * 0.5;
    const cz = (z0 + z1) * 0.5;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (cx + pos.getX(i)) * uvScale, (cz - pos.getY(i)) * uvScale);
    }
    obj.position.set(cx, yTop, cz);
    obj.rotation.set(-Math.PI / 2, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    ctx.enqueueStatic(geo, mat, false, true, obj.matrix);
  };

  const emitLowWeatheredCurb = (x0: number, z0: number, x1: number, z1: number) => {
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 0.2) return;
    const yaw = Math.atan2(dx, dz);
    const geo = new THREE.BoxGeometry(0.15, 0.14, len);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      uv.setXY(i, (pos.getZ(i) + len * 0.5) / 1.15, (pos.getX(i) + pos.getY(i)) + 0.5);
    }
    obj.position.set((x0 + x1) * 0.5, 0.07, (z0 + z1) * 0.5);
    obj.rotation.set(0, yaw, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    ctx.enqueueStatic(geo, lowCurbMat, true, true, obj.matrix);
    const { body } = ctx.physics.createStaticBox((x0 + x1) * 0.5, 0.07, (z0 + z1) * 0.5, 0.15, 0.14, len);
    body.setRotation({ x: 0, y: Math.sin(yaw * 0.5), z: 0, w: Math.cos(yaw * 0.5) }, true);
  };

  // =========================================================================
  // 1. CONTINUOUS SPACIOUS PEDESTRIAN PLAZA, OUTER TREE STRIPS & MIDDLE ENTRANCE SPUR
  // =========================================================================
  // Uninterrupted 11.5m paved pedestrian area (z = -37.75..-26.25) plus 3.6m stair apron (x = 118.0..118.3)
  emitFlatUVSurface(L.walkStartX - 0.1, L.walkEndX, L.walkMinZ, L.walkMaxZ, 0.022, walkwayPaverMat, 0.34);
  emitFlatUVSurface(L.walkEndX, L.stairUpperX0, L.stairWidthMinZ, L.stairWidthMaxZ, 0.022, walkwayPaverMat, 0.34);

  // Middle Entrance (E) 4.0m paved spur connecting plaza straight into CSE vestibule (x = 74.0..78.0)
  const spurMinX = L.midEntranceX - L.midEntranceHalfW;
  const spurMaxX = L.midEntranceX + L.midEntranceHalfW;
  emitFlatUVSurface(spurMinX, spurMaxX, L.walkMaxZ - 0.05, L.cseMinZ + 0.1, 0.023, walkwayPaverMat, 0.34);

  // Outer North & Inner South Landscaped Grass Strips (zero central dividers)
  emitFlatUVSurface(L.walkStartX + 0.25, L.walkEndX, -40.0, L.walkMinZ, 0.017, stripLawnMat, 0.32);
  emitFlatUVSurface(L.walkStartX + 0.25, spurMinX, L.walkMaxZ, L.cseMinZ, 0.017, stripLawnMat, 0.32);
  emitFlatUVSurface(spurMaxX, L.walkEndX, L.walkMaxZ, L.cseMinZ, 0.017, stripLawnMat, 0.32);

  // Subtle dark loam soil circles around each outer & inner tree base
  for (const t of getCSEWalkwayTreeConfigs()) {
    const ringGeo = new THREE.CylinderGeometry(0.85, 0.9, 0.024, 14);
    obj.position.set(t.x, 0.013, t.z);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    ctx.enqueueStatic(ringGeo, loamSoilMat, false, true, obj.matrix);
  }

  // Low Weathered Black-and-Yellow Garden Borders along ONLY the outer edges of the pedestrian area
  emitLowWeatheredCurb(L.walkStartX + 0.3, L.walkMinZ - 0.075, L.walkEndX, L.walkMinZ - 0.075);
  emitLowWeatheredCurb(L.walkStartX + 0.3, L.walkMaxZ + 0.075, spurMinX - 0.075, L.walkMaxZ + 0.075);
  emitLowWeatheredCurb(spurMaxX + 0.075, L.walkMaxZ + 0.075, L.walkEndX, L.walkMaxZ + 0.075);
  // East end borders framing the plaza around the open cellar stair mouth (z = -30.55..-26.95 stays open)
  emitLowWeatheredCurb(L.walkEndX + 0.075, L.walkMinZ, L.walkEndX + 0.075, L.stairWidthMinZ);
  emitLowWeatheredCurb(L.walkEndX + 0.075, L.stairWidthMaxZ, L.walkEndX + 0.075, L.walkMaxZ);
  // Curb flanks guiding into Middle Entrance (E)
  emitLowWeatheredCurb(spurMinX - 0.075, L.walkMaxZ + 0.075, spurMinX - 0.075, L.cseMinZ);
  emitLowWeatheredCurb(spurMaxX + 0.075, L.walkMaxZ + 0.075, spurMaxX + 0.075, L.cseMinZ);

  // =========================================================================
  // 2. LOCALIZED TERRAIN COVER OVER SUBTERRANEAN CELLAR & EXCAVATION WALLS
  //    Covers every part of [117.8, 141.6] x [-31.0, -6.6] outside the open stair trench!
  // =========================================================================
  // Top grass slabs + 0.30m structural ceiling roof slabs (-0.30..0.00m):
  // A) North of stair trench (x = 117.8..127.0, z = -31.0..stairWidthMinZ)
  addRectBounds(L.excMinX, L.stairLowerX1, L.cellarCeilingY, -0.02, L.excMinZ, L.stairWidthMinZ, trenchWallMat, true, false);
  emitFlatUVSurface(L.excMinX, L.stairLowerX1, L.excMinZ, L.stairWidthMinZ, 0.0, ctx.grassMaterial, 0.1);
  // B) South of stair trench (x = 117.8..127.0, z = stairWidthMaxZ..excMaxZ)
  addRectBounds(L.excMinX, L.stairLowerX1, L.cellarCeilingY, -0.02, L.stairWidthMaxZ, L.excMaxZ, trenchWallMat, true, false);
  emitFlatUVSurface(L.excMinX, L.stairLowerX1, L.stairWidthMaxZ, L.excMaxZ, 0.0, ctx.grassMaterial, 0.1);
  // C) Structural Cellar Roof Slab over Corridor + Same-Column Rooms (x = 127.0..141.6, z = -31.0..-6.6)
  addRectBounds(L.stairLowerX1, L.excMaxX, L.cellarCeilingY, -0.02, L.excMinZ, L.excMaxZ, cellarCeilingMat, true, true, 0.25);
  emitFlatUVSurface(L.stairLowerX1, L.excMaxX, L.excMinZ, L.excMaxZ, 0.0, ctx.grassMaterial, 0.1);

  // =========================================================================
  // 3. STRAIGHT DESCENDING CELLAR STAIRCASE: 21 RISERS (~17.14cm EACH) + MID-LANDING
  // =========================================================================
  const totalDrop = Math.abs(L.cellarFloorY); // 3.60m
  const riserH = totalDrop / (L.upperRisers + L.lowerRisers); // 3.60 / 21 = 0.1714286m
  const treadW = 0.35;

  // Flat top approach pad at x = 118.0..118.30 (flush with walkway at y=0.022 -> 0.00)
  addRectBounds(L.stairTopApronX0, L.stairUpperX0, -0.35, 0.02, L.stairWidthMinZ, L.stairWidthMaxZ, walkwayPaverMat, true, false, 0.34);

  // Flight 1 (Upper 10 risers: x = 118.30..121.80, y: 0.00 -> -1.7143m)
  for (let i = 0; i < L.upperRisers; i++) {
    const sx0 = L.stairUpperX0 + i * treadW;
    const sx1 = sx0 + treadW;
    const topY = -(i + 1) * riserH;
    addRectBounds(sx0, sx1 + 0.01, topY - 0.32, topY, L.stairWidthMinZ, L.stairWidthMaxZ, graniteStepMat, false, true);
  }
  // Smooth rotated Rapier ramp collider on Upper Flight (zero step catching for Remy & Aarav)
  {
    const run1 = L.stairUpperX1 - L.stairUpperX0; // 3.50m
    const rise1 = Math.abs(L.midLandingY); // 1.7143m
    const pitch1 = Math.atan2(rise1, run1);
    const len1 = Math.hypot(run1, rise1) + 0.04;
    const { body } = ctx.physics.createStaticBox(
      (L.stairUpperX0 + L.stairUpperX1) * 0.5 - 0.11 * Math.sin(pitch1) + 0.02 * Math.cos(pitch1),
      L.midLandingY * 0.5 - 0.11 * Math.cos(pitch1) - 0.02 * Math.sin(pitch1),
      L.stairCenterZ,
      len1,
      0.22,
      L.stairWidthMaxZ - L.stairWidthMinZ
    );
    body.setRotation({ x: 0, y: 0, z: Math.sin(-pitch1 * 0.5), w: Math.cos(-pitch1 * 0.5) }, true);
  }

  // Intermediate Flat Mid-Landing (1.35m wide: x = 121.80..123.15 at y = -1.7143m)
  addRectBounds(
    L.stairUpperX1,
    L.stairMidLandingX1,
    L.midLandingY - 0.32,
    L.midLandingY,
    L.stairWidthMinZ,
    L.stairWidthMaxZ,
    cellarFloorMat,
    true,
    true,
    0.3
  );

  // Flight 2 (Lower 11 risers: x = 123.15..127.00, y: -1.7143 -> -3.600m)
  for (let i = 0; i < L.lowerRisers; i++) {
    const sx0 = L.stairMidLandingX1 + i * treadW;
    const sx1 = sx0 + treadW;
    const topY = L.midLandingY - (i + 1) * riserH;
    addRectBounds(sx0, sx1 + 0.01, L.cellarFloorY - 0.3, topY, L.stairWidthMinZ, L.stairWidthMaxZ, graniteStepMat, false, true);
  }
  // Smooth rotated Rapier ramp collider on Lower Flight
  {
    const run2 = L.stairLowerX1 - L.stairMidLandingX1; // 3.85m
    const rise2 = Math.abs(L.cellarFloorY - L.midLandingY); // 1.8857m
    const pitch2 = Math.atan2(rise2, run2);
    const len2 = Math.hypot(run2, rise2) + 0.04;
    const { body } = ctx.physics.createStaticBox(
      (L.stairMidLandingX1 + L.stairLowerX1) * 0.5 - 0.11 * Math.sin(pitch2) + 0.02 * Math.cos(pitch2),
      (L.midLandingY + L.cellarFloorY) * 0.5 - 0.11 * Math.cos(pitch2) - 0.02 * Math.sin(pitch2),
      L.stairCenterZ,
      len2,
      0.22,
      L.stairWidthMaxZ - L.stairWidthMinZ
    );
    body.setRotation({ x: 0, y: 0, z: Math.sin(-pitch2 * 0.5), w: Math.cos(-pitch2 * 0.5) }, true);
  }

  // Stair Trench Retaining Side Walls (y = -3.80 .. +0.18m curb rim so sides are solidly enclosed)
  addRectBounds(L.stairTopApronX0, L.stairLowerX1, L.cellarFloorY - 0.25, 0.18, L.stairWidthMinZ - 0.26, L.stairWidthMinZ, trenchWallMat, true, true, 0.25);
  addRectBounds(L.stairTopApronX0, L.stairLowerX1, L.cellarFloorY - 0.25, 0.18, L.stairWidthMaxZ, L.stairWidthMaxZ + 0.26, trenchWallMat, true, true, 0.25);

  // Surface Safety Balustrades along both trench edges (x = 118.2..127.0, prevents accidental sideways falls)
  for (const rz of [L.stairWidthMinZ - 0.13, L.stairWidthMaxZ + 0.13]) {
    addBoxStatic(122.6, 0.96, rz, 8.8, 0.05, 0.05, handrailMat, true, true);
    addBoxStatic(122.6, 0.58, rz, 8.8, 0.04, 0.04, handrailMat, false, false);
    for (let px = 118.25; px <= 126.95; px += 1.72) {
      addBoxStatic(px, 0.57, rz, 0.05, 0.80, 0.05, handrailMat, false, true);
    }
  }
  // East end open tubular safety balustrade closing the grass edge above the stair trench mouth (x = 127.12)
  const trenchSpanZ = L.stairWidthMaxZ - L.stairWidthMinZ + 0.3;
  addBoxStatic(127.12, 0.96, L.stairCenterZ, 0.05, 0.05, trenchSpanZ, handrailMat, true, true);
  addBoxStatic(127.12, 0.58, L.stairCenterZ, 0.04, 0.04, trenchSpanZ, handrailMat, false, false);
  for (let pz = L.stairWidthMinZ - 0.13; pz <= L.stairWidthMaxZ + 0.15; pz += (L.stairWidthMaxZ - L.stairWidthMinZ + 0.26) / 3) {
    addBoxStatic(127.12, 0.48, pz, 0.05, 0.96, 0.05, handrailMat, false, true);
  }

  // Descending wall-mounted stainless handrails along both sides of Upper & Lower stair flights
  for (const rz of [L.stairWidthMinZ + 0.10, L.stairWidthMaxZ - 0.10]) {
    const addSlopedRail = (xA: number, yA: number, xB: number, yB: number) => {
      const len = Math.hypot(xB - xA, yB - yA);
      const pitch = Math.atan2(yA - yB, xB - xA);
      const geo = new THREE.CylinderGeometry(0.024, 0.024, len, 8);
      geo.rotateZ(Math.PI / 2);
      obj.position.set((xA + xB) * 0.5, (yA + yB) * 0.5 + 0.92, rz);
      obj.rotation.set(0, 0, -pitch);
      obj.scale.set(1, 1, 1);
      obj.updateMatrix();
      ctx.enqueueStatic(geo, handrailMat, true, true, obj.matrix);
    };
    addSlopedRail(L.stairUpperX0, 0.0, L.stairUpperX1, L.midLandingY);
    addSlopedRail(L.stairUpperX1, L.midLandingY, L.stairMidLandingX1, L.midLandingY);
    addSlopedRail(L.stairMidLandingX1, L.midLandingY, L.stairLowerX1, L.cellarFloorY);
  }

  // =========================================================================
  // 4. CELLAR CORRIDOR & TWO SAME-COLUMN ROOMS ON RIGHT (+Z) SIDE OF STAIRCASE
  //    Floor Y = -3.60m | Ceiling Y = -0.30m (3.30m clear height)
  // =========================================================================
  const fy = L.cellarFloorY; // -3.60m
  const cy = L.cellarCeilingY; // -0.30m

  // Main Cellar Floor Slab over Corridor + Both Rooms (x = 126.9..141.5, z = -30.8..-6.8)
  addRectBounds(L.corridorMinX - 0.1, L.roomsMaxX + 0.3, fy - 0.32, fy, -30.8, -6.75, cellarFloorMat, true, false, 0.32);

  // Corridor West Wall (South of stair mouth: z = -26.95..-6.75)
  addRectBounds(L.corridorMinX - 0.25, L.corridorMinX, fy, cy, L.stairWidthMaxZ, -6.75, cellarWallMat, true, true, 0.25);
  // Corridor North End Wall (z = -30.8..-30.55)
  addRectBounds(L.corridorMinX - 0.25, L.corridorMaxX + 0.25, fy, cy, -30.8, L.stairWidthMinZ, cellarWallMat, true, true, 0.25);
  // Corridor + Room 2 South End Wall (z = -7.0..-6.75)
  addRectBounds(L.corridorMinX - 0.25, L.roomsMaxX + 0.25, fy, cy, L.room2MaxZ, L.room2MaxZ + 0.25, cellarWallMat, true, true, 0.25);
  // Right Side of Stair Lobby North-East Corner enclosure connecting into Room 1 North wall (x = 130.2..130.45, z = -30.55..-25.5)
  addRectBounds(L.corridorMaxX, L.corridorMaxX + 0.25, fy, cy, L.stairWidthMinZ, L.room1MinZ, cellarWallMat, true, true, 0.25);

  // Room 1 Outer Walls (x = 130.2..141.2, z = -25.5..-16.25, 11.0m × 9.25m)
  addRectBounds(L.roomsMinX, L.roomsMaxX + 0.25, fy, cy, L.room1MinZ - 0.25, L.room1MinZ, cellarWallMat, true, true, 0.25);
  // Partition Wall separating Room 1 and Room 2 (same X column, one behind the other along +Z)
  addRectBounds(L.roomsMinX, L.roomsMaxX + 0.25, fy, cy, L.room1MaxZ, L.room2MinZ, cellarWallMat, true, true, 0.25);
  // Continuous East Wall enclosing both Room 1 and Room 2 (x = 141.2..141.5)
  addRectBounds(L.roomsMaxX, L.roomsMaxX + 0.28, fy, cy, L.room1MinZ - 0.25, L.room2MaxZ + 0.25, cellarWallMat, true, true, 0.25);

  // West Corridor Wall dividing Corridor (127.0..130.2) from Room 1 & Room 2 (x = 130.2..130.45)
  // Leaves wide 2.6m open doorways into Room 1 (z = -22.2..-19.6) and Room 2 (z = -12.8..-10.2)
  const r1DoorZ0 = -22.2;
  const r1DoorZ1 = -19.6;
  const r2DoorZ0 = -12.8;
  const r2DoorZ1 = -10.2;
  addRectBounds(L.roomsMinX, L.roomsMinX + 0.25, fy, cy, L.room1MinZ, r1DoorZ0, cellarWallMat, true, true, 0.25);
  addRectBounds(L.roomsMinX, L.roomsMinX + 0.25, fy + 2.75, cy, r1DoorZ0, r1DoorZ1, cellarWallMat, true, true, 0.25); // Room 1 lintel
  addRectBounds(L.roomsMinX, L.roomsMinX + 0.25, fy, cy, r1DoorZ1, r2DoorZ0, cellarWallMat, true, true, 0.25);
  addRectBounds(L.roomsMinX, L.roomsMinX + 0.25, fy + 2.75, cy, r2DoorZ0, r2DoorZ1, cellarWallMat, true, true, 0.25); // Room 2 lintel
  addRectBounds(L.roomsMinX, L.roomsMinX + 0.25, fy, cy, r2DoorZ1, L.room2MaxZ, cellarWallMat, true, true, 0.25);

  // Subtle architectural door jamb trim frames on both cellar rooms
  for (const [dz0, dz1] of [
    [r1DoorZ0, r1DoorZ1],
    [r2DoorZ0, r2DoorZ1],
  ]) {
    addRectBounds(L.roomsMinX - 0.03, L.roomsMinX + 0.28, fy, fy + 2.75, dz0, dz0 + 0.08, graniteStepMat, false, false);
    addRectBounds(L.roomsMinX - 0.03, L.roomsMinX + 0.28, fy, fy + 2.75, dz1 - 0.08, dz1, graniteStepMat, false, false);
    addRectBounds(L.roomsMinX - 0.03, L.roomsMinX + 0.28, fy + 2.67, fy + 2.75, dz0, dz1, graniteStepMat, false, false);
  }

  // =========================================================================
  // 5. SUBTERRANEAN LIGHTING (Proximity-culled warm fill so exterior midnight FPS is unaffected)
  // =========================================================================
  const cellarLights: [number, number, number, number, number, boolean][] = [
    [128.6, cy - 0.25, L.stairCenterZ, 7.5, 14.0, true],  // Bottom stair landing
    [128.6, cy - 0.25, -16.5, 6.5, 14.0, true],           // Cellar corridor center
    [135.7, cy - 0.25, -20.9, 8.5, 16.0, true],           // Room 1 interior
    [135.7, cy - 0.25, -11.5, 8.5, 16.0, true],           // Room 2 interior
    [L.midEntranceX, 3.25, L.cseMinZ + 2.2, 6.5, 11.0, false], // CSE Middle Entrance vestibule
  ];
  for (const [lx, ly, lz, intensity, distance, cellarOnly] of cellarLights) {
    // Ceiling LED strip fixture
    addBoxStatic(lx, ly + 0.2, lz, 1.4, 0.06, 0.35, cellarLightFixtureMat, false, false);
    const pt = new THREE.PointLight(0xffe9c4, intensity * 0.65, distance, 1.8);
    pt.position.set(lx, ly, lz);
    pt.castShadow = false;
    pt.visible = false; // Enabled dynamically by CVRCampusMap.update() only when player is nearby
    ctx.group.add(pt);
    if (ctx.proximityNightLights) {
      ctx.proximityNightLights.push({
        light: pt,
        baseIntensity: intensity * 0.65,
        minX: cellarOnly ? 113.0 : L.midEntranceX - 16.0,
        maxX: cellarOnly ? 145.0 : L.midEntranceX + 16.0,
        minZ: cellarOnly ? -34.0 : -32.0,
        maxZ: cellarOnly ? -4.0 : -10.0,
        cellarOnly,
      });
    } else {
      ctx.dynamicNightLights.push({ light: pt, maxIntensity: intensity });
    }
    ctx.disposables.push(pt);
  }
}

// --- Procedural Canvas Textures ---

function createWalkwayPaverTextures(): {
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

  dCtx.fillStyle = '#8b8a86';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#545454';
  bCtx.fillRect(0, 0, size, size);

  const rows = 8;
  const cols = 8;
  const cw = size / cols;
  const ch = size / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const shade = ((r * 13 + c * 7) % 14) - 7;
      dCtx.fillStyle = `rgb(${170 + shade}, ${168 + shade}, ${163 + shade})`;
      dCtx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      rCtx.fillStyle = '#c0c0c0';
      rCtx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
      bCtx.fillStyle = '#b0b0b0';
      bCtx.fillRect(c * cw + 2, r * ch + 2, cw - 4, ch - 4);
    }
  }
  for (let i = 0; i < 1400; i++) {
    dCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.025)' : 'rgba(255,255,248,0.025)';
    dCtx.fillRect((i * 151) % size, (i * 233) % size, 2, 2);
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

function createWalkwayLawnTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;
  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#4c7834';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2500; i++) {
    const x = (i * 127) % size;
    const y = (i * 193) % size;
    dCtx.fillStyle = i % 3 === 0 ? '#608e40' : i % 3 === 1 ? '#3e6729' : '#527e38';
    dCtx.fillRect(x, y, 2, 2);
    bCtx.fillStyle = i % 2 === 0 ? '#989898' : '#585858';
    bCtx.fillRect(x, y, 2, 2);
  }
  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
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
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,245,0.06)';
    ctx.fillRect((i * 71) % w, (i * 37) % h, 2, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCellarConcreteTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 256;
  const dCan = document.createElement('canvas');
  dCan.width = size;
  dCan.height = size;
  const dCtx = dCan.getContext('2d')!;
  const bCan = document.createElement('canvas');
  bCan.width = size;
  bCan.height = size;
  const bCtx = bCan.getContext('2d')!;

  dCtx.fillStyle = '#cbc7be';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#7c7c7c';
  bCtx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 64) {
    dCtx.fillStyle = 'rgba(0,0,0,0.08)';
    dCtx.fillRect(0, y, size, 2);
    bCtx.fillStyle = '#505050';
    bCtx.fillRect(0, y, size, 2);
  }
  for (let i = 0; i < 1600; i++) {
    const x = (i * 109) % size;
    const y = (i * 179) % size;
    dCtx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.03)' : 'rgba(255,255,255,0.03)';
    dCtx.fillRect(x, y, 2, 2);
  }
  const map = new THREE.CanvasTexture(dCan);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  const bumpMap = new THREE.CanvasTexture(bCan);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return { map, bumpMap };
}

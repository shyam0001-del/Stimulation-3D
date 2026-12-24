import * as THREE from 'three';
import { PhysicsWorld } from './PhysicsWorld';
import { EnvironmentalWind } from './EnvironmentalWind';

export interface MainBlockFrontageMaterials {
  grassLawn: THREE.MeshStandardMaterial;
  hedgeGreen: THREE.MeshStandardMaterial;
  curbStripe: THREE.MeshStandardMaterial;
  concreteBorder: THREE.MeshStandardMaterial;
  granitePillar: THREE.MeshStandardMaterial;
  sandSoil: THREE.MeshStandardMaterial;
}

export interface MainBlockFrontageContext {
  physics: PhysicsWorld;
  wind: EnvironmentalWind;
  group: THREE.Group;
  materials: MainBlockFrontageMaterials;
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

/**
 * Approved Upgrade 16B single concentric circular-arc specification (locked geometry).
 */
export const MAIN_BLOCK_ARC_CONFIG = {
  centerZ: -68.0,         // Shifted deeper into campus (+7m South) to open generous North forecourt from PG Block Road
  arcHalfSpan: 24.0,      // Z = -92.0 (North corner forecourt edge) to -44.0 (South cross-road apron)
  roadWestCurbX: 18.8,    // Locked straight West edge of 12M Spine parallel roads
  gardenMaxDepth: 5.6,    // Broad crescent bulge of Flag-Hoisting garden at Z = -68.0
  approachWidth: 5.4,     // Concentric weathered grey concrete approach roadway width
  planterDepth: 1.6,      // Concentric building-side bed for dense Areca palms & trimmed hedges
  bldgMinZ: -91.0,        // Relocated Main Block North wall (14.3m concrete forecourt clear of PG Block Road z=-105.3!)
  bldgMaxZ: -45.0,        // Relocated Main Block South wall (11.6m Outside gap to Library z=-33.4)
  bldgWestX: -32.0,       // Main Block West wall (clear of x = -38 divider road)
  porticoMaxX: 13.45,     // Central entrance canopy outer pillar X facing Flag-Hoisting garden
  curbHeight: 0.13,       // Realistic low 13cm exposed campus edging
  curbWidth: 0.125,       // Narrow 12.5cm top curb profile
};

/** Flag-Hoisting dais & pole configuration centered opposite Main Block portico. */
export const MAIN_BLOCK_FLAG_PLATFORM_CONFIG = {
  centerX: 16.05,
  centerZ: -68.0,
  lowerWidth: 2.24,
  lowerDepth: 2.24,
  lowerHeight: 0.13,
  upperWidth: 1.44,
  upperDepth: 1.44,
  upperHeight: 0.16,
  poleHeight: 6.4,
  poleBaseRadius: 0.056,
  poleTopRadius: 0.028,
};

/**
 * Evaluates the approved single concentric circular-arc X coordinates at world Z.
 */
export function evaluateSingleArcFrontage(z: number): {
  xGardenCurb: number;
  xApproachInner: number;
  xApproachCenter: number;
  xBuildingEastWall: number;
  tangentYaw: number;
} {
  const { centerZ, arcHalfSpan, roadWestCurbX, gardenMaxDepth, approachWidth, planterDepth } =
    MAIN_BLOCK_ARC_CONFIG;
  const rGarden = (arcHalfSpan * arcHalfSpan + gardenMaxDepth * gardenMaxDepth) / (2 * gardenMaxDepth);
  const circleCenterX = roadWestCurbX + (rGarden - gardenMaxDepth);
  const dz = THREE.MathUtils.clamp(z - centerZ, -arcHalfSpan, arcHalfSpan);

  const sampleR = (radius: number) =>
    circleCenterX - Math.sqrt(Math.max(1.0, radius * radius - dz * dz));

  const xGardenCurb = Math.min(roadWestCurbX, sampleR(rGarden));
  const xApproachInner = sampleR(rGarden + approachWidth);
  const xBuildingEastWall = sampleR(rGarden + approachWidth + planterDepth);
  const normalSin = dz / (rGarden + approachWidth);
  const tangentYaw = Math.asin(THREE.MathUtils.clamp(normalSin, -0.85, 0.85));

  return {
    xGardenCurb,
    xApproachInner,
    xApproachCenter: (xApproachInner + xGardenCurb) * 0.5,
    xBuildingEastWall,
    tangentYaw,
  };
}

function hash01(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Builds the refined visual Main Block frontage:
 * - Natural Bermuda lawn + ceremonial sandstone/granite Flag-Hoisting dais & walkway
 * - Weathered grey concrete curved approach with realistic interlocking under-canopy pavers
 * - Low, muted, slightly weathered yellow-and-charcoal campus curbs (~13cm height)
 * - Natural multi-stem curved Areca Palm clumps & varied Duranta hedges (clear of open windows)
 */
export function buildMainBlockAuthenticFrontage(ctx: MainBlockFrontageContext): void {
  const { centerZ, arcHalfSpan, roadWestCurbX, curbHeight, curbWidth } = MAIN_BLOCK_ARC_CONFIG;
  const zMin = centerZ - arcHalfSpan; // -92.0
  const zMax = centerZ + arcHalfSpan; // -44.0
  const canopyZMin = centerZ - 5.6;   // -73.6
  const canopyZMax = centerZ + 5.6;   // -62.4

  const concretePbr = createWeatheredConcreteTextures();
  const canopyPaverPbr = createGreyInterlockingPaverTextures();
  const lawnPbr = createBermudaLawnTextures();
  const mutedCurbTex = createMutedWeatheredCurbTexture();
  const brownSoilTex = createMulchedBedTexture();
  const caneTex = createArecaCaneTexture();
  const palmFrondTex = createArecaFrondTexture();
  const hedgeLeafTex = createHedgeLeafTexture();
  const tricolorFlagTex = createCeremonialFlagTexture('tricolor');
  const redPennantTex = createCeremonialFlagTexture('crimson');
  const bluePennantTex = createCeremonialFlagTexture('royal');

  ctx.disposables.push(
    concretePbr.map,
    concretePbr.roughnessMap,
    concretePbr.bumpMap,
    canopyPaverPbr.map,
    canopyPaverPbr.roughnessMap,
    canopyPaverPbr.bumpMap,
    lawnPbr.map,
    lawnPbr.bumpMap,
    mutedCurbTex,
    brownSoilTex,
    caneTex,
    palmFrondTex,
    hedgeLeafTex,
    tricolorFlagTex,
    redPennantTex,
    bluePennantTex
  );

  const weatheredConcreteMat = new THREE.MeshStandardMaterial({
    color: 0xc5c0b5,
    map: concretePbr.map,
    roughnessMap: concretePbr.roughnessMap,
    bumpMap: concretePbr.bumpMap,
    bumpScale: 0.025,
    roughness: 0.89,
    metalness: 0.0,
  });

  const canopyPaverMat = new THREE.MeshStandardMaterial({
    color: 0xc0bbb0,
    map: canopyPaverPbr.map,
    roughnessMap: canopyPaverPbr.roughnessMap,
    bumpMap: canopyPaverPbr.bumpMap,
    bumpScale: 0.04,
    roughness: 0.85,
    metalness: 0.0,
  });

  const flagGardenLawnMat = new THREE.MeshStandardMaterial({
    color: 0x5c8b3f,
    map: lawnPbr.map,
    bumpMap: lawnPbr.bumpMap,
    bumpScale: 0.02,
    roughness: 0.93,
    metalness: 0.0,
  });

  const flagDaisSandstoneMat = new THREE.MeshStandardMaterial({
    color: 0xd8d0c2,
    map: concretePbr.map,
    roughness: 0.82,
    metalness: 0.02,
  });

  const flagDaisGraniteMat = new THREE.MeshStandardMaterial({
    color: 0x3b3d42,
    roughness: 0.56,
    metalness: 0.06,
  });

  const jointMat = new THREE.MeshStandardMaterial({
    color: 0x53524f,
    roughness: 0.95,
    metalness: 0.0,
  });

  const mulchBedMat = new THREE.MeshStandardMaterial({
    color: 0x4b3929,
    map: brownSoilTex,
    roughness: 0.97,
    metalness: 0.0,
  });

  const lowMutedCurbMat = new THREE.MeshStandardMaterial({
    map: mutedCurbTex,
    roughness: 0.88,
    metalness: 0.0,
  });

  ctx.disposables.push(
    weatheredConcreteMat,
    canopyPaverMat,
    flagGardenLawnMat,
    flagDaisSandstoneMat,
    flagDaisGraniteMat,
    jointMat,
    mulchBedMat,
    lowMutedCurbMat
  );

  // =========================================================================
  // 1. CRESCENT FLAG-HOISTING GARDEN LAWN & BUILDING PLANTER BED
  // =========================================================================
  const emitRibbon = (
    z0: number,
    z1: number,
    segs: number,
    yTop: number,
    getBounds: (z: number) => [number, number],
    mat: THREE.Material,
    uvScale: number
  ) => {
    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= segs; i++) {
      const z = z0 + ((z1 - z0) * i) / segs;
      const [xa, xb] = getBounds(z);
      const x0 = Math.min(xa, xb);
      const x1 = Math.max(xa, xb);
      const v = (z - z0) * uvScale;
      pos.push(x0, yTop, z, x1, yTop, z);
      norm.push(0, 1, 0, 0, 1, 0);
      uv.push(0, v, (x1 - x0) * uvScale, v);
      if (i < segs) {
        const a = i * 2;
        idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    ctx.enqueueStatic(geo, mat, false, true);
  };

  // Crescent Flag-Hoisting Garden Lawn starts strictly South of Opening #1 (-89.4) and ends flush at South Apron (-45.0)
  emitRibbon(
    -89.4,
    -45.0,
    50,
    0.018,
    (z) => [evaluateSingleArcFrontage(z).xGardenCurb, roadWestCurbX - 0.23],
    flagGardenLawnMat,
    0.28
  );
  // Landscaped NE Tree Planter Strip framing preserved North trees (17.8,-99.0) & (17.4,-93.4) cleanly beside Forecourt
  emitRibbon(
    -105.05,
    -92.0,
    4,
    0.017,
    () => [16.05, roadWestCurbX - 0.23],
    flagGardenLawnMat,
    0.25
  );

  emitRibbon(
    MAIN_BLOCK_ARC_CONFIG.bldgMinZ,
    canopyZMin,
    24,
    0.022,
    (z) => {
      const a = evaluateSingleArcFrontage(z);
      return [a.xBuildingEastWall, a.xApproachInner];
    },
    mulchBedMat,
    0.45
  );
  emitRibbon(
    canopyZMax,
    MAIN_BLOCK_ARC_CONFIG.bldgMaxZ,
    24,
    0.022,
    (z) => {
      const a = evaluateSingleArcFrontage(z);
      return [a.xBuildingEastWall, a.xApproachInner];
    },
    mulchBedMat,
    0.45
  );

  // =========================================================================
  // 2. CURVED WEATHERED CONCRETE APPROACH + INTERLOCKING PAVERS
  // =========================================================================
  const emitApproachSection = (
    z0: number,
    z1: number,
    segs: number,
    yTop: number,
    mat: THREE.Material,
    uvScale: number,
    withJoints: boolean
  ) => {
    emitRibbon(
      z0,
      z1,
      segs,
      yTop,
      (z) => {
        const a = evaluateSingleArcFrontage(z);
        return [a.xApproachInner, a.xGardenCurb];
      },
      mat,
      uvScale
    );

    if (withJoints) {
      const spacing = 3.8;
      const count = Math.floor((z1 - z0 - 1.2) / spacing);
      const jObj = new THREE.Object3D();
      for (let j = 1; j <= count; j++) {
        const jz = z0 + j * spacing;
        const a = evaluateSingleArcFrontage(jz);
        const w = Math.max(0.5, a.xGardenCurb - a.xApproachInner - 0.14);
        jObj.position.set(a.xApproachCenter, yTop + 0.002, jz);
        jObj.rotation.set(-Math.PI / 2, 0, a.tangentYaw);
        jObj.scale.set(1, 1, 1);
        jObj.updateMatrix();
        ctx.enqueueStatic(new THREE.PlaneGeometry(w, 0.024), jointMat, false, false, jObj.matrix);
      }
    }
  };

  // Continuous North Concrete Forecourt & Driveway directly connecting PG Block Road opening (x=12.2..16.0)
  // to Main Block North Side Entrance, Pedestrian Opening #1 (z=-92.0..-89.4), and Curved East Approach
  emitRibbon(
    -105.3,
    -91.0,
    4,
    0.02,
    () => [-32.0, 16.05],
    weatheredConcreteMat,
    0.18
  );
  // Concrete Pedestrian Path through Spine Curb Opening #1 (z = -92.0..-89.4) onto Curved Approach
  emitRibbon(
    -92.0,
    -89.4,
    4,
    0.022,
    (z) => [evaluateSingleArcFrontage(z).xGardenCurb, roadWestCurbX + 0.22],
    weatheredConcreteMat,
    0.22
  );
  emitApproachSection(zMin, canopyZMin, 24, 0.022, weatheredConcreteMat, 0.22, true);
  emitApproachSection(canopyZMin, canopyZMax, 12, 0.025, canopyPaverMat, 0.42, false);
  emitApproachSection(canopyZMax, -45.0, 22, 0.022, weatheredConcreteMat, 0.22, true);
  // Continuous South Apron connecting Curved Approach & Opening #3 (-45.0..-42.5) to Cross-Road #7 & Library-side Exit
  emitRibbon(
    -45.0,
    -42.5,
    4,
    0.022,
    () => [evaluateSingleArcFrontage(-45.0).xApproachInner, roadWestCurbX + 0.22],
    weatheredConcreteMat,
    0.22
  );
  emitRibbon(
    -45.0,
    -42.5,
    4,
    0.021,
    () => [-3.6, evaluateSingleArcFrontage(-45.0).xApproachInner + 0.08],
    weatheredConcreteMat,
    0.22
  );

  // =========================================================================
  // 3. LOW NARROW WEATHERED MUTED BLACK-AND-YELLOW CAMPUS EDGING (~13cm height)
  // =========================================================================
  const emitLowCurvedCurb = (
    z0: number,
    z1: number,
    getXCenter: (z: number) => number,
    addPhysics: boolean
  ) => {
    const len = z1 - z0;
    if (len < 0.4) return;
    const steps = Math.max(4, Math.ceil(len / 1.2));
    const halfW = curbWidth * 0.5;
    const stripeLen = 1.15; // Natural weathered longer block rhythm (~57cm per colour)

    const pos: number[] = [];
    const norm: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const pushQuad = (
      p0: [number, number, number],
      p1: [number, number, number],
      p2: [number, number, number],
      p3: [number, number, number],
      n: [number, number, number],
      u0: number,
      u1: number
    ) => {
      const b = pos.length / 3;
      pos.push(...p0, ...p1, ...p2, ...p3);
      norm.push(...n, ...n, ...n, ...n);
      uv.push(u0, 0, u0, 1, u1, 0, u1, 1);
      idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3);
    };

    let arc = 0;
    let prevX = 0;
    let prevZ = z0;
    let pLB: [number, number, number] = [0, 0, 0];
    let pRB: [number, number, number] = [0, 0, 0];
    let pLT: [number, number, number] = [0, 0, 0];
    let pRT: [number, number, number] = [0, 0, 0];
    let pU = 0;

    for (let i = 0; i <= steps; i++) {
      const z = z0 + (len * i) / steps;
      const cx = getXCenter(z);
      const dx = getXCenter(z + 0.15) - getXCenter(z - 0.15);
      const mag = Math.hypot(dx, 0.3) || 1;
      const nx = 0.3 / mag;
      const nz = -dx / mag;
      if (i > 0) arc += Math.hypot(cx - prevX, z - prevZ);
      prevX = cx;
      prevZ = z;
      const u = arc / stripeLen;

      const cLB: [number, number, number] = [cx - nx * halfW, 0, z - nz * halfW];
      const cRB: [number, number, number] = [cx + nx * halfW, 0, z + nz * halfW];
      const cLT: [number, number, number] = [cx - nx * halfW * 0.88, curbHeight, z - nz * halfW * 0.88];
      const cRT: [number, number, number] = [cx + nx * halfW * 0.88, curbHeight, z + nz * halfW * 0.88];

      if (i > 0) {
        pushQuad(pLT, pRT, cLT, cRT, [0, 1, 0], pU, u);
        pushQuad(pLB, pLT, cLB, cLT, [-nx, 0.15, -nz], pU, u);
        pushQuad(pRT, pRB, cRT, cRB, [nx, 0.15, nz], pU, u);
      } else {
        pushQuad(cLB, cRB, cLT, cRT, [0, 0, -1], 0, 0.25);
      }
      if (i === steps) {
        pushQuad(cRB, cLB, cRT, cLT, [0, 0, 1], u, u + 0.25);
      }
      pLB = cLB;
      pRB = cRB;
      pLT = cLT;
      pRT = cRT;
      pU = u;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(norm, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    ctx.enqueueStatic(geo, lowMutedCurbMat, false, true);

    if (addPhysics) {
      const colSegs = Math.max(1, Math.round(len / 3.2));
      for (let c = 0; c < colSegs; c++) {
        const za = z0 + (len * c) / colSegs;
        const zb = z0 + (len * (c + 1)) / colSegs;
        const zm = (za + zb) * 0.5;
        const xa = getXCenter(za);
        const xb = getXCenter(zb);
        const xm = getXCenter(zm);
        const segLen = Math.hypot(xb - xa, zb - za) + 0.04;
        const rotY = Math.atan2(xb - xa, zb - za);
        ctx.physics.createStaticBox(xm, curbHeight * 0.5, zm, curbWidth, curbHeight, segLen, rotY);
      }
    }
  };

  // NE Tree Bed West Edge low campus curbing (clean border beside Forecourt & Opening #1)
  emitLowCurvedCurb(-105.0, -92.0, () => 16.05 - curbWidth * 0.5, true);
  // Garden-side curb bordering crescent lawn (clears Opening #1 -92.0..-89.4, Flag Dais -69.5..-66.5, and South Apron -45.0..-42.5)
  emitLowCurvedCurb(-89.4, centerZ - 2.2, (z) => evaluateSingleArcFrontage(z).xGardenCurb + curbWidth * 0.5, true);
  emitLowCurvedCurb(centerZ + 2.2, -45.2, (z) => evaluateSingleArcFrontage(z).xGardenCurb + curbWidth * 0.5, true);

  // Clean low building planter edge (pauses cleanly at portico bay & open wing slots)
  emitLowCurvedCurb(
    MAIN_BLOCK_ARC_CONFIG.bldgMinZ,
    -82.5,
    (z) => evaluateSingleArcFrontage(z).xApproachInner - curbWidth * 0.5,
    true
  );
  emitLowCurvedCurb(
    -79.8,
    canopyZMin,
    (z) => evaluateSingleArcFrontage(z).xApproachInner - curbWidth * 0.5,
    true
  );
  emitLowCurvedCurb(
    canopyZMax,
    -55.8,
    (z) => evaluateSingleArcFrontage(z).xApproachInner - curbWidth * 0.5,
    true
  );
  emitLowCurvedCurb(
    -53.2,
    MAIN_BLOCK_ARC_CONFIG.bldgMaxZ,
    (z) => evaluateSingleArcFrontage(z).xApproachInner - curbWidth * 0.5,
    true
  );

  // =========================================================================
  // 4. RECOGNIZABLE CEREMONIAL FLAG-HOISTING DAIS & ACCESS
  // =========================================================================
  buildFlagHoistingArea(
    ctx,
    canopyPaverMat,
    flagDaisSandstoneMat,
    flagDaisGraniteMat,
    tricolorFlagTex,
    redPennantTex,
    bluePennantTex
  );

  // =========================================================================
  // 5. NATURAL MULTI-STEM CURVED ARECA PALM CLUSTERS & VARIED HEDGES
  // =========================================================================
  buildRefinedArecaPalmsAndHedges(ctx, caneTex, palmFrondTex, hedgeLeafTex);
}

function buildFlagHoistingArea(
  ctx: MainBlockFrontageContext,
  paverMat: THREE.MeshStandardMaterial,
  sandstoneMat: THREE.MeshStandardMaterial,
  graniteMat: THREE.MeshStandardMaterial,
  tricolorFlagTex: THREE.CanvasTexture,
  redPennantTex: THREE.CanvasTexture,
  bluePennantTex: THREE.CanvasTexture
): void {
  const cfg = MAIN_BLOCK_FLAG_PLATFORM_CONFIG;
  const cx = cfg.centerX;
  const cz = cfg.centerZ;
  const totalH = cfg.lowerHeight + cfg.upperHeight;
  const obj = new THREE.Object3D();

  const emitBox = (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    hasCol = false,
    cast = true
  ) => {
    obj.position.set(x, y, z);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    obj.updateMatrix();
    ctx.enqueueStatic(new THREE.BoxGeometry(w, h, d), mat, cast, true, obj.matrix);
    if (hasCol) ctx.physics.createStaticBox(x, y, z, w, h, d);
  };

  // Paved pedestrian walkway connecting canopy approach (x=12.6) -> Flag Dais -> Parallel Road crosswalk (x=19.2)
  emitBox(15.9, 0.024, cz, 6.4, 0.048, 2.75, paverMat, false, false);
  // Subtle stone edging along walkway borders
  emitBox(15.9, 0.036, cz - 1.44, 6.2, 0.072, 0.12, sandstoneMat, false, false);
  emitBox(15.9, 0.036, cz + 1.44, 6.2, 0.072, 0.12, sandstoneMat, false, false);

  // Ceremonial 2-tier Flag-Hoisting Dais (warm sandstone lower step + dark granite coping deck)
  emitBox(cx, cfg.lowerHeight * 0.5, cz, cfg.lowerWidth, cfg.lowerHeight, cfg.lowerDepth, sandstoneMat, true);
  emitBox(cx, cfg.lowerHeight + cfg.upperHeight * 0.5, cz, cfg.upperWidth, cfg.upperHeight, cfg.upperDepth, graniteMat, true);
  // Subtle sandstone top trim coping around pedestal deck
  emitBox(cx, totalH + 0.015, cz, cfg.upperWidth - 0.16, 0.03, cfg.upperDepth - 0.16, sandstoneMat, false, false);

  // Four modest corner bollard finials at outer plinth corners (helps Flag Dais stand out cleanly)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const bx = cx + sx * (cfg.lowerWidth * 0.5 - 0.14);
      const bz = cz + sz * (cfg.lowerDepth * 0.5 - 0.14);
      emitBox(bx, cfg.lowerHeight + 0.12, bz, 0.16, 0.24, 0.16, sandstoneMat, false);
    }
  }

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xe6ecf2,
    roughness: 0.34,
    metalness: 0.3,
  });
  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xd19f2a,
    roughness: 0.28,
    metalness: 0.85,
  });
  ctx.disposables.push(steelMat, goldMat);

  // Flagpole base sleeve + tapered pole + finial
  obj.position.set(cx, totalH + 0.11, cz);
  obj.rotation.set(0, 0, 0);
  obj.updateMatrix();
  ctx.enqueueStatic(new THREE.CylinderGeometry(0.11, 0.16, 0.22, 12), graniteMat, true, true, obj.matrix);

  obj.position.set(cx, totalH + cfg.poleHeight * 0.5, cz);
  obj.updateMatrix();
  ctx.enqueueStatic(
    new THREE.CylinderGeometry(cfg.poleTopRadius, cfg.poleBaseRadius, cfg.poleHeight, 12),
    steelMat,
    true,
    true,
    obj.matrix
  );
  ctx.physics.createStaticCylinder(cx, totalH + cfg.poleHeight * 0.5, cz, cfg.poleHeight, 0.08);
  obj.position.set(cx, totalH + cfg.poleHeight + 0.09, cz);
  obj.updateMatrix();
  ctx.enqueueStatic(new THREE.SphereGeometry(0.085, 12, 10), goldMat, true, false, obj.matrix);

  const makeWindFlag = (x: number, yTop: number, z: number, w: number, h: number, tex: THREE.CanvasTexture, seed: number) => {
    const geo = new THREE.PlaneGeometry(w, h, 18, 8);
    geo.translate(w * 0.5, -h * 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    });
    const u = ctx.wind.uniforms;
    mat.customProgramCacheKey = () => `cvrFlagWind16C_${seed.toFixed(2)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindEnabled = u.uWindEnabled;
      shader.uniforms.uWindPhase = u.uWindPhase;
      shader.uniforms.uLeafPhase = u.uLeafPhase;
      shader.uniforms.uWindStrength = u.uWindStrength;
      shader.vertexShader =
        `
        uniform float uWindEnabled;
        uniform float uWindPhase;
        uniform float uLeafPhase;
        uniform float uWindStrength;
      ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float hoistT = clamp(uv.x, 0.0, 1.0);
        float amp = (0.04 + 0.09 * uWindStrength) * pow(hoistT, 1.25);
        float wave = sin(uWindPhase * 2.2 - hoistT * 5.2 + ${(seed * 3.1).toFixed(2)})
                   + 0.45 * cos(uLeafPhase * 1.4 - hoistT * 8.4 + uv.y * 2.4);
        transformed.z += wave * amp * max(uWindEnabled, 0.35);
        `
      );
    };
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, yTop, z);
    mesh.rotation.y = Math.PI * 0.2;
    mesh.castShadow = true;
    ctx.group.add(mesh);
    ctx.disposables.push(geo, mat);
  };

  makeWindFlag(cx + 0.04, totalH + cfg.poleHeight - 0.12, cz, 1.46, 0.96, tricolorFlagTex, 1.0);

  // Subtle crimson & royal-blue college banner poles inside the crescent lawn matching photos
  for (const [px, pz, tex, seed] of [
    [15.2, cz - 6.8, redPennantTex, 2.1],
    [15.2, cz + 6.8, bluePennantTex, 4.3],
  ] as [number, number, THREE.CanvasTexture, number][]) {
    obj.position.set(px, 2.15, pz);
    obj.rotation.set(0, 0, 0);
    obj.updateMatrix();
    ctx.enqueueStatic(new THREE.CylinderGeometry(0.026, 0.038, 4.3, 8), steelMat, true, true, obj.matrix);
    makeWindFlag(px + 0.03, 4.2, pz, 0.9, 0.6, tex, seed);
  }
}

/**
 * Replaces repetitive stiff diagonal poles with realistic curved multi-stem Areca palm clumps
 * featuring organic S-curved ringed trunks, dense low/mid/upper leafy frond rosettes,
 * natural height & orientation variation, and trimmed irregular hedge clusters.
 */
function buildRefinedArecaPalmsAndHedges(
  ctx: MainBlockFrontageContext,
  caneTex: THREE.CanvasTexture,
  palmFrondTex: THREE.CanvasTexture,
  hedgeLeafTex: THREE.CanvasTexture
): void {
  const isInOpenWindowLanding = (z: number) =>
    (z >= -82.5 && z <= -79.8) || (z >= -55.8 && z <= -53.2);

  const clusterZonesZ: number[] = [
    -89.6, -86.8, -84.0,        // North wing clumps
    -78.4, -75.4,               // North-center clumps
    -60.6, -57.6,               // South-center clumps
    -51.6, -48.8, -46.2,        // South wing clumps
  ];

  // Curved S-arc cane geometry: bows naturally outward & upward without rigid straight skewers
  const caneGeo = createCurvedArecaCaneGeometry();
  const caneMat = new THREE.MeshStandardMaterial({
    color: 0xbec5a8,
    map: caneTex,
    roughness: 0.78,
    metalness: 0.0,
  });
  caneMat.customProgramCacheKey = () => 'arecaStemWind_u16c';
  caneMat.onBeforeCompile = (shader) => {
    ctx.patchVegetationWindShader(shader, 0.18, 1.0, 0.022);
  };

  interface CanePlacement {
    x: number;
    z: number;
    yaw: number;
    rScale: number;
    hScale: number;
    crownLocal: THREE.Vector3;
    midLocal: THREE.Vector3;
    tier: number;
    fronds: number;
  }
  const canes: CanePlacement[] = [];

  clusterZonesZ.forEach((baseZ, cIdx) => {
    const aBase = evaluateSingleArcFrontage(baseZ);
    const rootCenterX = THREE.MathUtils.lerp(aBase.xBuildingEastWall + 0.56, aBase.xApproachInner - 0.34, 0.35 + hash01(cIdx * 17) * 0.35);
    const clumpSize = 7 + (cIdx % 3); // 7-9 stems tightening naturally at root clump
    for (let s = 0; s < clumpSize; s++) {
      const r1 = hash01(cIdx * 37 + s * 11 + 1);
      const r2 = hash01(cIdx * 37 + s * 11 + 2);
      const r3 = hash01(cIdx * 37 + s * 11 + 3);
      const r4 = hash01(cIdx * 37 + s * 11 + 4);

      const sz = baseZ + (r1 - 0.5) * 0.92;
      if (isInOpenWindowLanding(sz)) continue;
      const sx = rootCenterX + (r2 - 0.5) * 0.44;
      const tier = s % 3;
      // Shorter lush bushes at base + mid-canopy arches + selective tall plumes (never hides canopy sign!)
      const hScale =
        tier === 0
          ? 1.55 + r3 * 1.15   // 1.55m - 2.70m leafy lower skirt shoots
          : tier === 1
            ? 2.85 + r3 * 1.45 // 2.85m - 4.30m mid arching canes
            : 4.4 + r3 * 1.7;  // 4.40m - 6.10m mature graceful crowns
      const rScale = (tier === 0 ? 0.65 : tier === 1 ? 0.85 : 1.05) * (0.85 + r4 * 0.32);

      // Vary azimuth radially around the East/approach semicircle rather than uniform single tilt!
      const yaw = aBase.tangentYaw + (s / clumpSize - 0.5) * Math.PI * 1.15 + (r4 - 0.5) * 0.45;
      // Exact tip point matches createCurvedArecaCaneGeometry curve displacement along local +X = 0.24
      const bowAtTip = 0.24;
      const crownLocal = new THREE.Vector3(bowAtTip * Math.cos(yaw) * rScale + 0.22 * Math.cos(yaw), hScale * 0.97, -bowAtTip * Math.sin(yaw) * rScale - 0.22 * Math.sin(yaw));
      const midLocal = new THREE.Vector3(0.11 * Math.cos(yaw), hScale * 0.64, -0.11 * Math.sin(yaw));

      canes.push({
        x: sx,
        z: sz,
        yaw,
        rScale,
        hScale,
        crownLocal,
        midLocal,
        tier,
        fronds: tier === 2 ? 9 : tier === 1 ? 7 : 5,
      });
    }
  });

  const caneInst = new THREE.InstancedMesh(caneGeo, caneMat, canes.length);
  caneInst.castShadow = true;
  caneInst.receiveShadow = true;

  const frondGeo = createArchedPinnateFrondGeometry();
  const frondMat = new THREE.MeshStandardMaterial({
    map: palmFrondTex,
    alphaTest: 0.28,
    transparent: false,
    alphaToCoverage: true,
    side: THREE.DoubleSide,
    roughness: 0.68,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });
  const patchFrondWind = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    const u = ctx.wind.uniforms;
    shader.uniforms.uWindEnabled = u.uWindEnabled;
    shader.uniforms.uWindPhase = u.uWindPhase;
    shader.uniforms.uGustPhase = u.uGustPhase;
    shader.uniforms.uLeafPhase = u.uLeafPhase;
    shader.uniforms.uWindDir = u.uWindDir;
    shader.uniforms.uWindStrength = u.uWindStrength;
    shader.vertexShader =
      `
      uniform float uWindEnabled;
      uniform float uWindPhase;
      uniform float uGustPhase;
      uniform float uLeafPhase;
      uniform vec2 uWindDir;
      uniform float uWindStrength;
    ` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `
      #include <begin_vertex>
      #ifdef USE_INSTANCING
      if (uWindEnabled > 0.001) {
        vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float reach = clamp(position.z / 2.35, 0.0, 1.0);
        float tipWeight = reach * reach;
        float phase = instPos.x * 0.47 + instPos.y * 0.31 + instPos.z * 0.53;
        float gust = 0.5 + 0.5 * sin(uGustPhase - dot(instPos.xz, uWindDir) * 0.05);
        float sway = (0.55 * sin(uWindPhase * 1.3 + phase) + 0.45 * gust) * (0.55 + 0.45 * uWindStrength);
        float flutter = 0.32 * sin(uLeafPhase * 1.15 + phase + position.x * 4.5);
        transformed.y += (sway * 0.13 + flutter * 0.045) * reach * uWindEnabled;
        transformed.x += (sway * 0.075 + flutter * 0.055) * tipWeight * uWindEnabled;
        transformed.z += sway * 0.04 * tipWeight * uWindEnabled;
      }
      #endif
      `
    );
  };
  frondMat.customProgramCacheKey = () => 'arecaFrondWind_u16c';
  frondMat.onBeforeCompile = patchFrondWind;

  const frondDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  frondDepthMat.map = palmFrondTex;
  frondDepthMat.alphaTest = 0.28;
  frondDepthMat.customProgramCacheKey = () => 'arecaFrondDepthWind_u16c';
  frondDepthMat.onBeforeCompile = patchFrondWind;

  // Include 2 lush mid-height foliage fronds on taller canes so trunks look clothed, never bare stilts
  const totalFronds = canes.reduce((sum, c) => sum + c.fronds + (c.tier > 0 ? 2 : 0), 0);
  const frondInst = new THREE.InstancedMesh(frondGeo, frondMat, totalFronds);
  frondInst.castShadow = true;
  frondInst.receiveShadow = false;
  frondInst.customDepthMaterial = frondDepthMat;

  const cDummy = new THREE.Object3D();
  const fDummy = new THREE.Object3D();
  let fIdx = 0;

  canes.forEach((c, idx) => {
    cDummy.position.set(c.x, 0.0, c.z);
    cDummy.rotation.set(0, c.yaw, 0);
    cDummy.scale.set(c.rScale, c.hScale, c.rScale);
    cDummy.updateMatrix();
    caneInst.setMatrixAt(idx, cDummy.matrix);

    const cx = c.x + c.crownLocal.x;
    const cy = c.crownLocal.y;
    const cz = c.z + c.crownLocal.z;

    for (let f = 0; f < c.fronds; f++) {
      const fSeed = hash01(idx * 43 + f * 17 + 9);
      const isInner = f < Math.ceil(c.fronds * 0.4);
      const spreadT = f / Math.max(1, c.fronds - 1) - 0.5;
      // Fan predominantly toward East/North/South so fronds stay clear of building interior walls
      const frondYaw = Math.PI * 0.5 + spreadT * (Math.PI * 1.12) + (fSeed - 0.5) * 0.35;
      const pitch = isInner ? -0.62 - fSeed * 0.28 : -0.15 - fSeed * 0.34;
      const roll = (fSeed - 0.5) * 0.42;
      const fScale = (0.72 + fSeed * 0.34) * (0.72 + c.hScale * 0.052);

      fDummy.position.set(cx, cy, cz);
      fDummy.rotation.set(pitch, frondYaw, roll, 'YXZ');
      fDummy.scale.set(fScale, fScale, fScale);
      fDummy.updateMatrix();
      frondInst.setMatrixAt(fIdx++, fDummy.matrix);
    }

    if (c.tier > 0) {
      for (let m = 0; m < 2; m++) {
        const mSeed = hash01(idx * 61 + m * 29 + 3);
        const mx = c.x + c.midLocal.x;
        const my = c.midLocal.y;
        const mz = c.z + c.midLocal.z;
        const mYaw = Math.PI * 0.5 + (m === 0 ? -0.75 : 0.75) + (mSeed - 0.5) * 0.4;
        fDummy.position.set(mx, my, mz);
        fDummy.rotation.set(-0.28 - mSeed * 0.22, mYaw, (mSeed - 0.5) * 0.3, 'YXZ');
        fDummy.scale.setScalar(0.68 + mSeed * 0.24);
        fDummy.updateMatrix();
        frondInst.setMatrixAt(fIdx++, fDummy.matrix);
      }
    }
  });

  caneInst.instanceMatrix.needsUpdate = true;
  caneInst.computeBoundingSphere();
  frondInst.instanceMatrix.needsUpdate = true;
  frondInst.computeBoundingSphere();
  ctx.group.add(caneInst, frondInst);
  ctx.disposables.push(caneGeo, caneMat, caneInst, frondGeo, frondMat, frondDepthMat, frondInst);

  // Subtle multi-tone natural Duranta/Boxwood trimmed hedges with varied irregular clusters
  const hedgeMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: hedgeLeafTex,
    roughness: 0.86,
    metalness: 0.0,
  });
  hedgeMat.customProgramCacheKey = () => 'mainFrontShrubWind_u16c';
  hedgeMat.onBeforeCompile = (shader) => {
    ctx.patchVegetationWindShader(shader, -0.32, 0.45, 0.02);
  };

  const hedgeGeo = new THREE.DodecahedronGeometry(0.38, 1);
  hedgeGeo.scale(1.15, 0.76, 1.18);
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
  const shrubs: ShrubNode[] = [];

  for (const [z0, z1] of [
    [-90.2, -82.7],
    [-79.6, -73.8],
    [-62.2, -56.0],
    [-53.0, -45.6],
  ]) {
    for (let z = z0; z <= z1; z += 0.72) {
      if (isInOpenWindowLanding(z)) continue;
      const a = evaluateSingleArcFrontage(z);
      const r1 = hash01(z * 17.3);
      const r2 = hash01(z * 31.7 + 5);
      shrubs.push({
        x: a.xApproachInner - 0.5 + (r2 - 0.5) * 0.14,
        y: 0.2,
        z,
        sx: 0.74 + r1 * 0.24,
        sy: 0.68 + r2 * 0.2,
        sz: 0.88 + r1 * 0.22,
        yaw: r1 * Math.PI,
        tint: r2 > 0.6 ? 0x568c32 : r2 > 0.28 ? 0x457828 : 0x3b6a23,
      });
    }
  }

  for (let z = -90.0; z <= -46.0; z += 0.92) {
    if (z >= -71.2 && z <= -64.8) continue; // Keep Flag-Hoisting entrance & foreground completely open
    const a = evaluateSingleArcFrontage(z);
    if (MAIN_BLOCK_ARC_CONFIG.roadWestCurbX - a.xGardenCurb < 1.25) continue;
    const r1 = hash01(z * 23.7 + 11);
    const r2 = hash01(z * 41.3 + 19);
    const s = 0.72 + r1 * 0.36;
    shrubs.push({
      x: a.xGardenCurb + 0.62 + (r2 - 0.5) * 0.16,
      y: 0.22 * s,
      z,
      sx: s * (0.95 + r2 * 0.25),
      sy: s * (0.82 + r1 * 0.22),
      sz: s * (1.02 + r1 * 0.2),
      yaw: r2 * Math.PI * 2,
      tint: r1 > 0.65 ? 0x619938 : r1 > 0.3 ? 0x4d822d : 0x3f7024,
    });
  }

  // Framing low corner shrub accents around outer Flag-Hoisting garden edges
  for (const [fx, fz, tint] of [
    [15.1, -71.8, 0x599034],
    [17.0, -71.7, 0x4a7d2b],
    [15.1, -64.2, 0x4a7d2b],
    [17.0, -64.3, 0x599034],
  ] as [number, number, number][]) {
    shrubs.push({ x: fx, y: 0.22, z: fz, sx: 0.9, sy: 0.74, sz: 0.9, yaw: fx, tint });
  }

  const shrubInst = new THREE.InstancedMesh(hedgeGeo, hedgeMat, shrubs.length);
  shrubInst.castShadow = false;
  shrubInst.receiveShadow = true;
  const sDummy = new THREE.Object3D();
  const col = new THREE.Color();
  shrubs.forEach((sp, i) => {
    sDummy.position.set(sp.x, sp.y, sp.z);
    sDummy.rotation.set(0, sp.yaw, 0);
    sDummy.scale.set(sp.sx, sp.sy, sp.sz);
    sDummy.updateMatrix();
    shrubInst.setMatrixAt(i, sDummy.matrix);
    col.setHex(sp.tint);
    shrubInst.setColorAt(i, col);
  });
  shrubInst.instanceMatrix.needsUpdate = true;
  if (shrubInst.instanceColor) shrubInst.instanceColor.needsUpdate = true;
  shrubInst.computeBoundingSphere();
  ctx.group.add(shrubInst);
  ctx.disposables.push(hedgeGeo, hedgeMat, shrubInst);
}

/** Graceful curved & bowed unit-height Areca palm stem geometry (+X organic arc along Y). */
function createCurvedArecaCaneGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.028, 0.062, 1.0, 6, 8, false);
  geo.translate(0, 0.5, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    // Natural outward parabolic bow + slight S-gracefulness + swollen bamboo root collar
    const rootSwell = 1.0 + 0.35 * Math.exp(-y * 9.0);
    const ringFactor = rootSwell * (1.0 + 0.07 * Math.pow(Math.sin(y * Math.PI * 11), 6));
    const bowX = 0.24 * y * y + 0.05 * Math.sin(y * Math.PI);
    pos.setX(i, pos.getX(i) * ringFactor + bowX);
    pos.setZ(i, pos.getZ(i) * ringFactor);
  }
  geo.computeVertexNormals();
  return geo;
}

function createArecaCaneTexture(): THREE.CanvasTexture {
  const w = 128;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  // Natural gradient from warm woody tan base -> mottled olive bamboo -> fresh green crownshaft
  const grad = ctx.createLinearGradient(0, h, 0, 0);
  grad.addColorStop(0.0, '#6e654d');
  grad.addColorStop(0.28, '#7b7d54');
  grad.addColorStop(0.75, '#687e3e');
  grad.addColorStop(1.0, '#5a8234');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle bamboo node growth rings
  for (let r = 0; r < 14; r++) {
    const ry = h * (r / 14);
    ctx.fillStyle = 'rgba(42, 46, 26, 0.35)';
    ctx.fillRect(0, ry, w, 4);
    ctx.fillStyle = 'rgba(220, 215, 175, 0.22)';
    ctx.fillRect(0, ry + 4, w, 3);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createArchedPinnateFrondGeometry(): THREE.BufferGeometry {
  const segZ = 9;
  const lenZ = 2.35;
  const halfW = 0.72;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    const z = t * lenZ;
    const archY = 0.44 * Math.sin(t * Math.PI * 0.7) - 0.76 * Math.pow(t, 2.0);
    const w = halfW * (0.28 + 0.72 * Math.sin(Math.pow(t, 0.65) * Math.PI));
    const droopEdgeY = archY - 0.19 * w;
    positions.push(-w, droopEdgeY, z, 0, archY, z, w, droopEdgeY, z);
    uvs.push(0.0, t, 0.5, t, 1.0, t);
    if (iz < segZ) {
      const a = iz * 3;
      indices.push(a, a + 3, a + 1, a + 1, a + 3, a + 4, a + 1, a + 4, a + 2, a + 2, a + 4, a + 5);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createArecaFrondTexture(): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, w, h);

  const rachisGrad = ctx.createLinearGradient(0, h, 0, 0);
  rachisGrad.addColorStop(0.0, '#789438');
  rachisGrad.addColorStop(0.6, '#487028');
  rachisGrad.addColorStop(1.0, '#5a8032');
  ctx.strokeStyle = rachisGrad;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(w * 0.5, h);
  ctx.lineTo(w * 0.5, 8);
  ctx.stroke();

  const pairs = 30;
  for (let i = 1; i <= pairs; i++) {
    const t = i / (pairs + 1);
    const py = h * (1.0 - t);
    const reachScale = 0.28 + 0.76 * Math.sin(Math.pow(t, 0.72) * Math.PI);
    const span = w * 0.48 * reachScale;
    const tipDrop = (26 + t * 42) * reachScale;

    for (const dir of [-1, 1]) {
      const greenLight = 29 + ((i * 7 + (dir > 0 ? 5 : 0)) % 13);
      const sat = 42 + ((i * 11) % 14);
      const leafGrad = ctx.createLinearGradient(w * 0.5, py, w * 0.5 + dir * span, py - tipDrop);
      leafGrad.addColorStop(0.0, `hsl(98, ${sat}%, ${Math.max(18, greenLight - 8)}%)`);
      leafGrad.addColorStop(0.65, `hsl(104, ${sat}%, ${greenLight}%)`);
      leafGrad.addColorStop(1.0, `hsl(88, ${sat}%, ${greenLight + 8}%)`);

      ctx.fillStyle = leafGrad;
      ctx.beginPath();
      ctx.moveTo(w * 0.5 + dir * 2, py + 5.5);
      ctx.quadraticCurveTo(w * 0.5 + dir * span * 0.56, py - tipDrop * 0.65 - 4.5, w * 0.5 + dir * span, py - tipDrop);
      ctx.quadraticCurveTo(w * 0.5 + dir * span * 0.54, py - tipDrop * 0.35 + 6.5, w * 0.5 + dir * 2, py - 5.5);
      ctx.closePath();
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  return tex;
}

/** Weathered, faded ochre-yellow & dusty charcoal campus curb texture with aggregate grain. */
function createMutedWeatheredCurbTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#b49a56'; // Muted sunlit ochre-yellow (not neon)
  ctx.fillRect(0, 0, 128, h);
  ctx.fillStyle = '#36383c'; // Natural dusty charcoal-black
  ctx.fillRect(128, 0, 128, h);

  // Exposed subtle concrete aggregate scuffing & weathered grey wear along joints
  for (let i = 0; i < 360; i++) {
    const x = hash01(i * 4.3) * w;
    const y = hash01(i * 7.9) * h;
    ctx.fillStyle = hash01(i * 11.1) > 0.5 ? 'rgba(135,130,122,0.22)' : 'rgba(55,52,48,0.16)';
    ctx.fillRect(x, y, 3, 2);
  }
  // Precast kerb block vertical joint hairlines
  ctx.fillStyle = 'rgba(30,30,28,0.38)';
  ctx.fillRect(127, 0, 2, h);
  ctx.fillRect(0, 0, 2, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBermudaLawnTextures(): { map: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const diff = document.createElement('canvas');
  diff.width = size;
  diff.height = size;
  const dCtx = diff.getContext('2d')!;
  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d')!;

  dCtx.fillStyle = '#4f7f38';
  dCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#787878';
  bCtx.fillRect(0, 0, size, size);

  // Subtle organic lawn tonal patches + fine grass blade texture
  for (let i = 0; i < 90; i++) {
    const x = hash01(i * 6.1) * size;
    const y = hash01(i * 11.3) * size;
    const r = 24 + hash01(i * 17.7) * 52;
    dCtx.fillStyle = hash01(i * 23.1) > 0.5 ? 'rgba(105,152,62,0.08)' : 'rgba(48,84,32,0.08)';
    dCtx.beginPath();
    dCtx.arc(x, y, r, 0, Math.PI * 2);
    dCtx.fill();
  }
  for (let i = 0; i < 3200; i++) {
    const x = hash01(i * 3.1) * size;
    const y = hash01(i * 7.3) * size;
    const lum = 26 + hash01(i * 13.7) * 22;
    dCtx.fillStyle = `hsla(96, 42%, ${lum}%, 0.45)`;
    dCtx.fillRect(x, y, 2, 3);
    const bv = Math.floor(100 + hash01(i * 19.3) * 65);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 3);
  }

  const mk = (c: HTMLCanvasElement, color: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    if (color) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: mk(diff, true), bumpMap: mk(bump, false) };
}

function createHedgeLeafTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#a2a898';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 720; i++) {
    const x = hash01(i * 3.1) * size;
    const y = hash01(i * 7.3) * size;
    const r = 4 + hash01(i * 11.7) * 7;
    const lum = 54 + hash01(i * 23.1) * 38;
    ctx.fillStyle = `rgb(${lum - 6},${lum + 10},${lum - 14})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, hash01(i * 29.3) * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWeatheredConcreteTextures(): {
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

  dCtx.fillStyle = '#b4afa4';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 180; i++) {
    const x = hash01(i * 5.7) * size;
    const y = hash01(i * 9.3) * size;
    const rad = 16 + hash01(i * 13.1) * 44;
    dCtx.fillStyle = hash01(i * 19.7) > 0.5 ? 'rgba(92,88,80,0.06)' : 'rgba(220,216,208,0.05)';
    dCtx.beginPath();
    dCtx.arc(x, y, rad, 0, Math.PI * 2);
    dCtx.fill();
  }
  for (let i = 0; i < 2400; i++) {
    const x = hash01(i * 3.7) * size;
    const y = hash01(i * 11.3) * size;
    const lum = Math.floor(145 + hash01(i * 17.1) * 65);
    dCtx.fillStyle = `rgba(${lum},${lum - 3},${lum - 7},0.18)`;
    dCtx.fillRect(x, y, 2, 2);
    const bVal = Math.floor(108 + hash01(i * 23.9) * 40);
    bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  const setupTex = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: setupTex(diff, true), roughnessMap: setupTex(rough, false), bumpMap: setupTex(bump, false) };
}

function createGreyInterlockingPaverTextures(): {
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

  dCtx.fillStyle = '#5c5954';
  dCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#303030';
  bCtx.fillRect(0, 0, size, size);

  const cols = 8;
  const rows = 16;
  const cw = size / cols;
  const rh = size / rows;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let c = -1; c <= cols; c++) {
      const x = c * cw + offset;
      const y = r * rh;
      const tone = hash01(r * 31 + c * 17);
      const lum = Math.floor(156 + (tone - 0.5) * 28);
      dCtx.fillStyle = `rgb(${lum + 3},${lum},${lum - 5})`;
      dCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      rCtx.fillStyle = tone > 0.5 ? '#c6c6c6' : '#d8d8d8';
      rCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
      bCtx.fillStyle = '#b8b8b8';
      bCtx.fillRect(x + 2, y + 2, cw - 4, rh - 4);
    }
  }
  const setupTex = (c: HTMLCanvasElement, isColor: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    if (isColor) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  };
  return { map: setupTex(diff, true), roughnessMap: setupTex(rough, false), bumpMap: setupTex(bump, false) };
}

function createMulchedBedTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#473425';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    const x = hash01(i * 4.3) * size;
    const y = hash01(i * 9.7) * size;
    const lum = 18 + hash01(i * 15.1) * 16;
    ctx.fillStyle = `hsl(26, 32%, ${lum}%)`;
    ctx.fillRect(x, y, 4, 2);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCeremonialFlagTexture(style: 'tricolor' | 'crimson' | 'royal'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 170;
  const ctx = canvas.getContext('2d')!;
  if (style === 'tricolor') {
    ctx.fillStyle = '#e06d1a';
    ctx.fillRect(0, 0, 256, 56);
    ctx.fillStyle = '#f4f4f6';
    ctx.fillRect(0, 56, 256, 58);
    ctx.fillStyle = '#157435';
    ctx.fillRect(0, 114, 256, 56);
    ctx.strokeStyle = '#1d3c8a';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(128, 85, 20, 0, Math.PI * 2);
    ctx.stroke();
    for (let s = 0; s < 12; s++) {
      const a = (s / 12) * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(128, 85);
      ctx.lineTo(128 + Math.cos(a) * 19, 85 + Math.sin(a) * 19);
      ctx.stroke();
    }
  } else if (style === 'crimson') {
    ctx.fillStyle = '#b91c1c';
    ctx.fillRect(0, 0, 256, 170);
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 154);
  } else {
    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, 256, 170);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 240, 154);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

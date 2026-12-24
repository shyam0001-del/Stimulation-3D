import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import helvetikerBoldFont from '../assets/fonts/helvetiker_bold.typeface.json';
import { PhysicsWorld } from './PhysicsWorld';
import { EnvironmentalWind } from './EnvironmentalWind';
import { CampusZone } from '../types/game';
import { buildWalkableMainBlock } from './MainBlockBuilder';
import { buildMainBlockAuthenticFrontage } from './MainBlockFrontageBuilder';
import { buildWalkableCentralLibrary } from './CentralLibraryBuilder';
import { buildLibraryExpandedFrontage, getLibraryGardenTreeConfigs } from './LibraryFrontageBuilder';
import {
  buildCSEWalkwayAndCellar,
  CSE_PHASE_A_LAYOUT,
  getCSEWalkwayTreeConfigs,
} from './CSEWalkwayCellarBuilder';

export class CVRCampusMap {
  public group: THREE.Group;
  private physics: PhysicsWorld;
  private gltfLoader: GLTFLoader;

  // Track allocated resources for clean disposal
  private disposables: { dispose: () => void }[] = [];

  // Static geometry batching bucket keyed by material UUID + shadow flags
  private staticBatches: Map<
    string,
    {
      mat: THREE.Material;
      castShadow: boolean;
      receiveShadow: boolean;
      geos: THREE.BufferGeometry[];
    }
  > = new Map();
  private readonly batchObj = new THREE.Object3D();

  // Procedural Canvas Textures
  private gateSignTex!: THREE.CanvasTexture;
  private sandstoneTex!: THREE.CanvasTexture;
  private emblemTex!: THREE.Texture;
  private curbTex!: THREE.CanvasTexture;
  private woodGrainTex!: THREE.CanvasTexture;
  private mainBlockSignTex!: THREE.CanvasTexture;
  private roofSignTex!: THREE.CanvasTexture;
  private pgBlockSignTex!: THREE.CanvasTexture;
  private librarySignTex!: THREE.CanvasTexture;
  private firstYearSignTex!: THREE.CanvasTexture;
  private cseSignTex!: THREE.CanvasTexture;
  private noticeTex!: THREE.CanvasTexture;
  private busSignTex!: THREE.CanvasTexture;
  private solarTex!: THREE.CanvasTexture;
  private asphaltPbrMap!: THREE.CanvasTexture;
  private asphaltRoughnessMap!: THREE.CanvasTexture;
  private woodSlatMap!: THREE.CanvasTexture;
  private woodSlatRoughnessMap!: THREE.CanvasTexture;
  private woodSlatBumpMap!: THREE.CanvasTexture;
  private sandstoneMap!: THREE.CanvasTexture;
  private sandstoneRoughnessMap!: THREE.CanvasTexture;
  private sandstoneBumpMap!: THREE.CanvasTexture;
  private stackedStoneMap!: THREE.CanvasTexture;
  private stackedStoneRoughnessMap!: THREE.CanvasTexture;
  private stackedStoneBumpMap!: THREE.CanvasTexture;
  private forecourtPaversMap!: THREE.CanvasTexture;
  private forecourtPaversRoughnessMap!: THREE.CanvasTexture;
  private forecourtPaversBumpMap!: THREE.CanvasTexture;
  private standingLettersTex!: THREE.CanvasTexture;

  public waypointChevron?: THREE.Mesh;
  private wind: EnvironmentalWind;
  private instancedShrubs: { x: number; y: number; z: number; scale: number; matType: 'shrub' | 'yellow' | 'lime' }[] = [];
  private windowNightUniform = { value: 0 };
  private lastNightFactor = -1;
  private lampEmissiveMat?: THREE.MeshStandardMaterial;
  private gateDownlightMat?: THREE.MeshStandardMaterial;
  private lightPoolMesh?: THREE.InstancedMesh;
  private lightPoolMat?: THREE.MeshBasicMaterial;
  private dynamicNightLights: { light: THREE.PointLight | THREE.SpotLight; maxIntensity: number }[] = [];
  private signEmissiveMats: { mat: THREE.MeshStandardMaterial; scale: number }[] = [];
  private mainBlockInteriorGroup?: THREE.Group;
  private libraryInteriorGroup?: THREE.Group;
  private cseProximityLights: {
    light: THREE.PointLight;
    baseIntensity: number;
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    cellarOnly: boolean;
  }[] = [];

  // Materials dictionary
  private materials!: {
    grass: THREE.MeshStandardMaterial;
    grassLawn: THREE.MeshStandardMaterial;
    redSoil: THREE.MeshStandardMaterial;
    avenueConcrete: THREE.MeshStandardMaterial;
    asphalt: THREE.MeshStandardMaterial;
    highwayAsphalt: THREE.MeshStandardMaterial;
    forecourtPavers: THREE.MeshStandardMaterial;
    roadMarking: THREE.MeshStandardMaterial;
    concrete: THREE.MeshStandardMaterial;
    curbStripe: THREE.MeshStandardMaterial;
    sandstoneMonument: THREE.MeshStandardMaterial;
    concreteBorder: THREE.MeshStandardMaterial;
    woodPillar: THREE.MeshStandardMaterial;
    gateDarkFrame: THREE.MeshStandardMaterial;
    chromeStrut: THREE.MeshStandardMaterial;
    chromeLetter: THREE.MeshStandardMaterial;
    ironGateBlack: THREE.MeshStandardMaterial;
    gateGold: THREE.MeshStandardMaterial;
    monumentCharcoal: THREE.MeshStandardMaterial;
    planterStone: THREE.MeshStandardMaterial;
    boundaryWall: THREE.MeshStandardMaterial;
    flowerYellow: THREE.MeshStandardMaterial;
    flowerLime: THREE.MeshStandardMaterial;
    maroonWall: THREE.MeshStandardMaterial;
    mainBlockBeige: THREE.MeshStandardMaterial;
    academicWall: THREE.MeshStandardMaterial;
    academicCornice: THREE.MeshStandardMaterial;
    sandSoil: THREE.MeshStandardMaterial;
    granitePillar: THREE.MeshStandardMaterial;
    windowGlass: THREE.MeshStandardMaterial;
    busWindowGlass: THREE.MeshStandardMaterial;
    windowFrameWhite: THREE.MeshStandardMaterial;
    solarPanel: THREE.MeshStandardMaterial;
    shedRoofRed: THREE.MeshStandardMaterial;
    quadTowerBrown: THREE.MeshStandardMaterial;
    busYellow: THREE.MeshStandardMaterial;
    busTire: THREE.MeshStandardMaterial;
    busRoofWhite: THREE.MeshStandardMaterial;
    treeTrunk: THREE.MeshStandardMaterial;
    treeFoliage1: THREE.MeshStandardMaterial;
    treeFoliage2: THREE.MeshStandardMaterial;
    hedgeGreen: THREE.MeshStandardMaterial;
    bougainvillea: THREE.MeshStandardMaterial;
    bougainvilleaLeaves: THREE.MeshStandardMaterial;
    waypointChevron: THREE.MeshStandardMaterial;
    cricketTurf: THREE.MeshStandardMaterial;
    cricketPitch: THREE.MeshStandardMaterial;
    steelTower: THREE.MeshStandardMaterial;
    royalBlueSign: THREE.MeshStandardMaterial;
    waterCanal: THREE.MeshStandardMaterial;
    courtGreen: THREE.MeshStandardMaterial;
    courtRed: THREE.MeshStandardMaterial;
  };

  constructor(physics: PhysicsWorld, wind?: EnvironmentalWind) {
    this.physics = physics;
    this.wind = wind ?? new EnvironmentalWind();
    this.gltfLoader = new GLTFLoader();
    this.group = new THREE.Group();
    this.group.name = 'CVRCampusMap';

    this.initMaterials();
    this.buildTerrainAndRoads();
    this.buildSignatureMainEntranceGate();
    this.buildNorthBusBay();
    this.buildCentral12MSpineAvenue();
    this.buildLandscapeGardenAndHTTower();
    this.buildMainBuildingWithWalkablePortico();
    this.buildWestAcademicBlocks();
    this.buildSouthAcademicAndStudentService();
    this.buildCSEBuildingAndWorkshops();
    this.buildCricketGroundAndSportsCourts();
    this.buildBoysHostelAndWestCampus();
    this.buildRachaKalwaCanalAndPerimeter();

    // Flush all batched static infrastructure meshes & instanced wind-animated landscape shrubs
    this.flushStaticBatches();
    this.buildInstancedShrubsAndFlowers();

    // Dynamic Phase D Automatic Campus Night Lighting (streetlights, pools, selective architectural washes)
    this.buildDynamicCampusNightLighting();
  }

  // --- Procedural Canvas Textures & Materials Setup ---

  private initMaterials(): void {
    // 1. Procedural High-Res Signboard: "CVR COLLEGE OF ENGINEERING" for Gate Lintel
    this.gateSignTex = this.createGateSignboardTexture();
    this.disposables.push(this.gateSignTex);

    // 2. Procedural PBR Teak Wood Slat Textures
    const woodPbr = this.createPbrWoodSlatTextures();
    this.woodSlatMap = woodPbr.map;
    this.woodSlatRoughnessMap = woodPbr.roughnessMap;
    this.woodSlatBumpMap = woodPbr.bumpMap;
    this.woodGrainTex = woodPbr.map;
    this.disposables.push(this.woodSlatMap, this.woodSlatRoughnessMap, this.woodSlatBumpMap);

    // 3. Procedural PBR Travertine Sandstone Textures (#dfba8c / #e5be8a)
    const sandstonePbr = this.createPbrSandstoneTextures();
    this.sandstoneMap = sandstonePbr.map;
    this.sandstoneRoughnessMap = sandstonePbr.roughnessMap;
    this.sandstoneBumpMap = sandstonePbr.bumpMap;
    this.sandstoneTex = sandstonePbr.map;
    this.disposables.push(this.sandstoneMap, this.sandstoneRoughnessMap, this.sandstoneBumpMap);

    // 4. Procedural PBR Stacked Ashlar Stone Textures
    const stackedPbr = this.createPbrStackedStoneTextures();
    this.stackedStoneMap = stackedPbr.map;
    this.stackedStoneRoughnessMap = stackedPbr.roughnessMap;
    this.stackedStoneBumpMap = stackedPbr.bumpMap;
    this.disposables.push(this.stackedStoneMap, this.stackedStoneRoughnessMap, this.stackedStoneBumpMap);

    // 5. Official Original CVR College of Engineering Emblem Texture
    const textureLoader = new THREE.TextureLoader();
    this.emblemTex = textureLoader.load('/textures/cvr_emblem.png');
    this.emblemTex.colorSpace = THREE.SRGBColorSpace;
    this.emblemTex.generateMipmaps = true;
    this.emblemTex.minFilter = THREE.LinearMipmapLinearFilter;
    this.emblemTex.magFilter = THREE.LinearFilter;
    this.emblemTex.anisotropy = 16;
    this.disposables.push(this.emblemTex);

    // 7. Procedural Yellow-and-Black Striped Curb Texture (#facc15 / #18181b)
    this.curbTex = this.createCurbStripeTexture();
    this.disposables.push(this.curbTex);

    // 8. Procedural Royal-Blue Signboard Textures
    this.mainBlockSignTex = this.createSignboardTexture('MAIN BLOCK');
    this.pgBlockSignTex = this.createSignboardTexture('PG BLOCK');
    this.librarySignTex = this.createSignboardTexture('CENTRAL LIBRARY');
    this.firstYearSignTex = this.createSignboardTexture('FIRST YEAR BLOCK');
    this.cseSignTex = this.createSignboardTexture('CSE BLOCK');
    this.disposables.push(
      this.mainBlockSignTex,
      this.pgBlockSignTex,
      this.librarySignTex,
      this.firstYearSignTex,
      this.cseSignTex
    );

    // 9. Procedural Roofline "CVR COLLEGE OF ENGINEERING" Signboard Texture
    this.roofSignTex = this.createRooflineSignTexture();
    this.disposables.push(this.roofSignTex);

    // 10. Procedural Gate Notice Board Texture ("B.Tech Admissions")
    this.noticeTex = this.createAdmissionNoticeTexture();
    this.disposables.push(this.noticeTex);

    // 11. Procedural Blue "BUS PARKING" Sign Texture
    this.busSignTex = this.createBusParkingSignTexture();
    this.disposables.push(this.busSignTex);

    // 12. Procedural Solar Panel Grid Texture
    this.solarTex = this.createSolarPanelTexture();
    this.disposables.push(this.solarTex);

    // 13. Procedural Weathered Asphalt PBR Textures
    const asphaltPbr = this.createAsphaltPbrTextures();
    this.asphaltPbrMap = asphaltPbr.map;
    this.asphaltRoughnessMap = asphaltPbr.roughnessMap;
    this.disposables.push(this.asphaltPbrMap, this.asphaltRoughnessMap);

    // 14. Procedural Grand Forecourt Plaza Ashlar Stone Pavers PBR Textures
    const paverPbr = this.createForecourtPaverTextures();
    this.forecourtPaversMap = paverPbr.map;
    this.forecourtPaversRoughnessMap = paverPbr.roughnessMap;
    this.forecourtPaversBumpMap = paverPbr.bumpMap;
    this.disposables.push(this.forecourtPaversMap, this.forecourtPaversRoughnessMap, this.forecourtPaversBumpMap);

    this.materials = {
      grass: new THREE.MeshStandardMaterial({ color: 0x417034, roughness: 0.94, metalness: 0.0 }),
      grassLawn: new THREE.MeshStandardMaterial({ color: 0x4e853e, roughness: 0.92, metalness: 0.0 }),
      redSoil: new THREE.MeshStandardMaterial({ color: 0x99502f, roughness: 0.95, metalness: 0.0 }),
      avenueConcrete: new THREE.MeshStandardMaterial({ color: 0xa6a094, roughness: 0.88, metalness: 0.0 }),
      asphalt: new THREE.MeshStandardMaterial({
        color: 0x3e434b,
        map: this.asphaltPbrMap,
        roughnessMap: this.asphaltRoughnessMap,
        bumpMap: this.asphaltRoughnessMap,
        bumpScale: 0.05,
        roughness: 0.88,
        metalness: 0.0,
      }),
      highwayAsphalt: new THREE.MeshStandardMaterial({
        color: 0x30343b,
        map: this.asphaltPbrMap,
        roughnessMap: this.asphaltRoughnessMap,
        roughness: 0.90,
        metalness: 0.0,
      }),
      forecourtPavers: new THREE.MeshStandardMaterial({
        color: 0xe2ddd2,
        map: this.forecourtPaversMap,
        roughnessMap: this.forecourtPaversRoughnessMap,
        bumpMap: this.forecourtPaversBumpMap,
        bumpScale: 0.06,
        roughness: 0.80,
        metalness: 0.0,
      }),
      roadMarking: new THREE.MeshStandardMaterial({ color: 0xdbe0e6, roughness: 0.72, metalness: 0.0 }),
      concrete: new THREE.MeshStandardMaterial({ color: 0xbcb5a8, roughness: 0.88, metalness: 0.0 }),
      curbStripe: new THREE.MeshStandardMaterial({ map: this.curbTex, roughness: 0.84, metalness: 0.0 }),
      sandstoneMonument: new THREE.MeshStandardMaterial({
        color: 0xd8ceb8,
        map: this.sandstoneMap,
        roughnessMap: this.sandstoneRoughnessMap,
        bumpMap: this.sandstoneBumpMap,
        bumpScale: 0.05,
        roughness: 0.76,
        metalness: 0.0,
      }),
      concreteBorder: new THREE.MeshStandardMaterial({
        color: 0xb4aea1,
        roughness: 0.84,
        metalness: 0.0,
      }),
      woodPillar: new THREE.MeshStandardMaterial({
        map: this.woodSlatMap,
        roughnessMap: this.woodSlatRoughnessMap,
        bumpMap: this.woodSlatBumpMap,
        bumpScale: 0.04,
        roughness: 0.58,
        metalness: 0.0,
      }),
      gateDarkFrame: new THREE.MeshStandardMaterial({
        color: 0x22262c,
        roughness: 0.36,
        metalness: 0.72,
      }),
      chromeStrut: new THREE.MeshStandardMaterial({
        color: 0xd8e0e8,
        roughness: 0.20,
        metalness: 0.90,
      }),
      chromeLetter: new THREE.MeshStandardMaterial({
        map: this.standingLettersTex,
        roughness: 0.22,
        metalness: 0.88,
        alphaTest: 0.4,
        transparent: true,
        side: THREE.DoubleSide,
      }),
      ironGateBlack: new THREE.MeshStandardMaterial({
        color: 0x15181c,
        roughness: 0.34,
        metalness: 0.82,
      }),
      gateGold: new THREE.MeshStandardMaterial({
        color: 0xd98e14,
        roughness: 0.22,
        metalness: 0.90,
      }),
      monumentCharcoal: new THREE.MeshStandardMaterial({
        color: 0x181a1f,
        roughness: 0.48,
        metalness: 0.55,
      }),
      planterStone: new THREE.MeshStandardMaterial({
        color: 0xdcd6cb,
        map: this.stackedStoneMap,
        roughnessMap: this.stackedStoneRoughnessMap,
        bumpMap: this.stackedStoneBumpMap,
        bumpScale: 0.08,
        roughness: 0.82,
        metalness: 0.0,
      }),
      boundaryWall: new THREE.MeshStandardMaterial({
        color: 0xc9c1ad,
        roughness: 0.88,
        metalness: 0.0,
      }),
      flowerYellow: new THREE.MeshStandardMaterial({
        color: 0xdba818,
        roughness: 0.55,
        metalness: 0.0,
      }),
      flowerLime: new THREE.MeshStandardMaterial({
        color: 0x7cb82e,
        roughness: 0.58,
        metalness: 0.0,
      }),
      maroonWall: new THREE.MeshStandardMaterial({ color: 0x5c2626, roughness: 0.85, metalness: 0.0 }),
      mainBlockBeige: new THREE.MeshStandardMaterial({ color: 0xd1b389, roughness: 0.85, metalness: 0.0 }),
      academicWall: new THREE.MeshStandardMaterial({ color: 0xd6cebc, roughness: 0.85, metalness: 0.0 }),
      academicCornice: new THREE.MeshStandardMaterial({ color: 0xb7aa92, roughness: 0.82, metalness: 0.0 }),
      sandSoil: new THREE.MeshStandardMaterial({ color: 0xc0a689, roughness: 0.94, metalness: 0.0 }),
      granitePillar: new THREE.MeshStandardMaterial({
        color: 0x2e1f18,
        roughness: 0.24,
        metalness: 0.05,
      }),
      windowGlass: (() => {
        const mat = new THREE.MeshStandardMaterial({
          color: 0x1a2636,
          roughness: 0.12,
          metalness: 0.88,
        });
        mat.customProgramCacheKey = () => 'cvr_selective_window_v1';
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uNightFactor = this.windowNightUniform;
          shader.vertexShader = shader.vertexShader
            .replace(
              '#include <common>',
              `#include <common>
               varying vec3 vWinWorldPos;`
            )
            .replace(
              '#include <worldpos_vertex>',
              `#include <worldpos_vertex>
               vWinWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
            );
          shader.fragmentShader = shader.fragmentShader
            .replace(
              '#include <common>',
              `#include <common>
               uniform float uNightFactor;
               varying vec3 vWinWorldPos;`
            )
            .replace(
              '#include <emissivemap_fragment>',
              `#include <emissivemap_fragment>
               if (uNightFactor > 0.002) {
                 float bayCoord = vWinWorldPos.x + vWinWorldPos.z;
                 float bayX = floor(bayCoord / 3.2);
                 float bayY = floor(vWinWorldPos.y / 3.4);
                 vec2 paneLocal = vec2(
                   fract(bayCoord / 1.6),
                   fract((vWinWorldPos.y - 0.15) / 1.65)
                 );
                 float frameX = smoothstep(0.0, 0.06, paneLocal.x) * (1.0 - smoothstep(0.94, 1.0, paneLocal.x));
                 float frameY = smoothstep(0.0, 0.08, paneLocal.y) * (1.0 - smoothstep(0.92, 1.0, paneLocal.y));
                 float mullionMask = frameX * frameY * step(0.08, fract(bayCoord / 3.2));
                 float hRoom = fract(sin(dot(vec2(bayX, bayY), vec2(127.1, 311.7))) * 43758.5453);
                 float hTemp = fract(sin(dot(vec2(bayX, bayY), vec2(269.5, 183.3))) * 43758.5453);
                 float isLit = step(0.58, hRoom);
                 vec3 warmRoom = vec3(1.0, 0.78, 0.48);
                 vec3 neutralRoom = vec3(0.94, 0.94, 0.90);
                 vec3 roomCol = mix(warmRoom, neutralRoom, smoothstep(0.15, 0.85, hTemp));
                 float vertGrad = 0.52 + 0.48 * paneLocal.y;
                 float brightness = 0.42 + 0.58 * fract(hRoom * 17.3);
                 totalEmissiveRadiance += roomCol * (isLit * mullionMask * vertGrad * brightness * uNightFactor * 0.95);
               }`
            );
        };
        return mat;
      })(),
      busWindowGlass: new THREE.MeshStandardMaterial({
        color: 0x1a2636,
        roughness: 0.12,
        metalness: 0.88,
      }),
      windowFrameWhite: new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.55, metalness: 0.05 }),
      solarPanel: new THREE.MeshStandardMaterial({
        map: this.solarTex,
        roughness: 0.28,
        metalness: 0.62,
      }),
      shedRoofRed: new THREE.MeshStandardMaterial({ color: 0xb85f56, roughness: 0.72, metalness: 0.15 }),
      quadTowerBrown: new THREE.MeshStandardMaterial({ color: 0x7a543a, roughness: 0.82, metalness: 0.0 }),
      busYellow: new THREE.MeshStandardMaterial({ color: 0xe8ad18, roughness: 0.34, metalness: 0.08 }),
      busTire: new THREE.MeshStandardMaterial({ color: 0x1a1c20, roughness: 0.90, metalness: 0.0 }),
      busRoofWhite: new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.46, metalness: 0.02 }),
      treeTrunk: new THREE.MeshStandardMaterial({ color: 0x453125, roughness: 0.92, metalness: 0.0 }),
      treeFoliage1: new THREE.MeshStandardMaterial({ color: 0x2f5a2b, roughness: 0.84, metalness: 0.0 }),
      treeFoliage2: new THREE.MeshStandardMaterial({ color: 0x3b7135, roughness: 0.84, metalness: 0.0 }),
      hedgeGreen: new THREE.MeshStandardMaterial({ color: 0x2f5929, roughness: 0.86, metalness: 0.0 }),
      bougainvillea: new THREE.MeshStandardMaterial({
        color: 0xc4226a,
        roughness: 0.70,
        metalness: 0.0,
      }),
      bougainvilleaLeaves: new THREE.MeshStandardMaterial({
        color: 0x166b34,
        roughness: 0.78,
        metalness: 0.0,
      }),
      waypointChevron: new THREE.MeshStandardMaterial({
        color: 0xd98e14,
        emissive: 0xb45309,
        emissiveIntensity: 0.75,
        roughness: 0.25,
        metalness: 0.75,
      }),
      cricketTurf: new THREE.MeshStandardMaterial({ color: 0x326f2d, roughness: 0.92, metalness: 0.0 }),
      cricketPitch: new THREE.MeshStandardMaterial({ color: 0xb2936c, roughness: 0.92, metalness: 0.0 }),
      steelTower: new THREE.MeshStandardMaterial({
        color: 0x5c6b7c,
        roughness: 0.38,
        metalness: 0.78,
      }),
      royalBlueSign: new THREE.MeshStandardMaterial({
        map: this.mainBlockSignTex,
        roughness: 0.42,
        metalness: 0.15,
      }),
      waterCanal: new THREE.MeshStandardMaterial({
        color: 0x0e6b9c,
        roughness: 0.14,
        metalness: 0.15,
      }),
      courtGreen: new THREE.MeshStandardMaterial({ color: 0x0a4d3b, roughness: 0.85, metalness: 0.0 }),
      courtRed: new THREE.MeshStandardMaterial({ color: 0x7f1b1b, roughness: 0.85, metalness: 0.0 }),
    };

    Object.values(this.materials).forEach((mat) => this.disposables.push(mat));
  }

  // --- Procedural Canvas Generators ---

  private createGateSignboardTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1e242d';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 84px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '8px';
    ctx.fillText('CVR COLLEGE OF ENGINEERING', canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createPbrWoodSlatTextures(): {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 1024;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    // 32 horizontal architectural teak slats (32px each)
    const plankCount = 32;
    const plankH = size / plankCount;
    for (let i = 0; i < plankCount; i++) {
      const y = i * plankH;
      const hue = 25 + (Math.sin(i * 3.7) * 3);
      const sat = 56 + (Math.cos(i * 2.1) * 8);
      const lum = 30 + (Math.sin(i * 5.3) * 6);
      dCtx.fillStyle = `hsl(${hue}, ${sat}%, ${lum}%)`;
      dCtx.fillRect(0, y, size, plankH);

      rCtx.fillStyle = '#6e6e6e'; // base roughness ~0.42
      rCtx.fillRect(0, y, size, plankH);

      bCtx.fillStyle = '#808080'; // base bump 128
      bCtx.fillRect(0, y, size, plankH);

      // Fine organic wood grain lines
      for (let g = 0; g < 30; g++) {
        const gy = y + Math.random() * plankH;
        const gAlpha = 0.08 + Math.random() * 0.16;
        const gLum = lum + (Math.random() > 0.5 ? 10 : -10);
        dCtx.fillStyle = `hsla(${hue}, ${sat}%, ${gLum}%, ${gAlpha})`;
        dCtx.fillRect(0, gy, size, 1 + Math.random() * 1.5);

        // Bump variation
        bCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.09)';
        bCtx.fillRect(0, gy, size, 1 + Math.random() * 1.5);
      }

      // Top bevel highlight on plank edge
      dCtx.fillStyle = 'rgba(255, 230, 200, 0.32)';
      dCtx.fillRect(0, y, size, 2);
      bCtx.fillStyle = '#c0c0c0';
      bCtx.fillRect(0, y, size, 2);

      // Recessed dark shadow groove between planks
      dCtx.fillStyle = '#120a05';
      dCtx.fillRect(0, y + plankH - 3, size, 3);

      rCtx.fillStyle = '#f0f0f0'; // high roughness in groove ~0.92
      rCtx.fillRect(0, y + plankH - 3, size, 3);

      bCtx.fillStyle = '#151515'; // deep groove in bump map
      bCtx.fillRect(0, y + plankH - 3, size, 3);
    }

    const map = new THREE.CanvasTexture(diffCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(1, 1);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(1, 1);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(1, 1);

    return { map, roughnessMap, bumpMap };
  }

  private createPbrSandstoneTextures(): {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 1024;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    // 8 coursed travertine ashlar courses (128px course height)
    const courseH = 128;
    for (let c = 0; c < 8; c++) {
      const cy = c * courseH;
      // Warm golden-ochre travertine base tones matching target reference (#c89b58, #d9af6e)
      const courseHue = 33 + ((c * 5) % 6);
      const courseSat = 46 + ((c * 9) % 12);
      const courseLum = 58 + ((c * 11) % 10 - 5);

      dCtx.fillStyle = `hsl(${courseHue}, ${courseSat}%, ${courseLum}%)`;
      dCtx.fillRect(0, cy, size, courseH);

      rCtx.fillStyle = '#858585'; // base roughness ~0.52
      rCtx.fillRect(0, cy, size, courseH);

      bCtx.fillStyle = '#808080';
      bCtx.fillRect(0, cy, size, courseH);

      // Fine organic sedimentary veins and porous travertine micro-pits
      for (let v = 0; v < 35; v++) {
        const vy = cy + Math.random() * courseH;
        const vAlpha = 0.08 + Math.random() * 0.18;
        const vLum = courseLum + (Math.random() > 0.5 ? 8 : -8);
        dCtx.fillStyle = `hsla(${courseHue}, ${courseSat}%, ${vLum}%, ${vAlpha})`;
        dCtx.fillRect(0, vy, size, 1 + Math.random() * 2.5);

        bCtx.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
        bCtx.fillRect(0, vy, size, 1 + Math.random() * 2.5);
      }

      // Porous travertine pits
      for (let p = 0; p < 60; p++) {
        const px = Math.random() * size;
        const py = cy + Math.random() * courseH;
        dCtx.fillStyle = 'rgba(70, 45, 25, 0.22)';
        dCtx.fillRect(px, py, 2 + Math.random() * 3, 1 + Math.random() * 2);
        bCtx.fillStyle = '#404040';
        bCtx.fillRect(px, py, 2 + Math.random() * 3, 1 + Math.random() * 2);
      }

      // Top beveled highlight
      dCtx.fillStyle = 'rgba(255, 250, 235, 0.40)';
      dCtx.fillRect(0, cy, size, 2);
      bCtx.fillStyle = '#b8b8b8';
      bCtx.fillRect(0, cy, size, 2);

      // Recessed mortar groove
      dCtx.fillStyle = 'rgba(55, 38, 22, 0.85)';
      dCtx.fillRect(0, cy + courseH - 3, size, 3);
      rCtx.fillStyle = '#dedede';
      rCtx.fillRect(0, cy + courseH - 3, size, 3);
      bCtx.fillStyle = '#1e1e1e';
      bCtx.fillRect(0, cy + courseH - 3, size, 3);

      // Staggered vertical joints
      const xOffset = ((c % 2) === 0 ? 0 : 256);
      for (let x = xOffset; x < size; x += 512) {
        dCtx.fillStyle = 'rgba(255, 250, 235, 0.30)';
        dCtx.fillRect(x - 1, cy, 1, courseH);
        dCtx.fillStyle = 'rgba(55, 38, 22, 0.85)';
        dCtx.fillRect(x, cy, 3, courseH);

        rCtx.fillStyle = '#dedede';
        rCtx.fillRect(x, cy, 3, courseH);

        bCtx.fillStyle = '#1e1e1e';
        bCtx.fillRect(x, cy, 3, courseH);
      }
    }

    const map = new THREE.CanvasTexture(diffCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(2, 2);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(2, 2);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(2, 2);

    return { map, roughnessMap, bumpMap };
  }

  private createPbrStackedStoneTextures(): {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const w = 1024;
    const h = 512;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = w;
    diffCanvas.height = h;
    const dCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = w;
    roughCanvas.height = h;
    const rCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = w;
    bumpCanvas.height = h;
    const bCtx = bumpCanvas.getContext('2d')!;

    dCtx.fillStyle = '#686055';
    dCtx.fillRect(0, 0, w, h);
    rCtx.fillStyle = '#cccccc';
    rCtx.fillRect(0, 0, w, h);
    bCtx.fillStyle = '#333333';
    bCtx.fillRect(0, 0, w, h);

    const rows = 8;
    const rowH = h / rows;
    for (let r = 0; r < rows; r++) {
      const y = r * rowH;
      let x = (r % 2 === 0 ? 0 : -35);
      while (x < w) {
        const blockW = 60 + ((r * 17 + x * 3) % 75);
        const hue = 32 + ((r * 5 + x * 2) % 8);
        const sat = 12 + ((r * 7 + x) % 15);
        const lum = 48 + ((r * 11 + x * 4) % 22);

        dCtx.fillStyle = `hsl(${hue}, ${sat}%, ${lum}%)`;
        dCtx.fillRect(x + 2, y + 2, blockW - 4, rowH - 4);

        dCtx.fillStyle = 'rgba(255, 255, 255, 0.25)';
        dCtx.fillRect(x + 2, y + 2, blockW - 4, 2);
        dCtx.fillStyle = 'rgba(0, 0, 0, 0.45)';
        dCtx.fillRect(x + 2, y + rowH - 4, blockW - 4, 2);
        dCtx.fillRect(x + blockW - 4, y + 2, 2, rowH - 4);

        rCtx.fillStyle = '#bfbfbf';
        rCtx.fillRect(x + 2, y + 2, blockW - 4, rowH - 4);

        bCtx.fillStyle = '#999999';
        bCtx.fillRect(x + 2, y + 2, blockW - 4, rowH - 4);
        bCtx.fillStyle = '#e0e0e0';
        bCtx.fillRect(x + 2, y + 2, blockW - 4, 2);

        x += blockW;
      }
    }

    const map = new THREE.CanvasTexture(diffCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(3, 1);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(3, 1);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(3, 1);

    return { map, roughnessMap, bumpMap };
  }

  private createStanding3DLettersTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 4096;
    canvas.height = 512;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    const text = 'CVR COLLEGE OF ENGINEERING';
    const font = '900 205px "Arial Black", system-ui, sans-serif';
    ctx.font = font;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '14px';

    const cx = canvas.width / 2;
    const cy = canvas.height / 2;

    // 1. Dark ambient occlusion / bevel shadow under & behind letters
    ctx.fillStyle = '#0f172a';
    ctx.fillText(text, cx, cy + 12);
    ctx.fillStyle = '#1e293b';
    ctx.fillText(text, cx + 4, cy + 6);

    // 2. Stainless Steel Metallic Gradient Body
    const grad = ctx.createLinearGradient(0, cy - 120, 0, cy + 120);
    grad.addColorStop(0.0, '#ffffff');
    grad.addColorStop(0.2, '#e2e8f0');
    grad.addColorStop(0.48, '#94a3b8');
    grad.addColorStop(0.52, '#cbd5e1');
    grad.addColorStop(0.85, '#e2e8f0');
    grad.addColorStop(1.0, '#64748b');

    ctx.fillStyle = grad;
    ctx.fillText(text, cx, cy);

    // 3. Crisp white specular rim highlight
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 4;
    ctx.strokeText(text, cx, cy);

    // 4. Subtle metallic horizontal reflection sheen
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.fillText(text, cx, cy - 4);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createPbrEmblemTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 1024;
    const ctx = canvas.getContext('2d')!;

    const cx = 512, cy = 512;
    // Outer drop shadow
    ctx.beginPath();
    ctx.arc(cx, cy + 8, 480, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fill();

    // Gold Beveled Bezel
    const goldGrad = ctx.createLinearGradient(0, 32, 1024, 992);
    goldGrad.addColorStop(0, '#fef08a');
    goldGrad.addColorStop(0.3, '#ca8a04');
    goldGrad.addColorStop(0.7, '#eab308');
    goldGrad.addColorStop(1, '#854d0e');
    ctx.beginPath();
    ctx.arc(cx, cy, 480, 0, Math.PI * 2);
    ctx.fillStyle = goldGrad;
    ctx.fill();

    // Deep Navy Ring
    ctx.beginPath();
    ctx.arc(cx, cy, 430, 0, Math.PI * 2);
    ctx.fillStyle = '#0f2744';
    ctx.fill();

    // Gold Beaded Accent Ring
    ctx.beginPath();
    ctx.arc(cx, cy, 360, 0, Math.PI * 2);
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#eab308';
    ctx.stroke();

    // Maroon Core Shield
    const maroonGrad = ctx.createRadialGradient(cx, cy, 50, cx, cy, 350);
    maroonGrad.addColorStop(0, '#991b1b');
    maroonGrad.addColorStop(1, '#58111a');
    ctx.beginPath();
    ctx.arc(cx, cy, 350, 0, Math.PI * 2);
    ctx.fillStyle = maroonGrad;
    ctx.fill();

    // Inner Crest Details
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 36px "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CVR', cx, cy - 60);

    ctx.fillStyle = '#fef08a';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('COLLEGE OF ENGINEERING', cx, cy);
    ctx.font = 'bold 20px sans-serif';
    ctx.fillText('ESTD 2001', cx, cy + 50);

    // Ribbon banner at bottom
    ctx.fillStyle = '#ca8a04';
    ctx.fillRect(cx - 220, cy + 120, 440, 48);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = 3;
    ctx.strokeRect(cx - 220, cy + 120, 440, 48);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 18px "Arial Black", sans-serif';
    ctx.fillText('AN AUTONOMOUS INSTITUTION', cx, cy + 144);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createCurbStripeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 32;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#facc15';
    ctx.fillRect(0, 0, 64, 32);
    ctx.fillStyle = '#18181b';
    ctx.fillRect(64, 0, 64, 32);

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(16, 1);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createSignboardTexture(text: string): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1d4ed8';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

    ctx.font = '900 100px "Arial Black", sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '8px';
    ctx.fillText(text, canvas.width / 2, canvas.height / 2 + 4);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createRooflineSignTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.font = '900 92px "Arial Black", sans-serif';
    ctx.letterSpacing = '12px';
    ctx.fillStyle = '#0a0d12';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CVR COLLEGE OF ENGINEERING', canvas.width / 2 + 4, canvas.height / 2 + 4);
    ctx.fillStyle = '#ffffff';
    ctx.fillText('CVR COLLEGE OF ENGINEERING', canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createAdmissionNoticeTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 384;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, 512, 384);
    ctx.strokeStyle = '#1e3a5f';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 368);

    ctx.fillStyle = '#1e3a5f';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('CVR COLLEGE OF ENGINEERING', 256, 70);

    ctx.fillStyle = '#b91c1c';
    ctx.font = '900 42px sans-serif';
    ctx.fillText('B.TECH ADMISSIONS', 256, 160);

    ctx.fillStyle = '#334155';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText('COUNSELLING IN PROGRESS', 256, 230);
    ctx.font = 'normal 22px sans-serif';
    ctx.fillText('Report to Admin Block Room 102', 256, 290);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createBusParkingSignTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1e40af';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 236);

    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('BUS PARKING', 256, 128);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createSolarPanelTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, 256, 256);

    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 256; i += 32) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 256);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(256, i);
      ctx.stroke();
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    texture.repeat.set(6, 4);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  }

  private createAsphaltPbrTextures(): {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
  } {
    const size = 1024;
    const diffuseCanvas = document.createElement('canvas');
    diffuseCanvas.width = size;
    diffuseCanvas.height = size;
    const dCtx = diffuseCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    // Uniform weathered road base
    dCtx.fillStyle = '#2d3036';
    dCtx.fillRect(0, 0, size, size);

    rCtx.fillStyle = '#b8b8b8';
    rCtx.fillRect(0, 0, size, size);

    // Natural asphalt aggregate and micro-gravel speckles (zero artificial directional stripes)
    for (let i = 0; i < 18000; i++) {
      const px = Math.random() * size;
      const py = Math.random() * size;
      const pr = Math.random() * 1.6 + 0.3;
      const gray = Math.floor(Math.random() * 65) + 30;
      dCtx.fillStyle = `rgb(${gray}, ${gray + 1}, ${gray + 3})`;
      dCtx.fillRect(px, py, pr, pr);
    }

    // Subtle natural tonal wear patches
    for (let p = 0; p < 75; p++) {
      const cx = Math.random() * size;
      const cy = Math.random() * size;
      const rad = 20 + Math.random() * 70;
      const darkPatch = dCtx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      darkPatch.addColorStop(0, Math.random() > 0.5 ? 'rgba(20, 22, 26, 0.16)' : 'rgba(60, 64, 72, 0.14)');
      darkPatch.addColorStop(1, 'rgba(0,0,0,0)');
      dCtx.fillStyle = darkPatch;
      dCtx.beginPath();
      dCtx.arc(cx, cy, rad, 0, Math.PI * 2);
      dCtx.fill();
    }

    const map = new THREE.CanvasTexture(diffuseCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6, 6);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(6, 6);

    return { map, roughnessMap };
  }

  private createForecourtPaverTextures(): {
    map: THREE.CanvasTexture;
    roughnessMap: THREE.CanvasTexture;
    bumpMap: THREE.CanvasTexture;
  } {
    const size = 1024;
    const diffCanvas = document.createElement('canvas');
    diffCanvas.width = size;
    diffCanvas.height = size;
    const dCtx = diffCanvas.getContext('2d')!;

    const roughCanvas = document.createElement('canvas');
    roughCanvas.width = size;
    roughCanvas.height = size;
    const rCtx = roughCanvas.getContext('2d')!;

    const bumpCanvas = document.createElement('canvas');
    bumpCanvas.width = size;
    bumpCanvas.height = size;
    const bCtx = bumpCanvas.getContext('2d')!;

    // Base warm grey mortar
    dCtx.fillStyle = '#3a3834';
    dCtx.fillRect(0, 0, size, size);
    rCtx.fillStyle = '#f0f0f0';
    rCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(0, 0, size, size);

    // 8 courses of Ashlar stone pavers matching target reference forecourt
    const rows = 8;
    const rowH = size / rows;
    for (let r = 0; r < rows; r++) {
      const cy = r * rowH;
      let cx = (r % 2 === 0 ? 0 : -64);
      while (cx < size) {
        const stoneW = 120 + ((r * 37 + cx * 7) % 110);
        const actualW = Math.min(stoneW, size - cx);
        if (actualW > 8) {
          // Warm earthy stone hues matching reference photo (#7e766c, #8c8378, #999084)
          const hue = 32 + ((r * 11 + cx * 3) % 8);
          const sat = 10 + ((r * 7 + cx * 5) % 8);
          const lum = 46 + ((r * 13 + cx * 11) % 12 - 6);

          const pad = 3; // 3px mortar joint
          const sx = cx + pad;
          const sy = cy + pad;
          const sw = actualW - pad * 2;
          const sh = rowH - pad * 2;

          dCtx.fillStyle = `hsl(${hue}, ${sat}%, ${lum}%)`;
          dCtx.fillRect(sx, sy, sw, sh);

          rCtx.fillStyle = '#9e9e9e'; // base roughness ~0.62
          rCtx.fillRect(sx, sy, sw, sh);

          bCtx.fillStyle = '#808080';
          bCtx.fillRect(sx, sy, sw, sh);

          // Subtle mineral speckles on stone face
          for (let sp = 0; sp < 18; sp++) {
            const px = sx + Math.random() * sw;
            const py = sy + Math.random() * sh;
            const sLum = lum + (Math.random() > 0.5 ? 8 : -8);
            dCtx.fillStyle = `hsl(${hue}, ${sat}%, ${sLum}%)`;
            dCtx.fillRect(px, py, 2 + Math.random() * 3, 2 + Math.random() * 3);
          }

          // Top/Left beveled highlight
          dCtx.fillStyle = 'rgba(255, 250, 240, 0.25)';
          dCtx.fillRect(sx, sy, sw, 2);
          dCtx.fillRect(sx, sy, 2, sh);
          bCtx.fillStyle = '#a0a0a0';
          bCtx.fillRect(sx, sy, sw, 2);
          bCtx.fillRect(sx, sy, 2, sh);

          // Bottom/Right shadow bevel
          dCtx.fillStyle = 'rgba(20, 18, 15, 0.35)';
          dCtx.fillRect(sx, sy + sh - 2, sw, 2);
          dCtx.fillRect(sx + sw - 2, sy, 2, sh);
          bCtx.fillStyle = '#404040';
          bCtx.fillRect(sx, sy + sh - 2, sw, 2);
          bCtx.fillRect(sx + sw - 2, sy, 2, sh);
        }
        cx += stoneW;
      }
    }

    const map = new THREE.CanvasTexture(diffCanvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(6, 3);
    map.colorSpace = THREE.SRGBColorSpace;

    const roughnessMap = new THREE.CanvasTexture(roughCanvas);
    roughnessMap.wrapS = THREE.RepeatWrapping;
    roughnessMap.wrapT = THREE.RepeatWrapping;
    roughnessMap.repeat.set(6, 3);

    const bumpMap = new THREE.CanvasTexture(bumpCanvas);
    bumpMap.wrapS = THREE.RepeatWrapping;
    bumpMap.wrapT = THREE.RepeatWrapping;
    bumpMap.repeat.set(6, 3);

    return { map, roughnessMap, bumpMap };
  }

  // --- Helper Methods to Batch & Register Static Obstacles ---

  private enqueueStaticGeometry(
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    castShadow: boolean,
    receiveShadow: boolean,
    matrix?: THREE.Matrix4
  ): void {
    if (matrix) {
      geo.applyMatrix4(matrix);
    }
    const key = `${mat.uuid}_${castShadow ? 1 : 0}_${receiveShadow ? 1 : 0}`;
    let bucket = this.staticBatches.get(key);
    if (!bucket) {
      bucket = { mat, castShadow, receiveShadow, geos: [] };
      this.staticBatches.set(key, bucket);
    }
    bucket.geos.push(geo);
  }

  private flushStaticBatches(): void {
    for (const bucket of this.staticBatches.values()) {
      const { mat, castShadow, receiveShadow, geos } = bucket;
      if (geos.length === 0) continue;

      if (geos.length === 1) {
        const mesh = new THREE.Mesh(geos[0], mat);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        this.group.add(mesh);
        this.disposables.push(geos[0]);
        continue;
      }

      const hasIndexed = geos.some((g) => g.index !== null);
      const hasNonIndexed = geos.some((g) => g.index === null);
      const prepared = geos.map((g) => {
        let out = g;
        if (hasIndexed && hasNonIndexed && g.index !== null) {
          out = g.toNonIndexed();
          g.dispose();
        }
        // Keep a consistent attribute set (position, normal, uv)
        for (const attrName of Object.keys(out.attributes)) {
          if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
            out.deleteAttribute(attrName);
          }
        }
        return out;
      });

      const merged = mergeGeometries(prepared, false);
      prepared.forEach((g) => g.dispose());

      if (merged) {
        merged.computeBoundingSphere();
        const mesh = new THREE.Mesh(merged, mat);
        mesh.castShadow = castShadow;
        mesh.receiveShadow = receiveShadow;
        this.group.add(mesh);
        this.disposables.push(merged);
      }
    }
    this.staticBatches.clear();
  }

  private isGroundOrFlatMaterial(mat: THREE.Material): boolean {
    return (
      mat === this.materials.grass ||
      mat === this.materials.grassLawn ||
      mat === this.materials.sandSoil ||
      mat === this.materials.avenueConcrete ||
      mat === this.materials.concrete ||
      mat === this.materials.asphalt ||
      mat === this.materials.highwayAsphalt ||
      mat === this.materials.forecourtPavers ||
      mat === this.materials.roadMarking ||
      mat === this.materials.windowGlass ||
      mat === this.materials.solarPanel ||
      mat === this.materials.courtRed ||
      mat === this.materials.courtGreen ||
      mat === this.materials.cricketPitch ||
      mat === this.materials.curbStripe
    );
  }

  private addBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    mat: THREE.Material,
    rotY = 0,
    hasCollision = true,
    rotX = 0,
    rotZ = 0,
    castShadow?: boolean
  ): void {
    const geo = new THREE.BoxGeometry(w, h, d);
    if (mat === this.materials.curbStripe) {
      // Align BoxGeometry stripes transversely along the curb's major horizontal axis on ALL faces (+Y top included)
      // Prevents 16 lengthwise yellow lines across narrow 0.45m N-S curb tops and keeps end caps single-tone.
      const uvAttr = geo.attributes.uv as THREE.BufferAttribute;
      const normAttr = geo.attributes.normal as THREE.BufferAttribute;
      const isNS = d >= w;
      for (let i = 0; i < uvAttr.count; i++) {
        const nx = Math.abs(normAttr.getX(i));
        const ny = Math.abs(normAttr.getY(i));
        const nz = Math.abs(normAttr.getZ(i));
        const u = uvAttr.getX(i);
        const v = uvAttr.getY(i);
        if (isNS) {
          if (ny > 0.5) uvAttr.setXY(i, v, u);
          else if (nz > 0.5) uvAttr.setXY(i, u * 0.02, v);
        } else {
          if (nx > 0.5) uvAttr.setXY(i, u * 0.02, v);
        }
      }
      uvAttr.needsUpdate = true;
    }
    this.batchObj.position.set(x, y, z);
    this.batchObj.rotation.set(rotX, rotY, rotZ);
    this.batchObj.scale.set(1, 1, 1);
    this.batchObj.updateMatrix();

    const shouldCast = castShadow ?? (h > 0.4 && !this.isGroundOrFlatMaterial(mat));
    const shouldReceive = mat !== this.materials.windowGlass && mat !== this.materials.roadMarking;
    this.enqueueStaticGeometry(geo, mat, shouldCast, shouldReceive, this.batchObj.matrix);

    if (hasCollision) {
      this.physics.createStaticBox(x, y, z, w, h, d, rotY);
    }
  }

  private addCylinder(
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    mat: THREE.Material,
    hasCollision = true,
    rotX = 0,
    rotY = 0,
    rotZ = 0
  ): void {
    const geo = new THREE.CylinderGeometry(radius, radius, height, 12);
    this.batchObj.position.set(x, y, z);
    this.batchObj.rotation.set(rotX, rotY, rotZ);
    this.batchObj.scale.set(1, 1, 1);
    this.batchObj.updateMatrix();

    const shouldCast = height > 0.4 && radius > 0.1;
    this.enqueueStaticGeometry(geo, mat, shouldCast, true, this.batchObj.matrix);

    if (hasCollision) {
      this.physics.createStaticCylinder(x, y, z, height, radius);
    }
  }

  private createRoad(
    x: number,
    z: number,
    width: number,
    length: number,
    rotY = 0,
    mat: THREE.Material = this.materials.asphalt,
    _hasMarking = false
  ): void {
    const geo = new THREE.PlaneGeometry(width, length);
    this.batchObj.position.set(x, 0.015, z);
    this.batchObj.rotation.set(-Math.PI / 2, 0, -rotY);
    this.batchObj.scale.set(1, 1, 1);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(geo, mat, false, true, this.batchObj.matrix);

    // Dashed center line
    const dashes = Math.floor((length - 4) / 7);
    const sin = Math.sin(rotY);
    const cos = Math.cos(rotY);
    for (let i = 0; i < dashes; i++) {
      const offset = -length / 2 + 3.5 + i * 7;
      const dashGeo = new THREE.PlaneGeometry(0.32, 3.5);
      if (rotY === 0) {
        this.batchObj.position.set(x, 0.02, z + offset);
        this.batchObj.rotation.set(-Math.PI / 2, 0, 0);
      } else {
        this.batchObj.position.set(x - offset * sin, 0.02, z + offset * cos);
        this.batchObj.rotation.set(-Math.PI / 2, 0, -rotY);
      }
      this.batchObj.scale.set(1, 1, 1);
      this.batchObj.updateMatrix();
      this.enqueueStaticGeometry(dashGeo, this.materials.roadMarking, false, false, this.batchObj.matrix);
    }
  }

  private createBusAtlases(): {
    frontTex: THREE.CanvasTexture;
    sideTex: THREE.CanvasTexture;
    getFrontRect: (busNumber: number) => [number, number, number, number];
    getSideRect: (busNumber: number) => [number, number, number, number];
  } {
    const cols = 8;
    const rows = 8;

    // Front number plate atlas: 8x8 grid of 128x64 cells (1024x512)
    const frontW = 1024;
    const frontH = 512;
    const fCellW = frontW / cols;
    const fCellH = frontH / rows;
    const frontCanvas = document.createElement('canvas');
    frontCanvas.width = frontW;
    frontCanvas.height = frontH;
    const fCtx = frontCanvas.getContext('2d')!;
    fCtx.fillStyle = '#ffffff';
    fCtx.fillRect(0, 0, frontW, frontH);

    // Side livery atlas: 8x8 grid of 256x64 cells (2048x512)
    const sideW = 2048;
    const sideH = 512;
    const sCellW = sideW / cols;
    const sCellH = sideH / rows;
    const sideCanvas = document.createElement('canvas');
    sideCanvas.width = sideW;
    sideCanvas.height = sideH;
    const sCtx = sideCanvas.getContext('2d')!;
    sCtx.fillStyle = '#ca8a04';
    sCtx.fillRect(0, 0, sideW, sideH);

    for (let busNum = 2; busNum <= 60; busNum++) {
      const slot = busNum - 2; // 0..58
      const col = slot % cols;
      const row = Math.floor(slot / cols);
      const numStr = busNum < 10 ? '0' + busNum : '' + busNum;

      // Draw front plate cell
      const fx = col * fCellW;
      const fy = row * fCellH;
      fCtx.fillStyle = '#ffffff';
      fCtx.fillRect(fx, fy, fCellW, fCellH);
      fCtx.strokeStyle = '#000000';
      fCtx.lineWidth = 3;
      fCtx.strokeRect(fx + 3, fy + 3, fCellW - 6, fCellH - 6);
      fCtx.fillStyle = '#000000';
      fCtx.font = '900 34px "Arial Black", sans-serif';
      fCtx.textAlign = 'center';
      fCtx.textBaseline = 'middle';
      fCtx.fillText(numStr, fx + fCellW / 2, fy + fCellH / 2);

      // Draw side livery cell
      const sx = col * sCellW;
      const sy = row * sCellH;
      sCtx.fillStyle = '#ca8a04';
      sCtx.fillRect(sx, sy, sCellW, sCellH);
      sCtx.fillStyle = '#7f1d1d';
      sCtx.fillRect(sx, sy + sCellH * 0.75, sCellW, sCellH * 0.25);
      sCtx.fillStyle = '#ffffff';
      sCtx.font = 'bold 18px sans-serif';
      sCtx.textAlign = 'center';
      sCtx.textBaseline = 'middle';
      sCtx.fillText('CVR COLLEGE BUS ' + numStr, sx + sCellW / 2, sy + sCellH * 0.375);
    }

    const frontTex = new THREE.CanvasTexture(frontCanvas);
    frontTex.minFilter = THREE.LinearMipmapLinearFilter;
    frontTex.anisotropy = 4;
    const sideTex = new THREE.CanvasTexture(sideCanvas);
    sideTex.minFilter = THREE.LinearMipmapLinearFilter;
    sideTex.anisotropy = 4;
    this.disposables.push(frontTex, sideTex);

    const makeRectGetter = (texW: number, texH: number, cellW: number, cellH: number) => {
      const padU = 1.5 / texW;
      const padV = 1.5 / texH;
      return (busNumber: number): [number, number, number, number] => {
        const slot = busNumber - 2;
        const col = slot % cols;
        const row = Math.floor(slot / cols);
        // CanvasTexture has flipY = true: row 0 is at top (v near 1.0)
        const uOffset = col / cols + padU;
        const vOffset = (rows - 1 - row) / rows + padV;
        const uScale = cellW / texW - 2 * padU;
        const vScale = cellH / texH - 2 * padV;
        return [uOffset, vOffset, uScale, vScale];
      };
    };

    return {
      frontTex,
      sideTex,
      getFrontRect: makeRectGetter(frontW, frontH, fCellW, fCellH),
      getSideRect: makeRectGetter(sideW, sideH, sCellW, sCellH),
    };
  }

  private createBusAtlasMaterial(tex: THREE.CanvasTexture, key: string): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      roughness: 0.48,
      metalness: 0.05,
    });
    mat.customProgramCacheKey = () => `${key}_lit_v1`;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `
        attribute vec4 aAtlasRect;
      ` + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace(
        '#include <uv_vertex>',
        `
        #include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = vMapUv * aAtlasRect.zw + aAtlasRect.xy;
        #endif
        `
      );
    };
    this.disposables.push(mat);
    return mat;
  }

  private createCampusSignMaterial(
    tex: THREE.Texture,
    transparent = false,
    nightGlowScale = 0.24
  ): THREE.MeshStandardMaterial {
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissiveMap: tex,
      emissive: new THREE.Color(0xfff4de),
      emissiveIntensity: 0,
      roughness: 0.42,
      metalness: 0.06,
      transparent,
      side: THREE.DoubleSide,
    });
    this.disposables.push(mat);
    this.signEmissiveMats.push({ mat, scale: nightGlowScale });
    return mat;
  }

  private createDirectionalSignTexture(title: string, subtitle?: string, arrow: string = '➔'): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 1024;
    canvas.height = 320;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#1e3a8a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(16, 16, canvas.width - 32, canvas.height - 32);

    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 64px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`${title}  ${arrow}`, canvas.width / 2, subtitle ? 110 : 160);

    if (subtitle) {
      ctx.fillStyle = '#93c5fd';
      ctx.font = 'bold 36px system-ui, sans-serif';
      ctx.fillText(subtitle, canvas.width / 2, 210);
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(texture);
    return texture;
  }

  private buildZebraCrosswalk(centerX: number, centerZ: number, widthX: number, depthZ: number, rotY = 0): void {
    const stripeCount = 8;
    const stripeWidth = 0.65;
    const spacing = depthZ / (stripeCount + 1);
    const sin = Math.sin(rotY);
    const cos = Math.cos(rotY);

    for (let i = 1; i <= stripeCount; i++) {
      const offset = -depthZ / 2 + i * spacing;
      const stripeGeo = new THREE.PlaneGeometry(widthX, stripeWidth);
      this.batchObj.rotation.set(-Math.PI / 2, 0, -rotY);
      if (rotY === 0) {
        this.batchObj.position.set(centerX, 0.022, centerZ + offset);
      } else {
        this.batchObj.position.set(centerX - offset * sin, 0.022, centerZ + offset * cos);
      }
      this.batchObj.scale.set(1, 1, 1);
      this.batchObj.updateMatrix();
      this.enqueueStaticGeometry(stripeGeo, this.materials.roadMarking, false, true, this.batchObj.matrix);
    }
  }

  // --- 1. Base Terrain & Official CAD Road Network (420m x 420m) ---

  private buildTerrainAndRoads(): void {
    // 420m x 420m Main Campus Base partitioned cleanly around the localized CSE Cellar Excavation
    const L = CSE_PHASE_A_LAYOUT;
    const emitGroundStrip = (minX: number, maxX: number, minZ: number, maxZ: number) => {
      const w = maxX - minX;
      const d = maxZ - minZ;
      const cx = (minX + maxX) * 0.5;
      const cz = (minZ + maxZ) * 0.5;
      const geo = new THREE.PlaneGeometry(w, d);
      this.disposables.push(geo);
      const mesh = new THREE.Mesh(geo, this.materials.grass);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(cx, 0, cz);
      mesh.receiveShadow = true;
      this.group.add(mesh);
      this.physics.createStaticBox(cx, -0.5, cz, w, 1.0, d);
    };
    emitGroundStrip(-210, L.excMinX, -210, 210);
    emitGroundStrip(L.excMaxX, 210, -210, 210);
    emitGroundStrip(L.excMinX, L.excMaxX, -210, L.excMinZ);
    emitGroundStrip(L.excMinX, L.excMaxX, L.excMaxZ, 210);

    // North Approach Highway (z = -193.0, width 14m, length 420m, runs E-W: z in [-200.0, -186.0])
    this.createRoad(0, -193.0, 14.0, 420.0, Math.PI / 2, this.materials.highwayAsphalt);

    // Highway North Gravel Shoulder (z = -201.5, width 3.0m: z in [-203.0, -200.0])
    this.createRoad(0, -201.5, 3.0, 420.0, Math.PI / 2, this.materials.sandSoil, false);

    // 1. Central Entrance & Approach Carriageway
    // 1a. Grand Entrance Forecourt Plaza (z = -186.0 to -172.0, length 14.0m, center z = -179.0)
    // Continuous wide paved Ashlar stone paver plaza in front of Pedestrian Gate, Sandstone Monument and Main Gate (x = 6.7 to 42.3, width 35.6m, center x = 24.5)
    this.createRoad(24.5, -179.0, 35.6, 14.0, 0, this.materials.forecourtPavers, false);

    // Natural Soil / Compacted Earth Roadside Verges outside compound walls along highway (z = -186.0 to -172.0, length 14.0m, center z = -179.0)
    this.createRoad(-108.75, -179.0, 202.5, 14.0, 0, this.materials.sandSoil, false); // West of bus exit: x = -210 to -7.5
    this.createRoad(3.35, -179.0, 6.7, 14.0, 0, this.materials.sandSoil, false);      // Cabin frontage: x = 0.0 to 6.7
    this.createRoad(126.15, -179.0, 167.7, 14.0, 0, this.materials.sandSoil, false);  // East of main gate: x = 42.3 to 210.0

    // Outer Plaza Curbs defining entrance forecourt boundary (z = -186.0 to -172.0)
    this.addBox(6.6, 0.17, -179.0, 0.35, 0.35, 14.0, this.materials.curbStripe, 0);
    this.addBox(42.3, 0.17, -179.0, 0.35, 0.35, 14.0, this.materials.curbStripe, 0);

    // 1b. Long Divided Entrance Road Section (Approved Layout: z = -172.0 to -115.0, length 57.0m, center z = -143.5)
    // West Paved Path (width 4.95m, center x = 21.5, z = -172.0 to -115.0)
    this.createRoad(21.5, -143.5, 4.95, 57.0, 0, this.materials.avenueConcrete, false);
    // East Paved Path (width 4.95m, center x = 28.5, z = -172.0 to -115.0)
    this.createRoad(28.5, -143.5, 4.95, 57.0, 0, this.materials.avenueConcrete, false);

    // Outer Yellow-Black Striped Curbs along entrance corridor
    // West Outer Curb (Continuous along avenue: x = 18.8, z = -172.0 to -115.0, length 57.0m)
    this.addBox(18.8, 0.17, -143.5, 0.45, 0.35, 57.0, this.materials.curbStripe, 0);

    // East Outer Curb: North of First Bus Bay Connection (x = 31.2, z = -172.0 to -144.0, length 28.0m, center z = -158.0)
    this.addBox(31.2, 0.17, -158.0, 0.45, 0.35, 28.0, this.materials.curbStripe, 0);
    // East Outer Curb: South of First Bus Bay Connection to Junction (x = 31.2, z = -132.0 to -115.0, length 17m, center z = -123.5)
    this.addBox(31.2, 0.17, -123.5, 0.45, 0.35, 17.0, this.materials.curbStripe, 0);

    // Central Narrow Landscaped Divider: Segment 1 (North of First Connection: z = -171.2 to -144.0, length 27.2m, center z = -157.6)
    this.addBox(24.1, 0.17, -157.6, 0.35, 0.35, 27.2, this.materials.curbStripe, 0);
    this.addBox(25.9, 0.17, -157.6, 0.35, 0.35, 27.2, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -171.2, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -144.0, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.08, -157.6, 1.5, 0.16, 26.8, this.materials.grassLawn, 0, false);
    for (const sz of [-166.0, -158.0, -150.0]) {
      this.instancedShrubs.push({ x: 25.0, y: 0.35, z: sz, scale: 1.0, matType: 'shrub' });
    }

    // 1c. FIRST LEFT CONNECTION: Drivable Entrance into Bus Bay (z = -144.0 to -132.0, length 12.0m, center z = -138.0)
    // Clear broad turning cut across central divider and East curb
    this.createRoad(25.0, -138.0, 2.2, 12.0, 0, this.materials.avenueConcrete, false);
    // Paved connection road branching East into Bus Bay central aisle (x = 31.0 to 46.0, length 15m, center x = 38.5)
    this.createRoad(38.5, -138.0, 10.0, 15.0, Math.PI / 2, this.materials.asphalt, false);
    this.addBox(38.5, 0.17, -143.2, 15.0, 0.35, 0.45, this.materials.curbStripe, 0);
    this.addBox(38.5, 0.17, -132.8, 15.0, 0.35, 0.45, this.materials.curbStripe, 0);

    // Central Narrow Landscaped Divider: Segment 2 (South of First Connection: z = -132.0 to -115.0, length 17.0m, center z = -123.5)
    this.addBox(24.1, 0.17, -123.5, 0.35, 0.35, 17.0, this.materials.curbStripe, 0);
    this.addBox(25.9, 0.17, -123.5, 0.35, 0.35, 17.0, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -132.0, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -115.0, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.08, -123.5, 1.5, 0.16, 16.6, this.materials.grassLawn, 0, false);
    for (const sz of [-127.0, -120.0]) {
      this.instancedShrubs.push({ x: 25.0, y: 0.35, z: sz, scale: 1.0, matType: 'shrub' });
    }

    // 1d. ROUND INNER CAMPUS JUNCTION (z = -115.0 to -105.0, center z = -110.0, length 10.0m)
    // Full open carriageway throat connecting Avenue, Bus Bay, PG Block Road, and Continuing Parallel Roads
    this.createRoad(25.0, -110.0, 12.4, 10.0, 0, this.materials.avenueConcrete, false);

    // LEFT JUNCTION: Second Bus Bay Connection (South Circulation Road: z = -110.0, width 10m, runs East from x = 31.2 to 148.0, length 116.8m, center x = 89.6)
    this.createRoad(89.6, -110.0, 10.0, 116.8, Math.PI / 2, this.materials.asphalt, false);
    this.addBox(89.6, 0.17, -115.2, 116.8, 0.35, 0.45, this.materials.curbStripe, 0);
    this.addBox(89.6, 0.17, -104.8, 116.8, 0.35, 0.45, this.materials.curbStripe, 0);

    // RIGHT JUNCTION: PG Block Access Road (z = -110.0, width 9m, runs West from x = 18.8 to -85.0, length 103.8m, center x = -33.1)
    this.createRoad(-33.1, -110.0, 9.0, 103.8, Math.PI / 2, this.materials.asphalt, false);
    this.addBox(-33.1, 0.17, -114.7, 103.8, 0.35, 0.45, this.materials.curbStripe, 0);
    // Split south curb at x = 12.2..16.0 for direct PG Block Road entry into North Concrete Forecourt + frame NE planter (16.0..18.58)
    this.addBox(-36.4, 0.17, -105.3, 97.2, 0.35, 0.45, this.materials.curbStripe, 0);
    this.addBox(17.29, 0.17, -105.3, 2.58, 0.35, 0.45, this.materials.curbStripe, 0);

    // ROUNDABOUT MEDIAN ISLAND IN INNER JUNCTION (Center: x = 25.0, z = -110.0, radius 3.2m)
    // Curved/faceted black-yellow striped circular curb
    const islandSegments = 16;
    const islandRadius = 3.2;
    for (let is = 0; is < islandSegments; is++) {
      const a1 = (is / islandSegments) * Math.PI * 2;
      const a2 = ((is + 1) / islandSegments) * Math.PI * 2;
      const mx = 25.0 + Math.cos((a1 + a2) / 2) * islandRadius;
      const mz = -110.0 + Math.sin((a1 + a2) / 2) * islandRadius;
      const curL = 2 * islandRadius * Math.sin(Math.PI / islandSegments);
      const ang = Math.atan2(Math.sin((a1 + a2) / 2), Math.cos((a1 + a2) / 2));
      this.addBox(mx, 0.17, mz, 0.35, 0.35, curL, this.materials.curbStripe, -ang);
    }
    // Grass center for round island
    this.batchObj.position.set(25.0, 0.08, -110.0);
    this.batchObj.rotation.set(0, 0, 0);
    this.batchObj.scale.set(1, 1, 1);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(
      new THREE.CylinderGeometry(islandRadius - 0.2, islandRadius - 0.2, 0.15, 16),
      this.materials.grassLawn,
      false,
      true,
      this.batchObj.matrix
    );

    // Iconic Yellow Median Dustbin in center of Round Inner Junction (Per Reference Photo 8)
    this.batchObj.position.set(25.0, 0.55, -110.0);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(new THREE.CylinderGeometry(0.38, 0.34, 0.85, 12), this.materials.busYellow, true, true, this.batchObj.matrix);
    this.batchObj.position.set(25.0, 0.97, -110.0);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(new THREE.SphereGeometry(0.38, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), this.materials.busYellow, true, true, this.batchObj.matrix);
    this.batchObj.position.set(25.0, 0.20, -110.0);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(new THREE.CylinderGeometry(0.04, 0.04, 0.35, 8), this.materials.ironGateBlack, false, true, this.batchObj.matrix);

    // Green recycling bin beside yellow bin
    this.batchObj.position.set(26.2, 0.50, -110.0);
    this.batchObj.updateMatrix();
    this.enqueueStaticGeometry(new THREE.CylinderGeometry(0.32, 0.28, 0.75, 10), this.materials.hedgeGreen, true, true, this.batchObj.matrix);

    // Directional Blue Signs at Round Inner Junction
    const juncSignTex = this.createDirectionalSignTexture('BUS BAY ➔', 'CIRCULATION & EXIT', '➔');
    const juncSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.75),
      this.createCampusSignMaterial(juncSignTex, false, 0.22)
    );
    juncSignMesh.position.set(23.8, 1.8, -111.0);
    juncSignMesh.rotation.y = -Math.PI / 6;
    this.group.add(juncSignMesh);

    const pgSignTex = this.createDirectionalSignTexture('PG BLOCK ➔', 'RESEARCH WING', '➔');
    const pgSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(2.4, 0.75),
      this.createCampusSignMaterial(pgSignTex, false, 0.22)
    );
    pgSignMesh.position.set(23.8, 1.8, -109.0);
    pgSignMesh.rotation.y = Math.PI / 6;
    this.group.add(pgSignMesh);

    // 1e. CONTINUOUS STRAIGHT PEDESTRIAN WALKWAY FROM SMALL GATE
    // Directly connects Small Gate (x = 8.0, z = -172.0) straight to PG Block Road (z = -110.0)
    // Separate from vehicle lanes; width 2.4m (x in [6.8, 9.2], center x = 8.0), length 62.0m (z = -172.0 to -110.0, center z = -141.0)
    // Raised elevation y = 0.15m (height 0.15m, center y = 0.075m)
    this.addBox(8.0, 0.075, -141.0, 2.4, 0.15, 62.0, this.materials.avenueConcrete, 0, false);
    // Concrete borders along pedestrian walkway
    this.addBox(6.7, 0.12, -141.0, 0.20, 0.20, 62.0, this.materials.concreteBorder, 0, false);
    this.addBox(9.3, 0.12, -141.0, 0.20, 0.20, 62.0, this.materials.concreteBorder, 0, false);

    // Pedestrian zebra crosswalk across PG Block Road connecting straight walkway into campus (x = 8.0, z = -110.0, width 3.0m, length 9.0m)
    this.buildZebraCrosswalk(8.0, -110.0, 3.0, 9.0);

    // 1f. BEYOND THE JUNCTION: CONTINUING PARALLEL ROADS (z = -105.0 to -40.0, length 65.0m, center z = -72.5)
    // West Paved Path (width 4.95m, center x = 21.5, z = -105.0 to -40.0)
    this.createRoad(21.5, -72.5, 4.95, 65.0, 0, this.materials.avenueConcrete, false);
    // East Paved Path (width 4.95m, center x = 28.5, z = -105.0 to -40.0)
    this.createRoad(28.5, -72.5, 4.95, 65.0, 0, this.materials.avenueConcrete, false);

    // Outer Yellow-Black Striped Curbs along continuing roads with exact pedestrian/vehicle curb breaks:
    // North planter span (-105.0..-92.0) | Opening #1 (-92.0..-89.4) | North crescent (-89.4..-69.5) |
    // Flag Dais Crosswalk Opening #2 (-69.5..-66.5) | South crescent (-66.5..-45.0) | South Apron & Cross-Road #7 Open (-45.0..-33.5)
    this.addBox(18.8, 0.17, -98.5, 0.45, 0.35, 13.0, this.materials.curbStripe, 0);
    this.addBox(18.8, 0.17, -79.45, 0.45, 0.35, 19.9, this.materials.curbStripe, 0);
    this.addBox(18.8, 0.17, -55.75, 0.45, 0.35, 21.5, this.materials.curbStripe, 0);
    this.addBox(31.2, 0.17, -72.5, 0.45, 0.35, 65.0, this.materials.curbStripe, 0);

    // Central Narrow Landscaped Divider along continuing roads (z = -105.0 to -40.0, length 65.0m, center z = -72.5)
    this.addBox(24.1, 0.17, -72.5, 0.35, 0.35, 65.0, this.materials.curbStripe, 0);
    this.addBox(25.9, 0.17, -72.5, 0.35, 0.35, 65.0, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -105.0, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.17, -40.0, 2.15, 0.35, 0.35, this.materials.curbStripe, 0);
    this.addBox(25.0, 0.08, -72.5, 1.5, 0.16, 64.0, this.materials.grassLawn, 0, false);
    for (let mz = -102; mz <= -44; mz += 5.5) {
      this.instancedShrubs.push({ x: 25.0, y: 0.35, z: mz, scale: 1.0, matType: 'shrub' });
    }

    // Crosswalk across continuing parallel roads linking CVR Park & Avenue to Flag-Hoisting Area & Main Block Portico
    this.buildZebraCrosswalk(25.0, -68.0, 11.5, 4.0);
    this.createRoad(19.1, -68.0, 2.0, 1.4, Math.PI / 2, this.materials.avenueConcrete, false);

    // West Parkway Lawn (between Avenue West curb x = 18.8 and Bus Driveway East curb x = 0.4: width 18.4m, center x = 9.6, z = -172 to -115)
    this.addBox(9.6, 0.02, -143.5, 18.4, 0.04, 57.0, this.materials.grassLawn, 0, false);

    // Terracotta Seating Retaining Wall along western curb of avenue (x = 18.0, z = -168.0 to -118.0, length 50m)
    this.addBox(18.0, 0.225, -143.0, 0.40, 0.45, 50.0, this.materials.maroonWall, 0, true);
    this.addBox(18.0, 0.49, -143.0, 0.50, 0.08, 50.2, this.materials.concreteBorder, 0, true);

    // East Parkway Lawn buffer between avenue curb and Bus Bay (x: 31.5 to 34.0, z: -172 to -115)
    this.addBox(32.75, 0.02, -143.5, 2.5, 0.04, 57.0, this.materials.grassLawn, 0, false);

    // 1g. South Campus Core Avenue (z = -40 to 115, length 155m, center z = 37.5)
    this.createRoad(25, 37.5, 12, 155, 0, this.materials.asphalt, true);
    // West Curb x=18.8: clears Cross-Road #7 (z<=-33.5) and localized 5.5m Library Entrance Opening (z=-25.75..-20.25)
    this.addBox(18.8, 0.17, -29.625, 0.45, 0.35, 7.75, this.materials.curbStripe, 0);
    this.addBox(18.8, 0.17, 47.375, 0.45, 0.35, 135.25, this.materials.curbStripe, 0);
    // East Curb x=31.2: frames outer North landscaped strip (z=-40.0..-37.75), leaving 11.5m CSE Pedestrian Plaza completely open (-37.75..-26.25)
    this.addBox(31.2, 0.17, -38.875, 0.45, 0.35, 2.25, this.materials.curbStripe, 0);
    this.addBox(31.2, 0.17, 44.375, 0.45, 0.35, 141.25, this.materials.curbStripe, 0);

    // 3. East Perimeter Road (x = 132, width 12m, runs South from z = -138 to -38, length 100m)
    this.createRoad(132, -88, 12, 100, 0);

    // 5. West Academic Divider Road (12m wide preserved):
    //    North segment (z = -110 to -38) stays locked between PG Block & Main Block at x = -38;
    //    South segment (z = -38 to 115) shifts -14.0m West to x = -52 (-58..-46) for Option C Library expansion.
    this.createRoad(-38, -74.0, 12, 72.0, 0);
    this.createRoad(-52, 38.5, 12, 153.0, 0);

    // 6. PG / First Year West Service Road (7.6m wide preserved):
    //    North segment (z = -110 to -38) stays at x = -92; South segment (z = -38 to 35) shifts -14.0m to x = -106.
    this.createRoad(-92, -74.0, 7.6, 72.0, 0);
    this.createRoad(-106, -1.5, 7.6, 73.0, 0);

    // 7. Main / PG South Cross-Road (z = -38, width 9m):
    //    West section ONLY (x = -110.0..18.8, length 128.8m); East section between CVR Park and CSE Block is pedestrianized.
    this.createRoad(-45.6, -38, 9, 128.8, Math.PI / 2);

    // 8. Library / CSE South Cross-Road (width 6m):
    //    West side (x = -110..18.8) stays locked at z = -8 beside Library & Student Service Block;
    //    East side (x = 31.2..132.0) shifts +7.0m South to z = -1.0 (-4..+2) to accommodate relocated CSE Block.
    this.createRoad(-45.6, -8, 6, 128.8, Math.PI / 2);
    this.createRoad(81.6, -1, 6, 100.8, Math.PI / 2);

    // 9. Student Service / Sports Cross-Road (z = 22, width 6m, extended West to x = -58..125, length 183m)
    this.createRoad(33.5, 22, 6, 183, Math.PI / 2);

    // 10. South-West Hostel Road (width 6m, connects relocated x: -106, z: -38 cleanly to (-123, 34) & Boy's Hostel x: -155, z: 115)
    this.createRoad(-114.5, -2.0, 6, 74.0, 0.2318);
    this.createRoad(-140, 75, 6, 90, Math.PI / 8);

    // Zebra Crosswalks at key pedestrian crossings
    this.buildZebraCrosswalk(25, -154, 11.5, 4.0); // Inside Main Gate
    this.buildZebraCrosswalk(25, -35.5, 11.5, 4.0); // CSE Pedestrian Plaza & Library Crossing
    this.buildZebraCrosswalk(-38, -75, 11.5, 4.0); // Main Block & PG Divider Crossing
  }

  private buildSignatureMainEntranceGate(): void {
    const gz = -172.0;

    // =========================================================================
    // 1. APPROVED MAIN ENTRANCE GATE (Grand Architectural Centerpiece)
    // Symmetrical, balanced openings (6.25m each): West center x = 21.325, East center x = 28.675
    // Slim Central Pillar (width 1.1m, center x = 25.0), Total architectural portal along z = -172.0
    // =========================================================================

    // --- A. SLIM CENTRAL MEDIAN PILLAR (Aligned with central median at x = 25.0) ---
    // Slim elegant pillar body: width 1.1m (x = 24.45 to 25.55), depth 1.0m, height 4.8m
    this.addBox(25.0, 2.4, gz, 1.1, 4.8, 1.0, this.materials.woodPillar);
    // Subtle flush dark base trim and top coping trim (matching approved photo)
    this.addBox(25.0, 0.08, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);
    this.addBox(25.0, 4.88, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);

    // Architectural inverted V-shaped chrome support truss rising from central pillar to underside of lintel (y = 4.88m to 5.8m)
    this.addCylinder(25.0, 5.34, gz, 0.065, 0.92, this.materials.chromeStrut, false); // Center upright
    this.addCylinder(24.62, 5.34, gz, 0.065, 0.96, this.materials.chromeStrut, false, 0, 0, 0.28); // Left strut
    this.addCylinder(25.38, 5.34, gz, 0.065, 0.96, this.materials.chromeStrut, false, 0, 0, -0.28); // Right strut

    // --- B. EAST VEHICLE OPENING & EAST PILLAR (Aligned with East Road Lane: clear width 6.25m, center x = 28.675) ---
    // Clear opening: x = 25.55 to 31.80 (width 6.25m, center x = 28.675)
    // East Main Pillar: width 1.1m (x = 31.80 to 32.90, depth 1.0m, height 6.8m, center x = 32.35)
    this.addBox(32.35, 3.4, gz, 1.1, 6.8, 1.0, this.materials.woodPillar);
    this.addBox(32.35, 0.08, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);
    this.addBox(32.35, 6.85, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);

    // Arched black wrought-iron double vehicle gates swung cleanly open inward against curbs
    // Leaving both 6.25m vehicle openings completely open and 100% traversable into campus (+Z)
    // Left leaf (hinged at central pillar x=25.55, folds against central divider curb):
    this.buildArchedWroughtIronGate(25.88, gz + 1.46, 3.0, 3.6, -1.35, false, false);
    // Right leaf (hinged at east pillar x=31.80, folds against east curb):
    this.buildArchedWroughtIronGate(31.42, gz + 1.46, 3.0, 3.6, 1.35, true, true);

    // --- C. WEST VEHICLE OPENING & WEST PILLAR (Aligned with West Road Lane: clear width 6.25m, center x = 21.325) ---
    // Clear opening: x = 18.20 to 24.45 (width 6.25m, center x = 21.325)
    // West Divider Pillar: width 1.1m (x = 17.10 to 18.20, depth 1.0m, height 6.8m, center x = 17.65)
    this.addBox(17.65, 3.4, gz, 1.1, 6.8, 1.0, this.materials.woodPillar);
    this.addBox(17.65, 0.08, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);
    this.addBox(17.65, 6.85, gz, 1.16, 0.16, 1.06, this.materials.gateDarkFrame);

    // Arched black wrought-iron double vehicle gates swung cleanly open inward against curbs
    // Left leaf (hinged at west pillar x=18.20, folds against west curb):
    this.buildArchedWroughtIronGate(18.58, gz + 1.46, 3.0, 3.6, -1.35, false, false);
    // Right leaf (hinged at central pillar x=24.45, folds against central divider curb):
    this.buildArchedWroughtIronGate(24.12, gz + 1.46, 3.0, 3.6, 1.35, true, false);

    // --- D. GRAND OVERHEAD PORTAL LINTEL BEAM ---
    // Spans from West Pillar outer edge (x = 17.10) across both openings and central pillar to East Pillar outer edge (x = 32.90)
    // Span = 15.8m, height = 1.0m (y = 5.8m to 6.8m, center y = 6.3m, providing 5.8m clear vertical clearance), depth = 1.4m (center x = 25.0)
    this.addBox(25.0, 6.3, gz, 15.8, 1.0, 1.4, this.materials.gateDarkFrame);
    // Outer protective canopy cornice trim
    this.addBox(25.0, 6.85, gz, 16.2, 0.15, 1.6, this.materials.gateDarkFrame);

    // Architectural beveled fascia panel on North face of lintel beam
    this.addBox(25.0, 6.3, gz - 0.71, 15.4, 0.88, 0.03, this.materials.gateDarkFrame, 0, false);
    this.addBox(25.0, 6.3, gz - 0.725, 15.0, 0.78, 0.02, this.materials.monumentCharcoal, 0, false);

    // Recessed Warm-White (3200K) Downlight Spotlights under Lintel (activated dynamically from dusk to dawn)
    const downlightMat = new THREE.MeshStandardMaterial({
      color: 0xd6d3c9,
      emissive: 0xffe6c4,
      emissiveIntensity: 0,
      roughness: 0.25,
    });
    this.gateDownlightMat = downlightMat;
    this.disposables.push(downlightMat);
    [18.8, 20.6, 22.4, 24.2, 25.8, 27.6, 29.4, 31.2].forEach((lx) => {
      this.batchObj.position.set(lx, 5.78, gz);
      this.batchObj.rotation.set(0, 0, 0);
      this.batchObj.scale.set(1, 1, 1);
      this.batchObj.updateMatrix();
      this.enqueueStaticGeometry(new THREE.CylinderGeometry(0.18, 0.18, 0.05, 12), downlightMat, false, false, this.batchObj.matrix);
    });

    // --- MONUMENTAL REAL EXTRUDED 3D LETTERS "CVR COLLEGE OF ENGINEERING" ---
    // Real extruded 3D architectural typography standing on top of the lintel beam
    const fontLoader = new FontLoader();
    const font = fontLoader.parse(helvetikerBoldFont);

    const letterMat = new THREE.MeshStandardMaterial({
      color: 0xdbe3ec,      // Brushed architectural stainless steel (avoids blown-out white)
      metalness: 0.88,      // Natural outdoor metallic sky & sun reflection
      roughness: 0.22,
    });
    this.disposables.push(letterMat);

    // Build each word individually with generous architectural spacing and merge into 1 mesh
    const words = ['CVR', 'COLLEGE', 'OF', 'ENGINEERING'];
    const wordGap = 0.65;
    const textGroupObj = new THREE.Object3D();
    textGroupObj.position.set(25.0, 7.18, gz - 0.05);
    textGroupObj.rotation.set(0, Math.PI, 0); // Face North (-Z)
    textGroupObj.updateMatrix();

    let currentX = 0;
    const wordGeos: { geo: THREE.BufferGeometry; startX: number }[] = [];

    words.forEach((w) => {
      const g = new TextGeometry(w, {
        font: font,
        size: 0.58,
        depth: 0.14,
        curveSegments: 5,
        bevelEnabled: true,
        bevelThickness: 0.025,
        bevelSize: 0.015,
        bevelSegments: 2,
      });
      g.computeBoundingBox();
      const wWidth = g.boundingBox ? g.boundingBox.max.x - g.boundingBox.min.x : 2.0;
      wordGeos.push({ geo: g, startX: currentX });
      currentX += wWidth + wordGap;
    });

    const totalSpan = currentX - wordGap;
    const wordMatrix = new THREE.Matrix4();
    wordGeos.forEach((wg) => {
      this.batchObj.position.set(wg.startX - totalSpan / 2, 0, 0);
      this.batchObj.rotation.set(0, 0, 0);
      this.batchObj.scale.set(1, 1, 1);
      this.batchObj.updateMatrix();
      wordMatrix.multiplyMatrices(textGroupObj.matrix, this.batchObj.matrix);
      this.enqueueStaticGeometry(wg.geo, letterMat, true, true, wordMatrix);
    });

    // Subtle dark contrast shadow backer behind 3D letters to enhance silhouette definition
    const letterBackerGeo = new THREE.PlaneGeometry(14.8, 0.92);
    const letterBackerMat = new THREE.MeshBasicMaterial({
      color: 0x05080f,
      transparent: true,
      opacity: 0.40,
      depthWrite: false,
    });
    this.disposables.push(letterBackerGeo, letterBackerMat);
    const letterBackerMesh = new THREE.Mesh(letterBackerGeo, letterBackerMat);
    letterBackerMesh.position.set(25.0, 7.46, gz + 0.12);
    this.group.add(letterBackerMesh);

    // Horizontal chrome mounting rail along top of lintel beam (y = 6.87m)
    this.addBox(25.0, 6.87, gz, 14.5, 0.06, 0.18, this.materials.chromeStrut, 0, false);

    // Chrome vertical back-support struts anchoring letters to top rail
    [-6.2, -4.5, -2.8, -1.0, 0.0, 1.0, 2.8, 4.5, 6.2].forEach((sx) => {
      this.addCylinder(25.0 + sx, 7.05, gz, 0.022, 0.35, this.materials.chromeStrut, false);
    });

    // --- E. WARM SANDSTONE EMBLEM MONUMENT (Right / West of vehicle gate: x = 9.5 to 16.7, center x = 13.1) ---
    // Monument body: width 7.2m, height 8.5m (y = 0 to 8.5m), depth 1.8m (travertine coursed ashlar sandstone)
    this.addBox(13.1, 4.25, gz, 7.2, 8.5, 1.8, this.materials.sandstoneMonument);
    // Concrete coping trim & angled top profile per photo
    this.addBox(13.1, 8.6, gz, 7.6, 0.30, 2.1, this.materials.concreteBorder);
    this.addBox(9.5, 4.25, gz, 0.5, 8.5, 2.0, this.materials.concreteBorder);

    // =========================================================================
    // ORIGINAL CVR EMBLEM (Exact Original Artwork, Undistorted Aspect Ratio, 3D Plaque)
    // Image aspect ratio: 554/470 = 1.1787. Height = 2.10m, Width = 2.475m
    // =========================================================================
    // 3D Architectural Backing Plaque (Circular section: center y ~ 5.55m, radius 1.16m, 6cm relief thickness)
    this.addCylinder(13.1, 5.55, gz - 0.90, 1.16, 0.06, this.materials.gateDarkFrame, false, Math.PI / 2);

    // Subtle 3D Metallic Bronze/Gold Bevel Lip framing the upper circular plaque
    const plaqueRimGeo = new THREE.CylinderGeometry(1.20, 1.16, 0.03, 36);
    const plaqueRimMat = new THREE.MeshStandardMaterial({
      color: 0xc89b3c,
      metalness: 0.85,
      roughness: 0.25,
    });
    this.disposables.push(plaqueRimGeo, plaqueRimMat);
    const plaqueRimMesh = new THREE.Mesh(plaqueRimGeo, plaqueRimMat);
    plaqueRimMesh.rotation.x = Math.PI / 2;
    plaqueRimMesh.position.set(13.1, 5.55, gz - 0.925);
    this.group.add(plaqueRimMesh);

    // Exact Original CVR Emblem Artwork on Sandstone Monument
    const emblemGeo = new THREE.PlaneGeometry(2.475, 2.10);
    this.disposables.push(emblemGeo);
    const emblemMat = new THREE.MeshStandardMaterial({
      map: this.emblemTex,
      roughness: 0.28,
      metalness: 0.08,
      transparent: true,
      alphaTest: 0.2,
      depthWrite: true,
      side: THREE.DoubleSide,
    });
    this.disposables.push(emblemMat);
    const emblemMesh = new THREE.Mesh(emblemGeo, emblemMat);
    emblemMesh.rotation.y = Math.PI; // Face North (-Z)
    emblemMesh.position.set(13.1, 5.35, gz - 0.942);
    emblemMesh.castShadow = true;
    this.group.add(emblemMesh);

    // Raised Sandstone Plinth at the base (y = 0 to 1.1m)
    this.addBox(13.1, 0.55, gz - 0.3, 7.0, 1.1, 2.4, this.materials.sandstoneMonument);

    // Rustic Stacked Ashlar Stone Retaining Wall Planter Bed (North front: z = gz - 1.8)
    this.addBox(13.1, 0.45, gz - 1.8, 6.8, 0.9, 1.5, this.materials.planterStone);
    this.addBox(13.1, 0.92, gz - 1.8, 7.1, 0.10, 1.7, this.materials.concreteBorder);
    this.addBox(13.1, 0.88, gz - 1.8, 6.6, 0.12, 1.3, this.materials.sandSoil, 0, false);

    // Layered Lush Landscaping: Deep Green Shrubs + Bright Flowering Highlights
    for (let s = -2.7; s <= 2.7; s += 0.9) {
      this.instancedShrubs.push({
        x: 13.1 + s,
        y: 1.18,
        z: gz - 1.8 + Math.sin(s * 3) * 0.12,
        scale: 0.48 / 0.38,
        matType: 'shrub',
      });

      // Yellow & lime flower cluster highlights matching reference photo
      const flowerType = Math.abs(s) % 1.8 < 0.5 ? 'yellow' : 'lime';
      this.instancedShrubs.push({
        x: 13.1 + s + 0.15,
        y: 1.48,
        z: gz - 1.85,
        scale: 0.18 / 0.38,
        matType: flowerType,
      });
    }

    // 3D Dark-Charcoal Block Letters "C V R" on North face of sandstone monument
    this.build3DLettersCVR(13.1, 1.95, gz - 0.96);

    // =========================================================================
    // 2. SMALL PEDESTRIAN GATE (Human-Scale, on Approved Right / West side)
    // Located beside the Sandstone Monument at x in [6.7, 9.3] (center x = 8.0, clear width 2.6m, height 2.4m)
    // =========================================================================
    // Wall link between Main Gate Monument and Pedestrian Gate (x = 9.3 to 9.5, width 0.2m)
    this.addBox(9.4, 1.2, gz, 0.2, 2.4, 0.45, this.materials.boundaryWall);

    // East Gatepost: x = 9.3, height 2.8m
    this.addBox(9.3, 1.4, gz, 0.35, 2.8, 0.45, this.materials.concreteBorder);
    // West Gatepost: x = 6.7, height 2.8m
    this.addBox(6.7, 1.4, gz, 0.35, 2.8, 0.45, this.materials.concreteBorder);

    // Arched wrought-iron pedestrian gate leaf swung open into campus (+Z)
    this.buildArchedWroughtIronGate(8.0, gz + 0.8, 2.4, 2.3, Math.PI / 6, false);

    // =========================================================================
    // 3. SECURITY CABIN / WATCHMAN'S KIOSK
    // Beside Pedestrian Gate: x in [2.2, 6.2] (center x = 4.2, width 4.0m, height 3.5m, depth 4.0m, z: -175.0 to -171.0)
    // =========================================================================
    // Wall link between Pedestrian Gate and Security Cabin (x = 6.2 to 6.7, width 0.5m)
    this.addBox(6.45, 1.2, gz, 0.5, 2.4, 0.45, this.materials.boundaryWall);

    // Security Cabin Body
    this.addBox(4.2, 1.75, -173.0, 4.0, 3.5, 4.0, this.materials.academicWall);
    // Cantilevered Roof Slab
    this.addBox(4.2, 3.65, -173.0, 4.4, 0.35, 4.4, this.materials.gateDarkFrame);
    // Service window facing East onto pedestrian walkway (x = 6.22, z = -172.5)
    this.addBox(6.22, 1.8, -172.5, 0.05, 1.2, 1.6, this.materials.windowGlass, 0, false);
    this.addBox(6.25, 1.1, -172.5, 0.35, 0.1, 1.8, this.materials.concreteBorder, 0, false);
    // Front observation window facing North onto approach forecourt (z = -175.02)
    this.addBox(4.2, 1.8, -175.02, 2.4, 1.2, 0.05, this.materials.windowGlass, 0, false);

    // Wall link between Security Cabin and Bus Exit Gate (x = 0.0 to 2.2, width 2.2m)
    this.addBox(1.1, 1.2, gz, 2.2, 2.4, 0.45, this.materials.boundaryWall);

    // =========================================================================
    // 4. DEDICATED BUS EXIT GATE (Proper Realistic College Scale)
    // Positioned beside Security Cabin: x in [-7.5, 0.0] (center x = -3.75, clear opening width 7.5m, height 4.8m)
    // Preserves generous 4.2m vertical clearance and 7.5m width for full-sized buses
    // =========================================================================
    // East Gate Pillar: x = 0.0, z = -172.0 (0.8m x 0.8m, height 4.8m, center y = 2.4m)
    this.addBox(0.0, 2.4, gz, 0.8, 4.8, 0.8, this.materials.gateDarkFrame);
    // West Gate Pillar: x = -7.5, z = -172.0 (0.8m x 0.8m, height 4.8m, center y = 2.4m)
    this.addBox(-7.5, 2.4, gz, 0.8, 4.8, 0.8, this.materials.gateDarkFrame);

    // Overhead Lintel Beam (spans x = -7.9 to 0.4, length 8.3m, height 0.6m, y = 4.2 to 4.8m, center y = 4.5m)
    this.addBox(-3.75, 4.5, gz, 8.3, 0.6, 1.0, this.materials.gateDarkFrame);

    // Bus Exit Signboard on North Face (-Z)
    const exitSignGeo = new THREE.PlaneGeometry(7.0, 0.52);
    this.disposables.push(exitSignGeo);
    const exitSignTex = this.createBusExitSignTexture();
    const exitSignMat = this.createCampusSignMaterial(exitSignTex, false, 0.22);
    const exitSignMesh = new THREE.Mesh(exitSignGeo, exitSignMat);
    exitSignMesh.rotation.y = Math.PI; // Face North (-Z)
    exitSignMesh.position.set(-3.75, 4.5, gz - 0.52);
    this.group.add(exitSignMesh);

    // Arched Wrought-Iron Double Exit Gates swung fully open inward against curbs
    this.buildArchedWroughtIronGate(-5.6, gz + 1.2, 3.4, 3.4, Math.PI / 3, false);
    this.buildArchedWroughtIronGate(-1.9, gz + 1.2, 3.4, 3.4, -Math.PI / 3, false);

    // Dedicated Bus Egress Driveway connecting from PG Block road (z = -172.0 to -110.0, length 62m, width 7.5m, center x = -3.75)
    this.createRoad(-3.75, -141.0, 7.5, 62.0, 0, this.materials.asphalt, false);
    this.addBox(-7.7, 0.17, -141.0, 0.45, 0.35, 62.0, this.materials.curbStripe, 0);
    this.addBox(0.2, 0.17, -141.0, 0.45, 0.35, 62.0, this.materials.curbStripe, 0);

    // Paved Approach Ramp connecting North to Highway (z = -186.0 to -172.0, length 14m, width 7.5m, center x = -3.75)
    this.createRoad(-3.75, -179.0, 7.5, 14.0, 0, this.materials.asphalt, false);
    this.addBox(-7.7, 0.17, -179.0, 0.45, 0.35, 14.0, this.materials.curbStripe, 0);
    this.addBox(0.2, 0.17, -179.0, 0.45, 0.35, 14.0, this.materials.curbStripe, 0);
  }

  private createBusExitSignTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 2048;
    canvas.height = 256;
    const ctx = canvas.getContext('2d')!;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

    ctx.fillStyle = '#facc15';
    ctx.font = '900 48px "Arial Black", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.letterSpacing = '2px';
    ctx.fillText('CVR COLLEGE OF ENGINEERING — BUS EXIT', canvas.width / 2, canvas.height / 2);

    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(texture);
    return texture;
  }

  private build3DLettersCVR(x: number, y: number, z: number): void {
    const mat = this.materials.monumentCharcoal;
    const h = 1.35;
    const t = 0.14; // Crisp 14cm 3D relief thickness

    // When facing South (+Z toward campus), Left on screen is +X, Right is -X.
    // 'C' (Left side: centered at x + 2.3)
    const cx = x + 2.3;
    this.addBox(cx + 0.35, y, z, 0.22, h, t, mat, 0, false);
    this.addBox(cx - 0.05, y + h / 2 - 0.11, z, 0.65, 0.22, t, mat, 0, false);
    this.addBox(cx - 0.05, y - h / 2 + 0.11, z, 0.65, 0.22, t, mat, 0, false);

    // 'V' (Center: centered at x)
    this.addBox(x + 0.2, y, z, 0.22, 1.4, t, mat, 0, false, 0, -0.28);
    this.addBox(x - 0.2, y, z, 0.22, 1.4, t, mat, 0, false, 0, 0.28);

    // 'R' (Right side: centered at x - 2.3)
    const rx = x - 2.3;
    this.addBox(rx + 0.35, y, z, 0.22, h, t, mat, 0, false);
    this.addBox(rx - 0.05, y + h / 2 - 0.11, z, 0.45, 0.22, t, mat, 0, false);
    this.addBox(rx - 0.05, y + 0.02, z, 0.45, 0.22, t, mat, 0, false);
    this.addBox(rx - 0.2, y + h / 4, z, 0.2, h / 2, t, mat, 0, false);
    this.addBox(rx - 0.16, y - h / 4 - 0.05, z, 0.22, 0.75, t, mat, 0, false, 0, -0.42);
  }

  private buildArchedWroughtIronGate(
    x: number,
    z: number,
    width: number,
    height: number,
    rotY: number,
    isRightLeaf = false,
    hasNotice = false,
    hasCollision = false
  ): void {
    const gateObj = new THREE.Object3D();
    gateObj.position.set(x, 0, z);
    gateObj.rotation.set(0, rotY, 0);
    gateObj.scale.set(1, 1, 1);
    gateObj.updateMatrix();

    const partObj = new THREE.Object3D();
    const partWorldMat = new THREE.Matrix4();
    const enqueuePart = (
      geo: THREE.BufferGeometry,
      mat: THREE.Material,
      px: number,
      py: number,
      pz: number,
      rx = 0,
      ry = 0,
      rz = 0,
      sx = 1,
      sy = 1,
      sz = 1
    ) => {
      partObj.position.set(px, py, pz);
      partObj.rotation.set(rx, ry, rz);
      partObj.scale.set(sx, sy, sz);
      partObj.updateMatrix();
      partWorldMat.multiplyMatrices(gateObj.matrix, partObj.matrix);
      this.enqueueStaticGeometry(geo, mat, true, true, partWorldMat);
    };

    // 1. Lower Rails & Decorative Ring Band (Signature CVR gate feature from real photo)
    enqueuePart(new THREE.BoxGeometry(width, 0.14, 0.08), this.materials.ironGateBlack, 0, 0.25, 0);
    enqueuePart(new THREE.BoxGeometry(width, 0.12, 0.08), this.materials.ironGateBlack, 0, 0.85, 0);

    // Decorative Circular Rings along lower band
    const ringCount = 8;
    const ringSpacing = width / (ringCount + 1);
    for (let r = 1; r <= ringCount; r++) {
      const rx = -width / 2 + r * ringSpacing;
      enqueuePart(new THREE.TorusGeometry(0.13, 0.022, 6, 12), this.materials.ironGateBlack, rx, 0.55, 0);
    }

    // 2. Vertical Wrought-Iron Picketing & Diamond Gold Spearhead Finials
    const barCount = 14;
    const spacing = width / (barCount + 1);
    const topPoints: THREE.Vector3[] = [];

    for (let i = 1; i <= barCount; i++) {
      const bx = -width / 2 + i * spacing;
      const t = isRightLeaf ? (barCount + 1 - i) / (barCount + 1) : i / (barCount + 1);
      const arch = Math.sin(t * (Math.PI / 2)) * 0.82;
      const barH = height - 0.4 + arch;

      enqueuePart(new THREE.CylinderGeometry(0.026, 0.026, 1, 8), this.materials.ironGateBlack, bx, barH / 2 + 0.25, 0, 0, 0, 0, 1, barH, 1);
      enqueuePart(new THREE.TorusGeometry(0.042, 0.012, 6, 10), this.materials.gateGold, bx, barH + 0.25, 0, Math.PI / 2, 0, 0);
      enqueuePart(new THREE.ConeGeometry(0.055, 0.22, 4), this.materials.gateGold, bx, barH + 0.36, 0, 0, Math.PI / 4, 0);

      topPoints.push(new THREE.Vector3(bx, barH + 0.25, 0));
    }

    // Top Arched Continuous Curved Rail
    const curve = new THREE.CatmullRomCurve3(topPoints);
    enqueuePart(new THREE.TubeGeometry(curve, 16, 0.042, 6, false), this.materials.ironGateBlack, 0, 0, 0);

    // Heavy-duty cylindrical iron hinges on the hinge side of the gate
    const hingeX = isRightLeaf ? width / 2 : -width / 2;
    [0.75, 1.85, 2.95].forEach((hy) => {
      enqueuePart(new THREE.CylinderGeometry(0.042, 0.042, 0.16, 10), this.materials.ironGateBlack, hingeX, hy, 0);
    });

    if (hasNotice) {
      const noticeMat = new THREE.MeshBasicMaterial({ map: this.noticeTex, side: THREE.DoubleSide });
      const noticeGeo = new THREE.PlaneGeometry(1.6, 1.1);
      this.disposables.push(noticeMat, noticeGeo);
      const noticeMesh = new THREE.Mesh(noticeGeo, noticeMat);
      noticeMesh.position.set(0, 2.0, 0.08);
      noticeMesh.applyMatrix4(gateObj.matrix);
      this.group.add(noticeMesh);
    }

    if (hasCollision) {
      this.physics.createStaticBox(x, height / 2, z, width, height, 0.3, rotY);
    }
  }

  // --- 3. North Bus Bay (x = 50 to 135, z = -163) ---

  private buildNorthBusBay(): void {
    // 60-Bus Parking Ground on LEFT: X in [34.0, 150.0], Z in [-171.0, -115.0]
    // Footprint: 116m wide x 56m deep (6,496 m2 = 1.60 acres). Level white sand surface.
    // Preserves exactly 60 full-sized individually numbered 3D buses (01-60)
    // Confined to Z < -115.0, keeping buses completely away from Main Block frontage (Z in [-103, -47]).
    const sandGeo = new THREE.PlaneGeometry(116.0, 56.0);
    this.disposables.push(sandGeo);
    const sandMesh = new THREE.Mesh(sandGeo, this.materials.sandSoil);
    sandMesh.rotation.x = -Math.PI / 2;
    sandMesh.position.set(92.0, 0.02, -143.0);
    sandMesh.receiveShadow = true;
    this.group.add(sandMesh);

    // Parking ground perimeter curbs
    this.addBox(92.0, 0.17, -171.2, 116.0, 0.35, 0.45, this.materials.curbStripe, 0);
    this.addBox(150.2, 0.17, -143.0, 0.45, 0.35, 56.0, this.materials.curbStripe, 0);
    this.addBox(92.0, 0.17, -114.8, 116.0, 0.35, 0.45, this.materials.curbStripe, 0);

    // Central Cross-Circulation Driveway through parking ground (z = -144 to -132, width 12m)
    this.createRoad(92.0, -138.0, 12.0, 116.0, Math.PI / 2, this.materials.asphalt, false);

    // High-Tension Transmission Tower (Pylon) at North-East perimeter corner (x = 142, z = -162)
    this.buildLatticeTransmissionTower(142, -162);

    // Shared Geometries for 59 static college buses (Buses 02 to 60)
    // Bus 01 is dynamically managed by VehicleController at x = 50.25, z = -168.0, yaw = Math.PI / 2
    const sharedCabinGeo = new THREE.BoxGeometry(2.8, 1.9, 10.5);
    const sharedSkirtGeo = new THREE.BoxGeometry(2.8, 0.7, 10.5);
    const sharedRoofGeo = new THREE.BoxGeometry(2.7, 0.35, 10.3);
    const sharedWinGeo = new THREE.BoxGeometry(2.85, 0.9, 8.5);
    const sharedWheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.4, 12);
    sharedWheelGeo.rotateZ(Math.PI / 2);
    const sharedFrontPlateGeo = new THREE.PlaneGeometry(1.6, 0.65);
    const sharedSidePlateGeo = new THREE.PlaneGeometry(3.0, 0.75);
    this.disposables.push(
      sharedCabinGeo, sharedSkirtGeo, sharedRoofGeo, sharedWinGeo,
      sharedWheelGeo, sharedFrontPlateGeo, sharedSidePlateGeo
    );

    const { frontTex, sideTex, getFrontRect, getSideRect } = this.createBusAtlases();
    const frontMat = this.createBusAtlasMaterial(frontTex, 'busFrontAtlasMat');
    const sideMat = this.createBusAtlasMaterial(sideTex, 'busSideAtlasMat');

    // Collect all 59 static bus placements (Buses 02 to 60)
    const northSlotZ = [-168.0, -164.2, -160.4, -156.6, -152.8, -149.0];
    const southSlotZ = [-129.0, -125.6, -122.2, -118.8];
    const slotZ = [...northSlotZ, ...southSlotZ];

    const columns = [
      { col: 1, x: 50.25,  yaw: Math.PI / 2,  startNum: 1 },
      { col: 2, x: 62.75,  yaw: -Math.PI / 2, startNum: 11 },
      { col: 3, x: 86.25,  yaw: Math.PI / 2,  startNum: 21 },
      { col: 4, x: 98.75,  yaw: -Math.PI / 2, startNum: 31 },
      { col: 5, x: 122.25, yaw: Math.PI / 2,  startNum: 41 },
      { col: 6, x: 134.75, yaw: -Math.PI / 2, startNum: 51 }
    ];

    const busPlacements: { busNum: number; x: number; z: number; yaw: number }[] = [];
    for (const c of columns) {
      for (let s = 0; s < slotZ.length; s++) {
        const busNum = c.startNum + s;
        if (busNum === 1) continue; // Bus 01 is drivable
        busPlacements.push({ busNum, x: c.x, z: slotZ[s], yaw: c.yaw });
      }
    }

    const busCount = busPlacements.length; // 59
    const wheelOffsetsZ = [-3.2, 2.5, 3.8];

    const cabinInst = new THREE.InstancedMesh(sharedCabinGeo, this.materials.busYellow, busCount);
    cabinInst.castShadow = true;
    cabinInst.receiveShadow = true;

    const skirtInst = new THREE.InstancedMesh(sharedSkirtGeo, this.materials.maroonWall, busCount);
    skirtInst.castShadow = true;
    skirtInst.receiveShadow = true;

    const roofInst = new THREE.InstancedMesh(sharedRoofGeo, this.materials.busRoofWhite, busCount);
    roofInst.receiveShadow = true;

    const winInst = new THREE.InstancedMesh(sharedWinGeo, this.materials.busWindowGlass, busCount);

    const tireInst = new THREE.InstancedMesh(sharedWheelGeo, this.materials.busTire, busCount * 6);

    const frontAtlasData = new Float32Array(busCount * 4);
    const frontAtlasAttr = new THREE.InstancedBufferAttribute(frontAtlasData, 4);
    sharedFrontPlateGeo.setAttribute('aAtlasRect', frontAtlasAttr);
    const frontPlateInst = new THREE.InstancedMesh(sharedFrontPlateGeo, frontMat, busCount);

    const sideAtlasData = new Float32Array(busCount * 2 * 4);
    const sideAtlasAttr = new THREE.InstancedBufferAttribute(sideAtlasData, 4);
    sharedSidePlateGeo.setAttribute('aAtlasRect', sideAtlasAttr);
    const sidePlateInst = new THREE.InstancedMesh(sharedSidePlateGeo, sideMat, busCount * 2);

    const busGroupObj = new THREE.Object3D();
    const partObj = new THREE.Object3D();
    const worldMat = new THREE.Matrix4();

    const setPartMatrix = (
      inst: THREE.InstancedMesh,
      index: number,
      lx: number,
      ly: number,
      lz: number,
      ry = 0
    ) => {
      partObj.position.set(lx, ly, lz);
      partObj.rotation.set(0, ry, 0);
      partObj.scale.set(1, 1, 1);
      partObj.updateMatrix();
      worldMat.multiplyMatrices(busGroupObj.matrix, partObj.matrix);
      inst.setMatrixAt(index, worldMat);
    };

    let tireIdx = 0;
    let sideIdx = 0;

    busPlacements.forEach((bp, i) => {
      busGroupObj.position.set(bp.x, 1.62, bp.z);
      busGroupObj.rotation.set(0, bp.yaw, 0);
      busGroupObj.scale.set(1, 1, 1);
      busGroupObj.updateMatrix();

      setPartMatrix(cabinInst, i, 0, 0.4, 0);
      setPartMatrix(skirtInst, i, 0, -0.9, 0);
      setPartMatrix(roofInst, i, 0, 1.45, 0);
      setPartMatrix(winInst, i, 0, 0.55, 0.2);

      for (const wz of wheelOffsetsZ) {
        setPartMatrix(tireInst, tireIdx++, -1.4, -1.05, wz);
        setPartMatrix(tireInst, tireIdx++, 1.4, -1.05, wz);
      }

      setPartMatrix(frontPlateInst, i, 0, 1.15, -5.28, Math.PI);
      const fRect = getFrontRect(bp.busNum);
      frontAtlasData[i * 4 + 0] = fRect[0];
      frontAtlasData[i * 4 + 1] = fRect[1];
      frontAtlasData[i * 4 + 2] = fRect[2];
      frontAtlasData[i * 4 + 3] = fRect[3];

      const sRect = getSideRect(bp.busNum);
      setPartMatrix(sidePlateInst, sideIdx, -1.42, 0.4, 0, -Math.PI / 2);
      sideAtlasData[sideIdx * 4 + 0] = sRect[0];
      sideAtlasData[sideIdx * 4 + 1] = sRect[1];
      sideAtlasData[sideIdx * 4 + 2] = sRect[2];
      sideAtlasData[sideIdx * 4 + 3] = sRect[3];
      sideIdx++;

      setPartMatrix(sidePlateInst, sideIdx, 1.42, 0.4, 0, Math.PI / 2);
      sideAtlasData[sideIdx * 4 + 0] = sRect[0];
      sideAtlasData[sideIdx * 4 + 1] = sRect[1];
      sideAtlasData[sideIdx * 4 + 2] = sRect[2];
      sideAtlasData[sideIdx * 4 + 3] = sRect[3];
      sideIdx++;

      // Static physics box for realistic vehicle collision
      this.physics.createStaticBox(bp.x, 1.62, bp.z, 10.5, 3.2, 2.8);
    });

    const busInstancedMeshes = [
      cabinInst,
      skirtInst,
      roofInst,
      winInst,
      tireInst,
      frontPlateInst,
      sidePlateInst,
    ];
    busInstancedMeshes.forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      im.computeBoundingSphere();
      this.group.add(im);
      this.disposables.push(im);
    });
    cabinInst.name = 'CVR_Static_Buses_Instanced';
  }

  private buildCentral12MSpineAvenue(): void {
    // Streetlights (Streetlight_Single.glb) lining the 12M Spine Avenue (InstancedMesh)
    const streetlightZ = [-145, -115, -85, -55, -25, 5, 35, 65, 95];
    this.gltfLoader.load(
      '/models/Streetlight_Single.glb',
      (gltf) => {
        gltf.scene.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(gltf.scene);
        const rawH = box.max.y - box.min.y || 1.0;
        const targetH = 6.5; // Normalized 6.5m metric pole height
        const scaleFactor = targetH / rawH;

        const lampEmissiveMat = new THREE.MeshStandardMaterial({
          color: 0xe2dfd5,
          emissive: 0xffe8a8,
          emissiveIntensity: this.lastNightFactor > 0 ? this.lastNightFactor * 2.0 : 0,
          roughness: 0.25,
        });
        this.lampEmissiveMat = lampEmissiveMat;
        this.disposables.push(lampEmissiveMat);

        const sourceParts: { geo: THREE.BufferGeometry; mat: THREE.Material; localMat: THREE.Matrix4; isBulb: boolean }[] = [];
        gltf.scene.traverse((child) => {
          if (child instanceof THREE.Mesh) {
            const origMat = child.material as THREE.Material;
            const isBulb = Boolean(origMat && (origMat.name === 'Light' || origMat.name === 'Glass'));
            const mat = isBulb ? lampEmissiveMat : origMat;
            sourceParts.push({
              geo: child.geometry,
              mat,
              localMat: child.matrixWorld.clone(),
              isBulb,
            });
          }
        });

        const lampObj = new THREE.Object3D();
        const combinedMat = new THREE.Matrix4();

        sourceParts.forEach((part) => {
          const inst = new THREE.InstancedMesh(part.geo, part.mat, streetlightZ.length);
          inst.castShadow = !part.isBulb;
          inst.receiveShadow = false;
          streetlightZ.forEach((sz, idx) => {
            const side = idx % 2 === 0 ? 1 : -1;
            const sx = 25 + side * 6.8;
            lampObj.position.set(sx, 0, sz);
            lampObj.rotation.set(0, side > 0 ? -Math.PI / 2 : Math.PI / 2, 0);
            lampObj.scale.setScalar(scaleFactor);
            lampObj.updateMatrix();
            combinedMat.multiplyMatrices(lampObj.matrix, part.localMat);
            inst.setMatrixAt(idx, combinedMat);
          });
          inst.instanceMatrix.needsUpdate = true;
          inst.computeBoundingSphere();
          this.group.add(inst);
          this.disposables.push(part.geo, inst);
          if (!part.isBulb) this.disposables.push(part.mat);
        });

        streetlightZ.forEach((sz, idx) => {
          const side = idx % 2 === 0 ? 1 : -1;
          const sx = 25 + side * 6.8;
          this.physics.createStaticCylinder(sx, targetH / 2, sz, targetH, 0.25);
        });
      },
      undefined,
      (err) => {
        console.warn('Fallback streetlights:', err);
      }
    );

    // Overarching Multi-Branch Neem Trees lining the 12M Avenue
    this.build12MSpineTrees();

    // Floating Glowing 3D Waypoint Chevron pointing to Main Building East Portico
    this.buildWaypointChevron(25, 4.2, -68);
  }

  private build12MSpineTrees(): void {
    const upgradeTreeConfigs: { x: number; y?: number; z: number; variant: 1 | 2; scale: number; rotationY: number }[] = [
      // --- Grand Entrance Gate Backdrop Canopy (Lush dense mature trees directly behind lintel beam) ---
      // These tall canopy trees rise up directly behind the gate (z = -170 to -158) to form the signature
      // rich dark-green leafy backdrop framing the 3D lettering and silhouetting the entrance portal
      { x: 25.0, z: -169.5, variant: 1, scale: 1.30, rotationY: 0.80 },
      { x: 25.0, z: -163.0, variant: 2, scale: 1.25, rotationY: 2.50 },
      { x: 17.0, z: -170.0, variant: 2, scale: 1.32, rotationY: 1.40 },
      { x: 17.0, z: -163.5, variant: 1, scale: 1.26, rotationY: 3.80 },
      { x: 17.0, z: -157.0, variant: 2, scale: 1.20, rotationY: 0.90 },
      { x: 12.5, z: -169.5, variant: 1, scale: 1.35, rotationY: 4.10 },
      { x:  8.5, z: -169.0, variant: 2, scale: 1.28, rotationY: 2.20 },
      { x: 33.0, z: -170.0, variant: 1, scale: 1.32, rotationY: 5.20 },
      { x: 33.0, z: -163.5, variant: 2, scale: 1.26, rotationY: 1.90 },
      { x: 33.0, z: -157.0, variant: 1, scale: 1.20, rotationY: 4.30 },
      { x: 38.0, z: -169.5, variant: 2, scale: 1.32, rotationY: 3.10 },

      // Central Landscaped Divider: North Segment 1 (z = -171 to -144, 3 trees)
      { x: 25.0, z: -166.0, variant: 1, scale: 1.06, rotationY: 0.40 },
      { x: 25.0, z: -158.0, variant: 2, scale: 1.08, rotationY: 2.10 },
      { x: 25.0, z: -150.0, variant: 1, scale: 1.05, rotationY: 3.40 },

      // Central Landscaped Divider: North Segment 2 (z = -132 to -115, 2 trees)
      { x: 25.0, z: -128.0, variant: 1, scale: 1.07, rotationY: 4.80 },
      { x: 25.0, z: -120.0, variant: 2, scale: 1.00, rotationY: 1.20 },

      // Round Inner Junction (z = -115 to -105): Mature Shade Tree in Center of Roundabout Island
      { x: 25.0, z: -110.0, variant: 1, scale: 1.15, rotationY: 3.14 },

      // Central Landscaped Divider: Continuing Roads (z = -105 to -40, 10 trees along Main Block & CVR Park)
      { x: 25.0, z: -100.0, variant: 1, scale: 1.06, rotationY: 1.70 },
      { x: 25.0, z:  -94.0, variant: 2, scale: 0.98, rotationY: 3.90 },
      { x: 25.0, z:  -88.0, variant: 1, scale: 1.07, rotationY: 0.30 },
      { x: 25.0, z:  -82.0, variant: 1, scale: 1.05, rotationY: 2.90 },
      { x: 25.0, z:  -76.0, variant: 2, scale: 1.00, rotationY: 5.10 },
      { x: 25.0, z:  -70.0, variant: 1, scale: 1.06, rotationY: 1.80 },
      { x: 25.0, z:  -64.0, variant: 1, scale: 1.07, rotationY: 4.00 },
      { x: 25.0, z:  -58.0, variant: 2, scale: 0.99, rotationY: 0.60 },
      { x: 25.0, z:  -52.0, variant: 1, scale: 1.05, rotationY: 2.80 },
      { x: 25.0, z:  -46.0, variant: 1, scale: 1.04, rotationY: 5.00 },

      // West Flank Roadside Trees: North Entrance Avenue (x = 17.0, z = -154 to -120, 5 trees)
      { x: 17.0, z: -152.0, variant: 1, scale: 1.06, rotationY: 1.10 },
      { x: 17.0, z: -144.0, variant: 1, scale: 1.05, rotationY: 3.30 },
      { x: 17.0, z: -136.0, variant: 2, scale: 0.99, rotationY: 5.50 },
      { x: 17.0, z: -128.0, variant: 1, scale: 1.07, rotationY: 1.80 },
      { x: 17.0, z: -120.0, variant: 1, scale: 1.05, rotationY: 4.00 },

      // West Flank Roadside Trees: Framed inside NE Planter Strip & Crescent Flag Garden
      // (Preserves perched pigeon tree at x=17.4, z=-84.0; keeps pedestrian openings & curbs completely clear)
      { x: 17.8, z: -99.0, variant: 2, scale: 1.18, rotationY: 2.40 },
      { x: 17.4, z: -93.4, variant: 2, scale: 1.22, rotationY: 4.10 },
      { x: 17.4, z: -84.0, variant: 2, scale: 0.99, rotationY: 0.90 },
      { x: 17.3, z: -59.5, variant: 2, scale: 1.22, rotationY: 2.80 },
      { x: 17.3, z: -54.0, variant: 2, scale: 1.18, rotationY: 1.50 },
      { x: 17.4, z: -49.5, variant: 1, scale: 1.14, rotationY: 3.70 },

      // East Flank Roadside Trees: North of Bus Bay Turn (x = 32.6, z = -154, -148, 2 trees)
      { x: 32.6, z: -154.0, variant: 1, scale: 1.06, rotationY: 4.20 },
      { x: 32.6, z: -148.0, variant: 1, scale: 1.04, rotationY: 0.40 },

      // East Flank Roadside Trees: South of Turn to Junction (x = 32.6, z = -128, -120, 2 trees)
      { x: 32.6, z: -128.0, variant: 2, scale: 0.99, rotationY: 2.60 },
      { x: 32.6, z: -120.0, variant: 1, scale: 1.05, rotationY: 4.80 },

      // East Flank Roadside Trees: Along CVR Park perimeter (x = 32.6, z = -100 to -46, 8 trees)
      { x: 32.6, z: -100.0, variant: 1, scale: 1.05, rotationY: 5.40 },
      { x: 32.6, z:  -92.0, variant: 1, scale: 1.06, rotationY: 1.60 },
      { x: 32.6, z:  -84.0, variant: 2, scale: 0.98, rotationY: 3.80 },
      { x: 32.6, z:  -76.0, variant: 1, scale: 1.05, rotationY: 6.00 },
      { x: 32.6, z:  -68.0, variant: 1, scale: 1.07, rotationY: 1.90 },
      { x: 32.6, z:  -60.0, variant: 2, scale: 1.00, rotationY: 0.30 },
      { x: 32.6, z:  -52.0, variant: 1, scale: 1.06, rotationY: 2.50 },
      { x: 32.6, z:  -46.0, variant: 1, scale: 1.04, rotationY: 4.70 },

      // Spacious Library Left & Right Garden Mature Trees (hero circular-seating tree + garden canopy)
      ...getLibraryGardenTreeConfigs(),

      // CSE Block Tree-Lined Pedestrian Walkway (mature realistic trees lining both sides)
      ...getCSEWalkwayTreeConfigs(),
    ];

    // Build procedural and realistic trees
    this.buildRemainingProceduralTrees();
    this.buildRealisticUpgradeTrees(upgradeTreeConfigs);
  }

  /**
   * Shared GPU vertex wind deformation for tree_variant_1/2 InstancedMeshes and matching depth shadows.
   * Uses the exact world-space macro branch offset as EnvironmentalWind.evaluateTreeBranchOffset
   * so perched pigeons stay locked cleanly to animated branches, plus subtle outer leaf flutter.
   */
  private patchRealisticTreeWindShader(shader: THREE.WebGLProgramParametersWithUniforms): void {
    const u = this.wind.uniforms;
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
        float heightFactor = smoothstep(2.2, 6.2, position.y);
        if (heightFactor > 0.0) {
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float radialDist = length(position.xz);
          float radialFactor = smoothstep(0.12, 0.72, radialDist + max(0.0, position.y - 3.8) * 0.25);
          float branchWeight = heightFactor * radialFactor;

          float treePhase = instPos.x * 0.13 + instPos.z * 0.19;
          float gustWave = sin(uGustPhase - dot(instPos.xz, uWindDir) * 0.045);

          float localSwayScalar = (
            0.55 * sin(uWindPhase + treePhase) +
            0.30 * cos(uWindPhase * 0.71 - treePhase * 1.37) +
            0.55 * (0.5 + 0.5 * gustWave)
          ) * uWindStrength * uWindEnabled;
          float crossScalar = 0.22 * sin(uWindPhase * 1.18 + treePhase * 1.7 + 0.9) * uWindStrength * uWindEnabled;

          float amp = 0.095 * branchWeight;
          vec2 perpDir = vec2(-uWindDir.y, uWindDir.x);
          vec2 branchXZ = (uWindDir * localSwayScalar + perpDir * crossScalar) * amp;

          // Fine leaf-cluster flutter along outer foliage (roots and trunks remain stationary)
          float leafWeight = smoothstep(0.55, 1.85, radialDist) * smoothstep(3.4, 5.6, position.y) * uWindEnabled;
          float leafSeed = position.x * 2.3 + position.y * 1.9 + position.z * 2.7 + treePhase;
          float leafF1 = sin(uLeafPhase + leafSeed);
          float leafF2 = cos(uLeafPhase * 1.29 + leafSeed * 1.43);
          float leafAmp = 0.018 * (0.45 + 0.55 * uWindStrength) * leafWeight;
          vec2 totalWorldXZ = branchXZ + (uWindDir * leafF1 + perpDir * leafF2) * leafAmp;

          vec2 col0XZ = vec2(instanceMatrix[0].x, instanceMatrix[0].z);
          vec2 col2XZ = vec2(instanceMatrix[2].x, instanceMatrix[2].z);
          float scaleSq = max(dot(col0XZ, col0XZ), 0.0001);
          float instScale = max(length(instanceMatrix[1].xyz), 0.001);
          float branchY = (-0.28 * dot(branchXZ, branchXZ)) / max(instScale * 2.0, 1.0);

          transformed.x += dot(totalWorldXZ, col0XZ) / scaleSq;
          transformed.z += dot(totalWorldXZ, col2XZ) / scaleSq;
          transformed.y += branchY / instScale;
        }
      }
      #endif
      `
    );
  }

  /**
   * Shared GPU vertex wind shader for instanced crowns and root-anchored shrubs/flower foliage.
   */
  private patchSimpleVegetationWindShader(
    shader: THREE.WebGLProgramParametersWithUniforms,
    minLocalY: number,
    maxLocalY: number,
    ampScale: number
  ): void {
    const u = this.wind.uniforms;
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
        float wFactor = smoothstep(${minLocalY.toFixed(3)}, ${maxLocalY.toFixed(3)}, position.y);
        if (wFactor > 0.0) {
          vec3 instPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
          float phase = instPos.x * 0.21 + instPos.z * 0.27;
          float gust = sin(uGustPhase - dot(instPos.xz, uWindDir) * 0.05);
          float primary = (0.55 * sin(uWindPhase * 1.15 + phase) + 0.45 * (0.5 + 0.5 * gust)) * uWindStrength;
          float flutter = 0.28 * sin(uLeafPhase + phase + position.x * 3.1 + position.z * 2.7);
          vec2 perp = vec2(-uWindDir.y, uWindDir.x);
          vec2 worldXZ = (uWindDir * (primary + flutter) + perp * (0.25 * cos(uWindPhase + phase))) * (${ampScale.toFixed(4)} * wFactor * uWindEnabled);
          float instScale = max(length(instanceMatrix[1].xyz), 0.001);
          transformed.x += worldXZ.x / instScale;
          transformed.z += worldXZ.y / instScale;
        }
      }
      #endif
      `
    );
  }

  /**
   * Controlled in-game integration of Sketchfab low-poly tree variants (00amza).
   * Renders with alpha-cutout masking and two-sided foliage using InstancedMesh for maximum efficiency.
   * Features GPU wind movement with shared uniforms and stationary trunks/roots.
   */
  private buildRealisticUpgradeTrees(
    configs: { x: number; y?: number; z: number; variant: 1 | 2; scale: number; rotationY: number }[]
  ): void {
    const v1Configs = configs.filter((c) => c.variant === 1);
    const v2Configs = configs.filter((c) => c.variant === 2);

    // Static physics cylinder colliders for all tree trunks
    configs.forEach((cfg) => {
      this.physics.createStaticCylinder(cfg.x, (cfg.y ?? 0) + 1.6 * cfg.scale, cfg.z, 3.2 * cfg.scale, 0.25 * cfg.scale);
    });

    const setupVariant = (url: string, variantConfigs: typeof configs, variantId: number) => {
      this.gltfLoader.load(
        url,
        (gltf) => {
          let mesh: THREE.Mesh | undefined;
          gltf.scene.traverse((child) => {
            if ((child as THREE.Mesh).isMesh && !mesh) {
              mesh = child as THREE.Mesh;
            }
          });

          if (!mesh) {
            console.warn(`No mesh found in tree asset: ${url}`);
            return;
          }

          const geometry = mesh.geometry.clone();
          const originalMat = mesh.material as THREE.MeshStandardMaterial;
          const material = originalMat.clone();

          material.transparent = false;
          material.alphaTest = 0.5;
          material.depthWrite = true;
          material.alphaToCoverage = true;
          material.side = THREE.DoubleSide;
          material.roughness = 0.78;
          material.metalness = 0.0;
          material.envMapIntensity = 0.55;

          material.customProgramCacheKey = () => `treeWindMat_u13_v${variantId}`;
          material.onBeforeCompile = (shader) => {
            this.patchRealisticTreeWindShader(shader);
          };
          material.needsUpdate = true;

          const instancedMesh = new THREE.InstancedMesh(geometry, material, variantConfigs.length);
          instancedMesh.castShadow = true;
          instancedMesh.receiveShadow = false;

          const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
          depthMat.map = material.map;
          depthMat.alphaTest = 0.5;
          depthMat.customProgramCacheKey = () => `treeWindDepth_u13_v${variantId}`;
          depthMat.onBeforeCompile = (shader) => {
            this.patchRealisticTreeWindShader(shader);
          };
          instancedMesh.customDepthMaterial = depthMat;

          const dummy = new THREE.Object3D();
          variantConfigs.forEach((cfg, idx) => {
            dummy.position.set(cfg.x, cfg.y ?? 0, cfg.z);
            dummy.scale.set(cfg.scale, cfg.scale, cfg.scale);
            dummy.rotation.set(0, cfg.rotationY, 0);
            dummy.updateMatrix();
            instancedMesh.setMatrixAt(idx, dummy.matrix);
          });

          instancedMesh.instanceMatrix.needsUpdate = true;
          instancedMesh.computeBoundingSphere();
          this.group.add(instancedMesh);
          this.disposables.push(geometry, material, depthMat, instancedMesh);
        },
        undefined,
        (err) => {
          console.warn(`Failed to load realistic tree model ${url}:`, err);
        }
      );
    };

    setupVariant('/models/trees/tree_variant_1.glb', v1Configs, 1);
    setupVariant('/models/trees/tree_variant_2.glb', v2Configs, 2);
  }

  private buildRemainingProceduralTrees(): void {
    const treePositions: { x: number; z: number; tiltX: number; scale: number }[] = [];
    for (let z = -32; z <= 100; z += 12) {
      // Skip West roadside slots at z=-32 & z=-20 so the Library gardens use natural realistic trees only,
      // and skip East roadside slots z <= -16 at x=32.5 so the CSE walkway entrance & facade remain unobstructed.
      if (z > -10) {
        treePositions.push({ x: 17.5, z, tiltX: 0.1, scale: 1.05 + Math.random() * 0.2 });
      }
      if (z > -16) {
        treePositions.push({ x: 32.5, z, tiltX: -0.1, scale: 1.05 + Math.random() * 0.2 });
      }
    }

    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.35, 3.8, 6);
    this.disposables.push(trunkGeo);
    const foliageGeo = new THREE.DodecahedronGeometry(2.2, 1);
    this.disposables.push(foliageGeo);

    const canopyMat = this.materials.treeFoliage1.clone();
    canopyMat.customProgramCacheKey = () => 'procCanopyWind_u13';
    canopyMat.onBeforeCompile = (shader) => {
      this.patchSimpleVegetationWindShader(shader, -2.0, 2.2, 0.068);
    };
    const canopyDepthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
    canopyDepthMat.customProgramCacheKey = () => 'procCanopyDepthWind_u13';
    canopyDepthMat.onBeforeCompile = (shader) => {
      this.patchSimpleVegetationWindShader(shader, -2.0, 2.2, 0.068);
    };
    this.disposables.push(canopyMat, canopyDepthMat);

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, this.materials.treeTrunk, treePositions.length);
    const foliageMesh = new THREE.InstancedMesh(foliageGeo, canopyMat, treePositions.length);
    foliageMesh.customDepthMaterial = canopyDepthMat;
    trunkMesh.castShadow = false;
    foliageMesh.castShadow = true;

    const dummy = new THREE.Object3D();
    treePositions.forEach((tp, i) => {
      dummy.position.set(tp.x, 1.9 * tp.scale, tp.z);
      dummy.scale.set(tp.scale, tp.scale, tp.scale);
      dummy.rotation.set(tp.tiltX, 0, 0);
      dummy.updateMatrix();
      trunkMesh.setMatrixAt(i, dummy.matrix);

      dummy.position.set(tp.x, (3.8 + 1.2) * tp.scale, tp.z);
      dummy.updateMatrix();
      foliageMesh.setMatrixAt(i, dummy.matrix);

      this.physics.createStaticCylinder(tp.x, 1.9 * tp.scale, tp.z, 3.8 * tp.scale, 0.3 * tp.scale);
    });

    trunkMesh.instanceMatrix.needsUpdate = true;
    foliageMesh.instanceMatrix.needsUpdate = true;
    trunkMesh.computeBoundingSphere();
    foliageMesh.computeBoundingSphere();
    this.group.add(trunkMesh, foliageMesh);
    this.disposables.push(trunkMesh, foliageMesh);
  }

  private buildInstancedShrubsAndFlowers(): void {
    if (this.instancedShrubs.length === 0) return;

    const specs: { key: 'shrub' | 'yellow' | 'lime'; baseMat: THREE.MeshStandardMaterial; detail: number }[] = [
      { key: 'shrub', baseMat: this.materials.hedgeGreen, detail: 1 },
      { key: 'yellow', baseMat: this.materials.flowerYellow, detail: 0 },
      { key: 'lime', baseMat: this.materials.flowerLime, detail: 0 },
    ];

    const dummy = new THREE.Object3D();
    for (const spec of specs) {
      const items = this.instancedShrubs.filter((s) => s.matType === spec.key);
      if (items.length === 0) continue;

      const geo = new THREE.DodecahedronGeometry(0.38, spec.detail);
      const mat = spec.baseMat.clone();
      mat.customProgramCacheKey = () => `shrubWind_u13_${spec.key}`;
      mat.onBeforeCompile = (shader) => {
        this.patchSimpleVegetationWindShader(shader, -0.30, 0.38, 0.026);
      };

      const inst = new THREE.InstancedMesh(geo, mat, items.length);
      inst.castShadow = false;
      inst.receiveShadow = true;

      items.forEach((item, idx) => {
        dummy.position.set(item.x, item.y, item.z);
        dummy.rotation.set(0, (idx * 1.13) % (Math.PI * 2), 0);
        dummy.scale.setScalar(item.scale);
        dummy.updateMatrix();
        inst.setMatrixAt(idx, dummy.matrix);
      });

      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      this.group.add(inst);
      this.disposables.push(geo, mat, inst);
    }
  }

  private buildWaypointChevron(x: number, y: number, z: number): void {
    const group = new THREE.Group();
    group.position.set(x, y, z);

    const diamondGeo = new THREE.OctahedronGeometry(0.85, 0);
    this.disposables.push(diamondGeo);
    const chevronMesh = new THREE.Mesh(diamondGeo, this.materials.waypointChevron);
    chevronMesh.scale.set(0.7, 1.2, 0.7);
    group.add(chevronMesh);

    const ringGeo = new THREE.TorusGeometry(1.2, 0.05, 8, 24);
    this.disposables.push(ringGeo);
    const ringMesh = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: 0xfbbf24 }));
    ringMesh.rotation.x = Math.PI / 2;
    group.add(ringMesh);

    this.waypointChevron = chevronMesh;
    this.group.add(group);
  }

  // --- 5. Landscape Garden & High-Tension Transmission Tower (x = 34 to 124, z = -130 to -45) ---

  private buildLandscapeGardenAndHTTower(): void {
    // CVR PARK (Botanical Park & Landscaped Garden)
    // Located on LEFT (East: x in [34.0, 125.0], z in [-104.0, -40.0], area 91m x 64m)
    // Directly opposite Main Block (x in [-29.0, 18.0], z in [-103.0, -47.0]) across continuing parallel roads
    const lawnGeo = new THREE.PlaneGeometry(91.0, 64.0);
    this.disposables.push(lawnGeo);
    const lawnMesh = new THREE.Mesh(lawnGeo, this.materials.grassLawn);
    lawnMesh.rotation.x = -Math.PI / 2;
    lawnMesh.position.set(79.5, 0.018, -72.0);
    lawnMesh.receiveShadow = true;
    this.group.add(lawnMesh);

    // Park Perimeter Trimmed Hedges
    const hedges = [
      { x: 79.5, z: -103.0, w: 91.0, d: 2.0 },
      { x: 79.5, z: -41.0,  w: 91.0, d: 2.0 },
      { x: 35.0, z: -72.0,  w: 2.0,  d: 62.0 },
      { x: 124.0, z: -72.0, w: 2.0,  d: 62.0 },
    ];
    hedges.forEach((h) => {
      this.addBox(h.x, 0.5, h.z, h.w, 1.0, h.d, this.materials.hedgeGreen);
    });

    // Paved Walking Pathways inside CVR Park
    this.createRoad(79.5, -72.0, 3.5, 87.0, Math.PI / 2, this.materials.avenueConcrete, false);
    this.createRoad(79.5, -72.0, 3.5, 58.0, 0, this.materials.avenueConcrete, false);

    // Natural Flower Planters & Shrub Clusters
    const shrubOffsets = [
      { dx: -18, dz: -14 }, { dx: 18, dz: -14 }, { dx: 0, dz: 0 },
      { dx: -18, dz: 14 },  { dx: 18, dz: 14 },  { dx: -10, dz: -5 }, { dx: 10, dz: 5 }
    ];
    shrubOffsets.forEach((off) => {
      this.instancedShrubs.push({
        x: 79.5 + off.dx,
        y: 0.45,
        z: -72.0 + off.dz,
        scale: 0.85 / 0.38,
        matType: 'shrub',
      });
    });

    // CVR Park Entrance Signboard facing the continuing parallel roads (x = 35.0, z = -75.0)
    const parkSignTex = this.createDirectionalSignTexture('CVR PARK', 'BOTANICAL GARDEN', '★');
    const parkSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(3.6, 1.0),
      this.createCampusSignMaterial(parkSignTex, false, 0.22)
    );
    parkSignMesh.position.set(34.8, 1.8, -75.0);
    parkSignMesh.rotation.y = -Math.PI / 2; // Face West toward avenue & Main Block
    this.group.add(parkSignMesh);
  }

  private buildLatticeTransmissionTower(x: number, z: number): void {
    const towerH = 36;
    const baseW = 8.5;
    const topW = 2.4;
    const mat = this.materials.steelTower;

    const corners = [
      { sx: -1, sz: -1 },
      { sx: 1, sz: -1 },
      { sx: -1, sz: 1 },
      { sx: 1, sz: 1 },
    ];

    corners.forEach((c) => {
      const legGeo = new THREE.CylinderGeometry(0.12, 0.22, towerH, 8);
      const angleX = -c.sz * Math.atan2((baseW - topW) / 2, towerH);
      const angleZ = c.sx * Math.atan2((baseW - topW) / 2, towerH);
      this.batchObj.position.set(x + (c.sx * (baseW + topW)) / 4, towerH / 2, z + (c.sz * (baseW + topW)) / 4);
      this.batchObj.rotation.set(angleX, 0, angleZ);
      this.batchObj.scale.set(1, 1, 1);
      this.batchObj.updateMatrix();
      this.enqueueStaticGeometry(legGeo, mat, true, true, this.batchObj.matrix);
    });

    // Horizontal bracing tiers
    const tiers = [7, 14, 21, 28, 33];
    tiers.forEach((ty) => {
      const curW = baseW - (ty / towerH) * (baseW - topW);
      this.addBox(x, ty, z - curW / 2, curW, 0.2, 0.2, mat, 0, false);
      this.addBox(x, ty, z + curW / 2, curW, 0.2, 0.2, mat, 0, false);
      this.addBox(x - curW / 2, ty, z, 0.2, 0.2, curW, mat, 0, false);
      this.addBox(x + curW / 2, ty, z, 0.2, 0.2, curW, mat, 0, false);
    });

    // Cross-arms for high-tension cables
    this.addBox(x, 27, z, 17.0, 0.45, 1.2, mat, 0, false);
    this.addBox(x, 32, z, 13.5, 0.45, 1.2, mat, 0, false);

    // Static physics collider at tower base
    this.physics.createStaticBox(x, towerH / 2, z, baseW, towerH, baseW);
  }

  // --- 6. Main Building (x = -12, z = -75, G+4 Walkable Architecture & Option A East Portico) ---

  private buildMainBuildingWithWalkablePortico(): void {
    const { interiorGroup } = buildWalkableMainBlock({
      physics: this.physics,
      group: this.group,
      materials: this.materials,
      enqueueStatic: (geo, mat, castShadow, receiveShadow, matrix) =>
        this.enqueueStaticGeometry(geo, mat, castShadow, receiveShadow, matrix),
      mainBlockSignTex: this.mainBlockSignTex,
      roofSignTex: this.roofSignTex,
      createSignMaterial: (tex, transparent, emissiveScale) =>
        this.createCampusSignMaterial(tex, transparent, emissiveScale),
      signEmissiveMats: this.signEmissiveMats,
      dynamicNightLights: this.dynamicNightLights,
      disposables: this.disposables,
    });
    this.mainBlockInteriorGroup = interiorGroup;

    // Authentic curved concrete approach, interlocking pavers, curved garden, flag-hoisting platform & palms
    buildMainBlockAuthenticFrontage({
      physics: this.physics,
      wind: this.wind,
      group: this.group,
      materials: this.materials,
      enqueueStatic: (geo, mat, castShadow, receiveShadow, matrix) =>
        this.enqueueStaticGeometry(geo, mat, castShadow, receiveShadow, matrix),
      patchVegetationWindShader: (shader, minY, maxY, ampScale) =>
        this.patchSimpleVegetationWindShader(shader, minY, maxY, ampScale),
      disposables: this.disposables,
    });
  }

  // --- 7. West Academic Blocks: PG Block & First Year Block ---

  private buildWestAcademicBlocks(): void {
    // A. PG Block (x = -65, z = -75, footprint 42m x 56m)
    // 4-Story Academic Block directly West of Main Building across 12m road (x = -38)
    this.addBox(-65, 8.0, -75, 42, 16.0, 56, this.materials.academicWall);
    this.addBox(-65, 16.4, -75, 43, 0.8, 57, this.materials.academicCornice);

    // PG Block Blue Signboard on East Facade facing the 12m Divider Road
    const pgSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(10.0, 1.3),
      this.createCampusSignMaterial(this.pgBlockSignTex, false, 0.24)
    );
    pgSignMesh.rotation.y = Math.PI / 2; // Face East
    pgSignMesh.position.set(-43.8, 12.0, -75);
    this.group.add(pgSignMesh);

    // Windows bands on PG Block
    for (let f = 1; f <= 3; f++) {
      this.addBox(-43.85, f * 4.0, -75, 0.1, 1.6, 44.0, this.materials.windowGlass, 0, false);
    }

    // B. First Year Block (Relocated -14.0m West to x = -79 [-100..-58], z = -10, footprint 42m x 46m)
    // 4-Story Freshman Engineering Academic Complex West of relocated Divider Road (x = -52)
    this.addBox(-79, 8.0, -10, 42, 16.0, 46, this.materials.academicWall);
    this.addBox(-79, 16.4, -10, 43, 0.8, 47, this.materials.academicCornice);

    // First Year Block Blue Signboard
    const fySignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(11.0, 1.3),
      this.createCampusSignMaterial(this.firstYearSignTex, false, 0.24)
    );
    fySignMesh.rotation.y = Math.PI / 2;
    fySignMesh.position.set(-57.8, 12.0, -10);
    this.group.add(fySignMesh);

    for (let f = 1; f <= 3; f++) {
      this.addBox(-57.85, f * 4.0, -10, 0.1, 1.6, 36.0, this.materials.windowGlass, 0, false);
    }
  }

  // --- 8. Central Library & Student Service Block ---

  private buildSouthAcademicAndStudentService(): void {
    // A. Authentic Walkable G+2 Central Library (Relocated -12.0m to x = -43.8..-3.0, z = -33.4..-12.0)
    const { interiorGroup } = buildWalkableCentralLibrary({
      physics: this.physics,
      group: this.group,
      materials: this.materials,
      enqueueStatic: (geo, mat, castShadow, receiveShadow, matrix) =>
        this.enqueueStaticGeometry(geo, mat, castShadow, receiveShadow, matrix),
      mainBlockSignTex: this.librarySignTex,
      roofSignTex: this.roofSignTex,
      createSignMaterial: (tex, transparent, emissiveScale) =>
        this.createCampusSignMaterial(tex, transparent, emissiveScale),
      signEmissiveMats: this.signEmissiveMats,
      dynamicNightLights: this.dynamicNightLights,
      disposables: this.disposables,
    });
    this.libraryInteriorGroup = interiorGroup;

    // Spacious Library Entrance Garden, Central Paved Passage, Right Exit & Circular Tree Seating
    buildLibraryExpandedFrontage({
      physics: this.physics,
      wind: this.wind,
      group: this.group,
      enqueueStatic: (geo, mat, castShadow, receiveShadow, matrix) =>
        this.enqueueStaticGeometry(geo, mat, castShadow, receiveShadow, matrix),
      patchVegetationWindShader: (shader, minY, maxY, ampScale) =>
        this.patchSimpleVegetationWindShader(shader, minY, maxY, ampScale),
      disposables: this.disposables,
    });

    // B. Student Service Block (x = -8, z = 7, footprint 36m x 20m)
    // 2-Story Block South of Library across 6m road (z = -8)
    this.addBox(-8, 4.5, 7, 36, 9.0, 20, this.materials.mainBlockBeige);
    this.addBox(-8, 9.3, 7, 37, 0.6, 21, this.materials.academicCornice);
  }

  // --- 9. CSE Building & AC Sheet Workshop Sheds ---

  private buildCSEBuildingAndWorkshops(): void {
    // A. CSE Building (Relocated +8.0m South to z = -24..-6, footprint 84m x 18m)
    // Opens a 9.5m corridor on its North (-Z) side for the Tree-Lined Walkway & Middle Entrance (E)
    const L = CSE_PHASE_A_LAYOUT;
    const cseZ = L.cseCenterZ; // -15.0
    const doorMinX = L.midEntranceX - L.midEntranceHalfW; // 74.0
    const doorMaxX = L.midEntranceX + L.midEntranceHalfW; // 78.0
    const vestMinX = doorMinX - 1.0; // 73.0
    const vestMaxX = doorMaxX + 1.0; // 79.0
    const vestBackZ = L.cseMinZ + 5.5; // -18.5

    // Upper 3 stories (y = 3.5..16.0m) preserved intact
    this.addBox(L.cseCenterX, 9.75, cseZ, 84, 12.5, 18, this.materials.academicWall);
    this.addBox(L.cseCenterX, 16.4, cseZ, 85, 0.8, 19, this.materials.academicCornice);

    // Ground floor split cleanly around accessible 6.0m x 5.5m Middle Entrance Vestibule
    this.addBox((L.cseMinX + vestMinX) * 0.5, 1.75, cseZ, vestMinX - L.cseMinX, 3.5, 18, this.materials.academicWall);
    this.addBox((vestMaxX + L.cseMaxX) * 0.5, 1.75, cseZ, L.cseMaxX - vestMaxX, 3.5, 18, this.materials.academicWall);
    this.addBox(L.midEntranceX, 1.75, (vestBackZ + L.cseMaxZ) * 0.5, vestMaxX - vestMinX, 3.5, L.cseMaxZ - vestBackZ, this.materials.academicWall);

    // Accessible Middle Entrance (E) doorway piers, overhead lintel, vestibule floor & framed portal
    this.addBox(L.midEntranceX, 0.025, (L.cseMinZ + vestBackZ) * 0.5, vestMaxX - vestMinX, 0.05, vestBackZ - L.cseMinZ, this.materials.avenueConcrete);
    this.addBox(vestMinX + 0.5, 1.75, L.cseMinZ + 0.25, 1.0, 3.5, 0.5, this.materials.academicWall);
    this.addBox(doorMaxX + 0.5, 1.75, L.cseMinZ + 0.25, 1.0, 3.5, 0.5, this.materials.academicWall);
    this.addBox(L.midEntranceX, 3.3, L.cseMinZ + 0.25, 4.0, 0.4, 0.5, this.materials.academicWall);
    // Sleek doorway jamb trim & overhead canopy lip marking Middle Entrance (E)
    this.addBox(doorMinX + 0.06, 1.55, L.cseMinZ - 0.04, 0.12, 3.1, 0.22, this.materials.ironGateBlack);
    this.addBox(doorMaxX - 0.06, 1.55, L.cseMinZ - 0.04, 0.12, 3.1, 0.22, this.materials.ironGateBlack);
    this.addBox(L.midEntranceX, 3.18, L.cseMinZ - 0.45, 4.8, 0.18, 1.1, this.materials.academicCornice);

    // CSE BLOCK Signboard on West Facade facing the 12M Spine Avenue
    const cseSignMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(9.0, 1.3),
      this.createCampusSignMaterial(this.cseSignTex, false, 0.24)
    );
    cseSignMesh.rotation.y = -Math.PI / 2; // Face West
    cseSignMesh.position.set(33.9, 12.0, cseZ);
    this.group.add(cseSignMesh);

    // Continuous glass computer lab ribbon windows (North ground floor clears Middle Entrance x=74..78)
    for (let f = 1; f <= 3; f++) {
      this.addBox(L.cseCenterX, f * 4.0, L.cseMaxZ + 0.1, 74.0, 1.6, 0.1, this.materials.windowGlass, 0, false);
      if (f === 1) {
        this.addBox(53.5, f * 4.0, L.cseMinZ - 0.1, 35.0, 1.6, 0.1, this.materials.windowGlass, 0, false);
        this.addBox(98.5, f * 4.0, L.cseMinZ - 0.1, 35.0, 1.6, 0.1, this.materials.windowGlass, 0, false);
      } else {
        this.addBox(L.cseCenterX, f * 4.0, L.cseMinZ - 0.1, 74.0, 1.6, 0.1, this.materials.windowGlass, 0, false);
      }
    }

    // Solar panels on CSE roof
    this.addBox(L.cseCenterX, 16.9, cseZ, 76.0, 0.1, 14.0, this.materials.solarPanel, 0, false);

    // Tree-Lined Walkway, Middle Entrance Cross-Spur, 21-Step Cellar Staircase & Two Same-Column Rooms
    buildCSEWalkwayAndCellar({
      physics: this.physics,
      wind: this.wind,
      group: this.group,
      grassMaterial: this.materials.grass,
      enqueueStatic: (geo, mat, castShadow, receiveShadow, matrix) =>
        this.enqueueStaticGeometry(geo, mat, castShadow, receiveShadow, matrix),
      patchVegetationWindShader: (shader, minY, maxY, ampScale) =>
        this.patchSimpleVegetationWindShader(shader, minY, maxY, ampScale),
      dynamicNightLights: this.dynamicNightLights,
      proximityNightLights: this.cseProximityLights,
      signEmissiveMats: this.signEmissiveMats,
      disposables: this.disposables,
    });

    // B. AC Sheet Workshop Buildings 1, 2, and 3 (Relocated cleanly clear of CSE Block & Cross-Roads #8/#9)
    const sheds = [
      { x: 82, z: 10, w: 60, d: 14, label: 'AC Sheet Building-1' },
      { x: 64, z: 34, w: 56, d: 14, label: 'AC Sheet Building-2' },
      { x: 118, z: 34, w: 48, d: 16, label: 'AC Sheet Building-3' },
    ];
    sheds.forEach((s) => {
      // Lower brick walls
      this.addBox(s.x, 2.5, s.z, s.w, 5.0, s.d, this.materials.maroonWall);
      // Pitched terracotta red corrugated roof
      this.addBox(s.x, 5.8, s.z, s.w + 1.5, 1.6, s.d + 1.2, this.materials.shedRoofRed);
    });
  }

  // --- 10. Cricket Stadium Oval & Sports Courts ---

  private buildCricketGroundAndSportsCourts(): void {
    // A. Cricket Stadium Oval (Shifted +6m South to x = 82, z = 78, 84m x 64m)
    // Full green turf cricket stadium oval in the South-East quadrant
    const ovalGeo = new THREE.CylinderGeometry(42, 42, 0.15, 32);
    ovalGeo.scale(1.0, 1.0, 0.76);
    this.disposables.push(ovalGeo);
    const turfMesh = new THREE.Mesh(ovalGeo, this.materials.cricketTurf);
    turfMesh.position.set(82, 0.08, 78);
    turfMesh.receiveShadow = true;
    this.group.add(turfMesh);

    // Central Clay Cricket Pitch (22 yards = 20.1m x 3.05m)
    this.addBox(82, 0.17, 78, 3.2, 0.04, 20.1, this.materials.cricketPitch, 0, false);

    // White Boundary Rope Line
    const ropeGeo = new THREE.TorusGeometry(38, 0.15, 8, 32);
    ropeGeo.scale(1.0, 0.76, 1.0);
    this.disposables.push(ropeGeo);
    const ropeMesh = new THREE.Mesh(ropeGeo, this.materials.roadMarking);
    ropeMesh.rotation.x = Math.PI / 2;
    ropeMesh.position.set(82, 0.18, 78);
    this.group.add(ropeMesh);

    // Spectator Pavilion at South end of Cricket ground (z = 104, clear North of South Canal)
    this.addBox(82, 2.5, 104, 44, 5.0, 8.0, this.materials.academicWall);
    this.addBox(82, 5.3, 104, 46, 0.6, 9.0, this.materials.academicCornice);

    // B. Sports Courts & Exam Hall
    // Basketball Court (x = -2, z = 36)
    this.addBox(-2, 0.1, 36, 28, 0.1, 15, this.materials.courtRed, 0, false);
    // Volleyball Court (x = 2, z = 68)
    this.addBox(2, 0.1, 68, 18, 0.1, 9, this.materials.courtGreen, 0, false);

    // Exam Hall & Workshop-1 (x = -24, z = 68, footprint 32m x 20m)
    this.addBox(-24, 4.5, 68, 32, 9.0, 20, this.materials.academicWall);

    // Utilities: Relocated Transformer & Generator Room (-14m -> x = -70, z = 48) & STP (-25m -> x = -127, z = -5)
    this.addBox(-70, 2.0, 48, 14, 4.0, 10, this.materials.academicWall);
    this.addBox(-127, 1.5, -5, 12, 3.0, 12, this.materials.concrete);
  }

  // --- 11. Boy's Hostel & West Campus ---

  private buildBoysHostelAndWestCampus(): void {
    // Boy's Hostel (x = -155, z = 115, footprint 48m x 32m, 4-story)
    this.addBox(-155, 8.0, 115, 48, 16.0, 32, this.materials.academicWall);
    this.addBox(-155, 16.4, 115, 49, 0.8, 33, this.materials.academicCornice);

    // Store Room (x = -132, z = 78, footprint 24m x 14m)
    this.addBox(-132, 3.0, 78, 24, 6.0, 14, this.materials.maroonWall);
  }

  // --- 12. Racha Kalwa (Rain Water Canal) & Perimeter Boundary ---

  private buildRachaKalwaCanalAndPerimeter(): void {
    // Stylized Rain Water Canal curving along East (x = 152) and South (z = 115) boundary
    // East Canal Section (x = 152, z = -140 to 115, width 6m)
    const eastCanalGeo = new THREE.PlaneGeometry(6, 255);
    this.disposables.push(eastCanalGeo);
    const eastCanal = new THREE.Mesh(eastCanalGeo, this.materials.waterCanal);
    eastCanal.rotation.x = -Math.PI / 2;
    eastCanal.position.set(152, 0.012, -12.5);
    this.group.add(eastCanal);
    // Sloped stone embankments along East canal
    this.addBox(148.8, 0.25, -12.5, 0.6, 0.5, 255, this.materials.planterStone);
    this.addBox(155.2, 0.25, -12.5, 0.6, 0.5, 255, this.materials.planterStone);

    // South Canal Section (z = 115, x = -80 to 152, width 6m)
    const southCanalGeo = new THREE.PlaneGeometry(232, 6);
    this.disposables.push(southCanalGeo);
    const southCanal = new THREE.Mesh(southCanalGeo, this.materials.waterCanal);
    southCanal.rotation.x = -Math.PI / 2;
    southCanal.position.set(36, 0.012, 115);
    this.group.add(southCanal);

    // Campus Perimeter Boundary Walls (Height 2.4m, thickness 0.45m along z = -172.0)
    // North Boundary Wall:
    this.addBox(-98.75, 1.2, -172.0, 182.5, 2.4, 0.45, this.materials.boundaryWall); // West of bus exit (x = -190.0 to -7.5)
    this.addBox(96.65, 1.2, -172.0, 126.7, 2.4, 0.45, this.materials.boundaryWall);  // East of main gate (x = 33.3 to 160.0)

    // East Boundary Wall (x = 160, z = -172 to 125, length 297m, center z = -23.5)
    this.addBox(160, 1.2, -23.5, 0.45, 2.4, 297, this.materials.boundaryWall);

    // South Boundary Wall (z = 125, x = -190 to 160, length 350m)
    this.addBox(-15, 1.2, 125, 350, 2.4, 0.45, this.materials.boundaryWall);

    // West Boundary Wall (x = -190, z = -172 to 125, length 297m, center z = -23.5)
    this.addBox(-190, 1.2, -23.5, 0.45, 2.4, 297, this.materials.boundaryWall);
  }

  // --- Dynamic Zone Detection (Matching True CAD 14 Zones) ---

  public detectZone(pos: { x: number; y: number; z: number }): { zone: CampusZone; description: string } {
    const x = pos.x;
    const z = pos.z;

    // 1. North Main Gate & Bus Bay
    if (z < -145) {
      return {
        zone: 'Main Entrance Gate & Bus Bay',
        description: 'Iconic Portal, Sandstone Emblem Monument, Wrought-Iron Gates & North Bus Bay',
      };
    }

    // 2. Landscape Garden & HT Tower (x: 34 to 130, z: -138 to -42)
    if (x >= 34 && x <= 130 && z >= -138 && z <= -42) {
      return {
        zone: 'Landscape Garden & HT Tower',
        description: 'Lush Garden Park, Trimmed Hedges, Pathways & 36m Steel Lattice HT Tower',
      };
    }

    // 3. CSE Building, Tree-Lined Walkway & Cellar (x: 34 to 145, z: -42 to -5)
    if (x >= 34 && x <= 145 && z > -42 && z <= -5) {
      return {
        zone: 'Computer Science Block (CSE)',
        description: 'Tree-Lined Walkway, Middle Entrance, Descending Cellar & 4-Story CSE Block',
      };
    }

    // 4. AC Sheet Workshop Sheds (x: 34 to 145, z: -5 to 45)
    if (x >= 34 && x <= 145 && z > -5 && z <= 45) {
      return {
        zone: 'AC Sheet Workshop Sheds',
        description: 'Pitched Terracotta-Red Workshop Sheds (Buildings 1, 2, and 3)',
      };
    }

    // 5. Cricket Stadium & Pavilion (x: 34, z > 45)
    if (x >= 34 && z > 45) {
      return {
        zone: 'Cricket Stadium & Pavilion',
        description: 'Athletic Turf Oval, Central Pitch & Stepped Spectator Pavilion',
      };
    }

    // 6. Main Building (East Portico) (x: -36 to 30, z: -105 to -42)
    if (x >= -36 && x <= 30 && z >= -105 && z <= -42) {
      return {
        zone: 'Main Building (East Portico)',
        description: 'East-Facing Overhanging Portico, Dark Granite Pillars & Royal-Blue Sign',
      };
    }

    // 7. PG Block (x < -36, z: -105 to -42)
    if (x < -36 && z >= -105 && z <= -42) {
      return {
        zone: 'PG Block',
        description: '4-Story Postgraduate & Engineering Research Wing West of Main Building',
      };
    }

    // 8. Central Library (x: -45 to 30, z: -42 to -12)
    if (x >= -45 && x <= 30 && z > -42 && z <= -12) {
      return {
        zone: 'Central Library',
        description: '3-Story Central Academic Library South of Main Building',
      };
    }

    // 9. First Year Block (x < -45, z: -42 to 15)
    if (x < -45 && z > -42 && z <= 15) {
      return {
        zone: 'First Year Block',
        description: '4-Story Freshman Engineering Academic Complex',
      };
    }

    // 10. Student Service Block (x: -45 to 30, z: -12 to 20)
    if (x >= -45 && x <= 30 && z > -12 && z <= 20) {
      return {
        zone: 'Student Service Block',
        description: 'Student Center, Administrative Counters & Amenities Block',
      };
    }

    // 11. Sports Courts & Exam Hall (x: -60 to 30, z > 20)
    if (x >= -60 && x <= 30 && z > 20) {
      return {
        zone: 'Sports Courts & Exam Hall',
        description: 'Basketball & Volleyball Courts, Exam Hall & Utilities',
      };
    }

    // 12. Boy's Hostel & West Campus (x < -60, z > 15)
    if (x < -60 && z > 15) {
      return {
        zone: 'Boy\'s Hostel & West Campus',
        description: 'Multi-Story Residential Hostel Block & South-West Grounds',
      };
    }

    // 13. Racha Kalwa Perimeter Canal (Perimeter edges)
    if (x >= 145 || z >= 110) {
      return {
        zone: 'Racha Kalwa Perimeter Canal',
        description: 'Curving Rain Water Canal & Stone Embankments on Campus Perimeter',
      };
    }

    // 14. Central 12M Spine Avenue (Default)
    return {
      zone: 'Central 12M Spine Avenue',
      description: '12m Wide Central Avenue Spine connecting North Gate to Campus Core',
    };
  }

  private createRadialLightPoolTexture(): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext('2d')!;
    const cx = 64;
    const cy = 64;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, 62);
    grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    grad.addColorStop(0.22, 'rgba(255, 255, 255, 0.72)');
    grad.addColorStop(0.50, 'rgba(255, 255, 255, 0.30)');
    grad.addColorStop(0.78, 'rgba(255, 255, 255, 0.08)');
    grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 128, 128);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.disposables.push(tex);
    return tex;
  }

  private buildDynamicCampusNightLighting(): void {
    const poolTex = this.createRadialLightPoolTexture();
    const poolGeo = new THREE.PlaneGeometry(1, 1);
    poolGeo.rotateX(-Math.PI / 2);
    const poolMat = new THREE.MeshBasicMaterial({
      map: poolTex,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.lightPoolMat = poolMat;
    this.disposables.push(poolGeo, poolMat);

    const warmStreetColor = new THREE.Color(0xffe1b8); // ~3100K warm-white streetlamp
    const parkWarmColor = new THREE.Color(0xffdba8);   // ~3000K warm garden bollard
    const neutralBayColor = new THREE.Color(0xe6effc); // ~4500K neutral bus bay fill
    const portalWarmColor = new THREE.Color(0xffe9cc); // ~3200K warm-white architectural

    const pools: { x: number; y: number; z: number; radius: number; color: THREE.Color; strength: number }[] = [
      // Main Entrance Portal, Forecourt, Emblem Monument, Security Cabin & Bus Exit (restrained floor pools to avoid paver blowout)
      { x: 25.0, y: 0.04, z: -172.0, radius: 13.5, color: portalWarmColor, strength: 0.14 },
      { x: 25.0, y: 0.04, z: -178.5, radius: 10.5, color: portalWarmColor, strength: 0.09 },
      { x: 13.1, y: 0.04, z: -176.2, radius: 9.5, color: portalWarmColor, strength: 0.12 },
      { x: 6.2, y: 0.04, z: -173.5, radius: 8.0, color: portalWarmColor, strength: 0.10 },
      { x: -3.75, y: 0.04, z: -172.0, radius: 9.5, color: neutralBayColor, strength: 0.12 },

      // Existing 9 Spine Avenue Streetlights (preserving darker unlit intervals between poles)
      ...[-145, -115, -85, -55, -25, 5, 35, 65, 95].map((sz, idx) => ({
        x: 25 + (idx % 2 === 0 ? 1 : -1) * 4.4,
        y: 0.04,
        z: sz,
        radius: 13.0,
        color: warmStreetColor,
        strength: 0.38,
      })),

      // Junctions, Straight Pedestrian Walkway & Crosswalks
      { x: 25.0, y: 0.04, z: -154.0, radius: 11.0, color: portalWarmColor, strength: 0.30 },
      { x: 8.0, y: 0.17, z: -156.0, radius: 8.0, color: warmStreetColor, strength: 0.26 },
      { x: 8.0, y: 0.17, z: -133.0, radius: 8.0, color: warmStreetColor, strength: 0.26 },
      { x: 8.0, y: 0.17, z: -110.0, radius: 9.0, color: portalWarmColor, strength: 0.30 },
      { x: 25.0, y: 0.04, z: -110.0, radius: 14.5, color: portalWarmColor, strength: 0.34 },
      { x: 25.0, y: 0.04, z: -38.0, radius: 14.0, color: portalWarmColor, strength: 0.32 },
      { x: -38.0, y: 0.04, z: -75.0, radius: 13.0, color: portalWarmColor, strength: 0.30 },
      { x: -38.0, y: 0.04, z: -38.0, radius: 13.0, color: warmStreetColor, strength: 0.28 },
      { x: -52.0, y: 0.04, z: -38.0, radius: 13.0, color: warmStreetColor, strength: 0.28 },

      // Bus Parking Ground (evenly distributed subtle pools across 60 parked buses & center lane)
      { x: 56.0, y: 0.04, z: -157.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 92.0, y: 0.04, z: -157.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 128.0, y: 0.04, z: -157.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 56.0, y: 0.04, z: -124.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 92.0, y: 0.04, z: -124.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 128.0, y: 0.04, z: -124.0, radius: 22.0, color: neutralBayColor, strength: 0.13 },
      { x: 74.0, y: 0.04, z: -138.0, radius: 20.0, color: neutralBayColor, strength: 0.15 },
      { x: 110.0, y: 0.04, z: -138.0, radius: 20.0, color: neutralBayColor, strength: 0.15 },

      // CVR Park Peaceful Pathway Lighting
      { x: 55.0, y: 0.045, z: -72.0, radius: 11.0, color: parkWarmColor, strength: 0.28 },
      { x: 79.5, y: 0.045, z: -72.0, radius: 12.5, color: parkWarmColor, strength: 0.30 },
      { x: 104.0, y: 0.045, z: -72.0, radius: 11.0, color: parkWarmColor, strength: 0.28 },
      { x: 79.5, y: 0.045, z: -88.0, radius: 10.5, color: parkWarmColor, strength: 0.26 },
      { x: 79.5, y: 0.045, z: -56.0, radius: 10.5, color: parkWarmColor, strength: 0.26 },

      // Academic Building Entrances (Main Block East canopy, flat lobby & North gate, PG Block, First Year, Library, CSE, Hostel)
      { x: 10.2, y: 0.04, z: -68.0, radius: 6.8, color: portalWarmColor, strength: 0.16 },
      { x: 2.5, y: 0.62, z: -68.0, radius: 6.0, color: portalWarmColor, strength: 0.14 },
      { x: -11.0, y: 0.04, z: -92.5, radius: 5.5, color: portalWarmColor, strength: 0.16 },
      { x: -41.5, y: 0.04, z: -75.0, radius: 12.0, color: portalWarmColor, strength: 0.34 },
      { x: -55.5, y: 0.04, z: -10.0, radius: 11.0, color: portalWarmColor, strength: 0.28 },
      { x: 2.2, y: 0.05, z: -23.0, radius: 9.5, color: portalWarmColor, strength: 0.26 },
      { x: 11.5, y: 0.045, z: -23.0, radius: 10.0, color: parkWarmColor, strength: 0.16 },
      { x: 12.2, y: 0.955, z: -15.0, radius: 6.5, color: parkWarmColor, strength: 0.14 },
      { x: 32.5, y: 0.04, z: -15.0, radius: 12.0, color: neutralBayColor, strength: 0.26 },
      { x: 38.0, y: 0.04, z: -32.0, radius: 10.0, color: portalWarmColor, strength: 0.18 },
      { x: 76.0, y: 0.04, z: -25.5, radius: 9.5, color: portalWarmColor, strength: 0.22 },
      { x: 117.5, y: 0.04, z: -28.75, radius: 7.5, color: portalWarmColor, strength: 0.20 },
      { x: -155.0, y: 0.04, z: 96.0, radius: 14.0, color: warmStreetColor, strength: 0.28 },
    ];

    const poolMesh = new THREE.InstancedMesh(poolGeo, poolMat, pools.length);
    poolMesh.visible = false;
    poolMesh.frustumCulled = false;

    const dummy = new THREE.Object3D();
    const scaledColor = new THREE.Color();
    pools.forEach((p, idx) => {
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(p.radius * 2, 1, p.radius * 2);
      dummy.updateMatrix();
      poolMesh.setMatrixAt(idx, dummy.matrix);
      scaledColor.copy(p.color).multiplyScalar(p.strength);
      poolMesh.setColorAt(idx, scaledColor);
    });
    poolMesh.instanceMatrix.needsUpdate = true;
    if (poolMesh.instanceColor) poolMesh.instanceColor.needsUpdate = true;

    this.lightPoolMesh = poolMesh;
    this.group.add(poolMesh);
    this.disposables.push(poolMesh);

    // Calibrated Warm-White Directional Portal & Architectural Night Lighting (3000-3500K, natural decay)
    // 1) Focused downward SpotLight under entrance lintel: illuminates portal pillars, gates & forecourt without glaring behind trees
    const portalSpot = new THREE.SpotLight(0xffe8cb, 0, 18, Math.PI * 0.28, 0.85, 2.0);
    portalSpot.position.set(25.0, 5.72, -172.8);
    portalSpot.target.position.set(25.0, 0.0, -173.5);
    portalSpot.castShadow = false;
    portalSpot.visible = false;
    this.group.add(portalSpot, portalSpot.target);
    this.dynamicNightLights.push({ light: portalSpot, maxIntensity: 24 });
    this.disposables.push(portalSpot);

    // 2) Focused architectural SpotLight aimed onto metallic 3D "CVR COLLEGE OF ENGINEERING" lettering & fascia (no tree spill behind gate)
    const letteringSpot = new THREE.SpotLight(0xfff1dc, 0, 20, Math.PI * 0.36, 0.85, 2.0);
    letteringSpot.position.set(25.0, 10.2, -182.0);
    letteringSpot.target.position.set(25.0, 6.3, -172.0);
    letteringSpot.castShadow = false;
    letteringSpot.visible = false;
    this.group.add(letteringSpot, letteringSpot.target);
    this.dynamicNightLights.push({ light: letteringSpot, maxIntensity: 26 });
    this.disposables.push(letteringSpot);

    // Selective Non-Shadow Dynamic PointLights for localized architectural/vehicle/street relief
    const pointConfigs: {
      x: number;
      y: number;
      z: number;
      color: number;
      intensity: number;
      distance: number;
      decay: number;
    }[] = [
      // Gentle warm-white fill under Main Entrance Portal arch (kept low-range to protect backdrop trees & pavers)
      { x: 25.0, y: 4.8, z: -174.5, color: 0xffe8cb, intensity: 6.5, distance: 12.5, decay: 2.0 },
      // Original CVR Emblem, Bronze Plaque, Ashlar Planter & Sandstone Wall (~3200K warm-white)
      { x: 13.1, y: 4.6, z: -175.8, color: 0xffebd0, intensity: 11.5, distance: 13.5, decay: 2.0 },
      // Entrance Avenue North Streetlight (~3100K warm-white)
      { x: 25.0, y: 6.2, z: -145.0, color: 0xffe2bc, intensity: 15, distance: 24, decay: 1.85 },
      // Round Inner Junction & Crosswalk
      { x: 25.0, y: 6.2, z: -110.0, color: 0xffe8c8, intensity: 20, distance: 26, decay: 1.75 },
      // Bus Parking Ground West Overhead Fill (even, non-glaring)
      { x: 64.0, y: 12.0, z: -143.0, color: 0xe6effc, intensity: 40, distance: 56, decay: 1.35 },
      // Bus Parking Ground East Overhead Fill (even, non-glaring)
      { x: 116.0, y: 12.0, z: -143.0, color: 0xe6effc, intensity: 40, distance: 56, decay: 1.35 },
      // Main Block Central Canopy Bay & Dark Steps/Ramp (distance limited to stop cleanly before Spine Road)
      { x: 6.8, y: 5.2, z: -68.0, color: 0xffe4be, intensity: 11.5, distance: 14.5, decay: 2.0 },
      // PG Block East Entrance & Signboard
      { x: -41.5, y: 6.8, z: -75.0, color: 0xffe9c8, intensity: 28, distance: 26, decay: 1.65 },
      // CVR Park Central Pathway & Landscaping
      { x: 79.5, y: 5.5, z: -72.0, color: 0xffdfb0, intensity: 22, distance: 32, decay: 1.75 },
    ];

    pointConfigs.forEach((cfg) => {
      const light = new THREE.PointLight(cfg.color, 0, cfg.distance, cfg.decay);
      light.position.set(cfg.x, cfg.y, cfg.z);
      light.castShadow = false;
      light.visible = false;
      this.group.add(light);
      this.dynamicNightLights.push({ light, maxIntensity: cfg.intensity });
      this.disposables.push(light);
    });
  }

  public setNightLightingFactor(factor: number): void {
    const f = THREE.MathUtils.clamp(factor, 0, 1);
    if (Math.abs(f - this.lastNightFactor) < 0.002) return;
    this.lastNightFactor = f;

    this.windowNightUniform.value = f;

    if (this.lampEmissiveMat) {
      this.lampEmissiveMat.emissiveIntensity = f * 2.0;
    }
    if (this.gateDownlightMat) {
      this.gateDownlightMat.emissiveIntensity = f * 1.45;
    }
    for (const entry of this.signEmissiveMats) {
      entry.mat.emissiveIntensity = f * entry.scale;
    }

    const isLit = f > 0.003;
    if (this.lightPoolMesh && this.lightPoolMat) {
      this.lightPoolMesh.visible = isLit;
      this.lightPoolMat.opacity = f;
    }

    for (const item of this.dynamicNightLights) {
      item.light.visible = isLit;
      item.light.intensity = isLit ? item.maxIntensity * f : 0;
    }
  }

  public update(dt: number, viewerPos?: { x: number; y: number; z: number }): void {
    if (this.waypointChevron) {
      this.waypointChevron.rotation.y += dt * 1.2;
    }
    if (this.mainBlockInteriorGroup && viewerPos) {
      const dx = viewerPos.x - -11.5;
      const dz = viewerPos.z - -68.0;
      const distSq = dx * dx + dz * dz;
      // Hysteresis visibility culling for detailed interior partitions & fixtures (visible within 82m)
      if (this.mainBlockInteriorGroup.visible) {
        if (distSq > 86 * 86) this.mainBlockInteriorGroup.visible = false;
      } else if (distSq < 78 * 78) {
        this.mainBlockInteriorGroup.visible = true;
      }
    }
    if (this.libraryInteriorGroup && viewerPos) {
      const dx = viewerPos.x - -23.4;
      const dz = viewerPos.z - -23.0;
      const distSq = dx * dx + dz * dz;
      if (this.libraryInteriorGroup.visible) {
        if (distSq > 76 * 76) this.libraryInteriorGroup.visible = false;
      } else if (distSq < 68 * 68) {
        this.libraryInteriorGroup.visible = true;
      }
    }
    if (this.cseProximityLights.length > 0 && viewerPos) {
      const vx = viewerPos.x;
      const vy = viewerPos.y;
      const vz = viewerPos.z;
      const nf = Math.max(0, this.lastNightFactor);
      for (const item of this.cseProximityLights) {
        const inBounds = vx >= item.minX && vx <= item.maxX && vz >= item.minZ && vz <= item.maxZ && (!item.cellarOnly || vy < 4.5);
        if (item.cellarOnly) {
          item.light.visible = inBounds;
          item.light.intensity = inBounds ? item.baseIntensity * (1.0 + 0.35 * nf) : 0;
        } else {
          const lit = inBounds && nf > 0.01;
          item.light.visible = lit;
          item.light.intensity = lit ? item.baseIntensity * 1.45 * nf : 0;
        }
      }
    }
  }

  public dispose(): void {
    this.disposables.forEach((item) => {
      try {
        item.dispose();
      } catch (e) {
        // ignore
      }
    });
  }
}

import * as THREE from 'three';

export interface CloudShadowTelemetry {
  enabled: boolean;
  effectiveStrength: number;
  sunElevationFade: number;
  cloudCoverage: number;
  cloudDriftX: number;
  cloudDriftY: number;
  patchedMaterialCount: number;
}

/**
 * CloudShadowSystem — Upgrade 13 Phase C
 *
 * Lightweight GPU-driven world-space cloud shadow field coherent with LivingSky,
 * EnvironmentalWind, and DayNightCycle:
 * - Renders an offscreen 512x512 bilinear-filtered cloud transmission field covering a
 *   1200m x 1200m campus domain (no texture tiling seams, soft natural penumbra).
 * - Projects surface world positions along the sun ray to the cloud canopy height and
 *   attenuates ONLY directional sun light #0, preserving hemisphere bounce, ambient light,
 *   IBL reflections, emissive materials, and campus street/area lights.
 * - Preserves existing material onBeforeCompile callbacks (wind shaders, bus atlases,
 *   lit windows) and leaves depth/shadow materials completely untouched.
 */
export class CloudShadowSystem {
  private readonly fieldSpanMeters = 1200.0;
  private readonly fieldCenter = new THREE.Vector2(0.0, -40.0);
  private readonly cloudAltitudeMeters = 210.0;

  private shadowRT: THREE.WebGLRenderTarget;
  private fieldScene: THREE.Scene;
  private fieldCamera: THREE.OrthographicCamera;
  private fieldQuadGeo: THREE.PlaneGeometry;
  private fieldMaterial: THREE.ShaderMaterial;

  private enabled = true;
  private frameCounter = 0;
  private hasRenderedField = false;
  private patchedMaterials = new WeakSet<THREE.Material>();
  private patchedCount = 0;

  private lastEffectiveStrength = 0;
  private lastSunFade = 0;

  public readonly sharedUniforms: {
    uCloudShadowMap: { value: THREE.Texture };
    uCloudShadowStrength: { value: number };
    uCloudShadowSunDir: { value: THREE.Vector3 };
    uCloudShadowCenter: { value: THREE.Vector2 };
    uCloudShadowInvSpan: { value: number };
    uCloudShadowAltitude: { value: number };
  };

  constructor() {
    this.shadowRT = new THREE.WebGLRenderTarget(512, 512, {
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      format: THREE.RGBAFormat,
      type: THREE.UnsignedByteType,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: false,
    });

    this.fieldScene = new THREE.Scene();
    this.fieldCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.fieldQuadGeo = new THREE.PlaneGeometry(2, 2);

    this.fieldMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0.0 },
        uCloudDrift: { value: new THREE.Vector2(0.0, 0.0) },
        uCloudCoverage: { value: 0.46 },
        uFieldCenter: { value: this.fieldCenter },
        uFieldSpan: { value: this.fieldSpanMeters },
      },
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec2 uCloudDrift;
        uniform float uCloudCoverage;
        uniform vec2 uFieldCenter;
        uniform float uFieldSpan;

        varying vec2 vUv;

        vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec2 mod289(vec2 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
        vec3 permute(vec3 x) { return mod289(((x * 34.0) + 1.0) * x); }

        float snoise(vec2 v) {
          const vec4 C = vec4(0.211324865405187,
                              0.366025403784439,
                             -0.577350269189626,
                              0.024390243902439);
          vec2 i  = floor(v + dot(v, C.yy));
          vec2 x0 = v -   i + dot(i, C.xx);
          vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
          vec4 x12 = x0.xyxy + C.xxzz;
          x12.xy -= i1;
          i = mod289(i);
          vec3 p = permute(permute(i.y + vec3(0.0, i1.y, 1.0))
            + i.x + vec3(0.0, i1.x, 1.0));
          vec3 m = max(0.5 - vec3(dot(x0, x0), dot(x12.xy, x12.xy), dot(x12.zw, x12.zw)), 0.0);
          m = m * m;
          m = m * m;
          vec3 x = 2.0 * fract(p * C.www) - 1.0;
          vec3 h = abs(x) - 0.5;
          vec3 ox = floor(x + 0.5);
          vec3 a0 = x - ox;
          m *= 1.79284291400159 - 0.85373472095314 * (a0 * a0 + h * h);
          vec3 g;
          g.x  = a0.x  * x0.x  + h.x  * x0.y;
          g.yz = a0.yz * x12.xz + h.yz * x12.yw;
          return 130.0 * dot(m, g);
        }

        float fbmWarp(vec2 p) {
          float total = 0.52 * snoise(p);
          mat2 rot = mat2(1.6, 1.2, -1.2, 1.6);
          p = rot * p * 1.03;
          total += 0.26 * snoise(p);
          p = rot * p * 1.03;
          total += 0.13 * snoise(p);
          return total;
        }

        float fbm4(vec2 p) {
          float total = 0.0;
          float amp = 0.500;
          mat2 rot = mat2(1.6, 1.2, -1.2, 1.6);
          for (int i = 0; i < 4; i++) {
            total += amp * snoise(p);
            p = rot * p * 1.03;
            amp *= 0.5;
          }
          return total;
        }

        vec2 domainWarp(vec2 p, float t) {
          float qx = fbmWarp(p + vec2(3.7, t * 0.035));
          float qy = fbmWarp(p + vec2(8.9, 5.3 - t * 0.028));
          return vec2(qx, qy);
        }

        void main() {
          vec2 worldXZ = uFieldCenter + (vUv - 0.5) * uFieldSpan;
          // Non-tiling world-space cloud coordinates aligned with LivingSky's cumulus evolution and drift
          vec2 cloudUV = worldXZ * 0.0052 + vec2(17.3, 31.7);
          vec2 cumulusUV = cloudUV * 0.85 - uCloudDrift * 4.2;
          vec2 warpOffset = domainWarp(cumulusUV * 1.1, uTime * 0.04);
          float cumulusNoise = fbm4(cumulusUV + warpOffset * 0.42);
          float cumulusRaw = cumulusNoise * 0.5 + 0.5;

          // Broad, irregular, soft-edged cumulus shadow patches leaving vibrant sunlit clearings
          float cloudDensity = smoothstep(uCloudCoverage - 0.04, uCloudCoverage + 0.18, cumulusRaw);

          // Soft perimeter taper near 600m edge so ClampToEdge never shows a hard boundary
          vec2 edgeDist = min(vUv, 1.0 - vUv);
          float domainFade = smoothstep(0.0, 0.05, min(edgeDist.x, edgeDist.y));
          float shadowMask = cloudDensity * domainFade;

          gl_FragColor = vec4(shadowMask, shadowMask, shadowMask, 1.0);
        }
      `,
      depthTest: false,
      depthWrite: false,
    });

    const quad = new THREE.Mesh(this.fieldQuadGeo, this.fieldMaterial);
    this.fieldScene.add(quad);

    this.sharedUniforms = {
      uCloudShadowMap: { value: this.shadowRT.texture },
      uCloudShadowStrength: { value: 0.0 },
      uCloudShadowSunDir: { value: new THREE.Vector3(0.5, 0.8, 0.2).normalize() },
      uCloudShadowCenter: { value: this.fieldCenter.clone() },
      uCloudShadowInvSpan: { value: 1.0 / this.fieldSpanMeters },
      uCloudShadowAltitude: { value: this.cloudAltitudeMeters },
    };
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.sharedUniforms.uCloudShadowStrength.value = 0.0;
      this.lastEffectiveStrength = 0.0;
    } else {
      this.hasRenderedField = false;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public invalidate(): void {
    this.hasRenderedField = false;
  }

  /**
   * Update cloud shadow projection uniforms and render offscreen shadow field when needed.
   */
  public update(
    renderer: THREE.WebGLRenderer,
    sunDirection: THREE.Vector3,
    solarElevationDeg: number,
    cloudDrift: THREE.Vector2,
    morphTime: number,
    cloudCoverage: number,
    forceRefresh = false
  ): void {
    this.sharedUniforms.uCloudShadowSunDir.value.copy(sunDirection).normalize();

    const sunFade = THREE.MathUtils.smoothstep(solarElevationDeg, 1.8, 14.5);
    this.lastSunFade = sunFade;

    if (!this.enabled || sunFade <= 0.001) {
      this.sharedUniforms.uCloudShadowStrength.value = 0.0;
      this.lastEffectiveStrength = 0.0;
      return;
    }

    // Max 62% direct sun reduction under thickest cumulus core; sky/ambient/emissive remain untouched
    const effectiveStrength = 0.62 * sunFade;
    this.sharedUniforms.uCloudShadowStrength.value = effectiveStrength;
    this.lastEffectiveStrength = effectiveStrength;

    this.fieldMaterial.uniforms.uTime.value = morphTime;
    this.fieldMaterial.uniforms.uCloudDrift.value.copy(cloudDrift);
    this.fieldMaterial.uniforms.uCloudCoverage.value = cloudCoverage;

    if (forceRefresh || !this.hasRenderedField || this.frameCounter % 2 === 0) {
      const prevTarget = renderer.getRenderTarget();
      const prevAutoClear = renderer.autoClear;
      renderer.autoClear = true;
      renderer.setRenderTarget(this.shadowRT);
      renderer.render(this.fieldScene, this.fieldCamera);
      renderer.setRenderTarget(prevTarget);
      renderer.autoClear = prevAutoClear;
      this.hasRenderedField = true;
    }
    this.frameCounter++;
  }

  /**
   * Patch all lit materials in an Object3D subtree so directional sunlight #0 is modulated
   * by world-space cloud shadows without altering existing vertex wind or shadow-map shaders.
   */
  public attachToObject(root: THREE.Object3D): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        this.patchMaterial(mat);
      }
    });
  }

  public patchMaterial(mat: THREE.Material): void {
    if (this.patchedMaterials.has(mat) || mat.userData.__skipCloudShadow) return;
    const isLit =
      mat instanceof THREE.MeshStandardMaterial ||
      mat instanceof THREE.MeshPhysicalMaterial ||
      mat instanceof THREE.MeshLambertMaterial ||
      mat instanceof THREE.MeshPhongMaterial;
    if (!isLit) return;

    this.patchedMaterials.add(mat);
    this.patchedCount++;

    const prevCacheKey = mat.customProgramCacheKey;
    const prevOnBeforeCompile = mat.onBeforeCompile;
    const shared = this.sharedUniforms;

    mat.customProgramCacheKey = () => {
      const baseKey = prevCacheKey ? prevCacheKey.call(mat) : '';
      return `${baseKey}_cs_v1`;
    };

    mat.onBeforeCompile = (shader, renderer) => {
      if (prevOnBeforeCompile) {
        prevOnBeforeCompile.call(mat, shader, renderer);
      }

      shader.uniforms.uCloudShadowMap = shared.uCloudShadowMap;
      shader.uniforms.uCloudShadowStrength = shared.uCloudShadowStrength;
      shader.uniforms.uCloudShadowSunDir = shared.uCloudShadowSunDir;
      shader.uniforms.uCloudShadowCenter = shared.uCloudShadowCenter;
      shader.uniforms.uCloudShadowInvSpan = shared.uCloudShadowInvSpan;
      shader.uniforms.uCloudShadowAltitude = shared.uCloudShadowAltitude;

      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
           varying vec3 vCloudWorldPos;`
        )
        .replace(
          '#include <worldpos_vertex>',
          `#include <worldpos_vertex>
           vec4 csWorldPos = vec4( transformed, 1.0 );
           #ifdef USE_BATCHING
             csWorldPos = batchingMatrix * csWorldPos;
           #endif
           #ifdef USE_INSTANCING
             csWorldPos = instanceMatrix * csWorldPos;
           #endif
           csWorldPos = modelMatrix * csWorldPos;
           vCloudWorldPos = csWorldPos.xyz;`
        );

      const cloudLightsFragment = THREE.ShaderChunk.lights_fragment_begin.replace(
        'getDirectionalLightInfo( directionalLight, directLight );',
        `getDirectionalLightInfo( directionalLight, directLight );
         #if ( UNROLLED_LOOP_INDEX == 0 )
           directLight.color *= getCampusCloudSunTransmission( vCloudWorldPos );
         #endif`
      );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
           uniform sampler2D uCloudShadowMap;
           uniform float uCloudShadowStrength;
           uniform vec3 uCloudShadowSunDir;
           uniform vec2 uCloudShadowCenter;
           uniform float uCloudShadowInvSpan;
           uniform float uCloudShadowAltitude;
           varying vec3 vCloudWorldPos;

           float getCampusCloudSunTransmission(vec3 wPos) {
             if (uCloudShadowStrength <= 0.001) return 1.0;
             float rayT = clamp(max(uCloudShadowAltitude - wPos.y, 0.0) / max(uCloudShadowSunDir.y, 0.24), 0.0, 320.0);
             vec2 cloudPlaneXZ = wPos.xz + uCloudShadowSunDir.xz * rayT;
             vec2 uv = (cloudPlaneXZ - uCloudShadowCenter) * uCloudShadowInvSpan + 0.5;
             float mask = texture2D(uCloudShadowMap, clamp(uv, 0.001, 0.999)).r;
             return 1.0 - mask * uCloudShadowStrength;
           }`
        )
        .replace('#include <lights_fragment_begin>', cloudLightsFragment);
    };

    mat.needsUpdate = true;
  }

  public getTelemetry(): CloudShadowTelemetry {
    const drift = this.fieldMaterial.uniforms.uCloudDrift.value as THREE.Vector2;
    return {
      enabled: this.enabled,
      effectiveStrength: Number(this.lastEffectiveStrength.toFixed(3)),
      sunElevationFade: Number(this.lastSunFade.toFixed(3)),
      cloudCoverage: Number((this.fieldMaterial.uniforms.uCloudCoverage.value as number).toFixed(2)),
      cloudDriftX: Number(drift.x.toFixed(4)),
      cloudDriftY: Number(drift.y.toFixed(4)),
      patchedMaterialCount: this.patchedCount,
    };
  }

  public dispose(): void {
    this.fieldQuadGeo.dispose();
    this.fieldMaterial.dispose();
    this.shadowRT.dispose();
  }
}

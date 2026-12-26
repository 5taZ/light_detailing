import * as THREE from 'three';

/**
 * Shared shader uniforms updated every frame by MustangStage & MudWiper.
 */
export function createSharedUniforms(mudMaskTex) {
  return {
    uResolution: { value: new THREE.Vector2(window.innerWidth, window.innerHeight) },
    uMudMask: { value: mudMaskTex },
    uMudStrength: { value: 0.0 },

    // Unified smooth front-to-back / back-to-front PPF package transition state:
    // pkgId: 0 = none (black), 1 = minimal, 2 = standard, 3 = standardPlus, 4 = max, 5 = full
    uPrevPkg: { value: 0.0 },
    uNextPkg: { value: 0.0 },
    uSweepPos: { value: -28.0 },
    uSweepDir: { value: 1.0 },
    uPpfLights: { value: 0.0 },
  };
}

/**
 * Showroom Automotive GLSL Library:
 * 1. Baked per-vertex Ambient Occlusion (COLOR_0 -> vAo)
 * 2. True 2D-Jacobian-filtered analytic hexagonal LED detailing ceiling (ZERO grazing spaghetti/moiré!)
 * 3. Seamless CAD-aligned Mustang PPF panel masks (zero gaps between hood, fenders, A-pillars, door seam!)
 * 4. Unified smooth sweeping wave transition across EVERY package change (0 <-> 1 <-> 2 <-> 3 <-> 4 <-> 5)
 */
const SHARED_GLSL_HELPERS = `
varying vec3 vRawPos;
varying vec3 vWorldPos;
varying vec3 vWorldNorm;
varying float vAo;

uniform vec2 uResolution;
uniform sampler2D uMudMask;
uniform float uMudStrength;
uniform float uPrevPkg;
uniform float uNextPkg;
uniform float uSweepPos;
uniform float uSweepDir;
uniform float uPpfLights;

float hash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash31(i + vec3(0,0,0)), hash31(i + vec3(1,0,0)), f.x),
        mix(hash31(i + vec3(0,1,0)), hash31(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash31(i + vec3(0,0,1)), hash31(i + vec3(1,0,1)), f.x),
        mix(hash31(i + vec3(0,1,1)), hash31(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbmMud(vec3 p) {
  float v = 0.0;
  float a = 0.52;
  for (int i = 0; i < 4; i++) {
    v += a * vnoise3(p);
    p = p * 2.13 + vec3(17.3, 9.1, 5.7);
    a *= 0.48;
  }
  return v;
}

float computeMudAmount(out vec3 mudRgb, out float mudHeight) {
  if (uMudStrength <= 0.002) {
    mudRgb = vec3(0.0);
    mudHeight = 0.0;
    return 0.0;
  }
  vec2 screenUv = clamp(gl_FragCoord.xy / max(uResolution, vec2(1.0)), 0.0, 1.0);
  float wipedMask = texture2D(uMudMask, screenUv).r;
  if (wipedMask <= 0.004) {
    mudRgb = vec3(0.0);
    mudHeight = 0.0;
    return 0.0;
  }

  vec3 p = vRawPos * 0.42;
  float broad  = fbmMud(p);
  float medium = fbmMud(p * 3.1 + vec3(4.2, -2.7, 1.8));
  float grit   = vnoise3(vRawPos * 6.8);
  float specks = smoothstep(0.60, 0.84, vnoise3(vRawPos * 12.0));

  // Rich tactile dried-clay & dark-soil palette matching Light Detailing studio reference
  vec3 wetSoil = vec3(0.085, 0.048, 0.016);
  vec3 midClay = vec3(0.275, 0.178, 0.068);
  vec3 dryDust = vec3(0.455, 0.320, 0.145);

  mudRgb = mix(wetSoil, midClay, smoothstep(0.24, 0.66, broad * 0.62 + medium * 0.38));
  mudRgb = mix(mudRgb, dryDust, smoothstep(0.48, 0.82, medium * 0.58 + grit * 0.42) * 0.78);
  mudRgb = mix(mudRgb, wetSoil * 0.58, specks * 0.55);

  mudHeight = broad * 0.5 + medium * 0.35 + grit * 0.15;
  float relief = clamp(0.84 + (dFdx(mudHeight) - dFdy(mudHeight)) * 6.2, 0.62, 1.30);
  mudRgb *= relief;

  // Heavy lower-body & wheel splatter, tapering softly across upper hood/roof
  float lowerBias = mix(1.0, 0.72, smoothstep(4.2, 13.5, vRawPos.z));
  float splatter = smoothstep(0.16, 0.48, broad * 0.55 + medium * 0.45 + 0.30 * lowerBias);
  return clamp(wipedMask * uMudStrength * splatter, 0.0, 1.0);
}

// Analytic distance to nearest edge of regular hexagonal lattice (flat-to-flat = 1.0)
float hexEdgeDist(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  const vec2 h = s * 0.5;
  vec2 a = mod(p, s) - h;
  vec2 b = mod(p - h, s) - h;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  float dCenter = max(dot(q, vec2(0.5, 0.8660254)), q.x);
  return max(0.0, 0.5 - dCenter);
}

// Clean, distortion-free detailing studio ceiling reflection with true 2D Jacobian filtering.
// Eliminates ALL grazing-angle spaghetti/aliasing on curved fenders & upper doors!
vec3 evalStudioHexReflection(vec3 worldPos, vec3 worldNormal, float intensity, float hexOpacity, float ao, float yellowAmt) {
  vec3 V = normalize(cameraPosition - worldPos);
  vec3 N = normalize(worldNormal);
  vec3 R = reflect(-V, N);
  float NdotV = max(dot(N, V), 0.0);
  float fresnel = mix(0.20, 1.0, pow(1.0 - NdotV, 3.6));
  float aoSpec = mix(0.32, 1.0, ao);

  // Calibrate specular hex glare on yellow PPF so yellow stays rich & saturated instead of washed white
  float paintCalib = mix(1.0, 0.46, yellowAmt);
  vec3 refl = vec3(0.0);

  // Ceiling LED reflection strictly where surface reflects upward into the overhead light bay
  if (R.y > 0.18) {
    float ceilY = 2.85;
    float tCeil = (ceilY - worldPos.y) / R.y;
    vec2 rawXZ = worldPos.xz + R.xz * tCeil;
    vec2 ceilXZ = rawXZ * 1.56;

    // Finite detailing ceiling bay directly over the Mustang
    float bayFade = 1.0 - smoothstep(3.8, 5.8, length(rawXZ));
    float elevFade = smoothstep(0.20, 0.38, R.y);

    // TRUE 2D Jacobian screen-space footprint filter:
    // Fades out cleanly wherever curved grazing geometry stretches/compresses >0.20 hex cells into 1px!
    vec2 duv = abs(dFdx(ceilXZ)) + abs(dFdy(ceilXZ));
    float footprint = max(duv.x, duv.y);
    float jacobianFilter = 1.0 - smoothstep(0.085, 0.21, footprint);

    float edge = hexEdgeDist(ceilXZ);
    float fw = max(fwidth(edge), footprint * 0.42);
    float aa = max(0.0032, fw * 1.15);

    float coreW = 0.0135;
    float haloW = 0.025;

    float core = 1.0 - smoothstep(coreW - aa, coreW + aa, edge);
    float halo = (1.0 - smoothstep(coreW, haloW + aa, edge)) * 0.22;

    float hexLight = (core + halo) * bayFade * elevFade * jacobianFilter * hexOpacity;
    refl += vec3(1.0, 1.0, 1.02) * hexLight * intensity * paintCalib * (0.58 + 0.56 * fresnel);

    // Subtle soft studio lightroom ambient fill between tubes
    float ceilingSoft = smoothstep(0.22, 0.85, R.y) * bayFade * 0.04;
    refl += vec3(0.88, 0.90, 0.94) * ceilingSoft * fresnel * intensity * paintCalib;
  }

  // Smooth liquid automotive horizon highlight ribbon along vertical doors & lower flanks
  float horBand = exp(-pow((R.y - 0.03) * 10.5, 2.0));
  refl += vec3(0.30, 0.32, 0.35) * horBand * fresnel * intensity * paintCalib * 0.40;

  // Soft studio floor bounce on curved rocker panels
  float floorBounce = smoothstep(-0.02, -0.34, R.y) * (1.0 - smoothstep(-0.34, -0.80, R.y));
  refl += vec3(0.16, 0.165, 0.17) * floorBounce * fresnel * intensity * paintCalib * 0.24;

  return refl * aoSpec;
}

float evalPackageMask(float pkgId, float mMin, float mStd, float mStdPlus, float mMax) {
  if (pkgId < 0.5) return 0.0;
  if (pkgId < 1.5) return mMin;
  if (pkgId < 2.5) return max(mMin, mStd);
  if (pkgId < 3.5) return max(mMin, max(mStd, mStdPlus));
  if (pkgId < 4.5) return max(mMin, max(mStd, max(mStdPlus, mMax)));
  return 1.0;
}

float computePpfYellowMask() {
  float ax = abs(vRawPos.x);
  float y = vRawPos.y; // -23.4 front nose .. +24.0 rear
  float z = vRawPos.z; // 0 ground .. 13.7 roof

  // EXACT measured Mustang seams (zero gaps & zero spill onto door!):
  // - Front bumper / grille lip ends at Z = 7.00
  // - Front fender-to-door physical seam sits at Y = -7.30
  // - Windshield glass spans Y = -8.20 .. +0.99, Z = 9.52 .. 12.77
  // - Door trailing edge sits at Y = +6.78, door handle at Y = 3.5 .. 6.0, Z = 7.8 .. 8.5

  // 1. MINIMAL: Seamless A-pillars (down to Y=-8.30!) + roof header strip + door handle pocket + slim door edge
  float aPillar   = smoothstep(-8.45, -8.15, y) * (1.0 - smoothstep(-0.15, 0.15, y))
                  * smoothstep(8.95, 9.25, z) * smoothstep(5.0, 5.3, ax)
                  * (1.0 - smoothstep(8.35, 8.60, ax));
  float roofStrip = smoothstep(-1.85, -1.55, y) * (1.0 - smoothstep(0.85, 1.15, y))
                  * smoothstep(12.50, 12.75, z);
  // Sculpted pocket around door handle & continuous slim door trailing edge (no broken split!)
  float handleCup = smoothstep(3.45, 3.68, y) * (1.0 - smoothstep(5.85, 6.08, y))
                  * smoothstep(7.55, 7.78, z) * (1.0 - smoothstep(8.48, 8.70, z))
                  * smoothstep(8.35, 8.60, ax);
  float doorEdge  = smoothstep(6.28, 6.42, y) * (1.0 - smoothstep(6.74, 6.88, y))
                  * smoothstep(2.30, 2.55, z) * (1.0 - smoothstep(9.45, 9.70, z))
                  * smoothstep(8.05, 8.30, ax);
  float mMin = clamp(max(max(aPillar, roofStrip), max(handleCup, doorEdge)), 0.0, 1.0);

  // 2. STANDARD: Full hood panel seamlessly meeting headlights & grille + front portion of front fenders (matches frame_00_14_2!)
  float hoodWidth  = 1.0 - smoothstep(6.65, 6.95, ax);
  float frontNose  = 1.0 - smoothstep(-13.4, -12.6, y);
  float hoodFull   = smoothstep(-23.1, -22.8, y) * (1.0 - smoothstep(-7.42, -7.18, y))
                   * smoothstep(6.92, 7.12, z) * max(hoodWidth, frontNose);
  float fenderPart = smoothstep(-20.5, -20.2, y) * (1.0 - smoothstep(-13.4, -12.6, y))
                   * smoothstep(5.6, 5.9, ax) * smoothstep(6.10, 6.35, z);
  float mStd = clamp(max(hoodFull, fenderPart), 0.0, 1.0);

  // 3. STANDARD PLUS: Full hood + COMPLETE front fenders from headlight rear (-18.4) to EXACT door seam (-7.30)
  //    Keeps front bumper below headlights cleanly black AND never spills onto the door!
  float fenderFull = smoothstep(-18.55, -18.25, y) * (1.0 - smoothstep(-7.42, -7.18, y))
                   * smoothstep(6.0, 6.3, ax) * smoothstep(1.85, 2.15, z);
  float mStdPlus = clamp(max(mStd, fenderFull), 0.0, 1.0);

  // 4. MAXIMAL: Complete front clip (front bumper + hood + full fenders up to exact door seam -7.30) + side mirrors
  float frontClip = 1.0 - smoothstep(-7.42, -7.18, y);
  float mirrors   = smoothstep(8.62, 8.88, ax)
                  * smoothstep(-5.45, -5.15, y) * (1.0 - smoothstep(-2.35, -2.05, y))
                  * smoothstep(9.05, 9.35, z);
  float mMax = clamp(max(frontClip, mirrors), 0.0, 1.0);

  // Evaluate previous and target package masks cleanly
  float prevM = evalPackageMask(uPrevPkg, mMin, mStd, mStdPlus, mMax);
  float nextM = evalPackageMask(uNextPkg, mMin, mStd, mStdPlus, mMax);

  // Unified silky film-laying sweep wave across EVERY stage transition!
  float wave = uSweepDir > 0.0
    ? smoothstep(uSweepPos + 2.4, uSweepPos - 2.4, y)
    : smoothstep(uSweepPos - 2.4, uSweepPos + 2.4, y);

  return clamp(mix(prevM, nextM, wave), 0.0, 1.0);
}
`;

function injectDetailingShader(
  material,
  uniforms,
  {
    hexIntensity = 0.0,
    mudHexKeep = 0.28,
    ppfPaint = false,
    ppfGlassLens = false,
    ppfLights = false,
    wheelShader = false,
    aoStrength = 1.0,
  } = {}
) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRawPos;
        varying vec3 vWorldPos;
        varying vec3 vWorldNorm;
        varying float vAo;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRawPos = position;
        vec4 wp_ld = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp_ld.xyz;
        vWorldNorm = normalize(mat3(modelMatrix) * normal);
        #ifdef USE_COLOR
          vAo = color.r;
        #else
          vAo = 1.0;
        #endif`
      );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      `#include <common>\n${SHARED_GLSL_HELPERS}`
    );

    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '');

    let colorPatch = `
      float aoFactor = mix(1.0, vAo, ${aoStrength.toFixed(2)});
      float ppfYellowAmt = 0.0;
    `;

    if (wheelShader) {
      colorPatch += `
        float dFront = length(vec2(vRawPos.y + 14.25, vRawPos.z - 3.45));
        float dRear  = length(vec2(vRawPos.y - 12.90, vRawPos.z - 3.45));
        float wheelR = min(dFront, dRear);
        float isTire = smoothstep(2.38, 2.52, wheelR);
        float rimLip = smoothstep(2.26, 2.34, wheelR) * (1.0 - smoothstep(2.38, 2.45, wheelR));
        float tireGrain = 0.88 + 0.12 * vnoise3(vRawPos * 18.0);
        vec3 alloyCol = mix(vec3(0.095, 0.102, 0.118), vec3(0.24, 0.25, 0.28), rimLip);
        vec3 tireCol  = vec3(0.014, 0.015, 0.017) * tireGrain;
        diffuseColor.rgb = mix(alloyCol, tireCol, isTire);
      `;
    }

    if (ppfPaint) {
      colorPatch += `
        ppfYellowAmt = computePpfYellowMask();
        vec3 ppfYellow = mix(vec3(0.80, 0.35, 0.0), vec3(1.0, 0.58, 0.002), smoothstep(0.25, 0.95, aoFactor));
        diffuseColor.rgb = mix(diffuseColor.rgb, ppfYellow, ppfYellowAmt);
      `;
    }

    if (ppfGlassLens) {
      colorPatch += `
        float isFrontLens = (1.0 - smoothstep(-17.8, -16.2, vRawPos.y))
                          * smoothstep(2.8, 3.4, vRawPos.z)
                          * (1.0 - smoothstep(8.2, 8.7, vRawPos.z));
        float lensPpf = isFrontLens * uPpfLights;
        vec3 amberFilm = vec3(0.95, 0.42, 0.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, amberFilm, lensPpf * 0.78);
        diffuseColor.a = mix(diffuseColor.a, mix(0.28, 0.56, lensPpf), isFrontLens);
      `;
    }

    if (ppfLights) {
      colorPatch += `
        float isFrontLamp = (1.0 - smoothstep(-17.8, -16.2, vRawPos.y))
                          * smoothstep(2.9, 3.5, vRawPos.z)
                          * (1.0 - smoothstep(8.1, 8.6, vRawPos.z));
        float lampTint = isFrontLamp * uPpfLights;
        vec3 amberChrome = vec3(0.88, 0.40, 0.02);
        diffuseColor.rgb = mix(diffuseColor.rgb, amberChrome, lampTint * 0.62);
      `;
    }

    colorPatch += `
      vec3 mudRgb;
      float mudH;
      float mudAmt = computeMudAmount(mudRgb, mudH);
      diffuseColor.rgb = mix(diffuseColor.rgb, mudRgb, mudAmt);
      diffuseColor.rgb *= aoFactor;
    `;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `${colorPatch}\n#include <map_fragment>`
    );

    let roughPatch = `#include <roughnessmap_fragment>\n`;
    if (wheelShader) {
      roughPatch += `
        float dF_r = length(vec2(vRawPos.y + 14.25, vRawPos.z - 3.45));
        float dR_r = length(vec2(vRawPos.y - 12.90, vRawPos.z - 3.45));
        float isTireR = smoothstep(2.38, 2.52, min(dF_r, dR_r));
        roughnessFactor = mix(0.22, 0.86, isTireR);
      `;
    }
    roughPatch += `roughnessFactor = mix(roughnessFactor, 0.93, mudAmt);`;
    shader.fragmentShader = shader.fragmentShader.replace('#include <roughnessmap_fragment>', roughPatch);

    if (wheelShader) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        float dF_m = length(vec2(vRawPos.y + 14.25, vRawPos.z - 3.45));
        float dR_m = length(vec2(vRawPos.y - 12.90, vRawPos.z - 3.45));
        float isTireM = smoothstep(2.38, 2.52, min(dF_m, dR_m));
        metalnessFactor = mix(0.88, 0.04, isTireM);
        metalnessFactor = mix(metalnessFactor, 0.02, mudAmt);`
      );
    } else {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <metalnessmap_fragment>',
        `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.02, mudAmt);`
      );
    }

    if (material.isMeshPhysicalMaterial) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = mix(material.clearcoat, ${(mudHexKeep * 0.32).toFixed(2)}, mudAmt);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.28, mudAmt);
        #endif`
      );
    }

    if (hexIntensity > 0.01) {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `float hexKeep = mix(1.0, ${mudHexKeep.toFixed(2)}, mudAmt);
        outgoingLight += evalStudioHexReflection(vWorldPos, vWorldNorm, ${hexIntensity.toFixed(2)}, hexKeep, aoFactor, ppfYellowAmt);
        #include <opaque_fragment>`
      );
    }
  };

  material.customProgramCacheKey = () =>
    `ld4_${hexIntensity}_${mudHexKeep}_${aoStrength}_${ppfPaint ? 'p' : ''}_${ppfGlassLens ? 'g' : ''}_${ppfLights ? 'l' : ''}_${wheelShader ? 'w' : ''}`;
}

/**
 * Applies showroom automotive PBR materials with baked per-vertex AO,
 * Jacobian-filtered razor-clean hexagonal LED reflections, crystal headlight optics,
 * forged alloy rims, and unified smooth sweeping PPF zone masks.
 */
export function applyMustangMaterials(root, { pmremEnv, uniforms }) {
  const paintMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x020203),
    roughness: 0.12,
    metalness: 0.10,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.42,
  });
  injectDetailingShader(paintMat, uniforms, {
    hexIntensity: 2.05,
    mudHexKeep: 0.30,
    ppfPaint: true,
    aoStrength: 0.92,
  });

  const trimMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x08090b),
    roughness: 0.32,
    metalness: 0.24,
    clearcoat: 0.38,
    clearcoatRoughness: 0.18,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.58,
  });
  injectDetailingShader(trimMat, uniforms, { hexIntensity: 0.0, aoStrength: 1.0 });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x030406),
    roughness: 0.04,
    metalness: 0.06,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    transparent: true,
    opacity: 0.88,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.38,
  });
  injectDetailingShader(glassMat, uniforms, {
    hexIntensity: 2.45,
    mudHexKeep: 0.38,
    ppfGlassLens: true,
    aoStrength: 0.45,
  });

  const glassDarkMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x020304),
    roughness: 0.04,
    metalness: 0.08,
    clearcoat: 1.0,
    clearcoatRoughness: 0.015,
    transparent: true,
    opacity: 0.94,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.32,
  });
  injectDetailingShader(glassDarkMat, uniforms, {
    hexIntensity: 2.55,
    mudHexKeep: 0.35,
    aoStrength: 0.35,
  });

  const redTailMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xa6040e),
    emissive: new THREE.Color(0x88030a),
    emissiveIntensity: 0.88,
    roughness: 0.08,
    metalness: 0.12,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.72,
  });
  injectDetailingShader(redTailMat, uniforms, { hexIntensity: 0.25, mudHexKeep: 0.15, aoStrength: 0.95 });

  const lightsMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0x88909a),
    roughness: 0.16,
    metalness: 0.92,
    clearcoat: 0.6,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 1.45,
  });
  injectDetailingShader(lightsMat, uniforms, { hexIntensity: 0.0, ppfLights: true, aoStrength: 0.9 });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xffd000),
    roughness: 0.22,
    metalness: 0.28,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 1.15,
  });
  injectDetailingShader(caliperMat, uniforms, { hexIntensity: 0.0, aoStrength: 0.85 });

  const rotorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x7c828b),
    roughness: 0.28,
    metalness: 0.88,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 1.25,
  });
  injectDetailingShader(rotorMat, uniforms, { hexIntensity: 0.0, aoStrength: 0.9 });

  const wheelMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3a3d42),
    roughness: 0.45,
    metalness: 0.5,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 1.55,
  });
  injectDetailingShader(wheelMat, uniforms, { hexIntensity: 0.0, wheelShader: true, aoStrength: 0.95 });

  const wheelLinerMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(0x060708),
  });

  const matteBlackMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x0a0b0d),
    roughness: 0.82,
    metalness: 0.12,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.45,
  });
  injectDetailingShader(matteBlackMat, uniforms, { hexIntensity: 0.0, aoStrength: 1.0 });

  const interiorMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x111215),
    roughness: 0.82,
    metalness: 0.05,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 0.30,
  });

  const badgeMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xc8cdd5),
    roughness: 0.18,
    metalness: 0.94,
    vertexColors: true,
    envMap: pmremEnv,
    envMapIntensity: 1.45,
  });
  injectDetailingShader(badgeMat, uniforms, { hexIntensity: 0.0, aoStrength: 0.8 });

  root.traverse((obj) => {
    if (!obj.isMesh) return;
    const mName = obj.material?.name || '';
    switch (mName) {
      case 'Paint':
        obj.material = paintMat;
        break;
      case 'Coloured':
        obj.material = trimMat;
        break;
      case 'GlassMtl':
        obj.material = glassMat;
        break;
      case 'GlassDarkMtl':
        obj.material = glassDarkMat;
        break;
      case 'GlassRedMtl':
        obj.material = redTailMat;
        break;
      case 'Lights':
        obj.material = lightsMat;
        break;
      case 'paint1Mtl':
      case 'CalliperBadgeBMtl':
        obj.material = caliperMat;
        break;
      case 'ColouredMtl':
        obj.material = rotorMat;
        break;
      case 'Wheel1A':
        obj.material = wheelMat;
        break;
      case 'WheelLiner':
        obj.material = wheelLinerMat;
        break;
      case 'BadgeA':
        obj.material = badgeMat;
        break;
      case 'interior':
      case 'interior_o':
      case 'InteriorTillingColourZoneA':
      case 'color1_o':
      case 'color2_o':
        obj.material = interiorMat;
        break;
      default:
        obj.material = matteBlackMat;
        break;
    }
  });
}

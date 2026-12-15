import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import type { JellyKeyFamilyId, JellyKeyVariant } from './jellykey-catalog.ts';

export type TypingRipple = {
  x: number;
  z: number;
  time: number;
  strength: number;
};

export type LivingJellyInstance = {
  group: THREE.Group;
  variant: JellyKeyVariant;
  worldPos: THREE.Vector3;
  update: (time: number, dt: number, waveBoost: number) => void;
};

// Shared cached GLTF/Draco archetype loader so 100+ keys on a board clone geometry cleanly.
let sharedLoader: GLTFLoader | null = null;
const archetypeCache = new Map<string, Promise<THREE.Group | null>>();

function getLoader(): GLTFLoader {
  if (!sharedLoader) {
    const loader = new GLTFLoader();
    const draco = new DRACOLoader();
    draco.setDecoderPath(
      typeof document !== 'undefined'
        ? new URL('draco/', document.baseURI).href
        : '/draco/',
    );
    loader.setDRACOLoader(draco);
    sharedLoader = loader;
  }
  return sharedLoader;
}

export function loadJellyArchetypeGlb(
  relativePath: string,
): Promise<THREE.Group | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  let cached = archetypeCache.get(relativePath);
  if (!cached) {
    const url = new URL(relativePath, document.baseURI).href;
    cached = getLoader()
      .loadAsync(url)
      .then((gltf) => gltf.scene)
      .catch(() => null);
    archetypeCache.set(relativePath, cached);
  }
  return cached;
}

/**
 * Astra optical resin material: Beer-Lambert depth tint + IOR 1.54 Fresnel clearcoat.
 * Uses translucent physical resin tuned so interior living miniatures read sharply
 * without milky alpha haze or clipped blowout.
 */
export function createOpticalResinMaterial(
  tint: readonly [number, number, number],
  emissiveHex?: string,
): THREE.MeshPhysicalMaterial {
  const color = new THREE.Color(tint[0], tint[1], tint[2]);
  const attenuation = new THREE.Color(
    Math.min(1, tint[0] * 0.92),
    Math.min(1, tint[1] * 0.96),
    Math.min(1, tint[2]),
  );
  const mat = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.055,
    metalness: 0,
    ior: 1.54,
    reflectivity: 0.9,
    clearcoat: 1.0,
    clearcoatRoughness: 0.028,
    transparent: true,
    opacity: 0.36,
    depthWrite: false,
    attenuationColor: attenuation,
    attenuationDistance: 0.55,
    specularIntensity: 1.0,
    emissive: emissiveHex
      ? new THREE.Color(emissiveHex)
      : new THREE.Color(0x000000),
    emissiveIntensity: emissiveHex ? 0.06 : 0,
  });
  return mat;
}

/**
 * Animated procedural caustic/living-floor GLSL shader plane seated inside every resin dome.
 * Responds to continuous simulation time + Astra's board typing wave impulse.
 */
export function createCausticFloorMaterial(
  variant: JellyKeyVariant,
): THREE.ShaderMaterial {
  const c0 = new THREE.Color(variant.baseColor);
  const c1 = new THREE.Color(variant.accentColors[0] ?? '#2ec4d6');
  const c2 = new THREE.Color(variant.accentColors[1] ?? '#f6b822');
  const familyIndexMap: Record<JellyKeyFamilyId, number> = {
    'zen-pond': 0,
    'betta-saga': 1,
    'dragons-of-eden': 2,
    'retro-tv': 3,
    'arcade-cabinets': 4,
    'eight-bit': 5,
    'coral-ocean': 6,
    'artifact-realms': 7,
    'born-of-forest': 8,
    'cosmos-nebula': 9,
    'peaks-elements': 10,
    'mischief-creatures': 11,
    'pastry-botanical': 12,
    'emblems-editions': 13,
  };
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uSeed: { value: (variant.seed % 1000) / 1000 },
      uWave: { value: 0 },
      uFamily: { value: familyIndexMap[variant.familyId] ?? 0 },
      uBase: { value: c0 },
      uAccentA: { value: c1 },
      uAccentB: { value: c2 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uSeed;
      uniform float uWave;
      uniform float uFamily;
      uniform vec3 uBase;
      uniform vec3 uAccentA;
      uniform vec3 uAccentB;
      varying vec2 vUv;

      float hash21(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float causticPattern(vec2 p, float t) {
        vec2 i = p;
        float c = 0.0;
        for (int n = 0; n < 3; n++) {
          float fi = float(n + 1);
          i = p + vec2(
            cos(t * 0.85 * fi - i.x * 1.4) + sin(t * 0.7 + i.y * 1.6),
            sin(t * 0.9 * fi - i.y * 1.4) + cos(t * 0.65 + i.x * 1.6)
          ) * 0.35;
          c += 1.0 / max(0.25, length(vec2(p.x / max(0.15, abs(sin(i.x + t))), p.y / max(0.15, abs(cos(i.y + t))))));
        }
        return clamp(pow(c * 0.085, 1.8), 0.0, 1.0);
      }

      void main() {
        float t = uTime + uSeed * 37.0;
        vec2 p = (vUv - 0.5) * 3.8;
        float vignette = smoothstep(2.2, 0.2, length(p));
        vec3 col = uBase * (0.65 + 0.35 * vignette);

        if (uFamily < 1.5 || (uFamily > 5.5 && uFamily < 6.5)) {
          // Aquatic caustics: Zen Pond, Betta Saga, Coral Ocean
          float caust = causticPattern(p * 1.2, t * 0.9);
          float ripple = 0.5 + 0.5 * sin(length(p) * 9.0 - t * 3.2);
          col += mix(uAccentA, uAccentB, ripple * 0.5) * caust * (0.55 + uWave * 0.85);
        } else if (uFamily > 1.5 && uFamily < 2.5) {
          // Dragons of Eden: breathing molten runes
          float ring = smoothstep(0.18, 0.02, abs(length(p) - 0.95 - 0.12 * sin(t * 2.0)));
          float pulse = 0.55 + 0.45 * sin(t * 2.8 + atan(p.y, p.x) * 4.0);
          col += mix(uAccentA, uAccentB, pulse) * (ring * 0.85 + 0.25 * pulse) * (1.0 + uWave * 0.9);
        } else if (uFamily > 2.5 && uFamily < 5.5) {
          // Retro TV / Arcade / 8-Bit: phosphor CRT scanlines + living pixel grid
          vec2 cell = floor(vUv * 12.0);
          float scan = 0.72 + 0.28 * sin(vUv.y * 90.0 - t * 10.0);
          float blink = step(0.62, hash21(cell + floor(t * 2.4)));
          col = mix(col, mix(uAccentA, uAccentB, hash21(cell)), 0.45 * blink + 0.25) * scan;
          col += uAccentA * (0.28 * uWave);
        } else if (uFamily > 8.5 && uFamily < 9.5) {
          // Cosmos / Nebula: swirling parallax nebula + twinkling stars
          float angle = atan(p.y, p.x) + length(p) * 1.15 - t * 0.35;
          float swirl = 0.5 + 0.5 * sin(angle * 3.0 + sin(length(p) * 4.0 - t));
          vec2 sc = floor(vUv * 18.0);
          float star = step(0.93, hash21(sc)) * (0.5 + 0.5 * sin(t * 4.5 + hash21(sc + 7.0) * 12.0));
          col += mix(uAccentA, uAccentB, swirl) * swirl * 0.65 + vec3(1.0, 0.97, 0.9) * star;
          col *= (1.0 + uWave * 0.65);
        } else {
          // Forest / Artifact / Peaks / Mischief / Pastry / Emblems: shimmering bioluminescent breath
          float caust = causticPattern(p * 0.95, t * 0.55);
          float breath = 0.5 + 0.5 * sin(t * 1.9 + p.x * 2.0);
          col += mix(uAccentA, uAccentB, breath) * (0.35 * caust + 0.18 * breath) * (1.0 + uWave * 0.8);
        }

        // Crisp subtle edge depth rim
        float rim = smoothstep(0.95, 1.55, max(abs(p.x), abs(p.y)));
        col *= (1.0 - 0.32 * rim);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/**
 * Computes Astra's radial typing wave impulse at a key's (x, z) board coordinates.
 * wave = exp(-((r - 9*tau)/0.65)^2) * exp(-3*tau)
 */
export function evaluateTypingWave(
  x: number,
  z: number,
  now: number,
  ripples: readonly TypingRipple[],
): number {
  let boost = 0;
  for (const r of ripples) {
    const tau = now - r.time;
    if (tau < 0 || tau > 2.2) continue;
    const dist = Math.hypot(x - r.x, z - r.z);
    const ring = (dist - 9.0 * tau) / 0.65;
    const amp = Math.exp(-(ring * ring)) * Math.exp(-3.0 * tau) * r.strength;
    boost += amp;
  }
  return Math.min(1.8, boost);
}

/**
 * Builds a genuinely alive, sculpted Jelly Keycap group for any of the 184 real collections:
 * - Loads the real Blender-sculpted Draco .glb archetype when available (scaled from mm to 19.05mm = 1u Keyconf coords)
 * - Simultaneously mounts a living procedural sculpted diorama + animated GLSL caustic floor + optical resin dome
 * - Animates smoothly at 60 fps according to the key's exact family motionEngine + reactive typing waves.
 */
export function createLivingJellyKeycap({
  variant,
  widthU,
  geometries,
  materials,
}: {
  variant: JellyKeyVariant;
  widthU: number;
  geometries: Set<THREE.BufferGeometry>;
  materials: Set<THREE.Material>;
}): LivingJellyInstance {
  const cap = new THREE.Group();
  cap.name = 'illustrative-artisan';
  cap.userData.jellyFamily = variant.familyId;
  cap.userData.jellyCollection = variant.collectionSlug;
  const w = Math.max(0.92, widthU - 0.08);
  const d = 0.92;
  const seed = variant.seed * 0.001;

  const baseMat = new THREE.MeshStandardMaterial({
    color: variant.baseColor,
    roughness: 0.36,
    metalness: 0.14,
  });
  materials.add(baseMat);

  const baseGeo = new RoundedBoxGeometry(w, 0.14, d, 3, 0.05);
  geometries.add(baseGeo);
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.position.y = 0.07;
  baseMesh.castShadow = baseMesh.receiveShadow = true;
  cap.add(baseMesh);

  // Animated GLSL caustic/living diorama floor inside the cavity
  const floorMat = createCausticFloorMaterial(variant);
  materials.add(floorMat);
  const floorGeo = new THREE.PlaneGeometry(w - 0.14, d - 0.14);
  geometries.add(floorGeo);
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0.145;
  cap.add(floorMesh);

  // Living interior miniature actors (animated at 60fps per family!)
  const interior = new THREE.Group();
  interior.name = 'living-interior';
  cap.add(interior);

  const accentA = new THREE.MeshPhysicalMaterial({
    color: variant.accentColors[0] ?? '#f04a18',
    roughness: 0.24,
    metalness: variant.familyId === 'dragons-of-eden' ? 0.35 : 0.08,
    clearcoat: 0.5,
    emissive: new THREE.Color(variant.accentColors[0] ?? '#f04a18'),
    emissiveIntensity:
      variant.familyId === 'retro-tv' ||
      variant.familyId === 'arcade-cabinets' ||
      variant.familyId === 'cosmos-nebula'
        ? 0.55
        : 0.12,
  });
  const accentB = new THREE.MeshPhysicalMaterial({
    color: variant.accentColors[1] ?? '#f6b822',
    roughness: 0.22,
    metalness: 0.25,
    emissive: new THREE.Color(variant.accentColors[1] ?? '#f6b822'),
    emissiveIntensity:
      variant.familyId === 'dragons-of-eden' ||
      variant.familyId === 'peaks-elements'
        ? 0.7
        : 0.18,
  });
  const accentC = new THREE.MeshStandardMaterial({
    color: variant.accentColors[2] ?? '#2d6a4f',
    roughness: 0.52,
  });
  materials.add(accentA);
  materials.add(accentB);
  materials.add(accentC);

  const swimmers: THREE.Object3D[] = [];
  const floaters: {
    obj: THREE.Object3D;
    baseY: number;
    phase: number;
    speed: number;
  }[] = [];

  // Family-specific sculpted interior actors (replaced/augmented seamlessly when Blender GLB loads!)
  const actorGeo = new THREE.CapsuleGeometry(0.055, 0.14, 6, 12);
  const finGeo = new THREE.ConeGeometry(0.055, 0.14, 6);
  const motesGeo = new THREE.OctahedronGeometry(0.028, 1);
  geometries.add(actorGeo);
  geometries.add(finGeo);
  geometries.add(motesGeo);

  const swimmerCount = Math.min(4, Math.max(1, Math.round(widthU)));
  for (let i = 0; i < swimmerCount; i++) {
    const actor = new THREE.Group();
    const body = new THREE.Mesh(actorGeo, i % 2 === 0 ? accentA : accentB);
    body.rotation.z = Math.PI / 2;
    body.scale.set(0.8, 1.0, 0.7);
    const tail = new THREE.Mesh(finGeo, i % 2 === 0 ? accentB : accentA);
    tail.rotation.z = -Math.PI / 2;
    tail.position.x = -0.14;
    tail.name = 'tail';
    actor.add(body, tail);
    actor.position.set(
      ((i + 0.5) / swimmerCount - 0.5) * (w - 0.35),
      0.3 + (i % 2) * 0.07,
      ((i % 2) - 0.5) * 0.22,
    );
    interior.add(actor);
    swimmers.push(actor);
  }

  // Rising micro-bubbles / ember sparks / bioluminescent spores / star motes
  const moteCount = Math.min(10, Math.max(4, Math.round(widthU * 4)));
  for (let i = 0; i < moteCount; i++) {
    const mote = new THREE.Mesh(motesGeo, i % 2 === 0 ? accentB : accentC);
    const px = (((i * 0.618 + seed) % 1) - 0.5) * (w - 0.24);
    const pz = (((i * 0.382 + seed * 1.7) % 1) - 0.5) * 0.62;
    const py = 0.2 + ((i * 0.27) % 0.28);
    mote.position.set(px, py, pz);
    interior.add(mote);
    floaters.push({
      obj: mote,
      baseY: py,
      phase: i * 1.37 + seed * 10,
      speed: 0.7 + (i % 4) * 0.28,
    });
  }

  // Crystal-clear sculpted optical resin shell (profile-aware height & curvature!)
  const shellHeight =
    variant.profile === 'Droplet'
      ? 0.56
      : variant.profile === 'SA'
        ? 0.58
        : variant.profile === 'Cherry'
          ? 0.42
          : 0.48;
  const shellRadius = variant.profile === 'Droplet' ? 0.16 : 0.11;
  const shellMat = createOpticalResinMaterial(
    variant.resinTint,
    variant.accentColors[0],
  );
  materials.add(shellMat);
  const shellGeo = new RoundedBoxGeometry(
    w - 0.04,
    shellHeight,
    d - 0.04,
    4,
    shellRadius,
  );
  geometries.add(shellGeo);
  const shellMesh = new THREE.Mesh(shellGeo, shellMat);
  shellMesh.name = 'translucent-resin-shell';
  shellMesh.position.y = 0.14 + shellHeight * 0.5;
  shellMesh.castShadow = false;
  cap.add(shellMesh);

  // Progressively hydrate real Blender-sculpted Draco .glb interior if built for this family!
  let glbMount: THREE.Group | null = null;
  if (
    variant.familyId === 'zen-pond' ||
    variant.familyId === 'dragons-of-eden' ||
    variant.familyId === 'retro-tv'
  ) {
    void loadJellyArchetypeGlb(variant.archetypeGlb).then((loaded) => {
      if (!loaded || !cap.parent) return;
      const clone = loaded.clone(true);
      // Blender script builds in real meters (1u = 0.01905 m); Keyconf scene uses 1u = 1.0 unit
      const scaleToKeyconf = 1.0 / 0.01905;
      clone.scale.setScalar(scaleToKeyconf);
      // Adjust X width ratio if loaded archetype width differs from target key width
      const nativeU = variant.familyId === 'zen-pond' ? 2.25 : 1.0;
      if (Math.abs(widthU - nativeU) > 0.05) {
        clone.scale.x *= widthU / nativeU;
      }
      // Replace opaque Blender Cycles shell with our real-time optical WebGL2 resin material
      clone.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          if (child.name.includes('ResinShell')) {
            child.material = shellMat;
            child.castShadow = false;
          } else {
            child.castShadow = true;
            child.receiveShadow = true;
          }
        }
      });
      // Hide fallback primitive shell & base once real Blender sculpt mounts cleanly
      baseMesh.visible = false;
      shellMesh.visible = false;
      glbMount = clone;
      cap.add(clone);
    });
  }

  const worldPos = new THREE.Vector3();

  return {
    group: cap,
    variant,
    worldPos,
    update(time: number, _dt: number, waveBoost: number) {
      const t = time + seed * 12.0;
      floorMat.uniforms.uTime.value = time;
      floorMat.uniforms.uWave.value = waveBoost;

      // Boost optical resin rim glow gently when a typing wave sweeps across this key
      shellMat.emissiveIntensity = 0.04 + waveBoost * 0.24;

      // Animate sculpted interior actors smoothly per family
      const rx = Math.max(0.12, (w - 0.36) * 0.42);
      const rz = 0.22;
      swimmers.forEach((actor, idx) => {
        const phase = t * (0.85 + idx * 0.18 + waveBoost * 0.6) + idx * 2.1;
        if (
          variant.familyId === 'zen-pond' ||
          variant.familyId === 'betta-saga' ||
          variant.familyId === 'coral-ocean'
        ) {
          // Figure-8 koi / betta swim + sinusoidal tail flex
          const nx = Math.sin(phase) * rx;
          const nz = Math.sin(phase * 2.0) * rz * 0.65;
          const dx = Math.cos(phase) * rx;
          const dz = Math.cos(phase * 2.0) * 2.0 * rz * 0.65;
          actor.position.x = nx;
          actor.position.z = nz;
          actor.position.y =
            0.3 + Math.sin(phase * 1.5) * 0.035 + waveBoost * 0.04;
          actor.rotation.y = Math.atan2(-dz, dx);
          const tail = actor.getObjectByName('tail');
          if (tail)
            tail.rotation.y = Math.sin(phase * 7.5) * (0.45 + waveBoost * 0.25);
        } else if (variant.familyId === 'dragons-of-eden') {
          // Coiled dragon breathing + orbital rise
          actor.rotation.y = phase * 0.55;
          actor.position.y = 0.31 + Math.sin(phase * 1.4) * 0.04;
          accentB.emissiveIntensity =
            0.55 + 0.35 * Math.sin(t * 3.1) + waveBoost * 0.9;
        } else if (
          variant.familyId === 'retro-tv' ||
          variant.familyId === 'arcade-cabinets' ||
          variant.familyId === 'eight-bit'
        ) {
          // Micro CRT/arcade pulse + gentle stepped voxel bob
          const stepped = Math.floor(t * 4.0) * 0.25;
          actor.position.y = 0.29 + Math.sin(stepped * 3.0 + idx) * 0.025;
          accentA.emissiveIntensity =
            0.45 + 0.25 * Math.sin(t * 9.0 + idx) + waveBoost * 0.7;
        } else {
          // Orbiting/breathing cosmos, forest spores, companions, artifacts
          actor.position.x = Math.cos(phase * 0.7) * rx * 0.7;
          actor.position.z = Math.sin(phase * 0.7) * rz * 0.7;
          actor.position.y =
            0.3 + Math.sin(phase * 1.3) * 0.04 + waveBoost * 0.03;
          actor.rotation.y = phase * 0.6;
        }
      });

      // Rising micro-bubbles / glowing embers / drifting bioluminescent spores
      for (const f of floaters) {
        const cycle = (time * f.speed * 0.28 + f.phase) % 1;
        f.obj.position.y = 0.18 + cycle * (shellHeight - 0.12);
        const s = Math.sin(cycle * Math.PI) * (0.85 + waveBoost * 0.45);
        f.obj.scale.setScalar(Math.max(0.001, s));
      }

      // Gently animate mounted Blender GLB interior meshes (koi swim / ember hover / CRT glow)
      if (glbMount) {
        glbMount.traverse((node) => {
          if (node.name.startsWith('Koi_')) {
            const p = t * 1.15 + node.id * 0.7;
            node.rotation.y = Math.sin(p) * 0.22;
            node.position.y += Math.sin(p * 2.0) * 0.00004;
          } else if (node.name === 'DE_Embers') {
            node.rotation.y = t * 0.65;
          } else if (node.name === 'TV_Sun') {
            node.scale.setScalar(
              1.0 + 0.12 * Math.sin(t * 3.5) + waveBoost * 0.18,
            );
          }
        });
      }
    },
  };
}

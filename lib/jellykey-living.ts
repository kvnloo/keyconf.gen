import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { jellyKeyFamilies, type JellyKeyVariant } from './jellykey-catalog.ts';
import { kit, paint, studioProbe } from './jelly-diorama.ts';
export type TypingRipple = {
  x: number;
  z: number;
  time: number;
  strength: number;
};
export function evaluateTypingWave(
  x: number,
  z: number,
  now: number,
  ripples: readonly TypingRipple[],
) {
  let boost = 0;
  for (const r of ripples) {
    const t = now - r.time;
    if (t < 0 || t > 2.2) continue;
    const d = (Math.hypot(x - r.x, z - r.z) - 9 * t) / 0.65;
    boost += Math.exp(-d * d - 3 * t) * r.strength;
  }
  return Math.min(1.8, boost);
}
let loader: GLTFLoader | undefined;
const cache = new Map<string, Promise<T.Group>>();
const scaledCrowns = new WeakMap<T.BufferGeometry, T.BufferGeometry>();
function inPitchUnits(g: T.BufferGeometry) {
  let scaled = scaledCrowns.get(g);
  if (!scaled) {
    const s = 1 / 0.01905;
    scaled = g.clone().scale(s, s, s);
    scaledCrowns.set(g, scaled);
  }
  return scaled;
}
export function loadJellyArchetypeGlb(path: string) {
  if (!loader)
    loader = new GLTFLoader().setDRACOLoader(
      new DRACOLoader()
        .setWorkerLimit(2)
        .setDecoderPath(new URL('draco/', document.baseURI).href),
    );
  const job =
    cache.get(path) ??
    loader
      .loadAsync(new URL(path, document.baseURI).href)
      .then((g) => g.scene)
      .catch((error) => {
        cache.delete(path);
        throw error;
      });
  cache.set(path, job);
  return job;
}
export type LivingJellyInstance = ReturnType<typeof createLivingJellyKeycap>;
export function createLivingJellyKeycap({
  variant,
  widthU,
  materials,
  macro = false,
}: {
  variant: JellyKeyVariant;
  widthU: number;
  materials: Set<T.Material>;
  geometries: Set<T.BufferGeometry>;
  macro?: boolean;
}) {
  const group = new T.Group();
  group.name = 'illustrative-artisan';
  group.userData.jellyFamily = variant.familyId;
  const accent =
    variant.accentColors[variant.editionIndex % variant.accentColors.length];
  const paintMat = paint(
    variant.seed,
    accent,
    jellyKeyFamilies.findIndex((f) => f.id === variant.familyId),
  );
  const shellMat = new T.MeshPhysicalMaterial({
    roughness: 0.024,
    ior: 1.54,
    clearcoat: 0.12,
    clearcoatRoughness: 0.03,
    color: new T.Color(...variant.resinTint).lerp(new T.Color(accent), 0.08),
    attenuationDistance: 0.6,
    attenuationColor: new T.Color(...variant.resinTint),
    transmission: macro ? 1 : 0,
    thickness: macro ? 0.34 : 0,
    transparent: !macro,
    opacity: macro ? 1 : 0.26,
    depthWrite: macro,
    emissive: accent,
  });
  // Reproject empty-shell radiance into adjacent Cycles views. The moving
  // miniature is refracted separately from the live transmission buffer.
  const field = { value: null as T.Texture | null };
  const angle = { value: 0 };
  const calibrated = macro && widthU === 1 && variant.profile === 'Droplet';
  const betta = calibrated && variant.familyId === 'betta-saga';
  const secondary = { value: null as T.Texture | null };
  shellMat.customProgramCacheKey = () =>
    betta ? 'betta-return' : calibrated ? 'studio' : 'standard';
  shellMat.onBeforeCompile = (shader) => {
    if (calibrated) {
      shader.uniforms.field = field;
      shader.uniforms.angle = angle;
      if (betta) shader.uniforms.secondary = secondary;
      shader.fragmentShader =
        (betta ? '#define BETTA_RETURN\nuniform sampler2D secondary;\n' : '') +
        studioProbe +
        shader.fragmentShader.replace(
          '#include <colorspace_fragment>',
          `
        vec3 glass=studioAt(vWorldPosition);
        // Return the strip's blue scatter through the lower optical path.
        float depthBand=smoothstep(.14,.24,vWorldPosition.y)*(1.-smoothstep(.32,.52,vWorldPosition.y));
        // Use the empty-field return for the base; a mirrored screen ray
        // would show moving fins through solid jade. Preserve socket contrast.
        float plinthReturn=smoothstep(.006,.019,glass.r);
        glass+=vec3(.003,.013,.031)*depthBand*(1.-fresnel)*plinthReturn;
        // An opaque actor intercepts the back-wall path, not the front glint.
        float cover=smoothstep(.042,.078,max(through.g,max(through.r,through.b)));
        float crown=smoothstep(.72,.95,worldN.y);
        vec3 front=glass*(.018+.08*crown)+max(glass-.48,0.)*.18*crown;
        glass=mix(glass,front,cover*smoothstep(.24,.58,abs(dot(dir,normal))));
        glass*=1.-.56*smoothstep(.54,.94,glass.r)*(1.-smoothstep(.0,.24,abs(worldN.y)))*smoothstep(.46,.67,abs(dot(dir,normal)));
        gl_FragColor.rgb=glass+gl_FragColor.rgb*(1.-glass);
        #include <colorspace_fragment>`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
        vec3 dir=normalize(vViewPosition);
        vec3 ray=refract(-dir,normal,1./1.54);
        vec3 worldN=inverseTransformDirection(normal,viewMatrix);
        vec3 hit=-vViewPosition+ray*mix(.56,.46,smoothstep(.4,.8,worldN.y));
        vec2 uvHit=.5+hit.xy/(-hit.z)*85./27.*vec2(transmissionSamplerSize.y/transmissionSamplerSize.x,1.);
        vec3 through=textureLod(transmissionSamplerMap,clamp(uvHit,.001,.999),0.).rgb;
        float fresnel=pow(1.-abs(dot(normal,dir)),5.);
        outgoingLight=through*exp(-vec3(.38,.14,.10)*length(hit+vViewPosition))*(1.-fresnel)*smoothstep(.11,.24,vWorldPosition.y);
        #include <opaque_fragment>`,
      );
      return;
    }
    if (macro)
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <transmission_pars_fragment>',
        T.ShaderChunk.transmission_pars_fragment
          .replace(
            'textureBicubic( transmissionSamplerMap, fragCoord.xy, lod )',
            'textureLod( transmissionSamplerMap, fragCoord.xy, 0.0 )',
          )
          .replace(
            'vec3 attenuatedColor = transmittance * transmittedLight.rgb;',
            `
          // Approximate one internal bounce at the polished substrate.
          vec2 reflected=vec2(refractionCoords.x, .745-refractionCoords.y);
          vec3 caustic=textureLod(transmissionSamplerMap,clamp(reflected,.001,.999),0.).rgb;
          float bounce=(1.-smoothstep(.19,.37,position.y))*(1.-abs(n.y));
          vec3 attenuatedColor=transmittance*(transmittedLight.rgb+caustic*bounce*.64);`,
          ),
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      vec3 R=reflect(-normalize(vViewPosition),normal);
      float strip=smoothstep(.943,.966,dot(R,normalize(vec3(.68,.75,-.55))))+smoothstep(.94,.962,dot(R,normalize(vec3(-.89,.11,-.55))));
      float grazing=1.-abs(dot(normalize(vViewPosition),normal));
      float edge=pow(grazing,5.);
      float window=(1.-smoothstep(.036,.054,abs(R.y-.76)))*smoothstep(.24,.32,abs(R.x));
      float rim=smoothstep(.93,.98,abs(R.x))*smoothstep(-.6,-.45,R.y);
      #ifdef USE_TRANSMISSION
        vec3 faceDir=inverseTransformDirection(normal,viewMatrix);
        vec3 localNormal=normalize(faceDir * mat3(modelMatrix));
        float corner=smoothstep(.15,.64,min(abs(localNormal.x),abs(localNormal.z)));
        float seam=smoothstep(.18,.39,abs(localNormal.y))*(1.-smoothstep(.73,.95,abs(localNormal.y)));
        float internal=clamp(corner+seam,0.,1.);
        vec2 uvRay=gl_FragCoord.xy/transmissionSamplerSize;
        vec2 reflectUV=.5+(uvRay-.5)*vec2(-.82,.91)+normal.xy*.09;
        vec3 inner=textureLod(transmissionSamplerMap,clamp(reflectUV,.001,.999),0.).rgb;
        outgoingLight=pow(max(outgoingLight,vec3(.0)),vec3(1.47,1.24,1.21))*vec3(.76,1.16,1.09);
        outgoingLight=mix(outgoingLight,inner*vec3(.7,1.,1.2),internal*.57);
        outgoingLight+=vec3(.08,.33,.37)*internal*(.13+.7*abs(R.x));
        outgoingLight+=vec3(.54,.84,1.)*smoothstep(.38,.72,grazing)*pow(abs(sin(R.y*8.+R.x*5.)),7.);
      #endif
      outgoingLight+=vec3(.67,.95,1.)*(strip*6.+edge*.71+window*.5+rim*1.1);
      #include <opaque_fragment>`,
    );
  };
  materials.add(shellMat);
  materials.add(paintMat);
  const height = { Droplet: 1, Cherry: 0.69, SA: 1.06, OEM: 0.82, Cubic: 0.9 }[
    variant.profile
  ];
  const ready =
    typeof document === 'undefined'
      ? Promise.resolve(false)
      : Promise.all([
          loadJellyArchetypeGlb(variant.archetypeGlb),
          loadJellyArchetypeGlb('models/jellykeys/crowns.glb'),
        ])
          .then(([scene, crowns]) => {
            if (!group.parent) return false;
            // GLTFLoader sanitizes periods in object.name, not userData.name.
            const blank = crowns.children.find(
              (child) => child.userData.name === `${variant.profile}_${widthU}`,
            );
            if (!(blank instanceof T.Mesh)) return false;
            const interior = new T.Mesh(kit(scene).actors, paintMat);
            interior.scale.x =
              (widthU - 0.06) / (variant.familyId === 'zen-pond' ? 2.19 : 0.94);
            paintMat.uniforms.height.value = height;
            // The blank is already modeled at its intended width. Keep the base full
            // height so the resin foot always seats on the same 2.8 mm shoulder.
            const shell = new T.Mesh(inPitchUnits(blank.geometry), shellMat);
            group.add(interior, shell);
            return true;
          })
          .catch(() => false);
  return {
    group,
    paintMat,
    field,
    secondary,
    betta,
    calibrated,
    angle,
    variant,
    worldPos: new T.Vector3(),
    ready,
    update(time: number, _dt: number, wave: number) {
      paintMat.uniforms.time.value = time;
      paintMat.uniforms.wave.value = wave;
      shellMat.emissiveIntensity = 0.014 + wave * 0.55;
      group.rotation.z = 0.036 * wave;
      group.position.y = -0.035 * wave;
    },
  };
}

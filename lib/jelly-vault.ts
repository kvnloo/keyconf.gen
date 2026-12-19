import * as T from 'three';
import { studioProbe } from './jelly-diorama.ts';
// Linear studio radiance. Long softboxes and black flags stay in world space.
function studio() {
  const pixels = new Float32Array(512 * 256 * 4);
  for (let y = 0; y < 256; y++)
    for (let x = 0; x < 512; x++) {
      const u = x / 512,
        v = y / 256;
      const strip =
        (u > 0.08 && u < 0.118 && v > 0.38 && v < 0.76) ||
        (u > 0.69 && u < 0.72 && v > 0.44 && v < 0.92);
      const canopy = u > 0.28 && u < 0.64 && v > 0.81 && v < 0.86;
      const rim = u > 0.39 && u < 0.66 && v > 0.5 && v < 0.56;
      const intensity = strip ? 54 : canopy ? 12 : rim ? 23 : 0.008;
      pixels.set(
        [0.74 * intensity, 0.96 * intensity, intensity, 1],
        (y * 512 + x) * 4,
      );
    }
  const t = new T.DataTexture(pixels, 512, 256, T.RGBAFormat, T.FloatType);
  t.mapping = T.EquirectangularReflectionMapping;
  t.needsUpdate = true;
  return t;
}
import { jellyKeyFamilies, type JellyKeyVariant } from './jellykey-catalog';
import { createLivingJellyKeycap } from './jellykey-living';
export const plate = (v: JellyKeyVariant) =>
  v.archetypeGlb.replace('.glb', '.webp');
export function view(canvas: HTMLCanvasElement, macro: boolean) {
  const r = new T.WebGLRenderer({ canvas, antialias: macro, alpha: true });
  r.setPixelRatio(Math.min(devicePixelRatio, macro ? 2 : 1.5));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(23, 1, 0.05, 80);
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 80);
  flat.position.z = 12;
  const env = macro ? studio() : null;
  const pm = env ? new T.PMREMGenerator(r) : null;
  const map = pm && env ? pm.fromEquirectangular(env) : null;
  if (map) {
    scene.environment = map.texture;
    const back = document.createElement('canvas');
    back.width = 960;
    back.height = 720;
    const ctx = back.getContext('2d')!;
    const light = ctx.createLinearGradient(0, 530, 960, 190);
    light.addColorStop(0, '#06171b');
    light.addColorStop(0.76, '#154049');
    light.addColorStop(1, '#73a4a8');
    ctx.fillStyle = light;
    ctx.fillRect(0, 0, 960, 720);
    ctx.scale(1, 0.36);
    const shade = ctx.createRadialGradient(455, 1540, 40, 455, 1540, 345);
    shade.addColorStop(0, '#010609ef');
    shade.addColorStop(1, '#01060900');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 960, 2000);
    scene.background = new T.CanvasTexture(back);
    scene.background.colorSpace = T.SRGBColorSpace;
    r.toneMapping = T.AgXToneMapping;
    scene.environmentIntensity = 1.05;
  }
  // Satin studio floor. Evaluate contact and the edge focus in switch space,
  // keeping the reflected softbox fixed in the room while the subject turns.
  const floor = macro
    ? new T.Mesh(
        new T.PlaneGeometry(100, 100),
        new T.ShaderMaterial({
          uniforms: {
            span: { value: 1 },
            inGlass: { value: false },
            field: { value: null },
            angle: { value: 0 },
            calibrated: { value: false },
          },
          vertexShader: `varying vec2 uvFloor;
      void main(){uvFloor=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
          fragmentShader:
            studioProbe +
            `uniform mat4 modelMatrix; varying vec2 uvFloor; uniform float span; uniform bool inGlass,calibrated;
      void main(){
        if(inGlass){gl_FragColor=vec4(.001,.005,.009,1.);return;}
        vec2 q=abs(uvFloor)-vec2(span*.5-.105,.395);
        float d=length(max(q,0.))+min(max(q.x,q.y),0.)-.079;
        vec3 w=(modelMatrix*vec4(uvFloor,0.,1.)).xyz;
        vec2 p=vec2(dot(w.xz,vec2(.91,-.41)),dot(w.xz,vec2(.41,.91)));
        float bank=exp(-pow(abs(p.x-1.38)*1.7,2.));
        float pool=exp(-length(p-vec2(.96,-.76))*.95);
        vec3 col=vec3(.004,.022,.027)+vec3(.003,.107,.14)*pool;
        col+=vec3(.63,.88,.9)*bank*smoothstep(-1.3,.6,p.y);
        col*=1.-.85*exp(-max(0.,d)*4.)*(1.-smoothstep(-.5,.8,p.x));
        float focus=exp(-pow(abs(d-.088)*13.,2.));
        col+=vec3(.09,.31,.35)*focus*(.05+.86*smoothstep(.43,.74,p.x)+.25*exp(-length(p-vec2(-.23,.61))*12.));
        col*=smoothstep(-.035,.026,d)*.9+.1;
        if(calibrated) col=mix(studioAt(w),col,smoothstep(.86,1.55,length(p)));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`,
        }),
      )
    : null;
  if (floor) {
    floor.onBeforeRender = () => {
      floor.material.uniforms.inGlass.value = Boolean(
        key?.calibrated && r.getRenderTarget(),
      );
    };
    floor.rotation.order = 'YXZ';
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.003;
  }
  let active = true,
    live = false,
    clock = 0,
    last = 0,
    frame = 0,
    turn = 0,
    selected = -1;
  const time = { value: 0 },
    hover = { value: -1 };
  const loader = new T.TextureLoader();
  const textures = new Map<string, T.Texture>();
  const materials = new Set<T.Material>();
  const groups: T.InstancedMesh[] = [];
  let key: ReturnType<typeof createLivingJellyKeycap> | undefined;
  let values: readonly JellyKeyVariant[] = [];
  let cols = 1,
    rows = 1;
  function render() {
    if (!active) return;
    time.value = clock;
    if (key) {
      const uniforms = key.paintMat.uniforms;
      uniforms.baked.value = Boolean(
        uniforms.transport.value?.image && uniforms.surface.value?.image,
      );
      if (uniforms.baked.value) canvas.dataset.baked = key.variant.id;
      key.update(clock, 0, 0);
      key.group.rotation.y = turn + clock * 0.44;
      key.angle.value = key.group.rotation.y;
      const calibrated = Boolean(
        key.calibrated &&
        key.field.value?.image &&
        (!key.betta || key.secondary.value?.image),
      );
      uniforms.field.value = key.field.value;
      uniforms.angle.value = key.angle.value;
      canvas.dataset.probe = String(calibrated);
      if (floor) {
        floor.material.uniforms.field.value = key.field.value;
        floor.material.uniforms.angle.value = key.angle.value;
        floor.material.uniforms.calibrated.value = calibrated;
        floor.rotation.y = key.group.rotation.y;
        floor.material.uniforms.span.value = key.variant.sizeU;
      }
    }
    r.render(scene, macro ? camera : flat);
    canvas.dataset.calls = String(r.info.render.calls);
    canvas.dataset.triangles = String(r.info.render.triangles);
  }
  function tick(now: number) {
    if (!active || !live) return;
    clock += last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    render();
    frame = requestAnimationFrame(tick);
  }
  function play(on: boolean) {
    live = on;
    last = 0;
    cancelAnimationFrame(frame);
    if (live) frame = requestAnimationFrame(tick);
    else render();
  }
  function texture(url: string) {
    const old = textures.get(url);
    if (old) return old;
    const t = loader.load(
      new URL(url, document.baseURI).href,
      render,
      undefined,
      () => {
        canvas.dataset.error = url;
      },
    );
    textures.set(url, t);
    return t;
  }
  function clear() {
    for (const g of groups) {
      g.geometry.dispose();
      g.dispose();
    }
    groups.length = 0;
    scene.clear();
    materials.forEach((m) => m.dispose());
    materials.clear();
    key = undefined;
  }
  function size() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    r.setSize(w, h, false);
    camera.aspect = w / h;
    const width = key?.variant.sizeU ?? 1;
    const d = Math.max(4.05, width * 2.42, ((width + 0.48) * 2.58) / (w / h));
    camera.position.set(0.34, 0.57, 0.75).normalize().multiplyScalar(d);
    camera.position.y += 0.39;
    camera.lookAt(0, 0.39, 0);
    camera.fov = 23;
    if (key?.calibrated) {
      camera.fov = T.MathUtils.radToDeg(2 * Math.atan(27 / 170));
      camera.position.set(28, 47, 62).multiplyScalar(1.21 / 19.05);
      camera.position.y += 7 / 19.05;
      camera.lookAt(0, 7 / 19.05, 0);
    }
    camera.updateProjectionMatrix();
    if (!macro && values.length) {
      cols = Math.max(1, Math.ceil(Math.sqrt((values.length * w) / h)));
      rows = Math.ceil(values.length / cols);
      flat.left = -cols / 2;
      flat.right = cols / 2;
      flat.top = rows / 2;
      flat.bottom = -rows / 2;
      flat.updateProjectionMatrix();
      const m = new T.Matrix4();
      for (const mesh of groups) {
        const ids: number[] = mesh.userData.ids;
        ids.forEach((i, j) => {
          const x = (i % cols) + 0.5 - cols / 2;
          mesh.setMatrixAt(
            j,
            m.makeTranslation(
              x,
              rows / 2 - Math.floor(i / cols) - 0.5,
              -2 * (x / cols) ** 2,
            ),
          );
        });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
      }
    }
    render();
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  function grid(items: readonly JellyKeyVariant[]) {
    clear();
    values = items;
    hover.value = -1;
    for (const f of jellyKeyFamilies) {
      const ids = items.flatMap((v, i) => (v.familyId === f.id ? [i] : []));
      if (!ids.length) continue;
      const g = new T.PlaneGeometry(0.97, 0.97, 2, 2);
      const data = ids.flatMap((i) => [
        items[i].seed % 997,
        i,
        items[i].sizeU,
        items[i].editionIndex,
      ]);
      g.setAttribute(
        'spec',
        new T.InstancedBufferAttribute(new Float32Array(data), 4),
      );
      const url = plate(items[ids[0]]);
      const m = new T.ShaderMaterial({
        uniforms: {
          time,
          hover,
          photo: { value: texture(url) },
          passes: { value: texture(url.replace('.webp', '-passes.webp')) },
        },
        vertexShader: `attribute vec4 spec;varying vec4 info;varying vec2 v;uniform float time,hover;
 void main(){v=uv;info=spec;vec3 p=position;p.y+=.031*sin(time*1.8+spec.x);p.xy*=hover==spec.y?1.1:.96;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(p,1.);}`,
        fragmentShader: `varying vec2 v;varying vec4 info;uniform sampler2D photo,passes;uniform float time,hover;
 void main(){vec2 uv=(v-.5)*vec2(.76,1.)+.5;float depth=texture2D(passes,(uv+vec2(1.,1.))/vec2(3.,2.)).r;
 float t=1.65*time+info.x;uv.x+=.018*sin(t+v.y*4.)*(1.-depth);
 vec3 col=texture2D(photo,uv).rgb;vec3 hue=.84+.27*cos(vec3(0.,2.,4.)+info.w*2.1+info.x*.012);
 float sheen=pow(max(0.,cos(t+v.x*6.+v.y*2.)),8.);col=col*hue*(.94+.18*sin(t))+.11*sheen;
 if(info.y==hover)col+=.17;gl_FragColor=vec4(col,1.);}`,
      });
      materials.add(m);
      const mesh = new T.InstancedMesh(g, m, ids.length);
      mesh.userData.ids = ids;
      scene.add(mesh);
      groups.push(mesh);
    }
    canvas.dataset.instances = String(items.length);
    size();
  }
  function inspect(v: JellyKeyVariant) {
    clear();
    clock = 0;
    turn = 0;
    canvas.dataset.loaded = 'loading';
    key = createLivingJellyKeycap({
      variant: v,
      widthU: v.sizeU,
      materials,
      geometries: new Set(),
      macro: true,
    });
    const current = key;
    if (current.calibrated) {
      const field = texture('models/jellykeys/droplet-field.webp');
      field.colorSpace = T.SRGBColorSpace;
      current.field.value = field;
      if (current.betta) {
        const secondary = texture('models/jellykeys/betta-return.webp');
        secondary.colorSpace = T.SRGBColorSpace;
        current.secondary.value = secondary;
      }
      // Only the primary view sees the polished surface. Projecting the
      // studio inside the transmission pass would duplicate its reflection.
      current.paintMat.onBeforeRender = (renderer) => {
        current.paintMat.uniforms.plinth.value = Boolean(
          field.image && !renderer.getRenderTarget(),
        );
      };
    }
    // GLTFLoader uses upper-left UVs. Keep these textures scoped to this vault.
    const light = texture(plate(v).replace('.webp', '-light.webp'));
    const surface = texture(plate(v).replace('.webp', '-surface.webp'));
    light.flipY = surface.flipY = false;
    light.colorSpace = T.SRGBColorSpace;
    current.paintMat.uniforms.transport.value = light;
    current.paintMat.uniforms.surface.value = surface;
    if (floor) scene.add(floor);
    scene.add(key.group);
    size();
    void key.ready.then((ok) => {
      if (!active || key !== current) return;
      canvas.dataset.loaded = ok ? v.id : 'failed';
      render();
    });
  }
  function locate(e: PointerEvent | MouseEvent) {
    const b = canvas.getBoundingClientRect();
    selected =
      Math.floor(((e.clientX - b.left) * cols) / b.width) +
      cols * Math.floor(((e.clientY - b.top) * rows) / b.height);
    hover.value = selected;
    render();
    return values[selected];
  }
  function move(e: PointerEvent) {
    if (macro) {
      if (e.buttons) {
        turn += e.movementX * 0.016;
        render();
      }
    } else locate(e);
  }
  canvas.addEventListener('pointermove', move);
  return {
    play,
    inspect,
    grid,
    locate,
    dispose() {
      active = false;
      observer.disconnect();
      canvas.removeEventListener('pointermove', move);
      cancelAnimationFrame(frame);
      clear();
      textures.forEach((t) => t.dispose());
      if (scene.background instanceof T.Texture) scene.background.dispose();
      map?.dispose();
      floor?.geometry.dispose();
      floor?.material.dispose();
      pm?.dispose();
      env?.dispose();
      r.dispose();
    },
  };
}

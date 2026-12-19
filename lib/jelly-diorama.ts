import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Flatten Blender transforms once, preserving semantic actor IDs per vertex.
const kits = new WeakMap<
  T.Group,
  { shell: T.BufferGeometry; actors: T.BufferGeometry }
>();
export function kit(scene: T.Group) {
  const cached = kits.get(scene);
  if (cached) return cached;
  scene.updateMatrixWorld(true);
  const parts: T.BufferGeometry[] = [];
  let shell: T.BufferGeometry | undefined;
  scene.traverse((node) => {
    if (!(node instanceof T.Mesh)) return;
    const g: T.BufferGeometry = node.geometry
      .clone()
      .applyMatrix4(node.matrixWorld)
      .scale(1 / 0.01905, 1 / 0.01905, 1 / 0.01905);
    if (node.name.includes('ResinShell')) {
      shell = g;
      return;
    }
    for (const attr of Object.keys(g.attributes))
      if (!['position', 'normal'].includes(attr)) g.deleteAttribute(attr);
    if (!g.attributes.normal) g.computeVertexNormals();
    const m = node.material as T.MeshStandardMaterial;
    const color = m.color
      .clone()
      .add(m.emissive.clone().multiplyScalar(m.emissiveIntensity * 0.5));
    const code =
      [
        /Koi|Betta|Veil/i,
        /Mote|Ember|Spark/i,
        /Leaf|Branch/,
        /Rune|Shard|Relic|Prism|Ring/,
        /Screen|Window|Sun|Fissure/,
        /Curl|Face|Tail|Eye|Ear|Berry|Stick/,
      ].findIndex((re) => re.test(node.name)) + 1;
    const data = new Float32Array(g.attributes.position.count * 4);
    for (let i = 0; i < data.length; i += 4)
      data.set([color.r, color.g, color.b, code], i);
    g.setAttribute('pigment', new T.BufferAttribute(data, 4));
    parts.push(g.index ? g.toNonIndexed() : g);
  });
  const actors = mergeGeometries(parts);
  if (!actors || !shell) throw Error('Incomplete Blender kit');
  const result = { shell, actors };
  kits.set(scene, result);
  return result;
}
export function paint(seed: number, accent: string, family: number) {
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      wave: { value: 0 },
      height: { value: 1 },
      phase: { value: seed % 997 },
      tint: { value: new T.Color(accent) },
      family: { value: family },
    },
    vertexShader: `
 attribute vec4 pigment;uniform float time,phase,wave,family,height; varying vec3 n,c,p;
 void main(){p=position;c=pigment.rgb;n=normalMatrix*normal;
 float t=time*(1.4+.066*family)+phase; float a=pigment.a;
 if(a==1.){p.x+=.043*sin(t);p.z+=.04*sin(2.*t)+(.016+wave*.02)*sin(4.*t+16.*p.x);}
 if(a==2.){p.y+=.057*sin(t+12.*p.x)*(family==10.?-1.:1.);c*=1.3+sin(3.*t+43.*p.z)+wave*3.;}
 if(a==3.)p.x+=.035*sin(t+p.y*3.)*smoothstep(.19,.65,p.y);
 if(a==4.){p.y+=.022*sin(t+p.z*7.);c*=1.3+.66*sin(t*2.+p.x*17.)+wave;}
 if(a==5.)c*=1.25+.7*sin(p.y*190.-time*15.)+wave;
 if(a==6.)p.y+=.013*sin(t)*smoothstep(.16,.56,p.y);
 float foot=2.8/19.05;
 p.y+=max(0.,p.y-foot)*(height-1.)*1.28;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `
 uniform vec3 tint;uniform float time,phase,wave;varying vec3 n,c,p;
 void main(){vec3 N=normalize(n); float l=max(0.,dot(N,normalize(vec3(-.4,.8,.6))));
 float u=time*2.+phase;float caust=pow(.5+.5*sin(p.x*23.+sin(u+p.z*21.)*2.+u),7.);
 vec3 col=c*(.37+l*1.19)+pow(max(0.,dot(N,normalize(vec3(-.45,.55,1.)))),26.)*.37;
 col+=tint*(.008+.028*caust+wave*.54)*(.22+1.-smoothstep(.15,.31,p.y))*smoothstep(.13,.15,p.y);
 col*=.38+.62*smoothstep(.10,.155,p.y);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
}

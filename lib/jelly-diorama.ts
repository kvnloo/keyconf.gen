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
      if (!['position', 'normal', 'uv'].includes(attr)) g.deleteAttribute(attr);
    if (!g.attributes.normal) g.computeVertexNormals();
    const m = node.material as T.MeshStandardMaterial;
    const color = m.color
      .clone()
      .add(m.emissive.clone().multiplyScalar(m.emissiveIntensity * 0.5));
    const code =
      [
        /Koi|Betta|Veil/i,
        /Mote|Ember|Spark|bubbles/i,
        /Leaf|Branch/,
        /Rune|Shard|Relic|Prism/,
        /Screen|Window|Sun|Fissure/,
        /Curl|Face|Tail|Ear|Berry|Stick|DragonBody/,
        /Eye/,
        /Planet|Ring/,
        /Petal|lotus|lily_pad/,
      ].findIndex((re) => re.test(node.name)) + 1;
    // Preserve each Blender part's pivot before combining draw calls.
    g.computeBoundingBox();
    const center = g.boundingBox!.getCenter(new T.Vector3());
    const pivots = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < pivots.length; i += 3) center.toArray(pivots, i);
    g.setAttribute('pivot', new T.BufferAttribute(pivots, 3));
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
// Empty studio transfer: reproject real surfaces into neighbouring views.
export const studioProbe = `uniform sampler2D field; uniform float angle;
vec3 probe(vec3 w,float index,float delta){
 float s=sin(delta),c=cos(delta);
 w.xz=mat2(c,-s,s,c)*w.xz;
 vec3 axis=normalize(vec3(28.,47.,62.));
 vec3 right=normalize(cross(vec3(0.,1.,0.),axis));
 vec3 up=cross(axis,right);
 vec3 q=w*19.05-vec3(0.,7.,0.);
 float z=length(vec3(28.,47.,62.))*1.21-dot(q,axis);
 vec2 uv=.5+vec2(dot(q,right),dot(q,up))*85./(z*vec2(36.,27.));
 vec2 offset=vec2(mod(index,4.),3.-floor(mod(index,16.)/4.));
 vec2 st=(offset+clamp(uv,.002,.998))*.25;
 vec3 direct=texture2D(field,st).rgb;
 #ifdef BETTA_RETURN
 // The same shell is present in both bakes. Retain its native caustics
 // and only add the signed difference due to secondary actor paths.
 vec2 tile=vec2(mod(index,8.),7.-floor(mod(index,64.)/8.));
 vec3 bounced=texture2D(secondary,(tile+clamp(uv,.003,.997))*.125).rgb;
 vec3 blank=textureLod(field,st,1.).rgb;
 vec3 change=bounced-blank;
 float mask=1.-smoothstep(.035,.20,max(blank.r,bounced.r));
 return max(vec3(0.),direct+change*mask);
 #else
 return direct;
 #endif
}
vec3 studioAt(vec3 w){
 float stepAngle=6.28318530718/64.;
 float index=angle/stepAngle,f=fract(index);
 return mix(probe(w,floor(index),-f*stepAngle),probe(w,floor(index)+1.,(1.-f)*stepAngle),f);
}\n`;
export function paint(seed: number, accent: string, family: number) {
  return new T.ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      wave: { value: 0 },
      height: { value: 1 },
      phase: { value: seed % 997 },
      tint: { value: new T.Color(accent) },
      family: { value: family },
      transport: { value: null },
      surface: { value: null },
      baked: { value: false },
      field: { value: null },
      angle: { value: 0 },
      plinth: { value: false },
    },
    vertexShader: `
 attribute vec3 pivot;attribute vec4 pigment;uniform float time,phase,wave,family,height; varying vec3 n,c,p;varying float display;
 varying vec2 atlas;
 void main(){atlas=uv;p=position;c=pigment.rgb;n=normalMatrix*normal;
 float t=time*(1.4+.066*family)+phase; float a=pigment.a;
 display=0.;
 float id=dot(pivot,vec3(17.,29.,43.));
 if(a==1.){
   if(family==1.){
     t=time*1.466+.17*sin(phase)*sin(time);
     float fan=1.-smoothstep(-.19,-.13,p.x);
     p.xy=vec2(.04,.425)+(p.xy-vec2(.04,.42))*vec2(.91,mix(1.03,.78,fan));
     p.z*=1.-.16*fan;
   }
   p.x+=(.043+.025*wave)*sin(t);
   p.z+=.04*sin(2.*t)+(.016+wave*.02)*sin(4.*t+16.*p.x);
   if(family==0.) p.y+=.012*cos(t+6.*p.z);
   else p.y+=.014*sin(3.*t-18.*p.x)*smoothstep(.0,.28,abs(p.x));
 }
 if(a==2.){
   if(family==1.) p=pivot+(p-pivot)*.91;
   float age=fract(id+time*(family==2.?.52:family==10.?.16:.23));
   float fade=smoothstep(0.,.12,min(age,1.-age));
   if(family==8.){p.xz+=.035*vec2(sin(t+id),cos(.78*t+id));p.y+=.03*sin(id+t*.7);}
   else if(family==9.){p=pivot+fade*(p-pivot);p.x+=(age-.5)*.26;p.y-=(age-.5)*.09;c*=2.*fade;}
   else if(family==7.){p.x+=.06*sin(id+t*.46);p.z+=.025*cos(t+id);}
   else if(family==2.||family==6.||family==10.||family==12.){
     p=pivot+fade*(p-pivot);p.y+=.18+.25*(family==10.?1.-age:age)-pivot.y;
     p.x+=(.014+wave*.015)*sin(age*7.+id);
     if(family==2.) c+=vec3(1.,.19,.01)*fade*(1.+3.*wave);
     if(family==12.)p.x+=age*.024*sin(t+id);
   }else p.y+=.034*sin(t+id);
   c*=1.3+sin(3.*t+id)+wave*3.;
 }
 if(a==3.)p.x+=(.035+wave*.01)*sin(t+p.y*3.+(family==6.?p.z*6.:0.))*smoothstep(.19,.65,p.y);
 if(a==4.){
   if(family==7.||family==9.)p.y+=.022*sin(t+id);
   if(family==13.)c+=vec3(.8,.61,.25)*pow(max(0.,cos(13.*p.x-2.*t)),20.);
   c*=1.3+.66*sin(t*2.+p.x*17.)+wave;
 }
 if(a==5.){
   if(family==3.||family==4.)display=1.;
   if(family==5.)c*=.7+step(.3,sin(id+floor(time*3.)));
   if(family==10.)c*=1.3+.75*sin(t+9.*p.x);
   c*=1.25+wave;
 }
 if(a==6.||a==7.){
   p.y+=.013*sin(t)*smoothstep(.16,.56,p.y);
   if(a==7.)p.y-=(position.y-pivot.y)*.93*(1.-smoothstep(.01,.095,abs(mod(time+phase,3.7)-1.)));
   if(family==4.)p.x+=(p.y-pivot.y)*.23*sin(2.*t);
   if(family==12.)c+=.17*pow(max(0.,cos(t+15.*p.x)),16.);
 }
 if(a==8.){float angle=.26*sin(t*.4);mat2 orbit=mat2(cos(angle),sin(angle),-sin(angle),cos(angle));p.xz=orbit*p.xz;vec3 v=normal;v.xz=orbit*v.xz;n=normalMatrix*v;}
 if(a==9.)p.y+=.009*sin(t+id);
 float foot=2.8/19.05;
 p.y+=max(0.,p.y-foot)*(height-1.)*1.28;
 gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader:
      studioProbe +
      `uniform mat4 modelMatrix; uniform bool plinth;
 varying vec2 atlas;uniform sampler2D transport,surface;uniform bool baked;
 uniform vec3 tint;uniform float time,phase,wave,family;varying vec3 n,c,p;varying float display;
 void main(){vec3 N=normalize(n); float l=max(0.,dot(N,normalize(vec3(-.4,.8,.6))));
 float u=time*2.+phase;float caust=pow(.5+.5*sin(p.x*23.+sin(u+p.z*21.)*2.+u),7.);
 vec3 col=c*(.37+l*1.19)+pow(max(0.,dot(N,normalize(vec3(-.45,.55,1.)))),26.)*.37;
 if(baked){
   vec3 data=texture2D(surface,atlas).rgb;
   vec3 light=texture2D(transport,atlas).rgb;
   float gloss=pow(max(0.,dot(N,normalize(vec3(-.42,.64,.74)))),mix(140.,9.,data.r));
   col=mix(col,light,.58)+gloss*(1.-data.r)*.32;
   col+=c*(data.b*(.35+.14*sin(u))+.07*caust*(1.-data.g));
 }
 col+=tint*(.008+.028*caust+wave*.54)*(.22+1.-smoothstep(.15,.31,p.y))*smoothstep(.13,.15,p.y);
 col*=.38+.62*smoothstep(.10,.155,p.y);
 if(baked && family==1.){
   // The optical field already contains the polished plinth. Avoid a second
   // caustic layer and preserve saturated pigment under the broad strip.
   if(p.y<.151) col=c*(.04+.18*l*l)+vec3(.002,.009,.019)*(.75+.25*caust);
   else {
     vec3 pigmentLight=c*(.09+.60*l);
     if(c.g>c.r && c.b<.55) pigmentLight*=vec3(.14,.94,.79);
     float rim=pow(1.-abs(N.z),3.);
     col=pigmentLight+.025*texture2D(transport,atlas).rgb+
        .58*pow(max(0.,dot(N,normalize(vec3(.36,.63,.69)))),320.)+
        .21*pow(max(0.,dot(N,normalize(vec3(-.51,.58,.76)))),240.)+rim*.025;
     if(c.b>.55) col+=vec3(.48,.43,.42)*(.55+.45*l);
     if(c.g>c.r && c.b<.55){
       // Long softbox above the body and two pin lights near the lens.
       // Evaluate their footprints on the reflected view, not a diffuse ramp.
       vec3 R=reflect(vec3(0.,0.,-1.),N);
       vec2 box=(R.xy-vec2(-.48,.82))/vec2(.27,.055);
       float strip=exp(-dot(box,box))*smoothstep(-.2,.2,R.z);
       float pins=pow(max(0.,dot(R,normalize(vec3(.18,.15,1.)))),64.)+
                  pow(max(0.,dot(R,normalize(vec3(.20,-.29,1.)))),78.);
       col=pigmentLight*vec3(.08,.98,1.)+vec3(.0,.031,.037)+
           vec3(.69,.91,1.)*(strip*.48+pins*.65)+rim*.02;
     }
   }
 }
 if(display>.5){float scan=.87+.13*sin(580.*p.y-time*14.);float sweep=fract(p.y*3.-time*.38);col=col*scan+tint*.32*exp(-35.*sweep);}
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 if(plinth && p.y<.15)gl_FragColor.rgb=studioAt((modelMatrix*vec4(p,1.)).xyz);
 #include <colorspace_fragment>
 }`,
  });
}

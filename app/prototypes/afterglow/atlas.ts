import * as T from "three";
import { regions } from "./data";
export function atlas(buffer: ArrayBuffer) {
  const view = new DataView(buffer),
    meshes: T.Mesh<T.BufferGeometry, T.ShaderMaterial>[] = [];
  let i = 0;
  function uint() {
    i += 4;
    return view.getUint32(i - 4, true);
  }
  while (i < buffer.byteLength) {
    const id = meshes.length;
    const name = new TextDecoder()
      .decode(new Uint8Array(buffer, i, 32))
      .replace(/\0/g, "");
    if (name !== regions[id][0].toLowerCase().replaceAll(" ", "-"))
      throw Error("Unexpected mesh");
    i += 32;
    const count = uint(),
      triangles = uint();
    const p = new Float32Array(count * 3),
      n = new Float32Array(count * 3),
      ao = new Float32Array(count);
    for (let j = 0; j < count; j++) {
      for (let k = 0; k < 3; k++) {
        p[j * 3 + k] = view.getInt16(i + k * 2, true) / 250;
        n[j * 3 + k] = view.getInt8(i + 6 + k) / 127;
      }
      ao[j] = view.getUint8(i + 9) / 255;
      i += 10;
    }
    const indices = new Uint32Array(triangles * 3);
    for (let j = 0; j < indices.length; j++) indices[j] = uint();
    const geo = new T.BufferGeometry();
    geo.setIndex(new T.BufferAttribute(indices, 1));
    geo.setAttribute("position", new T.BufferAttribute(p, 3));
    geo.setAttribute("normal", new T.BufferAttribute(n, 3));
    geo.setAttribute("ao", new T.BufferAttribute(ao, 1));
    const mat = new T.ShaderMaterial({
      uniforms: {
        time: { value: 0 },
        activity: { value: 0 },
        opacityFactor: { value: 1 },
        part: { value: id },
        accent: { value: new T.Color() },
        tissue: { value: new T.Color() },
        shadowTint: { value: new T.Color() },
      },
      vertexShader: `attribute float ao;varying float a; varying vec3 v,p;
void main(){a=ao;v=normalMatrix*normal;p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying float a;varying vec3 v,p;
uniform float time,activity,opacityFactor,part;
uniform vec3 accent,tissue,shadowTint;
float hash(vec3 q){q=fract(q*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec3 q){vec3 f=fract(q);q=floor(q);f=f*f*(3.-2.*f);
return mix(mix(mix(hash(q),hash(q+vec3(1,0,0)),f.x),mix(hash(q+vec3(0,1,0)),hash(q+vec3(1,1,0)),f.x),f.y),mix(mix(hash(q+vec3(0,0,1)),hash(q+vec3(1,0,1)),f.x),mix(hash(q+vec3(0,1,1)),hash(q+1.),f.x),f.y),f.z);}
void main(){
float grain=noise(p*2.7),marble=noise(p*.12+noise(p*.4)*.24);
float folds=part==4.?sin(p.y*3.8+noise(p*.1)*10.):0.;
vec3 N=normalize(v+vec3(grain-.5,marble-.5+folds*.6,0.)*.22);
vec3 L=normalize(vec3(-.42,.84,.58));
float light=.24+.82*max(0.,dot(N,L))+.18*max(0.,-N.x);
float spec=pow(max(0.,dot(N,normalize(L+vec3(0,0,1)))),22.)*.23;
float rim=pow(1.-max(0.,N.z),3.)*.17;
float shade=pow(.16+.84*a,1.55);
float vessel=1.-smoothstep(.0,.024,abs(marble-.54));
vec3 base=mix(shadowTint,tissue,.34+.56*a+.18*marble-.15*vessel);
float phase=dot(p,vec3(cos(part*2.),sin(part*2.),sin(part+.6)))*.22;
float r=length(p-vec3(0.,20.,-10.));
if(part==0.)phase=p.y*.35;
if(part==1.)phase=(p.x+p.z)*.25;
if(part==2.)phase=p.z*.25+sin(p.y*.28);
if(part==3.)phase=r*.5;
if(part==4.)phase=p.y*.7+folds;
if(part==5.)phase=-p.y*.42;
if(part==6.)phase=p.z*.5+abs(p.x)*.25;
if(part==7.)phase=length(abs(p)-vec3(23.,5.,4.))*.68;
if(part==8.)phase=abs(p.x)*.19+abs(p.y)*.15;
if(part==9.)phase=atan(p.y-18.,p.z)*4.;
float wave=pow(.5+.5*cos(phase-time*(2.5+part*.42)+marble*3.),4.);
float pulse=activity*(.52+.42*wave+.06*sin(time*4.));
vec3 color=mix(base,accent,pulse)*light*shade*(.86+.22*grain+.12*folds)+vec3(spec+rim)*a+accent*pulse*(.25+.65*wave);
gl_FragColor=vec4(color,opacityFactor);
#include <colorspace_fragment>
}`,
    });
    const mesh = new T.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(0, -24, 10);
    meshes.push(mesh);
  }
  return meshes;
}

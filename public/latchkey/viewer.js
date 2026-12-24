'use strict';
/* Walkthrough of the apartment.
   Light is computed ahead of time in Blender and stored in light_*.jpg; this file adds what
   changes with the viewpoint: reflections, mirrors, the window view and the camera exposure.
   Units are metres, Y is up, the window wall is towards -Z. */
{
const $ = id => document.getElementById(id);
const canvas = $('view'), params = new URLSearchParams(location.search);
const fail = text => { $('msg').textContent = text; $('track').hidden = true; };

const VERT = `
#ifdef BRUSH
varying vec3 vT; // direction of the brushed lines, turning along with a moving part
#endif
attribute vec2 lmuv; varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec2 vL;
void main(){
  #ifdef BRUSH
    vT = mat3(modelMatrix)*(abs(normal.y)>.8 ? vec3(1.,0.,0.) : normalize(cross(vec3(0.,1.,0.),normal)));
  #endif
  vec4 w = modelMatrix*vec4(position,1.); vP = w.xyz; vN = mat3(modelMatrix)*normal; vUv = uv; vL = lmuv; gl_Position = projectionMatrix * viewMatrix * w; }`;

const COMMON = `
precision highp sampler3D;
uniform int uMode;            // 0 screen, 1 linear light (reflections), 2 light meter
uniform float uExposure, uSeed, uViewGain;
uniform sampler3D uLut;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q, q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec4 finish(vec3 c, float a){
  if(uMode==1) return vec4(min(c,vec3(30.)), a);
  if(uMode==2){ float l = dot(c, vec3(.2126,.7152,.0722)); return vec4(vec3(clamp((log2(l+1e-4)+10.)/18.,0.,1.)),1.); }
  vec3 t = (log2(max(c*uExposure,vec3(1e-6)))+10.)/17.;
  vec3 o = texture(uLut, clamp(t,0.,1.)*(31./32.)+.5/32.).rgb;
  float n = hash(gl_FragCoord.xy+uSeed)+hash(gl_FragCoord.yx+uSeed+17.3)-1.;
  return vec4(o + n*.0085, 1.);
}`;

const FRAG = `
${COMMON}
#ifdef BRUSH
varying vec3 vT;
#endif
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec2 vL;
#ifdef GLOW
uniform sampler2D uGlowTex; uniform float uOn; uniform vec3 uGlow; // a screen or lamp that can be switched on
#endif
#ifdef LIGHT2
uniform sampler2D uLight2; uniform float uOpen; // light with the item opened
#endif
#ifdef SHADE
uniform sampler2D uShade, uShade1, uShade2, uShade3; uniform float uOut, uOut1, uOut2, uOut3; uniform vec3 uShadeK, uShadeK1, uShadeK2, uShadeK3; // shadow of an item that can move, in stops: red where it starts, green where it ends
#endif
#ifdef LAMP0
uniform sampler2D uLampTex0; uniform vec3 uLampK0; uniform float uLampOn0; // light from a lamp that can be switched on, added to the daylight
#endif
#ifdef LAMP1
uniform sampler2D uLampTex1; uniform vec3 uLampK1; uniform float uLampOn1;
#endif
uniform vec3 uColor, uLightK; uniform float uRough, uMetal, uSpec, uNs, uEmit;
uniform sampler2D uTex, uNrm, uLight, uPlanar; uniform samplerCube uEnv; uniform mat4 uPlanarM; uniform vec3 uPlanarEye;
uniform vec3 uBoxMin, uBoxMax, uProbe; uniform vec4 uClip; uniform float uSpecOn, uMain, uBrush; uniform vec2 uTexelY;
vec3 srgb(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c)); }
vec3 boxDir(vec3 r){
  vec3 a = (uBoxMax-vP)/r, b = (uBoxMin-vP)/r, m = max(a,b);
  return vP + r*max(min(min(m.x,m.y),m.z),0.) - uProbe;
}
vec3 envAt(vec3 d, float rough){ return textureLod(uEnv, d, clamp(8.2+1.45*log2(max(rough,.004)),0.,8.)).rgb; }
vec2 brdf(float r, float nv){ vec4 c = r*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04); float a = min(c.x*c.x, exp2(-9.28*nv))*c.x+c.y; return vec2(-1.04,1.04)*a+c.zw; }
// is there a solid wall between the eye and this point? (hidden rooms seen edge-on can bleed through as a dashed line)
bool walled(vec3 e, vec3 p){
  if(uBoxMax.x<-.05) p.xz = clamp(p.xz,uBoxMin.xz,uBoxMax.xz); // hall, bath, kitchen: on a sliver the position overshoots its own room
  vec3 d = p-e;
  if((e.x+.05)*(p.x+.05)<0.){ vec3 h = e+d*((-.05-e.x)/d.x); float y = -h.z; if(y>1.40&&!(y>5.31&&y<6.08&&h.y<2.08)) return true; }
  if((e.z+1.42)*(p.z+1.42)<0.){ vec3 h = e+d*((-1.42-e.z)/d.z); if(h.x<-.06&&!(h.x>-1.28&&h.x<-.43&&h.y<2.1)) return true; }
  if((e.z+3.11)*(p.z+3.11)<0.){ vec3 h = e+d*((-3.11-e.z)/d.z); if(h.x<-.06&&!(h.x>-1.29&&h.x<-.52&&h.y<2.1)) return true; }
  if((e.z+4.6)*(p.z+4.6)<0.){ vec3 h = e+d*((-4.6-e.z)/d.z); if(h.x<-.06) return true; }
  return false; }
void main(){
  if(dot(uClip.xyz,vP)<uClip.w) discard;
  if(uMode==0&&walled(cameraPosition,vP)) discard;
  vec3 V = normalize(cameraPosition-vP), Ng = normalize(vN), N = Ng;
  vec3 col = uColor; float rough = uRough;
  #ifdef TEX
    col = srgb(texture2D(uTex, vUv).rgb);
  #endif
  #ifdef NRM
    vec3 t = texture2D(uNrm, vUv).xyz;
    #ifdef RTEX
      rough = t.z;
    #endif
    vec2 xy = (t.xy*2.-1.)*uNs;
    vec3 q0 = dFdx(vP), q1 = dFdy(vP); vec2 s0 = dFdx(vUv), s1 = dFdy(vUv);
    vec3 a = cross(q1,Ng), b = cross(Ng,q0); vec3 T = a*s0.x+b*s1.x, B = a*s0.y+b*s1.y;
    float d = max(dot(T,T),dot(B,B));
    if(d>0.) N = normalize(Ng + (T*xy.x+B*xy.y)*inversesqrt(d));
  #endif
  #ifdef EMIT
    gl_FragColor = finish(uColor*uEmit, distance(vP,uPlanarEye)); return;
  #endif
  vec3 amb = envAt(Ng, 1.);
  #ifdef LIGHT
    vec3 E = exp2(texture2D(uLight, vL).rgb*uLightK.x+uLightK.y)-uLightK.z;
    #ifdef LIGHT2
      E = mix(E, exp2(texture2D(uLight2, vL).rgb*uLightK.x+uLightK.y)-uLightK.z, uOpen);
    #endif
    E = max(E,vec3(0.));
    #ifdef LAMP0
      E += uLampOn0*max(exp2(texture2D(uLampTex0, vL).rgb*uLampK0.x+uLampK0.y)-uLampK0.z,vec3(0.));
    #endif
    #ifdef LAMP1
      E += uLampOn1*max(exp2(texture2D(uLampTex1, vL).rgb*uLampK1.x+uLampK1.y)-uLampK1.z,vec3(0.));
    #endif
    #ifdef SHADE
      vec2 sh = texture2D(uShade, vL).rg*uShadeK.x+uShadeK.y; E *= exp2(mix(sh.r*uShadeK.z,sh.g,uOut)); // z is 0 when the resting place changes nothing
      #if SHADE>1
        sh = texture2D(uShade1, vL).rg*uShadeK1.x+uShadeK1.y; E *= exp2(mix(sh.r*uShadeK1.z,sh.g,uOut1));
      #endif
      #if SHADE>2
        sh = texture2D(uShade2, vL).rg*uShadeK2.x+uShadeK2.y; E *= exp2(mix(sh.r*uShadeK2.z,sh.g,uOut2));
      #endif
      #if SHADE>3
        sh = texture2D(uShade3, vL).rg*uShadeK3.x+uShadeK3.y; E *= exp2(mix(sh.r*uShadeK3.z,sh.g,uOut3));
      #endif
    #endif
  #else
    vec3 E = amb*.8;
  #endif
  // small bumps catch slightly different light than the flat surface
  float bump = 1.;
  #ifdef NRM
    vec3 w = vec3(.2126,.7152,.0722);
    bump = clamp(dot(envAt(N,.75),w)/max(dot(envAt(Ng,.75),w),1e-4), .6, 1.5);
  #endif
  vec3 dif = col*E*bump;
  vec3 res = dif*(1.-uMetal);
  if(uSpecOn>.5){
    float nv = clamp(dot(N,V),.02,1.);
    vec3 R = reflect(-V,N); if(dot(R,Ng)<0.) R -= 1.02*dot(R,Ng)*Ng;
    vec3 f0 = mix(vec3(.08*uSpec), col, uMetal);
    vec2 ab = brdf(rough,nv);
    #ifdef BRUSH
      // brushed left to right: reflections smear across the lines, sharp along them
      vec3 T = normalize(vT), B = normalize(cross(N,T));
      vec3 L = vec3(0.); float wb = 0.;
      for(int i=-7;i<=7;i++){ float k = float(i)/7., wt = exp(-2.6*k*k); vec3 r = reflect(-V,normalize(N+B*k*uBrush)); if(dot(r,Ng)<0.) r -= 1.02*dot(r,Ng)*Ng; L += wt*envAt(boxDir(r),rough*.45); wb += wt; }
      L /= wb;
    #else
    vec3 L = envAt(boxDir(R), rough);
    #endif
    #ifdef PLANAR
    if(uMain>.5){
      float dv = distance(vP,cameraPosition), hit = clamp(length(boxDir(R)+uProbe-vP),.02,12.);
      vec3 D = R;
      vec4 pc = uPlanarM*vec4(vP+D*hit,1.); vec2 uv = pc.xy/pc.w;
      #ifdef MIRROR
        L = texture2D(uPlanar, uv).rgb;
      #else
        // a satin floor smears reflections far more along the view than across it
        vec3 side = normalize(cross(D,Ng)), up = cross(side,D);
        float al = rough*rough*1.28;
        vec4 pu = uPlanarM*vec4(vP+(D+up*al)*hit,1.), ps = uPlanarM*vec4(vP+(D+side*al*nv)*hit,1.);
        vec2 av = pu.xy/pu.w-uv, as_ = ps.xy/ps.w-uv;
        float wide = length(as_*uTexelY.xy)*1.5, stepPx = length(av*uTexelY.xy)*.5;
        float lod = clamp(log2(max(max(wide,stepPx),1.)),0.,7.);
        vec3 s = vec3(0.); float ws = 0.;
        for(int i=-6;i<=6;i++){ float k = float(i)*.5; float wt = 1./((1.+k*k*.41)*(1.+k*k*.41));
          s += wt*(textureLod(uPlanar,clamp(uv+av*k+as_*.6,.002,.998),lod).rgb+textureLod(uPlanar,clamp(uv+av*k-as_*.6,.002,.998),lod).rgb); ws += 2.*wt; }
        L = mix(s/ws, L, smoothstep(.62,.9,rough));
      #endif
    }
    #endif
    float occ = 1.;
    #ifdef LIGHT
      vec3 lw = vec3(.2126,.7152,.0722);
      occ = clamp(1.6*dot(E,lw)/max(dot(amb,lw),1e-4),0.,1.); occ = mix(occ,1.,.12);
      #ifdef BRUSH
        occ = mix(occ,1.,.6); // its own probe already sees what is close by
      #endif
      #ifdef PLANAR
        occ = 1.;
      #endif
    #endif
    vec3 F = f0*ab.x+ab.y*mix(vec3(1.),vec3(1.),0.);
    res = res*(1.-F*(1.-uMetal)) + L*F*occ;
    #ifdef MIRROR
      res = L*uColor;
    #endif
  } else if(uMetal>.5) res = col*amb;
  #ifdef GLOW
    vec3 lit = uGlow*uOn;
    #ifdef GLOWTEX
      lit *= srgb(texture2D(uGlowTex, vUv).rgb);
    #endif
    res += lit;
  #endif
  gl_FragColor = finish(res, distance(vP,uPlanarEye));
  #ifdef WEAVE
    // woven chair mesh: solid bands with thin see-through slots, averaged once they are finer than a pixel
    if(uMode!=2){ float x = vUv.x, w = max(fwidth(x),1e-4), h = .5*w, s = .20;
      float slot = clamp((floor(x+h)*s+min(fract(x+h),s)-floor(x-h)*s-min(fract(x-h),s))/w,0.,1.);
      float fy = fwidth(vUv.y)*3., rib = .5+.5*cos(vUv.y*18.85)*(1.-smoothstep(.3,.9,fy));
      gl_FragColor.a = mix(.95,.10+.25*rib,slot); }
  #endif
}`;

const GLASS = `
${COMMON}
varying vec3 vP; varying vec3 vN; varying vec2 vUv; varying vec2 vL; uniform samplerCube uEnv; uniform vec3 uBoxMin,uBoxMax,uProbe,uColor; uniform float uTint;
void main(){ vec3 V = normalize(cameraPosition-vP), N = normalize(vN); if(dot(N,V)<0.) N = -N; vec3 r = reflect(-V,N);
  vec3 m = max((uBoxMax-vP)/r,(uBoxMin-vP)/r); vec3 L = textureLod(uEnv, vP+r*max(min(min(m.x,m.y),m.z),0.)-uProbe, .5).rgb;
  #ifdef FLAT
    L = uColor*(.75+.25*N.y);
  #endif
  float f = .04+.96*pow(1.-abs(dot(N,V)),5.); f = min(f*1.8,1.);
  if(uMode!=0){ discard; }
  gl_FragColor = vec4(finish(L,1.).rgb, clamp(f+uTint,0.,1.)*(uTint>0.?1.:.8)); }`;

const SHADOW = `uniform int uMode; uniform float uOpen; uniform sampler2D uTex; varying vec2 vUv; void main(){ if(uMode!=0) discard; gl_FragColor = vec4(0.,0.,0.,texture2D(uTex,vUv).r*uOpen); }`;
const SKYV = `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`;
const SKYF = `
${COMMON}
varying vec3 vD; uniform sampler2D uPano; uniform float uPort;
void main(){ vec3 d = normalize(vD);
  // in the floor's reflection the view only exists where it comes through the main window
  if(uPort>.5){ vec3 w = cameraPosition+d*((-6.5-cameraPosition.z)/d.z); if(d.z>=0.||w.x<.8||w.x>2.92||w.y<.8||w.y>2.15){ gl_FragColor = finish(vec3(.16,.12,.07),6.); return; } }
  float lon = atan(d.x,-d.z), lat = asin(d.y);
  vec2 uv = vec2(lon/radians(160.)+.5, lat/radians(104.)+.5);
  vec3 c = texture2D(uPano, clamp(uv,.002,.998)).rgb; c = mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045,c));
  if(d.z>0.) c *= .4;
  // the sky is far brighter than the picture of it: reflections need the real strength
  if(uMode==1){ float l = clamp((dot(c,vec3(1./3.))-.55)/.45,0.,1.); c *= 8.*(1.+7.*pow(l,1.5)); } else c *= uViewGain;
  gl_FragColor = finish(c, 60.); }`;

/* ---------- loading with real progress ---------- */
const sizes = {};
const files = {};
let total = 0, done = 0;
const got = {};
function tick(name, kb){ if(!sizes[name]) return; done += kb-(got[name]||0); got[name] = kb; const p = Math.min(done/total,1); $('bar').style.width = (p*100).toFixed(1)+'%'; $('msg').textContent = 'Loading '+Math.round(p*100)+'%'; }
async function grab(name, kb){
  for(let attempt=0;;attempt++){
    try{
      const r = await (!attempt&&window.early?.[name]||fetch(name)); if(!r.ok) throw new Error(name+' '+r.status);
      if(!r.body){ const b = await r.arrayBuffer(); tick(name,kb); return new Uint8Array(b); }
      let out = new Uint8Array(kb*1024+4096), n = 0; const rd = r.body.getReader(); // written straight into place, so big files are not held twice
      for(;;){ const {done:d,value} = await rd.read(); if(d) break; if(n+value.length>out.length){ const more = new Uint8Array((n+value.length)*1.25|0); more.set(out.subarray(0,n)); out = more; } out.set(value,n); n += value.length; tick(name,Math.min(n/1024,kb)); }
      tick(name,kb); return out.subarray(0,n);
    }catch(e){ if(attempt>1) throw e; }
  }
}
const load = src => new Promise((ok,no)=>{ const i = new Image(); i.onload = ()=>ok(i); i.onerror = ()=>no(new Error('image '+src)); i.src = src; });
async function picture(blob,name){ const u = URL.createObjectURL(blob); try{ return await load(u); }catch(_){ return load(name); } finally{ URL.revokeObjectURL(u); } }
// geometry travels as text, because binary files are not served to everyone who may open the page. It is decoded in its own memory: the result is shorter than the text
function unpack(b){
  const code = new Uint8Array(256).fill(255); [...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'].forEach((c,i)=>code[c.charCodeAt(0)] = i);
  const key = [34,98,54,52,34]; let i = 0, o = 0, bits = 0, n = 0; while(i<b.length&&!key.every((c,k)=>b[i+k]===c)) i++; // "b64"
  i = b.indexOf(34,i+5)+1; // opening quote of the text
  for(let c;i<b.length&&(c = code[b[i]])<64;i++){ bits = bits<<6|c; if(++n===4){ b[o++] = bits>>16; b[o++] = bits>>8; b[o++] = bits; bits = n = 0; } }
  if(n===3){ b[o++] = bits>>10; b[o++] = bits>>2; } else if(n===2) b[o++] = bits>>4;
  return b.buffer;
}

// a pack: a short list of what is inside, then the parts one after another (made by speedset.py)
function opened(b){ const buf = unpack(b), n = new DataView(buf).getUint32(0,true); let at = 4+n; return {head:JSON.parse(new TextDecoder().decode(new Uint8Array(buf,4,n))),next:len=>{ const part = new Uint8Array(buf,at,len===undefined?undefined:len); at += part.length; return part; }}; }
async function inflate(b){ // zlib
  try{ return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer()); }catch(_){ return inflateHere(b); } }
function inflateHere(b){ // the same in plain script, for browsers without DecompressionStream
  let i = 2, hold = 0, have = 0, out = new Uint8Array(b.length*5), o = 0;
  const bits = n=>{ while(have<n){ hold |= b[i++]<<have; have += 8; } const v = hold&(1<<n)-1; hold >>>= n; have -= n; return v; };
  const table = lens=>{ const count = new Uint16Array(16), at = new Uint16Array(16), sym = new Uint16Array(lens.length); lens.forEach(l=>count[l]++); count[0] = 0; for(let k=1;k<16;k++) at[k] = at[k-1]+count[k-1]; lens.forEach((l,v)=>{ if(l) sym[at[l]++] = v; }); return {count,sym}; };
  const read = t=>{ let code = 0, first = 0, at = 0; for(let l=1;l<16;l++){ code |= bits(1); const c = t.count[l]; if(code-c<first) return t.sym[at+code-first]; at += c; first = first+c<<1; code <<= 1; } throw new Error('damaged file'); };
  const LB = [3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258], LX = [0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0], DB = [1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577];
  const room = n=>{ if(o+n>out.length){ const more = new Uint8Array((o+n)*2); more.set(out.subarray(0,o)); out = more; } };
  for(let last = 0;!last;){ last = bits(1); const kind = bits(2);
    if(!kind){ hold = have = 0; const n = b[i]|b[i+1]<<8; i += 4; room(n); out.set(b.subarray(i,i+n),o); o += n; i += n; continue; }
    let lit, dist;
    if(kind===1){ lit = table([...Array(288)].map((_,k)=>k<144?8:k<256?9:k<280?7:8)); dist = table(Array(30).fill(5)); }
    else{ const nl = bits(5)+257, nd = bits(5)+1, nc = bits(4)+4, cl = Array(19).fill(0); for(let k=0;k<nc;k++) cl[[16,17,18,0,8,7,9,6,10,5,11,4,12,3,13,2,14,1,15][k]] = bits(3); const t = table(cl), lens = [];
      while(lens.length<nl+nd){ const v = read(t); if(v<16) lens.push(v); else{ const w = v===16?lens[lens.length-1]:0; for(let n = v===16?3+bits(2):v===17?3+bits(3):11+bits(7);n--;) lens.push(w); } } lit = table(lens.slice(0,nl)); dist = table(lens.slice(nl)); }
    for(let v;(v = read(lit))!==256;){ room(258); if(v<256) out[o++] = v; else{ v -= 257; const n = LB[v]+bits(LX[v]), d = read(dist), back = DB[d]+bits(d<4?0:(d>>1)-1); for(let k=0;k<n;k++,o++) out[o] = out[o-back]; } } }
  return out.subarray(0,o);
}
// one piece of the model: numbers stored as differences, with their low bytes together, then the next bytes and so on
const STEPS = {full:{p:17,u:18,n:0,l:0},item:{p:13,u:11,n:8,l:4},room:{p:16,u:13,n:6,l:2}}; // as in geometry.js
function* pieces(b){ // piece(points, corners, steps) -> its arrays
  let at = 0, out = null; const col = (a,size,k,nv,wide,scale)=>{ let v = 0; for(let i=0,o=k;i<nv;i++,o+=size){ const z = (b[at+i]|b[at+nv+i]<<8|b[at+2*nv+i]<<16|(wide?b[at+3*nv+i]<<24:0))>>>0; v += z&1?-(z+1)/2:z/2; a[o] = v*scale; } at += nv*(wide?4:3); };
  for(;;){ const {nv,ni,q} = yield out, p = new Float32Array(nv*3), n = new Int16Array(nv*4), u = new Float32Array(nv*2), l = new Uint16Array(nv*2), ix = new Uint32Array(ni); let top = 0;
    for(let k=0;k<3;k++) col(p,3,k,nv,true,2**-q.p); for(let k=0;k<3;k++) col(n,4,k,nv,false,2**q.n); for(let k=0;k<2;k++) col(u,2,k,nv,true,2**-q.u); for(let k=0;k<2;k++) col(l,2,k,nv,false,2**q.l);
    for(let i=0;i<ni;i++){ const c = b[at+i]|b[at+ni+i]<<8|b[at+2*ni+i]<<16; ix[i] = top-c; if(!c) top++; } at += ni*3; out = {p,n,u,l,ix}; }
}
// pictures are unpacked off the main thread, already turned the way the graphics chip wants them, where the browser can do that
const FLIP = {imageOrientation:'flipY',premultiplyAlpha:'none',colorSpaceConversion:'none'};
const flips = (async()=>{ const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = 1; c.height = 2; g.fillStyle = '#fff'; g.fillRect(0,0,1,1); g.fillStyle = '#000'; g.fillRect(0,1,1,1); const im = await createImageBitmap(await new Promise(r=>c.toBlob(r)),FLIP); g.drawImage(im,0,0); return g.getImageData(0,0,1,1).data[0]<128; })().catch(()=>false);

/* ---------- rooms ---------- */
// box and probe per room: main, entry, hall, bathroom, kitchen (Blender metres, Z up)
const ROOMS = [
  {box:[0,3.75,0,6.42],h:2.57,probe:[1.9,3.3,1.35]},
  {box:[-1.34,0,0,1.36],h:2.57,probe:[-.6,.7,1.4]},
  {box:[-1.34,-.13,1.48,3.06],h:2.57,probe:[-.72,2.25,1.4]},
  {box:[-2.2,-.1,3.16,4.48],h:2.57,probe:[-.95,3.62,1.45]},
  {box:[-2.25,-.12,4.75,6.42],h:2.57,probe:[-1.1,5.68,1.4]},
  {box:[0,3.75,0,6.42],h:2.57,probe:[.9,5.86,.42],hide:'can'},
  {box:[-2.25,-.12,4.75,6.42],h:2.57,probe:[-1.275,5.90,1.17],hide:'nespresso'},
  {box:[-2.25,-.12,4.75,6.42],h:2.57,probe:[-.93,6.16,1.10],hide:'kettle'},
  {box:[-2.25,-.12,4.75,6.42],h:2.57,probe:[-1.69,5.93,1.13],hide:'airfryer'}]; // the last ones are reflection points in front of shiny items
const STOPS = [
  {name:'Main',at:[.33,.95],yaw:38,pitch:-12,tall:{at:[.33,.8],yaw:42,pitch:-17}}, // clear of the bed
  {name:'Window',at:[1.9,3.8],yaw:0,pitch:-2},
  {name:'Entry',at:[1.05,1.0],yaw:-108,pitch:-9},
  {name:'Hall',at:[-.82,1.05],yaw:-1,pitch:-6},
  {name:'Bath',at:[-.42,3.38],yaw:-33,pitch:-14},
  {name:'Kitchen',at:[.42,5.78],yaw:-99,pitch:-5,tall:{at:[.18,5.72],yaw:-73,pitch:-20}}];
// where a person can stand, as overlapping rectangles
const WALK = [[.24,3.5,.24,5.92],[.72,3.12,5.8,6.06],[-1.1,.3,.24,1.14],[-1.04,-.67,1,1.8],[-1.12,-.36,1.7,2.86],[-1.0,-.76,2.7,3.5],[-1.02,-.34,3.36,3.62],[-.4,.3,5.55,5.84],[-2.0,-.3,5.58,5.8]];
const BLOCK = []; // floor space taken by added items, same format, already widened by a person's radius
const inside = (r,x,y)=>x>=r[0]&&x<=r[1]&&y>=r[2]&&y<=r[3], canStand = (x,y)=>WALK.some(r=>inside(r,x,y))&&!BLOCK.some(r=>inside(r,x,y));
const EYE = 1.62;

async function start(){
  if(!window.THREE) return fail('The 3D library could not load. Check your connection and reload.');
  const T = THREE;
  /* Phones and tablets close a page that uses too much memory. They start with the smaller pictures in m/ (listed in
     phone.json, made by phoneset.py) and swap in full detail for what is in view, see sharpen(). Lamp light is loaded when asked for. */
  const handheld = Math.min(screen.width,screen.height)<700 || matchMedia('(pointer:coarse)').matches;
  // if the page was closed by the phone while it was showing, the note left here is still there on the next load: start lighter still
  let lite = false, spotted = null, lastNote = 0; // spotted: where the visitor stood when that happened
  if(handheld) try{
    const s = sessionStorage, note = ()=>document.hidden ? s.removeItem('twin-open') : s.setItem('twin-open','1');
    if(s.getItem('twin-open')) s.setItem('twin-lite','1'); lite = !!s.getItem('twin-lite'); if(s.getItem('twin-open')||s.getItem('twin-back')) spotted = JSON.parse(s.getItem('twin-spot')||'null'); s.removeItem('twin-back'); note();
    document.addEventListener('visibilitychange',note); addEventListener('pagehide',()=>s.removeItem('twin-open')); addEventListener('pageshow',note);
  }catch(_){}
  let gl;
  try{ gl = new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance',preserveDrawingBuffer:params.has('test')}); }
  catch(e){ return fail('This device could not start 3D graphics. Try another browser.'); }
  if(!gl.capabilities.isWebGL2) return fail('This browser is too old for the 3D view. Try a newer one.');
  gl.getContext().getExtension('EXT_color_buffer_half_float'); gl.getContext().getExtension('EXT_color_buffer_float'); gl.getContext().getExtension('OES_texture_float_linear');
  gl.outputColorSpace = T.LinearSRGBColorSpace; gl.autoClear = true;
  const small = handheld || gl.capabilities.maxTextureSize<8192;

  /* The visit starts with a light version of what the opening view shows (start.b64.json, or start-phone.b64.json), then the other rooms (rest.b64.json).
     Full detail replaces it piece by piece while the visitor looks around, see enrich(). All made by speedset.py. */
  const first = handheld ? 'start-phone.b64.json' : 'start.b64.json'; sizes[first] = total = 3000; const opening = grab(first,3000); opening.catch(()=>{});
  const data = JSON.parse(new TextDecoder().decode(await grab('scene.json',80))), phone = {}, phoneSet = small ? fetch('phone.json').then(r=>r.ok?r.json():{}).catch(()=>({})).then(p=>Object.assign(phone,p)) : Promise.resolve(phone); // needed once full detail starts
  const where = n => phone[n] ? 'm/'+n : n;
  sizes[first] = total = data.kb[handheld?2:0]; got[first] = done = Math.min(done,total);

  const texs = {}, waiting = [];
  // phones: pictures are packed to a quarter of their size in memory (astc.js), a strip at a time so nothing big piles up
  const squeeze = small&&window.ASTC&&gl.extensions.has('WEBGL_compressed_texture_astc'); let slice = 30, since = 0, packing = Promise.resolve();
  const rest = async()=>{ if(performance.now()-since<slice) return; await new Promise(r=>setTimeout(r)); since = performance.now(); };
  const bitmap = async(blob,name)=>{ try{ return await createImageBitmap(blob); }catch(_){ return picture(blob,name); } }, drop = im=>{ im.close ? im.close() : im.src = ''; };
  const packed = (blob,name,lim,mips)=>packing = packing.catch(()=>{}).then(async()=>{ // one picture at a time
    const im = await bitmap(blob,name), s = Math.min(1,lim/Math.max(im.width,im.height)), w = Math.max(1,im.width*s|0), h = Math.max(1,im.height*s|0); since = performance.now();
    try{ return await ASTC.pack(im,w,h,mips,rest); }finally{ drop(im); } });
  function send(t,levels){ t.image = {width:levels[0].width,height:levels[0].height}; t.mipmaps = levels; t.needsUpdate = true; gl.initTexture(t); t.mipmaps = []; }
  const sheet = like=>{ const t = squeeze ? new T.CompressedTexture([],1,1,T.RGBA_ASTC_4x4_Format) : new T.Texture(); if(like) for(const p of ['wrapS','wrapT','anisotropy','minFilter','magFilter']) t[p] = like[p]; if(like&&!squeeze) t.generateMipmaps = like.generateMipmaps; return t; };
  const limit = (name,max=4096)=>{ const lim = phone[name]?4096:Math.min(small?1024:4096,max); return lite&&phone[name]?.[1]?Math.min(lim,512):lim; };
  function tex(name,repeat=true,max=4096){
    if(texs[name]) return texs[name];
    const t = files[name] ? sheet() : new T.Texture(); t.wrapS = t.wrapT = repeat?T.RepeatWrapping:T.ClampToEdgeWrapping; t.anisotropy = repeat?Math.min(8,gl.capabilities.getMaxAnisotropy()):1;
    t.minFilter = repeat?T.LinearMipmapLinearFilter:T.LinearFilter; t.magFilter = T.LinearFilter; if(!repeat) t.generateMipmaps = false;
    t.userData = {name,px:1}; if(files[name]) waiting.push({name,t,lim:limit(name,max)}); return texs[name] = t;
  }
  // unpack pictures a few at a time, hand each one to the graphics chip and let go of it
  async function develop(){
    const work = async()=>{ for(let w;w = waiting.shift();){ const {name,t,lim} = w;
      if(squeeze){ const l = await packed(files[name],where(name),lim,t.minFilter!==T.LinearFilter); delete files[name]; t.userData = {name,px:l[0].width*l[0].height}; send(t,l); continue; }
      const im = await picture(files[name],where(name)), big = Math.max(im.width,im.height); delete files[name];
      let c = im; if(big>lim){ const s = lim/big; c = document.createElement('canvas'); c.width = im.width*s; c.height = im.height*s; c.getContext('2d').drawImage(im,0,0,c.width,c.height); }
      t.userData = {name,px:c.width*c.height}; t.image = c; t.needsUpdate = true; gl.initTexture(t); t.source.data = null; if(c!==im) c.width = c.height = 0; im.src = ''; } };
    await Promise.all(Array.from({length:small?2:6},work));
  }
  // put a picture on the graphics chip, in place of what the texture showed before
  async function show(t,blob,name,turn,most){ // most: longest side to keep
    const flat = await flips; let im = flat ? await createImageBitmap(blob,FLIP) : await picture(blob,name); const s = most/Math.max(im.width,im.height);
    if(flat&&s<1){ const big = im; im = await createImageBitmap(big,{resizeWidth:Math.max(1,big.width*s|0),resizeHeight:Math.max(1,big.height*s|0),resizeQuality:'high',premultiplyAlpha:'none',colorSpaceConversion:'none'}); big.close(); }
    if(turn) await turn();
    t.dispose(); t.flipY = !flat; t.image = im; t.userData.px = im.width*im.height; t.needsUpdate = true; gl.initTexture(t); t.source.data = null; im.close ? im.close() : im.src = ''; }
  const lut = new T.Data3DTexture(new Uint8Array(32768*4),32,32,32); lut.minFilter = lut.magFilter = T.LinearFilter; lut.unpackAlignment = 1;

  const shared = {uMode:{value:1},uExposure:{value:1},uSeed:{value:0},uLut:{value:lut},uViewGain:{value:2.2},uClip:{value:new T.Vector4(0,0,0,-1)},uSpecOn:{value:0},uMain:{value:0},uPort:{value:0},uTexelY:{value:new T.Vector2(500,500)},uPlanarEye:{value:new T.Vector3()}};
  const rt = (w,h,samples=0)=>new T.WebGLRenderTarget(w,h,{samples,type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter,magFilter:T.LinearFilter});
  const V3 = T.Vector3;
  const planes = {
    floor:{n:new V3(0,1,0),d:0,rt:rt(4,4),m:new T.Matrix4(),scale:.5,meshes:[]},
    sink:{n:new V3(0,0,1),d:null,rt:rt(4,4,4),m:new T.Matrix4(),scale:.75,meshes:[]},
    door:{n:new V3(.99452,0,.10453),d:null,rt:rt(4,4,4),m:new T.Matrix4(),scale:.75,meshes:[]},
    micro:{n:new V3(-.06105,0,-.99813),d:null,rt:rt(4,4,4),m:new T.Matrix4(),scale:.75,meshes:[]}, // glossy front of the microwave
    swing:{n:new V3(),d:null,rt:rt(4,4,4),m:new T.Matrix4(),scale:.75,meshes:[],spare:true}}; // a glossy door while it is open
  const blank = new T.WebGLCubeRenderTarget(4,{type:T.HalfFloatType});
  const probes = ROOMS.map((r,i)=>{ const t = new T.WebGLCubeRenderTarget(i&&i<5?128:256,{type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter}); const [x,y,z] = r.probe;
    return {rt:t,cam:new T.CubeCamera(.03,80,t),env:{value:blank.texture},uBoxMin:{value:new V3(r.box[0],0,-r.box[3])},uBoxMax:{value:new V3(r.box[1],r.h,-r.box[2])},uProbe:{value:new V3(x,z,-y)}}; });

  const wet = [], scene = new T.Scene(); scene.matrixWorldAutoUpdate = true;
  const L = data.light;
  const items = [], power = {}; // power[item].value: 0 off, 1 on
  // motion[item] = {label, parts:{name:{value}}}: 0 closed, 1 open. A part listed with 'on' rides on that other part. carry = {part:[items]}: whole items that stand on a part.
  const motion = {}, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  // things that are up keep moving gently: called on every screen refresh, true if the room needs a new picture
  function hover(t){ let any = false; if(calm) return any;
    for(const k in motion){ const m = motion[k]; if(!m.floats||!Object.values(m.parts).some(p=>p.value>0)) continue; m.drift(t/1000);
      any ||= Object.values(m.meshes).some(l=>l.some(o=>frustum.intersectsObject(o))); }
    return any; }
  for(const [key,mv] of Object.entries(data.motion||{})){
    const parts = {}, meshes = {}, clock = {t:0}, turnOf = (p,v)=>{ const m = new T.Matrix4(), h = p.hover;
      if(p.move){ const k = h&&!calm ? v*v : 0, w = h ? 2*Math.PI*(clock.t/h.period+(h.phase||0)) : 0; // floats up, then bobs and sways a little around its own middle
        const out = p.path==='out', side = out ? 1-(1-v)*(1-v) : v, rise = out ? v*v*v : v; m.makeTranslation(p.move[0]*side,p.move[1]*rise+(k&&h.up*k*Math.sin(w)),p.move[2]*side);
        if(k&&h.tilt){ const c = middle(p), r = new T.Matrix4().makeRotationFromEuler(new T.Euler(h.tilt*k*Math.sin(w*.5+1),0,h.tilt*k*Math.sin(w*.5+2.6))); m.multiply(new T.Matrix4().makeTranslation(c.x,c.y,c.z)).multiply(r).multiply(new T.Matrix4().makeTranslation(-c.x,-c.y,-c.z)); } }
      return p.at ? m.multiply(turnAt(p,v)) : m; }, middle = p=>p.mid ||= (()=>{ const b = new T.Box3(); for(const n in mv.parts) if(mv.parts[n]===p) meshes[n].forEach(o=>b.union(o.geometry.boundingBox)); return b.getCenter(new T.Vector3()); })(), turnAt = (p,v)=>{ const a = new T.Vector3(...p.at), s = p.slide||[0,0,0]; return new T.Matrix4().makeTranslation(a.x+s[0]*v,a.y+s[1]*v,a.z+s[2]*v).multiply(new T.Matrix4().makeRotationAxis(new T.Vector3(...p.axis).normalize(),p.turn*v)).multiply(new T.Matrix4().makeTranslation(-a.x,-a.y,-a.z)); };
    const space = mv.space&&mv.space[0].slice(); if(space) BLOCK.push(space); // the floor it takes up moves along with it
    const settle = ()=>{ if(space){ const v = parts.roll.value; space.forEach((_,i)=>space[i] = mv.space[0][i]+(mv.space[1][i]-mv.space[0][i])*v); window.apartment?.shove(space); }
      for(const n in meshes){ const p = mv.parts[n], m = turnOf(p,parts[n].value); if(p.on) m.premultiply(turnOf(mv.parts[p.on],parts[p.on].value)); meshes[n].forEach(o=>{ o.matrix.copy(m); o.matrixWorldNeedsUpdate = true; }); } };
    for(const n in mv.parts){ let now = 0; meshes[n] = []; parts[n] = {get value(){ return now; },set value(v){ const was = now; now = v; settle(); motion[key].moved?.(n,v,was); }}; }
    motion[key] = {floats:Object.values(mv.parts).some(p=>p.hover),drift(t){ clock.t = t; settle(); },label:mv.label,open:mv.open,close:mv.close,parts,meshes,look:mv.look,light:mv.light,see:mv.see,carry:mv.carry};
  }
  // lamps: their light maps arrive after the room is showing, so they never slow down the start
  const lamps = Object.entries(data.lamps||{}).map(([key,maps])=>({key,maps,on:{value:0},slots:{},ready:false}));
  lamps.forEach(l=>{ l.load = ()=>l.wait ||= phoneSet.then(()=>Promise.all(Object.keys(l.slots).map(async g=>{ const n = 'glow_'+l.key+'_'+g+'.jpg'; files[n] = new Blob([await grab(where(n),1200)],{type:'image/jpeg'}); const t = tex(n,false,small?512:4096); await develop(); l.slots[g].forEach(s=>s.value = t); holders(l.slots[g]); })))
    .then(()=>{ l.ready = true; dirty = 2; }).catch(e=>{ console.warn(e); l.wait = null; }); });
  /* full detail on phones: every texture in view that is too coarse for the screen gets its full-size version, nearest first,
     within a fixed amount of memory. What is no longer in view makes room. */
  const uses = new Map(), sharp = new Map(), views = [], ROOM = squeeze?60e6:110e6; let sharpening = false;
  function holders(list){ for(const u of list){ const n = u.value?.userData?.name; if(phone[n]?.[1]){ if(!uses.has(n)) uses.set(n,new Set()); uses.get(n).add(u); } } }
  function spread(g,uvs,size){ // how much of the picture one metre of surface uses
    const p = g.attributes.position, q = g.attributes[uvs], ix = g.index, a = [0,1,2].map(()=>new T.Vector3()), t = [0,1,2].map(()=>new T.Vector2()), jump = 3*Math.max(1,ix.count/900|0); let world = 0, flat = 0;
    for(let i=0;i+2<ix.count;i+=jump){ for(let k=0;k<3;k++){ a[k].fromBufferAttribute(p,ix.getX(i+k)); t[k].fromBufferAttribute(q,ix.getX(i+k)); } t[1].sub(t[0]); t[2].sub(t[0]); flat += Math.abs(t[1].cross(t[2])); world += a[1].sub(a[0]).cross(a[2].sub(a[0])).length(); }
    return world ? Math.sqrt(flat/world) : 0; }
  function survey(){ scene.traverse(o=>{ const us = o.material?.uniforms; if(!us||!o.geometry.attributes.lmuv) return; const own = Object.entries(us).filter(([k,u])=>u.value?.userData?.name||/^uLampTex/.test(k)); if(!own.length) return;
      holders(own.map(e=>e[1])); views.push({o,own:own.map(([k,u])=>({u,light:/Light|Shade|Lamp/.test(k)})),uv:spread(o.geometry,'uv'),lm:spread(o.geometry,'lmuv'),box:new T.Box3()}); }); }
  const put = (n,t)=>uses.get(n)?.forEach(u=>{ if(u.value?.userData?.name===n) u.value = t; }); // a screen that now shows something else is left alone
  const weight = n=>phone[n][2]*(texs[n].minFilter!==T.LinearFilter?4/3:1)*(squeeze?1:4); // bytes at full detail
  async function sharpen(){
    if(sharpening||!uses.size) return; sharpening = true;
    try{
      const want = new Map(), k = H*gl.getPixelRatio()/(2*Math.tan(cam.fov*Math.PI/360));
      for(const v of views){ if(!v.o.visible||!frustum.intersectsObject(v.o)) continue; const d = Math.max(.5,v.box.copy(v.o.geometry.boundingBox).applyMatrix4(v.o.matrixWorld).distanceToPoint(cam.position));
        for(const {u,light} of v.own){ const n = u.value?.userData?.name; if(!uses.has(n)) continue; const need = k/d/((light?v.lm:v.uv)*Math.sqrt(texs[n].userData.px)||1e9)*(light?.5:1); if(need>(light?.5:.8)) want.set(n,Math.max(want.get(n)||0,Math.min(need,3)*(/^shade/.test(n)?.1:light?.4:1)/d)); } } // surfaces first, then light, then soft shadows
      const order = [...want.keys()].sort((a,b)=>want.get(b)-want.get(a)); let room = ROOM; const keep = new Set();
      for(const n of order){ const s = weight(n); if(s>room) continue; room -= s; keep.add(n); }
      for(const n of order){ if(!keep.has(n)||sharp.has(n)) continue;
        let held = weight(n); for(const m of sharp.keys()) held += weight(m);
        for(const [m,s] of sharp){ if(held<=ROOM) break; if(keep.has(m)) continue; put(m,texs[m]); s.dispose(); sharp.delete(m); held -= weight(m); }
        const old = texs[n], t = sheet(old), r = await fetch(phone[n][1]); if(!r.ok) throw new Error(phone[n][1]+' '+r.status); const blob = await r.blob();
        if(squeeze){ const l = await packed(blob,phone[n][1],4096,old.minFilter!==T.LinearFilter); t.userData = {name:n,px:l[0].width*l[0].height}; send(t,l); }
        else{ const im = await picture(blob,phone[n][1]); t.userData = {name:n,px:im.width*im.height}; t.image = im; t.needsUpdate = true; gl.initTexture(t); t.source.data = null; im.src = ''; }
        sharp.set(n,t); put(n,t); dirty = 2; return true; // one at a time, then look again
      }
      return false;
    }catch(e){ console.warn(e); return false; } finally{ sharpening = false; }
  }
  const lampState = ()=>{ lamps.forEach(l=>l.on.value = l.ready&&power[l.key] ? power[l.key].value : 0); return lamps.map(l=>l.on.value.toFixed(3)).join(); };
  const NONE = {p:new Float32Array(0),n:new Int16Array(0),u:new Float32Array(0),l:new Uint16Array(0),ix:new Uint32Array(0)};
  function shape(c,a){
    const g = new T.BufferGeometry(), at = (n,v,size,norm)=>g.setAttribute(n,new T.BufferAttribute(v,size,norm)), b = c.box;
    at('position',a.p,3,false); at('normal',a.n,4,true); at('uv',a.u,2,false); at('lmuv',a.l,2,true); g.setIndex(new T.BufferAttribute(a.ix,1));
    g.boundingBox = new T.Box3(new V3(b[0],b[1],b[2]),new V3(b[3],b[4],b[5])); g.boundingSphere = g.boundingBox.getBoundingSphere(new T.Sphere()); return g; }
  function fit(m,a){ // give a mesh its shape, or a better one
    const g = shape(m.userData.c,a), p = m.userData.plane; m.geometry.dispose(); m.geometry = g;
    if(p&&p!==planes.floor){ const q = a.p, n = p.n0||p.n; let d = -1e9; for(let i=0;i<q.length;i+=3) d = Math.max(d,q[i]*n.x+q[i+1]*n.y+q[i+2]*n.z); p.d = d; } }
  function build(c){ // one piece of the model -> one mesh, still without its shape; c.item makes it clickable
    const g = shape(c,NONE);
    const [name,part] = c.mat.split(':'), m = data.mats[name], pr = probes[c.room], defs = {}, u = {...shared,uEnv:pr.env,uBoxMin:pr.uBoxMin,uBoxMax:pr.uBoxMax,uProbe:pr.uProbe,
      uColor:{value:new V3(...m.c)},uRough:{value:m.r},uMetal:{value:m.m},uSpec:{value:m.s},uEmit:{value:m.e},uNs:{value:1},uBrush:{value:m.brush||0},uTex:{value:null},uNrm:{value:null},uLight:{value:null},uPlanar:{value:null},uPlanarM:{value:null},uTint:{value:m.glass??(c.g==='G'?.12:0)}};
    let mat;
    if(m.shadow){ // a thin sheet that darkens what lies under a part, as far as that part is open
      u.uTex.value = tex('tex/'+m.tex,false); u.uOpen = motion[c.item].parts[m.shadow];
      const me = new T.Mesh(g,new T.ShaderMaterial({vertexShader:VERT,fragmentShader:SHADOW,uniforms:u,transparent:true,depthWrite:false})); me.matrixAutoUpdate = false; me.renderOrder = 1; scene.add(me); return me; }
    if(c.g==='W'||c.g==='G'||m.glass!==undefined) mat = new T.ShaderMaterial({vertexShader:VERT,fragmentShader:GLASS,uniforms:u,defines:m.flat?{FLAT:1}:{},transparent:true,depthWrite:false,side:T.DoubleSide});
    else{
      if(m.tex){ defs.TEX = 1; u.uTex.value = tex('tex/'+m.tex); }
      if(m.nrm){ defs.NRM = 1; u.uNrm.value = tex('tex/'+m.nrm[0]); u.uNs.value = m.nrm[1]; }
      if(m.rtex) defs.RTEX = 1;
      if(m.brush) defs.BRUSH = 1;
      if(m.e) defs.EMIT = 1;
      if(m.weave) defs.WEAVE = 1;
      if(m.glow){ defs.GLOW = 1; u.uGlow = {value:Array.isArray(m.glow)?new V3(...m.glow):new V3(m.glow,m.glow,m.glow)}; u.uOn = m.always ? {value:1} : power[c.item] ||= {value:0}; if(m.glowtex){ defs.GLOWTEX = 1; u.uGlowTex = {value:tex('tex/'+m.glowtex,!!(m.always||m.glowrepeat))}; } }
      if(L[c.g]){ defs.LIGHT = 1; const q = L[c.g]; u.uLightK = {value:new V3(q.range,q.offset,q.eps)}; u.uLight.value = tex('light_'+c.g+'.jpg',false);
        lamps.forEach((l,i)=>{ const q = l.maps[c.g]; if(!q) return; defs['LAMP'+i] = 1; u['uLampK'+i] = {value:new V3(q.range,q.offset,q.eps)}; u['uLampOn'+i] = l.on; (l.slots[c.g] ||= []).push(u['uLampTex'+i] = {value:null}); }); const l2 = motion[c.item]?.light?.[c.g]; if(l2){ defs.LIGHT2 = 1; u.uLight2 = {value:tex(l2[0],false)}; u.uOpen = motion[c.item].parts[l2[1]]; } }
      const shades = L[c.g] ? [data.shade?.[c.g]||[]].flat() : []; // shadows laid over this light, one per item that moves
      if(shades.length) defs.SHADE = shades.length;
      shades.forEach((sh,i)=>{ const n = i||''; u['uShade'+n] = {value:tex(sh.file,false)}; u['uShadeK'+n] = {value:new T.Vector3(sh.range,sh.offset,sh.flat?0:1)}; u['uOut'+n] = motion[sh.item]?.parts[sh.part]||{value:0}; });
      let p = null;
      if(name==='parquet') p = planes.floor;
      if(part==='sink'||part==='door'||part==='micro'){ p = planes[part]; if(part!=='micro') defs.MIRROR = 1; }
      if(p){ defs.PLANAR = 1; u.uPlanar.value = p.rt.texture; u.uPlanarM.value = p.m; }
      mat = new T.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,uniforms:u,defines:defs,side:c.g==='B'?T.DoubleSide:T.FrontSide,transparent:!!m.weave});
      const me = new T.Mesh(g,mat); me.matrixAutoUpdate = false; if(m.weave) me.renderOrder = 3; scene.add(me); if(p){ p.meshes.push(me); me.userData.plane = p; } if(c.room>2&&c.room<5) wet.push(me); return me;
    }
    const me = new T.Mesh(g,mat); me.matrixAutoUpdate = false; me.renderOrder = 2; scene.add(me); return me;
  }
  const parts = data.chunks.map(c=>{ const m = build(c); m.userData.c = c; if(c.move) motion[c.item].meshes[c.move].push(m); for(const v of Object.values(motion)) for(const n in v.carry) if(v.carry[n].includes(c.item)) v.meshes[n].push(m); if(c.item&&!data.mats[c.mat.split(':')[0]].shadow){ m.userData.item = c.item; items.push(m); } if(c.late) scene.remove(m); return m; });
  const sky = new T.Mesh(new T.BoxGeometry(2,2,2),new T.ShaderMaterial({vertexShader:SKYV,fragmentShader:SKYF,side:T.BackSide,depthWrite:false,uniforms:{...shared,uPano:{value:tex('tex/pano.jpg',false)}}}));
  sky.frustumCulled = false; sky.raycast = ()=>{}; sky.renderOrder = 1; scene.add(sky);

  slice = 5; const ready = gl.compileAsync(scene,new T.PerspectiveCamera()).catch(e=>console.warn(e)); // the graphics chip prepares while the rest arrives
  const whole = new Set(); // pictures so small that they came as they are
  async function unwrap(file,late){ // a light version: shapes and pictures
    const pack = opened(await file), h = pack.head, geo = inflate(pack.next(h.geo)), table = h.lut&&inflate(pack.next(h.lut));
    const pics = h.pics.map(([n,len,as])=>{ if(as) whole.add(n); const b = new Blob([pack.next(len)],{type:as?'image/jpeg':'image/webp'}); return texs[n]&&show(texs[n],b,n,null,!small?1e9:/^light_[AB][.]|parquet_c|pano/.test(n)?1024:/^light/.test(n)?512:384); }); // phones: plain pixels take room, so a little smaller until enrich() packs them
    if(table){ lut.image.data.set((await table).subarray(0,32768*4)); lut.needsUpdate = true; }
    const read = pieces(await geo); read.next(); let t0 = performance.now(); for(const m of parts){ const c = m.userData.c; if(!!c.late!==late) continue; if(late&&performance.now()-t0>8){ await new Promise(r=>setTimeout(r)); t0 = performance.now(); } fit(m,read.next({nv:c.s[0],ni:c.s[1],q:STEPS[c.q===1?'item':'room']}).value); }
    await Promise.all(pics); if(!late) return;
    const others = new T.Group(); others.children = parts.filter(m=>m.userData.c.late); await gl.compileAsync(others,new T.PerspectiveCamera(),scene).catch(e=>console.warn(e)); scene.add(...others.children.slice()); dirty = 2;
  }
  await Promise.all([unwrap(opening,false),ready]); done = total; $('bar').style.width = '100%'; performance.mark('apartment-loaded');
  /* light probes: first without reflections, then again so metals see each other */
  function shoot(i,to,envs,spec){ // one probe, seen with the given reflections on everything
    const p = probes[i], was = probes.map(q=>q.env.value), own = ROOMS[i].hide ? items.filter(m=>m.userData.item===ROOMS[i].hide) : [];
    probes.forEach((q,j)=>q.env.value = envs[j]); shared.uSpecOn.value = spec; shared.uMode.value = 1; shared.uMain.value = 0; own.forEach(m=>m.visible = false); p.cam.renderTarget = to; p.cam.position.copy(p.uProbe.value); p.cam.update(gl,scene); own.forEach(m=>m.visible = true);
    probes.forEach((q,j)=>q.env.value = was[j]); shared.uSpecOn.value = 1;
  }
  { const all = t=>probes.map(()=>t), first = probes[0].rt.clone(); shoot(0,first,all(blank.texture),0); // to begin with only what the opening view needs; the others borrow it for a moment
    shoot(0,probes[0].rt,all(first.texture),1); shoot(5,probes[5].rt,all(first.texture),1); probes.forEach((p,i)=>p.env.value = probes[i===5?5:0].rt.texture); setTimeout(()=>first.dispose()); }
  function* settleLight(){ // all of them, a step per frame
    const first = probes.map(p=>p.rt.clone()), second = probes.map(p=>p.rt.clone()), none = probes.map(()=>blank.texture), once = first.map(t=>t.texture);
    for(const i in probes){ shoot(+i,first[i],none,0); yield; } for(const i in probes){ shoot(+i,second[i],once,1); yield; }
    probes.forEach((p,i)=>{ p.rt.dispose(); p.rt = second[i]; p.env.value = second[i].texture; first[i].dispose(); }); dirty = 2; if(lampState()!==dark) seen = null; // a lamp that was switched on meanwhile
  }
  const dark = lampState(); let settling = null;

  /* When a lamp changes, the reflections are redrawn one point per frame, twice round so they settle. */
  const spare = {}; let seen = lampState(), queue = [];
  function refresh(i){
    const p = probes[i], w = p.rt.width, t = spare[w] ||= p.rt.clone(), own = ROOMS[i].hide ? items.filter(m=>m.userData.item===ROOMS[i].hide) : [];
    shared.uMode.value = 1; shared.uMain.value = 0; own.forEach(m=>m.visible = false); p.cam.renderTarget = t; p.cam.position.copy(p.uProbe.value); p.cam.update(gl,scene); own.forEach(m=>m.visible = true);
    spare[w] = p.rt; p.rt = t; p.env.value = t.texture;
  }
  function follow(all){
    const now = lampState(); if(now!==seen){ seen = now; const order = probes.map((_,i)=>i); queue = order.concat(order); }
    if(settling&&!queue.length&&!all){ if(settling.next().done) settling = null; return; }
    do{ if(!queue.length) return; refresh(queue.shift()); dirty = Math.max(dirty,2); }while(all);
  }

  /* ---------- camera ---------- */
  const cam = new T.PerspectiveCamera(62,1,.04,120), vcam = new T.PerspectiveCamera(); vcam.matrixAutoUpdate = false; cam.rotation.order = 'YXZ';
  const me = {x:0,y:0,yaw:0,pitch:0};
  // footsteps: the head dips with every step and leans over the standing foot. It follows the ground really covered, so it stops at a wall and never touches me
  const STEP = {long:.72,dip:.017,lean:.011,tilt:.0028}, gait = {x:0,y:0,at:0,k:0}; // metres, metres, metres, radians
  function place(){ const d = gait.k*STEP.dip*Math.cos(2*gait.at), s = gait.k*Math.sin(gait.at), l = s*STEP.lean; cam.position.set(me.x+Math.cos(me.yaw)*l,EYE+d,-me.y+Math.sin(me.yaw)*l); cam.rotation.set(me.pitch,-me.yaw,-s*STEP.tilt); }
  function stride(dt){ // true while the head is still moving
    const d = Math.hypot(me.x-gait.x,me.y-gait.y); gait.x = me.x; gait.y = me.y; if(calm||!dt) return false;
    if(d>.3){ gait.k = 0; return false; } // jumped to another spot
    const goal = Math.min(1,d/dt/1.3); if(!gait.k&&!goal) return false; if(!gait.k) gait.at = Math.PI/4; // the first step starts level
    gait.at = (gait.at+Math.min(d,.12)/STEP.long*Math.PI)%(2*Math.PI); gait.k += (goal-gait.k)*(1-Math.exp(-dt*(goal>gait.k?7:5))); if(!goal&&gait.k<.01) gait.k = 0; return true;
  }
  let dpr = Math.min(devicePixelRatio||1,2), W = 0, H = 0, laid = false;
  function resize(){
    W = innerWidth; H = innerHeight; gl.setPixelRatio(dpr); gl.setSize(W,H,false);
    cam.aspect = W/H; const wide = 78; // widest angle across the long side
    cam.fov = W>H ? 2*Math.atan(Math.tan(wide*Math.PI/360)/Math.max(cam.aspect,1.25))*180/Math.PI : 74;
    cam.updateProjectionMatrix(); sizePlanes(); dirty = 2; if(laid) out.size();
  }
  function sizePlanes(){ for(const p of Object.values(planes)){ if(p.spare&&!p.meshes.length){ p.rt.setSize(4,4); continue; } const k = p.scale*dpr*(small?.8:1); p.rt.setSize(Math.max(8,Math.min(1600,W*k|0)),Math.max(8,Math.min(1200,H*k|0))); } }

  // the same walls as walled() above: true if a straight look from a to b meets one
  const WALLS = [['x',-.05,(z,y)=>-z>1.40&&!(-z>5.31&&-z<6.08&&y<2.08)],['z',-1.42,(x,y)=>x<-.06&&!(x>-1.28&&x<-.43&&y<2.1)],['z',-3.11,(x,y)=>x<-.06&&!(x>-1.29&&x<-.52&&y<2.1)],['z',-4.6,x=>x<-.06]];
  const barred = (a,b)=>WALLS.some(([k,at,solid])=>{ if((a[k]-at)*(b[k]-at)>=0) return false; const t = (at-a[k])/(b[k]-a[k]), o = k==='x'?'z':'x'; return solid(a[o]+(b[o]-a[o])*t,a.y+(b.y-a.y)*t); });
  const spot = new T.Vector3();
  function peek(m){ // can any part of this mirror be seen from here?
    const b = m.userData.span ||= m.geometry.boundingBox.clone(), n = 8; // sampled finely enough for a doorway
    for(let i=0;i<=n;i++) for(let j=0;j<=n;j++){ const f = i/n; spot.set(b.min.x+(b.max.x-b.min.x)*f,b.min.y+(b.max.y-b.min.y)*j/n,b.min.z+(b.max.z-b.min.z)*f); if(!barred(cam.position,spot)) return true; spot.z = b.max.z-(b.max.z-b.min.z)*f; if(!barred(cam.position,spot)) return true; }
    return false; }
  const frustum = new T.Frustum(), pm = new T.Matrix4(), refl = new T.Matrix4(), flip = new T.Matrix4().makeScale(-1,1,1), bias = new T.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  function mirrorPass(p){
    if(p.d===null||!p.meshes.length) return;
    const h = p.n.dot(cam.position)-p.d; if(h<=.001) return;
    const now = performance.now();
    if(!p.meshes.some(m=>frustum.intersectsObject(m)&&(!small||p===planes.floor||p===planes.swing||peek(m)))){ if(small&&p.live&&now-p.live>8000){ p.rt.dispose(); p.live = 0; } return; } // a phone lets go of a mirror it has not shown for a while
    p.live = now;
    const {x,y,z} = p.n, d = p.d;
    refl.set(1-2*x*x,-2*x*y,-2*x*z,2*x*d,-2*x*y,1-2*y*y,-2*y*z,2*y*d,-2*x*z,-2*y*z,1-2*z*z,2*z*d,0,0,0,1);
    // reflect the camera, then flip it left to right so triangles keep facing the right way
    vcam.matrixWorld.multiplyMatrices(refl,cam.matrixWorld).multiply(flip); vcam.matrixWorldInverse.copy(vcam.matrixWorld).invert(); vcam.matrixWorldAutoUpdate = false;
    vcam.projectionMatrix.copy(cam.projectionMatrix); vcam.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    p.m.copy(bias).multiply(vcam.projectionMatrix).multiply(vcam.matrixWorldInverse);
    shared.uPlanarEye.value.setFromMatrixPosition(vcam.matrixWorld);
    shared.uClip.value.set(x,y,z,d+.004); shared.uMode.value = 1; shared.uMain.value = 0;
    const floor = p===planes.floor, hide = floor?p.meshes.concat(wet):p.meshes; shared.uPort.value = floor?1:0;
    hide.forEach(m=>m.visible = false); gl.setRenderTarget(p.rt); gl.render(scene,vcam); hide.forEach(m=>m.visible = true); shared.uPort.value = 0;
    shared.uClip.value.set(0,0,0,-1);
  }

  /* exposure like a phone camera: measure the picture, adjust smoothly */
  const MW = 32, MH = 24, meterRT = new T.WebGLRenderTarget(MW,MH), px = new Uint8Array(MW*MH*4); let ev = 1, evGoal = 1, fixedEV = null;
  function meter(){
    shared.uMode.value = 2; shared.uMain.value = 0; gl.setRenderTarget(meterRT); gl.render(scene,cam); gl.readRenderTargetPixels(meterRT,0,0,MW,MH,px); gl.setRenderTarget(null);
    let s = 0, w = 0; for(let j=0;j<MH;j++) for(let i=0;i<MW;i++){ const k = 1.35-Math.hypot(i/MW-.5,j/MH-.5)*1.3; s += k*(px[(j*MW+i)*4]/255*18-10); w += k; }
    return s/w;
  }
  const evFrom = m => Math.max(.2,Math.min(3.2, METER.a+METER.b*m));
  const METER = {a:data.meter?data.meter[0]:-.5,b:data.meter?data.meter[1]:-.6};

  function frame(toScreen=true){
    cam.updateMatrixWorld(); pm.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    for(const p of Object.values(planes)) mirrorPass(p);
    gl.setRenderTarget(null); shared.uMode.value = 0; shared.uMain.value = 1; shared.uPlanarEye.value.copy(cam.position); shared.uTexelY.value.set(planes.floor.rt.width,planes.floor.rt.height);
    shared.uExposure.value = 2**(fixedEV??ev); shared.uSeed.value = 0; gl.render(scene,cam);
  }

  /* ---------- controls ---------- */
  let dirty = 2, last = 0, lastMeter = 0, stop = -1; const keys = new Set(), stick = {x:0,y:0,id:null};
  const nav = $('rooms');
  function goTo(i){ const s = W<H&&STOPS[i].tall||STOPS[i]; me.x = s.at[0]; me.y = s.at[1]; me.yaw = s.yaw*Math.PI/180; me.pitch = s.pitch*Math.PI/180; gait.k = 0; mark(i); place(); cam.updateMatrixWorld(); evGoal = ev = evFrom(meter()); dirty = 2; }
  function mark(i){ if(stop===i) return; stop = i; [...nav.children].forEach((b,j)=>b.setAttribute('aria-pressed',j===i)); }
  STOPS.forEach((s,i)=>{ const b = document.createElement('button'); b.type = 'button'; b.textContent = s.name; b.id = 'go-'+i; b.onclick = ()=>{ out.on ? out.room(i) : goTo(i); canvas.focus({preventScroll:true}); }; nav.append(b); });
  const pts = new Map();
  // a press that does not turn into a drag is a click on whatever item is under it
  const pickable = [], ray = new T.Raycaster(); let press = null;
  function under(x,y,among){ ray.setFromCamera(new T.Vector2(x/W*2-1,1-y/H*2),cam); const hit = ray.intersectObjects(among,true)[0]; for(let o=hit&&hit.object;o;o=o.parent) if(pickable.includes(o)) return o.userData.item; return null; }
  // small things are hard to hit with a finger: a tap that lands just beside one, on whatever it stands on, counts too
  let tiny = null; const NEAR = [];
  for(const r of [6,12,18]) for(let i=0;i<8;i++) NEAR.push([r*Math.cos(i*Math.PI/4),r*Math.sin(i*Math.PI/4)]);
  function pick(x,y,touch){
    const key = under(x,y,scene.children); if(!touch||(key&&key!=='desk')) return key;
    if(!tiny){ const size = {}; for(const o of pickable) (size[o.userData.item] ||= new T.Box3()).expandByObject(o); tiny = pickable.filter(o=>{ const s = size[o.userData.item].getSize(new T.Vector3()); return s.y<.12&&s.x<.6&&s.z<.6; }); }
    for(const [a,b] of NEAR){ const k = under(x+a,y+b,tiny); if(k&&under(x+a,y+b,scene.children)===k) return k; }
    return key;
  }
  canvas.addEventListener('pointerdown',e=>{ press = {x:e.clientX,y:e.clientY,t:performance.now(),id:e.pointerId}; });
  canvas.addEventListener('pointerup',e=>{ const p = press; press = null; if(!p||p.id!==e.pointerId||Math.hypot(e.clientX-p.x,e.clientY-p.y)>8||performance.now()-p.t>600||out.on) return; dispatchEvent(new CustomEvent('apartment:pick',{detail:{item:pick(e.clientX,e.clientY,e.pointerType==='touch')}})); });
  canvas.addEventListener('pointerdown',e=>{ pts.set(e.pointerId,[e.clientX,e.clientY]); try{ canvas.setPointerCapture(e.pointerId); }catch(_){} hideTip(); });
  canvas.addEventListener('pointermove',e=>{ const p = pts.get(e.pointerId); if(!p) return; const k = cam.fov*Math.PI/180/H*1.15, dx = e.clientX-p[0], dy = e.clientY-p[1]; p[0] = e.clientX; p[1] = e.clientY; if(pts.size>1){ out.pinch([...pts.values()]); return; } if(out.on){ out.drag(dx,dy); return; } me.yaw -= dx*k; me.pitch = Math.max(-1.45,Math.min(1.45,me.pitch+dy*k)); dirty = 2; });
  for(const t of ['pointerup','pointercancel','lostpointercapture']) canvas.addEventListener(t,e=>{ pts.delete(e.pointerId); out.lift(); });
  canvas.addEventListener('wheel',e=>{ e.preventDefault(); hideTip(); out.wheel(e); },{passive:false});
  const KEYS = ['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'];
  addEventListener('keydown',e=>{ if(e.metaKey||e.ctrlKey||e.altKey||!KEYS.includes(e.code)) return; keys.add(e.code); hideTip(); e.preventDefault(); wake(); });
  addEventListener('keyup',e=>keys.delete(e.code)); addEventListener('blur',()=>keys.clear());
  const st = $('stick'), knob = st.firstElementChild;
  const setStick = (x,y)=>{ const l = Math.hypot(x,y), k = l>1?1/l:1; stick.x = x*k; stick.y = y*k; knob.style.transform = `translate(${stick.x*34}px,${stick.y*34}px)`; };
  st.addEventListener('pointerdown',e=>{ stick.id = e.pointerId; try{ st.setPointerCapture(e.pointerId); }catch(_){} hideTip(); move(e); });
  const move = e=>{ if(e.pointerId!==stick.id) return; const r = st.getBoundingClientRect(); setStick((e.clientX-r.left-r.width/2)/42,(e.clientY-r.top-r.height/2)/42); wake(); };
  st.addEventListener('pointermove',move); for(const t of ['pointerup','pointercancel']) st.addEventListener(t,()=>{ stick.id = null; setStick(0,0); });
  function walk(side,fwd){
    const s = Math.sin(me.yaw), c = Math.cos(me.yaw), dx = s*fwd+c*side, dy = c*fwd-s*side, n = Math.ceil(Math.hypot(dx,dy)/.04)||1;
    for(let i=0;i<n;i++){ const x = me.x+dx/n, y = me.y+dy/n; if(canStand(x,y)){ me.x = x; me.y = y; } else if(canStand(x,me.y)) me.x = x; else if(canStand(me.x,y)) me.y = y; else break; }
    mark(-1); dirty = 2;
  }
  // a rolling item nudges the visitor out of its way
  function shove(r){ if(!inside(r,me.x,me.y)) return; const [to] = [[r[0]-.005,me.y],[r[1]+.005,me.y],[me.x,r[2]-.005],[me.x,r[3]+.005]].filter(p=>canStand(...p)).sort((a,b)=>Math.hypot(a[0]-me.x,a[1]-me.y)-Math.hypot(b[0]-me.x,b[1]-me.y)); if(to){ [me.x,me.y] = to; mark(-1); dirty = 2; } }
  // turn the visitor's head smoothly towards a point [x,y,height]; any touch or key takes over
  let aiming = 0; for(const t of ['pointerdown','keydown']) addEventListener(t,()=>aiming++,true);
  function aim(p,ms){
    const id = ++aiming, t0 = performance.now(), y0 = me.yaw, p0 = me.pitch;
    const step = t=>{ if(id!==aiming) return; const k = ms?Math.min(1,Math.max(0,(t-t0)/ms)):1, e = k*k*(3-2*k), dx = p[0]-me.x, dy = p[1]-me.y, d = Math.atan2(dx,dy)-y0;
      me.yaw = y0+Math.atan2(Math.sin(d),Math.cos(d))*e; me.pitch = p0+(Math.atan2(p[2]-EYE,Math.hypot(dx,dy))-p0)*e; dirty = 2; if(k<1) requestAnimationFrame(step); };
    mark(-1); step(t0);
  }
  const tip = $('tip'); let tipOn = false; function hideTip(){ if(tipOn){ tipOn = false; tip.style.opacity = 0; } }
  const wake = ()=>{ dirty = Math.max(dirty,1); };
  let vx = 0, vy = 0, slow = 0, fast = 0, looked = 0, fresh = false;
  /* ---------- outside: zooming out leaves through the window and shows the building on its block (city.js, fetched only then) ---------- */
  document.head.append(Object.assign(document.createElement('style'),{textContent:`#zoom{position:fixed;right:max(16px,env(safe-area-inset-right));bottom:max(14px,env(safe-area-inset-bottom));height:44px;padding:0 16px 0 13px;display:flex;align-items:center;gap:8px;border:0;border-radius:22px;background:rgba(24,19,16,.62);color:#fff;font:500 15px/1 inherit;font-family:inherit;cursor:pointer;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}#zoom:focus-visible{outline:3px solid #ffcf6b;outline-offset:-3px}#zoom svg{width:18px;height:18px;flex:none}@media(max-width:900px){#zoom{bottom:calc(max(14px,env(safe-area-inset-bottom)) + 62px)}}body.outside #stick,body.outside #items{display:none}#veil{position:fixed;inset:0;background:#0d0b0a;opacity:0;pointer-events:none;transition:opacity .26s}#veil.on{opacity:1}`}));
  const veil = document.createElement('div'); veil.id = 'veil'; canvas.after(veil); const zoom = document.createElement('button'); zoom.id = 'zoom'; zoom.type = 'button'; zoom.hidden = true; nav.after(zoom);
  const label = inside=>{ zoom.innerHTML = `<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="7.6" cy="7.6" r="5.4"/><path d="m11.7 11.7 4.3 4.3M5.2 7.6H10${inside?'M7.6 5.2V10':''}"/></svg>`; zoom.append(inside?'Go inside':'Zoom out'); }; label(false);
  const out = (()=>{
    const V = (x,y,z)=>new T.Vector3(x,y,z), EXIT = V(1.40,1.5,-6.62), RAD = Math.PI/180, ease = k=>k*k*(3-2*k), eye = new T.PerspectiveCamera(50,1,.05,3000);
    let on = null, city = null, loading = null, u = 0, hold = null, yaw = 0, tilt = 0, far = 200, near = 50, goal = 200, goalYaw = 0, goalTilt = 0, idle = 0, slow = 0, then = null, room = new T.Matrix4(), back = new T.Matrix4(), gap = 0, spread = 0, pinch = 0, pushed = 0, since = 0, lastPush = 0, hurried = false;
    const P = V(), L = V(), pose = {p:V(),q:new T.Quaternion(),f:60}, m4 = new T.Matrix4(), UP = V(0,1,0), q1 = new T.Quaternion();
    const fetchCity = ()=>loading ||= (async()=>{ if(!window.City) await new Promise((ok,no)=>{ const s = document.createElement('script'); s.src = 'city.js'; s.onload = ok; s.onerror = ()=>{ s.remove(); no(new Error('city.js')); }; document.head.append(s); });
      const c = await window.City.open({THREE:T,renderer:gl,opened,inflate,small,calm}); await c.warm(eye);
      const h = c.home; m4.makeBasis(V().crossVectors(UP,h.out.clone().negate()).negate(),UP,h.out.clone().negate()); // room -z looks out of the window
      const o = h.out, ex = V(-o.z,0,o.x); room.makeBasis(ex,UP,o.clone().negate()); const at = V(1.86,.86,-6.42).applyMatrix4(room); room.setPosition(h.pos.x-at.x,h.pos.y-at.y,h.pos.z-at.z); back.copy(room).invert(); return c; })().catch(e=>{ loading = null; throw e; });
    function fitted(){ const tall = W/H<1, f = tall?46:32, half = Math.atan(Math.tan(f*RAD/2)*W/H); eye.userData.f = f; const all = Math.max((tall?60:93)/Math.tan(half),40/Math.tan(f*RAD/2)); near = Math.min(62,all*.36); return all; }
    const orbitAt = (y,t,d,p,l)=>{ const low = Math.min(1,Math.max(0,(t-.05)/.5)); l.set(0,5+9*low,2+14*(1-low)); l.x += 4; const c = Math.cos(t); p.set(l.x+Math.sin(y)*c*d,l.y+Math.sin(t)*d,l.z+Math.cos(y)*c*d); if(p.y<1.6) p.y = 1.6; };
    function look(p,l,f){ pose.p.copy(p); m4.lookAt(p,l,UP); pose.q.setFromRotationMatrix(m4); pose.f = f; }
    function flight(k){ // 0 just outside the glass, looking in; 1 the whole model
      const w = V(1.86,1.5,-6.42).applyMatrix4(room), s = ease(k), o = city.home.out; orbitAt(yaw,tilt,far,P,L); const d1 = P.distanceTo(L), dir1 = P.clone().sub(L).normalize(), s2 = Math.pow(s,1.35), start = EXIT.clone().applyMatrix4(room);
      const a0 = Math.atan2(o.x,o.z), a1 = a0+Math.atan2(Math.sin(yaw-a0),Math.cos(yaw-a0)), a = a0+(a1-a0)*s2, t = Math.asin(dir1.y)*s2, d = Math.exp(Math.log(.75)+(Math.log(d1)-Math.log(.75))*(s*.75+k*.25)), l = w.clone().lerp(L,Math.pow(Math.min(1,d/d1),.85)); const p = V(Math.sin(a)*Math.cos(t),Math.sin(t),Math.cos(a)*Math.cos(t)).multiplyScalar(d).add(l);
      const e = Math.min(1,k/.16); if(e<1){ const line = start.clone().addScaledVector(o,d-.2), lk = start.clone().addScaledVector(o,-4); p.lerpVectors(line,p,ease(e)); l.lerpVectors(lk,l,ease(e)); } look(p,l,62+(eye.userData.f-62)*s); gap = p.distanceTo(w); }
    function draw(){ // both worlds from one spot: first the room, then the city around its window
      const glass = Math.min(1,Math.max(0,(gap-12)/9)); eye.position.copy(pose.p); eye.quaternion.copy(pose.q); eye.fov = pose.f; eye.aspect = W/H; eye.near = Math.min(2,Math.max(.05,gap*.02)); eye.updateProjectionMatrix(); eye.updateMatrixWorld();
      if(glass<1){ m4.compose(pose.p,pose.q,eye.scale).premultiply(back); m4.decompose(cam.position,cam.quaternion,cam.scale); cam.scale.set(1,1,1); cam.fov = pose.f; cam.updateProjectionMatrix(); const kept = fixedEV; fixedEV = ev-2.4*Math.min(1,Math.max(0,gap-.3)/3); frame(); fixedEV = kept; rested = false; }
      else if(!rested){ rested = true; if(small) for(const p of Object.values(planes)){ p.rt.dispose(); p.live = 0; } }
      city.shared.uExp.value = .56*(1+.35*Math.max(0,1-gap/14)); city.draw(eye,glass); }
    let rested = false;
    const fade = async f=>{ veil.classList.add('on'); await new Promise(r=>setTimeout(r,280)); f(); requestAnimationFrame(()=>requestAnimationFrame(()=>veil.classList.remove('on'))); };
    const glide = (from,to,k,f)=>{ pose.p.lerpVectors(from.p,to.p,k); pose.q.slerpQuaternions(from.q,to.q,k); pose.f = from.f+(to.f-from.f)*k; };
    const here = ()=>{ place(); return {p:cam.position.clone(),q:cam.quaternion.clone(),f:cam.fov}; }, sill = ()=>{ m4.lookAt(EXIT,V(1.40,1.5,-2),UP); return {p:V(EXIT.x,EXIT.y,-6.0),q:new T.Quaternion().setFromRotationMatrix(m4),f:62}; }, open = ()=>me.x>.2&&me.y>.2; // in the main room, with a clear way to the window
    function say(s,ms=0){ tip.textContent = s; tip.hidden = false; tipOn = true; tip.style.opacity = 1; clearTimeout(say.t); if(ms) say.t = setTimeout(hideTip,ms); }
    async function leave(){
      if(on||!window.apartment) return; on = 'going'; u = 0; hurried = false; gait.k = 0; keys.clear(); setStick(0,0); stick.id = null; pts.clear(); vx = vy = 0; document.body.classList.add('outside'); label(true); mark(-1); dispatchEvent(new CustomEvent('apartment:pick',{detail:{item:null}})); hideTip(); resize();
      hold = {a:here(),b:sill(),ms:0}; if(calm||!open()){ on = 'wait'; await fade(()=>{ hold.a = hold.b; }); on = 'going'; hold.ms = 1e4; }
      const slowly = setTimeout(()=>{ if(!city) say('Opening the view outside…'); },1500);
      try{ const c = await fetchCity(); if(!on){ c.dispose(); loading = null; return; } city = c; hideTip(); }catch(e){ console.warn(e); on = null; loading = null; document.body.classList.remove('outside'); label(false); resize(); say('The view outside did not load. Try again.',5000); return; } finally{ clearTimeout(slowly); }
      far = goal = fitted(); yaw = goalYaw = Math.atan2(city.home.out.x,city.home.out.z)+.72; tilt = goalTilt = .42; idle = 0; if(calm) await fade(()=>{ on = 'outside'; }); }
    function enter(i){ if(on!=='outside'&&on!=='leaving') return; then = i??null; if(calm){ on = 'wait'; fade(home); return; } if(on==='outside') u = 1; on = 'entering'; }
    function home(){ on = null; city.dispose(); city = null; loading = null; document.body.classList.remove('outside'); label(false); gl.setRenderTarget(null); rested = false; resize(); if(then!==null) goTo(then); then = null; gait.x = me.x; gait.y = me.y; gait.k = 0; place(); dirty = 2; lastMeter = 0; }
    function step(t,dt,ms){ // instead of the usual frame while away
      if(on==='wait'){ return; }
      if(on==='going'){ hold.ms += dt*1000; const k = ease(Math.min(1,hold.ms/1500)); glide(hold.a,hold.b,k); cam.position.copy(pose.p); cam.quaternion.copy(pose.q); cam.fov = pose.f; cam.updateProjectionMatrix(); if(k<1||hold.last!==1){ frame(); hold.last = k; } if(k>=1&&city&&!calm){ on = 'leaving'; u = -.12; } return; }
      if(on==='coming'){ hold.ms += dt*1000; const k = ease(Math.min(1,hold.ms/1300)); glide(hold.a,hold.b,k); cam.position.copy(pose.p); cam.quaternion.copy(pose.q); cam.fov = pose.f; cam.updateProjectionMatrix(); frame(); if(k>=1){ const w = then; then = null; home(); if(w!==null) mark(w); } return; }
      if(on==='leaving'||on==='entering'){ u += (on==='leaving'?1:-1)*dt/(on==='leaving'?4.6:3.4);
        if(u<0){ const k = 1+u/.12, s = sill(); if(k<=0){ if(on==='leaving') u = -.12; else{ if(then!==null){ const j = then; goTo(j); then = j; } if(!open()){ on = 'wait'; fade(home); return; } dropCity(); on = 'coming'; hold = {a:s,b:here(),ms:0}; return; } }
          pose.p.copy(s.p).lerp(EXIT,Math.max(0,k)); pose.p.z -= .0; pose.q.copy(s.q); pose.f = 62; cam.position.copy(pose.p); cam.quaternion.copy(pose.q); cam.fov = 62; cam.updateProjectionMatrix(); frame(); return; }
        if(u>=1&&on==='leaving'){ u = 1; on = 'outside'; if(!seen){ seen = true; say(matchMedia('(pointer:coarse)').matches?'Drag to turn. Pinch to zoom.':'Drag to turn. Scroll to zoom.',6000); } } }
      if(on==='outside'){ idle += dt; const k = c=>keys.has(c)?1:0, tx = k('ArrowRight')+k('KeyD')+k('KeyE')-k('ArrowLeft')-k('KeyA')-k('KeyQ'), ty = k('ArrowUp')+k('KeyW')-k('ArrowDown')-k('KeyS'); if(tx||ty) idle = 0; goalYaw += tx*dt*.9; goal *= Math.exp(-ty*dt*.9); limits(); if(on!=='outside') return;
        if(idle>2.5&&!calm) goalYaw += dt*.045*Math.min(1,(idle-2.5)/3); const e = 1-Math.exp(-dt*8); yaw += (goalYaw-yaw)*e; tilt += (goalTilt-tilt)*e; far *= Math.exp(Math.log(goal/far)*e); }
      if(calm&&on==='outside'&&idle>1&&drawn){ return; } drawn = true; city.step(dt); if(on==='outside'){ orbitAt(yaw,tilt,far,P,L); look(P,L,eye.userData.f); gap = 1e3; } else flight(Math.max(0,Math.min(1,u))); draw();
      if(ms>34&&ms<400){ if(++slow>40&&dpr>1){ dpr = Math.max(1,dpr*.8); slow = 0; const w = goal/fitted(); resize(); } } else if(slow>0) slow -= .5; }
    let drawn = false, seen = false; const dropCity = ()=>{ city.dispose(); city = {dispose(){}}; loading = null; };
    function limits(){ const all = fitted(); goalTilt = Math.min(1.35,Math.max(.03,goalTilt)); goal = Math.min(all*1.5,goal); if(goal<near){ goal = near; if(performance.now()-lastPush<400||keys.size||pts.size>1) enter(); } }
    zoom.onclick = ()=>{ on ? enter() : leave(); };
    addEventListener('keydown',e=>{ if(e.metaKey||e.ctrlKey||e.altKey) return; if(e.key==='Escape'&&on) enter(); if(e.key==='-'||e.key==='_'){ if(!on) leave(); else{ goal *= 1.15; idle = 0; limits(); } } if((e.key==='+'||e.key==='=')&&on==='outside'){ lastPush = performance.now(); goal *= .87; idle = 0; limits(); } });
    return {get on(){ return on; },step,leave,enter,
      room(i){ enter(i); },
      size(){ if(on==='outside'){ const all = fitted(); goal = Math.min(goal,all*1.5); drawn = false; } },
      drag(dx,dy){ if(on!=='outside') return; idle = 0; drawn = false; goalYaw -= dx*.0052; goalTilt += dy*.0042; limits(); },
      wheel(e){ const now = performance.now(), d = e.deltaMode===1?e.deltaY*33:e.deltaMode===2?e.deltaY*400:e.deltaY, z = e.ctrlKey?d*5:d; if(on){ if(on==='outside'){ idle = 0; drawn = false; lastPush = now; goal *= Math.exp(Math.max(-160,Math.min(160,z))*.0011); limits(); } return true; }
        if(now-lastPush>500||d<=0){ pushed = 0; since = now; } lastPush = now; const x = me.x, y = me.y; walk(0,-Math.sign(e.deltaY)*.12); if(d>0){ pushed += Math.min(160,z)*(Math.hypot(me.x-x,me.y-y)<.03||e.ctrlKey?3:1); if(pushed>1500&&now-since>350){ pushed = 0; leave(); } } return true; },
      pinch(list){ const [a,b] = list, d = Math.hypot(a[0]-b[0],a[1]-b[1]); if(!pinch){ pinch = spread = d; return; } if(on==='outside'){ lastPush = performance.now(); idle = 0; drawn = false; goal *= pinch/Math.max(20,d); limits(); } else if(!on&&d<spread*.74&&spread>70) leave(); spread = Math.max(spread,d); pinch = d; },
      lift(){ pinch = spread = 0; },get city(){ return city; },get far(){ return far; },get u(){ return u; } };
  })();
  function loop(t){
    requestAnimationFrame(loop); const dt = Math.min((t-last)/1000,.05), gap = t-last; last = t; if(document.hidden) return; if(small) slice = Math.min(40,Math.max(5,gap*.4)); // packing pictures takes at most part of each frame
    if(out.on){ out.step(t,dt,gap); return; }
    const k = c=>keys.has(c)?1:0, turn = k('ArrowRight')+k('KeyE')-k('ArrowLeft')-k('KeyQ');
    const gx = k('KeyD')-k('KeyA')+stick.x, gy = k('KeyW')+k('ArrowUp')-k('KeyS')-k('ArrowDown')-stick.y, e = 1-Math.exp(-dt*9), sp = 1.55;
    vx += (gx*sp-vx)*e; vy += (gy*sp-vy)*e; if(Math.abs(vx)+Math.abs(vy)<.01) vx = vy = 0; else walk(vx*dt,vy*dt);
    if(turn){ me.yaw += turn*dt*1.6; dirty = 2; }
    if(stride(dt)) dirty = 2;
    if(dirty&&t-lastMeter>220){ lastMeter = t; place(); cam.updateMatrixWorld(); evGoal = evFrom(meter()); }
    if(Math.abs(evGoal-ev)>.01){ ev += (evGoal-ev)*(1-Math.exp(-dt*3.2)); dirty = Math.max(dirty,1); }
    if(hover(t)) dirty = Math.max(dirty,1);
    if(small&&rich&&fresh&&!sharpening&&t-looked>150){ looked = t; fresh = false; sharpen(); }
    follow(); if(!dirty) return; dirty--; place(); frame(); fresh = true;
    if(handheld&&t-lastNote>1000){ lastNote = t; try{ sessionStorage.setItem('twin-spot',JSON.stringify([me.x,me.y,me.yaw,me.pitch])); }catch(_){} }
    // drop the resolution a little if this device cannot keep up
    if(!rich) slow = 0; else if(gap>34&&gap<400){ if(++slow>40&&dpr>1){ dpr = Math.max(1,dpr*.8); slow = 0; resize(); } } else if(slow>0) slow -= .5;
  }
  addEventListener('resize',resize); canvas.addEventListener('webglcontextlost',e=>{ e.preventDefault();
    if(handheld) try{ const s = sessionStorage, now = Date.now(); if(now-(+s.getItem('twin-lost')||0)>30000){ s.setItem('twin-lost',now); s.setItem('twin-lite','1'); s.setItem('twin-back','1'); location.reload(); return; } }catch(_){} // start again in the same spot, but not over and over
    $('load').classList.remove('gone'); fail('The 3D view stopped. Reload the page to continue.'); });
  resize(); laid = true;
  pickable.push(...items); if(data.block) BLOCK.push(...data.block);
  function doors(){
  /* glossy doors: the reflection leaves the front's plane as soon as the door moves, and nobody walks through an open door */
  for(const [key,mv] of Object.entries(data.motion||{})) if(mv.door){
    const {part,plane,block} = mv.door, shut = planes[plane], open = planes.swing, faces = shut.meshes.filter(m=>motion[key].meshes[part].includes(m)), n0 = shut.n.clone(), p0 = n0.clone().multiplyScalar(shut.d); let blocked = false;
    motion[key].moved = (n,v,was)=>{ if(n!==part) return;
      if((v>0)!==(was>0)){ const [a,b] = v>0 ? [shut,open] : [open,shut]; faces.forEach(m=>{ a.meshes.splice(a.meshes.indexOf(m),1); b.meshes.push(m); m.material.uniforms.uPlanar.value = b.rt.texture; m.material.uniforms.uPlanarM.value = b.m; }); sizePlanes(); }
      const M = faces[0].matrix; open.n.copy(n0).transformDirection(M); open.d = p0.clone().applyMatrix4(M).dot(open.n);
      if(v>0&&!blocked&&!inside(block,me.x,me.y)){ BLOCK.push(block); blocked = true; } else if(blocked&&!v){ BLOCK.splice(BLOCK.indexOf(block),1); blocked = false; }
    };
  }
  }
  const world = {THREE:T,scene,camera:cam,renderer:gl,shared,pickable,BLOCK,power,motion,shove,aim,recapture:()=>{ probes.forEach((_,i)=>refresh(i)); dirty = 2; },redraw(){ dirty = 2; },
    sharp,out,lampLight:key=>lamps.find(l=>l.key===key)?.load(),me,canStand,barred,moved(){ mark(-1); dirty = 2; }};
  /* Full detail, nearest and in view first. Every piece ends up exactly as it was made; nothing here changes how the room works. */
  let rich = false, turn = Promise.resolve();
  const nextFrame = ()=>turn = turn.then(()=>new Promise(r=>document.hidden ? setTimeout(r,60) : requestAnimationFrame(()=>r()))); // one hand-over per frame, so looking around stays smooth
  async function enrich(){
    await phoneSet; const users = new Map(), jobs = [];
    for(const m of [...parts,sky]) for(const u of Object.values(m.material.uniforms)){ const n = u.value?.userData?.name; if(texs[n]===u.value){ if(!users.has(n)) users.set(n,new Set()); users.get(n).add(m); } }
    for(const n of data.pics) if(texs[n]&&!whole.has(n)) jobs.push({n,meshes:[...users.get(n)||[]],late:/^shade|^light_[A-Z]+[a-z]?2/.test(n)?6:0});
    data.geo.forEach((kb,f)=>jobs.push({f,kb,meshes:parts.filter(m=>m.userData.c.f===f),late:2}));
    const box = new T.Box3(), rank = j=>{ let best = 99; for(const m of j.meshes){ if(m===sky){ best = 1; continue; } const d = box.copy(m.geometry.boundingBox).applyMatrix4(m.matrixWorld).distanceToPoint(cam.position)+(frustum.intersectsObject(m)&&(m.userData.c.room===0||!barred(cam.position,box.getCenter(spot)))?0:12); best = Math.min(best,d); } return best+j.late; };
    const picture1 = async({n})=>{ const t = texs[n], blob = new Blob([await grab(where(n),600)],{type:'image/jpeg'}), lim = limit(n);
      if(!small) return show(t,blob,n,nextFrame);
      if(squeeze){ const l = await packed(blob,where(n),lim,t.minFilter!==T.LinearFilter); await nextFrame(); t.dispose(); t.isCompressedTexture = true; t.format = T.RGBA_ASTC_4x4_Format; t.flipY = t.generateMipmaps = false; t.userData.px = l[0].width*l[0].height; send(t,l); return; }
      const im = await picture(blob,where(n)), big = Math.max(im.width,im.height); let c = im; if(big>lim){ const s = lim/big; c = document.createElement('canvas'); c.width = im.width*s; c.height = im.height*s; c.getContext('2d').drawImage(im,0,0,c.width,c.height); }
      await nextFrame(); t.dispose(); t.flipY = true; t.userData.px = c.width*c.height; t.image = c; t.needsUpdate = true; gl.initTexture(t); t.source.data = null; if(c!==im) c.width = c.height = 0; im.src = ''; };
    const model = async({f,kb,meshes})=>{ const pack = opened(await grab(`geo-${f}.b64.json`,kb)), read = pieces(await inflate(pack.next())); read.next(); let t0 = 0;
      for(const m of meshes){ if(performance.now()-t0>6){ await nextFrame(); t0 = performance.now(); } const c = m.userData.c; fit(m,read.next({nv:c.nv,ni:c.ni,q:STEPS.full}).value); dirty = 2; } };
    const work = async()=>{ while(jobs.length){ let k = 0, best = 1e9; jobs.forEach((j,i)=>{ const r = rank(j); if(r<best){ best = r; k = i; } }); const [j] = jobs.splice(k,1); try{ await (j.n ? picture1(j) : model(j)); dirty = 2; }catch(e){ console.warn('kept the light version of',j.n||'geo-'+j.f,e); } } };
    await Promise.all(Array.from({length:small?3:6},work));
    if(small) survey(); settling = settleLight(); rich = true; performance.mark('apartment-full');
  }
  const others = async()=>{ await unwrap(grab('rest.b64.json',data.kb[1]),true); doors(); settling = settleLight(); dirty = 2; window.apartment = world; dispatchEvent(new CustomEvent('apartment:ready')); zoom.hidden = params.has('test'); };
  if(params.has('test')){ // still frames for checking against photos
    await others(); await enrich(); while(!settling.next().done); settling = null;
    window.twin = {lamps,follow,THREE:T,vcam,gl,cam,scene,shared,planes,probes,meter,frame,goTo,setEV:v=>{ fixedEV = v; },evFrom,me,place,get ev(){return ev;},
      shot(m,fy,w,h,e){ W = w; H = h; dpr = 1; gl.setPixelRatio(1); gl.setSize(w,h,false); cam.aspect = w/h; cam.fov = fy; cam.updateProjectionMatrix(); sizePlanes(); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false; cam.matrixWorld.fromArray(m); cam.matrixWorldInverse.copy(cam.matrixWorld).invert(); cam.position.setFromMatrixPosition(cam.matrixWorld); const q = meter(); fixedEV = e??evFrom(q); const um = cam.updateMatrixWorld; cam.updateMatrixWorld = ()=>{}; frame(); cam.updateMatrixWorld = um; cam.matrixAutoUpdate = cam.matrixWorldAutoUpdate = true; return [q,fixedEV]; }};
    $('load').remove(); document.title = 'ready'; return;
  }
  goTo(0); if(spotted&&canStand(spotted[0],spotted[1])){ [me.x,me.y,me.yaw,me.pitch] = spotted; mark(-1); place(); cam.updateMatrixWorld(); evGoal = ev = evFrom(meter()); }
  frame(); nav.hidden = false; st.hidden = false; $('load').classList.add('gone');
  tip.textContent = matchMedia('(pointer:coarse)').matches ? 'Drag to look around. Use the circle to walk.' : 'Drag to look around. Walk with W A S D or the arrow keys.';
  tip.hidden = false; tipOn = true; setTimeout(hideTip,9000); requestAnimationFrame(t=>{ last = t; loop(t); performance.mark('apartment-open'); });
  (async()=>{ for(let i=0;;i++) try{ await others(); break; }catch(e){ console.warn(e); if(i>3) throw e; await new Promise(r=>setTimeout(r,1500)); } await enrich(); if(!small) lamps.reduce((p,l)=>p.then(l.load),Promise.resolve()); })().catch(e=>console.error(e));
}
start().catch(e=>{ console.error(e); fail('Something did not load. Check your connection and reload the page.'); });
}

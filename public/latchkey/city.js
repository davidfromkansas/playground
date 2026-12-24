'use strict';
/* The view outside: the building on its block, as a living model. Loaded only when someone zooms out of the apartment
   (see "outside" in viewer.js) and cleared from memory again after zooming back in.
   Shapes, streets and trees come from city.b64.json (made by building/src/pack.py). Metres, Y up, x east, z south. */
window.City = {async open(world,say=()=>{}){
const {THREE:T,renderer:gl,opened,inflate,small,calm} = world, V3 = T.Vector3, junk = [], keep = x=>{ junk.push(x); return x; };
const text = async n=>{ const r = await fetch(n); if(!r.ok) throw new Error(n+' '+r.status); return new Uint8Array(await r.arrayBuffer()); };
const image = async(n,max)=>{ const r = await fetch(n); if(!r.ok) throw new Error(n+' '+r.status); const b = await r.blob(), u = URL.createObjectURL(b), i = new Image(); i.src = u; await i.decode(); URL.revokeObjectURL(u); const s = Math.min(1,max/Math.max(i.width,i.height)); let c = i; if(s<1){ c = document.createElement('canvas'); c.width = i.width*s; c.height = i.height*s; c.getContext('2d').drawImage(i,0,0,c.width,c.height); }
  const t = keep(new T.Texture(c)); t.anisotropy = Math.min(small?4:8,gl.capabilities.getMaxAnisotropy()); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.needsUpdate = true; gl.initTexture(t); t.image = {width:c.width,height:c.height}; return t; };
const [raw,texG,texGL,texWL] = await Promise.all([text('city.b64.json'),image('city-ground.jpg',small?1600:4096),image('city-ground-light.jpg',1024),image('city-wall-light.jpg',1024)]);
const pack = opened(raw), H = pack.head, body = (await inflate(pack.next())).slice().buffer; // a clean copy, so numbers line up
const [X0,X1,Y0,Y1] = H.bounds, rnd = (s=>()=>{ let t = s += 0x6D2B79F5; t = Math.imul(t^t>>>15,t|1); t ^= t+Math.imul(t^t>>>7,t|61); return ((t^t>>>14)>>>0)/4294967296; })(4711), pick = a=>a[rnd()*a.length|0], TAU = Math.PI*2;

/* ---------- light ---------- */
const az = 238*Math.PI/180, el = 31*Math.PI/180, SUN = new V3(Math.sin(az)*Math.cos(el),Math.sin(el),-Math.cos(az)*Math.cos(el));
const shared = {uTime:{value:0},uSun:{value:SUN},uSh:{value:null},uShD:{value:null},uShM:{value:new T.Matrix4()},uShPx:{value:new T.Vector2()},uGL:{value:texGL},uBox:{value:new T.Vector4(X0,X1,-Y1,-Y0)},uExp:{value:.56},uDepth:{value:0}};
const COMMON = `
precision highp float; precision highp sampler2DShadow;
uniform vec3 uSun; uniform highp sampler2DShadow uSh,uShD; uniform mat4 uShM; uniform vec2 uShPx; uniform sampler2D uGL; uniform vec4 uBox; uniform float uTime,uExp;
varying vec3 vP; varying vec3 vN;
const vec3 SUNC = vec3(3.55,2.92,2.12), SKYC = vec3(.63,.81,1.05);
float h1(float n){ return fract(sin(n*12.9898)*43758.5453); }
float h2(vec2 p){ vec3 q = fract(vec3(p.xyx)*.1031); q += dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f *= f*(3.-2.*f); return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y); }
vec3 sky(vec3 d){ float y = max(d.y,0.); vec3 c = mix(vec3(.86,.90,.93),vec3(.17,.36,.74),pow(y,.52)); float s = max(dot(d,uSun),0.); c += vec3(1.,.72,.42)*(.28*pow(s,6.)+.5*pow(s,60.)); return c*1.08; }
// what glass and paint mirror: sky, a jagged line of other rooftops, street
vec3 around(vec3 d){ float a = atan(d.x,d.z)*7., top = .05+.16*h1(floor(a)+3.)*step(.25,h1(floor(a)*1.7)); vec3 c = sky(d); float b = smoothstep(top+.02,top-.02,d.y); vec3 w = mix(vec3(.30,.235,.20),vec3(.40,.39,.38),h1(floor(a)+9.))*(.55+.75*max(dot(normalize(vec3(-d.x,.0,-d.z)),uSun),0.)); c = mix(c,w,b); return mix(c,vec3(.17,.17,.175),smoothstep(-.02,-.12,d.y)); }
float sunlit(vec3 p,vec3 n){
  vec4 q = uShM*vec4(p+n*.09,1.); vec3 s = q.xyz*.5+.5; if(s.x<0.||s.x>1.||s.y<0.||s.y>1.) return 1.; float l = 0.;
  #ifdef CHEAP
    l = texture(uSh,vec3(s.xy,s.z-.0006)); l = min(l,texture(uShD,vec3(s.xy,s.z-.0006)));
  #else
    float a = h2(gl_FragCoord.xy)*6.283; mat2 r = mat2(cos(a),sin(a),-sin(a),cos(a)); vec2 e = uShPx*1.7; float k = 0.;
    for(int i=0;i<TAPS;i++){ float t = float(i)*2.4, w = sqrt((float(i)+.5)/float(TAPS)); vec2 o = r*vec2(cos(t),sin(t))*w*e; l += texture(uSh,vec3(s.xy+o,s.z-.0006)); k += texture(uShD,vec3(s.xy+o,s.z-.0006)); }
    l = min(l,k)/float(TAPS);
  #endif
  return l; }
vec3 decode(vec3 c){ return c*c*1.5; }
vec3 groundLight(vec2 xz){ return decode(texture2D(uGL,vec2((xz.x-uBox.x)/(uBox.y-uBox.x),(uBox.w-xz.y)/(uBox.w-uBox.z))).rgb); }
vec4 show(vec3 c,float a){ c *= uExp; c = mix(c,vec3(dot(c,vec3(.3,.59,.11))),-.10); c = max(c,0.); c = (c*(2.51*c+.03))/(c*(2.43*c+.59)+.14); c = clamp(c,0.,1.); c = mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c)); return vec4(c+(h2(gl_FragCoord.xy+fract(uTime)*61.)-.5)*.007,a); }
bool gone(vec3 p){ vec2 a = min(p.xz-uBox.xz,uBox.yw-p.xz); return min(a.x,a.y)<.0; }
`;
// everything solid: street furniture, cars, people. MOVER adds a place, a direction and own colours per copy
const VS = `
#ifdef MOVER
attribute vec4 iA,iB; attribute vec3 c1,c2,c3,c4; varying vec4 vB; uniform float uHip; uniform mat4 uTurn;
#endif
attribute vec4 color; attribute vec4 mat; attribute vec2 tuv;
varying vec3 vP; varying vec3 vN; varying vec3 vC; varying vec4 vM; varying vec2 vU;
void main(){
  vec3 p = position, n = normal; vC = color.rgb*color.rgb; vM = vec4(mat.rg,mat.b*mat.b*4.,mat.a*255.); vU = tuv;
  #ifdef MOVER
    vB = iB; float slot = floor(color.a*255.+.5); if(slot>.5) vC = slot<1.5?c1:slot<2.5?c2:slot<3.5?c3:slot<4.5?c4:c1*.35+.02; vM.w = mat.a*255.; if(slot>.5&&slot<1.5&&uHip==0.) vM.w = 9.;
    #ifdef LIMB
      float l = floor(tuv.x+.5), k = tuv.y, ph = iB.x, A = iB.y; float s = mod(l,2.)<.5?-1.:1.;
      if(l>.5&&l<2.5){ float a = sin(ph)*s*.52*A, b = -max(0.,sin(ph+(s>0.?1.9:5.04)))*.95*A*step(.47,k); vec2 q = p.xy-vec2(0.,uHip*.55); float c = cos(b), d = sin(b); if(k>.47){ p.xy = vec2(q.x*c-q.y*d,q.x*d+q.y*c)+vec2(0.,uHip*.55); } q = p.xy-vec2(0.,uHip); c = cos(a); d = sin(a); p.xy = vec2(q.x*c-q.y*d,q.x*d+q.y*c)+vec2(0.,uHip); }
      else if(l>2.5&&l<4.5){ float a = -sin(ph)*s*.5*A; if(iB.w>.86&&l>3.5) a = 1.25; vec2 q = p.xy-vec2(0.,1.4); float c = cos(a), d = sin(a); p.xy = vec2(q.x*c-q.y*d,q.x*d+q.y*c)+vec2(0.,1.4); }
      else if(l>4.5){ float w = ph+(l<5.5?0.:3.1416), a = 1.0+.36*sin(w), b = -1.35-.38*cos(w); vec2 h = vec2(-.12,1.02), kn = h+vec2(0.,-.42), q; float c, d; if(k>.47){ q = p.xy-kn; c = cos(b); d = sin(b); p.xy = kn+vec2(q.x*c-q.y*d,q.x*d+q.y*c); } q = p.xy-h; c = cos(a); d = sin(a); p.xy = h+vec2(q.x*c-q.y*d,q.x*d+q.y*c); }
      p.y += abs(cos(ph))*.03*A;
    #endif
    p *= iB.z; float c = cos(iA.w), s2 = sin(iA.w); p = vec3(p.x*c+p.z*s2,p.y,-p.x*s2+p.z*c)+iA.xyz; n = vec3(n.x*c+n.z*s2,n.y,-n.x*s2+n.z*c);
  #endif
  vP = p; vN = n; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`;
const FS = `${COMMON}
varying vec3 vC; varying vec4 vM; varying vec2 vU;
#ifdef MOVER
varying vec4 vB;
#endif
void main(){
  #ifdef MOVER
    if(gone(vP)) discard;
  #endif
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN); if(dot(N,V)<0.&&vM.w<8.) N = normalize(N+V*(.02-dot(N,V)));
  vec3 col = vC; float rough = vM.x, metal = vM.y, up = N.y*.5+.5;
  vec3 hemi = mix(vec3(.21,.17,.14),SKYC,up), amb = hemi;
  if(vM.w<.5||vM.w>2.5){ vec3 g = groundLight(vP.xz); float k = dot(g,vec3(.34))/.86; k = mix(k,1.,smoothstep(1.,16.,vP.y)); amb = hemi*k; float near = smoothstep(0.,.8,vP.y); amb *= mix(.55+.45*max(N.y,0.),1.,near); }
  else if(vM.w<1.5) amb = hemi*.62;
  float nl = dot(N,uSun), sh = nl>0. ? sunlit(vP,N) : 0.; if(vP.y<-.8){ float in1 = max(0.,min(uBox.w-vP.z,vP.z-uBox.z)); if(vP.x>uBox.x+.3&&vP.x<uBox.y-.3&&in1>.02&&vP.y>-8.9){ amb *= .55*exp(-in1*.22); sh *= exp(-in1*.5); amb += vec3(.10,.065,.03)*exp(-abs(fract(in1/9.)-.5)*5.); } } vec3 res = col*(1.-metal)*(amb+SUNC*max(nl,0.)*sh);
  vec3 R = reflect(-V,N); float nv = max(dot(N,V),.02), f = .04+.96*pow(1.-nv,5.)*(1.-rough*.75); vec3 F = mix(vec3(f),col+(1.-col)*pow(1.-nv,5.),metal);
  float open = clamp(dot(amb,vec3(.34))*1.35,0.,1.); vec3 env = mix(around(R),hemi,clamp(rough*1.5,0.,1.)); 
  #ifdef MOVER
    if(vM.w>8.5) F = max(F,vec3(.055+.5*pow(1.-nv,4.)));  // lacquer
  #endif
  res = res*(1.-f)+env*F*open*(1.-rough*.6);
  vec3 hv = normalize(V+uSun); float a = max(rough*rough,.012), nh = max(dot(N,hv),0.), dd = nh*nh*(a*a-1.)+1.; res += SUNC*F*min(a*a/(3.1416*dd*dd)*.25/max(nv*.8+.2,.1),24.)*max(nl,0.)*sh;
  float e = vM.z; 
  #ifdef MOVER
    if(vM.w>2.5&&vM.w<3.5) e *= .35+3.2*vB.y; 
  #endif
  res += vC*e*(.6+1.6*step(1.5,vM.w)*step(vM.w,2.5)*step(vP.y,-1.));
  gl_FragColor = show(res,1.); }`;
const GROUND = `${COMMON}
uniform sampler2D uTex; varying vec2 vU; varying vec3 vC; varying vec4 vM;
void main(){ vec2 uv = vec2((vP.x-uBox.x)/(uBox.y-uBox.x),(uBox.w-vP.z)/(uBox.w-uBox.z)); vec3 c = texture2D(uTex,uv).rgb; c = pow(c,vec3(2.2)); float d = distance(cameraPosition,vP), fine = smoothstep(90.,15.,d);
  c *= 1.+(vn(vP.xz*38.)-.5)*.34*fine+(vn(vP.xz*9.)-.5)*.10; vec3 V = normalize(cameraPosition-vP), N = vec3(0.,1.,0.); float sh = sunlit(vP,N);
  vec3 r = c*(groundLight(vP.xz)+SUNC*uSun.y*sh); float f = .02+.30*pow(1.-max(V.y,0.),5.); r += sky(reflect(-V,N))*f*.45*sh; gl_FragColor = show(r,1.); }`;
const WALL = `${COMMON}
uniform sampler2D uWL; uniform float uPer; varying vec2 vU; varying vec3 vC; varying vec4 vM;
void main(){
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN); vec2 q = vU/vec2(.215,.0725); float row = floor(q.y); q.x += .5*mod(row,2.); if(mod(row,6.)<.5) q.x = q.x*2.; vec2 id = vec2(floor(q.x),row), f = fract(q), w = fwidth(q);
  float px = max(w.x,w.y), see = smoothstep(.42,.12,px); vec2 m = vec2(.045,.13), e = smoothstep(m-w,m+w,f)*smoothstep(m-w,m+w,1.-f); float brick = mix(.80,e.x*e.y,see), r1 = h2(id), r2 = h2(id+71.);
  vec3 red = mix(vec3(.295,.120,.078),vec3(.215,.085,.060),r1); red = mix(red,vec3(.41,.20,.13),step(.86,r2)); red = mix(red,vec3(.13,.07,.058),step(.95,r1)); red = mix(vec3(.262,.112,.076),red,see*.85+.15*0.);
  float big = vn(vU*vec2(.35,.22))*.6+vn(vU*vec2(1.7,.5)+9.)*.4, drip = vn(vec2(vU.x*3.1,vU.y*.16)); red *= .84+.30*big; red *= 1.-.16*smoothstep(.55,.95,drip); red = mix(red,red*vec3(1.13,.86,.80),smoothstep(44.9,45.1,vU.y)*step(vU.x,199.));  // the renewed brick along the top
  vec3 c = mix(vec3(.25,.205,.175),red*vec3(.66,.565,.61),brick)*vC; vec3 E = vU.x<199. ? decode(texture2D(uWL,vec2(vU.x/uPer,(vU.y+.3)/48.)).rgb) : mix(vec3(.21,.17,.14),SKYC,.5+.5*N.y);
  if(see>.02&&see<=1.){ vec2 b = (smoothstep(vec2(0.),m*1.6,f)-smoothstep(vec2(0.),m*1.6,1.-f))*see*.35; vec3 tx = normalize(vec3(N.z,0.,-N.x)); N = normalize(N+tx*-b.x+vec3(0.,-b.y,0.)); }
  float nl = dot(N,uSun), g = dot(normalize(vN),uSun), sh = g>0. ? sunlit(vP,normalize(vN)) : 0.; gl_FragColor = show(c*(E+SUNC*max(nl,0.)*sh),1.); }`;
const ROOF = `${COMMON}
varying vec2 vU; varying vec3 vC; varying vec4 vM;
void main(){ vec2 g = vU/vec2(1.22,.92), f = fract(g), w = fwidth(g); vec3 c = vec3(.47,.40,.315)*(.86+.22*h2(floor(g)))*(.82+.36*vn(vU*.32)); c *= 1.-.22*smoothstep(.5,.85,vn(vU*.8+4.)); float j = (1.-smoothstep(.02,.02+w.x,f.x)*smoothstep(.02,.02+w.y,f.y))*step(w.x,.6); c *= 1.-.3*j; c *= 1.+(vn(vP.xz*31.)-.5)*.35; float sh = sunlit(vP,vec3(0.,1.,0.)); vec2 e = min(vU-vec2(-8.,-21.7),vec2(7.7,22.3)-vU); float ao = .62+.38*smoothstep(0.,2.,min(e.x,e.y)); gl_FragColor = show(c*(SKYC*ao+SUNC*uSun.y*sh),1.); }`;
const CUT = `${COMMON}
varying vec2 vU; varying vec3 vC; varying vec4 vM;
void main(){ float x = vU.x, y = vU.y, wob = (vn(vec2(x*.22,1.))-.5)*1.1+(vn(vec2(x*1.3,3.))-.5)*.3; vec3 c; float n = vn(vec2(x,y)*7.), s = vn(vec2(x*.7,y*5.+wob*4.));
  if(y>-.22) c = vec3(.055,.055,.058)*(.8+.5*n); else if(y>-.62) c = mix(vec3(.30,.285,.26),vec3(.42,.40,.37),step(.5,vn(vec2(x,y)*11.))); else if(y>-1.5+wob*.4) c = vec3(.17,.105,.062)*(.7+.6*n); else if(y>-4.4+wob) c = mix(vec3(.36,.215,.115),vec3(.27,.155,.085),s)*(.85+.3*n); else if(y>-7.1+wob*.8) c = mix(vec3(.46,.33,.19),vec3(.38,.255,.145),s)*(.85+.3*n); else { float k = vn(vec2(x*.9+y*.4,y*1.6)); c = mix(vec3(.20,.195,.19),vec3(.31,.30,.285),smoothstep(.3,.7,k))*(.8+.4*n); }
  vec2 g = vec2(x,y)*1.7, i = floor(g), o = fract(g)-.5-(vec2(h2(i),h2(i+9.))-.5)*.5; float r = .12+.17*h2(i+4.); if(y<-1.6&&h2(i+31.)>.62&&length(o*vec2(1.,1.3))<r) c = mix(vec3(.33,.31,.285),vec3(.45,.42,.38),h2(i+7.))*(1.1+o.y*1.4);
  vec3 N = normalize(vN); N = normalize(N+vec3((n-.5)*.4,(s-.5)*.35,(n-.5)*.4)); float nl = dot(N,uSun); gl_FragColor = show(c*(mix(vec3(.26,.24,.23),SKYC,.5+.5*N.y)*.8+SUNC*max(nl,0.)*sunlit(vP,normalize(vN))),1.); }`;
// windows: the rooms behind them are worked out per pixel, so each one has walls, furniture, lamps and people without any shapes
const WINV = `attribute vec4 iW; attribute vec4 iS; varying vec3 vP; varying vec3 vN; varying vec2 vQ; flat varying vec4 vS; varying vec3 vT;
void main(){ vec3 t = vec3(cos(iW.w),0.,-sin(iW.w)); vec3 p = iW.xyz+t*position.x*iS.x+vec3(0.,position.y*iS.y,0.); vP = p; vT = t; vN = vec3(sin(iW.w),0.,cos(iW.w)); vQ = vec2(position.x*iS.x,position.y*iS.y); vS = iS; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`;
const WINF = `${COMMON}
varying vec2 vQ; flat varying vec4 vS; varying vec3 vT; uniform float uAlpha;
float box2(vec2 p,vec2 c,vec2 s){ vec2 d = abs(p-c)-s; return max(d.x,d.y); }
float person(vec2 p,float h){ float d = length((p-vec2(0.,h-.13))*vec2(1.1,.95))-.105; d = min(d,box2(p,vec2(0.,h*.62),vec2(.17-.05*smoothstep(h*.7,h*.86,p.y),h*.22))-.03); return min(d,box2(p,vec2(0.,h*.25),vec2(.13,h*.25))-.02); }
void main(){
  vec3 N = normalize(vN), V = normalize(cameraPosition-vP), d = -V; vec3 r = vec3(dot(d,vT),d.y,-dot(d,N)); r.z = max(r.z,.02); // r.z: into the room
  float w = vS.x, h = vS.y, id = vS.z, kind = vS.w, a = h1(id), b = h1(id+17.), c0 = h1(id+41.); vec2 q = vQ; float hw = w*.5;
  float px = length(fwidth(q))*.7, fr = .055, bar = 1e3; 
  r.x += r.x<0.?-1e-4:1e-4; r.y += r.y<0.?-1e-4:1e-4; float edge = min(min(hw-abs(q.x),q.y),h-q.y); bar = edge-fr; int panes = kind>.5 ? 1 : w>2.5 ? 3 : w>1.5 ? 2 : 1; float pw = w/float(panes); float xx = mod(q.x+hw,pw); if(panes>1) bar = min(bar,max(min(xx,pw-xx)-.035,-1.)+ (edge<0.?0.:0.)); if(kind<.5) bar = min(bar,abs(q.y-h*.5)-.026);
  float glass = smoothstep(-px,px,bar); float nl = max(dot(N,uSun),0.), sh = nl>0. ? sunlit(vP,N) : 0.; vec3 lightE = mix(vec3(.21,.17,.14),SKYC,.5)*.72+SUNC*nl*sh;
  // the room
  vec3 o = vec3(q.x,q.y+(kind<.5?.86:.35),0.); float D = kind<.5?4.3:7., W = kind<.5?1.95:3.2, HH = kind<.5?2.5:3.; float tx = ((r.x>0.?W:-W)-o.x)/r.x, ty = ((r.y>0.?HH:0.)-o.y)/r.y, tz = D/r.z, t = min(min(abs(tx),abs(ty)),tz); vec3 p = o+r*t; bool side = abs(ty)<=min(abs(tx),tz), back = !side&&tz<abs(tx);
  float evening = step(kind<.5?.60:0.,b); vec3 paint = mix(vec3(.66,.62,.54),mix(vec3(.55,.60,.58),vec3(.70,.58,.42),c0),step(.55,a)); vec3 m = paint; 
  if(side) m = r.y>0. ? vec3(.78,.76,.72) : vec3(.36,.20,.10)*(.8+.3*step(.5,fract(p.x*5.)));
  else if(back){ if(kind<.5){ float pic = box2(p.xy,vec2((c0-.5)*2.,1.55),vec2(.42,.3)); m = pic<0. ? (pic>-.04?vec3(.1):mix(vec3(.5,.2,.12),vec3(.12,.3,.42),h1(id+floor(p.x*6.)+floor(p.y*7.)))) : m; m = box2(p.xy,vec2((a-.5)*2.6,1.),vec2(.4,1.05))<0.&&a>.5 ? vec3(.5,.45,.38) : m; } 
    else if(kind>1.5){ vec2 g = vec2(floor(p.x*5.5),floor(p.y*3.2)); float gd = h2(g+id); m = fract(p.y*3.2)<.12 ? vec3(.5) : mix(mix(vec3(.75,.15,.08),vec3(.85,.62,.1),h2(g+3.)),mix(vec3(.15,.42,.16),vec3(.12,.28,.6),h2(g+5.)),step(.5,gd))*(.6+.5*h2(g+8.)); } else m = vec3(.62,.52,.40)*(.85+.2*step(.5,fract(p.x*.8))); }
  float fall = exp(-t*r.z*.62); vec3 I = SKYC*.42*fall*(.4+.6*fall)+SUNC*nl*sh*.16*exp(-t*r.z*.9); 
  vec3 lampC = mix(vec3(1.,.62,.28),vec3(1.,.84,.62),c0)*(kind<.5?1.25:2.1); float lp = 1./(1.+dot(p-vec3((a-.5)*2.,2.15,2.2),p-vec3((a-.5)*2.,2.15,2.2))*.42); I += evening*lampC*lp*1.35;
  float tv = kind<.5&&fract(b*7.)>.80 ? 1. : 0.; I += tv*vec3(.25,.42,.85)*(.35+.4*vn(vec2(uTime*2.3,id)))*exp(-t*r.z*.25);
  vec3 col = m*I; if(kind<.5&&side&&r.y>0.&&evening>.5) col += lampC*.9*smoothstep(.34,.28,length(p.xz-vec2((a-.5)*2.,2.2)));
  // flat things standing in the room: a sofa or table, a plant at the window, someone walking about
  { float z = 2.7, k = z/r.z; vec2 e = o.xy+r.xy*k; if(k<t){ float s = kind<.5 ? box2(e,vec2((c0-.5)*1.6,.38),vec2(.95,.38))-.05 : box2(e,vec2((c0-.5)*2.,.5),vec2(1.3,.5)); if(s<0.) col = mix(vec3(.30,.10,.07),vec3(.10,.16,.22),a)*(1.1-.5*step(e.y,.42))*(SKYC*.10+evening*lampC*.42); } }
  float who = kind<.5 ? step(.70,h1(id+5.)) : 1.; if(who>.5){ float sp = .16+.2*h1(id+8.), ph = uTime*sp+id, x = (kind<.5?1.05:2.2)*sin(ph)+.25*sin(ph*2.7); x = mix(x,floor(x*2.)/2.+.2*smoothstep(.2,.8,fract(x*2.)),.7); float z = 1.15+.8*h1(id+6.), k = z/r.z; vec2 e = o.xy+r.xy*k; if(k<t){ e.x -= x; e.y -= .012*abs(sin(ph*18.)); float hh = 1.6+.2*h1(id+7.), s = person(e,hh); if(s<0.){ vec3 cl = e.y>hh-.25 ? (e.y>hh-.1?vec3(.05,.035,.03):vec3(.45,.28,.19)) : e.y>hh*.48 ? .15+.55*vec3(h1(id+1.),h1(id+2.),h1(id+3.)) : vec3(.07,.08,.13); col = cl*(SKYC*.34+evening*lampC*.6); } } }
  if(kind<.5){ 
    if(fract(a*5.)>.72&&q.y<.52){ vec2 e = q-vec2((fract(c0*9.)-.5)*w*.6,0.); float l = length((e-vec2(0.,.25))*vec2(1.,.9))-(.17+.05*sin(atan(e.x,e.y-.25)*9.+id)); if(l<0.) col = vec3(.05,.13,.035)*(.6+e.y*2.2)*(lightE*.7+.2); if(box2(e,vec2(0.,.05),vec2(.09,.06))<0.) col = vec3(.5,.23,.13)*lightE*.6; }
    // blinds, let down by different amounts
    float pane = panes>1 ? floor((q.x+hw)/pw) : 0., dr = h1(id*3.+pane*7.), drop = dr<.25?0.:dr<.55?.32:dr<.8?.55:1.; float yb = h*(1.-drop); if(q.y>yb&&drop>0.){ float sl = fract(q.y*22.), see = smoothstep(.5,.15,fwidth(q.y*22.)); vec3 bl = (h1(id+2.)>.5?vec3(.66,.64,.58):vec3(.60,.55,.46))*(lightE*.40+evening*lampC*.12)*(1.-.35*see*step(sl,.3)); col = bl; }
    float cu = h1(id+23.); if(cu>.72){ float cw = .16+.1*cu; if(abs(q.x)>hw-cw*w){ float fo = .7+.3*sin(q.x*70.); col = mix(vec3(.62,.58,.5),vec3(.36,.16,.12),step(.88,cu))*fo*(lightE*.38+evening*lampC*.15); } }
  } else if(kind>1.5&&kind<2.5&&q.y<1.75){ vec2 g = q*vec2(2.3,2.6); vec2 i = floor(g); vec2 f = fract(g)-.5; vec3 pep = mix(vec3(.62,.03,.02),vec3(.72,.16,.02),h2(i)); col = pep*(.35+.75*smoothstep(.52,.1,length(f+.12)))*(lightE*.55+.2); if(length(f)>.5) col = vec3(.05,.10,.02)*lightE; }
  float nv = max(dot(N,V),0.), F = .045+.955*pow(1.-nv,5.); F = min(F*1.7+.035,1.); vec3 wob = N; wob.x += (h1(id+floor((q.x+hw)/pw)*3.+step(h*.5,q.y)*5.)-.5)*.035; wob.y += (h1(id*2.+floor((q.x+hw)/pw)+step(h*.5,q.y)*9.)-.5)*.03; vec3 R = reflect(-V,normalize(wob)); col = col*(1.-F)*.86+around(R)*F; vec3 hv = normalize(V+uSun); col += SUNC*2.5*pow(max(dot(normalize(wob),hv),0.),900.)*sh*F*6.;
  vec3 frame = (kind<.5?vec3(.115,.12,.11):vec3(.05))*lightE*(.8+.4*step(edge,fr)); float shade = 1.-.55*smoothstep(.16,0.,h-q.y)*step(kind,.5); col = mix(frame,col*mix(1.,shade,.5),glass); gl_FragColor = show(col,uAlpha); }`;
const LEAFV = `attribute vec4 lp; attribute vec4 ln; varying vec3 vP; varying vec3 vN; varying vec2 vQ; varying float vH; varying vec3 vC; uniform float uScale,uTime; 
#ifdef TREES
attribute vec4 iA; attribute vec4 iB; attribute vec3 c1;
#endif
uniform vec3 uCol;
void main(){ vec3 p = lp.xyz*uScale, n = normalize(ln.xyz); float s = lp.w*uScale, r = ln.w*6.283; vH = ln.w;
  #ifdef TREES
    float c = cos(iB.w), q = sin(iB.w); p *= vec3(iB.y*2.9,iB.x,iB.y*2.9); p = vec3(p.x*c+p.z*q,p.y,-p.x*q+p.z*c)+iA.xyz; n = vec3(n.x*c+n.z*q,n.y,-n.x*q+n.z*c); s *= (iB.x*.45+iB.y*1.3); vC = c1; p += vec3(sin(uTime*.9+p.x*.35),0.,cos(uTime*.8+p.z*.3))*.05*lp.y;
  #else
    vC = uCol;
  #endif
  vec3 a = normalize(cross(abs(n.y)>.9?vec3(1.,0.,0.):vec3(0.,1.,0.),n)), b = cross(n,a); vec3 u = a*cos(r)+b*sin(r), v = cross(n,u); vec3 tilt = n*(.55*sin(r*3.)); p += (u+tilt)*position.x*s+(v+tilt.zxy*.4)*position.y*s; vQ = position.xy*.5+.5; vP = p; vN = n; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`;
const LEAFF = `${COMMON}
uniform sampler2D uLeaf; varying vec2 vQ; varying float vH; varying vec3 vC;
void main(){ vec4 t = texture2D(uLeaf,vQ); float a = clamp((t.a-.42)/max(fwidth(t.a),.0001)+.5,0.,1.); if(a<.06) discard; vec3 N = normalize(vN), V = normalize(cameraPosition-vP); vec3 c = vC*(.55+.75*t.r)*(.72+.5*vH); c = mix(c,c*vec3(1.35,1.02,.6),step(.72,vH)*.6);
  float nl = dot(N,uSun), sh = sunlit(vP,uSun*.6); vec3 L = SUNC*sh*(max(nl*.75+.25,0.)*.85+.55*pow(max(dot(-V,uSun),0.),3.)*vec3(1.1,1.05,.45)); vec3 g = mix(vec3(.13,.12,.08),SKYC*.92,N.y*.5+.5); gl_FragColor = show(c*(g+L),a); }`;
const LENSV = `attribute vec4 iA; attribute vec4 iB; attribute float on; varying vec2 vQ; varying float vK; varying float vOn; void main(){ vec3 t = vec3(-sin(iA.w),0.,-cos(iA.w)); vec3 p = iA.xyz+(t*position.x+vec3(0.,position.y,0.))*iB.x; vQ = position.xy; vK = iB.y; vOn = on; gl_Position = projectionMatrix*viewMatrix*vec4(p,1.); }`;
const LENSF = `${COMMON} varying vec2 vQ; varying float vK; varying float vOn; void main(){ float l = length(vQ); vec3 c = vK<.5?vec3(1.,.06,.03):vK<1.5?vec3(1.,.55,.04):vK<2.5?vec3(.08,1.,.42):vK<3.5?vec3(1.,.28,.05):vec3(.95,1.,1.);
  float m = vK<2.5 ? step(l,.98) : 0.; if(vK>2.5&&vK<3.5){ vec2 q = vQ; m = step(max(abs(q.x)-.42,abs(q.y+.25)-.42),0.); for(int i=0;i<4;i++) m = max(m,step(max(abs(q.x+.36-.24*float(i))-.085,abs(q.y-.45)-.42),0.)); m = max(m,step(max(abs(q.x-.6)-.09,abs(q.y+.05)-.3),0.)); }
  if(vK>3.5){ vec2 q = vQ; m = step(length(q-vec2(0.,.78)),.17); m = max(m,step(max(abs(q.x)-.15,abs(q.y-.25)-.34),0.)); m = max(m,step(max(abs(abs(q.x+q.y*.0)-(.10+.28*(-.05-q.y)))-.09,abs(q.y+.5)-.45),0.)); m = max(m,step(max(abs(abs(q.x)-(.15+.35*(.5-q.y)))-.06,abs(q.y-.25)-.28),0.)); }
  if(m<.5||(vK>2.5&&vOn<.5)) discard; vec3 r = c*(vOn>.5 ? (vK<2.5?3.4-1.4*l:2.6) : .045); gl_FragColor = show(r,1.); }`;
const SKYF = `${COMMON} void main(){ vec3 d = normalize(vP-cameraPosition); vec3 c = sky(d); 
  if(d.y>0.){ vec2 p = d.xz/(d.y+.12)*1.15+uTime*.004; float n = vn(p*1.3)*.5+vn(p*2.9+3.)*.27+vn(p*6.1)*.15+vn(p*12.7)*.08; float k = smoothstep(.52,.80,n)*smoothstep(.0,.22,d.y); c = mix(c,mix(vec3(1.10,1.06,1.0),vec3(.80,.85,.93),smoothstep(.62,.95,n)),k*.85); }
  float t = (uFloor-cameraPosition.y)/d.y; if(d.y<0.){ vec3 p = cameraPosition+d*t; vec2 ce = vec2((uBox.x+uBox.y)*.5,(uBox.z+uBox.w)*.5), hs = vec2(uBox.y-uBox.x,uBox.w-uBox.z)*.5+1.8; vec2 q = p.xz-ce; float far = length(q); vec3 g = vec3(.80,.79,.77); 
    vec2 o = -uSun.xz/uSun.y*6.; vec2 e = abs(q-o)-hs-4.; float s = length(max(e,0.))+min(max(e.x,e.y),0.); float dark = 1.-smoothstep(-9.,9.,s); e = abs(q)-hs; s = length(max(e,0.)); float ao = exp(-s*.16); g *= 1.-.52*dark; g *= 1.-.42*ao; c = mix(g,c,smoothstep(90.,520.,far)); }
  gl_FragColor = show(c,1.); }`;
const PUFFV = `attribute vec4 iA; varying vec2 vQ; varying float vA; varying float vS; uniform float uTime; void main(){ float t = fract(iA.w+uTime*.11), s = .35+t*2.6; vec3 c = iA.xyz+vec3(t*t*3.2+.35*sin(uTime*.7+iA.w*40.)*t,t*6.5,-t*1.1+.3*cos(uTime*.6+iA.w*31.)*t); vec4 m = viewMatrix*vec4(c,1.); m.xy += position.xy*s; vQ = position.xy; vS = iA.w; vA = smoothstep(0.,.08,t)*pow(1.-t,1.6); gl_Position = projectionMatrix*m; }`;
const PUFFF = `${COMMON} varying vec2 vQ; varying float vA; varying float vS; void main(){ float l = length(vQ), n = vn(vQ*1.6+vS*50.+uTime*.25)*.6+vn(vQ*3.7-uTime*.3+vS*20.)*.4; float a = smoothstep(1.,.15,l+(n-.5)*.9)*vA*.42; gl_FragColor = show(vec3(1.35,1.27,1.16)*(.8+.3*vQ.y),a); }`;
const BIRDV = `attribute vec4 iA; attribute float iF; attribute vec3 position2; varying vec3 vP; varying vec3 vN; void main(){ vec3 p = position; float f = sin(iF)*.7; p.y += abs(p.z)*f; p *= 1.5; float c = cos(iA.w), s = sin(iA.w); vN = vec3(0.,1.,0.); vP = vec3(p.x*c+p.z*s,p.y,-p.x*s+p.z*c)+iA.xyz; gl_Position = projectionMatrix*viewMatrix*vec4(vP,1.); }`;
const BIRDF = `${COMMON} void main(){ gl_FragColor = show(vec3(.17,.18,.21)*(SKYC+SUNC*.4),1.); }`;
const DEPTHF = `precision highp float; varying vec3 vP; uniform vec4 uBox; void main(){ 
#ifdef MOVER
  vec2 a = min(vP.xz-uBox.xz,uBox.yw-vP.xz); if(min(a.x,a.y)<0.) discard;
#endif
gl_FragColor = vec4(1.); }`;
const LEAFD = `precision highp float; uniform sampler2D uLeaf; varying vec2 vQ; void main(){ if(texture2D(uLeaf,vQ).a<.45) discard; gl_FragColor = vec4(1.); }`;

const TAPS = small ? 5 : 9, mat = (vs,fs,o={},u={})=>keep(new T.ShaderMaterial({vertexShader:vs,fragmentShader:fs,uniforms:{...shared,...u},...o,defines:{TAPS,...o.defines}}));
/* ---------- shapes ---------- */
const view = (Type,at,n)=>new Type(body,at,n), attr = (a,size,norm)=>new T.BufferAttribute(a,size,norm);
function shape(name,inst){ const m = H.mesh[name], g = keep(inst ? new T.InstancedBufferGeometry() : new T.BufferGeometry()), s = m.s, q = view(Int16Array,m.at[0],m.nv*4), p = new Float32Array(m.nv*3); for(let i=0;i<m.nv;i++) for(let k=0;k<3;k++) p[i*3+k] = q[i*4+k]/32767*s;
  g.setAttribute('position',attr(p,3)); g.setAttribute('normal',attr(view(Int8Array,m.at[1],m.nv*4),4,true)); g.setAttribute('color',attr(view(Uint8Array,m.at[2],m.nv*4),4,true)); g.setAttribute('mat',attr(view(Uint8Array,m.at[3],m.nv*4),4,true)); const u = view(Int16Array,m.at[4],m.nv*2); g.setAttribute('tuv',attr(Float32Array.from(u,v=>v/100),2)); g.setIndex(attr(m.nv<65536?view(Uint16Array,m.at[5],m.ni):view(Uint32Array,m.at[5],m.ni),1)); return g; }
const data = n=>{ const d = H.data[n]; return {n:d.n,w:d.w,a:view(Float32Array,d.at,d.n*d.w)}; };
const scene = new T.Scene(), still = [], moving = []; scene.matrixWorldAutoUpdate = false;
const depth = mat(VS,DEPTHF,{side:T.DoubleSide});
function add(g,m,o={}){ const me = new T.Mesh(g,m); me.frustumCulled = false; me.matrixAutoUpdate = false; me.renderOrder = o.order||0; scene.add(me); if(o.shade){ me.userData.depth = o.depth||depth; me.userData.show = m; (o.live?moving:still).push(me); } return me; }
add(shape('ground'),mat(VS,GROUND,{},{uTex:{value:texG}}),{order:3});
add(shape('wall'),mat(VS,WALL,{},{uWL:{value:texWL},uPer:{value:H.per}}),{shade:true});
add(shape('roof'),mat(VS,ROOF),{shade:true}); add(shape('cut'),mat(VS,CUT),{order:2});
add(shape('solid'),mat(VS,FS),{shade:true,order:1});
const quad = (g=new T.InstancedBufferGeometry(),c=true)=>{ keep(g); g.setAttribute('position',attr(new Float32Array(c?[-1,-1,0,1,-1,0,1,1,0,-1,1,0]:[-.5,0,0,.5,0,0,.5,1,0,-.5,1,0]),3)); g.setIndex([0,1,2,0,2,3]); return g; }, ia = (a,s,norm)=>new T.InstancedBufferAttribute(a,s,norm);
const W = data('win'), S = data('shop'), wPos = [], wS = []; let home;
for(let i=0;i<W.n;i++){ const o = i*W.w, r = [W.a[o],W.a[o+2],-W.a[o+1],W.a[o+3]], s = [W.a[o+4],W.a[o+5],i*1.37+.5,0]; if(i===H.home){ home = {r,s}; continue; } wPos.push(...r); wS.push(...s); }
for(let i=0;i<S.n;i++){ const o = i*S.w; wPos.push(S.a[o],S.a[o+2],-S.a[o+1],S.a[o+3]); wS.push(S.a[o+4],S.a[o+5],700+i*3.1,S.a[o+6]); }
const panes = (r,s,m,o)=>{ const g = quad(undefined,false); g.setAttribute('iW',ia(new Float32Array(r),4)); g.setAttribute('iS',ia(new Float32Array(s),4)); g.instanceCount = r.length/4; return add(g,m,o); };
panes(wPos,wS,mat(WINV,WINF,{},{uAlpha:{value:1}}));
const homeGlass = panes(home.r,home.s,mat(WINV,WINF,{transparent:true,depthWrite:false},{uAlpha:{value:1}}),{order:9}), homeHole = panes(home.r,home.s,mat(WINV,`void main(){ gl_FragColor = vec4(0.); }`,{colorWrite:false}),{order:-9});
/* leaves: one small picture of a twig, drawn here */
const leafPic = (()=>{ const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.translate(128,128); for(let i=0;i<64;i++){ const a = rnd()*TAU, d = Math.sqrt(rnd())*108, s = 11+rnd()*8, v = 120+rnd()*135|0; g.save(); g.translate(Math.cos(a)*d,Math.sin(a)*d); g.rotate(rnd()*TAU); g.fillStyle = `rgb(${v},${v},${v})`; g.beginPath(); g.moveTo(0,-s); g.bezierCurveTo(s*.75,-s*.55,s*.7,s*.4,0,s); g.bezierCurveTo(-s*.7,s*.4,-s*.75,-s*.55,0,-s); g.fill(); g.strokeStyle = `rgba(60,60,60,.35)`; g.lineWidth = 2; g.beginPath(); g.moveTo(0,-s*.8); g.lineTo(0,s*.9); g.stroke(); g.restore(); }
  const im = g.getImageData(0,0,256,256); for(let i=0;i<im.data.length;i+=4) if(!im.data[i+3]) im.data[i] = im.data[i+1] = im.data[i+2] = 150; const t = keep(new T.DataTexture(new Uint8Array(im.data),256,256)); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.magFilter = T.LinearFilter; t.needsUpdate = true; return t; })();
const leafQuad = (name,share)=>{ const d = H.data[name], n = d.n*share|0, q = view(Int16Array,d.at[0],d.n*4), w = view(Int8Array,d.at[1],d.n*4); return {d,n,q,w}; };
const TREE = data('trees'), FALL = [[.115,.165,.035],[.15,.18,.035],[.30,.215,.030],[.42,.215,.022],[.40,.125,.020],[.10,.15,.04],[.36,.25,.035]], kinds = [[],[],[]];
for(let i=0;i<TREE.n;i++){ const o = i*TREE.w, [x,y,tr,h,r] = TREE.a.subarray(o,o+6); kinds[r<1.5?2:i%2].push({x,y,h,r,a:rnd()*TAU,c:pick(FALL).map(v=>v*(.85+rnd()*.3))}); }
kinds.forEach((list,k)=>{ if(!list.length) return; // wood: one shape repeated; leaves: all copies laid out as single cards
  const g = shape('trunk'+k,true), A = [], B = [], C = []; list.forEach(t=>{ A.push(t.x,.1,-t.y,t.a); B.push(0,0,t.h,.5); C.push(1,1,1); }); for(const [n,v,s] of [['iA',A,4],['iB',B,4],['c1',C,3],['c2',C,3],['c3',C,3],['c4',C,3]]) g.setAttribute(n,ia(new Float32Array(v),s)); g.instanceCount = list.length; add(g,mat(VS,FS.replace('if(gone(vP)) discard;',''),{defines:{MOVER:1}},{uHip:{value:0}}),{shade:true,depth:mat(VS,DEPTHF,{side:T.DoubleSide,defines:{MOVER:1}},{uHip:{value:0}})});
  const L = leafQuad('leaf'+k,small?.6:1), N = L.n*list.length, lp = new Float32Array(N*4), ln = new Int8Array(N*4), a = new Float32Array(N*4), b = new Float32Array(N*4), c = new Float32Array(N*3); let j = 0; for(const t of list) for(let i=0;i<L.n;i++,j++){ for(let m=0;m<4;m++){ lp[j*4+m] = L.q[i*4+m]/32767; ln[j*4+m] = L.w[i*4+m]; } if(small) lp[j*4+3] *= 1.25; a.set([t.x,.1,-t.y,0],j*4); b.set([t.h,t.r,0,t.a],j*4); c.set(t.c,j*3); }
  const q = quad(); q.setAttribute('lp',ia(lp,4)); q.setAttribute('ln',ia(ln,4,true)); q.setAttribute('iA',ia(a,4)); q.setAttribute('iB',ia(b,4)); q.setAttribute('c1',ia(c,3)); q.instanceCount = N; const u = {uLeaf:{value:leafPic},uScale:{value:L.d.s},uCol:{value:new V3()}}, o = {side:T.DoubleSide,defines:{TREES:1,CHEAP:1}}; add(q,mat(LEAFV,LEAFF,{...o,alphaToCoverage:true},u),{shade:true,order:5,depth:mat(LEAFV,LEAFD,o,u)}); });
{ const L = leafQuad('bush',small?.7:1), q = quad(), u = {uLeaf:{value:leafPic},uScale:{value:L.d.s},uCol:{value:new V3(.085,.145,.04)}}; q.setAttribute('lp',ia(L.q.subarray(0,L.n*4),4,true)); q.setAttribute('ln',ia(L.w.subarray(0,L.n*4),4,true)); q.instanceCount = L.n; const o = {side:T.DoubleSide,defines:{CHEAP:1}}; add(q,mat(LEAFV,LEAFF,{...o,alphaToCoverage:true},u),{shade:true,order:5,depth:mat(LEAFV,LEAFD,o,u)}); }

/* ---------- things that move ---------- */
const lin = h=>[h>>16,h>>8&255,h&255].map(v=>((v/255+.055)/1.055)**2.4*(v>10)+(v<=10?v/255/12.92:0));
function fleet(name,max,o={}){ const g = shape(name,true), A = ia(new Float32Array(max*4),4), B = ia(new Float32Array(max*4),4), c = [1,2,3,4].map(()=>ia(new Float32Array(max*3),3)); A.usage = B.usage = T.DynamicDrawUsage; g.setAttribute('iA',A); g.setAttribute('iB',B); c.forEach((a,i)=>g.setAttribute('c'+(i+1),a)); g.instanceCount = 0; const d = {MOVER:1,...(o.hip?{LIMB:1}:{}),...(small?{CHEAP:1}:{})}, u = {uHip:{value:o.hip||0}}; let fs = FS; if(o.free) fs = fs.replace('if(gone(vP)) discard;',o.free);
  const m = add(g,mat(VS,fs,{defines:d},u),{shade:!o.dark,live:!o.fixed,depth:mat(VS,DEPTHF,{side:T.DoubleSide,defines:d},u),order:o.order||0}); let n = 0;
  return {mesh:m,add(cols){ cols.forEach((k,i)=>c[i].set(k,n*3)); g.instanceCount = n+1; return n++; },put(i,x,y,z,a,ph,amp,size,seed){ const p = A.array, q = B.array; i *= 4; p[i] = x; p[i+1] = z; p[i+2] = -y; p[i+3] = a; q[i] = ph; q[i+1] = amp; q[i+2] = size; q[i+3] = seed; },flush(){ A.needsUpdate = B.needsUpdate = true; }}; }
const PAINTS = [0x15171a,0x15171a,0xd9dadb,0xe6e6e4,0x7d8287,0x9a9fa3,0x3a3f45,0x1d3557,0x6b1218,0x243b2e,0x8a7f6b,0x2b4a73], many = small ? .62 : 1;
const CAR = {sedan:fleet('sedan',40),suv:fleet('suv',40),taxi:fleet('taxi',14),van:fleet('van',12),truck:fleet('truck',6),bus:fleet('bus',4)}, LEN = {sedan:4.5,suv:4.7,taxi:4.5,van:5.5,truck:7,bus:12};
const paintOf = k=>k==='taxi'?lin(0xf2a900):k==='truck'?lin(pick([0x9c1c1c,0x1b4b8a,0x2f6b3a])):k==='van'?lin(pick([0xe8e8e6,0xe8e8e6,0x53331d,0x2a2d31])):lin(pick(PAINTS));
const parked = H.park.filter(([x,y,a])=>{ const u = Math.abs(Math.cos(a))*2.9+Math.abs(Math.sin(a))*1.1, v = Math.abs(Math.sin(a))*2.9+Math.abs(Math.cos(a))*1.1; return x-u>X0&&x+u<X1&&y-v>Y0&&y+v<Y1; }).map(([x,y,a],i)=>{ const k = i%7===3?'van':pick(['sedan','suv','suv','sedan']); return {k,i:CAR[k].add([paintOf(k)]),x,y,a}; }); parked.forEach(p=>CAR[p.k].put(p.i,p.x,p.y,.0,p.a,0,0,1,0));
const arc = (p,q,r,n=8)=>{ const o = []; for(let i=0;i<=n;i++){ const t = i/n; o.push([(1-t)**2*p[0]+2*t*(1-t)*q[0]+t*t*r[0],(1-t)**2*p[1]+2*t*(1-t)*q[1]+t*t*r[1]]); } return o; };
// lanes: points driven along, where to stop, which light to obey (0 the avenue, 1 the side street), how often used
const LANES = [
  {p:[[19.7,45],[19.7,-84]],stop:[19.7,-23.6],g:1,w:3},{p:[[22.7,45],[22.7,-20],[22.4,-84]],stop:[22.7,-23.6],g:1,w:1.5},{p:[[25.9,-84],[25.9,45]],stop:[25.9,-71],g:1,w:3},
  {p:[[19.7,45],[19.7,-29],...arc([19.7,-31],[19.4,-36.4],[12,-36.6]),[-54,-36.6]],stop:[19.7,-23.6],g:1,w:1},{p:[[25.9,-84],[25.9,-66],...arc([25.9,-64],[26.6,-59.6],[36,-59.4]),[50,-59.4]],stop:[25.9,-71],g:1,w:1},
  {p:[[50,-36.6],[-54,-36.6]],stop:[40.2,-36.6],g:0,w:2.4},{p:[[50,-39.7],[-54,-39.7]],stop:[40.2,-39.7],g:0,w:3},{p:[[50,-42.6],[12,-42.6],[-54,-42.9]],stop:[40.2,-42.6],g:0,w:2.4},{p:[[50,-36.6],[33,-36.6],...arc([31,-36.4],[26.4,-35.6],[25.9,-28]),[25.9,45]],stop:[40.2,-36.6],g:0,w:.8},
  {p:[[-54,-53.1],[50,-53.6]],stop:[7.4,-53.1],g:0,w:3},{p:[[-54,-56.3],[50,-56.4]],stop:[7.4,-56.3],g:0,w:3},{p:[[-54,-59.4],[50,-59.4]],stop:[7.4,-59.4],g:0,w:2},{p:[[-54,-59.4],[12,-59.4],...arc([14,-59.4],[19.2,-59.8],[19.7,-67]),[19.7,-84]],stop:[7.4,-59.4],g:0,w:.8}];
const BIKES = [{p:[[16.35,45],[16.35,-84]],stop:[16.35,-23.4],g:1},{p:[[31,-84],[31,45]],stop:[31,-71],g:1},{p:[[50,-33.6],[-54,-33.4]],stop:[40.4,-33.6],g:0}];
for(const l of [...LANES,...BIKES]){ l.s = [0]; for(let i=1;i<l.p.length;i++) l.s.push(l.s[i-1]+Math.hypot(l.p[i][0]-l.p[i-1][0],l.p[i][1]-l.p[i-1][1])); l.len = l.s[l.s.length-1]; l.at = l.p.reduce((b,q,i)=>{ if(!i) return b; const p = l.p[i-1], dx = q[0]-p[0], dy = q[1]-p[1], L2 = dx*dx+dy*dy||1, t = Math.max(0,Math.min(1,((l.stop[0]-p[0])*dx+(l.stop[1]-p[1])*dy)/L2)), d = Math.hypot(p[0]+dx*t-l.stop[0],p[1]+dy*t-l.stop[1]); return d<b.d?{d,s:l.s[i-1]+Math.sqrt(L2)*t}:b; },{d:1e9,s:0}).s; }
const along = (l,s,o)=>{ let i = 1; while(i<l.s.length-1&&l.s[i]<s) i++; const a = l.p[i-1], b = l.p[i], t = (s-l.s[i-1])/(l.s[i]-l.s[i-1]||1); o.x = a[0]+(b[0]-a[0])*t; o.y = a[1]+(b[1]-a[1])*t; o.a = Math.atan2(b[1]-a[1],b[0]-a[0]); return o; };
/* signals: 34 seconds round. light(g): 0 red, 1 amber, 2 green */
let clock = 4; const CYCLE = 36, light = g=>{ const t = (clock+(g?18:0))%CYCLE; return t<13?2:t<16?1:0; }, walkFor = g=>{ const t = (clock+(g===0?0:18))%CYCLE; return 13-t; }; // people cross alongside the traffic that has green
const wsum = LANES.reduce((a,l)=>a+l.w,0), someLane = ()=>{ let r = rnd()*wsum; return LANES.find(l=>(r -= l.w)<0)||LANES[0]; };
const cars = []; { const n = Math.round(44*many), types = ['sedan','suv','taxi','suv','sedan','taxi','van','sedan','suv','taxi','sedan','suv']; for(let i=0;i<n;i++){ const k = i===4||i===15?'bus':i===7||i===22?'truck':types[i%types.length]; let l = someLane(); if(k==='bus'||k==='truck') l = pick([LANES[0],LANES[2],LANES[6],LANES[10]]); cars.push({k,i:CAR[k].add([paintOf(k)]),l,s:-1,off:rnd()*24,v:6,len:LEN[k],a:0,x:-999,y:-999,brake:0,wait:0}); } }
const cyc = fleet('cyclist',12,{hip:.95}); const riders = Array.from({length:small?3:6},(_,i)=>({l:BIKES[i%3],s:-1,off:rnd()*20,k:'bike',v:4,i:cyc.add([lin(pick([0xd64545,0x2d7dd2,0xf2c14e,0x3a3a3a])),lin(0x222831),lin(pick([0x8d5a3b,0xd9a47e,0x5a3825])),lin(pick([0xeeeeee,0x111111,0xc0392b]))]),len:1.8,ph:0,x:0,y:0,a:0,wait:0}));
/* people */
const SKIN = [0x8d5a3b,0xc68863,0xe0ac8a,0x5a3825,0xf0c8a8,0x7a4a2e], TOP = [0xb23a48,0x2d3e50,0x1c1c1e,0xc9a227,0x3f6f5f,0x8e9aaf,0xe8e4da,0x6b4f3a,0x274c77,0xd1603d,0x5c5470,0xf1c0b9,0x2f2f33,0x7d8f69], LEG = [0x1f2733,0x2b2b2e,0x3b4a63,0x54452f,0x6b6b6b,0x202020], HAIR = [0x1a1210,0x2c1b12,0x5b3a21,0xa9793e,0x9a9a9a,0x101010,0x6b2d1a];
const folk = {man:fleet('man',90,{hip:.92}),woman:fleet('woman',90,{hip:.92})}, dogs = fleet('dog',6,{hip:.4}), NODE = H.walk.n, LINK = {}; for(const [a,b,g] of H.walk.l){ (LINK[a] ||= []).push([b,g]); (LINK[b] ||= []).push([a,g]); }
const EXITS = Object.keys(NODE).filter(k=>LINK[k]?.length===1), keysN = Object.keys(LINK);
const dress = ()=>[pick(TOP),pick(LEG),pick(SKIN),pick(HAIR)].map(lin), people = [];
const newWalker = (o={})=>{ const k = rnd()<.5?'man':'woman', c = dress(); return {k,i:folk[k].add(c),v:1.05+rnd()*.6,back:rnd()**2*2.2,b:0,off:(rnd()-.5)*1.7,ph:rnd()*6,size:.93+rnd()*.13,fade:1,seed:rnd(),amp:1,x:0,y:0,z:.15,a:0,...o}; };
function choose(p){ const all = LINK[p.to].filter(([n])=>n!==p.from), busy = all.filter(([n])=>/NW|SW|NE|SE|M/.test(n)); const [n,g] = pick(busy.length&&rnd()<.6?busy:all.length?all:LINK[p.to]); p.from = p.to; p.to = n; p.g = g; p.t = 0; }
for(let i=0;i<Math.round(96*many);i++){ const p = newWalker(); p.to = pick(keysN); p.from = null; choose(p); p.t = p.g<0?rnd():0; people.push(p); }
{ const t = people[3], u = people[9]; [t,u].forEach(p=>{ p.dog = dogs.add([lin(pick([0x7a4a24,0xe8dcc8,0x2a2522]))]); p.v = 1.15; }); people[14].slow = people[15].slow = true; Object.assign(people[15],{from:people[14].from,to:people[14].to,g:people[14].g,t:people[14].t,v:people[14].v,off:people[14].off+.62}); }
const idle = [[37.3,-65.9,-1.3],[38.4,-65.7,-1.7],[39.4,-66.0,-2.],[34.4,-7.4,3.0],[34.3,-9.0,3.4],[34.5,-10.3,2.6],[-2.9,-70.1,-.3],[-1.1,-70.7,2.7],[-13.9,-70.1,-.1],[-12.2,-70.4,3.2],[-24.9,-70.4,.1],[1.2,-26.0,.4],[2.2,-25.7,3.5],[12.2,-.4,3.2],[12.0,1.0,-1.9],[-15.6,3.0,.3],[-14.5,3.2,3.3],[38.0,-68.6,1.5],[8.4,-26.6,2.2],[7.7,-25.9,-.9]].map(([x,y,a])=>newWalker({x,y,a,amp:0,stand:true}));
/* a train passes under the street, seen where the ground is cut */
const train = fleet('train',4,{dark:true,free:'if(vP.z<uBox.z||vP.z>uBox.w) discard;'}); for(let i=0;i<4;i++) train.add([lin(0x888888)]); let trainAt = 60, trainRest = 1, trainWay = -1, trainV = 0; const TRAIN0 = Y0+9.9;
/* pigeons circle the roof */
const birds = (()=>{ const g = keep(new T.InstancedBufferGeometry()), n = small?14:26; g.setAttribute('position',attr(new Float32Array([.22,0,0,-.05,0,.05,-.05,0,-.05, .08,0,.03,-.08,0,.03,-.06,0,.42, .08,0,-.03,-.06,0,-.42,-.08,0,-.03, -.04,0,0,-.22,0,.06,-.22,0,-.06]),3)); const A = ia(new Float32Array(n*4),4), F = ia(new Float32Array(n),1); g.setAttribute('iA',A); g.setAttribute('iF',F); g.instanceCount = n; add(g,mat(BIRDV,BIRDF,{side:T.DoubleSide})); const b = Array.from({length:n},()=>[rnd()*5-2.5,rnd()*3-1.5,rnd()*5-2.5,rnd()*TAU,.9+rnd()*.3]); return t=>{ b.forEach(([x,y,z,p,s],i)=>{ const w = t*.21+(x*.06), r = 15+4*Math.sin(t*.13); A.array.set([Math.cos(w)*r+x+2*Math.sin(t*.09),52+4*Math.sin(t*.17+1)+y+.6*Math.sin(t*.8+p),Math.sin(w)*r*1.25+z,-w-Math.PI/2],i*4); F.array[i] = Math.sin(t*.31+p*.2)>.35?.4:t*11*s+p; }); A.needsUpdate = F.needsUpdate = true; }; })();
/* signal lamps */
const SIG = data('sig'), lens = (()=>{ const g = quad(), A = [], B = [], on = ia(new Float32Array(SIG.n),1); for(let i=0;i<SIG.n;i++){ const o = i*SIG.w, a = SIG.a; A.push(a[o],a[o+2],-a[o+1],a[o+3]); B.push(a[o+6],a[o+5],0,0); } g.setAttribute('iA',ia(new Float32Array(A),4)); g.setAttribute('iB',ia(new Float32Array(B),4)); g.setAttribute('on',on); g.instanceCount = SIG.n; add(g,mat(LENSV,LENSF,{side:T.DoubleSide}),{order:4}); return ()=>{ for(let i=0;i<SIG.n;i++){ const gr = SIG.a[i*SIG.w+4], k = SIG.a[i*SIG.w+5]; if(k<3) on.array[i] = light(gr)===2-k?1:0; else{ const w = walkFor(gr); on.array[i] = k===4 ? (w>5?1:0) : w>5 ? 0 : w>0 ? (clock*2%1<.5?1:0) : 1; } } on.needsUpdate = true; }; })();
const acs = data('ac'), ac = fleet('ac',acs.n,{fixed:true,free:''}); for(let i=0;i<acs.n;i++){ const o = i*acs.w; if(acs.a[o+4]===H.home) continue; ac.put(ac.add([[1,1,1]]),acs.a[o],acs.a[o+1],acs.a[o+2],acs.a[o+3]+Math.PI,0,0,1,0); } ac.flush();
const puffs = (()=>{ const g = quad(), n = small?12:20, a = []; for(let i=0;i<n;i++) a.push(H.steam[0],2.4,-H.steam[1],i/n); g.setAttribute('iA',ia(new Float32Array(a),4)); g.instanceCount = n; const c = small?5:8, b = []; add(g,mat(PUFFV,PUFFF,{transparent:true,depthWrite:false}),{order:10}); const h = quad(); for(let i=0;i<c;i++) b.push(38.3,1.8,67.0,i/c+.03); h.setAttribute('iA',ia(new Float32Array(b),4)); h.instanceCount = c; add(h,mat(PUFFV.replace('s = .35+t*2.6','s = .12+t*.9').replace('t*6.5','t*2.6').replace('t*t*3.2','t*t*1.2'),PUFFF.replace('*.42','*.25'),{transparent:true,depthWrite:false}),{order:10}); })();
{ const g = keep(new T.BoxGeometry(4000,4000,4000)); add(g,mat(`varying vec3 vP; varying vec3 vN; void main(){ vP = position+cameraPosition; vN = vec3(0.); vec4 p = projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.); gl_Position = p.xyww; }`,SKYF.replace('void main','uniform float uFloor; void main'),{side:T.BackSide,depthWrite:false},{uFloor:{value:-11.6}}),{order:8}); }

/* ---------- shadows: what stands still is drawn once, what moves on every picture ---------- */
const eye = new T.OrthographicCamera(-1,1,1,-1,0,320); eye.up.set(0,1,0); eye.position.copy(SUN).multiplyScalar(160); eye.lookAt(0,0,0); eye.updateMatrixWorld();
{ const b = new T.Box3(), v = new V3(), inv = eye.matrixWorldInverse; for(const x of [X0,X1]) for(const y of [-.1,14]) for(const z of [-Y1,-Y0]) b.expandByPoint(v.set(x,y,z).applyMatrix4(inv)); for(const x of [-10,9]) for(const z of [-23,23]) b.expandByPoint(v.set(x,52,z).applyMatrix4(inv)); eye.left = b.min.x-1; eye.right = b.max.x+1; eye.bottom = b.min.y-1; eye.top = b.max.y+1; eye.near = -b.max.z-4; eye.far = -b.min.z+4; eye.updateProjectionMatrix(); shared.uShM.value.multiplyMatrices(eye.projectionMatrix,inv); }
const map = s=>{ const t = keep(new T.WebGLRenderTarget(s,s)), d = keep(new T.DepthTexture(s,s,T.UnsignedIntType)); d.compareFunction = T.LessEqualCompare; d.minFilter = d.magFilter = T.LinearFilter; t.depthTexture = d; return t; }, big = map(small?2048:4096), live = map(small?1024:2048); shared.uSh.value = big.depthTexture; shared.uShD.value = live.depthTexture; shared.uShPx.value.set(1/(small?2048:4096),1/(small?2048:4096));
const stage = new T.Scene(); stage.matrixWorldAutoUpdate = false;
function cast(list,to){ const a = shared.uSh.value, b = shared.uShD.value; shared.uSh.value = shared.uShD.value = null; const was = gl.autoClear; gl.autoClear = true; for(const m of list){ m.material = m.userData.depth; stage.children.push(m); } gl.setRenderTarget(to); gl.render(stage,eye); gl.setRenderTarget(null); for(const m of list) m.material = m.userData.show; stage.children.length = 0; shared.uSh.value = a; shared.uShD.value = b; gl.autoClear = was; }

const edge = (x,y,half)=>{ const d = Math.min(x-X0,X1-x,y-Y0,Y1-y)-half; const t = Math.max(0,Math.min(1,(d+.2)/2.6)); return t*t*(3-2*t); };
/* ---------- a moment passes ---------- */
const P = {}, Q = {}, near = [];
// off the model: wait for a gap, then come in at the start of a lane
function arrive(c,dt){ c.x = c.y = -999; if((c.off -= dt)>0) return; const l = c.l; along(l,.5,P); const room = c.len/2+8; for(const o of near) if(o!==c&&Math.hypot(o.x-P.x,o.y-P.y)<room+(o.h||0)){ c.off = .6+rnd(); if(c.k!=='bus'&&c.k!=='truck') c.l = someLane(); return; } c.off = 0; c.s = .1; c.v = 6.5; c.x = P.x; c.y = P.y; c.a = P.a; }
function drive(c,dt,kind){ if(c.off>0||c.s<0) return arrive(c,dt); const l = c.l, half = c.len/2, look = Math.max(5,c.v*c.v/4.5+half+3.5); let gap = 1e3; const sg = light(l.g), toStop = l.at-c.s-half; if(toStop>-1&&toStop<6&&sg===2&&!kind&&near.some(o=>o!==c&&o.v<1.2&&o.l&&o.l!==l&&!(o.off>0)&&o.s>o.l.at+o.len/2+.5&&o.x>9&&o.x<33&&o.y>-63&&o.y<-31)) gap = Math.max(0,toStop); if(toStop>-1&&sg!==2&&!(sg===1&&toStop<c.v*c.v/7)) gap = Math.max(0,toStop);
  for(const o of near){ if(o===c||o.off>0) continue; const dx = o.x-c.x, dy = o.y-c.y; if(dx*dx+dy*dy>(look+8)**2) continue; const ca = Math.cos(c.a), sa = Math.sin(c.a); if(dx*ca+dy*sa<-.5) continue; const R = (o.r||1)+(kind?.45:1.05);
    for(let d = half;d<look+half;d += 1.1){ along(l,c.s+d,Q); const ex = Q.x-o.x, ey = Q.y-o.y, oc = Math.cos(o.a), os = Math.sin(o.a), u = Math.max(-1,Math.min(1,(ex*oc+ey*os)/(o.h||.3)))*(o.h||0), qx = ex-u*oc, qy = ey-u*os; if(qx*qx+qy*qy<R*R){ gap = Math.min(gap,Math.max(0,d-half-(kind?.8:1.7))); break; } } }
  if(gap<.4&&c.v<.3&&!(toStop>-1&&toStop<1.2&&sg!==2)) c.wait += dt; else if(c.v>1) c.wait = 0; // two that wait for each other: one goes first
  if(c.wait>9&&c.s>l.at-c.len/2){ gap = Math.max(gap,1.2); }
  const top = kind?4.6:c.k==='bus'?8:9.5, want = Math.min(top,Math.sqrt(2*2.8*Math.max(0,gap-.3))), acc = Math.max(-7,Math.min(2.1,(want-c.v)*2.2)); c.v = Math.max(0,c.v+acc*dt); c.brake += ((acc<-.6||c.v<.2?1:0)-(c.brake||0))*Math.min(1,dt*9); c.s += c.v*dt;
  if(c.s>l.len+2){ if(!kind&&c.k!=='bus'&&c.k!=='truck') c.l = someLane(); c.s = -1; c.off = .5+rnd()*(kind?16:5); c.x = c.y = -999; return; }
  const b = c.len*.3; along(c.l,Math.max(.01,c.s-b),P); along(c.l,Math.max(.02,c.s+b),Q); c.x = (P.x+Q.x)/2; c.y = (P.y+Q.y)/2; c.a = Math.atan2(Q.y-P.y,Q.x-P.x); }
function step(dt){
  clock = (clock+dt)%CYCLE; near.length = 0; for(const c of cars){ c.r = 1; c.h = c.len/2-.9; near.push(c); } for(const r of riders){ r.r = .4; r.h = .6; near.push(r); }
  for(const p of people) if(p.g>=0&&p.t>0&&p.t<1) near.push(p);
  for(const c of cars) drive(c,dt); for(const r of riders){ drive(r,dt,true); r.ph += r.v*dt*2.2; }
  for(const p of people){ const A = NODE[p.from], B = NODE[p.to], L = Math.hypot(B[0]-A[0],B[1]-A[1]), full = L/p.v;
    if(p.g>=0&&p.t===0){ let need = full; if(p.to==='MW'||p.to==='ME') need = full; const w = walkFor(p.g); if(w<need*.72+.8){ p.amp += (0-p.amp)*Math.min(1,dt*8); p.hold = true; } else p.hold = false; } else p.hold = false;
    if(!p.hold){ const hurry = p.g>=0&&walkFor(p.g)<full*(1-p.t)*.9 ? 1.5 : 1; p.t += dt/full*hurry; p.amp += (hurry*.96-p.amp)*Math.min(1,dt*6); p.ph += dt*p.v*hurry*3.9; }
    if(p.t>=1){ if(LINK[p.to].length===1){ const door = p.to==='PD'||p.to==='L2'; p.from = null; p.to = rnd()<.45?pick(['PD','L2']):pick(EXITS); p.fade = 0; choose(p); } else choose(p); continue; }
    const t = Math.min(1,p.t), dx = (B[0]-A[0])/(L||1), dy = (B[1]-A[1])/(L||1), wide = p.g>=0?1.25:/^[PLI]/.test(p.to)?.4:1, o = p.off*wide, want = Math.atan2(dy,dx); p.b += ((p.hold?p.back:0)-p.b)*Math.min(1,dt*2); const tx = A[0]+(B[0]-A[0])*t-dy*o-dx*p.b, ty = A[1]+(B[1]-A[1])*t+dx*o-dy*p.b, k = p.x||p.y?Math.min(1,dt*(p.fade<.1?60:4.5)):1; p.x += (tx-p.x)*k; p.y += (ty-p.y)*k; const zz = p.g>=0 ? (t<.04||t>.96||/M/.test(p.from+p.to)&&(t<.06||t>.94)?.12:.0) : A[2]+(B[2]-A[2])*Math.max(0,Math.min(1,(t-.2)/.6)); p.z += (zz-p.z)*Math.min(1,dt*10); let d = want-p.a; d = Math.atan2(Math.sin(d),Math.cos(d)); p.a += d*Math.min(1,dt*5); p.fade = Math.min(1,p.fade+dt*1.6); if(LINK[p.to].length===1&&(p.to==='PD'||p.to==='L2')) p.fade = Math.min(p.fade,Math.max(.01,(1-t)*L*1.4)); }
  if(trainRest>0) trainRest -= dt; else{ const left = trainWay<0?trainAt-TRAIN0:120-trainAt; trainV = Math.min(trainV+dt*1.6,14,Math.sqrt(2*1.7*Math.max(0,left))+.05); trainAt += trainWay*trainV*dt; if(left<.05){ trainWay = -trainWay; trainV = 0; trainRest = trainWay>0?7:4+rnd()*6; } } }
function pose(){
  for(const c of cars){ CAR[c.k].put(c.i,c.x,c.y,0,c.a,0,c.brake||0,edge(c.x,c.y,c.len/2),0); } for(const k in CAR) CAR[k].flush();
  for(const r of riders) cyc.put(r.i,r.x,r.y,0,r.a,r.ph,r.v>.3?1:0,edge(r.x,r.y,.9),.2); cyc.flush();
  for(const p of people){ folk[p.k].put(p.i,p.x,p.y,p.z,p.a,p.ph,p.amp,p.size*p.fade*edge(p.x,p.y,.3),p.dog>=0?.9:p.seed*.99); if(p.dog>=0) dogs.put(p.dog,p.x+Math.cos(p.a)*1.25+Math.sin(p.a)*.35,p.y+Math.sin(p.a)*1.25-Math.cos(p.a)*.35,p.z,p.a,p.ph*2.1,p.amp,p.fade*edge(p.x,p.y,1.4),0); }
  const t = shared.uTime.value; idle.forEach((p,i)=>folk[p.k].put(p.i,p.x,p.y,.15,p.a+.25*Math.sin(t*.5+i*2),Math.sin(t*1.1+i)*.2+1.57,.12,p.size,i%3===0?.95:.5)); folk.man.flush(); folk.woman.flush(); dogs.flush();
  for(let i=0;i<4;i++) train.put(i,21.42,trainAt+i*18.8,-7.45,Math.PI/2,0,0,1,0); train.flush(); lens(); birds(t); }
for(let i=0;i<260;i++) step(.12); // the street is already busy on arrival
pose(); cast(still,big);
let firstCast = true;
const api = {T,scene,shared,home:{pos:new V3(...home.r.slice(0,3)),out:new V3(Math.sin(home.r[3]),0,Math.cos(home.r[3])),w:home.s[0],h:home.s[1]},bounds:H.bounds,cars,people,light,
  step(dt){ dt = Math.min(dt,.1); shared.uTime.value += dt; if(!calm||firstCast) step(calm?0:dt); firstCast = false; pose(); },
  /* glass: 0 the apartment shows through its window, 1 an ordinary window. The apartment must already be on the screen when below 1 */
  draw(cam,glass=1){ cast(moving,live); homeGlass.material.uniforms.uAlpha.value = glass; homeHole.visible = glass<1; const was = gl.autoClear; gl.autoClear = false; gl.setRenderTarget(null); if(glass>=1) gl.clear(true,true,true); else gl.clearDepth(); gl.render(scene,cam); gl.autoClear = was; },
  async warm(cam){ if(gl.compileAsync) await gl.compileAsync(scene,cam).catch(e=>console.warn(e)); },
  bytes(){ return gl.info.memory; },
  dispose(){ junk.forEach(x=>x.dispose?.()); scene.clear(); } };
return api;
}};

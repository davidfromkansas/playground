'use strict';
/* Item panel: one click on an item in the room opens its panel and switches it on; the next click switches it off.
   A side panel on wide screens, a bottom sheet on narrow ones. Text comes from items.json,
   keyed by the item name used in rooms.json. To add an item, add an entry there. An item that
   can light up or move ("motion" in rooms.json) does so when it is clicked; the panel has no switch of its own. An item with a "sale" entry
   {price, condition, url, site} shows those with a buy button, and a price tag above it in the room.
   With "sold": true the tag says "Sold" instead of the price, and the button is grey, reads "Sold!" and leads nowhere; condition and url can be left out.
   "tag": [x, y, z] in the entry sets the middle of the tag, for an item with something close above it
   or a lopsided shape. Tags grow with items over 1.1 m, so they can be read from across the room. */
{
const css = `
#item{position:fixed;z-index:5;background:#fff;color:#1d1713;outline:none;visibility:hidden;transition:transform .36s cubic-bezier(.22,.8,.26,1),visibility 0s .36s;overflow-y:auto;overscroll-behavior:contain}
#item:not(.open){pointer-events:none} /* a panel on its way out does not catch clicks */
#item.open{visibility:visible;transform:none!important;transition:transform .36s cubic-bezier(.22,.8,.26,1)}
#item h2{margin:0;font-size:24px;line-height:1.2;font-weight:600;letter-spacing:-.01em;text-wrap:balance}
#item button{position:absolute;top:14px;right:14px;width:44px;height:44px;border:0;border-radius:50%;background:none;color:#5a524c;cursor:pointer;display:grid;place-items:center}
#item button:hover{background:#f2efec}
#item button:focus-visible{outline:2px solid #1d1713;outline-offset:-2px}
#item i{display:none}
#item dl{display:flex;align-items:baseline;gap:10px;margin:14px 0 0;font-size:16px;color:#5a524c}
#item dt:last-of-type{margin-right:-5px}
#item dt:first-of-type{position:absolute;clip-path:inset(50%);width:1px;height:1px;overflow:hidden}
#item dd{margin:0}
#item dd.price{font-size:22px;font-weight:600;color:#1d1713}
#item a{display:flex;align-items:center;justify-content:center;gap:9px;min-height:48px;margin-top:16px;padding:0 8px;border-radius:10px;background:#0866ff;color:#fff;font-size:15px;white-space:nowrap;font-weight:600;text-decoration:none}
#item a:hover{background:#0757db}
#item a:focus-visible{outline:2px solid #1d1713;outline-offset:3px}
#item a.sold{background:#e6e2de;color:#655d57;cursor:not-allowed}
#item a.sold svg,#item dl.bare dt:last-of-type,#item dl.bare dd:last-of-type{display:none}
#item dl[hidden],#item a[hidden]{display:none}
#rooms,#tip{transition:translate .36s cubic-bezier(.22,.8,.26,1),opacity .6s}
#items button{position:fixed;left:16px;top:16px;z-index:4;height:44px;padding:0 16px;border:0;border-radius:22px;background:#fff;color:#1d1713;font:500 15px/1 inherit;font-family:inherit}
#items button:not(:focus-visible){clip-path:inset(50%);pointer-events:none}
@media(min-width:701px){
  #item{top:0;right:0;bottom:0;width:340px;padding:76px 32px 32px;transform:translateX(100%)}
  body.reading #rooms,body.reading #tip{translate:-170px 0}
  body.reading #rooms{max-width:calc(100vw - 340px);left:170px;right:auto;width:100%}
}
@media(max-width:700px){
  #item{left:0;right:0;bottom:0;max-height:62vh;padding:32px 24px max(28px,calc(env(safe-area-inset-bottom) + 16px));border-radius:20px 20px 0 0;transform:translateY(100%);touch-action:none}
  #item.long{touch-action:pan-y}
  #item h2{padding-right:44px;font-size:22px}
  #item dl{margin-top:8px}
  #item a{margin-top:12px}
  #item i{display:block;position:absolute;top:10px;left:50%;width:36px;height:4px;margin-left:-18px;border-radius:2px;background:#d9d4cf}
}
@media(prefers-reduced-motion:reduce){#item,#item.open,#rooms,#tip{transition:none}}`;
document.head.append(Object.assign(document.createElement('style'),{textContent:css}));

const panel = document.createElement('aside'), name = document.createElement('h2'), close = document.createElement('button'), list = document.createElement('div');
panel.id = 'item'; panel.tabIndex = -1; panel.setAttribute('role','dialog'); name.id = 'item-name'; panel.setAttribute('aria-labelledby','item-name');
list.id = 'items'; close.type = 'button'; close.setAttribute('aria-label','Close');
close.innerHTML = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15"/></svg>';
// for sale: price, condition and a button to the listing
const deal = document.createElement('dl'), price = document.createElement('dd'), state = document.createElement('dd'), buy = document.createElement('a'), term = t=>Object.assign(document.createElement('dt'),{textContent:t});
price.className = 'price'; deal.append(term('Price'),price,term('Condition:'),state); deal.hidden = buy.hidden = true; buy.id = 'item-buy'; buy.target = '_blank'; buy.rel = 'noopener noreferrer';
buy.innerHTML = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg><span></span>';
panel.append(document.createElement('i'),name,deal,buy,close); document.body.append(panel);

let items = {}, ways = {}, open = null, from = null;

/* What plays on an item's screen while it is on. */
const SCREENS = {monitor:'media/monitor.mp4'}, films = {};
function film(key){ // loads once, then hands the video to the item's screen
  return films[key] ||= (async()=>{
    const A = window.apartment, T = A.THREE, r = await fetch(SCREENS[key]); if(!r.ok) throw new Error('video '+r.status);
    const v = document.createElement('video'); v.muted = v.loop = v.playsInline = true; v.preload = 'auto';
    v.src = URL.createObjectURL(new Blob([await r.arrayBuffer()],{type:'video/mp4'}));
    await new Promise((ok,no)=>{ v.onloadeddata = ok; v.onerror = ()=>no(new Error('video cannot play')); v.load(); });
    const t = new T.VideoTexture(v); t.generateMipmaps = true; t.minFilter = T.LinearMipmapLinearFilter; t.anisotropy = 4;
    const f = {video:v,mesh:screenOf(key)}; f.mesh.material.uniforms.uGlowTex.value = t;
    /* The room is only redrawn when something changes, so ask for that on every video frame while the screen is in view. */
    const cone = new T.Frustum(), m = new T.Matrix4(), box = new T.Box3(), tick = ()=>{
      const c = A.camera; m.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse); if(cone.setFromProjectionMatrix(m).intersectsBox(box.setFromObject(f.mesh))) A.redraw();
      next(); };
    const next = v.requestVideoFrameCallback ? ()=>v.requestVideoFrameCallback(tick) : ()=>requestAnimationFrame(tick);
    next(); loaded[key] = f; play(key); return f;
  })().catch(e=>{ console.warn(e); delete films[key]; return null; });
}
/* Sound that comes from the screen: softer with distance, duller and softer when you face away, heard through the doorways from other rooms. */
const DOORS = {kitchen:[-.06,-5.7],entry:[-.07,-.7],hall:[-.86,-1.42],bath:[-.88,-3.11]}; // middle of each doorway, x and z
function route(x,z){ // the doorways between a spot and the main room, nearest first
  if(x>-.06) return []; if(z<-4.6) return [DOORS.kitchen];
  return z>-1.42 ? [DOORS.entry] : z>-3.11 ? [DOORS.hall,DOORS.entry] : [DOORS.bath,DOORS.hall,DOORS.entry];
}
function hearing(ear,look,at){ // ear, look and at: {x,y,z}. How a sound at `at` reaches someone standing at `ear` and looking along `look`
  const pts = [[ear.x,ear.z],...route(ear.x,ear.z),[at.x,at.z]]; let walk = 0, bend = 0, was = null, near = 1; // near: 0 in the first doorway, 1 well away from it
  for(let i=1;i<pts.length;i++){ const dx = pts[i][0]-pts[i-1][0], dz = pts[i][1]-pts[i-1][1], d = Math.hypot(dx,dz), a = Math.atan2(dx,dz); walk += d; if(d<.01) continue;
    if(i===1&&pts.length>2) near = Math.min(1,d/.8);
    if(was!==null) bend += Math.abs(Math.atan2(Math.sin(a-was),Math.cos(a-was)))*(i===2?near:1); was = a; }
  const far = Math.hypot(walk,ear.y-at.y), unit = p=>{ const x = p[0]-ear.x, z = p[1]-ear.z, y = p[0]===at.x&&p[1]===at.z ? at.y-ear.y : 0, n = Math.hypot(x,y,z)||1; return [x/n,y/n,z/n]; };
  const a = unit(pts[1]), b = unit(pts[2]||pts[1]), from = {x:b[0]+(a[0]-b[0])*near,y:b[1]+(a[1]-b[1])*near,z:b[2]+(a[2]-b[2])*near}, n = Math.hypot(from.x,from.y,from.z)||1;
  const facing = .5+.5*(from.x*look.x+from.y*look.y+from.z*look.z)/n; // 1 looking at it, 0 with your back to it
  return {from, facing, direct:Math.min(1,1.5/Math.max(far,.1))*(.42+.58*facing)*Math.exp(-.35*bend), room:.13*Math.exp(-.3*bend-.03*far), tone:Math.max(700,18000*Math.pow(.2,1-facing)*Math.exp(-.8*bend))};
}
let ear = null;
function listen(){ // must first run inside a tap
  const AC = window.AudioContext||window.webkitAudioContext; if(!AC) return null;
  if(!ear){
    try{ if(navigator.audioSession) navigator.audioSession.type = 'playback'; }catch(e){}
    const ctx = new AC(), limit = ctx.createDynamicsCompressor(); limit.threshold.value = -4; limit.knee.value = 3; limit.ratio.value = 16; limit.attack.value = .002; limit.connect(ctx.destination);
    // a short echo, like a room with bare walls and a wood floor
    const n = Math.round(ctx.sampleRate*.45), echo = ctx.createBuffer(2,n,ctx.sampleRate);
    for(let c=0;c<2;c++){ const d = echo.getChannelData(c); let low = 0; for(let i=0;i<n;i++){ const t = i/n; low += (Math.random()*2-1-low)*(.75-.55*t); d[i] = i<ctx.sampleRate*.008 ? 0 : low*Math.exp(-6*t); } }
    ear = {ctx,limit,echo};
  }
  if(ear.ctx.state!=='running') ear.ctx.resume().catch(()=>{});
  return ear;
}
function wire(f){ // video > tone > level > direction, plus a little echo of the room
  if(f.sound||!ear) return; const {ctx,limit,echo} = ear, src = f.source||ctx.createMediaElementSource(f.video), tone = ctx.createBiquadFilter(), level = ctx.createGain(), dir = ctx.createPanner(), dull = ctx.createBiquadFilter(), wet = ctx.createGain(), room = ctx.createConvolver();
  tone.type = dull.type = 'lowpass'; tone.Q.value = dull.Q.value = .5; dir.panningModel = 'HRTF'; dir.rolloffFactor = 0; room.buffer = echo; level.gain.value = wet.gain.value = 0;
  src.connect(tone).connect(level).connect(dir).connect(limit); src.connect(dull).connect(wet).connect(room).connect(limit);
  const T = window.apartment.THREE; f.sound = {tone,level,dir,dull,wet,at:new T.Box3().setFromObject(f.mesh).getCenter(new T.Vector3()),look:new T.Vector3(),pos:new T.Vector3(),q:new T.Quaternion(),v:new T.Vector3()};
}
function hear(f){
  const s = f.sound; if(!s) return; const c = window.apartment.camera, t = ear.ctx.currentTime, to = (p,v)=>p.setTargetAtTime(v,t,.07);
  c.getWorldPosition(s.pos); c.getWorldDirection(s.look); const h = hearing(s.pos,s.look,s.at);
  to(s.level.gain,1.5*h.direct); to(s.tone.frequency,h.tone); to(s.wet.gain,h.room); to(s.dull.frequency,Math.min(6000,h.tone*1.5));
  const v = s.v.set(h.from.x,h.from.y,h.from.z).normalize().applyQuaternion(c.getWorldQuaternion(s.q).invert()); // direction as seen from your head
  if(s.dir.positionX){ to(s.dir.positionX,v.x); to(s.dir.positionY,v.y); to(s.dir.positionZ,v.z); } else s.dir.setPosition(v.x,v.y,v.z);
}
setInterval(()=>{ for(const k in noises) if(noises[k].playing) hear(noises[k]); for(const k in loaded) if(on[k]&&!document.hidden) hear(loaded[k]); },50);
addEventListener('click',()=>{ if(ear&&Object.keys(loaded).some(k=>on[k])) listen(); },true);

/* Browsers only allow sound that starts from a tap, so play straight away when the video is ready. If sound is still refused, start silent and bring it in on the next tap. */
const loaded = {};
function play(key){
  const f = loaded[key]; if(!f||!on[key]) return; const v = f.video; v.muted = false; if(ear){ listen(); wire(f); hear(f); }
  v.play().catch(e=>{ if(e.name!=='NotAllowedError'||!on[key]) return; v.muted = true; v.play().catch(()=>{});
    addEventListener('click',()=>{ if(on[key]) play(key); },{once:true,capture:true}); });
}
document.addEventListener('visibilitychange',()=>{ for(const k in loaded) document.hidden ? loaded[k].video.pause() : play(k); });

/* The screen itself: the backlight comes up first, then the picture opens from the middle. Switching off runs it backwards. */
const screens = {};
function screenOf(key){
  if(screens[key]) return screens[key]; const A = window.apartment; let mesh;
  A.scene.traverse(o=>{ const u = o.material?.uniforms; if(u?.uGlowTex&&u.uOn===A.power[key]) mesh = o; });
  const m = mesh.material, was = 'lit *= srgb(texture2D(uGlowTex, vUv).rgb);';
  m.uniforms.uPic = {value:0};
  if(m.fragmentShader.includes(was)){
    m.fragmentShader = m.fragmentShader.replace('uniform sampler2D uGlowTex;','uniform sampler2D uGlowTex; uniform float uPic;')
      .replace(was,'float far = length((vUv-.5)*vec2(1.,.8))/.64, seen = 1.-smoothstep(uPic*1.5-.5,uPic*1.5,far);\n      lit *= mix(vec3(.020,.024,.032)*(1.-.45*far),srgb(texture2D(uGlowTex, vUv).rgb),seen);');
    m.needsUpdate = true;
  }
  return screens[key] = mesh;
}

/* A dotted number display shining through the plastic. Switching on: the light comes up, then the reading settles. */
const READOUTS = {purifier:['009','007','005','004','003','002']}, readouts = {}, runs = {};
const DOTS = {0:[7,5,5,5,7],2:[7,1,7,4,7],3:[7,1,7,1,7],4:[5,5,7,1,1],5:[7,4,7,1,7],7:[7,1,1,1,1],9:[7,5,7,1,7]}; // rows of three dots, as bits
function readout(key){ // returns a function that writes a number on the display
  if(readouts[key]) return readouts[key]; const A = window.apartment, T = A.THREE; let mesh;
  A.scene.traverse(o=>{ const u = o.material?.uniforms; if(u?.uGlowTex&&u.uNrm.value&&!u.uTex.value&&u.uOn===A.power[key]) mesh = o; }); // the only lit part with a plastic grain and no picture
  const c = Object.assign(document.createElement('canvas'),{width:512,height:512}), g = c.getContext('2d'), mm = 10.24, t = new T.CanvasTexture(c); t.anisotropy = 8;
  mesh.material.uniforms.uGlowTex.value = t;
  return readouts[key] = text=>{
    g.fillStyle = '#000'; g.fillRect(0,0,512,512); g.fillStyle = '#fff'; g.shadowColor = 'rgba(255,255,255,.55)'; g.shadowBlur = 14;
    [...text].forEach((d,i)=>DOTS[d].forEach((bits,r)=>{ for(let k=0;k<3;k++) if(bits>>(2-k)&1){ g.beginPath(); g.arc(256+(i*10.4-13.6+k*3.2)*mm,256+(r-2)*3.25*mm,mm,0,7); g.fill(); } }));
    t.needsUpdate = true; A.redraw();
  };
}
/* The start-up sound, made here rather than loaded: a button beep, then a fan that spins up, runs a moment and fades out. */
const noises = {};
function startUp(ctx){ // one channel, 5.6 seconds
  const sr = ctx.sampleRate, n = Math.round(sr*5.6), buf = ctx.createBuffer(1,n,sr), out = buf.getChannelData(0), TAU = 2*Math.PI;
  let l1 = 0, l2 = 0, low = 0, blade = 0, motor = 0, drift = 0;
  for(let i=0;i<n;i++){
    const t = i/sr, r = Math.random()*2-1, u = Math.max(0,t-.3), s = 1-Math.exp(-Math.pow(u/.95,1.6)), e = Math.min(1,(5.6-t)/2), fade = e*e*(3-2*e); // s: fan speed, 0 to 1
    const k = 1-Math.exp(-TAU*(260+1900*s)/sr); l1 += (r-l1)*k; l2 += (l1-l2)*k; low += (l2-low)*(TAU*140/sr); // rushing air: brighter as it speeds up, without rumble
    drift += (r-drift)*(TAU*2.5/sr); blade += TAU*(35+165*s)*(1+drift*.5)/sr; motor += TAU*(150+690*s)/sr;
    out[i] = fade*s*s*((l2-low)*.62*(1+drift*4)+.035*Math.sin(blade)+.022*Math.sin(2*blade)+.012*Math.sin(3*blade)+.004*Math.sin(motor));
    if(t<.16){ const b = Math.min(1,t/.004)*Math.min(1,(.16-t)/.05); out[i] += b*(.20*Math.sin(TAU*2050*t)+.03*Math.sin(TAU*4100*t)+.02*Math.sin(TAU*6150*t)); }
  }
  return buf;
}
function noise(key,state){ // start it inside the tap; switching off cuts it short
  let f = noises[key];
  if(!state){ if(f?.playing){ const t = ear.ctx.currentTime; f.source.gain.setTargetAtTime(0,t,.09); f.playing.stop(t+.6); f.playing = null; } return; }
  if(!listen()) return; const {ctx} = ear;
  if(!f){ let mesh; window.apartment.scene.traverse(o=>{ const u = o.material?.uniforms; if(u?.uOn&&u.uOn===window.apartment.power[key]) mesh = o; }); f = noises[key] = {source:ctx.createGain(),mesh,buffer:startUp(ctx)}; wire(f); }
  f.playing?.stop(); const p = f.playing = ctx.createBufferSource(); p.buffer = f.buffer; p.connect(f.source); p.onended = ()=>{ if(f.playing===p) f.playing = null; };
  f.source.gain.cancelScheduledValues(0); f.source.gain.setValueAtTime(1,ctx.currentTime); hear(f); p.start(ctx.currentTime+.14); // by then the level has settled
}
async function turnReadout(key,state,light){
  noise(key,state);
  const run = runs[key] = (runs[key]||0)+1, write = readout(key), pause = ms=>new Promise(r=>setTimeout(r,ms));
  if(!state) return tween(key,[[light,0,0,260]]);
  write(''); await tween(key,[[light,1,120,520]]); await pause(160);
  for(const n of READOUTS[key]){ if(runs[key]!==run) return; write(n); await pause(340); }
}

/* Items with a power switch. */
const on = {}, running = {};
const ease = k => k*k*(3-2*k);
function tween(key,parts){ // parts: [uniform, goal, delay, length], in milliseconds
  const A = window.apartment, t0 = performance.now(), from = parts.map(p=>p[0].value), end = Math.max(...parts.map(p=>p[2]+p[3]));
  cancelAnimationFrame(running[key]);
  return new Promise(done=>{
    const step = t => {
      parts.forEach(([u,to,wait,ms],i)=>{ u.value = from[i]+(to-from[i])*ease(Math.min(1,Math.max(0,(t-t0-wait)/ms))); });
      A.redraw(); if(t-t0<end) running[key] = requestAnimationFrame(step); else done();
    };
    running[key] = requestAnimationFrame(step);
  });
}
/* If the inside of an item could not be seen from here, walk over before opening it. */
let step = 0;
function seen(z){ // standing in front of the opening, clear of the door, looking at it
  const A = window.apartment, {x,y} = A.me, r = z.zone, v = new A.THREE.Vector3(...z.look).project(A.camera);
  return x>=r[0]&&x<=r[1]&&y>=r[2]&&y<=r[3]&&v.z<1&&Math.abs(v.x)<.85&&Math.abs(v.y)<.85;
}
function walkTo(z){
  const A = window.apartment, me = A.me, at = innerWidth<innerHeight ? z.tall : z.at, [lx,lh,lz] = z.look, path = [[me.x,me.y]], door = z.via;
  const clear = (a,b)=>{ for(let i=0;i<=20;i++) if(!A.canStand(a[0]+(b[0]-a[0])*i/20,a[1]+(b[1]-a[1])*i/20)) return false; return true; };
  if(!clear(path[0],at)){ if(clear(path[0],door)) path.push(door); else path[0] = null; } path.push(at); // null: too far round corners, so just appear there
  const yaw = Math.atan2(lx-at[0],-lz-at[1]), pitch = Math.atan2(lh-A.camera.position.y,Math.hypot(lx-at[0],-lz-at[1])), y0 = me.yaw, p0 = me.pitch, dy = Math.atan2(Math.sin(yaw-y0),Math.cos(yaw-y0));
  const legs = path[0] ? path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])) : [], far = legs.reduce((a,b)=>a+b,0), ms = matchMedia('(prefers-reduced-motion:reduce)').matches||!path[0] ? 0 : Math.min(1800,500+far*600);
  cancelAnimationFrame(step); let stop = false; const quit = ()=>{ stop = true; }, cv = A.renderer.domElement; cv.addEventListener('pointerdown',quit,{once:true}); addEventListener('keydown',quit,{once:true});
  return new Promise(done=>{ const t0 = performance.now(), go = t => {
    const k = ms ? Math.min(1,Math.max(0,(t-t0)/ms)) : 1, e = ease(k);
    if(!stop){
      if(k===1) [me.x,me.y] = at; else{ let s = e*far, i = 0; while(i<legs.length-1&&s>legs[i]) s -= legs[i++]; const a = path[i], b = path[i+1], q = legs[i] ? Math.min(1,s/legs[i]) : 1; me.x = a[0]+(b[0]-a[0])*q; me.y = a[1]+(b[1]-a[1])*q; }
      me.yaw = y0+dy*e; me.pitch = p0+(pitch-p0)*e; A.moved();
    }
    if(k<1&&!stop) step = requestAnimationFrame(go); else{ cv.removeEventListener('pointerdown',quit); removeEventListener('keydown',quit); done(); } };
    step = requestAnimationFrame(go); });
}
/* Items that open and close: each moving part has its own start and length, in milliseconds. */
async function swing(key,state){
  const m = window.apartment.motion[key], still = matchMedia('(prefers-reduced-motion:reduce)').matches; on[key] = state; tell(key);
  if(state&&m.see&&!seen(m.see)){ await walkTo(m.see); if(open===key){ await new Promise(requestAnimationFrame); slide(room(key)); } if(on[key]!==state) return; }
  if(m.look){ // keep an item that rolls in view, centred beside (or above) the panel
    window.apartment.aim(m.look[state?1:0],still?0:Math.max(...Object.values(m.open).map(([w,ms])=>w+ms)));
    if(open===key) slide(innerWidth>700 ? [panel.offsetWidth/2,0] : [0,Math.max(0,innerHeight/2-(innerHeight-panel.offsetHeight)*.55)]);
  }
  return tween(key,Object.entries(state?m.open:m.close).map(([n,[wait,ms]])=>[n==='light' ? window.apartment.power[key] : m.parts[n],state?1:0,still?0:wait,still?1:ms])).then(()=>{ if(m.floats&&open===key) slide(room(key)); });
}
async function turn(key,state){
  if(window.apartment.motion?.[key]) return swing(key,state);
  const light = window.apartment.power[key]; on[key] = state; tell(key);
  if(READOUTS[key]) return turnReadout(key,state,light);
  const lamp = window.apartment.lampLight?.(key); // a lamp: its light on the room is loaded first, then the bulbs warm up quickly
  if(lamp){ await lamp; return on[key]===state&&tween(key,[[light,state?1:0,0,state?220:160]]); }
  if(!SCREENS[key]) return tween(key,state ? [[light,1,380,420]] : [[light,0,0,90]]);
  const pic = screenOf(key).material.uniforms.uPic, wait = film(key);
  if(!state){ if(loaded[key]) loaded[key].video.muted = true; await tween(key,[[pic,0,0,300],[light,0,220,200]]); if(!on[key]) (await wait)?.video.pause(); return; }
  listen(); play(key); await tween(key,[[light,1,120,200]]); await wait;
  if(on[key]) tween(key,[[light,1,0,1],[pic,1,60,520]]);
}
const switches = key=>!!(window.apartment.motion?.[key]||window.apartment.power?.[key]), tell = key=>ways[key]?.setAttribute('aria-pressed',!!on[key]); // tell keeps a screen reader up to date

/* Slide the picture so the item stays in view beside (or above) the panel. */
let shift = [0,0], raf = 0;
function slide(to){
  const A = window.apartment, a = shift.slice(), t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion:reduce)').matches ? 0 : 360;
  cancelAnimationFrame(raf);
  const step = t => {
    const k = ms ? Math.min(1,Math.max(0,(t-t0)/ms)) : 1, e = 1-(1-k)**3; shift = a.map((v,i)=>v+(to[i]-v)*e);
    if(shift[0]||shift[1]) A.camera.setViewOffset(innerWidth,innerHeight,shift[0],shift[1],innerWidth,innerHeight); else A.camera.clearViewOffset();
    A.redraw(); if(k<1) raf = requestAnimationFrame(step);
  };
  step(t0);
}
const SHADED = {logan:[.2,.13,.2],lamp:[.17,.13,.17]}; // lamps: how far the shade reaches beyond the bulbs, in metres
function shades(key){ // the shades' edges on screen, before any sliding: [left, top, right, bottom, middle x, middle y]
  const A = window.apartment, T = A.THREE, box = new T.Box3(), v = new T.Vector3(), e = [1e9,1e9,-1e9,-1e9];
  A.pickable.filter(o=>o.userData.item===key&&o.material.uniforms.uGlow).forEach(o=>box.expandByObject(o)); if(box.isEmpty()) return null;
  const mid = box.getCenter(new T.Vector3()).project(A.camera); if(!(mid.z<1)) return null;
  const mx = (mid.x+1)/2*innerWidth+shift[0], my = (1-mid.y)/2*innerHeight+shift[1];
  box.expandByVector(v.set(...SHADED[key]));
  for(let i=0;i<8;i++){
    v.set(i&1?box.max.x:box.min.x,i&2?box.max.y:box.min.y,i&4?box.max.z:box.min.z).project(A.camera); if(!(v.z<1))return [mx-1e4,my-1e4,mx+1e4,my+1e4,mx,my]; // standing right next to it
    const x = (v.x+1)/2*innerWidth+shift[0], y = (1-v.y)/2*innerHeight+shift[1]; e[0] = Math.min(e[0],x); e[1] = Math.min(e[1],y); e[2] = Math.max(e[2],x); e[3] = Math.max(e[3],y);
  }
  return [...e,mx,my];
}
function room(key){
  const to = middle(key), e = SHADED[key]&&shades(key); if(!e) return to;
  const wide = innerWidth>700, fit = (s,a,b,c,size)=>b-a>size-32 ? c-size/2 : Math.min(a-16,Math.max(b-size+16,s)); // slide only as far as the shades need
  const x = fit(to[0],e[0],e[2],e[4],innerWidth-(wide?panel.offsetWidth:0)), y = fit(to[1],e[1],e[3],e[5],innerHeight-(wide?0:panel.offsetHeight));
  return [Math.max(-.6*innerWidth,Math.min(.6*innerWidth,x)),Math.max(-.6*innerHeight,Math.min(.6*innerHeight,y))];
}
function middle(key){ // how far to slide, from where the item is on screen now
  const A = window.apartment, T = A.THREE, box = new T.Box3(), v = new T.Vector3();
  A.pickable.filter(o=>o.userData.item===key).forEach(o=>box.expandByObject(o));
  const z = on[key]&&A.motion?.[key]?.see; if(z) v.set(...z.look); else box.getCenter(v); v.project(A.camera); if(!(v.z<1)) return [0,0];
  const x = (v.x+1)/2*innerWidth+shift[0], y = (1-v.y)/2*innerHeight+shift[1], w = panel.offsetWidth, h = panel.offsetHeight;
  return innerWidth>700 ? [Math.min(w,Math.max(0,x-(innerWidth-w)/2)),0] : [Math.max(-.4,Math.min(.4,x/innerWidth-.5))*innerWidth,Math.min(h,Math.max(0,y-(innerHeight-h)*.6))];
}
addEventListener('resize',()=>{ if(open) slide(room(open)); });
function offer(s){
  deal.hidden = buy.hidden = !s; if(!s) return;
  price.textContent = s.price; state.textContent = s.condition||''; deal.classList.toggle('bare',!s.condition);
  buy.classList.toggle('sold',!!s.sold); buy.lastChild.textContent = s.sold ? 'Sold!' : 'Buy on '+s.site;
  if(s.sold){ buy.removeAttribute('href'); buy.setAttribute('role','link'); buy.setAttribute('aria-disabled','true'); } // no address, so it can't be clicked or tabbed to
  else { buy.href = s.url; buy.removeAttribute('role'); buy.removeAttribute('aria-disabled'); }
}
/* A small price tag that floats above an item for sale, always facing you. It rises with whatever part of the item opens upwards. */
function hang(key,text,spot){
  const A = window.apartment, T = A.THREE, own = A.pickable.filter(o=>o.userData.item===key); if(!own.length) return;
  const box = ()=>{ const b = new T.Box3(); own.forEach(o=>{ o.updateWorldMatrix(true,false); b.expandByObject(o,true); }); return b; };
  const shut = box(), mid = shut.getCenter(new T.Vector3()), long = Math.max(...shut.getSize(new T.Vector3()).toArray()); let lift = 0, part = null;
  for(const p of Object.values(A.motion?.[key]?.parts||{})){ p.value = 1; const up = box().max.y-shut.max.y; p.value = 0; if(up>lift){ lift = up; part = p; } }
  own.forEach(o=>o.updateWorldMatrix(true,false));
  // a glossy red swing tag with a brass ring and a loop of white cord, like the ones in shops
  const c = Object.assign(document.createElement('canvas'),{width:576,height:288}), g = c.getContext('2d'), P = [[250,83],[546,61],[557,227],[265,245],[202,182],[200,139]];
  g.translate(-4,-10); g.lineCap = g.lineJoin = 'round';
  const shape = d=>P.forEach((v,i)=>{ const u = P[(i+5)%6], w = P[(i+1)%6]; if(!i) g.moveTo((u[0]+v[0])/2+d,(u[1]+v[1])/2+d); g.arcTo(v[0]+d,v[1]+d,(v[0]+w[0])/2+d,(v[1]+w[1])/2+d,11); }), hole = ()=>{ g.moveTo(252,165); g.arc(242,165,10,0,7,true); };
  const shade = (x0,y0,x1,y1,...s)=>{ const f = g.createLinearGradient(x0,y0,x1,y1); s.forEach((v,i)=>f.addColorStop(i/(s.length-1),v)); return f; };
  const cord = way=>{ // a soft dark edge, the white cord, then its twist
    g.beginPath(); way(); g.setLineDash([]); g.lineWidth = 11; g.strokeStyle = '#8f8c88'; g.stroke(); g.lineWidth = 9; g.strokeStyle = '#f4f2ee'; g.stroke(); g.lineCap = 'butt'; g.setLineDash([2.5,6]); g.lineWidth = 8; g.strokeStyle = '#bdb9b3'; g.stroke(); g.setLineDash([]); g.lineCap = 'round'; };
  g.save(); g.shadowColor = 'rgba(30,10,6,.4)'; g.shadowBlur = 12; g.shadowOffsetY = 5; g.beginPath(); shape(1.5); hole(); g.fillStyle = '#8d0c0c'; g.fill('evenodd'); g.restore(); // the card's thickness
  g.beginPath(); shape(0); hole(); g.fillStyle = shade(300,60,330,250,'#ee2a26','#e01512','#cf0d0d'); g.fill('evenodd');
  g.save(); g.beginPath(); shape(0); g.clip(); g.beginPath(); shape(1.5); g.lineWidth = 2; g.strokeStyle = 'rgba(255,190,180,.55)'; g.stroke(); g.restore();
  g.beginPath(); g.arc(242,165,13,0,7); g.lineWidth = 7; g.strokeStyle = shade(228,150,256,180,'#f6efdc','#b9a883','#efe5cb'); g.stroke(); g.beginPath(); g.arc(242,165,17,0,7); g.lineWidth = 1.5; g.strokeStyle = 'rgba(90,20,10,.55)'; g.stroke();
  cord(()=>{ g.moveTo(240,160); g.bezierCurveTo(180,158,90,150,48,176); g.bezierCurveTo(10,200,14,238,48,239); g.bezierCurveTo(100,240,150,186,240,173); });
  g.beginPath(); g.moveTo(197,152); g.lineTo(203,184); g.lineWidth = 11; g.strokeStyle = '#8f8c88'; g.stroke(); g.lineWidth = 8; g.strokeStyle = '#f4f2ee'; g.stroke(); // the knot where the loop closes
  g.translate(408,156); g.rotate(-.068); g.fillStyle = '#fff'; g.font = '800 118px ui-rounded,"SF Pro Rounded","Arial Rounded MT Bold",Nunito,system-ui,sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text,0,5,250);
  const pic = new T.CanvasTexture(c); pic.premultiplyAlpha = true; pic.anisotropy = 4;
  const wide = Math.min(.34,Math.max(.17,long*.155)), tag = new T.Mesh(new T.PlaneGeometry(wide,wide*c.height/c.width),new T.ShaderMaterial({transparent:true,premultipliedAlpha:true,depthWrite:false,uniforms:{uMode:A.shared.uMode,uPic:{value:pic}},
    vertexShader:'varying vec2 vT; void main(){ vT = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader:'uniform int uMode; uniform sampler2D uPic; varying vec2 vT; void main(){ if(uMode!=0) discard; gl_FragColor = texture2D(uPic,vT); }'})); // only in the picture itself, not in reflections or the light meter
  const at = new T.Vector3(), size = new T.Vector3(1,1,1), ride = A.motion?.[key]?.meshes[items[key].sale.ride]?.[0]||(Object.values(A.motion||{}).some(m=>Object.values(m.carry||{}).flat().includes(key))&&own[0]); // the part the tag moves along with, or the item itself if it stands on one that moves
  tag.matrixAutoUpdate = tag.matrixWorldAutoUpdate = false; tag.frustumCulled = false; tag.renderOrder = 4; tag.userData = {item:key,tag:true};
  const settle = cam=>{ spot ? at.set(...spot) : at.set(mid.x,shut.max.y+.0225+wide/4,mid.z); if(part) at.y += part.value*lift; if(ride) at.applyMatrix4(ride.matrix); tag.matrix.compose(at,cam.quaternion,size); tag.matrixWorld.copy(tag.matrix); };
  tag.onBeforeRender = (r,s,cam)=>{ if(A.shared.uMode.value===0) settle(cam); };
  settle(A.camera); A.scene.add(tag); A.pickable.push(tag); A.redraw();
}
function show(key){
  const it = items[key]; if(!it) return hide();
  if(!open) from = document.activeElement;
  open = key; name.textContent = it.name; offer(it.sale); if(switches(key)&&SCREENS[key]) film(key); window.apartment.lampLight?.(key); panel.scrollTop = 0; panel.style.transform = '';
  panel.classList.add('open'); panel.classList.toggle('long',panel.scrollHeight>panel.clientHeight); document.body.classList.add('reading'); panel.focus({preventScroll:true}); slide(room(key));
}
function hide(){
  if(!open) return; open = null; slide([0,0]); panel.classList.remove('open'); document.body.classList.remove('reading');
  if(from && from.isConnected && from.focus) from.focus({preventScroll:true}); from = null;
}
close.onclick = hide;
addEventListener('keydown',e=>{ if(e.key==='Escape') hide(); });
function press(key){ show(key); if(key&&open===key&&switches(key)) turn(key,!on[key]); }
addEventListener('apartment:pick',e=>press(e.detail.item)); // every click on an item flips its switch once; a click on anything else closes the panel

// on a phone the sheet can be pulled down to close
let y0 = null, dy = 0;
panel.addEventListener('pointerdown',e=>{ if(innerWidth>700||e.target.closest('button,a')) return; y0 = e.clientY; dy = 0; panel.setPointerCapture(e.pointerId); });
panel.addEventListener('pointermove',e=>{ if(y0===null) return; dy = Math.max(0,e.clientY-y0); panel.style.cssText = `transition:none;transform:translateY(${dy}px)!important`; });
for(const t of ['pointerup','pointercancel']) panel.addEventListener(t,()=>{ if(y0===null) return; y0 = null; panel.style.cssText = ''; if(dy>70) hide(); });

async function ready(){
  const A = window.apartment, T = A.THREE, canvas = A.renderer.domElement;
  try{ items = await (await fetch('items.json')).json(); }catch(e){ console.error('items.json did not load',e); return; }
  // keyboard and screen reader way in: one button per item, visible only while focused
  for(const [k,it] of Object.entries(items)){ const b = document.createElement('button'); b.type = 'button'; b.textContent = it.name; b.onclick = ()=>press(k); ways[k] = b; if(switches(k)) tell(k); list.append(b); }
  canvas.after(list);
  for(const [k,it] of Object.entries(items)) if(it.sale) hang(k,it.sale.sold?'Sold':it.sale.price,it.sale.tag);
  // show a hand when the mouse is over an item
  const ray = new T.Raycaster(), at = new T.Vector2(); let queued = false;
  canvas.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse'||e.buttons){ canvas.style.cursor = ''; return; }
    at.set(e.clientX/innerWidth*2-1,1-e.clientY/innerHeight*2); if(queued) return; queued = true;
    requestAnimationFrame(()=>{ queued = false; ray.setFromCamera(at,A.camera); let o = null; if(ray.intersectObjects(A.pickable,false).length) o = ray.intersectObjects(A.scene.children,true)[0].object; canvas.style.cursor = o&&A.pickable.includes(o)?'pointer':''; });
  });
}
if(window.apartment) ready(); else addEventListener('apartment:ready',ready,{once:true});
}

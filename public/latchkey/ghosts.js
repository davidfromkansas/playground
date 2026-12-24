'use strict';
/* Other people in the apartment right now, as ghosts. Positions come and go live, see "connection" below;
   nobody has a name. Without a connection the page works as before, alone.
   Units as in viewer.js: metres, x and y on the floor plan, height up. */
addEventListener('apartment:ready',()=>{
  const A = window.apartment, T = A.THREE, me = A.me, calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ghosts = new Map(), pill = Object.assign(document.createElement('div'),{id:'here',hidden:true}); pill.setAttribute('role','status');
  document.head.append(Object.assign(document.createElement('style'),{textContent:`#here{position:fixed;left:max(16px,env(safe-area-inset-left));top:max(16px,env(safe-area-inset-top));padding:9px 16px;border-radius:20px;background:rgba(24,19,16,.62);font-size:15px;pointer-events:none;-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px)}@media(max-width:700px){#here{top:calc(max(16px,env(safe-area-inset-top)) + 52px)}}`}));
  document.body.append(pill);

  /* ---------- the shape: a sheet over a head, turned on a lathe; its hem ripples and it has two short arms ---------- */
  const TOP = 1.74, HEM = .42, outline = [];
  for(let i=0;i<=8;i++){ const a = i/8*Math.PI/2; outline.push([.001+.19*Math.sin(a),TOP-.19*(1-Math.cos(a))]); }
  for(let i=1;i<=48;i++){ const k = i/48; outline.push([.19+.03*k+.06*k*k,TOP-.19-(TOP-.19-HEM)*k]); }
  const shape = new T.LatheGeometry(outline.reverse().map(p=>new T.Vector2(...p)),56);
  const VERT = `
uniform float uTime, uSway; varying vec3 vN, vP, vO;
vec3 bend(vec3 p){
  float low = smoothstep(1.15,.42,p.y), a = atan(p.x,-p.z), out_ = .030*sin(a*7.+uTime*1.7)*low+.012*sin(a*4.-uTime*1.1)*low;
  float side = abs(a), arm = .10*exp(-pow((side-1.05)/.34,2.))*exp(-pow((p.y-1.13)/.10,2.));
  p.xz *= 1.+(out_+arm)/max(length(p.xz),.02);
  p.y += .045*sin(a*7.+uTime*1.7+.8)*low*low;
  p.z += uSway*low*low*.34; // the hem trails behind while walking
  p.x += .02*sin(uTime*1.3+p.y*3.)*low; return p; }
void main(){
  vec3 p = bend(position), t = normalize(cross(vec3(0.,1.,0.),normal)+vec3(1e-4,0.,0.)), b = cross(normal,t);
  vec3 n = normalize(cross(bend(position+t*.01)-p,bend(position+b*.01)-p)); if(dot(n,normal)<0.) n = -n;
  vec4 w = modelMatrix*vec4(p,1.); vO = position; vP = w.xyz; vN = mat3(modelMatrix)*n; gl_Position = projectionMatrix*viewMatrix*w; }`;
  const FRAG = `
uniform int uMode; uniform float uFade, uLook, uBlink; uniform vec3 uTint; varying vec3 vN, vP, vO;
void main(){
  if(uMode!=0) discard; // ghosts have no reflection and do not change the light
  vec3 V = normalize(cameraPosition-vP), N = normalize(vN); float f = clamp(dot(N,V),0.,1.), rim = pow(1.-f,2.);
  float fold = dot(N,normalize(vec3(.35,.55,.75))); vec3 c = mix(uTint*(.80+.22*fold),vec3(1.),.30+.5*rim);
  float a = (.58+.34*rim)*smoothstep(.40,.62,vO.y)*smoothstep(0.,.10,f);
  if(vO.z<0.){ // eyes and mouth
    vec2 q = vec2(abs(vO.x)-.068,(vO.y-1.555-uLook)/uBlink); float eye = 1.-smoothstep(.82,1.,length(q/vec2(.024,.040)));
    float mouth = 1.-smoothstep(.80,1.,length(vec2(vO.x,vO.y-1.468-uLook)/vec2(.018,.023)));
    float dark = max(eye,mouth); c = mix(c,vec3(.10,.09,.13),dark); a = mix(a,.86,dark); }
  gl_FragColor = vec4(c,a*uFade); }`;
  const TINTS = [[.70,.86,1],[1,.80,.86],[.76,.96,.82],[1,.90,.68],[.86,.78,1],[.68,.95,.96]];

  function appear(id,pose){
    const u = {uMode:A.shared.uMode,uTime:{value:id*1.7},uSway:{value:0},uFade:{value:0},uLook:{value:0},uBlink:{value:1},uTint:{value:new T.Vector3(...TINTS[id%TINTS.length])}};
    const body = new T.Mesh(shape,new T.ShaderMaterial({vertexShader:VERT,fragmentShader:FRAG,uniforms:u,transparent:true,depthWrite:false}));
    body.frustumCulled = false; body.visible = false; body.renderOrder = 4; body.rotation.order = 'YXZ'; body.raycast = ()=>{}; // taps go through to the furniture
    A.scene.add(body); ghosts.set(id,{id,body,u,at:pose.slice(),to:pose,fade:0,gone:false,speed:0});
  }
  function hear(id,pose){ const g = ghosts.get(id); if(!g) return appear(id,pose); g.to = pose; g.gone = false; }
  function count(){ const n = [...ghosts.values()].filter(g=>!g.gone).length, text = n===1?'1 other visitor here':n+' other visitors here'; pill.hidden = !n; if(n&&pill.textContent!==text) pill.textContent = text; }

  /* ---------- movement ---------- */
  const frustum = new T.Frustum(), pm = new T.Matrix4(), ball = new T.Sphere(new T.Vector3(),1), from = new T.Vector3(), to = new T.Vector3();
  function seen(g){ // a ghost in another room does not keep this device busy
    const c = A.camera, [x,y] = g.at; from.setFromMatrixPosition(c.matrixWorld); ball.center.set(x,1.1,-y); if(!frustum.intersectsSphere(ball)) return false;
    return [[0,0],[-.35,0],[.35,0],[0,-.35],[0,.35]].some(([a,b])=>!A.barred(from,to.set(x+a,1.2,-y+b)));
  }
  let last = 0, drawn = 0;
  function step(t){
    requestAnimationFrame(step); const dt = Math.min((t-last)/1000,.1); last = t; if(!ghosts.size||document.hidden) return;
    pm.multiplyMatrices(A.camera.projectionMatrix,A.camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
    let busy = false, idle = false;
    for(const g of ghosts.values()){
      const {at,to:goal,body,u} = g, dx = goal[0]-at[0], dy = goal[1]-at[1], jump = Math.hypot(dx,dy)>1.3;
      const want = g.gone||jump?0:1; if(g.fade!==want){ g.fade = want?Math.min(1,g.fade+dt*2.2):Math.max(0,g.fade-dt*3.2); busy ||= body.visible; }
      if(!g.fade&&g.gone){ A.scene.remove(body); body.material.dispose(); ghosts.delete(g.id); A.redraw(); continue; }
      if(jump){ if(!g.fade){ g.at = goal.slice(); g.speed = 0; } } // took a room button: vanish here, appear there
      else{
        const e = 1-Math.exp(-dt*9), turn = Math.atan2(Math.sin(goal[2]-at[2]),Math.cos(goal[2]-at[2])), nod = goal[3]-at[3];
        at[0] += dx*e; at[1] += dy*e; at[2] += turn*e; at[3] += nod*e;
        if(Math.hypot(dx,dy)>.002||Math.abs(turn)>.003||Math.abs(nod)>.003) busy ||= body.visible;
        // forward speed, for the lean and the trailing hem
        const v = dt?(dx*Math.sin(at[2])+dy*Math.cos(at[2]))*e/dt:0; g.speed += (Math.max(-1.6,Math.min(1.6,v))-g.speed)*(1-Math.exp(-dt*5));
      }
      const [x,y,yaw,pitch] = g.at; if(!calm) u.uTime.value += dt;
      const s = u.uTime.value, wink = s%5.3; u.uBlink.value = calm||wink>.16?1:Math.max(.08,Math.abs(wink-.08)/.08);
      body.position.set(x,calm?0:.028*Math.sin(s*1.5),-y); body.rotation.set(calm?0:-g.speed*.07,-yaw,0); u.uSway.value = calm?0:g.speed; u.uLook.value = Math.max(-1,Math.min(1,pitch))*.045;
      // visitors all start on the same spot: one standing where you stand fades away
      const near = Math.hypot(x-me.x,y-me.y); u.uFade.value = g.fade*Math.min(1,Math.max(0,(near-.45)/.55));
      const show = u.uFade.value>0&&seen(g); if(show!==body.visible){ body.visible = show; busy = true; } idle ||= show;
    }
    if(busy||(idle&&!calm&&t-drawn>60)){ drawn = t; A.redraw(); }
  }

  /* ---------- connection: on claude.ai the page's own live room, elsewhere a WebSocket ---------- */
  const here = ()=>A.out.on?null:[me.x,me.y,me.yaw,me.pitch].map(v=>Math.round(v*1000)/1000); // null: looking at the building from outside
  let tell = null, sent = '', resting = 0, away = false; // away: this page is in the background
  const report = ()=>{ if(!tell) return; const at = away?null:here(), text = JSON.stringify(at); if(text!==sent){ sent = text; tell(at,text); } };
  function room(r){
    const ids = new Map(), fine = p=>Array.isArray(p)&&p.length===4&&p.every(Number.isFinite)&&p[0]>-3&&p[0]<5&&p[1]>-1&&p[1]<8&&Math.abs(p[3])<1.6; // others send this: check it
    r.onPeers(({peers})=>{ const now = new Set();
      for(const p of peers){ if(p.sameTab||p.kind!=='viewer'||!fine(p.presence.at)||now.size>=60) continue; if(!ids.has(p.peer)) ids.set(p.peer,ids.size+1); const id = ids.get(p.peer); now.add(id); hear(id,p.presence.at); }
      for(const g of ghosts.values()) if(!now.has(g.id)) g.gone = true; count(); },()=>{ tell = null; for(const g of ghosts.values()) g.gone = true; count(); });
    tell = at=>r.presence({at}).catch(()=>{});
  }
  let socket = null, wait = 1000, failed = 0;
  function connect(){
    if(socket) return; let s; try{ s = socket = new WebSocket(location.origin.replace(/^http/,'ws')+'/api/latchkey/visitors'); }catch(_){ return; }
    s.onopen = ()=>{ sent = ''; tell = (_,text)=>s.send(text); report(); };
    s.onmessage = e=>{ let m; try{ m = JSON.parse(e.data); }catch(_){ return; }
      if(m.all){ wait = 1000; failed = 0; for(const g of ghosts.values()) g.gone = true; } // a new connection starts from the full list
      for(const [id,...pose] of m.all||m.moved||[]) hear(id,pose); for(const id of m.gone||[]){ const g = ghosts.get(id); if(g) g.gone = true; } count(); };
    s.onclose = ()=>{ if(socket!==s) return; socket = tell = null; for(const g of ghosts.values()) g.gone = true; count();
      if(document.hidden||++failed>8) return; setTimeout(connect,wait*(.7+.6*Math.random())); wait = Math.min(wait*2,30000); };
  }
  const hosted = !!window.claude?.use; setInterval(report,100);
  // a page left in the background steps out after a minute, and comes back when it is looked at again
  document.addEventListener('visibilitychange',()=>{ clearTimeout(resting); if(document.hidden) resting = setTimeout(()=>{ away = true; report(); socket?.close(); },60000); else{ away = false; failed = 0; wait = 1000; if(!hosted) connect(); } });
  addEventListener('pagehide',()=>socket?.close()); addEventListener('pageshow',e=>{ if(e.persisted&&!hosted) connect(); });
  if(hosted) window.claude.use('room').then(r=>r&&room(r)).catch(()=>{}); else connect();
  requestAnimationFrame(step);
},{once:true});

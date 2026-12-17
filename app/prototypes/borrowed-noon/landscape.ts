const relief = `
uniform sampler2D valley;
uniform float ice;
uniform float heat;
uniform float tide;
uniform float phase;
float rockHeight(vec2 uv, float ridge){
 return ridge*(1.+tide*sin(uv.x*25.)*.48)*mix(.1,.79,smoothstep(.025,.21,distance(uv,vec2(.5))));
}
float level(vec2 uv){
  vec3 map=texture2D(valley,uv).rgb;
  float wave=exp(-pow(abs(uv.y-.23-tide*.24)*23.,2.))*tide;
  float thaw=smoothstep(.45,1.,ice);
  float water=.044*(1.-heat)+wave*.15+thaw*map.b*(.095+.05*map.g);
  float stone=rockHeight(uv,map.r);
  return max(stone,water)*.042;
}`;
export const groundVertex =
  relief +
  `
varying vec2 coords;
varying vec3 localPoint;
void main(){
 coords=uv;
 vec2 p=(uv-.5)*.48;
 float edge=1.-smoothstep(.18,.24,max(abs(p.x),abs(p.y)));
 localPoint=vec3(p.x,sqrt(1.-dot(p,p))+level(uv)*edge-.001*(1.-edge),p.y);
 gl_Position=projectionMatrix*modelViewMatrix*vec4(localPoint,1.);
}`;

export const groundFragment =
  relief +
  `
uniform vec3 localStars[3];
uniform float terrainFade;
uniform float life;
uniform float eclipse;
uniform float night;
varying vec2 coords;
varying vec3 localPoint;
void main(){
 vec3 map=texture2D(valley,coords).rgb;
 vec3 normal=normalize(cross(dFdx(localPoint),dFdy(localPoint)));
 if(normal.y<0.)normal=-normal;
 float height=level(coords);
 float water=step(rockHeight(coords,map.r)*.042+.00001,height);
 float ripple=texture2D(valley,fract(coords*vec2(5.,24.)+vec2(0.,phase*3.))).g;
 vec3 rock=mix(vec3(.078,.045,.035),vec3(.54,.32,.16),map.g);
 rock=mix(rock,vec3(.047,.23,.065)*(.4+map.g),life*smoothstep(.2,.68,map.g)*(1.-smoothstep(.2,.6,map.r)));
 vec3 base=mix(rock,vec3(.03,.21,.32)*(.5+ripple),water);
 float frost=smoothstep(.74,.95,ice+map.r*.63+map.g*.24-water*.24);
 base=mix(base,vec3(.58,.81,.98)*(.54+map.g),frost);
 vec3 color=base*vec3(.16,.19,.29)*(1.-night*.83);
 vec3 viewDir=normalize(vec3(0.,1.009,0.)-localPoint);
 for(int i=0;i<3;i++){
  vec3 L=normalize(localStars[i]-localPoint);
  vec3 tint=i==0?vec3(1.,.63,.33):i==1?vec3(.45,.72,1.):vec3(1.,.27,.09);
  float visibility=smoothstep(-.03,.08,L.y);
  for(int j=1;j<=14;j++){
   float travel=float(j*j)*.00068;
   float blocker=level(coords+L.xz*travel/.48)-height-travel*L.y;
   visibility*=1.-smoothstep(.0003,.0012,blocker);
  }
  float spec=pow(max(0.,dot(reflect(-L,normal),viewDir)),32.)*water*(1.-ice)*ripple*4.;
  color+=(1.-eclipse*.94)*tint*visibility*(base*(.18+max(0.,dot(normal,L))*1.9)+spec);
 }
 float village=smoothstep(.87,.96,ripple)*step(.07,map.r)*(1.-step(.2,map.r));
 color+=vec3(1.,.39,.08)*village*life*2.;
 float fog=smoothstep(.018,.21,length(localPoint.xz));
 color=mix(color,mix(vec3(.19,.27,.38),vec3(.7,.19,.04),heat)*(.95-night*.9)*(1.-eclipse*.8),fog*.77);
 float edge=1.-smoothstep(.32,.49,length(coords-.5));
 gl_FragColor=vec4(color,edge*terrainFade);
}`;

export const atmosphere = `
uniform sampler2D atlas;
uniform vec3 center;
uniform float phase;
uniform float heat;
uniform float night;
uniform float eclipse;
uniform vec3 stars[3];
varying vec3 surface;
void main(){
 vec3 origin=cameraPosition-center;
 vec3 dir=normalize(surface-cameraPosition);
 float b=dot(origin,dir);
 float c=dot(origin,origin);
 float entry=sqrt(max(0.,b*b-c+1.21));
 float nearT=max(0.,-b-entry);
 float farT=-b+entry;
 if(b<0.&&b*b>c-1.)farT=-b-sqrt(b*b-c+1.);
 float stepLength=max(0.,farT-nearT)/12.;
 float scatter=0.,cloud=0.;
 for(int j=0;j<12;j++){
  vec3 p=origin+dir*(nearT+(float(j)+.5)*stepLength);
  float h=max(0.,length(p)-1.);
  vec2 uv=p.xz*1.7+vec2(phase*.159155,0.);
  uv+=heat*.044*vec2(sin(uv.y*28.+phase*37.),cos(uv.x*28.+phase*37.));
  float weather=texture2D(atlas,uv).g;
  float density=smoothstep(.54-heat*.17,.84,weather+.09*sin(h*340.+phase*45.));
  cloud+=stepLength*density*exp(-abs(h-.037)*87.)*21.;
  scatter+=stepLength*exp(-h*55.)*8.;
 }
 vec3 sky=mix(vec3(.16,.37,.72),vec3(.97,.22,.055),heat);
 for(int i=0;i<3;i++){
  float mu=max(0.,dot(dir,normalize(stars[i]-cameraPosition)));
  sky+=vec3(.47,.21,.08)*pow(mu,12.);
 }
 vec3 color=mix(sky,vec3(.95,.89,.8),min(1.,cloud*2.));
 float light=(1.-night*.96)*(1.-eclipse*.87);
 float inside=1.-smoothstep(1.08,1.6,length(origin));
 float opacity=1.-exp(-scatter*.46-cloud*.85);
 if(length(origin)>1.1)opacity*=.4+.6*smoothstep(.7,1.,length(cross(origin,dir)));
 gl_FragColor=vec4(color*light,opacity*mix(.17,.49,inside));
}`;

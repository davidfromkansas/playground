export const vertexShader = `
varying vec2 coords;
varying vec3 surface;
varying vec3 n;
void main() {
  coords = uv;
  surface = (modelMatrix * vec4(position, 1.)).xyz;
  n = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * vec4(surface, 1.);
}`;

export const planet = `
uniform sampler2D atlas;
uniform float phase;
uniform float temperature;
uniform float life;
uniform float frozen;
uniform float eclipse;
uniform vec3 stars[3];
varying vec2 coords;
varying vec3 surface;
varying vec3 n;
void main() {
  vec3 N = normalize(n);
  vec3 eye = normalize(cameraPosition - surface);
  float rim = 1. - max(dot(N, eye), 0.);
  float rock = texture2D(atlas, coords).r;
  float cloud = texture2D(atlas, coords + vec2(phase * 0.159155, 0.)).g;
  float land = smoothstep(.59,.604,rock);
  float ice = smoothstep(.51,.64,abs(coords.y-.5)*1.07 + rock*.31 + frozen*.59);
  float heat = smoothstep(35.,130.,temperature);
  vec3 ocean = mix(vec3(.008,.045,.13),vec3(.025,.34,.39),smoothstep(.42,.61,rock));
  vec3 ground = mix(mix(vec3(.31,.17,.086),vec3(.07,.32,.09),life),vec3(.64,.45,.29),smoothstep(.61,.88,rock));
  vec3 base = mix(ocean,ground,land);
  base = mix(base,vec3(.63,.85,.99)*(.45+rock),ice);
  base = mix(base,vec3(.9,.24,.048)*rock,heat);
  base = mix(base,vec3(.92,.95,1.),smoothstep(.46,.85,cloud)*(.83-heat*.55));
  float light = 0.;
  float glint = 0.;
  for(int i=0;i<3;i++){
    vec3 ray = stars[i] - surface;
    vec3 L = normalize(ray);
    float power = 18./(6.+dot(ray,ray));
    light += max(0.,dot(N,L)+.38)*power;
    glint += pow(max(0.,dot(N,normalize(L+eye))),40.)*power;
  }
  vec3 air = mix(vec3(.1,.51,1.),vec3(1.,.25,.04),heat);
  float scatter = (.12 + ice*.24) * (.32 + .68*max(0.,dot(N,normalize(stars[0]-surface+eye*8.))));
  vec3 color = base*(.035 + light*1.7 + scatter) + glint*(1.-land)*.55;
  color += air * (pow(rim,3.)*.56 + pow(rim,12.)*1.6)*(.36+light);
  float towns=smoothstep(.72,.83,texture2D(atlas,coords*4.).b)*land*(1.-smoothstep(.605,.69,rock));
  color=color*(1.-eclipse*.84)+towns*life*(1.-smoothstep(.012,.24,light))*vec3(2.,.89,.28);
  gl_FragColor = vec4(color,1.);
  #include <colorspace_fragment>
}`;

export const sun = `
uniform sampler2D atlas;
uniform vec3 tint;
uniform float phase;
varying vec2 coords;
varying vec3 surface;
varying vec3 n;
void main() {
  float facing = max(dot(normalize(n),normalize(cameraPosition-surface)),0.);
  vec3 grain = texture2D(atlas,coords+sin(coords.yx*51.+phase*19.)*.009).rgb;
  float plasma=pow(grain.b+grain.g*.48,3.);
  gl_FragColor = vec4(tint * (.48 + facing*.85) * (.39+plasma*2.2) + pow(facing,4.)*.35,1.);
  #include <colorspace_fragment>
}`;

export const sky = `
uniform sampler2D atlas;
varying vec2 coords;
void main() {
  vec3 dust = texture2D(atlas, coords*vec2(3.,2.)).rgb;
  float latitude = coords.y-.51+.09*sin(coords.x*18.85);
  float band = exp(-abs(latitude)*31.)*pow(dust.r+dust.g*.62,4.);
  gl_FragColor = vec4(vec3(.001,.002,.006) + band*mix(vec3(.008,.022,.065),vec3(.085,.032,.02),dust.g),1.);
  #include <colorspace_fragment>
}`;

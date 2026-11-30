import * as THREE from "three";
import { COLS, ROWS, VOL_R, VOL_Y0, VOL_Y1, VOX } from "./data";

/**
 * Glass bottle that ray-marches the wax density volume made by the fluid
 * simulation. Per pixel:
 *  1. bend the view ray as it enters the curved glass (refraction),
 *  2. march through the liquid, gathering bulb-lit haze,
 *  3. on reaching wax, shade it: lit from the bulb below, translucent at the
 *     edges, with a soft highlight from the room's windows,
 *  4. add the glass's own reflection of the bright windows (Fresnel).
 * Output is linear HDR so the bloom pass can make the hot parts glow.
 */
export function lampMaterial(volume: THREE.Data3DTexture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uVolume: { value: volume },
      uSky: { value: new THREE.Color(0.6, 0.7, 0.85) },
      uSun: { value: new THREE.Vector3(0, 1, 0) },
      uSunColor: { value: new THREE.Color(1, 1, 1) },
      uDay: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute vec2 aCell;
      attribute vec3 aWax;
      attribute vec3 aLiquid;
      varying vec3 vLocal;
      varying vec3 vEye;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vWorldView;
      varying vec2 vCell;
      varying vec3 vWax;
      varying vec3 vLiquid;
      varying mat3 vToWorld;
      void main() {
        mat4 world = modelMatrix * instanceMatrix;
        vec4 wp = world * vec4(position, 1.0);
        vLocal = position;
        vEye = (inverse(world) * vec4(cameraPosition, 1.0)).xyz;
        vNormal = normal;
        vToWorld = mat3(world);
        vWorldNormal = normalize(mat3(world) * normal);
        vWorldView = normalize(wp.xyz - cameraPosition);
        vCell = aCell;
        vWax = aWax;
        vLiquid = aLiquid;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      precision highp sampler3D;
      uniform sampler3D uVolume;
      uniform vec3 uSky;
      uniform vec3 uSun;
      uniform vec3 uSunColor;
      uniform float uDay;
      varying vec3 vLocal;
      varying vec3 vEye;
      varying vec3 vNormal;
      varying vec3 vWorldNormal;
      varying vec3 vWorldView;
      varying vec2 vCell;
      varying vec3 vWax;
      varying vec3 vLiquid;
      varying mat3 vToWorld;

      const vec3 VOX = vec3(${VOX.x.toFixed(1)}, ${VOX.y.toFixed(1)}, ${VOX.z.toFixed(1)});
      const vec2 GRID = vec2(${COLS.toFixed(1)}, ${ROWS.toFixed(1)});
      const float R = ${VOL_R.toFixed(3)};
      const float Y0 = ${VOL_Y0.toFixed(3)};
      const float Y1 = ${VOL_Y1.toFixed(3)};
      const float ISO = 0.30;

      float wallR(float y) {
        float yy = clamp(y, 0.0, 1.0);
        return 0.11 + 0.07 * sin(3.14159 * min(1.0, yy * 1.15 + 0.08)) - 0.04 * yy;
      }

      float density(vec3 p) {
        vec3 t = vec3((p.x + R) / (2.0 * R), (p.y - Y0) / (Y1 - Y0), (p.z + R) / (2.0 * R));
        t = clamp(t, 0.5 / VOX, 1.0 - 0.5 / VOX);
        vec3 uvw = vec3((vCell.x + t.x) / GRID.x, (vCell.y + t.y) / GRID.y, t.z);
        return texture(uVolume, uvw).r;
      }

      vec3 gradient(vec3 p) {
        vec2 e = vec2(0.022, 0.0);
        return vec3(
          density(p + e.xyy) - density(p - e.xyy),
          density(p + e.yxy) - density(p - e.yxy),
          density(p + e.yyx) - density(p - e.yyx));
      }

      // The room seen in reflections: bright window band, darker floor/ceiling,
      // with mullions every so often around the horizon.
      vec3 room(vec3 r) {
        float band = smoothstep(-0.35, -0.05, r.y) * (1.0 - smoothstep(0.35, 0.7, r.y));
        float ang = atan(r.x, r.z);
        float mull = smoothstep(0.02, 0.06, abs(fract(ang * 6.0) - 0.5) * 2.0);
        vec3 win = uSky * (0.6 + 1.4 * uDay) * mull;
        vec3 inside = vec3(0.05);
        vec3 c = mix(inside, win, band);
        c += uSunColor * pow(max(dot(r, uSun), 0.0), 120.0) * 6.0 * uDay;
        return c;
      }

      void main() {
        vec3 view = normalize(vLocal - vEye);
        vec3 n = normalize(vNormal);
        float cosi = clamp(dot(-view, n), 0.0, 1.0);
        float fres = 0.04 + 0.96 * pow(1.0 - cosi, 5.0);

        // Bend into the liquid (glass + water ≈ 1.4).
        vec3 rd = refract(view, n, 1.0 / 1.4);
        if (dot(rd, rd) < 0.01) rd = view;

        vec3 p = vLocal + rd * 0.004;
        float stepLen = 0.0105;
        float haze = 0.0;
        float found = 0.0;
        float d0 = 0.0;
        for (int s = 0; s < 46; s++) {
          float d = density(p);
          if (d > ISO) {
            // Refine the surface between the last two samples.
            float t = clamp((ISO - d0) / max(1e-4, d - d0), 0.0, 1.0);
            p -= rd * stepLen * (1.0 - t);
            found = 1.0;
            break;
          }
          // Light from the bulb scattering in the liquid, strongest low down.
          haze += exp(-max(p.y, 0.0) * 3.2) * stepLen;
          d0 = d;
          p += rd * stepLen;
          if (p.y < -0.01 || p.y > 1.01) break;
          if (s > 1 && length(p.xz) > wallR(p.y) + 0.002) break;
        }

        vec3 liquid = vLiquid * (0.05 + 0.03 * uDay + haze * 4.5);
        vec3 col = liquid;
        float alpha = 0.9;

        if (found > 0.5) {
          vec3 wn = -normalize(gradient(p) + 1e-5);
          // Bulb glow through the wax: bright at the bottom, dimmer up top.
          float bulb = 0.35 + 2.6 * exp(-p.y * 3.0);
          // Wax is translucent: glancing edges let more light through.
          float edge = pow(1.0 - abs(dot(wn, -rd)), 2.0);
          // How much wax sits just behind the surface (thin = glows more).
          float thick = density(p + rd * 0.04) + density(p + rd * 0.08);
          float sss = mix(1.4, 0.7, clamp(thick, 0.0, 1.0));
          col = vWax * (bulb * sss + edge * 0.9);
          // Soft daylight on the wax from the windows.
          vec3 wnWorld = normalize(vToWorld * wn);
          col += vWax * uSky * 0.25 * uDay * (0.5 + 0.5 * wnWorld.y);
          alpha = 1.0;
        }

        // Glass reflection of the room and windows.
        vec3 r = reflect(normalize(vWorldView), normalize(vWorldNormal));
        col = mix(col, room(r), fres * 0.6);
        // Bright specular streak on the glass from the sun or windows.
        col += uSunColor * pow(max(dot(r, uSun), 0.0), 400.0) * 12.0 * uDay;

        gl_FragColor = vec4(col, max(alpha, fres));
      }
    `,
  });
}

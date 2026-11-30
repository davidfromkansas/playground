import * as THREE from "three";
import { LAMPS, MAX_BLOBS } from "./data";

/**
 * Glass bottle that ray-marches its own wax. Each lamp is one instance; the
 * blob positions come from a float texture (one row per lamp) written by
 * LavaSim every frame. Metaballs give the soft merging and splitting.
 */
export function lampMaterial(blobs: THREE.DataTexture) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uBlobs: { value: blobs },
      uLight: { value: 1 },
    },
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      attribute float aLamp;
      attribute vec3 aWax;
      attribute vec3 aLiquid;
      varying vec3 vLocal;
      varying vec3 vEye;
      varying vec3 vNormal;
      varying float vLamp;
      varying vec3 vWax;
      varying vec3 vLiquid;
      void main() {
        mat4 world = modelMatrix * instanceMatrix;
        vLocal = position;
        vEye = (inverse(world) * vec4(cameraPosition, 1.0)).xyz;
        vNormal = normal;
        vLamp = aLamp;
        vWax = aWax;
        vLiquid = aLiquid;
        gl_Position = projectionMatrix * viewMatrix * world * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uBlobs;
      uniform float uLight;
      varying vec3 vLocal;
      varying vec3 vEye;
      varying vec3 vNormal;
      varying float vLamp;
      varying vec3 vWax;
      varying vec3 vLiquid;
      const int N = ${MAX_BLOBS};
      vec4 blobs[N];

      float field(vec3 p) {
        // Pool of melted wax resting on the bulb.
        float f = 0.0016 / max(0.0004, p.y * p.y + 0.0005);
        for (int i = 0; i < N; i++) {
          vec4 b = blobs[i];
          if (b.w <= 0.0) continue;
          vec3 d = p - b.xyz;
          f += (b.w * b.w) / max(1e-5, dot(d, d));
        }
        return f;
      }

      void main() {
        float row = (vLamp + 0.5) / ${LAMPS.toFixed(1)};
        for (int i = 0; i < N; i++)
          blobs[i] = texture2D(uBlobs, vec2((float(i) + 0.5) / ${MAX_BLOBS.toFixed(1)}, row));

        vec3 rd = normalize(vLocal - vEye);
        vec3 n = normalize(vNormal);
        float fres = pow(1.0 - abs(dot(n, -rd)), 3.0);

        // March through the bottle until we leave it or hit wax.
        vec3 p = vLocal;
        float stepLen = 0.012;
        vec3 hit = vec3(0.0);
        float found = 0.0;
        float glow = 0.0;
        for (int s = 0; s < 34; s++) {
          p += rd * stepLen;
          float f = field(p);
          glow += smoothstep(0.35, 1.0, f) * 0.02;
          if (f > 1.0) { hit = p; found = 1.0; break; }
          if (p.y < -0.02 || p.y > 1.02) break;
          float yy = clamp(p.y, 0.0, 1.0);
          float wall = 0.11 + 0.07 * sin(3.14159 * min(1.0, yy * 1.15 + 0.08)) - 0.04 * yy;
          if (s > 1 && length(p.xz) > wall + 0.004) break;
        }

        // Backlit liquid: brighter low down near the bulb.
        float bulb = exp(-vLocal.y * 2.2);
        vec3 liquid = vLiquid * (0.18 + 0.45 * bulb) * uLight;
        vec3 col = liquid + vWax * glow * uLight;
        if (found > 0.5) {
          vec3 e = vec3(0.004, 0.0, 0.0);
          vec3 g = vec3(
            field(hit + e.xyy) - field(hit - e.xyy),
            field(hit + e.yxy) - field(hit - e.yxy),
            field(hit + e.yyx) - field(hit - e.yyx));
          vec3 wn = -normalize(g);
          float rim = pow(1.0 - abs(dot(wn, -rd)), 2.0);
          float lit = 0.55 + 0.45 * exp(-hit.y * 1.8);
          col = vWax * (lit + 0.6 * rim) * uLight;
        }
        col += vec3(1.0) * fres * 0.35;
        float alpha = found > 0.5 ? 1.0 : 0.82 + fres * 0.18;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/** Soft halo painted on the wall behind each lamp (additive). */
export function haloMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { uLight: { value: 1 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec3 aWax;
      varying vec2 vUv;
      varying vec3 vWax;
      void main() {
        vUv = uv;
        vWax = aWax;
        gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      varying vec2 vUv;
      varying vec3 vWax;
      void main() {
        vec2 d = (vUv - vec2(0.5, 0.42)) * vec2(2.4, 1.3);
        float a = exp(-dot(d, d) * 3.0) * 0.32 * uLight;
        gl_FragColor = vec4(vWax * a, a);
      }
    `,
  });
}

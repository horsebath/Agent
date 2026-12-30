import * as THREE from 'three';

const vertexShader = `
varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec3 vNormal;

void main() {
  vUv = uv;
  vec4 worldPos = modelMatrix * vec4(position, 1.0);
  vWorldPosition = worldPos.xyz;
  vNormal = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * worldPos;
}
`;

const fragmentShader = `
uniform float uTime;
uniform vec3 uBaseColor;
uniform vec3 uNeonColor;
uniform float uWetness;
uniform float uRoughness;
uniform vec3 uCameraPos;

varying vec2 vUv;
varying vec3 vWorldPosition;
varying vec3 vNormal;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
    mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 5; i++) {
    v += a * noise(p);
    p *= 2.0;
    a *= 0.5;
  }
  return v;
}

void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uCameraPos - vWorldPosition);

  // Wet asphalt base
  float puddleMask = smoothstep(0.4, 0.6, fbm(vWorldPosition.xz * 0.5));
  float wet = uWetness * (0.3 + 0.7 * puddleMask);

  // Base dark asphalt
  vec3 asphalt = uBaseColor * (0.8 + 0.4 * fbm(vWorldPosition.xz * 8.0));

  // Neon reflections on wet surface
  vec3 R = reflect(-V, N);
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);

  // Simulated neon glow reflection - streaks on wet ground
  float streak = fbm(vec2(vWorldPosition.x * 2.0, vWorldPosition.z * 0.1 + uTime * 0.05));
  vec3 neonReflection = uNeonColor * streak * wet * fresnel * 2.0;

  // Puddle ripples from rain
  float ripple = sin(length(fract(vWorldPosition.xz * 0.5) - 0.5) * 40.0 - uTime * 8.0);
  ripple = smoothstep(0.9, 1.0, ripple) * puddleMask * 0.3;

  // Grid lines (AI lattice bleeding through)
  vec2 gridUv = fract(vWorldPosition.xz * 0.5);
  float grid = step(0.98, gridUv.x) + step(0.98, gridUv.y);
  vec3 gridColor = uNeonColor * grid * 0.15 * (0.5 + 0.5 * sin(uTime * 2.0 + vWorldPosition.x));

  vec3 color = asphalt + neonReflection + uNeonColor * ripple + gridColor;

  // Distance fog
  float dist = length(uCameraPos - vWorldPosition);
  float fog = smoothstep(20.0, 80.0, dist);
  color = mix(color, vec3(0.01, 0.01, 0.03), fog);

  gl_FragColor = vec4(color, 1.0);
}
`;

export function createWetGroundMaterial(
  baseColor: THREE.Color,
  neonColor: THREE.Color,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader,
    fragmentShader,
    uniforms: {
      uTime: { value: 0 },
      uBaseColor: { value: baseColor },
      uNeonColor: { value: neonColor },
      uWetness: { value: 1.0 },
      uRoughness: { value: 0.2 },
      uCameraPos: { value: new THREE.Vector3() },
    },
  });
}

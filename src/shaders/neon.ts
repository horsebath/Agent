export const NeonShader = {
  uniforms: {
    uTime: { value: 0 },
    uColor: { value: null },
    uFlickerSeed: { value: 0 },
    uIntensity: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform float uTime;
    uniform vec3 uColor;
    uniform float uFlickerSeed;
    uniform float uIntensity;
    varying vec2 vUv;

    float hash(float n) {
      return fract(sin(n) * 43758.5453123);
    }

    void main() {
      // Neon tube flicker
      float flicker = 1.0;
      float t = uTime * 13.0 + uFlickerSeed * 100.0;
      float n = hash(floor(t));
      if (n > 0.92) {
        flicker = 0.3 + 0.7 * hash(floor(t) + 1.0);
      }
      // Subtle hum
      flicker *= 0.95 + 0.05 * sin(uTime * 50.0 + uFlickerSeed * 10.0);

      // Tube shape - bright core, soft edge
      float d = abs(vUv.y - 0.5) * 2.0;
      float core = smoothstep(0.3, 0.0, d);
      float glow = smoothstep(1.0, 0.0, d) * 0.5;

      // Horizontal scanline texture within tube
      float scan = 0.9 + 0.1 * sin(vUv.x * 80.0 + uTime * 5.0);

      vec3 color = uColor * (core * 2.0 + glow) * flicker * uIntensity * scan;

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

export const GlitchShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uIntensity: { value: 0 },
    uResolution: { value: [1920, 1080] },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uIntensity;
    uniform vec2 uResolution;
    varying vec2 vUv;

    float rand(vec2 co) {
      return fract(sin(dot(co.xy, vec2(12.9898, 78.233))) * 43758.5453);
    }

    void main() {
      vec2 uv = vUv;

      // Horizontal slice displacement (datamosh style)
      float sliceCount = 24.0;
      float sliceIdx = floor(uv.y * sliceCount);
      float sliceRand = rand(vec2(sliceIdx, floor(uTime * 12.0)));
      float sliceActive = step(1.0 - uIntensity * 0.3, sliceRand);
      float sliceOffset = (rand(vec2(sliceIdx, floor(uTime * 8.0) + 1.0)) - 0.5) * 0.1 * uIntensity * sliceActive;
      uv.x += sliceOffset;

      // RGB split / chromatic aberration
      float caAmount = 0.002 + uIntensity * 0.01;
      float r = texture2D(tDiffuse, uv + vec2(caAmount, 0.0)).r;
      float g = texture2D(tDiffuse, uv).g;
      float b = texture2D(tDiffuse, uv - vec2(caAmount, 0.0)).b;

      // Scanline interference
      float scanline = sin(uv.y * uResolution.y * 1.5 + uTime * 10.0) * 0.04 * uIntensity;

      // Block corruption
      vec2 blockUv = floor(uv * 20.0) / 20.0;
      float blockRand = rand(blockUv + floor(uTime * 4.0));
      float blockActive = step(1.0 - uIntensity * 0.1, blockRand);
      vec3 blockColor = texture2D(tDiffuse, blockUv + vec2(0.02, 0.0)).rgb;

      vec3 color = vec3(r, g, b);
      color = mix(color, blockColor, blockActive * uIntensity * 0.5);
      color += scanline;

      // Tracking distortion bar
      float trackY = fract(uTime * 0.07);
      float trackDist = abs(uv.y - trackY);
      float track = smoothstep(0.03, 0.0, trackDist) * uIntensity;
      color = mix(color, color.gbr, track * 0.7);
      uv.x += track * 0.02 * sin(uv.y * 100.0 + uTime * 20.0);

      // Vignette
      float vig = smoothstep(1.2, 0.4, length(uv - 0.5));
      color *= vig;

      // Film grain
      float grain = rand(uv * uResolution + uTime) * 0.08;
      color += grain - 0.04;

      gl_FragColor = vec4(color, 1.0);
    }
  `,
};

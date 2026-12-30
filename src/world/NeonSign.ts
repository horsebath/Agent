import * as THREE from 'three';
import { NeonShader } from '../shaders/neon';

/**
 * Procedural neon sign with flicker, hum, and buzz.
 * Can display text or abstract shapes.
 */
export class NeonSign {
  public group: THREE.Group;
  private material: THREE.ShaderMaterial;
  private light: THREE.PointLight;
  private flickerSeed: number;

  constructor(
    width: number,
    height: number,
    color: THREE.Color,
    intensity = 2,
  ) {
    this.group = new THREE.Group();
    this.flickerSeed = Math.random() * 100;

    this.material = new THREE.ShaderMaterial({
      vertexShader: NeonShader.vertexShader,
      fragmentShader: NeonShader.fragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uColor: { value: color },
        uFlickerSeed: { value: this.flickerSeed },
        uIntensity: { value: intensity },
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const geo = new THREE.PlaneGeometry(width, height);
    const mesh = new THREE.Mesh(geo, this.material);
    this.group.add(mesh);

    // Border tubes
    const borderMat = new THREE.MeshBasicMaterial({ color });
    const tubeRadius = 0.02;

    const topGeo = new THREE.CylinderGeometry(tubeRadius, tubeRadius, width, 6);
    topGeo.rotateZ(Math.PI / 2);
    const top = new THREE.Mesh(topGeo, borderMat);
    top.position.y = height / 2;
    const bottom = new THREE.Mesh(topGeo, borderMat);
    bottom.position.y = -height / 2;

    const sideGeo = new THREE.CylinderGeometry(tubeRadius, tubeRadius, height, 6);
    const left = new THREE.Mesh(sideGeo, borderMat);
    left.position.x = -width / 2;
    const right = new THREE.Mesh(sideGeo, borderMat);
    right.position.x = width / 2;

    this.group.add(top, bottom, left, right);

    // Cast colored light
    this.light = new THREE.PointLight(color, intensity * 2, 15);
    this.light.position.z = 1;
    this.group.add(this.light);
  }

  update(time: number): void {
    this.material.uniforms.uTime.value = time;
    // Sync light flicker with shader
    const t = time * 13 + this.flickerSeed * 100;
    const n = Math.abs(Math.sin(Math.floor(t) * 12.9898) * 43758.5453) % 1;
    const flicker = n > 0.92 ? 0.3 + 0.7 * (Math.abs(Math.sin(Math.floor(t) * 78.233) * 43758.5453) % 1) : 1;
    this.light.intensity = flicker * 4;
  }

  /** Violently glitch the sign (story event) */
  glitch(duration: number): void {
    const start = performance.now();
    const originalIntensity = this.material.uniforms.uIntensity.value;
    const tick = () => {
      const elapsed = (performance.now() - start) / 1000;
      if (elapsed > duration) {
        this.material.uniforms.uIntensity.value = originalIntensity;
        return;
      }
      this.material.uniforms.uIntensity.value = Math.random() * originalIntensity * 3;
      this.material.uniforms.uColor.value.setHSL(Math.random(), 1, 0.5);
      requestAnimationFrame(tick);
    };
    tick();
  }
}

/**
 * Generate a canvas texture with noir-style text for signs.
 */
export function makeSignTexture(text: string, color: string, bg = 'transparent'): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  if (bg !== 'transparent') {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 128);
  }

  ctx.font = 'bold 72px "Courier New", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // Glow
  ctx.shadowColor = color;
  ctx.shadowBlur = 30;
  ctx.fillStyle = color;
  ctx.fillText(text, 256, 64);
  ctx.fillText(text, 256, 64); // Double for stronger glow

  // Core
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 68px "Courier New", monospace';
  ctx.fillText(text, 256, 64);

  return new THREE.CanvasTexture(canvas);
}

import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GlitchShader } from '../shaders/glitch';

/**
 * Post-processing pipeline:
 * Render -> Bloom -> Glitch/CA/Grain -> Output
 */
export class PostFX {
  public composer: EffectComposer;
  private glitchPass: ShaderPass;
  private bloomPass: UnrealBloomPass;
  private glitchIntensity = 0;
  private targetGlitchIntensity = 0;
  private glitchDecay = 2;

  constructor(
    renderer: THREE.WebGLRenderer,
    scene: THREE.Scene,
    camera: THREE.Camera,
    width: number,
    height: number,
  ) {
    this.composer = new EffectComposer(renderer);
    this.composer.setSize(width, height);

    // Base render
    const renderPass = new RenderPass(scene, camera);
    this.composer.addPass(renderPass);

    // Bloom - neon glow
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.8,  // strength
      0.5,  // radius
      0.2,  // threshold
    );
    this.composer.addPass(this.bloomPass);

    // Custom glitch / film grain / chromatic aberration / vignette
    this.glitchPass = new ShaderPass(GlitchShader);
    this.glitchPass.uniforms.uResolution.value = [width, height];
    this.composer.addPass(this.glitchPass);

    // Color space output
    const outputPass = new OutputPass();
    this.composer.addPass(outputPass);
  }

  /** Trigger a glitch burst (story events, damage, reality tears) */
  triggerGlitch(intensity: number, decay = 2): void {
    this.targetGlitchIntensity = Math.max(this.targetGlitchIntensity, intensity);
    this.glitchDecay = decay;
  }

  setGlitchIntensity(v: number): void {
    this.glitchIntensity = v;
    this.targetGlitchIntensity = v;
  }

  update(dt: number, time: number): void {
    // Decay glitch
    if (this.targetGlitchIntensity > 0) {
      this.targetGlitchIntensity = Math.max(0, this.targetGlitchIntensity - dt * this.glitchDecay);
    }
    this.glitchIntensity = THREE.MathUtils.lerp(
      this.glitchIntensity,
      this.targetGlitchIntensity,
      dt * 10,
    );

    // Ambient low-level glitch - the world is a broken AI, after all
    const ambientGlitch = 0.03 + 0.02 * Math.sin(time * 0.7) + 0.01 * Math.sin(time * 13.7);

    this.glitchPass.uniforms.uTime.value = time;
    this.glitchPass.uniforms.uIntensity.value = this.glitchIntensity + ambientGlitch;
  }

  render(): void {
    this.composer.render();
  }

  setSize(width: number, height: number): void {
    this.composer.setSize(width, height);
    this.glitchPass.uniforms.uResolution.value = [width, height];
    this.bloomPass.setSize(width, height);
  }
}

/**
 * Film noir overlay - letterbox bars, additional grain, title cards.
 * Rendered as a CSS overlay for performance.
 */
export class NoirOverlay {
  private element: HTMLDivElement;

  constructor() {
    this.element = document.createElement('div');
    this.element.style.cssText = `
      position: fixed;
      inset: 0;
      pointer-events: none;
      z-index: 5;
    `;

    // Letterbox bars
    const topBar = document.createElement('div');
    topBar.style.cssText = `
      position: absolute; top: 0; left: 0; right: 0; height: 6vh;
      background: #000;
    `;
    const bottomBar = document.createElement('div');
    bottomBar.style.cssText = `
      position: absolute; bottom: 0; left: 0; right: 0; height: 6vh;
      background: #000;
    `;

    this.element.appendChild(topBar);
    this.element.appendChild(bottomBar);
    document.body.appendChild(this.element);
  }

  /** Show a noir title card (e.g., "The city was a machine that dreamed it was alive.") */
  showTitleCard(text: string, duration = 4): void {
    const card = document.createElement('div');
    card.style.cssText = `
      position: fixed;
      bottom: 12vh;
      left: 50%;
      transform: translateX(-50%);
      color: #ccc;
      font-family: 'Courier New', monospace;
      font-size: 18px;
      font-style: italic;
      letter-spacing: 2px;
      text-shadow: 0 2px 8px #000;
      z-index: 20;
      pointer-events: none;
      opacity: 0;
      transition: opacity 1s ease;
      text-align: center;
      max-width: 80vw;
    `;
    card.textContent = text;
    document.body.appendChild(card);

    requestAnimationFrame(() => { card.style.opacity = '1'; });
    setTimeout(() => {
      card.style.opacity = '0';
      setTimeout(() => card.remove(), 1000);
    }, duration * 1000);
  }
}

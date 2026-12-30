import * as THREE from 'three';
import { Input } from './Input';
import { Time } from './Time';
import { Player } from '../character/Player';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { CityBlock } from '../world/CityBlock';
import { RainSystem, RainSplashes } from '../world/Rain';
import { Revolver } from '../weapons/Revolver';
import { PostFX, NoirOverlay } from '../fx/PostFX';
import { HallucinationSystem } from '../fx/HallucinationSystem';

/**
 * AGENT - Engine
 * A noir sci-fi procedural action platformer set inside a broken AI.
 */
export class Engine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private input: Input;
  private time: Time;
  private player: Player;
  private camera: ThirdPersonCamera;
  private city: CityBlock;
  private rain: RainSystem;
  private splashes: RainSplashes;
  private revolver: Revolver;
  private postFX: PostFX;
  private noir: NoirOverlay;
  private hallucinations: HallucinationSystem;

  private hudElement: HTMLElement;
  private loadingElement: HTMLElement;
  private running = false;

  // Lighting
  private ambientLight!: THREE.AmbientLight;
  private moonLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  // Narrator lines triggered by location/events
  private narratorFlags = new Set<string>();

  constructor(private container: HTMLElement) {
    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.2;
    container.appendChild(this.renderer.domElement);

    // Scene - deep noir fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x020208);
    this.scene.fog = new THREE.FogExp2(0x020208, 0.025);

    // Core systems
    this.input = new Input(this.renderer.domElement);
    this.time = new Time();

    // World
    this.city = new CityBlock();
    this.scene.add(this.city.group);

    // Player
    this.player = new Player(this.input);
    for (const box of this.city.colliders) {
      this.player.addCollider(box);
    }
    this.scene.add(this.player.group);

    // Spawn on the rooftop
    this.player.controller.position.set(0, 8.5, -8);

    // Camera
    this.camera = new ThirdPersonCamera(this.input, window.innerWidth / window.innerHeight);
    for (const box of this.city.colliders) {
      this.camera.addCollider(box);
    }
    this.camera.snapTo(this.player.position);

    // Weather
    this.rain = new RainSystem(8000, 60);
    this.scene.add(this.rain.mesh);
    this.splashes = new RainSplashes(200);
    this.scene.add(this.splashes.mesh);

    // Weapon
    this.revolver = new Revolver(this.scene);
    this.revolver.setHitTargets(this.city.hitTargets);
    // Attach to player's right hand area (updated each frame)
    this.scene.add(this.revolver.group);

    // Lighting - noir high contrast
    this.setupLighting();

    // Post-processing
    this.postFX = new PostFX(
      this.renderer,
      this.scene,
      this.camera.camera,
      window.innerWidth,
      window.innerHeight,
    );

    // Noir overlay (letterbox, title cards)
    this.noir = new NoirOverlay();

    // Hallucination / glitch system
    this.hallucinations = new HallucinationSystem(this.scene);

    // HUD
    this.hudElement = document.getElementById('hud')!;
    this.loadingElement = document.getElementById('loading')!;

    // Events
    window.addEventListener('resize', () => this.onResize());

    // Intro title card
    setTimeout(() => {
      this.noir.showTitleCard('The city was a machine that dreamed it was alive.', 5);
    }, 4500);
    setTimeout(() => {
      this.noir.showTitleCard('I was sent to find a killer. I didn\'t know I was looking in the mirror.', 5);
    }, 11000);
  }

  private setupLighting(): void {
    // Very low ambient - noir darkness
    this.ambientLight = new THREE.AmbientLight(0x1a1a2e, 0.4);
    this.scene.add(this.ambientLight);

    // Moon / key light - cold blue, harsh shadows
    this.moonLight = new THREE.DirectionalLight(0x8899ff, 1.5);
    this.moonLight.position.set(-20, 40, 10);
    this.moonLight.castShadow = true;
    this.moonLight.shadow.mapSize.set(2048, 2048);
    this.moonLight.shadow.camera.near = 1;
    this.moonLight.shadow.camera.far = 100;
    this.moonLight.shadow.camera.left = -40;
    this.moonLight.shadow.camera.right = 40;
    this.moonLight.shadow.camera.top = 40;
    this.moonLight.shadow.camera.bottom = -40;
    this.moonLight.shadow.bias = -0.0005;
    this.scene.add(this.moonLight);

    // Rim light - magenta/cyan from the city glow
    this.rimLight = new THREE.DirectionalLight(0xff44aa, 0.8);
    this.rimLight.position.set(20, 10, -20);
    this.scene.add(this.rimLight);

    // Hemisphere - subtle sky/ground bounce
    const hemi = new THREE.HemisphereLight(0x223344, 0x080808, 0.3);
    this.scene.add(hemi);
  }

  start(): void {
    this.running = true;
    this.loadingElement.style.display = 'none';
    this.renderer.setAnimationLoop(() => this.tick());
  }

  private tick(): void {
    if (!this.running) return;

    this.time.update();
    const dt = this.time.deltaTime;
    const elapsed = this.time.elapsed;

    // Player movement (camera-relative)
    this.player.update(dt, this.camera.yaw);

    // Camera follow
    this.camera.update(dt, this.player.position, this.player.facing);

    // Weapon position - attach to right hand
    this.updateWeapon(dt);

    // World updates
    this.city.update(elapsed, dt, this.camera.camera.position);
    this.rain.update(elapsed, this.camera.camera.position);
    this.splashes.update(dt, this.player.position);

    // Hallucinations / glitches
    this.hallucinations.update(dt, elapsed, this.camera.camera.position, (intensity: number) => {
      this.postFX.triggerGlitch(intensity);
    });

    // Post-processing
    this.postFX.update(dt, elapsed);

    // Narrator triggers
    this.updateNarrator();

    // HUD
    this.updateHUD();

    // Render
    this.postFX.render();
  }

  private updateWeapon(dt: number): void {
    // Position revolver at right hand
    const handPos = this.player.getRightHandPosition();
    const aimDir = this.player.getAimDirection();

    this.revolver.group.position.copy(handPos);

    // Orient weapon along aim direction
    const lookTarget = handPos.clone().add(aimDir);
    this.revolver.group.lookAt(lookTarget);

    // When aiming, raise the weapon
    if (this.player.isAimingNow) {
      this.revolver.group.position.y += 0.1;
    }

    // Fire on left click
    if (this.input.isMouseDown(0) && this.input.isLocked) {
      if (this.revolver.tryFire()) {
        const muzzle = this.player.getMuzzlePosition();
        const dir = this.player.getAimDirection();
        // Add slight spread
        dir.x += (Math.random() - 0.5) * 0.02;
        dir.y += (Math.random() - 0.5) * 0.02;
        dir.z += (Math.random() - 0.5) * 0.02;
        dir.normalize();

        this.revolver.fireHitscan(muzzle, dir);
        this.camera.addShake(0.5);
        this.postFX.triggerGlitch(0.1, 5);
      }
    }

    // Reload on R
    if (this.input.isDown('KeyR')) {
      this.revolver.startReload();
    }

    this.revolver.update(dt);
  }

  private updateNarrator(): void {
    const pos = this.player.position;

    // First time leaving the rooftop
    if (!this.narratorFlags.has('leftRoof') && pos.y < 4) {
      this.narratorFlags.add('leftRoof');
      this.noir.showTitleCard('The rain never stops here. Neither do the memories.', 4);
    }

    // First time aiming
    if (!this.narratorFlags.has('aimed') && this.player.isAimingNow) {
      this.narratorFlags.add('aimed');
      this.noir.showTitleCard('The gun felt familiar. Too familiar.', 4);
    }

    // First double jump
    if (!this.narratorFlags.has('doubleJump') && this.player.controller.state === 'doubleJump') {
      this.narratorFlags.add('doubleJump');
      this.noir.showTitleCard('Up here, the city looks almost honest.', 3);
    }

    // Deep street level
    if (!this.narratorFlags.has('street') && pos.y < 0.5 && Math.abs(pos.x) < 10 && Math.abs(pos.z) < 10) {
      this.narratorFlags.add('street');
      this.noir.showTitleCard('Every corner here is a dead end. I should know.', 4);
      this.postFX.triggerGlitch(0.5, 1);
    }
  }

  private updateHUD(): void {
    const ammo = this.revolver.getAmmo();
    const reloading = this.revolver.getIsReloading();
    const state = this.player.controller.state;
    const speed = this.player.moveSpeed.toFixed(1);
    const y = this.player.position.y.toFixed(1);

    this.hudElement.innerHTML = `
      <div>AGENT // v0.1</div>
      <div>STATE: ${state.toUpperCase()} | SPD: ${speed} | ALT: ${y}</div>
      <div>AMMO: ${reloading ? 'RELOADING...' : '●'.repeat(ammo) + '○'.repeat(6 - ammo)}</div>
      <div style="opacity:0.5;margin-top:4px">WASD move | SHIFT run | SPACE jump x2 | RMB aim | LMB fire | R reload</div>
    `;
  }

  private onResize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.resize(w / h);
    this.postFX.setSize(w, h);
  }

  stop(): void {
    this.running = false;
    this.renderer.setAnimationLoop(null);
  }
}

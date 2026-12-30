import * as THREE from 'three';
import { Input } from './Input';
import { Time } from './Time';
import { Player } from '../character/Player';
import { ThirdPersonCamera } from '../camera/ThirdPersonCamera';
import { CityBlock } from '../world/CityBlock';
import { RainSystem, RainSplashes } from '../world/Rain';
import { MemoryTrail, MemoryFragment } from '../world/MemoryFragment';
import { Revolver } from '../weapons/Revolver';
import { PostFX, NoirOverlay } from '../fx/PostFX';
import { HallucinationSystem } from '../fx/HallucinationSystem';
import { AudioEngine } from '../audio/AudioEngine';
import { DroneManager, CombatDrone } from '../enemies/CombatDrone';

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
  private audio: AudioEngine;
  private memoryTrail: MemoryTrail;
  private droneManager: DroneManager;

  private hudElement: HTMLElement;
  private loadingElement: HTMLElement;
  private damageVignette: HTMLElement;
  private deathOverlay: HTMLElement;
  private running = false;
  private audioStarted = false;

  // Lighting
  private ambientLight!: THREE.AmbientLight;
  private moonLight!: THREE.DirectionalLight;
  private rimLight!: THREE.DirectionalLight;

  // Narrator lines triggered by location/events
  private narratorFlags = new Set<string>();

  // Footstep timer
  private footstepTimer = 0;

  // Combat state
  private inCombat = false;
  private combatTimer = 0;

  // Death/respawn
  private deathTimer = 0;

  // Debug
  private debugMode = false;
  private debugHelpers: THREE.Object3D[] = [];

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
    this.audio = new AudioEngine();

    // World
    this.city = new CityBlock();
    this.scene.add(this.city.group);

    // Player
    this.player = new Player(this.input);
    for (const box of this.city.colliders) {
      this.player.addCollider(box);
    }
    this.scene.add(this.player.group);

    // Spawn on the street, facing the hotel sign
    this.player.controller.position.set(2, 0.1, 4);
    this.player.controller.facing = Math.PI; // Face toward -z (hotel)
    this.player.spawnProtectionTimer = 5; // 5 seconds grace period at start

    // Camera
    this.camera = new ThirdPersonCamera(this.input, window.innerWidth / window.innerHeight);
    this.camera.yaw = Math.PI; // Look toward hotel
    for (const box of this.city.colliders) {
      this.camera.addCollider(box);
    }
    this.camera.snapTo(this.player.position);

    // Weather
    this.rain = new RainSystem(8000, 60);
    this.scene.add(this.rain.mesh);
    this.splashes = new RainSplashes(200);
    this.scene.add(this.splashes.mesh);

    // Memory fragment trail
    this.memoryTrail = new MemoryTrail(this.scene);

    // Combat drones (with line-of-sight against city geometry)
    this.droneManager = new DroneManager(this.scene, this.city.hitTargets);

    // Weapon
    this.revolver = new Revolver(this.scene);
    this.revolver.setHitTargets([
      ...this.city.hitTargets,
      ...this.droneManager.getAllHitMeshes(),
    ]);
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
    this.damageVignette = document.getElementById('damage-vignette')!;
    this.deathOverlay = document.getElementById('death-overlay')!;

    // Log collider count for debugging
    console.log(`[AGENT] Registered ${this.city.colliders.length} colliders`);

    // Events
    window.addEventListener('resize', () => this.onResize());

    // Unlock audio on first click
    const unlockAudio = () => {
      if (!this.audioStarted) {
        this.audioStarted = true;
        this.audio.start();
      }
    };
    this.renderer.domElement.addEventListener('click', unlockAudio);
    window.addEventListener('keydown', unlockAudio, { once: true });

    // Intro title cards
    setTimeout(() => {
      this.noir.showTitleCard('The city was a machine that dreamed it was alive.', 5);
    }, 4500);
    setTimeout(() => {
      this.noir.showTitleCard('Find her killer. Start with the memories you left behind.', 5);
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

    // Debug toggle (F3)
    if (this.input.wasPressed('F3')) {
      this.toggleDebugMode();
    }

    // Spawn protection timer
    if (this.player.spawnProtectionTimer > 0) {
      this.player.spawnProtectionTimer -= dt;
    }

    // Handle death/respawn
    if (this.player.isDead) {
      this.deathTimer += dt;
      this.deathOverlay.style.opacity = Math.min(1, this.deathTimer * 2).toString();
      if (this.deathTimer > 3) {
        this.respawn();
      }
      this.postFX.render();
      this.input.endFrame();
      return;
    }

    // Damage vignette
    if (this.player.isHitFlashing) {
      this.damageVignette.style.opacity = '1';
    } else {
      this.damageVignette.style.opacity = '0';
    }
    // Low health persistent vignette
    if (this.player.health < 30) {
      const pulse = 0.3 + 0.2 * Math.sin(elapsed * 5);
      this.damageVignette.style.opacity = Math.max(
        parseFloat(this.damageVignette.style.opacity) || 0,
        pulse,
      ).toString();
    }

    // Player movement (camera-relative)
    const prevState = this.player.controller.state;
    this.player.update(dt, this.camera.yaw);
    const newState = this.player.controller.state;

    // Footstep & jump sounds
    this.updatePlayerSounds(dt, prevState, newState);

    // Camera follow
    this.camera.update(dt, this.player.position, this.player.facing);

    // Weapon position - attach to right hand
    this.updateWeapon(dt);

    // Memory fragments
    const collected = this.memoryTrail.update(elapsed, dt, this.player.position);
    if (collected) {
      this.onMemoryCollected(collected);
    }

    // Combat drones
    const droneResult = this.droneManager.update(
      dt,
      elapsed,
      this.player.position,
      this.player.velocity,
      (origin, target) => {
        this.audio.play('droneShot', 0.7);
      },
    );

    if (droneResult.newSpawns) {
      this.audio.play('glitch', 1);
      this.postFX.triggerGlitch(0.6, 1.5);
      this.noir.showTitleCard('Security constructs. They don\'t remember me either.', 3);
      // Update hit targets to include new drones
      this.revolver.setHitTargets([
        ...this.city.hitTargets,
        ...this.droneManager.getAllHitMeshes(),
      ]);
    }

    // Drone proximity -> audio + combat music intensity
    const proximity = droneResult.nearestDroneDist === Infinity
      ? 0
      : Math.max(0, 1 - droneResult.nearestDroneDist / 20);
    this.audio.setDroneProximity(proximity);

    // Combat music intensity
    const anyAlive = this.droneManager.aliveCount > 0;
    if (anyAlive && !this.inCombat) {
      this.inCombat = true;
      this.audio.setIntensity(1);
    } else if (!anyAlive && this.inCombat) {
      this.combatTimer += dt;
      if (this.combatTimer > 3) {
        this.inCombat = false;
        this.combatTimer = 0;
        this.audio.setIntensity(0);
      }
    } else if (anyAlive) {
      this.combatTimer = 0;
    }

    // Drone projectiles hitting player
    if (this.droneManager.checkDroneHitsPlayer(this.player.position)) {
      if (this.player.takeDamage(8)) {
        this.audio.play('hit', 1);
        this.camera.addShake(0.8);
        this.postFX.triggerGlitch(0.4, 3);
      }
    }

    // World updates
    this.city.update(elapsed, dt, this.camera.camera.position);
    this.rain.update(elapsed, this.camera.camera.position);
    this.splashes.update(dt, this.player.position);

    // Hallucinations / glitches
    this.hallucinations.update(dt, elapsed, this.camera.camera.position, (intensity: number) => {
      this.postFX.triggerGlitch(intensity);
      if (intensity > 0.3) {
        this.audio.play('glitch', intensity);
      }
    });

    // Post-processing
    this.postFX.update(dt, elapsed);

    // Narrator triggers
    this.updateNarrator();

    // HUD
    this.updateHUD();

    // Update debug player box position
    if (this.debugMode && this.debugHelpers.length > 0) {
      const playerHelper = this.debugHelpers[this.debugHelpers.length - 1];
      playerHelper.position.copy(this.player.position);
      playerHelper.position.y += 0.9; // Center of player height
    }

    // Render
    this.postFX.render();

    // Clear edge-triggered input states
    this.input.endFrame();
  }

  private updatePlayerSounds(dt: number, prevState: string, newState: string): void {
    // Jump sounds
    if (newState === 'jump' && prevState !== 'jump') {
      this.audio.play('jump', 0.6);
    }
    if (newState === 'doubleJump' && prevState !== 'doubleJump') {
      this.audio.play('doubleJump', 0.7);
    }
    // Landing
    if ((newState === 'idle' || newState === 'walk' || newState === 'run') &&
        (prevState === 'jump' || prevState === 'fall' || prevState === 'doubleJump')) {
      this.audio.play('land', 0.8);
      this.camera.addShake(0.2);
    }

    // Footsteps
    if (this.player.grounded && this.player.moveSpeed > 0.5) {
      this.footstepTimer -= dt;
      if (this.footstepTimer <= 0) {
        this.footstepTimer = this.player.moveSpeed > 5 ? 0.25 : 0.4;
        this.audio.play('footstep', 0.5);
      }
    }
  }

  private onMemoryCollected(fragment: MemoryFragment): void {
    this.audio.play('pickup', 1);
    this.postFX.triggerGlitch(0.3, 2);
    this.noir.showTitleCard(fragment.narratorLine, 4);

    // Flashback effect - brief desaturation + glitch
    const progress = this.memoryTrail.getProgress();
    if (progress.collected === progress.total) {
      // All memories collected - major story beat
      setTimeout(() => {
        this.noir.showTitleCard('You were never investigating her murder. You were remembering your own.', 6);
        this.postFX.triggerGlitch(1.0, 0.5);
        this.audio.play('glitch', 1);
        this.hallucinations.triggerMajorGlitch(
          this.camera.camera.position,
          (i) => this.postFX.triggerGlitch(i),
        );
      }, 2000);
    }

    // Remove the fragment from the scene
    this.scene.remove(fragment.group);
    fragment.dispose();
  }

  private toggleDebugMode(): void {
    this.debugMode = !this.debugMode;

    if (this.debugMode) {
      // Create wireframe boxes for all colliders
      for (const box of this.city.colliders) {
        const size = new THREE.Vector3();
        box.getSize(size);
        const center = new THREE.Vector3();
        box.getCenter(center);

        const geo = new THREE.BoxGeometry(size.x, size.y, size.z);
        const edges = new THREE.EdgesGeometry(geo);
        const line = new THREE.LineSegments(
          edges,
          new THREE.LineBasicMaterial({ color: 0x00ff00, depthTest: false }),
        );
        line.position.copy(center);
        line.renderOrder = 999;
        this.scene.add(line);
        this.debugHelpers.push(line);
        geo.dispose();
      }

      // Also show player collider
      const playerBox = new THREE.BoxGeometry(0.6, 1.8, 0.6);
      const playerEdges = new THREE.EdgesGeometry(playerBox);
      const playerLine = new THREE.LineSegments(
        playerEdges,
        new THREE.LineBasicMaterial({ color: 0xffff00, depthTest: false }),
      );
      playerLine.renderOrder = 999;
      this.scene.add(playerLine);
      this.debugHelpers.push(playerLine);
      playerBox.dispose();

      this.noir.showTitleCard(`DEBUG: ${this.city.colliders.length} colliders visible`, 2);
      console.log('[AGENT] Debug mode ON - green=world colliders, yellow=player');
    } else {
      for (const helper of this.debugHelpers) {
        this.scene.remove(helper);
        if (helper instanceof THREE.LineSegments) {
          helper.geometry.dispose();
          (helper.material as THREE.Material).dispose();
        }
      }
      this.debugHelpers = [];
      console.log('[AGENT] Debug mode OFF');
    }
  }

  private respawn(): void {
    this.player.health = this.player.maxHealth;
    this.player.controller.position.set(2, 0.1, 4);
    this.player.controller.velocity.set(0, 0, 0);
    this.player.spawnProtectionTimer = 3; // 3 seconds of invulnerability
    this.deathTimer = 0;
    this.deathOverlay.style.opacity = '0';
    this.damageVignette.style.opacity = '0';
    this.camera.snapTo(this.player.position);
    this.postFX.triggerGlitch(0.8, 1);
    this.noir.showTitleCard('You died. But you\'ve died before. You\'ll die again.', 4);
    this.audio.play('glitch', 1);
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

        this.audio.play('gunshot', 1);

        // Check if we hit a drone
        const raycaster = new THREE.Raycaster(muzzle, dir, 0.1, 100);
        const droneHit = this.droneManager.checkPlayerShot(raycaster);

        if (droneHit) {
          const killed = droneHit.takeDamage(15);
          this.audio.play('hit', 0.8);
          if (killed) {
            this.audio.play('explosion', 1);
            this.camera.addShake(0.5);
            this.postFX.triggerGlitch(0.3, 3);
            // Refresh hit targets
            this.revolver.setHitTargets([
              ...this.city.hitTargets,
              ...this.droneManager.getAllHitMeshes(),
            ]);
          }
        }

        this.revolver.fireHitscan(muzzle, dir);
        this.camera.addShake(0.5);
        this.postFX.triggerGlitch(0.1, 5);
      } else if (this.revolver.getAmmo() === 0 && !this.revolver.getIsReloading()) {
        this.audio.play('empty', 0.5);
      }
    }

    // Reload on R
    if (this.input.wasPressed('KeyR')) {
      this.revolver.startReload();
      this.audio.play('reload', 0.8);
    }

    this.revolver.update(dt);
  }

  private updateNarrator(): void {
    const pos = this.player.position;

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

    // Low health warning
    if (!this.narratorFlags.has('lowHealth') && this.player.health < 30) {
      this.narratorFlags.add('lowHealth');
      this.noir.showTitleCard('You\'ve been here before. Dying. Dying. Dying.', 3);
      this.postFX.triggerGlitch(0.5, 1);
    }
  }

  private updateHUD(): void {
    const ammo = this.revolver.getAmmo();
    const reloading = this.revolver.getIsReloading();
    const state = this.player.controller.state;
    const speed = this.player.moveSpeed.toFixed(1);
    const health = Math.ceil(this.player.health);
    const healthBar = '█'.repeat(Math.ceil(health / 10)) + '░'.repeat(10 - Math.ceil(health / 10));
    const memoryProgress = this.memoryTrail.getProgress();
    const droneCount = this.droneManager.aliveCount;
    const aiming = this.player.isAimingNow ? 'AIMING' : 'HIP';

    // Health color
    const healthColor = health > 60 ? '#0ff' : health > 30 ? '#fa0' : '#f44';

    // Next fragment direction hint
    const nextFragment = this.memoryTrail.getNextFragment();
    let fragmentHint = '';
    if (nextFragment) {
      const toFragment = nextFragment.getWorldPosition().clone().sub(this.player.position);
      const dist = toFragment.length();
      toFragment.y = 0;
      toFragment.normalize();
      const playerForward = new THREE.Vector3(
        Math.sin(this.player.facing),
        0,
        Math.cos(this.player.facing),
      );
      const dot = toFragment.dot(playerForward);
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      let direction = '';
      if (angle < 0.5) direction = '↑';
      else if (angle > Math.PI - 0.5) direction = '↓';
      else {
        const cross = toFragment.x * playerForward.z - toFragment.z * playerForward.x;
        direction = cross > 0 ? '←' : '→';
      }
      fragmentHint = `<div style="color:#0ff">MEMORY ${direction} ${dist.toFixed(0)}m</div>`;
    }

    this.hudElement.innerHTML = `
      <div>AGENT // v0.2</div>
      <div style="color:${healthColor}">HP: ${healthBar} ${health}</div>
      <div>STATE: ${state.toUpperCase()} | ${aiming} | SPD: ${speed}</div>
      <div>AMMO: ${reloading ? 'RELOADING...' : '●'.repeat(ammo) + '○'.repeat(6 - ammo)}</div>
      <div>MEMORIES: ${memoryProgress.collected}/${memoryProgress.total}</div>
      ${droneCount > 0 ? `<div style="color:#f44">HOSTILES: ${droneCount}</div>` : ''}
      ${fragmentHint}
      <div style="opacity:0.5;margin-top:4px">WASD move | SHIFT run | SPACE jump x2 | Q/RMB aim toggle | LMB fire | R reload | F3 debug</div>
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

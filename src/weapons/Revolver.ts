import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
  life: number;
  maxLife: number;
}

/**
 * Sci-fi revolver with procedural recoil, muzzle flash,
 * tracer rounds, and impact sparks.
 * All geometry is procedurally generated.
 */
export class Revolver {
  public group: THREE.Group;
  private barrel!: THREE.Mesh;
  private cylinder!: THREE.Mesh;
  private muzzleFlash!: THREE.PointLight;
  private muzzleSprite!: THREE.Sprite;
  private recoil = 0;
  private recoilVelocity = 0;
  private fireCooldown = 0;
  private fireRate = 0.25; // seconds between shots
  private ammo = 6;
  private maxAmmo = 6;
  private reloadTimer = 0;
  private isReloading = false;

  private tracers: { mesh: THREE.Mesh; life: number }[] = [];
  private sparks: Particle[] = [];
  private scene: THREE.Scene;

  // Raycast targets
  private hitTargets: THREE.Object3D[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.buildModel();
    this.buildMuzzleFlash();
  }

  private buildModel(): void {
    const gunmetal = new THREE.MeshStandardMaterial({
      color: 0x2a2a3e,
      roughness: 0.3,
      metalness: 0.9,
    });
    const gripMat = new THREE.MeshStandardMaterial({
      color: 0x1a0f0a,
      roughness: 0.9,
      metalness: 0.1,
    });
    const energyMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });

    // Barrel - elongated sci-fi shape
    const barrelGeo = new THREE.CylinderGeometry(0.025, 0.03, 0.25, 8);
    barrelGeo.rotateX(Math.PI / 2);
    barrelGeo.translate(0, 0.02, 0.15);
    this.barrel = new THREE.Mesh(barrelGeo, gunmetal);
    this.barrel.castShadow = true;
    this.group.add(this.barrel);

    // Barrel energy coil
    const coilGeo = new THREE.TorusGeometry(0.035, 0.008, 6, 12);
    for (let i = 0; i < 3; i++) {
      const coil = new THREE.Mesh(coilGeo, energyMat);
      coil.position.set(0, 0.02, 0.08 + i * 0.06);
      this.group.add(coil);
    }

    // Cylinder
    const cylGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.08, 8);
    cylGeo.rotateZ(Math.PI / 2);
    this.cylinder = new THREE.Mesh(cylGeo, gunmetal);
    this.cylinder.position.set(0, 0.01, 0.02);
    this.cylinder.castShadow = true;
    this.group.add(this.cylinder);

    // Chamber glow
    const chamberGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.085, 6);
    chamberGeo.rotateZ(Math.PI / 2);
    const chamber = new THREE.Mesh(chamberGeo, energyMat);
    chamber.position.copy(this.cylinder.position);
    this.group.add(chamber);

    // Frame
    const frameGeo = new THREE.BoxGeometry(0.04, 0.06, 0.12);
    const frame = new THREE.Mesh(frameGeo, gunmetal);
    frame.position.set(0, -0.01, 0.02);
    this.group.add(frame);

    // Grip - angled backward
    const gripGeo = new THREE.BoxGeometry(0.035, 0.12, 0.05);
    const grip = new THREE.Mesh(gripGeo, gripMat);
    grip.position.set(0, -0.08, -0.03);
    grip.rotation.x = -0.3;
    grip.castShadow = true;
    this.group.add(grip);

    // Trigger guard
    const guardGeo = new THREE.TorusGeometry(0.025, 0.005, 4, 8, Math.PI);
    const guard = new THREE.Mesh(guardGeo, gunmetal);
    guard.position.set(0, -0.04, 0.03);
    guard.rotation.y = Math.PI / 2;
    this.group.add(guard);

    // Hammer
    const hammerGeo = new THREE.BoxGeometry(0.015, 0.03, 0.02);
    const hammer = new THREE.Mesh(hammerGeo, gunmetal);
    hammer.position.set(0, 0.04, -0.04);
    hammer.rotation.x = 0.3;
    this.group.add(hammer);

    // Sci-fi antenna/sight
    const sightGeo = new THREE.BoxGeometry(0.005, 0.03, 0.01);
    const sight = new THREE.Mesh(sightGeo, energyMat);
    sight.position.set(0, 0.06, 0.2);
    this.group.add(sight);

    // Overall scale
    this.group.scale.set(1.2, 1.2, 1.2);
  }

  private buildMuzzleFlash(): void {
    this.muzzleFlash = new THREE.PointLight(0x00ffff, 0, 5);
    this.muzzleFlash.position.set(0, 0.02, 0.3);
    this.group.add(this.muzzleFlash);

    // Muzzle flash sprite
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.2, 'rgba(0,255,255,0.8)');
    grad.addColorStop(0.5, 'rgba(0,200,255,0.3)');
    grad.addColorStop(1, 'rgba(0,100,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);

    // Star shape for muzzle flash
    ctx.strokeStyle = 'rgba(200,255,255,0.9)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (i / 6) * Math.PI * 2;
      const x = 32 + Math.cos(angle) * 28;
      const y = 32 + Math.sin(angle) * 28;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      color: 0x00ffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.muzzleSprite = new THREE.Sprite(mat);
    this.muzzleSprite.scale.set(0.3, 0.3, 1);
    this.muzzleSprite.position.set(0, 0.02, 0.32);
    this.muzzleSprite.visible = false;
    this.group.add(this.muzzleSprite);
  }

  setHitTargets(targets: THREE.Object3D[]): void {
    this.hitTargets = targets;
  }

  /** Attempt to fire. Returns true if a shot was fired. */
  tryFire(): boolean {
    if (this.fireCooldown > 0 || this.isReloading) return false;
    if (this.ammo <= 0) {
      this.startReload();
      return false;
    }

    this.ammo--;
    this.fireCooldown = this.fireRate;
    this.recoilVelocity = 8;
    this.muzzleFlash.intensity = 5;
    this.muzzleSprite.visible = true;
    this.muzzleSprite.material.rotation = Math.random() * Math.PI;

    // Spin cylinder
    this.cylinder.rotation.x += Math.PI / 3;

    return true;
  }

  startReload(): void {
    if (this.isReloading || this.ammo === this.maxAmmo) return;
    this.isReloading = true;
    this.reloadTimer = 1.2;
  }

  update(dt: number): void {
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    // Reload
    if (this.isReloading) {
      this.reloadTimer -= dt;
      // Spin cylinder during reload
      this.cylinder.rotation.x += dt * 15;
      if (this.reloadTimer <= 0) {
        this.isReloading = false;
        this.ammo = this.maxAmmo;
      }
    }

    // Recoil spring
    this.recoilVelocity += -this.recoil * 200 * dt;
    this.recoilVelocity *= Math.pow(0.001, dt);
    this.recoil += this.recoilVelocity * dt;
    this.group.position.z = -this.recoil * 0.03;
    this.group.rotation.x = this.recoil * 0.15;

    // Muzzle flash decay
    this.muzzleFlash.intensity *= Math.pow(0.0001, dt);
    if (this.muzzleFlash.intensity < 0.1) {
      this.muzzleSprite.visible = false;
    }

    // Update tracers
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      const mat = t.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, t.life / 0.1);
      if (t.life <= 0) {
        this.scene.remove(t.mesh);
        t.mesh.geometry.dispose();
        (t.mesh.material as THREE.Material).dispose();
        this.tracers.splice(i, 1);
      }
    }

    // Update sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      s.velocity.y -= 15 * dt;
      s.mesh.position.add(s.velocity.clone().multiplyScalar(dt));
      const mat = s.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, s.life / s.maxLife);
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        s.mesh.geometry.dispose();
        (s.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
      }
    }
  }

  /** Fire a hitscan ray and spawn visuals. Returns hit info. */
  fireHitscan(origin: THREE.Vector3, direction: THREE.Vector3): {
    hit: boolean;
    point?: THREE.Vector3;
    normal?: THREE.Vector3;
  } {
    const raycaster = new THREE.Raycaster(origin, direction, 0.1, 100);
    const intersects = raycaster.intersectObjects(this.hitTargets, true);

    const endPoint = intersects.length > 0
      ? intersects[0].point
      : origin.clone().add(direction.clone().multiplyScalar(50));

    this.spawnTracer(origin, endPoint);

    if (intersects.length > 0) {
      const hit = intersects[0];
      this.spawnSparks(hit.point, hit.face?.normal ?? new THREE.Vector3(0, 1, 0));
      return {
        hit: true,
        point: hit.point,
        normal: hit.face?.normal,
      };
    }

    return { hit: false };
  }

  private spawnTracer(from: THREE.Vector3, to: THREE.Vector3): void {
    const dir = new THREE.Vector3().subVectors(to, from);
    const len = dir.length();
    const geo = new THREE.CylinderGeometry(0.005, 0.02, len, 4);
    geo.translate(0, len / 2, 0);
    geo.rotateX(Math.PI / 2);

    const mat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });

    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(from);
    mesh.lookAt(to);
    this.scene.add(mesh);
    this.tracers.push({ mesh, life: 0.1 });
  }

  private spawnSparks(point: THREE.Vector3, normal: THREE.Vector3): void {
    const worldNormal = normal.clone();
    for (let i = 0; i < 12; i++) {
      const geo = new THREE.BoxGeometry(0.01, 0.01, 0.04);
      const mat = new THREE.MeshBasicMaterial({
        color: Math.random() > 0.5 ? 0x00ffff : 0xffaa00,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(point);
      this.scene.add(mesh);

      const vel = worldNormal.clone().multiplyScalar(2 + Math.random() * 3);
      vel.x += (Math.random() - 0.5) * 4;
      vel.y += (Math.random() - 0.5) * 4 + 2;
      vel.z += (Math.random() - 0.5) * 4;

      this.sparks.push({
        mesh,
        velocity: vel,
        life: 0.3 + Math.random() * 0.3,
        maxLife: 0.6,
      });
    }

    // Impact flash
    const flashLight = new THREE.PointLight(0x00ffff, 3, 3);
    flashLight.position.copy(point);
    this.scene.add(flashLight);
    setTimeout(() => this.scene.remove(flashLight), 80);
  }

  getAmmo(): number {
    return this.ammo;
  }

  getIsReloading(): boolean {
    return this.isReloading;
  }
}

import * as THREE from 'three';

export type DroneState = 'idle' | 'alert' | 'attack' | 'stagger' | 'dying' | 'dead';

/**
 * Combat drone - a broken AI security construct.
 * Hovers, tracks the player, fires energy bolts.
 * Part of the city's immune response - it doesn't remember you either.
 */
export class CombatDrone {
  public group: THREE.Group;
  public state: DroneState = 'idle';
  public health = 30;
  public maxHealth = 30;
  public position: THREE.Vector3;

  private velocity = new THREE.Vector3();
  private hoverPhase: number;
  private body!: THREE.Mesh;
  private eye!: THREE.Mesh;
  private eyeLight!: THREE.PointLight;
  private rotors: THREE.Mesh[] = [];
  private gunBarrel!: THREE.Mesh;

  private attackCooldown = 0;
  private attackRate = 2.5; // seconds between shots (slower = fairer)
  private detectionRange = 18;
  private attackRange = 14;
  private preferredDistance = 8;

  private staggerTimer = 0;
  private deathTimer = 0;

  // Projectiles fired by this drone
  public projectiles: { mesh: THREE.Mesh; velocity: THREE.Vector3; life: number }[] = [];

  private scene: THREE.Scene;
  private losTargets: THREE.Object3D[] = [];
  private raycaster = new THREE.Raycaster();

  constructor(scene: THREE.Scene, position: THREE.Vector3, losTargets: THREE.Object3D[] = []) {
    this.scene = scene;
    this.position = position.clone();
    this.group = new THREE.Group();
    this.group.position.copy(position);
    this.hoverPhase = Math.random() * Math.PI * 2;
    this.losTargets = losTargets;

    this.buildModel();
    scene.add(this.group);
  }

  /** Check if there's a clear line of sight to the player (no buildings blocking) */
  private hasLineOfSight(playerPos: THREE.Vector3): boolean {
    if (this.losTargets.length === 0) return true;

    const origin = this.group.position.clone();
    origin.y -= 0.15;
    const target = playerPos.clone();
    target.y += 0.9; // Aim at player center

    const dir = new THREE.Vector3().subVectors(target, origin);
    const dist = dir.length();
    dir.normalize();

    this.raycaster.set(origin, dir);
    this.raycaster.far = dist - 0.5; // Stop just short of the player

    const hits = this.raycaster.intersectObjects(this.losTargets, false);
    return hits.length === 0;
  }

  private buildModel(): void {
    const darkMetal = new THREE.MeshStandardMaterial({
      color: 0x1a1a2e,
      roughness: 0.4,
      metalness: 0.8,
    });
    const redGlow = new THREE.MeshBasicMaterial({ color: 0xff2222 });

    // Main body - angular, menacing
    const bodyGeo = new THREE.OctahedronGeometry(0.4, 0);
    bodyGeo.scale(1, 0.6, 1);
    this.body = new THREE.Mesh(bodyGeo, darkMetal);
    this.body.castShadow = true;
    this.group.add(this.body);

    // Armor plates
    const plateGeo = new THREE.BoxGeometry(0.5, 0.1, 0.3);
    const topPlate = new THREE.Mesh(plateGeo, darkMetal);
    topPlate.position.y = 0.2;
    this.group.add(topPlate);

    // Eye - glowing red sensor
    const eyeGeo = new THREE.SphereGeometry(0.08, 8, 8);
    this.eye = new THREE.Mesh(eyeGeo, redGlow);
    this.eye.position.set(0, 0, 0.35);
    this.group.add(this.eye);

    this.eyeLight = new THREE.PointLight(0xff2222, 1, 5);
    this.eyeLight.position.copy(this.eye.position);
    this.group.add(this.eyeLight);

    // Rotor arms
    for (let i = 0; i < 4; i++) {
      const angle = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const armGeo = new THREE.CylinderGeometry(0.02, 0.03, 0.4, 4);
      armGeo.rotateZ(Math.PI / 2);
      armGeo.rotateY(angle);
      const arm = new THREE.Mesh(armGeo, darkMetal);
      arm.position.set(Math.cos(angle) * 0.3, 0.1, Math.sin(angle) * 0.3);
      this.group.add(arm);

      // Rotor disc
      const rotorGeo = new THREE.CylinderGeometry(0.15, 0.15, 0.02, 8);
      const rotorMat = new THREE.MeshStandardMaterial({
        color: 0x222233,
        transparent: true,
        opacity: 0.6,
      });
      const rotor = new THREE.Mesh(rotorGeo, rotorMat);
      rotor.position.set(Math.cos(angle) * 0.5, 0.15, Math.sin(angle) * 0.5);
      this.rotors.push(rotor);
      this.group.add(rotor);
    }

    // Gun barrel (underslung)
    const barrelGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.3, 6);
    barrelGeo.rotateX(Math.PI / 2);
    this.gunBarrel = new THREE.Mesh(barrelGeo, darkMetal);
    this.gunBarrel.position.set(0, -0.15, 0.2);
    this.group.add(this.gunBarrel);

    // Antenna
    const antennaGeo = new THREE.CylinderGeometry(0.005, 0.01, 0.3, 4);
    const antenna = new THREE.Mesh(antennaGeo, darkMetal);
    antenna.position.set(0.1, 0.35, -0.1);
    antenna.rotation.z = 0.2;
    this.group.add(antenna);

    const tipGeo = new THREE.SphereGeometry(0.02, 4, 4);
    const tip = new THREE.Mesh(tipGeo, redGlow);
    tip.position.y = 0.15;
    antenna.add(tip);
  }

  update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVelocity: THREE.Vector3,
    onShoot: (origin: THREE.Vector3, target: THREE.Vector3) => void,
  ): void {
    // Spin rotors
    for (const rotor of this.rotors) {
      rotor.rotation.y += dt * 30;
    }

    if (this.state === 'dead') return;

    if (this.state === 'dying') {
      this.deathTimer -= dt;
      this.group.rotation.z += dt * 5;
      this.group.position.y -= dt * 3;
      this.eyeLight.intensity = Math.max(0, this.deathTimer * 5);
      if (this.deathTimer <= 0) {
        this.state = 'dead';
        this.group.visible = false;
      }
      return;
    }

    if (this.state === 'stagger') {
      this.staggerTimer -= dt;
      this.group.position.x += (Math.random() - 0.5) * dt * 5;
      this.eyeLight.intensity = Math.random() * 3;
      if (this.staggerTimer <= 0) {
        this.state = 'attack';
      }
      return;
    }

    // Hover bob
    const hoverY = this.position.y + Math.sin(time * 3 + this.hoverPhase) * 0.15;

    const toPlayer = new THREE.Vector3().subVectors(playerPos, this.group.position);
    toPlayer.y = 0;
    const distToPlayer = toPlayer.length();
    toPlayer.normalize();

    // State machine
    if (this.state === 'idle') {
      this.eyeLight.intensity = 0.5 + 0.3 * Math.sin(time * 2);
      (this.eye.material as THREE.MeshBasicMaterial).color.setHex(0xff2222);

      if (distToPlayer < this.detectionRange) {
        this.state = 'alert';
      }

      // Slow patrol drift
      this.group.position.x += Math.sin(time * 0.5 + this.hoverPhase) * dt * 0.5;
      this.group.position.y = hoverY;
    } else if (this.state === 'alert') {
      // Turn to face player, eye brightens
      this.eyeLight.intensity = 3;
      (this.eye.material as THREE.MeshBasicMaterial).color.setHex(0xff0000);
      this.group.lookAt(playerPos.x, this.group.position.y, playerPos.z);

      // Brief alert pause, then attack
      this.attackCooldown -= dt;
      if (this.attackCooldown <= 0) {
        this.state = 'attack';
        this.attackCooldown = this.attackRate;
      }
    } else if (this.state === 'attack') {
      this.eyeLight.intensity = 2 + Math.sin(time * 10) * 1;
      this.group.lookAt(playerPos.x, this.group.position.y, playerPos.z);

      // Check line of sight - if broken, go back to alert
      const hasLOS = this.hasLineOfSight(playerPos);
      if (!hasLOS) {
        this.state = 'alert';
        this.attackCooldown = 1; // Wait before re-engaging
        return;
      }

      // Maintain preferred distance - strafe
      const desiredPos = playerPos.clone().add(
        toPlayer.clone().multiplyScalar(-this.preferredDistance)
      );
      desiredPos.y = this.position.y;

      const moveDir = new THREE.Vector3().subVectors(desiredPos, this.group.position);
      moveDir.y = 0;
      if (moveDir.length() > 0.5) {
        moveDir.normalize();
        this.group.position.add(moveDir.multiplyScalar(dt * 3));
      }

      // Strafe side to side
      const strafe = new THREE.Vector3(-toPlayer.z, 0, toPlayer.x);
      this.group.position.add(strafe.multiplyScalar(Math.sin(time * 2 + this.hoverPhase) * dt * 2));

      this.group.position.y = hoverY;

      // Shoot (only with line of sight)
      this.attackCooldown -= dt;
      if (this.attackCooldown <= 0 && distToPlayer < this.attackRange) {
        this.attackCooldown = this.attackRate;
        const muzzlePos = this.group.position.clone();
        muzzlePos.y -= 0.15;
        // Lead the target slightly
        const targetPos = playerPos.clone().add(playerVelocity.clone().multiplyScalar(0.3));
        targetPos.y += 1;
        onShoot(muzzlePos, targetPos);
      }

      // De-aggro if player runs far enough
      if (distToPlayer > this.detectionRange * 1.5) {
        this.state = 'idle';
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      p.mesh.position.add(p.velocity.clone().multiplyScalar(dt));

      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }

  /** Fire an energy bolt toward a target position */
  fireAt(target: THREE.Vector3): void {
    const origin = this.group.position.clone();
    origin.y -= 0.15;

    const dir = new THREE.Vector3().subVectors(target, origin).normalize();

    const geo = new THREE.SphereGeometry(0.08, 6, 6);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff3333,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.copy(origin);

    // Glow sprite
    const glowGeo = new THREE.SphereGeometry(0.15, 6, 6);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xff0000,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    mesh.add(glow);

    this.scene.add(mesh);

    this.projectiles.push({
      mesh,
      velocity: dir.multiplyScalar(25),
      life: 2,
    });
  }

  /** Take damage. Returns true if killed. */
  takeDamage(amount: number): boolean {
    if (this.state === 'dead' || this.state === 'dying') return false;

    this.health -= amount;

    // Flash white
    (this.body.material as THREE.MeshStandardMaterial).emissive.setHex(0xffffff);
    (this.body.material as THREE.MeshStandardMaterial).emissiveIntensity = 1;
    setTimeout(() => {
      (this.body.material as THREE.MeshStandardMaterial).emissiveIntensity = 0;
    }, 80);

    if (this.health <= 0) {
      this.state = 'dying';
      this.deathTimer = 1.5;
      return true;
    }

    // Stagger on hit
    if (this.state !== 'stagger') {
      this.state = 'stagger';
      this.staggerTimer = 0.3;
    }

    return false;
  }

  /** Check if any projectile hits the player */
  checkProjectileHits(playerPos: THREE.Vector3, playerRadius = 0.5): boolean {
    const playerCenter = playerPos.clone();
    playerCenter.y += 0.9;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      if (p.mesh.position.distanceTo(playerCenter) < playerRadius) {
        // Hit! Remove projectile
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        (p.mesh.material as THREE.Material).dispose();
        this.projectiles.splice(i, 1);
        return true;
      }
    }
    return false;
  }

  /** Get meshes for raycasting (player shooting the drone) */
  getHitMeshes(): THREE.Object3D[] {
    return [this.body, this.eye, ...this.rotors];
  }

  get isAlive(): boolean {
    return this.state !== 'dead' && this.state !== 'dying';
  }

  get isDying(): boolean {
    return this.state === 'dying';
  }

  dispose(): void {
    this.scene.remove(this.group);
    for (const p of this.projectiles) {
      this.scene.remove(p.mesh);
    }
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}

/**
 * Manages drone spawns and encounters throughout the level.
 */
export class DroneManager {
  public drones: CombatDrone[] = [];
  private scene: THREE.Scene;
  private losTargets: THREE.Object3D[] = [];
  private spawnTriggers: { position: THREE.Vector3; triggered: boolean; dronePositions: THREE.Vector3[] }[] = [];

  constructor(scene: THREE.Scene, losTargets: THREE.Object3D[] = []) {
    this.scene = scene;
    this.losTargets = losTargets;
    this.setupEncounters();
  }

  private setupEncounters(): void {
    // Ambush positions triggered by player proximity
    this.spawnTriggers = [
      {
        position: new THREE.Vector3(6, 0, -3), // Near fire escape
        triggered: false,
        dronePositions: [
          new THREE.Vector3(10, 4, 0),
        ],
      },
      {
        position: new THREE.Vector3(0, 0, 2), // Street level
        triggered: false,
        dronePositions: [
          new THREE.Vector3(-5, 3, 5),
          new THREE.Vector3(5, 4, 5),
        ],
      },
      {
        position: new THREE.Vector3(-6, 0, -5), // Near hotel
        triggered: false,
        dronePositions: [
          new THREE.Vector3(-10, 4, -2),
          new THREE.Vector3(-2, 5, -8),
        ],
      },
    ];
  }

  update(
    dt: number,
    time: number,
    playerPos: THREE.Vector3,
    playerVelocity: THREE.Vector3,
    onDroneShoot: (origin: THREE.Vector3, target: THREE.Vector3) => void,
  ): { newSpawns: boolean; nearestDroneDist: number } {
    let newSpawns = false;
    let nearestDist = Infinity;

    // Check spawn triggers
    for (const trigger of this.spawnTriggers) {
      if (trigger.triggered) continue;
      const dist = playerPos.distanceTo(trigger.position);
      if (dist < 8) {
        trigger.triggered = true;
        newSpawns = true;
        for (const pos of trigger.dronePositions) {
          this.drones.push(new CombatDrone(this.scene, pos, this.losTargets));
        }
      }
    }

    // Update drones
    for (const drone of this.drones) {
      drone.update(dt, time, playerPos, playerVelocity, (origin, target) => {
        drone.fireAt(target);
        onDroneShoot(origin, target);
      });

      if (drone.isAlive) {
        const dist = drone.position.distanceTo(playerPos);
        if (dist < nearestDist) nearestDist = dist;
      }
    }

    return { newSpawns, nearestDroneDist: nearestDist };
  }

  /** Check player projectiles against drones. Returns hit drone if any. */
  checkPlayerShot(raycaster: THREE.Raycaster): CombatDrone | null {
    for (const drone of this.drones) {
      if (!drone.isAlive) continue;
      const hits = raycaster.intersectObjects(drone.getHitMeshes(), false);
      if (hits.length > 0) {
        return drone;
      }
    }
    return null;
  }

  /** Check drone projectiles against player */
  checkDroneHitsPlayer(playerPos: THREE.Vector3): boolean {
    for (const drone of this.drones) {
      if (drone.checkProjectileHits(playerPos)) {
        return true;
      }
    }
    return false;
  }

  get aliveCount(): number {
    return this.drones.filter(d => d.isAlive).length;
  }

  getAllHitMeshes(): THREE.Object3D[] {
    const meshes: THREE.Object3D[] = [];
    for (const drone of this.drones) {
      if (drone.isAlive) {
        meshes.push(...drone.getHitMeshes());
      }
    }
    return meshes;
  }

  /** Find which drone owns a given mesh (for damage attribution) */
  findDroneByMesh(mesh: THREE.Object3D): CombatDrone | null {
    for (const drone of this.drones) {
      if (drone.getHitMeshes().includes(mesh)) {
        return drone;
      }
    }
    return null;
  }
}

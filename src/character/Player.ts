import * as THREE from 'three';
import { Input } from '../core/Input';
import { CharacterController } from './CharacterController';
import { ProceduralRig } from './ProceduralRig';

/**
 * The Player - ties together the character controller (physics)
 * and the procedural rig (visuals).
 */
export class Player {
  public controller: CharacterController;
  public rig: ProceduralRig;
  public group: THREE.Group;

  private aimTarget = new THREE.Vector3();
  private isAiming = false;

  // Health
  public health = 100;
  public maxHealth = 100;
  private damageCooldown = 0;
  private hitFlashTimer = 0;
  public spawnProtectionTimer = 0;

  constructor(private input: Input) {
    this.controller = new CharacterController(input);
    this.rig = new ProceduralRig();
    this.group = new THREE.Group();
    this.group.add(this.rig.group);
  }

  addCollider(box: THREE.Box3): void {
    this.controller.addCollider(box);
  }

  update(dt: number, cameraYaw: number): void {
    // Update physics
    this.controller.update(dt, cameraYaw);

    // Sync rig group position/rotation
    this.group.position.copy(this.controller.position);
    this.group.rotation.y = this.controller.facing;

    // Toggle aim: RMB click OR Q key (trackpad-friendly)
    if (this.input.wasMousePressed(2) || this.input.wasPressed('KeyQ')) {
      this.isAiming = !this.isAiming;
    }

    // Damage cooldown
    this.damageCooldown = Math.max(0, this.damageCooldown - dt);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);

    // Update rig visuals
    const state = this.controller.getState();
    this.rig.group.position.set(0, 0, 0);
    this.rig.update(dt, state.moveSpeed, state.grounded, state.velocity);

    // Aim pose
    if (this.isAiming) {
      // Aim forward from right shoulder
      const forward = new THREE.Vector3(
        Math.sin(this.controller.facing),
        0,
        Math.cos(this.controller.facing),
      );
      this.aimTarget.copy(this.group.position);
      this.aimTarget.y += 1.3;
      this.aimTarget.add(forward.multiplyScalar(2));
      this.rig.aimRightArm(this.aimTarget);
    } else {
      this.rig.releaseRightArm();
    }
  }

  /** Take damage. Returns true if damage was applied (not on cooldown). */
  takeDamage(amount: number): boolean {
    if (this.damageCooldown > 0 || this.health <= 0 || this.spawnProtectionTimer > 0) return false;
    this.health = Math.max(0, this.health - amount);
    this.damageCooldown = 0.5; // Brief invulnerability
    this.hitFlashTimer = 0.3;
    return true;
  }

  get isDead(): boolean {
    return this.health <= 0;
  }

  get isHitFlashing(): boolean {
    return this.hitFlashTimer > 0;
  }

  get position(): THREE.Vector3 {
    return this.controller.position;
  }

  get facing(): number {
    return this.controller.facing;
  }

  get moveSpeed(): number {
    return Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
  }

  get grounded(): boolean {
    return this.controller.grounded;
  }

  get velocity(): THREE.Vector3 {
    return this.controller.velocity;
  }

  get isAimingNow(): boolean {
    return this.isAiming;
  }

  getRightHandPosition(): THREE.Vector3 {
    return this.rig.getRightHandWorldPosition();
  }

  getMuzzlePosition(): THREE.Vector3 {
    const hand = this.rig.getRightHandWorldPosition();
    const forward = new THREE.Vector3(
      Math.sin(this.controller.facing),
      0,
      Math.cos(this.controller.facing),
    );
    return hand.add(forward.multiplyScalar(0.3));
  }

  getAimDirection(): THREE.Vector3 {
    return new THREE.Vector3(
      Math.sin(this.controller.facing),
      0,
      Math.cos(this.controller.facing),
    ).normalize();
  }
}

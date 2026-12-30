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

    // Aiming (right mouse button)
    this.isAiming = this.input.isMouseDown(2);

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

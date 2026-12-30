import * as THREE from 'three';
import { Input } from '../core/Input';

export interface ControllerState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  grounded: boolean;
  facing: number; // yaw radians
  moveSpeed: number;
  state: 'idle' | 'walk' | 'run' | 'jump' | 'fall' | 'doubleJump';
}

/**
 * Character controller with walk, run, jump, double-jump,
 * coyote time, and jump buffering.
 */
export class CharacterController {
  public position = new THREE.Vector3(0, 2, 0);
  public velocity = new THREE.Vector3();
  public grounded = false;
  public facing = 0;
  public state: ControllerState['state'] = 'idle';

  // Tunables
  public walkSpeed = 3.5;
  public runSpeed = 7.0;
  public acceleration = 30;
  public airAcceleration = 10;
  public deceleration = 25;
  public jumpVelocity = 8.5;
  public doubleJumpVelocity = 7.5;
  public gravity = -22;
  public coyoteTime = 0.12;
  public jumpBufferTime = 0.15;
  public maxFallSpeed = -30;
  public playerHeight = 1.8;
  public playerRadius = 0.3;

  private coyoteTimer = 0;
  private jumpBufferTimer = 0;
  private jumpsRemaining = 2;
  private wasJumpPressed = false;

  // Collision world - list of AABB colliders
  private colliders: THREE.Box3[] = [];

  constructor(private input: Input) {}

  addCollider(box: THREE.Box3): void {
    this.colliders.push(box);
  }

  clearColliders(): void {
    this.colliders = [];
  }

  update(dt: number, cameraYaw: number): void {
    const move = this.input.moveAxis;
    const running = this.input.isDown('ShiftLeft') || this.input.isDown('ShiftRight');
    const jumpPressed = this.input.isDown('Space');

    // Jump buffering
    if (jumpPressed && !this.wasJumpPressed) {
      this.jumpBufferTimer = this.jumpBufferTime;
    }
    this.wasJumpPressed = jumpPressed;
    this.jumpBufferTimer = Math.max(0, this.jumpBufferTimer - dt);

    // Coyote time
    if (this.grounded) {
      this.coyoteTimer = this.coyoteTime;
      this.jumpsRemaining = 2;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // Movement direction relative to camera
    const forward = new THREE.Vector3(-Math.sin(cameraYaw), 0, -Math.cos(cameraYaw));
    const right = new THREE.Vector3(Math.cos(cameraYaw), 0, -Math.sin(cameraYaw));
    const wishDir = new THREE.Vector3()
      .add(forward.multiplyScalar(move.y))
      .add(right.multiplyScalar(move.x));

    if (wishDir.lengthSq() > 0) {
      wishDir.normalize();
      // Face movement direction
      const targetFacing = Math.atan2(wishDir.x, wishDir.z);
      this.facing = this.lerpAngle(this.facing, targetFacing, dt * 12);
    }

    // Horizontal acceleration
    const maxSpeed = running ? this.runSpeed : this.walkSpeed;
    const accel = this.grounded ? this.acceleration : this.airAcceleration;
    const targetVel = wishDir.multiplyScalar(maxSpeed);

    const horizVel = new THREE.Vector3(this.velocity.x, 0, this.velocity.z);
    const speedDiff = targetVel.clone().sub(horizVel);

    if (wishDir.lengthSq() > 0) {
      const accelAmount = Math.min(accel * dt, speedDiff.length());
      horizVel.add(speedDiff.normalize().multiplyScalar(accelAmount));
    } else if (this.grounded) {
      // Ground friction
      const decelAmount = Math.min(this.deceleration * dt, horizVel.length());
      if (horizVel.lengthSq() > 0) {
        horizVel.sub(horizVel.clone().normalize().multiplyScalar(decelAmount));
      }
    }

    // Clamp horizontal speed
    const horizSpeed = horizVel.length();
    if (horizSpeed > maxSpeed) {
      horizVel.multiplyScalar(maxSpeed / horizSpeed);
    }

    this.velocity.x = horizVel.x;
    this.velocity.z = horizVel.z;

    // Jumping
    if (this.jumpBufferTimer > 0) {
      if (this.grounded || this.coyoteTimer > 0) {
        this.velocity.y = this.jumpVelocity;
        this.grounded = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this.jumpsRemaining = 1;
        this.state = 'jump';
      } else if (this.jumpsRemaining > 0) {
        // Double jump
        this.velocity.y = this.doubleJumpVelocity;
        this.jumpsRemaining--;
        this.jumpBufferTimer = 0;
        this.state = 'doubleJump';
      }
    }

    // Variable jump height - release early for shorter jump
    if (!jumpPressed && this.velocity.y > 0) {
      this.velocity.y += this.gravity * 1.5 * dt;
    }

    // Gravity
    this.velocity.y += this.gravity * dt;
    this.velocity.y = Math.max(this.velocity.y, this.maxFallSpeed);

    // Integrate position with collision
    this.integrate(dt);

    // Update state
    this.updateState(horizVel.length(), running);
  }

  private integrate(dt: number): void {
    // Move axis by axis for collision resolution
    const steps = Math.ceil(Math.max(
      Math.abs(this.velocity.x * dt),
      Math.abs(this.velocity.y * dt),
      Math.abs(this.velocity.z * dt),
    ) / 0.1) || 1;
    const subDt = dt / steps;

    for (let s = 0; s < steps; s++) {
      // Y axis
      this.position.y += this.velocity.y * subDt;
      this.resolveCollisions('y');

      // X axis
      this.position.x += this.velocity.x * subDt;
      this.resolveCollisions('x');

      // Z axis
      this.position.z += this.velocity.z * subDt;
      this.resolveCollisions('z');
    }
  }

  private resolveCollisions(axis: 'x' | 'y' | 'z'): void {
    const playerBox = new THREE.Box3(
      new THREE.Vector3(
        this.position.x - this.playerRadius,
        this.position.y,
        this.position.z - this.playerRadius,
      ),
      new THREE.Vector3(
        this.position.x + this.playerRadius,
        this.position.y + this.playerHeight,
        this.position.z + this.playerRadius,
      ),
    );

    for (const box of this.colliders) {
      if (!playerBox.intersectsBox(box)) continue;

      if (axis === 'y') {
        if (this.velocity.y <= 0) {
          // Landing on top
          this.position.y = box.max.y;
          this.velocity.y = 0;
          this.grounded = true;
        } else {
          // Hit ceiling
          this.position.y = box.min.y - this.playerHeight;
          this.velocity.y = 0;
        }
      } else if (axis === 'x') {
        if (this.velocity.x > 0) {
          this.position.x = box.min.x - this.playerRadius;
        } else {
          this.position.x = box.max.x + this.playerRadius;
        }
        this.velocity.x = 0;
      } else {
        if (this.velocity.z > 0) {
          this.position.z = box.min.z - this.playerRadius;
        } else {
          this.position.z = box.max.z + this.playerRadius;
        }
        this.velocity.z = 0;
      }

      playerBox.set(
        new THREE.Vector3(
          this.position.x - this.playerRadius,
          this.position.y,
          this.position.z - this.playerRadius,
        ),
        new THREE.Vector3(
          this.position.x + this.playerRadius,
          this.position.y + this.playerHeight,
          this.position.z + this.playerRadius,
        ),
      );
    }

    // Ground plane at y=0
    if (this.position.y <= 0) {
      this.position.y = 0;
      this.velocity.y = 0;
      this.grounded = true;
    } else if (this.position.y > 0.01) {
      // Check if still grounded (small threshold)
      const wasGrounded = this.grounded;
      this.grounded = false;
      // Re-check ground
      if (this.position.y <= 0.05 && this.velocity.y <= 0) {
        this.grounded = wasGrounded;
      }
    }
  }

  private updateState(speed: number, running: boolean): void {
    if (!this.grounded) {
      if (this.state !== 'doubleJump') {
        this.state = this.velocity.y > 0 ? 'jump' : 'fall';
      }
      if (this.velocity.y <= 0 && this.state === 'jump') {
        this.state = 'fall';
      }
    } else {
      if (speed > 0.1) {
        this.state = running ? 'run' : 'walk';
      } else {
        this.state = 'idle';
      }
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = b - a;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * Math.min(t, 1);
  }

  getState(): ControllerState {
    return {
      position: this.position.clone(),
      velocity: this.velocity.clone(),
      grounded: this.grounded,
      facing: this.facing,
      moveSpeed: Math.hypot(this.velocity.x, this.velocity.z),
      state: this.state,
    };
  }
}

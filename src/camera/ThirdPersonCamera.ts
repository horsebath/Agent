import * as THREE from 'three';
import { Input } from '../core/Input';

/**
 * Third-person orbit camera with:
 * - Mouse look (pointer lock)
 * - Smooth follow with spring damping
 * - Collision avoidance (raycast from target to camera)
 * - Noir dramatic angle options
 * - Screen shake support
 */
export class ThirdPersonCamera {
  public camera: THREE.PerspectiveCamera;
  public yaw = 0;
  public pitch = 0.15;

  private distance = 4.5;
  private targetDistance = 4.5;
  private minDistance = 1.5;
  private maxDistance = 8;
  private height = 1.5;
  private sensitivity = 0.0025;

  private currentPos = new THREE.Vector3();
  private targetPos = new THREE.Vector3();
  private lookAtTarget = new THREE.Vector3();
  private smoothLookAt = new THREE.Vector3();

  private shakeIntensity = 0;
  private shakeTime = 0;

  private colliders: THREE.Box3[] = [];

  constructor(private input: Input, aspect: number) {
    this.camera = new THREE.PerspectiveCamera(55, aspect, 0.1, 200);
    this.currentPos.set(0, 3, 5);
  }

  addCollider(box: THREE.Box3): void {
    this.colliders.push(box);
  }

  clearColliders(): void {
    this.colliders = [];
  }

  setDistance(d: number): void {
    this.targetDistance = THREE.MathUtils.clamp(d, this.minDistance, this.maxDistance);
  }

  addShake(intensity: number): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  update(dt: number, targetPosition: THREE.Vector3, targetFacing: number): void {
    // Mouse look
    const mouse = this.input.consumeMouseDelta();
    if (this.input.isLocked) {
      this.yaw -= mouse.x * this.sensitivity;
      this.pitch -= mouse.y * this.sensitivity;
      this.pitch = THREE.MathUtils.clamp(this.pitch, -0.5, 1.2);
    }

    // Scroll to zoom
    const wheel = this.input.consumeWheel();
    if (wheel !== 0) {
      this.targetDistance = THREE.MathUtils.clamp(
        this.targetDistance + wheel * 0.005,
        this.minDistance,
        this.maxDistance,
      );
    }

    // Smooth distance
    this.distance = THREE.MathUtils.lerp(this.distance, this.targetDistance, dt * 5);

    // Desired look-at point (upper body)
    this.lookAtTarget.copy(targetPosition);
    this.lookAtTarget.y += this.height;

    // Smooth the look-at target
    this.smoothLookAt.lerp(this.lookAtTarget, dt * 10);

    // Calculate desired camera position (orbit around target)
    const offset = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(this.distance);

    this.targetPos.copy(this.smoothLookAt).add(offset);

    // Camera collision - raycast from look-at to desired position
    const direction = new THREE.Vector3().subVectors(this.targetPos, this.smoothLookAt);
    const maxDist = direction.length();
    direction.normalize();

    let closestDist = maxDist;
    const ray = new THREE.Ray(this.smoothLookAt, direction);

    for (const box of this.colliders) {
      const hit = ray.intersectBox(box, new THREE.Vector3());
      if (hit) {
        const dist = hit.distanceTo(this.smoothLookAt);
        if (dist < closestDist) {
          closestDist = dist;
        }
      }
    }

    if (closestDist < maxDist) {
      this.targetPos.copy(this.smoothLookAt).add(direction.multiplyScalar(Math.max(closestDist - 0.2, 0.5)));
    }

    // Smooth camera position
    this.currentPos.lerp(this.targetPos, dt * 8);

    // Screen shake
    let shakeOffset = new THREE.Vector3();
    if (this.shakeIntensity > 0.001) {
      this.shakeTime += dt * 40;
      shakeOffset.set(
        Math.sin(this.shakeTime * 1.3) * this.shakeIntensity * 0.1,
        Math.cos(this.shakeTime * 1.7) * this.shakeIntensity * 0.1,
        Math.sin(this.shakeTime * 0.9) * this.shakeIntensity * 0.05,
      );
      this.shakeIntensity *= Math.pow(0.01, dt);
    }

    this.camera.position.copy(this.currentPos).add(shakeOffset);
    this.camera.lookAt(this.smoothLookAt);
  }

  /** Snap camera to target instantly (on spawn/respawn) */
  snapTo(targetPosition: THREE.Vector3): void {
    this.smoothLookAt.copy(targetPosition);
    this.smoothLookAt.y += this.height;
    const offset = new THREE.Vector3(
      Math.sin(this.yaw) * Math.cos(this.pitch),
      Math.sin(this.pitch),
      Math.cos(this.yaw) * Math.cos(this.pitch),
    ).multiplyScalar(this.distance);
    this.currentPos.copy(this.smoothLookAt).add(offset);
    this.camera.position.copy(this.currentPos);
    this.camera.lookAt(this.smoothLookAt);
  }

  resize(aspect: number): void {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  /** Get the forward direction the camera is looking (for movement relative to camera) */
  getForward(): THREE.Vector3 {
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    forward.y = 0;
    return forward.normalize();
  }
}

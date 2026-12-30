import * as THREE from 'three';
import { solveTwoBoneIK } from './IK';
import { ClothSim } from './ClothSim';

interface Bone {
  mesh: THREE.Mesh;
  length: number;
}

/**
 * Fully procedural humanoid rig.
 * All geometry is generated from math - no external models.
 * Uses two-bone IK for legs and arms, FABRIK for spine.
 */
export class ProceduralRig {
  public group: THREE.Group;
  public torso: THREE.Group;
  public head: THREE.Group;

  private leftLeg!: { hip: THREE.Vector3; knee: THREE.Mesh; foot: THREE.Mesh; upperLen: number; lowerLen: number };
  private rightLeg!: { hip: THREE.Vector3; knee: THREE.Mesh; foot: THREE.Mesh; upperLen: number; lowerLen: number };
  private leftArm!: { shoulder: THREE.Vector3; elbow: THREE.Mesh; hand: THREE.Mesh; upperLen: number; lowerLen: number };
  private rightArm!: { shoulder: THREE.Vector3; elbow: THREE.Mesh; hand: THREE.Mesh; upperLen: number; lowerLen: number };

  private torsoMesh!: THREE.Mesh;
  private headMesh!: THREE.Mesh;
  private fedora!: THREE.Group;
  private coat!: ClothSim;

  private walkPhase = 0;
  private bodyMaterial: THREE.MeshStandardMaterial;
  private coatMaterial: THREE.MeshStandardMaterial;

  // IK targets (world space, set externally)
  public leftFootTarget = new THREE.Vector3();
  public rightFootTarget = new THREE.Vector3();
  public leftHandTarget = new THREE.Vector3();
  public rightHandTarget = new THREE.Vector3();
  public headLookTarget = new THREE.Vector3();

  public hipHeight = 0.95;
  public torsoLean = 0;

  constructor() {
    this.group = new THREE.Group();
    this.torso = new THREE.Group();
    this.head = new THREE.Group();

    // Noir palette: dark charcoal suit, slightly lighter shirt
    this.bodyMaterial = new THREE.MeshStandardMaterial({
      color: 0x1a1a2e,
      roughness: 0.7,
      metalness: 0.3,
    });

    this.coatMaterial = new THREE.MeshStandardMaterial({
      color: 0x0d0d1a,
      roughness: 0.9,
      metalness: 0.1,
      side: THREE.DoubleSide,
    });

    this.buildTorso();
    this.buildHead();
    this.buildLimbs();
    this.buildFedora();
    this.buildCoat();

    this.group.add(this.torso);
    this.torso.add(this.head);
  }

  private buildTorso(): void {
    // Tapered box for torso - broad shoulders, narrow waist
    const geo = new THREE.CylinderGeometry(0.22, 0.16, 0.55, 8, 1);
    geo.translate(0, 0.275, 0);
    this.torsoMesh = new THREE.Mesh(geo, this.bodyMaterial);
    this.torsoMesh.castShadow = true;
    this.torsoMesh.position.y = 0;
    this.torso.add(this.torsoMesh);

    // Shoulder pads (40s detective silhouette)
    const shoulderGeo = new THREE.BoxGeometry(0.5, 0.08, 0.2);
    const shoulders = new THREE.Mesh(shoulderGeo, this.bodyMaterial);
    shoulders.position.y = 0.52;
    shoulders.castShadow = true;
    this.torso.add(shoulders);

    // Shirt / tie hint
    const shirtGeo = new THREE.BoxGeometry(0.12, 0.3, 0.02);
    const shirtMat = new THREE.MeshStandardMaterial({ color: 0x8888aa, roughness: 0.8 });
    const shirt = new THREE.Mesh(shirtGeo, shirtMat);
    shirt.position.set(0, 0.35, 0.17);
    this.torso.add(shirt);

    const tieGeo = new THREE.BoxGeometry(0.04, 0.2, 0.03);
    const tieMat = new THREE.MeshStandardMaterial({ color: 0xaa1111, roughness: 0.6 });
    const tie = new THREE.Mesh(tieGeo, tieMat);
    tie.position.set(0, 0.32, 0.19);
    tie.rotation.z = 0.05;
    this.torso.add(tie);
  }

  private buildHead(): void {
    this.head.position.y = 0.62;

    // Head - slightly elongated for noir stylization
    const headGeo = new THREE.SphereGeometry(0.12, 12, 8);
    headGeo.scale(0.9, 1.1, 0.95);
    this.headMesh = new THREE.Mesh(headGeo, this.bodyMaterial);
    this.headMesh.castShadow = true;
    this.head.add(this.headMesh);

    // Jaw - hard boiled square jaw
    const jawGeo = new THREE.BoxGeometry(0.14, 0.08, 0.12);
    const jaw = new THREE.Mesh(jawGeo, this.bodyMaterial);
    jaw.position.set(0, -0.08, 0.03);
    this.head.add(jaw);

    // Glowing eyes - AI agent signature
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x00ffff });
    const eyeGeo = new THREE.SphereGeometry(0.015, 6, 6);
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(-0.04, 0.02, 0.1);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.04, 0.02, 0.1);
    this.head.add(leftEye, rightEye);

    // Eye glow sprites
    const glowCanvas = document.createElement('canvas');
    glowCanvas.width = 32;
    glowCanvas.height = 32;
    const ctx = glowCanvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    grad.addColorStop(0, 'rgba(0,255,255,1)');
    grad.addColorStop(1, 'rgba(0,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 32, 32);
    const glowTex = new THREE.CanvasTexture(glowCanvas);
    const glowMat = new THREE.SpriteMaterial({
      map: glowTex,
      color: 0x00ffff,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const leftGlow = new THREE.Sprite(glowMat);
    leftGlow.scale.set(0.08, 0.08, 1);
    leftGlow.position.copy(leftEye.position);
    const rightGlow = new THREE.Sprite(glowMat);
    rightGlow.scale.set(0.08, 0.08, 1);
    rightGlow.position.copy(rightEye.position);
    this.head.add(leftGlow, rightGlow);
  }

  private buildFedora(): void {
    this.fedora = new THREE.Group();
    const hatMat = new THREE.MeshStandardMaterial({ color: 0x0a0a12, roughness: 0.95 });

    // Brim
    const brimGeo = new THREE.CylinderGeometry(0.2, 0.22, 0.015, 16);
    const brim = new THREE.Mesh(brimGeo, hatMat);
    brim.position.y = 0.1;
    brim.castShadow = true;
    this.fedora.add(brim);

    // Crown
    const crownGeo = new THREE.CylinderGeometry(0.1, 0.13, 0.12, 12);
    const crown = new THREE.Mesh(crownGeo, hatMat);
    crown.position.y = 0.17;
    crown.castShadow = true;
    this.fedora.add(crown);

    // Hat band
    const bandGeo = new THREE.CylinderGeometry(0.131, 0.131, 0.03, 12);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0x1a1a2e, roughness: 0.5 });
    const band = new THREE.Mesh(bandGeo, bandMat);
    band.position.y = 0.13;
    this.fedora.add(band);

    // Tilt the fedora - classic detective angle
    this.fedora.rotation.z = -0.08;
    this.fedora.rotation.x = 0.05;
    this.head.add(this.fedora);
  }

  private buildLimbs(): void {
    const limbGeo = new THREE.CylinderGeometry(0.04, 0.05, 1, 6);
    limbGeo.translate(0, 0.5, 0);

    const jointGeo = new THREE.SphereGeometry(0.05, 8, 6);
    const footGeo = new THREE.BoxGeometry(0.08, 0.05, 0.2);
    footGeo.translate(0, 0, 0.06);
    const handGeo = new THREE.BoxGeometry(0.06, 0.08, 0.04);

    // Legs
    const upperLen = 0.45;
    const lowerLen = 0.45;

    this.leftLeg = {
      hip: new THREE.Vector3(-0.1, 0, 0),
      knee: new THREE.Mesh(jointGeo, this.bodyMaterial),
      foot: new THREE.Mesh(footGeo, this.bodyMaterial),
      upperLen,
      lowerLen,
    };
    this.rightLeg = {
      hip: new THREE.Vector3(0.1, 0, 0),
      knee: new THREE.Mesh(jointGeo, this.bodyMaterial),
      foot: new THREE.Mesh(footGeo, this.bodyMaterial),
      upperLen,
      lowerLen,
    };

    // Arms
    const armUpperLen = 0.3;
    const armLowerLen = 0.3;

    this.leftArm = {
      shoulder: new THREE.Vector3(-0.25, 0.5, 0),
      elbow: new THREE.Mesh(jointGeo, this.bodyMaterial),
      hand: new THREE.Mesh(handGeo, this.bodyMaterial),
      upperLen: armUpperLen,
      lowerLen: armLowerLen,
    };
    this.rightArm = {
      shoulder: new THREE.Vector3(0.25, 0.5, 0),
      elbow: new THREE.Mesh(jointGeo, this.bodyMaterial),
      hand: new THREE.Mesh(handGeo, this.bodyMaterial),
      upperLen: armUpperLen,
      lowerLen: armLowerLen,
    };

    // Add limb meshes to torso
    for (const leg of [this.leftLeg, this.rightLeg]) {
      leg.knee.castShadow = true;
      leg.foot.castShadow = true;
      this.torso.add(leg.knee, leg.foot);
    }
    for (const arm of [this.leftArm, this.rightArm]) {
      arm.elbow.castShadow = true;
      arm.hand.castShadow = true;
      this.torso.add(arm.elbow, arm.hand);
    }

    // Upper/lower limb segment meshes (updated each frame)
    this.limbSegments = [];
    const segMat = this.bodyMaterial;
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Mesh(limbGeo, segMat);
      seg.castShadow = true;
      this.torso.add(seg);
      this.limbSegments.push(seg);
    }
  }

  private limbSegments: THREE.Mesh[] = [];

  private buildCoat(): void {
    this.coat = new ClothSim(0.5, 0.8, 6, 8, this.coatMaterial);
    const coatMesh = this.coat.getMesh();
    // Position coat at shoulder level, hanging down back
    coatMesh.position.set(0, 0.55, -0.12);
    this.torso.add(coatMesh);
  }

  /**
   * Update the rig pose. Call every frame.
   * @param dt delta time
   * @param moveSpeed current horizontal speed
   * @param grounded whether feet are on ground
   * @param velocity current velocity vector
   */
  update(dt: number, moveSpeed: number, grounded: boolean, velocity: THREE.Vector3): void {
    // Walk/run cycle
    const strideFreq = moveSpeed > 4 ? 12 : 8;
    this.walkPhase += dt * strideFreq * Math.min(moveSpeed / 4, 1.5);

    const swing = Math.sin(this.walkPhase);
    const swing2 = Math.sin(this.walkPhase + Math.PI);

    // Torso bob and lean
    const bob = grounded ? Math.abs(Math.sin(this.walkPhase * 2)) * 0.03 * Math.min(moveSpeed / 4, 1) : 0;
    this.torso.position.y = this.hipHeight + bob;
    this.torsoLean = THREE.MathUtils.lerp(this.torsoLean, moveSpeed * 0.02, dt * 5);
    this.torso.rotation.x = this.torsoLean;

    // --- LEG IK ---
    this.solveLeg(this.leftLeg, this.leftFootTarget, swing, grounded, moveSpeed, dt);
    this.solveLeg(this.rightLeg, this.rightFootTarget, swing2, grounded, moveSpeed, dt);

    // --- ARM IK ---
    this.solveArm(this.leftArm, this.leftHandTarget, swing2, moveSpeed, dt, false);
    this.solveArm(this.rightArm, this.rightHandTarget, swing, moveSpeed, dt, true);

    // --- HEAD LOOK ---
    if (this.headLookTarget.lengthSq() > 0) {
      const local = this.head.parent!.worldToLocal(this.headLookTarget.clone());
      const dx = local.x - this.head.position.x;
      const dy = local.y - this.head.position.y;
      const dz = local.z - this.head.position.z;
      const targetYaw = Math.atan2(dx, dz);
      const targetPitch = Math.atan2(dy, Math.hypot(dx, dz));
      this.head.rotation.y = THREE.MathUtils.lerp(this.head.rotation.y, targetYaw * 0.5, dt * 5);
      this.head.rotation.x = THREE.MathUtils.lerp(this.head.rotation.x, -targetPitch * 0.3, dt * 5);
    }

    // --- COAT PHYSICS ---
    const wind = new THREE.Vector3(
      -velocity.x * 0.3 + (Math.random() - 0.5) * 0.5,
      0.5 + Math.random() * 0.3,
      -velocity.z * 0.3 + (Math.random() - 0.5) * 0.5,
    );
    // Transform wind to local space of the coat
    this.coat.simulate(dt, wind, -9.81);
  }

  private solveLeg(
    leg: { hip: THREE.Vector3; knee: THREE.Mesh; foot: THREE.Mesh; upperLen: number; lowerLen: number },
    footTarget: THREE.Vector3,
    swing: number,
    grounded: boolean,
    moveSpeed: number,
    dt: number,
  ): void {
    const hipWorld = this.torso.localToWorld(leg.hip.clone());

    let target: THREE.Vector3;
    if (grounded && moveSpeed > 0.1) {
      // Procedural walk cycle foot placement
      const stepLength = 0.3 * Math.min(moveSpeed / 4, 1.5);
      const liftHeight = 0.15 * Math.min(moveSpeed / 4, 1.5);
      const phase = (swing + 1) * 0.5; // 0 to 1

      target = hipWorld.clone();
      target.y = 0.05; // Ground level relative to character origin
      target.z += (phase - 0.5) * stepLength * 2;
      // Lift foot during swing phase
      if (swing > 0) {
        target.y += Math.sin(phase * Math.PI) * liftHeight;
      }
    } else if (grounded) {
      // Idle stance
      target = hipWorld.clone();
      target.y = 0.05;
      target.x += leg.hip.x > 0 ? 0.05 : -0.05;
    } else {
      // Airborne - tuck legs
      target = hipWorld.clone();
      target.y -= 0.3;
      target.z += swing * 0.1;
    }

    // Blend with external IK target if set
    if (footTarget.lengthSq() > 0.001) {
      target.lerp(footTarget, 0.5);
    }

    // Pole vector points forward for knees
    const pole = new THREE.Vector3(0, 0, 1);
    const { mid, end } = solveTwoBoneIK(hipWorld, target, leg.upperLen, leg.lowerLen, pole);

    // Update meshes
    leg.knee.position.copy(this.torso.worldToLocal(mid.clone()));
    leg.foot.position.copy(this.torso.worldToLocal(end.clone()));

    // Orient foot
    leg.foot.lookAt(end.clone().add(new THREE.Vector3(0, 0, 0.1)));

    // Update limb segment meshes
    this.updateLimbSegment(0, hipWorld, mid);
    this.updateLimbSegment(1, mid, end);
  }

  private solveArm(
    arm: { shoulder: THREE.Vector3; elbow: THREE.Mesh; hand: THREE.Mesh; upperLen: number; lowerLen: number },
    handTarget: THREE.Vector3,
    swing: number,
    moveSpeed: number,
    dt: number,
    isRight: boolean,
  ): void {
    const shoulderWorld = this.torso.localToWorld(arm.shoulder.clone());

    let target: THREE.Vector3;
    if (handTarget.lengthSq() > 0.001) {
      // External target (e.g., aiming weapon)
      target = handTarget.clone();
    } else {
      // Procedural arm swing
      target = shoulderWorld.clone();
      target.y -= 0.5;
      target.z += swing * 0.15 * Math.min(moveSpeed / 4, 1);
      target.x += isRight ? 0.05 : -0.05;
    }

    // Pole vector points backward for elbows
    const pole = new THREE.Vector3(0, 0, -1);
    const { mid, end } = solveTwoBoneIK(shoulderWorld, target, arm.upperLen, arm.lowerLen, pole);

    arm.elbow.position.copy(this.torso.worldToLocal(mid.clone()));
    arm.hand.position.copy(this.torso.worldToLocal(end.clone()));

    const segOffset = isRight ? 4 : 6;
    this.updateLimbSegment(segOffset, shoulderWorld, mid);
    this.updateLimbSegment(segOffset + 1, mid, end);
  }

  private updateLimbSegment(index: number, from: THREE.Vector3, to: THREE.Vector3): void {
    const seg = this.limbSegments[index];
    if (!seg) return;
    const localFrom = this.torso.worldToLocal(from.clone());
    const localTo = this.torso.worldToLocal(to.clone());
    const mid = localFrom.clone().add(localTo).multiplyScalar(0.5);
    const dir = localTo.clone().sub(localFrom);
    const len = dir.length();

    seg.position.copy(localFrom);
    seg.scale.set(1, len, 1);
    seg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  }

  /** Get the right hand world position (for weapon attachment) */
  getRightHandWorldPosition(): THREE.Vector3 {
    return this.rightArm.hand.getWorldPosition(new THREE.Vector3());
  }

  /** Get the head world position */
  getHeadWorldPosition(): THREE.Vector3 {
    return this.head.getWorldPosition(new THREE.Vector3());
  }

  /** Aim the right arm at a world position (for shooting) */
  aimRightArm(target: THREE.Vector3): void {
    this.rightHandTarget.copy(target);
  }

  /** Release right arm IK target */
  releaseRightArm(): void {
    this.rightHandTarget.set(0, 0, 0);
  }

  /** Flash the eyes (glitch effect) */
  glitchEyes(intensity: number): void {
    const mat = this.headMesh.material as THREE.MeshStandardMaterial;
    mat.emissive = new THREE.Color(0x00ffff).multiplyScalar(intensity);
  }
}

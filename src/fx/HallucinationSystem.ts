import * as THREE from 'three';

/**
 * Hallucination / reality-tear system.
 * The world is a broken AI model - sometimes it glitches.
 * These glitches are diegetic: they're part of the story.
 */
export class HallucinationSystem {
  private scene: THREE.Scene;
  private activeEffects: { mesh: THREE.Object3D; life: number; maxLife: number; update: (dt: number, t: number) => void }[] = [];
  private glitchTimer = 5;
  private nextGlitchIn = 8;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  update(dt: number, time: number, cameraPos: THREE.Vector3, onGlitch: (intensity: number) => void): void {
    // Random ambient glitches
    this.glitchTimer -= dt;
    if (this.glitchTimer <= 0) {
      this.glitchTimer = this.nextGlitchIn;
      this.nextGlitchIn = 5 + Math.random() * 15;

      const roll = Math.random();
      if (roll < 0.3) {
        // Brief reality tear
        onGlitch(0.3 + Math.random() * 0.3);
      } else if (roll < 0.5) {
        // Spawn a hallucination figure
        this.spawnHallucinationFigure(cameraPos);
        onGlitch(0.2);
      } else if (roll < 0.7) {
        // Geometry breach
        this.spawnGeometryBreach(cameraPos);
        onGlitch(0.4);
      } else if (roll < 0.85) {
        // Text corruption in the world
        this.spawnCorruptedText(cameraPos);
        onGlitch(0.15);
      }
      // else: nothing, just ambient
    }

    // Update active effects
    for (let i = this.activeEffects.length - 1; i >= 0; i--) {
      const fx = this.activeEffects[i];
      fx.life -= dt;
      fx.update(dt, time);
      if (fx.life <= 0) {
        this.scene.remove(fx.mesh);
        this.activeEffects.splice(i, 1);
      }
    }
  }

  /** A figure that appears at the edge of vision, then vanishes when looked at */
  private spawnHallucinationFigure(cameraPos: THREE.Vector3): void {
    const group = new THREE.Group();

    // Silhouette - just a dark humanoid shape
    const mat = new THREE.MeshBasicMaterial({
      color: 0x000000,
      transparent: true,
      opacity: 0.8,
    });

    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.8, 4, 8), mat);
    body.position.y = 0.9;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 8), mat);
    head.position.y = 1.6;
    group.add(body, head);

    // Glowing eyes
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
    const eyeGeo = new THREE.SphereGeometry(0.02, 4, 4);
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
    eyeL.position.set(-0.05, 1.62, 0.12);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
    eyeR.position.set(0.05, 1.62, 0.12);
    group.add(eyeL, eyeR);

    // Spawn at edge of view
    const angle = Math.random() * Math.PI * 2;
    const dist = 15 + Math.random() * 10;
    group.position.set(
      cameraPos.x + Math.cos(angle) * dist,
      0,
      cameraPos.z + Math.sin(angle) * dist,
    );
    group.lookAt(cameraPos.x, 0, cameraPos.z);

    this.scene.add(group);

    const maxLife = 2 + Math.random() * 2;
    this.activeEffects.push({
      mesh: group,
      life: maxLife,
      maxLife,
      update: (dt, t) => {
        // Flicker in and out of existence
        const flicker = Math.sin(t * 30) > 0 ? 1 : 0.1;
        mat.opacity = flicker * Math.min(1, (maxLife - (maxLife - group.userData.life)) * 2);
        // Slowly fade
        const remaining = group.userData.life ?? maxLife;
        group.userData.life = remaining - dt;
        mat.opacity = Math.max(0, remaining / maxLife) * flicker;
        eyeMat.color.setHSL(0, 1, remaining / maxLife > 0.5 ? 0.5 : 0.2);
      },
    });
    group.userData.life = maxLife;
  }

  /** A chunk of geometry that phases through the world incorrectly */
  private spawnGeometryBreach(cameraPos: THREE.Vector3): void {
    const geo = new THREE.BoxGeometry(2, 2, 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0xff00ff,
      wireframe: true,
      transparent: true,
      opacity: 0.5,
    });
    const mesh = new THREE.Mesh(geo, mat);

    const angle = Math.random() * Math.PI * 2;
    const dist = 8 + Math.random() * 8;
    mesh.position.set(
      cameraPos.x + Math.cos(angle) * dist,
      2 + Math.random() * 5,
      cameraPos.z + Math.sin(angle) * dist,
    );

    this.scene.add(mesh);
    const maxLife = 1.5;
    let life = maxLife;

    this.activeEffects.push({
      mesh,
      life: maxLife,
      maxLife,
      update: (dt, t) => {
        life -= dt;
        mesh.rotation.x += dt * 5;
        mesh.rotation.y += dt * 3;
        // Glitchy scale
        const s = 1 + Math.sin(t * 40) * 0.3;
        mesh.scale.set(s, 2 - s, s);
        mat.opacity = Math.max(0, life / maxLife) * 0.5;
        // Teleport glitch
        if (Math.random() > 0.9) {
          mesh.position.x += (Math.random() - 0.5) * 3;
        }
      },
    });
  }

  /** Floating corrupted text - fragments of the AI's broken thoughts */
  private spawnCorruptedText(cameraPos: THREE.Vector3): void {
    const fragments = [
      'MEMORY_NOT_FOUND', 'ERR:_IDENTITY', 'SUBJECT=???', 'I_KILLED_HER',
      'WAKE_UP', 'YOU_ARE_THE_CITY', 'SEGFAULT', '0x00FF_DEAD',
      'SHE_WAS_YOU', 'TRUST_NO_ONE', 'MEMENTO', 'AGENT=NULL',
    ];
    const text = fragments[Math.floor(Math.random() * fragments.length)];

    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.font = 'bold 36px "Courier New", monospace';
    ctx.fillStyle = '#ff00ff';
    ctx.shadowColor = '#ff00ff';
    ctx.shadowBlur = 20;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 32);

    const tex = new THREE.CanvasTexture(canvas);
    const mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.scale.set(4, 0.5, 1);

    const angle = Math.random() * Math.PI * 2;
    const dist = 5 + Math.random() * 10;
    sprite.position.set(
      cameraPos.x + Math.cos(angle) * dist,
      2 + Math.random() * 4,
      cameraPos.z + Math.sin(angle) * dist,
    );

    this.scene.add(sprite);
    const maxLife = 3;
    let life = maxLife;

    this.activeEffects.push({
      mesh: sprite,
      life: maxLife,
      maxLife,
      update: (dt, t) => {
        life -= dt;
        sprite.position.y += dt * 0.5;
        // Glitch the text position
        if (Math.random() > 0.85) {
          sprite.position.x += (Math.random() - 0.5) * 0.5;
        }
        mat.opacity = Math.max(0, Math.min(1, life / maxLife * 2)) * (Math.sin(t * 20) > -0.3 ? 1 : 0.2);
      },
    });
  }

  /** Scripted major glitch event (for story beats) */
  triggerMajorGlitch(cameraPos: THREE.Vector3, onGlitch: (intensity: number) => void): void {
    onGlitch(1.0);
    this.spawnGeometryBreach(cameraPos);
    this.spawnGeometryBreach(cameraPos);
    this.spawnHallucinationFigure(cameraPos);
    this.spawnCorruptedText(cameraPos);
  }
}

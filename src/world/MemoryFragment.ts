import * as THREE from 'three';

/**
 * A collectible memory fragment - glowing shard of the protagonist's
 * lost past. Floats and pulses, leading the player through the level.
 * On collection: narrator line + flashback vignette + glitch burst.
 */
export class MemoryFragment {
  public group: THREE.Group;
  public collected = false;
  public position: THREE.Vector3;

  private core: THREE.Mesh;
  private glowSprite: THREE.Sprite;
  private rings: THREE.Mesh[] = [];
  private light: THREE.PointLight;
  private phase: number;

  constructor(
    position: THREE.Vector3,
    public narratorLine: string,
    public memoryIndex: number,
  ) {
    this.group = new THREE.Group();
    this.position = position.clone();
    this.group.position.copy(position);
    this.phase = Math.random() * Math.PI * 2;

    // Core - octahedron shard, cyan/white energy
    const coreGeo = new THREE.OctahedronGeometry(0.15, 0);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      transparent: true,
      opacity: 0.9,
    });
    this.core = new THREE.Mesh(coreGeo, coreMat);
    this.group.add(this.core);

    // Inner white hot center
    const innerGeo = new THREE.OctahedronGeometry(0.07, 0);
    const innerMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const inner = new THREE.Mesh(innerGeo, innerMat);
    this.core.add(inner);

    // Orbiting rings
    for (let i = 0; i < 2; i++) {
      const ringGeo = new THREE.TorusGeometry(0.25 + i * 0.1, 0.01, 4, 32);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x00ccff,
        transparent: true,
        opacity: 0.5 - i * 0.15,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.rotation.x = Math.PI / 2 + i * 0.5;
      ring.rotation.y = i * 0.3;
      this.rings.push(ring);
      this.group.add(ring);
    }

    // Glow sprite
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0, 'rgba(150,255,255,0.8)');
    grad.addColorStop(0.3, 'rgba(0,200,255,0.4)');
    grad.addColorStop(1, 'rgba(0,100,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.glowSprite = new THREE.Sprite(spriteMat);
    this.glowSprite.scale.set(1.5, 1.5, 1);
    this.group.add(this.glowSprite);

    // Point light
    this.light = new THREE.PointLight(0x00ccff, 2, 8);
    this.group.add(this.light);

    // Vertical light beam (visible from distance)
    const beamGeo = new THREE.CylinderGeometry(0.03, 0.08, 10, 6, 1, true);
    beamGeo.translate(0, 5, 0);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0x00ccff,
      transparent: true,
      opacity: 0.08,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.y = -1;
    this.group.add(beam);
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): boolean {
    if (this.collected) return false;

    // Float up and down
    this.group.position.y = this.position.y + Math.sin(time * 2 + this.phase) * 0.2;

    // Rotate core
    this.core.rotation.y += dt * 1.5;
    this.core.rotation.x += dt * 0.5;

    // Counter-rotate rings
    this.rings[0].rotation.z += dt * 0.8;
    this.rings[1].rotation.z -= dt * 0.5;
    this.rings[1].rotation.x += dt * 0.3;

    // Pulse glow
    const pulse = 0.7 + 0.3 * Math.sin(time * 4 + this.phase);
    this.light.intensity = 2 * pulse;
    (this.glowSprite.material as THREE.SpriteMaterial).opacity = pulse;

    // Check collection
    const dist = this.group.position.distanceTo(playerPos);
    if (dist < 1.5) {
      this.collect();
      return true;
    }

    return false;
  }

  private collect(): void {
    this.collected = true;
    // Quick shrink-and-flash animation handled by manager
  }

  /** Get world position for collection check */
  getWorldPosition(): THREE.Vector3 {
    return this.group.position;
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry.dispose();
        (obj.material as THREE.Material).dispose();
      }
    });
  }
}

/**
 * Manages the memory fragment trail through the level.
 * Fragments guide the player: rooftop → fire escape → street → hotel.
 */
export class MemoryTrail {
  public fragments: MemoryFragment[] = [];
  public collectedCount = 0;
  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.buildTrail();
  }

  private buildTrail(): void {
    const fragmentData = [
      // Start: on the rooftop where the player spawns
      { pos: new THREE.Vector3(2, 9, -6), line: 'The rain tastes like copper. It always did.' },
      // Edge of rooftop, looking down at fire escape
      { pos: new THREE.Vector3(6, 8.5, -3), line: 'I used to come up here to think. Before the thinking stopped.' },
      // On the fire escape landing
      { pos: new THREE.Vector3(6.5, 5.5, -3.5), line: 'Her name was— the name is right there. Just out of reach.' },
      // Lower fire escape
      { pos: new THREE.Vector3(6.5, 3, -3.5), line: 'I remember a gun. I remember the weight of it.' },
      // Street level, near the hotel
      { pos: new THREE.Vector3(3, 1, 0), line: 'The hotel. Room 417. I can almost see the door.' },
      // Near hotel entrance
      { pos: new THREE.Vector3(-5, 1, -4), line: 'She was waiting for someone. She was waiting for me.' },
      // Final fragment - triggers major story beat
      { pos: new THREE.Vector3(-8, 1.5, -6), line: 'The mirror in the lobby. I never liked mirrors.', major: true },
    ];

    fragmentData.forEach((data, i) => {
      const fragment = new MemoryFragment(data.pos, data.line, i);
      this.fragments.push(fragment);
      this.scene.add(fragment.group);
    });
  }

  update(time: number, dt: number, playerPos: THREE.Vector3): MemoryFragment | null {
    for (const fragment of this.fragments) {
      if (fragment.collected) continue;
      if (fragment.update(time, dt, playerPos)) {
        this.collectedCount++;
        return fragment;
      }
    }
    return null;
  }

  /** Get the next uncollected fragment (for HUD guidance) */
  getNextFragment(): MemoryFragment | null {
    return this.fragments.find(f => !f.collected) ?? null;
  }

  getProgress(): { collected: number; total: number } {
    return { collected: this.collectedCount, total: this.fragments.length };
  }
}

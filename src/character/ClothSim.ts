import * as THREE from 'three';

interface ClothParticle {
  pos: THREE.Vector3;
  prev: THREE.Vector3;
  pinned: boolean;
  invMass: number;
}

interface ClothConstraint {
  a: number;
  b: number;
  restLength: number;
  stiffness: number;
}

/**
 * Verlet integration cloth simulation for the trench coat.
 * Grid-based with structural, shear, and bend constraints.
 */
export class ClothSim {
  private particles: ClothParticle[] = [];
  private constraints: ClothConstraint[] = [];
  private width: number;
  private height: number;
  private geometry: THREE.BufferGeometry;
  private mesh: THREE.Mesh;
  private positions: Float32Array;

  constructor(
    width: number,
    height: number,
    segW: number,
    segH: number,
    material: THREE.Material,
  ) {
    this.width = width;
    this.height = height;
    const count = (segW + 1) * (segH + 1);
    this.positions = new Float32Array(count * 3);

    // Initialize particles in a grid
    for (let y = 0; y <= segH; y++) {
      for (let x = 0; x <= segW; x++) {
        const px = (x / segW - 0.5) * width;
        const py = -(y / segH) * height;
        const pos = new THREE.Vector3(px, py, 0);
        this.particles.push({
          pos: pos.clone(),
          prev: pos.clone(),
          pinned: y === 0, // Pin top row (shoulders)
          invMass: y === 0 ? 0 : 1,
        });
      }
    }

    const idx = (x: number, y: number) => y * (segW + 1) + x;

    // Structural constraints
    for (let y = 0; y <= segH; y++) {
      for (let x = 0; x <= segW; x++) {
        if (x < segW) this.addConstraint(idx(x, y), idx(x + 1, y), 0.9);
        if (y < segH) this.addConstraint(idx(x, y), idx(x, y + 1), 0.9);
        // Shear
        if (x < segW && y < segH) {
          this.addConstraint(idx(x, y), idx(x + 1, y + 1), 0.5);
          this.addConstraint(idx(x + 1, y), idx(x, y + 1), 0.5);
        }
        // Bend
        if (x < segW - 1) this.addConstraint(idx(x, y), idx(x + 2, y), 0.3);
        if (y < segH - 1) this.addConstraint(idx(x, y), idx(x, y + 2), 0.3);
      }
    }

    // Build geometry
    this.geometry = new THREE.BufferGeometry();
    const vertices: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let y = 0; y <= segH; y++) {
      for (let x = 0; x <= segW; x++) {
        const p = this.particles[idx(x, y)];
        vertices.push(p.pos.x, p.pos.y, p.pos.z);
        uvs.push(x / segW, 1 - y / segH);
      }
    }

    for (let y = 0; y < segH; y++) {
      for (let x = 0; x < segW; x++) {
        const a = idx(x, y);
        const b = idx(x + 1, y);
        const c = idx(x, y + 1);
        const d = idx(x + 1, y + 1);
        indices.push(a, c, b, b, c, d);
      }
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uvs), 2));
    this.geometry.setIndex(indices);
    this.geometry.computeVertexNormals();

    this.mesh = new THREE.Mesh(this.geometry, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  private addConstraint(a: number, b: number, stiffness: number): void {
    const pa = this.particles[a].pos;
    const pb = this.particles[b].pos;
    this.constraints.push({
      a,
      b,
      restLength: pa.distanceTo(pb),
      stiffness,
    });
  }

  getMesh(): THREE.Mesh {
    return this.mesh;
  }

  /** Pin a specific particle to a world position (e.g., shoulder anchor) */
  setPin(index: number, worldPos: THREE.Vector3): void {
    if (index >= 0 && index < this.particles.length) {
      this.particles[index].pos.copy(worldPos);
      this.particles[index].prev.copy(worldPos);
      this.particles[index].pinned = true;
      this.particles[index].invMass = 0;
    }
  }

  /** Update pin positions from an external transform (e.g., torso movement) */
  updatePins(anchorTransform: THREE.Matrix4, localOffsets: THREE.Vector3[]): void {
    for (let i = 0; i < localOffsets.length && i < this.particles.length; i++) {
      if (this.particles[i].pinned) {
        const world = localOffsets[i].clone().applyMatrix4(anchorTransform);
        this.particles[i].pos.copy(world);
        this.particles[i].prev.copy(world);
      }
    }
  }

  simulate(dt: number, wind: THREE.Vector3, gravity = -9.81): void {
    const dampening = 0.98;
    const dt2 = dt * dt;

    // Verlet integration
    for (const p of this.particles) {
      if (p.pinned) continue;
      const vel = new THREE.Vector3().subVectors(p.pos, p.prev).multiplyScalar(dampening);
      p.prev.copy(p.pos);
      p.pos.add(vel);
      p.pos.y += gravity * dt2;
      p.pos.add(wind.clone().multiplyScalar(dt2));
    }

    // Constraint relaxation
    for (let iter = 0; iter < 4; iter++) {
      for (const c of this.constraints) {
        const pa = this.particles[c.a];
        const pb = this.particles[c.b];
        const delta = new THREE.Vector3().subVectors(pb.pos, pa.pos);
        const dist = delta.length();
        if (dist < 0.0001) continue;
        const diff = (dist - c.restLength) / dist;
        const totalInvMass = pa.invMass + pb.invMass;
        if (totalInvMass === 0) continue;
        const correction = delta.multiplyScalar(diff * c.stiffness / totalInvMass);
        pa.pos.add(correction.clone().multiplyScalar(pa.invMass));
        pb.pos.sub(correction.clone().multiplyScalar(pb.invMass));
      }
    }

    // Simple collision with ground plane at y=0 (relative to coat origin)
    for (const p of this.particles) {
      if (p.pinned) continue;
      if (p.pos.y < -this.height - 0.5) {
        p.pos.y = -this.height - 0.5;
      }
    }

    this.updateGeometry();
  }

  private updateGeometry(): void {
    const posAttr = this.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      posAttr.setXYZ(i, p.pos.x, p.pos.y, p.pos.z);
    }
    posAttr.needsUpdate = true;
    this.geometry.computeVertexNormals();
  }

  /** Apply an impulse to nearby particles (e.g., from movement or explosions) */
  applyImpulse(center: THREE.Vector3, radius: number, force: THREE.Vector3): void {
    for (const p of this.particles) {
      if (p.pinned) continue;
      const dist = p.pos.distanceTo(center);
      if (dist < radius) {
        const falloff = 1 - dist / radius;
        p.prev.sub(force.clone().multiplyScalar(falloff * 0.016));
      }
    }
  }
}

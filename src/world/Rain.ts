import * as THREE from 'three';

/**
 * GPU-friendly rain particle system using a single BufferGeometry
 * with custom shader for streaks, splashes, and wind.
 */
export class RainSystem {
  public mesh: THREE.Points;
  private geometry: THREE.BufferGeometry;
  private material: THREE.ShaderMaterial;
  private count: number;
  private areaSize: number;
  private velocities: Float32Array;

  constructor(count = 8000, areaSize = 60) {
    this.count = count;
    this.areaSize = areaSize;
    this.velocities = new Float32Array(count);

    const positions = new Float32Array(count * 3);
    const speeds = new Float32Array(count);
    const offsets = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * areaSize;
      positions[i * 3 + 1] = Math.random() * 30;
      positions[i * 3 + 2] = (Math.random() - 0.5) * areaSize;
      speeds[i] = 15 + Math.random() * 10;
      offsets[i] = Math.random() * 100;
      this.velocities[i] = speeds[i];
    }

    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.geometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1));
    this.geometry.setAttribute('aOffset', new THREE.BufferAttribute(offsets, 1));

    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCameraPos: { value: new THREE.Vector3() },
        uColor: { value: new THREE.Color(0x8899cc) },
        uOpacity: { value: 0.4 },
        uWind: { value: new THREE.Vector2(0.5, 0.2) },
      },
      vertexShader: `
        attribute float aSpeed;
        attribute float aOffset;
        uniform float uTime;
        uniform vec3 uCameraPos;
        uniform vec2 uWind;
        varying float vAlpha;

        void main() {
          vec3 pos = position;

          // Fall with time, wrap around
          float fall = mod(uTime * aSpeed + aOffset * 10.0, 30.0);
          pos.y = 30.0 - fall;

          // Wind drift
          pos.x += uWind.x * (30.0 - pos.y) * 0.1;
          pos.z += uWind.y * (30.0 - pos.y) * 0.1;

          // Follow camera (snap to grid to avoid popping)
          pos.x += floor(uCameraPos.x / 60.0) * 60.0;
          pos.z += floor(uCameraPos.z / 60.0) * 60.0;

          // Wrap around camera
          pos.x = mod(pos.x - uCameraPos.x + 30.0, 60.0) - 30.0 + uCameraPos.x;
          pos.z = mod(pos.z - uCameraPos.z + 30.0, 60.0) - 30.0 + uCameraPos.z;

          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;

          // Distance fade
          float dist = length(mvPosition.xyz);
          vAlpha = smoothstep(60.0, 10.0, dist) * smoothstep(0.0, 3.0, dist);

          // Stretch raindrops based on speed (motion blur look)
          gl_PointSize = (2.0 + aSpeed * 0.1) * (30.0 / -mvPosition.z);
        }
      `,
      fragmentShader: `
        uniform vec3 uColor;
        uniform float uOpacity;
        varying float vAlpha;

        void main() {
          // Elongated drop shape
          vec2 uv = gl_PointCoord - 0.5;
          float d = length(vec2(uv.x * 4.0, uv.y));
          float alpha = smoothstep(0.5, 0.0, d) * vAlpha * uOpacity;
          gl_FragColor = vec4(uColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.mesh = new THREE.Points(this.geometry, this.material);
    this.mesh.frustumCulled = false;
  }

  update(time: number, cameraPos: THREE.Vector3): void {
    this.material.uniforms.uTime.value = time;
    this.material.uniforms.uCameraPos.value.copy(cameraPos);
  }

  setIntensity(intensity: number): void {
    this.material.uniforms.uOpacity.value = 0.4 * intensity;
  }
}

/**
 * Ground splash/ripple particles where rain hits surfaces.
 */
export class RainSplashes {
  public mesh: THREE.InstancedMesh;
  private count: number;
  private splashes: { pos: THREE.Vector3; time: number; maxTime: number }[] = [];
  private dummy = new THREE.Object3D();

  constructor(count = 200) {
    this.count = count;
    const geo = new THREE.RingGeometry(0.02, 0.05, 8);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x8899cc,
      transparent: true,
      opacity: 0.3,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.InstancedMesh(geo, mat, count);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    for (let i = 0; i < count; i++) {
      this.splashes.push({
        pos: new THREE.Vector3(),
        time: Math.random() * 0.5,
        maxTime: 0.3 + Math.random() * 0.2,
      });
    }
  }

  update(dt: number, center: THREE.Vector3, groundY = 0.02): void {
    for (let i = 0; i < this.count; i++) {
      const s = this.splashes[i];
      s.time += dt;
      if (s.time >= s.maxTime) {
        s.time = 0;
        s.maxTime = 0.3 + Math.random() * 0.2;
        s.pos.set(
          center.x + (Math.random() - 0.5) * 30,
          groundY,
          center.z + (Math.random() - 0.5) * 30,
        );
      }
      const t = s.time / s.maxTime;
      const scale = 1 + t * 3;
      this.dummy.position.copy(s.pos);
      this.dummy.scale.set(scale, 1, scale);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    (this.mesh.material as THREE.MeshBasicMaterial).opacity = 0.3;
  }
}

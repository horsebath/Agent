import * as THREE from 'three';
import { createWetGroundMaterial } from '../shaders/wetGround';
import { NeonSign, makeSignTexture } from './NeonSign';

interface Building {
  mesh: THREE.Mesh;
  box: THREE.Box3;
  windowsMaterial: THREE.ShaderMaterial;
}

/**
 * Procedural neon-noir city block.
 * Buildings, wet streets, neon signs, fire escapes, and AI lattice artifacts.
 * Everything is generated from math - no external assets.
 */
export class CityBlock {
  public group: THREE.Group;
  public colliders: THREE.Box3[] = [];
  public hitTargets: THREE.Object3D[] = [];
  private buildings: Building[] = [];
  private neonSigns: NeonSign[] = [];
  private groundMaterial!: THREE.ShaderMaterial;
  private gridHelper!: THREE.GridHelper;

  constructor() {
    this.group = new THREE.Group();
    this.buildGround();
    this.buildBuildings();
    this.buildNeonSigns();
    this.buildStreetProps();
    this.buildAILattice();
  }

  private buildGround(): void {
    this.groundMaterial = createWetGroundMaterial(
      new THREE.Color(0x0a0a12),
      new THREE.Color(0x00ccff),
    );

    const geo = new THREE.PlaneGeometry(200, 200, 1, 1);
    geo.rotateX(-Math.PI / 2);
    const ground = new THREE.Mesh(geo, this.groundMaterial);
    ground.receiveShadow = true;
    ground.name = 'ground';
    this.group.add(ground);
    this.hitTargets.push(ground);

    // Ground collider is handled by the controller's y<=0 plane check.
    // Do NOT add a Box3 for the ground — it would intersect the player AABB
    // on X/Z axes and teleport them to the world edge.
  }

  private buildBuildings(): void {
    const buildingConfigs = [
      // Main block - the player starts on this rooftop
      { x: 0, z: -8, w: 12, h: 8, d: 10, color: 0x0d0d1a },
      // Surrounding buildings
      { x: -14, z: -12, w: 8, h: 14, d: 8, color: 0x0a0a14 },
      { x: 14, z: -10, w: 10, h: 18, d: 8, color: 0x0c0c18 },
      { x: -12, z: 6, w: 8, h: 10, d: 10, color: 0x0e0e1c },
      { x: 12, z: 8, w: 9, h: 12, d: 9, color: 0x0b0b16 },
      { x: 0, z: 16, w: 14, h: 20, d: 8, color: 0x090912 },
      { x: -20, z: -2, w: 6, h: 22, d: 12, color: 0x0d0d1a },
      { x: 20, z: 0, w: 7, h: 16, d: 10, color: 0x0a0a14 },
      // Distant skyline
      { x: -30, z: -25, w: 10, h: 30, d: 10, color: 0x080810 },
      { x: 0, z: -30, w: 12, h: 35, d: 10, color: 0x070710 },
      { x: 30, z: -22, w: 8, h: 28, d: 8, color: 0x080810 },
      { x: -35, z: 15, w: 10, h: 25, d: 10, color: 0x060608 },
      { x: 35, z: 18, w: 12, h: 32, d: 10, color: 0x070710 },
    ];

    for (const cfg of buildingConfigs) {
      this.buildBuilding(cfg.x, cfg.z, cfg.w, cfg.h, cfg.d, cfg.color);
    }
  }

  private buildBuilding(x: number, z: number, w: number, h: number, d: number, color: number): void {
    const mat = new THREE.MeshStandardMaterial({
      color,
      roughness: 0.85,
      metalness: 0.4,
    });

    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(0, h / 2, 0);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, 0, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    this.group.add(mesh);
    this.hitTargets.push(mesh);

    const box = new THREE.Box3(
      new THREE.Vector3(x - w / 2, 0, z - d / 2),
      new THREE.Vector3(x + w / 2, h, z + d / 2),
    );
    this.colliders.push(box);

    // Procedural windows - emissive grid shader
    const windowMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSize: { value: new THREE.Vector2(w, h) },
        uSeed: { value: Math.random() * 100 },
        uColor: { value: new THREE.Color(0xffaa44) },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vPos;
        void main() {
          vUv = uv;
          vPos = position;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec2 uSize;
        uniform float uSeed;
        uniform vec3 uColor;
        varying vec2 vUv;
        varying vec3 vPos;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          // Window grid
          vec2 grid = vec2(uSize.x / 2.0, uSize.y / 3.0);
          vec2 cell = floor(vUv * grid);
          vec2 cellUv = fract(vUv * grid);

          // Window shape
          float window = step(0.2, cellUv.x) * step(cellUv.x, 0.8)
                       * step(0.3, cellUv.y) * step(cellUv.y, 0.7);

          // Random lit windows
          float lit = hash(cell + uSeed);
          float isLit = step(0.6, lit);

          // Flickering TVs / screens inside
          float flicker = 0.7 + 0.3 * sin(uTime * (5.0 + lit * 10.0) + lit * 100.0);
          float tvBlue = step(0.9, lit) * (0.5 + 0.5 * sin(uTime * 30.0 + cell.x * 10.0));

          vec3 windowColor = mix(uColor, vec3(0.3, 0.5, 1.0), tvBlue);
          vec3 col = windowColor * window * isLit * flicker * 1.5;

          // Some windows are broken / glitched (AI corruption)
          float glitch = step(0.97, hash(cell + uSeed + floor(uTime * 2.0)));
          col += vec3(1.0, 0.0, 1.0) * glitch * window * 2.0;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.FrontSide,
    });

    // Window planes on each face
    const faces = [
      { pos: [0, h / 2, d / 2 + 0.01], rot: [0, 0, 0], size: [w, h] },
      { pos: [0, h / 2, -d / 2 - 0.01], rot: [0, Math.PI, 0], size: [w, h] },
      { pos: [w / 2 + 0.01, h / 2, 0], rot: [0, Math.PI / 2, 0], size: [d, h] },
      { pos: [-w / 2 - 0.01, h / 2, 0], rot: [0, -Math.PI / 2, 0], size: [d, h] },
    ];

    for (const face of faces) {
      const planeGeo = new THREE.PlaneGeometry(face.size[0], face.size[1]);
      const plane = new THREE.Mesh(planeGeo, windowMat);
      plane.position.set(x + face.pos[0], face.pos[1], z + face.pos[2]);
      plane.rotation.set(face.rot[0], face.rot[1], face.rot[2]);
      this.group.add(plane);
    }

    this.buildings.push({ mesh, box, windowsMaterial: windowMat });

    // Rooftop details
    if (h < 25) {
      this.buildRooftopDetails(x, z, w, h, d);
    }
  }

  private buildRooftopDetails(x: number, z: number, w: number, h: number, d: number): void {
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a22,
      roughness: 0.6,
      metalness: 0.8,
    });

    // AC units
    const acCount = 1 + Math.floor(Math.random() * 3);
    for (let i = 0; i < acCount; i++) {
      const acGeo = new THREE.BoxGeometry(0.8, 0.6, 0.8);
      const ac = new THREE.Mesh(acGeo, metalMat);
      ac.position.set(
        x + (Math.random() - 0.5) * (w - 2),
        h + 0.3,
        z + (Math.random() - 0.5) * (d - 2),
      );
      ac.castShadow = true;
      this.group.add(ac);
      this.hitTargets.push(ac);
      this.colliders.push(new THREE.Box3().setFromObject(ac));
    }

    // Antenna
    if (Math.random() > 0.5) {
      const antGeo = new THREE.CylinderGeometry(0.02, 0.03, 3, 4);
      antGeo.translate(0, 1.5, 0);
      const ant = new THREE.Mesh(antGeo, metalMat);
      ant.position.set(x + (Math.random() - 0.5) * w * 0.5, h, z + (Math.random() - 0.5) * d * 0.5);
      this.group.add(ant);

      // Blinking red light
      const lightGeo = new THREE.SphereGeometry(0.05, 6, 6);
      const lightMat = new THREE.MeshBasicMaterial({ color: 0xff0000 });
      const light = new THREE.Mesh(lightGeo, lightMat);
      light.position.y = 3;
      ant.add(light);
    }

    // Water tower on some roofs
    if (Math.random() > 0.7 && w > 8) {
      const towerGroup = new THREE.Group();
      const tankGeo = new THREE.CylinderGeometry(1, 1, 2, 8);
      tankGeo.translate(0, 1, 0);
      const tank = new THREE.Mesh(tankGeo, metalMat);
      tank.position.y = 2;
      tank.castShadow = true;
      towerGroup.add(tank);

      const roofGeo = new THREE.ConeGeometry(1.1, 0.5, 8);
      const roof = new THREE.Mesh(roofGeo, metalMat);
      roof.position.y = 3.25;
      towerGroup.add(roof);

      // Legs
      for (let i = 0; i < 4; i++) {
        const angle = (i / 4) * Math.PI * 2;
        const legGeo = new THREE.CylinderGeometry(0.05, 0.05, 2, 4);
        legGeo.translate(0, 1, 0);
        const leg = new THREE.Mesh(legGeo, metalMat);
        leg.position.set(Math.cos(angle) * 0.7, 0, Math.sin(angle) * 0.7);
        towerGroup.add(leg);
      }

      towerGroup.position.set(x + w * 0.2, h, z - d * 0.2);
      this.group.add(towerGroup);
      this.colliders.push(new THREE.Box3().setFromObject(towerGroup));
    }
  }

  private buildNeonSigns(): void {
    const signConfigs = [
      { text: 'HOTEL', color: new THREE.Color(0xff2244), x: -9.9, y: 6, z: -8, ry: Math.PI / 2, w: 3, h: 1 },
      { text: 'BAR', color: new THREE.Color(0x00ffcc), x: 9.9, y: 5, z: -8, ry: -Math.PI / 2, w: 2, h: 0.8 },
      { text: 'NOIR', color: new THREE.Color(0xaa44ff), x: -13.9, y: 8, z: -12, ry: Math.PI / 2, w: 2.5, h: 1 },
      { text: '24H', color: new THREE.Color(0xffaa00), x: 5, y: 10, z: -4.9, ry: 0, w: 1.5, h: 0.8 },
      { text: 'DREAMS', color: new THREE.Color(0xff44aa), x: 13.9, y: 12, z: -10, ry: -Math.PI / 2, w: 3.5, h: 1 },
      { text: 'LIQUOR', color: new THREE.Color(0x44ff44), x: -11.9, y: 4, z: 6, ry: Math.PI / 2, w: 3, h: 0.8 },
      { text: '未来', color: new THREE.Color(0x00ffff), x: 0, y: 14, z: 11.9, ry: Math.PI, w: 3, h: 1.2 },
      { text: 'AGENT', color: new THREE.Color(0xff0044), x: -19.9, y: 16, z: -2, ry: Math.PI / 2, w: 3, h: 1 },
    ];

    for (const cfg of signConfigs) {
      const sign = new NeonSign(cfg.w, cfg.h, cfg.color, 2);
      sign.group.position.set(cfg.x, cfg.y, cfg.z);
      sign.group.rotation.y = cfg.ry;

      // Add text plane
      const tex = makeSignTexture(cfg.text, `#${cfg.color.getHexString()}`);
      const textMat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const textPlane = new THREE.Mesh(new THREE.PlaneGeometry(cfg.w * 0.9, cfg.h * 0.7), textMat);
      textPlane.position.z = 0.02;
      sign.group.add(textPlane);

      this.group.add(sign.group);
      this.neonSigns.push(sign);
    }

    // Vertical blade signs (classic noir)
    const bladeConfigs = [
      { text: 'DETECTIVE', color: new THREE.Color(0xff3333), x: -6, y: 10, z: -3, ry: 0 },
      { text: 'HOTEL', color: new THREE.Color(0x33aaff), x: 8, y: 8, z: 2, ry: 0 },
    ];

    for (const cfg of bladeConfigs) {
      const vertical = new THREE.Group();
      const chars = cfg.text.split('');
      chars.forEach((char, i) => {
        const tex = makeSignTexture(char, `#${cfg.color.getHexString()}`);
        const mat = new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          side: THREE.DoubleSide,
        });
        const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6), mat);
        plane.position.y = -i * 0.7;
        vertical.add(plane);
      });
      vertical.position.set(cfg.x, cfg.y, cfg.z);
      vertical.rotation.y = cfg.ry;
      this.group.add(vertical);

      const light = new THREE.PointLight(cfg.color, 3, 10);
      light.position.copy(vertical.position);
      this.group.add(light);
    }
  }

  private buildStreetProps(): void {
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x1a1a22,
      roughness: 0.5,
      metalness: 0.9,
    });

    // Street lamps with volumetric cones
    const lampPositions = [
      [-6, 0, 4], [6, 0, 4], [-6, 0, -4], [6, 0, -4],
      [-15, 0, 0], [15, 0, 0],
    ];

    for (const [x, y, z] of lampPositions) {
      const poleGeo = new THREE.CylinderGeometry(0.05, 0.08, 5, 6);
      poleGeo.translate(0, 2.5, 0);
      const pole = new THREE.Mesh(poleGeo, metalMat);
      pole.position.set(x, y, z);
      pole.castShadow = true;
      this.group.add(pole);
      this.colliders.push(new THREE.Box3().setFromObject(pole));

      // Lamp head
      const headGeo = new THREE.BoxGeometry(0.4, 0.15, 0.6);
      const head = new THREE.Mesh(headGeo, metalMat);
      head.position.set(x, 5, z + 0.2);
      this.group.add(head);

      // Light cone (volumetric fake)
      const coneGeo = new THREE.ConeGeometry(1.5, 5, 16, 1, true);
      coneGeo.translate(0, -2.5, 0);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xffdd88,
        transparent: true,
        opacity: 0.03,
        side: THREE.DoubleSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const cone = new THREE.Mesh(coneGeo, coneMat);
      cone.position.set(x, 5, z + 0.2);
      this.group.add(cone);

      // Actual light
      const light = new THREE.SpotLight(0xffcc88, 20, 15, Math.PI / 6, 0.5, 1);
      light.position.set(x, 5, z + 0.2);
      light.target.position.set(x, 0, z + 0.2);
      light.castShadow = true;
      light.shadow.mapSize.set(512, 512);
      this.group.add(light, light.target);
    }

    // Fire escapes on the main building
    this.buildFireEscape(0, 8, -3.5, 12, 10);

    // Steam vents
    for (let i = 0; i < 5; i++) {
      const ventGeo = new THREE.CylinderGeometry(0.3, 0.3, 0.1, 8);
      const vent = new THREE.Mesh(ventGeo, metalMat);
      vent.position.set((Math.random() - 0.5) * 20, 0.05, (Math.random() - 0.5) * 20);
      this.group.add(vent);
    }
  }

  private buildFireEscape(x: number, y: number, z: number, w: number, d: number): void {
    const metalMat = new THREE.MeshStandardMaterial({
      color: 0x0a0a0e,
      roughness: 0.7,
      metalness: 0.9,
    });

    for (let floor = 0; floor < 3; floor++) {
      const fy = y - 2 - floor * 2.5;
      if (fy < 1) break;

      // Platform
      const platGeo = new THREE.BoxGeometry(3, 0.05, 1);
      const plat = new THREE.Mesh(platGeo, metalMat);
      plat.position.set(x + w / 2 + 0.5, fy, z);
      plat.castShadow = true;
      this.group.add(plat);
      this.colliders.push(new THREE.Box3().setFromObject(plat));

      // Railing
      const railGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 4);
      for (let i = 0; i < 5; i++) {
        const rail = new THREE.Mesh(railGeo, metalMat);
        rail.position.set(x + w / 2 - 1 + i * 0.75, fy + 0.5, z + 0.5);
        this.group.add(rail);
      }
      const topRailGeo = new THREE.CylinderGeometry(0.02, 0.02, 3, 4);
      topRailGeo.rotateZ(Math.PI / 2);
      const topRail = new THREE.Mesh(topRailGeo, metalMat);
      topRail.position.set(x + w / 2 + 0.5, fy + 1, z + 0.5);
      this.group.add(topRail);

      // Ladder to next floor
      if (floor < 2) {
        const ladderGeo = new THREE.CylinderGeometry(0.02, 0.02, 2.5, 4);
        for (let s = 0; s < 2; s++) {
          const side = new THREE.Mesh(ladderGeo, metalMat);
          side.position.set(x + w / 2 + (s === 0 ? -0.2 : 1.2), fy - 1.25, z);
          this.group.add(side);
        }
        for (let r = 0; r < 6; r++) {
          const rungGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.4, 4);
          rungGeo.rotateZ(Math.PI / 2);
          const rung = new THREE.Mesh(rungGeo, metalMat);
          rung.position.set(x + w / 2 + 0.5, fy - 0.3 - r * 0.4, z);
          this.group.add(rung);
        }
      }
    }
  }

  /**
   * AI lattice artifacts - glitchy geometric shapes that clip through
   * reality, showing the world is a broken simulation.
   */
  private buildAILattice(): void {
    // Floating wireframe geometry - "thoughts" of the broken AI
    const wireMat = new THREE.MeshBasicMaterial({
      color: 0x00ffff,
      wireframe: true,
      transparent: true,
      opacity: 0.15,
    });

    const shapes = [
      { geo: new THREE.IcosahedronGeometry(2, 1), pos: [-10, 15, -15] },
      { geo: new THREE.TorusKnotGeometry(1, 0.3, 64, 8), pos: [15, 20, -20] },
      { geo: new THREE.OctahedronGeometry(3, 0), pos: [0, 25, -30] },
      { geo: new THREE.TetrahedronGeometry(2.5), pos: [-20, 12, 10] },
    ];

    for (const s of shapes) {
      const mesh = new THREE.Mesh(s.geo, wireMat);
      mesh.position.set(...s.pos as [number, number, number]);
      mesh.name = 'ai-artifact';
      this.group.add(mesh);
    }

    // Glitch cubes - reality tears
    const glitchMat = new THREE.MeshBasicMaterial({
      color: 0xff00ff,
      transparent: true,
      opacity: 0.3,
    });
    for (let i = 0; i < 8; i++) {
      const size = 0.5 + Math.random() * 2;
      const geo = new THREE.BoxGeometry(size, size, size);
      const cube = new THREE.Mesh(geo, glitchMat);
      cube.position.set(
        (Math.random() - 0.5) * 40,
        Math.random() * 15 + 2,
        (Math.random() - 0.5) * 40,
      );
      cube.name = 'glitch-cube';
      cube.userData = {
        basePos: cube.position.clone(),
        phase: Math.random() * Math.PI * 2,
        speed: 0.5 + Math.random(),
      };
      this.group.add(cube);
    }

    // Data streams - vertical lines of light
    const streamMat = new THREE.LineBasicMaterial({
      color: 0x00ffcc,
      transparent: true,
      opacity: 0.2,
    });
    for (let i = 0; i < 20; i++) {
      const x = (Math.random() - 0.5) * 60;
      const z = (Math.random() - 0.5) * 60;
      const points = [];
      for (let j = 0; j < 20; j++) {
        points.push(new THREE.Vector3(x, j * 2, z));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const line = new THREE.Line(geo, streamMat);
      line.name = 'data-stream';
      line.userData = { speed: 2 + Math.random() * 3, offset: Math.random() * 40 };
      this.group.add(line);
    }
  }

  update(time: number, dt: number, cameraPos: THREE.Vector3): void {
    this.groundMaterial.uniforms.uTime.value = time;
    this.groundMaterial.uniforms.uCameraPos.value.copy(cameraPos);

    for (const b of this.buildings) {
      b.windowsMaterial.uniforms.uTime.value = time;
    }

    for (const sign of this.neonSigns) {
      sign.update(time);
    }

    // Animate AI artifacts
    this.group.traverse((obj) => {
      if (obj.name === 'ai-artifact') {
        obj.rotation.x += dt * 0.2;
        obj.rotation.y += dt * 0.3;
        const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = 0.1 + 0.1 * Math.sin(time * 2 + obj.position.x);
      } else if (obj.name === 'glitch-cube') {
        const ud = obj.userData;
        // Teleporting glitch movement
        const t = time * ud.speed + ud.phase;
        if (Math.sin(t * 3) > 0.95) {
          obj.position.x = ud.basePos.x + (Math.random() - 0.5) * 5;
          obj.position.z = ud.basePos.z + (Math.random() - 0.5) * 5;
        }
        obj.rotation.x += dt * 2;
        obj.rotation.y += dt * 3;
        const mat = (obj as THREE.Mesh).material as THREE.MeshBasicMaterial;
        mat.opacity = Math.max(0, Math.sin(t * 5)) * 0.4;
      } else if (obj.name === 'data-stream') {
        const ud = obj.userData;
        obj.position.y = ((time * ud.speed + ud.offset) % 40) - 20;
      }
    });
  }
}

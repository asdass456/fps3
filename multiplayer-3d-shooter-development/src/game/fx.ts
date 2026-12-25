import * as THREE from "three";

const VERT = `
attribute float aSize; attribute vec4 aColor; varying vec4 vColor; uniform float uScale;
void main(){ vColor = aColor; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = aSize * (300.0 / max(0.1,-mv.z)) * uScale; gl_Position = projectionMatrix * mv; }`;
const FRAG = `
varying vec4 vColor;
void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); if (d > 0.5) discard; float a = smoothstep(0.5, 0.05, d) * vColor.a; gl_FragColor = vec4(vColor.rgb, a); }`;

export class Particles {
  mesh: THREE.Points;
  max: number;
  pos: Float32Array;
  col: Float32Array;
  size: Float32Array;
  vel: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  grav: Float32Array;
  grow: Float32Array;
  base: Float32Array;
  cursor = 0;
  mat: THREE.ShaderMaterial;
  geo: THREE.BufferGeometry;

  constructor(scene: THREE.Scene, max: number, additive: boolean) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 4);
    this.size = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.maxLife = new Float32Array(max).fill(1);
    this.grav = new Float32Array(max);
    this.grow = new Float32Array(max);
    this.base = new Float32Array(max);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 4));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 1 } },
    });
    this.mesh = new THREE.Points(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
    scene.add(this.mesh);
  }

  emit(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, r: number, g: number, b: number, grav = 0, grow = 0, a = 1) {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % this.max;
    this.pos[i * 3] = x;
    this.pos[i * 3 + 1] = y;
    this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx;
    this.vel[i * 3 + 1] = vy;
    this.vel[i * 3 + 2] = vz;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.grav[i] = grav;
    this.grow[i] = grow;
    this.base[i] = size;
    this.size[i] = size;
    this.col[i * 4] = r;
    this.col[i * 4 + 1] = g;
    this.col[i * 4 + 2] = b;
    this.col[i * 4 + 3] = a;
  }

  update(dt: number) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.size[i] !== 0) {
          this.size[i] = 0;
          this.col[i * 4 + 3] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const k = Math.max(0, this.life[i] / this.maxLife[i]);
      this.vel[i * 3 + 1] -= this.grav[i] * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.size[i] = this.base[i] * (1 + this.grow[i] * (1 - k));
      this.col[i * 4 + 3] = k;
    }
    (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
    (this.geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
  }
}

interface Tracer {
  mesh: THREE.Mesh;
  life: number;
}

interface Boom {
  fire: THREE.Mesh;
  ring: THREE.Mesh;
  t: number;
  r: number;
}

export class Fx {
  sparks: Particles;
  smoke: Particles;
  tracers: Tracer[] = [];
  tIdx = 0;
  decals: THREE.Mesh[] = [];
  dIdx = 0;
  booms: Boom[] = [];
  light: THREE.PointLight;
  lightT = 0;
  scene: THREE.Scene;
  rnd = Math.random;

  constructor(scene: THREE.Scene, quality: string) {
    this.scene = scene;
    const n = quality === "low" ? 150 : 400;
    this.sparks = new Particles(scene, n, true);
    this.smoke = new Particles(scene, n, false);
    const tg = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < 28; i++) {
      const m = new THREE.Mesh(tg, new THREE.MeshBasicMaterial({ color: 0xffe9a8, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      m.visible = false;
      m.frustumCulled = false;
      scene.add(m);
      this.tracers.push({ mesh: m, life: 0 });
    }
    const dg = new THREE.CircleGeometry(0.07, 8);
    const dm = new THREE.MeshBasicMaterial({ color: 0x0b0b0b, transparent: true, opacity: 0.75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    for (let i = 0; i < 50; i++) {
      const m = new THREE.Mesh(dg, dm);
      m.visible = false;
      scene.add(m);
      this.decals.push(m);
    }
    this.light = new THREE.PointLight(0xffaa55, 0, 25, 2);
    scene.add(this.light);
  }

  setScale(h: number) {
    const s = h / 720;
    this.sparks.mat.uniforms.uScale.value = s;
    this.smoke.mat.uniforms.uScale.value = s;
  }

  tracer(a: THREE.Vector3, b: THREE.Vector3, color = 0xffe9a8, width = 0.018) {
    const t = this.tracers[this.tIdx];
    this.tIdx = (this.tIdx + 1) % this.tracers.length;
    const len = a.distanceTo(b);
    if (len < 0.2) return;
    t.mesh.position.copy(a).add(b).multiplyScalar(0.5);
    t.mesh.lookAt(b);
    t.mesh.scale.set(width, width, len);
    (t.mesh.material as THREE.MeshBasicMaterial).color.setHex(color);
    (t.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
    t.mesh.visible = true;
    t.life = 0.07;
  }

  decal(p: THREE.Vector3, n: THREE.Vector3) {
    const m = this.decals[this.dIdx];
    this.dIdx = (this.dIdx + 1) % this.decals.length;
    m.position.copy(p).addScaledVector(n, 0.012);
    m.lookAt(p.x + n.x, p.y + n.y, p.z + n.z);
    m.visible = true;
  }

  spark(p: THREE.Vector3, n: THREE.Vector3, count = 6) {
    for (let i = 0; i < count; i++) {
      const sp = 2 + this.rnd() * 5;
      this.sparks.emit(p.x, p.y, p.z, n.x * sp + (this.rnd() - 0.5) * 3, n.y * sp + this.rnd() * 2, n.z * sp + (this.rnd() - 0.5) * 3, 0.25 + this.rnd() * 0.2, 0.08, 1, 0.8, 0.4, 14);
    }
    this.smoke.emit(p.x, p.y, p.z, n.x * 0.5, n.y * 0.5 + 0.4, n.z * 0.5, 0.5, 0.18, 0.65, 0.62, 0.58, 0, 2.5, 0.5);
  }

  blood(p: THREE.Vector3, dir: THREE.Vector3, count = 8) {
    for (let i = 0; i < count; i++) {
      const sp = 1 + this.rnd() * 3;
      this.smoke.emit(p.x, p.y, p.z, -dir.x * sp + (this.rnd() - 0.5) * 2, this.rnd() * 2, -dir.z * sp + (this.rnd() - 0.5) * 2, 0.45 + this.rnd() * 0.3, 0.1 + this.rnd() * 0.06, 0.7, 0.05, 0.05, 9, 0.5, 0.95);
    }
  }

  muzzleSmoke(p: THREE.Vector3, d: THREE.Vector3) {
    this.smoke.emit(p.x, p.y, p.z, d.x * 1.5, d.y * 1.5 + 0.3, d.z * 1.5, 0.5, 0.1, 0.8, 0.8, 0.8, 0, 3, 0.35);
  }

  explosion(p: THREE.Vector3, radius: number) {
    const fire = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 10), new THREE.MeshBasicMaterial({ color: 0xff9b3a, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
    fire.position.copy(p);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.8, 1, 24), new THREE.MeshBasicMaterial({ color: 0xffd9a0, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
    ring.position.copy(p);
    ring.position.y = Math.max(0.1, p.y * 0.2 + 0.1);
    ring.rotation.x = -Math.PI / 2;
    this.scene.add(fire, ring);
    this.booms.push({ fire, ring, t: 0, r: radius });
    for (let i = 0; i < 40; i++) {
      const a = this.rnd() * Math.PI * 2;
      const e = (this.rnd() - 0.2) * 1.4;
      const sp = 2 + this.rnd() * radius * 1.6;
      this.sparks.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * sp, e * sp + 3, Math.sin(a) * sp, 0.5 + this.rnd() * 0.6, 0.28, 1, 0.55 + this.rnd() * 0.3, 0.15, 6);
    }
    for (let i = 0; i < 26; i++) {
      const a = this.rnd() * Math.PI * 2;
      const sp = 1 + this.rnd() * 4;
      const g = 0.25 + this.rnd() * 0.2;
      this.smoke.emit(p.x, p.y + 0.5, p.z, Math.cos(a) * sp, 1 + this.rnd() * 3, Math.sin(a) * sp, 1.4 + this.rnd() * 1.2, 0.9, g, g, g, -0.5, 3.5, 0.6);
    }
    this.light.position.copy(p);
    this.light.position.y += 1;
    this.light.intensity = 40;
    this.lightT = 0.35;
  }

  flash(p: THREE.Vector3) {
    if (this.lightT > 0.1) return;
    this.light.position.copy(p);
    this.light.color.setHex(0xffc27a);
    this.light.intensity = 6;
    this.lightT = 0.05;
  }

  update(dt: number) {
    this.sparks.update(dt);
    this.smoke.update(dt);
    for (const t of this.tracers) {
      if (t.life > 0) {
        t.life -= dt;
        (t.mesh.material as THREE.MeshBasicMaterial).opacity = Math.max(0, t.life / 0.07) * 0.9;
        if (t.life <= 0) t.mesh.visible = false;
      }
    }
    for (let i = this.booms.length - 1; i >= 0; i--) {
      const b = this.booms[i];
      b.t += dt;
      const k = b.t / 0.45;
      if (k >= 1) {
        this.scene.remove(b.fire, b.ring);
        b.fire.geometry.dispose();
        (b.fire.material as THREE.Material).dispose();
        b.ring.geometry.dispose();
        (b.ring.material as THREE.Material).dispose();
        this.booms.splice(i, 1);
        continue;
      }
      const e = 1 - Math.pow(1 - k, 3);
      b.fire.scale.setScalar(0.4 + e * b.r * 0.55);
      (b.fire.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.95;
      b.ring.scale.setScalar(0.5 + e * b.r * 1.2);
      (b.ring.material as THREE.MeshBasicMaterial).opacity = (1 - k) * 0.7;
    }
    if (this.lightT > 0) {
      this.lightT -= dt;
      this.light.intensity *= Math.pow(0.001, dt / 0.35);
      if (this.lightT <= 0) this.light.intensity = 0;
    }
  }
}

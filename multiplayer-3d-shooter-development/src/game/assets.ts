import * as THREE from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { WeaponDef } from "@/lib/weapons";

const loader = new GLTFLoader();
const cache = new Map<string, Promise<GLTF | null>>();

export function loadGLB(url: string): Promise<GLTF | null> {
  let p = cache.get(url);
  if (!p) {
    p = loader.loadAsync(url).catch(() => null);
    cache.set(url, p);
  }
  return p;
}

export function makeEnv(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pm = new THREE.PMREMGenerator(renderer);
  const env = pm.fromScene(new RoomEnvironment(), 0.04).texture;
  pm.dispose();
  return env;
}

function tuneGun(root: THREE.Object3D) {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    mats.forEach((mat) => {
      const s = mat as THREE.MeshStandardMaterial;
      if (!s.isMeshStandardMaterial || s.userData.tuned) return;
      s.userData.tuned = true;
      const lum = s.color.r * 0.3 + s.color.g * 0.59 + s.color.b * 0.11;
      if (lum < 0.35) {
        s.metalness = 0.85;
        s.roughness = 0.3;
      } else {
        s.metalness = 0.4;
        s.roughness = 0.48;
      }
      s.envMapIntensity = 1.3;
    });
  });
}

export interface GunModel {
  group: THREE.Group;
  muzzle: THREE.Vector3;
  size: THREE.Vector3;
}

function fallbackGun(def: WeaponDef): THREE.Object3D {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2b2f36, metalness: 0.8, roughness: 0.35 });
  const L = def.len;
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.1, L * 0.6), mat);
  body.position.set(0, 0, L * 0.1);
  const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, L * 0.5, 10), mat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.02, -L * 0.25);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.14, 0.06), mat);
  grip.position.set(0, -0.11, L * 0.2);
  g.add(body, barrel, grip);
  return g;
}

/** Builds a gun whose muzzle points to -Z, centered at origin, sized to def.len. */
export async function makeGun(def: WeaponDef): Promise<GunModel> {
  const gltf = await loadGLB(`/models/guns/${def.model}.glb`);
  const wrap = new THREE.Group();
  const inner = new THREE.Group();
  wrap.add(inner);
  let m: THREE.Object3D;
  if (gltf) {
    if (!gltf.scene.userData.tuned) {
      tuneGun(gltf.scene);
      gltf.scene.userData.tuned = true;
    }
    m = SkeletonUtils.clone(gltf.scene);
    m.rotation.y = def.fwd === "x" ? Math.PI / 2 : Math.PI;
  } else {
    m = fallbackGun(def);
  }
  inner.add(m);
  wrap.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrap);
  const size = box.getSize(new THREE.Vector3());
  if (gltf) {
    const s = def.len / Math.max(size.z, 0.0001);
    m.scale.setScalar(s);
    wrap.updateMatrixWorld(true);
    box.setFromObject(wrap);
    box.getSize(size);
  }
  const c = box.getCenter(new THREE.Vector3());
  m.position.sub(c);
  m.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) mesh.frustumCulled = false;
  });
  const muzzle = new THREE.Vector3(0, size.y * 0.2, -size.z / 2 - 0.01);
  return { group: wrap, muzzle, size };
}

export interface CharRig {
  root: THREE.Group;
  height: number;
  play(name: "idle" | "walk" | "run", timeScale?: number): void;
  update(dt: number): void;
  setColorBoost(c: number): void;
}

export async function makeCharacter(opts: { tint?: number; height?: number }): Promise<CharRig> {
  const gltf = await loadGLB("/models/chars/soldier.glb");
  const targetH = opts.height ?? 1.8;
  const root = new THREE.Group();
  if (!gltf) {
    const mat = new THREE.MeshStandardMaterial({ color: opts.tint ?? 0x5577aa, roughness: 0.7 });
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.28), mat);
    torso.position.y = 1.15;
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 10), new THREE.MeshStandardMaterial({ color: 0xd9b08c }));
    head.position.y = 1.65;
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.8, 0.26), new THREE.MeshStandardMaterial({ color: 0x333a44 }));
    legs.position.y = 0.4;
    root.add(torso, head, legs);
    return { root, height: targetH, play() {}, update() {}, setColorBoost() {} };
  }
  const model = SkeletonUtils.clone(gltf.scene);
  const wrap = new THREE.Group();
  wrap.add(model);
  root.add(wrap);
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const h = box.max.y - box.min.y;
  const s = h > 0.05 && h < 100 ? targetH / h : 1;
  wrap.scale.setScalar(s);
  const tint = opts.tint !== undefined ? new THREE.Color(opts.tint) : null;
  const mats: THREE.MeshStandardMaterial[] = [];
  model.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    const arr = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const cloned = arr.map((mm) => {
      const c = (mm as THREE.MeshStandardMaterial).clone();
      if (tint && c.color) c.color.multiply(tint);
      c.envMapIntensity = 0.8;
      mats.push(c);
      return c;
    });
    mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0];
  });
  const mixer = new THREE.AnimationMixer(model);
  const actions: Record<string, THREE.AnimationAction> = {};
  for (const clip of gltf.animations) {
    const key = clip.name.toLowerCase();
    if (key === "idle" || key === "walk" || key === "run") actions[key] = mixer.clipAction(clip);
  }
  let cur = "";
  const rig: CharRig = {
    root,
    height: targetH,
    play(name, timeScale = 1) {
      const a = actions[name];
      if (!a) return;
      a.timeScale = timeScale;
      if (cur === name) return;
      const prev = actions[cur];
      a.reset().fadeIn(0.18).play();
      if (prev) prev.fadeOut(0.18);
      cur = name;
    },
    update(dt) {
      mixer.update(dt);
    },
    setColorBoost(c) {
      const col = new THREE.Color(c);
      mats.forEach((m) => {
        m.emissive = col;
        m.emissiveIntensity = 0.5;
      });
    },
  };
  rig.play("idle");
  return rig;
}

export function makeTextSprite(text: string, color = "#ffffff", fontPx = 44): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const g = c.getContext("2d")!;
  g.font = `bold ${fontPx}px sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineWidth = 8;
  g.strokeStyle = "rgba(0,0,0,0.8)";
  g.strokeText(text, 128, 34);
  g.fillStyle = color;
  g.fillText(text, 128, 34);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sp.scale.set(1.6, 0.4, 1);
  sp.renderOrder = 10;
  return sp;
}

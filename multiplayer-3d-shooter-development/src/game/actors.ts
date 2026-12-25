import * as THREE from "three";
import { makeCharacter, makeGun, makeTextSprite, type CharRig } from "./assets";
import { lineOfSight, moveBody, rayWorld, type Body } from "./physics";
import type { MapData } from "./mapBuilder";
import { WEAPON_MAP } from "@/lib/weapons";

export type ActorKind = "player" | "soldier" | "heavy" | "sniperBot" | "zombie" | "runner" | "boss" | "dummy" | "objective";

export interface KindStats {
  hp: number;
  speed: number;
  dmg: number;
  fireInt: number;
  acc: number;
  range: number;
  scale: number;
  tint: number;
  melee: boolean;
  gun: string | null;
  reward: number;
  label: string;
}

export const KINDS: Record<string, KindStats> = {
  soldier: { hp: 80, speed: 3.7, dmg: 7, fireInt: 0.14, acc: 0.5, range: 48, scale: 1, tint: 0xffb8a8, melee: false, gun: "raven", reward: 60, label: "ทหารรับจ้าง" },
  heavy: { hp: 240, speed: 2.5, dmg: 9, fireInt: 0.1, acc: 0.45, range: 40, scale: 1.12, tint: 0x8d93a0, melee: false, gun: "titan", reward: 140, label: "ทหารหนัก" },
  sniperBot: { hp: 60, speed: 2.4, dmg: 24, fireInt: 2.0, acc: 0.65, range: 85, scale: 1, tint: 0xa89870, melee: false, gun: "longshot", reward: 90, label: "สไนเปอร์" },
  zombie: { hp: 75, speed: 2.2, dmg: 13, fireInt: 1.0, acc: 1, range: 1.7, scale: 1, tint: 0x86b783, melee: true, gun: null, reward: 40, label: "ผู้ติดเชื้อ" },
  runner: { hp: 45, speed: 5.3, dmg: 8, fireInt: 0.7, acc: 1, range: 1.7, scale: 0.96, tint: 0xd8a89c, melee: true, gun: null, reward: 55, label: "ผู้ติดเชื้อสายพุ่ง" },
  boss: { hp: 1800, speed: 3.1, dmg: 12, fireInt: 0.09, acc: 0.6, range: 50, scale: 1.45, tint: 0xff6a4a, melee: false, gun: "titan", reward: 1000, label: "แบล็กวูลฟ์" },
  dummy: { hp: 120, speed: 0, dmg: 0, fireInt: 99, acc: 0, range: 0, scale: 1, tint: 0xffa040, melee: false, gun: null, reward: 0, label: "เป้าซ้อม" },
  objective: { hp: 350, speed: 0, dmg: 0, fireInt: 99, acc: 0, range: 0, scale: 1, tint: 0xffffff, melee: false, gun: null, reward: 0, label: "เป้าหมาย" },
};

export interface Actor {
  id: string;
  name: string;
  kind: ActorKind;
  remote: boolean;
  isBot: boolean;
  human: boolean;
  team: number;
  body: Body;
  yaw: number;
  pitch: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  group: THREE.Group;
  holder: THREE.Group;
  rig: CharRig | null;
  gunId: string;
  tag: THREE.Sprite | null;
  radius: number;
  height: number;
  scale: number;
  noHead: boolean;
  speed: number;
  dmg: number;
  fireInt: number;
  acc: number;
  range: number;
  melee: boolean;
  stationary: boolean;
  tgt: string | null;
  tgtT: number;
  fireCd: number;
  burst: number;
  burstCd: number;
  strafe: number;
  strafeT: number;
  stuckT: number;
  lastX: number;
  lastZ: number;
  avoidT: number;
  avoidX: number;
  avoidZ: number;
  los: boolean;
  losT: number;
  wanderX: number;
  wanderZ: number;
  wanderT: number;
  anim: 0 | 1 | 2;
  deadT: number;
  respawnAt: number;
  k: number;
  d: number;
  tx: number;
  ty: number;
  tz: number;
  tyaw: number;
  seen: number;
  reward: number;
  lastDamager: string;
  lastWeapon: string;
  lunge: number;
  patrol: number;
  baseX: number;
  moving: boolean;
}

export function facingYaw(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

export function angleLerp(a: number, b: number, t: number): number {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * Math.min(1, t);
}

export interface CreateOpts {
  id: string;
  name: string;
  kind: ActorKind;
  team: number;
  x: number;
  y?: number;
  z: number;
  remote: boolean;
  isBot: boolean;
  human: boolean;
  gunId?: string;
  tint?: number;
  hpMul?: number;
  hp?: number;
  speedMul?: number;
  tag?: boolean;
  tagColor?: string;
}

export function createActor(scene: THREE.Scene, o: CreateOpts): Actor {
  const ks = KINDS[o.kind] ?? KINDS.soldier;
  const hp = o.hp ?? Math.round(ks.hp * (o.hpMul ?? 1));
  const group = new THREE.Group();
  const holder = new THREE.Group();
  group.add(holder);
  group.position.set(o.x, o.y ?? 0, o.z);
  scene.add(group);
  const isObj = o.kind === "objective";
  const a: Actor = {
    id: o.id,
    name: o.name,
    kind: o.kind,
    remote: o.remote,
    isBot: o.isBot,
    human: o.human,
    team: o.team,
    body: { x: o.x, y: o.y ?? 0, z: o.z, vx: 0, vy: 0, vz: 0, onGround: true },
    yaw: 0,
    pitch: 0,
    hp,
    maxHp: hp,
    alive: true,
    group,
    holder,
    rig: null,
    gunId: o.gunId ?? ks.gun ?? "",
    tag: null,
    radius: isObj ? 1.2 : 0.38 * ks.scale,
    height: isObj ? 2.4 : 1.8 * ks.scale,
    scale: ks.scale,
    noHead: isObj,
    speed: ks.speed * (o.speedMul ?? 1),
    dmg: ks.dmg,
    fireInt: ks.fireInt,
    acc: ks.acc,
    range: ks.range,
    melee: ks.melee,
    stationary: o.kind === "sniperBot" || o.kind === "dummy" || isObj,
    tgt: null,
    tgtT: 0,
    fireCd: 0.5 + Math.random(),
    burst: 0,
    burstCd: 0.5 + Math.random(),
    strafe: Math.random() < 0.5 ? -1 : 1,
    strafeT: 1,
    stuckT: 0,
    lastX: o.x,
    lastZ: o.z,
    avoidT: 0,
    avoidX: 0,
    avoidZ: 0,
    los: false,
    losT: 0,
    wanderX: o.x,
    wanderZ: o.z,
    wanderT: 0,
    anim: 0,
    deadT: 0,
    respawnAt: 0,
    k: 0,
    d: 0,
    tx: o.x,
    ty: o.y ?? 0,
    tz: o.z,
    tyaw: 0,
    seen: 0,
    reward: ks.reward,
    lastDamager: "",
    lastWeapon: "",
    lunge: 0,
    patrol: 0,
    baseX: o.x,
    moving: false,
  };

  if (isObj) {
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b323c, metalness: 0.8, roughness: 0.35 });
    const core = new THREE.MeshStandardMaterial({ color: 0x220a00, emissive: 0xff7a1a, emissiveIntensity: 2.4 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.8, 2.2), metal);
    base.position.y = 0.4;
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 1.6, 12), metal);
    tower.position.y = 1.6;
    const orb = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), core);
    orb.position.y = 2.7;
    const beam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.25, 0.25, 60, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff8a2a, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    beam.position.y = 30;
    [base, tower, orb].forEach((m) => (m.castShadow = true));
    holder.add(base, tower, orb, beam);
    return a;
  }

  void makeCharacter({ tint: o.tint ?? ks.tint, height: 1.8 }).then((rig) => {
    rig.root.rotation.y = Math.PI;
    rig.root.scale.setScalar(ks.scale);
    holder.add(rig.root);
    a.rig = rig;
    rig.play(a.anim === 2 ? "run" : a.anim === 1 ? "walk" : "idle");
  });
  const gid = a.gunId;
  if (gid && WEAPON_MAP[gid]) {
    void makeGun(WEAPON_MAP[gid]).then((gm) => {
      gm.group.scale.setScalar(ks.scale);
      gm.group.position.set(0.18 * ks.scale, 1.18 * ks.scale, -0.32 * ks.scale);
      holder.add(gm.group);
    });
  }
  if (o.tag) {
    const tag = makeTextSprite(o.name, o.tagColor ?? "#ffffff");
    tag.position.y = a.height + 0.5;
    group.add(tag);
    a.tag = tag;
  }
  return a;
}

export function disposeActor(scene: THREE.Scene, a: Actor) {
  scene.remove(a.group);
  a.group.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && a.kind === "objective") {
      m.geometry.dispose();
    }
    if ((o as THREE.Sprite).isSprite) {
      const sm = (o as THREE.Sprite).material;
      sm.map?.dispose();
      sm.dispose();
    }
  });
}

export function updateActorVisual(a: Actor, dt: number) {
  a.group.position.set(a.body.x, a.body.y, a.body.z);
  a.group.rotation.y = a.yaw;
  if (a.kind === "objective") {
    a.holder.rotation.y += dt * 0.5;
    a.holder.visible = a.alive || a.deadT < 1.2;
    if (!a.alive) a.holder.scale.setScalar(Math.max(0.01, 1 - a.deadT / 1.2));
    return;
  }
  if (a.rig) {
    if (a.alive) {
      const name = a.anim === 2 ? "run" : a.anim === 1 ? "walk" : "idle";
      a.rig.play(name, name === "walk" && a.melee ? 0.85 : 1);
    }
    a.rig.update(dt);
  }
  if (a.alive) {
    a.holder.rotation.x = 0;
    if (a.lunge > 0) {
      a.lunge -= dt;
      a.holder.position.z = -Math.sin((a.lunge / 0.25) * Math.PI) * 0.35;
    } else a.holder.position.z = 0;
  } else {
    a.deadT += dt;
    a.holder.rotation.x = Math.min(1, a.deadT / 0.45) * (Math.PI / 2) * 0.98;
    if (a.deadT > 3.2) a.holder.position.y = -(a.deadT - 3.2) * 0.8;
    if (a.tag) a.tag.visible = false;
  }
}

// ---------------- AI ----------------
export interface Combatant {
  id: string;
  team: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  alive: boolean;
  isLocal: boolean;
  actor: Actor | null;
}

export interface AIHost {
  map: MapData;
  accMul: number;
  combatants(): Combatant[];
  isEnemy(a: { id: string; team: number }, b: { id: string; team: number }): boolean;
  botFire(a: Actor, t: Combatant, hit: boolean): void;
  botMelee(a: Actor, t: Combatant): void;
}

export function updateBot(h: AIHost, a: Actor, dt: number) {
  if (!a.alive || a.remote) return;
  if (a.kind === "dummy") {
    a.moving = false;
    if (a.patrol > 0) {
      a.seen += dt;
      const nx = a.baseX + Math.sin(a.seen * 0.6) * a.patrol;
      a.body.vx = (nx - a.body.x) / Math.max(dt, 0.001);
      a.body.x = nx;
      a.anim = 1;
    } else a.anim = 0;
    return;
  }
  if (a.kind === "objective") return;
  a.fireCd -= dt;
  a.tgtT -= dt;
  a.losT -= dt;
  const cols = h.map.colliders;
  let t: Combatant | null = null;
  const all = h.combatants();
  if (a.tgt) {
    t = all.find((c) => c.id === a.tgt && c.alive) ?? null;
  }
  if (a.tgtT <= 0 || !t) {
    a.tgtT = 0.5 + Math.random() * 0.4;
    let best = 1e9;
    t = null;
    const sight = a.melee ? 400 : 90;
    for (const c of all) {
      if (!c.alive || !h.isEnemy(a, c)) continue;
      const d = Math.hypot(c.x - a.body.x, c.z - a.body.z);
      if (d < best && d < sight) {
        best = d;
        t = c;
      }
    }
    a.tgt = t ? t.id : null;
  }
  const eyeY = a.body.y + a.height * 0.85;
  let wantX = 0;
  let wantZ = 0;
  let speedMul = 1;
  let faceX = 0;
  let faceZ = 0;
  let hasFace = false;

  if (t) {
    const dx = t.x - a.body.x;
    const dz = t.z - a.body.z;
    const dist = Math.hypot(dx, dz) || 0.001;
    const ux = dx / dist;
    const uz = dz / dist;
    faceX = ux;
    faceZ = uz;
    hasFace = true;
    if (a.melee) {
      if (dist > 1.25) {
        wantX = ux;
        wantZ = uz;
      }
      if (dist < a.range && a.fireCd <= 0) {
        a.fireCd = a.fireInt * (0.9 + Math.random() * 0.3);
        a.lunge = 0.25;
        h.botMelee(a, t);
      }
    } else {
      if (a.losT <= 0) {
        a.losT = 0.25;
        a.los = lineOfSight(cols, a.body.x, eyeY, a.body.z, t.x, t.y + 1.3, t.z);
      }
      const pref = a.range * 0.45;
      if (!a.los || dist > a.range * 0.85) {
        if (!(a.stationary && a.los)) {
          wantX = ux;
          wantZ = uz;
          speedMul = a.stationary ? 0.6 : 1;
        }
      } else if (dist < Math.min(pref * 0.5, 9) && !a.stationary) {
        wantX = -ux;
        wantZ = -uz;
        speedMul = 0.7;
      } else if (!a.stationary) {
        a.strafeT -= dt;
        if (a.strafeT <= 0) {
          a.strafeT = 1 + Math.random() * 2;
          a.strafe = Math.random() < 0.5 ? -1 : 1;
        }
        wantX = -uz * a.strafe;
        wantZ = ux * a.strafe;
        speedMul = 0.6;
      }
      // shooting
      if (a.los && dist < a.range) {
        if (a.burst > 0) {
          if (a.fireCd <= 0) {
            a.fireCd = a.fireInt;
            a.burst--;
            const moving = Math.hypot(t.vx, t.vz) > 1;
            let p = a.acc * h.accMul * (1.05 - dist / (a.range * 1.3)) * (moving ? 0.75 : 1);
            p = Math.max(0.05, Math.min(0.92, p));
            h.botFire(a, t, Math.random() < p);
            if (a.burst === 0) a.burstCd = a.kind === "sniperBot" ? 1.2 : 0.5 + Math.random() * 0.9;
          }
        } else {
          a.burstCd -= dt;
          if (a.burstCd <= 0) a.burst = a.kind === "heavy" || a.kind === "boss" ? 6 + Math.floor(Math.random() * 8) : a.kind === "sniperBot" ? 1 : 3 + Math.floor(Math.random() * 4);
        }
      }
    }
  } else {
    // wander
    a.wanderT -= dt;
    const d = Math.hypot(a.wanderX - a.body.x, a.wanderZ - a.body.z);
    if (a.wanderT <= 0 || d < 1.5) {
      a.wanderT = 4 + Math.random() * 4;
      const p = h.map.free[Math.floor(Math.random() * h.map.free.length)];
      if (p) {
        a.wanderX = p.x;
        a.wanderZ = p.z;
      }
    }
    if (d > 1) {
      wantX = (a.wanderX - a.body.x) / d;
      wantZ = (a.wanderZ - a.body.z) / d;
      speedMul = 0.55;
    }
  }

  // obstacle avoidance
  let mx = wantX;
  let mz = wantZ;
  const want = Math.hypot(mx, mz) > 0.01;
  if (want) {
    a.stuckT += dt;
    if (a.stuckT > 0.5) {
      const moved = Math.hypot(a.body.x - a.lastX, a.body.z - a.lastZ);
      if (moved < a.speed * 0.5 * 0.35) {
        const s = Math.random() < 0.5 ? 1 : -1;
        a.avoidX = -mz * s;
        a.avoidZ = mx * s;
        a.avoidT = 0.9;
      }
      a.lastX = a.body.x;
      a.lastZ = a.body.z;
      a.stuckT = 0;
    }
    if (a.avoidT > 0) {
      a.avoidT -= dt;
      mx = a.avoidX;
      mz = a.avoidZ;
    } else if (rayWorld(cols, a.body.x, 0.9, a.body.z, mx, 0, mz, 1.8) >= 0) {
      const angs = [0.8, -0.8, 1.6, -1.6, 2.4];
      for (const ang of angs) {
        const c = Math.cos(ang);
        const s = Math.sin(ang);
        const rx = mx * c - mz * s;
        const rz = mx * s + mz * c;
        if (rayWorld(cols, a.body.x, 0.9, a.body.z, rx, 0, rz, 1.8) < 0) {
          mx = rx;
          mz = rz;
          break;
        }
      }
    }
  }
  const sp = a.speed * speedMul;
  a.body.vx = mx * sp;
  a.body.vz = mz * sp;
  a.moving = want;
  moveBody(a.body, dt, a.radius, a.height, cols, h.map.size - 0.6);
  a.anim = !want ? 0 : sp > 3.3 ? 2 : 1;
  const fx = hasFace && !a.melee ? faceX : want ? mx : faceX;
  const fz = hasFace && !a.melee ? faceZ : want ? mz : faceZ;
  if (Math.abs(fx) + Math.abs(fz) > 0.01) a.yaw = angleLerp(a.yaw, facingYaw(fx, fz), dt * 9);
}

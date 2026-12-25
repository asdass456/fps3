import * as THREE from "three";
import { buildMap, type MapData } from "./mapBuilder";
import { Fx } from "./fx";
import { Sfx } from "./audio";
import { makeEnv, makeGun, type GunModel } from "./assets";
import {
  createActor, disposeActor, updateActorVisual, updateBot, facingYaw, KINDS,
  type Actor, type ActorKind, type Combatant, type AIHost,
} from "./actors";
import { moveBody, rayWorld, worldHit, raySphere, rayCylinderY, type Body } from "./physics";
import { WEAPON_MAP, type WeaponDef } from "@/lib/weapons";
import { MAP_MAP, DIFF_MAP, type ModeId } from "@/lib/maps";
import type { FeedItem, GameOptions, HudState, MatchResult, RoomInfo, ScoreRow } from "./types";
import { setupMode, updateMode, type ModeRt } from "./modes";

interface WS {
  def: WeaponDef;
  mag: number;
  reserve: number;
  model: GunModel | null;
  view: THREE.Group | null;
  flash: THREE.Group | null;
}

interface Proj {
  kind: "grenade" | "rocket";
  mesh: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  radius: number;
  dmg: number;
  wid: string;
}

interface Pickup {
  mesh: THREE.Mesh;
  type: "hp" | "ammo" | "armor";
  x: number;
  z: number;
  active: boolean;
  respawn: number;
  ttl: number;
  y: number;
}

interface ScoreEntry {
  id: string;
  name: string;
  team: number;
  k: number;
  d: number;
  bot: boolean;
}

const BOT_NAMES = ["Alpha", "Bravo", "Cobra", "Delta", "Echo", "Falcon", "Ghost", "Hawk", "Ivy", "Jade", "Kilo", "Lynx", "Mako", "Nova", "Onyx", "Pike", "Raven", "Sable", "Tango", "Viper"];

export class Game implements AIHost {
  opts: GameOptions;
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(80, 1, 0.05, 700);
  viewScene = new THREE.Scene();
  viewCam = new THREE.PerspectiveCamera(58, 1, 0.02, 10);
  mount = new THREE.Group();
  map!: MapData;
  fx!: Fx;
  sfx = new Sfx();
  disposed = false;
  running = false;
  paused = true;
  ended = false;
  time = 0;
  quality: string;
  shadows: boolean;
  raf = 0;
  lastT = 0;
  hudT = 0;
  fpsAcc = 0;
  fpsN = 0;
  fps = 60;

  mode: ModeId;
  diff = DIFF_MAP.normal;
  accMul = 1;
  dmgMul = 1;
  online = false;
  isHost = true;
  roomInfo: RoomInfo | null = null;
  rt: ModeRt | null = null;

  input = {
    keys: new Set<string>(),
    moveX: 0, moveY: 0, fire: false, ads: false, lookDX: 0, lookDY: 0,
    jumpQ: false, reloadQ: false, grenadeQ: false, swapQ: false, selectQ: -1, crouch: false, sprint: false, scores: false,
  };

  player = {
    id: "", name: "", team: 0,
    body: { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, onGround: true } as Body,
    yaw: 0, pitch: 0, hp: 100, maxHp: 100, armor: 0, alive: true, crouch: false, eyeH: 1.62,
    invuln: 0, lastHurt: -99, respawnAt: 0, recoilDebt: 0, kick: 0, bobT: 0, stepT: 0, adsT: 0, sprintT: 0,
    k: 0, d: 0, hs: 0, streak: 0, points: 0, grenades: 3, shake: 0, bloom: 0, deathPitch: 0,
  };
  weapons: WS[] = [];
  cur = 0;
  pendingSlot = -1;
  switchT = 0;
  reloadT = 0;
  reloadTotal = 1;
  reloadStage = 0;
  nextFire = 0;
  flashT = 0;
  trigger = false;
  spreadPx = 20;

  actors = new Map<string, Actor>();
  projs: Proj[] = [];
  pickups: Pickup[] = [];
  scores = new Map<string, ScoreEntry>();
  teamScore: [number, number] = [0, 0];
  feed: (FeedItem & { until: number })[] = [];
  feedId = 0;
  notice: { text: string; kind: string; id: number; until: number } | null = null;
  noticeId = 0;
  hitDirs: { ang: number; id: number; until: number }[] = [];
  hitDirId = 0;
  objectiveText = "";
  subText = "";
  waveNo = 0;
  enemiesLeft = 0;
  matchStart = 0;
  kills0 = 0;
  radar: HTMLCanvasElement | null = null;
  botSeq = 0;
  muzzleFlashTex: THREE.Texture | null = null;

  // net
  netTimer: ReturnType<typeof setInterval> | null = null;
  netBusy = false;
  netQueue: Record<string, unknown>[] = [];
  netCursor = 0;
  ping = 0;
  lastNetOk = 0;

  private onKeyDown = (e: KeyboardEvent) => this.keyDown(e);
  private onKeyUp = (e: KeyboardEvent) => this.keyUp(e);
  compat = false;
  private lockTimer: ReturnType<typeof setTimeout> | null = null;
  private onMouseMove = (e: MouseEvent) => {
    if (document.pointerLockElement === this.renderer.domElement || (this.compat && !this.paused && e.buttons)) {
      this.input.lookDX += e.movementX;
      this.input.lookDY += e.movementY;
    }
  };
  private onMouseDown = (e: MouseEvent) => {
    if (document.pointerLockElement !== this.renderer.domElement && !(this.compat && !this.paused)) return;
    if (e.button === 0) this.input.fire = true;
    if (e.button === 2) this.input.ads = true;
  };
  private onMouseUp = (e: MouseEvent) => {
    if (e.button === 0) this.input.fire = false;
    if (e.button === 2) this.input.ads = false;
  };
  private onWheel = (e: WheelEvent) => {
    if (document.pointerLockElement !== this.renderer.domElement && !(this.compat && !this.paused)) return;
    this.input.selectQ = (this.cur + (e.deltaY > 0 ? 1 : 2)) % 3;
  };
  private onLockChange = () => {
    const locked = document.pointerLockElement === this.renderer.domElement;
    if (locked) this.compat = false;
    if (!locked) {
      this.input.fire = false;
      this.input.ads = false;
      this.input.keys.clear();
    }
    this.opts.cb.onLock(locked);
  };
  private onCtx = (e: Event) => e.preventDefault();
  private ro: ResizeObserver | null = null;

  constructor(opts: GameOptions) {
    this.opts = opts;
    this.mode = opts.mode;
    this.quality = opts.settings.quality;
    this.shadows = this.quality !== "low";
  }

  // ------------------------------------------------------------ init
  async init() {
    const o = this.opts;
    const st = o.settings;
    const canvas = document.createElement("canvas");
    canvas.style.cssText = "width:100%;height:100%;display:block;touch-action:none;outline:none";
    o.container.appendChild(canvas);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: !o.touch && this.quality !== "low", powerPreference: "high-performance" });
    this.renderer.shadowMap.enabled = this.shadows;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.autoClear = false;
    const maxPR = this.quality === "high" ? 2 : this.quality === "medium" ? 1.5 : 1;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxPR));
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(o.container);

    const env = makeEnv(this.renderer);
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.55;
    this.viewScene.environment = env;
    this.viewScene.environmentIntensity = 0.9;
    const vl = new THREE.DirectionalLight(0xffffff, 1.8);
    vl.position.set(0.6, 1, 0.8);
    this.viewScene.add(vl, new THREE.HemisphereLight(0xcfe3ff, 0x443322, 0.7));
    this.viewScene.add(this.viewCam);
    this.viewScene.add(this.mount);
    this.scene.add(this.camera);

    const mdef = MAP_MAP[o.map] ?? MAP_MAP.harbor;
    this.map = buildMap(this.scene, mdef, this.shadows);
    this.fx = new Fx(this.scene, this.quality);
    this.fx.setScale(this.renderer.domElement.height);
    this.diff = DIFF_MAP[o.difficulty] ?? DIFF_MAP.normal;
    this.accMul = this.diff.acc;
    this.dmgMul = this.diff.dmg;

    // flash texture
    const fc = document.createElement("canvas");
    fc.width = fc.height = 64;
    const fg = fc.getContext("2d")!;
    const grd = fg.createRadialGradient(32, 32, 1, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,230,1)");
    grd.addColorStop(0.3, "rgba(255,190,90,0.9)");
    grd.addColorStop(1, "rgba(255,120,20,0)");
    fg.fillStyle = grd;
    fg.fillRect(0, 0, 64, 64);
    this.muzzleFlashTex = new THREE.CanvasTexture(fc);

    // player
    const p = this.player;
    p.id = o.playerId;
    p.name = o.playerName;
    this.online = !!o.room;
    this.roomInfo = o.room?.info ?? null;
    this.isHost = !o.room || o.room.info.hostId === o.playerId;
    if (o.room) {
      const me = o.room.info.players.find((x) => x.id === o.playerId);
      p.team = o.mode === "tdm" ? me?.team ?? 0 : o.mode === "ffa" ? 100 : 0;
    } else p.team = o.mode === "ffa" ? 100 : 0;
    this.ensureScore(p.id, p.name, p.team, false);

    // weapons
    const ids = o.loadout.length ? o.loadout : ["raven", "p9", "hornet"];
    for (let i = 0; i < 3; i++) {
      const def = WEAPON_MAP[ids[i] ?? ids[0]] ?? WEAPON_MAP.p9;
      this.weapons.push({ def, mag: def.mag, reserve: def.reserve, model: null, view: null, flash: null });
    }
    await Promise.all(this.weapons.map((w) => this.buildView(w)));
    if (this.disposed) return;
    this.cur = 0;
    this.mountWeapon();

    this.spawnPickups();
    setupMode(this);
    this.respawnPlayer(true);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("mousemove", this.onMouseMove);
    window.addEventListener("mousedown", this.onMouseDown);
    window.addEventListener("mouseup", this.onMouseUp);
    window.addEventListener("wheel", this.onWheel, { passive: true });
    canvas.addEventListener("contextmenu", this.onCtx);
    document.addEventListener("pointerlockchange", this.onLockChange);

    if (this.online) {
      this.netTimer = setInterval(() => void this.netTick(), 100);
    }
    this.matchStart = this.time;
    this.running = true;
    this.lastT = performance.now();
    this.renderer.setAnimationLoop(() => this.frame());
    o.cb.onReady();
  }

  resize() {
    const c = this.opts.container;
    const w = Math.max(2, c.clientWidth);
    const h = Math.max(2, c.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.viewCam.aspect = w / h;
    this.viewCam.updateProjectionMatrix();
    this.fx?.setScale(this.renderer.domElement.height);
  }

  requestLock() {
    this.sfx.init();
    this.sfx.setVolume(this.opts.settings.volume);
    if (!this.opts.touch) {
      try {
        const r = this.renderer.domElement.requestPointerLock() as unknown as Promise<void> | undefined;
        if (r && typeof r.catch === "function") r.catch(() => {});
      } catch {
        /* ignore */
      }
      // fallback for embedded frames where pointer lock is blocked: play with click-and-drag aiming
      if (this.lockTimer) clearTimeout(this.lockTimer);
      this.lockTimer = setTimeout(() => {
        if (!this.disposed && document.pointerLockElement !== this.renderer.domElement) {
          this.compat = true;
          this.opts.cb.onLock(true);
        }
      }, 700);
    }
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) {
      this.input.fire = false;
      this.input.ads = false;
    }
  }

  applySettings() {
    this.sfx.setVolume(this.opts.settings.volume);
  }

  dispose() {
    this.disposed = true;
    this.running = false;
    if (this.lockTimer) clearTimeout(this.lockTimer);
    if (this.netTimer) clearInterval(this.netTimer);
    if (this.online && this.roomInfo) {
      void fetch(`/api/rooms/${this.roomInfo.code}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "noop", pid: this.player.id }), keepalive: true }).catch(() => {});
    }
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("mousemove", this.onMouseMove);
    window.removeEventListener("mousedown", this.onMouseDown);
    window.removeEventListener("mouseup", this.onMouseUp);
    window.removeEventListener("wheel", this.onWheel);
    document.removeEventListener("pointerlockchange", this.onLockChange);
    this.ro?.disconnect();
    if (this.renderer) {
      this.renderer.setAnimationLoop(null);
      if (document.pointerLockElement === this.renderer.domElement) document.exitPointerLock();
      this.renderer.dispose();
      this.renderer.domElement.remove();
    }
  }

  // ------------------------------------------------------------ input
  keyDown(e: KeyboardEvent) {
    if (this.paused) return;
    const c = e.code;
    if (["Space", "Tab", "ArrowUp", "ArrowDown"].includes(c)) e.preventDefault();
    if (e.repeat) return;
    this.input.keys.add(c);
    if (c === "Space") this.input.jumpQ = true;
    else if (c === "KeyR") this.input.reloadQ = true;
    else if (c === "KeyG") this.input.grenadeQ = true;
    else if (c === "KeyQ") this.input.swapQ = true;
    else if (c === "Digit1") this.input.selectQ = 0;
    else if (c === "Digit2") this.input.selectQ = 1;
    else if (c === "Digit3") this.input.selectQ = 2;
    else if (c === "Tab") this.input.scores = true;
  }
  keyUp(e: KeyboardEvent) {
    this.input.keys.delete(e.code);
    if (e.code === "Tab") this.input.scores = false;
  }
  // touch helpers
  touchLook(dx: number, dy: number) {
    this.input.lookDX += dx;
    this.input.lookDY += dy;
  }
  press(k: "jump" | "reload" | "grenade" | "swap" | "crouch") {
    if (k === "jump") this.input.jumpQ = true;
    else if (k === "reload") this.input.reloadQ = true;
    else if (k === "grenade") this.input.grenadeQ = true;
    else if (k === "swap") this.input.swapQ = true;
    else if (k === "crouch") this.input.crouch = !this.input.crouch;
  }

  // ------------------------------------------------------------ viewmodel
  async buildView(w: WS) {
    const gm = await makeGun(w.def);
    w.model = gm;
    const view = new THREE.Group();
    view.add(gm.group);
    const L = w.def.len;
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x3c4a3b, roughness: 0.9 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.7 });
    const arm = (a: THREE.Vector3, b: THREE.Vector3, r: number) => {
      const len = a.distanceTo(b);
      const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.2, len, 10), sleeve);
      m.position.copy(a).add(b).multiplyScalar(0.5);
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return m;
    };
    const hand = (v: THREE.Vector3, endOff: THREE.Vector3) => {
      const g = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), glove);
      g.position.copy(v);
      g.scale.set(1, 0.9, 1.3);
      view.add(g);
      view.add(arm(v.clone(), v.clone().add(endOff), 0.036));
    };
    const [gx, gy] = w.def.grip;
    hand(new THREE.Vector3(0, gy * L, -gx * L), new THREE.Vector3(0.1, -0.3, 0.5));
    if (w.def.support) {
      const [sx, sy] = w.def.support;
      hand(new THREE.Vector3(0, sy * L, -sx * L), new THREE.Vector3(-0.16, -0.3, 0.42));
    }
    // muzzle flash
    const flash = new THREE.Group();
    const fm = new THREE.MeshBasicMaterial({ map: this.muzzleFlashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const p1 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), fm);
    const p2 = p1.clone();
    p2.rotation.z = Math.PI / 4;
    const p3 = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), fm);
    p3.rotation.y = Math.PI / 2;
    flash.add(p1, p2, p3);
    flash.position.copy(gm.muzzle);
    flash.visible = false;
    view.add(flash);
    w.flash = flash;
    w.view = view;
  }

  mountWeapon() {
    this.mount.clear();
    const w = this.weapons[this.cur];
    if (w.view) this.mount.add(w.view);
  }

  // ------------------------------------------------------------ scoring helpers
  ensureScore(id: string, name: string, team: number, bot: boolean) {
    let s = this.scores.get(id);
    if (!s) {
      s = { id, name, team, k: 0, d: 0, bot };
      this.scores.set(id, s);
    } else {
      s.name = name;
      s.team = team;
    }
    return s;
  }

  nameOf(id: string): string {
    if (id === this.player.id) return this.player.name;
    return this.scores.get(id)?.name ?? this.actors.get(id)?.name ?? "???";
  }
  teamOf(id: string): number {
    if (id === this.player.id) return this.player.team;
    return this.scores.get(id)?.team ?? this.actors.get(id)?.team ?? 0;
  }
  teamColor(team: number): string {
    if (this.mode === "ffa") return "#fbbf24";
    return team === 0 ? "#60a5fa" : "#f87171";
  }

  say(text: string, kind = "info", dur = 3) {
    this.notice = { text, kind, id: ++this.noticeId, until: this.time + dur };
  }

  // ------------------------------------------------------------ AIHost
  isEnemy(a: { id: string; team: number }, b: { id: string; team: number }): boolean {
    if (a.id === b.id) return false;
    if (this.mode === "ffa") return true;
    return a.team !== b.team;
  }

  combatants(): Combatant[] {
    const out: Combatant[] = [];
    const p = this.player;
    out.push({ id: p.id, team: p.team, x: p.body.x, y: p.body.y, z: p.body.z, vx: p.body.vx, vz: p.body.vz, alive: p.alive, isLocal: true, actor: null });
    for (const a of this.actors.values()) {
      if (a.kind === "dummy" || a.kind === "objective") continue;
      out.push({ id: a.id, team: a.team, x: a.body.x, y: a.body.y, z: a.body.z, vx: a.body.vx, vz: a.body.vz, alive: a.alive, isLocal: false, actor: a });
    }
    return out;
  }

  muzzleOf(a: Actor, out: THREE.Vector3) {
    const fx = -Math.sin(a.yaw);
    const fz = -Math.cos(a.yaw);
    out.set(a.body.x + fx * 0.8 * a.scale + -fz * 0.15, a.body.y + 1.3 * a.scale, a.body.z + fz * 0.8 * a.scale + fx * 0.15);
    return out;
  }

  botFire(a: Actor, t: Combatant, hit: boolean) {
    const from = this.muzzleOf(a, new THREE.Vector3());
    const to = new THREE.Vector3(t.x, t.y + 1.25, t.z);
    if (!hit) {
      to.x += (Math.random() - 0.5) * 2.4;
      to.y += (Math.random() - 0.5) * 1.6;
      to.z += (Math.random() - 0.5) * 2.4;
    }
    const dir = to.clone().sub(from).normalize();
    const end = to.clone().addScaledVector(dir, hit ? 0 : 6);
    this.fx.tracer(from, end, a.kind === "boss" ? 0xff7755 : 0xffd27a, 0.02);
    this.fx.flash(from);
    const camD = from.distanceTo(this.camera.position);
    const wdef = WEAPON_MAP[a.gunId];
    this.sfx.shoot(wdef?.type ?? "rifle", Math.max(0.12, 0.8 - camD / 70), this.panTo(from));
    if (this.online) this.netQueue.push({ t: "shot", w: a.gunId, ox: r2(from.x), oy: r2(from.y), oz: r2(from.z), hx: r2(end.x), hy: r2(end.y), hz: r2(end.z) });
    if (!hit) return;
    const dmg = a.dmg * this.dmgMul;
    this.hurtCombatant(t, dmg, a.body.x, a.body.z, a.id, a.gunId, false);
  }

  botMelee(a: Actor, t: Combatant) {
    this.hurtCombatant(t, a.dmg * this.dmgMul, a.body.x, a.body.z, a.id, "claw", false);
    this.sfx.zombie(this.panTo(new THREE.Vector3(a.body.x, 1, a.body.z)), Math.hypot(a.body.x - this.player.body.x, a.body.z - this.player.body.z));
  }

  hurtCombatant(t: Combatant, dmg: number, ax: number, az: number, srcId: string, wid: string, hs: boolean) {
    if (t.isLocal) {
      this.hurtPlayer(dmg, ax, az, srcId, wid, hs);
    } else if (t.actor) {
      const a = t.actor;
      if (a.remote && !a.isBot) {
        this.netQueue.push({ t: "dmg", to: a.id, d: Math.round(dmg), hs, w: wid, src: srcId, ax: r2(ax), az: r2(az) });
      } else if (!a.remote) {
        this.damageActor(a, dmg, hs, wid, srcId);
      }
    }
  }

  panTo(p: THREE.Vector3): number {
    const v = p.clone().sub(this.camera.position);
    const right = new THREE.Vector3(Math.cos(this.player.yaw), 0, -Math.sin(this.player.yaw));
    const l = v.length() || 1;
    return v.dot(right) / l;
  }

  // ------------------------------------------------------------ spawning
  newBotId() {
    return "b" + ++this.botSeq;
  }

  spawnBot(kind: ActorKind, o: { team: number; x: number; z: number; name?: string; id?: string; tag?: boolean; hp?: number; gun?: string; speedMul?: number }): Actor {
    const ks = KINDS[kind];
    const id = o.id ?? this.newBotId();
    const name = o.name ?? ks.label;
    const pvp = this.mode === "tdm" || this.mode === "ffa";
    const a = createActor(this.scene, {
      id, name, kind, team: o.team, x: o.x, z: o.z, remote: false, isBot: true, human: false,
      gunId: o.gun, hpMul: pvp ? 1.25 * this.diff.hp : this.diff.hp, hp: o.hp,
      tint: pvp ? (o.team === 0 ? 0x9bb8ff : o.team === 1 ? 0xff9b9b : 0xffd89b) : undefined,
      tag: o.tag, tagColor: this.teamColor(o.team), speedMul: o.speedMul,
    });
    if (pvp) {
      a.dmg = 8;
      a.speed = 4.0;
      a.maxHp = a.hp = Math.round(100 * this.diff.hp);
    }
    this.actors.set(id, a);
    this.ensureScore(id, name, o.team, true);
    const target = this.nearestHuman(o.x, o.z);
    if (target) a.yaw = facingYaw(target.x - o.x, target.z - o.z);
    return a;
  }

  nearestHuman(x: number, z: number) {
    let best: { x: number; z: number } | null = null;
    let bd = 1e9;
    const p = this.player;
    if (p.alive) {
      best = p.body;
      bd = Math.hypot(p.body.x - x, p.body.z - z);
    }
    for (const a of this.actors.values()) {
      if (a.human && a.alive) {
        const d = Math.hypot(a.body.x - x, a.body.z - z);
        if (d < bd) {
          bd = d;
          best = a.body;
        }
      }
    }
    return best;
  }

  farSpawn(minDist = 24): { x: number; z: number } {
    const humans: { x: number; z: number }[] = [];
    if (this.player.alive) humans.push(this.player.body);
    for (const a of this.actors.values()) if (a.human && a.alive) humans.push(a.body);
    const pts = this.map.free.concat(this.map.spawnsB, this.map.spawnsA);
    let best = pts[0];
    let bd = -1;
    for (let i = 0; i < 14; i++) {
      const p = pts[Math.floor(Math.random() * pts.length)];
      if (!p) continue;
      const d = humans.length ? Math.min(...humans.map((h) => Math.hypot(h.x - p.x, h.z - p.z))) : 99;
      if (d >= minDist) return { x: p.x, z: p.z };
      if (d > bd) {
        bd = d;
        best = p;
      }
    }
    return { x: best?.x ?? 0, z: best?.z ?? 0 };
  }

  teamSpawn(team: number): { x: number; z: number } {
    const list = this.mode === "ffa" ? this.map.spawnsA.concat(this.map.spawnsB, this.map.free) : team === 1 ? this.map.spawnsB : this.map.spawnsA;
    const enemies: { x: number; z: number }[] = [];
    const p = this.player;
    if (p.alive && p.team !== team) enemies.push(p.body);
    for (const a of this.actors.values()) if (a.alive && (this.mode === "ffa" || a.team !== team)) enemies.push(a.body);
    let best = list[0];
    let bd = -1;
    for (let i = 0; i < 8; i++) {
      const s = list[Math.floor(Math.random() * list.length)];
      if (!s) continue;
      const d = enemies.length ? Math.min(...enemies.map((e) => Math.hypot(e.x - s.x, e.z - s.z))) : 50;
      if (d > bd) {
        bd = d;
        best = s;
      }
    }
    return { x: best?.x ?? 0, z: best?.z ?? 0 };
  }

  respawnPlayer(first = false) {
    const p = this.player;
    const sp = this.mode === "tdm" || this.mode === "ffa" ? this.teamSpawn(p.team) : this.mode === "range" ? { x: 0, z: -this.map.size + 6 } : this.map.spawnsA[Math.floor(Math.random() * this.map.spawnsA.length)] ?? { x: 0, z: -this.map.size + 5 };
    p.body.x = sp.x;
    p.body.z = sp.z;
    p.body.y = 0;
    p.body.vx = p.body.vy = p.body.vz = 0;
    p.yaw = facingYaw(-p.body.x, -p.body.z);
    p.pitch = 0;
    p.hp = p.maxHp;
    p.armor = first && this.mode !== "range" ? 25 : 0;
    p.alive = true;
    p.invuln = 2;
    p.grenades = 3;
    p.deathPitch = 0;
    for (const w of this.weapons) {
      w.mag = w.def.mag;
      w.reserve = w.def.reserve;
    }
    this.reloadT = 0;
    this.cur = 0;
    this.mountWeapon();
    if (!first) this.say("เกิดใหม่แล้ว!", "info", 1.5);
  }

  // ------------------------------------------------------------ damage
  hurtPlayer(dmg: number, ax: number, az: number, srcId: string, wid: string, hs: boolean) {
    const p = this.player;
    if (!p.alive || p.invuln > 0 || this.ended) return;
    if (this.mode === "range") return;
    const absorbed = Math.min(p.armor, dmg * 0.5);
    p.armor -= absorbed;
    p.hp -= dmg - absorbed;
    p.lastHurt = this.time;
    p.shake = Math.min(1, p.shake + dmg / 60);
    this.sfx.hurt();
    this.opts.cb.onFx("hurt");
    const ang = Math.atan2(ax - p.body.x, -(az - p.body.z)); // world bearing: 0 = -z
    const rel = ((ang + p.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    this.hitDirs.push({ ang: (rel * 180) / Math.PI, id: ++this.hitDirId, until: this.time + 1.2 });
    if (this.hitDirs.length > 4) this.hitDirs.shift();
    if (p.hp <= 0) this.killPlayer(srcId, wid, hs);
  }

  killPlayer(srcId: string, wid: string, hs: boolean) {
    const p = this.player;
    p.hp = 0;
    p.alive = false;
    p.d++;
    p.streak = 0;
    p.respawnAt = this.time + 3;
    this.input.fire = false;
    this.input.ads = false;
    this.reloadT = 0;
    const ev = { t: "kill", by: srcId, bn: this.nameOf(srcId), bt: this.teamOf(srcId), v: p.id, vn: p.name, vt: p.team, w: wid, hs };
    this.handleKill(ev, true);
    if (this.online) this.netQueue.push(ev);
  }

  damageActor(a: Actor, dmg: number, head: boolean, wid: string, srcId: string) {
    if (!a.alive || this.ended) return;
    if (a.remote) {
      // predictive; authority is the owner
      if (a.isBot) this.netQueue.push({ t: "bh", id: a.id, d: Math.round(dmg), hs: head, w: wid });
      else this.netQueue.push({ t: "dmg", to: a.id, d: Math.round(dmg), hs: head, w: wid, src: srcId, ax: r2(this.player.body.x), az: r2(this.player.body.z) });
      a.hp = Math.max(1, a.hp - dmg);
      return;
    }
    a.hp -= dmg;
    a.lastDamager = srcId;
    a.lastWeapon = wid;
    if (a.hp <= 0) this.killActor(a, srcId, wid, head);
  }

  killActor(a: Actor, srcId: string, wid: string, head: boolean) {
    a.alive = false;
    a.hp = 0;
    a.deadT = 0;
    a.body.vx = a.body.vz = 0;
    a.anim = 0;
    a.d++;
    a.respawnAt = this.time + 4;
    if (a.kind === "dummy") a.respawnAt = this.time + 2.5;
    if (a.kind === "objective") {
      this.fx.explosion(new THREE.Vector3(a.body.x, 1.5, a.body.z), 7);
      this.sfx.explosion(Math.hypot(a.body.x - this.player.body.x, a.body.z - this.player.body.z));
      if (this.online) this.netQueue.push({ t: "boom", x: r2(a.body.x), y: 1.5, z: r2(a.body.z), r: 7 });
    }
    const ev = { t: "kill", by: srcId, bn: this.nameOf(srcId), bt: this.teamOf(srcId), v: a.id, vn: a.name, vt: a.team, w: wid, hs: head };
    this.handleKill(ev, true);
    if (this.online) this.netQueue.push(ev);
    if (a.kind !== "dummy" && a.kind !== "objective" && Math.random() < 0.2 && (this.mode === "survival" || this.mode === "story")) {
      this.dropPickup(a.body.x, a.body.z);
    }
    if (a.kind === "boss") this.say("ล้มบอสสำเร็จ!", "good", 3);
  }

  handleKill(ev: Record<string, unknown>, local: boolean) {
    const by = String(ev.by);
    const v = String(ev.v);
    const me = this.player.id;
    const vs = this.scores.get(v) ?? this.ensureScore(v, String(ev.vn ?? "?"), Number(ev.vt ?? 0), v.startsWith("b"));
    vs.d++;
    const suicide = by === v;
    if (!suicide && by) {
      const ks = this.scores.get(by) ?? this.ensureScore(by, String(ev.bn ?? "?"), Number(ev.bt ?? 0), by.startsWith("b"));
      if (v !== "" && !(this.mode === "survival" || this.mode === "story") ) ks.k++;
      else if (this.scores.has(by) && !ks.bot) ks.k++;
      if (this.mode === "tdm") {
        const bt = Number(ev.bt ?? 0);
        if (bt === 0 || bt === 1) this.teamScore[bt]++;
      }
    }
    // local stats
    const p = this.player;
    if (by === me && !suicide) {
      p.k++;
      p.streak++;
      const victim = this.actors.get(v);
      const reward = victim?.reward ?? 100;
      p.points += reward + (ev.hs ? 25 : 0);
      if (ev.hs) p.hs++;
      this.sfx.kill();
      this.opts.cb.onFx("kill");
      if (p.streak >= 3 && p.streak % 3 === 0) this.say(`สังหารต่อเนื่อง x${p.streak}!`, "good", 2);
      if (this.mode !== "survival" && this.mode !== "story" && Math.random() < 0.3) this.dropPickup(victim?.body.x ?? p.body.x, victim?.body.z ?? p.body.z);
    }
    if (v === me && local === false) {
      /* victim handled in killPlayer */
    }
    this.feed.push({
      id: ++this.feedId,
      killer: suicide ? "" : String(ev.bn ?? this.nameOf(by)),
      victim: String(ev.vn ?? this.nameOf(v)),
      weapon: String(ev.w ?? ""),
      hs: !!ev.hs,
      kc: this.teamColor(Number(ev.bt ?? 0)),
      vc: this.teamColor(Number(ev.vt ?? 0)),
      mine: by === me || v === me,
      until: this.time + 6,
    });
    if (this.feed.length > 6) this.feed.shift();
    const victim = this.actors.get(v);
    if (victim && !local) {
      victim.alive = false;
      victim.deadT = 0;
    }
    if (this.rt) this.rt.onKill?.(by, v);
  }

  // ------------------------------------------------------------ shooting
  get w() {
    return this.weapons[this.cur];
  }

  currentSpread(): number {
    const def = this.w.def;
    const p = this.player;
    const moving = Math.hypot(p.body.vx, p.body.vz) > 1;
    let s = (p.adsT > 0.5 ? def.adsSpread : def.spread) * (moving ? 1.5 : 1) * (p.body.onGround ? 1 : 2.2) * (p.crouch ? 0.7 : 1) + p.bloom;
    if (this.input.fire && moving) s *= 1.1;
    return s;
  }

  tryFire() {
    const p = this.player;
    const w = this.w;
    if (!p.alive || this.switchT > 0 || this.reloadT > 0 || this.time < this.nextFire || this.ended) return;
    if (p.sprintT > 0.7 && !this.opts.touch) return;
    if (w.mag <= 0) {
      this.nextFire = this.time + 0.25;
      this.sfx.empty();
      if (w.reserve > 0) this.startReload();
      return;
    }
    const def = w.def;
    w.mag--;
    this.nextFire = this.time + 60 / def.rpm;
    const ads = p.adsT > 0.5;
    const kickDeg = def.recoil * (0.8 + Math.random() * 0.4) * (ads ? 0.65 : 1) * (p.crouch ? 0.8 : 1);
    const kick = (kickDeg * Math.PI) / 180;
    p.pitch += kick;
    p.recoilDebt += kick * 0.5;
    p.yaw += (Math.random() - 0.5) * kick * 0.9;
    p.kick = Math.min(1.6, p.kick + 0.5 + def.recoil * 0.07);
    p.bloom = Math.min(3, p.bloom + def.recoil * 0.18);
    this.flashT = 0.05;
    if (this.w.flash) {
      this.w.flash.visible = true;
      this.w.flash.rotation.z = Math.random() * 3;
      this.w.flash.scale.setScalar(0.7 + Math.random() * 0.6);
    }

    // origin & direction (sync camera with latest aim so the shot goes exactly where the crosshair points)
    const cam = this.camera;
    cam.rotation.set(p.pitch, p.yaw, 0, "YXZ");
    cam.position.set(p.body.x, p.body.y + p.eyeH, p.body.z);
    cam.updateMatrixWorld(true);
    const origin = new THREE.Vector3();
    cam.getWorldPosition(origin);
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(cam.quaternion);
    const muzzle = origin.clone().addScaledVector(fwd, 0.7).addScaledVector(right, 0.17 * (1 - p.adsT)).addScaledVector(up, -0.13 * (1 - p.adsT) - 0.02);
    this.fx.flash(muzzle);
    this.fx.muzzleSmoke(muzzle, fwd);
    this.sfx.shoot(def.type, 1, 0);
    const spread = (this.currentSpread() * Math.PI) / 180;

    if (def.type === "launcher") {
      const pm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 8), new THREE.MeshStandardMaterial({ color: 0x555d66, metalness: 0.6, roughness: 0.4, emissive: 0xff5500, emissiveIntensity: 0.6 }));
      pm.rotation.x = Math.PI / 2;
      const holder = new THREE.Group();
      holder.add(pm);
      holder.position.copy(muzzle);
      holder.lookAt(muzzle.clone().add(fwd));
      this.scene.add(holder);
      this.projs.push({ kind: "rocket", mesh: holder, pos: muzzle.clone(), vel: fwd.clone().multiplyScalar(48), life: 6, radius: def.splash?.radius ?? 6, dmg: def.splash?.damage ?? 160, wid: def.id });
      return;
    }

    let netHit: THREE.Vector3 | null = null;
    for (let i = 0; i < def.pellets; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * Math.tan(spread);
      const dir = fwd.clone().addScaledVector(right, Math.cos(ang) * r).addScaledVector(up, Math.sin(ang) * r).normalize();
      const hit = this.traceShot(origin, dir, def, muzzle);
      if (i === 0) netHit = hit;
    }
    if (this.online && netHit) this.netQueue.push({ t: "shot", w: def.id, ox: r2(muzzle.x), oy: r2(muzzle.y), oz: r2(muzzle.z), hx: r2(netHit.x), hy: r2(netHit.y), hz: r2(netHit.z) });
    if (w.mag === 0 && w.reserve > 0 && def.type !== "sniper") setTimeout(() => !this.disposed && this.w === w && this.startReload(), 200);
  }

  rayActor(o: THREE.Vector3, d: THREE.Vector3, a: Actor, maxT: number): { t: number; head: boolean } | null {
    const s = a.scale;
    let th = -1;
    if (!a.noHead) th = raySphere(o.x, o.y, o.z, d.x, d.y, d.z, a.body.x, a.body.y + 1.66 * s, a.body.z, 0.21 * s, maxT);
    const tb = rayCylinderY(o.x, o.y, o.z, d.x, d.y, d.z, a.body.x, a.body.z, a.body.y, a.body.y + (a.noHead ? a.height : 1.5 * s), a.radius, maxT);
    if (th >= 0 && (tb < 0 || th <= tb + 0.15)) return { t: th, head: true };
    if (tb >= 0) return { t: tb, head: false };
    return null;
  }

  traceShot(origin: THREE.Vector3, dir: THREE.Vector3, def: WeaponDef, muzzle: THREE.Vector3): THREE.Vector3 {
    const maxT = def.range * 1.3;
    let best = maxT;
    let hitActor: Actor | null = null;
    let head = false;
    let worldT = rayWorld(this.map.colliders, origin.x, origin.y, origin.z, dir.x, dir.y, dir.z, maxT);
    let nx = worldHit.nx;
    let ny = worldHit.ny;
    let nz = worldHit.nz;
    if (worldT >= 0) best = worldT;
    else worldT = -1;
    const me = this.player;
    for (const a of this.actors.values()) {
      if (!a.alive) continue;
      if (!this.isEnemy({ id: me.id, team: me.team }, a) && a.kind !== "dummy" && a.kind !== "objective") continue;
      const r = this.rayActor(origin, dir, a, best);
      if (r && r.t < best) {
        best = r.t;
        hitActor = a;
        head = r.head;
      }
    }
    const point = origin.clone().addScaledVector(dir, best);
    this.fx.tracer(muzzle, point, 0xffe9a8, def.pellets > 1 ? 0.01 : 0.016);
    if (hitActor) {
      let mult = 1;
      if (best > def.range * 0.55) mult = Math.max(0.4, 1 - ((best - def.range * 0.55) / (def.range * 0.6)) * 0.6);
      let dmg = def.damage * mult * (head ? (def.pellets > 1 ? 1.4 : 2.0) : 1);
      if (hitActor.kind === "objective") dmg *= 1.2;
      this.fx.blood(point, dir, head ? 10 : 6);
      if (hitActor.kind === "objective") this.fx.spark(point, dir.clone().negate(), 8);
      this.sfx.hit(head);
      this.opts.cb.onFx(head ? "headshot" : "hit");
      this.damageActor(hitActor, dmg, head, def.id, me.id);
    } else if (worldT >= 0) {
      const n = new THREE.Vector3(nx, ny, nz);
      this.fx.spark(point, n, 5);
      this.fx.decal(point, n);
    }
    return point;
  }

  startReload() {
    const w = this.w;
    if (this.reloadT > 0 || w.mag >= w.def.mag || w.reserve <= 0 || !this.player.alive) return;
    this.reloadT = w.def.reload;
    this.reloadTotal = w.def.reload;
    this.reloadStage = 0;
    this.sfx.reload(0);
  }

  finishReload() {
    const w = this.w;
    const need = w.def.mag - w.mag;
    const take = Math.min(need, w.reserve);
    w.mag += take;
    w.reserve -= take;
    this.sfx.reload(1);
  }

  switchTo(i: number) {
    if (i === this.cur || i < 0 || i > 2 || this.switchT > 0 || !this.player.alive) return;
    this.pendingSlot = i;
    this.switchT = 0.4;
    this.reloadT = 0;
    this.sfx.reload(0);
  }

  throwGrenade() {
    const p = this.player;
    if (!p.alive || p.grenades <= 0 || this.ended) return;
    p.grenades--;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const pos = this.camera.position.clone().addScaledVector(fwd, 0.6);
    pos.y -= 0.15;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), new THREE.MeshStandardMaterial({ color: 0x3d4a2e, metalness: 0.6, roughness: 0.5 }));
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const vel = fwd.clone().multiplyScalar(17);
    vel.y += 4;
    vel.x += p.body.vx * 0.5;
    vel.z += p.body.vz * 0.5;
    this.projs.push({ kind: "grenade", mesh, pos, vel, life: 2.1, radius: 6.5, dmg: 150, wid: "grenade" });
    this.sfx.jump();
  }

  explodeAt(pos: THREE.Vector3, radius: number, dmg: number, wid: string) {
    this.fx.explosion(pos, radius);
    const dist = pos.distanceTo(this.camera.position);
    this.sfx.explosion(dist);
    if (dist < 25) this.player.shake = Math.min(1, this.player.shake + (1 - dist / 25) * 0.9);
    if (this.online) this.netQueue.push({ t: "boom", x: r2(pos.x), y: r2(pos.y), z: r2(pos.z), r: radius });
    const me = this.player;
    for (const a of this.actors.values()) {
      if (!a.alive) continue;
      if (!this.isEnemy({ id: me.id, team: me.team }, a) && a.kind !== "dummy" && a.kind !== "objective") continue;
      const cx = a.body.x;
      const cy = a.body.y + a.height * 0.5;
      const cz = a.body.z;
      const d = Math.hypot(pos.x - cx, pos.y - cy, pos.z - cz);
      if (d < radius + a.radius) {
        const k = Math.max(0.25, 1 - d / (radius + a.radius));
        this.damageActor(a, dmg * k, false, wid, me.id);
        this.sfx.hit(false);
        this.opts.cb.onFx("hit");
      }
    }
    if (me.alive) {
      const d = Math.hypot(pos.x - me.body.x, pos.y - (me.body.y + 1), pos.z - me.body.z);
      if (d < radius) this.hurtPlayer(dmg * 0.5 * Math.max(0.2, 1 - d / radius), pos.x, pos.z, me.id, wid, false);
    }
  }

  updateProjs(dt: number) {
    const cols = this.map.colliders;
    for (let i = this.projs.length - 1; i >= 0; i--) {
      const p = this.projs[i];
      p.life -= dt;
      let boom = false;
      if (p.kind === "grenade") {
        p.vel.y -= 18 * dt;
        const prev = p.pos.clone();
        p.pos.addScaledVector(p.vel, dt);
        for (const c of cols) {
          if (p.pos.x > c.minX - 0.1 && p.pos.x < c.maxX + 0.1 && p.pos.y > c.minY - 0.1 && p.pos.y < c.maxY + 0.1 && p.pos.z > c.minZ - 0.1 && p.pos.z < c.maxZ + 0.1) {
            if (prev.x <= c.minX - 0.1 || prev.x >= c.maxX + 0.1) {
              p.vel.x *= -0.4;
              p.pos.x = prev.x;
            } else if (prev.z <= c.minZ - 0.1 || prev.z >= c.maxZ + 0.1) {
              p.vel.z *= -0.4;
              p.pos.z = prev.z;
            } else {
              p.vel.y *= -0.35;
              p.pos.y = prev.y;
            }
            p.vel.x *= 0.7;
            p.vel.z *= 0.7;
          }
        }
        if (p.pos.y < 0.1) {
          p.pos.y = 0.1;
          p.vel.y *= -0.35;
          p.vel.x *= 0.7;
          p.vel.z *= 0.7;
        }
        p.mesh.position.copy(p.pos);
        if (p.life <= 0) boom = true;
      } else {
        const step = p.vel.length() * dt;
        const dir = p.vel.clone().normalize();
        let t = rayWorld(cols, p.pos.x, p.pos.y, p.pos.z, dir.x, dir.y, dir.z, step);
        for (const a of this.actors.values()) {
          if (!a.alive || (!this.isEnemy({ id: this.player.id, team: this.player.team }, a) && a.kind !== "dummy" && a.kind !== "objective")) continue;
          const r = this.rayActor(p.pos, dir, a, step);
          if (r && (t < 0 || r.t < t)) t = r.t;
        }
        if (t >= 0) {
          p.pos.addScaledVector(dir, t);
          boom = true;
        } else p.pos.addScaledVector(p.vel, dt);
        p.mesh.position.copy(p.pos);
        this.fx.smoke.emit(p.pos.x, p.pos.y, p.pos.z, 0, 0.2, 0, 0.8, 0.22, 0.7, 0.7, 0.7, 0, 2.5, 0.5);
        this.fx.sparks.emit(p.pos.x, p.pos.y, p.pos.z, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, (Math.random() - 0.5) * 2, 0.2, 0.18, 1, 0.6, 0.2);
        if (p.life <= 0) boom = true;
      }
      if (boom) {
        this.explodeAt(p.pos, p.radius, p.dmg, p.wid);
        this.scene.remove(p.mesh);
        this.projs.splice(i, 1);
      }
    }
  }

  // ------------------------------------------------------------ pickups
  spawnPickups() {
    const types: Pickup["type"][] = ["hp", "ammo", "armor"];
    this.map.pickups.forEach((p, i) => {
      if (this.mode === "range") return;
      this.addPickup(types[i % 3], p.x, p.z, 0);
    });
  }

  addPickup(type: Pickup["type"], x: number, z: number, ttl: number) {
    const color = type === "hp" ? 0xff3b3b : type === "ammo" ? 0xffc83a : 0x3b9bff;
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.32, 0.42),
      new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.9, roughness: 0.4, metalness: 0.3 }),
    );
    mesh.position.set(x, 0.6, z);
    mesh.castShadow = false;
    this.scene.add(mesh);
    this.pickups.push({ mesh, type, x, z, active: true, respawn: 0, ttl, y: 0 });
  }

  dropPickup(x: number, z: number) {
    const r = Math.random();
    this.addPickup(r < 0.4 ? "hp" : r < 0.8 ? "ammo" : "armor", x, z, 25);
  }

  updatePickups(dt: number) {
    const p = this.player;
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const k = this.pickups[i];
      if (!k.active) {
        if (k.ttl === 0 && this.time >= k.respawn) {
          k.active = true;
          k.mesh.visible = true;
        }
        continue;
      }
      k.mesh.rotation.y += dt * 2;
      k.mesh.position.y = 0.6 + Math.sin(this.time * 3 + k.x) * 0.1;
      if (k.ttl > 0) {
        k.ttl -= dt;
        if (k.ttl <= 0) {
          this.scene.remove(k.mesh);
          this.pickups.splice(i, 1);
          continue;
        }
        k.mesh.visible = k.ttl > 5 || Math.floor(k.ttl * 5) % 2 === 0;
      }
      if (!p.alive) continue;
      if (Math.hypot(k.x - p.body.x, k.z - p.body.z) < 1.3) {
        let used = false;
        if (k.type === "hp" && p.hp < p.maxHp) {
          p.hp = Math.min(p.maxHp, p.hp + 45);
          used = true;
        } else if (k.type === "armor" && p.armor < 100) {
          p.armor = Math.min(100, p.armor + 50);
          used = true;
        } else if (k.type === "ammo") {
          for (const w of this.weapons) w.reserve = Math.min(w.def.reserve * 1.5, w.reserve + Math.ceil(w.def.reserve * 0.5));
          p.grenades = Math.min(5, p.grenades + 1);
          used = true;
        }
        if (used) {
          this.sfx.pickup();
          this.opts.cb.onFx("heal");
          if (k.ttl > 0) {
            this.scene.remove(k.mesh);
            this.pickups.splice(i, 1);
          } else {
            k.active = false;
            k.mesh.visible = false;
            k.respawn = this.time + 25;
          }
        }
      }
    }
  }

  // ------------------------------------------------------------ main loop
  frame() {
    if (this.disposed) return;
    const now = performance.now();
    let dt = (now - this.lastT) / 1000;
    this.lastT = now;
    dt = Math.min(0.05, Math.max(0.0001, dt));
    this.fpsAcc += dt;
    this.fpsN++;
    if (this.fpsAcc > 0.5) {
      this.fps = Math.round(this.fpsN / this.fpsAcc);
      this.fpsAcc = 0;
      this.fpsN = 0;
    }
    const sim = this.running && !(this.paused && !this.online);
    if (sim) this.update(dt);
    else this.fx.update(0);
    this.render();
  }

  update(dt: number) {
    this.time += dt;
    const p = this.player;
    this.updatePlayer(dt);
    this.updateWeapon(dt);
    if (this.isHost && !this.ended) {
      for (const a of this.actors.values()) {
        if (!a.remote) updateBot(this, a, dt);
      }
      this.updateRespawns();
    }
    this.updateRemote(dt);
    for (const a of this.actors.values()) {
      updateActorVisual(a, dt);
      if (!a.alive && a.deadT > 4.5 && (a.kind === "zombie" || a.kind === "runner" || a.kind === "soldier" || a.kind === "heavy" || a.kind === "sniperBot" || a.kind === "boss") && !(this.mode === "tdm" || this.mode === "ffa")) {
        this.removeActor(a);
      }
    }
    this.updateProjs(dt);
    this.updatePickups(dt);
    this.fx.update(dt);
    updateMode(this, dt);
    if (this.mode !== "range" && p.alive && this.time - p.lastHurt > 5 && p.hp < p.maxHp) p.hp = Math.min(p.maxHp, p.hp + 6 * dt);
    this.hudT -= dt;
    if (this.hudT <= 0) {
      this.hudT = 0.1;
      this.opts.cb.onHud(this.buildHud());
      this.drawRadar();
    }
  }

  removeActor(a: Actor) {
    disposeActor(this.scene, a);
    this.actors.delete(a.id);
  }

  updateRespawns() {
    if (this.mode !== "tdm" && this.mode !== "ffa" && this.mode !== "range") return;
    for (const a of this.actors.values()) {
      if (!a.alive && !a.remote && a.respawnAt > 0 && this.time >= a.respawnAt) {
        a.alive = true;
        a.hp = a.maxHp;
        a.deadT = 0;
        a.respawnAt = 0;
        a.holder.position.y = 0;
        a.holder.rotation.x = 0;
        a.tgt = null;
        if (a.kind === "dummy") {
          a.body.x = a.baseX;
        } else {
          const sp = this.teamSpawn(a.team);
          a.body.x = sp.x;
          a.body.z = sp.z;
          a.body.y = 0;
        }
        if (a.tag) a.tag.visible = true;
      }
    }
  }

  updatePlayer(dt: number) {
    const p = this.player;
    const inp = this.input;
    const st = this.opts.settings;
    const def = this.w.def;

    // look
    const adsK = 1 - p.adsT * (1 - 1 / def.zoom);
    let sens = 0.0022 * st.sens * (p.adsT > 0.5 ? st.adsSens + 0.3 : 1) * adsK;
    if (this.opts.touch) sens *= 1.15;
    if (p.alive) {
      p.yaw -= inp.lookDX * sens;
      p.pitch -= inp.lookDY * sens * (st.invertY ? -1 : 1);
      if (this.opts.touch && st.aimAssist && (inp.fire || inp.ads)) this.aimAssist(dt);
    }
    inp.lookDX = 0;
    inp.lookDY = 0;
    const lim = Math.PI / 2 - 0.02;
    p.pitch = Math.max(-lim, Math.min(lim, p.pitch));
    if (p.recoilDebt > 0) {
      const r = Math.min(p.recoilDebt, p.recoilDebt * 7 * dt + 0.0005);
      p.pitch -= r;
      p.recoilDebt -= r;
    }
    p.bloom = Math.max(0, p.bloom - 2.2 * dt);
    p.kick = Math.max(0, p.kick - dt * 9);
    p.shake = Math.max(0, p.shake - dt * 2.5);
    if (p.invuln > 0) p.invuln -= dt;

    if (!p.alive) {
      p.deathPitch = Math.min(1.2, p.deathPitch + dt * 2);
      p.body.vx = p.body.vz = 0;
      moveBody(p.body, dt, 0.35, 1.0, this.map.colliders, this.map.size - 0.5);
      if (this.time >= p.respawnAt && this.canRespawn()) {
        if (this.mode === "tdm" || this.mode === "ffa" || this.mode === "range" || (this.mode === "survival" && this.online && false)) this.respawnPlayer();
      }
      inp.jumpQ = inp.reloadQ = inp.grenadeQ = inp.swapQ = false;
      inp.selectQ = -1;
      return;
    }

    // movement
    const keys = inp.keys;
    let ix = (keys.has("KeyD") || keys.has("ArrowRight") ? 1 : 0) - (keys.has("KeyA") || keys.has("ArrowLeft") ? 1 : 0) + inp.moveX;
    let iy = (keys.has("KeyW") || keys.has("ArrowUp") ? 1 : 0) - (keys.has("KeyS") || keys.has("ArrowDown") ? 1 : 0) + inp.moveY;
    const il = Math.hypot(ix, iy);
    if (il > 1) {
      ix /= il;
      iy /= il;
    }
    const wantCrouch = keys.has("KeyC") || keys.has("ControlLeft") || inp.crouch;
    if (wantCrouch !== p.crouch) {
      if (!wantCrouch) {
        // check headroom
        p.crouch = false;
      } else p.crouch = true;
    }
    const sprintReq = (keys.has("ShiftLeft") || keys.has("ShiftRight") || inp.sprint || (this.opts.touch && iy > 0.85)) && iy > 0.3 && !p.crouch && p.adsT < 0.3;
    p.sprintT += ((sprintReq ? 1 : 0) - p.sprintT) * Math.min(1, dt * 8);
    const moveBase = 5.0 * def.speed * (p.crouch ? 0.55 : 1) * (1 + p.sprintT * 0.5) * (1 - p.adsT * 0.35);
    const sy = Math.sin(p.yaw);
    const cy = Math.cos(p.yaw);
    const wx = -sy * iy + cy * ix;
    const wz = -cy * iy - sy * ix;
    const tvx = wx * moveBase;
    const tvz = wz * moveBase;
    const k = p.body.onGround ? 14 : 2.2;
    p.body.vx += (tvx - p.body.vx) * Math.min(1, k * dt);
    p.body.vz += (tvz - p.body.vz) * Math.min(1, k * dt);
    if (inp.jumpQ && p.body.onGround) {
      p.body.vy = 7.4;
      p.body.onGround = false;
      this.sfx.jump();
    }
    inp.jumpQ = false;
    const h = p.crouch ? 1.2 : 1.75;
    moveBody(p.body, dt, 0.35, h, this.map.colliders, this.map.size - 0.5);
    p.eyeH += ((p.crouch ? 1.1 : 1.62) - p.eyeH) * Math.min(1, dt * 12);

    const spd = Math.hypot(p.body.vx, p.body.vz);
    if (p.body.onGround && spd > 0.8) {
      p.bobT += dt * (6 + spd * 0.9);
      p.stepT -= dt * spd;
      if (p.stepT <= 0) {
        p.stepT = 2.3;
        this.sfx.step(p.sprintT > 0.5);
      }
    }

    // ads
    const wantAds = inp.ads && this.reloadT <= 0 && this.switchT <= 0 && p.sprintT < 0.5;
    p.adsT += ((wantAds ? 1 : 0) - p.adsT) * Math.min(1, dt * (def.scope ? 9 : 12));
    p.adsT = Math.max(0, Math.min(1, p.adsT));

    // actions
    if (inp.reloadQ) this.startReload();
    inp.reloadQ = false;
    if (inp.grenadeQ) this.throwGrenade();
    inp.grenadeQ = false;
    if (inp.swapQ) {
      const next = this.cur === 0 ? 1 : 0;
      this.switchTo(next);
    }
    inp.swapQ = false;
    if (inp.selectQ >= 0) this.switchTo(inp.selectQ);
    inp.selectQ = -1;

    if (inp.fire) {
      if (def.auto || !this.trigger) this.tryFire();
      this.trigger = true;
    } else this.trigger = false;
  }

  canRespawn(): boolean {
    return true;
  }

  aimAssist(dt: number) {
    const p = this.player;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    let best: Actor | null = null;
    let ba = 0.1;
    for (const a of this.actors.values()) {
      if (!a.alive || !this.isEnemy({ id: p.id, team: p.team }, a)) continue;
      const to = new THREE.Vector3(a.body.x, a.body.y + 1.3, a.body.z).sub(this.camera.position);
      const dist = to.length();
      if (dist > 60) continue;
      to.normalize();
      const ang = Math.acos(Math.min(1, fwd.dot(to)));
      if (ang < ba) {
        ba = ang;
        best = a;
      }
    }
    if (!best) return;
    const to = new THREE.Vector3(best.body.x, best.body.y + 1.35, best.body.z).sub(this.camera.position);
    const ty = Math.atan2(-to.x, -to.z);
    const tp = Math.atan2(to.y, Math.hypot(to.x, to.z));
    let dy = ty - p.yaw;
    dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    p.yaw += dy * Math.min(1, dt * 3.5);
    p.pitch += (tp - p.pitch) * Math.min(1, dt * 3.5);
  }

  updateWeapon(dt: number) {
    const w = this.w;
    if (this.reloadT > 0) {
      this.reloadT -= dt;
      if (this.reloadT <= 0) {
        this.reloadT = 0;
        this.finishReload();
      }
    }
    if (this.switchT > 0) {
      this.switchT -= dt;
      if (this.switchT <= 0.2 && this.pendingSlot >= 0) {
        this.cur = this.pendingSlot;
        this.pendingSlot = -1;
        this.mountWeapon();
      }
      if (this.switchT < 0) this.switchT = 0;
    }
    if (this.flashT > 0) {
      this.flashT -= dt;
      if (this.flashT <= 0 && w.flash) w.flash.visible = false;
    }
  }

  updateRemote(dt: number) {
    for (const a of this.actors.values()) {
      if (!a.remote) continue;
      const k = Math.min(1, dt * 12);
      if (Math.hypot(a.tx - a.body.x, a.tz - a.body.z) > 8) {
        a.body.x = a.tx;
        a.body.z = a.tz;
      } else {
        a.body.x += (a.tx - a.body.x) * k;
        a.body.z += (a.tz - a.body.z) * k;
      }
      a.body.y += (a.ty - a.body.y) * k;
      let dy = a.tyaw - a.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      a.yaw += dy * Math.min(1, dt * 14);
    }
  }

  // ------------------------------------------------------------ render
  render() {
    const p = this.player;
    const cam = this.camera;
    const st = this.opts.settings;
    const ads = p.adsT;
    const def = this.w.def;
    const fov = st.fov / (1 + ads * (def.zoom - 1)) + p.sprintT * 4;
    if (Math.abs(cam.fov - fov) > 0.05) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    const bobY = Math.sin(p.bobT * 2) * 0.025 * (1 - ads) * Math.min(1, Math.hypot(p.body.vx, p.body.vz) / 4);
    const bobX = Math.cos(p.bobT) * 0.018 * (1 - ads) * Math.min(1, Math.hypot(p.body.vx, p.body.vz) / 4);
    const shake = p.shake * 0.05;
    const eye = p.alive ? p.eyeH : Math.max(0.3, p.eyeH - p.deathPitch * 1.2);
    cam.position.set(p.body.x + bobX * Math.cos(p.yaw) + (Math.random() - 0.5) * shake, p.body.y + eye + bobY + (Math.random() - 0.5) * shake, p.body.z - bobX * Math.sin(p.yaw) + (Math.random() - 0.5) * shake);
    const roll = !p.alive ? p.deathPitch * 0.6 : 0;
    cam.rotation.set(p.pitch, p.yaw, roll, "YXZ");
    // sky & sun follow
    this.map.sky.position.copy(cam.position);
    const sun = this.map.sun;
    sun.position.set(p.body.x + 45, 75, p.body.z + 28);
    sun.target.position.set(p.body.x, 0, p.body.z);
    sun.target.updateMatrixWorld();

    // viewmodel transform
    const w = this.w;
    const L = def.len;
    const size = w.model?.size;
    const sy = size ? size.y : 0.2;
    const VS = 0.78;
    if (w.view && w.view.scale.x !== VS) w.view.scale.setScalar(VS);
    const adsY = -0.035 - sy * VS * 0.34;
    const hipX = 0.16;
    const hipY = adsY - 0.09;
    const zc = -0.38 - L * VS * 0.45;
    const m = this.mount;
    const swing = Math.hypot(p.body.vx, p.body.vz) / 5;
    let px = hipX * (1 - ads) + Math.sin(p.bobT) * 0.008 * swing * (1 - ads * 0.8);
    let py = hipY + (adsY - hipY) * ads + Math.abs(Math.cos(p.bobT)) * -0.008 * swing * (1 - ads * 0.8);
    let pz = zc + p.kick * 0.045;
    let rx = p.kick * 0.045;
    let ry = 0;
    let rz = 0;
    if (this.reloadT > 0) {
      const prog = 1 - this.reloadT / this.reloadTotal;
      const dip = Math.sin(prog * Math.PI);
      py -= dip * 0.16;
      rx -= dip * 0.55;
      rz += dip * 0.35;
      px -= dip * 0.04;
    }
    if (this.switchT > 0) {
      const t = 1 - this.switchT / 0.4;
      const low = Math.sin(t * Math.PI);
      py -= low * 0.35;
      rx -= low * 0.6;
    }
    if (p.sprintT > 0.05) {
      px -= p.sprintT * 0.08;
      py -= p.sprintT * 0.04;
      ry += p.sprintT * 0.55;
      rx -= p.sprintT * 0.2;
    }
    if (!p.alive) py -= 0.5;
    m.position.set(px, py, pz);
    m.rotation.set(rx, ry, rz);
    const showGun = !(def.scope && ads > 0.85) && p.alive;
    m.visible = showGun;

    // crosshair spread in px
    const spreadDeg = this.currentSpread() + (st.crosshair.dynamic ? 0 : 0);
    const h = this.renderer.domElement.clientHeight || 700;
    this.spreadPx = (Math.tan((spreadDeg * Math.PI) / 180) / Math.tan((cam.fov * Math.PI) / 360)) * (h / 2);

    // remote name tags visibility etc. handled in actors
    this.renderer.clear();
    this.renderer.render(this.scene, cam);
    if (showGun || this.flashT > 0) {
      this.renderer.clearDepth();
      this.renderer.render(this.viewScene, this.viewCam);
    }
  }

  // ------------------------------------------------------------ HUD
  buildHud(): HudState {
    const p = this.player;
    const w = this.w;
    const rows: ScoreRow[] = [];
    for (const s of this.scores.values()) {
      if ((this.mode === "survival" || this.mode === "story") && s.bot) continue;
      rows.push({ id: s.id, name: s.name, team: s.team, k: s.id === p.id ? p.k : s.k, d: s.id === p.id ? p.d : s.d, me: s.id === p.id, bot: s.bot });
    }
    rows.sort((a, b) => b.k - a.k || a.d - b.d);
    this.feed = this.feed.filter((f) => f.until > this.time);
    let boss: HudState["boss"] = null;
    for (const a of this.actors.values()) {
      if (a.kind === "boss" && a.alive) boss = { name: a.name, hp: Math.max(0, a.hp), max: a.maxHp };
    }
    this.hitDirs = this.hitDirs.filter((d) => d.until > this.time);
    const rem = this.rt?.timeLeft;
    const t = rem !== undefined && rem >= 0 ? rem : this.time - this.matchStart;
    const mm = Math.floor(t / 60);
    const ss = Math.floor(t % 60);
    return {
      hp: Math.ceil(p.hp),
      maxHp: p.maxHp,
      armor: Math.ceil(p.armor),
      weaponName: w.def.name,
      weaponType: w.def.typeTh,
      mag: w.mag,
      reserve: w.reserve,
      reloading: this.reloadT > 0 ? 1 - this.reloadT / this.reloadTotal : 0,
      slot: this.cur,
      slots: this.weapons.map((x) => ({ id: x.def.id, name: x.def.name, mag: x.mag, reserve: x.reserve })),
      grenades: p.grenades,
      objective: this.objectiveText,
      sub: this.subText,
      timer: `${mm}:${String(ss).padStart(2, "0")}`,
      wave: this.waveNo,
      left: this.enemiesLeft,
      teamScore: [this.teamScore[0], this.teamScore[1]],
      scores: rows,
      feed: this.feed.map((f) => ({ id: f.id, killer: f.killer, victim: f.victim, weapon: f.weapon, hs: f.hs, kc: f.kc, vc: f.vc, mine: f.mine })),
      streak: p.streak,
      points: p.points,
      kills: p.k,
      deaths: p.d,
      headshots: p.hs,
      scope: !!w.def.scope && p.adsT > 0.85 && p.alive,
      ads: p.adsT > 0.5,
      dead: !p.alive,
      respawn: p.alive ? 0 : Math.max(0, Math.ceil(p.respawnAt - this.time)),
      notice: this.notice && this.notice.until > this.time ? { text: this.notice.text, kind: this.notice.kind, id: this.notice.id } : null,
      boss,
      fps: this.fps,
      mode: this.mode,
      lowAmmo: w.mag <= Math.max(1, Math.floor(w.def.mag * 0.25)),
      net: this.online ? { host: this.isHost, players: this.actors.size, ping: this.ping } : null,
      hitDirs: this.hitDirs.map((d) => ({ ang: d.ang, id: d.id })),
    };
  }

  drawRadar() {
    const c = this.radar;
    if (!c) return;
    const g = c.getContext("2d");
    if (!g) return;
    const W = c.width;
    const R = W / 2;
    const range = 45;
    const p = this.player;
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "rgba(8,14,22,0.72)";
    g.fillRect(0, 0, W, W);
    g.strokeStyle = "rgba(120,200,255,0.18)";
    g.lineWidth = 1;
    for (const f of [0.33, 0.66]) {
      g.beginPath();
      g.arc(R, R, R * f, 0, Math.PI * 2);
      g.stroke();
    }
    g.beginPath();
    g.moveTo(R, 0);
    g.lineTo(R, W);
    g.moveTo(0, R);
    g.lineTo(W, R);
    g.stroke();
    const proj = (x: number, z: number) => {
      const dx = x - p.body.x;
      const dz = z - p.body.z;
      const c1 = Math.cos(p.yaw);
      const s1 = Math.sin(p.yaw);
      // rotate so that forward (-z in view) is up
      const rx = dx * c1 - dz * s1;
      const rz = dx * s1 + dz * c1;
      return { x: R + (rx / range) * R, y: R + (rz / range) * R };
    };
    const dot = (x: number, z: number, color: string, r = 3.2, clamp = false) => {
      let q = proj(x, z);
      const dx = q.x - R;
      const dy = q.y - R;
      const d = Math.hypot(dx, dy);
      if (d > R - 5) {
        if (!clamp) return;
        q = { x: R + (dx / d) * (R - 6), y: R + (dy / d) * (R - 6) };
      }
      g.fillStyle = color;
      g.beginPath();
      g.arc(q.x, q.y, r, 0, Math.PI * 2);
      g.fill();
    };
    // walls hint: nearby boxes
    g.fillStyle = "rgba(160,190,220,0.16)";
    for (const col of this.map.colliders) {
      if (col.maxY < 0.8) continue;
      const cx = (col.minX + col.maxX) / 2;
      const cz = (col.minZ + col.maxZ) / 2;
      if (Math.hypot(cx - p.body.x, cz - p.body.z) > range * 1.2) continue;
      const q = proj(cx, cz);
      const sw = Math.max(2, ((col.maxX - col.minX) / range) * R);
      const sd = Math.max(2, ((col.maxZ - col.minZ) / range) * R);
      g.save();
      g.translate(q.x, q.y);
      g.rotate(-p.yaw);
      g.fillRect(-sw / 2, -sd / 2, sw, sd);
      g.restore();
    }
    for (const a of this.actors.values()) {
      if (!a.alive) continue;
      if (a.kind === "objective") {
        dot(a.body.x, a.body.z, "#fbbf24", 5, true);
        continue;
      }
      const enemy = this.isEnemy({ id: p.id, team: p.team }, a);
      if (a.kind === "dummy") continue;
      dot(a.body.x, a.body.z, enemy ? "#ff4d4d" : "#4dd2ff", 3.2);
    }
    if (this.rt?.extraction) dot(this.rt.extraction.x, this.rt.extraction.z, "#34d399", 6, true);
    g.restore();
    // player arrow
    g.fillStyle = "#ffffff";
    g.beginPath();
    g.moveTo(R, R - 7);
    g.lineTo(R - 5, R + 5);
    g.lineTo(R + 5, R + 5);
    g.closePath();
    g.fill();
    g.strokeStyle = "rgba(255,255,255,0.35)";
    g.beginPath();
    g.arc(R, R, R - 1, 0, Math.PI * 2);
    g.stroke();
  }

  // ------------------------------------------------------------ end of match
  endMatch(won: boolean, title: string, sub: string, broadcast = true) {
    if (this.ended) return;
    this.ended = true;
    this.input.fire = false;
    this.input.ads = false;
    if (document.pointerLockElement === this.renderer?.domElement) document.exitPointerLock();
    const p = this.player;
    const rows: ScoreRow[] = [];
    for (const s of this.scores.values()) {
      if ((this.mode === "survival" || this.mode === "story") && s.bot) continue;
      rows.push({ id: s.id, name: s.name, team: s.team, k: s.id === p.id ? p.k : s.k, d: s.id === p.id ? p.d : s.d, me: s.id === p.id, bot: s.bot });
    }
    rows.sort((a, b) => b.k - a.k);
    const res: MatchResult = { won, title, sub, kills: p.k, deaths: p.d, headshots: p.hs, wave: this.waveNo, duration: Math.round(this.time - this.matchStart), points: p.points, scores: rows };
    this.sfx.ui(won ? "win" : "lose");
    if (this.online && broadcast && this.isHost) {
      this.netQueue.push({ t: "end", won, title, sub, winner: this.rt?.winner ?? (won ? "me" : "") });
    }
    this.opts.cb.onEnd(res);
  }

  // ------------------------------------------------------------ networking
  netState(): Record<string, unknown> {
    const p = this.player;
    const spd = Math.hypot(p.body.vx, p.body.vz);
    return {
      x: r2(p.body.x), y: r2(p.body.y), z: r2(p.body.z), yaw: r2(p.yaw), pitch: r2(p.pitch),
      hp: Math.ceil(p.hp), al: p.alive ? 1 : 0, an: spd < 0.6 ? 0 : spd > 6 ? 2 : 1, w: this.w.def.id, k: p.k, d: p.d, tm: p.team,
    };
  }

  botSnapshot(): unknown[] {
    const out: unknown[] = [];
    for (const a of this.actors.values()) {
      if (a.remote || a.kind === "dummy") continue;
      if (!a.alive && a.deadT > 3.5) continue;
      out.push([a.id, a.kind, a.team, r2(a.body.x), r2(a.body.y), r2(a.body.z), r2(a.yaw), Math.ceil(a.hp), a.maxHp, a.anim, a.name, a.gunId]);
    }
    return out;
  }

  async netTick() {
    if (this.netBusy || !this.roomInfo || this.disposed) return;
    this.netBusy = true;
    const events = this.netQueue.splice(0, 40);
    const t0 = performance.now();
    try {
      const res = await fetch(`/api/rooms/${this.roomInfo.code}/sync`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pid: this.player.id, state: this.netState(), bots: this.isHost ? this.botSnapshot() : undefined, events, since: this.netCursor }),
      });
      if (res.status === 404) {
        this.opts.cb.onRoomGone();
        this.netBusy = false;
        return;
      }
      const data = await res.json();
      this.ping = Math.round(performance.now() - t0);
      this.lastNetOk = this.time;
      this.applyNet(data);
    } catch {
      this.netQueue.unshift(...events);
    }
    this.netBusy = false;
  }

  applyNet(data: {
    room: RoomInfo; players: Record<string, Record<string, number | string>>; bots?: unknown[][]; events: Record<string, unknown>[]; cursor: number;
  }) {
    if (this.disposed) return;
    this.roomInfo = data.room;
    if (!this.isHost && data.room.hostId === this.player.id) this.becomeHost();
    // players
    const seen = new Set<string>();
    for (const [id, s] of Object.entries(data.players)) {
      seen.add(id);
      let a = this.actors.get(id);
      const team = this.mode === "tdm" ? Number(s.tm ?? 0) : this.mode === "ffa" ? 100 + (id.charCodeAt(0) % 50) : 0;
      if (!a) {
        a = createActor(this.scene, {
          id, name: String(s.n ?? "ผู้เล่น"), kind: "player", team, x: Number(s.x), y: Number(s.y), z: Number(s.z), remote: true, isBot: false, human: true,
          gunId: String(s.w ?? "raven"), tint: this.mode === "tdm" ? (team === 0 ? 0x9bb8ff : 0xff9b9b) : this.mode === "ffa" ? 0xffe0a0 : 0xbfd8ff, hp: 100, tag: true, tagColor: this.teamColor(team),
        });
        a.noHead = false;
        this.actors.set(id, a);
        this.ensureScore(id, a.name, team, false);
        this.say(`${a.name} เข้าร่วมเกม`, "info", 2);
      }
      a.team = team;
      a.tx = Number(s.x);
      a.ty = Number(s.y);
      a.tz = Number(s.z);
      a.tyaw = Number(s.yaw);
      a.pitch = Number(s.pitch);
      a.hp = Number(s.hp);
      a.anim = (Number(s.an) as 0 | 1 | 2) ?? 0;
      const alive = Number(s.al) === 1;
      if (a.alive && !alive) {
        a.alive = false;
        a.deadT = 0;
      } else if (!a.alive && alive) {
        a.alive = true;
        a.deadT = 0;
        a.holder.position.y = 0;
        a.holder.rotation.x = 0;
        if (a.tag) a.tag.visible = true;
        a.body.x = a.tx;
        a.body.z = a.tz;
      }
      a.name = String(s.n ?? a.name);
      const sc = this.ensureScore(id, a.name, team, false);
      sc.k = Math.max(sc.k, Number(s.k ?? 0));
      sc.d = Math.max(sc.d, Number(s.d ?? 0));
    }
    for (const a of [...this.actors.values()]) {
      if (a.human && a.remote && !seen.has(a.id)) {
        this.say(`${a.name} ออกจากเกม`, "info", 2);
        this.removeActor(a);
        this.scores.delete(a.id);
      }
    }
    // bots (non-host)
    if (!this.isHost && data.bots) {
      const ids = new Set<string>();
      for (const b of data.bots) {
        const [id, kind, team, x, y, z, yaw, hp, maxHp, anim, name, gun] = b as [string, ActorKind, number, number, number, number, number, number, number, number, string, string];
        ids.add(id);
        let a = this.actors.get(id);
        if (!a) {
          const pvp = this.mode === "tdm" || this.mode === "ffa";
          a = createActor(this.scene, {
            id, name, kind, team, x, y, z, remote: true, isBot: true, human: false, gunId: gun, hp: maxHp,
            tint: pvp ? (team === 0 ? 0x9bb8ff : team === 1 ? 0xff9b9b : 0xffd89b) : undefined, tag: pvp, tagColor: this.teamColor(team),
          });
          this.actors.set(id, a);
          this.ensureScore(id, name, team, true);
        }
        a.tx = x;
        a.ty = y;
        a.tz = z;
        a.tyaw = yaw;
        a.hp = hp;
        a.maxHp = maxHp;
        a.anim = anim as 0 | 1 | 2;
        if (a.alive && hp <= 0) {
          a.alive = false;
          a.deadT = 0;
        } else if (!a.alive && hp > 0) {
          a.alive = true;
          a.deadT = 0;
          a.holder.position.y = 0;
          a.holder.rotation.x = 0;
          a.body.x = x;
          a.body.z = z;
          if (a.tag) a.tag.visible = true;
        }
      }
      for (const a of [...this.actors.values()]) {
        if (a.isBot && a.remote && !ids.has(a.id)) this.removeActor(a);
      }
    }
    // events
    for (const ev of data.events) {
      this.onNetEvent(ev);
    }
    this.netCursor = Math.max(this.netCursor, data.cursor);
  }

  becomeHost() {
    this.isHost = true;
    this.say("คุณเป็นเจ้าของห้องคนใหม่", "info", 3);
    for (const a of this.actors.values()) {
      if (a.isBot && a.remote) {
        a.remote = false;
        a.body.x = a.tx;
        a.body.z = a.tz;
        const n = Number(a.id.slice(1));
        if (!Number.isNaN(n)) this.botSeq = Math.max(this.botSeq, n);
      }
    }
    this.rt?.onHostChange?.();
  }

  onNetEvent(ev: Record<string, unknown>) {
    const p = this.player;
    switch (ev.t) {
      case "dmg":
        if (ev.to === p.id) this.hurtPlayer(Number(ev.d), Number(ev.ax), Number(ev.az), String(ev.src ?? ev.from), String(ev.w ?? ""), !!ev.hs);
        break;
      case "bh":
        if (this.isHost) {
          const a = this.actors.get(String(ev.id));
          if (a && !a.remote && a.alive) this.damageActor(a, Number(ev.d), !!ev.hs, String(ev.w ?? ""), String(ev.from));
        }
        break;
      case "kill":
        this.handleKill(ev, false);
        break;
      case "shot": {
        const from = new THREE.Vector3(Number(ev.ox), Number(ev.oy), Number(ev.oz));
        const to = new THREE.Vector3(Number(ev.hx), Number(ev.hy), Number(ev.hz));
        this.fx.tracer(from, to, 0xffe9a8, 0.016);
        this.fx.flash(from);
        const wd = WEAPON_MAP[String(ev.w)];
        const d = from.distanceTo(this.camera.position);
        this.sfx.shoot(wd?.type ?? "rifle", Math.max(0.1, 0.8 - d / 70), this.panTo(from));
        break;
      }
      case "boom":
        this.fx.explosion(new THREE.Vector3(Number(ev.x), Number(ev.y), Number(ev.z)), Number(ev.r) || 6);
        this.sfx.explosion(Math.hypot(Number(ev.x) - p.body.x, Number(ev.z) - p.body.z));
        break;
      case "msg":
        this.say(String(ev.text), String(ev.kind ?? "info"), 3);
        break;
      case "wave":
        this.waveNo = Number(ev.n);
        this.say(String(ev.text ?? `คลื่นที่ ${ev.n}`), "wave", 3);
        if (!p.alive && this.mode === "survival") this.respawnPlayer();
        break;
      case "obj":
        this.objectiveText = String(ev.text ?? "");
        this.subText = String(ev.sub ?? "");
        this.enemiesLeft = Number(ev.left ?? 0);
        break;
      case "end": {
        let won = !!ev.won;
        if (this.mode === "tdm") won = ev.winner === p.team;
        else if (this.mode === "ffa") won = ev.winner === p.id;
        this.endMatch(won, String(ev.title ?? ""), String(ev.sub ?? ""), false);
        break;
      }
    }
  }
}

function r2(n: number): number {
  return Math.round(n * 100) / 100;
}

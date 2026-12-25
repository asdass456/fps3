import * as THREE from "three";
import type { Game } from "./engine";
import type { ActorKind } from "./actors";
import { CHAPTERS, type Chapter, type EnemyKind } from "@/lib/story";

export interface ModeRt {
  timeLeft?: number;
  extraction?: { x: number; z: number } | null;
  winner?: number | string;
  onKill?: (by: string, v: string) => void;
  onHostChange?: () => void;
  update?: (dt: number) => void;
}

const BOT_NAMES = ["Alpha", "Bravo", "Cobra", "Delta", "Echo", "Falcon", "Ghost", "Hawk", "Ivy", "Jade", "Kilo", "Lynx", "Mako", "Nova", "Onyx", "Pike", "Raven", "Sable", "Tango", "Viper"];

function isEnemyBot(g: Game, id: string) {
  const a = g.actors.get(id);
  return !!a && a.isBot && a.team === 1 && a.kind !== "dummy" && a.kind !== "objective";
}

function aliveEnemies(g: Game): number {
  let n = 0;
  for (const a of g.actors.values()) {
    if (a.isBot && a.alive && a.team === 1 && a.kind !== "dummy" && a.kind !== "objective") n++;
  }
  return n;
}

function humansAlive(g: Game): boolean {
  if (g.player.alive) return true;
  for (const a of g.actors.values()) if (a.human && a.alive) return true;
  return false;
}

function humanCount(g: Game): number {
  let n = 1;
  for (const a of g.actors.values()) if (a.human) n++;
  return n;
}

function pickKind(kinds: EnemyKind[]): ActorKind {
  return kinds[Math.floor(Math.random() * kinds.length)] as ActorKind;
}

export function setupMode(g: Game) {
  const rt: ModeRt = {};
  g.rt = rt;
  const size = g.map.size;
  switch (g.mode) {
    case "range": {
      g.objectiveText = "สนามฝึกซ้อม — ลองปืนทุกกระบอก";
      g.subText = "กด Esc เพื่อเปิดเมนูและปรับเป้าเล็ง";
      for (let i = 0; i < 9; i++) {
        const x = -16 + i * 4 + (i % 2 ? 0.5 : -0.5);
        const z = -size + 14 + (i % 3) * 8;
        const a = g.spawnBot("dummy", { team: 1, x, z, id: "d" + i });
        a.yaw = 0;
        a.baseX = x;
        if (i % 3 === 1) a.patrol = 4;
      }
      break;
    }
    case "tdm":
    case "ffa":
      setupPvp(g, rt);
      break;
    case "survival":
      setupSurvival(g, rt);
      break;
    case "story":
      setupStory(g, rt);
      break;
  }
}

export function updateMode(g: Game, dt: number) {
  const rt = g.rt;
  if (!rt) return;
  rt.update?.(dt);
}

// ------------------------------------------------------------ PvP
function setupPvp(g: Game, rt: ModeRt) {
  const info = g.roomInfo;
  const tdm = g.mode === "tdm";
  const limitKills = info?.killLimit ?? (tdm ? 30 : 20);
  const limitTime = info?.timeLimit ?? 300;
  g.objectiveText = tdm ? `ทีมแรกที่ฆ่าครบ ${limitKills} คนชนะ` : `ทำคะแนนให้ถึง ${limitKills} คนก่อนใคร`;
  g.subText = tdm ? "ทีมน้ำเงิน vs ทีมแดง" : "ทุกคนคือศัตรู";
  if (g.isHost && (!g.online || info?.botsOn)) {
    let n = 0;
    const humans = info ? info.players : [{ id: g.player.id, team: 0, name: g.player.name }];
    if (tdm) {
      const per = 5;
      for (const team of [0, 1]) {
        const h = humans.filter((x) => x.team === team).length;
        const bots = Math.max(0, per - h);
        for (let i = 0; i < bots; i++) {
          const sp = g.teamSpawn(team);
          g.spawnBot("soldier", { team, x: sp.x + (Math.random() - 0.5) * 3, z: sp.z + (Math.random() - 0.5) * 3, name: BOT_NAMES[n++ % BOT_NAMES.length], tag: true });
        }
      }
    } else {
      const bots = Math.max(0, 6 - humans.length);
      for (let i = 0; i < bots; i++) {
        const sp = g.teamSpawn(100 + i);
        g.spawnBot("soldier", { team: 200 + i, x: sp.x, z: sp.z, name: BOT_NAMES[n++ % BOT_NAMES.length], tag: true });
      }
    }
  }
  g.say(tdm ? "เริ่มทีมดัธแมตช์!" : "เริ่มดัธแมตช์!", "wave", 2.5);
  let checkT = 0;
  rt.update = (dt) => {
    rt.timeLeft = Math.max(0, limitTime - (g.time - g.matchStart));
    if (g.ended || !g.isHost) return;
    checkT -= dt;
    if (checkT > 0) return;
    checkT = 0.5;
    const timeUp = rt.timeLeft <= 0;
    if (tdm) {
      const [a, b] = g.teamScore;
      if (a >= limitKills || b >= limitKills || timeUp) {
        const winner = a === b ? -1 : a > b ? 0 : 1;
        rt.winner = winner;
        const won = winner === g.player.team;
        g.endMatch(winner === -1 ? false : won, winner === -1 ? "เสมอ" : won ? "ทีมของคุณชนะ!" : "ทีมของคุณแพ้", `คะแนน น้ำเงิน ${a} : ${b} แดง`);
      }
    } else {
      let top: { id: string; k: number } | null = null;
      for (const s of g.scores.values()) {
        const k = s.id === g.player.id ? g.player.k : s.k;
        if (!top || k > top.k) top = { id: s.id, k };
      }
      if (top && (top.k >= limitKills || timeUp)) {
        rt.winner = top.id;
        const won = top.id === g.player.id;
        g.endMatch(won, won ? "คุณคืออันดับ 1!" : "จบเกม", `ผู้ชนะ: ${g.nameOf(top.id)} (${top.k} คิล)`);
      }
    }
  };
}

// ------------------------------------------------------------ survival
function setupSurvival(g: Game, rt: ModeRt) {
  let wave = 0;
  let queue: ActorKind[] = [];
  let maxAlive = 6;
  let phase: "inter" | "active" = "inter";
  let interT = 5;
  let spawnT = 0;
  let objT = 0;
  let defeatT = 0;
  g.objectiveText = "รอดชีวิตจากคลื่นศัตรู";
  g.subText = "ศัตรูจะแรงขึ้นเรื่อยๆ";
  g.say("เตรียมพร้อม! คลื่นแรกกำลังมา", "wave", 3);

  const startWave = (n: number) => {
    wave = n;
    g.waveNo = n;
    const humans = humanCount(g);
    const count = 5 + n * 3 + (humans - 1) * 3;
    queue = [];
    for (let i = 0; i < count; i++) {
      const r = Math.random();
      let k: ActorKind;
      if (n === 1) k = "zombie";
      else if (n === 2) k = r < 0.7 ? "zombie" : "runner";
      else if (n < 5) k = r < 0.4 ? "zombie" : r < 0.65 ? "runner" : "soldier";
      else k = r < 0.28 ? "zombie" : r < 0.5 ? "runner" : r < 0.78 ? "soldier" : r < 0.9 ? "heavy" : "sniperBot";
      queue.push(k);
    }
    if (n % 5 === 0) queue.push("heavy", "heavy");
    if (n % 10 === 0) queue.push("boss");
    maxAlive = Math.min(18, 6 + n + (humans - 1) * 3);
    phase = "active";
    g.say(`คลื่นที่ ${n}`, "wave", 3);
    g.sfx.ui("alert");
    if (g.online) g.netQueue.push({ t: "wave", n, text: `คลื่นที่ ${n}` });
    if (!g.player.alive) g.respawnPlayer();
  };

  rt.update = (dt) => {
    if (g.ended) return;
    if (g.isHost) {
      if (phase === "inter") {
        interT -= dt;
        g.subText = `คลื่นถัดไปใน ${Math.ceil(interT)} วินาที`;
        if (interT <= 0) startWave(wave + 1);
      } else {
        spawnT -= dt;
        if (queue.length && spawnT <= 0 && aliveEnemies(g) < maxAlive) {
          spawnT = 0.5 + Math.random() * 0.6;
          const kind = queue.shift() as ActorKind;
          const sp = g.farSpawn(24);
          g.spawnBot(kind, { team: 1, x: sp.x, z: sp.z, tag: kind === "boss", name: kind === "boss" ? "ราชาซอมบี้" : undefined });
        }
        g.enemiesLeft = queue.length + aliveEnemies(g);
        g.subText = `ศัตรูที่เหลือ ${g.enemiesLeft}`;
        if (!queue.length && aliveEnemies(g) === 0) {
          phase = "inter";
          interT = 6;
          g.player.points += wave * 50;
          g.say(`เคลียร์คลื่นที่ ${wave}! +${wave * 50} คะแนน`, "good", 3);
          if (g.player.alive) g.player.hp = Math.min(g.player.maxHp, g.player.hp + 40);
          g.player.grenades = Math.min(5, g.player.grenades + 1);
          for (const w of g.weapons) w.reserve = Math.min(w.def.reserve * 1.5, w.reserve + Math.ceil(w.def.reserve * 0.4));
        }
      }
      objT -= dt;
      if (g.online && objT <= 0) {
        objT = 1;
        g.netQueue.push({ t: "obj", text: g.objectiveText, sub: g.subText, left: g.enemiesLeft });
      }
      if (!humansAlive(g)) {
        defeatT += dt;
        if (defeatT > 2.5) g.endMatch(false, "พ่ายแพ้", `คุณไปถึงคลื่นที่ ${wave}`);
      } else defeatT = 0;
    }
  };
}

// ------------------------------------------------------------ story
function setupStory(g: Game, rt: ModeRt) {
  const ch: Chapter = CHAPTERS.find((c) => c.id === g.opts.chapter) ?? CHAPTERS[0];
  let idx = -1;
  let queue: ActorKind[] = [];
  let maxAlive = 6;
  let killed = 0;
  let total = 0;
  let objIds: string[] = [];
  let spawnT = 0;
  let trickleT = 20;
  let wavesTotal = 0;
  let waveNo = 0;
  let inter = 0;
  let bossId = "";
  let reachT = 0;
  let defeatT = 0;
  let beacon: THREE.Group | null = null;
  let kinds: ActorKind[] = ["soldier"];
  let phaseType = "";
  let nearObj = false;
  let finished = false;

  g.say(ch.title, "wave", 3);

  const clearBeacon = () => {
    if (beacon) {
      g.scene.remove(beacon);
      beacon = null;
    }
    rt.extraction = null;
  };

  const startPhase = (i: number) => {
    idx = i;
    const ph = ch.phases[i];
    phaseType = ph.type;
    killed = 0;
    queue = [];
    objIds = [];
    trickleT = 20;
    clearBeacon();
    g.say(ph.text, "wave", 3);
    g.sfx.ui("alert");
    nearObj = false;
    switch (ph.type) {
      case "eliminate": {
        total = ph.count;
        kinds = ph.kinds as ActorKind[];
        for (let k = 0; k < total; k++) queue.push(pickKind(ph.kinds));
        maxAlive = Math.min(7, 4 + Math.floor(total / 5));
        break;
      }
      case "destroy": {
        total = ph.count;
        kinds = ph.kinds as ActorKind[];
        for (let k = 0; k < ph.count; k++) {
          const pos = g.map.objectives[k] ?? g.map.free[k];
          const name = ch.map === "desert" ? `เครื่องรบกวนสัญญาณ ${k + 1}` : `เครื่องปฏิกรณ์ ${k + 1}`;
          const a = g.spawnBot("objective", { team: 1, x: pos.x, z: pos.z, name, id: `o${k}` });
          a.maxHp = a.hp = Math.round(350 * g.diff.hp);
          objIds.push(a.id);
        }
        for (let k = 0; k < ph.guards; k++) queue.push(pickKind(ph.kinds));
        maxAlive = 8;
        nearObj = true;
        break;
      }
      case "reach": {
        total = ph.ambush;
        kinds = ph.kinds as ActorKind[];
        for (let k = 0; k < ph.ambush; k++) queue.push(pickKind(ph.kinds));
        maxAlive = 8;
        reachT = 0;
        rt.extraction = { x: g.map.extraction.x, z: g.map.extraction.z };
        beacon = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.RingGeometry(2.6, 3.4, 40), new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.8, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.08;
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 60, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x34d399, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }));
        beam.position.y = 30;
        beacon.add(ring, beam);
        beacon.position.set(g.map.extraction.x, 0, g.map.extraction.z);
        g.scene.add(beacon);
        break;
      }
      case "survive": {
        wavesTotal = ph.waves;
        waveNo = 0;
        inter = 4;
        kinds = ph.kinds as ActorKind[];
        maxAlive = 9;
        total = ph.waves;
        break;
      }
      case "boss": {
        total = 1;
        const sp = g.map.spawnsB[Math.floor(g.map.spawnsB.length / 2)] ?? { x: 0, z: g.map.size - 8 };
        const b = g.spawnBot("boss", { team: 1, x: sp.x, z: sp.z, tag: true, name: "แบล็กวูลฟ์" });
        b.maxHp = b.hp = Math.round(1800 * g.diff.hp);
        bossId = b.id;
        for (let k = 0; k < ph.guards; k++) queue.push("soldier");
        maxAlive = 5;
        g.say("แบล็กวูลฟ์ปรากฏตัว!", "danger", 3);
        break;
      }
    }
  };

  rt.onKill = (_by, v) => {
    if (!g.isHost) return;
    if (isEnemyBot(g, v) && (phaseType === "eliminate" || phaseType === "reach")) killed++;
    else if (isEnemyBot(g, v)) killed++;
  };

  startPhase(0);

  const spawnOne = (kind: ActorKind) => {
    let sp = g.farSpawn(22);
    if (nearObj && objIds.length && Math.random() < 0.65) {
      const alive = objIds.map((id) => g.actors.get(id)).filter((a) => a && a.alive);
      if (alive.length) {
        const o = alive[Math.floor(Math.random() * alive.length)]!;
        const ang = Math.random() * Math.PI * 2;
        const r = 7 + Math.random() * 6;
        sp = { x: Math.max(-g.map.size + 2, Math.min(g.map.size - 2, o.body.x + Math.cos(ang) * r)), z: Math.max(-g.map.size + 2, Math.min(g.map.size - 2, o.body.z + Math.sin(ang) * r)) };
      }
    }
    g.spawnBot(kind, { team: 1, x: sp.x, z: sp.z });
  };

  const finish = (won: boolean) => {
    if (finished) return;
    finished = true;
    clearBeacon();
    g.endMatch(won, won ? "ภารกิจสำเร็จ!" : "ภารกิจล้มเหลว", ch.title);
  };

  rt.update = (dt) => {
    if (g.ended || !g.isHost || finished) return;
    const ph = ch.phases[idx];
    spawnT -= dt;
    if (queue.length && spawnT <= 0 && aliveEnemies(g) < maxAlive && !(phaseType === "survive" && inter > 0)) {
      spawnT = 0.7 + Math.random() * 0.8;
      spawnOne(queue.shift() as ActorKind);
    }
    let done = false;
    switch (ph.type) {
      case "eliminate":
        g.objectiveText = `${ph.text} (${Math.min(killed, total)}/${total})`;
        g.enemiesLeft = queue.length + aliveEnemies(g);
        done = killed >= total;
        break;
      case "destroy": {
        const left = objIds.filter((id) => g.actors.get(id)?.alive).length;
        g.objectiveText = `${ph.text} (${total - left}/${total})`;
        g.enemiesLeft = queue.length + aliveEnemies(g);
        trickleT -= dt;
        if (trickleT <= 0) {
          trickleT = 22;
          if (queue.length < 4) queue.push(pickKind(kinds as EnemyKind[]), pickKind(kinds as EnemyKind[]));
        }
        done = left === 0;
        break;
      }
      case "reach": {
        reachT += dt;
        const d = Math.hypot(g.player.body.x - g.map.extraction.x, g.player.body.z - g.map.extraction.z);
        g.objectiveText = `${ph.text} — เหลือ ${Math.round(d)} ม.`;
        g.enemiesLeft = queue.length + aliveEnemies(g);
        trickleT -= dt;
        if (trickleT <= 0) {
          trickleT = 9;
          if (queue.length < 5) queue.push(pickKind(kinds as EnemyKind[]), pickKind(kinds as EnemyKind[]));
        }
        if (beacon) beacon.rotation.y += dt;
        done = d < 3.6 && g.player.alive && reachT > 4;
        break;
      }
      case "survive": {
        g.objectiveText = `${ph.text} (คลื่น ${Math.max(1, waveNo)}/${wavesTotal})`;
        if (inter > 0) {
          inter -= dt;
          g.subText = `คลื่นถัดไปใน ${Math.ceil(inter)} วินาที`;
          if (inter <= 0) {
            waveNo++;
            g.waveNo = waveNo;
            const count = 6 + waveNo * 3;
            for (let k = 0; k < count; k++) queue.push(pickKind(kinds as EnemyKind[]));
            g.say(`คลื่นที่ ${waveNo}`, "wave", 3);
            g.sfx.ui("alert");
            if (g.online) g.netQueue.push({ t: "wave", n: waveNo, text: `คลื่นที่ ${waveNo}` });
          }
        } else if (!queue.length && aliveEnemies(g) === 0) {
          if (waveNo >= wavesTotal) done = true;
          else {
            inter = 6;
            g.say(`เคลียร์คลื่นที่ ${waveNo}!`, "good", 2.5);
            if (g.player.alive) g.player.hp = Math.min(g.player.maxHp, g.player.hp + 40);
          }
        } else g.subText = `ศัตรูที่เหลือ ${queue.length + aliveEnemies(g)}`;
        g.enemiesLeft = queue.length + aliveEnemies(g);
        break;
      }
      case "boss": {
        const b = g.actors.get(bossId);
        g.objectiveText = ph.text;
        g.enemiesLeft = queue.length + aliveEnemies(g);
        trickleT -= dt;
        if (trickleT <= 0) {
          trickleT = 18;
          if (queue.length < 3) queue.push("soldier", "heavy");
        }
        done = !b || !b.alive;
        break;
      }
    }
    if (done) {
      if (idx + 1 < ch.phases.length) {
        // despawn leftovers between phases
        for (const a of [...g.actors.values()]) if (a.isBot && a.team === 1 && a.kind !== "objective") g.removeActor(a);
        g.say("เป้าหมายสำเร็จ! เตรียมพร้อมภารกิจถัดไป", "good", 3);
        startPhase(idx + 1);
      } else finish(true);
    }
    if (!g.player.alive && !humansAlive(g)) {
      defeatT += dt;
      if (defeatT > 2.2) finish(false);
    } else defeatT = 0;
  };
  rt.onHostChange = () => {
    /* continue with whatever state the new host has */
  };
}

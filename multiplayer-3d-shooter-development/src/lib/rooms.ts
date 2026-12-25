// In-memory realtime room store (single Node process). Rooms are short-lived.
export interface RPlayer {
  id: string;
  name: string;
  team: 0 | 1;
  joinedAt: number;
  lastSeen: number;
  state: Record<string, unknown> | null;
}

export interface RoomEvent {
  id: number;
  from: string;
  t: string;
  [k: string]: unknown;
}

export interface Room {
  code: string;
  hostId: string;
  mode: string;
  map: string;
  diff: string;
  maxPlayers: number;
  botsOn: boolean;
  killLimit: number;
  timeLimit: number;
  status: "lobby" | "playing";
  createdAt: number;
  startedAt: number;
  seed: number;
  matchNo: number;
  players: Map<string, RPlayer>;
  bots: unknown[];
  events: RoomEvent[];
  nextEvent: number;
}

const g = globalThis as typeof globalThis & { __fpsRooms?: Map<string, Room> };
const rooms: Map<string, Room> = g.__fpsRooms ?? (g.__fpsRooms = new Map());

const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let c = "";
    for (let i = 0; i < 4; i++) c += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    if (!rooms.has(c)) return c;
  }
  return Math.random().toString(36).slice(2, 7).toUpperCase();
}

export function prune() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    for (const [pid, p] of room.players) {
      if (now - p.lastSeen > 12000) room.players.delete(pid);
    }
    if (room.players.size === 0 || now - room.createdAt > 3 * 3600 * 1000) {
      rooms.delete(code);
      continue;
    }
    if (!room.players.has(room.hostId)) {
      const next = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      room.hostId = next.id;
    }
  }
}

export function getRoom(code: string): Room | undefined {
  prune();
  return rooms.get(code.toUpperCase());
}

export function listRooms() {
  prune();
  return [...rooms.values()]
    .filter((r) => r.status === "lobby" && r.players.size < r.maxPlayers)
    .map((r) => publicInfo(r))
    .slice(0, 30);
}

export function createRoom(opts: { hostId: string; name: string; mode: string; map: string; diff: string }): Room {
  prune();
  const now = Date.now();
  const room: Room = {
    code: genCode(),
    hostId: opts.hostId,
    mode: opts.mode,
    map: opts.map,
    diff: opts.diff,
    maxPlayers: 8,
    botsOn: true,
    killLimit: opts.mode === "ffa" ? 20 : 30,
    timeLimit: 300,
    status: "lobby",
    createdAt: now,
    startedAt: 0,
    seed: Math.floor(Math.random() * 1e6),
    matchNo: 0,
    players: new Map(),
    bots: [],
    events: [],
    nextEvent: 0,
  };
  room.players.set(opts.hostId, { id: opts.hostId, name: opts.name, team: 0, joinedAt: now, lastSeen: now, state: null });
  rooms.set(room.code, room);
  return room;
}

export function joinRoom(room: Room, pid: string, name: string): string | null {
  const existing = room.players.get(pid);
  if (existing) {
    existing.name = name;
    existing.lastSeen = Date.now();
    return null;
  }
  if (room.players.size >= room.maxPlayers) return "ห้องเต็มแล้ว";
  const t0 = [...room.players.values()].filter((p) => p.team === 0).length;
  const t1 = room.players.size - t0;
  const now = Date.now();
  room.players.set(pid, { id: pid, name, team: t0 <= t1 ? 0 : 1, joinedAt: now, lastSeen: now, state: null });
  return null;
}

export function publicInfo(room: Room) {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    map: room.map,
    diff: room.diff,
    maxPlayers: room.maxPlayers,
    botsOn: room.botsOn,
    killLimit: room.killLimit,
    timeLimit: room.timeLimit,
    status: room.status,
    startedAt: room.startedAt,
    seed: room.seed,
    matchNo: room.matchNo,
    players: [...room.players.values()]
      .sort((a, b) => a.joinedAt - b.joinedAt)
      .map((p) => ({ id: p.id, name: p.name, team: p.team })),
  };
}

export function pushEvents(room: Room, from: string, evs: unknown) {
  if (!Array.isArray(evs)) return;
  for (const raw of evs.slice(0, 40)) {
    if (!raw || typeof raw !== "object") continue;
    const e = raw as Record<string, unknown>;
    if (typeof e.t !== "string") continue;
    room.events.push({ ...e, t: e.t, id: ++room.nextEvent, from });
  }
  if (room.events.length > 500) room.events.splice(0, room.events.length - 400);
}

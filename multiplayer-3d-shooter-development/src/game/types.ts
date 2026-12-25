import type { ModeId } from "@/lib/maps";
import type { Settings } from "@/lib/settings";

export interface RoomInfo {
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
  startedAt: number;
  seed: number;
  matchNo: number;
  players: { id: string; name: string; team: number }[];
}

export interface ScoreRow {
  id: string;
  name: string;
  team: number;
  k: number;
  d: number;
  me: boolean;
  bot: boolean;
}

export interface FeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  hs: boolean;
  kc: string; // killer color
  vc: string;
  mine: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  armor: number;
  weaponName: string;
  weaponType: string;
  mag: number;
  reserve: number;
  reloading: number; // 0..1 progress or 0
  slot: number;
  slots: { id: string; name: string; mag: number; reserve: number }[];
  grenades: number;
  objective: string;
  sub: string;
  timer: string;
  wave: number;
  left: number;
  teamScore: [number, number];
  scores: ScoreRow[];
  feed: FeedItem[];
  streak: number;
  points: number;
  kills: number;
  deaths: number;
  headshots: number;
  scope: boolean;
  ads: boolean;
  dead: boolean;
  respawn: number;
  notice: { text: string; kind: string; id: number } | null;
  boss: { name: string; hp: number; max: number } | null;
  fps: number;
  mode: ModeId;
  lowAmmo: boolean;
  net: { host: boolean; players: number; ping: number } | null;
  hitDirs: { ang: number; id: number }[];
}

export interface MatchResult {
  won: boolean;
  title: string;
  sub: string;
  kills: number;
  deaths: number;
  headshots: number;
  wave: number;
  duration: number;
  points: number;
  scores: ScoreRow[];
}

export interface GameCallbacks {
  onHud(h: HudState): void;
  onFx(kind: "hit" | "headshot" | "kill" | "hurt" | "heal"): void;
  onEnd(r: MatchResult): void;
  onLock(locked: boolean): void;
  onReady(): void;
  onRoomGone(): void;
}

export interface GameOptions {
  container: HTMLElement;
  mode: ModeId;
  map: string;
  difficulty: string;
  chapter: number;
  playerId: string;
  playerName: string;
  loadout: string[];
  settings: Settings;
  touch: boolean;
  room: { code: string; info: RoomInfo } | null;
  cb: GameCallbacks;
}

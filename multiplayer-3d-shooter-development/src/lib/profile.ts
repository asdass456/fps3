import { eq } from "drizzle-orm";
import { db } from "@/db";
import { players, type PlayerRow } from "@/db/schema";
import { STARTER_LOADOUT, STARTER_OWNED, levelFromXp } from "@/lib/weapons";

export interface ProfileDto {
  id: string;
  name: string;
  coins: number;
  xp: number;
  level: number;
  levelInto: number;
  levelNeed: number;
  kills: number;
  deaths: number;
  headshots: number;
  matches: number;
  wins: number;
  storyProgress: number;
  owned: string[];
  loadout: string[];
}

export function toDto(row: PlayerRow): ProfileDto {
  const lv = levelFromXp(row.xp);
  return {
    id: row.id,
    name: row.name,
    coins: row.coins,
    xp: row.xp,
    level: lv.level,
    levelInto: lv.into,
    levelNeed: lv.need,
    kills: row.kills,
    deaths: row.deaths,
    headshots: row.headshots,
    matches: row.matches,
    wins: row.wins,
    storyProgress: row.storyProgress,
    owned: row.owned,
    loadout: row.loadout,
  };
}

export function cleanName(name: unknown): string {
  const s = String(name ?? "").replace(/[<>]/g, "").trim().slice(0, 16);
  return s || "นักสู้" + Math.floor(100 + Math.random() * 900);
}

export async function getOrCreate(id: string, name?: string): Promise<PlayerRow> {
  const rows = await db.select().from(players).where(eq(players.id, id)).limit(1);
  if (rows[0]) {
    if (name && cleanName(name) !== rows[0].name) {
      const upd = await db.update(players).set({ name: cleanName(name), updatedAt: new Date() }).where(eq(players.id, id)).returning();
      return upd[0];
    }
    return rows[0];
  }
  const ins = await db
    .insert(players)
    .values({ id, name: cleanName(name), coins: 4000, owned: STARTER_OWNED, loadout: STARTER_LOADOUT })
    .onConflictDoNothing()
    .returning();
  if (ins[0]) return ins[0];
  const again = await db.select().from(players).where(eq(players.id, id)).limit(1);
  return again[0];
}

export function validId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(id);
}

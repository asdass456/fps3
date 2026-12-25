import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { players } from "@/db/schema";
import { getOrCreate, toDto, validId } from "@/lib/profile";
import { DIFF_MAP } from "@/lib/maps";
import { CHAPTERS } from "@/lib/story";

export const dynamic = "force-dynamic";

const clamp = (n: unknown, a: number, b: number) => Math.max(a, Math.min(b, Math.floor(Number(n) || 0)));

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!validId(body.id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const row = await getOrCreate(body.id);
  const mode = String(body.mode || "");
  if (mode === "range") return NextResponse.json({ profile: toDto(row), reward: { coins: 0, xp: 0 } });

  const duration = clamp(body.duration, 1, 3600);
  const maxKills = Math.floor(duration / 0.6) + 5;
  const kills = Math.min(clamp(body.kills, 0, 500), maxKills);
  const deaths = clamp(body.deaths, 0, 200);
  const headshots = Math.min(clamp(body.headshots, 0, 500), kills);
  const wave = clamp(body.wave, 0, 60);
  const won = !!body.won;
  const diff = DIFF_MAP[String(body.difficulty)]?.reward ?? 1;

  let coins = Math.round((kills * 25 + headshots * 10 + (won ? 200 : 0) + wave * 60) * diff);
  let xp = Math.round(kills * 12 + (won ? 100 : 0) + wave * 30 + 10);
  let storyProgress = row.storyProgress;

  const chapterId = clamp(body.chapter, 0, 99);
  if (mode === "story" && won) {
    const ch = CHAPTERS.find((c) => c.id === chapterId);
    if (ch) {
      const first = chapterId > row.storyProgress;
      coins += Math.round(ch.reward.coins * (first ? 1 : 0.35));
      xp += Math.round(ch.reward.xp * (first ? 1 : 0.35));
      storyProgress = Math.max(storyProgress, chapterId);
    }
  }
  coins = Math.min(coins, 20000);
  xp = Math.min(xp, 5000);

  const upd = await db
    .update(players)
    .set({
      coins: row.coins + coins,
      xp: row.xp + xp,
      kills: row.kills + kills,
      deaths: row.deaths + deaths,
      headshots: row.headshots + headshots,
      matches: row.matches + 1,
      wins: row.wins + (won ? 1 : 0),
      storyProgress,
      updatedAt: new Date(),
    })
    .where(eq(players.id, row.id))
    .returning();
  return NextResponse.json({ profile: toDto(upd[0]), reward: { coins, xp }, leveledUp: toDto(upd[0]).level > toDto(row).level });
}

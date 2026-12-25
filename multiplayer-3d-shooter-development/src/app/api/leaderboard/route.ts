import { NextResponse } from "next/server";
import { desc } from "drizzle-orm";
import { db } from "@/db";
import { players } from "@/db/schema";
import { levelFromXp } from "@/lib/weapons";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await db.select().from(players).orderBy(desc(players.kills)).limit(20);
  return NextResponse.json({
    players: rows.map((r) => ({
      id: r.id.slice(0, 6),
      name: r.name,
      level: levelFromXp(r.xp).level,
      kills: r.kills,
      deaths: r.deaths,
      wins: r.wins,
      headshots: r.headshots,
      story: r.storyProgress,
    })),
  });
}

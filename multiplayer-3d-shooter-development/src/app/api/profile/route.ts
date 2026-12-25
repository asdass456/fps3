import { NextResponse } from "next/server";
import { getOrCreate, toDto, validId } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!validId(body.id)) return NextResponse.json({ error: "invalid id" }, { status: 400 });
  const row = await getOrCreate(body.id, body.name);
  return NextResponse.json({ profile: toDto(row) });
}

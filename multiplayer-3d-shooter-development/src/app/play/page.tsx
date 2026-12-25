import GameView from "@/components/GameView";

export const dynamic = "force-dynamic";

export default async function PlayPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const one = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  return <GameView q={{ mode: one("mode"), map: one("map"), diff: one("diff"), chapter: one("chapter"), room: one("room") }} />;
}

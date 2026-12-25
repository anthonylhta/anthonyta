import { auth } from "@/auth";
import { getWeather } from "@/lib/connectors/weather";

export const dynamic = "force-dynamic";

/**
 * The Sydney weather code, for the one page that stays open all day: /village is
 * rendered once and then left on a screen, so its sky asks again now and then.
 * The connector's own cache does the throttling. Guests get the 404 wall
 * (ADR 0022) — the weather is public, the page that asks for it is not.
 */
export async function GET() {
  const session = await auth();
  if (!session?.user) return new Response("Not found", { status: 404 });
  const { code } = await getWeather();
  return Response.json({ code }, { headers: { "cache-control": "no-store" } });
}

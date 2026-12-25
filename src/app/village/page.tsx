import { VT323 } from "next/font/google";
import { notFound } from "next/navigation";
import { auth } from "@/auth";
import { VillageClient } from "@/components/village/VillageClient";
import { essenceOf } from "@/lib/aperture";
import { essenceVarClass } from "@/lib/apertureview";
import { getApertureGlance } from "@/lib/connectors/aperture";
import { getWeather } from "@/lib/connectors/weather";
import { sydneyToday } from "@/lib/fin";
import { quoteForDay } from "@/lib/quotes";
import { r2Enabled } from "@/lib/r2";

export const metadata = { title: "village" };

// Owner-only and per-request (the session, the glance), like every private page.
export const dynamic = "force-dynamic";

/** The pixel face the village is drawn in — the walls, the name tags, the title. */
const pixel = VT323({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-pixel",
});

/** The public name — the same one the lobby and the me-block carry. */
const NAME = "anthony ta";

/**
 * /village — the owner's desktop home drawn as a voxel diorama: the village
 * square, the house inside it, and the hub's pages as the places in them.
 *
 * The server reads only what the home page's me-block reads in plaintext — the
 * glance's rank and stage, for the rank word, the land's look and the day's quote.
 * Everything sealed (the agenda on the wall, the lantern, the steam, the age, the
 * net worth) decrypts in the browser, exactly as on the home page.
 */
export default async function VillagePage() {
  // Owner-only: guests get a 404 (ADR 0022) — the page must not even admit it exists.
  const session = await auth();
  if (!session?.user) notFound();

  const today = sydneyToday();
  const [glance, weather] = await Promise.all([
    getApertureGlance(),
    getWeather(),
  ]);
  const essence = glance ? essenceOf(glance.rank, glance.stage) : null;

  return (
    // The skin attribute and the essence variable are here for the me-block's
    // breakthrough flourish (ADR 0119), which is scoped to them — as on the home page.
    <main
      data-skin={glance ? "cultivation" : undefined}
      className={`${pixel.variable} ${essenceVarClass(essence)} fixed inset-0 overflow-hidden`}
    >
      <VillageClient
        offline={!r2Enabled()}
        name={NAME}
        rankWord={essence?.toLowerCase() ?? null}
        quote={quoteForDay(glance?.rank ?? 1, today)}
        glance={glance ? { rank: glance.rank, stage: glance.stage } : null}
        today={today}
        weatherCode={weather.code}
        pixelFont={pixel.style.fontFamily}
      />
    </main>
  );
}

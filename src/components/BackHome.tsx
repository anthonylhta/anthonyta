import Link from "next/link";
import { auth } from "@/auth";
import { BackHomeClient } from "@/components/village/BackHomeClient";

/**
 * An inner page's back link. A guest always gets the plain `← hub`: the
 * village-aware link is rendered only inside the owner's session, so nothing
 * on a public page names the private route (ADR 0022). For the owner it reads
 * the per-device switch — `← village` where the village is this device's home.
 */
export async function BackHome() {
  const session = await auth();
  if (session?.user) return <BackHomeClient />;
  return (
    <Link href="/" className="text-muted hover:text-amber">
      ← hub
    </Link>
  );
}

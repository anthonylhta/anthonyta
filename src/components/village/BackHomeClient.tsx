"use client";

import Link from "next/link";
import { useVillageHome } from "./useVillageHome";

/** The back link for the owner: to the village on a device whose home it is,
 *  to the hub everywhere else. */
export function BackHomeClient() {
  const village = useVillageHome();
  return (
    <Link
      href={village ? "/village" : "/"}
      className="text-muted hover:text-amber"
    >
      {village ? "← village" : "← hub"}
    </Link>
  );
}

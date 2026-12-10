"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { LAUNCH_KEY, opensVillage } from "@/lib/villagelaunch";

/**
 * Hands the installed app's launch over to /village — on a device that switched
 * it on there, and only then. The manifest's start_url is shared by every device
 * (`/?source=pwa`), so the choice can't live in the manifest: it lives in this
 * device's storage, and the phone (or any browser tab) keeps the ordinary home.
 *
 * Renders nothing. Imports only the switch itself — the place list and the scene
 * load on /village alone.
 */
export function VillageLaunch() {
  const router = useRouter();
  useEffect(() => {
    if (
      opensVillage({
        flag: window.localStorage.getItem(LAUNCH_KEY),
        search: window.location.search,
        standalone: window.matchMedia("(display-mode: standalone)").matches,
      })
    )
      router.replace("/village");
  }, [router]);
  return null;
}

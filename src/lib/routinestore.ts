import { readKey, writeKey, type StoreRead, type StoreWrite } from "./r2";

/**
 * routinestore — R2 I/O for the E2EE routine. One fixed path, raw ciphertext both
 * ways — the server never parses it, exactly like `meta/circle`. Written and read
 * by /village alone. The three-state read and the no-clobber first write stay
 * load-bearing: a flaky read misreported as "absent" must never lure the client
 * into re-seeding an empty routine over a standing one.
 */

export const ROUTINE_PATH = "meta/routine";

export type { StoreRead, StoreWrite };

/** Read the raw envelope bytes; absent only on a healthy first run. */
export function getRoutine(): Promise<StoreRead<Uint8Array>> {
  return readKey(ROUTINE_PATH);
}

/** Write the envelope. `overwrite` false on first-run setup so a misread
 *  absence physically cannot clobber an existing log ("conflict"). */
export function putRoutine(
  bytes: Uint8Array,
  overwrite: boolean,
): Promise<StoreWrite> {
  return writeKey(ROUTINE_PATH, bytes, {
    overwrite,
    contentType: "application/octet-stream",
  });
}

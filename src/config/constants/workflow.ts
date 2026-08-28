/** Workflow constants that both the engine and the API routes need. Kept out of
 *  lib/workflow/* so a route can validate a graph without pulling in the action
 *  executor (and with it a database pool it has no use for). */

/** Actions that reconcile a container against the matching set rather than only
 *  adding to it: whatever is in there that no longer matches gets removed. */
export const SYNC_ACTIONS = ["update_album", "update_tag"];

export const isSyncAction = (subType: string) => SYNC_ACTIONS.includes(subType);

/** Triggers that hand the engine only a slice of the library. A sync action
 *  treats "everything that matched" as the complete membership list, so on one
 *  of these it would see a handful of new photos as the whole truth and strip
 *  the album or tag back to just those. */
export const PARTIAL_SCAN_TRIGGERS = ["new_asset", "asset_updated"];

/** Which slice of the library a trigger draws from. Immich also has "hidden"
 *  (the video half of a live photo) and "locked" (the locked folder), and
 *  neither is ever something a workflow should be acting on — so "all"
 *  deliberately means timeline + archive, not "any visibility". */
export type VisibilityScope = "timeline" | "archive" | "all";

export const DEFAULT_VISIBILITY_SCOPE: VisibilityScope = "timeline";

/** Ordered for the dropdown; the default comes first. */
export const VISIBILITY_SCOPE_LABELS: Record<VisibilityScope, string> = {
  timeline: "Timeline only",
  archive: "Archived only",
  all: "Timeline + archived",
};

/** A node's `data` reaches us as an object from the save route and as a JSON
 *  string from the database, so read it defensively either way. */
export function readNodeData(node: any): any {
  const data = node?.data;
  if (!data) return {};
  if (typeof data !== "string") return data;
  try {
    return JSON.parse(data) ?? {};
  } catch {
    return {};
  }
}

export const triggerVisibilityScope = (node: any): VisibilityScope =>
  readNodeData(node).visibilityScope ?? DEFAULT_VISIBILITY_SCOPE;

export const SYNC_TRIGGER_ERROR =
  'A sync action ("Update Album" / "Update Tag") needs the "All assets" trigger. ' +
  "On \"New assets only\" or \"Asset updated\" the run only sees part of your library, " +
  "so it would remove everything else from the album or tag. Switch the trigger to " +
  '"All assets", or use "Add to Album" / "Add Tag" instead.';

export const SYNC_VISIBILITY_ERROR =
  'A sync action ("Update Album" / "Update Tag") needs a trigger set to "Timeline only". ' +
  "Membership is reconciled against your timeline photos, so on an archived or mixed " +
  "trigger the run would take every timeline photo back out of the album or tag. Set the " +
  "trigger's asset visibility back to \"Timeline only\", or use \"Add to Album\" / \"Apply Tag\" instead.";

/** Returns an error message if the graph can't safely be saved or run. */
export function validateWorkflowGraph(nodes: any[] | undefined | null): string | null {
  if (!nodes?.length) return null;

  const hasSyncAction = nodes.some(
    (n) => n?.type === "action" && isSyncAction(String(n?.subType ?? ""))
  );
  if (!hasSyncAction) return null;

  const triggers = nodes.filter((n) => n?.type === "trigger");

  const partialTrigger = triggers.find((n) =>
    PARTIAL_SCAN_TRIGGERS.includes(String(n?.subType ?? ""))
  );
  if (partialTrigger) return SYNC_TRIGGER_ERROR;

  // syncScope() in actionExecutor reads current album/tag membership over
  // timeline assets only. On a widened trigger the desired set and the current
  // set are drawn from different slices of the library, and the reconcile would
  // read "nothing here matches" as "empty the album".
  const widenedTrigger = triggers.find((n) => triggerVisibilityScope(n) !== "timeline");
  return widenedTrigger ? SYNC_VISIBILITY_ERROR : null;
}

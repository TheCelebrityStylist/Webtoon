export type SceneSaveStatus = "local" | "syncing" | "synced" | "offline" | "conflict";

export const SAVE_STATUS_EVENT = "morrow:save-status";

export const saveStatusLabel: Record<SceneSaveStatus, string> = {
  local: "Saving…",
  syncing: "Saving…",
  synced: "Saved",
  offline: "Offline · kept on this device",
  conflict: "Not saved yet · retrying",
};

export function publishSaveStatus(status: SceneSaveStatus | null) {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent(SAVE_STATUS_EVENT, { detail: status }));
}

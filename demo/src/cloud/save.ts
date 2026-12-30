import { create } from "zustand";
import { Slot, configure, sync, type SyncResult } from "./claySaves";
import { CLOUD_URL } from "./config";

/** stopped is every invader shot down, over all rounds. */
export interface Save { stopped: number; best: number; name: string; }
export const SAVE_KEY = "earth-guard";

/** False when the game is built with no server address. Saves then stay on this device. */
export const CLOUD = CLOUD_URL.length > 0;
if (CLOUD) configure({ url: CLOUD_URL });

export const save = new Slot<Save>({
    key: SAVE_KEY,
    fallback: () => ({ stopped: 0, best: 0, name: "" }),
    read: (json) => JSON.parse<Save>(json),
    write: (value) => JSON.stringify(value),
});

interface CloudState { label: string; online: boolean; data: Save; conflict: boolean; }
export const useCloud = create<CloudState>(() => ({
    label: "Saved on this device",
    online: false,
    data: save.get(),
    conflict: save.hasConflict(),
}));

function show(label: string, online: boolean): void {
    useCloud.setState({ label: label, online: online, data: save.get(), conflict: save.hasConflict() });
}

function showResult(result: SyncResult): void {
    switch (result.status) {
        case "synced":
        case "pulled":
            show("Saved online", true);
            break;
        case "conflict":
            show("Choose a save", false);
            break;
        case "offline":
            show("Offline", false);
            break;
        case "full":
            show("Cloud full. Saved on this device", false);
            break;
        case "rate-limited":
        case "busy":
            show("Saved on this device", false);
            break;
        case "error":
            console.warn("Sync failed:", result.message);
            show("Saved on this device", false);
            break;
    }
}

export async function syncNow(): Promise<void> {
    if (!CLOUD) return;
    show("Syncing", false);
    let result = await sync(SAVE_KEY);
    // Busy means the save changed while the request was running.
    if (result.status === "busy") result = await sync(SAVE_KEY);
    showResult(result);
}

export function store(value: Save): void {
    save.set(value);
    show("Saved on this device", false);
}

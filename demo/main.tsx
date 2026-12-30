import { time } from "clay";
import { syncNow, useCloud } from "./src/cloud/save";
import "./src/game/battle";
import "./src/ui/App";

const RETRY_SECONDS = 15;
let wait = 0;

syncNow();

// Try again after losing the connection.
export function update(): void {
    if (useCloud.getState().label !== "Offline") {
        wait = 0;
        return;
    }
    wait += time.unscaledDelta;
    if (wait < RETRY_SECONDS) return;
    wait = 0;
    syncNow();
}

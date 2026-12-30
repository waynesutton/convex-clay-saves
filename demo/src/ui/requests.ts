// Clay 0.5.14 can't compile async functions that capture React state setters,
// so request state lives in a store and the async work lives here.
import { create } from "zustand";
import { createLinkCode, redeemLinkCode, submitScore, topScores, unlinkOtherDevices, type ActionStatus, type ScoreEntry } from "../cloud/claySaves";
import { BOARD } from "../cloud/config";
import { save, store, syncNow } from "../cloud/save";
import { go } from "../game/state";

interface RequestState { working: boolean; message: string; code: string; expires: string; entries: ScoreEntry[]; }
export const useRequests = create<RequestState>(() => ({ working: false, message: "", code: "", expires: "", entries: [] }));

export function clearRequests(): void {
    useRequests.setState({ working: false, message: "", code: "", expires: "", entries: [] });
}

function finish(status: ActionStatus, message: string): void {
    const shown = status === "ok" ? "" : status === "offline" ? "You're offline. Try again later." : message;
    useRequests.setState({ working: false, message: shown });
}

export async function postBest(typed: string): Promise<void> {
    const name = typed.trim();
    if (name === "") {
        useRequests.setState({ message: "Enter a name" });
        return;
    }
    useRequests.setState({ working: true, message: "" });
    const current = save.get();
    if (current.name !== name) store({ stopped: current.stopped, best: current.best, name: name });
    const result = await submitScore(BOARD, name, current.best);
    finish(result.status, result.message);
    syncNow();
    if (result.status === "ok") go("scores");
}

export async function showCode(): Promise<void> {
    useRequests.setState({ working: true, message: "" });
    const result = await createLinkCode();
    finish(result.status, result.message);
    if (result.status !== "ok") return;
    const minutes = Math.max(1, Math.round((result.expiresAt - Date.now()) / 60000));
    useRequests.setState({
        code: result.code.slice(0, 4) + "-" + result.code.slice(4),
        expires: "Works once, for " + minutes + " minutes",
    });
}

export async function enterCode(typed: string): Promise<void> {
    if (typed.trim() === "") {
        useRequests.setState({ message: "Enter a code" });
        return;
    }
    useRequests.setState({ working: true, message: "" });
    const result = await redeemLinkCode(typed);
    finish(result.status, result.message);
    if (result.status !== "ok") return;
    await syncNow();
    go("title");
}

/** For a lost or sold device. It also cancels any code still showing. */
export async function unlinkOthers(): Promise<void> {
    useRequests.setState({ working: true, message: "" });
    const result = await unlinkOtherDevices();
    finish(result.status, result.message);
    if (result.status !== "ok") return;
    const count = result.unlinked;
    useRequests.setState({
        code: "",
        expires: "",
        message: count === 0 ? "No other devices are linked" : "Unlinked " + count + (count === 1 ? " device" : " devices"),
    });
}

export async function loadScores(): Promise<void> {
    useRequests.setState({ message: "Loading", entries: [] });
    const result = await topScores(BOARD, 10);
    finish(result.status, result.message);
    if (result.status !== "ok") return;
    useRequests.setState({ entries: result.entries, message: result.entries.length === 0 ? "No scores yet" : "" });
}

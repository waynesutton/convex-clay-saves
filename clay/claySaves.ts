// Online saves for Clay Engine games, backed by the convex-clay-saves component.
// Saves always go to local storage first. sync() then exchanges them with Convex.
import { storage } from "clay";

/** "full" means the cloud has no room for this save. It stays safe on this device, and retrying alone won't help. */
export type SyncStatus = "synced" | "pulled" | "conflict" | "offline" | "rate-limited" | "busy" | "full" | "error";
export interface SyncResult { status: SyncStatus; message: string; }

export type ActionStatus = "ok" | "offline" | "rate-limited" | "error";
export interface ActionResult { status: ActionStatus; message: string; }
/** expiresAt is in milliseconds since 1970. */
export interface LinkCodeResult { status: ActionStatus; message: string; code: string; expiresAt: number; }
export interface UnlinkResult { status: ActionStatus; message: string; unlinked: number; }
export interface ScoreEntry { name: string; score: number; you: boolean; }
export interface TopScoresResult { status: ActionStatus; message: string; entries: ScoreEntry[]; }

interface Session { token: string; }
/** An empty json means this device has no save yet. change counts local writes. */
interface LocalSave { json: string; revision: number; dirty: boolean; change: number; }
interface CloudCopy { waiting: boolean; json: string; revision: number; }

interface Reply { status: number; text: string; message: string; }
interface TokenReply { token: string; }
interface ErrorReply { code: string; message: string; }
interface PushReply { revision: number; }
interface SaveReply { revision: number; deleted: boolean; json?: string; }
interface LinkReply { code: string; expiresAt: number; }
interface UnlinkReply { unlinked: number; }
interface TopReply { entries: ScoreEntry[]; }

const SESSION = "clay-cloud:session";
const KEYS = "clay-cloud:keys";
const OFFLINE = 0;
const BLOCKED = -1;

let baseUrl = "";
const running = new Set<string>();

/** Pass the component's address, such as https://happy-animal-123.convex.site/clay */
export function configure(options: { url: string }): void {
    baseUrl = options.url.endsWith("/") ? options.url.slice(0, -1) : options.url;
}

// ---------------------------------------------------------------- Local saves

function readLocal(key: string): LocalSave {
    return storage.get<LocalSave>("clay-cloud:slot:" + key, { json: "", revision: 0, dirty: false, change: 0 });
}

function writeLocal(key: string, save: LocalSave): void {
    storage.set<LocalSave>("clay-cloud:slot:" + key, save);
}

function readCloudCopy(key: string): CloudCopy {
    return storage.get<CloudCopy>("clay-cloud:conflict:" + key, { waiting: false, json: "", revision: 0 });
}

function clearCloudCopy(key: string): void {
    storage.remove("clay-cloud:conflict:" + key);
}

function rememberKey(key: string): void {
    const keys = storage.get<string[]>(KEYS, []);
    if (!keys.includes(key)) storage.set<string[]>(KEYS, [...keys, key]);
}

export interface SlotOptions<T> {
    /** 1 to 64 letters, digits, dots, dashes or underscores. */
    key: string;
    fallback: () => T;
    read: (json: string) => T;
    write: (value: T) => string;
}

/** One typed save. It only touches local storage, so it works offline. */
export class Slot<T> {
    constructor(private readonly options: SlotOptions<T>) {}

    get(): T {
        const json = readLocal(this.options.key).json;
        return json === "" ? this.options.fallback() : this.options.read(json);
    }

    set(value: T): void {
        const key = this.options.key;
        const local = readLocal(key);
        rememberKey(key);
        writeLocal(key, {
            json: this.options.write(value),
            revision: local.revision,
            dirty: true,
            change: local.change + 1,
        });
    }

    /** True while the player has to choose between this device and the cloud. */
    hasConflict(): boolean {
        return readCloudCopy(this.options.key).waiting;
    }

    /** The other device's save. Call it only while hasConflict() is true. */
    getCloudCopy(): T {
        const json = readCloudCopy(this.options.key).json;
        return json === "" ? this.options.fallback() : this.options.read(json);
    }
}

/** Settles a conflict. Call sync() afterwards. */
export function resolve(key: string, keep: "local" | "cloud"): void {
    const cloud = readCloudCopy(key);
    if (!cloud.waiting) return;
    const local = readLocal(key);
    if (keep === "local") {
        writeLocal(key, { json: local.json, revision: cloud.revision, dirty: true, change: local.change + 1 });
    } else {
        writeLocal(key, { json: cloud.json, revision: cloud.revision, dirty: false, change: local.change + 1 });
    }
    clearCloudCopy(key);
}

/** Treats every local save as new, for when this device changes player. */
function detachLocalSaves(): void {
    for (const key of storage.get<string[]>(KEYS, [])) {
        const local = readLocal(key);
        writeLocal(key, { json: local.json, revision: 0, dirty: local.json !== "", change: local.change + 1 });
        clearCloudCopy(key);
    }
}

// -------------------------------------------------------------------- Network

function currentToken(): string {
    return storage.get<Session>(SESSION, { token: "" }).token;
}

function setToken(token: string): void {
    storage.set<Session>(SESSION, { token: token });
}

async function post(path: string, body: string, token: string): Promise<Reply> {
    if (baseUrl === "") return { status: BLOCKED, text: "", message: "Call configure() first" };
    try {
        const headers: Record<string, string> = { "Content-Type": "application/json" };
        if (token !== "") headers["Authorization"] = "Bearer " + token;
        const response = await fetch(baseUrl + path, { method: "POST", headers: headers, body: body });
        const text = await response.text();
        return { status: response.status, text: text, message: response.ok ? "" : errorMessage(response.status, text) };
    } catch (error) {
        const message = error instanceof Error ? error.message : "Request failed";
        // Clay runs eight requests at once and refuses the rest. The player is still online.
        if (message.includes("admission limit")) return { status: 429, text: "", message: message };
        // A host missing from clay.json is a setup mistake, not a lost connection.
        return { status: message.includes("network.httpHosts") ? BLOCKED : OFFLINE, text: "", message: message };
    }
}

function errorMessage(status: number, text: string): string {
    try {
        return JSON.parse<ErrorReply>(text).message;
    } catch {
        return "Server returned " + status;
    }
}

function failure(reply: Reply): ActionResult {
    if (reply.status === OFFLINE) return { status: "offline", message: reply.message };
    if (reply.status === 429) return { status: "rate-limited", message: reply.message };
    return { status: "error", message: reply.message };
}

/** Creates an anonymous player the first time this device goes online. */
async function ensurePlayer(): Promise<ActionResult> {
    if (currentToken() !== "") return { status: "ok", message: "" };
    if (running.has(SESSION)) return { status: "error", message: "Still connecting" };
    running.add(SESSION);
    const reply = await post("/register", "{}", "");
    running.delete(SESSION);
    if (reply.status !== 200) return failure(reply);
    setToken(JSON.parse<TokenReply>(reply.text).token);
    return { status: "ok", message: "" };
}

async function postAsPlayer(path: string, body: string): Promise<Reply> {
    const player = await ensurePlayer();
    if (player.status === "offline") return { status: OFFLINE, text: "", message: player.message };
    if (player.status === "rate-limited") return { status: 429, text: "", message: player.message };
    if (player.status === "error") return { status: BLOCKED, text: "", message: player.message };
    return await post(path, body, currentToken());
}

// ----------------------------------------------------------------------- Sync

/** Sends or fetches one save. Call it at launch and at checkpoints. */
export async function sync(key: string): Promise<SyncResult> {
    if (readCloudCopy(key).waiting) return { status: "conflict", message: "Choose a save" };
    if (running.has(key)) return { status: "busy", message: "Already syncing" };
    running.add(key);
    try {
        rememberKey(key);
        return readLocal(key).dirty ? await push(key) : await pull(key);
    } catch (error) {
        return { status: "error", message: error instanceof Error ? error.message : "Sync failed" };
    } finally {
        running.delete(key);
    }
}

function syncFailure(reply: Reply): SyncResult {
    if (reply.status === OFFLINE) return { status: "offline", message: reply.message };
    if (reply.status === 429) return { status: "rate-limited", message: reply.message };
    if (reply.status === 413 || reply.status === 507) return { status: "full", message: reply.message };
    return { status: "error", message: reply.message };
}

async function push(key: string): Promise<SyncResult> {
    const player = await ensurePlayer();
    if (player.status !== "ok") return { status: player.status, message: player.message };
    const token = currentToken();
    const sent = readLocal(key);
    const body = JSON.stringify({ key: key, baseRevision: sent.revision, json: sent.json });
    const reply = await post("/saves/push", body, token);
    if (currentToken() !== token) return { status: "busy", message: "The player changed during the sync" };

    if (reply.status === 409) {
        const cloud = JSON.parse<SaveReply>(reply.text);
        storage.set<CloudCopy>("clay-cloud:conflict:" + key, { waiting: true, json: cloud.json ?? "", revision: cloud.revision });
        return { status: "conflict", message: "Choose a save" };
    }
    if (reply.status !== 200) return syncFailure(reply);

    // The player may have saved again while the request was running.
    const now = readLocal(key);
    const unchanged = now.change === sent.change;
    writeLocal(key, { json: now.json, revision: JSON.parse<PushReply>(reply.text).revision, dirty: !unchanged, change: now.change });
    if (!unchanged) return { status: "busy", message: "Saved again during the sync" };
    return { status: "synced", message: "" };
}

async function pull(key: string): Promise<SyncResult> {
    const player = await ensurePlayer();
    if (player.status !== "ok") return { status: player.status, message: player.message };
    const token = currentToken();
    const before = readLocal(key);
    const reply = await post("/saves/load", JSON.stringify({ key: key, revision: before.revision }), token);
    if (currentToken() !== token) return { status: "busy", message: "The player changed during the sync" };
    if (reply.status !== 200) return syncFailure(reply);

    const cloud = JSON.parse<SaveReply>(reply.text);
    const now = readLocal(key);
    if (now.change !== before.change) return { status: "busy", message: "Saved again during the sync" };
    if (cloud.revision <= now.revision) return { status: "synced", message: "" };
    writeLocal(key, { json: cloud.json ?? "", revision: cloud.revision, dirty: false, change: now.change + 1 });
    return { status: "pulled", message: "" };
}

// ------------------------------------------------------------ Devices, scores

/** Makes a one-time code that links another device to this player. */
export async function createLinkCode(): Promise<LinkCodeResult> {
    const reply = await postAsPlayer("/link/create", "{}");
    if (reply.status !== 200) {
        const failed = failure(reply);
        return { status: failed.status, message: failed.message, code: "", expiresAt: 0 };
    }
    const link = JSON.parse<LinkReply>(reply.text);
    return { status: "ok", message: "", code: link.code, expiresAt: link.expiresAt };
}

/** Joins the player who made the code. Call sync() for each save afterwards. */
export async function redeemLinkCode(code: string): Promise<ActionResult> {
    const body = JSON.stringify({ code: code });
    let reply = await postAsPlayer("/link/redeem", body);
    if (reply.status === 401) {
        // This device was unlinked. A fresh player can still redeem a code.
        setToken("");
        reply = await postAsPlayer("/link/redeem", body);
    }
    if (reply.status !== 200) return failure(reply);
    detachLocalSaves();
    setToken(JSON.parse<TokenReply>(reply.text).token);
    return { status: "ok", message: "" };
}

/** Signs out every other device, such as a lost or sold one. This device keeps the player. */
export async function unlinkOtherDevices(): Promise<UnlinkResult> {
    const reply = await postAsPlayer("/devices/unlink-others", "{}");
    if (reply.status !== 200) {
        const failed = failure(reply);
        return { status: failed.status, message: failed.message, unlinked: 0 };
    }
    return { status: "ok", message: "", unlinked: JSON.parse<UnlinkReply>(reply.text).unlinked };
}

export async function submitScore(board: string, name: string, score: number): Promise<ActionResult> {
    const reply = await postAsPlayer("/scores/submit", JSON.stringify({ board: board, name: name, score: score }));
    return reply.status === 200 ? { status: "ok", message: "" } : failure(reply);
}

export async function topScores(board: string, limit: number): Promise<TopScoresResult> {
    const reply = await postAsPlayer("/scores/top", JSON.stringify({ board: board, limit: limit }));
    if (reply.status !== 200) {
        const failed = failure(reply);
        return { status: failed.status, message: failed.message, entries: [] };
    }
    return { status: "ok", message: "", entries: JSON.parse<TopReply>(reply.text).entries };
}

/**
 * Deletes the player's online data for every device. Local saves stay.
 * The next sync() creates a new player and uploads them again.
 */
export async function deletePlayer(): Promise<ActionResult> {
    if (currentToken() === "") return { status: "ok", message: "" };
    const reply = await post("/player/delete", "{}", currentToken());
    if (reply.status !== 200) return failure(reply);
    startNewPlayer();
    return { status: "ok", message: "" };
}

/** Forgets the player on this device only. Use it if the server reports an unknown token. */
export function startNewPlayer(): void {
    detachLocalSaves();
    setToken("");
}

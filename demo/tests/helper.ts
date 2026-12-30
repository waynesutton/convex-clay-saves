// Checks clay/claySaves.ts against a running backend. Use a fresh CLAY_DATA_DIR.
import { storage } from "clay";
import { expect, type Page } from "clay/test";
import {
    Slot, configure, createLinkCode, deletePlayer, redeemLinkCode, resolve, submitScore, sync, topScores,
    unlinkOtherDevices, type SyncResult,
} from "../src/cloud/claySaves";
import { BOARD, CLOUD_URL } from "../src/cloud/config";

interface Save { coins: number; note: string; }
interface Session { token: string; }
interface TokenReply { token: string; }
interface LinkReply { code: string; }

function slot(key: string): Slot<Save> {
    return new Slot<Save>({
        key: key,
        fallback: () => ({ coins: 0, note: "" }),
        read: (json) => JSON.parse<Save>(json),
        write: (value) => JSON.stringify(value),
    });
}

// Stands in for another device by calling the backend directly.
async function other(path: string, body: string, token: string): Promise<string> {
    const headers: Record<string, string> = {};
    if (token !== "") headers["Authorization"] = "Bearer " + token;
    const response = await fetch(CLOUD_URL + path, { method: "POST", headers: headers, body: body });
    return await response.text();
}

function myToken(): string {
    return storage.get<Session>("clay-cloud:session", { token: "" }).token;
}

export default async function test(page: Page): Promise<void> {
    const save = slot("save");

    // Offline: nothing is listening on this port, but it is an allowed host.
    configure({ url: "http://127.0.0.1:9/clay" });
    save.set({ coins: 1, note: "é🎮\"quotes\"" });
    expect((await sync("save")).status).toBe("offline");
    expect(save.get().coins).toBe(1);

    // A host missing from clay.json is reported as a setup error.
    configure({ url: "https://not-listed.example.com/clay" });
    expect((await sync("save")).status).toBe("error");

    configure({ url: CLOUD_URL + "/" });
    expect((await sync("save")).status).toBe("synced");
    expect((await sync("save")).status).toBe("synced");

    // Another device saves, and this one picks it up.
    await other("/saves/push", JSON.stringify({ key: "save", baseRevision: 1, json: "{\"coins\":5,\"note\":\"pc\"}" }), myToken());
    expect((await sync("save")).status).toBe("pulled");
    expect(save.get().coins).toBe(5);

    // Both devices save. The player keeps the cloud copy.
    await other("/saves/push", JSON.stringify({ key: "save", baseRevision: 2, json: "{\"coins\":8,\"note\":\"pc\"}" }), myToken());
    save.set({ coins: 6, note: "here" });
    expect((await sync("save")).status).toBe("conflict");
    expect(save.hasConflict()).toBe(true);
    expect(save.get().coins).toBe(6);
    expect(save.getCloudCopy().coins).toBe(8);
    expect((await sync("save")).status).toBe("conflict");
    resolve("save", "cloud");
    expect(save.get().coins).toBe(8);
    expect((await sync("save")).status).toBe("synced");

    // Both save again. The player keeps this device.
    await other("/saves/push", JSON.stringify({ key: "save", baseRevision: 3, json: "{\"coins\":9,\"note\":\"pc\"}" }), myToken());
    save.set({ coins: 20, note: "here" });
    expect((await sync("save")).status).toBe("conflict");
    resolve("save", "local");
    expect((await sync("save")).status).toBe("synced");
    expect((await other("/saves/load", "{\"key\":\"save\"}", myToken())).includes("20")).toBe(true);

    // A save made while a sync is running is kept and sent next time.
    save.set({ coins: 21, note: "" });
    const first = sync("save");
    expect((await sync("save")).status).toBe("busy");
    save.set({ coins: 22, note: "" });
    expect((await first).status).toBe("busy");
    expect(save.get().coins).toBe(22);
    expect((await sync("save")).status).toBe("synced");
    expect((await other("/saves/load", "{\"key\":\"save\"}", myToken())).includes("22")).toBe(true);

    // Clay refuses more than eight requests at once. That must not look like being offline.
    const crowd: Promise<SyncResult>[] = [];
    for (let i = 0; i < 12; i++) crowd.push(sync("crowd-" + i));
    const answers = (await Promise.all(crowd)).map((result) => result.status);
    expect(answers.includes("rate-limited")).toBe(true);
    expect(answers.includes("offline")).toBe(false);

    // A save too big for a database row still survives the trip.
    const big = slot("big");
    big.set({ coins: 1, note: "z".repeat(200000) });
    expect((await sync("big")).status).toBe("synced");
    await other("/saves/push", JSON.stringify({ key: "big", baseRevision: 1, json: "{\"coins\":2,\"note\":\"" + "y".repeat(200000) + "\"}" }), myToken());
    expect((await sync("big")).status).toBe("pulled");
    expect(big.get().note.length).toBe(200000);
    expect(big.get().coins).toBe(2);

    // A save the cloud has no room for stays here, and is not reported as a wait or a lost connection.
    const huge = slot("huge");
    huge.set({ coins: 7, note: "x".repeat(3 * 1024 * 1024) });
    expect((await sync("huge")).status).toBe("full");
    expect((await sync("huge")).status).toBe("full");
    expect(huge.get().coins).toBe(7);
    huge.set({ coins: 7, note: "" });
    expect((await sync("huge")).status).toBe("synced");

    // Scores.
    expect((await submitScore(BOARD, "Tester", 3)).status).toBe("ok");
    expect((await submitScore("closed", "Tester", 3)).status).toBe("error");
    const top = await topScores(BOARD, 50);
    expect(top.entries.some((entry) => entry.you && entry.name === "Tester")).toBe(true);

    // Joining another player with progress on both sides asks the player to choose.
    const host = JSON.parse<TokenReply>(await other("/register", "{}", "")).token;
    await other("/saves/push", JSON.stringify({ key: "save", baseRevision: 0, json: "{\"coins\":50,\"note\":\"host\"}" }), host);
    const code = JSON.parse<LinkReply>(await other("/link/create", "{}", host)).code;
    expect((await redeemLinkCode("WRONGONE")).status).toBe("error");
    expect((await redeemLinkCode(code)).status).toBe("ok");
    expect((await sync("save")).status).toBe("conflict");
    expect(save.getCloudCopy().coins).toBe(50);
    resolve("save", "cloud");
    expect((await sync("save")).status).toBe("synced");
    expect((await createLinkCode()).code.length).toBe(8);

    // Unlinking the others leaves this device as the only one.
    expect((await unlinkOtherDevices()).unlinked).toBe(1);
    expect((await other("/saves/list", "{}", host)).includes("bad_token")).toBe(true);
    expect((await sync("save")).status).toBe("synced");

    // Deleting the player keeps the local save. A later sync starts over.
    const old = myToken();
    expect((await deletePlayer()).status).toBe("ok");
    expect((await other("/saves/list", "{}", old)).includes("bad_token")).toBe(true);
    expect(save.get().coins).toBe(50);
    expect((await sync("save")).status).toBe("synced");
    expect(myToken() !== old).toBe(true);
    await deletePlayer();

    await page.step(1);
    console.log("HELPER TESTS PASSED");
}

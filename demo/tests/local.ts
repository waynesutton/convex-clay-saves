// The build with no server: nothing online is offered, and the save still survives a restart.
// Run it on a copy made with `npm run demo:host -- local`. Pass "again" on the second run.
import "../main";
import { process } from "clay";
import { expect, type Page } from "clay/test";
import { CLOUD, save } from "../src/cloud/save";
import { fighting, startRound, strike } from "../src/game/battle";
import { LEVELS, useGame } from "../src/game/state";

export default async function test(page: Page): Promise<void> {
    expect(CLOUD).toBe(false);
    await page.step(10);
    await expect(page.getByText("Play")).toBeVisible();
    await expect(page.getByText("Quit")).toBeVisible();
    await expect(page.getByText("Leaderboard")).toHaveCount(0);
    await expect(page.getByText("Link a device")).toHaveCount(0);
    await expect(page.getByText("Saved on this device")).toBeVisible();
    await page.screenshot({ path: "local-title.png" });
    if (process.argv.slice(2).includes("again")) {
        expect(save.get().best > 0).toBe(true);
        expect(save.get().stopped).toBe(LEVELS.length * 36);
        return;
    }
    expect(save.get().best).toBe(0);
    startRound();
    for (let level = 1; level <= LEVELS.length; level++) {
        await expect.poll(() => fighting() && useGame.getState().level === level).toBe(true);
        await page.step(30);
        strike(0, 999);
    }
    await expect.poll(() => useGame.getState().screen === "over", { timeout: 60000 }).toBe(true);
    await page.step(10);
    expect(save.get().best).toBe(useGame.getState().score);
    await expect(page.getByText("Post best")).toHaveCount(0);
    await expect(page.getByText("Play again")).toBeVisible();
    await expect(page.getByText("Saved on this device")).toBeVisible();
    await page.screenshot({ path: "local-over.png" });
}

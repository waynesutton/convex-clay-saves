// Clears both levels and checks the ending.
import "../main";
import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { fighting, startRound, strike } from "../src/game/battle";
import { LEVELS, useGame } from "../src/game/state";

export default async function test(page: Page): Promise<void> {
    startRound();
    for (let level = 1; level <= LEVELS; level++) {
        await expect.poll(() => fighting() && useGame.getState().level === level).toBe(true);
        await page.step(30);
        await page.screenshot({ path: "level-" + level + ".png" });
        strike(0, 999);
    }
    await page.step(70);
    await page.screenshot({ path: "celebrate.png" });
    await expect.poll(() => useGame.getState().screen === "over", { timeout: 60000 }).toBe(true);
    const round = useGame.getState();
    expect(round.won).toBe(true);
    expect(round.level).toBe(LEVELS);
    expect(round.stopped).toBe(LEVELS * 36);
    expect(save.get().best).toBe(round.score);
    await expect(page.getByText("You saved Earth")).toBeVisible();
    await page.screenshot({ path: "won.png" });
}

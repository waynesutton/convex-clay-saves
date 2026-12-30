// Clears every round and checks the ending.
import "../main";
import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { fighting, player, startRound, strike } from "../src/game/battle";
import { LEVELS, useGame } from "../src/game/state";

export default async function test(page: Page): Promise<void> {
    startRound();
    for (let level = 1; level <= LEVELS.length; level++) {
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
    expect(round.level).toBe(LEVELS.length);
    expect(round.stopped).toBe(LEVELS.length * 36);
    expect(save.get().best).toBe(round.score);
    await expect(page.getByText("You saved Earth")).toBeVisible();
    await page.screenshot({ path: "won.png" });

    // Leaving partway through a round, the title must come back tidy.
    startRound();
    await page.keyboard.down("KeyD");
    await page.step(200);
    await page.keyboard.up("KeyD");
    strike(-40, 20);
    useGame.setState({ screen: "over" });
    await page.step(5);
    await page.getByText("Back").click();
    await page.step(5);
    expect(player.position.x).toBe(0);
    await page.screenshot({ path: "title-again.png" });
}

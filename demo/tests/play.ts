import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { player } from "../src/game/battle";
import { useGame } from "../src/game/state";

/** For checks that wait on the backend. Clay counts waits in frames, and headless frames run much
 * faster than real time, so the default 5 seconds ends before a cloud reply arrives. */
export const ONLINE = { timeout: 600000 };

/** Plays with the keyboard, then stops shooting once enough invaders are down and waits to lose.
 * It can lose before reaching the goal. */
export async function playRound(page: Page, goal: number): Promise<number> {
    const before = save.get();
    await page.getByText(useGame.getState().screen === "over" ? "Play again" : "Play").click();
    await expect.poll(() => useGame.getState().screen === "play").toBe(true);
    let shot = false;
    await page.keyboard.down("Space");
    for (let lap = 0; useGame.getState().screen === "play"; lap++) {
        const key = lap % 2 === 0 ? "KeyD" : "KeyA";
        await page.keyboard.down(key);
        await page.step(25 + (lap * 13) % 50);
        await page.keyboard.up(key);
        expect(Math.abs(player.position.x) <= 122).toBe(true);
        const stopped = useGame.getState().stopped;
        if (!shot && stopped >= 5) {
            shot = true;
            await page.screenshot({ path: "playing.png" });
        }
        if (stopped >= goal) await page.keyboard.up("Space");
    }
    await page.keyboard.up("Space");
    const round = useGame.getState();
    expect(round.lives).toBe(0);
    expect(round.stopped > 0).toBe(true);
    expect(round.score >= round.stopped * 10).toBe(true);
    expect(save.get().stopped).toBe(before.stopped + round.stopped);
    expect(save.get().best).toBe(Math.max(before.best, round.score));
    return round.stopped;
}

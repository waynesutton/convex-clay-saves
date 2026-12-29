import type { KeyboardCode } from "clay";
import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { player } from "../src/game/arena";
import { useGame } from "../src/game/state";

/** For checks that wait on the backend. Clay counts waits in frames, and headless frames run much
 * faster than real time, so the default 5 seconds ends before a cloud reply arrives. */
export const ONLINE = { timeout: 600000 };

/** Plays a full round with the keyboard and returns the orbs collected.
 * Test randomness is seeded, so use different strides to get different saves. */
export async function playRound(page: Page, stride: number): Promise<number> {
    const before = save.get().coins;
    await page.getByText("Play").click();
    await expect.poll(() => useGame.getState().screen === "play").toBe(true);
    const keys: KeyboardCode[] = ["KeyW", "KeyD", "KeyS", "KeyA"];
    for (let lap = 0; useGame.getState().screen === "play"; lap++) {
        const key = keys[lap % 4];
        await page.keyboard.down(key);
        await page.step(stride + (lap * 13) % 50);
        await page.keyboard.up(key);
        if (lap === 4) await page.screenshot({ path: "playing.png" });
    }
    const orbs = useGame.getState().orbs;
    expect(Math.abs(player.position.x) <= 9 && Math.abs(player.position.z) <= 9).toBe(true);
    expect(orbs > 0).toBe(true);
    expect(save.get().coins).toBe(before + orbs);
    return orbs;
}

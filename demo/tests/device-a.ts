// First device: play, post a score, make a link code. "again" plays one more round.
import "../main";
import { process } from "clay";
import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { ONLINE, playRound } from "./play";

export default async function test(page: Page): Promise<void> {
    await expect(page.getByText("Saved online")).toBeVisible(ONLINE);
    await page.screenshot({ path: "title.png" });
    await playRound(page, 10);
    // A second round keeps this save well ahead of the other device's, so they always conflict.
    if (process.argv.slice(2).includes("again")) await playRound(page, 30);
    await expect(page.getByText("Saved online")).toBeVisible(ONLINE);
    await page.screenshot({ path: "over.png" });
    if (process.argv.slice(2).includes("again")) {
        console.log("STOPPED " + save.get().stopped);
        return;
    }
    await page.locator("#name").click();
    await page.keyboard.type("Ada");
    await page.getByText("Post best").click();
    await expect(page.locator(".you")).toBeVisible(ONLINE);
    await page.screenshot({ path: "scores.png" });
    await page.getByText("Back").click();
    await page.getByText("Link a device").click();
    await page.getByText("Show a code").click();
    await expect(page.locator("#code")).toBeVisible(ONLINE);
    await page.screenshot({ path: "code.png" });
    const code = document.querySelector("#code");
    console.log("CODE " + (code === undefined ? "" : code.textContent));
    console.log("STOPPED " + save.get().stopped);
}

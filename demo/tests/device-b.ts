// Second device: link with the code given as an argument, then play a round offline.
import "../main";
import { process } from "clay";
import { expect, type Page } from "clay/test";
import { configure } from "../src/cloud/claySaves";
import { save } from "../src/cloud/save";
import { ONLINE, playRound } from "./play";

export default async function test(page: Page): Promise<void> {
    const args = process.argv.slice(2);
    await expect(page.getByText("Saved online")).toBeVisible(ONLINE);
    expect(save.get().stopped).toBe(0);
    await page.getByText("Link a device").click();
    await page.locator("#link-code").click();
    await page.keyboard.type(args[0]);
    await page.locator("#link").click();
    await expect(page.getByText("Play")).toBeVisible(ONLINE);
    expect(save.get().stopped).toBe(Number(args[1]));
    await page.screenshot({ path: "linked.png" });

    // The test config allows this port, but nothing listens on it.
    configure({ url: "http://127.0.0.1:9/clay" });
    await playRound(page, 5);
    await expect(page.getByText("Offline")).toBeVisible();
    await page.screenshot({ path: "offline.png" });
    console.log("STOPPED " + save.get().stopped);
}

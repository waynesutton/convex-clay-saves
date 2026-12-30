// Second device, relaunched online after both devices saved. Expects a choice.
import "../main";
import { process } from "clay";
import { expect, type Page } from "clay/test";
import { save } from "../src/cloud/save";
import { ONLINE } from "./play";

export default async function test(page: Page): Promise<void> {
    const args = process.argv.slice(2);
    expect(args[0] !== args[1]).toBe(true); // Equal saves would not conflict
    await expect(page.getByText("Choose a save")).toBeVisible(ONLINE);
    expect(save.get().stopped).toBe(Number(args[0]));
    expect(save.getCloudCopy().stopped).toBe(Number(args[1]));
    await page.screenshot({ path: "conflict.png" });
    await page.getByText("Keep cloud save").click();
    await expect(page.getByText("Saved online")).toBeVisible(ONLINE);
    expect(save.get().stopped).toBe(Number(args[1]));
    console.log("CONFLICT SETTLED");
}

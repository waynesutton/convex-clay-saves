import "../main";
import { expect, type Page } from "clay/test";

/** The title screen has a Quit button. A headless test has no window to close, so this checks the
 * button is there and can be pressed. In a window, the same press ends the game. */
export default async function test(page: Page): Promise<void> {
    await expect(page.getByText("Quit")).toBeVisible();
    await page.step(30);
    await page.screenshot({ path: "title-quit.png" });
    await page.getByText("Quit").click();
    await page.step(5);
}

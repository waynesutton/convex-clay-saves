// The helper has one source, clay/claySaves.ts. The demo holds a copy.
import { cpSync, existsSync, readFileSync } from "node:fs";
const from = new URL("../clay/claySaves.ts", import.meta.url);
const to = new URL("../demo/src/cloud/claySaves.ts", import.meta.url);
if (process.argv[2] === "copy") {
  cpSync(from, to);
  console.log("Copied clay/claySaves.ts into the demo.");
} else if (!existsSync(to) || readFileSync(from, "utf8") !== readFileSync(to, "utf8")) {
  console.error("The demo's helper is out of date. Edit clay/claySaves.ts, then run: npm run helper:sync");
  process.exit(1);
}

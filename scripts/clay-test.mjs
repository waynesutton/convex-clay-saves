// Runs the helper tests and a two-device playthrough in Clay.
// Needs `npm run dev` running on a local Convex backend. Uses copies, so your saves are untouched.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "orb-run-"));
const demo = join(work, "demo");
const shots = join(root, "demo/.agents/test");
cpSync(join(root, "demo"), demo, { recursive: true, filter: (path) => !/[\\/](\.agents|dist)$/.test(path) });

const config = JSON.parse(readFileSync(join(demo, "clay.json"), "utf8"));
config.network.httpHosts = [{ host: "127.0.0.1", ports: [3211, 9] }];
writeFileSync(join(demo, "clay.json"), JSON.stringify(config));
writeFileSync(
  join(demo, "src/cloud/config.ts"),
  'export const CLOUD_URL = "http://127.0.0.1:3211/clay";\nexport const BOARD = "orb-run";\n',
);

function run(name, device, args = []) {
  const out = join(shots, `${name}${args.includes("again") ? "-again" : ""}`);
  mkdirSync(out, { recursive: true });
  const result = spawnSync(
    "clay",
    ["test", `tests/${name}.ts`, "--timeout", "90", "--size", "1280x720", "--out", out, ...(args.length ? ["--", ...args] : [])],
    { cwd: demo, encoding: "utf8", env: { ...process.env, CLAY_DATA_DIR: join(work, device) } },
  );
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`;
  if (result.status !== 0) {
    console.error(output || result.error?.message);
    console.error(`FAILED: ${name}`);
    process.exit(1);
  }
  console.log(`passed: ${name} ${args.join(" ")}`);
  return (label) => output.match(new RegExp(`${label} (\\S+)`))?.[1] ?? "";
}

run("helper", "helper");
const first = run("device-a", "a");
const offline = run("device-b", "b", [first("CODE"), first("COINS")]);
const again = run("device-a", "a", ["again"]);
run("device-b-conflict", "b", [offline("COINS"), again("COINS")]);
rmSync(work, { recursive: true, force: true });
console.log("All Clay tests passed. Screenshots are in demo/.agents/test.");

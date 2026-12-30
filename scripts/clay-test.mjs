// Runs the helper tests and a two-device playthrough in Clay. Uses copies, so your saves are untouched.
// With no address, it needs `npm run dev` running on a local Convex backend.
// To test a cloud dev deployment: npm run test:clay -- https://happy-animal-123.convex.site
// Test players and their scores stay behind, so never point it at production.
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const url = new URL(process.argv[2] ?? "http://127.0.0.1:3211");
if (url.hostname.endsWith(".convex.cloud")) {
  console.error("Use the address ending in .convex.site. HTTP routes are not served from .convex.cloud.");
  process.exit(1);
}
const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80);

const root = fileURLToPath(new URL("..", import.meta.url));
const work = mkdtempSync(join(tmpdir(), "earth-guard-"));
const demo = join(work, "demo");
const shots = join(root, "demo/.agents/test");
cpSync(join(root, "demo"), demo, { recursive: true, filter: (path) => !/[\\/](\.agents|dist)$/.test(path) });

const config = JSON.parse(readFileSync(join(demo, "clay.json"), "utf8"));
// Port 9 has nothing listening, which is how the tests go offline.
config.network.httpHosts =
  url.hostname === "127.0.0.1"
    ? [{ host: "127.0.0.1", ports: [port, 9] }]
    : [{ host: url.hostname, ports: [port] }, { host: "127.0.0.1", ports: [9] }];
writeFileSync(join(demo, "clay.json"), JSON.stringify(config));
writeFileSync(
  join(demo, "src/cloud/config.ts"),
  `export const CLOUD_URL = "${url.origin}/clay";\nexport const BOARD = "earth-guard";\n`,
);

function run(name, device, args = []) {
  const out = join(shots, `${name}${args.includes("again") ? "-again" : ""}`);
  mkdirSync(out, { recursive: true });
  // Clay counts the timeout in frames, which run much faster than real time without a window.
  const result = spawnSync(
    "clay",
    ["test", `tests/${name}.ts`, "--timeout", "3600", "--size", "1280x720", "--out", out, ...(args.length ? ["--", ...args] : [])],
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
run("win", "win");
const first = run("device-a", "a");
const offline = run("device-b", "b", [first("CODE"), first("STOPPED")]);
const again = run("device-a", "a", ["again"]);
run("device-b-conflict", "b", [offline("STOPPED"), again("STOPPED")]);
rmSync(work, { recursive: true, force: true });
console.log("All Clay tests passed. Screenshots are in demo/.agents/test.");

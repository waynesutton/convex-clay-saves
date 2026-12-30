// Makes a copy of the demo that is ready for `clay publish`, in .publish/earth-guard.
// The copy uses no server: saves stay on the player's device, and the leaderboard and linking are hidden.
// It keeps the gameId Clay gave it on the first publish, so run this again before every update.
// Pass a version for an update: npm run demo:publish-copy -- 1.0.1
// Add --with-private to keep the working copy's private game files in the published game.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const out = join(root, ".publish/earth-guard");
const args = process.argv.slice(2);
const withPrivate = args.includes("--with-private");
const version = args.find((arg) => !arg.startsWith("--"));
if (version !== undefined && !/^\d+(\.\d+){0,3}$/.test(version)) {
  console.error("The version is one to four numbers with dots between them, such as 1.0.1");
  process.exit(1);
}

const settings = join(out, "clay.json");
const kept = existsSync(settings) ? JSON.parse(readFileSync(settings, "utf8")) : {};

// Clay's own folder stays, because it remembers the build.
mkdirSync(out, { recursive: true });
for (const name of readdirSync(out)) if (name !== ".clay") rmSync(join(out, name), { recursive: true });
// Private files in the working copy stay out of the published game unless asked for.
const skip = withPrivate ? /[\\/](\.agents|\.clay|dist|tests)$/ : /[\\/](\.agents|\.clay|dist|tests|secrets\.ts)$/;
cpSync(join(root, "demo"), out, { recursive: true, filter: (path) => !skip.test(path) });

const entry = join(out, "main.tsx");
if (!withPrivate) writeFileSync(entry, readFileSync(entry, "utf8").split("\n").filter((line) => !line.includes("secrets")).join("\n"));
const address = join(out, "src/cloud/config.ts");
writeFileSync(address, readFileSync(address, "utf8").replace(/CLOUD_URL = "[^"]*"/, 'CLOUD_URL = ""'));

const config = JSON.parse(readFileSync(settings, "utf8"));
delete config.network;
if (kept.gameId !== undefined) config.gameId = kept.gameId;
config.version = version ?? kept.version ?? "1.0.0";
writeFileSync(settings, JSON.stringify(config, null, 2) + "\n");

// Nothing private and no server address may be left in the copy.
function files(folder) {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (name === "node_modules" || name === ".clay") return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}
const leaks = withPrivate ? [] : files(out).filter((path) => /\.(ts|tsx|json|css)$/.test(path) && readFileSync(path, "utf8").includes("secrets"));
if (leaks.length > 0 || config.network !== undefined || !readFileSync(address, "utf8").includes('CLOUD_URL = ""')) {
  console.error("Stopped: the copy still has a private file or a server address in it.", leaks.join(" "));
  process.exit(1);
}

execFileSync("clay", ["check"], { cwd: out, stdio: "inherit" });
console.log(`Ready in .publish/earth-guard${withPrivate ? ", with private files" : ""}, version ${config.version}${config.gameId ? ", game " + config.gameId : ", not published yet"}.`);

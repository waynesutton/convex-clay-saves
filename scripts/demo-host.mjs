// Points the demo at a Convex deployment: npm run demo:host -- https://happy-animal-123.convex.site
// With no address, it uses the deployment in .env.local.
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const file = (path) => new URL(`../${path}`, import.meta.url);
let address = process.argv[2];
if (address === undefined && existsSync(file(".env.local"))) {
  address = readFileSync(file(".env.local"), "utf8").match(/CONVEX_SITE_URL=["']?([^"'\s]+)/)?.[1];
}
if (address === undefined) {
  console.error("Run `npm run dev` first, or pass your .convex.site address.");
  process.exit(1);
}
const url = new URL(address);
if (url.hostname.endsWith(".convex.cloud")) {
  console.error("Use the address ending in .convex.site. HTTP routes are not served from .convex.cloud.");
  process.exit(1);
}
const port = Number(url.port) || (url.protocol === "https:" ? 443 : 80);

const config = JSON.parse(readFileSync(file("demo/clay.json"), "utf8"));
config.network.httpHosts = [{ host: url.hostname, ports: [port] }];
writeFileSync(file("demo/clay.json"), JSON.stringify(config, null, 2) + "\n");

const source = readFileSync(file("demo/src/cloud/config.ts"), "utf8");
writeFileSync(
  file("demo/src/cloud/config.ts"),
  source.replace(/CLOUD_URL = "[^"]*"/, `CLOUD_URL = "${url.origin}/clay"`),
);
console.log(`The demo now uses ${url.origin}/clay`);

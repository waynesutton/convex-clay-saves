import { ClaySaves } from "convex-clay-saves";
import { components } from "./_generated/api.js";
import { internalQuery } from "./_generated/server.js";

const claySaves = new ClaySaves(components.claySaves);

/** How full the saves are: run `npx convex run storage:usage`. */
export const usage = internalQuery({
  args: {},
  handler: (ctx) => claySaves.storageUsage(ctx),
});

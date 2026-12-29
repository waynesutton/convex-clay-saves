/// <reference types="vite/client" />
import type { TestConvex } from "convex-test";
import type { GenericSchema, SchemaDefinition } from "convex/server";
import rateLimiter from "@convex-dev/rate-limiter/test";
import schema from "./component/schema.js";

const modules = import.meta.glob("./component/**/*.ts");

/** Registers the component and its rate limiter with a convex-test instance. */
export function register(
  t: TestConvex<SchemaDefinition<GenericSchema, boolean>>,
  name = "claySaves",
) {
  t.registerComponent(name, schema, modules);
  rateLimiter.register(t, `${name}/rateLimiter`);
}

export default { register, schema, modules };

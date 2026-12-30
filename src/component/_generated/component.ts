/* eslint-disable */
/**
 * Generated `ComponentApi` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type { FunctionReference } from "convex/server";

/**
 * A utility for referencing a Convex component's exposed API.
 *
 * Useful when expecting a parameter like `components.myComponent`.
 * Usage:
 * ```ts
 * async function myFunction(ctx: QueryCtx, component: ComponentApi) {
 *   return ctx.runQuery(component.someFile.someQuery, { ...args });
 * }
 * ```
 */
export type ComponentApi<Name extends string | undefined = string | undefined> =
  {
    players: {
      getByTokenHash: FunctionReference<
        "query",
        "internal",
        { tokenHash: string },
        string | null,
        Name
      >;
      largest: FunctionReference<
        "query",
        "internal",
        { limit: number },
        Array<{ bytes: number; createdAt: number; playerId: string }>,
        Name
      >;
      remove: FunctionReference<
        "mutation",
        "internal",
        { playerId: string },
        boolean,
        Name
      >;
    };
    scores: {
      remove: FunctionReference<
        "mutation",
        "internal",
        { board: string; playerId: string },
        boolean,
        Name
      >;
      submit: FunctionReference<
        "mutation",
        "internal",
        { board: string; name: string; playerId: string; score: number },
        { best: number; improved: boolean },
        Name
      >;
      top: FunctionReference<
        "query",
        "internal",
        { board: string; limit: number },
        Array<{ name: string; playerId: string; score: number }>,
        Name
      >;
    };
    storage: {
      usage: FunctionReference<
        "query",
        "internal",
        {},
        {
          level: "ok" | "warning" | "full";
          limitBytes: number;
          percent: number;
          usedBytes: number;
        },
        Name
      >;
    };
  };

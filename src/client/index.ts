import type {
  GenericActionCtx,
  GenericDataModel,
  GenericMutationCtx,
  GenericQueryCtx,
} from "convex/server";
import type { ComponentApi } from "../component/_generated/component.js";
import { sha256 } from "../component/crypto.js";

type RunQueryCtx = Pick<GenericQueryCtx<GenericDataModel>, "runQuery">;
type RunMutationCtx = Pick<GenericMutationCtx<GenericDataModel>, "runMutation">;
type ActionCtx = Pick<GenericActionCtx<GenericDataModel>, "runQuery">;

/** Server-side access for your own Convex functions. Never expose it to players directly. */
export class ClaySaves {
  constructor(private readonly component: ComponentApi) {}

  /** Call from an action. Turns a player's token into their ID, or null. */
  async getPlayerId(ctx: ActionCtx, token: string): Promise<string | null> {
    return await ctx.runQuery(this.component.players.getByTokenHash, {
      tokenHash: await sha256(token),
    });
  }

  submitScore(
    ctx: RunMutationCtx,
    entry: { playerId: string; board: string; name: string; score: number },
  ): Promise<{ best: number; improved: boolean }> {
    return ctx.runMutation(this.component.scores.submit, entry);
  }

  topScores(
    ctx: RunQueryCtx,
    board: string,
    limit = 10,
  ): Promise<{ playerId: string; name: string; score: number }[]> {
    return ctx.runQuery(this.component.scores.top, { board, limit });
  }

  removeScore(
    ctx: RunMutationCtx,
    board: string,
    playerId: string,
  ): Promise<boolean> {
    return ctx.runMutation(this.component.scores.remove, { board, playerId });
  }

  /** How much of MAX_TOTAL_MB is used. The level is "warning" from 80%. */
  storageUsage(ctx: RunQueryCtx): Promise<{
    usedBytes: number;
    limitBytes: number;
    percent: number;
    level: "ok" | "warning" | "full";
  }> {
    return ctx.runQuery(this.component.storage.usage, {});
  }

  /** Who holds the most save data, largest first. Use it with deletePlayer if the space fills up. */
  largestPlayers(
    ctx: RunQueryCtx,
    limit = 10,
  ): Promise<{ playerId: string; bytes: number; createdAt: number }[]> {
    return ctx.runQuery(this.component.players.largest, { limit });
  }

  /** Deletes the player's saves, files, scores, devices and codes. */
  deletePlayer(ctx: RunMutationCtx, playerId: string): Promise<boolean> {
    return ctx.runMutation(this.component.players.remove, { playerId });
  }
}

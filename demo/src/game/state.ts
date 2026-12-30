import { create } from "zustand";

export type Screen = "title" | "play" | "over" | "link" | "scores";
export type Power = "" | "spread" | "rapid" | "shield";
export const LIVES = 3;
export const LEVELS = 2;

interface GameState {
    screen: Screen;
    score: number;
    /** Invaders stopped this round. */
    stopped: number;
    lives: number;
    level: number;
    /** True once the last level is cleared. */
    won: boolean;
    /** Points multiplier. It grows with shots that hit and drops back on a miss. */
    multiplier: number;
    power: Power;
    banner: string;
}

export const useGame = create<GameState>(() => ({
    screen: "title", score: 0, stopped: 0, lives: LIVES, level: 1, won: false, multiplier: 1, power: "", banner: "",
}));

export function go(screen: Screen): void {
    useGame.setState({ screen: screen });
}

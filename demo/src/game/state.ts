import { create } from "zustand";

export type Screen = "title" | "play" | "over" | "link" | "scores";
export type Power = "" | "spread" | "rapid" | "shield";
export const LIVES = 3;

export interface Level {
    name: string;
    /** Height of the top row at the start. Lower is closer to the player. */
    top: number;
    /** Time between steps. Below 1 marches faster. */
    step: number;
    /** Seconds before the first dive, then between dives. */
    firstDive: number;
    diveEvery: number;
    diveSpeed: number;
    /** Seconds between shots, and how fast they fall. */
    shotEvery: number;
    shotSpeed: number;
}
/** The rounds, in the order they're played. */
export const LEVELS: Level[] = [
    { name: "Easy", top: 70, step: 1.25, firstDive: 12, diveEvery: 7, diveSpeed: 40, shotEvery: 2.2, shotSpeed: 44 },
    { name: "Medium", top: 64, step: 0.95, firstDive: 7, diveEvery: 4.5, diveSpeed: 53, shotEvery: 1.4, shotSpeed: 60 },
    { name: "Hard", top: 58, step: 0.78, firstDive: 3, diveEvery: 2.8, diveSpeed: 64, shotEvery: 0.9, shotSpeed: 76 },
];

interface GameState {
    screen: Screen;
    score: number;
    /** Invaders stopped this game. */
    stopped: number;
    lives: number;
    /** The round being played, from 1. */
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

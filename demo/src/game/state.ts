import { create } from "zustand";

export type Screen = "title" | "play" | "over" | "link" | "scores";
export const ROUND_SECONDS = 30;

interface GameState { screen: Screen; timeLeft: number; orbs: number; }
export const useGame = create<GameState>(() => ({ screen: "title", timeLeft: ROUND_SECONDS, orbs: 0 }));

export function go(screen: Screen): void {
    useGame.setState({ screen: screen });
}

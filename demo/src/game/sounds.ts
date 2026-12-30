// Every sound is made here at startup, so the demo needs no audio files.
import { AudioBuffer, audio } from "clay";

const RATE = 24000;

/** A tone that slides between two pitches and fades out. noise mixes in static, from 0 to 1. */
export function tone(from: number, to: number, seconds: number, noise: number): AudioBuffer {
    const clip = new AudioBuffer({ length: Math.floor(RATE * seconds), sampleRate: RATE });
    const samples = clip.getChannelData(0);
    let phase = 0;
    let hiss = 0;
    for (let i = 0; i < samples.length; i++) {
        const t = i / samples.length;
        phase += (from + (to - from) * t) / RATE;
        // Holding each random value for a few samples gives the static a chunky, 8-bit sound.
        if (i % 5 === 0) hiss = Math.random() * 2 - 1;
        const square = phase % 1 < 0.5 ? 1 : -1;
        samples[i] = (square * (1 - noise) + hiss * noise) * (1 - t) * (1 - t) * 0.3;
    }
    return clip;
}

const shot = tone(1150, 240, 0.13, 0.05);
const pop = tone(420, 70, 0.2, 0.6);
const chip = tone(200, 90, 0.05, 0.8);
const crash = tone(170, 28, 0.8, 0.75);
const bonus = tone(300, 1400, 0.35, 0);
const pickup = tone(520, 1050, 0.28, 0);
const alarm = tone(640, 480, 0.2, 0);
const win = [tone(262, 262, 0.16, 0), tone(330, 330, 0.16, 0), tone(392, 392, 0.16, 0), tone(523, 523, 0.6, 0)];
const steps = [tone(92, 88, 0.11, 0), tone(82, 78, 0.11, 0), tone(73, 70, 0.11, 0), tone(65, 62, 0.11, 0)];

export const play = {
    shot: (): void => audio.playOneShot(shot, 0.35),
    pop: (pitch: number): void => audio.playOneShot(pop, 0.55, undefined, pitch),
    chip: (): void => audio.playOneShot(chip, 0.3),
    crash: (): void => audio.playOneShot(crash, 0.9),
    bonus: (): void => audio.playOneShot(bonus, 0.6),
    pickup: (): void => audio.playOneShot(pickup, 0.6),
    alarm: (): void => audio.playOneShot(alarm, 0.18),
    win: (note: number): void => audio.playOneShot(win[note], 0.7),
    step: (count: number): void => audio.playOneShot(steps[count % 4], 0.8),
};

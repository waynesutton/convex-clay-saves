// The round itself: the cannon, the invaders and everything they fire.
import { Mesh } from "three";
import { input, scene, type KeyboardCode } from "clay";
import { save, store, syncNow } from "../cloud/save";
import { damage, rebuild, showBunkers } from "./bunkers";
import { shake } from "./sky";
import { play } from "./sounds";
import { burst } from "./sparks";
import {
    GREEN, YELLOW, bolt, brute, cannon, logo, rapidCapsule, saucer, scout, shieldCapsule, shieldRing,
    spreadCapsule, spriteOf, zap, type Art,
} from "./sprites";
import { LEVELS, LIVES, go, useGame, type Power } from "./state";

const TICK = 1 / 60;
const EDGE = 122;
const GROUND = -64;
const SHIP_BONUS = 500; // For each ship left at the end
const COLUMNS = 9;
const ROWS = 4;
const POWER_SECONDS = 9;
const WIN_SECONDS = 2.2;
const FIREWORKS = [YELLOW, GREEN, 0xff6d92, 0x5ad7ff];
const STREAK = 4; // Hits in a row for each level of the multiplier
const POINTS = [40, 30, 20, 10];

interface Invader { view: Mesh; art: Art; column: number; row: number; alive: boolean; diving: boolean; sway: number; }
interface Shot { view: Mesh; live: boolean; dx: number; dy: number; /** A miss with this shot lowers the multiplier. */ counts: boolean; }

function add(art: Art, x: number, y: number, z: number): Mesh {
    const view = spriteOf(art);
    view.position.set(x, y, z);
    scene.add(view);
    return view;
}

function shots(art: Art, count: number): Shot[] {
    const made: Shot[] = [];
    for (let i = 0; i < count; i++) {
        const view = add(art, 0, 0, 3);
        view.visible = false;
        made.push({ view: view, live: false, dx: 0, dy: 0, counts: false });
    }
    return made;
}

const title = add(logo, 0, 7, 1);
title.scale.set(2, 2, 1);
export const player = add(cannon, 0, GROUND, 2);
const ring = add(shieldRing, 0, GROUND + 5, 2);
const visitor = add(saucer, 0, 78, 2);
visitor.visible = false;
const capsules: { power: Power; view: Mesh }[] = [
    { power: "spread", view: add(spreadCapsule, 0, 0, 3) },
    { power: "rapid", view: add(rapidCapsule, 0, 0, 3) },
    { power: "shield", view: add(shieldCapsule, 0, 0, 3) },
];
const bolts = shots(bolt, 18);
const zaps = shots(zap, 10);
const invaders: Invader[] = [];
for (let row = 0; row < ROWS; row++) {
    for (let column = 0; column < COLUMNS; column++) {
        const art = row < 2 ? brute : scout;
        invaders.push({ view: add(art, 0, 0, 1), art: art, column: column, row: row, alive: true, diving: false, sway: 0 });
    }
}

/** speed is 1 for normal time, less for slow motion. Nothing can hurt the player while safe is true. */
export const control = { speed: 1, safe: false };

let rested = false; // True while everyone is lined up for the title
let spare = 0; // Time not yet simulated
let marchX = 0;
let marchY = 0;
let direction = 1;
let stepIn = 0;
let stepCount = 0;
let reload = 0;
let zapIn = 0;
let diveIn = 0;
let visitorIn = 0;
let visitorSpeed = 0;
let alarmIn = 0;
let powerLeft = 0;
let streak = 0;
let respawnIn = 0; // Above 0 while the cannon is gone
let safeFor = 0;
let nextLevelIn = 0;
let winIn = 0; // Above 0 from the last hit to the end screen
let bannerLeft = 0;

function close(a: Mesh, b: Mesh, width: number, height: number): boolean {
    return Math.abs(a.position.x - b.position.x) < width && Math.abs(a.position.y - b.position.y) < height;
}

function homeX(invader: Invader): number {
    return marchX + (invader.column - (COLUMNS - 1) / 2) * 19;
}
function homeY(invader: Invader): number {
    return marchY - invader.row * 14;
}

function clearShots(): void {
    for (const shot of bolts) { shot.live = false; shot.view.visible = false; }
    for (const shot of zaps) { shot.live = false; shot.view.visible = false; }
}

function announce(text: string): void {
    bannerLeft = 1.4;
    useGame.setState({ banner: text });
}

/** How hard the invaders push. Level 2 is a real step up. */
function pace(level: number): number {
    return level === 1 ? 1 : 2.4;
}

function lineUp(level: number): void {
    marchX = 0;
    marchY = level === 1 ? 70 : 60; // Level 2 starts closer
    direction = 1;
    stepIn = 0.6;
    stepCount = 0;
    zapIn = 1.4;
    diveIn = level === 1 ? 9 : 4;
    visitorIn = 7 + Math.random() * 6;
    visitor.visible = false;
    for (const invader of invaders) {
        invader.alive = true;
        invader.diving = false;
        invader.view.visible = true;
        invader.view.material = invader.art.frames[0];
        invader.view.position.set(homeX(invader), homeY(invader), 1);
    }
    rebuild();
}

function setPower(power: Power): void {
    powerLeft = power === "" ? 0 : POWER_SECONDS;
    useGame.setState({ power: power });
}

/** The invaders as they wait behind the title. */
function rest(): void {
    rested = true;
    clearShots();
    for (const capsule of capsules) capsule.view.visible = false;
    setPower("");
    player.position.x = 0;
    lineUp(1);
}
rest();

export function startRound(): void {
    rest();
    rested = false;
    spare = 0;
    reload = 0;
    streak = 0;
    respawnIn = 0;
    safeFor = 0;
    nextLevelIn = 0;
    winIn = 0;
    control.speed = 1;
    control.safe = false;
    useGame.setState({ screen: "play", score: 0, stopped: 0, lives: LIVES, level: 1, won: false, multiplier: 1 });
    announce("Level 1");
}

function finishRound(): void {
    const round = useGame.getState();
    const before = save.get();
    store({ stopped: before.stopped + round.stopped, best: Math.max(before.best, round.score), name: before.name });
    control.speed = 1;
    control.safe = false;
    useGame.setState({ banner: "" });
    go("over");
    syncNow();
}

function multiplierNow(): number {
    return Math.min(5, 1 + Math.floor(streak / STREAK));
}

function scored(points: number, invader: boolean): void {
    streak++;
    const round = useGame.getState();
    useGame.setState({
        score: round.score + points * round.multiplier,
        stopped: round.stopped + (invader ? 1 : 0),
        multiplier: multiplierNow(),
    });
}

/** A miss takes back two hits, so aiming beats holding fire but one slip isn't the end. */
function missed(): void {
    streak = Math.max(0, Math.min(streak, STREAK * 4) - 2);
    if (useGame.getState().multiplier !== multiplierNow()) useGame.setState({ multiplier: multiplierNow() });
}

function fire(pool: Shot[], x: number, y: number, dx: number, dy: number, counts: boolean): boolean {
    for (const shot of pool) {
        if (shot.live) continue;
        shot.live = true;
        shot.dx = dx;
        shot.dy = dy;
        shot.counts = counts;
        shot.view.position.x = x;
        shot.view.position.y = y;
        shot.view.visible = true;
        return true;
    }
    return false;
}

function spend(shot: Shot): void {
    shot.live = false;
    shot.view.visible = false;
}

function hitPlayer(): void {
    if (respawnIn > 0 || safeFor > 0 || control.safe) return;
    if (useGame.getState().power === "shield") {
        setPower("");
        safeFor = 0.8;
        burst(player.position.x, GROUND + 6, 0x5ad7ff, 26, 60);
        shake(4);
        play.chip();
        return;
    }
    burst(player.position.x, GROUND, GREEN, 50, 80);
    burst(player.position.x, GROUND, 0xffffff, 20, 50);
    shake(12);
    play.crash();
    streak = 0;
    missed();
    setPower("");
    clearShots();
    player.visible = false;
    respawnIn = 1.5;
    useGame.setState({ lives: useGame.getState().lives - 1 });
}

function destroy(invader: Invader): void {
    // A diving invader is worth double.
    scored(POINTS[invader.row] * (invader.diving ? 2 : 1), true);
    invader.alive = false;
    invader.diving = false;
    invader.view.visible = false;
    burst(invader.view.position.x, invader.view.position.y, invader.row < 2 ? YELLOW : GREEN, 16, 55);
    shake(2);
    play.pop(0.8 + Math.min(12, streak) * 0.06);
}

/** Destroys every invader and enemy shot within reach of x. */
export function strike(x: number, reach: number): void {
    for (const invader of invaders) {
        if (invader.alive && Math.abs(invader.view.position.x - x) < reach) destroy(invader);
    }
    for (const shot of zaps) {
        if (shot.live && Math.abs(shot.view.position.x - x) < reach) spend(shot);
    }
}

/** True while there are invaders to fight and a ship to fight them with. */
export function fighting(): boolean {
    return useGame.getState().screen === "play" && respawnIn <= 0 && nextLevelIn <= 0 && winIn <= 0;
}

function movePlayer(aim: number, shooting: boolean): void {
    if (respawnIn > 0) {
        respawnIn -= TICK;
        if (respawnIn > 0) return;
        if (useGame.getState().lives <= 0) {
            finishRound();
            return;
        }
        player.position.x = 0;
        safeFor = 2;
    }
    safeFor = Math.max(0, safeFor - TICK);
    player.visible = safeFor === 0 || Math.floor(safeFor * 12) % 2 === 0;
    player.position.x = Math.max(-EDGE, Math.min(EDGE, player.position.x + aim * 125 * TICK));

    reload -= TICK;
    if (!shooting || reload > 0 || nextLevelIn > 0 || winIn > 0) return;
    const power = useGame.getState().power;
    if (!fire(bolts, player.position.x, GROUND + 7, 0, 230, true)) return;
    if (power === "spread") {
        fire(bolts, player.position.x - 3, GROUND + 6, -55, 220, false);
        fire(bolts, player.position.x + 3, GROUND + 6, 55, 220, false);
    }
    reload = power === "rapid" ? 0.13 : 0.36;
    play.shot();
}

function march(alive: Invader[], push: number): void {
    stepIn -= TICK;
    if (stepIn > 0) return;
    // Fewer invaders and later levels both march faster.
    stepIn = Math.max(0.05, (0.07 + 0.42 * alive.length / invaders.length) * Math.pow(0.9, push - 1));
    stepCount++;
    play.step(stepCount);
    let turn = false;
    for (const invader of alive) {
        if (!invader.diving && Math.abs(homeX(invader) + direction * 4) > EDGE) turn = true;
    }
    if (turn) {
        direction = -direction;
        marchY -= 6;
    } else {
        marchX += direction * 4;
    }
    for (const invader of alive) invader.view.material = invader.art.frames[stepCount % 2];
}

function moveInvaders(alive: Invader[], push: number): void {
    march(alive, push);

    diveIn -= TICK;
    if (diveIn <= 0) {
        diveIn = Math.max(1.6, 5.5 - push * 0.7) * (0.7 + Math.random() * 0.6);
        const diver = alive[Math.floor(Math.random() * alive.length)];
        if (!diver.diving && respawnIn <= 0) {
            diver.diving = true;
            diver.sway = 0;
        }
    }

    for (const invader of alive) {
        const at = invader.view.position;
        if (!invader.diving) {
            at.x = homeX(invader);
            at.y = homeY(invader);
            if (at.y < -26) {
                damage(at.x - 4, at.y - 4, 3);
                damage(at.x + 4, at.y - 4, 3);
            }
            // Reaching the ground ends the round, however many lives are left.
            if (at.y < GROUND + 10 && respawnIn <= 0 && !control.safe) {
                useGame.setState({ lives: 1 });
                safeFor = 0;
                setPower("");
                hitPlayer();
                return;
            }
            continue;
        }
        invader.sway += TICK;
        at.y -= (46 + push * 5) * TICK;
        at.x += (Math.sin(invader.sway * 5) * 50 + Math.max(-28, Math.min(28, player.position.x - at.x))) * TICK;
        if (close(invader.view, player, 12, 7) && respawnIn <= 0 && safeFor === 0) {
            destroy(invader);
            hitPlayer();
        } else if (at.y < -98) {
            invader.diving = false; // Missed, so back into line
        }
    }

    zapIn -= TICK;
    if (zapIn > 0 || respawnIn > 0) return;
    zapIn = Math.max(0.28, 1.65 - push * 0.2) * (0.6 + Math.random() * 0.8);
    // Half the shots come from whoever is closest to being above the cannon.
    let shooter = alive[Math.floor(Math.random() * alive.length)];
    if (Math.random() < 0.5) {
        for (const invader of alive) {
            const nearer = Math.abs(invader.view.position.x - player.position.x) < Math.abs(shooter.view.position.x - player.position.x);
            if (nearer) shooter = invader;
        }
    }
    fire(zaps, shooter.view.position.x, shooter.view.position.y - 7, 0, -(52 + push * 7), false);
}

function moveVisitor(): void {
    if (!visitor.visible) {
        visitorIn -= TICK;
        if (visitorIn > 0) return;
        visitorIn = 14 + Math.random() * 8;
        visitorSpeed = Math.random() < 0.5 ? 48 : -48;
        visitor.position.x = visitorSpeed > 0 ? -170 : 170;
        visitor.visible = true;
        alarmIn = 0;
        return;
    }
    visitor.position.x += visitorSpeed * TICK;
    alarmIn -= TICK;
    if (alarmIn <= 0) {
        alarmIn = 0.24;
        play.alarm();
    }
    if (Math.abs(visitor.position.x) > 172) visitor.visible = false;
}

function moveBolts(alive: Invader[]): void {
    for (const shot of bolts) {
        if (!shot.live) continue;
        const at = shot.view.position;
        at.x += shot.dx * TICK;
        at.y += shot.dy * TICK;
        if (at.y > 92) {
            spend(shot);
            if (shot.counts) missed();
            continue;
        }
        if (damage(at.x, at.y + 3, 2)) {
            spend(shot);
            if (shot.counts) missed();
            continue;
        }
        if (visitor.visible && close(shot.view, visitor, 9, 7)) {
            spend(shot);
            visitor.visible = false;
            scored(150, false);
            burst(at.x, visitor.position.y, 0xff3b6b, 34, 75);
            shake(5);
            play.bonus();
            const capsule = capsules[Math.floor(Math.random() * capsules.length)];
            capsule.view.position.x = Math.max(-EDGE, Math.min(EDGE, visitor.position.x));
            capsule.view.position.y = visitor.position.y;
            capsule.view.visible = true;
            continue;
        }
        for (const invader of alive) {
            if (!invader.alive || !close(shot.view, invader.view, 7, 7)) continue;
            spend(shot);
            destroy(invader);
            break;
        }
    }
}

function moveZaps(): void {
    for (const shot of zaps) {
        if (!shot.live) continue;
        const at = shot.view.position;
        at.y += shot.dy * TICK;
        shot.view.material = zap.frames[Math.floor(Math.abs(at.y) / 6) % 2];
        if (at.y < -84) {
            spend(shot);
        } else if (damage(at.x, at.y - 3, 3)) {
            spend(shot);
            play.chip();
        } else if (respawnIn <= 0 && close(shot.view, player, 8, 6)) {
            spend(shot);
            hitPlayer();
            return;
        }
    }
}

function moveCapsules(): void {
    for (const capsule of capsules) {
        if (!capsule.view.visible) continue;
        capsule.view.position.y -= 42 * TICK;
        if (respawnIn <= 0 && close(capsule.view, player, 13, 8)) {
            capsule.view.visible = false;
            setPower(capsule.power);
            burst(player.position.x, GROUND + 4, 0xffffff, 16, 45);
            play.pickup();
        } else if (capsule.view.position.y < -98) {
            capsule.view.visible = false;
        }
    }
}

/** Fireworks after the last level, then the end screen. */
function celebrate(): void {
    const before = Math.floor(winIn / 0.22);
    winIn -= TICK;
    if (winIn < WIN_SECONDS - 0.3) control.speed = 1;
    const now = Math.floor(winIn / 0.22);
    if (now !== before && now >= 0 && control.speed === 1) {
        burst((Math.random() - 0.5) * 220, Math.random() * 70, FIREWORKS[now % FIREWORKS.length], 30, 70);
        const note = 7 - now;
        if (note >= 0 && note < 4) play.win(note);
        else play.pop(1.2);
    }
    if (winIn > 0) return;
    const round = useGame.getState();
    useGame.setState({ won: true, score: round.score + round.lives * SHIP_BONUS });
    finishRound();
}

function tick(aim: number, shooting: boolean): void {
    const level = useGame.getState().level;
    if (bannerLeft > 0) {
        bannerLeft -= TICK;
        if (bannerLeft <= 0) useGame.setState({ banner: "" });
    }
    if (powerLeft > 0) {
        powerLeft -= TICK;
        if (powerLeft <= 0) setPower("");
    }
    movePlayer(aim, shooting);
    if (useGame.getState().screen !== "play") return;
    moveCapsules();
    moveZaps();
    moveVisitor();

    const alive = invaders.filter((invader) => invader.alive);
    moveBolts(alive);
    if (winIn > 0) {
        celebrate();
        return;
    }
    if (nextLevelIn > 0) {
        nextLevelIn -= TICK;
        if (nextLevelIn > 0) return;
        useGame.setState({ level: level + 1 });
        lineUp(level + 1);
        announce("Level " + (level + 1));
        return;
    }
    const left = alive.filter((invader) => invader.alive);
    if (left.length === 0) {
        if (level < LEVELS) {
            nextLevelIn = 1.2;
        } else if (respawnIn <= 0) {
            winIn = WIN_SECONDS;
            control.safe = true;
            control.speed = 0.35; // The last hit plays out in slow motion
            visitor.visible = false;
        }
        for (const shot of zaps) spend(shot);
        return;
    }
    moveInvaders(left, pace(level));
}

function held(a: KeyboardCode, b: KeyboardCode): number {
    return input.keyboard.isDown(a) || input.keyboard.isDown(b) ? 1 : 0;
}

export function update(dt: number): void {
    const screen = useGame.getState().screen;
    title.visible = screen === "title";
    showBunkers(screen !== "title"); // The menu goes there
    if (screen !== "play") {
        // Coming back after a round, line everyone up again so nothing covers the title.
        if (screen === "title" && !rested) rest();
        player.visible = screen === "title";
        ring.visible = false;
        return;
    }

    let aim = held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft");
    let shooting = input.keyboard.isDown("Space") || input.keyboard.justPressed("Space") || input.pointer.isDown(0);
    const pad = input.gamepads.length > 0 ? input.gamepads[0] : undefined;
    if (pad !== undefined) {
        if (Math.abs(pad.axes[0]) > 0.2) aim += pad.axes[0];
        if (pad.buttons[0].pressed) shooting = true;
    }
    aim = Math.max(-1, Math.min(1, aim));

    // Equal steps keep fast shots from skipping past a target on a slow frame.
    spare += dt * control.speed;
    while (spare >= TICK - 0.0001 && useGame.getState().screen === "play") {
        spare -= TICK;
        tick(aim, shooting);
    }
    ring.visible = useGame.getState().power === "shield" && respawnIn <= 0;
    ring.position.x = player.position.x;
}

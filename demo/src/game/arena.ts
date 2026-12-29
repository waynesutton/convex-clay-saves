import {
    BoxGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
    PerspectiveCamera, SphereGeometry, Vector3,
} from "three";
import { input, scene, time, type KeyboardCode } from "clay";
import { save, store, syncNow } from "../cloud/save";
import { ROUND_SECONDS, go, useGame } from "./state";

const HALF = 9;
const SPEED = 9;
const REACH = 1.1;

scene.background = new Color(0x10172a);
const camera = new PerspectiveCamera(50);
camera.position.set(0, 17, 13);
camera.lookAt(0, 0, 1);
scene.add(camera, new HemisphereLight(0xcfe3ff, 0x1a2036, 1.6));
const sun = new DirectionalLight(0xffffff, 2.2);
sun.position.set(6, 14, 8);
sun.castShadow = true;
sun.shadow.camera.left = -12;
sun.shadow.camera.right = 12;
sun.shadow.camera.top = 12;
sun.shadow.camera.bottom = -12;
scene.add(sun);

const floor = new Mesh(new BoxGeometry(HALF * 2 + 1.4, 0.6, HALF * 2 + 1.4), new MeshStandardMaterial({ color: 0x27365c, roughness: 0.9 }));
floor.position.y = -0.3;
floor.receiveShadow = true;
scene.add(floor);

export const player = new Mesh(new SphereGeometry(0.6, 32, 24), new MeshStandardMaterial({ color: 0x5eead4, roughness: 0.35 }));
player.position.y = 0.6;
player.castShadow = true;
scene.add(player);

const orbMaterial = new MeshStandardMaterial({ color: 0xffc247, emissive: 0xff9500, emissiveIntensity: 0.5, roughness: 0.3 });
const orbs: Mesh[] = [];
for (let i = 0; i < 6; i++) {
    const orb = new Mesh(new SphereGeometry(0.38, 24, 16), orbMaterial);
    orb.castShadow = true;
    scene.add(orb);
    orbs.push(orb);
}

function place(orb: Mesh): void {
    // Keep a new orb off the player so every pickup takes a move.
    do {
        orb.position.set((Math.random() * 2 - 1) * HALF, 0.7, (Math.random() * 2 - 1) * HALF);
    } while (orb.position.distanceTo(player.position) < 3);
}
for (const orb of orbs) place(orb);

const move = new Vector3();
let timeLeft = 0;

function held(a: KeyboardCode, b: KeyboardCode): number {
    return input.keyboard.isDown(a) || input.keyboard.isDown(b) ? 1 : 0;
}

export function startRound(): void {
    player.position.set(0, 0.6, 0);
    for (const orb of orbs) place(orb);
    timeLeft = ROUND_SECONDS;
    useGame.setState({ screen: "play", timeLeft: ROUND_SECONDS, orbs: 0 });
}

export function finishRound(): void {
    const earned = useGame.getState().orbs;
    const before = save.get();
    store({ coins: before.coins + earned, best: Math.max(before.best, earned), name: before.name });
    go("over");
    syncNow();
}

export function update(dt: number): void {
    for (let i = 0; i < orbs.length; i++) orbs[i].position.y = 0.7 + Math.sin(time.elapsed * 3 + i) * 0.12;
    if (useGame.getState().screen !== "play") return;

    move.set(held("KeyD", "ArrowRight") - held("KeyA", "ArrowLeft"), 0, held("KeyS", "ArrowDown") - held("KeyW", "ArrowUp"));
    const pad = input.gamepads.length > 0 ? input.gamepads[0] : undefined;
    if (pad !== undefined && Math.hypot(pad.axes[0], pad.axes[1]) > 0.2) {
        move.x += pad.axes[0];
        move.z += pad.axes[1];
    }
    player.position.addScaledVector(move.clampLength(0, 1), SPEED * dt);
    player.position.x = Math.max(-HALF, Math.min(HALF, player.position.x));
    player.position.z = Math.max(-HALF, Math.min(HALF, player.position.z));

    for (const orb of orbs) {
        if (Math.hypot(orb.position.x - player.position.x, orb.position.z - player.position.z) > REACH) continue;
        place(orb);
        useGame.setState({ orbs: useGame.getState().orbs + 1 });
    }

    timeLeft = Math.max(0, timeLeft - dt);
    const shown = Math.ceil(timeLeft);
    if (shown !== useGame.getState().timeLeft) useGame.setState({ timeLeft: shown });
    if (timeLeft === 0) finishRound();
}

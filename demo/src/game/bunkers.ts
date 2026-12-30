// Shields that lose the pixels a shot lands on.
import { DataTexture, Mesh, PlaneGeometry } from "three";
import { scene } from "clay";
import { burst } from "./sparks";
import { GREEN, paint, pixels } from "./sprites";

const WIDTH = 28;
const HEIGHT = 18;
const MIDDLE = -38;

interface Bunker { mesh: Mesh; left: number; bottom: number; texture: DataTexture; }

function whole(x: number, y: number): boolean {
    const side = Math.min(x, WIDTH - 1 - x);
    if (y >= HEIGHT - 3) return side >= 3 && side < 10; // Two towers
    if (y >= HEIGHT - 5) return side < 11;
    return y > 3 || side < 9; // An arch to shelter under
}

const bunkers: Bunker[] = [];
for (const x of [-93, -31, 31, 93]) {
    const texture = pixels(WIDTH, HEIGHT);
    const mesh = new Mesh(new PlaneGeometry(WIDTH, HEIGHT), paint(texture, GREEN, 0.95));
    mesh.position.set(x, MIDDLE, 0);
    scene.add(mesh);
    bunkers.push({ mesh: mesh, left: x - WIDTH / 2, bottom: MIDDLE - HEIGHT / 2, texture: texture });
}

export function showBunkers(visible: boolean): void {
    for (const bunker of bunkers) bunker.mesh.visible = visible;
}

export function rebuild(): void {
    for (const bunker of bunkers) {
        const data = bunker.texture.image.data;
        for (let y = 0; y < HEIGHT; y++) {
            for (let x = 0; x < WIDTH; x++) {
                const at = (y * WIDTH + x) * 4;
                const light = (y % 2 === 0 ? 105 : 165) + y * 4;
                data[at] = light;
                data[at + 1] = light;
                data[at + 2] = light;
                data[at + 3] = whole(x, y) ? 255 : 0;
            }
        }
        bunker.texture.needsUpdate = true;
    }
}
rebuild();

/** Knocks a rough hole where something hits. Returns false if there is nothing left there. */
export function damage(x: number, y: number, size: number): boolean {
    for (const bunker of bunkers) {
        const px = Math.floor(x - bunker.left);
        const py = Math.floor(y - bunker.bottom);
        if (px < 0 || py < 0 || px >= WIDTH || py >= HEIGHT) continue;
        const data = bunker.texture.image.data;
        if (data[(py * WIDTH + px) * 4 + 3] === 0) return false;
        for (let dy = -size; dy <= size; dy++) {
            for (let dx = -size; dx <= size; dx++) {
                const cx = px + dx;
                const cy = py + dy;
                if (cx < 0 || cy < 0 || cx >= WIDTH || cy >= HEIGHT) continue;
                if (Math.hypot(dx, dy) > size * (0.55 + Math.random() * 0.5)) continue;
                data[(cy * WIDTH + cx) * 4 + 3] = 0;
            }
        }
        bunker.texture.needsUpdate = true;
        burst(x, y, 0x1f9a10, 5, 30);
        return true;
    }
    return false;
}

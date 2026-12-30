// Pixel art drawn from text. "#" takes the sprite's color, "r" and "w" are fixed, "." is empty.
import { Color, DataTexture, Mesh, MeshBasicMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace } from "three";

export interface Art { width: number; height: number; frames: MeshBasicMaterial[]; }

export function pixels(width: number, height: number): DataTexture {
    const texture = new DataTexture(new Uint8Array(width * height * 4), width, height);
    texture.magFilter = NearestFilter;
    texture.minFilter = NearestFilter;
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

function drawn(rows: string[]): DataTexture {
    const width = rows[0].length;
    const texture = pixels(width, rows.length);
    const data = texture.image.data;
    for (let y = 0; y < rows.length; y++) {
        for (let x = 0; x < width; x++) {
            const ink = rows[rows.length - 1 - y].charAt(x);
            const at = (y * width + x) * 4;
            data[at] = ink === "." ? 0 : ink === "r" ? 190 : 255;
            data[at + 1] = ink === "." || ink === "r" ? 0 : 255;
            data[at + 2] = ink === "." || ink === "r" ? 0 : 255;
            data[at + 3] = ink === "." ? 0 : 255;
        }
    }
    texture.needsUpdate = true;
    return texture;
}

/** Colors above 1 are what the bloom picks up, so glow is how strongly a sprite shines. */
export function paint(texture: DataTexture, color: number, glow: number): MeshBasicMaterial {
    return new MeshBasicMaterial({ map: texture, color: new Color(color).multiplyScalar(glow), alphaTest: 0.5 });
}

function art(color: number, glow: number, frames: string[][]): Art {
    return {
        width: frames[0][0].length,
        height: frames[0].length,
        frames: frames.map((rows) => paint(drawn(rows), color, glow)),
    };
}

export function spriteOf(source: Art): Mesh {
    return new Mesh(new PlaneGeometry(source.width, source.height), source.frames[0]);
}

export const YELLOW = 0xffd800;
export const GREEN = 0x3df51a;

const BRUTE = [
    "....####....",
    "..########..",
    ".##########.",
    ".#rr####rr#.",
    ".##rr##rr##.",
    ".##########.",
];
const SCOUT = [
    ".....##.....",
    "....####....",
    "...######...",
    "..########..",
    ".##..##..##.",
    ".##########.",
];

export const brute = art(YELLOW, 1.12, [
    [...BRUTE, "...##..##...", "..##.##.##..", ".##......##."],
    [...BRUTE, "..###..###..", ".##..##..##.", "..##....##.."],
]);
export const scout = art(GREEN, 1.4, [
    [...SCOUT, "...#.##.#...", "..#......#..", ".#.#....#.#."],
    [...SCOUT, "..#..##..#..", ".#.#....#.#.", "#..........#"],
]);
export const saucer = art(0xff3b6b, 1.8, [[
    ".....######.....",
    "...##########...",
    "..############..",
    ".##w##w##w##w##.",
    "################",
    "..###..##..###..",
    "...#........#...",
]]);
export const cannon = art(GREEN, 1.5, [[
    ".......#.......",
    "......###......",
    "......###......",
    ".#############.",
    "###############",
    "###############",
    "###############",
]]);
export const life = cannon;
export const bolt = art(0xfff27a, 2.4, [["##", "##", "##", "##", "##", "##"]]);
export const zap = art(0xffffff, 1.8, [
    ["#..", ".#.", "..#", ".#.", "#..", ".#.", "..#"],
    ["..#", ".#.", "#..", ".#.", "..#", ".#.", "#.."],
]);
export const shieldRing = art(0x5ad7ff, 1.6, [[
    "......#######......",
    "...###.......###...",
    "..#.............#..",
    ".#...............#.",
    "#.................#",
    "#.................#",
]]);

const CAPSULE = [".#########.", "###########"];
function capsule(color: number, icon: string[]): Art {
    return art(color, 1.5, [[...CAPSULE, ...icon, "###########", ".#########."]]);
}
export const spreadCapsule = capsule(0xffa62b, ["##.##.##.##", "###.#.#.###", "####...####", "#####.#####"]);
export const rapidCapsule = capsule(0xff5df0, ["#####.#####", "####...####", "#####.#####", "####...####"]);
export const shieldCapsule = capsule(0x5ad7ff, ["###.....###", "###.....###", "####...####", "#####.#####"]);

const LETTERS: Record<string, string[]> = {
    E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
    A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
    T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
    H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
    G: [".####", "#....", "#....", "#..##", "#...#", "#...#", ".####"],
    U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
    D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
    " ": ["...", "...", "...", "...", "...", "...", "..."],
};

function words(text: string): string[] {
    const rows = ["", "", "", "", "", "", ""];
    for (const letter of text) {
        const shape = LETTERS[letter] ?? LETTERS[" "];
        for (let y = 0; y < 7; y++) rows[y] += shape[y] + ".";
    }
    return rows;
}
export const logo = art(GREEN, 1.7, [words("EARTH GUARD")]);

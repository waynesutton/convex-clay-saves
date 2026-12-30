// Square pixels that fly out of explosions.
import { Color, InstancedMesh, Matrix4, MeshBasicMaterial, PlaneGeometry } from "three";
import { scene } from "clay";

interface Spark { x: number; y: number; dx: number; dy: number; life: number; size: number; }

const COUNT = 360;
const mesh = new InstancedMesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: 0xffffff }), COUNT);
mesh.frustumCulled = false;
mesh.position.z = 6;
const sparks: Spark[] = [];
const matrix = new Matrix4();
const tint = new Color();
for (let i = 0; i < COUNT; i++) {
    sparks.push({ x: 0, y: 0, dx: 0, dy: 0, life: 0, size: 0 });
    mesh.setColorAt(i, tint);
    mesh.setMatrixAt(i, matrix.makeScale(0, 0, 0));
}
scene.add(mesh);
let next = 0;

export function burst(x: number, y: number, color: number, amount: number, speed: number): void {
    tint.set(color).multiplyScalar(1.9);
    for (let i = 0; i < amount; i++) {
        const spark = sparks[next];
        const angle = Math.random() * Math.PI * 2;
        const push = speed * (0.25 + Math.random());
        spark.x = x + Math.cos(angle) * 3;
        spark.y = y + Math.sin(angle) * 3;
        spark.dx = Math.cos(angle) * push;
        spark.dy = Math.sin(angle) * push;
        spark.life = 0.3 + Math.random() * 0.5;
        spark.size = Math.random() < 0.3 ? 2 : 1;
        mesh.setColorAt(next, tint);
        next = (next + 1) % COUNT;
    }
}

export function update(dt: number): void {
    for (let i = 0; i < COUNT; i++) {
        const spark = sparks[i];
        if (spark.life <= 0) continue;
        spark.life -= dt;
        spark.dy -= 60 * dt;
        spark.x += spark.dx * dt;
        spark.y += spark.dy * dt;
        const size = spark.life > 0 ? spark.size : 0;
        matrix.makeScale(size, size, 1);
        matrix.setPosition(Math.round(spark.x), Math.round(spark.y), 0);
        mesh.setMatrixAt(i, matrix);
    }
}

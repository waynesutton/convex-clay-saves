// The camera, the stars and the Earth. One art pixel is one world unit.
import { Color, Mesh, OrthographicCamera, PlaneGeometry, ShaderMaterial } from "three";
import { renderer, scene, time } from "clay";

export const TOP = 90;
const MIN_WIDTH = 270;

scene.background = new Color(0x000000);
export const camera = new OrthographicCamera(-160, 160, TOP, -TOP, 0.1, 100);
camera.position.z = 50;
scene.add(camera);
renderer.camera = camera;
renderer.pixelRatio = window.devicePixelRatio;
renderer.bloom.enabled = true;
renderer.bloom.threshold = 1;
renderer.bloom.strength = 0.4;
renderer.bloom.radius = 0.3;

const uniforms = { time: { value: 0 } };
const sky = new Mesh(new PlaneGeometry(900, 500), new ShaderMaterial({
    uniforms: uniforms,
    depthWrite: false,
    vertexShader: `
        varying vec2 at;
        void main() {
            at = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
    `,
    fragmentShader: `
        uniform float time;
        varying vec2 at;

        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float hash3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float noise(vec3 p) {
            vec3 i = floor(p);
            vec3 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
                mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
                mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y),
                f.z);
        }
        float layers(vec3 p) {
            return noise(p) * 0.5 + noise(p * 2.03) * 0.25 + noise(p * 4.1) * 0.14 + noise(p * 8.3) * 0.08 + noise(p * 16.4) * 0.03;
        }

        // One star at most in each cell, on a whole pixel.
        vec3 stars(vec2 p, float cell, float light) {
            vec2 id = floor(p / cell);
            float seed = hash(id);
            vec2 spot = floor(vec2(hash(id + 3.1), hash(id + 7.7)) * cell);
            if (seed < 0.45 || floor(mod(p, cell)) != spot) return vec3(0.0);
            float twinkle = 0.65 + 0.35 * sin(time * (0.6 + seed * 2.0) + seed * 60.0);
            return mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.95, 0.85), hash(id + 5.0)) * light * twinkle * (seed - 0.3);
        }

        void main() {
            vec3 color = stars(floor(at * 2.0) + vec2(0.0, floor(time * 1.2)), 23.0, 0.75);
            color += stars(floor(at) + vec2(500.0, floor(time * 2.0)), 31.0, 1.4);

            const float RADIUS = 230.0;
            vec2 p = (floor(at * 2.0) / 2.0 + 0.25 - vec2(0.0, -302.0)) / RADIUS;
            float r = length(p);
            if (r < 1.0) {
                vec3 n = vec3(p, sqrt(1.0 - r * r));
                float turn = time * 0.012 + 0.7;
                vec3 ground = vec3(n.x * cos(turn) + n.z * sin(turn), n.y, n.z * cos(turn) - n.x * sin(turn));
                float height = layers(ground * 5.0 + 11.0);
                float dry = layers(ground * 9.0 + 40.0);
                vec3 sea = mix(vec3(0.002, 0.015, 0.09), vec3(0.008, 0.07, 0.22), smoothstep(0.36, 0.5, height));
                vec3 land = mix(vec3(0.015, 0.085, 0.012), vec3(0.2, 0.14, 0.04), smoothstep(0.44, 0.6, dry));
                color = mix(sea, land, step(0.5, height));
                float cloud = smoothstep(0.54, 0.68, layers(ground * vec3(7.0, 12.0, 7.0) + vec3(time * 0.01, 0.0, 4.0)));
                color = mix(color, vec3(0.75, 0.8, 0.88), cloud * 0.85);
                color *= 0.35 + 0.75 * max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.5))));
                color += vec3(0.15, 0.45, 1.0) * pow(1.0 - n.z, 4.0) * 0.55;
            } else {
                color += vec3(0.12, 0.45, 1.0) * exp((1.0 - r) * 48.0) * 0.5;
            }
            gl_FragColor = vec4(min(color, vec3(0.98)), 1.0);
            #include <colorspace_fragment>
        }
    `,
}));
sky.position.z = -20;
scene.add(sky);

let shaking = 0;
export function shake(amount: number): void {
    shaking = Math.max(shaking, amount);
}

export function update(dt: number): void {
    uniforms.time.value = time.elapsed;
    // Always show the whole field, with more sky at the sides on a wide window.
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const half = Math.max(TOP, MIN_WIDTH / 2 / aspect);
    camera.top = half;
    camera.bottom = -half;
    camera.right = half * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    shaking = Math.max(0, shaking - dt * 12);
    camera.position.x = (Math.random() - 0.5) * shaking;
    camera.position.y = (Math.random() - 0.5) * shaking;
}

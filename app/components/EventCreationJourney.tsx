'use client';

import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import type { RocketStage } from '../../lib/event-autopilot';

type SceneName = 'workshop' | 'canyon' | 'forest' | 'ocean' | 'city' | 'space';
type Shot = 'wide' | 'close' | 'overhead';

export interface EventCreationJourneyProps {
    scene: SceneName;
    shot: Shot;
    stage: RocketStage;
    reducedMotion: boolean;
    onRendererState: (state: 'loading' | '3d' | '2d') => void;
}

const palettes: Record<SceneName, { sky: number; ground: number; light: number }> = {
    workshop: { sky: 0x25364b, ground: 0x556773, light: 0xffc28a },
    canyon: { sky: 0xdf9976, ground: 0xc36d4e, light: 0xffd0a0 },
    forest: { sky: 0x335d60, ground: 0x365f4d, light: 0xb5ffd6 },
    ocean: { sky: 0x66b7c8, ground: 0x257e9c, light: 0xffe6a9 },
    city: { sky: 0x202344, ground: 0x343550, light: 0xfeb4a6 },
    space: { sky: 0x10162f, ground: 0x444966, light: 0xbccaff },
};

function createWorld() {
    const world = new THREE.Scene();
    const hemisphere = new THREE.HemisphereLight(0xe4f6ff, 0x55445a, 2.2);
    world.add(hemisphere);
    const sun = new THREE.DirectionalLight(0xffdfbb, 3.2);
    sun.position.set(-5, 10, 7);
    world.add(sun);

    const material = (color: number, emissive = 0) => new THREE.MeshStandardMaterial({
        color, emissive, emissiveIntensity: emissive ? 0.65 : 0, roughness: 0.8, flatShading: true,
    });
    const mesh = (parent: THREE.Object3D, geometry: THREE.BufferGeometry, color: number,
        x: number, y: number, z: number, emissive = 0) => {
        const object = new THREE.Mesh(geometry, material(color, emissive));
        object.position.set(x, y, z);
        parent.add(object);
        return object;
    };
    const box = (parent: THREE.Object3D, color: number, x: number, y: number, z: number, w: number, h: number, d: number, emissive = 0) =>
        mesh(parent, new THREE.BoxGeometry(w, h, d), color, x, y, z, emissive);
    const cone = (parent: THREE.Object3D, color: number, x: number, y: number, z: number, radius: number, height: number, sides = 6) =>
        mesh(parent, new THREE.ConeGeometry(radius, height, sides), color, x, y, z);
    const orb = (parent: THREE.Object3D, color: number, x: number, y: number, z: number, radius: number, emissive = 0) =>
        mesh(parent, new THREE.IcosahedronGeometry(radius, 1), color, x, y, z, emissive);

    const environments = {} as Record<SceneName, THREE.Group>;
    (Object.keys(palettes) as SceneName[]).forEach(name => {
        const group = new THREE.Group();
        environments[name] = group;
        world.add(group);
        mesh(group, new THREE.CylinderGeometry(11, 12, 0.6, 12), palettes[name].ground, 0, -0.5, 0);
    });

    const workshop = environments.workshop;
    box(workshop, 0x344557, 0, 3, -6, 17, 7, 0.4);
    for (let x = -7; x <= 7; x += 2) {
        box(workshop, 0x526b79, x, 3, -5.7, 0.12, 6, 0.15);
        box(workshop, 0xffd783, x, 5.5, -5.4, 1.1, 0.16, 0.12, 0xffaa44);
    }
    box(workshop, 0x9c5e46, -5, 1.1, -3.2, 3.4, 0.3, 1.4);
    for (const x of [-6.3, -3.7]) box(workshop, 0x374957, x, 0.5, -3.2, 0.18, 1, 1.1);
    for (let i = 0; i < 4; i++) box(workshop, i % 2 ? 0xf4ca75 : 0x9ad4d1, -6 + i * 0.65, 1.35, -3.2, 0.35, 0.35 + i * 0.1, 0.35);
    box(workshop, 0xe9aa55, 5.2, 1, -3.8, 2.2, 2, 0.5);
    for (let i = 0; i < 3; i++) box(workshop, 0x344557, 5.2, 0.5 + i * 0.5, -3.5, 1.6, 0.12, 0.1);
    const step = box(workshop, 0x829aa3, -0.25, 0.25, 0.3, 1.1, 0.5, 0.9);

    const canyon = environments.canyon;
    for (let i = 0; i < 9; i++) {
        const side = i % 2 ? 1 : -1;
        const x = side * (5.5 + (i % 3));
        const z = -6 + i * 1.3;
        mesh(canyon, new THREE.CylinderGeometry(0.7 + i % 3 * 0.4, 1.5 + i % 3 * 0.4, 3 + i % 4, 5),
            i % 2 ? 0xa65043 : 0xe19a68, x, 1.4 + i % 4 * 0.5, z);
    }
    for (let i = 0; i < 5; i++) {
        box(canyon, 0x66805c, -5 + i * 2.4, 0.55, 3.5, 0.25, 1.1, 0.25);
        box(canyon, 0x66805c, -5 + i * 2.4, 0.8, 3.5, 0.7, 0.16, 0.2);
    }

    const forest = environments.forest;
    for (let i = 0; i < 15; i++) {
        const x = (i % 2 ? 1 : -1) * (4 + (i % 4) * 1.1);
        const z = -6 + (i % 6) * 2;
        box(forest, 0x806454, x, 1, z, 0.35, 2, 0.35);
        cone(forest, i % 3 ? 0x4c9a75 : 0x75b78e, x, 2.5, z, 1.2, 2.8);
        cone(forest, 0x78c899, x, 3.4, z, 0.8, 2);
    }
    for (let i = 0; i < 20; i++) orb(forest, 0xffe6a1, (i % 5 - 2) * 2.2, 1 + (i % 4) * 0.75, -4 + Math.floor(i / 5) * 2.3, 0.08, 0xffce62);

    const ocean = environments.ocean;
    for (let i = 0; i < 5; i++) {
        const x = -7 + i * 3.7;
        const z = i % 2 ? -4 : 4;
        mesh(ocean, new THREE.CylinderGeometry(1.2, 1.7, 0.35, 7), 0xe7cf96, x, 0, z);
        box(ocean, 0x907052, x, 1, z, 0.2, 2, 0.2);
        for (let j = 0; j < 4; j++) {
            const leaf = cone(ocean, 0x64b989, x + Math.cos(j * Math.PI / 2) * 0.5, 2, z + Math.sin(j * Math.PI / 2) * 0.5, 0.35, 1.5, 4);
            leaf.rotation.z = Math.cos(j * Math.PI / 2) * 0.8;
            leaf.rotation.x = Math.sin(j * Math.PI / 2) * 0.8;
        }
    }
    for (let i = 0; i < 14; i++) box(ocean, 0x9de3dd, (i % 7 - 3) * 2.3, -0.14, -5 + Math.floor(i / 7) * 10, 1.1, 0.04, 0.06);

    const city = environments.city;
    for (let i = 0; i < 12; i++) {
        const x = (i % 6 - 2.5) * 2.7;
        const z = i < 6 ? -6 : 5;
        const h = 2.5 + (i * 7 % 5);
        box(city, i % 2 ? 0x45496a : 0x575276, x, h / 2, z, 2, h, 1.5);
        for (let row = 1; row < h; row += 0.8) {
            for (const dx of [-0.5, 0, 0.5]) box(city, 0xffd590, x + dx, row, z + (z < 0 ? 0.76 : -0.76), 0.23, 0.3, 0.04, 0xffb94d);
        }
    }
    box(city, 0xebb97d, 0, 0.02, 0, 10, 0.04, 0.12, 0x9c5b36);

    const space = environments.space;
    mesh(space, new THREE.CylinderGeometry(3, 3.4, 0.3, 12), 0x858dab, 0, -0.1, 0);
    for (let i = 0; i < 45; i++) {
        const angle = i * 2.4;
        orb(space, 0xffeecb, Math.sin(angle) * (7 + i % 4), 2 + i % 7, Math.cos(angle) * (7 + i % 4), 0.06 + (i % 3) * 0.025, 0xc6d8ff);
    }
    orb(space, 0x9f87cc, -6, 5, -6, 1.7);
    const ring = mesh(space, new THREE.TorusGeometry(2.2, 0.06, 6, 32), 0xe4c6a4, -6, 5, -6);
    ring.rotation.x = 1.15;
    box(space, 0x9ba8c7, 5, 1, -4, 0.4, 2, 0.4);
    const telescope = mesh(space, new THREE.CylinderGeometry(0.45, 0.6, 2, 8), 0xd6e0e9, 5, 2.3, -4);
    telescope.rotation.z = -0.9;

    const rocket = new THREE.Group();
    rocket.position.set(1, 0, 0);
    world.add(rocket);
    mesh(rocket, new THREE.CylinderGeometry(0.65, 0.72, 2.7, 10), 0xf3e7d5, 0, 2, 0);
    cone(rocket, 0xe77956, 0, 3.85, 0, 0.65, 1);
    for (let i = 0; i < 3; i++) {
        const fin = box(rocket, 0xe77956, Math.sin(i * Math.PI * 2 / 3) * 0.65, 0.85, Math.cos(i * Math.PI * 2 / 3) * 0.65, 0.18, 1.1, 0.8);
        fin.rotation.y = i * Math.PI * 2 / 3;
    }
    const windowFrame = mesh(rocket, new THREE.CylinderGeometry(0.37, 0.37, 0.12, 12), 0xed9e69, 0, 2.4, 0.67);
    windowFrame.rotation.x = Math.PI / 2;
    const windowGlass = mesh(rocket, new THREE.CylinderGeometry(0.25, 0.25, 0.14, 12), 0x6ccbd7, 0, 2.4, 0.74, 0x287789);
    windowGlass.rotation.x = Math.PI / 2;
    const flame = cone(rocket, 0xffbf55, 0, 0.1, 0, 0.45, 1.1);
    flame.rotation.z = Math.PI;

    const robot = new THREE.Group();
    robot.position.set(-1.6, 0, 0.5);
    world.add(robot);
    box(robot, 0xe8c69b, 0, 0.82, 0, 0.85, 0.9, 0.55);
    box(robot, 0xf3e4c9, 0, 1.62, 0, 1, 0.72, 0.65);
    box(robot, 0x314454, 0, 1.65, 0.34, 0.78, 0.38, 0.05);
    for (const x of [-0.22, 0.22]) orb(robot, 0x7ce0d4, x, 1.67, 0.39, 0.08, 0x43bdae);
    const legs = [-0.28, 0.28].map(x => box(robot, 0x475964, x, 0.19, 0, 0.22, 0.38, 0.3));
    box(robot, 0x718992, 0, 2.13, 0, 0.07, 0.3, 0.07);
    orb(robot, 0xffd76b, 0, 2.31, 0, 0.12, 0xffb34d);
    const arm = new THREE.Group();
    arm.position.set(0.52, 1.13, 0);
    robot.add(arm);
    box(arm, 0xd9b690, 0.35, 0, 0, 0.7, 0.18, 0.18);
    orb(arm, 0xffd69a, 0.7, 0, 0, 0.14);
    box(robot, 0xd9b690, -0.57, 0.95, 0, 0.18, 0.6, 0.18);

    const wrench = new THREE.Group();
    arm.add(wrench);
    box(wrench, 0xa9d0d6, 0.7, 0.18, 0, 0.1, 0.65, 0.1);
    box(wrench, 0xa9d0d6, 0.58, 0.48, 0, 0.1, 0.22, 0.1);
    box(wrench, 0xa9d0d6, 0.82, 0.48, 0, 0.1, 0.22, 0.1);
    box(wrench, 0xa9d0d6, 0.7, 0.4, 0, 0.3, 0.1, 0.1);
    const lantern = new THREE.Group();
    arm.add(lantern);
    orb(lantern, 0xffd86f, 0.7, -0.24, 0, 0.22, 0xffbd46);
    box(lantern, 0x796650, 0.7, -0.48, 0, 0.42, 0.08, 0.3);
    const lanternLight = new THREE.PointLight(0xffc966, 2.5, 5);
    lanternLight.position.set(0.7, -0.24, 0);
    lantern.add(lanternLight);
    const console = new THREE.Group();
    robot.add(console);
    box(console, 0x51657b, 1.15, 0.8, 0, 0.55, 0.35, 0.5);
    const button = orb(console, 0xffca7e, 1.15, 1.03, 0, 0.12, 0xff9548);
    const hoverboard = new THREE.Group();
    world.add(hoverboard);
    mesh(hoverboard, new THREE.CylinderGeometry(0.95, 1.05, 0.16, 8), 0x8abdc6, 0, -0.1, 0);
    mesh(hoverboard, new THREE.TorusGeometry(0.8, 0.05, 6, 16), 0x76e2dc, 0, -0.19, 0, 0x32b6c7).rotation.x = Math.PI / 2;

    return { world, environments, rocket, robot, arm, legs, wrench, lantern, console, button, hoverboard, step, flame, sun };
}

export default function EventCreationJourney({ scene, shot, stage, reducedMotion, onRendererState }: EventCreationJourneyProps) {
    const containerRef = useRef<HTMLDivElement>(null);
    const propsRef = useRef({ scene, shot, stage, reducedMotion });
    const refreshRef = useRef<(() => void) | null>(null);

    useEffect(() => {
        propsRef.current = { scene, shot, stage, reducedMotion };
        refreshRef.current?.();
    }, [scene, shot, stage, reducedMotion]);

    useEffect(() => {
        const container = containerRef.current;
        if (!container) return;
        let renderer: THREE.WebGLRenderer | undefined;
        let world: THREE.Scene | undefined;
        let frame = 0;
        let resizeFrame = 0;
        let renderedWidth = 0;
        let renderedHeight = 0;
        let observer: ResizeObserver | undefined;
        let disposed = false;
        let failed = false;
        let lastFrame = 0;
        let elapsed = 0;
        let shotElapsed = 0;
        let previousShot = '';
        let launchElapsed = 0;
        let previousStage: RocketStage | undefined;
        let resourcesReleased = false;

        const release = () => {
            if (resourcesReleased) return;
            resourcesReleased = true;
            window.cancelAnimationFrame(frame);
            window.cancelAnimationFrame(resizeFrame);
            observer?.disconnect();
            renderer?.domElement.removeEventListener('webglcontextlost', onContextLost);
            world?.traverse(object => {
                if (object instanceof THREE.Mesh) {
                    object.geometry.dispose();
                    const materials = Array.isArray(object.material) ? object.material : [object.material];
                    materials.forEach(item => item.dispose());
                }
            });
            renderer?.dispose();
            renderer?.domElement.remove();
        };
        const fail = (reason: unknown) => {
            if (disposed || failed) return;
            failed = true;
            console.warn('Event creation journey: WebGL unavailable or context lost.', reason);
            onRendererState('2d');
            release();
        };
        const onContextLost = (event: Event) => {
            event.preventDefault();
            fail('WebGL context lost');
        };

        try {
            onRendererState('loading');
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'low-power' });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
            renderer.outputColorSpace = THREE.SRGBColorSpace;
            // Intrinsic drawing-buffer dimensions must never size the observed host.
            Object.assign(renderer.domElement.style, {
                position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block',
            });
            container.appendChild(renderer.domElement);
            renderer.domElement.addEventListener('webglcontextlost', onContextLost);
            const objects = createWorld();
            world = objects.world;
            const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
            const target = new THREE.Vector3();
            const cameraPosition = new THREE.Vector3();
            const lookAt = new THREE.Vector3();

            const resize = () => {
                if (resizeFrame || disposed || failed || document.hidden) return;
                resizeFrame = window.requestAnimationFrame(() => {
                    resizeFrame = 0;
                    if (!renderer || disposed || failed || document.hidden) return;
                    const width = Math.floor(container.clientWidth);
                    const height = Math.floor(container.clientHeight);
                    if (width <= 0 || height <= 0 || (width === renderedWidth && height === renderedHeight)) return;
                    try {
                        renderer.setSize(width, height, false);
                        renderedWidth = width;
                        renderedHeight = height;
                        camera.aspect = width / height;
                        camera.updateProjectionMatrix();
                        refreshRef.current?.();
                    } catch (error) {
                        fail(error);
                    }
                });
            };
            const draw = (time: number, immediate = false) => {
                if (disposed || failed || !renderer || document.hidden) return;
                const current = propsRef.current;
                if (previousStage !== current.stage) {
                    if (current.stage === 'launch') launchElapsed = 0;
                    previousStage = current.stage;
                }
                const delta = lastFrame && !immediate ? Math.min((time - lastFrame) / 1000, 0.05) : 0;
                if (!immediate) lastFrame = time;
                if (!current.reducedMotion) elapsed += delta;
                const shotKey = `${current.scene}-${current.shot}`;
                if (previousShot !== shotKey) {
                    shotElapsed = 0;
                    previousShot = shotKey;
                } else if (!current.reducedMotion) shotElapsed += delta;
                if (current.stage === 'launch' && !current.reducedMotion) launchElapsed += delta;
                (Object.keys(objects.environments) as SceneName[]).forEach(name => {
                    objects.environments[name].visible = name === current.scene;
                });
                objects.world.background = new THREE.Color(palettes[current.scene].sky);
                objects.sun.color.setHex(palettes[current.scene].light);
                const isFlying = current.scene === 'ocean' || current.scene === 'city' || current.scene === 'space';
                const progress = Math.min(shotElapsed / 4, 1);
                const movement = current.reducedMotion ? 0 : Math.sin(shotElapsed * 5);
                const traveling = (current.scene === 'ocean' || current.scene === 'city') && current.shot === 'wide';
                const travelX = traveling && !current.reducedMotion ? -1.5 + progress * 3 : 0;
                objects.rocket.position.x = 1 + travelX;
                objects.rocket.position.y = (isFlying ? 1.2 : 0) + (current.reducedMotion ? 0 : Math.sin(elapsed * 2) * (isFlying ? 0.18 : 0.04)) + Math.min(launchElapsed * 8, 12);
                objects.rocket.rotation.z = isFlying && current.stage !== 'launch' ? -0.15 : 0;
                objects.robot.position.set(-1.6 + travelX, isFlying ? 0.5 : 0, 0.5);
                objects.robot.rotation.y = 0;
                objects.arm.rotation.set(0, 0, 0.3);
                objects.wrench.visible = current.scene === 'workshop';
                objects.step.visible = current.scene === 'workshop' && current.shot === 'close';
                objects.lantern.visible = current.scene === 'forest';
                objects.console.visible = current.scene === 'city' && current.shot === 'close';
                objects.hoverboard.visible = isFlying;
                objects.legs.forEach(leg => { leg.rotation.x = 0; });
                if (current.scene === 'workshop') {
                    if (current.shot === 'close') {
                        objects.robot.position.set(-0.25, 0.55, 0.3);
                        objects.arm.rotation.z = 0.5 + movement * 0.2;
                    } else objects.arm.rotation.z = 0.9 + movement * 0.2;
                } else if (current.scene === 'canyon') {
                    if (current.shot === 'wide') {
                        objects.robot.position.set(-3 + progress * 3, 0, 1);
                        objects.robot.rotation.y = Math.PI / 2;
                    } else {
                        const angle = progress * Math.PI * 2;
                        objects.robot.position.set(1 + Math.sin(angle) * 2.2, 0, Math.cos(angle) * 2.2);
                        objects.robot.rotation.y = angle + Math.PI / 2;
                    }
                    objects.legs.forEach((leg, index) => { leg.rotation.x = movement * (index ? -0.5 : 0.5); });
                } else if (current.scene === 'forest') {
                    if (current.shot === 'wide') {
                        objects.robot.position.set(-3.4 + progress * 2.2, 0, -1.5 + progress * 3);
                        objects.robot.rotation.y = 0.65;
                        objects.legs.forEach((leg, index) => { leg.rotation.x = movement * (index ? -0.5 : 0.5); });
                    } else objects.arm.rotation.z = 1.2 + movement * 0.15;
                } else if (current.scene === 'ocean') {
                    objects.arm.rotation.z = current.shot === 'overhead' ? 0.6 : 1;
                    objects.robot.rotation.y = current.shot === 'overhead' ? -0.7 : 0;
                } else if (current.scene === 'city' && current.shot === 'close') {
                    const press = (movement + 1) / 2;
                    objects.arm.rotation.z = -0.25 + press * 0.16;
                    objects.button.material.emissiveIntensity = 0.5 + press * 2;
                    objects.environments.city.traverse(object => {
                        if (object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial && object.material.emissive.getHex() === 0xffb94d) {
                            object.material.emissiveIntensity = 0.2 + press * 1.8;
                        }
                    });
                } else if (current.scene === 'space') {
                    if (current.shot === 'wide') {
                        objects.robot.rotation.y = -0.75;
                        objects.arm.rotation.z = 2.1;
                    } else {
                        const angle = progress * Math.PI * 2;
                        objects.robot.position.set(-1.6 + Math.sin(angle) * 0.7, 0.5, Math.cos(angle) * 0.7);
                        objects.robot.rotation.y = angle;
                        objects.arm.rotation.z = 1.3 + movement * 0.35;
                    }
                }
                objects.hoverboard.position.copy(objects.robot.position);
                objects.flame.visible = isFlying || current.stage === 'ignite' || current.stage === 'launch';
                objects.flame.scale.y = current.reducedMotion ? 1 : 0.85 + Math.sin(elapsed * 18) * 0.2;
                const distance = camera.aspect < 0.75 ? 1.3 : 1;
                if (current.shot === 'close') cameraPosition.set(4.5 * distance, 3.2 * distance, 7.3 * distance);
                else if (current.shot === 'overhead') cameraPosition.set(1.5 * distance, 13 * distance, 7 * distance);
                else cameraPosition.set(8.5 * distance, 6.5 * distance, 12 * distance);
                if (!current.reducedMotion && current.shot === 'wide') cameraPosition.x += Math.sin(elapsed * 0.25) * 1.1;
                target.set(0, 1.5, 0);
                if (immediate || current.reducedMotion || camera.position.length() === 0) {
                    camera.position.copy(cameraPosition);
                    lookAt.copy(target);
                } else {
                    camera.position.lerp(cameraPosition, 0.035);
                    lookAt.lerp(target, 0.04);
                }
                camera.lookAt(lookAt);
                renderer.render(objects.world, camera);
            };
            const animate = (time: number) => {
                if (disposed || failed || document.hidden || propsRef.current.reducedMotion) return;
                try {
                    draw(time);
                    frame = window.requestAnimationFrame(animate);
                } catch (error) {
                    fail(error);
                }
            };
            const refresh = () => {
                if (disposed || failed || document.hidden) return;
                resize();
                window.cancelAnimationFrame(frame);
                lastFrame = 0;
                try {
                    draw(performance.now(), camera.position.length() === 0 || propsRef.current.reducedMotion);
                    if (!propsRef.current.reducedMotion) frame = window.requestAnimationFrame(animate);
                } catch (error) {
                    fail(error);
                }
            };
            refreshRef.current = refresh;
            observer = new ResizeObserver(resize);
            observer.observe(container);
            resize();
            document.addEventListener('visibilitychange', refresh);
            if (!failed) onRendererState('3d');
            return () => {
                disposed = true;
                refreshRef.current = null;
                document.removeEventListener('visibilitychange', refresh);
                release();
            };
        } catch (error) {
            fail(error);
            return () => { disposed = true; };
        }
    }, [onRendererState]);

    return <div ref={containerRef} className="journey-canvas" aria-hidden="true"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', minWidth: 0, minHeight: 0, overflow: 'hidden', contain: 'size layout paint' }} />;
}

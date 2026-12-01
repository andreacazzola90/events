'use client';

import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import type { RocketStage } from '../../lib/event-autopilot';

interface EventCreationJourney3DProps {
    stage: RocketStage;
    reducedMotion: boolean;
    onRendererChange: (available: boolean) => void;
}

const STAGE_POSITIONS: Record<RocketStage, number> = {
    build: -14,
    position: 0,
    ignite: 14,
    launch: 14,
    stopped: 14,
};

const TRANSITION_MS = 2400;

function material(color: THREE.ColorRepresentation, roughness = 0.82) {
    return new THREE.MeshStandardMaterial({ color, roughness });
}

function addBox(
    parent: THREE.Object3D,
    size: [number, number, number],
    position: [number, number, number],
    color: THREE.ColorRepresentation,
) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material(color));
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
}

function addSphere(
    parent: THREE.Object3D,
    radius: number,
    position: [number, number, number],
    color: THREE.ColorRepresentation,
    scale: [number, number, number] = [1, 1, 1],
) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 18, 12), material(color));
    mesh.position.set(...position);
    mesh.scale.set(...scale);
    parent.add(mesh);
    return mesh;
}

function addCylinder(
    parent: THREE.Object3D,
    topRadius: number,
    bottomRadius: number,
    height: number,
    position: [number, number, number],
    color: THREE.ColorRepresentation,
) {
    const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(topRadius, bottomRadius, height, 20),
        material(color),
    );
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
}

function createScene(scene: THREE.Scene) {
    scene.background = new THREE.Color('#a9d8d2');
    scene.fog = new THREE.Fog('#a9d8d2', 34, 78);
    scene.add(new THREE.HemisphereLight('#fff0d6', '#557c72', 2.1));

    const sunlight = new THREE.DirectionalLight('#fff1d2', 2.5);
    sunlight.position.set(-12, 22, 16);
    scene.add(sunlight);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(90, 50), material('#729780'));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.5, -4);
    scene.add(ground);

    const garage = new THREE.Group();
    garage.position.x = -14;
    scene.add(garage);
    addBox(garage, [12, 7, 0.5], [0, 3.5, -5], '#d9a77d');
    addBox(garage, [4.1, 4.7, 0.18], [-3.5, 2.5, -4.7], '#b97858');
    for (let index = 0; index < 4; index += 1) {
        addBox(garage, [4, 0.08, 0.08], [-3.5, 0.8 + index * 1.1, -4.58], '#e3bd98');
    }
    addBox(garage, [8, 0.45, 2.2], [0.2, 1.1, 0], '#805744');
    addBox(garage, [7.6, 0.22, 1.9], [0.2, 1.45, 0], '#c49465');
    addBox(garage, [0.22, 2.4, 0.22], [-3.3, 0.25, 0], '#805744');
    addBox(garage, [0.22, 2.4, 0.22], [3.7, 0.25, 0], '#805744');
    addBox(garage, [2.4, 0.35, 1.6], [3.6, 2.7, -0.4], '#a56e50');

    const maker = new THREE.Group();
    maker.position.set(-2.2, 1.85, 1.1);
    garage.add(maker);
    addSphere(maker, 0.68, [0, 0.65, 0], '#724a39', [1, 1.08, 0.9]);
    addSphere(maker, 0.35, [0, 0.05, 0], '#527d81', [1, 1.2, 0.82]);
    addBox(maker, [0.28, 1.05, 0.3], [-0.28, -0.8, 0], '#493a35');
    addBox(maker, [0.28, 1.05, 0.3], [0.28, -0.8, 0], '#493a35');
    addCylinder(maker, 0.045, 0.045, 0.95, [0.75, 0.15, 0.15], '#647d83').rotation.z = -0.8;

    const factory = new THREE.Group();
    factory.position.x = 0;
    scene.add(factory);
    addBox(factory, [13, 7.5, 0.6], [0, 3.7, -5], '#789e99');
    addBox(factory, [2.4, 2.4, 0.18], [-3.8, 4.6, -4.55], '#e5dfc2');
    addBox(factory, [2.4, 2.4, 0.18], [0, 4.6, -4.55], '#e5dfc2');
    addBox(factory, [2.4, 2.4, 0.18], [3.8, 4.6, -4.55], '#e5dfc2');
    addBox(factory, [2.5, 2.2, 2], [-4.3, 1.1, -0.6], '#647f83');
    addBox(factory, [2.5, 3.4, 2], [4.4, 1.7, -0.6], '#647f83');
    addCylinder(factory, 0.22, 0.22, 7, [-4.8, 3.6, -3.2], '#d6bd91').rotation.z = Math.PI / 2;
    addCylinder(factory, 0.22, 0.22, 6, [3.4, 4.6, -3.2], '#d6bd91').rotation.z = Math.PI / 2;
    for (let index = 0; index < 5; index += 1) {
        addBox(factory, [0.22, 0.22, 0.22], [-2.4 + index * 1.2, 2.2, 0.1], '#d7be82');
    }

    const island = new THREE.Group();
    island.position.x = 14;
    scene.add(island);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(22, 28), material('#5faaa7'));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.18, -1.8);
    island.add(water);
    addSphere(island, 1, [0, -0.18, -4], '#52795b', [6.8, 1.45, 2.7]);
    addSphere(island, 1, [-2.5, 1.2, -4.5], '#668b60', [2.1, 1.7, 1.6]);
    addBox(island, [6.3, 0.36, 4], [0.2, 0.25, 0.1], '#876953');
    addBox(island, [0.42, 0.7, 0.48], [-2.4, 0.75, 0.1], '#ead7a4');
    addBox(island, [0.42, 0.7, 0.48], [2.8, 0.75, 0.1], '#ead7a4');
    addCylinder(island, 0.12, 0.18, 5.2, [-5, 2.6, -0.5], '#78533d');
    for (let index = 0; index < 5; index += 1) {
        const leaf = addSphere(island, 0.2, [-5, 5.1, -0.5], '#496d4d', [1.4, 0.32, 0.55]);
        leaf.rotation.z = index * (Math.PI * 2 / 5);
    }

    const rocket = new THREE.Group();
    scene.add(rocket);
    const body = addCylinder(rocket, 0.45, 0.45, 2, [0, 0, 0], '#f4e3bf');
    body.rotation.z = 0;
    addCylinder(rocket, 0.45, 0, 0.9, [0, 1.42, 0], '#d87955');
    addSphere(rocket, 0.19, [0, 0.35, 0.43], '#81b9b1', [1, 1, 0.25]);
    const engine = new THREE.Group();
    engine.position.y = -1.65;
    engine.visible = false;
    rocket.add(engine);
    addCylinder(engine, 0.37, 0.25, 0.42, [0, -0.08, 0], '#557a7b');
    addCylinder(engine, 0.27, 0.27, 0.1, [0, -0.34, 0], '#d4a15f');
    for (let index = 0; index < 3; index += 1) {
        const fin = addBox(rocket, [0.12, 0.9, 0.65], [0, -0.55, 0], '#d87955');
        fin.rotation.y = index * Math.PI * 2 / 3;
        fin.position.x = Math.sin(fin.rotation.y) * 0.52;
        fin.position.z = Math.cos(fin.rotation.y) * 0.52;
    }
    const flame = addCylinder(rocket, 0.05, 0.34, 1.25, [0, -2.05, 0], '#ffd276');
    flame.visible = false;

    const detachedMotor = new THREE.Group();
    addCylinder(detachedMotor, 0.36, 0.26, 0.62, [0, 0, 0], '#557a7b');
    addCylinder(detachedMotor, 0.26, 0.26, 0.12, [0, -0.36, 0], '#d4a15f');
    detachedMotor.position.set(1.8, 1.85, 1.2);
    garage.add(detachedMotor);

    return { rocket, engine, flame };
}

export default function EventCreationJourney3D({
    stage,
    reducedMotion,
    onRendererChange,
}: EventCreationJourney3DProps) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [rendererAvailable, setRendererAvailable] = useState(false);
    const stageRef = useRef(stage);
    const reducedMotionRef = useRef(reducedMotion);
    const rendererChangeRef = useRef(onRendererChange);
    const staticUpdateRef = useRef<() => void>(() => {});
    const animationControlRef = useRef<(enabled: boolean) => void>(() => {});

    useEffect(() => {
        stageRef.current = stage;
        reducedMotionRef.current = reducedMotion;
        rendererChangeRef.current = onRendererChange;
    }, [onRendererChange, reducedMotion, stage]);

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!canvas) return;

        let renderer: THREE.WebGLRenderer;
        try {
            renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
        } catch {
            setRendererAvailable(false);
            rendererChangeRef.current(false);
            return;
        }

        const scene = new THREE.Scene();
        const { rocket, engine, flame } = createScene(scene);
        const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
        const cameraTarget = new THREE.Vector3();
        const cameraPositionTarget = new THREE.Vector3();
        const clock = new THREE.Clock();
        let frame = 0;
        let isDisposed = false;
        let launchedAt: number | null = null;
        let priorStage = stageRef.current;
        let resizeObserver: ResizeObserver | null = null;

        const updateSize = () => {
            if (isDisposed) return;
            const bounds = canvas.getBoundingClientRect();
            const width = Math.max(1, Math.floor(bounds.width));
            const height = Math.max(1, Math.floor(bounds.height));
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.setSize(width, height, false);
            camera.aspect = width / height;
            camera.updateProjectionMatrix();
            renderer.render(scene, camera);
        };

        const setStageImmediately = (nextStage: RocketStage) => {
            const x = STAGE_POSITIONS[nextStage];
            rocket.position.set(x, nextStage === 'launch' ? 5 : 2.1, 0.2);
            rocket.rotation.z = 0;
            engine.visible = nextStage !== 'build' && nextStage !== 'stopped';
            engine.position.y = -1.2;
            flame.visible = nextStage === 'launch';
            camera.position.set(x, nextStage === 'launch' ? 8.5 : 6.2, 19);
            camera.lookAt(x, nextStage === 'launch' ? 4.2 : 1.7, 0);
            renderer.render(scene, camera);
        };

        const onContextLost = (event: Event) => {
            event.preventDefault();
            isDisposed = true;
            window.cancelAnimationFrame(frame);
            frame = 0;
            setRendererAvailable(false);
            rendererChangeRef.current(false);
        };

        canvas.addEventListener('webglcontextlost', onContextLost, false);
        try {
            resizeObserver = new ResizeObserver(updateSize);
            resizeObserver.observe(canvas);
        } catch {
            window.addEventListener('resize', updateSize);
        }

        if (reducedMotionRef.current) {
            setStageImmediately(stageRef.current);
        } else {
            camera.position.set(STAGE_POSITIONS[priorStage], 6.2, 19);
            camera.lookAt(STAGE_POSITIONS[priorStage], 1.7, 0);
            rocket.position.set(STAGE_POSITIONS[priorStage], 2.1, 0.2);
        }
        updateSize();
        setRendererAvailable(true);
        rendererChangeRef.current(true);

        const animate = () => {
            if (isDisposed || reducedMotionRef.current) return;
            frame = window.requestAnimationFrame(animate);
            const delta = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.elapsedTime;
            const currentStage = stageRef.current;

            if (currentStage !== priorStage) {
                if (currentStage === 'launch') launchedAt = elapsed;
                priorStage = currentStage;
            }

            const targetX = STAGE_POSITIONS[currentStage];
            const launched = currentStage === 'launch';
            const launchProgress = launched && launchedAt !== null
                ? THREE.MathUtils.smoothstep(elapsed - launchedAt, 0, 1.8)
                : 0;
            const targetY = launched ? 2.1 + launchProgress * 5.2 : 2.1;
            const cameraY = launched ? 6.2 + launchProgress * 3.4 : 6.2;
            const lookY = launched ? 1.7 + launchProgress * 3.8 : 1.7;

            rocket.position.x = THREE.MathUtils.damp(rocket.position.x, targetX, 1.8, delta);
            rocket.position.y = THREE.MathUtils.damp(rocket.position.y, targetY, 1.8, delta);
            rocket.rotation.z = THREE.MathUtils.damp(rocket.rotation.z, launched ? -0.08 : 0, 1.5, delta);
            cameraPositionTarget.set(targetX, cameraY, 19);
            cameraTarget.set(targetX, lookY, 0);
            camera.position.x = THREE.MathUtils.damp(camera.position.x, cameraPositionTarget.x, 1.25, delta);
            camera.position.y = THREE.MathUtils.damp(camera.position.y, cameraPositionTarget.y, 1.25, delta);
            camera.position.z = THREE.MathUtils.damp(camera.position.z, cameraPositionTarget.z, 1.25, delta);
            camera.lookAt(
                THREE.MathUtils.damp(camera.position.x, cameraTarget.x, 1.4, delta),
                cameraTarget.y,
                cameraTarget.z,
            );

            const motorAttached = currentStage !== 'build' && currentStage !== 'stopped';
            engine.visible = motorAttached;
            engine.position.y = THREE.MathUtils.damp(engine.position.y, motorAttached ? -1.2 : -1.65, 2.4, delta);
            flame.visible = launched;
            flame.scale.y = 0.75 + Math.sin(elapsed * 18) * 0.18;

            if (currentStage === 'position') {
                rocket.rotation.x = Math.sin(elapsed * 2) * 0.015;
            } else {
                rocket.rotation.x = 0;
            }

            renderer.render(scene, camera);
        };

        animationControlRef.current = enabled => {
            if (isDisposed) return;
            if (!enabled) {
                window.cancelAnimationFrame(frame);
                frame = 0;
            } else if (frame === 0) {
                frame = window.requestAnimationFrame(animate);
            }
        };

        const refreshStaticScene = () => {
            if (!reducedMotionRef.current) return;
            setStageImmediately(stageRef.current);
        };
        staticUpdateRef.current = refreshStaticScene;
        if (reducedMotionRef.current) refreshStaticScene();

        return () => {
            isDisposed = true;
            window.cancelAnimationFrame(frame);
            frame = 0;
            staticUpdateRef.current = () => {};
            animationControlRef.current = () => {};
            resizeObserver?.disconnect();
            window.removeEventListener('resize', updateSize);
            canvas.removeEventListener('webglcontextlost', onContextLost);
            scene.traverse(object => {
                if (object instanceof THREE.Mesh) {
                    object.geometry.dispose();
                    const materials = Array.isArray(object.material) ? object.material : [object.material];
                    materials.forEach(item => item.dispose());
                }
            });
            renderer.dispose();
            renderer.forceContextLoss();
        };
    }, []);

    useEffect(() => {
        animationControlRef.current(!reducedMotion);
        if (reducedMotion) staticUpdateRef.current();
    }, [reducedMotion, stage]);

    return (
        <canvas
            ref={canvasRef}
            className="journey-canvas"
            aria-hidden="true"
            data-camera-transition-ms={TRANSITION_MS}
            data-stage={stage}
            data-reduced-motion={String(reducedMotion)}
            data-renderer-ready={String(rendererAvailable)}
            style={{ display: rendererAvailable ? 'block' : 'none' }}
        />
    );
}

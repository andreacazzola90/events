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

function material(color: THREE.ColorRepresentation) {
    return new THREE.MeshToonMaterial({ color });
}

function addCartoonOutline(mesh: THREE.Mesh, color: THREE.ColorRepresentation = '#51413b') {
    const outline = new THREE.LineSegments(
        new THREE.EdgesGeometry(mesh.geometry, 24),
        new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.58 }),
    );
    outline.scale.setScalar(1.003);
    mesh.add(outline);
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

function addTorus(
    parent: THREE.Object3D,
    radius: number,
    tube: number,
    position: [number, number, number],
    color: THREE.ColorRepresentation,
) {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(radius, tube, 8, 24), material(color));
    mesh.position.set(...position);
    parent.add(mesh);
    return mesh;
}

function addCloud(parent: THREE.Object3D, x: number, y: number, z: number) {
    const cloud = new THREE.Group();
    cloud.position.set(x, y, z);
    addSphere(cloud, 0.7, [0, 0, 0], '#fff0d6', [1.35, 0.62, 0.72]);
    addSphere(cloud, 0.52, [-0.62, -0.08, 0], '#fff0d6', [1, 0.85, 0.85]);
    addSphere(cloud, 0.48, [0.55, -0.12, 0], '#fff0d6', [1.05, 0.9, 0.85]);
    parent.add(cloud);
    return cloud;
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
    addSphere(maker, 0.39, [0, 1.08, 0.03], '#49382f', [1.05, 0.56, 1]);
    addSphere(maker, 0.055, [-0.18, 0.72, 0.57], '#312a28');
    addSphere(maker, 0.055, [0.18, 0.72, 0.57], '#312a28');
    addSphere(maker, 0.018, [-0.195, 0.74, 0.615], '#fff6df');
    addSphere(maker, 0.018, [0.165, 0.74, 0.615], '#fff6df');
    const smilePath = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.11, 0.49, 0.59),
        new THREE.Vector3(0, 0.43, 0.62),
        new THREE.Vector3(0.11, 0.49, 0.59),
    ]);
    maker.add(new THREE.Mesh(new THREE.TubeGeometry(smilePath, 10, 0.018, 6, false), material('#49382f')));
    addSphere(maker, 0.35, [0, 0.05, 0], '#527d81', [1, 1.2, 0.82]);
    addBox(maker, [0.28, 1.05, 0.3], [-0.28, -0.8, 0], '#493a35');
    addBox(maker, [0.28, 1.05, 0.3], [0.28, -0.8, 0], '#493a35');
    const makerArm = new THREE.Group();
    makerArm.position.set(0.27, 0.2, 0.15);
    maker.add(makerArm);
    const sleeve = addCylinder(makerArm, 0.075, 0.07, 0.72, [0.24, -0.25, 0], '#527d81');
    sleeve.rotation.z = -0.72;
    addSphere(makerArm, 0.11, [0.49, -0.56, 0.05], '#d49b79');
    const tool = addCylinder(makerArm, 0.035, 0.035, 0.58, [0.69, -0.47, 0.1], '#d9b66d');
    tool.rotation.z = -0.82;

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
    const detachedMotor = new THREE.Group();
    addCylinder(detachedMotor, 0.36, 0.26, 0.62, [0, 0, 0], '#557a7b');
    addCylinder(detachedMotor, 0.26, 0.26, 0.12, [0, -0.36, 0], '#d4a15f');
    detachedMotor.position.set(4, 1.85, 1.2);
    detachedMotor.visible = false;
    factory.add(detachedMotor);

    const island = new THREE.Group();
    island.position.x = 14;
    scene.add(island);
    const water = new THREE.Mesh(new THREE.PlaneGeometry(22, 28), material('#5faaa7'));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, -0.18, -1.8);
    island.add(water);
    const ripples = Array.from({ length: 3 }, (_, index) => {
        const ripple = new THREE.Mesh(
            new THREE.TorusGeometry(0.72, 0.025, 6, 24),
            new THREE.MeshBasicMaterial({ color: '#c4e0c3', transparent: true, opacity: 0.42, depthWrite: false }),
        );
        ripple.rotation.x = Math.PI / 2;
        ripple.position.set(-6 + index * 5, -0.12, 1.4 - index * 2.2);
        island.add(ripple);
        return ripple;
    });
    addSphere(island, 1, [0, -0.18, -4], '#52795b', [6.8, 1.45, 2.7]);
    addSphere(island, 1, [-2.5, 1.2, -4.5], '#668b60', [2.1, 1.7, 1.6]);
    addBox(island, [6.3, 0.36, 4], [0.2, 0.25, 0.1], '#876953');
    addBox(island, [0.42, 0.7, 0.48], [-2.4, 0.75, 0.1], '#ead7a4');
    addBox(island, [0.42, 0.7, 0.48], [2.8, 0.75, 0.1], '#ead7a4');
    const palm = new THREE.Group();
    palm.position.set(-5, 0, -0.5);
    island.add(palm);
    addCylinder(palm, 0.12, 0.18, 5.2, [0, 2.6, 0], '#78533d');
    for (let index = 0; index < 5; index += 1) {
        const leaf = addSphere(palm, 0.2, [0, 5.1, 0], '#496d4d', [1.4, 0.32, 0.55]);
        leaf.rotation.z = index * (Math.PI * 2 / 5);
    }
    const clouds = [addCloud(island, -3.8, 6.7, -6.5), addCloud(island, 4.4, 7.5, -8)];

    const rocket = new THREE.Group();
    scene.add(rocket);
    const body = addCylinder(rocket, 0.45, 0.45, 2, [0, 0, 0], '#f4e3bf');
    addCartoonOutline(body);
    const nose = addCylinder(rocket, 0.45, 0, 0.9, [0, 1.42, 0], '#d87955');
    addCartoonOutline(nose);
    addTorus(rocket, 0.21, 0.045, [0, 0.35, 0.41], '#557a7b');
    const porthole = addSphere(rocket, 0.16, [0, 0.35, 0.44], '#81b9b1', [1, 1, 0.25]);
    addCartoonOutline(porthole);
    const engine = new THREE.Group();
    engine.position.y = -1.65;
    engine.visible = false;
    rocket.add(engine);
    addCylinder(engine, 0.37, 0.25, 0.42, [0, -0.08, 0], '#557a7b');
    addCylinder(engine, 0.27, 0.27, 0.1, [0, -0.34, 0], '#d4a15f');
    for (let index = 0; index < 3; index += 1) {
        const fin = addBox(rocket, [0.12, 0.9, 0.65], [0, -0.55, 0], '#d87955');
        addCartoonOutline(fin);
        fin.rotation.y = index * Math.PI * 2 / 3;
        fin.position.x = Math.sin(fin.rotation.y) * 0.52;
        fin.position.z = Math.cos(fin.rotation.y) * 0.52;
    }
    const flame = addCylinder(rocket, 0.05, 0.34, 1.25, [0, -2.05, 0], '#e87955');
    flame.visible = false;
    const flameCore = addCylinder(rocket, 0.02, 0.19, 0.82, [0, -2.12, 0], '#ffd276');
    flameCore.visible = false;
    return { rocket, engine, flame, flameCore, maker, makerArm, detachedMotor, palm, water, ripples, clouds };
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
        let cancelled = false;
        let disposeRenderer: (() => void) | null = null;
        const setupFrame = window.requestAnimationFrame(() => {
            if (cancelled) return;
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
            const { rocket, engine, flame, flameCore, maker, makerArm, detachedMotor, palm, water, ripples, clouds } = createScene(scene);
            const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 120);
            const cameraTarget = new THREE.Vector3();
            const cameraPositionTarget = new THREE.Vector3();
            const clock = new THREE.Timer();
            clock.connect(document);
            let frame = 0;
            let isDisposed = false;
            let launchedAt: number | null = stageRef.current === 'launch' ? clock.getElapsed() : null;
            let motorAttachStartedAt: number | null = null;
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
            engine.position.x = nextStage === 'build' ? 1.5 : 0;
            engine.position.y = -1.2;
            detachedMotor.visible = false;
            flame.visible = nextStage === 'launch';
            flameCore.visible = nextStage === 'launch';
            makerArm.rotation.z = 0;
            palm.rotation.z = 0;
            camera.position.set(x, nextStage === 'launch' ? 8.5 : 6.2, 19);
            camera.lookAt(x, nextStage === 'launch' ? 4.2 : 1.7, 0);
            renderer.render(scene, camera);
        };

        const onContextLost = (event: Event) => {
            event.preventDefault();
            disposeRenderer?.();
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
            clock.update();
            const delta = Math.min(clock.getDelta(), 0.05);
            const elapsed = clock.getElapsed();
            const currentStage = stageRef.current;

            if (currentStage !== priorStage) {
                if (currentStage === 'launch') launchedAt = elapsed;
                if (currentStage === 'position') motorAttachStartedAt = elapsed;
                priorStage = currentStage;
            }

            const targetX = STAGE_POSITIONS[currentStage];
            const launched = currentStage === 'launch';
            const launchProgress = launched && launchedAt !== null
                ? THREE.MathUtils.smoothstep(elapsed - launchedAt, 0, 1.8)
                : 0;
            const bob = Math.sin(elapsed * 2.1) * (launched ? 0.015 : 0.07);
            const targetY = launched ? 2.1 + launchProgress * 5.2 : 2.1 + bob;
            const cameraY = launched ? 6.2 + launchProgress * 3.4 : 6.2;
            const lookY = launched ? 1.7 + launchProgress * 3.8 : 1.7;

            rocket.position.x = THREE.MathUtils.damp(rocket.position.x, targetX, 1.8, delta);
            rocket.position.y = THREE.MathUtils.damp(rocket.position.y, targetY, 1.8, delta);
            const gentleTilt = Math.sin(elapsed * 1.35) * (launched ? 0.012 : 0.025);
            rocket.rotation.z = THREE.MathUtils.damp(rocket.rotation.z, (launched ? -0.08 : 0) + gentleTilt, 1.5, delta);
            rocket.rotation.y = Math.sin(elapsed * 1.1) * 0.035;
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

            const attachmentProgress = currentStage === 'position' && motorAttachStartedAt !== null
                ? THREE.MathUtils.smoothstep(elapsed - motorAttachStartedAt, 0, 2.6)
                : currentStage === 'build' || currentStage === 'stopped' ? 0 : 1;
            const attachingMotor = currentStage === 'position' && attachmentProgress < 0.95;
            detachedMotor.visible = attachingMotor;
            detachedMotor.position.x = 4 * (1 - attachmentProgress);
            detachedMotor.position.y = 1.85 - 1.03 * attachmentProgress;
            detachedMotor.position.z = 1.2 - attachmentProgress;
            const motorAttached = currentStage !== 'build' && currentStage !== 'stopped' && !attachingMotor;
            engine.visible = motorAttached;
            engine.position.x = THREE.MathUtils.damp(engine.position.x, motorAttached ? 0 : 1.5, 3.8, delta);
            const engineTargetY = currentStage === 'position' && motorAttachStartedAt !== null
                ? -1.65 + attachmentProgress * 0.45
                : motorAttached ? -1.2 : -1.65;
            engine.position.y = THREE.MathUtils.damp(engine.position.y, engineTargetY, 8, delta);
            flame.visible = launched;
            flame.scale.y = 0.75 + Math.sin(elapsed * 18) * 0.18;
            flameCore.visible = launched;
            flameCore.scale.y = 0.82 + Math.sin(elapsed * 18 + 0.5) * 0.2;
            flame.rotation.z = Math.sin(elapsed * 14) * 0.035;
            flameCore.rotation.z = -flame.rotation.z * 0.8;

            if (currentStage === 'position') {
                rocket.rotation.x = Math.sin(elapsed * 2.3) * 0.025;
            } else {
                rocket.rotation.x = 0;
            }
            maker.position.y = 1.85 + Math.sin(elapsed * 2.8) * 0.025;
            makerArm.rotation.z = currentStage === 'build'
                ? Math.sin(elapsed * 4.2) * 0.22 - 0.12
                : Math.sin(elapsed * 1.3) * 0.035;
            palm.rotation.z = Math.sin(elapsed * 1.15) * 0.055;
            water.position.y = -0.18 + Math.sin(elapsed * 1.7) * 0.025;
            ripples.forEach((ripple, index) => {
                const pulse = (Math.sin(elapsed * 1.6 + index * 2) + 1) / 2;
                ripple.scale.setScalar(0.72 + pulse * 0.22);
                (ripple.material as THREE.MeshBasicMaterial).opacity = 0.2 + pulse * 0.22;
            });
            clouds.forEach((cloud, index) => {
                cloud.position.x += Math.sin(elapsed * 0.3 + index) * delta * 0.06;
            });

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
        animationControlRef.current(!reducedMotionRef.current);

        const refreshStaticScene = () => {
            if (!reducedMotionRef.current) return;
            setStageImmediately(stageRef.current);
        };
        staticUpdateRef.current = refreshStaticScene;
        if (reducedMotionRef.current) refreshStaticScene();

            disposeRenderer = () => {
                isDisposed = true;
                window.cancelAnimationFrame(frame);
                frame = 0;
                staticUpdateRef.current = () => {};
                animationControlRef.current = () => {};
                resizeObserver?.disconnect();
                window.removeEventListener('resize', updateSize);
                canvas.removeEventListener('webglcontextlost', onContextLost);
                scene.traverse(object => {
                    if (object instanceof THREE.Mesh || object instanceof THREE.Line) {
                        object.geometry.dispose();
                        const materials = Array.isArray(object.material) ? object.material : [object.material];
                        materials.forEach(item => item.dispose());
                    }
                });
                clock.dispose();
                renderer.dispose();
                queueMicrotask(() => {
                    if (!canvas.isConnected) renderer.forceContextLoss();
                });
            };
        });

        return () => {
            cancelled = true;
            window.cancelAnimationFrame(setupFrame);
            disposeRenderer?.();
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
            style={{ opacity: rendererAvailable ? 1 : 0 }}
        />
    );
}

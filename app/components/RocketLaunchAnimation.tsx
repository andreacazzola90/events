'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type AnimationEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { ROCKET_STAGE_LABELS, type RocketStage } from '../../lib/event-autopilot';
import type { EventCreationJourneyProps } from './EventCreationJourney';

function JourneyLoadFallback({ onRendererState }: EventCreationJourneyProps) {
    useEffect(() => onRendererState('2d'), [onRendererState]);
    return null;
}

const EventCreationJourney = dynamic<EventCreationJourneyProps>(() => import('./EventCreationJourney').catch(error => {
    console.warn('Event creation journey: unable to load the 3D module; using SVG.', error);
    return { default: JourneyLoadFallback };
}), { ssr: false });

const journeyScenes = [
    { name: 'workshop', shots: ['wide', 'close'], lines: ['Chiave in alto! Il robot saluta l’officina: oggi si lavora in grande.', 'Toc toc sul razzo: il robot dà qualche colpetto con la chiave. Niente ammaccature!'] },
    { name: 'canyon', shots: ['wide', 'overhead'], lines: ['Passetti nel canyon: il robot fa da guida. Il razzo, per ora, parcheggia.', 'Giro di ricognizione intorno al razzo: il robot controlla anche il lato B.'] },
    { name: 'forest', shots: ['wide', 'close'], lines: ['Il robot passeggia tra gli alberi con la sua lanterna. Lucciole, fate strada!', 'Lanterna in alto: il robot illumina le lucciole. Gara di luminosità!'] },
    { name: 'ocean', shots: ['wide', 'overhead'], lines: ['Surf spaziale! Robot e razzo scivolano sopra il mare senza bagnarsi i piedi.', 'Il robot indica un’isoletta dalla sua pedana. Sosta gelato? Magari!'] },
    { name: 'city', shots: ['wide', 'close'], lines: ['Taxi per le stelle: robot e razzo sfilano tra i palazzi illuminati.', 'Il robot preme il pulsante: le finestre lampeggiano. Discoteca intergalattica!'] },
    { name: 'space', shots: ['wide', 'overhead'], lines: ['Il robot indica il pianeta con gli anelli: qualcuno ha ordinato una ciambella?', 'Giro sulla pedana e saluto alle stelle. Il robot si sente già una celebrità.'] },
] as const;

interface RocketLaunchAnimationProps {
    stage: RocketStage;
    message?: string;
    messageSequence?: string[];
    compact?: boolean;
    fullscreen?: boolean;
    loadingPhase?: string;
    onLaunchEnd?: () => void;
    actions?: ReactNode;
}

const subscribeToMount = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;
const inertStates = new WeakMap<HTMLElement, { count: number; original: string | null }>();

function changeInertCount(target: HTMLElement, amount: 1 | -1) {
    const state = inertStates.get(target);
    if (amount === 1) {
        if (state) state.count += 1;
        else {
            inertStates.set(target, { count: 1, original: target.getAttribute('inert') });
            target.setAttribute('inert', '');
        }
        return;
    }

    if (!state || --state.count > 0) return;
    if (state.original === null) target.removeAttribute('inert');
    else target.setAttribute('inert', state.original);
    inertStates.delete(target);
}

const subscribeToReducedMotion = (notify: () => void) => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (preference.addEventListener) {
        preference.addEventListener('change', notify);
        return () => preference.removeEventListener('change', notify);
    }
    preference.addListener(notify);
    return () => preference.removeListener(notify);
};
const getReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export default function RocketLaunchAnimation({
    stage,
    message,
    messageSequence,
    compact = false,
    fullscreen = false,
    loadingPhase,
    onLaunchEnd,
    actions,
}: RocketLaunchAnimationProps) {
    const mounted = useSyncExternalStore(subscribeToMount, getClientSnapshot, getServerSnapshot);
    const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, getReducedMotion, () => false);
    const overlayRef = useRef<HTMLDivElement>(null);
    const messageSequenceKey = messageSequence?.join('\u0000');
    const messages = useMemo(() => {
        const sequence = messageSequenceKey?.split('\u0000').filter(Boolean) ?? [];
        return sequence.length ? sequence : [message ?? ROCKET_STAGE_LABELS[stage]];
    }, [message, messageSequenceKey, stage]);
    const [messageIndex, setMessageIndex] = useState(0);
    const [sceneBeat, setSceneBeat] = useState(0);
    const [rendererState, setRendererState] = useState<'loading' | '3d' | '2d'>('loading');
    const handleRendererState = useCallback((state: 'loading' | '3d' | '2d') => setRendererState(state), []);

    useEffect(() => setMessageIndex(0), [messages]);

    const waiting = !compact && stage !== 'launch' && stage !== 'stopped';
    useEffect(() => {
        if (!waiting) return;
        const interval = window.setInterval(() => {
            setMessageIndex(index => (index + 1) % messages.length);
        }, 3000);
        return () => window.clearInterval(interval);
    }, [messages.length, waiting]);

    useEffect(() => {
        if (!waiting || reducedMotion) return;
        const interval = window.setInterval(() => {
            if (!document.hidden) setSceneBeat(beat => (beat + 1) % 12);
        }, 4000);
        return () => window.clearInterval(interval);
    }, [reducedMotion, waiting]);

    useEffect(() => {
        const overlay = overlayRef.current;
        if (!fullscreen || !mounted || !overlay) return;

        const header = document.querySelector<HTMLElement>('.site-header');
        const previousFocus = document.activeElement;
        const inertTargets = Array.from(document.querySelectorAll<HTMLElement>('body > main, body > footer'))
            .filter(target => !target.contains(header) && !target.contains(overlay));
        inertTargets.forEach(target => changeInertCount(target, 1));
        if (previousFocus instanceof HTMLElement && inertTargets.some(target => target.contains(previousFocus))) {
            previousFocus.blur();
        }

        const measureHeader = () => {
            overlay.style.top = `${Math.max(0, header?.getBoundingClientRect().height ?? 64)}px`;
        };
        measureHeader();
        const layoutMeasure = window.requestAnimationFrame(measureHeader);
        const headerObserver = header ? new ResizeObserver(measureHeader) : null;
        if (header) headerObserver?.observe(header);
        window.addEventListener('scroll', measureHeader, { passive: true });
        window.addEventListener('resize', measureHeader);
        window.visualViewport?.addEventListener('resize', measureHeader);

        return () => {
            window.cancelAnimationFrame(layoutMeasure);
            headerObserver?.disconnect();
            window.removeEventListener('scroll', measureHeader);
            window.removeEventListener('resize', measureHeader);
            window.visualViewport?.removeEventListener('resize', measureHeader);
            inertTargets.forEach(target => changeInertCount(target, -1));
            if (previousFocus instanceof HTMLElement && previousFocus.isConnected &&
                !document.querySelector('dialog[open]') &&
                (document.activeElement === document.body || document.activeElement === previousFocus)) {
                previousFocus.focus({ preventScroll: true });
            }
        };
    }, [fullscreen, mounted]);

    const handleAnimationEnd = (event: AnimationEvent<SVGGElement>) => {
        if (stage === 'launch' && event.animationName === 'rocket-liftoff') onLaunchEnd?.();
    };

    const journey = journeyScenes[Math.floor(sceneBeat / 2)];
    const shotIndex = sceneBeat % 2;
    const showJourney = !compact && stage !== 'stopped';
    const animationState = showJourney ? rendererState : '2d';
    const fallbackNarration = reducedMotion ? 'Un piccolo meccanico e il suo razzo: una cartolina sulla rampa.'
        : stage === 'launch' ? 'Il razzo lascia la rampa: il piccolo meccanico saluta!'
        : stage === 'ignite' ? 'Una fiammella sotto il razzo: il piccolo meccanico ha acceso la miccia.'
        : stage === 'position' ? 'Il piccolo meccanico spinge il razzo sulla rampa. Forza, un passetto alla volta!'
        : 'Chiave alla mano, il piccolo meccanico lavora al suo razzo. Toc toc!';
    const scene = (
        <div
            className={`rocket-scene${compact ? ' rocket-scene-compact' : ''}${fullscreen ? ' rocket-scene-fullscreen' : ''}${showJourney ? ' rocket-scene-journey' : ''}`}
            data-rocket-stage={stage}
            data-loading-phase={loadingPhase}
            data-event-animation={animationState}
            data-reduced-motion={String(reducedMotion)}
            data-scene-beat={sceneBeat}
            data-journey-scene={journey.name}
            data-journey-shot={journey.shots[shotIndex]}
        >
            {showJourney && (
                <EventCreationJourney
                    scene={journey.name}
                    shot={journey.shots[shotIndex]}
                    stage={stage}
                    reducedMotion={reducedMotion}
                    onRendererState={handleRendererState}
                />
            )}
            <svg className="rocket-scene-art" viewBox="0 0 260 170" aria-hidden="true" focusable="false">
                <g className="rocket-scene-details">
                    <circle data-scene-detail="0" cx="38" cy="48" r="3" />
                    <path data-scene-detail="1" d="M58 25v8m-4-4h8" />
                    <circle data-scene-detail="2" cx="225" cy="42" r="4" />
                </g>
                <g className="rocket-particles">
                    <circle className="rocket-particle" cx="34" cy="84" r="2" />
                    <path className="rocket-particle" d="M119 34v8m-4-4h8" />
                    <circle className="rocket-particle" cx="233" cy="76" r="2.5" />
                    <path className="rocket-particle" d="M146 56v6m-3-3h6" />
                    <circle className="rocket-particle" cx="135" cy="119" r="1.8" />
                    <path className="rocket-particle" d="M48 119v6m-3-3h6" />
                </g>
                <line className="rocket-ground" x1="10" y1="150" x2="250" y2="150" />
                <path className="rocket-fuse" d="M104 128 C 124 150, 146 150, 166 146" />
                <g className="rocket-pad">
                    <rect x="150" y="142" width="60" height="8" />
                    <path d="M212 150 V70 M212 90 H200 M212 115 H202" />
                </g>
                <g className="rocket-smoke">
                    <circle cx="160" cy="148" r="10" />
                    <circle cx="200" cy="148" r="12" />
                    <circle cx="180" cy="152" r="9" />
                </g>
                <g className="rocket" onAnimationEnd={handleAnimationEnd}>
                    <path className="rocket-flame" d="M170 136 Q180 176 190 136 Z" />
                    <path className="rocket-part rocket-part-fins" d="M165 112 L150 140 L166 134 Z M195 112 L210 140 L194 134 Z" />
                    <path className="rocket-part rocket-part-body" d="M180 52 C196 68 198 100 196 136 L164 136 C162 100 164 68 180 52 Z" />
                    <circle className="rocket-part rocket-part-window" cx="180" cy="92" r="8" />
                </g>
                <g className="rocket-kid">
                    <g className="rocket-kid-head">
                        <circle className="rocket-kid-skin" cx="82" cy="96" r="12" />
                        <path className="rocket-kid-hair" d="M70 94 Q72 80 84 82 Q94 82 94 92 Q86 86 78 90 Z" />
                        <circle className="rocket-kid-eye" cx="86" cy="96" r="1.2" />
                        <path className="rocket-kid-smile" d="M85 101 Q88 103 91 100" />
                    </g>
                    <path className="rocket-kid-shirt" d="M72 108 H92 L94 132 H70 Z" />
                    <path className="rocket-kid-leg rocket-kid-leg-back" d="M76 132 L74 150" />
                    <path className="rocket-kid-leg rocket-kid-leg-front" d="M88 132 L90 150" />
                    <g className="rocket-kid-arm rocket-kid-arm-back">
                        <line x1="74" y1="112" x2="64" y2="126" />
                    </g>
                    <g className="rocket-kid-arm rocket-kid-arm-front">
                        <line x1="90" y1="112" x2="104" y2="122" />
                        <path className="rocket-kid-wrench" d="M104 122 L114 112 M111 109 L117 115" />
                        <g className="rocket-kid-match">
                            <line x1="104" y1="122" x2="104" y2="110" />
                            <circle className="rocket-kid-spark" cx="104" cy="108" r="3" />
                        </g>
                    </g>
                    <text className="rocket-kid-thought" x="96" y="78">?</text>
                </g>
            </svg>
            {showJourney && <p className="journey-narration" aria-hidden="true">{animationState !== '3d'
                ? fallbackNarration
                : reducedMotion ? 'Robot e razzo in posa: una cartolina con grandi sogni.'
                : stage === 'launch' ? 'Il razzo decolla: buon viaggio, piccolo esploratore!'
                : journey.lines[shotIndex]}</p>}
            {showJourney && animationState === '2d' && <p className="journey-fallback-note">Animazione 3D non disponibile: continuiamo con l’illustrazione.</p>}
            <p className="rocket-scene-message journey-status" role="status" aria-live="polite" aria-atomic="true">{messages[messageIndex] ?? message ?? ROCKET_STAGE_LABELS[stage]}</p>
        </div>
    );

    if (!fullscreen) return scene;
    if (!mounted) return null;

    return createPortal(
        <div
            ref={overlayRef}
            className="rocket-scene-overlay"
            data-loading-scene
            data-loading-phase={loadingPhase}
            onClick={event => event.stopPropagation()}
            onDragOver={event => { event.preventDefault(); event.stopPropagation(); }}
            onDrop={event => { event.preventDefault(); event.stopPropagation(); }}
        >
            {actions && <nav className="rocket-scene-actions" aria-label="Azioni creazione evento">{actions}</nav>}
            {scene}
        </div>,
        document.body,
    );
}

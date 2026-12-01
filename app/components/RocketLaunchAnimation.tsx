'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import dynamic from 'next/dynamic';
import { ROCKET_STAGE_LABELS, type RocketStage } from '../../lib/event-autopilot';
import EventCreationJourney from './EventCreationJourney';

const EventCreationJourney3D = dynamic(() => import('./EventCreationJourney3D'), {
    ssr: false,
    loading: () => null,
});

interface RocketLaunchAnimationProps {
    stage: RocketStage;
    message?: string;
    messageSequence?: string[];
    compact?: boolean;
    fullscreen?: boolean;
    loadingPhase?: string;
    actions?: ReactNode;
}

const MIN_TEXT_DISPLAY_MS = 7000;
const CHARACTERS_PER_SECOND = 12;
const subscribeToMount = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;
const inertStates = new WeakMap<HTMLElement, { count: number; original: string | null }>();

function getTextDisplayDuration(text: string) {
    return Math.max(MIN_TEXT_DISPLAY_MS, Math.ceil(Array.from(text).length / CHARACTERS_PER_SECOND * 1000));
}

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

const stageNarration: Record<RocketStage, string> = {
    build: 'Nel garage, una giovane inventrice assembla con cura il suo razzo giocattolo.',
    position: 'In fabbrica, il piccolo razzo riceve un motore fantascientifico, assemblato a mano tra scintille e ingranaggi.',
    ignite: 'Sull’isola, il razzo è fissato alla rampa: la partenza attende la conferma.',
    launch: 'Pubblicazione confermata: il razzo si stacca dalla rampa e sale nel cielo.',
    stopped: 'Il viaggio si ferma qui: puoi rivedere i dettagli prima di ripartire.',
};

function CompactRocket() {
    return (
        <svg className="rocket-scene-art" viewBox="0 0 84 55" aria-hidden="true" focusable="false">
            <path d="M42 5C33 14 33 28 34 41h16c1-13 1-27-8-36Z" />
            <path d="m34 32-9 13 10-3m15-10 9 13-10-3" />
            <circle cx="42" cy="24" r="4" />
        </svg>
    );
}

export default function RocketLaunchAnimation({
    stage,
    message,
    messageSequence,
    compact = false,
    fullscreen = false,
    loadingPhase,
    actions,
}: RocketLaunchAnimationProps) {
    const mounted = useSyncExternalStore(subscribeToMount, getClientSnapshot, getServerSnapshot);
    const reducedMotion = useSyncExternalStore(subscribeToReducedMotion, getReducedMotion, () => false);
    const overlayRef = useRef<HTMLDivElement>(null);
    const messageSequenceKey = messageSequence?.join('\u0000');
    const messages = useMemo(() => {
        const sequence = messageSequenceKey?.split('\u0000').filter(Boolean) ?? [];
        const defaultMessage = stage === 'launch' ? 'Pubblicazione completata. Scegli cosa fare.' : ROCKET_STAGE_LABELS[stage];
        return sequence.length ? sequence : [message ?? defaultMessage];
    }, [message, messageSequenceKey, stage]);
    const [messageIndex, setMessageIndex] = useState(0);
    const [rendererAvailable, setRendererAvailable] = useState(false);
    const [narrationStage, setNarrationStage] = useState(stage);
    const [narrationStartedAt, setNarrationStartedAt] = useState<number | null>(null);
    const narrationStageRef = useRef(stage);
    const pendingStagesRef = useRef<RocketStage[]>([]);
    const narrationStartedAtRef = useRef<number | null>(null);

    useEffect(() => setMessageIndex(0), [messages]);

    useEffect(() => {
        if (stage === 'stopped') {
            pendingStagesRef.current = [];
            narrationStageRef.current = stage;
            const startedAt = Date.now();
            narrationStartedAtRef.current = startedAt;
            setNarrationStartedAt(startedAt);
            setNarrationStage(stage);
            return;
        }

        if (narrationStageRef.current === 'stopped') {
            pendingStagesRef.current = [];
            narrationStageRef.current = stage;
            const startedAt = Date.now();
            narrationStartedAtRef.current = startedAt;
            setNarrationStartedAt(startedAt);
            setNarrationStage(stage);
            return;
        }

        if (stage === narrationStageRef.current) {
            if (narrationStartedAtRef.current === null) {
                const startedAt = Date.now();
                narrationStartedAtRef.current = startedAt;
                setNarrationStartedAt(startedAt);
            }
        } else if (!pendingStagesRef.current.includes(stage)) {
            pendingStagesRef.current.push(stage);
        }
    }, [stage]);

    useEffect(() => {
        if (compact || narrationStage === 'stopped' || narrationStage === 'launch' || narrationStartedAt === null) return;
        const duration = getTextDisplayDuration(stageNarration[narrationStage]);
        const remaining = Math.max(0, duration - (Date.now() - narrationStartedAt));
        const timer = window.setTimeout(() => {
            const nextStage = pendingStagesRef.current.shift();
            if (nextStage) {
                narrationStageRef.current = nextStage;
                const startedAt = Date.now();
                narrationStartedAtRef.current = startedAt;
                setNarrationStartedAt(startedAt);
                setNarrationStage(nextStage);
            }
        }, remaining);
        return () => window.clearTimeout(timer);
    }, [compact, narrationStage, narrationStartedAt, stage]);

    const waiting = !compact && stage !== 'launch' && stage !== 'stopped';
    const currentMessage = messages[messageIndex] ?? message ?? ROCKET_STAGE_LABELS[stage];
    const messageDuration = getTextDisplayDuration(currentMessage);
    const narration = stageNarration[narrationStage];
    const narrationDuration = getTextDisplayDuration(narration);
    const handleRendererChange = useCallback((available: boolean) => {
        setRendererAvailable(available);
    }, []);

    useEffect(() => {
        if (!waiting || messages.length < 2) return;
        const timer = window.setTimeout(() => {
            setMessageIndex(index => (index + 1) % messages.length);
        }, messageDuration);
        return () => window.clearTimeout(timer);
    }, [messageDuration, messages.length, messageIndex, waiting]);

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

    const showJourney = !compact && stage !== 'stopped' && narrationStage !== 'stopped';
    const scene = (
        <div
            className={`rocket-scene${compact ? ' rocket-scene-compact' : ''}${fullscreen ? ' rocket-scene-fullscreen' : ''}${showJourney ? ' rocket-scene-journey' : ''}`}
            data-rocket-stage={stage}
            data-loading-phase={loadingPhase}
            data-event-animation={rendererAvailable ? '3d' : '2d'}
            data-transition-order="build position ignite launch"
            data-reduced-motion={String(reducedMotion)}
            data-journey-scene={showJourney ? narrationStage : undefined}
        >
            {showJourney
                ? <>
                    <EventCreationJourney3D
                        stage={narrationStage}
                        reducedMotion={reducedMotion}
                        onRendererChange={handleRendererChange}
                    />
                    <EventCreationJourney stage={narrationStage} reducedMotion={reducedMotion} />
                </>
                : <CompactRocket />}
            {showJourney && (
                <p
                    className="journey-narration"
                    data-narration-duration={narrationDuration}
                    data-narration-started-at={narrationStartedAt ?? undefined}
                >
                    {narration}
                </p>
            )}
            <p
                className="rocket-scene-message journey-status"
                data-message-duration={messageDuration}
                role="status"
                aria-live="polite"
                aria-atomic="true"
            >
                {currentMessage}
            </p>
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

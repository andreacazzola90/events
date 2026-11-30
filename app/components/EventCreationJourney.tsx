'use client';

import type { AnimationEvent } from 'react';
import type { RocketStage } from '../../lib/event-autopilot';

export interface EventCreationJourneyProps {
    stage: RocketStage;
    onLaunchEnd?: () => void;
}

const launchAnimationEnd = (event: AnimationEvent<SVGGElement>, onLaunchEnd?: () => void) => {
    if (event.animationName === 'rocket-liftoff') onLaunchEnd?.();
};

function Rocket({ stage, onLaunchEnd }: EventCreationJourneyProps) {
    const position = stage === 'build' ? 'translate(470 356) scale(.8)'
        : stage === 'position' ? 'translate(472 350) scale(.9)'
            : stage === 'launch' ? 'translate(472 350) scale(.9)' : 'translate(472 350) scale(.9)';

    return (
        <g transform={position}>
            <g
                className={`journey-rocket journey-rocket-${stage}`}
                onAnimationEnd={event => launchAnimationEnd(event, onLaunchEnd)}
            >
                <path className="journey-rocket-body" d="M0 -112 C-22 -91 -25 -49 -22 5 L22 5 C25 -49 22 -91 0 -112Z" />
                <path className="journey-rocket-nose" d="M0 -112 C-10 -102 -17 -91 -21 -78 Q0 -88 21 -78 C17 -91 10 -102 0 -112Z" />
                <path className="journey-rocket-fin" d="M-21 -23 -43 10 -20 1Z M21 -23 43 10 20 1Z" />
                <path className="journey-rocket-window" d="M0 -68a12 12 0 1 0 0 24a12 12 0 1 0 0-24Z" />
                <path className="journey-motor" d="M-13 5 Q0 20 13 5 L10 27 Q0 34 -10 27Z" />
                <path className="journey-exhaust" d="M-8 29 Q-6 62 0 72 Q6 60 8 29Z" />
            </g>
        </g>
    );
}

function YoungMaker() {
    return (
        <g className="journey-maker" aria-hidden="true">
            <path d="M302 401 Q323 383 344 402 L355 462 H291Z" />
            <path d="M307 396 Q309 377 327 375 Q348 377 350 400 L340 407 333 394 314 407Z" />
            <circle cx="328" cy="391" r="2" />
            <path d="M343 410 390 381 M343 414 391 388" />
            <path className="journey-wrench" d="m385 384 17-11m-20 1 5 5m10-11 5 5" />
            <path className="journey-maker-leg" d="m308 455-5 30m34-30 6 30" />
        </g>
    );
}

function GarageScene() {
    return (
        <g className="journey-environment journey-environment-build">
            <path className="journey-backdrop" d="M0 0h960v410H0z" />
            <path className="journey-garage-door" d="M44 76h214v328H44z" />
            <path className="journey-wall-line" d="M44 142h214M44 210h214M44 278h214M44 346h214" />
            <path className="journey-shelf" d="M650 203h242v16H650zM674 217v151m193-151v151" />
            <path className="journey-box" d="M702 155h72v47h-72zM793 167h63v35h-63z" />
            <path className="journey-bench" d="M256 416h465v20H256zM283 436h16v56h-16zm399 0h16v56h-16z" />
            <path className="journey-tool" d="M565 385v29m-8-29h16m-8 0v-12" />
            <YoungMaker />
            <g className="journey-part-float">
                <path d="m420 332 20-30 20 30z" />
                <circle cx="460" cy="324" r="10" />
                <path d="m454 317 14 14m0-14-14 14" />
            </g>
            <path className="journey-ground" d="M0 492h960" />
        </g>
    );
}

function FactoryScene() {
    return (
        <g className="journey-environment journey-environment-position">
            <path className="journey-backdrop" d="M0 0h960v415H0z" />
            <path className="journey-factory-wall" d="M0 0h960v160L760 95 570 160 365 86 180 158 0 92Z" />
            <path className="journey-window" d="M78 44h150v91H78zm196 0h150v91H274zm196 0h150v91H470z" />
            <path className="journey-machine" d="M78 283h134v131H78zm674-82h138v213H752z" />
            <path className="journey-machine-detail" d="M98 304h92v14H98zm0 28h61v10H98zm675-84h96v16h-96zm0 32h53v11h-53z" />
            <path className="journey-pipe" d="M175 282v-46q0-24 24-24h172v49m350 28v-66q0-28 28-28h91" />
            <YoungMaker />
            <g className="journey-motor-tools">
                <path d="M528 292h62v47h-62z" />
                <path d="M538 300h42v8h-42zm0 15h28v8h-28z" />
                <path className="journey-spark" d="m609 294 7 12 14-8-6 16 15 3-16 7 8 14-15-9-8 15 1-18-17 1 15-9-9-12 16 5z" />
            </g>
            <path className="journey-ground" d="M0 492h960" />
        </g>
    );
}

function IslandScene() {
    return (
        <g className="journey-environment journey-environment-ignite">
            <path className="journey-backdrop" d="M0 0h960v405H0z" />
            <circle className="journey-sun" cx="762" cy="100" r="48" />
            <path className="journey-cloud" d="M105 142q9-22 33-14 13-27 39-12 21-4 25 19 26 3 19 26H104q-12-10 1-19Z" />
            <path className="journey-ocean" d="M0 294q104-22 206 0t205 0 205 0 206 0 138 0v211H0Z" />
            <path className="journey-island" d="M226 374q120-115 251-47 105-65 246 47l74 118H158Z" />
            <path className="journey-palm" d="M170 395q10-87 5-146m4 10q-37-35-66-27 30 1 56 41-13-41-1-64 8 25 14 58 13-36 45-46-29 22-38 58 28-21 56-13-30 5-58 34" />
            <path className="journey-pad" d="M374 394h214v28H374zM394 422v26m174-26v26" />
            <path className="journey-clamp" d="M444 330v56h-17m113-56v56h17" />
            <YoungMaker />
            <path className="journey-ground" d="M0 492h960" />
        </g>
    );
}

function LaunchScene() {
    return (
        <g className="journey-environment journey-environment-launch">
            <path className="journey-backdrop" d="M0 0h960v405H0z" />
            <circle className="journey-sun" cx="762" cy="100" r="48" />
            <path className="journey-cloud" d="M105 142q9-22 33-14 13-27 39-12 21-4 25 19 26 3 19 26H104q-12-10 1-19Z" />
            <path className="journey-ocean" d="M0 294q104-22 206 0t205 0 205 0 206 0 138 0v211H0Z" />
            <path className="journey-island" d="M226 374q120-115 251-47 105-65 246 47l74 118H158Z" />
            <path className="journey-palm" d="M170 395q10-87 5-146m4 10q-37-35-66-27 30 1 56 41-13-41-1-64 8 25 14 58 13-36 45-46-29 22-38 58 28-21 56-13-30 5-58 34" />
            <path className="journey-pad" d="M374 394h214v28H374zM394 422v26m174-26v26" />
            <YoungMaker />
            <path className="journey-ground" d="M0 492h960" />
        </g>
    );
}

export default function EventCreationJourney({ stage, onLaunchEnd }: EventCreationJourneyProps) {
    return (
        <svg
            className="journey-illustration"
            viewBox="0 0 960 520"
            preserveAspectRatio="xMidYMid slice"
            aria-hidden="true"
            focusable="false"
        >
            <defs>
                <linearGradient id="journey-sky" x2="0" y2="1">
                    <stop offset="0" stopColor="#f4d6aa" />
                    <stop offset="1" stopColor="#d89777" />
                </linearGradient>
                <linearGradient id="journey-factory" x2="0" y2="1">
                    <stop offset="0" stopColor="#a8d1c5" />
                    <stop offset="1" stopColor="#759f9b" />
                </linearGradient>
                <linearGradient id="journey-island-sky" x2="0" y2="1">
                    <stop offset="0" stopColor="#a3d8d0" />
                    <stop offset="1" stopColor="#e9c79e" />
                </linearGradient>
                <filter id="journey-paper" x="-10%" y="-10%" width="120%" height="120%">
                    <feTurbulence baseFrequency=".7" numOctaves="2" seed="12" type="fractalNoise" />
                    <feColorMatrix values="0 0 0 0 0.45 0 0 0 0 0.36 0 0 0 0 0.25 0 0 0 .11 0" />
                    <feBlend in="SourceGraphic" mode="soft-light" />
                </filter>
            </defs>
            <g filter="url(#journey-paper)">
                {stage === 'build' && <GarageScene />}
                {stage === 'position' && <FactoryScene />}
                {(stage === 'ignite' || stage === 'stopped') && <IslandScene />}
                {stage === 'launch' && <LaunchScene />}
            </g>
            <Rocket stage={stage} onLaunchEnd={onLaunchEnd} />
        </svg>
    );
}

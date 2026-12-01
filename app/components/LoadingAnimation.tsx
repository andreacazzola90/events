'use client';

import { Loader2 } from 'lucide-react';
import type { ReactNode } from 'react';
import type { RocketStage } from '../../lib/event-autopilot';
import RocketLaunchAnimation from './RocketLaunchAnimation';

type LoadingPhase = 'generic' | 'scan-image' | 'scan-pdf' | 'scan-link' | 'shared-image' | 'saving' | 'received';

const SCAN_MESSAGES: Record<Exclude<LoadingPhase, 'generic' | 'saving' | 'received'>, (message: string) => string[]> = {
    'scan-image': message => [
        message,
        'Sto estraendo testo e dettagli dall’immagine; poi controllerò i dati dell’evento.',
        'L’analisi dell’immagine è ancora in corso; al termine controllerò i dati estratti.',
    ],
    'scan-pdf': message => [
        message,
        'Sto leggendo il testo del PDF; poi controllerò i dati degli eventi.',
        'La lettura del PDF è ancora in corso; al termine controllerò i dati estratti.',
    ],
    'scan-link': message => [
        message,
        'Sto leggendo la pagina per individuare gli eventi; poi controllerò i dati trovati.',
        'La lettura della pagina è ancora in corso; al termine controllerò i dati estratti.',
    ],
    'shared-image': message => [
        message,
        'Sto analizzando l’immagine condivisa; poi controllerò i dati dell’evento.',
        'L’analisi dell’immagine condivisa è ancora in corso; al termine controllerò i dati estratti.',
    ],
};

interface LoadingAnimationProps {
    message?: string;
    phase?: LoadingPhase;
    compact?: boolean;
    className?: string;
    actions?: ReactNode;
    stage?: RocketStage;
    messageSequence?: string[];
}

export default function LoadingAnimation({
    message = 'Elaborazione in corso',
    phase = 'generic',
    compact = false,
    className = '',
    actions,
    stage,
    messageSequence,
}: LoadingAnimationProps) {
    if (phase in SCAN_MESSAGES || stage) {
        const scanPhase = phase in SCAN_MESSAGES ? phase as keyof typeof SCAN_MESSAGES : undefined;
        return (
            <RocketLaunchAnimation
                stage={stage ?? 'build'}
                message={stage && phase === 'generic' ? undefined : message}
                messageSequence={messageSequence ?? (scanPhase ? SCAN_MESSAGES[scanPhase](message) : undefined)}
                fullscreen
                loadingPhase={phase === 'generic' ? undefined : phase}
                actions={actions}
            />
        );
    }
    return (
        <div
            className={`request-status${compact ? ' request-status-compact' : ''}${className ? ` ${className}` : ''}`}
            role="status"
            aria-live="polite"
            aria-atomic="true"
            data-loading-phase={phase}
        >
            <Loader2 className="request-status-icon" aria-hidden="true" />
            <p className="request-status-message">{message}</p>
        </div>
    );
}

import { Check, CircleAlert, Sparkles } from 'lucide-react';

export type CreationPhase =
    | 'choose'
    | 'sending'
    | 'queued'
    | 'processing'
    | 'preparing'
    | 'review'
    | 'publishing'
    | 'done'
    | 'failed-source'
    | 'failed'
    | 'needs-review';

const phases: Record<CreationPhase, { step: number; title: string; description: string }> = {
    choose: { step: 0, title: 'Tutto parte da una fonte', description: 'Scegli una locandina, un PDF o il link dell’evento.' },
    sending: { step: 0, title: 'Stiamo ricevendo la fonte', description: 'Attendi la conferma prima di lasciare la pagina.' },
    queued: { step: 1, title: 'Fonte ricevuta', description: 'L’evento è in coda per essere elaborato. Puoi lasciare questa pagina.' },
    processing: { step: 1, title: 'Stiamo leggendo la fonte', description: 'Cerchiamo i dettagli dell’evento. Puoi lasciare questa pagina.' },
    preparing: { step: 1, title: 'Prepariamo il tuo evento', description: 'Stiamo analizzando la fonte e controllando i dettagli. Rimani su questa pagina.' },
    review: { step: 1, title: 'Un ultimo sguardo', description: 'Controlla i dettagli e pubblica quando sei pronto.' },
    publishing: { step: 1, title: 'Pubblicazione in corso', description: 'Stiamo salvando l’evento. Rimani su questa pagina.' },
    done: { step: 2, title: 'Evento pubblicato', description: 'La pubblicazione è stata confermata.' },
    'failed-source': { step: 0, title: 'Invio non riuscito', description: 'Controlla il messaggio qui sotto e riprova.' },
    failed: { step: 1, title: 'Qualcosa si è fermato', description: 'Controlla il messaggio qui sotto e riprova.' },
    'needs-review': { step: 1, title: 'Serve la tua attenzione', description: 'La creazione automatica si è fermata. Prova con un’altra fonte.' },
};

const steps = ['La fonte', 'Preparazione', 'Pubblicazione'];

export default function CreationProgress({ phase, unavailable = false, compact = false }: {
    phase: CreationPhase;
    unavailable?: boolean;
    compact?: boolean;
}) {
    const current = phases[phase];
    const isAttention = phase === 'failed' || phase === 'failed-source' || phase === 'needs-review';

    return (
        <section className={`creation-progress${compact ? ' creation-progress-compact' : ''}`} data-testid="creation-progress" data-creation-phase={phase} aria-label="Percorso di creazione">
            <div className="creation-progress-heading">
                <div>
                    <p className="creation-progress-eyebrow"><Sparkles size={14} aria-hidden="true" /> Il viaggio del tuo evento</p>
                    <h2>{current.title}</h2>
                    <p className="creation-progress-description" role="status" aria-live="polite">
                        {unavailable && (phase === 'queued' || phase === 'processing')
                            ? 'Aggiornamento temporaneamente non disponibile. Riproviamo tra poco.'
                            : current.description}
                    </p>
                </div>
                <span className="creation-progress-counter" aria-hidden="true">0{current.step + 1}<span> / 03</span></span>
            </div>
            <ol className="creation-progress-steps" aria-label="Fasi della creazione">
                {steps.map((label, index) => {
                    const complete = index < current.step || (phase === 'done' && index === current.step);
                    const active = index === current.step;
                    return (
                        <li key={label} className={`creation-progress-step${complete ? ' is-complete' : ''}${active ? ' is-current' : ''}${active && isAttention ? ' needs-attention' : ''}`} aria-current={active ? 'step' : undefined}>
                            <span className="creation-progress-node" aria-hidden="true">
                                {complete ? <Check size={16} /> : active && isAttention ? <CircleAlert size={16} /> : `0${index + 1}`}
                            </span>
                            <span className="creation-progress-label">{label}<span className="sr-only">{complete ? ', completata' : active ? ', fase attuale' : ', da completare'}</span></span>
                        </li>
                    );
                })}
            </ol>
        </section>
    );
}

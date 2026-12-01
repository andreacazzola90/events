---
title: 'Sequenza narrativa pittorica per la creazione evento'
type: 'feature'
created: '2026-11-30'
status: 'in-review'
baseline_commit: '24f8b7bff092441bce10d0046aa78b0906ffb95a'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** L’animazione alterna ambientazioni slegate, usa una resa 3D semplice e cambia le scritte troppo in fretta. I link nell’overlay includono anche azioni diverse dal ritorno alla home.

**Approach:** Sostituire il carosello con un racconto illustrato 2D originale e continuo, legato alle fasi reali: un bambino costruisce un razzo giocattolo in garage, gli viene montato un motore fantascientifico in fabbrica, viene portato su un’isola e agganciato alla rampa, poi decolla solo a pubblicazione confermata. Usare un’illustrazione pittorica e atmosferica, con palette morbida e forme organiche, senza replicare la grafica specifica del film *Flow*.

## Boundaries & Constraints

**Always:** Mantenere invariati stati, risultati, errori e decisioni di pubblicazione; collegare le scene alle fasi reali (`build`, `position`, `ignite`, `launch`); mantenere la scena 2D, il testo di stato accessibile, il layout responsive e il supporto a `prefers-reduced-motion`. Mostrare nell’overlay un solo link, “Torna alla home page”; conservare eventuali azioni di revisione/modifica come pulsanti, senza perdere la navigazione esistente.

**Ask First:** Ritardare il completamento backend, cambiare il flusso di pubblicazione o rimuovere azioni esistenti.

**Never:** Alternare scene casuali o scollegate, usare WebGL/una scena 3D semplice, anticipare un esito positivo non confermato, aggiungere dipendenze o asset remoti, imitare personaggi o immagini riconoscibili del film.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Preparazione | `build`, `position`, `ignite` | Garage, fabbrica, isola/rampa, in quest’ordine e sincronizzati alla fase reale | Stati di errore e stop esistenti restano invariati |
| Pubblicazione | `launch` dopo conferma | Il razzo decolla; mai prima della conferma | Nessun falso completamento |
| Testi lunghi | Messaggio o narrazione lunghi | Ogni testo resta visibile almeno 7 secondi e più a lungo in proporzione alla lunghezza | Nessuna sovrapposizione o cambio che impedisca la lettura |
| Movimento ridotto | `prefers-reduced-motion: reduce` | Illustrazione statica, scene e testi ancora coerenti con lo stato | Nessun movimento obbligatorio |
| Azioni overlay | Animazione fullscreen | Un solo link con destinazione `/`; eventuali azioni restano pulsanti funzionanti | Nessun link di modifica duplicato |

</frozen-after-approval>

## Decisione approvata

Le didascalie narrative si susseguono nell’ordine delle fasi e ciascuna resta visibile per l’intera durata calcolata, anche se la fase operativa è già avanzata. Il completamento backend non viene ritardato; dopo la pubblicazione, l’overlay può restare visibile finché la didascalia del decollo non è stata mostrata per il tempo necessario.

## Code Map

- `app/components/EventCreationJourney.tsx` -- ambientazioni e personaggi attuali in Three.js; sostituire la sequenza casuale con scene 2D originali.
- `app/components/RocketLaunchAnimation.tsx` -- collega le scene agli stati, gestisce i testi, l’overlay e il fallback.
- `app/crea/page.tsx` -- crea il link home e le azioni di revisione/modifica nell’overlay.
- `app/globals.css` -- stile, transizioni, leggibilità responsive e movimento ridotto.
- `cypress/e2e/create-event-via-link.cy.ts` -- verifica sequenza, tempi, overlay e fallback/accessibilità.
- `cypress/e2e/create-event-via-image.cy.ts` -- verifica stati e comportamento dell’autopilota.

## Tasks & Acceptance

**Execution:**
- [x] `app/components/EventCreationJourney.tsx` -- creare le scene 2D dipinte garage/fabbrica/isola/decollo, mantenendo il razzo come soggetto continuo e senza ambientazioni extra.
- [x] `app/components/RocketLaunchAnimation.tsx` -- associare ogni scena alla fase reale, rallentare i cambi testo con durata minima di 7 secondi aumentata in base alla lunghezza, accodare le didascalie senza ritardare il backend e mantenere il decollo dopo conferma.
- [x] `app/globals.css` -- dare alla scena una resa pittorica originale e transizioni leggibili; mantenere responsività e rendere statici i movimenti con preferenza ridotta.
- [x] `app/crea/page.tsx` -- lasciare nell’overlay un solo link alla home e mantenere le azioni esistenti come pulsanti funzionanti.
- [x] `cypress/e2e/create-event-via-link.cy.ts`, `cypress/e2e/create-event-via-image.cy.ts` -- sostituire le asserzioni sulle sei scene 3D e verificare ordine, tempi dei testi, link, stati reali e movimento ridotto.

**Acceptance Criteria:**
- Given l’autopilota attraversa le fasi reali, when l’animazione è visibile, then presenta garage, fabbrica, isola con rampa e decollo nello stesso ordine, senza scene casuali né canvas 3D.
- Given una fase non è ancora completata, when la scena è mostrata, then illustrazione e testo non dichiarano un risultato futuro; il decollo segue solo `launch` confermato.
- Given una scritta è mostrata, when viene sostituita, then è rimasta leggibile per almeno 7 secondi, con più tempo per i testi lunghi.
- Given la pubblicazione è confermata, when la didascalia del decollo è ancora in lettura, then l’overlay resta visibile senza ritardare il completamento del backend.
- Given l’overlay è visibile, when vengono cercati link e azioni, then il solo link punta alla home e le altre azioni esistenti sono pulsanti ancora funzionanti.
- Given è attivo il movimento ridotto o una viewport mobile, when la storia viene mostrata, then non ci sono animazioni non necessarie né overflow e scene/testi restano leggibili.

## Verification

**Commands:**
- `npx cypress run --spec cypress/e2e/create-event-via-link.cy.ts` -- sequenza e regressioni dell’overlay passano.
- `npx cypress run --spec cypress/e2e/create-event-via-image.cy.ts` -- stati reali, autopilota e accessibilità passano.
- `npx eslint app/components/EventCreationJourney.tsx app/components/RocketLaunchAnimation.tsx app/crea/page.tsx cypress/e2e/create-event-via-link.cy.ts cypress/e2e/create-event-via-image.cy.ts` -- nessun errore sui file modificati.
- `npx tsc --noEmit` -- nessun errore TypeScript.

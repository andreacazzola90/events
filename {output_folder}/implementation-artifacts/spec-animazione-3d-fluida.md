---
title: 'Animazione 3D fluida del viaggio di creazione evento'
type: 'feature'
created: '2026-12-01'
status: 'in-review'
baseline_commit: '9f41253488a9c4634eebf67bac4d9e0f8c6dbbca'
context: []
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** La sequenza attuale è un’illustrazione 2D; l’utente chiede un’animazione tridimensionale fluida che renda il viaggio del razzo più coinvolgente senza perdere la continuità narrativa.

**Approach:** Realizzare una scena 3D originale e continua: un bambino costruisce il razzo giocattolo in garage, il razzo passa in fabbrica dove riceve il motore fantascientifico, viene trasportato sull’isola e agganciato alla rampa, poi decolla dopo la conferma della pubblicazione. Un movimento di camera e trasformazioni morbide collegano gli ambienti, mantenendo lo stesso razzo come soggetto; forme organiche, luci morbide e palette pittorica evocano un’atmosfera fiabesca senza imitare opere esistenti.

## Boundaries & Constraints

**Always:** Usare Three.js già presente nel progetto, senza nuove dipendenze o asset remoti. Sincronizzare garage, fabbrica, isola/rampa e decollo alle fasi reali `build`, `position`, `ignite`, `launch`; non anticipare il decollo. Ogni didascalia narrativa resta visibile almeno 7 secondi o più in proporzione al testo, in ordine, senza ritardare il completamento backend. Il menu e il link “Torna alla home page” restano accessibili; le azioni di revisione/modifica restano pulsanti. Conservare stato accessibile, responsività, movimento ridotto e fallback 2D quando WebGL non è disponibile. Liberare renderer, geometrie, materiali, observer e frame al termine.

**Ask First:** Cambiare API, regole o tempi di pubblicazione, navigazione, controlli dell’overlay; aggiungere audio o servizi/asset esterni.

**Never:** Scene casuali o stacchi che interrompono il viaggio, progressi inventati, esito positivo non confermato, schermata vuota senza WebGL, replica di personaggi o immagini riconoscibili del film *Flow*.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|----------------------------|----------------|
| Preparazione | `build`, poi `position`, `ignite` | Camera e razzo attraversano garage, fabbrica e isola nell’ordine previsto | Le didascalie restano leggibili anche se lo stato operativo avanza rapidamente |
| Pubblicazione | `launch` dopo conferma server | Il razzo si stacca dalla rampa e sale; le azioni di completamento sono disponibili senza attendere la narrazione | Mai mostrare il decollo prima della conferma |
| Movimento ridotto | `prefers-reduced-motion: reduce` | Scena 3D statica, fasi e didascalie coerenti | Nessun movimento continuo obbligatorio |
| WebGL non disponibile o perso | Renderer non creabile o contesto perso | Fallback 2D narrativo visibile con stato accessibile | Nessuna eccezione non gestita o overlay bloccato |
| Uscita / resize | Navigazione, smontaggio, orientamento o dimensione viewport cambia | Overlay aggiornato sotto il menu; risorse e frame rilasciati all’uscita | Nessun canvas o listener residuo |

</frozen-after-approval>

## Code Map

- `app/components/EventCreationJourney.tsx` -- illustrazione SVG attuale da conservare come fallback 2D accessibile.
- `app/components/EventCreationJourney3D.tsx` -- nuovo canvas Three.js con ambienti, soggetto e traiettoria di camera.
- `app/components/RocketLaunchAnimation.tsx` -- owner di fase, coda delle didascalie, overlay, reduced motion e cleanup.
- `app/components/LoadingAnimation.tsx` -- mantiene la stessa scena durante la scansione e il passaggio all’autopilota.
- `app/crea/page.tsx` -- fasi reali, conferma di pubblicazione e azioni dell’overlay; non ritardare il completamento.
- `app/globals.css` -- dimensioni responsive, canvas, fallback, testi e movimento ridotto.
- `cypress/e2e/create-event-via-link.cy.ts` -- ordine, durata minima, conferma del decollo, link e fallback.
- `cypress/e2e/create-event-via-image.cy.ts` -- regressioni dei flussi di scansione, autopilota e controlli dell’overlay.

## Tasks & Acceptance

**Execution:**
- [x] `app/components/EventCreationJourney3D.tsx` -- modellare con geometrie e materiali originali garage, bambino, razzo, fabbrica, motore, isola e rampa; animare una traiettoria di camera continua.
- [x] `app/components/EventCreationJourney.tsx` -- conservare il rendering SVG come fallback quando WebGL non è disponibile o il contesto viene perso.
- [x] `app/components/RocketLaunchAnimation.tsx` -- collegare rendering, transizioni fluide e coda narrativa alle fasi reali; attivare fallback e cleanup WebGL senza ritardi backend.
- [x] `app/components/LoadingAnimation.tsx`, `app/crea/page.tsx`, `app/globals.css` -- preservare il montaggio continuo tra scansione e autopilota, l’overlay sotto il menu, il layout e la modalità movimento ridotto.
- [x] `cypress/e2e/create-event-via-link.cy.ts`, `cypress/e2e/create-event-via-image.cy.ts` -- verificare ordine, permanenza misurata delle didascalie, decollo confermato, disponibilità immediata delle azioni e fallback.

**Acceptance Criteria:**
- Given l’autopilota attraversa le fasi reali, when la scena è attiva, then mostra in 3D lo stesso razzo in garage, fabbrica e isola, collegando gli ambienti con movimento fluido e senza tagli casuali.
- Given la pubblicazione non è confermata, when la scena mostra l’isola, then il razzo resta agganciato alla rampa e non decolla.
- Given una fase narrativa è visibile, when arriva quella successiva, then la didascalia precedente è rimasta visibile per almeno la durata calcolata.
- Given la pubblicazione è confermata ma la didascalia continua, when l’utente vede l’overlay, then il completamento backend e le azioni disponibili non sono bloccati.
- Given reduced motion o WebGL non disponibile, when la storia viene mostrata, then resta una rappresentazione leggibile, coerente e senza movimento obbligatorio.
- Given l’overlay è attivo, when si verificano link e azioni, then l’unico link è quello alla home e le altre azioni sono pulsanti funzionanti.

## Verification

**Commands:**
- `npx eslint app/components/EventCreationJourney.tsx app/components/RocketLaunchAnimation.tsx app/components/LoadingAnimation.tsx app/crea/page.tsx cypress/e2e/create-event-via-link.cy.ts cypress/e2e/create-event-via-image.cy.ts` -- nessun errore sui file modificati.
- `npx tsc --noEmit` -- nessun errore TypeScript.
- `npx cypress run --spec cypress/e2e/create-event-via-link.cy.ts` -- ordine, tempi, overlay e conferma del lancio verificati.
- `npx cypress run --spec cypress/e2e/create-event-via-image.cy.ts` -- flussi e controlli di pubblicazione non regressi.

**Manual checks:**
- Browser desktop e mobile: verificare la traiettoria continua fra i tre ambienti, il razzo sempre riconoscibile e l’assenza di scatti o clipping.
- Movimento ridotto e WebGL disabilitato/perduto: verificare scena statica o fallback, testi accessibili e overlay funzionante.

**Execution results:** ESLint e TypeScript passano; Cypress link 31/31; Cypress responsive/reduced-motion su Chrome con renderer 3D 3/3. La suite image completa è 43/45: restano due failure non correlate nei flussi cover esistenti, `selects a web cover explicitly and publishes multiple events independently` (assertion `data-image-crop-status="web"`, riga 697) e `keeps a confirmed manual crop when web results arrive late` (assertion sul pulsante `Ritaglia originale`, riga 726).

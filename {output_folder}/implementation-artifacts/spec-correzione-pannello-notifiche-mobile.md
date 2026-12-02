---
title: 'Centro notifiche mobile e link agli eventi da revisionare'
type: 'bugfix'
created: '2026-12-02'
status: 'done'
baseline_commit: '1a3819b3d3f9f76969c8769d36ad560a074d6cd2'
context:
  - '{project-root}/CONTEXT.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Su schermi mobili bassi, il centro notifiche può risultare tagliato in basso. Inoltre, una notifica che richiede revisione può aprire `/crea` invece dell’evento da correggere, perché gli elementi non ancora creati non hanno una pagina evento.

**Approach:** Adattare l’altezza del pannello alla viewport dinamica e consentire lo scorrimento del suo elenco. Per gli elementi validi da revisionare, creare bozze non pubblicate di proprietà dell’utente e collegare la notifica alla relativa pagina di modifica; se non esiste una destinazione evento, non mostrare un link ingannevole a `/crea`.

## Boundaries & Constraints

**Always:** Conservare larghezza, colori, contenuti, azioni e accessibilità del centro notifiche. Su mobile, intestazione e controlli restano visibili e l’elenco è scorrevole. Le bozze sono associate all’utente proprietario, accessibili per la modifica da quell’utente e non diventano pubbliche.

**Ask First:** Nessuna decisione ulteriore richiesta; l’utente ha confermato entrambe le correzioni e la creazione di bozze per gli elementi da revisionare.

**Never:** Non pubblicare automaticamente gli elementi in revisione, creare bozze per eventi riconosciuti come duplicati, esporre bozze in elenchi pubblici o attivare consegne calendario per bozze. Non modificare altri pannelli o la logica di lettura delle notifiche.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Schermo mobile basso | Centro aperto con molte notifiche e viewport di 320 × 568 px | Il pannello resta nel viewport; l’elenco permette di raggiungere i contenuti in fondo | Nessun contenuto o controllo viene tagliato |
| Evento da revisionare | Job autenticato con un candidato valido ma non pubblicabile e non duplicato | Creare una bozza privata dell’utente; “Apri” punta alla pagina di modifica della bozza | Se nessuna bozza/evento può essere creato, non mostrare il link |
| Esito già pubblicato o duplicato | Job con un evento pubblicato oppure candidato riconosciuto come duplicato | Conservare il collegamento al primo evento pubblicato, quando presente; non creare copie per i duplicati | Non sostituire un URL evento valido con `/crea` |
| Desktop | Centro aperto su viewport ampia | Dimensioni e comportamento esistenti restano invariati | N/A |

</frozen-after-approval>

## Code Map

- `app/components/NotificationCenter.tsx` -- struttura e vincoli di dimensione/scorrimento del pannello.
- `lib/event-creation-worker.ts` -- risultati dei job, creazione di eventi e notifiche per esiti terminali.
- `lib/notification-policy.ts` -- contenuto e destinazione delle notifiche di creazione.
- `lib/event-review-drafts.ts` -- persistenza dei candidati da revisionare come bozze di proprietà dell’utente.
- `app/events/[slug]/edit/page.tsx` -- pagina esistente per modificare una bozza di proprietà dell’utente.
- `cypress/e2e/header-mobile.cy.ts`, `lib/notification-policy.test.mjs`, `lib/event-review-drafts.test.mjs`, `lib/event-creation-jobs.test.mjs` -- verifiche di viewport, destinazione link, proprietà/stato delle bozze e integrazione worker.

## Tasks & Acceptance

**Execution:**
- [x] `app/components/NotificationCenter.tsx` -- vincolare l’altezza del pannello alla viewport dinamica disponibile sotto l’header e rendere flessibile l’area scorrevole -- evitare il taglio su browser mobili con barre dinamiche e rispettare le safe area.
- [x] `lib/event-creation-worker.ts`, `lib/event-review-drafts.ts` -- salvare come non pubblicati e di proprietà dell’utente i candidati da revisionare che non sono duplicati -- fornire una destinazione evento modificabile senza pubblicare o attivare side effect.
- [x] `lib/notification-policy.ts` -- usare la pagina di modifica della bozza o il link dell’evento pubblicato e restituire nessuna destinazione quando non esiste un evento -- eliminare il fallback fuorviante a `/crea`.
- [x] `cypress/e2e/header-mobile.cy.ts`, `lib/notification-policy.test.mjs`, `lib/event-review-drafts.test.mjs`, `lib/event-creation-jobs.test.mjs` -- coprire viewport mobile bassa, accessibilità del link evento, fallback storico `/crea` e casi senza destinazione -- prevenire regressioni visive e di navigazione.

**Acceptance Criteria:**
- Given il centro notifiche aperto a 320 × 568 px con più contenuti dello spazio disponibile, when l’utente scorre l’elenco, then il pannello resta nel viewport e le notifiche finali sono raggiungibili.
- Given un job dell’utente con dati evento revisionabili ma non pubblicabili, when il job termina, then la notifica apre la modifica di una bozza privata e non pubblicata dell’utente.
- Given un job senza evento pubblicato né bozza creabile, when la notifica viene mostrata, then non compare un link ad `/crea` presentato come se fosse il link evento.
- Given una vecchia notifica di creazione che contiene ancora `/crea`, when il centro notifiche la mostra, then “Apri” non viene presentato come collegamento all’evento.
- Given un job con evento pubblicato, when la notifica viene aperta, then il link esistente all’evento continua a funzionare e i duplicati non generano nuove bozze.
- Given il centro notifiche aperto su desktop, when il pannello viene mostrato, then dimensioni e interazioni restano invariate.

## Spec Change Log

## Verification

**Commands:**
- `npx cypress run --spec cypress/e2e/header-mobile.cy.ts` -- expected: il test del pannello notifiche mobile supera limiti viewport, scorrimento e link; distinguere da eventuali fallimenti preesistenti non correlati.
- `node --test lib/notification-policy.test.mjs lib/event-review-drafts.test.mjs lib/event-creation-jobs.test.mjs` -- expected: policy link, bozze private e integrazione worker superate.
- `npx eslint app/components/NotificationCenter.tsx lib/event-creation-worker.ts lib/event-review-drafts.ts lib/notification-policy.ts cypress/e2e/header-mobile.cy.ts lib/event-review-drafts.test.mjs lib/notification-policy.test.mjs lib/event-creation-jobs.test.mjs` -- expected: nessun errore sui file modificati.
- `npx tsc --noEmit` -- expected: nessun errore di tipo.

## Suggested Review Order

**Destinazioni delle notifiche**

- Inizia dal completamento del job, dove l’evento pubblicato ha priorità sulla bozza.
  [`event-creation-worker.ts:59`](../../lib/event-creation-worker.ts#L59)
- Salva i candidati da revisionare solo dopo i controlli sui duplicati.
  [`event-creation-worker.ts:92`](../../lib/event-creation-worker.ts#L92)
- Mantieni gli esiti associati agli indici originali dei candidati.
  [`event-creation-worker.ts:82`](../../lib/event-creation-worker.ts#L82)

**Bozze private**

- Normalizza i candidati prima della persistenza e scarta i duplicati interni al job.
  [`event-review-drafts.ts:6`](../../lib/event-review-drafts.ts#L6)
- Crea bozze non pubblicate e associate al proprietario senza consegne calendario.
  [`event-review-drafts.ts:31`](../../lib/event-review-drafts.ts#L31)

**Pannello mobile e destinazioni**

- Vincola il pannello al viewport mantenendo l’elenco scorrevole e l’intestazione visibile.
  [`NotificationCenter.tsx:151`](../../app/components/NotificationCenter.tsx#L151)
- Nascondi i vecchi link `/crea` delle notifiche di creazione.
  [`NotificationCenter.tsx:18`](../../app/components/NotificationCenter.tsx#L18)
- Centralizza la scelta tra modifica bozza e pagina evento pubblicato.
  [`notification-policy.ts:27`](../../lib/notification-policy.ts#L27)

**Verifiche**

- Verifica il pannello e il link di modifica su viewport mobile basso.
  [`header-mobile.cy.ts:87`](../../cypress/e2e/header-mobile.cy.ts#L87)
- Copri duplicati, proprietà bozza e destinazioni delle notifiche.
  [`event-review-drafts.test.mjs:18`](../../lib/event-review-drafts.test.mjs#L18)
  [`notification-policy.test.mjs:39`](../../lib/notification-policy.test.mjs#L39)
- Verifica il worker con candidati pubblicati, duplicati e bozze.
  [`event-creation-jobs.test.mjs:260`](../../lib/event-creation-jobs.test.mjs#L260)

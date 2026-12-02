---
title: 'Link e azioni nelle notifiche di revisione'
type: 'bugfix'
created: '2026-12-02'
status: 'done'
baseline_commit: 'b40594e09193018eb7bb77385aa0a52d450a4d93'
context:
  - '{project-root}/CONTEXT.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Una notifica che richiede una revisione può non portare alla bozza pertinente; quando un job produce più esiti, il collegamento può aprire un evento pubblicato invece dell’evento da correggere. Le azioni per distinguere e gestire le notifiche lette/non lette devono essere immediatamente riconoscibili.

**Approach:** Collegare le notifiche di revisione alla bozza privata dell’utente interessato, creandola per candidati revisionabili non duplicati quando manca. Dare priorità alla bozza rispetto a eventuali eventi pubblicati nel collegamento della notifica e rendere evidenti lo stato di lettura e l’azione singola per segnare come letta.

## Boundaries & Constraints

**Always:** Le bozze restano private, non pubblicate e modificabili solo dal proprietario. Mantenere l’isolamento per utente, il salvataggio persistente di `readAt`, le azioni di lettura esistenti e la validazione dei link interni. Se non esiste un evento/bozza valido, non mostrare un link generico a `/crea`.

**Ask First:** Nessuna: per notifiche senza destinazione, creare una bozza privata quando il candidato è revisionabile e non duplicato; altrimenti lasciare il link assente.

**Never:** Non creare bozze duplicate, pubblicare automaticamente gli eventi, collegare una notifica di revisione a un evento pubblicato non pertinente o modificare notifiche di altri utenti.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Candidato revisionabile | Job personale, candidato non duplicato senza bozza | Salvare una bozza privata e collegare la notifica alla relativa pagina di modifica | Se il salvataggio fallisce, fallisce la transazione senza notifica parzialmente collegata |
| Esiti misti | Job con bozza da revisionare e uno o più eventi pubblicati | Il link della notifica apre la bozza da revisionare | Non scegliere un evento pubblicato non pertinente |
| Duplicato o destinazione assente | Candidato duplicato oppure nessun evento/bozza valido | Non creare una copia né mostrare `/crea`; mantenere le azioni di lettura | Nessun link fittizio |
| Notifica non letta | `readAt` nullo | Mostrare un’azione per segnarla come letta; dopo il successo aggiornare stato e contatore | Errore API visibile, stato non marcato come letto |

</frozen-after-approval>

## Code Map

- `lib/notification-policy.ts` -- scelta tra destinazione bozza e evento pubblicato.
- `lib/event-creation-worker.ts` -- persistenza dei risultati e costruzione delle notifiche del job.
- `lib/event-review-drafts.ts` -- creazione di bozze private non duplicate.
- `app/components/NotificationCenter.tsx` -- link, azioni singole e stato letto/non letto nel pannello.
- `app/api/notifications/[id]/route.ts` -- endpoint autenticato per segnare una notifica come letta.
- `lib/notification-policy.test.mjs`, `lib/event-creation-jobs.test.mjs`, `cypress/e2e/header-mobile.cy.ts` -- test di destinazione e interazione del pannello.

## Tasks & Acceptance

**Execution:**
- [x] `lib/notification-policy.ts`, `lib/event-creation-worker.ts` -- preferire la bozza da revisionare e garantire una destinazione modificabile per candidati validi non duplicati -- rendere la notifica direttamente azionabile.
- [x] `app/components/NotificationCenter.tsx` -- rendere chiara l’azione di apertura e quella di lettura singola, mantenendo visibile lo stato letto/non letto -- evitare che l’utente debba dedurre come gestire l’avviso.
- [x] `lib/notification-policy.test.mjs`, `lib/event-creation-jobs.test.mjs`, `cypress/e2e/header-mobile.cy.ts` -- coprire esiti misti, duplicati, lettura singola e destinazione assente -- prevenire regressioni.

**Acceptance Criteria:**
- Given un job con una bozza revisionabile e un evento pubblicato, when viene salvata la notifica di revisione, then il link apre la bozza privata corretta.
- Given un candidato revisionabile non duplicato senza bozza, when il job termina, then viene creata una bozza privata e la notifica la collega.
- Given un duplicato o nessuna destinazione valida, when la notifica viene mostrata, then non viene creata una copia e non compare un link a `/crea`.
- Given una notifica non letta, when l’utente seleziona l’azione di lettura, then `readAt`, lo stile e il contatore si aggiornano; in caso di errore viene mostrato un avviso.

## Spec Change Log

## Design Notes

Una notifica può contenere sia esiti pubblicati sia elementi in revisione: la destinazione di una bozza deve avere precedenza per non indirizzare l’utente all’evento sbagliato. La regola esistente contro la creazione di bozze duplicate resta invariata.

## Verification

**Commands:**
- `node --test lib/notification-policy.test.mjs lib/event-creation-jobs.test.mjs app/lib/notification-store.test.mjs` -- expected: policy link, risultati job e lettura persistente superati.
- `npx cypress run --spec cypress/e2e/header-mobile.cy.ts` -- expected: link e azione di lettura visibili e funzionanti nel pannello.
- `npx eslint app/components/NotificationCenter.tsx lib/notification-policy.ts lib/event-creation-worker.ts lib/notification-policy.test.mjs lib/event-creation-jobs.test.mjs cypress/e2e/header-mobile.cy.ts` -- expected: nessun errore sui file modificati.
- `npx tsc --noEmit` -- expected: nessun errore di tipo.

## Suggested Review Order

**Destinazione della revisione**

- Preferisce la bozza pertinente a un evento pubblicato in esiti misti.
  [`notification-policy.ts:27`](../../lib/notification-policy.ts#L27)

- Verifica il link alla bozza quando il job produce più esiti.
  [`event-creation-jobs.test.mjs:341`](../../lib/event-creation-jobs.test.mjs#L341)

**Azioni e stato di lettura**

- Rende riconoscibili apertura, lettura singola e stato già letto.
  [`NotificationCenter.tsx:189`](../../app/components/NotificationCenter.tsx#L189)

- Invalida le letture in corso prima di aggiornare tutte le notifiche.
  [`NotificationCenter.tsx:110`](../../app/components/NotificationCenter.tsx#L110)

**Verifiche**

- Copre link e lettura singola sia con link sia senza destinazione.
  [`header-mobile.cy.ts:126`](../../cypress/e2e/header-mobile.cy.ts#L126)

- Verifica la precedenza della bozza rispetto all’evento pubblicato.
  [`notification-policy.test.mjs:40`](../../lib/notification-policy.test.mjs#L40)

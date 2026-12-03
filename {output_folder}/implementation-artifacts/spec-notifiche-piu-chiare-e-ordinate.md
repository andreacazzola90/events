---
title: 'Notifiche più chiare e ordinate'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
baseline_commit: '714312437df5d7cade543abba40a811c2e0b3001'
context:
  - '{project-root}/CONTEXT.md'
  - '{project-root}/{output_folder}/implementation-artifacts/spec-notifiche-link-e-lettura.md'
  - '{project-root}/{output_folder}/implementation-artifacts/spec-pubblicazione-eventi-notifiche-revisione.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Il centro notifiche mostra testo ridondante e l'etichetta “Letta”, può presentare gli esiti locali separati dalle notifiche persistenti e mette in evidenza insufficiente i nuovi avvisi. Una richiesta di revisione senza una destinazione utile non permette all'utente di agire.

**Approach:** Rendere lo stato letto/non letto riconoscibile senza la scritta “Letta”, dare alle richieste di revisione un collegamento alla bozza privata corretta quando esiste una destinazione valida, ridurre la conferma di pubblicazione a una sola frase, ordinare tutti gli elementi dal più recente e schiarire lo sfondo delle notifiche nuove.

## Boundaries & Constraints

**Always:** Conservare lo stato persistente di lettura e l'azione per segnare come lette; ordinare insieme notifiche persistenti ed esiti locali in ordine decrescente di data; collegare la revisione alla bozza privata pertinente, mai a un evento pubblicato non pertinente; non mostrare `/crea` come collegamento generico. Mantenere distinti visivamente gli avvisi nuovi da quelli letti.

**Ask First:** Nessuna.

**Never:** Non esporre bozze di altri utenti, non creare bozze duplicate, non mostrare l'etichetta “Letta” e non ripetere la conferma di creazione/pubblicazione in più frasi.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Nuova e già letta | Notifiche con `readAt` nullo o valorizzato | La nuova ha sfondo più chiaro e indicatore non letto; la letta non mostra “Letta” | L'azione di lettura e il salvataggio esistenti restano invariati |
| Revisione valida | Esito di revisione con bozza privata pertinente | Mostrare un'azione che apre la bozza corretta | Non usare un evento pubblicato non pertinente né `/crea` |
| Esiti misti | Job locali e notifiche persistenti con date differenti | Un'unica lista dal timestamp più recente al meno recente | Gestire date mancanti senza interrompere il rendering |
| Pubblicazione completata | Job o notifica con esito pubblicato | Mostrare una sola frase di conferma, senza intestazione/testo duplicati | Conservare il collegamento all'evento pubblicato |

</frozen-after-approval>

## Code Map

- `app/components/NotificationCenter.tsx` -- unificare e ordinare gli elementi, rimuovere l'etichetta di lettura e semplificare gli esiti locali.
- `app/api/event-creation-jobs/[id]/route.ts`, `app/crea/CreationJobs.tsx` -- fornire ai job una data utilizzabile per l'ordinamento nell'elenco condiviso.
- `lib/notification-policy.ts`, `lib/event-creation-worker.ts` -- comporre una conferma singola e preservare la destinazione valida delle revisioni.
- `app/globals.css` -- schiarire lo sfondo degli avvisi non letti.
- `lib/notification-policy.test.mjs`, `cypress/e2e/header-mobile.cy.ts` -- verificare contenuti, link, ordinamento e stati visivi.

## Tasks & Acceptance

**Execution:**
- [x] `app/components/NotificationCenter.tsx`, `app/crea/CreationJobs.tsx`, `app/api/event-creation-jobs/[id]/route.ts` -- ordinare in un'unica lista gli esiti locali e le notifiche persistenti per data decrescente -- mostrare insieme gli elementi nell'ordine temporale atteso.
- [x] `app/components/NotificationCenter.tsx`, `lib/notification-policy.ts`, `lib/event-creation-worker.ts` -- eliminare “Letta”, mostrare una frase sola per il completamento e rendere azionabile la revisione con la destinazione privata corretta -- evitare etichette superflue e avvisi senza azione quando esiste una bozza valida.
- [x] `app/globals.css`, `lib/notification-policy.test.mjs`, `cypress/e2e/header-mobile.cy.ts` -- applicare uno sfondo più chiaro alle nuove notifiche e coprire i comportamenti richiesti -- prevenire regressioni visive e di contenuto.

**Acceptance Criteria:**
- Given una notifica già letta, when il centro notifiche è aperto, then lo stato è distinguibile senza mostrare la parola “Letta”.
- Given una notifica che richiede la revisione di una bozza valida, when è visualizzata, then l'azione apre la bozza privata pertinente.
- Given notifiche persistenti ed esiti locali con date diverse, when l'elenco è mostrato, then ogni elemento è in ordine cronologico decrescente.
- Given un evento pubblicato con successo, when la notifica è mostrata, then la conferma è espressa in una sola frase e conserva il link all'evento.
- Given una notifica nuova, when è confrontata con una letta, then il suo sfondo è più chiaro e lo stato non letto resta riconoscibile.

## Spec Change Log

## Verification

**Commands:**
- `node --test lib/notification-policy.test.mjs` -- expected: policy e messaggi notifiche verificati.
- `npx cypress run --spec cypress/e2e/header-mobile.cy.ts` -- expected: contenuto, link, ordine e stato visivo del pannello verificati.
- `npx eslint app/components/NotificationCenter.tsx app/crea/CreationJobs.tsx 'app/api/event-creation-jobs/[id]/route.ts' lib/notification-policy.ts lib/event-creation-worker.ts` -- expected: nessun errore sui file modificati.
- `npx tsc --noEmit` -- expected: nessun errore di tipo.

## Suggested Review Order

**Ordinamento e destinazioni**

- Unisce job e notifiche persistenti e ordina gli elementi per data.
  [`NotificationCenter.tsx:195`](../../app/components/NotificationCenter.tsx#L195)

- Espone la data dei job e le bozze non pubblicate del proprietario.
  [`route.ts:29`](../../app/api/event-creation-jobs/%5Bid%5D/route.ts#L29)

- Apre le revisioni nell'editor della bozza privata.
  [`NotificationCenter.tsx:276`](../../app/components/NotificationCenter.tsx#L276)

**Contenuto e stato**

- Rende la conferma di pubblicazione concisa e nomina gli eventi.
  [`notification-policy.ts:67`](../../lib/notification-policy.ts#L67)

- Mantiene accessibile lo stato di lettura senza mostrarne un'etichetta.
  [`NotificationCenter.tsx:305`](../../app/components/NotificationCenter.tsx#L305)

- Schiarisce lo sfondo dei nuovi avvisi usando i colori del tema.
  [`globals.css:668`](../../app/globals.css#L668)

**Verifiche**

- Verifica nell'interfaccia l'ordine misto e il collegamento alla bozza.
  [`header-mobile.cy.ts:223`](../../cypress/e2e/header-mobile.cy.ts#L223)

- Copre ordine con timestamp mancanti e testo di pubblicazione.
  [`notification-policy.test.mjs:40`](../../lib/notification-policy.test.mjs#L40)

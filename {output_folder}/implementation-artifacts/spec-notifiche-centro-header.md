---
title: 'Centro notifiche nel header'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: '0fc8ce4'
context:
  - '{project-root}/CONTEXT.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Le notifiche non sono raccolte in un punto unico e l’utente non può distinguere quelle nuove da quelle già lette.

**Approach:** Aggiungere un centro notifiche persistente e personale, accessibile dalla campanella nell’header, alimentato da avvisi amministrativi, attività sugli eventi dell’utente ed esiti degli invii in background.

## Boundaries & Constraints

**Always:** Mostrare il centro solo agli utenti autenticati; isolare i dati per utente; conservare lo stato di lettura; mostrare un puntino quando esistono notifiche non lette; includere nell’elenco sia notifiche lette sia non lette. Annunci, link e contenuti devono essere validati e le API personali non devono essere memorizzate in cache condivisa.

**Ask First:** Nessuna decisione ulteriore, dato che l’utente ha confermato tutti e tre gli ambiti proposti.

**Never:** Non inviare email o push; non esporre notifiche di altri utenti; non generare notifiche per gli stati transitori queued/processing; non inviare all’utente una notifica per le modifiche che apporta ai propri eventi.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Feed personale | Utente autenticato, notifiche lette e non lette | Restituire gli elementi dell’utente in ordine dal più recente, incluso lo stato letto/non letto | Sessione non valida: 401; nessun dato condiviso o in cache |
| Lettura | L’utente marca come letta una propria notifica o tutte le proprie notifiche | Salvare `readAt`; aggiornare puntino e lista, senza alterare notifiche altrui | ID estraneo/non valido: risposta non disponibile; errore database esplicito |
| Esito invio | Un job posseduto dall’utente raggiunge published, review o failed | Creare una sola notifica persistente con collegamento pertinente, se disponibile | Job anonimo o senza proprietario: nessuna notifica personale |

</frozen-after-approval>

## Code Map

- `app/components/Header.tsx` -- campanella, puntino e pannello accessibile su desktop e mobile.
- `app/components/NotificationCenter.tsx` -- caricamento, stato visivo, lettura e pannello utente.
- `prisma/schema.prisma` -- modello utente-notifica e stato letto.
- `app/api/notifications/` -- feed personale e azioni di lettura.
- `app/lib/notification-store.ts`, `lib/notification-policy.ts` -- policy di accesso, lettura e deduplicazione.
- `app/api/admin/notifications/` e `app/admin/` -- pubblicazione di avvisi generali riservata agli amministratori.
- `app/api/events/route.ts` e `app/api/events/[id]/route.ts` -- creazione evento e cambiamenti amministrativi rilevanti per il proprietario.
- `lib/event-creation-worker.ts` -- esiti terminali dei job di creazione.
- `prisma/migrations/` -- persistenza SQL e indici.

## Tasks & Acceptance

**Execution:**
- [x] `prisma/schema.prisma`, `prisma/migrations/` -- aggiungere notifiche per utente, chiave anti-duplicato, data di lettura e indici -- supportare feed ordinato e aggiornamenti idempotenti.
- [x] `app/api/notifications/` -- implementare lettura autenticata, marca-come-letta singola e marca-tutte -- impedire accesso/modifica cross-user e impostare `Cache-Control: private, no-store`.
- [x] `app/api/admin/notifications/`, `app/admin/` -- permettere agli amministratori di pubblicare un avviso per gli utenti esistenti, con titolo, testo e destinazione interna opzionale -- rendere utilizzabile l’ambito “avvisi generali”.
- [x] `app/api/events/route.ts`, `app/api/events/[id]/route.ts` -- notificare il proprietario alla creazione e quando un amministratore modifica o cambia la pubblicazione del suo evento -- evitare notifiche per modifiche fatte dal proprietario stesso.
- [x] `lib/event-creation-worker.ts` -- creare una notifica per l’utente proprietario al completamento, alla revisione richiesta o al fallimento definitivo -- non notificare retry/transizioni temporanee e non duplicare gli esiti.
- [x] `app/components/Header.tsx` -- mostrare la campanella agli autenticati, puntino per non lette e pannello con entrambe le categorie; marcare come letta su azione esplicita e aggiornare lo stato visivo.
- [x] Test mirati -- coprire isolamento utente, lettura, deduplicazione esiti job e rendering degli stati vuoto/non letto/letto.

**Acceptance Criteria:**
- Given un utente autenticato con notifiche non lette, when apre una qualunque pagina, then vede la campanella nell’header con un puntino colorato.
- Given notifiche lette e non lette, when l’utente apre la campanella, then vede entrambe, ordinate dalla più recente, con il loro stato distinguibile.
- Given una notifica non letta, when l’utente la marca come letta, then lo stato resta tale dopo il reload e il puntino scompare se non restano notifiche non lette.
- Given un job personale che termina in published, review o failed, when il worker persiste l’esito, then l’utente riceve una sola notifica relativa a quell’esito.
- Given un utente non autenticato o un ID appartenente a un altro utente, when tenta di leggere o modificare notifiche, then i dati personali non vengono restituiti né modificati.
- Given un amministratore, when pubblica un avviso, then gli utenti esistenti ricevono l’avviso nel proprio feed senza accedere a feed altrui.

## Spec Change Log

## Verification

**Commands:**
- `npx prisma validate` -- expected: schema Prisma valido.
- `npx eslint app/components/Header.tsx app/api/notifications app/api/admin/notifications app/admin lib/event-creation-worker.ts` -- expected: nessun errore sui file modificati.
- `npx tsc --noEmit` -- expected: nessun errore di tipo.
- Test Node mirati aggiunti per feed/lettura e deduplicazione -- expected: tutti superati.

## Suggested Review Order

**Esperienza utente**

- Il centro raccoglie stato non letto, lista completa e azioni dell’utente.
  [`NotificationCenter.tsx:22`](../../app/components/NotificationCenter.tsx#L22)

- L’header riusa lo stesso controllo su desktop e mobile.
  [`Header.tsx:182`](../../app/components/Header.tsx#L182)

**Persistenza e accesso personale**

- Il modello lega ogni notifica al proprietario e conserva la data di lettura.
  [`schema.prisma:171`](../../prisma/schema.prisma#L171)

- La migrazione crea chiave anti-duplicato e indici per il feed personale.
  [`migration.sql:1`](../../prisma/migrations/20261202110000_add_user_notifications/migration.sql#L1)

- Il feed filtra i dati dell’utente e non usa cache condivisa.
  [`notifications/route.ts:9`](../../app/api/notifications/route.ts#L9)

- La lettura singola è owner-scoped e idempotente.
  [`notification-store.ts:9`](../../app/lib/notification-store.ts#L9)

- La lettura globale aggiorna solo gli elementi non letti del proprietario.
  [`read-all/route.ts:9`](../../app/api/notifications/read-all/route.ts#L9)

**Origine delle notifiche**

- La creazione diretta salva l’evento e la notifica nella stessa transazione.
  [`events/route.ts:271`](../../app/api/events/route.ts#L271)

- Le azioni amministrative avvisano il proprietario solo quando rilevanti.
  [`[id]/route.ts:312`](../../app/api/events/[id]/route.ts#L312)

- Gli esiti terminali dei job sono persistiti atomicamente e deduplicati.
  [`event-creation-worker.ts:77`](../../lib/event-creation-worker.ts#L77)

**Avvisi amministrativi e test**

- Gli avvisi vengono validati e distribuiti ai profili esistenti.
  [`admin/notifications/route.ts:11`](../../app/api/admin/notifications/route.ts#L11)

- Il test copre ownership, timestamp stabile e accesso negato cross-user.
  [`notification-store.test.mjs:20`](../../app/lib/notification-store.test.mjs#L20)

- I casi limite di policy e gli stati visibili del pannello sono verificati.
  [`notification-policy.test.mjs:31`](../../lib/notification-policy.test.mjs#L31)

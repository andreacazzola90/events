---
title: 'Pubblicazione degli eventi con notifiche di revisione'
type: 'feature'
created: '2026-12-02'
status: 'done'
baseline_commit: 'd0eee04d98280480c669ae5de731e4748dae5130'
context:
  - '{project-root}/CONTEXT.md'
  - '{project-root}/{output_folder}/implementation-artifacts/spec-notifiche-centro-header.md'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problem:** Gli invii in background possono terminare senza pubblicare eventi e mostrano messaggi generici come “Apri evento 1” o richieste di revisione nella pagina di creazione. Chi ha creato l’evento non riceve sempre un’indicazione utile nel centro notifiche.

**Approach:** Pubblicare gli eventi con i dati disponibili, usando l’immagine originale quando il ritaglio non è affidabile, e riservare al centro notifiche gli avvisi sugli eventi che meritano un controllo. I risultati e gli avvisi devono sempre nominare gli eventi interessati.

## Boundaries & Constraints

**Always:** Se il crop non è disponibile o non supera la verifica, usare l’intera immagine originale come copertina, rielaborata senza metadati, e inviare al creatore una notifica che consiglia di controllare l’evento. Un titolo mancante diventa “Evento da verificare”; una data mancante o non valida impedisce solo la pubblicazione di quell’evento. Non ripubblicare duplicati. Pubblicare gli altri eventi validi dello stesso invio anche quando uno è incompleto o duplicato. Notificare solo il proprietario dell’invio e includere sempre il nome di ogni evento che richiede attenzione. I link agli eventi pubblicati devono usare il titolo, mai un indice numerico.

**Ask First:** Nessuna: il titolo di ripiego è “Evento da verificare”; gli eventi senza data valida e i duplicati restano non pubblicati.

**Never:** Non bloccare gli eventi validi solo perché il ritaglio è fallito, un altro evento è incompleto o un candidato è duplicato. Non mostrare una procedura o un pulsante di revisione degli eventi negli esiti degli invii in background; gli avvisi vanno nel centro notifiche. Non inventare date.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Crop non verificabile | Immagine leggibile, dati evento validi | Pubblicare usando l’immagine intera; notificare il creatore con il nome dell’evento e l’invito a controllare la copertina | Se anche l’immagine originale non è elaborabile, mantenere l’errore esplicito |
| Titolo assente | Data valida e candidato evento presente | Pubblicare con titolo “Evento da verificare” e notificare il creatore indicando tale titolo | Non usare un titolo vuoto |
| Data assente/non valida o duplicato | Invio con altri candidati validi | Non pubblicare il candidato non valido/duplicato; pubblicare gli altri e notificare i nomi interessati | Se nessun candidato è pubblicabile, registrare l’esito e avvisare senza mostrare una revisione nella pagina |
| Evento pubblicato | Risultato terminale con uno o più eventi | Mostrare link “Apri {titolo}”; gli avvisi eventuali sono nel menu notifiche | Nessun fallback a “evento 1” |

</frozen-after-approval>

## Code Map

- `lib/event-creation-worker.ts` -- fallback immagine intera, validazione per singolo evento, pubblicazione parziale e notifiche terminali con nomi.
- `lib/notification-policy.ts` -- contenuto delle notifiche con i nomi degli eventi da controllare.
- `app/crea/CreationJobs.tsx` -- rimuovere revisione manuale dagli esiti e nominare gli eventi nei link.
- `app/crea/page.tsx` -- mantenere coerente lo stato della creazione quando un job ha eventi pubblicati e candidati non pubblicati.
- `app/components/ImageUploader.tsx` -- rimuovere il rientro della fonte nel revisore manuale.
- `app/api/event-creation-jobs/[id]/route.ts` -- rimuovere il recupero della fonte destinato alla revisione manuale.
- `lib/event-creation-jobs.test.mjs`, `lib/notification-policy.test.mjs` -- coprire fallback, risultati parziali, nomi e avvisi.

## Tasks & Acceptance

**Execution:**
- [x] `lib/event-creation-worker.ts` -- usare la sorgente intera se il crop non è verificato; applicare il titolo di ripiego e trattare separatamente dati obbligatori e duplicati -- pubblicare tutti i candidati validi senza blocchi globali.
- [x] `lib/event-creation-worker.ts`, `lib/notification-policy.ts` -- registrare i titoli nei risultati e comporre notifiche per gli eventi che richiedono attenzione -- rendere ogni avviso specifico e personale.
- [x] `app/crea/CreationJobs.tsx`, `app/crea/page.tsx` -- eliminare i controlli/testi di revisione manuale e mostrare i titoli nei link pubblicati -- lasciare al centro notifiche gli avvisi di revisione.
- [x] `app/components/ImageUploader.tsx` -- rimuovere l’avvio automatico della revisione manuale -- non riaprire la fonte a revisione dopo l’invio in background.
- [x] `app/api/event-creation-jobs/[id]/route.ts` -- rimuovere l’endpoint per scaricare la fonte in revisione manuale -- non mantenere un flusso di revisione nascosto lato API.
- [x] `lib/event-creation-jobs.test.mjs`, `lib/notification-policy.test.mjs` -- testare crop fallito, titolo/data mancanti, duplicati, pubblicazione parziale e nomi notificati -- prevenire regressioni sulle casistiche richieste.

**Acceptance Criteria:**
- Given un crop non verificabile e almeno un evento valido, when il job termina, then l’evento è pubblicato usando l’intera immagine e il creatore riceve una notifica nominativa che suggerisce di controllarlo.
- Given candidati validi insieme a un evento senza titolo, quando il job termina, then gli eventi validi sono pubblicati e quello senza titolo usa “Evento da verificare” con una notifica nominativa.
- Given candidati validi insieme a una data non valida o a un duplicato, when il job termina, then i candidati validi sono pubblicati, quelli non pubblicabili sono esclusi e i loro nomi compaiono nella notifica.
- Given un evento pubblicato in background, when il risultato è mostrato, then il link riporta il titolo e non un indice come “Apri evento 1”.
- Given un evento da controllare, when l’utente consulta gli esiti in `/crea`, then non trova una revisione manuale né messaggi generici di revisione; il dettaglio è nel centro notifiche.

## Verification

**Commands:**
- `node --test lib/event-creation-jobs.test.mjs lib/notification-policy.test.mjs` -- expected: tutti i casi del worker e delle notifiche superati.
- `npx eslint lib/event-creation-worker.ts lib/notification-policy.ts app/crea/CreationJobs.tsx app/crea/page.tsx app/components/ImageUploader.tsx 'app/api/event-creation-jobs/[id]/route.ts'` -- expected: nessun errore.
- `npx tsc --noEmit` -- expected: nessun errore di tipo.

## Suggested Review Order

**Pubblicazione in background**

- Il worker usa l’immagine intera quando il crop non è verificato e conserva i nomi degli eventi da controllare.
  [`event-creation-worker.ts:118`](../../lib/event-creation-worker.ts#L118)

- Gli invii da link pubblicano candidati validi indipendentemente da dati mancanti o duplicati.
  [`event-creation-worker.ts:258`](../../lib/event-creation-worker.ts#L258)

- L’invalidazione cache considera solo gli eventi effettivamente pubblicati.
  [`event-creation-worker.ts:104`](../../lib/event-creation-worker.ts#L104)

**Notifiche e risultati**

- Gli esiti misti diventano notifiche personali con nomi e collegamento all’evento pubblicato.
  [`event-creation-worker.ts:58`](../../lib/event-creation-worker.ts#L58)

- Il testo della notifica deduplica i nomi e spiega quando la copertina usa l’immagine intera.
  [`notification-policy.ts:39`](../../lib/notification-policy.ts#L39)

- L’API restituisce i titoli, protegge gli slug non pubblici e non scarica più la fonte.
  [`route.ts:31`](../../app/api/event-creation-jobs/%5Bid%5D/route.ts#L31)

- La lista nasconde gli esiti di revisione e usa il titolo per aprire gli eventi pubblicati.
  [`CreationJobs.tsx:125`](../../app/crea/CreationJobs.tsx#L125)

**Rimozione revisione manuale**

- Il modulo immagini non riapre più le fonti inviate in background per revisione.
  [`ImageUploader.tsx:37`](../../app/components/ImageUploader.tsx#L37)

- La pagina nomina gli eventi nei link anche dopo la pubblicazione immediata.
  [`page.tsx:917`](../../app/crea/page.tsx#L917)

**Test**

- I test coprono fallback all’immagine completa e notifiche nominative per esiti parziali.
  [`event-creation-jobs.test.mjs:129`](../../lib/event-creation-jobs.test.mjs#L129)

- La policy verifica testo nominativo, deduplicazione e destinazione delle notifiche.
  [`notification-policy.test.mjs:38`](../../lib/notification-policy.test.mjs#L38)

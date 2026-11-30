---
title: 'Filtri laterali desktop nella pagina eventi'
type: 'feature'
created: '2026-11-30'
status: 'done'
baseline_commit: '2b44dcfc94d84be9bcc5b4b6507538ee1fc91411'
context:
  - '{project-root}/app/eventi/page.tsx'
  - '{project-root}/app/components/EventList.tsx'
  - '{project-root}/app/globals.css'
---

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

**Problema:** Nella pagina `/eventi`, i filtri sono posizionati sopra la lista e occupano larghezza orizzontale, soprattutto su desktop.

**Approccio:** Su desktop, spostare il pannello dei filtri nella colonna sinistra e mantenerlo fisso durante lo scorrimento; lasciare invariato il layout mobile e il comportamento dei filtri esistenti.

## Boundaries & Constraints

**Always:** Tutti i filtri esistenti devono continuare a essere modificabili e produttivi; il pannello desktop deve restare visibile durante lo scorrimento solo finché lo consente il contenitore; mobile mantiene il pannello sopra i risultati.

**Ask First:** Nessuna decisione ulteriore richiesta per questa modifica.

**Never:** Non modificare la logica di ricerca, il dataset, l'ordinamento degli eventi o le pagine diverse da `/eventi`.

## I/O & Edge-Case Matrix

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| Desktop | `/eventi` con filtri standard | Pannello a sinistra, griglia eventi a destra, pannello sticky | Nessun errore |
| Mobile/tablet | Viewport sotto il breakpoint desktop | Filtri sopra la griglia nello layout esistente | Nessun cambio |
| Filtri avanzati aperti | Pannello laterale con date e organizzatore | Contenuti avanzati restano accessibili nel pannello | Nessun overflow |
| Nessun risultato | Nessun evento corrisponde ai filtri | Messaggio vuoto a destra; pannello resta utilizzabile | Nessun errore |

</frozen-after-approval>

## Code Map

- `app/components/EventList.tsx` -- struttura dei filtri full-mode e griglia risultati da organizzare in due colonne desktop.
- `app/eventi/page.tsx` -- pagina che monta `EventList` in modalità full.
- `app/globals.css` -- breakpoint, colori esistenti e nuove classi layout sticky.

## Tasks & Acceptance

**Execution:**
- [x] `app/components/EventList.tsx` -- aggiungere una struttura dedicata per desktop full-mode che affianchi filtri e risultati senza cambiare mobile.
- [x] `app/globals.css` -- definire su desktop una griglia sinistra/destro e applicare `position: sticky` al pannello filtri.

**Acceptance Criteria:**
- Given viewport desktop su `/eventi`, when la pagina è aperta, then i filtri sono nella colonna sinistra e i risultati nella colonna destra.
- Given viewport desktop con risultati lunghi, when si scorre verticalmente, then il pannello filtri resta in vista.
- Given viewport mobile o tablet sotto il breakpoint desktop, when la pagina è aperta, then i filtri restano sopra i risultati come prima.
- Given filtri attivi o avanzati aperti, when si modifica un filtro, then la griglia dei risultati aggiorna gli eventi senza variazioni nella logica esistente.

## Verification

**Commands:**
- `npm run lint` -- expected: nessun nuovo errore lint.
- `npm run build` -- expected: build Next.js completata con successo.

**Manual checks (if no CLI):**
- Verificare a larghezze desktop che il pannello sia allineato a sinistra e sticky.
- Verificare a larghezze mobile/tablet che il layout resti verticale e leggibile.

## Spec Change Log

- Revisione: il layout mobile perdeva lo spazio verticale originario; aggiunto `space-y-8` al wrapper completo e una colonna singola sotto i 1024px. Evita la deviazione dal layout esistente mantenendo la sidebar solo su desktop.

## Suggested Review Order

**Layout desktop**

- Trasforma il contenitore full-mode in una griglia laterale solo da desktop.
  [`EventList.tsx:333`](../../app/components/EventList.tsx#L333)

- Mantiene i filtri sticky e limita la griglia risultati sulla destra.
  [`globals.css:1412`](../../app/globals.css#L1412)

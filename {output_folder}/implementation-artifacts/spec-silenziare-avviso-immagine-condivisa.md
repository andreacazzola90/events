---
title: 'Silenziare l’avviso per immagine condivisa non disponibile'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
route: 'one-shot'
---

# Silenziare l’avviso per immagine condivisa non disponibile

## Intent

**Problem:** Il recupero di un’immagine condivisa può restituire 404 quando il file non è più nella cache del service worker; il messaggio interrompe l’utente anche se può semplicemente ripartire dalla creazione evento.

**Approach:** Trattare il 404 come immagine condivisa non più disponibile: terminare lo stato di caricamento senza avviso nell’interfaccia, mantenendo una traccia diagnostica in console. Gli altri errori restano visibili.

## Suggested Review Order

**Gestione del recupero**

- Il 404 dalla cache del service worker diventa un caso silenzioso, senza nascondere gli altri errori.
  [`SharedImageHandler.tsx:71`](../../app/components/SharedImageHandler.tsx#L71)
- Il chiamante azzera il caricamento e mostra solo gli errori destinati all’utente.
  [`page.tsx:705`](../../app/crea/page.tsx#L705)

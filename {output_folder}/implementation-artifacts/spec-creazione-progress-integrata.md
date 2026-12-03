---
title: 'Avanzamento creazione integrato'
type: 'bugfix'
created: '2026-12-03'
status: 'done'
route: 'one-shot'
---

# Avanzamento creazione integrato

## Intent

**Problem:** Il progresso dell’invio in background occupa l’intero schermo e separa l’utente dal contesto della pagina; i metodi di creazione risultano affiancati sui desktop.

**Approach:** Integrare il progresso nel flusso della pagina, applicare una sfumatura all’intero sfondo durante l’elaborazione e disporre i metodi di creazione in verticale, mantenendo feedback e azioni esistenti.

## Suggested Review Order

**Esperienza di creazione**

- Integra il progresso nel contenuto della pagina e nasconde i metodi durante l’invio.
  [`page.tsx:808`](../../app/crea/page.tsx#L808)

- Mantiene i metodi di caricamento e link in una colonna.
  [`page.tsx:749`](../../app/crea/page.tsx#L749)

**Sfondo durante l’elaborazione**

- Applica il gradiente a tutta la pagina mentre il job è attivo o completato.
  [`globals.css:3768`](../../app/globals.css#L3768)

**Stato e verifiche**

- Conserva gli esiti locali se il feed delle notifiche non è disponibile.
  [`NotificationCenter.tsx:207`](../../app/components/NotificationCenter.tsx#L207)

- Verifica layout integrato, gradiente e colonna desktop.
  [`creation-upload-feedback.cy.ts:140`](../../cypress/e2e/creation-upload-feedback.cy.ts#L140)

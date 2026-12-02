---
title: 'Riparare la build dopo un merge incompleto'
type: 'bugfix'
created: '2026-12-02'
status: 'done'
route: 'one-shot'
baseline_commit: 'ab1ea4c'
---

# Riparare la build dopo un merge incompleto

## Intent

**Problem:** Marcatori di conflitto committati bloccano la build e impediscono l'esecuzione dei test delle viste degli eventi correlati.

**Approach:** Rimuovere i marcatori e ricomporre implementazione, stile, fixture e test mantenendo i comportamenti previsti per carosello, griglia, layout responsive e movimento ridotto.

## Suggested Review Order

**Comportamento del componente**

- Punto d'ingresso delle viste correlate e controlli carosello/griglia.
  [`RelatedEvents.tsx:64`](../../app/components/RelatedEvents.tsx#L64)

- Gestione dell'animazione all'ingresso delle sezioni visibili.
  [`RelatedEvents.tsx:13`](../../app/components/RelatedEvents.tsx#L13)

**Layout e movimento**

- Layout responsive del carosello, griglia e rispetto del movimento ridotto.
  [`globals.css:2842`](../../app/globals.css#L2842)

**Verifiche**

- Fixture per eventi correlati usata dai test end-to-end.
  [`cypress.config.ts:62`](../../cypress.config.ts#L62)

- Copertura di viewport mobili e animazioni.
  [`related-event-views.cy.ts:83`](../../cypress/e2e/related-event-views.cy.ts#L83)

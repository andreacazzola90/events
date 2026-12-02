---
title: 'Pannello notifiche entro la larghezza dello schermo'
type: 'bugfix'
created: '2026-12-02'
status: 'done'
route: 'one-shot'
---

# Pannello notifiche entro la larghezza dello schermo

## Intent

**Problem:** Su schermi mobili stretti, il pannello delle notifiche può oltrepassare il bordo sinistro dello schermo perché è allineato alla campanella.

**Approach:** Ancorare il pannello ai margini sicuri della viewport sui layout non desktop, preservando larghezza e allineamento desktop.

## Suggested Review Order

**Posizionamento responsivo**

- Ancorare il pannello ai margini sicuri del viewport mobile senza cambiare l’allineamento desktop.
  [`NotificationCenter.tsx:155`](../../app/components/NotificationCenter.tsx#L155)

**Verifica**

- Verificare che il pannello resti entro i bordi su viewport mobile da 320 px.
  [`header-mobile.cy.ts:110`](../../cypress/e2e/header-mobile.cy.ts#L110)

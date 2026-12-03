describe('Feedback durante il caricamento della locandina', () => {
  const endpoint = '/api/event-creation-jobs';

  beforeEach(() => {
    cy.intercept('GET', '/api/auth/session', { body: {} });
    cy.intercept('GET', endpoint, { body: { jobs: [] } });
    cy.intercept('GET', `${endpoint}/*`, request => {
      request.reply({ body: { id: request.url.split('/').pop(), status: 'processing', events: [] } });
    });
    cy.visit('/crea');
  });

  for (const [width, height] of [[320, 568], [375, 667], [1280, 720]]) {
    it(`mostra locandina e link senza overflow orizzontale a ${width}x${height}`, () => {
      cy.viewport(width, height);
      cy.get('.image-upload-zone').should('be.visible').then($element => {
        expect($element[0].getBoundingClientRect().right).to.be.at.most(width);
        if (width < 768) expect($element[0].getBoundingClientRect().bottom).to.be.at.most(height);
      });
      cy.get('input[aria-label="Link dell’evento"]').should('be.visible').then($element => {
        expect($element[0].getBoundingClientRect().right).to.be.at.most(width);
        if (width < 768) expect($element[0].getBoundingClientRect().bottom).to.be.at.most(height);
      });
      cy.contains('button', 'Estrai evento').then($element => {
        expect($element[0].getBoundingClientRect().right).to.be.at.most(width);
        if (width < 768) expect($element[0].getBoundingClientRect().bottom).to.be.at.most(height);
      });
    });
  }

  it('estende sfumature e forme alla pagina di creazione mobile', () => {
    cy.viewport(320, 568);
    cy.get('.create-event-page').should('have.css', 'background-image').and('include', 'radial-gradient');
    cy.get('.create-method-card').first().should('have.css', 'border-radius', '16px');
    cy.document().then(document => {
      expect(document.documentElement.scrollWidth).to.equal(document.documentElement.clientWidth);
    });
    cy.get('button[aria-label="Apri menu"]').should('be.visible');
  });

  it('mostra gli stati nella campanella anche dopo la navigazione senza accesso', () => {
    let status: 'processing' | 'published' = 'processing';
    cy.intercept('POST', endpoint, request => {
      request.reply({ statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');
    cy.intercept('GET', `${endpoint}/*`, request => {
      request.reply({ body: {
        id: request.url.split('/').pop(),
        status,
        events: status === 'published' ? [{ index: 0, status, title: 'Concerto', slug: 'concerto-42' }] : [],
      } });
    });
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@enqueue');
    cy.visit('/estensione');
    cy.contains('Invii in background').should('not.exist');
    cy.get('button[aria-label^="Notifiche"]').should('have.attr', 'aria-label', 'Notifiche, 1 non lette').click();
    cy.get('[data-testid="creation-job-status"]').should('contain', 'Evento in elaborazione');
    cy.contains('button', 'Segna come letta').click();
    cy.get('button[aria-controls="notification-center-panel"]').should('have.attr', 'aria-label', 'Notifiche');
    cy.then(() => { status = 'published'; });
    cy.get('[data-testid="creation-job-status"]', { timeout: 15000 }).should('contain', 'Pubblicazione completata');
    cy.get('button[aria-controls="notification-center-panel"]').should('have.attr', 'aria-label', 'Notifiche, 1 non lette');
    cy.contains('Apri Concerto').should('have.attr', 'href', '/events/concerto-42');
  });

  it('evita notifiche duplicate per un invio associato a un account', () => {
    const id = 'a55a8879-0c07-41c5-9d51-79517ae199fa';
    cy.intercept('GET', '/api/auth/session', { body: { user: { id: '1', name: 'Test' }, expires: '2099-01-01' } });
    cy.intercept('GET', endpoint, { body: { jobs: [{ id }] } });
    cy.intercept('GET', `${endpoint}/*`, { body: { id, status: 'published', events: [] } }).as('jobStatus');
    cy.intercept('GET', '/api/notifications', { body: { unreadCount: 1, notifications: [{
      id: 'notice-1', category: 'creation', title: 'Creazione completata', message: 'Concerto pubblicato.',
      href: '/events/concerto-42', createdAt: '2026-01-01T10:00:00Z', readAt: null, sourceKey: `creation-job:${id}:published`,
    }] } });
    cy.reload();
    cy.wait('@jobStatus');
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.contains('Concerto pubblicato.').should('be.visible');
    cy.get('[data-testid="creation-job-status"]').should('not.exist');
    cy.get('button[aria-controls="notification-center-panel"]').should('have.attr', 'aria-label', 'Notifiche, 1 non lette');
  });

  it('mantiene visibile lo stato quando le notifiche dell’account non sono disponibili', () => {
    const id = 'a55a8879-0c07-41c5-9d51-79517ae199fa';
    cy.intercept('GET', '/api/auth/session', { body: { user: { id: '1', name: 'Test' }, expires: '2099-01-01' } });
    cy.intercept('GET', endpoint, { body: { jobs: [{ id }] } });
    cy.intercept('GET', `${endpoint}/*`, { body: { id, status: 'failed', events: [] } }).as('jobStatus');
    cy.intercept('GET', '/api/notifications', { statusCode: 500, body: {} });
    cy.reload();
    cy.wait('@jobStatus');
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.get('[data-testid="creation-job-status"]').should('contain', 'Elaborazione non riuscita');
    cy.contains('[role="alert"]', 'Impossibile caricare le notifiche').should('be.visible');
  });

  for (const target of ['titolo', 'link']) {
    it(`chiude le notifiche aprendo ${target} di una notifica`, () => {
      cy.intercept('GET', '/api/auth/session', { body: { user: { id: '1', name: 'Test' }, expires: '2099-01-01' } });
      cy.intercept('GET', '/api/notifications', { body: { unreadCount: 1, notifications: [{
        id: 'notice-1', category: 'creation', title: 'Evento creato', message: 'Evento pronto.',
        href: '/estensione', createdAt: '2026-01-01T10:00:00Z', readAt: null, sourceKey: null,
      }] } });
      cy.intercept('PATCH', '/api/notifications/notice-1', { statusCode: 200, body: {} }).as('read');
      cy.visit('/estensione');
      cy.get('button[aria-label^="Notifiche"]').click();
      cy.contains(target === 'titolo' ? 'Evento creato' : 'Apri').click();
      cy.wait('@read');
      cy.get('#notification-center-panel').should('not.exist');
    });
  }

  it('chiude le notifiche aprendo un evento da un invio locale', () => {
    const id = 'a55a8879-0c07-41c5-9d51-79517ae199fa';
    cy.intercept('GET', `${endpoint}/*`, { body: { id, status: 'published', events: [{
      index: 0, status: 'published', title: 'Concerto', slug: 'concerto-42',
    }] } });
    cy.visit('/estensione', { onBeforeLoad(window) {
      window.localStorage.setItem(`eventscanner:creation-job:${id}`, JSON.stringify({
        id, secret: 'test', digest: 'test', createdAt: Date.now(), accepted: true,
      }));
    } });
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.contains('Apri Concerto').click();
    cy.get('#notification-center-panel').should('not.exist');
    cy.window().its('localStorage').invoke('getItem', 'eventscanner:read-creation-jobs')
      .should('contain', `"${id}":"published"`);
  });

  it('mostra il loader fino alla conferma e poi il messaggio per lasciare la pagina', () => {
    cy.intercept('POST', endpoint, request => {
      request.reply({ delay: 1500, statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');
    cy.get('[data-testid="creation-progress"]').should('have.attr', 'data-creation-phase', 'choose')
      .find('[aria-current="step"]').should('contain', 'La fonte');
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.get('[data-testid="creation-upload-loader"]').should('be.visible')
      .and('contain', 'Attendi la conferma prima di lasciare la pagina')
      .find('[data-testid="creation-progress"]').should('have.attr', 'data-creation-phase', 'sending');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('not.exist');
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-upload-loader"] [data-testid="creation-progress"]')
      .should('have.attr', 'data-creation-phase').and('match', /queued|processing/);
    cy.get('[data-testid="creation-upload-loader"] [aria-current="step"]').should('contain', 'Preparazione');
    cy.get('[data-testid="creation-upload-loader"] a').should('have.attr', 'href', '/');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('be.visible');
  });

  it('integra il loader nella pagina e sfuma lo sfondo durante il caricamento da mobile', () => {
    const width = 320;
    const height = 568;
    cy.viewport(width, height);
    cy.intercept('POST', endpoint, request => {
      request.reply({ statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');

    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.get('[data-testid="creation-upload-loader"]').should('be.visible');
    cy.wait('@enqueue');

    cy.window().then(window => {
      const viewportWidth = window.document.documentElement.clientWidth;
      const viewportHeight = window.innerHeight;
      cy.get('body').then($body => {
        expect($body.css('background-image')).to.include('linear-gradient');
      });
      cy.get('main.create-event-page').should('have.class', 'create-page-processing');
      cy.get('main.create-event-page').should('have.css', 'background-image').and('include', 'radial-gradient');
      cy.get('.creation-overlay').then($overlay => {
        expect($overlay.css('position')).to.equal('static');
        const bounds = $overlay[0].getBoundingClientRect();
        expect(bounds.width).to.be.lessThan(viewportWidth);
        expect(bounds.height).to.be.lessThan(viewportHeight);
        cy.get('.creation-overlay-card').then($card => {
          const cardBounds = $card[0].getBoundingClientRect();
          expect(cardBounds.width).to.be.lessThan(viewportWidth);
          expect(cardBounds.height).to.be.lessThan(viewportHeight);
        });
      });
    });
    cy.get('.creation-progress-compact')
      .should('have.css', 'border-top-width', '1px')
      .and('have.css', 'background-color', 'rgb(34, 33, 31)');
  });

  it('mostra forme e sfumature anche su desktop, mantenendo i metodi in verticale', () => {
    cy.viewport(1280, 800);
    cy.visit('/crea');
    cy.get('.create-event-page').should('have.css', 'background-image').and('include', 'radial-gradient');
    cy.get('.create-method-card').first().should('have.css', 'border-radius', '16px');
    cy.get('.creation-progress-node').first().should('have.css', 'border-radius', '50%');
    cy.get('.create-methods-grid > *').should('have.length', 2).then($cards => {
      const upload = $cards[0].getBoundingClientRect();
      const link = $cards[1].getBoundingClientRect();
      expect(upload.bottom).to.be.at.most(link.top);
    });
    cy.intercept('POST', endpoint, request => {
      request.reply({ statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@enqueue');
    cy.get('.create-page-processing').should('have.css', 'background-image').and('include', 'radial-gradient');
    cy.get('[data-testid="creation-progress"]').should('be.visible');
    cy.window().its('scrollY').should('equal', 0);
  });

  it('rimuove il loader e mostra un errore senza confermare un caricamento fallito', () => {
    cy.intercept('POST', endpoint, { delay: 1000, statusCode: 413, body: { error: 'Locandina troppo grande.' } }).as('enqueue');
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.get('[data-testid="creation-upload-loader"]').should('be.visible');
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-upload-loader"]').should('not.exist');
    cy.contains('[role="alert"]', 'Locandina troppo grande.').should('be.visible');
    cy.get('[data-testid="creation-progress"]').should('have.attr', 'data-creation-phase', 'failed-source')
      .find('[aria-current="step"]').should('contain', 'La fonte');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('not.exist');
  });

  it('mostra il completamento solo dopo la conferma della pubblicazione', () => {
    let status: 'processing' | 'published' = 'processing';
    cy.intercept('POST', endpoint, request => {
      request.reply({ statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');
    cy.intercept('GET', `${endpoint}/*`, request => {
      request.reply({ body: { id: request.url.split('/').pop(), status, events: [] } });
    });
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-upload-loader"]').should('not.contain', 'Evento pubblicato');
    cy.then(() => { status = 'published'; });
    cy.get('[data-testid="creation-upload-loader"] [data-testid="creation-progress"]', { timeout: 15000 })
      .should('have.attr', 'data-creation-phase', 'done')
      .and('contain', 'La pubblicazione è stata confermata.');
  });

  it('segnala quando la creazione automatica richiede attenzione', () => {
    cy.intercept('POST', endpoint, request => {
      request.reply({ statusCode: 202, body: { id: request.headers['idempotency-key'], status: 'queued' } });
    }).as('enqueue');
    cy.intercept('GET', `${endpoint}/*`, request => {
      request.reply({ body: { id: request.url.split('/').pop(), status: 'review', events: [] } });
    });
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-progress"][data-creation-phase="needs-review"]', { timeout: 15000 })
      .should('contain', 'La creazione automatica si è fermata')
      .and('not.contain', 'Evento pubblicato');
  });
});

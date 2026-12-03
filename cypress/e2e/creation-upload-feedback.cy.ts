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

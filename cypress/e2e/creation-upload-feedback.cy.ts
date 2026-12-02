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
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.get('[data-testid="creation-upload-loader"]').should('be.visible')
      .and('contain', 'Attendi la conferma prima di lasciare la pagina');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('not.exist');
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-upload-loader"]').should('not.exist');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('be.visible');
  });

  it('rimuove il loader e mostra un errore senza confermare un caricamento fallito', () => {
    cy.intercept('POST', endpoint, { delay: 1000, statusCode: 413, body: { error: 'Locandina troppo grande.' } }).as('enqueue');
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.get('[data-testid="creation-upload-loader"]').should('be.visible');
    cy.wait('@enqueue');
    cy.get('[data-testid="creation-upload-loader"]').should('not.exist');
    cy.contains('[role="alert"]', 'Locandina troppo grande.').should('be.visible');
    cy.contains('Fonte ricevuta. Puoi lasciare questa pagina').should('not.exist');
  });
});

describe('Creazione eventi in background', () => {
  const endpoint = '/api/event-creation-jobs';
  let id = '';
  let status: 'processing' | 'published' | 'review' = 'processing';

  beforeEach(() => {
    id = '';
    status = 'processing';
    cy.intercept('GET', '/api/auth/session', { body: {} });
    cy.intercept('GET', endpoint, { body: { jobs: [] } });
    cy.intercept('POST', endpoint, request => {
      id = String(request.headers['idempotency-key']);
      request.reply({ delay: 500, statusCode: 202, body: { id, status: 'queued' } });
    }).as('enqueue');
    cy.intercept({ method: 'GET', pathname: `${endpoint}/*` }, request => {
      if (!id || !request.url.endsWith(`/${id}`)) return request.reply({ statusCode: 404 });
      request.reply({ body: status === 'published'
        ? { id, status, events: [{ index: 0, status: 'published', slug: 'concerto-42' }] }
        : status === 'review'
          ? { id, status, reason: 'duplicate', canReview: true, events: [] }
          : { id, status, events: [] } });
    });
    cy.visit('/crea');
  });

  it('conserva un link dopo la navigazione e mostra la pubblicazione sul sito', () => {
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.contains('Attendi la conferma').should('be.visible');
    cy.wait('@enqueue').its('request.headers.content-type').should('eq', 'text/uri-list');
    cy.contains('Puoi lasciare questa pagina').should('be.visible');
    cy.visit('/estensione');
    cy.contains('Evento in elaborazione').should('be.visible');
    cy.then(() => { status = 'published'; });
    cy.contains('Pubblicazione completata.', { timeout: 15000 }).should('be.visible');
    cy.contains('Controlla gli invii').click();
    cy.contains('Apri evento 1').should('have.attr', 'href', '/events/concerto-42');
    cy.get('[data-loading-scene]').should('not.exist');
  });

  it('mostra il problema per una locandina dopo che si è lasciata la pagina', () => {
    cy.get('input[type="file"]').first().selectFile('cypress/fixtures/event-poster.png', { force: true });
    cy.wait('@enqueue');
    cy.contains('Puoi lasciare questa pagina').should('be.visible');
    cy.visit('/estensione');
    cy.then(() => { status = 'review'; });
    cy.contains('Revisione necessaria', { timeout: 15000 }).should('be.visible');
    cy.contains('Controlla gli invii').click();
    cy.contains('già presente').should('be.visible');
    cy.contains('button', 'Rivedi manualmente').should('be.visible');
  });

  it('permette di rivedere manualmente un link fermato per duplicato', () => {
    cy.intercept('POST', '/api/process-link', { body: { events: [{
      title: 'Concerto', description: 'Musica', date: '2030-10-12', time: '20:00',
      location: 'Schio', organizer: 'Comune', category: 'music', price: 'Gratis', rawText: '',
    }] } }).as('manualScan');
    cy.intercept('POST', '/api/events/check-duplicates', { body: { duplicates: [null] } });
    cy.intercept('POST', '/api/events', () => { throw new Error('Review must not publish automatically'); });
    cy.get('input[type="url"]').type('https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@enqueue');
    cy.then(() => { status = 'review'; });
    cy.contains('button', 'Rivedi manualmente', { timeout: 15000 }).should('be.visible');
    cy.intercept({ method: 'GET', pathname: `${endpoint}/*`, query: { input: '1' } }, {
      headers: { 'Content-Type': 'text/uri-list' }, body: 'https://example.com/event',
    });
    cy.contains('button', 'Rivedi manualmente').click();
    cy.get('input[type="url"]').should('have.value', 'https://example.com/event');
    cy.contains('button', 'Estrai evento').click();
    cy.wait('@manualScan');
    cy.get('[data-testid="publish-all-events-top"]').should('be.visible');
  });
});

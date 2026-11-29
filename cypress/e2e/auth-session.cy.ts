/// <reference types="cypress" />

describe('Auth Session', () => {
  beforeEach(() => {
    cy.clearCookies();
  });

  it('keeps remember-me unchecked by default and submits the selected choice', () => {
    const submittedBodies: Array<Record<string, string> | string> = [];
    cy.intercept('POST', '/api/auth/callback/credentials*', (req) => {
      submittedBodies.push(req.body);
      req.reply({ statusCode: 401, body: { error: 'CredentialsSignin' } });
    }).as('callback');

    cy.visit('/auth', { failOnStatusCode: false });
    cy.get('input[name="rememberMe"]').should('not.be.checked');
    cy.get('input[type="email"]').type('session-option@example.com');
    cy.get('input[type="password"]').type('QualsiasiPassword1');
    cy.contains('button', 'Accedi').click();

    cy.wait('@callback');
    cy.then(() => {
      const body = typeof submittedBodies[0] === 'string'
        ? Object.fromEntries(new URLSearchParams(submittedBodies[0]))
        : submittedBodies[0];
      expect(body).to.have.property('rememberMe', 'false');
    });

    cy.get('input[name="rememberMe"]').check();
    cy.contains('button', 'Accedi').click();
    cy.wait('@callback');
    cy.then(() => {
      const body = typeof submittedBodies[1] === 'string'
        ? Object.fromEntries(new URLSearchParams(submittedBodies[1]))
        : submittedBodies[1];
      expect(body).to.have.property('rememberMe', 'true');
    });
  });

  it('shows the expired-session notice after a protected redirect with an invalid cookie', () => {
    cy.setCookie('next-auth.session-token', 'invalid-session-token');
    cy.visit('/me?tab=favorites', { failOnStatusCode: false });

    cy.location('pathname').should('eq', '/auth');
    cy.location('search').should((search) => {
      const params = new URLSearchParams(search);
      expect(params.get('sessionExpired')).to.eq('1');
      expect(params.get('callbackUrl')).to.eq('/me?tab=favorites');
    });
    cy.get('[role="alert"]')
      .should('be.visible')
      .and('contain.text', 'La sessione è scaduta');
  });

  it('does not show an expired-session notice for an unauthenticated direct visit', () => {
    cy.visit('/me', { failOnStatusCode: false });

    cy.location('pathname').should('eq', '/auth');
    cy.location('search').should((search) => {
      expect(new URLSearchParams(search).has('sessionExpired')).to.eq(false);
    });
    cy.get('[role="alert"]').should('not.exist');
  });

  it('does not show an expired-session notice after explicit logout', () => {
    cy.setCookie('next-auth.session-token', 'invalid-session-token');
    cy.visit('/auth/signout', { failOnStatusCode: false });

    cy.location('pathname').should('eq', '/');
    cy.get('[role="alert"]').should('not.exist');
    cy.visit('/me', { failOnStatusCode: false });
    cy.location('pathname').should('eq', '/auth');
    cy.get('[role="alert"]').should('not.exist');
  });

  it('returns to the requested internal page after signing in', () => {
    let signedIn = false;
    cy.intercept('GET', '/api/auth/session*', req => {
      req.reply({ body: signedIn
        ? { user: { id: '7', email: 'session-option@example.com' }, expires: '2099-01-01T00:00:00.000Z' }
        : {} });
    });
    cy.intercept('POST', '/api/auth/callback/credentials*', req => {
      signedIn = true;
      req.reply({ body: { url: `${window.location.origin}/me` } });
    }).as('login');

    cy.visit('/auth?sessionExpired=1&callbackUrl=%2Festensione%3Ffrom%3Dlogin');
    cy.get('[role="alert"]').should('contain.text', 'La sessione è scaduta');
    cy.get('input[type="email"]').type('session-option@example.com');
    cy.get('input[type="password"]').type('QualsiasiPassword1');
    cy.get('input[name="rememberMe"]').check();
    cy.contains('button', 'Accedi').click();
    cy.wait('@login');
    cy.location('pathname').should('eq', '/estensione');
    cy.location('search').should('eq', '?from=login');
  });
});

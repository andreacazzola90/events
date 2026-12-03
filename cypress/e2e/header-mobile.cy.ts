/// <reference types="cypress" />

describe('Mobile header', () => {
  beforeEach(() => {
    cy.intercept('GET', '/api/auth/session', {});
    cy.intercept('GET', '/api/favorites', []);
  });

  it('uses the dark app theme for browser and installed-app chrome', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('meta[name="theme-color"]').should('have.attr', 'content', '#2b2a28');
    cy.get('meta[name="apple-mobile-web-app-status-bar-style"]')
      .should('have.attr', 'content', 'black-translucent');
    cy.request('/manifest.json').its('body').should('include', {
      theme_color: '#2b2a28',
      background_color: '#2b2a28',
      display: 'standalone',
    });

    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu a[href="/eventi"]').click();
    cy.location('pathname').should('equal', '/eventi');
    cy.get('meta[name="theme-color"]').should('have.attr', 'content', '#2b2a28');
  });

  it('centers the brand and keeps secondary controls in the left menu', () => {
    cy.viewport(390, 844);
    cy.visit('/crea', { failOnStatusCode: false });
    cy.get('.site-header').should('be.visible');

    cy.get('.site-brand').then($brand => {
      const brand = $brand[0].getBoundingClientRect();
      expect(Math.abs((brand.left + brand.width / 2) - 195)).to.be.lessThan(2);
      cy.get('#mobile-navigation-menu').should('not.exist');
      cy.get('button[aria-label="Apri menu"]').then($button => {
        expect($button[0].getBoundingClientRect().left).to.be.at.least(16);
        expect($button[0].getBoundingClientRect().right).to.be.lessThan(brand.left);
      });
      cy.get('a.header-icon-control[href="/crea"]').then($button => {
        expect($button[0].getBoundingClientRect().left).to.be.greaterThan(brand.right);
        expect(390 - $button[0].getBoundingClientRect().right).to.be.at.least(16);
      });
    });

    cy.get('html').then($html => {
      expect($html[0].scrollWidth).to.be.at.most(390);
    });
    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu').should('be.visible').within(() => {
      cy.contains('Eventi').should('be.visible');
      cy.contains('Calendario').should('be.visible');
      cy.contains('Invia una segnalazione').should('be.visible');
      cy.contains('Scarica l’app').should('be.visible');
    });
    cy.get('#mobile-navigation-menu').should('have.attr', 'open');
    cy.get('#mobile-navigation-menu').then($menu => {
      const bounds = $menu[0].getBoundingClientRect();
      expect(bounds.left).to.equal(0);
      expect(bounds.top).to.equal(0);
      expect(bounds.width).to.equal(390);
      expect(bounds.height).to.equal(844);
    });
    cy.get('body').should('have.css', 'overflow', 'hidden');
    cy.focused().should('have.attr', 'aria-label', 'Chiudi menu');
    cy.get('#mobile-navigation-menu button[aria-label="Chiudi menu"]').click();
    cy.get('#mobile-navigation-menu').should('not.exist');
    cy.get('body').should('not.have.css', 'overflow', 'hidden');
    cy.focused().should('have.attr', 'aria-label', 'Apri menu');
  });

  it('handles native dialog cancellation and restores previous scroll styles', () => {
    cy.viewport(320, 568);
    cy.visit('/');
    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu button[aria-label="Chiudi menu"]').click();
    cy.get('#mobile-navigation-menu').should('not.exist');
    cy.get('body').then($body => { $body[0].style.overflow = 'clip'; });
    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu').trigger('cancel');
    cy.get('#mobile-navigation-menu').should('not.exist');
    cy.get('body').should($body => {
      expect($body[0].style.overflow).to.equal('clip');
    });
  });

  it('keeps the notification panel inside a short mobile viewport and scrolls its contents', () => {
    cy.viewport(320, 568);
    cy.intercept('GET', '/api/auth/session', {
      body: {
        user: { id: '7', name: 'Test User', email: 'test@example.com' },
        expires: '2099-01-01T00:00:00.000Z',
      },
    });
    const notifications = Array.from({ length: 14 }, (_, index) => ({
      id: `notification-${index}`,
      category: index === 0 ? 'creation' : 'event',
      title: `Notifica ${index + 1}`,
      message: `Dettagli della notifica ${index + 1}. `.repeat(12),
      href: index === 0 ? '/crea' : index === 13 ? '/events/review-event-42/edit' : null,
      createdAt: '2026-12-02T12:00:00.000Z',
      readAt: null,
    }));
    cy.intercept('GET', '/api/notifications', { body: { notifications, unreadCount: notifications.length } });
    cy.visit('/');
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.get('#notification-center-panel').should('be.visible').should($panel => {
      const bounds = $panel[0].getBoundingClientRect();
      expect(bounds.left).to.equal(0);
      expect(bounds.right).to.equal(320);
      expect(bounds.top).to.equal(0);
      expect(bounds.bottom).to.equal(568);
    });
    cy.get('[data-testid="notification-list"]').then($list => {
      expect($list[0].scrollHeight).to.be.greaterThan($list[0].clientHeight);
    }).scrollTo('bottom');
    cy.get('[data-testid="notification-list"]').then($list => {
      expect($list[0].scrollTop).to.be.greaterThan(0);
    });
    cy.get('#notification-center-panel li').first().find('a').should('not.exist');
    cy.get('#notification-center-panel li').last().should('be.visible').find('a')
      .should('have.attr', 'href', '/events/review-event-42/edit');
    cy.get('#notification-center-panel button[aria-label="Chiudi notifiche"]').click();
    cy.get('#notification-center-panel').should('not.exist');
    cy.focused().should('have.attr', 'aria-controls', 'notification-center-panel');
  });

  it('orders desktop controls and opens a notification panel on the right', () => {
    cy.viewport(1280, 800);
    cy.intercept('GET', '/api/notifications', {
      body: { notifications: [{
        id: 'notice', category: 'creation', title: 'Creazione completata',
        message: '1 evento creato.\n• Concerto', href: '/events/concerto',
        createdAt: '2026-12-02T12:00:00.000Z', readAt: null,
      }, {
        id: 'read-notice', category: 'event', title: 'Evento aggiornato',
        message: 'Dettagli aggiornati.', href: null,
        createdAt: '2026-12-01T12:00:00.000Z', readAt: '2026-12-01T13:00:00.000Z',
      }], unreadCount: 1 },
    });
    cy.intercept('GET', '/api/auth/session', {
      body: { user: { id: '7', name: 'Test User' }, expires: '2099-01-01T00:00:00.000Z' },
    });
    cy.visit('/');
    cy.get('button[aria-controls="notification-center-panel"]').should('have.css', 'cursor', 'pointer').then($bell => {
      const bell = $bell[0].getBoundingClientRect();
      cy.get('.mobile-create-control').contains('Crea evento').then($create => {
        expect(bell.right).to.be.at.most($create[0].getBoundingClientRect().left);
      });
      cy.get('.mobile-create-control').find('button[aria-label*="segnalazione"]').then($feedback => {
        expect($feedback[0].getBoundingClientRect().right).to.be.at.most(bell.left);
      });
    });
    cy.get('button[aria-controls="notification-center-panel"]').click();
    cy.get('#notification-center-panel').should('have.attr', 'open');
    cy.get('#notification-center-panel').should($panel => {
      const bounds = $panel[0].getBoundingClientRect();
      expect(bounds.width).to.equal(300);
      expect(bounds.height).to.equal(800);
      expect(bounds.right).to.equal(1280);
      expect(bounds.left).to.equal(980);
    });
    cy.get('#notification-center-title').should('have.css', 'font-size', '20px');
    cy.get('#notification-center-panel li').should('contain', 'Concerto');
    cy.get('#notification-center-panel li').first().should('have.css', 'background-color').and('not.equal', 'rgba(0, 0, 0, 0)');
    cy.get('#notification-center-panel li').eq(1).should('have.css', 'background-color', 'rgba(0, 0, 0, 0)');
    cy.get('[data-testid="notification-mark-read"]').should('have.css', 'cursor', 'pointer');
    cy.get('#notification-center-panel').trigger('cancel');
    cy.get('#notification-center-panel').should('not.exist');
  });

  it('offers a review destination and a per-notification read action', () => {
    cy.intercept('GET', '/api/auth/session', {
      body: {
        user: { id: '7', name: 'Test User', email: 'test@example.com' },
        expires: '2099-01-01T00:00:00.000Z',
      },
    });
    cy.intercept('GET', '/api/notifications', {
      body: {
        notifications: [{
          id: 'review-notification',
          category: 'creation',
          title: 'Serve una revisione',
          message: 'Controlla questo evento.',
          href: '/events/review-event-42/edit',
          createdAt: '2026-12-02T12:00:00.000Z',
          readAt: null,
        }, {
          id: 'review-without-link',
          category: 'creation',
          title: 'Serve una revisione',
          message: 'Controlla questa fonte.',
          href: null,
          createdAt: '2026-12-02T11:00:00.000Z',
          readAt: null,
        }],
        unreadCount: 2,
      },
    });
    cy.intercept('PATCH', '/api/notifications/review-notification', { body: { success: true } }).as('markRead');
    cy.intercept('PATCH', '/api/notifications/review-without-link', { body: { success: true } }).as('markReadWithoutLink');
    cy.visit('/');
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.get('#notification-center-panel').within(() => {
      cy.contains('a', 'Rivedi evento').should('have.attr', 'href', '/events/review-event-42/edit');
      cy.get('li').first().find('[data-testid="notification-mark-read"]').click();
    });
    cy.wait('@markRead');
    cy.get('#notification-center-panel').within(() => {
      cy.get('li').first().find('[data-testid="notification-read-state"]')
        .should('have.class', 'sr-only').and('have.text', 'Letta').and('not.be.visible');
      cy.get('li').first().find('[data-testid="notification-mark-read"]').should('not.exist');
      cy.get('li').eq(1).find('a').should('not.exist');
      cy.get('li').eq(1).find('[data-testid="notification-mark-read"]').click();
    });
    cy.wait('@markReadWithoutLink');
    cy.get('#notification-center-panel li').eq(1).find('[data-testid="notification-read-state"]')
      .should('have.class', 'sr-only').and('have.text', 'Letta').and('not.be.visible');
    cy.get('#notification-center-panel li').eq(1).find('[data-testid="notification-mark-read"]').should('not.exist');
    cy.get('button[aria-controls="notification-center-panel"]').should('have.attr', 'aria-label', 'Notifiche');
  });

  it('orders local review jobs with notifications and links to the private draft editor', () => {
    cy.intercept('GET', '/api/auth/session', {
      body: {
        user: { id: '7', name: 'Test User', email: 'test@example.com' },
        expires: '2099-01-01T00:00:00.000Z',
      },
    });
    cy.intercept('GET', '/api/notifications', {
      body: {
        notifications: [{
          id: 'newer-notification',
          category: 'event',
          title: 'Notifica recente',
          message: 'Aggiornamento recente.',
          href: null,
          createdAt: '2026-12-03T12:00:00.000Z',
          readAt: null,
        }, {
          id: 'older-notification',
          category: 'event',
          title: 'Notifica meno recente',
          message: 'Aggiornamento precedente.',
          href: null,
          createdAt: '2026-12-03T10:00:00.000Z',
          readAt: null,
        }],
        unreadCount: 2,
      },
    });
    cy.intercept('GET', '/api/event-creation-jobs', { body: { jobs: [{ id: 'review-job' }] } });
    cy.intercept('GET', '/api/event-creation-jobs/review-job', {
      body: {
        id: 'review-job',
        status: 'review',
        createdAt: '2026-12-03T11:00:00.000Z',
        events: [{ index: 0, status: 'review', title: 'Concerto', slug: 'bozza-concerto' }],
      },
    });
    cy.visit('/');
    cy.get('button[aria-label^="Notifiche"]').click();
    cy.get('#notification-center-panel li').should('have.length', 3);
    cy.get('#notification-center-panel li').eq(0).should('contain', 'Notifica recente');
    cy.get('#notification-center-panel li').eq(1).find('a')
      .should('have.attr', 'href', '/events/bozza-concerto/edit')
      .and('contain.text', 'Rivedi Concerto');
    cy.get('#notification-center-panel li').eq(2).should('contain', 'Notifica meno recente');
  });

  it('closes on navigation and when switching to desktop', () => {
    cy.viewport(390, 844);
    cy.visit('/');
    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu a[href="/eventi"]').click();
    cy.location('pathname').should('equal', '/eventi');
    cy.get('#mobile-navigation-menu').should('not.exist');
    cy.get('button[aria-label="Apri menu"]').click();
    cy.get('#mobile-navigation-menu a[href="/eventi"]').should('have.attr', 'aria-current', 'page');
    cy.viewport(1280, 800);
    cy.get('#mobile-navigation-menu').should('not.exist');
    cy.get('body').should('not.have.css', 'overflow', 'hidden');
    cy.get('.desktop-nav').should('be.visible');
  });

  for (const width of [320, 390, 768]) {
    it(`shows a clipped next date filter without a scrollbar at ${width}px`, () => {
      cy.viewport(width, 844);
      cy.intercept('GET', '/api/events?*', []).as('filteredEvents');
      cy.visit('/');
      cy.get('button[aria-label="Apri menu"]').click();
      cy.get('#mobile-navigation-menu button[aria-label="Chiudi menu"]').click();
      cy.get('#mobile-navigation-menu').should('not.exist');
      cy.get('.quick-filters-scroll').should('have.css', 'scrollbar-width', 'none');
      cy.get('.quick-filters-scroll').then($track => {
        const track = $track[0];
        const bounds = track.getBoundingClientRect();
        const lastButton = track.querySelector('button:last-child')!.getBoundingClientRect();
        expect(track.scrollWidth).to.be.greaterThan(track.clientWidth);
        expect(Math.abs(bounds.right - track.ownerDocument.documentElement.clientWidth)).to.be.lessThan(1);
        expect(lastButton.left).to.be.lessThan(bounds.right);
        expect(lastButton.right).to.be.greaterThan(bounds.right);
      });
      cy.get('.quick-filters-scroll').scrollTo('right');
      cy.get('.quick-filters-scroll button').last().should('be.visible');
      cy.get('.quick-filters-scroll button').last().click({ scrollBehavior: false });
      cy.wait('@filteredEvents');
      cy.get('.quick-filters-scroll button').last().should('have.attr', 'aria-pressed', 'true');
      cy.get('html').then($html => {
        expect($html[0].scrollWidth).to.be.at.most(width);
      });
    });
  }
});
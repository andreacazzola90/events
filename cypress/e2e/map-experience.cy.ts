/// <reference types="cypress" />

const mapEvents = [
  {
    id: 98001,
    title: "Concerto in piazza",
    description: `Musica dal vivo nel centro storico. ${"Una serata di musica per tutti. ".repeat(80)}`,
    imageUrl: "/icons/pwa-192.png",
    date: "2026-10-17",
    time: "20:30",
    location: "Piazza Rossi, Schio",
    organizer: "Comune di Schio",
    category: "musica",
    price: "Gratuito",
    latitude: 45.7175,
    longitude: 11.3593,
  },
  {
    id: 98002,
    title: "Mostra fotografica",
    description: "Esposizione di fotografia contemporanea",
    date: "2026-10-24",
    time: "18:00",
    location: "Villa Fabris, Thiene",
    organizer: "Associazione Cultura",
    category: "cultura",
    price: "5€",
    latitude: 45.7081,
    longitude: 11.4782,
  },
];

describe("Map event browsing", () => {
  beforeEach(() => {
    cy.clock(Date.UTC(2026, 9, 16, 10), ["Date"]);
    cy.intercept("GET", "/api/events?limit=500&includePast=true", { statusCode: 200, body: mapEvents }).as("mapEvents");
  });

  function openMap(width: number, height: number) {
    cy.viewport(width, height);
    cy.visit("/mappa");
    cy.wait("@mapEvents");
    cy.get(".map-event-card").should("have.length", 2);
  }

  it("keeps the mobile map visible while the event list is collapsed", () => {
    openMap(390, 844);
    cy.get("#map-event-list").should("not.be.visible");
    cy.get(".event-map-legend").should((panel) => {
      expect(panel[0].getBoundingClientRect().height).to.be.lessThan(150);
    });
    cy.get(".leaflet-container").should("be.visible");

    cy.get("button[aria-label='Apri lista eventi']").click();
    cy.get(".event-map-legend.is-open").should((panel) => {
      expect(panel[0].getBoundingClientRect().height).to.be.lessThan(844 * 0.8);
      expect(panel[0].getBoundingClientRect().height).to.be.greaterThan(200);
    });
    cy.get("#map-event-list .map-event-card").should("have.length", 2);
    cy.get("input[aria-label='Cerca eventi per titolo, descrizione o luogo']").type("Thiene");
    cy.get("#map-event-list .map-event-card").should("have.length", 1).and("contain", "Mostra fotografica");
  });

  [ [390, 844], [320, 568], [844, 390] ].forEach(([width, height]) => {
    it(`fits the event dialog on a ${width}x${height} screen`, () => {
      openMap(width, height);
      cy.get(".leaflet-marker-icon").first().click({ force: width > height });
      cy.get("dialog[open]").as("dialog").should("be.visible");
      cy.get("@dialog").find("img").should("be.visible");
      cy.get("@dialog").find("h3").should("be.visible").and("contain", "Concerto in piazza");
      cy.get("@dialog").find("details").should("not.have.attr", "open");
      cy.get("@dialog").find("summary").click();
      cy.get("@dialog").find("details").should("have.attr", "open");
      cy.get("@dialog").find("details").should("contain", "Musica dal vivo");
      cy.get("@dialog").should(($dialog) => {
        const rect = $dialog[0].getBoundingClientRect();
        expect(rect.top).to.be.at.least(0);
        expect(rect.bottom).to.be.at.most(height);
        expect(rect.left).to.be.at.least(0);
        expect(rect.right).to.be.at.most(width);
        expect($dialog[0].scrollHeight).to.be.greaterThan($dialog[0].clientHeight);
      });
      cy.get("@dialog").find("a").contains("Vedi Dettagli").scrollIntoView().should("be.visible");
      cy.get("@dialog").find("summary").scrollIntoView().click();
      cy.get("@dialog").find("details").should("not.have.attr", "open");
      cy.get("@dialog").find("button[aria-label='Chiudi dettagli evento']").scrollIntoView().click();
      cy.get("dialog").should("not.exist");
    });
  });

  it("keeps the desktop marker popup", () => {
    openMap(1280, 720);
    cy.get(".leaflet-marker-icon").first().click();
    cy.get(".leaflet-popup").should("be.visible").and("contain", "Concerto in piazza");
    cy.get("dialog").should("not.exist");
  });

  it("combines category and date filters and keeps a separate map-center and detail action", () => {
    openMap(1280, 720);
    cy.contains("button", "Weekend").click();
    cy.get(".map-event-card").should("have.length", 1).and("contain", "Concerto in piazza");
    cy.get("select[aria-label='Filtra per categoria']").select("musica");
    cy.get(".map-event-card").should("have.length", 1).and("contain", "Concerto in piazza");
    cy.get(".map-event-card button[aria-label^='Centra sulla mappa']")
      .click()
      .should("have.attr", "aria-pressed", "true");
    cy.get(".map-event-card a[aria-label='Apri dettagli: Concerto in piazza']")
      .should("have.attr", "href")
      .and("include", "/events/");
    cy.get(".map-event-card a[aria-label='Apri dettagli: Concerto in piazza']")
      .should("not.have.attr", "aria-pressed");
  });
});

describe("Events page unified search", () => {
  beforeEach(() => {
    cy.clock(Date.UTC(2026, 9, 16, 10), ["Date"]);
    cy.intercept("GET", "/api/events?*", { statusCode: 200, body: mapEvents }).as("events");
    cy.visit("/eventi");
    cy.wait("@events");
    cy.get(".event-card").should("have.length", 2);
  });

  it("searches place in the main field and shows the category icon", () => {
    cy.get("input[aria-label='Cerca eventi']").type("Thiene");
    cy.get(".event-card").should("have.length", 1).and("contain", "Mostra fotografica");
    cy.get("#event-location-filter").should("not.exist");
    cy.contains(".event-card-media span", "cultura").find("svg").should("be.visible");
  });

  it("lays out the desktop period buttons horizontally", () => {
    cy.viewport(1280, 720);
    cy.get('[aria-label="Periodo eventi"] button').then(($buttons) => {
      expect($buttons[1].getBoundingClientRect().left).to.be.greaterThan($buttons[0].getBoundingClientRect().left);
      expect($buttons[1].getBoundingClientRect().top).to.equal($buttons[0].getBoundingClientRect().top);
    });
  });

  it("shares filters, restores them on reload and supports browser history", () => {
    cy.visit("/eventi?campaign=test");
    cy.wait("@events");
    cy.contains("button", "Weekend").click();
    cy.get("#event-category-filter").select("musica");
    cy.get("input[aria-label='Cerca eventi']").type("Concerto");
    cy.contains("button", "Altri filtri").click();
    cy.get("input[aria-label='Organizzatore']").type("Comune");
    cy.location("search").should("include", "campaign=test")
      .and("include", "date=weekend")
      .and("include", "category=musica")
      .and("include", "search=Concerto")
      .and("include", "organizer=Comune");
    cy.get(".event-card").should("have.length", 1).and("contain", "Concerto in piazza");
    cy.reload();
    cy.wait("@events");
    cy.get("input[aria-label='Cerca eventi']").should("have.value", "Concerto");
    cy.get("#event-category-filter").should("have.value", "musica");
    cy.get("input[aria-label='Organizzatore']").should("have.value", "Comune");
    cy.contains("button", "Weekend").should("have.attr", "aria-pressed", "true");
    cy.get(".event-card").should("have.length", 1).and("contain", "Concerto in piazza");

    cy.contains("button", "Oggi").click();
    cy.go("back");
    cy.contains("button", "Weekend").should("have.attr", "aria-pressed", "true");
    cy.get(".event-card").should("have.length", 1);
    cy.contains("button", "Azzera filtri").click();
    cy.location("search").should("eq", "?campaign=test");
    cy.get(".event-card").should("have.length", 2);
  });

  it("restores shared custom dates and clears them when choosing a period", () => {
    cy.visit("/eventi?dateFrom=2026-10-24&dateTo=2026-10-24&organizer=Cultura");
    cy.wait("@events");
    cy.get("input[aria-label='Data di inizio']").should("have.value", "2026-10-24");
    cy.get("input[aria-label='Data di fine']").should("have.value", "2026-10-24");
    cy.get("input[aria-label='Organizzatore']").should("have.value", "Cultura");
    cy.get(".event-card").should("have.length", 1).and("contain", "Mostra fotografica");
    cy.get("input[aria-label='Data di inizio']").clear({ force: true }).type("2026-10-17", { force: true });
    cy.get("input[aria-label='Data di fine']").clear({ force: true }).type("2026-10-25", { force: true });
    cy.location("search").should("include", "date=custom")
      .and("include", "dateFrom=2026-10-17")
      .and("include", "dateTo=2026-10-25");
    cy.reload();
    cy.wait("@events");
    cy.get("input[aria-label='Data di inizio']").should("have.value", "2026-10-17");
    cy.get("input[aria-label='Data di fine']").should("have.value", "2026-10-25");
    cy.contains("button", "Weekend").click();
    cy.location("search").should("include", "date=weekend")
      .and("not.include", "dateFrom")
      .and("not.include", "dateTo");
  });
});

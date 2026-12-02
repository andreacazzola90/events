/// <reference types="cypress" />

interface SeededRelatedEvents {
  path: string;
  ids: number[];
}

describe("Related event views", () => {
  let eventIds: number[] = [];

  function setMotionPreference(value: "reduce" | "no-preference") {
    return cy.then(() =>
      Cypress.automation("remote:debugger:protocol", {
        command: "Emulation.setEmulatedMedia",
        params: {
          features: [{ name: "prefers-reduced-motion", value }],
        },
      }),
    );
  }

  function visitRelatedEvents(withBothSections = true) {
    cy.task<SeededRelatedEvents>("db:seedRelatedViewEvents", { withBothSections }).then(seed => {
      eventIds = seed.ids;
      cy.visit(seed.path);
    });
  }

  afterEach(() => {
    setMotionPreference("no-preference");
    if (eventIds.length > 0) {
      cy.task("db:deleteRelatedViewEvents", eventIds);
      eventIds = [];
    }
  });

  it("shows two complete mobile cards and a third peek, then synchronizes the grid switch", () => {
    cy.viewport(390, 844);
    setMotionPreference("no-preference");
    visitRelatedEvents();

    cy.get(".related-events-controls").should("have.length", 1).within(() => {
      cy.get("button").should("have.length", 2);
      cy.contains("button", "Carosello").should("have.attr", "aria-pressed", "true");
      cy.contains("button", "Griglia").should("have.attr", "aria-pressed", "false");
    });
    cy.get("[data-related-section]").should("have.length", 2).each(section => {
      cy.wrap(section).should("have.attr", "data-view", "carousel");
    });
    cy.get("[data-related-section='same-day'] .event-card").should("have.length", 4);
    cy.get("[data-related-section='similar'] .event-card").should("have.length.greaterThan", 0);
    cy.get("[data-related-section='same-day'] .event-card").first().should(card => {
      expect(getComputedStyle(card[0]).animationName).to.equal("related-card-enter");
      const animation = card[0].getAnimations()[0];
      expect(animation).to.exist;
      const firstKeyframe = (animation?.effect as KeyframeEffect | null)?.getKeyframes()[0];
      expect(firstKeyframe?.transform).to.contain("18px");
      expect(firstKeyframe?.transform).to.contain("0.96");
    });
    cy.get("[data-related-section='same-day'] .event-card-title").first().should("be.visible");

    cy.wait(520);
    cy.get("[data-related-section='same-day']").should(track => {
      const bounds = track[0].getBoundingClientRect();
      const cards = Array.from(track[0].querySelectorAll<HTMLElement>(".event-card"));
      expect(cards[0].getBoundingClientRect().right).to.be.at.most(bounds.right);
      expect(cards[1].getBoundingClientRect().right).to.be.at.most(bounds.right);
      expect(cards[2].getBoundingClientRect().left).to.be.lessThan(bounds.right);
      expect(cards[2].getBoundingClientRect().right).to.be.greaterThan(bounds.right);
      expect(track[0].scrollWidth).to.be.greaterThan(track[0].clientWidth);
    });

    cy.contains(".related-events-controls button", "Griglia").focus().type("{enter}");
    cy.get("[data-related-section]").each(section => {
      cy.wrap(section).should("have.attr", "data-view", "grid").and(sectionElement => {
        expect(getComputedStyle(sectionElement[0]).gridTemplateColumns.split(" ")).to.have.length(2);
        const card = sectionElement[0].querySelector<HTMLElement>(".event-card");
        expect(card && getComputedStyle(card).animationName).to.equal("none");
      });
    });
    cy.contains(".related-events-controls button", "Carosello")
      .should("have.attr", "aria-pressed", "false")
      .focus()
      .type("{enter}")
      .should("have.attr", "aria-pressed", "true");
    cy.get("[data-related-section]").each(section => cy.wrap(section).should("have.attr", "data-view", "carousel"));
    cy.get("[data-related-section='same-day'] .event-card").first().should(card => {
      expect(getComputedStyle(card[0]).animationName).to.equal("related-card-enter");
      expect(card[0].getAnimations().some(animation => animation.playState === "running")).to.equal(true);
    });
    cy.document().then(document => {
      expect(document.documentElement.scrollWidth).to.be.at.most(390);
    });
  });

  it("keeps the previous desktop carousel card width", () => {
    cy.viewport(1280, 900);
    setMotionPreference("no-preference");
    visitRelatedEvents();

    cy.get("[data-related-section='same-day']").should(track => {
      const card = track[0].querySelector<HTMLElement>(".event-card");
      expect(card).to.exist;
      expect(card!.getBoundingClientRect().width / track[0].clientWidth).to.be.closeTo(0.21, 0.02);
    });
  });

  it("keeps the selector available when only one related section has events", () => {
    cy.viewport(390, 844);
    visitRelatedEvents(false);

    cy.get(".related-events-controls").should("have.length", 1);
    cy.get("[data-related-section='same-day']").should("not.exist");
    cy.get("[data-related-section='similar'] .event-card").should("have.length.greaterThan", 0);
    cy.contains(".related-events-controls button", "Griglia").click();
    cy.get("[data-related-section='similar']")
      .should("have.attr", "data-view", "grid")
      .and(section => {
        expect(getComputedStyle(section[0]).gridTemplateColumns.split(" ")).to.have.length(2);
      });
  });

  it("does not animate carousel cards when reduced motion is requested", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();

    cy.get("[data-related-section='same-day'] .event-card").first()
      .should(card => expect(getComputedStyle(card[0]).animationName).to.equal("none"));
    cy.contains(".related-events-controls button", "Griglia").click();
    cy.contains(".related-events-controls button", "Carosello").click();
    cy.get("[data-related-section='same-day'] .event-card").first()
      .should(card => expect(getComputedStyle(card[0]).animationName).to.equal("none"));
    setMotionPreference("no-preference");
  });
});

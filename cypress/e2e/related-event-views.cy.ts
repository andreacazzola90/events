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
<<<<<<< Updated upstream
        params: {
          features: [{ name: "prefers-reduced-motion", value }],
        },
=======
        params: { features: [{ name: "prefers-reduced-motion", value }] },
>>>>>>> Stashed changes
      }),
    );
  }

  function visitRelatedEvents(withBothSections = true) {
    cy.task<SeededRelatedEvents>("db:seedRelatedViewEvents", { withBothSections }).then(seed => {
      eventIds = seed.ids;
<<<<<<< Updated upstream
      cy.visit(seed.path);
=======
      cy.visit(seed.path, {
        onBeforeLoad(win) {
          const events: string[] = [];
          (win as unknown as { relatedAnimations: string[] }).relatedAnimations = events;
          const transforms: string[] = [];
          (win as unknown as { relatedTransforms: string[] }).relatedTransforms = transforms;
          const observed: string[] = [];
          (win as unknown as { relatedObserved: string[] }).relatedObserved = observed;
          const observe = win.IntersectionObserver.prototype.observe;
          win.IntersectionObserver.prototype.observe = function (element: Element) {
            const name = (element as HTMLElement).dataset.relatedSection;
            if (name) observed.push(name);
            return observe.call(this, element);
          };
          win.document.addEventListener("animationstart", event => {
            if (event.animationName !== "related-card-enter") return;
            const track = (event.target as Element).closest<HTMLElement>("[data-related-section]");
            if (track?.dataset.relatedSection) {
              events.push(track.dataset.relatedSection);
              const animation = (event.target as Element).getAnimations().find(item =>
                (item as CSSAnimation).animationName === "related-card-enter",
              );
              const frames = (animation?.effect as KeyframeEffect | null)?.getKeyframes();
              if (frames?.[0]?.transform) transforms.push(String(frames[0].transform));
            }
          });
        },
      });
      cy.window().its("relatedObserved").should("include", withBothSections ? "same-day" : "similar");
    });
  }

  function showSection(section: string) {
    cy.get(`[data-related-section='${section}']`).then(track => {
      cy.window().then(win => {
        const top = win.scrollY + track[0].getBoundingClientRect().top - 120;
        win.scrollTo({ top, behavior: "instant" });
      });
    });
    cy.get(`[data-related-section='${section}']`).should(track => {
      const bounds = track[0].getBoundingClientRect();
      expect(bounds.top).to.be.lessThan(track[0].ownerDocument.defaultView!.innerHeight);
      expect(bounds.bottom).to.be.greaterThan(0);
    });
  }

  function animations(section: string) {
    return cy.window().its("relatedAnimations").then(value =>
      (value as string[]).filter(name => name === section).length,
    );
  }

  function expectAnimation(section: string, previous = 0) {
    cy.window().its("relatedAnimations").should(value => {
      expect((value as string[]).filter(name => name === section).length).to.be.greaterThan(previous);
>>>>>>> Stashed changes
    });
  }

  afterEach(() => {
    setMotionPreference("no-preference");
    if (eventIds.length > 0) {
      cy.task("db:deleteRelatedViewEvents", eventIds);
      eventIds = [];
    }
  });

<<<<<<< Updated upstream
  it("shows two complete mobile cards and a third peek, then synchronizes the grid switch", () => {
    cy.viewport(390, 844);
=======
  for (const width of [320, 390]) {
    it(`fits two cards and a third peek in both mobile carousels at ${width}px`, () => {
      cy.viewport(width, 844);
      setMotionPreference("reduce");
      visitRelatedEvents();

      cy.get("[data-related-section]").should("have.length", 2).each(section => {
        cy.wrap(section).should("have.attr", "data-view", "carousel").then(track => {
          const bounds = track[0].getBoundingClientRect();
          const cards = Array.from(track[0].querySelectorAll<HTMLElement>(".event-card"));
          expect(cards.length).to.be.at.least(3);
          const rects = cards.map(card => card.getBoundingClientRect());
          expect(rects[0].left).to.be.at.least(bounds.left - 1);
          expect(rects[1].right).to.be.at.most(bounds.right);
          expect(rects[2].left).to.be.lessThan(bounds.right);
          expect(rects[2].right).to.be.greaterThan(bounds.right);
          expect(track[0].scrollWidth).to.be.greaterThan(track[0].clientWidth);
        });
      });
      cy.get("[data-related-section='similar'] .event-card a.event-card-image-link").then(links => {
        const fixtureIds = eventIds.slice(-4);
        const found = Array.from(links).filter(link => fixtureIds.some(id => link.getAttribute("href")?.endsWith(`-${id}`)));
        expect(found.length).to.be.at.least(3);
      });
      cy.document().then(document => expect(document.documentElement.scrollWidth).to.be.at.most(width));
    });
  }

  it("animates each visible carousel on entry and after switching back, with accessible icon controls", () => {
    cy.viewport(390, 500);
>>>>>>> Stashed changes
    setMotionPreference("no-preference");
    visitRelatedEvents();

    cy.get(".related-events-controls").should("have.length", 1).within(() => {
<<<<<<< Updated upstream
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
=======
      cy.contains("button", "Carosello").should("have.attr", "aria-pressed", "true")
        .find("svg.lucide-gallery-horizontal-end[aria-hidden='true']").should("exist");
      cy.contains("button", "Griglia").should("have.attr", "aria-pressed", "false")
        .find("svg.lucide-grid-2x2[aria-hidden='true']").should("exist");
    });
    cy.get("[data-related-section]").should("not.have.attr", "data-entered");
    animations("same-day").should("equal", 0);
    animations("similar").should("equal", 0);

    showSection("same-day");
    cy.get("[data-related-section='same-day']").should("have.attr", "data-entered", "true");
    cy.get("[data-related-section='same-day'] .event-card").first().should(card => {
      expect(getComputedStyle(card[0]).animationName).to.equal("related-card-enter");
    });
    expectAnimation("same-day");
    cy.window().its("relatedTransforms").should(transforms => {
      expect(transforms as string[]).to.include("translate3d(18px, 0px, 0px) scale(0.96)");
    });
    animations("similar").should("equal", 0);
    showSection("similar");
    cy.get("[data-related-section='similar']").should("have.attr", "data-entered", "true");
    expectAnimation("similar");

    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.contains(".related-events-controls button", "Griglia").should("have.attr", "aria-pressed", "true");
    cy.get("[data-related-section]").each(section => {
      cy.wrap(section).should("have.attr", "data-view", "grid").and(track => {
        expect(getComputedStyle(track[0]).gridTemplateColumns.split(" ")).to.have.length(2);
        const card = track[0].querySelector<HTMLElement>(".event-card")!;
        expect(getComputedStyle(card).animationName).to.equal("none");
        const image = track[0].querySelector<HTMLElement>(".event-card-image")!;
        expect(getComputedStyle(image).animationName).to.equal("none");
      });
    });
    animations("same-day").then(previous => {
      cy.contains(".related-events-controls button", "Carosello").focus().should("be.focused")
        .click({ scrollBehavior: "center" });
      cy.contains(".related-events-controls button", "Carosello").should("have.attr", "aria-pressed", "true");
      cy.get("[data-related-section='same-day']").should(track => {
        const bounds = track[0].getBoundingClientRect();
        expect(bounds.top).to.be.lessThan(track[0].ownerDocument.defaultView!.innerHeight);
        expect(bounds.bottom).to.be.greaterThan(0);
      });
      cy.get("[data-related-section='same-day']").should("have.attr", "data-entered", "true");
      cy.get("[data-related-section='similar']").should("not.have.attr", "data-entered");
      cy.window().its("relatedAnimations").should(value => {
        expect((value as string[]).filter(name => name === "same-day").length).to.be.greaterThan(previous);
      });
    });
    animations("similar").then(previous => {
      showSection("similar");
      cy.get("[data-related-section='similar']").should("have.attr", "data-entered", "true");
      cy.window().its("relatedAnimations").should(value => {
        expect((value as string[]).filter(name => name === "similar").length).to.be.greaterThan(previous);
      });
>>>>>>> Stashed changes
    });
  });

  it("keeps the previous desktop carousel card width", () => {
    cy.viewport(1280, 900);
<<<<<<< Updated upstream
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
=======
    setMotionPreference("reduce");
    visitRelatedEvents();
    cy.get("[data-related-section='same-day']").should(track => {
      const card = track[0].querySelector<HTMLElement>(".event-card")!;
      expect(card.getBoundingClientRect().width / track[0].clientWidth).to.be.closeTo(0.21, 0.01);
    });
  });

  it("keeps the selector available with only one nonempty section", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents(false);
    cy.get("[data-related-section='same-day']").should("not.exist");
    cy.get("[data-related-section='similar'] .event-card").should("have.length.at.least", 3);
    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.get("[data-related-section='similar']").should("have.attr", "data-view", "grid");
  });

  it("never animates cards or images in reduced-motion mode, including on return to carousel", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();
    showSection("same-day");
    cy.get("[data-related-section='same-day']").should("have.attr", "data-entered", "true");
    cy.get("[data-related-section='same-day'] .event-card, [data-related-section='same-day'] .event-card-image")
      .each(element => expect(getComputedStyle(element[0]).animationName).to.equal("none"));
    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.contains(".related-events-controls button", "Carosello").click({ scrollBehavior: "center" });
    showSection("same-day");
    cy.get("[data-related-section='same-day']").should("have.attr", "data-entered", "true");
    animations("same-day").should("equal", 0);
    cy.get("[data-related-section='same-day'] .event-card, [data-related-section='same-day'] .event-card-image")
      .each(element => expect(getComputedStyle(element[0]).animationName).to.equal("none"));
>>>>>>> Stashed changes
  });
});

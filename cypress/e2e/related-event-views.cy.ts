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
        params: { features: [{ name: "prefers-reduced-motion", value }] },
      }),
    );
  }

  function visitRelatedEvents(withBothSections = true) {
    cy.task<SeededRelatedEvents>("db:seedRelatedViewEvents", { withBothSections }).then(seed => {
      eventIds = seed.ids;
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

  afterEach(() => {
    setMotionPreference("no-preference");
    if (eventIds.length > 0) {
      cy.task("db:deleteRelatedViewEvents", eventIds);
      eventIds = [];
    }
  });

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
        const found = Array.from(links).filter(link =>
          fixtureIds.some(id => link.getAttribute("href")?.endsWith(`-${id}`)),
        );
        expect(found.length).to.be.at.least(3);
      });
      cy.document().then(document => expect(document.documentElement.scrollWidth).to.be.at.most(width));
    });
  }

  it("shows a scroll hint only for carousels with overflowing cards", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();

    for (const section of ["same-day", "similar"]) {
      cy.get(`[data-related-section='${section}']`)
        .should("have.attr", "aria-describedby", `${section}-events-scroll-hint`);
      cy.get(`#${section}-events-scroll-hint`).should("be.visible").and("contain", "Scorri le card")
        .find("svg").should(icon => expect(getComputedStyle(icon[0]).animationName).to.equal("none"));
    }

    cy.get("[data-related-section='same-day'] .event-card").each(card => {
      card[0].style.flexBasis = "10%";
    });
    cy.get("#same-day-events-scroll-hint").should("not.exist");
    cy.get("[data-related-section='same-day'] .event-card").each(card => {
      card[0].style.removeProperty("flex-basis");
    });
    cy.get("#same-day-events-scroll-hint").should("be.visible");

    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.get(".related-events-scroll-hint").should("not.exist");
    cy.get("[data-related-section]").should("not.have.attr", "aria-describedby");
    cy.contains(".related-events-controls button", "Carosello").click({ scrollBehavior: "center" });
    cy.get(".related-events-scroll-hint").should("have.length", 2);
  });

  it("scrolls both carousels over the cards without a visible scrollbar", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();

    for (const section of ["same-day", "similar"]) {
      showSection(section);
      cy.get(`[data-related-section='${section}']`).should(track => {
        expect(getComputedStyle(track[0]).scrollbarWidth).to.equal("none");
        expect(getComputedStyle(track[0], "::-webkit-scrollbar").display).to.equal("none");
      }).then(track => {
        track[0].scrollLeft = 0;
        const event = new WheelEvent("wheel", { deltaY: 400, bubbles: true, cancelable: true });
        track[0].querySelector(".event-card")!.dispatchEvent(event);
        expect(event.defaultPrevented).to.equal(true);
      });
      cy.get(`[data-related-section='${section}']`).should(track => expect(track[0].scrollLeft).to.be.greaterThan(0));
    }

    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.get("[data-related-section='similar']").then(track => {
      const event = new WheelEvent("wheel", { deltaY: 400, bubbles: true, cancelable: true });
      track[0].querySelector(".event-card")!.dispatchEvent(event);
      expect(event.defaultPrevented).to.equal(false);
    });
  });

  it("drags cards with a mouse without breaking ordinary link clicks", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();
    cy.location("pathname").as("relatedPath");
    showSection("same-day");
    cy.get("[data-related-section='same-day']").then(async track => {
      track[0].scrollLeft = 0;
      const bounds = track[0].getBoundingClientRect();
      const send = (type: string, x: number, buttons: number) => Cypress.automation("remote:debugger:protocol", {
        command: "Input.dispatchMouseEvent",
        params: { type, x, y: bounds.top + bounds.height / 2, button: "left", buttons, clickCount: 1 },
      });
      await send("mouseMoved", bounds.left + bounds.width * 0.75, 0);
      await send("mousePressed", bounds.left + bounds.width * 0.75, 1);
      await send("mouseMoved", bounds.left + bounds.width * 0.25, 1);
      await send("mouseReleased", bounds.left + bounds.width * 0.25, 0);
    });
    cy.get("[data-related-section='same-day']").should(track => expect(track[0].scrollLeft).to.be.greaterThan(0));
    cy.get<string>("@relatedPath").then(path => cy.location("pathname").should("equal", path));
    cy.get("[data-related-section='same-day'] a.event-card-image-link").first().then(link => {
      link[0].addEventListener("click", event => {
        event.preventDefault();
        link[0].dataset.clicked = "true";
      }, { once: true });
    }).click().should("have.attr", "data-clicked", "true");
  });

  it("animates visible carousels on entry and after switching back, with accessible controls", () => {
    cy.viewport(390, 500);
    setMotionPreference("no-preference");
    visitRelatedEvents();

    cy.get(".related-events-controls").should("have.length", 1).within(() => {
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
    cy.window().its("relatedTransforms").should(transforms => {
      expect(transforms as string[]).to.include("translate3d(18px, 0px, 0px) scale(0.96)");
    });
    animations("similar").should("equal", 0);
    showSection("similar");
    cy.get("[data-related-section='similar']").should("have.attr", "data-entered", "true");
    cy.get("[data-related-section='similar'] .event-card").first().should(card => {
      expect(getComputedStyle(card[0]).animationName).to.equal("related-card-enter");
    });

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
      cy.get("[data-related-section='same-day']").should("have.attr", "data-entered", "true");
      cy.window().its("relatedAnimations").should(value => {
        expect((value as string[]).filter(name => name === "same-day").length).to.be.greaterThan(previous);
      });
    });
  });

  it("keeps the previous desktop carousel card width", () => {
    cy.viewport(1280, 900);
    setMotionPreference("reduce");
    visitRelatedEvents();
    cy.get("[data-related-section='same-day']").should(track => {
      const card = track[0].querySelector<HTMLElement>(".event-card")!;
      expect(card.getBoundingClientRect().width / track[0].clientWidth).to.be.closeTo(0.21, 0.01);
    });
  });

  it("keeps the selector available with one nonempty section", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents(false);
    cy.get("[data-related-section='same-day']").should("not.exist");
    cy.get("[data-related-section='similar'] .event-card").should("have.length.at.least", 3);
    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.get("[data-related-section='similar']").should("have.attr", "data-view", "grid");
  });

  it("does not animate cards or images when reduced motion is requested", () => {
    cy.viewport(390, 844);
    setMotionPreference("reduce");
    visitRelatedEvents();
    showSection("same-day");
    cy.get("[data-related-section='same-day'] .event-card, [data-related-section='same-day'] .event-card-image")
      .each(element => expect(getComputedStyle(element[0]).animationName).to.equal("none"));
    cy.contains(".related-events-controls button", "Griglia").click({ scrollBehavior: "center" });
    cy.contains(".related-events-controls button", "Carosello").click({ scrollBehavior: "center" });
    showSection("same-day");
    animations("same-day").should("equal", 0);
    cy.get("[data-related-section='same-day'] .event-card, [data-related-section='same-day'] .event-card-image")
      .each(element => expect(getComputedStyle(element[0]).animationName).to.equal("none"));
  });
});

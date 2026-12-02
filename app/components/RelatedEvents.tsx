"use client";

import { useState, type ReactNode } from "react";

interface RelatedEventsProps {
  sameDayEvents: ReactNode[];
  similarEvents: ReactNode[];
}

type RelatedEventsView = "carousel" | "grid";

export default function RelatedEvents({
  sameDayEvents,
  similarEvents,
}: RelatedEventsProps) {
  const [view, setView] = useState<RelatedEventsView>("carousel");

  if (sameDayEvents.length === 0 && similarEvents.length === 0) return null;

  return (
    <div className="related-events">
      <div className="related-events-controls" role="group" aria-label="Vista degli eventi correlati">
        <button
          type="button"
          aria-pressed={view === "carousel"}
          onClick={() => setView("carousel")}
        >
          Carosello
        </button>
        <button
          type="button"
          aria-pressed={view === "grid"}
          onClick={() => setView("grid")}
        >
          Griglia
        </button>
      </div>

      {sameDayEvents.length > 0 && (
        <section className="event-related-section" aria-labelledby="same-day-events-heading">
          <h2 id="same-day-events-heading" className="text-3xl font-black tracking-[-0.06em] mb-6">
            Altri Eventi dello Stesso Giorno
          </h2>
          <div
            id="same-day-events"
            role="region"
            aria-labelledby="same-day-events-heading"
            tabIndex={0}
            data-related-section="same-day"
            data-view={view}
            className="related-events-track"
          >
            {sameDayEvents}
          </div>
        </section>
      )}

      {similarEvents.length > 0 && (
        <section className="event-related-section" aria-labelledby="similar-events-heading">
          <h2 id="similar-events-heading" className="text-3xl font-black tracking-[-0.06em] mb-6">
            Eventi Simili
          </h2>
          <div
            id="similar-events"
            role="region"
            aria-labelledby="similar-events-heading"
            tabIndex={0}
            data-related-section="similar"
            data-view={view}
            className="related-events-track"
          >
            {similarEvents}
          </div>
        </section>
      )}
    </div>
  );
}

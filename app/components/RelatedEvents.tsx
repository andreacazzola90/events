"use client";

import { GalleryHorizontalEnd, Grid2X2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

interface RelatedEventsProps {
  sameDayEvents: ReactNode[];
  similarEvents: ReactNode[];
}

type RelatedEventsView = "carousel" | "grid";

function RelatedSection({
  id,
  title,
  events,
  view,
  carouselVersion,
}: {
  id: "same-day" | "similar";
  title: string;
  events: ReactNode[];
  view: RelatedEventsView;
  carouselVersion: number;
}) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [animatedVersion, setAnimatedVersion] = useState<number | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || view !== "carousel" || animatedVersion === carouselVersion || !("IntersectionObserver" in window)) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setAnimatedVersion(carouselVersion);
        observer.disconnect();
      }
    });
    observer.observe(track);
    return () => observer.disconnect();
  }, [view, carouselVersion, animatedVersion]);

  const headingId = `${id}-events-heading`;
  return (
    <section className="event-related-section" aria-labelledby={headingId}>
      <h2 id={headingId} className="text-3xl font-black tracking-[-0.06em] mb-6">{title}</h2>
      <div
        ref={trackRef}
        id={`${id}-events`}
        role="region"
        aria-labelledby={headingId}
        tabIndex={0}
        data-related-section={id}
        data-view={view}
        data-entered={view === "carousel" && animatedVersion === carouselVersion ? "true" : undefined}
        className="related-events-track"
      >
        {events}
      </div>
    </section>
  );
}

export default function RelatedEvents({
  sameDayEvents,
  similarEvents,
}: RelatedEventsProps) {
  const [view, setView] = useState<RelatedEventsView>("carousel");
  const [carouselVersion, setCarouselVersion] = useState(0);

  if (sameDayEvents.length === 0 && similarEvents.length === 0) return null;

  return (
    <div className="related-events">
      <div className="related-events-controls" role="group" aria-label="Vista degli eventi correlati">
        <button
          type="button"
          aria-pressed={view === "carousel"}
          onClick={() => {
            if (view !== "carousel") {
              setCarouselVersion(version => version + 1);
              setView("carousel");
            }
          }}
        >
          <GalleryHorizontalEnd aria-hidden="true" size={18} />
          Carosello
        </button>
        <button
          type="button"
          aria-pressed={view === "grid"}
          onClick={() => setView("grid")}
        >
          <Grid2X2 aria-hidden="true" size={18} />
          Griglia
        </button>
      </div>

      {sameDayEvents.length > 0 && (
        <RelatedSection id="same-day" title="Altri Eventi dello Stesso Giorno"
          events={sameDayEvents} view={view} carouselVersion={carouselVersion} />
      )}

      {similarEvents.length > 0 && (
        <RelatedSection id="similar" title="Eventi Simili"
          events={similarEvents} view={view} carouselVersion={carouselVersion} />
      )}
    </div>
  );
}

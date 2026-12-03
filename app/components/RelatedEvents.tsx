"use client";

import { ArrowLeftRight, GalleryHorizontalEnd, Grid2X2 } from "lucide-react";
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
  const [canScroll, setCanScroll] = useState(false);
  const drag = useRef<{ pointerId: number; x: number; scrollLeft: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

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

  useEffect(() => {
    const track = trackRef.current;
    if (!track || view !== "carousel") return;

    const updateScrollability = () => setCanScroll(track.scrollWidth > track.clientWidth);
    updateScrollability();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateScrollability);
    observer?.observe(track);
    Array.from(track.children).forEach(child => observer?.observe(child));
    window.addEventListener("resize", updateScrollability);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", updateScrollability);
    };
  }, [view, events.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || view !== "carousel") return;

    const scrollCards = (event: WheelEvent) => {
      if (event.ctrlKey || event.metaKey || event.shiftKey || event.deltaX !== 0 || event.deltaY === 0) return;
      const maxScroll = track.scrollWidth - track.clientWidth;
      if (maxScroll <= 0 || (event.deltaY < 0 && track.scrollLeft <= 0) ||
          (event.deltaY > 0 && track.scrollLeft >= maxScroll - 1)) return;
      const multiplier = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? track.clientWidth : 1;
      event.preventDefault();
      track.scrollLeft += event.deltaY * multiplier;
    };

    track.addEventListener("wheel", scrollCards, { passive: false });
    return () => track.removeEventListener("wheel", scrollCards);
  }, [view]);

  const headingId = `${id}-events-heading`;
  const hintId = `${id}-events-scroll-hint`;
  const showScrollHint = view === "carousel" && canScroll;
  return (
    <section className="event-related-section" aria-labelledby={headingId}>
      <div className="related-events-heading">
        <h2 id={headingId} className="text-3xl font-black tracking-[-0.06em]">{title}</h2>
        {showScrollHint && (
          <span id={hintId} className="related-events-scroll-hint">
            <ArrowLeftRight size={18} aria-hidden="true" />
            Scorri le card
          </span>
        )}
      </div>
      <div
        ref={trackRef}
        id={`${id}-events`}
        role="region"
        aria-labelledby={headingId}
        aria-describedby={showScrollHint ? hintId : undefined}
        tabIndex={0}
        data-related-section={id}
        data-view={view}
        data-entered={view === "carousel" && animatedVersion === carouselVersion ? "true" : undefined}
        className="related-events-track"
        onPointerDown={event => {
          suppressClick.current = false;
          if (view !== "carousel" || event.pointerType !== "mouse" || event.button !== 0 ||
              event.currentTarget.scrollWidth <= event.currentTarget.clientWidth ||
              (event.target instanceof Element && event.target.closest("button, input, select, textarea"))) return;
          drag.current = { pointerId: event.pointerId, x: event.clientX, scrollLeft: event.currentTarget.scrollLeft, moved: false };
        }}
        onPointerMove={event => {
          const current = drag.current;
          if (!current || current.pointerId !== event.pointerId) return;
          const distance = event.clientX - current.x;
          if (!current.moved && Math.abs(distance) < 6) return;
          if (!current.moved) {
            current.moved = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            event.currentTarget.dataset.dragging = "true";
          }
          event.preventDefault();
          event.currentTarget.scrollLeft = current.scrollLeft - distance;
        }}
        onPointerUp={event => {
          if (drag.current?.pointerId !== event.pointerId) return;
          suppressClick.current = drag.current.moved;
          drag.current = null;
          delete event.currentTarget.dataset.dragging;
          if (suppressClick.current) window.setTimeout(() => { suppressClick.current = false; }, 0);
        }}
        onPointerCancel={event => {
          drag.current = null;
          delete event.currentTarget.dataset.dragging;
        }}
        onClickCapture={event => {
          if (!suppressClick.current) return;
          event.preventDefault();
          event.stopPropagation();
          suppressClick.current = false;
        }}
        onDragStart={event => {
          if (view === "carousel") event.preventDefault();
        }}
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

import Image from 'next/image';
import type { Metadata } from 'next';
import { cache } from 'react';
import { unstable_cache } from 'next/cache';
import { CalendarIcon, ClockIcon, MapPinIcon } from '../../components/EventIcons';
import { generateUniqueSlug, getPrimaryLocationToken } from '../../../lib/slug-utils';
import { getEventBreadcrumbJsonLd, getEventIdFromSlug, getEventJsonLd, getEventMetadata, getEventPath, getEventStartDate } from '../../../lib/event-seo';
import { publicPageMetadata, serializeJsonLd } from '../../../lib/seo-metadata';
import { TransitionLink } from '../../components/TransitionLink';
import PageHeading from '../../components/PageHeading';
import EventCategoryBadge from '../../components/EventCategoryBadge';
import EventPreview from '../../components/EventPreview';
import { prisma } from '../../lib/prisma';
import FavoriteButton from '../../components/FavoriteButton';
import { notFound, permanentRedirect } from 'next/navigation';
import { getServerSession } from 'next-auth/next';
import { authOptions } from '../../../pages/api/auth/[...nextauth]';
import { calendarToday } from '../../../lib/calendar-view';
import { PUBLIC_EVENTS_TAG } from '../../../lib/public-event-cache';

export const dynamic = 'force-dynamic';

function isAdminEventSession(session: any): boolean {
    const user = session?.user as any;
    const email = (user?.email || '').toLowerCase();
    return user?.role === 'admin' || user?.type === 'admin' || email === 'andreacazzola90@gmail.com';
}

export async function generateMetadata(
    { params }: { params: Promise<{ slug: string }> }
): Promise<Metadata> {
    const { slug } = await params;
    const event = await getEvent(slug, false);

    if (!event) {
        return {
            ...publicPageMetadata({
                title: "Evento non trovato",
                description: "L'evento che stai cercando non esiste o è stato rimosso.",
                path: `/events/${encodeURIComponent(slug)}`,
            }),
            robots: { index: false, follow: false, googleBot: { index: false, follow: false } },
        };
    }

    return getEventMetadata(event);
}

const getEventData = (id: number, publicOnly: boolean) => prisma.event.findUnique({
    where: publicOnly ? { id, isPublished: true } : { id },
    select: {
        id: true, title: true, date: true, time: true, description: true,
        location: true, latitude: true, longitude: true, organizer: true,
        endDate: true, endTime: true, address: true, performerName: true,
        performerType: true, organizerUrl: true, price: true, offerUrl: true,
        offerAvailability: true, offerValidFrom: true, eventStatus: true,
        imageUrl: true, updatedAt: true, category: true,
        isPublished: true, sourceUrl: true, createdById: true,
        media: {
            orderBy: { position: 'asc' },
            select: { id: true, kind: true, url: true, fileName: true, sizeBytes: true },
        },
        eventSeries: { select: { title: true, slug: true, isPublished: true } },
    },
});

const getPublicEvent = unstable_cache(
    (id: number) => getEventData(id, true),
    ['public-event-detail'],
    { tags: [PUBLIC_EVENTS_TAG], revalidate: 60 },
);

const getEvent = cache(async (slug: string, includeDrafts: boolean) => {
    const id = getEventIdFromSlug(slug);
    if (!id) return null;
    return includeDrafts ? getEventData(id, false) : getPublicEvent(id);
});

function getPreviewImageUrls(event: { imageUrl: string | null; media?: { url: string }[] }) {
    return [...new Set([event.imageUrl, ...(event.media ?? []).map((image) => image.url)].filter((url): url is string => Boolean(url)))].slice(0, 5);
}

const getSameDayEvents = unstable_cache(async (date: string, currentEventId: number) => {
    const events = await prisma.event.findMany({
        where: {
            isPublished: true,
            date: date,
            id: { not: currentEventId },
        },
        select: {
            id: true,
            title: true,
            imageUrl: true,
            description: true,
            date: true,
            time: true,
            location: true,
            organizer: true,
            category: true,
            price: true,
            media: {
                where: { kind: 'image' },
                select: { url: true },
                orderBy: { position: 'asc' },
                take: 4,
            },
        },
    });
    return events;
}, ['public-same-day-events'], { tags: [PUBLIC_EVENTS_TAG], revalidate: 60 });

const getSimilarEvents = unstable_cache(async (id: number, category: string, location: string, today: string) => {
    const primaryLocationToken = getPrimaryLocationToken(location);
    const nextWeek = new Date(Date.parse(today) + 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

    const similarEvents = await prisma.event.findMany({
        where: {
            AND: [
                { isPublished: true },
                { id: { not: id } }, // Exclude current event
                { date: { gte: today } },
                {
                    OR: [
                        ...(category ? [{ category }] : []), // Same category
                        ...(primaryLocationToken ? [{ location: { contains: primaryLocationToken } }] : []), // Same city/area
                        { date: { lte: nextWeek } },
                    ]
                }
            ]
        },
        take: 6, // Limit to 6 similar events
        orderBy: [
            { category: 'desc' }, // Prioritize same category
            { date: 'asc' } // Then by date
        ],
        select: {
            id: true,
            title: true,
            imageUrl: true,
            description: true,
            date: true,
            time: true,
            location: true,
            organizer: true,
            category: true,
            price: true,
            media: {
                where: { kind: 'image' },
                select: { url: true },
                orderBy: { position: 'asc' },
                take: 4,
            },
        },
    });
    return similarEvents;
}, ['public-similar-events'], { tags: [PUBLIC_EVENTS_TAG], revalidate: 60 });

export default async function EventDetailPage({ params }: { params: Promise<{ slug: string }> }) {
    const { slug } = await params;
    const session = await getServerSession(authOptions as any);
    const isAdmin = isAdminEventSession(session);
    const event = await getEvent(slug, isAdmin);

    if (!event) {
        notFound();
    }

    const canonicalPath = getEventPath(event);
    if (`/events/${slug}` !== canonicalPath) {
        permanentRedirect(canonicalPath);
    }
    const eventJsonLd = getEventJsonLd(event);
    const startDate = getEventStartDate(event.date, event.time);

    const [sameDayEvents, similarEvents] = await Promise.all([
        getSameDayEvents(event.date, event.id),
        getSimilarEvents(event.id, event.category, event.location, calendarToday()),
    ]);
    const sessionUser = (session as any)?.user as any;
    const sessionUserId = parseInt((sessionUser?.id || '').toString(), 10);

    const canEdit =
        isAdmin ||
        (!Number.isNaN(sessionUserId) && event.createdById === sessionUserId);

    return (
        <div className="min-h-screen page-shell w-full event-detail-page">
            {eventJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(eventJsonLd) }} />}
            <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(getEventBreadcrumbJsonLd(event)) }} />
            <div className="editorial-container">
                <div className="w-full space-y-8">
                    <div className="event-detail-layout">
                        <div className="event-image-sticky">
                            {event.imageUrl && (
                                <div className="relative group event-image-container">
                                    {event.isPublished && <FavoriteButton eventId={event.id} />}
                                    <Image
                                        src={event.imageUrl}
                                        alt={event.title}
                                        width={800}
                                        height={600}
                                        quality={75}
                                        className="w-full h-64 sm:h-80 lg:h-[30rem] object-cover transition-all duration-700"
                                        sizes="(min-width: 1024px) 50vw, 100vw"
                                        preload
                                        fetchPriority="high"
                                    />
                                </div>
                            )}
                            {!event.imageUrl && (
                                <div className="relative group event-image-container" />
                            )}
                        </div>

                        <div className="event-detail-content">
                            <div className="surface-panel p-5 md:p-8">
                                <div className="space-y-8">
                                    <PageHeading
                                        className="page-heading-compact"
                                        kicker="Evento"
                                        title={event.title}
                                        description={event.eventSeries?.isPublished ? (
                                            <TransitionLink
                                                href={`/rassegne/${event.eventSeries.slug}`}
                                                className="font-semibold underline underline-offset-4"
                                            >
                                                Programma completo: {event.eventSeries.title}
                                            </TransitionLink>
                                        ) : undefined}
                                        action={canEdit ? (
                                            <TransitionLink
                                                href={`/events/${slug}/edit`}
                                                className="industrial-link industrial-link-primary no-underline hover:no-underline whitespace-nowrap"
                                            >
                                                ✏️ Modifica <span aria-hidden="true">↗</span>
                                            </TransitionLink>
                                        ) : undefined}
                                    />
                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-base">
                                        <div className="space-y-4">
                                            <p className="flex items-center gap-3"><CalendarIcon className="w-5 h-5 text-[var(--accent)] shrink-0" /> {startDate ? <time dateTime={startDate.slice(0, 10)}>{event.date}</time> : <span>{event.date}</span>}</p>
                                            <p className="flex items-center gap-3"><ClockIcon className="w-5 h-5 text-[var(--accent)] shrink-0" /> {startDate?.includes('T') ? <time dateTime={startDate}>{event.time}</time> : <span>{event.time}</span>}</p>
                                            <p className="flex items-center gap-3">
                                                <MapPinIcon className="w-5 h-5 text-[var(--accent)] shrink-0" />
                                                <a
                                                    href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.location)}`}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    className="underline underline-offset-4 transition-colors"
                                                >
                                                    {event.location}
                                                </a>
                                            </p>
                                        </div>
                                        <div className="space-y-4">
                                            {event.category && <EventCategoryBadge category={event.category} variant="dark" />}
                                            {event.organizer && <p className="flex items-center gap-3"><span className="text-xl shrink-0">👤</span> <span>{event.organizer}</span></p>}
                                            {event.price && <p className="flex items-center gap-3"><span className="text-xl shrink-0">💰</span> <span>{event.price}</span></p>}
                                        </div>
                                    </div>

                                    <div className="border-t border-[var(--line)] pt-6">
                                        <div className="flex items-start gap-3">
                                            <svg className="w-7 h-7 text-[#d65a38] shrink-0 mt-1" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 00-3.375-3.375h-1.5A1.125 1.125 0 0113.5 7.125v-1.5a3.375 3.375 0 00-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 00-9-9z" />
                                            </svg>
                                            <p className="whitespace-pre-wrap text-base leading-relaxed flex-1">{event.description}</p>
                                        </div>
                                    </div>

                                    {event.sourceUrl && (
                                        <div className="border-t border-[var(--line)] pt-6">
                                            <div className="flex items-start gap-3">
                                                <svg className="w-6 h-6 text-[#d65a38] shrink-0 mt-1" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                                                    <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m13.35-.622l1.757-1.757a4.5 4.5 0 00-6.364-6.364l-4.5 4.5a4.5 4.5 0 001.242 7.244" />
                                                </svg>
                                                <a
                                                    href={event.sourceUrl}
                                                    target="_blank"
                                                    rel="noopener noreferrer nofollow"
                                                    className="underline underline-offset-4 text-base break-all flex-1"
                                                >
                                                    {event.sourceUrl}
                                                </a>
                                            </div>
                                        </div>
                                    )}

                                    {event.media?.length > 0 && (
                                        <section className="border-t border-[var(--line)] pt-6 space-y-4" aria-labelledby="event-media-heading">
                                            <h2 id="event-media-heading" className="text-xl font-bold">Immagini e documenti</h2>
                                            {event.media.some((media: { kind: string }) => media.kind === 'image') && (
                                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                                                    {event.media.filter((media: { kind: string }) => media.kind === 'image').map((media: { id: number; url: string; fileName: string }) => (
                                                        <a key={media.id} href={media.url} target="_blank" rel="noreferrer" className="block overflow-hidden border border-[var(--line)] bg-[var(--surface-strong)]">
                                                            <Image src={media.url} alt={media.fileName} width={480} height={320} unoptimized className="w-full aspect-[3/2] object-cover" />
                                                            <span className="block px-2 py-1 text-xs truncate">{media.fileName}</span>
                                                        </a>
                                                    ))}
                                                </div>
                                            )}
                                            {event.media.some((media: { kind: string }) => media.kind === 'pdf') && (
                                                <ul className="space-y-2">
                                                    {event.media.filter((media: { kind: string }) => media.kind === 'pdf').map((media: { id: number; url: string; fileName: string; sizeBytes: number }) => (
                                                        <li key={media.id}>
                                                            <a href={media.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 underline underline-offset-4">
                                                                <span aria-hidden="true" className="text-xs font-bold text-[var(--accent-ink)]">PDF</span>
                                                                <span>{media.fileName}</span>
                                                                <span className="text-xs text-[var(--foreground-muted)]">({(media.sizeBytes / (1024 * 1024)).toFixed(1)} MB)</span>
                                                            </a>
                                                        </li>
                                                    ))}
                                                </ul>
                                            )}
                                        </section>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {sameDayEvents.length > 0 && (
                    <div className="event-related-section surface-panel p-5 md:p-8 w-full max-w-full">
                            <h2 id="same-day-events-heading" className="text-3xl font-black tracking-[-0.06em] mb-6">Altri Eventi dello Stesso Giorno</h2>
                            <div role="region" aria-labelledby="same-day-events-heading" tabIndex={0} className="grid grid-flow-col auto-cols-[75%] sm:auto-cols-[43%] lg:auto-cols-[21%] gap-5 overflow-x-auto overscroll-x-contain pt-1 pb-4">
                                {sameDayEvents.map((sameDayEvent) => (
                                    <EventPreview
                                        key={sameDayEvent.id}
                                        eventId={sameDayEvent.id}
                                        href={`/events/${generateUniqueSlug(sameDayEvent.title, sameDayEvent.id)}`}
                                        title={sameDayEvent.title}
                                        imageUrl={sameDayEvent.imageUrl}
                                        imageUrls={getPreviewImageUrls(sameDayEvent)}
                                        description={sameDayEvent.description}
                                        date={sameDayEvent.date}
                                        time={sameDayEvent.time}
                                        location={sameDayEvent.location}
                                        organizer={sameDayEvent.organizer}
                                        category={sameDayEvent.category}
                                        price={sameDayEvent.price}
                                        showFavorite={false}
                                        imageSizes="(min-width: 1024px) 21vw, (min-width: 640px) 43vw, 75vw"
                                    />
                                ))}
                            </div>
                        </div>
                    )}

                    {similarEvents.length > 0 && (
                        <div className="event-related-section surface-panel p-5 md:p-8 w-full max-w-full">
                            <h2 id="similar-events-heading" className="text-3xl font-black tracking-[-0.06em] mb-6">Eventi Simili</h2>
                            <div role="region" aria-labelledby="similar-events-heading" tabIndex={0} className="grid grid-flow-col auto-cols-[75%] sm:auto-cols-[43%] lg:auto-cols-[21%] gap-5 overflow-x-auto overscroll-x-contain pt-1 pb-4">
                                {similarEvents.map((similarEvent) => (
                                    <EventPreview
                                        key={similarEvent.id}
                                        eventId={similarEvent.id}
                                        href={`/events/${generateUniqueSlug(similarEvent.title, similarEvent.id)}`}
                                        title={similarEvent.title}
                                        imageUrl={similarEvent.imageUrl}
                                        imageUrls={getPreviewImageUrls(similarEvent)}
                                        description={similarEvent.description}
                                        date={similarEvent.date}
                                        time={similarEvent.time}
                                        location={similarEvent.location}
                                        organizer={similarEvent.organizer}
                                        category={similarEvent.category}
                                        price={similarEvent.price}
                                        showFavorite={false}
                                        imageSizes="(min-width: 1024px) 21vw, (min-width: 640px) 43vw, 75vw"
                                    />
                                ))}
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
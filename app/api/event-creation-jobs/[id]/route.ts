import type { NextRequest } from 'next/server';
import { prisma } from '@/lib/prisma';
import { jobOwnerId, jobResponse } from '../../../../lib/event-creation-job-access';
import { canReadJob, JOB_HISTORY_TTL_MS, validJobId } from '../../../../lib/event-creation-job-policy';
import { generateUniqueSlug } from '../../../../lib/slug-utils';
import type { JobOutcome } from '../../../../lib/event-creation-worker';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const unavailable = () => jobResponse({ error: 'Richiesta non disponibile.' }, 404);
  if (!validJobId(id)) return unavailable();
  const [ownerId, job] = await Promise.all([
    jobOwnerId(),
    prisma.eventCreationJob.findUnique({
      where: { id, createdAt: { gt: new Date(Date.now() - JOB_HISTORY_TTL_MS) } },
      select: { ownerId: true, secretHash: true, status: true, outcome: true, inputExpiresAt: true, createdAt: true },
    }),
  ]);
  if (!job || !canReadJob(job, ownerId, request.headers.get('x-event-job-secret') ?? '')) return unavailable();
  const expires = job.inputExpiresAt <= new Date();
  const status = expires && ['queued', 'processing'].includes(job.status) ? 'failed' : job.status;
  const outcome = job.outcome as JobOutcome | null;
  const eventIds = outcome?.events.flatMap(event => event.eventId ? [event.eventId] : []) ?? [];
  const visible = new Map((eventIds.length ? await prisma.event.findMany({
    where: {
      id: { in: eventIds },
      OR: [
        { isPublished: true },
        ...(ownerId !== null ? [{ isPublished: false, createdById: ownerId }] : []),
      ],
    },
    select: { id: true, title: true },
  }) : []).map(event => [event.id, event.title]));
  return jobResponse({
    id, status, reason: outcome?.reason, createdAt: job.createdAt.toISOString(),
    events: outcome?.events.map(({ index, status, eventId, title }) => ({
      index, status,
      title: (eventId && visible.get(eventId)) || title || 'Evento da verificare',
      slug: eventId && visible.has(eventId) ? generateUniqueSlug(visible.get(eventId)!, eventId) : undefined,
    })) ?? [],
  });
}

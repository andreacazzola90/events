import type { Prisma } from "@prisma/client";
import type { EventData } from "../app/types/event";

type ReviewDraftCandidate = EventData & { index: number };

export function deduplicateReviewDraftCandidates(candidates: readonly ReviewDraftCandidate[]) {
  const seen = new Set<string>();
  const unique: ReviewDraftCandidate[] = [];
  const duplicates: ReviewDraftCandidate[] = [];
  for (const candidate of candidates) {
    const identity = JSON.stringify([
      candidate.title,
      candidate.date,
      candidate.time,
      candidate.location,
    ].map(value => value.trim().toLowerCase()));
    const target = seen.has(identity) ? duplicates : unique;
    target.push(candidate);
    seen.add(identity);
  }
  return { unique, duplicates };
}

export type SavedReviewDraft = {
  index: number;
  title: string;
  status: "review";
  eventId: number;
};

export async function saveReviewDrafts(
  client: Pick<Prisma.TransactionClient, "event">,
  ownerId: number | null,
  candidates: readonly ReviewDraftCandidate[],
): Promise<SavedReviewDraft[]> {
  if (ownerId === null) return [];

  const drafts: SavedReviewDraft[] = [];
  for (const candidate of candidates) {
    const saved = await client.event.create({
      data: {
        title: candidate.title.trim() || "Evento da verificare",
        description: candidate.description || "",
        date: candidate.date || "",
        time: candidate.time || "",
        location: candidate.location || "",
        organizer: candidate.organizer || "",
        category: candidate.category.toLowerCase().trim(),
        price: candidate.price,
        endDate: candidate.endDate ?? null,
        endTime: candidate.endTime ?? null,
        address: candidate.address ?? null,
        performerName: candidate.performerName ?? null,
        performerType: candidate.performerType ?? null,
        organizerUrl: candidate.organizerUrl ?? null,
        offerUrl: candidate.offerUrl ?? null,
        offerAvailability: candidate.offerAvailability ?? null,
        offerValidFrom: candidate.offerValidFrom ?? null,
        eventStatus: candidate.eventStatus ?? "Scheduled",
        rawText: candidate.rawText || "",
        imageUrl: candidate.imageUrl || null,
        sourceUrl: candidate.sourceUrl || null,
        origin: "user",
        isPublished: false,
        createdById: ownerId,
      },
      select: { id: true, title: true },
    });
    drafts.push({
      index: candidate.index,
      title: saved.title,
      status: "review",
      eventId: saved.id,
    });
  }
  return drafts;
}

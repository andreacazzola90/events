import assert from "node:assert/strict";
import { test } from "node:test";
import { deduplicateReviewDraftCandidates, saveReviewDrafts } from "./event-review-drafts.ts";

const candidate = {
  index: 2,
  title: "  Presentazione del libro  ",
  description: "Incontro con l'autrice",
  date: "",
  time: "",
  location: "Schio",
  organizer: "Biblioteca",
  category: "culture",
  price: "Gratis",
  rawText: "",
};

test("duplicate review candidates collapse even when their dates are incomplete", () => {
  const { unique, duplicates } = deduplicateReviewDraftCandidates([
    candidate,
    { ...candidate, index: 3, title: candidate.title.trim().toLowerCase() },
  ]);

  assert.deepEqual(unique.map(event => event.index), [2]);
  assert.deepEqual(duplicates.map(event => event.index), [3]);
});

test("review candidates are saved as owner-only unpublished drafts", async () => {
  const writes = [];
  const drafts = await saveReviewDrafts({
    event: {
      create: async ({ data }) => {
        writes.push(data);
        return { id: 42, title: data.title };
      },
    },
  }, 7, [candidate]);

  assert.equal(writes.length, 1);
  assert.equal(writes[0].createdById, 7);
  assert.equal(writes[0].isPublished, false);
  assert.equal(writes[0].date, "");
  assert.deepEqual(drafts, [{
    index: 2,
    title: "Presentazione del libro",
    status: "review",
    eventId: 42,
  }]);
});

test("anonymous review jobs do not create user drafts", async () => {
  let writes = 0;
  const drafts = await saveReviewDrafts({
    event: { create: async () => { writes++; throw new Error("unexpected draft write"); } },
  }, null, [candidate]);

  assert.equal(writes, 0);
  assert.deepEqual(drafts, []);
});

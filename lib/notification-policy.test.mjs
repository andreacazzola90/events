import assert from "node:assert/strict";
import { test } from "node:test";
import {
  creationNotificationHref,
  creationNotificationContent,
  creationNotificationSourceKey,
  normalizeNotificationHref,
  notificationOwnerScope,
  notificationPanelState,
  notificationUserId,
  unreadNotificationScope,
} from "./notification-policy.ts";
import { notificationReadScope } from "../app/lib/notification-store.ts";

test("notification destinations allow internal paths and reject external or executable URLs", () => {
  assert.equal(normalizeNotificationHref("/events/sagra?day=1"), "/events/sagra?day=1");
  assert.equal(normalizeNotificationHref(null), null);
  for (const href of ["https://example.com", "//example.com", "javascript:alert(1)", "/\\example.com"]) {
    assert.equal(normalizeNotificationHref(href), undefined);
  }
});

test("notification queries are scoped to one valid user and cannot target a different owner's row", () => {
  assert.equal(notificationUserId("17"), 17);
  assert.equal(notificationUserId("0"), null);
  assert.equal(notificationUserId("invalid"), null);
  assert.deepEqual(notificationOwnerScope(17), { userId: 17 });
  assert.deepEqual(unreadNotificationScope(17), { userId: 17, readAt: null });
  assert.deepEqual(notificationReadScope(17, "notification-id"), { userId: 17, id: "notification-id" });
});

test("notification panel distinguishes loading, errors, empty results, and read/unread lists", () => {
  assert.equal(notificationPanelState(false, false, 0), "loading");
  assert.equal(notificationPanelState(true, true, 0), "error");
  assert.equal(notificationPanelState(true, false, 0), "empty");
  assert.equal(notificationPanelState(true, false, 2), "notifications");
});

test("creation notifications distinguish terminal outcomes and preserve useful destinations", () => {
  assert.equal(creationNotificationHref("published-42", "review-43"), "/events/review-43/edit");
  assert.equal(creationNotificationHref("published-42", null), "/events/published-42");
  assert.equal(creationNotificationHref(null, "review-43"), "/events/review-43/edit");
  assert.equal(creationNotificationHref(null, null), null);
  assert.deepEqual(creationNotificationContent("published", 1, "/events/concerto"), {
    title: "Creazione completata",
    message: "1 evento creato.",
    href: "/events/concerto",
  });
  assert.equal(
    creationNotificationContent("published", 2, "/events/concerto", [], undefined, [" Concerto ", "Fiera"]).message,
    "2 eventi creati.\n• Concerto\n• Fiera",
  );
  assert.equal(
    creationNotificationContent("published", 1, "/events/concerto", [], undefined, ["Concerto"]).message,
    "1 evento creato.\n• Concerto",
  );
  assert.deepEqual(creationNotificationContent("review", 0, null, ["Concerto", "Concerto", "Fiera"], "cover-failed"), {
    title: "Serve una revisione",
    message: "Il ritaglio della locandina non è stato verificato. Controlla la copertina e i dettagli di questi eventi:\n• Concerto\n• Fiera",
    href: null,
  });
  assert.equal(
    creationNotificationContent("review", 2, null, ["Fiera"], undefined, ["Concerto", "Fiera"]).message,
    "Controlla questi eventi:\n• Fiera\nEventi creati:\n• Concerto",
  );
  assert.equal(creationNotificationContent("review", 0, null).href, null);
  assert.equal(creationNotificationContent("failed", 0, null).title, "Creazione non riuscita");
  assert.equal(creationNotificationSourceKey("job-1", "failed"), "creation-job:job-1:failed");
  assert.equal(creationNotificationSourceKey("job-1", "failed"), creationNotificationSourceKey("job-1", "failed"));
  assert.notEqual(creationNotificationSourceKey("job-1", "review"), creationNotificationSourceKey("job-1", "failed"));
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { markNotificationAsRead } from "./notification-store.ts";

function notificationStore(records) {
  return {
    updateMany: async ({ where, data }) => {
      const record = records.get(where.id);
      if (!record || record.userId !== where.userId || record.readAt !== null) return { count: 0 };
      record.readAt = data.readAt;
      return { count: 1 };
    },
    findFirst: async ({ where }) => {
      const record = records.get(where.id);
      return record?.userId === where.userId ? { id: record.id } : null;
    },
  };
}

test("marking a notification read is owner-scoped and preserves the first read timestamp", async () => {
  const readAt = new Date("2026-12-02T10:00:00Z");
  const laterReadAt = new Date("2026-12-02T11:00:00Z");
  const records = new Map([
    ["owned", { id: "owned", userId: 7, readAt: null }],
    ["other", { id: "other", userId: 8, readAt: null }],
  ]);
  const store = notificationStore(records);

  assert.equal(await markNotificationAsRead(store, 7, "owned", readAt), true);
  assert.equal(records.get("owned").readAt, readAt);
  assert.equal(await markNotificationAsRead(store, 7, "owned", laterReadAt), true);
  assert.equal(records.get("owned").readAt, readAt);
  assert.equal(await markNotificationAsRead(store, 7, "other", laterReadAt), false);
  assert.equal(records.get("other").readAt, null);
});

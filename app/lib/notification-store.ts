import type { PrismaClient } from "@prisma/client";

type NotificationDelegate = Pick<PrismaClient["notification"], "updateMany" | "findFirst">;

export function notificationReadScope(userId: number, id: string) {
  return { userId, id };
}

export async function markNotificationAsRead(
  notification: NotificationDelegate,
  userId: number,
  id: string,
  readAt = new Date(),
) {
  const scope = notificationReadScope(userId, id);
  const updated = await notification.updateMany({
    where: { ...scope, readAt: null },
    data: { readAt },
  });
  if (updated.count) return true;
  return Boolean(await notification.findFirst({ where: scope, select: { id: true } }));
}

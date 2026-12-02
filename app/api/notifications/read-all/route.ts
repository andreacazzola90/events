import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";
import { authOptions } from "../../../../pages/api/auth/[...nextauth]";
import { notificationUserId, unreadNotificationScope } from "../../../../lib/notification-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function PATCH() {
  const session = await getServerSession(authOptions) as { user?: { id?: string | number } } | null;
  const userId = notificationUserId(session?.user?.id);
  if (userId === null) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401, headers: privateHeaders });
  }

  try {
    const result = await prisma.notification.updateMany({
      where: unreadNotificationScope(userId),
      data: { readAt: new Date() },
    });
    return NextResponse.json({ updated: result.count }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API /notifications/read-all PATCH] Errore nell’aggiornamento:", error);
    return NextResponse.json({ error: "Impossibile aggiornare le notifiche" }, { status: 500, headers: privateHeaders });
  }
}

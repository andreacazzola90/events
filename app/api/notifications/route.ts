import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";
import { authOptions } from "../../../pages/api/auth/[...nextauth]";
import { notificationOwnerScope, notificationUserId, unreadNotificationScope } from "../../../lib/notification-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function GET() {
  const session = await getServerSession(authOptions) as { user?: { id?: string | number } } | null;
  const userId = notificationUserId(session?.user?.id);
  if (userId === null) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401, headers: privateHeaders });
  }

  try {
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: notificationOwnerScope(userId),
        orderBy: { createdAt: "desc" },
        select: { id: true, category: true, title: true, message: true, href: true, createdAt: true, readAt: true, sourceKey: true },
      }),
      prisma.notification.count({ where: unreadNotificationScope(userId) }),
    ]);
    return NextResponse.json({ notifications, unreadCount }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API /notifications GET] Errore nel caricamento:", error);
    return NextResponse.json({ error: "Impossibile caricare le notifiche" }, { status: 500, headers: privateHeaders });
  }
}

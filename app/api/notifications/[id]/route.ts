import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";
import { authOptions } from "../../../../pages/api/auth/[...nextauth]";
import { notificationUserId } from "../../../../lib/notification-policy";
import { markNotificationAsRead } from "../../../lib/notification-store";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function PATCH(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const session = await getServerSession(authOptions) as { user?: { id?: string | number } } | null;
  const userId = notificationUserId(session?.user?.id);
  if (userId === null) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401, headers: privateHeaders });
  }

  const { id } = await params;
  if (!/^[a-z0-9-]{1,64}$/i.test(id)) {
    return NextResponse.json({ error: "Notifica non disponibile" }, { status: 404, headers: privateHeaders });
  }

  try {
    const exists = await markNotificationAsRead(prisma.notification, userId, id);
    if (!exists) {
      return NextResponse.json({ error: "Notifica non disponibile" }, { status: 404, headers: privateHeaders });
    }
    return NextResponse.json({ success: true }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API /notifications/[id] PATCH] Errore nell’aggiornamento:", error);
    return NextResponse.json({ error: "Impossibile aggiornare la notifica" }, { status: 500, headers: privateHeaders });
  }
}

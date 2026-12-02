import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { getServerSession } from "next-auth/next";
import { prisma } from "@/lib/prisma";
import { authOptions } from "../../../../pages/api/auth/[...nextauth]";
import { isAdminUser } from "../../../lib/admin-auth";
import { normalizeNotificationHref } from "../../../../lib/notification-policy";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function POST(request: Request) {
  const session = await getServerSession(authOptions) as { user?: unknown } | null;
  if (!session?.user) {
    return NextResponse.json({ error: "Non autorizzato" }, { status: 401, headers: privateHeaders });
  }
  if (!isAdminUser(session.user)) {
    return NextResponse.json({ error: "Accesso negato" }, { status: 403, headers: privateHeaders });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "JSON non valido" }, { status: 400, headers: privateHeaders });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Contenuto non valido" }, { status: 400, headers: privateHeaders });
  }

  const { title, message, href } = body as Record<string, unknown>;
  const safeHref = normalizeNotificationHref(href);
  if (typeof title !== "string" || !title.trim() || title.trim().length > 120) {
    return NextResponse.json({ error: "Il titolo è obbligatorio (massimo 120 caratteri)" }, { status: 400, headers: privateHeaders });
  }
  if (typeof message !== "string" || !message.trim() || message.trim().length > 1000) {
    return NextResponse.json({ error: "Il messaggio è obbligatorio (massimo 1000 caratteri)" }, { status: 400, headers: privateHeaders });
  }
  if (safeHref === undefined || (safeHref && safeHref.length > 300)) {
    return NextResponse.json({ error: "Inserisci un collegamento interno valido" }, { status: 400, headers: privateHeaders });
  }

  try {
    const users = await prisma.user.findMany({ select: { id: true } });
    const announcementId = randomUUID();
    const created = users.length
      ? await prisma.notification.createMany({
          data: users.map(({ id }) => ({
            id: randomUUID(),
            userId: id,
            category: "announcement",
            title: title.trim(),
            message: message.trim(),
            href: safeHref,
            sourceKey: `announcement:${announcementId}:${id}`,
          })),
        })
      : { count: 0 };
    return NextResponse.json({ created: created.count }, { headers: privateHeaders });
  } catch (error) {
    console.error("[API /admin/notifications POST] Errore nella pubblicazione:", error);
    return NextResponse.json({ error: "Impossibile pubblicare l’avviso" }, { status: 500, headers: privateHeaders });
  }
}

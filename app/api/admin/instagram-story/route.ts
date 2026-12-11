import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { withAuth } from "@/lib/auth-helpers";
import {
  DEFAULT_GRAPH_API_VERSION,
  DEFAULT_INSTAGRAM_STORY_SCHEDULE,
  INSTAGRAM_STORY_TIMEZONE,
  decryptInstagramToken,
  encryptInstagramToken,
  parseInstagramSettingsPayload,
} from "../../../../lib/instagram-story-settings";
import {
  decryptInstagramToken as decryptScanToken,
  InstagramScanError,
  readInstagramBody,
  requireInstagramSameOrigin,
  verifyInstagramPublishingAccount,
} from "../../../../lib/instagram-scan-connection";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

type StoredSettings = Awaited<ReturnType<typeof prisma.instagramStorySettings.findUnique>>;

async function serialize(record: StoredSettings, userId: number) {
  const connection = await prisma.instagramScanConnection.findUnique({
    where: { userId },
    select: { status: true, username: true, igUserId: true, instagramContentPublishGranted: true, facebookPageName: true, pagesManagePostsGranted: true, encryptedToken: true },
  });
  return {
    igUserId: record?.igUserId ?? "",
    hasAccessToken: Boolean(record?.accessTokenEncrypted),
    graphApiVersion: record?.graphApiVersion ?? DEFAULT_GRAPH_API_VERSION,
    autoPublish: record?.autoPublish ?? DEFAULT_INSTAGRAM_STORY_SCHEDULE.autoPublish,
    publishDays: record?.publishDays ?? DEFAULT_INSTAGRAM_STORY_SCHEDULE.publishDays,
    timeZone: INSTAGRAM_STORY_TIMEZONE,
    lastRunSlot: record?.lastRunSlot ?? null,
    lastRunAt: record?.lastRunAt ?? null,
    lastMediaId: record?.lastMediaId ?? null,
    lastInstagramPostId: record?.lastInstagramPostId ?? null,
    lastFacebookPostId: record?.lastFacebookPostId ?? null,
    lastInstagramStoryId: record?.lastInstagramStoryId ?? null,
    lastPublicationKey: record?.lastPublicationKey ?? null,
    lastError: record?.lastError ?? null,
    selectedConnectionConfigured: record?.selectedInstagramScanUserId != null || record?.selectedInstagramScanIgUserId != null,
    selectedConnectionIsMine: record?.selectedInstagramScanUserId === userId &&
      record?.selectedInstagramScanIgUserId === connection?.igUserId,
    myConnection: {
      connected: connection?.status === "active" && Boolean(connection.encryptedToken),
      username: connection?.status === "active" ? connection.username : null,
      canPublish: connection?.status === "active" && Boolean(connection.encryptedToken) && connection.instagramContentPublishGranted,
      canPublishFacebook: connection?.status === "active" && Boolean(connection.encryptedToken) && connection.pagesManagePostsGranted,
      facebookPageName: connection?.status === "active" ? connection.facebookPageName : null,
    },
    envFallback: {
      igUserId: Boolean(process.env.INSTAGRAM_IG_USER_ID),
      accessToken: Boolean(process.env.INSTAGRAM_ACCESS_TOKEN_SECRET_KEY),
    },
  };
}

async function isDatabaseAdmin(userId: number) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, type: true } });
  return user?.role === "admin" || user?.type === "admin";
}

function storageError(error: unknown) {
  console.error("[admin/instagram-story] storage error");
  return NextResponse.json(
    { error: "Impostazioni Instagram non disponibili: applica la migrazione del database." },
    { status: 503, headers: NO_STORE },
  );
}

export async function GET() {
  return withAuth(async (userId) => {
    try {
      if (!await isDatabaseAdmin(userId)) return NextResponse.json({ error: "Accesso admin richiesto" }, { status: 403, headers: NO_STORE });
      const record = await prisma.instagramStorySettings.findUnique({ where: { id: "global" } });
      return NextResponse.json(await serialize(record, userId), { headers: NO_STORE });
    } catch (error) {
      return storageError(error);
    }
  });
}

export async function PUT(request: NextRequest) {
  return withAuth(async (userId) => {
    if (!await isDatabaseAdmin(userId)) return NextResponse.json({ error: "Accesso admin richiesto" }, { status: 403, headers: NO_STORE });
    let payload: unknown;
    try {
      payload = await request.json();
    } catch {
      return NextResponse.json({ error: "Body JSON non valido" }, { status: 400 });
    }

    const settings = parseInstagramSettingsPayload(payload);
    if (!settings) {
      return NextResponse.json({ error: "Impostazioni Instagram non valide" }, { status: 400 });
    }

    let accessTokenEncrypted: string | null | undefined;
    try {
      if (settings.accessToken === null) accessTokenEncrypted = null;
      else if (settings.accessToken) accessTokenEncrypted = encryptInstagramToken(settings.accessToken);
    } catch (error) {
      console.error("[admin/instagram-story] encryption error");
      return NextResponse.json(
        { error: "Chiave di cifratura non configurata (INSTAGRAM_TOKEN_SECRET_KEY o NEXTAUTH_SECRET_KEY)" },
        { status: 503 },
      );
    }

    const data = {
      igUserId: settings.igUserId,
      graphApiVersion: settings.graphApiVersion,
      autoPublish: settings.autoPublish,
      publishDays: settings.publishDays,
      ...(accessTokenEncrypted !== undefined ? { accessTokenEncrypted } : {}),
    };

    try {
      const saved = await prisma.instagramStorySettings.upsert({
        where: { id: "global" },
        create: { id: "global", ...data },
        update: data,
      });
      return NextResponse.json(await serialize(saved, userId), { headers: NO_STORE });
    } catch (error) {
      return storageError(error);
    }
  });
}

export async function PATCH(request: NextRequest) {
  return withAuth(async (userId) => {
    try {
      if (!await isDatabaseAdmin(userId)) return NextResponse.json({ error: "Accesso admin richiesto" }, { status: 403, headers: NO_STORE });
      try { requireInstagramSameOrigin(request); }
      catch { return NextResponse.json({ error: "Origine della richiesta non valida" }, { status: 403, headers: NO_STORE }); }
      let body: unknown;
      try { body = JSON.parse((await readInstagramBody(request, 1024)).toString("utf8")); }
      catch { return NextResponse.json({ error: "Body JSON non valido" }, { status: 400, headers: NO_STORE }); }
      if (!body || typeof body !== "object" || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !("selectedInstagramScanUserId" in body)) {
        return NextResponse.json({ error: "Destinazione Instagram non valida" }, { status: 400, headers: NO_STORE });
      }
      const selection = body.selectedInstagramScanUserId;
      if (selection !== null && selection !== "me") {
        return NextResponse.json({ error: "Puoi selezionare solo la connessione del tuo account admin" }, { status: 403, headers: NO_STORE });
      }
      const selectedUserId = selection === "me" ? userId : null;
      let selectedInstagramScanIgUserId: string | null = null;
      if (selectedUserId === userId) {
        const connection = await prisma.instagramScanConnection.findUnique({
          where: { userId },
          select: { status: true, igUserId: true, encryptedToken: true, instagramContentPublishGranted: true },
        });
        if (connection?.status !== "active" || !connection.encryptedToken || !connection.instagramContentPublishGranted) {
          return NextResponse.json({ error: "Autorizza prima instagram_content_publish e ricollega il tuo account" }, { status: 409, headers: NO_STORE });
        }
        try {
          await verifyInstagramPublishingAccount(decryptScanToken(connection.encryptedToken), connection.igUserId);
        } catch (error) {
          const code = error instanceof InstagramScanError ? error.code : "instagram_unavailable";
          return NextResponse.json({ error: code }, { status: error instanceof InstagramScanError ? error.status : 502, headers: NO_STORE });
        }
        selectedInstagramScanIgUserId = connection.igUserId;
      }
      await prisma.instagramStorySettings.upsert({
        where: { id: "global" },
        create: { id: "global", selectedInstagramScanUserId: selectedUserId, selectedInstagramScanIgUserId },
        update: { selectedInstagramScanUserId: selectedUserId, selectedInstagramScanIgUserId },
      });
      return NextResponse.json({ saved: true }, { headers: NO_STORE });
    } catch (error) {
      return storageError(error);
    }
  });
}

/** POST: verifies the saved (or env) credentials against the Instagram Graph API. */
export async function POST() {
  return withAuth(async (userId) => {
    if (!await isDatabaseAdmin(userId)) return NextResponse.json({ error: "Accesso admin richiesto" }, { status: 403, headers: NO_STORE });
    let record: StoredSettings = null;
    try {
      record = await prisma.instagramStorySettings.findUnique({ where: { id: "global" } });
    } catch (error) {
      return storageError(error);
    }

    const igUserId = record?.igUserId || process.env.INSTAGRAM_IG_USER_ID || "";
    let accessToken = process.env.INSTAGRAM_ACCESS_TOKEN_SECRET_KEY || "";
    try {
      if (record?.accessTokenEncrypted) accessToken = decryptInstagramToken(record.accessTokenEncrypted);
    } catch {
      return NextResponse.json({ ok: false, error: "Token salvato non leggibile: inseriscilo di nuovo" });
    }
    if (!igUserId || !accessToken) {
      return NextResponse.json({ ok: false, error: "Inserisci ID account Instagram e access token" });
    }

    const version = record?.graphApiVersion || process.env.INSTAGRAM_GRAPH_API_VERSION || DEFAULT_GRAPH_API_VERSION;
    try {
      const url = new URL(`https://graph.facebook.com/${version}/${encodeURIComponent(igUserId)}`);
      url.search = new URLSearchParams({ fields: "id,username,name" }).toString();
      const response = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` }, signal: AbortSignal.timeout(10000) });
      const data: any = await response.json().catch(() => ({}));
      if (!response.ok || data?.error) return NextResponse.json({ ok: false, error: "instagram_permission_denied" }, { headers: NO_STORE });
      if (data.id !== igUserId) return NextResponse.json({ ok: false, error: "instagram_account_mismatch" }, { headers: NO_STORE });
      return NextResponse.json({ ok: true, username: data.username ?? null, name: data.name ?? null });
    } catch {
      return NextResponse.json({
        ok: false,
        error: "instagram_unavailable",
      });
    }
  });
}

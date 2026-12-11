import { NextRequest, NextResponse } from "next/server";
import { withAdminAuth } from "@/lib/auth-helpers";
import { prisma } from "@/lib/prisma";
import { getCronDispatchOrigin } from "../../../../../lib/cron-dispatch";

export const maxDuration = 300;

export async function POST(request: NextRequest) {
  return withAdminAuth(async () => {
    let target: "instagram-story" | "visitpedemontana" = "instagram-story";
    const startedAt = new Date();
    try {
      let dryRun = false;
      let publish: boolean | undefined;
      let channels: string[] | undefined;
      try {
        const body = await request.json();
        if (body?.target === "visitpedemontana") {
          target = "visitpedemontana";
        }
        if (body?.dryRun === true) {
          dryRun = true;
        }
        if (typeof body?.publish === "boolean") {
          publish = body.publish;
        }
        if (Array.isArray(body?.channels)) {
          channels = body.channels.filter(
            (channel: unknown): channel is string =>
              channel === "post" || channel === "facebook" || channel === "story",
          );
        }
      } catch {
        // Body opzionale: default instagram-story
      }

      const secret = process.env.CRON_SECRET_KEY;
      if (!secret) {
        return NextResponse.json({ error: "cron_secret_not_configured" }, { status: 503 });
      }

      // Marca il job come "running" nel DB così la UI può rilevarlo dopo un refresh
      await (prisma as any).cronJobRun.upsert({
        where: { jobKey: target },
        update: { status: "running", startedAt, finishedAt: null, resultJson: null },
        create: { jobKey: target, status: "running", startedAt },
      });

      const headers: HeadersInit = { authorization: `Bearer ${secret}` };

      const targetPath =
        target === "visitpedemontana"
          ? "/api/cron/scrape-visitpedemontana"
          : "/api/cron/generate-instagram-story";
      const targetUrl = new URL(targetPath, getCronDispatchOrigin(new URL(request.url).origin));
      if (dryRun && target === "visitpedemontana") {
        targetUrl.searchParams.set("dryRun", "1");
      }
      if (target === "instagram-story") {
        // Manual runs bypass the configured schedule.
        targetUrl.searchParams.set("force", "1");
        if (publish !== undefined) {
          targetUrl.searchParams.set("publish", publish ? "1" : "0");
        }
        if (channels?.length) {
          targetUrl.searchParams.set("channels", channels.join(","));
        }
      }

      let jobStatus: "completed" | "failed" = "completed";
      let data: any;
      try {
        const res = await fetch(targetUrl, {
          method: "GET",
          headers,
          redirect: "manual",
        });

        if (res.status >= 300 && res.status < 400) {
          throw new Error("Cron endpoint returned a redirect");
        }
        const text = await res.text();
        try {
          data = JSON.parse(text);
        } catch {
          throw new Error("Cron endpoint returned a non-JSON response");
        }
        if (!res.ok || ["error", "partial-error", "failed"].includes(data?.status)) {
          jobStatus = "failed";
        }
      } catch (fetchError) {
        data = { error: fetchError instanceof Error ? fetchError.message : "Unknown error" };
        jobStatus = "failed";
      }

      // Aggiorna lo stato finale nel DB
      await prisma.cronJobRun.updateMany({
        where: { jobKey: target, startedAt },
        data: {
          status: jobStatus,
          finishedAt: new Date(),
          resultJson: JSON.stringify(data),
        },
      });

      return NextResponse.json({ status: jobStatus === "completed" ? 200 : 500, target, dryRun, publish, data });
    } catch (error) {
      console.error(
        "[API /admin/run-cron/instagram-story] Error triggering cron:",
        error,
      );
      // Prova a marcare il job come fallito se possibile
      try {
        await (prisma as any).cronJobRun.updateMany({
          where: { jobKey: target, status: "running", startedAt },
          data: { status: "failed", finishedAt: new Date() },
        });
      } catch { /* ignore */ }
      return NextResponse.json(
        {
          error: "Failed to trigger cron",
          details: error instanceof Error ? error.message : "Unknown error",
        },
        { status: 500 },
      );
    }
  });
}

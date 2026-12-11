import { CRON_JOBS, type CronJobResult } from "./cron-jobs";

const JOB_TIMEOUT_MS = 295_000;

export function getCronDispatchOrigin(requestOrigin: string): string {
  if (process.env.VERCEL_ENV !== "production") return requestOrigin;

  const configured = process.env.NEXTAUTH_URL;
  let url: URL;
  try {
    url = new URL(configured || "");
  } catch {
    throw new Error("NEXTAUTH_URL must be a public HTTPS origin for production cron dispatch");
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error("NEXTAUTH_URL must be a public HTTPS origin for production cron dispatch");
  }
  return url.origin;
}

export async function runCronJob(
  origin: string,
  job: (typeof CRON_JOBS)[number],
  authorization: string,
  manual = false,
): Promise<CronJobResult> {
  try {
    const url = new URL(job.path, getCronDispatchOrigin(origin));
    if (manual && job.key === "instagram-story") {
      url.searchParams.set("force", "1");
      url.searchParams.set("publish", "1");
    }
    const response = await fetch(url, {
      method: "GET",
      headers: { authorization },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(JOB_TIMEOUT_MS),
    });
    if (response.status >= 300 && response.status < 400) {
      return { key: job.key, ok: false, httpStatus: response.status, error: "Cron endpoint returned a redirect" };
    }
    const text = await response.text();
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      return {
        key: job.key,
        ok: false,
        httpStatus: response.status,
        data: { raw: text.slice(0, 500) },
        error: `Expected JSON response but received ${response.headers.get("content-type") ?? "unknown content type"}`,
      };
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return {
        key: job.key,
        ok: false,
        httpStatus: response.status,
        data,
        error: "Expected a JSON object response",
      };
    }
    const status = (data as { status?: unknown } | null)?.status;
    const ok = response.ok && !["error", "partial", "partial-error", "failed"].includes(String(status));
    return { key: job.key, ok, httpStatus: response.status, data };
  } catch (error) {
    return { key: job.key, ok: false, error: error instanceof Error ? error.message : "Unknown error" };
  }
}

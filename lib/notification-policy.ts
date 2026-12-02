export type NotificationJobStatus = "published" | "review" | "failed";
export type NotificationPanelState = "loading" | "error" | "empty" | "notifications";

export function notificationPanelState(hasLoaded: boolean, hasError: boolean, count: number): NotificationPanelState {
  if (hasError) return "error";
  if (!hasLoaded) return "loading";
  return count ? "notifications" : "empty";
}

export function notificationUserId(value: unknown): number | null {
  const userId = Number(value);
  return Number.isSafeInteger(userId) && userId > 0 ? userId : null;
}

export function notificationOwnerScope(userId: number) {
  return { userId };
}

export function unreadNotificationScope(userId: number) {
  return { userId, readAt: null };
}

export function creationNotificationSourceKey(jobId: string, status: NotificationJobStatus) {
  return `creation-job:${jobId}:${status}`;
}

export function normalizeNotificationHref(value: unknown): string | null | undefined {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return undefined;
  }
  try {
    return new URL(value, "https://events.local").origin === "https://events.local" ? value : undefined;
  } catch {
    return undefined;
  }
}

export function creationNotificationContent(
  status: NotificationJobStatus,
  publishedCount: number,
  href: string | null,
) {
  return {
    title: status === "published"
      ? "Creazione completata"
      : status === "review" ? "Serve una revisione" : "Creazione non riuscita",
    message: status === "published"
      ? `${publishedCount} ${publishedCount === 1 ? "evento creato" : "eventi creati"}.`
      : status === "review"
        ? "Controlla i dati della fonte per completare la creazione."
        : "Non è stato possibile completare l’elaborazione della fonte.",
    href: href ?? "/crea#invii-in-background",
  };
}

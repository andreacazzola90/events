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

export function creationNotificationHref(publishedSlug: string | null, reviewDraftSlug: string | null): string | null {
  if (reviewDraftSlug) return `/events/${reviewDraftSlug}/edit`;
  if (publishedSlug) return `/events/${publishedSlug}`;
  return null;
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
  reviewTitles: string[] = [],
  reason?: string,
  publishedTitles: string[] = [],
) {
  const titles = [...new Set(reviewTitles.map(title => title.trim()).filter(Boolean))];
  const createdTitles = publishedTitles.map(title => title.trim()).filter(Boolean);
  const reviewMessage = titles.length
    ? `${reason === 'cover-failed' ? 'Il ritaglio della locandina non è stato verificato. Controlla la copertina e i dettagli di questi eventi:' : 'Controlla questi eventi:'}\n${titles.map(title => `• ${title}`).join('\n')}`
    : 'Controlla i dati della fonte per completare la creazione.';
  const additionalCreatedTitles = createdTitles.filter(title => !titles.includes(title));
  return {
    title: status === "published"
      ? "Creazione completata"
      : status === "review" ? "Serve una revisione" : "Creazione non riuscita",
    message: status === "published"
      ? `${publishedCount} ${publishedCount === 1 ? "evento creato" : "eventi creati"}.${createdTitles.length ? `\n${createdTitles.map(title => `• ${title}`).join('\n')}` : ''}`
      : status === "review"
        ? `${reviewMessage}${additionalCreatedTitles.length ? `\nEventi creati:\n${additionalCreatedTitles.map(title => `• ${title}`).join('\n')}` : ''}`
        : "Non è stato possibile completare l’elaborazione della fonte.",
    href,
  };
}

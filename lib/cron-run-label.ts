export type CronRunSource = {
  id: number;
  name: string;
  listUrl: string;
};

export type CronRunMetadata = {
  sourceName?: unknown;
  sourceUrl?: unknown;
  links?: unknown;
};

function getHostname(value: unknown): string | null {
  if (typeof value !== "string") return null;

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.hostname : null;
  } catch {
    return null;
  }
}

function getFirstLinkHostname(links: unknown): string | null {
  if (!Array.isArray(links)) return null;

  for (const link of links) {
    if (typeof link === "object" && link !== null && "url" in link) {
      const hostname = getHostname(link.url);
      if (hostname) return hostname;
    }
  }

  return null;
}

export function getCronRunDisplayLabel(
  jobKey: string,
  sourcesById: ReadonlyMap<number, CronRunSource>,
  result: CronRunMetadata | null,
): string {
  const match = /^scrape-source:(\d+|default)$/.exec(jobKey);
  if (!match) return jobKey;

  const source = match[1] === "default" ? null : sourcesById.get(Number(match[1])) ?? null;
  const sourceName = typeof result?.sourceName === "string" ? result.sourceName : null;

  return (
    getHostname(result?.sourceUrl) ??
    getHostname(source?.listUrl) ??
    getFirstLinkHostname(result?.links) ??
    source?.name ??
    sourceName ??
    (match[1] === "default" ? "Sito predefinito" : "Sito non disponibile")
  );
}

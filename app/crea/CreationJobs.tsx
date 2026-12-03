'use client';

import { useEffect, useRef, useState } from 'react';

const endpoint = '/api/event-creation-jobs';
const prefix = 'eventscanner:creation-job:';
const lifetime = 30 * 24 * 60 * 60 * 1000;
const hex = (bytes: Uint8Array) => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
type LocalJob = { id: string; secret: string; digest: string; createdAt: number; accepted?: boolean };
export type JobStatus = {
  id: string;
  status: 'queued' | 'processing' | 'review' | 'failed' | 'published';
  createdAt?: string;
  reason?: string;
  events?: { index: number; status: string; title: string; slug?: string }[];
};

function localJobs(): LocalJob[] {
  const jobs: LocalJob[] = [];
  try {
    const keys = Object.keys(localStorage).filter(key => key.startsWith(prefix));
    for (const key of keys) {
      try {
        const job = JSON.parse(localStorage.getItem(key)!) as LocalJob;
        if (Date.now() - job.createdAt >= lifetime) localStorage.removeItem(key);
        else jobs.push(job);
      } catch {
        continue;
      }
    }
  } catch {
    // Signed-in clients can still retrieve their jobs from the server.
  }
  return jobs.sort((a, b) => b.createdAt - a.createdAt).slice(0, 20);
}

export async function uploadCreationJob(input: File | string) {
  const isLink = typeof input === 'string';
  const body = isLink ? new Blob([input.trim()], { type: 'text/uri-list' }) : input;
  if (!isLink && body.size > 4 * 1024 * 1024) throw new Error('Per la pubblicazione in background scegli un’immagine fino a 4 MB.');
  const digest = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', await body.arrayBuffer())));
  const job = localJobs().find(item => item.digest === digest && !item.accepted) ?? {
    id: crypto.randomUUID(), secret: hex(crypto.getRandomValues(new Uint8Array(32))), digest, createdAt: Date.now(),
  };
  const key = prefix + job.id;
  try {
    // Save before sending: the server can commit even if the response never reaches this tab.
    localStorage.setItem(key, JSON.stringify(job));
  } catch {
    throw new Error('Questa finestra non può conservare la ricevuta. Abilita la memoria del browser e riprova.');
  }
  let response: Response;
  try {
    response = await fetch(endpoint, { method: 'POST', headers: {
      'Content-Type': body.type || 'application/octet-stream',
      'Idempotency-Key': job.id, 'X-Event-Job-Secret': job.secret,
    }, body, signal: AbortSignal.timeout(45_000) });
  } catch {
    window.dispatchEvent(new Event('creation-jobs-updated'));
    throw new Error('Ricezione non confermata. Controlla le notifiche oppure riprova con la stessa fonte.');
  }
  const result = await response.json().catch(() => null);
  if (response.status !== 202 || result?.id !== job.id) {
    // A changed account cannot resume the previous owner's receipt. A new selection can start a new job.
    if (response.status >= 400 && response.status < 500) localStorage.removeItem(key);
    throw new Error(result?.error || 'Ricezione non confermata. Riprova con la stessa fonte.');
  }
  try {
    localStorage.setItem(key, JSON.stringify({ ...job, accepted: true }));
  } catch {
    // The pre-request record is enough to resume.
  }
  window.dispatchEvent(new Event('creation-jobs-updated'));
  return result as JobStatus;
}

export const creationJobMessages: Record<JobStatus['status'], string> = {
  queued: 'Fonte ricevuta. Evento in attesa di elaborazione.',
  processing: 'Evento in elaborazione.',
  failed: 'Elaborazione non riuscita. Nessun evento pubblicato.',
  published: 'Pubblicazione completata.',
  review: 'Serve una revisione. Controlla i dati della fonte.',
};

export function useCreationJobs(update: number, onJobUpdate?: (job: JobStatus) => void, onStatusUnavailable?: (unavailable: boolean) => void) {
  const [jobs, setJobs] = useState<JobStatus[]>([]);
  const [statusUnavailable, setStatusUnavailable] = useState(false);
  const onJobUpdateRef = useRef(onJobUpdate);
  const onStatusUnavailableRef = useRef(onStatusUnavailable);
  useEffect(() => { onJobUpdateRef.current = onJobUpdate; }, [onJobUpdate]);
  useEffect(() => { onStatusUnavailableRef.current = onStatusUnavailable; }, [onStatusUnavailable]);
  useEffect(() => {
    const controller = new AbortController();
    const statuses = new Map<string, JobStatus>();
    let timer: ReturnType<typeof setTimeout>;
    let ownerIds: string[] | undefined;
    let interval = 3_000;
    async function poll() {
      const local = localJobs();
      const options = { signal: AbortSignal.any([controller.signal, AbortSignal.timeout(8_000)]), cache: 'no-store' as const };
      let failed = false;
      if (!ownerIds) {
        try {
          const response = await fetch(endpoint, options);
          if (response.ok) ownerIds = (await response.json()).jobs.map((job: { id: string }) => job.id);
          else failed = true;
        } catch { failed = true; }
      }
      const ids = [...new Set([...local.map(job => job.id), ...ownerIds ?? []])];
      let unresolved = false;
      await Promise.all(ids.map(async id => {
        const previous = statuses.get(id);
        if (previous && !['queued', 'processing'].includes(previous.status)) return;
        const receipt = local.find(item => item.id === id);
        const headers = receipt ? { 'X-Event-Job-Secret': receipt.secret } : undefined;
        try {
          const response = await fetch(`${endpoint}/${id}`, { ...options, headers });
          if (response.ok) statuses.set(id, await response.json());
          else if (response.status === 404) {
            if (previous) statuses.delete(id);
            if (receipt && !receipt.accepted && Date.now() - receipt.createdAt < 60_000) unresolved = true;
            else if (receipt?.accepted || ownerIds?.includes(id)) failed = true;
          } else failed = true;
        } catch { failed = true; }
      }));
      if (controller.signal.aborted) return;
      setJobs(ids.flatMap(id => statuses.get(id) ?? []));
      statuses.forEach(job => onJobUpdateRef.current?.(job));
      setStatusUnavailable(failed);
      onStatusUnavailableRef.current?.(failed);
      if (failed || unresolved || !ownerIds || [...statuses.values()].some(job => ['queued', 'processing'].includes(job.status))) {
        timer = setTimeout(poll, interval);
        interval = Math.min(20_000, interval + 1_000);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [update]);
  return { jobs, statusUnavailable };
}

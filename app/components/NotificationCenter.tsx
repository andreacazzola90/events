"use client";

import Link from "next/link";
import { Bell, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { notificationPanelState, sortByTimestampDescending } from "../../lib/notification-policy";
import { creationJobMessages, useCreationJobs, type JobStatus } from "../crea/CreationJobs";

type UserNotification = {
  id: string;
  category: string;
  title: string;
  message: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
  sourceKey: string | null;
};

const readJobsKey = "eventscanner:read-creation-jobs";

function isInternalHref(href: string | null, category: string): href is string {
  return !!href
    && href.startsWith("/")
    && !href.startsWith("//")
    && !href.includes("\\")
    && !(category === "creation" && href === "/crea");
}

export default function NotificationCenter({ isAuthenticated }: { isAuthenticated: boolean }) {
  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [hasLoaded, setHasLoaded] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const pendingReadIds = useRef(new Set<string>());
  const requestVersion = useRef(0);
  const [jobsUpdate, setJobsUpdate] = useState(0);
  const [readJobs, setReadJobs] = useState<Record<string, string>>({});
  const [readJobsLoaded, setReadJobsLoaded] = useState(false);
  const jobStatuses = useRef(new Map<string, JobStatus["status"]>());

  const loadNotifications = useCallback(async () => {
    const version = ++requestVersion.current;
    try {
      const response = await fetch("/api/notifications", { cache: "no-store" });
      if (!response.ok) throw new Error("Impossibile caricare le notifiche.");
      const result = await response.json() as { notifications: UserNotification[]; unreadCount: number };
      if (version !== requestVersion.current) return;
      setNotifications(result.notifications);
      setUnreadCount(result.unreadCount);
      setLoadError("");
      setHasLoaded(true);
    } catch (error) {
      if (version !== requestVersion.current) return;
      setLoadError(error instanceof Error ? error.message : "Impossibile caricare le notifiche.");
      setHasLoaded(true);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) {
      requestVersion.current += 1;
      setNotifications([]);
      setUnreadCount(0);
      setLoadError("");
      setHasLoaded(false);
      return;
    }
    void loadNotifications();
    const interval = window.setInterval(() => void loadNotifications(), 60_000);
    const onFocus = () => void loadNotifications();
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [isAuthenticated, loadNotifications]);

  useEffect(() => {
    jobStatuses.current.clear();
    setJobsUpdate(value => value + 1);
  }, [isAuthenticated]);

  useEffect(() => {
    const loadReadJobs = () => {
      try {
        const stored = JSON.parse(localStorage.getItem(readJobsKey) || "{}");
        if (!stored || typeof stored !== "object" || Array.isArray(stored)) throw new Error();
        setReadJobs(stored);
        setReadJobsLoaded(true);
      } catch {
        setActionError("Impossibile leggere lo stato delle notifiche degli invii.");
      }
    };
    const refresh = () => {
      setJobsUpdate(value => value + 1);
      loadReadJobs();
    };
    loadReadJobs();
    window.addEventListener("creation-jobs-updated", refresh);
    window.addEventListener("storage", refresh);
    return () => {
      window.removeEventListener("creation-jobs-updated", refresh);
      window.removeEventListener("storage", refresh);
    };
  }, []);

  const onJobUpdate = (job: JobStatus) => {
    const previous = jobStatuses.current.get(job.id);
    jobStatuses.current.set(job.id, job.status);
    if (isAuthenticated && previous !== job.status && !["queued", "processing"].includes(job.status)) {
      void loadNotifications();
    }
  };
  const { jobs, statusUnavailable } = useCreationJobs(jobsUpdate, onJobUpdate);
  const visibleJobs = jobs.filter(job =>
    !isAuthenticated || !notifications.some(notification => notification.sourceKey?.startsWith(`creation-job:${job.id}:`)),
  );
  const unreadJobs = readJobsLoaded ? visibleJobs.filter(job => readJobs[job.id] !== job.status) : [];
  const totalUnread = unreadCount + unreadJobs.length;

  const markJobsRead = (jobsToRead: JobStatus[]) => {
    const next = { ...readJobs };
    jobsToRead.forEach(job => { next[job.id] = job.status; });
    try {
      localStorage.setItem(readJobsKey, JSON.stringify(next));
      setReadJobs(next);
    } catch {
      setActionError("Impossibile salvare lo stato delle notifiche degli invii.");
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    const bodyOverflow = document.body.style.overflow;
    const rootOverflow = document.documentElement.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";
    return () => {
      dialog.close();
      document.body.style.overflow = bodyOverflow;
      document.documentElement.style.overflow = rootOverflow;
      triggerRef.current?.focus({ preventScroll: true });
    };
  }, [isOpen]);

  const markRead = async (id: string) => {
    const notification = notifications.find(item => item.id === id);
    if (!notification || notification.readAt || pendingReadIds.current.has(id)) return;
    pendingReadIds.current.add(id);
    requestVersion.current += 1;
    setActionError("");
    try {
      const response = await fetch(`/api/notifications/${id}`, { method: "PATCH" });
      if (!response.ok) throw new Error("Impossibile aggiornare la notifica.");
      requestVersion.current += 1;
      setNotifications(current => current.map(notification =>
        notification.id === id && !notification.readAt
          ? { ...notification, readAt: new Date().toISOString() }
          : notification,
      ));
      setUnreadCount(current => Math.max(0, current - 1));
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Impossibile aggiornare la notifica.");
    } finally {
      pendingReadIds.current.delete(id);
    }
  };

  const markAllRead = async () => {
    setActionError("");
    if (unreadJobs.length) markJobsRead(unreadJobs);
    if (!isAuthenticated || unreadCount === 0) return;
    requestVersion.current += 1;
    try {
      const response = await fetch("/api/notifications/read-all", { method: "PATCH" });
      if (!response.ok) throw new Error("Impossibile aggiornare le notifiche.");
      requestVersion.current += 1;
      const readAt = new Date().toISOString();
      setNotifications(current => current.map(notification => ({ ...notification, readAt: notification.readAt ?? readAt })));
      setUnreadCount(0);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : "Impossibile aggiornare le notifiche.");
    }
  };

  const panelState = notificationPanelState(!isAuthenticated || hasLoaded, Boolean(loadError), notifications.length + visibleJobs.length);
  const combinedItems = sortByTimestampDescending([
    ...visibleJobs.map(job => ({
      kind: "job" as const,
      createdAt: job.createdAt ?? "",
      value: job,
    })),
    ...notifications.map(notification => ({
      kind: "notification" as const,
      createdAt: notification.createdAt,
      value: notification,
    })),
  ]);
  const displayedItems = panelState === "error"
    ? combinedItems.filter(item => item.kind === "job")
    : combinedItems;

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          if (nextOpen && isAuthenticated) void loadNotifications();
        }}
        aria-label={totalUnread ? `Notifiche, ${totalUnread} non lette` : "Notifiche"}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-controls="notification-center-panel"
        title="Notifiche"
        className="header-icon-control relative inline-flex h-11 w-11 cursor-pointer items-center justify-center border border-black/20 bg-white text-[#1d1d1b] transition-colors"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {totalUnread > 0 && (
          <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#d65a38] ring-2 ring-white" aria-hidden="true" />
        )}
      </button>
      {isOpen && (
        <dialog
          ref={dialogRef}
          id="notification-center-panel"
          aria-labelledby="notification-center-title"
          onCancel={() => setIsOpen(false)}
          className="notification-dialog"
        >
          <div className="notification-dialog-header">
            <h2 id="notification-center-title">Notifiche</h2>
            <div className="flex items-center gap-3">
            {totalUnread > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="cursor-pointer text-xs font-semibold underline">
                Segna tutte come lette
              </button>
            )}
            <button type="button" onClick={() => setIsOpen(false)} aria-label="Chiudi notifiche" className="inline-flex h-11 w-11 cursor-pointer items-center justify-center">
              <X className="h-5 w-5" aria-hidden="true" />
            </button>
            </div>
          </div>
          <div data-testid="notification-list" className="notification-list min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {statusUnavailable && <p role="status" className="p-4 text-sm text-red-700">Impossibile aggiornare lo stato degli invii. Riproviamo tra poco.</p>}
            {panelState === "error" && <p role="alert" className="p-4 text-sm text-red-700">{loadError}</p>}
            {panelState === "loading" && <p role="status" className="p-5 text-sm text-black/60">Caricamento notifiche…</p>}
            {panelState === "empty" && <p className="p-5 text-sm text-black/60">Non hai notifiche.</p>}
            {displayedItems.length > 0 && (
              <ul>
                {displayedItems.map(item => {
                  if (item.kind === "job") {
                    const job = item.value;
                    const isRead = readJobs[job.id] === job.status;
                    return (
                      <li key={`job:${job.id}`} className={`notification-item ${isRead ? "" : "notification-item-unread"}`}>
                        {job.status === "published" ? (
                          <p role="status" data-testid="creation-job-status" className="text-sm font-semibold">Pubblicazione completata.</p>
                        ) : (
                          <>
                            <p className="text-sm font-bold">Creazione evento</p>
                            <p role="status" data-testid="creation-job-status" className="mt-1 text-sm text-black/70">{creationJobMessages[job.status]}</p>
                          </>
                        )}
                        {job.events?.flatMap(({ slug, title, index, status }) => slug ? [
                          <Link key={index} href={`/events/${slug}${status === "review" ? "/edit" : ""}`} onClick={() => {
                            if (!isRead) markJobsRead([job]);
                            setIsOpen(false);
                          }} className="mr-3 inline-flex min-h-9 items-center text-sm font-semibold text-[#a33f24] underline">
                            {status === "review" ? `Rivedi ${title}` : `Apri ${title}`}
                          </Link>,
                        ] : [])}
                        {job.createdAt && Number.isFinite(Date.parse(job.createdAt)) && (
                          <time className="mt-2 block text-xs text-black/50" dateTime={job.createdAt}>
                            {new Date(job.createdAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                          </time>
                        )}
                        <span className="sr-only" data-testid="creation-job-read-state">{isRead ? "Letta" : "Non letta"}</span>
                        {!isRead && (
                          <button type="button" onClick={() => markJobsRead([job])} className="mt-2 inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-black/70 underline">
                            Segna come letta
                          </button>
                        )}
                      </li>
                    );
                  }
                  const notification = item.value;
                  const openNotification = () => {
                    if (!notification.readAt) void markRead(notification.id);
                    setIsOpen(false);
                  };
                  const published = notification.category === "creation" && notification.title === "Creazione completata";
                  const content = (
                    <>
                      <span className="sr-only" data-testid="notification-read-state">{notification.readAt ? "Letta" : "Non letta"}</span>
                      {!published && (
                        <p className="text-sm font-bold">
                          {notification.title}
                        </p>
                      )}
                      <p className={`${published ? "" : "mt-1 "}whitespace-pre-wrap text-sm text-black/70`}>{notification.message}</p>
                      <time className="mt-2 block text-xs text-black/50" dateTime={notification.createdAt}>
                        {new Date(notification.createdAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                      </time>
                    </>
                  );
                  return (
                    <li
                      key={`notification:${notification.id}`}
                      className={`notification-item ${notification.readAt ? "" : "notification-item-unread"}`}
                    >
                      <div className="flex items-start gap-2">
                        {!notification.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#d65a38]" aria-hidden="true" />}
                        <div className="min-w-0 flex-1">
                          {isInternalHref(notification.href, notification.category) ? (
                            <Link href={notification.href} onClick={openNotification} className="block text-inherit no-underline">
                              {content}
                            </Link>
                          ) : content}
                          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
                            {isInternalHref(notification.href, notification.category) && (
                              <Link href={notification.href} onClick={openNotification} className="inline-flex min-h-9 items-center text-sm font-semibold text-[#a33f24] underline">
                                {notification.category === "creation" && notification.title === "Serve una revisione" ? "Rivedi evento" : "Apri"}
                              </Link>
                            )}
                            {!notification.readAt && (
                              <button
                                type="button"
                                data-testid="notification-mark-read"
                                onClick={() => void markRead(notification.id)}
                                className="inline-flex min-h-9 cursor-pointer items-center text-sm font-semibold text-black/70 underline"
                              >
                                Segna come letta
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {actionError && <p role="alert" className="shrink-0 border-t border-red-200 px-4 py-2 text-xs text-red-700">{actionError}</p>}
        </dialog>
      )}
    </div>
  );
}

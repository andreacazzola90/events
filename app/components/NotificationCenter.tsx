"use client";

import Link from "next/link";
import { Bell } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { notificationPanelState } from "../../lib/notification-policy";

type UserNotification = {
  id: string;
  category: string;
  title: string;
  message: string;
  href: string | null;
  createdAt: string;
  readAt: string | null;
};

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
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const pendingReadIds = useRef(new Set<string>());
  const requestVersion = useRef(0);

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
    if (!isAuthenticated) return;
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
    if (!isOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !containerRef.current?.contains(event.target)) setIsOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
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
    requestVersion.current += 1;
    setActionError("");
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

  if (!isAuthenticated) return null;
  const panelState = notificationPanelState(hasLoaded, Boolean(loadError), notifications.length);

  return (
    <div ref={containerRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => {
          const nextOpen = !isOpen;
          setIsOpen(nextOpen);
          setActionError("");
          if (nextOpen) void loadNotifications();
        }}
        aria-label={unreadCount ? `Notifiche, ${unreadCount} non lette` : "Notifiche"}
        aria-expanded={isOpen}
        aria-controls="notification-center-panel"
        title="Notifiche"
        className="header-icon-control relative inline-flex h-11 w-11 items-center justify-center border border-black/20 bg-white text-[#1d1d1b] transition-colors"
      >
        <Bell className="h-5 w-5" aria-hidden="true" />
        {unreadCount > 0 && (
          <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-[#d65a38] ring-2 ring-white" aria-hidden="true" />
        )}
      </button>
      {isOpen && (
        <section
          id="notification-center-panel"
          role="region"
          aria-label="Le tue notifiche"
          className="absolute right-0 top-full z-[60] mt-2 flex max-h-[calc(100dvh-4.5rem-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-[min(24rem,calc(100vw-2rem))] flex-col overflow-hidden border border-black/10 bg-white text-[#1d1d1b] shadow-xl max-lg:fixed max-lg:left-[max(1rem,env(safe-area-inset-left,0px))] max-lg:right-[max(1rem,env(safe-area-inset-right,0px))] max-lg:top-[calc(4.5rem+env(safe-area-inset-top,0px))] max-lg:mt-0 max-lg:w-auto max-lg:max-w-96"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-black/10 px-4 py-3">
            <h2 className="text-sm font-bold">Notifiche</h2>
            {unreadCount > 0 && (
              <button type="button" onClick={() => void markAllRead()} className="text-xs font-semibold text-[#a33f24] underline">
                Segna tutte come lette
              </button>
            )}
          </div>
          <div data-testid="notification-list" className="min-h-0 max-h-[min(70dvh,32rem)] flex-1 overflow-y-auto overscroll-contain">
            {panelState === "error" ? (
              <p role="alert" className="p-4 text-sm text-red-700">{loadError}</p>
            ) : panelState === "loading" ? (
              <p role="status" className="p-5 text-sm text-black/60">Caricamento notifiche…</p>
            ) : panelState === "empty" ? (
              <p className="p-5 text-sm text-black/60">Non hai notifiche.</p>
            ) : (
              <ul>
                {notifications.map(notification => (
                  <li
                    key={notification.id}
                    className={`border-b border-black/5 p-4 last:border-0 ${notification.readAt ? "bg-white" : "bg-[#fbf4ef]"}`}
                  >
                    <div className="flex items-start gap-2">
                      {!notification.readAt && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#d65a38]" aria-hidden="true" />}
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-bold">
                          {notification.title}
                          {!notification.readAt && <span className="sr-only">, non letta</span>}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-black/70">{notification.message}</p>
                        <time className="mt-2 block text-xs text-black/50" dateTime={notification.createdAt}>
                          {new Date(notification.createdAt).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" })}
                        </time>
                        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                          {isInternalHref(notification.href, notification.category) && (
                            <Link href={notification.href} onClick={() => {
                              if (!notification.readAt) void markRead(notification.id);
                            }} className="inline-flex min-h-9 items-center text-sm font-semibold text-[#a33f24] underline">
                              {notification.category === "creation" && notification.title === "Serve una revisione" ? "Rivedi evento" : "Apri"}
                            </Link>
                          )}
                          {!notification.readAt ? (
                            <button
                              type="button"
                              data-testid="notification-mark-read"
                              onClick={() => void markRead(notification.id)}
                              className="inline-flex min-h-9 items-center text-sm font-semibold text-black/70 underline"
                            >
                              Segna come letta
                            </button>
                          ) : (
                            <span className="text-xs text-black/50">Letta</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
          {actionError && <p role="alert" className="shrink-0 border-t border-red-200 px-4 py-2 text-xs text-red-700">{actionError}</p>}
        </section>
      )}
    </div>
  );
}

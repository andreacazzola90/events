"use client";

import { useState, type FormEvent } from "react";

export default function NotificationsTab() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [href, setHref] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const publish = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, message, href: href.trim() || null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Impossibile pubblicare l’avviso.");
      setTitle("");
      setMessage("");
      setHref("");
      setFeedback({
        kind: "success",
        text: `Avviso inviato a ${result.created} ${result.created === 1 ? "utente" : "utenti"}.`,
      });
    } catch (error) {
      setFeedback({
        kind: "error",
        text: error instanceof Error ? error.message : "Impossibile pubblicare l’avviso.",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-5">
      <p className="text-sm text-gray-300">
        Pubblica un avviso nel centro notifiche degli utenti registrati. I messaggi sono personali e non possono essere modificati dopo l’invio.
      </p>
      <form onSubmit={publish} className="space-y-4">
        <label className="block space-y-1.5 text-sm font-medium text-gray-100">
          Titolo
          <input
            required
            maxLength={120}
            value={title}
            onChange={event => setTitle(event.target.value)}
            className="input input-bordered w-full"
          />
        </label>
        <label className="block space-y-1.5 text-sm font-medium text-gray-100">
          Messaggio
          <textarea
            required
            maxLength={1000}
            rows={5}
            value={message}
            onChange={event => setMessage(event.target.value)}
            className="textarea textarea-bordered w-full"
          />
        </label>
        <label className="block space-y-1.5 text-sm font-medium text-gray-100">
          Link interno (facoltativo)
          <input
            type="text"
            maxLength={300}
            placeholder="/account"
            value={href}
            onChange={event => setHref(event.target.value)}
            className="input input-bordered w-full"
          />
        </label>
        {feedback && (
          <p role={feedback.kind === "error" ? "alert" : "status"} className={feedback.kind === "error" ? "text-sm text-red-300" : "text-sm text-emerald-300"}>
            {feedback.text}
          </p>
        )}
        <button type="submit" disabled={saving} className="btn btn-primary" aria-busy={saving}>
          {saving ? "Pubblicazione…" : "Pubblica avviso"}
        </button>
      </form>
    </div>
  );
}

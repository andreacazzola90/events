"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, ImageIcon, LoaderCircle, Save, Send, ShieldCheck } from "lucide-react";

type InstagramSettings = {
  igUserId: string;
  hasAccessToken: boolean;
  graphApiVersion: string;
  autoPublish: boolean;
  publishDays: number[];
  timeZone: string;
  lastRunSlot: string | null;
  lastRunAt: string | null;
  lastMediaId: string | null;
  lastInstagramPostId: string | null;
  lastFacebookPostId: string | null;
  lastInstagramStoryId: string | null;
  lastPublicationKey: string | null;
  lastError: string | null;
  envFallback: { igUserId: boolean; accessToken: boolean };
  selectedConnectionConfigured: boolean;
  selectedConnectionIsMine: boolean;
  myConnection: { connected: boolean; username: string | null; canPublish: boolean; canPublishFacebook: boolean; facebookPageName: string | null };
};

type Feedback = { kind: "success" | "error"; text: string } | null;

type ChannelResult = {
  published: boolean;
  mediaId?: string;
  postId?: string;
  skipped?: boolean;
  reason?: string;
  error?: string;
};

type WeeklyPreview = {
  storyUrl: string | null;
  postUrl: string | null;
  caption: string;
  totalEvents: number;
  range: { from: string; to: string } | null;
  instagramPost: ChannelResult | null;
  facebookPost: ChannelResult | null;
  instagramStory: ChannelResult | null;
};

type RunMode = "preview" | "post" | "story" | "both";

const channelStatusText = (channel: ChannelResult | null) => {
  if (!channel) return null;
  if (channel.error) return { text: channel.reason || "Pubblicazione non riuscita.", className: "text-red-300" };
  if (channel.published && channel.reason === "already_published")
    return { text: "Già pubblicato per questa settimana: non verrà duplicato.", className: "text-amber-200" };
  if (channel.published) return { text: "Pubblicato.", className: "text-emerald-300" };
  if (channel.reason === "not_selected") return { text: "Non selezionato in questa esecuzione.", className: "text-gray-400" };
  return { text: "Anteprima generata, non ancora pubblicato.", className: "text-gray-400" };
};

const WEEKDAYS = [
  { value: 1, label: "Lun" },
  { value: 2, label: "Mar" },
  { value: 3, label: "Mer" },
  { value: 4, label: "Gio" },
  { value: 5, label: "Ven" },
  { value: 6, label: "Sab" },
  { value: 0, label: "Dom" },
];

const inputClass =
  "mt-1.5 min-h-10 w-full border border-white/15 bg-[#17191f] px-3 text-sm font-normal text-white placeholder:text-gray-500 focus:border-white/50 focus:outline-none";

const destinationErrors: Record<string, string> = {
  instagram_permission_denied: "Meta non conferma il permesso di pubblicazione. Autorizza nuovamente instagram_content_publish.",
  instagram_token_expired: "La connessione Instagram è scaduta o revocata. Ricollega l'account.",
  facebook_permission_denied: "Permesso Facebook mancante o revocato. Autorizza nuovamente pages_manage_posts.",
  facebook_page_unavailable: "Pagina Facebook collegata all'account Instagram non trovata. Ricollega l'account selezionando la Pagina.",
  instagram_unavailable: "Verifica Meta non disponibile. Riprova più tardi.",
  instagram_selected_connection_unavailable: "La connessione Instagram selezionata non è più disponibile. Ricollega o seleziona di nuovo il tuo account.",
  instagram_credentials_missing: "Credenziali Instagram mancanti. Seleziona un account autorizzato o configura le credenziali manuali.",
};

const destinationErrorMessage = (error: unknown) => {
  const message = error instanceof Error ? error.message : "Destinazione non salvata";
  return destinationErrors[message] || message;
};

const lastStoryErrorMessage = (code: string | null) => {
  if (!code) return null;
  if (code === "instagram_publication_partial") return "Pubblicazione parziale: controlla i risultati del cron e i contenuti già pubblicati prima di riprovare.";
  return destinationErrors[code] || "L'ultima pubblicazione non è riuscita. Verifica la connessione e i permessi.";
};

export default function InstagramStoryTab() {
  const [settings, setSettings] = useState<InstagramSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [igUserId, setIgUserId] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [removeToken, setRemoveToken] = useState(false);
  const [graphApiVersion, setGraphApiVersion] = useState("v22.0");
  const [autoPublish, setAutoPublish] = useState(false);
  const [publishDays, setPublishDays] = useState<number[]>([3]);
  const [busy, setBusy] = useState<"save" | "test" | RunMode | null>(null);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [preview, setPreview] = useState<WeeklyPreview | null>(null);

  const applySettings = useCallback((data: InstagramSettings) => {
    setSettings(data);
    setIgUserId(data.igUserId);
    setGraphApiVersion(data.graphApiVersion);
    setAutoPublish(data.autoPublish);
    setPublishDays(data.publishDays);
    setAccessToken("");
    setRemoveToken(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/instagram-story", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data?.error || "Impossibile caricare le impostazioni");
        if (!cancelled) applySettings(data);
      })
      .catch((error) => {
        if (!cancelled) setLoadError(error instanceof Error ? error.message : "Errore di caricamento");
      });
    return () => {
      cancelled = true;
    };
  }, [applySettings]);

  const toggleDay = (day: number) => {
    setPublishDays((current) =>
      current.includes(day) ? current.filter((value) => value !== day) : [...current, day],
    );
  };

  const handleSave = async () => {
    setBusy("save");
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/instagram-story", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          igUserId,
          graphApiVersion,
          autoPublish,
          publishDays,
          ...(removeToken ? { accessToken: null } : accessToken.trim() ? { accessToken } : {}),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data?.error || "Salvataggio non riuscito");
      applySettings(data);
      setFeedback({ kind: "success", text: "Impostazioni Instagram salvate." });
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error ? error.message : "Salvataggio non riuscito" });
    } finally {
      setBusy(null);
    }
  };

  const handleTest = async () => {
    setBusy("test");
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/instagram-story", { method: "POST" });
      const data = await response.json();
      if (!response.ok || !data?.ok) throw new Error(data?.error || "Verifica non riuscita");
      setFeedback({
        kind: "success",
        text: `Connessione riuscita${data.username ? ` come @${data.username}` : ""}.`,
      });
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error ? error.message : "Verifica non riuscita" });
    } finally {
      setBusy(null);
    }
  };

  const setConnectedDestination = async (selectMine: boolean) => {
    setBusy("save");
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/instagram-story", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ selectedInstagramScanUserId: selectMine ? "me" : null }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result?.error || "Destinazione non salvata");
      const refreshed = await fetch("/api/admin/instagram-story", { cache: "no-store" });
      const data = await refreshed.json();
      if (!refreshed.ok) throw new Error(data?.error || "Impossibile aggiornare la destinazione");
      applySettings(data);
      setFeedback({ kind: "success", text: !selectMine
        ? "Selezione rimossa: restano attive le credenziali manuali preesistenti."
        : "Connessione Instagram verificata e selezionata per la pubblicazione settimanale." });
    } catch (error) {
      setFeedback({ kind: "error", text: destinationErrorMessage(error) });
    } finally {
      setBusy(null);
    }
  };

  const runStory = async (mode: RunMode) => {
    const publish = mode !== "preview";
    const channels = mode === "post" ? ["post", "facebook"] : mode === "story" ? ["story"] : ["post", "facebook", "story"];
    const confirmText =
      mode === "post"
        ? "Pubblicare adesso il post su Instagram e sulla Pagina Facebook?"
        : mode === "story"
          ? "Pubblicare adesso la storia su Instagram?"
          : "Pubblicare adesso post Instagram, post Facebook e storia?";
    if (publish && !window.confirm(confirmText)) return;
    setBusy(mode);
    setFeedback(null);
    try {
      const response = await fetch("/api/admin/run-cron/instagram-story", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ target: "instagram-story", publish, channels }),
      });
      const result = await response.json();
      const data = result?.data;
      if (data?.latestImageUrl || data?.feedImageUrl) {
        const stamp = Date.now();
        setPreview({
          storyUrl: data.latestImageUrl ? `${data.latestImageUrl}?t=${stamp}` : null,
          postUrl: data.feedImageUrl ? `${data.feedImageUrl}?t=${stamp}` : null,
          caption: data.caption || "",
          totalEvents: data.totalEvents ?? 0,
          range: data.range ?? null,
          instagramPost: data.instagramPost ?? null,
          facebookPost: data.facebookPost ?? null,
          instagramStory: data.instagramStory ?? null,
        });
      }
      if (!response.ok || result?.status !== 200 || data?.status !== "success") {
        throw new Error(data?.details || data?.error || result?.error || "Generazione non riuscita");
      }
      const publishedLabels = [
        data.instagramPost?.published ? "post Instagram" : null,
        data.facebookPost?.published ? "post Facebook" : null,
        data.instagramStory?.published ? "storia" : null,
      ].filter(Boolean);
      setFeedback({
        kind: "success",
        text: publish
          ? `Pubblicato: ${publishedLabels.join(", ")} (${data.totalEvents} eventi).`
          : `Anteprime generate con ${data.totalEvents} eventi: controlla post e storia qui sotto.`,
      });
      // Refresh last-published ids shown in the schedule section.
      const refreshed = await fetch("/api/admin/instagram-story", { cache: "no-store" });
      if (refreshed.ok) applySettings(await refreshed.json());
    } catch (error) {
      setFeedback({ kind: "error", text: error instanceof Error ? error.message : "Operazione non riuscita" });
    } finally {
      setBusy(null);
    }
  };

  if (loadError) {
    return <p role="alert" className="mb-0 text-sm text-red-300">{loadError}</p>;
  }

  if (!settings) {
    return (
      <p className="mb-0 inline-flex items-center gap-2 text-sm text-gray-300">
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />Caricamento impostazioni…
      </p>
    );
  }

  const scheduleInvalid = autoPublish && publishDays.length === 0;
  const tokenPlaceholder = settings.hasAccessToken
    ? "Token salvato: lascia vuoto per mantenerlo"
    : settings.envFallback.accessToken
      ? "Usa il token delle variabili d'ambiente"
      : "Incolla l'access token di lunga durata";

  return (
    <div className="space-y-10 text-white">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="mb-1 text-xs uppercase tracking-widest text-gray-400">Social</p>
          <h2 className="mb-2 text-2xl font-black sm:text-3xl">Instagram</h2>
          <p className="mb-0 max-w-2xl text-sm text-gray-300">
            Genera e guarda le anteprime del post e della storia con gli eventi della settimana, pubblicali insieme o uno alla volta, e scegli quando farlo in automatico. Il post va anche sulla Pagina Facebook con la stessa immagine e descrizione.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={busy !== null || scheduleInvalid}
          className="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
        >
          {busy === "save" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Save className="h-4 w-4" aria-hidden="true" />}
          {busy === "save" ? "Salvataggio…" : "Salva modifiche"}
        </button>
      </header>

      <section aria-labelledby="instagram-run-title" className="border-t border-white/10 pt-7">
        <h3 id="instagram-run-title" className="mb-1 text-lg font-bold">Genera e pubblica</h3>
        <p className="mb-5 max-w-3xl text-sm text-gray-400">
          Genera le anteprime per vedere post e storia prima di pubblicare. Puoi pubblicare solo il post
          (Instagram e Pagina Facebook), solo la storia, oppure tutto insieme. Se un canale è già stato
          pubblicato per questa settimana non viene duplicato. Salva le modifiche alle impostazioni prima di generare o pubblicare.
        </p>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => runStory("preview")}
            disabled={busy !== null}
            className="inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {busy === "preview" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImageIcon className="h-4 w-4" aria-hidden="true" />}
            Genera anteprime
          </button>
          <button
            type="button"
            onClick={() => runStory("post")}
            disabled={busy !== null}
            className="inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {busy === "post" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Pubblica post
          </button>
          <button
            type="button"
            onClick={() => runStory("story")}
            disabled={busy !== null}
            className="inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {busy === "story" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Pubblica storia
          </button>
          <button
            type="button"
            onClick={() => runStory("both")}
            disabled={busy !== null}
            className="btn btn-primary inline-flex items-center gap-2 disabled:opacity-50"
          >
            {busy === "both" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Send className="h-4 w-4" aria-hidden="true" />}
            Pubblica post e storia
          </button>
        </div>
        {preview && (
          <div className="mt-6">
            <p className="mb-4 text-sm text-gray-300">
              {preview.totalEvents} eventi
              {preview.range ? ` dal ${preview.range.from} al ${preview.range.to}` : ""}. Tocca un'immagine per aprirla a grandezza piena.
            </p>
            <div className="grid items-start gap-6 md:grid-cols-2">
              <figure className="m-0">
                <figcaption className="mb-2 text-sm font-bold">Post Instagram e Facebook</figcaption>
                {preview.postUrl && (
                  <a href={preview.postUrl} target="_blank" rel="noreferrer" className="block">
                    <img src={preview.postUrl} alt="Anteprima post settimanale" className="aspect-[4/5] w-full max-w-md border border-white/15 object-cover" />
                  </a>
                )}
                {[["Instagram", preview.instagramPost], ["Facebook", preview.facebookPost]].map(([label, channel]) => {
                  const status = channelStatusText(channel as ChannelResult | null);
                  return status ? (
                    <p key={label as string} className={`mb-0 mt-2 text-sm ${status.className}`}>{label as string}: {status.text}</p>
                  ) : null;
                })}
                {preview.caption && (
                  <div className="mt-4 max-w-md">
                    <p className="mb-1 text-xs font-semibold text-gray-300">Descrizione del post</p>
                    <pre className="max-h-64 overflow-auto whitespace-pre-wrap border border-white/15 bg-[#17191f] p-3 font-sans text-sm text-gray-200">{preview.caption}</pre>
                  </div>
                )}
              </figure>
              <figure className="m-0">
                <figcaption className="mb-2 text-sm font-bold">Storia Instagram</figcaption>
                {preview.storyUrl && (
                  <a href={preview.storyUrl} target="_blank" rel="noreferrer" className="block">
                    <img src={preview.storyUrl} alt="Anteprima storia settimanale" className="aspect-[9/16] w-full max-w-64 border border-white/15 object-cover" />
                  </a>
                )}
                {(() => {
                  const status = channelStatusText(preview.instagramStory);
                  return status ? <p className={`mb-0 mt-2 text-sm ${status.className}`}>Storia: {status.text}</p> : null;
                })()}
              </figure>
            </div>
          </div>
        )}
      </section>


      <section aria-labelledby="instagram-access-title" className="border-t border-white/10 pt-7">
        <h3 id="instagram-access-title" className="mb-1 text-lg font-bold">Accesso</h3>
        <p className="mb-5 max-w-3xl text-sm text-gray-400">
          Per le credenziali manuali usa un token Graph con <code>instagram_basic</code> (e{" "}
          <code>instagram_content_publish</code> se deve pubblicare). In alternativa, autorizza dalla sezione
          Destinazione con il flusso Meta facoltativo. Il token manuale viene salvato cifrato e non viene più mostrato.
        </p>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)_10rem]">
          <label className="block text-xs font-semibold text-gray-300">
            ID account Instagram
            <input
              inputMode="numeric"
              value={igUserId}
              onChange={(event) => setIgUserId(event.target.value.replace(/\D/g, ""))}
              placeholder={settings.envFallback.igUserId ? "Usa l'ID delle variabili d'ambiente" : "Es. 17841400000000000"}
              className={inputClass}
            />
          </label>
          <label className="block text-xs font-semibold text-gray-300">
            Access token
            <input
              type="password"
              autoComplete="off"
              value={accessToken}
              disabled={removeToken}
              onChange={(event) => setAccessToken(event.target.value)}
              placeholder={tokenPlaceholder}
              className={`${inputClass} disabled:opacity-50`}
            />
          </label>
          <label className="block text-xs font-semibold text-gray-300">
            Versione Graph API
            <input
              value={graphApiVersion}
              onChange={(event) => setGraphApiVersion(event.target.value.trim())}
              placeholder="v22.0"
              className={inputClass}
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-4">
          {settings.hasAccessToken && (
            <label className="flex items-center gap-2 text-sm text-gray-300">
              <input type="checkbox" checked={removeToken} onChange={(event) => setRemoveToken(event.target.checked)} />
              Rimuovi il token salvato
            </label>
          )}
          <button
            type="button"
            onClick={handleTest}
            disabled={busy !== null}
            className="inline-flex min-h-10 items-center gap-2 border border-white/20 px-3 text-sm font-semibold text-white transition-colors hover:bg-white/10 disabled:opacity-50"
          >
            {busy === "test" ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ShieldCheck className="h-4 w-4" aria-hidden="true" />}
            Verifica connessione
          </button>
          <span className="text-xs text-gray-400">La verifica usa le credenziali già salvate.</span>
        </div>
      </section>

      <section aria-labelledby="instagram-destination-title" className="border-t border-white/10 pt-7">
        <h3 id="instagram-destination-title" className="mb-1 text-lg font-bold">Destinazione della pubblicazione</h3>
        <p className="mb-5 max-w-3xl text-sm text-gray-400">
          La scelta è globale e viene usata sia per la pubblicazione manuale sia per quella programmata. Autorizzando la pubblicazione con Meta, la tua connessione viene selezionata automaticamente. Senza una selezione restano in uso le credenziali manuali attuali.
        </p>
        {settings.myConnection.canPublish ? (
          <div className="mb-4 text-sm text-emerald-200">
            <p className="mb-2">Account personale collegato: @{settings.myConnection.username} · permesso instagram_content_publish autorizzato
              {settings.myConnection.canPublishFacebook
                ? ` · Pagina Facebook${settings.myConnection.facebookPageName ? ` “${settings.myConnection.facebookPageName}”` : ""} autorizzata (pages_manage_posts).`
                : " · permesso Facebook pages_manage_posts non ancora autorizzato: riautorizza per pubblicare anche sulla Pagina."}</p>
            <a className="btn btn-outline" href="/api/admin/instagram-scan/oauth/start?publishing=1">Riautorizza pubblicazione con Meta</a>
          </div>
        ) : settings.myConnection.connected ? (
          <div className="mb-4 text-sm text-amber-200">
            <p className="mb-2">Account collegato @{settings.myConnection.username}, ma la pubblicazione non è autorizzata.</p>
            <a className="btn btn-outline" href="/api/admin/instagram-scan/oauth/start?publishing=1">Autorizza pubblicazione con Meta</a>
          </div>
        ) : (
          <div className="mb-4 text-sm text-gray-300">
            <p className="mb-2">Nessun account Instagram collegato al tuo utente admin.</p>
            <a className="btn btn-outline" href="/api/admin/instagram-scan/oauth/start?publishing=1">Collega account e autorizza pubblicazione</a>
          </div>
        )}
        {settings.selectedConnectionConfigured && !settings.selectedConnectionIsMine && (
          <p role="status" className="mb-4 text-amber-200">
            La destinazione globale selezionata non è la tua connessione o non è più disponibile. Non verrà usato un account alternativo.
          </p>
        )}
        {settings.selectedConnectionIsMine && !settings.myConnection.canPublish && (
          <p role="alert" className="mb-4 text-amber-200">
            La connessione selezionata non è più utilizzabile. La pubblicazione fallirà senza ricorrere alle credenziali manuali.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => void setConnectedDestination(true)}
            disabled={busy !== null || !settings.myConnection.canPublish}
            className="btn btn-primary disabled:opacity-50"
          >
            {settings.selectedConnectionIsMine ? "Connessione personale selezionata" : "Usa la mia connessione Instagram"}
          </button>
          <button
            type="button"
            onClick={() => void setConnectedDestination(false)}
            disabled={busy !== null || !settings.selectedConnectionConfigured}
            className="btn btn-outline disabled:opacity-50"
          >
            Torna alle credenziali manuali
          </button>
        </div>
      </section>

      <section aria-labelledby="instagram-schedule-title" className="border-t border-white/10 pt-7">
        <h3 id="instagram-schedule-title" className="mb-1 text-lg font-bold">Programmazione</h3>
        <p className="mb-5 max-w-3xl text-sm text-gray-400">
          Il cron giornaliero parte tra le 18:00 e le 19:00 UTC (19–20 in inverno, 20–21 in estate a Roma). Nei
          giorni scelti viene generata l'immagine con gli eventi da giovedì a mercoledì e, se la pubblicazione
          automatica è attiva, pubblicata come post Instagram, post Facebook e storia Instagram.
        </p>
        <label className="mb-5 flex items-center gap-3 text-sm font-semibold text-white">
          <input type="checkbox" checked={autoPublish} onChange={(event) => setAutoPublish(event.target.checked)} />
          Pubblica automaticamente su Instagram e Facebook
        </label>
        <fieldset className="mb-5">
          <legend className="mb-2 text-xs font-semibold text-gray-300">Giorni</legend>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((day) => {
              const active = publishDays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  onClick={() => toggleDay(day.value)}
                  aria-pressed={active}
                  className={`min-h-10 min-w-14 border px-3 text-sm font-semibold transition-colors ${
                    active ? "border-white bg-white text-[#17191f]" : "border-white/20 text-gray-300 hover:bg-white/10"
                  }`}
                >
                  {day.label}
                </button>
              );
            })}
          </div>
          {scheduleInvalid && (
            <p role="alert" className="mb-0 mt-2 text-sm text-red-300">Scegli almeno un giorno.</p>
          )}
        </fieldset>
        <dl className="mt-6 grid gap-2 text-sm sm:grid-cols-[12rem_minmax(0,1fr)]">
          <dt className="text-gray-400">Ultima esecuzione</dt>
          <dd className="mb-0 text-gray-200">
            {settings.lastRunAt ? new Date(settings.lastRunAt).toLocaleString("it-IT") : "Mai"}
          </dd>
          <dt className="text-gray-400">Ultimo post Instagram</dt>
          <dd className="mb-0 text-gray-200">{settings.lastInstagramPostId ?? "Nessuno"}</dd>
          <dt className="text-gray-400">Ultimo post Facebook</dt>
          <dd className="mb-0 text-gray-200">{settings.lastFacebookPostId ?? "Nessuno"}</dd>
          <dt className="text-gray-400">Ultima storia pubblicata</dt>
          <dd className="mb-0 text-gray-200">{settings.lastInstagramStoryId ?? settings.lastMediaId ?? "Nessuna"}</dd>
          {settings.lastError && (
            <>
              <dt className="text-gray-400">Ultimo errore</dt>
              <dd className="mb-0 break-words text-red-300">{lastStoryErrorMessage(settings.lastError)}</dd>
            </>
          )}
        </dl>
      </section>

      {feedback && (
        <p
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`mb-0 inline-flex items-center gap-2 text-sm ${feedback.kind === "error" ? "text-red-300" : "text-emerald-300"}`}
        >
          {feedback.kind === "success" && <CheckCircle2 className="h-4 w-4" aria-hidden="true" />}
          {feedback.text}
        </p>
      )}
    </div>
  );
}

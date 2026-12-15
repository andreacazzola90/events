"use client";

import { useCallback, useEffect, useState } from "react";

// Prototipo: tre grafiche per la story settimanale, selezionabili con ?variant=A, B o C.
const variants = [
  { key: "A", name: "La locandina", description: "Editoriale, calda e tipografica. Come una locandina affissa in città." },
  { key: "B", name: "Il programma", description: "Ordinata e contemporanea. Una settimana da leggere a colpo d’occhio." },
  { key: "C", name: "Dopo il tramonto", description: "La tua proposta rivista: colori della pagina Crea evento, intestazione compatta e una miniatura per ogni evento." },
] as const;

const days = [
  { day: "GIO", date: "17", events: [["Aperitivo in musica", "19:00 · Schio"], ["Cinema sotto le stelle", "21:00 · Thiene"]] },
  { day: "VEN", date: "18", events: [["Mercatino in centro", "10:00 · Schio"], ["Jazz al teatro", "20:30 · Thiene"], ["Notte in biblioteca", "21:00 · Malo"]] },
  { day: "SAB", date: "19", events: [["Passeggiata in collina", "09:30 · Marano"], ["Laboratorio creativo", "15:00 · Schio"], ["Concerto d’inverno", "20:30 · Valdagno"], ["Festa in piazza", "21:00 · Santorso"]] },
  { day: "DOM", date: "20", events: [["Mercato dei produttori", "09:00 · Schio"], ["Visita al museo", "10:30 · Thiene"], ["Teatro per famiglie", "16:00 · Malo"], ["Musica dal vivo", "18:00 · Schio"]] },
  { day: "LUN", date: "21", events: [["Incontro con l’autore", "18:30 · Schio"], ["Cineforum", "20:45 · Thiene"]] },
  { day: "MAR", date: "22", events: [["Yoga e movimento", "18:00 · Malo"], ["Serata giochi", "20:30 · Schio"]] },
  { day: "MER", date: "23", events: [["Mostra fotografica", "17:00 · Thiene"], ["Concerto di Natale", "20:30 · Schio"]] },
];

const samplePosters = [
  "1761754800314", "1761754918850", "1761755271113", "1761845518145", "1761845755415",
  "1761846003363", "1761846031137", "1761846181006", "1761915698637", "1761915753403",
  "1761915916337", "1761915946473", "1762441230570", "1763053282483", "1763054438260",
  "1765798881883", "1765815972643", "1765815972838", "1765815972910",
];

const sampleDescriptions = [
  "Un brindisi in compagnia, accompagnato da musica dal vivo e sapori del territorio.",
  "Una serata di cinema all’aperto, sotto le stelle e in compagnia degli amici.",
  "Bancarelle, artigianato e idee regalo tra le vie del centro cittadino.",
  "Una serata di musica jazz a teatro, tra improvvisazione e sonorità dal vivo.",
  "Letture, incontri e storie da scoprire tra gli scaffali della biblioteca.",
  "Un percorso panoramico nella natura, alla scoperta dei sentieri in collina.",
  "Un pomeriggio per creare insieme, sperimentare e dare spazio alla fantasia.",
  "Musica dal vivo e atmosfere accoglienti per le serate d’inverno.",
  "Una serata di festa nel cuore del paese, tra musica e persone del territorio.",
  "Prodotti locali, sapori di stagione e incontri con i produttori della zona.",
  "Un percorso guidato alla scoperta delle collezioni e delle storie del museo.",
  "Uno spettacolo dedicato a grandi e piccoli, da condividere con tutta la famiglia.",
  "Un aperitivo in compagnia con musica dal vivo e artisti del territorio.",
  "Una conversazione tra libri e storie, insieme all’autore e ai lettori.",
  "Una proiezione seguita da un momento di incontro e confronto sul film.",
  "Un momento dedicato al movimento e al relax, aperto anche ai principianti.",
  "Una serata di giochi da tavolo e divertimento da condividere insieme.",
  "Una mostra di immagini e racconti che esplorano il nostro territorio.",
  "Un concerto per aspettare il Natale insieme, tra musica e atmosfera di festa.",
];

function VariantA() {
  return (
    <article className="story story-a" aria-label="Proposta A: La locandina">
      <div className="a-top"><span>EVENTSCANNER</span><span>ALTO VICENTINO ↗</span></div>
      <div className="a-kicker"><span>LA TUA SETTIMANA</span><span>№ 51 / 2026</span></div>
      <h2>Cosa<br /><em>succede.</em></h2>
      <div className="a-intro"><span>17 — 23 DICEMBRE</span><span>19 EVENTI<br />DA VIVERE INSIEME</span></div>
      <div className="a-list">
        {days.map(({ day, date, events }) => (
          <div className="a-day" key={day}>
            <div className="a-date"><b>{date}</b><span>{day}</span></div>
            <div className="a-events">{events.map(([title, detail]) => <div key={title}><strong>{title}</strong><small>{detail}</small></div>)}</div>
          </div>
        ))}
      </div>
      <div className="a-footer"><span>FUORI C’È SEMPRE QUALCOSA.</span><b>SCOPRI TUTTI GLI EVENTI ↗</b></div>
    </article>
  );
}

function VariantB() {
  return (
    <article className="story story-b" aria-label="Proposta B: Il programma">
      <div className="b-top"><span><i /> EVENTSCANNER</span><span>LA GUIDA LOCALE</span></div>
      <div className="b-head"><span>LA SETTIMANA<br />IN AGENDA</span><b>17—23<br /><em>DIC</em></b></div>
      <h2>Fatti<br />un piano<span>.</span></h2>
      <p className="b-subtitle">TUTTO QUELLO CHE SUCCEDE<br />INTORNO A TE, IN UN POSTO SOLO.</p>
      <div className="b-list">
        {days.map(({ day, date, events }) => (
          <div className="b-day" key={day}>
            <div className="b-date"><b>{date}</b><span>{day}</span></div>
            <div className="b-events">{events.map(([title, detail]) => <div key={title}><strong>{title}</strong><small>{detail}</small></div>)}</div>
            <span className="b-arrow">↗</span>
          </div>
        ))}
      </div>
      <div className="b-footer"><span>SCHIO &amp; ALTO VICENTINO</span><b>19 EVENTI • UNA SETTIMANA</b></div>
    </article>
  );
}

function VariantC() {
  let posterIndex = 0;
  return (
    <article className="story story-c" aria-label="Proposta C: Dopo il tramonto">
      <div className="c-top"><span>EVENT<span className="c-slash">/</span>SCANNER</span><span>SCHIO &amp; ALTO VICENTINO</span></div>
      <div className="c-heading"><h2>Eventi della settimana<span>.</span></h2><span>17 — 23 DICEMBRE <b>•</b> 19 EVENTI</span></div>
      <div className="c-list">
        {days.map(({ day, date, events }) => (
          <div className="c-day" key={day}>
            <div className="c-date"><span>{day}</span><b>{date}</b></div>
            <div className="c-events">{events.map(([title, detail]) => {
              const poster = samplePosters[posterIndex];
              const description = sampleDescriptions[posterIndex++];
              const [time, place] = detail.split(" · ");
              return <div key={title}>
                <span className="c-meta"><span>{time}</span><span>{place}</span></span>
                <img src={`/uploads/events/${poster}-event-image.jpg`} alt="" />
                <span className="c-copy"><strong>{title}</strong><span className="c-separator"> · </span><span>{description}</span></span>
              </div>;
            })}</div>
          </div>
        ))}
      </div>
      <div className="c-footer"><span>LA TUA SETTIMANA, IN UN COLPO D’OCCHIO</span><b>EVENTSCANNER ↗</b></div>
    </article>
  );
}

export default function StoryPrototype() {
  const [index, setIndex] = useState(0);

  const select = useCallback((next: number) => {
    const wrapped = (next + variants.length) % variants.length;
    const url = new URL(window.location.href);
    url.searchParams.set("variant", variants[wrapped].key);
    window.history.replaceState(null, "", url);
    setIndex(wrapped);
  }, []);

  useEffect(() => {
    const value = new URL(window.location.href).searchParams.get("variant")?.toUpperCase();
    const selected = variants.findIndex((variant) => variant.key === value);
    if (selected >= 0) setIndex(selected);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target;
      if (target instanceof HTMLElement && (target.matches("input, textarea, select") || target.isContentEditable)) return;
      if (event.key === "ArrowLeft") select(index - 1);
      if (event.key === "ArrowRight") select(index + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [index, select]);

  return (
    <main className="prototype-page">
      <div className="prototype-wrap">
        <div className="prototype-heading">
          <div><p>EVENTSCANNER / ESPLORAZIONE VISIVA</p><h1>Una nuova storia<br /><em>da raccontare.</em></h1></div>
          <div className="prototype-intro">Tre direzioni creative per gli eventi della settimana. Scegli la tua preferita, oppure combina gli elementi che ti piacciono.</div>
        </div>
        <div className="prototype-stage">
          <div className="prototype-info">
            <span>PROPOSTA 0{index + 1} / 03</span>
            <h2>{variants[index].name}</h2>
            <p>{variants[index].description}</p>
            <div className="prototype-note"><b>ANTEPRIMA DIMOSTRATIVA</b><br />Eventi, date e abbinamenti delle immagini sono di esempio. Nessuna modifica alle story pubblicate.</div>
          </div>
          <div className="story-frame">{index === 0 ? <VariantA /> : index === 1 ? <VariantB /> : <VariantC />}</div>
          <div className="prototype-side"><span>FORMATO</span><b>9:16</b><p>Progettata per le storie, con date, luoghi e tutti gli eventi della settimana.</p></div>
        </div>
      </div>
      <nav className="prototype-switcher" aria-label="Seleziona proposta">
        <button type="button" aria-label="Proposta precedente" onClick={() => select(index - 1)}>←</button>
        <span aria-live="polite">{variants[index].key} <i /> {variants[index].name}</span>
        <button type="button" aria-label="Proposta successiva" onClick={() => select(index + 1)}>→</button>
      </nav>
      <style jsx global>{`
        .prototype-page { min-height: 100vh; background: #e8e4dc; color: #242824; font-family: Arial, sans-serif; padding: 52px 24px 120px; }
        .prototype-page * { box-sizing: border-box; }
        .prototype-wrap { max-width: 1190px; margin: auto; }
        .prototype-heading { display: flex; justify-content: space-between; align-items: end; gap: 30px; border-bottom: 1px solid #bcbcb1; padding-bottom: 30px; }
        .prototype-heading p, .prototype-info > span, .prototype-side > span { font-size: 10px; font-weight: 800; letter-spacing: .16em; }
        .prototype-heading h1 { font-family: Georgia, serif; font-size: clamp(36px, 5vw, 65px); line-height: .98; font-weight: 400; letter-spacing: -.05em; margin: 20px 0 0; }
        .prototype-heading h1 em { color: #bd684c; font-weight: 400; }
        .prototype-intro { width: 280px; font-size: 13px; line-height: 1.65; color: #646b60; }
        .prototype-stage { display: grid; grid-template-columns: 1fr minmax(0, 390px) 1fr; gap: 50px; align-items: start; padding-top: 55px; }
        .prototype-info { padding-top: 24px; }
        .prototype-info > span, .prototype-side > span { color: #a55840; }
        .prototype-info h2 { font-family: Georgia, serif; font-weight: 400; font-size: 32px; line-height: 1; margin: 15px 0; }
        .prototype-info p, .prototype-side p { font-size: 13px; line-height: 1.65; color: #697066; }
        .prototype-note { margin-top: 45px; border-top: 1px solid #c9c7bc; padding-top: 16px; font-size: 11px; line-height: 1.65; color: #797e73; }
        .prototype-note b { font-size: 9px; letter-spacing: .12em; color: #555b53; }
        .prototype-side { padding-top: 24px; }
        .prototype-side b { display: block; font-family: Georgia, serif; font-size: 36px; font-weight: 400; margin: 10px 0; }
        .story-frame { width: 100%; container-type: inline-size; box-shadow: 0 25px 65px #343b3030; }
        .story { width: 100%; aspect-ratio: 9 / 16; overflow: hidden; position: relative; font-family: Arial, sans-serif; }
        .story h2, .story p { margin: 0; }
        .story-a { background: #f0e9d8; color: #303b31; padding: 7% 8% 5%; }
        .a-top, .a-kicker, .a-intro, .a-footer, .b-top, .b-head, .b-footer, .c-top, .c-footer { display: flex; justify-content: space-between; }
        .a-top { font-size: 2.15cqw; font-weight: 800; letter-spacing: .13em; border-bottom: 1px solid #859084; padding-bottom: 3%; }
        .a-kicker { color: #a55840; font-size: 2cqw; font-weight: 800; letter-spacing: .1em; margin: 5% 0 2%; }
        .story-a h2 { font: 400 15.4cqw/.83 Georgia, serif; letter-spacing: -.075em; }
        .story-a h2 em { color: #bc654a; font-weight: 400; }
        .a-intro { align-items: end; margin: 5% 0 3%; font-size: 2.4cqw; font-weight: 800; letter-spacing: .07em; }
        .a-intro span:last-child { text-align: right; font-size: 1.8cqw; line-height: 1.3; }
        .a-list { border-top: 2px solid #35443a; }
        .a-day { display: flex; border-bottom: 1px solid #b5baaa; padding: 1.6% 0; }
        .a-date { width: 15%; flex: none; display: flex; align-items: baseline; gap: 5%; color: #a75942; }
        .a-date b { font: 400 4.8cqw/.9 Georgia, serif; }
        .a-date span { font-size: 1.6cqw; font-weight: 800; }
        .a-events { flex: 1; }
        .a-events div, .b-events div, .c-events div { display: flex; align-items: baseline; justify-content: space-between; gap: 3px; white-space: nowrap; }
        .a-events strong { font-size: 2.5cqw; line-height: 1.5; }
        .a-events small { color: #6a7667; font-size: 1.85cqw; }
        .a-footer { position: absolute; bottom: 5%; left: 8%; right: 8%; font-size: 1.65cqw; letter-spacing: .06em; align-items: end; }
        .a-footer b { color: #a55840; }
        .story-b { background: #17211f; color: #f4f3e8; padding: 7% 7% 5%; }
        .b-top { font-size: 2cqw; font-weight: 800; letter-spacing: .12em; }
        .b-top i { display: inline-block; width: 2cqw; height: 2cqw; border-radius: 50%; background: #e3f36d; margin-right: 1cqw; }
        .b-top span:last-child { color: #9daaa1; }
        .b-head { margin-top: 7%; color: #bdc9bc; font-size: 2cqw; letter-spacing: .1em; font-weight: 700; line-height: 1.3; }
        .b-head b { text-align: right; color: #e3f36d; font-size: 3.4cqw; line-height: .95; }
        .b-head em { font-style: normal; font-size: 2cqw; }
        .story-b h2 { font-size: 14.5cqw; line-height: .83; letter-spacing: -.075em; font-weight: 900; margin-top: -1%; }
        .story-b h2 span { color: #e3f36d; }
        .b-subtitle { font-size: 1.9cqw; line-height: 1.5; letter-spacing: .1em; color: #adbab0; margin-top: 4% !important; }
        .b-list { margin-top: 5%; background: #e8ede2; color: #1d2925; border-radius: 2.2cqw; padding: 2% 4%; }
        .b-day { display: flex; align-items: center; gap: 3%; padding: 1.5% 0; border-bottom: 1px solid #c1cbc0; }
        .b-day:last-child { border-bottom: 0; }
        .b-date { flex: 0 0 10%; text-align: center; }
        .b-date b { display: block; font-size: 4.2cqw; line-height: 1; letter-spacing: -.07em; }
        .b-date span { font-size: 1.6cqw; font-weight: 800; color: #6c7d70; }
        .b-events { flex: 1; }
        .b-events strong { font-size: 2.5cqw; line-height: 1.48; }
        .b-events small { font-size: 1.8cqw; color: #66766b; }
        .b-arrow { font-size: 3cqw; color: #80907d; }
        .b-footer { position: absolute; bottom: 5%; left: 7%; right: 7%; color: #acbbae; font-size: 1.8cqw; letter-spacing: .08em; }
        .b-footer b { color: #e3f36d; }
        .story-c { background: radial-gradient(ellipse at 100% 5%, #d65a3838, transparent 38%), radial-gradient(ellipse at 0% 80%, #d65a3824, transparent 38%), linear-gradient(160deg, #201816 0%, #171719 48%, #211a1a 100%); color: #f5f2ec; padding: 6% 6% 4%; }
        .c-top, .c-heading, .c-list, .c-footer { position: relative; }
        .c-top { font-size: 1.9cqw; font-weight: 800; letter-spacing: .1em; align-items: center; }
        .c-slash { color: #d65a38; }
        .c-top span:last-child { color: #b2afa9; font-size: 1.65cqw; }
        .c-heading { margin-top: 3%; display: flex; justify-content: space-between; align-items: baseline; }
        .story-c h2 { font: 800 4.3cqw/1.1 Arial, sans-serif; letter-spacing: -.04em; }
        .story-c h2 span, .c-heading > span b { color: #ff9a7f; }
        .c-heading > span { color: #b2afa9; font-size: 1.65cqw; font-weight: 800; letter-spacing: .04em; }
        .c-list { margin-top: 3%; border-top: 1px solid #ffffff30; }
        .c-day { display: flex; gap: 2%; padding: 1.15% 0; border-bottom: 1px solid #ffffff20; }
        .c-date { width: 9%; flex: none; padding-top: 1%; }
        .c-date span { display: block; color: #ff9a7f; font-size: 1.65cqw; font-weight: 800; letter-spacing: .06em; }
        .c-date b { font-size: 4.1cqw; line-height: 1; letter-spacing: -.05em; }
        .c-events { flex: 1; display: flex; flex-direction: column; gap: .6cqw; min-width: 0; }
        .c-events > div { display: flex; align-items: center; gap: 2%; min-width: 0; }
        .c-meta { width: 14%; flex: none; display: flex; flex-direction: column; min-width: 0; color: #c4bcb6; font-size: 1.8cqw; line-height: 1.25; }
        .c-meta span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
        .c-events img { width: 6.1cqw; height: 6.1cqw; object-fit: cover; border-radius: .6cqw; flex: none; background: #443936; }
        .c-copy { flex: 1; min-width: 0; display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; overflow: hidden; white-space: normal; color: #b2afa9; font-size: 1.9cqw; line-height: 2.8cqw; }
        .c-copy strong { color: #f5f2ec; font-size: 2.35cqw; }
        .c-separator { color: #ff9a7f; font-weight: 800; }
        .c-footer { position: absolute; bottom: 3.5%; left: 6%; right: 6%; color: #a7a29c; font-size: 1.55cqw; letter-spacing: .06em; }
        .c-footer b { color: #ff9a7f; }
        .prototype-switcher { position: fixed; z-index: 100; left: 50%; bottom: 24px; transform: translateX(-50%); display: flex; align-items: center; gap: 8px; padding: 6px; background: #202b25; color: white; border-radius: 99px; box-shadow: 0 10px 35px #0004; }
        .prototype-switcher button { background: #39463c; color: white; border: 0; width: 40px; height: 40px; border-radius: 50%; font-size: 20px; cursor: pointer; }
        .prototype-switcher button:hover { background: #bd684c; }
        .prototype-switcher span { min-width: 155px; text-align: center; font-size: 12px; font-weight: 700; }
        .prototype-switcher i { display: inline-block; width: 4px; height: 4px; border-radius: 50%; background: #b6c4b5; margin: 0 7px 2px; }
        @media (max-width: 760px) {
          .prototype-page { padding: 36px 20px 110px; }
          .prototype-heading { align-items: start; flex-direction: column; }
          .prototype-intro { width: auto; }
          .prototype-stage { display: flex; flex-direction: column; gap: 20px; align-items: center; padding-top: 24px; }
          .prototype-info { width: min(100%, 390px); padding-top: 0; }
          .prototype-info h2 { margin: 8px 0; }
          .prototype-info p { margin-bottom: 0; }
          .prototype-note, .prototype-side { display: none; }
          .story-frame { max-width: 390px; }
        }
      `}</style>
    </main>
  );
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';

function loadCaption() {
  const source = readFileSync(new URL('./weekly-social-caption.ts', import.meta.url), 'utf8');
  const compiled = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const context = { exports: {} };
  vm.runInNewContext(compiled, context);
  return context.exports;
}

const { buildWeeklyEventsCaption, boldUnicode, INSTAGRAM_CAPTION_LIMIT } = loadCaption();

test('bold unicode matches the user caption format', () => {
  assert.equal(boldUnicode('Lunedì 29/01'), '𝗟𝘂𝗻𝗲𝗱ì 𝟮𝟵/𝟬𝟭');
  assert.equal(boldUnicode('Sabato 03/02'), '𝗦𝗮𝗯𝗮𝘁𝗼 𝟬𝟯/𝟬𝟮');
});

test('caption groups events by day with category emoji, time and no venue lines', () => {
  const caption = buildWeeklyEventsCaption([
    { title: 'HIMMAPAN', date: '2027-02-01', location: 'P. Fogazzaro', category: 'cultura' },
    { title: 'Iceland traverse 2023 - @simone_salvagnin_official', date: '2027-02-02', location: '#faberboxschio', category: 'altro' },
    { title: '@oltrelaura Laura Pausini Tributo', date: '2027-02-03', location: '@doppiomaltothiene', category: 'musica' },
    { title: 'Visita guidata alla @fondazionebisazza', date: '2027-02-07', location: 'M. Maggiore', category: 'cultura' },
  ]);
  assert.equal(caption, [
    '𝗟𝘂𝗻𝗲𝗱ì 𝟬𝟭/𝟬𝟮',
    '📚HIMMAPAN',
    '',
    '𝗠𝗮𝗿𝘁𝗲𝗱ì 𝟬𝟮/𝟬𝟮',
    '📢Iceland traverse 2023 - @simone_salvagnin_official',
    '',
    '𝗠𝗲𝗿𝗰𝗼𝗹𝗲𝗱ì 𝟬𝟯/𝟬𝟮',
    '🎤@oltrelaura Laura Pausini Tributo',
    '',
    '𝗗𝗼𝗺𝗲𝗻𝗶𝗰𝗮 𝟬𝟳/𝟬𝟮',
    '📚Visita guidata alla @fondazionebisazza',
  ].join('\n'));
  assert.ok(!caption.includes('🚩'));
});

test('caption stays within the Instagram limit and drops whole events', () => {
  const events = Array.from({ length: 80 }, (_, index) => ({
    title: `Evento numero ${index + 1} con un titolo abbastanza lungo da occupare spazio`,
    date: `2027-02-0${1 + (index % 7)}`,
    location: 'Teatro Civico, Schio',
    category: 'musica',
  })).sort((a, b) => a.date.localeCompare(b.date));
  const caption = buildWeeklyEventsCaption(events);
  assert.ok([...caption].length <= INSTAGRAM_CAPTION_LIMIT, [...caption].length);
  assert.ok(caption.endsWith('… e altri eventi sul sito'));
  assert.ok(!caption.includes('Evento numero 80'));
});

test('empty week still produces a caption', () => {
  assert.match(buildWeeklyEventsCaption([]), /Nessun evento/);
});

test('36 events fit one caption without venue lines', () => {
  const events = Array.from({ length: 36 }, (_, index) => ({
    title: `Evento della settimana numero ${index + 1} a Schio`,
    date: `2026-12-${17 + Math.floor(index / 6)}`,
    time: '21:00',
    location: 'Luogo molto lungo che non deve comparire in caption, Schio',
    category: 'musica',
  }));
  const caption = buildWeeklyEventsCaption(events);
  assert.ok([...caption].length <= INSTAGRAM_CAPTION_LIMIT, [...caption].length);
  assert.ok(caption.includes('numero 36'));
  assert.ok(!caption.includes('Luogo molto lungo'));
});

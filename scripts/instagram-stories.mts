import { createHash, randomInt, randomUUID } from 'node:crypto';
import { mkdir, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import sharp from 'sharp';

const HOME = 'https://www.instagram.com/';
const DATA = fileURLToPath(new URL('../.instagram-stories/', import.meta.url));
const PAUSE = /^(pause|pausa|metti in pausa)$/i;
const PLAY = /^(play|riproduci|riprendi)$/i;
const interrupted = new AbortController();

export type Story = { url: string; username: string; id: string };
export type Capture = Story & {
  capturedAt: string;
  imageHash: string;
  file: string;
};
export type Index = { version: 1; captures: Capture[] };
export type StoryDriver = {
  current: () => Promise<Story | null>;
  capture: (story: Story) => Promise<Buffer>;
  next: (story: Story) => Promise<void>;
};

export function parseOptions(args: string[]) {
  let max = 30;
  let login = false;
  let help = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--login') login = true;
    else if (args[i] === '--help') help = true;
    else if (args[i] === '--max') {
      const value = args[++i];
      if (!value || !/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 50) {
        throw new Error('--max richiede un intero da 1 a 50.');
      }
      max = Number(value);
    } else throw new Error(`Opzione sconosciuta: ${args[i]}`);
  }
  return { max, login, help };
}

export function storyFromUrl(value: string): Story | null {
  const url = new URL(value);
  if (url.origin !== 'https://www.instagram.com') throw new Error('Navigazione fuori da Instagram: cattura interrotta.');
  const match = /^\/stories\/([A-Za-z0-9._]{1,30})\/(\d+)\/?$/.exec(url.pathname);
  return match ? { url: `${HOME}stories/${match[1]}/${match[2]}/`, username: match[1], id: match[2] } : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseIndex(value: unknown): Index {
  if (!isRecord(value) || value.version !== 1 || !Array.isArray(value.captures)) {
    throw new Error('Indice locale non valido; non verra sovrascritto.');
  }
  const ids = new Set<string>();
  const captures = value.captures.map((entry): Capture => {
    if (!isRecord(entry) || typeof entry.url !== 'string') throw new Error('Voce indice non valida.');
    const story = storyFromUrl(entry.url);
    if (!story || story.url !== entry.url || story.id !== entry.id || story.username !== entry.username ||
      typeof entry.capturedAt !== 'string' || !Number.isFinite(Date.parse(entry.capturedAt)) ||
      typeof entry.imageHash !== 'string' || !/^[a-f0-9]{64}$/.test(entry.imageHash) ||
      entry.file !== `images/${entry.imageHash}.png` || ids.has(story.id)) {
      throw new Error('Voce indice non valida; controllare index.json prima di riprovare.');
    }
    ids.add(story.id);
    return { ...story, capturedAt: entry.capturedAt, imageHash: entry.imageHash, file: entry.file };
  });
  return { version: 1, captures };
}

export async function imageHash(image: Buffer): Promise<string> {
  const { data, info } = await sharp(image).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return createHash('sha256').update(`${info.width}:${info.height}:${info.channels}:`).update(data).digest('hex');
}

async function saveIndex(directory: string, index: Index) {
  const temporary = path.join(directory, `index-${randomUUID()}.tmp`);
  try {
    await writeFile(temporary, `${JSON.stringify(index, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
    await rename(temporary, path.join(directory, 'index.json'));
  } finally {
    await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

export async function loadIndex(directory: string): Promise<Index> {
  let content: string;
  try {
    content = await readFile(path.join(directory, 'index.json'), 'utf8');
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return { version: 1, captures: [] };
    throw error;
  }
  const index = parseIndex(JSON.parse(content));
  for (const entry of index.captures) {
    if (!(await stat(path.join(directory, entry.file))).isFile()) throw new Error('Screenshot indicizzato mancante.');
  }
  return index;
}

export async function captureStories(options: {
  directory: string;
  max: number;
  driver: StoryDriver;
  wait?: () => Promise<void>;
  log?: (message: string) => void;
}) {
  const { directory, max, driver } = options;
  if (!Number.isInteger(max) || max < 1 || max > 50) throw new Error('Limite storie non valido (1-50).');
  await mkdir(path.join(directory, 'images'), { recursive: true, mode: 0o700 });
  const index = await loadIndex(directory);
  const seen = new Set(index.captures.map(entry => entry.id));
  const visited = new Set<string>();
  let saved = 0;
  let duplicates = 0;
  let reason: 'end' | 'limit' | 'cycle' = 'end';
  // Persist an empty index too: a first run with no stories still has a valid output.
  await saveIndex(directory, index);
  while (visited.size < max) {
    const story = await driver.current();
    if (!story) break;
    if (visited.has(story.id)) { reason = 'cycle'; break; }
    visited.add(story.id);
    if (seen.has(story.id)) {
      duplicates++;
    } else {
      const image = await driver.capture(story);
      if ((await driver.current())?.id !== story.id) throw new Error('La storia e cambiata durante la cattura. Riprovare.');
      const hash = await imageHash(image);
      const duplicate = index.captures.some(entry => entry.imageHash === hash);
      const file = `images/${hash}.png`;
      if (!duplicate) await writeFile(path.join(directory, file), image, { mode: 0o600 });
      index.captures.push({ ...story, capturedAt: new Date().toISOString(), imageHash: hash, file });
      await saveIndex(directory, index);
      seen.add(story.id);
      if (duplicate) duplicates++;
      else saved++;
      options.log?.(`${visited.size}/${max}: ${duplicate ? 'immagine duplicata' : 'screenshot salvato'}`);
    }
    if (visited.size >= max) { reason = 'limit'; break; }
    await (options.wait ?? (() => new Promise(resolve => setTimeout(resolve, randomInt(3500, 7001)))))();
    await driver.next(story);
  }
  return { visited: visited.size, saved, duplicates, reason };
}

async function assertSession(page: Page) {
  const url = new URL(page.url());
  if (url.origin !== 'https://www.instagram.com') throw new Error('Instagram ha aperto una pagina esterna. Interruzione.');
  if (/\/(accounts\/(login|suspended|disabled)|challenge|checkpoint|two_factor|consent)(\/|$)/.test(url.pathname) ||
    await page.locator('input[type="password"]').isVisible() ||
    await page.getByText(/^(confirm it.s you|conferma che sei tu|suspicious login attempt|riprova pi[u\u00f9] tardi|try again later|attendi qualche minuto prima di riprovare|please wait a few minutes before you try again)[.!]?$/i).first().isVisible()) {
    throw new Error('Login, verifica o limitazione Instagram richiesta. Eseguire --login e intervenire manualmente.');
  }
}

export async function storyMediaBox(page: Page) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('Viewport del browser non disponibile.');
  const candidates = await page.locator('video, img').evaluateAll(elements => elements.flatMap((element, index) => {
    const box = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const loaded = element instanceof HTMLVideoElement
      ? element.readyState >= 2 && element.videoWidth > 0
      : element instanceof HTMLImageElement && element.complete && element.naturalWidth > 0;
    if (!loaded || style.visibility !== 'visible' || style.display === 'none' || Number(style.opacity) === 0 ||
      box.width < 200 || box.height < 350 || box.width / box.height < 0.4 || box.width / box.height > 0.85 ||
      box.x < 0 || box.y < 0 || box.right > innerWidth || box.bottom > innerHeight) return [];
    // Adjacent users' previews must never be chosen instead of the active central story.
    const center = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
    if (!center || !(center === element || element.parentElement?.contains(center))) return [];
    return [{ index, x: box.x, y: box.y, width: box.width, height: box.height }];
  }));
  candidates.sort((a, b) => Math.abs(a.x + a.width / 2 - viewport.width / 2) - Math.abs(b.x + b.width / 2 - viewport.width / 2));
  const best = candidates[0];
  if (!best || Math.abs(best.x + best.width / 2 - viewport.width / 2) > 100 ||
    (candidates[1] && Math.abs(candidates[1].x + candidates[1].width / 2 - viewport.width / 2) < 100)) {
    throw new Error('Area della storia assente o ambigua: nessuno screenshot della pagina completa verra salvato.');
  }
  return best;
}

export function browserDriver(page: Page): StoryDriver {
  const current = async () => {
    await assertSession(page);
    const story = storyFromUrl(page.url());
    if (!story && !['/', '/stories/'].includes(new URL(page.url()).pathname)) {
      throw new Error('Impossibile identificare la storia tramite URL.');
    }
    return story;
  };
  return {
    current,
    capture: async story => {
      if ((await current())?.id !== story.id) throw new Error('La storia e cambiata prima della pausa.');
      const pause = page.getByRole('button', { name: PAUSE });
      const play = page.getByRole('button', { name: PLAY });
      await page.getByRole('button', { name: /^(pause|pausa|metti in pausa|play|riproduci|riprendi)$/i })
        .waitFor({ state: 'visible', timeout: 10_000 })
        .catch(() => { throw new Error('Controllo pausa non riconosciuto: nessuno screenshot acquisito.'); });
      if (await pause.count() === 1 && await pause.isVisible()) {
        await pause.click({ timeout: 3000 });
        await play.waitFor({ state: 'visible', timeout: 3000 });
      } else if (!(await play.count() === 1 && await play.isVisible())) {
        throw new Error('Pausa non verificabile: cattura interrotta.');
      }
      // Keep the story paused during the inter-story delay too.
      await page.waitForTimeout(2500);
      const box = await storyMediaBox(page);
      if ((await current())?.id !== story.id) throw new Error('La storia e avanzata durante il caricamento.');
      const image = await page.screenshot({
        type: 'png', clip: { x: box.x, y: box.y, width: box.width, height: box.height },
        animations: 'disabled', timeout: 10_000,
      });
      if ((await current())?.id !== story.id) throw new Error('La storia e avanzata durante lo screenshot.');
      return image;
    },
    next: async story => {
      const before = await current();
      if (before?.id === story.id) await page.keyboard.press('ArrowRight');
      await page.waitForFunction(previousId => {
        const match = /^\/stories\/[^/]+\/(\d+)\/?$/.exec(location.pathname);
        return match ? match[1] !== previousId : !location.pathname.startsWith('/stories/');
      }, story.id, { timeout: 10_000 })
        .catch(() => { throw new Error('Instagram non avanza alla storia successiva; scansione interrotta.'); });
      // A new user's reel may first expose /stories/username/ before resolving its media ID.
      await page.waitForFunction(() => location.pathname === '/' ||
        /^\/stories\/[^/]+\/\d+\/?$/.test(location.pathname) ||
        /\/(challenge|checkpoint|accounts)\//.test(location.pathname), undefined, { timeout: 10_000 });
    },
  };
}

async function prompt(message: string) {
  if (!process.stdin.isTTY) throw new Error('Serve un terminale interattivo per il login e la selezione delle storie.');
  const input = createInterface({ input: process.stdin, output: process.stdout });
  input.once('SIGINT', () => process.emit('SIGINT'));
  try { await input.question(`${message}\nPremi Invio quando hai terminato (Ctrl+C per annullare). `, { signal: interrupted.signal }); }
  finally { input.close(); }
}

async function openFirstStory(page: Page) {
  await assertSession(page);
  const links = page.locator('a[href^="/stories/"]:not([href*="/highlights/"])');
  for (let i = 0; i < await links.count(); i++) {
    const link = links.nth(i);
    if (await link.isVisible()) {
      await link.click({ timeout: 5000 });
      await page.waitForURL(/\/stories\/[^/]+\/\d+\/?/, { timeout: 15_000 });
      return;
    }
  }
  await prompt('Nessun collegamento stabile alle storie trovato. Apri manualmente la prima storia nel browser.');
  await assertSession(page);
  if (!storyFromUrl(page.url())) throw new Error('Nessuna storia selezionata: scansione non avviata.');
}

async function main() {
  const options = parseOptions(process.argv.slice(2));
  if (options.help) {
    console.log('Uso: npm run instagram:stories -- [--login] [--max 1-50]\nBrowser visibile, dati solo locali in .instagram-stories/. Nessuna AI o pubblicazione.');
    return;
  }
  if (!process.stdin.isTTY) throw new Error('Avvia lo script da un terminale interattivo.');
  await mkdir(DATA, { recursive: true, mode: 0o700 });
  let lock;
  try { lock = await open(path.join(DATA, 'run.lock'), 'wx', 0o600); }
  catch (error) {
    if (isRecord(error) && error.code === 'EEXIST') throw new Error('Altra esecuzione attiva o lock residuo: vedere README. Non avviare due browser sullo stesso profilo.');
    throw error;
  }
  try {
    await lock.writeFile(`${process.pid}\n`);
    const context = await chromium.launchPersistentContext(path.join(DATA, 'profile'), {
      headless: false, viewport: { width: 1280, height: 900 }, locale: 'it-IT',
      acceptDownloads: false,
    });
    const stop = () => {
      process.exitCode = 130;
      interrupted.abort();
      void context.close().catch(() => console.error('Chiusura del browser interrotta; verificare il processo prima di riavviare.'));
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    try {
      const page = context.pages()[0] ?? await context.newPage();
      page.setDefaultTimeout(10_000);
      await page.goto(HOME, { waitUntil: 'domcontentloaded', timeout: 30_000 });
      await prompt(options.login
        ? 'Completa manualmente login, cookie ed eventuale 2FA. Resta sulla home Instagram.'
        : 'Verifica la sessione e chiudi eventuali finestre cookie/notifiche. Resta sulla home Instagram.');
      await assertSession(page);
      if (new URL(page.url()).pathname !== '/') throw new Error('Torna alla home Instagram prima di confermare.');
      if (options.login) {
        if (!(await page.context().cookies(HOME)).some(cookie => cookie.name === 'sessionid' && cookie.value)) {
          throw new Error('Sessione di login non trovata: ripetere --login.');
        }
        console.log('Sessione salvata nel profilo locale dedicato.');
        return;
      }
      await openFirstStory(page);
      const result = await captureStories({
        directory: DATA, max: options.max, driver: browserDriver(page), log: console.log,
      });
      console.log(`Fine (${result.reason}): ${result.visited} visitate, ${result.saved} immagini nuove, ${result.duplicates} duplicate. Indice: .instagram-stories/index.json`);
    } finally {
      process.off('SIGINT', stop);
      process.off('SIGTERM', stop);
      await context.close();
    }
  } finally {
    await lock.close();
    await unlink(path.join(DATA, 'run.lock'));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Errore inatteso nella scansione locale.');
    process.exitCode ||= 1;
  });
}

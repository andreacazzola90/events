import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';
import sharp from 'sharp';
import {
  browserDriver, captureStories, imageHash, loadIndex, parseOptions, storyFromUrl, storyMediaBox,
} from './instagram-stories.mts';

const story = id => ({ id, username: 'test.events', url: `https://www.instagram.com/stories/test.events/${id}/` });
const image = () => sharp({ create: { width: 360, height: 640, channels: 3, background: '#216934' } }).png().toBuffer();

async function temporary(t) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'instagram-stories-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

function fakeDriver(stories, bytes) {
  let position = 0;
  let captures = 0;
  let advances = 0;
  return {
    current: async () => stories[position] ?? null,
    capture: async () => { captures++; return bytes; },
    next: async () => { advances++; position++; },
    counts: () => ({ captures, advances }),
  };
}

test('CLI validates limits and story URLs exclude queries and external hosts', () => {
  assert.equal(parseOptions([]).max, 30);
  assert.equal(parseOptions(['--login', '--max', '50']).login, true);
  for (const value of ['0', '51', '1.5', '-1', 'NaN']) assert.throws(() => parseOptions(['--max', value]));
  assert.throws(() => parseOptions(['--max']));
  assert.throws(() => parseOptions(['--headless']));
  assert.deepEqual(storyFromUrl(`${story('123').url}?secret=not-saved`), story('123'));
  assert.equal(storyFromUrl('https://www.instagram.com/stories/test.events/'), null);
  assert.throws(() => storyFromUrl('https://example.com/stories/test/123/'));
});

test('capture persists only the limit, shares identical images and skips known IDs on subsequent runs', async t => {
  const directory = await temporary(t);
  const bytes = await image();
  const driver = fakeDriver([story('1'), story('2'), story('3')], bytes);
  const result = await captureStories({ directory, max: 2, driver, wait: async () => {} });
  assert.deepEqual(result, { visited: 2, saved: 1, duplicates: 1, reason: 'limit' });
  assert.deepEqual(driver.counts(), { captures: 2, advances: 1 });
  const index = await loadIndex(directory);
  assert.equal(index.captures.length, 2);
  assert.equal(index.captures[0].file, index.captures[1].file);
  assert.equal((await readdir(path.join(directory, 'images'))).length, 1);
  assert.deepEqual(await readFile(path.join(directory, index.captures[0].file)), bytes);
  const again = fakeDriver([story('1'), story('2')], bytes);
  assert.deepEqual(await captureStories({ directory, max: 5, driver: again, wait: async () => {} }),
    { visited: 2, saved: 0, duplicates: 2, reason: 'end' });
  assert.equal(again.counts().captures, 0);
});

test('pixel hash ignores PNG encoding but distinguishes changed images', async () => {
  const bytes = await image();
  const compressed = await sharp(bytes).png({ compressionLevel: 0 }).toBuffer();
  assert.equal(await imageHash(bytes), await imageHash(compressed));
  const different = await sharp(bytes).negate().png().toBuffer();
  assert.notEqual(await imageHash(bytes), await imageHash(different));
});

test('a changing story aborts without mislabelling a screenshot and retains earlier progress', async t => {
  const directory = await temporary(t);
  const bytes = await image();
  let active = story('1');
  const driver = {
    current: async () => active,
    capture: async current => {
      if (current.id === '2') active = story('3');
      return bytes;
    },
    next: async () => { active = story('2'); },
  };
  await assert.rejects(captureStories({ directory, max: 3, driver, wait: async () => {} }), /cambiata/);
  assert.deepEqual((await loadIndex(directory)).captures.map(entry => entry.id), ['1']);
});

test('corrupt indexes and missing images fail explicitly instead of resetting deduplication', async t => {
  const directory = await temporary(t);
  await writeFile(path.join(directory, 'index.json'), '{"version": 2}');
  await assert.rejects(loadIndex(directory), /non valido/);
  assert.equal(await readFile(path.join(directory, 'index.json'), 'utf8'), '{"version": 2}');
  const hash = 'a'.repeat(64);
  const entry = { ...story('1'), capturedAt: new Date().toISOString(), imageHash: hash, file: `images/${hash}.png` };
  await writeFile(path.join(directory, 'index.json'), JSON.stringify({ version: 1, captures: [entry] }));
  await assert.rejects(loadIndex(directory), /ENOENT/);
  entry.file = '../outside.png';
  await writeFile(path.join(directory, 'index.json'), JSON.stringify({ version: 1, captures: [entry] }));
  await assert.rejects(loadIndex(directory), /non valida/);
});

test('an empty feed writes an empty index; repeated navigation stops instead of looping', async t => {
  const directory = await temporary(t);
  await captureStories({ directory, max: 5, driver: fakeDriver([], await image()), wait: async () => {} });
  assert.deepEqual(await loadIndex(directory), { version: 1, captures: [] });
  const driver = fakeDriver([story('1'), story('1')], await image());
  const result = await captureStories({ directory, max: 5, driver, wait: async () => {} });
  assert.equal(result.reason, 'cycle');
  assert.equal(driver.counts().captures, 1);
});

test('browser fixture: pause, crop, keyboard navigation, end of feed and challenge handling', async t => {
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const bytes = await image();
  const html = `<body style="margin:0;background:#ccc">
    <img alt="adjacent" src="data:image/png;base64,${bytes.toString('base64')}" style="position:absolute;left:0;top:100px;width:200px;height:400px">
    <div style="position:absolute;left:460px;top:100px;width:360px;height:640px">
      <img alt="story" src="data:image/png;base64,${bytes.toString('base64')}" style="width:360px;height:640px">
      <button aria-label="Pause" style="position:absolute;top:5px;left:5px" onclick="this.setAttribute('aria-label','Play')">II</button>
    </div>
    <script>
      window.addEventListener('keydown', e => {
        if (e.key === 'ArrowRight') history.pushState({}, '', location.pathname.includes('/1/') ? '/stories/test.events/2/' : '/');
      });
    </script>`;
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto(story('1').url);
  const driver = browserDriver(page);
  const screenshot = await driver.capture(story('1'));
  const metadata = await sharp(screenshot).metadata();
  assert.equal(metadata.width, 360);
  assert.equal(metadata.height, 640);
  assert.equal(await page.getByRole('button', { name: 'Play', exact: true }).count(), 1);
  // Query changes must not be mistaken for movement to a new story.
  await page.evaluate(() => history.replaceState({}, '', `${location.pathname}?tracking=value`));
  await driver.next(story('1'));
  assert.equal((await driver.current()).id, '2');
  await driver.next(story('2'));
  assert.equal(await driver.current(), null);
  await page.goto('https://www.instagram.com/challenge/');
  await assert.rejects(driver.current(), /verifica/);
  await page.goto(story('1').url);
  await page.evaluate(() => {
    const warning = document.createElement('p');
    warning.textContent = 'Riprova pi\u00f9 tardi';
    document.body.append(warning);
  });
  await assert.rejects(driver.current(), /limitazione/);
  await page.goto(story('1').url);
  await page.locator('img').evaluateAll(elements => elements.forEach(element => element.remove()));
  await assert.rejects(storyMediaBox(page), /assente o ambigua/);
  await page.getByRole('button').evaluate(element => element.remove());
  await assert.rejects(driver.capture(story('1')), /pausa non riconosciuto/);
});

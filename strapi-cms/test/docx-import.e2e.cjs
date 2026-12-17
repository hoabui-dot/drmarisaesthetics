// Local only. Install Chromium with npx playwright install chromium.
// DOCX_ADMIN_EMAIL and DOCX_ADMIN_PASSWORD must refer to a local test account.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const path = require('node:path');
const fs = require('node:fs');

const fixture = process.env.DOCX_FIXTURE_PATH || path.resolve(__dirname, '../../1. liposuction gone wrong.docx');

test(
  'Import, save, reload, append, replace and publish Blog on localhost',
  { timeout: 360000, skip: fs.existsSync(fixture) ? false : 'Set DOCX_FIXTURE_PATH to a local DOCX fixture' },
  async (t) => {
    const { DOCX_ADMIN_EMAIL: email, DOCX_ADMIN_PASSWORD: password } = process.env;
    assert.ok(email && password, 'Set DOCX_ADMIN_EMAIL and DOCX_ADMIN_PASSWORD');
    const origin = 'http://localhost:22345';
    const route = '/content-manager/collection-types/api::blog.blog';
    const slug = 'docx-e2e-' + Date.now();
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    const media = new Set();
    const mediaFolders = new Map();
    const importFolders = new Map();
    let documentId;
    let auth;
    page.on('response', async (res) => {
      const req = res.request();
      const url = new URL(res.url());
      if (url.origin !== origin || !res.ok()) return;
      if (url.pathname.startsWith(route) && req.headers().authorization) auth = req.headers().authorization;
      if (req.method() === 'POST' && url.pathname === '/upload') {
        for (const file of await res.json()) {
          media.add(file.id);
          const folderId = typeof file.folder === 'object' ? file.folder?.id : file.folder;
          if (folderId != null) mediaFolders.set(file.id, folderId);
        }
      }
      if (req.method() === 'POST' && url.pathname === '/docx-importer/prepare-image-folder') {
        const { data } = await res.json();
        if (data?.folderId != null) importFolders.set(data.folderId, data.folderName);
      }
      if (req.method() === 'POST' && url.pathname === route) {
        const { data } = await res.json();
        if (data?.slug === slug) documentId = data.documentId;
      }
    });
    t.after(async () => {
      try {
        const remove = async (target) => {
          const response = await page.request.delete(origin + target, { headers: { Authorization: auth } });
          assert.ok(response.ok(), 'Cleanup failed for ' + target);
        };
        if (documentId) await remove(route + '/' + documentId);
        for (const id of media) await remove('/upload/files/' + id);
        if (importFolders.size) {
          const response = await page.request.post(origin + '/upload/actions/bulk-delete', {
            headers: { Authorization: auth },
            data: { folderIds: [...importFolders.keys()], fileIds: [] },
          });
          assert.ok(response.ok(), 'Cleanup failed for DOCX import folders');
        }
      } finally {
        await browser.close();
      }
    });
    const button = (name) => page.getByRole('button', { name, exact: true });
    const editor = page.locator('[data-slate-editor]');
    const previewFixture = async () => {
      await button('Import DOCX').click();
      await page.locator('input[type=file]').last().setInputFiles(fixture);
      await button('Preview').click();
      await button('Apply').waitFor();
    };
    await page.goto(origin + '/admin' + route);
    await page.fill('input[type=email]', email);
    await page.fill('input[type=password]', password);
    await button('Login').click();
    await previewFixture();
    assert.equal(media.size, 0);
    await button('Apply').click();
    await editor.locator('img').nth(12).waitFor({ state: 'attached', timeout: 90000 });
    assert.equal(media.size, 13);
    assert.equal(importFolders.size, 1);
    const firstFolderId = [...importFolders.keys()][0];
    const docxBaseName = path.basename(fixture, path.extname(fixture));
    assert.ok(importFolders.get(firstFolderId).startsWith(docxBaseName));
    assert.ok([...media].every((id) => mediaFolders.get(id) === firstFolderId), 'Every imported image must be in this DOCX folder');
    await page.fill('input[name=title]', slug);
    await page.fill('input[name=slug]', slug);
    await button('Save').click();
    await page.waitForURL(
      (u) => u.pathname.startsWith('/admin' + route + '/') && !u.pathname.endsWith('/create'),
    );
    documentId = page.url().split('?')[0].split('/').pop();
    await page.waitForLoadState('networkidle');
    await button('Import DOCX').waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await editor.locator('img').nth(12).waitFor({ state: 'attached' });
    assert.equal(await page.locator('textarea').count(), 0, 'DOCX dialog should not offer pasted content');

    await previewFixture();
    await button('Apply').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-slate-editor] img').length === 26);
    assert.equal(media.size, 26);
    assert.equal(importFolders.size, 2);
    assert.notEqual([...importFolders.keys()][1], firstFolderId, 'Repeated DOCX imports must receive distinct folders');
    assert.ok([...importFolders.values()][1].startsWith(`${docxBaseName}-`), 'A duplicate folder name must receive a timestamp suffix');

    await previewFixture();
    await page.locator('.docx-importer__mode input[type="radio"]').nth(1).check();
    await button('Confirm replacement').click();
    await page.waitForFunction(() => document.querySelectorAll('[data-slate-editor] img').length === 13);
    assert.equal(await editor.locator('img').count(), 13);
    await page.waitForLoadState('networkidle');
    await button('Import DOCX').waitFor();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await editor.locator('img').nth(12).waitFor({ state: 'attached' });
    const published = page.waitForResponse(
      (r) => r.url().includes('/actions/publish') && r.request().method() === 'POST',
    );
    await button('Publish').click();
    assert.ok((await published).ok());
    const front = await browser.newPage();
    await front.goto('http://localhost:2234/news/' + slug, { waitUntil: 'domcontentloaded', timeout: 60000 });
    const article = front.locator('.service-detail-blocks');
    await article.waitFor();
    for (const [selector, count] of Object.entries({ h1: 1, h2: 11, h3: 52, img: 13, li: 78, a: 14 })) {
      assert.equal(await article.locator(selector).count(), count);
    }
    await article.locator('img').evaluateAll((nodes) => Promise.all(nodes.map((n) => n.decode())));
    for (const width of [390, 1280]) {
      await front.setViewportSize({ width, height: 844 });
      assert.equal(
        await article
          .locator('p')
          .evaluateAll((ps) => ps.filter((p) => getComputedStyle(p).textAlign === 'center').length),
        13,
      );
      assert.equal(await front.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    }
  },
);

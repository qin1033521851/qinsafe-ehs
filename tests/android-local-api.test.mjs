import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const assetRoot = resolve(projectRoot, 'android', 'app', 'src', 'main', 'assets');
const catalogPath = resolve(assetRoot, 'data', 'catalog.json');

globalThis.location = new URL('https://appassets.androidplatform.net/index.html');
globalThis.fetch = async (resource) => {
  assert.equal(String(resource), './data/catalog.json');
  const catalog = JSON.parse(await readFile(catalogPath, 'utf8'));
  return { ok: true, json: async () => catalog };
};

const moduleUrl = pathToFileURL(resolve(assetRoot, 'local-api.mjs')).href;
const { handleLocalApi } = await import(`${moduleUrl}?test=${Date.now()}`);

test('APK 本地接口可读取完整离线知识库', async () => {
  const stats = await handleLocalApi('/api/stats');
  assert.equal(stats.documents, 43);
  assert.ok(stats.statuses['现行有效'] > 0);
});

test('APK 本地检索支持烟花等自然关键词', async () => {
  const result = await handleLocalApi('/api/documents?query=%E7%83%9F%E8%8A%B1&limit=20');
  assert.ok(result.items.some((document) => document.id === 'reg-fireworks-2016'));
  assert.ok(result.items.some((document) => document.id === 'rule-fireworks-production-2018'));
});

test('APK 本地工具接口支持企业适用性判断', async () => {
  const result = await handleLocalApi('/api/tools/check_applicability', {
    method: 'POST',
    body: JSON.stringify({
      industries: ['工贸'],
      hazards: ['有限空间'],
      facilities: ['有限空间'],
      topics: ['有限空间'],
      region: '安徽'
    })
  });
  assert.ok(result.items.some((item) => item.document.id === 'rule-confined-space-2023'));
});

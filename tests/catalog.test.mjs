import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assessApplicability,
  findReplacementChain,
  getDocumentStatus,
  loadCatalog,
  searchDocuments
} from '../src/lib/catalog.mjs';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const catalog = await loadCatalog(resolve(projectRoot, 'data', 'catalog.json'));

test('标准号检索优先返回精确匹配', () => {
  const result = searchDocuments(catalog, { query: 'GBZ 188-2025' });
  assert.equal(result.items[0].id, 'gbz-188-2025');
  assert.ok(result.items[0].relevanceScore >= 100);
});

test('状态筛选可以排除废止版本', () => {
  const result = searchDocuments(catalog, { query: '职业健康监护', status: '现行有效' });
  assert.ok(result.items.length >= 1);
  assert.ok(result.items.every((document) => document.status === '现行有效'));
  assert.ok(result.items.every((document) => document.id !== 'gbz-188-2014'));
});

test('危险化学品企业画像返回高相关文件和透明理由', () => {
  const result = assessApplicability(catalog, {
    industries: ['制造业'],
    hazards: ['危险化学品'],
    topics: ['安全生产'],
    facilities: ['危化品仓库'],
    region: '安徽'
  });
  const match = result.items.find((item) => item.document.id === 'reg-dangerous-chemicals-2011');
  assert.ok(match);
  assert.ok(match.score >= 50);
  assert.ok(match.reasons.some((reason) => reason.includes('危险化学品')));
});

test('状态查询返回实施日期和核验信息', () => {
  const matches = getDocumentStatus(catalog, 'AQ 9010.3-2026');
  assert.equal(matches[0].status, '即将实施');
  assert.equal(matches[0].effectiveDate, '2027-01-01');
  assert.equal(matches[0].verificationLevel, 'high');
});

test('替代关系可以从历史版本追踪到新版本', () => {
  const chain = findReplacementChain(catalog, 'GBZ 188-2014');
  assert.ok(chain.nodes.some((node) => node.id === 'gbz-188-2014'));
  assert.ok(chain.nodes.some((node) => node.id === 'gbz-188-2025'));
  assert.ok(chain.edges.some((edge) => edge.from === 'gbz-188-2014' && edge.to === 'gbz-188-2025'));
});


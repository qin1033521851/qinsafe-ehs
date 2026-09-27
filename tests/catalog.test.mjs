import test from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  assessApplicability,
  findReplacementChain,
  getDocumentStatus,
  getSuggestions,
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

test('输入烟花可以检索到烟花爆竹法规和规章', () => {
  const result = searchDocuments(catalog, { query: '烟花' });
  assert.ok(result.items.some((document) => document.id === 'reg-fireworks-2016'));
  assert.ok(result.items.some((document) => document.id === 'rule-fireworks-production-2018'));
  assert.ok(result.appliedFilters.matchedTopics.some((topic) => topic.keyword === '烟花'));
});

test('环境俗称可以联想到环境管理体系和环境法律', () => {
  const result = searchDocuments(catalog, { query: '环保' });
  assert.ok(result.items.some((document) => document.id === 'gbt-24001-2016'));
  assert.ok(result.items.some((document) => document.id === 'law-environment-protection-2014'));
  assert.ok(result.appliedFilters.expandedTerms.includes('环境管理体系'));
});

test('危化简称可以检索危险化学品仓储和重大危险源标准', () => {
  const result = searchDocuments(catalog, { query: '危化' });
  assert.ok(result.items.some((document) => document.id === 'gb-15603-2022'));
  assert.ok(result.items.some((document) => document.id === 'gb-18218-2018'));
});

test('检索建议同时返回主题和相关正式文件', () => {
  const result = getSuggestions(catalog, '有限空间', 8);
  assert.equal(result.topics[0].keyword, '有限空间');
  assert.ok(result.documents.some((document) => document.id === 'rule-confined-space-2023'));
});

test('每个首页主题词都至少能检索到一份正式文件', () => {
  const emptyTopics = catalog.searchDictionary
    .filter((entry) => searchDocuments(catalog, { query: entry.keyword, limit: 1 }).pagination.total === 0)
    .map((entry) => entry.keyword);
  assert.deepEqual(emptyTopics, []);
});

test('有限空间企业画像能返回对应规章并说明匹配原因', () => {
  const result = assessApplicability(catalog, {
    industries: ['工贸'],
    hazards: ['有限空间'],
    facilities: ['有限空间'],
    topics: ['有限空间'],
    region: '安徽'
  });
  const match = result.items.find((item) => item.document.id === 'rule-confined-space-2023');
  assert.ok(match);
  assert.ok(match.reasons.some((reason) => reason.includes('有限空间')));
});

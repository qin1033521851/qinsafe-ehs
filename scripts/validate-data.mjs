import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadCatalog } from '../src/lib/catalog.mjs';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const catalog = await loadCatalog(resolve(projectRoot, 'data', 'catalog.json'));
const errors = [];
const warnings = [];
const allowedStatuses = new Set(['现行有效', '即将实施', '分阶段实施', '已废止', '待复核']);
const allowedPermissions = new Set(['official_public', 'metadata_only', 'private_licensed', 'needs_review']);
const required = [
  'id', 'title', 'number', 'type', 'status', 'authority', 'jurisdiction', 'effectiveDate',
  'sourceId', 'officialUrl', 'lastVerifiedAt', 'verificationLevel', 'contentPermission',
  'summary', 'applicability', 'keywords', 'clauses'
];

const dictionaryKeywords = new Set();
for (const entry of catalog.searchDictionary || []) {
  if (!entry.keyword || !entry.label || !entry.description) errors.push('检索词典存在缺少 keyword、label 或 description 的条目');
  if (dictionaryKeywords.has(entry.keyword)) errors.push(`检索词典关键词重复：${entry.keyword}`);
  dictionaryKeywords.add(entry.keyword);
  if (!Array.isArray(entry.aliases) || !Array.isArray(entry.expansions)) errors.push(`检索词典 ${entry.keyword} 的 aliases/expansions 必须为数组`);
}

if (dictionaryKeywords.size < 20) warnings.push('检索词典主题少于20组，难以覆盖安全生产常见场景');

const sourceIds = new Set();
for (const source of catalog.sources) {
  if (sourceIds.has(source.id)) errors.push(`重复来源 ID：${source.id}`);
  sourceIds.add(source.id);
  if (!source.url?.startsWith('https://')) errors.push(`来源 ${source.id} 不是 HTTPS URL`);
}

const documentIds = new Set();
for (const document of catalog.documents) {
  if (documentIds.has(document.id)) errors.push(`重复文档 ID：${document.id}`);
  documentIds.add(document.id);

  for (const field of required) {
    if (document[field] === undefined || document[field] === null || document[field] === '') {
      errors.push(`${document.id} 缺少字段：${field}`);
    }
  }

  if (!allowedStatuses.has(document.status)) errors.push(`${document.id} 状态非法：${document.status}`);
  if (!allowedPermissions.has(document.contentPermission)) errors.push(`${document.id} 内容权限非法：${document.contentPermission}`);
  if (!sourceIds.has(document.sourceId)) errors.push(`${document.id} 引用了不存在的来源：${document.sourceId}`);
  if (!document.officialUrl?.startsWith('https://')) errors.push(`${document.id} 官方链接不是 HTTPS`);
  if (document.verificationLevel === 'medium') warnings.push(`${document.id} 仍需提升为 high 核验等级`);
  if (document.status === '已废止' && !document.sunsetDate) warnings.push(`${document.id} 已废止但没有 sunsetDate`);
}

for (const document of catalog.documents) {
  for (const relatedId of [...(document.replaces || []), ...(document.replacedBy || [])]) {
    if (!documentIds.has(relatedId)) errors.push(`${document.id} 的替代关系指向不存在文档：${relatedId}`);
  }
}

if (errors.length) {
  console.error('数据校验失败：');
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`数据校验通过：${catalog.documents.length} 个文档，${catalog.sources.length} 个来源，${dictionaryKeywords.size} 组检索主题。`);
}

if (warnings.length) {
  console.warn('待复核提醒：');
  for (const warning of warnings) console.warn(`- ${warning}`);
}

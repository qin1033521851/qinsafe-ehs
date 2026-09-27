import {
  assessApplicability,
  findReplacementChain,
  getDocumentStatus,
  getSuggestions,
  getStats,
  hydrateCatalog,
  searchDocuments
} from './catalog-core.mjs';

let catalogPromise = null;

async function loadBundledCatalog() {
  if (!catalogPromise) {
    catalogPromise = fetch('./data/catalog.json')
      .then((response) => {
        if (!response.ok) throw new Error('无法读取 APK 内置法规数据。');
        return response.json();
      })
      .then(hydrateCatalog);
  }
  return catalogPromise;
}

function queryObject(searchParams) {
  const result = {};
  for (const [key, value] of searchParams.entries()) {
    if (result[key] === undefined) result[key] = value;
    else result[key] = [].concat(result[key], value);
  }
  return result;
}

function parseBody(options) {
  if (!options?.body) return {};
  return typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
}

export async function handleLocalApi(path, options = {}) {
  const catalog = await loadBundledCatalog();
  const url = new URL(path, location.origin);
  const method = String(options.method || 'GET').toUpperCase();

  if (method === 'GET' && url.pathname === '/api/health') {
    return {
      status: 'ok',
      service: 'ehs-regulation-assistant-android',
      datasetVersion: catalog.meta.datasetVersion,
      asOf: catalog.meta.asOf,
      timestamp: new Date().toISOString()
    };
  }
  if (method === 'GET' && url.pathname === '/api/meta') return catalog.meta;
  if (method === 'GET' && url.pathname === '/api/stats') return getStats(catalog);
  if (method === 'GET' && url.pathname === '/api/sources') return { items: catalog.sources };
  if (method === 'GET' && url.pathname === '/api/changes') return { items: catalog.changes };
  if (method === 'GET' && url.pathname === '/api/suggestions') {
    return getSuggestions(catalog, url.searchParams.get('query') || '', url.searchParams.get('limit') || '8');
  }
  if (method === 'GET' && url.pathname === '/api/documents') {
    return searchDocuments(catalog, queryObject(url.searchParams));
  }
  if (method === 'GET' && url.pathname.startsWith('/api/documents/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/documents/'.length));
    const document = catalog.documentById.get(id);
    if (!document) throw new Error('未找到该文档。');
    return { ...document, source: catalog.sourceById.get(document.sourceId) || null };
  }

  const input = parseBody(options);
  if (method === 'POST' && url.pathname === '/api/applicability') return assessApplicability(catalog, input);
  if (method === 'POST' && url.pathname === '/api/tools/search_documents') {
    return { tool: 'search_documents', asOf: catalog.meta.asOf, notice: catalog.meta.notice, ...searchDocuments(catalog, input) };
  }
  if (method === 'POST' && url.pathname === '/api/tools/get_document_status') {
    return { tool: 'get_document_status', query: input.query, asOf: catalog.meta.asOf, items: getDocumentStatus(catalog, input.query) };
  }
  if (method === 'POST' && url.pathname === '/api/tools/check_applicability') {
    return { tool: 'check_applicability', asOf: catalog.meta.asOf, ...assessApplicability(catalog, input) };
  }
  if (method === 'POST' && url.pathname === '/api/tools/find_replacement_chain') {
    return { tool: 'find_replacement_chain', query: input.query, asOf: catalog.meta.asOf, ...findReplacementChain(catalog, input.query) };
  }

  throw new Error(`APK 本地接口暂不支持：${method} ${url.pathname}`);
}

import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
import {
  assessApplicability,
  findReplacementChain,
  getDocumentStatus,
  getSuggestions,
  getStats,
  loadCatalog,
  searchDocuments
} from './lib/catalog.mjs';

const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
const publicRoot = join(projectRoot, 'public');
const catalogPath = join(projectRoot, 'data', 'catalog.json');
const catalog = await loadCatalog(catalogPath);
const port = Number.parseInt(process.env.EHS_PORT || '4173', 10);

const mimeTypes = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.webmanifest', 'application/manifest+json; charset=utf-8'],
  ['.png', 'image/png'],
  ['.svg', 'image/svg+xml'],
  ['.ico', 'image/x-icon']
]);

function sendJson(response, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  response.writeHead(statusCode, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(body),
    'cache-control': 'no-store',
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type',
    'access-control-allow-methods': 'GET,POST,OPTIONS'
  });
  response.end(body);
}

async function readJsonBody(request) {
  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > 1_000_000) throw new Error('请求体超过 1 MB 限制');
    chunks.push(chunk);
  }
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function queryObject(searchParams) {
  const result = {};
  for (const [key, value] of searchParams.entries()) {
    if (result[key] === undefined) result[key] = value;
    else result[key] = [].concat(result[key], value);
  }
  return result;
}

async function serveStatic(pathname, response) {
  const requested = pathname === '/' ? '/index.html' : pathname;
  const safeRelative = normalize(decodeURIComponent(requested)).replace(/^([/\\])+/, '');
  const filePath = resolve(publicRoot, safeRelative);
  if (!(filePath === publicRoot || filePath.startsWith(`${publicRoot}${sep}`))) return false;

  try {
    const info = await stat(filePath);
    if (!info.isFile()) return false;
    const body = await readFile(filePath);
    const extension = extname(filePath);
    const shouldRevalidate = extension === '.html' || extension === '.webmanifest' || requested === '/sw.js';
    response.writeHead(200, {
      'content-type': mimeTypes.get(extname(filePath)) || 'application/octet-stream',
      'content-length': body.length,
      'cache-control': shouldRevalidate ? 'no-cache' : 'public, max-age=300'
    });
    response.end(body);
    return true;
  } catch {
    return false;
  }
}

async function handleApi(request, response, url) {
  if (request.method === 'OPTIONS') {
    response.writeHead(204, {
      'access-control-allow-origin': '*',
      'access-control-allow-headers': 'content-type',
      'access-control-allow-methods': 'GET,POST,OPTIONS'
    });
    response.end();
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/health') {
    sendJson(response, 200, {
      status: 'ok',
      service: 'ehs-regulation-assistant',
      datasetVersion: catalog.meta.datasetVersion,
      asOf: catalog.meta.asOf,
      timestamp: new Date().toISOString()
    });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/meta') {
    sendJson(response, 200, catalog.meta);
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/stats') {
    sendJson(response, 200, getStats(catalog));
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/sources') {
    sendJson(response, 200, { items: catalog.sources });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/changes') {
    sendJson(response, 200, { items: catalog.changes });
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/suggestions') {
    sendJson(response, 200, getSuggestions(
      catalog,
      url.searchParams.get('query') || '',
      url.searchParams.get('limit') || '8'
    ));
    return true;
  }

  if (request.method === 'GET' && url.pathname === '/api/documents') {
    sendJson(response, 200, searchDocuments(catalog, queryObject(url.searchParams)));
    return true;
  }

  if (request.method === 'GET' && url.pathname.startsWith('/api/documents/')) {
    const id = decodeURIComponent(url.pathname.slice('/api/documents/'.length));
    const document = catalog.documentById.get(id);
    if (!document) {
      sendJson(response, 404, { error: 'document_not_found', message: '未找到该文档。' });
      return true;
    }
    sendJson(response, 200, { ...document, source: catalog.sourceById.get(document.sourceId) || null });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/applicability') {
    const profile = await readJsonBody(request);
    sendJson(response, 200, assessApplicability(catalog, profile));
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/tools/search_documents') {
    const input = await readJsonBody(request);
    const result = searchDocuments(catalog, input);
    sendJson(response, 200, {
      tool: 'search_documents',
      asOf: catalog.meta.asOf,
      notice: catalog.meta.notice,
      ...result
    });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/tools/get_document_status') {
    const input = await readJsonBody(request);
    if (!input.query) {
      sendJson(response, 400, { error: 'missing_query', message: 'query 为必填项。' });
      return true;
    }
    sendJson(response, 200, {
      tool: 'get_document_status',
      query: input.query,
      asOf: catalog.meta.asOf,
      items: getDocumentStatus(catalog, input.query)
    });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/tools/check_applicability') {
    const input = await readJsonBody(request);
    sendJson(response, 200, {
      tool: 'check_applicability',
      asOf: catalog.meta.asOf,
      ...assessApplicability(catalog, input)
    });
    return true;
  }

  if (request.method === 'POST' && url.pathname === '/api/tools/find_replacement_chain') {
    const input = await readJsonBody(request);
    if (!input.query) {
      sendJson(response, 400, { error: 'missing_query', message: 'query 为必填项。' });
      return true;
    }
    sendJson(response, 200, {
      tool: 'find_replacement_chain',
      query: input.query,
      asOf: catalog.meta.asOf,
      ...findReplacementChain(catalog, input.query)
    });
    return true;
  }

  return false;
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', `http://${request.headers.host || '127.0.0.1'}`);
    if (url.pathname.startsWith('/api/')) {
      const handled = await handleApi(request, response, url);
      if (!handled) sendJson(response, 404, { error: 'route_not_found', message: '接口不存在。' });
      return;
    }

    const served = await serveStatic(url.pathname, response);
    if (!served) {
      const fallback = await serveStatic('/index.html', response);
      if (!fallback) sendJson(response, 404, { error: 'not_found' });
    }
  } catch (error) {
    sendJson(response, 500, {
      error: 'internal_error',
      message: error instanceof Error ? error.message : '未知错误'
    });
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`EHS 法规标准智能助手已启动：http://127.0.0.1:${port}`);
  console.log(`数据版本：${catalog.meta.datasetVersion}，核验截至：${catalog.meta.asOf}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}

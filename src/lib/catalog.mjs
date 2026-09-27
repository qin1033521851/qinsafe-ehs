const STATUS_PRIORITY = new Map([
  ['现行有效', 5],
  ['分阶段实施', 4],
  ['即将实施', 3],
  ['待复核', 2],
  ['已废止', 1]
]);

export function normalizeText(value = '') {
  return String(value)
    .normalize('NFKC')
    .toLocaleLowerCase('zh-CN')
    .replace(/[—–－]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
}

function compactText(value = '') {
  return normalizeText(value).replace(/[^a-z0-9\u3400-\u9fff]/g, '');
}

function toArray(value) {
  if (Array.isArray(value)) return value.filter(Boolean);
  if (value === undefined || value === null || value === '') return [];
  return String(value)
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

export function hydrateCatalog(catalog) {
  const sourceById = new Map(catalog.sources.map((source) => [source.id, source]));
  const documentById = new Map(catalog.documents.map((document) => [document.id, document]));
  return { ...catalog, sourceById, documentById };
}

export async function loadCatalog(filePath) {
  const { readFile } = await import('node:fs/promises');
  const raw = await readFile(filePath, 'utf8');
  return hydrateCatalog(JSON.parse(raw));
}

function scoreTerm(document, term, factor = 1) {
  if (!term) return 0;
  const q = normalizeText(term);
  const compactQuery = compactText(term);
  const title = normalizeText(document.title);
  const number = normalizeText(document.number);
  const compactNumber = compactText(document.number);
  const keywords = normalizeText((document.keywords || []).join(' '));
  const topics = normalizeText((document.topics || []).join(' '));
  const clauseText = normalizeText(
    (document.clauses || [])
      .flatMap((clause) => [clause.reference, clause.heading, clause.summary])
      .join(' ')
  );
  const summary = normalizeText(document.summary);
  const applicabilityText = normalizeText([
    ...(document.applicability?.industries || []),
    ...(document.applicability?.hazards || []),
    ...(document.applicability?.facilities || []),
    ...(document.applicability?.subjects || [])
  ].join(' '));
  const haystack = [title, number, keywords, topics, clauseText, summary, applicabilityText].join(' ');

  let score = 0;
  if (compactQuery && compactNumber === compactQuery) score += 180;
  if (number === q) score += 160;
  if (compactQuery && compactNumber.includes(compactQuery)) score += 95;
  if (title === q) score += 130;
  if (title.includes(q)) score += 75;
  if (number.includes(q)) score += 85;
  if (keywords.includes(q)) score += 45;
  if (topics.includes(q)) score += 35;
  if (clauseText.includes(q)) score += 28;
  if (summary.includes(q)) score += 22;
  if (applicabilityText.includes(q)) score += 20;

  const tokens = q.split(/[\s,，、;；/]+/).filter((token) => token.length > 1);
  for (const token of tokens) {
    if (haystack.includes(token)) score += 8;
  }

  return Math.round(score * factor);
}

export function expandQuery(catalog, query) {
  const rawQuery = String(query || '').trim();
  if (!rawQuery) return { query: '', terms: [], matchedTopics: [] };

  const normalizedQuery = normalizeText(rawQuery);
  const compactQuery = compactText(rawQuery);
  const matchedTopics = [];
  const expandedTerms = [];

  for (const entry of catalog.searchDictionary || []) {
    const triggers = unique([entry.keyword, entry.label, ...(entry.aliases || []), ...(entry.expansions || [])]);
    const matched = triggers.some((trigger) => {
      const normalizedTrigger = normalizeText(trigger);
      const compactTrigger = compactText(trigger);
      if (!normalizedTrigger || !compactTrigger) return false;
      return normalizedQuery.includes(normalizedTrigger)
        || normalizedTrigger.includes(normalizedQuery)
        || compactQuery.includes(compactTrigger)
        || (compactQuery.length >= 2 && compactTrigger.includes(compactQuery));
    });

    if (!matched) continue;
    matchedTopics.push({
      keyword: entry.keyword,
      label: entry.label,
      description: entry.description
    });
    expandedTerms.push(entry.keyword, entry.label, ...(entry.aliases || []), ...(entry.expansions || []));
  }

  return {
    query: rawQuery,
    terms: unique([rawQuery, ...expandedTerms]).slice(0, 48),
    matchedTopics
  };
}

function queryScore(document, queryExpansion) {
  if (!queryExpansion.query) return { score: 0, matchedTerms: [] };
  const [primary, ...expanded] = queryExpansion.terms;
  let score = scoreTerm(document, primary, 1);
  const matchedTerms = score > 0 ? [primary] : [];

  for (const term of expanded) {
    const termScore = scoreTerm(document, term, 0.22);
    if (termScore > 0) {
      score += Math.min(34, termScore);
      if (matchedTerms.length < 8) matchedTerms.push(term);
    }
  }

  return { score, matchedTerms: unique(matchedTerms) };
}

function matchesAny(documentValues, requestedValues) {
  if (!requestedValues.length) return true;
  const normalized = new Set(toArray(documentValues).map(normalizeText));
  return requestedValues.some((value) => normalized.has(normalizeText(value)));
}

export function searchDocuments(catalog, filters = {}) {
  const query = String(filters.query || '').trim();
  const queryExpansion = expandQuery(catalog, query);
  const statuses = toArray(filters.statuses ?? filters.status);
  const types = toArray(filters.types ?? filters.type);
  const topics = toArray(filters.topics ?? filters.topic);
  const sourceIds = toArray(filters.sourceIds ?? filters.sourceId);
  const jurisdictions = toArray(filters.jurisdictions ?? filters.jurisdiction);
  const permissions = toArray(filters.permissions ?? filters.permission);
  const page = Math.max(1, Number.parseInt(filters.page || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit || '30', 10) || 30));

  const results = catalog.documents
    .map((document) => ({ document, ...queryScore(document, queryExpansion) }))
    .filter(({ document, score }) => {
      if (query && score <= 0) return false;
      if (!matchesAny([document.status], statuses)) return false;
      if (!matchesAny([document.type], types)) return false;
      if (!matchesAny(document.topics, topics)) return false;
      if (!matchesAny([document.sourceId], sourceIds)) return false;
      if (!matchesAny(document.jurisdiction, jurisdictions)) return false;
      if (!matchesAny([document.contentPermission], permissions)) return false;
      return true;
    })
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      const statusDelta = (STATUS_PRIORITY.get(b.document.status) || 0) - (STATUS_PRIORITY.get(a.document.status) || 0);
      if (statusDelta !== 0) return statusDelta;
      return String(b.document.effectiveDate || '').localeCompare(String(a.document.effectiveDate || ''));
    });

  const total = results.length;
  const start = (page - 1) * limit;
  const items = results.slice(start, start + limit).map(({ document, score, matchedTerms }) => ({
    ...document,
    relevanceScore: score,
    matchedTerms,
    source: catalog.sourceById.get(document.sourceId) || null
  }));

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit))
    },
    appliedFilters: {
      query,
      expandedTerms: queryExpansion.terms.slice(1),
      matchedTopics: queryExpansion.matchedTopics,
      statuses,
      types,
      topics,
      sourceIds,
      jurisdictions,
      permissions
    }
  };
}

export function getSuggestions(catalog, query = '', limit = 8) {
  const safeLimit = Math.min(20, Math.max(1, Number.parseInt(limit, 10) || 8));
  const normalizedQuery = normalizeText(query);
  const compactQuery = compactText(query);

  const topics = (catalog.searchDictionary || [])
    .map((entry) => {
      const keyword = normalizeText(entry.keyword);
      const label = normalizeText(entry.label);
      const aliases = (entry.aliases || []).map(normalizeText);
      const expansions = (entry.expansions || []).map(normalizeText);
      let score = entry.popular ? 10 : 0;

      if (normalizedQuery) {
        score = 0;
        if (keyword === normalizedQuery) score = 120;
        else if (aliases.includes(normalizedQuery)) score = 110;
        else if (label === normalizedQuery) score = 100;
        else if (keyword.includes(normalizedQuery) || normalizedQuery.includes(keyword)) score = 85;
        else if (label.includes(normalizedQuery) || normalizedQuery.includes(label)) score = 75;
        else if (aliases.some((value) => value.includes(normalizedQuery) || normalizedQuery.includes(value))) score = 65;
        else if (expansions.some((value) => value.includes(normalizedQuery) || normalizedQuery.includes(value))) score = 45;
        else if (compactQuery.length >= 2 && compactText([
          entry.keyword,
          entry.label,
          ...(entry.aliases || []),
          ...(entry.expansions || [])
        ].join(' ')).includes(compactQuery)) score = 30;
      }

      return { ...entry, score };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.label.localeCompare(b.label, 'zh-CN'))
    .slice(0, safeLimit)
    .map(({ score, ...entry }) => entry);

  const documents = normalizedQuery
    ? searchDocuments(catalog, { query, limit: Math.min(5, safeLimit) }).items.map((document) => ({
      id: document.id,
      title: document.title,
      number: document.number,
      status: document.status,
      topics: document.topics,
      matchedTerms: document.matchedTerms
    }))
    : [];

  return { query: String(query || ''), topics, documents };
}

function countBy(items, selector) {
  return items.reduce((counts, item) => {
    for (const value of toArray(selector(item))) {
      counts[value] = (counts[value] || 0) + 1;
    }
    return counts;
  }, {});
}

export function getStats(catalog) {
  return {
    documents: catalog.documents.length,
    sources: catalog.sources.length,
    verifiedHigh: catalog.documents.filter((document) => document.verificationLevel === 'high').length,
    effective: catalog.documents.filter((document) => document.status === '现行有效').length,
    upcoming: catalog.documents.filter((document) => document.status === '即将实施').length,
    statuses: countBy(catalog.documents, (document) => document.status),
    types: countBy(catalog.documents, (document) => document.type),
    topics: countBy(catalog.documents, (document) => document.topics),
    permissions: countBy(catalog.documents, (document) => document.contentPermission)
  };
}

function overlap(left, right) {
  const rightSet = new Set(toArray(right).map(normalizeText));
  return unique(toArray(left).filter((value) => rightSet.has(normalizeText(value))));
}

export function assessApplicability(catalog, profile = {}) {
  const industries = toArray(profile.industries ?? profile.industry);
  const hazards = toArray(profile.hazards);
  const facilities = toArray(profile.facilities);
  const topics = toArray(profile.topics);
  const region = String(profile.region || '').trim();
  const includeUpcoming = profile.includeUpcoming !== false;
  const includeHistorical = profile.includeHistorical === true;
  const signalCount = industries.length + hazards.length + facilities.length + topics.length;

  if (signalCount === 0) {
    return {
      profile: { industries, hazards, facilities, topics, region },
      items: [],
      notice: '至少选择一个行业、危害因素、设施或主题后才能评估。'
    };
  }

  const items = catalog.documents
    .filter((document) => includeHistorical || document.status !== '已废止')
    .filter((document) => includeUpcoming || document.status !== '即将实施')
    .map((document) => {
      let score = 0;
      const reasons = [];
      const applicable = document.applicability || {};

      if (!region || (document.jurisdiction || []).includes('全国') || (document.jurisdiction || []).includes(region)) {
        score += 5;
      } else {
        score -= 30;
      }

      const industryMatches = overlap(industries, applicable.industries);
      if (industryMatches.length) {
        score += Math.min(30, industryMatches.length * 18);
        reasons.push(`行业匹配：${industryMatches.join('、')}`);
      } else if ((applicable.industries || []).includes('全部行业') && industries.length) {
        score += 14;
        reasons.push('适用于全部行业');
      }

      const hazardMatches = overlap(hazards, applicable.hazards);
      if (hazardMatches.length) {
        score += Math.min(36, hazardMatches.length * 12);
        reasons.push(`危害因素匹配：${hazardMatches.join('、')}`);
      }

      const facilityMatches = overlap(facilities, applicable.facilities);
      if (facilityMatches.length) {
        score += Math.min(24, facilityMatches.length * 12);
        reasons.push(`设施匹配：${facilityMatches.join('、')}`);
      }

      const topicMatches = overlap(topics, document.topics);
      if (topicMatches.length) {
        score += Math.min(30, topicMatches.length * 10);
        reasons.push(`主题匹配：${topicMatches.join('、')}`);
      }

      if (document.status === '现行有效') score += 8;
      if (document.status === '分阶段实施') score += 6;
      if (document.status === '即将实施') reasons.push(`将在 ${document.effectiveDate} 实施`);
      if (document.verificationLevel === 'high') score += 4;

      const confidence = score >= 55 ? 'high' : score >= 32 ? 'medium' : 'low';
      return {
        document: {
          ...document,
          source: catalog.sourceById.get(document.sourceId) || null
        },
        score,
        confidence,
        reasons
      };
    })
    .filter((item) => item.score >= 24 && item.reasons.length > 0)
    .sort((a, b) => b.score - a.score || a.document.title.localeCompare(b.document.title, 'zh-CN'));

  return {
    profile: { industries, hazards, facilities, topics, region, includeUpcoming, includeHistorical },
    items,
    notice: '结果为透明标签规则的初筛，不替代法规适用性或法律专业审查。'
  };
}

export function getDocumentStatus(catalog, query) {
  const normalized = normalizeText(query);
  const compact = compactText(query);
  const matches = catalog.documents
    .filter((document) => {
      const number = normalizeText(document.number);
      const title = normalizeText(document.title);
      return number === normalized || title === normalized || compactText(document.number) === compact || number.includes(normalized) || title.includes(normalized);
    })
    .sort((a, b) => (STATUS_PRIORITY.get(b.status) || 0) - (STATUS_PRIORITY.get(a.status) || 0));

  return matches.map((document) => ({
    id: document.id,
    title: document.title,
    number: document.number,
    status: document.status,
    effectiveDate: document.effectiveDate,
    sunsetDate: document.sunsetDate || null,
    transition: document.transition,
    officialUrl: document.officialUrl,
    lastVerifiedAt: document.lastVerifiedAt,
    verificationLevel: document.verificationLevel
  }));
}

export function findReplacementChain(catalog, documentIdOrNumber) {
  const initial = catalog.documentById.get(documentIdOrNumber) || getDocumentStatus(catalog, documentIdOrNumber)
    .map((match) => catalog.documentById.get(match.id))[0];

  if (!initial) return { nodes: [], edges: [] };

  const visited = new Set();
  const nodes = [];
  const edges = [];
  const queue = [initial];

  while (queue.length) {
    const document = queue.shift();
    if (!document || visited.has(document.id)) continue;
    visited.add(document.id);
    nodes.push({
      id: document.id,
      number: document.number,
      title: document.title,
      status: document.status,
      effectiveDate: document.effectiveDate,
      sunsetDate: document.sunsetDate || null
    });

    for (const replacedId of document.replaces || []) {
      edges.push({ from: replacedId, to: document.id, relation: 'replaced_by' });
      queue.push(catalog.documentById.get(replacedId));
    }
    for (const replacingId of document.replacedBy || []) {
      edges.push({ from: document.id, to: replacingId, relation: 'replaced_by' });
      queue.push(catalog.documentById.get(replacingId));
    }
  }

  return { nodes, edges };
}

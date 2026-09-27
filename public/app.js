const APP_VERSION = '0.3.0';

const state = {
  meta: null,
  stats: null,
  sources: [],
  changes: [],
  documents: [],
  currentView: 'dashboard'
};

let deferredInstallPrompt = null;
let localApiModulePromise = null;

const viewTitles = {
  dashboard: '合规工作台',
  catalog: '法规标准库',
  profile: '企业适用性',
  tools: '工具接口'
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function escapeHtml(value = '') {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

function isPackagedAndroidApp() {
  return location.hostname === 'appassets.androidplatform.net';
}

async function api(path, options = {}) {
  if (isPackagedAndroidApp()) {
    localApiModulePromise ||= import('/local-api.mjs');
    const { handleLocalApi } = await localApiModulePromise;
    return handleLocalApi(path, options);
  }

  const response = await fetch(path, {
    ...options,
    headers: { 'content-type': 'application/json', ...(options.headers || {}) }
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.message || `请求失败：${response.status}`);
  return payload;
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('is-visible'), 2600);
}

function isStandaloneApp() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

function updateNetworkStatus() {
  const online = navigator.onLine;
  const element = $('#networkStatus');
  element.classList.toggle('is-offline', !online);
  $('strong', element).textContent = online ? '在线' : '离线';
}

function updateInstallControls() {
  const installed = isStandaloneApp() || isPackagedAndroidApp();
  $('#installAppButton').hidden = installed;
  $('#confirmInstallButton').hidden = !deferredInstallPrompt || installed;
}

async function requestAppInstall() {
  if (!deferredInstallPrompt) {
    $('#installDialog').showModal();
    return;
  }

  deferredInstallPrompt.prompt();
  const choice = await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  updateInstallControls();
  showToast(choice.outcome === 'accepted' ? '安装请求已确认' : '已取消安装，可稍后重试');
}

function registerAppShell() {
  if (isPackagedAndroidApp() || !('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      showToast('离线功能暂不可用，在线检索不受影响');
    });
  });
}

function switchView(view, { updateHash = true } = {}) {
  if (!viewTitles[view]) view = 'dashboard';
  state.currentView = view;
  $$('.view').forEach((section) => {
    const active = section.dataset.view === view;
    section.hidden = !active;
    section.classList.toggle('is-active', active);
  });
  $$('.nav-item').forEach((button) => button.classList.toggle('is-active', button.dataset.viewTarget === view));
  $('#viewTitle').textContent = viewTitles[view];
  $('.sidebar').classList.remove('is-open');
  if (updateHash) history.replaceState(null, '', `#${view}`);
  window.scrollTo({ top: 0, behavior: 'smooth' });
  if (view === 'catalog' && !state.documents.length) loadCatalog();
}

function statusClass(status) {
  if (status === '现行有效') return 'status-effective';
  if (status === '即将实施') return 'status-upcoming';
  if (status === '分阶段实施') return 'status-phased';
  return 'status-repealed';
}

function renderStats() {
  const stats = state.stats;
  const cards = [
    ['已登记文档', stats.documents, `${stats.sources} 个官方来源`, '#0f7770'],
    ['现行有效', stats.effective, '默认进入正式检索', '#3e8c68'],
    ['即将实施', stats.upcoming, '用于提前准备变更', '#e7a73d'],
    ['高等级核验', stats.verifiedHigh, '已核对官方日期与来源', '#4e75a8']
  ];
  $('#statGrid').innerHTML = cards.map(([label, value, note, color]) => `
    <article class="stat-card" style="--accent:${color}">
      <span>${escapeHtml(label)}</span>
      <strong>${escapeHtml(value)}</strong>
      <small>${escapeHtml(note)}</small>
    </article>`).join('');
}

function renderChanges() {
  $('#changeList').innerHTML = state.changes.map((change) => `
    <div class="timeline-item">
      <div class="timeline-date">${formatDate(change.date)}</div>
      <span class="timeline-dot ${change.severity === 'high' ? 'high' : ''}"></span>
      <div class="timeline-content">
        <strong>${escapeHtml(change.title)}</strong>
        <p>${escapeHtml(change.summary)}</p>
      </div>
    </div>`).join('');
}

function sourceInitial(name) {
  const aliases = {
    '国家法律法规数据库': '法',
    '国家行政法规库': '规',
    '国务院政策文件库': '政',
    '全国标准信息公共服务平台': '标',
    '国家标准全文公开系统': 'GB',
    '应急管理部法律法规标准': '安',
    '生态环境部法规标准': '环',
    '国家卫生健康委职业卫生标准': '职',
    '特种设备安全技术规范': '特'
  };
  return aliases[name] || name.slice(0, 1);
}

function renderSources() {
  $('#sourceCount').textContent = `${state.sources.length} 个来源`;
  $('#sourceList').innerHTML = state.sources.slice(0, 6).map((source) => `
    <a class="source-row" href="${escapeHtml(source.url)}" target="_blank" rel="noreferrer">
      <span class="source-avatar">${escapeHtml(sourceInitial(source.name))}</span>
      <span><strong>${escapeHtml(source.name)}</strong><small>${escapeHtml(source.coverage)}</small></span>
      <span class="source-state">已登记 ↗</span>
    </a>`).join('');
}

function populateFilters() {
  const types = [...new Set(state.documents.map((document) => document.type))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const topics = [...new Set(state.documents.flatMap((document) => document.topics))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  $('#typeFilter').innerHTML = '<option value="">全部类型</option>' + types.map((value) => `<option>${escapeHtml(value)}</option>`).join('');
  $('#topicFilter').innerHTML = '<option value="">全部领域</option>' + topics.map((value) => `<option>${escapeHtml(value)}</option>`).join('');
  $('#sourceFilter').innerHTML = '<option value="">全部来源</option>' + state.sources.map((source) => `<option value="${escapeHtml(source.id)}">${escapeHtml(source.name)}</option>`).join('');
}

function documentCard(document) {
  const sourceName = document.source?.name || state.sources.find((source) => source.id === document.sourceId)?.name || document.sourceId;
  return `
    <article class="document-card">
      <div class="document-card-top">
        <span class="status-badge ${statusClass(document.status)}">${escapeHtml(document.status)}</span>
        <span class="verification">核验 ${document.verificationLevel === 'high' ? '高' : '中'}</span>
      </div>
      <p class="document-number">${escapeHtml(document.number)}</p>
      <h3>${escapeHtml(document.title)}</h3>
      <p class="document-summary">${escapeHtml(document.summary)}</p>
      <div class="document-tags">${document.topics.slice(0, 3).map((topic) => `<span>${escapeHtml(topic)}</span>`).join('')}</div>
      <div class="document-card-footer">
        <span>${escapeHtml(sourceName)} · ${formatDate(document.effectiveDate)}</span>
        <button class="detail-button" type="button" data-document-id="${escapeHtml(document.id)}">查看依据 →</button>
      </div>
    </article>`;
}

function renderCatalog(result) {
  state.documents = result.items;
  $('#resultCount').textContent = result.pagination.total;
  const filters = result.appliedFilters;
  const active = [filters.query, ...filters.statuses, ...filters.types, ...filters.topics].filter(Boolean);
  const expandedLabels = (filters.matchedTopics || []).map((topic) => topic.label);
  const expansionNote = expandedLabels.length ? `；已联想：${expandedLabels.join('、')}` : '';
  $('#activeFilterSummary').textContent = active.length ? `当前条件：${active.join(' / ')}${expansionNote}` : '显示当前演示数据集';
  $('#documentGrid').innerHTML = result.items.length
    ? result.items.map(documentCard).join('')
    : '<div class="no-results"><strong>没有匹配结果</strong><p>尝试清除部分筛选条件，或检查标准号中的空格和年份。</p></div>';
}

function renderPopularSearches(topics) {
  $('#popularSearches').innerHTML = topics.slice(0, 16).map((topic) => `
    <button class="search-chip" type="button" data-search-query="${escapeHtml(topic.keyword)}">${escapeHtml(topic.keyword)}</button>`).join('');
}

function renderSearchSuggestions(result) {
  const container = $('#searchSuggestions');
  const topicRows = result.topics.map((topic) => `
    <button class="suggestion-row" type="button" role="option" data-search-query="${escapeHtml(topic.keyword)}">
      <span class="suggestion-icon">题</span>
      <span class="suggestion-copy"><strong>${escapeHtml(topic.label)}</strong><small>${escapeHtml(topic.description)}</small></span>
      <span class="suggestion-number">${escapeHtml(topic.keyword)}</span>
    </button>`).join('');
  const documentRows = result.documents.map((document) => `
    <button class="suggestion-row" type="button" role="option" data-document-id="${escapeHtml(document.id)}">
      <span class="suggestion-icon">文</span>
      <span class="suggestion-copy"><strong>${escapeHtml(document.title)}</strong><small>${escapeHtml(document.status)} · ${escapeHtml(document.topics.slice(0, 3).join('、'))}</small></span>
      <span class="suggestion-number">${escapeHtml(document.number)}</span>
    </button>`).join('');

  const sections = [];
  if (topicRows) sections.push(`<div class="suggestion-heading">相关主题与常用说法</div>${topicRows}`);
  if (documentRows) sections.push(`<div class="suggestion-heading">法规与标准</div>${documentRows}`);
  container.innerHTML = sections.join('');
  container.hidden = sections.length === 0;
  $('#heroSearch').setAttribute('aria-expanded', String(sections.length > 0));
}

async function loadSearchSuggestions(query = '') {
  try {
    const result = await api(`/api/suggestions?query=${encodeURIComponent(query)}&limit=8`);
    renderSearchSuggestions(result);
  } catch {
    $('#searchSuggestions').hidden = true;
    $('#heroSearch').setAttribute('aria-expanded', 'false');
  }
}

function runHeroSearch(query) {
  const cleanQuery = String(query || '').trim();
  $('#heroSearch').value = cleanQuery;
  $('#catalogQuery').value = cleanQuery;
  $('#searchSuggestions').hidden = true;
  $('#heroSearch').setAttribute('aria-expanded', 'false');
  switchView('catalog');
  loadCatalog({ query: cleanQuery });
}

async function loadCatalog(overrides = {}) {
  const form = new FormData($('#catalogFilters'));
  const params = new URLSearchParams();
  for (const [key, value] of form.entries()) if (String(value).trim()) params.set(key, value);
  for (const [key, value] of Object.entries(overrides)) {
    if (value) params.set(key, value); else params.delete(key);
  }
  params.set('limit', '50');
  $('#documentGrid').innerHTML = '<div class="loading-card"></div><div class="loading-card"></div><div class="loading-card"></div>';
  try {
    const result = await api(`/api/documents?${params.toString()}`);
    renderCatalog(result);
  } catch (error) {
    $('#documentGrid').innerHTML = `<div class="no-results"><strong>数据加载失败</strong><p>${escapeHtml(error.message)}</p></div>`;
  }
}

function detailList(items) {
  if (!items?.length) return '<p>当前演示数据未登记具体条款。</p>';
  return `<ul>${items.map((item) => `<li><strong>${escapeHtml(item.reference)}</strong> ${escapeHtml(item.heading)}：${escapeHtml(item.summary)}</li>`).join('')}</ul>`;
}

async function openDocument(id) {
  try {
    const document = await api(`/api/documents/${encodeURIComponent(id)}`);
    const source = document.source || {};
    const permissionLabels = {
      official_public: '官方公开内容',
      metadata_only: '仅题录与官方跳转',
      private_licensed: '企业私有授权',
      needs_review: '权限待复核'
    };
    $('#documentDetail').innerHTML = `
      <div class="detail-head">
        <span class="status-badge ${statusClass(document.status)}">${escapeHtml(document.status)}</span>
        <h2>${escapeHtml(document.title)}</h2>
        <p>${escapeHtml(document.number)}</p>
      </div>
      <div class="detail-meta">
        <div><span>文件类型</span><strong>${escapeHtml(document.type)}</strong></div>
        <div><span>实施日期</span><strong>${formatDate(document.effectiveDate)}</strong></div>
        <div><span>适用地域</span><strong>${escapeHtml(document.jurisdiction.join('、'))}</strong></div>
        <div><span>核验截至</span><strong>${formatDate(document.lastVerifiedAt)}</strong></div>
        <div><span>发布机关</span><strong>${escapeHtml(document.authority)}</strong></div>
        <div><span>内容权限</span><strong>${escapeHtml(permissionLabels[document.contentPermission] || document.contentPermission)}</strong></div>
        <div><span>核验等级</span><strong>${escapeHtml(document.verificationLevel)}</strong></div>
        <div><span>官方来源</span><strong>${escapeHtml(source.name || document.sourceId)}</strong></div>
      </div>
      <section class="detail-section"><h3>内容摘要</h3><p>${escapeHtml(document.summary)}</p></section>
      <section class="detail-section"><h3>版本与过渡安排</h3><p>${escapeHtml(document.transition || '当前未登记特殊过渡安排。')}</p></section>
      <section class="detail-section"><h3>条款提示</h3>${detailList(document.clauses)}</section>
      <section class="detail-section detail-notice"><h3>使用边界</h3><p>${escapeHtml(document.permissionNote)}</p></section>
      <section class="detail-section"><h3>来源路径</h3><p>${escapeHtml(document.sourcePathHint || '')}</p><a class="official-link" href="${escapeHtml(document.officialUrl)}" target="_blank" rel="noreferrer">打开官方来源 ↗</a></section>`;
    $('#documentDialog').showModal();
  } catch (error) {
    showToast(error.message);
  }
}

function collectProfile() {
  const form = new FormData($('#profileForm'));
  return {
    companyName: form.get('companyName') || '',
    region: form.get('region') || '',
    industries: form.getAll('industries'),
    hazards: form.getAll('hazards'),
    facilities: form.getAll('facilities'),
    topics: form.getAll('topics'),
    includeUpcoming: form.has('includeUpcoming')
  };
}

function applicabilityCard(item) {
  const scorePercent = Math.min(100, item.score);
  return `
    <article class="applicability-card">
      <div class="score-ring" style="--score:${scorePercent}"><strong>${item.score}</strong><small>匹配分</small></div>
      <div class="applicability-main">
        <span>${escapeHtml(item.document.number)} · ${escapeHtml(item.document.status)}</span>
        <h3>${escapeHtml(item.document.title)}</h3>
        <div class="reason-list">${item.reasons.map((reason) => `<span>${escapeHtml(reason)}</span>`).join('')}</div>
      </div>
      <button class="detail-button" type="button" data-document-id="${escapeHtml(item.document.id)}">查看依据 →</button>
    </article>`;
}

async function runApplicability(profile) {
  $('#profileEmpty').hidden = true;
  $('#profileResultContent').hidden = false;
  $('#profileSummary').innerHTML = '<strong>正在匹配…</strong><p>按地域、行业、危害因素、设施和主题计算透明得分。</p>';
  $('#applicabilityList').innerHTML = '<div class="loading-card"></div><div class="loading-card"></div>';
  try {
    const result = await api('/api/applicability', { method: 'POST', body: JSON.stringify(profile) });
    localStorage.setItem('ehs-company-profile', JSON.stringify(profile));
    $('#profileSummary').innerHTML = `<strong>${result.items.length} 项候选文件</strong><p>${escapeHtml(result.notice)} 高分仅表示标签匹配程度，不代表自动形成法定义务。</p>`;
    $('#applicabilityList').innerHTML = result.items.length
      ? result.items.map(applicabilityCard).join('')
      : '<div class="no-results"><strong>暂未找到候选文件</strong><p>当前只是小规模种子集，可增加主题或危害标签后重试。</p></div>';
  } catch (error) {
    $('#profileSummary').innerHTML = `<strong>评估失败</strong><p>${escapeHtml(error.message)}</p>`;
    $('#applicabilityList').innerHTML = '';
  }
}

function restoreProfile() {
  try {
    const profile = JSON.parse(localStorage.getItem('ehs-company-profile'));
    if (!profile) return;
    const form = $('#profileForm');
    form.elements.companyName.value = profile.companyName || '';
    form.elements.region.value = profile.region || '';
    for (const group of ['industries', 'hazards', 'facilities', 'topics']) {
      $$(`input[name="${group}"]`, form).forEach((input) => { input.checked = (profile[group] || []).includes(input.value); });
    }
    form.elements.includeUpcoming.checked = profile.includeUpcoming !== false;
  } catch {
    localStorage.removeItem('ehs-company-profile');
  }
}

async function checkHealth() {
  const element = $('#apiHealth');
  try {
    const health = await api('/api/health');
    element.classList.add('is-ok');
    element.lastChild.textContent = `服务正常 · 数据 ${health.datasetVersion}`;
  } catch {
    element.classList.remove('is-ok');
    element.lastChild.textContent = '服务不可用';
  }
}

async function initialize() {
  try {
    const [meta, stats, sources, changes, documents, popularSearches] = await Promise.all([
      api('/api/meta'),
      api('/api/stats'),
      api('/api/sources'),
      api('/api/changes'),
      api('/api/documents?limit=100'),
      api('/api/suggestions?limit=20')
    ]);
    state.meta = meta;
    state.stats = stats;
    state.sources = sources.items;
    state.changes = changes.items;
    state.documents = documents.items;
    $('#datasetBadge').textContent = `数据 v${meta.datasetVersion} · ${meta.asOf}`;
    $('#sidebarVersion').textContent = `App v${APP_VERSION}`;
    $('#sidebarAsOf').textContent = `核验截至 ${meta.asOf}`;
    $('#datasetNotice').textContent = meta.notice;
    renderStats();
    renderChanges();
    renderSources();
    populateFilters();
    renderCatalog(documents);
    renderPopularSearches(popularSearches.topics);
    checkHealth();
  } catch (error) {
    showToast(`初始化失败：${error.message}`);
  }
}

document.addEventListener('click', (event) => {
  const navTarget = event.target.closest('[data-view-target]');
  if (navTarget) switchView(navTarget.dataset.viewTarget);
  const detailTarget = event.target.closest('[data-document-id]');
  if (detailTarget) openDocument(detailTarget.dataset.documentId);
  const searchTarget = event.target.closest('[data-search-query]');
  if (searchTarget) runHeroSearch(searchTarget.dataset.searchQuery);
  const externalTarget = event.target.closest('a[target="_blank"]');
  if (externalTarget && isPackagedAndroidApp()) {
    event.preventDefault();
    location.href = externalTarget.href;
  }
});

$('#heroSearchForm').addEventListener('submit', (event) => {
  event.preventDefault();
  runHeroSearch($('#heroSearch').value);
});

$('#heroSearch').addEventListener('input', (event) => {
  clearTimeout(loadSearchSuggestions.timer);
  loadSearchSuggestions.timer = setTimeout(() => loadSearchSuggestions(event.target.value.trim()), 160);
});

$('#heroSearch').addEventListener('focus', () => loadSearchSuggestions($('#heroSearch').value.trim()));

document.addEventListener('click', (event) => {
  if (!event.target.closest('.hero-search-wrap')) {
    $('#searchSuggestions').hidden = true;
    $('#heroSearch').setAttribute('aria-expanded', 'false');
  }
});

$('#catalogFilters').addEventListener('submit', (event) => {
  event.preventDefault();
  loadCatalog();
});

$('#resetFilters').addEventListener('click', () => {
  $('#catalogFilters').reset();
  loadCatalog();
});

$('#profileForm').addEventListener('submit', (event) => {
  event.preventDefault();
  runApplicability(collectProfile());
});

$('#dialogClose').addEventListener('click', () => $('#documentDialog').close());
$('#documentDialog').addEventListener('click', (event) => {
  if (event.target === $('#documentDialog')) $('#documentDialog').close();
});
$('#installAppButton').addEventListener('click', requestAppInstall);
$('#confirmInstallButton').addEventListener('click', requestAppInstall);
$('#installDialogClose').addEventListener('click', () => $('#installDialog').close());
$('#installDialog').addEventListener('click', (event) => {
  if (event.target === $('#installDialog')) $('#installDialog').close();
});
$('#mobileMenu').addEventListener('click', () => $('.sidebar').classList.toggle('is-open'));
$('#refreshButton').addEventListener('click', async () => {
  await initialize();
  showToast('数据已重新载入');
});

window.addEventListener('hashchange', () => switchView(location.hash.slice(1), { updateHash: false }));
window.addEventListener('online', updateNetworkStatus);
window.addEventListener('offline', updateNetworkStatus);
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  deferredInstallPrompt = event;
  updateInstallControls();
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  updateInstallControls();
  showToast('EHS Compass 已安装');
});

updateNetworkStatus();
updateInstallControls();
registerAppShell();
restoreProfile();
switchView(location.hash.slice(1) || 'dashboard', { updateHash: false });
initialize();

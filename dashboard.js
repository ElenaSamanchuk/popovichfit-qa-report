'use strict';
const modules = [
  { id: 'popovich', file: 'popovich.json' },
  { id: 'learning', file: 'learning.json' },
  { id: 'guest', file: 'guest.json', table: true },
  { id: 'payments', file: 'payments.json', optional: true },
];
const statusText = { passed: 'Пройдено', failed: 'Есть ошибки', blocked: 'Заблокировано', warnings: 'Предупреждения', skipped: 'Пропущено', interrupted: 'Прервано', unknown: 'Нет данных' };
const metrics = [ ['passed', 'Пройдено'], ['failed', 'Ошибки'], ['blocked', 'Заблокировано'], ['warnings', 'Предупреждения'], ['skipped', 'Пропущено'], ['interrupted', 'Прервано'] ];
const allowedStatuses = new Set(['passed', 'failed', 'blocked', 'warnings', 'skipped', 'interrupted']);
function el(tag, text, className) { const result = document.createElement(tag); if (text !== undefined) result.textContent = text; if (className) result.className = className; return result; }
function isCount(value) { return Number.isSafeInteger(value) && value >= 0; }
function validate(data) {
  if (data?.schema !== 1 || !allowedStatuses.has(data.status) || !Number.isFinite(Date.parse(data.updatedAt)) || !Array.isArray(data.rows) || data.rows.length > 200) throw new Error('schema');
  if (data.reason !== undefined && (typeof data.reason !== 'string' || data.reason.length > 500)) throw new Error('schema');
  if (!metrics.every(([key]) => isCount(data.counts?.[key])) || !data.rows.every(row => typeof row.name === 'string' && row.name.length <= 160 && allowedStatuses.has(row.status) && (row.reason === undefined || (typeof row.reason === 'string' && row.reason.length <= 500)))) throw new Error('schema');
  return data;
}
function stateBadge(node, status) { node.textContent = statusText[status] || statusText.unknown; node.className = 'badge ' + (status === 'warnings' ? 'warning' : status); }
function renderMetrics(counts) {
  const node = el('div', undefined, 'metrics'), bar = el('div', undefined, 'bar');
  const total = metrics.reduce((sum, [key]) => sum + counts[key], 0);
  for (const [key,label] of metrics) {
    if (counts[key] === 0 && !['passed','failed','blocked'].includes(key)) continue;
    const kind = key === 'warnings' ? 'warning' : key;
    const item = el('div', undefined, 'metric ' + kind);
    item.append(el('strong', counts[key]), el('span', label)); node.append(item);
    if (total && counts[key]) { const segment=el('span', undefined, kind); segment.style.width = `${counts[key]/total*100}%`; bar.append(segment); }
  }
  bar.setAttribute('aria-hidden','true'); return [node,bar];
}
function renderRows(rows) {
  const list = el('ul', undefined, 'rows');
  for (const row of rows) { const item = el('li'); const badge = el('span'); stateBadge(badge, row.status); item.append(el('span',row.name), badge); list.append(item); }
  return list;
}
function validDetailText(value) { return typeof value === 'string' && value.length > 0 && value.length <= 700; }
function readSuiteDetails(source, moduleId) {
  const suite = source?.schema === 1 ? source.suites?.[moduleId] : null;
  if (!suite || !Number.isFinite(Date.parse(suite.sourceUpdatedAt)) || !Array.isArray(suite.rows) || suite.rows.length > 40) return null;
  if (suite.note !== undefined && !validDetailText(suite.note)) return null;
  const valid = suite.rows.every(row => validDetailText(row.name) && allowedStatuses.has(row.status) &&
    validDetailText(row.expected) && validDetailText(row.next) && Array.isArray(row.details) && row.details.length <= 8 &&
    row.details.every(detail => ['scenario','observed','expected','next'].every(key => validDetailText(detail[key]))));
  return valid ? suite : null;
}
function renderFindings(module, data, allDetails) {
  const suite = readSuiteDetails(allDetails, module.id);
  const currentDetail = suite?.sourceUpdatedAt === data.updatedAt;
  const findings = data.rows.filter(row => row.status !== 'passed' || (row.warnings || 0) > 0 || ['payments','learning'].includes(module.id));
  if (!findings.length) return null;
  if (module.id === 'popovich') {
    const priority = {failed:0, blocked:1, warnings:2, skipped:3, interrupted:4};
    findings.sort((a,b) => (priority[a.status] ?? 9) - (priority[b.status] ?? 9));
  }
  const section = el('section', undefined, 'findings');
  section.append(el('h3', ['payments','learning'].includes(module.id) ? 'Что проверили' : 'Что обнаружили и что проверить'));
  if (currentDetail && suite.note) section.append(el('p', suite.note, 'finding-context'));
  else if (suite && !currentDetail) section.append(el('p', 'Обновлён результат запуска. Подробные измерения предыдущего запуска в этой таблице не используются.', 'finding-context'));
  const wrapper = el('div', undefined, 'findings-table-wrap');
  const table = el('table', undefined, 'findings-table'), head = el('thead'), headings = el('tr');
  const labels = ['Сценарий','Что обнаружено','Ожидалось','Что проверить'];
  for (const label of labels) { const heading=el('th',label); heading.scope='col'; headings.append(heading); }
  head.append(headings);
  const body = el('tbody');
  for (const row of findings) {
    const matching = suite?.rows.find(entry => entry.name === row.name && entry.status === row.status);
    // Diagnostic measurements supplement only the exact report they were checked against.
    const details = currentDetail && matching?.details?.length ? matching.details : [{scenario:row.name,observed:row.reason || (row.status==='passed'?'Сценарий выполнен успешно.':'Подробные результаты текущего запуска пока не опубликованы.'),expected:matching?.expected || 'Сценарий выполняется в соответствии с ожидаемым результатом.',next:matching?.next || 'Уточнить результат следующей проверки.'}];
    for (const detail of details) {
      const tr = el('tr'), scenario = el('th'); scenario.scope='row';
      const badge=el('span');stateBadge(badge,row.status);scenario.append(el('strong',detail.scenario),badge);tr.append(scenario);
      for (const [i,key] of ['observed','expected','next'].entries()) {
        const cell=el('td',detail[key]);cell.dataset.label=labels[i+1];tr.append(cell);
      }
      body.append(tr);
    }
  }
  table.append(head,body);wrapper.append(table);section.append(wrapper);return section;
}
function renderTable(rows) {
  const wrapper = el('div', undefined, 'table-scroll'); const table=el('table');
  const head=el('thead'), tr=el('tr'); ['Бренд','Пройдено','Ошибки','Предупреждения','Итог'].forEach((label,i)=>tr.append(el('th',label,i>0&&i<4?'number':''))); head.append(tr);
  const body=el('tbody'); for (const row of rows) {
    if (![row.passed,row.failed,row.warnings].every(isCount)) throw Error('table');
    const r=el('tr'); r.append(el('td',row.name)); [row.passed,row.failed,row.warnings].forEach(value=>r.append(el('td',value,'number')));
    const cell=el('td'), badge=el('span'); stateBadge(badge,row.status); cell.append(badge); r.append(cell); body.append(r);
  } table.append(head,body); wrapper.append(table); return wrapper;
}
function renderCard(module, data, details) {
  const card = document.getElementById(module.id), content = card.querySelector('[data-content]');
  const date = new Intl.DateTimeFormat('ru-RU',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Minsk'}).format(new Date(data.updatedAt));
  stateBadge(card.querySelector('[data-status]'),data.status);
  content.replaceChildren(el('p',`Последний результат ${date} МСК`, 'updated'), ...renderMetrics(data.counts));
  if (data.reason) content.append(el('p', data.reason, 'overall-reason'));
  if (data.coverage) {
    const labels = { profiles:'профилей',pages:'страниц',videos:'источников видео',checkouts:'ссылок на оформление' };
    const wrapper=el('div', undefined, 'coverage'); for (const [key,label] of Object.entries(labels)) if(isCount(data.coverage[key]))wrapper.append(el('span',`${data.coverage[key]} ${label}`));
    content.append(wrapper);
  }
  const findings = renderFindings(module, data, details);
  if (findings) content.append(findings);
  if (module.table) content.append(renderTable(data.rows));
  else if (data.rows.length > 6 || (findings && !['payments','learning'].includes(module.id))) {
    const details = el('details', undefined, 'scenario-details');
    details.append(el('summary', `Все проверки (${data.rows.length})`), renderRows(data.rows));
    content.append(details);
  } else if (!findings) content.append(renderRows(data.rows));
  card.hidden=false;
}
async function load(module, details) {
  const card=document.getElementById(module.id);
  try { const response=await fetch('./data/'+module.file,{cache:'no-store'}); if(!response.ok)throw Error('http'); const result=validate(await response.json()); renderCard(module,result,details); return result.status; }
  catch { if(module.optional)return null; stateBadge(card.querySelector('[data-status]'),'unknown'); card.querySelector('[data-content]').replaceChildren(el('p','Актуальный результат сейчас недоступен. Обновите страницу позднее.','error')); return 'unknown'; }
}
async function initialize() {
  let details = null;
  try { const response=await fetch('./data/finding-details.json',{cache:'no-store'}); if(response.ok) details=await response.json(); } catch {}
  const states=(await Promise.all(modules.map(module=>load(module,details)))).filter(Boolean), passed=states.filter(status=>status==='passed').length;
  document.getElementById('overview').textContent=`${passed} из ${states.length} направлений пройдены`;
}
initialize();

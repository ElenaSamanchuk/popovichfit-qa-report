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
function renderFindings(rows) {
  const findings = rows.filter(row => row.status !== 'passed' || (row.warnings || 0) > 0);
  if (!findings.length) return null;
  const section = el('section', undefined, 'findings');
  section.append(el('h3', 'Ошибки, блокировки и предупреждения'));
  const list = el('ul', undefined, 'finding-list');
  for (const row of findings) {
    const item = el('li'); const head = el('div', undefined, 'finding-heading');
    const badge = el('span'); stateBadge(badge, row.status);
    head.append(el('strong', row.name), badge);
    item.append(head, el('p', row.reason || 'Подробная причина пока не опубликована.'));
    list.append(item);
  }
  section.append(list); return section;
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
function renderCard(module, data) {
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
  const findings = renderFindings(data.rows);
  if (findings) content.append(findings);
  if (module.table) content.append(renderTable(data.rows));
  else if (data.rows.length > 6) {
    const details = el('details', undefined, 'scenario-details');
    details.append(el('summary', `Все проверки (${data.rows.length})`), renderRows(data.rows));
    content.append(details);
  } else content.append(renderRows(data.rows));
  card.hidden=false;
}
async function load(module) {
  const card=document.getElementById(module.id);
  try { const response=await fetch('./data/'+module.file,{cache:'no-store'}); if(!response.ok)throw Error('http'); const result=validate(await response.json()); renderCard(module,result); return result.status; }
  catch { if(module.optional)return null; stateBadge(card.querySelector('[data-status]'),'unknown'); card.querySelector('[data-content]').replaceChildren(el('p','Актуальный результат сейчас недоступен. Обновите страницу позднее.','error')); return 'unknown'; }
}
async function initialize() {
  const states=(await Promise.all(modules.map(load))).filter(Boolean), passed=states.filter(status=>status==='passed').length;
  document.getElementById('overview').textContent=`${passed} из ${states.length} направлений пройдены`;
}
initialize();

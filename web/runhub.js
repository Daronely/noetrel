// T212 K (P4 + P7, docs/OVERNIGHT.md and docs/PHONE.md "Runs and approvals"): one place, made for a
// phone too, for what waits for his OK, what is building, the overnight runs and the morning report.
//   GET /api/phone-hub, POST /api/phone-hub/approvals/:id; GET/POST /api/overnight, …/:id/stop|resume.
// A card with a choice to make, computer use, spending or a sandbox question is answered on the
// computer, in its chat (the same rule as the notification buttons). Every server value is set as text.
import { t } from './naming.js';
import { $, api, btn, el, say } from './track-kit.js';

let tab = 'wait';
let timer = 0;
let hub = null;
let night = null;
let loadSequence = 0;
let ctx = { openChat: (id) => (location.hash = `#c=${id}`), openSettings: (page) => (location.hash = `#view=settings:${page}`) };

const when = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
};
const WHY = () => ({ 'failed-step': t('a step failed'), cpu: t('the server was too busy'), cost: t('it reached its cost limit'), restart: t('the server restarted'), stopped: t('you stopped it'), busy: t('the jobs list was full') });
const STATUS = () => ({ waiting: t('Waiting'), running: t('Running'), paused: t('Paused'), done: t('Done'), failed: t('Failed'), stopped: t('Stopped') });
const JOB = () => ({ running: t('Running'), ok: t('Done'), failed: t('Failed'), stopped: t('Stopped'), interrupted: t('Interrupted'), budget: t('Stopped at its budget') });
const GPU = () => ({
  queued: t('Waiting for its turn'),
  'waiting-host': t('Waiting for the GPU host'),
  running: t('Running'),
  done: t('Done'),
  failed: t('Failed'),
  cancelled: t('Cancelled'),
  timeout: t('Stopped at the time limit'),
  refused: t('Not started: daily GPU minutes used up'),
  review: t('Waiting for you after a restart'),
});
const GPU_WAIT = () => ({ queue: t('ComfyUI is busy with other work'), vram: t('Too little free graphics memory'), unreachable: t('The GPU host did not answer') });

const stepCount = (done, total) => total === 1 ? t('{done} of 1 step', { done }) : t('{done} of {total} steps', { done, total });

/** The phone hub's overnight count is a checkpoint. Use the full record to count successful steps. */
export function buildActivity(hub, runs = []) {
  const jobs = JOB();
  const overnight = STATUS();
  const gpu = GPU();
  const wait = GPU_WAIT();
  const reasons = WHY();
  const fullRuns = new Map(runs.map((run) => [run.id, run]));
  const entries = [
    ...hub.jobs.map((job) => ({
      item: job, type: t('Job'), state: job.status, status: jobs[job.status] ?? job.status,
      label: job.label, at: job.endedAt ?? job.startedAt, active: job.status === 'running', detail: '',
    })),
    ...hub.overnight.map((run) => {
      const full = fullRuns.get(run.id);
      const progress = full ? stepCount(full.results.filter((result) => result.status === 'ok').length, run.total) : '';
      return {
        item: full, type: t('Overnight run'), state: run.status,
        status: run.status === 'waiting' ? t('Waiting to start') : overnight[run.status] ?? run.status,
        label: run.title, at: full?.endedAt ?? full?.startedAt ?? full?.createdAt,
        active: ['waiting', 'running', 'paused'].includes(run.status), detail: [progress, reasons[run.why]].filter(Boolean).join(' · '),
      };
    }),
    ...hub.gpu.filter((job) => job.state !== 'dismissed').map((job) => ({
      item: job, type: t('GPU job'), state: job.state, status: gpu[job.state] ?? job.state,
      label: job.label, at: job.endedAt ?? job.startedAt ?? job.createdAt,
      active: ['queued', 'waiting-host', 'running', 'review'].includes(job.state),
      detail: [wait[job.why], job.minutes ? t('{n} min', { n: job.minutes }) : ''].filter(Boolean).join(' · '),
    })),
  ];
  return {
    active: entries.filter((row) => row.active),
    recent: entries.filter((row) => !row.active).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')),
  };
}

/** Only a live job ID establishes that the next checkpoint is running. */
export function stepActivity(run) {
  const words = JOB();
  const results = new Map(run.results.map((result) => [result.i, result]));
  const active = run.status === 'waiting' || run.status === 'running';
  const live = run.status === 'running' && run.jobId != null;
  return run.steps.map((step, i) => {
    const result = results.get(i);
    const current = active && i === run.next;
    const state = current ? (live ? 'running' : 'queued') : result?.status ?? 'planned';
    const status = state === 'planned' ? t('Not started') : state === 'queued' ? t('Queued') : words[state];
    return { step, status, state, current, result: current ? undefined : result };
  });
}

function showTab(name) {
  tab = ['wait', 'builds', 'night', 'report'].includes(name) ? name : 'wait';
  for (const b of document.querySelectorAll('#runs .rh-tab')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
  for (const p of document.querySelectorAll('#runs .rh-panel')) p.hidden = p.dataset.tab !== tab;
}

function renderWait() {
  const box = $('#rh-wait');
  if (!box || !hub) return;
  box.replaceChildren();
  if (!hub.cards.length) {
    box.append(el('p', 'muted empty', t('Nothing waits for your OK.')));
    return;
  }
  for (const c of hub.cards) {
    const card = el('article', 'rh-card');
    card.append(el('strong', 'rh-card-title', c.summary || c.name));
    if (c.title) card.append(el('p', 'muted small', t('In “{chat}”', { chat: c.title })));
    card.append(el('p', 'muted small', c.phone ? t('You can approve or decline here, including on your phone.') : t('Answer this one in the chat on your computer.')));
    const acts = el('div', 'rh-acts');
    if (c.phone) {
      const decide = (ok) => async () => {
        for (const b of acts.querySelectorAll('button')) b.disabled = true;
        try {
          await api(`/phone-hub/approvals/${encodeURIComponent(c.id)}`, { method: 'POST', body: { approved: ok } });
          await load();
          say('#rh-status', ok ? t('Approved.') : t('Declined.'));
        } catch (err) {
          await load();
          say('#rh-status', err.message);
        }
      };
      acts.append(btn(t('Approve'), 'rh-approve', decide(true)), btn(t('Decline'), 'ghost', decide(false)));
    }
    if (c.conversationId) acts.append(btn(t('Open the chat'), 'ghost small', () => openChat(c.conversationId)));
    card.append(acts);
    box.append(card);
  }
}

function openChat(id) {
  ctx.openChat(id);
}

function renderBuilds() {
  const box = $('#rh-builds');
  if (!box || !hub) return;
  const { active, recent } = buildActivity(hub, night?.runs);
  box.replaceChildren(
    activitySection(t('Active runs'), active, t('Nothing is building.')),
    activitySection(t('Recent runs'), recent, t('No recent runs.')),
  );
}

function activitySection(title, rows, empty) {
  const group = el('section', 'rh-activity');
  group.append(el('h2', '', title));
  if (!rows.length) group.append(el('p', 'muted empty', empty));
  else {
    const list = el('ul', 'rh-activity-list');
    list.setAttribute('role', 'list');
    for (const { item, type, state, status, label, at, detail } of rows) {
      const row = el('li', `rh-row rh-${state}`);
      row.append(el('span', 'rh-pill', status), el('strong', 'rh-label', label), el('span', 'muted small', type));
      if (at) row.append(timeLabel(at));
      if (detail) row.append(el('span', 'muted small', detail));
      if (item?.conversationId) row.append(btn(t('Open the chat'), 'ghost small', () => openChat(item.conversationId)));
      if (item?.tail) row.append(outputLines(item.tail));
      list.append(row);
    }
    group.append(list);
  }
  return group;
}

function timeLabel(at) {
  const time = el('time', 'muted small', when(at));
  time.dateTime = at;
  return time;
}

function outputLines(tail) {
  const details = document.createElement('details');
  details.append(el('summary', 'small', t('Last lines')), el('pre', 'rh-tail', tail));
  return details;
}

function runCard(r) {
  const card = el('article', `rh-card rh-${r.status}`);
  const done = r.results.filter((x) => x.status === 'ok').length;
  card.append(el('strong', 'rh-card-title', r.title));
  const bits = [STATUS()[r.status] ?? r.status, stepCount(done, r.steps.length)];
  if (r.why) bits.push(WHY()[r.why] ?? r.why);
  if (r.spentUsd) bits.push(`$${r.spentUsd.toFixed(2)}`);
  card.append(el('p', 'small', bits.join(' · ')));
  const ol = el('ol', 'rh-steps');
  for (const { step, state, status, current, result } of stepActivity(r)) {
    const li = el('li', `rh-step-${state}`);
    if (current) li.setAttribute('aria-current', 'step');
    const line = el('div', 'rh-step-line');
    line.append(el('span', '', step.label), el('span', 'rh-pill', status));
    if (result?.endedAt) line.append(timeLabel(result.endedAt));
    li.append(line);
    if (result?.tail && result.status !== 'ok') li.append(outputLines(result.tail));
    ol.append(li);
  }
  card.append(ol);
  const acts = el('div', 'rh-acts');
  const act = (path, body) => async () => {
    try {
      night = await api(`/overnight/${r.id}/${path}`, { method: 'POST', body: body ?? {} });
      renderNight();
    } catch (err) {
      say('#rh-status', err.message);
    }
  };
  if (r.status === 'running' || r.status === 'waiting') acts.append(btn(t('Stop'), 'ghost small', act('stop')));
  else if (r.next < r.steps.length) acts.append(btn(t('Resume now'), 'small', act('resume', { now: true })), btn(t('Resume tonight'), 'ghost small', act('resume', { now: false })));
  if (r.status !== 'running' && r.status !== 'waiting')
    acts.append(
      btn(t('Remove'), 'ghost small danger', async () => {
        if (!window.confirm(t('Remove the run “{title}”?', { title: r.title }))) return;
        try {
          night = await api(`/overnight/${r.id}`, { method: 'DELETE' });
          renderNight();
        } catch (err) {
          say('#rh-status', err.message);
        }
      }),
    );
  if (r.conversationId) acts.append(btn(t('Open the chat'), 'ghost small', () => openChat(r.conversationId)));
  card.append(acts);
  return card;
}

function renderNight() {
  const box = $('#rh-runs');
  if (!box || !night) return;
  box.replaceChildren(...(night.runs.length ? night.runs.map(runCard) : [el('p', 'muted empty', t('No overnight runs yet. Make one below, or ask her in a coding chat (“run the tests and the build tonight”).'))]));
  const l = night.limits;
  if ($('#rh-cores') && document.activeElement?.closest?.('.rh-limits') == null) {
    $('#rh-cores').value = l.cores;
    $('#rh-cpu').value = l.cpuStopPct;
    $('#rh-defusd').value = l.maxUsd;
    $('#rh-reportat').value = l.reportAt;
  }
  renderReport();
}

function renderReport() {
  const box = $('#rh-report');
  if (!box || !night) return;
  const r = night.reports[0];
  if (!r) {
    box.replaceChildren(el('p', 'muted empty', t('No morning report yet. After a night with runs or picture batches, it comes at the time under Overnight → Limits.')));
    return;
  }
  const out = [el('h3', '', t('Morning report, {day}', { day: r.day }))];
  const ul = el('ul', 'rh-report');
  for (const l of r.lines) {
    const li = el('li', `rh-${l.status}`);
    if (l.kind === 'batch') li.textContent = t('Pictures “{title}”: {done} of {total} made', { title: l.title, done: l.done, total: l.total });
    else {
      const bits = [`“${l.title}”`, STATUS()[l.status] ?? l.status, l.total === 1 ? t('{done} of 1 step', { done: l.done }) : t('{done} of {total} steps', { done: l.done, total: l.total })];
      if (l.why) bits.push(WHY()[l.why] ?? l.why);
      if (l.failed) bits.push(t('failed: {steps}', { steps: l.failed }));
      if (l.next && l.status !== 'done') bits.push(t('next: {step}', { step: l.next }));
      li.textContent = bits.join(' · ');
    }
    if (l.usd) li.append(el('span', 'muted', ` · $${Number(l.usd).toFixed(2)}`));
    ul.append(li);
  }
  out.push(ul);
  if (night.reports.length > 1) {
    const d = document.createElement('details');
    d.append(el('summary', 'small', t('Earlier reports')));
    for (const old of night.reports.slice(1)) d.append(el('p', 'small', `${old.day}: ${old.lines.length === 1 ? t('1 line') : t('{n} lines', { n: old.lines.length })}`));
    out.push(d);
  }
  box.replaceChildren(...out);
}

async function load() {
  const request = ++loadSequence;
  try {
    const result = await Promise.all([api('/phone-hub'), api('/overnight')]);
    if (request !== loadSequence) return;
    [hub, night] = result;
    say('#rh-status', '');
  } catch (err) {
    if (request === loadSequence) say('#rh-status', err.message);
    return;
  }
  renderWait();
  renderBuilds();
  renderNight();
  const n = hub.cards.length;
  const b = document.querySelector('#runs .rh-tab[data-tab="wait"]');
  if (b) b.textContent = n ? t('Waiting for you ({n})', { n }) : t('Waiting for you');
}

export async function openRuns(which) {
  const d = $('#runs');
  if (!d) return;
  ctx.openPage();
  if (which) showTab(which);
  else showTab(tab);
  await load();
  if (d.hidden) return;
  clearInterval(timer);
  // While it is open: fresh every 15 seconds (a phone left on this page sees new cards).
  timer = setInterval(() => (!d.hidden ? void load() : clearInterval(timer)), 15_000);
}

/** A server event that may change what is shown (an approval, a job): refresh if it is open. */
export function runsEvent() {
  if ($('#runs')?.matches(':not([hidden])')) void load();
}

export function initRuns(o = {}) {
  ctx = { ...ctx, ...o };
  $('#open-runs')?.addEventListener('click', () => {
    o.closeSidebar?.();
    ctx.navigate(tab);
    void openRuns();
  });
  for (const b of document.querySelectorAll('#runs .rh-tab')) b.addEventListener('click', () => {
    showTab(b.dataset.tab);
    ctx.navigate(tab);
  });
  $('#runs')?.addEventListener('workspaceclose', () => {
    loadSequence++;
    clearInterval(timer);
  });
  $('#rh-create')?.addEventListener('click', async () => {
    const steps = $('#rh-steps').value.split('\n').map((x) => x.trim()).filter(Boolean).map((command) => ({ command }));
    if (!steps.length) return say('#rh-status', t('Write at least one command.'));
    const usd = $('#rh-maxusd').value;
    try {
      night = await api('/overnight', { method: 'POST', body: { title: $('#rh-title').value.trim(), workspace: $('#rh-ws').value.trim() || 'main', steps, now: $('#rh-now').checked, stopOnFail: $('#rh-stopfail').checked, ...(usd !== '' ? { maxUsd: Number(usd) } : {}) } });
      $('#rh-title').value = '';
      $('#rh-steps').value = '';
      say('#rh-status', $('#rh-now').checked ? t('Made. It starts within a minute.') : t('Made. It starts in your quiet hours.'));
      renderNight();
    } catch (err) {
      say('#rh-status', err.message);
    }
  });
  $('#rh-limits-save')?.addEventListener('click', async () => {
    try {
      await api('/settings', { method: 'PUT', body: { overnight: { cores: Number($('#rh-cores').value), cpuStopPct: Number($('#rh-cpu').value), maxUsd: Number($('#rh-defusd').value), reportAt: $('#rh-reportat').value || '07:00' } } });
      say('#rh-status', t('Saved.'));
      await load();
    } catch (err) {
      say('#rh-status', err.message);
    }
  });
}

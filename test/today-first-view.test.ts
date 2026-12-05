import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';
import { el, FakeEvent, hookWebIdentity, installFakeDom } from './helpers/fake-dom.ts';

hookWebIdentity();
const { initToday, nowSummary, reloadParts, renderNow, renderToday } = await import(pathToFileURL(join(ROOT, 'web', 'today.js')).href);
const now = new Date(2026, 11, 5, 10).getTime();
const date = (hours: number) => new Date(2026, 11, 5, hours).toISOString();

test('Today shows real pending approvals and background work beside the next calendar entries', () => {
  const waiting = { approvalId: 'pending', summary: 'Prepare the draft' };
  const job = { label: 'Compile the fixture' };
  const team = { goal: 'Check fixtures', status: 'running' };
  const summary = nowSummary({
    needs: { approvals: [waiting], devices: [{ label: 'Fixture phone' }] },
    jobs: [job],
    work: { team: [{ goal: 'Team on hold', status: 'waiting' }, team], runs: { total: 8 } },
    calendar: { events: [{ title: 'Review notes', start: date(13), end: date(14) }, { title: 'Breakfast', start: date(8), end: date(9) }] },
    agenda: { tasks: [], reminders: [{ text: 'Send agenda', dueAt: date(11) }, { text: 'Pack bag', dueAt: date(15) }] },
  }, now);
  assert.equal(summary.approvalCount, 1);
  assert.deepEqual(summary.activeJobs, [job]);
  assert.deepEqual(summary.activeTeams, [team]);
  assert.deepEqual(summary.agenda.map(({ kind, title }: { kind: string; title: string }) => [kind, title]), [['reminder', 'Send agenda'], ['event', 'Review notes']]);
});

test('Today distinguishes confirmed empty activity from unavailable approval data and previews all-day events', () => {
  const calendar = { events: [{ title: 'Workshop', allDay: true, start: date(0) }] };
  const quiet = nowSummary({ needs: { approvals: [] }, jobs: [], calendar }, now);
  assert.equal(quiet.approvalCount, 0);
  assert.deepEqual(quiet.activeJobs, []);
  assert.deepEqual(quiet.activeTeams, []);
  assert.deepEqual(quiet.agenda.map(({ title, allDay }: { title: string; allDay: boolean }) => [title, allDay]), [['Workshop', true]]);
  assert.equal(nowSummary({ needs: { approvals: [] }, parts: { needs: { error: 'Unavailable' } } }, now).approvalCount, null);
  assert.equal(nowSummary({}, now).approvalCount, null);
});

test('Today offers keyboard links to existing review screens and keeps focus across a live refresh', (t) => {
  const { document: doc, restore } = installFakeDom();
  t.after(restore);
  t.mock.method(Date, 'now', () => now);
  const header = el(doc, 'h2', { id: 'td-now-h' }, 'Now');
  const list = el(doc, 'ul', { id: 'td-now-list' });
  doc.body.append(el(doc, 'section', { id: 'td-now' }, header, el(doc, 'span', { id: 'td-now-date' }), list));
  const data = {
    needs: { approvals: [{ title: 'Approve fixture' }] },
    jobs: [{ id: 7, label: 'Compile the fixture' }],
    calendar: { events: [{ id: 5, title: 'Review notes', start: date(12) }] },
    agenda: { tasks: [], reminders: [{ id: 6, text: 'Send agenda', dueAt: date(11) }] },
  };

  renderNow(data);
  const approval = doc.querySelector('.td-now-status a');
  assert.equal(approval?.getAttribute('href'), '#view=runs');
  assert.match(approval?.textContent ?? '', /Approvals.*1.*Approve fixture/);
  assert.deepEqual(doc.querySelectorAll('.td-now-status a').map((link) => link.getAttribute('href')), ['#view=runs', '#view=runs:builds']);
  assert.deepEqual(list.querySelectorAll('a').map((link) => link.getAttribute('href')), ['#view=planner', '#view=calendar']);
  approval?.focus();

  renderNow(data);
  assert.equal(doc.activeElement?.getAttribute('href'), '#view=runs');
  renderNow({ ...data, needs: { approvals: [] } });
  assert.equal(doc.activeElement, header);
  assert.match(doc.querySelector('.td-now-status')?.textContent ?? '', /Nothing waits for your OK/);
});

test('Today records the return route for its links and preserves modified browser clicks', (t) => {
  const changes: unknown[][] = [];
  const dispatched: string[] = [];
  const { document: doc, restore } = installFakeDom({
    history: {
      state: null,
      replaceState: (...args: unknown[]) => changes.push(['replace', ...args]),
      pushState: (...args: unknown[]) => changes.push(['push', ...args]),
    },
    dispatchEvent: (event: FakeEvent) => dispatched.push(event.type),
  });
  t.after(restore);
  doc.body.append(el(doc, 'section', { id: 'td-now' }, el(doc, 'h2', { id: 'td-now-h' }, 'Now'), el(doc, 'span', { id: 'td-now-date' }), el(doc, 'ul', { id: 'td-now-list' })));
  renderNow({ needs: { approvals: [{ title: 'Approve fixture' }] }, jobs: [] });
  const approval = doc.querySelector('.td-now-status a')!;
  const newTab = Object.assign(new FakeEvent('click'), { button: 0, ctrlKey: true });
  approval.dispatchEvent(newTab);
  assert.equal(newTab.defaultPrevented, false);
  assert.deepEqual(changes, []);

  const click = Object.assign(new FakeEvent('click'), { button: 0 });
  approval.dispatchEvent(click);
  assert.equal(click.defaultPrevented, true);
  assert.deepEqual(changes, [['replace', { todayNow: true }, '', '#view=today'], ['push', { todayNow: true, workspaceReturn: '#view=today' }, '', '#view=runs']]);
  assert.deepEqual(dispatched, ['hashchange']);
});

test('a partial Today refresh removes a finished team and a disconnected calendar from Now', async (t) => {
  const { document: doc, restore } = installFakeDom();
  t.after(restore);
  t.mock.method(Date, 'now', () => now);
  const list = el(doc, 'ul', { id: 'td-now-list' });
  doc.body.append(el(doc, 'section', { id: 'td-now' }, el(doc, 'h2', { id: 'td-now-h' }, 'Now'), el(doc, 'span', { id: 'td-now-date' }), list));
  const fmt = { fmtDue: (s: string) => s, inDaysWords: (n: number) => String(n) };
  const part = { at: date(10) };
  initToday({ fmt, api: async () => ({ jobs: [], parts: { day: part }, agenda: { reminders: [{ id: 4, text: 'Send the agenda', dueAt: date(11) }], tasks: [] } }) });
  renderToday({ jobs: [], parts: { day: part, work: part }, work: { team: [{ goal: 'Run the fixtures', status: 'running' }] }, calendar: { events: [{ id: '4', title: 'Workshop', start: date(13) }] } }, fmt);
  assert.match(doc.querySelector('.td-now-status-work')?.textContent ?? '', /Run the fixtures/);
  assert.match(list.textContent, /Workshop/);

  await reloadParts(['work', 'day']);

  assert.match(doc.querySelector('.td-now-status-work')?.textContent ?? '', /Nothing running\./);
  assert.match(list.textContent, /Send the agenda/);
  assert.doesNotMatch(list.textContent, /Workshop/);
});

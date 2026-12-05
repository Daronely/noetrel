import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../web/runhub.js', import.meta.url), 'utf8')
  .replace("import { t } from './naming.js';", 'const t = (text, values = {}) => text.replace(/\\{(\\w+)\\}/g, (_, key) => values[key]);')
  .replace(/^import .* from '\.\/track-kit\.js';$/m, '');
const runhub = () => import(`data:text/javascript;base64,${Buffer.from(source).toString('base64')}`);

test('Runs distinguishes active work, recent work and GPU queue reasons', async () => {
  const { buildActivity } = await runhub();
  const hub = {
    jobs: [{ label: 'Build docs', status: 'running' }, { label: 'Tests', status: 'budget' }],
    overnight: [{ id: 4, title: 'Night check', status: 'waiting', done: 1, total: 3 }],
    gpu: [{ label: 'Image', state: 'waiting-host', why: 'vram' }, { label: 'Earlier image', state: 'timeout' }, { label: 'Removed', state: 'dismissed' }],
  };
  const { active, recent } = buildActivity(hub);
  assert.deepEqual(active.map((row: { status: string }) => row.status), ['Running', 'Waiting to start', 'Waiting for the GPU host']);
  assert.equal(active[2].detail, 'Too little free graphics memory');
  assert.deepEqual(recent.map((row: { status: string }) => row.status), ['Stopped at its budget', 'Stopped at the time limit']);
  assert.equal(active[1].detail, ''); // The phone summary gives a checkpoint, not the number of successful steps.
  const detailed = buildActivity(hub, [{ id: 4, results: [{ status: 'failed' }] }]);
  assert.equal(detailed.active[1].detail, '0 of 3 steps');
});

test('Overnight distinguishes a live retry, its queued checkpoint and steps that never ran', async () => {
  const { stepActivity } = await runhub();
  const results = [{ i: 0, status: 'ok' }, { i: 1, status: 'failed', tail: 'Example output' }];
  const run = { status: 'running', next: 1, jobId: 9, steps: [{}, {}, {}], results };
  assert.deepEqual(stepActivity(run).map((step: { status: string }) => step.status), ['Done', 'Running', 'Not started']);
  assert.equal(stepActivity(run)[1].current, true);
  assert.equal(stepActivity({ ...run, jobId: null })[1].status, 'Queued');
  assert.equal(stepActivity({ ...run, status: 'failed', jobId: null })[1].status, 'Failed');
  assert.equal(stepActivity({ ...run, status: 'failed', jobId: null })[1].result.tail, 'Example output');
  assert.equal(stepActivity({ ...run, status: 'failed', jobId: null })[1].current, false);
});

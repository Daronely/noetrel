import assert from 'node:assert/strict';
import { test } from 'node:test';

const captureUrl = new URL('../web/av-capture.js', import.meta.url).href;
const newCapture = async (factory: () => unknown) => (await import(captureUrl)).createAvCapture(factory);

function fixture() {
  let trackStops = 0;
  let finish = () => {};
  const track = { stop() { trackStops++; }, addEventListener() {} };
  const stream = { getTracks: () => [track] };
  const device = {
    state: 'inactive', mimeType: 'video/webm',
    ondataavailable: (_event: { data: Blob }) => {}, onstop: () => {},
    start() { this.state = 'recording'; },
    stop() { this.state = 'inactive'; finish = () => { this.ondataavailable({ data: new Blob(['sample']) }); this.onstop(); }; },
  };
  return { stream, device, finish: () => finish(), trackStops: () => trackStops };
}

test('leaving cannot keep a recording when permission resolves after the page has closed', async () => {
  const f = fixture();
  const capture = await newCapture(() => f.device);
  let grant = (_stream: typeof f.stream) => {};
  const starting = capture.start({ source: () => new Promise((resolve) => { grant = resolve; }), keep: () => assert.fail('closed workspace must discard') });
  capture.stop();
  grant(f.stream);
  await starting;
  assert.equal(f.trackStops(), 1);
  assert.equal(f.device.state, 'inactive');
});

test('only explicit Stop and keep stores the media', async () => {
  const f = fixture();
  const capture = await newCapture(() => f.device);
  const kept: Blob[] = [];
  const start = () => capture.start({ source: async () => f.stream, keep: (blob: Blob) => kept.push(blob) });
  await start();
  capture.stop();
  f.finish();
  assert.equal(kept.length, 0);
  await start();
  capture.stop(true);
  f.finish();
  assert.equal(await kept[0]?.text(), 'sample');
});

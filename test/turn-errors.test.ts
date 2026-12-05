// Fred fix B (shelton runs 147/148): beam:cloud through "Ollama on this computer" answered
// (ok:true, 273 and 219 tokens out) with only its private reasoning, no words and no tool call.
// The turn ended as "The model returned an empty reply." with no saved notice and no log line.
// Every turn error is now logged (class + redacted message) and saved as a notice with Try again
// and Report it; a reasoning-only / think-tags-only / tool-call-as-text answer gets one more go.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { markSlow, runTurn, type ChatEvent } from '../src/chat.ts';
import { Log, logOptions } from '../src/log.ts';
import { OpenAICompatibleProvider } from '../src/providers/openai-compatible.ts';
import type { ProviderConfig, StreamEvent } from '../src/providers/types.ts';
import { RunStore } from '../src/runs.ts';
import { call, listen, makeApp, tempDir, text, type TestApp } from './helpers.ts';

const OLLAMA: ProviderConfig = { id: 'ollama-local', label: 'Ollama on this computer', kind: 'openai-compatible', baseUrl: 'http://127.0.0.1:9/v1', defaultModel: 'beam:cloud' };

function setup(t: { after: (fn: () => void) => void }) {
  const { dir, cleanup } = tempDir();
  const clock = { now: new Date('2026-11-12T08:06:08Z') };
  const app: TestApp = makeApp(dir, clock);
  app.settings.update({ providers: [OLLAMA], defaultProviderId: OLLAMA.id, defaultModel: OLLAMA.defaultModel, ownerName: 'Fred', disclosureAcceptedAt: clock.now.toISOString() } as never);
  t.after(() => {
    app.store.close();
    cleanup();
  });
  return app;
}

async function drain(gen: AsyncGenerator<ChatEvent>): Promise<ChatEvent[]> {
  const out: ChatEvent[] = [];
  for await (const ev of gen) out.push(ev);
  return out;
}

/** Captures console.warn / console.error lines while fn runs. */
async function logged<T>(fn: () => Promise<T>): Promise<{ value: T; lines: string[] }> {
  const lines: string[] = [];
  const w = console.warn;
  const e = console.error;
  console.warn = (...a: unknown[]) => void lines.push(a.map(String).join(' '));
  console.error = (...a: unknown[]) => void lines.push(a.map(String).join(' '));
  try {
    return { value: await fn(), lines };
  } finally {
    console.warn = w;
    console.error = e;
  }
}

const reasoningOnly = (chars: number): StreamEvent[] => [{ type: 'reasoning', chars }, { type: 'usage', input: 16915, output: 219 }];

test('B: a reasoning-only answer (beam:cloud) gets one more go with a plain note, and her reply is saved', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  app.script.push(reasoningOnly(900), text('No coding needed: it is in Settings → Connections.'));
  const evs = await drain(runTurn(app, conv.id, 'Is this a tool that I can enable for you to do this?'));
  assert.ok(!evs.some((e) => e.type === 'error'), JSON.stringify(evs.filter((e) => e.type === 'error')));
  assert.ok(evs.some((e) => e.type === 'done'));
  assert.equal(app.requests.length, 2);
  const last = app.requests[1].messages.at(-1);
  assert.equal(last?.role, 'user');
  assert.match(String(last?.content), /no words/i);
  assert.equal(app.requests[1].reasoning, 'none', 'the second go asks for no thinking');
  const msgs = app.store.messages(conv.id);
  assert.ok(msgs.some((m) => m.role === 'assistant' && /Settings → Connections/.test(m.content)));
});

test('B: twice empty: the error is logged with its class, saved as a notice with the error, and the event carries its id', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  app.script.push(reasoningOnly(900), reasoningOnly(700));
  const { value: evs, lines } = await logged(() => drain(runTurn(app, conv.id, 'Is this a tool that I can enable?')));
  const err = evs.find((e) => e.type === 'error') as Extract<ChatEvent, { type: 'error' }> | undefined;
  assert.ok(err, 'an error event');
  assert.match(err.message, /only its private reasoning|no words/i);
  assert.ok(typeof err.messageId === 'number' && err.messageId > 0, 'the saved notice id rides on the event');
  const notice = app.store.messages(conv.id).find((m) => m.id === err.messageId);
  assert.equal(notice?.role, 'notice');
  assert.ok(notice?.content.startsWith('turnerror:'), notice?.content);
  assert.equal((notice?.meta as { errorClass?: string })?.errorClass, 'EmptyReply');
  const line = lines.find((l) => /turn error/.test(l));
  assert.ok(line, `logged: ${lines.join(' | ')}`);
  assert.match(line, /EmptyReply/);
  assert.match(line, /beam:cloud/);
});

test('B: a reply that is only <think>…</think> counts as empty (one more go), and think tags never stay in a saved reply', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  app.script.push(text('<think>The user asks whether', ' I can do it.</think>'), text('<think>short</think>Yes: turn it on in Settings.'));
  const evs = await drain(runTurn(app, conv.id, 'Can you?'));
  assert.ok(!evs.some((e) => e.type === 'error'));
  assert.equal(app.requests.length, 2);
  const saved = app.store.messages(conv.id).filter((m) => m.role === 'assistant' && m.content.trim());
  assert.equal(saved.length, 1);
  assert.equal(saved[0].content, 'Yes: turn it on in Settings.');
});

test('B: a tool call written as text (JSON) for an offered tool runs as a real call', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  const ran: unknown[] = [];
  app.tools.add({ spec: { name: 'look_up', description: 'Look something up.', parameters: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] } }, defaultPermission: 'auto', source: 'built-in', summarize: () => 'look up', run: async (args: unknown) => (ran.push(args), 'found it') } as never);
  app.script.push(text('```json\n{"name": "look_up", "arguments": {"query": "browser extensions"}}\n```'), text('Here is what I found.'));
  const evs = await drain(runTurn(app, conv.id, 'look it up'));
  assert.deepEqual(ran, [{ query: 'browser extensions' }]);
  assert.ok(evs.some((e) => e.type === 'tool_call' && e.name === 'look_up'), JSON.stringify(evs.map((e) => e.type)));
  assert.ok(!app.store.messages(conv.id).some((m) => m.role === 'assistant' && m.content.includes('"arguments"')), 'the JSON is not saved as her words');
});

test('B: JSON text naming a tool she was not offered stays her words (never runs)', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  app.script.push(text('{"name": "rm_everything", "arguments": {}}'));
  const evs = await drain(runTurn(app, conv.id, 'show me json'));
  assert.ok(!evs.some((e) => e.type === 'tool_call'));
  assert.ok(app.store.messages(conv.id).some((m) => m.role === 'assistant' && m.content.includes('rm_everything')));
});

test('B: a provider failure is logged and saved as a notice too (never silent)', async (t) => {
  const app = setup(t);
  const conv = app.store.createConversation();
  app.providerFactory = (config) => ({
    config,
    listModels: async () => [],
    // eslint-disable-next-line require-yield
    async *stream() {
      throw new Error('upstream said 500 with key sk-abcdefghijklmnop1234');
    },
  });
  const { value: evs, lines } = await logged(() => drain(runTurn(app, conv.id, 'hi')));
  const err = evs.find((e) => e.type === 'error') as Extract<ChatEvent, { type: 'error' }> | undefined;
  assert.ok(err?.messageId);
  const line = lines.find((l) => /turn error/.test(l));
  assert.ok(line);
  assert.match(line, /Error: upstream said 500/);
  assert.doesNotMatch(line, /sk-abcdefghijklmnop1234/, 'redacted');
});

test('the slow model notice cancels its timer when the first stream read rejects', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const schedule = t.mock.method(globalThis, 'setTimeout');
  const cancel = t.mock.method(globalThis, 'clearTimeout');
  const error = new Error('synthetic first read failure');
  const source: AsyncIterable<never> = {
    [Symbol.asyncIterator]: () => ({ next: async () => { throw error; } }),
  };

  await assert.rejects(markSlow(source, 90_000).next(), (err) => err === error);

  const timer = schedule.mock.calls.find((entry) => entry.arguments[1] === 90_000)?.result;
  assert.ok(timer);
  assert.ok(cancel.mock.calls.some((entry) => entry.arguments[0] === timer), 'the rejected read leaves no slow-notice timer armed');
});

for (const hook of ['caller', 'plugin', 'cancelled caller'] as const) {
  const stopped = hook === 'cancelled caller';
  test(`a failing ${hook} after-tool hook leaves the saved result visible and the turn ${stopped ? 'stops' : 'continues'}`, async (t) => {
    const app = setup(t);
    const conv = app.store.createConversation();
    const runs = app.runs = new RunStore(app.store.db, app.now);
    const controller = new AbortController();
    const hookError = new Error('synthetic private hook details');
    let executions = 0;
    let hookAttempts = 0;
    const fail = () => {
      hookAttempts++;
      if (stopped) controller.abort();
      throw hookError;
    };
    if (hook === 'plugin') {
      app.plugins = {
        companionId: 'main',
        scrub: (value) => value,
        log: () => {},
        withHook: (point) => point === 'tool.after' ? fail() : [],
      };
    }
    app.tools.add({
      spec: { name: 'save_fixture', description: 'Saves a fixture.', parameters: { type: 'object', properties: {} } },
      defaultPermission: 'auto', source: 'built-in', summarize: () => 'Save fixture',
      run: async () => { executions++; return 'Fixture was saved.'; },
    });
    app.script.push([call('save-1', 'save_fixture', {})], text('The fixture is ready.'));
    const events: ChatEvent[] = [];
    const { value: failure, lines } = await logged(async () => {
      try {
        for await (const event of runTurn(app, conv.id, 'Save the fixture.', controller.signal, hook === 'plugin' ? {} : { hooks: { afterTool: fail } })) events.push(event);
      } catch (err) {
        return err;
      }
    });
    assert.equal(executions, 1);
    assert.equal(hookAttempts, 1);
    const saved = app.store.messages(conv.id).filter((message) => message.role === 'tool');
    assert.deepEqual(saved.map((message) => message.content), ['Fixture was saved.']);
    const resultEvents = events.filter((event) => event.type === 'tool_result');
    assert.deepEqual(resultEvents.map((event) => [event.id, event.status, event.output]), [['save-1', 'ok', saved[0]!.content]], 'the saved tool result also reaches the live stream');
    assert.equal(failure, undefined);
    assert.equal(events.some((event) => event.type === 'done'), !stopped);
    assert.deepEqual(events.flatMap((event) => event.type === 'error' ? [event.message] : []), stopped ? ['Stopped.'] : []);
    assert.equal(app.requests.length, stopped ? 1 : 2);
    if (!stopped) assert.ok(app.requests[1]!.messages.some((message) => message.role === 'tool' && message.content === saved[0]!.content));
    const [run] = runs.list({ conversationId: conv.id });
    assert.equal(run?.status, stopped ? 'stopped' : 'ok');
    assert.deepEqual(runs.steps(run!.id).flatMap((step) => step.tools.map((tool) => tool.messageId)), [saved[0]!.id]);
    if (!stopped) assert.ok(lines.some((line) => line.includes('after-tool') && line.includes('failed')));
    assert.ok(lines.every((line) => !line.includes(hookError.message)));
  });
}

test('debug log times the saved tool result and after-tool hooks without their content', async (t) => {
  const app = setup(t);
  app.log = new Log(app.dataDir, app.redactor.redact.bind(app.redactor), app.now, logOptions({ SARA_LOG_LEVEL: 'debug' }));
  app.plugins = { companionId: 'main', withHook: () => [], log: () => {}, scrub: (value) => value };
  const lines: string[] = [];
  t.mock.method(console, 'debug', (line: string) => { lines.push(line); });
  const conv = app.store.createConversation();
  app.tools.add({
    spec: { name: 'save_fixture', description: 'Saves a fixture.', parameters: { type: 'object', properties: {} } },
    defaultPermission: 'auto', source: 'built-in', summarize: () => 'Save fixture',
    run: async () => 'private synthetic tool output',
  });
  app.script.push([call('private-synthetic-call-id', 'save_fixture', {})], text('The fixture is ready.'));
  await drain(runTurn(app, conv.id, 'private synthetic prompt'));
  const stages = lines.filter((line) => /(?:tool result saved|after-tool hooks finished|plugin after-tool reporting finished)/.test(line));
  assert.equal(stages.length, 3);
  assert.match(stages[0]!, /^turn [\w-]{8}: tool result saved in \d+\.\d+ ms$/);
  assert.match(stages[1]!, /^turn [\w-]{8}: after-tool hooks finished in \d+\.\d+ ms$/);
  assert.match(stages[2]!, /^turn [\w-]{8}: plugin after-tool reporting finished in \d+\.\d+ ms$/);
  assert.ok(lines.every((line) => !line.includes('private synthetic') && !line.includes('private-synthetic')));
});

test('B: the OpenAI-compatible stream reports reasoning-only answers (Ollama "reasoning" / "reasoning_content")', async (t) => {
  const { server, url } = await listen((_req, res) => {
    res.writeHead(200, { 'content-type': 'text/event-stream' });
    res.write('data: {"choices":[{"delta":{"role":"assistant","content":"","reasoning":"The user is asking"},"finish_reason":null}]}\n\n');
    res.write('data: {"choices":[{"delta":{"content":"","reasoning_content":" whether Fred can"},"finish_reason":null}]}\n\n');
    res.write('data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n');
    res.write('data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":219}}\n\n');
    res.end('data: [DONE]\n\n');
  });
  t.after(() => server.close());
  const p = new OpenAICompatibleProvider({ id: 'x', label: 'X', kind: 'openai-compatible', baseUrl: `${url}/v1`, defaultModel: 'beam:cloud' });
  const evs: StreamEvent[] = [];
  for await (const ev of p.stream({ model: 'beam:cloud', messages: [{ role: 'user', content: 'hi' }] })) evs.push(ev);
  const r = evs.find((e) => e.type === 'reasoning') as Extract<StreamEvent, { type: 'reasoning' }> | undefined;
  assert.equal(r?.chars, 'The user is asking whether Fred can'.length);
  assert.ok(!evs.some((e) => e.type === 'text'), 'reasoning never becomes her words');
});

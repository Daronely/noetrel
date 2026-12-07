import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { normalizeViewTicketTarget, ViewTicketStore } from '../src/view-ticket.ts';
import { parseStandardRateLimitHeaders } from '../src/quota.ts';

describe('view-ticket (authenticated Open in a new tab)', () => {
  it('allows only read-only document/file viewer paths', () => {
    assert.equal(normalizeViewTicketTarget('/api/library/made/doc-1/view?c=conv1'), '/api/library/made/doc-1/view?c=conv1');
    assert.equal(normalizeViewTicketTarget('/api/library/made/doc-1/file?inline=1#page=2'), '/api/library/made/doc-1/file?inline=1');
    assert.equal(normalizeViewTicketTarget('/api/library/42/view'), '/api/library/42/view');
    assert.equal(normalizeViewTicketTarget('/api/files/f99/view?c=abc'), '/api/files/f99/view?c=abc');
    assert.equal(normalizeViewTicketTarget('/api/workspaces/main/view?path=report.pdf'), '/api/workspaces/main/view?path=report.pdf');

    // Disallowed endpoints & traversal attempts
    assert.equal(normalizeViewTicketTarget('/api/settings'), null);
    assert.equal(normalizeViewTicketTarget('/api/backups'), null);
    assert.equal(normalizeViewTicketTarget('/api/library/made/doc-1/net'), null);
    assert.equal(normalizeViewTicketTarget('/api/files/../settings'), null);
    assert.equal(normalizeViewTicketTarget('https://evil.example/api/files/1'), null);
    assert.equal(normalizeViewTicketTarget('//evil.example/api/files/1'), null);
  });

  it('issues, verifies, scopes, and expires tickets cleanly', () => {
    const store = new ViewTicketStore();
    const now = 1_700_000_000_000;
    const issued = store.issue('/api/library/made/doc-1/file?inline=1#page=3', 'owner', 60_000, now);
    assert.ok(issued);
    assert.match(issued.token, /^[a-f0-9]{32}$/);
    assert.ok(issued.url.includes(`vt=${issued.token}`));
    assert.ok(issued.url.endsWith('#page=3'));

    // Valid for exact path & scope within TTL (including repeated PDF range requests)
    assert.equal(store.verify(issued.token, issued.url, 'owner', now + 10_000), true);
    assert.equal(store.verify(issued.token, issued.url, 'owner', now + 30_000), true);

    // Rejected for wrong path, wrong query, wrong scope, or after TTL
    assert.equal(store.verify(issued.token, `/api/library/made/doc-2/file?inline=1&vt=${issued.token}`, 'owner', now + 10_000), false);
    assert.equal(store.verify(issued.token, `/api/library/made/doc-1/file?vt=${issued.token}`, 'owner', now + 10_000), false);
    assert.equal(store.verify(issued.token, issued.url, 'member-2', now + 10_000), false);
    assert.equal(store.verify(issued.token, issued.url, 'owner', now + 60_001), false);
  });

  it('wires web/open-tab.js into app.js and doc-card.js', () => {
    const appJs = readFileSync('web/app.js', 'utf8');
    const docCardJs = readFileSync('web/doc-card.js', 'utf8');
    const openTabJs = readFileSync('web/open-tab.js', 'utf8');
    assert.ok(appJs.includes('initAuthedTabLinks'));
    assert.ok(docCardJs.includes('openAuthedTab'));
    assert.ok(openTabJs.includes('/api/view-ticket'));
  });

  it('parses standard anthropic-ratelimit and x-ratelimit headers into quota windows', () => {
    const now = 1_700_000_000_000;
    const w1 = parseStandardRateLimitHeaders({
      'anthropic-ratelimit-tokens-limit': '100000',
      'anthropic-ratelimit-tokens-remaining': '25000',
      'anthropic-ratelimit-tokens-reset': new Date(now + 60_000).toISOString(),
    }, now);
    assert.equal(w1.length, 1);
    assert.equal(w1[0]!.id, 'session');
    assert.equal(w1[0]!.usedPercent, 75);
    assert.equal(w1[0]!.resetsAt, now + 60_000);

    const w2 = parseStandardRateLimitHeaders({
      'x-ratelimit-limit-requests': '200',
      'x-ratelimit-remaining-requests': '100',
      'x-ratelimit-reset-requests': '1m30s',
    }, now);
    assert.equal(w2.length, 1);
    assert.equal(w2[0]!.id, 'plan');
    assert.equal(w2[0]!.usedPercent, 50);
    assert.equal(w2[0]!.resetsAt, now + 90_000);
  });
});

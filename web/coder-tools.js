// 4.5.2: Coder workstation power tools:
//   1. Slash commands in the composer (/diff, /test, /fix, /review, /commit) with autocomplete
//   2. @file fuzzy workspace file picker (GET /api/workspaces/:ws/files?q=...)
//   3. Clickable live Git branch & dirty-file chip + inline Diff/Commit drawer
//   4. 1-click "Fix this failure" button on failed command/test receipt cards
//   5. Model performance scorecard table in Settings → Usage (GET /api/models/scorecard)
import { t } from './naming.js';

export const CODER_SLASH_COMMANDS = [
  { cmd: '/diff', desc: () => t('Inspect uncommitted git changes'), prompt: 'Summarize and inspect my uncommitted git changes in this workspace.' },
  { cmd: '/test', desc: () => t('Run the project test suite'), prompt: 'Run the project test suite and report any failures.' },
  { cmd: '/fix', desc: () => t('Diagnose and fix the last failure'), prompt: 'Diagnose and fix the most recent build or test failure, then re-run to verify.' },
  { cmd: '/review', desc: () => t('Review current diff for bugs and security'), prompt: 'Review my uncommitted git diff for bugs, security issues, and edge cases.' },
  { cmd: '/commit', desc: () => t('Draft a commit message and ask to commit'), prompt: 'Draft a concise commit message for my uncommitted changes and ask for approval to commit.' },
];

/** Expands a leading coder slash command (e.g. "/test" or "/fix auth") into a full prompt, or null if not one. */
export function expandCoderSlash(text) {
  const s = String(text ?? '').trim();
  if (!s.startsWith('/')) return null;
  const sp = s.indexOf(' ');
  const head = (sp < 0 ? s : s.slice(0, sp)).toLowerCase();
  const rest = sp < 0 ? '' : s.slice(sp + 1).trim();
  const hit = CODER_SLASH_COMMANDS.find((c) => c.cmd === head);
  if (!hit) return null;
  return rest ? `${hit.prompt} Focus on: ${rest}` : hit.prompt;
}

const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text !== undefined) n.textContent = text;
  return n;
};

let wired = false;

export function initCoderTools({ getWorkspace, getInput, sendText } = {}) {
  if (wired || typeof document === 'undefined') return;
  wired = true;
  const input = typeof getInput === 'function' ? getInput() : document.getElementById('input');
  if (!input) return;

  // --- 1 & 2. Composer autocomplete popup (/slash commands & @file picker) ---
  const pop = el('div', 'coder-ac');
  pop.hidden = true;
  pop.setAttribute('role', 'listbox');
  const form = input.closest('form') || input.parentElement;
  form?.append(pop);

  let items = [];
  let activeIdx = 0;
  let mode = null; // 'slash' | 'file'
  let tokenStart = 0;
  let fileFetchId = 0;

  const hidePop = () => {
    pop.hidden = true;
    pop.replaceChildren();
    items = [];
    mode = null;
  };

  const renderPop = () => {
    if (!items.length) return hidePop();
    pop.replaceChildren();
    items.forEach((it, idx) => {
      const b = el('button', `coder-ac-item${idx === activeIdx ? ' active' : ''}`);
      b.type = 'button';
      b.setAttribute('role', 'option');
      b.append(el('span', 'coder-ac-main', it.label));
      if (it.sub) b.append(el('span', 'coder-ac-sub muted small', it.sub));
      b.addEventListener('mousedown', (e) => {
        e.preventDefault();
        pick(idx);
      });
      pop.append(b);
    });
    pop.hidden = false;
  };

  const pick = (idx) => {
    const it = items[idx];
    if (!it) return hidePop();
    if (mode === 'slash') {
      input.value = it.prompt;
    } else if (mode === 'file') {
      const cur = input.selectionStart ?? input.value.length;
      const before = input.value.slice(0, tokenStart);
      const after = input.value.slice(cur);
      input.value = `${before}@${it.label} ${after}`;
    }
    hidePop();
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.focus();
  };

  input.addEventListener('input', () => {
    const val = input.value;
    const pos = input.selectionStart ?? val.length;
    const head = val.slice(0, pos);
    // Slash commands at start of empty/leading composer
    const sm = /^(\/[a-z]*)$/i.exec(head);
    if (sm) {
      const q = sm[1].toLowerCase();
      const hits = CODER_SLASH_COMMANDS.filter((c) => c.cmd.startsWith(q));
      if (hits.length) {
        mode = 'slash';
        activeIdx = 0;
        items = hits.map((c) => ({ label: c.cmd, sub: c.desc(), prompt: c.prompt }));
        return renderPop();
      }
    }
    // @file workspace fuzzy picker
    const ws = typeof getWorkspace === 'function' ? getWorkspace() : null;
    const fm = /(?:^|\s)@([^\s@]{0,60})$/.exec(head);
    if (ws && fm) {
      const q = fm[1];
      tokenStart = pos - q.length - 1;
      const fid = ++fileFetchId;
      void fetch(`/api/workspaces/${encodeURIComponent(ws)}/files?q=${encodeURIComponent(q)}`, { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (fid !== fileFetchId) return;
          const files = Array.isArray(data?.files) ? data.files : [];
          if (!files.length) return hidePop();
          mode = 'file';
          activeIdx = 0;
          items = files.slice(0, 12).map((f) => ({ label: f, sub: '' }));
          renderPop();
        })
        .catch(() => {});
      return;
    }
    hidePop();
  });

  input.addEventListener('keydown', (e) => {
    if (pop.hidden || !items.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      activeIdx = (activeIdx + 1) % items.length;
      renderPop();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      activeIdx = (activeIdx - 1 + items.length) % items.length;
      renderPop();
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      e.preventDefault();
      pick(activeIdx);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      hidePop();
    }
  });

  input.addEventListener('blur', () => {
    setTimeout(hidePop, 150);
  });

  // --- 3. Live Git branch & dirty-file chip + Diff/Commit drawer ---
  const chip = el('button', 'ghost small coder-git-chip');
  chip.type = 'button';
  chip.id = 'coder-git-chip';
  chip.hidden = true;
  const drawer = el('dialog', 'coder-git-drawer');
  drawer.id = 'coder-git-drawer';
  document.body.append(drawer);

  let lastWs = '';
  let lastGit = null;

  const openGitDrawer = async () => {
    if (!lastWs || !lastGit) return;
    drawer.replaceChildren();
    const head = el('div', 'coder-git-head');
    head.append(el('strong', '', `${lastGit.branch} (${lastGit.dirty.length})`));
    const close = el('button', 'ghost small', t('Close'));
    close.type = 'button';
    close.addEventListener('click', () => drawer.close());
    head.append(close);
    const files = el('ul', 'coder-git-files');
    for (const line of lastGit.dirty) files.append(el('li', 'small', line));
    const pre = el('pre', 'coder-git-diff', t('Loading diff…'));
    const acts = el('div', 'coder-git-acts');
    const fillPrompt = (p) => {
      drawer.close();
      if (typeof sendText === 'function') sendText(p);
      else {
        input.value = p;
        input.dispatchEvent(new Event('input', { bubbles: true }));
        input.focus();
      }
    };
    const revBtn = el('button', 'ghost small', t('Review diff'));
    revBtn.type = 'button';
    revBtn.addEventListener('click', () => fillPrompt(CODER_SLASH_COMMANDS[3].prompt));
    const comBtn = el('button', 'button small', t('Commit changes'));
    comBtn.type = 'button';
    comBtn.addEventListener('click', () => fillPrompt(CODER_SLASH_COMMANDS[4].prompt));
    acts.append(revBtn, comBtn);
    drawer.append(head, files, pre, acts);
    drawer.showModal();
    try {
      const r = await fetch(`/api/workspaces/${encodeURIComponent(lastWs)}/diff`, { credentials: 'same-origin' });
      const d = r.ok ? await r.json() : null;
      pre.textContent = d?.diff?.trim() ? d.diff : t('No unstaged diff.');
    } catch {
      pre.textContent = t('Could not load diff.');
    }
  };
  chip.addEventListener('click', () => void openGitDrawer());

  const refreshGitChip = async () => {
    const ws = typeof getWorkspace === 'function' ? getWorkspace() : null;
    if (!ws) {
      chip.hidden = true;
      lastWs = '';
      lastGit = null;
      return;
    }
    const host = document.querySelector('#chat-head .chat-head-right, #chat-head, .chat-bar');
    if (host && !chip.parentElement) host.append(chip);
    try {
      const r = await fetch(`/api/workspaces/${encodeURIComponent(ws)}/git`, { credentials: 'same-origin' });
      const d = r.ok ? await r.json() : null;
      if (!d?.git) {
        chip.hidden = true;
        return;
      }
      lastWs = ws;
      lastGit = d.git;
      const n = d.git.dirty.length;
      chip.textContent = n ? `⎇ ${d.git.branch} · ${n}` : `⎇ ${d.git.branch}`;
      chip.title = d.note || d.git.branch;
      chip.hidden = false;
    } catch {
      chip.hidden = true;
    }
  };
  setInterval(() => void refreshGitChip(), 20_000);
  document.addEventListener('click', () => setTimeout(() => void refreshGitChip(), 400));

  // --- 4. 1-click "Fix this failure" on failed command/tool receipt cards ---
  const messagesEl = document.getElementById('messages');
  if (messagesEl && typeof MutationObserver === 'function') {
    const enhanceFailures = () => {
      for (const card of messagesEl.querySelectorAll('.tool-card.err, .receipt-err, [data-tool-status="error"]')) {
        if (card.querySelector('.coder-fix-btn')) continue;
        const b = el('button', 'ghost small coder-fix-btn', t('Fix this failure'));
        b.type = 'button';
        b.addEventListener('click', () => {
          const snippet = (card.textContent || '').trim().slice(0, 260);
          const p = `Fix this failure and re-run to verify:\n${snippet}`;
          if (typeof sendText === 'function') sendText(p);
          else {
            input.value = p;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
          }
        });
        card.append(b);
      }
    };
    new MutationObserver(enhanceFailures).observe(messagesEl, { childList: true, subtree: true });
  }

  // --- 5. Model Performance Scorecard inside Settings → Usage ---
  const settingsDlg = document.getElementById('settings');
  if (settingsDlg) {
    const loadScorecard = async () => {
      const host = document.getElementById('usage-summary') || document.querySelector('#settings [data-page="usage"], #settings .usage-panel');
      if (!host) return;
      let box = document.getElementById('coder-scorecard');
      if (!box) {
        box = el('section', 'coder-scorecard');
        box.id = 'coder-scorecard';
        host.append(box);
      }
      try {
        const r = await fetch('/api/models/scorecard?days=30', { credentials: 'same-origin' });
        const d = r.ok ? await r.json() : null;
        const rows = Array.isArray(d?.models) ? d.models : [];
        if (!rows.length) {
          box.hidden = true;
          return;
        }
        box.hidden = false;
        box.replaceChildren(el('h4', '', t('Model scorecard (30 days)')));
        const tbl = el('table', 'coder-sc-table small');
        const tr0 = el('tr');
        tr0.append(el('th', '', t('Model')), el('th', '', t('Turns')), el('th', '', t('Success')), el('th', '', t('Avg time')));
        tbl.append(tr0);
        for (const m of rows.slice(0, 10)) {
          const tr = el('tr');
          tr.append(
            el('td', '', m.model),
            el('td', 'num', String(m.turns)),
            el('td', 'num', `${m.successRate}%`),
            el('td', 'num', m.avgMs ? `${(m.avgMs / 1000).toFixed(1)}s` : '—'),
          );
          tbl.append(tr);
        }
        box.append(tbl);
      } catch {
        // Ignore if unavailable.
      }
    };
    settingsDlg.addEventListener('click', () => setTimeout(() => void loadScorecard(), 250));
  }
}

// 4.5.0: Interactive Artifact & Code Preview Pane (#artifact-pane).
// Opens from any code/HTML/SVG/Markdown block's Preview button (via 'sara:preview-artifact' event),
// giving users a live sandboxed preview (for HTML/SVG) alongside Source, Copy, and Download.
import { t } from './naming.js';

const $ = (s) => document.querySelector(s);

const EXT_MAP = {
  html: 'html', htm: 'html', svg: 'svg', css: 'css', js: 'js', javascript: 'js',
  ts: 'ts', typescript: 'ts', json: 'json', md: 'md', markdown: 'md',
  py: 'py', python: 'py', sh: 'sh', bash: 'sh', sql: 'sql', xml: 'xml', yaml: 'yml', yml: 'yml',
};

/** Pure helper: whether a language supports live sandboxed iframe preview. */
export function isRenderableLang(lang) {
  const k = String(lang || '').trim().toLowerCase();
  return k === 'html' || k === 'htm' || k === 'svg';
}

/** Pure helper: file extension for download. */
export function artifactExt(lang) {
  return EXT_MAP[String(lang || '').trim().toLowerCase()] ?? 'txt';
}

let current = { lang: 'code', text: '', mode: 'source' };

function renderPane() {
  const pane = $('#artifact-pane');
  if (!pane) return;
  const title = $('#art-title');
  const frame = $('#art-frame');
  const code = $('#art-code');
  const btnPrev = $('#art-tab-preview');
  const btnSrc = $('#art-tab-source');
  const canPreview = isRenderableLang(current.lang);
  if (title) title.textContent = (current.lang || 'code').toUpperCase();
  if (btnPrev) {
    btnPrev.hidden = !canPreview;
    btnPrev.setAttribute('aria-pressed', String(canPreview && current.mode === 'preview'));
  }
  if (btnSrc) btnSrc.setAttribute('aria-pressed', String(!canPreview || current.mode === 'source'));
  if (canPreview && current.mode === 'preview') {
    if (frame) {
      frame.hidden = false;
      frame.srcdoc = current.lang.toLowerCase() === 'svg'
        ? `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;display:grid;place-items:center;background:transparent}</style>${current.text}`
        : current.text;
    }
    if (code) code.hidden = true;
  } else {
    if (frame) {
      frame.hidden = true;
      frame.srcdoc = '';
    }
    if (code) {
      code.hidden = false;
      code.textContent = current.text;
    }
  }
}

export function openArtifact({ lang = 'code', text = '' } = {}) {
  const pane = $('#artifact-pane');
  if (!pane) return;
  current = { lang: String(lang || 'code'), text: String(text || ''), mode: isRenderableLang(lang) ? 'preview' : 'source' };
  pane.hidden = false;
  document.documentElement.classList.add('art-open');
  renderPane();
  $('#art-close')?.focus();
}

export function closeArtifact() {
  const pane = $('#artifact-pane');
  if (!pane || pane.hidden) return;
  pane.hidden = true;
  document.documentElement.classList.remove('art-open');
  const frame = $('#art-frame');
  if (frame) frame.srcdoc = '';
}

export function initArtifactPane() {
  document.addEventListener('sara:preview-artifact', (e) => {
    if (e.detail) openArtifact(e.detail);
  });
  $('#art-close')?.addEventListener('click', closeArtifact);
  $('#art-tab-preview')?.addEventListener('click', () => {
    current.mode = 'preview';
    renderPane();
  });
  $('#art-tab-source')?.addEventListener('click', () => {
    current.mode = 'source';
    renderPane();
  });
  $('#art-copy')?.addEventListener('click', async () => {
    const btn = $('#art-copy');
    try {
      await navigator.clipboard?.writeText(current.text);
      if (btn) {
        const old = btn.textContent;
        btn.textContent = t('Copied');
        setTimeout(() => { btn.textContent = old; }, 1400);
      }
    } catch { /* clipboard denied */ }
  });
  $('#art-download')?.addEventListener('click', () => {
    const blob = new Blob([current.text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `artifact.${artifactExt(current.lang)}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#artifact-pane')?.hidden) {
      e.stopPropagation();
      closeArtifact();
    }
  });
}

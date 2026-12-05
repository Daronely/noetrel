import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { BRAND } from '../src/identity.ts';

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('moving either Windows shell reports its new position to WebView2', () => {
  const cpp = read('desktop/windows/src/main.cpp');
  const quick = cpp.slice(cpp.indexOf('static LRESULT CALLBACK QuickProc('), cpp.indexOf('static void closeQuickAskWebView() {'));
  const main = cpp.slice(cpp.indexOf('static LRESULT CALLBACK WndProc('));
  for (const [source, controller] of [[quick, 'g_qaCtl'], [main, 'g_controller']]) {
    assert.match(source, new RegExp(`case WM_MOVE:[\\s\\S]{0,160}${controller}->NotifyParentWindowPositionChanged\\(\\)`));
  }
});

test('Windows setup describes the pairing step on the server address field', () => {
  const cpp = read('desktop/windows/src/main.cpp');
  const setup = cpp.slice(cpp.indexOf('static void showSetup('), cpp.indexOf('static bool serverIsLocal()'));
  assert.match(setup, /<form id=connect>/);
  assert.match(setup, /<input id=u[^>]*aria-describedby='pair-help e'/);
  assert.match(setup, /<p class=small id=pair-help>/);
  assert.match(setup, /<button type=submit>Continue<\/button>/);
});

test('Quick Ask moves focus to the sign-in action only when its editor becomes unavailable', () => {
  const html = read('desktop/shared/quick-ask.html');
  const source = html.slice(html.indexOf('  const showInfo = () => {'), html.indexOf('  /** Her face'));
  const body = { dataset: {} };
  const close = {};
  const state = { activeElement: close, body };
  const go = { focus: () => { state.activeElement = go; } };
  const q = { disabled: false, focus: () => { state.activeElement = q; } };
  const info = { hidden: false, textContent: '', innerHTML: '' };
  const nodes = { ask: {}, foot: {}, send: {}, go, 'info-copy': {} };
  const sandbox = {
    document: state, q, info, busy: false, fit() {}, post() {},
    $: (id: keyof typeof nodes) => nodes[id],
    blocked: () => 'signin', esc: String, t: String,
  };
  const showInfo = runInNewContext(`${source}\nshowInfo`, sandbox);
  showInfo();
  assert.equal(state.activeElement, close, 'a refresh must leave focus on a different button');
  state.activeElement = q;
  showInfo();
  assert.equal(state.activeElement, go, 'the form is hidden, so focus the next available action');
  showInfo();
  assert.equal(state.activeElement, go, 'the sign-in action survives a refresh');
  sandbox.blocked = () => '';
  showInfo();
  assert.equal(state.activeElement, q, 'restore focus to the editor when sign-in completes');
});

test('Quick Ask renders the product name in English and translated actions', () => {
  const html = read('desktop/shared/quick-ask.html');
  const source = html.slice(html.indexOf('  let words = {}'), html.indexOf('  const LANGS ='));
  const [english, french] = runInNewContext(`${source}\nconst english = t('Open {brand}'); words = {'Open {brand}': 'Ouvrir {brand}'}; [english, t('Open {brand}')]`);
  assert.equal(english, `Open ${BRAND}`);
  assert.equal(french, `Ouvrir ${BRAND}`);
});

test('Android setup gives its fields named keyboard destinations and handles one connection check at a time', () => {
  const java = read('android/app/src/main/java/com/backstagecoding/sara/MainActivity.java');
  const setup = java.slice(java.indexOf('private void showSetup('), java.indexOf('private void showOffline('));
  assert.match(setup, /address\.setNextFocusForwardId\(pairCode\.getId\(\)\)/);
  assert.match(setup, /label\(getString\(R\.string\.setup_address\), address\)/);
  assert.match(setup, /label\(getString\(R\.string\.setup_code\), pairCode\)/);
  assert.match(java, /setLabelFor\(field\.getId\(\)\)/);
  assert.match(setup, /Runnable connect = \(\) -> \{\s*if \(!go\.isEnabled\(\)\) return;/);
});

test('iOS exposes setup field names and keeps VoiceOver out of a covered app', () => {
  const setup = read('ios/Sara/SetupView.swift');
  assert.match(setup, /\.accessibilityLabel\("Address"\)/);
  assert.match(setup, /\.accessibilityLabel\("Pairing code \(optional\)"\)/);
  assert.match(setup, /\.accessibilityLabel\(model\.busy \? "Connecting" : "Connect"\)/);
  const root = read('ios/Sara/SaraApp.swift');
  assert.match(root, /\.accessibilityHidden\(model\.locked \|\| model\.covered\)/);
  assert.match(root, /Text\("Locked"\)[\s\S]{0,180}\.accessibilityAddTraits\(\.isHeader\)/);
});

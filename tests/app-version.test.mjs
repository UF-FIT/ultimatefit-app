import test from 'node:test';
import assert from 'node:assert/strict';
import { assetPaths, hasNewVersion } from '../src/lib/appVersion.js';

const page = (js, css) => `<link rel="icon" href="/brand/a.png"><link rel="modulepreload" href="/assets/x.js">
<script type="module" crossorigin src="/assets/${js}"></script><link rel="stylesheet" crossorigin href="/assets/${css}">`;
const loaded = ['/assets/index-A.js', '/assets/index-A.css'];

test('lê só os scripts e estilos de /assets/', () => {
  assert.deepEqual(assetPaths(page('index-A.js', 'index-A.css')), loaded);
});
test('mesma versão não avisa, mesmo com ficheiros extra carregados', () => {
  assert.equal(hasNewVersion(page('index-A.js', 'index-A.css'), [...loaded, '/assets/Agenda-Z.css']), false);
});
test('avisa quando muda o código ou só os estilos', () => {
  assert.equal(hasNewVersion(page('index-B.js', 'index-A.css'), loaded), true);
  assert.equal(hasNewVersion(page('index-A.js', 'index-B.css'), loaded), true);
});
test('página de erro ou modo de desenvolvimento não avisam', () => {
  assert.equal(hasNewVersion('<h1>502</h1>', loaded), false);
  assert.equal(hasNewVersion(page('index-B.js', 'index-B.css'), []), false);
});

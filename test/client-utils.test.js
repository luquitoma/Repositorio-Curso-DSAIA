import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml } from '../public/js/format.js';
import { isValidSlug } from '../public/js/validation.js';

test('HTML escaping neutralizes markup characters', () => {
  assert.equal(escapeHtml(`<script a="b">&'`), '&lt;script a=&quot;b&quot;&gt;&amp;&#039;');
});

test('slug validation accepts lowercase hyphenated values only', () => {
  assert.equal(isValidSlug('teclado-horizonte-2'), true);
  assert.equal(isValidSlug('Teclado Horizonte'), false);
  assert.equal(isValidSlug('-teclado-'), false);
});

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { en } from '../i18n/messages/en.ts';
import { es } from '../i18n/messages/es.ts';

test('errorBoundary and systemStatus keys exist in en and es', () => {
  for (const messages of [en, es]) {
    assert.ok(messages.errorBoundary.title.length > 0);
    assert.ok(messages.errorBoundary.retry.length > 0);
    assert.ok(messages.systemStatus.severityCritical.length > 0);
    assert.ok(messages.systemStatus.dismiss.length > 0);
  }
});

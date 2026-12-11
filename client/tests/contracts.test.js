import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeApiError, unwrapResponse } from '../src/api/http.js';
import { validateDependency, validateMetadata, validationDetails } from '../src/features/forms.js';

test('unwraps data envelopes and accepts empty deletion responses', () => {
  assert.deepEqual(unwrapResponse({ status: 200, data: { data: [{ _id: 'project' }] } }), [{ _id: 'project' }]);
  assert.equal(unwrapResponse({ status: 204 }), undefined);
});

test('preserves validation code and field details', () => {
  const details = [{ field: 'body.name', message: 'Too short' }];
  const failure = normalizeApiError({ response: { status: 400, data: { error: {
    code: 'VALIDATION_ERROR', message: 'Invalid request data.', details,
  } } } });
  assert.deepEqual(failure, { status: 400, code: 'VALIDATION_ERROR', message: 'Invalid request data.', details });
  assert.deepEqual(validationDetails(failure.details), { name: 'Too short' });
});

test('normalizes offline, conflict, capacity and unexpected failures', () => {
  const serviceError = (status, code, message) => normalizeApiError({ response: { status, data: { error: { code, message } } } });
  assert.equal(normalizeApiError(new Error('Technical error')).code, 'NETWORK_ERROR');
  assert.match(serviceError(409, 'GRAPH_WRITE_CONFLICT', '').message, /Review the latest project/);
  assert.match(serviceError(409, 'DUPLICATE_DEPENDENCY', '').message, /already depends/);
  assert.equal(serviceError(409, 'DEPENDENCY_CAPACITY_EXCEEDED', 'Capacity reached.').message, 'Capacity reached.');
  assert.doesNotMatch(serviceError(500, 'INTERNAL_ERROR', 'private details').message, /private details/);
});

test('validates trimmed metadata and both dependency endpoints', () => {
  assert.ok(validateMetadata({ name: '  ' }).name);
  assert.ok(validateMetadata({ name: 'x'.repeat(101) }).name);
  assert.ok(validateMetadata({ name: 'API', description: 'x'.repeat(501) }).description);
  assert.deepEqual(validateMetadata({ name: ' API ', description: '' }), {});
  assert.ok(validateDependency({ sourceComponentId: '', targetComponentId: '' }).sourceComponentId);
  assert.ok(validateDependency({ sourceComponentId: 'a', targetComponentId: 'a' }).targetComponentId);
  assert.deepEqual(validateDependency({ sourceComponentId: 'b', targetComponentId: 'a' }), {});
});

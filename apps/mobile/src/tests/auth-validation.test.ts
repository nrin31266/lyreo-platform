import assert from 'node:assert/strict';
import test from 'node:test';
import { validateAuthDraft } from '@/auth/auth-validation';

const draft = { displayName: '  Minh Anh  ', identifier: '  learner  ', password: '  abcdef ' };

test('Core login permits a username; registration requires email and a nonblank name', () => {
  const login = validateAuthDraft('login', { ...draft, displayName: '', password: '1' });
  assert.equal(login.identifier, 'learner');
  assert.equal(login.identifierError, undefined);
  assert.equal(login.nameError, undefined);
  assert.equal(login.passwordError, undefined);
  assert.equal(validateAuthDraft('register', draft).identifierError, 'invalidEmail');
  const registered = validateAuthDraft('register', { ...draft, identifier: ' user@example.test ' });
  assert.equal(registered.name, 'Minh Anh');
  assert.equal(registered.identifier, 'user@example.test');
  assert.equal(registered.identifierError, undefined);
  assert.equal(registered.passwordError, undefined);
  assert.equal(validateAuthDraft('register', { ...draft, displayName: ' ' }).nameError, 'requiredDisplayName');
});

test('native forms enforce Core bounds and reject blank passwords without trimming meaningful spaces', () => {
  for (const mode of ['login', 'register'] as const) {
    assert.equal(validateAuthDraft(mode, { ...draft, password: '        ' }).passwordError, 'requiredPassword');
    assert.equal(validateAuthDraft(mode, { ...draft, password: 'x'.repeat(1024) }).passwordError, undefined);
    assert.equal(validateAuthDraft(mode, { ...draft, password: 'x'.repeat(1025) }).passwordError, 'passwordTooLong');
    assert.equal(validateAuthDraft(mode, { ...draft, identifier: 'x'.repeat(255) }).identifierError, 'identifierLength');
  }
  assert.equal(validateAuthDraft('register', { ...draft, password: '1234567' }).passwordError, 'passwordLength');
  assert.equal(validateAuthDraft('register', { ...draft, displayName: 'a'.repeat(81) }).nameError, 'invalidDisplayName');
});

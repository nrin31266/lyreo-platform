export type AuthMode = 'login' | 'register';

type AuthDraft = {
  displayName: string;
  identifier: string;
  password: string;
};

// Login accepts a Core identifier. Only registration requires an email address.
export function validateAuthDraft(mode: AuthMode, draft: AuthDraft) {
  const registering = mode === 'register';
  const name = draft.displayName.trim();
  const identifier = draft.identifier.trim();
  const password = draft.password;
  const nameError = !registering ? undefined
    : !name ? 'requiredDisplayName'
    : name.length > 80 ? 'invalidDisplayName' : undefined;
  const identifierError = !identifier ? (registering ? 'requiredEmail' : 'requiredIdentifier')
    : identifier.length > 254 ? 'identifierLength'
    : registering && !/^[^\s@]+@[^\s@]+$/.test(identifier) ? 'invalidEmail' : undefined;
  // @NotBlank rejects whitespace-only values. Do not strip spaces from actual passwords.
  const passwordError = !password.trim() ? 'requiredPassword'
    : password.length > 1024 ? 'passwordTooLong'
    : registering && password.length < 8 ? 'passwordLength' : undefined;
  return { name, identifier, nameError, identifierError, passwordError } as const;
}

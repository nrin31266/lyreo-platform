import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { ArrowRight, Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Keyboard, type TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { mascotBrandSources } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { APP_ROUTES } from '@/navigation/routes';
import { lyreoBrand } from '@/theme';
import { type AuthMode, validateAuthDraft } from './auth-validation';
import { useSession } from './use-session';

export function NativeAuthForm({ mode }: { mode: AuthMode }) {
  const isRegistration = mode === 'register';
  const session = useSession();
  const router = useRouter();
  const { t } = useTranslation(['mobile', 'common']);
  const [displayName, setDisplayName] = useState('');
  const [identifierText, setIdentifierText] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const nameInput = useRef<TextInput>(null);
  const identifierInput = useRef<TextInput>(null);
  const passwordInput = useRef<TextInput>(null);
  const { name, identifier, nameError, identifierError, passwordError } = validateAuthDraft(mode, {
    displayName, identifier: identifierText, password,
  });
  const busy = session.authenticating || session.initializing || session.status === 'authenticated';

  function submit() {
    if (busy) return;
    setSubmitted(true);
    if (nameError) return nameInput.current?.focus();
    if (identifierError) return identifierInput.current?.focus();
    if (passwordError) return passwordInput.current?.focus();
    Keyboard.dismiss();
    setRevealed(false);
    // SessionProvider owns single-flight requests; Stack.Protected owns the redirect.
    if (isRegistration) void session.register(identifier, password, name);
    else void session.login(identifier, password);
  }

  function switchMode() {
    if (busy) return;
    Keyboard.dismiss();
    session.clearError();
    router.replace(isRegistration ? APP_ROUTES.signIn : APP_ROUTES.register);
  }

  const errorTitle = session.error === 'accountLocked'
    ? t('auth.accountLockedTitle')
    : session.error === 'learnerRoleRequired'
      ? t('auth.learnerRoleRequiredTitle')
      : undefined;
  const submitLabel = isRegistration ? t('auth.register') : t('auth.signIn');
  const pendingLabel = isRegistration ? t('auth.registering') : t('auth.signingIn');

  return (
    <Screen keyboardAware contentWidth="form" contentClassName="flex-grow justify-center gap-5 py-4">
      <View className="gap-4">
        <View className="flex-row items-center gap-2">
          <Image source={mascotBrandSources.head} contentFit="contain" accessible={false}
            style={{ width: 44, height: 38 }} />
          <Text variant="h2" font="display" className="shrink">{lyreoBrand.name}</Text>
        </View>
        <View className="gap-1">
          <Text variant="display" accessibilityRole="header">{submitLabel}</Text>
          <Text className="text-sm text-muted-foreground">
            {t(isRegistration ? 'auth.registerHint' : 'auth.signInHint')}
          </Text>
        </View>
      </View>

      <View className="gap-3">
        {isRegistration ? (
          <Input
            ref={nameInput}
            label={t('auth.displayNameLabel')}
            value={displayName}
            onChangeText={value => { setDisplayName(value); session.clearError(); }}
            onSubmitEditing={() => identifierInput.current?.focus()}
            returnKeyType="next"
            submitBehavior="submit"
            autoComplete="name"
            autoCapitalize="words"
            autoCorrect={false}
            editable={!busy}
            error={submitted && nameError ? t(`auth.${nameError}`) : undefined}
            leftIcon={<Icon icon={UserRound} tone="muted" size="inline" />}
          />
        ) : null}
        <Input
          ref={identifierInput}
          label={t(isRegistration ? 'auth.emailLabel' : 'auth.identifierLabel')}
          value={identifierText}
          onChangeText={value => { setIdentifierText(value); session.clearError(); }}
          onSubmitEditing={() => passwordInput.current?.focus()}
          returnKeyType="next"
          submitBehavior="submit"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isRegistration ? 'email' : 'username'}
          keyboardType="email-address"
          editable={!busy}
          error={submitted && identifierError ? t(`auth.${identifierError}`) : undefined}
          leftIcon={<Icon icon={Mail} tone="muted" size="inline" />}
        />
        <Input
          ref={passwordInput}
          label={t('auth.passwordLabel')}
          value={password}
          onChangeText={value => { setPassword(value); session.clearError(); }}
          onSubmitEditing={submit}
          submitBehavior="submit"
          returnKeyType="go"
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete={isRegistration ? 'new-password' : 'current-password'}
          secureTextEntry={!revealed}
          editable={!busy}
          helperText={isRegistration ? t('auth.passwordLength') : undefined}
          error={submitted && passwordError ? t(`auth.${passwordError}`) : undefined}
          leftIcon={<Icon icon={LockKeyhole} tone="muted" size="inline" />}
          rightAction={(
            <IconButton
              accessibilityLabel={revealed ? t('auth.hidePassword') : t('auth.showPassword')}
              accessibilityState={{ selected: revealed }}
              disabled={busy}
              icon={<Icon icon={revealed ? EyeOff : Eye} tone="muted" size="inline" />}
              onPress={() => setRevealed(value => !value)}
            />
          )}
        />
        {!isRegistration ? (
          <Button
            variant="ghost" size="sm" className="self-end px-1" labelClassName="text-sm text-primary"
            disabled={busy}
            onPress={() => {
              Keyboard.dismiss();
              setRevealed(false);
              setShowResetHelp(true);
            }}
          >
            {t('auth.forgotPassword')}
          </Button>
        ) : null}
        {session.error && !busy ? (
          <View className="gap-2">
            <AlertBanner tone="error" title={errorTitle}
              message={isRegistration && submitted && session.error === 'identityUnavailable'
                ? t('auth.registrationUnconfirmed') : t(`auth.${session.error}`)} />
            {!isRegistration && session.error === 'identityUnavailable' && !identifierText && !password ? (
              <Button size="sm" variant="outline" onPress={() => void session.retryInitialization()}>
                {t('common:actions.retry')}
              </Button>
            ) : null}
          </View>
        ) : null}
        <Button fullWidth loading={busy} onPress={submit}
          rightIcon={busy ? undefined : <Icon icon={ArrowRight} size="inline" tone="primaryForeground" />}>
          {busy ? pendingLabel : submitLabel}
        </Button>
      </View>

      <View className="flex-row flex-wrap items-center justify-center gap-x-1 border-t border-border pt-2">
        <Text className="text-sm text-muted-foreground">
          {t(isRegistration ? 'auth.hasAccount' : 'auth.noAccount')}
        </Text>
        <Button className="px-1" labelClassName="text-primary" variant="ghost" disabled={busy} onPress={switchMode}>
          {isRegistration ? t('auth.signIn') : t('auth.register')}
        </Button>
      </View>
      {!isRegistration ? (
        <Dialog
          open={showResetHelp}
          onClose={() => setShowResetHelp(false)}
          title={t('auth.forgotPassword')}
          footer={(
            <Button onPress={() => setShowResetHelp(false)}>{t('common:actions.close')}</Button>
          )}
        >
          <Text variant="body">{t('auth.forgotPasswordHelp')}</Text>
        </Dialog>
      ) : null}
    </Screen>
  );
}

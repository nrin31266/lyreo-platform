import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { Eye, EyeOff, LockKeyhole, Mail, UserRound } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Keyboard, type TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { AlertBanner } from '@/components/ui/alert-banner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog } from '@/components/ui/dialog';
import { Icon } from '@/components/ui/icon';
import { IconButton } from '@/components/ui/icon-button';
import { Input } from '@/components/ui/input';
import { mascotBrandSources } from '@/components/ui/mascot';
import { Screen } from '@/components/ui/screen';
import { Text } from '@/components/ui/text';
import { APP_ROUTES } from '@/navigation/routes';
import { lyreoBrand } from '@/theme';
import { useSession } from './use-session';

const emailPattern = /^[^\s@]+@[^\s@]+$/;

export function NativeAuthForm({ mode }: { mode: 'login' | 'register' }) {
  const isRegistration = mode === 'register';
  const session = useSession();
  const { t } = useTranslation(['mobile', 'common']);
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [showResetHelp, setShowResetHelp] = useState(false);
  const emailInput = useRef<TextInput>(null);
  const passwordInput = useRef<TextInput>(null);

  const name = displayName.trim();
  const identifier = email.trim();
  const nameError = isRegistration
    ? !name ? t('auth.requiredDisplayName') : name.length > 80 ? t('auth.invalidDisplayName') : undefined
    : undefined;
  const requiresEmail = isRegistration || identifier.includes('@');
  const emailError = !identifier
    ? t('auth.requiredEmail')
    : identifier.length > 254 || (requiresEmail && !emailPattern.test(identifier))
      ? t('auth.invalidEmail')
      : undefined;
  const passwordError = !password
    ? t('auth.requiredPassword')
    : isRegistration && password.length < 8
      ? t('auth.passwordLength')
      : password.length > 1024 ? t('auth.weakPassword') : undefined;
  const busy = session.authenticating || session.initializing;

  function submit() {
    if (busy) return;
    setSubmitted(true);
    if (nameError || emailError || passwordError) return;
    Keyboard.dismiss();
    if (isRegistration) {
      void session.register(identifier, password, name);
    } else {
      void session.login(identifier, password);
    }
  }

  const errorTitle = session.error === 'accountLocked'
    ? t('auth.accountLockedTitle')
    : session.error === 'learnerRoleRequired'
      ? t('auth.learnerRoleRequiredTitle')
      : undefined;
  const submitLabel = isRegistration ? t('auth.register') : t('auth.signIn');

  return (
    <Screen keyboardAware contentClassName="pt-12">
      <View className="w-full max-w-[408px] self-center gap-4">
        <View className="flex-row items-center gap-3">
          <Image
            source={mascotBrandSources.head}
            contentFit="contain"
            accessible={false}
            style={{ width: 72, height: 72 }}
          />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="display">{lyreoBrand.name}</Text>
            <Text variant="caption">{t('auth.name')}</Text>
          </View>
        </View>

        <Card padding="lg" className="gap-3">
          <Text variant="h1" accessibilityRole="header">{submitLabel}</Text>
          {isRegistration ? (
            <Input
              label={t('auth.displayNameLabel')}
              value={displayName}
              onChangeText={(value) => { setDisplayName(value); session.clearError(); }}
              onSubmitEditing={() => emailInput.current?.focus()}
              returnKeyType="next"
              submitBehavior="submit"
              autoComplete="name"
              editable={!busy}
              error={submitted ? nameError : undefined}
              leftIcon={<Icon icon={UserRound} tone="muted" size={16} />}
            />
          ) : null}
          <Input
            ref={emailInput}
            label={t('auth.emailLabel')}
            value={email}
            onChangeText={(value) => { setEmail(value); session.clearError(); }}
            onSubmitEditing={() => passwordInput.current?.focus()}
            returnKeyType="next"
            submitBehavior="submit"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            keyboardType="email-address"
            editable={!busy}
            error={submitted ? emailError : undefined}
            leftIcon={<Icon icon={Mail} tone="muted" size={16} />}
          />
          <Input
            ref={passwordInput}
            label={t('auth.passwordLabel')}
            value={password}
            onChangeText={(value) => { setPassword(value); session.clearError(); }}
            onSubmitEditing={submit}
            returnKeyType="go"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete={isRegistration ? 'new-password' : 'current-password'}
            secureTextEntry={!revealed}
            editable={!busy}
            helperText={isRegistration ? t('auth.passwordLength') : undefined}
            error={submitted ? passwordError : undefined}
            leftIcon={<Icon icon={LockKeyhole} tone="muted" size={16} />}
            rightAction={(
              <IconButton
                accessibilityLabel={revealed ? t('auth.hidePassword') : t('auth.showPassword')}
                accessibilityState={{ selected: revealed }}
                size="xs"
                disabled={busy}
                icon={<Icon icon={revealed ? EyeOff : Eye} tone="muted" size={17} />}
                onPress={() => setRevealed(value => !value)}
              />
            )}
          />
          {session.error ? (
            <View className="gap-2">
              <AlertBanner tone="error" title={errorTitle} message={t(`auth.${session.error}`)} />
              {session.error === 'identityUnavailable' && !email && !password ? (
                <Button size="sm" variant="outline" onPress={() => void session.retryInitialization()}>
                  {t('common:actions.retry')}
                </Button>
              ) : null}
            </View>
          ) : null}
          <Button size="lg" fullWidth loading={busy} onPress={submit}>{submitLabel}</Button>
          {!isRegistration ? (
            <Button
              size="sm"
              variant="ghost"
              className="self-center"
              disabled={busy}
              onPress={() => {
                Keyboard.dismiss();
                setShowResetHelp(true);
              }}
            >
              {t('auth.forgotPassword')}
            </Button>
          ) : null}
        </Card>

        <Link replace href={isRegistration ? APP_ROUTES.signIn : APP_ROUTES.register} asChild>
          <Button className="self-center" variant="outline" disabled={busy}>
            {isRegistration ? t('auth.signIn') : t('auth.register')}
          </Button>
        </Link>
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

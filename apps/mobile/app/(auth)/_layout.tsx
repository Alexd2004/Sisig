import { Stack } from 'expo-router';
import { useTranslation } from '@sisig/i18n';

export default function AuthLayout(): JSX.Element {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="welcome" options={{ title: t('nav.auth.welcome') }} />
      <Stack.Screen name="login" options={{ title: t('nav.auth.login') }} />
      <Stack.Screen name="sign-up" options={{ title: t('nav.auth.signUp') }} />
      <Stack.Screen name="verify-email" options={{ title: t('nav.auth.verifyEmail') }} />
      <Stack.Screen name="reset-password" options={{ title: t('nav.auth.resetPassword') }} />
    </Stack>
  );
}

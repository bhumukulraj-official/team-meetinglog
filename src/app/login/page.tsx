import { LoginForm } from '@/components/LoginForm';
import { AppShell } from '@/components/AppShell';

export default function LoginPage() {
  const showDemo =
    process.env.NODE_ENV !== 'production' || process.env.ALLOW_PREVIEW_ORIGIN === 'true';
  return (
    <AppShell user={null} csrfToken={null}>
      <LoginForm showSyntheticDemoAccounts={showDemo} />
    </AppShell>
  );
}

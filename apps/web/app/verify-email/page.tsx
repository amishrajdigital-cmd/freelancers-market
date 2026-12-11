import Link from 'next/link';
import { Alert, AuthCard } from '@/components/ui';

export const metadata = { title: 'Verify your email' };

export default function VerifyEmailPage() {
  return (
    <AuthCard
      title="Email verification"
      subtitle="Your email address is verified through the link we sent you at registration."
    >
      <Alert tone="info">
        Open the verification email and click the link. If the link has expired, use the
        forgot-password flow on the sign-in page to receive a fresh secure link.
      </Alert>
      <div className="mt-6">
        <Link href="/signin" className="font-semibold text-brand-600 hover:text-brand-700">
          Continue to sign in →
        </Link>
      </div>
    </AuthCard>
  );
}

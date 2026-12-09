export const metadata = { title: 'Privacy Policy' };

export default function PrivacyPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-16 sm:px-6">
      <h1 className="font-display text-3xl font-bold text-slate-900">Privacy Policy</h1>
      <p className="mt-6 text-slate-600">
        The platform is in active development and does not collect personal data beyond what is
        required to run the service. A complete privacy policy will be published before launch
        (Phase 6), covering data storage with Supabase, retention and account deletion.
      </p>
    </div>
  );
}

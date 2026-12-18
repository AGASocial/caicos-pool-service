import { Suspense } from 'react';
import ConsentPageInner from './ConsentPageInner';

export default function OAuthConsentPage() {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center bg-slate-50 text-slate-600">
          Loading…
        </main>
      }
    >
      <ConsentPageInner />
    </Suspense>
  );
}

'use client';

import { useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function VerifyRedirect() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const email = searchParams.get('email');

  useEffect(() => {
    if (email) {
      router.replace(`/signup/verify?email=${encodeURIComponent(email)}`);
    } else {
      router.replace('/signup');
    }
  }, [router, email]);

  return <p style={{ textAlign: 'center', padding: '2rem' }}>Redirecting to verification...</p>;
}

export default function VerifyEmailPage() {
  return (
    <div className="container">
      <Suspense fallback={<p style={{ textAlign: 'center', padding: '2rem' }}>Loading...</p>}>
        <VerifyRedirect />
      </Suspense>
    </div>
  );
}

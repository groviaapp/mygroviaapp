'use client';

import React, { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Grovia page error:', error);
  }, [error]);

  return (
    <div className="min-h-screen bg-bg-pr text-lab-pr flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-bord-pr bg-bg-pr p-6 text-center space-y-4">
        <div className="size-12 rounded-full bg-red-900/10 text-red-900 flex items-center justify-center mx-auto">
          <AlertCircle className="h-6 w-6" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-title-3 font-bold text-lab-pr">Something went wrong</h2>
          <p className="text-par-s text-lab-sc">
            We couldn&apos;t load this page properly. Please try again.
          </p>
        </div>
        <div className="flex items-center justify-center gap-2.5 pt-1">
          <Button size="sm" variant="primary" onClick={() => reset()}>
            <RefreshCw className="h-4 w-4" />
            <span>Try again</span>
          </Button>
          <Link href="/">
            <Button size="sm" variant="secondary">
              Go Home
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}

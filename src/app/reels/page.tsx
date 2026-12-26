'use client';

import React from 'react';
import { AppShell } from '@/components/layout/AppShell';
import { ReelsStream } from '@/components/reels/ReelsStream';

export default function ReelsPage() {
  return (
    <AppShell fullWidth hideDesktopSidebar hideMobileChrome hideMobileHeader viewportLocked>
      <ReelsStream />
    </AppShell>
  );
}

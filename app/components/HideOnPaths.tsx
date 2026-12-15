'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

// Leaves out its children on the given pages, e.g. the footer under a full-screen page
export default function HideOnPaths({ paths, children }: { paths: string[]; children: ReactNode }) {
  const pathname = usePathname();
  if (paths.includes(pathname)) return null;
  return <>{children}</>;
}

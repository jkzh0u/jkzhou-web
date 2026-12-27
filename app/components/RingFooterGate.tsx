'use client';

import type { ComponentProps } from 'react';
import { usePathname } from 'next/navigation';
import dynamic from 'next/dynamic';
import type RingFooterType from './RingFooter';

// Loaded only where it is drawn, so three.js stays out of every other page
const RingFooter = dynamic(() => import('./RingFooter'));

// The ring only shows on the homepage
export default function RingFooterGate(props: ComponentProps<typeof RingFooterType>) {
    const pathname = usePathname();

    if (pathname !== '/') return null;

    return <RingFooter {...props} />;
}

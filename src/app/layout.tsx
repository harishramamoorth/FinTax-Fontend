import type { Metadata, Viewport } from 'next';
import '@/styles/index.css';
import { Providers } from './providers';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'FinTax — Financial Advisory & Tax Automation Portal',
  description: 'AI-assisted tax document workflow, audit checks, SKR03 bookkeeping reconciliation, and client collaboration.',
  icons: {
    icon: '/favicon.svg',
  },
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#f7f8fa',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <body className="min-h-screen overflow-x-hidden bg-bg text-ink antialiased selection:bg-cyan/30">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}

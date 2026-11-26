import type { Metadata, Viewport } from 'next';
import './globals.css';
import { StoreProvider } from '@/components/Store';
import { Shell } from '@/components/Shell';

export const metadata: Metadata = {
  title: 'Jober — AI job application automation',
  description:
    'Jober finds the best-suited jobs across every platform, tailors your CV, prefills the application form and tracks every reply — with n8n automation and a Notion job database.',
  applicationName: 'Jober',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: '#D4AF37',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <StoreProvider>
          <Shell>{children}</Shell>
        </StoreProvider>
      </body>
    </html>
  );
}

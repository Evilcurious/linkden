'use client';

import React from 'react';
import { useParams } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Printer, ArrowLeft } from 'lucide-react';
import { Spinner } from '@/components/ui';

export default function CvPrintPage() {
  const { id } = useParams<{ id: string }>();
  const [markdown, setMarkdown] = React.useState<string | null>(null);
  const [label, setLabel] = React.useState('CV');

  React.useEffect(() => {
    void fetch(`/api/cv/${id}`)
      .then((r) => r.json())
      .then((j) => { setMarkdown(j.cv?.markdown ?? ''); setLabel(j.cv?.label ?? 'CV'); })
      .catch(() => setMarkdown(''));
  }, [id]);

  if (markdown === null) return <div className="flex min-h-[100dvh] items-center justify-center"><Spinner className="h-5 w-5" /></div>;

  return (
    <div className="min-h-[100dvh] bg-ink-50">
      <div className="no-print sticky top-0 z-10 border-b border-gold-200 bg-gold-soft px-4 py-3">
        <div className="mx-auto flex max-w-[820px] flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13.5px] font-semibold text-ink-900">{label}</p>
            <p className="text-[11.5px] text-ink-500">Choose “Save as PDF” in the print dialog to produce the file you upload.</p>
          </div>
          <a href="/applications" className="btn-quiet px-2.5 py-1.5 text-[12.5px] rounded-lg"><ArrowLeft className="h-3.5 w-3.5" />Back</a>
          <button onClick={() => window.print()} className="btn-gold"><Printer className="h-4 w-4" />Save as PDF</button>
        </div>
      </div>
      <div className="mx-auto my-6 max-w-[820px] bg-white px-10 py-9 shadow-card print:my-0 print:max-w-none print:px-0 print:py-0 print:shadow-none">
        <div className="md cv-print"><ReactMarkdown remarkPlugins={[remarkGfm]}>{markdown}</ReactMarkdown></div>
      </div>
      <style jsx global>{`
        .cv-print { font-size: 10.6pt; line-height: 1.45; color: #171716; }
        .cv-print h1 { font-size: 21pt; margin: 0 0 2px; letter-spacing: -0.3px; }
        .cv-print h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: 0.09em; color: #936e22; border-bottom: 1.4px solid #d4af37; padding-bottom: 3px; margin: 16px 0 7px; }
        .cv-print h3 { font-size: 11pt; margin: 11px 0 1px; }
        .cv-print p { margin: 3px 0; }
        .cv-print ul { margin: 4px 0 8px; padding-left: 17px; }
        .cv-print li { margin: 2.5px 0; }
        .cv-print em { color: #4c4c47; font-style: normal; font-size: 9.6pt; }
        .cv-print a { color: #936e22; text-decoration: none; }
        @media print { @page { size: A4; margin: 16mm 15mm; } body { background: #fff; } }
      `}</style>
    </div>
  );
}

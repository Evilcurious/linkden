'use client';

import React from 'react';
import clsx from 'clsx';
import { Loader2, X, Check, ChevronDown, Info } from 'lucide-react';

/* --------------------------------- buttons --------------------------------- */

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'gold' | 'quiet' | 'ghost' | 'danger';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: React.ReactNode;
};

export function Button({ variant = 'quiet', size = 'md', loading, icon, className, children, disabled, ...rest }: BtnProps) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={clsx(
        `btn-${variant}`,
        size === 'sm' && 'px-2.5 py-1.5 text-[12.5px] rounded-lg gap-1.5',
        size === 'lg' && 'px-5 py-2.5 text-[15px]',
        className,
      )}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  );
}

export function IconButton({ label, className, children, ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      {...rest}
      aria-label={label}
      title={label}
      className={clsx('inline-flex h-8 w-8 items-center justify-center rounded-lg text-ink-500 transition hover:bg-ink-100 hover:text-ink-800', className)}
    >
      {children}
    </button>
  );
}

/* ---------------------------------- badges --------------------------------- */

const TONES: Record<string, string> = {
  gold: 'border-gold-200 bg-gold-50 text-gold-800',
  ink: 'border-ink-200 bg-ink-50 text-ink-600',
  green: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  red: 'border-red-200 bg-red-50 text-red-700',
  blue: 'border-sky-200 bg-sky-50 text-sky-700',
  violet: 'border-violet-200 bg-violet-50 text-violet-700',
  amber: 'border-amber-200 bg-amber-50 text-amber-800',
};

export function Badge({ tone = 'ink', className, children }: { tone?: keyof typeof TONES | string; className?: string; children: React.ReactNode }) {
  return <span className={clsx('chip', TONES[tone] ?? TONES.ink, className)}>{children}</span>;
}

export function Dot({ ok }: { ok?: boolean | null }) {
  return (
    <span
      className={clsx('inline-block h-1.5 w-1.5 shrink-0 rounded-full', ok === true ? 'bg-emerald-500' : ok === false ? 'bg-red-400' : 'bg-ink-300')}
    />
  );
}

/* ---------------------------------- inputs --------------------------------- */

export function Field({
  label, hint, className, children, required,
}: { label?: string; hint?: string; className?: string; children: React.ReactNode; required?: boolean }) {
  return (
    <label className={clsx('block', className)}>
      {label && (
        <span className="label">
          {label}
          {required && <span className="ml-0.5 text-gold-600">*</span>}
        </span>
      )}
      {children}
      {hint && <span className="mt-1 block text-[11.5px] leading-snug text-ink-400">{hint}</span>}
    </label>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...rest }, ref) {
  return <input ref={ref} {...rest} className={clsx('field', className)} />;
});

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ className, ...rest }, ref) {
  return <textarea ref={ref} {...rest} className={clsx('field resize-y leading-relaxed', className)} />;
});

export function Select({ className, children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="relative">
      <select {...rest} className={clsx('field appearance-none pr-9', className)}>
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
    </div>
  );
}

export function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label?: string; hint?: string }) {
  return (
    <button type="button" onClick={() => onChange(!checked)} className="flex w-full items-start gap-3 text-left">
      <span
        className={clsx(
          'mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
          checked ? 'border-gold-500 bg-gold-sheen' : 'border-ink-200 bg-ink-100',
        )}
      >
        <span className={clsx('h-4 w-4 rounded-full bg-white shadow transition-transform', checked ? 'translate-x-[18px]' : 'translate-x-0.5')} />
      </span>
      {(label || hint) && (
        <span className="min-w-0">
          {label && <span className="block text-[13.5px] font-medium text-ink-800">{label}</span>}
          {hint && <span className="mt-0.5 block text-[11.5px] leading-snug text-ink-400">{hint}</span>}
        </span>
      )}
    </button>
  );
}

/* ------------------------------- list editor ------------------------------- */

export function TagInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = React.useState('');
  const commit = () => {
    const parts = draft.split(',').map((s) => s.trim()).filter(Boolean);
    if (parts.length) onChange([...new Set([...(value ?? []), ...parts])]);
    setDraft('');
  };
  return (
    <div className="rounded-xl border border-ink-200 bg-white p-2 focus-within:border-gold-400 focus-within:ring-4 focus-within:ring-gold-100">
      <div className="flex flex-wrap gap-1.5">
        {(value ?? []).map((tag, i) => (
          <span key={`${tag}-${i}`} className="inline-flex items-center gap-1 rounded-lg border border-gold-200 bg-gold-50 px-2 py-1 text-[12.5px] text-gold-800">
            {tag}
            <button type="button" onClick={() => onChange(value.filter((_, j) => j !== i))} className="text-gold-600 hover:text-gold-900">
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); commit(); }
            if (e.key === 'Backspace' && !draft && value?.length) onChange(value.slice(0, -1));
          }}
          onBlur={commit}
          placeholder={placeholder ?? 'Type and press Enter'}
          className="min-w-[140px] flex-1 bg-transparent px-1 py-1 text-sm outline-none placeholder:text-ink-400"
        />
      </div>
    </div>
  );
}

/* ---------------------------------- layout --------------------------------- */

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return <div {...rest} className={clsx('card', className)}>{children}</div>;
}

export function SectionHead({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-[17px] font-semibold tracking-[-0.01em] text-ink-900">{title}</h2>
        {subtitle && <p className="mt-0.5 max-w-2xl text-[13px] leading-relaxed text-ink-500">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function EmptyState({ icon, title, body, action }: { icon?: React.ReactNode; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/40 px-6 py-12 text-center">
      {icon && <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-gold-200 bg-gold-50 text-gold-600">{icon}</div>}
      <p className="text-[15px] font-semibold text-ink-800">{title}</p>
      {body && <p className="mt-1.5 max-w-md text-[13px] leading-relaxed text-ink-500">{body}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('h-4 w-4 animate-spin text-gold-600', className)} />;
}

export function Callout({ tone = 'gold', title, children }: { tone?: 'gold' | 'red' | 'blue' | 'ink'; title?: string; children: React.ReactNode }) {
  const map = {
    gold: 'border-gold-200 bg-gold-50 text-gold-900',
    red: 'border-red-200 bg-red-50 text-red-800',
    blue: 'border-sky-200 bg-sky-50 text-sky-900',
    ink: 'border-ink-200 bg-ink-50 text-ink-700',
  };
  return (
    <div className={clsx('rounded-xl border px-3.5 py-3 text-[13px] leading-relaxed', map[tone])}>
      {title && <p className="mb-1 flex items-center gap-1.5 font-semibold"><Info className="h-3.5 w-3.5" />{title}</p>}
      {children}
    </div>
  );
}

/* ---------------------------------- modal ---------------------------------- */

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-ink-900/25 p-4 backdrop-blur-[2px] sm:p-8">
      <div className={clsx('animate-fade-up my-auto w-full rounded-2xl border border-ink-200 bg-white shadow-lift', wide ? 'max-w-4xl' : 'max-w-xl')}>
        <div className="flex items-center justify-between border-b border-ink-200/70 px-5 py-3.5">
          <h3 className="text-[15px] font-semibold text-ink-900">{title}</h3>
          <IconButton label="Close" onClick={onClose}><X className="h-4 w-4" /></IconButton>
        </div>
        <div className="max-h-[75vh] overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/* --------------------------------- scoring --------------------------------- */

export function ScoreRing({ value, size = 44, label }: { value: number | null | undefined; size?: number; label?: string }) {
  const v = Math.max(0, Math.min(100, value ?? 0));
  const r = (size - 5) / 2;
  const c = 2 * Math.PI * r;
  const color = v >= 85 ? '#B8912A' : v >= 70 ? '#D4AF37' : v >= 50 ? '#DFB443' : '#C9C9C2';
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} title={label ?? `Match ${v}%`}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#EFEFEC" strokeWidth="3.5" />
        <circle
          cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth="3.5" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c - (c * v) / 100} style={{ transition: 'stroke-dashoffset .6s ease' }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-semibold text-ink-800" style={{ fontSize: size * 0.29 }}>
        {value === null || value === undefined ? '–' : v}
      </span>
    </div>
  );
}

export function Meter({ value, tone = 'gold' }: { value: number; tone?: 'gold' | 'green' | 'red' | 'blue' }) {
  const colors = { gold: 'bg-gold-sheen', green: 'bg-emerald-500', red: 'bg-red-400', blue: 'bg-sky-500' };
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-ink-100">
      <div className={clsx('h-full rounded-full transition-all duration-700', colors[tone])} style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </div>
  );
}

/* ---------------------------------- misc ----------------------------------- */

export function CopyButton({ text, label = 'Copy', size = 'sm' }: { text: string; label?: string; size?: 'sm' | 'md' }) {
  const [done, setDone] = React.useState(false);
  return (
    <Button
      size={size}
      variant="quiet"
      icon={done ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : undefined}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          ta.remove();
        }
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
    >
      {done ? 'Copied' : label}
    </Button>
  );
}

export function timeAgo(iso?: string | null): string {
  if (!iso) return '—';
  const t = Date.parse(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return '—';
  const diff = Date.now() - t;
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 31) return `${days}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function formatDate(iso?: string | null): string {
  if (!iso) return '—';
  const t = Date.parse(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
  if (Number.isNaN(t)) return '—';
  return new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

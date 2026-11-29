import React, { useState } from 'react';
import {
  Check,
  Copy,
  FileJson,
  FileSpreadsheet,
  FileText,
  GraduationCap,
  Briefcase,
  Award,
  Mail,
  MapPin,
  Phone,
  Globe,
} from 'lucide-react';
import { GeneratedCV } from '../../shared/types';

interface CVCardProps {
  cv: GeneratedCV;
  compact?: boolean;
  onDownload: (format: 'excel' | 'word' | 'json') => void;
}

export const CVCard: React.FC<CVCardProps> = ({ cv, compact = false, onDownload }) => {
  const [copied, setCopied] = useState(false);

  const handleCopyPlainCV = () => {
    const plain = [
      `${cv.fullName} — ${cv.headline}`,
      [cv.email, cv.phone, cv.location, cv.linkedin, cv.portfolio].filter(Boolean).join(' | '),
      '',
      'PROFESSIONAL SUMMARY',
      cv.summary,
      '',
      'SKILLS',
      cv.skills.join(', '),
      '',
      'WORK EXPERIENCE',
      ...cv.experience.flatMap((exp) => [
        `${exp.role} | ${exp.company} (${exp.period})`,
        ...exp.bullets.map((b) => `• ${b}`),
        '',
      ]),
      'EDUCATION',
      ...cv.education.map((e) => `${e.degree} — ${e.institution} ${e.year ? `(${e.year})` : ''}`),
      ...(cv.certifications.length > 0
        ? ['', 'CERTIFICATIONS', cv.certifications.join(', ')]
        : []),
    ].join('\n');

    navigator.clipboard.writeText(plain);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 bg-slate-50/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center rounded-md bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700 ring-1 ring-indigo-200">
            Generated ATS CV
          </span>
          <span className="text-xs text-slate-500">Ready to export or apply</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={handleCopyPlainCV}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-50"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy CV'}
          </button>
          <button
            type="button"
            onClick={() => onDownload('word')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 transition hover:bg-blue-100"
          >
            <FileText className="h-3.5 w-3.5" />
            Word (.docx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('excel')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            Excel (.xlsx)
          </button>
          <button
            type="button"
            onClick={() => onDownload('json')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-700 transition hover:bg-amber-100"
          >
            <FileJson className="h-3.5 w-3.5" />
            JSON
          </button>
        </div>
      </div>

      {/* Resume Body */}
      <div className={compact ? 'space-y-4 p-4' : 'space-y-5 p-6'}>
        <div className="border-b border-slate-100 pb-4">
          <h3 className="text-xl font-bold tracking-tight text-slate-900">{cv.fullName}</h3>
          <p className="mt-0.5 text-sm font-semibold text-indigo-600">{cv.headline}</p>
          <div className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {cv.email && (
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5 text-slate-400" />
                {cv.email}
              </span>
            )}
            {cv.phone && (
              <span className="inline-flex items-center gap-1">
                <Phone className="h-3.5 w-3.5 text-slate-400" />
                {cv.phone}
              </span>
            )}
            {cv.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3.5 w-3.5 text-slate-400" />
                {cv.location}
              </span>
            )}
            {cv.linkedin && (
              <span className="inline-flex items-center gap-1">
                <Globe className="h-3.5 w-3.5 text-slate-400" />
                {cv.linkedin}
              </span>
            )}
          </div>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Professional Summary
          </h4>
          <p className="mt-1.5 text-sm leading-relaxed text-slate-700">{cv.summary}</p>
        </div>

        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Core Skills & ATS Keywords
          </h4>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {cv.skills.map((skill) => (
              <span
                key={skill}
                className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700"
              >
                {skill}
              </span>
            ))}
          </div>
        </div>

        <div>
          <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
            <Briefcase className="h-3.5 w-3.5" />
            Work Experience
          </h4>
          <div className="mt-2.5 space-y-3.5">
            {cv.experience.map((exp, idx) => (
              <div key={idx} className="rounded-lg border border-slate-100 bg-slate-50/50 p-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div className="text-sm font-semibold text-slate-900">
                    {exp.role} <span className="font-normal text-slate-600">— {exp.company}</span>
                  </div>
                  <span className="text-xs font-medium text-slate-500">{exp.period}</span>
                </div>
                <ul className="mt-2 space-y-1 text-xs leading-relaxed text-slate-700">
                  {exp.bullets.map((b, bIdx) => (
                    <li key={bIdx} className="flex items-start gap-2">
                      <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-indigo-500" />
                      <span>{b}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
              <GraduationCap className="h-3.5 w-3.5" />
              Education
            </h4>
            <div className="mt-2 space-y-1.5">
              {cv.education.map((edu, idx) => (
                <div key={idx} className="text-xs text-slate-700">
                  <div className="font-semibold text-slate-900">{edu.degree}</div>
                  <div className="text-slate-500">
                    {edu.institution} {edu.year ? `(${edu.year})` : ''}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {cv.certifications.length > 0 && (
            <div>
              <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-400">
                <Award className="h-3.5 w-3.5" />
                Certifications
              </h4>
              <ul className="mt-2 space-y-1 text-xs text-slate-700">
                {cv.certifications.map((c, idx) => (
                  <li key={idx}>• {c}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

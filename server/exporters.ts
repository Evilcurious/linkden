import * as XLSX from 'xlsx';
import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { ApplyKit, GeneratedCV, MatchedJob, SearchMeta } from '../shared/types.js';

export interface ExportBundle {
  cv: GeneratedCV | null;
  jobs: MatchedJob[];
  applyKit?: ApplyKit | null;
  meta?: SearchMeta | null;
}

export function buildExcelBuffer(bundle: ExportBundle): Buffer {
  const wb = XLSX.utils.book_new();

  // Sheet 1: Matched Jobs
  const jobRows =
    bundle.jobs.length > 0
      ? bundle.jobs.map((job, index) => ({
          Rank: index + 1,
          'Fit Tier': job.fitTier,
          'Match Score (%)': job.matchScore,
          'Job Title': job.title,
          Company: job.company,
          Location: job.location,
          'Work Type': job.workType,
          Salary: job.salary,
          Platform: job.platform,
          'Data Source':
            job.sourceMode === 'live-api'
              ? 'Live API'
              : job.sourceMode === 'ai-research'
                ? 'AI Job Research'
                : 'Smart Job Index',
          'Matched Skills': job.matchedSkills.join(', '),
          'Missing Skills': job.missingSkills.join(', '),
          'Why This Job Suits You': job.matchReason,
          'Apply URL': job.applyUrl,
          Posted: job.postedAt,
        }))
      : [
          {
            Rank: '-',
            Note: 'No matched jobs generated yet. Run a job search in Chat first.',
          },
        ];

  const jobsSheet = XLSX.utils.json_to_sheet(jobRows);
  jobsSheet['!cols'] = [
    { wch: 6 },
    { wch: 13 },
    { wch: 15 },
    { wch: 34 },
    { wch: 22 },
    { wch: 22 },
    { wch: 12 },
    { wch: 20 },
    { wch: 18 },
    { wch: 16 },
    { wch: 30 },
    { wch: 24 },
    { wch: 46 },
    { wch: 40 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, jobsSheet, 'Best Suited Jobs');

  // Sheet 2: Tailored CV
  if (bundle.cv) {
    const cv = bundle.cv;
    const cvRows: Array<{ Section: string; Field: string; Details: string }> = [
      { Section: 'Profile', Field: 'Full Name', Details: cv.fullName },
      { Section: 'Profile', Field: 'Headline / Target Role', Details: cv.headline },
      { Section: 'Profile', Field: 'Email', Details: cv.email },
      { Section: 'Profile', Field: 'Phone', Details: cv.phone },
      { Section: 'Profile', Field: 'Location', Details: cv.location },
      { Section: 'Profile', Field: 'LinkedIn', Details: cv.linkedin },
      { Section: 'Profile', Field: 'Portfolio', Details: cv.portfolio },
      { Section: 'Summary', Field: 'Professional Summary', Details: cv.summary },
      { Section: 'Skills', Field: 'Core Skills', Details: cv.skills.join(', ') },
      { Section: 'ATS', Field: 'ATS Keywords', Details: cv.atsKeywords.join(', ') },
    ];

    cv.experience.forEach((exp, idx) => {
      cvRows.push({
        Section: `Experience #${idx + 1}`,
        Field: `${exp.role} @ ${exp.company} (${exp.period})`,
        Details: exp.bullets.map((b) => `• ${b}`).join('\n'),
      });
    });

    cv.education.forEach((edu, idx) => {
      cvRows.push({
        Section: `Education #${idx + 1}`,
        Field: edu.degree,
        Details: `${edu.institution}${edu.year ? ` (${edu.year})` : ''}`,
      });
    });

    if (cv.certifications.length > 0) {
      cvRows.push({
        Section: 'Certifications',
        Field: 'Credentials',
        Details: cv.certifications.join(', '),
      });
    }

    const cvSheet = XLSX.utils.json_to_sheet(cvRows);
    cvSheet['!cols'] = [{ wch: 18 }, { wch: 34 }, { wch: 80 }];
    XLSX.utils.book_append_sheet(wb, cvSheet, 'Tailored CV');
  }

  // Sheet 3: Apply Copy-Paste Kit (if present)
  if (bundle.applyKit) {
    const applyRows = bundle.applyKit.fields.map((f) => ({
      Category: f.category.toUpperCase(),
      Field: f.label,
      'Copy-Paste Value': f.value,
    }));
    const applySheet = XLSX.utils.json_to_sheet(applyRows);
    applySheet['!cols'] = [{ wch: 14 }, { wch: 36 }, { wch: 85 }];
    XLSX.utils.book_append_sheet(wb, applySheet, 'Apply Copy-Paste Kit');
  }

  return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

export async function buildWordBuffer(bundle: ExportBundle): Promise<Buffer> {
  const children: Array<Paragraph | Table> = [];

  if (bundle.cv) {
    const cv = bundle.cv;
    children.push(
      new Paragraph({
        text: cv.fullName,
        heading: HeadingLevel.TITLE,
        alignment: AlignmentType.LEFT,
      }),
      new Paragraph({
        children: [
          new TextRun({ text: cv.headline, bold: true, size: 24, color: '2563EB' }),
        ],
        spacing: { after: 100 },
      }),
      new Paragraph({
        children: [
          new TextRun({
            text: [cv.email, cv.phone, cv.location, cv.linkedin, cv.portfolio]
              .filter(Boolean)
              .join('  |  '),
            size: 20,
            color: '475569',
          }),
        ],
        spacing: { after: 220 },
      }),
      new Paragraph({
        text: 'PROFESSIONAL SUMMARY',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 140, after: 80 },
      }),
      new Paragraph({
        text: cv.summary,
        spacing: { after: 180 },
      }),
      new Paragraph({
        text: 'CORE SKILLS & ATS KEYWORDS',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 120, after: 80 },
      }),
      new Paragraph({
        text: cv.skills.join('  •  '),
        spacing: { after: 180 },
      }),
      new Paragraph({
        text: 'WORK EXPERIENCE',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 120, after: 80 },
      }),
    );

    for (const exp of cv.experience) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: exp.role, bold: true, size: 22 }),
            new TextRun({ text: `  —  ${exp.company}`, size: 22 }),
            new TextRun({ text: `  (${exp.period})`, italics: true, color: '64748B', size: 20 }),
          ],
          spacing: { before: 100, after: 40 },
        }),
      );
      for (const bullet of exp.bullets) {
        children.push(
          new Paragraph({
            text: bullet,
            bullet: { level: 0 },
            spacing: { after: 40 },
          }),
        );
      }
    }

    children.push(
      new Paragraph({
        text: 'EDUCATION',
        heading: HeadingLevel.HEADING_2,
        spacing: { before: 160, after: 80 },
      }),
    );
    for (const edu of cv.education) {
      children.push(
        new Paragraph({
          children: [
            new TextRun({ text: edu.degree, bold: true }),
            new TextRun({ text: ` — ${edu.institution}${edu.year ? ` (${edu.year})` : ''}` }),
          ],
          spacing: { after: 60 },
        }),
      );
    }

    if (cv.certifications.length > 0) {
      children.push(
        new Paragraph({
          text: 'CERTIFICATIONS',
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 140, after: 80 },
        }),
        new Paragraph({
          text: cv.certifications.join('  •  '),
          spacing: { after: 180 },
        }),
      );
    }
  }

  if (bundle.jobs.length > 0) {
    children.push(
      new Paragraph({
        text: 'BEST SUITED JOB MATCHES',
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 360, after: 140 },
      }),
    );

    const best = bundle.jobs[0];
    children.push(
      new Paragraph({
        children: [
          new TextRun({ text: 'Recommended Top Pick: ', bold: true, color: '16A34A' }),
          new TextRun({
            text: `${best.title} at ${best.company} (${best.matchScore}% Match — ${best.fitTier})`,
            bold: true,
          }),
        ],
        spacing: { after: 80 },
      }),
      new Paragraph({
        text: `Why it suits you: ${best.matchReason}`,
        spacing: { after: 200 },
      }),
    );

    const headerRow = new TableRow({
      children: ['Match', 'Role & Company', 'Location / Salary', 'Why It Suits You'].map(
        (label) =>
          new TableCell({
            children: [
              new Paragraph({
                children: [new TextRun({ text: label, bold: true, size: 19 })],
              }),
            ],
            shading: { fill: 'F1F5F9' },
          }),
      ),
    });

    const jobRows = bundle.jobs.map(
      (job) =>
        new TableRow({
          children: [
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: `${job.matchScore}%`, bold: true }),
                    new TextRun({ text: `\n${job.fitTier}`, size: 18 }),
                  ],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: job.title, bold: true }),
                    new TextRun({ text: `\n${job.company} (${job.platform})`, size: 18 }),
                  ],
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  text: `${job.location}\n${job.workType} | ${job.salary}`,
                }),
              ],
            }),
            new TableCell({
              children: [
                new Paragraph({
                  text: `${job.matchReason}\nApply: ${job.applyUrl || 'See platform'}`,
                }),
              ],
            }),
          ],
        }),
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
          bottom: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
          left: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
          right: { style: BorderStyle.SINGLE, size: 1, color: 'CBD5E1' },
          insideHorizontal: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
          insideVertical: { style: BorderStyle.SINGLE, size: 1, color: 'E2E8F0' },
        },
        rows: [headerRow, ...jobRows],
      }),
    );
  }

  if (bundle.applyKit) {
    children.push(
      new Paragraph({
        text: `APPLICATION COPY-PASTE KIT — ${bundle.applyKit.jobTitle} (${bundle.applyKit.company})`,
        heading: HeadingLevel.HEADING_1,
        spacing: { before: 320, after: 140 },
      }),
    );
    for (const field of bundle.applyKit.fields) {
      children.push(
        new Paragraph({
          children: [new TextRun({ text: field.label, bold: true })],
          spacing: { before: 100, after: 30 },
        }),
        new Paragraph({
          text: field.value,
          spacing: { after: 100 },
        }),
      );
    }
  }

  const doc = new Document({
    sections: [
      {
        properties: {},
        children,
      },
    ],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

export function buildJsonString(bundle: ExportBundle): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      generator: 'LinkDen Career Studio',
      candidateCV: bundle.cv,
      bestSuitedJob: bundle.jobs[0] || null,
      matchedJobs: bundle.jobs,
      applyCopyPasteKit: bundle.applyKit || null,
      searchMeta: bundle.meta || null,
    },
    null,
    2,
  );
}

import { NextRequest } from 'next/server';
import { getCv, getJob, getProfile } from '@/lib/store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

function markdownToHtml(md: string): string {
  const escape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const inline = (s: string) =>
    escape(s)
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/(?<!\*)\*(?!\*)(.+?)(?<!\*)\*(?!\*)/g, '<em>$1</em>')
      .replace(/`(.+?)`/g, '<code>$1</code>')
      .replace(/\[(.+?)\]\((.+?)\)/g, '<a href="$2">$1</a>');
  const lines = md.split('\n');
  const out: string[] = [];
  let inList = false;
  for (const raw of lines) {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*[-*•]\s+(.*)$/);
    if (bullet) {
      if (!inList) { out.push('<ul>'); inList = true; }
      out.push(`<li>${inline(bullet[1])}</li>`);
      continue;
    }
    if (inList) { out.push('</ul>'); inList = false; }
    if (!line.trim()) continue;
    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) { out.push(`<h${h[1].length}>${inline(h[2])}</h${h[1].length}>`); continue; }
    out.push(`<p>${inline(line)}</p>`);
  }
  if (inList) out.push('</ul>');
  return out.join('\n');
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params;
  const cv = getCv(id);
  if (!cv) return new Response('Not found', { status: 404 });
  const format = req.nextUrl.searchParams.get('format') ?? 'html';
  const profile = getProfile(cv.profileId ?? undefined);
  const job = cv.jobId ? getJob(cv.jobId) : undefined;
  const name = (profile?.data.fullName || 'candidate').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
  const role = (job?.title ?? 'CV').replace(/[^\w\s-]/g, '').trim().split(/\s+/).slice(0, 3).join('-');
  const fileName = `${name}-${role}-CV`;

  if (format === 'md') {
    return new Response(cv.markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${fileName}.md"`,
        'Access-Control-Allow-Origin': '*',
      },
    });
  }

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${fileName}</title>
<style>
  @page { size: A4; margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  body { font-family: "Helvetica Neue", Arial, sans-serif; color: #171716; font-size: 10.5pt; line-height: 1.45; margin: 0 auto; max-width: 820px; padding: 28px; }
  h1 { font-size: 21pt; margin: 0 0 2px; letter-spacing: -.3px; }
  h2 { font-size: 11pt; text-transform: uppercase; letter-spacing: .09em; color: #936E22; border-bottom: 1.4px solid #D4AF37; padding-bottom: 3px; margin: 16px 0 7px; }
  h3 { font-size: 11pt; margin: 11px 0 1px; }
  p { margin: 3px 0; }
  ul { margin: 4px 0 8px; padding-left: 17px; }
  li { margin: 2.5px 0; }
  em { color: #4C4C47; font-style: normal; font-size: 9.6pt; }
  a { color: #936E22; text-decoration: none; }
  code { font-family: monospace; font-size: 9.6pt; }
  .toolbar { position: sticky; top: 0; background: #FDF9EC; border: 1px solid #E9C96D; border-radius: 10px; padding: 10px 14px; margin-bottom: 18px; font-size: 10pt; display: flex; gap: 12px; align-items: center; }
  .toolbar button { background: #D4AF37; color: #fff; border: 0; border-radius: 7px; padding: 7px 14px; font-weight: 600; cursor: pointer; font-size: 10pt; }
  @media print { .toolbar { display: none; } body { padding: 0; } }
</style></head>
<body>
<div class="toolbar"><strong>Jober CV</strong><span>Use “Save as PDF” in the print dialog to produce the file you upload.</span><button onclick="window.print()">Save as PDF</button></div>
${markdownToHtml(cv.markdown)}
</body></html>`;

  return new Response(html, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Disposition': `inline; filename="${fileName}.html"`,
      'Access-Control-Allow-Origin': '*',
    },
  });
}

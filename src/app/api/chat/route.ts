import { NextRequest } from 'next/server';
import { all, get, run, id as newId } from '@/lib/db';
import { streamComplete, hasProvider, NoProviderError } from '@/lib/ai/client';
import { AGENT_SYSTEM_PROMPT, agentContext } from '@/lib/ai/prompts';
import { TOOLS, executeTool, TOOL_LABELS, type Artifact } from '@/lib/agent/tools';
import { planWithoutModel } from '@/lib/agent/fallback';
import { getProfile, listPlatforms, listJobs, listApplications } from '@/lib/store';
import { getSettings } from '@/lib/secrets';
import { n8nStatus } from '@/lib/n8n';
import { notionStatus } from '@/lib/notion';
import { gmailStatus } from '@/lib/gmail';
import type { ChatMessage, ToolCall } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const MAX_STEPS = Number(process.env.JOBER_MAX_AGENT_STEPS || 8);

type SseEvent =
  | { type: 'meta'; conversationId: string; title: string }
  | { type: 'status'; label: string }
  | { type: 'tool'; name: string; label: string; args: Record<string, unknown> }
  | { type: 'tool-result'; name: string; ok: boolean; summary: string }
  | { type: 'artifact'; artifact: Artifact }
  | { type: 'delta'; value: string }
  | { type: 'done'; messageId: string }
  | { type: 'error'; message: string };

function summarise(tool: string, result: unknown): string {
  const r = result as Record<string, any>;
  if (!r || typeof r !== 'object') return 'done';
  if (r.error) return String(r.error).slice(0, 160);
  switch (tool) {
    case 'search_jobs': return `${r.found ?? 0} listings, ${r.scored ?? 0} scored · ${(r.platforms ?? []).filter((p: any) => p.ok).length}/${(r.platforms ?? []).length} platforms responded`;
    case 'score_jobs': return `${r.scored ?? 0} jobs scored${r.usedAi ? '' : ' (heuristic)'}`;
    case 'list_jobs': return `${r.count ?? 0} jobs`;
    case 'prepare_application': return `${(r.prepared ?? []).length} CVs tailored${(r.errors ?? []).length ? `, ${r.errors.length} failed` : ''}`;
    case 'approve_application': return `${r.ready ?? 0} prefilled links ready`;
    case 'mark_applied': return `${r.marked ?? 0} marked applied`;
    case 'check_inbox': return `${r.relevant ?? 0} relevant emails · ${r.statusesUpdated ?? 0} statuses updated`;
    case 'sync_notion': return `${r.push?.synced ?? 0} pushed, ${r.pull?.updated ?? 0} pulled`;
    case 'update_profile': return `${(r.savedFields ?? []).length} fields saved`;
    case 'pipeline_summary': return `${r.stats?.applied ?? 0} applied · ${r.stats?.interviews ?? 0} interviews · ${r.stats?.offers ?? 0} offers`;
    default: return 'done';
  }
}

function loadHistory(conversationId: string, limit = 24): ChatMessage[] {
  const rows = all<{ role: string; content: string; tool_calls: string | null }>(
    'SELECT role, content, tool_calls FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
    conversationId,
  ).slice(-limit);
  const out: ChatMessage[] = [];
  for (const r of rows) {
    if (r.role === 'user' || r.role === 'assistant') {
      const toolCalls: ToolCall[] | undefined = r.tool_calls ? JSON.parse(r.tool_calls) : undefined;
      if (r.role === 'assistant' && !r.content && !toolCalls?.length) continue;
      out.push({ role: r.role, content: r.content, toolCalls });
    }
  }
  // Keep the transcript valid: an assistant tool_call must be followed by results,
  // which we don't persist — so strip orphaned tool calls from replayed history.
  return out.map((m) => (m.toolCalls ? { role: m.role, content: m.content || '(ran tools)' } : m));
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const userText = String(body.message ?? '').trim();
  if (!userText) return new Response(JSON.stringify({ error: 'message is required' }), { status: 400 });

  let conversationId = String(body.conversationId ?? '');
  const profile = getProfile(body.profileId);
  let title = 'New chat';

  if (conversationId) {
    const row = get<{ title: string }>('SELECT title FROM conversations WHERE id = ?', conversationId);
    if (!row) conversationId = '';
    else title = row.title;
  }
  if (!conversationId) {
    conversationId = newId('conv');
    title = userText.slice(0, 60) + (userText.length > 60 ? '…' : '');
    run('INSERT INTO conversations (id,title,profile_id) VALUES (?,?,?)', conversationId, title, profile?.id ?? null);
  } else {
    const count = get<{ c: number }>('SELECT COUNT(*) AS c FROM messages WHERE conversation_id = ?', conversationId)?.c ?? 0;
    if (count === 0) {
      title = userText.slice(0, 60) + (userText.length > 60 ? '…' : '');
      run('UPDATE conversations SET title = ? WHERE id = ?', title, conversationId);
    }
  }
  run('INSERT INTO messages (id,conversation_id,role,content) VALUES (?,?,?,?)', newId('msg'), conversationId, 'user', userText);
  run(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`, conversationId);

  const encoder = new TextEncoder();
  const convId = conversationId;
  const convTitle = title;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (event: SseEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };
      const close = () => {
        if (closed) return;
        closed = true;
        try { controller.close(); } catch { /* already closed */ }
      };

      let assistantText = '';
      const usedTools: { name: string; args: Record<string, unknown> }[] = [];

      try {
        send({ type: 'meta', conversationId: convId, title: convTitle });

        const settings = getSettings();
        const context = agentContext(profile, {
          demoMode: settings.demoMode,
          requireCvApproval: settings.requireCvApproval,
          enabledPlatforms: listPlatforms(true).map((p) => ({ name: p.name, adapter: p.adapter })),
          storedJobs: listJobs({ limit: 1000 }).length,
          applications: listApplications({ limit: 1000 }).length,
          n8n: n8nStatus(),
          notion: notionStatus(),
          gmail: gmailStatus(),
          today: new Date().toISOString().slice(0, 10),
        });

        if (!hasProvider()) {
          // Rule-based router: still executes real tools.
          const plan = planWithoutModel(userText);
          send({ type: 'status', label: 'Planning (rule-based mode)' });
          for (const step of plan.steps) {
            send({ type: 'tool', name: step.tool, label: TOOL_LABELS[step.tool] ?? step.tool, args: step.args });
            const outcome = await executeTool(step.tool, step.args, req);
            usedTools.push({ name: step.tool, args: step.args });
            const ok = !(outcome.result as Record<string, unknown>)?.error;
            send({ type: 'tool-result', name: step.tool, ok, summary: summarise(step.tool, outcome.result) });
            for (const artifact of outcome.artifacts ?? []) send({ type: 'artifact', artifact });
          }
          assistantText = plan.reply;
          for (const chunk of assistantText.match(/[\s\S]{1,24}/g) ?? []) send({ type: 'delta', value: chunk });
        } else {
          const messages: ChatMessage[] = [
            { role: 'system', content: AGENT_SYSTEM_PROMPT },
            { role: 'system', content: context },
            ...loadHistory(convId, 20).slice(0, -1),
            { role: 'user', content: userText },
          ];

          for (let step = 0; step < MAX_STEPS; step++) {
            let stepText = '';
            let calls: ToolCall[] = [];
            send({ type: 'status', label: step === 0 ? 'Thinking' : 'Thinking about the results' });

            for await (const ev of streamComplete({ messages, tools: TOOLS, temperature: 0.3, maxTokens: 4096 })) {
              if (ev.type === 'text') {
                stepText += ev.value;
                assistantText += ev.value;
                send({ type: 'delta', value: ev.value });
              } else if (ev.type === 'tool') {
                calls = ev.calls;
              }
            }

            if (!calls.length) break;

            messages.push({ role: 'assistant', content: stepText, toolCalls: calls });
            for (const call of calls) {
              const label = TOOL_LABELS[call.name] ?? call.name;
              send({ type: 'status', label });
              send({ type: 'tool', name: call.name, label, args: call.arguments });
              let outcome;
              try {
                outcome = await executeTool(call.name, call.arguments ?? {}, req);
              } catch (e) {
                outcome = { result: { error: e instanceof Error ? e.message : String(e) } };
              }
              usedTools.push({ name: call.name, args: call.arguments ?? {} });
              const ok = !(outcome.result as Record<string, unknown>)?.error;
              send({ type: 'tool-result', name: call.name, ok, summary: summarise(call.name, outcome.result) });
              for (const artifact of outcome.artifacts ?? []) send({ type: 'artifact', artifact });
              messages.push({
                role: 'tool',
                toolCallId: call.id,
                name: call.name,
                content: JSON.stringify(outcome.result).slice(0, 24000),
              });
            }
            if (step === MAX_STEPS - 1) {
              messages.push({ role: 'user', content: 'Step limit reached. Summarise what you completed and what remains, without calling more tools.' });
              for await (const ev of streamComplete({ messages, temperature: 0.3, maxTokens: 1500 })) {
                if (ev.type === 'text') { assistantText += ev.value; send({ type: 'delta', value: ev.value }); }
              }
            }
          }
        }

        if (!assistantText.trim()) {
          assistantText = 'Done — see the results above.';
          send({ type: 'delta', value: assistantText });
        }
        const messageId = newId('msg');
        run(
          'INSERT INTO messages (id,conversation_id,role,content,tool_calls) VALUES (?,?,?,?,?)',
          messageId, convId, 'assistant', assistantText, usedTools.length ? JSON.stringify(usedTools) : null,
        );
        run(`UPDATE conversations SET updated_at = datetime('now') WHERE id = ?`, convId);
        send({ type: 'done', messageId });
      } catch (e) {
        const message = e instanceof NoProviderError ? e.message : e instanceof Error ? e.message : String(e);
        send({ type: 'error', message });
        const fallbackText = assistantText.trim()
          ? `${assistantText}\n\n_Stopped early: ${message}_`
          : `I hit a problem: **${message}**\n\nCheck Settings → AI providers (key, model name, base URL) and try again.`;
        run('INSERT INTO messages (id,conversation_id,role,content) VALUES (?,?,?,?)', newId('msg'), convId, 'assistant', fallbackText);
        if (!assistantText.trim()) send({ type: 'delta', value: fallbackText });
        send({ type: 'done', messageId: 'error' });
      } finally {
        close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  });
}

export async function GET(req: NextRequest) {
  const conversationId = req.nextUrl.searchParams.get('conversationId');
  if (conversationId) {
    const rows = all(
      'SELECT id, role, content, tool_calls, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC, rowid ASC',
      conversationId,
    );
    return Response.json({
      messages: rows.map((r) => ({
        id: r.id, role: r.role, content: r.content,
        toolCalls: r.tool_calls ? JSON.parse(r.tool_calls as string) : null,
        createdAt: r.created_at,
      })),
    });
  }
  const rows = all('SELECT id, title, created_at, updated_at FROM conversations ORDER BY updated_at DESC LIMIT 60');
  return Response.json({
    conversations: rows.map((r) => ({ id: r.id, title: r.title, createdAt: r.created_at, updatedAt: r.updated_at })),
  });
}

export async function DELETE(req: NextRequest) {
  const conversationId = req.nextUrl.searchParams.get('conversationId');
  if (!conversationId) return new Response('conversationId required', { status: 400 });
  run('DELETE FROM messages WHERE conversation_id = ?', conversationId);
  run('DELETE FROM conversations WHERE id = ?', conversationId);
  return Response.json({ ok: true });
}

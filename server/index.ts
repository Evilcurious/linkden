import express from 'express';
import cors from 'cors';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  AIMode,
  AIProviderType,
  AppSettings,
  ChatMessage,
  GeneratedCV,
  MatchedJob,
} from '../shared/types.js';
import {
  getActiveAIProvider,
  loadSession,
  loadSettings,
  saveSession,
  saveSettings,
} from './storage.js';
import {
  detectUserIntent,
  fetchModelsForProvider,
  generateApplyKitForJob,
  generateChatNarrative,
  generateCVFromInput,
} from './aiClient.js';
import { searchAndMatchJobs } from './jobSearch.js';
import { buildExcelBuffer, buildJsonString, buildWordBuffer } from './exporters.js';

const PORT = Number(process.env.PORT || 3000);
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
});

process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
});

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);

  app.use(cors());
  app.use(express.json({ limit: '4mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'linkden-career-studio' });
  });

  app.get('/api/settings', (_req, res) => {
    res.json(loadSettings());
  });

  app.put('/api/settings', (req, res) => {
    const incoming = req.body as AppSettings;
    const saved = saveSettings(incoming);
    res.json(saved);
  });

  app.post('/api/ai/fetch-models', async (req, res) => {
    try {
      const { providerType, apiKey, baseUrl, customHeaders } = req.body as {
        providerType: AIProviderType;
        apiKey: string;
        baseUrl: string;
        customHeaders?: string;
      };
      const result = await fetchModelsForProvider({
        providerType,
        apiKey: apiKey || '',
        baseUrl: baseUrl || '',
        customHeaders,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({
        models: [],
        source: 'fallback',
        message: err instanceof Error ? err.message : 'Failed to fetch models',
      });
    }
  });

  app.get('/api/session', (_req, res) => {
    res.json(loadSession());
  });

  app.delete('/api/session', (_req, res) => {
    const cleared = saveSession({
      messages: [],
      latestCV: null,
      latestJobs: [],
      bestJobId: null,
      latestApplyKit: null,
      latestSearchMeta: null,
    });
    res.json(cleared);
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const {
        message,
        activeCandidatePresetId,
        targetJobId,
        aiMode: requestedAiMode,
        aiProviderId,
      } = req.body as {
        message: string;
        activeCandidatePresetId?: string | null;
        targetJobId?: string;
        aiMode?: AIMode;
        aiProviderId?: string;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const settings = loadSettings();
      const session = loadSession();

      const presetId =
        activeCandidatePresetId !== undefined
          ? activeCandidatePresetId
          : settings.activeCandidatePresetId;
      const activePreset =
        settings.candidatePresets.find((p) => p.id === presetId) || null;

      const provider =
        (aiProviderId
          ? settings.aiProviders.find((p) => p.id === aiProviderId)
          : undefined) || getActiveAIProvider(settings);

      const aiMode: AIMode = requestedAiMode || settings.defaultAiMode || 'ai-research';

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: message.trim(),
        timestamp: new Date().toISOString(),
        aiMode,
        providerName: provider.name,
      };

      const intent = detectUserIntent(message);
      let cv: GeneratedCV | null = session.latestCV;
      let jobs: MatchedJob[] = session.latestJobs;
      let bestJobId: string | null = session.bestJobId;
      let searchMeta = session.latestSearchMeta;
      let applyKit = session.latestApplyKit;
      let aiError: string | undefined;

      if (intent === 'cv_and_jobs' || intent === 'cv_only') {
        const cvResult = await generateCVFromInput({
          userText: message,
          preset: activePreset,
          existingCV: session.latestCV,
          provider,
          aiMode,
        });
        cv = cvResult.cv;
        if (cvResult.aiError) aiError = cvResult.aiError;
      }

      if (intent === 'cv_and_jobs' || intent === 'jobs_only') {
        if (!cv) {
          const cvResult = await generateCVFromInput({
            userText: message,
            preset: activePreset,
            existingCV: null,
            provider,
            aiMode,
          });
          cv = cvResult.cv;
          if (cvResult.aiError) aiError = cvResult.aiError;
        }
        const searchResult = await searchAndMatchJobs({
          cv,
          platforms: settings.jobPlatforms,
          provider,
          aiMode,
          queryHint: cv.headline,
          locationHint: cv.location,
          skipExternalAI: Boolean(aiError),
        });
        jobs = searchResult.jobs;
        bestJobId = searchResult.bestJobId;
        searchMeta = searchResult.meta;
      }

      if (intent === 'apply') {
        if (!cv) {
          const cvResult = await generateCVFromInput({
            userText: message,
            preset: activePreset,
            existingCV: null,
            provider,
            aiMode,
          });
          cv = cvResult.cv;
          if (cvResult.aiError) aiError = cvResult.aiError;
        }

        const lowerMsg = message.toLowerCase();
        let chosenJob =
          (targetJobId ? jobs.find((j) => j.id === targetJobId) : undefined) ||
          jobs.find(
            (j) =>
              lowerMsg.includes(j.title.toLowerCase()) ||
              lowerMsg.includes(j.company.toLowerCase()),
          ) ||
          jobs[0];

        if (!chosenJob) {
          const searchResult = await searchAndMatchJobs({
            cv,
            platforms: settings.jobPlatforms,
            provider,
            aiMode,
            queryHint: message,
            locationHint: cv.location,
            skipExternalAI: Boolean(aiError),
          });
          jobs = searchResult.jobs;
          bestJobId = searchResult.bestJobId;
          searchMeta = searchResult.meta;
          chosenJob = jobs[0];
        }

        if (chosenJob) {
          const kitRes = await generateApplyKitForJob({
            cv,
            job: chosenJob,
            preset: activePreset,
            provider,
          });
          applyKit = kitRes.applyKit;
        }
      }

      const narrative = await generateChatNarrative({
        intent,
        userText: message,
        cv,
        jobs: intent === 'cv_and_jobs' || intent === 'jobs_only' ? jobs : undefined,
        applyKit: intent === 'apply' ? applyKit : undefined,
        researchBrief:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? searchMeta?.researchBrief
            : undefined,
        platformErrors:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? searchMeta?.platformErrors
            : undefined,
        provider,
        aiMode,
        aiError,
      });

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: narrative,
        timestamp: new Date().toISOString(),
        aiMode,
        providerName: provider.name,
        cv:
          intent === 'cv_and_jobs' || intent === 'cv_only'
            ? cv || undefined
            : undefined,
        jobs:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? jobs
            : undefined,
        bestJobId:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? bestJobId || undefined
            : undefined,
        applyKit: intent === 'apply' && applyKit ? applyKit : undefined,
        searchMeta:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? searchMeta || undefined
            : undefined,
      };

      const nextSession = saveSession({
        messages: [...session.messages, userMsg, assistantMsg],
        latestCV: cv,
        latestJobs: jobs,
        bestJobId,
        latestApplyKit: applyKit,
        latestSearchMeta: searchMeta,
      });

      res.json({ message: assistantMsg, session: nextSession });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chat processing error',
      });
    }
  });

  app.post('/api/apply-kit', async (req, res) => {
    try {
      const { jobId, job, activeCandidatePresetId, aiProviderId } = req.body as {
        jobId?: string;
        job?: MatchedJob;
        activeCandidatePresetId?: string | null;
        aiProviderId?: string;
      };

      const settings = loadSettings();
      const session = loadSession();

      const presetId =
        activeCandidatePresetId !== undefined
          ? activeCandidatePresetId
          : settings.activeCandidatePresetId;
      const activePreset =
        settings.candidatePresets.find((p) => p.id === presetId) || null;

      const provider =
        (aiProviderId
          ? settings.aiProviders.find((p) => p.id === aiProviderId)
          : undefined) || getActiveAIProvider(settings);

      let cv = session.latestCV;
      if (!cv) {
        const cvRes = await generateCVFromInput({
          userText: '',
          preset: activePreset,
          existingCV: null,
          provider,
          aiMode: settings.defaultAiMode,
        });
        cv = cvRes.cv;
      }

      const targetJob =
        job ||
        session.latestJobs.find((j) => j.id === jobId) ||
        session.latestJobs[0];

      if (!targetJob) {
        res.status(404).json({ error: 'Job not found in current session.' });
        return;
      }

      const { applyKit } = await generateApplyKitForJob({
        cv,
        job: targetJob,
        preset: activePreset,
        provider,
      });

      const userMsg: ChatMessage = {
        id: `msg-${Date.now()}-u`,
        role: 'user',
        content: `I want to apply for ${targetJob.title} at ${targetJob.company}. Give me all copy-paste details for the application page.`,
        timestamp: new Date().toISOString(),
      };

      const assistantMsg: ChatMessage = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant',
        content: `Here is your tailored **Apply Page Copy-Paste Kit** for **${targetJob.title}** at **${targetJob.company}** (${targetJob.matchScore}% Match). Click **Copy** on any box to paste directly into the application form!`,
        timestamp: new Date().toISOString(),
        applyKit,
      };

      const nextSession = saveSession({
        ...session,
        latestCV: cv,
        latestApplyKit: applyKit,
        messages: [...session.messages, userMsg, assistantMsg],
      });

      res.json({ applyKit, session: nextSession });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build Apply Kit',
      });
    }
  });

  app.get('/api/export/:format', async (req, res) => {
    try {
      const format = req.params.format.toLowerCase();
      const session = loadSession();
      const bundle = {
        cv: session.latestCV,
        jobs: session.latestJobs,
        applyKit: session.latestApplyKit,
        meta: session.latestSearchMeta,
      };

      const slug = (bundle.cv?.fullName || 'linkden-career')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      if (format === 'excel' || format === 'xlsx') {
        const buffer = buildExcelBuffer(bundle);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${slug}-cv-and-jobs.xlsx"`,
        );
        res.send(buffer);
        return;
      }

      if (format === 'word' || format === 'docx') {
        const buffer = await buildWordBuffer(bundle);
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        );
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${slug}-cv-and-jobs.docx"`,
        );
        res.send(buffer);
        return;
      }

      if (format === 'json') {
        const jsonText = buildJsonString(bundle);
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="${slug}-cv-and-jobs.json"`,
        );
        res.send(jsonText);
        return;
      }

      res.status(400).json({ error: 'Unsupported format. Use excel, word, or json.' });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Export error',
      });
    }
  });

  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        hmr: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found. Run npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`LinkDen Career Studio running on http://localhost:${PORT}`);
  });
}

startServer();

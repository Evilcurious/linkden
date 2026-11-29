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
  SearchScope,
} from '../shared/types.js';
import {
  createNewChat,
  deleteChat,
  deriveChatTitle,
  getActiveAIProvider,
  getActiveChat,
  loadChatStore,
  loadSettings,
  renameChat,
  saveChatStore,
  saveSettings,
  selectChat,
  summarizeChats,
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

  // Multi-chat endpoints
  app.get('/api/chats', (_req, res) => {
    const store = loadChatStore();
    const activeChat = getActiveChat(store);
    res.json({
      activeChatId: activeChat.id,
      activeChat,
      chats: summarizeChats(store),
    });
  });

  app.post('/api/chats', (req, res) => {
    const { title } = (req.body || {}) as { title?: string };
    const { store, chat } = createNewChat(title || 'New Job Search');
    res.json({
      activeChatId: chat.id,
      activeChat: chat,
      chats: summarizeChats(store),
    });
  });

  app.post('/api/chats/:id/select', (req, res) => {
    const result = selectChat(req.params.id);
    if (!result) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json({
      activeChatId: result.chat.id,
      activeChat: result.chat,
      chats: summarizeChats(result.store),
    });
  });

  app.patch('/api/chats/:id', (req, res) => {
    const { title } = (req.body || {}) as { title?: string };
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }
    const result = renameChat(req.params.id, title);
    if (!result) {
      res.status(404).json({ error: 'Chat not found.' });
      return;
    }
    res.json({
      activeChatId: result.store.activeChatId,
      chat: result.chat,
      chats: summarizeChats(result.store),
    });
  });

  app.delete('/api/chats/:id', (req, res) => {
    const result = deleteChat(req.params.id);
    res.json({
      activeChatId: result.activeChat.id,
      activeChat: result.activeChat,
      chats: summarizeChats(result.store),
    });
  });

  // Legacy single-session compatibility routes
  app.get('/api/session', (_req, res) => {
    const store = loadChatStore();
    res.json(getActiveChat(store));
  });

  app.delete('/api/session', (_req, res) => {
    const store = loadChatStore();
    const active = getActiveChat(store);
    const result = deleteChat(active.id);
    res.json(result.activeChat);
  });

  app.post('/api/chat', async (req, res) => {
    try {
      const {
        chatId,
        message,
        activeCandidatePresetId,
        targetJobId,
        aiMode: requestedAiMode,
        aiProviderId,
        searchScope = 'worldwide',
      } = req.body as {
        chatId?: string;
        message: string;
        activeCandidatePresetId?: string | null;
        targetJobId?: string;
        aiMode?: AIMode;
        aiProviderId?: string;
        searchScope?: SearchScope;
      };

      if (!message || !message.trim()) {
        res.status(400).json({ error: 'Message is required.' });
        return;
      }

      const settings = loadSettings();
      const store = loadChatStore();
      const chat = getActiveChat(store, chatId);
      store.activeChatId = chat.id;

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
      let cv: GeneratedCV | null = chat.latestCV;
      let jobs: MatchedJob[] = chat.latestJobs;
      let bestJobId: string | null = chat.bestJobId;
      let searchMeta = chat.latestSearchMeta;
      let applyKit = chat.latestApplyKit;
      let seenJobKeys = [...(chat.seenJobKeys || [])];
      let aiError: string | undefined;

      if (intent === 'cv_and_jobs' || intent === 'cv_only') {
        const cvResult = await generateCVFromInput({
          userText: message,
          preset: activePreset,
          existingCV: chat.latestCV,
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
          searchScope,
          excludeJobKeys: seenJobKeys,
          skipExternalAI: Boolean(aiError),
        });
        jobs = searchResult.jobs;
        bestJobId = searchResult.bestJobId;
        searchMeta = searchResult.meta;
        if (searchResult.newlyShownKeys.length > 0) {
          seenJobKeys = Array.from(new Set([...seenJobKeys, ...searchResult.newlyShownKeys]));
        }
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
            searchScope,
            excludeJobKeys: seenJobKeys,
            skipExternalAI: Boolean(aiError),
          });
          jobs = searchResult.jobs;
          bestJobId = searchResult.bestJobId;
          searchMeta = searchResult.meta;
          if (searchResult.newlyShownKeys.length > 0) {
            seenJobKeys = Array.from(new Set([...seenJobKeys, ...searchResult.newlyShownKeys]));
          }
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
        excludedDuplicatesCount:
          intent === 'cv_and_jobs' || intent === 'jobs_only'
            ? searchMeta?.excludedDuplicatesCount
            : 0,
        searchScope,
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

      const isDefaultTitle =
        chat.title === 'New Job Search' || chat.title === 'Saved Session';
      chat.title = isDefaultTitle ? deriveChatTitle(message, cv) : chat.title;
      chat.updatedAt = new Date().toISOString();
      chat.messages = [...chat.messages, userMsg, assistantMsg];
      chat.latestCV = cv;
      chat.latestJobs = jobs;
      chat.bestJobId = bestJobId;
      chat.latestApplyKit = applyKit;
      chat.latestSearchMeta = searchMeta;
      chat.seenJobKeys = seenJobKeys;

      saveChatStore(store);

      res.json({
        message: assistantMsg,
        chat,
        session: chat,
        chats: summarizeChats(store),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Chat processing error',
      });
    }
  });

  app.post('/api/apply-kit', async (req, res) => {
    try {
      const { chatId, jobId, job, activeCandidatePresetId, aiProviderId } = req.body as {
        chatId?: string;
        jobId?: string;
        job?: MatchedJob;
        activeCandidatePresetId?: string | null;
        aiProviderId?: string;
      };

      const settings = loadSettings();
      const store = loadChatStore();
      const chat = getActiveChat(store, chatId);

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

      let cv = chat.latestCV;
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
        chat.latestJobs.find((j) => j.id === jobId) ||
        chat.latestJobs[0];

      if (!targetJob) {
        res.status(404).json({ error: 'Job not found in current chat.' });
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

      chat.latestCV = cv;
      chat.latestApplyKit = applyKit;
      chat.messages = [...chat.messages, userMsg, assistantMsg];
      chat.updatedAt = new Date().toISOString();
      saveChatStore(store);

      res.json({
        applyKit,
        chat,
        session: chat,
        chats: summarizeChats(store),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to build Apply Kit',
      });
    }
  });

  app.get('/api/export/:format', async (req, res) => {
    try {
      const format = req.params.format.toLowerCase();
      const chatId = typeof req.query.chatId === 'string' ? req.query.chatId : undefined;
      const store = loadChatStore();
      const chat = getActiveChat(store, chatId);
      const bundle = {
        cv: chat.latestCV,
        jobs: chat.latestJobs,
        applyKit: chat.latestApplyKit,
        meta: chat.latestSearchMeta,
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

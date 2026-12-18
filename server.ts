import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { applicationDefault, cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type Auth as FirebaseAdminAuth } from 'firebase-admin/auth';
import {
  extractBearerToken,
  getFirebaseAuthErrorCode,
  isVerifiedOwnerClaims,
  parseFirebaseServiceAccountJson,
} from './serverAuth.ts';
import {
  WorkspaceAuthError,
  WorkspaceAuthStore,
  type WorkspaceSessionRecord,
  type WorkspaceUserRecord,
  type WorkspaceUserRole,
} from './workspaceAuth.ts';

function loadFirebaseConfigProjectId(): string {
  try {
    const raw = fs.readFileSync(new URL('./firebase-applet-config.json', import.meta.url), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: unknown };
    return typeof parsed.projectId === 'string' ? parsed.projectId.trim() : '';
  } catch {
    return '';
  }
}

const firebaseConfigProjectId = loadFirebaseConfigProjectId();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const GEMINI_MODEL = 'gemini-4-hydrogen';

function tryGetFirebaseAuth(): FirebaseAdminAuth | null {
  try {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    const hasExplicitCreds = Boolean(serviceAccountJson || process.env.GOOGLE_APPLICATION_CREDENTIALS);
    if (!hasExplicitCreds && process.env.NODE_ENV === 'production') {
      return null;
    }
    const credential = serviceAccountJson
      ? cert(parseFirebaseServiceAccountJson(serviceAccountJson))
      : applicationDefault();
    const appInstance =
      getApps().find((app) => app.name === 'toquefinal-server') ??
      initializeApp(
        {
          projectId: process.env.FIREBASE_PROJECT_ID || firebaseConfigProjectId,
          credential,
        },
        'toquefinal-server'
      );
    return getAuth(appInstance);
  } catch {
    return null;
  }
}

const INVALID_FIREBASE_TOKEN_CODES = new Set([
  'auth/argument-error',
  'auth/id-token-expired',
  'auth/id-token-revoked',
  'auth/invalid-id-token',
  'auth/user-disabled',
  'auth/user-not-found',
]);

function getGeminiApiKey(): string {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key || key === 'MY_GEMINI_API_KEY') return '';
  return key;
}

function createGeminiClient(): GoogleGenAI | null {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractInteractionText(interaction: unknown): string {
  if (!interaction || typeof interaction !== 'object') return '';
  const outputs = (interaction as { outputs?: Array<{ type?: string; text?: string }> }).outputs;
  if (!Array.isArray(outputs) || outputs.length === 0) return '';
  for (let i = outputs.length - 1; i >= 0; i -= 1) {
    const out = outputs[i];
    if (out && typeof out.text === 'string' && out.text.trim()) {
      return out.text.trim();
    }
  }
  return '';
}

function stripJsonFences(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

function clampString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

async function runGeminiJsonInteraction<T>(params: {
  ai: GoogleGenAI;
  systemInstruction: string;
  userPayload: unknown;
  schema: Record<string, unknown>;
}): Promise<T> {
  const serialized = JSON.stringify(params.userPayload).slice(0, 64_000);
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let interaction: Awaited<ReturnType<typeof params.ai.interactions.create>>;
  try {
    interaction = await Promise.race([
      params.ai.interactions.create({
        model: GEMINI_MODEL,
        system_instruction: params.systemInstruction,
        input: serialized,
        store: false,
        response_mime_type: 'application/json',
        response_format: params.schema as never,
      }),
      new Promise<never>((_, reject) => {
        timeout = setTimeout(
          () => reject(new Error('Tempo limite excedido na resposta da IA (45s).')),
          45_000
        );
      }),
    ]);
  } finally {
    if (timeout) clearTimeout(timeout);
  }

  const text = stripJsonFences(extractInteractionText(interaction));
  if (!text) {
    throw new Error('A IA retornou uma resposta vazia.');
  }
  return JSON.parse(text) as T;
}

interface WorkspaceRequest extends Request {
  workspaceAuth?: {
    token: string;
    session: WorkspaceSessionRecord;
    user: WorkspaceUserRecord;
  };
}

export async function createServerApp(options?: { dataDir?: string }) {
  const app = express();
  const authStore = new WorkspaceAuthStore({ dataDir: options?.dataDir });
  const firebaseAuth = tryGetFirebaseAuth();

  app.set('trust proxy', 1);
  app.use('/api/auth/workspace-state', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '512kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    const serviceAccountJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON?.trim();
    res.json({
      status: 'ok',
      aiConfigured: Boolean(getGeminiApiKey()),
      firebaseAdminConfigured: Boolean(serviceAccountJson || process.env.GOOGLE_APPLICATION_CREDENTIALS),
      independentAuthReady: true,
      model: GEMINI_MODEL,
    });
  });

  const requireWorkspaceAuth = (req: WorkspaceRequest, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      res.status(401).json({ error: 'Sessão não informada. Entre com seu login da loja.' });
      return;
    }
    const verified = authStore.verifySessionToken(token);
    if (!verified) {
      res.status(401).json({ error: 'Sessão expirada, inválida ou encerrada pela Conta Mestre.' });
      return;
    }
    req.workspaceAuth = {
      token,
      session: verified.session,
      user: verified.user,
    };
    next();
  };

  const handleWorkspaceError = (res: Response, err: unknown) => {
    if (err instanceof WorkspaceAuthError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    const msg = err instanceof Error ? err.message : 'Erro interno de autenticação.';
    res.status(500).json({ error: msg });
  };

  app.get('/api/auth/status', (_req: Request, res: Response) => {
    res.json(authStore.getAuthStatus());
  });

  app.post('/api/auth/setup', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = authStore.setupInitialOwner({
        email: clampString(body.email, 200),
        name: clampString(body.name, 120),
        password: typeof body.password === 'string' ? body.password : '',
        pin: typeof body.pin === 'string' ? body.pin : '',
        businessName: clampString(body.businessName, 120),
        userAgent: req.header('user-agent') || '',
      });
      res.status(201).json(result);
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/login', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = authStore.loginWithPassword({
        email: clampString(body.email, 200),
        password: typeof body.password === 'string' ? body.password : '',
        pin: typeof body.pin === 'string' ? body.pin : '',
        clientKey: req.ip || 'local',
        userAgent: req.header('user-agent') || '',
      });
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/register-staff', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const staff = authStore.registerStaffRequest({
        name: clampString(body.name, 120),
        email: clampString(body.email, 200),
        password: typeof body.password === 'string' ? body.password : '',
        role: clampString(body.role, 32),
        pin: typeof body.pin === 'string' ? body.pin : '',
        whatsapp: clampString(body.whatsapp, 30),
        notes: clampString(body.notes, 300),
        clientKey: req.ip || 'local',
      });
      res.status(201).json({
        staff,
        message: 'Cadastro enviado! Aguardando liberação da Conta Mestre (tarcisiodmt@gmail.com) para entrar.',
      });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/verify-master-pin', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const pin = typeof body.pin === 'string' ? body.pin : '';
      authStore.verifyMasterPin(pin, req.ip || 'local');
      res.json({ ok: true });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/mfa', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const result = authStore.verifyMfaChallenge({
        challengeToken: clampString(body.challengeToken, 200),
        pin: typeof body.pin === 'string' ? body.pin : '',
        clientKey: req.ip || 'local',
      });
      res.json(result);
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.get('/api/auth/me', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    const authCtx = req.workspaceAuth!;
    res.json({
      session: {
        id: authCtx.session.id,
        userId: authCtx.session.userId,
        email: authCtx.session.email,
        displayName: authCtx.session.displayName,
        role: authCtx.session.role,
        isMaster: authCtx.session.isMaster,
        userAgent: authCtx.session.userAgent,
        createdAt: authCtx.session.createdAt,
        lastSeenAt: authCtx.session.lastSeenAt,
        expiresAt: authCtx.session.expiresAt,
        isCurrent: true,
      },
      user: {
        id: authCtx.user.id,
        name: authCtx.user.name,
        email: authCtx.user.email,
        role: authCtx.user.role,
        status: authCtx.user.status,
        isMaster: authCtx.user.isMaster,
        pinEnabled: authCtx.user.pinEnabled,
        commissionPercent: authCtx.user.commissionPercent,
        monthlyGoal: authCtx.user.monthlyGoal,
        whatsapp: authCtx.user.whatsapp,
      },
    });
  });

  app.post('/api/auth/logout', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    authStore.revokeSessionByToken(req.workspaceAuth!.token);
    res.json({ ok: true });
  });

  app.get('/api/auth/sessions', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const sessions = authStore.listActiveSessions({
        user: req.workspaceAuth!.user,
        currentSessionId: req.workspaceAuth!.session.id,
      });
      res.json({ sessions });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/sessions/:id/revoke', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const revoked = authStore.revokeSessionById(req.workspaceAuth!.user, req.params.id);
      if (!revoked) {
        res.status(404).json({ error: 'Sessão não encontrada.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.get('/api/auth/staff', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const staff = authStore.listStaffAccounts(req.workspaceAuth!.user);
      res.json({ staff });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.post('/api/auth/staff', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const roleRaw = clampString(body.role, 32) as WorkspaceUserRole;
      const role: Exclude<WorkspaceUserRole, 'dono_gestor'> =
        roleRaw === 'gerente' || roleRaw === 'caixa' ? roleRaw : 'vendedora';
      const created = authStore.createStaffAccount(req.workspaceAuth!.user, {
        name: clampString(body.name, 120),
        email: clampString(body.email, 200),
        password: typeof body.password === 'string' ? body.password : '',
        role,
        pin: typeof body.pin === 'string' ? body.pin : '',
        commissionPercent: Number(body.commissionPercent ?? 5),
        monthlyGoal: Number(body.monthlyGoal ?? 18000),
        whatsapp: clampString(body.whatsapp, 30),
        status:
          body.status === 'pendente' || body.status === 'bloqueado' ? body.status : 'aprovado',
        notes: clampString(body.notes, 300),
      });
      res.status(201).json({ staff: created });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.patch('/api/auth/staff/:id', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const updated = authStore.updateStaffAccount(req.workspaceAuth!.user, req.params.id, {
        status:
          body.status === 'aprovado' || body.status === 'bloqueado' || body.status === 'pendente'
            ? body.status
            : undefined,
        role:
          body.role === 'gerente' || body.role === 'vendedora' || body.role === 'caixa'
            ? body.role
            : undefined,
        newPassword: typeof body.newPassword === 'string' ? body.newPassword : undefined,
        pin: typeof body.pin === 'string' ? body.pin : undefined,
        disablePin: body.disablePin === true,
        commissionPercent:
          typeof body.commissionPercent === 'number' ? body.commissionPercent : undefined,
        monthlyGoal: typeof body.monthlyGoal === 'number' ? body.monthlyGoal : undefined,
        notes: typeof body.notes === 'string' ? body.notes : undefined,
      });
      res.json({ staff: updated });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.delete('/api/auth/staff/:id', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    try {
      const deleted = authStore.deleteStaffAccount(req.workspaceAuth!.user, req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Conta não encontrada.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      handleWorkspaceError(res, err);
    }
  });

  app.get('/api/auth/workspace-state', requireWorkspaceAuth, (_req: WorkspaceRequest, res: Response) => {
    res.json({ state: authStore.getWorkspaceState() });
  });

  app.put('/api/auth/workspace-state', requireWorkspaceAuth, (req: WorkspaceRequest, res: Response) => {
    const body = (req.body || {}) as { state?: unknown };
    if (!body.state || typeof body.state !== 'object' || Array.isArray(body.state)) {
      res.status(400).json({ error: 'Estado da loja inválido para sincronização.' });
      return;
    }
    authStore.saveWorkspaceState(body.state as Record<string, unknown>);
    res.json({ ok: true, savedAt: new Date().toISOString() });
  });

  app.use('/api/ai', async (req: Request, res: Response, next: NextFunction) => {
    const token = extractBearerToken(req.header('authorization'));
    if (!token) {
      res.status(401).json({ error: 'Autenticação necessária para consultar a consultoria IA.' });
      return;
    }

    // 1. Check independent store workspace session first
    const verifiedWorkspace = authStore.verifySessionToken(token);
    if (verifiedWorkspace) {
      const { user } = verifiedWorkspace;
      if (user.role === 'caixa' && req.path !== '/generate-communication') {
        res.status(403).json({ error: 'A consultoria IA executiva está disponível para gestão e vendas.' });
        return;
      }
      next();
      return;
    }

    // 2. Fallback to Firebase ID Token if Firebase Admin is configured
    if (!firebaseAuth) {
      res.status(401).json({ error: 'Sessão inválida ou expirada. Faça login novamente.' });
      return;
    }

    try {
      const claims = await firebaseAuth.verifyIdToken(token, true);
      if (!isVerifiedOwnerClaims(claims)) {
        res.status(403).json({ error: 'A consultoria IA está disponível somente para contas autorizadas.' });
        return;
      }
      next();
    } catch (error) {
      const code = getFirebaseAuthErrorCode(error);
      if (INVALID_FIREBASE_TOKEN_CODES.has(code)) {
        res.status(401).json({ error: 'A sessão expirou ou foi revogada. Entre novamente.' });
        return;
      }
      console.error('Firebase token verification failed for an AI API request.', code || 'unknown');
      res.status(503).json({ error: 'Não foi possível verificar a sessão. Tente novamente mais tarde.' });
    }
  });

  app.post('/api/ai/boutique-copilot', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Chave GEMINI_API_KEY não configurada nos segredos do ambiente. Adicione-a nas configurações para habilitar a consultoria Gemini IA.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const question = clampString(body?.question, 1600);
    if (!question) {
      res.status(400).json({ error: 'Informe uma pergunta ou solicitação válida para a IA.' });
      return;
    }

    try {
      const result = await runGeminiJsonInteraction<{
        headline: string;
        answer: string;
        actionPlan: string[];
        risksAndAlerts: string[];
        opportunities: string[];
        suggestedTab: string;
      }>({
        ai,
        systemInstruction:
          'Você é o CFO e Consultor Sênior de Moda e Varejo do sistema "Gestão Toque Final" (Toque Final Boutique, especializada em multimarcas Colcci, Reserva e moda feminina/masculina com crediário próprio em promissórias e consignado). ' +
          'Analise os indicadores financeiros, KPIs de varejo (GMROI, Sell-Through, Giro de Estoque, Margem de Contribuição, Ciclo de Caixa, Comparativo Dia/Mês/Ano Anterior YoY), auditoria de cadastros incompletos e alertas de inadimplência enviados no JSON. ' +
          'Seja objetivo, numérico, pragmático e baseie TODA resposta exclusivamente nos dados enviados sem inventar valores. Responda em português do Brasil.',
        userPayload: {
          question,
          activeTab: clampString(body?.activeTab, 60),
          businessName: clampString(body?.businessName, 120) || 'Toque Final Boutique',
          summaryContext: body?.summaryContext ?? {},
          enterpriseKpis: body?.enterpriseKpis ?? {},
          yoySummary: body?.yoySummary ?? {},
          auditIssues: Array.isArray(body?.auditIssues) ? body.auditIssues.slice(0, 35) : [],
        },
        schema: {
          type: 'object',
          properties: {
            headline: { type: 'string' },
            answer: { type: 'string' },
            actionPlan: { type: 'array', items: { type: 'string' } },
            risksAndAlerts: { type: 'array', items: { type: 'string' } },
            opportunities: { type: 'array', items: { type: 'string' } },
            suggestedTab: { type: 'string' },
          },
          required: ['headline', 'answer', 'actionPlan', 'risksAndAlerts', 'opportunities', 'suggestedTab'],
        },
      });

      res.json({ ...result, model: GEMINI_MODEL });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao consultar o serviço Gemini IA.';
      res.status(502).json({
        code: 'GEMINI_UPSTREAM_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai/audit-insights', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Chave GEMINI_API_KEY não configurada no servidor. A auditoria determinística local continua disponível normalmente.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      res.status(400).json({ error: 'Payload inválido para auditoria IA.' });
      return;
    }

    try {
      const result = await runGeminiJsonInteraction<{
        executiveDiagnosis: string;
        registryQualityVerdict: string;
        priorityFixes: string[];
        pricingAndStockActions: string[];
        delinquencyAndCreditActions: string[];
        yoyGrowthRecommendations: string[];
      }>({
        ai,
        systemInstruction:
          'Você é o Auditor Chefe de Dados, Risco e Rentabilidade do sistema "Gestão Toque Final". ' +
          'Avalie os achados determinísticos de inconsistências cadastrais (CPFs inválidos, clientes sem contato, duplicidades), distorções de precificação/margem (SKUs abaixo do custo, ruptura de estoque), carteira de promissórias/consignado e comparativos YoY/MoM. ' +
          'Retorne um diagnóstico claro com ações imediatas ordenadas por impacto financeiro. Não altere ou invente números. Responda em português do Brasil.',
        userPayload: {
          businessName: clampString(body.businessName, 120) || 'Toque Final Boutique',
          completenessStats: body.completenessStats ?? {},
          pricingStats: body.pricingStats ?? {},
          creditAndConsignmentStats: body.creditAndConsignmentStats ?? {},
          enterpriseKpis: body.enterpriseKpis ?? {},
          yoySummary: body.yoySummary ?? {},
          auditIssues: Array.isArray(body.auditIssues) ? body.auditIssues.slice(0, 45) : [],
        },
        schema: {
          type: 'object',
          properties: {
            executiveDiagnosis: { type: 'string' },
            registryQualityVerdict: { type: 'string' },
            priorityFixes: { type: 'array', items: { type: 'string' } },
            pricingAndStockActions: { type: 'array', items: { type: 'string' } },
            delinquencyAndCreditActions: { type: 'array', items: { type: 'string' } },
            yoyGrowthRecommendations: { type: 'array', items: { type: 'string' } },
          },
          required: [
            'executiveDiagnosis',
            'registryQualityVerdict',
            'priorityFixes',
            'pricingAndStockActions',
            'delinquencyAndCreditActions',
            'yoyGrowthRecommendations',
          ],
        },
      });

      res.json({ ...result, model: GEMINI_MODEL });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Falha na auditoria inteligente Gemini.';
      res.status(502).json({
        code: 'GEMINI_UPSTREAM_ERROR',
        error: msg,
      });
    }
  });

  app.post('/api/ai/generate-communication', async (req: Request, res: Response) => {
    const ai = createGeminiClient();
    if (!ai) {
      res.status(503).json({
        code: 'GEMINI_NOT_CONFIGURED',
        error:
          'Chave GEMINI_API_KEY não configurada no servidor. Os templates padrão da boutique permanecem utilizáveis.',
      });
      return;
    }

    const body = req.body as Record<string, unknown> | null;
    const channel = body?.channel === 'email' ? 'email' : 'whatsapp';
    const clientName = clampString(body?.clientName, 140) || 'Cliente';
    const scenario = clampString(body?.scenario, 80) || 'cobranca';
    const businessName = clampString(body?.businessName, 120) || 'Toque Final Boutique';
    const details = clampString(body?.details, 800);

    try {
      const result = await runGeminiJsonInteraction<{
        subject: string;
        body: string;
        toneNotes: string;
      }>({
        ai,
        systemInstruction:
          'Você é a consultora de relacionamento VIP da Toque Final Boutique. ' +
          'Redija uma comunicação elegante, empática e persuasiva em português do Brasil para o canal solicitado (whatsapp curto/direto com quebras claras, ou e-mail estruturado com assunto). ' +
          'Nunca seja agressiva em cobranças e não invente valores não informados.',
        userPayload: {
          channel,
          scenario,
          clientName,
          businessName,
          details,
        },
        schema: {
          type: 'object',
          properties: {
            subject: { type: 'string' },
            body: { type: 'string' },
            toneNotes: { type: 'string' },
          },
          required: ['subject', 'body', 'toneNotes'],
        },
      });

      res.json({ ...result, channel, model: GEMINI_MODEL });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao gerar mensagem com Gemini IA.';
      res.status(502).json({
        code: 'GEMINI_UPSTREAM_ERROR',
        error: msg,
      });
    }
  });

  // Return JSON 404 for unknown /api routes
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'Rota de API não encontrada.' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      const reqPath = req.path || '';
      if (/\.(?:js|mjs|css|map|json|png|jpg|jpeg|svg|ico|woff2?)$/i.test(reqPath)) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found. Run npm run build first.');
      }
    });
  }

  // Centralized error handler without stack leaks
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message = err instanceof Error ? err.message : 'Erro interno do servidor.';
    res.status(500).json({ error: message });
  });

  return app;
}

const isDirectEntry = (() => {
  try {
    const argvPath = process.argv[1] ? path.resolve(process.argv[1]) : '';
    const selfPath = path.resolve(__filename);
    return argvPath === selfPath || argvPath.endsWith(`${path.sep}server.ts`);
  } catch {
    return true;
  }
})();

if (isDirectEntry) {
  createServerApp()
    .then((app) => {
      const server = app.listen(PORT, '0.0.0.0', () => {
        console.log(`Gestão Toque Final server listening on http://0.0.0.0:${PORT}`);
      });
      const shutdown = () => {
        server.close(() => process.exit(0));
        setTimeout(() => process.exit(0), 8000).unref();
      };
      process.on('SIGTERM', shutdown);
      process.on('SIGINT', shutdown);
    })
    .catch((err) => {
      console.error('Failed to start Gestão Toque Final server:', err);
      process.exit(1);
    });
}

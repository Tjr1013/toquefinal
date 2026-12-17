import { createHash, randomUUID } from 'node:crypto';
import { initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';
import { onDocumentWrittenWithAuthContext } from 'firebase-functions/v2/firestore';
import { applyClockAction, ClockAction, ClockDayState } from './attendanceLogic.js';
import { resolveSellerActor } from './accessResolution.js';
import { resolveAuditOwnerId } from './auditMetadata.js';

initializeApp();

const REGION = 'us-central1';
const DATABASE_ID = 'ai-studio-73711fae-0808-45b4-a4bb-bb9e320f6be0';
const OWNER_EMAILS = new Set(['tarcisiodmt@gmail.com', 'tmdojr@gmail.com']);
const AUDITED_COLLECTIONS = [
  'users',
  'accounts',
  'promissoryNotes',
  'installments',
  'transactions',
  'products',
  'clients',
  'clientRecords',
  'appointments',
  'whatsappLogs',
  'sellers',
  'quotes',
  'legalTerms',
  'lookbooks',
  'sellerAccess',
  'consignments',
  'attendanceDays',
  'attendanceEvents',
  'attendanceSettings',
] as const;

const db = getFirestore(DATABASE_ID);
type Role = 'dono_gestor' | 'vendedora';
type SnapshotData = Record<string, unknown> | undefined;

function boundedString(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function dateInTimezone(date: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function isValidDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function isValidTimezone(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 100) return false;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function requireVerifiedIdentity(request: {
  auth?: { uid: string; token: Record<string, unknown> } | null;
}): { uid: string; email: string } {
  const uid = request.auth?.uid;
  const email = request.auth?.token.email;
  if (!uid || typeof email !== 'string' || request.auth?.token.email_verified !== true) {
    throw new HttpsError('unauthenticated', 'Entre com uma conta Firebase verificada.');
  }
  return { uid, email: email.trim().toLowerCase() };
}

async function resolveAttendanceOwner(request: {
  auth?: { uid: string; token: Record<string, unknown> } | null;
}) {
  const identity = requireVerifiedIdentity(request);
  const actor = await resolveActor(identity.uid, identity.email);
  if (actor.actorRole !== 'dono_gestor') {
    throw new HttpsError('permission-denied', 'Somente a proprietária pode consultar ou administrar o painel de ponto.');
  }
  return actor;
}

async function resolveAttendanceEmployee(request: {
  auth?: { uid: string; token: Record<string, unknown> } | null;
}) {
  const identity = requireVerifiedIdentity(request);
  const actor = await resolveActor(identity.uid, identity.email);
  if (actor.actorRole !== 'vendedora' || !actor.sellerAccessId) {
    throw new HttpsError('permission-denied', 'Esta operação está disponível somente para uma funcionária aprovada.');
  }
  const membership = await db.collection('sellerAccess').doc(actor.sellerAccessId).get();
  const data = membership.data();
  if (
    !membership.exists ||
    data?.ownerId !== actor.ownerId ||
    data?.role !== 'vendedora' ||
    data?.status !== 'aprovado'
  ) {
    throw new HttpsError('permission-denied', 'O acesso ao ponto não está aprovado pela proprietária.');
  }
  return { ...actor, actorEmail: identity.email };
}

async function resolveActor(authUid: string, email: string): Promise<{
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: Role;
  sellerAccessId?: string;
}> {
  const normalizedEmail = email.trim().toLowerCase();
  const authUser = await getAuth().getUser(authUid);
  if (OWNER_EMAILS.has(normalizedEmail)) {
    return {
      ownerId: authUid,
      actorUid: authUid,
      actorEmail: normalizedEmail,
      actorName: boundedString(authUser.displayName, 120) || normalizedEmail,
      actorRole: 'dono_gestor',
    };
  }

  const memberships = await db
    .collection('sellerAccess')
    .where('email', '==', normalizedEmail)
    .limit(3)
    .get();
  const sellerActor = resolveSellerActor(
    memberships.docs.map((doc) => {
      const data = doc.data();
      return { id: doc.id, ownerId: data.ownerId, role: data.role, name: data.name };
    }),
    authUid,
    normalizedEmail,
  );
  if (!sellerActor) {
    throw new HttpsError('permission-denied', 'Não foi possível vincular esta conta a um cadastro único de funcionária.');
  }
  return sellerActor;
}

function describeWrite(collectionName: string, before: SnapshotData, after: SnapshotData): {
  action: 'CRIADO' | 'ATUALIZADO' | 'EXCLUIDO';
  changedFields: string;
  targetLabel: string;
} {
  const action = !before ? 'CRIADO' : !after ? 'EXCLUIDO' : 'ATUALIZADO';
  const beforeKeys = Object.keys(before || {});
  const afterKeys = Object.keys(after || {});
  const changedFields = action === 'CRIADO'
    ? afterKeys
    : action === 'EXCLUIDO'
      ? beforeKeys
      : [...new Set([...beforeKeys, ...afterKeys])].filter(
          (key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key])
        );
  const preferredLabel = after?.name || after?.clientName || after?.quoteCode ||
    after?.consignmentCode || after?.recordCode || after?.sku ||
    before?.name || before?.clientName || before?.quoteCode || before?.sku;
  return {
    action,
    changedFields: changedFields.slice(0, 40).join(', ').slice(0, 400),
    targetLabel: boundedString(preferredLabel, 140),
  };
}

async function writeImmutableAudit(params: {
  eventId: string;
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: Role;
  action: string;
  actionType: 'CRIADO' | 'ATUALIZADO' | 'EXCLUIDO' | 'BAIXA' | 'ESTORNO' | 'APROVACAO' | 'EXPORTACAO' | 'LOGIN' | 'BLOQUEIO';
  entity: string;
  entityId: string;
  targetLabel?: string;
  summary: string;
  details?: string;
  status?: 'sucesso' | 'alerta' | 'bloqueado';
  occurredAt: string;
}): Promise<void> {
  const auditId = createHash('sha256').update(params.eventId).digest('hex');
  const payload = {
    ownerId: params.ownerId,
    actorUid: params.actorUid,
    actorEmail: params.actorEmail,
    actorName: params.actorName,
    actorRole: params.actorRole,
    action: params.action,
    actionType: params.actionType,
    entity: params.entity,
    entityId: params.entityId,
    targetLabel: params.targetLabel || '',
    summary: params.summary,
    details: params.details || '',
    status: params.status || 'sucesso',
    occurredAt: params.occurredAt,
    createdAt: FieldValue.serverTimestamp(),
  };
  try {
    await db.collection('auditLogs').doc(auditId).create(payload);
  } catch (error) {
    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      ((error as { code: unknown }).code === 6 || (error as { code: unknown }).code === 'already-exists')
    ) {
      return;
    }
    throw error;
  }
}

function auditCollection(collectionName: typeof AUDITED_COLLECTIONS[number]) {
  return onDocumentWrittenWithAuthContext(
    {
      document: `${collectionName}/{documentId}`,
      database: DATABASE_ID,
      region: REGION,
    },
    async (event) => {
      const before = event.data?.before.exists ? event.data.before.data() : undefined;
      const after = event.data?.after.exists ? event.data.after.data() : undefined;
      const record = after || before;
      const ownerId = resolveAuditOwnerId(collectionName, event.params.documentId, record);
      if (!ownerId) return;

      const { action, changedFields, targetLabel } = describeWrite(collectionName, before, after);
      const eventAuthId = event.authId || '';
      const eventAuthType = event.authType || 'unknown';
      let actorEmail = '';
      let actorName = 'Sistema Firebase';
      let actorRole: Role = 'dono_gestor';

      if (eventAuthId) {
        try {
          const user = await getAuth().getUser(eventAuthId);
          actorEmail = user.email || '';
          actorName = boundedString(user.displayName, 120) || actorEmail || eventAuthId;
          if (!OWNER_EMAILS.has(actorEmail.toLowerCase())) actorRole = 'vendedora';
        } catch (error) {
          if (
            typeof error !== 'object' ||
            error === null ||
            !('code' in error) ||
            (error as { code: unknown }).code !== 'auth/user-not-found'
          ) {
            throw error;
          }
          actorName = eventAuthId;
        }
      }
      if (!eventAuthId && record) {
        actorEmail = boundedString(record.actorEmail, 200);
        actorName = boundedString(record.actorName, 120) || actorName;
        if (record.actorUid) {
          const recordActorUid = boundedString(record.actorUid, 128);
          if (recordActorUid) {
            const actorUser = await getAuth().getUser(recordActorUid).catch((error: unknown) => {
              if (
                typeof error === 'object' &&
                error !== null &&
                'code' in error &&
                (error as { code: unknown }).code === 'auth/user-not-found'
              ) {
                return null;
              }
              throw error;
            });
            if (actorUser) {
              actorEmail ||= actorUser.email || '';
              actorName = boundedString(actorUser.displayName, 120) || actorName;
            }
          }
        }
        actorRole = record.actorRole === 'vendedora' ? 'vendedora' : 'dono_gestor';
      }

      await writeImmutableAudit({
        eventId: event.id,
        ownerId,
        actorUid: eventAuthId || boundedString(record?.actorUid, 128) || `system:${eventAuthType}`,
        actorEmail,
        actorName,
        actorRole,
        action: `${collectionName.toUpperCase()}_${action}`,
        actionType: action,
        entity: collectionName,
        entityId: boundedString(event.params.documentId, 128),
        targetLabel,
        summary: `Documento ${action.toLowerCase()} em ${collectionName}.`,
        details: `Campos alterados: ${changedFields || 'nenhum informado'}; origem de autenticação: ${eventAuthType}.`,
        occurredAt: event.time,
      });
    }
  );
}

export const auditUsers = auditCollection('users');
export const auditAccounts = auditCollection('accounts');
export const auditPromissoryNotes = auditCollection('promissoryNotes');
export const auditInstallments = auditCollection('installments');
export const auditTransactions = auditCollection('transactions');
export const auditProducts = auditCollection('products');
export const auditClients = auditCollection('clients');
export const auditClientRecords = auditCollection('clientRecords');
export const auditAppointments = auditCollection('appointments');
export const auditWhatsappLogs = auditCollection('whatsappLogs');
export const auditSellers = auditCollection('sellers');
export const auditQuotes = auditCollection('quotes');
export const auditLegalTerms = auditCollection('legalTerms');
export const auditLookbooks = auditCollection('lookbooks');
export const auditSellerAccess = auditCollection('sellerAccess');
export const auditConsignments = auditCollection('consignments');
export const auditAttendanceDays = auditCollection('attendanceDays');
export const auditAttendanceEvents = auditCollection('attendanceEvents');
export const auditAttendanceSettings = auditCollection('attendanceSettings');

export const resolveEmployeeClockAccess = onCall({ region: REGION }, async (request) => {
  const employee = await resolveAttendanceEmployee(request);
  return {
    employeeName: employee.actorName,
    sellerAccessId: employee.sellerAccessId,
  };
});

export const getEmployeeAttendance = onCall({ region: REGION }, async (request) => {
  const employee = await resolveAttendanceEmployee(request);
  const scheduleSnap = await db.collection('attendanceSettings').doc(employee.sellerAccessId).get();
  const schedule = scheduleSnap.data();
  const timezone = isValidTimezone(schedule?.timezone) ? schedule.timezone : 'America/Sao_Paulo';
  const today = dateInTimezone(new Date(), timezone);
  const monthStart = `${today.slice(0, 7)}-01`;
  const [dayDocs, eventDocs] = await Promise.all([
    db.collection('attendanceDays')
      .where('sellerAccessId', '==', employee.sellerAccessId)
      .where('date', '>=', monthStart)
      .where('date', '<=', today)
      .orderBy('date', 'desc')
      .limit(100)
      .get(),
    db.collection('attendanceEvents')
      .where('sellerAccessId', '==', employee.sellerAccessId)
      .where('date', '==', today)
      .orderBy('occurredAt', 'asc')
      .limit(20)
      .get(),
  ]);
  const dayId = `${employee.sellerAccessId}_${today}`;
  const todayDay = dayDocs.docs.find((document) => document.id === dayId);
  return {
    date: today,
    timezone,
    scheduleConfigured: schedule?.configured === true,
    weeklyMinutesByDay: Array.isArray(schedule?.weeklyMinutesByDay)
      ? schedule.weeklyMinutesByDay
      : [0, 0, 0, 0, 0, 0, 0],
    today: todayDay ? { id: todayDay.id, ...todayDay.data() } : null,
    todayEvents: eventDocs.docs.map((document) => ({ id: document.id, ...document.data() })),
    monthDays: dayDocs.docs.map((document) => ({ id: document.id, ...document.data() })),
  };
});

export const recordAttendancePunch = onCall({ region: REGION }, async (request) => {
  const employee = await resolveAttendanceEmployee(request);
  const action = request.data?.action;
  if (
    typeof action !== 'string' ||
    !['clock_in', 'break_start', 'break_end', 'clock_out'].includes(action)
  ) {
    throw new HttpsError('invalid-argument', 'Tipo de marcação inválido.');
  }
  const scheduleRef = db.collection('attendanceSettings').doc(employee.sellerAccessId);
  const now = new Date();
  const eventTime = now.toISOString();
  const eventId = randomUUID();
  const eventRef = db.collection('attendanceEvents').doc(eventId);
  let resultDay: Record<string, unknown> | undefined;

  try {
    await db.runTransaction(async (transaction) => {
      const scheduleSnap = await transaction.get(scheduleRef);
      const schedule = scheduleSnap.data();
      const timezone = isValidTimezone(schedule?.timezone) ? schedule.timezone : 'America/Sao_Paulo';
      const date = dateInTimezone(now, timezone);
      const dayRef = db.collection('attendanceDays').doc(`${employee.sellerAccessId}_${date}`);
      const daySnap = await transaction.get(dayRef);
      const currentData = daySnap.exists ? daySnap.data() : undefined;
      const current: ClockDayState | null = currentData
        ? {
            state: currentData.state as ClockDayState['state'],
            firstEntryAt: boundedString(currentData.firstEntryAt, 40),
            breakStartedAt: boundedString(currentData.breakStartedAt, 40),
            lastWorkStartedAt: boundedString(currentData.lastWorkStartedAt, 40),
            closedAt: boundedString(currentData.closedAt, 40),
            workedSeconds: Number(currentData.workedSeconds) || 0,
            breakSeconds: Number(currentData.breakSeconds) || 0,
          }
        : null;
      let transition;
      try {
        transition = applyClockAction(current, action as ClockAction, eventTime);
      } catch (error) {
        throw new HttpsError(
          'failed-precondition',
          error instanceof Error ? error.message : 'A marcação não é permitida neste momento.'
        );
      }
      const weeklyMinutes = Array.isArray(schedule?.weeklyMinutesByDay)
        ? schedule.weeklyMinutesByDay
        : [0, 0, 0, 0, 0, 0, 0];
      const weekday = new Date(`${date}T12:00:00.000Z`).getUTCDay();
      const scheduleConfigured = schedule?.configured === true;
      const scheduledSeconds = scheduleConfigured && Number.isInteger(weeklyMinutes[weekday])
        ? weeklyMinutes[weekday] * 60
        : 0;
      const dayScheduleConfigured = currentData
        ? currentData.scheduleConfigured === true
        : scheduleConfigured;
      const dayData = {
        ownerId: employee.ownerId,
        sellerAccessId: employee.sellerAccessId,
        employeeUid: employee.actorUid,
        employeeName: employee.actorName,
        date,
        timezone,
        ...transition.day,
        scheduledSeconds: currentData
          ? Number(currentData.scheduledSeconds) || 0
          : scheduledSeconds,
        scheduleConfigured: dayScheduleConfigured,
        balanceSeconds: dayScheduleConfigured
          ? transition.day.workedSeconds - (currentData ? Number(currentData.scheduledSeconds) || 0 : scheduledSeconds)
          : 0,
        correctionCount: Number(currentData?.correctionCount) || 0,
        updatedAt: eventTime,
        actorUid: employee.actorUid,
        actorEmail: employee.actorEmail,
        actorName: employee.actorName,
        actorRole: 'vendedora' as const,
      };
      transaction.set(dayRef, {
        ...dayData,
        ...(daySnap.exists ? {} : { createdAt: eventTime }),
      });
      transaction.create(eventRef, {
        ownerId: employee.ownerId,
        sellerAccessId: employee.sellerAccessId,
        employeeUid: employee.actorUid,
        employeeName: employee.actorName,
        actorUid: employee.actorUid,
        actorEmail: employee.actorEmail,
        actorName: employee.actorName,
        actorRole: 'vendedora',
        dayId: dayRef.id,
        date,
        type: action,
        occurredAt: eventTime,
        createdAt: FieldValue.serverTimestamp(),
      });
      resultDay = { id: dayRef.id, ...dayData };
    });
  } catch (error) {
    if (error instanceof HttpsError) throw error;
    throw new HttpsError('internal', 'Não foi possível registrar a marcação de ponto.');
  }
  return { day: resultDay, eventId, occurredAt: eventTime };
});

export const getOwnerAttendanceData = onCall({ region: REGION }, async (request) => {
  const owner = await resolveAttendanceOwner(request);
  const startDate = request.data?.startDate;
  const endDate = request.data?.endDate;
  if (!isValidDate(startDate) || !isValidDate(endDate) || startDate > endDate) {
    throw new HttpsError('invalid-argument', 'Informe um período de ponto válido.');
  }
  const spanDays = (Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`)) / 86_400_000;
  if (spanDays > 92) throw new HttpsError('invalid-argument', 'O painel aceita períodos de até 93 dias.');

  const [dayDocs, eventDocs, scheduleDocs] = await Promise.all([
    db.collection('attendanceDays')
      .where('ownerId', '==', owner.ownerId)
      .where('date', '>=', startDate)
      .where('date', '<=', endDate)
      .orderBy('date', 'asc')
      .limit(1000)
      .get(),
    db.collection('attendanceEvents')
      .where('ownerId', '==', owner.ownerId)
      .where('date', '>=', startDate)
      .where('date', '<=', endDate)
      .orderBy('date', 'asc')
      .limit(2000)
      .get(),
    db.collection('attendanceSettings')
      .where('ownerId', '==', owner.ownerId)
      .limit(100)
      .get(),
  ]);
  return {
    days: dayDocs.docs.map((document) => ({ id: document.id, ...document.data() })),
    events: eventDocs.docs.map((document) => ({ id: document.id, ...document.data() })),
    schedules: scheduleDocs.docs.map((document) => ({ id: document.id, ...document.data() })),
  };
});

export const updateAttendanceSchedule = onCall({ region: REGION }, async (request) => {
  const owner = await resolveAttendanceOwner(request);
  const sellerAccessId = boundedString(request.data?.sellerAccessId, 128);
  const timezone = request.data?.timezone;
  const weeklyMinutes = request.data?.weeklyMinutesByDay;
  if (
    !sellerAccessId ||
    !isValidTimezone(timezone) ||
    !Array.isArray(weeklyMinutes) ||
    weeklyMinutes.length !== 7 ||
    weeklyMinutes.some((minutes: unknown) => !Number.isInteger(minutes) || (minutes as number) < 0 || (minutes as number) > 1440)
  ) {
    throw new HttpsError('invalid-argument', 'A jornada semanal informada é inválida.');
  }
  const membership = await db.collection('sellerAccess').doc(sellerAccessId).get();
  const account = membership.data();
  if (
    !membership.exists ||
    account?.ownerId !== owner.ownerId ||
    account?.role !== 'vendedora' ||
    account?.status !== 'aprovado'
  ) {
    throw new HttpsError('not-found', 'A conta aprovada da funcionária não foi encontrada.');
  }
  const now = new Date().toISOString();
  const ref = db.collection('attendanceSettings').doc(sellerAccessId);
  const existing = await ref.get();
  await ref.set({
    ownerId: owner.ownerId,
    sellerAccessId,
    employeeName: boundedString(account.name, 120),
    timezone,
    weeklyMinutesByDay: weeklyMinutes,
    configured: true,
    createdAt: existing.data()?.createdAt || now,
    updatedAt: now,
    actorUid: owner.actorUid,
    actorEmail: owner.actorEmail,
    actorName: owner.actorName,
    actorRole: 'dono_gestor',
  });
  return { ok: true };
});

export const correctAttendanceDay = onCall({ region: REGION }, async (request) => {
  const owner = await resolveAttendanceOwner(request);
  const dayId = boundedString(request.data?.dayId, 128);
  const workedSeconds = request.data?.workedSeconds;
  const reason = boundedString(request.data?.reason, 500);
  if (
    !dayId ||
    !Number.isInteger(workedSeconds) ||
    (workedSeconds as number) < 0 ||
    (workedSeconds as number) > 86_400 ||
    reason.length < 10
  ) {
    throw new HttpsError('invalid-argument', 'Informe o total corrigido (até 24 horas) e um motivo com pelo menos 10 caracteres.');
  }
  const dayRef = db.collection('attendanceDays').doc(dayId);
  const eventRef = db.collection('attendanceEvents').doc(randomUUID());
  const occurredAt = new Date().toISOString();
  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(dayRef);
    const current = snapshot.data();
    if (!snapshot.exists || current?.ownerId !== owner.ownerId) {
      throw new HttpsError('not-found', 'O registro de ponto não pertence a esta empresa.');
    }
    if (current.state !== 'closed') {
      throw new HttpsError('failed-precondition', 'Somente jornadas encerradas podem ser corrigidas.');
    }
    const beforeWorkedSeconds = Number(current.workedSeconds) || 0;
    const afterWorkedSeconds = workedSeconds as number;
    const configured = current.scheduleConfigured === true;
    const scheduledSeconds = Number(current.scheduledSeconds) || 0;
    transaction.update(dayRef, {
      workedSeconds: afterWorkedSeconds,
      balanceSeconds: configured ? afterWorkedSeconds - scheduledSeconds : 0,
      correctionCount: (Number(current.correctionCount) || 0) + 1,
      updatedAt: occurredAt,
      actorUid: owner.actorUid,
      actorEmail: owner.actorEmail,
      actorName: owner.actorName,
      actorRole: 'dono_gestor',
    });
    transaction.create(eventRef, {
      ownerId: owner.ownerId,
      sellerAccessId: current.sellerAccessId,
      employeeUid: current.employeeUid,
      employeeName: current.employeeName,
      actorUid: owner.actorUid,
      actorEmail: owner.actorEmail,
      actorName: owner.actorName,
      actorRole: 'dono_gestor',
      dayId,
      date: current.date,
      type: 'owner_correction',
      occurredAt,
      reason,
      beforeWorkedSeconds,
      afterWorkedSeconds,
      createdAt: FieldValue.serverTimestamp(),
    });
  });
  return { ok: true };
});

export const resolveCloudOperatorAccess = onCall({ region: REGION }, async (request) => {
  const authUid = request.auth?.uid;
  const email = request.auth?.token.email;
  if (!authUid || typeof email !== 'string' || request.auth?.token.email_verified !== true) {
    throw new HttpsError('unauthenticated', 'Entre com uma conta Google verificada.');
  }
  const actor = await resolveActor(authUid, email);
  if (actor.actorRole !== 'dono_gestor') {
    await writeImmutableAudit({
      eventId: `access-denied-${authUid}-${randomUUID()}`,
      ...actor,
      action: 'LOGIN_VENDEDORA_BLOQUEADO',
      actionType: 'BLOQUEIO',
      entity: 'seguranca',
      entityId: actor.sellerAccessId || '',
      targetLabel: actor.actorEmail,
      summary: `Tentativa de acesso bloqueada para ${actor.actorName}.`,
      details: 'O espaço compartilhado de funcionárias ainda não está disponível.',
      status: 'bloqueado',
      occurredAt: new Date().toISOString(),
    });
    throw new HttpsError(
      'permission-denied',
      'O acesso de funcionárias ao espaço compartilhado ainda não está disponível com segurança.'
    );
  }
  return {
    ownerId: actor.ownerId,
    actorUid: actor.actorUid,
    actorEmail: actor.actorEmail,
    actorName: actor.actorName,
    actorRole: actor.actorRole,
    sellerAccessId: actor.sellerAccessId || '',
  };
});

export const auditUserAction = onCall({ region: REGION }, async (request) => {
  const authUid = request.auth?.uid;
  const email = request.auth?.token.email;
  if (!authUid || typeof email !== 'string' || request.auth?.token.email_verified !== true) {
    throw new HttpsError('unauthenticated', 'Entre com uma conta Firebase verificada.');
  }
  const actor = await resolveActor(authUid, email);
  if (actor.actorRole !== 'dono_gestor') {
    throw new HttpsError(
      'permission-denied',
      'Somente o proprietário pode registrar ações neste espaço empresarial.'
    );
  }
  const data = request.data as Record<string, unknown> | null;
  if (!data || typeof data !== 'object') {
    throw new HttpsError('invalid-argument', 'Evento de auditoria inválido.');
  }

  const action = boundedString(data.action, 80);
  const entity = boundedString(data.entity, 80);
  const summary = boundedString(data.summary, 500);
  if (!action || !entity || !summary) {
    throw new HttpsError('invalid-argument', 'Ação, entidade e resumo são obrigatórios.');
  }
  const allowedActionTypes = new Set(['CRIADO', 'ATUALIZADO', 'EXCLUIDO', 'BAIXA', 'ESTORNO', 'LOGIN', 'BLOQUEIO', 'APROVACAO', 'EXPORTACAO']);
  const suppliedActionType = boundedString(data.actionType, 20);
  const actionType = allowedActionTypes.has(suppliedActionType)
    ? suppliedActionType as 'CRIADO' | 'ATUALIZADO' | 'EXCLUIDO' | 'BAIXA' | 'ESTORNO' | 'APROVACAO' | 'EXPORTACAO' | 'LOGIN' | 'BLOQUEIO'
    : 'ATUALIZADO';

  await writeImmutableAudit({
    eventId: `action-${randomUUID()}`,
    ...actor,
    action,
    actionType,
    entity,
    entityId: boundedString(data.entityId, 128),
    targetLabel: boundedString(data.targetLabel, 140),
    summary,
    details: boundedString(data.details, 500),
    status: data.status === 'alerta' || data.status === 'bloqueado' ? data.status : 'sucesso',
    occurredAt: new Date().toISOString(),
  });
  return { ok: true };
});

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { getVipTierConfig, normalizeVipTier } from './vipLoyalty';
import {
  AccountType,
  AppointmentStatus,
  AuditActionType,
  AuditLogEntry,
  AuthorizedSellerAccount,
  BoutiqueAppointment,
  BoutiqueClient,
  BoutiqueConsignment,
  BoutiqueLegalTerm,
  BoutiqueLookbookItem,
  BoutiqueProduct,
  BoutiqueQuote,
  BoutiqueSeller,
  ClientMeasurementEntry,
  ClientRecordType,
  ClientStatus,
  ConsignmentStatus,
  CostType,
  FinancialAccount,
  FitPreference,
  Installment,
  InstallmentComputed,
  LegalTermType,
  LookbookStage,
  MAX_BOUTIQUE_SELLERS,
  NoteSource,
  NotificationChannel,
  ParsedAppointmentPreview,
  ParsedClientPreview,
  ParsedNotePreview,
  ParsedProductPreview,
  ParsedSellerPreview,
  ParsedTransactionPreview,
  QuoteStatus,
  RoomGoalConfig,
  SellerAccessStatus,
  SellerStaffRole,
  TransactionStatus,
  TransactionType,
  UserProfile,
  UserRoleMode,
  VALIDATION_LIMITS,
  WhatsappLogCategory,
} from '../types/finance';
import {
  AttendanceDay,
  AttendanceEvent,
  AttendancePunchType,
  AttendanceSchedule,
  EmployeeAttendanceData,
  EmployeeClockAccess,
  OwnerAttendanceData,
} from '../types/attendance';
import { httpsCallable } from 'firebase/functions';
import { auth, db, functions, handleFirestoreError, OperationType } from './firebase';
import { addDaysISO, addMonthsISO, formatDateBR, todayISO } from './financeEngine';
import { getAdjustedStockQuantity, StockAdjustmentError, validateStockAdjustment } from './inventoryEngine';
import { BoutiqueSaleError, BoutiqueSaleInput, prepareBoutiqueSale } from './salesEngine';

function cleanStr(val: string | undefined | null, max: number): string {
  return String(val ?? '').trim().slice(0, max);
}

function cleanId(val: string | undefined | null): string {
  const s = String(val ?? '').trim().slice(0, VALIDATION_LIMITS.ID_MAX);
  return VALIDATION_LIMITS.ID_REGEX.test(s) ? s : '';
}

function cleanDate(val: string | undefined | null, fallback: string): string {
  const s = String(val ?? '').trim().slice(0, 10);
  return VALIDATION_LIMITS.DATE_REGEX.test(s) ? s : fallback;
}

const VALID_FIT_PREFS: FitPreference[] = [
  'justo_slim',
  'classico_reto',
  'solto_oversized',
  'sob_medida',
];

function cleanFitPreference(val?: string | null): FitPreference {
  return VALID_FIT_PREFS.includes(val as FitPreference)
    ? (val as FitPreference)
    : 'classico_reto';
}

function sanitizeMeasurementHistory(
  list?: ClientMeasurementEntry[]
): ClientMeasurementEntry[] {
  if (!Array.isArray(list)) return [];
  return list.slice(0, 30).map((entry, idx) => ({
    id: cleanId(entry.id) || `med_${Date.now()}_${idx}`,
    date: cleanDate(entry.date, todayISO()),
    bustCm: Math.max(0, Math.min(250, Number(entry.bustCm) || 0)),
    waistCm: Math.max(0, Math.min(250, Number(entry.waistCm) || 0)),
    hipCm: Math.max(0, Math.min(250, Number(entry.hipCm) || 0)),
    heightCm: Math.max(0, Math.min(250, Number(entry.heightCm) || 0)),
    shoulderCm: Math.max(0, Math.min(150, Number(entry.shoulderCm) || 0)),
    lengthCm: Math.max(0, Math.min(250, Number(entry.lengthCm) || 0)),
    shoeSize: cleanStr(entry.shoeSize, 16),
    fitPreference: cleanFitPreference(entry.fitPreference),
    recordedBy: cleanStr(entry.recordedBy, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Toque Final',
    notes: cleanStr(entry.notes, 300),
  }));
}

function sanitizeRoomGoals(goals?: RoomGoalConfig[]): RoomGoalConfig[] {
  if (!Array.isArray(goals)) return [];
  return goals.slice(0, 20).map((g) => ({
    roomLabel: cleanStr(g.roomLabel, 60) || 'Balcão Principal',
    revenueGoal: Number(Math.max(0, Math.min(100_000_000, Number(g.revenueGoal) || 0)).toFixed(2)),
    occupancyGoalPercent: Number(Math.max(0, Math.min(100, Number(g.occupancyGoalPercent) || 0)).toFixed(1)),
  }));
}

export async function ensureUserProfile(
  uid: string,
  email: string,
  displayName: string
): Promise<UserProfile> {
  const ref = doc(db, 'users', uid);
  const defaultProfile: UserProfile = {
    uid,
    email: cleanStr(email, VALIDATION_LIMITS.EMAIL_MAX),
    displayName: cleanStr(displayName || email.split('@')[0], VALIDATION_LIMITS.SHORT_TEXT_MAX),
    businessName: 'Toque Final Boutique',
    defaultInterestRate: 2.0,
    alertMinDays: 30,
    alertMaxDays: 45,
    monthlyRevenueGoal: 45000,
    defaultCardFeePercent: 3.5,
    defaultTaxPercent: 6.0,
    defaultCommissionPercent: 5.0,
    defaultDesiredMarginPercent: 35.0,
    storeMonthlyHours: 176,
    storeWhatsappNumber: '',
    themeMode: 'obsidian_rubi_ouro',
    activeRole: 'dono_gestor',
    fittingRoomsCount: 3,
    pinEnabled: false,
    pinCodeHash: '',
    autoBackupReminderDays: 7,
    lastAuditConsultedAt: '',
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      return existingSnap.data() as UserProfile;
    }
    await setDoc(ref, {
      ...defaultProfile,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return defaultProfile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserSettings(
  uid: string,
  data: Partial<
    Pick<
      UserProfile,
      | 'businessName'
      | 'defaultInterestRate'
      | 'alertMinDays'
      | 'alertMaxDays'
      | 'monthlyRevenueGoal'
      | 'defaultCardFeePercent'
      | 'defaultTaxPercent'
      | 'defaultCommissionPercent'
      | 'defaultDesiredMarginPercent'
      | 'storeMonthlyHours'
      | 'storeWhatsappNumber'
      | 'themeMode'
      | 'activeRole'
      | 'fittingRoomsCount'
      | 'roomGoals'
      | 'pinEnabled'
      | 'pinCodeHash'
      | 'autoBackupReminderDays'
      | 'lastAuditConsultedAt'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (data.businessName !== undefined) payload.businessName = cleanStr(data.businessName, VALIDATION_LIMITS.SHORT_TEXT_MAX);
  if (data.defaultInterestRate !== undefined) payload.defaultInterestRate = Math.max(0, Math.min(100, Number(data.defaultInterestRate) || 0));
  if (data.alertMinDays !== undefined) payload.alertMinDays = Math.max(1, Math.min(365, Math.round(Number(data.alertMinDays) || 30)));
  if (data.alertMaxDays !== undefined) payload.alertMaxDays = Math.max(1, Math.min(365, Math.round(Number(data.alertMaxDays) || 45)));
  if (data.monthlyRevenueGoal !== undefined) payload.monthlyRevenueGoal = Math.max(0, Math.min(100_000_000, Number(data.monthlyRevenueGoal) || 0));
  if (data.defaultCardFeePercent !== undefined) payload.defaultCardFeePercent = Math.max(0, Math.min(100, Number(data.defaultCardFeePercent) || 0));
  if (data.defaultTaxPercent !== undefined) payload.defaultTaxPercent = Math.max(0, Math.min(100, Number(data.defaultTaxPercent) || 0));
  if (data.defaultCommissionPercent !== undefined) payload.defaultCommissionPercent = Math.max(0, Math.min(100, Number(data.defaultCommissionPercent) || 0));
  if (data.defaultDesiredMarginPercent !== undefined) payload.defaultDesiredMarginPercent = Math.max(0, Math.min(100, Number(data.defaultDesiredMarginPercent) || 0));
  if (data.storeMonthlyHours !== undefined) payload.storeMonthlyHours = Math.max(1, Math.min(744, Number(data.storeMonthlyHours) || 176));
  if (data.storeWhatsappNumber !== undefined) payload.storeWhatsappNumber = cleanStr(data.storeWhatsappNumber, VALIDATION_LIMITS.PHONE_MAX);
  if (data.themeMode !== undefined) payload.themeMode = data.themeMode;
  if (data.activeRole !== undefined) payload.activeRole = data.activeRole;
  if (data.fittingRoomsCount !== undefined) payload.fittingRoomsCount = Math.max(1, Math.min(20, Math.round(Number(data.fittingRoomsCount) || 3)));
  if (data.roomGoals !== undefined) payload.roomGoals = sanitizeRoomGoals(data.roomGoals);
  if (data.pinEnabled !== undefined) payload.pinEnabled = Boolean(data.pinEnabled);
  if (data.pinCodeHash !== undefined) payload.pinCodeHash = cleanStr(data.pinCodeHash, 128);
  if (data.autoBackupReminderDays !== undefined) payload.autoBackupReminderDays = Math.max(1, Math.min(90, Math.round(Number(data.autoBackupReminderDays) || 7)));
  if (data.lastAuditConsultedAt !== undefined) payload.lastAuditConsultedAt = cleanStr(data.lastAuditConsultedAt, 40);

  try {
    await updateDoc(doc(db, 'users', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function createAccount(
  uid: string,
  input: {
    name: string;
    type: AccountType;
    institution: string;
    initialBalance: number;
  }
): Promise<string> {
  const ref = doc(collection(db, 'accounts'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      name: cleanStr(input.name, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Conta Principal',
      type: input.type,
      institution: cleanStr(input.institution, VALIDATION_LIMITS.SHORT_TEXT_MAX),
      initialBalance: Number((Number(input.initialBalance) || 0).toFixed(2)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `accounts/${ref.id}`);
  }
}

export async function deleteAccount(accountId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'accounts', accountId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `accounts/${accountId}`);
  }
}

export async function createClient(
  uid: string,
  input: {
    recordCode: string;
    name: string;
    cpfCnpj: string;
    whatsapp: string;
    email: string;
    birthDate: string;
    address: string;
    preferredSize: string;
    preferredStyle: string;
    measurements: string;
    fitPreference?: FitPreference;
    measurementHistory?: ClientMeasurementEntry[];
    creditLimit: number;
    status: ClientStatus;
    vipTier?: 'padrao' | 'prata' | 'ouro' | 'diamante';
    vipDiscountPercent?: number;
    notes: string;
  }
): Promise<string> {
  const ref = doc(collection(db, 'clients'));
  const code = cleanStr(input.recordCode, VALIDATION_LIMITS.SKU_MAX) || `TF-${ref.id.slice(0, 5).toUpperCase()}`;
  const history = sanitizeMeasurementHistory(input.measurementHistory);
  const cleanVipTier = normalizeVipTier(input.vipTier);
  const cleanVipDiscount =
    typeof input.vipDiscountPercent === 'number' && Number.isFinite(input.vipDiscountPercent)
      ? Math.max(0, Math.min(50, Number(input.vipDiscountPercent)))
      : getVipTierConfig(cleanVipTier).discountPercent;
  try {
    await setDoc(ref, {
      ownerId: uid,
      recordCode: code,
      name: cleanStr(input.name, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      cpfCnpj: cleanStr(input.cpfCnpj, VALIDATION_LIMITS.DOC_MAX),
      whatsapp: cleanStr(input.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
      email: cleanStr(input.email, VALIDATION_LIMITS.EMAIL_MAX),
      birthDate: input.birthDate ? cleanDate(input.birthDate, '') : '',
      address: cleanStr(input.address, VALIDATION_LIMITS.ADDRESS_MAX),
      preferredSize: cleanStr(input.preferredSize, VALIDATION_LIMITS.SIZE_MAX),
      preferredStyle: cleanStr(input.preferredStyle, VALIDATION_LIMITS.NAME_MAX),
      measurements: cleanStr(input.measurements, 200),
      fitPreference: cleanFitPreference(input.fitPreference),
      measurementHistory: history,
      creditLimit: Number(Math.max(0, Number(input.creditLimit) || 0).toFixed(2)),
      status: input.status,
      vipTier: cleanVipTier,
      vipDiscountPercent: cleanVipDiscount,
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clients/${ref.id}`);
  }
}

export async function updateClient(
  clientId: string,
  input: Omit<BoutiqueClient, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      recordCode: cleanStr(input.recordCode, VALIDATION_LIMITS.SKU_MAX),
      name: cleanStr(input.name, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      cpfCnpj: cleanStr(input.cpfCnpj, VALIDATION_LIMITS.DOC_MAX),
      whatsapp: cleanStr(input.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
      email: cleanStr(input.email, VALIDATION_LIMITS.EMAIL_MAX),
      birthDate: input.birthDate ? cleanDate(input.birthDate, '') : '',
      address: cleanStr(input.address, VALIDATION_LIMITS.ADDRESS_MAX),
      preferredSize: cleanStr(input.preferredSize, VALIDATION_LIMITS.SIZE_MAX),
      preferredStyle: cleanStr(input.preferredStyle, VALIDATION_LIMITS.NAME_MAX),
      measurements: cleanStr(input.measurements, 200),
      creditLimit: Number(Math.max(0, Number(input.creditLimit) || 0).toFixed(2)),
      status: input.status,
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      updatedAt: serverTimestamp(),
    };
    if (input.fitPreference !== undefined) {
      payload.fitPreference = cleanFitPreference(input.fitPreference);
    }
    if (input.measurementHistory !== undefined) {
      payload.measurementHistory = sanitizeMeasurementHistory(input.measurementHistory);
    }
    if (input.vipTier !== undefined) {
      const cleanVipTier = normalizeVipTier(input.vipTier);
      payload.vipTier = cleanVipTier;
      payload.vipDiscountPercent =
        typeof input.vipDiscountPercent === 'number' && Number.isFinite(input.vipDiscountPercent)
          ? Math.max(0, Math.min(50, Number(input.vipDiscountPercent)))
          : getVipTierConfig(cleanVipTier).discountPercent;
    } else if (input.vipDiscountPercent !== undefined) {
      payload.vipDiscountPercent = Math.max(0, Math.min(50, Number(input.vipDiscountPercent) || 0));
    }
    await updateDoc(doc(db, 'clients', clientId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
  }
}

export async function updateClientMeasurements(
  clientId: string,
  input: {
    fitPreference: FitPreference;
    measurementHistory: ClientMeasurementEntry[];
    measurements: string;
    preferredSize: string;
  }
): Promise<void> {
  try {
    await updateDoc(doc(db, 'clients', clientId), {
      fitPreference: cleanFitPreference(input.fitPreference),
      measurementHistory: sanitizeMeasurementHistory(input.measurementHistory),
      measurements: cleanStr(input.measurements, 200),
      preferredSize: cleanStr(input.preferredSize, VALIDATION_LIMITS.SIZE_MAX),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `clients/${clientId}`);
  }
}

export async function deleteClientCascade(uid: string, clientId: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'clientRecords'),
      where('ownerId', '==', uid),
      where('clientId', '==', clientId)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'clients', clientId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clients/${clientId}`);
  }
}

export async function importClientsBatch(
  uid: string,
  previews: ParsedClientPreview[]
): Promise<number> {
  let batch = writeBatch(db);
  let opCount = 0;

  try {
    for (const c of previews) {
      if (opCount >= 420) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
      const ref = doc(collection(db, 'clients'));
      batch.set(ref, {
        ownerId: uid,
        recordCode: cleanStr(c.recordCode, VALIDATION_LIMITS.SKU_MAX),
        name: cleanStr(c.name, VALIDATION_LIMITS.NAME_MAX),
        cpfCnpj: cleanStr(c.cpfCnpj, VALIDATION_LIMITS.DOC_MAX),
        whatsapp: cleanStr(c.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
        email: cleanStr(c.email, VALIDATION_LIMITS.EMAIL_MAX),
        birthDate: '',
        address: cleanStr(c.address, VALIDATION_LIMITS.ADDRESS_MAX),
        preferredSize: cleanStr(c.preferredSize, VALIDATION_LIMITS.SIZE_MAX),
        preferredStyle: cleanStr(c.preferredStyle, VALIDATION_LIMITS.NAME_MAX),
        measurements: '',
        creditLimit: Number(Math.max(0, c.creditLimit).toFixed(2)),
        status: 'ativo',
        notes: cleanStr(c.notes, VALIDATION_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
    }
    if (opCount > 0) await batch.commit();
    return previews.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'clients');
  }
}

export async function createClientRecord(
  uid: string,
  input: {
    clientId: string;
    clientName: string;
    date: string;
    sellerName: string;
    recordType: ClientRecordType;
    summary: string;
    piecesOfInterest: string;
    measurementsNote: string;
    nextFollowUpDate: string;
  }
): Promise<string> {
  const ref = doc(collection(db, 'clientRecords'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      clientId: cleanId(input.clientId),
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      date: cleanDate(input.date, todayISO()),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Toque Final',
      recordType: input.recordType,
      summary: cleanStr(input.summary, VALIDATION_LIMITS.NOTES_MAX) || 'Registro de atendimento',
      piecesOfInterest: cleanStr(input.piecesOfInterest, 300),
      measurementsNote: cleanStr(input.measurementsNote, 300),
      nextFollowUpDate: input.nextFollowUpDate ? cleanDate(input.nextFollowUpDate, '') : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `clientRecords/${ref.id}`);
  }
}

export async function deleteClientRecord(recordId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'clientRecords', recordId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `clientRecords/${recordId}`);
  }
}

export async function createAppointment(
  uid: string,
  input: Omit<BoutiqueAppointment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'appointments'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      clientId: cleanId(input.clientId),
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      clientWhatsapp: cleanStr(input.clientWhatsapp, VALIDATION_LIMITS.PHONE_MAX),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Toque Final',
      roomLabel: cleanStr(input.roomLabel, 60) || 'Balcão Principal',
      serviceType: cleanStr(input.serviceType, VALIDATION_LIMITS.NAME_MAX) || 'Consultoria de Estilo',
      date: cleanDate(input.date, todayISO()),
      startTime: /^\d{2}:\d{2}$/.test(input.startTime) ? input.startTime : '10:00',
      durationMinutes: Math.max(5, Math.min(480, Math.round(input.durationMinutes || 45))),
      status: input.status || 'agendado',
      estimatedValue: Number(Math.max(0, Number(input.estimatedValue) || 0).toFixed(2)),
      whatsappNotifiedAt: cleanStr(input.whatsappNotifiedAt, 40),
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `appointments/${ref.id}`);
  }
}

export async function updateAppointmentStatus(
  appointmentId: string,
  status: AppointmentStatus,
  whatsappNotifiedAt?: string
): Promise<void> {
  try {
    const payload: Record<string, unknown> = {
      status,
      updatedAt: serverTimestamp(),
    };
    if (whatsappNotifiedAt !== undefined) {
      payload.whatsappNotifiedAt = cleanStr(whatsappNotifiedAt, 40);
    }
    await updateDoc(doc(db, 'appointments', appointmentId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `appointments/${appointmentId}`);
  }
}

export async function deleteAppointment(appointmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'appointments', appointmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `appointments/${appointmentId}`);
  }
}

export async function logWhatsappDispatch(
  uid: string,
  input: {
    clientName: string;
    clientWhatsapp: string;
    channel?: NotificationChannel;
    recipientEmail?: string;
    subject?: string;
    category: WhatsappLogCategory;
    message: string;
    relatedId?: string;
  }
): Promise<void> {
  const ref = doc(collection(db, 'whatsappLogs'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente',
      clientWhatsapp: cleanStr(input.clientWhatsapp, VALIDATION_LIMITS.PHONE_MAX),
      channel: input.channel === 'email' ? 'email' : 'whatsapp',
      recipientEmail: cleanStr(input.recipientEmail, VALIDATION_LIMITS.EMAIL_MAX),
      subject: cleanStr(input.subject, 160),
      category: input.category,
      message: cleanStr(input.message, 1000),
      sentDate: todayISO(),
      relatedId: cleanId(input.relatedId),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `whatsappLogs/${ref.id}`);
  }
}

export async function createPromissoryNoteWithInstallments(
  uid: string,
  input: {
    clientName: string;
    clientDocument: string;
    clientPhone: string;
    openingDate: string;
    firstDueDate: string;
    totalAmount: number;
    installmentsCount: number;
    interestRateMonthly: number;
    accountId: string;
    source?: NoteSource;
    sellerName?: string;
    roomLabel?: string;
    notes: string;
    customInstallments?: {
      installmentNumber: number;
      amount: number;
      paidAmount: number;
      dueDate: string;
      paidDate: string;
      status: 'pendente' | 'pago' | 'parcial';
      notes: string;
    }[];
  }
): Promise<string> {
  const batch = writeBatch(db);
  const noteRef = doc(collection(db, 'promissoryNotes'));
  const count = Math.max(1, Math.min(VALIDATION_LIMITS.MAX_INSTALLMENTS, Math.round(input.installmentsCount)));
  const totalAmount = Number(Math.max(0.01, input.totalAmount).toFixed(2));
  const openingDate = cleanDate(input.openingDate, todayISO());
  const firstDueDate = cleanDate(input.firstDueDate, addMonthsISO(openingDate, 1));
  const clientName = cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente';

  const items =
    input.customInstallments && input.customInstallments.length > 0
      ? input.customInstallments
      : Array.from({ length: count }, (_, idx) => {
          const per = Number((totalAmount / count).toFixed(2));
          const amt = idx === count - 1 ? Number((totalAmount - per * (count - 1)).toFixed(2)) : per;
          return {
            installmentNumber: idx + 1,
            amount: amt,
            paidAmount: 0,
            dueDate: addMonthsISO(firstDueDate, idx),
            paidDate: '',
            status: 'pendente' as const,
            notes: '',
          };
        });

  const allPaid = items.every((i) => i.status === 'pago');

  batch.set(noteRef, {
    ownerId: uid,
    clientName,
    clientDocument: cleanStr(input.clientDocument, VALIDATION_LIMITS.DOC_MAX),
    clientPhone: cleanStr(input.clientPhone, VALIDATION_LIMITS.PHONE_MAX),
    openingDate,
    firstDueDate,
    totalAmount,
    installmentsCount: items.length,
    interestRateMonthly: Math.max(0, Math.min(100, Number(input.interestRateMonthly) || 0)),
    accountId: cleanId(input.accountId),
    sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX),
    roomLabel: cleanStr(input.roomLabel, 60),
    status: allPaid ? 'quitada' : 'ativa',
    source: input.source ?? 'manual',
    notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  items.forEach((inst, idx) => {
    const instRef = doc(collection(db, 'installments'));
    batch.set(instRef, {
      ownerId: uid,
      noteId: noteRef.id,
      clientName,
      openingDate,
      installmentNumber: idx + 1,
      totalInstallments: items.length,
      amount: Number(Math.max(0.01, inst.amount).toFixed(2)),
      paidAmount: Number(Math.max(0, inst.paidAmount).toFixed(2)),
      dueDate: cleanDate(inst.dueDate, firstDueDate),
      paidDate: inst.paidDate ? cleanDate(inst.paidDate, '') : '',
      status: inst.status,
      notes: cleanStr(inst.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });

  try {
    await batch.commit();
    return noteRef.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `promissoryNotes/${noteRef.id}`);
  }
}

export async function recordInstallmentPayment(
  uid: string,
  installment: Installment,
  allNoteInstallments: Installment[],
  payment: {
    paidAmount: number;
    paidDate: string;
    accountId: string;
    createCashTransaction: boolean;
  }
): Promise<void> {
  const batch = writeBatch(db);
  const instRef = doc(db, 'installments', installment.id);
  const newPaid = Number(Math.min(installment.amount, Math.max(0, payment.paidAmount)).toFixed(2));
  const isFull = newPaid >= installment.amount - 0.01;
  const newStatus = isFull ? 'pago' : newPaid > 0 ? 'parcial' : 'pendente';
  const paidDate = newPaid > 0 ? cleanDate(payment.paidDate, todayISO()) : '';

  batch.update(instRef, {
    paidAmount: newPaid,
    paidDate,
    status: newStatus,
    notes: installment.notes || '',
    updatedAt: serverTimestamp(),
  });

  const allPaidAfter = allNoteInstallments.every((item) =>
    item.id === installment.id ? newStatus === 'pago' : item.status === 'pago'
  );
  batch.update(doc(db, 'promissoryNotes', installment.noteId), {
    status: allPaidAfter ? 'quitada' : 'ativa',
    updatedAt: serverTimestamp(),
  });

  if (payment.createCashTransaction && newPaid > 0) {
    const txRef = doc(collection(db, 'transactions'));
    batch.set(txRef, {
      ownerId: uid,
      type: 'receita',
      costType: 'financeiro',
      category: 'Recebimento de Promissória',
      description: `Parcela ${installment.installmentNumber}/${installment.totalInstallments} - ${installment.clientName}`,
      counterparty: cleanStr(installment.clientName, VALIDATION_LIMITS.NAME_MAX),
      accountId: cleanId(payment.accountId),
      noteId: installment.noteId,
      installmentId: installment.id,
      amount: newPaid,
      dueDate: installment.dueDate,
      paidDate,
      status: 'pago',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `installments/${installment.id}`);
  }
}

export async function revertInstallmentPayment(installment: Installment): Promise<void> {
  const batch = writeBatch(db);
  batch.update(doc(db, 'installments', installment.id), {
    paidAmount: 0,
    paidDate: '',
    status: 'pendente',
    notes: installment.notes || '',
    updatedAt: serverTimestamp(),
  });
  batch.update(doc(db, 'promissoryNotes', installment.noteId), {
    status: 'ativa',
    updatedAt: serverTimestamp(),
  });

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `installments/${installment.id}`);
  }
}

export async function deletePromissoryNoteCascade(uid: string, noteId: string): Promise<void> {
  try {
    const q = query(
      collection(db, 'installments'),
      where('ownerId', '==', uid),
      where('noteId', '==', noteId)
    );
    const snap = await getDocs(q);
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(doc(db, 'promissoryNotes', noteId));
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `promissoryNotes/${noteId}`);
  }
}

export async function createTransaction(
  uid: string,
  input: {
    type: TransactionType;
    costType: CostType;
    category: string;
    description: string;
    counterparty: string;
    sellerName?: string;
    accountId: string;
    amount: number;
    dueDate: string;
    paidDate: string;
    status: TransactionStatus;
  }
): Promise<string> {
  const ref = doc(collection(db, 'transactions'));
  const dueDate = cleanDate(input.dueDate, todayISO());
  const paidDate = input.status === 'pago' ? cleanDate(input.paidDate, dueDate) : '';

  try {
    await setDoc(ref, {
      ownerId: uid,
      type: input.type,
      costType: input.costType,
      category: cleanStr(input.category, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Geral',
      description: cleanStr(input.description, VALIDATION_LIMITS.NOTES_MAX) || 'Lançamento',
      counterparty: cleanStr(input.counterparty, VALIDATION_LIMITS.NAME_MAX),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX),
      accountId: cleanId(input.accountId),
      noteId: '',
      installmentId: '',
      amount: Number(Math.max(0.01, input.amount).toFixed(2)),
      dueDate,
      paidDate,
      status: input.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `transactions/${ref.id}`);
  }
}

export async function toggleTransactionPaid(
  txId: string,
  markPaid: boolean,
  accountId: string
): Promise<void> {
  const path = `transactions/${txId}`;
  try {
    await updateDoc(doc(db, 'transactions', txId), {
      status: markPaid ? 'pago' : 'pendente',
      paidDate: markPaid ? todayISO() : '',
      accountId: cleanId(accountId),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(txId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'transactions', txId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `transactions/${txId}`);
  }
}

export async function importNotesBatch(
  uid: string,
  previews: ParsedNotePreview[],
  accountId: string
): Promise<number> {
  let batch = writeBatch(db);
  let opCount = 0;
  let importedCount = 0;

  const commitAndReset = async () => {
    if (opCount > 0) {
      await batch.commit();
      batch = writeBatch(db);
      opCount = 0;
    }
  };

  try {
    for (const preview of previews) {
      const neededOps = 1 + preview.installments.length;
      if (opCount + neededOps > 420) await commitAndReset();

      const noteRef = doc(collection(db, 'promissoryNotes'));
      const allPaid = preview.installments.every((i) => i.status === 'pago');

      batch.set(noteRef, {
        ownerId: uid,
        clientName: cleanStr(preview.clientName, VALIDATION_LIMITS.NAME_MAX),
        clientDocument: cleanStr(preview.clientDocument, VALIDATION_LIMITS.DOC_MAX),
        clientPhone: cleanStr(preview.clientPhone, VALIDATION_LIMITS.PHONE_MAX),
        openingDate: cleanDate(preview.openingDate, todayISO()),
        firstDueDate: cleanDate(preview.firstDueDate, todayISO()),
        totalAmount: Number(Math.max(0.01, preview.totalAmount).toFixed(2)),
        installmentsCount: preview.installments.length,
        interestRateMonthly: Math.max(0, Math.min(100, preview.interestRateMonthly)),
        accountId: cleanId(accountId),
        sellerName: cleanStr(preview.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX),
        roomLabel: '',
        status: allPaid ? 'quitada' : 'ativa',
        source: 'excel',
        notes: cleanStr(preview.notes, VALIDATION_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;

      for (const inst of preview.installments) {
        const instRef = doc(collection(db, 'installments'));
        batch.set(instRef, {
          ownerId: uid,
          noteId: noteRef.id,
          clientName: cleanStr(preview.clientName, VALIDATION_LIMITS.NAME_MAX),
          openingDate: cleanDate(preview.openingDate, todayISO()),
          installmentNumber: inst.installmentNumber,
          totalInstallments: inst.totalInstallments,
          amount: Number(Math.max(0.01, inst.amount).toFixed(2)),
          paidAmount: Number(Math.max(0, inst.paidAmount).toFixed(2)),
          dueDate: cleanDate(inst.dueDate, todayISO()),
          paidDate: inst.paidDate ? cleanDate(inst.paidDate, '') : '',
          status: inst.status,
          notes: cleanStr(inst.notes, VALIDATION_LIMITS.NOTES_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        opCount += 1;
      }
      importedCount += 1;
    }

    await commitAndReset();
    return importedCount;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'promissoryNotes');
  }
}

export async function importTransactionsBatch(
  uid: string,
  previews: ParsedTransactionPreview[],
  accountId: string
): Promise<number> {
  let batch = writeBatch(db);
  let opCount = 0;

  try {
    for (const tx of previews) {
      if (opCount >= 420) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
      const ref = doc(collection(db, 'transactions'));
      batch.set(ref, {
        ownerId: uid,
        type: tx.type,
        costType: tx.costType,
        category: cleanStr(tx.category, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Importado Excel',
        description: cleanStr(tx.description, VALIDATION_LIMITS.NOTES_MAX),
        counterparty: cleanStr(tx.counterparty, VALIDATION_LIMITS.NAME_MAX),
        sellerName: cleanStr(tx.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX),
        accountId: cleanId(accountId),
        noteId: '',
        installmentId: '',
        amount: Number(Math.max(0.01, tx.amount).toFixed(2)),
        dueDate: cleanDate(tx.dueDate, todayISO()),
        paidDate: tx.paidDate ? cleanDate(tx.paidDate, '') : '',
        status: tx.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
    }
    if (opCount > 0) await batch.commit();
    return previews.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'transactions');
  }
}

export async function createProduct(
  uid: string,
  input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'products'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      sku: cleanStr(input.sku, VALIDATION_LIMITS.SKU_MAX),
      barcode: cleanStr(input.barcode, VALIDATION_LIMITS.BARCODE_MAX),
      name: cleanStr(input.name, VALIDATION_LIMITS.NAME_MAX) || 'Peça Boutique',
      brand: cleanStr(input.brand || input.supplier || 'Toque Final', 80),
      collection: cleanStr(input.collection || 'Essencial', 80),
      season: cleanStr(input.season || 'Outono / Inverno', 60),
      category: cleanStr(input.category, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Vestuário',
      size: cleanStr(input.size, VALIDATION_LIMITS.SIZE_MAX) || 'Único',
      color: cleanStr(input.color, VALIDATION_LIMITS.COLOR_MAX),
      supplier: cleanStr(input.supplier, VALIDATION_LIMITS.SHORT_TEXT_MAX),
      costPrice: Number(Math.max(0, input.costPrice).toFixed(2)),
      salePrice: Number(Math.max(0.01, input.salePrice).toFixed(2)),
      stockQty: Math.max(0, Math.round(input.stockQty)),
      minStockQty: Math.max(0, Math.round(input.minStockQty)),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `products/${ref.id}`);
  }
}

export async function updateProduct(
  productId: string,
  input: Omit<BoutiqueProduct, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'products', productId), {
      sku: cleanStr(input.sku, VALIDATION_LIMITS.SKU_MAX),
      barcode: cleanStr(input.barcode, VALIDATION_LIMITS.BARCODE_MAX),
      name: cleanStr(input.name, VALIDATION_LIMITS.NAME_MAX) || 'Peça Boutique',
      brand: cleanStr(input.brand || input.supplier || 'Toque Final', 80),
      collection: cleanStr(input.collection || 'Essencial', 80),
      season: cleanStr(input.season || 'Outono / Inverno', 60),
      category: cleanStr(input.category, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Vestuário',
      size: cleanStr(input.size, VALIDATION_LIMITS.SIZE_MAX) || 'Único',
      color: cleanStr(input.color, VALIDATION_LIMITS.COLOR_MAX),
      supplier: cleanStr(input.supplier, VALIDATION_LIMITS.SHORT_TEXT_MAX),
      costPrice: Number(Math.max(0, input.costPrice).toFixed(2)),
      salePrice: Number(Math.max(0.01, input.salePrice).toFixed(2)),
      stockQty: Math.max(0, Math.round(input.stockQty)),
      minStockQty: Math.max(0, Math.round(input.minStockQty)),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function adjustProductStock(
  uid: string,
  productId: string,
  delta: number,
  reason: string
): Promise<number> {
  const cleanReason = validateStockAdjustment(delta, reason);

  const productRef = doc(db, 'products', productId);
  try {
    return await runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(productRef);
      if (!snapshot.exists()) {
        throw new StockAdjustmentError('A peça não existe mais no catálogo.');
      }

      const product = snapshot.data() as BoutiqueProduct;
      if (product.ownerId !== uid) {
        throw new StockAdjustmentError('A peça não pertence a esta loja.');
      }
      const nextQty = getAdjustedStockQuantity(product.stockQty, delta);

      transaction.update(productRef, {
        stockQty: nextQty,
        updatedAt: serverTimestamp(),
      });
      return nextQty;
    });
  } catch (error) {
    if (error instanceof StockAdjustmentError) throw error;
    handleFirestoreError(error, OperationType.UPDATE, `products/${productId}`);
  }
}

export async function deleteProduct(productId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'products', productId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `products/${productId}`);
  }
}

export async function importProductsBatch(
  uid: string,
  previews: ParsedProductPreview[]
): Promise<number> {
  let batch = writeBatch(db);
  let opCount = 0;

  try {
    for (const p of previews) {
      if (opCount >= 420) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
      const ref = doc(collection(db, 'products'));
      batch.set(ref, {
        ownerId: uid,
        sku: cleanStr(p.sku, VALIDATION_LIMITS.SKU_MAX),
        barcode: cleanStr(p.barcode, VALIDATION_LIMITS.BARCODE_MAX),
        name: cleanStr(p.name, VALIDATION_LIMITS.NAME_MAX),
        brand: cleanStr(p.brand || p.supplier || 'Toque Final', 80),
        collection: cleanStr(p.collection || 'Essencial', 80),
        season: cleanStr(p.season || 'Atemporal', 60),
        category: cleanStr(p.category, VALIDATION_LIMITS.SHORT_TEXT_MAX),
        size: cleanStr(p.size, 20),
        color: cleanStr(p.color, VALIDATION_LIMITS.COLOR_MAX),
        supplier: cleanStr(p.supplier, VALIDATION_LIMITS.SHORT_TEXT_MAX),
        costPrice: Number(Math.max(0, p.costPrice).toFixed(2)),
        salePrice: Number(Math.max(0.01, p.salePrice).toFixed(2)),
        stockQty: Math.max(0, Math.round(p.stockQty)),
        minStockQty: Math.max(0, Math.round(p.minStockQty)),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
    }
    if (opCount > 0) await batch.commit();
    return previews.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export async function importAppointmentsBatch(
  uid: string,
  previews: ParsedAppointmentPreview[]
): Promise<number> {
  let batch = writeBatch(db);
  let opCount = 0;

  try {
    for (const a of previews) {
      if (opCount >= 420) {
        await batch.commit();
        batch = writeBatch(db);
        opCount = 0;
      }
      const ref = doc(collection(db, 'appointments'));
      batch.set(ref, {
        ownerId: uid,
        clientId: '',
        clientName: cleanStr(a.clientName, VALIDATION_LIMITS.NAME_MAX),
        clientWhatsapp: cleanStr(a.clientWhatsapp, VALIDATION_LIMITS.PHONE_MAX),
        sellerName: cleanStr(a.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Boutique',
        roomLabel: cleanStr(a.roomLabel, 60) || 'Balcão Principal',
        serviceType: cleanStr(a.serviceType, VALIDATION_LIMITS.NAME_MAX) || 'Atendimento Personalizado',
        date: cleanDate(a.date, todayISO()),
        startTime: /^\d{2}:\d{2}$/.test(a.startTime) ? a.startTime : '14:00',
        durationMinutes: Math.max(5, Math.min(480, Math.round(a.durationMinutes || 45))),
        status: 'agendado',
        estimatedValue: Number(Math.max(0, a.estimatedValue).toFixed(2)),
        whatsappNotifiedAt: '',
        notes: cleanStr(a.notes, VALIDATION_LIMITS.NOTES_MAX),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      opCount += 1;
    }
    if (opCount > 0) await batch.commit();
    return previews.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'appointments');
  }
}

export async function createSeller(
  uid: string,
  input: {
    name: string;
    role: SellerStaffRole;
    commissionPercent: number;
    monthlyGoal: number;
    roomAssigned: string;
    whatsapp: string;
    active: boolean;
  }
): Promise<string> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'sellers'), where('ownerId', '==', uid))
    );
    if (existingSnap.size >= MAX_BOUTIQUE_SELLERS) {
      throw new Error(
        `Limite máximo de ${MAX_BOUTIQUE_SELLERS} vendedoras atingido. Exclua uma vendedora existente para cadastrar outra.`
      );
    }
    const ref = doc(collection(db, 'sellers'));
    await setDoc(ref, {
      ownerId: uid,
      name: cleanStr(input.name, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Boutique',
      role: input.role,
      commissionPercent: Number(Math.max(0, Math.min(100, input.commissionPercent)).toFixed(1)),
      monthlyGoal: Number(Math.max(0, input.monthlyGoal).toFixed(2)),
      roomAssigned: cleanStr(input.roomAssigned, 60) || 'Balcão Principal',
      whatsapp: cleanStr(input.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
      active: Boolean(input.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'sellers');
  }
}

export async function updateSeller(
  sellerId: string,
  input: Omit<BoutiqueSeller, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sellers', sellerId), {
      name: cleanStr(input.name, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Boutique',
      role: input.role,
      commissionPercent: Number(Math.max(0, Math.min(100, input.commissionPercent)).toFixed(1)),
      monthlyGoal: Number(Math.max(0, input.monthlyGoal).toFixed(2)),
      roomAssigned: cleanStr(input.roomAssigned, 60) || 'Balcão Principal',
      whatsapp: cleanStr(input.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
      active: Boolean(input.active),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sellers/${sellerId}`);
  }
}

export async function deleteSeller(sellerId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sellers', sellerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sellers/${sellerId}`);
  }
}

export async function importSellersBatch(
  uid: string,
  previews: ParsedSellerPreview[]
): Promise<number> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'sellers'), where('ownerId', '==', uid))
    );
    const remainingSlots = Math.max(0, MAX_BOUTIQUE_SELLERS - existingSnap.size);
    if (remainingSlots === 0) {
      throw new Error(
        `Limite máximo de ${MAX_BOUTIQUE_SELLERS} vendedoras já atingido. Nenhuma vendedora adicionada.`
      );
    }
    const cappedPreviews = previews.slice(0, remainingSlots);
    const batch = writeBatch(db);
    for (const s of cappedPreviews) {
      const ref = doc(collection(db, 'sellers'));
      batch.set(ref, {
        ownerId: uid,
        name: cleanStr(s.name, VALIDATION_LIMITS.SHORT_TEXT_MAX),
        role: s.role,
        commissionPercent: Number(Math.max(0, Math.min(100, s.commissionPercent)).toFixed(1)),
        monthlyGoal: Number(Math.max(0, s.monthlyGoal).toFixed(2)),
        roomAssigned: cleanStr(s.roomAssigned, 60) || 'Balcão Principal',
        whatsapp: cleanStr(s.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    if (cappedPreviews.length > 0) await batch.commit();
    return cappedPreviews.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'sellers');
  }
}

export async function createSellerAccessAccount(
  uid: string,
  input: Omit<AuthorizedSellerAccount, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  try {
    const existingSnap = await getDocs(
      query(collection(db, 'sellerAccess'), where('ownerId', '==', uid))
    );
    if (existingSnap.size >= MAX_BOUTIQUE_SELLERS) {
      throw new Error(
        `Limite máximo de ${MAX_BOUTIQUE_SELLERS} acessos de vendedoras atingido.`
      );
    }
    const ref = doc(collection(db, 'sellerAccess'));
    await setDoc(ref, {
      ownerId: uid,
      name: cleanStr(input.name, VALIDATION_LIMITS.SHORT_TEXT_MAX),
      email: cleanStr(input.email, VALIDATION_LIMITS.EMAIL_MAX).toLowerCase(),
      role: 'vendedora',
      status: input.status,
      sellerProfileId: cleanId(input.sellerProfileId),
      commissionPercent: Number(Math.max(0, Math.min(100, input.commissionPercent)).toFixed(1)),
      monthlyGoal: Number(Math.max(0, input.monthlyGoal).toFixed(2)),
      whatsapp: cleanStr(input.whatsapp, VALIDATION_LIMITS.PHONE_MAX),
      approvedByEmail: cleanStr(input.approvedByEmail, VALIDATION_LIMITS.EMAIL_MAX).toLowerCase(),
      approvedAt: cleanStr(input.approvedAt, 40),
      lastLoginAt: cleanStr(input.lastLoginAt, 40),
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'sellerAccess');
  }
}

export async function updateSellerAccessStatus(
  accessId: string,
  status: SellerAccessStatus,
  approvedByEmail: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'sellerAccess', accessId), {
      status,
      approvedByEmail: cleanStr(approvedByEmail, VALIDATION_LIMITS.EMAIL_MAX).toLowerCase(),
      approvedAt: status === 'aprovado' ? new Date().toISOString().slice(0, 38) : '',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `sellerAccess/${accessId}`);
  }
}

export async function deleteSellerAccessAccount(accessId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'sellerAccess', accessId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `sellerAccess/${accessId}`);
  }
}

export async function recordAuditLog(
  uid: string,
  input: {
    actorName: string;
    actorEmail?: string;
    actorRole: UserRoleMode;
    action: string;
    actionType?: AuditActionType;
    entity: string;
    entityId?: string;
    targetLabel?: string;
    summary: string;
    details?: string;
    status?: 'sucesso' | 'alerta' | 'bloqueado';
  }
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || currentUser.uid !== uid || !currentUser.emailVerified || !currentUser.email) {
    throw new Error('Uma sessão Firebase verificada é necessária para gravar a auditoria.');
  }
  try {
    const auditAction = httpsCallable(functions, 'auditUserAction');
    await auditAction({
      action: input.action,
      actionType: input.actionType,
      entity: input.entity,
      entityId: input.entityId,
      targetLabel: input.targetLabel,
      summary: input.summary,
      details: input.details,
      status: input.status,
    });
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Não foi possível registrar a auditoria no servidor: ${error.message}`);
    }
    throw new Error('Não foi possível registrar a auditoria no servidor.');
  }
}

export async function resolveCloudOperatorAccess(): Promise<{
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: UserRoleMode;
  sellerAccessId: string;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !currentUser.email) {
    throw new Error('Uma conta Firebase verificada é necessária.');
  }
  try {
    const resolveAccess = httpsCallable(functions, 'resolveCloudOperatorAccess');
    const result = await resolveAccess();
    const data = result.data as {
      ownerId?: unknown;
      actorUid?: unknown;
      actorEmail?: unknown;
      actorName?: unknown;
      actorRole?: unknown;
      sellerAccessId?: unknown;
    };
    if (
      typeof data.ownerId !== 'string' ||
      data.actorUid !== currentUser.uid ||
      data.actorEmail !== currentUser.email.trim().toLowerCase() ||
      typeof data.actorName !== 'string' ||
      (data.actorRole !== 'dono_gestor' && data.actorRole !== 'vendedora') ||
      typeof data.sellerAccessId !== 'string'
    ) {
      throw new Error('O servidor retornou uma autorização incompleta.');
    }
    return {
      ownerId: data.ownerId,
      actorUid: currentUser.uid,
      actorEmail: currentUser.email.trim().toLowerCase(),
      actorName: data.actorName,
      actorRole: data.actorRole,
      sellerAccessId: data.sellerAccessId,
    };
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Não foi possível validar o acesso no servidor: ${error.message}`);
    }
    throw new Error('Não foi possível validar o acesso no servidor.');
  }
}

export async function resolveEmployeeClockAccess(): Promise<EmployeeClockAccess> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified || !currentUser.email) {
    throw new Error('Uma conta Firebase verificada é necessária para acessar o ponto.');
  }
  try {
    const resolveAccess = httpsCallable(functions, 'resolveEmployeeClockAccess');
    const result = await resolveAccess();
    const data = result.data as { employeeName?: unknown; sellerAccessId?: unknown };
    if (
      typeof data.employeeName !== 'string' ||
      typeof data.sellerAccessId !== 'string' ||
      !data.sellerAccessId
    ) {
      throw new Error('O servidor retornou uma autorização de ponto incompleta.');
    }
    return { employeeName: data.employeeName, sellerAccessId: data.sellerAccessId };
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Não foi possível validar o acesso restrito ao ponto: ${error.message}`);
    }
    throw new Error('Não foi possível validar o acesso restrito ao ponto.');
  }
}

export async function getEmployeeAttendance(): Promise<EmployeeAttendanceData> {
  const getAttendance = httpsCallable(functions, 'getEmployeeAttendance');
  const result = await getAttendance();
  return result.data as EmployeeAttendanceData;
}

export async function recordAttendancePunch(
  action: Exclude<AttendancePunchType, 'owner_correction'>
): Promise<{ day: AttendanceDay; eventId: string; occurredAt: string }> {
  const recordPunch = httpsCallable(functions, 'recordAttendancePunch');
  const result = await recordPunch({ action });
  return result.data as { day: AttendanceDay; eventId: string; occurredAt: string };
}

export async function getOwnerAttendanceData(params: {
  startDate: string;
  endDate: string;
}): Promise<OwnerAttendanceData> {
  const getAttendance = httpsCallable(functions, 'getOwnerAttendanceData');
  const result = await getAttendance(params);
  return result.data as OwnerAttendanceData;
}

export async function updateAttendanceSchedule(params: {
  sellerAccessId: string;
  timezone: string;
  weeklyMinutesByDay: number[];
}): Promise<void> {
  const updateSchedule = httpsCallable(functions, 'updateAttendanceSchedule');
  await updateSchedule(params);
}

export async function correctAttendanceDay(params: {
  dayId: string;
  workedSeconds: number;
  reason: string;
}): Promise<void> {
  const correctDay = httpsCallable(functions, 'correctAttendanceDay');
  await correctDay(params);
}

export async function queryAuditLogsByDateRange(params: {
  uid: string;
  startDateStr: string;
  endDateStr: string;
  maxResults?: number;
}): Promise<AuditLogEntry[]> {
  try {
    const q = query(
      collection(db, 'auditLogs'),
      where('ownerId', '==', params.uid),
      limit(Math.min(500, Math.max(50, params.maxResults ?? 400)))
    );
    const snap = await getDocs(q);
    const [sy, sm, sd] = params.startDateStr.split('-').map(Number);
    const [ey, em, ed] = params.endDateStr.split('-').map(Number);
    const startMs = new Date(sy, sm - 1, sd, 0, 0, 0, 0).getTime();
    const endMs = new Date(ey, em - 1, ed, 23, 59, 59, 999).getTime();

    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<AuditLogEntry, 'id'>) }))
      .filter((entry) => {
        const ms = Date.parse(entry.occurredAt || '');
        return Number.isFinite(ms) && ms >= startMs && ms <= endMs;
      })
      .sort((a, b) => (b.occurredAt || '').localeCompare(a.occurredAt || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function recordBoutiqueSale(
  uid: string,
  input: BoutiqueSaleInput
): Promise<void> {
  const prepared = prepareBoutiqueSale(input, uid);
  const today = todayISO();
  const clientName = cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique';
  const sellerName = cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX);
  const productRefs = prepared.items.map((item) => doc(db, 'products', item.product.id));
  const noteRef = input.paymentMethod === 'promissoria' ? doc(collection(db, 'promissoryNotes')) : null;
  const installmentCount = input.paymentMethod === 'promissoria' ? input.installmentsCount : 0;
  const installmentRefs = Array.from(
    { length: installmentCount },
    () => doc(collection(db, 'installments'))
  );
  const txRef = input.paymentMethod === 'promissoria' ? null : doc(collection(db, 'transactions'));

  const firstDueDate = cleanDate(input.firstDueDate, addMonthsISO(today, 1));
  const installmentAmount = Number((prepared.finalTotal / Math.max(1, installmentCount)).toFixed(2));

  try {
    await runTransaction(db, async (transaction) => {
      const productSnapshots = await Promise.all(productRefs.map((productRef) => transaction.get(productRef)));

      productSnapshots.forEach((snapshot, index) => {
        const item = prepared.items[index];
        if (!snapshot.exists()) {
          throw new BoutiqueSaleError(`A peça "${item.product.name}" não existe mais no catálogo.`);
        }
        const currentProduct = snapshot.data() as BoutiqueProduct;
        if (currentProduct.ownerId !== uid) {
          throw new BoutiqueSaleError(`A peça "${item.product.name}" não pertence a esta loja.`);
        }
        if (!Number.isInteger(currentProduct.stockQty) || currentProduct.stockQty < item.quantity) {
          throw new BoutiqueSaleError(
            `Estoque insuficiente para "${currentProduct.name}". Disponível: ${currentProduct.stockQty}; solicitado: ${item.quantity}.`
          );
        }
        if (Number(currentProduct.salePrice) !== item.unitPrice) {
          throw new BoutiqueSaleError(`O preço de "${currentProduct.name}" foi alterado. Atualize o carrinho e tente novamente.`);
        }
      });

      productSnapshots.forEach((snapshot, index) => {
        transaction.update(productRefs[index], {
          stockQty: (snapshot.data() as BoutiqueProduct).stockQty - prepared.items[index].quantity,
          updatedAt: serverTimestamp(),
        });
      });

      if (noteRef) {
        const count = installmentCount;
        transaction.set(noteRef, {
          ownerId: uid,
          clientName,
          clientDocument: cleanStr(input.clientDocument, VALIDATION_LIMITS.DOC_MAX),
          clientPhone: cleanStr(input.clientPhone, VALIDATION_LIMITS.PHONE_MAX),
          openingDate: today,
          firstDueDate,
          totalAmount: prepared.finalTotal,
          installmentsCount: count,
          interestRateMonthly: Math.max(0, Math.min(100, Number(input.interestRateMonthly) || 0)),
          accountId: cleanId(input.accountId),
          sellerName,
          roomLabel: cleanStr(input.roomLabel, 60),
          status: 'ativa',
          source: 'manual',
          notes: cleanStr([
            prepared.summaryText,
            prepared.discount > 0 ? `Desconto: R$ ${prepared.discount.toFixed(2)}` : '',
            input.notes,
          ].filter(Boolean).join(' · '), VALIDATION_LIMITS.NOTES_MAX),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        installmentRefs.forEach((installmentRef, index) => {
          const amount =
            index === count - 1
              ? Number((prepared.finalTotal - installmentAmount * (count - 1)).toFixed(2))
              : installmentAmount;
          transaction.set(installmentRef, {
            ownerId: uid,
            noteId: noteRef.id,
            clientName,
            openingDate: today,
            installmentNumber: index + 1,
            totalInstallments: count,
            amount,
            paidAmount: 0,
            dueDate: addMonthsISO(firstDueDate, index),
            paidDate: '',
            status: 'pendente',
            notes: '',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
      } else if (txRef) {
        transaction.set(txRef, {
          ownerId: uid,
          type: 'receita',
          costType: 'variavel',
          category: input.paymentMethod === 'cartao' ? 'Venda Cartão Boutique' : 'Venda à Vista Boutique',
          description: cleanStr(
            `Venda Boutique: ${prepared.summaryText}; subtotal R$ ${prepared.subtotal.toFixed(2)}; desconto R$ ${prepared.discount.toFixed(2)}`,
            VALIDATION_LIMITS.NOTES_MAX
          ),
          counterparty: clientName,
          sellerName,
          accountId: cleanId(input.accountId),
          noteId: '',
          installmentId: '',
          amount: prepared.finalTotal,
          dueDate: today,
          paidDate: today,
          status: 'pago',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

    });
  } catch (error) {
    if (error instanceof BoutiqueSaleError) throw error;
    handleFirestoreError(error, OperationType.WRITE, 'products');
  }
}

export interface CloudSeedResult {
  accounts: number;
  clients: number;
  products: number;
  notes: number;
  transactions: number;
  legalTerms: number;
  quotes: number;
  consignments: number;
  createdCount: number;
}

export async function seedSamplePortfolio(uid: string): Promise<CloudSeedResult> {
  const today = todayISO();
  let createdCount = 0;

  // Idempotency guard: inspect existing bounded owner records before creating sample items
  const [
    existingAccSnap,
    existingCliSnap,
    existingProdSnap,
    existingQuotesSnap,
    existingConSnap,
    existingTermsSnap,
    existingSellersSnap,
    existingNotesSnap,
    existingTxSnap,
  ] = await Promise.all([
    getDocs(query(collection(db, 'accounts'), where('ownerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'clients'), where('ownerId', '==', uid), limit(200))),
    getDocs(query(collection(db, 'products'), where('ownerId', '==', uid), limit(200))),
    getDocs(query(collection(db, 'quotes'), where('ownerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'consignments'), where('ownerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'legalTerms'), where('ownerId', '==', uid), limit(100))),
    getDocs(query(collection(db, 'sellers'), where('ownerId', '==', uid), limit(50))),
    getDocs(query(collection(db, 'promissoryNotes'), where('ownerId', '==', uid), limit(200))),
    getDocs(query(collection(db, 'transactions'), where('ownerId', '==', uid), limit(300))),
  ]);

  const existingAccByName = new Map<string, string>();
  existingAccSnap.docs.forEach((d) => existingAccByName.set(String(d.data().name || ''), d.id));
  let accId = existingAccByName.get('Conta Corrente Toque Final') || '';
  if (!accId) {
    accId = await createAccount(uid, {
      name: 'Conta Corrente Toque Final',
      type: 'corrente',
      institution: 'Banco Itaú Empresas',
      initialBalance: 18400,
    });
    createdCount += 1;
    existingAccByName.set('Conta Corrente Toque Final', accId);
  }
  if (!existingAccByName.has('Caixa Loja Boutique')) {
    await createAccount(uid, {
      name: 'Caixa Loja Boutique',
      type: 'caixa',
      institution: 'PDV Loja Física',
      initialBalance: 3250,
    });
    createdCount += 1;
    existingAccByName.set('Caixa Loja Boutique', 'created');
  }

  const existingCliByCode = new Map<string, string>();
  existingCliSnap.docs.forEach((d) => existingCliByCode.set(String(d.data().recordCode || ''), d.id));

  let client1Id = existingCliByCode.get('TF-001') || '';
  if (!client1Id) {
    client1Id = await createClient(uid, {
      recordCode: 'TF-001',
      name: 'Fernanda Albuquerque Costa',
      cpfCnpj: '312.445.890-12',
      whatsapp: '(11) 98451-2209',
      email: 'fernanda.costa@email.com',
      birthDate: '1991-05-14',
      address: 'Alameda Lorena, 880 - Jardins',
      preferredSize: 'M / 38',
      preferredStyle: 'Alfaiataria Clássica & Tons Neutros',
      measurements: 'Busto 90cm · Cintura 70cm · Quadril 98cm',
      creditLimit: 3500,
      status: 'inadimplente',
      vipTier: 'prata',
      vipDiscountPercent: 5,
      notes: 'Prefere vestidos midi em linho e blazers estruturados.',
    });
    createdCount += 1;
    existingCliByCode.set('TF-001', client1Id);
  }

  let client2Id = existingCliByCode.get('TF-002') || '';
  if (!client2Id) {
    client2Id = await createClient(uid, {
      recordCode: 'TF-002',
      name: 'Camila Mendes Pereira',
      cpfCnpj: '490.112.334-55',
      whatsapp: '(11) 97110-8834',
      email: 'camila.mendes@email.com',
      birthDate: '1988-11-22',
      address: 'Rua Augusta, 2140 - Cerqueira César',
      preferredSize: 'P / 36',
      preferredStyle: 'Festa, Seda & Moda Executiva',
      measurements: 'Busto 86cm · Cintura 66cm · Quadril 94cm',
      creditLimit: 2500,
      status: 'inadimplente',
      vipTier: 'padrao',
      vipDiscountPercent: 0,
      notes: 'Possui parcela de crediário em atraso (42 dias).',
    });
    createdCount += 1;
    existingCliByCode.set('TF-002', client2Id);
  }

  let client3Id = existingCliByCode.get('TF-003') || '';
  if (!client3Id) {
    client3Id = await createClient(uid, {
      recordCode: 'TF-003',
      name: 'Juliana Vasconcelos Lima',
      cpfCnpj: '221.908.111-04',
      whatsapp: '(11) 99801-3342',
      email: 'juliana.lima@email.com',
      birthDate: '1994-03-08',
      address: 'Rua Haddock Lobo, 1120',
      preferredSize: 'G / 42',
      preferredStyle: 'Resort Chic & Jeans Premium',
      measurements: 'Busto 98cm · Cintura 78cm · Quadril 106cm',
      creditLimit: 5000,
      status: 'vip',
      vipTier: 'ouro',
      vipDiscountPercent: 10,
      notes: 'Cliente VIP assídua de lançamentos de coleção.',
    });
    createdCount += 1;
    existingCliByCode.set('TF-003', client3Id);
  }

  // Only create dependent sample records when they don't already exist
  const hasExistingSampleNote = existingNotesSnap.docs.some((d) =>
    ['Fernanda Albuquerque Costa', 'Camila Mendes Pereira', 'Juliana Vasconcelos Lima'].includes(
      String(d.data().clientName || '')
    )
  );
  const existingSkus = new Set(existingProdSnap.docs.map((d) => String(d.data().sku || '')));
  const existingQuoteCodes = new Set(existingQuotesSnap.docs.map((d) => String(d.data().quoteCode || '')));
  const existingConCodes = new Set(existingConSnap.docs.map((d) => String(d.data().consignmentCode || '')));
  const existingTermRefs = new Set(existingTermsSnap.docs.map((d) => String(d.data().relatedRef || '')));
  const existingSellerNames = new Set(existingSellersSnap.docs.map((d) => String(d.data().name || '')));
  const existingTxDescs = new Set(existingTxSnap.docs.map((d) => String(d.data().description || '')));

  if (existingCliSnap.empty) {
  await createClientRecord(uid, {
    clientId: client1Id,
    clientName: 'Fernanda Albuquerque Costa',
    date: addDaysISO(today, -15),
    sellerName: 'Amanda Ribeiro',
    recordType: 'cobranca',
    summary: 'Lembrete enviado referente à 2ª parcela do crediário (Vestido Midi + Blazer).',
    piecesOfInterest: 'Conjunto Alfaiataria Preto',
    measurementsNote: 'Ajuste de barra realizado na loja (-2cm).',
    nextFollowUpDate: addDaysISO(today, 3),
  });

  await createClientRecord(uid, {
    clientId: client3Id,
    clientName: 'Juliana Vasconcelos Lima',
    date: addDaysISO(today, -5),
    sellerName: 'Beatriz Nogueira',
    recordType: 'prova',
    summary: 'Prova da Nova Coleção Outono/Inverno aprovada com excelência.',
    piecesOfInterest: 'Camisa Seda Champagne + Bolsa Couro',
    measurementsNote: 'Caimento perfeito no tamanho G.',
    nextFollowUpDate: addDaysISO(today, 10),
  });

  // Fitting Room & Styling Appointments
  await createAppointment(uid, {
    clientId: client1Id,
    clientName: 'Fernanda Albuquerque Costa',
    clientWhatsapp: '(11) 98451-2209',
    sellerName: 'Amanda Ribeiro',
    roomLabel: 'Provador VIP 1',
    serviceType: 'Acerto Crediário & Prova Look',
    date: addDaysISO(today, 1),
    startTime: '14:30',
    durationMinutes: 45,
    status: 'agendado',
    estimatedValue: 680,
    whatsappNotifiedAt: '',
    notes: 'Cliente sinalizou interesse em quitar parcela 2 na visita.',
  });

  await createAppointment(uid, {
    clientId: client3Id,
    clientName: 'Juliana Vasconcelos Lima',
    clientWhatsapp: '(11) 99801-3342',
    sellerName: 'Beatriz Nogueira',
    roomLabel: 'Provador VIP 2',
    serviceType: 'Consultoria de Estilo Privativa',
    date: today,
    startTime: '16:00',
    durationMinutes: 60,
    status: 'confirmado',
    estimatedValue: 1450,
    whatsappNotifiedAt: today,
    notes: 'Separar peças tamanho G em preto e vermelho rubi.',
  });

  await createAppointment(uid, {
    clientId: client2Id,
    clientName: 'Camila Mendes Pereira',
    clientWhatsapp: '(11) 97110-8834',
    sellerName: 'Amanda Ribeiro',
    roomLabel: 'Balcão Crediário',
    serviceType: 'Retirada de Peça Ajustada',
    date: addDaysISO(today, -12),
    startTime: '11:00',
    durationMinutes: 30,
    status: 'faltou',
    estimatedValue: 490,
    whatsappNotifiedAt: '',
    notes: 'Não compareceu na data agendada.',
  });
  }

  // Boutique Clothing Catalog Items with Colcci, Reserva & Toque Final Collections + EAN-13 Barcodes
  const sampleProducts = [
    {
      sku: 'CLC-VES-01',
      barcode: '7898600100011',
      name: 'Vestido Midi Colcci L’Arte Ribana',
      brand: 'Colcci',
      collection: 'L’Arte di Vivere',
      season: 'Outono / Inverno',
      category: 'Vestidos',
      size: 'M',
      color: 'Preto Ônix',
      supplier: 'Colcci Oficial',
      costPrice: 198,
      salePrice: 489,
      stockQty: 6,
      minStockQty: 2,
    },
    {
      sku: 'CLC-JNS-02',
      barcode: '7898600100066',
      name: 'Calça Jeans Colcci Slim Comfort',
      brand: 'Colcci',
      collection: 'Colcci Jeans',
      season: 'Essencial Contínuo',
      category: 'Calças & Jeans',
      size: '40',
      color: 'Azul Delavê',
      supplier: 'Colcci Oficial',
      costPrice: 165,
      salePrice: 419,
      stockQty: 1,
      minStockQty: 3,
    },
    {
      sku: 'RSV-CAM-03',
      barcode: '7898600100073',
      name: 'Camiseta Reserva Algodão Pima Clássica',
      brand: 'Reserva',
      collection: 'Pica-Pau Urbano',
      season: 'Essencial Contínuo',
      category: 'Blusas & Camisas',
      size: 'G',
      color: 'Branco Marfim',
      supplier: 'Grupo Reserva',
      costPrice: 105,
      salePrice: 279,
      stockQty: 11,
      minStockQty: 3,
    },
    {
      sku: 'RSV-CAL-04',
      barcode: '7898600100080',
      name: 'Calça Chino Reserva Sarja Premium',
      brand: 'Reserva',
      collection: 'Esporte Fino',
      season: 'Outono / Inverno',
      category: 'Calças & Jeans',
      size: '42',
      color: 'Preto Ônix',
      supplier: 'Grupo Reserva',
      costPrice: 180,
      salePrice: 449,
      stockQty: 4,
      minStockQty: 2,
    },
    {
      sku: 'TF-ALF-05',
      barcode: '7898600100028',
      name: 'Blazer Alfaiataria Toque Final Rubi',
      brand: 'Toque Final Exclusivo',
      collection: 'Capsule Atelier',
      season: 'Outono / Inverno',
      category: 'Alfaiataria',
      size: 'P',
      color: 'Vermelho Rubi',
      supplier: 'Maison Paulista',
      costPrice: 210,
      salePrice: 549,
      stockQty: 4,
      minStockQty: 2,
    },
    {
      sku: 'TF-ACE-06',
      barcode: '7898600100059',
      name: 'Bolsa Tiracolo Couro Ferragem Dourada',
      brand: 'Toque Final Exclusivo',
      collection: 'Ouro & Ônix',
      season: 'Festas',
      category: 'Acessórios',
      size: 'Único',
      color: 'Preto / Dourado',
      supplier: 'Couro & Arte',
      costPrice: 165,
      salePrice: 398,
      stockQty: 1,
      minStockQty: 2,
    },
  ];

  let addedProducts = 0;
  for (const prod of sampleProducts) {
    if (!existingSkus.has(prod.sku)) {
      await createProduct(uid, prod);
      createdCount += 1;
      addedProducts += 1;
    }
  }

  // Sample Quotes & Conditional Bags (Orçamentos & Malinha VIP)
  let addedQuotes = 0;
  if (!existingQuoteCodes.has('ORC-101')) {
  await createQuote(uid, {
    quoteCode: 'ORC-101',
    clientId: client3Id,
    clientName: 'Juliana Vasconcelos Lima',
    clientWhatsapp: '(11) 99801-3342',
    sellerName: 'Beatriz Nogueira',
    roomLabel: 'Balcão Principal',
    collectionName: 'Colcci L’Arte + Reserva',
    isCondicional: true,
    itemsSummary: '1x Vestido Midi Colcci L’Arte (M), 1x Blazer Alfaiataria Rubi (P), 1x Bolsa Couro',
    itemsCount: 3,
    subtotalAmount: 1436,
    discountAmount: 86,
    totalAmount: 1350,
    paymentPlan: 'promissoria',
    installmentsCount: 3,
    validUntil: addDaysISO(today, 7),
    status: 'enviado',
    notes: 'Seleção VIP para prova em residência.',
    createdDate: today,
  });
    createdCount += 1;
    addedQuotes += 1;
  }

  if (!existingQuoteCodes.has('ORC-102')) {
    await createQuote(uid, {
      quoteCode: 'ORC-102',
      clientId: client1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientWhatsapp: '(11) 98451-2209',
      sellerName: 'Amanda Ribeiro',
      roomLabel: 'Balcão Principal',
      collectionName: 'Reserva Urbano',
      isCondicional: false,
      itemsSummary: '2x Camiseta Reserva Pima (G), 1x Calça Chino Sarja (42)',
      itemsCount: 3,
      subtotalAmount: 1007,
      discountAmount: 50,
      totalAmount: 957,
      paymentPlan: 'cartao',
      installmentsCount: 4,
      validUntil: addDaysISO(today, 5),
      status: 'aprovado',
      notes: 'Presente executivo — aguarda retirada na loja.',
      createdDate: addDaysISO(today, -1),
    });
    createdCount += 1;
    addedQuotes += 1;
  }

  let addedConsignments = 0;
  if (!existingConCodes.has('CON-2026-001')) {
    await createConsignment(uid, {
      consignmentCode: 'CON-2026-001',
      clientId: client3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientWhatsapp: '(11) 99801-3342',
      clientEmail: 'juliana.lima@email.com',
      sellerName: 'Beatriz Nogueira',
      itemsSummary: '1x Vestido Midi Colcci L’Arte (M), 1x Blazer Alfaiataria Rubi (P)',
      totalItemsCount: 2,
      returnedItemsCount: 0,
      convertedItemsCount: 0,
      totalValue: 1350,
      convertedValue: 0,
      withdrawnDate: addDaysISO(today, -2),
      returnDueDate: addDaysISO(today, 3),
      status: 'em_aberto',
      notes: 'Retirado em consignado para escolha no fim de semana.',
    });
    createdCount += 1;
    addedConsignments += 1;
  }

  if (!existingConCodes.has('CON-2026-002')) {
    await createConsignment(uid, {
      consignmentCode: 'CON-2026-002',
      clientId: client1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientWhatsapp: '(11) 98451-2209',
      clientEmail: 'fernanda.costa@email.com',
      sellerName: 'Amanda Ribeiro',
      itemsSummary: '1x Camisa Seda Champagne (M), 1x Calça Alfaiataria (38)',
      totalItemsCount: 2,
      returnedItemsCount: 0,
      convertedItemsCount: 0,
      totalValue: 940,
      convertedValue: 0,
      withdrawnDate: addDaysISO(today, -8),
      returnDueDate: addDaysISO(today, -2),
      status: 'atrasado',
      notes: 'Prazo de retorno vencido — acionar lembrete WhatsApp/E-mail.',
    });
    createdCount += 1;
    addedConsignments += 1;
  }

  let addedTerms = 0;
  if (!existingTermRefs.has('CON-2026-001')) {
    await createLegalTerm(uid, {
      clientId: client3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '221.908.111-04',
      termType: 'termo_retirada_condicional',
      title: 'Termo de Retirada em Consignado',
      relatedRef: 'CON-2026-001',
      amountDeclared: 1350,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: today,
      witnessSellerName: 'Beatriz Nogueira',
      notes: 'Prazo de devolução ou faturamento acordado em 5 dias.',
    });
    createdCount += 1;
    addedTerms += 1;
  }

  if (!existingTermRefs.has('Crediário 3x')) {
    await createLegalTerm(uid, {
      clientId: client1Id,
      clientName: 'Fernanda Albuquerque Costa',
      clientDocument: '312.445.890-12',
      termType: 'termo_crediario_promissoria',
      title: 'Termo de Confissão de Crediário & Promissória',
      relatedRef: 'Crediário 3x',
      amountDeclared: 1800,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: addDaysISO(today, -96),
      witnessSellerName: 'Amanda Ribeiro',
      notes: 'Ciência de vencimentos mensais e encargos de 2,5% a.m.',
    });
    createdCount += 1;
    addedTerms += 1;
  }

  if (!existingTermRefs.has('IMG-CLI-v1.0-LGPD-2026')) {
    await createLegalTerm(uid, {
      clientId: client3Id,
      clientName: 'Juliana Vasconcelos Lima',
      clientDocument: '221.908.111-04',
      termType: 'termo_direito_imagem',
      title: 'Termo de Direito de Imagem (LGPD)',
      relatedRef: 'IMG-CLI-v1.0-LGPD-2026',
      amountDeclared: 0,
      signedByClient: true,
      signatureDataUrl: '',
      signedDate: addDaysISO(today, -12),
      witnessSellerName: 'Beatriz Nogueira',
      notes: 'Titular: Cliente · Versão v1.0-LGPD-2026 · Autorização institucional.',
    });
    createdCount += 1;
    addedTerms += 1;
  }

  // Sample Sellers Team
  if (!existingSellerNames.has('Amanda Ribeiro')) {
    await createSeller(uid, {
      name: 'Amanda Ribeiro',
      role: 'vendedora',
      commissionPercent: 6,
      monthlyGoal: 18000,
      roomAssigned: 'Balcão Principal',
      whatsapp: '(11) 99123-4455',
      active: true,
    });
    createdCount += 1;
  }
  if (!existingSellerNames.has('Beatriz Nogueira')) {
    await createSeller(uid, {
      name: 'Beatriz Nogueira',
      role: 'vendedora',
      commissionPercent: 6.5,
      monthlyGoal: 22000,
      roomAssigned: 'Balcão Principal',
      whatsapp: '(11) 99345-6677',
      active: true,
    });
    createdCount += 1;
  }
  if (!existingSellerNames.has('Carla Mendes')) {
    await createSeller(uid, {
      name: 'Carla Mendes',
      role: 'gerente',
      commissionPercent: 4,
      monthlyGoal: 12000,
      roomAssigned: 'Balcão Principal',
      whatsapp: '(11) 99876-5544',
      active: true,
    });
    createdCount += 1;
  }

  // Note 1: Overdue 36 days (triggers 30-45d alert!)
  let addedNotes = 0;
  if (!hasExistingSampleNote) {
  await createPromissoryNoteWithInstallments(uid, {
    clientName: 'Fernanda Albuquerque Costa',
    clientDocument: '312.445.890-12',
    clientPhone: '(11) 98451-2209',
    openingDate: addDaysISO(today, -96),
    firstDueDate: addDaysISO(today, -66),
    totalAmount: 1800,
    installmentsCount: 3,
    interestRateMonthly: 2.5,
    accountId: accId,
    sellerName: 'Amanda Ribeiro',
    roomLabel: 'Balcão Principal',
    source: 'manual',
    notes: 'Crediário Boutique: 2x Vestido Midi Linho + Blazer Alfaiataria',
    customInstallments: [
      {
        installmentNumber: 1,
        amount: 600,
        paidAmount: 600,
        dueDate: addDaysISO(today, -66),
        paidDate: addDaysISO(today, -65),
        status: 'pago',
        notes: 'Quitada via PIX na loja',
      },
      {
        installmentNumber: 2,
        amount: 600,
        paidAmount: 0,
        dueDate: addDaysISO(today, -36),
        paidDate: '',
        status: 'pendente',
        notes: 'Enviar lembrete de cobrança',
      },
      {
        installmentNumber: 3,
        amount: 600,
        paidAmount: 0,
        dueDate: addDaysISO(today, 24),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
    ],
  });

  // Note 2: Overdue 42 days (triggers 30-45d alert!)
  await createPromissoryNoteWithInstallments(uid, {
    clientName: 'Camila Mendes Pereira',
    clientDocument: '490.112.334-55',
    clientPhone: '(11) 97110-8834',
    openingDate: addDaysISO(today, -72),
    firstDueDate: addDaysISO(today, -42),
    totalAmount: 1440,
    installmentsCount: 4,
    interestRateMonthly: 2.0,
    accountId: accId,
    source: 'manual',
    notes: 'Look Festa & Conjunto Alfaiataria - Crediário Promissória',
    customInstallments: [
      {
        installmentNumber: 1,
        amount: 360,
        paidAmount: 0,
        dueDate: addDaysISO(today, -42),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 2,
        amount: 360,
        paidAmount: 0,
        dueDate: addDaysISO(today, -12),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 3,
        amount: 360,
        paidAmount: 0,
        dueDate: addDaysISO(today, 18),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 4,
        amount: 360,
        paidAmount: 0,
        dueDate: addDaysISO(today, 48),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
    ],
  });

  // Note 3: Healthy active note
  await createPromissoryNoteWithInstallments(uid, {
    clientName: 'Juliana Vasconcelos Lima',
    clientDocument: '221.908.111-04',
    clientPhone: '(11) 99801-3342',
    openingDate: addDaysISO(today, -35),
    firstDueDate: addDaysISO(today, -5),
    totalAmount: 2250,
    installmentsCount: 5,
    interestRateMonthly: 2.0,
    accountId: accId,
    source: 'manual',
    notes: 'Cliente VIP - Coleção Nova',
    customInstallments: [
      {
        installmentNumber: 1,
        amount: 450,
        paidAmount: 450,
        dueDate: addDaysISO(today, -5),
        paidDate: addDaysISO(today, -6),
        status: 'pago',
        notes: '',
      },
      {
        installmentNumber: 2,
        amount: 450,
        paidAmount: 0,
        dueDate: addDaysISO(today, 25),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 3,
        amount: 450,
        paidAmount: 0,
        dueDate: addDaysISO(today, 55),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 4,
        amount: 450,
        paidAmount: 0,
        dueDate: addDaysISO(today, 85),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
      {
        installmentNumber: 5,
        amount: 450,
        paidAmount: 0,
        dueDate: addDaysISO(today, 115),
        paidDate: '',
        status: 'pendente',
        notes: '',
      },
    ],
  });
  addedNotes = 3;
  createdCount += 3;
  }

  // Boutique Expenses & Direct Sales across last 3 months for rich charts
  let addedTx = 0;
  if (!existingTxDescs.has('Aluguel mensal ponto comercial Toque Final Boutique')) {
    await createTransaction(uid, {
      type: 'despesa',
      costType: 'fixo',
      category: 'Aluguel e Condomínio Loja',
      description: 'Aluguel mensal ponto comercial Toque Final Boutique',
      counterparty: 'Galeria Jardim Paulista',
      accountId: accId,
      amount: 3800,
      dueDate: addDaysISO(today, -10),
      paidDate: addDaysISO(today, -10),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Salário fixo + comissão vendedoras da loja')) {
    await createTransaction(uid, {
      type: 'despesa',
      costType: 'fixo',
      category: 'Folha & Comissões Equipe',
      description: 'Salário fixo + comissão vendedoras da loja',
      counterparty: 'Equipe Toque Final',
      accountId: accId,
      amount: 4200,
      dueDate: addDaysISO(today, -8),
      paidDate: addDaysISO(today, -8),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Reposição Coleção Outono + Sacolas Personalizadas')) {
    await createTransaction(uid, {
      type: 'despesa',
      costType: 'variavel',
      category: 'Compra de Mercadorias (Fornecedores)',
      description: 'Reposição Coleção Outono + Sacolas Personalizadas',
      counterparty: 'Ateliê Lumière & Maison Paulista',
      accountId: accId,
      amount: 4650,
      dueDate: addDaysISO(today, -4),
      paidDate: addDaysISO(today, -4),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Vendas diretas vitrine (PIX e Débito)')) {
    await createTransaction(uid, {
      type: 'receita',
      costType: 'variavel',
      category: 'Venda à Vista Boutique',
      description: 'Vendas diretas vitrine (PIX e Débito)',
      counterparty: 'Clientes Balcão Boutique',
      accountId: accId,
      amount: 9420,
      dueDate: addDaysISO(today, -7),
      paidDate: addDaysISO(today, -7),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Faturamento Cartão de Crédito Boutique (mês anterior)')) {
    await createTransaction(uid, {
      type: 'receita',
      costType: 'variavel',
      category: 'Venda Cartão Boutique',
      description: 'Faturamento Cartão de Crédito Boutique (mês anterior)',
      counterparty: 'Operadora Stone',
      accountId: accId,
      amount: 14200,
      dueDate: addDaysISO(today, -38),
      paidDate: addDaysISO(today, -38),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Aluguel loja física (mês anterior)')) {
    await createTransaction(uid, {
      type: 'despesa',
      costType: 'fixo',
      category: 'Aluguel e Condomínio Loja',
      description: 'Aluguel loja física (mês anterior)',
      counterparty: 'Galeria Jardim Paulista',
      accountId: accId,
      amount: 3800,
      dueDate: addDaysISO(today, -40),
      paidDate: addDaysISO(today, -40),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Vendas Balcão — Mesmo Dia do Ano Anterior')) {
    await createTransaction(uid, {
      type: 'receita',
      costType: 'variavel',
      category: 'Venda à Vista Boutique',
      description: 'Vendas Balcão — Mesmo Dia do Ano Anterior',
      counterparty: 'Clientes Balcão Boutique',
      sellerName: 'Amanda Ribeiro',
      accountId: accId,
      amount: 2150,
      dueDate: addDaysISO(today, -365),
      paidDate: addDaysISO(today, -365),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Faturamento Cartão Boutique — Ano Anterior (-13M)')) {
    await createTransaction(uid, {
      type: 'receita',
      costType: 'variavel',
      category: 'Venda Cartão Boutique',
      description: 'Faturamento Cartão Boutique — Ano Anterior (-13M)',
      counterparty: 'Operadora Stone',
      sellerName: 'Beatriz Nogueira',
      accountId: accId,
      amount: 11800,
      dueDate: addDaysISO(today, -395),
      paidDate: addDaysISO(today, -395),
      status: 'pago',
    });
    addedTx += 1;
  }

  if (!existingTxDescs.has('Aluguel loja física — Ano Anterior')) {
    await createTransaction(uid, {
      type: 'despesa',
      costType: 'fixo',
      category: 'Aluguel e Condomínio Loja',
      description: 'Aluguel loja física — Ano Anterior',
      counterparty: 'Galeria Jardim Paulista',
      accountId: accId,
      amount: 3600,
      dueDate: addDaysISO(today, -370),
      paidDate: addDaysISO(today, -370),
      status: 'pago',
    });
    addedTx += 1;
  }
  createdCount += addedTx;

  if (createdCount > 0) {
    await recordAuditLog(uid, {
      actorName: 'Gestora Boutique',
      actorRole: 'dono_gestor',
      action: 'SEED_PORTFOLIO',
      entity: 'sistema',
      summary: `Base inicial da Toque Final Boutique carregada (${createdCount} novo(s) registro(s)).`,
      status: 'sucesso',
    });
  }

  return {
    accounts: existingAccByName.size,
    clients: existingCliByCode.size,
    products: existingSkus.size + addedProducts,
    notes: existingNotesSnap.size + addedNotes,
    transactions: existingTxSnap.size + addedTx,
    legalTerms: existingTermRefs.size + addedTerms,
    quotes: existingQuoteCodes.size + addedQuotes,
    consignments: existingConCodes.size + addedConsignments,
    createdCount,
  };
}

export async function clearSamplePortfolio(uid: string): Promise<number> {
  const sampleClientNames = new Set([
    'Fernanda Albuquerque Costa',
    'Camila Mendes Pereira',
    'Juliana Vasconcelos Lima',
  ]);
  const sampleClientCodes = new Set(['TF-001', 'TF-002', 'TF-003']);
  const sampleSkus = new Set([
    'CLC-VES-01',
    'CLC-JNS-02',
    'RSV-CAM-03',
    'RSV-CAL-04',
    'TF-ALF-05',
    'TF-ACE-06',
    'RSV-BLZ-02',
    'TFB-CAM-03',
  ]);
  const sampleAccountNames = new Set(['Conta Corrente Toque Final', 'Caixa Loja Boutique']);
  const sampleQuoteCodes = new Set(['ORC-101', 'ORC-102']);
  const sampleConsignmentCodes = new Set(['CON-2026-001', 'CON-2026-002']);
  const sampleSellerNames = new Set(['Amanda Ribeiro', 'Beatriz Nogueira', 'Carla Mendes']);
  const sampleTxDescriptions = new Set([
    'Aluguel mensal ponto comercial Toque Final Boutique',
    'Salário fixo + comissão vendedoras da loja',
    'Reposição Coleção Outono + Sacolas Personalizadas',
    'Vendas diretas vitrine (PIX e Débito)',
    'Faturamento Cartão de Crédito Boutique (mês anterior)',
    'Aluguel loja física (mês anterior)',
    'Vendas Balcão — Mesmo Dia do Ano Anterior',
    'Faturamento Cartão Boutique — Ano Anterior (-13M)',
    'Aluguel loja física — Ano Anterior',
  ]);

  const deleteByPredicate = async (
    colName: string,
    predicate: (data: Record<string, unknown>) => boolean
  ): Promise<number> => {
    const snap = await getDocs(query(collection(db, colName), where('ownerId', '==', uid)));
    const targets = snap.docs.filter((d) => predicate(d.data() as Record<string, unknown>));
    if (targets.length === 0) return 0;
    const batch = writeBatch(db);
    targets.forEach((d) => batch.delete(d.ref));
    await batch.commit();
    return targets.length;
  };

  let removed = 0;
  removed += await deleteByPredicate(
    'clients',
    (d) =>
      sampleClientCodes.has(String(d.recordCode || '')) ||
      sampleClientNames.has(String(d.name || ''))
  );
  removed += await deleteByPredicate('clientRecords', (d) =>
    sampleClientNames.has(String(d.clientName || ''))
  );
  removed += await deleteByPredicate('appointments', (d) =>
    sampleClientNames.has(String(d.clientName || ''))
  );
  removed += await deleteByPredicate('products', (d) => sampleSkus.has(String(d.sku || '')));
  removed += await deleteByPredicate('quotes', (d) =>
    sampleQuoteCodes.has(String(d.quoteCode || ''))
  );
  removed += await deleteByPredicate('consignments', (d) =>
    sampleConsignmentCodes.has(String(d.consignmentCode || ''))
  );
  removed += await deleteByPredicate('legalTerms', (d) =>
    sampleClientNames.has(String(d.clientName || ''))
  );
  removed += await deleteByPredicate('sellers', (d) =>
    sampleSellerNames.has(String(d.name || ''))
  );
  removed += await deleteByPredicate('promissoryNotes', (d) =>
    sampleClientNames.has(String(d.clientName || ''))
  );
  removed += await deleteByPredicate('installments', (d) =>
    sampleClientNames.has(String(d.clientName || ''))
  );
  removed += await deleteByPredicate('transactions', (d) =>
    sampleTxDescriptions.has(String(d.description || ''))
  );
  removed += await deleteByPredicate('accounts', (d) =>
    sampleAccountNames.has(String(d.name || ''))
  );

  await recordAuditLog(uid, {
    actorName: 'Gestora Boutique',
    actorRole: 'dono_gestor',
    action: 'ZERAR_BASE_MODELO',
    actionType: 'EXCLUIDO',
    entity: 'sistema',
    summary: `Dados modelo removidos com segurança (${removed} registro(s) de demonstração excluído(s)).`,
    status: 'alerta',
  });
  return removed;
}

export function buildCollectionMessage(inst: InstallmentComputed): string {
  const days = inst.daysOverdue;
  const valor = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    inst.updatedAmountDue
  );
  return `Olá, ${inst.clientName}! Aqui é da Toque Final Boutique. Consta em nosso crediário a parcela ${inst.installmentNumber}/${inst.totalInstallments} da nota promissória aberta em ${formatDateBR(inst.openingDate)}, com vencimento em ${formatDateBR(inst.dueDate)} (${days} dias em atraso). Valor atualizado: ${valor}. Podemos combinar o acerto ou agendar sua passagem na loja?`;
}

export function calculateAccountsMap(accounts: FinancialAccount[]): Map<string, FinancialAccount> {
  const m = new Map<string, FinancialAccount>();
  accounts.forEach((a) => m.set(a.id, a));
  return m;
}

export async function createQuote(
  uid: string,
  input: Omit<BoutiqueQuote, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'quotes'));
  try {
    await setDoc(ref, {
      ownerId: uid,
      quoteCode: cleanStr(input.quoteCode || `ORC-${Math.floor(100 + Math.random() * 899)}`, 40),
      clientId: cleanId(input.clientId),
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      clientWhatsapp: cleanStr(input.clientWhatsapp, VALIDATION_LIMITS.PHONE_MAX),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Amanda Ribeiro',
      roomLabel: cleanStr(input.roomLabel, 60) || 'Balcão Principal',
      collectionName: cleanStr(input.collectionName, 80) || 'Colcci / Reserva',
      isCondicional: Boolean(input.isCondicional),
      itemsSummary: cleanStr(input.itemsSummary, VALIDATION_LIMITS.NOTES_MAX) || 'Seleção de peças',
      itemsCount: Math.max(1, Math.min(200, Math.round(input.itemsCount || 1))),
      subtotalAmount: Number(Math.max(0, input.subtotalAmount).toFixed(2)),
      discountAmount: Number(Math.max(0, input.discountAmount).toFixed(2)),
      totalAmount: Number(Math.max(0, input.totalAmount).toFixed(2)),
      paymentPlan: input.paymentPlan,
      installmentsCount: Math.max(1, Math.min(120, Math.round(input.installmentsCount || 1))),
      validUntil: cleanDate(input.validUntil, addDaysISO(todayISO(), 7)),
      status: input.status || 'rascunho',
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdDate: cleanDate(input.createdDate, todayISO()),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `quotes/${ref.id}`);
  }
}

export async function updateQuoteStatus(quoteId: string, status: QuoteStatus): Promise<void> {
  try {
    await updateDoc(doc(db, 'quotes', quoteId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `quotes/${quoteId}`);
  }
}

export async function deleteQuote(quoteId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'quotes', quoteId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `quotes/${quoteId}`);
  }
}

export async function computeLegalTermSha256(payload: {
  clientName: string;
  clientDocument: string;
  termType: LegalTermType;
  relatedRef: string;
  amountDeclared: number;
  signedDate: string;
}): Promise<string> {
  const raw = JSON.stringify(payload);
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function createLegalTerm(
  uid: string,
  input: Omit<BoutiqueLegalTerm, 'id' | 'ownerId' | 'integrityHash' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'legalTerms'));
  const signedDate = cleanDate(input.signedDate, todayISO());
  const clientName = cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique';
  const clientDocument = cleanStr(input.clientDocument, VALIDATION_LIMITS.DOC_MAX);
  const relatedRef = cleanStr(input.relatedRef, 80);
  const amountDeclared = Number(Math.max(0, input.amountDeclared || 0).toFixed(2));
  const integrityHash = await computeLegalTermSha256({
    clientName,
    clientDocument,
    termType: input.termType,
    relatedRef,
    amountDeclared,
    signedDate,
  });

  try {
    await setDoc(ref, {
      ownerId: uid,
      clientId: cleanId(input.clientId),
      clientName,
      clientDocument,
      termType: input.termType,
      title: cleanStr(input.title, VALIDATION_LIMITS.NAME_MAX) || 'Termo Boutique',
      relatedRef,
      amountDeclared,
      signedByClient: Boolean(input.signedByClient),
      signatureDataUrl: cleanStr(input.signatureDataUrl, 45000),
      signedDate,
      witnessSellerName: cleanStr(input.witnessSellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Gestora Boutique',
      integrityHash,
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `legalTerms/${ref.id}`);
  }
}

export async function deleteLegalTerm(termId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'legalTerms', termId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `legalTerms/${termId}`);
  }
}

export async function createLookbookItem(
  uid: string,
  input: Omit<BoutiqueLookbookItem, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'lookbooks'));
  const validStage: LookbookStage =
    input.stage === 'prova_vip' || input.stage === 'aprovado_final'
      ? input.stage
      : 'sugestao_look';
  try {
    await setDoc(ref, {
      ownerId: uid,
      clientId: cleanId(input.clientId),
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      collectionName: cleanStr(input.collectionName, 80) || 'Colcci / Reserva',
      stage: validStage,
      title: cleanStr(input.title, VALIDATION_LIMITS.NAME_MAX) || 'Curadoria Look Boutique',
      size: cleanStr(input.size, VALIDATION_LIMITS.SIZE_MAX) || 'M / 38',
      estimatedValue: Number(Math.max(0, Math.min(100_000_000, Number(input.estimatedValue) || 0)).toFixed(2)),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Consultora Toque Final',
      date: cleanDate(input.date, todayISO()),
      imageDataUrl: cleanStr(input.imageDataUrl, 350000),
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `lookbooks/${ref.id}`);
  }
}

export async function updateLookbookStage(
  lookId: string,
  stage: LookbookStage
): Promise<void> {
  try {
    await updateDoc(doc(db, 'lookbooks', lookId), {
      stage,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `lookbooks/${lookId}`);
  }
}

export async function deleteLookbookItem(lookId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'lookbooks', lookId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `lookbooks/${lookId}`);
  }
}

export async function createConsignment(
  uid: string,
  input: Omit<BoutiqueConsignment, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const ref = doc(collection(db, 'consignments'));
  const validStatus: ConsignmentStatus =
    input.status === 'devolvido_parcial' ||
    input.status === 'convertido_venda' ||
    input.status === 'devolvido_total' ||
    input.status === 'atrasado'
      ? input.status
      : 'em_aberto';
  try {
    await setDoc(ref, {
      ownerId: uid,
      consignmentCode: cleanStr(input.consignmentCode, 40) || `CON-${Date.now().toString().slice(-4)}`,
      clientId: cleanId(input.clientId),
      clientName: cleanStr(input.clientName, VALIDATION_LIMITS.NAME_MAX) || 'Cliente Boutique',
      clientWhatsapp: cleanStr(input.clientWhatsapp, VALIDATION_LIMITS.PHONE_MAX),
      clientEmail: cleanStr(input.clientEmail, VALIDATION_LIMITS.EMAIL_MAX),
      sellerName: cleanStr(input.sellerName, VALIDATION_LIMITS.SHORT_TEXT_MAX) || 'Amanda Ribeiro',
      itemsSummary: cleanStr(input.itemsSummary, VALIDATION_LIMITS.NOTES_MAX) || 'Peças em consignado',
      totalItemsCount: Math.max(1, Math.min(200, Math.round(Number(input.totalItemsCount) || 1))),
      returnedItemsCount: Math.max(0, Math.min(200, Math.round(Number(input.returnedItemsCount) || 0))),
      convertedItemsCount: Math.max(0, Math.min(200, Math.round(Number(input.convertedItemsCount) || 0))),
      totalValue: Number(Math.max(0, Math.min(100_000_000, Number(input.totalValue) || 0)).toFixed(2)),
      convertedValue: Number(Math.max(0, Math.min(100_000_000, Number(input.convertedValue) || 0)).toFixed(2)),
      withdrawnDate: cleanDate(input.withdrawnDate, todayISO()),
      returnDueDate: cleanDate(input.returnDueDate, addDaysISO(todayISO(), 5)),
      status: validStatus,
      notes: cleanStr(input.notes, VALIDATION_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ref.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `consignments/${ref.id}`);
  }
}

export async function updateConsignment(
  consignmentId: string,
  patch: Partial<
    Pick<
      BoutiqueConsignment,
      | 'returnedItemsCount'
      | 'convertedItemsCount'
      | 'convertedValue'
      | 'status'
      | 'notes'
    >
  >
): Promise<void> {
  try {
    const cleanPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.returnedItemsCount !== undefined) {
      cleanPatch.returnedItemsCount = Math.max(0, Math.min(200, Math.round(Number(patch.returnedItemsCount) || 0)));
    }
    if (patch.convertedItemsCount !== undefined) {
      cleanPatch.convertedItemsCount = Math.max(0, Math.min(200, Math.round(Number(patch.convertedItemsCount) || 0)));
    }
    if (patch.convertedValue !== undefined) {
      cleanPatch.convertedValue = Number(Math.max(0, Math.min(100_000_000, Number(patch.convertedValue) || 0)).toFixed(2));
    }
    if (patch.status !== undefined) {
      cleanPatch.status = patch.status;
    }
    if (patch.notes !== undefined) {
      cleanPatch.notes = cleanStr(patch.notes, VALIDATION_LIMITS.NOTES_MAX);
    }
    await updateDoc(doc(db, 'consignments', consignmentId), cleanPatch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `consignments/${consignmentId}`);
  }
}

export async function deleteConsignment(consignmentId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'consignments', consignmentId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `consignments/${consignmentId}`);
  }
}

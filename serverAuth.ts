const OWNER_EMAILS = new Set(['tarcisiodmt@gmail.com', 'tmdojr@gmail.com']);

export function extractBearerToken(authorization: string | undefined): string | undefined {
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorization?.trim() || '');
  return match?.[1];
}

export function isVerifiedOwnerClaims(claims: {
  email?: unknown;
  email_verified?: unknown;
}): boolean {
  return (
    claims.email_verified === true &&
    typeof claims.email === 'string' &&
    OWNER_EMAILS.has(claims.email.trim().toLowerCase())
  );
}

export function getFirebaseAuthErrorCode(error: unknown): string {
  if (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    typeof error.code === 'string'
  ) {
    return error.code;
  }
  return '';
}

export interface FirebaseServiceAccountCredential {
  projectId: string;
  clientEmail: string;
  privateKey: string;
}

export function parseFirebaseServiceAccountJson(value: string): FirebaseServiceAccountCredential {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON precisa conter JSON válido.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_JSON precisa ser um objeto de conta de serviço.');
  }
  const account = parsed as Record<string, unknown>;
  const projectId = account.projectId ?? account.project_id;
  const clientEmail = account.clientEmail ?? account.client_email;
  const privateKey = account.privateKey ?? account.private_key;
  if (
    typeof projectId !== 'string' ||
    !projectId.trim() ||
    typeof clientEmail !== 'string' ||
    !clientEmail.trim() ||
    typeof privateKey !== 'string' ||
    !privateKey.trim()
  ) {
    throw new Error('A conta de serviço precisa conter project_id, client_email e private_key.');
  }
  return {
    projectId: projectId.trim(),
    clientEmail: clientEmail.trim(),
    privateKey: privateKey.replace(/\\n/g, '\n'),
  };
}

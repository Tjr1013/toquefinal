const REQUIRED_KEYS = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_SUPER_ADMIN_EMAIL',
] as const;

export function validateEnv(env: Record<string, string | undefined>): string[] {
  return REQUIRED_KEYS.filter((key) => !env[key] || env[key]?.trim() === '');
}

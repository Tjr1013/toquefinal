export function resolveAuditOwnerId(
  collectionName: string,
  documentId: string,
  record: Record<string, unknown> | undefined
): string {
  const explicitOwnerId = record?.ownerId;
  if (typeof explicitOwnerId === 'string' && explicitOwnerId.trim()) {
    return explicitOwnerId.trim();
  }
  if (collectionName !== 'users') return '';

  const profileUid = record?.uid;
  if (typeof profileUid === 'string' && profileUid.trim()) {
    return profileUid.trim();
  }
  return documentId.trim();
}

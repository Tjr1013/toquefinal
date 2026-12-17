export type SellerActor = {
  ownerId: string;
  actorUid: string;
  actorEmail: string;
  actorName: string;
  actorRole: 'vendedora';
  sellerAccessId: string;
};

type SellerMembership = {
  id: string;
  ownerId: unknown;
  role: unknown;
  name: unknown;
};

export function resolveSellerActor(
  memberships: SellerMembership[],
  authUid: string,
  email: string,
): SellerActor | undefined {
  if (memberships.length !== 1) return undefined;
  const membership = memberships[0];
  if (
    membership.role !== 'vendedora' ||
    typeof membership.ownerId !== 'string' ||
    !membership.ownerId.trim()
  ) {
    return undefined;
  }

  const actorEmail = email.trim().toLowerCase();
  const actorName = typeof membership.name === 'string' ? membership.name.trim().slice(0, 120) : '';
  return {
    ownerId: membership.ownerId.trim(),
    actorUid: authUid,
    actorEmail,
    actorName: actorName || actorEmail,
    actorRole: 'vendedora',
    sellerAccessId: membership.id,
  };
}

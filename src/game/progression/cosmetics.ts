import {
  DEFAULT_EQUIPPED_COSMETICS,
  cosmeticRegistry,
  getDefaultOwnedCosmeticIds,
  type CosmeticItemDef,
  type CosmeticSlot,
} from '../content/cosmetics.ts';
import {
  loadUnifiedSave,
  tryUpdateUnifiedSave,
} from '../persistence/schema.ts';

interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PurchaseResult =
  | { ok: true; item: CosmeticItemDef; balance: number }
  | {
      ok: false;
      reason:
        | 'not_found'
        | 'invalid_price'
        | 'already_owned'
        | 'insufficient_funds'
        | 'persistence_failed';
      balance: number;
    };

export type EquipResult =
  | { ok: true; item: CosmeticItemDef }
  | { ok: false; reason: 'not_found' | 'not_owned' | 'persistence_failed' };

export function getOwnedCosmeticIds(storage?: StorageLike | null): string[] {
  const save = loadUnifiedSave(storage);
  const owned = new Set<string>([
    ...getDefaultOwnedCosmeticIds(),
    ...save.progression.ownedCosmeticIds,
  ]);
  return Array.from(owned);
}

export function isCosmeticOwned(itemId: string, storage?: StorageLike | null): boolean {
  const item = cosmeticRegistry.tryGet(itemId);
  if (!item) return false;
  if (item.isDefault || item.priceChronons === 0) return true;
  return getOwnedCosmeticIds(storage).includes(itemId);
}

export function getEquippedCosmetics(storage?: StorageLike | null): Record<CosmeticSlot, string> {
  const save = loadUnifiedSave(storage);
  const owned = new Set(getOwnedCosmeticIds(storage));
  const out: Record<CosmeticSlot, string> = { ...DEFAULT_EQUIPPED_COSMETICS };

  for (const slot of Object.keys(DEFAULT_EQUIPPED_COSMETICS) as CosmeticSlot[]) {
    const savedId = save.progression.equippedCosmetics[slot];
    if (!savedId) continue;
    const item = cosmeticRegistry.tryGet(savedId);
    if (item && item.slot === slot && owned.has(savedId)) {
      out[slot] = savedId;
    }
  }
  return out;
}

export function getEquippedCosmeticDef(
  slot: CosmeticSlot,
  storage?: StorageLike | null
): CosmeticItemDef {
  const equipped = getEquippedCosmetics(storage);
  return (
    cosmeticRegistry.tryGet(equipped[slot]) ??
    cosmeticRegistry.get(DEFAULT_EQUIPPED_COSMETICS[slot])
  );
}

/**
 * Atomically validates ownership, price, balance, and persists both the wallet deduction
 * and cosmetic unlock + ledger record. Never reports success if storage write fails.
 */
export function purchaseCosmetic(
  itemId: string,
  storage?: StorageLike | null,
  now: Date = new Date()
): PurchaseResult {
  const item = cosmeticRegistry.tryGet(itemId);
  const prevBalance = loadUnifiedSave(storage).progression.wallet.chronons ?? 0;
  if (!item) {
    return { ok: false, reason: 'not_found', balance: prevBalance };
  }
  if (!Number.isFinite(item.priceChronons) || !Number.isInteger(item.priceChronons) || item.priceChronons < 0) {
    return { ok: false, reason: 'invalid_price', balance: prevBalance };
  }

  let failReason: 'already_owned' | 'insufficient_funds' | null = null;
  const txId = `purchase-${item.id}`;
  const nowIso = now.toISOString();

  const res = tryUpdateUnifiedSave((cur) => {
    const owned = new Set<string>([
      ...getDefaultOwnedCosmeticIds(),
      ...cur.progression.ownedCosmeticIds,
    ]);
    if (owned.has(item.id) || cur.progression.economy.processedTxIds.includes(txId)) {
      failReason = 'already_owned';
      return cur;
    }

    const bal = cur.progression.wallet.chronons ?? 0;
    if (bal < item.priceChronons) {
      failReason = 'insufficient_funds';
      return cur;
    }

    const nextBal = bal - item.priceChronons;
    cur.progression.wallet.chronons = nextBal;
    owned.add(item.id);
    cur.progression.ownedCosmeticIds = Array.from(owned);
    cur.progression.economy.processedTxIds.push(txId);
    if (item.priceChronons > 0) {
      cur.progression.economy.transactions = [
        {
          id: txId,
          amount: -item.priceChronons,
          balanceAfter: nextBal,
          reason: `Store: ${item.name}`,
          category: 'purchase' as const,
          createdAtIso: nowIso,
        },
        ...cur.progression.economy.transactions,
      ].slice(0, 60);
    }
    return cur;
  }, storage);

  if (failReason) {
    return { ok: false, reason: failReason, balance: prevBalance };
  }
  if (!res.ok) {
    return { ok: false, reason: 'persistence_failed', balance: prevBalance };
  }
  return { ok: true, item, balance: res.save.progression.wallet.chronons ?? 0 };
}

export function equipCosmetic(
  itemId: string,
  storage?: StorageLike | null
): EquipResult {
  const item = cosmeticRegistry.tryGet(itemId);
  if (!item) return { ok: false, reason: 'not_found' };
  if (!isCosmeticOwned(itemId, storage)) return { ok: false, reason: 'not_owned' };

  const res = tryUpdateUnifiedSave((cur) => {
    cur.progression.equippedCosmetics = {
      ...cur.progression.equippedCosmetics,
      [item.slot]: item.id,
    };
    return cur;
  }, storage);

  if (!res.ok) return { ok: false, reason: 'persistence_failed' };
  return { ok: true, item };
}

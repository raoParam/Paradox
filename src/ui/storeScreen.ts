import {
  COSMETIC_ITEMS,
  type CosmeticItemDef,
  type CosmeticSlot,
} from '../game/content/cosmetics.ts';
import {
  equipCosmetic,
  getEquippedCosmetics,
  getOwnedCosmeticIds,
  purchaseCosmetic,
} from '../game/progression/cosmetics.ts';
import { getChrononBalance } from '../game/progression/economy.ts';
import { drawShipGeometry } from '../game/renderer.ts';
import { UI_ICONS } from './icons.ts';

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      default: return '&#39;';
    }
  });
}

const SLOT_LABELS: Readonly<Array<{ id: 'all' | CosmeticSlot; label: string }>> = [
  { id: 'all', label: 'ALL' },
  { id: 'ship', label: 'SHIPS' },
  { id: 'arena_theme', label: 'THEMES' },
  { id: 'trail', label: 'TRAILS' },
  { id: 'pulse', label: 'PULSE' },
  { id: 'dash', label: 'DASH' },
  { id: 'banner', label: 'BANNERS' },
];

const LOADOUT_SLOTS: Readonly<Array<{ id: CosmeticSlot; label: string }>> = [
  { id: 'ship', label: 'SHIP' },
  { id: 'arena_theme', label: 'THEME' },
  { id: 'trail', label: 'TRAIL' },
  { id: 'pulse', label: 'PULSE' },
  { id: 'dash', label: 'DASH' },
  { id: 'banner', label: 'BANNER' },
];

const RARITY_COLOR: Readonly<Record<CosmeticItemDef['rarity'], string>> = {
  common: '#94a3b8',
  rare: '#38bdf8',
  epic: '#f59e0b',
  mythic: '#c084fc',
};

function renderPreviewBox(item: CosmeticItemDef): string {
  if (item.slot === 'ship') {
    return `
      <div class="store-preview-frame ship" style="--item-accent:${item.accent}">
        <canvas class="store-preview-canvas" width="192" height="128" data-ship-canvas="${escapeHtml(item.id)}" aria-hidden="true"></canvas>
      </div>
    `;
  }
  if (item.slot === 'arena_theme' && item.arenaTheme) {
    const t = item.arenaTheme;
    return `
      <div class="store-preview-frame theme" style="--item-accent:${item.accent}">
        <div class="store-theme-prev" style="background:${t.floor};border-color:${t.wall};--tp:${t.player};--ts:${t.shard}">
          <div class="store-theme-grid" style="background-image:linear-gradient(${t.gridColor ?? 'rgba(255,255,255,0.08)'} 1px, transparent 1px),linear-gradient(90deg, ${t.gridColor ?? 'rgba(255,255,255,0.08)'} 1px, transparent 1px)"></div>
          <span class="store-theme-dot p"></span>
          <span class="store-theme-dot s"></span>
        </div>
      </div>
    `;
  }
  if (item.slot === 'trail' && item.trail) {
    return `
      <div class="store-preview-frame fx" style="--item-accent:${item.accent}">
        <div class="store-fx-prev" aria-hidden="true">
          <span class="store-trail-dot" style="background:${item.trail.color};--ti:0"></span>
          <span class="store-trail-dot" style="background:${item.trail.accent};--ti:1"></span>
          <span class="store-trail-dot" style="background:${item.trail.color};--ti:2"></span>
          <span class="store-trail-dot" style="background:${item.trail.accent};--ti:3"></span>
          <span class="store-trail-dot head" style="background:${item.trail.color};--ti:4"></span>
        </div>
      </div>
    `;
  }
  if (item.slot === 'pulse' && item.pulse) {
    const rings = Array.from({ length: item.pulse.rings }, (_, i) =>
      `<span class="store-pulse-ring${item.pulse?.dashed ? ' dashed' : ''}" style="border-color:${i === 0 ? item.pulse?.color : item.pulse?.core};--pi:${i}"></span>`
    ).join('');
    return `
      <div class="store-preview-frame fx" style="--item-accent:${item.accent}">
        <div class="store-fx-prev" aria-hidden="true">${rings}</div>
      </div>
    `;
  }
  if (item.slot === 'dash' && item.dash) {
    return `
      <div class="store-preview-frame fx" style="--item-accent:${item.accent}">
        <div class="store-fx-prev" aria-hidden="true">
          <span class="store-dash-streak" style="background:${item.dash.color};color:${item.dash.color}"></span>
          ${item.dash.ring ? `<span class="store-dash-ring" style="border-color:${item.dash.color}"></span>` : ''}
        </div>
      </div>
    `;
  }
  if (item.slot === 'banner' && item.banner) {
    return `
      <div class="store-preview-frame banner" style="--item-accent:${item.accent}">
        <div class="store-banner-prev" style="background:${item.banner.gradient};border-color:${item.banner.border};box-shadow:0 0 18px ${item.banner.glow}">
          <span style="color:${item.accent}">${escapeHtml(item.banner.badge)}</span>
        </div>
      </div>
    `;
  }
  return `<div class="store-preview-frame fx"><div class="store-fx-prev"></div></div>`;
}

export interface StoreScreenCallbacks {
  onBack: () => void;
  onCosmeticsChanged: () => void;
}

export function renderStoreScreenInto(
  container: HTMLElement,
  initialMode: 'store' | 'collection',
  callbacks: StoreScreenCallbacks
): void {
  let mode: 'store' | 'collection' = initialMode;
  let activeSlot: 'all' | CosmeticSlot = 'all';
  let pendingConfirmId: string | null = null;
  let statusMsg = '';
  let statusTone: 'ok' | 'err' = 'ok';

  const drawShipCanvases = () => {
    container.querySelectorAll<HTMLCanvasElement>('[data-ship-canvas]').forEach((cv) => {
      const id = cv.dataset.shipCanvas;
      const item = COSMETIC_ITEMS.find((c) => c.id === id);
      if (!item?.ship) return;
      const ctx = cv.getContext('2d');
      if (!ctx) return;
      ctx.clearRect(0, 0, cv.width, cv.height);
      ctx.save();
      ctx.translate(cv.width / 2, cv.height / 2);
      ctx.rotate(-0.35);
      // 2x crisp backing resolution (192x128) rendered with preserved 3:2 aspect ratio
      drawShipGeometry(ctx, item.ship.kind, 32, item.ship.primary, item.ship.core, item.ship.core);
      ctx.restore();
    });
  };

  const draw = () => {
    const balance = getChrononBalance();
    const owned = new Set(getOwnedCosmeticIds());
    const equipped = getEquippedCosmetics();

    const filtered = COSMETIC_ITEMS.filter((item) => {
      if (mode === 'collection' && !owned.has(item.id)) return false;
      if (activeSlot !== 'all' && item.slot !== activeSlot) return false;
      return true;
    });

    const cardsHtml =
      filtered.length === 0
        ? `<div class="store-empty">
            <strong>No unlocked items in this slot yet.</strong>
            <span>Switch to Store to unlock new gear with Chronons.</span>
          </div>`
        : filtered
            .map((item) => {
              const isOwned = owned.has(item.id);
              const isEquipped = equipped[item.slot] === item.id;
              const confirming = pendingConfirmId === item.id;
              const canAfford = balance >= item.priceChronons;
              const rColor = RARITY_COLOR[item.rarity];
              return `
                <div class="store-card rarity-${item.rarity}${isEquipped ? ' equipped' : ''}" style="--item-accent:${item.accent};--rarity-color:${rColor}">
                  <div class="store-card-accent-bar" aria-hidden="true"></div>
                  <div class="store-card-top">
                    <span class="store-rarity" style="color:${rColor}">${item.rarity.toUpperCase()}</span>
                    <span class="store-slot-tag">${item.slot.replace('_', ' ').toUpperCase()}</span>
                  </div>
                  ${renderPreviewBox(item)}
                  <div class="store-card-info">
                    <strong>${escapeHtml(item.name)}</strong>
                    <small>${escapeHtml(item.description)}</small>
                  </div>
                  <div class="store-card-actions">
                    ${
                      isEquipped
                        ? `<button type="button" class="store-btn equipped" disabled>EQUIPPED</button>`
                        : isOwned
                          ? `<button type="button" class="store-btn equip" data-store-equip="${escapeHtml(item.id)}">EQUIP</button>`
                          : confirming
                            ? `<div class="store-confirm-row">
                                <button type="button" class="store-btn confirm" data-store-confirm="${escapeHtml(item.id)}">CONFIRM ${item.priceChronons} CR</button>
                                <button type="button" class="store-btn cancel" data-store-cancel>CANCEL</button>
                              </div>`
                            : `<button type="button" class="store-btn buy${canAfford ? '' : ' short'}" data-store-buy="${escapeHtml(item.id)}">
                                ${item.priceChronons} CR
                              </button>`
                    }
                  </div>
                </div>
              `;
            })
            .join('');

    const vaultSidebarHtml =
      mode === 'collection'
        ? `<aside class="vault-sidebar" aria-label="Active Loadout">
            <div class="vault-sidebar-head">
              <span>LOADOUT</span>
              <button type="button" class="vault-all-btn${activeSlot === 'all' ? ' active' : ''}" data-store-slot="all">ALL (${owned.size})</button>
            </div>
            <div class="vault-slot-list">
              ${LOADOUT_SLOTS.map(({ id: slot, label }) => {
                const eqId = equipped[slot];
                const eqItem = COSMETIC_ITEMS.find((c) => c.id === eqId);
                const rColor = eqItem ? RARITY_COLOR[eqItem.rarity] : '#94a3b8';
                return `<button type="button" class="vault-slot-tile${activeSlot === slot ? ' active' : ''}" data-store-slot="${slot}" style="--item-accent:${eqItem?.accent ?? '#38bdf8'};--rarity-color:${rColor}">
                  <span class="vst-dot" aria-hidden="true"></span>
                  <span class="vst-meta">
                    <span class="vst-slot">${label}</span>
                    <strong>${escapeHtml(eqItem?.name ?? 'Default')}</strong>
                  </span>
                </button>`;
              }).join('')}
            </div>
          </aside>`
        : '';

    container.innerHTML = `
      <div class="modal-sheet modal-sheet-wide store-sheet store-v2${mode === 'collection' ? ' is-collection' : ''}">
        <div class="sheet-head">
          <div class="cmp-title-wrap">
            <span class="eyebrow">${mode === 'collection' ? 'LOADOUT VAULT' : 'ARMORY & COSMETICS'}</span>
            <h2 class="sheet-title">${mode === 'collection' ? 'COLLECTION' : 'STORE'}</h2>
          </div>
          <div class="store-head-right">
            <span class="store-bal-pill">${balance.toLocaleString()} <small>CR</small></span>
            <button class="sheet-close" type="button" data-store-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
          </div>
        </div>

        <div class="store-toolbar compact">
          <div class="store-mode-tabs" role="tablist" aria-label="View Mode">
            <button type="button" role="tab" aria-selected="${mode === 'store'}" class="cmp-ch-tab${mode === 'store' ? ' active' : ''}" data-store-mode="store">STORE</button>
            <button type="button" role="tab" aria-selected="${mode === 'collection'}" class="cmp-ch-tab${mode === 'collection' ? ' active' : ''}" data-store-mode="collection">COLLECTION · ${owned.size}/${COSMETIC_ITEMS.length}</button>
          </div>
          <div class="store-slot-tabs" role="tablist" aria-label="Categories">
            ${SLOT_LABELS.map(
              (s) => `<button type="button" role="tab" aria-selected="${activeSlot === s.id}" class="store-slot-btn${activeSlot === s.id ? ' active' : ''}" data-store-slot="${s.id}">${s.label}</button>`
            ).join('')}
          </div>
        </div>

        ${statusMsg ? `<div class="store-status ${statusTone}">${escapeHtml(statusMsg)}</div>` : ''}

        <div class="store-body${mode === 'collection' ? ' with-vault' : ''}">
          ${vaultSidebarHtml}
          <div class="store-grid">
            ${cardsHtml}
          </div>
        </div>
      </div>
    `;

    drawShipCanvases();

    container.querySelector('[data-store-back]')?.addEventListener('click', callbacks.onBack);
    container.querySelectorAll<HTMLButtonElement>('[data-store-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        mode = btn.dataset.storeMode === 'collection' ? 'collection' : 'store';
        pendingConfirmId = null;
        statusMsg = '';
        draw();
      });
    });
    container.querySelectorAll<HTMLButtonElement>('[data-store-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSlot = (btn.dataset.storeSlot as 'all' | CosmeticSlot) || 'all';
        pendingConfirmId = null;
        draw();
      });
    });
    container.querySelectorAll<HTMLButtonElement>('[data-store-buy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.storeBuy;
        if (!id) return;
        pendingConfirmId = id;
        statusMsg = '';
        draw();
      });
    });
    container.querySelector('[data-store-cancel]')?.addEventListener('click', () => {
      pendingConfirmId = null;
      draw();
    });
    container.querySelectorAll<HTMLButtonElement>('[data-store-confirm]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.storeConfirm;
        if (!id) return;
        const res = purchaseCosmetic(id);
        pendingConfirmId = null;
        if (res.ok) {
          statusTone = 'ok';
          statusMsg = `Unlocked ${res.item.name}!`;
        } else {
          statusTone = 'err';
          statusMsg =
            res.reason === 'insufficient_funds'
              ? 'Not enough Chronons (CR).'
              : res.reason === 'already_owned'
                ? 'Already owned.'
                : res.reason === 'persistence_failed'
                  ? 'Save failed — purchase cancelled.'
                  : 'Purchase unavailable.';
        }
        draw();
      });
    });
    container.querySelectorAll<HTMLButtonElement>('[data-store-equip]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.storeEquip;
        if (!id) return;
        const res = equipCosmetic(id);
        if (res.ok) {
          statusTone = 'ok';
          statusMsg = `Equipped ${res.item.name}.`;
          callbacks.onCosmeticsChanged();
        } else {
          statusTone = 'err';
          statusMsg = res.reason === 'persistence_failed' ? 'Save failed — could not equip.' : 'Cannot equip item.';
        }
        draw();
      });
    });
  };

  draw();
}

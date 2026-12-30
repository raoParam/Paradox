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
import { buildCosmeticCelebration, progressionCelebrations } from './celebrations.ts';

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

const SUCCESS_TOAST_DURATION_MS = 3000;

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

function renderCardActionsHtml(
  item: CosmeticItemDef,
  isOwned: boolean,
  isEquipped: boolean,
  confirming: boolean,
  canAfford: boolean
): string {
  if (isEquipped) {
    return `<button type="button" class="store-btn equipped" disabled>EQUIPPED</button>`;
  }
  if (isOwned) {
    return `<button type="button" class="store-btn equip" data-store-equip="${escapeHtml(item.id)}">EQUIP</button>`;
  }
  if (confirming) {
    return `<div class="store-confirm-row">
      <button type="button" class="store-btn confirm" data-store-confirm="${escapeHtml(item.id)}">CONFIRM ${item.priceChronons} CR</button>
      <button type="button" class="store-btn cancel" data-store-cancel>CANCEL</button>
    </div>`;
  }
  return `<button type="button" class="store-btn buy${canAfford ? '' : ' short'}" data-store-buy="${escapeHtml(item.id)}">
    ${item.priceChronons} CR
  </button>`;
}

function renderCardHtml(
  item: CosmeticItemDef,
  owned: ReadonlySet<string>,
  equipped: Readonly<Record<string, string>>,
  pendingConfirmId: string | null,
  balance: number
): string {
  const isOwned = owned.has(item.id);
  const isEquipped = equipped[item.slot] === item.id;
  const confirming = pendingConfirmId === item.id;
  const canAfford = balance >= item.priceChronons;
  const rColor = RARITY_COLOR[item.rarity];
  return `
    <div class="store-card rarity-${item.rarity}${isEquipped ? ' equipped' : ''}" data-item-id="${escapeHtml(item.id)}" style="--item-accent:${item.accent};--rarity-color:${rColor}">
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
      <div class="store-card-actions" data-card-actions>
        ${renderCardActionsHtml(item, isOwned, isEquipped, confirming, canAfford)}
      </div>
    </div>
  `;
}

function renderVaultSlotTileHtml(
  slot: CosmeticSlot,
  label: string,
  activeSlot: 'all' | CosmeticSlot,
  equipped: Readonly<Record<string, string>>
): string {
  const eqId = equipped[slot];
  const eqItem = COSMETIC_ITEMS.find((c) => c.id === eqId);
  const rColor = eqItem ? RARITY_COLOR[eqItem.rarity] : '#94a3b8';
  return `<button type="button" class="vault-slot-tile${activeSlot === slot ? ' active' : ''}" data-store-slot="${slot}" data-vault-tile="${slot}" aria-pressed="${activeSlot === slot ? 'true' : 'false'}" style="--item-accent:${eqItem?.accent ?? '#38bdf8'};--rarity-color:${rColor}">
    <span class="vst-dot" aria-hidden="true"></span>
    <span class="vst-meta">
      <span class="vst-slot">${label}</span>
      <strong>${escapeHtml(eqItem?.name ?? 'Default')}</strong>
    </span>
  </button>`;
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
  let toastTimer: number | null = null;

  const clearToastTimer = () => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
  };

  const dismissToast = () => {
    clearToastTimer();
    const host = container.querySelector<HTMLElement>('[data-store-toast-host]');
    if (host) host.innerHTML = '';
  };

  const showToast = (message: string, tone: 'ok' | 'err') => {
    clearToastTimer();
    const host = container.querySelector<HTMLElement>('[data-store-toast-host]');
    if (!host) return;
    host.innerHTML = `
      <div class="store-toast ${tone}" role="${tone === 'err' ? 'alert' : 'status'}" aria-live="${tone === 'err' ? 'assertive' : 'polite'}">
        <span class="store-toast-msg">${escapeHtml(message)}</span>
        ${tone === 'err' ? `<button type="button" class="store-toast-close" data-toast-close aria-label="Dismiss message">×</button>` : ''}
      </div>
    `;
    host.querySelector('[data-toast-close]')?.addEventListener('click', dismissToast);
    // Success toasts auto-dismiss after exactly 3 seconds; errors remain dismissible so players can read them.
    if (tone === 'ok') {
      toastTimer = window.setTimeout(() => {
        toastTimer = null;
        const currentHost = container.querySelector<HTMLElement>('[data-store-toast-host]');
        if (currentHost) currentHost.innerHTML = '';
      }, SUCCESS_TOAST_DURATION_MS);
    }
  };

  const drawShipCanvases = (scope: ParentNode) => {
    scope.querySelectorAll<HTMLCanvasElement>('[data-ship-canvas]').forEach((cv) => {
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

  // Mount the stable shell once; subsequent updates mutate only targeted nodes.
  container.innerHTML = `
    <div class="modal-sheet modal-sheet-wide store-sheet store-v2">
      <div class="sheet-head">
        <div class="cmp-title-wrap">
          <span class="eyebrow" data-store-eyebrow></span>
          <h2 class="sheet-title" data-store-title></h2>
        </div>
        <div class="store-head-right">
          <span class="store-bal-pill" data-store-bal></span>
          <button class="sheet-close" type="button" data-store-back>${UI_ICONS.back(13)}<span>LOBBY</span></button>
        </div>
      </div>

      <div class="store-toolbar compact">
        <div class="store-mode-tabs" role="tablist" aria-label="View Mode">
          <button type="button" role="tab" class="cmp-ch-tab" data-store-mode="store">STORE</button>
          <button type="button" role="tab" class="cmp-ch-tab" data-store-mode="collection"></button>
        </div>
        <div class="store-slot-tabs" role="tablist" aria-label="Categories">
          ${SLOT_LABELS.map(
            (s) => `<button type="button" role="tab" class="store-slot-btn" data-store-slot="${s.id}">${s.label}</button>`
          ).join('')}
        </div>
      </div>

      <div class="store-body" data-store-body>
        <aside class="vault-sidebar hidden" data-vault-sidebar aria-label="Active Loadout">
          <div class="vault-live-ship" data-vault-live-ship>
            <div class="vls-stage">
              <canvas class="vls-canvas" width="192" height="128" data-vault-ship-canvas aria-hidden="true"></canvas>
            </div>
            <div class="vls-meta">
              <span class="vls-label">ACTIVE SHIP</span>
              <strong data-vault-ship-name>Default</strong>
            </div>
          </div>
          <div class="vault-sidebar-head">
            <span>LOADOUT</span>
            <button type="button" class="vault-all-btn" data-store-slot="all" data-vault-all></button>
          </div>
          <div class="vault-slot-list" data-vault-list></div>
        </aside>
        <div class="store-grid" data-store-grid></div>
      </div>

      <div class="store-toast-host" data-store-toast-host aria-live="polite"></div>
    </div>
  `;

  const sheetEl = container.querySelector<HTMLElement>('.store-sheet')!;
  const eyebrowEl = container.querySelector<HTMLElement>('[data-store-eyebrow]')!;
  const titleEl = container.querySelector<HTMLElement>('[data-store-title]')!;
  const balEl = container.querySelector<HTMLElement>('[data-store-bal]')!;
  const modeStoreBtn = container.querySelector<HTMLButtonElement>('[data-store-mode="store"]')!;
  const modeCollectionBtn = container.querySelector<HTMLButtonElement>('[data-store-mode="collection"]')!;
  const bodyEl = container.querySelector<HTMLElement>('[data-store-body]')!;
  const vaultSidebarEl = container.querySelector<HTMLElement>('[data-vault-sidebar]')!;
  const vaultAllBtn = container.querySelector<HTMLButtonElement>('[data-vault-all]')!;
  const vaultListEl = container.querySelector<HTMLElement>('[data-vault-list]')!;
  const vaultLiveShipEl = container.querySelector<HTMLElement>('[data-vault-live-ship]')!;
  const vaultShipCanvasEl = container.querySelector<HTMLCanvasElement>('[data-vault-ship-canvas]')!;
  const vaultShipNameEl = container.querySelector<HTMLElement>('[data-vault-ship-name]')!;
  const gridEl = container.querySelector<HTMLElement>('[data-store-grid]')!;

  const triggerFx = (el: HTMLElement | null, cls: 'fx-equip' | 'fx-purchase', durationMs: number) => {
    if (!el) return;
    el.classList.remove('fx-equip', 'fx-purchase');
    // Force reflow only on the single animated card so repeated equips replay cleanly.
    void el.offsetWidth;
    el.classList.add(cls);
    window.setTimeout(() => el.classList.remove(cls), durationMs + 40);
  };

  const renderVaultShipPreview = (equipped: Readonly<Record<string, string>>, pulse = false) => {
    const eqId = equipped['ship'];
    const shipItem = COSMETIC_ITEMS.find((c) => c.id === eqId && c.ship) ?? COSMETIC_ITEMS.find((c) => c.ship);
    if (!shipItem?.ship) return;
    const rColor = RARITY_COLOR[shipItem.rarity];
    vaultLiveShipEl.style.setProperty('--item-accent', shipItem.accent);
    vaultLiveShipEl.style.setProperty('--rarity-color', rColor);
    vaultShipNameEl.textContent = shipItem.name;
    const ctx = vaultShipCanvasEl.getContext('2d');
    if (ctx) {
      ctx.clearRect(0, 0, vaultShipCanvasEl.width, vaultShipCanvasEl.height);
      ctx.save();
      ctx.translate(vaultShipCanvasEl.width / 2, vaultShipCanvasEl.height / 2);
      ctx.rotate(-0.35);
      drawShipGeometry(ctx, shipItem.ship.kind, 34, shipItem.ship.primary, shipItem.ship.core, shipItem.ship.core);
      ctx.restore();
    }
    if (pulse) {
      triggerFx(vaultLiveShipEl, 'fx-equip', 300);
    }
  };

  const updateHeaderAndTabs = (balance: number, ownedCount: number) => {
    sheetEl.classList.toggle('is-collection', mode === 'collection');
    eyebrowEl.textContent = mode === 'collection' ? 'LOADOUT VAULT' : 'ARMORY & COSMETICS';
    titleEl.textContent = mode === 'collection' ? 'COLLECTION' : 'STORE';
    balEl.innerHTML = `${balance.toLocaleString()} <small>CR</small>`;

    modeStoreBtn.classList.toggle('active', mode === 'store');
    modeStoreBtn.setAttribute('aria-selected', mode === 'store' ? 'true' : 'false');
    modeCollectionBtn.classList.toggle('active', mode === 'collection');
    modeCollectionBtn.setAttribute('aria-selected', mode === 'collection' ? 'true' : 'false');
    modeCollectionBtn.textContent = `COLLECTION · ${ownedCount}/${COSMETIC_ITEMS.length}`;

    vaultAllBtn.textContent = `ALL (${ownedCount})`;
    vaultAllBtn.classList.toggle('active', activeSlot === 'all');

    const isCollection = mode === 'collection';
    bodyEl.classList.toggle('with-vault', isCollection);
    vaultSidebarEl.classList.toggle('hidden', !isCollection);
  };

  const updateSlotHighlights = () => {
    container.querySelectorAll<HTMLButtonElement>('[data-store-slot]').forEach((btn) => {
      const isActive = (btn.dataset.storeSlot || 'all') === activeSlot;
      btn.classList.toggle('active', isActive);
      if (btn.getAttribute('role') === 'tab') {
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      } else if (btn.dataset.vaultTile) {
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
      }
    });
  };

  const renderVaultTiles = (equipped: Readonly<Record<string, string>>) => {
    // Only rebuilt on mode switch — slot clicks and equips never reset vaultSidebar.scrollTop.
    vaultListEl.innerHTML = LOADOUT_SLOTS.map(({ id, label }) =>
      renderVaultSlotTileHtml(id, label, activeSlot, equipped)
    ).join('');
  };

  const updateVaultTile = (slot: CosmeticSlot, equipped: Readonly<Record<string, string>>) => {
    const existing = vaultListEl.querySelector<HTMLButtonElement>(`[data-vault-tile="${slot}"]`);
    const meta = LOADOUT_SLOTS.find((s) => s.id === slot);
    if (!existing || !meta) return;
    const eqId = equipped[slot];
    const eqItem = COSMETIC_ITEMS.find((c) => c.id === eqId);
    const rColor = eqItem ? RARITY_COLOR[eqItem.rarity] : '#94a3b8';
    existing.style.setProperty('--item-accent', eqItem?.accent ?? '#38bdf8');
    existing.style.setProperty('--rarity-color', rColor);
    const nameEl = existing.querySelector('strong');
    if (nameEl) nameEl.textContent = eqItem?.name ?? 'Default';
  };

  const updateCardInPlace = (
    itemId: string,
    owned: ReadonlySet<string>,
    equipped: Readonly<Record<string, string>>,
    balance: number
  ) => {
    const item = COSMETIC_ITEMS.find((c) => c.id === itemId);
    if (!item) return;
    const card = gridEl.querySelector<HTMLElement>(`.store-card[data-item-id="${CSS.escape(itemId)}"]`);
    if (!card) return;
    const isOwned = owned.has(item.id);
    const isEquipped = equipped[item.slot] === item.id;
    const confirming = pendingConfirmId === item.id;
    const canAfford = balance >= item.priceChronons;
    card.classList.toggle('equipped', isEquipped);
    const actionsEl = card.querySelector<HTMLElement>('[data-card-actions]');
    if (actionsEl) {
      actionsEl.innerHTML = renderCardActionsHtml(item, isOwned, isEquipped, confirming, canAfford);
    }
  };

  const updateBuyAffordability = (
    owned: ReadonlySet<string>,
    equipped: Readonly<Record<string, string>>,
    balance: number
  ) => {
    gridEl.querySelectorAll<HTMLElement>('.store-card[data-item-id]').forEach((card) => {
      const id = card.dataset.itemId;
      if (!id || owned.has(id) || id === pendingConfirmId) return;
      const item = COSMETIC_ITEMS.find((c) => c.id === id);
      if (!item) return;
      const buyBtn = card.querySelector<HTMLButtonElement>('[data-store-buy]');
      if (buyBtn) {
        buyBtn.classList.toggle('short', balance < item.priceChronons);
      }
      void equipped;
    });
  };

  const renderGrid = (resetScroll: boolean) => {
    const balance = getChrononBalance();
    const owned = new Set(getOwnedCosmeticIds());
    const equipped = getEquippedCosmetics();
    const prevScrollTop = gridEl.scrollTop;

    const filtered = COSMETIC_ITEMS.filter((item) => {
      if (mode === 'collection' && !owned.has(item.id)) return false;
      if (activeSlot !== 'all' && item.slot !== activeSlot) return false;
      return true;
    });

    gridEl.innerHTML =
      filtered.length === 0
        ? `<div class="store-empty">
            <strong>No unlocked items in this slot yet.</strong>
            <span>Switch to Store to unlock new gear with Chronons.</span>
          </div>`
        : filtered.map((item) => renderCardHtml(item, owned, equipped, pendingConfirmId, balance)).join('');

    drawShipCanvases(gridEl);
    gridEl.scrollTop = resetScroll ? 0 : prevScrollTop;
  };

  // Initial render
  {
    const balance = getChrononBalance();
    const owned = new Set(getOwnedCosmeticIds());
    const equipped = getEquippedCosmetics();
    updateHeaderAndTabs(balance, owned.size);
    renderVaultTiles(equipped);
    renderVaultShipPreview(equipped);
    updateSlotHighlights();
    renderGrid(true);
  }

  // Delegated listeners — zero re-binding on updates, zero scroll resets
  container.querySelector('[data-store-back]')?.addEventListener('click', () => {
    clearToastTimer();
    callbacks.onBack();
  });

  container.querySelectorAll<HTMLButtonElement>('[data-store-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextMode = btn.dataset.storeMode === 'collection' ? 'collection' : 'store';
      if (nextMode === mode) return;
      mode = nextMode;
      pendingConfirmId = null;
      dismissToast();
      const balance = getChrononBalance();
      const owned = new Set(getOwnedCosmeticIds());
      const equipped = getEquippedCosmetics();
      updateHeaderAndTabs(balance, owned.size);
      if (mode === 'collection') {
        renderVaultTiles(equipped);
        renderVaultShipPreview(equipped);
      }
      updateSlotHighlights();
      renderGrid(true);
    });
  });

  // Handle slot clicks from BOTH top toolbar and vault sidebar without touching sidebar scrollTop
  sheetEl.addEventListener('click', (e) => {
    const slotBtn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-store-slot]');
    if (!slotBtn) return;
    const nextSlot = (slotBtn.dataset.storeSlot as 'all' | CosmeticSlot) || 'all';
    if (nextSlot === activeSlot) return;

    const prevConfirm = pendingConfirmId;
    activeSlot = nextSlot;
    pendingConfirmId = null;
    if (prevConfirm) {
      // No need to touch old card before grid replace
    }
    const vaultScroll = vaultSidebarEl.scrollTop;
    updateSlotHighlights();
    renderGrid(true);
    // Explicitly preserve sidebar scroll independently of grid
    vaultSidebarEl.scrollTop = vaultScroll;
  });

  // Delegated card actions (buy, cancel, confirm, equip) — targeted DOM mutation only, zero scroll reset
  gridEl.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;

    const buyBtn = target.closest<HTMLButtonElement>('[data-store-buy]');
    if (buyBtn) {
      const id = buyBtn.dataset.storeBuy;
      if (!id) return;
      const balance = getChrononBalance();
      const owned = new Set(getOwnedCosmeticIds());
      const equipped = getEquippedCosmetics();
      const prevId = pendingConfirmId;
      pendingConfirmId = id;
      if (prevId && prevId !== id) {
        updateCardInPlace(prevId, owned, equipped, balance);
      }
      updateCardInPlace(id, owned, equipped, balance);
      return;
    }

    const cancelBtn = target.closest<HTMLButtonElement>('[data-store-cancel]');
    if (cancelBtn) {
      const prevId = pendingConfirmId;
      pendingConfirmId = null;
      if (prevId) {
        const balance = getChrononBalance();
        const owned = new Set(getOwnedCosmeticIds());
        const equipped = getEquippedCosmetics();
        updateCardInPlace(prevId, owned, equipped, balance);
      }
      return;
    }

    const confirmBtn = target.closest<HTMLButtonElement>('[data-store-confirm]');
    if (confirmBtn) {
      const id = confirmBtn.dataset.storeConfirm;
      if (!id) return;
      const gridScroll = gridEl.scrollTop;
      const vaultScroll = vaultSidebarEl.scrollTop;
      const res = purchaseCosmetic(id);
      pendingConfirmId = null;
      const balance = getChrononBalance();
      const owned = new Set(getOwnedCosmeticIds());
      const equipped = getEquippedCosmetics();

      if (res.ok) {
        updateHeaderAndTabs(balance, owned.size);
        updateCardInPlace(id, owned, equipped, balance);
        updateBuyAffordability(owned, equipped, balance);
        triggerFx(gridEl.querySelector<HTMLElement>(`.store-card[data-item-id="${CSS.escape(id)}"]`), 'fx-purchase', 600);
        showToast(`Unlocked ${res.item.name}!`, 'ok');
        progressionCelebrations.enqueue([buildCosmeticCelebration(res.item)]);
      } else {
        updateCardInPlace(id, owned, equipped, balance);
        const msg =
          res.reason === 'insufficient_funds'
            ? 'Not enough Chronons (CR).'
            : res.reason === 'already_owned'
              ? 'Already owned.'
              : res.reason === 'persistence_failed'
                ? 'Save failed — purchase cancelled.'
                : 'Purchase unavailable.';
        showToast(msg, 'err');
      }
      gridEl.scrollTop = gridScroll;
      vaultSidebarEl.scrollTop = vaultScroll;
      return;
    }

    const equipBtn = target.closest<HTMLButtonElement>('[data-store-equip]');
    if (equipBtn) {
      const id = equipBtn.dataset.storeEquip;
      if (!id) return;
      const item = COSMETIC_ITEMS.find((c) => c.id === id);
      if (!item) return;
      const gridScroll = gridEl.scrollTop;
      const vaultScroll = vaultSidebarEl.scrollTop;
      const prevEquippedId = getEquippedCosmetics()[item.slot];
      const res = equipCosmetic(id);
      const balance = getChrononBalance();
      const owned = new Set(getOwnedCosmeticIds());
      const equipped = getEquippedCosmetics();

      if (res.ok) {
        if (prevEquippedId && prevEquippedId !== id) {
          updateCardInPlace(prevEquippedId, owned, equipped, balance);
        }
        updateCardInPlace(id, owned, equipped, balance);
        updateVaultTile(item.slot, equipped);
        if (item.slot === 'ship') {
          renderVaultShipPreview(equipped, true);
        }
        triggerFx(gridEl.querySelector<HTMLElement>(`.store-card[data-item-id="${CSS.escape(id)}"]`), 'fx-equip', 300);
        showToast(`Equipped ${res.item.name}.`, 'ok');
        callbacks.onCosmeticsChanged();
      } else {
        const msg =
          res.reason === 'persistence_failed'
            ? 'Save failed — could not equip.'
            : 'Cannot equip item.';
        showToast(msg, 'err');
      }
      gridEl.scrollTop = gridScroll;
      vaultSidebarEl.scrollTop = vaultScroll;
    }
  });
}

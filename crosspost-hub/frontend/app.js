(() => {
  const STORAGE_KEY = 'crosspost-hub-v1';

  const MARKETPLACES = [
    {
      id: 'ebay',
      name: 'eBay',
      short: 'eB',
      type: 'oauth',
      status: 'api',
      color: '#2563eb',
      capabilities: ['OAuth', 'API publish', 'Inventory sync', 'Delist'],
      note: 'Uses the official eBay Sell Inventory API. You need category, location, payment, return, and fulfillment policy IDs before publishing.'
    },
    {
      id: 'etsy',
      name: 'Etsy',
      short: 'Et',
      type: 'oauth',
      status: 'api',
      color: '#f1641e',
      capabilities: ['OAuth PKCE', 'Draft listing', 'Image upload', 'Activate'],
      note: 'Uses Etsy Open API v3. Physical listings need shop, taxonomy, shipping profile, and readiness state IDs.'
    },
    {
      id: 'shopify',
      name: 'Shopify',
      short: 'Sh',
      type: 'oauth-shop',
      status: 'api',
      color: '#008060',
      capabilities: ['OAuth', 'Product create', 'Media URLs', 'Inventory'],
      note: 'Creates products with Shopify Admin GraphQL. Enter the shop domain before connecting.'
    },
    {
      id: 'depop',
      name: 'Depop Partner',
      short: 'Dp',
      type: 'partner-api',
      status: 'gated',
      color: '#111827',
      capabilities: ['Private API', 'Create/update by SKU', 'Rate limited'],
      note: 'Depop Selling API is private. You need partner approval and an API key before live publishing.'
    },
    {
      id: 'poshmark',
      name: 'Poshmark',
      short: 'Po',
      type: 'manual',
      status: 'manual',
      color: '#8224e3',
      capabilities: ['CSV export', 'Bulk upload helper', 'No password storage'],
      note: 'Use CSV/bulk upload workflows. The app will not collect your Poshmark password or automate private endpoints.'
    },
    {
      id: 'mercari',
      name: 'Mercari',
      short: 'Me',
      type: 'manual',
      status: 'manual',
      color: '#e3342f',
      capabilities: ['CSV export', 'Manual publish checklist', 'Draft helper'],
      note: 'Mercari listing is supported through export/manual workflows in this build.'
    },
    {
      id: 'facebook',
      name: 'Facebook / Instagram Shops',
      short: 'Fb',
      type: 'catalog',
      status: 'gated',
      color: '#1877f2',
      capabilities: ['Catalog feed', 'Manual upload', 'Partner/gated API'],
      note: 'Use a catalog feed or approved Meta commerce integration. This build exports catalog-friendly product data.'
    }
  ];

  const DEFAULT_STATE = {
    settings: {
      demoMode: true,
      serverUrl: ''
    },
    connections: {},
    listings: [],
    activity: [
      { id: crypto.randomUUID(), at: new Date().toISOString(), title: 'Welcome', detail: 'Create a listing once, then publish through connected APIs or export CSV templates.' }
    ]
  };

  let state = loadState();

  const els = {
    views: document.querySelectorAll('.view'),
    navItems: document.querySelectorAll('.nav-item'),
    routeButtons: document.querySelectorAll('[data-route-button]'),
    pageTitle: document.getElementById('pageTitle'),
    statusGrid: document.getElementById('statusGrid'),
    metricsGrid: document.getElementById('metricsGrid'),
    activityList: document.getElementById('activityList'),
    marketplaceGrid: document.getElementById('marketplaceGrid'),
    listingForm: document.getElementById('listingForm'),
    platformSelectors: document.getElementById('platformSelectors'),
    inventoryBody: document.getElementById('inventoryBody'),
    serverUrl: document.getElementById('serverUrl'),
    serverUrlInline: document.getElementById('serverUrlInline'),
    demoMode: document.getElementById('demoMode'),
    dialog: document.getElementById('messageDialog'),
    dialogTitle: document.getElementById('dialogTitle'),
    dialogBody: document.getElementById('dialogBody'),
    dialogCode: document.getElementById('dialogCode'),
    importFile: document.getElementById('importFile')
  };

  document.addEventListener('DOMContentLoaded', init);

  function init() {
    bindRouting();
    bindActions();
    renderAll();
    restoreDraft();
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULT_STATE);
      const parsed = JSON.parse(raw);
      return {
        ...structuredClone(DEFAULT_STATE),
        ...parsed,
        settings: { ...DEFAULT_STATE.settings, ...(parsed.settings || {}) },
        connections: parsed.connections || {},
        listings: parsed.listings || [],
        activity: parsed.activity || DEFAULT_STATE.activity
      };
    } catch (error) {
      console.warn('Could not load state:', error);
      return structuredClone(DEFAULT_STATE);
    }
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function renderAll() {
    renderSettingsInputs();
    renderDashboard();
    renderMarketplaces();
    renderPlatformSelectors();
    renderInventory();
  }

  function bindRouting() {
    const setRoute = (route) => {
      els.views.forEach((view) => view.classList.toggle('active', view.id === `view-${route}`));
      els.navItems.forEach((item) => item.classList.toggle('active', item.dataset.route === route));
      els.pageTitle.textContent = routeToTitle(route);
      window.location.hash = route;
    };

    els.navItems.forEach((item) => item.addEventListener('click', () => setRoute(item.dataset.route)));
    els.routeButtons.forEach((button) => button.addEventListener('click', () => setRoute(button.dataset.routeButton)));

    const initial = window.location.hash.replace('#', '') || 'dashboard';
    setRoute(document.getElementById(`view-${initial}`) ? initial : 'dashboard');
  }

  function routeToTitle(route) {
    return {
      dashboard: 'Dashboard',
      marketplaces: 'Marketplaces',
      listing: 'Create listing',
      inventory: 'Inventory',
      settings: 'Settings'
    }[route] || 'Dashboard';
  }

  function bindActions() {
    document.getElementById('closeDialog').addEventListener('click', () => els.dialog.close());
    document.getElementById('saveSettingsBtn').addEventListener('click', saveSettingsFromInputs);
    document.getElementById('saveServerInline').addEventListener('click', () => {
      state.settings.serverUrl = cleanServerUrl(els.serverUrlInline.value);
      saveState();
      renderAll();
      notify('Backend URL saved', state.settings.serverUrl || 'Demo/local mode is still active.');
    });
    document.getElementById('resetBtn').addEventListener('click', resetLocalData);
    document.getElementById('downloadBackupBtn').addEventListener('click', () => downloadJson('crosspost-hub-backup.json', state));
    document.getElementById('exportAllBtn').addEventListener('click', () => downloadJson('crosspost-hub-backup.json', state));
    document.getElementById('exportInventoryBtn').addEventListener('click', exportInventoryCsv);
    document.getElementById('importDataBtn').addEventListener('click', () => els.importFile.click());
    els.importFile.addEventListener('change', importJsonBackup);
    document.getElementById('clearActivityBtn').addEventListener('click', () => {
      state.activity = [];
      saveState();
      renderDashboard();
    });

    els.listingForm.addEventListener('input', () => {
      localStorage.setItem('crosspost-hub-draft', JSON.stringify(formToListingData()));
    });
    els.listingForm.addEventListener('submit', handleSubmitListing);
    document.getElementById('saveDraftBtn').addEventListener('click', () => {
      localStorage.setItem('crosspost-hub-draft', JSON.stringify(formToListingData()));
      notify('Draft saved', 'Your draft is stored in this browser.');
    });
    document.getElementById('generateDescriptionBtn').addEventListener('click', generateDescription);
    document.getElementById('fillSampleBtn').addEventListener('click', fillSampleListing);
    document.getElementById('exportCsvBtn').addEventListener('click', () => {
      const data = formToListingData();
      exportTemplateCsv(data);
    });
    document.getElementById('photoInput').addEventListener('change', previewPhotos);
  }

  function renderSettingsInputs() {
    els.serverUrl.value = state.settings.serverUrl || '';
    els.serverUrlInline.value = state.settings.serverUrl || '';
    els.demoMode.checked = Boolean(state.settings.demoMode);
  }

  function renderDashboard() {
    const connected = Object.values(state.connections).filter((c) => c.connected).length;
    const apiReady = MARKETPLACES.filter((m) => ['api', 'gated'].includes(m.status)).length;
    const listingCount = state.listings.length;
    const publishedCount = state.listings.reduce((sum, listing) => {
      return sum + Object.values(listing.statuses || {}).filter((status) => ['published', 'demo-posted'].includes(status.status)).length;
    }, 0);

    els.statusGrid.innerHTML = [
      ['Connected', connected],
      ['Supported destinations', MARKETPLACES.length],
      ['Saved listings', listingCount],
      ['Published/demo posts', publishedCount]
    ].map(([label, value]) => `<div class="status-tile"><strong>${value}</strong><span class="muted">${label}</span></div>`).join('');

    els.metricsGrid.innerHTML = [
      { title: 'API automation', value: apiReady, copy: 'eBay, Etsy, Shopify, Depop partner, and catalog-style integrations are wired in the backend scaffold.' },
      { title: 'Manual-safe exports', value: 'CSV', copy: 'Poshmark, Mercari, Facebook catalog, and backup CSVs are generated without scraping.' },
      { title: 'Credential safety', value: 'OAuth', copy: 'The website never asks for marketplace passwords. Secrets live only on the backend.' }
    ].map((item) => `
      <article class="metric-card">
        <p class="eyebrow">${escapeHtml(item.title)}</p>
        <strong>${escapeHtml(String(item.value))}</strong>
        <p class="muted">${escapeHtml(item.copy)}</p>
      </article>
    `).join('');

    if (!state.activity.length) {
      els.activityList.innerHTML = '<p class="muted">No recent activity yet.</p>';
      return;
    }
    els.activityList.innerHTML = state.activity.slice(0, 8).map((item) => `
      <div class="activity-item">
        <div>
          <strong>${escapeHtml(item.title)}</strong>
          <p class="muted">${escapeHtml(item.detail)}</p>
        </div>
        <span class="pill neutral">${formatDate(item.at)}</span>
      </div>
    `).join('');
  }

  function renderMarketplaces() {
    els.marketplaceGrid.innerHTML = MARKETPLACES.map((market) => {
      const connection = state.connections[market.id];
      const connected = Boolean(connection?.connected);
      const statusClass = connected ? 'good' : market.status === 'manual' ? 'warn' : market.status === 'gated' ? 'warn' : 'neutral';
      const statusText = connected ? 'Connected' : market.status === 'manual' ? 'Export only' : market.status === 'gated' ? 'Approval needed' : 'Not connected';
      const caps = market.capabilities.map((cap) => `<span class="cap ${connected ? 'good' : ''}">${escapeHtml(cap)}</span>`).join('');
      return `
        <article class="market-card">
          <div class="market-card-head">
            <div style="display:flex; gap:12px; align-items:center;">
              <div class="market-logo" style="background:${market.color};">${market.short}</div>
              <div>
                <h4>${escapeHtml(market.name)}</h4>
                <span class="pill ${statusClass}">${statusText}</span>
              </div>
            </div>
          </div>
          <p class="muted">${escapeHtml(market.note)}</p>
          <div class="cap-list">${caps}</div>
          <div class="publish-actions">
            <button class="primary" data-connect="${market.id}">${connected ? 'Reconnect' : 'Connect / set up'}</button>
            <button class="ghost" data-help="${market.id}">Details</button>
          </div>
        </article>
      `;
    }).join('');

    document.querySelectorAll('[data-connect]').forEach((button) => button.addEventListener('click', () => connectMarketplace(button.dataset.connect)));
    document.querySelectorAll('[data-help]').forEach((button) => button.addEventListener('click', () => marketplaceHelp(button.dataset.help)));
  }

  function renderPlatformSelectors() {
    els.platformSelectors.innerHTML = MARKETPLACES.map((market) => {
      const disabled = false;
      const badgeClass = market.status === 'api' ? 'good' : market.status === 'manual' ? 'warn' : 'neutral';
      const badgeText = market.status === 'api' ? 'API' : market.status === 'manual' ? 'CSV' : 'Gated';
      return `
        <label class="platform-check">
          <input type="checkbox" name="platforms" value="${market.id}" ${disabled ? 'disabled' : ''} />
          <span style="flex:1;">${escapeHtml(market.name)}</span>
          <span class="pill ${badgeClass}">${badgeText}</span>
        </label>
      `;
    }).join('');
  }

  function renderInventory() {
    if (!state.listings.length) {
      els.inventoryBody.innerHTML = '<tr><td colspan="5"><p class="muted">No listings yet. Create your first listing from the Create listing tab.</p></td></tr>';
      return;
    }

    els.inventoryBody.innerHTML = state.listings.map((listing) => {
      const statuses = Object.entries(listing.statuses || {}).map(([id, status]) => {
        const market = MARKETPLACES.find((m) => m.id === id);
        const cls = status.status === 'published' || status.status === 'demo-posted' ? 'good' : status.status === 'error' ? 'bad' : status.status === 'manual-export' ? 'warn' : 'neutral';
        return `<span class="pill ${cls}" title="${escapeHtml(status.message || '')}">${escapeHtml(market?.name || id)}: ${statusLabel(status.status)}</span>`;
      }).join('');

      return `
        <tr>
          <td>
            <strong>${escapeHtml(listing.data.title || 'Untitled')}</strong>
            <p class="muted">${escapeHtml((listing.data.description || '').slice(0, 120))}${(listing.data.description || '').length > 120 ? '...' : ''}</p>
          </td>
          <td>${escapeHtml(listing.data.sku || '')}</td>
          <td>${escapeHtml(listing.data.currency || '')} ${escapeHtml(String(listing.data.price || ''))}</td>
          <td><div class="status-stack">${statuses}</div></td>
          <td>
            <div class="action-stack">
              <button class="ghost" data-export-listing="${listing.id}">CSV</button>
              <button class="secondary" data-sold="${listing.id}">Mark sold</button>
              <button class="danger" data-delete="${listing.id}">Delete</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    document.querySelectorAll('[data-export-listing]').forEach((button) => button.addEventListener('click', () => {
      const listing = state.listings.find((l) => l.id === button.dataset.exportListing);
      if (listing) exportTemplateCsv(listing.data, listing.selected);
    }));
    document.querySelectorAll('[data-sold]').forEach((button) => button.addEventListener('click', () => markSold(button.dataset.sold)));
    document.querySelectorAll('[data-delete]').forEach((button) => button.addEventListener('click', () => deleteListing(button.dataset.delete)));
  }

  function cleanServerUrl(value) {
    return (value || '').trim().replace(/\/$/, '');
  }

  function saveSettingsFromInputs(event) {
    event.preventDefault();
    state.settings.serverUrl = cleanServerUrl(els.serverUrl.value);
    state.settings.demoMode = Boolean(els.demoMode.checked);
    saveState();
    renderAll();
    notify('Settings saved', state.settings.demoMode ? 'Demo mode is active.' : 'Live mode is active. Make sure your backend is deployed and configured.');
  }

  function connectMarketplace(id) {
    const market = MARKETPLACES.find((m) => m.id === id);
    if (!market) return;

    if (state.settings.demoMode) {
      state.connections[id] = {
        connected: true,
        mode: 'demo',
        at: new Date().toISOString()
      };
      addActivity(`${market.name} connected`, 'Demo connection added locally.');
      saveState();
      renderAll();
      notify(`${market.name} connected`, 'Demo mode simulated this connection. Turn off demo mode and set a backend URL for real OAuth.');
      return;
    }

    if (market.type === 'manual' || market.type === 'catalog') {
      marketplaceHelp(id);
      return;
    }

    if (!state.settings.serverUrl) {
      notify('Backend URL required', 'Go to Settings and paste your deployed backend URL before starting OAuth sign-in.');
      return;
    }

    let url = `${state.settings.serverUrl}/api/auth/${id}/start`;
    if (market.id === 'shopify') {
      const shop = prompt('Enter your Shopify shop domain, like your-shop.myshopify.com');
      if (!shop) return;
      url += `?shop=${encodeURIComponent(shop.trim())}`;
    }

    window.location.href = url;
  }

  function marketplaceHelp(id) {
    const market = MARKETPLACES.find((m) => m.id === id);
    const guidance = {
      ebay: 'eBay live publishing needs OAuth plus seller business policies. In the listing form, add category ID, merchant location key, and payment:return:fulfillment policy IDs.',
      etsy: 'Etsy live publishing starts by creating a draft listing. Add shop ID, taxonomy ID, shipping profile ID, and readiness state ID. Upload image URLs or wire server-side image uploads.',
      shopify: 'Shopify live publishing needs a store domain and write_products scope. Products may still need channel publication settings in Shopify.',
      depop: 'Depop Selling API access is private. Add your approved Depop API key to the backend environment and use SKU-based create/update publishing.',
      poshmark: 'Use the generated CSV for Poshmark Bulk Upload. This app intentionally avoids password-based or private endpoint automation.',
      mercari: 'Use CSV export and the manual checklist. This build does not automate Mercari posting because a public listing API is not wired here.',
      facebook: 'Use the exported product feed for Meta catalog workflows or add an approved Commerce/Marketing API integration to the backend.'
    };
    notify(`${market.name} setup`, guidance[id] || market.note);
  }

  function formToListingData() {
    const formData = new FormData(els.listingForm);
    const data = {};
    for (const [key, value] of formData.entries()) {
      if (key === 'platforms') continue;
      data[key] = typeof value === 'string' ? value.trim() : value;
    }
    data.imageUrls = (data.imageUrls || '').split('\n').map((line) => line.trim()).filter(Boolean);
    data.tags = (data.tags || '').split(',').map((tag) => tag.trim()).filter(Boolean);
    data.quantity = Number(data.quantity || 1);
    data.price = Number(data.price || 0);
    return data;
  }

  function selectedPlatforms() {
    return Array.from(els.listingForm.querySelectorAll('input[name="platforms"]:checked')).map((input) => input.value);
  }

  async function handleSubmitListing(event) {
    event.preventDefault();
    const data = formToListingData();
    const selected = selectedPlatforms();
    if (!selected.length) {
      notify('Choose at least one destination', 'Select the marketplaces you want to publish or export to.');
      return;
    }

    const listing = {
      id: crypto.randomUUID(),
      createdAt: new Date().toISOString(),
      data,
      selected,
      statuses: {}
    };

    for (const id of selected) {
      const market = MARKETPLACES.find((m) => m.id === id);
      if (!market) continue;
      if (market.status === 'manual' || market.type === 'catalog') {
        listing.statuses[id] = { status: 'manual-export', message: 'Export CSV/feed and upload manually.' };
      } else if (state.settings.demoMode) {
        listing.statuses[id] = { status: 'demo-posted', message: `Demo posted to ${market.name}.`, externalId: `DEMO-${Date.now()}` };
      } else {
        listing.statuses[id] = { status: 'queued', message: 'Waiting for backend response.' };
      }
    }

    state.listings.unshift(listing);
    addActivity('Listing created', `${data.title || 'Untitled'} was saved with ${selected.length} destination(s).`, false);
    saveState();
    renderAll();

    if (!state.settings.demoMode && state.settings.serverUrl) {
      await publishToBackend(listing);
    } else {
      notify('Listing queued', state.settings.demoMode ? 'Demo mode posted the selected API destinations locally. Manual destinations are ready for CSV export.' : 'Backend URL is missing, so the listing was queued locally.');
    }
  }

  async function publishToBackend(listing) {
    const livePlatforms = listing.selected.filter((id) => {
      const market = MARKETPLACES.find((m) => m.id === id);
      return market && market.status !== 'manual' && market.type !== 'catalog';
    });

    if (!livePlatforms.length) {
      notify('Manual export ready', 'All selected destinations are manual or catalog-export destinations.');
      return;
    }

    try {
      const response = await fetch(`${state.settings.serverUrl}/api/listings/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ listing: listing.data, platforms: livePlatforms })
      });
      const result = await response.json();
      const index = state.listings.findIndex((item) => item.id === listing.id);
      if (index >= 0) {
        for (const [platformId, status] of Object.entries(result.statuses || {})) {
          state.listings[index].statuses[platformId] = status;
        }
      }
      addActivity('Backend publish complete', `${livePlatforms.length} platform request(s) processed.`, false);
      saveState();
      renderAll();
      notify('Backend publish complete', 'Review the Inventory tab for each platform status.', JSON.stringify(result, null, 2));
    } catch (error) {
      const index = state.listings.findIndex((item) => item.id === listing.id);
      if (index >= 0) {
        livePlatforms.forEach((id) => {
          state.listings[index].statuses[id] = { status: 'error', message: error.message };
        });
      }
      addActivity('Backend publish failed', error.message, false);
      saveState();
      renderAll();
      notify('Backend publish failed', 'The listing stayed saved locally. Check your backend URL, CORS settings, and marketplace credentials.', error.stack || error.message);
    }
  }

  function generateDescription() {
    const data = formToListingData();
    const tags = data.tags?.length ? `\n\nKeywords: ${data.tags.join(', ')}` : '';
    const details = [
      data.brand ? `Brand: ${data.brand}` : null,
      data.size ? `Size: ${data.size}` : null,
      data.color ? `Color: ${data.color}` : null,
      data.condition ? `Condition: ${data.condition}` : null,
      data.weight ? `Approx. weight: ${data.weight}` : null
    ].filter(Boolean).join('\n');

    const text = `${data.title || 'Item for sale'}\n\n${details}\n\nCarefully inspected and ready to ship. Please review all photos and message with any questions before buying. Ships quickly with secure packaging.${data.shipping ? `\n\nShipping: ${data.shipping}` : ''}${tags}`;
    els.listingForm.description.value = text.replace(/\n{3,}/g, '\n\n');
    localStorage.setItem('crosspost-hub-draft', JSON.stringify(formToListingData()));
  }

  function fillSampleListing() {
    const sample = {
      title: "Vintage Levi's 501 Straight Leg Jeans W32 L30",
      sku: `SKU-${Math.floor(Math.random() * 9000 + 1000)}`,
      brand: "Levi's",
      category: 'Clothing / Jeans',
      condition: 'Used - Excellent',
      quantity: 1,
      price: 54.99,
      currency: 'USD',
      size: 'W32 L30',
      color: 'Medium blue',
      weight: '1 lb 6 oz',
      shipping: 'Buyer pays calculated shipping. Ships within 1 business day.',
      description: "Classic Levi's 501 jeans in excellent pre-owned condition. Straight leg fit with button fly. No major flaws noticed. See photos for exact measurements and wash.\n\nMeasurements: Waist 32 in, inseam 30 in, rise 11 in.\n\nShips quickly with secure packaging.",
      tags: 'levis, vintage denim, 501, straight leg, streetwear',
      imageUrls: '',
      ebayCategoryId: '11483',
      ebayMerchantLocationKey: 'MAIN',
      ebayPolicyIds: '',
      etsyShopId: '',
      etsyTaxonomyId: '',
      etsyShippingProfileId: '',
      etsyReadinessStateId: '',
      shopifyShop: '',
      depopTaxonomy: 'menswear:jeans'
    };
    fillForm(sample);
    localStorage.setItem('crosspost-hub-draft', JSON.stringify(formToListingData()));
  }

  function fillForm(data) {
    for (const [key, value] of Object.entries(data)) {
      const field = els.listingForm.elements[key];
      if (!field) continue;
      if (Array.isArray(value)) {
        field.value = key === 'imageUrls' ? value.join('\n') : value.join(', ');
      } else {
        field.value = value;
      }
    }
  }

  function restoreDraft() {
    try {
      const raw = localStorage.getItem('crosspost-hub-draft');
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data && typeof data === 'object') fillForm(data);
    } catch (error) {
      console.warn('Could not restore draft:', error);
    }
  }

  function previewPhotos(event) {
    const files = Array.from(event.target.files || []).slice(0, 12);
    const preview = document.getElementById('photoPreview');
    preview.innerHTML = '';
    files.forEach((file) => {
      const img = document.createElement('img');
      img.alt = file.name;
      img.src = URL.createObjectURL(file);
      img.onload = () => URL.revokeObjectURL(img.src);
      preview.appendChild(img);
    });
  }

  function markSold(id) {
    const listing = state.listings.find((item) => item.id === id);
    if (!listing) return;
    Object.keys(listing.statuses || {}).forEach((platformId) => {
      listing.statuses[platformId] = {
        ...listing.statuses[platformId],
        status: 'sold',
        message: 'Marked sold locally. Configure backend delist/order webhooks for live auto-delist.'
      };
    });
    addActivity('Listing marked sold', `${listing.data.title || 'Untitled'} was marked sold locally.`);
    saveState();
    renderAll();
  }

  function deleteListing(id) {
    const listing = state.listings.find((item) => item.id === id);
    if (!listing) return;
    if (!confirm(`Delete ${listing.data.title || 'this listing'} from local inventory? This does not delist it from marketplaces.`)) return;
    state.listings = state.listings.filter((item) => item.id !== id);
    addActivity('Listing deleted', `${listing.data.title || 'Untitled'} was deleted locally.`);
    saveState();
    renderAll();
  }

  function resetLocalData() {
    if (!confirm('Reset all local CrossPost Hub data in this browser?')) return;
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem('crosspost-hub-draft');
    state = structuredClone(DEFAULT_STATE);
    saveState();
    renderAll();
    notify('Local data reset', 'All browser-stored demo data has been cleared.');
  }

  function importJsonBackup(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const imported = JSON.parse(reader.result);
        state = {
          ...structuredClone(DEFAULT_STATE),
          ...imported,
          settings: { ...DEFAULT_STATE.settings, ...(imported.settings || {}) }
        };
        saveState();
        renderAll();
        notify('Backup imported', 'Your backup was imported into this browser.');
      } catch (error) {
        notify('Import failed', 'The selected file was not a valid CrossPost Hub JSON backup.', error.message);
      }
    };
    reader.readAsText(file);
    event.target.value = '';
  }

  function exportInventoryCsv() {
    const rows = [['id', 'created_at', 'title', 'sku', 'price', 'currency', 'platforms', 'statuses']];
    for (const listing of state.listings) {
      rows.push([
        listing.id,
        listing.createdAt,
        listing.data.title,
        listing.data.sku,
        listing.data.price,
        listing.data.currency,
        listing.selected.join('|'),
        Object.entries(listing.statuses || {}).map(([id, status]) => `${id}:${status.status}`).join('|')
      ]);
    }
    downloadText('crosspost-inventory.csv', toCsv(rows), 'text/csv');
  }

  function exportTemplateCsv(data, platforms = selectedPlatforms()) {
    const selected = platforms.length ? platforms : MARKETPLACES.map((m) => m.id);
    const rows = [['platform', 'title', 'description', 'sku', 'brand', 'category', 'condition', 'quantity', 'price', 'currency', 'size', 'color', 'shipping', 'tags', 'image_urls', 'extra_notes']];
    selected.forEach((platformId) => {
      const market = MARKETPLACES.find((m) => m.id === platformId);
      const notes = platformExportNote(platformId, data);
      rows.push([
        market?.name || platformId,
        data.title || '',
        data.description || '',
        data.sku || '',
        data.brand || '',
        data.category || '',
        data.condition || '',
        data.quantity || 1,
        data.price || '',
        data.currency || '',
        data.size || '',
        data.color || '',
        data.shipping || '',
        Array.isArray(data.tags) ? data.tags.join(', ') : data.tags || '',
        Array.isArray(data.imageUrls) ? data.imageUrls.join(' ') : data.imageUrls || '',
        notes
      ]);
    });
    const sku = data.sku || 'listing';
    downloadText(`${safeFilename(sku)}-crosspost-template.csv`, toCsv(rows), 'text/csv');
    notify('CSV template exported', 'Use this CSV as a starting point for manual/bulk upload destinations.');
  }

  function platformExportNote(platformId, data) {
    const notes = {
      ebay: `eBay category=${data.ebayCategoryId || ''}; location=${data.ebayMerchantLocationKey || ''}; policies=${data.ebayPolicyIds || ''}`,
      etsy: `Etsy shop=${data.etsyShopId || ''}; taxonomy=${data.etsyTaxonomyId || ''}; shipping_profile=${data.etsyShippingProfileId || ''}; readiness=${data.etsyReadinessStateId || ''}`,
      shopify: `Shopify shop=${data.shopifyShop || ''}`,
      depop: `Depop taxonomy=${data.depopTaxonomy || ''}`,
      poshmark: 'Map fields to the official Poshmark Bulk Upload spreadsheet before upload.',
      mercari: 'Paste details into Mercari create-listing flow and verify category, shipping, and prohibited items.',
      facebook: 'Use for catalog feed mapping. Verify required Meta catalog fields before upload.'
    };
    return notes[platformId] || '';
  }

  function addActivity(title, detail, persist = true) {
    state.activity.unshift({ id: crypto.randomUUID(), at: new Date().toISOString(), title, detail });
    state.activity = state.activity.slice(0, 50);
    if (persist) saveState();
  }

  function notify(title, body, code) {
    els.dialogTitle.textContent = title;
    els.dialogBody.textContent = body;
    if (code) {
      els.dialogCode.hidden = false;
      els.dialogCode.textContent = code;
    } else {
      els.dialogCode.hidden = true;
      els.dialogCode.textContent = '';
    }
    els.dialog.showModal();
  }

  function statusLabel(status) {
    return {
      published: 'Published',
      'demo-posted': 'Demo posted',
      queued: 'Queued',
      error: 'Error',
      'manual-export': 'Export',
      sold: 'Sold',
      needs_connect: 'Needs sign-in'
    }[status] || status;
  }

  function formatDate(value) {
    try {
      return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
    } catch {
      return '';
    }
  }

  function toCsv(rows) {
    return rows.map((row) => row.map(csvEscape).join(',')).join('\n');
  }

  function csvEscape(value) {
    const string = value == null ? '' : String(value);
    if (/[",\n]/.test(string)) return `"${string.replace(/"/g, '""')}"`;
    return string;
  }

  function downloadJson(filename, data) {
    downloadText(filename, JSON.stringify(data, null, 2), 'application/json');
  }

  function downloadText(filename, text, type) {
    const blob = new Blob([text], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function safeFilename(value) {
    return String(value || 'listing').replace(/[^a-z0-9_-]+/gi, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').toLowerCase();
  }

  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
})();

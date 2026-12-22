// ---------- helpers ----------
function fmtRs(n){
  return new Intl.NumberFormat(currentLanguage === 'ne' ? 'ne-NP' : 'en-NP', {
    style: 'currency',
    currency: 'NPR',
    maximumFractionDigits: 2,
  }).format(Number(n) || 0);
}
function deltaLabel(pct, period){
  if(pct === null || pct === undefined) return `No comparison ${period}`;
  return `${pct >= 0 ? '▲' : '▼'} ${Math.abs(pct)}% ${period}`;
}
function initials(name){
  return name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
}
function escapeHtml(str){
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function apiFetch(url, options = {}){
  const headers = new Headers(options.headers || {});
  headers.set('X-CSRF-Token', document.querySelector('meta[name="csrf-token"]').content);
  return fetch(url, {...options, headers});
}

let DASHBOARD_DATA = null;
let ACTIVE_VIEW = 'dashboard';

// ---------- dashboard rendering ----------
async function loadDashboard(){
  try{
    const res = await apiFetch('/api/dashboard');
    if(res.status === 401){
      window.location.href = '/login';
      return;
    }
    if(!res.ok) throw new Error('Failed to load dashboard');
    const data = await res.json();
    DASHBOARD_DATA = data;
    renderHeader(data);
    renderView(ACTIVE_VIEW);
  }catch(err){
    console.error(err);
    document.getElementById('dashboardGrid').innerHTML =
      '<div class="loading-msg">Could not load dashboard data. Is the backend running?</div>';
  }
}

// ---------- view switching ----------
function setActiveNav(view){
  document.querySelectorAll('[data-nav]').forEach(el=>{
    el.classList.toggle('active', el.dataset.nav === view);
  });
}

function renderView(view){
  if(!DASHBOARD_DATA) return;
  ACTIVE_VIEW = view;
  setActiveNav(view === 'advisor' ? ACTIVE_VIEW : view);
  if(view === 'dashboard') renderDashboard(DASHBOARD_DATA);
  else if(view === 'inventory') renderInventoryView(DASHBOARD_DATA);
  else if(view === 'finance') renderFinanceView(DASHBOARD_DATA);
  else if(view === 'profile') renderProfileView(DASHBOARD_DATA);
  translateApp();
}

document.querySelectorAll('[data-nav]').forEach(el => {
  el.addEventListener('click', () => {
    const target = el.dataset.nav;
    if(target === 'advisor'){
      openModal('askModal');
      return;
    }
    renderView(target);
    document.getElementById('dashboardScroll').scrollTop = 0;
  });
});

function renderHeader(data){
  const greet = document.getElementById('greetName');
  greet.textContent = '';
  greet.append(document.createTextNode(data.owner_name + ' '));
  const business = document.createElement('span');
  business.textContent = '· ' + data.business_name;
  greet.appendChild(business);
  document.getElementById('avatarInitials').textContent = initials(data.owner_name);
}

function renderDashboard(data){
  const s = data.stats;
  const h = data.health;

  const html = `
    <div class="health-hero span-full">
      <div class="health-top">
        <div>
          <div class="health-eyebrow">Business overview</div>
          <div class="health-status">${escapeHtml(data.business_name)}</div>
          <div class="health-sub">Summary based on records entered in your shop. No peer comparison or credit score is calculated.</div>
        </div>
      </div>
      <div class="health-chips">
        <div class="health-chip"><div class="lbl" data-i18n="Cash Flow">Cash Flow</div><div class="val">${escapeHtml(h.cash_flow_status)}</div></div>
        <div class="health-chip"><div class="lbl" data-i18n="Recorded sales">Recorded sales</div><div class="val">${data.transactions.filter(t => t.name.startsWith('Sale')).length}</div></div>
        <div class="health-chip"><div class="lbl" data-i18n="Products">Products</div><div class="val">${data.inventory.total_products}</div></div>
      </div>
    </div>

    <div class="span-full stats-grid">
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#EFF5FF;">${iconSales()}</div></div>
        <div class="stat-label" data-i18n="Cash Received Today">Cash Received Today</div>
        <div class="stat-value">${fmtRs(s.today_cash_in)}</div>
        <span class="stat-delta ${s.today_vs_yesterday_pct === null || s.today_vs_yesterday_pct >= 0 ? 'up' : 'down'}">${deltaLabel(s.today_vs_yesterday_pct, 'vs yesterday')}</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#E7F9F1;">${iconRevenue()}</div></div>
        <div class="stat-label" data-i18n="Cash Received This Month">Cash Received This Month</div>
        <div class="stat-value">${fmtRs(s.monthly_cash_in)}</div>
        <span class="stat-delta ${s.month_over_month_cash_in_pct === null || s.month_over_month_cash_in_pct >= 0 ? 'up' : 'down'}">${deltaLabel(s.month_over_month_cash_in_pct, 'vs last month')}</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#FFF4E5;">${iconCash()}</div></div>
        <div class="stat-label" data-i18n="Available Cash">Available Cash</div>
        <div class="stat-value">${fmtRs(s.available_cash)}</div>
        <span class="stat-delta">Based on recorded entries</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#EFF5FF;">${iconProfit()}</div></div>
        <div class="stat-label" data-i18n="Net Cash Flow (MTD)">Net Cash Flow (MTD)</div>
        <div class="stat-value">${fmtRs(s.net_cash_flow_mtd)}</div>
        <span class="stat-delta ${s.net_cash_flow_change_pct === null || s.net_cash_flow_change_pct >= 0 ? 'up' : 'down'}">${deltaLabel(s.net_cash_flow_change_pct, 'vs last month')}</span>
      </div>
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title" data-i18n="Cash Flow Forecast">📈 Cash Flow Forecast</div><div class="section-link" data-i18n="30 days">30 days</div></div>
      <div class="card">
        <div class="chart-note" data-i18n="A forecast is not available yet. This dashboard reports recorded transactions and does not invent predicted cash flow.">A forecast is not available yet. This dashboard reports recorded transactions and does not invent predicted cash flow.</div>
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title" data-i18n="Inventory Status">📦 Inventory Status</div><div class="section-link" data-view="inventory" data-i18n="Manage">Manage</div></div>
      <div class="card">
        <div class="inv-row">
          <div class="inv-metric"><div class="n">${data.inventory.total_products}</div><div class="l" data-i18n="Total products">Total products</div></div>
          <div class="inv-metric" style="background:#FDEBEC;"><div class="n" style="color:#E5484D;">${data.inventory.low_stock}</div><div class="l" style="color:#E5484D;">Low stock</div></div>
          <div class="inv-metric" style="background:#E7F9F1;"><div class="n" style="color:#0B8F63;">${data.inventory.fast_selling}</div><div class="l" style="color:#0B8F63;">Fast-selling</div></div>
        </div>
        <div class="tag-row">
          ${data.inventory.fast_moving_items.map(i=>`<div class="tag fast">${escapeHtml(i)}</div>`).join('')}
          ${data.inventory.watch_items.map(i=>`<div class="tag">${escapeHtml(i)}</div>`).join('')}
        </div>
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title" data-i18n="Customer Credit (Udhaar)">🤝 Customer Credit (Udhaar)</div><div class="section-link" data-view="finance" data-i18n="View all">View all</div></div>
      <div class="card">
        <div class="big-stat">
          <div><div class="n">${fmtRs(data.udhaar.total_receivables)}</div><div class="l" data-i18n="Total receivables">Total receivables</div></div>
          <div class="overdue-badge">${data.udhaar.overdue_count} overdue</div>
        </div>
        ${data.udhaar.customers.map(c => `
          <div class="cust-row">
            <div class="cust-avatar">${escapeHtml(initials(c.name))}</div>
            <div class="cust-info"><div class="cust-name">${escapeHtml(c.name)}</div><div class="cust-days">${c.days_overdue} days overdue</div></div>
            <div class="cust-amt">${fmtRs(c.amount)}</div>
          </div>`).join('')}
        <button class="btn-ghost" id="remindersBtn" data-i18n="Send Payment Reminders">Send Payment Reminders</button>
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title" data-i18n="Bills & Expenses">🧾 Bills & Expenses</div><div class="section-link" data-view="finance" data-i18n="View all">View all</div></div>
      <div class="card">
        ${data.bills.map(b => `
          <div class="bill-row">
            <div class="bill-icon" style="background:#FFF4E5;">${iconBill()}</div>
            <div style="flex:1;"><div class="bill-name">${escapeHtml(b.name)}</div><div class="bill-due">${escapeHtml(b.type)} · due in ${b.due_in_days} days</div></div>
            <div class="bill-amt">${fmtRs(b.amount)}</div>
          </div>`).join('')}
      </div>
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title" data-i18n="AI Insights">✨ AI Insights</div><div class="section-link" data-i18n="See all">See all</div></div>
    </div>
    <div class="span-full hscroll">
      ${data.insights.map(i => `
        <div class="insight-card" style="border-left-color:${tagColor(i.tag).line};">
          <span class="insight-tag" style="background:${tagColor(i.tag).bg}; color:${tagColor(i.tag).fg};">${escapeHtml(i.tag)}</span>
          <div class="insight-text">${escapeHtml(i.text)}</div>
          <div class="insight-cta">${escapeHtml(i.cta)} →</div>
        </div>`).join('')}
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title" data-i18n="Recent Transactions">🕘 Recent Transactions</div><div class="section-link" data-view="finance" data-i18n="View all">View all</div></div>
      <div class="card">
        ${data.transactions.map(t => `
          <div class="tx-row">
            <div class="tx-icon" style="background:${t.direction==='in'?'#E7F9F1':'#FDEBEC'};">${t.direction==='in'?iconIn():iconOut()}</div>
            <div style="flex:1;"><div class="tx-name">${escapeHtml(t.name)}</div><div class="tx-time">${escapeHtml(t.time)}</div></div>
            <div class="tx-amt" style="color:${t.direction==='in'?'#0B8F63':'#E5484D'};">${t.direction==='in'?'+':'−'}${fmtRs(t.amount)}</div>
          </div>`).join('')}
      </div>
    </div>
  `;

  document.getElementById('dashboardGrid').innerHTML = html;

  const remindersBtn = document.getElementById('remindersBtn');
  if(remindersBtn) remindersBtn.addEventListener('click', () => renderView('finance'));
  document.querySelectorAll('.opp-btn').forEach(b => b.addEventListener('click', toast));
  document.querySelectorAll('.section-link').forEach(b => {
    if(b.dataset.view){
      b.addEventListener('click', () => renderView(b.dataset.view));
    } else {
      b.addEventListener('click', toast);
    }
  });
}

// ==================================================================
// INVENTORY VIEW
// ==================================================================
function renderInventoryView(data){
  const products = data.products || [];

  const html = `
    <div class="span-full">
      <div class="view-head">
        <div>
          <div class="view-title">📦 Inventory</div>
          <div class="view-sub">${products.length} products · ${products.filter(p=>p.stock_qty<=p.reorder_level).length} need reordering</div>
        </div>
        <button class="btn-primary" id="addProductBtn">+ Add product</button>
      </div>
    </div>

    <div class="span-full card">
      <div class="section-head">
        <div class="section-title">🤝 Customers</div>
        <button class="btn-primary" id="customer-add-open" type="button">+ Add customer</button>
      </div>
      <div class="form-grid" id="inventory-customer-form" style="display:none;">
        <div class="field"><label>Name</label><input id="inventory-customer-name"></div>
        <div class="field"><label>Phone</label><input id="inventory-customer-phone" inputmode="tel"></div>
        <button class="btn-primary" id="inventory-customer-save" type="button">Save customer</button>
      </div>
      <div id="inventory-customer-list" class="empty-row">Loading customers…</div>
    </div>

    <div class="span-full card" id="addProductForm" style="display:none;">
      <div class="form-grid">
        <div class="field"><label>Name</label><input id="pf-name" placeholder="e.g. Cooking Oil 5L"></div>
        <div class="field"><label>Category</label><input id="pf-category" placeholder="e.g. Grocery"></div>
        <div class="field"><label>Stock qty</label><input id="pf-qty" type="number" min="0" placeholder="0"></div>
        <div class="field"><label>Reorder level</label><input id="pf-reorder" type="number" min="0" placeholder="0"></div>
        <div class="field"><label>Price (Rs)</label><input id="pf-price" type="number" min="0" placeholder="0"></div>
      </div>
      <div class="form-actions">
        <button class="btn-primary" id="pf-save">Save product</button>
        <button class="btn-ghost-inline" id="pf-cancel">Cancel</button>
      </div>
      <div class="form-error" id="pf-error" style="display:none;"></div>
    </div>

    <div class="span-full">
      <input class="search-input" id="productSearch" placeholder="🔍 Search products...">
    </div>

    <div class="span-full card no-pad">
      <div class="table-wrap">
        <table class="data-table" id="productsTable">
          <thead><tr><th>Product</th><th>Category</th><th>Stock</th><th>Reorder at</th><th>Price</th><th>Status</th><th></th></tr></thead>
          <tbody id="productsTableBody"></tbody>
        </table>
      </div>
    </div>
  `;
  document.getElementById('dashboardGrid').innerHTML = html;

  function renderRows(filterText){
    const tbody = document.getElementById('productsTableBody');
    const filtered = products.filter(p =>
      !filterText || p.name.toLowerCase().includes(filterText.toLowerCase()) || p.category.toLowerCase().includes(filterText.toLowerCase())
    );
    if(filtered.length === 0){
      tbody.innerHTML = '<tr><td colspan="7" class="empty-row">No products match.</td></tr>';
      return;
    }
    tbody.innerHTML = filtered.map(p => {
      const low = p.stock_qty <= p.reorder_level;
      const statusHtml = low
        ? '<span class="status-badge low">Low stock</span>'
        : (p.trending ? '<span class="status-badge fast">Fast-selling</span>' : '<span class="status-badge ok">OK</span>');
      return `<tr>
        <td class="cell-strong">${escapeHtml(p.name)}</td>
        <td>${escapeHtml(p.category)}</td>
        <td>${p.stock_qty}</td>
        <td>${p.reorder_level}</td>
        <td>${fmtRs(p.price)}</td>
        <td>${statusHtml}</td>
        <td><button class="row-delete" data-id="${p.id}" title="Delete">🗑</button></td>
      </tr>`;
    }).join('');

    tbody.querySelectorAll('.row-delete').forEach(btn => {
      btn.addEventListener('click', async () => {
        if(!confirm('Delete this product?')) return;
        try{
          const res = await apiFetch('/api/products/' + btn.dataset.id, { method: 'DELETE' });
          if(!res.ok) throw new Error('failed');
          await loadDashboard();
          renderView('inventory');
        }catch(err){
          alert('Could not delete product.');
        }
      });
    });
  }
  renderRows('');

  document.getElementById('productSearch').addEventListener('input', (e) => renderRows(e.target.value));

  const addBtn = document.getElementById('addProductBtn');
  const form = document.getElementById('addProductForm');
  addBtn.addEventListener('click', () => { form.style.display = form.style.display === 'none' ? 'block' : 'none'; });
  document.getElementById('pf-cancel').addEventListener('click', () => { form.style.display = 'none'; });

  document.getElementById('pf-save').addEventListener('click', async () => {
    const errEl = document.getElementById('pf-error');
    errEl.style.display = 'none';
    const payload = {
      name: document.getElementById('pf-name').value.trim(),
      category: document.getElementById('pf-category').value.trim() || 'General',
      stock_qty: document.getElementById('pf-qty').value,
      reorder_level: document.getElementById('pf-reorder').value,
      price: document.getElementById('pf-price').value,
    };
    if(!payload.name){
      errEl.textContent = 'Product name is required.';
      errEl.style.display = 'block';
      return;
    }
    try{
      const res = await apiFetch('/api/products', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const result = await res.json();
      if(!res.ok) throw new Error(result.error || 'Failed to add product.');
      await loadDashboard();
      renderView('inventory');
    }catch(err){
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
  document.getElementById('customer-add-open').addEventListener('click', () => {
    const form = document.getElementById('inventory-customer-form');
    form.style.display = form.style.display === 'none' ? 'grid' : 'none';
  });
  document.getElementById('inventory-customer-save').addEventListener('click', async () => {
    const name = document.getElementById('inventory-customer-name').value.trim();
    if(!name) return;
    const response = await apiFetch('/api/customers', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({name, phone: document.getElementById('inventory-customer-phone').value.trim()}),
    });
    if(!response.ok){
      document.getElementById('inventory-customer-list').textContent =
        (await response.json()).error || 'Could not save customer.';
      return;
    }
    await loadDashboard();
    renderView('inventory');
  });
  apiFetch('/api/customers').then(response => {
    if(!response.ok) throw new Error('Could not load customers.');
    return response.json();
  }).then(result => {
    document.getElementById('inventory-customer-list').innerHTML = result.customers.length
      ? result.customers.map(c => `<div class="cust-row"><span class="cust-name">${escapeHtml(c.name)}</span><span>${escapeHtml(c.phone || '')}</span></div>`).join('')
      : 'No customers added yet.';
  }).catch(() => {
    document.getElementById('inventory-customer-list').textContent = 'Could not load customers.';
  });
}

// ==================================================================
// FINANCE VIEW
// ==================================================================
function bindBusinessOperations(data, productOptions){
  function addLine(container, canRemove){
    const row = document.createElement('div');
    row.className = 'form-grid order-line';
    row.innerHTML = `
      <div class="field"><label>Product</label><select class="order-product">${productOptions}</select></div>
      <div class="field"><label>Qty</label><input class="order-quantity" type="number" min="1" value="1"></div>
      <div class="field"><label>Unit price / cost (NPR)</label><input class="order-price" type="number" min="0" step="0.01"></div>
      ${canRemove ? '<button class="row-delete order-remove" type="button" title="Remove line">×</button>' : ''}
    `;
    const productSelect = row.querySelector('.order-product');
    const priceInput = row.querySelector('.order-price');
    const setDefaultPrice = () => {
      const option = productSelect.selectedOptions[0];
      priceInput.value = option ? option.dataset.price : '';
    };
    productSelect.addEventListener('change', setDefaultPrice);
    setDefaultPrice();
    const remove = row.querySelector('.order-remove');
    if(remove) remove.addEventListener('click', () => row.remove());
    container.appendChild(row);
  }

  const saleLines = document.getElementById('sale-order-lines');
  const purchaseLines = document.getElementById('purchase-order-lines');
  addLine(saleLines, false);
  addLine(purchaseLines, false);
  document.getElementById('sale-add-line').addEventListener('click', () => addLine(saleLines, true));
  document.getElementById('purchase-add-line').addEventListener('click', () => addLine(purchaseLines, true));

  async function saveOrder(kind){
    const sale = kind === 'sale';
    const error = document.getElementById(`${kind}-error`);
    error.style.display = 'none';
    const items = [...document.querySelectorAll(`#${kind}-order-lines .order-line`)].map(row => ({
      product_id: row.querySelector('.order-product').value,
      quantity: row.querySelector('.order-quantity').value,
      [sale ? 'unit_price' : 'unit_cost']: row.querySelector('.order-price').value,
    }));
    const payload = sale ? {
      customer_name: document.getElementById('sale-customer').value.trim(),
      status: document.getElementById('sale-status').value,
      items,
    } : {
      supplier_name: document.getElementById('purchase-supplier').value,
      status: document.getElementById('purchase-status').value,
      items,
    };
    try{
      const response = await apiFetch(`/api/${sale ? 'sales' : 'purchases'}`, {
        method: 'POST',
        headers: {'Content-Type':'application/json'},
        body: JSON.stringify(payload),
      });
      const result = await response.json();
      if(!response.ok) throw new Error(result.error || 'Could not save order.');
      if(sale){
        const resultEl = document.getElementById('sale-result');
        resultEl.innerHTML = `Sale saved. <a href="/api/sales/${result.sale.id}/invoice.pdf" target="_blank" rel="noopener">Download invoice PDF</a>`;
        resultEl.style.display = 'block';
      }
      await loadDashboard();
      renderView('finance');
    }catch(err){
      error.textContent = err.message;
      error.style.display = 'block';
    }
  }
  document.getElementById('sale-save').addEventListener('click', () => saveOrder('sale'));
  document.getElementById('purchase-save').addEventListener('click', () => saveOrder('purchase'));

  async function loadLists(){
    const [supplierResponse, customerResponse, salesResponse, purchaseResponse] = await Promise.all([
      apiFetch('/api/suppliers'), apiFetch('/api/customers'),
      apiFetch('/api/sales'), apiFetch('/api/purchases'),
    ]);
    for(const response of [supplierResponse, customerResponse, salesResponse, purchaseResponse]){
      if(!response.ok) throw new Error('Could not load business records.');
    }
    const [supplierData, customerData, salesData, purchaseData] = await Promise.all([
      supplierResponse.json(), customerResponse.json(), salesResponse.json(), purchaseResponse.json(),
    ]);
    const supplierSelect = document.getElementById('purchase-supplier');
    supplierSelect.innerHTML = supplierData.suppliers.map(s =>
      `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)}</option>`
    ).join('');
    if(!supplierData.suppliers.length) supplierSelect.innerHTML = '<option value="">Add a supplier first</option>';
    document.getElementById('supplier-list').innerHTML = supplierData.suppliers.length
      ? supplierData.suppliers.map(s => `<div class="cust-row"><span class="cust-name">${escapeHtml(s.name)}</span><span>${escapeHtml(s.phone || '')}</span><span>${fmtRs(s.balance_paisa / 100)} payable</span></div>`).join('')
      : 'No suppliers added yet.';
    document.getElementById('customer-list').innerHTML = customerData.customers.length
      ? customerData.customers.map(c => `<div class="cust-row"><span class="cust-name">${escapeHtml(c.name)}</span><span>${escapeHtml(c.phone || '')}</span></div>`).join('')
      : 'No customers added yet.';
    document.getElementById('sales-list').innerHTML = salesData.sales.length
      ? salesData.sales.map(s => `<div class="tx-row"><span>${escapeHtml(s.customer_name)} · ${escapeHtml(s.status)}</span><strong>${fmtRs(s.total_paisa / 100)}</strong><a href="/api/sales/${s.id}/invoice.pdf" target="_blank" rel="noopener">Invoice PDF</a></div>`).join('')
      : 'No sales recorded.';
    document.getElementById('purchases-list').innerHTML = purchaseData.purchases.length
      ? purchaseData.purchases.map(p => `<div class="tx-row"><span>${escapeHtml(p.supplier_name)} · ${escapeHtml(p.status)}</span><strong>${fmtRs(p.total_paisa / 100)}</strong></div>`).join('')
      : 'No purchases recorded.';
  }

  document.getElementById('supplier-save').addEventListener('click', async () => {
    const name = document.getElementById('supplier-name').value.trim();
    if(!name) return;
    const response = await apiFetch('/api/suppliers', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({name, phone: document.getElementById('supplier-phone').value.trim()}),
    });
    if(!response.ok){
      document.getElementById('supplier-list').textContent = (await response.json()).error || 'Could not save supplier.';
      return;
    }
    await loadDashboard();
    renderView('finance');
  });
  document.getElementById('customer-save').addEventListener('click', async () => {
    const name = document.getElementById('customer-name').value.trim();
    if(!name) return;
    const response = await apiFetch('/api/customers', {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({name, phone: document.getElementById('customer-phone').value.trim()}),
    });
    if(!response.ok){
      document.getElementById('customer-list').textContent = (await response.json()).error || 'Could not save customer.';
      return;
    }
    await loadDashboard();
    renderView('finance');
  });
  loadLists().catch(err => {
    console.error(err);
    document.getElementById('sales-list').textContent = 'Could not load business records.';
  });
}

function renderFinanceView(data){
  const productOptions = (data.products || []).map(p =>
    `<option value="${p.id}" data-price="${p.price}">${escapeHtml(p.name)} (${p.stock_qty} in stock)</option>`
  ).join('');
  const html = `
    <div class="span-full">
      <div class="view-head">
        <div>
          <div class="view-title">💰 Finance</div>
          <div class="view-sub">Udhaar, bills and every transaction in one place</div>
        </div>
        <button class="btn-primary" id="addTxnBtn">+ Add transaction</button>
      </div>
    </div>

    <div class="span-full card">
      <div class="section-title">🧾 Sales and purchases</div>
      <div class="form-grid" style="margin-top:14px;">
        <div class="card">
          <div class="section-title">Record a sale</div>
          <div class="field"><label>Customer</label><input id="sale-customer" placeholder="Customer name"></div>
          <div id="sale-order-lines"></div>
          <button class="btn-ghost-inline" id="sale-add-line" type="button">+ Add product</button>
          <div class="field"><label>Payment</label><select id="sale-status"><option value="paid">Paid</option><option value="unpaid">Udhaar (unpaid)</option></select></div>
          <button class="btn-primary" id="sale-save" type="button">Save sale</button>
          <div class="form-error" id="sale-error" style="display:none;"></div>
          <div class="form-success" id="sale-result" style="display:none;"></div>
        </div>
        <div class="card">
          <div class="section-title">Record a purchase</div>
          <div class="field"><label>Supplier</label><select id="purchase-supplier"></select></div>
          <div id="purchase-order-lines"></div>
          <button class="btn-ghost-inline" id="purchase-add-line" type="button">+ Add product</button>
          <div class="field"><label>Payment</label><select id="purchase-status"><option value="paid">Paid</option><option value="unpaid">Payable</option></select></div>
          <button class="btn-primary" id="purchase-save" type="button">Save purchase</button>
          <div class="form-error" id="purchase-error" style="display:none;"></div>
        </div>
      </div>
      <div class="form-grid" style="margin-top:14px;">
        <div class="card">
          <div class="section-title">Suppliers</div>
          <div class="field"><label>Supplier name</label><input id="supplier-name"></div>
          <div class="field"><label>Phone</label><input id="supplier-phone" inputmode="tel"></div>
          <button class="btn-primary" id="supplier-save" type="button">Add supplier</button>
          <div id="supplier-list" class="empty-row">Loading suppliers…</div>
        </div>
        <div class="card">
          <div class="section-title">Customers</div>
          <div class="field"><label>Customer name</label><input id="customer-name"></div>
          <div class="field"><label>Phone</label><input id="customer-phone" inputmode="tel"></div>
          <button class="btn-primary" id="customer-save" type="button">Add customer</button>
          <div id="customer-list" class="empty-row">Loading customers…</div>
        </div>
      </div>
      <div class="form-grid" style="margin-top:14px;">
        <div class="card"><div class="section-title">Sales</div><div id="sales-list" class="empty-row">Loading sales…</div></div>
        <div class="card"><div class="section-title">Purchases</div><div id="purchases-list" class="empty-row">Loading purchases…</div></div>
      </div>
    </div>

    <div class="span-full card" id="addTxnForm" style="display:none;">
      <div class="form-grid">
        <div class="field field-wide"><label>Description</label><input id="tf-name" placeholder="e.g. Sale — Walk-in customer"></div>
        <div class="field"><label>Amount (Rs)</label><input id="tf-amount" type="number" min="0" placeholder="0"></div>
        <div class="field">
          <label>Type</label>
          <select id="tf-direction">
            <option value="in">Money in</option>
            <option value="out">Money out</option>
          </select>
        </div>
      </div>
      <div class="form-actions">
        <button class="btn-primary" id="tf-save">Save transaction</button>
        <button class="btn-ghost-inline" id="tf-cancel">Cancel</button>
      </div>
      <div class="form-error" id="tf-error" style="display:none;"></div>
    </div>

    <div>
      <div class="section-head">
        <div class="section-title">🤝 Customer Credit (Udhaar)</div>
        <div class="section-link" id="addUdhaarBtn">+ Add</div>
      </div>
      <div class="card">
        <div class="form-grid" id="addUdhaarForm" style="display:none; margin-bottom:14px;">
          <div class="field field-wide"><label>Customer name</label><input id="uf-name" placeholder="e.g. Ahmed Furniture"></div>
          <div class="field"><label>Amount (Rs)</label><input id="uf-amount" type="number" min="0" placeholder="0"></div>
          <div class="field"><label>Days overdue (0 if not due yet)</label><input id="uf-days" type="number" min="0" placeholder="0"></div>
          <div class="field field-wide form-actions" style="margin-top:0;">
            <button class="btn-primary" id="uf-save">Save</button>
            <button class="btn-ghost-inline" id="uf-cancel">Cancel</button>
          </div>
          <div class="form-error field-wide" id="uf-error" style="display:none;"></div>
        </div>

        <div class="big-stat">
          <div><div class="n">${fmtRs(data.udhaar.total_receivables)}</div><div class="l">Total receivables</div></div>
          <div class="overdue-badge">${data.udhaar.overdue_count} overdue</div>
        </div>
        <div id="udhaarList">
          ${data.udhaar.customers.length === 0 ? '<div class="empty-row">No outstanding udhaar 🎉 — tap "+ Add" to record one</div>' : data.udhaar.customers.map(c => `
            <div class="cust-row">
              <div class="cust-avatar">${escapeHtml(initials(c.name))}</div>
              <div class="cust-info"><div class="cust-name">${escapeHtml(c.name)}</div><div class="cust-days" style="${c.days_overdue===0?'color:var(--emerald-dark);':''}">${c.days_overdue > 0 ? c.days_overdue + ' days overdue' : 'Not yet due'}</div></div>
              <div class="cust-amt">${fmtRs(c.amount)}</div>
              <button class="row-mark-paid" data-name="${escapeHtml(c.name)}">Mark paid</button>
            </div>`).join('')}
        </div>
      </div>
    </div>

    <div>
      <div class="section-head">
        <div class="section-title">🧾 Bills & Expenses</div>
        <div class="section-link" id="addBillBtn">+ Add</div>
      </div>
      <div class="card">
        <div class="form-grid" id="addBillForm" style="display:none; margin-bottom:14px;">
          <div class="field field-wide"><label>Bill name</label><input id="bf-name" placeholder="e.g. K-Electric Bill"></div>
          <div class="field"><label>Type</label><input id="bf-type" placeholder="e.g. Utility / Supplier payment"></div>
          <div class="field"><label>Amount (Rs)</label><input id="bf-amount" type="number" min="0" placeholder="0"></div>
          <div class="field"><label>Due in (days)</label><input id="bf-days" type="number" min="0" placeholder="0"></div>
          <div class="field field-wide form-actions" style="margin-top:0;">
            <button class="btn-primary" id="bf-save">Save</button>
            <button class="btn-ghost-inline" id="bf-cancel">Cancel</button>
          </div>
          <div class="form-error field-wide" id="bf-error" style="display:none;"></div>
        </div>

        ${data.bills.length === 0 ? '<div class="empty-row">No bills added yet — tap "+ Add" to record one</div>' : data.bills.map(b => `
          <div class="bill-row">
            <div class="bill-icon" style="background:#FFF4E5;">${iconBill()}</div>
            <div style="flex:1;"><div class="bill-name">${escapeHtml(b.name)}</div><div class="bill-due">${escapeHtml(b.type)} · due in ${b.due_in_days} days</div></div>
            <div class="bill-amt">${fmtRs(b.amount)}</div>
            <button class="row-mark-paid" data-bill-name="${escapeHtml(b.name)}">Mark paid</button>
          </div>`).join('')}
      </div>
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title">🕘 All Transactions</div></div>
      <div class="card" id="txnCard">
        ${data.transactions.length === 0 ? '<div class="empty-row">No transactions yet</div>' : data.transactions.map(t => `
          <div class="tx-row">
            <div class="tx-icon" style="background:${t.direction==='in'?'#E7F9F1':'#FDEBEC'};">${t.direction==='in'?iconIn():iconOut()}</div>
            <div style="flex:1;"><div class="tx-name">${escapeHtml(t.name)}</div><div class="tx-time">${escapeHtml(t.time)}</div></div>
            <div class="tx-amt" style="color:${t.direction==='in'?'#0B8F63':'#E5484D'};">${t.direction==='in'?'+':'−'}${fmtRs(t.amount)}</div>
          </div>`).join('')}
      </div>
    </div>
  `;
  document.getElementById('dashboardGrid').innerHTML = html;
  bindBusinessOperations(data, productOptions);

  // ---- mark udhaar paid ----
  document.querySelectorAll('.row-mark-paid[data-name]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try{
        const res = await apiFetch('/api/udhaar/pay', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ name: btn.dataset.name })
        });
        if(!res.ok) throw new Error('failed');
        await loadDashboard();
        renderView('finance');
      }catch(err){
        alert('Could not update udhaar.');
      }
    });
  });

  // ---- mark bill paid ----
  document.querySelectorAll('.row-mark-paid[data-bill-name]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try{
        const res = await apiFetch('/api/bills/pay', {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ name: btn.dataset.billName })
        });
        if(!res.ok) throw new Error('failed');
        await loadDashboard();
        renderView('finance');
      }catch(err){
        alert('Could not mark bill as paid.');
      }
    });
  });

  // ---- add transaction ----
  const txnBtn = document.getElementById('addTxnBtn');
  const txnForm = document.getElementById('addTxnForm');
  txnBtn.addEventListener('click', () => { txnForm.style.display = txnForm.style.display === 'none' ? 'block' : 'none'; });
  document.getElementById('tf-cancel').addEventListener('click', () => { txnForm.style.display = 'none'; });
  document.getElementById('tf-save').addEventListener('click', async () => {
    const errEl = document.getElementById('tf-error');
    errEl.style.display = 'none';
    const payload = {
      name: document.getElementById('tf-name').value.trim(),
      amount: document.getElementById('tf-amount').value,
      direction: document.getElementById('tf-direction').value,
    };
    if(!payload.name || !payload.amount || Number(payload.amount) <= 0){
      errEl.textContent = 'Description and a positive amount are required.';
      errEl.style.display = 'block';
      return;
    }
    try{
      const res = await apiFetch('/api/transactions', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const result = await res.json();
      if(!res.ok) throw new Error(result.error || 'Failed to add transaction.');
      await loadDashboard();
      renderView('finance');
    }catch(err){
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });

  // ---- add udhaar customer ----
  const udhaarBtn = document.getElementById('addUdhaarBtn');
  const udhaarForm = document.getElementById('addUdhaarForm');
  udhaarBtn.addEventListener('click', () => { udhaarForm.style.display = udhaarForm.style.display === 'none' ? 'grid' : 'none'; });
  document.getElementById('uf-cancel').addEventListener('click', () => { udhaarForm.style.display = 'none'; });
  document.getElementById('uf-save').addEventListener('click', async () => {
    const errEl = document.getElementById('uf-error');
    errEl.style.display = 'none';
    const payload = {
      name: document.getElementById('uf-name').value.trim(),
      amount: document.getElementById('uf-amount').value,
      days_overdue: document.getElementById('uf-days').value || 0,
    };
    if(!payload.name || !payload.amount || Number(payload.amount) <= 0){
      errEl.textContent = 'Customer name and a positive amount are required.';
      errEl.style.display = 'block';
      return;
    }
    try{
      const res = await apiFetch('/api/udhaar', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const result = await res.json();
      if(!res.ok) throw new Error(result.error || 'Failed to add udhaar entry.');
      await loadDashboard();
      renderView('finance');
    }catch(err){
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });

  // ---- add bill ----
  const billBtn = document.getElementById('addBillBtn');
  const billForm = document.getElementById('addBillForm');
  billBtn.addEventListener('click', () => { billForm.style.display = billForm.style.display === 'none' ? 'grid' : 'none'; });
  document.getElementById('bf-cancel').addEventListener('click', () => { billForm.style.display = 'none'; });
  document.getElementById('bf-save').addEventListener('click', async () => {
    const errEl = document.getElementById('bf-error');
    errEl.style.display = 'none';
    const payload = {
      name: document.getElementById('bf-name').value.trim(),
      type: document.getElementById('bf-type').value.trim() || 'Bill',
      amount: document.getElementById('bf-amount').value,
      due_in_days: document.getElementById('bf-days').value || 0,
    };
    if(!payload.name || !payload.amount || Number(payload.amount) <= 0){
      errEl.textContent = 'Bill name and a positive amount are required.';
      errEl.style.display = 'block';
      return;
    }
    try{
      const res = await apiFetch('/api/bills', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const result = await res.json();
      if(!res.ok) throw new Error(result.error || 'Failed to add bill.');
      await loadDashboard();
      renderView('finance');
    }catch(err){
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}


// ==================================================================
// PROFILE VIEW
// ==================================================================
function renderProfileView(data){
  const html = `
    <div class="span-full">
      <div class="view-head">
        <div>
          <div class="view-title">👤 Profile</div>
          <div class="view-sub">Business details used across the app and by the AI advisor</div>
        </div>
      </div>
    </div>

    <div class="span-full card" style="max-width:480px;">
      <div class="form-grid" style="grid-template-columns:1fr;">
        <div class="field"><label>Owner name</label><input id="pr-owner" value="${escapeHtml(data.owner_name)}"></div>
        <div class="field"><label>Business name</label><input id="pr-biz" value="${escapeHtml(data.business_name)}"></div>
      </div>
      <div class="form-actions">
        <button class="btn-primary" id="pr-save">Save changes</button>
      </div>
      <div class="form-error" id="pr-error" style="display:none;"></div>
      <div class="form-success" id="pr-success" style="display:none;">Saved ✓</div>
    </div>
  `;
  document.getElementById('dashboardGrid').innerHTML = html;

  document.getElementById('pr-save').addEventListener('click', async () => {
    const errEl = document.getElementById('pr-error');
    const okEl = document.getElementById('pr-success');
    errEl.style.display = 'none';
    okEl.style.display = 'none';
    const payload = {
      owner_name: document.getElementById('pr-owner').value.trim(),
      business_name: document.getElementById('pr-biz').value.trim(),
    };
    try{
      const res = await apiFetch('/api/profile', {
        method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify(payload)
      });
      const result = await res.json();
      if(!res.ok) throw new Error(result.error || 'Failed to save.');
      await loadDashboard();
      renderView('profile');
      document.getElementById('pr-success').style.display = 'block';
    }catch(err){
      errEl.textContent = err.message;
      errEl.style.display = 'block';
    }
  });
}

function labelize(key){
  return key.split('_').map(w => w[0].toUpperCase()+w.slice(1)).join(' ');
}
function barColor(v){
  if(v >= 85) return '#0B8F63';
  if(v >= 70) return '#155CE0';
  return '#E5484D';
}
function tagColor(tag){
  const map = {
    Urgent:{bg:'#FDEBEC', fg:'#E5484D', line:'#E5484D'},
    Trend:{bg:'#FFF4E5', fg:'#F59E0B', line:'#F59E0B'},
    'Cost Insight':{bg:'#EFF5FF', fg:'#155CE0', line:'#155CE0'},
    Opportunity:{bg:'#E7F9F1', fg:'#0B8F63', line:'#10B77F'},
    Forecast:{bg:'#EFF5FF', fg:'#155CE0', line:'#155CE0'}
  };
  return map[tag] || {bg:'#EFF5FF', fg:'#155CE0', line:'#155CE0'};
}

// inline icons (kept short, decorative only)
function iconSales(){return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#155CE0" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="M7 15l4-5 3 3 5-7"/></svg>`;}
function iconRevenue(){return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0B8F63" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`;}
function iconCash(){return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20"/></svg>`;}
function iconProfit(){return `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#0E3C93" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10M9 9.5c0-1.4 1.3-2.5 3-2.5s3 1 3 2.2c0 2.8-6 1.5-6 4.3 0 1.2 1.3 2.2 3 2.2s3-1.1 3-2.5"/></svg>`;}
function iconBill(){return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#F59E0B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z"/></svg>`;}
function iconOpp(){return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#155CE0" stroke-width="2.2" stroke-linecap="round"><path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H7"/></svg>`;}
function iconIn(){return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0B8F63" stroke-width="2.2" stroke-linecap="round"><path d="M6 3h15l-1.5 9h-13Z"/><circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/></svg>`;}
function iconOut(){return `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#E5484D" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h8l-1 8 10-12h-8l1-8Z"/></svg>`;}

// ---------- toast ----------
function toast(){
  const t = document.getElementById('toastEl');
  t.classList.add('show');
  setTimeout(()=> t.classList.remove('show'), 1600);
}
// ---------- modal open/close ----------
function openModal(id){ document.getElementById(id).classList.add('open'); }
function closeModal(id){ document.getElementById(id).classList.remove('open'); }

document.getElementById('openAskBtn').addEventListener('click', () => openModal('askModal'));
document.getElementById('closeAskBtn').addEventListener('click', () => closeModal('askModal'));
document.getElementById('openUrduBtn').addEventListener('click', () => openModal('urduModal'));
document.getElementById('closeUrduBtn').addEventListener('click', () => closeModal('urduModal'));

// ---------- Ask AI chat ----------
async function sendAsk(question){
  if(!question || !question.trim()) return;
  const body = document.getElementById('askBody');

  const userDiv = document.createElement('div');
  userDiv.className = 'chat-bubble-user';
  userDiv.textContent = question;
  body.appendChild(userDiv);

  const thinking = document.createElement('div');
  thinking.className = 'chat-bubble-ai thinking';
  thinking.textContent = 'Thinking…';
  body.appendChild(thinking);
  body.scrollTop = body.scrollHeight;

  try{
    const res = await apiFetch('/api/ask', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({question, lang:currentLanguage})
    });
    const data = await res.json();
    thinking.remove();
    const aiDiv = document.createElement('div');
    aiDiv.className = 'chat-bubble-ai';
    aiDiv.textContent = res.ok ? data.answer : ('⚠ ' + (data.error || 'Something went wrong.'));
    body.appendChild(aiDiv);
  }catch(err){
    thinking.remove();
    const aiDiv = document.createElement('div');
    aiDiv.className = 'chat-bubble-ai';
    aiDiv.textContent = '⚠ Could not reach the server.';
    body.appendChild(aiDiv);
  }
  body.scrollTop = body.scrollHeight;
}

document.getElementById('askSendBtn').addEventListener('click', () => {
  const input = document.getElementById('askInput');
  sendAsk(input.value);
  input.value = '';
});
document.getElementById('askInput').addEventListener('keydown', (e) => {
  if(e.key === 'Enter'){
    sendAsk(e.target.value);
    e.target.value = '';
  }
});
document.querySelectorAll('#askBody .suggest-chip').forEach(chip => {
  chip.addEventListener('click', () => sendAsk(chip.dataset.q));
});

// ---------- Urdu assistant chat ----------
async function sendUrdu(question){
  if(!question || !question.trim()) return;
  const body = document.getElementById('urduBody');

  const userDiv = document.createElement('div');
  userDiv.className = 'urdu-bubble-user';
  userDiv.textContent = question;
  body.appendChild(userDiv);

  const thinking = document.createElement('div');
  thinking.className = 'urdu-bubble-ai';
  thinking.style.fontStyle = 'italic';
  thinking.textContent = 'سوچ رہا ہوں…';
  body.appendChild(thinking);
  body.scrollTop = body.scrollHeight;

  try{
    const res = await apiFetch('/api/ask', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({question, lang:'ur'})
    });
    const data = await res.json();
    thinking.remove();
    const aiDiv = document.createElement('div');
    aiDiv.className = 'urdu-bubble-ai';
    aiDiv.textContent = res.ok ? data.answer : ('⚠ ' + (data.error || 'کچھ غلط ہو گیا۔'));
    body.appendChild(aiDiv);
  }catch(err){
    thinking.remove();
    const aiDiv = document.createElement('div');
    aiDiv.className = 'urdu-bubble-ai';
    aiDiv.textContent = '⚠ سرور تک رسائی نہیں ہو سکی۔';
    body.appendChild(aiDiv);
  }
  body.scrollTop = body.scrollHeight;
}

document.getElementById('urduSendBtn').addEventListener('click', () => {
  const input = document.getElementById('urduInput');
  sendUrdu(input.value);
  input.value = '';
});
document.getElementById('urduInput').addEventListener('keydown', (e) => {
  if(e.key === 'Enter'){
    sendUrdu(e.target.value);
    e.target.value = '';
  }
});
document.querySelectorAll('#urduBody .urdu-suggest').forEach(chip => {
  chip.addEventListener('click', () => sendUrdu(chip.dataset.q));
});

// ---------- mic (Web Speech API, graceful fallback) ----------
const micBtn = document.getElementById('micBtn');
const micHint = document.getElementById('micHint');
const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;

micBtn.addEventListener('click', () => {
  if(!SpeechRecognitionCtor){
    micHint.textContent = 'یہ براؤزر آواز سے سننے کی سہولت نہیں دیتا — نیچے لکھ کر بھیجیں';
    return;
  }
  const recognition = new SpeechRecognitionCtor();
  recognition.lang = 'ur-PK';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;

  micBtn.classList.add('listening');
  micHint.textContent = '... سن رہا ہوں';

  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    micBtn.classList.remove('listening');
    micHint.textContent = 'بولنے کے لیے مائیک دبائیں';
    sendUrdu(transcript);
  };
  recognition.onerror = () => {
    micBtn.classList.remove('listening');
    micHint.textContent = 'آواز سمجھ نہیں آئی، دوبارہ کوشش کریں';
    setTimeout(()=>{ micHint.textContent = 'بولنے کے لیے مائیک دبائیں'; }, 2200);
  };
  recognition.onend = () => {
    micBtn.classList.remove('listening');
  };

  recognition.start();
});

// ---------- init ----------
loadDashboard();

const languageToggle = document.getElementById('languageToggle');
const languageKey = 'karobar-language';
let currentLanguage = localStorage.getItem(languageKey) === 'ne' ? 'ne' : 'en';
const originalTextContent = new WeakMap();
const originalI18nTextNodes = new WeakMap();
const originalPlaceholders = new WeakMap();
const nepaliText = {
  'Welcome back 👋': 'फेरि स्वागत छ 👋',
  'Assalam-o-Alaikum 👋': 'नमस्ते 👋',
  'Dashboard': 'ड्यासबोर्ड',
  'Inventory': 'भण्डार',
  'Finance': 'वित्त',
  'AI Advisor': 'एआई सल्लाहकार',
  'Profile': 'प्रोफाइल',
  'Log out': 'लगआउट',
  'Business Health Score': 'व्यवसाय स्वास्थ्य स्कोर',
  'Cash Flow': 'नगद प्रवाह',
  'Cash Flow Forecast': 'नगद प्रवाह पूर्वानुमान',
  '30 days': '३० दिन',
  'A forecast is not available yet. This dashboard reports recorded transactions and does not invent predicted cash flow.': 'पूर्वानुमान उपलब्ध छैन। यहाँ दर्ता भएका कारोबार मात्र देखाइन्छ।',
  'Inventory Status': 'भण्डार अवस्था',
  'Total products': 'कुल सामान',
  'Customer Credit (Udhaar)': 'ग्राहक उधारो',
  'Total receivables': 'कुल उठाउनुपर्ने',
  'Send Payment Reminders': 'भुक्तानी सम्झाउनुहोस्',
  'Bills & Expenses': 'बिल तथा खर्च',
  'AI Insights': 'एआई सुझाव',
  'Recent Transactions': 'हालका कारोबार',
  'See all': 'सबै हेर्नुहोस्',
  'Business overview': 'व्यवसायको विवरण',
  'Summary based on records entered in your shop. No peer comparison or credit score is calculated.': 'तपाईंले राखेका विवरणमा आधारित सारांश। अरूसँग तुलना वा ऋण स्कोर निकालिएको छैन।',
  'Recorded sales': 'दर्ता भएका बिक्री',
  'Products': 'सामान',
  '📈 Cash Flow Forecast': '📈 नगद प्रवाह पूर्वानुमान',
  '📦 Inventory Status': '📦 भण्डार अवस्था',
  '🤝 Customer Credit (Udhaar)': '🤝 ग्राहक उधारो',
  '🧾 Bills & Expenses': '🧾 बिल तथा खर्च',
  '✨ AI Insights': '✨ एआई सुझाव',
  '🕘 Recent Transactions': '🕘 हालका कारोबार',
  'Manage': 'व्यवस्थापन',
  'View all': 'सबै हेर्नुहोस्',
  'Cash Received Today': 'आज प्राप्त नगद',
  'Cash Received This Month': 'यो महिना प्राप्त नगद',
  'Available Cash': 'उपलब्ध नगद',
  'Net Cash Flow (MTD)': 'खुद नगद प्रवाह (यो महिना)',
  'Based on recorded entries': 'दर्ता गरिएका विवरणमा आधारित',
  'No comparison vs yesterday': 'हिजोसँग तुलना गर्न तथ्याङ्क छैन',
  'No comparison vs last month': 'अघिल्लो महिनासँग तुलना गर्न तथ्याङ्क छैन',
  '📦 Inventory': '📦 भण्डार',
  '👤 Profile': '👤 प्रोफाइल',
  '💰 Finance': '💰 वित्त',
  'Sales and purchases': 'बिक्री तथा खरिद',
  'Record a sale': 'बिक्री दर्ता गर्नुहोस्',
  'Record a purchase': 'खरिद दर्ता गर्नुहोस्',
  'Add supplier': 'आपूर्तिकर्ता थप्नुहोस्',
  'Add customer': 'ग्राहक थप्नुहोस्',
  'Suppliers': 'आपूर्तिकर्ताहरू',
  'Customers': 'ग्राहकहरू',
  'Sales': 'बिक्री',
  'Purchases': 'खरिद',
  'Save sale': 'बिक्री सुरक्षित गर्नुहोस्',
  'Save purchase': 'खरिद सुरक्षित गर्नुहोस्',
  'Save customer': 'ग्राहक सुरक्षित गर्नुहोस्',
  'Invoice PDF': 'बिल PDF',
  'Risk Level': 'जोखिम स्तर',
  'Trend': 'प्रवृत्ति',
  "Today's Sales": 'आजको बिक्री',
  'Monthly Revenue': 'मासिक आम्दानी',
  'Available Cash': 'उपलब्ध नगद',
  'Net Profit (MTD)': 'खुद नाफा (यो महिना)',
  'Cash Flow Forecast': 'नगद प्रवाह पूर्वानुमान',
  'Actual': 'वास्तविक',
  'Predicted': 'अनुमानित',
  'Inventory Status': 'भण्डार अवस्था',
  'Manage': 'व्यवस्थापन',
  'Total products': 'कुल सामान',
  'Low stock': 'कम मौज्दात',
  'Fast-selling': 'छिटो बिक्री',
  'Customer Credit (Udhaar)': 'ग्राहक उधारो',
  'View all': 'सबै हेर्नुहोस्',
  'Total receivables': 'कुल उठाउनुपर्ने',
  'Bills & Expenses': 'बिल तथा खर्च',
  'Recent Transactions': 'हालका कारोबार',
  'All Transactions': 'सबै कारोबार',
  'AI Insights': 'एआई सुझाव',
  'Government & Financial Opportunities': 'सरकारी तथा वित्तीय अवसर',
  'Overall Eligibility Score': 'समग्र योग्यता स्कोर',
  'Cash Received Today': 'आज प्राप्त नगद',
  'Cash Received This Month': 'यो महिना प्राप्त नगद',
  'Net Cash Flow (MTD)': 'खुद नगद प्रवाह (यो महिना)',
  'Based on recorded entries': 'दर्ता गरिएका विवरणमा आधारित',
  'No comparison vs yesterday': 'हिजोसँग तुलना गर्न तथ्याङ्क छैन',
  'No comparison vs last month': 'अघिल्लो महिनासँग तुलना गर्न तथ्याङ्क छैन',
  'Add product': 'सामान थप्नुहोस्',
  'Save product': 'सामान सुरक्षित गर्नुहोस्',
  'Search products...': 'सामान खोज्नुहोस्...',
  'Product': 'सामान',
  'Category': 'वर्ग',
  'Stock': 'मौज्दात',
  'Reorder at': 'पुनः अर्डर सीमा',
  'Price': 'मूल्य',
  'Status': 'अवस्था',
  'Finance': 'वित्त',
  'Udhaar, bills and every transaction in one place': 'उधारो, बिल र कारोबार एउटै ठाउँमा',
  'Add transaction': 'कारोबार थप्नुहोस्',
  'Sales and purchases': 'बिक्री तथा खरिद',
  'Record a sale': 'बिक्री दर्ता गर्नुहोस्',
  'Business overview': 'व्यवसायको विवरण',
  'Summary based on records entered in your shop. No peer comparison or credit score is calculated.': 'तपाईंले राखेका विवरणमा आधारित सारांश। अरूसँग तुलना वा ऋण स्कोर निकालिएको छैन।',
  'Recorded sales': 'दर्ता भएका बिक्री',
  'Products': 'सामान',
  'Cash Flow Forecast': 'नगद प्रवाह पूर्वानुमान',
  '30 days': '३० दिन',
  'A forecast is not available yet. This dashboard reports recorded transactions and does not invent predicted cash flow.': 'पूर्वानुमान उपलब्ध छैन। यहाँ दर्ता भएका कारोबार मात्र देखाइन्छ।',
  '📈 Cash Flow Forecast': '📈 नगद प्रवाह पूर्वानुमान',
  'Send Payment Reminders': 'भुक्तानी सम्झाउनुहोस्',
  'See all': 'सबै हेर्नुहोस्',
  'GET STARTED': 'सुरु गर्नुहोस्',
  'Go to Inventory': 'भण्डारमा जानुहोस्',
  'Go to Finance': 'वित्तमा जानुहोस्',
  'Add your products in Inventory to start tracking stock levels.': 'मौज्दात राख्न भण्डारमा सामान थप्नुहोस्।',
  'Log a sale or expense in Finance to start building your cash flow picture.': 'नगद प्रवाह हेर्न वित्तमा बिक्री वा खर्च दर्ता गर्नुहोस्।',
  'Recorded sales': 'दर्ता भएका बिक्री',
  'Products': 'सामान',
  'Invoice PDF': 'बिल PDF',
  'Based on recorded entries': 'दर्ता गरिएका विवरणमा आधारित',
  'No transactions yet': 'अहिलेसम्म कारोबार छैन',
  'Customer': 'ग्राहक',
  'Add product': 'सामान थप्नुहोस्',
  'Payment': 'भुक्तानी',
  'Paid': 'भुक्तानी भयो',
  'Udhaar (unpaid)': 'उधारो (भुक्तानी बाँकी)',
  'Save sale': 'बिक्री सुरक्षित गर्नुहोस्',
  'Record a purchase': 'खरिद दर्ता गर्नुहोस्',
  'Supplier': 'आपूर्तिकर्ता',
  'Payable': 'तिर्न बाँकी',
  'Save purchase': 'खरिद सुरक्षित गर्नुहोस्',
  'Suppliers': 'आपूर्तिकर्ताहरू',
  'Supplier name': 'आपूर्तिकर्ताको नाम',
  'Phone': 'फोन',
  'Add supplier': 'आपूर्तिकर्ता थप्नुहोस्',
  'Customers': 'ग्राहकहरू',
  'Customer name': 'ग्राहकको नाम',
  'Add customer': 'ग्राहक थप्नुहोस्',
  'Sales': 'बिक्री',
  'Purchases': 'खरिद',
  'Description': 'विवरण',
  'Amount (Rs)': 'रकम (ने.रु.)',
  'Type': 'प्रकार',
  'Money in': 'आम्दानी',
  'Money out': 'खर्च',
  'Save transaction': 'कारोबार सुरक्षित गर्नुहोस्',
  'Owner name': 'मालिकको नाम',
  'Business name': 'व्यवसायको नाम',
  'Save changes': 'परिवर्तन सुरक्षित गर्नुहोस्',
  'Loading your dashboard…': 'ड्यासबोर्ड लोड हुँदैछ…',
  'Loading suppliers…': 'आपूर्तिकर्ता लोड हुँदैछन्…',
  'Loading customers…': 'ग्राहक लोड हुँदैछन्…',
  'Loading sales…': 'बिक्री विवरण लोड हुँदैछ…',
  'Loading purchases…': 'खरिद विवरण लोड हुँदैछ…',
  'No suppliers added yet.': 'आपूर्तिकर्ता थपिएको छैन।',
  'No customers added yet.': 'ग्राहक थपिएको छैन।',
  'No sales recorded.': 'बिक्री दर्ता भएको छैन।',
  'No purchases recorded.': 'खरिद दर्ता भएको छैन।',
  'Name': 'नाम',
  'Qty': 'परिमाण',
  'Unit price / cost (NPR)': 'एकाइ मूल्य / लागत (ने.रु.)',
  'Cancel': 'रद्द गर्नुहोस्',
  'Mark paid': 'भुक्तानी दर्ता गर्नुहोस्',
  'Save': 'सुरक्षित गर्नुहोस्',
  'Add': 'थप्नुहोस्',
};

function applyLanguage(language){
  currentLanguage = language === 'ne' ? 'ne' : 'en';
  localStorage.setItem(languageKey, language);
  document.documentElement.lang = language === 'ne' ? 'ne' : 'en';
  if(languageToggle) languageToggle.textContent = currentLanguage === 'ne' ? 'EN' : 'ने';
  if(DASHBOARD_DATA) renderView(ACTIVE_VIEW);
}

function translateApp(){
  document.querySelectorAll('[data-i18n]').forEach(el => {
    const key = el.dataset.i18n;
    const original = el.dataset.originalI18n || key;
    el.dataset.originalI18n = original;
    const translated = currentLanguage === 'ne' ? nepaliText[original] : original;
    if(translated) {
      const textNodes = [...el.childNodes].filter(
        child => child.nodeType === Node.TEXT_NODE && child.nodeValue.trim()
      );
      const labelNode = textNodes[textNodes.length - 1];
      if(labelNode){
        if(!originalI18nTextNodes.has(labelNode)){
          originalI18nTextNodes.set(labelNode, labelNode.nodeValue);
        }
        labelNode.nodeValue = originalI18nTextNodes.get(labelNode).replace(original, translated);
      }else if(!el.children.length){
        el.textContent = translated;
      }
    }
  });
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  let node;
  while((node = walker.nextNode())){
    if(node.parentElement?.closest('[data-i18n]')) continue;
    if(!originalTextContent.has(node)) originalTextContent.set(node, node.nodeValue);
    const original = originalTextContent.get(node);
    if(currentLanguage !== 'ne'){
      node.nodeValue = original;
      continue;
    }
    const text = node.nodeValue.trim();
    if(nepaliText[text]){
      node.nodeValue = node.nodeValue.replace(text, nepaliText[text]);
    }
  }
  document.querySelectorAll('[placeholder]').forEach(el => {
    if(!originalPlaceholders.has(el)) originalPlaceholders.set(el, el.getAttribute('placeholder'));
    const placeholder = originalPlaceholders.get(el);
    el.setAttribute(
      'placeholder',
      currentLanguage === 'ne' && nepaliText[placeholder] ? nepaliText[placeholder] : placeholder
    );
  });
}

if(languageToggle){
  languageToggle.addEventListener('click', () => applyLanguage(currentLanguage === 'en' ? 'ne' : 'en'));
}
applyLanguage(currentLanguage);

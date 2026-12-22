// ---------- helpers ----------
function fmtRs(n){
  if(n >= 100000){
    return 'NPR ' + (n/100000).toFixed(n % 100000 === 0 ? 0 : 1) + 'L';
  }
  return 'NPR ' + n.toLocaleString('en-IN');
}
function initials(name){
  return name.split(' ').map(w=>w[0]).slice(0,2).join('').toUpperCase();
}
function escapeHtml(str){
  const d = document.createElement('div');
  d.textContent = str;
  return d.innerHTML;
}

let DASHBOARD_DATA = null;
let ACTIVE_VIEW = 'dashboard';

// ---------- dashboard rendering ----------
async function loadDashboard(){
  try{
    const res = await fetch('/api/dashboard');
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
  document.getElementById('greetName').innerHTML =
    escapeHtml(data.owner_name) + ' <span>· ' + escapeHtml(data.business_name) + '</span>';
  document.getElementById('avatarInitials').textContent = initials(data.owner_name);
}

function renderDashboard(data){
  const s = data.stats;
  const h = data.health;
  const ringCircumference = 263.9;
  const ringOffset = ringCircumference * (1 - h.score / 100);

  const html = `
    <div class="health-hero span-full">
      <div class="health-top">
        <div>
          <div class="health-eyebrow">Business Health Score</div>
          <div class="health-status">${escapeHtml(h.status)} 🎉</div>
          <div class="health-sub">Your business is performing better than ${h.percentile}% of similar stores nearby.</div>
        </div>
        <div class="ring-wrap">
          <svg width="96" height="96" viewBox="0 0 96 96">
            <circle cx="48" cy="48" r="42" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="8"/>
            <circle cx="48" cy="48" r="42" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round"
              stroke-dasharray="${ringCircumference}" stroke-dashoffset="${ringOffset}"/>
          </svg>
          <div class="ring-score"><div class="num">${h.score}</div><div class="of">/ 100</div></div>
        </div>
      </div>
      <div class="health-chips">
        <div class="health-chip"><div class="lbl">Cash Flow</div><div class="val">${escapeHtml(h.cash_flow_status)}</div></div>
        <div class="health-chip"><div class="lbl">Risk Level</div><div class="val">${escapeHtml(h.risk_level)}</div></div>
        <div class="health-chip"><div class="lbl">Trend</div><div class="val">↑ ${escapeHtml(h.trend_label)}</div></div>
      </div>
    </div>

    <div class="span-full stats-grid">
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#EFF5FF;">${iconSales()}</div></div>
        <div class="stat-label">Today's Sales</div>
        <div class="stat-value">${fmtRs(s.todays_sales)}</div>
        <span class="stat-delta up">▲ ${s.todays_sales_change_pct}% vs yesterday</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#E7F9F1;">${iconRevenue()}</div></div>
        <div class="stat-label">Monthly Revenue</div>
        <div class="stat-value">${fmtRs(s.monthly_revenue)}</div>
        <span class="stat-delta up">▲ ${s.monthly_revenue_change_pct}% MoM</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#FFF4E5;">${iconCash()}</div></div>
        <div class="stat-label">Available Cash</div>
        <div class="stat-value">${fmtRs(s.available_cash)}</div>
        <span class="stat-delta up">▲ Healthy buffer</span>
      </div>
      <div class="stat-card">
        <div class="stat-top"><div class="stat-icon" style="background:#EFF5FF;">${iconProfit()}</div></div>
        <div class="stat-label">Net Profit (MTD)</div>
        <div class="stat-value">${fmtRs(s.net_profit_mtd)}</div>
        <span class="stat-delta up">▲ ${s.net_profit_change_pct}% MoM</span>
      </div>
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title">📈 Cash Flow Forecast</div><div class="section-link">30 days</div></div>
      <div class="card">
        <div class="chart-legend">
          <div class="legend-item"><div class="legend-dot" style="background:#155CE0;"></div>Actual</div>
          <div class="legend-item"><div class="legend-dot" style="background:#10B77F;"></div>Predicted</div>
          <div class="legend-item"><div class="legend-dot" style="background:#F59E0B;"></div>Eid demand spike</div>
        </div>
        <svg viewBox="0 0 320 130" width="100%" height="130">
          <defs><linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#155CE0" stop-opacity="0.22"/>
            <stop offset="100%" stop-color="#155CE0" stop-opacity="0"/>
          </linearGradient></defs>
          <line x1="0" y1="30" x2="320" y2="30" stroke="#E7ECF4" stroke-width="1"/>
          <line x1="0" y1="65" x2="320" y2="65" stroke="#E7ECF4" stroke-width="1"/>
          <line x1="0" y1="100" x2="320" y2="100" stroke="#E7ECF4" stroke-width="1"/>
          <path d="M0,80 L30,74 L60,85 L90,68 L120,72 L150,55" fill="none" stroke="#155CE0" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M0,80 L30,74 L60,85 L90,68 L120,72 L150,55 L150,130 L0,130 Z" fill="url(#areaFill)" stroke="none"/>
          <path d="M150,55 L180,60 L210,40 L240,45 L270,20 L300,10 L320,8" fill="none" stroke="#10B77F" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="150" cy="55" r="4.5" fill="#fff" stroke="#155CE0" stroke-width="2.5"/>
          <circle cx="300" cy="10" r="4" fill="#F59E0B"/>
          <text x="272" y="4" font-size="9" fill="#F59E0B" font-weight="700" font-family="Inter">Eid ↑</text>
        </svg>
        <div class="chart-foot"><span>Today</span><span>+10d</span><span>+20d</span><span>+30d</span></div>
        <div class="chart-note">${escapeHtml(data.cash_flow_forecast.note)}</div>
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title">📦 Inventory Status</div><div class="section-link" data-view="inventory">Manage</div></div>
      <div class="card">
        <div class="inv-row">
          <div class="inv-metric"><div class="n">${data.inventory.total_products}</div><div class="l">Total products</div></div>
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
      <div class="section-head"><div class="section-title">🤝 Customer Credit (Udhaar)</div><div class="section-link" data-view="finance">View all</div></div>
      <div class="card">
        <div class="big-stat">
          <div><div class="n">${fmtRs(data.udhaar.total_receivables)}</div><div class="l">Total receivables</div></div>
          <div class="overdue-badge">${data.udhaar.overdue_count} overdue</div>
        </div>
        ${data.udhaar.customers.map(c => `
          <div class="cust-row">
            <div class="cust-avatar">${initials(c.name)}</div>
            <div class="cust-info"><div class="cust-name">${escapeHtml(c.name)}</div><div class="cust-days">${c.days_overdue} days overdue</div></div>
            <div class="cust-amt">${fmtRs(c.amount)}</div>
          </div>`).join('')}
        <button class="btn-ghost" id="remindersBtn">Send Payment Reminders</button>
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title">🧾 Bills & Expenses</div><div class="section-link" data-view="finance">View all</div></div>
      <div class="card">
        ${data.bills.map(b => `
          <div class="bill-row">
            <div class="bill-icon" style="background:#FFF4E5;">${iconBill()}</div>
            <div style="flex:1;"><div class="bill-name">${escapeHtml(b.name)}</div><div class="bill-due">${escapeHtml(b.type)} · due in ${b.due_in_days} days</div></div>
            <div class="bill-amt">${fmtRs(b.amount)}</div>
          </div>`).join('')}
      </div>
    </div>

    <div>
      <div class="section-head"><div class="section-title">🧠 AI Business Health Breakdown</div></div>
      <div class="card">
        ${Object.entries(data.health_breakdown).map(([k,v]) => `
          <div class="hbar-row">
            <div class="hbar-top"><div class="hbar-label">${labelize(k)}</div><div class="hbar-score" style="color:${barColor(v)};">${v}</div></div>
            <div class="hbar-track"><div class="hbar-fill" style="width:${v}%; background:${barColor(v)};"></div></div>
          </div>`).join('')}
      </div>
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title">✨ AI Insights</div><div class="section-link">See all</div></div>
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
      <div class="section-head"><div class="section-title">🏛️ Government & Financial Opportunities</div></div>
      <div class="elig-banner">
        <div class="elig-ring">
          <svg width="52" height="52" viewBox="0 0 52 52">
            <circle cx="26" cy="26" r="22" fill="none" stroke="rgba(255,255,255,.3)" stroke-width="6"/>
            <circle cx="26" cy="26" r="22" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-dasharray="138.2" stroke-dashoffset="${138.2*(1-data.eligibility.overall_score_pct/100)}"/>
          </svg>
          <div class="pct">${data.eligibility.overall_score_pct}%</div>
        </div>
        <div><div class="t1">Overall Eligibility Score</div><div class="t2">${escapeHtml(data.eligibility.note)}</div></div>
      </div>
    </div>
    <div class="span-full hscroll">
      ${data.opportunities.map(o => `
        <div class="opp-card">
          <div class="opp-head"><div class="opp-icon" style="background:#EFF5FF;">${iconOpp()}</div><div class="opp-title">${escapeHtml(o.title)}</div></div>
          <div class="opp-amt">${escapeHtml(o.amount)}</div>
          <div class="opp-meta">Docs needed<b>${o.docs_needed}</b></div>
          <div class="opp-meta">Approval chance<b>${escapeHtml(o.approval_chance)}</b></div>
          <button class="opp-btn">Apply Now</button>
        </div>`).join('')}
    </div>

    <div class="span-full">
      <div class="section-head"><div class="section-title">🕘 Recent Transactions</div><div class="section-link" data-view="finance">View all</div></div>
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
          const res = await fetch('/api/products/' + btn.dataset.id, { method: 'DELETE' });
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
      const res = await fetch('/api/products', {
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
}

// ==================================================================
// FINANCE VIEW
// ==================================================================
function renderFinanceView(data){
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
              <div class="cust-avatar">${initials(c.name)}</div>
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

  // ---- mark udhaar paid ----
  document.querySelectorAll('.row-mark-paid[data-name]').forEach(btn => {
    btn.addEventListener('click', async () => {
      try{
        const res = await fetch('/api/udhaar/pay', {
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
        const res = await fetch('/api/bills/pay', {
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
      const res = await fetch('/api/transactions', {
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
      const res = await fetch('/api/udhaar', {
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
      const res = await fetch('/api/bills', {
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
      const res = await fetch('/api/profile', {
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
    const res = await fetch('/api/ask', {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body: JSON.stringify({question, lang:'en'})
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
    const res = await fetch('/api/ask', {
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
let currentLanguage = localStorage.getItem(languageKey) || 'en';

function applyLanguage(language){
  currentLanguage = language;
  localStorage.setItem(languageKey, language);
  document.documentElement.lang = language === 'ne' ? 'ne' : 'en';
  const greet = document.querySelector('.greet-label');
  if(greet) greet.textContent = language === 'ne' ? 'नमस्ते 👋' : 'Welcome back 👋';
  if(languageToggle) languageToggle.textContent = language === 'ne' ? 'EN' : 'ने';
}

if(languageToggle){
  languageToggle.addEventListener('click', () => applyLanguage(currentLanguage === 'en' ? 'ne' : 'en'));
}
applyLanguage(currentLanguage);

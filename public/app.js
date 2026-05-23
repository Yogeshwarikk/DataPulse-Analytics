// ── STATE ────────────────────────────────────────────────────────────────────
let token = localStorage.getItem('dp_token');
let currentUser = null;
let currentDataset = null;
let currentPage = 1;
let currentSearch = '';
let currentData = [];
let currentColumns = [];
let mainChart = null;
let annotModalContext = {};

const API = '';

// ── BOOT ─────────────────────────────────────────────────────────────────────
window.onload = async () => {
  if (token) {
    try {
      const me = await apiGet('/api/auth/me');
      bootApp(me);
    } catch { showLogin(); }
  } else { showLogin(); }
};

function showLogin() {
  document.getElementById('loginPage').style.display = 'flex';
  document.getElementById('app').style.display = 'none';
}

function bootApp(user) {
  currentUser = user;
  document.getElementById('loginPage').style.display = 'none';
  document.getElementById('app').style.display = 'flex';
  document.getElementById('sidebarName').textContent = user.name;
  document.getElementById('sidebarRole').textContent = user.role;
  document.getElementById('sidebarAvatar').textContent = user.name.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  if (user.role !== 'admin') document.querySelectorAll('.admin-only').forEach(el => el.style.display = 'none');
  showPage('dashboard');
  loadStats();
  loadRecentDatasets();
}

async function login() {
  const email = document.getElementById('loginEmail').value;
  const pass = document.getElementById('loginPass').value;
  try {
    const res = await apiPost('/api/auth/login', { email, password: pass });
    token = res.token;
    localStorage.setItem('dp_token', token);
    bootApp(res.user);
  } catch (e) {
    const err = document.getElementById('loginError');
    err.style.display = 'block';
    err.textContent = 'Invalid email or password.';
  }
}

document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && document.getElementById('loginPage').style.display !== 'none') login();
});

function logout() {
  token = null;
  localStorage.removeItem('dp_token');
  showLogin();
}

// ── NAVIGATION ───────────────────────────────────────────────────────────────
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  document.getElementById('page-' + name).classList.add('active');
  document.querySelector(`[data-page="${name}"]`).classList.add('active');
  if (name === 'datasets') { loadDatasets(); closeExplorer(); }
  if (name === 'charts') { loadChartDatasets(); loadSavedCharts(); }
  if (name === 'annotations') { loadAnnotDatasets(); }
  if (name === 'users') loadUsers();
}

// ── API HELPERS ───────────────────────────────────────────────────────────────
async function apiGet(url) {
  const res = await fetch(API + url, { headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
async function apiPost(url, body) {
  const res = await fetch(API + url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
async function apiDelete(url) {
  const res = await fetch(API + url, { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}
async function apiPatch(url, body) {
  const res = await fetch(API + url, { method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

// ── DASHBOARD ─────────────────────────────────────────────────────────────────
async function loadStats() {
  const s = await apiGet('/api/stats');
  document.getElementById('stat-datasets').textContent = s.totalDatasets;
  document.getElementById('stat-rows').textContent = s.totalRows.toLocaleString();
  document.getElementById('stat-annotations').textContent = s.totalAnnotations;
  document.getElementById('stat-users').textContent = s.totalUsers;
}

async function loadRecentDatasets() {
  const datasets = await apiGet('/api/datasets');
  const el = document.getElementById('recentDatasets');
  if (!datasets.length) { el.innerHTML = '<p style="color:var(--text2);font-size:13px">No datasets yet. Upload a CSV to get started.</p>'; return; }
  el.innerHTML = datasets.slice(0,5).map(d => `
    <div class="recent-item">
      <div>
        <div class="recent-item-name">${d.name}</div>
        <div class="recent-item-meta">${d.row_count.toLocaleString()} rows · ${d.columns.length} columns · by ${d.uploader_name || 'Unknown'}</div>
      </div>
      <button class="btn-outline sm" onclick="showPage('datasets');setTimeout(()=>openDataset(${d.id},'${escHtml(d.name)}',${d.row_count}),300)">Explore →</button>
    </div>
  `).join('');
}

// ── DATASETS ──────────────────────────────────────────────────────────────────
async function loadDatasets() {
  const datasets = await apiGet('/api/datasets');
  const el = document.getElementById('datasetList');
  if (!datasets.length) { el.innerHTML = '<p style="color:var(--text2);font-size:13px;padding:20px">No datasets yet. Click Upload CSV to import your first dataset.</p>'; return; }
  el.innerHTML = datasets.map(d => `
    <div class="dataset-item">
      <div class="dataset-name">${d.name}</div>
      <div class="dataset-meta">${d.row_count.toLocaleString()} rows · ${d.columns.length} cols</div>
      <div class="dataset-meta" style="margin-top:2px">Uploaded by ${d.uploader_name || 'Unknown'}</div>
      <div class="dataset-actions">
        <button class="btn-primary" style="font-size:12px;padding:6px 12px" onclick="openDataset(${d.id},'${escHtml(d.name)}',${d.row_count})">Explore</button>
        <button class="btn-danger" onclick="deleteDataset(${d.id})">Delete</button>
      </div>
    </div>
  `).join('');
}

async function uploadCSV(input) {
  const file = input.files[0];
  if (!file) return;
  const progress = document.getElementById('uploadProgress');
  const fill = document.getElementById('progressFill');
  const txt = document.getElementById('progressText');
  progress.style.display = 'flex';
  fill.style.width = '30%'; txt.textContent = 'Uploading...';
  const formData = new FormData();
  formData.append('file', file);
  formData.append('name', file.name.replace('.csv',''));
  try {
    fill.style.width = '70%'; txt.textContent = 'Parsing CSV...';
    const res = await fetch(API + '/api/datasets/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + token }, body: formData });
    fill.style.width = '100%'; txt.textContent = 'Done!';
    if (!res.ok) throw new Error('Upload failed');
    setTimeout(() => { progress.style.display = 'none'; fill.style.width='0%'; }, 1000);
    loadDatasets(); loadStats(); loadRecentDatasets();
  } catch (e) { txt.textContent = 'Error: ' + e.message; fill.style.background = 'var(--red)'; }
  input.value = '';
}

async function deleteDataset(id) {
  if (!confirm('Delete this dataset and all its annotations?')) return;
  await apiDelete('/api/datasets/' + id);
  loadDatasets(); loadStats();
}

async function openDataset(id, name, rowCount) {
  currentDataset = { id, name, rowCount };
  currentPage = 1; currentSearch = '';
  document.getElementById('searchInput').value = '';
  document.getElementById('explorerTitle').textContent = name;
  document.getElementById('dataExplorer').style.display = 'block';
  document.getElementById('dataExplorer').scrollIntoView({ behavior: 'smooth' });
  await fetchTableData();
}

function closeExplorer() {
  document.getElementById('dataExplorer').style.display = 'none';
  currentDataset = null;
}

async function fetchTableData() {
  if (!currentDataset) return;
  const params = new URLSearchParams({ page: currentPage, limit: 50, search: currentSearch });
  const res = await apiGet(`/api/datasets/${currentDataset.id}/data?${params}`);
  currentData = res.data;
  currentColumns = res.columns;
  document.getElementById('tableInfo').textContent = `${res.total.toLocaleString()} rows`;
  document.getElementById('pageInfo').textContent = `Page ${currentPage}`;
  document.getElementById('explorerSub').textContent = `${currentColumns.length} columns · ${res.total.toLocaleString()} rows`;

  const thead = document.getElementById('dataTableHead');
  const tbody = document.getElementById('dataTableBody');
  thead.innerHTML = '<tr>' + currentColumns.map(c => `<th>${c}</th>`).join('') + '<th>Note</th></tr>';
  tbody.innerHTML = res.data.map((row, i) =>
    '<tr>' + currentColumns.map(c => `<td title="${escHtml(String(row[c]||''))}">${escHtml(String(row[c]||''))}</td>`).join('') +
    `<td><button class="annotate-btn" onclick="openAnnotModal(${currentDataset.id},${(currentPage-1)*50+i},'Row ${(currentPage-1)*50+i+1}')">+ note</button></td></tr>`
  ).join('');
}

function searchData() {
  currentSearch = document.getElementById('searchInput').value;
  currentPage = 1;
  fetchTableData();
}
function nextPage() { currentPage++; fetchTableData(); }
function prevPage() { if (currentPage > 1) { currentPage--; fetchTableData(); } }

// ── EXPORT ────────────────────────────────────────────────────────────────────
async function exportCSV() {
  if (!currentDataset) return;
  const res = await apiGet(`/api/datasets/${currentDataset.id}/data?page=1&limit=999999`);
  const cols = res.columns;
  const rows = [cols.join(','), ...res.data.map(r => cols.map(c => `"${String(r[c]||'').replace(/"/g,'""')}"`).join(','))];
  downloadFile(rows.join('\n'), currentDataset.name + '.csv', 'text/csv');
}

async function exportPDF() {
  if (!currentDataset) return;
  const res = await apiGet(`/api/datasets/${currentDataset.id}/data?page=1&limit=100`);
  const cols = res.columns;
  const html = `<html><head><title>${currentDataset.name}</title><style>body{font-family:sans-serif;padding:20px}h1{font-size:18px;margin-bottom:12px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ddd;padding:6px 10px;font-size:12px;text-align:left}th{background:#f5f5f5}</style></head><body><h1>${currentDataset.name}</h1><p style="color:#666;font-size:12px;margin-bottom:16px">Exported on ${new Date().toLocaleString()} · Showing first 100 rows</p><table><thead><tr>${cols.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${res.data.map(r=>`<tr>${cols.map(c=>`<td>${r[c]||''}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`;
  const w = window.open('', '_blank');
  w.document.write(html);
  w.document.close();
  w.print();
}

function downloadFile(content, filename, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}

// ── CHARTS ────────────────────────────────────────────────────────────────────
async function loadChartDatasets() {
  const datasets = await apiGet('/api/datasets');
  const sel = document.getElementById('chartDataset');
  sel.innerHTML = '<option value="">Select dataset...</option>' + datasets.map(d => `<option value="${d.id}" data-cols='${JSON.stringify(d.columns)}'>${d.name}</option>`).join('');
}

function loadChartColumns() {
  const sel = document.getElementById('chartDataset');
  const opt = sel.selectedOptions[0];
  const cols = opt ? JSON.parse(opt.dataset.cols || '[]') : [];
  ['chartX','chartY'].forEach(id => {
    document.getElementById(id).innerHTML = '<option value="">Select column...</option>' + cols.map(c=>`<option value="${c}">${c}</option>`).join('');
  });
}

async function generateChart() {
  const dsId = document.getElementById('chartDataset').value;
  const type = document.getElementById('chartType').value;
  const xCol = document.getElementById('chartX').value;
  const yCol = document.getElementById('chartY').value;
  if (!dsId || !xCol) { alert('Select dataset and X column.'); return; }

  const res = await apiGet(`/api/datasets/${dsId}/data?page=1&limit=500`);
  const data = res.data;
  const labels = data.map(r => String(r[xCol] || ''));

  let datasets = [];
  const COLORS = ['#4ade80','#60a5fa','#f472b6','#fb923c','#a78bfa'];
  if (yCol) {
    const vals = data.map(r => parseFloat(r[yCol]) || 0);
    datasets = [{ label: yCol, data: type === 'scatter' ? data.map(r=>({x:parseFloat(r[xCol])||0,y:parseFloat(r[yCol])||0})) : vals, backgroundColor: COLORS, borderColor: COLORS[0], fill: false, tension: 0.4, borderWidth: 2, pointRadius: 3 }];
  }

  if (mainChart) mainChart.destroy();
  Chart.defaults.color = '#7b8099';
  mainChart = new Chart(document.getElementById('mainChart'), {
    type,
    data: type === 'scatter' ? { datasets } : { labels, datasets },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: type === 'pie' || type === 'doughnut' } },
      scales: (type === 'pie' || type === 'doughnut') ? {} : {
        x: { grid: { color: 'rgba(255,255,255,0.05)' }, border: { display: false } },
        y: { grid: { color: 'rgba(255,255,255,0.05)' }, border: { display: false } }
      }
    }
  });
}

async function saveChart() {
  const dsId = document.getElementById('chartDataset').value;
  const title = document.getElementById('chartTitle').value || 'Untitled Chart';
  const config = { type: document.getElementById('chartType').value, xCol: document.getElementById('chartX').value, yCol: document.getElementById('chartY').value };
  if (!dsId) { alert('Select a dataset first.'); return; }
  await apiPost('/api/charts', { dataset_id: dsId, title, config });
  loadSavedCharts();
}

async function loadSavedCharts() {
  const charts = await apiGet('/api/charts');
  const el = document.getElementById('savedChartsList');
  if (!charts.length) { el.innerHTML = '<p style="color:var(--text2);font-size:13px">No saved charts yet.</p>'; return; }
  el.innerHTML = charts.map(c => `
    <div class="recent-item">
      <div>
        <div class="recent-item-name">${c.title}</div>
        <div class="recent-item-meta">${c.config.type} · ${c.config.xCol} vs ${c.config.yCol || '—'} · by ${c.creator || 'Unknown'}</div>
      </div>
      <button class="btn-danger" onclick="deleteChart(${c.id})">Delete</button>
    </div>
  `).join('');
}

async function deleteChart(id) {
  await apiDelete('/api/charts/' + id);
  loadSavedCharts();
}

// ── ANNOTATIONS ───────────────────────────────────────────────────────────────
async function loadAnnotDatasets() {
  const datasets = await apiGet('/api/datasets');
  const sel = document.getElementById('annotDataset');
  sel.innerHTML = '<option value="">Select dataset...</option>' + datasets.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
}

async function loadAnnotations() {
  const dsId = document.getElementById('annotDataset').value;
  const el = document.getElementById('annotationsList');
  if (!dsId) { el.innerHTML = 'Select a dataset to view annotations.'; return; }
  const annotations = await apiGet('/api/annotations/' + dsId);
  if (!annotations.length) { el.innerHTML = '<p style="color:var(--text2);font-size:13px">No annotations yet.</p>'; return; }
  el.innerHTML = annotations.map(a => `
    <div class="annotation-item">
      <div>
        <div class="annotation-body">${escHtml(a.comment)}</div>
        <div class="annotation-meta">by ${a.author || 'Unknown'} · Row ${a.row_index !== null ? a.row_index : '—'} · ${new Date(a.created_at).toLocaleString()}</div>
      </div>
      ${a.created_by === currentUser.id || currentUser.role === 'admin' ? `<button class="btn-danger" onclick="deleteAnnotation(${a.id})">Delete</button>` : ''}
    </div>
  `).join('');
}

async function addAnnotation() {
  const dsId = document.getElementById('annotDataset').value;
  const comment = document.getElementById('annotComment').value.trim();
  if (!dsId || !comment) { alert('Select dataset and write a comment.'); return; }
  await apiPost('/api/annotations', { dataset_id: dsId, comment, row_index: null, column_name: null });
  document.getElementById('annotComment').value = '';
  loadAnnotations();
}

async function deleteAnnotation(id) {
  await apiDelete('/api/annotations/' + id);
  const dsId = document.getElementById('annotDataset').value;
  if (dsId) loadAnnotations();
}

// Table annotation modal
function openAnnotModal(dsId, rowIdx, label) {
  annotModalContext = { dsId, rowIdx };
  document.getElementById('annotModalContext').textContent = label;
  document.getElementById('annotModalText').value = '';
  document.getElementById('annotModal').style.display = 'flex';
}
function closeAnnotModal() { document.getElementById('annotModal').style.display = 'none'; }
async function submitAnnotationFromModal() {
  const comment = document.getElementById('annotModalText').value.trim();
  if (!comment) return;
  await apiPost('/api/annotations', { dataset_id: annotModalContext.dsId, row_index: annotModalContext.rowIdx, comment, column_name: null });
  closeAnnotModal();
}

// ── USERS ─────────────────────────────────────────────────────────────────────
async function loadUsers() {
  const users = await apiGet('/api/users');
  const tbody = document.getElementById('userTableBody');
  tbody.innerHTML = users.map(u => `
    <tr>
      <td>${u.name}</td>
      <td style="color:var(--text2)">${u.email}</td>
      <td><span class="badge badge-${u.role}">${u.role}</span></td>
      <td style="color:var(--text2);font-size:12px">${new Date(u.created_at).toLocaleDateString()}</td>
      <td style="display:flex;gap:6px">
        ${u.id !== currentUser.id ? `
          <select onchange="changeRole(${u.id},this.value)" style="background:var(--bg3);border:1px solid var(--border);color:var(--text);padding:4px 8px;border-radius:6px;font-size:12px">
            <option ${u.role==='analyst'?'selected':''} value="analyst">Analyst</option>
            <option ${u.role==='admin'?'selected':''} value="admin">Admin</option>
          </select>
          <button class="btn-danger" onclick="deleteUser(${u.id})">Remove</button>
        ` : '<span style="color:var(--text2);font-size:12px">You</span>'}
      </td>
    </tr>
  `).join('');
}

function showAddUser() {
  document.getElementById('addUserForm').style.display = 'block';
}

async function createUser() {
  const name = document.getElementById('newName').value.trim();
  const email = document.getElementById('newEmail').value.trim();
  const password = document.getElementById('newPass').value;
  const role = document.getElementById('newRole').value;
  if (!name || !email || !password) { alert('Fill all fields.'); return; }
  try {
    await apiPost('/api/auth/register', { name, email, password, role });
    document.getElementById('addUserForm').style.display = 'none';
    ['newName','newEmail','newPass'].forEach(id => document.getElementById(id).value = '');
    loadUsers();
  } catch (e) { alert('Error: ' + e.message); }
}

async function deleteUser(id) {
  if (!confirm('Remove this user?')) return;
  await apiDelete('/api/users/' + id);
  loadUsers();
}

async function changeRole(id, role) {
  await apiPatch('/api/users/' + id + '/role', { role });
  loadUsers();
}

// ── UTILS ─────────────────────────────────────────────────────────────────────
function escHtml(str) {
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

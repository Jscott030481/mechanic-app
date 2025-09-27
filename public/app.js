// public/app.js

// -------------------- Config --------------------
const REGIONS = ["OKC", "ATX", "Tulsa"];

// Auto-purge the original demo seed once (recognizes the seed names/titles and "@company.com")
const PURGE_DEMO_ON_FIRST_LOAD = true;

// Demo identifiers (match your original seed)
const DEMO = {
  mechanicNames: ["John Smith", "Sarah Johnson", "Mike Wilson"],
  apprenticeNames: ["Tom Brown", "Lisa Davis", "Alex Miller"],
  jobTitles: ["Engine Overhaul", "Brake System"],
  repairTitles: ["Oil Leak Fix", "AC Repair"],
  emailDomain: "@company.com",
};

// -------------------- Global State --------------------
let currentRegion = "OKC";
let regionData = { mechanics: [], apprentices: [], jobs: [], repairs: [] };
let currentAssignmentData = null; // {mode:"assign"|"unassign", type:"job"|"repair"|"apprentice", id:number}

// -------------------- DOM Helpers --------------------
const $  = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

function escapeHTML(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function showStatus(message, type = "info") {
  const el = $("#statusMessage");
  if (!el) return;
  el.textContent = message;
  el.className = `status-message ${type} show`;
  setTimeout(() => el.classList.remove("show"), 3500);
}

async function fetchJSON(url, opts = {}) {
  const res = await fetch(url, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  let body = null;
  try { body = await res.json(); } catch {}
  if (!res.ok) {
    const msg = (body && (body.error || body.message)) || res.statusText;
    throw new Error(msg);
  }
  return body;
}

// -------------------- Region + Tabs --------------------
function getRegionFullName(r) {
  return ({ OKC: "Oklahoma City (OKC)", ATX: "Austin (ATX)", Tulsa: "Tulsa" }[r]) || r;
}

async function loadRegionData() {
  try {
    const data = await fetchJSON(`/api/data/${encodeURIComponent(currentRegion)}`);
    regionData = data;
    $("#currentRegion").textContent = getRegionFullName(currentRegion);
    renderCurrentTab();
  } catch (e) {
    console.error(e);
    showStatus(`Failed to load: ${e.message}`, "error");
  }
}

function switchRegion(region) {
  currentRegion = region;
  loadRegionData();
}

function showTab(tabName) {
  $$(".tab-panel").forEach((p) => p.classList.remove("active"));
  const panel = document.getElementById(tabName);
  if (panel) panel.classList.add("active");

  $$(".tab-button").forEach((b) => b.classList.remove("active"));
  const btn = document.querySelector(`.tab-button[onclick*="${tabName}"]`);
  if (btn) btn.classList.add("active");

  renderTabContent(tabName);
}

function renderCurrentTab() {
  const active = document.querySelector(".tab-panel.active");
  renderTabContent(active ? active.id : "jobs");
}

function renderTabContent(tabName) {
  const container = document.getElementById(`${tabName}-content`);
  let content = '';

  switch (tabName) {
    case 'jobs':
      content = renderJobs();
      break;
    case 'repairs':
      content = renderRepairs();
      break;
    case 'mechanics':
      content = renderMechanics();
      break;
    case 'apprentices':
      content = renderApprentices();
      break;
    case 'notifications':
      // async render
      container.innerHTML = '<div class="empty-state">Loading…</div>';
      refreshNotifications();
      return; // important: we already handled rendering
  }

  container.innerHTML = content;
}

// -------------------- Renderers --------------------
function renderJobs() {
  if (!regionData.jobs?.length) {
    return `<div class="empty-state">No jobs found for this region</div>`;
  }
  return regionData.jobs.map(job => {
    const names = (job.mechanics || [])
      .map(id => regionData.mechanics.find(m => m.id === id)?.name)
      .filter(Boolean).join(", ") || "None";

    return `
      <div class="card">
        <div class="card-header">
          <h4>${escapeHTML(job.title)}</h4>
          <span class="status ${job.mechanics?.length ? "status-assigned" : "status-open"}">
            ${job.mechanics?.length ? "Assigned" : "Open"}
          </span>
        </div>
        <div class="card-body">
          <p>${escapeHTML(job.description || "")}</p>
          <div class="assigned-info">
            <strong>Assigned Mechanics:</strong> ${escapeHTML(names)}
          </div>
        </div>
        <div class="card-actions">
          <button class="btn btn-secondary" onclick="showAssignMechanicModal('job', ${job.id})">
            <i class="fas fa-user-plus"></i> Assign Mechanic
          </button>
          ${job.mechanics?.length ? `
            <button class="btn btn-outline" onclick="showUnassignMechanicModal('job', ${job.id})">
              <i class="fas fa-user-minus"></i> Remove Mechanic
            </button>` : ''}
          <button class="btn btn-outline" onclick="deleteJob(${job.id})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function renderRepairs() {
  if (!regionData.repairs?.length) {
    return `<div class="empty-state">No repairs found for this region</div>`;
  }
  return regionData.repairs.map(rep => {
    const names = (rep.mechanics || [])
      .map(id => regionData.mechanics.find(m => m.id === id)?.name)
      .filter(Boolean).join(", ") || "None";

    return `
      <div class="card">
        <div class="card-header">
          <h4>${escapeHTML(rep.title)}</h4>
          <span class="status ${rep.mechanics?.length ? "status-assigned" : "status-open"}">
            ${rep.mechanics?.length ? "Assigned" : "Open"}
          </span>
        </div>
        <div class="card-body">
          <p>${escapeHTML(rep.description || "")}</p>
          <div class="assigned-info">
            <strong>Assigned Mechanics:</strong> ${escapeHTML(names)}
          </div>
        </div>
        <div class="card-actions">
          <button class="btn btn-secondary" onclick="showAssignMechanicModal('repair', ${rep.id})">
            <i class="fas fa-user-plus"></i> Assign Mechanic
          </button>
          ${rep.mechanics?.length ? `
            <button class="btn btn-outline" onclick="showUnassignMechanicModal('repair', ${rep.id})">
              <i class="fas fa-user-minus"></i> Remove Mechanic
            </button>` : ''}
          <button class="btn btn-outline" onclick="deleteRepair(${rep.id})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function renderMechanics() {
  if (!regionData.mechanics?.length) {
    return `<div class="empty-state">No mechanics found for this region</div>`;
  }
  return regionData.mechanics.map(m => {
    const apNames = (m.apprentices || [])
      .map(id => regionData.apprentices.find(a => a.id === id)?.name)
      .filter(Boolean).join(", ") || "None";

    return `
      <div class="card">
        <div class="card-header"><h4><i class="fas fa-user-tie"></i> ${escapeHTML(m.name)}</h4></div>
        <div class="card-body">
          <p><strong>Email:</strong> ${escapeHTML(m.email || "n/a")}</p>
          <div class="assigned-info"><strong>Apprentices:</strong> ${escapeHTML(apNames)}</div>
        </div>
        <div class="card-actions">
          <button class="btn btn-outline" onclick="deleteMechanic(${m.id})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join("");
}

function renderApprentices() {
  if (!regionData.apprentices?.length) {
    return `<div class="empty-state">No apprentices found for this region</div>`;
  }
  return regionData.apprentices.map(a => {
    const mech = a.mechanicId && regionData.mechanics.find(m => m.id === a.mechanicId);
    const assigned = !!mech;

    return `
      <div class="card">
        <div class="card-header">
          <h4><i class="fas fa-user-graduate"></i> ${escapeHTML(a.name)}</h4>
          <span class="status ${assigned ? "status-assigned" : "status-unassigned"}">
            ${assigned ? "Assigned" : "Unassigned"}
          </span>
        </div>
        <div class="card-body">
          <p><strong>Email:</strong> ${escapeHTML(a.email || "n/a")}</p>
          <div class="assigned-info"><strong>Assigned to:</strong> ${escapeHTML(mech ? mech.name : "None")}</div>
        </div>
        <div class="card-actions">
          <button class="btn btn-secondary" onclick="showAssignApprenticeModal(${a.id})">
            <i class="fas fa-user-plus"></i> ${assigned ? "Reassign" : "Assign"}
          </button>
          ${assigned ? `
            <button class="btn btn-outline" onclick="unassignApprentice(${a.id})">
              <i class="fas fa-user-minus"></i> Unassign
            </button>` : ''}
          <button class="btn btn-outline" onclick="deleteApprentice(${a.id})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join("");
}
// ---------- Notifications Tab ----------
function escapeHtml(s){return String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');}
function formatDateTime(iso){try{return new Date(iso).toLocaleString();}catch{return iso||'';}}

async function fetchNotifications(){
  const res = await fetch('/api/notifications', { headers: { 'Accept':'application/json' }});
  if(!res.ok) throw new Error('Failed to load notifications');
  return res.json();
}

function renderNotifications(list){
  if (!list || list.length === 0) {
    return '<div class="empty-state">No notifications yet</div>';
  }

  return list.map(n => {
    const id         = Number(n.id);
    const accepted   = !!n.accepted_at;
    const statusCls  = accepted ? 'status-assigned' : 'status-open';
    const statusTxt  = accepted ? 'Accepted' : 'Sent';
    const created    = formatDateTime(n.created_at);
    const acceptedAt = n.accepted_at ? formatDateTime(n.accepted_at) : null;
    const acceptUrl  = `${location.origin}/notify/${n.token}`;
    const m          = (n.meta && typeof n.meta === 'object') ? n.meta : {};

    // Friendly context line
    let contextLabel = '';
    if (m.jobTitle)        contextLabel = `Job: ${m.jobTitle}${m.jobId ? ' (#'+m.jobId+')' : ''}`;
    else if (m.repairTitle)contextLabel = `Repair: ${m.repairTitle}${m.repairId ? ' (#'+m.repairId+')' : ''}`;
    else if (m.apprenticeName || m.mechanicName)
                           contextLabel = `Apprentice: ${m.apprenticeName ?? ''} | Mechanic: ${m.mechanicName ?? ''}`;
    else if (m.kind)       contextLabel = `Type: ${m.kind}`;

    // Fallback meta string if needed
    const metaBits = (!contextLabel && m) ? Object.entries(m).map(([k,v])=>`${k}: ${v}`).join(', ') : '';

    return `
      <div class="card">
        <div class="card-header">
          <h4><i class="fas fa-envelope-open-text"></i> ${escapeHtml(n.subject || '(no subject)')}</h4>
          <span class="status ${statusCls}">${statusTxt}</span>
        </div>
        <div class="card-body">
          <p><strong>To:</strong> ${escapeHtml(n.to)}</p>
          <p><strong>Created:</strong> ${created}</p>
          ${acceptedAt ? `<p><strong>Accepted:</strong> ${acceptedAt}</p>` : ''}
          ${contextLabel ? `<div class="assigned-info"><strong>Context:</strong> ${escapeHtml(contextLabel)}</div>` : ''}
          ${(!contextLabel && metaBits) ? `<div class="assigned-info"><strong>Meta:</strong> ${escapeHtml(metaBits)}</div>` : ''}
          <div class="assigned-info"><strong>Accept Link:</strong> <a href="${acceptUrl}" target="_blank">${acceptUrl}</a></div>
        </div>
        <div class="card-actions">
          <button type="button" class="btn btn-outline" onclick="deleteNotification(${id})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join('');
}

async function refreshNotifications(){
  try{
    const container = document.getElementById('notifications-content');
    container.innerHTML = '<div class="empty-state">Loading…</div>';
    const list = await fetchNotifications();
    container.innerHTML = renderNotifications(list);
    showStatus(`Loaded ${list.length} notifications`, 'success');
  }catch(err){
    console.error('Notifications load error:', err);
    showStatus(err.message || 'Error loading notifications', 'error');
  }
}

async function deleteNotification(id){
  try{
    console.log('[UI] deleteNotification', id);
    const res  = await fetch(`/api/notification/${id}`, {
      method: 'DELETE',
      headers: { 'Accept':'application/json' }
    });
    const json = await res.json().catch(()=> ({}));
    if(!res.ok) throw new Error(json.error || `Failed to delete notification #${id}`);
    showStatus(`Deleted notification #${id}`, 'success');
    refreshNotifications();
  }catch(err){
    console.error(err);
    showStatus(err.message || 'Delete failed', 'error');
  }
}

async function clearNotifications(scope){ // 'accepted' | 'sent' | 'all'
  try{
    console.log('[UI] clearNotifications', scope);
    const q   = scope ? `?status=${encodeURIComponent(scope)}` : '';
    const res = await fetch(`/api/notifications${q}`, {
      method: 'DELETE',
      headers: { 'Accept':'application/json' }
    });
    const json = await res.json().catch(()=> ({}));
    if(!res.ok) throw new Error(json.error || 'Clear failed');
    showStatus(`Cleared ${json.deleted || 0} ${json.status} notifications`, 'success');
    refreshNotifications();
  }catch(err){
    console.error(err);
    showStatus(err.message || 'Clear failed', 'error');
  }
}

// -------------------- Modals --------------------
function showAddModal() {
  $("#addModal").style.display = "block";
  updateAddForm();
}
function hideAddModal() {
  $("#addModal").style.display = "none";
  $("#addForm").reset();
}
function updateAddForm() {
  const type = $("#itemType").value;
  const emailGroup = $("#emailGroup");
  const descGroup  = $("#descriptionGroup");
  const nameLabel  = document.querySelector('label[for="itemName"]');
  if (type === "mechanic" || type === "apprentice") {
    emailGroup.style.display = "block";
    descGroup.style.display  = "none";
    nameLabel.textContent = "Name:";
    $("#itemEmail").required = true;
  } else {
    emailGroup.style.display = "none";
    descGroup.style.display  = "block";
    nameLabel.textContent = "Title:";
    $("#itemEmail").required = false;
  }
}

function showAssignMechanicModal(type, id) {
  currentAssignmentData = { mode: "assign", type, id };
  $("#assignModalTitle").textContent = type === "job" ? "Assign Mechanic to Job" : "Assign Mechanic to Repair";
  $("#assignLabel").textContent = "Select Mechanic:";
  $("#assignSelect").innerHTML = regionData.mechanics
    .map(m => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join("");
  $("#assignModal").style.display = "block";
}

function showUnassignMechanicModal(type, id) {
  const assignedIds = (type === "job"
    ? regionData.jobs.find(j => j.id === id)?.mechanics
    : regionData.repairs.find(r => r.id === id)?.mechanics) || [];
  if (!assignedIds.length) return showStatus("No mechanics to unassign.", "info");

  currentAssignmentData = { mode: "unassign", type, id };
  $("#assignModalTitle").textContent = type === "job" ? "Unassign Mechanic from Job" : "Unassign Mechanic from Repair";
  $("#assignLabel").textContent = "Select Mechanic:";
  $("#assignSelect").innerHTML = assignedIds.map(mid => {
    const m = regionData.mechanics.find(x => x.id === mid);
    return m ? `<option value="${m.id}">${escapeHTML(m.name)}</option>` : "";
  }).join("");
  $("#assignModal").style.display = "block";
}

function showAssignApprenticeModal(apprenticeId) {
  currentAssignmentData = { mode: "assign", type: "apprentice", id: apprenticeId };
  $("#assignModalTitle").textContent = "Assign Apprentice to Mechanic";
  $("#assignLabel").textContent = "Select Mechanic:";
  $("#assignSelect").innerHTML = regionData.mechanics
    .map(m => `<option value="${m.id}">${escapeHTML(m.name)}</option>`).join("");
  $("#assignModal").style.display = "block";
}
function hideAssignModal() {
  $("#assignModal").style.display = "none";
  $("#assignForm").reset();
  currentAssignmentData = null;
}

// Click-outside to close
window.addEventListener("click", (e) => {
  if (e.target === $("#addModal")) hideAddModal();
  if (e.target === $("#assignModal")) hideAssignModal();
});

// -------------------- Form Handlers --------------------
$("#addForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  const type = $("#itemType").value;
  const name = $("#itemName").value.trim();
  const email = $("#itemEmail").value.trim();
  const description = $("#itemDescription").value.trim();

  try {
    if (type === "mechanic") {
      await fetchJSON("/api/add-mechanic", { method: "POST", body: JSON.stringify({ name, email, region: currentRegion }) });
    } else if (type === "apprentice") {
      await fetchJSON("/api/add-apprentice", { method: "POST", body: JSON.stringify({ name, email, region: currentRegion }) });
    } else if (type === "job") {
      await fetchJSON("/api/add-job", { method: "POST", body: JSON.stringify({ title: name, description, region: currentRegion }) });
    } else if (type === "repair") {
      await fetchJSON("/api/add-repair", { method: "POST", body: JSON.stringify({ title: name, description, region: currentRegion }) });
    }
    hideAddModal();
    await loadRegionData();
    showStatus(`Added new ${type}.`, "success");
  } catch (err) {
    showStatus(`Failed to add ${type}: ${err.message}`, "error");
  }
});

$("#assignForm")?.addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!currentAssignmentData) return;
  const mechanicId = Number($("#assignSelect").value);

  try {
    if (currentAssignmentData.mode === "assign") {
      if (currentAssignmentData.type === "job") {
        await fetchJSON("/api/assign-mechanic-job", { method: "POST", body: JSON.stringify({ mechanicId, jobId: currentAssignmentData.id }) });
      } else if (currentAssignmentData.type === "repair") {
        await fetchJSON("/api/assign-mechanic-repair", { method: "POST", body: JSON.stringify({ mechanicId, repairId: currentAssignmentData.id }) });
      } else if (currentAssignmentData.type === "apprentice") {
        await fetchJSON("/api/assign-apprentice", { method: "POST", body: JSON.stringify({ apprenticeId: currentAssignmentData.id, mechanicId }) });
      }
    } else {
      if (currentAssignmentData.type === "job") {
        await fetchJSON("/api/unassign-mechanic-job", { method: "POST", body: JSON.stringify({ mechanicId, jobId: currentAssignmentData.id }) });
      } else if (currentAssignmentData.type === "repair") {
        await fetchJSON("/api/unassign-mechanic-repair", { method: "POST", body: JSON.stringify({ mechanicId, repairId: currentAssignmentData.id }) });
      }
    }
    hideAssignModal();
    await loadRegionData();
    showStatus("Saved.", "success");
  } catch (err) {
    showStatus(`Failed: ${err.message}`, "error");
  }
});

async function unassignApprentice(apprenticeId) {
  try {
    await fetchJSON("/api/unassign-apprentice", { method: "POST", body: JSON.stringify({ apprenticeId }) });
    await loadRegionData();
    showStatus("Apprentice unassigned.", "success");
  } catch (e) {
    showStatus(`Failed to unassign: ${e.message}`, "error");
  }
}

// -------------------- Delete with confirmations --------------------
async function deleteJob(id) {
  if (!confirm('Delete this job? This cannot be undone.')) return;
  try {
    await fetchJSON(`/api/job/${id}`, { method: 'DELETE' });
    await loadRegionData();
    showStatus('Job deleted.', 'success');
  } catch (e) {
    showStatus(`Failed to delete job: ${e.message}`, 'error');
  }
}
async function deleteRepair(id) {
  if (!confirm('Delete this repair? This cannot be undone.')) return;
  try {
    await fetchJSON(`/api/repair/${id}`, { method: 'DELETE' });
    await loadRegionData();
    showStatus('Repair deleted.', 'success');
  } catch (e) {
    showStatus(`Failed to delete repair: ${e.message}`, 'error');
  }
}
async function deleteMechanic(id) {
  if (!confirm('Delete this mechanic? Apprentices will be unassigned and job/repair assignments removed.')) return;
  try {
    await fetchJSON(`/api/mechanic/${id}`, { method: 'DELETE' });
    await loadRegionData();
    showStatus('Mechanic deleted.', 'success');
  } catch (e) {
    showStatus(`Failed to delete mechanic: ${e.message}`, 'error');
  }
}
async function deleteApprentice(id) {
  if (!confirm('Delete this apprentice? This cannot be undone.')) return;
  try {
    await fetchJSON(`/api/apprentice/${id}`, { method: 'DELETE' });
    await loadRegionData();
    showStatus('Apprentice deleted.', 'success');
  } catch (e) {
    showStatus(`Failed to delete apprentice: ${e.message}`, 'error');
  }
}

// -------------------- One-time demo purge --------------------
async function purgeDemoDataOnce() {
  if (!PURGE_DEMO_ON_FIRST_LOAD) return;
  if (localStorage.getItem("demoPurged") === "1") return;

  try {
    // Gather items from all regions
    const all = { jobs: [], repairs: [], mechanics: [], apprentices: [] };
    for (const r of REGIONS) {
      const d = await fetchJSON(`/api/data/${encodeURIComponent(r)}`);
      all.jobs.push(...(d.jobs || []));
      all.repairs.push(...(d.repairs || []));
      all.mechanics.push(...(d.mechanics || []));
      all.apprentices.push(...(d.apprentices || []));
    }

    // Match original seed entries
    const isDemoEmail = (e) => typeof e === "string" && e.includes(DEMO.emailDomain);
    const demoJobs = all.jobs.filter(j => DEMO.jobTitles.includes(j.title));
    const demoRepairs = all.repairs.filter(r => DEMO.repairTitles.includes(r.title));
    const demoMechs = all.mechanics.filter(m => DEMO.mechanicNames.includes(m.name) || isDemoEmail(m.email));
    const demoApprs = all.apprentices.filter(a => DEMO.apprenticeNames.includes(a.name) || isDemoEmail(a.email));

    // If nothing to purge, mark done and exit
    if (!(demoJobs.length || demoRepairs.length || demoMechs.length || demoApprs.length)) {
      localStorage.setItem("demoPurged", "1");
      return;
    }

    // Delete in safe order: apprentices -> jobs/repairs -> mechanics
    for (const a of demoApprs) {
      try { await fetchJSON(`/api/apprentice/${a.id}`, { method: "DELETE" }); } catch {}
    }
    for (const j of demoJobs) {
      try { await fetchJSON(`/api/job/${j.id}`, { method: "DELETE" }); } catch {}
    }
    for (const r of demoRepairs) {
      try { await fetchJSON(`/api/repair/${r.id}`, { method: "DELETE" }); } catch {}
    }
    for (const m of demoMechs) {
      try { await fetchJSON(`/api/mechanic/${m.id}`, { method: "DELETE" }); } catch {}
    }

    localStorage.setItem("demoPurged", "1");
    showStatus("Removed demo data.", "success");
  } catch (err) {
    console.warn("Demo purge skipped:", err?.message || err);
  }
}

// -------------------- Expose functions for inline handlers --------------------
window.switchRegion = switchRegion;
window.showTab = showTab;
window.showAddModal = showAddModal;
window.hideAddModal = hideAddModal;
window.updateAddForm = updateAddForm;
window.showAssignMechanicModal = showAssignMechanicModal;
window.showUnassignMechanicModal = showUnassignMechanicModal;
window.showAssignApprenticeModal = showAssignApprenticeModal;
window.hideAssignModal = hideAssignModal;
window.unassignApprentice = unassignApprentice;
window.deleteJob = deleteJob;
window.deleteRepair = deleteRepair;
window.deleteMechanic = deleteMechanic;
window.deleteApprentice = deleteApprentice;

// -------------------- Init --------------------
document.addEventListener("DOMContentLoaded", async () => {
  await purgeDemoDataOnce();
  await loadRegionData();
});
// expose handlers globally for inline onclicks
window.refreshNotifications = refreshNotifications;
window.deleteNotification   = deleteNotification;
window.clearNotifications   = clearNotifications;

// Global variables
let currentRegion = 'OKC';
let regionData = {};
let currentAssignmentData = {};

// Initialize the application
document.addEventListener('DOMContentLoaded', function() {
    loadRegionData();
    
    // Form event listeners
    document.getElementById('addForm').addEventListener('submit', handleAddItem);
    document.getElementById('assignForm').addEventListener('submit', handleAssignment);
});

// Load data for the current region
async function loadRegionData() {
    try {
        const response = await fetch(`/api/data/${currentRegion}`);
        regionData = await response.json();
        renderCurrentTab();
        showStatus('Data loaded successfully', 'success');
    } catch (error) {
        console.error('Error loading data:', error);
        showStatus('Error loading data', 'error');
    }
}
async function deleteNotification(id){
  try{
    const res  = await fetch(`/api/notification/${id}`, { method: 'DELETE' });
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
    const q   = scope ? `?status=${encodeURIComponent(scope)}` : '';
    const res = await fetch(`/api/notifications${q}`, { method: 'DELETE' });
    const json = await res.json().catch(()=> ({}));
    if(!res.ok) throw new Error(json.error || 'Clear failed');
    showStatus(`Cleared ${json.deleted || 0} ${json.status} notifications`, 'success');
    refreshNotifications();
  }catch(err){
    console.error(err);
    showStatus(err.message || 'Clear failed', 'error');
  }
}

// Switch between regions
function switchRegion(region) {
    currentRegion = region;
    document.getElementById('currentRegion').textContent = getRegionFullName(region);
    loadRegionData();
}

// Get full region name
function getRegionFullName(region) {
    const regionNames = {
        'OKC': 'Oklahoma City (OKC)',
        'ATX': 'Austin (ATX)',
        'Tulsa': 'Tulsa'
    };
    return regionNames[region] || region;
}

// Tab functionality
function showTab(tabName) {
    // Hide all tabs
    const tabs = document.querySelectorAll('.tab-panel');
    tabs.forEach(tab => tab.classList.remove('active'));
    
    const tabButtons = document.querySelectorAll('.tab-button');
    tabButtons.forEach(button => button.classList.remove('active'));
    
    // Show selected tab
    document.getElementById(tabName).classList.add('active');
    event.target.classList.add('active');
    
    // Render content for the active tab
    renderTabContent(tabName);
}

// Render content for the current tab
function renderCurrentTab() {
    const activeTab = document.querySelector('.tab-panel.active');
    if (activeTab) {
        renderTabContent(activeTab.id);
    }
}

// Render content based on tab
function renderTabContent(tabName) {
    const container = document.getElementById(`${tabName}-content`);
    let content = '';
    
    switch(tabName) {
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
    }
    
    container.innerHTML = content;
}

// Render jobs
function renderJobs() {
    if (!regionData.jobs || regionData.jobs.length === 0) {
        return '<div class="empty-state">No jobs found for this region</div>';
    }
    
    return regionData.jobs.map(job => {
        const assignedMechanics = job.mechanics.map(mechanicId => {
            const mechanic = regionData.mechanics.find(m => m.id === mechanicId);
            return mechanic ? mechanic.name : 'Unknown';
        }).join(', ');
        
        return `
            <div class="card">
                <div class="card-header">
                    <h4>${job.title}</h4>
                    <span class="status status-${job.status.toLowerCase()}">${job.status}</span>
                </div>
                <div class="card-body">
                    <p>${job.description}</p>
                    <div class="assigned-info">
                        <strong>Assigned Mechanics:</strong> 
                        ${assignedMechanics || 'None'}
                    </div>
                </div>
                <div class="card-actions">
                    <button class="btn btn-secondary" onclick="showAssignMechanicModal('job', ${job.id})">
                        <i class="fas fa-user-plus"></i> Assign Mechanic
                    </button>
                    ${job.mechanics.length > 0 ? `
                    <button class="btn btn-outline" onclick="showUnassignMechanicModal('job', ${job.id})">
                        <i class="fas fa-user-minus"></i> Remove Mechanic
                    </button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');
}

// Render repairs
function renderRepairs() {
    if (!regionData.repairs || regionData.repairs.length === 0) {
        return '<div class="empty-state">No repairs found for this region</div>';
    }
    
    return regionData.repairs.map(repair => {
        const assignedMechanics = repair.mechanics.map(mechanicId => {
            const mechanic = regionData.mechanics.find(m => m.id === mechanicId);
            return mechanic ? mechanic.name : 'Unknown';
        }).join(', ');
        
        return `
            <div class="card">
                <div class="card-header">
                    <h4>${repair.title}</h4>
                    <span class="status status-${repair.status.toLowerCase()}">${repair.status}</span>
                </div>
                <div class="card-body">
                    <p>${repair.description}</p>
                    <div class="assigned-info">
                        <strong>Assigned Mechanics:</strong> 
                        ${assignedMechanics || 'None'}
                    </div>
                </div>
                <div class="card-actions">
                    <button class="btn btn-secondary" onclick="showAssignMechanicModal('repair', ${repair.id})">
                        <i class="fas fa-user-plus"></i> Assign Mechanic
                    </button>
                    ${repair.mechanics.length > 0 ? `
                    <button class="btn btn-outline" onclick="showUnassignMechanicModal('repair', ${repair.id})">
                        <i class="fas fa-user-minus"></i> Remove Mechanic
                    </button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');
}

// Render mechanics
function renderMechanics() {
    if (!regionData.mechanics || regionData.mechanics.length === 0) {
        return '<div class="empty-state">No mechanics found for this region</div>';
    }
    
    return regionData.mechanics.map(mechanic => {
        const apprenticeNames = mechanic.apprentices.map(apprenticeId => {
            const apprentice = regionData.apprentices.find(a => a.id === apprenticeId);
            return apprentice ? apprentice.name : 'Unknown';
        }).join(', ');
        
        return `
            <div class="card">
                <div class="card-header">
                    <h4><i class="fas fa-user-tie"></i> ${mechanic.name}</h4>
                </div>
                <div class="card-body">
                    <p><strong>Email:</strong> ${mechanic.email}</p>
                    <div class="assigned-info">
                        <strong>Apprentices:</strong> 
                        ${apprenticeNames || 'None'}
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// Render apprentices
function renderApprentices() {
    if (!regionData.apprentices || regionData.apprentices.length === 0) {
        return '<div class="empty-state">No apprentices found for this region</div>';
    }
    
    return regionData.apprentices.map(apprentice => {
        const assignedMechanic = apprentice.mechanicId ? 
            regionData.mechanics.find(m => m.id === apprentice.mechanicId) : null;
        
        return `
            <div class="card">
                <div class="card-header">
                    <h4><i class="fas fa-user-graduate"></i> ${apprentice.name}</h4>
                    ${assignedMechanic ? 
                        '<span class="status status-assigned">Assigned</span>' : 
                        '<span class="status status-unassigned">Unassigned</span>'
                    }
                </div>
                <div class="card-body">
                    <p><strong>Email:</strong> ${apprentice.email}</p>
                    <div class="assigned-info">
                        <strong>Assigned to:</strong> 
                        ${assignedMechanic ? assignedMechanic.name : 'None'}
                    </div>
                </div>
                <div class="card-actions">
                    <button class="btn btn-secondary" onclick="showAssignApprenticeModal(${apprentice.id})">
                        <i class="fas fa-user-plus"></i> ${assignedMechanic ? 'Reassign' : 'Assign'}
                    </button>
                    ${assignedMechanic ? `
                    <button class="btn btn-outline" onclick="unassignApprentice(${apprentice.id})">
                        <i class="fas fa-user-minus"></i> Unassign
                    </button>
                    ` : ''}
                </div>
            </div>
        `;
    }).join('');
}
function renderNotifications(list){
  if (!list || list.length === 0) return '<div class="empty-state">No notifications yet</div>';

  return list.map(n => {
    const accepted = !!n.accepted_at;
    const statusClass = accepted ? 'status-assigned' : 'status-open';
    const statusText = accepted ? 'Accepted' : 'Sent';
    const created = formatDateTime(n.created_at);
    const acceptedAt = n.accepted_at ? formatDateTime(n.accepted_at) : null;
    const acceptUrl = `${location.origin}/notify/${n.token}`;
    const metaBits = n.meta && typeof n.meta === 'object'
      ? Object.entries(n.meta).map(([k, v]) => `${k}: ${v}`).join(', ')
      : '';

    return `
      <div class="card">
        <div class="card-header">
          <h4><i class="fas fa-envelope-open-text"></i> ${escapeHtml(n.subject || '(no subject)')}</h4>
          <span class="status ${statusClass}">${statusText}</span>
        </div>
        <div class="card-body">
          <p><strong>To:</strong> ${escapeHtml(n.to)}</p>
          <p><strong>Created:</strong> ${created}</p>
          ${acceptedAt ? `<p><strong>Accepted:</strong> ${acceptedAt}</p>` : ''}
          ${metaBits ? `<div class="assigned-info"><strong>Meta:</strong> ${escapeHtml(metaBits)}</div>` : ''}
          <div class="assigned-info">
            <strong>Accept Link:</strong> <a href="${acceptUrl}" target="_blank">${acceptUrl}</a>
          </div>
        </div>
        <div class="card-actions">
          <button type="button" class="btn btn-outline" onclick="deleteNotification(${Number(n.id)})">
            <i class="fas fa-trash"></i> Delete
          </button>
        </div>
      </div>
    `;
  }).join('');
}

// Modal functions
function showAddModal() {
    document.getElementById('addModal').style.display = 'block';
    updateAddForm();
}

function hideAddModal() {
    document.getElementById('addModal').style.display = 'none';
    document.getElementById('addForm').

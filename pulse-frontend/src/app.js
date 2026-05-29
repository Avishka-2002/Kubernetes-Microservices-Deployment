// Configuration & State
const API_BASE = '/api'; // Relative route for Kubernetes Ingress / local proxying
let isBackendCrashed = false;
let logCounter = 0;
let jobCounter = 0;
let chartPoints = [30, 45, 35, 60, 40, 50, 45, 55, 65, 50, 60, 70]; // Initial req/sec metrics

// DOM Elements
const elStatusBackendInd = document.getElementById('status-backend-indicator');
const elStatusBackendLbl = document.getElementById('status-backend-label');
const elStatusWorkerInd = document.getElementById('status-worker-indicator');
const elStatusWorkerLbl = document.getElementById('status-worker-label');
const elStatusDbInd = document.getElementById('status-db-indicator');
const elStatusDbLbl = document.getElementById('status-db-label');
const elStatusRedisInd = document.getElementById('status-redis-indicator');
const elStatusRedisLbl = document.getElementById('status-redis-label');

const elConsole = document.getElementById('simulation-console');
const elBtnCrash = document.getElementById('btn-crash-backend');
const elBtnRecover = document.getElementById('btn-recover-backend');
const elBtnTriggerJob = document.getElementById('btn-trigger-job');

const elCpuVal = document.getElementById('metric-cpu-val');
const elCpuFill = document.getElementById('metric-cpu-fill');
const elMemVal = document.getElementById('metric-mem-val');
const elMemFill = document.getElementById('metric-mem-fill');
const elChartLine = document.getElementById('chart-line');
const elChartArea = document.getElementById('chart-area');

const elDbForm = document.getElementById('db-form');
const elDbList = document.getElementById('db-items-list');
const elProcessedJobs = document.getElementById('val-processed-jobs');
const elAvgDuration = document.getElementById('val-avg-duration');
const elWorkerJobsList = document.getElementById('worker-jobs-list');

// Log messaging helper inside K8s simulator
function consoleLog(message, type = 'system') {
  const timestamp = new Date().toLocaleTimeString();
  const line = document.createElement('div');
  line.className = `console-line ${type}`;
  line.textContent = `[${timestamp}] ${message}`;
  elConsole.appendChild(line);
  elConsole.scrollTop = elConsole.scrollHeight;
}

// Service checking loop
async function checkServiceHealth() {
  try {
    // If we've triggered frontend-only local crash simulation
    if (isBackendCrashed) {
      setBackendUnhealthy("LivenessProbe Failed: Timeout");
      return;
    }

    const response = await fetch(`${API_BASE}/healthz`, { method: 'GET', signal: AbortSignal.timeout(2500) });
    const data = await response.json();

    if (response.ok && data.status === 'healthy') {
      // Backend is healthy
      elStatusBackendInd.className = 'status-indicator healthy';
      elStatusBackendLbl.textContent = 'HEALTHY';
      elStatusBackendLbl.style.color = 'var(--success)';
      
      // Update DB and Redis connections status from backend insights
      updateServiceStatus(elStatusDbInd, elStatusDbLbl, data.database);
      updateServiceStatus(elStatusRedisInd, elStatusRedisLbl, data.redis);
      updateServiceStatus(elStatusWorkerInd, elStatusWorkerLbl, data.worker);
    } else {
      setBackendUnhealthy(data.message || "Unhealthy status returned");
    }
  } catch (err) {
    setBackendUnhealthy("Service Unreachable (HTTP/502/Timeout)");
  }
}

function updateServiceStatus(indicator, label, isHealthy) {
  if (isHealthy === true || isHealthy === 'healthy' || isHealthy === 'connected') {
    indicator.className = 'status-indicator healthy';
    label.textContent = 'HEALTHY';
    label.style.color = 'var(--success)';
  } else {
    indicator.className = 'status-indicator unhealthy';
    label.textContent = 'DISCONNECTED';
    label.style.color = 'var(--danger)';
  }
}

function setBackendUnhealthy(reason) {
  elStatusBackendInd.className = 'status-indicator unhealthy';
  elStatusBackendLbl.textContent = 'UNHEALTHY';
  elStatusBackendLbl.style.color = 'var(--danger)';

  // Cascade down dependent connections
  elStatusDbInd.className = 'status-indicator unhealthy';
  elStatusDbLbl.textContent = 'OFFLINE';
  elStatusDbLbl.style.color = 'var(--danger)';
  
  elStatusRedisInd.className = 'status-indicator unhealthy';
  elStatusRedisLbl.textContent = 'OFFLINE';
  elStatusRedisLbl.style.color = 'var(--danger)';

  elStatusWorkerInd.className = 'status-indicator unhealthy';
  elStatusWorkerLbl.textContent = 'OFFLINE';
  elStatusWorkerLbl.style.color = 'var(--danger)';
  
  if (logCounter % 5 === 0) {
    consoleLog(`[K8s-NodeWatcher] LivenessProbe failure: pod 'pulse-backend' is unresponsive. Reason: ${reason}`, 'danger');
    consoleLog(`[K8s-SelfHealing] Restarting pod: pulse-backend-xyz. Attempting reconstitution...`, 'warning');
  }
  logCounter++;
}

// Telemetry & SVG Graphs Loop
function updateTelemetry() {
  // Generate random data or read from backend metrics if available
  let cpu = Math.floor(Math.random() * 25) + 30; // 30-55%
  let mem = Math.floor(Math.random() * 10) + 65; // 65-75%

  // If backend is crashed, telemetry drops
  if (isBackendCrashed) {
    cpu = Math.floor(Math.random() * 5) + 5; // 5-10%
    mem = Math.floor(Math.random() * 5) + 60; // 60-65%
  }

  elCpuVal.textContent = `${cpu}%`;
  elCpuFill.style.width = `${cpu}%`;
  elMemVal.textContent = `${mem}%`;
  elMemFill.style.width = `${mem}%`;

  // Update SVG charts
  chartPoints.shift();
  chartPoints.push(isBackendCrashed ? Math.floor(Math.random() * 5) : Math.floor(Math.random() * 60) + 30);
  drawSVGChart();
}

function drawSVGChart() {
  const width = 400;
  const height = 150;
  const maxVal = 100;
  const padding = 10;
  const step = width / (chartPoints.length - 1);
  
  let dLine = '';
  let dArea = `M 0,${height}`;
  
  chartPoints.forEach((val, index) => {
    // Map val from [0, 100] to SVG space [height - padding, padding]
    const x = index * step;
    const y = height - padding - ((val / maxVal) * (height - 2 * padding));
    
    if (index === 0) {
      dLine += `M ${x},${y}`;
      dArea += ` L ${x},${y}`;
    } else {
      dLine += ` L ${x},${y}`;
      dArea += ` L ${x},${y}`;
    }
  });

  dArea += ` L ${width},${height} Z`;

  elChartLine.setAttribute('d', dLine);
  elChartArea.setAttribute('d', dArea);
}

// Fetch database records
async function fetchDbRecords() {
  if (isBackendCrashed) return;
  try {
    const response = await fetch(`${API_BASE}/items`);
    if (!response.ok) throw new Error();
    const data = await response.json();
    
    elDbList.innerHTML = '';
    if (data.length === 0) {
      elDbList.innerHTML = '<li class="db-item-empty">No entries found. Database is currently empty.</li>';
      return;
    }

    data.forEach(item => {
      const li = document.createElement('li');
      li.className = 'db-item';
      
      const timeString = item.created_at ? new Date(item.created_at).toLocaleTimeString() : 'N/A';
      
      li.innerHTML = `
        <div class="db-item-info">
          <span class="db-item-title">${escapeHTML(item.title)}</span>
          <span class="db-item-desc">${escapeHTML(item.description)}</span>
        </div>
        <span class="db-item-time">${timeString}</span>
      `;
      elDbList.appendChild(li);
    });
  } catch (err) {
    // Graceful placeholder
    elDbList.innerHTML = '<li class="db-item-empty">Backend API disconnected. Displaying cached records.</li>';
  }
}

// Add logs form handler
elDbForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (isBackendCrashed) {
    consoleLog("[USER]: Action rejected. Backend is offline.", "danger");
    return;
  }

  const title = document.getElementById('input-title').value;
  const description = document.getElementById('input-description').value;

  try {
    const response = await fetch(`${API_BASE}/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description })
    });
    
    if (response.ok) {
      consoleLog(`[Database]: Added entry: "${title}" successfully.`, "success");
      document.getElementById('input-title').value = '';
      document.getElementById('input-description').value = '';
      fetchDbRecords();
    } else {
      consoleLog("[Database]: Error saving record.", "danger");
    }
  } catch (err) {
    consoleLog("[Database]: Service unreachable.", "danger");
  }
});

// Fetch analytics background jobs status
async function fetchAnalyticsStats() {
  if (isBackendCrashed) return;
  try {
    const response = await fetch(`${API_BASE}/jobs`);
    if (!response.ok) throw new Error();
    const data = await response.json();
    
    elProcessedJobs.textContent = data.processedCount || 0;
    elAvgDuration.textContent = `${data.avgExecutionTime || 0}ms`;

    elWorkerJobsList.innerHTML = '';
    if (!data.jobs || data.jobs.length === 0) {
      elWorkerJobsList.innerHTML = '<div class="worker-job-empty">No active jobs processed.</div>';
      return;
    }

    data.jobs.forEach(job => {
      const div = document.createElement('div');
      div.className = `worker-job-item worker-job-status-${job.status}`;
      div.innerHTML = `
        <span>Job #${job.id.substring(0, 8)}</span>
        <span>${job.payload}</span>
        <span class="status-label">${job.status.toUpperCase()}</span>
      `;
      elWorkerJobsList.appendChild(div);
    });
  } catch (err) {
    // Offline placeholder
  }
}

// Trigger background jobs inside Python worker
elBtnTriggerJob.addEventListener('click', async () => {
  if (isBackendCrashed) {
    consoleLog("[USER]: Action rejected. Backend is offline.", "danger");
    return;
  }
  
  jobCounter++;
  const payload = `Telemetry aggregation task #${jobCounter}`;
  
  consoleLog(`[API-Gateway]: Queueing job to Redis queue: "${payload}"`, "info");
  
  try {
    const response = await fetch(`${API_BASE}/trigger-job`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload })
    });
    
    if (response.ok) {
      const data = await response.json();
      consoleLog(`[Redis-Queue]: Job successfully placed into worker queue. Job ID: ${data.jobId}`, "success");
      fetchAnalyticsStats();
    } else {
      consoleLog("[Redis-Queue]: Failed to queue job.", "danger");
    }
  } catch (err) {
    consoleLog("[Redis-Queue]: Analytics Service unreachable.", "danger");
  }
});

// Resilience Simulator Controls
elBtnCrash.addEventListener('click', async () => {
  isBackendCrashed = true;
  elBtnCrash.disabled = true;
  elBtnRecover.disabled = false;
  
  consoleLog("[SIMULATOR]: Sending payload to break '/healthz' and thread loop on backend.", "danger");
  consoleLog("[K8s-NodeWatcher]: pulse-backend-xyz liveness check failed! Container locked up.", "danger");
  
  // Try to notify the backend to crash itself (for K8s self-healing demonstration)
  try {
    await fetch(`${API_BASE}/simulate-crash`, { method: 'POST' });
  } catch (err) {
    // It's expected to fail if it shuts down immediately
  }
});

elBtnRecover.addEventListener('click', () => {
  isBackendCrashed = false;
  elBtnCrash.disabled = false;
  elBtnRecover.disabled = true;
  
  consoleLog("[SIMULATOR]: Restarting and spawning new replica pod 'pulse-backend-abc'.", "info");
  consoleLog("[K8s-SelfHealing]: Checking new pod readiness. Readiness check passed.", "success");
  
  // Reset backend remote crash state
  fetch(`${API_BASE}/simulate-recover`, { method: 'POST' }).catch(() => {});
});

// Safety HTML escape
function escapeHTML(str) {
  return str.replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

// Initializers
drawSVGChart();
checkServiceHealth();
fetchDbRecords();
fetchAnalyticsStats();

// Polling interval setups
setInterval(checkServiceHealth, 3000);
setInterval(updateTelemetry, 1500);
setInterval(fetchDbRecords, 5000);
setInterval(fetchAnalyticsStats, 4000);

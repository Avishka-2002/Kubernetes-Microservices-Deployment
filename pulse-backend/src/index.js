const express = require('express');
const cors = require('cors');
const { createClient } = require('redis');
const db = require('./db');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// Simulation State
let isCrashed = false;

// Redis Client Connection Setup
const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
const redisClient = createClient({ url: redisUrl });

let isRedisConnected = false;

redisClient.on('error', (err) => {
  isRedisConnected = false;
  console.error('Redis Connection Error:', err.message);
});

redisClient.on('connect', () => {
  isRedisConnected = true;
  console.log('Successfully connected to Redis!');
});

async function initRedis() {
  try {
    await redisClient.connect();
  } catch (err) {
    console.error('Failed to establish initial Redis connection. Retrying in background...');
  }
}

// Check Python Worker Health
async function getWorkerStatus() {
  const workerUrl = process.env.WORKER_URL || 'http://localhost:8000';
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 1000);
    const res = await fetch(`${workerUrl}/healthz`, { signal: controller.signal });
    clearTimeout(timeoutId);
    if (res.ok) {
      const data = await res.json();
      return data.status === 'healthy';
    }
    return false;
  } catch (err) {
    return false;
  }
}

// ----------------------------------------------------
// REST API ENDPOINTS
// ----------------------------------------------------

// 1. Health Probe for K8s Liveness & Readiness Checks
app.get('/api/healthz', async (req, res) => {
  if (isCrashed) {
    console.log('[PROBE FAILURE] Liveness check failed (Simulated Crash active)');
    return res.status(500).json({
      status: 'unhealthy',
      message: 'Simulated server lockup. Thread is deadlocked.',
      timestamp: new Date().toISOString()
    });
  }

  const dbHealthy = db.getIsConnected();
  const workerHealthy = await getWorkerStatus();

  const isSystemReady = dbHealthy && isRedisConnected;

  res.status(isSystemReady ? 200 : 503).json({
    status: isSystemReady ? 'healthy' : 'degraded',
    database: dbHealthy ? 'connected' : 'disconnected',
    redis: isRedisConnected ? 'connected' : 'disconnected',
    worker: workerHealthy ? 'healthy' : 'offline',
    timestamp: new Date().toISOString()
  });
});

// 2. Fetch database entries (PostgreSQL)
app.get('/api/items', async (req, res) => {
  if (isCrashed) return res.status(500).json({ error: 'Internal Server Error' });
  
  try {
    if (!db.getIsConnected()) {
      throw new Error('Database is offline');
    }
    const result = await db.query('SELECT * FROM metrics_logs ORDER BY created_at DESC LIMIT 10');
    res.json(result.rows);
  } catch (err) {
    console.error('Error fetching items from database:', err.message);
    // Fallback static array if DB is not reachable
    res.json([
      { id: 99, title: 'Database Offline (Mode: Cache)', description: 'Displaying cached fallback logs.', created_at: new Date() }
    ]);
  }
});

// 3. Add database entry (PostgreSQL)
app.post('/api/items', async (req, res) => {
  if (isCrashed) return res.status(500).json({ error: 'Internal Server Error' });
  const { title, description } = req.body;
  if (!title || !description) {
    return res.status(400).json({ error: 'Title and description are required' });
  }

  try {
    const queryText = 'INSERT INTO metrics_logs (title, description) VALUES ($1, $2) RETURNING *';
    const result = await db.query(queryText, [title, description]);
    res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error('Error saving item to database:', err.message);
    res.status(500).json({ error: 'Database saving failed' });
  }
});

// 4. Trigger Background Job in Python Worker (via Redis List Queue)
app.post('/api/trigger-job', async (req, res) => {
  if (isCrashed) return res.status(500).json({ error: 'Internal Server Error' });
  if (!isRedisConnected) {
    return res.status(503).json({ error: 'Redis queue service is unavailable' });
  }

  const { payload } = req.body;
  const jobId = Math.random().toString(36).substring(2, 15);
  
  const jobData = {
    id: jobId,
    payload: payload || 'Generic system telemetry evaluation',
    status: 'queued',
    timestamp: Date.now()
  };

  try {
    // 1. Store job details in Redis Hash for state tracking
    await redisClient.hSet('pulse_job_manifest', jobId, JSON.stringify(jobData));
    
    // 2. Push Job ID onto FIFO Redis Queue
    await redisClient.lPush('pulse_job_queue', jobId);
    
    console.log(`[Queue] Pushed job #${jobId} to Redis queue.`);
    res.json({ status: 'queued', jobId });
  } catch (err) {
    console.error('Error queueing job to Redis:', err.message);
    res.status(500).json({ error: 'Failed to queue job' });
  }
});

// 5. Fetch Jobs Status and Metrics
app.get('/api/jobs', async (req, res) => {
  if (isCrashed) return res.status(500).json({ error: 'Internal Server Error' });
  if (!isRedisConnected) {
    return res.json({ processedCount: 0, avgExecutionTime: 0, jobs: [] });
  }

  try {
    // Read total count and execution sum from Redis
    const processedCount = parseInt(await redisClient.get('pulse_worker_jobs_processed') || '0', 10);
    const totalDuration = parseInt(await redisClient.get('pulse_worker_execution_sum') || '0', 10);
    const avgExecutionTime = processedCount > 0 ? Math.round(totalDuration / processedCount) : 0;

    // Fetch all jobs in manifest
    const manifest = await redisClient.hGetAll('pulse_job_manifest');
    const jobsList = Object.values(manifest)
      .map(str => JSON.parse(str))
      .sort((a, b) => b.timestamp - a.timestamp)
      .slice(0, 5); // Return recent 5 jobs

    res.json({
      processedCount,
      avgExecutionTime,
      jobs: jobsList
    });
  } catch (err) {
    console.error('Error fetching jobs statistics:', err.message);
    res.status(500).json({ error: 'Failed to retrieve jobs stats' });
  }
});

// 6. Crash simulator triggers (for Kubernetes Self-Healing Probes)
app.post('/api/simulate-crash', (req, res) => {
  isCrashed = true;
  console.log('!!! WARNING: Simulate Crash Triggered !!! Liveness probes will now begin to fail.');
  res.json({ message: 'Crash simulation active. Server will now fail health checks.' });
});

app.post('/api/simulate-recover', (req, res) => {
  isCrashed = false;
  console.log('>>> INFO: Simulate Recovery Triggered >>> Liveness probes should now pass.');
  res.json({ message: 'Crash simulation reset. Server is now healthy.' });
});

// ----------------------------------------------------
// BOOTSTRAP EXPRESS SERVER
// ----------------------------------------------------
async function bootstrap() {
  await db.initDb();
  await initRedis();
  
  app.listen(PORT, () => {
    console.log(`Backend API Gateway running on port ${PORT}`);
  });
}

bootstrap();

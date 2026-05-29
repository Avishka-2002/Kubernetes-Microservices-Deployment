import asyncio
import os
import json
import time
import logging
from contextlib import asynccontextmanager
from fastapi import FastAPI
import redis

# Logging configuration
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("pulse-worker")

# Environment configs
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379")
worker_running = True

# Establish Redis pool connection
try:
    r = redis.Redis.from_url(REDIS_URL, decode_responses=True)
    logger.info("Connected to Redis broker successfully.")
except Exception as e:
    logger.error(f"Failed to connect to Redis initially: {e}")
    r = None

async def poll_redis_queue():
    """Background queue worker loop that polls and processes metrics analysis jobs."""
    logger.info("Starting background queue polling worker...")
    while worker_running:
        try:
            if not r:
                logger.warning("Redis client not initialized. Retrying connection...")
                await asyncio.sleep(5)
                connect_redis()
                continue

            # Poll for Job ID from queue (FIFO via RPOP)
            # We use non-blocking check to allow graceful shutdown
            job_id = r.rpop("pulse_job_queue")
            
            if job_id:
                logger.info(f"Picked up job #{job_id} from queue.")
                
                # Fetch job metadata from manifest
                job_raw = r.hget("pulse_job_manifest", job_id)
                if job_raw:
                    job_data = json.loads(job_raw)
                    
                    # 1. Transition status to running
                    job_data["status"] = "running"
                    r.hset("pulse_job_manifest", job_id, json.dumps(job_data))
                    
                    # 2. Simulate CPU bound telemetry analysis
                    start_time = time.time()
                    execution_ms = 1500 # Simulated processing duration
                    await asyncio.sleep(execution_ms / 1000.0)
                    
                    # 3. Transition status to done
                    job_data["status"] = "done"
                    job_data["completed_at"] = int(time.time() * 1000)
                    r.hset("pulse_job_manifest", job_id, json.dumps(job_data))
                    
                    # 4. Increment performance counters
                    r.incr("pulse_worker_jobs_processed")
                    r.incrby("pulse_worker_execution_sum", execution_ms)
                    
                    logger.info(f"Job #{job_id} completed successfully in {execution_ms}ms.")
                else:
                    logger.warning(f"Job metadata not found for ID: {job_id}")
            else:
                # No jobs, sleep briefly to avoid high CPU polling
                await asyncio.sleep(1.5)
                
        except redis.ConnectionError:
            logger.error("Redis connection lost inside worker polling loop. Retrying...")
            await asyncio.sleep(4)
        except Exception as e:
            logger.error(f"Error in worker processing loop: {e}")
            await asyncio.sleep(2)

def connect_redis():
    global r
    try:
        r = redis.Redis.from_url(REDIS_URL, decode_responses=True)
    except Exception as e:
        logger.error(f"Reconnect failed: {e}")

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Startup: spawn queue polling task in the background
    polling_task = asyncio.create_task(poll_redis_queue())
    yield
    # Shutdown: signal worker to stop
    global worker_running
    worker_running = False
    polling_task.cancel()
    try:
        await polling_task
    except asyncio.CancelledError:
        logger.info("Background queue polling task cancelled successfully.")

app = FastAPI(
    title="PulseBoard Analytics Worker",
    version="1.0.0",
    lifespan=lifespan
)

@app.get("/healthz")
async def health_check():
    """Liveness/Readiness probe endpoint for Kubernetes cluster orchestration."""
    redis_healthy = False
    try:
        if r and r.ping():
            redis_healthy = True
    except Exception:
        pass

    return {
        "status": "healthy" if redis_healthy else "degraded",
        "redis_connection": "connected" if redis_healthy else "disconnected"
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)

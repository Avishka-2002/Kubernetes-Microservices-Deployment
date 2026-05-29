# PulseBoard: Kubernetes Microservices Deployment 🚀

PulseBoard is a production-grade, highly resilient 3-tier microservices metrics & SaaS dashboard designed to demonstrate containerization (Docker), cluster orchestration (Kubernetes), packaging (Helm v3), self-healing readiness, and horizontal scaling.

---

## 🏗️ Architecture Overview

PulseBoard comprises five coordinated containerized services working over an internal isolated bridge network:

```
                      [ User Browser ]
                             │
                             ▼ (HTTP via port 8080 or K8s Ingress)
                      ┌──────────────┐
                      │ pulse-front  │ (Nginx static files server)
                      └──────┬───────┘
                             │
                             ▼ (API Queries on /api)
                      ┌──────────────┐
                      │ pulse-back   │ (Node.js REST API Gateway)
                      └────┬────┬────┘
                           │    │
            ┌──────────────┘    └──────────────┐
            ▼ (Persist logs)                   ▼ (Poll queue & cache stats)
     ┌──────────────┐                   ┌──────────────┐
     │ pulse-db     │                   │ pulse-redis  │ (In-memory broker)
     │ (Postgres)   │                   └──────▲───────┘
     └──────────────┘                          │
                                               │ (Process analytics task)
                                        ┌──────┴───────┐
                                        │ pulse-worker │ (Python FastAPI background processor)
                                        └──────────────┘
```

1. **`pulse-frontend`**: Single-Page dashboard built using **gorgeous Vanilla HTML5, glassmorphic CSS custom tokens, and Javascript**. Serves simulated graphs and monitors live microservice registries. Runs in non-root Nginx on port 8080.
2. **`pulse-backend`**: REST API Gateway built with **Node.js Express** which handles metrics querying, logs persistence, and caches job brokers on port 3000. Exposes probe endpoints for Kubernetes checks.
3. **`pulse-worker`**: Background queue handler built with **Python FastAPI** that processes asynchronous telemetry analytics items popped from Redis on port 8000.
4. **`pulse-redis`**: Caching and job broker instance.
5. **`pulse-postgres`**: Relational database storage (fully auto-seeded).

---

## ⚡ 1. Local Development via Docker Compose

Spin up the entire integrated multi-service architecture locally in one command:

```bash
# Clone the repository
git clone https://github.com/Avishka-2002/Kubernetes-Microservices-Deployment.git
cd Kubernetes-Microservices-Deployment

# Start up the containers (builds local images)
docker compose up -d --build
```

### Verification
* Check running containers: `docker compose ps`
* Open your browser and navigate to: `http://localhost:8080`
* Test adding a data registry log or triggering a background task.
* Shut down the stack: `docker compose down -v`

---

## ☸️ 2. Deploying to Kubernetes via Helm (Recommended)

Our custom Helm Chart `pulse-board` packages all service templates, network settings, and variables under a production-ready structure.

### Prerequisites
* Ensure a running Kubernetes cluster (e.g., [Minikube](https://minikube.sigs.k8s.io/docs/start/))
* Installed [Helm v3](https://helm.sh/docs/intro/install/)
* Enabled Ingress Controller (For Minikube: `minikube addons enable ingress`)

### Deployment Commands

```bash
# 1. Verify Helm Chart syntax
helm lint helm/pulse-board

# 2. Dry-run dry template generation to check compilations
helm template helm/pulse-board

# 3. Create a isolated namespace and deploy the chart
kubectl create namespace pulse-system
helm install pulse-board helm/pulse-board -n pulse-system
```

### Accessing the Dashboard

1. **Map Cluster Host Domain**:
   Add the following line to your local hosts file (`C:\Windows\System32\drivers\etc\hosts` on Windows or `/etc/hosts` on Unix):
   ```text
   <CLUSTER_IP>  pulse-board.local
   ```
   *(To find your Minikube IP, run `minikube ip`)*.

2. **Open Dashboard**:
   Go to your web browser and open `http://pulse-board.local`.

---

## 🛠️ 3. Deploying using Raw Kubernetes Manifests

If you prefer deploying raw declarations without Helm, execute the pre-configured configurations inside the `infra/` directory:

```bash
# 1. Create isolation namespace
kubectl apply -f infra/namespace.yaml

# 2. Deploy database secrets
kubectl apply -f infra/secrets.yaml

# 3. Deploy Redis Cache and PostgreSQL DB
kubectl apply -f infra/redis.yaml
kubectl apply -f infra/postgres.yaml

# 4. Deploy worker, backend API and frontend servers
kubectl apply -f infra/worker.yaml
kubectl apply -f infra/backend.yaml
kubectl apply -f infra/frontend.yaml

# 5. Apply Ingress routes
kubectl apply -f infra/ingress.yaml
```

---

## 🛡️ 4. Resilience & High-Availability Scenarios

### Scenario A: Self-Healing Pods (Liveness Probe Demonstration)

Kubernetes maintains pod uptime via **Liveness Probes**. If a container's main thread deadlocks or gets corrupted, K8s restarts it automatically.

1. Access the web dashboard (`http://pulse-board.local` or `http://localhost:8080`).
2. Observe all microservices glowing green (**HEALTHY**).
3. Click the **"Simulate Backend Crash"** button. This sends a request to the backend container to fail its `/api/healthz` checks.
4. Watch the Dashboard:
   - Within 15-20 seconds, the backend status turns red (**UNHEALTHY**).
   - In the background, the Kubernetes liveness check triggers a failure threshold.
   - Run `kubectl get pods -n pulse-system -w` to see the backend pod transition: `RESTARTS` count increments by 1.
   - Once restarted, the self-healed pod automatically passes its **Readiness Probe**, and the dashboard recovers to **HEALTHY** status!

### Scenario B: Zero-Downtime Rolling Updates

We utilize a `RollingUpdate` strategy (`maxSurge: 1`, `maxUnavailable: 0`) to guarantee that at least two active replicas are serving queries while a new version is rolling out.

To trigger a zero-downtime application upgrade:
```bash
# Change the image tag on the backend deployment (e.g., upgrading from v1.0.0 to v1.1.0)
kubectl set image deployment/pulse-backend backend=avishka2002/pulse-backend:v1.1.0 -n pulse-system

# Monitor the rollout stages
kubectl rollout status deployment/pulse-backend -n pulse-system
```
*Observe that Kubernetes spawns a new pod, waits for its **Readiness Probe** to pass, and only then terminates the old replica, causing zero HTTP disruptions.*

### Scenario C: Horizontal Pod Autoscaling (HPA)

Under heavy user loads, the Horizontal Pod Autoscaler dynamically scales the backend from 2 up to 10 replicas:

```bash
# View active HPA status
kubectl get hpa -n pulse-system
```

---

## 🧪 5. Automated CI/CD Pipelines

Under `.github/workflows/`, we include:
1. **`Helm Validation`**: Automatically executes `helm lint` and template compiling check on every push/pull request.
2. **`Docker Images Build Verification`**: Automatically verifies that Dockerfiles build without errors across pull requests.

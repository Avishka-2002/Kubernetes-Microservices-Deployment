# Dockerfile for pulse-worker
FROM python:3.11-slim

# Set Working Directory
WORKDIR /usr/src/app

# Set Environment Variables to prevent Python from writing pyc files and buffering stdout
ENV PYTHONDONTWRITEBYTECODE=1
ENV PYTHONUNBUFFERED=1

# Install requirements
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

# Copy application source
COPY src/ ./src/

# Create a non-privileged system user for execution
RUN useradd -u 10001 worker && \
    chown -R worker:worker /usr/src/app

# Switch to the non-root user
USER worker

# Expose server port
EXPOSE 8000

# Set running working directory
WORKDIR /usr/src/app/src

# Setup Docker healthcheck
HEALTHCHECK --interval=20s --timeout=5s --start-period=5s --retries=3 \
  CMD python -c "import urllib.request; urllib.request.urlopen('http://localhost:8000/healthz', timeout=3)" || exit 1

CMD [ "uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000" ]

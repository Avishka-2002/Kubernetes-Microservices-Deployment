# Dockerfile for pulse-backend
FROM node:20-alpine

# Set Working Directory
WORKDIR /usr/src/app

# Copy Package Manifests
COPY package*.json ./

# Install Production Dependencies
RUN npm ci --only=production

# Copy Source Code
COPY src/ ./src/

# Change Ownership to non-root Node User
RUN chown -R node:node /usr/src/app

# Switch to standard non-root user
USER node

# Expose server port
EXPOSE 3000

# Set environment variables
ENV NODE_ENV=production
ENV PORT=3000

# Setup Docker healthcheck
HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/healthz').then(r => r.ok ? process.exit(0) : process.exit(1)).catch(() => process.exit(1))"

CMD [ "npm", "start" ]

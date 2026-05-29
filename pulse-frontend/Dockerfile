# Dockerfile for pulse-frontend
FROM nginx:1.25-alpine

# Copy custom Nginx configuration
COPY nginx.conf /etc/nginx/nginx.conf

# Copy static assets to the Nginx HTML directory
COPY src/ /usr/share/nginx/html/

# Support non-root execution inside Kubernetes for security compliance
RUN touch /var/run/nginx.pid && \
    chown -R nginx:nginx /var/run/nginx.pid /usr/share/nginx/html /var/cache/nginx /var/log/nginx /etc/nginx

# Switch to the non-root user 'nginx'
USER nginx

# Expose port 8080
EXPOSE 8080

HEALTHCHECK --interval=15s --timeout=5s --start-period=5s --retries=3 \
  CMD wget --quiet --tries=1 --spider http://localhost:8080/ || exit 1

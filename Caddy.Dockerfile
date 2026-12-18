# Local builds compile from source. CI passes only the verified dist directory.
ARG BUILD_SOURCE=source
FROM node:22-alpine AS source

WORKDIR /app

# Copy dependency manifests
COPY frontend/package*.json ./
RUN npm ci

# Copy frontend source code and compile production assets
COPY frontend/ ./
ARG VITE_DRAWIO_SCOPES=""
RUN NODE_OPTIONS=--max-old-space-size=2048 npm run build

FROM scratch AS prebuilt
COPY build/ /app/dist/

FROM ${BUILD_SOURCE} AS frontend-builder
FROM caddy:latest

# Copy compiled assets from builder stage to Caddy's default directory
COPY --link --from=frontend-builder /app/dist /srv/dist

# Expose HTTP and HTTPS ports
EXPOSE 80 443

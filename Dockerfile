# Production image: build the static application, serve it with unprivileged nginx on 8080.
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
# No dependency's install scripts run in the build (none is needed: the packages ship their binaries).
RUN npm ci --ignore-scripts
COPY . .
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine@sha256:f5116ed4606f3eb015dd4a8e28cb9b351476dc0ad4bc6e9f93b19cec130cdf03
# Take the Alpine security fixes released since the base image was built, so the image scan finds no fixable
# HIGH or CRITICAL vulnerability (ADR-0034). Runs as root; the image drops back to the nginx user below.
USER root
RUN apk upgrade --no-cache
COPY nginx.conf /etc/nginx/conf.d/default.conf
# Writes /config.json and the Content-Security-Policy from the environment before nginx starts;
# the container stops if the sign-in settings are missing (README, "Sign-in configuration").
COPY --chmod=0755 docker/runtime-config.sh /docker-entrypoint.d/40-ifalink-runtime-config.sh
COPY --from=build /app/dist /usr/share/nginx/html
# The base image already runs as the unprivileged nginx user (UID 101); stated here so the image
# never falls back to root if the base changes (Trivy DS-0002, ADR-0034).
USER 101
EXPOSE 8080

# Runs the existing Express server (server.ts) as a container, for the
# Cloudflare Containers deployment path (see worker/index.ts and
# docs/cloudflare-deployment.md). The Pages Functions path in /functions
# doesn't use this file at all.
#
# VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are baked into the built
# frontend at this build step by Vite, exactly like a local `npm run build`
# does — make sure a real .env file (see .env.example) exists in the build
# context before running `docker build` / `wrangler deploy`.

FROM node:22-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
# clamd keeps the signature database loaded between scans; freshclam runs as
# a daemon so signatures stay current between releases. The build-time
# freshclam seeds the image so a cold start can scan without network access.
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates clamav clamav-daemon clamav-freshclam tini \
  && update-ca-certificates \
  && freshclam \
  && rm -rf /var/lib/apt/lists/*
COPY docker/clamav/clamd.conf docker/clamav/freshclam.conf /etc/clamav/
COPY docker/start.sh /usr/local/bin/start-manohub
ENV CLAMD_SOCKET=/run/clamav/clamd.sock
COPY package.json package-lock.json ./
# --ignore-scripts: none of the actual runtime deps (express, supabase-js,
# dotenv, etc.) need install scripts — only esbuild's does, and esbuild
# isn't used at runtime, only in the build stage above. Skipping scripts
# here avoids a real npm bug: `--omit=dev`'s dependency-tree filtering trips
# over the nested esbuild version tsx (a devDependency) pulls in, failing
# esbuild's own postinstall binary-version check even though tsx itself is
# correctly excluded.
RUN npm ci --omit=dev --ignore-scripts
COPY --from=build /app/dist ./dist

EXPOSE 3000
# tini reaps the scanner daemons' processes, since Node does not as PID 1.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/usr/local/bin/start-manohub"]

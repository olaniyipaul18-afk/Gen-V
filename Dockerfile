# ============================================================================
# GEN V (Generation Value) — Production Dockerfile
# Works out-of-the-box on Railway, Render, Fly.io, Koyeb, DigitalOcean & Cloud Run
# ============================================================================

FROM node:20-bookworm-slim AS base
WORKDIR /app

# Install all dependencies (including Vite build toolchain)
COPY package.json package-lock.json ./
RUN npm ci --include=dev

# Copy source & database schema files
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY server ./server

# Build optimized client bundle into ./dist
RUN npm run build

# Production runtime config
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000

CMD ["npm", "start"]

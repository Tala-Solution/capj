# =============================================================================
# CapJ – image de production
# Étape 1 : compile l'interface React (Vite) dans dist/.
# Étape 2 : serveur Node qui exécute directement le TypeScript (Node ≥ 22.18), sans dépendances de développement.
# =============================================================================
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json vite.config.ts ./
COPY web ./web
COPY scripts/prerender.ts ./scripts/
# Réglages PostHog, partagés avec l'interface
COPY server/posthog.ts ./server/
RUN npm run build

FROM node:22-alpine
# dumb-init transmet proprement les signaux d'arrêt (docker stop) au serveur.
RUN apk add --no-cache dumb-init
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server ./server
COPY db ./db
COPY --from=build /app/dist ./dist
# Utilisateur sans droits d'administration (fourni par l'image Node).
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
ENTRYPOINT ["dumb-init", "--"]
# Les tables sont créées ou mises à jour au démarrage (migrations idempotentes).
CMD ["node", "server/app.ts"]

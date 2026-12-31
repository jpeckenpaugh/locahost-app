FROM node:26-alpine AS deps
WORKDIR /app
COPY --from=jetyum package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

FROM deps AS artwork
COPY --from=jetyum editor/lib ./editor/lib
COPY --from=jetyum tools/arte-hd.mjs ./tools/
COPY --from=jetyum shared ./shared
COPY --from=jetyum client/jetyum ./client/jetyum
COPY --from=jetyum data/XML ./data/XML
COPY --from=jetyum data/items ./data/items
COPY --from=sheets . ./cast/
COPY cast.js import-cast.mjs ./
RUN node import-cast.mjs

FROM node:26-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY --from=jetyum engine ./engine
COPY --from=jetyum shared ./shared
COPY --from=artwork /app/client/jetyum ./client/jetyum
COPY --from=artwork /app/data/XML ./data/XML
COPY --from=artwork /app/data/items ./data/items
COPY --from=jetyum data/monsters ./data/monsters
COPY --from=jetyum data/npc ./data/npc
COPY --from=jetyum data/scripts ./data/scripts
COPY --from=jetyum data/arte-hd ./data/arte-hd
COPY --from=jetyum data/world/continente.map.json ./data/world/
COPY --from=jetyum config.js ./
COPY local.js cast.js seed.js start.js ./
RUN mkdir saves && chown node:node saves
USER node
# Validate the cast/seed at build time, then remove the generated database so a
# new game/volume is initialized at runtime with its own worldInstanceId.
RUN node seed.js && rm -f saves/jetyum.db saves/jetyum.db-wal saves/jetyum.db-shm
EXPOSE 8000 8081
CMD ["node","start.js"]

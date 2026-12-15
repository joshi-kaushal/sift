FROM node:22-bookworm-slim AS build
WORKDIR /sift
COPY package*.json tsconfig.build.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/whatsapp-adapter/package.json packages/whatsapp-adapter/
RUN npm ci --no-audit --no-fund
COPY packages packages
COPY apps apps
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM node:22-bookworm-slim
WORKDIR /sift
COPY --from=build /sift/node_modules node_modules
COPY --from=build /sift/packages packages
COPY --from=build /sift/apps/api apps/api
COPY --from=build /sift/apps/web/dist apps/web/dist
USER node
EXPOSE 3100
CMD ["node", "apps/api/dist/server.js"]

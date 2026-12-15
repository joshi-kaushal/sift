FROM node:22-trixie-slim@sha256:8aab0e10f343ab58893adc2250a47ec2bd1d3bf0d255e2d971a3045abbaea4e1 AS base
WORKDIR /sift
RUN test -s /usr/local/bin/node && node --version

FROM base AS build
COPY package*.json tsconfig.build.json ./
COPY apps/web/package.json apps/web/
COPY apps/api/package.json apps/api/
COPY packages/shared/package.json packages/shared/
COPY packages/whatsapp-adapter/package.json packages/whatsapp-adapter/
RUN npm ci --no-audit --no-fund
COPY packages packages
COPY apps apps
RUN npm run build && npm prune --omit=dev --no-audit --no-fund

FROM base
COPY --from=build /sift/node_modules node_modules
COPY --from=build /sift/packages packages
COPY --from=build /sift/apps/api apps/api
COPY --from=build /sift/apps/web/dist apps/web/dist
RUN mkdir /sift/state && chown node:node /sift/state && chmod 700 /sift/state
USER node
EXPOSE 3100
CMD ["node", "apps/api/dist/server.js"]

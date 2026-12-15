# syntax=docker/dockerfile:1
FROM node:24-alpine AS build
WORKDIR /workspace/game
COPY docker/package.json docker/package-lock.json ./
RUN npm ci --no-audit --no-fund

# The named context is a read-only snapshot of the current game project.
# Deliberately copy source and atlases rather than its node_modules or config.
COPY --from=game /packages/game-core/src ./packages/game-core/src
COPY --from=game /assets/images/pony.png ./assets/images/pony.png
COPY --from=game /assets/images/pony2.png ./assets/images/pony2.png
COPY --from=game /assets/images/pony2a.png ./assets/images/pony2a.png
# Title, logo and icon of the project; package.json keeps optional patterns valid.
COPY --from=game /package.json /editor-theme.jso[n] ./project/
COPY --from=game /package.json /assets/images/logo*.png ./project/images/
COPY --from=game /package.json /favicons/manifest.jso[n] /favicons/*.pn[g] ./project/favicons/
RUN cp project/*.json ./; cp project/images/logo*.png assets/images/ 2>/dev/null; mkdir -p favicons && cp project/favicons/* favicons/ && rm favicons/package.json && rm -r project

WORKDIR /workspace/editor
COPY engine-entry.ts i18n.js editor-core.js engine-preview.js project-theme.js editor.js editor.css index.html ./
COPY ui ./ui
COPY scripts/build-engine-preview.cjs scripts/pack-site.cjs ./scripts/
RUN node scripts/build-engine-preview.cjs && node scripts/pack-site.cjs --output /out/site

FROM nginxinc/nginx-unprivileged:stable-alpine AS runtime
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /out/site/ /usr/share/nginx/html/
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=5s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1

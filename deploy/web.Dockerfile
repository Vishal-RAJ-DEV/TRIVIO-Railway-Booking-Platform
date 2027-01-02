FROM node:22.21.0-bookworm-slim AS build
WORKDIR /app
COPY frontend/package*.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY frontend/ ./
ARG GOOGLE_CLIENT_ID
ENV VITE_GOOGLE_CLIENT_ID=$GOOGLE_CLIENT_ID VITE_API_BASE_URL=/api
RUN test -n "$GOOGLE_CLIENT_ID" && npm run build

FROM nginx:1.28-alpine
COPY deploy/nginx.conf /etc/nginx/nginx.conf
COPY --from=build /app/dist /srv/trivio
USER nginx
ENTRYPOINT ["nginx"]
CMD ["-g", "daemon off;"]

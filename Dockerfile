FROM node:22-slim AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build
RUN ./node_modules/.bin/esbuild scripts/copy-postgres.ts --bundle --platform=node --format=esm --packages=external --outfile=scripts/copy-postgres.mjs
FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production PORT=8080 HOSTNAME=0.0.0.0
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/db ./db
COPY --from=build /app/supabase/migrations ./supabase/migrations
COPY --from=build /app/scripts/bootstrap.mjs ./scripts/bootstrap.mjs
COPY --from=build /app/scripts/copy-postgres.mjs ./scripts/copy-postgres.mjs
USER node
EXPOSE 8080
CMD ["node","server.js"]

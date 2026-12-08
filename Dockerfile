FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.tests.json vite.config.ts tailwind.config.cjs postcss.config.cjs index.html ./
COPY src ./src
RUN npm run build

FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

FROM node:22-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production SHERLOST_HOST=0.0.0.0 PORT=8080 STORE=firestore TEST_MODE=false
COPY --from=deps /app/node_modules ./node_modules
COPY package.json tsconfig.json ./
COPY src ./src
COPY --from=build /app/dist ./dist
RUN chown -R node:node /app
USER node
EXPOSE 8080
CMD ["npm", "start"]

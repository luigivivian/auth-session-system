# Build stage: install all deps (incl. dev) and compile TS -> dist/.
FROM node:20-alpine AS builder
WORKDIR /app
COPY package.json ./
RUN npm install
COPY tsconfig.json ./
COPY src ./src
RUN npm run build            # tsc -> dist/
RUN npm prune --omit=dev     # drop devDeps, keep runtime node_modules

# Run stage: only compiled output + production node_modules.
# NOTE: NODE_ENV is intentionally left unset (development) so the session cookie
# is NOT marked Secure — the dev stack is plain HTTP on localhost. Set NODE_ENV=
# production (behind TLS) in a real deployment to harden the cookie.
FROM node:20-alpine AS runner
WORKDIR /app
COPY package.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
EXPOSE 4001
CMD ["node", "dist/index.js"]

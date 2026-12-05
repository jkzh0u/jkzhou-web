FROM node:24-alpine AS deps
WORKDIR /app

COPY package.json package-lock.json ./
# transcription runs in the browser: onnxruntime-node's cuda binaries aren't needed
ENV ONNXRUNTIME_NODE_INSTALL_CUDA=skip
RUN npm ci

FROM node:24-alpine AS builder
WORKDIR /app

COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production

COPY --from=builder /app ./

EXPOSE 3000

CMD ["npm", "start"]
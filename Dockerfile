FROM node:22-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies exactly as locked
RUN npm ci

# Copy Prisma schema and code
COPY prisma ./prisma/
COPY . .

# Generate Prisma Client
RUN npx prisma generate

# Build the TypeScript code
RUN npm run build

# Start a new stage for a smaller production image
FROM node:22-alpine AS runner

WORKDIR /app

# Copy built artifacts and necessary files from builder
COPY --from=builder --chown=node:node /app/package*.json ./
COPY --from=builder --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --from=builder --chown=node:node /app/prisma ./prisma

# Add an environment variable for Prisma
ENV NODE_ENV=production

# Run as the unprivileged user that ships with the Node image
USER node

# Expose the API port
EXPOSE 3333

# Start the application using the start script
CMD ["npm", "start"]

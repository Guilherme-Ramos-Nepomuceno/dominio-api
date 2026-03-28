# Use Node.js 20 on Alpine Linux as base image
FROM node:22-alpine AS builder

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Install dependencies
RUN npm install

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
COPY --from=builder /app/package*.json ./
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/prisma ./prisma

# Add an environment variable for Prisma
ENV NODE_ENV=production

# Expose the API port
EXPOSE 3333

# Start the application using the start script
CMD ["npm", "start"]

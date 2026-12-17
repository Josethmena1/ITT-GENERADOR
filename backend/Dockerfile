FROM mcr.microsoft.com/playwright:v1.50.0-jammy

WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY tsconfig.json ./
COPY src ./src
RUN npm run build

# Asegurar que logo.png esté disponible junto a dist/
RUN mkdir -p dist/assets && cp src/assets/logo.png dist/assets/logo.png

ENV NODE_ENV=production
EXPOSE 8080

CMD ["node", "dist/index.js"]

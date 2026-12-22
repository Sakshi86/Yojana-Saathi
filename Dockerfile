FROM node:22-alpine
WORKDIR /app
# The only package is the Claude SDK, used when ANTHROPIC_API_KEY is set
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund
COPY . .
EXPOSE 3000
# hotline/server.js serves the website and the phone hotline together
CMD ["node", "hotline/server.js"]

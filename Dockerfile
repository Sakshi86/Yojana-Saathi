FROM node:22-alpine
WORKDIR /app
COPY . .
EXPOSE 3000
# hotline/server.js serves the website and the phone hotline together
CMD ["node", "hotline/server.js"]

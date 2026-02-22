FROM node:20-alpine

WORKDIR /app

COPY package*.json ./
RUN npm install

COPY tsconfig.json ./
COPY src ./src

RUN npm run build

CMD ["sh", "-c", "node dist/db/init.js && node dist/import/import_csv.js && node dist/index.js"]

FROM node:22-alpine

WORKDIR /app

# Build context is the repository root:
#   docker build -f server/Dockerfile -t dsh-game-luzhanqi-online .
COPY server/ ./server/
COPY src/engine.js src/ai.js src/luzhanqi.js src/xiangqi.js src/gomoku.js ./src/

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    DATA_FILE=/data/rooms.json

VOLUME ["/data"]
EXPOSE 8080

CMD ["node", "server/index.js"]

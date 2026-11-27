FROM node:20-slim
RUN apt-get update && apt-get install -y python3 python3-pip ffmpeg curl && rm -rf /var/lib/apt/lists/*
RUN pip3 install --break-system-packages -U yt-dlp
WORKDIR /app
COPY package.json .
RUN npm install --omit=dev
COPY server.js index.html ./
CMD ["node","server.js"]

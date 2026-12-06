# 网页应用和后台任务处理器共用一个镜像，启动命令不同：
#   网页应用：        npm start
#   后台任务处理器：  npm run worker
FROM node:22-slim
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]

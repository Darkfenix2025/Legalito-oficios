# Usamos Node 22 (LTS)
FROM node:22

# Directorio de trabajo
WORKDIR /app

# Copiamos archivos de configuración
COPY package*.json ./

# Instalamos todas las dependencias
RUN npm install

# Copiamos todo el proyecto (incluyendo public/, src/, server.ts, etc.)
COPY . .

# Construimos el frontend de React
RUN npm run build

# Exponemos el puerto que exige Hugging Face
EXPOSE 7860

# Variables de entorno para producción
ENV PORT=7860
ENV NODE_ENV=production

# Arrancamos con tsx para ejecutar el server.ts directamente
CMD ["npx", "tsx", "server.ts"]
# ---- build ----
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
ARG VITE_API_BASE=/api/kyc-admin
ARG VITE_APP_ENV=PRODUCTION
ENV VITE_API_BASE=$VITE_API_BASE VITE_APP_ENV=$VITE_APP_ENV VITE_USE_MOCKS=false
RUN npm run build

# ---- serve ----
FROM nginx:1.27-alpine
RUN rm /etc/nginx/conf.d/default.conf
COPY nginx.conf /etc/nginx/conf.d/portal.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]

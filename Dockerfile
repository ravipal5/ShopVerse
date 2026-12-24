FROM node:24-bookworm-slim AS storefront
WORKDIR /build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
ENV VITE_API_BASE_URL=""
RUN npm run build

FROM maven:3.9-eclipse-temurin-21 AS backend
WORKDIR /build
COPY backend/pom.xml ./
COPY backend/render-maven-settings.xml ./
COPY backend/src/ src/
COPY --from=storefront /build/dist/ src/main/resources/static/
# Render's shared outbound IPs can hit Maven Central's rate limit.
RUN --mount=type=cache,target=/root/.m2/repository \
    mvn -B -ntp -s render-maven-settings.xml -DskipTests package || \
    mvn -B -ntp -U -DskipTests package

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
COPY --from=backend /build/target/backend-0.0.1-SNAPSHOT.jar app.jar
USER 10001:10001
ENV SPRING_PROFILES_ACTIVE=hosted-demo,catalog-seed
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=55", "-Duser.timezone=UTC", "-jar", "app.jar"]

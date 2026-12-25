# Backend image (x64 and arm64). Build from the repository root: the API contract is outside backend/.
#   docker build -f backend/Dockerfile -t myschool-backend .
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY backend/pom.xml backend/pom.xml
COPY docs/api docs/api
COPY backend/src backend/src
# Tests run in CI. The cache keeps the libraries between two builds.
RUN --mount=type=cache,target=/root/.m2 mvn -f backend/pom.xml -B -q -Dmaven.test.skip=true package \
    && cp backend/target/myschool-backend-*.jar /app.jar

FROM eclipse-temurin:21-jre
# fontconfig and freetype: Java draws the "Annulé" of the receipt as an outline (ADR-0018)
RUN apt-get update \
    && apt-get install -y --no-install-recommends fontconfig libfreetype6 \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 myschool
COPY --from=build /app.jar /app/app.jar
USER myschool
EXPOSE 8080
ENTRYPOINT ["java", "-XX:MaxRAMPercentage=70", "-Djava.awt.headless=true", "-jar", "/app/app.jar"]

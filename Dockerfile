# Build: docker build -t mcp-studio .
# Run:   docker run -p 8484:8484 -e MCPSTUDIO_ACCESS_TOKEN=change-me -v mcp-studio-data:/data mcp-studio
FROM maven:3.9-eclipse-temurin-21 AS build
WORKDIR /src
COPY . .
RUN mvn -B -DskipTests package

# The runtime keeps a JDK and Maven: the Studio builds and runs the MCP servers you design.
FROM maven:3.9-eclipse-temurin-21
WORKDIR /app
COPY --from=build /src/target/mcp-studio-0.1.0.jar app.jar
ENV SERVER_ADDRESS=0.0.0.0 \
    MCPSTUDIO_DATA_DIR=/data
VOLUME /data
EXPOSE 8484
ENTRYPOINT ["java", "-jar", "/app/app.jar"]

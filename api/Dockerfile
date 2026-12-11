FROM mcr.microsoft.com/dotnet/sdk:8.0 AS build
WORKDIR /src

# Copy project files first so NuGet restore layer is cached across source edits
COPY ProLink.Engine/ProLink.Engine.csproj ProLink.Engine/
COPY ProLink.Api/ProLink.Api.csproj ProLink.Api/
RUN dotnet restore ProLink.Api/ProLink.Api.csproj \
    --use-current-runtime \
    -p:PublishReadyToRun=true \
    -p:SelfContained=false

COPY . .
RUN dotnet publish ProLink.Api/ProLink.Api.csproj -c Release \
    --use-current-runtime \
    --no-self-contained \
    --no-restore \
    -p:PublishReadyToRun=true \
    -p:InvariantGlobalization=true \
    -p:TieredPGO=false \
    -p:TieredCompilationQuickJitForLoops=true \
    -o /out

FROM mcr.microsoft.com/dotnet/aspnet:8.0 AS runtime
WORKDIR /app
COPY --from=build /out .

# Conserve memory on 512 MB Render containers with workstation non-concurrent GC
ENV DOTNET_gcServer=0 \
    DOTNET_GCConserveMemory=5 \
    DOTNET_TieredPGO=0 \
    DOTNET_TC_QuickJitForLoops=1 \
    DOTNET_ReadyToRun=1

# Port is injected at runtime by Render via the PORT env var.
# Program.cs reads PORT and binds to http://0.0.0.0:{PORT}.
# Do NOT set ASPNETCORE_URLS here — it would override the PORT binding.
EXPOSE 10000
ENTRYPOINT ["dotnet", "ProLink.Api.dll"]

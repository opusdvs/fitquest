FROM golang:1.27.4-trixie AS build
WORKDIR /src
ENV CGO_ENABLED=0 GOTOOLCHAIN=local
COPY apps/api/ ./

FROM build AS build-api
RUN go build -mod=readonly -trimpath -o /out/fitquest ./cmd/fitquest

FROM build AS build-goose
RUN go build -mod=readonly -trimpath -o /out/goose \
    -tags no_azuresql,no_clickhouse,no_libsql,no_mssql,no_mysql,no_sqlite3,no_vertica,no_ydb \
    github.com/pressly/goose/v3/cmd/goose

FROM debian:trixie-slim@sha256:8aa5a7bf5a1955bddbe7d74fcdd0b91ab30e74362a8b73af672b0481b35b44a0 AS runtime
USER 65534:65534

FROM runtime AS migrate
COPY --from=build-goose /out/goose /usr/local/bin/goose
COPY apps/api/db/migrations/ /migrations/
ENTRYPOINT ["/usr/local/bin/goose"]
CMD ["-dir", "/migrations", "up"]

FROM runtime AS api
USER root
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl tzdata \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build-api /out/fitquest /usr/local/bin/fitquest
USER 65534:65534
ENTRYPOINT ["/usr/local/bin/fitquest"]

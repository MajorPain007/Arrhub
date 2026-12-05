FROM --platform=$BUILDPLATFORM node:26.14.0-alpine3.25@sha256:454d0b047f8c94058fee4e5c4c05c6ff84eb61989321c334cbb6f343f295a9eb AS web
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm ci --ignore-scripts
COPY web/ ./
RUN npm run build

FROM --platform=$BUILDPLATFORM golang:1.27.4-alpine3.24@sha256:70bd7ddea8b6cbe5d6943cde279d6b67feb10cc924fb9100d1d8757c1575b280 AS build
ARG TARGETOS
ARG TARGETARCH
ARG VERSION=dev
WORKDIR /src
COPY . .
COPY --from=web /src/web/dist/ui web/dist/ui
RUN CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /out/arrhub . \
 && mkdir /out/config

FROM gcr.io/distroless/static-debian13:nonroot@sha256:aafe993665bf6200db38a02c11a9351e782a84b6a45e7f33b6695638c88e3931
COPY --from=build /out/arrhub /arrhub
COPY --from=build --chown=65532:65532 /out/config /config
USER 65532:65532
EXPOSE 9797
VOLUME /config
HEALTHCHECK --interval=60s --timeout=5s --start-period=20s --start-interval=2s --retries=3 CMD ["/arrhub", "healthcheck"]
ENTRYPOINT ["/arrhub"]

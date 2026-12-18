# Local builds compile from source. CI passes only the Linux release binary.
ARG BUILD_SOURCE=source
FROM golang:1.26-alpine AS source

# Install build dependencies
RUN apk add --no-cache git gcc musl-dev

WORKDIR /app

# Copy dependency manifests
COPY go.mod go.sum ./
RUN go mod download

# Copy the rest of the application source code
COPY . .

# Build the Go server binary
RUN --mount=type=cache,target=/root/.cache/go-build GOMEMLIMIT=512MiB CGO_ENABLED=0 GOOS=linux go build -p 1 -ldflags="-w -s" -o server ./cmd/server/main.go

FROM scratch AS prebuilt
COPY build/server /app/server

FROM ${BUILD_SOURCE} AS builder
FROM alpine:latest

RUN apk add --no-cache ca-certificates tzdata chromium font-noto
ENV CHROME_BIN=/usr/bin/chromium-browser

WORKDIR /app

RUN mkdir -p /app/uploads

# Artifact downloads do not retain the executable bit. Keep this layer independent
# of the Chromium runtime so BuildKit can reuse the rest of the image.
COPY --link --chmod=0755 --from=builder /app/server /app/server

# Expose port
EXPOSE 8080

# Run the server binary
CMD ["./server"]

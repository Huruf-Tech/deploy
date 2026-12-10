# syntax=docker/dockerfile:1

# The SSH tunnel gateway (PLAN §38): a static binary the `tunnels` Compose
# service runs from this same image.
FROM golang:1.24 AS tunnels
WORKDIR /src
COPY tunnels/go.mod tunnels/go.sum ./
RUN go mod download
COPY tunnels/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags "-s -w" -o /huruf-tunnels .

FROM denoland/deno:2.9.5
WORKDIR /app

# Dependencies first: this layer is reused until deno.json or the lockfile changes.
COPY deno.json deno.lock* ./
RUN deno install

COPY . .
COPY --from=tunnels /huruf-tunnels /usr/local/bin/huruf-tunnels

ENV ENV_TYPE=production
EXPOSE 8000
# One worker per CPU on the same port (DENO_JOBS overrides the count). State
# lives in MongoDB and long polls wake through change streams, so workers are
# like separate instances.
CMD ["deno", "serve", "--parallel", "-A", "--port=8000", "serve.ts"]

# Podcast Distribution Platform

Production-ready Node.js and TypeScript service for turning MP4 uploads into podcast audio and RSS feeds.

## Architecture

```text
Client
  |
  v
POST /api/v1/upload
  |
  v
MP4 upload -> FFmpeg extraction -> RSS generation -> Static file serving
                 |                     |                    |
                 v                     v                    v
            public/audio/*.mp3     public/feed.xml     /audio + /feed.xml
```

The application keeps infrastructure concerns behind service boundaries. `StorageService` is injected into the upload route, with `LocalStorageService` wired in `src/container.ts` for local-first storage.

## Tech Stack

- Node.js
- TypeScript
- Express
- FFmpeg / ffprobe
- Pino
- Vitest

## Prerequisites

- Node.js 18+
- FFmpeg installed and available on `PATH`

## Getting Started

```bash
git clone <repository-url>
cd podcast-distribution-platform
npm install
cp .env.example .env
npm run dev
```

For production-style execution:

```bash
npm run build
npm start
```

## API Endpoints

| Method | Path | Description |
| --- | --- | --- |
| `POST` | `/api/v1/upload` | Upload an MP4 file. Returns `audioUrl` and `feedUrl`. |
| `GET` | `/api/v1/health` | Health check with status, timestamp, and uptime. |
| `GET` | `/api/v1/ready` | Readiness check for FFmpeg, writable local directories, and config. |
| `GET` | `/docs` | Swagger UI API documentation. |
| `GET` | `/feed.xml` | Generated RSS feed. |
| `GET` | `/audio/:filename` | Generated MP3 audio file. |

Swagger UI is available at `http://localhost:3000/docs`.

Example upload request:

```bash
curl -X POST http://localhost:3000/api/v1/upload \
  -H "x-api-key: your-api-key" \
  -F "file=@video.mp4" \
  -F "title=My Episode" \
  -F "description=Episode description"
```

## Environment Variables

| Variable | Example | Description |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port. |
| `NODE_ENV` | `development` | Runtime environment (`development`, `test`, or `production`). |
| `BASE_URL` | `https://example.com` | Public base URL used for RSS and audio links. |
| `API_KEY` | `change-me` | API key required in the `x-api-key` header for uploads. If omitted, uploads are unprotected. |
| `LOG_LEVEL` | `info` | Pino log level. |
| `PODCAST_TITLE` | `Example Podcast` | RSS channel title. |
| `PODCAST_DESCRIPTION` | `An example podcast feed.` | RSS channel description. |
| `PODCAST_LINK` | `https://example.com` | RSS channel link. |
| `PODCAST_LANGUAGE` | `en-us` | RSS channel language. |
| `PODCAST_AUTHOR` | `Example Author` | iTunes podcast author. |
| `PODCAST_IMAGE_URL` | `https://example.com/image.png` | iTunes podcast image URL. |
| `PODCAST_CATEGORY` | `Technology` | iTunes podcast category. |
| `PODCAST_COPYRIGHT` | `Example Author` | RSS channel copyright. Defaults to `PODCAST_AUTHOR`. |

## Running Tests

```bash
npm run test
npm run test:coverage
```


import swaggerJSDoc, { type OAS3Definition, type OAS3Options } from 'swagger-jsdoc';

import { config } from './config';

const definition: OAS3Definition = {
  openapi: '3.0.0',
  info: {
    title: 'Podcast Distribution Platform',
    version: '1.0.0',
    description: 'API for uploading MP4 files, extracting podcast audio, and serving RSS feeds.',
  },
  servers: [
    {
      url: config.baseUrl,
    },
  ],
  paths: {
    '/api/v1/upload': {
      post: {
        summary: 'Upload an MP4 file',
        description: 'Uploads an MP4 file, extracts MP3 audio, and updates the RSS feed.',
        requestBody: {
          required: true,
          content: {
            'multipart/form-data': {
              schema: {
                type: 'object',
                required: ['file'],
                properties: {
                  file: {
                    type: 'string',
                    format: 'binary',
                    description: 'MP4 video file.',
                  },
                  title: {
                    type: 'string',
                    description:
                      'Optional episode title. Defaults to the uploaded filename without extension.',
                  },
                  description: {
                    type: 'string',
                    description:
                      'Optional episode description. Defaults to "Episode generated from {filename}.".',
                  },
                },
              },
            },
          },
        },
        responses: {
          '200': {
            description: 'Upload processed successfully.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: [
                    'success',
                    'title',
                    'description',
                    'audioUrl',
                    'feedUrl',
                    'processingTimeMs',
                  ],
                  properties: {
                    success: {
                      type: 'boolean',
                      example: true,
                    },
                    title: {
                      type: 'string',
                      example: 'Episode One',
                    },
                    description: {
                      type: 'string',
                      example: 'Episode generated from episode.mp4.',
                    },
                    audioUrl: {
                      type: 'string',
                      format: 'uri',
                    },
                    feedUrl: {
                      type: 'string',
                      format: 'uri',
                    },
                    processingTimeMs: {
                      type: 'number',
                      example: 1250,
                    },
                  },
                },
              },
            },
          },
          '500': {
            description: 'Upload processing failed.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['success', 'error'],
                  properties: {
                    success: {
                      type: 'boolean',
                      example: false,
                    },
                    error: {
                      type: 'object',
                      required: ['code', 'message'],
                      properties: {
                        code: {
                          type: 'string',
                        },
                        message: {
                          type: 'string',
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/health': {
      get: {
        summary: 'Health check',
        responses: {
          '200': {
            description: 'Service health status.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status', 'timestamp', 'uptime'],
                  properties: {
                    status: {
                      type: 'string',
                      example: 'ok',
                    },
                    timestamp: {
                      type: 'string',
                      format: 'date-time',
                    },
                    uptime: {
                      type: 'number',
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/api/v1/ready': {
      get: {
        summary: 'Readiness check',
        description:
          'Checks whether FFmpeg, local writable directories, and required production config are ready.',
        responses: {
          '200': {
            description: 'Service is ready to receive traffic.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status', 'checks'],
                  properties: {
                    status: {
                      type: 'string',
                      example: 'ready',
                    },
                    checks: {
                      type: 'object',
                      required: ['ffmpeg', 'uploads', 'audio', 'feed', 'config'],
                      properties: {
                        ffmpeg: {
                          type: 'string',
                          example: 'ok',
                        },
                        uploads: {
                          type: 'string',
                          example: 'ok',
                        },
                        audio: {
                          type: 'string',
                          example: 'ok',
                        },
                        feed: {
                          type: 'string',
                          example: 'ok',
                        },
                        config: {
                          type: 'string',
                          example: 'ok',
                        },
                      },
                    },
                  },
                },
              },
            },
          },
          '503': {
            description: 'Service is not ready to receive traffic.',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  required: ['status', 'checks'],
                  properties: {
                    status: {
                      type: 'string',
                      example: 'not ready',
                    },
                    checks: {
                      type: 'object',
                      additionalProperties: {
                        type: 'string',
                        enum: ['ok', 'fail'],
                      },
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
    '/feed.xml': {
      get: {
        summary: 'RSS feed',
        responses: {
          '200': {
            description: 'Generated podcast RSS feed.',
            content: {
              'application/rss+xml': {
                schema: {
                  type: 'string',
                },
              },
            },
          },
        },
      },
    },
    '/audio/{filename}': {
      get: {
        summary: 'Audio file',
        parameters: [
          {
            name: 'filename',
            in: 'path',
            required: true,
            schema: {
              type: 'string',
            },
          },
        ],
        responses: {
          '200': {
            description: 'Generated MP3 audio file.',
            content: {
              'audio/mpeg': {
                schema: {
                  type: 'string',
                  format: 'binary',
                },
              },
            },
          },
        },
      },
    },
  },
};

const options: OAS3Options = {
  definition,
  apis: [],
};

export const swaggerSpec = swaggerJSDoc(options);

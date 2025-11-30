import { resolve } from 'path';

export const config = {
    // Server
    port: 3456,
    host: '0.0.0.0',

    // Database
    dbPath: resolve(import.meta.dir, '../data/monitoring.db'),

    // Health Check
    healthCheck: {
        defaultInterval: 60, // seconds
        timeout: 30, // seconds
        retryCount: 3,
    },

    // SSH
    ssh: {
        defaultPort: 22,
        keepaliveInterval: 10000,
        readyTimeout: 30000,
    },

    // Agent
    agent: {
        port: 9100, // Port untuk agent di target server
        reportInterval: 30, // seconds
    },
};

// Status constants
export const ServerStatus = {
    UP: 'up',
    DOWN: 'down',
    DEGRADED: 'degraded',
    UNKNOWN: 'unknown',
    PENDING: 'pending',
} as const;

export type ServerStatusType = (typeof ServerStatus)[keyof typeof ServerStatus];

// Monitor types
export const MonitorType = {
    PING: 'ping',           // Simple SSH connectivity check
    HTTP: 'http',           // HTTP endpoint check via SSH
    TCP: 'tcp',             // TCP port check
    DOCKER: 'docker',       // Docker container status
    PROCESS: 'process',     // Process running check
    DISK: 'disk',           // Disk space check
    MEMORY: 'memory',       // Memory usage check
    CUSTOM: 'custom',       // Custom command
} as const;

export type MonitorTypeValue = (typeof MonitorType)[keyof typeof MonitorType];

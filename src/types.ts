// Type definitions

export interface JumpServer {
    id: string;
    name: string;
    host: string;
    port: number;
    username: string;
    auth_type: 'key' | 'password';
    private_key_path?: string;
    password?: string;
    is_active: number;
    created_at: string;
    updated_at: string;
}

export type ServerEnvironment = 'production' | 'staging' | 'development';

export interface Server {
    id: string;
    name: string;
    host: string;
    port: number;
    username: string;
    auth_type: 'key' | 'password';
    private_key_path?: string;
    password?: string;
    jump_server_id?: string;
    environment: ServerEnvironment;
    status: 'up' | 'down' | 'degraded' | 'unknown' | 'pending';
    last_check_at?: string;
    is_active: number;
    created_at: string;
    updated_at: string;
}

export interface Monitor {
    id: string;
    server_id: string;
    name: string;
    type: 'ping' | 'http' | 'tcp' | 'ssl' | 'docker' | 'process' | 'disk' | 'memory' | 'custom';
    config: string; // JSON string
    interval_seconds: number;
    timeout_seconds: number;
    is_active: number;
    created_at: string;
    updated_at: string;
}

// Monitor config types for type safety
export interface HttpMonitorConfig {
    url: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
    headers?: Record<string, string>;
    body?: string;
    expectedStatus?: number;
    expectedBody?: string; // substring match
    timeout?: number;
    followRedirects?: boolean;
    validateSsl?: boolean;
}

export interface TcpMonitorConfig {
    host: string;
    port: number;
    timeout?: number;
}

export interface SslMonitorConfig {
    host: string;
    port?: number; // default 443
    warningDays?: number; // alert if expires within this many days (default 30)
    criticalDays?: number; // critical alert if expires within this many days (default 7)
}

export interface CustomScriptConfig {
    script: string; // script content or path
    expectedExitCode?: number; // default 0
    expectedOutput?: string; // substring match
    timeout?: number;
}

export interface MonitorResult {
    id: number;
    monitor_id: string;
    status: 'success' | 'failure' | 'timeout' | 'error';
    response_time_ms?: number;
    message?: string;
    details?: string; // JSON string
    checked_at: string;
}

export interface ErrorLog {
    id: number;
    server_id: string;
    app_name?: string;
    level: 'debug' | 'info' | 'warning' | 'error' | 'critical';
    message: string;
    stack_trace?: string;
    metadata?: string; // JSON string
    created_at: string;
}

export interface AgentToken {
    id: string;
    server_id: string;
    token: string;
    is_active: number;
    last_seen_at?: string;
    created_at: string;
}

// API Request/Response types
export interface CreateServerRequest {
    name: string;
    host: string;
    port?: number;
    username: string;
    auth_type?: 'key' | 'password';
    private_key_path?: string;
    password?: string;
    jump_server_id?: string;
    environment?: ServerEnvironment;
}

export interface CreateJumpServerRequest {
    name: string;
    host: string;
    port?: number;
    username: string;
    auth_type?: 'key' | 'password';
    private_key_path?: string;
    password?: string;
}

export interface CreateMonitorRequest {
    server_id: string;
    name: string;
    type: Monitor['type'];
    config?: Record<string, any>;
    interval_seconds?: number;
    timeout_seconds?: number;
}

export interface HealthCheckResult {
    serverId: string;
    serverName: string;
    status: 'up' | 'down' | 'degraded';
    responseTime: number;
    message?: string;
    checkedAt: Date;
}

export interface SSHConnectionOptions {
    host: string;
    port: number;
    username: string;
    privateKey?: string;
    password?: string;
    jumpServer?: {
        host: string;
        port: number;
        username: string;
        privateKey?: string;
        password?: string;
    };
}

// Docker types
export interface DockerContainer {
    id: string;
    name: string;
    image: string;
    status: string;
    state: 'running' | 'exited' | 'paused' | 'restarting' | 'dead' | 'created';
    ports: string;
    created: string;
    size?: string;
}

export interface DockerImage {
    id: string;
    repository: string;
    tag: string;
    size: string;
    created: string;
}

export interface DockerStats {
    containerId: string;
    name: string;
    cpuPercent: string;
    memUsage: string;
    memPercent: string;
    netIO: string;
    blockIO: string;
}

export interface DockerAuditLog {
    id: number;
    server_id: string;
    container_id?: string;
    command: string;
    result?: string;
    executed_at: string;
}

// Statistics types
export interface UptimeStats {
    serverId: string;
    serverName: string;
    period: '24h' | '7d' | '30d' | '90d';
    totalChecks: number;
    successfulChecks: number;
    failedChecks: number;
    uptimePercentage: number;
    avgResponseTime: number;
    minResponseTime: number;
    maxResponseTime: number;
    lastDowntime?: string;
    currentStreak: number; // consecutive successful checks
}

export interface ResponseTimeData {
    timestamp: string;
    responseTime: number;
    status: 'success' | 'failure' | 'timeout' | 'error';
}

export interface ResponseTimeGraph {
    serverId: string;
    serverName: string;
    period: '1h' | '6h' | '24h' | '7d' | '30d';
    dataPoints: ResponseTimeData[];
    avgResponseTime: number;
    p95ResponseTime: number;
    p99ResponseTime: number;
}

// SSL Certificate types
export interface SslCertificateInfo {
    subject: string;
    issuer: string;
    validFrom: string;
    validTo: string;
    daysUntilExpiry: number;
    isExpired: boolean;
    isWarning: boolean; // within warning threshold
    isCritical: boolean; // within critical threshold
    serialNumber?: string;
    fingerprint?: string;
}

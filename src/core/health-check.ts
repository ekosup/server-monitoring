import { db } from '../db';
import { sshManager } from './ssh-manager';
import type { Server, JumpServer, Monitor, MonitorResult, SSHConnectionOptions, HttpMonitorConfig, TcpMonitorConfig, SslMonitorConfig, CustomScriptConfig } from '../types';

/**
 * Health Check Service - Performs health checks on servers
 */
export class HealthCheckService {
    /**
     * Build SSH connection options for a server
     */
    private buildConnectionOptions(server: Server, jumpServer?: JumpServer): SSHConnectionOptions {
        const options: SSHConnectionOptions = {
            host: server.host,
            port: server.port,
            username: server.username,
            privateKey: server.private_key_path,
            password: server.password,
        };

        if (jumpServer) {
            options.jumpServer = {
                host: jumpServer.host,
                port: jumpServer.port,
                username: jumpServer.username,
                privateKey: jumpServer.private_key_path,
                password: jumpServer.password,
            };
        }

        return options;
    }

    /**
     * Get jump server for a server
     */
    private getJumpServer(jumpServerId?: string): JumpServer | undefined {
        if (!jumpServerId) return undefined;

        return db.query('SELECT * FROM jump_servers WHERE id = ? AND is_active = 1')
            .get(jumpServerId) as JumpServer | undefined;
    }

    /**
     * Perform health check based on monitor type
     */
    async performCheck(monitor: Monitor, server: Server): Promise<{
        status: 'success' | 'failure' | 'timeout' | 'error';
        responseTime: number;
        message?: string;
        details?: any;
    }> {
        const jumpServer = this.getJumpServer(server.jump_server_id);
        const options = this.buildConnectionOptions(server, jumpServer);
        const config = JSON.parse(monitor.config || '{}');

        try {
            switch (monitor.type) {
                case 'ping': {
                    const result = await sshManager.ping(options);
                    return {
                        status: result.success ? 'success' : 'failure',
                        responseTime: result.responseTime,
                        message: result.message,
                    };
                }

                case 'http': {
                    // Use advanced HTTP check with all options
                    const httpConfig = config as HttpMonitorConfig;
                    const result = await sshManager.checkHttpAdvanced(options, {
                        url: httpConfig.url || `http://localhost:${httpConfig.port || 80}`,
                        method: httpConfig.method,
                        headers: httpConfig.headers,
                        body: httpConfig.body,
                        expectedStatus: httpConfig.expectedStatus,
                        expectedBody: httpConfig.expectedBody,
                        timeout: httpConfig.timeout || monitor.timeout_seconds,
                        followRedirects: httpConfig.followRedirects,
                        validateSsl: httpConfig.validateSsl,
                    });
                    return {
                        status: result.success ? 'success' : 'failure',
                        responseTime: result.responseTime,
                        message: result.message,
                        details: {
                            statusCode: result.statusCode,
                            bodyMatch: result.bodyMatch,
                            responseBody: result.responseBody,
                        },
                    };
                }

                case 'tcp': {
                    const tcpConfig = config as TcpMonitorConfig;
                    const result = await sshManager.checkTcp(options, {
                        host: tcpConfig.host || 'localhost',
                        port: tcpConfig.port || 80,
                        timeout: tcpConfig.timeout || monitor.timeout_seconds,
                    });
                    return {
                        status: result.success ? 'success' : 'failure',
                        responseTime: result.responseTime,
                        message: result.message,
                    };
                }

                case 'ssl': {
                    const sslConfig = config as SslMonitorConfig;
                    const result = await sshManager.checkSsl(options, {
                        host: sslConfig.host || server.host,
                        port: sslConfig.port || 443,
                        warningDays: sslConfig.warningDays || 30,
                        criticalDays: sslConfig.criticalDays || 7,
                    });
                    return {
                        status: result.success ? 'success' : 'failure',
                        responseTime: result.responseTime,
                        message: result.message,
                        details: result.certificate,
                    };
                }

                case 'custom': {
                    const scriptConfig = config as CustomScriptConfig;
                    const result = await sshManager.runCustomScript(options, {
                        script: scriptConfig.script,
                        expectedExitCode: scriptConfig.expectedExitCode,
                        expectedOutput: scriptConfig.expectedOutput,
                        timeout: scriptConfig.timeout || monitor.timeout_seconds,
                    });
                    return {
                        status: result.success ? 'success' : 'failure',
                        responseTime: result.responseTime,
                        message: result.message,
                        details: {
                            exitCode: result.exitCode,
                            stdout: result.stdout.substring(0, 500),
                            stderr: result.stderr.substring(0, 500),
                        },
                    };
                }

                default:
                    return {
                        status: 'error',
                        responseTime: 0,
                        message: `Unknown monitor type: ${monitor.type}`,
                    };
            }
        } catch (error: any) {
            return {
                status: 'error',
                responseTime: 0,
                message: error.message,
            };
        }
    }

    /**
     * Run health check for a specific server
     */
    async checkServer(serverId: string): Promise<{
        server: Server;
        results: Array<{
            monitor: Monitor;
            result: MonitorResult;
        }>;
    }> {
        const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as Server;

        if (!server) {
            throw new Error(`Server not found: ${serverId}`);
        }

        const monitors = db.query(
            'SELECT * FROM monitors WHERE server_id = ? AND is_active = 1'
        ).all(serverId) as Monitor[];

        const results: Array<{ monitor: Monitor; result: MonitorResult }> = [];
        let overallStatus: 'up' | 'down' | 'degraded' = 'up';
        let failCount = 0;

        for (const monitor of monitors) {
            const checkResult = await this.performCheck(monitor, server);

            // Save result to database
            db.run(`
        INSERT INTO monitor_results (monitor_id, status, response_time_ms, message, details)
        VALUES (?, ?, ?, ?, ?)
      `, [monitor.id,
            checkResult.status,
            checkResult.responseTime,
            checkResult.message || null,
            checkResult.details ? JSON.stringify(checkResult.details) : null
            ]);

            // Get the last inserted id
            const lastId = db.query('SELECT last_insert_rowid() as id').get() as { id: number };

            const result: MonitorResult = {
                id: lastId.id,
                monitor_id: monitor.id,
                status: checkResult.status,
                response_time_ms: checkResult.responseTime,
                message: checkResult.message,
                details: checkResult.details ? JSON.stringify(checkResult.details) : undefined,
                checked_at: new Date().toISOString(),
            };

            results.push({ monitor, result });

            if (checkResult.status !== 'success') {
                failCount++;
            }
        }

        // Determine overall status
        if (failCount === monitors.length && monitors.length > 0) {
            overallStatus = 'down';
        } else if (failCount > 0) {
            overallStatus = 'degraded';
        }

        // Update server status
        db.run(`
      UPDATE servers SET status = ?, last_check_at = datetime('now'), updated_at = datetime('now')
      WHERE id = ?
    `, [overallStatus, serverId]);

        return {
            server: { ...server, status: overallStatus },
            results,
        };
    }

    /**
     * Run health check for all active servers
     */
    async checkAllServers(): Promise<Array<{
        server: Server;
        results: Array<{ monitor: Monitor; result: MonitorResult }>;
    }>> {
        const servers = db.query('SELECT * FROM servers WHERE is_active = 1').all() as Server[];
        const allResults = [];

        for (const server of servers) {
            try {
                const result = await this.checkServer(server.id);
                allResults.push(result);
            } catch (error: any) {
                console.error(`Error checking server ${server.name}:`, error.message);

                // Update server status to unknown on error
                db.run(`
          UPDATE servers SET status = 'unknown', updated_at = datetime('now')
          WHERE id = ?
        `, [server.id]);
            }
        }

        return allResults;
    }

    /**
     * Quick ping test for a server
     */
    async quickPing(serverId: string): Promise<{
        success: boolean;
        responseTime: number;
        message?: string;
    }> {
        const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as Server;

        if (!server) {
            throw new Error(`Server not found: ${serverId}`);
        }

        const jumpServer = this.getJumpServer(server.jump_server_id);
        const options = this.buildConnectionOptions(server, jumpServer);

        return sshManager.ping(options);
    }

    /**
     * Get system info for a server
     */
    async getServerInfo(serverId: string) {
        const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as Server;

        if (!server) {
            throw new Error(`Server not found: ${serverId}`);
        }

        const jumpServer = this.getJumpServer(server.jump_server_id);
        const options = this.buildConnectionOptions(server, jumpServer);

        return sshManager.getSystemInfo(options);
    }
}

// Singleton instance
export const healthCheckService = new HealthCheckService();

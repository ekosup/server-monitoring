import { sshManager } from './ssh-manager';
import { db } from '../db';
import type { Server, JumpServer } from '../types';

/**
 * Docker container info from `docker ps`
 */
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

/**
 * Docker image info
 */
export interface DockerImage {
    id: string;
    repository: string;
    tag: string;
    size: string;
    created: string;
}

/**
 * Docker container stats
 */
export interface DockerStats {
    containerId: string;
    name: string;
    cpuPercent: string;
    memUsage: string;
    memPercent: string;
    netIO: string;
    blockIO: string;
}

/**
 * Audit log entry
 */
export interface DockerAuditLog {
    id: number;
    server_id: string;
    container_id?: string;
    command: string;
    result?: string;
    executed_at: string;
}

/**
 * Allowed docker commands (whitelist for security)
 */
const ALLOWED_COMMANDS = [
    'ps',
    'logs',
    'start',
    'stop',
    'restart',
    'stats',
    'inspect',
    'images',
    'top',
];

/**
 * Dangerous flags that should be blocked
 */
const BLOCKED_FLAGS = [
    '--privileged',
    '-v /:/host',
    '--pid=host',
    '--network=host',
    'rm -f',
    'rmi -f',
];

/**
 * Docker Manager - Execute docker commands via SSH jump server
 */
export class DockerManager {
    /**
     * Validate docker command for security
     */
    private validateCommand(command: string): { valid: boolean; reason?: string } {
        const parts = command.trim().split(/\s+/);
        const dockerCmd = parts[0];

        // Check if command is in whitelist
        if (!ALLOWED_COMMANDS.includes(dockerCmd)) {
            return { valid: false, reason: `Command '${dockerCmd}' is not allowed` };
        }

        // Check for dangerous flags
        for (const flag of BLOCKED_FLAGS) {
            if (command.includes(flag)) {
                return { valid: false, reason: `Dangerous flag detected: ${flag}` };
            }
        }

        return { valid: true };
    }

    /**
     * Log docker command execution for audit
     */
    private logAudit(serverId: string, command: string, containerId?: string, result?: string) {
        try {
            const stmt = db.prepare(`
                INSERT INTO docker_audit_logs (server_id, container_id, command, result)
                VALUES (?, ?, ?, ?)
            `);
            stmt.run(serverId, containerId || null, command, result || null);
        } catch (err) {
            console.error('[DockerManager] Failed to log audit:', err);
        }
    }

    /**
     * Execute docker command on remote server via jump server
     */
    async execDockerCommand(
        server: Server,
        jumpServer: JumpServer | null,
        command: string,
        containerId?: string
    ): Promise<{ success: boolean; output: string; error?: string }> {
        // Validate command
        const validation = this.validateCommand(command);
        if (!validation.valid) {
            return { success: false, output: '', error: validation.reason };
        }

        const fullCommand = `docker ${command}`;
        console.log(`[DockerManager] Executing: ${fullCommand} on ${server.host}`);

        try {
            let output: string;

            if (jumpServer) {
                // Execute via jump server
                const result = await sshManager.execViaJump(
                    {
                        host: server.host,
                        port: server.port,
                        username: server.username,
                        jumpServer: {
                            host: jumpServer.host,
                            port: jumpServer.port,
                            username: jumpServer.username,
                            privateKey: jumpServer.private_key_path,
                        },
                    },
                    fullCommand
                );
                output = result.stdout || result.stderr;
            } else {
                // Direct connection
                const conn = await sshManager.connectDirect({
                    host: server.host,
                    port: server.port,
                    username: server.username,
                    privateKeyPath: server.private_key_path,
                    password: server.password,
                });

                output = await new Promise((resolve, reject) => {
                    conn.exec(fullCommand, (err, stream) => {
                        if (err) {
                            conn.end();
                            reject(err);
                            return;
                        }

                        let data = '';
                        let errorData = '';

                        stream.on('data', (chunk: Buffer) => {
                            data += chunk.toString();
                        });

                        stream.stderr.on('data', (chunk: Buffer) => {
                            errorData += chunk.toString();
                        });

                        stream.on('close', () => {
                            conn.end();
                            if (errorData && !data) {
                                reject(new Error(errorData));
                            } else {
                                resolve(data);
                            }
                        });
                    });
                });
            }

            // Log audit
            this.logAudit(server.id, fullCommand, containerId, 'success');

            return { success: true, output: output.trim() };
        } catch (err: any) {
            const errorMsg = err.message || 'Unknown error';
            this.logAudit(server.id, fullCommand, containerId, `error: ${errorMsg}`);
            return { success: false, output: '', error: errorMsg };
        }
    }

    /**
     * List all containers on a server
     */
    async listContainers(
        server: Server,
        jumpServer: JumpServer | null,
        all: boolean = true
    ): Promise<{ success: boolean; containers: DockerContainer[]; error?: string }> {
        const cmd = all
            ? 'ps -a --format "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.State}}|{{.Ports}}|{{.CreatedAt}}"'
            : 'ps --format "{{.ID}}|{{.Names}}|{{.Image}}|{{.Status}}|{{.State}}|{{.Ports}}|{{.CreatedAt}}"';

        const result = await this.execDockerCommand(server, jumpServer, cmd);

        if (!result.success) {
            return { success: false, containers: [], error: result.error };
        }

        const containers: DockerContainer[] = [];
        const lines = result.output.split('\n').filter((l) => l.trim());

        for (const line of lines) {
            const parts = line.split('|');
            if (parts.length >= 5) {
                containers.push({
                    id: parts[0],
                    name: parts[1],
                    image: parts[2],
                    status: parts[3],
                    state: parts[4] as DockerContainer['state'],
                    ports: parts[5] || '',
                    created: parts[6] || '',
                });
            }
        }

        return { success: true, containers };
    }

    /**
     * Get container details
     */
    async inspectContainer(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string
    ): Promise<{ success: boolean; data?: any; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `inspect ${containerId}`,
            containerId
        );

        if (!result.success) {
            return { success: false, error: result.error };
        }

        try {
            const data = JSON.parse(result.output);
            return { success: true, data: data[0] };
        } catch {
            return { success: false, error: 'Failed to parse container info' };
        }
    }

    /**
     * Start a container
     */
    async startContainer(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string
    ): Promise<{ success: boolean; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `start ${containerId}`,
            containerId
        );
        return { success: result.success, error: result.error };
    }

    /**
     * Stop a container
     */
    async stopContainer(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string
    ): Promise<{ success: boolean; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `stop ${containerId}`,
            containerId
        );
        return { success: result.success, error: result.error };
    }

    /**
     * Restart a container
     */
    async restartContainer(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string
    ): Promise<{ success: boolean; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `restart ${containerId}`,
            containerId
        );
        return { success: result.success, error: result.error };
    }

    /**
     * Get container logs
     */
    async getContainerLogs(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string,
        tail: number = 100
    ): Promise<{ success: boolean; logs: string; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `logs --tail ${tail} ${containerId}`,
            containerId
        );
        return { success: result.success, logs: result.output, error: result.error };
    }

    /**
     * Get container stats (one-shot)
     */
    async getContainerStats(
        server: Server,
        jumpServer: JumpServer | null,
        containerId?: string
    ): Promise<{ success: boolean; stats: DockerStats[]; error?: string }> {
        const target = containerId || '';
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `stats --no-stream --format "{{.ID}}|{{.Name}}|{{.CPUPerc}}|{{.MemUsage}}|{{.MemPerc}}|{{.NetIO}}|{{.BlockIO}}" ${target}`,
            containerId
        );

        if (!result.success) {
            return { success: false, stats: [], error: result.error };
        }

        const stats: DockerStats[] = [];
        const lines = result.output.split('\n').filter((l) => l.trim());

        for (const line of lines) {
            const parts = line.split('|');
            if (parts.length >= 7) {
                stats.push({
                    containerId: parts[0],
                    name: parts[1],
                    cpuPercent: parts[2],
                    memUsage: parts[3],
                    memPercent: parts[4],
                    netIO: parts[5],
                    blockIO: parts[6],
                });
            }
        }

        return { success: true, stats };
    }

    /**
     * List Docker images
     */
    async listImages(
        server: Server,
        jumpServer: JumpServer | null
    ): Promise<{ success: boolean; images: DockerImage[]; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            'images --format "{{.ID}}|{{.Repository}}|{{.Tag}}|{{.Size}}|{{.CreatedAt}}"'
        );

        if (!result.success) {
            return { success: false, images: [], error: result.error };
        }

        const images: DockerImage[] = [];
        const lines = result.output.split('\n').filter((l) => l.trim());

        for (const line of lines) {
            const parts = line.split('|');
            if (parts.length >= 5) {
                images.push({
                    id: parts[0],
                    repository: parts[1],
                    tag: parts[2],
                    size: parts[3],
                    created: parts[4],
                });
            }
        }

        return { success: true, images };
    }

    /**
     * Get container top (running processes)
     */
    async getContainerTop(
        server: Server,
        jumpServer: JumpServer | null,
        containerId: string
    ): Promise<{ success: boolean; processes: string; error?: string }> {
        const result = await this.execDockerCommand(
            server,
            jumpServer,
            `top ${containerId}`,
            containerId
        );
        return { success: result.success, processes: result.output, error: result.error };
    }

    /**
     * Docker Compose up
     */
    async composeUp(
        server: Server,
        jumpServer: JumpServer | null,
        composePath: string,
        detach: boolean = true
    ): Promise<{ success: boolean; output: string; error?: string }> {
        // Note: compose command is handled differently
        const flags = detach ? '-d' : '';
        const cmd = `cd ${composePath} && docker compose up ${flags}`.trim();

        // Execute raw command since it's not a direct docker subcommand
        console.log(`[DockerManager] Compose up: ${cmd}`);

        try {
            let output: string;

            if (jumpServer) {
                const result = await sshManager.execViaJump(
                    {
                        host: server.host,
                        port: server.port,
                        username: server.username,
                        jumpServer: {
                            host: jumpServer.host,
                            port: jumpServer.port,
                            username: jumpServer.username,
                            privateKey: jumpServer.private_key_path,
                        },
                    },
                    cmd
                );
                output = result.stdout || result.stderr;
            } else {
                throw new Error('Direct connection not implemented for compose');
            }

            this.logAudit(server.id, cmd, undefined, 'success');
            return { success: true, output };
        } catch (err: any) {
            this.logAudit(server.id, cmd, undefined, `error: ${err.message}`);
            return { success: false, output: '', error: err.message };
        }
    }

    /**
     * Docker Compose down
     */
    async composeDown(
        server: Server,
        jumpServer: JumpServer | null,
        composePath: string
    ): Promise<{ success: boolean; output: string; error?: string }> {
        const cmd = `cd ${composePath} && docker compose down`;

        console.log(`[DockerManager] Compose down: ${cmd}`);

        try {
            let output: string;

            if (jumpServer) {
                const result = await sshManager.execViaJump(
                    {
                        host: server.host,
                        port: server.port,
                        username: server.username,
                        jumpServer: {
                            host: jumpServer.host,
                            port: jumpServer.port,
                            username: jumpServer.username,
                            privateKey: jumpServer.private_key_path,
                        },
                    },
                    cmd
                );
                output = result.stdout || result.stderr;
            } else {
                throw new Error('Direct connection not implemented for compose');
            }

            this.logAudit(server.id, cmd, undefined, 'success');
            return { success: true, output };
        } catch (err: any) {
            this.logAudit(server.id, cmd, undefined, `error: ${err.message}`);
            return { success: false, output: '', error: err.message };
        }
    }

    /**
     * Docker Compose restart
     */
    async composeRestart(
        server: Server,
        jumpServer: JumpServer | null,
        composePath: string,
        serviceName?: string
    ): Promise<{ success: boolean; output: string; error?: string }> {
        const service = serviceName || '';
        const cmd = `cd ${composePath} && docker compose restart ${service}`.trim();

        console.log(`[DockerManager] Compose restart: ${cmd}`);

        try {
            let output: string;

            if (jumpServer) {
                const result = await sshManager.execViaJump(
                    {
                        host: server.host,
                        port: server.port,
                        username: server.username,
                        jumpServer: {
                            host: jumpServer.host,
                            port: jumpServer.port,
                            username: jumpServer.username,
                            privateKey: jumpServer.private_key_path,
                        },
                    },
                    cmd
                );
                output = result.stdout || result.stderr;
            } else {
                throw new Error('Direct connection not implemented for compose');
            }

            this.logAudit(server.id, cmd, undefined, 'success');
            return { success: true, output };
        } catch (err: any) {
            this.logAudit(server.id, cmd, undefined, `error: ${err.message}`);
            return { success: false, output: '', error: err.message };
        }
    }

    /**
     * Get audit logs for a server
     */
    getAuditLogs(serverId: string, limit: number = 50): DockerAuditLog[] {
        const stmt = db.prepare(`
            SELECT * FROM docker_audit_logs 
            WHERE server_id = ? 
            ORDER BY executed_at DESC 
            LIMIT ?
        `);
        return stmt.all(serverId, limit) as DockerAuditLog[];
    }
}

// Export singleton
export const dockerManager = new DockerManager();

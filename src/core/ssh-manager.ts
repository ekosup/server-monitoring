import { Client, type ConnectConfig, type ClientChannel } from 'ssh2';
import { readFileSync, existsSync } from 'fs';
import { homedir } from 'os';
import type { SSHConnectionOptions, SslCertificateInfo } from '../types';

/**
 * SSH Manager - Handles SSH connections including multi-hop through jump servers
 */
export class SSHManager {
    private connections: Map<string, Client> = new Map();

    /**
     * Expand ~ to home directory
     */
    private expandPath(path: string): string {
        if (path.startsWith('~')) {
            return path.replace('~', homedir());
        }
        return path;
    }

    /**
     * Read private key from file
     */
    private readPrivateKey(keyPath: string): Buffer | undefined {
        const expandedPath = this.expandPath(keyPath);
        console.log(`[SSH] Reading private key from: ${expandedPath}`);
        if (existsSync(expandedPath)) {
            const key = readFileSync(expandedPath);
            console.log(`[SSH] Private key loaded (${key.length} bytes)`);
            return key;
        }
        console.error(`[SSH] ERROR: SSH key not found: ${expandedPath}`);
        return undefined;
    }

    /**
     * Create direct SSH connection
     */
    async connectDirect(options: {
        host: string;
        port: number;
        username: string;
        privateKeyPath?: string;
        password?: string;
    }): Promise<Client> {
        return new Promise((resolve, reject) => {
            console.log(`[SSH] Connecting directly to ${options.host}:${options.port} as ${options.username}`);
            const conn = new Client();

            const config: ConnectConfig = {
                host: options.host,
                port: options.port,
                username: options.username,
                readyTimeout: 30000,
                keepaliveInterval: 10000,
            };

            if (options.privateKeyPath) {
                const privateKey = this.readPrivateKey(options.privateKeyPath);
                if (privateKey) {
                    config.privateKey = privateKey;
                } else {
                    reject(new Error(`SSH key not found: ${options.privateKeyPath}`));
                    return;
                }
            } else if (options.password) {
                config.password = options.password;
            } else {
                reject(new Error('No authentication method provided (neither key nor password)'));
                return;
            }

            conn.on('ready', () => {
                console.log(`[SSH] Connected to ${options.host}!`);
                resolve(conn);
            });

            conn.on('error', (err) => {
                console.error(`[SSH] Connection error to ${options.host}:`, err.message);
                reject(err);
            });

            conn.connect(config);
        });
    }

    /**
     * Create SSH connection through jump server (SSH tunneling)
     * Uses ProxyJump-style: executes SSH from jump server to target
     */
    async connectThroughJump(options: SSHConnectionOptions): Promise<Client> {
        if (!options.jumpServer) {
            throw new Error('Jump server configuration required');
        }

        const { jumpServer } = options;

        console.log(`[SSH] Connecting through jump server: ${jumpServer.host}:${jumpServer.port}`);
        console.log(`[SSH] Jump server user: ${jumpServer.username}`);
        console.log(`[SSH] Target: ${options.host}:${options.port} as ${options.username}`);

        // First, connect to jump server
        const jumpConn = await this.connectDirect({
            host: jumpServer.host,
            port: jumpServer.port,
            username: jumpServer.username,
            privateKeyPath: jumpServer.privateKey,
            password: jumpServer.password,
        });
        console.log(`[SSH] Connected to jump server!`);

        return new Promise((resolve, reject) => {
            // Create a forwarded connection to target through jump server
            jumpConn.forwardOut(
                '127.0.0.1',
                0,
                options.host,
                options.port,
                (err, stream) => {
                    if (err) {
                        jumpConn.end();
                        reject(err);
                        return;
                    }

                    // Now connect to target using the forwarded stream
                    const targetConn = new Client();

                    const config: ConnectConfig = {
                        sock: stream,
                        username: options.username,
                        readyTimeout: 30000,
                    };

                    // For target auth, we have options:
                    // 1. Use target's password if provided
                    // 2. Use target's specific key if provided AND different from jump key
                    // 3. Try agent forwarding (if SSH agent has the key)

                    if (options.password) {
                        console.log(`[SSH] Target auth: using password`);
                        config.password = options.password;
                    } else if (options.privateKey && options.privateKey !== jumpServer.privateKey) {
                        // Only use local key if it's explicitly different from jump server key
                        console.log(`[SSH] Target auth: using specific key ${options.privateKey}`);
                        const privateKey = this.readPrivateKey(options.privateKey);
                        if (privateKey) {
                            config.privateKey = privateKey;
                        }
                    } else {
                        // Try SSH agent (keys loaded in ssh-agent)
                        console.log(`[SSH] Target auth: trying SSH agent`);
                        config.agent = process.env.SSH_AUTH_SOCK;
                    }

                    targetConn.on('ready', () => {
                        console.log(`[SSH] Connected to target ${options.host} via jump server!`);
                        // Store reference to jump connection for cleanup
                        (targetConn as any)._jumpConnection = jumpConn;
                        resolve(targetConn);
                    });

                    targetConn.on('error', (err) => {
                        console.error(`[SSH] Target connection error:`, err.message);
                        jumpConn.end();
                        reject(err);
                    });

                    targetConn.on('close', () => {
                        jumpConn.end();
                    });

                    targetConn.connect(config);
                }
            );
        });
    }

    /**
     * Ping target server by executing SSH command from jump server
     * This is useful when the SSH key for target is on the jump server
     */
    async pingViaJumpExec(options: SSHConnectionOptions): Promise<{
        success: boolean;
        responseTime: number;
        message?: string;
    }> {
        if (!options.jumpServer) {
            throw new Error('Jump server configuration required');
        }

        const startTime = Date.now();
        const { jumpServer } = options;

        console.log(`[SSH] Ping via jump exec: ${options.host}:${options.port}`);

        try {
            // Connect to jump server
            const jumpConn = await this.connectDirect({
                host: jumpServer.host,
                port: jumpServer.port,
                username: jumpServer.username,
                privateKeyPath: jumpServer.privateKey,
                password: jumpServer.password,
            });

            // Execute SSH command from jump server to target
            // Using -o options for non-interactive, quick timeout
            const sshCmd = `ssh -o ConnectTimeout=10 -o StrictHostKeyChecking=no -o BatchMode=yes -p ${options.port} ${options.username}@${options.host} 'echo pong && hostname'`;

            console.log(`[SSH] Executing on jump: ${sshCmd}`);

            const result = await this.exec(jumpConn, sshCmd);
            jumpConn.end();

            const responseTime = Date.now() - startTime;

            if (result.code === 0 && result.stdout.includes('pong')) {
                const hostname = result.stdout.trim().split('\n')[1] || options.host;
                return {
                    success: true,
                    responseTime,
                    message: `Connected to ${hostname}`,
                };
            }

            return {
                success: false,
                responseTime,
                message: result.stderr || result.stdout || 'SSH command failed',
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Execute command on target via jump server
     */
    async execViaJump(options: SSHConnectionOptions, command: string): Promise<{
        stdout: string;
        stderr: string;
        code: number;
    }> {
        if (!options.jumpServer) {
            throw new Error('Jump server configuration required');
        }

        const { jumpServer } = options;

        // Connect to jump server
        const jumpConn = await this.connectDirect({
            host: jumpServer.host,
            port: jumpServer.port,
            username: jumpServer.username,
            privateKeyPath: jumpServer.privateKey,
            password: jumpServer.password,
        });

        // Execute SSH command from jump server to target
        const sshCmd = `ssh -o ConnectTimeout=10 -o StrictHostKeyChecking=no -o BatchMode=yes -p ${options.port} ${options.username}@${options.host} '${command.replace(/'/g, "'\\''")}'`;

        const result = await this.exec(jumpConn, sshCmd);
        jumpConn.end();

        return result;
    }

    /**
     * Connect to a server (auto-detect if jump server is needed)
     */
    async connect(options: SSHConnectionOptions): Promise<Client> {
        if (options.jumpServer) {
            return this.connectThroughJump(options);
        }
        return this.connectDirect({
            host: options.host,
            port: options.port,
            username: options.username,
            privateKeyPath: options.privateKey,
            password: options.password,
        });
    }

    /**
     * Execute a command on remote server
     */
    async exec(conn: Client, command: string): Promise<{
        stdout: string;
        stderr: string;
        code: number;
    }> {
        return new Promise((resolve, reject) => {
            conn.exec(command, (err, stream) => {
                if (err) {
                    reject(err);
                    return;
                }

                let stdout = '';
                let stderr = '';

                stream.on('close', (code: number) => {
                    resolve({ stdout, stderr, code });
                });

                stream.on('data', (data: Buffer) => {
                    stdout += data.toString();
                });

                stream.stderr.on('data', (data: Buffer) => {
                    stderr += data.toString();
                });
            });
        });
    }

    /**
     * Ping test - check if server is reachable via SSH
     * If jump server is configured and direct connection fails, falls back to exec via jump
     */
    async ping(options: SSHConnectionOptions): Promise<{
        success: boolean;
        responseTime: number;
        message?: string;
    }> {
        // If there's a jump server, use the exec via jump approach
        // This handles the case where SSH key is on the jump server
        if (options.jumpServer) {
            console.log(`[SSH] Using pingViaJumpExec for ${options.host}`);
            return this.pingViaJumpExec(options);
        }

        const startTime = Date.now();

        try {
            const conn = await this.connect(options);

            // Execute simple command to verify connection
            const result = await this.exec(conn, 'echo "pong" && hostname');

            conn.end();

            const responseTime = Date.now() - startTime;

            if (result.code === 0) {
                return {
                    success: true,
                    responseTime,
                    message: `Connected to ${result.stdout.trim().split('\n')[1] || options.host}`,
                };
            }

            return {
                success: false,
                responseTime,
                message: result.stderr || 'Command failed',
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Check HTTP endpoint via SSH
     */
    async checkHttp(
        options: SSHConnectionOptions,
        config: { url: string; expectedStatus?: number; timeout?: number }
    ): Promise<{
        success: boolean;
        responseTime: number;
        statusCode?: number;
        message?: string;
    }> {
        const startTime = Date.now();

        try {
            const timeout = config.timeout || 10;
            const command = `curl -s -o /dev/null -w "%{http_code}" --connect-timeout ${timeout} "${config.url}"`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, command);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, command);
                conn.end();
            }

            const responseTime = Date.now() - startTime;
            const statusCode = parseInt(result.stdout.trim(), 10);
            const expectedStatus = config.expectedStatus || 200;

            return {
                success: statusCode === expectedStatus,
                responseTime,
                statusCode,
                message: statusCode === expectedStatus
                    ? `HTTP ${statusCode} OK`
                    : `Expected ${expectedStatus}, got ${statusCode}`,
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Check if a TCP port is open
     */
    async checkTcp(
        options: SSHConnectionOptions,
        config: { host: string; port: number; timeout?: number }
    ): Promise<{
        success: boolean;
        responseTime: number;
        message?: string;
    }> {
        const startTime = Date.now();

        try {
            const timeout = config.timeout || 5;
            // Use nc (netcat) or bash's /dev/tcp
            const command = `timeout ${timeout} bash -c 'echo > /dev/tcp/${config.host}/${config.port}' 2>/dev/null && echo "open" || echo "closed"`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, command);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, command);
                conn.end();
            }

            const responseTime = Date.now() - startTime;
            const isOpen = result.stdout.trim() === 'open';

            return {
                success: isOpen,
                responseTime,
                message: isOpen
                    ? `Port ${config.port} is open`
                    : `Port ${config.port} is closed`,
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Get system info from server
     */
    async getSystemInfo(options: SSHConnectionOptions): Promise<{
        success: boolean;
        data?: {
            hostname: string;
            uptime: string;
            loadAvg: string;
            memoryUsage: string;
            diskUsage: string;
        };
        message?: string;
    }> {
        try {
            const commands = [
                'hostname',
                'uptime -p 2>/dev/null || uptime',
                'cat /proc/loadavg | cut -d" " -f1-3',
                'free -h | grep Mem | awk \'{print $3"/"$2}\'',
                'df -h / | tail -1 | awk \'{print $3"/"$2" ("$5")"}\'',
            ];

            const fullCommand = commands.join(' && echo "---" && ');

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, fullCommand);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, fullCommand);
                conn.end();
            }

            if (result.code !== 0) {
                return { success: false, message: result.stderr };
            }

            const parts = result.stdout.split('---').map(s => s.trim());

            return {
                success: true,
                data: {
                    hostname: parts[0] || 'unknown',
                    uptime: parts[1] || 'unknown',
                    loadAvg: parts[2] || 'unknown',
                    memoryUsage: parts[3] || 'unknown',
                    diskUsage: parts[4] || 'unknown',
                },
            };
        } catch (error: any) {
            return {
                success: false,
                message: error.message,
            };
        }
    }

    /**
     * Check SSL certificate for a host
     */
    async checkSsl(
        options: SSHConnectionOptions,
        config: { host: string; port?: number; warningDays?: number; criticalDays?: number }
    ): Promise<{
        success: boolean;
        responseTime: number;
        certificate?: SslCertificateInfo;
        message?: string;
    }> {
        const startTime = Date.now();
        const port = config.port || 443;
        const warningDays = config.warningDays || 30;
        const criticalDays = config.criticalDays || 7;

        try {
            // Use openssl to get certificate info
            const command = `echo | openssl s_client -servername ${config.host} -connect ${config.host}:${port} 2>/dev/null | openssl x509 -noout -subject -issuer -dates -serial -fingerprint 2>/dev/null`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, command);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, command);
                conn.end();
            }

            const responseTime = Date.now() - startTime;

            if (result.code !== 0 || !result.stdout.trim()) {
                return {
                    success: false,
                    responseTime,
                    message: result.stderr || 'Failed to get SSL certificate',
                };
            }

            // Parse certificate info
            const lines = result.stdout.split('\n');
            const certInfo: Partial<SslCertificateInfo> = {};

            for (const line of lines) {
                if (line.startsWith('subject=')) {
                    certInfo.subject = line.replace('subject=', '').trim();
                } else if (line.startsWith('issuer=')) {
                    certInfo.issuer = line.replace('issuer=', '').trim();
                } else if (line.startsWith('notBefore=')) {
                    certInfo.validFrom = line.replace('notBefore=', '').trim();
                } else if (line.startsWith('notAfter=')) {
                    certInfo.validTo = line.replace('notAfter=', '').trim();
                } else if (line.startsWith('serial=')) {
                    certInfo.serialNumber = line.replace('serial=', '').trim();
                } else if (line.includes('Fingerprint=')) {
                    certInfo.fingerprint = line.split('=')[1]?.trim();
                }
            }

            // Calculate days until expiry
            if (certInfo.validTo) {
                const expiryDate = new Date(certInfo.validTo);
                const now = new Date();
                const diffTime = expiryDate.getTime() - now.getTime();
                const daysUntilExpiry = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

                certInfo.daysUntilExpiry = daysUntilExpiry;
                certInfo.isExpired = daysUntilExpiry <= 0;
                certInfo.isCritical = daysUntilExpiry <= criticalDays && daysUntilExpiry > 0;
                certInfo.isWarning = daysUntilExpiry <= warningDays && daysUntilExpiry > criticalDays;

                const certificate = certInfo as SslCertificateInfo;

                let message = `SSL certificate valid for ${daysUntilExpiry} days`;
                let success = true;

                if (certificate.isExpired) {
                    message = `SSL certificate EXPIRED ${Math.abs(daysUntilExpiry)} days ago!`;
                    success = false;
                } else if (certificate.isCritical) {
                    message = `SSL certificate expires in ${daysUntilExpiry} days (CRITICAL)`;
                    success = false;
                } else if (certificate.isWarning) {
                    message = `SSL certificate expires in ${daysUntilExpiry} days (WARNING)`;
                }

                return {
                    success,
                    responseTime,
                    certificate,
                    message,
                };
            }

            return {
                success: false,
                responseTime,
                message: 'Could not parse certificate expiry date',
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Run a custom monitoring script
     */
    async runCustomScript(
        options: SSHConnectionOptions,
        config: { script: string; expectedExitCode?: number; expectedOutput?: string; timeout?: number }
    ): Promise<{
        success: boolean;
        responseTime: number;
        exitCode: number;
        stdout: string;
        stderr: string;
        message?: string;
    }> {
        const startTime = Date.now();
        const expectedExitCode = config.expectedExitCode ?? 0;
        const timeout = config.timeout || 30;

        try {
            // Wrap script with timeout
            const command = `timeout ${timeout} bash -c '${config.script.replace(/'/g, "'\\''")}'`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, command);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, command);
                conn.end();
            }

            const responseTime = Date.now() - startTime;

            // Check exit code
            let success = result.code === expectedExitCode;
            let message = success ? 'Script executed successfully' : `Script exited with code ${result.code} (expected ${expectedExitCode})`;

            // Check expected output if specified
            if (success && config.expectedOutput) {
                if (!result.stdout.includes(config.expectedOutput)) {
                    success = false;
                    message = `Expected output not found: "${config.expectedOutput}"`;
                }
            }

            // Handle timeout (exit code 124)
            if (result.code === 124) {
                success = false;
                message = `Script timed out after ${timeout} seconds`;
            }

            return {
                success,
                responseTime,
                exitCode: result.code,
                stdout: result.stdout,
                stderr: result.stderr,
                message,
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                exitCode: -1,
                stdout: '',
                stderr: error.message,
                message: error.message,
            };
        }
    }

    /**
     * Check HTTP endpoint with advanced options
     */
    async checkHttpAdvanced(
        options: SSHConnectionOptions,
        config: {
            url: string;
            method?: string;
            headers?: Record<string, string>;
            body?: string;
            expectedStatus?: number;
            expectedBody?: string;
            timeout?: number;
            followRedirects?: boolean;
            validateSsl?: boolean;
        }
    ): Promise<{
        success: boolean;
        responseTime: number;
        statusCode?: number;
        bodyMatch?: boolean;
        responseBody?: string;
        message?: string;
    }> {
        const startTime = Date.now();

        try {
            const method = config.method || 'GET';
            const timeout = config.timeout || 10;
            const followRedirects = config.followRedirects !== false;
            const validateSsl = config.validateSsl !== false;

            // Build curl command
            let curlCmd = `curl -s -w "\\n%{http_code}" --connect-timeout ${timeout}`;

            if (!followRedirects) {
                curlCmd += ' --max-redirs 0';
            } else {
                curlCmd += ' -L';
            }

            if (!validateSsl) {
                curlCmd += ' -k';
            }

            curlCmd += ` -X ${method}`;

            // Add headers
            if (config.headers) {
                for (const [key, value] of Object.entries(config.headers)) {
                    curlCmd += ` -H "${key}: ${value}"`;
                }
            }

            // Add body
            if (config.body) {
                curlCmd += ` -d '${config.body.replace(/'/g, "'\\''")}'`;
            }

            curlCmd += ` "${config.url}"`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, curlCmd);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, curlCmd);
                conn.end();
            }

            const responseTime = Date.now() - startTime;

            // Parse response - last line is status code
            const lines = result.stdout.trim().split('\n');
            const statusCode = parseInt(lines.pop() || '0', 10);
            const responseBody = lines.join('\n');

            const expectedStatus = config.expectedStatus || 200;
            let success = statusCode === expectedStatus;
            let bodyMatch: boolean | undefined;
            let message = success ? `HTTP ${statusCode} OK` : `Expected ${expectedStatus}, got ${statusCode}`;

            // Check expected body if specified
            if (config.expectedBody) {
                bodyMatch = responseBody.includes(config.expectedBody);
                if (!bodyMatch) {
                    success = false;
                    message += ` - Expected body not found: "${config.expectedBody}"`;
                }
            }

            return {
                success,
                responseTime,
                statusCode,
                bodyMatch,
                responseBody: responseBody.substring(0, 1000), // Limit response body size
                message,
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                message: error.message,
            };
        }
    }

    /**
     * Check multiple ports at once
     */
    async checkMultiplePorts(
        options: SSHConnectionOptions,
        ports: number[],
        host: string = 'localhost',
        timeout: number = 5
    ): Promise<{
        success: boolean;
        responseTime: number;
        results: Array<{ port: number; open: boolean }>;
        message?: string;
    }> {
        const startTime = Date.now();

        try {
            // Build command to check all ports
            const portChecks = ports.map(port =>
                `(timeout ${timeout} bash -c 'echo > /dev/tcp/${host}/${port}' 2>/dev/null && echo "${port}:open" || echo "${port}:closed")`
            ).join(' & ');

            const command = `${portChecks}; wait`;

            let result;
            if (options.jumpServer) {
                result = await this.execViaJump(options, command);
            } else {
                const conn = await this.connect(options);
                result = await this.exec(conn, command);
                conn.end();
            }

            const responseTime = Date.now() - startTime;

            // Parse results
            const portResults: Array<{ port: number; open: boolean }> = [];
            const lines = result.stdout.trim().split('\n');

            for (const line of lines) {
                const [portStr, status] = line.split(':');
                const port = parseInt(portStr, 10);
                if (!isNaN(port)) {
                    portResults.push({ port, open: status === 'open' });
                }
            }

            // Sort by port number
            portResults.sort((a, b) => a.port - b.port);

            const openPorts = portResults.filter(p => p.open).length;
            const success = openPorts === ports.length;

            return {
                success,
                responseTime,
                results: portResults,
                message: `${openPorts}/${ports.length} ports open`,
            };
        } catch (error: any) {
            return {
                success: false,
                responseTime: Date.now() - startTime,
                results: [],
                message: error.message,
            };
        }
    }

    /**
     * Disconnect all connections
     */
    disconnectAll() {
        for (const [key, conn] of this.connections) {
            conn.end();
        }
        this.connections.clear();
    }
}

// Singleton instance
export const sshManager = new SSHManager();

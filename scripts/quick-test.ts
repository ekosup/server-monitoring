/**
 * Quick test untuk koneksi ke jump server
 * Jalankan setelah VPN terhubung
 * 
 * Usage: bun run scripts/quick-test.ts
 */

import { Client } from 'ssh2';
import { readFileSync, existsSync } from 'fs';
import { homedir } from 'os';

// ============================================
// KONFIGURASI - SESUAIKAN DENGAN SETUP ANDA
// ============================================

const JUMP_SERVER = {
    host: 'jump.kemenkeu.go.id',  // Ganti dengan host jump server
    port: 22,
    username: 'your-username',     // Ganti dengan username Anda
    privateKeyPath: '~/.ssh/id_rsa', // Atau gunakan password
    // password: 'your-password',  // Uncomment jika pakai password
};

// Target server (di belakang jump server)
const TARGET_SERVER = {
    host: '10.0.0.1',              // IP target server
    port: 22,
    username: 'your-username',     // Username di target
    privateKeyPath: '~/.ssh/id_rsa',
};

// ============================================

function expandPath(path: string): string {
    if (path.startsWith('~')) {
        return path.replace('~', homedir());
    }
    return path;
}

function readKey(path: string): Buffer | undefined {
    const expanded = expandPath(path);
    if (existsSync(expanded)) {
        return readFileSync(expanded);
    }
    return undefined;
}

async function testDirectConnection(): Promise<boolean> {
    console.log('\n📡 Testing direct connection to jump server...');
    console.log(`   Host: ${JUMP_SERVER.host}:${JUMP_SERVER.port}`);
    console.log(`   User: ${JUMP_SERVER.username}`);

    return new Promise((resolve) => {
        const conn = new Client();
        const startTime = Date.now();

        conn.on('ready', () => {
            const elapsed = Date.now() - startTime;
            console.log(`   ✅ Connected in ${elapsed}ms`);

            // Execute simple command
            conn.exec('hostname && whoami', (err, stream) => {
                if (err) {
                    console.log(`   ❌ Command error: ${err.message}`);
                    conn.end();
                    resolve(false);
                    return;
                }

                let output = '';
                stream.on('data', (data: Buffer) => {
                    output += data.toString();
                });

                stream.on('close', () => {
                    console.log(`   📋 Output: ${output.trim()}`);
                    conn.end();
                    resolve(true);
                });
            });
        });

        conn.on('error', (err) => {
            console.log(`   ❌ Connection error: ${err.message}`);
            resolve(false);
        });

        const config: any = {
            host: JUMP_SERVER.host,
            port: JUMP_SERVER.port,
            username: JUMP_SERVER.username,
            readyTimeout: 30000,
        };

        if (JUMP_SERVER.privateKeyPath) {
            config.privateKey = readKey(JUMP_SERVER.privateKeyPath);
        }
        if ((JUMP_SERVER as any).password) {
            config.password = (JUMP_SERVER as any).password;
        }

        conn.connect(config);
    });
}

async function testThroughJump(): Promise<boolean> {
    console.log('\n🔗 Testing connection through jump server to target...');
    console.log(`   Jump: ${JUMP_SERVER.host} → Target: ${TARGET_SERVER.host}`);

    return new Promise((resolve) => {
        const jumpConn = new Client();
        const startTime = Date.now();

        jumpConn.on('ready', () => {
            console.log(`   ✅ Connected to jump server`);

            // Forward to target
            jumpConn.forwardOut(
                '127.0.0.1',
                0,
                TARGET_SERVER.host,
                TARGET_SERVER.port,
                (err, stream) => {
                    if (err) {
                        console.log(`   ❌ Forward error: ${err.message}`);
                        jumpConn.end();
                        resolve(false);
                        return;
                    }

                    const targetConn = new Client();

                    targetConn.on('ready', () => {
                        const elapsed = Date.now() - startTime;
                        console.log(`   ✅ Connected to target in ${elapsed}ms`);

                        targetConn.exec('hostname && whoami && uptime', (err, stream) => {
                            if (err) {
                                console.log(`   ❌ Command error: ${err.message}`);
                                targetConn.end();
                                jumpConn.end();
                                resolve(false);
                                return;
                            }

                            let output = '';
                            stream.on('data', (data: Buffer) => {
                                output += data.toString();
                            });

                            stream.on('close', () => {
                                console.log(`   📋 Output:\n${output.trim().split('\n').map(l => '      ' + l).join('\n')}`);
                                targetConn.end();
                                jumpConn.end();
                                resolve(true);
                            });
                        });
                    });

                    targetConn.on('error', (err) => {
                        console.log(`   ❌ Target connection error: ${err.message}`);
                        jumpConn.end();
                        resolve(false);
                    });

                    const targetConfig: any = {
                        sock: stream,
                        username: TARGET_SERVER.username,
                        readyTimeout: 30000,
                    };

                    if (TARGET_SERVER.privateKeyPath) {
                        targetConfig.privateKey = readKey(TARGET_SERVER.privateKeyPath);
                    }

                    targetConn.connect(targetConfig);
                }
            );
        });

        jumpConn.on('error', (err) => {
            console.log(`   ❌ Jump connection error: ${err.message}`);
            resolve(false);
        });

        const jumpConfig: any = {
            host: JUMP_SERVER.host,
            port: JUMP_SERVER.port,
            username: JUMP_SERVER.username,
            readyTimeout: 30000,
        };

        if (JUMP_SERVER.privateKeyPath) {
            jumpConfig.privateKey = readKey(JUMP_SERVER.privateKeyPath);
        }
        if ((JUMP_SERVER as any).password) {
            jumpConfig.password = (JUMP_SERVER as any).password;
        }

        jumpConn.connect(jumpConfig);
    });
}

async function main() {
    console.log('╔══════════════════════════════════════════════════════════════╗');
    console.log('║              SSH Connection Test Script                       ║');
    console.log('╚══════════════════════════════════════════════════════════════╝');
    console.log('');
    console.log('⚠️  Pastikan:');
    console.log('   1. VPN FortiClient sudah terhubung');
    console.log('   2. Konfigurasi di atas sudah disesuaikan');
    console.log('   3. SSH key atau password sudah benar');

    // Test 1: Direct to jump server
    const jumpOk = await testDirectConnection();

    if (!jumpOk) {
        console.log('\n❌ Cannot connect to jump server. Check:');
        console.log('   - VPN connection');
        console.log('   - Jump server host/port');
        console.log('   - SSH credentials');
        process.exit(1);
    }

    // Test 2: Through jump to target
    const targetOk = await testThroughJump();

    console.log('\n' + '═'.repeat(60));

    if (targetOk) {
        console.log('✅ All tests passed! SSH tunneling works correctly.');
        console.log('');
        console.log('Next steps:');
        console.log('  1. Run: bun run db:migrate');
        console.log('  2. Run: bun run dev');
        console.log('  3. Open: http://localhost:3000');
        console.log('  4. Add jump server and target servers via UI');
    } else {
        console.log('⚠️  Jump server OK, but target connection failed.');
        console.log('   Check target server IP and credentials.');
    }
}

main().catch(console.error);

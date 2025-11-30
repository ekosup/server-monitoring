/**
 * Script untuk test koneksi SSH
 * Usage: bun run scripts/test-ssh.ts
 */

import { sshManager } from '../src/core/ssh-manager';

async function main() {
    console.log('🔧 SSH Connection Test\n');

    // Test direct connection (tanpa jump server)
    // Uncomment dan sesuaikan untuk test
    /*
    console.log('Testing direct SSH connection...');
    const directResult = await sshManager.ping({
      host: 'your-server.com',
      port: 22,
      username: 'your-username',
      privateKey: '~/.ssh/id_rsa',
    });
    console.log('Direct result:', directResult);
    */

    // Test connection melalui jump server
    console.log('Testing SSH through jump server...');

    const result = await sshManager.ping({
        host: '10.0.0.1',           // Target server IP (ganti dengan IP sebenarnya)
        port: 22,
        username: 'your-username',  // Username di target server
        privateKey: '~/.ssh/id_rsa',
        jumpServer: {
            host: 'jump.kemenkeu.go.id',  // Jump server host (ganti)
            port: 22,
            username: 'your-username',     // Username di jump server
            privateKey: '~/.ssh/id_rsa',
        },
    });

    console.log('\nResult:', result);

    if (result.success) {
        console.log('✅ Connection successful!');
        console.log(`   Response time: ${result.responseTime}ms`);
    } else {
        console.log('❌ Connection failed!');
        console.log(`   Error: ${result.message}`);
    }
}

main().catch(console.error);

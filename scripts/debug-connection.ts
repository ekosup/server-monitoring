/**
 * Debug Connection Script
 * 
 * Usage: bun run scripts/debug-connection.ts
 * 
 * Ini akan test koneksi SSH step-by-step
 */

import { db, initDatabase } from '../src/db';
import { sshManager } from '../src/core/ssh-manager';

async function debugConnection() {
    console.log('🔍 Debug Connection Tool\n');

    // Initialize database
    initDatabase();

    // Get all jump servers
    const jumpServers = db.query('SELECT * FROM jump_servers').all() as any[];
    console.log(`📡 Jump Servers (${jumpServers.length}):`);
    for (const js of jumpServers) {
        console.log(`  - ${js.name}: ${js.host}:${js.port} (user: ${js.username}, auth: ${js.auth_type})`);
        console.log(`    Key: ${js.private_key_path || 'none'}`);
    }

    console.log('');

    // Get all servers
    const servers = db.query(`
        SELECT s.*, js.name as jump_server_name, js.host as jump_host
        FROM servers s 
        LEFT JOIN jump_servers js ON s.jump_server_id = js.id
    `).all() as any[];

    console.log(`🖥️  Target Servers (${servers.length}):`);
    for (const s of servers) {
        console.log(`  - ${s.name}: ${s.host}:${s.port} (user: ${s.username})`);
        console.log(`    Via: ${s.jump_server_name || 'Direct'}`);
    }

    console.log('');
    console.log('─'.repeat(50));
    console.log('');

    // Test first jump server if exists
    if (jumpServers.length > 0) {
        const js = jumpServers[0];
        console.log(`🧪 Testing Jump Server: ${js.name}...`);
        console.log(`   Host: ${js.host}:${js.port}`);
        console.log(`   User: ${js.username}`);
        console.log(`   Auth: ${js.auth_type}`);
        console.log(`   Key:  ${js.private_key_path}`);
        console.log('');

        try {
            const result = await sshManager.ping({
                host: js.host,
                port: js.port,
                username: js.username,
                privateKey: js.private_key_path,
                password: js.password,
            });

            if (result.success) {
                console.log(`   ✅ SUCCESS! Response: ${result.responseTime}ms`);
                console.log(`   Message: ${result.message}`);
            } else {
                console.log(`   ❌ FAILED: ${result.message}`);
            }
        } catch (error: any) {
            console.log(`   ❌ ERROR: ${error.message}`);
        }

        console.log('');
    }

    // Test first target server if exists
    if (servers.length > 0) {
        const s = servers[0];
        console.log(`🧪 Testing Target Server: ${s.name}...`);
        console.log(`   Host: ${s.host}:${s.port}`);
        console.log(`   User: ${s.username}`);
        console.log(`   Via:  ${s.jump_server_name || 'Direct'}`);
        console.log('');

        // Get jump server config if needed
        let jumpConfig = undefined;
        if (s.jump_server_id) {
            const js = jumpServers.find((j: any) => j.id === s.jump_server_id);
            if (js) {
                jumpConfig = {
                    host: js.host,
                    port: js.port,
                    username: js.username,
                    privateKey: js.private_key_path,
                    password: js.password,
                };
            }
        }

        try {
            const result = await sshManager.ping({
                host: s.host,
                port: s.port,
                username: s.username,
                privateKey: s.private_key_path,
                password: s.password,
                jumpServer: jumpConfig,
            });

            if (result.success) {
                console.log(`   ✅ SUCCESS! Response: ${result.responseTime}ms`);
                console.log(`   Message: ${result.message}`);
            } else {
                console.log(`   ❌ FAILED: ${result.message}`);
            }
        } catch (error: any) {
            console.log(`   ❌ ERROR: ${error.message}`);
        }
    }

    console.log('');
    console.log('─'.repeat(50));
    console.log('💡 Tips:');
    console.log('   1. Pastikan VPN FortiClient sudah terkoneksi');
    console.log('   2. Pastikan SSH key Anda valid: ssh-add -l');
    console.log('   3. Test manual: ssh -J user@jumphost user@targethost');
    console.log('   4. Edit data via UI atau langsung di database SQLite');
}

debugConnection().catch(console.error);

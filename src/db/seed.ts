import { db, initDatabase } from './index';
import { nanoid } from 'nanoid';

// Initialize database first
initDatabase();

console.log('🌱 Seeding database...');

// Sample Jump Server (sesuaikan dengan konfigurasi Anda)
const jumpServerId = nanoid();
db.run(`
  INSERT OR REPLACE INTO jump_servers (id, name, host, port, username, auth_type, private_key_path)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`,
    [jumpServerId,
        'Jump Server Kemenkeu',
        'jump.kemenkeu.go.id', // Ganti dengan host sebenarnya
        22,
        'your-username',       // Ganti dengan username
        'key',
        '~/.ssh/id_rsa']        // Ganti dengan path SSH key
);

console.log('  ✅ Jump server created');

// Sample Target Servers
const sampleServers = [
    { name: 'Web Server 1', host: '10.0.0.1' },
    { name: 'Web Server 2', host: '10.0.0.2' },
    { name: 'API Server 1', host: '10.0.0.3' },
    { name: 'Database Server', host: '10.0.0.4' },
    { name: 'Redis Server', host: '10.0.0.5' },
];

for (const server of sampleServers) {
    const serverId = nanoid();

    db.run(`
      INSERT INTO servers (id, name, host, port, username, auth_type, private_key_path, jump_server_id)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `, [serverId,
        server.name,
        server.host,
        22,
        'your-username',      // Ganti dengan username
        'key',
        '~/.ssh/id_rsa',      // Ganti dengan path SSH key
        jumpServerId]
    );

    // Create default PING monitor for each server
    db.run(`
      INSERT INTO monitors (id, server_id, name, type, config, interval_seconds)
      VALUES (?, ?, ?, ?, ?, ?)
    `, [nanoid(),
        serverId,
    `${server.name} - SSH Ping`,
        'ping',
    JSON.stringify({}),
        60]
    );

    console.log(`  ✅ Server "${server.name}" created with monitor`);
}

console.log('🎉 Seeding completed!');
console.log('');
console.log('⚠️  PENTING: Edit konfigurasi server di database atau via API:');
console.log('   - Host jump server');
console.log('   - Username SSH');
console.log('   - Path SSH key');
console.log('   - IP target servers');

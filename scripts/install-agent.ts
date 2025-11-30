/**
 * Script untuk generate agent install script
 * Agent ini akan di-install di target server untuk mengirim log ke monitoring app
 */

import { db, initDatabase } from '../src/db';
import { nanoid } from 'nanoid';

const serverId = process.argv[2];

if (!serverId) {
    console.log('Usage: bun run scripts/install-agent.ts <server-id>');
    console.log('');
    console.log('Available servers:');

    initDatabase();
    const servers = db.query('SELECT id, name, host FROM servers').all() as any[];

    if (servers.length === 0) {
        console.log('  No servers configured. Add servers first via the UI.');
    } else {
        for (const s of servers) {
            console.log(`  ${s.id}  ${s.name} (${s.host})`);
        }
    }

    process.exit(1);
}

initDatabase();

// Check if server exists
const server = db.query('SELECT * FROM servers WHERE id = ?').get(serverId) as any;

if (!server) {
    console.error(`Server not found: ${serverId}`);
    process.exit(1);
}

// Generate or get existing token
let agentToken = db.query('SELECT * FROM agent_tokens WHERE server_id = ?').get(serverId) as any;

if (!agentToken) {
    const token = nanoid(32);
    db.run(`
    INSERT INTO agent_tokens (id, server_id, token)
    VALUES (?, ?, ?)
  `, [nanoid(), serverId, token]);

    agentToken = { token };
}

// Get local IP (untuk agent mengirim data)
const localIP = 'YOUR_LOCAL_IP'; // Ganti dengan IP lokal Anda

console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    Agent Installation Script                  ║
╠══════════════════════════════════════════════════════════════╣
║  Server: ${server.name.padEnd(50)}║
║  Host: ${server.host.padEnd(52)}║
╚══════════════════════════════════════════════════════════════╝

Copy and run this script on the target server:
─────────────────────────────────────────────────────────────────

#!/bin/bash
# Monitoring Agent for ${server.name}

MONITOR_URL="http://${localIP}:3000"
TOKEN="${agentToken.token}"
SERVER_ID="${serverId}"

# Create agent directory
mkdir -p /opt/monitoring-agent
cd /opt/monitoring-agent

# Create agent script
cat > agent.sh << 'AGENT'
#!/bin/bash

MONITOR_URL="$1"
TOKEN="$2"
SERVER_ID="$3"

# Function to send metrics
send_metrics() {
  HOSTNAME=$(hostname)
  UPTIME=$(uptime -p 2>/dev/null || uptime)
  LOAD=$(cat /proc/loadavg | cut -d' ' -f1-3)
  MEMORY=$(free -m | grep Mem | awk '{print $3"/"$2"MB"}')
  DISK=$(df -h / | tail -1 | awk '{print $3"/"$2" ("$5")"}')
  
  curl -s -X POST "$MONITOR_URL/api/agent/metrics" \\
    -H "Content-Type: application/json" \\
    -H "Authorization: Bearer $TOKEN" \\
    -d "{
      \\"serverId\\": \\"$SERVER_ID\\",
      \\"hostname\\": \\"$HOSTNAME\\",
      \\"uptime\\": \\"$UPTIME\\",
      \\"load\\": \\"$LOAD\\",
      \\"memory\\": \\"$MEMORY\\",
      \\"disk\\": \\"$DISK\\"
    }"
}

# Run forever
while true; do
  send_metrics
  sleep 30
done
AGENT

chmod +x agent.sh

# Create systemd service
cat > /etc/systemd/system/monitoring-agent.service << SERVICE
[Unit]
Description=Server Monitoring Agent
After=network.target

[Service]
Type=simple
ExecStart=/opt/monitoring-agent/agent.sh $MONITOR_URL $TOKEN $SERVER_ID
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
SERVICE

# Enable and start service
systemctl daemon-reload
systemctl enable monitoring-agent
systemctl start monitoring-agent

echo "Agent installed and started!"
echo "Check status: systemctl status monitoring-agent"

─────────────────────────────────────────────────────────────────
`);

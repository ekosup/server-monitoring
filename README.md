# Server Monitoring Tool

Local monitoring application combining capabilities of **Uptime Kuma** (server monitoring) and **Docker** container management with Jump Server SSH/VPN architecture support.

![Tech Stack](https://img.shields.io/badge/Bun-v1.3+-black?logo=bun)
![Frontend](https://img.shields.io/badge/Alpine.js-3.x-8BC0D0?logo=alpine.js)
![Tailwind](https://img.shields.io/badge/Tailwind-3.x-38B2AC?logo=tailwindcss)

---

## 🎯 Features

### ✅ Completed

#### Server Monitoring (Uptime Kuma Style)

- [x] **Server Management** - Add, edit, delete servers to monitor
- [x] **Jump Server Support** - Connect to internal servers via bastion/jump hosts
- [x] **SSH Health Checks** - Ping servers via SSH with response time tracking
- [x] **Heartbeat Visualization** - Visual heartbeat bars showing server status history
- [x] **Real-time Status** - Live status indicators (Up/Down/Degraded/Unknown)
- [x] **Response Time Tracking** - Monitor and display response times
- [x] **Scheduled Checks** - Automatic health checks via cron scheduler
- [x] **System Info** - Get server information (hostname, uptime, load, memory, disk)

#### Jump Server Architecture

- [x] **Jump Server Management** - Configure multiple jump/bastion servers
- [x] **SSH Key Authentication** - Support for SSH key-based authentication
- [x] **Remote Execution** - Execute commands on target servers via jump server
- [x] **VPN Compatible** - Works with FortiClient VPN connections

#### User Interface

- [x] **Dark Theme** - Professional dark UI inspired by Uptime Kuma
- [x] **Lucide Icons** - Clean, professional SVG icons
- [x] **Real-time Updates** - Auto-refresh every 30 seconds
- [x] **Toast Notifications** - Success/error feedback
- [x] **Responsive Modals** - Add server, jump server, server info modals
- [x] **Activity Log** - View recent monitoring events

#### Backend & Database

- [x] **Bun Runtime** - Fast JavaScript/TypeScript runtime
- [x] **Hono Framework** - Lightweight web framework
- [x] **SQLite Database** - Local persistent storage with bun:sqlite
- [x] **RESTful API** - Complete CRUD endpoints

#### Docker Integration (via SSH Jump Server)

- [x] **Container List** - View all Docker containers on monitored servers
- [x] **Container Status** - Real-time container status (running/stopped/etc)
- [x] **Container Actions** - Start, stop, restart containers via SSH
- [x] **Container Logs** - View container logs with configurable tail
- [x] **Docker Compose** - Support for docker-compose up/down/restart
- [x] **Image Management** - List Docker images on servers
- [x] **Resource Usage** - Container CPU/memory/network/disk usage monitoring
- [x] **Audit Logging** - All Docker commands logged for security

---

### 🚧 Backlog / Planned Features

#### Phase 3: Advanced Monitoring ✅ COMPLETED

- [x] **HTTP Endpoint Checks** - Monitor HTTP/HTTPS endpoints with method, headers, body validation
- [x] **Port Checks** - Check if specific ports are open (TCP)
- [x] **SSL Certificate Monitoring** - Alert before SSL expiry (warning/critical thresholds)
- [x] **Custom Scripts** - Run custom monitoring scripts via SSH
- [x] **Uptime Statistics** - Calculate and display uptime percentage with percentiles
- [x] **Response Time Graphs** - Historical response time data with aggregation

#### Phase 4: Notifications & Alerts

- [ ] **Telegram Notifications** - Send alerts via Telegram bot
- [ ] **Discord Webhook** - Send alerts to Discord
- [ ] **Email Alerts** - SMTP email notifications
- [ ] **Alert Rules** - Configurable alerting thresholds
- [ ] **Incident Management** - Track and resolve incidents
- [ ] **Maintenance Windows** - Scheduled maintenance periods

#### Phase 5: Authentication ✅ COMPLETED

- [x] **User Authentication** - Simple login system with session management
- [x] **Protected Routes** - All pages require login
- [x] **Docker Deployment** - Containerized deployment with docker-compose

---

## 🏗️ Architecture

```
┌─────────────────┐     VPN (Forti)    ┌──────────────────┐      SSH       ┌─────────────────────┐
│  Monitoring App │ ─────────────────► │   Jump Server    │ ─────────────► │   Target Servers    │
│   (localhost)   │                    │   (Bastion)      │                │  (10+ servers)      │
└─────────────────┘                    └──────────────────┘                └─────────────────────┘
```

**Note:** SSH keys for target servers are stored on the jump server, not locally.

---

## 🚀 Quick Start

### Prerequisites

- [Bun](https://bun.sh) v1.3 or higher
- FortiClient VPN (for accessing internal servers via vpn.kemenkeu.go.id)

### Installation

```bash
cd monitoring

# Install dependencies
bun install

# Start development server
bun run dev
```

### Access

Open http://localhost:3456 in your browser.

**Default credentials:**

- Username: `admin`
- Password: `admin123`

---

## 🐳 Docker Deployment

### Quick Start with Docker

```bash
# Build and run
docker-compose up -d

# View logs
docker-compose logs -f

# Stop
docker-compose down
```

### Environment Variables

Create `.env` file for custom credentials:

```bash
# .env
AUTH_USERNAME=admin
AUTH_PASSWORD=your-secure-password
SESSION_SECRET=your-super-secret-key-change-this
```

### SSH Key Access

The container needs SSH keys to connect to servers. Mount them from host:

```yaml
# docker-compose.yml
volumes:
  # Mount entire .ssh directory (read-only)
  - ~/.ssh:/root/.ssh:ro

  # Or mount specific key only
  - ~/.ssh/id_rsa:/root/.ssh/id_rsa:ro
```

**Important:** SSH keys are mounted **read-only** (`:ro`) for security.

### Persistent Data

Database is stored in `./data` directory and persisted across container restarts.

---

## ☁️ Cloudflare Tunnel Setup (Recommended)

Expose your monitoring app securely without opening ports using Cloudflare Tunnel.

### Prerequisites

- Cloudflare account (free)
- Domain added to Cloudflare

### 1. Install Cloudflared

```bash
# Linux (AMD64)
curl -L https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64 -o cloudflared
chmod +x cloudflared
sudo mv cloudflared /usr/local/bin/

# Verify installation
cloudflared --version
```

### 2. Authenticate with Cloudflare

```bash
cloudflared tunnel login
# This opens browser to authorize - select your domain
```

### 3. Create Tunnel

```bash
# Create tunnel
cloudflared tunnel create batik-monitoring

# Note the Tunnel ID from output (e.g., a1b2c3d4-xxxx-xxxx-xxxx-xxxxxxxxxxxx)
```

### 4. Configure Tunnel

```bash
# Create config directory
mkdir -p ~/.cloudflared

# Create config file
cat > ~/.cloudflared/config.yml << EOF
tunnel: YOUR_TUNNEL_ID
credentials-file: /home/$USER/.cloudflared/YOUR_TUNNEL_ID.json

ingress:
  - hostname: monitoring.yourdomain.com
    service: http://localhost:3456
  - service: http_status:404
EOF
```

### 5. Add DNS Record

```bash
# This creates CNAME record automatically
cloudflared tunnel route dns batik-monitoring monitoring.yourdomain.com
```

### 6. Run as Service

```bash
# Install as systemd service
sudo cloudflared service install

# Start the service
sudo systemctl start cloudflared
sudo systemctl enable cloudflared

# Check status
sudo systemctl status cloudflared
```

### 7. Access Your App

Open `https://monitoring.yourdomain.com` in your browser!

### Security Layers

| Layer          | Protection                        |
| -------------- | --------------------------------- |
| **Cloudflare** | DDoS, WAF, Bot Protection         |
| **Tunnel**     | No public ports exposed           |
| **App Auth**   | Username/Password login           |
| **Cookie**     | HttpOnly, Secure, SameSite=Strict |

### Optional: Add Cloudflare Access (Extra Security)

For additional security, add Cloudflare Access (Zero Trust):

1. Go to **Cloudflare Dashboard** → **Zero Trust** → **Access** → **Applications**
2. Add application with your monitoring domain
3. Create policy: Email OTP, Google, or GitHub login
4. Now users need to pass Cloudflare Access **before** reaching your app login

This gives you **2-layer authentication**: Cloudflare Access + App Login.

---

## 📁 Project Structure

```
monitoring/
├── src/
│   ├── index.ts          # Main Hono server entry
│   ├── config.ts         # Configuration settings
│   ├── types.ts          # TypeScript type definitions
│   ├── api/
│   │   ├── servers.ts    # Server CRUD & health endpoints
│   │   ├── jump-servers.ts # Jump server management
│   │   ├── monitors.ts   # Monitor configuration
│   │   └── status.ts     # Dashboard status endpoint
│   ├── core/
│   │   ├── ssh-manager.ts  # SSH connection & command execution
│   │   ├── health-check.ts # Health check logic
│   │   └── scheduler.ts    # Cron job scheduler
│   └── db/
│       └── index.ts      # SQLite database setup
├── frontend/
│   └── dist/
│       └── index-lucide.html  # Main UI with Lucide icons
├── data/
│   └── monitoring.db     # SQLite database file
├── package.json
└── README.md
```

---

## 🔧 Configuration

Edit `src/config.ts` to customize:

```typescript
export const config = {
  port: 3000,                    // Server port
  dbPath: './data/monitoring.db', // Database location
  checkInterval: '*/5 * * * *',  // Cron: every 5 minutes
  ssh: {
    timeout: 10000,              // SSH connection timeout (ms)
    readyTimeout: 10000,         // SSH ready timeout (ms)
  }
};
```

---

## 🔌 API Endpoints

### Servers

| Method | Endpoint                      | Description            |
| ------ | ----------------------------- | ---------------------- |
| GET    | `/api/servers`                | List all servers       |
| POST   | `/api/servers`                | Create new server      |
| GET    | `/api/servers/:id`            | Get server by ID       |
| PUT    | `/api/servers/:id`            | Update server          |
| DELETE | `/api/servers/:id`            | Delete server          |
| POST   | `/api/servers/:id/ping`       | Ping server            |
| GET    | `/api/servers/:id/heartbeats` | Get heartbeat history  |
| GET    | `/api/servers/:id/info`       | Get server system info |

### Jump Servers

| Method | Endpoint                     | Description                 |
| ------ | ---------------------------- | --------------------------- |
| GET    | `/api/jump-servers`          | List jump servers           |
| POST   | `/api/jump-servers`          | Create jump server          |
| DELETE | `/api/jump-servers/:id`      | Delete jump server          |
| POST   | `/api/jump-servers/:id/test` | Test jump server connection |

### Status

| Method | Endpoint                | Description                  |
| ------ | ----------------------- | ---------------------------- |
| GET    | `/api/status`           | Get dashboard statistics     |
| POST   | `/api/status/check-all` | Trigger check on all servers |

### Monitors

| Method | Endpoint                   | Description           |
| ------ | -------------------------- | --------------------- |
| GET    | `/api/monitors`            | List all monitors     |
| POST   | `/api/monitors`            | Create new monitor    |
| GET    | `/api/monitors/:id`        | Get monitor by ID     |
| PUT    | `/api/monitors/:id`        | Update monitor        |
| DELETE | `/api/monitors/:id`        | Delete monitor        |
| POST   | `/api/monitors/:id/check`  | Trigger manual check  |
| POST   | `/api/monitors/:id/toggle` | Toggle monitor on/off |

### Statistics

| Method | Endpoint                                | Description                   |
| ------ | --------------------------------------- | ----------------------------- |
| GET    | `/api/statistics/dashboard`             | Dashboard overview statistics |
| GET    | `/api/statistics/uptime`                | All servers uptime stats      |
| GET    | `/api/statistics/uptime/:serverId`      | Server uptime (period param)  |
| GET    | `/api/statistics/response-time/:id`     | Response time graph data      |
| GET    | `/api/statistics/response-time-summary` | Response time summary         |
| GET    | `/api/statistics/ssl-status`            | SSL certificates status       |

### Monitor Types

| Type     | Description                  | Config Fields                                                |
| -------- | ---------------------------- | ------------------------------------------------------------ |
| `ping`   | SSH connection check         | -                                                            |
| `http`   | HTTP/HTTPS endpoint check    | `url`, `method`, `expectedStatus`, `expectedBody`, `headers` |
| `tcp`    | TCP port check               | `host`, `port`, `timeout`                                    |
| `ssl`    | SSL certificate expiry check | `host`, `port`, `warningDays`, `criticalDays`                |
| `custom` | Custom script execution      | `script`, `expectedExitCode`, `expectedOutput`, `timeout`    |

---

## 📝 License

MIT License - Personal/Internal use

---

## 🤝 Contributing

This is a personal internal tool. Feel free to fork and customize for your needs.

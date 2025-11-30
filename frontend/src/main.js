// Main entry point for Vite
import Alpine from "alpinejs";
import { createIcons, icons } from "lucide";

// Import styles
import "./css/input.css";

// Import app modules
import { initialState, formDefaults } from "./js/state.js";
import { api } from "./js/api.js";
import { utils } from "./js/utils.js";

// Make available globally for Alpine templates
window.Alpine = Alpine;
window.lucide = { createIcons: () => createIcons({ icons }) };
window.refreshIcons = () => createIcons({ icons });

// App function for Alpine
function app() {
 return {
  // Spread initial state
  ...initialState,
  newServer: { ...formDefaults.newServer },
  editServer: { ...formDefaults.editServer },
  newJumpServer: { ...formDefaults.newJumpServer },

  // ============ Lifecycle ============
  async init() {
   await this.loadData();
   this.refreshIcons();
   setInterval(() => this.loadData(), 30000);
  },

  // ============ Data Loading ============
  async loadData() {
   try {
    const [status, servers, jumpServers] = await Promise.all([
     api.getStatus(),
     api.getServers(),
     api.getJumpServers(),
    ]);

    this.stats = status.stats;
    this.recentResults = status.recentResults || [];

    // Load heartbeats for each server
    await Promise.all(
     servers.map(async (server) => {
      try {
       server.heartbeats = await api.getServerHeartbeats(server.id);
       if (server.heartbeats.length > 0) {
        const last = server.heartbeats[server.heartbeats.length - 1];
        server.last_response_time = last.response_time_ms;
        const validBeats = server.heartbeats.filter((b) => b.response_time_ms);
        if (validBeats.length > 0) {
         server.avg_response_time = Math.round(
          validBeats.reduce((a, b) => a + b.response_time_ms, 0) /
           validBeats.length
         );
        }
       }
      } catch (e) {
       server.heartbeats = [];
      }
     })
    );

    this.servers = servers;
    this.jumpServers = jumpServers;

    if (this.selectedServer) {
     this.selectedServer = this.servers.find(
      (s) => s.id === this.selectedServer.id
     );
    }

    this.$nextTick(() => this.refreshIcons());
   } catch (e) {
    console.error("[MONITOR] Load failed:", e);
   }
  },

  // ============ Utils ============
  formatTime(dateStr) {
   return utils.formatTime(dateStr);
  },

  getHeartbeats(server, count) {
   return utils.getHeartbeats(server, count);
  },

  getServerEvents(server) {
   return utils.getServerEvents(server);
  },

  refreshIcons() {
   createIcons({ icons });
  },

  showBeatInfo(beat) {
   this.showToast(
    `${this.formatTime(beat.checked_at)} - ${beat.response_time_ms}ms`,
    "info"
   );
  },

  showToast(message, type = "success") {
   this.toast = { show: true, message, type };
   this.$nextTick(() => this.refreshIcons());
   setTimeout(() => (this.toast.show = false), 3000);
  },

  // ============ Server Actions ============
  selectServer(server) {
   this.selectedServer = server;
   this.activeView = "servers";
   this.$nextTick(() => this.refreshIcons());
  },

  async checkAll() {
   this.checking = true;
   try {
    await api.checkAll();
    await this.loadData();
    this.showToast("Check completed", "success");
   } catch (e) {
    this.showToast("Check failed", "error");
   }
   this.checking = false;
  },

  async pingServer(server) {
   try {
    const result = await api.pingServer(server.id);
    if (result.status === "success") {
     this.showToast(`${server.name}: ${result.responseTime}ms`, "success");
    } else {
     this.showToast(`${server.name}: ${result.error}`, "error");
    }
    await this.loadData();
   } catch (e) {
    this.showToast("Ping failed", "error");
   }
  },

  async showServerInfo() {
   if (!this.selectedServer) return;
   try {
    this.serverInfo = await api.getServerInfo(this.selectedServer.id);
    this.showServerInfoModal = true;
    this.$nextTick(() => this.refreshIcons());
   } catch (e) {
    this.showToast("Failed to load server info", "error");
   }
  },

  // ============ Server CRUD ============
  async addServer() {
   try {
    await api.createServer(this.newServer);
    this.showToast("Server added", "success");
    this.showAddServer = false;
    this.newServer = { ...formDefaults.newServer };
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to add server", "error");
   }
  },

  openEditServer() {
   if (!this.selectedServer) return;
   this.editServer = { ...this.selectedServer };
   this.showEditServer = true;
   this.$nextTick(() => this.refreshIcons());
  },

  async updateServer() {
   try {
    await api.updateServer(this.editServer.id, this.editServer);
    this.showToast("Server updated", "success");
    this.showEditServer = false;
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to update server", "error");
   }
  },

  async deleteServer() {
   if (!this.selectedServer) return;

   if (this.selectedServer.environment === "production") {
    this.productionConfirm = {
     show: true,
     action: "deleteServer",
     serverName: this.selectedServer.name,
     actionName: "DELETE SERVER",
    };
    return;
   }

   await this.confirmDeleteServer();
  },

  async confirmDeleteServer() {
   try {
    await api.deleteServer(this.selectedServer.id);
    this.showToast("Server deleted", "success");
    this.selectedServer = null;
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to delete server", "error");
   }
  },

  // ============ Jump Servers ============
  async addJumpServer() {
   try {
    await api.createJumpServer(this.newJumpServer);
    this.showToast("Jump server added", "success");
    this.showAddJumpServer = false;
    this.newJumpServer = { ...formDefaults.newJumpServer };
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to add jump server", "error");
   }
  },

  async testJumpServer(jumpServer) {
   try {
    const result = await api.testJumpServer(jumpServer.id);
    if (result.success) {
     this.showToast(`${jumpServer.name}: Connected!`, "success");
    } else {
     this.showToast(`${jumpServer.name}: ${result.error}`, "error");
    }
   } catch (e) {
    this.showToast("Test failed", "error");
   }
  },

  async deleteJumpServer(jumpServer) {
   if (!confirm(`Delete jump server "${jumpServer.name}"?`)) return;
   try {
    await api.deleteJumpServer(jumpServer.id);
    this.showToast("Jump server deleted", "success");
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to delete", "error");
   }
  },

  // ============ Docker ============
  async openDockerView() {
   if (!this.selectedServer) return;
   this.activeView = "docker";
   await this.loadContainers();
  },

  async loadContainers() {
   if (!this.selectedServer) return;
   this.docker.loading = true;
   this.docker.error = null;
   try {
    this.docker.containers = await api.getContainers(
     this.selectedServer.id,
     this.docker.showAll
    );
   } catch (e) {
    this.docker.error = e.message;
   }
   this.docker.loading = false;
   this.$nextTick(() => this.refreshIcons());
  },

  async containerAction(containerId, action, containerName) {
   if (this.selectedServer?.environment === "production") {
    this.productionConfirm = {
     show: true,
     action: "containerAction",
     serverName: this.selectedServer.name,
     actionName: action.toUpperCase(),
     containerId,
     containerAction: action,
    };
    return;
   }
   await this.executeContainerAction(containerId, action);
  },

  async executeContainerAction(containerId, action, confirmProduction = false) {
   try {
    const result = await api.containerAction(
     this.selectedServer.id,
     containerId,
     action,
     confirmProduction
    );
    if (result.success) {
     this.showToast(`Container ${action} success`, "success");
     await this.loadContainers();
    } else {
     this.showToast(result.error || `${action} failed`, "error");
    }
   } catch (e) {
    this.showToast(`${action} failed`, "error");
   }
  },

  confirmProductionAction() {
   const { action, containerId, containerAction } = this.productionConfirm;
   this.productionConfirm.show = false;

   if (action === "containerAction") {
    this.executeContainerAction(containerId, containerAction, true);
   } else if (action === "deleteServer") {
    this.confirmDeleteServer();
   }
  },

  async showContainerLogs(container) {
   this.docker.selectedContainer = container;
   this.docker.showLogs = true;
   this.docker.logs = "Loading...";
   try {
    const result = await api.getContainerLogs(
     this.selectedServer.id,
     container.Id,
     this.docker.logTail
    );
    this.docker.logs = result.logs || "No logs";
   } catch (e) {
    this.docker.logs = "Failed to load logs";
   }
  },

  async showContainerStats(container) {
   this.docker.selectedContainer = container;
   this.docker.showStats = true;
   this.docker.stats = null;
   try {
    this.docker.stats = await api.getContainerStats(
     this.selectedServer.id,
     container.Id
    );
   } catch (e) {
    this.docker.stats = { error: "Failed to load stats" };
   }
  },

  async loadDockerImages() {
   if (!this.selectedServer) return;
   this.docker.showImages = true;
   this.docker.images = [];
   try {
    this.docker.images = await api.getDockerImages(this.selectedServer.id);
   } catch (e) {
    this.showToast("Failed to load images", "error");
   }
   this.$nextTick(() => this.refreshIcons());
  },

  formatBytes(bytes) {
   if (!bytes) return "0 B";
   const k = 1024;
   const sizes = ["B", "KB", "MB", "GB"];
   const i = Math.floor(Math.log(bytes) / Math.log(k));
   return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + " " + sizes[i];
  },

  getContainerStatusColor(state) {
   if (state === "running") return "text-kuma-green";
   if (state === "exited") return "text-kuma-red";
   return "text-kuma-yellow";
  },

  // ============ Statistics ============
  async openStatistics() {
   this.activeView = "statistics";
   this.statistics.loading = true;

   try {
    const [dashboard, uptime, sslStatus] = await Promise.all([
     api.getDashboardStats(),
     api.getUptimeStats(null, this.statistics.selectedPeriod),
     api.getSslStatus(),
    ]);

    this.statistics.dashboard = dashboard;
    this.statistics.uptime = uptime;
    this.statistics.sslStatus = sslStatus;
   } catch (e) {
    this.showToast("Failed to load statistics", "error");
   }

   this.statistics.loading = false;
   this.$nextTick(() => this.refreshIcons());
  },

  async loadResponseTimeGraph(serverId) {
   try {
    this.statistics.responseTimeGraph = await api.getResponseTimeGraph(
     serverId,
     this.statistics.selectedPeriod
    );
   } catch (e) {
    this.showToast("Failed to load response time data", "error");
   }
  },

  async changeStatsPeriod(period) {
   this.statistics.selectedPeriod = period;
   await this.openStatistics();
  },

  // ============ Monitors ============
  async loadMonitors() {
   try {
    this.monitors = await api.getMonitors();
   } catch (e) {
    this.showToast("Failed to load monitors", "error");
   }
  },

  openAddMonitor(serverId) {
   this.newMonitor = {
    ...formDefaults.newMonitor,
    server_id: serverId || this.selectedServer?.id || "",
   };
   this.showAddMonitor = true;
   this.$nextTick(() => this.refreshIcons());
  },

  async addMonitor() {
   try {
    await api.createMonitor(this.newMonitor);
    this.showToast("Monitor added", "success");
    this.showAddMonitor = false;
    await this.loadMonitors();
   } catch (e) {
    this.showToast(e.message || "Failed to add monitor", "error");
   }
  },

  async deleteMonitor(monitorId) {
   if (!confirm("Delete this monitor?")) return;

   try {
    await api.deleteMonitor(monitorId);
    this.showToast("Monitor deleted", "success");
    await this.loadMonitors();
   } catch (e) {
    this.showToast("Failed to delete monitor", "error");
   }
  },

  async checkMonitor(monitorId) {
   try {
    const result = await api.checkMonitor(monitorId);
    if (result.status === "success") {
     this.showToast(`Check OK: ${result.responseTime}ms`, "success");
    } else {
     this.showToast(`Check failed: ${result.message}`, "error");
    }
   } catch (e) {
    this.showToast("Check failed", "error");
   }
  },

  // Helper to get monitor type label
  getMonitorTypeLabel(type) {
   const labels = {
    ping: "SSH Ping",
    http: "HTTP Endpoint",
    tcp: "TCP Port",
    ssl: "SSL Certificate",
    custom: "Custom Script",
    docker: "Docker",
    process: "Process",
    disk: "Disk Usage",
    memory: "Memory Usage",
   };
   return labels[type] || type;
  },

  // Helper to get SSL status color
  getSslStatusColor(cert) {
   if (!cert) return "text-gray-400";
   if (cert.isExpired) return "text-kuma-red";
   if (cert.isCritical) return "text-red-400";
   if (cert.isWarning) return "text-kuma-yellow";
   return "text-kuma-green";
  },
 };
}

// Register app with Alpine
window.app = app;

// Initialize icons on load
document.addEventListener("DOMContentLoaded", () => {
 createIcons({ icons });
 Alpine.start();
});

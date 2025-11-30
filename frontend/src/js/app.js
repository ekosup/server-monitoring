/**
 * Server Monitoring App - Main Entry Point
 * Modular Alpine.js Application
 *
 * Dependencies (loaded in order by build script):
 * - state.js: initialState, formDefaults
 * - api.js: api object
 * - utils.js: utils object
 */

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
   utils.refreshIcons();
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

    this.$nextTick(() => utils.refreshIcons());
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

  showBeatInfo(beat) {
   this.showToast(
    `${this.formatTime(beat.checked_at)} - ${beat.response_time_ms}ms`,
    "info"
   );
  },

  showToast(message, type = "success") {
   this.toast = { show: true, message, type };
   this.$nextTick(() => utils.refreshIcons());
   setTimeout(() => (this.toast.show = false), 3000);
  },

  // ============ Server Actions ============
  selectServer(server) {
   this.selectedServer = server;
   this.activeView = "servers";
   this.$nextTick(() => utils.refreshIcons());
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

  async pingServer(id) {
   const server = this.servers.find((s) => s.id === id);
   if (server) server.pinging = true;

   try {
    const result = await api.pingServer(id);
    if (result.success) {
     this.showToast(`OK: ${result.responseTime}ms`, "success");
    } else {
     this.showToast(`Failed: ${result.message}`, "error");
    }
    await this.loadData();
   } catch (e) {
    this.showToast("Ping failed", "error");
   }

   if (server) server.pinging = false;
  },

  async getServerInfo(id) {
   this.showServerInfo = true;
   this.serverInfo = null;
   this.$nextTick(() => utils.refreshIcons());

   try {
    const result = await api.getServerInfo(id);
    if (result.success) {
     this.serverInfo = result.data;
     this.$nextTick(() => utils.refreshIcons());
    } else {
     this.showToast(result.message, "error");
     this.showServerInfo = false;
    }
   } catch (e) {
    this.showToast("Failed to get info", "error");
    this.showServerInfo = false;
   }
  },

  async addServer() {
   try {
    await api.createServer(this.newServer);
    this.showToast("Server added", "success");
    this.showAddServer = false;
    this.newServer = { ...formDefaults.newServer };
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to add", "error");
   }
  },

  async deleteServer(id) {
   if (!confirm("Delete this server?")) return;

   try {
    await api.deleteServer(id);
    this.showToast("Server deleted", "success");
    this.selectedServer = null;
    await this.loadData();
   } catch (e) {
    this.showToast("Failed to delete", "error");
   }
  },

  openEditServer(server) {
   this.editServer = {
    id: server.id,
    name: server.name,
    host: server.host,
    port: server.port || 22,
    username: server.username,
    jump_server_id: server.jump_server_id || "",
    environment: server.environment || "development",
   };
   this.showEditServer = true;
   this.$nextTick(() => utils.refreshIcons());
  },

  async updateServer() {
   try {
    await api.updateServer(this.editServer.id, this.editServer);
    this.showToast("Server updated", "success");
    this.showEditServer = false;
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to update", "error");
   }
  },

  // ============ Jump Server Actions ============
  async addJumpServer() {
   try {
    await api.createJumpServer(this.newJumpServer);
    this.showToast("Jump server added", "success");
    this.showAddJumpServer = false;
    this.newJumpServer = { ...formDefaults.newJumpServer };
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed to add", "error");
   }
  },

  async testJumpServer(id) {
   try {
    const result = await api.testJumpServer(id);
    if (result.success) {
     this.showToast(`OK: ${result.responseTime}ms`, "success");
    } else {
     this.showToast(result.message, "error");
    }
   } catch (e) {
    this.showToast("Test failed", "error");
   }
  },

  async deleteJumpServer(id) {
   if (!confirm("Delete this jump server?")) return;

   try {
    await api.deleteJumpServer(id);
    this.showToast("Deleted", "success");
    await this.loadData();
   } catch (e) {
    this.showToast(e.message || "Failed", "error");
   }
  },

  // ============ Docker Actions ============
  openDockerView() {
   if (!this.selectedServer) {
    this.showToast("Select a server first", "error");
    return;
   }
   this.activeView = "docker";
   this.loadContainers();
  },

  async loadContainers() {
   if (!this.selectedServer) return;

   this.docker.loading = true;
   this.docker.error = null;
   this.$nextTick(() => utils.refreshIcons());

   try {
    this.docker.containers = await api.getContainers(
     this.selectedServer.id,
     this.docker.showAll
    );
    this.$nextTick(() => utils.refreshIcons());
   } catch (e) {
    this.docker.error = e.message;
    this.$nextTick(() => utils.refreshIcons());
   } finally {
    this.docker.loading = false;
   }
  },

  async containerAction(containerId, action, confirmProduction = false) {
   try {
    const result = await api.containerAction(
     this.selectedServer.id,
     containerId,
     action,
     confirmProduction
    );

    if (result.requiresConfirmation) {
     this.productionConfirm = {
      show: true,
      serverName: this.selectedServer.name,
      actionName: action,
      containerId: containerId,
      action: () => this.containerAction(containerId, action, true),
     };
     return;
    }

    if (result.success) {
     this.showToast(`Container ${action} OK`, "success");
     await this.loadContainers();
    } else {
     this.showToast(result.error || `Failed to ${action}`, "error");
    }
   } catch (e) {
    this.showToast(`Failed to ${action} container`, "error");
   }
  },

  confirmProductionAction() {
   if (this.productionConfirm.action) {
    this.productionConfirm.action();
   }
   this.productionConfirm.show = false;
  },

  cancelProductionAction() {
   this.productionConfirm = {
    show: false,
    action: null,
    serverName: "",
    actionName: "",
    containerId: "",
   };
  },

  async showContainerLogs(container) {
   this.docker.selectedContainer = container;
   this.docker.logs = "";
   this.docker.showLogs = true;
   this.$nextTick(() => utils.refreshIcons());
   await this.refreshLogs();
  },

  async refreshLogs() {
   try {
    const data = await api.getContainerLogs(
     this.selectedServer.id,
     this.docker.selectedContainer.id,
     this.docker.logTail
    );
    this.docker.logs = data.logs || "No logs available";
   } catch (e) {
    this.docker.logs = "Failed to load logs: " + e.message;
   }
  },

  async showContainerStats(container) {
   this.docker.selectedContainer = container;
   this.docker.stats = null;
   this.docker.showStats = true;
   this.$nextTick(() => utils.refreshIcons());

   try {
    this.docker.stats = await api.getContainerStats(
     this.selectedServer.id,
     container.id
    );
    this.$nextTick(() => utils.refreshIcons());
   } catch (e) {
    this.showToast("Failed to load stats", "error");
    this.docker.showStats = false;
   }
  },

  async loadDockerImages() {
   this.docker.images = [];
   this.docker.showImages = true;
   this.$nextTick(() => utils.refreshIcons());

   try {
    this.docker.images = await api.getDockerImages(this.selectedServer.id);
   } catch (e) {
    this.showToast("Failed to load images", "error");
   }
  },

  // ============ Statistics Actions ============
  async openStatistics() {
   this.activeView = "statistics";
   this.statistics.loading = true;
   this.$nextTick(() => utils.refreshIcons());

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
   } finally {
    this.statistics.loading = false;
    this.$nextTick(() => utils.refreshIcons());
   }
  },

  async loadResponseTimeGraph(serverId) {
   if (!serverId && !this.selectedServer) return;

   const id = serverId || this.selectedServer.id;
   try {
    this.statistics.responseTimeGraph = await api.getResponseTimeGraph(
     id,
     this.statistics.selectedPeriod
    );
    this.$nextTick(() => utils.refreshIcons());
   } catch (e) {
    this.showToast("Failed to load graph", "error");
   }
  },

  async changeStatsPeriod(period) {
   this.statistics.selectedPeriod = period;
   await this.openStatistics();
  },

  getUptimeColor(percentage) {
   if (percentage >= 99.9) return "text-kuma-green";
   if (percentage >= 99) return "text-green-400";
   if (percentage >= 95) return "text-kuma-yellow";
   return "text-kuma-red";
  },

  getUptimeBgColor(percentage) {
   if (percentage >= 99.9) return "bg-kuma-green";
   if (percentage >= 99) return "bg-green-400";
   if (percentage >= 95) return "bg-kuma-yellow";
   return "bg-kuma-red";
  },

  // ============ Monitor Actions ============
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
   this.$nextTick(() => utils.refreshIcons());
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

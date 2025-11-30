/**
 * API - All API calls centralized
 */
export const api = {
 // ============ Status ============
 async getStatus() {
  const res = await fetch("/api/status");
  return res.json();
 },

 async checkAll() {
  const res = await fetch("/api/status/check-all", { method: "POST" });
  return res.json();
 },

 // ============ Servers ============
 async getServers() {
  const res = await fetch("/api/servers");
  return res.json();
 },

 async getServerHeartbeats(serverId) {
  const res = await fetch(`/api/servers/${serverId}/heartbeats`);
  if (!res.ok) throw new Error("Failed to load heartbeats");
  return res.json();
 },

 async pingServer(serverId) {
  const res = await fetch(`/api/servers/${serverId}/ping`, { method: "POST" });
  return res.json();
 },

 async getServerInfo(serverId) {
  const res = await fetch(`/api/servers/${serverId}/info`);
  return res.json();
 },

 async createServer(data) {
  const res = await fetch("/api/servers", {
   method: "POST",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify(data),
  });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to create server");
  }
  return res.json();
 },

 async updateServer(serverId, data) {
  const res = await fetch(`/api/servers/${serverId}`, {
   method: "PUT",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify(data),
  });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to update server");
  }
  return res.json();
 },

 async deleteServer(serverId) {
  const res = await fetch(`/api/servers/${serverId}`, { method: "DELETE" });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to delete server");
  }
  return res.json();
 },

 // ============ Jump Servers ============
 async getJumpServers() {
  const res = await fetch("/api/jump-servers");
  return res.json();
 },

 async createJumpServer(data) {
  const res = await fetch("/api/jump-servers", {
   method: "POST",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify(data),
  });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to create jump server");
  }
  return res.json();
 },

 async testJumpServer(jumpServerId) {
  const res = await fetch(`/api/jump-servers/${jumpServerId}/test`, {
   method: "POST",
  });
  return res.json();
 },

 async deleteJumpServer(jumpServerId) {
  const res = await fetch(`/api/jump-servers/${jumpServerId}`, {
   method: "DELETE",
  });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to delete jump server");
  }
  return res.json();
 },

 // ============ Docker ============
 async getContainers(serverId, showAll = true) {
  const res = await fetch(
   `/api/servers/${serverId}/docker/containers?all=${showAll}`
  );
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to load containers");
  }
  return res.json();
 },

 async containerAction(
  serverId,
  containerId,
  action,
  confirmProduction = false
 ) {
  const res = await fetch(
   `/api/servers/${serverId}/docker/containers/${containerId}/${action}`,
   {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ confirmProduction }),
   }
  );
  return res.json();
 },

 async getContainerLogs(serverId, containerId, tail = 100) {
  const res = await fetch(
   `/api/servers/${serverId}/docker/containers/${containerId}/logs?tail=${tail}`
  );
  return res.json();
 },

 async getContainerStats(serverId, containerId) {
  const res = await fetch(
   `/api/servers/${serverId}/docker/containers/${containerId}/stats`
  );
  return res.json();
 },

 async getDockerImages(serverId) {
  const res = await fetch(`/api/servers/${serverId}/docker/images`);
  return res.json();
 },

 // ============ Statistics ============
 async getDashboardStats() {
  const res = await fetch("/api/statistics/dashboard");
  return res.json();
 },

 async getUptimeStats(serverId, period = "24h") {
  const url = serverId
   ? `/api/statistics/uptime/${serverId}?period=${period}`
   : `/api/statistics/uptime?period=${period}`;
  const res = await fetch(url);
  return res.json();
 },

 async getResponseTimeGraph(serverId, period = "24h") {
  const res = await fetch(
   `/api/statistics/response-time/${serverId}?period=${period}`
  );
  return res.json();
 },

 async getResponseTimeSummary(period = "24h") {
  const res = await fetch(
   `/api/statistics/response-time-summary?period=${period}`
  );
  return res.json();
 },

 async getSslStatus() {
  const res = await fetch("/api/statistics/ssl-status");
  return res.json();
 },

 // ============ Monitors ============
 async getMonitors() {
  const res = await fetch("/api/monitors");
  return res.json();
 },

 async createMonitor(data) {
  const res = await fetch("/api/monitors", {
   method: "POST",
   headers: { "Content-Type": "application/json" },
   body: JSON.stringify(data),
  });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to create monitor");
  }
  return res.json();
 },

 async deleteMonitor(monitorId) {
  const res = await fetch(`/api/monitors/${monitorId}`, { method: "DELETE" });
  if (!res.ok) {
   const err = await res.json();
   throw new Error(err.error || "Failed to delete monitor");
  }
  return res.json();
 },

 async checkMonitor(monitorId) {
  const res = await fetch(`/api/monitors/${monitorId}/check`, {
   method: "POST",
  });
  return res.json();
 },

 async toggleMonitor(monitorId) {
  const res = await fetch(`/api/monitors/${monitorId}/toggle`, {
   method: "POST",
  });
  return res.json();
 },
};

/**
 * Server Actions - Server-related operations
 */
import { api } from "../api.js";
import { formDefaults } from "../state.js";
import { utils } from "../utils.js";

export function serverActions(ctx) {
 return {
  selectServer(server) {
   ctx.selectedServer = server;
   ctx.activeView = "servers";
   ctx.$nextTick(() => utils.refreshIcons());
  },

  async checkAll() {
   ctx.checking = true;
   try {
    await api.checkAll();
    await ctx.loadData();
    ctx.showToast("Check completed", "success");
   } catch (e) {
    ctx.showToast("Check failed", "error");
   }
   ctx.checking = false;
  },

  async pingServer(id) {
   const server = ctx.servers.find((s) => s.id === id);
   if (server) server.pinging = true;

   try {
    const result = await api.pingServer(id);
    if (result.success) {
     ctx.showToast(`OK: ${result.responseTime}ms`, "success");
    } else {
     ctx.showToast(`Failed: ${result.message}`, "error");
    }
    await ctx.loadData();
   } catch (e) {
    ctx.showToast("Ping failed", "error");
   }

   if (server) server.pinging = false;
  },

  async getServerInfo(id) {
   ctx.showServerInfo = true;
   ctx.serverInfo = null;
   ctx.$nextTick(() => utils.refreshIcons());

   try {
    const result = await api.getServerInfo(id);
    if (result.success) {
     ctx.serverInfo = result.data;
     ctx.$nextTick(() => utils.refreshIcons());
    } else {
     ctx.showToast(result.message, "error");
     ctx.showServerInfo = false;
    }
   } catch (e) {
    ctx.showToast("Failed to get info", "error");
    ctx.showServerInfo = false;
   }
  },

  async addServer() {
   try {
    await api.createServer(ctx.newServer);
    ctx.showToast("Server added", "success");
    ctx.showAddServer = false;
    ctx.newServer = { ...formDefaults.newServer };
    await ctx.loadData();
   } catch (e) {
    ctx.showToast(e.message || "Failed to add", "error");
   }
  },

  async deleteServer(id) {
   if (!confirm("Delete this server?")) return;

   try {
    await api.deleteServer(id);
    ctx.showToast("Server deleted", "success");
    ctx.selectedServer = null;
    await ctx.loadData();
   } catch (e) {
    ctx.showToast("Failed to delete", "error");
   }
  },

  openEditServer(server) {
   ctx.editServer = {
    id: server.id,
    name: server.name,
    host: server.host,
    port: server.port || 22,
    username: server.username,
    jump_server_id: server.jump_server_id || "",
    environment: server.environment || "development",
   };
   ctx.showEditServer = true;
   ctx.$nextTick(() => utils.refreshIcons());
  },

  async updateServer() {
   try {
    await api.updateServer(ctx.editServer.id, ctx.editServer);
    ctx.showToast("Server updated", "success");
    ctx.showEditServer = false;
    await ctx.loadData();
   } catch (e) {
    ctx.showToast(e.message || "Failed to update", "error");
   }
  },
 };
}

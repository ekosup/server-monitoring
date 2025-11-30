/**
 * Docker Actions - Docker container management
 */
import { api } from "../api.js";
import { utils } from "../utils.js";

export function dockerActions(ctx) {
 return {
  openDockerView() {
   if (!ctx.selectedServer) {
    ctx.showToast("Select a server first", "error");
    return;
   }
   ctx.activeView = "docker";
   this.loadContainers();
  },

  async loadContainers() {
   if (!ctx.selectedServer) return;

   ctx.docker.loading = true;
   ctx.docker.error = null;
   ctx.$nextTick(() => utils.refreshIcons());

   try {
    ctx.docker.containers = await api.getContainers(
     ctx.selectedServer.id,
     ctx.docker.showAll
    );
    ctx.$nextTick(() => utils.refreshIcons());
   } catch (e) {
    ctx.docker.error = e.message;
    ctx.$nextTick(() => utils.refreshIcons());
   } finally {
    ctx.docker.loading = false;
   }
  },

  async containerAction(containerId, action, confirmProduction = false) {
   try {
    const result = await api.containerAction(
     ctx.selectedServer.id,
     containerId,
     action,
     confirmProduction
    );

    if (result.requiresConfirmation) {
     ctx.productionConfirm = {
      show: true,
      serverName: ctx.selectedServer.name,
      actionName: action,
      containerId: containerId,
      action: () => this.containerAction(containerId, action, true),
     };
     return;
    }

    if (result.success) {
     ctx.showToast(`Container ${action} OK`, "success");
     await this.loadContainers();
    } else {
     ctx.showToast(result.error || `Failed to ${action}`, "error");
    }
   } catch (e) {
    ctx.showToast(`Failed to ${action} container`, "error");
   }
  },

  confirmProductionAction() {
   if (ctx.productionConfirm.action) {
    ctx.productionConfirm.action();
   }
   ctx.productionConfirm.show = false;
  },

  cancelProductionAction() {
   ctx.productionConfirm = {
    show: false,
    action: null,
    serverName: "",
    actionName: "",
    containerId: "",
   };
  },

  async showContainerLogs(container) {
   ctx.docker.selectedContainer = container;
   ctx.docker.logs = "";
   ctx.docker.showLogs = true;
   ctx.$nextTick(() => utils.refreshIcons());
   await this.refreshLogs();
  },

  async refreshLogs() {
   try {
    const data = await api.getContainerLogs(
     ctx.selectedServer.id,
     ctx.docker.selectedContainer.id,
     ctx.docker.logTail
    );
    ctx.docker.logs = data.logs || "No logs available";
   } catch (e) {
    ctx.docker.logs = "Failed to load logs: " + e.message;
   }
  },

  async showContainerStats(container) {
   ctx.docker.selectedContainer = container;
   ctx.docker.stats = null;
   ctx.docker.showStats = true;
   ctx.$nextTick(() => utils.refreshIcons());

   try {
    ctx.docker.stats = await api.getContainerStats(
     ctx.selectedServer.id,
     container.id
    );
    ctx.$nextTick(() => utils.refreshIcons());
   } catch (e) {
    ctx.showToast("Failed to load stats", "error");
    ctx.docker.showStats = false;
   }
  },

  async loadDockerImages() {
   ctx.docker.images = [];
   ctx.docker.showImages = true;
   ctx.$nextTick(() => utils.refreshIcons());

   try {
    ctx.docker.images = await api.getDockerImages(ctx.selectedServer.id);
   } catch (e) {
    ctx.showToast("Failed to load images", "error");
   }
  },
 };
}

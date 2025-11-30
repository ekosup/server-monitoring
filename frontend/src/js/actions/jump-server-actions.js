/**
 * Jump Server Actions - Jump server-related operations
 */
import { api } from "../api.js";
import { formDefaults } from "../state.js";

export function jumpServerActions(ctx) {
 return {
  async addJumpServer() {
   try {
    await api.createJumpServer(ctx.newJumpServer);
    ctx.showToast("Jump server added", "success");
    ctx.showAddJumpServer = false;
    ctx.newJumpServer = { ...formDefaults.newJumpServer };
    await ctx.loadData();
   } catch (e) {
    ctx.showToast(e.message || "Failed to add", "error");
   }
  },

  async testJumpServer(id) {
   try {
    const result = await api.testJumpServer(id);
    if (result.success) {
     ctx.showToast(`OK: ${result.responseTime}ms`, "success");
    } else {
     ctx.showToast(result.message, "error");
    }
   } catch (e) {
    ctx.showToast("Test failed", "error");
   }
  },

  async deleteJumpServer(id) {
   if (!confirm("Delete this jump server?")) return;

   try {
    await api.deleteJumpServer(id);
    ctx.showToast("Deleted", "success");
    await ctx.loadData();
   } catch (e) {
    ctx.showToast(e.message || "Failed", "error");
   }
  },
 };
}

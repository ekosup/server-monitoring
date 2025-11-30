/**
 * Utils - Helper functions
 */
export const utils = {
 formatTime(dateStr) {
  if (!dateStr) return "";
  return new Date(dateStr).toLocaleString("id-ID", {
   hour: "2-digit",
   minute: "2-digit",
   day: "2-digit",
   month: "short",
  });
 },

 getHeartbeats(server, count) {
  if (!server?.heartbeats) return Array(count).fill({ status: "empty" });

  const beats = server.heartbeats.slice(-count).map((b) => ({
   ...b,
   title: `${this.formatTime(b.checked_at)}\n${b.response_time_ms || 0}ms\n${
    b.message || b.status
   }`,
  }));

  while (beats.length < count) {
   beats.unshift({ status: "empty" });
  }

  return beats;
 },

 getServerEvents(server) {
  if (!server?.heartbeats) return [];
  return server.heartbeats.slice().reverse().slice(0, 20);
 },

 refreshIcons() {
  if (typeof lucide !== "undefined") {
   lucide.createIcons();
  }
 },
};

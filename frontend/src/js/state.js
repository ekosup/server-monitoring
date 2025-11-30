/**
 * State - Initial state dan form defaults
 */
export const initialState = {
 // Core state
 servers: [],
 jumpServers: [],
 selectedServer: null,
 stats: { total: 0, up: 0, down: 0, degraded: 0, unknown: 0 },
 recentResults: [],
 checking: false,
 activeView: "servers",

 // Modal states
 showAddServer: false,
 showAddJumpServer: false,
 showEditServer: false,
 showServerInfo: false,
 serverInfo: null,
 showAddMonitor: false,
 showStatistics: false,

 // Toast notification
 toast: { show: false, message: "", type: "success" },

 // Production confirmation
 productionConfirm: {
  show: false,
  action: null,
  serverName: "",
  actionName: "",
  containerId: "",
 },

 // Docker state
 docker: {
  containers: [],
  images: [],
  loading: false,
  error: null,
  showAll: true,
  showLogs: false,
  showStats: false,
  showImages: false,
  selectedContainer: null,
  logs: "",
  stats: null,
  logTail: 100,
 },

 // Statistics state
 statistics: {
  dashboard: null,
  uptime: [],
  responseTimeGraph: null,
  sslStatus: [],
  selectedPeriod: "24h",
  loading: false,
 },

 // Monitors state
 monitors: [],
 newMonitor: {
  server_id: "",
  name: "",
  type: "ping",
  config: {},
  interval_seconds: 60,
  timeout_seconds: 30,
 },
};

export const formDefaults = {
 newServer: {
  name: "",
  host: "",
  port: 22,
  username: "",
  jump_server_id: "",
  environment: "development",
  // Phase 3: Advanced monitoring
  http_check_enabled: false,
  http_check_url: "",
  http_check_expected_status: 200,
  tcp_check_enabled: false,
  tcp_check_ports: "",
  ssl_check_enabled: false,
  ssl_check_domain: "",
  ssl_warning_days: 30,
 },
 editServer: {
  id: "",
  name: "",
  host: "",
  port: 22,
  username: "",
  jump_server_id: "",
  environment: "development",
  // Phase 3: Advanced monitoring
  http_check_enabled: false,
  http_check_url: "",
  http_check_expected_status: 200,
  tcp_check_enabled: false,
  tcp_check_ports: "",
  ssl_check_enabled: false,
  ssl_check_domain: "",
  ssl_warning_days: 30,
 },
 newJumpServer: {
  name: "",
  host: "",
  port: 22,
  username: "",
  auth_type: "key",
  private_key_path: "~/.ssh/id_rsa",
 },
 newMonitor: {
  server_id: "",
  name: "",
  type: "ping",
  config: {},
  interval_seconds: 60,
  timeout_seconds: 30,
 },
};

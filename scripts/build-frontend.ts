/**
 * Build Script - Menggabungkan file modular menjadi single HTML dengan bundled assets
 * Jalankan dengan: bun run build:frontend
 * 
 * Build steps:
 * 1. Bundle JS (Alpine + Lucide + App) dengan Bun
 * 2. Build Tailwind CSS
 * 3. Gabungkan semua ke single HTML file
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { $ } from 'bun';

const FRONTEND_DIR = './frontend/src';
const OUTPUT_DIR = './frontend/dist';
const OUTPUT_FILE = join(OUTPUT_DIR, 'index.html');

// Pastikan output directory ada
if (!existsSync(OUTPUT_DIR)) {
    mkdirSync(OUTPUT_DIR, { recursive: true });
}

console.log('🔨 Building frontend...\n');

// Step 1: Bundle JS dengan Bun
console.log('📦 Bundling JavaScript...');
const jsBundle = await Bun.build({
    entrypoints: ['./frontend/src/js/bundle.js'],
    minify: true,
    target: 'browser',
});

if (!jsBundle.success) {
    console.error('❌ JS bundle failed:', jsBundle.logs);
    process.exit(1);
}

const bundledJS = await jsBundle.outputs[0].text();
console.log(`   ✓ JS bundled (${(bundledJS.length / 1024).toFixed(2)} KB)`);

// Step 2: Build Tailwind CSS
console.log('🎨 Building Tailwind CSS...');
try {
    await $`cd ./frontend && bunx tailwindcss -i ./src/css/input.css -o ./dist/styles.css --minify`.quiet();
    console.log('   ✓ Tailwind CSS built');
} catch (e) {
    console.error('❌ Tailwind build failed. Make sure to run: cd frontend && bun install');
    process.exit(1);
}

const tailwindCSS = readFileSync('./frontend/dist/styles.css', 'utf-8');

// Baca semua file template
function readTemplate(path: string) {
    try {
        return readFileSync(join(FRONTEND_DIR, path), 'utf-8');
    } catch (e) {
        console.warn(`Warning: Could not read ${path}`);
        return '';
    }
}

// Baca semua modal templates
function readModals() {
    const modalsDir = join(FRONTEND_DIR, 'templates/modals');
    try {
        const files = readdirSync(modalsDir);
        return files
            .filter(f => f.endsWith('.html'))
            .map(f => readFileSync(join(modalsDir, f), 'utf-8'))
            .join('\n');
    } catch (e) {
        console.warn('Warning: Could not read modals directory');
        return '';
    }
}

// Baca JS modules aplikasi (tanpa Alpine/Lucide - sudah di bundle)
function readAppModules() {
    const jsDir = join(FRONTEND_DIR, 'js');

    // Read and strip ES module syntax
    function readAndClean(filename: string): string {
        try {
            const content = readFileSync(join(jsDir, filename), 'utf-8');
            return content
                .replace(/^import\s+.*?from\s+['"].*?['"];?\s*$/gm, '') // Remove imports
                .replace(/^export\s+/gm, ''); // Remove exports
        } catch {
            return '';
        }
    }

    const state = readAndClean('state.js');
    const api = readAndClean('api.js');
    const utils = readAndClean('utils.js');
    const app = readAndClean('app.js')
        .replace('window.app = app;', '');

    return `
// ============ State ============
${state}

// ============ API ============
${api}

// ============ Utils ============
${utils}

// ============ App ============
${app}
`;
}

// Template utama - tanpa CDN!
const mainTemplate = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>BATIK Server Monitoring</title>
  <style>
    {{CSS}}
  </style>
</head>
<body
  class="bg-kuma-darker min-h-screen text-gray-200"
  x-data="app()"
  x-init="init()"
>
  <div class="flex h-screen">
    {{SIDEBAR}}
    {{MAIN_CONTENT}}
  </div>

  {{MODALS}}
  {{TOAST}}

  <script>
    ___BATIK_JS_PLACEHOLDER___
  </script>
</body>
</html>`;

// Views content
const serverDetailView = `
<!-- Server Detail View -->
<div x-show="selectedServer && activeView === 'servers'" x-cloak>
  <!-- Header -->
  <div class="bg-kuma-dark border-b border-gray-700 p-6">
    <div class="flex items-start justify-between">
      <div class="flex items-center gap-4">
        <!-- Status Icon -->
        <div
          :class="{
            'bg-kuma-green': selectedServer?.status === 'up',
            'bg-kuma-red': selectedServer?.status === 'down',
            'bg-kuma-yellow': selectedServer?.status === 'degraded',
            'bg-kuma-gray': selectedServer?.status === 'unknown'
          }"
          class="w-14 h-14 rounded-xl flex items-center justify-center text-white shadow-lg"
        >
          <i x-show="selectedServer?.status === 'up'" data-lucide="check" class="w-7 h-7"></i>
          <i x-show="selectedServer?.status === 'down'" data-lucide="x" class="w-7 h-7"></i>
          <i x-show="selectedServer?.status === 'degraded'" data-lucide="alert-triangle" class="w-7 h-7"></i>
          <i x-show="selectedServer?.status === 'unknown' || selectedServer?.status === 'pending'" data-lucide="help-circle" class="w-7 h-7"></i>
        </div>

        <div>
          <h2 class="text-2xl font-bold text-white" x-text="selectedServer?.name"></h2>
          <div class="text-gray-400 flex items-center gap-2 mt-1">
            <i data-lucide="globe" class="w-4 h-4"></i>
            <span x-text="selectedServer?.host + ':' + selectedServer?.port"></span>
            <span class="text-gray-600">•</span>
            <i data-lucide="arrow-right-left" class="w-4 h-4"></i>
            <span class="text-sm" x-text="selectedServer?.jump_server_name || 'Direct'"></span>
          </div>
        </div>
      </div>

      <div class="flex gap-2">
        <button
          @click="pingServer(selectedServer.id)"
          :disabled="selectedServer?.pinging"
          class="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg font-medium transition-colors flex items-center gap-2"
        >
          <i data-lucide="radio" class="w-4 h-4" :class="selectedServer?.pinging ? 'animate-pulse' : ''"></i>
          <span x-text="selectedServer?.pinging ? 'Pinging...' : 'Ping'"></span>
        </button>
        <button
          @click="getServerInfo(selectedServer.id)"
          class="px-4 py-2 bg-kuma-card hover:bg-gray-600 rounded-lg transition-colors flex items-center gap-2"
        >
          <i data-lucide="bar-chart-3" class="w-4 h-4"></i>Info
        </button>
        <button
          @click="openEditServer(selectedServer)"
          class="px-4 py-2 bg-kuma-card hover:bg-gray-600 rounded-lg transition-colors flex items-center gap-2"
        >
          <i data-lucide="pencil" class="w-4 h-4"></i>Edit
        </button>
        <button
          @click="deleteServer(selectedServer.id)"
          class="px-4 py-2 bg-red-600/20 hover:bg-red-600/40 text-red-400 rounded-lg transition-colors"
        >
          <i data-lucide="trash-2" class="w-4 h-4"></i>
        </button>
      </div>
    </div>
  </div>

  <div class="p-6 space-y-6">
    <!-- Stats Cards -->
    <div class="grid grid-cols-4 gap-4">
      <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
        <div class="text-gray-400 text-sm flex items-center gap-2">
          <i data-lucide="heart-pulse" class="w-4 h-4"></i>Status
        </div>
        <div
          :class="{
            'text-kuma-green': selectedServer?.status === 'up',
            'text-kuma-red': selectedServer?.status === 'down',
            'text-kuma-yellow': selectedServer?.status === 'degraded',
            'text-gray-400': selectedServer?.status === 'unknown'
          }"
          class="text-2xl font-bold uppercase"
          x-text="selectedServer?.status"
        ></div>
      </div>
      <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
        <div class="text-gray-400 text-sm flex items-center gap-2">
          <i data-lucide="timer" class="w-4 h-4"></i>Response Time
        </div>
        <div class="text-2xl font-bold text-white">
          <span x-text="selectedServer?.last_response_time || '-'"></span>
          <span class="text-sm text-gray-400" x-show="selectedServer?.last_response_time">ms</span>
        </div>
      </div>
      <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
        <div class="text-gray-400 text-sm flex items-center gap-2">
          <i data-lucide="trending-up" class="w-4 h-4"></i>Avg Response (24h)
        </div>
        <div class="text-2xl font-bold text-white">
          <span x-text="selectedServer?.avg_response_time || '-'"></span>
          <span class="text-sm text-gray-400" x-show="selectedServer?.avg_response_time">ms</span>
        </div>
      </div>
      <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
        <div class="text-gray-400 text-sm flex items-center gap-2">
          <i data-lucide="clock" class="w-4 h-4"></i>Last Check
        </div>
        <div class="text-lg font-medium text-white" x-text="formatTime(selectedServer?.last_check_at) || 'Never'"></div>
      </div>
    </div>

    <!-- Big Heartbeat Bar -->
    <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
      <div class="flex justify-between items-center mb-3">
        <h3 class="font-semibold text-white flex items-center gap-2">
          <i data-lucide="activity" class="w-5 h-5 text-blue-400"></i>Heartbeat History
        </h3>
        <div class="text-sm text-gray-400">Last 60 checks</div>
      </div>
      <div class="flex gap-1 h-10">
        <template x-for="(beat, idx) in getHeartbeats(selectedServer, 60)" :key="idx">
          <div
            :class="{
              'bg-kuma-green hover:bg-green-400': beat.status === 'success',
              'bg-kuma-red hover:bg-red-400': beat.status === 'failure' || beat.status === 'error',
              'bg-kuma-yellow hover:bg-yellow-400': beat.status === 'timeout',
              'bg-gray-700/50': beat.status === 'empty'
            }"
            class="flex-1 rounded heartbeat-tick cursor-pointer transition-colors"
            :title="beat.title || ''"
            @click="beat.status !== 'empty' && showBeatInfo(beat)"
          ></div>
        </template>
      </div>
    </div>

    <!-- Recent Events -->
    <div class="bg-kuma-dark rounded-xl border border-gray-700 overflow-hidden">
      <div class="p-4 border-b border-gray-700 flex items-center gap-2">
        <i data-lucide="scroll-text" class="w-5 h-5 text-blue-400"></i>
        <h3 class="font-semibold text-white">Recent Events</h3>
      </div>
      <div class="divide-y divide-gray-700/50 max-h-80 overflow-y-auto">
        <template x-for="event in getServerEvents(selectedServer)" :key="event.id">
          <div class="p-3 flex items-center gap-3 hover:bg-kuma-card/30">
            <div
              :class="{
                'bg-kuma-green': event.status === 'success',
                'bg-kuma-red': event.status === 'failure' || event.status === 'error',
                'bg-kuma-yellow': event.status === 'timeout'
              }"
              class="w-2.5 h-2.5 rounded-full flex-shrink-0"
            ></div>
            <div class="flex-1 min-w-0">
              <span class="text-white" x-text="event.message || event.status"></span>
            </div>
            <div class="text-sm text-gray-400 font-mono" x-text="event.response_time_ms ? event.response_time_ms + 'ms' : '-'"></div>
            <div class="text-sm text-gray-500" x-text="formatTime(event.checked_at)"></div>
          </div>
        </template>
        <div x-show="!selectedServer?.heartbeats?.length" class="p-8 text-center text-gray-500">
          <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
          <div>No events yet. Click "Ping" or "Check All" to start.</div>
        </div>
      </div>
    </div>
  </div>
</div>

<!-- No Server Selected -->
<div x-show="!selectedServer && activeView === 'servers'" class="h-full flex items-center justify-center">
  <div class="text-center text-gray-500">
    <i data-lucide="mouse-pointer-click" class="w-16 h-16 mx-auto mb-4 opacity-30"></i>
    <div class="text-xl">Select a server to view details</div>
    <div class="text-sm mt-2">or click + to add a new server</div>
  </div>
</div>
`;

const jumpServersView = `
<!-- Jump Servers View -->
<div x-show="activeView === 'jump-servers'" x-cloak class="p-6">
  <div class="flex justify-between items-center mb-6">
    <h2 class="text-2xl font-bold text-white flex items-center gap-3">
      <i data-lucide="arrow-right-left" class="w-7 h-7 text-blue-400"></i>
      Jump Servers
    </h2>
    <button
      @click="showAddJumpServer = true"
      class="px-4 py-2 bg-green-600 hover:bg-green-700 rounded-lg font-medium transition-colors flex items-center gap-2"
    >
      <i data-lucide="plus" class="w-4 h-4"></i>Add Jump Server
    </button>
  </div>

  <div class="grid gap-4">
    <template x-for="js in jumpServers" :key="js.id">
      <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700 hover:border-gray-600 transition-colors">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-4">
            <div class="w-12 h-12 bg-blue-600/20 rounded-xl flex items-center justify-center">
              <i data-lucide="server" class="w-6 h-6 text-blue-400"></i>
            </div>
            <div>
              <div class="font-semibold text-white" x-text="js.name"></div>
              <div class="text-sm text-gray-400" x-text="js.username + '@' + js.host + ':' + js.port"></div>
            </div>
          </div>
          <div class="flex gap-2">
            <button
              @click="testJumpServer(js.id)"
              class="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 rounded-lg text-sm transition-colors flex items-center gap-1"
            >
              <i data-lucide="play" class="w-4 h-4"></i>Test
            </button>
            <button
              @click="deleteJumpServer(js.id)"
              class="px-3 py-1.5 bg-red-600/20 hover:bg-red-600/40 text-red-400 rounded-lg text-sm transition-colors"
            >
              <i data-lucide="trash-2" class="w-4 h-4"></i>
            </button>
          </div>
        </div>
      </div>
    </template>

    <div x-show="jumpServers.length === 0" class="text-center py-12 text-gray-500">
      <i data-lucide="server-off" class="w-12 h-12 mx-auto mb-3 opacity-50"></i>
      <div>No jump servers configured</div>
    </div>
  </div>

  <button
    @click="activeView = 'servers'; selectedServer = servers[0] || null"
    class="mt-6 text-blue-400 hover:text-blue-300 flex items-center gap-1"
  >
    <i data-lucide="arrow-left" class="w-4 h-4"></i>Back to Servers
  </button>
</div>
`;

const activityView = `
<!-- Activity View -->
<div x-show="activeView === 'activity'" x-cloak class="p-6">
  <h2 class="text-2xl font-bold text-white mb-6 flex items-center gap-3">
    <i data-lucide="scroll-text" class="w-7 h-7 text-blue-400"></i>
    Recent Activity
  </h2>

  <div class="bg-kuma-dark rounded-xl border border-gray-700 overflow-hidden">
    <div class="divide-y divide-gray-700/50">
      <template x-for="result in recentResults" :key="result.id">
        <div class="p-4 flex items-center gap-4 hover:bg-kuma-card/30">
          <div
            :class="result.status === 'success' ? 'bg-kuma-green' : 'bg-kuma-red'"
            class="w-3 h-3 rounded-full flex-shrink-0"
          ></div>
          <div class="flex-1">
            <div class="font-medium text-white" x-text="result.server_name"></div>
            <div class="text-sm text-gray-400" x-text="result.message || result.status"></div>
          </div>
          <div class="text-sm text-gray-400 font-mono" x-text="result.response_time_ms + 'ms'"></div>
          <div class="text-sm text-gray-500" x-text="formatTime(result.checked_at)"></div>
        </div>
      </template>
      <div x-show="recentResults.length === 0" class="p-8 text-center text-gray-500">
        <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
        No recent activity
      </div>
    </div>
  </div>

  <button
    @click="activeView = 'servers'"
    class="mt-6 text-blue-400 hover:text-blue-300 flex items-center gap-1"
  >
    <i data-lucide="arrow-left" class="w-4 h-4"></i>Back to Servers
  </button>
</div>
`;

const dockerView = `
<!-- Docker View -->
<div x-show="activeView === 'docker'" x-cloak class="p-6">
  <div class="flex justify-between items-center mb-6">
    <div>
      <h2 class="text-2xl font-bold text-white flex items-center gap-3">
        <i data-lucide="container" class="w-7 h-7 text-blue-400"></i>
        Docker Containers
        <span x-show="selectedServer?.environment === 'production'" class="px-2 py-1 text-xs font-bold rounded bg-red-500/20 text-red-400 border border-red-500/50 animate-pulse">⚠️ PRODUCTION</span>
        <span x-show="selectedServer?.environment === 'staging'" class="px-2 py-1 text-xs font-bold rounded bg-yellow-500/20 text-yellow-400 border border-yellow-500/50">STAGING</span>
        <span x-show="selectedServer?.environment === 'development'" class="px-2 py-1 text-xs font-bold rounded bg-green-500/20 text-green-400 border border-green-500/50">DEV</span>
      </h2>
      <p class="text-gray-400 text-sm mt-1" x-text="selectedServer?.name + ' (' + selectedServer?.host + ')'"></p>
    </div>
    <div class="flex gap-2">
      <button
        @click="loadContainers()"
        :disabled="docker.loading"
        class="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 rounded-lg font-medium transition-colors flex items-center gap-2"
      >
        <i data-lucide="refresh-cw" class="w-4 h-4" :class="docker.loading ? 'animate-spin' : ''"></i>Refresh
      </button>
      <button
        @click="loadDockerImages()"
        class="px-4 py-2 bg-kuma-card hover:bg-gray-600 rounded-lg transition-colors flex items-center gap-2"
      >
        <i data-lucide="layers" class="w-4 h-4"></i>Images
      </button>
    </div>
  </div>

  <!-- Container Stats Summary -->
  <div class="grid grid-cols-4 gap-4 mb-6">
    <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
      <div class="text-gray-400 text-sm flex items-center gap-2"><i data-lucide="box" class="w-4 h-4"></i>Total</div>
      <div class="text-2xl font-bold text-white" x-text="docker.containers.length"></div>
    </div>
    <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
      <div class="text-gray-400 text-sm flex items-center gap-2"><i data-lucide="play-circle" class="w-4 h-4 text-kuma-green"></i>Running</div>
      <div class="text-2xl font-bold text-kuma-green" x-text="docker.containers.filter(c => c.state === 'running').length"></div>
    </div>
    <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
      <div class="text-gray-400 text-sm flex items-center gap-2"><i data-lucide="stop-circle" class="w-4 h-4 text-kuma-red"></i>Stopped</div>
      <div class="text-2xl font-bold text-kuma-red" x-text="docker.containers.filter(c => c.state === 'exited').length"></div>
    </div>
    <div class="bg-kuma-dark rounded-xl p-4 border border-gray-700">
      <div class="text-gray-400 text-sm flex items-center gap-2"><i data-lucide="pause-circle" class="w-4 h-4 text-kuma-yellow"></i>Other</div>
      <div class="text-2xl font-bold text-kuma-yellow" x-text="docker.containers.filter(c => !['running', 'exited'].includes(c.state)).length"></div>
    </div>
  </div>

  <!-- Containers List -->
  <div class="bg-kuma-dark rounded-xl border border-gray-700 overflow-hidden">
    <div class="p-4 border-b border-gray-700 flex items-center justify-between">
      <h3 class="font-semibold text-white flex items-center gap-2">
        <i data-lucide="boxes" class="w-5 h-5 text-blue-400"></i>Containers
      </h3>
      <div class="text-sm text-gray-400">
        <label class="flex items-center gap-2">
          <input type="checkbox" x-model="docker.showAll" @change="loadContainers()" class="rounded bg-kuma-darker border-gray-600" />
          Show stopped
        </label>
      </div>
    </div>

    <!-- Loading -->
    <div x-show="docker.loading" class="p-8 text-center">
      <div class="animate-spin w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full mx-auto"></div>
      <div class="mt-2 text-gray-400">Loading containers...</div>
    </div>

    <!-- Error -->
    <div x-show="docker.error && !docker.loading" class="p-8 text-center text-red-400">
      <i data-lucide="alert-circle" class="w-8 h-8 mx-auto mb-2"></i>
      <div x-text="docker.error"></div>
    </div>

    <!-- Container List -->
    <div x-show="!docker.loading && !docker.error" class="divide-y divide-gray-700/50">
      <template x-for="container in docker.containers" :key="container.id">
        <div class="p-4 hover:bg-kuma-card/30 transition-colors">
          <div class="flex items-center gap-4">
            <div
              :class="{
                'bg-kuma-green': container.state === 'running',
                'bg-kuma-red': container.state === 'exited',
                'bg-kuma-yellow': container.state === 'paused',
                'bg-kuma-gray': !['running', 'exited', 'paused'].includes(container.state)
              }"
              class="w-3 h-3 rounded-full flex-shrink-0"
            ></div>
            <div class="flex-1 min-w-0">
              <div class="flex items-center gap-2">
                <span class="font-medium text-white" x-text="container.name"></span>
                <span
                  class="text-xs px-2 py-0.5 rounded-full"
                  :class="{
                    'bg-kuma-green/20 text-kuma-green': container.state === 'running',
                    'bg-kuma-red/20 text-kuma-red': container.state === 'exited',
                    'bg-kuma-yellow/20 text-kuma-yellow': container.state === 'paused',
                    'bg-gray-600/20 text-gray-400': !['running', 'exited', 'paused'].includes(container.state)
                  }"
                  x-text="container.state"
                ></span>
              </div>
              <div class="text-sm text-gray-400 truncate" x-text="container.image"></div>
              <div class="text-xs text-gray-500 mt-1" x-text="container.status"></div>
            </div>
            <div class="text-xs text-gray-400 font-mono max-w-32 truncate" x-text="container.ports || '-'" :title="container.ports"></div>
            <div class="flex gap-1">
              <template x-if="container.state !== 'running'">
                <button @click="containerAction(container.id, 'start')" class="p-2 hover:bg-green-600/20 text-green-400 rounded-lg transition-colors" title="Start">
                  <i data-lucide="play" class="w-4 h-4"></i>
                </button>
              </template>
              <template x-if="container.state === 'running'">
                <button @click="containerAction(container.id, 'stop')" class="p-2 hover:bg-red-600/20 text-red-400 rounded-lg transition-colors" title="Stop">
                  <i data-lucide="square" class="w-4 h-4"></i>
                </button>
              </template>
              <button @click="containerAction(container.id, 'restart')" class="p-2 hover:bg-yellow-600/20 text-yellow-400 rounded-lg transition-colors" title="Restart">
                <i data-lucide="rotate-cw" class="w-4 h-4"></i>
              </button>
              <button @click="showContainerLogs(container)" class="p-2 hover:bg-blue-600/20 text-blue-400 rounded-lg transition-colors" title="Logs">
                <i data-lucide="scroll-text" class="w-4 h-4"></i>
              </button>
              <button @click="showContainerStats(container)" class="p-2 hover:bg-purple-600/20 text-purple-400 rounded-lg transition-colors" title="Stats">
                <i data-lucide="activity" class="w-4 h-4"></i>
              </button>
            </div>
          </div>
        </div>
      </template>

      <div x-show="docker.containers.length === 0 && !docker.loading && !docker.error" class="p-8 text-center text-gray-500">
        <i data-lucide="inbox" class="w-8 h-8 mx-auto mb-2 opacity-50"></i>
        <div>No containers found</div>
      </div>
    </div>
  </div>

  <button
    @click="activeView = 'servers'"
    class="mt-6 text-blue-400 hover:text-blue-300 flex items-center gap-1"
  >
    <i data-lucide="arrow-left" class="w-4 h-4"></i>Back to Servers
  </button>
</div>
`;

// Read statistics view
const statisticsView = readTemplate('templates/statistics-view.html');

// Generate sidebar dengan server list inline
const sidebarContent = readTemplate('templates/sidebar.html');
const serverItemContent = readTemplate('templates/server-item.html');

// Replace placeholder di sidebar dengan server list
const fullSidebar = sidebarContent.replace(
    '<!-- Server items will be rendered here -->',
    serverItemContent
);

// Main content
const mainContent = `
<main class="flex-1 overflow-y-auto">
  ${serverDetailView}
  ${jumpServersView}
  ${activityView}
  ${dockerView}
  ${statisticsView}
</main>
`;

// Gabungkan semua JS: bundled libs + app modules
const fullJS = `
${bundledJS}

${readAppModules()}

// Start Alpine after all modules are loaded
document.addEventListener('DOMContentLoaded', () => {
  if (window.Alpine) {
    window.Alpine.start();
  }
});
`;

// Build final HTML
console.log('📄 Generating HTML...');
let html = mainTemplate
    .replace('{{CSS}}', tailwindCSS)
    .replace('{{SIDEBAR}}', fullSidebar)
    .replace('{{MAIN_CONTENT}}', mainContent)
    .replace('{{MODALS}}', readModals())
    .replace('{{TOAST}}', readTemplate('templates/toast.html'))
    .replace('___BATIK_JS_PLACEHOLDER___', fullJS);

// Write output
writeFileSync(OUTPUT_FILE, html);

console.log(`\n✅ Built: ${OUTPUT_FILE}`);
console.log(`   Total size: ${(html.length / 1024).toFixed(2)} KB`);
console.log(`   - CSS: ${(tailwindCSS.length / 1024).toFixed(2)} KB`);
console.log(`   - JS: ${(fullJS.length / 1024).toFixed(2)} KB`);

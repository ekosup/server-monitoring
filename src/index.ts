import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { logger } from 'hono/logger';
import { serveStatic } from 'hono/bun';
import { config } from './config';
import { initDatabase } from './db';
import { schedulerService } from './core/scheduler';
import { authMiddleware, createAuthRoutes } from './core/auth';

// API Routes
import servers from './api/servers';
import jumpServers from './api/jump-servers';
import monitors from './api/monitors';
import status from './api/status';
import docker from './api/docker';
import statistics from './api/statistics';

// Initialize database
initDatabase();

// Start scheduler for automatic health checks
schedulerService.start();

// Create app
const app = new Hono();

// Middleware
app.use('*', cors());
app.use('*', logger());

// Auth middleware (must be before routes)
app.use('*', authMiddleware);

// Auth routes
app.route('/api/auth', createAuthRoutes());

// API Routes
app.route('/api/servers', servers);
app.route('/api/jump-servers', jumpServers);
app.route('/api/monitors', monitors);
app.route('/api/status', status);
app.route('/api/statistics', statistics);

// Docker routes (nested under servers)
app.route('/api/servers', docker);

// Health endpoint
app.get('/health', (c) => {
    return c.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Serve login page
app.get('/login', async (c) => {
    const file = Bun.file('./frontend/dist/login.html');
    if (await file.exists()) {
        return new Response(await file.text(), {
            headers: { 'Content-Type': 'text/html' }
        });
    }
    // Fallback inline login page with techy styling
    return c.html(`
        <!DOCTYPE html>
        <html><head><title>Login - BATIK Monitoring</title>
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap" rel="stylesheet">
        <style>
            * { box-sizing: border-box; margin: 0; padding: 0; }
            body { 
                font-family: 'JetBrains Mono', monospace; 
                background: #09090b; 
                color: #fafafa; 
                display: flex; 
                justify-content: center; 
                align-items: center; 
                min-height: 100vh; 
            }
            .login-container {
                width: 100%;
                max-width: 340px;
                padding: 1rem;
            }
            .login-box { 
                background: #18181b; 
                padding: 1.5rem;
                border-radius: 4px;
                border: 1px solid #27272a;
            }
            .logo {
                display: flex;
                align-items: center;
                justify-content: center;
                gap: 0.5rem;
                margin-bottom: 1.5rem;
            }
            .logo-icon {
                width: 24px;
                height: 24px;
                color: #22c55e;
            }
            .logo-text {
                font-size: 14px;
                font-weight: 700;
                letter-spacing: 0.1em;
                color: #fafafa;
            }
            .logo-sub {
                font-size: 10px;
                color: #52525b;
                text-align: center;
                margin-top: -0.75rem;
                margin-bottom: 1.5rem;
                letter-spacing: 0.05em;
            }
            .form-group {
                margin-bottom: 0.75rem;
            }
            label {
                display: block;
                font-size: 10px;
                color: #71717a;
                margin-bottom: 0.25rem;
                text-transform: uppercase;
                letter-spacing: 0.05em;
            }
            input { 
                width: 100%; 
                padding: 0.625rem 0.75rem;
                border: 1px solid #27272a; 
                border-radius: 4px; 
                background: #09090b; 
                color: #fafafa; 
                font-family: 'JetBrains Mono', monospace;
                font-size: 13px;
                transition: border-color 0.15s;
            }
            input:focus {
                outline: none;
                border-color: #22c55e;
            }
            input::placeholder {
                color: #52525b;
            }
            button { 
                width: 100%; 
                padding: 0.625rem;
                background: #22c55e; 
                color: #000; 
                border: none; 
                border-radius: 4px; 
                cursor: pointer; 
                font-family: 'JetBrains Mono', monospace;
                font-size: 11px;
                font-weight: 600;
                text-transform: uppercase;
                letter-spacing: 0.1em;
                transition: filter 0.15s;
                margin-top: 0.5rem;
            }
            button:hover { 
                filter: brightness(1.1);
            }
            button:active {
                filter: brightness(0.95);
            }
            .error { 
                background: rgba(239, 68, 68, 0.1);
                border: 1px solid rgba(239, 68, 68, 0.3);
                color: #ef4444; 
                font-size: 11px;
                padding: 0.5rem 0.75rem;
                border-radius: 4px;
                margin-bottom: 0.75rem;
                display: none; 
            }
            .footer {
                text-align: center;
                margin-top: 1rem;
                font-size: 10px;
                color: #3f3f46;
            }
            .captcha-box {
                display: flex;
                align-items: center;
                gap: 0.5rem;
                margin-bottom: 0.75rem;
            }
            .captcha-question {
                background: #09090b;
                border: 1px solid #27272a;
                border-radius: 4px;
                padding: 0.5rem 0.75rem;
                font-size: 13px;
                color: #22c55e;
                white-space: nowrap;
                flex-shrink: 0;
            }
            .captcha-input {
                width: 70px !important;
                text-align: center;
            }
            .captcha-refresh {
                background: transparent;
                border: 1px solid #27272a;
                border-radius: 4px;
                padding: 0.5rem;
                cursor: pointer;
                color: #71717a;
                width: auto;
                margin: 0;
                display: flex;
                align-items: center;
                justify-content: center;
                transition: all 0.15s;
            }
            .captcha-refresh:hover {
                border-color: #22c55e;
                color: #22c55e;
            }
            .captcha-refresh svg {
                width: 14px;
                height: 14px;
            }
        </style>
        </head><body>
        <div class="login-container">
            <div class="login-box">
                <div class="logo">
                    <svg class="logo-icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="4 17 10 11 4 5"></polyline>
                        <line x1="12" y1="19" x2="20" y2="19"></line>
                    </svg>
                    <span class="logo-text">BATIK</span>
                </div>
                <p class="logo-sub">Server Monitoring System</p>
                <div id="error" class="error"></div>
                <form id="loginForm">
                    <div class="form-group">
                        <label>Username</label>
                        <input type="text" name="username" placeholder="admin" required autocomplete="username">
                    </div>
                    <div class="form-group">
                        <label>Password</label>
                        <input type="password" name="password" placeholder="••••••••" required autocomplete="current-password">
                    </div>
                    <div class="form-group">
                        <label>Verification</label>
                        <div class="captcha-box">
                            <span id="captchaQuestion" class="captcha-question"></span>
                            <span style="color: #52525b">=</span>
                            <input type="text" id="captchaAnswer" class="captcha-input" placeholder="?" required autocomplete="off">
                            <button type="button" id="refreshCaptcha" class="captcha-refresh" title="New question">
                                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"></path>
                                    <path d="M3 3v5h5"></path>
                                    <path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"></path>
                                    <path d="M16 21h5v-5"></path>
                                </svg>
                            </button>
                        </div>
                    </div>
                    <button type="submit">Sign In</button>
                </form>
            </div>
            <p class="footer">Secure Access Only</p>
        </div>
        <script>
            let captchaAnswer = 0;
            
            function generateCaptcha() {
                const ops = ['+', '-', '×'];
                const op = ops[Math.floor(Math.random() * ops.length)];
                let a, b, answer;
                
                if (op === '+') {
                    a = Math.floor(Math.random() * 20) + 1;
                    b = Math.floor(Math.random() * 20) + 1;
                    answer = a + b;
                } else if (op === '-') {
                    a = Math.floor(Math.random() * 20) + 10;
                    b = Math.floor(Math.random() * 10) + 1;
                    answer = a - b;
                } else {
                    a = Math.floor(Math.random() * 10) + 1;
                    b = Math.floor(Math.random() * 10) + 1;
                    answer = a * b;
                }
                
                captchaAnswer = answer;
                document.getElementById('captchaQuestion').textContent = a + ' ' + op + ' ' + b;
                document.getElementById('captchaAnswer').value = '';
            }
            
            generateCaptcha();
            document.getElementById('refreshCaptcha').onclick = generateCaptcha;
            
            document.getElementById('loginForm').onsubmit = async (e) => {
                e.preventDefault();
                const form = e.target;
                const btn = form.querySelector('button[type="submit"]');
                const error = document.getElementById('error');
                const userAnswer = parseInt(document.getElementById('captchaAnswer').value);
                
                error.style.display = 'none';
                
                // Verify captcha first
                if (isNaN(userAnswer) || userAnswer !== captchaAnswer) {
                    error.style.display = 'block';
                    error.textContent = 'Incorrect verification answer';
                    generateCaptcha();
                    return;
                }
                
                btn.textContent = 'Signing in...';
                btn.disabled = true;
                
                try {
                    const res = await fetch('/api/auth/login', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            username: form.username.value,
                            password: form.password.value
                        })
                    });
                    if (res.ok) {
                        window.location.href = '/';
                    } else {
                        error.style.display = 'block';
                        error.textContent = 'Invalid credentials';
                        btn.textContent = 'Sign In';
                        btn.disabled = false;
                        generateCaptcha();
                    }
                } catch (err) {
                    error.style.display = 'block';
                    error.textContent = 'Connection error';
                    btn.textContent = 'Sign In';
                    btn.disabled = false;
                    generateCaptcha();
                }
            };
        </script>
        </body></html>
    `);
});

// Serve main page (built from modular sources or fallback)
app.get('/', async (c) => {
    // Try built index first, fallback to legacy
    let file = Bun.file('./frontend/dist/index.html');
    if (!await file.exists()) {
        file = Bun.file('./frontend/dist/index-lucide.html');
    }
    return new Response(await file.text(), {
        headers: { 'Content-Type': 'text/html' }
    });
});

// Serve static frontend
app.use('/*', serveStatic({ root: './frontend/dist' }));

// Fallback to index.html for SPA routing
app.get('*', serveStatic({ path: './frontend/dist/index-kuma.html' }));

console.log(`
╔══════════════════════════════════════════════════════════════╗
║                    Server Monitoring App                     ║
╠══════════════════════════════════════════════════════════════╣
║  🚀 Server running at http://localhost:${config.port}               ║
║                                                              ║
║  📡 API Endpoints:                                           ║
║     GET  /api/status          - Dashboard status             ║
║     GET  /api/servers         - List servers                 ║
║     GET  /api/jump-servers    - List jump servers            ║
║     GET  /api/monitors        - List monitors                ║
║                                                              ║
║  🔧 Quick Start:                                             ║
║     1. Setup jump server: POST /api/jump-servers             ║
║     2. Add servers: POST /api/servers                        ║
║     3. Test connection: POST /api/servers/:id/ping           ║
║     4. Run health check: POST /api/status/check-all          ║
╚══════════════════════════════════════════════════════════════╝
`);

export default {
    port: config.port,
    fetch: app.fetch,
};

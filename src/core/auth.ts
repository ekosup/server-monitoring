/**
 * Simple Auth Module
 * Basic session-based authentication
 */

import { Context, Next } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';

// Config from environment or defaults
const AUTH_CONFIG = {
    username: process.env.AUTH_USERNAME || 'admin',
    password: process.env.AUTH_PASSWORD || 'admin123',
    sessionSecret: process.env.SESSION_SECRET || 'batik-monitoring-secret-key-change-in-prod',
    sessionMaxAge: 60 * 60 * 24 * 7, // 7 days in seconds
};

// Simple in-memory session store (for single instance)
const sessions = new Map<string, { username: string; createdAt: number }>();

// Generate session ID
function generateSessionId(): string {
    const array = new Uint8Array(32);
    crypto.getRandomValues(array);
    return Array.from(array, b => b.toString(16).padStart(2, '0')).join('');
}

// Hash password (simple for demo - use bcrypt in production)
async function hashPassword(password: string): Promise<string> {
    const encoder = new TextEncoder();
    const data = encoder.encode(password + AUTH_CONFIG.sessionSecret);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
}

// Verify password
async function verifyPassword(password: string, hash: string): Promise<boolean> {
    const passwordHash = await hashPassword(password);
    return passwordHash === hash;
}

// Login handler
export async function login(username: string, password: string): Promise<string | null> {
    // Check credentials
    if (username !== AUTH_CONFIG.username) {
        return null;
    }

    const expectedHash = await hashPassword(AUTH_CONFIG.password);
    const providedHash = await hashPassword(password);

    if (providedHash !== expectedHash) {
        return null;
    }

    // Create session
    const sessionId = generateSessionId();
    sessions.set(sessionId, {
        username,
        createdAt: Date.now(),
    });

    return sessionId;
}

// Logout handler
export function logout(sessionId: string): void {
    sessions.delete(sessionId);
}

// Verify session
export function verifySession(sessionId: string): boolean {
    const session = sessions.get(sessionId);
    if (!session) return false;

    // Check if session expired
    const age = (Date.now() - session.createdAt) / 1000;
    if (age > AUTH_CONFIG.sessionMaxAge) {
        sessions.delete(sessionId);
        return false;
    }

    return true;
}

// Get current user from session
export function getCurrentUser(sessionId: string): string | null {
    const session = sessions.get(sessionId);
    return session?.username || null;
}

// Auth middleware
export async function authMiddleware(c: Context, next: Next) {
    const path = new URL(c.req.url).pathname;

    // Skip auth for login page and API
    if (path === '/login' || path === '/api/auth/login' || path === '/api/auth/check') {
        return next();
    }

    // Skip auth for static assets
    if (path.startsWith('/assets/') || path.endsWith('.js') || path.endsWith('.css') || path.endsWith('.ico')) {
        return next();
    }

    // Skip health endpoint
    if (path === '/health') {
        return next();
    }

    // Check session
    const sessionId = getCookie(c, 'session');

    if (!sessionId || !verifySession(sessionId)) {
        // For API requests, return 401
        if (path.startsWith('/api/')) {
            return c.json({ error: 'Unauthorized' }, 401);
        }
        // For page requests, redirect to login
        return c.redirect('/login');
    }

    // Set user in context
    c.set('user', getCurrentUser(sessionId));

    return next();
}

// Auth API routes
export function createAuthRoutes() {
    const { Hono } = require('hono');
    const auth = new Hono();

    // Login
    auth.post('/login', async (c: Context) => {
        try {
            const { username, password } = await c.req.json();

            const sessionId = await login(username, password);

            if (!sessionId) {
                return c.json({ error: 'Invalid credentials' }, 401);
            }

            // Set cookie
            setCookie(c, 'session', sessionId, {
                path: '/',
                httpOnly: true,
                secure: true, // Always secure via Cloudflare
                sameSite: 'Strict', // Stricter CSRF protection
                maxAge: AUTH_CONFIG.sessionMaxAge,
            });

            return c.json({ success: true, username: AUTH_CONFIG.username });
        } catch (e) {
            return c.json({ error: 'Login failed' }, 500);
        }
    });

    // Logout
    auth.post('/logout', (c: Context) => {
        const sessionId = getCookie(c, 'session');
        if (sessionId) {
            logout(sessionId);
            deleteCookie(c, 'session', { path: '/' });
        }
        return c.json({ success: true });
    });

    // Check auth status
    auth.get('/check', (c: Context) => {
        const sessionId = getCookie(c, 'session');
        const isAuthenticated = sessionId ? verifySession(sessionId) : false;
        const user = isAuthenticated ? getCurrentUser(sessionId!) : null;

        return c.json({
            authenticated: isAuthenticated,
            user,
        });
    });

    return auth;
}

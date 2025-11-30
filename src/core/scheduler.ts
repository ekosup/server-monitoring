import cron from 'node-cron';
import { db } from '../db';
import { healthCheckService } from './health-check';
import type { Monitor, Server } from '../types';

/**
 * Scheduler Service - Manages scheduled health checks
 */
export class SchedulerService {
    private jobs: Map<string, cron.ScheduledTask> = new Map();
    private isRunning = false;

    /**
     * Start the scheduler
     */
    start() {
        if (this.isRunning) return;

        console.log('⏰ Starting scheduler...');

        // Run health check every minute for all monitors
        // In production, you might want different intervals per monitor
        const mainJob = cron.schedule('* * * * *', async () => {
            await this.runScheduledChecks();
        });

        this.jobs.set('main', mainJob);
        this.isRunning = true;

        console.log('✅ Scheduler started');
    }

    /**
     * Stop the scheduler
     */
    stop() {
        console.log('⏹️ Stopping scheduler...');

        for (const [name, job] of this.jobs) {
            job.stop();
        }

        this.jobs.clear();
        this.isRunning = false;

        console.log('✅ Scheduler stopped');
    }

    /**
     * Run scheduled health checks
     */
    private async runScheduledChecks() {
        const now = new Date();

        // Get all active monitors that need to be checked
        const monitors = db.query(`
      SELECT m.*, s.id as server_id, s.name as server_name
      FROM monitors m
      JOIN servers s ON m.server_id = s.id
      WHERE m.is_active = 1 AND s.is_active = 1
    `).all() as (Monitor & { server_name: string })[];

        for (const monitor of monitors) {
            // Check if it's time to run this monitor
            const lastResult = db.query(`
        SELECT checked_at FROM monitor_results 
        WHERE monitor_id = ? 
        ORDER BY checked_at DESC 
        LIMIT 1
      `).get(monitor.id) as { checked_at: string } | undefined;

            const shouldRun = !lastResult ||
                (now.getTime() - new Date(lastResult.checked_at).getTime()) >= monitor.interval_seconds * 1000;

            if (shouldRun) {
                try {
                    console.log(`🔍 Checking: ${monitor.server_name} - ${monitor.name}`);
                    await healthCheckService.checkServer(monitor.server_id);
                } catch (error: any) {
                    console.error(`❌ Error checking ${monitor.name}:`, error.message);
                }
            }
        }
    }

    /**
     * Get scheduler status
     */
    getStatus() {
        return {
            isRunning: this.isRunning,
            jobCount: this.jobs.size,
        };
    }
}

// Singleton instance
export const schedulerService = new SchedulerService();

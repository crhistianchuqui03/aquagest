import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { OutageStatus } from '@prisma/client';
import type { Env } from '../config/env';
import { PrismaService } from '../prisma/prisma.service';
import { OutageNotifier } from './outage-notifier.service';

/** Margen para que el envío en segundo plano termine antes de reintentarlo. */
const RETRY_AFTER_MS = 2 * 60 * 1000;
const RETRY_BATCH = 20;

/**
 * Tarea de cada minuto:
 *  1. Actualiza el estado de los cortes según la hora (programado → en curso → finalizado).
 *  2. Reintenta los avisos de cortes que aún no se notificaron (p. ej. si la API se reinició).
 * Es segura con varias instancias: los avisos son idempotentes (dedupeKey).
 */
@Injectable()
export class OutagesScheduler {
  private readonly logger = new Logger(OutagesScheduler.name);
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifier: OutageNotifier,
    private readonly config: ConfigService<Env, true>,
  ) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async tick(): Promise<void> {
    if (!this.config.get('SCHEDULER_ENABLED', { infer: true }) || this.running) return;
    this.running = true;
    try {
      await this.updateStatuses(new Date());
      await this.retryPendingNotices(new Date());
    } catch (error) {
      this.logger.error('Falló la tarea periódica de cortes', error as Error);
    } finally {
      this.running = false;
    }
  }

  async updateStatuses(now: Date): Promise<void> {
    const finished = await this.prisma.corteProgramado.updateMany({
      where: {
        status: { in: [OutageStatus.PROGRAMADO, OutageStatus.EN_CURSO] },
        endsAt: { lte: now },
      },
      data: { status: OutageStatus.FINALIZADO },
    });
    const started = await this.prisma.corteProgramado.updateMany({
      where: { status: OutageStatus.PROGRAMADO, startsAt: { lte: now }, endsAt: { gt: now } },
      data: { status: OutageStatus.EN_CURSO },
    });
    if (finished.count || started.count) {
      this.logger.log(`Cortes: ${started.count} en curso, ${finished.count} finalizados`);
    }
  }

  async retryPendingNotices(now: Date): Promise<void> {
    const pending = await this.prisma.corteProgramado.findMany({
      where: {
        status: { in: [OutageStatus.PROGRAMADO, OutageStatus.EN_CURSO] },
        notifiedAt: null,
        updatedAt: { lt: new Date(now.getTime() - RETRY_AFTER_MS) },
      },
      select: { id: true },
      orderBy: { startsAt: 'asc' },
      take: RETRY_BATCH,
    });
    for (const { id } of pending) {
      this.logger.warn(`Reintentando avisos del corte ${id}`);
      await this.notifier.dispatch(id, 'SCHEDULED');
    }
  }
}

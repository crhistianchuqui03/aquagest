import { Injectable, Logger } from '@nestjs/common';
import { OutageStatus } from '@prisma/client';
import { NotificationsService, type SendStats } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { buildOutageMessage, outageDedupeKey, type OutageNoticeKind } from './outage-rules';

/** Envía los avisos de un corte a los usuarios de su sector. */
@Injectable()
export class OutageNotifier {
  private readonly logger = new Logger(OutageNotifier.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  /** No bloquea la respuesta HTTP; si falla, la tarea periódica lo reintenta. */
  dispatchInBackground(outageId: string, kind: OutageNoticeKind): void {
    void this.dispatch(outageId, kind).catch((error: unknown) =>
      this.logger.error(`No se pudieron enviar los avisos del corte ${outageId}`, error as Error),
    );
  }

  async dispatch(outageId: string, kind: OutageNoticeKind): Promise<SendStats | null> {
    const outage = await this.prisma.corteProgramado.findUnique({
      where: { id: outageId },
      include: { sector: { select: { name: true } } },
    });
    if (!outage) return null;
    if (kind !== 'CANCELLED' && outage.status === OutageStatus.CANCELADO) return null;

    // Destinatarios: quienes viven en el sector o tienen un suministro en él.
    const recipients = await this.prisma.usuario.findMany({
      where: {
        isActive: true,
        OR: [{ sectorId: outage.sectorId }, { supplies: { some: { sectorId: outage.sectorId } } }],
      },
      select: { id: true, phone: true },
    });

    const message = buildOutageMessage({ ...outage, sectorName: outage.sector.name }, kind);
    const stats = await this.notifications.sendToUsers(recipients, message, {
      dedupeKey: outageDedupeKey(outage, kind),
      outageId,
    });

    if (kind !== 'CANCELLED') {
      // Solo se marca si el corte no fue reprogramado mientras se enviaba.
      await this.prisma.corteProgramado.updateMany({
        where: { id: outageId, startsAt: outage.startsAt, endsAt: outage.endsAt },
        data: { notifiedAt: new Date() },
      });
    }
    return stats;
  }
}

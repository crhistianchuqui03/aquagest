import { Global, Injectable, Module } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

/** Configuración persistente clave → JSON (tabla system_settings). */
@Injectable()
export class SettingsService {
  constructor(private readonly prisma: PrismaService) {}

  async get<T>(key: string): Promise<T | null> {
    const row = await this.prisma.systemSetting.findUnique({ where: { key } });
    return (row?.value as T | undefined) ?? null;
  }

  async set(key: string, value: Prisma.InputJsonValue): Promise<void> {
    await this.prisma.systemSetting.upsert({
      where: { key },
      update: { value },
      create: { key, value },
    });
  }

  /**
   * Devuelve el valor guardado o crea uno nuevo. Si dos instancias arrancan
   * a la vez, gana la primera escritura y ambas usan el mismo valor.
   */
  async getOrCreate<T extends Prisma.InputJsonValue>(key: string, create: () => T): Promise<T> {
    const existing = await this.get<T>(key);
    if (existing) return existing;
    await this.prisma.systemSetting.createMany({
      data: [{ key, value: create() }],
      skipDuplicates: true,
    });
    return (await this.get<T>(key)) as T;
  }
}

@Global()
@Module({ providers: [SettingsService], exports: [SettingsService] })
export class SettingsModule {}

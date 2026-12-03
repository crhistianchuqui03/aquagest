import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { processPhoto, sniffImageType } from './images';
import { assertSafeKey, LocalStorageDriver } from './storage';

const MB = 1024 * 1024;

describe('sniffImageType', () => {
  it('reconoce JPEG, PNG y WebP por sus primeros bytes', async () => {
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#fff' } })
      .png()
      .toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    const webp = await sharp(png).webp().toBuffer();
    expect(sniffImageType(png)).toBe('image/png');
    expect(sniffImageType(jpg)).toBe('image/jpeg');
    expect(sniffImageType(webp)).toBe('image/webp');
  });

  it('rechaza archivos que solo dicen ser imágenes', () => {
    expect(sniffImageType(Buffer.from('<?php echo "hola"; ?>'))).toBeNull();
    expect(sniffImageType(Buffer.from('%PDF-1.7'))).toBeNull();
  });
});

describe('processPhoto', () => {
  it('reduce a 1600 px, convierte a JPEG y elimina los metadatos EXIF', async () => {
    const original = await sharp({
      create: { width: 3200, height: 2000, channels: 3, background: '#0369a1' },
    })
      .withMetadata({ exif: { IFD0: { Make: 'Telefono', Copyright: 'GPS de mi casa' } } })
      .jpeg()
      .toBuffer();
    expect((await sharp(original).metadata()).exif).toBeDefined();

    const result = await processPhoto(original, 5 * MB);
    const meta = await sharp(result.buffer).metadata();

    expect(result.mimeType).toBe('image/jpeg');
    expect(meta.width).toBe(1600);
    expect(meta.height).toBe(1000);
    expect(meta.exif).toBeUndefined();
    expect(result.sizeBytes).toBe(result.buffer.length);
  });

  it('no agranda fotos pequeñas', async () => {
    const small = await sharp({
      create: { width: 640, height: 480, channels: 3, background: '#fff' },
    })
      .png()
      .toBuffer();
    const meta = await sharp((await processPhoto(small, 5 * MB)).buffer).metadata();
    expect(meta.width).toBe(640);
  });

  it('rechaza archivos de más de 5 MB y los que no son imágenes', async () => {
    await expect(processPhoto(Buffer.alloc(5 * MB + 1, 0xff), 5 * MB)).rejects.toThrow(/5 MB/);
    await expect(processPhoto(Buffer.from('no soy una foto'), 5 * MB)).rejects.toThrow(
      /JPG, PNG o WebP/,
    );
  });

  it('rechaza imágenes dañadas aunque tengan la cabecera correcta', async () => {
    const broken = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(100, 0x00)]);
    await expect(processPhoto(broken, 5 * MB)).rejects.toThrow(/dañada/);
  });
});

describe('LocalStorageDriver', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'aquagest-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('guarda, lee y borra archivos', async () => {
    const storage = new LocalStorageDriver(dir);
    await storage.put('incidencias/abc/foto.jpg', Buffer.from('datos'));
    expect((await storage.get('incidencias/abc/foto.jpg')).toString()).toBe('datos');
    await storage.delete('incidencias/abc/foto.jpg');
    await expect(storage.get('incidencias/abc/foto.jpg')).rejects.toThrow();
  });

  it('impide salir de la carpeta de almacenamiento', async () => {
    const storage = new LocalStorageDriver(dir);
    await expect(storage.put('../../etc/passwd', Buffer.from('x'))).rejects.toThrow();
    expect(() => assertSafeKey('/absoluta/foto.jpg')).toThrow();
    expect(() => assertSafeKey('incidencias/../secreto')).toThrow();
  });
});

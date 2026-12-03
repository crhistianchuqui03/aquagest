import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  HttpException,
  PayloadTooLargeException,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

/** Traduce los errores de multer (en inglés) a mensajes claros para el ciudadano. */
@Catch(PayloadTooLargeException, BadRequestException)
export class UploadErrorsFilter implements ExceptionFilter {
  constructor(
    private readonly maxMb: number,
    private readonly maxFiles: number,
  ) {}

  catch(exception: HttpException, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception.getStatus();
    const body = exception.getResponse();
    const message =
      typeof body === 'object' && body !== null ? (body as { message?: unknown }).message : body;

    const translations: Record<string, string> = {
      'File too large': `Cada foto puede pesar como máximo ${this.maxMb} MB`,
      'Too many files': `Puedes adjuntar como máximo ${this.maxFiles} fotos`,
      'Unexpected field': 'Las fotos deben enviarse en el campo "photos"',
    };
    const translated = typeof message === 'string' ? translations[message] : undefined;
    response
      .status(status)
      .json(translated ? { statusCode: status, message: translated, error: exception.name } : body);
  }
}

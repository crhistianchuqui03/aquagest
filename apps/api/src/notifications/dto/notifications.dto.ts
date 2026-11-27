import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, IsUrl, Length, ValidateNested } from 'class-validator';
import { PaginationQueryDto } from '../../common/pagination';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  /** Solo avisos sin leer. */
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unreadOnly?: boolean;
}

export class PushKeysDto {
  @IsString()
  @Length(10, 200)
  p256dh: string;

  @IsString()
  @Length(10, 100)
  auth: string;
}

/** Suscripción tal como la entrega PushManager.subscribe() en el navegador. */
export class PushSubscriptionDto {
  @IsUrl({ protocols: ['https'], require_protocol: true }, { message: 'Endpoint inválido' })
  @Length(10, 1000)
  endpoint: string;

  @ValidateNested()
  @Type(() => PushKeysDto)
  keys: PushKeysDto;
}

export class PushUnsubscribeDto {
  @IsString()
  @Length(10, 1000)
  endpoint: string;
}

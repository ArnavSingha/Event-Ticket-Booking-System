import { EventCategory, EventStatus } from '@prisma/client';
import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  EVENT_CODE_REGEX,
  MAX_EVENT_PRICE_CENTS,
  MAX_EVENT_TOTAL_SEATS,
  SUPPORTED_CURRENCIES,
} from '../../common/domain/constants';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

const normalizeEventCodeValue = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreateEventDto {
  @Transform(normalizeEventCodeValue)
  @IsString()
  @IsNotEmpty()
  @Matches(EVENT_CODE_REGEX, {
    message:
      'eventCode must be 3-32 characters starting with A-Z or 0-9 and containing only A-Z, 0-9, "_", or "-"',
  })
  eventCode!: string;
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(3)
  @MaxLength(150)
  title!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(10)
  @MaxLength(4000)
  description!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(200)
  venue!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(100)
  city!: string;

  @IsEnum(EventCategory)
  category!: EventCategory;

  @IsDateString()
  startsAt!: string;

  @IsDateString()
  endsAt!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_EVENT_PRICE_CENTS)
  priceCents!: number;

  @IsOptional()
  @IsIn(SUPPORTED_CURRENCIES, {
    message: `currency must be one of: ${SUPPORTED_CURRENCIES.join(', ')}`,
  })
  currency?: string;

  @IsInt()
  @Min(1)
  @Max(MAX_EVENT_TOTAL_SEATS)
  totalSeats!: number;

  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;
}

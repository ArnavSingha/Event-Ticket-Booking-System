import { IsInt, IsUUID, Max, Min } from 'class-validator';
import { MAX_TICKETS_PER_BOOKING } from '../../common/domain/constants';

export class CreateBookingDto {
  @IsUUID()
  eventId!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_TICKETS_PER_BOOKING)
  quantity!: number;
}

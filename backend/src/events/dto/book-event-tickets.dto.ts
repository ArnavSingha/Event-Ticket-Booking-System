import { IsInt, Max, Min } from 'class-validator';
import { MAX_TICKETS_PER_BOOKING } from '../../common/domain/constants';

export class BookEventTicketsDto {
  @IsInt()
  @Min(1)
  @Max(MAX_TICKETS_PER_BOOKING)
  tickets!: number;
}

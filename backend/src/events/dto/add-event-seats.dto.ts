import { IsInt, Max, Min } from 'class-validator';

export class AddEventSeatsDto {
  @IsInt()
  @Min(1)
  @Max(100_000)
  seats!: number;
}

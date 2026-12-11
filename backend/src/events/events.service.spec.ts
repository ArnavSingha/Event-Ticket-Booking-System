import { PrismaService } from '../prisma/prisma.service';
import { EventsService } from './events.service';

describe('EventsService', () => {
  it('omits OR search clause when search query is whitespace-only', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const count = jest.fn().mockResolvedValue(0);
    const prisma = {
      event: { findMany, count, fields: { totalSeats: 'totalSeats' } },
      $transaction: jest.fn((ops: unknown[]) => Promise.all(ops)),
    } as unknown as PrismaService;

    const service = new EventsService(prisma);
    await service.listEvents({
      search: '   ',
      page: 1,
      limit: 12,
      sortBy: 'startsAt',
      sortOrder: 'asc',
    });

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ OR: expect.anything() }),
      }),
    );
  });
});

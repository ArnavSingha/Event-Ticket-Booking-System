import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { requestContextStorage } from './request-context';

const SAFE_REQUEST_ID_REGEX = /^[A-Za-z0-9._:-]{1,64}$/;

@Injectable()
export class RequestIdMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: NextFunction): void {
    const raw = req.header('x-request-id');
    const trimmed = typeof raw === 'string' ? raw.trim() : '';
    const requestId = SAFE_REQUEST_ID_REGEX.test(trimmed) ? trimmed : randomUUID();
    res.setHeader('x-request-id', requestId);

    requestContextStorage.run({ requestId }, () => {
      next();
    });
  }
}

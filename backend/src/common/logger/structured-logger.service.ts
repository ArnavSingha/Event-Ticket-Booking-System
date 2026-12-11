import { Injectable, LoggerService } from '@nestjs/common';
import { getRequestId } from './request-context';

@Injectable()
export class StructuredLogger implements LoggerService {
  log(message: unknown, context?: string): void {
    this.write('info', message, context);
  }

  error(message: unknown, trace?: string, context?: string): void {
    this.write('error', message, context, trace);
  }

  warn(message: unknown, context?: string): void {
    this.write('warn', message, context);
  }

  debug(message: unknown, context?: string): void {
    if (process.env.NODE_ENV !== 'production') {
      this.write('debug', message, context);
    }
  }

  verbose(message: unknown, context?: string): void {
    if (process.env.NODE_ENV !== 'production') {
      this.write('verbose', message, context);
    }
  }

  private write(level: string, message: unknown, context?: string, trace?: string): void {
    const payload: Record<string, unknown> = {
      timestamp: new Date().toISOString(),
      level,
      context: context ?? 'Application',
      message: typeof message === 'string' ? message : JSON.stringify(message),
    };
    const requestId = getRequestId();
    if (requestId) {
      payload.requestId = requestId;
    }
    if (trace) {
      payload.trace = trace;
    }

    const line = JSON.stringify(payload);
    if (level === 'error') {
      process.stderr.write(`${line}\n`);
    } else {
      process.stdout.write(`${line}\n`);
    }
  }
}

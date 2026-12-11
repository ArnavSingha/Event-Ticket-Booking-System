export abstract class DomainError extends Error {
  abstract readonly httpStatus: 400 | 403 | 404 | 409;

  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class DomainValidationError extends DomainError {
  readonly httpStatus = 400 as const;
}

export class DomainForbiddenError extends DomainError {
  readonly httpStatus = 403 as const;
}

export class DomainNotFoundError extends DomainError {
  readonly httpStatus = 404 as const;
}

export class DomainConflictError extends DomainError {
  readonly httpStatus = 409 as const;
}

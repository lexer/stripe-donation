import { STATUS_CODES } from 'node:http';
import {
  type ArgumentsHost,
  Catch,
  ConflictException,
  type ExceptionFilter,
  GoneException,
  HttpException,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Response } from 'express';
import type { ApiErrorDto } from '../../../shared/api-error';
import {
  DomainConflictException,
  DomainGoneException,
  DomainNotFoundException,
  DomainValidationException,
} from './domain-exceptions';

@Catch()
export class ApiExceptionFilter implements ExceptionFilter<Error> {
  catch(exception: Error, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const body = this.toDto(exception);
    response.setHeader('Cache-Control', 'no-store');
    response.status(body.statusCode).json(body);
  }

  toDto(exception: Error): ApiErrorDto {
    const error = this.httpException(exception);
    const result = error.getResponse();
    const details =
      typeof result === 'string'
        ? { message: result }
        : (result as Partial<ApiErrorDto>);
    const statusCode = error.getStatus();
    return {
      statusCode,
      error: details.error ?? STATUS_CODES[statusCode] ?? 'Error',
      message: details.message ?? error.message,
    };
  }

  private httpException(exception: Error): HttpException {
    if (exception instanceof DomainValidationException)
      return new UnprocessableEntityException(exception.messages);
    if (exception instanceof DomainConflictException)
      return new ConflictException(exception.message);
    if (exception instanceof DomainGoneException)
      return new GoneException(exception.message);
    if (exception instanceof DomainNotFoundException)
      return new NotFoundException(exception.message);
    if (exception instanceof HttpException) return exception;
    return new ServiceUnavailableException(
      'Service is temporarily unavailable.',
    );
  }
}

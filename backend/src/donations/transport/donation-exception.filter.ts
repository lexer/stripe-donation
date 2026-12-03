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
import type { ApiErrorDto } from '../../../../shared/api-error';
import { DomainValidationException } from '../domain/domain-validation-exception';
import {
  DonationConflict,
  MissingDonation,
  RetiredDonation,
} from '../domain/donation-service';

@Catch()
export class DonationExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const error = this.httpException(exception);
    const body = error.getResponse() as ApiErrorDto;
    response.setHeader('Cache-Control', 'no-store');
    response.status(error.getStatus()).json(body);
  }

  private httpException(exception: unknown): HttpException {
    if (exception instanceof DomainValidationException)
      return new UnprocessableEntityException(exception.messages);
    if (exception instanceof DonationConflict)
      return new ConflictException('Donation parameters cannot change.');
    if (exception instanceof RetiredDonation)
      return new GoneException('This donation ID is retired.');
    if (exception instanceof MissingDonation)
      return new NotFoundException('Donation does not exist.');
    if (exception instanceof HttpException) return exception;
    return new ServiceUnavailableException(
      'Donation state is temporarily unavailable.',
    );
  }
}

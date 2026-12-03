import {
  Body,
  Controller,
  Header,
  Inject,
  Param,
  Post,
  Res,
  UseFilters,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../../shared/donations';
import {
  type DonationResult,
  DonationService,
  MissingDonation,
} from '../domain/donation-service';
import { DonationExceptionFilter } from './donation-exception.filter';

@Controller('api/donations')
@UseFilters(DonationExceptionFilter)
export class DonationsController {
  constructor(
    @Inject(DonationService) private readonly service: DonationService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async submit(
    @Body() body: DonationSubmissionDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DonationResponseDto> {
    return this.present(await this.service.submit(body), response);
  }

  private present(
    { donation, nextActionSecret }: DonationResult,
    response: Response,
  ): DonationResponseDto {
    if (donation.status === 'retired_missing') throw new MissingDonation();
    response.status(donation.terminal ? 200 : 202);
    return {
      donationId: donation.id,
      status: donation.status,
      ...(nextActionSecret
        ? { nextAction: { clientSecret: nextActionSecret } }
        : {}),
      ...(donation.errorCode ? { errorCode: donation.errorCode } : {}),
    };
  }

  @Post(':id/status')
  @Header('Cache-Control', 'no-store')
  async status(
    @Param('id') id: string,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DonationResponseDto> {
    return this.present(await this.service.status(id), response);
  }
}

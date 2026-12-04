import {
  Body,
  Controller,
  Header,
  Inject,
  Param,
  Post,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';
import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../../shared/donations';
import { DomainNotFoundException } from '../../errors/domain-exceptions';
import {
  type DonationResult,
  DonationService,
} from '../domain/donation-service';

@Controller('api/donations')
export class DonationsController {
  constructor(
    @Inject(DonationService) private readonly service: DonationService,
  ) {}

  @Post()
  @Header('Cache-Control', 'no-store')
  async submit(
    @Body() body: DonationSubmissionDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<DonationResponseDto | undefined> {
    const result = await this.service.submit(body);
    if (result === null) {
      response.status(204);
      return;
    }
    return this.present(result, response);
  }

  private present(
    { donation, nextActionSecret }: DonationResult,
    response: Response,
  ): DonationResponseDto {
    if (donation.status === 'retired_missing')
      throw new DomainNotFoundException('Donation does not exist.');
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

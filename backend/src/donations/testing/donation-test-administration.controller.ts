import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  UseFilters,
} from '@nestjs/common';
import type { DonationCleanupRequestDto } from '../../../../shared/testing/donations';
import { DonationExceptionFilter } from '../transport/donation-exception.filter';
import {
  type DonationCleanup,
  DonationCleanupService,
} from './donation-cleanup';

@Controller()
@UseFilters(DonationExceptionFilter)
export class DonationTestAdministrationController {
  constructor(
    @Inject(DonationCleanupService) private readonly donations: DonationCleanup,
  ) {}

  @Get('readyz')
  ready(): void {}

  @Post('cleanup')
  @HttpCode(204)
  async cleanup(@Body() body: DonationCleanupRequestDto): Promise<void> {
    await this.donations.cleanup(body);
  }
}

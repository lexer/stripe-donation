import { Controller, Get } from '@nestjs/common';
import type { ContributorDto } from '../../../shared/contributors';
import { ContributorStore } from './contributor';

@Controller('api/contributors')
export class ContributorsController {
  constructor(private readonly store: ContributorStore) {}

  @Get()
  async list(): Promise<ContributorDto[]> {
    return (await this.store.list()).map(({ id, displayName }) => ({
      id,
      displayName,
    }));
  }
}

import {
  Controller,
  Get,
  Header,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PostgresReadiness } from './postgres-readiness';

@Controller('readyz')
export class ReadinessController {
  constructor(private readonly database: PostgresReadiness) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async ready(): Promise<void> {
    try {
      await this.database.check();
    } catch {
      throw new ServiceUnavailableException('Database unavailable');
    }
  }
}

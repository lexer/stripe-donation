import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { createBackendModule } from './backend.module';

export function createBackend(databaseUrl: string) {
  return NestFactory.create(createBackendModule(databaseUrl));
}

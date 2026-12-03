import { expect, test } from 'vitest';
import { formatGreeting } from '../../src/greeting';

test('addresses the greeting to the supplied name', () => {
  expect(formatGreeting('Ada')).toBe('Hello, Ada!');
});

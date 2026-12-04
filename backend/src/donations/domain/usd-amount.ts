import { DomainValidationException } from '../../errors/domain-exceptions';
export class UsdAmount {
  static readonly minimum = 50;
  static readonly maximum = 10_000;

  constructor(readonly cents: number) {
    if (
      !Number.isSafeInteger(cents) ||
      cents < UsdAmount.minimum ||
      cents > UsdAmount.maximum
    ) {
      throw new DomainValidationException(
        'Enter a USD amount between $0.50 and $100.00.',
      );
    }
  }

  static parse(value: string): UsdAmount {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
      throw new DomainValidationException(
        'Enter dollars with at most two decimal places.',
      );
    }
    const [dollars, fraction = ''] = value.split('.');
    return new UsdAmount(
      Number(dollars) * 100 + Number(fraction.padEnd(2, '0')),
    );
  }
}

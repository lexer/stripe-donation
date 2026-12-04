export class DomainValidationException extends Error {
  readonly messages: string[];

  constructor(message: string) {
    super(message);
    this.messages = [message];
  }
}

export class DomainConflictException extends Error {}
export class DomainGoneException extends Error {}
export class DomainNotFoundException extends Error {}

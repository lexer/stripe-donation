export class DomainValidationException extends Error {
  readonly messages: string[];

  constructor(message: string) {
    super(message);
    this.messages = [message];
  }
}

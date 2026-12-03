export class Contributor {
  constructor(
    readonly id: string,
    readonly displayName: string,
  ) {}
}

export abstract class ContributorStore {
  abstract list(): Promise<Contributor[]>;
}

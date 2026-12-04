import type { ApiErrorDto } from '../../../../shared/api-error';
import type {
  DonationResponseDto,
  DonationSubmissionDto,
} from '../../../../shared/donations';
import type { DonationApi } from '../application/ports';

export class HttpDonationApi implements DonationApi {
  constructor(
    private readonly fetcher: typeof fetch = fetch.bind(globalThis),
  ) {}
  async submit(
    submission: DonationSubmissionDto,
  ): Promise<DonationResponseDto | null> {
    const result = await this.request(
      '/api/donations',
      submission,
      submission.donationId,
    );
    if (result === 'missing') throw new Error('Submission unavailable');
    return result;
  }

  async status(id: string): Promise<DonationResponseDto | 'missing'> {
    const result = await this.request(
      `/api/donations/${encodeURIComponent(id)}/status`,
      undefined,
      id,
    );
    if (result === null) throw new Error('Donation state unavailable');
    return result;
  }

  private async request(
    path: string,
    body: DonationSubmissionDto | undefined,
    id: string,
  ): Promise<DonationResponseDto | 'missing' | null> {
    const response = await this.fetcher(path, {
      method: 'POST',
      cache: 'no-store',
      signal: AbortSignal.timeout(25_000),
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (response.status === 204 && body) return null;
    if (response.status === 404) {
      const error: ApiErrorDto = await response.json();
      if (
        error.statusCode === 404 &&
        error.error === 'Not Found' &&
        error.message === 'Donation does not exist.'
      )
        return 'missing';
    }
    if (!response.ok) throw new Error('Donation state unavailable');
    const result: DonationResponseDto = await response.json();
    if (
      result.donationId !== id ||
      ![
        'pending',
        'processing',
        'requires_action',
        'succeeded',
        'declined',
      ].includes(result.status) ||
      (result.nextAction !== undefined &&
        (result.status !== 'requires_action' ||
          typeof result.nextAction.clientSecret !== 'string'))
    )
      throw new Error('Invalid donation state');
    return result;
  }
}

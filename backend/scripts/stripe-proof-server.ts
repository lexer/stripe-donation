import { randomUUID } from 'node:crypto';
import {
  createServer,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
import Stripe from 'stripe';
import { StripeSandboxConfig } from '../src/donations/stripe-sandbox-config';

interface ProofApplication {
  handle(request: IncomingMessage, response: ServerResponse): Promise<void>;
  close(): Promise<void>;
}

class StripeProofApplication implements ProofApplication {
  private readonly stripe: Stripe;
  private readonly payments = new Set<string>();
  private readonly submissions = new Map<string, Promise<string>>();
  private readonly runId = randomUUID();

  constructor(private readonly config: StripeSandboxConfig) {
    this.stripe = new Stripe(config.secretKey, {
      timeout: 15000,
      maxNetworkRetries: 1,
    });
  }

  async initialize() {
    try {
      await this.stripe.paymentIntents.list({ limit: 1 });
    } catch {
      throw new Error(
        'Stripe sandbox credentials could not be validated. Refresh .env.',
      );
    }
  }

  async handle(request: IncomingMessage, response: ServerResponse) {
    response.setHeader('Content-Type', 'application/json');
    response.setHeader('Cache-Control', 'no-store');
    if (request.method === 'GET' && request.url === '/readyz') {
      response.end(JSON.stringify({ ready: true }));
      return;
    }
    if (request.method === 'GET' && request.url === '/api/proof/config') {
      response.end(
        JSON.stringify({ publishableKey: this.config.publishableKey }),
      );
      return;
    }
    if (request.method !== 'POST' || request.url !== '/api/proof/donate') {
      response.writeHead(404).end(JSON.stringify({ error: 'Not found' }));
      return;
    }
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of request) {
      const bytes = Buffer.from(chunk);
      size += bytes.length;
      if (size > 16384) {
        response
          .writeHead(413)
          .end(JSON.stringify({ error: 'Request too large' }));
        return;
      }
      chunks.push(bytes);
    }
    const body = JSON.parse(Buffer.concat(chunks).toString()) as {
      donationId?: string;
      confirmationTokenId?: string;
    };
    if (
      !body.donationId ||
      !/^[a-f0-9-]{36}$/.test(body.donationId) ||
      !body.confirmationTokenId?.startsWith('ctoken_')
    ) {
      response
        .writeHead(422)
        .end(JSON.stringify({ error: 'Invalid payment request' }));
      return;
    }
    let submission = this.submissions.get(body.donationId);
    if (!submission) {
      submission = this.submit(body.donationId, body.confirmationTokenId);
      this.submissions.set(body.donationId, submission);
    }
    response.end(JSON.stringify({ status: await submission }));
  }

  private async submit(donationId: string, token: string) {
    const payment = await this.stripe.paymentIntents.create(
      {
        amount: 100,
        currency: 'usd',
        allowed_payment_method_types: ['card'],
        metadata: { donation_id: donationId, proof_run: this.runId },
      },
      { idempotencyKey: `proof:${donationId}:create` },
    );
    this.payments.add(payment.id);
    try {
      const result = await this.stripe.paymentIntents.confirm(
        payment.id,
        { confirmation_token: token, use_stripe_sdk: true },
        { idempotencyKey: `proof:${donationId}:confirm` },
      );
      return result.status;
    } catch (error) {
      if (error instanceof Stripe.errors.StripeCardError) return 'declined';
      throw new Error('Stripe payment could not be resolved');
    }
  }

  async close() {
    for (const id of this.payments) {
      const payment = await this.stripe.paymentIntents.retrieve(id);
      if (
        payment.status === 'requires_payment_method' ||
        payment.status === 'requires_confirmation'
      ) {
        await this.stripe.paymentIntents.cancel(id);
      }
    }
  }
}

async function main() {
  const application = new StripeProofApplication(
    StripeSandboxConfig.read(process.env),
  );
  await application.initialize();
  const server = createServer((request, response) => {
    void application.handle(request, response).catch(() => {
      if (!response.headersSent) response.writeHead(502);
      response.end(JSON.stringify({ error: 'Sandbox payment is unresolved' }));
    });
  });
  server.listen(4176, '127.0.0.1');
  const close = () => {
    server.close();
    void application.close().then(
      () => process.exit(0),
      () => process.exit(1),
    );
  };
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
}

void main().catch((error: unknown) => {
  process.stderr.write(
    error instanceof Error ? `${error.message}\n` : 'Sandbox unavailable\n',
  );
  process.exitCode = 1;
});

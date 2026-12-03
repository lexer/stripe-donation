import { loadStripe } from '@stripe/stripe-js';

const form = document.querySelector('#proof-form');
const button = document.querySelector('button');
const outcome = document.querySelector('#outcome');
if (
  !(form instanceof HTMLFormElement) ||
  !(button instanceof HTMLButtonElement) ||
  !outcome
) {
  throw new Error('Missing sandbox proof form');
}

async function start(
  form: HTMLFormElement,
  button: HTMLButtonElement,
  outcome: Element,
) {
  const config = await fetch('/api/proof/config').then((response) =>
    response.json(),
  );
  const stripe = await loadStripe(config.publishableKey);
  if (!stripe) throw new Error('Stripe.js could not be loaded');
  const elements = stripe.elements({
    mode: 'payment',
    amount: 100,
    currency: 'usd',
    paymentMethodCreation: 'manual',
    allowedPaymentMethodTypes: ['card'],
  });
  const payment = elements.create('payment', { layout: 'tabs' });
  payment.mount('#payment-element');
  payment.on('ready', () => {
    button.disabled = false;
    outcome.textContent = 'Ready';
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (button.disabled) return;
    button.disabled = true;
    outcome.textContent = 'Processing donation…';
    void (async () => {
      const validation = await elements.submit();
      if (validation.error) throw new Error(validation.error.message);
      const token = await stripe.createConfirmationToken({ elements });
      if (token.error) throw new Error(token.error.message);
      const response = await fetch('/api/proof/donate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          donationId: crypto.randomUUID(),
          confirmationTokenId: token.confirmationToken.id,
        }),
      });
      if (!response.ok) throw new Error('Sandbox payment is unresolved');
      const result = await response.json();
      outcome.textContent =
        result.status === 'succeeded'
          ? 'Donation succeeded'
          : `Donation ${result.status}`;
    })().catch((error: unknown) => {
      outcome.textContent =
        error instanceof Error ? error.message : 'Sandbox payment unavailable';
    });
  });
}

void start(form, button, outcome).catch(() => {
  outcome.textContent = 'Unable to load Stripe sandbox';
});

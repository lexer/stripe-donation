import { createSignal, onCleanup, onMount, Show } from 'solid-js';
import {
  ActionButton,
  MoneyField,
  Notice,
} from '../../design-system/components';
import '../../design-system/tokens.css';
import {
  BrowserScheduler,
  LocalDonationIdentity,
} from '../adapters/browser-state';
import { HttpDonationApi } from '../adapters/donation-api';
import { StripeCardFields } from '../adapters/stripe-card-fields';
import {
  type DonationForm,
  DonationFormModel,
  type DonationFormState,
} from '../domain/donation-form';
import './donation-page.css';

function createDonationForm(
  host: HTMLElement,
  changed: (state: DonationFormState) => void,
): DonationForm {
  return new DonationFormModel(
    new HttpDonationApi(),
    new StripeCardFields(host, import.meta.env.VITE_STRIPE_PUBLISHABLE_KEY),
    new LocalDonationIdentity(),
    new BrowserScheduler(),
    () => crypto.randomUUID(),
    changed,
  );
}

export function DonationPage() {
  let cardHost: HTMLDivElement | undefined;
  let model: DonationForm | undefined;
  const [state, setState] = createSignal<DonationFormState>({
    amount: '',
    busy: true,
    ready: false,
    message: 'Loading secure donation form…',
    messageKind: 'status',
  });
  onMount(() => {
    if (!cardHost) return;
    model = createDonationForm(cardHost, setState);
    void model.start();
  });
  onCleanup(() => model?.dispose());

  return (
    <main class="donation-layout">
      <section class="donation-intro" aria-labelledby="donation-title">
        <a class="brand" href="/" aria-label="Give home">
          <span class="brand-mark" aria-hidden="true">
            g.
          </span>
          give
        </a>
        <div class="intro-copy">
          <p class="eyebrow">A LITTLE GENEROSITY GOES A LONG WAY</p>
          <h1 id="donation-title">
            Make room
            <br />
            for <span>good.</span>
          </h1>
          <p class="intro-description">
            Small acts make a real difference. Give what feels right, and help
            something good grow.
          </p>
          <div class="intro-line" />
          <p class="intro-footnote">One gift. A meaningful impact.</p>
        </div>
        <p class="intro-footer">Simple giving, thoughtfully made.</p>
      </section>
      <section class="donation-panel" aria-labelledby="form-title">
        <div class="panel-heading">
          <span class="small-mark" aria-hidden="true">
            ↗
          </span>
          <span>YOUR GENEROSITY STARTS HERE</span>
        </div>
        <h2 id="form-title">Make a donation</h2>
        <p class="panel-description">
          Choose an amount. We'll take care of the rest.
        </p>
        <Show when={state().message}>
          <Notice kind={state().messageKind}>{state().message}</Notice>
        </Show>
        <Show when={!state().ready && state().messageKind === 'alert'}>
          <ActionButton type="button" onClick={() => window.location.reload()}>
            Reload form
          </ActionButton>
        </Show>
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void model?.submit();
          }}
          aria-busy={state().busy}
        >
          <MoneyField
            value={state().amount}
            disabled={state().busy}
            onInput={(amount) => model?.setAmount(amount)}
          />
          <fieldset class="field-group" disabled={state().busy}>
            <legend class="field-label">Card details</legend>
            <div
              id="payment-element"
              ref={cardHost}
              inert={state().busy}
              classList={{ 'card-fields-busy': state().busy }}
            />
          </fieldset>
          <ActionButton
            disabled={state().busy || !state().ready}
            busy={state().busy}
          >
            {state().busy ? 'Please wait…' : 'Donate'}
          </ActionButton>
          <p class="secure-note">
            <span aria-hidden="true">◇</span> Secure payment powered by{' '}
            <strong>stripe</strong>
          </p>
        </form>
        <div class="panel-footer">
          Card details go directly to Stripe.
          <br />
          No customer profile is created.
        </div>
      </section>
    </main>
  );
}

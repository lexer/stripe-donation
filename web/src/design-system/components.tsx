import type { JSX } from 'solid-js';

export function ActionButton(props: {
  type?: 'submit' | 'button';
  onClick?: () => void;
  disabled?: boolean;
  busy?: boolean;
  children: JSX.Element;
}) {
  return (
    <button
      class="action-button"
      type={props.type ?? 'submit'}
      onClick={props.onClick}
      disabled={props.disabled}
      aria-busy={props.busy}
    >
      {props.children}
      <span class="button-arrow" aria-hidden="true">
        →
      </span>
    </button>
  );
}

export function Notice(props: { kind: 'status' | 'alert'; children: string }) {
  return (
    <p
      class={`notice notice-${props.kind}`}
      role={props.kind}
      aria-live={props.kind === 'alert' ? 'assertive' : 'polite'}
    >
      {props.children}
    </p>
  );
}

export function MoneyField(props: {
  value: string;
  disabled: boolean;
  onInput: (value: string) => void;
}) {
  return (
    <div class="field-group">
      <label for="donation-amount">Donation amount</label>
      <div class="money-field">
        <span aria-hidden="true">$</span>
        <input
          id="donation-amount"
          name="amount"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          aria-describedby="amount-help"
          value={props.value}
          disabled={props.disabled}
          onInput={(event) => props.onInput(event.currentTarget.value)}
          placeholder="0.00"
        />
        <span class="currency">USD</span>
      </div>
      <p id="amount-help" class="field-help">
        USD only · $0.50–$100.00
      </p>
    </div>
  );
}

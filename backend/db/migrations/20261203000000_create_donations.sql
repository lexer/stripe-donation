-- migrate:up
CREATE TABLE donations (
    id uuid PRIMARY KEY,
    amount_cents bigint,
    confirmation_token_reference text,
    stripe_payment_id text UNIQUE,
    status text NOT NULL,
    safe_error_code text
);

-- migrate:down
DROP TABLE donations;

# Spec Delta

## Purpose

Accept one-time USD card donations on a single page, recover their state using the current donation ID in localStorage, and prevent duplicate charges for repeated submissions of that ID.

## ADDED Requirements

### Requirement: Single-page USD donation form
The root page SHALL collect a USD amount and card details with one Donate action. Amounts SHALL use integer cents and fixed inclusive limits of $0.50–$100.00. USD SHALL be fixed in Stripe adapters; domain models and donation records SHALL NOT carry a currency field. Card details SHALL be collected by Stripe-hosted fields and SHALL NOT pass through application servers.

#### Scenario: Submit a valid donation
- **WHEN** the donor enters a valid amount and card and activates Donate
- **THEN** the application submits the donation without a separate review page or application confirmation button
- **AND** required bank authentication remains available

#### Scenario: Invalid amount does not initiate payment
- **WHEN** an amount is empty, nonnumeric, nonpositive, has excessive precision, or is outside the supported range
- **THEN** validation prevents charging and shows an error
- **AND** the API independently rejects invalid amounts and non-USD currency

### Requirement: Submitted amounts are immutable
A submitted donation's amount SHALL remain fixed for all transport retries and recovery. Reusing its ID with different submission data SHALL fail without changing or repeating the payment.

#### Scenario: Replay changes the amount
- **WHEN** an existing donation ID is submitted with a different amount
- **THEN** the API returns a conflict and the payment remains unchanged

### Requirement: Only the current donation ID is persisted in browser storage
The browser SHALL generate a random UUID before submission and save it as the current donation ID in localStorage. The ID SHALL be reused for network retries and recovery. The application SHALL NOT persist amount, payment tokens, card details, or additional session or attempt identifiers in browser storage.

#### Scenario: Submit and refresh
- **WHEN** a donation is submitted and the page refreshes
- **THEN** recovery uses the same ID from localStorage instead of generating another ID

#### Scenario: Open another tab
- **WHEN** a new same-origin tab opens and localStorage contains a donation ID
- **THEN** the page resolves the latest state of that ID before enabling a fresh submission

### Requirement: Missing and terminal donations reset to an empty form
On an authoritative missing result, verified decline, or verified success, the application SHALL clear that current donation ID and all form fields and show a fresh empty form. A decline SHALL display a safe error. A new donation SHALL require another explicit submission with a new UUID; it can use a different amount or card.

#### Scenario: Stored ID is missing
- **WHEN** recovery authoritatively establishes that the stored ID has no submitted donation
- **THEN** the matching ID is cleared and an empty form is shown
- **AND** a delayed submission for that discarded ID cannot later charge

#### Scenario: Stored donation was declined
- **WHEN** Stripe's definitive decline is established on the current page or in a new tab
- **THEN** the matching ID, amount, and card fields are cleared and an empty form displays the decline error
- **AND** another submission uses a new donation ID

#### Scenario: Stored donation succeeded
- **WHEN** the backend verifies the current donation as successfully paid
- **THEN** the matching ID and all fields are cleared automatically without a Donate again step
- **AND** no payment starts until another explicit Donate action

### Requirement: Terminal payment outcomes remain visible after reset
After verified success or decline, the page SHALL display a distinct visible, accessible success confirmation or decline error alongside the fresh empty form. The message SHALL remain until the next explicit donation submission or page navigation. A new submission SHALL clear the preceding message. An uncertain outcome or network failure SHALL NOT display terminal success or decline.

#### Scenario: Successful donation has a visible confirmation
- **WHEN** the current donation is verified successful
- **THEN** the empty form is accompanied by a success status message announced to assistive technology
- **AND** clearing the fields or localStorage does not immediately remove that confirmation

#### Scenario: Declined donation has a visible failure message
- **WHEN** the current donation is definitively declined
- **THEN** the empty form is accompanied by a visible accessible decline error
- **AND** the donor can enter a new amount and card for a new donation

#### Scenario: Another donation begins
- **WHEN** the donor explicitly submits the fresh form
- **THEN** the preceding outcome message is cleared and the new donation enters loading
- **AND** a delayed result from the earlier donation cannot replace the new donation's state

### Requirement: Unknown payment status keeps the form loading
The application SHALL retain the stored ID, display loading, and disable donation submission while its state is submitting, processing, authenticating, or uncertain. Only authoritative missing, successful, or declined results SHALL reset recovery to a fresh form. Transport failures SHALL NOT be treated as missing or declined.

#### Scenario: New tab finds an unresolved payment
- **WHEN** the new tab resolves an ID whose payment status is still unknown
- **THEN** it shows loading and cannot submit another donation

#### Scenario: Payment response or status lookup is lost
- **WHEN** a submission or recovery request times out or returns an unavailable or unrecognized response
- **THEN** the application retains the ID and loading state and continues safe recovery
- **AND** it does not clear the ID or create a replacement payment

#### Scenario: Bank authentication is required
- **WHEN** Stripe requests cardholder authentication
- **THEN** the authentication interaction remains usable while application submission stays disabled

### Requirement: Status polling uses a bounded nonoverlapping schedule
The application SHALL immediately resolve a stored donation ID on page load or in a new tab. While its outcome remains unresolved, it SHALL schedule status requests after 1, 2, 4, then repeated 5 second delays, measured from completion of the preceding request. Each tab SHALL have at most one status request in flight for its current ID. Authoritative missing, decline, or success SHALL stop polling.

#### Scenario: Submission has no definitive outcome
- **WHEN** submission returns an unresolved outcome or fails without establishing a definitive payment result
- **THEN** the first status request is scheduled after 1 second
- **AND** subsequent unresolved or failed requests schedule the next request after 2 seconds, then 4 seconds, then 5 seconds repeatedly
- **AND** each delay begins after the preceding request completes or times out

#### Scenario: Recover on page load
- **WHEN** the page loads or a new tab opens with a stored donation ID
- **THEN** it requests that donation's latest state immediately
- **AND** if unresolved, it follows the 1, 2, 4, then repeated 5 second schedule

#### Scenario: A status request is slow
- **WHEN** the current status request is still in flight
- **THEN** that tab does not start another status request for the same ID
- **AND** the next delay is scheduled only when the current request completes or times out

#### Scenario: Payment resolves or current ID changes
- **WHEN** the backend returns authoritative missing, decline, or success, or the stored current donation ID changes or is cleared
- **THEN** the tab cancels scheduled polling for the old ID
- **AND** any in-flight result for the old ID cannot reset a newer form

#### Scenario: A donation remains unresolved for a long time
- **WHEN** polling continues without an authoritative outcome
- **THEN** the delay remains capped at 5 seconds after each completed request
- **AND** elapsed time or a request failure does not clear localStorage or enable a new donation

### Requirement: Normal tabs coordinate through shared localStorage
Same-origin tabs SHALL coordinate submission/reset decisions against the current localStorage ID. A tab finding an unresolved ID SHALL resume it rather than allocate another. Results for an older ID SHALL NOT clear a newer ID or its form. Backend browser sessions, cookies, browser associations, and form generations SHALL NOT be required.

#### Scenario: Tabs submit concurrently
- **WHEN** two ordinary tabs sharing localStorage activate Donate concurrently
- **THEN** their coordinated submission selects one current ID and the other tab resumes its state

#### Scenario: Older result arrives after another donation begins
- **WHEN** an asynchronous result for a previous ID arrives after localStorage contains a newer donation ID
- **THEN** it does not clear the newer ID, reset its fields, or initiate a payment

### Requirement: Donation creation attempts atomic insertion first
After input validation, submission SHALL atomically attempt to insert the donation before any existence lookup or Stripe call. The database SHALL enforce donation ID uniqueness. The backend SHALL commit the new pending record before contacting Stripe. An ID conflict SHALL load the existing record without overwriting it or starting an independent payment.

#### Scenario: First submission creates a donation
- **WHEN** a valid submission uses a previously unused donation ID
- **THEN** the backend inserts and commits its immutable pending record before invoking Stripe
- **AND** the record contains the payment data needed to recover after a crash

#### Scenario: Concurrent submissions use the same ID
- **WHEN** multiple requests attempt insertion with the same donation ID
- **THEN** the database permits exactly one submitted record
- **AND** competing requests read the existing record after the insert conflict and return its current outcome without independently initiating payment

#### Scenario: Duplicate submission changes data
- **WHEN** insertion conflicts and the stored donation's immutable parameters differ from the request
- **THEN** the backend returns a conflict without changing the stored record or calling Stripe

#### Scenario: Insertion cannot be committed
- **WHEN** the backend cannot establish that its pending donation record was committed
- **THEN** that request does not call Stripe
- **AND** the browser retains the ID for authoritative status recovery

### Requirement: Status recovery resumes committed pending payments
A committed pending donation SHALL retain its immutable amount, Stripe token reference, payment reference, and status. Status requests SHALL resume unfinished work with the original Stripe keys and existing payment reference, without processing claims or leases. Conditional writes SHALL preserve terminal outcomes and the bound payment ID. Recovery SHALL NOT replace a bound payment or reconfirm a terminal donation.

#### Scenario: Concurrent recovery
- **WHEN** concurrent status requests reach Stripe with the same operation key
- **THEN** Stripe deduplicates the operation
- **AND** an in-progress provider conflict remains unresolved for a later poll

#### Scenario: Crash before payment creation
- **WHEN** the backend restarts after committing a donation but before initiating its Stripe payment
- **THEN** a status request can initiate the stored pending payment using that donation's original data and idempotency key
- **AND** a competing status request does not independently initiate another payment

#### Scenario: Crash after storing the Stripe payment reference
- **WHEN** a pending donation already has a Stripe payment ID but its confirmation outcome was not stored
- **THEN** status recovery retrieves that payment and resumes only the unfinished operation when needed
- **AND** it does not create another PaymentIntent

#### Scenario: Crash after Stripe accepted payment
- **WHEN** Stripe completed the payment before the backend could persist its outcome
- **THEN** status recovery reconciles the existing Stripe outcome and returns it without charging again

### Requirement: Idempotency is enforced per donation ID
The backend SHALL retain immutable donation records, use stable operation-specific Stripe idempotency keys, and bind a submitted donation to one payment. Repeated requests SHALL NOT produce another successful charge. Declined or successful IDs SHALL NOT be reconfirmed. Unrelated UUIDs represent separate donations without a backend browser association.

#### Scenario: Concurrent or completed replay
- **WHEN** the same donation submission is repeated concurrently or after its terminal outcome or a server restart
- **THEN** it returns 204 with an empty body without another charge
- **AND** the client keeps its current donation ID and polls status for the outcome

#### Scenario: Late request after decline reset
- **WHEN** a network retry for a declined ID arrives after a fresh form is displayed
- **THEN** the backend acknowledges the duplicate with empty 204 and does not reconfirm that payment
- **AND** status polling returns the retained decline

#### Scenario: Unknown creation outlives provider key retention
- **WHEN** Stripe has pruned a creation key before an unknown creation is retried
- **THEN** the backend still binds a payment ID atomically before confirmation
- **AND** only the bound payment can be confirmed; an extra unconfirmed payment cannot charge
- **AND** recovery needs no timestamp or age-based guard

### Requirement: A definitive missing response cannot be reversed by a delayed submission
Status resolution and submission SHALL serialize by donation ID. A definitive missing response SHALL retire that ID so a later submission cannot charge. A reserved unresolved donation SHALL NOT be reported missing merely because it has no Stripe payment reference yet.

#### Scenario: Missing lookup wins the race
- **WHEN** status resolution completes before a delayed submission has reserved the same ID
- **THEN** it returns definitive missing and permanently prevents that ID from initiating payment

#### Scenario: Submission wins the race
- **WHEN** submission reserves the ID before status resolution
- **THEN** status returns its existing or unresolved state instead of missing

### Requirement: Payment outcomes are resolved without webhooks
The application SHALL resolve payments through Stripe API responses and status requests without a webhook endpoint, signing secret, webhook registration, or CLI event listener. Status requests SHALL retrieve existing Stripe outcomes or resume committed pending work with the original provider keys. If the browser stops polling, local pending state SHALL be recovered when status requests resume rather than assumed successful or declined.

#### Scenario: Initial Stripe response is definitive
- **WHEN** Stripe returns success or decline during submission with no webhook infrastructure enabled
- **THEN** the backend persists and returns that result and the page resets according to the outcome
- **AND** it does not wait for an incoming event

#### Scenario: Donor returns after polling stopped
- **WHEN** a browser reopens an unresolved donation after Stripe completed its payment while polling was stopped
- **THEN** status recovery retrieves the existing Stripe payment and persists its outcome without webhook delivery
- **AND** it does not charge the donation again

### Requirement: Trusted Stripe API outcomes update only their matching donation
The Stripe adapter SHALL read STRIPE_LIVE_MODE from its environment, default false, validate matching keys, and reject responses from a different mode before producing a domain snapshot. Domain models SHALL validate matching payment ID, amount, and metadata without carrying a provider environment flag. Repeated or delayed results SHALL be safe, success SHALL NOT regress, and a result for another payment SHALL NOT create a donation or change the wrong donation's outcome.

#### Scenario: Repeated or delayed result
- **WHEN** a Stripe API result is reconciled repeatedly or an older result arrives after verified success
- **THEN** the backend preserves the authoritative state and applies the outcome idempotently

#### Scenario: Mismatched provider response
- **WHEN** a Stripe API response contains mismatched payment parameters
- **THEN** it is rejected without changing the donation to an unverified outcome

### Requirement: Persist transaction bookkeeping without customer or browser profiles
The backend SHALL retain only donation IDs, necessary payment references, immutable amounts, safe states/error codes, and retired IDs. It SHALL NOT store browser sessions or associations, customer profiles, names, emails, addresses, card details, or full provider payloads. Status responses SHALL expose only the minimal recovery data and necessary next actions.

#### Scenario: Process a payment or status lookup
- **WHEN** a donation or retired ID is stored
- **THEN** it contains transaction bookkeeping without customer or browser identity
- **AND** no Stripe Customer or future-use card configuration is created

### Requirement: Request validation belongs to domain objects
The transport SHALL accept shared typed request DTOs and delegate request validation to domain objects. Invalid data SHALL raise DomainValidationException and return 422. Controllers SHALL only map transport data. No origin-validation policy or injected clock SHALL be required.

#### Scenario: Invalid request data
- **WHEN** a submission contains invalid amount, identity, token, shape, or unsupported fields
- **THEN** domain validation rejects it before persistence or Stripe calls
- **AND** the API returns the standardized validation response

#### Scenario: Authentication submission response is lost
- **WHEN** an identical submission replays a donation requiring bank authentication
- **THEN** the replay receives empty 204 and the browser requests status for that same donation ID
- **AND** status retrieval returns the existing action secret without creating or confirming another payment

### Requirement: Unsuccessful responses share the standard API error DTO
Every unsuccessful HTTP response SHALL use the shared ApiErrorDto with statusCode, error, and message fields. Message SHALL be a string or an array of validation messages. Separate donation and validation error DTOs SHALL NOT be used.

#### Scenario: Invalid submission
- **WHEN** domain validation rejects a submission
- **THEN** the response contains statusCode 422, error Unprocessable Entity, and an array of validation messages

#### Scenario: Conflicting submission
- **WHEN** an existing donation ID is submitted with changed parameters
- **THEN** the response uses the same error DTO with statusCode 409 and error Conflict

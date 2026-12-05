# Northstar Market checkout

Northstar Market is a fictional online shop. This document describes the first release of its
checkout flow.

## Requirements

- A signed-in shopper can place an order using a saved payment card.
- A shopper can enter a new card when no saved card is available.
- The system shows an order number on the confirmation page after a successful payment.
- If a payment is declined, the order is not created and the shopper can try another card.
- The confirmation page loads within 2 seconds for 95% of successful checkouts under the
  expected launch load of 100 checkouts per minute.

## Open question

The product team has not specified whether an order number is reserved before payment or only
after payment succeeds.

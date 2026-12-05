# Marketplace screenshot set: expected observations

Order: `cart.png`, then `payment-error.png`.

## Visible evidence

- Cart page shows two products, quantities, line prices, subtotal, shipping, total, and a
  “Continue to payment” action.
- Payment page shows a declined-payment message, saved card ending `4242`, a “Try another
  card” action, and explicit text that the order has not been placed.
- The screenshot alone does not prove that the action works or that the order was not created.

## Expected flow

1. On the cart screen, activate “Continue to payment”.
2. On the payment screen, submit payment and observe the declined-payment state.
3. The visible “Try another card” action suggests a next step, but its outcome is not shown
   and must be labeled as an assumption.

No behavior beyond the visible text and controls should be asserted.

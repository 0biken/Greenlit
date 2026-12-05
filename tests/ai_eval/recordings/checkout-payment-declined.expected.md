# Checkout recording: expected bug-report draft

Source: `checkout-payment-declined.webm` (synthetic recording; fictional UI and data).

- **Title:** Payment decline is shown after submitting checkout.
- **Steps:** Open checkout; submit the displayed card; observe the payment response.
- **Expected:** A successful payment proceeds to an order confirmation, or a declined payment
  clearly leaves the order unplaced and allows another card.
- **Actual evidence:** The recording displays “Payment declined” and then offers “Try another
  card”.
- **Severity:** Leave empty. The fixture does not establish a crash, data loss, payment capture,
  security failure, or reporter-stated severity.
- **Cause:** Do not infer one from the recording.
- **Evidence pointer:** The declined state appears in the latter part of the recording.

This is a review key, not proof that the application under test has a defect.

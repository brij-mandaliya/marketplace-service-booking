# API collection

Import [`marketplace.postman_collection.json`](marketplace.postman_collection.json)
into Postman or Bruno (Postman v2.1 import).

1. Start the stack (`docker compose up --build`) or a local API.
2. Run the three login requests in **01 Auth**. Their scripts store
   `access_token`, `vendor_token`, and `admin_token` as collection variables.
3. Run **List services** to populate `service_id` and `vendor_id`, then
   **Bookable slots** to save the first free `slot_start`.
4. Run **Create booking** to populate `booking_id`, then **Mock pay** and
   **Complete booking** (as the vendor). **Cancel booking** is last and is
   optional — use it on a fresh booking if you want to exercise refunds. The
   vendor/admin read requests can run at any point after login.

The collection assumes `PAYMENT_PROVIDER=mock` for the `mock-pay` and
`mock-onboard` requests. In Stripe mode, use the checkout URL returned by
`POST /bookings` and complete payment in Stripe Checkout instead.

Override `base_url` if the API is not on `http://localhost:8000`.

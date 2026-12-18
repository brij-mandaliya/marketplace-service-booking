import { expect, test, type Page } from "@playwright/test";

// Seeded by scripts/seed.py.
const CUSTOMER = { email: "customer1@marketplace.dev", password: "Customer123!" };
const VENDOR = { email: "vendor1@marketplace.dev", password: "Vendor123!" };
const ADMIN = { email: "admin@marketplace.dev", password: "Admin123!" };

async function fillLogin(page: Page, email: string, password: string) {
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Log in" }).click();
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/login");
  await fillLogin(page, email, password);
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
}

test("customer can browse, book, pay and cancel with a refund", async ({
  page,
}) => {
  await page.goto("/");
  await expect(
    page.getByRole("heading", { level: 1, name: /See who’s free/i }),
  ).toBeVisible();

  await login(page, CUSTOMER.email, CUSTOMER.password);
  await expect(page).toHaveURL(/\/bookings$/);

  await page.goto("/services");
  await page.locator('a[href^="/services/"]').first().click();
  await page.waitForURL(/\/services\//);
  await expect(page.getByRole("heading", { name: "Choose a slot" })).toBeVisible();

  await page
    .getByRole("button", { name: /\d{1,2}:\d{2}\s?(am|pm)/i })
    .first()
    .click();
  await page.getByRole("button", { name: "Book this slot" }).click();

  await page.waitForURL(/\/mock-checkout\//);
  await expect(page.getByRole("heading", { name: "Mock checkout" })).toBeVisible();
  await page.getByRole("button", { name: /^Pay / }).click();

  await page.waitForURL(/\/bookings\/[0-9a-f-]+$/);
  await expect(page.getByText("Confirmed", { exact: true }).first()).toBeVisible();

  // Accessible confirm dialog replaces window.confirm.
  await page.getByRole("button", { name: "Cancel booking" }).click();
  const dialog = page.getByRole("dialog", { name: "Cancel this booking?" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Reason (optional)").fill("Plans changed (e2e)");
  await dialog.getByRole("button", { name: "Yes, cancel booking" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Refunded", { exact: true }).first()).toBeVisible();
});

test("landing page leads into the catalog and vendor sign-up", async ({
  page,
}) => {
  await page.goto("/");
  await page
    .getByRole("main")
    .getByRole("link", { name: "Browse services" })
    .first()
    .click();
  await page.waitForURL(/\/services$/);
  await expect(page.getByRole("heading", { level: 1, name: "Browse services" })).toBeVisible();

  // Category tiles deep-link into a filtered, shareable catalog.
  await page.goto("/");
  await page.getByRole("link", { name: "Tutoring" }).first().click();
  await page.waitForURL(/\/services\?category=Tutoring$/);
  await expect(page.getByRole("heading", { level: 2, name: "Tutoring" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: "Offer your services" }).first().click();
  await page.waitForURL(/\/register\?role=vendor$/);
  await expect(page.getByRole("radio", { name: /Offer services/ })).toBeChecked();

  await page.goto("/");
  await page.getByText("What happens if I cancel?").click();
  await expect(page.getByText(/within 24 hours you get half back/i)).toBeVisible();
});

test("vendor studio exposes onboarding, services and bookings", async ({
  page,
}) => {
  await login(page, VENDOR.email, VENDOR.password);
  await expect(page).toHaveURL(/\/vendor$/);
  await expect(
    page.getByRole("heading", { name: "Aarti Home Services", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Your services" })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Weekly availability" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Incoming bookings" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transfers" })).toBeVisible();
  // Timezone is a select of IANA zones, not free text.
  await expect(page.getByLabel("Timezone")).toHaveJSProperty("tagName", "SELECT");
});

test("admin console loads vendors, payments, refunds and webhooks", async ({
  page,
}) => {
  await login(page, ADMIN.email, ADMIN.password);
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Admin console" })).toBeVisible();
  await expect(page.getByText("Aarti Home Services", { exact: true })).toBeVisible();
  await expect(page.locator("#global-commission")).not.toHaveValue("");

  await page.getByRole("tab", { name: "Payments" }).click();
  await expect(page.getByRole("tab", { name: "Payments" })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  await expect(page.getByRole("heading", { name: "Payments" })).toBeVisible();

  await page.getByRole("tab", { name: "Refunds" }).click();
  await expect(page.getByRole("heading", { name: "Refunds" })).toBeVisible();

  // Arrow-key navigation moves between tabs.
  await page.getByRole("tab", { name: "Refunds" }).press("ArrowRight");
  await expect(page.getByRole("tab", { name: "Webhooks" })).toBeFocused();
  await expect(page.getByRole("heading", { name: "Webhook events" })).toBeVisible();
});

test("bad credentials show an error and stay on the login page", async ({
  page,
}) => {
  await page.goto("/login");
  await fillLogin(page, CUSTOMER.email, "definitely-wrong-password");
  await expect(
    page.getByRole("alert").filter({ hasText: "Could not log in" }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login/);
});

test("unauthenticated visitors are redirected to login with a next param", async ({
  page,
}) => {
  await page.goto("/bookings");
  await expect(page).toHaveURL(/\/login\?next=%2Fbookings$/);

  await fillLogin(page, CUSTOMER.email, CUSTOMER.password);
  await page.waitForURL(/\/bookings$/);
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
});

test("customer visiting /admin is denied", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.goto("/admin");
  await expect(page.getByText("Not available for your account")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Admin console" }),
  ).toHaveCount(0);
});

test("open redirect: next=//evil.com stays on-site after login", async ({
  page,
  baseURL,
}) => {
  await page.goto("/login?next=//evil.com");
  await fillLogin(page, CUSTOMER.email, CUSTOMER.password);
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  const current = new URL(page.url());
  expect(current.origin).toBe(new URL(baseURL!).origin);
  expect(current.pathname).toBe("/bookings");

  await page.goto("/login?next=/%5Cevil.com");
  // Already signed in; logging in again must still stay on-site.
  await fillLogin(page, CUSTOMER.email, CUSTOMER.password);
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  expect(new URL(page.url()).origin).toBe(new URL(baseURL!).origin);
});

test("session survives a reload via the refresh cookie", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.reload();
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();

  // Tokens must never be persisted in Web Storage.
  const stored = await page.evaluate(() =>
    JSON.stringify({ ...window.localStorage, ...window.sessionStorage }),
  );
  expect(stored).not.toMatch(/token/i);
});

test("logout clears the session", async ({ page }) => {
  await login(page, CUSTOMER.email, CUSTOMER.password);
  await page.getByRole("button", { name: "Sign out" }).click();
  await page.waitForURL((url) => url.pathname === "/");
  await expect(
    page.getByRole("banner").getByRole("link", { name: "Log in" }),
  ).toBeVisible();

  await page.goto("/bookings");
  await expect(page).toHaveURL(/\/login\?next=%2Fbookings$/);
});

test("a new customer can register and lands on their bookings", async ({
  page,
}) => {
  const email = `e2e-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
  await page.goto("/register");
  await page.getByLabel("Full name").fill("E2E Customer");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("Sup3rSecret!");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.waitForURL(/\/bookings$/);
  await expect(page.getByRole("heading", { name: "My bookings" })).toBeVisible();
  await expect(page.getByText("E2E Customer")).toBeVisible();
});

test("health endpoint and security headers are served by Next.js", async ({
  request,
}) => {
  const health = await request.get("/api/health");
  expect(health.ok()).toBeTruthy();
  expect(await health.json()).toEqual({ status: "ok" });

  const home = await request.get("/");
  const headers = home.headers();
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["referrer-policy"]).toBe("strict-origin-when-cross-origin");
});

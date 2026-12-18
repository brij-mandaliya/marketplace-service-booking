import { Icon } from "@/components/icons";
import { ButtonLink, Card } from "@/components/ui";

export default function OnboardingRefreshPage() {
  return (
    <Card className="mx-auto max-w-xl sm:p-10">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-saffron-100 text-saffron-700">
        <Icon name="clock" className="h-7 w-7" />
      </span>
      <h1 className="mt-6 text-heading font-bold text-ink-950">
        Onboarding link expired
      </h1>
      <p className="mt-3 text-ink-700">
        For security, Stripe onboarding links are short-lived. Your account is
        saved; you just need a fresh link from your vendor studio to finish.
      </p>
      <div className="mt-8">
        <ButtonLink href="/vendor">Back to vendor studio</ButtonLink>
      </div>
    </Card>
  );
}

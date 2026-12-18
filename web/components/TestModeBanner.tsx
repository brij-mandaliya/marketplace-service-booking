import { TEST_MODE } from "@/lib/config";

export function TestModeBanner() {
  if (!TEST_MODE) return null;

  return (
    <div className="bg-saffron-300 text-saffron-900">
      <p className="shell py-1.5 text-xs font-medium">
        <strong className="font-bold">Test mode.</strong> Payments are simulated
        and no real money moves.
      </p>
    </div>
  );
}

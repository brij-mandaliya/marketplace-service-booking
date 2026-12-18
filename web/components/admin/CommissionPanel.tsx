"use client";

import { useEffect, useState } from "react";

import type { AdminFeedback } from "@/components/admin/types";
import { Button, Card, FieldError, Input, Label, fieldA11y } from "@/components/ui";
import { bpsToPercent } from "@/lib/format";
import {
  useCommission,
  useUpdateGlobalCommission,
} from "@/lib/queries/admin";

export function CommissionPanel({ onSuccess, onError }: AdminFeedback) {
  const commissionQuery = useCommission();
  const update = useUpdateGlobalCommission();
  const [draft, setDraft] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);

  useEffect(() => {
    if (commissionQuery.data) {
      setDraft(String(commissionQuery.data.commission_bps));
    }
  }, [commissionQuery.data]);

  const current = commissionQuery.data?.commission_bps;
  const draftValue = Number(draft);
  const preview =
    draft !== "" &&
    Number.isInteger(draftValue) &&
    draftValue >= 0 &&
    draftValue <= 10000 &&
    draftValue !== current
      ? bpsToPercent(draftValue)
      : null;

  return (
    <Card className="border-brand-200 bg-brand-50">
      <div className="flex flex-wrap items-center justify-between gap-x-10 gap-y-5">
        <div className="flex items-center gap-5">
          <p className="text-heading font-bold tabular-nums text-brand-800">
            {current === undefined ? "–" : bpsToPercent(current)}
          </p>
          <div>
            <h2 className="font-bold text-ink-950">
              Default platform commission
            </h2>
            <p className="text-sm text-ink-600">
              Applied to vendors without a custom rate.
            </p>
          </div>
        </div>
        <form
          className="flex items-end gap-2"
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            const value = Number(draft);
            if (draft === "" || !Number.isInteger(value) || value < 0 || value > 10000) {
              setFieldError("Commission must be an integer between 0 and 10000 bps.");
              return;
            }
            setFieldError(null);
            update.mutate(value, {
              onSuccess: () => onSuccess("Default commission updated."),
              onError,
            });
          }}
        >
          <div>
            <Label htmlFor="global-commission">
              Basis points
              {preview ? (
                <span className="font-normal text-ink-600"> = {preview}</span>
              ) : null}
            </Label>
            <Input
              {...fieldA11y("global-commission", fieldError)}
              type="number"
              min={0}
              max={10000}
              step={25}
              value={draft}
              disabled={commissionQuery.isLoading}
              onChange={(event) => setDraft(event.target.value)}
              className="w-40 tabular-nums"
            />
          </div>
          <Button type="submit" loading={update.isPending}>
            Save
          </Button>
        </form>
      </div>
      <div className="sm:text-right">
        <FieldError id="global-commission" message={fieldError} />
      </div>
    </Card>
  );
}

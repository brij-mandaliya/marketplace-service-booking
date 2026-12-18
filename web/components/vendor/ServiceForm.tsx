"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { useForm } from "react-hook-form";

import {
  Alert,
  Button,
  FieldError,
  Input,
  Label,
  Select,
  Textarea,
  fieldA11y,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { SERVICE_CATEGORIES } from "@/lib/categories";
import { useCreateService } from "@/lib/queries/services";
import {
  SERVICE_LIMITS,
  serviceFormSchema,
  toServiceInput,
  type ServiceFormValues,
} from "@/lib/schemas";

const CURRENCIES = ["INR", "USD", "EUR", "GBP"];

const DEFAULTS: ServiceFormValues = {
  title: "",
  category: "Home Cleaning",
  duration: "60",
  price: "",
  description: "",
  currency: "INR",
};

export function ServiceForm({
  canPublish,
  onCreated,
}: {
  canPublish: boolean;
  onCreated: () => void;
}) {
  const createService = useCreateService();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<ServiceFormValues>({
    resolver: zodResolver(serviceFormSchema),
    defaultValues: DEFAULTS,
  });

  const onSubmit = handleSubmit((values) => {
    setServerError(null);
    createService.mutate(toServiceInput(values), {
      onSuccess: () => {
        reset(DEFAULTS);
        onCreated();
      },
      onError: (error) =>
        setServerError(errorMessage(error, "Could not create service")),
    });
  });

  return (
    <div className="mb-6 animate-fade-in rounded-xl bg-ink-50 p-5">
      <h3 className="font-bold text-ink-950">Add a new service</h3>
      {!canPublish ? (
        <p className="mt-1 text-sm text-saffron-700">
          Publishing unlocks after admin approval and payout setup.
        </p>
      ) : null}
      {serverError ? (
        <div className="mt-3">
          <Alert tone="error">{serverError}</Alert>
        </div>
      ) : null}
      <form
        className="mt-4 grid gap-4 sm:grid-cols-2"
        onSubmit={onSubmit}
        noValidate
      >
        <div className="sm:col-span-2">
          <Label htmlFor="service-title">Title</Label>
          <Input
            {...fieldA11y("service-title", errors.title?.message)}
            placeholder="Deep home cleaning"
            maxLength={SERVICE_LIMITS.titleMax}
            {...register("title")}
          />
          <FieldError id="service-title" message={errors.title?.message} />
        </div>
        <div>
          <Label htmlFor="service-category">Category</Label>
          <Select
            {...fieldA11y("service-category", errors.category?.message)}
            {...register("category")}
          >
            {SERVICE_CATEGORIES.map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
          </Select>
          <FieldError
            id="service-category"
            message={errors.category?.message}
          />
        </div>
        <div>
          <Label htmlFor="service-duration">Duration (minutes)</Label>
          <Input
            {...fieldA11y("service-duration", errors.duration?.message)}
            type="number"
            inputMode="numeric"
            min={SERVICE_LIMITS.durationMin}
            max={SERVICE_LIMITS.durationMax}
            step={1}
            {...register("duration")}
          />
          <FieldError
            id="service-duration"
            message={errors.duration?.message}
          />
        </div>
        <div>
          <Label htmlFor="service-price">Price</Label>
          <div className="flex gap-2">
            <Select
              aria-label="Currency"
              className="w-28 shrink-0"
              aria-invalid={errors.currency ? true : undefined}
              {...register("currency")}
            >
              {CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </Select>
            <Input
              {...fieldA11y("service-price", errors.price?.message)}
              type="number"
              inputMode="decimal"
              min={1}
              step="0.01"
              placeholder="1500"
              {...register("price")}
            />
          </div>
          <FieldError id="service-price" message={errors.price?.message} />
        </div>
        <div className="sm:col-span-2">
          <Label htmlFor="service-description">Description</Label>
          <Textarea
            {...fieldA11y("service-description", errors.description?.message)}
            maxLength={SERVICE_LIMITS.descriptionMax}
            placeholder="What's included, what customers should prepare…"
            {...register("description")}
          />
          <FieldError
            id="service-description"
            message={errors.description?.message}
          />
        </div>
        <div className="sm:col-span-2">
          <Button
            type="submit"
            loading={createService.isPending}
            disabled={!canPublish}
          >
            Publish service
          </Button>
        </div>
      </form>
    </div>
  );
}

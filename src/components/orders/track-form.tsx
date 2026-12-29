"use client";

import { ExternalLink } from "lucide-react";
import { trackOrderAction } from "@/app/actions/orders";
import { dayLabel } from "@/lib/commerce/delivery-slots";
import { useForm } from "@/lib/use-form";
import { formatDate, formatDateTime } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { Field, FormMessage, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { OrderProgress } from "./progress";

export function TrackForm({ orderNumber }: { orderNumber: string }) {
  const { answer, typed, action, pending } = useForm(trackOrderAction);
  const errors = answer?.errors ?? {};
  const order = answer?.ok ? answer.order : null;
  return (
    <>
      <form action={action} className="grid items-start gap-5 sm:grid-cols-2">
        <Field label="Order number" name="order_number" error={errors.order_number} hint="It's in your email and on the bill">
          {(c) => <Input {...c} autoComplete="off" autoCapitalize="characters" maxLength={20} className="uppercase" placeholder="ORD-1001" defaultValue={typed.order_number ?? orderNumber} />}
        </Field>
        <Field label="Email or mobile number" name="contact" error={errors.contact} hint="The one you ordered with">
          {(c) => <Input {...c} autoComplete="email" maxLength={254} defaultValue={typed.contact} />}
        </Field>
        <div className="sm:col-span-2">
          <SubmitButton pending={pending} size="lg">
            Find my order
          </SubmitButton>
        </div>
      </form>
      <div className="mt-6">
        <FormMessage answer={answer} />
      </div>
      {order ? (
        <section aria-live="polite" className="mt-10 border-t border-line pt-8">
          <h2 className="display-md text-3xl">
            {order.orderNumber}: {order.status.label.toLowerCase()}
          </h2>
          <p className="mt-1 text-muted">Placed {formatDate(order.placedAt)}</p>
          {order.moving ? <OrderProgress fulfillment={order.fulfillment} className="mt-7" /> : null}
          {order.delivery.date && order.moving && order.fulfillment !== "delivered" ? (
            <p className="mt-5 text-lg">
              Arrives <strong className="font-semibold text-ink">{dayLabel(order.delivery.date)}</strong>
              {order.delivery.slot ? `, ${order.delivery.slot}` : ""}
            </p>
          ) : null}
          {order.shipments.map((s, i) => (
            <div key={i} className="box mt-6 flex flex-wrap items-center justify-between gap-3 border border-line p-4">
              <p>
                <strong className="font-semibold text-ink">{s.carrier ?? "Courier"}</strong>
                {s.trackingNumber ? <span className="text-muted">, {s.trackingNumber}</span> : null}
              </p>
              {s.trackingUrl ? (
                <a href={s.trackingUrl} target="_blank" rel="noopener noreferrer" className={buttonClass({ variant: "ink", size: "sm" })}>
                  Track parcel <ExternalLink aria-hidden className="size-4" />
                </a>
              ) : null}
            </div>
          ))}
          <ol className="mt-6 space-y-2.5 border-t border-line pt-5">
            {order.events.map((e, i) => (
              <li key={i} className="flex flex-col gap-x-5 sm:flex-row">
                <span className="w-44 shrink-0 text-muted">{formatDateTime(e.at)}</span>
                <span>{e.message}</span>
              </li>
            ))}
          </ol>
          <h3 className="narrow mt-7 text-lg font-bold">In this order</h3>
          <ul className="mt-1">
            {order.items.map((item, i) => (
              <li key={i}>
                {item.quantity} × {item.title}
                {item.variant ? <span className="text-muted">, {item.variant}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  );
}

"use client";

import { MessageCircle } from "lucide-react";
import { paymentLinkText, whatsAppHref } from "@/lib/whatsapp-templates";
import { adButton } from "../ui/button";
import { CopyLine } from "../ui/copy";

/** A private link to pay for an order, ready to send. */
export function PayLink({ url, name, phone, number, totalPaise, storeName, emailed }: { url: string; name: string; phone: string; number: string; totalPaise: number; storeName: string; emailed: boolean }) {
  return (
    <div className="grid gap-3">
      <p>{emailed ? "We've emailed this link to the customer. You can also send it yourself:" : "Send this link to the customer. They see the order and pay there."}</p>
      <CopyLine text={url} label="Link to pay" />
      <a href={whatsAppHref(phone, paymentLinkText({ name, number, totalPaise, url, storeName }))} target="_blank" rel="noreferrer" className={adButton({ className: "justify-self-start" })}>
        <MessageCircle aria-hidden />
        Send on WhatsApp
      </a>
      <p className="text-ad-sub">Anyone with the link can see this order, so send it to the customer only. Making a new link switches this one off.</p>
    </div>
  );
}

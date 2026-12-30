"use client";

import { useState } from "react";
import { closeStoreAction, launchStoreAction, saveSettingsAction } from "@/app/admin/_actions/settings";
import type { AllSettings } from "@/lib/settings/schema";
import { pluralize } from "@/lib/utils";
import { ActionButton, useAction } from "../ui/action-button";
import { Badge } from "../ui/badge";
import { Button, TextLink } from "../ui/button";
import { TextareaField } from "../ui/fields";
import { Menu } from "../ui/menu";
import { Modal } from "../ui/modal";
import { Card } from "../ui/page";

/** Whether visitors can order right now, and the switches for it. */
export function ShopStatus({ live, maintenance, open }: { live: boolean; maintenance: AllSettings["maintenance"]; /** Steps of the setup guide that are still to do. */ open: number }) {
  const [closing, setClosing] = useState(false);
  const [message, setMessage] = useState(maintenance.message);
  const { busy, run } = useAction();
  const setBreak = (enabled: boolean) => run(() => saveSettingsAction({ maintenance: { enabled, message: message.trim() || maintenance.message } }, enabled ? "Shop closed for a while" : "Shop open again"), (answer) => (answer.ok ? setClosing(false) : undefined));

  return (
    <Card
      title="Your shop"
      actions={maintenance.enabled ? <Badge tone="warn">Closed for a while</Badge> : live ? <Badge tone="good">Open</Badge> : <Badge tone="wait">In setup</Badge>}
    >
      {maintenance.enabled ? (
        <>
          <p>Visitors only see this message, and nobody can order:</p>
          <p className="mt-2 rounded-lg bg-ad-fill px-3 py-2">{maintenance.message}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="primary" busy={busy} onClick={() => setBreak(false)}>
              Open again
            </Button>
            <Button onClick={() => setClosing(true)}>Change the message</Button>
          </div>
        </>
      ) : live ? (
        <>
          <p>Customers can find your shop and order.</p>
          <div className="mt-3">
            <Menu
              align="start"
              label="Close the shop"
              items={[
                { label: "Close for a while", hint: "Visitors see your message", onSelect: () => setClosing(true) },
                { label: "Back to setup", hint: "People can still look around", action: closeStoreAction, confirm: { title: "Put the shop back into setup?", text: "Visitors see a note that the shop is being set up, and Google stops listing it. Orders still come in.", button: "Back to setup" } },
              ]}
            />
          </div>
        </>
      ) : (
        <>
          <p>People with the address can look around, but they see a note that the shop is being set up. Google doesn&apos;t list it yet.</p>
          {open ? (
            <p className="mt-2">
              {pluralize(open, "step")} of the <TextLink href="/admin">setup guide</TextLink> {open === 1 ? "is" : "are"} still to do.
            </p>
          ) : null}
          <div className="mt-3">
            <ActionButton variant={open ? "secondary" : "primary"} action={launchStoreAction} confirm={{ title: "Open your store?", text: "Customers will be able to find the store and order from it.", button: "Open store" }}>
              Open store
            </ActionButton>
          </div>
        </>
      )}
      <Modal
        open={closing}
        onClose={() => setClosing(false)}
        title={maintenance.enabled ? "Message for visitors" : "Close the shop for a while?"}
        footer={
          <>
            <Button onClick={() => setClosing(false)}>Cancel</Button>
            <Button variant="primary" busy={busy} onClick={() => setBreak(true)}>
              {maintenance.enabled ? "Save" : "Close the shop"}
            </Button>
          </>
        }
      >
        <div className="grid gap-3">
          {maintenance.enabled ? null : <p>Good for a stock count or a holiday. Nobody can look around or order until you open again. You and your staff still see the shop.</p>}
          <TextareaField label="Visitors see" value={message} onChange={setMessage} rows={3} maxLength={300} />
        </div>
      </Modal>
    </Card>
  );
}

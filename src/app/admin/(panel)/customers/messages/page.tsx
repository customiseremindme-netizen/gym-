import type { Metadata } from "next";
import { Mail, MessageSquareText } from "lucide-react";
import { deleteMessageAction, markMessageAction } from "@/app/admin/_actions/customers";
import { Inbox } from "@/components/admin/customers/inbox";
import { AnswerBox, MarkRead } from "@/components/admin/customers/message";
import { WhatsAppButton } from "@/components/admin/orders/people";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge } from "@/components/admin/ui/badge";
import { adButton, TextLink } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { Banner, Card, CardBand, EmptyState, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { loadMessages } from "@/lib/admin/customers";
import { whenInText, whenText } from "@/lib/admin/format";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { whyNoMail } from "@/lib/notifications/reach";
import { getSetting } from "@/lib/settings";
import { contactWhatsAppTemplates } from "@/lib/whatsapp-templates";

export const metadata: Metadata = { title: "Messages" };

const PATH = "/admin/customers/messages";

export default async function MessagesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("customers.read");
  const params = await searchParams;
  const [{ rows, selected, total, any, fresh, page, size }, store] = await Promise.all([loadMessages(params), getSetting("store")]);
  return (
    <Page title="Messages" width="full" subtitle={any ? "From the contact page of your shop." : undefined}>
      {any === 0 ? (
        <Card>
          <EmptyState icon={MessageSquareText} title="No messages yet">
            When someone writes to you on the contact page, their message shows here. You can answer by email or on WhatsApp.
          </EmptyState>
        </Card>
      ) : (
        <Inbox
          path={PATH}
          params={params}
          openId={selected?.id ?? null}
          back="All messages"
          hint="Choose a message to read it"
          nothing={params.view === "new" ? "No new messages. Well done." : "No messages here."}
          rows={rows.map((m) => ({
            id: m.id,
            title: m.name,
            text: m.subject || m.message,
            at: m.created_at,
            isNew: m.status === "new",
            badge: m.replied_at ? <Badge tone="good">Answered</Badge> : null,
          }))}
          filters={
            <IndexFilters
              tabs={[
                { label: "Open", value: "" },
                { label: "New", value: "new", count: fresh },
                { label: "No answer yet", value: "unanswered" },
                { label: "Archived", value: "archived" },
              ]}
              search="Search messages"
            />
          }
          pager={total > size ? <Pager path={PATH} params={params} page={page} size={size} total={total} /> : null}
        >
          {selected ? <Message key={selected.id} message={selected} storeName={store.name} canSettings={access.permissions.has("settings.write")} after={hrefWith(PATH, params, { id: null })} /> : null}
        </Inbox>
      )}
    </Page>
  );
}

type Open = NonNullable<Awaited<ReturnType<typeof loadMessages>>["selected"]>;

function Message({ message: m, storeName, canSettings, after }: { message: Open; storeName: string; canSettings: boolean; after: string }) {
  const noMail = whyNoMail(m.email);
  const archived = m.status === "archived";
  return (
    <Card
      title={m.subject || `Message from ${m.name}`}
      hint={whenText(m.created_at)}
      actions={
        <span className="flex flex-wrap gap-2">
          <ActionButton action={markMessageAction.bind(null, archived ? "read" : "archived", m.id)} goTo={archived ? undefined : after}>
            {archived ? "Move back" : "Archive"}
          </ActionButton>
          <ActionButton
            variant="quiet-critical"
            action={deleteMessageAction.bind(null, m.id)}
            goTo={after}
            confirm={{ title: "Delete this message?", text: "It's gone for good. To keep it out of sight, archive it instead.", button: "Delete", tone: "critical" }}
          >
            Delete
          </ActionButton>
        </span>
      }
    >
      {m.status === "new" ? <MarkRead id={m.id} /> : null}
      <p className="flex flex-wrap gap-x-3 gap-y-0.5 text-ad-sub">
        <span className="font-semibold text-ad-text">{m.name}</span>
        <a href={`mailto:${m.email}`} className="break-all text-ad-link hover:underline">
          {m.email}
        </a>
        {m.phone ? <span>{m.phone}</span> : null}
        {m.isCustomer ? <TextLink href={`/admin/customers/${encodeURIComponent(m.email.toLowerCase())}`}>See this customer</TextLink> : null}
      </p>
      <p className="mt-3 whitespace-pre-line break-words text-[0.9rem]/6">{m.message}</p>
      {m.reply ? (
        <CardBand className="mt-4 bg-ad-fill">
          <p className="mb-1 text-ad-sub">
            {m.byName ?? "Your team"} answered {whenInText(m.replied_at)}
          </p>
          <p className="whitespace-pre-line break-words">{m.reply}</p>
        </CardBand>
      ) : null}
      <CardBand className={m.reply ? undefined : "mt-4"}>
        <div className="grid gap-3">
          {noMail ? (
            <Banner action={canSettings ? <TextLink href="/admin/settings/integrations">Connect email</TextLink> : null}>{noMail} You can answer from your own mailbox{m.phone ? " or on WhatsApp" : ""} until then.</Banner>
          ) : (
            <AnswerBox id={m.id} email={m.email} again={!!m.replied_at} />
          )}
          <div className="flex flex-wrap gap-2">
            {noMail ? (
              <a href={`mailto:${m.email}?subject=${encodeURIComponent(m.subject ? `Re: ${m.subject}` : `Your message to ${storeName}`)}`} className={adButton()}>
                <Mail aria-hidden />
                Answer by email
              </a>
            ) : null}
            {m.phone ? <WhatsAppButton phone={m.phone} name={m.name} templates={contactWhatsAppTemplates({ name: m.name, subject: m.subject, storeName, kind: "message" })} /> : null}
            {m.status === "read" && !m.replied_at ? <ActionButton action={markMessageAction.bind(null, "new", m.id)} goTo={after} variant="quiet">Mark as new</ActionButton> : null}
          </div>
        </div>
      </CardBand>
    </Card>
  );
}

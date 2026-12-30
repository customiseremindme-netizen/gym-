import type { Metadata } from "next";
import { Mail, Store } from "lucide-react";
import { deleteEnquiryAction } from "@/app/admin/_actions/customers";
import { EnquiryForm } from "@/components/admin/customers/enquiry-form";
import { Inbox } from "@/components/admin/customers/inbox";
import { WhatsAppButton } from "@/components/admin/orders/people";
import { ActionButton } from "@/components/admin/ui/action-button";
import { Badge, type BadgeTone, type Progress } from "@/components/admin/ui/badge";
import { adButton, LinkButton, TextLink } from "@/components/admin/ui/button";
import { IndexFilters } from "@/components/admin/ui/index-filters";
import { Card, CardBand, EmptyState, Facts, Page } from "@/components/admin/ui/page";
import { Pager } from "@/components/admin/ui/pager";
import { loadEnquiries } from "@/lib/admin/customers";
import { whenText } from "@/lib/admin/format";
import { hrefWith, type SearchParams } from "@/lib/admin/params";
import { requireStaffPage } from "@/lib/auth/session";
import { B2B_STATUSES, BUSINESS_TYPES, labelOf, QUANTITY_RANGES, type B2bStatus } from "@/lib/b2b/options";
import { getSetting } from "@/lib/settings";
import { contactWhatsAppTemplates } from "@/lib/whatsapp-templates";

export const metadata: Metadata = { title: "Wholesale enquiries" };

const PATH = "/admin/customers/wholesale";

const LOOKS: Record<string, { tone: BadgeTone; progress?: Progress }> = {
  new: { tone: "info", progress: "none" },
  contacted: { tone: "wait", progress: "half" },
  quoted: { tone: "wait", progress: "half" },
  won: { tone: "good", progress: "full" },
  lost: { tone: "plain" },
};
const State = ({ status }: { status: string }) => <Badge {...(LOOKS[status] ?? { tone: "plain" })}>{labelOf(B2B_STATUSES, status)}</Badge>;

export default async function WholesalePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { access } = await requireStaffPage("customers.read");
  const params = await searchParams;
  const [{ rows, selected, total, any, fresh, page, size }, store] = await Promise.all([loadEnquiries(params), getSetting("store")]);
  return (
    <Page title="Wholesale enquiries" width="full" subtitle={any ? "Shops, cafés and offices that asked for wholesale prices." : undefined}>
      {any === 0 ? (
        <Card>
          <EmptyState icon={Store} title="No wholesale enquiries yet">
            Shops, cafés and offices can ask for wholesale prices on your shop&apos;s wholesale page. Their requests show here, from the first question to a regular order.
          </EmptyState>
        </Card>
      ) : (
        <Inbox
          path={PATH}
          params={params}
          openId={selected?.id ?? null}
          back="All enquiries"
          hint="Choose an enquiry to see it"
          nothing="No enquiries here."
          rows={rows.map((e) => ({ id: e.id, title: e.business_name, text: `${e.contact_name}, ${e.city}`, at: e.created_at, isNew: e.status === "new", badge: e.status === "new" ? null : <State status={e.status} /> }))}
          filters={
            <IndexFilters
              tabs={[{ label: "Open", value: "" }, ...B2B_STATUSES.map((s) => ({ label: s.label, value: s.value, count: s.value === "new" ? fresh : undefined }))]}
              search="Search enquiries"
            />
          }
          pager={total > size ? <Pager path={PATH} params={params} page={page} size={size} total={total} /> : null}
        >
          {selected ? <Enquiry key={selected.id} enquiry={selected} storeName={store.name} canOrder={access.permissions.has("orders.write")} after={hrefWith(PATH, params, { id: null })} /> : null}
        </Inbox>
      )}
    </Page>
  );
}

type Open = NonNullable<Awaited<ReturnType<typeof loadEnquiries>>["selected"]>;

function Enquiry({ enquiry: e, storeName, canOrder, after }: { enquiry: Open; storeName: string; canOrder: boolean; after: string }) {
  const products = (e.products as string[] | null) ?? [];
  return (
    <Card
      title={
        <span className="flex flex-wrap items-center gap-2">
          {e.business_name}
          <State status={e.status} />
        </span>
      }
      hint={`${labelOf(BUSINESS_TYPES, e.business_type)}, ${whenText(e.created_at)}`}
      actions={
        <ActionButton variant="quiet-critical" action={deleteEnquiryAction.bind(null, e.id)} goTo={after} confirm={{ title: `Delete the enquiry of ${e.business_name}?`, text: "It's gone for good, with your notes.", button: "Delete", tone: "critical" }}>
          Delete
        </ActionButton>
      }
    >
      <Facts
        items={[
          { label: "Contact", value: e.contact_name },
          {
            label: "Email",
            value: (
              <a href={`mailto:${e.email}`} className="break-all text-ad-link hover:underline">
                {e.email}
              </a>
            ),
          },
          { label: "Mobile", value: e.phone },
          { label: "Place", value: `${e.city}, ${e.state}` },
          ...(e.gstin ? [{ label: "GSTIN", value: e.gstin }] : []),
          { label: "Wants", value: products.join(", ") },
          { label: "How much", value: labelOf(QUANTITY_RANGES, e.quantity) },
          ...(e.message ? [{ label: "Message", value: <span className="whitespace-pre-line">{e.message}</span> }] : []),
        ]}
      />
      <CardBand className="mt-4 flex flex-wrap gap-2">
        <a href={`mailto:${e.email}?subject=${encodeURIComponent(`Wholesale prices from ${storeName}`)}`} className={adButton()}>
          <Mail aria-hidden />
          Email
        </a>
        <WhatsAppButton phone={e.phone} name={e.contact_name} templates={contactWhatsAppTemplates({ name: e.contact_name, company: e.business_name, storeName, kind: "wholesale" })} />
        {canOrder ? <LinkButton href={e.isCustomer ? `/admin/orders/new?customer=${encodeURIComponent(e.email.toLowerCase())}` : `/admin/orders/new?enquiry=${e.id}`}>Create order</LinkButton> : null}
        {e.isCustomer ? (
          <TextLink href={`/admin/customers/${encodeURIComponent(e.email.toLowerCase())}`} className="self-center px-1">
            See this customer
          </TextLink>
        ) : null}
      </CardBand>
      <CardBand>
        <EnquiryForm id={e.id} status={e.status as B2bStatus} notes={e.admin_notes ?? ""} />
      </CardBand>
    </Card>
  );
}

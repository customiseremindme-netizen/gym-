import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ownerExists } from "@/app/actions/setup";
import { isDatabaseConfigured } from "@/lib/db/client";
import { getSetupKey } from "@/lib/env";
import { AuthFrame } from "@/components/auth/auth-frame";
import { OwnerForm } from "@/components/auth/forms";
import { LinkButton } from "@/components/ui/button";

export const metadata: Metadata = { title: "Store setup", robots: { index: false, follow: false } };

const Steps = ({ children }: { children: ReactNode }) => <ol className="list-decimal space-y-3 pl-5 [&_code]:box [&_code]:bg-wash [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-ink">{children}</ol>;

/** Opened once by the owner: says what is still missing, then makes the owner account. */
export default async function SetupPage() {
  if (!isDatabaseConfigured()) {
    return (
      <AuthFrame title="Connect the database" text="The website doesn't know where its database is yet.">
        <Steps>
          <li>In your hosting panel, open Databases and create a MySQL database. Note its name, user and password.</li>
          <li>
            In the website&apos;s environment variables add <code>DB_HOST</code> (127.0.0.1), <code>DB_PORT</code> (3306), <code>DB_NAME</code>, <code>DB_USER</code> and <code>DB_PASSWORD</code>.
          </li>
          <li>Deploy again, then reload this page.</li>
        </Steps>
      </AuthFrame>
    );
  }
  const exists = await ownerExists();
  if (exists === null) {
    return (
      <AuthFrame title="The database doesn't answer" text="The settings are there, but the website can't get in.">
        <Steps>
          <li>Check that the database name, user and password are exactly the ones you created.</li>
          <li>Deploy again, then reload this page.</li>
          <li>
            Still stuck? Open <code>/api/health</code> on your site. It says what is wrong in one line.
          </li>
        </Steps>
      </AuthFrame>
    );
  }
  if (exists) {
    return (
      <AuthFrame title="Your store is set up" text="The owner account is there. Sign in to go on.">
        <LinkButton href="/login?next=/admin" size="lg">
          Sign in to the admin
        </LinkButton>
      </AuthFrame>
    );
  }
  if (!getSetupKey()) {
    return (
      <AuthFrame title="One more setting" text="A secret phrase makes sure only you can become the owner.">
        <Steps>
          <li>
            In your hosting panel, add an environment variable called <code>SETUP_KEY</code>. Make up a phrase of 12 characters or more and keep it to yourself.
          </li>
          <li>Deploy again, then reload this page.</li>
        </Steps>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame title="Make the owner account" text="This account runs the store: products, orders, payments and everyone's access.">
      <OwnerForm />
    </AuthFrame>
  );
}

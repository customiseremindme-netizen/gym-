import { STORE_TOKENS, type StoreToken } from "@/lib/cms/tokens";
import { CopySign } from "../ui/copy";
import { Fold } from "../ui/fold";

/** The words in double curly brackets that texts can use, with what they stand for now. */
export function StoreWords({ words }: { words: Record<StoreToken, string> }) {
  return (
    <Fold title="Words that fill themselves in" summary="Your store name, email, address and return times">
      <p className="text-ad-sub">Put these in your text. They always show what is in your settings, so you never have to correct a page when your phone number changes.</p>
      <ul className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {(Object.keys(STORE_TOKENS) as StoreToken[]).map((key) => (
          <li key={key} className="flex min-w-0 items-center gap-1">
            <span className="min-w-0 flex-1">
              <code className="block truncate text-xs font-medium">{`{{${key}}}`}</code>
              <span className="block truncate text-ad-sub">{words[key]}</span>
            </span>
            <CopySign text={`{{${key}}}`} label={`Copy {{${key}}}`} />
          </li>
        ))}
      </ul>
    </Fold>
  );
}

import { describe, expect, it, vi } from "vitest";
import { typedAddress } from "@/components/admin/ui/link-field";
import { oldAddress, readRedirectLines, redirectProblem } from "@/lib/redirect-rules";

vi.mock("server-only", () => ({}));

const none = new Map<string, string>();

describe("old addresses", () => {
  it("come down to one form, however they are pasted", () => {
    for (const text of ["/product/red-rice", "product/red-rice", "/product/red-rice/", "https://old.example/product/Red-Rice/?ref=mail#top", "old.example/product/red-rice", " //product//red-rice "]) {
      expect(oldAddress(text), text).toBe("/product/red-rice");
    }
    expect(oldAddress("https://old.example")).toBe("/");
    expect(oldAddress("https://old.example/")).toBe("/");
    // An old page of its own, not a domain.
    expect(oldAddress("/index.php/product/rice")).toBe("/index.php/product/rice");
    expect(oldAddress("rice.html")).toBe("/rice.html");
    // Letters outside English, and a stray percent sign.
    expect(oldAddress("/%E0%AE%85%E0%AE%B0%E0%AE%BF%E0%AE%9A%E0%AE%BF")).toBe("/அரிசி");
    expect(oldAddress("/50%-off")).toBe("/50%-off");
  });
});

describe("redirects", () => {
  it("never lead away from the homepage or a part of the shop that always answers", () => {
    expect(redirectProblem("/", "/shop", none)?.field).toBe("from");
    for (const own of ["/admin", "/admin/orders", "/checkout", "/cart", "/api/health", "/orders/ORG-1", "/account"]) expect(redirectProblem(own, "/shop", none)?.field, own).toBe("from");
    // Names that only begin the same way are fine.
    expect(redirectProblem("/administration", "/shop", none)).toBeNull();
    expect(redirectProblem("/cart-offer", "/shop", none)).toBeNull();
  });

  it("need a proper place to lead to", () => {
    expect(redirectProblem("/old", "", none)?.message).toBe("Choose where visitors should go");
    for (const to of ["mailto:a@example.com", "javascript:alert(1)", "//evil.example", "shop"]) expect(redirectProblem("/old", to, none)?.field, to).toBe("to");
    expect(redirectProblem("/old", "https://example.org/page", none)).toBeNull();
    expect(redirectProblem("/old", "/shop?sort=new", none)).toBeNull();
  });

  it("never go round in a circle", () => {
    expect(redirectProblem("/a", "/A/", none)?.message).toBe("The old and the new address are the same");
    expect(redirectProblem("/a", "/b", new Map([["/b", "/c"], ["/c", "/a?x=1"]]))?.message).toMatch(/round in a circle/);
    expect(redirectProblem("/a", "/b", new Map([["/b", "/c"]]))).toBeNull();
    // Two others that already lead to each other must not hang the check.
    expect(redirectProblem("/a", "/b", new Map([["/b", "/c"], ["/c", "/b"]]))?.field).toBe("to");
  });

  it("read a list from a spreadsheet or typed by hand", () => {
    const { lines, problems } = readRedirectLines('Old,New\n/a, /shop\n"/b"\t"/recipes"\n\nhttps://old.example/c => /journal\n/d /pages/about');
    expect(problems).toEqual([]);
    expect(lines).toEqual([
      { from: "/a", to: "/shop" },
      { from: "/b", to: "/recipes" },
      { from: "/c", to: "/journal" },
      { from: "/d", to: "/pages/about" },
    ]);
    expect(readRedirectLines("/a, /shop\n/b\n/A/, /recipes").problems).toEqual(["Line 2: write the old and the new address, with a comma between them.", "Line 3: /a is in the list twice."]);
  });
});

describe("a pasted address", () => {
  const home = "https://shop.example";
  it("loses the shop's own domain", () => {
    for (const text of ["https://shop.example/shop?sort=new", "http://shop.example/shop?sort=new", "shop.example/shop?sort=new", "https://SHOP.example/shop?sort=new"]) expect(typedAddress(text, home), text).toBe("/shop?sort=new");
    expect(typedAddress("https://shop.example", home)).toBe("/");
    // Another shop whose name only begins the same way.
    expect(typedAddress("https://shop.example.org/x", home)).toBe("https://shop.example.org/x");
  });
  it("becomes a full address where something is missing", () => {
    expect(typedAddress("instagram.com/myshop", home)).toBe("https://instagram.com/myshop");
    expect(typedAddress("http://example.org/a", home)).toBe("https://example.org/a");
    expect(typedAddress("care@example.org", home)).toBe("mailto:care@example.org");
    expect(typedAddress("tel:+919876543210", home)).toBe("tel:+919876543210");
    expect(typedAddress("/pages/about", home)).toBe("/pages/about");
  });
  it("is nothing while somebody is only searching", () => {
    for (const text of ["", "red rice", "honey", "javascript:alert(1)"]) expect(typedAddress(text, home), text).toBeNull();
  });
});

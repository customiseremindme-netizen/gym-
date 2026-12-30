import { describe, expect, it } from "vitest";
import { checkedAddress, isPublicAddress } from "@/lib/photos/download";

describe("pictures from other websites", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.20.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "not an address"])("never come from %s", (address) => expect(isPublicAddress(address)).toBe(false));
  it.each(["8.8.8.8", "103.21.244.1", "2606:4700::1111"])("may come from %s", (address) => expect(isPublicAddress(address)).toBe(true));

  it.each(["http://example.com/a.jpg", "https://127.0.0.1/a.jpg", "https://[::1]/a.jpg", "https://localhost/a.jpg", "https://example.com:3306/", "https://user:pass@example.com/a.jpg", "file:///etc/passwd", "a.jpg"])("refuses %s", (address) => expect(() => checkedAddress(address)).toThrow());
  it("follows a redirect only to a proper address", () => {
    const from = checkedAddress("https://example.com/pictures/a.jpg");
    expect(checkedAddress("/b.jpg", from).href).toBe("https://example.com/b.jpg");
    expect(() => checkedAddress("//10.0.0.1/b.jpg", from)).toThrow();
  });
});

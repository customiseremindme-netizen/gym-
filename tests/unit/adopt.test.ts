import { describe, expect, it } from "vitest";
import { adopt } from "@/lib/admin/adopt";

const base = { title: "Honey", status: "draft", options: ["a"], packs: ["p1"] };

describe("taking over fresh data in a form", () => {
  it("takes everything when nothing was typed", () => {
    const fresh = { title: "Wild honey", status: "published", options: ["b"], packs: ["p2"] };
    expect(adopt(base, fresh, base)).toEqual(fresh);
  });
  it("keeps what somebody typed, and takes the rest", () => {
    const fresh = { ...base, status: "archived" };
    expect(adopt(base, fresh, { ...base, title: "Forest honey" })).toEqual({ ...base, title: "Forest honey", status: "archived" });
  });
  it("keeps fields together that depend on each other", () => {
    const fresh = { ...base, options: ["fresh"], packs: ["fresh"] };
    const now = { ...base, packs: ["typed"] };
    expect(adopt(base, fresh, now, [["options", "packs"]])).toEqual({ ...base, options: ["a"], packs: ["typed"] });
    expect(adopt(base, fresh, now)).toEqual({ ...base, options: ["fresh"], packs: ["typed"] });
  });
});

import { describe, expect, it } from "vitest";
import { googleSignInError } from "@/lib/sign-in";

describe("googleSignInError", () => {
  it("says offline first", () => expect(googleSignInError(false)).toMatch(/offline/));
  it("points to the email form otherwise", () => expect(googleSignInError(true)).toMatch(/email below/));
});

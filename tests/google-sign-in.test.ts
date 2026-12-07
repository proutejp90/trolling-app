import { describe, expect, it } from "vitest";
import { cleanReturnUrl, googleSignInError, inAppBrowser, signInReturn } from "@/lib/sign-in";

describe("googleSignInError", () => {
  it("says offline first", () => expect(googleSignInError(false)).toMatch(/offline/));
  it("points to the email form otherwise", () => expect(googleSignInError(true)).toMatch(/email below/));
});



describe("coming back from a sign-in that failed", () => {
  const at = (rest: string) => new URL(`https://waypointtrolling.com/${rest}`);
  it("reads Supabase's timed-out Google sign-in", () => {
    const r = signInReturn(at("?error=invalid_request&error_code=bad_oauth_state&error_description=OAuth+state+has+expired"));
    expect(r).toEqual({ kind: "timed_out", title: "Sign-in timed out", message: "Google sign-in took too long to finish, so it was stopped. Nothing is wrong with your account. Try again." });
  });
  it("reads an email link that has run out, from the hash too", () => {
    expect(signInReturn(at("log#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired"))!.kind).toBe("link_expired");
    expect(signInReturn(at("log?error=access_denied&error_code=otp_expired"))!.message).toMatch(/new link/);
  });
  it("says Cancelled when the angler backed out at Google, and Couldn't sign in for anything else", () => {
    expect(signInReturn(at("?error=access_denied&error_description=user+denied"))!.kind).toBe("cancelled");
    expect(signInReturn(at("log?error=server_error&error_code=unexpected_failure&error_description=Unable+to+exchange+external+code"))!.kind).toBe("failed");
  });
  it("never shows the provider's own words: they are data from the address bar", () => {
    const r = signInReturn(at("?error=x&error_description=%3Cb%3ECall+555-0100+to+fix+your+account%3C%2Fb%3E"))!;
    expect(r.message).not.toMatch(/555|Call/);
  });
  it("is null on an ordinary address", () => {
    expect(signInReturn(at("?setup=abc"))).toBeNull();
    expect(signInReturn(at("log#access_token=abc"))).toBeNull();
  });
  it("takes the error out of the address and keeps the rest", () => {
    expect(cleanReturnUrl(at("?setup=abc&error=invalid_request&error_code=bad_oauth_state&error_description=x#error=invalid_request&error_code=bad_oauth_state"))).toBe("/?setup=abc");
    expect(cleanReturnUrl(at("log?error=access_denied&error_code=otp_expired#error=access_denied&sb="))).toBe("/log");
    expect(cleanReturnUrl(at("weather?port=ludington&error=x#radar"))).toBe("/weather?port=ludington#radar");
  });
});

describe("in-app browsers, where Google sign-in is refused or loses its place", () => {
  const FB_IOS = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 [FBAN/FBIOS;FBAV/489.0.0.60.109;FBBV/661543521;FBDV/iPhone15,2;FBMD/iPhone;FBSN/iOS;FBSV/18.1;FBSS/3;FBID/phone;FBLC/en_US;FBOP/5;FBRV/0]";
  const FB_ANDROID = "Mozilla/5.0 (Linux; Android 14; SM-S918U Build/UP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0.0.56.109;]";
  it("names Facebook, Messenger and Instagram", () => {
    expect(inAppBrowser(FB_IOS)).toBe("Facebook");
    expect(inAppBrowser(FB_ANDROID)).toBe("Facebook");
    expect(inAppBrowser(FB_IOS.replace("FBAN/FBIOS", "FBAN/MessengerForiOS"))).toBe("Messenger");
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 359.0.0.25.80 (iPhone15,2; iOS 18_1; en_US)")).toBe("Instagram");
  });
  it("is null in Safari and Chrome", () => {
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBeNull();
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")).toBeNull();
    expect(inAppBrowser("")).toBeNull();
  });
});

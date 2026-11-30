// Phone-OTP verification via @react-native-firebase/auth, which handles
// app verification natively (Play Integrity on Android, silent push on iOS)
// instead of a reCAPTCHA challenge. This runs on its own native auth
// instance, fully separate from the firebase/auth (JS SDK) session used for
// login elsewhere in the app, so proving phone ownership during signup never
// touches a logged-in admin's session. The resulting session is signed out
// immediately after, see confirmOtp() below.
//
// @react-native-firebase needs native code that Expo Go does not ship, so it
// is loaded lazily via require() instead of a top-level import. Importing it
// eagerly would crash the whole app on startup in Expo Go (Expo Router
// evaluates every route file up front). In Expo Go the OTP functions throw
// PHONE_AUTH_UNAVAILABLE instead; in a development/production build they work
// normally.
import type { FirebaseAuthTypes } from "@react-native-firebase/auth";
import Constants, { ExecutionEnvironment } from "expo-constants";

export const PHONE_AUTH_UNAVAILABLE = "auth/native-module-unavailable";

export const isPhoneAuthAvailable =
  Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

function nativeAuth() {
  if (!isPhoneAuthAvailable) {
    const err: any = new Error(
      "Phone verification isn't available in Expo Go. Use a development build of the app to test SMS codes.",
    );
    err.code = PHONE_AUTH_UNAVAILABLE;
    throw err;
  }
  /* eslint-disable @typescript-eslint/no-require-imports -- lazy on purpose, see top of file */
  const { getApp } = require("@react-native-firebase/app");
  const rnfbAuth = require("@react-native-firebase/auth");
  /* eslint-enable @typescript-eslint/no-require-imports */
  return { auth: rnfbAuth.getAuth(getApp()), rnfbAuth };
}

export async function sendOtp(
  phoneNumber: string,
): Promise<FirebaseAuthTypes.ConfirmationResult> {
  // phoneNumber must be in E.164 format, e.g. "+972501234567"
  const { auth, rnfbAuth } = nativeAuth();
  return rnfbAuth.signInWithPhoneNumber(auth, phoneNumber);
}

export async function confirmOtp(
  confirmation: FirebaseAuthTypes.ConfirmationResult,
  code: string,
): Promise<boolean> {
  const { auth, rnfbAuth } = nativeAuth();
  await confirmation.confirm(code);
  await rnfbAuth.signOut(auth);
  return true;
}

// Like confirmOtp but returns the phone-auth idToken before signing out.
// Used by the forgot-password flow: the token is sent to the
// resetUserPassword Cloud Function as proof that the OTP was correct,
// allowing the server to update the singer's email-based Firebase Auth
// password via the Admin SDK.
export async function confirmOtpAndGetToken(
  confirmation: FirebaseAuthTypes.ConfirmationResult,
  code: string,
): Promise<string> {
  const { auth, rnfbAuth } = nativeAuth();
  const result = await confirmation.confirm(code);
  if (!result) throw new Error("OTP verification failed: no credential returned.");
  const idToken = await result.user.getIdToken();
  await rnfbAuth.signOut(auth);
  return idToken;
}

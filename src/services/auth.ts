import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  signOut,
  type User
} from "firebase/auth";

import { auth } from "../firebase";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { createUserIfNeeded } from "./user";
import { resetStudyFollowThroughSession, syncStudyFollowThroughOwner } from "./studyFollowThroughSession";
import { resetProgressPilot, syncProgressPilotOwner } from "./economicsProgressPilotSession";

const provider = new GoogleAuthProvider();

export function getSignInErrorMessage(error: unknown) {
  const code = typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "SIGN_IN_CANCELED") {
    return "Sign-in was cancelled. You can try again.";
  }
  const safeCode = /^[a-zA-Z0-9_./-]{1,64}$/.test(code) ? ` (${code})` : "";
  return Capacitor.getPlatform() === "android"
    ? `Google sign-in could not open on this device. Please try again or check the app's Firebase Android setup.${safeCode}`
    : `Google sign-in failed. Please try again.${safeCode}`;
}

export async function loginWithGoogle() {
  if (import.meta.env.DEV) { resetStudyFollowThroughSession(); resetProgressPilot(); }
  const result = Capacitor.getPlatform() === "android"
    ? await (async () => {
        const native = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
        if (!native.credential?.idToken) throw new Error("Google sign-in did not return an ID token.");
        return signInWithCredential(auth, GoogleAuthProvider.credential(native.credential.idToken));
      })()
    : await signInWithPopup(auth, provider);

  const user = result.user;

  await createUserIfNeeded(user);

  return user;
}

export async function logoutUser() {
  if (import.meta.env.DEV) { resetStudyFollowThroughSession(); resetProgressPilot(); }
  await signOut(auth);
}

export const logout = logoutUser;

export function subscribeToAuth(
  callback: (user: User | null) => void
) {
  return onAuthStateChanged(auth, user => {
    if (import.meta.env.DEV) { syncStudyFollowThroughOwner(user); syncProgressPilotOwner(user); }
    callback(user);
  });
}

export function getCurrentUser() {
  return auth.currentUser;
}

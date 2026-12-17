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

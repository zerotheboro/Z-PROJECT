import { initializeApp } from "firebase/app";
import { connectAuthEmulator, getAuth, indexedDBLocalPersistence, initializeAuth } from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { localCompletionConfig } from "./services/localTrainingCompletionConfig";
import { firebaseClientConfig as firebaseConfig } from "../firebaseClientConfig.js";

const localCompletion = localCompletionConfig();

const app = localCompletion
  ? initializeApp({ projectId: localCompletion.projectId, apiKey: "demo-local-only", authDomain: "localhost" }, "edulience-local-phase2b")
  : initializeApp(firebaseConfig);

export const auth = Capacitor.isNativePlatform()
  ? initializeAuth(app, { persistence: indexedDBLocalPersistence })
  : getAuth(app);

export const db = getFirestore(app);

// For AI later
export const functions = getFunctions(
  app,
  "asia-southeast1"
);

if (localCompletion) {
  connectAuthEmulator(auth, `http://${localCompletion.authHost}:${localCompletion.authPort}`, { disableWarnings: true });
  connectFirestoreEmulator(db, localCompletion.firestoreHost, localCompletion.firestorePort);
  connectFunctionsEmulator(functions, "127.0.0.1", 5001);
}

export default app;

import { useState } from "react";
import { setProfileChatConsent, useProfileChatConsent } from "../services/profileChatConsent";
import "./ProfileChatPrivacy.scss";

/** A compact privacy disclosure within Learning Profile Chat. */
export default function ProfileChatPrivacy({ ownerUid }: { ownerUid: string }) {
  const consented = useProfileChatConsent(ownerUid);
  const [error, setError] = useState(false);
  return <details className="profile-chat-privacy">
    <summary>Privacy information</summary>
    <p>Learning Profile AI sends your messages and relevant saved learning information to OpenAI when you consent. Your choice is saved for this account in this browser.</p>
    <p role="status">{consented ? "Sharing is enabled." : "Sharing is off. You can consent when you next open Chat."}</p>
    {consented && <button type="button" onClick={() => setError(!setProfileChatConsent(ownerUid, false))}>Withdraw AI sharing consent</button>}
    {error && <p role="alert">Could not save your privacy choice. Please check browser storage permissions.</p>}
    <a href={`${import.meta.env.BASE_URL}privacy-policy.html#privacy`} target="_blank" rel="noreferrer">Privacy policy</a>
  </details>;
}

import Link from "next/link";
import { Legal } from "../public-pages";

export default function Page() {
  return (
    <Legal title="User Data Deletion">
      <p>You can disconnect Facebook and Instagram or delete all data stored by Signal. from Instagram Settings after signing in.</p>
      <h2>Disconnect Facebook</h2>
      <p>Disconnecting removes the Meta access token, connected-account information, synced posts and insights, scheduled posts, and uploaded images. Your Signal. login remains active so you can reconnect later.</p>
      <h2>Delete All Signal. Data</h2>
      <p>This permanently deletes the connection data above and the Signal. login account. Deleted data cannot be restored.</p>
      <h2>How to Delete</h2>
      <p>Sign in to Signal., open Instagram Settings, and select “Disconnect Facebook” or “Delete All Signal. Data.” The action begins immediately after confirmation.</p>
      <p><Link className="primary" href="/settings/instagram">Open Instagram Settings</Link></p>
    </Legal>
  );
}

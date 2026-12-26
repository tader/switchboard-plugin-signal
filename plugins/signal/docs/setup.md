---
title: Connecting Signal
services: [signal]
order: 1
---

# Connecting Signal

Install the plugin on the Switchboard instance that owns the linked device. Ask the administrator to verify and approve the matching background program for your local user ID. It runs with the full permissions of the server account and can reach local files and networks. Protect the program directory and session data.

Use read access first. Sending, replying, reacting and voting require write access on the local program, plugin and connection. After upgrading, keep existing connections and have the administrator migrate them before trying to pair again. The same account must confirm replacement if a session has expired.

On your phone, open **Signal → Settings → Linked devices → Link new device** and scan Switchboard's QR code. Keep the dialog open until linking completes. Codes expire after 150 seconds. Close and restart an expired or cancelled flow. Existing numbered and numberless accounts are supported.

The owner needs Node 24+, `tar`, a system file-lock utility (`flock` from util-linux on Linux, built-in `lockf` on macOS), outbound access to GitHub releases and Signal, and write access to plugin data. Supported hosts are macOS Intel/Apple Silicon and glibc Linux x64/ARM64, including Switchboard's Debian Docker image.

After an update, Switchboard restores approved local devices in the background. If a request reports that Signal is starting, wait and retry it; you do not need to link the device again. No message is sent while the session is still being restored.

## Recovery

- **Upgrade requirement:** update Switchboard to a release supporting isolated background programs.
- **Revoked device:** reconnect, expand Advanced, and choose **Link a replacement device**. The original account must approve replacement. Cached history and write receipts are preserved.
- **Wrong account:** link the original account, or create a separate connection.
- **Unavailable runtime:** stable installations need a matching published release. A development installation can use an absolute local signal-cli executable.
- **Checksum failure:** no downloaded program is executed. Retry after checking that the release assets are complete.
- **Session in use:** another process holds the OS session lock. Stop the other instance or helper, then retry a read/status request. Stale PID files after a restart are recovered automatically; do not delete lock files while any instance or helper is running. Stop older plugin versions before sharing a data volume with the updated version. Never copy a live profile between running instances.
- **System lock unavailable:** Linux hosts need the `flock` utility (util-linux); macOS uses `/usr/bin/lockf`. Session ownership fails closed if the utility cannot run. Persistent files in `locks/` are expected, including after a profile is deleted; their existence does not mean the profile is in use.
- **Changed safety number:** verify the contact and use signal-cli's normal identity-management procedures. Changed keys are never automatically trusted.
- **Uncertain delivery:** inspect the original idempotency key with `getSignalWriteStatus` and check Signal before sending again.

Keys and caches are service-user-owned local files with private permissions. They have no additional plugin password encryption. Include plugin data in your normal encrypted backups and disk-protection policy.

Delete the connection and remove the linked device on your phone to disconnect completely.

## Development wrapper

Use a matching release and have an administrator prepare the program with a verified digest. Keep the previous program directory until the new approval and local read have been checked.

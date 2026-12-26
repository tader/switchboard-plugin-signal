# Signal plugin for Switchboard

Signal direct/group chats for [Switchboard](https://github.com/tader/switchboard): read received/synced messages, send text, quote cached messages, add/remove reactions, and vote in existing polls.

The plugin manages an unofficial [signal-cli](https://github.com/AsamK/signal-cli) linked device. The administrator can prepare a verified private Java runtime without installing Java system-wide.

## Install and link

Install `tader/switchboard-plugin-signal` from folder `plugins/signal` on the instance that owns the session. Use Switchboard with isolated background device programs. Read the [setup guide](plugins/signal/docs/setup.md).

### Approve the local program

**This external program runs with the full permissions of the server account.** It can access files and credentials, communicate over the network and store private session data. The isolated plugin worker only describes the service. Switchboard starts an approved program for each owner as needed.

1. Review the matching release checkout, program scripts and runtime independently. Use a protected location outside the installed plugin folder. Support requires Node 24 and macOS or glibc Linux on x64 or ARM64.
2. Run `node scripts/prepare-device.mjs NEW_DIRECTORY LOCAL_USER_ID read SHA256` from the checkout. Supply the verified digest of the runtime archive for this release. The script downloads the matching release and checks the bytes. Alternatively append a fifth argument with the path to a local standalone executable and supply that file's digest. Use `write` instead of `read` only if you intend to allow sending and other changes.
3. Independently review the resulting files and digest. Add the printed entry to the `bridges` array of `isolated-private/plugin-resources.json` in the data directory. Restrict changes to administrators. For Docker, prepare the program for the container's platform and make it available at its canonical path inside the container.
4. Approve the matching plugin actions in Switchboard. Connect with read access first. To enable writes, approve them in the host policy and plugin review and explicitly select read and write on the connection.
5. For upgrades use a fresh program directory, verify the new digest and replace the old approval. Keep the existing session data, cache and receipts. Stop before replacing files in use. Removing approval interrupts the program. Independent processes can survive and previously issued writes may still complete.

### Existing linked devices

Back up the data directory and secret key while stopped. Keep the connection, profile and write receipts. Follow Switchboard’s offline migration procedure for each independent connection. The `device` section pins the new plugin package `digest`, the local program `sha256`, the original `access` level and `method: linked-device` with `mode: qr`. Reopen with the same account and verify a read before sending anything. Keep the old connection if any migration check fails.

For the isolated integration test set `SWITCHBOARD_ROOT` to an installed current core checkout and run `node scripts/isolated.mjs`. The pinned legacy integration scripts exercise the previous adapter using disposable fixtures.

## Operations

| Operation               | Purpose                                             |
| ----------------------- | --------------------------------------------------- |
| `getSignalStatus`       | Local helper/session state and cache coverage       |
| `getSignalCapabilities` | Features and selected access level                  |
| `listSignalChats`       | Paginated known direct/group chats                  |
| `listSignalMessages`    | Paginated received/synced messages                  |
| `getSignalMessage`      | Cached message, quote metadata or poll options      |
| `sendSignalMessage`     | Text, optionally quoting a cached message           |
| `reactSignalMessage`    | Add/change a reaction; empty emoji removes it       |
| `voteSignalPoll`        | Replace selected options; empty selection withdraws |
| `getSignalWriteStatus`  | Durable receipts without resending                  |

History reports `coverage=synced_cache_only`. It contains only events this device received and sent-message transcripts supplied by Signal. There is no full server archive, Signal Desktop database import, or older-history request. Write request bodies are not inserted into history: a provider event must establish their privacy status first.

Disappearing and view-once bodies are not archived. Received remote/administrator deletions remove cached bodies and leave tombstones so late synchronization cannot restore them. Media exposes metadata/type only. Attachment transfer, edits, calls, poll creation/results, and group administration are outside this version.

The plugin never automatically sends read receipts or typing indicators. Signal's normal transport delivery acknowledgments still occur. Identity trust follows signal-cli's default first-use policy; changed identities are never automatically trusted.

## Activity previews

The isolated service does not register activity output previews. Protect audit data and any session backups.

## Reliable writes

Every write requires an `idempotencyKey`. Repeating identical accepted content returns its saved receipt, including after restarts or replacement-device linking. Different content with the same key fails. A helper exit, timeout, partial failure or invalid receipt after a write starts leaves durable state `attempted`: delivery is uncertain and the plugin does not resend.

Inspect `/writes` and check Signal on your phone before deciding to send again. A new key denotes a new intentional write, not recovery for uncertain delivery. Signal offers no general lookup that can resolve every uncertain send.

Poll votes resolve exact cached option text to indexes and persist increasing vote counters. Missing, ambiguous, restricted, closed or uncached targets fail before sending. Removing a reaction requires its cached original emoji.

## Local and remote use

Pair on the connection owner. **Peers → Share connection** provides remote access; calls execute on the owner. Keys, caches and helper files stay there. Sessions are not exportable authentication sources and cannot be opened by multiple concurrent instances.

Deleting a connection removes its local profile. Also remove the device from your phone's Linked devices screen to revoke it at Signal.

## Development

```sh
npm ci
npm run check
npm test
SWITCHBOARD_ROOT=/path/to/switchboard-0.17.0 npm run integration
SWITCHBOARD_ROOT=/path/to/switchboard npm run integration:peers
npm run build:runtime
npm run test:runtime
```

For development, provision a reviewed executable using the same local program procedure.

Runtime inputs are pinned with SHA-256 in `runtime-pins.json`. Linux ARM64 JNI is built against Debian Bookworm. Runtime tests load real JNI and start real JSON-RPC with an empty local store; protocol, installer and peer tests use a fixture account. Live phone pairing and delivery need separate manual verification and are not claimed by offline suites.

## Releases

Release Please updates the package, lockfile, plugin version and changelog in reviewed PRs. Its workflow explicitly dispatches required CI on release PR heads with `GITHUB_TOKEN`.

Merging a release PR starts publication: four tested runtime bundles and corresponding sources are uploaded to a draft, its tag is checked against the reviewed commit, and publication waits for all assets. Failed runs can be rerun at their original commit. To recover after a workflow fix, manually dispatch the publish workflow on main with `release_commit` set to the full original merged version-PR SHA. A selector from the protected-main workflow commit verifies GitHub's merged-PR metadata and the candidate's package JSON before any candidate code is checked out or executed. All runtime builds, source assets and the tag still use that exact commit; the publisher independently rejects commits that are not merged version PRs. Completed releases are not overwritten. The publisher marks the release PR tagged afterward.

GitHub Actions settings must allow creating pull requests. GitHub combines that setting with permission to approve PRs; these workflows do not submit approving reviews. Main requires PRs and passing CI, including for administrators, with zero mandatory approving reviews.

Downloads use the installed plugin's exact version and matching checksums. [Notices](NOTICE.md) and corresponding sources accompany runtime releases.

## Shared Messaging contract (staged)

The optional provider-independent Messaging v1 operations and native cache-change
feed are described in [the contract guide](plugins/signal/docs/contracts.md).
They require the staged shared-contract core; existing APIs remain available.

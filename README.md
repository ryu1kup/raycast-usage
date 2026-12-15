# Coding Agent Usage

This English-only Raycast extension for macOS tracks the standard quota windows for Claude Code, Codex CLI and Sakana Code, as well as Sakana Code's prepaid balance. Check remaining usage in the Root Search widget or open the detailed usage command for a breakdown.

## Install

Use Raycast 2.16.2 or later. Sign into the CLIs with the subscriptions you want to check. Use Node.js 26 for development and the optional Claude status line.

1. Clone the repository and start the first build. This also adds the extension to Raycast.

   ```sh
   git clone https://github.com/ryu1kup/raycast-usage.git
   cd raycast-usage
   npm ci
   npm run dev
   ```

2. After the build succeeds, press Control-C. The extension stays installed.
3. Open **Manage Widgets**, select **Coding Agent Usage** and click **Done**. Give the widget at least two thirds of the row to see all three services at once.

## Read the widget

- **36% left** above **Claude · 7d** means Claude has 36% of its weekly quota left. The ring and percentage show the window with the least capacity remaining. The label beside the service name identifies the window (**5h** for five hours, **7d** for one week).
- **At limit** means a plan window is exhausted. The line below shows the expected reset in local month/day and 24-hour time. If several windows are exhausted, the widget shows the latest reset. **Reset unknown** means a required reset time is unavailable.
- **No data** means the extension has no reading. **Outdated** means the last reading can no longer confirm whether you have quota left.
- Sakana Code shows its prepaid balance on the gauge when the account has no quota windows. When both are available, the gauge shows the tightest included window and the balance appears in its tooltip and in the breakdown.
- Hover to see each window. Press Return or run **Show Coding Agent Usage** to see the source, sample time and breakdown. Press ⌘R there or choose **Refresh Now** in the widget action panel to refresh immediately.

Opening Raycast shows the last reading at once and refreshes it if it is at least 30 seconds old. While the card stays open, the extension refreshes every five minutes and within a minute after a reset. While Raycast is hidden, it refreshes every five minutes. Older readings fade after ten minutes or if only a previous cached result is available. Readings older than a day expire unless an explicit block still has a future reset. The time a window actually reopens is determined by the service.

The percentage represents the included quota. Model-specific caps, other accounts, additional paid usage and temporary service errors can affect whether an individual request succeeds.

## Data sources

The extension starts Claude Code and Codex with no shell, no conversation prompts and a seven-second timeout. It checks the common macOS install directories and Raycast's PATH. Only quota and balance readings, source labels and timestamps go into Raycast's local cache.

- **Codex** uses [account/rateLimits/read](https://developers.openai.com/codex/app-server/) over app-server stdio. When unavailable, the extension checks recent token-count events under `~/.codex/sessions` or `$CODEX_HOME/sessions` for the standard Codex bucket.
- **Claude** requests structured usage through Claude Code's experimental [get_usage control message](https://github.com/anthropics/claude-code/issues/93107). Some versions or plans return no windows in a fresh process. In that case the extension checks the signed-in account’s usage cache in `~/.claude.json`, the optional status-line file and recent, explicit plan rejections in Claude Code project logs.
- **Sakana Code** reads the same [usage endpoint](https://github.com/SakanaAI/SakanaCode/blob/main/core/src/providers.rs) as the CLI's `/usage` command. Run `sakana login` and allow Keychain access if macOS asks when Raycast first refreshes. The extension also accepts `SAKANA_API_KEY` from Raycast's environment or the credentials file used by source builds, honoring `SAKANA_HOME`. It sends the key only to `https://api.sakana.ai/v1/usage`.
- Each log fallback examines at most the last 256 KiB of each of eight recent JSONL files. No conversation text is saved or transmitted. Local fallback records can refer to the prior account after a sign-in change. For an authoritative check, use the provider links in the action panel.

## Optional Claude Code integration

If Claude shows **No data** even after signing in, enable the [Claude Code status line](https://code.claude.com/docs/en/statusline) in this directory.

```sh
npm run claude:connect
```

Restart Claude Code, use it normally until the first response with quota information, then refresh the widget. The status line shows the remaining 5-hour and 7-day percentages. The script stores only a timestamp, percentages and reset times in `~/.claude/raycast-usage.json`. It honors `CLAUDE_CONFIG_DIR`. It refuses to replace a different status line. If you already have one, pipe a copy of its original JSON input to `node /absolute/path/to/scripts/claude-status.mjs` and discard that script's stdout.

The installed command uses absolute paths. Before moving the project or changing Node installations, remove the integration using `npm run claude:disconnect`. This removes only the matching entry in Claude Code settings.

## Development

To install a build without `npm run dev`, run `npm run build`, choose this directory with **Import Extension** in Raycast, then open **Install.command**.

`npm test` runs the tests using Node's built-in TypeScript support without installing dependencies. With development dependencies installed, run `npm run typecheck` and `npm run build`. Run `npm run dev` to update a local Raycast development installation.

[Raycast widget guide](https://manual.raycast.com/widgets) · [Widgets API](https://developers.raycast.com/api-reference/widget)

## License

[MIT](LICENSE). This is an unofficial project, not affiliated with Anthropic, OpenAI, Sakana AI or Raycast. The Claude and Codex icons are not part of this repository. The widget reads them from the local Raycast app and uses built-in Raycast icons if they are missing.

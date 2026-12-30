import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { reviewCommits } from "./lib/commit-review.ts";
import { type Notify, warnOnEdits } from "./lib/edit-warnings.ts";

// The checks of Claude Code's security-guidance plugin: pattern warnings on edits, and a review of
// every new commit, here with the model of the current session.
export default function (pi: ExtensionAPI) {
  const notify: Notify = (ctx, message, level) => ctx.ui.notify(message, level);
  reviewCommits(pi, {
    pi: [process.execPath, process.argv[1]],
    wholeSession: false,
    model: ctx => ctx.model && `${ctx.model.provider}/${ctx.model.id}`,
    deliver: content => pi.sendMessage({ customType: "security-review", content, display: true }, { deliverAs: "followUp", triggerTurn: true }),
    notify,
  });
  warnOnEdits(pi, notify);
}

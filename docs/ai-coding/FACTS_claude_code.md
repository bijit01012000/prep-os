# Claude Code: interview fact sheet

Verified against official docs on 2026-11-28. Each item is marked **VERIFIED** (doc URL given) or **UNCERTAIN** (not confirmed in the docs I could read; check `claude --help` or `/help` in your build). Docs root: https://code.claude.com/docs/en/

Legend: doc URLs are the pages the item came from. "CLI ref" = https://code.claude.com/docs/en/cli-reference.md

---

## 1. Starting a session and headless `-p`

- **VERIFIED** `claude` starts interactive; `claude "query"` starts with an initial prompt; `claude -p "query"` runs one query and exits. Source: CLI ref, https://code.claude.com/docs/en/headless.md
- **VERIFIED** Piped input: `cat build-error.txt | claude -p "explain the root cause"`. Piped stdin is capped at 10MB. Source: headless.md
- **VERIFIED** Continue / resume: `claude -c` (most recent in cwd), `claude -c -p "query"`, `claude -r "<session>" "query"`, `--fork-session` to branch. Source: CLI ref
- **VERIFIED** Output: `--output-format text|json|stream-json`; `--json-schema '<schema>'` (with `json`) for validated output in `structured_output`; `--max-turns N`; `--max-budget-usd N`. Source: headless.md, CLI ref
- **VERIFIED** `--allowedTools "Read,Edit,Bash"` pre-approves tools. Rule syntax works here, e.g. `--allowedTools "Bash(git diff *),Bash(git commit *)"`. Source: headless.md
- **VERIFIED** `--bare`: skips auto-discovery of hooks, skills, subagents, plugins, MCP servers, auto memory, and CLAUDE.md. It is documented as the recommended mode for scripts and SDK calls. It never reads OAuth/keychain credentials, so set `ANTHROPIC_API_KEY`. Source: headless.md#start-faster-with-bare-mode
- **VERIFIED** Exit code is 0 on success and non-zero on failure. Source: headless.md
- **VERIFIED** `-p` with no permission mode starts in Manual (`default`) from v2.1.302, and calls that need approval are denied unless allowed. Source: https://code.claude.com/docs/en/permission-modes.md

## 2. Plan mode

- **VERIFIED** Enter: press `Shift+Tab` until the status bar shows plan mode; prefix one prompt with `/plan` (e.g. `/plan fix the auth bug`); or start with `claude --permission-mode plan`. Source: https://code.claude.com/docs/en/permission-modes.md
- **VERIFIED** Exit: with no approval prompt open, press `Shift+Tab` again. At the plan-approval prompt, press `Esc` first. Pressing `Shift+Tab` there approves the plan. Source: permission-modes.md
- **VERIFIED** When a plan finishes, options are: "Yes, and use auto mode", "Yes, manually approve edits", "No, keep planning". `Ctrl+G` opens the plan in your editor before approval. Source: permission-modes.md
- **VERIFIED** In plan mode, edits are blocked until you approve a plan. Read-only exploration still runs. Source: permission-modes.md

## 3. Permission modes

- **VERIFIED** Config values (UI label in parentheses): `default` (Manual; CLI also accepts `manual`), `acceptEdits` (Edit automatically), `plan` (Plan), `auto` (Auto), `dontAsk`, `bypassPermissions` (Bypass permissions). Source: https://code.claude.com/docs/en/permission-modes.md
- **VERIFIED** `Shift+Tab` cycle: `auto` -> `default` -> `acceptEdits` -> `plan` -> `auto`. `auto` appears only when available. `bypassPermissions` appears only if enabled at launch. `dontAsk` is not in the cycle. Source: permission-modes.md
- **VERIFIED** `default` asks for file edits, shell commands, and network access. File reads inside working directories are free. `acceptEdits` also auto-approves file edits and common fs commands (`mkdir`, `touch`, `mv`, `cp`, `sed`, `rm`). `dontAsk` denies anything that would prompt. Source: permission-modes.md
- **VERIFIED** Deny rules block in every mode, including `bypassPermissions`. Source: permission-modes.md
- **VERIFIED** `bypassPermissions` cannot be entered mid-session unless the session started with it enabled (`--permission-mode bypassPermissions` or `--dangerously-skip-permissions`). Not for use outside isolated containers/VMs. Source: permission-modes.md
- **VERIFIED** `"auto"` in `.claude/settings.json` or `.claude/settings.local.json` is ignored. Put it in `~/.claude/settings.json`. Source: permission-modes.md

## 4. Allow / ask / deny rules

- **VERIFIED** Evaluation order: **deny, then ask, then allow**. The first match wins, and specificity does not change the order. A broad `Bash(aws *)` deny blocks `Bash(aws s3 ls)` even if that is allowed. Source: https://code.claude.com/docs/en/permissions.md
- **VERIFIED** Settings shape: `"permissions": { "allow": [...], "ask": [...], "deny": [...] }`. Specifiers: `Bash(npm run build)`, `Bash(npm run *)`, `Read(./.env)`, `Read(./secrets/**)`, `WebFetch(domain:example.com)`. Source: permissions.md
- **VERIFIED** The space before a trailing `*` matters. `Bash(ls *)` matches `ls -la` but not `lsof`. `Bash(ls*)` matches `lsof`. Source: permissions.md#wildcard-patterns
- **VERIFIED** Caveat: Bash prefix rules are fragile. `Bash(curl http://github.com/ *)` does not stop variants. A deny such as `Bash(curl *)` misses `/usr/bin/curl` and `sh -c 'curl ...'`. Source: permissions.md
- **VERIFIED** Compound commands are split on `&&`, `||`, `;`, `|`, `&`, and newlines. An allow rule like `Bash(safe-cmd *)` does not approve `safe-cmd && other-cmd`. Source: permissions.md#compound-commands
- **VERIFIED** What needs approval by default: reads inside the working directories do not. Bash (except a built-in read-only set) does. File edits do. WebFetch and WebSearch do, with exceptions. Source: https://code.claude.com/docs/en/permissions.md
- **VERIFIED** "Yes, and don't ask again" saves the rule to `.claude/settings.local.json` at the repository root. Source: permissions.md
- **VERIFIED** `Edit(...)` rules cover built-in edit tools. A `Read(path)` deny also blocks Edit/Write on that path. Source: permissions.md#read-and-edit
- **UNCERTAIN** The exact key that accepts or rejects a proposed edit in the prompt. The docs describe Yes/No options, and `Tab` adds a comment. Check the prompt on screen.

## 5. Slash commands that exist

All names below are VERIFIED at https://code.claude.com/docs/en/commands.md unless noted.

- `/clear [name]`: new conversation with empty context. Pass a name to label the old one in `/resume`.
- `/compact [instructions]`: summarize the conversation to free context. Example: `/compact focus on the auth bug fix`.
- `/context [all]`: colored grid of context usage, with suggestions.
- `/memory`: edit CLAUDE.md files, toggle auto memory, view auto memory entries.
- `/init`: create a CLAUDE.md. Set `CLAUDE_CODE_NEW_INIT=1` for an interactive flow that also covers skills, hooks, and memory.
- `/model [model]`: switch model and save as the default for new sessions. Left/right arrows adjust effort.
- `/usage`: session cost, plan limits, and activity. `/cost` is an **alias** for `/usage`.
- `/rewind`: rewind conversation and/or code. Aliases `/checkpoint` and `/undo`.
- `/branch [name]`: branch the current conversation to try another direction.
- `/resume [session]`: resume by ID or name, or open the picker.
- `/permissions`: view and edit allow, ask, and deny rules.
- `/hooks`: view hook configuration.
- `/plan [description]`: enter plan mode from the prompt.
- `/btw [question]`: side question that does not enter the conversation.
- `/review [...]`: **alias of `/code-review`**. `/code-review` is a bundled skill that reviews the current diff, a PR number, a branch, or a path.
- `/security-review`: analyzes the branch diff against origin's default branch for security issues. Needs an `origin` remote.
- `/ultrareview [PR or branch]`: deep multi-agent review in a cloud sandbox. Needs a claude.ai sign-in.
- `/batch <instruction>`: bundled skill for large parallel changes, 5 to 30 units, each in its own worktree.
- `/loop [interval] [prompt]`: bundled skill for repeated prompts while the session is open.
- `/effort`, `/config`, `/status`, `/tasks`, `/agents`, `/add-dir`, `/mcp`, `/doctor`, `/insights`: listed in the commands page. Not all were individually checked.

## 6. CLAUDE.md

- **VERIFIED** Locations: `./CLAUDE.md` or `./.claude/CLAUDE.md` (project, commit it); `./CLAUDE.local.md` (personal, add to `.gitignore`); `~/.claude/CLAUDE.md` (all projects); managed policy (org-wide). Source: https://code.claude.com/docs/en/memory.md
- **VERIFIED** Loading: files in the working directory and every ancestor load at launch and are concatenated (not overridden). Files in subdirectories load on demand, when Claude reads or edits a file there. Source: memory.md#how-claude-md-files-load
- **VERIFIED** Size: target under 200 lines per file. Longer files use more context and reduce adherence. Source: memory.md
- **VERIFIED** Imports: `@path/to/file` anywhere in CLAUDE.md. Relative paths resolve from the importing file. Recursion is limited to 4 hops. Backticks keep the text literal. Source: memory.md#import-additional-files
- **VERIFIED** `.claude/rules/*.md` holds modular rules. Rules without `paths:` load at launch with the same priority as `.claude/CLAUDE.md`. Rules with `paths:` frontmatter (a YAML list or glob) load only when Claude works on matching files. Source: memory.md#organize-rules-with-claude/rules/
- **VERIFIED** `/compact` re-reads the project-root CLAUDE.md from disk. Path-scoped rules and nested CLAUDE.md files are summarized away and reload only when triggered again. Source: https://code.claude.com/docs/en/context-window.md#what-survives-compaction
- **VERIFIED** `AGENTS.md` is read only when no `CLAUDE.md`, `.claude/CLAUDE.md`, or `CLAUDE.local.md` exists in the working directory or above it. Any one of those makes Claude skip `AGENTS.md`. Source: memory.md#agents-md

## 7. Auto memory

- **VERIFIED** Claude writes its own notes to `~/.claude/projects/<project>/memory/`. Worktrees of one repo share the directory. Source: https://code.claude.com/docs/en/memory.md#auto-memory
- **VERIFIED** The first 200 lines or 25KB of `MEMORY.md` load at session start. Topic files hold details. Source: memory.md#how-it-works
- **VERIFIED** Toggle with `/memory`. Relocate with `autoMemoryDirectory` in settings. Source: memory.md

## 8. Skills

- **VERIFIED** A skill is a directory with `SKILL.md`: YAML frontmatter between `---` markers, then instructions. Source: https://code.claude.com/docs/en/skills.md
- **VERIFIED** Locations: `~/.claude/skills/<name>/SKILL.md` (personal), `.claude/skills/<name>/SKILL.md` (project, commit to share), `<plugin>/skills/<name>/SKILL.md` (plugin, invoked as `/plugin:skill`). Enterprise overrides personal, and personal overrides project. Source: skills.md#where-skills-live
- **VERIFIED** Frontmatter: `name`, `description` (recommended; first 1,536 chars are used), `when_to_use`, `disable-model-invocation`, `user-invocable`, `allowed-tools`, `context: fork`, `agent`, `model`, `paths`, and others. Source: skills.md#frontmatter-fields
- **VERIFIED** Invoke by typing `/skill-name args` or let Claude load it from its description. Use `$ARGUMENTS` or `$0`/`$1` for arguments. Source: skills.md#how-skills-are-invoked
- **VERIFIED** `context: fork` runs the skill in a subagent that does NOT see conversation history, so the body must be self-contained. Source: skills.md#running-in-a-subagent-context-fork
- **VERIFIED** Keep `SKILL.md` under 500 lines. Put detail in supporting files and reference them. Source: skills.md#supporting-files
- **VERIFIED** `disable-model-invocation: true` makes a skill user-only. `user-invocable: false` makes it Claude-only. Source: skills.md

## 9. Subagents

- **VERIFIED** Definition: Markdown with frontmatter in `.claude/agents/*.md` (project) or `~/.claude/agents/*.md` (user). Only `name` and `description` are required. The body is the system prompt. Source: https://code.claude.com/docs/en/sub-agents.md
- **VERIFIED** Useful frontmatter: `tools` (allowlist), `disallowedTools`, `model` (`sonnet`, `opus`, `haiku`, `inherit`, or a full ID), `permissionMode`, `maxTurns`, `skills`, `hooks`, `isolation: worktree`. Source: sub-agents.md#file-format-and-frontmatter
- **VERIFIED** Invoke automatically by description, by naming it in the prompt ("use the test-runner subagent to..."), with `@"name (agent)"`, or for the whole session with `claude --agent <name>`. Source: sub-agents.md#how-theyre-invoked
- **VERIFIED** Built-ins: `Explore` (read-only search), `Plan` (read-only research for plan mode), `general-purpose`. Source: sub-agents.md#built-in-subagents
- **VERIFIED** Each subagent has its own context window. Only its final summary returns to your session. Its requests still count toward usage. Source: sub-agents.md#context-and-isolation
- **VERIFIED** Use for high-volume side work (test runs, log reads, research) and for enforced tool limits. Not for quick back-and-forth edits. Source: sub-agents.md#when-theyre-useful

## 10. Hooks

- **VERIFIED** Config lives in `settings.json` (`~/.claude/settings.json`, `.claude/settings.json`, `.claude/settings.local.json`). Nesting: event -> matcher group -> `hooks` array -> handler. Source: https://code.claude.com/docs/en/hooks.md
- **VERIFIED** Events include `PreToolUse`, `PostToolUse`, `PostToolUseFailure`, `PermissionRequest`, `UserPromptSubmit`, `SessionStart`, `SessionEnd`, `Stop`, `SubagentStart`, `SubagentStop`, `PreCompact`, `PostCompact`, `Notification`. Source: hooks.md
- **VERIFIED** Matcher: `"Bash"`, `"Edit|Write"`, or `"mcp__memory__.*"` (regex). Use `""` or `"*"` for all. Source: hooks.md#matcher-syntax
- **VERIFIED** Block a tool call either with exit code 2 (stderr goes to Claude) or with stdout JSON `{"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny", "permissionDecisionReason": "..."}}`. A hook can deny but cannot approve by staying silent. Source: hooks.md#blocking-a-tool-call
- **VERIFIED** Stdin JSON includes `session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, and for tool events `tool_name`, `tool_input`, `tool_use_id`. For Edit/Write the path is `tool_input.file_path`. Source: hooks.md#stdin-json-fields and https://code.claude.com/docs/en/permissions.md
- **VERIFIED** Example, block edits outside `src/` (`.claude/settings.json`):
  ```json
  {
    "hooks": {
      "PreToolUse": [
        { "matcher": "Edit|Write",
          "hooks": [ { "type": "command", "command": "\"$CLAUDE_PROJECT_DIR\"/.claude/hooks/block-outside-src.sh" } ] }
      ]
    }
  }
  ```
  Script (`block-outside-src.sh`, chmod +x). Note: `cwd` is used so the script does not depend on an env var:
  ```bash
  #!/bin/bash
  root=$(jq -r '.cwd')
  file=$(jq -r '.tool_input.file_path // empty')
  case "$file" in
    "$root"/src/*) exit 0 ;;
    *) echo "Blocked: edits are allowed only under src/" >&2; exit 2 ;;
  esac
  ```
  Caveat: `file_path` is assumed absolute here. Confirm with `--debug`. Also, `"$CLAUDE_PROJECT_DIR"` is used in the docs' command path (hooks.md, worktrees.md); whether it is exported to the script's environment is **UNCERTAIN**, so the script above uses `cwd` instead.
- **VERIFIED** Run tests after an edit: a `PostToolUse` hook with `"matcher": "Edit|Write"` and a `command` such as `./mvnw -q test` (Java/Spring) or `npm test`. It fires after the edit, so it cannot prevent the edit. Source: hooks.md, hooks-guide.md (https://code.claude.com/docs/en/hooks-guide.md)
- **UNCERTAIN** Whether `PostToolUse` exit code 2 feeds stderr back to Claude. Check the hooks reference.
- **VERIFIED** `/hooks` shows the active hooks. Source: commands.md

## 11. MCP basics

- **VERIFIED** Add HTTP: `claude mcp add --transport http <name> <url>`. Add stdio: `claude mcp add --transport stdio <name> -- <command> [args]`. Env var: `--env KEY=value` before the name. Source: https://code.claude.com/docs/en/mcp.md
- **VERIFIED** Scopes via `--scope`: `local` (default, this project, private, in `~/.claude.json`), `project` (writes `.mcp.json`, shared), `user` (all projects). Source: mcp.md
- **VERIFIED** `.mcp.json` format: `{"mcpServers": {"name": {"type": "http", "url": "..."}}}`. Values can use `${VAR}` or `${VAR:-default}`. Source: mcp.md
- **VERIFIED** Status: `/mcp` in session, `claude mcp list`, `claude mcp get <name>`. Project servers need approval in interactive sessions. `-p` runs load them without asking. Source: mcp.md
- **VERIFIED** `--transport sse` is deprecated. Use HTTP. Source: mcp.md

## 12. Checkpoints, rewind, undo

- **VERIFIED** Open with `/rewind` (or `/undo`), or press `Esc` twice when the input is empty. Source: https://code.claude.com/docs/en/checkpointing.md
- **VERIFIED** Options: restore code and conversation; restore conversation; restore code; summarize from here; summarize up to here. Source: checkpointing.md#rewind-and-summarize
- **VERIFIED** A checkpoint is created before each prompt that starts a turn. The 100 most recent snapshots are kept per session. Snapshots are swept about 30 days after last use (`cleanupPeriodDays`). Source: checkpointing.md
- **VERIFIED** NOT undone by `/rewind`: file changes made by Bash commands after Claude's edits; edits made by subagents (except a foreground `context: fork` skill); changes made outside Claude Code or by other sessions; symlinked and hard-linked files. Use git for these. Source: checkpointing.md#limitations
- **VERIFIED** Checkpoints are not a replacement for version control. Source: checkpointing.md#not-a-replacement-for-version-control

## 13. Referencing files, shell, queueing, interrupting

- **VERIFIED** `@` triggers file path autocomplete. `Tab` accepts. Source: https://code.claude.com/docs/en/interactive-mode.md
- **VERIFIED** `!` at the start of a prompt runs a shell command, adds its output to the session, and has Claude respond. Source: interactive-mode.md#shell-mode-with-prefix
- **VERIFIED** `Enter` while Claude is working queues the message. Ctrl+Enter (or Ctrl+X Ctrl+S) sends queued messages now. Source: interactive-mode.md#queue-messages-while-claude-works
- **VERIFIED** `Esc` interrupts the current response or tool call mid-turn, keeps work so far, and sends queued messages next. Source: interactive-mode.md
- **VERIFIED** `Ctrl+C` interrupts a running operation. With nothing running, the first press clears input and a second press exits. Source: interactive-mode.md

## 14. Keyboard shortcuts for a live interview

- **VERIFIED** `Shift+Tab`: cycle permission modes. Source: interactive-mode.md
- **VERIFIED** `Esc`: interrupt. `Esc` `Esc`: rewind menu (or clears input if text is present). Source: interactive-mode.md, checkpointing.md
- **VERIFIED** `Ctrl+R`: reverse search of command history. `Ctrl+G` (or `Ctrl+X Ctrl+E`): edit prompt in your text editor. `Ctrl+O`: transcript viewer (detailed tool calls). `Ctrl+B`: background running tasks. `Ctrl+T`: toggle the task checklist. Source: interactive-mode.md
- **VERIFIED** `Ctrl+V` (macOS: `Cmd+V` in iTerm2) pastes an image. Source: interactive-mode.md
- **VERIFIED** macOS `Option+P` switches model; `Option+T` toggles extended thinking; `Option+O` toggles fast mode. Option-key shortcuts need Option set as Meta on some terminals. Source: interactive-mode.md, https://code.claude.com/docs/en/terminal-config.md
- **VERIFIED** Multi-line input and other keys: see the "Keyboard shortcuts" table at interactive-mode.md. Check it before the interview.

## 15. Git workflow and worktrees

- **VERIFIED** `claude --worktree <name>` (or `-w <name>`) starts Claude in `<repo>/.claude/worktrees/<name>/` on branch `worktree-<name>`. With no name, a name is generated. Source: https://code.claude.com/docs/en/worktrees.md
- **VERIFIED** `.worktreeinclude` (gitignore syntax) copies gitignored files such as `.env` into new worktrees. Add `.claude/worktrees/` to `.gitignore`. Source: worktrees.md#copy-gitignored-files-into-worktrees
- **VERIFIED** An unnamed clean worktree is removed on exit. A worktree with changes is kept or removed by your choice. Source: worktrees.md#clean-up-worktrees
- **VERIFIED** `claude --worktree "#1234"` branches from a GitHub PR. Source: worktrees.md#branch-from-a-pull-request
- **VERIFIED** Parallel sessions: one worktree per session. Subagents can use `isolation: worktree`. Source: worktrees.md
- **VERIFIED** Typical git prompts: "explore, plan, then code, then commit" (best practices). Source: https://code.claude.com/docs/en/best-practices.md
- **VERIFIED** Headless commit with scoped tools, e.g. `claude -p "Create an appropriate commit" --allowedTools "Bash(git diff *),Bash(git status *),Bash(git commit *)"`. Source: headless.md#create-a-commit

## 16. GitHub Actions and PR review

- **VERIFIED** Run `/install-github-app` in Claude Code for quick setup (github.com only). Manual setup: install the Claude GitHub App, add `ANTHROPIC_API_KEY` or `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`), add a workflow using `anthropics/claude-code-action@v1`. Source: https://code.claude.com/docs/en/github-actions.md
- **VERIFIED** Interactive mode: tag `@claude` in an issue or PR comment. Automation mode: set a `prompt` input. Inputs: `anthropic_api_key`, `prompt`, `claude_args` (CLI flags such as `--max-turns`, `--model`, `--allowedTools`). Source: github-actions.md
- **VERIFIED** Code Review (managed, automatic PR review): Team and Enterprise plans, GitHub repos, turned on by an Owner. Review levels: Quick, Standard (default), Deep. Source: https://code.claude.com/docs/en/code-review.md
- **VERIFIED** `/code-review` runs locally on any plan. `/ultrareview` runs in the cloud. Source: code-review.md#compare-ways-to-get-a-review
- **VERIFIED** Actions runs consume GitHub Actions minutes and API tokens. Source: github-actions.md#manage-costs

## 17. Context-window management

- **VERIFIED** Context holds instructions, files read, responses, and tool output. It fills during a session. Autocompact runs automatically near the limit. `/autocompact <tokens>` sets the window. Source: https://code.claude.com/docs/en/context-window.md
- **VERIFIED** 1M-token window is available on Opus 4.6+, Sonnet 4.6+, Haiku 5.5, and Fable models. Source: context-window.md#when-your-context-fills-up
- **VERIFIED** Practices: `/clear` between unrelated tasks; `/compact <focus>` before a new long task; `/rewind` then "Summarize from here" for a verbose middle section; delegate large reads to subagents; keep CLAUDE.md under 200 lines; course-correct early with `Esc`. Source: context-window.md, best-practices.md, costs.md#reduce-token-usage
- **VERIFIED** Best-practice guidance: give Claude a check it can run (tests, screenshots, expected output). Claude "said it was done and it wasn't quite" when it could not verify its work. Source: https://code.claude.com/docs/en/best-practices.md
- **VERIFIED** `/usage` shows cost and plan limits. `/context` shows what fills the window. `/cost` is an alias of `/usage`. The Session dollar figure is an API estimate, not billing for Pro/Max/Ultra subscribers. Source: https://code.claude.com/docs/en/costs.md

## 18. Limitations and failure modes

- **VERIFIED** Claude builds something different from the mental model when it cannot see the context. Fix: put facts in CLAUDE.md and give it a verification step. Source: best-practices.md
- **VERIFIED** Long sessions bloat context and cost. Stale context crowds out files you need next. Source: context-window.md, costs.md
- **VERIFIED** Permission and rule gaps: Bash prefix rules can be bypassed by path or wrapper variants. Source: permissions.md
- **VERIFIED** Rewind is not full undo (see section 12). Source: checkpointing.md
- **VERIFIED** Path-scoped rules and nested CLAUDE.md can be lost on compaction. Source: context-window.md
- **UNCERTAIN** Hallucinated APIs, over-eager edits, and context drift. These are common LLM failure modes, but I did not find a doc page that names them. Treat them as practical experience, not doc claims. Mitigate with tests, small diffs, and reviewing edits.

---

## Things that contradict common assumptions

1. `/cost` is an alias of `/usage`. The "Session" figure is not billing for subscribers. (costs.md)
2. `claude -p` no longer auto-approves everything. From v2.1.302 it starts in Manual and denies calls that need approval unless allowed. (permission-modes.md)
3. `--bare` is more than a speed flag. It also drops CLAUDE.md, memory, hooks, skills, and MCP servers, and it ignores your subscription login, so you need `ANTHROPIC_API_KEY`. (headless.md)
4. Deny beats allow in all cases. A narrow allow cannot carve an exception out of a broad deny. (permissions.md)
5. Rewind does not revert Bash side effects or subagent edits. Use git. (checkpointing.md)
6. `AGENTS.md` is ignored if any `CLAUDE.md` or `CLAUDE.local.md` sits in the directory tree. (memory.md)
7. Hooks can block a call but cannot approve one by staying silent. (hooks.md)
8. `"auto"` in project settings is ignored. (permission-modes.md)

## Items to check before the interview

- **You:** run `claude --help` and `/help` in your build, since some flags here are newer than most docs.
- **You:** run `/permissions` and `/memory` once to see your real rules and loaded CLAUDE.md files.
- **You:** confirm `Esc`/`Esc` rewind and `Shift+Tab` work in your terminal (Option-as-Meta setting for macOS shortcuts).

Source index: https://code.claude.com/docs/en/cli-reference.md · https://code.claude.com/docs/en/permission-modes.md · https://code.claude.com/docs/en/permissions.md · https://code.claude.com/docs/en/memory.md · https://code.claude.com/docs/en/skills.md · https://code.claude.com/docs/en/sub-agents.md · https://code.claude.com/docs/en/hooks.md · https://code.claude.com/docs/en/hooks-guide.md · https://code.claude.com/docs/en/checkpointing.md · https://code.claude.com/docs/en/commands.md · https://code.claude.com/docs/en/interactive-mode.md · https://code.claude.com/docs/en/context-window.md · https://code.claude.com/docs/en/best-practices.md · https://code.claude.com/docs/en/headless.md · https://code.claude.com/docs/en/worktrees.md · https://code.claude.com/docs/en/github-actions.md · https://code.claude.com/docs/en/code-review.md · https://code.claude.com/docs/en/costs.md · https://code.claude.com/docs/en/mcp.md

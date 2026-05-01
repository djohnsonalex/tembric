# 0010 Studio UX Refinement

## Status

Accepted

## Date

2026-04-30

## Context

The first studio baseline proved the local authoring, playground, publish, and deploy loop, but the UI had drifted toward separate project, editor, playground, and runtime destinations. The right context rail also repeated state that is more useful near the prompt being edited or in the deploy surface.

The V1 product frame remains record -> test -> promote -> execute for solo builders and product engineers. The fastest first-run path should be opening a runnable demo, editing a prompt, running it locally, and seeing what is saved, live locally, and deployed.

## Decision

Adopt the studio UX refinement spec dated 2026-04-30:

- use a Welcome screen only when no project is open
- copy the demo project into the default projects directory for Try the demo
- replace the standalone Project home destination with a project switcher
- merge Workspace, editor, and playground into one Prompts screen
- replace the right context rail with compact release status chips and screen-local status
- rename Release & runtime to Deploy and reduce it to Local runtime and Remote runtime cards
- keep provider keys environment-variable-only, with inline `.env` guidance where missing
- remember the last five projects in local browser state only

## Consequences

The design system now describes a two-region app shell: sidebar plus main workspace. Release state is displayed through chips in prompt rows and prompt headers rather than a persistent right rail.

The project format, runtime API, and deploy bundle model are unchanged. The demo fixture is separate from the starter-project contract fixture so first-run UX can improve without weakening format tests.

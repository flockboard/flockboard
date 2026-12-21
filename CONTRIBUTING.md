# Contributing to Flockboard

Thanks for jumping in.

## Sign off your commits (DCO)

Every commit must carry a [Developer Certificate of Origin](https://developercertificate.org/) sign-off:

```
git commit -s -m "your message"
```

This adds `Signed-off-by: Your Name <you@example.com>`. PRs with unsigned commits can't be merged. Forgot? `git commit --amend -s` (or `git rebase --signoff main` for several commits).

## Build and test

Requires Node >= 22.5. From the repo root:

```
npm install
npm run build
npm test
```

## Changing a tool

[`docs/CONTRACT.md`](docs/CONTRACT.md) is the source of truth for tool names, inputs, outputs, errors and config. Change it first, in the same PR as the code, then update the skill (`plugin/skills/flock-protocol/SKILL.md`), `prompts/AGENTS.md` and the README if they mention what changed.

Tool responses are read by models: keep them plain and precise. Save the jokes for the README and the viewer.

## License

By contributing you agree your work is licensed under [Apache-2.0](LICENSE).

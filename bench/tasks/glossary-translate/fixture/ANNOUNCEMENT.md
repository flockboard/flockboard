# Harborline 4.0: Tidepool is here

Today we are releasing Harborline 4.0, the biggest update since we launched the free tier two years ago. The headline feature is Tidepool, a new way to see every run across your workspace in one place.

## Why we built Tidepool

Teams told us the same story again and again. A deployment fails at 2 a.m., the on-call engineer opens five tabs, and nobody can say which run changed what. Logs live in one tool, the dashboard in another, and the rollback button somewhere else entirely. Tidepool brings them together.

## What's new

- **One timeline per workspace.** Every run, from a quick test to a full production deployment, appears on a single timeline. Click a run to see its inputs, its logs and the people who approved it.
- **One-click rollback.** If a run goes wrong, you can start a rollback straight from the timeline. Harborline keeps the last ten successful runs ready, so a rollback usually finishes in under a minute.
- **A calmer dashboard.** The new dashboard shows only what needs attention: failed runs, pending approvals and alerts for whoever is on-call this week. Everything else is one click away.
- **Faster sync from the terminal.** `hbl sync` now uploads only the files that changed, so syncing a large workspace takes seconds instead of minutes.

## For on-call teams

We worked with on-call engineers at forty companies while building Tidepool. Their main request was simple: during an incident, show me the last good run and let me go back to it. That is exactly what the rollback flow does. Alerts on the dashboard now link straight to the run that triggered them.

## Pricing

Tidepool is included in every plan, including the free tier. Free tier workspaces keep thirty days of run history; paid plans keep a full year. Teams on the free tier will eventually be able to buy extra history without upgrading.

## What comes next

This release is a first step. We will eventually open the Tidepool timeline to third-party tools through a public API, and we plan to bring the same one-click rollback to database migrations. If you rely on `hbl sync` in CI, update the CLI to version 4.0 before Monday.

## Try it today

Harborline 4.0 is rolling out now. Open your workspace, choose Tidepool in the sidebar, and pick any run to get started. Questions? Our support team and community forum are ready to help.

# AGENTS.md

Suro is a shared-corkboard app for groups (flatmates, family, friends): lists, calendar, files, notes, and expenses. UI is localized in `ca`, `es`, `en`.

It's a pnpm monorepo:

- `packages/backend` — the **Convex** backend (schema, queries/mutations, auth, file storage, the `.ics` feed). The single source of truth and the shared API for both clients.
- `apps/web` — the Next.js App Router PWA (the main focus of this file).
- `apps/mobile` — the Expo (React Native) app.
- `packages/domain` — pure expense, recurrence, ordering, and aggregation rules shared by the backend and clients.
- `packages/design-tokens` — shared colors and typography.

See `docs/architecture.md` for feature placement, offline protocol changes, and query scaling.

Both clients talk to the same Convex deployment. There is no separate server or database.

## Stack

- **Backend**: Convex (`packages/backend/convex`), Convex Auth (`@convex-dev/auth`: Google + Apple + Resend email OTP; iOS uses native Sign in with Apple, web/Android the Apple OAuth flow which stays hidden until its env vars are set), Convex file storage. Schema in `convex/schema.ts`.
- **Web**: Next.js 16 App Router, React 19, TypeScript (strict), Tailwind v4, next-intl (`[locale]` routing).
- **Data flow**: reactive Convex (`useQuery`/`useMutation`) in client components; `fetchQuery`/`preloadQuery` in RSC. No ORM, no REST layer.
- **UI/state**: Radix UI + Tiptap (rich text), React Hook Form + Valibot/Zod, Zustand.
- **Tooling**: pnpm workspaces, Biome (format + lint), Vitest (jsdom for web, `convex-test` for backend), Husky + lint-staged.
- **Analytics**: PostHog for product analytics and surveys; GlitchTip via Sentry SDKs for anonymous production errors. See `docs/error-reporting.md` for build configuration.

Removed in the Convex cutover: Drizzle/Postgres, NextAuth, React Query, Uploadthing, Web Push, the Dexie offline layer. In-app unread activity and native push notifications run on Convex.

## Commands

Run from the repo root; most are workspace-filtered.

| Task                                     | Command                                                                                      |
| ---------------------------------------- | -------------------------------------------------------------------------------------------- |
| Web dev server                           | `pnpm dev` (= `pnpm --filter web dev`)                                                       |
| Web build / start                        | `pnpm build` / `pnpm start`                                                                  |
| Convex dev (watch + codegen)             | `pnpm --filter backend dev`                                                                  |
| Convex codegen (regen `api`/`dataModel`) | `pnpm --filter backend codegen`                                                              |
| Convex deploy                            | `pnpm --filter backend exec convex deploy`                                                   |
| Tests (all workspaces / one)             | `pnpm test` / `pnpm --filter web test`                                                       |
| Mobile builds (local, EAS)               | `pnpm --filter mobile build:android:release` / `build:android:preview` / `build:ios:release` |
| Lint + format check / fix                | `pnpm biome:check` / `pnpm biome:fix`                                                        |
| Typecheck (all workspaces)               | `pnpm typecheck`                                                                             |

After edits run `pnpm biome:fix && pnpm typecheck && pnpm test`. The Husky pre-commit hook runs the same gate across all workspaces — don't bypass it with `--no-verify`. Never apply Biome's **unsafe** fixes (`biome check --write --unsafe`); they can change behavior.

## Backend (`packages/backend/convex`)

- `schema.ts` — the tables (`users`, `projects`, `projectMembers`, `categories`, `events`, `lists`, `listItems`, `listTemplates`, `files`, `notes`, `pots`, `potMembers`, `spendings`, `secretSantas`, `secretSantaParticipants`, `secretSantaGiftIdeas`). Migrated rows carry a `legacyId` + `by_legacyId` index (dropped after cutover).
- `auth.ts` / `auth.config.ts` — Convex Auth (Google + Apple + Resend OTP); `afterUserCreatedOrUpdated` provisions the personal project on sign-up. `oauthProviders` tells the clients which optional providers are configured. `AppleNative.ts` is the iOS native Sign in with Apple provider (verifies the `expo-apple-authentication` identity token; the web redirect flow can't run in the app because Safari drops the OAuth state cookie on Apple's cross-site POST).
- One file per domain (`lists.ts`, `events.ts`, `expenses.ts`, `files.ts`, `projects.ts`, `users.ts`, …) exporting public `query`/`mutation` functions — these **are** the API. Shared helpers live under `convex/model/` (`auth` → `requireUserId`, `permissions` → `requireProjectMember`, …); gate every project-scoped function with one of them.
- `http.ts` — the public `.ics` calendar feed, gated by `projects.calendarToken` (distinct from `inviteToken`).
- `migrations.ts` — one-off Postgres→Convex upserts driven by `packages/backend/scripts/migrate.mjs`, gated by the `MIGRATION_SECRET` deployment env var (retain until operational cutover is confirmed, then remove together with `legacyId`, indexes, and the migration-only `postgres` dependency).
- After changing a function signature or the schema, run `pnpm --filter backend codegen` so the clients' generated `api`/`dataModel` types update. Never hand-edit `convex/_generated/`.

## Web layout (`apps/web/src/`)

- `app/[locale]/…` — App Router pages (the i18n segment is required). `app/api/` has only `health` now.
- `app/_data/*` — view types fed by `adaptX()` from Convex query results. List navigation uses `ListSummary`; item-bearing views use `ListDetail`.
- `lib/queries/*` — reactive hooks (`useProjectLists`, `useEvent`, `useEventFiles`, …) wrapping `useQuery` + the adapters.
- `lib/convex/server.ts` — RSC helpers: `getAuthToken`, `fetchMe`, server-side `fetchQuery`.
- `auth.ts` — `auth()` = cached `fetchMe()` → `toSession()`. `lib/session.ts` — the client `useSession()` shim over `useConvexAuth()` + `useMe()`.
- `proxy.ts` — Next middleware composing `convexAuthNextjsMiddleware` with next-intl locale handling.
- `providers/convex-client-provider.tsx` — the `ConvexReactClient` + `ConvexAuthNextjsProvider`. `app/_components/projects-provider/` owns the reactive `api.projects.listMineDetailed` subscription (skipped while signed out). Its selection context derives the current group from route identity, with an account-scoped saved preference off-route. `useProjects()` only reads that context.
- `components/` — shared UI; Radix primitives in `components/ui/`. `env.js` — env validated via `@t3-oss/env-nextjs` (now just `NEXT_PUBLIC_CONVEX_URL` + PostHog).

## Conventions

- Import alias `@/*` → `apps/web/src/*`; never relative `../../`. Clients import Convex types from `backend/convex/_generated/{api,dataModel}`; cast string ids `as Id<"table">` at call sites.
- Reads are reactive `useQuery` in client components; use `fetchQuery`/`preloadQuery` only where SSR matters. Gate any query that fires for signed-out users with `"skip"` until `useConvexAuth().isAuthenticated`.
- Project-scoped access is enforced **server-side** in the Convex function (`requireProjectMember`); don't reimplement auth in the client.
- Schema/field changes go in `packages/backend/convex/schema.ts` (+ `codegen`).
- Tests are colocated next to the code under test. All user-facing strings go through next-intl; new routes under `app/[locale]/`.
- Biome's Tailwind rules read the theme from `apps/web/src/styles/globals.css` (`tailwind.stylesheet` in `biome.json`). In mobile components, import the themed `Text` from `@/ui`. The UI module aliases React Native's `Text` as `NativeText`. Register new mobile text wrappers in the `noReactNativeRawText` rule's `skip` list.

## Dependency updates

`pnpm outdated -r` overstates what can move. Before bumping, check these couplings:

- **Expo SDK pins the native set.** `react-native`, `react-native-reanimated`, `-worklets`, `-screens`, `-safe-area-context`, `-gesture-handler`, `-webview`, `-svg`, `@react-native/metro-config`, `@babel/core`, `eslint` and mobile `typescript` move only with an Expo SDK upgrade. `cd apps/mobile && npx expo install --check` is the authority; `expo.install.exclude` in `apps/mobile/package.json` lists the deliberate deviations (`@sentry/react-native`, `react`, `react-dom`).
- **React stays on the minor React Native's renderer ships** (19.3.x for RN 0.88), pinned once for web and mobile in `pnpm-workspace.yaml`.
- **The three Sentry packages share one `@sentry/core`.** `error-reporting` pins the version `@sentry/react-native` depends on, and `apps/web` pins `@sentry/nextjs` to the same number. A mismatch fails the web typecheck.
- **Node stays on an even-numbered (LTS) major.** Expo SDK 58 and `isomorphic-dompurify` 4 exclude odd releases. Move `.node-version`, root `engines.node`, the `setup-node-pnpm` action default, the `Dockerfile` base image and the `node` pin in `apps/mobile/eas.json` together.
- Transitive advisories are pinned under `overrides` in `pnpm-workspace.yaml`, one comment per advisory. Use a caret range so a pin cannot cross a major. Run `pnpm audit` after any update.

## Changelog

`apps/web/CHANGELOG.md` is the curated, user-facing changelog — **not** a full history. With every commit, update it **only if** the change is an important fix or a user-facing change (new feature, visible behavior change, notable bugfix). Skip it for refactors, internal/infra changes, dependency bumps, tests, or docs.

When an entry is warranted:

- Add a typed bullet in **all three** locales (`ca`, `es`, `en`) — the build fails if a type or locale is malformed. Format: `- [feature|fix|improvement] <text>`.
- No em dashes (`—`) in entry text; use commas, colons, or separate sentences instead. (The `## [x.y.z] — date` heading separator is fine.)
- **Never** append to an existing version block. Always start a **new** `## [x.y.z] — YYYY-MM-DD` block at the top (newest first) and bump `package.json` `version` to match. Use a **patch** bump for minimal changes or a lone fix; use a **minor** bump otherwise. The topmost version is shown in-app and drives the "app updated" toast, so the version bump is what notifies users.
- **Bump `apps/mobile/store.config.json` `apple.version` in lockstep** with the root `package.json` version. It's plain JSON and can't read `package.json`, so forgetting it lets the two drift. EAS Metadata writes the App Store listing to whichever version `apple.version` names, so a stale value targets the wrong/old App Store version on the next iOS metadata push. The always-run CI `repo_quality_checks` job runs `pnpm check:metadata`, which fails the pipeline on a mismatch — so a forgotten bump shows up as a red pipeline rather than a silent miss.
- No manual codegen needed — `src/data/changelog.generated.ts` is regenerated from `apps/web/CHANGELOG.md` by the `pre*` hooks (`predev`/`prebuild`/`pretest`/`pretypecheck`). Run `pnpm changelog:generate` to preview.

## Git

Remote is **GitHub** (`github.com/rogerclotet/suro`). Use `gh pr create --base main` to open pull requests.

## Deploys

Data, auth, and storage all run on **Convex** — the web container is just the Next server (`node server.js`), with no migrate/seed step at start.

CI is split across focused workflows (so each Actions run stays a small graph):

| Workflow                                      | When                                                                                                                                                              |
| --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ci.yml` (**CI**)                             | Every PR / push to `main`: quality checks, web PR compile-check                                                                                                   |
| `deploy-web.yml`                              | Push to `main` when web/backend paths change → Docker image + Convex + SSH prod. Runs queue (`production-deploy` group), so the newest commit always deploys last |
| `release.yml` (**Release**)                   | Push to `main` that bumps the root version → GitHub release + EAS + store submit; also **Actions → Release → Run workflow** (skips the gate, `main` only)         |
| `play-listing.yml`                            | Push to `main` when Play listing text/images change                                                                                                               |
| `preview-deploy.yml` / `preview-teardown.yml` | Ephemeral PR previews (label / `/deploy-preview`)                                                                                                                 |
| `mobile-submit.yml`                           | Manual store re-submit for a prior build (no new EAS build)                                                                                                       |

Path filters live in `.github/actions/detect-path-changes` (and matching `on.push.paths` on deploy workflows): web image / `web_deploy_production` on `apps/web` + `packages/backend` + `packages/domain` + `packages/design-tokens` + root config; `backend_convex_deploy` on `packages/backend` + `packages/domain`, diffed against the last successful deploy so backend changes from a failed or superseded run still ship. Native mobile builds are **not** path-filtered — `release_gate` (`apps/mobile/scripts/should-build-native.mjs`) requires a root version bump and a matching top entry in `apps/web/CHANGELOG.md`, regardless of what else changed (the workflow only listens for pushes touching the root `package.json`, which every bump does). Backend-only and web-only changelog releases also produce mobile builds. `repo_quality_checks` (lint/typecheck/test) runs in CI and again inside each deploy workflow before shipping; the Next.js compile-check is `web_pr_build`, which builds only on web-affecting PRs. Decisions that depend only on the event (preview labels, comment text) go in a job-level `if:`, so irrelevant events skip without a runner.

- **Convex backend**: pushes to `main` that touch backend paths run `backend_convex_deploy` (`packages/backend` → `npx convex deploy`, authed by the `CONVEX_DEPLOY_KEY` CI variable). It runs **before** the web deploy (`web_deploy_production` hard-needs `web_docker_build_push` and optionally-needs `backend_convex_deploy`) so the new frontend always lands on an up-to-date backend. The Convex deployment's own env (Google/Apple/Resend/JWT, plus `MIGRATION_SECRET` during cutover) is set on Convex via `convex env set --prod`, not in CI. Two of those vars govern the web domains: `SITE_URL` (canonical origin for OAuth redirects and email/calendar links — set to `https://suroapp.cat`) and `ALLOWED_WEB_ORIGINS` (comma-separated allowlist of origins valid as OAuth redirect targets — set to `https://suroapp.cat,https://suro.clotet.dev,https://*.suro.clotet.dev` so login works on both domains and on previews). `ALLOWED_APP_SCHEMES` is the same allowlist for native deep links: it defaults to `suro` (the released app), so production needs nothing, while the **dev** deployment must set `suro,surodev,exp` for OAuth sign-in to return to the dev app variant and Expo Go. `EXPO_ACCESS_TOKEN` is optional: set it when enabling enhanced push security on the Expo project, and pushes are sent authenticated.
- **Prod web**: `apps/web/scripts/deploy.sh` SSHes into the host, pulls the CI-built image, and runs it via `docker compose` (root `compose.yaml`) as the `familia` container on the shared `familia-previews` network. Pangolin/Traefik reaches it by name at `http://familia:3000`; the deploy no longer writes any proxy config (routing is a one-time Pangolin setup — see below). The image bakes `NEXT_PUBLIC_CONVEX_URL` (prod) at build time. Manage it from SSH with bare `docker compose` commands (`ps`, `logs -f`, `pull && up -d`) — see the header of `compose.yaml`.
- **MR previews**: `scripts/deploy-preview.sh` boots `suro-mr-<iid>` at `https://mr-<iid>.<PREVIEW_DOMAIN>`, built against `NEXT_PUBLIC_CONVEX_URL_PREVIEW` so **all previews share the dev Convex deployment** — no per-MR database. Before building the image, each preview deploy pushes the PR's backend to that dev deployment (`npx convex deploy` with `CONVEX_DEPLOY_KEY_PREVIEW`, which must be a `dev:` key), so the frontend never runs against stale functions; two previews deployed close together overwrite each other's backend, and the last one wins. A local `npx convex dev` also pushes to the same deployment. Trigger a deploy from the PR itself (easiest): add the `deploy-preview` label, comment `/deploy-preview`, or push while the label is on (auto-redeploy). From a local checkout: `./scripts/trigger-preview-deploy.sh` (uses the current branch's PR). Fallback: Actions → **Preview deploy** → PR number (branch selection is ignored). Removing the `deploy-preview` label or merging a PR that still has it auto-runs **Preview teardown**; manual fallback: Actions → **Preview teardown** → PR number.
- **Mobile builds**: on `main`, when the release gate passes, **EAS cloud builds** run in the **Release** workflow (`mobile_eas_build_android` / `mobile_eas_build_ios`) in parallel — they build on Expo's infra (no Android/iOS toolchain on the runner), wait for each build to finish, download the store-ready `.aab`/`.ipa`, and then `mobile_play_store_submit` / `mobile_app_store_submit` publish them. **Android** goes to the Play **production** track at full rollout (`fastlane android release`). **iOS** runs `eas submit` (binary) → `eas metadata:push` (listing text from `store.config.json`) → `fastlane ios submit_for_review`, which waits for Apple to finish processing the build, attaches it, re-uploads screenshots when `store/apple/screenshots/**` changed in that push, and submits for review with `automatic_release` so approval ships it. That fastlane lane runs with `skip_binary_upload`, so it only talks to the App Store Connect API and needs no iTMSTransporter on the Linux runner. Play listing text/images push independently via the **Play listing** workflow whenever listing metadata paths change (same `play-console` concurrency group as the binary submit, so fastlane never overlaps). To force a full build+submit without a gate-passing push: Actions → **Release** → Run workflow (from `main`; optional `push_screenshots`). A separate **Mobile submit** workflow remains for re-submission of a specific already-built commit (`ios_skip_upload` retries just the metadata + review submission; `push_screenshots` forces a screenshot re-upload). Neither store needs a console visit — only their own review gates the release. The `production` profile auto-increments the remote version on every build, so each gated release bumps the build number. You can still build locally via the `build:*` scripts in `apps/mobile` — `pnpm --filter mobile build:android:preview` (dev-Convex `.apk`), `build:android:release` (store-ready `.aab`), `build:ios:release` (store-ready `.ipa`). Signing uses EAS-managed credentials (`eas login` / `EXPO_TOKEN`); public build env (`EXPO_PUBLIC_*`) is baked per profile in `apps/mobile/eas.json`. Store publishing (EAS Submit profiles, listing metadata for both stores, screenshots, console declarations) lives in `apps/mobile/store/` — see `apps/mobile/store/README.md`. See `apps/mobile/README.md` for build prerequisites.

A version bump on `main` (root `package.json`, in lockstep with the top `apps/web/CHANGELOG.md` entry) also runs the Release workflow's `github_release` → `scripts/publish-release.mjs`, which tags the commit `v<version>` and publishes a GitHub release with that changelog entry as its notes.

CI secrets to set (Settings → Secrets and variables → Actions): `CONVEX_DEPLOY_KEY` (prod deploy key), `CONVEX_DEPLOY_KEY_PREVIEW` (dev deployment deploy key, for previews), `NEXT_PUBLIC_CONVEX_URL` (prod), `NEXT_PUBLIC_CONVEX_URL_PREVIEW` (dev), `GHCR_PULL_TOKEN` (PAT with `read:packages` for production/preview deploy pulls), plus the existing PostHog + SSH vars. Mobile CI adds: `EXPO_TOKEN` (EAS access token), `PLAY_SERVICE_ACCOUNT_JSON` (the Play service-account key JSON), and `APP_STORE_CONNECT_API_KEY_KEY_ID` / `_ISSUER_ID` / `_KEY` (the last is the base64 `.p8`) for the iOS submit lane. Docker images are pushed to `ghcr.io/rogerclotet/suro` (uses the built-in `GITHUB_TOKEN`).

### Host prerequisites (one-time)

The deploy host must have:

- **Pangolin/Traefik** already running (cert resolver `letsencrypt`).
- **A shared Docker network** Traefik can reach — `familia-previews` by default. Create it and join Pangolin's `gerbil` (Traefik shares gerbil's network namespace) so it resolves containers by name:

  ```sh
  docker network create familia-previews
  docker network connect familia-previews gerbil
  ```
- **Prod routing for both domains.** Point Pangolin at the app either way: a Pangolin **local site** → `172.17.0.1:$WEB_PORT` (the host publish — the app must bind the bridge gateway, which `compose.yaml` does by default via `WEB_BIND`; matches the other services on this host); or straight to `http://familia:3000` over the shared network (a dashboard resource, or the file provider: `cp deploy/traefik/familia.yml "$TRAEFIK_ROUTES_DIR/familia.yml"`). Add a resource/route for **both** `suro.clotet.dev` and `suroapp.cat`.
  - The file provider also drives MR previews. To enable it: in `/srv/pangolin/config/traefik/traefik_config.yml` change `filename: /etc/traefik/dynamic_config.yml` to `directory: /etc/traefik/routes/` with `watch: true`, then `mkdir -p /srv/pangolin/config/traefik/routes`, move any existing `dynamic_config.yml` into it, and `docker compose -f /srv/pangolin/docker-compose.yml restart traefik`.
- **DNS + TLS**: `suroapp.cat` → server IP (Traefik fetches its cert on demand via `letsencrypt`), plus the existing wildcard `*.suro.clotet.dev` → server IP with a DNS-01 wildcard cert (still used by previews).
- **`$SSH_PROJECT_DIRECTORY`** exists on the host. The deploy `scp`s `compose.yaml` there on every run, so you don't manage it by hand — but for a manual first deploy, copy `compose.yaml` there yourself. Prod needs no other host config (set `WEB_PORT` / `WEB_BIND` in a `.env` there to control the host publish; it defaults to `172.17.0.1:3000`). For MR previews only, also add `deploy.env` there (gitignored — copy from `deploy.env.example`). The web container talks only to Convex — no Postgres or per-MR database.

## Don't

- Don't commit `.env`. Update `.env.example` **and** `src/env.js` together when adding a web var; backend secrets go on the Convex deployment via `convex env set`, not in the web env.
- Don't bypass Husky hooks, and never apply Biome's unsafe fixes.
- Don't introduce a second package manager, formatter, or test runner.
- Don't reintroduce Postgres/Drizzle/NextAuth/REST or read project data without the server-side membership gate — the app is Convex-only.

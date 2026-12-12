# Lunari

## Development

- Expo SDK 58 with Expo Router (routes in `src/app/`; non-route code outside it). Expo changes between SDKs: before using an Expo, Expo Router or EAS API, check the docs for this SDK (`https://docs.expo.dev/versions/v58.0.0/`, index at `https://docs.expo.dev/llms.txt`) instead of relying on memory.
- Add packages with `npx expo install <pkg>` so versions match the SDK.
- Run `npm run check` (typecheck, lint, tests) before declaring work done.
- Never create or edit `android/` or `ios/` by hand; configure native behaviour in `app.json` and config plugins.
- Android builds are local only for now (`npm run build:android`, i.e. `eas build --local`). Never start a cloud Expo build (`eas build` without `--local`): the free plan has 15 a month and the owner is saving them for launch.
- Brand values come from `src/theme/tokens.ts`, which must match `lunari_brand_pack/tokens/`.
- Match the visual layout, styling, and interaction behaviour of `docs/lunari-visual.html` on every screen (phone and desktop).
- Use the vocabulary in `docs/lunari-design.md` (Terms).

## Agent skills

### Issue tracker

Issues live in GitHub Issues for erroldee1984/lunari (via the `gh` CLI). See `docs/agents/issue-tracker.md`.

### Triage labels

Default vocabulary: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `CONTEXT.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

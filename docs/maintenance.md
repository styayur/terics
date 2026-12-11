# Maintenance Policy

Terics v1.0.0 is the **Long-term Stable Baseline**. It is in maintenance mode: the product scope is frozen and the project prioritizes correctness, data safety and a small maintenance surface over new features.

## Accepted changes

- Data-correctness fixes: ICS/RFC 5545 semantics, UID/RECURRENCE-ID integrity, recurrence, timezone, encoding, backup and recovery.
- Security fixes and dependency security updates.
- Browser compatibility fixes required by supported Chrome/Edge versions.
- Adaptations for a supported SIS page whose documented layout or API changed, with a new de-identified fixture and regression test.
- Blocking UX defects (data loss, inaccessible controls, export/handoff failures).
- Build, packaging and release maintenance that keeps the documented gates reproducible.

## Not accepted

- New product areas: accounts, cloud sync, collaboration, CalDAV server, AI features, a universal crawler, Google/other provider native sync.
- Unverified “future compatibility” claims or a formal LTS support term.
- Decorative version-only changes.

## Compatibility promises

- Existing workspace files (`/2`, and legacy `/1` read support) remain readable; migrations never overwrite the stored record when validation fails.
- Archived semester records are keyed by workspace identity; switching semesters saves the current one first and never silently overwrites another.
- Exported ICS preserves unknown properties and components that the editor does not interpret.
- A release does not move or rewrite published tags, replace uploaded assets silently, or delete audit evidence.

## Release and rollback

1. Run every gate in [testing.md](testing.md) for the exact head commit and record raw evidence under `docs/acceptance/<version>/`.
2. Merge through a pull request; keep a unique release commit.
3. Create an annotated tag and a stable GitHub Release; upload the Web, extension and Python assets plus `SHA256SUMS.txt`.
4. Deploy Pages, then run the live regression against the production URL.
5. If a release is defective, publish a new patch release with a forward fix. Do not force-push, move tags or silently replace assets. Keep the failed evidence and link the superseding run.

## Dependency updates

Dependabot proposes minor/patch updates twice a month; majors require an explicit compatibility review. Security updates are applied independently of the maintenance cadence. Lockfiles are committed and CI uses `npm ci`.

## Reporting

Use the repository issue templates. Security issues must follow [SECURITY.md](../SECURITY.md) instead of a public issue. There is no committed support SLA; fixes are scheduled by data-safety and security impact.

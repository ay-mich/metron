## Summary
- Describe what changed and why.

## Verification
- [ ] `npm run typecheck`
- [ ] `npm test`
- [ ] `npm run lint:unused`
- [ ] `npm audit --audit-level=high`
- [ ] If native code, permissions, or `app.json` changed: verified clean Android prebuild (`npm run prebuild -- --platform android --clean --no-install`), release manifest/signing invariants, and tested on an Android device or emulator.

## Screenshots (if UI changed)
- Confirm personal app names, package names, and usage data are redacted.

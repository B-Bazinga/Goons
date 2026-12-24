# Security

## Report a problem

Please don't describe a security problem in public. Use **Report a vulnerability** on the [Security page](https://github.com/B-Bazinga/Goons/security/advisories/new). Only the maintainers can read it.

Only the newest version gets fixes.

## What matters most

- **A way around the gate.** Any step a goon can take without `src/core/gate.ts` deciding about it first, or a text it reads that changes what the rules allow.
- **Secrets.** Any way for a goon, a page or a program to read keys, sign-ins or passwords. Goons locks its own with the Windows account (DPAPI).
- **The local address.** Goons listens on `127.0.0.1` only, and each window has a key. A website you visit must never be able to talk to it.
- **Previews.** A page a goon made runs in a locked frame without internet. It must not reach the rest of Goons, or any address.
- **The phone.** Only the paired Telegram account may give jobs or answer.
- **Downloads.** Programs of AI makers come from the makers only, and their checksums are compared before they run.

## What Goons does not promise

A command you allow runs with your own rights. The gate decides whether it starts, and does not watch what it does afterwards. Goons is not a sandbox.

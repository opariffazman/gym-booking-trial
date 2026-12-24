# gym-booking-trial

A trial to see whether EmDash on Cloudflare can host gym class booking. Not production code.

## What is here
- `plugins/gym-booking/` - native EmDash plugin: booking rules and three routes (create class, book, cancel)
- `src/pages/classes.astro` - member class-booking screen at `/classes`
- The rest is EmDash 1.8.0's `starter-cloudflare` template, with the plugin registered and resources renamed

## Run locally
    pnpm install
    pnpm build
    pnpm preview      # http://localhost:4321  (pnpm astro preview stop to stop)

Set up the admin at `/_emdash/admin/setup`. There is no screen for creating classes yet (see below).

## Deploy to Cloudflare
You need Node 22+, pnpm and a Cloudflare account. R2 must be enabled on the account.

    pnpm install
    pnpm exec cf auth login
    pnpm run deploy

Use `pnpm run deploy`, not `pnpm deploy` (a different, built-in pnpm command).

**Open `/_emdash/admin/setup` on the new address straight away.** Until setup is finished,
whoever opens it first can become the admin.

### Add test classes
Sign in as admin, open `/classes`, and run this in the browser's developer console:

    for (const [title, days] of [["Morning HIIT", 1], ["Evening Yoga", 2]])
      await fetch("/_emdash/api/plugins/gym-booking/classes-create", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-EmDash-Request": "1" },
        body: JSON.stringify({ title, coach: "Coach", capacity: 12,
          startsAt: new Date(Date.now() + days * 864e5).toISOString() }),
      });

### Check the CPU limit
Invite a member, then load `/classes`, book and cancel several times. In the Cloudflare dashboard,
open the `gym-booking-trial` Worker and look at CPU time in its metrics and logs.
The free plan allows 10 ms per request; requests over the limit fail with error 1102.

## Shortcuts to replace before real use
- Tables are created on first use instead of by migrations
- Time zone is fixed to Asia/Kuala_Lumpur
- No memberships, payments, waitlist, cancellation cutoff, staff roster or installable (PWA) setup
- Members have the EmDash Subscriber role, which can open the admin dashboard and read the media list

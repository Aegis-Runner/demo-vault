# Vault Ledger

A fictional demo application used as an AegisRunner testing target (no third-party IP).

## What it exercises

```
VAULT LEDGER — where the answer arrives later.

The fourth shape, and the one that breaks naive test generation hardest.
Meridian saves synchronously. Northwind computes. Sentinel authorises. Here,
an action SUCCEEDS AND THEN IS NOT DONE YET:

  ASYNC SETTLEMENT   a transfer is accepted as `pending` and only becomes
                     `posted` after the batch runs. Asserting the outcome
                     immediately after submitting reads the wrong thing, and
                     asserting too late misses the pending state entirely.
  DERIVED BALANCE    an account's balance is the sum of its posted entries.
                     Nobody types it. It must equal the ledger or the app is
                     lying about money.
  FILTERED VIEWS     the ledger paginates and filters. A filter that quietly
                     drops rows is invisible unless a test knows the total.

Faults:
  optimisticlie   the UI shows a transfer accepted that never enters the ledger
  neverposts      transfers stay pending forever; the batch silently skips them
  filterdrop      filtering by type omits rows that match
  balancedrift    the displayed balance ignores the newest posted entry
```

## Run

```sh
docker build -t demo-vault .
docker run -p 3000:3000 -e DEMO_RESET_TOKEN=changeme demo-vault
```

Fault injection is env-gated via `DEMO_BUGS` (comma-separated); healthy when empty. Reset via `POST /api/reset` with header `X-Reset-Token`.

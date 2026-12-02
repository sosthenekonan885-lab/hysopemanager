<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Allocate new receipt numbers only in the database order guard, never in a column sequence default as well; dual allocation skips every other number. Preserve issued numbers and legacy paper receipt handling.
- Test database numbering migrations with an isolated PGlite database using the actual migration SQL and guard function, so regression checks do not create fake receipts in production.
- Manual withdrawals accept a nullable existing receipt number without automatic order matching; never allocate a new receipt number from the withdrawal journal.
- Withdrawal payment reporting uses journal amounts once, resolving historical unknown methods only from matching payment amounts; exclude backing withdrawal payments from cash duplication and preserve unconfirmed delivery cash handling.
- Individual and professional deposits share the NewOrder form and existing order/payment flow, so billing changes do not introduce a competing receipt allocator.
- Snapshot article grammatical forms on order items; reuse partner-specific prices separately from the public catalog so later edits cannot rewrite issued receipts.

- Public order tracking (/suivi) needs no phone: the QR token or the receipt number alone opens the order (owner choice); keep the response free of client names and phones.
- The comptable role gets finance pages only (caisse, dépenses, rapports, classement) via is_finance() = admin or comptable; it stays staff so reports can read orders/payments.
- Keep receipt and invoice monochrome print contrast rules scoped in the global print stylesheet so direct printing and isolated print frames share legible borders without changing screen styling.

This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Chess features

- Premium is activated in demo mode and does not collect payment details or charge money.
- Signed-in players can complete one rating-counted daily match against the medium bot; the limit is keyed by account and UTC date.
- The game stores the daily match's unfinished position locally so it can be resumed on the same device.

## Supabase database

1. Set `DATABASE_URL` in `.env.local` to the Supabase Postgres Transaction pooler URL (port `6543`, user `postgres.<project-ref>`). Set `OLD_DATABASE_URL` to the existing Neon connection string for the one-time transfer. Keep both values private.
2. Apply [`db/schema.sql`](./db/schema.sql) to the Supabase project using its SQL Editor or `psql`. Reapply it after updates to add new idempotent schema changes such as saved-game metadata.
3. Run the migration once from the project root:

   ```bash
   node --env-file=.env.local scripts/migrate-neon-to-supabase.mjs
   ```

4. Verify the transferred row counts, then run `npm run build`.

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

# Netisens Platform

A Next.js 14 + Supabase learning platform for Netisens (Uyo). Instructors run classes, students earn points across ranks, submit assignments, post updates, and chat with each other in real time.

## Tech stack

- **Framework**: Next.js 14.2.3 (Pages Router) + React 18 + TypeScript (`strict`)
- **Backend / DB**: Supabase (PostgreSQL, Auth, Realtime) with RLS policies
- **Styling**: Tailwind CSS with custom design tokens
- **Icons**: lucide-react
- **Notifications**: react-hot-toast
- **Dates**: date-fns

## Project layout

```
netisens-platform/
├── components/
│   └── Layout.tsx              # App shell, sidebar, topbar, realtime presence
├── lib/
│   └── supabase.ts             # Supabase client, shared types, rank tiers,
│                               # post types, helpers (getNextRank, etc.)
├── pages/
│   ├── _app.tsx                # Auth provider, profile loader, presence
│   ├── _document.tsx           # HTML shell, fonts, theme color, favicon
│   ├── 404.tsx                 # Not-found page
│   ├── index.tsx               # Login / register / join-by-code
│   ├── dashboard.tsx           # Student dashboard (class-scoped stats)
│   ├── community.tsx           # Leaderboard + community feed
│   ├── assignments.tsx         # Assignment list (students + instructors)
│   ├── profile.tsx             # Self profile editor + rank progress
│   ├── messages.tsx            # DM-style inbox (RLS-filtered realtime)
│   ├── notifications.tsx       # In-app notification feed
│   ├── leaderboard.tsx         # Class-scoped top 100
│   ├── resources.tsx           # Reading list (instructor resources)
│   ├── students.tsx            # Instructor roster + point adjustments
│   ├── setup-class.tsx         # First-run class creation
│   ├── switch-class.tsx        # Move to a different existing class
│   ├── instructor/
│   │   └── [id].tsx            # Public instructor profile + their class
│   ├── instructor-hub.tsx      # Cross-instructor collaboration feed
│   └── posts/
│       ├── index.tsx           # Create / list posts (filtered by role)
│       └── [id].tsx            # Post detail, replies, submissions, grading
├── supabase/
│   └── migrations/
│       └── 0001_cleanup.sql    # Drop legacy columns, tighten RLS,
│                               # add create_notification() RPC
├── package.json
├── tsconfig.json
├── tailwind.config.ts
├── postcss.config.js
└── vercel.json
```

## Environment

Create `.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_URL=https://<project>.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=<anon-key>

# Optional. Students join the class whose `class_code` matches this.
# Default fallback in code: NETISENS2026
NEXT_PUBLIC_INSTRUCTOR_CODE=NETISENS2026
```

## Getting started

```bash
npm install
npm run dev
```

## Database migrations

After linking your Supabase project, run the cleanup migration in the SQL editor:

```bash
# File: supabase/migrations/0001_cleanup.sql
```

It drops the now-redundant `profiles.class_code` column and tightens the
notifications insert policy so only a SECURITY DEFINER RPC (or the row's
own user) can create notification rows.

## Scripts

| Script            | Purpose                                |
| ----------------- | -------------------------------------- |
| `npm run dev`     | Start the dev server                   |
| `npm run build`   | Production build                       |
| `npm run start`   | Run the production build               |
| `npm run lint`    | Next.js / ESLint                       |
| `npm run typecheck` | `tsc --noEmit` strict type check     |

## Architecture notes

- **Multi-class**: one instructor owns one `classes` row; students join via `class_code`.
- **Atomic point updates** use a `SECURITY DEFINER` RPC (`increment_points`)
  with a fallback to read-then-write when the RPC isn't installed yet.
- **Realtime** channels are scoped via `filter` (e.g. `is_hub_post=eq.true`,
  `class_id=eq.<uuid>`) so each user only receives events they're entitled
  to see under RLS.
- **Two-click confirmation** gates destructive actions (delete post,
  delete reply, deduct points).
- **Accessibility**: roles, aria-labels, `aria-current`, `role="tab"`,
  `aria-selected`, `prefers-reduced-motion` (`motion-reduce:animate-none`)
  on every animated element.

## Deploy

Deployed via `vercel.json`. Just connect the repo in Vercel and set the
two `NEXT_PUBLIC_SUPABASE_*` env vars.
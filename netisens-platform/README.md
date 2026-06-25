# 🏫 Netisens Learning Platform

A full-stack teacher-student learning platform built with Next.js + Supabase. Designed for Netisens ICT Hub, Uyo.

---

## ✨ Features

### For You (Instructor)
- Post announcements, assignments, tasks, questions, and resources
- Grade student submissions with scores and feedback
- View all students, their progress, points, and activity
- Send direct messages to any student
- Manually adjust student points (award or deduct)
- Real-time notifications when students submit or ask questions

### For Students
- View and respond to all class posts
- Submit assignments and receive grades
- Ask questions and reply in discussions
- Connect with classmates (peer network)
- Track XP, rank, streak, and leaderboard position
- Access resources and bookmarks
- Direct message instructor and classmates

### Platform Features
- 🏆 **Ranking System**: Novice → Apprentice → Scholar → Expert → Master → Elite
- 🔔 **Real-time Notifications** via Supabase
- 💬 **Direct Messaging** (instructor ↔ student, student ↔ student)
- 📊 **Leaderboard** with podium display
- 🔐 **Class Code** registration (students need `NETISENS2024` to join)
- 📱 **Fully Responsive** (mobile + desktop)

---

## 🚀 Setup Instructions

### Step 1 — Create Supabase Project
1. Go to [supabase.com](https://supabase.com) → New Project
2. Name it `netisens-platform`, pick a strong password
3. Wait for it to provision (~2 minutes)

### Step 2 — Run the Database Schema
1. In your Supabase dashboard → **SQL Editor**
2. Open the file `supabase-schema.sql` from this project
3. Paste the entire contents and click **Run**
4. You should see all tables created successfully

### Step 3 — Get Your Supabase Keys
In Supabase dashboard → **Project Settings** → **API**:
- Copy `Project URL`
- Copy `anon / public` key

### Step 4 — Configure Environment Variables
Create a file called `.env.local` in the project root:
```
NEXT_PUBLIC_SUPABASE_URL=https://your-project-id.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=your-anon-key-here
NEXT_PUBLIC_INSTRUCTOR_EMAIL=your-email@example.com
```
Replace `your-email@example.com` with your actual email — this email gets instructor (admin) access automatically when you register.

### Step 5 — Enable Email Auth in Supabase
1. Supabase dashboard → **Authentication** → **Providers**
2. Make sure **Email** is enabled
3. Under **Email** settings, you can disable "Confirm email" for easier testing (re-enable in production)

### Step 6 — Deploy to Vercel
**Option A — Via Vercel CLI:**
```bash
npm install -g vercel
cd netisens-platform
npm install
vercel
```
Follow the prompts. When asked for environment variables, add the three from Step 4.

**Option B — Via GitHub:**
1. Push this project to a GitHub repo
2. Go to [vercel.com](https://vercel.com) → New Project → Import from GitHub
3. Add your environment variables in Vercel's dashboard
4. Click Deploy

### Step 7 — Create Your Instructor Account
1. Visit your deployed site
2. Click **Join Class**
3. Register with the email you set as `NEXT_PUBLIC_INSTRUCTOR_EMAIL`
4. Use class code: `NETISENS2024`
5. You'll automatically get instructor (admin) access

### Step 8 — Share With Students
Give students:
- Your platform URL
- Class code: `NETISENS2024`

They register, you see them in your Students page immediately.

---

## 🎮 How Points Work

| Action | Points Earned |
|--------|--------------|
| Reply to a post | +5 pts |
| Accept a connection | +10 pts |
| Assignment graded | Score% × points_value |
| Instructor manually awards | Custom |

## 🏅 Rank Tiers

| Rank | Points Required |
|------|----------------|
| Novice | 0 |
| Apprentice | 100 |
| Scholar | 300 |
| Expert | 600 |
| Master | 1,000 |
| Elite | 2,000 |

---

## 🛠 Tech Stack
- **Frontend**: Next.js 14 + TypeScript + Tailwind CSS
- **Backend/DB**: Supabase (PostgreSQL + Auth + Realtime)
- **Hosting**: Vercel
- **Fonts**: Space Grotesk + Inter

---

## 📁 Project Structure
```
netisens-platform/
├── pages/
│   ├── index.tsx          # Login / Register
│   ├── dashboard.tsx      # Main dashboard
│   ├── posts/
│   │   ├── index.tsx      # Posts feed
│   │   └── [id].tsx       # Single post + replies
│   ├── assignments.tsx    # Assignments list
│   ├── students.tsx       # Student management (instructor)
│   ├── community.tsx      # Student connections
│   ├── leaderboard.tsx    # Rankings
│   ├── messages.tsx       # Direct messaging
│   ├── notifications.tsx  # Notification center
│   ├── resources.tsx      # Resources hub
│   └── profile.tsx        # User profile
├── components/
│   └── Layout.tsx         # Sidebar + nav shell
├── lib/
│   └── supabase.ts        # Client + type definitions
├── styles/
│   └── globals.css        # Global styles + design tokens
└── supabase-schema.sql    # Full DB schema — run this first!
```

---

## 🔧 Customization

**Change class code**: In `pages/index.tsx`, find `const CLASS_CODE = 'NETISENS2024'` and change it.

**Change points for actions**: Edit the point values in the relevant page files (posts/[id].tsx for replies, community.tsx for connections).

**Add more badge types**: Use the `badges` table — insert rows manually in Supabase or add a badge-awarding UI.

---

Built with ❤️ for Netisens ICT Hub, Uyo, Akwa Ibom.

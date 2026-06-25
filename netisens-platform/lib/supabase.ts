import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL!
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!

export const supabase = createClient(supabaseUrl, supabaseAnonKey)

export type Profile = {
  id: string
  email: string
  full_name: string
  avatar_url?: string
  role: 'instructor' | 'student'
  class_id?: string
  points: number
  rank_title: string
  streak_days: number
  last_active: string
  bio?: string
  created_at: string
}

export type ClassRoom = {
  id: string
  instructor_id: string
  name: string
  class_code: string
  description?: string
  created_at: string
  instructor?: Profile
  student_count?: number
}

export type ClassSwitchRequest = {
  id: string
  student_id: string
  current_class_id?: string
  requested_class_id: string
  status: 'pending' | 'approved' | 'denied'
  reason?: string
  created_at: string
  resolved_at?: string
  student?: Profile
  requested_class?: ClassRoom
}

export type HubResource = {
  id: string
  uploader_id: string
  title: string
  description?: string
  resource_url: string
  created_at: string
  uploader?: Profile
}

export type Post = {
  id: string
  author_id: string
  type: 'announcement' | 'assignment' | 'question' | 'resource' | 'task'
  title: string
  content: string
  due_date?: string
  points_value?: number
  resource_url?: string
  class_id?: string
  is_hub_post?: boolean
  created_at: string
  author?: Profile
  replies_count?: number
}

export type Reply = {
  id: string
  post_id: string
  author_id: string
  content: string
  is_answer: boolean
  created_at: string
  author?: Profile
}

export type Submission = {
  id: string
  post_id: string
  student_id: string
  content: string
  score?: number
  feedback?: string
  graded: boolean
  created_at: string
  student?: Profile
}

export type Connection = {
  id: string
  requester_id: string
  receiver_id: string
  status: 'pending' | 'accepted'
  created_at: string
}

export type Notification = {
  id: string
  user_id: string
  message: string
  link?: string
  read: boolean
  created_at: string
}

export const RANK_TITLES = [
  { min: 0, title: 'Novice', color: '#9ca3af' },
  { min: 100, title: 'Apprentice', color: '#60a5fa' },
  { min: 300, title: 'Scholar', color: '#34d399' },
  { min: 600, title: 'Expert', color: '#a78bfa' },
  { min: 1000, title: 'Master', color: '#f59e0b' },
  { min: 2000, title: 'Elite', color: '#f43f5e' },
]

export function getRankTitle(points: number) {
  const rank = [...RANK_TITLES].reverse().find(r => points >= r.min)
  return rank || RANK_TITLES[0]
}

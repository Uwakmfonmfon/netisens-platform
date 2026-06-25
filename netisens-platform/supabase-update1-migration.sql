-- ============================================
-- UPDATE 1: MULTI-CLASS / MULTI-INSTRUCTOR SCHEMA
-- Run this in Supabase SQL Editor AFTER the original schema
-- ============================================

-- ============================================
-- CLASSES TABLE
-- ============================================
CREATE TABLE classes (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  instructor_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  class_code TEXT UNIQUE NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- ALTER PROFILES — link students to a class
-- ============================================
ALTER TABLE profiles ADD COLUMN class_id UUID REFERENCES classes(id) ON DELETE SET NULL;

-- ============================================
-- ALTER POSTS — scope posts to a class
-- (NULL class_id = instructor hub post, visible only to instructors)
-- ============================================
ALTER TABLE posts ADD COLUMN class_id UUID REFERENCES classes(id) ON DELETE CASCADE;
ALTER TABLE posts ADD COLUMN is_hub_post BOOLEAN DEFAULT FALSE;

-- ============================================
-- CLASS SWITCH REQUESTS
-- ============================================
CREATE TABLE class_switch_requests (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  student_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  current_class_id UUID REFERENCES classes(id) ON DELETE SET NULL,
  requested_class_id UUID REFERENCES classes(id) ON DELETE CASCADE NOT NULL,
  status TEXT DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'denied')),
  reason TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  resolved_at TIMESTAMPTZ
);

-- ============================================
-- INSTRUCTOR HUB RESOURCE LIBRARY
-- ============================================
CREATE TABLE hub_resources (
  id UUID DEFAULT uuid_generate_v4() PRIMARY KEY,
  uploader_id UUID REFERENCES profiles(id) ON DELETE CASCADE NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  resource_url TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- ============================================
-- ROW LEVEL SECURITY — NEW TABLES
-- ============================================
ALTER TABLE classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE class_switch_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE hub_resources ENABLE ROW LEVEL SECURITY;

-- Classes: everyone authenticated can view (needed for registration class picker)
CREATE POLICY "Classes viewable by authenticated users" ON classes
  FOR SELECT USING (auth.role() = 'authenticated');

CREATE POLICY "Instructors can create their own class" ON classes
  FOR INSERT WITH CHECK (
    auth.uid() = instructor_id AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'instructor')
  );

CREATE POLICY "Instructors can update own class" ON classes
  FOR UPDATE USING (auth.uid() = instructor_id);

CREATE POLICY "Instructors can delete own class" ON classes
  FOR DELETE USING (auth.uid() = instructor_id);

-- Class switch requests
CREATE POLICY "Students see own requests, instructors see requests to their class" ON class_switch_requests
  FOR SELECT USING (
    auth.uid() = student_id OR
    EXISTS (SELECT 1 FROM classes WHERE id = requested_class_id AND instructor_id = auth.uid())
  );

CREATE POLICY "Students can request a switch" ON class_switch_requests
  FOR INSERT WITH CHECK (auth.uid() = student_id);

CREATE POLICY "Instructors can resolve requests to their class" ON class_switch_requests
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM classes WHERE id = requested_class_id AND instructor_id = auth.uid())
  );

-- Hub resources: instructors only
CREATE POLICY "Hub resources viewable by instructors only" ON hub_resources
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'instructor')
  );

CREATE POLICY "Instructors can upload hub resources" ON hub_resources
  FOR INSERT WITH CHECK (
    auth.uid() = uploader_id AND
    EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'instructor')
  );

CREATE POLICY "Instructors can delete own hub resources" ON hub_resources
  FOR DELETE USING (auth.uid() = uploader_id);

-- ============================================
-- UPDATE POSTS RLS — scope visibility
-- ============================================
DROP POLICY IF EXISTS "Posts viewable by authenticated users" ON posts;

CREATE POLICY "Posts viewable by class members or instructors" ON posts
  FOR SELECT USING (
    -- Hub posts: instructors only
    (is_hub_post = TRUE AND EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND role = 'instructor'))
    OR
    -- Class posts: students in that class, or the instructor who owns it
    (is_hub_post = FALSE AND (
      EXISTS (SELECT 1 FROM profiles WHERE id = auth.uid() AND class_id = posts.class_id)
      OR
      EXISTS (SELECT 1 FROM classes WHERE id = posts.class_id AND instructor_id = auth.uid())
    ))
  );

-- ============================================
-- REALTIME
-- ============================================
ALTER PUBLICATION supabase_realtime ADD TABLE classes;
ALTER PUBLICATION supabase_realtime ADD TABLE class_switch_requests;
ALTER PUBLICATION supabase_realtime ADD TABLE hub_resources;

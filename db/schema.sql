CREATE TABLE IF NOT EXISTS universities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS programs (
  id TEXT PRIMARY KEY,
  university_id TEXT NOT NULL REFERENCES universities(id),
  name TEXT NOT NULL,
  code TEXT NOT NULL,
  level TEXT NOT NULL CHECK (level IN ('bachelor', 'specialist', 'master')),
  curriculum_year INTEGER NOT NULL CHECK (curriculum_year BETWEEN 1900 AND 2100),
  max_semester INTEGER NOT NULL CHECK (max_semester BETWEEN 1 AND 12),
  data_kind TEXT NOT NULL CHECK (data_kind IN ('demo', 'official')),
  source_url TEXT,
  CHECK ((data_kind = 'demo' AND source_url IS NULL)
    OR (data_kind = 'official' AND source_url IS NOT NULL))
) STRICT;

CREATE TABLE IF NOT EXISTS courses (
  id TEXT PRIMARY KEY,
  program_id TEXT NOT NULL REFERENCES programs(id),
  name TEXT NOT NULL,
  semester INTEGER NOT NULL CHECK (semester BETWEEN 1 AND 12),
  hours INTEGER CHECK (hours > 0),
  topics TEXT NOT NULL CHECK (json_valid(topics) AND json_type(topics) = 'array'),
  outcomes TEXT NOT NULL CHECK (json_valid(outcomes) AND json_type(outcomes) = 'array')
) STRICT;

CREATE INDEX IF NOT EXISTS programs_by_university ON programs(university_id, id);
CREATE INDEX IF NOT EXISTS courses_by_program ON courses(program_id, semester, id);

CREATE TABLE IF NOT EXISTS course_semester_loads (
  course_id TEXT PRIMARY KEY REFERENCES courses(id),
  loads TEXT NOT NULL CHECK (json_valid(loads) AND json_type(loads) = 'array')
) STRICT;

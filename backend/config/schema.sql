-- ============================================
-- ONLINE QUIZ SYSTEM - DATABASE SCHEMA
-- Normalized Relational Design (3NF)
-- ============================================

CREATE DATABASE IF NOT EXISTS quiz_system
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE quiz_system;

-- ============================================
-- TABLE: users
-- Stores all users (admins + regular users)
-- ============================================
CREATE TABLE IF NOT EXISTS users (
  id            INT UNSIGNED      AUTO_INCREMENT PRIMARY KEY,
  username      VARCHAR(50)       NOT NULL UNIQUE,
  email         VARCHAR(100)      NOT NULL UNIQUE,
  password_hash VARCHAR(255)      NOT NULL,
  role          ENUM('admin','user') NOT NULL DEFAULT 'user',
  is_active     BOOLEAN           NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    TIMESTAMP         NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_role  (role)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: categories
-- Quiz topic categories (normalized)
-- ============================================
CREATE TABLE IF NOT EXISTS categories (
  id          INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(80)   NOT NULL UNIQUE,
  description TEXT,
  created_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- ============================================
-- TABLE: quizzes
-- Quiz metadata with server-side timing
-- ============================================
CREATE TABLE IF NOT EXISTS quizzes (
  id              INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  category_id     INT UNSIGNED  NOT NULL,
  created_by      INT UNSIGNED  NOT NULL,
  title           VARCHAR(150)  NOT NULL,
  description     TEXT,
  time_limit_secs INT UNSIGNED  NOT NULL DEFAULT 300,  -- server-controlled time
  pass_percent    TINYINT       NOT NULL DEFAULT 60 CHECK (pass_percent BETWEEN 1 AND 100),
  max_attempts    TINYINT       NOT NULL DEFAULT 3,
  is_published    BOOLEAN       NOT NULL DEFAULT FALSE,
  shuffle_q       BOOLEAN       NOT NULL DEFAULT TRUE,
  shuffle_opts    BOOLEAN       NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  FOREIGN KEY (created_by)  REFERENCES users(id) ON DELETE RESTRICT,
  INDEX idx_category  (category_id),
  INDEX idx_published (is_published)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: questions
-- Quiz questions (MCQ or True/False)
-- ============================================
CREATE TABLE IF NOT EXISTS questions (
  id           INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  quiz_id      INT UNSIGNED  NOT NULL,
  question_text TEXT         NOT NULL,
  question_type ENUM('mcq','true_false') NOT NULL DEFAULT 'mcq',
  points        TINYINT      NOT NULL DEFAULT 1 CHECK (points BETWEEN 1 AND 10),
  order_num     SMALLINT     NOT NULL DEFAULT 0,
  explanation   TEXT,
  created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
  INDEX idx_quiz (quiz_id)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: options
-- Answer choices for each question
-- ============================================
CREATE TABLE IF NOT EXISTS options (
  id           INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  question_id  INT UNSIGNED  NOT NULL,
  option_text  VARCHAR(500)  NOT NULL,
  is_correct   BOOLEAN       NOT NULL DEFAULT FALSE,
  order_num    TINYINT       NOT NULL DEFAULT 0,
  FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE CASCADE,
  INDEX idx_question (question_id)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: quiz_sessions
-- Server-controlled timed quiz sessions
-- ============================================
CREATE TABLE IF NOT EXISTS quiz_sessions (
  id           INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  quiz_id      INT UNSIGNED  NOT NULL,
  user_id      INT UNSIGNED  NOT NULL,
  started_at   TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at   TIMESTAMP     NOT NULL,             -- server sets the deadline
  submitted_at TIMESTAMP     NULL,
  status       ENUM('active','submitted','expired','abandoned') NOT NULL DEFAULT 'active',
  ip_address   VARCHAR(45),
  FOREIGN KEY (quiz_id)  REFERENCES quizzes(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)  REFERENCES users(id)   ON DELETE CASCADE,
  INDEX idx_user_quiz   (user_id, quiz_id),
  INDEX idx_status      (status),
  INDEX idx_expires     (expires_at)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: answers
-- User answers submitted during a session
-- ============================================
CREATE TABLE IF NOT EXISTS answers (
  id           INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  session_id   INT UNSIGNED  NOT NULL,
  question_id  INT UNSIGNED  NOT NULL,
  option_id    INT UNSIGNED  NULL,      -- NULL if skipped
  answered_at  TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id)  REFERENCES quiz_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (question_id) REFERENCES questions(id)     ON DELETE CASCADE,
  FOREIGN KEY (option_id)   REFERENCES options(id)       ON DELETE SET NULL,
  UNIQUE KEY uq_session_question (session_id, question_id),
  INDEX idx_session (session_id)
) ENGINE=InnoDB;

-- ============================================
-- TABLE: results
-- Persisted score after quiz submission
-- ============================================
CREATE TABLE IF NOT EXISTS results (
  id              INT UNSIGNED  AUTO_INCREMENT PRIMARY KEY,
  session_id      INT UNSIGNED  NOT NULL UNIQUE,
  user_id         INT UNSIGNED  NOT NULL,
  quiz_id         INT UNSIGNED  NOT NULL,
  total_questions INT           NOT NULL,
  correct_answers INT           NOT NULL DEFAULT 0,
  score_points    INT           NOT NULL DEFAULT 0,
  max_points      INT           NOT NULL,
  percentage      DECIMAL(5,2)  NOT NULL,
  passed          BOOLEAN       NOT NULL,
  time_taken_secs INT           NOT NULL DEFAULT 0,
  completed_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (session_id) REFERENCES quiz_sessions(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id)    REFERENCES users(id)         ON DELETE CASCADE,
  FOREIGN KEY (quiz_id)    REFERENCES quizzes(id)       ON DELETE CASCADE,
  INDEX idx_user   (user_id),
  INDEX idx_quiz   (quiz_id),
  INDEX idx_passed (passed)
) ENGINE=InnoDB;

-- ============================================
-- SEED DATA
-- ============================================

-- Default admin user (password: Admin@1234)
INSERT INTO users (username, email, password_hash, role) VALUES
('admin', 'admin@quizsystem.com',
 '$2a$12$LQv3c1yqBWVHxkd0LHAkCOYz6TtxMQyCZmTMv1oJn9qDuXVKvXY1G', 'admin');

-- Categories
INSERT INTO categories (name, description) VALUES
('General Knowledge', 'Broad questions across various topics'),
('Science & Technology', 'Physics, Chemistry, Biology, and Tech'),
('Mathematics', 'Arithmetic, Algebra, and Problem Solving'),
('History', 'World events through the ages'),
('Programming', 'Software development concepts');

-- Sample Quiz
INSERT INTO quizzes (category_id, created_by, title, description, time_limit_secs, pass_percent, is_published) VALUES
(5, 1, 'JavaScript Fundamentals', 'Test your core JavaScript knowledge', 300, 60, TRUE),
(2, 1, 'Science Basics', 'Fundamental science concepts quiz', 240, 50, TRUE);

-- Questions for Quiz 1 (JavaScript)
INSERT INTO questions (quiz_id, question_text, question_type, points, order_num, explanation) VALUES
(1, 'Which keyword declares a block-scoped variable in JavaScript?', 'mcq', 1, 1, 'let and const are block-scoped; var is function-scoped.'),
(1, 'What does === check in JavaScript?', 'mcq', 1, 2, 'Triple equals checks both value and type (strict equality).'),
(1, 'JavaScript is a statically typed language.', 'true_false', 1, 3, 'JavaScript is dynamically typed.'),
(1, 'Which method adds an element to the end of an array?', 'mcq', 1, 4, 'push() adds to end; unshift() adds to beginning.'),
(1, 'What is the output of typeof null?', 'mcq', 2, 5, 'This is a known JavaScript bug — typeof null returns "object".');

-- Options for Q1
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(1, 'var',   FALSE, 1), (1, 'let',    TRUE,  2),
(1, 'def',   FALSE, 3), (1, 'static', FALSE, 4);
-- Options for Q2
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(2, 'Value only',              FALSE, 1),
(2, 'Value and type',          TRUE,  2),
(2, 'Type only',               FALSE, 3),
(2, 'Reference equality',      FALSE, 4);
-- Options for Q3
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(3, 'True',  FALSE, 1), (3, 'False', TRUE, 2);
-- Options for Q4
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(4, 'append()',  FALSE, 1), (4, 'push()',   TRUE,  2),
(4, 'insert()',  FALSE, 3), (4, 'add()',    FALSE, 4);
-- Options for Q5
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(5, '"null"',    FALSE, 1), (5, '"undefined"', FALSE, 2),
(5, '"object"',  TRUE,  3), (5, '"number"',    FALSE, 4);

-- Questions for Quiz 2 (Science)
INSERT INTO questions (quiz_id, question_text, question_type, points, order_num, explanation) VALUES
(2, 'What is the chemical symbol for water?',      'mcq',       1, 1, 'H2O — two hydrogen, one oxygen.'),
(2, 'The Earth revolves around the Moon.',         'true_false', 1, 2, 'The Earth revolves around the Sun.'),
(2, 'How many bones are in the adult human body?', 'mcq',       1, 3, 'Adults have 206 bones.');

INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(6, 'HO',  FALSE, 1), (6, 'H2O', TRUE, 2), (6, 'H3O', FALSE, 3), (6, 'OH2', FALSE, 4);
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(7, 'True', FALSE, 1), (7, 'False', TRUE, 2);
INSERT INTO options (question_id, option_text, is_correct, order_num) VALUES
(8, '186',  FALSE, 1), (8, '206', TRUE, 2), (8, '226', FALSE, 3), (8, '256', FALSE, 4);

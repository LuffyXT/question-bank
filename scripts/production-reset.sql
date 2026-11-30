-- Authorized reset of functional test data only. Before running, verify the five
-- exact disciplines with production-reset-preflight.sql and remove/inventory R2
-- objects. Never run this against the wrong D1 database or before the Worker update.
-- Dependent rows are removed explicitly in FK order. Check all results and
-- foreign_key_check afterward; schema and d1_migrations are untouched.
DELETE FROM attempts;
DELETE FROM simulation_questions;
DELETE FROM simulations;
DELETE FROM question_review_marks;
DELETE FROM question_transcription_audits;
DELETE FROM question_options;
DELETE FROM media_assets;
DELETE FROM import_candidate_options;
DELETE FROM import_candidates;
DELETE FROM import_base_texts;
DELETE FROM imports;
DELETE FROM questions;
DELETE FROM base_texts;
DELETE FROM subtopics;
DELETE FROM topics;
DELETE FROM catalog_entities;
DELETE FROM technical_logs;
DELETE FROM disciplines WHERE name NOT IN (
  'Língua Portuguesa','Matemática','Informática',
  'Direito Administrativo','Legislação Local'
);

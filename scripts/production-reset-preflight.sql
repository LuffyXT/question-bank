-- Read-only inventory. Require exactly one of each of the five disciplines before reset.
SELECT name, COUNT(*) AS rows FROM disciplines GROUP BY name ORDER BY name;
SELECT 'attempts' AS table_name,COUNT(*) AS rows FROM attempts UNION ALL
SELECT 'base_texts',COUNT(*) FROM base_texts UNION ALL
SELECT 'catalog_entities',COUNT(*) FROM catalog_entities UNION ALL
SELECT 'disciplines',COUNT(*) FROM disciplines UNION ALL
SELECT 'import_base_texts',COUNT(*) FROM import_base_texts UNION ALL
SELECT 'import_candidate_options',COUNT(*) FROM import_candidate_options UNION ALL
SELECT 'import_candidates',COUNT(*) FROM import_candidates UNION ALL
SELECT 'imports',COUNT(*) FROM imports UNION ALL
SELECT 'media_assets',COUNT(*) FROM media_assets UNION ALL
SELECT 'question_options',COUNT(*) FROM question_options UNION ALL
SELECT 'question_review_marks',COUNT(*) FROM question_review_marks UNION ALL
SELECT 'question_transcription_audits',COUNT(*) FROM question_transcription_audits UNION ALL
SELECT 'questions',COUNT(*) FROM questions UNION ALL
SELECT 'simulation_questions',COUNT(*) FROM simulation_questions UNION ALL
SELECT 'simulations',COUNT(*) FROM simulations UNION ALL
SELECT 'subtopics',COUNT(*) FROM subtopics UNION ALL
SELECT 'technical_logs',COUNT(*) FROM technical_logs UNION ALL
SELECT 'topics',COUNT(*) FROM topics ORDER BY table_name;
SELECT object_key FROM media_assets ORDER BY object_key;
PRAGMA foreign_key_check;

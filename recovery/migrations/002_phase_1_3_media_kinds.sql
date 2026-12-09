-- GOMOK Karaoke - Phase 1.3 pre-step: new media kinds for real (non-AI)
-- guide-vocal / lead-vocal stems (item 5 - architecture prep only).
--
-- Split into its own migration file, applied and committed before
-- 003_phase_1_3.sql: PostgreSQL refuses to let a new enum value be *used*
-- (even just compared in a WHERE ... IN (...) clause) in the same
-- transaction that added it ("unsafe use of new value... New enum values
-- must be committed before they can be used" - error 55P04). Since the
-- migration runner commits one file per transaction, the fix is exactly
-- this: add the values here, use them starting in the next file.
alter type media_kind add value if not exists 'AUDIO_GUIDE_VOCAL';
alter type media_kind add value if not exists 'AUDIO_LEAD_VOCAL';

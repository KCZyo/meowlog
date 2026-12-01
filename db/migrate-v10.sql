-- =====================================================================================
-- db/migrate-v10.sql  -  two-factor sign-in for new accounts
-- -------------------------------------------------------------------------------------
-- Run on an EXISTING database. **Run once only. Never re-run on the live
-- database.** The ALTER fails a second time with a duplicate column, and tools
-- that keep going after that failed statement would reach the UPDATE below and
-- switch two-factor OFF for every account. No CREATE DATABASE / USE.
--
--   users.two_factor  -  1 means a password alone is not enough to sign in: the API
--                        e-mails a 6-digit code (same hashed-code machinery as the
--                        signup/change codes in email_verifications, purpose 'login')
--                        and only redeems the session after the code is entered.
--
-- Ordering matters:
--   1. the ALTER adds the column with DEFAULT 1 - every NEW account created after
--      this migration is two-factor protected from its first sign-in;
--   2. the UPDATE then turns the flag OFF for every account that already existed:
--      they signed up before 2FA shipped (the demo accounts carry mailboxes that
--      receive nothing), and they keep signing in by password until they switch it
--      on themselves in /settings.
--
-- Existing accounts can opt in at any time (POST two-factor from the settings page);
-- new signups get the flag from the column default in the register INSERT.
-- =====================================================================================

ALTER TABLE users
  ADD COLUMN two_factor TINYINT(1) NOT NULL DEFAULT 1 AFTER email_verified;

UPDATE users SET two_factor = 0;

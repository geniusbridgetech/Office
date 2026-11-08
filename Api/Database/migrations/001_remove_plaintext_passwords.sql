-- Run once on the live database after deploying the security update.
-- Removes plain-text copies of passwords. Login still works: MD5 hashes in
-- `password` are upgraded to bcrypt automatically on each user's next login.
UPDATE user SET cpassword = '' WHERE cpassword IS NOT NULL AND cpassword != '';

-- Optional: force everyone to log in again (old tokens are already rejected
-- by the new server because they have no expiry).
-- UPDATE user SET token = '';

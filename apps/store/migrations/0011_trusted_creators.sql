-- The store owner's own creator accounts. What a trusted creator ships is listed at once;
-- review is for everyone else's games. Set by hand: UPDATE creators SET trusted = 1 WHERE id = ?.
ALTER TABLE creators ADD COLUMN trusted INTEGER NOT NULL DEFAULT 0;

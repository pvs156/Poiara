-- When a counter's window ends, so old rows can be swept.
ALTER TABLE rate ADD COLUMN expires INTEGER NOT NULL DEFAULT 0;

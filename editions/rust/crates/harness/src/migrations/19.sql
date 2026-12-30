-- 19: the Model Lab (Enterprise District). The models an agent may fall back to, in order, when
-- its own cannot be reached: a JSON list of provider settings, as agents.provider holds one.
ALTER TABLE agents ADD COLUMN fallbacks TEXT NOT NULL DEFAULT '[]';

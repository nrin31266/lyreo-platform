ALTER TABLE learner_cosmetic DROP CONSTRAINT learner_cosmetic_theme_check;
ALTER TABLE learner_cosmetic ADD CONSTRAINT learner_cosmetic_theme_check CHECK (theme IN ('DEFAULT','OCEAN','MATCHA','MIDNIGHT','SAKURA'));
ALTER TABLE learner_cosmetic ADD COLUMN frame text NOT NULL DEFAULT 'NONE' CHECK (frame IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER'));
ALTER TABLE learner_cosmetic ADD COLUMN banner text NOT NULL DEFAULT 'NONE' CHECK (banner IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER'));
ALTER TABLE learner_cosmetic ADD COLUMN sticker text NOT NULL DEFAULT 'NONE' CHECK (sticker IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER'));
ALTER TABLE learner_cosmetic ADD COLUMN title text NOT NULL DEFAULT 'NONE' CHECK (title IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER'));
ALTER TABLE learner_cosmetic ADD COLUMN sound text NOT NULL DEFAULT 'OFF' CHECK (sound IN ('OFF','CHIME','BELL'));
CREATE TABLE learner_cosmetic_favorite (
    learner_id uuid NOT NULL REFERENCES app_user(id),
    id uuid NOT NULL,
    name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
    theme text NOT NULL CHECK (theme IN ('DEFAULT','OCEAN','MATCHA','MIDNIGHT','SAKURA')),
    frame text NOT NULL CHECK (frame IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER')),
    banner text NOT NULL CHECK (banner IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER')),
    sticker text NOT NULL CHECK (sticker IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER')),
    title text NOT NULL CHECK (title IN ('NONE','MATCHA','MIDNIGHT','SAKURA','TET','MID_AUTUMN','WINTER')),
    sound text NOT NULL CHECK (sound IN ('OFF','CHIME','BELL')),
    PRIMARY KEY (learner_id,id)
);

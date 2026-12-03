-- migrate:up
CREATE TABLE contributors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  display_name text NOT NULL
);

-- migrate:down
DROP TABLE contributors;

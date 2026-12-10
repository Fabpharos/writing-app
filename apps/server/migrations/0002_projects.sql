-- Which user owns each synced project. The project's content lives in its
-- Durable Object; this table only answers "may this user open that room?".
create table "project" (
  "id" text not null primary key,
  "ownerId" text not null references "user" ("id") on delete cascade,
  "createdAt" integer not null
);

create index "project_ownerId_idx" on "project" ("ownerId");

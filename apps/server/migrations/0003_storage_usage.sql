-- Size of the R2 snapshot bucket, measured daily by the cron in src/storageGuard.ts.
-- One row (id 1). Sync rooms stop writing snapshots while "bytes" is over the limit.
create table "storage_usage" (
  "id" integer not null primary key check ("id" = 1),
  "bytes" integer not null,
  "objects" integer not null,
  "measuredAt" integer not null
);

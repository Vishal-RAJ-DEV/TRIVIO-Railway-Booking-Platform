ALTER TABLE route_stops ADD COLUMN "distanceFromOrigin" DOUBLE PRECISION;
-- Backfill only the previously seeded 99007 demonstration route.
UPDATE route_stops r SET "distanceFromOrigin" = d.km
FROM schedule_inventories i, (VALUES ('NDLS',0), ('KOTA',465), ('NAD',690), ('RTM',731),
    ('BRC',993), ('ST',1122), ('BVI',1355), ('MMCT',1384)) AS d(code,km)
WHERE i."scheduleId" = r."scheduleId" AND i."trainNumber" = '99007' AND r."stationCode" = d.code;
